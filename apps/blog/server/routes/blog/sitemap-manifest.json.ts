import { getBlogSitemapManifestItems } from '../../../data/sitemapManifest'
import { getLatestIndexableEditorialModifiedAt } from '../../utils/blogEditorialSitemap'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const editorialModifiedAt = await getLatestIndexableEditorialModifiedAt(config.apiBase).catch(() => {
    setHeader(event, 'cache-control', 'no-store')
    setHeader(event, 'retry-after', 30)
    throw createError({ statusCode: 503, statusMessage: 'Blog sitemap manifest temporarily unavailable' })
  })

  setHeader(event, 'content-type', 'application/json; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=60')
  setHeader(event, 'x-robots-tag', 'noindex')
  return { items: getBlogSitemapManifestItems(editorialModifiedAt) }
})
