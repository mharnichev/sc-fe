export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('beforeResponse', (event) => {
    if (getResponseStatus(event) !== 503) return
    setHeader(event, 'Cache-Control', 'no-store')
    const retryAfter = event.context.catalogRetryAfter
    if (retryAfter) setResponseStatus(event, 429)
    setHeader(event, 'Retry-After', retryAfter ?? 30)
  })
})
