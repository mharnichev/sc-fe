import { masterPhotoPath } from '../../../utils/masterPhoto'

export default defineEventHandler(async (event) => {
  const method = getMethod(event)
  if (method !== 'GET' && method !== 'HEAD') {
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
  }

  const url = getRequestURL(event)
  if (!url.pathname.startsWith('/media/') || url.pathname.includes('..')) {
    throw createError({ statusCode: 404, statusMessage: 'Media not found' })
  }

  const config = useRuntimeConfig()
  const photo = masterPhotoPath.exec(url.pathname)?.[1]
  const resize = photo && /^\?width=(160|480|800)$/.test(url.search)
  const upstream = resize
    ? new URL(`${config.apiBase.replace(/\/+$/, '')}/public/barber-photos/${photo}`)
    : new URL(url.pathname, photo ? config.apiBase : config.apiUpstreamBase)
  upstream.search = url.search

  const headers = new Headers()
  if (photo) {
    for (const key of ['if-none-match', 'if-modified-since']) {
      const validator = getRequestHeader(event, key)
      if (validator) headers.set(key, validator)
    }
  }

  const response = await $fetch.raw(upstream.href, {
    method,
    headers,
    responseType: 'stream',
    ignoreResponseError: true,
    retry: 0,
  })
  setResponseStatus(event, response.status)
  for (const key of ['content-type', 'cache-control', 'etag', 'last-modified']) {
    const value = response.headers.get(key)
    if (value) setHeader(event, key, value)
  }
  if (photo && !response.headers.has('cache-control')) {
    // Originals have versioned filenames, but only the variant endpoint checks publication.
    const cacheable = response.status === 304
      || (response.ok && response.headers.get('content-type')?.startsWith('image/'))
    setHeader(event, 'cache-control', cacheable ? 'private, max-age=300, no-transform' : 'no-store')
  }

  if (method === 'HEAD' || response.status === 304) return ''
  return response._data
})
