import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSitemapIndexXml, sitemapSectionSources } from '../server/utils/sitemapManifest.ts'

const origin = 'https://soulcuts.com.ua'
const blog = { items: [{ path: '/blog/sitemap.xml' }, { path: '/en/blog/sitemap.xml' }] }
const shop = { items: [{ path: '/shop/sitemap-pages.xml' }, { path: '/en/shop/sitemap-pages.xml' }] }
const buildIndex = (blogManifest, shopManifest, extra = []) => buildSitemapIndexXml(origin, [
  { section: 'blog', manifest: blogManifest },
  { section: 'shop', manifest: shopManifest },
  ...extra,
])

test('the root index reflects the current leaf manifests and preserves known XML dates', () => {
  const before = buildIndex(blog, shop)
  const updated = buildIndex({
    items: [{ path: '/blog/sitemap-guides.xml', lastmod: '2026-12-10' }],
  }, {
    items: [...shop.items, { path: '/shop/sitemap-products-2.xml', lastmod: '2026-12-10T12:00:00+02:00' }],
  }, [{ section: 'another-section', manifest: { items: [{ path: '/another-section/sitemap.xml' }] } }])

  assert.match(before, /\/blog\/sitemap\.xml<\/loc>/)
  assert.match(before, /\/en\/blog\/sitemap\.xml<\/loc>/)
  assert.match(before, /\/en\/shop\/sitemap-pages\.xml<\/loc>/)
  assert.doesNotMatch(updated, /\/blog\/sitemap\.xml<\/loc>/)
  assert.match(updated, /\/blog\/sitemap-guides\.xml<\/loc><lastmod>2026-12-10<\/lastmod>/)
  assert.match(updated, /\/shop\/sitemap-products-2\.xml<\/loc><lastmod>2026-12-10T10:00:00\.000Z<\/lastmod>/)
  assert.match(updated, /\/shop\/sitemap-pages\.xml<\/loc><\/sitemap>/)
  assert.match(updated, /\/sitemap\/barbershop\.xml<\/loc><\/sitemap>/)
  assert.match(updated, /\/another-section\/sitemap\.xml<\/loc><\/sitemap>/)
})

test('section manifests cannot register duplicate, external, cross-section or root paths', () => {
  for (const path of ['//example.com/shop/sitemap-pages.xml', '/blog/sitemap.xml', '/en/blog/sitemap.xml', '/sitemap.xml']) {
    assert.throws(() => buildIndex(blog, { items: [{ path }] }), /Invalid sitemap section leaf path/)
  }
  assert.throws(() => buildIndex(blog, { items: [...shop.items, ...shop.items] }), /Duplicate sitemap index leaf/)
  assert.throws(() => buildIndex([], shop), /Invalid sitemap section manifest/)
})

test('the configured internal endpoint identifies the section and any future section follows the same contract', () => {
  const blogEndpoint = 'http://blog:3000/blog/sitemap-manifest.json'
  const guidesEndpoint = 'http://guides:3000/guides/sitemap-manifest.json'
  assert.deepEqual(sitemapSectionSources(`${blogEndpoint}, ${guidesEndpoint}`), [
    { section: 'blog', endpoint: blogEndpoint },
    { section: 'guides', endpoint: guidesEndpoint },
  ])
  assert.throws(() => sitemapSectionSources(`${blogEndpoint},${blogEndpoint}`), /Invalid sitemap section manifest endpoint/)
  assert.throws(() => sitemapSectionSources(`${blogEndpoint}?preview=1`), /Invalid sitemap section manifest endpoint/)
})
