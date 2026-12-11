import type { H3Event } from 'h3'
import type { ShopSitemapEntry } from './sitemapXml'
import { shopHttpLastModified, validShopLastmod } from '../../utils/shopSeo'
import { sendSitemapXml, sitemapUrlSetXml } from './sitemapXml'

export const SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS = 5000
export const SHOP_SITEMAP_MAX_BUCKET = 2_147_483_647

export type ShopSitemapBucketKind = 'products' | 'categories'

export type ShopSitemapBucketRoute = {
  bucket: string
  kind: ShopSitemapBucketKind
}

export type ShopSitemapSnapshot = {
  version: string
  lastmod?: string | null
  items: ShopSitemapEntry[]
}

export type ShopSitemapManifestItem = {
  path: string
  lastmod?: string
}

export type ShopSitemapManifest = {
  items: ShopSitemapManifestItem[]
}

type ShopSitemapManifestBucket = {
  entity_type: 'product' | 'category'
  bucket: number
  count: number
  lastmod?: string | null
}

type ShopApiSitemapManifest = {
  version: string
  items: ShopSitemapManifestBucket[]
}

export const buildShopSitemapManifest = (
  manifest: ShopApiSitemapManifest,
  appBaseUrl: string,
): ShopSitemapManifest => {
  if (!manifest || typeof manifest.version !== 'string' || !Array.isArray(manifest.items)) {
    throw new Error('Invalid shop sitemap manifest')
  }

  const shopPath = new URL(appBaseUrl, 'http://localhost').pathname.replace(/\/+$/, '')
  const items: ShopSitemapManifestItem[] = [{ path: `${shopPath}/sitemap-pages.xml` }]
  const seen = new Set<string>()

  for (const entry of manifest.items) {
    if (!entry || !['product', 'category'].includes(entry.entity_type)
      || !Number.isSafeInteger(entry.bucket) || entry.bucket < 1 || entry.bucket > SHOP_SITEMAP_MAX_BUCKET
      || !Number.isSafeInteger(entry.count) || entry.count < 0 || entry.count > 10_000) {
      throw new Error('Invalid shop sitemap bucket')
    }
    if (entry.count === 0) continue

    const key = `${entry.entity_type}:${entry.bucket}`
    if (seen.has(key)) throw new Error('Duplicate shop sitemap bucket')
    seen.add(key)

    const kind = entry.entity_type === 'product' ? 'products' : 'categories'
    const path = `${shopPath}/sitemap-${kind}-${entry.bucket}.xml`
    const lastmod = validShopLastmod(typeof entry.lastmod === 'string' ? entry.lastmod : undefined)
    items.push(lastmod ? { path, lastmod } : { path })
  }

  if (items.length > 50_000) throw new Error('Sitemap manifest URL limit exceeded')
  return { items }
}

export const loadShopSitemapManifest = async (event: H3Event): Promise<ShopSitemapManifest> => {
  const { apiBase, app, public: { searchIndexingEnabled } } = useRuntimeConfig(event)
  if (searchIndexingEnabled !== true) return { items: [] }

  const upstreamBase = String(apiBase || '').replace(/\/+$/, '')
  if (!upstreamBase) throw new Error('Missing shop sitemap upstream')

  const manifest = await $fetch<ShopApiSitemapManifest>(`${upstreamBase}/public/seo/sitemap/shop/manifest`, {
    retry: 0,
    timeout: SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS,
  })
  return buildShopSitemapManifest(manifest, app.baseURL)
}

export const shopSitemapBucketRoute = (pathname: string, appBaseUrl: string): ShopSitemapBucketRoute | null => {
  const basePath = new URL(appBaseUrl, 'http://localhost').pathname.replace(/\/+$/, '')
  if (basePath && pathname !== basePath && !pathname.startsWith(`${basePath}/`)) return null
  const path = basePath ? pathname.slice(basePath.length) || '/' : pathname
  const match = /^\/sitemap-(products|categories)-(\d+)\.xml$/.exec(path)
  if (!match) return null

  return { kind: match[1] as ShopSitemapBucketKind, bucket: match[2]! }
}

export const serveShopSitemapBucket = async (event: H3Event, route: ShopSitemapBucketRoute) => {
  const { apiBase, app, public: { siteUrl, searchIndexingEnabled } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  if (!/^[1-9]\d*$/.test(route.bucket) || Number(route.bucket) > SHOP_SITEMAP_MAX_BUCKET) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sitemap bucket' })
  }
  if (searchIndexingEnabled !== true) return sendSitemapXml(event, sitemapUrlSetXml([], siteUrl, app.baseURL), null)

  try {
    const collection = route.kind === 'products' ? 'product' : 'category'
    const url = `${apiBase.replace(/\/+$/, '')}/public/seo/sitemap/shop/${collection}/${route.bucket}`
    const snapshot = await $fetch<ShopSitemapSnapshot>(url, {
      retry: 0,
      timeout: SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS,
    })
    if (!snapshot || typeof snapshot.version !== 'string' || !Array.isArray(snapshot.items)) {
      throw new Error(`Invalid ${collection} sitemap snapshot`)
    }

    const lastModified = shopHttpLastModified(snapshot.lastmod)
    if (lastModified) setHeader(event, 'Last-Modified', lastModified)

    const xml = sitemapUrlSetXml(snapshot.items, siteUrl, app.baseURL, route.kind === 'products')
    return sendSitemapXml(event, xml)
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 404) throw error
    console.error(`[shop-sitemap] Unable to read ${route.kind} sitemap bucket`, error)
    throw createError({ statusCode: 503, statusMessage: `${route.kind} sitemap temporarily unavailable` })
  }
}
