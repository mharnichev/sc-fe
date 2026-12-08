import { getSessionRevalidationTransition, SessionPrincipalContextChangedError, runSessionTransition } from '@shared-utils'
import type { SessionRequestSnapshot } from '~/types/principalChange'
import type { AdminSessionRenewalResponse } from '~/types/sessionRenewal'
import type { ApiErrorEnvelope, ApiFetchFailure, ApiRequestSessionContext, ApiSessionPolicy } from '~/types/apiSessionPolicy'
import { bindAdminSessionAccessLease, clearAdminSessionAccessLease, clearPendingAdminRefreshId, getAdminSessionAccessLease, getAdminSessionClockNow, getPendingAdminRefreshId, getSharedAdminSessionRenewalMetadata, hasRecentTrustedSessionActivity, setAdminSessionAccessLease, updateAdminSessionServerTime } from '~/utils/sessionRefreshState'

const ADMIN_SESSION_RENEWAL_PATH = '/backoffice/auth/session/renew'
const ACCESS_REFRESH_WINDOW_MS = 30 * 1000

const API_REQUEST_CONTEXT = Symbol('backoffice-api-request-context')

interface ApiRequestContextState {
  session?: ApiRequestSessionContext
  snapshot?: SessionRequestSnapshot
  refreshId?: string
  principalProbe?: boolean
  startedAt?: number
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

export const useApi = (settings: ApiSessionPolicy = {}) => {
  const config = useRuntimeConfig()
  const auth = useAuthStore()
  const nuxtApp = useNuxtApp()
  const apiBase = typeof config.public.apiBase === 'string' ? config.public.apiBase : ''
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
    baseURL: apiBase,
    cache: 'no-store',
    credentials: 'same-origin',
    retry: 0,
    async onRequest({ request, options }) {
      const requestState = ensureApiRequestContextState(options)
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Немає з’єднання. Зміни не надіслано. Підключіться до інтернету та перевірте дані перед повторною спробою.')
      }

      const initialSessionBootstrap = auth.initialSessionBootstrap
      let expectedAdminId = auth.user?.id
      const initialSessionStatus = auth.sessionStatus

      const requestPath = new URL(String(request), 'http://soulcuts.local').pathname
      const apiBasePath = new URL(apiBase || '/', 'http://soulcuts.local').pathname.replace(/\/$/, '')
      const path = apiBasePath && requestPath.startsWith(`${apiBasePath}/`)
        ? requestPath.slice(apiBasePath.length)
        : requestPath
      const method = String(options.method || 'GET').toUpperCase()
      const isSessionBootstrap = method === 'GET' && path === '/backoffice/auth/me'
      const isSessionRenewal = path === ADMIN_SESSION_RENEWAL_PATH
      const isSessionCreation = path === '/backoffice/auth/session' && method === 'POST'
      const isSessionLogout = path === '/backoffice/auth/session' && method === 'DELETE'
      const isPrincipalProbe = requestState.principalProbe === true
        || (isSessionBootstrap && auth.principalCheckInProgress && auth.pendingPrincipalChange !== null)
      const unboundSessionBootstrap = isSessionBootstrap && expectedAdminId === undefined && (
        (initialSessionBootstrap && initialSessionStatus === 'checking') || settings.allowUnboundSessionBootstrap === true
      )
      const headers = new Headers(options.headers)

      if (!isSessionBootstrap && !isSessionRenewal && !isSessionCreation && path.startsWith('/backoffice/')) {
        if (initialSessionStatus === 'checking') {
          if (!initialSessionBootstrap) throw new SessionPrincipalContextChangedError()
          await auth.revalidateSession()
          if (auth.pendingPrincipalChange || auth.principalCheckInProgress) {
            throw new SessionPrincipalContextChangedError()
          }
          if (expectedAdminId === undefined && auth.user) expectedAdminId = auth.user.id
          else if (auth.user?.id !== expectedAdminId) throw new SessionPrincipalContextChangedError()
        }
        if (!auth.user) throw new Error('Адміністративну сесію не перевірено. Запит не надіслано.')
      }

      if (!isSessionBootstrap && !isSessionRenewal && path.startsWith('/backoffice/')
        && (auth.pendingPrincipalChange || auth.principalCheckInProgress)) {
        throw new SessionPrincipalContextChangedError()
      }
      if (isSessionBootstrap && auth.pendingPrincipalChange && !isPrincipalProbe) {
        throw new SessionPrincipalContextChangedError()
      }

      headers.delete('X-Expected-Principal')
      const requestPrincipalId = isPrincipalProbe || unboundSessionBootstrap ? null : expectedAdminId ?? null
      if (!isSessionCreation && !isPrincipalProbe && path.startsWith('/backoffice/') && expectedAdminId !== undefined) {
        headers.set('X-Expected-Principal', `admin:${expectedAdminId}`)
      }
      if (isSessionRenewal && import.meta.client) {
        const refreshId = getPendingAdminRefreshId()
        headers.set('X-Refresh-Id', refreshId)
        requestState.refreshId = refreshId
      }
      options.headers = headers

      const sessionRequest = path.startsWith('/backoffice/') && !isSessionCreation && !isSessionLogout && !isSessionRenewal
      const requestSessionRevision = auth.sessionRevision
      const requestPrincipalTransitionRevision = auth.principalTransitionRevision
      const requestAdminId = auth.user?.id ?? null
      const assertRequestSessionCurrent = () => {
        if (auth.sessionRevision !== requestSessionRevision
          || auth.principalTransitionRevision !== requestPrincipalTransitionRevision
          || (auth.user?.id ?? null) !== requestAdminId) {
          throw new SessionPrincipalContextChangedError()
        }
      }
      if (import.meta.client && sessionRequest && requestPrincipalId !== null && canInteract()) {
        const lease = getAdminSessionAccessLease(requestPrincipalId)
        if (lease && lease.accessExpiresAt <= getAdminSessionClockNow() + ACCESS_REFRESH_WINDOW_MS) {
          try {
            await runCookieTransition(async () => {
              assertRequestSessionCurrent()
              const currentLease = getAdminSessionAccessLease(requestPrincipalId)
              if (currentLease && currentLease.accessExpiresAt > getAdminSessionClockNow() + ACCESS_REFRESH_WINDOW_MS) return
              const sharedMetadata = currentLease
                ? getSharedAdminSessionRenewalMetadata(currentLease.sessionGeneration)
                : null
              if (sharedMetadata) {
                setAdminSessionAccessLease(requestPrincipalId, sharedMetadata)
                return
              }
              const recentUserActivity = hasRecentTrustedSessionActivity() && canInteract()
              await rawApi<AdminSessionRenewalResponse>(ADMIN_SESSION_RENEWAL_PATH, {
                method: 'POST',
                body: { recent_user_activity: recentUserActivity },
                cache: 'no-store',
                retry: 0,
                headers: { 'X-Expected-Principal': `admin:${requestPrincipalId}` },
              })
            })
          }
          catch (error) {
            const status = getApiErrorStatus(error)
            if ((status === 401 || status === 409) && auth.user?.id === requestPrincipalId) {
              void auth.handlePrincipalContextChanged().catch(() => {})
              throw new SessionPrincipalContextChangedError()
            }
            throw error
          }
          assertRequestSessionCurrent()
        }
      }

      const transitionRequest = isSessionCreation || isSessionLogout || isSessionRenewal
      if (import.meta.client) {
        requestState.session = {
          path,
          method,
          principalId: expectedAdminId ?? null,
          expectedPrincipalId: requestPrincipalId,
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          unboundSessionBootstrap,
          principalProbe: isPrincipalProbe,
          sessionRequest: sessionRequest || isSessionBootstrap,
          transitionRequest,
        }
      }
      if (import.meta.client && !isSessionBootstrap && !isSessionRenewal && !isSessionCreation && !isSessionLogout && path.startsWith('/backoffice/')) {
        requestState.snapshot = {
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          principalId: auth.user?.id ?? null,
        }
      }
    },
    onResponse({ options, response }) {
      const requestState = getApiRequestContextState(options)
      const requestContext = requestState?.session
      const refreshId = requestState?.refreshId
      if (response.ok) {
        const serverTime = response._data?.server_time
        if (typeof serverTime === 'string') updateAdminSessionServerTime(serverTime)
        if (requestContext?.path === ADMIN_SESSION_RENEWAL_PATH) {
          setAdminSessionAccessLease(
            requestContext.principalProbe ? null : requestContext.principalId,
            response._data as AdminSessionRenewalResponse,
            !requestContext.principalProbe,
          )
          clearPendingAdminRefreshId(refreshId)
        }
        if (requestContext?.path === '/backoffice/auth/session'
          && (requestContext.method === 'POST' || requestContext.method === 'DELETE')) {
          clearAdminSessionAccessLease()
          clearPendingAdminRefreshId()
        }
        if (requestContext?.path === '/backoffice/auth/me' && !requestContext.principalProbe) {
          const principalId = response._data?.id
          const sessionGeneration = response.headers.get('X-Session-Generation')
          const expectedPrincipalId = requestContext.expectedPrincipalId
          if (typeof principalId === 'number' && Number.isSafeInteger(principalId)
            && (expectedPrincipalId === null || expectedPrincipalId === principalId)
            && typeof sessionGeneration === 'string') {
            const sharedMetadata = getSharedAdminSessionRenewalMetadata(sessionGeneration)
            if (sharedMetadata) setAdminSessionAccessLease(principalId, sharedMetadata, false)
            else if (requestContext.unboundSessionBootstrap) bindAdminSessionAccessLease(principalId, sessionGeneration)
          }
        }
      }

      const snapshot = getSessionSnapshot(options)
      if (!snapshot) return

      if (auth.pendingPrincipalChange || auth.principalCheckInProgress
        || auth.sessionRevision !== snapshot.sessionRevision
        || auth.principalTransitionRevision !== snapshot.principalTransitionRevision
        || (auth.user?.id ?? null) !== snapshot.principalId) {
        throw new SessionPrincipalContextChangedError()
      }
    },
    onResponseError({ options, response }) {
      const requestState = getApiRequestContextState(options)
      const requestContext = requestState?.session
      const snapshot = getSessionSnapshot(options)
      if (requestContext?.path === ADMIN_SESSION_RENEWAL_PATH && (response.status === 401 || response.status === 409)) {
        clearPendingAdminRefreshId(requestState?.refreshId)
      }
      if (!snapshot) {
        if (response.status === 401 && isAccessTokenExpired(response._data)) return
        return
      }

      if (auth.pendingPrincipalChange || auth.principalCheckInProgress
        || auth.sessionRevision !== snapshot.sessionRevision
        || auth.principalTransitionRevision !== snapshot.principalTransitionRevision
        || (auth.user?.id ?? null) !== snapshot.principalId) {
        throw new SessionPrincipalContextChangedError()
      }
      if (response.status === 401 && isAccessTokenExpired(response._data)) return
      if (response.status === 401 && settings.logoutOnUnauthorized !== false) {
        void auth.handlePrincipalContextChanged().catch(() => {})
        throw new SessionPrincipalContextChangedError()
      }
    },
  })

  const api = (async <T = unknown>(request: ApiRequest, options?: ApiOptions) => {
    const requestOptions = { ...options, headers: new Headers(options?.headers) } as ApiOptions
    const requestState = ensureApiRequestContextState(requestOptions)
    requestState.startedAt = Date.now()
    try {
      return await rawApi<T>(request, requestOptions)
    }
    catch (cause) {
      const requestState = getApiRequestContextState(requestOptions)
      const context = requestState?.session
      const requestStartedAt = requestState?.startedAt ?? Date.now()
      if (!import.meta.client || !context || !context.sessionRequest || context.transitionRequest
        || getApiErrorStatus(cause) !== 401 || !isAccessTokenExpired(getApiErrorEnvelope(cause))) {
        const detail = getApiErrorEnvelope(cause)?.detail
        if (getApiErrorStatus(cause) === 409 && detail === 'principal_context_changed' && settings.revalidateOnPrincipalConflict !== false) {
          void auth.handlePrincipalContextChanged().catch(() => {})
        }
        throw cause
      }

      if (context.principalId === null && !context.unboundSessionBootstrap && !context.principalProbe) throw cause
      const assertCurrentRequestSession = () => {
        if (auth.sessionRevision !== context.sessionRevision
        || auth.principalTransitionRevision !== context.principalTransitionRevision
        || (auth.user?.id ?? null) !== context.principalId) {
          throw new SessionPrincipalContextChangedError()
        }
      }
      assertCurrentRequestSession()

      const canRenewWithoutExpectedPrincipal = context.unboundSessionBootstrap || context.principalProbe
      const expectedPrincipalId = canRenewWithoutExpectedPrincipal ? null : context.principalId
      if (expectedPrincipalId === null && !canRenewWithoutExpectedPrincipal) throw cause

      const renewalOptions = {
        method: 'POST',
        body: { recent_user_activity: hasRecentTrustedSessionActivity() && canInteract() },
        cache: 'no-store',
        retry: 0,
        ...(expectedPrincipalId === null ? {} : { headers: { 'X-Expected-Principal': `admin:${expectedPrincipalId}` } }),
      } as ApiOptions
      if (context.principalProbe) ensureApiRequestContextState(renewalOptions).principalProbe = true

      let recoverySource: 'current' | 'shared' | 'renewed'
      try {
        recoverySource = await runCookieTransition(async () => {
          assertCurrentRequestSession()
          if (!context.principalProbe) {
            const currentLease = context.principalId === null ? null : getAdminSessionAccessLease(context.principalId)
            if (currentLease && currentLease.accessExpiresAt > getAdminSessionClockNow() + ACCESS_REFRESH_WINDOW_MS
              && currentLease.observedAt >= requestStartedAt) return 'current' as const
            const sharedMetadata = currentLease
              ? getSharedAdminSessionRenewalMetadata(currentLease.sessionGeneration, requestStartedAt)
              : context.unboundSessionBootstrap ? getSharedAdminSessionRenewalMetadata(undefined, requestStartedAt) : null
            if (sharedMetadata) {
              const leasePrincipalId = context.unboundSessionBootstrap ? null : context.principalId
              setAdminSessionAccessLease(leasePrincipalId, sharedMetadata)
              return 'shared' as const
            }
          }
          await rawApi<AdminSessionRenewalResponse>(ADMIN_SESSION_RENEWAL_PATH, renewalOptions)
          return 'renewed' as const
        })
        assertCurrentRequestSession()
      }
      catch (renewalError) {
        const status = getApiErrorStatus(renewalError)
        if ((status === 401 || status === 409) && context.principalId !== null
          && !context.principalProbe && !context.unboundSessionBootstrap) {
          void auth.handlePrincipalContextChanged().catch(() => {})
          throw new SessionPrincipalContextChangedError()
        }
        throw renewalError
      }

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
            await runCookieTransition(() => rawApi<AdminSessionRenewalResponse>(ADMIN_SESSION_RENEWAL_PATH, {
              ...renewalOptions,
              headers: new Headers(renewalOptions.headers),
            } as ApiOptions))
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
      throw new Error('Сесію оновлено. Повторіть операцію.')
    }
  }) as ApiFetch

  return api
}
