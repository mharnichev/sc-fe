import type { RouteLocationNormalized } from 'vue-router'
import { canManageCatalog, isCatalogManagementPath } from '~/utils/catalogAccess'
import { safeInternalRedirectPath } from '~/utils/safeRedirect'

const loginRedirect = (to: RouteLocationNormalized) => ({
  path: '/login',
  query: to.fullPath && to.fullPath !== '/login' ? { redirect: safeInternalRedirectPath(to.fullPath) } : undefined,
})

export default defineNuxtRouteMiddleware(async to => {
  if (/^\/register\/?$/i.test(to.path)) return

  const auth = useAuthStore()
  await auth.revalidateSession()
  if (auth.pendingPrincipalChange) return abortNavigation()

  if (to.path === '/login') {
    if (auth.isAuthenticated && auth.user) {
      return navigateTo(safeInternalRedirectPath(to.query.redirect))
    }
    return
  }
  if (!auth.isAuthenticated || !auth.user) {
    return navigateTo(loginRedirect(to))
  }
  if (isCatalogManagementPath(to.path) && !canManageCatalog(auth.user)) {
    return navigateTo('/dashboard')
  }
  if (to.path === '/customers' || to.path.startsWith('/customers/')) {
    if (!auth.user.is_superuser) return navigateTo('/dashboard')
  }
  if ((to.path.startsWith('/messaging') || to.path.startsWith('/blog') || to.path.startsWith('/reviews')) && !(auth.user.is_superuser || auth.user.role === 'admin')) {
    return navigateTo('/')
  }
})
