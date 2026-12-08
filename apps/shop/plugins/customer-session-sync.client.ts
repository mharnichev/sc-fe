import { runSessionTransition } from '@shared-utils'
import type { CustomerSessionRenewalResponse, CustomerSessionRenewalWatchState } from '~/types/customerSessionRenewal'
import { broadcastCustomerSessionRenewed, listenForCustomerSessionChanges } from '~/utils/customerSessionSync'
import { createCustomerSessionRenewalCoordinator } from '~/utils/customerSessionRenewal'
import { clearCustomerSessionAccessLease, getCustomerSessionAccessLease, getCustomerSessionClockNow, getSharedCustomerSessionRenewalMetadata, recordTrustedSessionActivity } from '~/utils/sessionRefreshState'

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const

export default defineNuxtPlugin(nuxtApp => {
  const auth = useCustomerAuthStore()
  const canInteract = () => document.visibilityState === 'visible' && document.hasFocus()
  const renewalApi = useApi({
    logoutOnUnauthorized: false,
    revalidateOnPrincipalConflict: false,
  })

  const renewal = createCustomerSessionRenewalCoordinator({
    getSnapshot: () => ({
      principalId: auth.customer?.id ?? null,
      sessionRevision: auth.sessionRevision,
      authenticated: auth.isAuthenticated,
      blocked: Boolean(auth.pendingPrincipalChange || auth.principalCheckInProgress),
    }),
    renew: async (principalId, recentUserActivity) => {
      const currentLease = getCustomerSessionAccessLease(principalId)
      const sharedMetadata = currentLease
        ? getSharedCustomerSessionRenewalMetadata(currentLease.sessionGeneration)
        : null
      if (sharedMetadata) return sharedMetadata
      return renewalApi<CustomerSessionRenewalResponse>('/public/customers/auth/session/renew', {
        method: 'POST',
        body: { recent_user_activity: recentUserActivity },
        cache: 'no-store',
        retry: 0,
        headers: { 'X-Expected-Principal': `customer:${principalId}` },
      })
    },
    withTransitionLock: operation => runSessionTransition(nuxtApp, operation),
    revalidate: () => nuxtApp.runWithContext(() => auth.handlePrincipalContextChanged()),
    broadcastRenewed: broadcastCustomerSessionRenewed,
    canInteract,
    now: getCustomerSessionClockNow,
  })

  const syncAuthState = (state: CustomerSessionRenewalWatchState, previous?: CustomerSessionRenewalWatchState) => {
    if (!auth.isAuthenticated || !auth.customer) {
      renewal.stop()
      return
    }
    if (state.blocked) {
      renewal.pause()
      return
    }
    const principalChanged = !previous || state.principalId !== previous.principalId || state.sessionRevision !== previous.sessionRevision
    if (previous?.blocked) void renewal.retryPendingSessionCheck()
    else if (principalChanged) void renewal.start()
    else void renewal.syncMetadata()
  }

  watch(
    () => ({
      principalId: auth.customer?.id ?? null,
      sessionRevision: auth.sessionRevision,
      blocked: Boolean(auth.pendingPrincipalChange || auth.principalCheckInProgress),
    }),
    syncAuthState,
    { immediate: true },
  )

  listenForCustomerSessionChanges(type => {
    if (type === 'customer-session-renewed') {
      if (canInteract()) void renewal.syncMetadata()
      return
    }

    clearCustomerSessionAccessLease()
    if (auth.isAuthenticated) {
      void renewal.checkAfterSessionSignal()
      return
    }
    void nuxtApp.runWithContext(() => auth.revalidateFromAnotherTab()).catch(() => {})
  })

  const noteTrustedActivity = (event: Event) => {
    if (!event.isTrusted || !canInteract()) return
    recordTrustedSessionActivity()
    void renewal.noteUserActivity()
  }

  for (const eventName of INTERACTION_EVENTS) {
    document.addEventListener(eventName, noteTrustedActivity, { capture: true, passive: true })
  }

  const noteTrustedWake = (event: Event) => {
    if (!event.isTrusted || !canInteract()) return
    void renewal.syncMetadata()
  }
  window.addEventListener('focus', noteTrustedWake)
  document.addEventListener('visibilitychange', noteTrustedWake)

  const syncAfterOnline = () => {
    if (canInteract()) void renewal.syncMetadata()
  }
  window.addEventListener('online', syncAfterOnline)

})
