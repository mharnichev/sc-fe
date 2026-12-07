import { SessionPrincipalContextChangedError } from '@shared-utils'
import type { SessionRequestSnapshot } from '~/types/principalChange'
import type { ApiSessionPolicy } from '~/types/apiSessionPolicy'

const sessionSnapshots = new WeakMap<object, SessionRequestSnapshot>()
const getSessionSnapshot = (options: object) => sessionSnapshots.get(options)

export const useApi = (settings: ApiSessionPolicy = {}) => {
  const config = useRuntimeConfig()
  const auth = useAuthStore()
  const apiBase = typeof config.public.apiBase === 'string' ? config.public.apiBase : ''
  type ApiFetch = ReturnType<typeof $fetch.create>
  type ApiRequest = Parameters<ApiFetch>[0]
  type ApiOptions = Parameters<ApiFetch>[1]

  const rawApi = $fetch.create({
    baseURL: apiBase,
    cache: 'no-store',
    credentials: 'same-origin',
    retry: 0,
    async onRequest({ request, options }) {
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
      const headers = new Headers(options.headers)

      if (!isSessionBootstrap && path.startsWith('/backoffice/')) {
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

      if (!isSessionBootstrap && path.startsWith('/backoffice/')
        && (auth.pendingPrincipalChange || auth.principalCheckInProgress)) {
        throw new SessionPrincipalContextChangedError()
      }

      headers.delete('X-Expected-Principal')
      if (!isSessionBootstrap && path.startsWith('/backoffice/') && expectedAdminId !== undefined) {
        headers.set('X-Expected-Principal', `admin:${expectedAdminId}`)
      }
      options.headers = headers
      if (!isSessionBootstrap && path.startsWith('/backoffice/')) {
        sessionSnapshots.set(options, {
          sessionRevision: auth.sessionRevision,
          principalTransitionRevision: auth.principalTransitionRevision,
          principalId: auth.user?.id ?? null,
        })
      }
    },
    onResponse({ options }) {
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
      const snapshot = getSessionSnapshot(options)
      if (!snapshot) return

      if (auth.pendingPrincipalChange || auth.principalCheckInProgress
        || auth.sessionRevision !== snapshot.sessionRevision
        || auth.principalTransitionRevision !== snapshot.principalTransitionRevision
        || (auth.user?.id ?? null) !== snapshot.principalId) {
        throw new SessionPrincipalContextChangedError()
      }
      if (response.status === 401 && settings.logoutOnUnauthorized !== false) {
        void auth.handlePrincipalContextChanged().catch(() => {})
        throw new SessionPrincipalContextChangedError()
      }
    },
  })

  const api = (async <T = unknown>(request: ApiRequest, options?: ApiOptions) => {
    try {
      return await rawApi<T>(request, options)
    }
    catch (cause: any) {
      const detail = cause?.data?.detail ?? cause?.response?._data?.detail
      if (cause?.response?.status === 409 && detail === 'principal_context_changed' && settings.revalidateOnPrincipalConflict !== false) {
        void auth.handlePrincipalContextChanged().catch(() => {})
        throw cause
      }
      throw cause
    }
  }) as ApiFetch

  return api
}
