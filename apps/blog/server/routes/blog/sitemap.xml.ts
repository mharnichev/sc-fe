import type { H3Event } from 'h3'
import { blogPostLastmod, isIndexableBlogPost, postMetadata } from '../../../data/postMetadata'
import { getBlogSitemapPageMetadata } from '../../../data/pageMetadata'
import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'
import { listIndexableEditorialPosts } from '../../utils/blogEditorialSitemap'
import type { BlogEditorialSitemapEntry } from '../../../data/blogEditorial'
import { blogCanonicalUrl } from '../../../utils/blogSeo'
import type { LocaleCode } from '../../../data/locale'

const xmlEscape = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

export const blogSitemapXml = (
  siteUrl: string,
  now?: number,
  editorialPosts: BlogEditorialSitemapEntry[] = [],
  locale: LocaleCode = 'uk',
) => {
  const configured = new URL(siteUrl)
  if (!['http:', 'https:'].includes(configured.protocol) || configured.username || configured.password || configured.search || configured.hash || configured.pathname.replace(/\/+$/, '') !== '/blog') {
    throw new Error('Invalid blog sitemap site URL')
  }
  const staticSlugs = new Set(Object.values(postMetadata).map(post => post.slug))
  const safeEditorialPosts = editorialPosts.filter(post =>
    !staticSlugs.has(post.slug)
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)
    && Number.isFinite(Date.parse(post.modified_at)),
  ).map(post => ({ ...post, modified_at: new Date(post.modified_at).toISOString() }))
  const latestEditorialDate = safeEditorialPosts
    .map(post => post.modified_at)
    .sort()
    .at(-1)
  const urls: Array<{ loc: string, lastmod?: string }> = [
    ...getBlogSitemapPageMetadata(now).map(({ path, lastmod }) => ({
      loc: blogCanonicalUrl(siteUrl, path, locale),
      lastmod: path === '/posts' && latestEditorialDate && latestEditorialDate > lastmod
        ? latestEditorialDate
        : lastmod,
    })),
    ...Object.values(postMetadata).filter(isIndexableBlogPost).flatMap((post) => {
      const lastmod = blogPostLastmod(post, now)
      return lastmod && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)
        ? [{ loc: blogCanonicalUrl(siteUrl, `/posts/${post.slug}`, locale), lastmod }]
        : []
    }),
    ...safeEditorialPosts.map((post) => ({
      loc: blogCanonicalUrl(siteUrl, `/posts/${post.slug}`, locale),
      lastmod: post.modified_at,
    })),
  ]

  if (urls.length > 50_000) throw new Error('Blog sitemap URL limit exceeded')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(({ loc, lastmod }) => [
      '  <url>',
      `    <loc>${xmlEscape(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      '  </url>',
    ].join('\n')),
    '</urlset>',
    '',
  ].join('\n')
}

interface BlogDocument {
  source: string
  xml: string
  etag: string
}

const previous = new Map<LocaleCode, BlogDocument>()
const pending = new Map<string, Promise<BlogDocument>>()

async function loadBlogDocument(apiBase: string, site: string, locale: LocaleCode) {
  const posts = await listIndexableEditorialPosts(apiBase, locale)
  // Static posts can become visible at midnight UTC without an editorial write.
  const now = Date.now()
  const source = JSON.stringify([site, locale, Math.floor(now / 86_400_000), posts])
  const cached = previous.get(locale)
  if (cached?.source === source) return cached
  const xml = blogSitemapXml(site, now, posts, locale)
  const document = { source, xml, etag: await sitemapEtag(xml) }
  if (source.length + xml.length <= 2 * 1024 * 1024) previous.set(locale, document)
  else previous.delete(locale)
  return document
}

export const serveBlogSitemap = async (event: H3Event, locale: LocaleCode = 'uk') => {
  const { apiBase, public: { siteUrl } } = useRuntimeConfig(event)
  const key = JSON.stringify([apiBase, siteUrl, locale])
  let task = pending.get(key)
  if (!task) {
    task = loadBlogDocument(apiBase, String(siteUrl), locale).finally(() => pending.delete(key))
    pending.set(key, task)
  }
  let document: BlogDocument
  try {
    document = await task
  }
  catch {
    setHeader(event, 'cache-control', 'no-store')
    setHeader(event, 'retry-after', 30)
    throw createError({ statusCode: 503, statusMessage: 'Blog sitemap temporarily unavailable' })
  }
  const { xml, etag } = document
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, no-cache')
  setHeader(event, 'ETag', etag)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
}

export default defineEventHandler(event => serveBlogSitemap(event, 'uk'))
