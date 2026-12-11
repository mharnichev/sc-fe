export default defineEventHandler((event) => {
  const { public: { siteUrl, searchIndexingEnabled } } = useRuntimeConfig(event)
  setHeader(event, 'Content-Type', 'text/plain; charset=utf-8')

  if (getRequestURL(event).host !== new URL(siteUrl).host) return 'User-agent: *\nDisallow: /\n'
  if (searchIndexingEnabled !== true) return 'User-agent: *\nAllow: /\n'
  return `User-agent: *\nAllow: /\nSitemap: ${new URL('/sitemap.xml', siteUrl).href}\n`
})
