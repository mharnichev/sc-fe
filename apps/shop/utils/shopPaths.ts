import type { RouteLocationRaw } from 'vue-router'

const section = /^\/(?:en\/)?shop(?=\/|[?#]|$)/
const privateRoute = /^\/(?:cabinet|checkout|favorites|general-balance|mock-fiscal-documents|payment|tracking|status|products\/id)(?:\/|[?#]|$)/

export const shopRoutePath = (path: string) => path.replace(section, '') || '/'
export const isPrivateShopPath = (path: string) => privateRoute.test(shopRoutePath(path))

export const shopPath = (path: string, locale: string) => {
  if (!path.startsWith('/') || path.startsWith('//')) return path
  const relative = shopRoutePath(path)
  const base = locale === 'en' && !privateRoute.test(relative) ? '/en/shop' : '/shop'
  return base + (relative.startsWith('/') ? relative : '/' + relative)
}

export const shopDestination = (to: RouteLocationRaw, locale: string): RouteLocationRaw => {
  if (typeof to === 'string') return shopPath(to, locale)
  if ('path' in to && to.path) return { ...to, path: shopPath(to.path, locale) }
  return to
}
