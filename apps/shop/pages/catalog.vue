<script setup lang="ts">
import { categoryGoodsPath, categoryLandingPath, categoryPathBySlug } from '~/utils/category-routing'

const route = useRoute()
const { localizedPath } = useShopLocale()
const domain = useCatalogDomain()
const selectedCategory = route.query.category
const isRedirecting = ref(false)

if (typeof selectedCategory === 'string' && selectedCategory) {
  const { data: categoryTree, error } = await useAsyncData('shop-category-tree-all-goods', domain.getCategoryTree)
  if (import.meta.server && error.value) throw createError({ statusCode: 503, statusMessage: 'Category data temporarily unavailable' })
  const path = categoryPathBySlug(categoryTree.value || [], selectedCategory)
  const category = path.at(-1)

  if (category) {
    const remainingQuery = { ...route.query }
    delete remainingQuery.category
    const hasCatalogState = Object.keys(remainingQuery).some(key =>
      !key.startsWith('utm_') && !['gclid', 'fbclid', 'msclkid', 'srsltid'].includes(key),
    )
    const destination = hasCatalogState || !category.children.length
      ? categoryGoodsPath(path)
      : categoryLandingPath(path)

    isRedirecting.value = true
    await navigateTo(
      { path: localizedPath(destination), query: remainingQuery, hash: route.hash },
      { redirectCode: 301, replace: true },
    )
  }
}
</script>

<template>
  <CatalogAllGoodsRoute v-if="!isRedirecting" />
</template>
