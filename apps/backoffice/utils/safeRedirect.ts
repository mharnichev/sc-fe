const redirectOrigin = 'https://backoffice.invalid'

export const safeInternalRedirectPath = (value: unknown) => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/'

  try {
    const url = new URL(value, redirectOrigin)
    if (url.origin !== redirectOrigin || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  }
  catch {
    return '/'
  }
}
