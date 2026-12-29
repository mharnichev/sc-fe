// Keep the public feed on the verified storefront domain. Never forward visitor credentials.
const loadMerchantFeed = defineCachedFunction(async (apiBase: string) => {
  const xml = await $fetch('/public/products/google-merchant.xml', {
    baseURL: apiBase,
    responseType: 'text',
    retry: 0,
    timeout: 15000,
  })
  if (typeof xml !== 'string' || !xml.startsWith('<?xml') || !xml.includes('<rss ') || !xml.endsWith('</rss>')) {
    throw new Error('Invalid Merchant RSS response')
  }
  return xml
}, { name: 'shop-google-merchant', maxAge: 300, swr: false })

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  if (config.public.searchIndexingEnabled !== true || getRequestURL(event).host !== new URL(config.public.siteUrl).host) {
    throw createError({ statusCode: 404 })
  }
  const xml = await loadMerchantFeed(config.apiBase).catch(() => {
    throw createError({ statusCode: 503, statusMessage: 'Feed temporarily unavailable' })
  })
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=300')
  return xml
})
