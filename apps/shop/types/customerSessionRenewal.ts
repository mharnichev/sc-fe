export interface CustomerSessionRenewalResponse {
  expires_at: string
  absolute_expires_at: string
  renew_after: string | null
}

export interface CustomerSessionLease {
  expiresAt: number
  absoluteExpiresAt: number
  renewAfter: number | null
}

export interface CustomerSessionRenewalSnapshot {
  principalId: number | null
  sessionRevision: number
  authenticated: boolean
  blocked: boolean
}

export interface CustomerSessionRenewalWatchState {
  principalId: number | null
  sessionRevision: number
  blocked: boolean
}

export interface CustomerSessionRenewalOptions {
  getSnapshot: () => CustomerSessionRenewalSnapshot
  renew: (principalId: number, recentUserActivity: boolean) => Promise<CustomerSessionRenewalResponse>
  withTransitionLock: <T>(operation: () => Promise<T>) => Promise<T>
  revalidate: () => Promise<unknown>
  broadcastRenewed: () => void
  canInteract: () => boolean
  now?: () => number
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void
}

export type CustomerSessionSignalCheck = () => Promise<void>

export type CustomerSessionRenewalResult = 'success' | 'stale' | 'guarded' | 'transient' | 'skipped'

export interface SessionRenewalError {
  response?: { status?: number }
  statusCode?: number
}
