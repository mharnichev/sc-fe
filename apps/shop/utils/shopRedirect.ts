const INVALID_PATH_CHARACTERS = /[\\?#\u0000-\u001f\u007f]/
const ENCODED_PATH_SEPARATOR = /%(?:2f|5c|00)/i
const INVALID_PERCENT_ENCODING = /%(?![\da-f]{2})/i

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

const isSafeInternalPath = (path: string) =>
  path.startsWith('/')
  && !path.startsWith('//')
  && !INVALID_PATH_CHARACTERS.test(path)
  && !ENCODED_PATH_SEPARATOR.test(path)
  && !INVALID_PERCENT_ENCODING.test(path)

export const shopRedirectSourcePath = (routePath: string, baseURL: string) => {
  const basePath = normalizeBasePath(baseURL)
  if (basePath === null || !isSafeInternalPath(routePath)) return null

  const pathWithoutBase = basePath && (routePath === basePath || routePath.startsWith(`${basePath}/`))
    ? routePath.slice(basePath.length) || '/'
    : routePath
  const routeSuffix = pathWithoutBase === '/' ? '' : pathWithoutBase

  return `${basePath}${routeSuffix}` || '/'
}

export const shopRedirectRoutePath = (location: string, baseURL: string) => {
  const basePath = normalizeBasePath(baseURL)
  if (basePath === null || !isSafeInternalPath(location)) return null

  try {
    const parsed = new URL(location, 'https://soulcuts.invalid')
    if (parsed.origin !== 'https://soulcuts.invalid' || parsed.search || parsed.hash) return null
    if (parsed.pathname !== location) return null

    if (basePath && parsed.pathname !== basePath && !parsed.pathname.startsWith(`${basePath}/`)) return null

    const routePath = basePath ? parsed.pathname.slice(basePath.length) || '/' : parsed.pathname
    if (!isSafeInternalPath(routePath)) return null
    return routePath
  }
  catch {
    return null
  }
}

export const isSameShopRoute = (currentPath: string, targetPath: string, baseURL: string) => {
  const basePath = normalizeBasePath(baseURL)
  if (basePath === null) return false

  const withoutBase = (path: string) =>
    basePath && (path === basePath || path.startsWith(`${basePath}/`))
      ? path.slice(basePath.length) || '/'
      : path
  const normalize = (path: string) => withoutBase(path).replace(/\/+$/, '') || '/'
  return normalize(currentPath) === normalize(targetPath)
}
