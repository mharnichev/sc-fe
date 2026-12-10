import type { CategoryTreeNodeDto } from '@shared-types'
import type { MaybeRefOrGetter } from 'vue'
import { toValue } from 'vue'
import { categoryLandingPath } from '~/utils/category-routing'
import { SHOP_CATALOG_PAGE_SIZE, shopSeoUrl } from '~/utils/shopSeo'

const trackingQueryKey = (key: string) =>
  key.startsWith('utm_') || ['gclid', 'fbclid', 'msclkid', 'srsltid'].includes(key)

export const useCategorySeo = (
  categoryPath: MaybeRefOrGetter<CategoryTreeNodeDto[]>,
  canonicalPath: MaybeRefOrGetter<string | null>,
  allowIndexing: MaybeRefOrGetter<boolean>,
) => {
  const route = useRoute()
  const config = useRuntimeConfig()
  const { locale, terms } = useShopLocale()
  const { categoryDisplayName, categoryDisplayDescription } = useCategoryDisplay()

  const path = computed(() => toValue(categoryPath))
  const category = computed(() => path.value.at(-1) || null)
  const canonical = computed(() => {
    const currentPath = toValue(canonicalPath)
    if (!currentPath) return null
    const url = shopSeoUrl(config.public.siteUrl, config.app.baseURL, currentPath)
    const offsetValue = route.query.offset
    const offset = typeof offsetValue === 'string' ? Number(offsetValue) : 0
    const listingPage = currentPath.split('/').filter(Boolean).at(-1) === 'goods'
    if (listingPage && Number.isSafeInteger(offset) && offset > 0 && offset % SHOP_CATALOG_PAGE_SIZE === 0) {
      url.searchParams.set('offset', String(offset))
    }
    return url.href
  })
  const validPagination = computed(() => {
    const currentPath = toValue(canonicalPath)
    const isGoodsRoute = currentPath?.split('/').filter(Boolean).at(-1) === 'goods'
    const limitValue = route.query.limit
    const offsetValue = route.query.offset
    const limit = typeof limitValue === 'string' ? Number(limitValue) : SHOP_CATALOG_PAGE_SIZE
    const offset = typeof offsetValue === 'string' ? Number(offsetValue) : 0
    return isGoodsRoute
      && Number.isSafeInteger(limit)
      && limit === SHOP_CATALOG_PAGE_SIZE
      && Number.isSafeInteger(offset)
      && offset >= 0
      && offset % SHOP_CATALOG_PAGE_SIZE === 0
  })
  const isIndexable = computed(() => Boolean(
    toValue(allowIndexing)
    && category.value?.status === 'active'
    && category.value.is_indexable !== false
    && Object.entries(route.query).every(([key]) => trackingQueryKey(key) || key === 'limit' || key === 'offset')
    && (Object.keys(route.query).every(trackingQueryKey) || validPagination.value),
  ))
  const title = computed(() => {
    const savedTitle = locale.value === 'en' ? '' : category.value?.seo_title?.trim()
    return savedTitle || (category.value ? categoryDisplayName(category.value) : terms.value.seo.catalogTitle)
  })
  const description = computed(() => {
    const savedDescription = locale.value === 'en' ? '' : category.value?.seo_description?.trim()
    return savedDescription
      || (category.value ? categoryDisplayDescription(category.value) : '')
      || terms.value.seo.catalogDescription
  })

  useSeo(
    () => title.value,
    () => description.value,
    {},
    () => isIndexable.value,
    () => canonical.value,
    () => category.value?.content_updated_at,
    false,
  )

  useHead(() => ({
    script: path.value.length ? [{
      key: 'category-breadcrumb-structured-data',
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: path.value.map((item, index) => {
          const itemPath = index === path.value.length - 1
            ? toValue(canonicalPath)
            : categoryLandingPath(path.value.slice(0, index + 1))
          return {
            '@type': 'ListItem',
            position: index + 1,
            name: categoryDisplayName(item),
            item: itemPath
              ? shopSeoUrl(config.public.siteUrl, config.app.baseURL, itemPath).href
              : undefined,
          }
        }),
      }).replace(/</g, '\\u003c'),
    }] : [],
  }))
}
