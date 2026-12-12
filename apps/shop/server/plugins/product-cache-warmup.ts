import type { RecentProductPage } from '../../types/productSeo'
import { PRODUCT_HTML_CACHE_TTL_MS } from '../utils/productHtmlCache'

const POLL_INTERVAL_MS = 30_000
const MAX_RENDERS_PER_POLL = 8
const PRODUCT_PATH = /^\/products\/[a-z0-9]+(?:-[a-z0-9]+)*$/

export default defineNitroPlugin((nitro) => {
  const config = useRuntimeConfig()
  if (config.productCacheWarmupEnabled !== true) return

  const site = new URL(config.public.siteUrl)
  const shopBase = config.app.baseURL.replace(/\/+$/, '')
  const headers = { host: site.host, 'x-forwarded-proto': site.protocol.slice(0, -1) }
  const shutdown = new AbortController()
  const warmed = new Map<string, number>()

  const poll = async () => {
    try {
      const entries = await $fetch<RecentProductPage[]>('/public/seo/sitemap/shop/recent-products', {
        baseURL: config.apiBase,
        timeout: 5000,
        retry: 0,
        signal: shutdown.signal,
      })
      const now = Date.now()
      for (const [revision, expiry] of warmed) {
        if (expiry <= now) warmed.delete(revision)
      }

      const pending = entries.filter(entry => PRODUCT_PATH.test(entry.url_path)
        && !warmed.has(`${entry.url_path}:${entry.lastmod}`))

      for (const entry of pending.slice(0, MAX_RENDERS_PER_POLL)) {
        if (shutdown.signal.aborted) break
        const result = await nitro.localFetch(shopBase + entry.url_path, { headers, redirect: 'manual' })
        await result.body?.cancel()
        if (result.status < 500) {
          warmed.set(`${entry.url_path}:${entry.lastmod}`, Date.now() + PRODUCT_HTML_CACHE_TTL_MS)
        }
      }
    }
    catch (error) {
      if (!shutdown.signal.aborted) console.warn('[product-cache-warmup] Poll failed', error)
    }
    finally {
      if (!shutdown.signal.aborted) timer = setTimeout(poll, POLL_INTERVAL_MS)
    }
  }

  let timer = setTimeout(poll, POLL_INTERVAL_MS)
  nitro.hooks.hookOnce('close', () => {
    shutdown.abort()
    clearTimeout(timer)
  })
})
