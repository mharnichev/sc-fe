import { createHash } from 'node:crypto'

interface HomeSnapshot {
  html: string
  gzip?: Promise<Uint8Array>
  etag: string
  expiresAt: number
  mediaRevision: string | null
}

const refreshMs = 30_000
const revision = (html: string) => 'W/"' + createHash('sha256').update(html).digest('hex') + '"'
export const pendingHomes = new Map<string, Promise<HomeSnapshot | undefined>>()
export const homeSnapshots = new Map<string, HomeSnapshot>()

// Read only the small publication marker from the internal file server.
export async function readMediaRevision(apiBase: string) {
  try {
    const url = new URL('/internal/barbers.revision', apiBase)
    const result = await fetch(url, { signal: AbortSignal.timeout(300), redirect: 'error' })
    const value = await result.text()
    return result.ok && /^[a-f0-9]{64}$/.test(value) ? value : null
  }
  catch {
    return null
  }
}

export default defineNitroPlugin((nitro) => {
  if (import.meta.dev || import.meta.prerender) return
  const config = useRuntimeConfig()
  const site = new URL(config.public.siteUrl)
  const shutdown = new AbortController()

  // Never promote a visitor's SSR response to a shared snapshot.
  async function render(path: string) {
    try {
      const mediaRevision = await readMediaRevision(config.apiBase)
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
      const snapshot = { html, etag, mediaRevision, expiresAt: Date.now() + 2 * refreshMs }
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
