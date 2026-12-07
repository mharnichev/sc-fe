import { listenForBackofficeSessionChanges } from '~/utils/sessionSync'

export default defineNuxtPlugin(() => {
  const auth = useAuthStore()
  const route = useRoute()
  let lastFocusCheckAt = 0

  const refreshAfterSessionChange = async () => {
    await auth.revalidateFromAnotherTab()
    if (auth.pendingPrincipalChange) return
    if (!auth.isAuthenticated && route.path !== '/login') await navigateTo('/login')
  }

  const refreshWhenVisible = () => {
    if (document.visibilityState !== 'visible') return
    const now = Date.now()
    if (now - lastFocusCheckAt < 1500) return
    lastFocusCheckAt = now
    void auth.revalidateSession().then(() => {
      if (auth.pendingPrincipalChange) return
      if (!auth.isAuthenticated && route.path !== '/login') return navigateTo('/login')
    }).catch(() => {
      if (!auth.pendingPrincipalChange && route.path !== '/login') void navigateTo('/login')
    })
  }

  listenForBackofficeSessionChanges(() => { void refreshAfterSessionChange() })
  window.addEventListener('focus', refreshWhenVisible)
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
