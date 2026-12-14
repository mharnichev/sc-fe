import { getResponseHeader, getResponseStatus, setHeader } from 'h3'
import { saveProductHtml } from '../utils/productHtmlCache'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('beforeResponse', event => event.context.publicProductSeo?.finishRender?.())
  nitro.hooks.hook('render:response', (response, { event }) => {
    const snapshot = event.context.publicProductSeo
    if (!snapshot || snapshot.product.slug !== snapshot.slug || snapshot.product.is_indexable === false
      || !snapshot.product.is_effectively_visible || typeof response.body !== 'string'
      || (response.statusCode ?? getResponseStatus(event)) !== 200 || getResponseHeader(event, 'Set-Cookie')
      || String(getResponseHeader(event, 'Cache-Control')).includes('no-store')) return

    const { htmlKey, revision, sequence } = snapshot
    const robotsTag = getResponseHeader(event, 'X-Robots-Tag')
    if (typeof robotsTag !== 'string') return
    setHeader(event, 'ETag', revision)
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
