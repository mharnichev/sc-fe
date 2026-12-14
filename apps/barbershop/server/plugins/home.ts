import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { matchesIfNoneMatch } from '@shared-utils'

interface HomeSnapshot {
  html: string
  gzip?: Promise<Uint8Array>
  etag: string
  expiresAt: number
}

const refreshMs = 30_000
const compress = promisify(gzip)
const revision = (html: string) => 'W/"' + createHash('sha256').update(html).digest('hex') + '"'
export const pendingHomes = new Map<string, Promise<HomeSnapshot | undefined>>()
export const homeSnapshots = new Map<string, HomeSnapshot>()

export default defineNitroPlugin((nitro) => {
  if (import.meta.dev || import.meta.prerender) return
  const site = new URL(useRuntimeConfig().public.siteUrl)
  const shutdown = new AbortController()

  // Render only known, anonymous documents. Never promote a visitor's SSR response.
  // The same validator applies on a cold render, a forced refresh and a snapshot hit.
  nitro.hooks.hook('beforeResponse', async (event, response) => {
    if ((event.path !== '/' && event.path !== '/en/') || (event.method !== 'GET' && event.method !== 'HEAD')
      || getResponseStatus(event) !== 200 || typeof response.body !== 'string'
      || getRequestURL(event).host !== site.host || getRequestHeader(event, 'authorization')
      || getResponseHeader(event, 'Set-Cookie') || getResponseHeader(event, 'Content-Encoding')
      || String(getResponseHeader(event, 'Cache-Control')).includes('no-store')) return

    const html = response.body
    const page = homeSnapshots.get(event.path)
    const snapshot = page?.html === html ? page : undefined
    const etag = snapshot?.etag ?? revision(html)
    setHeader(event, 'ETag', etag)
    setHeader(event, 'Cache-Control', 'public, no-cache, no-transform')
    appendResponseHeader(event, 'Vary', 'Accept-Encoding')
    if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
      setResponseStatus(event, 304)
      response.body = ''
      return
    }
    if (acceptsGzip(getRequestHeader(event, 'accept-encoding'))) {
      if (event.method !== 'HEAD') {
        response.body = await (snapshot ? (snapshot.gzip ??= compress(html)) : compress(html))
      }
      setHeader(event, 'Content-Encoding', 'gzip')
    }
    if (event.method === 'HEAD') response.body = ''
  })

  async function render(path: string) {
    try {
      const result = await nitro.localFetch(path, {
        headers: { host: site.host, 'x-forwarded-proto': site.protocol.slice(0, -1), 'cache-control': 'no-cache' },
        redirect: 'manual',
        signal: shutdown.signal,
      })
      if (result.status !== 200 || result.headers.has('set-cookie')) {
        await result.body?.cancel()
        return
      }
      const html = await result.text()
      const etag = result.headers.get('etag') ?? revision(html)
      const snapshot = { html, etag, expiresAt: Date.now() + 2 * refreshMs }
      if (result.headers.get('cache-control')?.includes('no-store')) return { ...snapshot, expiresAt: 0 }
      homeSnapshots.set(path, snapshot)
      return snapshot
    }
    catch (error) {
      if (!shutdown.signal.aborted) console.warn('[home] Unable to refresh', path, error)
    }
  }

  const refresh = async () => {
    await Promise.all(['/', '/en/'].map((path) => {
      const task = render(path).finally(() => pendingHomes.delete(path))
      pendingHomes.set(path, task)
      return task
    }))
    if (!shutdown.signal.aborted) timer = setTimeout(refresh, refreshMs)
  }
  let timer = setTimeout(refresh, 0)
  nitro.hooks.hookOnce('close', () => {
    shutdown.abort()
    clearTimeout(timer)
  })
})

function acceptsGzip(header = '') {
  return header.split(',').some((value) => {
    const [encoding, quality] = value.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/)
    return encoding === 'gzip' && (quality === undefined || Number(quality) > 0)
  })
}
