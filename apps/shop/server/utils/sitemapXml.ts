import type { H3Event } from 'h3'
import { shopSeoUrl, validShopLastmod } from '../../utils/shopSeo'
import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'

export type ShopSitemapEntry = {
  url_path: string
  lastmod?: string | null
  image_urls?: string[]
}

const xmlEscape = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

const imageUrls = (values: string[] | undefined, origin: string) => {
  const urls = new Set<string>()
  for (const value of values || []) {
    if (typeof value !== 'string' || !value.trim()) continue
    try {
      const url = new URL(value, origin)
      if (url.origin !== origin || url.username || url.password || url.pathname === '/') continue
      url.hash = ''
      urls.add(url.href)
      if (urls.size === 4) break
    }
    catch {
      // Ignore malformed image URLs while preserving the product URL.
    }
  }
  return [...urls]
}

export const sitemapUrlSetXml = (
  entries: ShopSitemapEntry[],
  siteUrl: string,
  appBase: string,
  includeImages = false,
) => {
  if (!Array.isArray(entries) || entries.length > 10_000) throw new Error('Invalid sitemap bucket size')
  const urls = new Set<string>()
  const locations: string[] = []
  const origin = new URL(siteUrl).origin
  const appPath = new URL(appBase, siteUrl).pathname.replace(/\/+$/, '')

  for (const entry of entries) {
    if (!entry || typeof entry.url_path !== 'string' || !entry.url_path.startsWith('/')
      || entry.url_path.startsWith('//') || entry.url_path.includes('?')
      || entry.url_path.includes('#') || entry.url_path.includes('\\')) {
      throw new Error('Invalid canonical sitemap path')
    }
    const segments = entry.url_path.split('/').slice(1)
    if (segments.at(-1) === '') segments.pop()
    if (segments.some(segment => !segment)) throw new Error('Empty sitemap path segments are not allowed')
    for (const segment of segments) {
      let decoded: string
      try {
        decoded = decodeURIComponent(segment)
        if (decoded.includes('%')) decoded = decodeURIComponent(decoded)
      }
      catch {
        throw new Error('Invalid encoded sitemap path')
      }
      if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
        throw new Error('Sitemap path traversal is not allowed')
      }
    }
    const url = shopSeoUrl(siteUrl, appBase, entry.url_path)
    if (url.origin !== origin || (appPath && !url.pathname.startsWith(`${appPath}/`) && url.pathname !== appPath)) {
      throw new Error('Sitemap path is outside the configured shop base')
    }
    const loc = url.href
    if (urls.has(loc)) throw new Error('Duplicate canonical sitemap path')
    urls.add(loc)
    const lastmod = validShopLastmod(entry.lastmod)
    const images = includeImages ? imageUrls(entry.image_urls, origin) : []
    locations.push([
      '  <url>',
      `    <loc>${xmlEscape(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      ...images.map(url => `    <image:image><image:loc>${xmlEscape(url)}</image:loc></image:image>`),
      '  </url>',
    ].join('\n'))
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    includeImages
      ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'
      : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...locations,
    '</urlset>',
    '',
  ].join('\n')
  if (new TextEncoder().encode(xml).byteLength > 50 * 1024 * 1024) throw new Error('Sitemap XML exceeds the 50 MiB limit')
  return xml
}

export interface ProductSitemapDocument {
  xml: string
  etag: string
  version: string
  lastmod?: string | null
}

export const productSitemapDocument = async (
  entries: ShopSitemapEntry[], site: string, base: string, version: string, lastmod?: string | null,
): Promise<ProductSitemapDocument> => {
  const xml = sitemapUrlSetXml(entries, site, base, true)
  return { xml, etag: await sitemapEtag(xml), version, lastmod }
}

export const sendSitemapXml = async (
  event: H3Event, document: string | ProductSitemapDocument, maxAge: number | null = 60,
) => {
  const xml = typeof document === 'string' ? document : document.xml
  const etag = typeof document === 'string' ? await sitemapEtag(xml) : document.etag
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  const cacheControl = typeof document === 'string'
    ? `public, max-age=${maxAge}, stale-while-revalidate=300`
    : 'public, no-cache'
  setHeader(event, 'Cache-Control', maxAge === null ? 'no-store' : cacheControl)
  setHeader(event, 'ETag', etag)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
}
