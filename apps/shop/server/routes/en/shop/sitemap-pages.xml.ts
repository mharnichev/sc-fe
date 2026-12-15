import { serveShopSitemapPages } from '../../shop/sitemap-pages.xml'

export default defineEventHandler(event => serveShopSitemapPages(event, 'en'))
