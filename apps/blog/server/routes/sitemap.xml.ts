import { blogPostLastmod, isIndexableBlogPost, postMetadata } from '../../data/postMetadata'
import { getBlogSitemapPageMetadata } from '../../data/pageMetadata'
import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'

const xmlEscape = (value: string) => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

export const blogSitemapXml = (siteUrl: string, now?: number) => {
  const configured = new URL(siteUrl)
  if (!['http:', 'https:'].includes(configured.protocol) || configured.username || configured.password || configured.search || configured.hash || configured.pathname.replace(/\/+$/, '') !== '/blog') {
    throw new Error('Invalid blog sitemap site URL')
  }
  const base = `${configured.origin}/blog`
  const urls: Array<{ loc: string, lastmod?: string }> = [
    ...getBlogSitemapPageMetadata(now).map(({ path, lastmod }) => ({
      loc: path === '/' ? `${base}/` : `${base}${path}`,
      lastmod,
    })),
    ...Object.values(postMetadata).filter(isIndexableBlogPost).flatMap((post) => {
      const lastmod = blogPostLastmod(post, now)
      return lastmod && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)
        ? [{ loc: `${base}/posts/${post.slug}`, lastmod }]
        : []
    }),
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
  const config = useRuntimeConfig()
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=900')
  const xml = blogSitemapXml(String(config.public.siteUrl || ''))
  const etag = await sitemapEtag(xml)
  setHeader(event, 'ETag', etag)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
})

