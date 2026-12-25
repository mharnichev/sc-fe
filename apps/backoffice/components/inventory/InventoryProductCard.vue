<script setup lang="ts">
import { productDisplayImage, productDisplayImages } from '~/utils/productImages'
import type { InventoryProduct } from '~/types/inventory'
const props = withDefaults(defineProps<{ product: InventoryProduct, compact?: boolean, framed?: boolean, showStock?: boolean }>(), { framed: true, showStock: true })
const photos = computed(() => productDisplayImages(props.product))
const assetUrl = useAssetUrl()
const { isAdmin } = useBackofficeAccess()
const { formatMoney } = useBookingFormatting()
</script>

<template>
  <article class="inventory-product-card min-w-0" :class="framed ? 'rounded-xl bg-ui-subtle p-3' : 'inventory-product-card--unframed'">
    <div v-if="compact" class="flex min-w-0 items-center gap-2">
      <div class="min-w-0">
        <ProductPreviewLink :product-id="product.id" :name="product.name" :product="product" :image="photos[0]" thumbnail />
        <slot />
        <div v-if="showStock" role="group" aria-label="Залишки товару" class="flex flex-wrap gap-2 text-xs text-ui-secondary">
          <span>На складі: {{ product.on_hand }}</span>
          <span v-if="product.reserved">Резерв: {{ product.reserved }}</span>
          <span v-if="product.reserved">Доступно: {{ product.available }}</span>
        </div>
      </div>
      <div v-if="$slots.actions" class="ml-auto shrink-0"><slot name="actions" /></div>
    </div>
    <div v-else class="flex min-w-0 gap-3">
    <ProductPreviewLink v-if="photos.length" :product-id="product.id" :name="product.name" :product="product" :photo-index="0" class="shrink-0 self-start rounded-xl p-1 text-ui-accent focus-visible:outline focus-visible:outline-2" :aria-label="`Переглянути всі фото: ${product.name}`">
      <img :src="assetUrl(productDisplayImage(product))" :alt="product.name" class="h-16 w-16 rounded-lg object-contain sm:h-20 sm:w-20" loading="lazy">
      <span class="mt-1 block text-xs font-medium">Фото · {{ photos.length }}</span>
    </ProductPreviewLink>
    <div class="min-w-0 flex-1 space-y-1">
      <p class="break-words font-semibold text-ui-primary"><ProductPreviewLink :product-id="product.id" :name="product.name" :product="product" /></p>
      <p v-if="product.brand_name || product.model_name" class="text-sm text-ui-secondary">{{ [product.brand_name, product.model_name].filter(Boolean).join(' · ') }}</p>
      <p v-if="product.package_size || product.volume_ml" class="inline-block rounded-lg bg-ui-subtle px-2 py-1 text-sm font-semibold text-ui-primary">Об’єм / упаковка: {{ product.package_size || `${product.volume_ml} мл` }}</p>
      <p class="break-words text-sm text-ui-secondary">Артикул: {{ product.sku || '—' }}</p>
      <p class="break-all text-sm text-ui-secondary">Штрихкод: <span class="whitespace-pre-wrap">{{ product.barcode || '—' }}</span></p>
      <div v-if="showStock" role="group" aria-label="Залишки товару" class="flex flex-wrap gap-1.5 text-xs">
        <span class="stock-chip stock-chip--on-hand">На складі: <strong>{{ product.on_hand }}</strong></span>
        <span class="stock-chip stock-chip--reserved">Резерв: <strong>{{ product.reserved }}</strong></span>
        <span class="stock-chip stock-chip--available">Доступно: <strong>{{ product.available }}</strong></span>
      </div>
      <dl class="space-y-1 text-sm" aria-label="Ціни товару">
        <div><dt class="inline text-ui-secondary">Ціна барбершопу: </dt><dd class="inline font-semibold">{{ product.barbershop_price != null ? formatMoney(product.barbershop_price) : 'Ціна недоступна' }}</dd></div>
        <div v-if="isAdmin"><dt class="inline text-ui-secondary">Ціна сайту: </dt><dd class="inline font-semibold">{{ product.effective_shop_price != null ? formatMoney(product.effective_shop_price) : 'Ціна недоступна' }}</dd></div>
      </dl>
      <slot />
    </div>
    </div>
    <div v-if="!compact && $slots.actions" class="mt-3"><slot name="actions" /></div>
  </article>
</template>

<style scoped>
.stock-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  line-height: 1rem;
}
.stock-chip--on-hand {
  background: var(--bo-info-surface);
  color: var(--bo-info-text);
}
.stock-chip--reserved {
  background: var(--bo-warning-surface);
  color: var(--bo-warning-text);
}
.stock-chip--available {
  background: var(--bo-success-surface);
  color: var(--bo-success-text);
}
</style>
