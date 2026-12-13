export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return

  const auth = useCustomerAuthStore()
  if (auth.pendingPrincipalChange) return abortNavigation()
  if (to.path !== '/shop/cabinet' && !to.path.startsWith('/shop/cabinet/')) return

  const app = useNuxtApp()
  const verifiedAtStartup = app.isHydrating && !app.payload.serverRendered && !auth.initialSessionBootstrap
  if (!verifiedAtStartup) {
    try {
      await auth.revalidateSession()
    }
    catch {
      // Only a confirmed active session can enter a private page.
    }
  }

  if (auth.pendingPrincipalChange) return abortNavigation()
  if (auth.isAuthenticated) return
  if (auth.sessionStatus === 'offline') return navigateTo('/shop/')

  useModalStore().openModal('UserAuthModal', { redirectTo: to.fullPath })
  return navigateTo('/shop/')
})
