import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const toDataUrl = source => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`
const sitemapEtagUrl = toDataUrl(await readFile(new URL('../../../packages/shared-utils/src/sitemapEtag.ts', import.meta.url), 'utf8'))
const blogSeoUrl = toDataUrl(await readFile(new URL('../utils/blogSeo.ts', import.meta.url), 'utf8'))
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
  listIndexableEditorialPosts: async () => [],
  defineEventHandler: handler => handler,
  config: { apiBase: 'http://backend:8000/api/v1', public: { siteUrl: 'https://soulcuts.com.ua/blog' } },
  useRuntimeConfig: () => globalThis.__blogSitemapRuntimeMocks.config,
  $fetch: Object.assign(async () => null, {
    create: () => async () => ({ total: 0, page: 1, page_size: 100, items: [] }),
  }),
  getRequestHeader: (event, name) => event.requestHeaders.get(name.toLowerCase()),
  setHeader: (event, name, value) => event.responseHeaders.set(name.toLowerCase(), value),
  setResponseStatus: (event, statusCode) => { event.statusCode = statusCode },
}
const routeSource = `const { defineEventHandler, useRuntimeConfig, setHeader, getRequestHeader, setResponseStatus, listIndexableEditorialPosts } = globalThis.__blogSitemapRuntimeMocks\n${(await readFile(new URL('../server/routes/blog/sitemap.xml.ts', import.meta.url), 'utf8'))
  .replace("import { blogPostLastmod, isIndexableBlogPost, postMetadata } from '../../../data/postMetadata'", 'const { blogPostLastmod, isIndexableBlogPost, postMetadata } = globalThis.__blogSitemapRuntimeMocks')
  .replace("import { getBlogSitemapPageMetadata } from '../../../data/pageMetadata'", 'const { getBlogSitemapPageMetadata } = globalThis.__blogSitemapRuntimeMocks')
  .replace("import { listIndexableEditorialPosts } from '../../utils/blogEditorialSitemap'", '')
  .replace("import { blogCanonicalUrl } from '../../../utils/blogSeo'", `import { blogCanonicalUrl } from '${blogSeoUrl}'`)
  .replace("import { matchesIfNoneMatch, sitemapEtag } from '@shared-utils'", `import { matchesIfNoneMatch, sitemapEtag } from '${sitemapEtagUrl}'`)}`
const { blogSitemapXml, default: handleBlogSitemap } = await import(toDataUrl(routeSource))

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

test('English blog sitemap uses /en canonicals and excludes untranslated or noindex editorial posts', () => {
  const xml = blogSitemapXml('https://soulcuts.com.ua/blog', Date.parse('2026-10-17'), [
    { slug: 'english-story', modified_at: '2026-10-16T00:00:00Z' },
  ], 'en')
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/blog\/posts\/history-of-idem-na-bukvy<\/loc>/)
  assert.match(xml, /<loc>https:\/\/soulcuts\.com\.ua\/en\/blog\/posts\/english-story<\/loc>/)
  assert.doesNotMatch(xml, /https:\/\/soulcuts\.com\.ua\/blog\//)
})

test('blog sitemap uses a weak ETag for 304 responses and returns changed XML with the old tag', async () => {
  const firstEvent = { requestHeaders: new Map(), responseHeaders: new Map(), statusCode: 200 }
  const firstXml = await handleBlogSitemap(firstEvent)
  const etag = firstEvent.responseHeaders.get('etag')
  assert.match(etag, /^W\/"sha256-[a-f0-9]{64}"$/)

  const matchingEvent = {
    requestHeaders: new Map([['if-none-match', etag]]),
    responseHeaders: new Map(),
    statusCode: 200,
  }
  assert.equal(await handleBlogSitemap(matchingEvent), null)
  assert.equal(matchingEvent.statusCode, 304)

  const originalSiteUrl = globalThis.__blogSitemapRuntimeMocks.config.public.siteUrl
  globalThis.__blogSitemapRuntimeMocks.config.public.siteUrl = 'https://changed.example/blog'
  try {
    const changedEvent = {
      requestHeaders: new Map([['if-none-match', etag]]),
      responseHeaders: new Map(),
      statusCode: 200,
    }
    const changedXml = await handleBlogSitemap(changedEvent)
    assert.notEqual(changedXml, firstXml)
    assert.notEqual(changedEvent.responseHeaders.get('etag'), etag)
    assert.equal(changedEvent.statusCode, 200)
  }
  finally {
    globalThis.__blogSitemapRuntimeMocks.config.public.siteUrl = originalSiteUrl
  }
})

test('blog sitemap rejects an incorrect canonical base', () => {
  assert.throws(() => blogSitemapXml('https://other.example/blog?token=secret'), /Invalid blog sitemap site URL/)
  assert.throws(() => blogSitemapXml('https://other.example/private'), /Invalid blog sitemap site URL/)
})

const sitemapManifestSource = (await readFile(new URL('../data/sitemapManifest.ts', import.meta.url), 'utf8'))
  .replace(
    "import { blogPostLastmod, isIndexableBlogPost, postMetadata } from './postMetadata'",
    'const { blogPostLastmod, isIndexableBlogPost, postMetadata } = globalThis.__blogSitemapMetadataMocks',
  )
  .replace("import { getBlogSitemapPageMetadata } from './pageMetadata'", `import { getBlogSitemapPageMetadata } from '${toDataUrl(pageMetadataSource)}'`)
const sitemapManifestData = await import(toDataUrl(sitemapManifestSource))
const manifestHeaders = new Map()
globalThis.__blogSitemapManifestMocks = {
  ...sitemapManifestData,
  defineEventHandler: handler => handler,
  useRuntimeConfig: () => ({ apiBase: 'http://backend:8000/api/v1' }),
  getLatestIndexableEditorialModifiedAt: async (apiBase) => {
    assert.equal(apiBase, 'http://backend:8000/api/v1')
    if (globalThis.__blogSitemapManifestMocks.error) throw globalThis.__blogSitemapManifestMocks.error
    return null
  },
  setHeader: (_event, name, value) => manifestHeaders.set(name, value),
  createError: error => Object.assign(new Error(error.statusMessage), error),
}
const sitemapManifestRouteSource = (await readFile(new URL('../server/routes/blog/sitemap-manifest.json.ts', import.meta.url), 'utf8'))
  .replace("import { getBlogSitemapManifestItems } from '../../../data/sitemapManifest'", 'const { getBlogSitemapManifestItems } = globalThis.__blogSitemapManifestMocks')
  .replace("import { getLatestIndexableEditorialModifiedAt } from '../../utils/blogEditorialSitemap'", 'const { getLatestIndexableEditorialModifiedAt } = globalThis.__blogSitemapManifestMocks')
  .replace('defineEventHandler((event)', 'globalThis.__blogSitemapManifestMocks.defineEventHandler((event)')
  .replace('defineEventHandler(async (event)', 'globalThis.__blogSitemapManifestMocks.defineEventHandler(async (event)')
  .replace('useRuntimeConfig(event)', 'globalThis.__blogSitemapManifestMocks.useRuntimeConfig(event)')
  .replaceAll('setHeader(event,', 'globalThis.__blogSitemapManifestMocks.setHeader(event,')
  .replace('createError({', 'globalThis.__blogSitemapManifestMocks.createError({')
const { default: blogSitemapManifestHandler } = await import(toDataUrl(sitemapManifestRouteSource))

test('blog sitemap manifest lists local sitemap leaves with the latest known editorial date', async () => {
  manifestHeaders.clear()
  assert.deepEqual(await blogSitemapManifestHandler({}), {
    items: [
      { path: '/blog/sitemap.xml', lastmod: '2026-10-19' },
      { path: '/en/blog/sitemap.xml', lastmod: '2026-10-19' },
    ],
  })
  assert.deepEqual(Object.fromEntries(manifestHeaders), {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=60',
    'x-robots-tag': 'noindex',
  })
})

test('blog sitemap manifest lastmod follows newer CMS editorial dates', () => {
  assert.deepEqual(sitemapManifestData.getBlogSitemapManifestItems('2026-12-11T08:15:00Z'), [
    { path: '/blog/sitemap.xml', lastmod: '2026-12-11T08:15:00.000Z' },
    { path: '/en/blog/sitemap.xml', lastmod: '2026-12-11T08:15:00.000Z' },
  ])
})

test('blog sitemap manifest returns a retryable no-store 503 when the editorial API fails', async () => {
  manifestHeaders.clear()
  globalThis.__blogSitemapManifestMocks.error = new Error('API unavailable')
  try {
    await assert.rejects(blogSitemapManifestHandler({}), error => error.statusCode === 503)
    assert.deepEqual(Object.fromEntries(manifestHeaders), {
      'cache-control': 'no-store',
      'retry-after': 30,
    })
  }
  finally {
    globalThis.__blogSitemapManifestMocks.error = null
  }
})

