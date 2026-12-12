export default defineEventHandler((event) => {
  const { public: { siteUrl } } = useRuntimeConfig(event)

  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-store')

  return [
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${new URL('/sitemap.xml', siteUrl).href}`,
    '',
  ].join('\n')
})
