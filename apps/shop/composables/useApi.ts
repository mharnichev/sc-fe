import { safeRequestBody, requestCooldown, sanitizeInput } from '~/utils/inputSafety'
import type { SessionRequestSnapshot } from '~/types/principalChange'
import type { ApiSessionPolicy } from '~/types/apiSessionPolicy'
import { SessionPrincipalContextChangedError } from '@shared-utils'

const VISITOR_ID_STORAGE_KEY = 'shop-visitor-id'

const sessionSnapshots = new WeakMap<object, SessionRequestSnapshot>()
const getSessionSnapshot = (options: object) => sessionSnapshots.get(options)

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
  const nextAllowed = useState<Record<string, number>>('shop-input-request-cooldowns', () => ({}))

  return $fetch.create({
    baseURL: import.meta.server ? config.apiBase : config.public.apiBase,
    async onRequest({ request, options }) {
      const initialSessionBootstrap = auth.initialSessionBootstrap
      let expectedCustomerId = auth.customer?.id
      const initialSessionStatus = auth.sessionStatus
      const getSessionStatus = () => auth.sessionStatus
      const path = String(request).split('?')[0] || ''
      const method = String(options.method || 'GET').toUpperCase()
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
      if (import.meta.client && !sessionBootstrap && !sessionCreation && options.credentials !== 'omit' && path.startsWith('/public/') && auth.sessionStatus === 'checking') {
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

      if (import.meta.client && !sessionBootstrap && !sessionCreation && options.credentials !== 'omit' && path.startsWith('/public/')
        && initialSessionStatus === 'offline' && expectedCustomerId === undefined) {
        throw new Error('Не вдалося перевірити сесію. Запит не надіслано; спробуйте ще раз після відновлення з’єднання.')
      }

      if (import.meta.client && !sessionBootstrap && path.startsWith('/public/')
        && (auth.pendingPrincipalChange || auth.principalCheckInProgress)) {
        throw new SessionPrincipalContextChangedError()
      }

      headers.delete('X-Expected-Principal')
      if (!sessionBootstrap && !sessionCreation && options.credentials !== 'omit' && expectedCustomerId !== undefined) {
        headers.set('X-Expected-Principal', `customer:${expectedCustomerId}`)
      }
      if (headers.has('X-Expected-Principal')) options.retry = 0
      if (/^\/public\/(?:customers|cart|wishlist|orders)(?:\/|$)/.test(path)) options.cache = 'no-store'
      options.headers = headers
      if (import.meta.client && !sessionBootstrap && path.startsWith('/public/')) {
        sessionSnapshots.set(options, {
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          principalId: auth.customer?.id ?? null,
          sessionCreation,
        })
      }
    },
    onResponse({ options }) {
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
      const snapshot = getSessionSnapshot(options)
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
}
