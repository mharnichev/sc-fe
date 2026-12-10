import { blogSitemapLeaves } from '../../data/sitemapManifest'

export default defineEventHandler((event) => {
  setHeader(event, 'content-type', 'application/json; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=900')
  setHeader(event, 'x-robots-tag', 'noindex')
  return { items: blogSitemapLeaves }
})
