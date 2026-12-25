<script setup lang="ts">
import type { ModalEvents, InventorySearchInput } from '../../../utils/modal-registry'
import { productDisplayImage } from '~/utils/productImages'
import { MagnifyingGlassIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, CameraIcon, QrCodeIcon } from '@heroicons/vue/24/outline'
import type { InventoryProduct } from '~/types/inventory'
import { inventoryApiErrorMessage } from '~/utils/inventory'

const props = defineProps<InventorySearchInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'inventory.search'>>()
const api = useBackofficeApi()
const route = useRoute()
const { isAdmin } = useBackofficeAccess()
const { formatMoney } = useBookingFormatting()
const scannerOpen = ref(false)
const modal = useModalStore()
let camera: AbortController | undefined
onBeforeUnmount(() => camera?.abort())
const scannerId = useId()
const barcode = ref('')
const search = ref('')
const results = ref<InventoryProduct[]>([])
const matched = ref<InventoryProduct | null>(null)
const busy = ref(false)
const error = ref('')
const unknown = ref(false)
const bindingActive = ref(false)
const bindingBusy = ref(false)
const unfinishedLine = 'Спочатку додайте або скасуйте вибрану позицію.'
const searched = ref(false)
const page = ref(1)
const total = ref(0)
let generation = 0

const reset = () => {
  generation++
  scannerOpen.value = false; camera?.abort()
  barcode.value = ''; search.value = ''; results.value = []; matched.value = null
  busy.value = false; error.value = ''; unknown.value = false; searched.value = false
  page.value = 1; total.value = 0
}
const close = () => { if (bindingBusy.value) return; reset(); emit('update:modelValue', false) }
watch(() => props.modelValue, reset)
watch(() => route.fullPath, close)
onBeforeUnmount(() => { generation++ })

const lookup = async (code: string) => {
  if (busy.value || !code.trim()) return
  const request = ++generation
  busy.value = true; error.value = ''; unknown.value = false; matched.value = null
  results.value = []; searched.value = false; total.value = 0; page.value = 1
  try {
    const product = await api.lookupInventoryProductByBarcode(code)
    if (request !== generation) return
    if (props.receiving) {
      if (props.activeProductId && props.activeProductId !== product.id) {
        error.value = unfinishedLine
        return
      }
      emit('resolve', product)
      return
    }
    matched.value = product; results.value = [product]; searched.value = true; total.value = 1
  }
  catch (cause) {
    if (request !== generation) return
    barcode.value = code
    const failure = cause as { status?: number, statusCode?: number, response?: { status?: number } }
    if ((failure.response?.status ?? failure.statusCode ?? failure.status) === 404) {
      if (props.activeProductId) error.value = unfinishedLine
      else unknown.value = true
    }
    else error.value = inventoryApiErrorMessage(cause, 'Не вдалося знайти товар. Спробуйте ще раз.')
  }
  finally { if (request === generation) busy.value = false }
}
const openCamera = async () => {
  if (camera) return
  camera = new AbortController()
  const { signal } = camera
  const code = await modal.open('inventory.camera', {}, { signal })
  camera = undefined
  if (signal.aborted) return
  if (!code || !props.modelValue) return
  barcode.value = code
  await lookup(code)
}
const find = async (nextPage = 1) => {
  if (busy.value) return
  const request = ++generation
  busy.value = true; error.value = ''; matched.value = null; unknown.value = false
  results.value = []; searched.value = false; total.value = 0
  try {
    const response = await api.getInventoryStock(nextPage, 10, { search: search.value.trim() || undefined })
    if (request !== generation) return
    results.value = response.items; total.value = response.total; page.value = nextPage; searched.value = true
  }
  catch (cause) { if (request === generation) error.value = inventoryApiErrorMessage(cause, 'Не вдалося завантажити товари. Спробуйте ще раз.') }
  finally { if (request === generation) busy.value = false }
}
const choose = (product: InventoryProduct) => {
  if (busy.value) return
  if (props.activeProductId && props.activeProductId !== product.id) {
    error.value = unfinishedLine
    return
  }
  emit('resolve', product)
}
</script>

<template>
  <BaseModal :model-value="modelValue" :close-disabled="bindingBusy" @after-leave="emit('after-leave')" aria-label="Швидкий пошук товару" max-width-class="max-w-2xl" @close="close">
    <template #head>
      <ModalHeading :disabled="bindingBusy" close-label="Закрити пошук" @close="close">
        Знайти товар
        <template #leading><MagnifyingGlassIcon class="h-5 w-5 shrink-0" aria-hidden="true" /></template>
      </ModalHeading>
    </template>
    <template #body>
      <InventoryProductPicker v-if="receiving && !activeProductId" receiving :initial-barcode="unknown ? barcode : undefined"
        :show-selected="false" @dirty-change="bindingActive = $event" @busy-change="bindingBusy = $event"
        @select="choose" @clear="reset" />
      <div v-if="!bindingActive" class="space-y-4">
        <BaseButton v-if="compactMobile && receiving" variant="primary" size="lg" block :disabled="busy" @click="openCamera">
          <CameraIcon class="h-6 w-6 shrink-0" aria-hidden="true" />Сканувати камерою
        </BaseButton>
        <InventoryBarcodeInput v-if="!compactMobile" v-model="barcode" :loading="busy" :match="matched" :not-found="unknown" :show-not-found="false" :auto-focus="true" @submit="lookup" @clear="reset" />
        <BaseFindGoodField
          v-model="search"
          label="Назва або SKU"
          placeholder="Наприклад, шампунь"
          :maxlength="255"
          :disabled="busy"
          :show-scan="!!compactMobile && !receiving && !scannerOpen"
          show-submit
          submit-label="Пошук"
          @submit="find()"
          @scan="barcode = $event; lookup($event)"
        />
        <div v-if="compactMobile" class="space-y-3">
          <BaseButton variant="neutral" size="lg" block :aria-expanded="scannerOpen" :aria-controls="scannerId" @click="scannerOpen = !scannerOpen"><QrCodeIcon class="h-5 w-5" aria-hidden="true" />{{ scannerOpen ? 'Сховати поле штрихкоду' : 'Ввести штрихкод вручну' }}</BaseButton>
          <div v-if="scannerOpen" :id="scannerId">
            <InventoryBarcodeInput v-model="barcode" :loading="busy" :match="matched" :not-found="unknown" :show-not-found="false" :auto-focus="true" @submit="lookup" @clear="reset" />
          </div>
        </div>
        <p v-if="unknown && !receiving" role="status" class="ui-status-warning rounded-xl p-3 text-sm">Штрихкод не знайдено. Спробуйте пошук за назвою або SKU.</p>
        <p v-if="error" role="alert" class="text-sm text-ui-danger">{{ error }}</p>
        <p v-if="searched && !results.length && !busy" role="status" class="text-sm text-ui-secondary">Товарів не знайдено. Змініть назву або SKU.</p>
        <div v-if="compactMobile && !receiving" class="space-y-2 sm:hidden">
          <div v-for="product in results" :key="product.id" class="flex items-center gap-2 rounded-xl border border-ui bg-ui-subtle p-3">
            <div class="min-w-0 flex-1 space-y-1">
              <ProductPreviewLink :product-id="product.id" :name="product.name" :product="product" thumbnail :image="productDisplayImage(product)" />
              <p class="text-sm text-ui-secondary">Доступно: {{ product.available }} шт.</p>
              <p class="text-sm">Ціна барбершопу: <strong>{{ product.barbershop_price != null ? formatMoney(product.barbershop_price) : 'Ціна недоступна' }}</strong></p>
              <p v-if="isAdmin" class="text-sm">Ціна сайту: <strong>{{ product.effective_shop_price != null ? formatMoney(product.effective_shop_price) : 'Ціна недоступна' }}</strong></p>
            </div>
            <BaseButton variant="primary" class="min-h-11 min-w-11 shrink-0" :aria-label="`Додати: ${product.name}`" :disabled="busy" @click="choose(product)">
              <PlusIcon class="size-5" aria-hidden="true" />
            </BaseButton>
          </div>
        </div>
        <div :class="receiving ? 'space-y-2' : compactMobile ? 'hidden space-y-4 sm:block' : 'space-y-4'">
          <InventoryProductCard v-for="product in results" :key="product.id" :product="product" :compact="receiving" :show-stock="!receiving">
            <div v-if="receiving" class="mt-1 flex flex-wrap gap-x-3 text-sm text-ui-secondary">
              <span v-if="product.sku" class="break-all">{{ product.sku }}</span>
              <span v-if="product.purchase_unit_cost != null">Закупівля · {{ formatMoney(product.purchase_unit_cost) }}</span>
            </div>
            <BaseButton v-else variant="primary" class="mt-2 min-h-11 w-full sm:w-auto" :disabled="busy" @click="choose(product)"><CheckIcon class="h-4 w-4" aria-hidden="true" />Вибрати товар</BaseButton>
            <template v-if="receiving" #actions>
              <BaseButton variant="info" size="lg" icon-only :icon="PlusIcon" :aria-label="`Додати: ${product.name}`"
                title="Вибрати товар" :disabled="busy" @click="choose(product)" />
            </template>
          </InventoryProductCard>
        </div>
        <div v-if="total > 10" class="flex items-center justify-between gap-2">
          <BaseButton variant="secondary" class="min-h-11" :disabled="busy || page <= 1" @click="find(page - 1)"><ChevronLeftIcon class="h-4 w-4" aria-hidden="true" />Назад</BaseButton>
          <span class="text-sm">{{ page }} / {{ Math.ceil(total / 10) }}</span>
          <BaseButton variant="secondary" class="min-h-11" :disabled="busy || page * 10 >= total" @click="find(page + 1)">Далі<ChevronRightIcon class="h-4 w-4" aria-hidden="true" /></BaseButton>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
