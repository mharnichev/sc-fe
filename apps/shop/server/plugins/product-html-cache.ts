import { getResponseHeader, getResponseStatus, setHeader } from 'h3'
import { PRODUCT_HTML_CACHE_CONTROL, saveProductHtml } from '../utils/productHtmlCache'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('render:response', (response, { event }) => {
    const snapshot = event.context.publicProductSeo
    if (!snapshot || snapshot.product.slug !== snapshot.slug || snapshot.product.is_indexable === false
      || !snapshot.product.is_effectively_visible || typeof response.body !== 'string'
      || (response.statusCode ?? getResponseStatus(event)) !== 200 || getResponseHeader(event, 'Set-Cookie')) return

    const { htmlKey, revision, sequence } = snapshot
    const robotsTag = getResponseHeader(event, 'X-Robots-Tag')
    if (typeof robotsTag !== 'string') return
    setHeader(event, 'Cache-Control', PRODUCT_HTML_CACHE_CONTROL)
    setHeader(event, 'ETag', revision)
    setHeader(event, 'Server-Timing', 'product-html-cache;desc="miss"')
    const lastModified = getResponseHeader(event, 'Last-Modified')
    const contentUpdatedAt = getResponseHeader(event, 'X-Content-Updated-At')
    saveProductHtml(htmlKey, {
      body: response.body,
      revision,
      sequence,
      robotsTag,
      lastModified: typeof lastModified === 'string' ? lastModified : undefined,
      contentUpdatedAt: typeof contentUpdatedAt === 'string' ? contentUpdatedAt : undefined,
    })
  })
})
