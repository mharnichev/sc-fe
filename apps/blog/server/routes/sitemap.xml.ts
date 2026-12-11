import { blogPostLastmod, isIndexableBlogPost, postMetadata } from '../../data/postMetadata'
import { getBlogSitemapPageMetadata } from '../../data/pageMetadata'
import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'
import { listIndexableEditorialPosts } from '../utils/blogEditorialSitemap'
import type { BlogEditorialSitemapEntry } from '../../data/blogEditorial'

const xmlEscape = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

export const blogSitemapXml = (siteUrl: string, now?: number, editorialPosts: BlogEditorialSitemapEntry[] = []) => {
  const configured = new URL(siteUrl)
  if (!['http:', 'https:'].includes(configured.protocol) || configured.username || configured.password || configured.search || configured.hash || configured.pathname.replace(/\/+$/, '') !== '/blog') {
    throw new Error('Invalid blog sitemap site URL')
  }
  const base = `${configured.origin}/blog`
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
      loc: path === '/' ? `${base}/` : `${base}${path}`,
      lastmod: path === '/posts' && latestEditorialDate && latestEditorialDate > lastmod
        ? latestEditorialDate
        : lastmod,
    })),
    ...Object.values(postMetadata).filter(isIndexableBlogPost).flatMap((post) => {
      const lastmod = blogPostLastmod(post, now)
      return lastmod && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)
        ? [{ loc: `${base}/posts/${post.slug}`, lastmod }]
        : []
    }),
    ...safeEditorialPosts.map((post) => ({
      loc: `${base}/posts/${post.slug}`,
      lastmod: post.modified_at,
    })),
  ]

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

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const editorialPosts = await listIndexableEditorialPosts(config.apiBase)
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=60')
  const xml = blogSitemapXml(String(config.public.siteUrl || ''), undefined, editorialPosts)
  const etag = await sitemapEtag(xml)
  setHeader(event, 'ETag', etag)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
})

