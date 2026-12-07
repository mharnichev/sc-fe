export const useApi = (settings: { logoutOnUnauthorized?: boolean } = {}) => {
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
    onRequest({ options }) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Немає з’єднання. Зміни не надіслано. Підключіться до інтернету та перевірте дані перед повторною спробою.')
      }
    },
  })

  const api = (async <T = unknown>(request: ApiRequest, options?: ApiOptions) => {
    const sessionRevision = auth.sessionRevision
    const actorId = auth.user?.id
    const current = () => auth.sessionRevision === sessionRevision && auth.user?.id === actorId
    try {
      return await rawApi<T>(request, options)
    }
    catch (cause: any) {
      if (settings.logoutOnUnauthorized !== false && current() && cause?.response?.status === 401) {
        auth.clearSession()
        await navigateTo('/login')
      }
      throw cause
    }
  }) as ApiFetch

  return api
}
