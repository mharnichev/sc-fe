import { serveShopSitemapBucket, shopSitemapBucketRoute } from '../utils/shopSitemap'

export default defineEventHandler(async (event) => {
  const route = shopSitemapBucketRoute(getRequestURL(event).pathname, '/shop/')
  if (!route) return

  return serveShopSitemapBucket(event, route)
})
