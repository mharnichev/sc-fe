import { serveShopSitemapBucket, shopSitemapBucketRoute } from '../utils/shopSitemap'

export default defineEventHandler(async (event) => {
  const { app } = useRuntimeConfig(event)
  const route = shopSitemapBucketRoute(getRequestURL(event).pathname, app.baseURL)
  if (!route) return

  return serveShopSitemapBucket(event, route)
})
