const INVALID_PATH_CHARACTERS = /[\\?#\u0000-\u0020\u007f]/
const ENCODED_PATH_SEPARATOR = /%(?:2f|5c|00)/i
const INVALID_PERCENT_ENCODING = /%(?![\da-f]{2})/i
const ASCII_PATHNAME = /^[\x21-\x7e]+$/
const PRIVATE_PATH_PREFIXES = [
  '/booking',
  '/checkout',
  '/payment',
  '/cabinet',
  '/tracking',
  '/mock-fiscal-documents',
  '/newsletter/unsubscribe',
  '/security',
  '/auth',
  '/oauth',
  '/login',
  '/logout',
  '/account',
  '/password',
  '/token',
  '/callback',
  '/verify',
  '/.well-known',
]
const ASSET_PATH_SEGMENTS = new Set([
  '_nuxt',
  '_ipx',
  '_image',
  'assets',
  'images',
  'videos',
  'fonts',
  'brand-logos',
  'media',
])

const normalizeBasePath = (baseURL: string) => {
  if (!baseURL.startsWith('/') || baseURL.startsWith('//') || INVALID_PATH_CHARACTERS.test(baseURL)) return null

  try {
    const parsed = new URL(baseURL, 'https://soulcuts.invalid')
    if (parsed.origin !== 'https://soulcuts.invalid' || parsed.search || parsed.hash) return null
    return parsed.pathname.replace(/\/+$/, '')
  }
  catch {
    return null
  }
}

const isSafeRootPathname = (path: string, asciiOnly = false) => {
  if (!path.startsWith('/') || path.startsWith('//') || INVALID_PATH_CHARACTERS.test(path)) return false
  if (asciiOnly && !ASCII_PATHNAME.test(path)) return false
  if (ENCODED_PATH_SEPARATOR.test(path) || INVALID_PERCENT_ENCODING.test(path)) return false

  try {
    const decodedPath = decodeURIComponent(path)
    if (decodedPath.split('/').some(segment => segment === '.' || segment === '..')) return false

    const parsed = new URL(path, 'https://soulcuts.invalid')
    return parsed.origin === 'https://soulcuts.invalid'
      && !parsed.search
      && !parsed.hash
  }
  catch {
    return false
  }
}

export const publicSiteRedirectSourcePath = (routePath: string, baseURL: string) => {
  const basePath = normalizeBasePath(baseURL)
  if (basePath === null || !isSafeRootPathname(routePath)) return null

  const pathWithoutBase = basePath && (routePath === basePath || routePath.startsWith(`${basePath}/`))
    ? routePath.slice(basePath.length) || '/'
    : routePath
  const routeSuffix = pathWithoutBase === '/' ? '' : pathWithoutBase

  return `${basePath}${routeSuffix}` || '/'
}

export const isPublicSiteRedirectPath = (path: string) => {
  if (!isSafeRootPathname(path)) return false

  let lowercasePath: string
  try {
    lowercasePath = decodeURIComponent(path).toLowerCase()
  }
  catch {
    return false
  }
  if (lowercasePath === '/api' || lowercasePath.startsWith('/api/')) return false

  const routePathWithoutLocale = lowercasePath.replace(/^\/en(?=\/|$)/, '') || '/'
  const routePathWithoutSection = routePathWithoutLocale.replace(/^\/(?:shop|blog)(?=\/|$)/, '') || '/'
  const routePath = routePathWithoutSection.replace(/^\/en(?=\/|$)/, '') || '/'
  if (PRIVATE_PATH_PREFIXES.some(prefix => routePath === prefix || routePath.startsWith(`${prefix}/`))) return false
  if (routePath.split('/').some(segment => ASSET_PATH_SEGMENTS.has(segment))) return false
  if (/\.[a-z\d]{1,10}$/.test(routePath)) return false

  return true
}

export const isSafePublicSiteRedirectLocation = (value: unknown): value is string =>
  typeof value === 'string'
  && ASCII_PATHNAME.test(value)
  && isSafeRootPathname(value, true)
  && isPublicSiteRedirectPath(value)

export const getPublicSiteRedirectLocation = (resolution: unknown) => {
  if (!resolution || typeof resolution !== 'object' || !('location' in resolution)) return null

  const location = Reflect.get(resolution, 'location')
  return isSafePublicSiteRedirectLocation(location) ? location : null
}

export const publicSiteRedirectRoutePath = (location: string, baseURL: string) => {
  const basePath = normalizeBasePath(baseURL)
  if (basePath === null || !isSafePublicSiteRedirectLocation(location)) return null

  if (basePath && location !== basePath && !location.startsWith(`${basePath}/`)) return null

  const routePath = basePath ? location.slice(basePath.length) || '/' : location
  return isSafeRootPathname(routePath, true) ? routePath : null
}

export const isSamePublicSiteRedirectPath = (sourcePath: string, location: string) => {
  if (!isSafeRootPathname(sourcePath) || !isSafePublicSiteRedirectLocation(location)) return false

  const normalize = (path: string) => decodeURIComponent(path).replace(/\/+$/, '') || '/'
  return normalize(sourcePath) === normalize(location)
}
