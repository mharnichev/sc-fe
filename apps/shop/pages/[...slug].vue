<script setup lang="ts">
import legacyPaths from '~/data/legacy-category-paths.json'
import {
  categoryGoodsPath,
  categoryLandingPath,
  categoryPathBySegments,
  categoryPathBySlug,
} from '~/utils/category-routing'

const route = useRoute()
const domain = useCatalogDomain()
const segments = (Array.isArray(route.params.slug) ? route.params.slug : [route.params.slug])
  .map(String).filter(Boolean)
const isGoodsRoute = segments.at(-1) === 'goods'
if (isGoodsRoute) segments.pop()
const isRedirecting = ref(false)

const { data: categoryTree, error: categoryTreeError } = await useAsyncData('shop-category-tree-catalog-routes', domain.getCategoryTree)
if (categoryTreeError.value) throw createError({ statusCode: 503, statusMessage: 'Category data temporarily unavailable', fatal: true })
const currentCategoryPath = categoryPathBySegments(categoryTree.value || [], segments)
const currentCategory = currentCategoryPath.at(-1)

if (currentCategory && currentCategory.status !== 'active') {
  throw createError({ statusCode: 404, statusMessage: 'Category not found' })
}

if (currentCategory) {
  const hasListingState = Object.keys(route.query).some(key =>
    !key.startsWith('utm_') && !['gclid', 'fbclid', 'msclkid', 'srsltid'].includes(key),
  )
  const canonicalPath = currentCategory.children.length
    ? categoryLandingPath(currentCategoryPath)
    : categoryGoodsPath(currentCategoryPath)
  const expectedPath = (isGoodsRoute || hasListingState) && currentCategory.children.length
    ? categoryGoodsPath(currentCategoryPath)
    : canonicalPath

  if (route.path !== expectedPath) {
    isRedirecting.value = true
    await navigateTo(
      { path: expectedPath, query: route.query, hash: route.hash },
      { redirectCode: 301, replace: true },
    )
  }
}
else {
  const requestedPath = segments.join('/')
  const knownPaths: Readonly<Record<string, string>> = legacyPaths
  let legacyCategory = knownPaths[requestedPath]

  const legacyPrefix = ['roboche-mistse', 'roboche-mistse-profesiini-grebeni-ta-shchitki']
  if (legacyPrefix.every((segment, index) => segments[index] === segment)) {
    segments.splice(0, 2, 'profesiini-grebeni-ta-shchitki')
    legacyCategory ||= knownPaths[segments.join('/')]
  }

  const legacyCategoryPath = legacyCategory ? categoryPathBySlug(categoryTree.value || [], legacyCategory) : []
  const legacyCategoryNode = legacyCategoryPath.at(-1)
  if (legacyCategoryNode) {
    const destination = isGoodsRoute || !legacyCategoryNode.children.length
      ? categoryGoodsPath(legacyCategoryPath)
      : categoryLandingPath(legacyCategoryPath)
    isRedirecting.value = true
    await navigateTo(
      { path: destination, query: route.query, hash: route.hash },
      { redirectCode: 301, replace: true },
    )
  }
  else if (legacyCategory) {
    isRedirecting.value = true
    await navigateTo(
      { path: '/catalog', query: { ...route.query, category: legacyCategory }, hash: route.hash },
      { redirectCode: 301, replace: true },
    )
  }
  else {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }
}
</script>

<template>
  <template v-if="!isRedirecting">
    <CatalogCategoryGoodsRoute v-if="isGoodsRoute" :segments="segments" />
    <CatalogCategoryLandingRoute v-else :segments="segments" />
  </template>
</template>
