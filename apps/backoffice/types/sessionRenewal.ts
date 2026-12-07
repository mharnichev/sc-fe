export interface AdminSessionRenewalResponse {
  expires_at: string
  absolute_expires_at: string
  renew_after: string | null
}

export interface AdminSessionLease {
  expiresAt: number
  absoluteExpiresAt: number
  renewAfter: number | null
}

export interface AdminSessionRenewalSnapshot {
  principalId: number | null
  sessionRevision: number
  authenticated: boolean
  blocked: boolean
}

export interface AdminSessionRenewalWatchState {
  principalId: number | null
  sessionRevision: number
  blocked: boolean
}

export interface AdminSessionRenewalOptions {
  getSnapshot: () => AdminSessionRenewalSnapshot
  renew: (principalId: number, recentUserActivity: boolean) => Promise<AdminSessionRenewalResponse>
  withTransitionLock: <T>(operation: () => Promise<T>) => Promise<T>
  revalidate: () => Promise<unknown>
  broadcastRenewed: () => void
  canInteract: () => boolean
  now?: () => number
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void
}

export type AdminSessionSignalCheck = () => Promise<void>

export type AdminSessionRenewalResult = 'success' | 'stale' | 'guarded' | 'transient' | 'skipped'

export interface SessionRenewalError {
  response?: { status?: number }
  statusCode?: number
}
