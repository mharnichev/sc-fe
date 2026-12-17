export default defineEventHandler((event) => {
  const { public: { siteUrl } } = useRuntimeConfig(event)

  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'Cache-Control', 'no-store')

  return [
    // Keep search and user-initiated retrieval under the open wildcard group.
    'User-agent: GPTBot',
    'User-agent: ClaudeBot',
    'User-agent: CCBot',
    'User-agent: Applebot-Extended',
    'User-agent: Google-Extended',
    'User-agent: Meta-ExternalAgent',
    'User-agent: Bytespider',
    'Disallow: /',
    '',
    'User-agent: *',
    'Content-Signal: search=yes, ai-input=yes, ai-train=no',
    'Allow: /',
    '',
    `Sitemap: ${new URL('/sitemap.xml', siteUrl).href}`,
    '',
  ].join('\n')
})
