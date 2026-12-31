<script setup lang="ts">
import { addDashboardDays, DEFAULT_DASHBOARD_PRESET, resolveDashboardPreset } from '~/utils/adminDashboard'
import type { CampaignOfferAnalytics } from '~/types/newMaster'
import type { MessagingCampaign } from '~/types/messaging'
import type { CampaignRun } from '~/types/segments'
import { kyivLocalToIso } from '~/utils/newMasterCampaign.mjs'

const api = useBackofficeApi()
const { canViewMessagingAnalytics } = useBackofficeAccess()
const { apiErrorMessage } = useBookingFormatting()
const campaigns = ref<MessagingCampaign[]>([])
const runs = ref<CampaignRun[]>([])
const masters = ref<Array<{ id: number; name: string }>>([])
const promotions = ref<Array<{ id: number; name_uk: string }>>([])
const campaignId = ref(0)
const runId = ref(0)
const masterId = ref(0)
const promotionId = ref(0)
const defaultPeriod = resolveDashboardPreset(DEFAULT_DASHBOARD_PRESET, useBookingFormatting().todayInput())
const periodFrom = ref(defaultPeriod.dateFrom + 'T00:00')
const periodTo = ref(addDashboardDays(defaultPeriod.dateTo, 1) + 'T00:00')
const currentFilters = () => ({
  campaignId: campaignId.value, runId: runId.value, masterId: masterId.value,
  promotionId: promotionId.value, periodFrom: periodFrom.value, periodTo: periodTo.value,
})
const defaults = currentFilters()
const applied = ref(defaults)
const restoreFilters = (filters: typeof defaults) => {
  campaignId.value = filters.campaignId
  runId.value = filters.runId
  masterId.value = filters.masterId
  promotionId.value = filters.promotionId
  periodFrom.value = filters.periodFrom
  periodTo.value = filters.periodTo
}
const analytics = ref<CampaignOfferAnalytics | null>(null)
const loading = ref(false)
const error = ref('')
let request = 0
const metrics = computed(() => analytics.value ? [
  ['Аудиторія', analytics.value.audience_size],
  ['Доступні до зв’язку', analytics.value.communication_eligible_recipients],
  ['Прийнято провайдером', analytics.value.provider_accepted],
  ['Доставлено', analytics.value.delivered],
  ['Технічні запити посилань', analytics.value.raw_link_requests],
  ['Підтверджені відкриття', analytics.value.confirmed_page_opens],
  ['Унікальні клієнти з відкриттям', analytics.value.unique_confirmed_openers],
  ['Створено бронювань', analytics.value.bookings_created],
  ['Скасовано', analytics.value.cancelled_bookings],
  ['Неявки (no-show)', analytics.value.no_show],
  ['Завершені візити зі знижкою', analytics.value.completed_visits],
  ['Унікальні клієнти, що скористалися', analytics.value.unique_customers_redeemed],
  ['Загальна знижка', `${analytics.value.total_discount_amount.toLocaleString('uk-UA')} ₴`],
  ['Спостережена виручка завершених візитів', `${analytics.value.observed_completed_revenue.toLocaleString('uk-UA')} ₴`],
  ['Конверсія у бронювання', analytics.value.booking_conversion_percent == null ? '—' : `${analytics.value.booking_conversion_percent}%`],
  ['Конверсія у використання', analytics.value.redemption_conversion_percent == null ? '—' : `${analytics.value.redemption_conversion_percent}%`],
] : [])
const loadAnalytics = async () => {
  if (!canViewMessagingAnalytics.value) return
  const current = ++request
  error.value = ''
  const from = periodFrom.value ? kyivLocalToIso(periodFrom.value) : null
  const to = periodTo.value ? kyivLocalToIso(periodTo.value) : null
  if ((periodFrom.value && !from) || (periodTo.value && !to) || (from && to && from >= to)) { error.value = 'Вкажіть коректний період: початок раніше кінця.'; return }
  applied.value = currentFilters()
  loading.value = true
  analytics.value = null
  try {
    const result = await api.getCampaignOfferAnalytics({
      ...(campaignId.value ? { campaign_id: campaignId.value } : {}),
      ...(runId.value ? { run_id: runId.value } : {}),
      ...(masterId.value ? { master_id: masterId.value } : {}),
      ...(promotionId.value ? { promotion_id: promotionId.value } : {}),
      ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}),
    })
    if (current === request) analytics.value = result
  } catch (cause) { if (current === request) error.value = apiErrorMessage(cause, 'Не вдалося завантажити аналітику.') }
  finally { if (current === request) loading.value = false }
}
watch(campaignId, async id => {
  runId.value = 0
  runs.value = []
  if (!id) return
  try { const result = await api.getCampaignRuns(id, 1, 100); if (campaignId.value === id) runs.value = result.items }
  catch (cause) { if (campaignId.value === id) error.value = apiErrorMessage(cause, 'Не вдалося завантажити запуски.') }
}, { flush: 'sync' })
onMounted(async () => {
  if (!canViewMessagingAnalytics.value) return
  try {
    const [campaignResult, masterResult, promotionResult] = await Promise.all([
      api.getMessagingCampaigns(1, 100, { view: 'campaigns' }), api.adminGetMasters(1, 200), api.adminGetPromotions(1, 200),
    ])
    campaigns.value = campaignResult.items.filter(item => item.offer_master_id)
    masters.value = (Array.isArray(masterResult) ? masterResult : masterResult.items).map(item => ({ id: item.id, name: item.full_name_uk || item.full_name || item.name || `#${item.id}` }))
    promotions.value = promotionResult.items
  } catch (cause) { error.value = apiErrorMessage(cause, 'Не вдалося завантажити фільтри.') }
  await loadAnalytics()
})
</script>

<template>
  <div class="messaging-page space-y-6" data-testid="offer-analytics-page">
    <div class="flex flex-wrap justify-between gap-3"><h1 class="text-3xl font-semibold">Аналітика персональних пропозицій</h1><NuxtLink to="/messaging/campaigns" class="text-ui-accent underline">До кампаній</NuxtLink></div>
    <p v-if="!canViewMessagingAnalytics">Аналітика доступна адміністратору.</p>
    <template v-else>
      <BaseFilterPanel
        aria-label="Фільтри аналітики" mobile-title="Фільтри аналітики" fields-class="filter-columns-fluid"
        :loading="loading" :active="Object.keys(defaults).some(key => applied[key as keyof typeof defaults] !== defaults[key as keyof typeof defaults])"
        @open="restoreFilters(applied)"
        @apply="loadAnalytics"
        clear-keeps-open
        @clear="restoreFilters({ ...defaults, periodFrom: '', periodTo: '' })"
      >
        <BaseFilterPeriod class="col-span-full" v-model:date-from="periodFrom" v-model:date-to="periodTo" exclusive-date-time />
        <BaseSelect v-model="campaignId" label="Кампанія" data-testid="analytics-campaign"
          :options="[{ value: 0, label: 'Усі' }, ...campaigns.map(item => ({ value: item.id, label: item.name }))]" />
        <BaseSelect v-model="runId" label="Запуск" :disabled="!campaignId"
          :options="[{ value: 0, label: 'Усі' }, ...runs.map(item => ({ value: item.id, label: `#${item.id}` }))]" />
        <BaseSelect v-model="masterId" label="Майстер" data-testid="analytics-master"
          :options="[{ value: 0, label: 'Усі' }, ...masters.map(item => ({ value: item.id, label: item.name }))]" />
        <BaseSelect v-model="promotionId" label="Акція" data-testid="analytics-promotion"
          :options="[{ value: 0, label: 'Усі' }, ...promotions.map(item => ({ value: item.id, label: item.name_uk }))]" />
        <BaseInput v-model="periodFrom" type="datetime-local" label="Від · Europe/Kyiv" />
        <BaseInput v-model="periodTo" type="datetime-local" label="До, виключно · Europe/Kyiv" />
        <template #after>
          <p class="text-sm text-ui-muted">Період відбирає когорту запусків за часом фіксації аудиторії (або створення до фіксації). Показники містять накопичені результати цих запусків, включно з подіями після кінця періоду.</p>
        </template>
      </BaseFilterPanel>
      <p v-if="error" role="alert" class="text-ui-danger">{{ error }}</p>
      <section v-if="analytics" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="offer-analytics-metrics"><article v-for="metric in metrics" :key="String(metric[0])" class="base-card rounded-2xl p-4"><p class="text-sm text-ui-muted">{{ metric[0] }}</p><strong class="mt-2 block text-2xl">{{ metric[1] }}</strong></article></section>
      <p class="text-sm text-ui-muted">Конверсія бронювання = створені бронювання / доступні до зв’язку; конверсія використання = унікальні клієнти із завершеним візитом / доступні до зв’язку. За відсутності знаменника показано «—». Скасування та неявки не є використанням знижки. Технічні запити, сканери та попередній перегляд посилання не є підтвердженим відкриттям. Прийняття провайдером не підтверджує доставку. Виручка спостережена, її не можна вважати додатковою.</p>
    </template>
  </div>
</template>
