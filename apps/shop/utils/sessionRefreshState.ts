import type { CustomerSessionAccessLease, CustomerSessionRenewalResponse, StoredCustomerSessionRenewalMetadata } from '~/types/customerSessionRenewal'

const RECENT_ACTIVITY_MS = 5 * 60 * 1000
const SHARED_RENEWAL_METADATA_KEY = 'soulcuts:shop:last-access-lease'
const ACCESS_REFRESH_WINDOW_MS = 30 * 1000
const MAX_ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000
const REFRESH_REQUEST_ID_KEY = 'soulcuts:shop:pending-refresh-id'
const REFRESH_REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SESSION_GENERATION_PATTERN = /^[0-9a-f]{32}$/i

let accessLease: CustomerSessionAccessLease | null = null
let lastTrustedActivityAt = 0
let serverClockOffsetMs = 0

const isValidRenewalResponse = (response: CustomerSessionRenewalResponse) => {
  const serverTime = Date.parse(response.server_time)
  const accessExpiresAt = Date.parse(response.access_expires_at)
  const idleExpiresAt = Date.parse(response.idle_expires_at)
  const absoluteExpiresAt = Date.parse(response.absolute_expires_at)
  return Number.isFinite(serverTime) && Number.isFinite(accessExpiresAt) && Number.isFinite(idleExpiresAt)
    && Number.isFinite(absoluteExpiresAt) && SESSION_GENERATION_PATTERN.test(response.session_generation)
    && accessExpiresAt > serverTime && accessExpiresAt - serverTime <= MAX_ACCESS_TOKEN_TTL_MS
    && accessExpiresAt <= idleExpiresAt && idleExpiresAt <= absoluteExpiresAt
}

export const updateCustomerSessionServerTime = (serverTime: string) => {
  const serverTimeMs = Date.parse(serverTime)
  if (Number.isFinite(serverTimeMs)) serverClockOffsetMs = serverTimeMs - Date.now()
}

export const getCustomerSessionClockNow = () => Date.now() + serverClockOffsetMs

export const recordTrustedSessionActivity = (at = Date.now()) => {
  lastTrustedActivityAt = at
}

export const hasRecentTrustedSessionActivity = (now = Date.now()) =>
  now - lastTrustedActivityAt <= RECENT_ACTIVITY_MS

export const getCustomerSessionAccessLease = (principalId: number | null) =>
  accessLease?.principalId === principalId ? accessLease : null

export const bindCustomerSessionAccessLease = (principalId: number, sessionGeneration: string) => {
  if (!Number.isSafeInteger(principalId) || principalId <= 0 || !accessLease || accessLease.principalId !== null
    || accessLease.sessionGeneration !== sessionGeneration) return null
  accessLease = { ...accessLease, principalId }
  return accessLease
}

export const getSharedCustomerSessionRenewalMetadata = (sessionGeneration?: string, minimumObservedAt?: number) => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(SHARED_RENEWAL_METADATA_KEY)
    if (!raw) return null
    const cached = JSON.parse(raw) as StoredCustomerSessionRenewalMetadata
    const observedAt = cached.observedAt
    const response = cached.response
    const now = Date.now()
    if (typeof observedAt !== 'number' || observedAt > now || typeof cached.sessionGeneration !== 'string'
      || !response || !isValidRenewalResponse(response) || cached.sessionGeneration !== response.session_generation
    ) {
      window.localStorage.removeItem(SHARED_RENEWAL_METADATA_KEY)
      return null
    }
    if ((sessionGeneration !== undefined && cached.sessionGeneration !== sessionGeneration)
      || (minimumObservedAt !== undefined && observedAt < minimumObservedAt)) return null
    const estimatedServerNow = Date.parse(response.server_time) + now - observedAt
    if (Date.parse(response.access_expires_at) - estimatedServerNow <= ACCESS_REFRESH_WINDOW_MS) return null
    return response
  }
  catch {
    return null
  }
}

export const setCustomerSessionAccessLease = (principalId: number | null, response: CustomerSessionRenewalResponse, publishSharedMetadata = true) => {
  const accessExpiresAt = Date.parse(response.access_expires_at)
  const idleExpiresAt = Date.parse(response.idle_expires_at)
  const absoluteExpiresAt = Date.parse(response.absolute_expires_at)
  if (!isValidRenewalResponse(response)
    || accessExpiresAt > idleExpiresAt || idleExpiresAt > absoluteExpiresAt) return null
  updateCustomerSessionServerTime(response.server_time)
  const observedAt = Date.now()
  accessLease = { principalId, accessExpiresAt, sessionGeneration: response.session_generation, observedAt }
  if (publishSharedMetadata) {
    try {
      window.localStorage.setItem(SHARED_RENEWAL_METADATA_KEY, JSON.stringify({
        observedAt,
        sessionGeneration: response.session_generation,
        response,
      }))
    }
    catch {
      // Shared metadata only avoids duplicate requests; it is never required for auth.
    }
  }
  return accessLease
}

export const clearCustomerSessionAccessLease = (clearSharedMetadata = false) => {
  const sessionGeneration = accessLease?.sessionGeneration
  accessLease = null
  lastTrustedActivityAt = 0
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(SHARED_RENEWAL_METADATA_KEY)
      if (!raw) return
      const cached = JSON.parse(raw) as StoredCustomerSessionRenewalMetadata
      if (clearSharedMetadata || (sessionGeneration && cached.sessionGeneration === sessionGeneration)) {
        window.localStorage.removeItem(SHARED_RENEWAL_METADATA_KEY)
      }
    }
    catch { /* Shared metadata is disposable. */ }
  }
}

export const getPendingCustomerRefreshId = () => {
  if (typeof window === 'undefined') throw new Error('Refresh request storage is unavailable.')
  const storage = window.localStorage
  const storedId = storage.getItem(REFRESH_REQUEST_ID_KEY)
  if (storedId && REFRESH_REQUEST_ID_PATTERN.test(storedId)) return storedId
  if (storedId) storage.removeItem(REFRESH_REQUEST_ID_KEY)
  const id = window.crypto.randomUUID()
  storage.setItem(REFRESH_REQUEST_ID_KEY, id)
  return id
}

export const clearPendingCustomerRefreshId = (id?: string) => {
  if (typeof window === 'undefined') return
  try {
    const storage = window.localStorage
    if (id === undefined || storage.getItem(REFRESH_REQUEST_ID_KEY) === id) storage.removeItem(REFRESH_REQUEST_ID_KEY)
  }
  catch {
    // Cleanup must not hide a successful server-side session transition.
  }
}
