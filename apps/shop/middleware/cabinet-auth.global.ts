export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.path.startsWith('/cabinet') || import.meta.server) return

  const nuxtApp = useNuxtApp()
  const guardRoute = async () => {
    const auth = useCustomerAuthStore()
    if (!auth.isAuthenticated || auth.sessionStatus === 'offline') {
      try {
        await auth.fetchMe()
      }
      catch {
        // A 401 clears an expired cookie; network errors preserve this tab's in-memory identity.
      }
    }

    if (auth.isAuthenticated) return
    if (auth.sessionStatus === 'offline') return

    useModalStore().openModal('UserAuthModal', { redirectTo: to.fullPath })
    return navigateTo('/')
  }

  if (nuxtApp.isHydrating) {
    nuxtApp.hook('app:mounted', () => {
      window.setTimeout(() => void guardRoute(), 0)
    })
    return
  }

  return guardRoute()
})
