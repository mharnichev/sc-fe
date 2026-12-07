import { listenForCustomerSessionChanges } from '~/utils/customerSessionSync'

export default defineNuxtPlugin(() => {
  const auth = useCustomerAuthStore()
  let lastFocusCheckAt = 0

  const refreshAfterSessionChange = async () => {
    try {
      await auth.revalidateFromAnotherTab()
    }
    catch {
      // The store keeps the account unavailable until a later revalidation succeeds.
    }
  }

  const refreshWhenVisible = () => {
    if (document.visibilityState !== 'visible') return
    const now = Date.now()
    if (now - lastFocusCheckAt < 1500) return
    lastFocusCheckAt = now
    void auth.revalidateSession().catch(() => {})
  }

  listenForCustomerSessionChanges(() => { void refreshAfterSessionChange() })
  window.addEventListener('focus', refreshWhenVisible)
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
