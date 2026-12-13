import { matchesIfNoneMatch } from '@shared-utils'
import { createHash } from 'node:crypto'
import { shopStaticPageLastmods } from '../../utils/shopSeo'

interface StaticShopPage {
  body: string
  etag: string
  headers: Headers
}

const paths = new Set(['/shop', '/en/shop'].flatMap(prefix =>
  Object.keys(shopStaticPageLastmods).map(page => prefix + page),
))
const pages = new Map<string, Promise<StaticShopPage | undefined>>()

// Render only the requested document with deployment config and no visitor state.
const getStaticShopPage = (path: string, site: URL) => {
  const cached = pages.get(path)
  if (cached) return cached

  const render = async () => {
    try {
      const response = await useNitroApp().localFetch(path, {
        headers: { host: site.host, 'x-forwarded-proto': site.protocol.slice(0, -1), 'cache-control': 'no-cache' },
        redirect: 'manual',
      })
      if (response.status !== 200 || response.headers.has('set-cookie')) {
        await response.body?.cancel()
        return
      }
      const body = await response.text()
      const etag = 'W/"' + createHash('sha256').update(body).digest('hex') + '"'
      return { body, etag, headers: response.headers }
    }
    catch (error) {
      console.warn('[shop] Static page generation failed', path, error)
    }
  }
  const task = render().then((page) => {
    if (!page) pages.delete(path)
    return page
  })
  pages.set(path, task)
  return task
}

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  if (import.meta.dev || import.meta.prerender || !paths.has(event.path)) return
  if (getRequestHeader(event, 'cache-control')?.includes('no-cache')) return
  const site = new URL(useRuntimeConfig(event).public.siteUrl)
  if (getRequestURL(event).host !== site.host) return
  const page = await getStaticShopPage(event.path, site)
  if (!page) return
  for (const name of ['content-type', 'last-modified', 'x-content-updated-at', 'x-robots-tag']) {
    const value = page.headers.get(name)
    if (value) setHeader(event, name, value)
  }
  setHeader(event, 'Cache-Control', 'public, no-cache')
  setHeader(event, 'ETag', page.etag)
  setHeader(event, 'Server-Timing', 'shop-static;desc="hit"')
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), page.etag)) {
    setResponseStatus(event, 304)
    return ''
  }
  return event.method === 'HEAD' ? '' : page.body
})
