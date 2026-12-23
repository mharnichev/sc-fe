<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { ArchiveBoxIcon, PhotoIcon, QrCodeIcon, ShoppingBagIcon, TagIcon } from '@heroicons/vue/24/outline'
import type { PosOffer } from '~/types/posSale'
import { posMoney } from '~/composables/usePosSale'
import { productDisplayImages } from '~/utils/productImages'

const props = defineProps<{ offer: PosOffer | (Pick<PosOffer, 'id' | 'name' | 'sku' | 'image_url' | 'variant_label' | 'amount_minor' | 'display_image_urls' | 'barcode' | 'brand_name'> & { sold: number }) | null }>()
const emit = defineEmits<{ close: [] }>()
const { isAdmin, isBarber } = useBackofficeAccess()
const { formatMoney } = useBookingFormatting()
const assetUrl = useAssetUrl()
const failed = ref<string[]>([])
const visiblePhotos = computed(() => productDisplayImages(props.offer).filter(url => !failed.value.includes(url)))
watch(() => props.offer, () => { failed.value = [] })
const ProductDialog = useCommerceDialog('pos.product')
const ProductContent = ProductDialog.Content
</script>

<template>
  <ProductContent dialog-label="Деталі товару" max-width-class="max-w-lg" compact :identity="offer?.id" @dismiss="emit('close')">
    <template #head="{ close }">
      <ModalHeading @close="close">
        <template #leading><ShoppingBagIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" /></template>
        Деталі товару
      </ModalHeading>
    </template>
    <template #body>
      <div v-if="offer" class="space-y-2.5">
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
