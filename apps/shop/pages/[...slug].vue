<script setup lang="ts">
import { shopRoutePath } from '~/utils/shopPaths'
import { setHeader } from 'h3'
import { isSamePublicSiteRedirectPath } from '@shared-utils'
import legacyPaths from '~/data/legacy-category-paths.json'
import {
  categoryGoodsPath,
  categoryLandingPath,
  categoryPathBySegments,
  categoryPathBySlug,
} from '~/utils/category-routing'
import { isSameShopRoute, shopRedirectRoutePath, shopRedirectSourcePath } from '~/utils/shopRedirect'

definePageMeta({ shopCatalog: true })

const route = useRoute()
const nuxtApp = useNuxtApp()
const { localizedPath } = useShopLocale()
const event = useRequestEvent()
const domain = useCatalogDomain()
const segments = (Array.isArray(route.params.slug) ? route.params.slug : [route.params.slug])
  .map(String).filter(Boolean)
const isGoodsRoute = segments.at(-1) === 'goods'
if (isGoodsRoute) segments.pop()
const isRedirecting = ref(false)

const redirectMissingShopRoute = async () => {
  const requestedRoutePath = route.path
  const sourcePath = shopRedirectSourcePath(shopRoutePath(requestedRoutePath), '/shop/')
  if (!sourcePath) return false

  const resolution = await domain.resolveShopRedirect(sourcePath)
  const internalDestination = resolution
    ? shopRedirectRoutePath(resolution.location, '/shop/')
    : null
  const destination = internalDestination ? localizedPath(internalDestination) : resolution?.location || null
  const isSameDestination = internalDestination
    ? isSameShopRoute(shopRoutePath(requestedRoutePath), internalDestination, '/shop/')
    : Boolean(resolution && isSamePublicSiteRedirectPath(sourcePath, resolution.location))
  if (route.path !== requestedRoutePath || !destination || isSameDestination) return false

  if (import.meta.server && event) setHeader(event, 'Cache-Control', 'no-store')
  isRedirecting.value = true
  await nuxtApp.runWithContext(() => navigateTo(destination, {
    redirectCode: 301,
    replace: true,
    external: !internalDestination,
  }))
  return true
}

const categoryTree = segments.length
  ? await useAsyncData('shop-category-tree-all-goods', domain.getCategoryTree)
  : null
if (categoryTree?.error.value) throw createError({ statusCode: 503, statusMessage: 'Category data temporarily unavailable', fatal: true })
const resolvedCategoryTree = categoryTree?.data.value || []
const currentCategoryPath = categoryPathBySegments(resolvedCategoryTree, segments)
const currentCategory = currentCategoryPath.at(-1)

if (currentCategory && currentCategory.status !== 'active') {
  if (!(await redirectMissingShopRoute())) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }
}
else if (currentCategory) {
  const hasListingState = Object.keys(route.query).some(key =>
    !key.startsWith('utm_') && !['gclid', 'fbclid', 'msclkid', 'srsltid'].includes(key),
  )
  const canonicalPath = currentCategory.children.length
    ? categoryLandingPath(currentCategoryPath)
    : categoryGoodsPath(currentCategoryPath)
  const expectedPath = (isGoodsRoute || hasListingState) && currentCategory.children.length
    ? categoryGoodsPath(currentCategoryPath)
    : canonicalPath

  if (route.path !== localizedPath(expectedPath)) {
    isRedirecting.value = true
    await navigateTo(
      { path: localizedPath(expectedPath), query: route.query, hash: route.hash },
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

  const legacyCategoryPath = legacyCategory ? categoryPathBySlug(resolvedCategoryTree, legacyCategory) : []
  const legacyCategoryNode = legacyCategoryPath.at(-1)
  if (legacyCategoryNode) {
    const destination = isGoodsRoute || !legacyCategoryNode.children.length
      ? categoryGoodsPath(legacyCategoryPath)
      : categoryLandingPath(legacyCategoryPath)
    isRedirecting.value = true
    await navigateTo(
      { path: localizedPath(destination), query: route.query, hash: route.hash },
      { redirectCode: 301, replace: true },
    )
  }
  else if (legacyCategory) {
    if (!(await redirectMissingShopRoute())) {
      isRedirecting.value = true
      await nuxtApp.runWithContext(() => navigateTo(
        { path: localizedPath('/catalog'), query: { ...route.query, category: legacyCategory }, hash: route.hash },
        { redirectCode: 301, replace: true },
      ))
    }
  }
  else if (!(await redirectMissingShopRoute())) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }
}
</script>

<template>
  <CatalogAllGoodsRoute
    v-if="!isRedirecting && currentCategory"
    :key="currentCategory.slug"
    :category-slug="currentCategory.slug"
  />
</template>
