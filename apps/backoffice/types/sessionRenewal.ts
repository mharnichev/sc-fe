export interface AdminSessionRenewalResponse {
  session_generation: string
  server_time: string
  access_expires_at: string
  idle_expires_at: string
  absolute_expires_at: string
}

export interface AdminAuthenticatedSessionResponse extends AdminSessionRenewalResponse {
  next_step: 'authenticated'
  recovery_codes?: string[] | null
}

export interface AdminSessionLoginChallenge {
  next_step: 'totp_setup' | 'totp_code'
  challenge_expires_at: string
  recovery_codes?: string[] | null
}

export type AdminSessionLoginResponse = AdminAuthenticatedSessionResponse | AdminSessionLoginChallenge

export interface AdminTotpSetupResponse {
  secret: string
  otpauth_uri: string
}

export type AdminTotpResetResponse =
  | { next_step: 'totp_setup', requires_setup: true }
  | (AdminAuthenticatedSessionResponse & { requires_setup: false })

export interface StoredAdminSessionRenewalMetadata {
  observedAt?: unknown
  sessionGeneration?: unknown
  response?: AdminSessionRenewalResponse
}

export interface AdminSessionLease {
  accessExpiresAt: number
  idleExpiresAt: number
  absoluteExpiresAt: number
}

export interface AdminSessionAccessLease {
  principalId: number | null
  accessExpiresAt: number
  sessionGeneration: string
  observedAt: number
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
