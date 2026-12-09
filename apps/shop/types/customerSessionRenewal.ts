export interface CustomerSessionRenewalResponse {
  session_generation: string
  server_time: string
  access_expires_at: string
  idle_expires_at: string
  absolute_expires_at: string
}

export interface StoredCustomerSessionRenewalMetadata {
  observedAt?: unknown
  sessionGeneration?: unknown
  response?: CustomerSessionRenewalResponse
}

export interface CustomerSessionLease {
  accessExpiresAt: number
  idleExpiresAt: number
  absoluteExpiresAt: number
}

export interface CustomerSessionAccessLease {
  principalId: number | null
  accessExpiresAt: number
  sessionGeneration: string
  observedAt: number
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
