import type { CustomerSessionLease, CustomerSessionRenewalOptions, CustomerSessionRenewalResponse, CustomerSessionRenewalResult, CustomerSessionRenewalSnapshot, CustomerSessionSignalCheck, SessionRenewalError } from '~/types/customerSessionRenewal'

const RECENT_ACTIVITY_MS = 5 * 60 * 1000
const RETRY_DELAYS_MS = [1000, 5000, 15000, 60000]
const SESSION_SIGNAL_RETRY_DELAYS_MS = [1000, 5000, 15000, 30000]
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
  let inFlight: Promise<CustomerSessionRenewalResult> | null = null
  let inFlightKey = ''
  let inFlightExtends = false
  let queuedActivity = false
  let sessionSignalRevision = 0
  let sessionSignalPending = false
  let sessionSignalCheckActive = false
  let sessionSignalQueue: Promise<void> = Promise.resolve()
  let sessionSignalQueuedRevision = -1
  let sessionSignalRetryTimer: ReturnType<typeof setTimeout> | null = null
  let sessionSignalRetryIndex = 0

  const clearTimerIfSet = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }

  const clearExpiryTimer = () => {
    if (expiryTimer !== null) clearTimer(expiryTimer)
    expiryTimer = null
  }

  const clearSessionSignalRetry = () => {
    if (sessionSignalRetryTimer !== null) clearTimer(sessionSignalRetryTimer)
    sessionSignalRetryTimer = null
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

  const scheduleSessionSignalRetry = () => {
    if (!sessionSignalPending || sessionSignalRetryTimer !== null
      || sessionSignalRetryIndex >= SESSION_SIGNAL_RETRY_DELAYS_MS.length) return
    const delay = SESSION_SIGNAL_RETRY_DELAYS_MS[sessionSignalRetryIndex++]
    sessionSignalRetryTimer = setTimer(() => {
      sessionSignalRetryTimer = null
      if (sessionSignalPending) void enqueueSessionSignalCheck(false)
    }, delay)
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

  const requestRenewal = (recentUserActivity: boolean, announce: boolean, afterSessionSignal = false, forceExpiryCheck = false): Promise<CustomerSessionRenewalResult> => {
    if ((sessionSignalPending || sessionSignalCheckActive) && !afterSessionSignal) {
      if (recentUserActivity) queuedActivity = true
      return enqueueSessionSignalCheck(false).then(() => 'skipped')
    }
    const snapshot = readSnapshot()
    resetForSession(snapshot)
    if (!snapshot.authenticated || snapshot.principalId === null || snapshot.blocked) {
      clearTimerIfSet()
      return Promise.resolve('skipped')
    }

    const key = keyOf(snapshot)
    if (revalidatedSessionKey === key) return Promise.resolve('guarded')
    if (inFlight) {
      if (inFlightKey !== key) return inFlight.catch(() => {}).then(() => requestRenewal(recentUserActivity, announce, afterSessionSignal, forceExpiryCheck))
      if (forceExpiryCheck) {
        const previousRenewal = inFlight
        return previousRenewal.catch(() => {}).then(() => {
          if (!isCurrent(snapshot)) return 'stale'
          if (lease !== null && lease.expiresAt > now()) return 'success'
          return requestRenewal(false, false, false, true)
        })
      }
      if (recentUserActivity && !inFlightExtends) queuedActivity = true
      return inFlight.then(result => {
        if (queuedActivity && canExtendNow()) {
          queuedActivity = false
          return requestRenewal(true, true)
        }
        return result
      })
    }
    if (!forceExpiryCheck && !afterSessionSignal && now() < retryAt) return Promise.resolve('skipped')

    let task: Promise<CustomerSessionRenewalResult>
    const requestSignalRevision = sessionSignalRevision
    const operation = options.withTransitionLock(async () => {
      if (!isCurrent(snapshot)) return 'stale'
      const currentLease = lease
      const response = await options.renew(snapshot.principalId!, recentUserActivity)
      if (!isCurrent(snapshot) || requestSignalRevision !== sessionSignalRevision) return 'stale'

      const nextLease = parseLease(response)
      lease = nextLease
      const extended = currentLease !== null && nextLease.expiresAt > currentLease.expiresAt
      retryIndex = 0
      retryAt = 0

      if (nextLease.expiresAt <= now()) {
        revalidateOnce(snapshot)
        return 'guarded'
      }

      if (extended && announce) options.broadcastRenewed()
      scheduleLease(snapshot)
      if (nextLease.renewAfter !== null && nextLease.renewAfter <= now() && !extended) {
        if (recentUserActivity && canExtendNow()) scheduleRetry(snapshot, DUE_BUT_UNCHANGED_RETRY_MS)
      }
      return 'success'
    })

    task = operation.catch(error => {
      if (!isCurrent(snapshot) || requestSignalRevision !== sessionSignalRevision) return 'stale'
      const status = getHttpStatus(error)
      if (status === 401 || status === 409) {
        revalidateOnce(snapshot)
        return 'guarded'
      }
      if (recentUserActivity) scheduleRetry(snapshot)
      return 'transient'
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

  const enqueueSessionSignalCheck = (newSignal: boolean): Promise<void> => {
    if (newSignal) {
      sessionSignalRevision++
      sessionSignalRetryIndex = 0
      clearSessionSignalRetry()
      queuedActivity = false
    }
    sessionSignalPending = true
    const targetRevision = sessionSignalRevision
    if (sessionSignalQueuedRevision === targetRevision) return sessionSignalQueue
    sessionSignalQueuedRevision = targetRevision

    const check = sessionSignalQueue.catch(() => {}).then(async () => {
      if (targetRevision !== sessionSignalRevision) return
      sessionSignalCheckActive = true
      const previousRenewal = inFlight
      if (previousRenewal) await previousRenewal.catch(() => {})
      if (targetRevision !== sessionSignalRevision) return

      const result = await requestRenewal(false, false, true)
      if (targetRevision !== sessionSignalRevision) return
      const snapshot = readSnapshot()

      if (result === 'success') {
        sessionSignalPending = false
        sessionSignalRetryIndex = 0
        clearSessionSignalRetry()
        const shouldApplyActivity = queuedActivity && canExtendNow()
        queuedActivity = false
        if (shouldApplyActivity) {
          sessionSignalCheckActive = false
          await requestRenewal(true, true)
        }
        return
      }

      if (result === 'guarded') {
        sessionSignalPending = false
        sessionSignalRetryIndex = 0
        queuedActivity = false
        clearSessionSignalRetry()
        return
      }

      if (result === 'transient' || result === 'stale') {
        sessionSignalPending = snapshot.authenticated
        if (sessionSignalPending && !snapshot.blocked) scheduleSessionSignalRetry()
        return
      }

      if (!snapshot.authenticated) {
        sessionSignalPending = false
        sessionSignalRetryIndex = 0
        queuedActivity = false
        clearSessionSignalRetry()
      }
    }).finally(() => {
      if (sessionSignalQueuedRevision === targetRevision) sessionSignalQueuedRevision = -1
      sessionSignalCheckActive = false
    })

    sessionSignalQueue = check.then(() => {}, () => {})
    return sessionSignalQueue
  }

  const checkAfterSessionSignal: CustomerSessionSignalCheck = () => enqueueSessionSignalCheck(true)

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
      if (sessionSignalPending || sessionSignalCheckActive) {
        queuedActivity = true
        return enqueueSessionSignalCheck(false)
      }
      if (lease?.renewAfter === null) {
        if (lease.expiresAt <= now()) revalidateOnce(snapshot)
        return Promise.resolve()
      }
      if (!lease || lease.renewAfter <= now()) return requestRenewal(true, true)
      scheduleLease(snapshot)
      return Promise.resolve()
    },
    syncMetadata() {
      if (sessionSignalPending || sessionSignalCheckActive) return enqueueSessionSignalCheck(false)
      return requestRenewal(false, false)
    },
    checkAfterSessionSignal,
    retryPendingSessionCheck() {
      const snapshot = readSnapshot()
      if (!snapshot.authenticated || snapshot.blocked) return Promise.resolve()
      if (sessionSignalPending) return enqueueSessionSignalCheck(false)
      revalidatedSessionKey = ''
      return requestRenewal(false, false)
    },
    pause() {
      clearTimerIfSet()
      clearExpiryTimer()
      clearSessionSignalRetry()
    },
    stop() {
      clearTimerIfSet()
      clearExpiryTimer()
      clearSessionSignalRetry()
      sessionSignalRevision++
      sessionSignalPending = false
      sessionSignalRetryIndex = 0
      sessionSignalQueuedRevision = -1
      queuedActivity = false
      currentKey = ''
      lease = null
      lastUserActivityAt = 0
      retryIndex = 0
      retryAt = 0
      revalidatedSessionKey = ''
    },
  }
}
