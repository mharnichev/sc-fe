import type { CategoryTreeNodeDto } from '@shared-types'
import type { MaybeRefOrGetter } from 'vue'
import { toValue } from 'vue'
import { categoryLandingPath } from '~/utils/category-routing'
import { categorySearchLabel, categorySeoDescription, localizedCategoryName } from '~/utils/category-localization'
import { SHOP_CATALOG_PAGE_SIZE } from '~/utils/shopSeo'
import { shopPath } from '~/utils/shopPaths'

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

  const path = computed(() => toValue(categoryPath))
  const category = computed(() => path.value.at(-1) || null)
  const canonical = computed(() => {
    const currentPath = toValue(canonicalPath)
    if (!currentPath) return null
    const url = new URL(shopPath(currentPath, locale.value), config.public.siteUrl)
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
  const hasEnglishCategoryCopy = computed(() => Boolean(
    path.value.length
    && path.value.every(item => item.name_en?.trim())
    && (!category.value?.description?.trim() || category.value.description_en?.trim()),
  ))
  const isIndexable = computed(() => Boolean(
    toValue(allowIndexing)
    && category.value?.status === 'active'
    && category.value.is_indexable !== false
    && (locale.value !== 'en' || hasEnglishCategoryCopy.value)
    && Object.entries(route.query).every(([key]) => trackingQueryKey(key) || key === 'limit' || key === 'offset')
    && (Object.keys(route.query).every(trackingQueryKey) || validPagination.value),
  ))
  const title = computed(() => locale.value === 'en'
    ? category.value?.name_en?.trim() || terms.value.seo.catalogTitle
    : category.value?.seo_title?.trim() || (category.value ? categorySearchLabel(path.value) : terms.value.seo.catalogTitle))
  const description = computed(() => {
    if (!category.value) return terms.value.seo.catalogDescription
    if (locale.value === 'en') {
      return categorySeoDescription(category.value, 'en')
    }
    const authored = category.value.seo_description?.trim() || categorySeoDescription(category.value, 'uk')
    if (authored) return authored
    const children = category.value.children
      .filter(child => child.status === 'active' && child.is_indexable !== false)
      .slice(0, 5)
      .map(child => categorySearchLabel([child]))
    return children.length
      ? `${categorySearchLabel(path.value)}. Підкатегорії — ${children.join(', ')}.`
      : `${categorySearchLabel(path.value)} в магазині Soul Cuts. Перевірте ціни та наявність товарів.`
  })
  const pageLabel = computed(() => {
    const page = Number(route.query.offset) / SHOP_CATALOG_PAGE_SIZE + 1
    return validPagination.value && page > 1 ? `${terms.value.cabinet.pageLabel} ${page}` : ''
  })
  const canonicalUrlForList = useSeo(
    () => pageLabel.value ? `${title.value} · ${pageLabel.value}` : title.value,
    () => pageLabel.value ? `${pageLabel.value}. ${description.value}` : description.value,
    {},
    () => isIndexable.value || 'noindex, follow',
    () => canonical.value,
    () => category.value?.content_updated_at,
    false,
    () => hasEnglishCategoryCopy.value,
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
            name: localizedCategoryName(item, locale.value),
            item: itemPath
              ? new URL(shopPath(itemPath, locale.value), config.public.siteUrl).href
              : undefined,
          }
        }),
      }).replace(/</g, '\\u003c'),
    }] : [],
  }))
  return canonicalUrlForList
}
