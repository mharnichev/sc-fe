import { createHash } from 'node:crypto'
import { getRequestHeader, getRequestURL, setHeader } from 'h3'
import type { PublicProductDetailDto } from '../../domain/catalog'
import { catalogRetryAfter } from '../../utils/inflightPublicCatalogReads'
import { nextProductRenderSequence, readProductHtml } from '../utils/productHtmlCache'

// Only identical, anonymous upstream reads may join. The next request after
// completion must check stock and price again, even if its HTML is cached.
const loading = new Map<string, Promise<PublicProductDetailDto>>()
const rendering = new Map<string, Promise<void>>()

function readProduct(apiBase: string, slug: string, signal: AbortSignal, source?: string) {
  const path = '/public/products/by-slug/' + encodeURIComponent(slug)
  const key = JSON.stringify([apiBase, path, source])
  const pending = loading.get(key)
  if (pending) return pending
  const headers = source ? { 'X-Shop-Client-IP': source } : undefined
  const task = $fetch<PublicProductDetailDto>(path, { baseURL: apiBase, signal, headers, retry: 0, credentials: 'omit' })
    .finally(() => loading.delete(key))
  loading.set(key, task)
  return task
}

export default defineEventHandler(async (event) => {
  if ((event.method !== 'GET' && event.method !== 'HEAD') || getRequestHeader(event, 'authorization')) return
  const cookie = getRequestHeader(event, 'cookie')
  if (cookie && !/^shop-locale=(uk|en)$/.test(cookie.trim())) return

  const config = useRuntimeConfig(event)
  const url = getRequestURL(event)
  const base = url.pathname.startsWith('/en/') ? '/en/shop' : '/shop'
  const prefix = `${base}/products/`
  if (url.host !== new URL(config.public.siteUrl).host || url.search || !url.pathname.startsWith(prefix)) return
  const encoded = url.pathname.slice(prefix.length)
  if (!encoded || encoded.includes('/')) return
  const sequence = nextProductRenderSequence()

  let product: PublicProductDetailDto
  let slug: string
  try {
    slug = decodeURIComponent(encoded)
  }
  catch {
    return
  }
  const signal = event.context.catalogReadSignal ??= AbortSignal.timeout(5000)
  try {
    product = await readProduct(config.apiBase, slug, signal, getRequestHeader(event, 'x-shop-client-ip'))
  }
  catch (error) {
    // Let the page distinguish a moved URL, a missing product and an API outage.
    event.context.catalogRetryAfter = catalogRetryAfter(error)
    event.context.publicProductLoadError = { slug, error }
    return
  }

  const htmlKey = url.origin + url.pathname
  // The operational timestamp also changes for stock movements with the same public availability.
  const publicContent = Object.fromEntries(Object.entries(product).filter(([field]) => field !== 'updated_at'))
  const representation = [base, config.app.buildId, config.public.searchIndexingEnabled, publicContent]
  const revision = 'W/"sha256-' + createHash('sha256').update(JSON.stringify(representation)).digest('hex') + '"'
  event.context.publicProductSeo = { slug, product, revision, htmlKey, sequence }
  if (product.slug !== slug || product.is_indexable === false || !product.is_effectively_visible) return

  let cached = readProductHtml(htmlKey, revision)
  if (!cached) {
    if (signal.aborted) return
    // Concurrent misses can share the render, but only through the normal
    // validated cache. An error, a new price or a different locale never joins.
    const key = htmlKey + revision
    const active = rendering.get(key)
    if (!active) {
      const { promise, resolve } = Promise.withResolvers<void>()
      const finish = () => {
        signal.removeEventListener('abort', finish)
        if (rendering.get(key) === promise) rendering.delete(key)
        resolve()
      }
      rendering.set(key, promise)
      event.context.publicProductSeo.finishRender = finish
      signal.addEventListener('abort', finish, { once: true })
      return
    }
    await active
    cached = readProductHtml(htmlKey, revision)
    if (!cached) return
  }

  setHeader(event, 'ETag', cached.revision)
  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  setHeader(event, 'X-Robots-Tag', cached.robotsTag)
  if (cached.lastModified) setHeader(event, 'Last-Modified', cached.lastModified)
  if (cached.contentUpdatedAt) setHeader(event, 'X-Content-Updated-At', cached.contentUpdatedAt)
  return cached.body
})
