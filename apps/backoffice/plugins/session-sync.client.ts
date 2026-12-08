import { runSessionTransition } from '@shared-utils'
import type { AdminSessionRenewalResponse, AdminSessionRenewalWatchState } from '~/types/sessionRenewal'
import { broadcastBackofficeSessionRenewed, listenForBackofficeSessionChanges } from '~/utils/sessionSync'
import { createAdminSessionRenewalCoordinator } from '~/utils/sessionRenewal'
import { clearAdminSessionAccessLease, getAdminSessionAccessLease, getAdminSessionClockNow, getSharedAdminSessionRenewalMetadata, recordTrustedSessionActivity } from '~/utils/sessionRefreshState'

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const

export default defineNuxtPlugin(nuxtApp => {
  const auth = useAuthStore()
  const route = useRoute()
  const canInteract = () => document.visibilityState === 'visible' && document.hasFocus()
  const renewalApi = useApi({
    logoutOnUnauthorized: false,
    revalidateOnPrincipalConflict: false,
  })

  const renewal = createAdminSessionRenewalCoordinator({
    getSnapshot: () => ({
      principalId: auth.user?.id ?? null,
      sessionRevision: auth.sessionRevision,
      authenticated: auth.isAuthenticated,
      blocked: Boolean(auth.pendingPrincipalChange || auth.principalCheckInProgress),
    }),
    renew: async (principalId, recentUserActivity) => {
      const currentLease = getAdminSessionAccessLease(principalId)
      const sharedMetadata = currentLease
        ? getSharedAdminSessionRenewalMetadata(currentLease.sessionGeneration)
        : null
      if (sharedMetadata) return sharedMetadata
      return renewalApi<AdminSessionRenewalResponse>('/backoffice/auth/session/renew', {
        method: 'POST',
        body: { recent_user_activity: recentUserActivity },
        cache: 'no-store',
        retry: 0,
        headers: { 'X-Expected-Principal': `admin:${principalId}` },
      })
    },
    withTransitionLock: operation => runSessionTransition(nuxtApp, operation),
    revalidate: () => nuxtApp.runWithContext(() => auth.handlePrincipalContextChanged()),
    broadcastRenewed: broadcastBackofficeSessionRenewed,
    canInteract,
    now: getAdminSessionClockNow,
  })

  const syncAuthState = (state: AdminSessionRenewalWatchState, previous?: AdminSessionRenewalWatchState) => {
    if (!auth.isAuthenticated || !auth.user) {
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

  const revalidateGuestSession = async () => {
    try {
      await nuxtApp.runWithContext(() => auth.revalidateFromAnotherTab())
    }
    catch {
      // The store keeps the current principal unavailable until a later check succeeds.
    }
    if (!auth.pendingPrincipalChange && !auth.isAuthenticated && route.path !== '/login') await navigateTo('/login')
  }

  watch(
    () => ({
      principalId: auth.user?.id ?? null,
      sessionRevision: auth.sessionRevision,
      blocked: Boolean(auth.pendingPrincipalChange || auth.principalCheckInProgress),
    }),
    syncAuthState,
    { immediate: true },
  )

  listenForBackofficeSessionChanges(type => {
    if (type === 'backoffice-session-renewed') {
      if (canInteract()) void renewal.syncMetadata()
      return
    }

    clearAdminSessionAccessLease()
    if (auth.isAuthenticated) {
      void renewal.checkAfterSessionSignal()
      return
    }
    void revalidateGuestSession()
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
