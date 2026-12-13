import { createHash } from 'node:crypto'
import { getRequestHeader, getRequestURL, setHeader, setResponseStatus } from 'h3'
import { matchesIfNoneMatch } from '@shared-utils'
import type { PublicProductDetailDto } from '../../domain/catalog'
import { nextProductRenderSequence, PRODUCT_HTML_CACHE_CONTROL, readProductHtml } from '../utils/productHtmlCache'

// Only identical, anonymous upstream reads may join. The next request after
// completion must check stock and price again, even if its HTML is cached.
const loading = new Map<string, Promise<PublicProductDetailDto>>()

function readProduct(apiBase: string, slug: string, signal: AbortSignal) {
  const path = '/public/products/by-slug/' + encodeURIComponent(slug)
  const key = apiBase + path
  const pending = loading.get(key)
  if (pending) return pending
  const task = $fetch<PublicProductDetailDto>(path, { baseURL: apiBase, signal, retry: 0, credentials: 'omit' })
    .finally(() => loading.delete(key))
  loading.set(key, task)
  return task
}

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' || getRequestHeader(event, 'authorization')) return
  const cookie = getRequestHeader(event, 'cookie')
  if (cookie && cookie.trim() !== 'shop-locale=uk') return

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
  try {
    const signal = event.context.catalogReadSignal ??= AbortSignal.timeout(5000)
    product = await readProduct(config.apiBase, slug, signal)
  }
  catch (error) {
    // Let the page distinguish a moved URL, a missing product and an API outage.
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

  const cached = readProductHtml(htmlKey, revision)
  if (!cached) return

  setHeader(event, 'Cache-Control', PRODUCT_HTML_CACHE_CONTROL)
  setHeader(event, 'ETag', cached.revision)
  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  setHeader(event, 'X-Robots-Tag', cached.robotsTag)
  setHeader(event, 'Server-Timing', 'product-html-cache;desc="hit"')
  if (cached.lastModified) setHeader(event, 'Last-Modified', cached.lastModified)
  if (cached.contentUpdatedAt) setHeader(event, 'X-Content-Updated-At', cached.contentUpdatedAt)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), cached.revision)) {
    setResponseStatus(event, 304)
    return ''
  }
  return cached.body
})
