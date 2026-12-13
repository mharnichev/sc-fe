import { shopIndexableUrl } from '../../utils/shopSeo'
import { isPrivateShopPath, shopPath, shopRoutePath } from '../../utils/shopPaths'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const request = getRequestURL(event)
  const locale = request.pathname === '/en/shop' || request.pathname.startsWith('/en/shop/') ? 'en' : 'uk'
  const path = shopRoutePath(request.pathname)
  const base = shopPath('/', locale).replace(/\/+$/, '')

  if (request.host !== new URL(config.public.siteUrl).host
    || isPrivateShopPath(request.pathname)
    || (path !== '/robots.txt' && path !== '/sitemap.xml'
      && !shopIndexableUrl(config.public.siteUrl, base, path, request.searchParams))) {
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow')
  }
  else if (config.public.searchIndexingEnabled !== true) {
    setHeader(event, 'X-Robots-Tag', 'noindex, follow')
  }
})
