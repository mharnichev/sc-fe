<script setup lang="ts">
import { setHeader } from 'h3'
import { isSamePublicSiteRedirectPath } from '@shared-utils'
import type { ProductDto, ProductReviewListDto } from '@shared-types'
import { ShopLink } from '#components'
import { localBrandLogoUrl, resolveApiAssetUrl } from '@shared-utils'
import { productCategoryPaths, type CategoryRouteCrumb } from '~/utils/category-routing'
import { getProductDiscount } from '~/utils/product-status'
import { productPageCopy } from '~/utils/product-page-localization'
import { isProductEffectivelyVisible, isProductUnavailable } from '~/utils/product-visibility'
import { catalogCharacteristicKind, localizedMetadataLabel, localizedPackageSize, localizedVolumeLabel } from '~/utils/catalog-metadata-localization'
import { shopBrandPagePath } from '~/utils/shopEditorial'
import { isSameShopRoute, shopRedirectRoutePath, shopRedirectSourcePath } from '~/utils/shopRedirect'
import { shopPath, shopRoutePath } from '~/utils/shopPaths'
import { productGroupName, productSeoTitle, shopSeoDescriptionExcerpt, shopSocialImage, siblingProductSchema } from '~/utils/seoMetadata'
const { runtimeMessage } = useShopRuntimeDisplay()

const { categoryDisplayName } = useCategoryDisplay()

const { productDisplayName, productDisplayType, productDisplayContent } = useProductDisplay()

const route = useRoute()
const nuxtApp = useNuxtApp()
const config = useRuntimeConfig()
const defaultSocialImage = shopSocialImage(config.public.siteUrl)
const event = useRequestEvent()
const requestUrl = useRequestURL()
const domain = useCatalogDomain()
const cart = useCartStore()
const favorites = useFavoritesStore()
const auth = useCustomerAuthStore()
const recentlyViewed = useRecentlyViewedStore()
const { terms, dateLocale, locale } = useShopLocale()
const productText = computed(() => productPageCopy[locale.value === 'en' ? 'en' : 'uk'])
const { formatPrice } = useShopPriceFormatter()

const emptyReviews: ProductReviewListDto = { total: 0, average_rating: null, items: [] }
const productDataKey = computed(() => `product-${String(route.params.slug)}`)
const productReviewsDataKey = computed(() => `product-reviews-${String(route.params.slug)}`)
const [{
  data: product,
  pending: productPending,
  error: productError,
  refresh: refreshProduct,
}] = await waitForShopData([useAsyncData(
  productDataKey,
  () => domain.getProduct(String(route.params.slug)),
)])
const { data: reviewsPage, pending: reviewsPending, error: reviewsError, refresh: refreshReviews } = await useAsyncData<ProductReviewListDto>(
  productReviewsDataKey,
  async () => product.value ? await domain.getProductReviews(product.value.id) : emptyReviews,
  { server: false, lazy: true, watch: [() => product.value?.id] },
)
const moreReviewsPending = ref(false)
const moreReviewsFailed = ref(false)
const loadMoreReviews = async () => {
  if (!product.value || !reviewsPage.value || moreReviewsPending.value) return
  const productId = product.value.id
  const current = reviewsPage.value
  moreReviewsPending.value = true
  moreReviewsFailed.value = false
  try {
    const next = await domain.getProductReviews(productId, current.items.length)
    if (product.value?.id === productId && reviewsPage.value === current) {
      const knownIds = new Set(current.items.map(review => review.id))
      reviewsPage.value = { ...next, items: [...current.items, ...next.items.filter(review => !knownIds.has(review.id))] }
    }
  }
  catch {
    if (product.value?.id === productId) moreReviewsFailed.value = true
  }
  finally {
    moreReviewsPending.value = false
  }
}
watch(() => product.value?.id, () => { moreReviewsFailed.value = false })

const isNotFoundError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { statusCode?: unknown, status?: unknown, data?: { statusCode?: unknown } }
  return [candidate.statusCode, candidate.status, candidate.data?.statusCode].some(value => Number(value) === 404)
}

const visibleProduct = computed(() => product.value && isProductEffectivelyVisible(product.value) ? product.value : null)
const hasEnglishProductCopy = computed(() => {
  const item = visibleProduct.value
  if (!item?.name_en?.trim()) return false
  const hasSourceDescription = Boolean(htmlToText(item.description))
  const hasSourceShortDescription = Boolean(htmlToText(item.short_description))
  return (!hasSourceDescription || Boolean(htmlToText(item.description_en)))
    && (!hasSourceShortDescription || Boolean(htmlToText(item.short_description_en)))
})
const indexableProduct = computed(() => {
  const item = visibleProduct.value
  if (!item || item.is_indexable === false) return null
  return locale.value === 'en' && !hasEnglishProductCopy.value ? null : item
})
const productNotFound = computed(() => isNotFoundError(productError.value)
  || Boolean(product.value && !visibleProduct.value))
const isRedirecting = ref(false)
const pendingProductRedirectLookups = new Set<string>()
const redirectMissingProduct = async () => {
  if (productPending.value || !isNotFoundError(productError.value)) return

  const requestedRoutePath = route.path
  const sourcePath = shopRedirectSourcePath(shopRoutePath(requestedRoutePath), '/shop/')
  if (!sourcePath || pendingProductRedirectLookups.has(requestedRoutePath)) return

  pendingProductRedirectLookups.add(requestedRoutePath)
  try {
    const resolution = await domain.resolveShopRedirect(sourcePath)
    const internalRoutePath = resolution ? shopRedirectRoutePath(resolution.location, '/shop/') : null
    const internalDestination = internalRoutePath ? shopPath(internalRoutePath, locale.value) : null
    const destination = internalDestination || resolution?.location || null
    const isSameDestination = internalDestination
      ? isSameShopRoute(shopRoutePath(requestedRoutePath), shopRoutePath(internalDestination), '/shop/')
      : Boolean(resolution && isSamePublicSiteRedirectPath(sourcePath, resolution.location))
    if (route.path !== requestedRoutePath || productPending.value || !isNotFoundError(productError.value)
      || !destination || isSameDestination) return

    if (import.meta.server && event) setHeader(event, 'Cache-Control', 'no-store')
    isRedirecting.value = true
    await nuxtApp.runWithContext(() => navigateTo(destination, {
      redirectCode: 301,
      replace: true,
      external: !internalDestination,
    }))
  }
  finally {
    pendingProductRedirectLookups.delete(requestedRoutePath)
  }
}

await redirectMissingProduct()
watch([productError, productPending], () => {
  if (import.meta.client) void redirectMissingProduct()
})

if (!isRedirecting.value && import.meta.server && event && !visibleProduct.value) {
  setResponseStatus(event, !productError.value || productNotFound.value ? 404 : 503)
}

const selectedImage = ref('')
const isGalleryModalOpen = ref(false)
const isGalleryImageZoomed = ref(false)
const galleryModalTouchStartX = ref<number | null>(null)
const mobileGallery = ref<HTMLElement | null>(null)
const activeGallerySlideIndex = ref(0)
const activeProductTab = ref('description')
const productDetailsId = useId()
const productDetailsTabs = computed(() => [
  { value: 'description', label: productText.value.description },
  ...(productComposition.value ? [{ value: 'ingredients', label: productText.value.composition }] : []),
  ...(productUsageHtml.value ? [{ value: 'usage', label: productText.value.usage }] : []),
  { value: 'reviews', label: locale.value === 'uk' ? 'Відгуки' : 'Reviews' },
])
watch(() => route.params.slug, () => { activeProductTab.value = 'description' })


const reviewForm = reactive({ text: '', rating: 5 })
const reviewState = reactive({ loading: false, error: '', done: false })
const recordedProductIds = new Set<number>()
const ratingOptions = [5, 4, 3, 2, 1]
/*
 * Temporarily hidden together with the product delivery block in the template.
const fulfillmentOptions = [
  'Відділення Нової пошти',
  'Курʼєр',
  'Оплата при отриманні',
  'Карткою при отриманні',
]
*/

const decodeHtmlEntities = (value: string) => value
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&mdash;/g, '-')
  .replace(/&ndash;/g, '-')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')

const htmlToText = (value: string | null | undefined) =>
  decodeHtmlEntities(String(value ?? '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

const usageLabel = /^(?:спосіб застосування|застосування|спосіб використання|how to use|method of (?:application|use)|application|directions(?: for use)?)(?:\s*[:\-–—]\s*|$)/iu
const compositionLabel = /^(?:склад|ingredients?)\s*:\s*/iu
const usageText = (html: string) => decodeHtmlEntities(html
  .replace(/<!--[^]*?-->/g, '')
  .replace(/<\/?(?:p|div|br|li|ul|ol|h[1-6])\b[^>]*>/gi, ' ')
  .replace(/<[^>]*>/g, '')
  .replace(/&#(?:160|x0*a0);/gi, ' '))
  .replace(/\s+/gu, ' ')
  .trim()

const removeDuplicateProductBlock = (description: string, html: string, label: RegExp) => {
  const content = usageText(html).replace(label, '').trim()
  if (!content) return description

  // Compare whole blocks so paragraphs with additional information stay intact.
  if (usageText(description).replace(label, '').trim() === content) return ''
  const blocks = [...description.matchAll(/<(ol|ul)\b[^>]*>[^]*?<\/\1\s*>|<(p|h[1-6])\b[^>]*>(?:(?!<\/?(?:p|h[1-6]|ol|ul)\b)[^])*<\/\2\s*>/gi)]
  let keptHtml = ''
  let removedThrough = 0
  for (const [index, first] of blocks.entries()) {
    if (first.index < removedThrough) continue
    const startsWithHeading = !usageText(first[0]).replace(label, '').trim()
    const contentStart = startsWithHeading ? first.index + first[0].length : first.index
    let end = first.index
    for (let next = index; next < blocks.length; next++) {
      const block = blocks[next]!
      if (description.slice(end, block.index).trim()) break
      end = block.index + block[0].length
      const candidate = usageText(description.slice(contentStart, end)).replace(label, '').trim()
      if (candidate === content) {
        keptHtml += description.slice(removedThrough, first.index)
        removedThrough = end
        break
      }
      if (!content.startsWith(candidate)) break
    }
  }
  return (keptHtml + description.slice(removedThrough)).trim()
}

const removeCompositionFromDescription = (value: string) => {
  const compositionLabel = /(?:склад|ingredients?)\s*:/i.exec(value)
  if (!compositionLabel) return value.trim()

  const beforeComposition = value.slice(0, compositionLabel.index)
  const paragraphStart = beforeComposition.lastIndexOf('<p')
  const lastParagraphEnd = beforeComposition.lastIndexOf('</p>')

  return (paragraphStart > lastParagraphEnd ? value.slice(0, paragraphStart) : beforeComposition).trim()
}

const galleryImages = computed(() => product.value?.images || [])
const productComposition = computed(() => htmlToText(product.value ? productDisplayContent(product.value, 'ingredients') : ''))
const compositionViewports = ref<HTMLElement[]>([])
const compositionScrollDuration = ref(0)
watchPostEffect((onCleanup) => {
  const viewport = compositionViewports.value[0]
  const text = viewport?.querySelector('p')
  if (!viewport || !text) {
    compositionScrollDuration.value = 0
    return
  }

  const measure = () => {
    const height = text.getBoundingClientRect().height
    compositionScrollDuration.value = height > viewport.clientHeight ? (height + 16) / 22 : 0
  }
  const observer = new ResizeObserver(measure)
  observer.observe(viewport)
  observer.observe(text)
  measure()
  onCleanup(() => observer.disconnect())
})
const productUsageHtml = computed(() => {
  const usage = product.value ? productDisplayContent(product.value, 'usage').trim() : ''
  return usageText(usage) ? usage : ''
})
watch(productDetailsTabs, (tabs) => {
  if (!tabs.some(tab => tab.value === activeProductTab.value)) activeProductTab.value = 'description'
})
const hasComposition = computed(() => Boolean(productComposition.value))
const galleryItems = computed(() => {
  const items: Array<{
    type: 'image'
    image: typeof galleryImages.value[number]
    imageIndex: number
  } | { type: 'composition' }> = []

  galleryImages.value.forEach((image, index) => {
    items.push({ type: 'image', image, imageIndex: index })
    if (hasComposition.value && (index === 1 || (galleryImages.value.length === 1 && index === 0))) {
      items.push({ type: 'composition' })
    }
  })

  return items
})
const selectedModalImage = computed(() => selectedImage.value || galleryImages.value[0]?.image || 'https://placehold.co/1000x1000?text=Product')
const selectedModalImageIndex = computed(() => Math.max(
  galleryImages.value.findIndex(image => image.image === selectedModalImage.value),
  0,
))
const productType = computed(() => product.value ? productDisplayType(product.value) : '')
const breadcrumbs = computed(() => {
  if (!product.value) return []
  return product.value.category_tree.length ? product.value.category_tree : [product.value.category]
})
const { data: categoryPaths } = await useAsyncData(
  () => `product-category-paths-${product.value?.id ?? 'none'}`,
  () => productCategoryPaths(breadcrumbs.value, domain.getCategoryTree),
)
const productBreadcrumbItems = computed<CategoryRouteCrumb[]>(() => {
  if (!product.value) return []

  return [
    { id: 0, name: terms.value.common.catalog, slug: 'catalog', to: '/catalog' },
    ...breadcrumbs.value.map((category, index) => ({
      id: category.id,
      name: categoryDisplayName(category),
      slug: category.slug,
      to: categoryPaths.value?.[index],
    })),
    { id: product.value.id, name: productDisplayName(product.value), slug: product.value.slug },
  ]
})
const averageRating = computed(() => reviewsPage.value?.average_rating || product.value?.average_rating || null)
const reviewsCount = computed(() => reviewsPage.value?.total ?? product.value?.reviews_count ?? 0)
const productDescriptionHtml = computed(() => {
  const description = (product.value ? productDisplayContent(product.value, 'description') : '').trim()
  if (!productUsageHtml.value) {
    return productComposition.value ? removeCompositionFromDescription(description) : description
  }
  // A legacy ingredients block can be followed by instructions that must remain visible.
  const withoutComposition = removeDuplicateProductBlock(description, productComposition.value, compositionLabel)
  return removeDuplicateProductBlock(withoutComposition, productUsageHtml.value, usageLabel)
})
const descriptionElement = ref<HTMLElement | null>(null)
const descriptionExpanded = ref(false)
const descriptionCanCollapse = ref(false)
const descriptionPreviewHeight = ref(0)
const descriptionFullHeight = ref(0)
const descriptionCollapsed = computed(() => descriptionCanCollapse.value && !descriptionExpanded.value)
let descriptionObserver: ResizeObserver | undefined
let descriptionFrame = 0
let descriptionMounted = false

const measureDescription = () => {
  descriptionFrame = 0
  const element = descriptionElement.value
  if (!descriptionMounted || !element) return
  const lines: Array<{ top: number; bottom: number }> = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent?.trim()) continue
    const range = document.createRange()
    range.selectNodeContents(walker.currentNode)
    for (const rect of Array.from(range.getClientRects())) {
      if (!rect.width || !rect.height) continue
      // Inline emphasis can have different font metrics on the same rendered line.
      const line = lines.find(item => Math.min(item.bottom, rect.bottom) - Math.max(item.top, rect.top) > Math.min(item.bottom - item.top, rect.height) / 2)
      if (line) { line.top = Math.min(line.top, rect.top); line.bottom = Math.max(line.bottom, rect.bottom) }
      else lines.push({ top: rect.top, bottom: rect.bottom })
    }
  }
  lines.sort((a, b) => a.top - b.top)
  descriptionPreviewHeight.value = lines[9]
    ? Math.ceil(lines[9].bottom - element.getBoundingClientRect().top)
    : element.scrollHeight
  descriptionFullHeight.value = element.offsetHeight
  descriptionCanCollapse.value = window.innerWidth < 1280 && lines.length > 10
}
const scheduleDescriptionMeasurement = () => {
  if (descriptionMounted && !descriptionFrame) descriptionFrame = requestAnimationFrame(measureDescription)
}
watch(descriptionElement, (element) => {
  descriptionObserver?.disconnect()
  if (!descriptionMounted || !element) return
  descriptionObserver?.observe(element)
  scheduleDescriptionMeasurement()
}, { flush: 'post' })
watch(productDescriptionHtml, () => {
  descriptionExpanded.value = false
  nextTick(scheduleDescriptionMeasurement)
})
onMounted(() => {
  descriptionMounted = true
  descriptionObserver = new ResizeObserver(scheduleDescriptionMeasurement)
  if (descriptionElement.value) descriptionObserver.observe(descriptionElement.value)
  window.addEventListener('resize', scheduleDescriptionMeasurement)
  document.fonts.addEventListener('loadingdone', scheduleDescriptionMeasurement)
  document.fonts.ready.then(scheduleDescriptionMeasurement)
  scheduleDescriptionMeasurement()
})
onBeforeUnmount(() => {
  descriptionMounted = false
  descriptionObserver?.disconnect()
  if (descriptionFrame) cancelAnimationFrame(descriptionFrame)
  window.removeEventListener('resize', scheduleDescriptionMeasurement)
  document.fonts.removeEventListener('loadingdone', scheduleDescriptionMeasurement)
})

const shortProductDescription = computed(() =>
  htmlToText(product.value ? productDisplayContent(product.value, 'short_description') : ''),
)
const plainProductDescription = computed(() =>
  htmlToText(productDescriptionHtml.value) || shortProductDescription.value,
)
const isFavorite = computed(() => product.value ? favorites.has(product.value.id) : false)
const isInCart = computed(() => product.value ? cart.items.some(item => item.product.id === product.value?.id) : false)
const discount = computed(() => product.value ? getProductDiscount(product.value) : null)
const productCode = computed(() => product.value?.sku || String(product.value?.id || ''))
const availableVolumeVariants = computed(() =>
  (product.value?.volume_variants ?? []).filter(variant => variant.is_available),
)
const volumeVariantProducts = computed(() => {
  const availableIds = new Set(availableVolumeVariants.value.map(variant => variant.id))
  return (product.value?.volume_variant_cards ?? []).filter(card => availableIds.has(card.id))
})
const volumeVariantLabels = computed(() => Object.fromEntries(
  availableVolumeVariants.value.map(variant => [variant.id, localizedVolumeLabel(variant, locale.value)]),
))
const revealFocusedVolume = (event: FocusEvent) => {
  const target = event.target
  if (!window.matchMedia('(max-width: 575px)').matches
    || !(target instanceof HTMLElement)
    || !target.matches('.catalog-product-tile__cart--volume:focus-visible')) return

  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}
const shopAsset = useShopAsset()
const brandLogoUrl = computed(() => {
  const brand = product.value?.brand
  if (!brand) return ''

  return resolveApiAssetUrl(brand.logo_url, String(config.public.apiBase), requestUrl.origin)
    || shopAsset(localBrandLogoUrl(brand.slug))
})
const brandPagePath = computed(() => shopBrandPagePath(product.value?.brand))
const volumeLabel = computed(() => localizedMetadataLabel('volume', 'Об’єм', locale.value))
const productVolume = computed(() => {
  const current = product.value
  if (!current) return ''

  const variant = current.volume_variants.find(item => item.id === current.id)
  const variantLabel = variant ? localizedVolumeLabel(variant, locale.value) : ''
  const parameter = Object.entries(current.parameters ?? {}).find(([name]) => catalogCharacteristicKind(name) === 'volume')
  return variantLabel || localizedPackageSize(current.package_size?.trim() || parameter?.[1]?.trim() || '', locale.value)
})

const toggleFavorite = async () => {
  if (!product.value) return
  await favorites.toggle(product.value.id, product.value)
}

const toggleCart = async () => {
  if (!product.value) return
  await cart.toggle(product.value)
}

const recordProductView = (viewedProduct: ProductDto) => {
  recentlyViewed.add(viewedProduct)
  if (recordedProductIds.has(viewedProduct.id)) return
  recordedProductIds.add(viewedProduct.id)

  void domain.recordProductView(viewedProduct.id).catch(error => {
    recordedProductIds.delete(viewedProduct.id)
    console.error('Failed to record product view', error)
  })
}

onMounted(() => {
  if (product.value) recordProductView(product.value)
  window.addEventListener('keydown', onGalleryModalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGalleryModalKeydown)
})

watch(
  () => product.value,
  (viewedProduct, previousProduct) => {
    if (import.meta.client && viewedProduct && viewedProduct.id !== previousProduct?.id) {
      recordProductView(viewedProduct)
    }
  },
)

watch(productError, error => {
  if (import.meta.client && isNotFoundError(error)) {
    recentlyViewed.removeBySlug(String(route.params.slug))
  }
}, { immediate: true })

watch(galleryImages, images => {
  selectedImage.value = images[0]?.image || ''
  activeGallerySlideIndex.value = 0
  if (import.meta.client) {
    void nextTick(() => mobileGallery.value?.scrollTo({ left: 0 }))
  }
}, { immediate: true })

const selectImage = (image: string) => {
  selectedImage.value = image
  isGalleryImageZoomed.value = false
}

const openGalleryImage = (image: string) => {
  selectImage(image)
  isGalleryModalOpen.value = true
}

const closeGalleryModal = () => {
  isGalleryModalOpen.value = false
  isGalleryImageZoomed.value = false
}

const moveGalleryModalImage = (direction: 1 | -1) => {
  const imageCount = galleryImages.value.length
  if (imageCount < 2) return

  const nextIndex = (selectedModalImageIndex.value + direction + imageCount) % imageCount
  selectImage(galleryImages.value[nextIndex].image)
}

const toggleGalleryImageZoom = () => {
  isGalleryImageZoomed.value = !isGalleryImageZoomed.value
}

const onGalleryModalTouchStart = (event: TouchEvent) => {
  galleryModalTouchStartX.value = event.changedTouches[0]?.clientX ?? null
}

const onGalleryModalTouchEnd = (event: TouchEvent) => {
  const touchStartX = galleryModalTouchStartX.value
  const touchEndX = event.changedTouches[0]?.clientX
  galleryModalTouchStartX.value = null
  if (touchStartX === null || touchEndX === undefined || Math.abs(touchEndX - touchStartX) < 48) return

  moveGalleryModalImage(touchEndX < touchStartX ? 1 : -1)
}

const onGalleryModalKeydown = (event: KeyboardEvent) => {
  if (!isGalleryModalOpen.value) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    moveGalleryModalImage(-1)
  }
  else if (event.key === 'ArrowRight') {
    event.preventDefault()
    moveGalleryModalImage(1)
  }
}

const updateActiveGallerySlide = () => {
  const gallery = mobileGallery.value
  if (!gallery || !gallery.clientWidth) return
  activeGallerySlideIndex.value = Math.min(
    Math.max(Math.round(gallery.scrollLeft / gallery.clientWidth), 0),
    galleryItems.value.length - 1,
  )
}

const scrollGalleryTo = (index: number) => {
  const gallery = mobileGallery.value
  if (!gallery) return
  gallery.scrollTo({ left: index * gallery.clientWidth, behavior: 'smooth' })
}

const formatDate = (value: string) => new Intl.DateTimeFormat(dateLocale.value, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
}).format(new Date(value))

const submitReview = async () => {
  if (reviewState.loading || !product.value || !auth.isAuthenticated || !reviewForm.text.trim()) return

  reviewState.loading = true
  reviewState.error = ''
  reviewState.done = false
  try {
    await domain.createProductReview(product.value.id, {
      rating: reviewForm.rating,
      comment: reviewForm.text.trim(),
    })
    reviewForm.text = ''
    reviewForm.rating = 5
    reviewState.done = true
    await Promise.all([refreshReviews(), refreshProduct()])
  }
  catch (error) {
    reviewState.error = terms.value.product.saveReviewError
    console.error(error)
  }
  finally {
    reviewState.loading = false
  }
}

const deleteReview = async (reviewId: number) => {
  if (!product.value) return

  reviewState.loading = true
  reviewState.error = ''
  try {
    await domain.deleteProductReview(product.value.id, reviewId)
    await Promise.all([refreshReviews(), refreshProduct()])
  }
  catch (error) {
    reviewState.error = terms.value.product.deleteReviewError
    console.error(error)
  }
  finally {
    reviewState.loading = false
  }
}

const seoName = computed(() => visibleProduct.value ? productDisplayName(visibleProduct.value) : '')
const seoImages = computed(() => (visibleProduct.value?.images ?? []).flatMap(({ image }) => {
  try {
    const url = new URL(image, config.public.siteUrl)
    return ['https:', 'http:'].includes(url.protocol) ? [url.href] : []
  }
  catch {
    return []
  }
}))
const seoDescription = computed(() => {
  const item = visibleProduct.value
  if (!item) return terms.value.seo.productFallbackDescription
  const authored = locale.value === 'uk' && htmlToText(item.seo_description)
  return authored || shopSeoDescriptionExcerpt(shortProductDescription.value || plainProductDescription.value)
    || (seoName.value ? terms.value.seo.productDescription(seoName.value) : terms.value.seo.productFallbackDescription)
})

useSeo(
  () => (locale.value === 'en' ? '' : htmlToText(visibleProduct.value?.seo_title)) || productSeoTitle(seoName.value) || terms.value.seo.productFallbackTitle,
  () => seoDescription.value,
  {
    ogImage: () => seoImages.value[0] || defaultSocialImage,
    twitterImage: () => seoImages.value[0] || defaultSocialImage,
    twitterCard: 'summary_large_image',
  },
  () => Boolean(indexableProduct.value),
  undefined,
  () => indexableProduct.value?.content_updated_at,
  true,
  () => hasEnglishProductCopy.value,
)

const offerAvailability = computed(() => visibleProduct.value?.offer_availability
  || (visibleProduct.value && isProductUnavailable(visibleProduct.value) ? 'OutOfStock' : 'InStock'))
useHead(() => {
  const item = indexableProduct.value
  if (!item) return {}
  const absoluteUrl = (path: string) => new URL(shopPath(path, locale.value), config.public.siteUrl).href
  const url = absoluteUrl('/products/' + encodeURIComponent(item.slug))
  const rating = Number(averageRating.value)
  const breadcrumbList = productBreadcrumbItems.value
    .filter((crumb, index, list) => crumb.to || index === list.length - 1)
    .map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.to ? absoluteUrl(crumb.to) : url,
    }))
  const currentVariant = item.volume_variants.find(variant => variant.id === item.id)
  const actualPrice = Number(item.price)
  const offer = item.price.trim() && Number.isFinite(actualPrice) && actualPrice > 0 ? {
    '@type': 'Offer',
    url,
    priceCurrency: 'UAH',
    price: actualPrice,
    availability: `https://schema.org/${offerAvailability.value}`,
  } : undefined
  const aggregateRating = rating > 0 && rating <= 5 && reviewsCount.value > 0 ? {
    '@type': 'AggregateRating',
    ratingValue: rating,
    reviewCount: reviewsCount.value,
  } : undefined
  const productEligible = Boolean(offer || aggregateRating)
  const productSchema = {
    '@type': 'Product',
    '@id': url + '#product',
    url,
    name: seoName.value,
    description: plainProductDescription.value || undefined,
    sku: item.sku || undefined,
    gtin: item.gtin || undefined,
    size: currentVariant ? `${currentVariant.volume_ml} ml` : undefined,
    image: seoImages.value.length ? seoImages.value : undefined,
    brand: item.brand.id && item.brand.name ? { '@type': 'Brand', name: item.brand.name } : undefined,
    aggregateRating,
    offers: offer,
  }
  const variants = [...item.volume_variants]
    .sort((a, b) => a.volume_ml - b.volume_ml || a.id - b.id)
    .map(variant => {
      if (variant.id === item.id) return productSchema
      const card = item.volume_variant_cards.find(card => card.id === variant.id)
      if (!card || card.is_indexable === false) return null
      return siblingProductSchema(variant, card.sku, locale.value, absoluteUrl('/products/' + encodeURIComponent(variant.slug)))
    })
    .filter(variant => variant !== null)
  const variantGroup = productEligible && currentVariant && item.merchant_group_id && variants.length > 1 ? {
    '@type': 'ProductGroup',
    productGroupID: item.merchant_group_id,
    name: productGroupName(variants[0]?.name || seoName.value),
    variesBy: ['https://schema.org/size'],
    brand: item.brand.id && item.brand.name ? { '@type': 'Brand', name: item.brand.name } : undefined,
    hasVariant: variants,
  } : null
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      ...(productEligible ? [variantGroup || productSchema] : []),
      { '@type': 'BreadcrumbList', itemListElement: breadcrumbList },
    ],
  }
  return {
    script: [{
      key: 'product-structured-data',
      type: 'application/ld+json',
      innerHTML: JSON.stringify(data).replace(/</g, '\\u003c'),
    }],
  }
})
</script>

<template>
  <section v-if="!isRedirecting && product && visibleProduct" class="product-page">
    <div class="product-page__container">
      <CatalogBreadcrumbs :items="productBreadcrumbItems" :pending="productPending" />

      <div class="product-page__body">
        <div class="product-page__preview">
          <div class="product-page__preview-wrapper">
            <section class="product-gallery">
              <div
                ref="mobileGallery"
                class="product-gallery__track"
                :class="{ 'product-gallery__track--single-image': galleryImages.length === 1 }"
                :aria-label="productText.gallery"
                @scroll.passive="updateActiveGallerySlide"
              >
                <template v-for="(item, index) in galleryItems" :key="item.type === 'image' ? item.image.image : 'composition'">
                  <BaseButton
                    v-if="item.type === 'image'"
                    class="product-gallery__image-button"
                    type="button"
                    variant="borderless"
                    :aria-label="productText.openImage(item.imageIndex + 1, productDisplayName(product))"
                    @click="openGalleryImage(item.image.image)"
                  >
                    <img
                      :src="item.image.image"
                      :srcset="item.image.srcset"
                      :sizes="item.image.srcset ? (item.imageIndex === 0 ? '(min-width: 1024px) 50vw, 100vw' : '(min-width: 1024px) 25vw, 100vw') : undefined"
                      :alt="item.image.alt || productDisplayName(product)"
                      class="product-gallery__image"
                      :fetchpriority="item.imageIndex === 0 ? 'high' : undefined"
                      draggable="false"
                    >
                  </BaseButton>
                  <article
                    v-else
                    class="product-gallery__composition-card"
                    :aria-label="productText.compositionTitle"
                  >
                    <BaseBadge class="product-gallery__composition-label" tone="neutral">{{ productText.composition }}</BaseBadge>
                    <div
                      ref="compositionViewports"
                      class="product-gallery__composition-content"
                      :class="{ 'product-gallery__composition-content--scrolling': compositionScrollDuration }"
                      :tabindex="compositionScrollDuration ? 0 : undefined"
                    >
                      <div
                        class="product-gallery__composition-track"
                        :style="{ animationDuration: `${compositionScrollDuration}s` }"
                      >
                        <p>{{ productComposition }}</p>
                        <p v-if="compositionScrollDuration" class="product-gallery__composition-repeat" aria-hidden="true">{{ productComposition }}</p>
                      </div>
                    </div>
                  </article>
                </template>
              </div>

              <div v-if="galleryItems.length > 1" class="product-gallery__indicator" :aria-label="productText.galleryNavigation">
                <BaseButton
                  v-for="(_, index) in galleryItems"
                  :key="index"
                  class="product-gallery__indicator-button"
                  type="button"
                  variant="borderless"
                  shape="circle"
                  :class="{ 'product-gallery__indicator-button--active': activeGallerySlideIndex === index }"
                  :aria-label="productText.goToSlide(index + 1, galleryItems.length)"
                  :aria-current="activeGallerySlideIndex === index ? 'true' : undefined"
                  @click="scrollGalleryTo(index)"
                />
              </div>
            </section>
          </div>
        </div>

        <div class="product-page__info">
          <section class="product-buy">

            <div>
              <div class="product-buy__header">
                <component
                  :is="brandPagePath ? ShopLink : 'span'"
                  v-if="product.brand.id && product.brand.name"
                  class="product-buy__brand"
                  :to="brandPagePath"
                >
                  <img v-if="brandLogoUrl" :src="brandLogoUrl" alt="" width="40" height="24">
                  <BaseHoverUnderlineText>{{ product.brand.name }}</BaseHoverUnderlineText>
                </component>
                <div class="product-buy__header-actions">
                  <ProductStatusBadges class="product-buy__header-badges" :product="product" />
                  <BaseButton
                    class="product-buy__favorite"
                    :class="{ 'product-buy__favorite--active': isFavorite }"
                    type="button"
                    variant="text"
                    size="sm"
                    shape="circle"
                    :aria-label="isFavorite ? terms.product.removeFavorite : terms.product.saveFavorite"
                    @click="toggleFavorite"
                  >
                    <BaseIcon name="heart" size="xxs" effect="heart" />
                  </BaseButton>
                </div>
              </div>
              <div class="product-buy__title-row">
                <h1 class="product-buy__name">{{ productDisplayName(product) }}</h1>
              </div>
              <div class="product-buy__meta-row">
                <p v-if="productType" class="product-buy__type">{{ productType }}</p>
                <span v-if="productType" aria-hidden="true">/</span>
                <span class="product-buy__code">{{ terms.catalog.productCode }}: {{ productCode }}</span>
              </div>
            </div>

            <div v-if="averageRating || reviewsCount > 0" class="product-buy__badges">
              <BaseBadge v-if="averageRating" tone="dark">{{ averageRating }}/5</BaseBadge>
              <BaseBadge v-if="reviewsCount > 0" class="product-buy__badge--borderless" tone="neutral">
                {{ reviewsCount }} {{ terms.product.reviews }}
              </BaseBadge>
            </div>


            <section v-if="volumeVariantProducts.length > 1" class="product-buy__variants" :aria-label="productText.chooseVolume">
              <h2 class="product-buy__variants-label">{{ volumeLabel }}</h2>
              <CatalogProductGrid class="product-buy__variants-grid" :products="volumeVariantProducts" :volume-labels="volumeVariantLabels" @focusin="revealFocusedVolume" />
            </section>

            <div class="product-buy__cost">
              <div class="product-buy__price-with-badge">
                <ProductStatusBadges v-if="discount && discount.percent >= 5" class="product-buy__cost-badges" :product="product" />
                <div class="product-buy__price-wrapper" :class="{ 'product-buy__price-wrapper--discount': discount }">
                  <p v-if="discount" class="product-buy__old-price">
                    {{ formatPrice(discount.compareAtPrice) }}
                  </p>
                  <p class="product-buy__price" :class="{ 'product-buy__price--discount': discount }">
                    <span>{{ formatPrice(product.price) }}</span>
                    <span v-if="productVolume" class="product-buy__volume">({{ productVolume }})</span>
                  </p>
                <p v-if="offerAvailability !== 'InStock'" class="product-buy__type">
                  {{ offerAvailability === 'BackOrder' ? productText.backOrder : productText.outOfStock }}
                </p>
                </div>
              </div>
              <BaseButton
                class="product-buy__button"
                type="button"
                :label="isInCart ? terms.product.removeFromCart : terms.product.addToCart"
                :variant="isInCart ? 'outline-dark' : 'dark'"
                :disabled="cart.syncing || (isProductUnavailable(product) && !isInCart)"
                block
                @click="toggleCart"
              >
                <template #leading>
                  <BaseIcon :name="isInCart ? 'check' : 'shopping-cart'" size="xxs" />
                </template>
              </BaseButton>
            </div>
            <p v-if="cart.error" class="product-page__error">{{ runtimeMessage(cart.error) }}</p>
            <p v-if="favorites.error" class="product-page__error">{{ runtimeMessage(favorites.error) }}</p>
          </section>

          <!-- Temporarily hidden product delivery block.
          <section class="product-delivery">
            <div class="product-delivery__location">
              <span>Відправка з:</span>
              <strong>м. Київ</strong>
            </div>
            <ul class="product-delivery__list">
              <li v-for="item in fulfillmentOptions" :key="item" class="product-delivery__item">
                {{ item }}
              </li>
            </ul>
          </section>
          -->

          <section class="product-details">
            <BaseTabs
              :id="productDetailsId"
              v-model="activeProductTab"
              :tabs="productDetailsTabs"
              :label="locale === 'uk' ? 'Інформація про товар' : 'Product information'"
            />
            <div class="product-details__panels">
            <div
              :id="`${productDetailsId}-panel-description`"
              class="product-details__panel"
              :class="{ 'product-details__panel--active': activeProductTab === 'description' }"
              :aria-hidden="activeProductTab !== 'description'"
              :inert="activeProductTab !== 'description'"
              role="tabpanel"
              :aria-labelledby="`${productDetailsId}-tab-description`"
              tabindex="0"
            >
              <div v-if="productDescriptionHtml" class="product-description">
                <BaseButton
                  v-if="descriptionCanCollapse"
                  class="product-description__chevron"
                  variant="text"
                  size="xs"
                  :aria-label="descriptionExpanded ? terms.catalog.collapse : terms.home.showMore"
                  :aria-expanded="descriptionExpanded"
                  :aria-controls="`${productDetailsId}-description-content`"
                  @click="descriptionExpanded = !descriptionExpanded"
                >
                  <BaseIcon name="chevron-down" size="xxs" />
                </BaseButton>
                <div
                  :id="`${productDetailsId}-description-content`"
                  class="product-description__preview"
                  :style="{ maxHeight: descriptionCanCollapse ? `${descriptionCollapsed ? descriptionPreviewHeight : descriptionFullHeight}px` : undefined }"
                  :inert="descriptionCollapsed"
                >
                  <div ref="descriptionElement" class="product-description__html" v-html="productDescriptionHtml" />
                </div>
                <BaseButton
                  v-if="descriptionCanCollapse"
                  class="product-description__toggle"
                  variant="text"
                  size="sm"
                  :aria-expanded="descriptionExpanded"
                  :aria-controls="`${productDetailsId}-description-content`"
                  @click="descriptionExpanded = !descriptionExpanded"
                >
                  {{ descriptionExpanded ? terms.catalog.collapse : terms.home.showMore }}
                </BaseButton>
              </div>
              <p v-else-if="shortProductDescription" class="product-description__html">{{ shortProductDescription }}</p>
              <p v-else class="product-reviews__muted">
                {{ locale === 'uk' ? 'Опис поки не додано.' : 'No description available yet.' }}
              </p>
            </div>
            <div
              v-if="productUsageHtml"
              :id="`${productDetailsId}-panel-usage`"
              class="product-details__panel product-description__html"
              :class="{ 'product-details__panel--active': activeProductTab === 'usage' }"
              :aria-hidden="activeProductTab !== 'usage'"
              :inert="activeProductTab !== 'usage'"
              role="tabpanel"
              :aria-labelledby="`${productDetailsId}-tab-usage`"
              tabindex="0"
              v-html="productUsageHtml"
            />
            <div
              v-if="productComposition"
              :id="`${productDetailsId}-panel-ingredients`"
              class="product-details__panel product-details__ingredients"
              :class="{ 'product-details__panel--active': activeProductTab === 'ingredients' }"
              :aria-hidden="activeProductTab !== 'ingredients'"
              :inert="activeProductTab !== 'ingredients'"
              role="tabpanel"
              :aria-labelledby="`${productDetailsId}-tab-ingredients`"
              tabindex="0"
              style="white-space: pre-line"
            >
              {{ productComposition || (locale === 'uk' ? 'Склад поки не додано.' : 'No ingredients available yet.') }}
            </div>
            <div
              :id="`${productDetailsId}-panel-reviews`"
              class="product-details__panel"
              :class="{ 'product-details__panel--active': activeProductTab === 'reviews' }"
              :aria-hidden="activeProductTab !== 'reviews'"
              :inert="activeProductTab !== 'reviews'"
              role="tabpanel"
              :aria-labelledby="`${productDetailsId}-tab-reviews`"
              tabindex="0"
            >
      <section class="product-reviews">
        <div class="product-reviews__list">
          <div class="product-reviews__header">
            <h2>{{ terms.product.reviewsTitle }}</h2>
            <span>{{ reviewsCount }} {{ terms.product.total }}</span>
          </div>

          <div v-if="reviewsPending || !reviewsPage" class="product-reviews__muted">
            {{ reviewsError ? (locale === 'uk' ? 'Не вдалося завантажити відгуки.' : 'Reviews could not be loaded.') : terms.product.loadingReviews }}
          </div>
          <article v-for="review in reviewsPage?.items || []" :key="review.id" class="product-review">
            <div class="product-review__header">
              <div>
                <p>{{ review.customer_name || terms.product.customer }}</p>
                <span>{{ formatDate(review.created_at) }}</span>
              </div>
              <BaseBadge tone="dark">{{ review.rating }}/5</BaseBadge>
            </div>
            <p class="product-review__comment">{{ review.comment }}</p>
            <BaseButton
              v-if="review.customer_id === auth.customer?.id"
              class="product-review__delete"
              type="button"
              variant="outline-dark"
              size="xs"
              :disabled="reviewState.loading"
              @click="deleteReview(review.id)"
            >
              {{ terms.product.delete }}
            </BaseButton>
          </article>
          <BaseButton
            v-if="reviewsPage && reviewsPage.items.length < reviewsPage.total"
            type="button"
            variant="outline-dark"
            size="sm"
            :disabled="moreReviewsPending"
            @click="loadMoreReviews"
          >
            {{ productText.moreReviews }}
          </BaseButton>
          <p v-if="moreReviewsFailed" class="product-page__error" role="status">
            {{ locale === 'uk' ? 'Не вдалося завантажити відгуки.' : 'Reviews could not be loaded.' }}
          </p>
          <div v-if="reviewsPage && !reviewsPending && !reviewsError && !reviewsPage.items.length" class="product-reviews__empty">
            <img src="/images/mascots/reviews-empty.webp" alt="" width="88" height="88" loading="lazy" decoding="async">
            <p class="product-reviews__muted">{{ terms.product.noReviews }}</p>
          </div>
        </div>

        <form v-if="auth.isAuthenticated" class="product-reviews__form" @submit.prevent="submitReview">
          <h2>{{ terms.product.leaveReview }}</h2>
          <div class="product-reviews__rating">
            <p>{{ terms.product.rating }}</p>
            <div>
              <BaseRadio
                v-for="rating in ratingOptions"
                :key="rating"
                :model-value="reviewForm.rating"
                :value="rating"
                name="review-rating"
                :label="`${rating}`"
                :disabled="!auth.isAuthenticated"
                @update:model-value="reviewForm.rating = Number($event)"
              />
            </div>
          </div>
          <BaseTextarea
            v-model="reviewForm.text" rule="review"
            :label="terms.product.review"
            :rows="3"
            :disabled="!auth.isAuthenticated"
            :placeholder="terms.product.reviewPlaceholder"
          />
          <div v-if="auth.isAuthenticated" class="product-reviews__actions">
            <BaseButton type="submit" :disabled="reviewState.loading || !reviewForm.text.trim()">
              {{ reviewState.loading ? terms.product.saving : terms.product.submit }}
            </BaseButton>
            <p v-if="reviewState.done" class="product-reviews__success">{{ terms.product.reviewSaved }}</p>
          </div>
          <p v-if="reviewState.error" class="product-page__error">{{ runtimeMessage(reviewState.error) }}</p>
        </form>
        <div v-else class="product-reviews__guest">
          <h2>{{ terms.product.leaveReview }}</h2>
          <p class="product-reviews__muted">{{ productText.guestReviewInvitation }}</p>
          <CustomerAuthDialog />
        </div>
      </section>

            </div>
            </div>
          </section>
        </div>
      </div>


      <SimilarProducts v-if="product.slug === route.params.slug" :key="product.slug" :slug="product.slug" />
      <RecentlyViewedProducts :exclude-product-id="product.id" />
    </div>

    <RegisteredModal name="gallery"
      v-model="isGalleryModalOpen"
      type="fullscreen"
      root-class="product-gallery-modal"
      content-type="primary"
      @close="closeGalleryModal"
    >
      <template #header-title>
        {{ selectedModalImageIndex + 1 }} / {{ galleryImages.length }}
      </template>

      <div
        class="product-gallery-modal__body"
        @touchstart.passive="onGalleryModalTouchStart"
        @touchend.passive="onGalleryModalTouchEnd"
      >
        <BaseButton
          v-if="galleryImages.length > 1"
          class="product-gallery-modal__control product-gallery-modal__previous"
          type="button"
          variant="outline-dark"
          shape="circle"
          :aria-label="productText.previousImage"
          @click="moveGalleryModalImage(-1)"
        >
          <BaseIcon name="chevron-left" size="xxs" />
        </BaseButton>

        <button
          class="product-gallery-modal__stage"
          type="button"
          :aria-label="isGalleryImageZoomed ? productText.zoomOut : productText.zoomIn"
          @click="toggleGalleryImageZoom"
        >
          <Transition name="product-gallery-modal-image" mode="out-in">
            <img
              :key="selectedModalImage"
              :src="selectedModalImage"
              :alt="galleryImages[selectedModalImageIndex]?.alt || productDisplayName(product)"
              class="product-gallery-modal__image"
              :class="{ 'product-gallery-modal__image--zoomed': isGalleryImageZoomed }"
            >
          </Transition>
        </button>

        <div
          v-if="galleryImages.length > 1"
          class="product-gallery-modal__thumbnails"
          :aria-label="productText.otherImages"
        >
          <BaseButton
            v-for="(image, index) in galleryImages"
            :key="image.image"
            class="product-gallery-modal__thumbnail"
            :class="{ 'product-gallery-modal__thumbnail--active': image.image === selectedModalImage }"
            type="button"
            variant="borderless"
            :aria-label="productText.showImage(index + 1)"
            :aria-current="image.image === selectedModalImage ? 'true' : undefined"
            @click="selectImage(image.image)"
          >
            <img
              :src="image.image"
              :srcset="image.srcset"
              :sizes="image.srcset ? '64px' : undefined"
              :alt="image.alt || productDisplayName(product)"
              loading="lazy"
            >
          </BaseButton>
        </div>

        <BaseButton
          v-if="galleryImages.length > 1"
          class="product-gallery-modal__control product-gallery-modal__next"
          type="button"
          variant="outline-dark"
          shape="circle"
          :aria-label="productText.nextImage"
          @click="moveGalleryModalImage(1)"
        >
          <BaseIcon name="chevron-right" size="xxs" />
        </BaseButton>
      </div>
    </RegisteredModal>
  </section>

  <section
    v-else-if="!isRedirecting && !productError"
    class="product-page product-page--loading"
    :aria-label="productText.loadingProduct"
    aria-busy="true"
  >
    <div class="product-page__container">
      <BaseSkeleton class="product-page-skeleton__breadcrumb" width="18rem" height="0.875rem" radius="9999px" />

      <div class="product-page__body">
        <div class="product-page__preview">
          <section class="product-gallery">
            <BaseSkeleton class="product-page-skeleton__gallery" height="25rem" radius="0.375rem" />
            <div class="product-page-skeleton__thumbs">
              <BaseSkeleton
                v-for="index in 4"
                :key="index"
                width="3.75rem"
                height="3.75rem"
                radius="0.375rem"
              />
            </div>
          </section>
        </div>

        <div class="product-page__info">
          <section class="product-buy product-page-skeleton__stack">
            <BaseSkeleton width="78%" height="1.35rem" radius="9999px" />
            <BaseSkeleton width="9rem" height="0.75rem" radius="9999px" />
            <BaseSkeleton width="6rem" height="0.75rem" radius="9999px" />
            <div class="product-page-skeleton__badges">
              <BaseSkeleton
                v-for="index in 3"
                :key="index"
                width="5.5rem"
                height="1.5rem"
                radius="9999px"
              />
            </div>
            <div class="product-buy__cost product-page-skeleton__cost">
              <BaseSkeleton width="8rem" height="1.5rem" radius="0.375rem" />
              <BaseSkeleton width="13rem" height="2.5rem" radius="0.375rem" />
            </div>
          </section>

          <section class="product-delivery product-page-skeleton__stack">
            <BaseSkeleton width="10rem" height="0.875rem" radius="9999px" />
            <BaseSkeleton
              v-for="index in 3"
              :key="index"
              width="100%"
              height="1.25rem"
              radius="9999px"
            />
          </section>

          <section class="product-description product-page-skeleton__stack">
            <BaseSkeleton width="8rem" height="1rem" radius="9999px" />
            <BaseSkeleton width="100%" height="0.875rem" radius="9999px" />
            <BaseSkeleton width="94%" height="0.875rem" radius="9999px" />
            <BaseSkeleton width="68%" height="0.875rem" radius="9999px" />
          </section>
        </div>
      </div>

      <section class="product-reviews">
        <div
          v-for="index in 2"
          :key="index"
          class="product-reviews__list product-page-skeleton__stack"
        >
          <BaseSkeleton width="10rem" height="1.25rem" radius="9999px" />
          <BaseSkeleton width="100%" height="0.875rem" radius="9999px" />
          <BaseSkeleton width="82%" height="0.875rem" radius="9999px" />
        </div>
      </section>
    </div>
  </section>

  <section v-else-if="!isRedirecting" class="product-page product-page--error">
    <FeedbackState
      kind="error"
      :title="productNotFound ? productText.notFoundTitle : productText.loadErrorTitle"
      :description="productNotFound ? productText.notFoundDescription : productText.loadErrorDescription"
      :seed="String(route.params.slug)"
    >
      <BaseButton v-if="!productNotFound" type="button" @click="refreshProduct">
        {{ productText.retry }}
      </BaseButton>
      <BaseButton to="/catalog" variant="outline-dark">
        {{ productText.backToCatalog }}
      </BaseButton>
    </FeedbackState>
  </section>
</template>

<style scoped>
.product-details {
  display: grid;
  min-width: 0;
  gap: 1rem;
}
@media (max-width: 520px) {
  .product-details :deep(.base-tabs [role="tab"]) {
    padding-inline: 0.125rem;
    font-size: clamp(0.75rem, 3.6vw, 0.875rem);
    white-space: nowrap;
  }
}
.product-details__panels {
  position: relative;
  height: 22rem;
  min-width: 0;
}
.product-details__panel {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overscroll-behavior-y: auto;
  scrollbar-gutter: stable;
  padding: 0.5rem 0.25rem;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.6;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 300ms ease, visibility 0s linear 300ms;
}
.product-details__panel--active {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition-delay: 0s;
}
@media (prefers-reduced-motion: reduce) {
  .product-details__panel {
    transition: none;
  }
}
.product-details .product-reviews {
  grid-template-columns: minmax(0, 1fr);
  margin-top: 0;
}

.product-page {
  padding: 0 0 3rem;
}

.product-page__container {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.product-page__container :deep(.similar-products + .recently-viewed-products) {
  margin-top: 2.25rem;
}

.product-page__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.product-page__preview {
  position: relative;
  width: 100%;
  min-width: 0;
}

.product-page__preview-wrapper {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  overflow-x: hidden;
}

.product-page__info {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
}

.product-page--loading {
  min-height: 70vh;
}

.product-page-skeleton__breadcrumb {
  margin: 0.75rem;
}

.product-page-skeleton__gallery {
  min-height: 15rem;
}

.product-page-skeleton__thumbs,
.product-page-skeleton__badges {
  display: flex;
  gap: 0.5rem;
}

.product-page-skeleton__thumbs {
  margin-top: 0.75rem;
  overflow: hidden;
}

.product-page-skeleton__stack {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.product-page-skeleton__cost {
  margin-top: 0.25rem;
}

.product-page--error {
  display: grid;
  min-height: 70vh;
  place-items: center;
  background: #ffffff;
}

.product-gallery,
.product-buy,
.product-delivery,
.product-description,
.product-reviews__list,
.product-reviews__form {
  width: 100%;
  background: #ffffff;
  padding: 0.75rem;
}

.product-gallery {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.product-gallery__track {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  display: grid;
  grid-auto-columns: 100%;
  grid-auto-flow: column;
  align-items: stretch;
  justify-items: stretch;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.product-gallery__track::-webkit-scrollbar {
  display: none;
}

.product-gallery__image-button,
.product-gallery__composition-card {
  width: 100%;
  height: auto;
  max-height: 60vh;
  min-height: 0;
  aspect-ratio: 1;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

.product-gallery__image-button {
  border-radius: 0;
  --sc-button-fill: transparent;
  --sc-button-hover-text: #0a0a0a;

  display: grid;
  width: 100%;
  min-width: 0;
  max-height: 60vh;
  max-height: 60dvh;
  overflow: hidden;
  justify-self: center;
  align-self: center;
  margin: auto;
  padding: 0;
  cursor: zoom-in;
}

.product-gallery__image-button :deep(.sc-button__text) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  max-height: inherit;
  overflow: hidden;
}

.product-gallery__track--single-image .product-gallery__image-button {
  width: 100%;
  max-height: 60vh;
  max-height: 60dvh;
}

.product-gallery__image {
  border-radius: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  -webkit-user-drag: none;
  user-select: none;
}

.product-gallery__composition-card {
  position: relative;
  order: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #ffc846;
  color: #0a0a0a;
  padding: 3.5rem 1.25rem 1.25rem;
}

.product-gallery__composition-label {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
}

.product-gallery__composition-content {
  display: flex;
  width: 100%;
  min-height: 0;
  flex: 1 1 auto;
  overflow-y: auto;
  scrollbar-width: none;
  text-align: right;
}

.product-gallery__composition-track {
  display: grid;
  width: 100%;
  margin-top: auto;
  gap: 16px;
  overflow-wrap: anywhere;
}

.product-gallery__composition-repeat {
  display: none;
}

@media (prefers-reduced-motion: no-preference) {
  .product-gallery__composition-content--scrolling {
    overflow: hidden;
  }

  .product-gallery__composition-content--scrolling .product-gallery__composition-track {
    animation: product-composition-scroll linear infinite;
  }

  .product-gallery__composition-content--scrolling .product-gallery__composition-repeat {
    display: block;
  }

  .product-gallery__composition-content--scrolling:focus-within {
    overflow-y: auto;
  }

  .product-gallery__composition-content--scrolling:focus-within .product-gallery__composition-track {
    animation-name: none;
  }

  .product-gallery__composition-content--scrolling:focus-within .product-gallery__composition-repeat {
    display: none;
  }
}

@keyframes product-composition-scroll {
  to {
    transform: translateY(calc(-50% - 8px));
  }
}

.product-gallery__composition-content::-webkit-scrollbar {
  display: none;
}

.product-gallery__composition-content p {
  margin: 0;
  text-align: right;
  font-size: clamp(0.6875rem, 2.5vw, 0.875rem);
  font-weight: 600;
  line-height: 1.45;
}

.product-gallery__indicator {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: center;
}

.product-gallery__indicator-button {
  --sc-button-bg: transparent;
  --sc-button-fill: transparent;
  --sc-button-hover-text: transparent;

  width: 1.5rem;
  min-width: 1.5rem;
  height: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
}

.product-gallery__indicator-button::after {
  width: 0.375rem;
  height: 0.375rem;
  border: 1px solid #262626;
  border-radius: 50%;
  background: #262626;
  content: "";
  transition: background-color 180ms ease, transform 180ms ease;
}

.product-gallery__indicator-button--active::after {
  background: #ffffff;
  transform: scale(1.35);
}

.product-buy {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding-inline: 0;
}

.product-buy__header {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.5rem;
}

.product-buy__header-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 0.375rem;
  margin-inline-start: auto;
}

.product-buy__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  overflow-wrap: anywhere;
  color: #262626;
  font-size: 12px;
  font-weight: 700;
}

.product-buy__brand img {
  flex: 0 0 auto;
  object-fit: contain;
}

.product-buy__name {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 1px;
  overflow-wrap: anywhere;
  color: #0a0a0a;
  text-transform: uppercase;
}

.product-buy__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.375rem;
  margin-bottom: 0.25rem;
}

.product-buy__type {
  margin: 0;
  color: #737373;
  font-weight: 600;
  line-height: 1.5;
}

.product-buy__meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.375rem;
  color: #737373;
  font-size: 12px;
}

.product-buy__code {
  color: #737373;
  line-height: 1.5;
}

.product-buy__favorite {
  --sc-button-text: #525252;
  --sc-button-hover-text: #0a0a0a;

  flex: 0 0 auto;
}

.product-buy__favorite--active {
  --sc-button-text: #0a0a0a;
}

.product-buy__favorite--active :deep(svg) {
  fill: currentColor;
}

.product-buy__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.product-buy__header-badges :deep(.product-status-badges__item--top) {
  min-height: 2rem;
  gap: 0.35rem;
  border: 0;
  border-radius: 999px;
  padding: 0.35rem 0.65rem;
  background: linear-gradient(145deg, rgb(255 246 196 / 0.4), rgb(255 239 153 / 0.16));
  color: #9a7016;
  -webkit-backdrop-filter: blur(16px) saturate(135%);
  backdrop-filter: blur(16px) saturate(135%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.45), inset 0 -1px 0 rgb(0 0 0 / 0.04), 0 2px 8px rgb(0 0 0 / 0.1);
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .product-buy__header-badges :deep(.product-status-badges__item--top) {
    background: #fff8d6;
  }
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .product-buy__header-badges :deep(.product-status-badges__item--top) {
    background: #fff8d6;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (forced-colors: active) {
  .product-buy__header-badges :deep(.product-status-badges__item--top) {
    background: Canvas;
    color: CanvasText;
    box-shadow: none;
  }
}

.product-buy__header-badges :deep(.product-discount-sticker) {
  display: none;
}

.product-buy__badge--borderless {
  border: 0;
}

.product-buy__variants {
  display: grid;
  min-width: 0;
  gap: 0.5rem;
}

.product-buy__variants-label {
  color: #0a0a0a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.product-buy__variants .product-buy__variants-grid {
  grid-template-columns: repeat(auto-fill, min(140px, 100%));
  padding-bottom: 0;
}

.product-buy__cost {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: stretch;
  padding: 4px 12px;
  background: #f5f5f5;
}

.product-buy__price-with-badge {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.75rem;
  padding-block: 12px;
}

.product-buy__cost-badges {
  position: relative;
  flex: 0 0 auto;
  align-items: center;
  flex-wrap: nowrap;
}

.product-buy__cost-badges :deep(.product-discount-sticker) {
  width: 2.5rem;
  height: 2.5rem;
}

.product-buy__cost-badges :deep(.product-status-badges__item) {
  display: none;
}

.product-buy__price-wrapper {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.product-buy__old-price {
  position: relative;
  width: max-content;
  margin: 0;
  color: #a3a3a3;
  font-size: 0.875rem;
}

.product-buy__old-price::before {
  position: absolute;
  top: 50%;
  left: 0;
  width: 100%;
  height: 1px;
  content: "";
  background: currentColor;
}

.product-buy__price {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.375rem;
  margin: 0;
  color: #0a0a0a;
  font-size: 1.5rem;
  font-weight: 600;
  line-height: 1;
}

.product-buy__volume {
  color: #525252;
  font-size: 12px;
  white-space: nowrap;
}

.product-buy__price--discount {
  color: #c2410c;
}

.product-buy__button {
  min-height: 2.5rem;
  padding-block: 0.5rem;
}

.product-buy__button :deep(.sc-button__text) {
  width: 100%;
}

.product-page__error {
  margin: 0;
  color: #be123c;
  font-size: 0.875rem;
}

.product-delivery {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.product-delivery__location {
  display: flex;
  gap: 0.5rem;
  font-size: 0.875rem;
}

.product-delivery__location strong {
  color: #0a0a0a;
  font-weight: 700;
}

.product-delivery__list {
  display: grid;
  grid-auto-columns: minmax(max-content, 1fr);
  grid-auto-flow: column;
  margin: 0;
  overflow-x: auto;
  padding: 0;
  scrollbar-width: none;
  list-style: none;
  -webkit-overflow-scrolling: touch;
}

.product-delivery__list::-webkit-scrollbar {
  display: none;
}

.product-delivery__item {
  display: flex;
  align-items: center;
  justify-content: center;
  border-left: 1px solid rgb(10 10 10 / 0.12);
  padding: 0.625rem 0.75rem;
  color: #262626;
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
  white-space: nowrap;
}

.product-delivery__item:first-child {
  border-left: 0;
}

.product-description {
  position: relative;
}

@media (width < 1280px) {
  .product-description__preview {
    margin-inline-end: 16px;
  }
}

.product-description__chevron {
  position: absolute;
  inset-block-start: 0;
  inset-inline-end: 0;
}

.product-description__preview {
  overflow: clip;
  transition: max-height 420ms cubic-bezier(0.3, 1, 0.3, 1);
}

.product-description__toggle {
  margin-top: 0.75rem;
}

.product-description__chevron[aria-expanded="true"] :deep(svg) {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .product-description__preview {
    transition: none;
  }
}

.product-description__preview > .product-description__html {
  display: flow-root;
}

.product-description__html,
.product-details__ingredients {
  color: #404040;
  line-height: 1.7;
}

.product-description__html :deep(p) {
  margin: 0 0 0.75rem;
}

.product-description__html :deep(p:last-child) {
  margin-bottom: 0;
}

.product-description__html :deep(strong) {
  color: #0a0a0a;
  font-weight: 800;
}

.product-description__html :deep(ul),
.product-description__html :deep(ol) {
  margin: 0.75rem 0;
  padding-left: 1.375rem;
}

.product-description__html :deep(ul) {
  list-style: disc outside;
}

.product-description__html :deep(ol) {
  list-style: decimal outside;
}

.product-description__html :deep(li) {
  padding-left: 0.25rem;
}

.product-description__html :deep(li + li) {
  margin-top: 0.375rem;
}

.product-description__html :deep(li::marker) {
  color: #0a0a0a;
}

.product-reviews {
  display: grid;
  gap: 0.75rem;
}

.product-reviews__list,
.product-reviews__form {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.product-reviews__header {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.product-reviews h2,
.product-reviews__header h2 {
  margin: 0;
  color: #0a0a0a;
  font-size: 1rem;
  font-weight: 800;
}

.product-reviews__header span,
.product-reviews__muted {
  color: #737373;
  font-size: 12px;
}

.product-review {
  background: #f5f5f5;
  padding: 0.625rem;
}

.product-review__header {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
}

.product-review__header p,
.product-review__comment {
  margin: 0;
}

.product-review__header p {
  color: #0a0a0a;
  font-weight: 700;
}

.product-review__header span {
  color: #737373;
  font-size: 0.75rem;
}

.product-review__comment {
  margin-top: 0.5rem;
  color: #525252;
  font-size: 12px;
  line-height: 1.65;
}

.product-review__delete {
  margin-top: 0.75rem;
}

.product-reviews__rating {
  display: grid;
  gap: 0.25rem;
}

.product-reviews__rating p {
  margin: 0;
  color: #737373;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
}

.product-reviews__rating div {
  display: grid;
  gap: 0.5rem;
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.product-reviews__rating :deep(.base-choice) {
  min-height: 2rem;
  padding: 0.25rem;
  border: 0;
  gap: 0.5rem;
  align-items: center;
  background: transparent;
}

.product-reviews__rating :deep(.base-choice__mark) {
  width: 1rem;
  height: 1rem;
  margin-top: 0;
}

.product-reviews__rating :deep(.base-choice__label) {
  font-size: 0.75rem;
}

.product-reviews__empty {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.product-reviews__empty img {
  width: 88px;
  height: 88px;
  object-fit: contain;
}

.product-reviews__guest {
  display: grid;
  justify-items: start;
  gap: 0.625rem;
}

.product-reviews__guest h2,
.product-reviews__guest p {
  margin: 0;
}

.product-reviews__form :deep(.base-field) {
  gap: 0.375rem;
}

.product-reviews__form :deep(textarea) {
  min-height: 5rem;
  padding: 0.625rem;
}

.product-reviews__actions {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
}

.product-reviews__success {
  margin: 0;
  color: #188711;
  font-size: 12px;
}

.product-gallery-modal__body {
  --product-gallery-thumbnail-height: 0px;

  position: relative;
  display: grid;
  width: 100%;
  height: 100%;
  min-height: 0;
  flex: 1 1 auto;
  overflow: hidden;
  grid-template-rows: minmax(0, 1fr) auto;
  background: #ffffff;
}

.product-gallery-modal__control {
  position: absolute;
  top: calc((100% - var(--product-gallery-thumbnail-height)) / 2);
  z-index: 2;
  transform: translateY(-50%);
}

.product-gallery-modal__previous {
  left: 1rem;
}

.product-gallery-modal__next {
  right: 1rem;
}

.product-gallery-modal__stage {
  display: grid;
  width: 100%;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  place-items: center;
  overflow: hidden;
  border: 0;
  background: #ffffff;
  cursor: zoom-in;
}

.product-gallery-modal__stage:focus,
.product-gallery-modal__stage:focus-visible {
  outline: 0;
}

.product-gallery-modal__stage:has(.product-gallery-modal__image--zoomed) {
  cursor: zoom-out;
}

.product-gallery-modal__image {
  box-sizing: border-box;
  display: block;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  max-height: 100%;
  width: 100%;
  height: 100%;
  padding: 2rem 5rem;
  object-fit: contain;
  transition: transform 220ms ease;
  user-select: none;
  -webkit-user-drag: none;
}

.product-gallery-modal__thumbnails {
  display: none;
  min-height: 5.75rem;
  max-width: min(100%, 42rem);
  justify-self: center;
  overflow-x: auto;
  padding: 0 1rem 1.25rem;
  scrollbar-width: thin;
}

.product-gallery-modal__thumbnail {
  border-radius: 0;
  width: 4.5rem;
  height: 4.5rem;
  flex: 0 0 auto;
  overflow: hidden;
  background: #f5f5f5;
  opacity: 0.58;
  transition: opacity 180ms ease, box-shadow 180ms ease;
}

.product-gallery-modal__thumbnail + .product-gallery-modal__thumbnail {
  margin-left: 0.5rem;
}

.product-gallery-modal__thumbnail:hover,
.product-gallery-modal__thumbnail:focus-visible,
.product-gallery-modal__thumbnail--active {
  opacity: 1;
  box-shadow: inset 0 0 0 2px #0a0a0a;
}

.product-gallery-modal__thumbnail img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.product-gallery-modal__image--zoomed {
  transform: scale(2);
}

.product-gallery-modal-image-enter-active,
.product-gallery-modal-image-leave-active {
  transition: opacity 220ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.product-gallery-modal-image-enter-from,
.product-gallery-modal-image-leave-to {
  opacity: 0;
  transform: scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .product-gallery-modal-image-enter-active,
  .product-gallery-modal-image-leave-active {
    transition: none;
  }
}

:global(.product-gallery-modal .base-modal__overlay) {
  background: rgb(255 255 255 / 0.72);
}

:global(.product-gallery-modal .base-modal__content) {
  display: flex;
  height: 0;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}

:global(.product-gallery-modal.base-modal-enter-from .base-modal__container),
:global(.product-gallery-modal.base-modal-leave-to .base-modal__container) {
  opacity: 0;
  transform: scale(0.985);
}

:global(.product-gallery-modal.base-modal-enter-active .base-modal__container),
:global(.product-gallery-modal.base-modal-leave-active .base-modal__container) {
  transition:
    opacity 420ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
}

@media (max-width: 575px) {
  .product-buy__variants .product-buy__variants-grid {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    overscroll-behavior-x: contain;
  }

  .product-buy__variants .product-buy__variants-grid:has(:focus-visible) {
    scroll-snap-type: none;
  }

  .product-buy__variants-grid :deep(> li) {
    flex: 0 0 140px;
    scroll-snap-align: start;
  }

  .product-buy__variants-grid :deep(.catalog-product-tile__cart--volume) {
    scroll-margin: 0.5rem;
  }

  .product-gallery-modal__previous {
    left: 0.5rem;
  }

  .product-gallery-modal__next {
    right: 0.5rem;
  }

  .product-gallery-modal__image {
    padding: 1rem 3.5rem;
  }
}

@media (min-width: 640px) {
  .product-gallery-modal__body {
    --product-gallery-thumbnail-height: 5.75rem;
  }

  .product-gallery-modal__thumbnails {
    display: flex;
  }

  .product-buy__cost {
    gap: 12px;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .product-buy__price-with-badge {
    padding-block: 0;
  }

  .product-buy__price-wrapper {
    padding-left: 0.5rem;
  }

  .product-buy__price-wrapper--discount {
    padding-left: 0;
  }

  .product-buy__button {
    min-height: 3rem;
    max-width: 13rem;
  }
}

@media (min-width: 521px) and (max-width: 1023px) {
  .product-gallery__image {
    object-fit: contain;
  }
}

@media (prefers-reduced-motion: reduce) {
  .product-gallery-modal__thumbnail {
    transition: none;
  }
}

@media (min-width: 1024px) {
  .product-page__container :deep(.similar-products + .recently-viewed-products) {
    margin-top: 3.25rem;
  }

  .product-reviews__empty img {
    width: 176px;
    height: 176px;
    flex-shrink: 0;
  }

  .product-page__body {
    flex-direction: row;
    align-items: stretch;
  }

  .product-page__preview {
    max-width: 37.5rem;
    flex: 0 0 min(48%, 37.5rem);
  }

  .product-page__preview-wrapper {
    position: sticky;
    top: 9.5rem;
    align-self: flex-start;
    min-height: 0;
    flex: 0 0 auto;
    width: 100%;
    max-width: 100%;
  }

  .product-page__info {
    position: sticky;
    top: 9.5rem;
    align-self: flex-start;
  }

  .product-gallery__track {
    grid-auto-columns: auto;
    grid-auto-flow: row;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: auto;
    column-gap: 1rem;
    row-gap: 1rem;
    align-content: start;
    overflow: visible;
    scroll-snap-type: none;
  }

  .product-gallery__track--single-image {
    grid-template-columns: minmax(0, 1fr);
  }

  .product-gallery__image-button {
    width: 100%;
    height: auto;
    max-height: none;
    aspect-ratio: 1;
  }

  .product-gallery__image-button:first-child {
    grid-column: 1 / -1;
    aspect-ratio: 1.06;
  }

  .product-gallery__composition-card {
    order: 0;
    min-height: 14rem;
    max-height: none;
    aspect-ratio: 1;
    align-self: stretch;
  }

  .product-gallery__indicator {
    display: none;
  }

  .product-reviews {
    grid-template-columns: minmax(0, 1fr) minmax(22rem, 0.8fr);
  }
}

@media (max-width: 520px) {
  .product-gallery,
  .product-buy,
  .product-delivery,
  .product-description,
  .product-reviews__list,
  .product-reviews__form {
    padding: 0.625rem;
  }

  .product-buy {
    padding-inline: 0;
  }

  .product-buy__price--discount {
    font-size: 24px;
  }
}
</style>
