import { catalogRetryAfter, isPublicCatalogRead, readPublicCatalog } from '~/utils/inflightPublicCatalogReads'
import { safeRequestBody, requestCooldown, sanitizeInput } from '~/utils/inputSafety'
import type { SessionRequestSnapshot } from '~/types/principalChange'
import type { ApiErrorEnvelope, ApiFetchFailure, ApiRequestSessionContext, ApiSessionPolicy } from '~/types/apiSessionPolicy'
import { getSessionRevalidationTransition, SessionPrincipalContextChangedError, runSessionTransition } from '@shared-utils'
import type { CustomerSessionRenewalResponse } from '~/types/customerSessionRenewal'
import { bindCustomerSessionAccessLease, clearCustomerSessionAccessLease, clearPendingCustomerRefreshId, getCustomerSessionAccessLease, getCustomerSessionClockNow, getPendingCustomerRefreshId, getSharedCustomerSessionRenewalMetadata, hasRecentTrustedSessionActivity, setCustomerSessionAccessLease, updateCustomerSessionServerTime } from '~/utils/sessionRefreshState'

const VISITOR_ID_STORAGE_KEY = 'shop-visitor-id'
const CUSTOMER_SESSION_RENEWAL_PATH = '/public/customers/auth/session/renew'
const ACCESS_REFRESH_WINDOW_MS = 30 * 1000

const API_REQUEST_CONTEXT = Symbol('shop-api-request-context')

interface ApiRequestContextState {
  session?: ApiRequestSessionContext
  snapshot?: SessionRequestSnapshot
  refreshId?: string
  principalProbe?: boolean
  startedAt?: number
  sharedCatalogRead?: boolean
}

const getApiRequestContextState = (options: object) =>
  (options as Record<symbol, ApiRequestContextState | undefined>)[API_REQUEST_CONTEXT]

const ensureApiRequestContextState = (options: object) => {
  const existing = getApiRequestContextState(options)
  if (existing) return existing
  const state: ApiRequestContextState = {}
  Object.defineProperty(options, API_REQUEST_CONTEXT, { value: state, enumerable: true })
  return state
}

const getSessionSnapshot = (options: object) => getApiRequestContextState(options)?.snapshot

const getApiErrorEnvelope = (error: unknown) => {
  const failure = error as ApiFetchFailure
  return failure.response?._data ?? failure.data
}

const getApiErrorStatus = (error: unknown) => {
  const failure = error as ApiFetchFailure
  return failure.response?.status ?? failure.statusCode
}

const isAccessTokenExpired = (envelope: ApiErrorEnvelope | undefined) => {
  const detail = envelope?.detail
  return typeof detail === 'object' && detail !== null && detail.code === 'access_token_expired'
}

const isSafeToReplay = (method: string) => method === 'GET' || method === 'HEAD'

const canInteract = () => import.meta.client && document.visibilityState === 'visible' && document.hasFocus()

const createVisitorId = () => {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()

  return `visitor-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

const getVisitorId = () => {
  if (!import.meta.client) return ''

  try {
    const storedVisitorId = localStorage.getItem(VISITOR_ID_STORAGE_KEY)
    if (storedVisitorId) return storedVisitorId

    const visitorId = createVisitorId()
    localStorage.setItem(VISITOR_ID_STORAGE_KEY, visitorId)
    return visitorId
  }
  catch {
    return ''
  }
}

export const useApi = (settings: ApiSessionPolicy = {}) => {
  const config = useRuntimeConfig()
  const auth = useCustomerAuthStore()
  const nuxtApp = useNuxtApp()
  const nextAllowed = useState<Record<string, number>>('shop-input-request-cooldowns', () => ({}))
  type ApiFetch = ReturnType<typeof $fetch.create>
  type ApiRequest = Parameters<ApiFetch>[0]
  type ApiOptions = NonNullable<Parameters<ApiFetch>[1]>

  let rawApi: ApiFetch
  const runCookieTransition = <T>(operation: () => Promise<T>) => {
    if (settings.sessionTransitionHeld) return operation()
    const revalidationTransition = getSessionRevalidationTransition(nuxtApp)
    return revalidationTransition ? revalidationTransition(operation) : runSessionTransition(nuxtApp, operation)
  }
  rawApi = $fetch.create({
    baseURL: import.meta.server ? config.apiBase : config.public.apiBase,
    async onRequest({ request, options }) {
      const requestState = ensureApiRequestContextState(options)
      const initialSessionBootstrap = auth.initialSessionBootstrap
      let expectedCustomerId = auth.customer?.id
      const initialSessionStatus = auth.sessionStatus
      const getSessionStatus = () => auth.sessionStatus
      const path = String(request).split('?')[0] || ''
      const method = String(options.method || 'GET').toUpperCase()
      // A render gets one budget, including pagination and category lookups.
      if (import.meta.server && !requestState.sharedCatalogRead && method === 'GET' && /^\/public\/(products|brands|categories|shop-editorial)(?:\/|$)/.test(path)) {
        const event = nuxtApp.ssrContext?.event
        if (event) {
          const deadline = event.context.catalogReadSignal ??= AbortSignal.timeout(5000)
          options.signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
          options.retry = 0
        }
      }
      // Checkout validates before persisting its intent; retries keep that exact body.
      if (options.body && !(path === '/public/orders' && method === 'POST')) {
        options.body = safeRequestBody(path, method, options.body) as typeof options.body
      }
      if (options.query && (/^\/public\/delivery\/np\//.test(path) || path === '/public/products/search' || path === '/public/products/catalog' || path.endsWith('/products'))) {
        options.query = { ...options.query }
        if (options.query.q != null) options.query.q = sanitizeInput(options.query.q, 'search').trim()
        if ('search' in options.query) options.query.search = sanitizeInput(options.query.search, 'search').trim()
      }
      const cooldown = requestCooldown(path, method)
      if (import.meta.client && cooldown) {
        const key = `${method}:${path}`
        if ((nextAllowed.value[key] || 0) > Date.now()) throw new Error('Зачекайте перед повторним надсиланням.')
        nextAllowed.value[key] = Date.now() + cooldown
        options.retry = 0
      }
      const headers = new Headers(options.headers)
      const visitorId = getVisitorId()

      if (visitorId) headers.set('X-Visitor-ID', visitorId)
      const guestPayment = /^\/public\/orders\/[1-9]\d*\/online-payment(?:\/(?:change-method|cancellation))?$/.test(path)
        && headers.has('X-Order-Payment-Token')
      options.credentials = guestPayment ? 'omit' : 'same-origin'

      const sessionBootstrap = method === 'GET' && path === '/public/customers/me'
      const sessionCreation = path === '/public/customers/auth/request-otp' || path === '/public/customers/auth/verify-session'
      const sessionRenewal = path === CUSTOMER_SESSION_RENEWAL_PATH
      const sessionLogout = path === '/public/customers/auth/logout'
      const principalProbe = requestState.principalProbe === true
        || (sessionBootstrap && auth.principalCheckInProgress && auth.pendingPrincipalChange !== null)
      const unboundSessionBootstrap = sessionBootstrap && expectedCustomerId === undefined && (
        (initialSessionBootstrap && initialSessionStatus === 'checking') || settings.allowUnboundSessionBootstrap === true
      )
      if (import.meta.client && !sessionBootstrap && !sessionCreation && !sessionRenewal && options.credentials !== 'omit'
        && path.startsWith('/public/') && auth.sessionStatus === 'checking') {
        if (!initialSessionBootstrap) throw new SessionPrincipalContextChangedError()
        try {
          await auth.fetchMe()
        }
        catch (error) {
          if (getSessionStatus() !== 'anonymous') throw error
        }

        const sessionStatusAfterCheck = getSessionStatus()
        if (sessionStatusAfterCheck === 'checking' || sessionStatusAfterCheck === 'offline') {
          throw new Error('Не вдалося перевірити сесію. Запит не надіслано; спробуйте ще раз після відновлення з’єднання.')
        }
        if (auth.pendingPrincipalChange || auth.principalCheckInProgress) {
          throw new SessionPrincipalContextChangedError()
        }
        if (expectedCustomerId === undefined && auth.customer) expectedCustomerId = auth.customer.id
        else if (auth.customer?.id !== expectedCustomerId) throw new SessionPrincipalContextChangedError()
      }

      if (import.meta.client && !sessionBootstrap && !sessionCreation && !sessionRenewal && options.credentials !== 'omit' && path.startsWith('/public/')
        && initialSessionStatus === 'offline' && expectedCustomerId === undefined) {
        throw new Error('Не вдалося перевірити сесію. Запит не надіслано; спробуйте ще раз після відновлення з’єднання.')
      }

      if (import.meta.client && path.startsWith('/public/') && !sessionBootstrap && !sessionRenewal
        && (auth.pendingPrincipalChange || auth.principalCheckInProgress)) {
        throw new SessionPrincipalContextChangedError()
      }
      if (import.meta.client && sessionBootstrap && auth.pendingPrincipalChange && !principalProbe) {
        throw new SessionPrincipalContextChangedError()
      }

      headers.delete('X-Expected-Principal')
      if (!sessionCreation && !principalProbe && options.credentials !== 'omit' && expectedCustomerId !== undefined) {
        headers.set('X-Expected-Principal', `customer:${expectedCustomerId}`)
      }
      if (sessionRenewal && import.meta.client) {
        const refreshId = getPendingCustomerRefreshId()
        headers.set('X-Refresh-Id', refreshId)
        requestState.refreshId = refreshId
      }

      const requestPrincipalId = principalProbe || unboundSessionBootstrap ? null : expectedCustomerId ?? null
      const sessionRequest = options.credentials !== 'omit' && path.startsWith('/public/')
        && !sessionCreation && !sessionLogout && !sessionRenewal
      const requestSessionRevision = auth.sessionRevision
      const requestPrincipalTransitionRevision = auth.principalTransitionRevision
      const requestCustomerId = auth.customer?.id ?? null
      const assertRequestSessionCurrent = () => {
        if (auth.sessionRevision !== requestSessionRevision
          || auth.principalTransitionRevision !== requestPrincipalTransitionRevision
          || (auth.customer?.id ?? null) !== requestCustomerId) {
          throw new SessionPrincipalContextChangedError()
        }
      }
      if (import.meta.client && sessionRequest && requestPrincipalId !== null && canInteract()) {
        const lease = getCustomerSessionAccessLease(requestPrincipalId)
        if (lease && lease.accessExpiresAt <= getCustomerSessionClockNow() + ACCESS_REFRESH_WINDOW_MS) {
          try {
            await runCookieTransition(async () => {
              assertRequestSessionCurrent()
              const currentLease = getCustomerSessionAccessLease(requestPrincipalId)
              if (currentLease && currentLease.accessExpiresAt > getCustomerSessionClockNow() + ACCESS_REFRESH_WINDOW_MS) return
              const sharedMetadata = currentLease
                ? getSharedCustomerSessionRenewalMetadata(currentLease.sessionGeneration)
                : null
              if (sharedMetadata) {
                setCustomerSessionAccessLease(requestPrincipalId, sharedMetadata)
                return
              }
              const recentUserActivity = hasRecentTrustedSessionActivity() && canInteract()
              await rawApi<CustomerSessionRenewalResponse>(CUSTOMER_SESSION_RENEWAL_PATH, {
                method: 'POST',
                body: { recent_user_activity: recentUserActivity },
                cache: 'no-store',
                retry: 0,
                headers: { 'X-Expected-Principal': `customer:${requestPrincipalId}` },
              })
            })
          }
          catch (error) {
            const status = getApiErrorStatus(error)
            if ((status === 401 || status === 409) && auth.customer?.id === requestPrincipalId) {
              void auth.handlePrincipalContextChanged().catch(() => {})
              throw new SessionPrincipalContextChangedError()
            }
            throw error
          }
          assertRequestSessionCurrent()
        }
      }
      if (headers.has('X-Expected-Principal')) options.retry = 0
      if (/^\/public\/(?:customers|cart|wishlist|orders)(?:\/|$)/.test(path)) options.cache = 'no-store'
      options.headers = headers
      const transitionRequest = sessionCreation || sessionLogout || sessionRenewal
      if (import.meta.client) {
        requestState.session = {
          path,
          method,
          principalId: expectedCustomerId ?? null,
          expectedPrincipalId: requestPrincipalId,
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          unboundSessionBootstrap,
          principalProbe,
          sessionRequest: sessionRequest || sessionBootstrap,
          transitionRequest,
        }
      }
      if (import.meta.client && !sessionBootstrap && !sessionCreation && !sessionRenewal && path.startsWith('/public/')) {
        requestState.snapshot = {
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          principalId: auth.customer?.id ?? null,
          sessionCreation,
        }
      }
    },
    onResponse({ options, response }) {
      const requestState = getApiRequestContextState(options)
      const requestContext = requestState?.session
      const refreshId = requestState?.refreshId
      if (response.ok) {
        const serverTime = response._data?.server_time
        if (typeof serverTime === 'string') updateCustomerSessionServerTime(serverTime)
        if (requestContext?.path === CUSTOMER_SESSION_RENEWAL_PATH) {
          setCustomerSessionAccessLease(
            requestContext.principalProbe ? null : requestContext.principalId,
            response._data as CustomerSessionRenewalResponse,
            !requestContext.principalProbe,
          )
          clearPendingCustomerRefreshId(refreshId)
        }
        if (requestContext?.path === '/public/customers/auth/verify-session'
          || requestContext?.path === '/public/customers/auth/logout') {
          clearCustomerSessionAccessLease()
          clearPendingCustomerRefreshId()
        }
        if (requestContext?.path === '/public/customers/me' && !requestContext.principalProbe) {
          const principalId = response._data?.id
          const sessionGeneration = response.headers.get('X-Session-Generation')
          const expectedPrincipalId = requestContext.expectedPrincipalId
          if (typeof principalId === 'number' && Number.isSafeInteger(principalId)
            && (expectedPrincipalId === null || expectedPrincipalId === principalId)
            && typeof sessionGeneration === 'string') {
            const sharedMetadata = getSharedCustomerSessionRenewalMetadata(sessionGeneration)
            if (sharedMetadata) setCustomerSessionAccessLease(principalId, sharedMetadata, false)
            else if (requestContext.unboundSessionBootstrap) bindCustomerSessionAccessLease(principalId, sessionGeneration)
          }
        }
      }

      const snapshot = getSessionSnapshot(options)
      if (!snapshot) return

      const auth = useCustomerAuthStore()
      if (auth.pendingPrincipalChange || auth.principalCheckInProgress
        || auth.sessionRevision !== snapshot.sessionRevision
        || auth.principalTransitionRevision !== snapshot.principalTransitionRevision
        || (auth.customer?.id ?? null) !== snapshot.principalId) {
        throw new SessionPrincipalContextChangedError()
      }
    },
    onResponseError({ options, response }) {
      const auth = useCustomerAuthStore()
      const requestState = getApiRequestContextState(options)
      const requestContext = requestState?.session
      const snapshot = getSessionSnapshot(options)
      if (requestContext?.path === CUSTOMER_SESSION_RENEWAL_PATH && (response.status === 401 || response.status === 409)) {
        clearPendingCustomerRefreshId(requestState?.refreshId)
      }
      if (response.status === 401 && isAccessTokenExpired(response._data)) return
      if (response.status === 409 && response._data?.detail === 'principal_context_changed') {
        if (settings.revalidateOnPrincipalConflict !== false) {
          void auth.handlePrincipalContextChanged().catch(() => {})
          if (snapshot) throw new SessionPrincipalContextChangedError()
        }
        return
      }
      if (response.status === 401 && snapshot && !snapshot.sessionCreation && settings.logoutOnUnauthorized !== false) {
        void auth.handlePrincipalContextChanged().catch(() => {})
        throw new SessionPrincipalContextChangedError()
      }
    },
  })

  const recoverExpiredAccess = async (context: ApiRequestSessionContext, requestStartedAt: number, forceServerRenewal = false) => {
    const assertCurrentRequestSession = () => {
      if (auth.sessionRevision !== context.sessionRevision
      || auth.principalTransitionRevision !== context.principalTransitionRevision
      || (auth.customer?.id ?? null) !== context.principalId) {
        throw new SessionPrincipalContextChangedError()
      }
    }
    assertCurrentRequestSession()
    const canRenewWithoutExpectedPrincipal = context.unboundSessionBootstrap || context.principalProbe
    const expectedPrincipalId = canRenewWithoutExpectedPrincipal ? null : context.principalId
    if (expectedPrincipalId === null && !canRenewWithoutExpectedPrincipal) throw new SessionPrincipalContextChangedError()

    const renewalOptions = {
      method: 'POST',
      body: { recent_user_activity: hasRecentTrustedSessionActivity() && canInteract() },
      cache: 'no-store',
      retry: 0,
      ...(expectedPrincipalId === null ? {} : { headers: { 'X-Expected-Principal': `customer:${expectedPrincipalId}` } }),
    } as ApiOptions
    if (context.principalProbe) ensureApiRequestContextState(renewalOptions).principalProbe = true

    try {
      const recoverySource = await runCookieTransition(async () => {
        assertCurrentRequestSession()
        if (!forceServerRenewal && !context.principalProbe) {
          const currentLease = context.principalId === null ? null : getCustomerSessionAccessLease(context.principalId)
          if (currentLease && currentLease.accessExpiresAt > getCustomerSessionClockNow() + ACCESS_REFRESH_WINDOW_MS
            && currentLease.observedAt >= requestStartedAt) return 'current' as const
          const sharedMetadata = currentLease
            ? getSharedCustomerSessionRenewalMetadata(currentLease.sessionGeneration, requestStartedAt)
            : context.unboundSessionBootstrap ? getSharedCustomerSessionRenewalMetadata(undefined, requestStartedAt) : null
          if (sharedMetadata) {
            const leasePrincipalId = context.unboundSessionBootstrap ? null : context.principalId
            setCustomerSessionAccessLease(leasePrincipalId, sharedMetadata)
            return 'shared' as const
          }
        }
        await rawApi<CustomerSessionRenewalResponse>(CUSTOMER_SESSION_RENEWAL_PATH, renewalOptions)
        return 'renewed' as const
      })
      assertCurrentRequestSession()
      return recoverySource
    }
    catch (error) {
      const status = getApiErrorStatus(error)
      if ((status === 401 || status === 409) && context.principalId !== null
        && !context.principalProbe && !context.unboundSessionBootstrap) {
        void auth.handlePrincipalContextChanged().catch(() => {})
        throw new SessionPrincipalContextChangedError()
      }
      throw error
    }
  }

  const api = async <T = unknown>(request: ApiRequest, options?: ApiOptions) => {
    const headers = new Headers(options?.headers)
    const requestOptions = { ...options, headers } as ApiOptions
    const requestState = ensureApiRequestContextState(requestOptions)
    requestState.startedAt = Date.now()
    // Caddy replaces this header at the public edge. Only pass it to the
    // internal catalog API and never share an upstream rejection across sources.
    const source = import.meta.server ? nuxtApp.ssrContext?.event.node.req.headers['x-shop-client-ip'] : undefined
    const catalogRead = import.meta.server && typeof request === 'string' && !options?.baseURL
      && (options?.method ?? 'GET') === 'GET' && /^\/public\/(products|brands|categories)(?:\/|$)/.test(request)
    if (catalogRead && typeof source === 'string') headers.set('X-Shop-Client-IP', source)
    try {
      if (import.meta.server && typeof request === 'string' && isPublicCatalogRead(request, options)
        && !auth.isAuthenticated && !auth.customer) {
        const event = nuxtApp.ssrContext?.event
        if (event && !event.node.req.headers.cookie && !event.node.req.headers.authorization) {
          const deadline = event.context.catalogReadSignal ??= AbortSignal.timeout(5000)
          const signal = options?.signal ? AbortSignal.any([options.signal, deadline]) : deadline
          const key = JSON.stringify([config.apiBase, source, event.path.startsWith('/en/'), request, options?.query])
          requestState.sharedCatalogRead = true
          return await readPublicCatalog(key, signal, upstream => rawApi<T>(request, {
            ...requestOptions, retry: 0, signal: upstream,
          } as ApiOptions))
        }
      }
      return await rawApi<T>(request, requestOptions)
    }
    catch (cause) {
      if (catalogRead && nuxtApp.ssrContext) {
        nuxtApp.ssrContext.event.context.catalogRetryAfter = catalogRetryAfter(cause)
      }
      const requestState = getApiRequestContextState(requestOptions)
      const context = requestState?.session
      if (!import.meta.client || !context || !context.sessionRequest || context.transitionRequest
        || getApiErrorStatus(cause) !== 401 || !isAccessTokenExpired(getApiErrorEnvelope(cause))) {
        throw cause
      }
      if (context.principalId === null && !context.unboundSessionBootstrap && !context.principalProbe) throw cause

      const recoverySource = await recoverExpiredAccess(context, requestState?.startedAt ?? Date.now())
      if (isSafeToReplay(context.method) && requestOptions.body == null) {
        try {
          return await rawApi<T>(request, {
            ...requestOptions,
            retry: 0,
            headers: new Headers(requestOptions.headers),
          } as ApiOptions)
        }
        catch (retryError) {
          if (recoverySource !== 'renewed' && getApiErrorStatus(retryError) === 401 && isAccessTokenExpired(getApiErrorEnvelope(retryError))) {
            await recoverExpiredAccess(context, requestState?.startedAt ?? Date.now(), true)
            return await rawApi<T>(request, {
              ...requestOptions,
              retry: 0,
              headers: new Headers(requestOptions.headers),
            } as ApiOptions)
          }
          if (getApiErrorStatus(retryError) === 401 && isAccessTokenExpired(getApiErrorEnvelope(retryError))) {
            throw new Error('Не вдалося оновити доступ до облікового запису. Спробуйте повторити запит.')
          }
          throw retryError
        }
      }
      throw new Error('Сесію оновлено. Повторіть дію.')
    }
  }

  return Object.assign(api, rawApi) as ApiFetch
}
