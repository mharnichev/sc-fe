<script setup lang="ts">
import { ArrowPathIcon, ClockIcon, ShoppingBagIcon } from '@heroicons/vue/24/outline'
import PosSaleSearch from '~/components/pos/PosSaleSearch.vue'
import PosSaleHistory from '~/components/pos/PosSaleHistory.vue'
import AdminProductSales from '~/pages/admin/product-sales.vue'
import PosSaleCart from '~/components/pos/PosSaleCart.vue'
import type { PosCartPromotion, PosCartQuote, PosOffer, PosSaleSummary } from '~/types/posSale'
import PosSaleCheckout from '~/components/pos/PosSaleCheckout.vue'
import { posCanAddOffer, posDiscountLabels, posMoney } from '~/composables/usePosSale'
const sale = usePosSale()
const auth = useAuthStore()
const { isBarber } = useBackofficeAccess()
const canViewOwnHistory = computed(() => auth.isAuthenticated && !!auth.user?.is_active
  && (auth.user.is_superuser || (auth.user.can_record_sales === true && auth.user.can_accept_qr_payments === true)))
const heading = ref<HTMLElement | null>(null)
const searchPanel = ref<InstanceType<typeof PosSaleSearch> | null>(null)
const tab = ref<string | number>('sell')
const checkoutOpen = ref(false)
const hasCurrent = computed(() => !!(sale.checkout.value || sale.saved.value || sale.otherSelection.value))
const adminHistory = computed(() => !!auth.user?.is_active && auth.user.is_superuser && sale.capabilities.value?.can_view_admin_sales === true)
const historyResumeError = ref('')
const tabs = computed(() => [
  { value: 'sell', label: 'Продати', icon: ShoppingBagIcon },
  { value: 'history', label: adminHistory.value ? 'Історія продажів' : 'Мої продажі', icon: ClockIcon },
])
const deferredNotice = ref<number | null>(null)
async function openCurrentSale() {
  if (rows.value.length || sale.busy.value || sale.loading.value) return
  if (!hasCurrent.value && sale.activeSales.value[0]) await sale.resumeActive(sale.activeSales.value[0])
  checkoutOpen.value = hasCurrent.value
}
async function deferSale() {
  const id = sale.checkout.value?.order_id
  if (!id || !await sale.deferCurrent()) return false
  deferredNotice.value = id
  checkoutOpen.value = false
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
watch(tab, () => { historyResumeError.value = '' })
watch(() => auth.user?.id, () => { deferredNotice.value = null; tab.value = 'sell'; checkoutOpen.value = false })
const rows = ref<{ offer: PosOffer; quantity: number }[]>([])
const quantities = computed(() => Object.fromEntries(rows.value.map(row => [row.offer.id, row.quantity])))
const quote = shallowRef<PosCartQuote | null>(null)
const quoteBusy = ref(false)
const quoteError = ref('')
const promo = ref<string | null>(null)
const promotionId = ref<number | null>(null)
const promotions = shallowRef<PosCartPromotion[]>([])
let quotedItems = ''
const retry = ref(0)
const paying = ref(false)
const request = computed(() => ({
  items: rows.value.map(({ offer, quantity }) => ({ product_id: offer.id, quantity })),
  promo_code: promo.value,
  promotion_id: promotionId.value,
}))
const canEditCart = computed(() => sale.canQuoteCart.value && !sale.loading.value && !sale.busy.value && !paying.value)
const canPay = computed(() => !!quote.value && canEditCart.value && sale.allowed.value && !hasCurrent.value)
watch([() => auth.user?.id, () => auth.sessionRevision], clearCart, { flush: 'sync' })
watch(() => sale.checkout.value?.checkout_id, id => { if (id) clearCart() })

function clearCart() {
  rows.value = []
  promo.value = null
  promotionId.value = null
}
function add(offer: PosOffer) {
  const limits = sale.cartLimits.value
  if (!canEditCart.value || !limits || hasCurrent.value || !posCanAddOffer(offer) || (isBarber.value && offer.barbershop_price == null)) return
  const current = rows.value.find(row => row.offer.id === offer.id)
  if (!current && rows.value.length >= limits.max_items) return
  const quantity = (current?.quantity || 0) + 1
  if (quantity > Math.min(offer.available_quantity, limits.max_quantity)) return
  if (current) {
    current.offer = offer
    current.quantity = quantity
  } else rows.value.push({ offer, quantity })
}
function setQuantity(id: number, quantity: number) {
  if (!canEditCart.value || !Number.isSafeInteger(quantity) || quantity < 0) return
  const index = rows.value.findIndex(row => row.offer.id === id)
  if (index < 0) return
  if (quantity === 0) {
    rows.value.splice(index, 1)
    if (!rows.value.length) setCode(null)
  } else {
    const row = rows.value[index]
    if (row) row.quantity = Math.min(quantity, row.offer.available_quantity, sale.cartLimits.value?.max_quantity || 1)
  }
}
function setCode(code: string | null) {
  if (!canEditCart.value) return
  promotionId.value = null
  promo.value = code
}
function setPromotion(id: number | null) {
  if (!canEditCart.value || (id !== null && !promotions.value.some(option => option.id === id))) return
  promo.value = null
  promotionId.value = id
}
function setOptions(options: PosCartPromotion[] | undefined) {
  if (!Array.isArray(options)) return
  const ids = quantities.value
  promotions.value = options.filter(option => Number.isSafeInteger(option.id) && option.id > 0 && typeof option.name === 'string' && Array.isArray(option.product_ids) && option.product_ids.some(id => (ids[id] ?? 0) > 0))
}
watch([request, retry, sale.canQuoteCart], ([cart, , canQuote], _, onCleanup) => {
  quote.value = null
  quoteBusy.value = false
  quoteError.value = ''
  const itemsKey = JSON.stringify(cart.items)
  if (itemsKey !== quotedItems || !canQuote) {
    promotions.value = []
    quotedItems = itemsKey
  }
  if (!cart.items.length || !canQuote) return
  quoteBusy.value = true
  let current = true
  const timer = setTimeout(async () => {
    try {
      const result = await sale.getCartQuote(cart)
      if (current) { setOptions(result.available_promotions); quote.value = result }
    } catch (cause) {
      if (!current) return
      const detail = (cause as { data?: { detail?: { code?: string; available_promotions?: PosCartPromotion[] } } })?.data?.detail
      const code = detail?.code
      setOptions(detail?.available_promotions)
      if (code === 'promotion_not_applicable') promotions.value = promotions.value.filter(option => option.id !== cart.promotion_id)
      quoteError.value = code === 'promo_not_applicable' ? 'Цей промокод не діє для кошика. Змініть або приберіть його.'
        : code === 'promotion_not_applicable' ? 'Ця акція більше не підходить. Оберіть іншу або автоматичний розрахунок.'
          : code === 'unsupported_zero_total_pos' ? 'Для оплати mono кожна позиція має коштувати більше нуля. Оберіть іншу акцію.'
            : code === 'out_of_stock' || code === 'product_unavailable' ? 'Змінилися залишки товарів. Перевірте кількість у кошику.'
              : code === 'master_mono_basket_invalid' ? 'У кошику є товар, який mono не може додати до рахунку. Перевірте склад кошика.'
                : 'Не вдалося розрахувати кошик. Спробуйте ще раз.'
    } finally {
      if (current) quoteBusy.value = false
    }
  }, 180)
  onCleanup(() => { current = false; clearTimeout(timer) })
}, { flush: 'sync' })

async function pay() {
  if (!canPay.value || !quote.value) return
  paying.value = true
  checkoutOpen.value = true
  try { await sale.startCart(request.value, quote.value, Object.fromEntries(rows.value.map(row => [row.offer.id, row.offer.name]))) }
  finally { paying.value = false }
}
</script>
<template>
  <div class="pos-sale mx-auto max-w-xl space-y-4 sm:space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div>
        <p class="ui-eyebrow hidden text-xs uppercase tracking-[0.2em] sm:block">Продаж у салоні</p>
        <h1 ref="heading" tabindex="-1" class="flex items-center gap-2 text-2xl font-semibold sm:mt-1 sm:text-3xl"><ShoppingBagIcon class="h-6 w-6 shrink-0 text-ui-secondary" aria-hidden="true" />Продати товар</h1>
      </div>
    </header>
    <BaseTabs v-model="tab" :tabs="tabs" aria-label="Продажі у салоні" list-class="!grid grid-cols-2" tab-class="!justify-center">
      <template #default="{ panelId, tabId }">
        <div :id="panelId" role="tabpanel" :aria-labelledby="tabId" class="mt-2.5">
          <div v-show="tab === 'sell'" class="space-y-4">
    <BaseButton v-if="(hasCurrent || sale.activeSales.value.length) && !checkoutOpen" variant="neutral" size="lg" block class="!justify-between" :disabled="!!rows.length || sale.busy.value || sale.loading.value" @click="openCurrentSale">
      <span class="flex items-center gap-2"><ClockIcon class="h-4 w-4" aria-hidden="true" />Поточний продаж</span><span>· Відкрити</span>
    </BaseButton>
    <template v-if="checkoutOpen && hasCurrent">
    <BaseButton variant="ghost" size="lg" @click="checkoutOpen = false">До пошуку товарів</BaseButton>
    <BaseCard v-if="sale.loading.value && !sale.checkout.value" padding="sm">
      <BaseLoader inline size="sm" label="Відновлюємо стан продажу" />
    </BaseCard>
    <PosSaleCheckout v-if="sale.checkout.value" :key="sale.checkout.value.checkout_id" :checkout="sale.checkout.value" :payment-url="sale.paymentUrl.value" :can-start-new="sale.canStartNew.value" :start-new-issue="sale.startNewIssue.value" :automatic="sale.capabilities.value?.automatic_reconciliation_enabled === true" :busy="sale.busy.value || sale.loading.value" :can-handover="sale.canHandover.value" :can-read="sale.access.value" :can-verify-invoice="sale.canVerifyInvoice.value" :can-view-history="sale.capabilities.value?.can_view_admin_sales === true" :can-defer="sale.canDefer.value" :defer-sale="deferSale" :error="sale.error.value" @handover="sale.handover" @refresh="sale.refresh" @resume="sale.resume" @verify-invoice="sale.verifyInvoice" :read-state="sale.readSaved" @new-sale="startNewSale" />
    <BaseCard v-else-if="sale.priceQuote.value" as="section" padding="sm" class="space-y-4">
      <BaseBadge tone="warning" dot>Нова сума</BaseBadge>
      <h2 class="text-lg font-semibold">Розрахунок кошика змінився</h2>
      <p class="text-sm text-ui-secondary">Перевірте нові суми. Рахунок ще не створено.</p>
      <ul class="divide-y divide-ui">
        <li v-for="item in sale.priceQuote.value.items" :key="item.product_id" class="py-2 text-sm">
          <p class="break-words font-medium">{{ sale.saved.value?.itemNames?.[item.product_id] || `Товар #${item.product_id}` }}</p>
          <p class="text-ui-secondary">{{ item.quantity }} шт. × {{ posMoney(item.unit_minor) }} <span v-if="item.discount_source && item.promotion_name">· {{ posDiscountLabels[item.discount_source] }}: {{ item.promotion_name }}</span></p>
        </li>
      </ul>
      <BaseCard variant="subtle" padding="sm">
      <dl class="space-y-2 text-sm tabular-nums">
        <div class="flex justify-between gap-2"><dt>Сума товарів</dt><dd>{{ posMoney(sale.priceQuote.value.subtotal_minor) }}</dd></div>
        <div class="flex justify-between gap-2"><dt>Знижка</dt><dd>{{ posMoney(sale.priceQuote.value.discount_minor) }}</dd></div>
        <div class="flex justify-between gap-2 font-semibold"><dt>До оплати</dt><dd>{{ posMoney(sale.priceQuote.value.amount_minor) }}</dd></div>
      </dl>
      </BaseCard>
      <BaseButton variant="primary" size="lg" block :loading="sale.busy.value" :disabled="!sale.allowed.value" @click="sale.confirmPrice">Погоджуюсь на нову суму</BaseButton>
      <p v-if="sale.error.value" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ sale.error.value }}</p>
    </BaseCard>
    <BaseCard v-else-if="sale.priceOffer.value" class="space-y-4"><BaseBadge tone="warning" dot>Нова сума</BaseBadge><h2 class="text-lg font-semibold">Ціна товару змінилася</h2><p class="break-words">{{ sale.priceOffer.value.name }}</p><p class="text-sm text-ui-secondary">Було {{ posMoney(sale.saved.value?.offer?.amount_minor || 0) }}. Рахунок ще не створено.</p><p class="text-2xl font-semibold">Нова ціна: {{ posMoney(sale.priceOffer.value.amount_minor) }}</p><BaseButton variant="primary" size="lg" block :loading="sale.busy.value" :disabled="!sale.allowed.value" @click="sale.confirmPrice">Погоджуюсь на нову ціну</BaseButton><p class="text-xs text-ui-secondary">QR з’явиться лише після вашого підтвердження.</p><p v-if="sale.error.value" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ sale.error.value }}</p></BaseCard>
    <BaseCard v-else-if="sale.saved.value" as="section" class="space-y-3"><h2 class="flex items-center gap-2 text-lg font-semibold"><ArrowPathIcon class="h-5 w-5 text-ui-secondary" aria-hidden="true" />Поточний продаж</h2><BaseLoader v-if="sale.busy.value" label="Готуємо QR цього продажу" /><p v-else role="status" class="text-sm">Продаж збережено. {{ sale.saved.value.checkout_id ? 'Перечитайте його стан.' : 'Відновіть його, щоб перевірити той самий рахунок.' }}</p><p v-if="sale.error.value" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ sale.error.value }}</p><BaseButton variant="primary" size="lg" block :loading="sale.busy.value" :disabled="sale.loading.value || !sale.access.value" @click="sale.saved.value?.checkout_id ? sale.readSelection() : sale.recover()">{{ sale.saved.value.checkout_id ? 'Перечитати стан' : 'Відновити цей продаж' }}</BaseButton></BaseCard>
    <BaseCard v-else-if="sale.otherSelection.value" padding="sm" class="space-y-2">
      <p class="text-sm">Перевірте стан збереженого продажу.</p>
      <BaseButton variant="primary" size="lg" :disabled="sale.loading.value || !sale.access.value" @click="verifySavedSale">Відкрити збережений продаж</BaseButton>
    </BaseCard>
    </template>
    <template v-else>
      <p v-if="hasCurrent" role="status" class="text-sm text-ui-secondary">Спочатку завершіть поточний продаж. Новий рахунок для цієї покупки не створюємо.</p>
      <p v-if="sale.error.value && !hasCurrent" role="alert" class="ui-status-warning rounded-xl p-3 text-sm">{{ sale.error.value }}</p>
      <BaseCard v-if="!sale.loading.value && !sale.access.value" class="space-y-3"><p role="status" class="text-sm">Продаж через mono зараз недоступний. Зверніться до адміністратора.</p><BaseButton variant="neutral" size="lg" @click="sale.init">Перевірити доступність</BaseButton></BaseCard>
      <p v-if="sale.access.value && !sale.allowed.value && !hasCurrent" role="status" class="ui-status-warning rounded-xl p-3 text-sm">Оплата тимчасово недоступна. Товари можна додавати в кошик.</p>
      <p v-if="deferredNotice" role="status" class="ui-status-info rounded-xl p-2.5 text-sm">Продаж #{{ deferredNotice }} відкладено. Можна додати товари для іншої покупки.</p>
      <PosSaleSearch v-if="sale.access.value || sale.loading.value" ref="searchPanel" :results="sale.offers.value" :loading="sale.searchBusy.value" :disabled="!sale.access.value || sale.loading.value || sale.busy.value" :can-add="canEditCart" :quantities="quantities" :limits="sale.cartLimits.value" :error="sale.searchError.value" @search="sale.search" @select="add" />
      <p v-if="sale.access.value && !sale.cartLimits.value" role="status" class="ui-status-warning rounded-xl p-3 text-sm">Розрахунок кошика тимчасово недоступний.</p>
      <PosSaleCart v-if="sale.cartLimits.value" :rows="rows" :quote="quote" :promo="promo" :promotion-id="promotionId" :promotions="promotions" :max-quantity="sale.cartLimits.value.max_quantity" :busy="quoteBusy" :paying="paying" :can-pay="canPay" :editable="canEditCart" :error="quoteError || sale.error.value" @quantity="setQuantity" @code="setCode" @promotion="setPromotion" @retry="retry++" @pay="pay" />
    </template>
          </div>
          <template v-if="tab === 'history'">
            <BaseCard v-if="(sale.saved.value || sale.otherSelection.value) && !sale.checkout.value" padding="sm" class="mb-2.5 space-y-1">
              <p class="text-sm">У браузері є збережений продаж, стан якого ще потрібно перевірити.</p>
              <BaseButton type="button" variant="ghost" size="lg" @click="showSell">Відкрити вкладку «Продати»</BaseButton>
            </BaseCard>
            <AdminProductSales v-if="adminHistory" embedded />
            <PosSaleHistory v-else-if="canViewOwnHistory && auth.user" :actor-id="auth.user.id" :current-checkout-id="sale.checkout.value?.checkout_id" :can-resume="sale.access.value && !rows.length && !sale.saved.value && !sale.otherSelection.value && !sale.busy.value && !sale.loading.value" :resume-error="historyResumeError" @resume="resumeHistory" />
            <p v-else role="status" class="ui-status-warning rounded-xl p-3 text-sm">Мої продажі зараз недоступні.</p>
          </template>
        </div>
      </template>
    </BaseTabs>
  </div>
</template>
