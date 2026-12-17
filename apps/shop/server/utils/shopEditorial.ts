import type { H3Event } from 'h3'
import type { ShopSitemapEntry } from './sitemapXml'
import type { ShopEditorialSitemapResponse } from '../../types/shopEditorial'
import { validShopLastmod } from '../../utils/shopSeo'

export const SHOP_EDITORIAL_SITEMAP_TIMEOUT_MS = 5000
const EDITORIAL_PATH = /^\/(?:brands|editorial)\/[a-z0-9]+(?:-[a-z0-9]+)*$/

export const validateShopEditorialSitemap = (response: ShopEditorialSitemapResponse): ShopSitemapEntry[] => {
  if (!response || !Array.isArray(response.items) || response.items.length > 10_000) {
    throw new Error('Invalid Shop editorial sitemap response')
  }

  const seen = new Set<string>()
  return response.items.map((item) => {
    if (!item || typeof item.url_path !== 'string' || !EDITORIAL_PATH.test(item.url_path)) {
      throw new Error('Invalid Shop editorial sitemap path')
    }
    if (seen.has(item.url_path)) throw new Error('Duplicate Shop editorial sitemap path')
    seen.add(item.url_path)
    const lastmod = validShopLastmod(typeof item.lastmod === 'string' ? item.lastmod : undefined)
    if (!lastmod) throw new Error('Invalid Shop editorial sitemap lastmod')
    return { url_path: item.url_path, lastmod }
  })
}

export const loadShopEditorialSitemap = async (event: H3Event, locale: 'uk' | 'en' = 'uk') => {
  const { apiBase } = useRuntimeConfig(event)
  const upstreamBase = String(apiBase || '').replace(/\/+$/, '')
  if (!upstreamBase) throw new Error('Missing Shop editorial sitemap upstream')

  const response = await $fetch<ShopEditorialSitemapResponse>(`${upstreamBase}/public/shop-editorial/sitemap`, {
    retry: 0,
    timeout: SHOP_EDITORIAL_SITEMAP_TIMEOUT_MS,
    query: locale === 'en' ? { locale } : undefined,
  })
  return { entries: validateShopEditorialSitemap(response), hasTopProducts: response.has_top_products }
}
