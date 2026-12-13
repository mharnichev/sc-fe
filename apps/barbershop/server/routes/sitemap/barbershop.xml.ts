import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'
import type {
  PublicMasterDto,
  PublicServiceCatalogItemDto,
  PublicServiceDto,
} from '../../../utils/seoRoutes'
import type { EditorialSeoSitemapEntryDto, LocalLocationSitemapEntryDto } from '../../../utils/localEditorial'
import {
  indexablePublicMasters,
  indexableServiceCatalog,
  latestIsoTimestamp,
  masterSeoPath,
  serviceSeoPath,
  serviceStableId,
} from '../../../utils/seoRoutes'
import { localizedPublicPath } from '../../../utils/localeRoutes'
import { serviceGuideLastmod } from '../../../data/serviceGuideNames'
import { barbershopPageEditorialLastmod } from '../../../data/pageEditorialLastmod'
import { isPublicServiceActive } from '../../../composables/useActiveServiceCatalog'
import {
  createSitemapCache,
  SITEMAP_FRESH_MS,
  SITEMAP_UPSTREAM_TIMEOUT_MS,
} from '../../utils/sitemapCache'

type SitemapRoute = {
  changefreq: 'weekly' | 'monthly' | 'yearly'
  lastmod?: string
  loc: string
  priority: string
}

const staticRoutes: SitemapRoute[] = [
  { loc: '/', priority: '1.0', changefreq: 'weekly', lastmod: barbershopPageEditorialLastmod['/'] },
  { loc: '/znyzhka-dlia-zsu', priority: '0.8', changefreq: 'monthly', lastmod: barbershopPageEditorialLastmod['/znyzhka-dlia-zsu'] },
  { loc: '/services', priority: '0.8', changefreq: 'weekly', lastmod: barbershopPageEditorialLastmod['/services'] },
  { loc: '/masters', priority: '0.8', changefreq: 'weekly', lastmod: barbershopPageEditorialLastmod['/masters'] },
  { loc: '/contacts', priority: '0.8', changefreq: 'monthly', lastmod: barbershopPageEditorialLastmod['/contacts'] },
  { loc: '/about', priority: '0.6', changefreq: 'monthly', lastmod: barbershopPageEditorialLastmod['/about'] },
  { loc: '/careers', priority: '0.6', changefreq: 'monthly', lastmod: barbershopPageEditorialLastmod['/careers'] },
  { loc: '/blog-faq', priority: '0.6', changefreq: 'monthly', lastmod: barbershopPageEditorialLastmod['/blog-faq'] },
  { loc: '/terms', priority: '0.3', changefreq: 'yearly', lastmod: barbershopPageEditorialLastmod['/terms'] },
]

const xmlEscape = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const apiUrl = (base: string, path: string) =>
  `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`

const sitemapCache = createSitemapCache()

const normalizedSiteUrl = (value: string) => {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Invalid sitemap site URL')
  }
  return url.origin
}

const routeXml = (siteUrl: string, route: SitemapRoute) => [
  '  <url>',
  `    <loc>${xmlEscape(`${siteUrl}${route.loc}`)}</loc>`,
  route.lastmod ? `    <lastmod>${xmlEscape(route.lastmod)}</lastmod>` : '',
  `    <changefreq>${route.changefreq}</changefreq>`,
  `    <priority>${route.priority}</priority>`,
  '  </url>',
].filter(Boolean).join('\n')

const buildSitemap = async (siteUrl: string, upstreamBase: string) => {
  let catalog: PublicServiceCatalogItemDto[]
  let masters: PublicMasterDto[]
  let services: PublicServiceDto[]
  let locations: LocalLocationSitemapEntryDto[]
  let seoTargets: EditorialSeoSitemapEntryDto[]

  [catalog, masters, services, locations, seoTargets] = await Promise.all([
    $fetch<PublicServiceCatalogItemDto[]>(apiUrl(upstreamBase, '/public/service-catalog'), { retry: 0, timeout: SITEMAP_UPSTREAM_TIMEOUT_MS }),
    $fetch<PublicMasterDto[]>(apiUrl(upstreamBase, '/public/masters'), { retry: 0, timeout: SITEMAP_UPSTREAM_TIMEOUT_MS }),
    $fetch<PublicServiceDto[]>(apiUrl(upstreamBase, '/public/services'), { retry: 0, timeout: SITEMAP_UPSTREAM_TIMEOUT_MS }),
    $fetch<LocalLocationSitemapEntryDto[]>(apiUrl(upstreamBase, '/public/local-editorial/locations/sitemap'), { retry: 0, timeout: SITEMAP_UPSTREAM_TIMEOUT_MS }),
    $fetch<EditorialSeoSitemapEntryDto[]>(apiUrl(upstreamBase, '/public/local-editorial/seo/sitemap'), { retry: 0, timeout: SITEMAP_UPSTREAM_TIMEOUT_MS }),
  ])
  if (!Array.isArray(catalog) || !Array.isArray(masters) || !Array.isArray(services) || !Array.isArray(locations) || !Array.isArray(seoTargets)) {
    throw new Error('Invalid public sitemap response')
  }
  const seoTargetByKey = new Map(seoTargets.map(target => [`${target.target_type}:${target.target_id}`, target]))

  const activeServiceRows = services.filter(isPublicServiceActive)
  const serviceRoutes: SitemapRoute[] = indexableServiceCatalog(catalog)
    .filter(service => {
      const baseServiceId = serviceStableId(service)
      return baseServiceId !== null && seoTargetByKey.has(`base_service:${baseServiceId}`)
    })
    .map((service) => {
    const baseServiceId = serviceStableId(service)
    const serviceMasterIds = new Set(service.barber_services
      .filter(isPublicServiceActive)
      .map(row => row.barber_id))
    const lastmod = latestIsoTimestamp([
      serviceGuideLastmod(baseServiceId, service.title_uk || service.name),
      ...service.barber_services
        .filter(isPublicServiceActive)
        .map(row => row.updated_at),
      ...activeServiceRows
        .filter(row => row.base_service_id === baseServiceId)
        .map(row => row.updated_at),
      seoTargetByKey.get(`base_service:${baseServiceId}`)?.lastmod,
      ...indexablePublicMasters(masters)
        .filter(master => serviceMasterIds.has(master.id))
        .map(master => master.public_content_updated_at),
    ])

    return {
      loc: serviceSeoPath(service),
      priority: '0.8',
      changefreq: 'weekly',
      lastmod,
    }
  })
  const masterRoutes: SitemapRoute[] = indexablePublicMasters(masters)
    .filter(master => seoTargetByKey.has(`master:${master.id}`))
    .map((master) => ({
    loc: masterSeoPath(master),
    priority: '0.7',
    changefreq: 'weekly',
    lastmod: latestIsoTimestamp([
      master.public_content_updated_at,
      ...(master.services || [])
        .filter(isPublicServiceActive)
        .map(service => service.updated_at),
      seoTargetByKey.get(`master:${master.id}`)?.lastmod,
    ]),
  }))
  const validLocationRoutes: SitemapRoute[] = locations
    .filter(location => /^\/(?:barbershop-odesa|locations\/[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(location.url_path))
    .map(location => ({
      loc: location.url_path,
      priority: location.url_path === '/barbershop-odesa' ? '0.9' : '0.8',
      changefreq: 'monthly',
      lastmod: location.lastmod,
    }))
  const detailRoutes = [...serviceRoutes, ...masterRoutes]
    .filter(route => /^\/(?:services|masters)\/[a-z0-9-]+$/.test(route.loc))
  const routes = new Map(
    [...staticRoutes, ...detailRoutes, ...validLocationRoutes].map(route => [route.loc, route]),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    [...routes.values()].flatMap(route => [route, { ...route, loc: localizedPublicPath(route.loc, 'en') }])
      .map(route => routeXml(siteUrl, route)).join('\n'),
    '</urlset>',
    '',
  ].join('\n')
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  let result
  try {
    const siteUrl = normalizedSiteUrl(String(config.public.siteUrl || ''))
    const upstreamBase = config.apiBase.replace(/\/+$/, '')
    if (!upstreamBase) throw new Error('Missing sitemap upstream')
    result = await sitemapCache(JSON.stringify([siteUrl, upstreamBase]), () => buildSitemap(siteUrl, upstreamBase))
  }
  catch (error) {
    console.error('[sitemap] No usable public catalogue snapshot', error)
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    throw createError({ statusCode: 503, statusMessage: 'Unable to build sitemap from the public catalogue' })
  }

  if (result.freshness === 'stale') {
    console.error('[sitemap] Serving last-known-good public catalogue', result.error)
    setHeader(event, 'x-sitemap-error', 'upstream-unavailable')
  }
  const ageMs = Math.max(0, Date.now() - result.fetchedAt)
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', result.freshness === 'fresh'
    ? `public, max-age=${Math.max(0, Math.floor((SITEMAP_FRESH_MS - ageMs) / 1000))}, must-revalidate`
    : 'no-store')
  setHeader(event, 'x-sitemap-freshness', result.freshness)
  setHeader(event, 'x-sitemap-age-seconds', String(Math.floor(ageMs / 1000)))
  setHeader(event, 'x-sitemap-last-success', new Date(result.fetchedAt).toISOString())
  const etag = await sitemapEtag(result.xml)
  setHeader(event, 'ETag', etag)
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }

  return result.xml
})
