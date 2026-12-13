<script setup lang="ts">
import { setResponseStatus } from 'h3'
import { shopPath } from '~/utils/shopPaths'
import { shopEditorialCopyLength, shopEditorialDateLabel, shopEditorialErrorStatus } from '~/utils/shopEditorial'

const route = useRoute()
const config = useRuntimeConfig()
const event = useRequestEvent()
const { locale } = useShopLocale()
const domain = useCatalogDomain()
const editorial = useShopEditorial()
const slug = String(route.params.slug || '')
const isRedirecting = ref(false)

const { data: editorialData, error, pending } = await useAsyncData(`shop-editorial-${slug}`, async () => {
  const page = await editorial.getPage(slug)
  try {
    const products = await domain.getProducts({ ...page.filters, limit: 24, view: 'card' })
    return { page, products }
  }
  catch (error) {
    if (page.page_kind === 'facet' && page.filters.attribute_value_ids?.length && shopEditorialErrorStatus(error) === 404) {
      return { page, products: [] }
    }
    throw error
  }
}, { default: () => null })
const page = computed(() => editorialData.value?.page || null)
const products = computed(() => editorialData.value?.products || [])

if (error.value) {
  if (shopEditorialErrorStatus(error.value) === 404) {
    isRedirecting.value = await resolveMissingShopEditorialRedirect(route.path)
    if (!isRedirecting.value) {
      if (import.meta.server && event) setResponseStatus(event, 404)
      throw createError({ statusCode: 404, statusMessage: 'Editorial page not found', fatal: true })
    }
  }
  else {
    if (import.meta.server && event) setResponseStatus(event, 503)
    throw createError({ statusCode: 503, statusMessage: 'Editorial page temporarily unavailable', fatal: true })
  }
}

const title = computed(() => locale.value === 'uk' ? page.value?.title_uk || '' : page.value?.title_en || page.value?.title_uk || '')
const intro = computed(() => locale.value === 'uk' ? page.value?.intro_uk || '' : page.value?.intro_en || page.value?.intro_uk || '')
const content = computed(() => locale.value === 'uk' ? page.value?.content_uk || '' : page.value?.content_en || page.value?.content_uk || '')
const seoTitle = computed(() => {
  if (!page.value) return 'Soul Cuts'
  if (locale.value === 'en') return page.value.seo_title_en?.trim() || page.value.title_en?.trim() || ''
  return page.value.seo_title_uk?.trim() || page.value.title_uk?.trim() || 'Soul Cuts'
})
const seoDescription = computed(() => {
  if (!page.value) return ''
  if (locale.value === 'en') {
    return page.value.seo_description_en?.trim() || page.value.intro_en?.trim() || ''
  }
  return page.value.seo_description_uk?.trim() || page.value.intro_uk?.trim() || ''
})
const hasEnglishTranslation = computed(() => Boolean(
  page.value?.title_en?.trim()
  && page.value.intro_en?.trim()
  && page.value.content_en?.trim()
  && shopEditorialCopyLength([page.value.intro_en, page.value.content_en]) >= 160,
))
const isIndexable = computed(() => Boolean(
  page.value?.is_effectively_indexable
  && (page.value.page_kind !== 'facet' || !page.value.filters.attribute_value_ids?.length || products.value.length > 0)
  && (locale.value === 'en'
    ? hasEnglishTranslation.value
    : shopEditorialCopyLength([page.value.intro_uk, page.value.content_uk]) >= 160),
))
const canonicalUrl = computed(() => page.value
  ? new URL(shopPath(`/editorial/${page.value.slug}`, locale.value), config.public.siteUrl).href
  : null)
const startDate = computed(() => shopEditorialDateLabel(page.value?.starts_on, locale.value))
const endDate = computed(() => shopEditorialDateLabel(page.value?.ends_on, locale.value))

useSeo(
  () => seoTitle.value,
  () => seoDescription.value,
  {},
  () => isIndexable.value,
  () => canonicalUrl.value,
  () => page.value?.content_updated_at,
  true,
  () => hasEnglishTranslation.value,
)

const copy = computed(() => locale.value === 'uk' ? {
  back: 'До каталогу',
  products: 'Товари з добірки',
  catalog: 'Переглянути весь каталог',
  empty: 'Товарів за цими умовами поки немає.',
  from: 'Добірка діє з',
  until: 'до',
  evergreen: 'Термін кампанії завершився, але корисну добірку залишено доступною.',
} : {
  back: 'Back to shop',
  products: 'Products in this selection',
  catalog: 'Browse the full catalogue',
  empty: 'There are no products matching these filters right now.',
  from: 'Available from',
  until: 'through',
  evergreen: 'The campaign has ended, and this useful selection remains available.',
})
</script>

<template>
  <div v-if="isRedirecting" class="py-16" role="status" aria-label="Перенаправляємо сторінку">
    <BaseSkeleton height="2rem" />
  </div>
  <article v-else-if="page" class="shop-editorial-page">
    <nav class="mb-4" :aria-label="locale === 'uk' ? 'Навігація' : 'Breadcrumbs'">
      <ShopLink to="/catalog" class="text-sm font-semibold text-stone-600 underline-offset-4 hover:underline">{{ copy.back }}</ShopLink>
    </nav>

    <header class="shop-editorial-page__header">
      <h1 class="type-title-strong">{{ title }}</h1>
      <p class="shop-editorial-page__intro">{{ intro }}</p>
      <p v-if="page.lifecycle === 'evergreen'" class="shop-editorial-page__schedule">{{ copy.evergreen }}</p>
      <p v-else-if="startDate || endDate" class="shop-editorial-page__schedule">
        {{ startDate ? `${copy.from} ${startDate}` : '' }}{{ startDate && endDate ? ` ${copy.until} ` : '' }}{{ endDate }}
      </p>
    </header>

    <section class="shop-editorial-page__products" :aria-label="copy.products">
      <h2>{{ copy.products }}</h2>
      <CatalogProductGrid v-if="products.length" :products="products" :pending="pending" />
      <p v-else-if="!pending" class="shop-editorial-page__empty">{{ copy.empty }}</p>
      <ShopLink to="/catalog" class="shop-editorial-page__catalog-link">{{ copy.catalog }}</ShopLink>
    </section>

    <section class="shop-editorial-page__content" :aria-label="title">
      <p>{{ content }}</p>
    </section>
  </article>
</template>

<style scoped>
.shop-editorial-page { padding: 2rem 0 3rem; }
.shop-editorial-page__header { max-width: 52rem; }
.shop-editorial-page__header h1 { margin: 0; font-size: clamp(2.5rem, 6vw, 4.5rem); line-height: 1.05; }
.shop-editorial-page__intro { margin-top: 1.25rem; max-width: 46rem; font-size: 1rem; line-height: 1.8; white-space: pre-line; color: #57534e; }
.shop-editorial-page__schedule { margin-top: 0.75rem; color: #78716c; font-size: 0.875rem; line-height: 1.5; }
.shop-editorial-page__products { margin-top: 2.5rem; }
.shop-editorial-page__products h2 { margin-bottom: 1rem; font-size: 1.5rem; font-weight: 800; }
.shop-editorial-page__empty { padding: 1.5rem 0; color: #78716c; }
.shop-editorial-page__catalog-link { display: inline-flex; min-height: 2.75rem; align-items: center; margin-top: 1rem; font-weight: 700; text-decoration: underline; text-underline-offset: 0.25rem; }
.shop-editorial-page__content { margin-top: 2.5rem; max-width: 46rem; line-height: 1.8; white-space: pre-line; color: #57534e; }
.shop-editorial-page a:focus-visible { outline: 2px solid #0a0a0a; outline-offset: 4px; }
</style>
