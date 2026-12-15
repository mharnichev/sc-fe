import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { matchesIfNoneMatch } from '@shared-utils'
import { homeSnapshots } from './home'

const compress = promisify(gzip)
// Only pre-rendered documents can enter this map, keyed by Nitro's build-time asset ETag.
const staticGzip = new Map<string, Promise<Uint8Array>>()

export default defineNitroPlugin((nitro) => {
  if (import.meta.dev || import.meta.prerender) return
  const site = new URL(useRuntimeConfig().public.siteUrl)
  // Nitro checks the asset timestamp even when a different ETag was supplied.
  // If-None-Match takes precedence over If-Modified-Since (RFC 9110 §13.1.3).
  nitro.hooks.hook('request', (event) => {
    const headers = event.node.req.headers
    if ((event.method === 'GET' || event.method === 'HEAD') && headers['if-none-match']) {
      delete headers['if-modified-since']
    }
  })
  nitro.hooks.hook('beforeResponse', async (event, response) => {
    if ((event.method !== 'GET' && event.method !== 'HEAD') || getResponseStatus(event) !== 200
      || getResponseHeader(event, 'Content-Encoding') || getResponseHeader(event, 'Set-Cookie')
      || getRequestHeader(event, 'authorization')) return
    const url = getRequestURL(event)
    const policy = getResponseHeader(event, 'Cache-Control')
    const page = homeSnapshots.get(url.pathname)
    const snapshot = page?.html === response.body ? page : undefined
    const home = snapshot || event.path === '/' || event.path === '/en/'
    if (url.host !== site.host || (!home && policy !== 'public, no-cache' && policy !== 'private, no-cache')
      || String(policy).includes('no-store')) return
    const html = response.body
    if (typeof html !== 'string' && !Buffer.isBuffer(html)) return
    if (!String(getResponseHeader(event, 'Content-Type')).startsWith('text/html')) return
    const asset = Buffer.isBuffer(html) && getResponseHeader(event, 'ETag')
    const staticTag = typeof asset === 'string' ? asset : undefined
    const etag = snapshot?.etag ?? (staticTag ? 'W/' + staticTag : 'W/"' + createHash('sha256').update(html).digest('hex') + '"')
    setHeader(event, 'ETag', etag)
    setHeader(event, 'Cache-Control', policy === 'private, no-cache' ? 'private, no-cache, no-transform' : 'public, no-cache, no-transform')
    appendResponseHeader(event, 'Vary', 'Accept-Encoding')
    if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
      setResponseStatus(event, 304)
      removeResponseHeader(event, 'Content-Length')
      response.body = ''
      return
    }
    if (acceptsGzip(getRequestHeader(event, 'accept-encoding'))) {
      removeResponseHeader(event, 'Content-Length')
      if (event.method !== 'HEAD') {
        if (staticTag) {
          let compressed = staticGzip.get(staticTag)
          if (!compressed) {
            compressed = compress(html).catch((error) => {
              staticGzip.delete(staticTag)
              throw error
            })
            staticGzip.set(staticTag, compressed)
          }
          response.body = await compressed
        }
        else if (snapshot) response.body = await (snapshot.gzip ??= compress(html))
        else response.body = await compress(html)
      }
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
