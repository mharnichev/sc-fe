<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { ArrowTopRightOnSquareIcon, CheckCircleIcon, CubeIcon, ArchiveBoxIcon, PhotoIcon, QrCodeIcon, ShoppingBagIcon, TagIcon } from '@heroicons/vue/24/outline'
import { canManageCatalog } from '~/utils/catalogAccess'
import type { OrderItemResponse, Product } from '~/composables/useBackofficeApi'
import type { PosOffer } from '~/types/posSale'
import { posMoney } from '~/composables/usePosSale'
import { productDisplayImages } from '~/utils/productImages'

const props = defineProps<{
  order?: { id: number, items: OrderItemResponse[], initialItemId?: number }
  offer?: PosOffer | (Pick<PosOffer, 'id' | 'name' | 'sku' | 'image_url' | 'variant_label' | 'amount_minor' | 'display_image_urls' | 'barcode' | 'brand_name'> & { sold: number }) | null
}>()
const emit = defineEmits<{ close: [] }>()
const { isAdmin, isBarber } = useBackofficeAccess()
const { formatMoney } = useBookingFormatting()
const assetUrl = useAssetUrl()
const failed = ref<string[]>([])
const visiblePhotos = computed(() => productDisplayImages(props.offer).filter(url => !failed.value.includes(url)))
watch(() => props.offer, () => { failed.value = [] })
const ProductDialog = useCommerceDialog('pos.product')
const ProductContent = ProductDialog.Content

const api = useBackofficeApi()
const auth = useAuthStore()
const items = computed(() => props.order?.items ?? [])
const selectedId = ref(props.order?.initialItemId)
watch(() => props.order?.id, () => {
  selectedId.value = props.order?.initialItemId
  broken.value.clear()
})
const item = computed(() => items.value.find(row => row.id === selectedId.value) ?? items.value[0])
const name = (row: OrderItemResponse) => row.product_name || row.product_sku || `Товар №${row.product_id}`
const options = computed(() => items.value.map(row => ({
  value: row.id,
  label: [name(row), row.product_variant, `${row.quantity} шт.`].filter(Boolean).join(' · '),
})))
const canRead = computed(() => !!auth.user?.is_active && (!isBarber.value ||
  (auth.user.can_record_sales && auth.user.can_accept_qr_payments)))
const product = shallowRef<Product>()
const loading = ref(false)
const descriptionFailed = ref(false)
const retry = ref(0)
const descriptionHeading = ref<HTMLElement>()
const reload = () => {
  descriptionHeading.value?.focus({ preventScroll: true })
  retry.value++
}
const broken = ref(new Set<string>())
const photo = computed(() => [item.value?.product_image_url, ...productDisplayImages(product.value)]
  .find(url => url && !broken.value.has(url)))

watch([() => item.value?.product_id, () => auth.user?.id, canRead, retry], async ([id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  product.value = undefined
  descriptionFailed.value = false
  loading.value = false
  if (!id || !canRead.value) return
  loading.value = true
  try {
    const result = await api.getProduct(id)
    if (current && result.id === id) product.value = result
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (current) descriptionFailed.value = status !== 403 && status !== 404
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <ProductContent dialog-label="Деталі товару" :max-width-class="order && order.items.length > 1 ? 'max-w-4xl' : 'max-w-lg'"
    compact :identity="order ? 'order-' + order.id : offer?.id" @dismiss="emit('close')">
    <template #head="{ close }">
      <ModalHeading @close="close">
        <template #leading><ShoppingBagIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" /></template>
        Деталі товару
      </ModalHeading>
    </template>
    <template #body>
      <div v-if="item" class="grid min-w-0 gap-4 [overflow-wrap:anywhere]" :class="{ 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]': items.length > 1 }">
        <template v-if="items.length > 1">
          <div class="min-w-0 md:hidden">
            <BaseSelect
              inline-menu
              label="Товари замовлення"
              :options="options"
              :model-value="item.id"
              @update:model-value="selectedId = Number($event)"
            />
          </div>
          <div class="hidden min-w-0 border-r border-ui pr-3 md:block">
            <p class="mb-2 text-sm font-medium text-ui-secondary">Товари замовлення · {{ items.length }}</p>
            <div role="group" aria-label="Товари замовлення" class="max-h-[55dvh] space-y-1 overflow-y-auto overscroll-contain p-1">
              <BaseButton v-for="row in items" :key="row.id" :variant="row.id === item.id ? 'neutral' : 'ghost'"
                block :aria-pressed="row.id === item.id" class="text-left" @click="selectedId = row.id">
                <img v-if="row.product_image_url && !broken.has(row.product_image_url)" :src="assetUrl(row.product_image_url)" alt=""
                  class="h-10 w-10 shrink-0 rounded-lg object-contain" loading="lazy" @error="broken.add(row.product_image_url)">
                <CubeIcon v-else class="h-5 w-5 shrink-0 text-ui-muted" aria-hidden="true" />
                <span class="min-w-0 flex-1">
                  <span class="block font-medium">{{ name(row) }}</span>
                  <span class="text-xs text-ui-secondary">{{ [row.product_variant, row.quantity + ' шт.'].filter(Boolean).join(' · ') }}</span>
                </span>
                <CheckCircleIcon v-if="row.id === item.id" class="h-5 w-5 shrink-0 text-ui-accent" aria-hidden="true" />
              </BaseButton>
            </div>
          </div>
        </template>
        <article class="min-w-0 space-y-4" aria-live="polite" :aria-busy="loading">
          <div class="flex items-start gap-3">
            <img v-if="photo" :key="photo" :src="assetUrl(photo)" alt="" class="h-20 w-20 shrink-0 rounded-xl border border-ui bg-ui-subtle object-contain sm:h-24 sm:w-24" @error="broken.add(photo)">
            <div class="min-w-0">
              <h3 class="text-lg font-semibold leading-snug">{{ item.product_name || product?.name || name(item) }}</h3>
              <p class="text-sm text-ui-secondary">{{ [product?.brand?.name, item.product_variant].filter(Boolean).join(' · ') }}</p>
              <p v-if="item.product_sku || product?.sku" class="mt-1 text-xs text-ui-muted">SKU {{ item.product_sku || product?.sku }}</p>
            </div>
          </div>
          <BaseCard variant="subtle" padding="sm" class="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{{ item.quantity }} шт.<template v-if="item.price != null"> × {{ formatMoney(item.price) }}</template></span>
            <strong v-if="item.total_price != null" class="tabular-nums">{{ formatMoney(item.total_price) }}</strong>
          </BaseCard>
          <div class="space-y-2">
            <h4 ref="descriptionHeading" tabindex="-1" class="text-sm font-semibold">Опис товару</h4>
            <BaseLoader v-if="loading" inline size="sm" label="Завантажуємо опис…" />
            <BaseNotice v-else-if="descriptionFailed" tone="warning" role="alert">
              Не вдалося завантажити опис.
              <BaseButton variant="neutral" size="sm" @click="reload">Повторити</BaseButton>
            </BaseNotice>
            <p v-else tabindex="0" role="region" aria-label="Опис товару" class="max-h-[38dvh] overflow-y-auto whitespace-pre-line text-sm leading-6 text-ui-secondary">{{ product?.description?.trim() || product?.short_description?.trim() || 'Опис недоступний.' }}</p>
          </div>
          <NuxtLink v-if="product && isAdmin && canManageCatalog(auth.user)" :to="`/products/${product.id}`" class="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ui-accent">
            Відкрити товар <ArrowTopRightOnSquareIcon class="h-4 w-4" aria-hidden="true" />
          </NuxtLink>
        </article>
      </div>
      <div v-else-if="offer" class="space-y-2.5">
        <div>
          <h3 class="break-words text-lg font-semibold">{{ offer.name }}</h3>
          <p v-if="offer.brand_name || offer.variant_label" class="text-sm text-ui-secondary">{{ [offer.brand_name, offer.variant_label].filter(Boolean).join(' · ') }}</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <BaseBadge tone="accent"><TagIcon class="h-4 w-4" aria-hidden="true" />Ціна продажу: {{ isBarber && !('sold' in offer) && offer.barbershop_price == null ? 'Ціна недоступна' : offer.amount_minor > 0 ? posMoney(offer.amount_minor) : 'Ціна в кошику' }}</BaseBadge>
          <BaseBadge v-if="'sold' in offer" tone="info">Продано: {{ offer.sold }} шт.</BaseBadge>
          <BaseBadge v-else :tone="offer.available_quantity > 0 ? 'success' : 'warning'"><ArchiveBoxIcon class="h-4 w-4" aria-hidden="true" />Доступно: {{ offer.available_quantity }} шт.</BaseBadge>
        </div>
        <div v-if="!('sold' in offer)" aria-label="Базові ціни товару" class="space-y-1"><span class="block text-xs text-ui-secondary">Ціна барбершопу: {{ offer.barbershop_price != null ? formatMoney(offer.barbershop_price) : 'Ціна недоступна' }}</span>
                <span v-if="isAdmin" class="block text-xs text-ui-secondary">Ціна сайту: {{ offer.effective_shop_price != null ? formatMoney(offer.effective_shop_price) : 'Ціна недоступна' }}</span></div>
        <p v-if="offer.sku || offer.barcode" class="flex items-start gap-1.5 break-all text-xs text-ui-secondary"><QrCodeIcon class="h-4 w-4 shrink-0" aria-hidden="true" />{{ [offer.sku && 'SKU: ' + offer.sku, offer.barcode && 'Штрихкод: ' + offer.barcode].filter(Boolean).join(' · ') }}</p>
        <div v-if="visiblePhotos.length" class="grid grid-cols-2 gap-1.5 sm:grid-cols-3" aria-label="Фото товару">
          <img v-for="(url, index) in visiblePhotos" :key="url" :src="assetUrl(url)" :alt="`${offer.name} · фото ${index + 1}`" class="aspect-square w-full rounded-lg border border-ui bg-ui-subtle object-contain" loading="lazy" @error="failed.push(url)">
        </div>
        <BaseEmptyState v-else compact title="Фото відсутні"><template #icon><PhotoIcon class="h-5 w-5" aria-hidden="true" /></template></BaseEmptyState>
        <NuxtLink v-if="isAdmin" class="inline-flex min-h-11 items-center gap-2 font-medium text-ui-accent" :to="`/products/${offer.id}`">
          <ShoppingBagIcon class="h-5 w-5" aria-hidden="true" />Відкрити товар
        </NuxtLink>
      </div>
    </template>
  </ProductContent>
</template>
