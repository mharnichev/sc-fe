export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.path.startsWith('/cabinet') || import.meta.server) return

  const nuxtApp = useNuxtApp()
  const guardRoute = async () => {
    const auth = useCustomerAuthStore()
    try {
      await auth.revalidateSession()
    }
    catch {
      // Protected routes remain unavailable until the cookie session can be verified.
    }

    if (auth.isAuthenticated) return
    if (auth.sessionStatus === 'offline') return navigateTo('/')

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
