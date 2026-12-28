<script setup lang="ts">
import { BanknotesIcon, WalletIcon, ChartPieIcon, GlobeAltIcon, BuildingStorefrontIcon, CubeIcon, ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/vue/24/outline'
import { salesChannels as names, salesMoney as money, salesColumns as columns, beforeFeeReview, type ProductSalesReport } from '~/utils/productSales'

const props = defineProps<{ inventoryRevision?: number }>()
const emit = defineEmits<{ denied: [error: unknown] }>()
const api = useApi()
const report = shallowRef<ProductSalesReport>()
const pending = ref(false)
const error = ref('')
const month = ref(new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit',
}).format(new Date()))
const draftMonth = ref(month.value)
const period = computed(() => month.value
  ? new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' }).format(new Date(month.value + '-01T00:00:00Z'))
  : 'Увесь час')
const cash = computed(() => report.value?.journal_balance_minor ?? null)
const inventory = computed(() => {
  const stock = report.value?.stock
  return stock && !stock.missing_cost_units ? stock.cost_minor : null
})
const capital = computed(() => cash.value == null || inventory.value == null ? null : cash.value + inventory.value)
const restock = computed(() => {
  const lines = report.value?.replenishment
  if (!lines || lines.some(line => line.amount_minor == null)) return null
  return lines.reduce((sum, line) => sum + (line.amount_minor ?? 0), 0)
})
const stockShare = computed(() => {
  if (capital.value == null || capital.value <= 0 || cash.value == null || cash.value < 0 || inventory.value == null) return null
  return Math.round(inventory.value / capital.value * 1000) / 10
})
const stockHint = computed(() => {
  const stock = report.value?.stock
  if (!stock) return ''
  if (!stock.missing_cost_units) return 'За середньозваженою собівартістю · ' + stock.units + ' шт.'
  const covered = stock.units - stock.missing_cost_units
  return stock.known_cost_minor == null
    ? 'Відома ціна для ' + covered + ' з ' + stock.units + ' шт.'
    : money(stock.known_cost_minor) + ' за ' + covered + ' з ' + stock.units + ' шт.'
})
const page = ref(1)
const limit = 25
const date = new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' })
const groups = computed(() => {
  const data = report.value
  if (!data) return []
  return [
    { title: 'Канали продажу', rows: [
      ...data.channels.map(row => ({ label: names[row.channel], row, sale: null, note: '', issues: [] as string[] })),
      { label: 'Разом', row: data.total, sale: null, note: '', issues: [] as string[] },
    ] },
    { title: 'Товари за каналами', rows: data.products.map(row => ({
      label: row.name, row, sale: row, issues: row.issues,
      note: names[row.channel] + (row.reward_bps == null ? '' : ' · Майстру ' + row.reward_bps / 100 + '%'),
    })) },
  ]
})
let active: AbortController | undefined
async function load(next = 1) {
  active?.abort()
  const request = active = new AbortController()
  pending.value = true
  report.value = undefined
  error.value = ''
  try {
    const data = await api<ProductSalesReport>('/backoffice/shop-balance/product-sales', {
      query: { month: month.value || undefined, page: next, limit },
      retry: 0, cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    })
    if (request.signal.aborted) return
    if (!data?.total || !data.stock || !Array.isArray(data.products) || !Array.isArray(data.channels)
      || !Array.isArray(data.issues) || !Number.isFinite(Date.parse(data.as_of))) throw new Error('Invalid report')
    report.value = data
    page.value = next
  } catch (cause) {
    if (request.signal.aborted) return
    const status = (cause as { response?: Response })?.response?.status
    if (status === 401 || status === 403) emit('denied', cause)
    error.value = status === 404 ? 'Звіт про продажі ще не підключено.' : 'Не вдалося завантажити продажі.'
  } finally {
    if (!request.signal.aborted) pending.value = false
  }
}
onMounted(() => load())
watch(() => props.inventoryRevision, () => load(page.value))
function applyFilters() {
  month.value = draftMonth.value
  void load()
}
onScopeDispose(() => active?.abort())
</script>

<template>
  <div class="min-w-0 space-y-3">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <h1 class="text-lg font-semibold sm:text-2xl">Продажі товарів</h1>
      <BaseButton variant="outline" size="sm" :disabled="pending" @click="load(page)">
        <ArrowPathIcon class="size-4" aria-hidden="true" />Оновити
      </BaseButton>
    </header>
    <BaseFilterPanel
      aria-label="Фільтри продажів товарів"
      mobile-title="Фільтри продажів товарів"
      fields-class="filter-columns-fluid"
      layout-class="md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
      :loading="pending"
      :active-count="month ? 1 : 0"
      @open="draftMonth = month"
      @clear="draftMonth = ''"
      @apply="applyFilters"
    >
      <BaseCalendar v-model="draftMonth" mode="month" label="Період продажів" placeholder="Увесь час"
        min="2000-01" max="2099-12" :disabled="pending" />
    </BaseFilterPanel>
    <BaseLoader v-if="pending" label="Завантажуємо продажі обох каналів…" />
    <p v-else-if="error" role="alert">{{ error }}</p>
    <template v-else-if="report">
      <div class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        <StatisticsStatCard :label="'Виторг · ' + period" :value="money(report.total.gross_minor - report.total.refunds_minor)"
          :hint="'Продажі ' + money(report.total.gross_minor) + ' − повернення ' + money(report.total.refunds_minor)" tone="cyan">
          <template #icon><BanknotesIcon class="size-5 shrink-0" /></template>
        </StatisticsStatCard>
        <StatisticsStatCard label="Гроші й товар зараз" :value="money(capital)"
          :hint="cash == null ? 'Немає залишку з журналу' : inventory == null ? 'Бракує закупівельних цін' : 'Гроші за журналом + товар за собівартістю'">
          <template #icon><ChartPieIcon class="size-5 shrink-0" /></template>
        </StatisticsStatCard>
        <StatisticsStatCard label="У товарі зараз" :value="money(inventory)" :hint="stockHint" :tone="inventory == null ? 'amber' : 'slate'">
          <template #icon><CubeIcon class="size-5 shrink-0" /></template>
        </StatisticsStatCard>
        <StatisticsStatCard label="Залишок грошей" :value="money(cash)"
          :hint="cash == null ? 'Немає залишку з журналу' : cash < 0 ? 'Дефіцит за журналом ' + money(-cash) : 'За журналом, включно з нерозподіленим прибутком'"
          :tone="cash == null ? 'amber' : cash < 0 ? 'rose' : 'emerald'">
          <template #icon><WalletIcon class="size-5 shrink-0" /></template>
        </StatisticsStatCard>
      </div>
      <BaseCard v-if="report.replenishment" padding="sm" class="space-y-3">
        <div class="grid gap-3 text-sm sm:grid-cols-2">
          <div>Капітал власника <b class="block text-lg">{{ money(report.owner_capital_minor ?? null) }}</b>
            <p class="text-ui-secondary">Внески мінус повернення за весь час. Позначте попередні внески в журналі.</p>
          </div>
          <div>На поповнення запасів <b class="block text-lg">{{ money(restock) }}</b>
            <p class="text-ui-secondary">За продані одиниці, які ще не замінили. Враховано надходження та повернення на склад.</p>
          </div>
        </div>
        <details v-if="report.replenishment.length">
          <summary class="cursor-pointer">Що докупити · {{ report.replenishment.length }} поз.</summary>
          <ul class="mt-2 divide-y text-sm">
            <li v-for="line in report.replenishment" :key="line.product_id" class="flex flex-wrap justify-between gap-2 py-2">
              <span>{{ line.name }} · {{ line.units }} шт.</span>
              <b>{{ line.amount_minor == null ? 'Немає ціни' : money(line.amount_minor) + (line.estimate ? ' · остання закупівля' : '') }}</b>
            </li>
          </ul>
        </details>
      </BaseCard>
      <BaseCard v-if="stockShare != null" padding="sm" class="space-y-2">
        <div class="flex flex-wrap justify-between gap-2 text-sm font-medium tabular-nums">
          <span>У товарі · {{ stockShare.toLocaleString('uk-UA') }}%</span>
          <span>У грошах · {{ (100 - stockShare).toLocaleString('uk-UA') }}%</span>
        </div>
        <div aria-hidden="true" class="flex h-3 overflow-hidden rounded-full bg-[var(--bo-success)]">
          <div class="bg-[var(--bo-info)]" :style="{ width: stockShare + '%' }" />
        </div>
      </BaseCard>
      <p class="text-sm text-ui-secondary">Фільтр змінює лише продажі. Залишок за журналом і склад на {{ date.format(new Date(report.as_of)) }} за Києвом.</p>
      <BaseBadge v-if="report.stock.missing_cost_units" tone="warning">Без собівартості {{ report.stock.missing_cost_units }} шт.</BaseBadge>
      <StatisticsSalesChannelsChart :channels="report.channels" />
      <BaseCard padding="sm" class="grid gap-3 text-sm sm:grid-cols-3 [&_b]:block">
        <span>Собівартість проданого товару <b>{{ money(report.total.cost_minor) }}</b></span>
        <span>Початкові комісії <b>{{ money(report.total.original_fee_minor) }}</b></span>
        <span>Комісії після повернень <b>{{ money(report.total.fees_minor) }}</b></span>
        <span>Чистий прибуток <b>{{ money(report.net_profit_minor) }}</b></span>
        <p class="text-ui-secondary sm:col-span-3">Собівартість проданого товару показує, скільки вкладено в ці продажі. Нова закупівля переводить гроші в товар. На прибуток її собівартість вплине під час продажу.</p>
      </BaseCard>
      <BaseCard v-if="report.total.after_bank_minor == null && beforeFeeReview(report.total) != null" padding="sm">
        <p class="text-sm">Після закупки та початкових комісій · до звірки повернень</p>
        <p class="text-lg font-semibold tabular-nums">{{ money(beforeFeeReview(report.total)) }}</p>
        <p class="text-xs text-ui-secondary">До винагород, інших витрат і податків</p>
      </BaseCard>
      <BaseCard v-if="report.issues.length" padding="sm" role="status">
        <BaseBadge tone="warning"><ExclamationTriangleIcon class="size-4" />Потрібна звірка</BaseBadge>
        <ul class="mt-2 list-disc pl-5 text-sm"><li v-for="issue in report.issues" :key="issue">{{ issue }}</li></ul>
      </BaseCard>
      <BaseCard padding="sm" class="space-y-2">
        <h2 class="flex items-center gap-2 font-semibold"><CubeIcon class="size-5 text-ui-accent" />Склад зараз · усі канали</h2>
        <div class="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4 [&_b]:block">
          <span>У наявності <b>{{ report.stock.units }} шт.</b></span>
          <span>У резерві <b>{{ report.stock.reserved }} шт.</b></span>
          <span>Собівартість <b>{{ money(inventory) }}</b></span>
          <span>За цінами сайту <b>{{ money(report.stock.retail_minor) }}</b></span>
        </div>
      </BaseCard>
      <section v-for="group in groups" :key="group.title" class="min-w-0 space-y-2">
        <h2 class="font-semibold">{{ group.title }}</h2>
        <div v-if="group === groups[1]" class="space-y-2 xl:hidden">
          <BaseCard v-for="sale in report.products" :key="sale.channel + sale.product_id" padding="sm" class="space-y-3">
            <ProductPreviewLink v-if="sale.product_id" :product-id="sale.product_id" :name="sale.name" :image="sale.display_image_url"
              thumbnail :sale="sale" :period="period" />
            <strong v-else>{{ sale.name }}</strong>
            <p class="text-xs text-ui-secondary">{{ names[sale.channel] }} · Продано {{ sale.units ?? '—' }} шт.</p>
            <div class="grid grid-cols-2 gap-2 text-sm">
              <span>Продажі <b class="block">{{ money(sale.gross_minor) }}</b></span>
              <span>Повернення <b class="block">{{ money(sale.refunds_minor) }}</b></span>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
              Майстрам <StatisticsSaleRewards :sale="sale" />
            </div>
            <BaseBadge v-if="sale.issues.length" tone="warning">Потрібна звірка ({{ sale.issues.length }})</BaseBadge>
          </BaseCard>
        </div>
        <BaseTable :wrapper-class="group === groups[1] && group.rows.length ? 'hidden xl:block' : ''" dense :caption="group.title" min-width="77rem" :empty="!group.rows.length" empty-title="За цей період продажів немає">
          <template #head><tr>
            <th scope="col">{{ group.title }}</th>
            <th v-for="[key, label] in columns" :key="key" scope="col" class="!whitespace-normal !text-right">{{ label }}</th>
          </tr></template>
          <tr v-for="({ label, row, sale, note, issues }, index) in group.rows" :key="index" :class="{ 'bg-ui-subtle font-semibold': row === report.total }">
            <th scope="row" class="min-w-60 max-w-xs !whitespace-normal break-words text-left">
              <ProductPreviewLink v-if="sale?.product_id" :product-id="sale.product_id" :name="sale.name" :image="sale.display_image_url"
                thumbnail :sale="sale" :period="period" />
              <BaseBadge v-else-if="'channel' in row && !sale" :tone="row.channel === 'shop' ? 'info' : 'success'">
                <component :is="row.channel === 'shop' ? GlobeAltIcon : BuildingStorefrontIcon" class="size-4" />{{ label }}
              </BaseBadge>
              <template v-else>{{ label }}</template>
              <div v-if="note" class="text-xs font-normal text-ui-secondary">{{ note }}</div>
              <details v-if="issues.length" class="mt-1 text-xs font-normal">
                <summary class="cursor-pointer text-ui-secondary">Потрібна звірка ({{ issues.length }})</summary>
                <ul class="list-disc pl-4"><li v-for="issue in issues" :key="issue">{{ issue }}</li></ul>
              </details>
            </th>
            <td v-for="[key] in columns" :key="key" class="whitespace-nowrap !text-right tabular-nums">
              <StatisticsSaleRewards v-if="key === 'rewards_minor' && sale" :sale="sale" />
              <BaseBadge v-else-if="key === 'refunds_minor' && row.refunds_minor > 0" tone="danger">{{ money(row.refunds_minor) }}</BaseBadge>
              <template v-else-if="key === 'after_bank_minor' && row[key] == null && beforeFeeReview(row) != null">
                {{ money(beforeFeeReview(row)) }}
                <span class="block text-xs text-ui-secondary">До звірки</span>
              </template>
              <template v-else>{{ key === 'units' ? (row.units ?? '—') : money(row[key]) }}</template>
            </td>
          </tr>
        </BaseTable>
        <p v-if="group === groups[0]" class="text-sm text-ui-secondary">
          Комісія при оплаті вказана до повернень. Суми «До звірки» враховують початкову комісію без можливого відшкодування. Загальні витрати {{ money(report.overhead_minor) }} · Податки {{ money(report.taxes_minor) }}. Прочерк означає, що даних бракує.
        </p>
      </section>
      <div v-if="report.product_count > limit" class="flex flex-wrap items-center gap-3">
        <BaseButton variant="outline" :disabled="page === 1" @click="load(page - 1)">Назад</BaseButton>
        <span>{{ page }} / {{ Math.ceil(report.product_count / limit) }}</span>
        <BaseButton variant="outline" :disabled="page * limit >= report.product_count" @click="load(page + 1)">Далі</BaseButton>
      </div>
    </template>
  </div>
</template>
