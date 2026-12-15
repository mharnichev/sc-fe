import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript-test-api'

const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}`
const readSource = path => readFile(new URL(path, import.meta.url), 'utf8')

const shopSeoUrl = moduleUrl(await readSource('../utils/shopSeo.ts'))
const sitemapEtagUrl = moduleUrl(await readSource('../../../packages/shared-utils/src/sitemapEtag.ts'))
const sitemapXmlSource = (await readSource('../server/utils/sitemapXml.ts'))
  .replaceAll("'../../utils/shopSeo'", `'${shopSeoUrl}'`)
  .replaceAll("'@shared-utils'", `'${sitemapEtagUrl}'`)
const sitemapXmlUrl = moduleUrl(sitemapXmlSource)
const shopSitemapSource = (await readSource('../server/utils/shopSitemap.ts'))
  .replaceAll("'../../utils/shopSeo'", `'${shopSeoUrl}'`)
  .replaceAll("'./sitemapXml'", `'${sitemapXmlUrl}'`)
globalThis.defineCachedFunction = handler => handler
const shopSitemap = await import(moduleUrl(shopSitemapSource))
const shopSeo = await import(shopSeoUrl)

const siteUrl = 'https://soulcuts.com.ua'
const appBaseURL = '/shop/'
const productSnapshot = {
  version: 'product-shard-1-v2',
  lastmod: '2026-12-05T11:10:00Z',
  items: [{
    url_path: '/products/sample-product',
    lastmod: '2026-11-25T12:20:41Z',
    image_urls: ['/uploads/product.webp'],
  }],
}
const categorySnapshot = {
  version: 'category-shard-1-v4',
  lastmod: '2026-12-04T11:10:00Z',
  items: [
    { url_path: '/hair-care', lastmod: '2026-12-04T10:00:00Z' },
    { url_path: '/hair-care/empty-type/goods/' },
    { url_path: '/private-branch/goods/' },
  ],
}
const browsableCategories = [
  { id: 10002, slug: 'hair-care', name_en: 'Hair care', is_indexable: true, children: [] },
  { id: 20003, slug: 'private-branch', is_indexable: false, children: [] },
]
const backendManifest = {
  version: 'shop-sitemap-v8',
  items: [
    { entity_type: 'product', bucket: 1, count: 4, lastmod: '2026-12-05T11:10:00Z' },
    { entity_type: 'category', bucket: 2, count: 1, lastmod: 'unknown' },
    { entity_type: 'category', bucket: 3, count: 1 },
    { entity_type: 'product', bucket: 3, count: 0, lastmod: '2026-12-05T11:10:00Z' },
  ],
}

const installRuntime = (snapshotForUrl, searchIndexingEnabled = true) => {
  const requests = []
  Object.assign(globalThis, {
    useRuntimeConfig: () => ({
      apiBase: 'https://api.soulcuts.com.ua/api/v1/',
      app: { baseURL: appBaseURL },
      public: { siteUrl, searchIndexingEnabled },
    }),
    getRequestURL: event => event.requestUrl,
    getRequestHeader: (event, name) => event.requestHeaders.get(name.toLowerCase()),
    setHeader: (event, name, value) => event.responseHeaders.set(name.toLowerCase(), value),
    setResponseStatus: (event, statusCode) => { event.statusCode = statusCode },
    createError: details => Object.assign(new Error(details.statusMessage || 'Request failed'), details),
    $fetch: async (url, options) => {
      requests.push({ url, options })
      return snapshotForUrl(url)
    },
  })
  return requests
}

const createEvent = (path, method = 'GET', headers = {}) => ({
  method,
  requestUrl: new URL(path, siteUrl),
  requestHeaders: new Map(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])),
  responseHeaders: new Map([['x-robots-tag', 'noindex, nofollow']]),
  statusCode: 200,
})

test('matches only the advertised product and category shard paths under the configured shop base', () => {
  assert.deepEqual(shopSitemap.shopSitemapBucketRoute('/shop/sitemap-products-1.xml', appBaseURL), {
    kind: 'products',
    bucket: '1',
    locale: 'uk',
  })
  assert.deepEqual(shopSitemap.shopSitemapBucketRoute('/shop/sitemap-categories-12.xml', appBaseURL), {
    kind: 'categories',
    bucket: '12',
    locale: 'uk',
  })
  assert.deepEqual(shopSitemap.shopSitemapBucketRoute('/en/shop/sitemap-products-1.xml', appBaseURL), {
    kind: 'products', bucket: '1', locale: 'en',
  })
  for (const path of [
    '/shopx/sitemap-products-1.xml',
    '/sitemap-products-1.xml',
    '/shop/sitemap-products-1.xml/extra',
    '/shop/sitemap-products-a.xml',
    '/shop/sitemap.xml',
  ]) {
    assert.equal(shopSitemap.shopSitemapBucketRoute(path, appBaseURL), null, path)
  }
})

test('product sitemap uses the versioned backend snapshot, item lastmod, and shard Last-Modified', async () => {
  const requests = installRuntime(() => productSnapshot)
  const route = shopSitemap.shopSitemapBucketRoute('/shop/sitemap-products-1.xml', appBaseURL)
  const event = createEvent('/shop/sitemap-products-1.xml')
  const body = await shopSitemap.serveShopSitemapBucket(event, route)

  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, 'https://api.soulcuts.com.ua/api/v1/public/seo/sitemap/shop/product/1')
  assert.equal(requests[0].options.retry, 0)
  assert.equal(requests[0].options.timeout, 5000)
  assert.match(body, /<loc>https:\/\/soulcuts\.com\.ua\/shop\/products\/sample-product<\/loc>/)
  assert.match(body, /<lastmod>2026-11-25T12:20:41\.000Z<\/lastmod>/)
  assert.match(body, /xmlns:image=/)
  assert.equal(event.responseHeaders.get('last-modified'), 'Sat, 05 Dec 2026 11:10:00 GMT')
  assert.equal(event.responseHeaders.get('x-robots-tag'), 'noindex, nofollow')
  assert.match(event.responseHeaders.get('etag'), /^W\/"sha256-[a-f0-9]{64}"$/)
  assert.equal(event.responseHeaders.get('content-type'), 'application/xml; charset=utf-8')
})

test('category sitemap uses only browsable indexable category paths and preserves their stored lastmod', async () => {
  const requests = installRuntime(url => url.endsWith('/tree') ? browsableCategories : categorySnapshot)
  const route = shopSitemap.shopSitemapBucketRoute('/shop/sitemap-categories-2.xml', appBaseURL)
  const event = createEvent('/shop/sitemap-categories-2.xml')
  const body = await shopSitemap.serveShopSitemapBucket(event, route)

  assert.equal(requests[0].url, 'https://api.soulcuts.com.ua/api/v1/public/seo/sitemap/shop/category/2')
  assert.equal(requests[1].url, 'https://api.soulcuts.com.ua/api/v1/public/categories/tree')
  assert.match(body, /<loc>https:\/\/soulcuts\.com\.ua\/shop\/hair-care<\/loc>/)
  assert.match(body, /<lastmod>2026-12-04T10:00:00\.000Z<\/lastmod>/)
  assert.doesNotMatch(body, /empty-type|private-branch/)
  assert.doesNotMatch(body, /xmlns:image=/)
  assert.equal(event.responseHeaders.get('last-modified'), 'Fri, 04 Dec 2026 11:10:00 GMT')
})

test('shop section manifest advertises both locales and populated API shards only', async () => {
  const requests = installRuntime(url => url.endsWith('/tree') ? browsableCategories : backendManifest)
  const manifest = await shopSitemap.loadShopSitemapManifest(createEvent('/shop/sitemap-manifest.json'))

  assert.equal(requests.length, 3)
  assert.equal(requests[0].url, 'https://api.soulcuts.com.ua/api/v1/public/seo/sitemap/shop/manifest')
  assert.equal(requests[0].options.retry, 0)
  assert.equal(requests[0].options.timeout, 5000)
  assert.deepEqual(requests[1].options.query, { locale: 'en' })
  assert.deepEqual(manifest, {
    items: [
      { path: '/shop/sitemap-pages.xml' },
      { path: '/shop/sitemap-products-1.xml', lastmod: '2026-12-05T11:10:00.000Z' },
      { path: '/shop/sitemap-categories-2.xml' },
      { path: '/en/shop/sitemap-pages.xml' },
      { path: '/en/shop/sitemap-products-1.xml', lastmod: '2026-12-05T11:10:00.000Z' },
      { path: '/en/shop/sitemap-categories-2.xml' },
    ],
  })
})

test('prelaunch returns an empty manifest and shard without reading the catalog', async () => {
  const requests = installRuntime(() => backendManifest, false)
  assert.deepEqual(await shopSitemap.loadShopSitemapManifest(createEvent('/shop/sitemap-manifest.json')), { items: [] })
  const route = shopSitemap.shopSitemapBucketRoute('/shop/sitemap-products-1.xml', appBaseURL)
  const event = createEvent('/shop/sitemap-products-1.xml')
  const xml = await shopSitemap.serveShopSitemapBucket(event, route)
  assert.doesNotMatch(xml, /<loc>/)
  assert.equal(event.responseHeaders.get('cache-control'), 'no-store')
  assert.equal(requests.length, 0)
})

test('shop section manifest rejects duplicate populated buckets', async () => {
  const requests = installRuntime(url => url.endsWith('/tree') ? [] : ({
    version: 'duplicate',
    items: [
      { entity_type: 'product', bucket: 1, count: 1 },
      { entity_type: 'product', bucket: 1, count: 2 },
    ],
  }))
  await assert.rejects(
    shopSitemap.loadShopSitemapManifest(createEvent('/shop/sitemap-manifest.json')),
    /Duplicate shop sitemap bucket/,
  )
  assert.equal(requests.length, 3)
})

test('keeps canonical-host and integer bucket guards before contacting the backend', async () => {
  const requests = installRuntime(() => productSnapshot)
  const route = shopSitemap.shopSitemapBucketRoute('/shop/sitemap-products-1.xml', appBaseURL)
  const wrongHost = createEvent('/shop/sitemap-products-1.xml')
  wrongHost.requestUrl = new URL('https://www.soulcuts.com.ua/shop/sitemap-products-1.xml')
  await assert.rejects(shopSitemap.serveShopSitemapBucket(wrongHost, route), error => error.statusCode === 404)

  for (const bucket of ['0', '2147483648']) {
    const invalidRoute = { kind: 'products', bucket }
    await assert.rejects(
      shopSitemap.serveShopSitemapBucket(createEvent(`/shop/sitemap-products-${bucket}.xml`), invalidRoute),
      error => error.statusCode === 400,
    )
  }
  assert.equal(requests.length, 0)
})

test('uses weak If-None-Match comparison for 304 responses and returns changed XML with the old tag', async () => {
  let activeSnapshot = productSnapshot
  const requests = installRuntime(() => activeSnapshot)
  const route = shopSitemap.shopSitemapBucketRoute('/shop/sitemap-products-1.xml', appBaseURL)
  const firstEvent = createEvent('/shop/sitemap-products-1.xml')
  const firstXml = await shopSitemap.serveShopSitemapBucket(firstEvent, route)
  const etag = firstEvent.responseHeaders.get('etag')
  const lastModified = firstEvent.responseHeaders.get('last-modified')

  const matchingTag = createEvent('/shop/sitemap-products-1.xml', 'GET', { 'if-none-match': etag })
  assert.equal(await shopSitemap.serveShopSitemapBucket(matchingTag, route), null)
  assert.equal(matchingTag.statusCode, 304)

  const strongListTag = createEvent('/shop/sitemap-products-1.xml', 'GET', { 'if-none-match': `"other", ${etag.slice(2)}` })
  assert.equal(await shopSitemap.serveShopSitemapBucket(strongListTag, route), null)
  assert.equal(strongListTag.statusCode, 304)

  const wildcardTag = createEvent('/shop/sitemap-products-1.xml', 'GET', { 'if-none-match': '*' })
  assert.equal(await shopSitemap.serveShopSitemapBucket(wildcardTag, route), null)
  assert.equal(wildcardTag.statusCode, 304)

  const dateOnly = createEvent('/shop/sitemap-products-1.xml', 'GET', { 'if-modified-since': lastModified })
  assert.equal(typeof await shopSitemap.serveShopSitemapBucket(dateOnly, route), 'string')
  assert.equal(dateOnly.statusCode, 200)

  activeSnapshot = {
    ...productSnapshot,
    items: [{ ...productSnapshot.items[0], lastmod: '2026-12-01T00:00:00Z' }],
  }
  const changedXmlEvent = createEvent('/shop/sitemap-products-1.xml', 'GET', { 'if-none-match': etag })
  const changedXml = await shopSitemap.serveShopSitemapBucket(changedXmlEvent, route)
  assert.notEqual(changedXml, firstXml)
  assert.notEqual(changedXmlEvent.responseHeaders.get('etag'), etag)
  assert.equal(changedXmlEvent.statusCode, 200)
  assert.equal(requests.length, 6)
})

test('pins dates only for fixed standalone pages and rejects invalid or future Last-Modified values', () => {
  assert.equal(shopSeo.shopStaticPageLastmod('/contacts'), '2026-11-25T12:20:41Z')
  assert.equal(shopSeo.shopStaticPageLastmod('/delivery-payment'), '2026-11-25T12:20:41Z')
  for (const path of ['/', '/catalog', '/brands', '/sale', '/top']) {
    assert.equal(shopSeo.shopStaticPageLastmod(path), null, path)
  }
  assert.equal(shopSeo.shopHttpLastModified('2026-12-05T11:10:00Z'), 'Sat, 05 Dec 2026 11:10:00 GMT')
  assert.equal(shopSeo.shopHttpLastModified('invalid-date'), null)
  assert.equal(shopSeo.shopHttpLastModified('2999-12-05T11:10:00Z'), null)
})

test('product XML shares a build and revalidates the bucket before reusing its ETag', async () => {
  let snapshot = { ...productSnapshot, version: 'v2:7:first' }
  const route = { kind: 'products', bucket: '71' }
  const requests = installRuntime(url => url.endsWith('/manifest')
    ? { items: [{ entity_type: 'product', bucket: 71, version: snapshot.version, count: 1 }] }
    : snapshot)
  const read = (event = createEvent('/shop/sitemap-products-71.xml')) =>
    shopSitemap.serveShopSitemapBucket(event, route)
  const first = createEvent('/shop/sitemap-products-71.xml')
  const [xml, concurrent] = await Promise.all([read(first), read()])
  assert.equal(xml, concurrent)
  const headers = { 'if-none-match': first.responseHeaders.get('etag') }
  const warm = createEvent('/shop/sitemap-products-71.xml', 'GET', headers)
  assert.equal(await read(warm), null)
  assert.equal(warm.statusCode, 304)
  assert.equal(requests.filter(request => request.url.endsWith('/product/71')).length, 1)
  snapshot = { ...snapshot, version: 'v2:7:second', items: [{ url_path: '/products/replaced' }] }
  const changed = createEvent('/shop/sitemap-products-71.xml', 'GET', headers)
  assert.match(await read(changed), /products\/replaced/)
  assert.equal(changed.statusCode, 200)
  assert.equal(requests.filter(request => request.url.endsWith('/product/71')).length, 2)
})
