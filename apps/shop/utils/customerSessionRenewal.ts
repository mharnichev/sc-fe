import type { CustomerSessionLease, CustomerSessionRenewalOptions, CustomerSessionRenewalResponse, CustomerSessionRenewalSnapshot, CustomerSessionSignalCheck, SessionRenewalError } from '~/types/customerSessionRenewal'

const RECENT_ACTIVITY_MS = 5 * 60 * 1000
const RETRY_DELAYS_MS = [1000, 5000, 15000, 60000]
const DUE_BUT_UNCHANGED_RETRY_MS = 60 * 60 * 1000

const parseLease = (response: CustomerSessionRenewalResponse): CustomerSessionLease => {
  const expiresAt = Date.parse(response.expires_at)
  const absoluteExpiresAt = Date.parse(response.absolute_expires_at)
  const renewAfter = response.renew_after === null ? null : Date.parse(response.renew_after)
  if (!Number.isFinite(expiresAt) || !Number.isFinite(absoluteExpiresAt) || absoluteExpiresAt < expiresAt
    || (renewAfter !== null && (!Number.isFinite(renewAfter) || renewAfter > expiresAt))) {
    throw new Error('Invalid customer session renewal metadata.')
  }
  return { expiresAt, absoluteExpiresAt, renewAfter }
}

const getHttpStatus = (error: unknown) => {
  const cause = error as SessionRenewalError
  return cause.response?.status ?? cause.statusCode
}

export const createCustomerSessionRenewalCoordinator = (options: CustomerSessionRenewalOptions) => {
  const now = options.now ?? Date.now
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs))
  const clearTimer = options.clearTimer ?? (timer => clearTimeout(timer))
  const maxTimerDelay = 2_147_483_647
  let timer: ReturnType<typeof setTimeout> | null = null
  let expiryTimer: ReturnType<typeof setTimeout> | null = null
  let currentKey = ''
  let lease: CustomerSessionLease | null = null
  let lastUserActivityAt = 0
  let retryIndex = 0
  let retryAt = 0
  let revalidatedSessionKey = ''
  let inFlight: Promise<void> | null = null
  let inFlightKey = ''
  let inFlightExtends = false
  let queuedActivity = false
  let sessionSignalRevision = 0
  let sessionSignalInProgress: Promise<void> | null = null

  const clearTimerIfSet = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }

  const clearExpiryTimer = () => {
    if (expiryTimer !== null) clearTimer(expiryTimer)
    expiryTimer = null
  }

  const readSnapshot = () => options.getSnapshot()
  const keyOf = (snapshot: CustomerSessionRenewalSnapshot) => `${snapshot.principalId}:${snapshot.sessionRevision}`
  const isCurrent = (snapshot: CustomerSessionRenewalSnapshot) => {
    const current = readSnapshot()
    return current.authenticated && !current.blocked
      && current.principalId === snapshot.principalId
      && current.sessionRevision === snapshot.sessionRevision
  }

  const resetForSession = (snapshot: CustomerSessionRenewalSnapshot) => {
    const key = snapshot.authenticated && snapshot.principalId !== null ? keyOf(snapshot) : ''
    if (key === currentKey) return
    clearTimerIfSet()
    clearExpiryTimer()
    currentKey = key
    lease = null
    lastUserActivityAt = 0
    retryIndex = 0
    retryAt = 0
    revalidatedSessionKey = ''
  }

  const revalidateOnce = (snapshot: CustomerSessionRenewalSnapshot) => {
    const key = keyOf(snapshot)
    if (revalidatedSessionKey === key) return
    revalidatedSessionKey = key
    clearTimerIfSet()
    clearExpiryTimer()
    void options.revalidate().catch(() => {})
  }

  const canExtendNow = () => now() - lastUserActivityAt <= RECENT_ACTIVITY_MS && options.canInteract()

  const scheduleRetry = (snapshot: CustomerSessionRenewalSnapshot, overrideDelay?: number) => {
    if (!isCurrent(snapshot) || !canExtendNow()) return
    clearTimerIfSet()
    const delay = overrideDelay ?? RETRY_DELAYS_MS[Math.min(retryIndex, RETRY_DELAYS_MS.length - 1)]
    retryIndex++
    retryAt = now() + delay
    timer = setTimer(() => {
      timer = null
      if (canExtendNow()) void requestRenewal(true, true)
    }, delay)
  }

  const scheduleLease = (snapshot: CustomerSessionRenewalSnapshot) => {
    clearTimerIfSet()
    clearExpiryTimer()
    if (!isCurrent(snapshot) || !lease) return

    const expiresAt = lease.expiresAt
    const scheduleExpiryCheck = () => {
      const delay = Math.min(maxTimerDelay, Math.max(0, expiresAt - now()))
      expiryTimer = setTimer(() => {
        expiryTimer = null
        if (!isCurrent(snapshot) || lease?.expiresAt !== expiresAt) return
        if (now() < expiresAt) {
          scheduleExpiryCheck()
          return
        }
        void requestRenewal(false, false, false, true)
      }, delay)
    }
    scheduleExpiryCheck()

    if (lease.renewAfter === null || lease.renewAfter >= lease.expiresAt || lease.renewAfter <= now() || !canExtendNow()) return
    const delay = Math.min(maxTimerDelay, Math.max(0, lease.renewAfter - now()))
    timer = setTimer(() => {
      timer = null
      if (canExtendNow()) void requestRenewal(true, true)
    }, delay)
  }

  const requestRenewal = (recentUserActivity: boolean, announce: boolean, afterSessionSignal = false, forceExpiryCheck = false): Promise<void> => {
    if (sessionSignalInProgress && !afterSessionSignal) {
      if (recentUserActivity) queuedActivity = true
      return sessionSignalInProgress
    }
    const snapshot = readSnapshot()
    resetForSession(snapshot)
    if (!snapshot.authenticated || snapshot.principalId === null || snapshot.blocked) {
      clearTimerIfSet()
      return Promise.resolve()
    }

    const key = keyOf(snapshot)
    if (revalidatedSessionKey === key) return Promise.resolve()
    if (inFlight) {
      if (inFlightKey !== key) return inFlight.catch(() => {}).then(() => requestRenewal(recentUserActivity, announce, afterSessionSignal, forceExpiryCheck))
      if (forceExpiryCheck) {
        const previousRenewal = inFlight
        return previousRenewal.catch(() => {}).then(() => {
          if (!isCurrent(snapshot) || (lease !== null && lease.expiresAt > now())) return
          return requestRenewal(false, false, false, true)
        })
      }
      if (recentUserActivity && !inFlightExtends) queuedActivity = true
      return inFlight.then(() => {
        if (queuedActivity && canExtendNow()) {
          queuedActivity = false
          return requestRenewal(true, true)
        }
      })
    }
    if (!forceExpiryCheck && now() < retryAt) return Promise.resolve()

    let task: Promise<void>
    const requestSignalRevision = sessionSignalRevision
    const operation = options.withTransitionLock(async () => {
      if (!isCurrent(snapshot)) return
      const currentLease = lease
      const response = await options.renew(snapshot.principalId!, recentUserActivity)
      if (!isCurrent(snapshot) || requestSignalRevision !== sessionSignalRevision) return

      const nextLease = parseLease(response)
      lease = nextLease
      const extended = currentLease !== null && nextLease.expiresAt > currentLease.expiresAt
      retryIndex = 0
      retryAt = 0

      if (nextLease.expiresAt <= now()) {
        revalidateOnce(snapshot)
        return
      }

      if (extended && announce) options.broadcastRenewed()
      scheduleLease(snapshot)
      if (nextLease.renewAfter !== null && nextLease.renewAfter <= now() && !extended) {
        if (recentUserActivity && canExtendNow()) scheduleRetry(snapshot, DUE_BUT_UNCHANGED_RETRY_MS)
      }
    })

    task = operation.catch(error => {
      if (!isCurrent(snapshot) || requestSignalRevision !== sessionSignalRevision) return
      const status = getHttpStatus(error)
      if (status === 401 || status === 409) {
        revalidateOnce(snapshot)
        return
      }
      if (recentUserActivity) scheduleRetry(snapshot)
    }).finally(() => {
      if (inFlight === task) {
        inFlight = null
        inFlightKey = ''
        inFlightExtends = false
      }
    })
    inFlight = task
    inFlightKey = key
    inFlightExtends = recentUserActivity
    return task
  }

  const checkAfterSessionSignal: CustomerSessionSignalCheck = () => {
    if (sessionSignalInProgress) return sessionSignalInProgress.then(() => checkAfterSessionSignal())
    sessionSignalRevision++
    queuedActivity = false
    const previousRenewal = inFlight
    const check = (previousRenewal ? previousRenewal.catch(() => {}) : Promise.resolve())
      .then(() => requestRenewal(false, false, true))
    let tracked: Promise<void>
    tracked = check.finally(() => {
      if (sessionSignalInProgress !== tracked) return
      sessionSignalInProgress = null
      const shouldApplyActivity = queuedActivity && canExtendNow()
      queuedActivity = false
      if (shouldApplyActivity) void requestRenewal(true, true)
    })
    sessionSignalInProgress = tracked
    return tracked
  }

  return {
    start() {
      resetForSession(readSnapshot())
      return requestRenewal(false, false)
    },
    noteUserActivity() {
      lastUserActivityAt = now()
      const snapshot = readSnapshot()
      resetForSession(snapshot)
      if (!snapshot.authenticated || snapshot.principalId === null || snapshot.blocked) return Promise.resolve()
      if (lease?.renewAfter === null) {
        if (lease.expiresAt <= now()) revalidateOnce(snapshot)
        return Promise.resolve()
      }
      if (!lease || lease.renewAfter <= now()) return requestRenewal(true, true)
      scheduleLease(snapshot)
      return Promise.resolve()
    },
    syncMetadata() {
      return requestRenewal(false, false)
    },
    checkAfterSessionSignal,
    pause() {
      clearTimerIfSet()
      clearExpiryTimer()
    },
    stop() {
      clearTimerIfSet()
      clearExpiryTimer()
      currentKey = ''
      lease = null
      lastUserActivityAt = 0
      retryIndex = 0
      retryAt = 0
      revalidatedSessionKey = ''
    },
  }
}
