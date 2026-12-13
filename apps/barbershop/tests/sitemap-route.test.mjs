import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const dataUrl = source => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`
const cacheSource = await readFile(new URL('../server/utils/sitemapCache.ts', import.meta.url), 'utf8')
const cacheUrl = dataUrl(cacheSource)
const sitemapEtagUrl = dataUrl(await readFile(new URL('../../../packages/shared-utils/src/sitemapEtag.ts', import.meta.url), 'utf8'))
const localeUrl = dataUrl(await readFile(new URL('../utils/localeRoutes.ts', import.meta.url), 'utf8'))
const guideUrl = dataUrl(await readFile(new URL('../data/serviceGuideNames.ts', import.meta.url), 'utf8'))
const pageLastmodUrl = dataUrl(await readFile(new URL('../data/pageEditorialLastmod.ts', import.meta.url), 'utf8'))
const activeUrl = dataUrl(await readFile(new URL('../composables/useActiveServiceCatalog.ts', import.meta.url), 'utf8'))
const seoUrl = dataUrl((await readFile(new URL('../utils/seoRoutes.ts', import.meta.url), 'utf8'))
  .replace("'~/data/serviceGuideNames'", JSON.stringify(guideUrl))
  .replace("'~/composables/useActiveServiceCatalog'", JSON.stringify(activeUrl)))
const realSeo = await import(seoUrl)

const runtimeMocks = {
  seo: {
    indexablePublicMasters: value => value,
    indexableServiceCatalog: value => value,
    latestIsoTimestamp: () => undefined,
    masterSeoPath: value => value.slug === 'safe' ? '/masters/safe' : '/admin/private',
    serviceSeoPath: value => value.slug === 'safe' ? '/services/safe' : '/booking/private',
    serviceStableId: value => value.base_service_id ?? (value.slug === 'safe' ? 1 : 2),
  },
  defineEventHandler: handler => handler,
  useRuntimeConfig: () => runtimeMocks.config,
  setHeader: (event, key, value) => { event.headers[key] = value },
  getRequestHeader: (event, key) => event.headers[key],
  setResponseStatus: (event, status) => { event.status = status },
  createError: options => Object.assign(new Error(options.statusMessage), options),
  $fetch: (...args) => runtimeMocks.fetch(...args),
}
globalThis.__barbershopSitemapRuntimeMocks = runtimeMocks

const routeSource = `const { defineEventHandler, useRuntimeConfig, setHeader, getRequestHeader, setResponseStatus, createError, $fetch } = globalThis.__barbershopSitemapRuntimeMocks\n${(await readFile(new URL('../server/routes/sitemap/barbershop.xml.ts', import.meta.url), 'utf8'))
  .replace("'../../../utils/localeRoutes'", JSON.stringify(localeUrl))
  .replace("import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'", `import { matchesIfNoneMatch, sitemapEtag } from '${sitemapEtagUrl}'`)
  .replace(/import type \{[^}]*\} from '\.\.\/\.\.\/\.\.\/utils\/seoRoutes'\n/, '')
  .replace(/import \{[^}]*\} from '\.\.\/\.\.\/\.\.\/utils\/seoRoutes'\n/, 'const { indexablePublicMasters, indexableServiceCatalog, latestIsoTimestamp, masterSeoPath, serviceSeoPath, serviceStableId } = globalThis.__barbershopSitemapRuntimeMocks.seo\n')
  .replace("'../../../data/serviceGuideNames'", JSON.stringify(guideUrl))
  .replace("'../../../data/pageEditorialLastmod'", JSON.stringify(pageLastmodUrl))
  .replace("'../../../composables/useActiveServiceCatalog'", JSON.stringify(activeUrl))
  .replace("from '../../utils/sitemapCache'", `from '${cacheUrl}'`)}`
const { default: handleSitemap } = await import(dataUrl(routeSource))

test('successful sitemap uses bounded upstream requests and excludes private paths', async () => {
  runtimeMocks.config = { public: { siteUrl: 'https://soulcuts.com.ua' }, apiBase: 'https://api.example/v1' }
  const requests = []
  runtimeMocks.fetch = async (url, options) => {
    requests.push({ url, options })
    if (url.endsWith('/public/service-catalog')) return [
      { id: 1, base_service_id: 1, slug: 'safe', barber_services: [] },
      { id: 2, base_service_id: 2, slug: 'private', barber_services: [] },
    ]
    if (url.endsWith('/public/masters')) return [
      { id: 10, slug: 'safe', services: [] },
      { id: 11, slug: 'private', services: [] },
    ]
    if (url.endsWith('/public/local-editorial/locations/sitemap')) return [
      { url_path: '/barbershop-odesa', lastmod: '2026-12-10T09:00:00.000Z' },
      { url_path: '/locations/odesa-north', lastmod: '2026-12-11T09:00:00.000Z' },
      { url_path: '/admin/private', lastmod: '2026-12-11T10:00:00.000Z' },
    ]
    if (url.endsWith('/public/local-editorial/seo/sitemap')) return [
      { target_type: 'base_service', target_id: 1, lastmod: '2026-12-10T09:00:00.000Z' },
      { target_type: 'master', target_id: 10, lastmod: '2026-12-10T09:00:00.000Z' },
    ]
    return []
  }
  const event = { headers: {} }
  const xml = await handleSitemap(event)
  assert.equal(requests.length, 5)
  assert.match(xml, /https:\/\/soulcuts\.com\.ua\/znyzhka-dlia-zsu/)
  assert.ok(requests.every(request => request.options.timeout === 5000 && request.options.retry === 0))
  assert.match(xml, /https:\/\/soulcuts\.com\.ua\/services\/safe/)
  assert.match(xml, /https:\/\/soulcuts\.com\.ua\/masters\/safe/)
  assert.match(xml, /https:\/\/soulcuts\.com\.ua\/locations\/odesa-north/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/services\/safe<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/masters\/safe<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/locations\/odesa-north<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/barbershop-odesa<\/loc>\s*<lastmod>2026-12-10T09:00:00\.000Z<\/lastmod>/)
  assert.doesNotMatch(xml, /\/admin\/private|\/booking\/private/)
  assert.equal(event.headers['x-sitemap-freshness'], 'fresh')
})

test('sitemap uses a weak ETag, returns 304 for it, and returns changed XML with the old tag', async () => {
  const originalConfig = runtimeMocks.config
  const originalFetch = runtimeMocks.fetch
  runtimeMocks.config = { public: { siteUrl: 'https://sitemap-validator.example' }, apiBase: 'https://api.example/etag' }
  runtimeMocks.fetch = async () => []

  try {
    const firstEvent = { headers: {} }
    const firstXml = await handleSitemap(firstEvent)
    const etag = firstEvent.headers.ETag
    assert.match(etag, /^W\/"sha256-[a-f0-9]{64}"$/)

    const matchingEvent = { headers: { 'if-none-match': etag } }
    assert.equal(await handleSitemap(matchingEvent), null)
    assert.equal(matchingEvent.status, 304)

    runtimeMocks.config = { ...runtimeMocks.config, public: { siteUrl: 'https://changed-sitemap-validator.example' } }
    const changedEvent = { headers: { 'if-none-match': etag } }
    const changedXml = await handleSitemap(changedEvent)
    assert.notEqual(changedXml, firstXml)
    assert.notEqual(changedEvent.headers.ETag, etag)
    assert.equal(changedEvent.status, undefined)
  }
  finally {
    runtimeMocks.config = originalConfig
    runtimeMocks.fetch = originalFetch
  }
})

test('fixed sitemap routes use the exact editorial source dates in both locales', async () => {
  runtimeMocks.config = { public: { siteUrl: 'https://editorial.example' }, apiBase: 'https://api.example/v1' }
  runtimeMocks.fetch = async (url) => {
    if (url.endsWith('/public/service-catalog') || url.endsWith('/public/masters') || url.endsWith('/public/services')) return []
    return []
  }
  const xml = await handleSitemap({ headers: {} })
  const entry = path => xml.split('<url>').find(value => value.includes(`<loc>https://editorial.example${path}</loc>`))
  const dates = [
    ['/', '2026-11-28T08:00:30.000Z'],
    ['/znyzhka-dlia-zsu', '2026-10-21T06:02:12.000Z'],
    ['/services', '2026-07-30T06:26:49.000Z'],
    ['/masters', '2026-11-28T08:00:30.000Z'],
    ['/contacts', '2026-10-19T12:11:09.000Z'],
    ['/about', '2026-05-23T07:45:08.000Z'],
    ['/careers', '2026-11-24T21:15:57.000Z'],
    ['/blog-faq', '2026-06-08T12:01:28.000Z'],
    ['/terms', '2026-07-21T07:33:43.000Z'],
  ]
  for (const [path, lastmod] of dates) {
    const localizedPath = path === '/' ? '/en/' : `/en${path}`
    assert.match(entry(path), new RegExp(`<lastmod>${lastmod}<\\/lastmod>`))
    assert.match(entry(localizedPath), new RegExp(`<lastmod>${lastmod}<\\/lastmod>`))
  }
  assert.equal(entry('/barbershop-odesa'), undefined)
  assert.equal(entry('/en/barbershop-odesa'), undefined)
})

test('cold upstream timeout returns 503 rather than static-only XML', async () => {
  runtimeMocks.config = { public: { siteUrl: 'https://other.example' }, apiBase: 'https://api.example/v1' }
  runtimeMocks.fetch = async () => { throw new Error('timeout') }
  const originalError = console.error
  console.error = () => {}
  try {
    const event = { headers: {} }
    await assert.rejects(handleSitemap(event), error => error.statusCode === 503)
    assert.equal(event.headers['Cache-Control'], 'no-store')
    assert.equal(event.headers['Retry-After'], 30)
  }
  finally {
    console.error = originalError
  }
})

test('sitemap lastmod uses public API, guide and editorial modification dates', async () => {
  const mockedSeo = runtimeMocks.seo
  runtimeMocks.seo = realSeo
  runtimeMocks.config = { public: { siteUrl: 'https://lastmod.example' }, apiBase: 'https://api.example/v1' }
  const catalogItem = (id, name, overrides = {}) => ({
    catalog_id: `base:${id}`, base_service_id: id, source_type: 'base',
    title_uk: name, name, price: 400, duration_minutes: 30,
    barber_services: [{ id: id * 100, barber_id: 1 }], ...overrides,
  })
  const catalog = [
    catalogItem(3, 'Стрижка машинкою + стрижка бороди'),
    catalogItem(7, 'Стрижка', { barber_services: [{ id: 700, barber_id: 1, updated_at: '2026-10-22T09:00:00Z' }] }),
    catalogItem(8, 'Укладка волосся'),
    catalogItem(10, 'Камуфляж сивини бороди', { barber_services: [{ id: 1000, barber_id: 1, updated_at: '2026-10-22T11:00:00Z' }] }),
    catalogItem(999, 'API service', { description_uk: 'API content', barber_services: [{ id: 99900, barber_id: 999 }] }),
    catalogItem(15, 'Стрижка машинкою+стрижка бороди ЗСУ', { description_uk: 'Legacy', updated_at: '2026-10-23T00:00:00Z' }),
  ]
  runtimeMocks.fetch = async (url) => {
    if (url.endsWith('/public/service-catalog')) return catalog
    if (url.endsWith('/public/masters')) return [{
      id: 1, full_name_uk: 'Майстер', photo_url: '/photo.jpg',
      public_content_updated_at: '2026-10-21T18:00:00Z', updated_at: '2026-10-24T08:00:00Z',
      services: [
        { id: 300, base_service_id: 3, updated_at: '2026-10-18T08:00:00Z' },
        { id: 1500, base_service_id: 15, updated_at: '2026-10-23T08:00:00Z' },
      ],
    }]
    if (url.endsWith('/public/local-editorial/seo/sitemap')) return [
      ...[3, 7, 8, 10].map(target_id => ({ target_type: 'base_service', target_id, lastmod: '2026-10-01T00:00:00Z' })),
      { target_type: 'base_service', target_id: 999, lastmod: '2026-10-20T05:00:00Z' },
      { target_type: 'master', target_id: 1, lastmod: '2026-10-01T00:00:00Z' },
    ]
    return [
      { id: 300, base_service_id: 3, updated_at: '2026-10-18T08:00:00Z' },
      { id: 301, base_service_id: 3, is_active: false, updated_at: '2026-10-23T08:00:00Z' },
      { id: 800, base_service_id: 8, updated_at: '2026-10-22T10:00:00Z' },
      { id: 801, base_service_id: 8, updated_at: 'invalid date' },
    ]
  }
  try {
    // The handler captures helpers when imported, so import a fresh binding to real SEO helpers.
    const { default: handler } = await import(dataUrl(routeSource.replace('__barbershopSitemapRuntimeMocks\n', '__barbershopSitemapRuntimeMocks\n// real SEO lastmod regression\n')))
    const xml = await handler({ headers: {} })
    const entry = path => xml.split('<url>').find(value => value.includes(`<loc>https://lastmod.example${path}</loc>`))
    assert.match(entry(realSeo.serviceSeoPath(catalog[0])), /<lastmod>2026-10-21T18:00:00\.000Z<\/lastmod>/)
    assert.match(entry(realSeo.serviceSeoPath(catalog[1])), /<lastmod>2026-10-22T09:00:00\.000Z<\/lastmod>/)
    assert.match(entry(realSeo.serviceSeoPath(catalog[2])), /<lastmod>2026-10-22T10:00:00\.000Z<\/lastmod>/)
    assert.match(entry(realSeo.serviceSeoPath(catalog[3])), /<lastmod>2026-10-22T11:00:00\.000Z<\/lastmod>/)
    assert.match(entry(realSeo.serviceSeoPath(catalog[4])), /<lastmod>2026-10-20T05:00:00\.000Z<\/lastmod>/)
    assert.match(entry('/'), /<lastmod>2026-11-28T08:00:30\.000Z<\/lastmod>/)
    assert.match(entry(realSeo.masterSeoPath({ id: 1, full_name_uk: 'Майстер' })), /<lastmod>2026-10-21T18:00:00\.000Z<\/lastmod>/)
    assert.doesNotMatch(xml, /zsu-15|2026-10-24/)
    const repeatedXml = await handler({ headers: {} })
    assert.equal(repeatedXml, xml)
  }
  finally {
    runtimeMocks.seo = mockedSeo
  }
})

