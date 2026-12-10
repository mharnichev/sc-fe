import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const toDataUrl = source => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`
const metadataSource = await readFile(new URL('../data/postMetadata.ts', import.meta.url), 'utf8')
const metadata = await import(toDataUrl(metadataSource))
globalThis.__blogSitemapMetadataMocks = {
  ...metadata,
  postMetadata: {
    ...metadata.postMetadata,
    privateStory: { slug: 'private-story', publishedAt: '2026-01-01', visibility: 'unlisted' },
    futureStory: { slug: 'future-story', publishedAt: '2099-01-01' },
    badSlug: { slug: 'bad/slug', publishedAt: '2026-01-01' },
    updatedStory: { slug: 'updated-story', publishedAt: '2026-10-01', modifiedAt: '2026-10-16' },
    listedStory: { slug: 'listed-story', publishedAt: '2026-10-01', listingModifiedAt: '2026-10-12' },
  },
}
const pageMetadataSource = (await readFile(new URL('../data/pageMetadata.ts', import.meta.url), 'utf8'))
  .replace("import { blogPostListingLastmod, isIndexableBlogPost, postMetadata } from './postMetadata'", 'const { blogPostListingLastmod, isIndexableBlogPost, postMetadata } = globalThis.__blogSitemapMetadataMocks')
const pageMetadata = await import(toDataUrl(pageMetadataSource))

const dataSource = (await readFile(new URL('../data/posts.ts', import.meta.url), 'utf8'))
  .replace(/^import (\w+) from '.+\.(?:jpg|webp|avif)'$/gm, 'const $1 = "/image"')
  .replace("import { isIndexableBlogPost, postMetadata } from './postMetadata'", 'const { isIndexableBlogPost, postMetadata } = globalThis.__blogSitemapMetadataMocks')
const data = await import(toDataUrl(dataSource))

globalThis.__blogSitemapRuntimeMocks = {
  blogPostLastmod: metadata.blogPostLastmod,
  isIndexableBlogPost: metadata.isIndexableBlogPost,
  postMetadata: globalThis.__blogSitemapMetadataMocks.postMetadata,
  getBlogSitemapPageMetadata: pageMetadata.getBlogSitemapPageMetadata,
  defineEventHandler: handler => handler,
  useRuntimeConfig: () => ({ public: { siteUrl: 'https://soulcuts.com.ua/blog' } }),
  setHeader: () => {},
}
const routeSource = `const { defineEventHandler, useRuntimeConfig, setHeader } = globalThis.__blogSitemapRuntimeMocks\n${(await readFile(new URL('../server/routes/sitemap.xml.ts', import.meta.url), 'utf8'))
  .replace("import { blogPostLastmod, isIndexableBlogPost, postMetadata } from '../../data/postMetadata'", 'const { blogPostLastmod, isIndexableBlogPost, postMetadata } = globalThis.__blogSitemapRuntimeMocks')
  .replace("import { getBlogSitemapPageMetadata } from '../../data/pageMetadata'", 'const { getBlogSitemapPageMetadata } = globalThis.__blogSitemapRuntimeMocks')}`
const { blogSitemapXml } = await import(toDataUrl(routeSource))

test('post pages and the sitemap share one publication metadata source', () => {
  const declared = Object.values(metadata.postMetadata)
  assert.deepEqual(
    data.posts.map(({ slug, publishedAt, visibility }) => ({ slug, publishedAt, visibility })),
    declared.map(({ slug, publishedAt, visibility }) => ({ slug, publishedAt, visibility })),
  )
  assert.deepEqual(
    data.getLocalizedPosts('en').map(post => post.slug).sort(),
    declared.filter(metadata.isIndexableBlogPost).map(post => post.slug).sort(),
  )
})

test('fixed public pages use tracked UTC content revision dates', () => {
  assert.deepEqual(pageMetadata.blogPageRevisionDates, {
    '/': '2026-06-08',
    '/posts': '2026-06-08',
    '/about': '2026-07-12',
    '/contacts': '2026-10-19',
    '/terms': '2026-07-22',
  })
})

test('blog sitemap includes published public posts and excludes private, future, and unsafe URLs', () => {
  const xml = blogSitemapXml('https://soulcuts.com.ua/blog', Date.parse('2026-10-17'))
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/posts\/history-of-idem-na-bukvy<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/posts\/barbering-in-the-museum<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/posts\/history-of-idem-na-bukvy<\/loc>\s+<lastmod>2026-08-02<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/posts\/barbering-in-the-museum<\/loc>\s+<lastmod>2026-07-03<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/<\/loc>\s+<lastmod>2026-10-12<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/posts<\/loc>\s+<lastmod>2026-10-12<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/about<\/loc>\s+<lastmod>2026-07-12<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/contacts<\/loc>\s+<lastmod>2026-10-19<\/lastmod>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/blog\/terms<\/loc>\s+<lastmod>2026-07-22<\/lastmod>/)
  assert.match(xml, /updated-story<\/loc>\s+<lastmod>2026-10-16<\/lastmod>/)
  assert.match(xml, /listed-story<\/loc>\s+<lastmod>2026-10-01<\/lastmod>/)
  assert.doesNotMatch(xml, /private-story|future-story|bad\/slug|newsletter\/unsubscribe/)
  assert.equal((xml.match(/<loc>/g) || []).length, 9)
  assert.equal((xml.match(/<lastmod>/g) || []).length, 9)
})

test('blog sitemap rejects an incorrect canonical base', () => {
  assert.throws(() => blogSitemapXml('https://other.example/blog?token=secret'), /Invalid blog sitemap site URL/)
  assert.throws(() => blogSitemapXml('https://other.example/private'), /Invalid blog sitemap site URL/)
})

const sitemapManifestSource = await readFile(new URL('../data/sitemapManifest.ts', import.meta.url), 'utf8')
const sitemapManifestData = await import(toDataUrl(sitemapManifestSource))
const manifestHeaders = new Map()
globalThis.__blogSitemapManifestMocks = {
  ...sitemapManifestData,
  defineEventHandler: handler => handler,
  setHeader: (_event, name, value) => manifestHeaders.set(name, value),
}
const sitemapManifestRouteSource = (await readFile(new URL('../server/routes/sitemap-manifest.json.ts', import.meta.url), 'utf8'))
  .replace("import { blogSitemapLeaves } from '../../data/sitemapManifest'", 'const { blogSitemapLeaves } = globalThis.__blogSitemapManifestMocks')
  .replace('defineEventHandler((event)', 'globalThis.__blogSitemapManifestMocks.defineEventHandler((event)')
  .replaceAll('setHeader(event,', 'globalThis.__blogSitemapManifestMocks.setHeader(event,')
const { default: blogSitemapManifestHandler } = await import(toDataUrl(sitemapManifestRouteSource))

test('blog sitemap manifest lists local sitemap leaves without guessed artifact dates', () => {
  manifestHeaders.clear()
  assert.deepEqual(blogSitemapManifestHandler({}), {
    items: [{ path: '/blog/sitemap.xml' }],
  })
  assert.deepEqual(Object.fromEntries(manifestHeaders), {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=900',
    'x-robots-tag': 'noindex',
  })
})

