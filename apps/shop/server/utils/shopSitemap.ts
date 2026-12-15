import type { H3Event } from 'h3'
import type { ProductSitemapDocument, ShopSitemapEntry } from './sitemapXml'
import { shopHttpLastModified, validShopLastmod } from '../../utils/shopSeo'
import { productSitemapDocument, sendSitemapXml, sitemapUrlSetXml } from './sitemapXml'

export const SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS = 5000
export const SHOP_SITEMAP_MAX_BUCKET = 2_147_483_647
const SHOP_SITEMAP_BUCKET_SIZE = 10_000
const CATEGORY_ROUTES_MAX_AGE = 60

export type ShopSitemapBucketKind = 'products' | 'categories'

export type ShopSitemapBucketRoute = {
  bucket: string
  kind: ShopSitemapBucketKind
  locale: 'uk' | 'en'
}

export type ShopSitemapSnapshot = {
  version: string
  lastmod?: string | null
  items: ShopSitemapEntry[]
}

export type ShopSitemapManifestItem = {
  path: string
  lastmod?: string
}

export type ShopSitemapManifest = {
  items: ShopSitemapManifestItem[]
}

type ShopSitemapManifestBucket = {
  entity_type: 'product' | 'category'
  bucket: number
  count: number
  version: string
  lastmod?: string | null
}

type ShopApiSitemapManifest = {
  version: string
  items: ShopSitemapManifestBucket[]
}

interface PublicCategorySitemapNode {
  id: number
  slug: string
  is_indexable?: boolean
  name_en?: string | null
  description?: string | null
  description_en?: string | null
  children: PublicCategorySitemapNode[]
}

// The public tree excludes empty branches. The snapshot still owns canonical
// URLs and dates, including the route shape determined by the complete tree.
const loadBrowsableSitemapCategories = defineCachedFunction(async (upstreamBase: string) => {
  const tree = await $fetch<PublicCategorySitemapNode[]>(`${upstreamBase}/public/categories/tree`, {
    retry: 0,
    timeout: SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS,
  })
  const buckets: Record<string, number> = {}
  const englishBuckets: Record<string, number> = {}

  const visit = (nodes: PublicCategorySitemapNode[], parent: string, parentEnglish: boolean) => {
    for (const node of nodes) {
      const path = `${parent}/${node.slug}`
      if (node.is_indexable !== false) {
        buckets[path] = Math.ceil(node.id / SHOP_SITEMAP_BUCKET_SIZE)
      }
      const translatedPath = parentEnglish && Boolean(node.name_en?.trim())
      const englishIndexable = translatedPath
        && node.is_indexable !== false
        && (!node.description?.trim() || Boolean(node.description_en?.trim()))
      if (englishIndexable) englishBuckets[path] = Math.ceil(node.id / SHOP_SITEMAP_BUCKET_SIZE)
      visit(node.children, path, translatedPath)
    }
  }
  visit(tree, '', true)
  return { uk: buckets, en: englishBuckets }
}, { name: 'shop-category-sitemap-routes', maxAge: CATEGORY_ROUTES_MAX_AGE, swr: false })

export const buildShopSitemapManifest = (
  manifest: ShopApiSitemapManifest,
  appBaseUrl: string,
  categoryBuckets: ReadonlySet<number>,
): ShopSitemapManifest => {
  if (!manifest || typeof manifest.version !== 'string' || !Array.isArray(manifest.items)) {
    throw new Error('Invalid shop sitemap manifest')
  }

  const shopPath = new URL(appBaseUrl, 'http://localhost').pathname.replace(/\/+$/, '')
  const items: ShopSitemapManifestItem[] = [{ path: `${shopPath}/sitemap-pages.xml` }]
  const seen = new Set<string>()

  for (const entry of manifest.items) {
    if (!entry || !['product', 'category'].includes(entry.entity_type)
      || !Number.isSafeInteger(entry.bucket) || entry.bucket < 1 || entry.bucket > SHOP_SITEMAP_MAX_BUCKET
      || !Number.isSafeInteger(entry.count) || entry.count < 0 || entry.count > SHOP_SITEMAP_BUCKET_SIZE) {
      throw new Error('Invalid shop sitemap bucket')
    }
    if (entry.count === 0 || (entry.entity_type === 'category' && !categoryBuckets.has(entry.bucket))) continue

    const key = `${entry.entity_type}:${entry.bucket}`
    if (seen.has(key)) throw new Error('Duplicate shop sitemap bucket')
    seen.add(key)

    const kind = entry.entity_type === 'product' ? 'products' : 'categories'
    const path = `${shopPath}/sitemap-${kind}-${entry.bucket}.xml`
    const lastmod = validShopLastmod(typeof entry.lastmod === 'string' ? entry.lastmod : undefined)
    items.push(lastmod ? { path, lastmod } : { path })
  }

  if (items.length > 50_000) throw new Error('Sitemap manifest URL limit exceeded')
  return { items }
}

const upstreamOptions = { retry: 0, timeout: SHOP_SITEMAP_UPSTREAM_TIMEOUT_MS }
const manifests = new Map<string, Promise<ShopApiSitemapManifest>>()

function readManifest(upstream: string, locale: 'uk' | 'en' = 'uk') {
  const key = `${upstream}:${locale}`
  let task = manifests.get(key)
  if (!task) {
    task = $fetch<ShopApiSitemapManifest>(upstream + '/public/seo/sitemap/shop/manifest', {
      ...upstreamOptions,
      query: locale === 'en' ? { locale } : undefined,
    }).finally(() => manifests.delete(key))
    manifests.set(key, task)
  }
  return task
}

const productDocuments = new Map<string, ProductSitemapDocument>()
const generating = new Map<string, Promise<ProductSitemapDocument>>()
const MAX_XML_BYTES = 12 * 1024 * 1024
const xmlBytes = (xml: string) => xml.length * 2
let storedBytes = 0

function rememberDocument(key: string, document: ProductSitemapDocument) {
  // Old API versions only compared the latest stock timestamp in the shard.
  if (!document.version.startsWith('v2:')) return
  const size = xmlBytes(document.xml)
  if (size > MAX_XML_BYTES) return
  const old = productDocuments.get(key)
  if (old) {
    storedBytes -= xmlBytes(old.xml)
    productDocuments.delete(key)
  }
  productDocuments.set(key, document)
  storedBytes += size
  while (storedBytes > MAX_XML_BYTES || productDocuments.size > 16) {
    const first = productDocuments.entries().next().value
    if (!first) break
    productDocuments.delete(first[0])
    storedBytes -= xmlBytes(first[1].xml)
  }
}

async function loadProductDocument(upstream: string, bucket: string, site: string, base: string): Promise<ProductSitemapDocument> {
  const key = JSON.stringify([upstream, bucket, site, base])
  const locale = base.startsWith('/en/') ? 'en' : 'uk'
  // Recheck the revision after joining a build that started before this request.
  const pending = generating.get(key)
  const existing = pending ? await pending : productDocuments.get(key)
  if (existing) {
    const manifest = await readManifest(upstream, locale)
    const current = manifest.items.find(item => item.entity_type === 'product' && item.bucket === Number(bucket))
    if (current && current.count > 0 && current.version === existing.version) return existing
    const newer = generating.get(key)
    if (newer) return newer
  }
  const task = $fetch<ShopSitemapSnapshot>(upstream + '/public/seo/sitemap/shop/product/' + bucket, {
    ...upstreamOptions,
    query: locale === 'en' ? { locale } : undefined,
  })
    .then(async (snapshot) => {
      if (!snapshot?.version || !Array.isArray(snapshot.items)) throw new Error('Invalid product sitemap snapshot')
      const document = await productSitemapDocument(snapshot.items, site, base, snapshot.version, snapshot.lastmod)
      rememberDocument(key, document)
      return document
    })
    .finally(() => generating.delete(key))
  generating.set(key, task)
  return task
}

export const loadShopSitemapManifest = async (event: H3Event): Promise<ShopSitemapManifest> => {
  const { apiBase, public: { searchIndexingEnabled } } = useRuntimeConfig(event)
  if (searchIndexingEnabled !== true) return { items: [] }

  const upstreamBase = String(apiBase || '').replace(/\/+$/, '')
  if (!upstreamBase) throw new Error('Missing shop sitemap upstream')

  const [manifest, englishManifest, browsableCategories] = await Promise.all([
    readManifest(upstreamBase, 'uk'),
    readManifest(upstreamBase, 'en'),
    loadBrowsableSitemapCategories(upstreamBase),
  ])
  return {
    items: [
      ...buildShopSitemapManifest(manifest, '/shop/', new Set(Object.values(browsableCategories.uk))).items,
      ...buildShopSitemapManifest(englishManifest, '/en/shop/', new Set(Object.values(browsableCategories.en))).items,
    ],
  }
}

export const shopSitemapBucketRoute = (pathname: string, appBaseUrl: string): ShopSitemapBucketRoute | null => {
  const basePaths = appBaseUrl === '/shop/'
    ? ['/shop', '/en/shop']
    : [new URL(appBaseUrl, 'http://localhost').pathname.replace(/\/+$/, '')]
  const basePath = basePaths.find(base => pathname === base || pathname.startsWith(`${base}/`))
  if (!basePath) return null
  const path = basePath ? pathname.slice(basePath.length) || '/' : pathname
  const match = /^\/sitemap-(products|categories)-(\d+)\.xml$/.exec(path)
  if (!match) return null

  return {
    kind: match[1] as ShopSitemapBucketKind,
    bucket: match[2]!,
    locale: basePath.startsWith('/en/') || basePath === '/en/shop' ? 'en' : 'uk',
  }
}

export const serveShopSitemapBucket = async (event: H3Event, route: ShopSitemapBucketRoute) => {
  const { apiBase, public: { siteUrl, searchIndexingEnabled } } = useRuntimeConfig(event)
  const site = new URL(siteUrl)
  if (getRequestURL(event).host !== site.host) throw createError({ statusCode: 404 })

  if (!/^[1-9]\d*$/.test(route.bucket) || Number(route.bucket) > SHOP_SITEMAP_MAX_BUCKET) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sitemap bucket' })
  }
  const base = route.locale === 'en' ? '/en/shop/' : '/shop/'
  if (searchIndexingEnabled !== true) return sendSitemapXml(event, sitemapUrlSetXml([], siteUrl, base), null)

  try {
    const upstreamBase = apiBase.replace(/\/+$/, '')
    if (route.kind === 'products') {
      const document = await loadProductDocument(upstreamBase, route.bucket, siteUrl, base)
      const modified = shopHttpLastModified(document.lastmod)
      if (modified) setHeader(event, 'Last-Modified', modified)
      return sendSitemapXml(event, document)
    }
    const [snapshot, browsableCategories] = await Promise.all([
      $fetch<ShopSitemapSnapshot>(`${upstreamBase}/public/seo/sitemap/shop/category/${route.bucket}`, {
        ...upstreamOptions,
        query: route.locale === 'en' ? { locale: route.locale } : undefined,
      }),
      loadBrowsableSitemapCategories(upstreamBase),
    ])
    if (!snapshot?.version || !Array.isArray(snapshot.items)) throw new Error('Invalid category sitemap snapshot')
    const lastModified = shopHttpLastModified(snapshot.lastmod)
    if (lastModified) setHeader(event, 'Last-Modified', lastModified)

    const categoryRoutes = route.locale === 'en' ? browsableCategories.en : browsableCategories.uk
    const items = snapshot.items.filter(entry => Object.hasOwn(categoryRoutes, entry.url_path.replace(/\/goods\/$/, '')))
    const xml = sitemapUrlSetXml(items, siteUrl, base)
    return sendSitemapXml(event, xml)
  }
  catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 404) throw error
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
    console.error(`[shop-sitemap] Unable to read ${route.kind} sitemap bucket`, error)
    throw createError({ statusCode: 503, statusMessage: `${route.kind} sitemap temporarily unavailable` })
  }
}
