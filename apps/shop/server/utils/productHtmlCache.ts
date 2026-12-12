export interface CachedProductHtml {
  body: string
  revision: string
  sequence: number
  expiresAt: number
  robotsTag: string
  lastModified?: string
  contentUpdatedAt?: string
}

const MAX_ENTRIES = 64
const MAX_BODY_BYTES = 192 * 1024
export const PRODUCT_HTML_CACHE_TTL_MS = 5 * 60 * 1000
export const PRODUCT_HTML_CACHE_CONTROL = 'private, no-store, no-transform'
const cache = new Map<string, CachedProductHtml>()
let sequence = 0

export const nextProductRenderSequence = () => ++sequence

export const readProductHtml = (key: string, revision: string): CachedProductHtml | undefined => {
  const entry = cache.get(key)
  if (!entry || entry.revision !== revision || entry.expiresAt <= Date.now()) return
  cache.delete(key)
  cache.set(key, entry)
  return entry
}

export const saveProductHtml = (key: string, entry: Omit<CachedProductHtml, 'expiresAt'>) => {
  if (new TextEncoder().encode(entry.body).byteLength > MAX_BODY_BYTES || (cache.get(key)?.sequence ?? 0) > entry.sequence) return
  cache.delete(key)
  cache.set(key, { ...entry, expiresAt: Date.now() + PRODUCT_HTML_CACHE_TTL_MS })
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}
