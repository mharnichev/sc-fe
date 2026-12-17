import type { H3Event } from 'h3'
import { shopPublicPaths, shopStaticPageLastmod } from '../../../utils/shopSeo'
import type { ShopSitemapEntry } from '../../utils/sitemapXml'
import { loadShopEditorialSitemap } from '../../utils/shopEditorial'
import { sendSitemapXml, sitemapUrlSetXml } from '../../utils/sitemapXml'

const SHOP_SITEMAP_URL_LIMIT = 10_000

export const serveShopSitemapPages = async (event: H3Event, locale: 'uk' | 'en' = 'uk') => {
  const { public: { siteUrl, searchIndexingEnabled } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })
  const base = locale === 'en' ? '/en/shop/' : '/shop/'
  if (searchIndexingEnabled !== true) return sendSitemapXml(event, sitemapUrlSetXml([], siteUrl, base), null)

  let editorialEntries: ShopSitemapEntry[]
  let hasTopProducts: boolean
  try {
    const sitemap = await loadShopEditorialSitemap(event, locale)
    editorialEntries = sitemap.entries
    hasTopProducts = sitemap.hasTopProducts
  }
  catch (error) {
    console.error('[shop-sitemap-pages] Unable to read Shop editorial sitemap entries', error)
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    throw createError({ statusCode: 503, statusMessage: 'Shop editorial sitemap temporarily unavailable' })
  }

  const staticEntries = shopPublicPaths.filter(path => path !== '/top' || hasTopProducts).map(url_path => ({
    url_path,
    lastmod: shopStaticPageLastmod(url_path),
  }))
  if (staticEntries.length + editorialEntries.length > SHOP_SITEMAP_URL_LIMIT) {
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    throw createError({ statusCode: 503, statusMessage: 'Shop pages sitemap URL limit exceeded' })
  }

  const xml = sitemapUrlSetXml([...staticEntries, ...editorialEntries], siteUrl, base)
  return sendSitemapXml(event, xml)
}

export default defineEventHandler(event => serveShopSitemapPages(event, 'uk'))
