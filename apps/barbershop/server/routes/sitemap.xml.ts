import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'
import { buildSitemapIndexXml, sitemapOrigin, sitemapSectionSources } from '../utils/sitemapManifest'
import {
  createSitemapCache,
  SITEMAP_UPSTREAM_TIMEOUT_MS,
} from '../utils/sitemapCache'

const ROOT_SITEMAP_FRESH_MS = 60 * 1000
const ROOT_SITEMAP_MAX_STALE_MS = 60 * 60 * 1000
const SECTION_MANIFEST_TIMEOUT_MS = SITEMAP_UPSTREAM_TIMEOUT_MS + 1000
const sitemapCache = createSitemapCache(Date.now, ROOT_SITEMAP_FRESH_MS, ROOT_SITEMAP_MAX_STALE_MS)
const fetchSectionManifest = (endpoint: string) =>
  $fetch<unknown>(endpoint, {
    redirect: 'error',
    retry: 0,
    timeout: SECTION_MANIFEST_TIMEOUT_MS,
  })

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const site = new URL(sitemapOrigin(config.public.siteUrl))
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  let sitemap
  try {
    const sources = sitemapSectionSources(config.sitemapSectionManifests)
    sitemap = await sitemapCache(
      JSON.stringify([site.origin, sources]),
      async () => {
        const sections = await Promise.all(sources.map(async ({ section, endpoint }) => ({
          section,
          manifest: await fetchSectionManifest(endpoint),
        })))
        return buildSitemapIndexXml(site.origin, sections)
      },
    )
  }
  catch (error) {
    console.error('[sitemap-index] Unable to read the section sitemap manifests', error)
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    throw createError({ statusCode: 503, statusMessage: 'Unable to build the public sitemap index' })
  }

  const ageMs = Math.max(0, Date.now() - sitemap.fetchedAt)
  const xml = sitemap.xml
  const etag = await sitemapEtag(xml)
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', sitemap.freshness === 'fresh'
    ? `public, max-age=${Math.max(0, Math.floor((ROOT_SITEMAP_FRESH_MS - ageMs) / 1000))}, stale-while-revalidate=60`
    : 'no-store')
  setHeader(event, 'ETag', etag)
  setHeader(event, 'x-sitemap-freshness', sitemap.freshness)
  if (sitemap.freshness === 'stale') setHeader(event, 'x-sitemap-error', 'upstream-unavailable')
  if (matchesIfNoneMatch(getRequestHeader(event, 'if-none-match'), etag)) {
    setResponseStatus(event, 304)
    return null
  }
  return xml
})
