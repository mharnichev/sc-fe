<script setup lang="ts">
import { EyeIcon } from '@heroicons/vue/24/outline'
import type { Booking, BookingStatus } from '~/composables/useBackofficeApi'

const api = useBackofficeApi()
const {
  statuses,
  todayInput,
  addDaysInput,
  bookingStart,
  bookingEnd,
  bookingComment,
  bookingPhone,
  customerName,
  bookingRedirectSourceLabel,
  isRedirectedBooking,
  bookingServicesLabel,
  formatDateTime,
  formatTime,
  formatBookingStatus,
  normalizeItems,
  normalizeTotal,
  apiErrorMessage,
  toKyivIso,
} = useBookingFormatting()

const filters = reactive({
  date_from: todayInput(),
  date_to: addDaysInput(todayInput(), 13),
  status: '',
})
const draft = reactive({ ...filters })
const activeFilterCount = computed(() => [
  filters.date_from !== todayInput() ? filters.date_from : '',
  filters.date_to !== addDaysInput(todayInput(), 13) ? filters.date_to : '',
  filters.status,
].filter(Boolean).length)

// The calendar shows inclusive dates. The API uses a half-open Kyiv interval.
const startIso = computed(() => filters.date_from ? toKyivIso(filters.date_from, '00:00') : undefined)
const endIso = computed(() => filters.date_to ? toKyivIso(addDaysInput(filters.date_to, 1), '00:00') : undefined)

const { data, pending, error, refresh } = await useAsyncData(
  'my-bookings',
  () => api.getMyBookings({
    date_from: startIso.value,
    date_to: endIso.value,
    status: filters.status as BookingStatus | '',
  }),
)

const { data: services } = await useAsyncData('my-booking-service-options', () => api.getServices())

const statusOptions = computed(() => [
  { value: '', label: 'Будь-який статус' },
  ...statuses.map(status => ({ value: status, label: formatBookingStatus(status) })),
])

const replaceBooking = (booking: Booking) => {
  if (!data.value) return
  const previous = normalizeItems(data.value)
  const inFilters = (!filters.status || booking.status === filters.status)
    && (!startIso.value || Date.parse(bookingEnd(booking)) > Date.parse(startIso.value))
    && (!endIso.value || Date.parse(bookingStart(booking)) < Date.parse(endIso.value))
  const items = previous.flatMap(item => item.id === booking.id ? (inFilters ? [booking] : []) : [item])
  if (Array.isArray(data.value)) data.value = items
  else data.value = {
    ...data.value,
    items,
    total: Math.max(0, data.value.total - (previous.length - items.length)),
  }
}
const removeBooking = (id: number) => {
  if (!data.value) return
  const previous = normalizeItems(data.value)
  const items = previous.filter(item => item.id !== id)
  if (Array.isArray(data.value)) data.value = items
  else data.value = {
    ...data.value,
    items,
    total: Math.max(0, data.value.total - (previous.length - items.length)),
  }
}
const openBooking = useBookingListModal({ personal: true, replaceBooking, removeBooking, refresh })
const bookings = computed(() => normalizeItems(data.value))
const serviceOptions = computed(() => normalizeItems(services.value))
const total = computed(() => normalizeTotal(data.value))
const todayБронювання = computed(() => bookings.value.filter(booking => bookingStart(booking).slice(0, 10) === filters.date_from))
const upcomingБронювання = computed(() => bookings.value.filter(booking => bookingStart(booking).slice(0, 10) !== filters.date_from))
const bookingSecondaryLabel = (booking: Booking) =>
  [bookingServicesLabel(booking, serviceOptions.value), bookingRedirectSourceLabel(booking), bookingComment(booking) || 'Без коментаря']
    .filter(Boolean)
    .join(' · ')

const applyFilters = async () => {
  Object.assign(filters, draft)
  await refresh()
}

const clearFilters = () => {
  draft.date_from = todayInput()
  draft.date_to = addDaysInput(todayInput(), 13)
  draft.status = ''
}

</script>

<template>
  <div class="space-y-3 xl:space-y-6">
    <div>
      <p class="text-xs uppercase tracking-[0.22em] text-ui-accent xl:text-sm xl:tracking-[0.3em]">Особистий календар</p>
      <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:mt-2 xl:text-3xl">Мої бронювання</h1>
      <p class="mt-1 text-xs text-ui-secondary xl:mt-2 xl:text-sm">Ваш список записів у часовому поясі Europe/Kyiv.</p>
    </div>

    <BaseFilterPanel
      :loading="pending"
      :active-count="activeFilterCount"
      mobile-title="Фільтри моїх бронювань"
      padding="sm"
      fields-class="md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
      @open="Object.assign(draft, filters)"
      @apply="applyFilters"
      @clear="clearFilters"
    >
      <BaseFilterPeriod class="col-span-full" v-model:date-from="draft.date_from" v-model:date-to="draft.date_to" />
      <BaseDateRange
        v-model:date-from="draft.date_from"
        v-model:date-to="draft.date_to"
        from-label="Від"
        to-label="До"
        field-class="space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm"
        input-class="w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3"
      />
      <BaseSelect v-model="draft.status" :options="statusOptions" label="Статус" aria-label="Статус бронювання" />
    </BaseFilterPanel>

    <p v-if="error" class="rounded-xl bg-ui-danger-surface px-3 py-2 text-xs text-ui-danger xl:rounded-2xl xl:px-4 xl:py-3 xl:text-sm">
      {{ apiErrorMessage(error, 'Не вдалося завантажити ваші бронювання. TODO: підтвердити підтримку endpoint /masters/me/bookings у бекенді.') }}
    </p>
    <div class="grid grid-cols-3 gap-2 xl:gap-4">
      <div class="rounded-xl bg-ui-elevated px-2 py-2 text-xs text-ui-secondary xl:rounded-[1.25rem] xl:px-4 xl:py-3 xl:text-sm">Total: {{ total }}</div>
      <div class="rounded-xl bg-ui-elevated px-2 py-2 text-xs text-ui-secondary xl:rounded-[1.25rem] xl:px-4 xl:py-3 xl:text-sm">Сьогодні: {{ todayБронювання.length }}</div>
      <div class="rounded-xl bg-ui-elevated px-2 py-2 text-xs text-ui-secondary xl:rounded-[1.25rem] xl:px-4 xl:py-3 xl:text-sm">Майбутні: {{ upcomingБронювання.length }}</div>
    </div>

    <section class="rounded-[1.25rem] border border-ui bg-ui-surface shadow-sm xl:rounded-[1.75rem]">
      <div class="border-b border-ui px-3 py-2 xl:px-5 xl:py-4">
        <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Сьогодні</h2>
      </div>
      <div v-if="pending" class="p-3 text-xs text-ui-secondary xl:p-5 xl:text-sm">Завантаження бронювань...</div>
      <div v-else-if="!todayБронювання.length" class="p-3 text-xs text-ui-secondary xl:p-5 xl:text-sm">На сьогодні бронювань немає.</div>
      <div v-else class="divide-y divide-ui">
        <article v-for="booking in todayБронювання" :key="booking.id" class="grid gap-2 px-3 py-2 text-left md:grid-cols-[160px_1fr_auto] md:items-center xl:gap-3 xl:px-5 xl:py-4">
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-ui-primary xl:text-base">{{ formatTime(bookingStart(booking)) }} - {{ formatTime(bookingEnd(booking)) }}</p>
            <p class="truncate text-[0.68rem] text-ui-secondary xl:text-xs">{{ formatDateTime(bookingStart(booking)) }}</p>
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-ui-primary xl:text-base">{{ customerName(booking) }} · {{ bookingPhone(booking) || 'Без телефону' }}</p>
            <p class="mt-0.5 truncate text-xs text-ui-secondary xl:text-sm">{{ bookingSecondaryLabel(booking) }}</p>
          </div>
          <div class="flex flex-wrap items-center justify-start gap-2 xl:gap-3">
            <BookingStatusBadge :status="booking.status" />
            <span
              v-if="isRedirectedBooking(booking)"
              class="inline-flex h-7 items-center rounded-full border border-ui-warning bg-ui-warning-surface px-2 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ui-warning xl:h-8"
            >
              Редирект
            </span>
            <BaseButton variant="ghost"
              class="!min-h-0 !p-0 inline-flex h-7 w-7 items-center justify-center rounded-full border border-ui text-ui-secondary transition hover:bg-ui-hover xl:h-8 xl:w-8"
              aria-label="Переглянути бронювання"
              title="Переглянути"
              @click="openBooking(booking.id)"
            >
              <EyeIcon class="h-3.5 w-3.5 xl:h-4 xl:w-4" aria-hidden="true" />
              <span class="sr-only">Переглянути</span>
            </BaseButton>
          </div>
        </article>
      </div>
    </section>

    <section class="rounded-[1.25rem] border border-ui bg-ui-surface shadow-sm xl:rounded-[1.75rem]">
      <div class="border-b border-ui px-3 py-2 xl:px-5 xl:py-4">
        <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Майбутні</h2>
      </div>
      <div v-if="!upcomingБронювання.length" class="p-3 text-xs text-ui-secondary xl:p-5 xl:text-sm">У цьому діапазоні майбутніх бронювань немає.</div>
      <div v-else class="divide-y divide-ui">
        <article v-for="booking in upcomingБронювання" :key="booking.id" class="grid gap-2 px-3 py-2 text-left md:grid-cols-[220px_1fr_auto] md:items-center xl:gap-3 xl:px-5 xl:py-4">
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-ui-primary xl:text-base">{{ formatDateTime(bookingStart(booking)) }}</p>
            <p class="truncate text-[0.68rem] text-ui-secondary xl:text-xs">{{ formatTime(bookingStart(booking)) }} - {{ formatTime(bookingEnd(booking)) }}</p>
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-ui-primary xl:text-base">{{ customerName(booking) }} · {{ bookingPhone(booking) || 'Без телефону' }}</p>
            <p class="mt-0.5 truncate text-xs text-ui-secondary xl:text-sm">{{ bookingSecondaryLabel(booking) }}</p>
          </div>
          <div class="flex flex-wrap items-center justify-start gap-2 xl:gap-3">
            <BookingStatusBadge :status="booking.status" />
            <span
              v-if="isRedirectedBooking(booking)"
              class="inline-flex h-7 items-center rounded-full border border-ui-warning bg-ui-warning-surface px-2 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ui-warning xl:h-8"
            >
              Редирект
            </span>
            <BaseButton variant="ghost"
              class="!min-h-0 !p-0 inline-flex h-7 w-7 items-center justify-center rounded-full border border-ui text-ui-secondary transition hover:bg-ui-hover xl:h-8 xl:w-8"
              aria-label="Переглянути бронювання"
              title="Переглянути"
              @click="openBooking(booking.id)"
            >
              <EyeIcon class="h-3.5 w-3.5 xl:h-4 xl:w-4" aria-hidden="true" />
              <span class="sr-only">Переглянути</span>
            </BaseButton>
          </div>
        </article>
      </div>
    </section>

  </div>
</template>
