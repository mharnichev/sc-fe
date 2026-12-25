<script setup lang="ts">
import { canManageCatalog } from '~/utils/catalogAccess'
import { MagnifyingGlassIcon, CheckIcon, LinkIcon, PlusIcon, ArrowPathIcon, PencilSquareIcon, TagIcon, CubeIcon, BanknotesIcon, ChevronLeftIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { InventoryProduct, InventoryProductCreate } from '~/types/inventory'
import { createInventoryIdempotencyKey, inventoryApiErrorMessage, isDefiniteInventoryRejection } from '~/utils/inventory'

const props = defineProps<{
  receiving?: boolean
  disabled?: boolean
  initialBarcode?: string
  showSelected?: boolean
}>()
const emit = defineEmits<{ select: [product: InventoryProduct, repeat?: boolean], clear: [], 'dirty-change': [dirty: boolean], 'busy-change': [busy: boolean] }>()
const api = useBackofficeApi()
const barcode = ref(props.receiving ? '' : props.initialBarcode || '')
const unknownCode = ref(props.receiving ? props.initialBarcode || '' : '')
const selected = ref<InventoryProduct | null>(null)
const confirmedProductId = ref<number | null>(null)
const binding = ref<InventoryProduct | null>(null)
const search = ref('')
const results = ref<InventoryProduct[]>([])
const page = ref(1)
const total = ref(0)
const searched = ref(false)
const busy = ref(false)
const error = ref('')
const createOpen = ref(false)
const name = ref('')
const sku = ref('')
const packageSize = ref('')
const price = ref('0.00')
const pending = ref<{ key: string, payload: InventoryProductCreate, uncertain?: boolean } | null>(null)
const formSnapshot = () => JSON.stringify([
  barcode.value, search.value, unknownCode.value, binding.value?.id || null,
  createOpen.value ? [name.value, sku.value, packageSize.value, price.value] : null,
])
const savedForm = JSON.stringify(['', '', '', null, null])
watch(() => Boolean(pending.value) || formSnapshot() !== savedForm, dirty => emit('dirty-change', dirty), { immediate: true })
watch(busy, value => emit('busy-change', value), { immediate: true })
const auth = useAuthStore()
const catalogEditable = computed(() => canManageCatalog(auth.user))
const ownerId = auth.user?.id
const storageKey = () => `backoffice:inventory:pending-product-create:${ownerId || 'unknown'}`
const locked = computed(() => Boolean(props.disabled || busy.value || (catalogEditable.value && pending.value) || auth.user?.id !== ownerId))
let generation = 0
const status = (cause: unknown) => {
  const value = cause as { status?: number, statusCode?: number, response?: { status?: number } }
  return value?.response?.status ?? value?.statusCode ?? value?.status
}
const persist = () => {
  try {
    if (pending.value) localStorage.setItem(storageKey(), JSON.stringify(pending.value))
    else localStorage.removeItem(storageKey())
    return true
  }
  catch { error.value = 'Не вдалося зберегти повтор запиту. Створення заблоковано; перевірте доступність сховища браузера.'; return false }
}
const choose = (product: InventoryProduct, repeat = false) => {
  if (props.receiving) {
    results.value = []
    total.value = 0
    searched.value = false
    search.value = ''
    barcode.value = ''
    error.value = ''
  }
  confirmedProductId.value = product.id
  selected.value = product; binding.value = null; unknownCode.value = ''; createOpen.value = false
  emit('select', product, repeat)
}
const clear = () => {
  if (locked.value) return
  confirmedProductId.value = null
  generation++; barcode.value = ''; selected.value = null; binding.value = null; unknownCode.value = ''; results.value = []; searched.value = false; search.value = ''; error.value = ''; createOpen.value = false
  emit('clear')
}
const scan = async (code: string) => {
  if (locked.value || !code.trim() || code.length > 64) return
  const request = ++generation
  const previousId = selected.value?.id
  confirmedProductId.value = null
  busy.value = true; error.value = ''; selected.value = null; binding.value = null; unknownCode.value = ''; results.value = []; searched.value = false; createOpen.value = false
  emit('clear')
  try { const product = await api.lookupInventoryProductByBarcode(code); if (request === generation) choose(product, previousId === product.id) }
  catch (cause) { if (request === generation) { if (status(cause) === 404) unknownCode.value = code; else { barcode.value = code; error.value = inventoryApiErrorMessage(cause) } } }
  finally { if (request === generation) busy.value = false }
}
const find = async (nextPage = 1) => {
  if (locked.value) return
  const request = ++generation
  busy.value = true; error.value = ''; binding.value = null
  try {
    const response = await api.getInventoryStock(nextPage, 10, { search: search.value })
    if (request === generation) { results.value = response.items; total.value = response.total; page.value = nextPage; searched.value = true }
  }
  catch (cause) { if (request === generation) error.value = inventoryApiErrorMessage(cause) }
  finally { if (request === generation) busy.value = false }
}
const pick = (product: InventoryProduct) => {
  if (locked.value) return
  if (unknownCode.value && catalogEditable.value) binding.value = product
  else choose(product)
}
const refreshConflict = async (code: string, productId?: number) => {
  try {
    const product = await api.lookupInventoryProductByBarcode(code)
    selected.value = product; results.value = [product]; total.value = 1
  }
  catch { /* Keep the original conflict visible if the code is still unbound. */ }
  if (productId) {
    try {
      const response = await api.getInventoryStock(1, 100, { search: binding.value?.sku || binding.value?.name || '' })
      binding.value = response.items.find(product => product.id === productId) || null
    }
    catch { binding.value = null }
  }
}
const bind = async () => {
  if (!catalogEditable.value || locked.value || !binding.value || !unknownCode.value) return
  const productId = binding.value.id; const code = unknownCode.value
  busy.value = true; error.value = ''
  try { choose(await api.bindInventoryBarcode(productId, code)) }
  catch (cause) { error.value = inventoryApiErrorMessage(cause); if (status(cause) === 409) await refreshConflict(code, productId) }
  finally { busy.value = false }
}
const create = async () => {
  if (!catalogEditable.value || busy.value || props.disabled || auth.user?.id !== ownerId) return
  if (!pending.value) {
    if (!unknownCode.value || name.value.trim().length < 2 || !/^\d{1,10}(\.\d{1,2})?$/.test(price.value)) { error.value = 'Вкажіть назву (від 2 символів) і коректну ціну продажу.'; return }
    pending.value = { key: createInventoryIdempotencyKey(), payload: Object.freeze({ name: name.value.trim(), barcode: unknownCode.value, sku: sku.value.trim() || null, package_size: packageSize.value.trim() || null, price: price.value }) }
  }
  if (!persist()) return
  busy.value = true; error.value = ''
  const request = pending.value
  const previouslyUncertain = Boolean(request.uncertain)
  request.uncertain = true
  if (!persist()) { busy.value = false; return }
  try {
    const product = await api.createInventoryProduct(request.payload, request.key)
    pending.value = null; persist(); choose(product)
  }
  catch (cause) {
    error.value = inventoryApiErrorMessage(cause)
    if (!previouslyUncertain && isDefiniteInventoryRejection(cause)) { pending.value = null; persist() }
    else if (status(cause) === 409) {
      await refreshConflict(request.payload.barcode)
      if (!selected.value && request.payload.sku) {
        try {
          const response = await api.getInventoryStock(1, 10, { search: request.payload.sku })
          results.value = response.items; total.value = response.total; page.value = 1; searched.value = true
        }
        catch { /* Original conflict remains visible. */ }
      }
      if (!previouslyUncertain || selected.value?.barcode === request.payload.barcode) { pending.value = null; persist(); createOpen.value = false }
    }
  }
  finally { busy.value = false }
}
onMounted(() => {
  if (!catalogEditable.value) return
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey()) || 'null')
    if (saved && typeof saved.key === 'string' && saved.key.length > 0 && saved.key.length <= 128 && typeof saved.payload?.name === 'string' && typeof saved.payload?.barcode === 'string' && saved.payload.barcode.trim() && saved.payload.barcode.length <= 64 && saved.payload.name.trim().length >= 2 && saved.payload.name.length <= 255 && typeof saved.payload.price === 'string' && /^\d{1,10}(\.\d{1,2})?$/.test(saved.payload.price) && Object.keys(saved.payload).every(key => ['name', 'barcode', 'sku', 'package_size', 'price'].includes(key))) {
      pending.value = { key: saved.key, payload: Object.freeze(saved.payload), uncertain: Boolean(saved.uncertain) }; unknownCode.value = saved.payload.barcode; createOpen.value = true
    }
  }
  catch { error.value = 'Не вдалося відновити незавершений запит створення.' }
})
watch(() => props.initialBarcode, value => {
  if (!value || locked.value) return
  if (props.receiving) unknownCode.value = value
  else barcode.value = value
})
</script>

<template>
  <section v-if="!receiving || unknownCode || error" class="space-y-4">
    <InventoryBarcodeInput v-if="!receiving" v-model="barcode" :disabled="locked" :loading="busy" :match="selected" :not-found="Boolean(unknownCode)" :show-not-found="false" @submit="scan" @clear="clear" />
    <div v-if="receiving && unknownCode" class="flex items-center justify-between gap-2">
      <span class="break-all text-sm text-ui-secondary">{{ unknownCode || (total ? `Знайдено · ${total}` : '') }}</span>
      <BaseButton variant="ghost" class="min-h-11" @click="clear" :disabled="locked" :icon="ArrowPathIcon">Скинути</BaseButton>
    </div>
    <p v-if="unknownCode" class="rounded-xl bg-ui-subtle p-3 text-sm text-ui-primary">Штрихкод не знайдено. {{ catalogEditable ? 'Знайдіть товар за назвою, щоб прив’язати код.' : 'Знайдіть і виберіть наявний товар за назвою або артикулом.' }}<br>Код: <strong class="whitespace-pre-wrap break-all">{{ unknownCode }}</strong></p>
    <p v-if="error" role="alert" class="text-sm text-ui-danger">{{ error }}</p>
    <InventoryProductCard v-if="selected && showSelected !== false" :product="selected">
      <BaseButton variant="secondary" class="min-h-11" v-if="unknownCode" type="button" :disabled="locked" @click="choose(selected)" :icon="CheckIcon">Вибрати знайдений товар</BaseButton>
    </InventoryProductCard>
    <BaseFindGoodField v-if="!receiving || unknownCode"
      v-model="search"
      label="Назва або артикул"
      hint="Шукаємо лише у вашій базі товарів."
      placeholder="Наприклад, шампунь або SKU"
      :maxlength="255"
      :disabled="locked"
      :loading="busy"
      :show-scan="false"
      show-submit
      submit-label="Пошук"
      @submit="find(1)"
    />
    <div v-for="product in results" :key="product.id" class="space-y-2 rounded-xl p-2" :class="confirmedProductId === product.id ? 'inventory-picker-selected' : 'bg-ui-subtle'">
      <p v-if="confirmedProductId === product.id" role="status" class="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-ui-primary"><CheckIcon class="h-5 w-5" aria-hidden="true" />Товар вибрано · заповніть кількість і закупівлю нижче</p>
      <InventoryProductCard v-if="receiving" :product="product" compact :show-stock="false" :framed="false">
        <p v-if="product.sku || product.package_size" class="break-words text-xs text-ui-secondary">
          {{ [product.sku, product.package_size].filter(Boolean).join(' · ') }}
        </p>
        <template #actions>
          <BaseButton variant="info" icon-only size="lg" :icon="unknownCode && catalogEditable ? LinkIcon : PlusIcon"
            :disabled="locked" :aria-label="unknownCode && catalogEditable ? 'Прив’язати цей товар' : 'Вибрати цей товар'"
            @click="pick(product)" />
        </template>
      </InventoryProductCard>
      <InventoryProductCard v-else :product="product" :framed="false"><template #actions><BaseButton :variant="confirmedProductId === product.id ? 'primary' : 'secondary'" :aria-pressed="confirmedProductId === product.id" class="min-h-11 w-full" type="button" :disabled="locked" @click="pick(product)"><component :is="unknownCode && catalogEditable ? LinkIcon : CheckIcon" class="h-4 w-4 shrink-0" aria-hidden="true" />{{ unknownCode && catalogEditable ? 'Прив’язати цей товар' : confirmedProductId === product.id ? 'Вибрано ✓' : 'Вибрати цей товар' }}</BaseButton></template></InventoryProductCard>
    </div>
    <p v-if="searched && !results.length" class="text-sm text-ui-secondary">Товари не знайдено.</p>
    <div v-if="total > 10" class="flex items-center justify-between gap-2">
      <BaseButton variant="secondary" class="min-h-11" type="button" :disabled="locked || page <= 1" @click="find(page - 1)" :icon="ChevronLeftIcon">Назад</BaseButton>
      <span class="text-sm">{{ page }} / {{ Math.ceil(total / 10) }}</span>
      <BaseButton variant="secondary" class="min-h-11" type="button" :disabled="locked || page * 10 >= total" @click="find(page + 1)">Далі<ChevronRightIcon class="h-4 w-4" aria-hidden="true" /></BaseButton>
    </div>
    <BaseCard v-if="binding && catalogEditable" padding="sm" variant="subtle" class="space-y-3">
      <div class="flex items-center gap-1"><p class="font-semibold">Підтвердьте прив’язку</p><BaseFieldHelp label="Прив’язка штрихкоду" text="Прив’язка не змінює залишки. Інший наявний штрихкод замінити тут неможливо." /></div>
      <InventoryProductCard :product="binding" />
      <p v-if="binding.barcode && binding.barcode !== unknownCode" role="alert" class="text-sm text-ui-danger">Цей товар уже має інший штрихкод. Виберіть інший товар; наявний код не можна замінити тут.</p>
      <p class="whitespace-pre-wrap break-all">Новий код: {{ unknownCode }}</p>
      <BaseButton variant="primary" class="min-h-11 w-full" type="button" :disabled="locked || Boolean(binding.barcode && binding.barcode !== unknownCode)" @click="bind"><LinkIcon class="h-5 w-5 shrink-0" aria-hidden="true" />Підтвердити прив’язку / повторити</BaseButton>
      <BaseButton variant="secondary" class="min-h-11" type="button" :disabled="locked" @click="binding = null" :icon="XMarkIcon">Скасувати</BaseButton>
    </BaseCard>
    <BaseButton variant="secondary" class="min-h-11" v-if="catalogEditable && unknownCode && searched && !createOpen" type="button" :disabled="locked" @click="createOpen = true"><PlusIcon class="h-5 w-5 shrink-0" aria-hidden="true" />Немає відповідного товару — створити картку</BaseButton>
    <form v-if="createOpen && catalogEditable" class="space-y-3 rounded-2xl border border-ui p-4" @submit.prevent="create">
      <div class="flex items-center gap-1"><p class="font-semibold">Новий товар</p><BaseFieldHelp label="Створення картки товару" text="Картка створюється прихованою, з нульовим залишком. Закупівельну ціну вкажіть у прийманні." /></div>
      <p class="whitespace-pre-wrap break-all text-sm">Штрихкод: {{ pending?.payload.barcode || unknownCode }}</p>
      <template v-if="!pending">
        <BaseInput v-model="name" label="Коротка назва" hint="Назва, за якою майстер впізнає товар." required minlength="2" maxlength="255" :disabled="busy || disabled"><template #icon><PencilSquareIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template></BaseInput>
        <BaseInput v-model="sku" label="Артикул (необов’язково)" hint="Внутрішній код товару або код постачальника." maxlength="100" :disabled="busy || disabled"><template #icon><TagIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template></BaseInput>
        <BaseInput v-model="packageSize" label="Об’єм / упаковка (необов’язково)" hint="Наприклад: 250 мл, 100 г або 1 шт." maxlength="64" :disabled="busy || disabled"><template #icon><CubeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template></BaseInput>
        <BaseInput v-model="price" label="Ціна продажу, грн" hint="Ціна для покупця. Закупівельну вартість вкажіть у прийманні." inputmode="decimal" required :disabled="busy || disabled"><template #icon><BanknotesIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template></BaseInput>
      </template>
      <p v-else class="text-sm">Незавершений запит: {{ pending.payload.name }} · {{ pending.payload.sku || 'без артикула' }} · {{ pending.payload.package_size || 'без упаковки' }} · {{ pending.payload.price }} грн. Повтор використовує ті самі дані та ключ.</p>
      <BaseButton variant="primary" class="min-h-11 w-full" type="submit" :loading="busy" :disabled="busy || disabled"><component :is="pending ? ArrowPathIcon : PlusIcon" class="h-5 w-5 shrink-0" aria-hidden="true" />{{ pending ? 'Повторити незавершений запит' : 'Створити товар' }}</BaseButton>
      <BaseButton variant="secondary" class="min-h-11" v-if="!pending" type="button" :disabled="busy || disabled" @click="createOpen = false" :icon="XMarkIcon">Скасувати</BaseButton>
    </form>
  </section>
</template>

<style scoped>
.inventory-picker-selected { background: var(--bo-success-surface); box-shadow: inset 4px 0 0 var(--bo-success-text); }
</style>
