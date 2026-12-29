<script setup lang="ts">
import { ArchiveBoxIcon, ClipboardDocumentListIcon, UserIcon, BanknotesIcon, CreditCardIcon, CheckCircleIcon, ClockIcon, ExclamationTriangleIcon, XCircleIcon, BuildingStorefrontIcon, CubeIcon, EyeIcon, GlobeAltIcon, QuestionMarkCircleIcon } from '@heroicons/vue/24/outline'
import type { Master, OrderItemResponse, OrderSummary } from '~/composables/useBackofficeApi'
import { orderPaymentMethodLabel } from '~/utils/orderSales'

definePageMeta({
  middleware: (to, from) => {
    if (to.name !== from.name) startOrderList(to.meta, to.query.archive === 'archived' ? 'archived' : 'active')
  },
})

const auth = useAuthStore()
const canWatch = computed(() => auth.user?.is_superuser || auth.user?.can_record_sales && auth.user?.can_manage_fiscal_settings)
const { formatDate, formatTime, formatMoney, masterName } = useBookingFormatting()
const assetUrl = useAssetUrl()
const { channel, barber, current, select, submitSearch, hasUnknown, rows, details, pending, error, more, refresh } = useOrderList()
const pos = computed(() => channel.value === 'backoffice_pos')
const tabs = computed(() => [
  ...barber.value ? [] : [{ value: 'shop', label: 'Замовлення з сайту', icon: GlobeAltIcon }],
  { value: 'backoffice_pos', label: 'Продажі в барбершопі', icon: BuildingStorefrontIcon },
  ...hasUnknown.value ? [{ value: 'unknown', label: 'Канал невідомий', icon: QuestionMarkCircleIcon }] : [],
])
const caption = computed(() => tabs.value.find(tab => tab.value === channel.value)?.label)
const isTest = (order: OrderSummary) => order.simulation ||
  [order.payment_status, order.fulfillment_status, order.fiscal_status].some(value => value?.startsWith('simulated_'))
const showSellerName = ref(false)
onMounted(() => {
  const desktop = window.matchMedia('(min-width: 768px)')
  const syncSellerName = () => { showSellerName.value = desktop.matches }
  syncSellerName()
  desktop.addEventListener('change', syncSellerName)
  onBeforeUnmount(() => desktop.removeEventListener('change', syncSellerName))
})
const { data: publicMasters } = useNuxtData<Master[]>('sidebar-public-masters')
const sellers = computed(() => {
  const masters = Array.isArray(publicMasters.value) ? publicMasters.value : []
  const byUserId = new Map(masters.map(master => [master.admin_user_id, master]))
  return rows.value.map(({ id }) => {
    const userId = details.value[id]?.seller
    if (!userId) return null
    const self = auth.user?.id === userId ? auth.user : null
    const master = byUserId.get(userId) ?? (self?.master_id ? masters.find(m => m.id === self.master_id) : undefined)
    return { userId, master, name: master ? masterName(master) : self?.full_name || `Працівник №${userId}` }
  })
})
const product = (item: OrderItemResponse) =>
  [item.product_name || item.product_sku || `Товар №${item.product_id}`, item.product_variant].filter(Boolean).join(' · ')
const products = computed(() => rows.value.map(({ id }) => {
  const items = details.value[id]?.items
  const first = items?.[0]
  if (!items || !first) return null
  return {
    name: product(first),
    photo: assetUrl(first.product_image_url),
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    title: items.map(item => `${product(item)} × ${item.quantity}`).join('\n'),
    extra: items.length - 1,
  }
}))
const previewId = ref<number | null>(null)
const preview = computed(() => {
  const id = previewId.value
  const items = id == null ? undefined : details.value[id]?.items
  return id != null && items?.length ? { id, items } : undefined
})
watch(rows, () => { previewId.value = null })
const broken = ref(new Set<number>())
const icons = {
  neutral: ClockIcon, success: CheckCircleIcon, danger: XCircleIcon,
  warning: ExclamationTriangleIcon,
}
const labels: Record<string, [keyof typeof icons, string, (typeof ClockIcon)?]> = {
  pending: ['warning', 'Очікує', ClockIcon],
  confirmed: ['success', 'Підтверджено'],
  completed: ['success', 'Завершено'],
  cancelled: ['danger', 'Скасовано'],
  cancellation_pending: ['warning', 'Скасування'],
  cancelled_before_handover: ['danger', 'Скасовано'],
  failed: ['danger', 'Помилка'],
  unpaid: ['neutral', 'Не оплачено'],
  paid: ['success', 'Оплачено'],
  paid_production: ['success', 'Оплачено'],
  paid_provider: ['success', 'Оплачено'],
  paid_manual: ['success', 'Вручну підтверджено'],
  refunded: ['success', 'Повернено'],
  financial_exception: ['warning', 'Розбіжність'],
  payment_reconciliation_required: ['warning', 'Звірити оплату'],
  reserved: ['neutral', 'У резерві'],
  unfulfilled: ['warning', 'Очікує', ClockIcon],
  handed_over: ['success', 'Видано'],
  pickup_handed_over: ['success', 'Видано'],
  carrier_dispatched: ['success', 'У перевізника'],
  fulfilled: ['success', 'Виконано'],
  carrier_handover: ['success', 'У перевізника'],
}
const statusBadge = (value?: string) => {
  const code = value?.replace(/^simulated_/, '')
  if (!code || !Object.hasOwn(labels, code)) {
    return { tone: 'neutral' as const, icon: QuestionMarkCircleIcon, label: 'Немає даних', title: value }
  }
  const [tone, label, icon = icons[tone]] = labels[code]!
  return { tone, icon, label, title: undefined }
}
const paymentIcons = new Map([
  ['cash', BanknotesIcon], ['cashOnDelivery', BanknotesIcon],
  ['card', CreditCardIcon], ['cardOnDelivery', CreditCardIcon], ['onlineCard', CreditCardIcon],
])
type OrderStatusCell = ReturnType<typeof statusBadge> & {
  column: string
  note: string
  noteIcon?: typeof CreditCardIcon
  methodTone?: 'accent' | 'info'
}
const statuses = (order: OrderSummary): OrderStatusCell[] => [
  { ...statusBadge(order.status), column: 'Статус', note: '' },
  {
    ...statusBadge(order.payment_status), column: 'Оплата',
    methodTone: order.payment_channel === 'online_monobank' ? undefined
      : order.payment_method === 'cash' ? 'accent' : order.payment_method === 'card' ? 'info' : undefined,
    noteIcon: order.payment_channel === 'online_monobank' ? CreditCardIcon : paymentIcons.get(order.payment_method ?? ''),
    note: order.payment_method === 'onlineCard' ? 'Онлайн через mono'
      : order.payment_method || order.payment_channel ? orderPaymentMethodLabel(order) : '',
  },
  ...pos.value ? [] : [{
    ...statusBadge(order.fulfillment_status), column: 'Виконання',
    note: [order.shipping_company, order.shipping_city].filter(Boolean).join(' · '),
  }],
]
</script>

<template>
  <div class="orders min-w-0 space-y-4 px-2 sm:px-0">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="ui-eyebrow text-sm uppercase tracking-[0.3em]">Продажі</p>
        <h1 class="mt-1 text-3xl font-semibold text-ui-primary">Замовлення</h1>
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton to="/orders/pos" variant="primary">Продати товар</BaseButton>
        <BaseButton v-if="canWatch" to="/orders/operations-watch" variant="neutral">Операційний нагляд</BaseButton>
      </div>
    </div>

    <BaseTabs list-class="!flex w-full flex-wrap md:w-fit"
      tab-class="shrink-0 max-md:!min-w-0 max-md:flex-[1_1_45%] max-md:!px-2 max-md:!text-xs"
      :model-value="channel" :tabs="tabs" aria-label="Канал продажу" @update:model-value="select">
      <template #tab="{ tab }">
        <component :is="tab.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="text-balance">{{ tab.label }}</span>
      </template>
      <template #default="{ panelId, tabId }">
        <section :id="panelId" :key="channel" role="tabpanel" :aria-labelledby="tabId" class="mt-3 space-y-3">
          <div class="grid items-center gap-2 xl:grid-cols-[auto_minmax(0,1fr)] xl:gap-6">
            <BaseSegmentedControl
              aria-label="Список замовлень" container-class="inline-grid grid-cols-2 gap-1 rounded-xl bg-ui-subtle p-1 w-full md:w-fit"
              :model-value="current.archive"
              :options="[{ value: 'active', label: 'Активні', icon: ClipboardDocumentListIcon }, { value: 'archived', label: 'Архів', icon: ArchiveBoxIcon }]"
              @update:model-value="select(channel, $event === 'archived' ? 'archived' : 'active')"
            />
            <BaseFilterPanel
              aria-label="Фільтри замовлень" mobile-title="Фільтри замовлень" fields-class="filter-columns-fluid"
              padding="sm" :loading="pending" :active="!!current.search"
              @open="current.draft = current.search"
              @apply="submitSearch"
              @clear="current.draft = ''; submitSearch()"
            >
              <BaseInput v-model="current.draft" type="search" :maxlength="120" label="Пошук замовлень" placeholder="Номер, ім’я, телефон або email" field-class="base-field flex-1 space-y-1.5 text-sm" />
            </BaseFilterPanel>
          </div>
          <BaseNotice v-if="error" tone="danger" role="alert">
            Не вдалося завантажити замовлення.
            <BaseButton variant="neutral" @click="refresh++">Повторити</BaseButton>
          </BaseNotice>
          <BaseTable v-else dense table-class="table-fixed" :caption="caption" :loading="pending" loading-label="Завантажуємо замовлення…"
            :min-width="pos ? 'var(--pos-width, 946px)' : 'var(--shop-width, 1080px)'" :empty="!rows.length" :empty-title="pos ? 'Продажів немає' : 'Замовлень немає'">
            <template #head>
              <tr>
                <th class="w-[90px] md:w-[108px]">№ / Дата</th>
                <th>Товари</th>
                <th class="w-[109px] md:w-[128px]">Сума</th>
                <th v-if="pos" aria-label="Продавець" class="w-[64px] md:w-[176px]">
                  <UserIcon class="mx-auto h-4 w-4 md:hidden" aria-hidden="true" />
                  <span class="hidden md:inline">Продавець</span>
                </th>
                <th v-else class="w-[150px]">Клієнт</th>
                <th class="w-[150px] md:w-[158px]">Статус</th>
                <th class="w-[166px] md:w-[158px]">Оплата</th>
                <th v-if="!pos" style="width: 158px">Виконання</th>
                <th style="width: 60px">Дії</th>
              </tr>
            </template>
            <tr v-for="(order, index) in rows" :key="order.id">
              <td>
                <NuxtLink prefetch-on="interaction" :to="`/orders/${order.id}`" class="mr-1 font-semibold text-ui-accent hover:underline">#{{ order.id }}</NuxtLink>
                <BaseBadge v-if="isTest(order)" tone="info">Тест</BaseBadge>
                <p class="note">{{ formatDate(order.created_at) }} {{ formatTime(order.created_at) }}</p>
              </td>
              <td>
                <BaseButton v-if="products[index]" variant="ghost" size="sm" block aria-haspopup="dialog"
                  class="group text-left"
                  :title="products[index]?.title" @click="previewId = order.id">
                  <img v-if="products[index]?.photo && !broken.has(order.id)" :src="products[index]?.photo || undefined"
                    alt="" loading="lazy" class="h-9 w-9 shrink-0 rounded-lg object-contain" @error="broken.add(order.id)">
                  <CubeIcon v-else class="h-5 w-5 shrink-0 text-ui-muted" aria-hidden="true" />
                  <span class="min-w-0">
                    <span class="line-clamp-2 font-medium text-ui-primary underline-offset-4 group-hover:text-ui-accent group-hover:underline">{{ products[index]?.name }}</span>
                    <span class="note block">{{ products[index]?.count }} шт. <span v-if="products[index]?.extra" class="text-ui-accent">· ще {{ products[index]?.extra }} поз.</span></span>
                  </span>
                </BaseButton>
                <BaseLoader v-else-if="details[order.id] === undefined" inline size="sm" label="Завантаження товарів" label-class="sr-only" />
                <span v-else class="text-xs">{{ details[order.id] ? 'Немає товарів' : 'Товари недоступні' }}</span>
              </td>
              <td>
                <p class="font-semibold tabular-nums text-ui-primary">{{ formatMoney(order.total_amount) }}</p>
                <p v-if="Number(order.discount_amount) > 0" class="note">−{{ formatMoney(order.discount_amount) }}</p>
              </td>
              <td v-if="pos" data-label="Продавець" class="max-md:text-center">
                <MasterProfileAvatar v-if="sellers[index]?.master" :show-name="showSellerName" class="max-w-full"
                  :master-id="sellers[index].master.id" :master="sellers[index].master" :name="sellers[index].name" />
                <span v-else-if="sellers[index]" :title="sellers[index].name">
                  {{ showSellerName ? sellers[index].name : `№${sellers[index].userId}` }}
                </span>
                <span v-else>—</span>
              </td>
              <td v-else data-label="Клієнт">
                <div>
                  <p class="line-clamp-2 text-ui-primary" :title="order.customer_name">{{ order.customer_name || '—' }}</p>
                  <p class="note">{{ order.customer_phone || order.customer_email }}</p>
                </div>
              </td>
              <td v-for="status in statuses(order)" :key="status.column" :data-label="status.column">
                <div :class="{ 'flex flex-wrap items-center gap-1 md:flex-col md:items-start': status.methodTone }">
                  <BaseBadge :tone="status.tone" :title="status.title" class="max-w-full">
                    <component :is="status.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span class="min-w-0">{{ status.label }}</span>
                  </BaseBadge>
                  <BaseBadge v-if="status.methodTone" :tone="status.methodTone" :title="status.note"
                    :aria-label="status.note" class="relative max-md:!px-1.5">
                    <component :is="status.noteIcon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span class="sr-only md:not-sr-only">{{ status.note }}</span>
                  </BaseBadge>
                  <p v-else-if="status.note" class="mt-1 flex items-start gap-1.5 text-xs text-ui-secondary">
                    <component v-if="status.noteIcon" :is="status.noteIcon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span class="min-w-0">{{ status.note }}</span>
                  </p>
                </div>
              </td>
              <td>
                <BaseButton :to="`/orders/${order.id}`" variant="icon" aria-label="Переглянути замовлення" title="Переглянути">
                  <EyeIcon class="h-4 w-4" aria-hidden="true" />
                </BaseButton>
              </td>
            </tr>
          </BaseTable>
          <div v-if="!pending && !error && (current.page > 1 || more)" class="flex flex-wrap items-center justify-center gap-3">
            <BaseButton variant="neutral" :disabled="current.page === 1" @click="current.page--">Попередня</BaseButton>
            {{ current.page }}
            <BaseButton variant="neutral" :disabled="!more" @click="current.page++">Наступна</BaseButton>
          </div>
        </section>
      </template>
    </BaseTabs>
    <PosProductDetails :order="preview" @close="previewId = null" />
  </div>
</template>

<style scoped>
.orders td { overflow-wrap: anywhere; }
.note { margin-top: .25rem; color: var(--bo-text-secondary); font-size: .75rem; line-height: 1rem; }

@media (max-width: 767px) {
  .orders { --pos-width: 789px; --shop-width: 1033px; }
  .orders td:nth-child(3) { font-size: .8125rem; }
}
</style>
