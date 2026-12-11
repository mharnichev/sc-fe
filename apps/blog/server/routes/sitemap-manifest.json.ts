import { getBlogSitemapManifestItems } from '../../data/sitemapManifest'
import { getLatestIndexableEditorialModifiedAt } from '../utils/blogEditorialSitemap'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const editorialModifiedAt = await getLatestIndexableEditorialModifiedAt(config.apiBase)
  setHeader(event, 'content-type', 'application/json; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=60')
  setHeader(event, 'x-robots-tag', 'noindex')
  return { items: getBlogSitemapManifestItems(editorialModifiedAt) }
})
