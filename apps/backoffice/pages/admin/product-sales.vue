<script setup lang="ts">
import { salesErrorDetail } from '~/utils/orderSales'
import { useCommerceDialog } from '~/components/modals/commerce/useCommerceDialog'
import type { Master, Product } from '~/composables/useBackofficeApi'
import { productDisplayImages } from '~/utils/productImages'
import { CheckCircleIcon, ClockIcon, XCircleIcon, ExclamationTriangleIcon, PhotoIcon, CalendarDaysIcon, ClipboardDocumentListIcon, MagnifyingGlassIcon, UserIcon, ArrowPathIcon, ChevronLeftIcon, ChevronRightIcon, EyeIcon, ArrowLeftIcon } from '@heroicons/vue/24/outline'
import type { PosPage, PosSaleDetail, PosSaleSummary } from '~/types/posSale'
import { posBlockingReasons, posMoney } from '~/composables/usePosSale'
definePageMeta({ middleware: () => { const auth = useAuthStore(); if (!auth.user?.is_active || !auth.user.is_superuser) return navigateTo('/orders/pos') } })
withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const api = useApi(), auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const textQuery = (key: string) => typeof route.query[key] === 'string' ? route.query[key] as string : ''
const query = ref(textQuery('q').trim().slice(0, 120))
const status = ref(['pending', 'confirmed', 'paid', 'completed', 'cancelled'].includes(textQuery('order_status')) ? textQuery('order_status') : '')
const employee = ref(/^[1-9]\d*$/.test(textQuery('employee_user_id')) ? textQuery('employee_user_id') : '')
const from = ref(/^\d{4}-\d{2}-\d{2}$/.test(textQuery('date_from')) ? textQuery('date_from') : '')
const to = ref(/^\d{4}-\d{2}-\d{2}$/.test(textQuery('date_to')) ? textQuery('date_to') : '')
const applied = ref<Record<string, string | number>>({})
const page = ref(/^[1-9]\d*$/.test(textQuery('page')) ? Number(textQuery('page')) : 1)
const initialSale = Number(textQuery('sale'))
const selectedFilters = () => {
 const next: Record<string, string | number> = {}
 if(query.value.trim()) next.q=query.value.trim().slice(0,120)
 if(status.value) next.order_status=status.value
 if(employee.value) next.employee_user_id=Number(employee.value)
 if(from.value) next.date_from=from.value
 if(to.value) next.date_to=to.value
 return next
}
applied.value = selectedFilters()
const resetDraft = () => {
 query.value = String(applied.value.q ?? '')
 status.value = String(applied.value.order_status ?? '')
 employee.value = String(applied.value.employee_user_id ?? '')
 from.value = String(applied.value.date_from ?? '')
 to.value = String(applied.value.date_to ?? '')
}
const syncUrl = (sale: number | null = null) => {
 const next = { ...route.query }
 for (const key of ['q', 'order_status', 'employee_user_id', 'date_from', 'date_to', 'page', 'sale']) delete next[key]
 for (const [key, value] of Object.entries(applied.value)) next[key] = String(value)
 if (page.value > 1) next.page = String(page.value)
 if (sale) next.sale = String(sale)
 return JSON.stringify(next) === JSON.stringify(route.query) ? Promise.resolve() : router.replace({ query: next })
}
const rows = shallowRef<PosPage<PosSaleSummary>>({items:[],total:0,page:1,page_size:20}), detail = shallowRef<PosSaleDetail | null>(null)
const reviewReasons = computed(() => posBlockingReasons(detail.value?.blocking_reasons))
const loading = ref(false), detailBusy = ref(false), error = ref(''), detailError = ref('')
let generation = 0, detailGeneration = 0
const date = (value: string | null) => value ? new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(value)) : '—'
const orderLabels: Record<string,string> = {pending:'Очікує',confirmed:'Підтверджено',paid:'Оплачено',completed:'Завершено',cancelled:'Скасовано'}
const paymentLabels: Record<string,string> = {not_started:'Не почато',pending:'Очікує',processing:'Перевіряється',paid:'Оплачено',failed:'Помилка',expired:'Строк минув',reversed:'Скасовано банком',unknown:'Потребує перевірки'}
const receiptLabels: Record<string,string> = {not_requested:'Ще немає',pending:'Обробляється',accepted:'Готовий',failed:'Помилка',requires_review:'Потребує перевірки'}
const handoverLabels: Record<string,string> = {not_ready:'Ще не видано',ready:'Можна видати',handed_over:'Видано'}
const workflowLabels: Record<string,string> = {prepared:'Підготовлено',creating_invoice:'Створюється QR',awaiting_payment:'Очікує оплати',payment_processing:'Оплата перевіряється',paid_receipt_pending:'Оплачено, очікує чека',ready_to_handover:'Готово до видачі',completed:'Завершено',requires_review:'Потрібна перевірка'}
const load = async (keepDetail = false) => {
 const v=++generation; loading.value=true;error.value=''
 if (!keepDetail) { detail.value=null;detailBusy.value=false;detailGeneration++ }
 if (!auth.user?.is_active || !auth.user.is_superuser) { rows.value={items:[],total:0,page:1,page_size:20};loading.value=false;return }
 try { const result=await api<PosPage<PosSaleSummary>>('/backoffice/pos/sales',{query:{...applied.value,page:page.value,page_size:20},retry:0,cache:'no-store'});if(v===generation)rows.value=result }
 catch { if(v===generation){rows.value={items:[],total:0,page:1,page_size:20};error.value='Історія продажів недоступна. Перевірте доступ або повторіть запит.'} }
 finally {if(v===generation)loading.value=false}
}
const updateList = async () => {
 loading.value = true
 try { await syncUrl(); await load() }
 catch { error.value = 'Історія продажів недоступна. Перевірте доступ або повторіть запит.' }
 finally { loading.value = false }
}
const filterError = computed(() => from.value && to.value && from.value > to.value
 ? 'Дата початку має бути раніше або збігатися з датою завершення.'
 : employee.value && (!/^[1-9]\d*$/.test(employee.value) || !Number.isSafeInteger(Number(employee.value)))
 ? 'Вкажіть додатний цілий ID працівника.' : '')
const apply = async () => {
 if (loading.value || filterError.value) return
 applied.value=selectedFilters();page.value=1
 await updateList()
}
const changePage = async (value: number) => { if (loading.value) return; page.value = value; await updateList() }
const open = async (id: number, reread = false) => {
 if (!auth.user?.is_active || !auth.user.is_superuser || !Number.isSafeInteger(id) || id <= 0 || detailBusy.value) return false
 const v = ++detailGeneration
 detailBusy.value = true
 error.value = ''; detailError.value = ''
 if (!reread) detail.value = null
 try {
  await syncUrl(id)
  if (v !== detailGeneration) return false
  const result = await api<PosSaleDetail>(`/backoffice/pos/sales/${id}`, { retry: 0, cache: 'no-store' })
  if (result.order_id !== id || (reread && detail.value && result.revision < detail.value.revision)) throw new Error('Invalid sale detail')
  if (v !== detailGeneration) return false
  const statusChanged = reread && (detail.value?.order_status !== result.order_status
    || detail.value?.refunded !== result.refunded || detail.value?.stock_outcome !== result.stock_outcome)
  detail.value = result
  if (statusChanged) void load(true)
  return true
 } catch {
  if (v === detailGeneration) {
   if (reread) detailError.value = 'Не вдалося перечитати деталі продажу.'
   else error.value = 'Деталі продажу недоступні.'
  }
  return false
 } finally { if (v === detailGeneration) detailBusy.value = false }
}
const readDetail = async (id: number) => await open(id, true) ? detail.value : null
const cancelReason = ref('')
const reconciled = ref(false)
const cancelling = ref(false)
const canCancel = computed(() => auth.user?.is_active && auth.user.is_superuser
  && detail.value?.can_manual_cancel && !detail.value.payment.invoice_id
  && ['pending', 'confirmed'].includes(detail.value.order_status))
watch(detail, () => {
  cancelReason.value = ''
  reconciled.value = false
  cancelling.value = false
}, { flush: 'sync' })

const cancelSale = async () => {
  const sale = detail.value
  const reason = cancelReason.value.trim()
  if (!sale || !canCancel.value || cancelling.value || detailBusy.value || !reconciled.value || reason.length < 3) return
  cancelling.value = true
  detailError.value = ''
  let message = 'Не вдалося підтвердити скасування. Перечитайте стан продажу.'
  try {
    await api(`/backoffice/pos/sales/${sale.order_id}/cancel`, {
      method: 'POST', retry: 0, headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { expected_revision: sale.revision, reason, reconciled: true },
    })
  } catch (error) {
    const code = salesErrorDetail(error).code
    if (code === 'pos_invoice_found') message = 'У mono знайдено рахунок. Звірте його перед закриттям продажу.'
    if (code === 'master_mono_close_verification_unavailable') message = 'Виписка mono недоступна. Спробуйте пізніше.'
  }
  if (detail.value !== sale) return
  const updated = await readDetail(sale.order_id)
  if (detail.value === sale || (updated && detail.value === updated && updated.order_status !== 'cancelled')) {
    cancelling.value = false
    reconciled.value = false
    detailError.value = message
  }
}
watch([()=>auth.user?.id,()=>auth.sessionRevision,()=>auth.user?.is_active,()=>auth.user?.is_superuser],()=>{generation++;detailGeneration++;rows.value={items:[],total:0,page:1,page_size:20};detail.value=null;detailBusy.value=false;void load();if(Number.isSafeInteger(initialSale)&&initialSale>0)void open(initialSale)},{immediate:true,flush:'sync'})
onScopeDispose(()=>{generation++;detailGeneration++})
const DetailDialog = useCommerceDialog('sale.adminDetail')
const DetailContent = DetailDialog.Content

const { getProduct } = useBackofficeApi()
const assetUrl = useAssetUrl()
const { data: publicMasters } = useNuxtData<Master[]>('sidebar-public-masters')
const masters = computed(() => new Map((Array.isArray(publicMasters.value) ? publicMasters.value : []).map(master => [master.id, master])))
const missing = ref(new Set<string>())
type Line = PosSaleSummary['items'][number]
const line = shallowRef<Line>()
const product = shallowRef<Product>()
watch(rows, () => {
  line.value = undefined
  missing.value.clear()
})
watch(line, async (item, _, invalidate) => {
  product.value = undefined
  if (!item) return
  let active = true
  invalidate(() => { active = false })
  try {
    const result = await getProduct(item.product_id)
    if (active && result.id === item.product_id) product.value = result
  } catch { /* Keep the original sale snapshot for archived products. */ }
}, { flush: 'sync' })
const preview = computed(() => {
  const item = line.value
  if (!item) return null
  const current = product.value
  return {
    id: item.product_id, name: item.name, sku: item.sku, sold: item.quantity,
    amount_minor: item.unit_minor, image_url: item.image_url ?? null,
    variant_label: item.variant_label ?? current?.package_size ?? null,
    brand_name: current?.brand?.name ?? null, barcode: current?.barcode ?? null,
    display_image_urls: [...new Set([...productDisplayImages(item), ...productDisplayImages(current)])],
  }
})
const stockLabels = { goods_returned: 'Товар повернено на склад', reserve_released: 'Резерв знято' }
const operationLabels = { cancelled: 'Скасовано', refunded: 'Кошти повернено', goods_returned: stockLabels.goods_returned }
const paymentLabel = (sale: PosSaleSummary) => sale.refunded ? operationLabels.refunded : paymentLabels[sale.payment_status]
function statusMark(status: string) {
  switch (status) {
    case 'completed':
    case 'paid': return { tone: 'success', icon: CheckCircleIcon } as const
    case 'refunded':
    case 'confirmed': return { tone: 'info', icon: CheckCircleIcon } as const
    case 'pending':
    case 'processing': return { tone: 'warning', icon: ClockIcon } as const
    case 'failed':
    case 'reversed': return { tone: 'danger', icon: XCircleIcon } as const
    case 'unknown': return { tone: 'warning', icon: ExclamationTriangleIcon } as const
    case 'not_started': return { tone: 'neutral', icon: ClockIcon } as const
    default: return { tone: 'neutral', icon: XCircleIcon } as const
  }
}
</script>
<template>
 <div class="mx-auto max-w-7xl space-y-4">
  <header v-if="!embedded" class="flex flex-wrap items-center justify-between gap-2"><h1 class="text-2xl font-semibold">Продажі товарів</h1><NuxtLink to="/orders/pos" class="inline-flex min-h-11 items-center gap-2 text-sm underline"><ArrowLeftIcon class="h-4 w-4" aria-hidden="true" />Продати товар</NuxtLink></header>
  <BaseFilterPanel compact-mobile-actions clear-keeps-open :loading="loading" :apply-disabled="Boolean(filterError)" :active-count="Object.keys(applied).length" aria-label="Фільтри продажів" mobile-title="Фільтри продажів" fields-class="filter-columns-fluid" @open="resetDraft" @apply="apply" @clear="query='';status='';employee='';from='';to=''">
    <BaseFilterPeriod class="col-span-full" v-model:date-from="from" v-model:date-to="to" />
    <BaseInput v-model="query" type="search" label="Пошук продажу" placeholder="№, товар, SKU або працівник" maxlength="120">
      <template #icon><MagnifyingGlassIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
    </BaseInput>
    <BaseSelect v-model="status" label="Статус замовлення" :options="[{value:'',label:'Усі'},...Object.entries(orderLabels).map(([value,label])=>({value,label}))]" inline-menu>
      <template #icon><ClipboardDocumentListIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
    </BaseSelect>
    <BaseInput v-model="employee" label="ID працівника" inputmode="numeric">
      <template #icon><UserIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
    </BaseInput>
    <BaseDateRange class="md:col-span-full" v-model:date-from="from" v-model:date-to="to" from-label="Продажі з" to-label="Продажі до">
      <template #from-icon><CalendarDaysIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
      <template #to-icon><CalendarDaysIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
    </BaseDateRange>
    <template #summary><p v-if="filterError" role="alert" class="ui-status-warning rounded-xl p-3 text-sm">{{ filterError }}</p><p class="text-xs text-ui-secondary">Дати створення продажу за Києвом. Оплата, чек і видача мають окремі статуси.</p></template>
  </BaseFilterPanel>
  <p v-if="error" role="alert" class="ui-status-warning rounded-xl p-3 text-sm">{{ error }}</p>
  <BaseTable dense sticky-actions caption="Історія реальних POS-продажів" min-width="57rem" :loading="loading" :empty="!rows.items.length" empty-title="Продажів не знайдено">
    <template #head><tr><th scope="col">№</th><th scope="col">Дата</th><th>Працівник</th><th>Товари</th><th>Сума</th><th>Замовлення</th><th>Оплата</th><th>Склад</th><th class="w-px"><span class="sr-only">Деталі</span></th></tr></template>
    <tr v-for="sale in rows.items" :key="sale.order_id">
      <td class="w-px font-semibold tabular-nums">{{ sale.order_id }}</td>
      <td class="w-px text-xs tabular-nums text-ui-secondary">
        <time :datetime="sale.created_at">{{ date(sale.created_at) }}</time>
      </td>
      <td>
        <MasterProfileAvatar v-if="sale.employee.master_id" show-name :master-id="sale.employee.master_id"
          :name="sale.employee.display_name" :master="masters.get(sale.employee.master_id)" />
        <span v-else>{{ sale.employee.display_name }}</span>
      </td>
      <td>
        <BaseButton v-for="(item,index) in sale.items" :key="index" variant="unstyled" type="button"
          class="flex min-h-11 max-w-xs items-center gap-2 text-left text-sm" aria-haspopup="dialog" @click="line = item">
          <img v-if="item.image_url && !missing.has(item.image_url)" :src="assetUrl(item.image_url)" alt="" loading="lazy"
            class="h-10 w-10 shrink-0 rounded-lg border border-ui object-contain" @error="missing.add(item.image_url)">
          <PhotoIcon v-else class="h-10 w-10 shrink-0 rounded-lg bg-ui-subtle p-2 text-ui-secondary" aria-hidden="true" />
          <span class="min-w-0 break-words">{{ item.name }} <span class="whitespace-nowrap">× {{ item.quantity }}</span></span>
        </BaseButton>
      </td>
      <td class="whitespace-nowrap font-medium tabular-nums">{{ posMoney(sale.amount_minor) }}</td>
      <td v-for="(state, i) in [sale.order_status, sale.refunded ? 'refunded' : sale.payment_status]" :key="i">
        <BaseBadge :tone="statusMark(state).tone">
          <component :is="statusMark(state).icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
          {{ i ? paymentLabel(sale) : orderLabels[sale.order_status] }}
        </BaseBadge>
      </td>
      <td>
        <BaseBadge v-if="sale.stock_outcome" :tone="sale.stock_outcome === 'goods_returned' ? 'success' : 'info'">
          {{ stockLabels[sale.stock_outcome] }}
        </BaseBadge>
        <span v-else class="text-ui-secondary">—</span>
      </td>
      <td><BaseButton variant="icon" title="Деталі продажу" :disabled="detailBusy" :aria-label="`Деталі продажу #${sale.order_id}`" @click="open(sale.order_id)">
        <EyeIcon class="h-4 w-4" aria-hidden="true" />
      </BaseButton></td>
    </tr>
  </BaseTable>
  <PosProductDetails :offer="preview" @close="line = undefined" />
  <div class="flex items-center justify-between gap-2"><BaseButton variant="neutral" size="lg" :disabled="loading||page<=1" @click="changePage(page - 1)"><ChevronLeftIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Назад</BaseButton><span class="text-sm text-ui-secondary">{{ page }} / {{ Math.max(1,Math.ceil(rows.total/20)) }}</span><BaseButton variant="neutral" size="lg" :disabled="loading||page*20>=rows.total" @click="changePage(page + 1)"><ChevronRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Далі</BaseButton></div>
  <BaseLoader v-if="detailBusy" label="Завантажуємо деталі продажу" />
  <DetailContent :identity="detail?.order_id" dialog-label="Деталі продажу" @dismiss="detailGeneration++;detailBusy=false;detail=null;syncUrl()"><template #head="{close}"><ModalHeading @close="close">Продаж #{{ detail?.order_id }}</ModalHeading></template><template #body><div v-if="detail" class="space-y-4"><p class="text-sm text-ui-secondary">{{ detail.source === 'quick_pos' ? 'Швидкий POS-продаж' : 'Існуючий реальний mono-продаж' }} · {{ detail.can_check_expired_close ? 'Доступна перевірка прострочення' : detail.invoice_recovery?.can_attach ? 'Доступна звірка рахунку' : 'Лише перегляд' }}</p><p>{{ detail.employee.display_name }} · {{ date(detail.created_at) }}</p><ul class="space-y-2"><li v-for="(item, index) in detail.items" :key="index" class="flex justify-between gap-3 border-b border-ui py-2"><span class="min-w-0 break-words">{{ item.name }} · {{ item.quantity }} шт.</span><strong class="shrink-0">{{ posMoney(item.total_minor) }}</strong></li></ul><p class="text-xl font-semibold">{{ posMoney(detail.amount_minor) }}</p><dl class="grid grid-cols-2 gap-3 text-sm"><div><dt class="text-ui-secondary">Стан продажу</dt><dd>{{ detail.manual_cancel_reason ? 'Скасовано' : workflowLabels[detail.status] || detail.status }}</dd></div><div><dt class="text-ui-secondary">Статус замовлення</dt><dd>{{ orderLabels[detail.order_status] || detail.order_status }}</dd></div><div><dt class="text-ui-secondary">Оплата</dt><dd>{{ paymentLabel(detail) }}<template v-if="!detail.refunded"> · {{ date(detail.payment.confirmed_at) }}</template></dd></div><div><dt class="text-ui-secondary">Чек</dt><dd>{{ receiptLabels[detail.receipt.status] }} · {{ date(detail.receipt.recorded_at) }}</dd><dd><PosHistoryReceipt :sale="detail" /></dd></div><div><dt class="text-ui-secondary">Видача</dt><dd>{{ handoverLabels[detail.handover.status] }} · {{ date(detail.handover.handed_over_at) }}</dd></div><div><dt class="text-ui-secondary">Хто видав</dt><dd>{{ detail.handover.actor_user_id ?? '—' }}</dd></div></dl>
  <BaseCard v-if="detail.operations?.length" as="section" variant="subtle" padding="sm" class="space-y-2">
    <h3 class="font-semibold">Історія операцій</h3>
    <ol class="divide-y divide-ui text-sm">
      <li v-for="operation in detail.operations" :key="operation.kind" class="space-y-1 py-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong>{{ operationLabels[operation.kind] }}</strong>
          <time :datetime="operation.at" class="text-ui-secondary">{{ date(operation.at) }}</time>
        </div>
        <p v-if="operation.kind === 'cancelled' && detail.stock_outcome === 'reserve_released'">Резерв знято</p>
        <p class="break-words">{{ operation.external ? 'Звірку в адмінці виконав' : 'Виконавець' }} — {{ operation.actor?.display_name || 'Не вказано' }}</p>
        <p class="break-words">Причина — {{ operation.reason || 'Не вказано' }}</p>
      </li>
    </ol>
  </BaseCard>
  <div v-if="detail.status === 'requires_review' && !detail.manual_cancel_reason" class="space-y-1">
    <p v-for="reason in reviewReasons" :key="reason" class="text-sm text-ui-secondary">{{ reason }}</p>
    <BaseButton variant="ghost" size="lg" :loading="detailBusy" :disabled="cancelling" @click="open(detail.order_id, true)"><ArrowPathIcon class="h-4 w-4 shrink-0" aria-hidden="true" />Перечитати стан</BaseButton>
  </div>
  <p v-if="detailError" role="alert" class="ui-status-danger rounded-xl p-3 text-sm">{{ detailError }}</p>
  <BaseNotice v-if="detail.manual_cancel_reason" tone="success" role="status">
    Продаж скасовано. Резерв товару знято.
  </BaseNotice>
  <PosExpiredSaleClose :key="`close-${detail.order_id}`" :sale="detail" :reading="detailBusy" :read-detail="readDetail" />
  <PosInvoiceRecovery v-if="detail.invoice_recovery && !detail.payment.invoice_id" :key="detail.order_id" :order-id="detail.order_id" :revision="detail.revision" :recovery="detail.invoice_recovery" :reading="detailBusy || cancelling" :read-sale="() => open(detail?.order_id ?? 0, true)" />
  <BaseCard v-if="canCancel" as="section" variant="subtle" padding="sm" class="space-y-3">
    <BaseNotice tone="warning">
      Скасування звільнить резерв товару. Воно не скасовує рахунок у mono й не повертає кошти.
    </BaseNotice>
    <BaseInput v-model="cancelReason" label="Причина скасування" :maxlength="500" required
      hint="Щонайменше 3 символи" :disabled="cancelling || detailBusy" />
    <BaseCheckbox v-model="reconciled" :disabled="cancelling || detailBusy"
      label="Перевірено mono та Checkbox. Оплати й чека немає, товар не видано." />
    <BaseButton variant="danger-outline" block :loading="cancelling" :disabled="detailBusy || !reconciled || cancelReason.trim().length < 3" @click="cancelSale">
      Скасувати продаж
    </BaseButton>
  </BaseCard>
  </div></template></DetailContent>
 </div>
</template>
