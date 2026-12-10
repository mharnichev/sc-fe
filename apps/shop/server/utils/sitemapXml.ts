import type { H3Event } from 'h3'
import { shopSeoUrl } from '../../utils/shopSeo'
import { sitemapEtag } from './sitemapEtag'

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

const utf8ByteLength = (value: string) => {
  let bytes = 0
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xD800 && code <= 0xDBFF && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xDC00 && next <= 0xDFFF) index += 1
      bytes += 4
    }
    else bytes += 3
    if (bytes > 50 * 1024 * 1024) return bytes
  }
  return bytes
}

const validLastmod = (value: string | null | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(value)) return null
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp) || timestamp > Date.now()) return null
  const date = value.slice(0, 10)
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null
  return new Date(timestamp).toISOString()
}

const imageUrls = (values: string[] | undefined, siteUrl: string) => {
  const origin = new URL(siteUrl).origin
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
    const lastmod = validLastmod(entry.lastmod)
    const images = includeImages ? imageUrls(entry.image_urls, siteUrl) : []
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
  if (utf8ByteLength(xml) > 50 * 1024 * 1024) throw new Error('Sitemap XML exceeds the 50 MiB limit')
  return xml
}

export const sendSitemapXml = async (event: H3Event, xml: string, maxAge = 60) => {
  const etag = await sitemapEtag(xml)
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', `public, max-age=${maxAge}, stale-while-revalidate=300`)
  setHeader(event, 'ETag', etag)
  const requestTag = getRequestHeader(event, 'if-none-match')
  if (requestTag?.split(',').some(value => value.trim() === '*' || value.trim() === etag || value.trim() === `W/${etag}`)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
}
