type SitemapLeaf = {
  path: string
  lastmod?: string
}

type SectionManifestSource = {
  section: string
  endpoint: string
}

type SectionManifest = {
  section: string
  manifest: unknown
}

const barbershopSitemapManifest = {
  items: [{ path: '/sitemap/barbershop.xml' }],
}

const sitemapSlug = '[a-z\\d]+(?:-[a-z\\d]+)*'
const manifestPath = new RegExp(`^/(${sitemapSlug})/sitemap-manifest\\.json$`)
const barbershopLeaf = new RegExp(`^/sitemap/${sitemapSlug}\\.xml$`)
const sitemapDate = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/

const isHttpUrl = (url: URL) => ['http:', 'https:'].includes(url.protocol)
  && !url.username && !url.password && !url.search && !url.hash

export const sitemapOrigin = (value: string) => {
  const url = new URL(value)
  if (!isHttpUrl(url) || url.pathname !== '/') {
    throw new Error('Invalid sitemap origin')
  }
  return url.origin
}

export const sitemapSectionSources = (value: string): SectionManifestSource[] => {
  if (!value.trim()) throw new Error('Missing sitemap section manifests')

  const sections = new Set<string>()
  return value.split(',').map((entry) => {
    const url = new URL(entry.trim())
    const section = url.pathname.match(manifestPath)?.[1]
    if (!isHttpUrl(url) || !section || section === 'sitemap' || sections.has(section)) {
      throw new Error('Invalid sitemap section manifest endpoint')
    }
    sections.add(section)
    return { section, endpoint: url.href }
  })
}

const formatLastmod = (value: unknown) => {
  if (typeof value !== 'string' || !sitemapDate.test(value)) return undefined
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return undefined
  const iso = new Date(timestamp).toISOString()
  if (value.length === 10) return iso.startsWith(value) ? value : undefined
  return iso
}

const sitemapLeaves = (manifest: unknown, leafPattern: RegExp): SitemapLeaf[] => {
  if (!manifest || typeof manifest !== 'object' || !('items' in manifest) || !Array.isArray(manifest.items)) {
    throw new Error('Invalid sitemap section manifest')
  }
  return manifest.items.map((entry) => {
    if (!entry || typeof entry.path !== 'string' || entry.path.length > 2000 || !leafPattern.test(entry.path)) {
      throw new Error('Invalid sitemap section leaf path')
    }
    return { path: entry.path, lastmod: formatLastmod(entry.lastmod) }
  })
}

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

export const buildSitemapIndexXml = (siteUrl: string, sections: SectionManifest[]) => {
  const entries = [
    ...sitemapLeaves(barbershopSitemapManifest, barbershopLeaf),
    ...sections.flatMap(({ section, manifest }) =>
      sitemapLeaves(manifest, new RegExp(`^(?:/en)?/${section}/sitemap(?:-${sitemapSlug})?\\.xml$`)),
    ),
  ]
  if (entries.length > 50_000) throw new Error('Sitemap index URL limit exceeded')

  const seen = new Set<string>()
  const rows = entries.map(({ path, lastmod }) => {
    if (seen.has(path)) throw new Error('Duplicate sitemap index leaf')
    seen.add(path)
    const loc = xmlEscape(new URL(path, siteUrl).href)
    return `  <sitemap><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</sitemap>`
  })
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    '</sitemapindex>',
    '',
  ].join('\n')
  if (new TextEncoder().encode(xml).byteLength > 52_428_800) {
    throw new Error('Sitemap index byte limit exceeded')
  }
  return xml
}
