import type { H3Event } from 'h3'
import type { ShopSitemapEntry } from './sitemapXml'
import { shopHttpLastModified } from '../../utils/shopSeo'
import { sendSitemapXml, sitemapUrlSetXml } from './sitemapXml'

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

export const shopSitemapBucketRoute = (pathname: string, appBaseUrl: string): ShopSitemapBucketRoute | null => {
  const basePath = new URL(appBaseUrl, 'http://localhost').pathname.replace(/\/+$/, '')
  if (basePath && pathname !== basePath && !pathname.startsWith(`${basePath}/`)) return null
  const path = basePath ? pathname.slice(basePath.length) || '/' : pathname
  const match = /^\/sitemap-(products|categories)-(\d+)\.xml$/.exec(path)
  if (!match) return null

  return { kind: match[1] as ShopSitemapBucketKind, bucket: match[2]! }
}

export const serveShopSitemapBucket = async (event: H3Event, route: ShopSitemapBucketRoute) => {
  const { apiBase, app, public: { siteUrl } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  if (!/^[1-9]\d*$/.test(route.bucket) || Number(route.bucket) > 2_147_483_647) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sitemap bucket' })
  }

  try {
    const collection = route.kind === 'products' ? 'product' : 'category'
    const url = `${apiBase.replace(/\/+$/, '')}/public/seo/sitemap/shop/${collection}/${route.bucket}`
    const snapshot = await $fetch<ShopSitemapSnapshot>(url, { retry: 0, timeout: 5000 })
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
