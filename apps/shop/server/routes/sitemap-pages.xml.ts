import { shopPublicPaths, shopStaticPageLastmod } from '../../utils/shopSeo'
import { sendSitemapXml, sitemapUrlSetXml } from '../utils/sitemapXml'

export default defineEventHandler((event) => {
  const { app, public: { siteUrl } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  const xml = sitemapUrlSetXml(shopPublicPaths.map(url_path => ({
    url_path,
    lastmod: shopStaticPageLastmod(url_path),
  })), siteUrl, app.baseURL)
  return sendSitemapXml(event, xml)
})
