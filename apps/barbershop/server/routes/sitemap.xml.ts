import { sitemapEtag } from '../utils/sitemapEtag'
import {
  createSitemapCache,
  SITEMAP_UPSTREAM_TIMEOUT_MS,
} from '../utils/sitemapCache'

type ShopSitemapBucket = {
  entity_type: 'product' | 'category'
  bucket: number
  count: number
  lastmod?: string
}

type ShopSitemapManifest = {
  version: string
  items: ShopSitemapBucket[]
}

const ROOT_SITEMAP_FRESH_MS = 60 * 1000
const ROOT_SITEMAP_MAX_STALE_MS = 60 * 60 * 1000
const sitemapCache = createSitemapCache(Date.now, ROOT_SITEMAP_FRESH_MS, ROOT_SITEMAP_MAX_STALE_MS)
const requiredSitemapPaths = ['/sitemap/barbershop.xml', '/blog/sitemap.xml', '/shop/sitemap-pages.xml']
const publicSitemapLeafPath = /^\/(?:sitemap\/[a-z\d]+(?:-[a-z\d]+)*|blog\/sitemap(?:-[a-z\d]+)*|shop\/sitemap(?:-[a-z\d]+)+)\.xml$/

const xmlEscape = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

const normalizedSiteUrl = (value: string) => {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Invalid sitemap site URL')
  }
  return url.origin
}

const normalizeLastmod = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return undefined
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined
}

const buildSitemapIndex = async (siteUrl: string, upstreamBase: string, extraPaths: string) => {
  const locations = new Map<string, string | undefined>()
  for (const path of [...requiredSitemapPaths, ...extraPaths.split(',').map(path => path.trim()).filter(Boolean)]) {
    if (!publicSitemapLeafPath.test(path)) throw new Error('Invalid public sitemap leaf path')
    locations.set(path, undefined)
  }

  const manifestUrl = `${upstreamBase.replace(/\/+$/, '')}/public/seo/sitemap/shop/manifest`
  const manifest = await $fetch<ShopSitemapManifest>(manifestUrl, {
    retry: 0,
    timeout: SITEMAP_UPSTREAM_TIMEOUT_MS,
  })
  if (!manifest || typeof manifest.version !== 'string' || !Array.isArray(manifest.items)) {
    throw new Error('Invalid shop sitemap manifest')
  }

  const seen = new Set<string>()
  for (const entry of manifest.items) {
    if (!entry || !['product', 'category'].includes(entry.entity_type)
      || !Number.isSafeInteger(entry.bucket) || entry.bucket < 1
      || !Number.isSafeInteger(entry.count) || entry.count < 0 || entry.count > 10_000) {
      throw new Error('Invalid shop sitemap bucket')
    }
    if (entry.count === 0) continue
    const key = `${entry.entity_type}:${entry.bucket}`
    if (seen.has(key)) throw new Error('Duplicate shop sitemap bucket')
    seen.add(key)
    const kind = entry.entity_type === 'product' ? 'products' : 'categories'
    locations.set(`/shop/sitemap-${kind}-${entry.bucket}.xml`, normalizeLastmod(entry.lastmod))
  }

  if (locations.size > 50_000) throw new Error('Sitemap index URL limit exceeded')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...Array.from(locations, ([path, lastmod]) => [
      `  <sitemap><loc>${xmlEscape(new URL(path, siteUrl).href)}</loc>`,
      lastmod ? `<lastmod>${lastmod}</lastmod>` : '',
      '</sitemap>',
    ].join('')),
    '</sitemapindex>',
    '',
  ].join('\n')
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const siteUrl = normalizedSiteUrl(String(config.public.siteUrl || ''))
  if (getRequestURL(event).host !== new URL(siteUrl).host) throw createError({ statusCode: 404 })

  let sitemap
  try {
    const upstreamBase = String(config.apiUpstreamBase || '').replace(/\/+$/, '')
    if (!upstreamBase) throw new Error('Missing sitemap upstream')
    const extraPaths = String(config.sitemapExtraPaths || '')
    sitemap = await sitemapCache(
      JSON.stringify([siteUrl, upstreamBase, extraPaths]),
      () => buildSitemapIndex(siteUrl, upstreamBase, extraPaths),
    )
  }
  catch (error) {
    console.error('[sitemap-index] Unable to read the public sitemap manifest', error)
    throw createError({ statusCode: 502, statusMessage: 'Unable to build the public sitemap index' })
  }

  const ageMs = Math.max(0, Date.now() - sitemap.fetchedAt)
  const xml = sitemap.xml
  const etag = await sitemapEtag(xml)
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', sitemap.freshness === 'fresh'
    ? `public, max-age=${Math.max(0, Math.floor((ROOT_SITEMAP_FRESH_MS - ageMs) / 1000))}, stale-while-revalidate=60`
    : 'no-store')
  setHeader(event, 'ETag', etag)
  setHeader(event, 'x-sitemap-freshness', sitemap.freshness)
  if (getRequestHeader(event, 'if-none-match') === etag) {
    setResponseStatus(event, 304)
    return null
  }
  if (sitemap.freshness === 'stale') setHeader(event, 'x-sitemap-error', 'upstream-unavailable')
  return xml
})
