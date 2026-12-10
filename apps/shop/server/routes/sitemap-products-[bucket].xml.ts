import type { ShopSitemapEntry } from '../utils/sitemapXml'
import { sendSitemapXml, sitemapUrlSetXml } from '../utils/sitemapXml'

export default defineEventHandler(async (event) => {
  const { apiBase, app, public: { siteUrl } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  const bucket = getRouterParam(event, 'bucket') || ''
  if (!/^[1-9]\d*$/.test(bucket) || !Number.isSafeInteger(Number(bucket))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sitemap bucket' })
  }
  try {
    const url = `${apiBase.replace(/\/+$/, '')}/public/seo/sitemap/shop/product/${bucket}`
    const snapshot = await $fetch<{ version: string, items: ShopSitemapEntry[] }>(url, { retry: 0, timeout: 5000 })
    if (!snapshot || typeof snapshot.version !== 'string' || !Array.isArray(snapshot.items)) {
      throw new Error('Invalid product sitemap snapshot')
    }
    const xml = sitemapUrlSetXml(snapshot.items, siteUrl, app.baseURL, true)
    return sendSitemapXml(event, xml)
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 404) throw error
    console.error('[shop-sitemap] Unable to read product sitemap bucket', error)
    throw createError({ statusCode: 503, statusMessage: 'Product sitemap temporarily unavailable' })
  }
})
