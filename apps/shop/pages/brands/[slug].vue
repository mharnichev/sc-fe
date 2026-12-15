<script setup lang="ts">
import { setResponseStatus } from 'h3'
import { shopSeoDescriptionExcerpt } from '~/utils/seoMetadata'
import { shopPath } from '~/utils/shopPaths'
import { isShopBrandSlug, shopEditorialCopyLength, shopEditorialErrorStatus } from '~/utils/shopEditorial'

const route = useRoute()
const config = useRuntimeConfig()
const event = useRequestEvent()
const { locale } = useShopLocale()
const domain = useCatalogDomain()
const editorial = useShopEditorial()
const slug = String(route.params.slug || '')
if (!isShopBrandSlug(slug)) throw createError({ statusCode: 404, statusMessage: 'Brand page not found' })
const isRedirecting = ref(false)

const [brandState, productState] = await Promise.all([
  useAsyncData(`shop-brand-editorial-${slug}`, () => editorial.getBrandPage(slug), { default: () => null }),
  useAsyncData(`shop-brand-products-${slug}`, () => domain.getProducts({ brand_slug: slug, limit: 24, view: 'card' }), { default: () => [] }),
])
const { data: brand, error: brandError, pending: brandPending } = brandState
const { data: products, error: productError, pending: productPending } = productState

if (brandError.value) {
  if (shopEditorialErrorStatus(brandError.value) === 404) {
    isRedirecting.value = await resolveMissingShopEditorialRedirect(route.path)
    if (!isRedirecting.value) {
      if (import.meta.server && event) setResponseStatus(event, 404)
      throw createError({ statusCode: 404, statusMessage: 'Brand page not found', fatal: true })
    }
  }
  else {
    if (import.meta.server && event) setResponseStatus(event, 503)
    throw createError({ statusCode: 503, statusMessage: 'Brand page temporarily unavailable', fatal: true })
  }
}

if (!isRedirecting.value && productError.value) {
  if (shopEditorialErrorStatus(productError.value) === 404) {
    isRedirecting.value = await resolveMissingShopEditorialRedirect(route.path)
    if (!isRedirecting.value) {
      if (import.meta.server && event) setResponseStatus(event, 404)
      throw createError({ statusCode: 404, statusMessage: 'Brand page not found', fatal: true })
    }
  }
  else {
    if (import.meta.server && event) setResponseStatus(event, 503)
    throw createError({ statusCode: 503, statusMessage: 'Brand products temporarily unavailable', fatal: true })
  }
}

const brandDescription = computed(() => {
  if (locale.value === 'uk') return brand.value?.description_uk?.trim() || brand.value?.description?.trim() || ''
  return brand.value?.description_en?.trim() || brand.value?.description_uk?.trim() || brand.value?.description?.trim() || ''
})
const brandHistory = computed(() => locale.value === 'uk'
  ? brand.value?.history_uk?.trim() || ''
  : brand.value?.history_en?.trim() || brand.value?.history_uk?.trim() || '')
const seoTitle = computed(() => {
  const saved = locale.value === 'uk' ? brand.value?.seo_title_uk : brand.value?.seo_title_en
  return saved?.trim() || brand.value?.name || ''
})
const seoDescription = computed(() => {
  const saved = locale.value === 'uk' ? brand.value?.seo_description_uk : brand.value?.seo_description_en
  if (saved?.trim()) return saved.trim()
  return shopSeoDescriptionExcerpt(locale.value === 'uk'
    ? brand.value?.description_uk?.trim() || brand.value?.description?.trim() || brand.value?.history_uk?.trim() || ''
    : brand.value?.description_en?.trim() || brand.value?.history_en?.trim() || '')
})
const hasEnglishCopy = computed(() => shopEditorialCopyLength([
  brand.value?.description_en,
  brand.value?.history_en,
]) >= 160)
const isIndexable = computed(() => brand.value?.is_effectively_indexable === true
  && (locale.value !== 'en' || hasEnglishCopy.value))
const canonicalUrl = computed(() => brand.value
  ? new URL(shopPath(`/brands/${brand.value.slug}`, locale.value), config.public.siteUrl).href
  : null)

const listingUrl = useSeo(
  () => seoTitle.value,
  () => seoDescription.value,
  {},
  () => isIndexable.value,
  () => canonicalUrl.value,
  () => brand.value?.content_updated_at,
  true,
  () => hasEnglishCopy.value,
)

useCatalogItemList(products, listingUrl)

const copy = computed(() => locale.value === 'uk' ? {
  back: 'Усі бренди',
  products: 'Товари бренду',
  history: 'Історія бренду',
  catalog: 'Переглянути товари бренду',
  empty: 'Товари цього бренду зараз недоступні.',
} : {
  back: 'All brands',
  products: 'Products by this brand',
  history: 'Brand history',
  catalog: 'Browse all products by this brand',
  empty: 'There are no products from this brand right now.',
})
</script>

<template>
  <div v-if="isRedirecting" class="py-16" role="status" aria-label="Перенаправляємо сторінку">
    <BaseSkeleton height="2rem" />
  </div>
  <section v-else-if="brand" class="brand-editorial">
    <nav class="mb-4" aria-label="Навігація">
      <ShopLink to="/brands" class="text-sm font-semibold text-stone-600 underline-offset-4 hover:underline">{{ copy.back }}</ShopLink>
    </nav>

    <header class="brand-editorial__header">
      <h1 class="type-title-strong">{{ brand.name }}</h1>
      <p v-if="brandDescription" class="brand-editorial__intro">{{ brandDescription }}</p>
      <div v-if="brandHistory" class="brand-editorial__history">
        <h2>{{ copy.history }}</h2>
        <p>{{ brandHistory }}</p>
      </div>
    </header>

    <section class="brand-editorial__products" :aria-label="copy.products">
      <h2>{{ copy.products }}</h2>
      <CatalogProductGrid v-if="products?.length" :products="products" :pending="brandPending || productPending" />
      <p v-else-if="!productPending" class="brand-editorial__empty">{{ copy.empty }}</p>
      <ShopLink :to="{ path: '/catalog', query: { brand: brand.slug } }" class="brand-editorial__catalog-link">
        {{ copy.catalog }}
      </ShopLink>
    </section>
  </section>
</template>

<style scoped>
.brand-editorial { padding: 2rem 0 3rem; }
.brand-editorial__header { max-width: 52rem; }
.brand-editorial__header h1 { margin: 0; font-size: clamp(2.5rem, 6vw, 4.5rem); line-height: 1.05; }
.brand-editorial__intro { margin-top: 1.25rem; max-width: 46rem; font-size: 1rem; line-height: 1.8; white-space: pre-line; color: #57534e; }
.brand-editorial__history { margin-top: 1.75rem; max-width: 46rem; }
.brand-editorial__history h2, .brand-editorial__products h2 { font-size: 1.5rem; font-weight: 800; }
.brand-editorial__history p { margin-top: 0.6rem; line-height: 1.8; white-space: pre-line; color: #57534e; }
.brand-editorial__products { margin-top: 3rem; }
.brand-editorial__products > h2 { margin-bottom: 1rem; }
.brand-editorial__empty { padding: 1.5rem 0; color: #78716c; }
.brand-editorial__catalog-link { display: inline-flex; min-height: 2.75rem; align-items: center; margin-top: 1rem; font-weight: 700; text-decoration: underline; text-underline-offset: 0.25rem; }
.brand-editorial a:focus-visible { outline: 2px solid #0a0a0a; outline-offset: 4px; }
</style>
