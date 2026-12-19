<script setup lang="ts">
import { DEFAULT_DASHBOARD_PRESET, resolveDashboardPreset } from '~/utils/adminDashboard'
import { initials as reviewMasterInitials } from '@shared-utils'
import { ArrowPathIcon, CheckIcon, EyeIcon } from '@heroicons/vue/24/outline'
import type { Master } from '~/composables/useBackofficeApi'
import type { BookingReviewSummary, ReviewFilters } from '~/types/reviews'
import { formatModerationDuration, formatRating, formatReviewConversionRate, reviewModerationLabels, reviewRequestStateLabels, safeBookingReference } from '~/utils/reviews'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') return navigateTo('/')
  },
})

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const approvingIds = ref<Array<number | string>>([])
const approvalErrors = ref<Record<string, string>>({})
let disposed = false
onBeforeUnmount(() => { disposed = true })
onBeforeRouteLeave(() => { disposed = true })
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
watch(() => auth.sessionRevision, () => {
  approvingIds.value = []
  approvalErrors.value = {}
}, { flush: 'sync' })
const { apiErrorMessage, formatDateTime, masterName, normalizeItems } = useBookingFormatting()
const isAdmin = computed(() => Boolean(auth.user?.is_superuser || auth.user?.role === 'admin'))
const page = ref(1)
const pageSize = 20
const routeModerationStatus = String(route.query.moderation_status || '')
const routeRequestState = String(route.query.request_state || '')
const parsedRouteMasterId = Number.parseInt(String(route.query.master_id || ''), 10)
const routeMasterId = Number.isInteger(parsedRouteMasterId) && parsedRouteMasterId > 0 ? parsedRouteMasterId : null
const filters = reactive<ReviewFilters>({
  moderation_status: ['pending', 'approved', 'rejected'].includes(routeModerationStatus)
    ? routeModerationStatus as ReviewFilters['moderation_status']
    : '',
  master_id: routeMasterId,
  rating: null,
  submitted_from: '',
  submitted_to: '',
  request_state: ['scheduled', 'sent', 'delivered', 'submitted', 'expired', 'failed'].includes(routeRequestState)
    ? routeRequestState as ReviewFilters['request_state']
    : '',
})
const defaultPeriod = resolveDashboardPreset(DEFAULT_DASHBOARD_PRESET, useBookingFormatting().todayInput())
const metricDraft = reactive({
  date_from: defaultPeriod.dateFrom,
  date_to: defaultPeriod.dateTo,
  master_id: null as number | null,
})
const appliedMetricFilters = ref({ ...metricDraft })
const metricPeriodError = ref('')
const metricFilterCount = computed(() => [
  appliedMetricFilters.value.date_from !== defaultPeriod.dateFrom || appliedMetricFilters.value.date_to !== defaultPeriod.dateTo,
  appliedMetricFilters.value.master_id,
].filter(Boolean).length)
const listFilterCount = computed(() => [
  filters.moderation_status,
  filters.master_id,
  filters.rating,
  filters.submitted_from,
  filters.submitted_to,
  filters.request_state,
].filter(Boolean).length)

const moderationOptions = [
  { value: '', label: 'Усі статуси модерації' },
  ...Object.entries(reviewModerationLabels).map(([value, label]) => ({ value, label })),
]
const requestStateOptions = [
  { value: '', label: 'Усі стани запиту' },
  ...Object.entries(reviewRequestStateLabels).map(([value, label]) => ({ value, label })),
]
const ratingOptions = [
  { value: null, label: 'Будь-яка оцінка' },
  ...[5, 4, 3, 2, 1].map(value => ({ value, label: `${value} з 5` })),
]

const [{ data, pending, error, refresh }, { data: mastersData }, { data: metrics, pending: metricsPending, error: metricsError, refresh: refreshMetrics }] = await Promise.all([
  useAsyncData('admin-booking-reviews', () => isAdmin.value ? api.adminGetReviews(page.value, pageSize, filters) : Promise.resolve({ total: 0, page: 1, page_size: pageSize, items: [] }), { watch: [page] }),
  useAsyncData('admin-review-master-options', () => isAdmin.value ? api.adminGetMasters(1, 200) : Promise.resolve([] as Master[])),
  useAsyncData('admin-review-metrics', () => isAdmin.value
    ? api.adminGetReviewMetrics({
        date_from: appliedMetricFilters.value.date_from || undefined,
        date_to: appliedMetricFilters.value.date_to || undefined,
        master_id: appliedMetricFilters.value.master_id,
      })
    : Promise.resolve(null)),
])

const reviews = computed(() => data.value?.items || [])
const totalPages = computed(() => Math.max(1, Math.ceil((data.value?.total || 0) / pageSize)))
const masters = computed<Master[]>(() => normalizeItems<Master>(mastersData.value))
const reviewMasterAssetUrl = useAssetUrl()
const reviewMastersById = computed(() => new Map(masters.value.map(master => [master.id, master])))
const reviewMasterAvatar = (id: number) => {
  const master = reviewMastersById.value.get(id)
  return reviewMasterAssetUrl(master?.avatar || master?.avatar_url || master?.photo || master?.photo_url)
}

const permissionDenied = computed(() => !isAdmin.value || (typeof error.value === 'object' && error.value && 'response' in error.value && (error.value as { response?: { status?: number } }).response?.status === 403))
const metricsDateFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const formatMetricDate = (value: string) =>
  metricsDateFormatter.format(new Date(`${value}T00:00:00.000Z`))
const metricsTrackingFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Kyiv',
})
const formatMetricTrackingStart = (value: string | null) =>
  value ? metricsTrackingFormatter.format(new Date(value)) : 'невідомого моменту'
const metricScopeLabel = computed(() => {
  if (!metrics.value?.date_from || !metrics.value.date_to) {
    return 'Фактична когорта: усі завершені візити за весь час · Europe/Kyiv'
  }
  return `Фактична когорта: завершені візити, заплановані з ${formatMetricDate(metrics.value.date_from)} до ${formatMetricDate(metrics.value.date_to)} включно · Europe/Kyiv`
})
const reviewFormOpenValue = computed(() => {
  if (!metrics.value || metrics.value.review_form_opens_status === 'unavailable') return 'Недоступно'
  const value = metrics.value.review_form_opens ?? 0
  return metrics.value.review_form_opens_status === 'partial' ? `${value}*` : value
})
const metricCards = computed(() => [
  { label: 'Завершені візити з клієнтом', value: metrics.value?.eligible_completed_visits ?? '—' },
  { label: 'Запити створено', value: metrics.value?.requests_scheduled ?? '—' },
  { label: 'Запити надіслано', value: metrics.value?.requests_sent ?? '—' },
  { label: 'Запити доставлено', value: metrics.value?.requests_delivered ?? '—' },
  { label: 'Унікальні запити з відкритою формою', value: reviewFormOpenValue.value },
  { label: 'Подані відгуки', value: metrics.value?.submitted_reviews ?? '—' },
  { label: 'Схвалені відгуки', value: metrics.value?.approved_reviews ?? '—' },
  { label: 'Конверсія запит → відгук', value: formatReviewConversionRate(metrics.value?.review_conversion_rate) },
  { label: 'Конверсія запит → відкриття', value: formatReviewConversionRate(metrics.value?.sent_to_open_rate) },
  { label: 'Конверсія відкриття → відгук', value: formatReviewConversionRate(metrics.value?.opened_to_submitted_rate) },
  { label: 'Час модерації', value: formatModerationDuration(metrics.value?.average_moderation_time_minutes) },
])

const refreshListFirstPage = async () => {
  if (page.value === 1) {
    await refresh()
    return
  }
  page.value = 1
  await nextTick()
}
const persistListFilterQuery = () => {
  const query = { ...route.query }
  if (filters.moderation_status) query.moderation_status = filters.moderation_status
  else delete query.moderation_status
  if (filters.request_state) query.request_state = filters.request_state
  else delete query.request_state
  if (filters.master_id) query.master_id = String(filters.master_id)
  else delete query.master_id
  return router.replace({ query })
}
const applyFilters = async () => {
  await persistListFilterQuery()
  await refreshListFirstPage()
}
const clearListFilters = async () => {
  Object.assign(filters, { moderation_status: '', master_id: null, rating: null, submitted_from: '', submitted_to: '', request_state: '' })
  await persistListFilterQuery()
  await refreshListFirstPage()
}
const refreshAll = () => Promise.all([refresh(), refreshMetrics()])
const approveReview = async (review: BookingReviewSummary) => {
  if (!isAdmin.value || review.moderation_status !== 'pending' || approvingIds.value.includes(review.id)) return
  const revision = auth.sessionRevision
  const actorId = auth.user?.id
  const current = () => !disposed && isAdmin.value && auth.sessionRevision === revision && auth.user?.id === actorId
  approvingIds.value.push(review.id)
  delete approvalErrors.value[String(review.id)]
  try {
    const approved = await api.adminApproveReview(review.id)
    if (!current()) return
    if (data.value) data.value.items = data.value.items.map(item => item.id === review.id ? approved : item)
    toast.success('Відгук схвалено.')
    // The mutation succeeded; a refresh error must not invite a duplicate approval.
    const refreshed = await refreshAll().then(() => true, () => false)
    if (current() && (!refreshed || error.value || metricsError.value)) {
      toast.error('Відгук схвалено, але не вдалося оновити список або метрики. Оновіть дані.')
    }
  }
  catch (cause) {
    if (current()) approvalErrors.value[String(review.id)] = apiErrorMessage(cause, 'Не вдалося схвалити відгук.')
  }
  finally {
    if (current()) approvingIds.value = approvingIds.value.filter(id => id !== review.id)
  }
}
const validIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
const applyMetricPeriod = async () => {
  const { date_from: dateFrom, date_to: dateTo } = metricDraft
  metricPeriodError.value = ''
  if (Boolean(dateFrom) !== Boolean(dateTo)) {
    metricPeriodError.value = 'Вкажіть обидві межі періоду або залиште обидві порожніми.'
    return
  }
  if (dateFrom && dateTo) {
    if (!validIsoDate(dateFrom) || !validIsoDate(dateTo)) {
      metricPeriodError.value = 'Перевірте коректність дат періоду.'
      return
    }
    const start = new Date(`${dateFrom}T00:00:00.000Z`)
    const end = new Date(`${dateTo}T00:00:00.000Z`)
    const inclusiveDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
    if (inclusiveDays <= 0) {
      metricPeriodError.value = 'Дата початку не може бути пізнішою за дату завершення.'
      return
    }
    if (inclusiveDays > 366) {
      metricPeriodError.value = 'Період метрик не може перевищувати 366 днів.'
      return
    }
  }
  appliedMetricFilters.value = { ...metricDraft }
  await refreshMetrics()
}
type ReviewBadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
const reviewStatusTone = (status: string): ReviewBadgeTone => {
  if (['approved', 'sent', 'delivered', 'submitted'].includes(status)) return 'success'
  if (['rejected', 'failed', 'expired'].includes(status)) return 'danger'
  if (['pending', 'scheduled'].includes(status)) return 'warning'
  return 'neutral'
}
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-4">
      <div class="contents md:flex md:flex-wrap md:items-start md:justify-between md:gap-4">
        <div class="col-span-2">
          <p class="ui-eyebrow text-sm uppercase tracking-[0.3em]">Адмін · якість</p>
          <h1 class="mt-2 text-3xl font-semibold text-ui-primary">Відгуки після візиту</h1>
          <p class="mt-2 max-w-3xl text-sm leading-6 text-ui-muted">Модерація відгуків, привʼязаних до підтверджених завершених записів, та спостереження за доставкою запитів.</p>
        </div>
        <BaseButton variant="neutral" size="sm" class="w-full max-md:h-11 max-md:px-2 md:w-auto" :loading="pending || metricsPending" @click="refreshAll"><ArrowPathIcon class="h-4 w-4" />Оновити</BaseButton>
      </div>
      <BaseFilterPanel
        v-if="!permissionDenied"
        class="min-w-0 [&_.base-filter-panel__mobile-trigger]:!h-11 [&_.base-filter-panel__mobile-trigger]:!w-full [&_.base-filter-panel__mobile-trigger]:!px-2 [&_.base-filter-panel__mobile-status]:hidden"
        variant="subtle"
        padding="sm"
        aria-label="Фільтри метрик відгуків"
        :loading="metricsPending"
        :active-count="metricFilterCount"
        mobile-title="Фільтри метрик відгуків"
        mobile-trigger-label="Метрики"
        clear-keeps-open
        @open="Object.assign(metricDraft, appliedMetricFilters); metricPeriodError = ''"
        @clear="Object.assign(metricDraft, { date_from: '', date_to: '', master_id: null }); metricPeriodError = ''"
        apply-label="Застосувати до метрик"
        fields-class="md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
        @apply="applyMetricPeriod"
      >
        <BaseFilterPeriod class="col-span-full" v-model:date-from="metricDraft.date_from" v-model:date-to="metricDraft.date_to" />
        <BaseDateRange
          v-model:date-from="metricDraft.date_from"
          v-model:date-to="metricDraft.date_to"
          from-label="Дата запланованого візиту від"
          to-label="Дата запланованого візиту до"
        />
        <MasterSelect
          v-model="metricDraft.master_id"
          :masters="masters"
          label="Майстер для метрик"
          all-label="Усі майстри"
          value-type="number"
          compact
        />
      </BaseFilterPanel>
    </div>

    <p v-if="permissionDenied" class="ui-status-warning rounded-2xl px-4 py-3 text-sm">Для перегляду й модерації відгуків потрібні права адміністратора.</p>

    <template v-else>
      <section>
        <BaseLoader v-if="metricsPending" label="Завантаження метрик відгуків…" />
        <p v-else-if="metricsError" class="ui-status-danger rounded-2xl px-4 py-3 text-sm">{{ apiErrorMessage(metricsError, 'Метрики відгуків недоступні: потрібен backend metrics contract.') }}</p>
        <template v-else>
          <p v-if="metricPeriodError" class="ui-status-danger mb-3 rounded-2xl px-4 py-3 text-sm" role="alert">{{ metricPeriodError }}</p>
          <p class="mb-3 text-xs leading-5 text-ui-muted">
            {{ metricScopeLabel }}. Поля вище є чернеткою до натискання кнопки. Фільтри дати подання нижче застосовуються лише до списку вже поданих відгуків.
          </p>
          <div class="grid auto-rows-fr grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            <StatisticsStatCard v-for="card in metricCards" :key="card.label" :label="card.label" :value="card.value" class="h-full min-w-0" />
          </div>
          <p
            v-if="metrics?.review_form_opens_status === 'partial'"
            class="ui-status-warning mt-3 rounded-2xl px-4 py-3 text-sm"
          >
            * Відкриття форми зберігаються з {{ formatMetricTrackingStart(metrics.review_form_open_tracking_started_at) }}. У цій когорті є посилання, чий період дії почався раніше, тому показано лише підтверджений мінімум, а конверсії через відкриття навмисне недоступні.
          </p>
          <p
            v-else-if="metrics?.review_form_opens_status === 'unavailable'"
            class="ui-status-warning mt-3 rounded-2xl px-4 py-3 text-sm"
          >
            Усі надіслані посилання цієї когорти вже втратили чинність до початку збереження відкриттів {{ formatMetricTrackingStart(metrics.review_form_open_tracking_started_at) }}; нуль не підставляється.
          </p>
          <p
            v-if="metrics?.submitted_without_sent_count"
            class="ui-status-warning mt-3 rounded-2xl px-4 py-3 text-sm"
          >
            {{ metrics.submitted_without_sent_count }} відгуків у когорті не мають надісланого запиту й виключені з конверсії «запит → відгук».
          </p>
        </template>
      </section>

      <BaseFilterPanel
        :loading="pending"
        :active-count="listFilterCount"
        mobile-title="Фільтри списку відгуків"
        aria-label="Фільтри списку відгуків"
        fields-class="md:grid-cols-2 2xl:grid-cols-4"
        @apply="applyFilters"
        @clear="clearListFilters"
      >
        <BaseSelect v-model="filters.moderation_status" :options="moderationOptions" aria-label="Статус модерації відгуку" />
        <MasterSelect
          v-model="filters.master_id"
          :masters="masters"
          aria-label="Майстер відгуку"
          all-label="Усі майстри"
          value-type="number"
          compact
        />
        <BaseSelect v-model="filters.rating" :options="ratingOptions" aria-label="Оцінка відгуку" />
        <BaseSelect v-model="filters.request_state" :options="requestStateOptions" aria-label="Стан запиту відгуку" />
        <BaseFilterPeriod class="col-span-full" v-model:date-from="filters.submitted_from" v-model:date-to="filters.submitted_to" />
        <BaseDateRange
          v-model:date-from="filters.submitted_from"
          v-model:date-to="filters.submitted_to"
          from-label="Дата подання від"
          to-label="Дата подання до"
          class="col-span-full"
        />
      </BaseFilterPanel>

      <section class="min-w-0 space-y-5">
        <p v-if="error" class="ui-status-danger rounded-2xl px-4 py-3 text-sm">{{ apiErrorMessage(error, 'Не вдалося завантажити відгуки. Потрібен backend review list contract.') }}</p>
        <BaseTable
          sticky-actions
          caption="Відгуки після візиту"
          min-width="900px"
          :loading="pending"
          loading-label="Завантаження відгуків…"
          :empty="!reviews.length && !error"
          empty-title="За вибраними фільтрами відгуків немає"
        >
          <template #head>
            <tr class="text-xs uppercase tracking-[0.12em]">
              <th scope="col" class="w-px whitespace-nowrap">Майстер</th><th>Запис</th><th>Оцінка</th><th>Модерація</th><th>Запит</th><th>Подано</th><th><span class="sr-only">Дії</span></th>
            </tr>
          </template>
              <tr v-for="review in reviews" :key="review.id">
                <td class="w-px">
                  <NuxtLink
                    :to="`/masters/${review.master_id}/services`"
                    :aria-label="`Послуги майстра: ${masterName(review.master)}`"
                    :title="masterName(review.master)"
                    class="relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-ui bg-ui-subtle text-xs font-semibold text-ui-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span aria-hidden="true">{{ reviewMasterInitials(masterName(review.master)) || '—' }}</span>
                    <img v-if="reviewMasterAvatar(review.master_id)" :src="reviewMasterAvatar(review.master_id)" alt="" loading="lazy"
                      class="absolute inset-0 h-full w-full object-cover" @error="($event.target as HTMLImageElement).hidden = true">
                  </NuxtLink>
                </td>
                <td class="text-ui-secondary">{{ safeBookingReference(review.booking_reference) }}</td>
                <td><BaseBadge tone="warning">{{ formatRating(review.rating) }} ★</BaseBadge></td>
                <td><BaseBadge :tone="reviewStatusTone(review.moderation_status)">{{ reviewModerationLabels[review.moderation_status] }}</BaseBadge></td>
                <td><BaseBadge v-if="review.request_state" :tone="reviewStatusTone(review.request_state)">{{ reviewRequestStateLabels[review.request_state] }}</BaseBadge><span v-else class="text-ui-muted">—</span></td>
                <td class="text-ui-secondary">{{ formatDateTime(review.submitted_at) }}</td>
                <td class="text-right">
                  <div class="flex items-center justify-end gap-2">
                    <BaseButton v-if="isAdmin && review.moderation_status === 'pending'" type="button" variant="success" size="sm" class="h-11 w-11 shrink-0 !p-0" :loading="approvingIds.includes(review.id)" loading-label="Схвалення відгуку" :aria-label="`Схвалити відгук ${safeBookingReference(review.booking_reference)}`" @click="approveReview(review)"><CheckIcon class="h-4 w-4" aria-hidden="true" /></BaseButton>
                    <NuxtLink :to="`/reviews/${review.id}`" class="base-button base-button--neutral h-11 w-11 shrink-0 p-0" :aria-label="`Деталі відгуку #${review.id}`"><EyeIcon class="h-4 w-4" aria-hidden="true" /></NuxtLink>
                  </div>
                  <p v-if="approvalErrors[String(review.id)]" class="mt-1 max-w-64 text-xs text-ui-danger" role="alert">{{ approvalErrors[String(review.id)] }}</p>
                </td>
              </tr>
        </BaseTable>

        <div v-if="totalPages > 1" class="flex items-center justify-between gap-3">
          <BaseButton variant="neutral" :disabled="page <= 1" @click="page -= 1">Назад</BaseButton><span class="text-sm text-ui-muted">Сторінка {{ page }} з {{ totalPages }}</span><BaseButton variant="neutral" :disabled="page >= totalPages" @click="page += 1">Далі</BaseButton>
        </div>
      </section>
    </template>
  </div>
</template>
