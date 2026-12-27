<script setup lang="ts">
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronDownIcon, ArchiveBoxArrowDownIcon, ArrowPathIcon, ClockIcon, EyeIcon, QueueListIcon, ShoppingBagIcon } from '@heroicons/vue/24/outline'
import PosSaleSearch from '~/components/pos/PosSaleSearch.vue'
import PosSaleHistory from '~/components/pos/PosSaleHistory.vue'
import AdminProductSales from '~/pages/admin/product-sales.vue'
import PosSaleCart from '~/components/pos/PosSaleCart.vue'
import type { PosCartQuote, PosCheckout, PosOffer, PosSaleSummary } from '~/types/posSale'
import PosSaleCheckout from '~/components/pos/PosSaleCheckout.vue'
import { posCanAddOffer, posExpiredClosure, posMoney } from '~/composables/usePosSale'
const sale = usePosSale()
const api = useApi({ logoutOnUnauthorized: false })
const auth = useAuthStore()
const { isBarber } = useBackofficeAccess()
const canViewOwnHistory = computed(() => auth.isAuthenticated && !!auth.user?.is_active
  && (auth.user.is_superuser || (auth.user.can_record_sales === true && auth.user.can_accept_qr_payments === true)))
const heading = ref<HTMLElement | null>(null)
const searchPanel = ref<InstanceType<typeof PosSaleSearch> | null>(null)
const tab = ref<string | number>('sell')
const toast = useBaseToastNotification()
watch(sale.searchError, message => {
  if (message && tab.value === 'sell') toast.error(message, { id: 'pos-product-search-error' })
})
const checkoutOpen = ref(false)
const hasCurrent = computed(() => !!(sale.checkout.value || sale.saved.value || sale.otherSelection.value))
const adminHistory = computed(() => !!auth.user?.is_active && auth.user.is_superuser && sale.capabilities.value?.can_view_admin_sales === true)
const historyResumeError = ref('')
const tabs = computed(() => [
  { value: 'sell', label: 'Продати', icon: ShoppingBagIcon },
  { value: 'open', label: 'Відкриті', icon: QueueListIcon },
  { value: 'history', label: adminHistory.value ? 'Історія' : 'Мої продажі', icon: ClockIcon },
])
type OpenSale = (typeof sale.activeSales.value)[number]
type RecentProduct = Pick<PosCheckout['items'][number], 'product_id' | 'name' | 'sku'>
const recent = ref<RecentProduct[]>([])
const recentKey = computed(() => sale.access.value && auth.user?.id ? `sc-pos:recent:v1:${auth.user.id}` : '')
watch(recentKey, key => {
  recent.value = []
  if (!key || !import.meta.client) return
  try {
    const items = JSON.parse(sessionStorage.getItem(key) || '[]')
    if (Array.isArray(items)) recent.value = items.filter(item =>
      Number.isSafeInteger(item?.product_id) && item.product_id > 0 && typeof item.name === 'string'
      && (item.sku === null || typeof item.sku === 'string')).slice(0, 4)
  } catch { /* Recent products are optional. */ }
}, { immediate: true, flush: 'sync' })
watch(sale.checkout, checkout => {
  if (!recentKey.value || checkout?.status !== 'completed' || checkout.handover.status !== 'handed_over') return
  const items = [...checkout.items, ...recent.value]
  recent.value = items.filter((item, i) => items.findIndex(other => other.product_id === item.product_id) === i)
    .slice(0, 4).map(({ product_id, name, sku }) => ({ product_id, name, sku }))
  try { sessionStorage.setItem(recentKey.value, JSON.stringify(recent.value)) } catch { /* Keep in memory. */ }
})
const openPending = computed(() => paying.value || sale.busy.value || sale.loading.value)
const openIssue = ref('')
const reviewOrder = shallowRef<OpenSale | null>(null)
const reviewDetail = shallowRef<PosCheckout | null>(null)
const reviewBusy = ref(false)
const reviewError = ref('')
const reviewFromSearch = ref(false)
const reviewCloseMode = ref(false)
const reviewHeading = ref<HTMLElement | null>(null)
const closedCheckoutId = ref<string | null>(null)
const salesByProduct = computed(() => {
  const byProduct: Record<number, OpenSale[]> = {}
  const seen = new Set<string>()
  for (const item of sale.searchActiveSales.value ?? sale.activeSales.value) {
    if (seen.has(item.checkout_id)) continue
    seen.add(item.checkout_id)
    for (const id of new Set(item.product_ids)) (byProduct[id] ??= []).push(item)
  }
  return byProduct
})
const canReviewClose = (item: OpenSale) => item.can_close === true
  && (item.payment_status === 'pending' || item.payment_status === 'expired')

const openStatuses = {
  prepared: { text: 'Рахунок готується', tone: 'neutral' },
  creating_invoice: { text: 'Рахунок готується', tone: 'info' },
  awaiting_payment: { text: 'Очікує оплати', tone: 'warning' },
  payment_processing: { text: 'Оплата перевіряється', tone: 'info' },
  paid_receipt_pending: { text: 'Оплачено · очікуємо чек', tone: 'info' },
  ready_to_handover: { text: 'Оплата та чек підтверджені', tone: 'success' },
  completed: { text: 'Завершено', tone: 'success' },
  requires_review: { text: 'Потрібна перевірка', tone: 'warning' },
} as const
const isSelected = (item: OpenSale) => item.checkout_id === (sale.checkout.value?.checkout_id
  || sale.saved.value?.checkout_id || sale.otherSelection.value?.checkout_id)
const reviewCheckout = computed(() => {
  const detail = reviewDetail.value, live = sale.checkout.value
  if (!detail || !live || live.checkout_id !== detail.checkout_id || live.intent_id !== detail.intent_id
    || live.revision < detail.revision || detail.order_status === 'cancelled') return detail
  return live
})
const reviewControls = computed(() => !!reviewCheckout.value && reviewCheckout.value === sale.checkout.value)
const reviewHasOtherSelection = computed(() => hasCurrent.value && !!reviewOrder.value && !isSelected(reviewOrder.value))
const reviewDate = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Kyiv' })
async function activateReview() {
  const selected = reviewOrder.value
  if (!selected || openPending.value || !sale.access.value || reviewBusy.value || reviewHasOtherSelection.value) return
  openIssue.value = ''
  if (!hasCurrent.value) await sale.resumeActive(selected)
  else if (sale.checkout.value) await sale.readSaved()
  else if (sale.saved.value) await sale.readSelection()
  else await sale.openOtherSelection()
  if (reviewOrder.value !== selected) return
  if (!reviewControls.value) {
    openIssue.value = sale.error.value || 'Не вдалося відновити цей продаж. Перечитайте його стан.'
    return
  }
  await nextTick()
  reviewHeading.value?.focus({ preventScroll: true })
}
async function deferFromReview() {
  if (!await deferSale()) return false
  await closeReview()
  tab.value = 'sell'
  await nextTick()
  heading.value?.focus()
  return true
}
async function handoverFromReview() {
  await sale.handover()
  await nextTick()
  reviewHeading.value?.focus({ preventScroll: true })
}
async function startNewFromReview() {
  await startNewSale()
  if (hasCurrent.value || !sale.access.value) return
  await closeReview()
  tab.value = 'sell'
  await nextTick()
  heading.value?.focus()
}
async function readCloseDetail(id: number) {
  const selected = reviewOrder.value, actor = auth.user?.id, session = auth.sessionRevision
  if (!sale.access.value || reviewBusy.value || !selected || selected.order_id !== id) return null
  reviewBusy.value = true
  reviewError.value = ''
  const current = () => reviewOrder.value === selected && actor === auth.user?.id && session === auth.sessionRevision && sale.access.value
  try {
    const result = await api<PosCheckout>(`/backoffice/pos/checkouts/${selected.checkout_id}`, { retry: 0, cache: 'no-store' })
    if (!current()) return null
    if (result.order_id !== id || result.checkout_id !== selected.checkout_id || result.employee.user_id !== actor || (selected.intent_id && result.intent_id !== selected.intent_id)) throw new Error('invalid sale detail')
    if (revisionIsStale(result)) throw new Error('stale sale detail')
    reviewDetail.value = result
    if (result.order_status === 'cancelled' && isSelected(selected)) closedCheckoutId.value = selected.checkout_id
    return result
  } catch {
    if (current()) reviewError.value = 'Не вдалося завантажити деталі продажу. Перечитайте його стан.'
    return null
  } finally { if (current()) reviewBusy.value = false }
}
function revisionIsStale(result: PosCheckout) {
  return !Number.isSafeInteger(result.revision) || result.revision < (reviewDetail.value?.revision ?? reviewOrder.value?.revision ?? 1)
}
function openReview(item: OpenSale, closeMode = false, fromSearch = false) {
  if (!sale.access.value || openPending.value || (closeMode && !canReviewClose(item))) return
  openIssue.value = ''
  reviewCloseMode.value = closeMode
  reviewFromSearch.value = fromSearch
  reviewDetail.value = null
  reviewOrder.value = item
  void readCloseDetail(item.order_id)
}
function closeSearchSale(productId: number, checkoutId: string) {
  const item = salesByProduct.value[productId]?.find(sale => sale.checkout_id === checkoutId)
  if (item) openReview(item, true, true)
}
async function closeReview() {
  const closed = reviewDetail.value?.order_status === 'cancelled' ? reviewDetail.value : null
  const wasSelected = !!closed && !!reviewOrder.value && isSelected(reviewOrder.value)
  const session = auth.sessionRevision, actor = auth.user?.id
  reviewFromSearch.value = false
  reviewOrder.value = reviewDetail.value = null
  reviewError.value = ''
  openIssue.value = ''
  reviewBusy.value = false
  if (!closed) return
  await sale.reconcileClosedActive(closed)
  if (session !== auth.sessionRevision || actor !== auth.user?.id || !sale.access.value) return
  if (deferredNotice.value === closed.order_id) deferredNotice.value = null
  if (wasSelected && sale.checkout.value?.checkout_id === closed.checkout_id && posExpiredClosure(closed)) {
    await sale.startNew()
    if (session !== auth.sessionRevision || actor !== auth.user?.id || !sale.access.value) return
  }
  void sale.refreshActive()
  if (!checkoutOpen.value) {
    await nextTick()
    searchPanel.value?.refresh()
  }
}
watch(tab, () => {
  openIssue.value = ''
  historyResumeError.value = ''
})
watch([tab, sale.access], ([value, allowed]) => {
  if (value === 'open' && allowed) void sale.refreshActive()
})
watch([() => sale.checkout.value?.checkout_id, () => sale.checkout.value?.order_status], ([id]) => {
  if (id) void sale.refreshActive()
})
watch([() => auth.user?.id, () => auth.sessionRevision], () => {
  closedCheckoutId.value = null
  reviewFromSearch.value = false
  reviewOrder.value = reviewDetail.value = null
  reviewError.value = ''
  reviewBusy.value = false
}, { flush: 'sync' })

const deferredNotice = ref<number | null>(null)
async function openCurrentSale() {
  if (openPending.value) return
  if (!hasCurrent.value && sale.activeSales.value[0]) await sale.resumeActive(sale.activeSales.value[0])
  checkoutOpen.value = hasCurrent.value
}
async function deferSale() {
  const id = sale.checkout.value?.order_id
  if (!id || !await sale.deferCurrent()) return false
  deferredNotice.value = id
  checkoutOpen.value = false
  void sale.refreshActive()
  await nextTick()
  heading.value?.focus()
  return true
}
async function startNewSale() {
  await sale.startNew()
  if (hasCurrent.value || !sale.access.value) return
  checkoutOpen.value = false
  await nextTick()
  heading.value?.focus()
}
async function verifySavedSale() {
  checkoutOpen.value = true
  await sale.openOtherSelection()
  if (!sale.checkout.value && !sale.saved.value && !sale.otherSelection.value && sale.access.value) {
    await nextTick()
    searchPanel.value?.refresh()
  }
}
async function showSell() {
  tab.value = 'sell'
  checkoutOpen.value = true
  await nextTick()
  heading.value?.focus()
}
async function resumeHistory(entry: PosSaleSummary) {
  historyResumeError.value = ''
  if (!entry.checkout_id || !entry.intent_id) return
  if (sale.checkout.value?.checkout_id !== entry.checkout_id) {
    if (rows.value.length) return
    await sale.resumeActive({ checkout_id: entry.checkout_id, intent_id: entry.intent_id, employee: entry.employee, order_id: entry.order_id })
  }
  if (sale.checkout.value?.checkout_id === entry.checkout_id) await showSell()
  else historyResumeError.value = sale.error.value || 'Не вдалося відкрити продаж. Перечитайте його стан.'
}
watch(() => auth.user?.id, () => { deferredNotice.value = null; tab.value = 'sell'; checkoutOpen.value = false })
const rows = ref<{ offer: PosOffer; quantity: number }[]>([])
const quantities = computed(() => Object.fromEntries(rows.value.map(row => [row.offer.id, row.quantity])))
const quote = shallowRef<PosCartQuote | null>(null)
const quoteBusy = ref(false)
const quoteError = ref('')
const retry = ref(0)
const paying = ref(false)
const cash = ref(false)
watch(() => auth.user?.id, () => { cash.value = false })
let submittedDraftIntent: string | undefined
const request = computed(() => ({
  items: rows.value.map(({ offer, quantity }) => ({ product_id: offer.id, quantity })),
  promo_code: null,
  promotion_id: null,
}))
const canEditCart = computed(() => sale.canQuoteCart.value && !openPending.value)
const canPay = computed(() => !!quote.value && canEditCart.value && (cash.value ? sale.cashAllowed.value : sale.allowed.value)
  && (!hasCurrent.value || sale.canStartSeparate(request.value)))
watch([() => auth.user?.id, () => auth.sessionRevision], clearCart, { flush: 'sync' })
watch(() => sale.checkout.value?.intent_id, intentId => {
  if (intentId && intentId === submittedDraftIntent) clearCart()
}, { flush: 'sync' })

function clearCart() {
  submittedDraftIntent = undefined
  rows.value = []
}
function showCatalog() {
  // A pending submission already owns these items in the durable sale journal.
  if (submittedDraftIntent && sale.saved.value?.body.intent_id === submittedDraftIntent) clearCart()
  checkoutOpen.value = false
}
function canAdd(offer: PosOffer) {
  const limits = sale.cartLimits.value
  if (!canEditCart.value || !limits || !posCanAddOffer(offer)) return false
  if (isBarber.value && offer.barbershop_price == null) return false
  const quantity = quantities.value[offer.id] ?? 0
  return (quantity > 0 || rows.value.length < limits.max_items)
    && quantity < Math.min(offer.available_quantity, limits.max_quantity)
}
function add(offer: PosOffer) {
  if (!canAdd(offer)) return
  const row = rows.value.find(item => item.offer.id === offer.id)
  if (row) {
    row.offer = offer
    row.quantity++
  } else rows.value.push({ offer, quantity: 1 })
}
function setQuantity(id: number, quantity: number) {
  if (!canEditCart.value || !Number.isSafeInteger(quantity) || quantity < 0) return
  const index = rows.value.findIndex(row => row.offer.id === id)
  if (index < 0) return
  if (quantity === 0) {
    rows.value.splice(index, 1)
  } else {
    const row = rows.value[index]
    if (row) row.quantity = Math.min(quantity, row.offer.available_quantity, sale.cartLimits.value?.max_quantity || 1)
  }
}
const quoteErrors: Record<string, string> = {
  unsupported_zero_total_pos: 'Для оплати mono кожна позиція має коштувати більше нуля.',
  out_of_stock: 'Змінилися залишки товарів. Перевірте кількість у кошику.',
  product_unavailable: 'Товар недоступний. Перевірте кошик.',
  master_mono_basket_invalid: 'У кошику є товар, який mono не може додати до рахунку. Перевірте склад кошика.',
}
watch([request, retry, sale.canQuoteCart, hasCurrent], ([cart, , canQuote], _, onCleanup) => {
  quote.value = null
  quoteBusy.value = false
  quoteError.value = ''
  if (!cart.items.length || !canQuote) return
  quoteBusy.value = true
  let current = true
  const timer = setTimeout(async () => {
    try {
      const result = await sale.getCartQuote(cart)
      if (current) quote.value = result
    } catch (cause) {
      if (!current) return
      const code = (cause as { data?: { detail?: { code?: string } } })?.data?.detail?.code
      quoteError.value = quoteErrors[code ?? ''] ?? 'Не вдалося розрахувати кошик. Спробуйте ще раз.'
    } finally {
      if (current) quoteBusy.value = false
    }
  }, 180)
  onCleanup(() => { current = false; clearTimeout(timer) })
}, { flush: 'sync' })

async function pay() {
  if (!canPay.value || !quote.value) return
  paying.value = true
  try {
    await sale.startCart(request.value, quote.value, Object.fromEntries(rows.value.map(row => [row.offer.id, row.offer.name])), {
      cash: cash.value,
      separate: sale.canStartSeparate(request.value),
      onSubmitted: intentId => {
        submittedDraftIntent = intentId
        checkoutOpen.value = true
      },
    })
  }
  finally { paying.value = false }
}
const ReviewDialog = useCommerceDialog('pos.review')
const ReviewContent = ReviewDialog.Content
</script>
<template>
  <div class="pos-sale mx-auto max-w-xl space-y-4 sm:space-y-6">
    <header :class="{ 'sr-only': checkoutOpen && tab === 'sell' }" class="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div>
        <p class="ui-eyebrow hidden text-xs uppercase tracking-[0.2em] sm:block">Продаж у салоні</p>
        <h1 ref="heading" tabindex="-1" class="flex items-center gap-2 text-2xl font-semibold sm:mt-1 sm:text-3xl"><ShoppingBagIcon class="h-6 w-6 shrink-0 text-ui-secondary" aria-hidden="true" />Продати товар</h1>
      </div>
    </header>
    <BaseTabs v-model="tab" :tabs="tabs" aria-label="Продажі у салоні" list-class="!grid grid-cols-3" tab-class="!min-w-0 flex-col !gap-0.5 !px-2 !py-1.5 sm:flex-row sm:!gap-2 sm:!py-2">
      <template #tab="{ tab: option }">
        <span class="order-2 sm:order-1">{{ option.label }}</span>
        <span class="flex min-h-7 items-center gap-1 sm:contents">
          <component :is="option.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
          <BaseBadge v-if="option.value === 'open' && sale.active.value.total > 0" tone="warning" size="sm" class="shrink-0 motion-safe:animate-pulse sm:order-2" style="color: var(--bo-warning-text) !important">
            {{ sale.active.value.total }}
          </BaseBadge>
        </span>
      </template>
      <template #default="{ panelId, tabId }">
        <div :id="panelId" role="tabpanel" :aria-labelledby="tabId" class="mt-2.5">
          <div v-show="tab === 'sell'" class="space-y-4">
    <BaseButton v-if="(hasCurrent || sale.activeSales.value.length) && !checkoutOpen" variant="neutral" size="lg" block class="!justify-between" :disabled="openPending" @click="openCurrentSale">
      <span class="flex items-center gap-2"><ClockIcon class="h-4 w-4" aria-hidden="true" />Поточний продаж</span><span>· Відкрити</span>
    </BaseButton>
    <template v-if="checkoutOpen && hasCurrent">
    <BaseButton variant="ghost" size="lg" @click="showCatalog"><ArrowLeftIcon class="h-4 w-4 shrink-0" aria-hidden="true" />До пошуку товарів</BaseButton>
    <BaseLoader v-if="sale.loading.value && !sale.checkout.value" label="Відновлюємо стан продажу" />
    <PosSaleCheckout
      v-else-if="sale.checkout.value" :key="sale.checkout.value.checkout_id"
      :checkout="sale.checkout.value"
      :payment-url="sale.checkout.value.checkout_id === closedCheckoutId ? null : sale.paymentUrl.value"
      :can-start-new="sale.canStartNew.value" :start-new-issue="sale.startNewIssue.value"
      :automatic="sale.capabilities.value?.automatic_reconciliation_enabled === true"
      :busy="sale.busy.value || sale.loading.value"
      :can-handover="sale.canHandover.value" :can-read="sale.access.value"
      :can-verify-invoice="sale.canVerifyInvoice.value"
      :can-view-history="sale.capabilities.value?.can_view_admin_sales === true"
      :can-defer="sale.canDefer.value" :defer-sale="deferSale"
      :error="sale.error.value" :read-state="sale.readSaved"
      @handover="sale.handover" @refresh="sale.refresh" @resume="sale.resume"
      @verify-invoice="sale.verifyInvoice" @new-sale="startNewSale"
    />
    <BaseCard v-else-if="sale.priceQuote.value" as="section" padding="sm" class="space-y-4">
      <BaseBadge tone="warning" dot>Нова сума</BaseBadge>
      <h2 class="text-lg font-semibold">Розрахунок кошика змінився</h2>
      <p class="text-sm text-ui-secondary">Перевірте нові суми. Рахунок ще не створено.</p>
      <ul class="divide-y divide-ui">
        <li v-for="item in sale.priceQuote.value.items" :key="item.product_id" class="py-2 text-sm">
          <p class="break-words font-medium">{{ sale.saved.value?.itemNames?.[item.product_id] || `Товар #${item.product_id}` }}</p>
          <p class="text-ui-secondary">{{ item.quantity }} шт. × {{ posMoney(item.unit_minor) }}</p>
        </li>
      </ul>
      <BaseCard variant="subtle" padding="sm">
      <dl class="space-y-2 text-sm tabular-nums">
        <template v-if="sale.priceQuote.value.discount_minor > 0">
          <div class="flex justify-between gap-2"><dt>Сума товарів</dt><dd>{{ posMoney(sale.priceQuote.value.subtotal_minor) }}</dd></div>
          <div class="flex justify-between gap-2"><dt>Знижка</dt><dd>{{ posMoney(sale.priceQuote.value.discount_minor) }}</dd></div>
        </template>
        <div class="flex justify-between gap-2 font-semibold"><dt>До оплати</dt><dd>{{ posMoney(sale.priceQuote.value.amount_minor) }}</dd></div>
      </dl>
      </BaseCard>
      <BaseButton variant="primary" size="lg" block :loading="sale.busy.value" :disabled="!sale.canSubmit.value" @click="sale.confirmPrice"><CheckIcon class="h-4 w-4 shrink-0" aria-hidden="true" />{{ sale.savedCash.value ? 'Нову суму отримано готівкою, товар видано' : 'Погоджуюсь на нову суму' }}</BaseButton>
      <BaseNotice v-if="sale.error.value" role="alert" tone="danger">{{ sale.error.value }}</BaseNotice>
    </BaseCard>
    <BaseCard v-else-if="sale.priceOffer.value" class="space-y-4"><BaseBadge tone="warning" dot>Нова сума</BaseBadge><h2 class="text-lg font-semibold">Ціна товару змінилася</h2><p class="break-words">{{ sale.priceOffer.value.name }}</p><p class="text-sm text-ui-secondary">Було {{ posMoney(sale.saved.value?.offer?.amount_minor || 0) }}. Рахунок ще не створено.</p><p class="text-2xl font-semibold">Нова ціна: {{ posMoney(sale.priceOffer.value.amount_minor) }}</p><BaseButton variant="primary" size="lg" block :loading="sale.busy.value" :disabled="!sale.allowed.value" @click="sale.confirmPrice"><CheckIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Погоджуюсь на нову ціну</BaseButton><p class="text-xs text-ui-secondary">QR з’явиться лише після вашого підтвердження.</p><BaseNotice v-if="sale.error.value" role="alert" tone="danger">{{ sale.error.value }}</BaseNotice></BaseCard>
    <BaseCard v-else-if="sale.saved.value" as="section" class="space-y-3">
      <BaseLoader v-if="sale.busy.value" label="Готуємо QR цього продажу" label-class="font-medium text-ui-primary" />
      <template v-else>
        <h2 class="flex items-center gap-2 text-lg font-semibold">
          <ArrowPathIcon class="h-5 w-5" aria-hidden="true" />Поточний продаж
        </h2>
        <BaseNotice v-if="sale.error.value" tone="danger" role="alert">{{ sale.error.value }}</BaseNotice>
        <BaseNotice v-else role="status">
          Продаж збережено. {{ sale.saved.value.checkout_id ? 'Перечитайте його стан.' : 'Відновіть його, щоб перевірити той самий рахунок.' }}
        </BaseNotice>
        <BaseButton variant="primary" size="lg" block :disabled="!sale.access.value"
          @click="sale.saved.value.checkout_id ? sale.readSelection() : sale.recover()">
          <ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
          {{ sale.saved.value.checkout_id ? 'Оновити' : 'Відновити цей продаж' }}
        </BaseButton>
      </template>
    </BaseCard>
    <BaseCard v-else-if="sale.otherSelection.value" padding="sm" class="space-y-2">
      <p class="text-sm">Перевірте стан збереженого продажу.</p>
      <BaseButton variant="primary" size="lg" :disabled="sale.loading.value || !sale.access.value" @click="verifySavedSale"><ArrowRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Відкрити збережений продаж</BaseButton>
    </BaseCard>
    </template>
    <template v-else>
      <BaseNotice v-if="hasCurrent && (!sale.canDefer.value || (rows.length && !sale.canStartSeparate(request)))" role="status" tone="warning">
        {{ sale.canDefer.value
          ? 'Цей кошик збігається з поточним продажем. Відкрийте наявний рахунок або перевірте його закриття.'
          : 'Можна зібрати наступний кошик. Щоб перейти до оплати, спочатку перевірте або завершіть поточний продаж.' }}</BaseNotice>
      <BaseNotice v-if="sale.error.value && !hasCurrent && !rows.length" role="alert" tone="warning">{{ sale.error.value }}</BaseNotice>
      <BaseCard v-if="!sale.loading.value && !sale.access.value" class="space-y-3"><p role="status" class="text-sm">Продаж через mono зараз недоступний. Зверніться до адміністратора.</p><BaseButton variant="neutral" size="lg" @click="sale.init"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Перевірити доступність</BaseButton></BaseCard>
      <BaseNotice v-if="sale.access.value && !sale.allowed.value && !hasCurrent" role="status" tone="warning">{{ sale.cashAllowed.value ? 'Оплата карткою недоступна. Можна прийняти готівку.' : 'Оплата тимчасово недоступна. Товари можна додавати в кошик.' }}</BaseNotice>
      <BaseNotice v-if="deferredNotice" tone="info" role="status">Продаж #{{ deferredNotice }} відкладено. Можна додати товари для іншої покупки.</BaseNotice>
      <PosSaleSearch
        v-if="sale.access.value || sale.loading.value" ref="searchPanel"
        :recent="recent" :editable="canEditCart" :results="sale.offers.value" :loading="sale.searchBusy.value"
        :disabled="!sale.access.value || openPending" :can-add="canAdd"
        :quantities="quantities" :search-failed="!!sale.searchError.value" :open-sales="salesByProduct"
        @search="sale.search" @select="add" @quantity="setQuantity" @close-sale="closeSearchSale"
      />
      <BaseNotice v-if="sale.access.value && !sale.cartLimits.value" tone="warning" role="status">
        Розрахунок кошика тимчасово недоступний.
      </BaseNotice>
      <PosSaleCart
        v-if="sale.cartLimits.value" :rows="rows" :quote="quote"
        :max-quantity="sale.cartLimits.value.max_quantity" :busy="quoteBusy" :paying="paying"
        v-model:cash="cash" :cash-available="sale.cashAllowed.value" :can-pay="canPay" :editable="canEditCart" :error="quoteError || sale.error.value"
        @quantity="setQuantity" @retry="retry++" @pay="pay"
      />
    </template>
          </div>
          <section v-if="tab === 'open'" class="space-y-3" aria-label="Відкриті продажі">
            <BaseNotice v-if="!sale.access.value && !sale.loading.value" role="alert" tone="warning">Відкриті продажі недоступні. Перевірте права або стан підключення.</BaseNotice>
            <BaseNotice v-if="openIssue || sale.activeError.value || sale.error.value" role="alert" tone="warning">{{ openIssue || sale.activeError.value || sale.error.value }}</BaseNotice>
            <BaseButton v-if="sale.activeError.value" variant="neutral" size="lg" @click="sale.refreshActive()"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Оновити список</BaseButton>
            <BaseCard v-if="hasCurrent && !sale.activeSales.value.some(isSelected)" variant="subtle" padding="sm" class="space-y-2">
              <p class="text-sm">Є поточний продаж, стан якого потрібно перевірити.</p>
              <BaseButton variant="neutral" size="lg" :disabled="openPending" @click="tab = 'sell'; openCurrentSale()"><ArrowRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Відкрити поточний продаж</BaseButton>
            </BaseCard>
            <BaseEmptyState v-if="sale.access.value && !hasCurrent && !sale.activeSales.value.length && !sale.activeLoading.value && !sale.loading.value && !sale.activeError.value" compact title="Відкритих продажів немає" />
            <BaseCard v-for="item in sale.activePage.value" :key="item.checkout_id" as="article" padding="sm" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-sm font-semibold">Продаж #{{ item.order_id }}</h2>
                <BaseBadge :tone="openStatuses[item.status]?.tone || 'warning'">{{ openStatuses[item.status]?.text || 'Потрібна перевірка' }}</BaseBadge>
              </div>
              <p class="break-words text-sm text-ui-secondary">{{ item.products }} · {{ posMoney(item.amount_minor) }}</p>
              <span v-if="item.status === 'requires_review' && item.payment_status === 'paid'" class="text-sm font-medium">Оплачено · перевірте чек</span>
              <div class="grid gap-2" :class="{ 'grid-cols-2': sale.access.value && canReviewClose(item) }">
                <BaseButton variant="neutral" size="lg" block :disabled="openPending" :aria-label="`Деталі продажу #${item.order_id}`" @click="openReview(item)">
                  <EyeIcon class="h-4 w-4" aria-hidden="true" />Деталі
                </BaseButton>
                <BaseButton v-if="sale.access.value && canReviewClose(item)" variant="danger-outline" size="lg" block :disabled="openPending" :aria-label="`Перевірити закриття продажу #${item.order_id}`" @click="openReview(item, true)">
                  <ArchiveBoxArrowDownIcon class="h-4 w-4" aria-hidden="true" />Закрити
                </BaseButton>
              </div>
            </BaseCard>
            <BaseLoader v-if="sale.loading.value || (sale.activeLoading.value && !sale.moreActive.value)" label="Завантажуємо відкриті продажі" />
            <BaseButton v-if="sale.moreActive.value" variant="neutral" size="lg" block :loading="sale.activeLoading.value" @click="sale.loadMoreActive"><ChevronDownIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Показати ще</BaseButton>
          </section>
          <ReviewContent :identity="sale.access.value ? reviewOrder?.checkout_id : undefined" :dialog-label="reviewCloseMode ? 'Перевірка закриття продажу' : 'Деталі продажу'" @dismiss="closeReview">
            <template #head="{ close }">
              <ModalHeading @close="close">
                <span ref="reviewHeading" tabindex="-1">Продаж #{{ reviewOrder?.order_id }}</span>
              </ModalHeading>
            </template>
            <template #body>
              <div class="space-y-3">
                <BaseLoader v-if="reviewBusy && !reviewDetail" label="Завантажуємо деталі продажу" />
                <BaseNotice v-if="reviewError || openIssue" role="alert" tone="danger">{{ reviewError || openIssue }}</BaseNotice>
                <template v-if="reviewCheckout">
                  <p class="text-sm text-ui-secondary">{{ reviewDate.format(new Date(reviewCheckout.created_at)) }} · {{ reviewCheckout.employee.display_name }}</p>
                  <PosSaleCheckout
                    :key="reviewCheckout.checkout_id" :checkout="reviewCheckout" in-dialog
                    :payment-url="reviewControls && reviewCheckout.checkout_id !== closedCheckoutId ? sale.paymentUrl.value : null"
                    :can-start-new="reviewControls && sale.canStartNew.value" :start-new-issue="reviewControls ? sale.startNewIssue.value : ''"
                    :automatic="false" :busy="openPending || reviewBusy"
                    :can-handover="reviewControls && sale.canHandover.value"
                    :can-read="reviewControls && sale.access.value"
                    :can-verify-invoice="reviewControls && sale.canVerifyInvoice.value"
                    :can-view-history="sale.capabilities.value?.can_view_admin_sales === true"
                    :can-defer="reviewControls && sale.canDefer.value" :defer-sale="deferFromReview"
                    :error="reviewControls ? sale.error.value : ''" :read-state="sale.readSaved"
                    @handover="handoverFromReview" @refresh="sale.refresh" @resume="sale.resume"
                    @verify-invoice="sale.verifyInvoice" @new-sale="startNewFromReview"
                  />
                  <template v-if="!reviewControls && !['completed', 'cancelled'].includes(reviewCheckout.order_status)">
                    <p v-if="reviewHasOtherSelection" class="text-sm text-ui-secondary">Щоб керувати оплатою, спочатку завершіть або відкладіть поточний продаж.</p>
                    <BaseButton v-else variant="primary" size="lg" block :loading="openPending" :disabled="reviewBusy" @click="activateReview"><ArrowRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Продовжити продаж</BaseButton>
                  </template>
                  <div class="space-y-2">
                    <BaseNotice v-if="reviewCloseMode && !reviewCheckout.actions.can_close && reviewCheckout.order_status !== 'cancelled'" role="status" tone="warning">Сервер поки не дозволяє закрити цей продаж.</BaseNotice>
                    <PosExpiredSaleClose :sale="reviewCheckout" :checkout-id="reviewCheckout.checkout_id" :reading="reviewBusy || openPending" :read-detail="readCloseDetail" />
                    <BaseButton v-if="reviewFromSearch && posExpiredClosure(reviewCheckout)" variant="primary" size="lg" block @click="closeReview"><ArrowLeftIcon class="h-4 w-4 shrink-0" aria-hidden="true" />До пошуку товарів</BaseButton>
                  </div>
                </template>
                <BaseButton v-if="reviewError && reviewOrder" variant="neutral" size="lg" :loading="reviewBusy" @click="readCloseDetail(reviewOrder.order_id)"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Оновити</BaseButton>
              </div>
            </template>
          </ReviewContent>
          <template v-if="tab === 'history'">
            <BaseCard v-if="(sale.saved.value || sale.otherSelection.value) && !sale.checkout.value" padding="sm" class="mb-2.5 space-y-1">
              <p class="text-sm">У браузері є збережений продаж, стан якого ще потрібно перевірити.</p>
              <BaseButton type="button" variant="ghost" size="lg" @click="showSell"><ShoppingBagIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Відкрити вкладку «Продати»</BaseButton>
            </BaseCard>
            <AdminProductSales v-if="adminHistory" embedded />
            <PosSaleHistory v-else-if="canViewOwnHistory && auth.user" :actor-id="auth.user.id" :current-checkout-id="sale.checkout.value?.checkout_id" :can-resume="sale.access.value && !rows.length && !sale.saved.value && !sale.otherSelection.value && !sale.busy.value && !sale.loading.value" :resume-error="historyResumeError" @resume="resumeHistory" />
            <BaseNotice v-else role="status" tone="warning">Мої продажі зараз недоступні.</BaseNotice>
          </template>
        </div>
      </template>
    </BaseTabs>
  </div>
</template>
