import {
  isPublicSiteRedirectPath,
  publicSiteRedirectRoutePath,
  publicSiteRedirectSourcePath,
} from '@shared-utils'

const INVALID_PATH_CHARACTERS = /[\\?#\u0000-\u0020\u007f]/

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

export const shopRedirectSourcePath = (routePath: string, baseURL: string) => {
  const sourcePath = publicSiteRedirectSourcePath(routePath, baseURL)
  return sourcePath && isPublicSiteRedirectPath(sourcePath) ? sourcePath : null
}

export const shopRedirectRoutePath = (location: string, baseURL: string) =>
  publicSiteRedirectRoutePath(location, baseURL)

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
