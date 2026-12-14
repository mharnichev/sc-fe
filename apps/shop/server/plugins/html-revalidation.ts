import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { matchesIfNoneMatch } from '@shared-utils'
import { shopStaticPageLastmods } from '../../utils/shopSeo'
import { isPrivateShopPath, shopRoutePath } from '../../utils/shopPaths'

const compress = promisify(gzip)

export default defineNitroPlugin((nitro) => {
  if (import.meta.dev || import.meta.prerender) return

  // Run after SSR and middleware hits. A conditional catalog request still
  // reads current prices and stock before deciding whether to reuse HTML.
  nitro.hooks.hook('beforeResponse', async (event, response) => {
    if ((event.method !== 'GET' && event.method !== 'HEAD') || getResponseStatus(event) !== 200
      || typeof response.body !== 'string' || getResponseHeader(event, 'Content-Encoding')) return
    const url = getRequestURL(event)
    const path = shopRoutePath(url.pathname)
    // Include brand, editorial and category HTML. Never turn API, payload,
    // error or personal responses into revalidatable public documents.
    if (!/^\/(?:en\/)?shop\//.test(url.pathname) || isPrivateShopPath(url.pathname)
      || !String(getResponseHeader(event, 'Content-Type')).startsWith('text/html')) return
    const listing = !path.startsWith('/products/')
    const info = Object.hasOwn(shopStaticPageLastmods, path)
    const existing = getResponseHeader(event, 'ETag')
    if (!listing && !event.context.publicProductSeo) return
    if (url.host !== new URL(useRuntimeConfig(event).public.siteUrl).host) return
    if (String(getResponseHeader(event, 'Cache-Control')).includes('no-store')) return

    const cookie = getRequestHeader(event, 'cookie')
    if (getResponseHeader(event, 'Set-Cookie') || getRequestHeader(event, 'authorization')
      || (listing && !info && cookie && !/^shop-locale=(uk|en)$/.test(cookie.trim()))) {
      setHeader(event, 'Cache-Control', 'private, no-store')
      return
    }
    if (!listing && !existing) return

    const etag = existing || 'W/"' + createHash('sha256').update(response.body).digest('hex') + '"'
    if (typeof etag !== 'string') return
    setHeader(event, 'ETag', etag)
    // Keep Cloudflare from rewriting the validated HTML. Compress it here instead.
    setHeader(event, 'Cache-Control', info ? 'public, no-cache, no-transform' : 'private, no-cache, no-transform')
    appendResponseHeader(event, 'Vary', 'Accept-Encoding')
    if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
      setResponseStatus(event, 304)
      response.body = ''
      return
    }
    if (acceptsGzip(getRequestHeader(event, 'accept-encoding'))) {
      if (event.method !== 'HEAD') response.body = await compress(response.body)
      setHeader(event, 'Content-Encoding', 'gzip')
    }
    if (event.method === 'HEAD') response.body = ''
  })
})

function acceptsGzip(header = '') {
  return header.split(',').some((value) => {
    const [encoding, quality] = value.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/)
    return encoding === 'gzip' && (quality === undefined || Number(quality) > 0)
  })
}
