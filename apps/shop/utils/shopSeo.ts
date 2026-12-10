export const SHOP_CATALOG_PAGE_SIZE = 20

export const shopPublicPaths = ['/', '/catalog', '/brands', '/sale', '/top', '/contacts', '/delivery-payment'] as const

export type ShopPublicPath = (typeof shopPublicPaths)[number]

// Pinned to the last commit that changed these fixed pages: 8f0cbb9 (2026-11-25 14:20:41 +02:00).
export const shopStaticPageLastmods: Partial<Record<ShopPublicPath, string>> = {
  '/contacts': '2026-11-25T12:20:41Z',
  '/delivery-payment': '2026-11-25T12:20:41Z',
}

export const shopStaticPageLastmod = (path: ShopPublicPath) => shopStaticPageLastmods[path] ?? null

export const validShopLastmod = (value: string | null | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(value)) return null
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp) || timestamp > Date.now()) return null
  const date = value.slice(0, 10)
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null
  return new Date(timestamp).toISOString()
}

export const shopHttpLastModified = (value: string | null | undefined) => {
  const lastmod = validShopLastmod(value)
  return lastmod ? new Date(lastmod).toUTCString() : null
}

export const shopSeoUrl = (origin: string, base: string, path: string) =>
  new URL(base.replace(/\/+$/, '') + path, origin)

export const shopIndexableUrl = (origin: string, base: string, path: string, query: URLSearchParams) => {
  const pathname = path.replace(/\/+$/, '') || '/'
  const isListing = ['/catalog', '/sale', '/top'].includes(pathname)
  if (!shopPublicPaths.some(publicPath => publicPath === pathname) && !/^\/products\/[^/]+$/.test(pathname)) return null

  const url = shopSeoUrl(origin, base, pathname)
  for (const [key, value] of query) {
    if (key.startsWith('utm_') || ['gclid', 'fbclid', 'msclkid', 'srsltid'].includes(key)) continue
    if (!isListing || query.getAll(key).length > 1) return null
    if (key === 'category' && pathname === '/catalog' && /^[\p{L}\p{N}-]+$/u.test(value)) {
      url.searchParams.set(key, value)
    }
    else if (key === 'offset' && /^\d{1,9}$/.test(value)) {
      const offset = Number(value)
      if (offset % SHOP_CATALOG_PAGE_SIZE) return null
      if (offset) url.searchParams.set(key, String(offset))
    }
    else return null
  }
  url.searchParams.sort()
  return url.href
}
