<script setup lang="ts">
import { ArchiveBoxArrowDownIcon, ChevronLeftIcon, ChevronRightIcon, MinusIcon, PhotoIcon, PlusIcon, ShoppingBagIcon } from '@heroicons/vue/24/outline'
import type { PosOffer, PosPage } from '~/types/posSale'
import { posCanAddOffer, posMoney } from '~/composables/usePosSale'
type OpenProductSale = { checkout_id: string; order_id: number; can_close?: boolean; payment_status?: string }
const props = defineProps<{
  recent: { product_id: number; name: string; sku: string | null }[]
  editable: boolean
  results: PosPage<PosOffer>
  loading: boolean
  disabled: boolean
  canAdd: (offer: PosOffer) => boolean
  searchFailed: boolean
  openSales: Record<number, OpenProductSale[]>
  quantities: Record<number, number>
}>()
const emit = defineEmits<{ search: [query: string, page?: number]; quantity: [id: number, quantity: number]; select: [offer: PosOffer]; closeSale: [productId: number, checkoutId: string] }>()
const field = ref<{ focus: () => void } | null>(null)
onMounted(() => {
  const focus = () => {
    if (matchMedia('(pointer: fine)').matches && document.activeElement === document.body) field.value?.focus()
  }
  if (!props.disabled) focus()
  else watch(() => props.disabled, focus, { once: true, flush: 'post' })
})
const query = ref('')
const submittedQuery = ref<string | null>(null)
const showResults = computed(() => submittedQuery.value === query.value && !props.loading && !props.searchFailed)
const failedImages = ref<number[]>([])
const selected = shallowRef<PosOffer | null>(null)
const { isBarber } = useBackofficeAccess()
const assetUrl = useAssetUrl(), api = useApi()
let debounce: ReturnType<typeof setTimeout> | undefined
function clearDebounce() {
  clearTimeout(debounce)
}
function submit(page = 1) {
  clearDebounce()
  if (props.disabled) return
  submittedQuery.value = query.value
  emit('search', query.value, page)
}
function scanned(code: string) {
  if (typeof navigator !== 'undefined' && navigator.vibrate && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(20)
  query.value = code
  submit()
}
defineExpose({ refresh: () => { if (query.value.trim()) submit() } })
watch(query, () => {
  clearDebounce()
  if (!props.disabled) debounce = setTimeout(() => submit(), 275)
}, { flush: 'sync' })
watch(() => props.disabled, disabled => {
  if (!disabled) return
  clearDebounce()
  selected.value = null
}, { flush: 'sync' })
onScopeDispose(clearDebounce)
const lookupBarcode = async (barcode: string): Promise<{ barcode: string }> => {
  if (props.disabled) throw { response: { status: 403 } }
  const page = await api<PosPage<PosOffer>>('/backoffice/pos/products', { query: { q: barcode, page: 1, page_size: 50 }, retry: 0, cache: 'no-store' })
  const matches = page.items.filter(offer => offer.barcode === barcode)
  if (matches.length !== 1) throw { response: { status: matches.length ? 409 : 404 } }
  return { barcode }
}
</script>
<template>
  <BaseCard as="section" aria-label="Пошук товарів" class="space-y-3">
    <BaseFindGoodField
      ref="field"
      v-model="query"
      searchbox
      label="Знайти товар"
      placeholder="Назва, бренд, SKU або штрихкод"
      :maxlength="120"
      :disabled="disabled"
      :loading="loading"
      search-while-loading
      :lookup-barcode="lookupBarcode"
      :show-clear="!!query"
      @camera-open="clearDebounce"
      @scan="scanned"
      @submit="submit()"
      @clear="query = ''; submit()"
    />
    <div v-if="loading" role="status">
      <span class="sr-only">Шукаємо товари</span>
      <div v-for="n in 2" :key="n" aria-hidden="true" class="flex items-center gap-3 p-2 motion-safe:animate-pulse">
        <span class="h-11 w-11 rounded-lg bg-current opacity-10" />
        <span class="flex-1 space-y-2"><span class="block h-3 w-2/3 rounded bg-current opacity-20" /><span class="block h-3 w-1/3 rounded bg-current opacity-10" /></span>
      </div>
    </div>
    <div v-else-if="!query.trim() && recent.length" class="space-y-2">
      <h2 class="text-sm font-medium">Нещодавно продані</h2>
      <div class="flex flex-wrap gap-2">
        <BaseButton v-for="item in recent" :key="item.product_id" variant="neutral" size="lg" class="max-w-full" :disabled="disabled"
          :aria-label="`Знайти знову: ${item.name}`" @click="query = item.sku || item.name.slice(0, 120); submit()">
          <span class="truncate">{{ item.name }}</span>
        </BaseButton>
      </div>
    </div>
    <BaseEmptyState v-else-if="showResults && !results.items.length" title="Товарів не знайдено" description="Спробуйте іншу назву або штрихкод." compact />
    <BaseEmptyState v-else-if="submittedQuery === null" title="Додайте товари до кошика" description="Введіть назву або скануйте штрихкод." compact />
    <BaseNotice v-if="showResults && isBarber && results.items.some(offer => offer.barbershop_price == null)" role="status" tone="warning">
      Ціна барбершопу недоступна. Оновіть пошук після оновлення сервісу.
    </BaseNotice>
    <div v-if="showResults && results.items.length" class="space-y-1.5">
      <BaseCard v-for="offer in results.items" :key="offer.id" as="article" variant="subtle" padding="sm" class="space-y-1.5">
        <div class="flex items-center gap-2">
          <BaseButton type="button" variant="ghost" size="lg" class="min-w-0 flex-1 !justify-start !px-0 !py-0 text-left" :aria-label="`Деталі: ${offer.name}`" :aria-describedby="`pos-offer-summary-${offer.id}`" :disabled="disabled" @click="selected = offer">
            <img v-if="offer.image_url && !failedImages.includes(offer.id)" :src="assetUrl(offer.image_url)" alt="" class="h-11 w-11 shrink-0 rounded-lg bg-ui-surface object-contain" @error="failedImages.push(offer.id)">
            <PhotoIcon v-else class="h-11 w-11 shrink-0 text-ui-muted" aria-hidden="true" />
            <span class="min-w-0 flex-1 space-y-0.5">
              <span class="block break-words text-sm font-semibold">{{ offer.name }}</span>
              <span :id="`pos-offer-summary-${offer.id}`" class="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="block text-sm font-medium">{{ isBarber && offer.barbershop_price == null ? 'Ціна недоступна' : offer.amount_minor > 0 ? posMoney(offer.amount_minor) : 'Ціна в кошику' }}</span>
                <BaseBadge v-if="quantities[offer.id]" tone="success" role="status">
                  <ShoppingBagIcon class="h-3.5 w-3.5 min-[375px]:hidden" aria-hidden="true" />
                  <span class="sr-only min-[375px]:not-sr-only">У кошику ·</span> {{ quantities[offer.id] }}
                </BaseBadge>
                <span v-if="!posCanAddOffer(offer)" class="block text-xs text-ui-secondary">Зараз недоступно</span>
              </span>
            </span>
          </BaseButton>
          <BaseButton v-if="quantities[offer.id]" variant="neutral" class="!h-11 !w-11 shrink-0 !p-0"
            :disabled="disabled || !editable" :aria-label="`Зменшити: ${offer.name}`"
            @click="emit('quantity', offer.id, (quantities[offer.id] ?? 1) - 1)">
            <MinusIcon class="h-5 w-5" aria-hidden="true" />
          </BaseButton>
          <BaseButton
            variant="primary" class="!h-11 !w-11 shrink-0 !p-0"
            :disabled="disabled || !canAdd(offer)"
            :aria-label="`Додати: ${offer.name}`" @click="emit('select', offer)"
          >
            <PlusIcon class="h-5 w-5" aria-hidden="true" />
          </BaseButton>
        </div>
        <div v-if="openSales[offer.id]?.length" class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <BaseBadge tone="warning">У відкритому продажі</BaseBadge>
          <template v-for="sale in openSales[offer.id]" :key="sale.checkout_id">
            <BaseButton
              v-if="sale.can_close && (sale.payment_status === 'pending' || sale.payment_status === 'expired')"
              variant="ghost" size="lg" :disabled="disabled"
              :aria-label="`Перевірити закриття продажу #${sale.order_id}: ${offer.name}`"
              @click="emit('closeSale', offer.id, sale.checkout_id)"
            >
              <ArchiveBoxArrowDownIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Перевірити закриття #{{ sale.order_id }}
            </BaseButton>
          </template>
        </div>
      </BaseCard>
    </div>
    <div v-if="showResults && results.total > results.page_size" class="flex items-center justify-between gap-2"><BaseButton variant="neutral" size="lg" :disabled="disabled || loading || results.page <= 1" @click="submit(results.page - 1)"><ChevronLeftIcon class="h-4 w-4" aria-hidden="true" />Назад</BaseButton><span class="text-xs text-ui-secondary">{{ results.page }} / {{ Math.ceil(results.total / results.page_size) }}</span><BaseButton variant="neutral" size="lg" :disabled="disabled || loading || results.page * results.page_size >= results.total" @click="submit(results.page + 1)">Далі<ChevronRightIcon class="h-4 w-4" aria-hidden="true" /></BaseButton></div>
  </BaseCard>
  <PosProductDetails :offer="selected" @close="selected = null" />
</template>
