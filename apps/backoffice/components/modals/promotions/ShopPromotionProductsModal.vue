<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import type { ShopPromotionProduct } from '~/composables/useBackofficeApi'

const props = defineProps<{ modelValue: boolean, promotionId: number, name: string }>()
const emit = defineEmits<ModalEvents<'promotion.products'>>()
const api = useBackofficeApi()
const { apiErrorMessage, formatMoney } = useBookingFormatting()
const affectedProducts = ref<ShopPromotionProduct[]>([])
const affectedProductsCount = ref(0)
const productsPending = ref(true)
const productsError = ref('')

onMounted(async () => {
  try {
    const result = await api.adminGetShopPromotionProducts(props.promotionId)
    affectedProducts.value = result.products
    affectedProductsCount.value = result.affected_products_count
  } catch (cause) {
    productsError.value = apiErrorMessage(cause, 'Не вдалося завантажити товари, на які поширюється акція.')
  } finally {
    productsPending.value = false
  }
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    @after-leave="emit('after-leave')"
    @update:model-value="emit('update:modelValue', $event)" max-width-class="max-w-6xl" aria-label="Товари акції">
    <template #head="{ close }">
      <ModalHeading eyebrow="Область застосування" :subtitle="name || 'Акція'" @close="close">
        Товари акції
      </ModalHeading>
    </template>
    <template #body>
      <BaseLoader v-if="productsPending" label="Завантаження товарів…" />
      <p v-else-if="productsError" class="rounded-2xl ui-status-danger px-4 py-3 text-sm" role="alert">{{ productsError }}</p>
      <template v-else>
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ui-accent-surface px-4 py-3 text-sm text-ui-accent">
          <span>Backend визначив товарів: <strong>{{ affectedProductsCount }}</strong></span>
          <span class="text-ui-accent">Список показує товари за областю застосування. Видимість відповідає поточному стану каталогу.</span>
        </div>
        <BaseTable v-if="affectedProducts.length" caption="Товари акції" min-width="48rem" dense>
          <template #head>
            <tr><th>ID</th><th>Товар</th><th>SKU</th><th>Базова ціна</th><th>Видимість</th></tr>
          </template>
          <tr v-for="item in affectedProducts" :key="item.product_id">
            <td class="text-ui-muted">#{{ item.product_id }}</td>
            <td><NuxtLink class="font-medium text-ui-primary hover:text-ui-accent" :to="`/products/${item.product_id}`"><ProductPreviewLink :product-id="item.product_id" :name="item.product_name" /></NuxtLink></td>
            <td class="text-ui-secondary">{{ item.sku || '—' }}</td>
            <td class="text-ui-secondary">{{ formatMoney(item.base_price) }}</td>
            <td><BaseBadge :tone="item.is_effectively_visible ? 'success' : 'neutral'">{{ item.is_effectively_visible ? 'Видимий' : `Прихований${item.hidden_reason ? ` · ${item.hidden_reason}` : ''}` }}</BaseBadge></td>
          </tr>
        </BaseTable>
        <BaseEmptyState v-else title="Товарів не знайдено" description="Backend не знайшов товарів, які відповідають області застосування цієї акції." />
      </template>
    </template>
  </BaseModal>
</template>
