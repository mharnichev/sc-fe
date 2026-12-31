<script setup lang="ts">
import { shopPath } from '~/utils/shopPaths'
import { setResponseStatus } from 'h3'
import type { ProductDto } from '@shared-types'
import AppSection from '~/components/ui/AppSection.vue'

definePageMeta({
  middleware: (to) => {
    const catalogKeys = ['category', 'type', 'brand', 'q', 'ordering', 'sort', 'priceMin', 'priceMax', 'price_min', 'price_max', 'in_stock', 'is_top', 'has_discount', 'limit', 'offset']
    if (catalogKeys.some(key => to.query[key] != null)) {
      return navigateTo({ path: shopPath('/catalog', to.path.startsWith('/en/') ? 'en' : 'uk'), query: to.query, hash: to.hash }, { redirectCode: 302, replace: true })
    }
  },
})

const domain = useCatalogDomain()
const event = useRequestEvent()
const { terms } = useShopLocale()
const heroHeadingParts = computed(() => terms.value.home.heading.split(terms.value.home.headingHighlight))
const HOME_PAGE_LIMIT = 12
const POPULAR_PRODUCTS_LIMIT = 24

const [
  { data: popularProductsPage, pending: arePopularProductsLoading },
  { data: brands, pending: areBrandsLoading },
  { data: initialProductsPage, pending: isFirstLoading, error: initialProductsError },
] = await waitForShopData([
  useAsyncData(
    'shop-home-popular-products',
    () => domain.getProductsPage({
      limit: POPULAR_PRODUCTS_LIMIT,
      offset: 0,
      is_top: true,
      sort: 'top',
      view: 'card',
    }),
  ),
  useAsyncData(
    'shop-home-brands',
    () => domain.getBrands({ hasActiveProducts: true }),
  ),
  useAsyncData(
    'shop-home-goods',
    () => domain.getProductsPage({
      limit: HOME_PAGE_LIMIT,
      offset: 0,
      in_stock: true,
      view: 'card',
    }),
  ),
])

if (event && initialProductsError.value) setResponseStatus(event, 503)

const products = ref<ProductDto[]>([])
const pagination = reactive({ limit: HOME_PAGE_LIMIT, offset: 0, total: 0 })
const isLoading = ref(false)

const canLoadMore = computed(() => products.value.length < pagination.total || isFirstLoading.value)
const popularProducts = computed(() => (popularProductsPage.value?.items || []).slice(0, POPULAR_PRODUCTS_LIMIT))

watch(
  initialProductsPage,
  page => {
    products.value = page?.items || []
    pagination.offset = products.value.length
    pagination.total = page?.total || 0
  },
  { immediate: true },
)

const fetchGoods = async () => {
  if (isLoading.value || isFirstLoading.value) return
  isLoading.value = true
  try {
    const page = await domain.getProductsPage({
      limit: pagination.limit,
      offset: pagination.offset,
      in_stock: true,
      view: 'card',
    })
    products.value = [...products.value, ...page.items]
    pagination.offset = products.value.length
    pagination.total = page.total
  }
  finally {
    isLoading.value = false
  }
}

const canonical = useSeo(
  () => terms.value.seo.homeTitle,
  () => terms.value.seo.homeDescription,
)
useCatalogItemList(products, canonical)
</script>

<template>
  <div class="space-y-16">
    <section class="shop-home-hero" aria-labelledby="shop-home-title">
      <ShopHomeIntro>
        <h1 id="shop-home-title" class="section-title type-title-strong">{{ heroHeadingParts[0] }}<BaseScribbleOutline>{{ terms.home.headingHighlight }}</BaseScribbleOutline>{{ heroHeadingParts[1] }}</h1>
        <p class="section-subtitle mx-auto max-w-2xl text-white">{{ terms.home.intro }}</p>
      </ShopHomeIntro>
      <BrandSlider :brands="brands || []" :pending="areBrandsLoading" />
    </section>

    <div class="site-container space-y-16 !pb-0">
      <section
        v-if="arePopularProductsLoading || popularProducts.length"
        class="main-page__popular"
      >
        <p class="type-eyebrow type-eyebrow--wide text-xs">
          <BaseScribbleOutline>{{ terms.home.popularEyebrow }}</BaseScribbleOutline>
        </p>
        <div class="main-page__popular-heading">
          <div class="main-page__popular-copy">
            <h2 class="section-title type-title-strong">
              {{ terms.home.popularTitle }}
            </h2>
            <p class="section-subtitle">{{ terms.home.popularDescription }}</p>
          </div>
          <BaseButton class="main-page__popular-action" to="/top" variant="outline-dark">
            {{ terms.home.popularCta }}
          </BaseButton>
        </div>

        <ul
          class="main-page__popular-list"
          :class="{ 'main-page__popular-list--single-row': !arePopularProductsLoading && popularProducts.length <= 4 }"
          :aria-label="terms.home.popularTitle"
        >
          <template v-if="arePopularProductsLoading">
            <li v-for="i in 12" :key="`popular-loading-${i}`" class="main-page__popular-card">
              <ProductCardSkeleton />
            </li>
          </template>
          <template v-else>
            <li
              v-for="(product, index) in popularProducts"
              :key="`popular-${product.id}-${index}`"
              class="main-page__popular-card"
            >
              <CatalogProductTile :product="product" :image-priority="index === 0 ? 'high' : undefined" />
            </li>
          </template>
        </ul>
      </section>

      <AppSection
        :eyebrow="terms.home.catalogEyebrow"
        :title="terms.home.catalogTitle"
        :description="terms.home.catalogDescription"
        scribble-title
      >
        <CatalogProductGrid
          :products="products"
          :pending="isFirstLoading"
          :tail-skeleton-count="isLoading ? 12 : 0"
        />
        <div v-if="canLoadMore" class="mt-6">
          <BaseButton type="button" variant="text" :disabled="isLoading" @click="fetchGoods">
            {{ isLoading ? terms.common.loading : terms.home.showMore }}
            <BaseIcon name="simple-arrow-right" size="xxs" />
          </BaseButton>
        </div>
      </AppSection>

      <RecentlyViewedProducts />
    </div>
  </div>
</template>

<style scoped>
.shop-home-hero {
  --shop-hero-overlap: clamp(2rem, 5vw, 3rem);
  background: #000;
}

.main-page__popular {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.main-page__popular-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 2rem;
}

.main-page__popular-copy {
  min-width: 0;
}

.main-page__popular-copy .section-subtitle {
  max-width: 42rem;
  padding-top: 0.5rem;
  color: #57534e;
}

.main-page__popular-action {
  flex: 0 0 auto;
}

.main-page__popular-list {
  display: grid;
  overflow-x: auto;
  grid-auto-columns: minmax(16rem, 78vw);
  grid-auto-flow: column;
  grid-template-rows: minmax(0, 1fr);
  gap: 0.75rem;
  padding: 0.25rem 0 1rem;
  overscroll-behavior-inline: contain;
  scroll-snap-type: inline mandatory;
  scrollbar-color: #a3a3a3 transparent;
  scrollbar-width: thin;
}

.main-page__popular-card {
  display: flex;
  min-width: 0;
  scroll-snap-align: start;
}

@media (max-width: 767px) {
  .main-page__popular-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 1rem;
  }
}

@media (min-width: 1024px) {
  .main-page__popular-list {
    grid-auto-columns: minmax(16.75rem, calc((100% - 2.25rem) / 4));
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }

  .main-page__popular-list--single-row {
    grid-template-rows: auto;
  }
}
</style>
