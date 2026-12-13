import { loadShopSitemapManifest, type ShopSitemapManifest } from '../../utils/shopSitemap'

export default defineEventHandler(async (event) => {
  let manifest: ShopSitemapManifest
  try {
    manifest = await loadShopSitemapManifest(event)
  }
  catch (error) {
    console.error('[shop-sitemap-manifest] Unable to read the public sitemap manifest', error)
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    throw createError({ statusCode: 503, statusMessage: 'Shop sitemap manifest temporarily unavailable' })
  }

  setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'X-Robots-Tag', 'noindex, nofollow')
  return manifest
})
