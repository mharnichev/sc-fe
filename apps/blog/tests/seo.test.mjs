import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const importTypeScript = async source => import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`)
const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const seo = await importTypeScript(await read('../utils/blogSeo.ts'))
const metadata = await importTypeScript(await read('../data/postMetadata.ts'))
globalThis.__blogSeoMetadata = metadata
const pageMetadata = await importTypeScript((await read('../data/pageMetadata.ts'))
  .replace("import { blogPostListingLastmod, isIndexableBlogPost, postMetadata } from './postMetadata'", 'const { blogPostListingLastmod, isIndexableBlogPost, postMetadata } = globalThis.__blogSeoMetadata'))
const data = await importTypeScript((await read('../data/posts.ts'))
  .replace(/^import (\w+) from '(.+\.(?:jpg|webp|avif))'$/gm, (_, name, path) => `const ${name} = ${JSON.stringify(`/blog/_nuxt/${path.split('/').at(-1)}`)}`)
  .replace("import { isIndexableBlogPost, postMetadata } from './postMetadata'", 'const { isIndexableBlogPost, postMetadata } = globalThis.__blogSeoMetadata'))

// Execute each page's setup to verify the actual head it registers, including SSR
// reactivity. Asset imports stay mocked; delayed gallery loaders never run here.
const pageHead = async (page, {
  slug,
  locale = 'uk',
  siteUrl = 'https://soulcuts.com.ua',
  editorialPost = null,
  editorialFailure = null,
  redirectLocation = null,
} = {}) => {
  const heads = []
  const seoMetas = []
  const responseHeaders = new Map()
  const editorialCalls = []
  const navigateCalls = []
  const language = { value: locale }
  const useResponseHeader = name => Object.defineProperty({}, 'value', {
    get: () => responseHeaders.get(name),
    set: value => responseHeaders.set(name, value),
  })
  const mocks = {
    ...seo,
    blogPostLastmod: metadata.blogPostLastmod,
    blogLastModifiedHeader: pageMetadata.blogLastModifiedHeader,
    useBlogPageLastModified: path => {
      const lastmod = pageMetadata.blogPageLastmod(path)
      if (lastmod) useResponseHeader('Last-Modified').value = pageMetadata.blogLastModifiedHeader(lastmod)
      return lastmod
    },
    getPostBySlug: data.getPostBySlug,
    getRelatedPosts: data.getRelatedPosts,
    loadBlogPostImage: data.loadBlogPostImage,
    localizePost: data.localizePost,
    getFeaturedPost: data.getFeaturedPost,
    getLatestPosts: data.getLatestPosts,
    getLocalizedPosts: data.getLocalizedPosts,
    formatPostDate: data.formatPostDate,
    formatReadMinutes: data.formatReadMinutes,
    postMetadata: metadata.postMetadata,
    useBlogEditorialContent: () => ({
      listPublished: async () => [],
      getPublished: async postSlug => {
        editorialCalls.push(['get', postSlug])
        if (editorialFailure) throw editorialFailure
        if (editorialPost) return editorialPost
        throw Object.assign(new Error('Not found'), { statusCode: 404 })
      },
      resolveRedirect: async path => {
        editorialCalls.push(['redirect', path])
        if (redirectLocation) return redirectLocation
        throw Object.assign(new Error('Not found'), { statusCode: 404 })
      },
    }),
    useAsyncData: async (_key, handler) => {
      try {
        return { data: { value: await handler() }, error: { value: null } }
      }
      catch (error) {
        return { data: { value: null }, error: { value: error } }
      }
    },
    navigateTo: async (...args) => { navigateCalls.push(args); return undefined },
    useRuntimeConfig: () => ({ public: { siteUrl } }),
    useBlogLocale: () => ({ locale: language, terms: { value: { contacts: {} } } }),
    useBlogAnalytics: () => ({ trackBlogEvent: () => {} }),
    useBlogFeedback: () => ({ sendFeedback: () => {} }),
    useRoute: () => ({ params: { slug }, path: `/posts/${slug}`, query: { utm_source: 'test' } }),
    computed: callback => ({ get value() { return callback() } }),
    ref: value => ({ value }),
    reactive: value => value,
    onMounted: () => {},
    onBeforeUnmount: () => {},
    useHead: head => heads.push(head),
    useSeoMeta: meta => seoMetas.push(meta),
    useResponseHeader,
    createError: error => Object.assign(new Error(error.statusMessage), error),
  }
  let source = (await read(`../pages/${page}`)).match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
  if (page === 'terms.vue') source = source.replace("import termsMarkdown from '~/data/terms-and-conditions.md?raw'", "const termsMarkdown = '# Terms\\n\\n---\\n\\n# Soul Cuts — Terms of Use'")
  source = source.replace(/^import .*$/gm, '')
  const names = Object.keys(mocks)
  const compiled = stripTypeScriptTypes(`const { ${names.join(', ')} } = mocks\n${source}`)
  await new Function('mocks', `return (async () => { ${compiled} })()`)(mocks)
  return {
    language,
    heads: () => heads.map(head => typeof head === 'function' ? head() : head),
    meta: () => Object.fromEntries(Object.entries(seoMetas.at(-1)).map(([key, value]) => [key, typeof value === 'function' ? value() : value])),
    lastModified: () => responseHeaders.get('Last-Modified'),
    editorialCalls,
    navigateCalls,
  }
}

for (const [page, path] of [['index.vue', '/'], ['posts/index.vue', '/posts'], ['contacts.vue', '/contacts']]) {
  test(`${page} registers exactly one clean /blog canonical from root or blog site configs`, async () => {
    for (const siteUrl of ['https://soulcuts.com.ua', 'https://soulcuts.com.ua/blog/']) {
      const actual = await pageHead(page, { siteUrl })
      const links = actual.heads().flatMap(head => head.link || []).filter(link => link.rel === 'canonical')
      assert.deepEqual(links, [{ rel: 'canonical', href: `https://soulcuts.com.ua/blog${path}` }])
    }
  })
}

test('canonical helpers remove query/fragment/trailing slash and reject unsafe base URLs', () => {
  assert.equal(seo.blogCanonicalUrl('https://soulcuts.com.ua/blog/', '/posts/?utm_source=x#top'), 'https://soulcuts.com.ua/blog/posts')
  for (const invalid of ['javascript:alert(1)', 'https://user:secret@example.com/blog', 'https://example.com/blog?tracking=1', 'https://example.com/private']) {
    assert.throws(() => seo.blogCanonicalUrl(invalid), /Invalid blog site URL/)
  }
})

const expectedPageLastmods = {
  '/': '2026-08-02',
  '/posts': '2026-08-02',
  '/about': '2026-07-12',
  '/contacts': '2026-10-19',
  '/terms': '2026-07-22',
}

for (const [page, path] of [['index.vue', '/'], ['posts/index.vue', '/posts'], ['about.vue', '/about'], ['contacts.vue', '/contacts'], ['terms.vue', '/terms']]) {
  test(`${path} HTML Last-Modified matches the shared sitemap date`, async () => {
    const actual = await pageHead(page)
    const lastmod = pageMetadata.blogPageLastmod(path)
    assert.equal(lastmod, expectedPageLastmods[path])
    assert.equal(actual.lastModified(), pageMetadata.blogLastModifiedHeader(lastmod))
  })
}

for (const rawPost of data.posts) {
  test(`${rawPost.slug} renders real localized article schema and preserves hero priorities`, async () => {
    const actual = await pageHead('posts/[slug].vue', { slug: rawPost.slug })
    for (const locale of ['uk', 'en']) {
      actual.language.value = locale
      const post = data.localizePost(rawPost, locale)
      const heads = actual.heads()
      const scripts = heads.flatMap(head => head.script || [])
      assert.equal(scripts.length, 1)
      assert.equal(scripts[0].type, 'application/ld+json')
      const schema = JSON.parse(scripts[0].innerHTML)
      const url = `https://soulcuts.com.ua/blog/posts/${post.slug}`
      assert.equal(schema['@type'], 'BlogPosting')
      assert.equal(schema.headline, post.title)
      assert.equal(schema.description, post.excerpt)
      assert.equal(schema.datePublished, post.publishedAt)
      assert.equal(schema.dateModified, rawPost.modifiedAt)
      assert.equal(schema.author.name, post.author)
      assert.equal(schema.author['@type'], rawPost.slug === 'barbering-in-the-museum' ? 'Organization' : 'Person')
      assert.deepEqual(schema.publisher, { '@type': 'Organization', name: 'Soul Cuts', url: 'https://soulcuts.com.ua/' })
      assert.equal(schema.url, url)
      assert.equal(schema.mainEntityOfPage['@id'], url)
      assert.equal(schema.inLanguage, locale === 'uk' ? 'uk-UA' : 'en')
      assert.deepEqual(schema.image, [new URL(post.coverImage, 'https://soulcuts.com.ua/blog/').href])
      const links = heads.flatMap(head => head.link || [])
      assert.deepEqual(links.filter(link => link.rel === 'canonical'), [{ rel: 'canonical', href: url }])
      assert.equal(links.filter(link => link.rel === 'preload' && link.as === 'image' && link.fetchpriority === 'high').length, 2)
      assert.equal(actual.meta().ogUrl, url)
      assert.equal(actual.meta().ogImage, schema.image[0])
      const lastmod = metadata.blogPostLastmod(rawPost)
      assert.equal(actual.lastModified(), pageMetadata.blogLastModifiedHeader(lastmod))
    }
  })
}

test('legacy article URLs keep their static content and never resolve through the CMS', async () => {
  for (const rawPost of data.posts) {
    const actual = await pageHead('posts/[slug].vue', { slug: rawPost.slug })
    assert.deepEqual(actual.editorialCalls, [])
    const canonical = actual.heads().flatMap(head => head.link || []).find(link => link.rel === 'canonical')
    assert.equal(canonical.href, `https://soulcuts.com.ua/blog/posts/${rawPost.slug}`)
  }
})

test('CMS articles render localized SEO metadata and BlogPosting dates from modified_at', async () => {
  const editorialPost = {
    id: 21,
    slug: 'new-editorial-story',
    title: 'Editorial title',
    summary: 'Article summary',
    body: 'First paragraph.\\n\\nSecond paragraph.',
    seo_title: 'Search title',
    seo_description: 'Search description',
    cover_url: 'https://cdn.example/editorial.jpg',
    cover_alt: 'An editorial cover',
    published_at: '2026-12-10T12:00:00Z',
    modified_at: '2026-12-11T08:15:00Z',
    is_noindex: false,
  }
  const actual = await pageHead('posts/[slug].vue', { slug: editorialPost.slug, editorialPost })
  const canonical = actual.heads().flatMap(head => head.link || []).find(link => link.rel === 'canonical')
  const articleScript = actual.heads().flatMap(head => head.script || []).find(script => script.key === 'blog-article')
  const article = JSON.parse(articleScript.innerHTML)

  assert.equal(canonical.href, `https://soulcuts.com.ua/blog/posts/${editorialPost.slug}`)
  assert.equal(actual.meta().title, 'Search title')
  assert.equal(actual.meta().description, 'Search description')
  assert.equal(actual.meta().robots, 'index, follow')
  assert.equal(actual.meta().articleModifiedTime, editorialPost.modified_at)
  assert.equal(actual.lastModified(), new Date(editorialPost.modified_at).toUTCString())
  assert.equal(article['@type'], 'BlogPosting')
  assert.equal(article.dateModified, editorialPost.modified_at)
})

test('CMS slug changes resolve through the registry to a permanent page redirect', async () => {
  const actual = await pageHead('posts/[slug].vue', {
    slug: 'previous-editorial-url',
    redirectLocation: '/blog/posts/current-editorial-url',
  })

  assert.deepEqual(actual.navigateCalls, [['/posts/current-editorial-url', { redirectCode: 301 }]])
  assert.deepEqual(actual.editorialCalls, [
    ['get', 'previous-editorial-url'],
    ['redirect', '/blog/posts/previous-editorial-url'],
  ])
})

test('CMS upstream failures produce a 503 instead of a false 404', async () => {
  await assert.rejects(
    pageHead('posts/[slug].vue', {
      slug: 'new-editorial-story',
      editorialFailure: Object.assign(new Error('API unavailable'), { statusCode: 502 }),
    }),
    error => error.statusCode === 503,
  )
})

test('JSON-LD serialization round-trips hostile text without closing its script', () => {
  const payload = { headline: '</script><script>alert("x")</script> & >\u2028\u2029' }
  const serialized = seo.serializeBlogJsonLd(payload)
  assert.doesNotMatch(serialized, /[<>&\u2028\u2029]/)
  assert.deepEqual(JSON.parse(serialized), payload)
})
