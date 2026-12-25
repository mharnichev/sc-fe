<script setup lang="ts">
import {
  ArrowPathIcon,
  ArrowRightIcon,
  PlayIcon,
} from '@heroicons/vue/24/outline'
import { scheduleMinutes } from '~/utils/dashboardSchedule'
import type { Booking, Master, MasterAvailabilityWindow, MasterService, TimeBlock } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (auth.user?.is_superuser || auth.user?.role === 'admin') {
      return navigateTo('/')
    }
  },
})

const auth = useAuthStore()
const api = useBackofficeApi()
const calendar = useBookingCalendar()
const {
  isValidBookingStatus,
  timeZone,
  todayInput,
  addDaysInput,
  toKyivIso,
  bookingStart,
  bookingEnd,
  bookingComment,
  bookingPhone,
  customerName,
  masterName,
  bookingServices,
  bookingServicesLabel,
  formatDateTime,
  formatTime,
  formatBookingStatus,
  formatDuration,
  formatPrice,
  normalizeItems,
  apiErrorMessage,
} = useBookingFormatting()

const today = todayInput()
const rangeEnd = addDaysInput(today, 13)
const workdayStart = calendar.workdayStart
const workdayEnd = calendar.workdayEnd
const workdayMinutes = calendar.toMinutes(workdayEnd) - calendar.toMinutes(workdayStart)
const availabilityDays = 30

const { data: publicMasters } = await useAsyncData('barber-dashboard-master-options', () => api.getPublicMasters())
const masterList = computed<Master[]>(() => publicMasters.value || [])
const { isBarber, linkedMaster, roleLabel } = useBackofficeAccess(masterList)
const barberId = computed(() => linkedMaster.value?.id || auth.user?.master_id || null)

const showOnboarding = ref(false)
const onboardingPlayer = ref<HTMLVideoElement | null>(null)
const playerStarted = ref(false)

const startOnboarding = async () => {
  const player = onboardingPlayer.value
  if (!player) return
  playerStarted.value = true
  try {
    await player.play()
  } catch {
    playerStarted.value = false
  }
}

watchEffect((onCleanup) => {
  const created = new Date(auth.user?.created_at || '')
  const expires = new Date(created)
  // Clamp to the last day when the following month is shorter.
  expires.setUTCMonth(created.getUTCMonth() + 2, 0)
  expires.setUTCDate(Math.min(created.getUTCDate(), expires.getUTCDate()))
  const now = Date.now()
  showOnboarding.value = isBarber.value && created.getTime() <= now && now < expires.getTime()
  playerStarted.value = false
  if (!showOnboarding.value) return

  let timer: ReturnType<typeof setTimeout>
  const scheduleExpiry = () => {
    const remaining = expires.getTime() - Date.now()
    if (remaining <= 0) {
      showOnboarding.value = false
      playerStarted.value = false
      return
    }
    timer = setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647))
  }
  scheduleExpiry()
  onCleanup(() => clearTimeout(timer))
})

const { data, pending, error, refresh } = await useAsyncData(
  'barber-dashboard',
  async () => {
    const [bookings, timeBlocks, services, availability] = await Promise.all([
      api.getMyBookings({
        date_from: toKyivIso(today, '00:00'),
        date_to: toKyivIso(addDaysInput(today, availabilityDays), '00:00'),
      }),
      api.getMyTimeBlocks(),
      barberId.value ? api.getMasterServices(barberId.value) : Promise.resolve([] as MasterService[]),
      api.getMyAvailability({
        date_from: toKyivIso(today, workdayStart),
        date_to: toKyivIso(addDaysInput(today, availabilityDays - 1), workdayEnd),
      }),
    ])

    return { bookings, timeBlocks, services, availability }
  },
  { watch: [barberId] },
)
const { data: reviewStats, pending: reviewPending, error: reviewError, refresh: refreshReviewStats } = await useAsyncData(
  'barber-dashboard-review-statistics',
  () => api.getMyRatingStatistics(),
)
const refreshAll = () => Promise.all([refresh(), refreshReviewStats()])

const bookings = computed<Booking[]>(() => normalizeItems(data.value?.bookings))
const timeBlocks = computed<TimeBlock[]>(() => normalizeItems(data.value?.timeBlocks))
const services = computed<MasterService[]>(() => normalizeItems(data.value?.services))
const availabilityWindows = computed<MasterAvailabilityWindow[]>(() => data.value?.availability || [])

const dateInputFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const shortDateFormatter = new Intl.DateTimeFormat('uk-UA', {
  timeZone,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
})

const dateInputFromDateTime = (value?: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = Object.fromEntries(dateInputFormatter.formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

const formatInputDate = (dateInput: string) => shortDateFormatter.format(new Date(toKyivIso(dateInput, '12:00')))

const minutesBetween = (start?: string | null, end?: string | null) => {
  if (!start || !end) return 0
  const startTime = new Date(start).getTime()
  const endTime = new Date(end).getTime()
  if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime <= startTime) return 0
  return Math.round((endTime - startTime) / 60000)
}

const sortBookings = (items: Booking[]) =>
  [...items].sort((first, second) => new Date(bookingStart(first)).getTime() - new Date(bookingStart(second)).getTime())

const resolveServices = (booking: Booking) =>
  bookingServices(booking, services.value)

const bookingDurationMinutes = (booking: Booking) => {
  const duration = minutesBetween(bookingStart(booking), bookingEnd(booking))
  if (duration) return duration
  return resolveServices(booking).reduce((total, service) => total + Number(service.duration_minutes || 0), 0)
}

const bookingPrice = (booking: Booking) =>
  Number(
    booking.total_amount
    ?? booking.subtotal_amount
    ?? resolveServices(booking).reduce(
      (total, service) => total + Number(booking.service_prices?.[String(service.id)] ?? service.price ?? 0),
      0,
    ),
  )

const activeBookings = computed(() => bookings.value.filter(booking => booking.status !== 'cancelled'))
const todayBookings = computed(() =>
  sortBookings(activeBookings.value.filter(booking => dateInputFromDateTime(bookingStart(booking)) === today)),
)
const nextTodayBooking = computed(() =>
  todayBookings.value.find(booking => new Date(bookingStart(booking)).getTime() >= Date.now()) || null,
)
const activeServices = computed(() => services.value.filter(service => service.is_active))
const upcomingTimeBlocks = computed(() =>
  [...timeBlocks.value]
    .filter(block => dateInputFromDateTime(block.end_at) >= today)
    .sort((first, second) => new Date(first.start_at).getTime() - new Date(second.start_at).getTime()),
)

const todayRevenue = computed(() =>
  todayBookings.value.reduce((total, booking) => total + bookingPrice(booking), 0),
)
const todayBookedMinutes = computed(() =>
  todayBookings.value.reduce((total, booking) => total + bookingDurationMinutes(booking), 0),
)

const averageServicePrice = computed(() => {
  if (!activeServices.value.length) return 0
  return activeServices.value.reduce((total, service) => total + Number(service.price || 0), 0) / activeServices.value.length
})

const averageServiceDuration = computed(() => {
  if (!activeServices.value.length) return 0
  return Math.round(activeServices.value.reduce((total, service) => total + Number(service.duration_minutes || 0), 0) / activeServices.value.length)
})

const statusBookings = computed(() => bookings.value.filter(booking => {
  if (!isValidBookingStatus(booking.status)) return false
  const date = dateInputFromDateTime(bookingStart(booking))
  return date >= today && date <= rangeEnd
}))
const statusSummaries = computed(() => {
  const colors = {
    confirmed: 'var(--bo-accent)',
    completed: 'var(--bo-info)',
    cancelled: 'var(--bo-danger)',
  }
  let offset = 0
  return Object.entries(colors).map(([status, color]) => {
    const count = statusBookings.value.filter(booking => booking.status === status).length
    const start = offset
    offset += count * 100 / (statusBookings.value.length || 1)
    return { status, color, label: formatBookingStatus(status), count, sector: `${color} ${start}% ${offset}%` }
  })
})
const ring = computed(() => statusBookings.value.length
  ? `conic-gradient(${statusSummaries.value.map(item => item.sector).join(', ')})`
  : 'var(--bo-disabled-bg)')

const selectedDate = ref(today)
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const firstColumn = new Date(today).getUTCDay() || 7
const interval = (item: { start_at: string, end_at: string }) => ({
  start: Date.parse(item.start_at),
  end: Date.parse(item.end_at),
})
const availabilityRows = computed(() => {
  const windows = availabilityWindows.value.map(interval)
  const blocks = upcomingTimeBlocks.value.map(block => ({ ...interval(block), block }))
  const visits = activeBookings.value.map(booking => {
    const start = Date.parse(bookingStart(booking))
    return { start, end: start + bookingDurationMinutes(booking) * 60000, date: dateInputFromDateTime(bookingStart(booking)), booking }
  })
  return Array.from({ length: availabilityDays }, (_, index) => {
    const date = addDaysInput(today, index)
    const day = {
      start: Date.parse(toKyivIso(date, workdayStart)),
      end: Date.parse(toKyivIso(date, workdayEnd)),
    }
    const minutes = scheduleMinutes(day, windows, blocks, visits)
    const dayVisits = visits.filter(visit => visit.date === date)
    return {
      ...minutes,
      date,
      label: formatInputDate(date),
      bookings: dayVisits.length,
      revenue: dayVisits.reduce((sum, visit) => sum + bookingPrice(visit.booking), 0),
      blocks: blocks.filter(item => item.start < day.end && item.end > day.start),
    }
  })
})
const week = computed(() => availabilityRows.value.slice(0, 7))
const rangeRevenue = computed(() => week.value.reduce((sum, day) => sum + day.revenue, 0))
const selectedDay = computed(() => availabilityRows.value.find(day => day.date === selectedDate.value))
const dayLabel = (day: typeof availabilityRows.value[number]) =>
  `${day.label} · Записи: ${day.bookings} · Зайнято: ${formatDuration(day.bookedMinutes)} · Вільно: ${formatDuration(day.freeMinutes)}`
</script>

<template>
  <div class="space-y-3 xl:space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="ui-eyebrow text-xs uppercase tracking-[0.22em] xl:text-sm xl:tracking-[0.3em]">Огляд майстра</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:text-3xl">Дашборд</h1>
        <p class="mt-1 text-xs text-ui-muted xl:text-sm">
          {{ roleLabel }}<span v-if="linkedMaster"> · {{ masterName(linkedMaster) }}</span>
        </p>
      </div>
      <BaseButton
        type="button"
        variant="neutral"
        size="sm"
        :loading="pending"
        @click="refreshAll"
      >
        <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
        {{ pending ? 'Оновлення...' : 'Оновити' }}
      </BaseButton>
    </div>

    <BaseCard v-if="showOnboarding" as="section" padding="md">
      <div class="grid items-center gap-4 md:grid-cols-2 md:gap-8">
        <div>
          <h2 class="text-xl font-semibold text-ui-primary xl:text-2xl">Як працює кабінет майстра</h2>
          <p class="mt-1 text-sm font-medium text-ui-secondary">Відеоінструкція · 4 хв 40 с</p>
          <p class="mt-3 max-w-md text-sm leading-relaxed text-ui-secondary">
            Подивіться, як додати послугу, відкрити час для запису та знайти найближчий візит.
          </p>
        </div>
        <div class="relative overflow-hidden rounded-xl bg-black">
          <video
            ref="onboardingPlayer"
            class="block w-full"
            :class="playerStarted ? 'aspect-[10/7] object-contain' : 'aspect-video object-cover'"
            :controls="playerStarted"
            playsinline
            preload="none"
            poster="/onboarding/master-guide-preview.webp"
            aria-label="Як працює кабінет майстра"
            src="/onboarding/master-guide.mp4"
          />
          <BaseButton
            v-if="!playerStarted"
            variant="ghost"
            block
            class="absolute inset-0 h-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current"
            aria-label="Відтворити відео: Як працює кабінет майстра"
            @click="startOnboarding"
          >
            <span class="flex h-14 w-14 items-center justify-center rounded-full bg-ui-success text-[var(--bo-on-action)] shadow-lg">
              <PlayIcon class="ml-1 h-6 w-6 fill-current" aria-hidden="true" />
            </span>
          </BaseButton>
        </div>
      </div>
    </BaseCard>

    <p v-if="!isBarber || !barberId" class="ui-status-warning rounded-xl px-3 py-2 text-xs xl:rounded-2xl xl:px-4 xl:py-3 xl:text-sm">
      Для повного огляду потрібен акаунт із роллю майстра або прив’язкою до профілю майстра.
    </p>

    <p v-if="error" class="ui-status-danger rounded-xl px-3 py-2 text-xs xl:rounded-2xl xl:px-4 xl:py-3 xl:text-sm">
      {{ apiErrorMessage(error, 'Не вдалося завантажити dashboard майстра.') }}
    </p>

    <ReviewsRatingSummary :stats="reviewStats" :loading="reviewPending" :error="reviewError" />

    <BaseCard as="section" padding="sm">
      <div class="flex flex-wrap items-center justify-between gap-2 xl:gap-3">
        <div>
          <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Статуси бронювань</h2>
          <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">Діапазон: {{ formatInputDate(today) }} - {{ formatInputDate(rangeEnd) }}</p>
        </div>
        <NuxtLink to="/my-bookings" class="base-button base-button--neutral min-h-8 gap-1.5 px-3 py-1.5 text-xs xl:gap-2 xl:px-4 xl:py-2 xl:text-sm">
          Мої бронювання
          <ArrowRightIcon class="h-4 w-4" aria-hidden="true" />
        </NuxtLink>
      </div>
      <div class="mt-3 flex items-center gap-4 xl:gap-8">
        <div class="relative grid h-20 w-20 shrink-0 place-items-center xl:h-24 xl:w-24">
          <div aria-hidden="true" class="status-ring absolute inset-0 rounded-full" :style="{ background: ring }" />
          <strong class="text-xl tabular-nums"><span class="sr-only">Записів: </span>{{ statusBookings.length }}</strong>
        </div>
        <dl class="grid flex-1 gap-2 md:grid-cols-3">
          <div v-for="summary in statusSummaries" :key="summary.status" class="flex items-center justify-between gap-2 text-xs sm:rounded-xl sm:bg-ui-disabled sm:p-3 xl:text-sm">
            <dt class="flex items-center gap-2 text-ui-secondary">
              <span class="h-2 w-2 shrink-0 rounded-full" :style="{ background: summary.color }" />
              {{ summary.label }}
            </dt>
            <dd class="font-semibold xl:text-xl">{{ summary.count }}</dd>
          </div>
        </dl>
      </div>
    </BaseCard>

    <div class="grid gap-2 md:grid-cols-2 xl:gap-4">
      <BaseCard as="article" padding="sm">
        <p class="text-xs text-ui-muted xl:text-sm">Сьогодні</p>
        <p class="mt-1 text-2xl font-semibold text-ui-primary xl:mt-2 xl:text-3xl">{{ todayBookings.length }}</p>
        <p class="mt-1 text-xs text-ui-muted xl:mt-2 xl:text-sm">{{ formatDuration(todayBookedMinutes) }} · {{ formatPrice(todayRevenue) }}</p>
      </BaseCard>
      <BaseCard as="article" padding="sm">
        <p class="text-xs text-ui-muted xl:text-sm">Наступний запис</p>
        <p class="mt-1 text-xl font-semibold text-ui-primary xl:mt-2 xl:text-2xl">
          {{ nextTodayBooking ? formatTime(bookingStart(nextTodayBooking)) : 'Немає' }}
        </p>
        <p class="mt-1 truncate text-xs text-ui-muted xl:mt-2 xl:text-sm">
          {{ nextTodayBooking ? `${formatDateTime(bookingStart(nextTodayBooking))} · ${bookingServicesLabel(nextTodayBooking, services)}` : 'На сьогодні наступних записів немає' }}
        </p>
      </BaseCard>
    </div>

    <div class="grid gap-3 xl:gap-4">
      <BaseCard as="section" padding="none">
        <div class="border-b border-ui px-3 py-2 xl:px-4 xl:py-3">
          <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Сьогоднішній розклад</h2>
          <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">{{ formatInputDate(today) }}</p>
        </div>
        <BaseLoader v-if="pending" label="Завантаження розкладу…" size="sm" />
        <BaseEmptyState v-else-if="!todayBookings.length" compact title="На сьогодні записів немає" />
        <div v-else class="divide-y divide-ui">
          <article v-for="booking in todayBookings.slice(0, 6)" :key="booking.id" class="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 px-3 py-2 md:grid-cols-[120px_1fr_auto] md:items-center xl:gap-3 xl:px-4 xl:py-3">
            <div>
              <p class="text-sm font-semibold text-ui-primary xl:text-base">{{ formatTime(bookingStart(booking)) }}</p>
              <p class="text-xs text-ui-muted">{{ formatTime(bookingEnd(booking)) }}</p>
            </div>
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-ui-primary xl:text-base">{{ customerName(booking) }} · {{ bookingPhone(booking) || 'Без телефону' }}</p>
              <p class="mt-0.5 truncate text-xs text-ui-muted xl:mt-1 xl:text-sm">
                {{ bookingServicesLabel(booking, services) }} · {{ bookingComment(booking) || 'Без коментаря' }}
              </p>
            </div>
            <div class="col-span-2 md:col-span-1">
              <BookingStatusBadge :status="booking.status" />
            </div>
          </article>
        </div>
      </BaseCard>
    </div>

    <div class="grid gap-3 xl:grid-cols-2 xl:gap-4">
      <BaseCard as="section" padding="sm">
        <div class="flex flex-wrap items-center justify-between gap-2 xl:gap-3">
          <div>
            <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Найближчі 7 днів</h2>
            <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">Записи та час у межах зміни {{ workdayStart }}–{{ workdayEnd }}.</p>
          </div>
          <BaseBadge tone="info" size="md">
            {{ formatPrice(rangeRevenue) }}
          </BaseBadge>
        </div>
        <div class="my-4 flex gap-4 text-xs text-ui-secondary">
          <span><i class="mr-1 inline-block h-2 w-2 rounded-full bg-ui-accent" />Зайнято</span>
          <span><i class="mr-1 inline-block h-2 w-2 rounded-full bg-ui-disabled" />Вільно</span>
        </div>
        <div class="grid grid-cols-7 gap-1">
          <button v-for="day in week" :key="day.date" type="button" class="week-column" :aria-pressed="selectedDate === day.date"
            :aria-label="dayLabel(day)" :title="dayLabel(day)" @click="selectedDate = day.date">
            <span class="text-xs font-semibold">{{ day.bookings }}</span>
            <span class="flex h-32 xl:h-52 w-2/3 flex-col justify-end overflow-hidden rounded-md">
              <span class="rounded-t-md bg-ui-disabled" :style="{ height: day.freeMinutes / workdayMinutes * 100 + '%' }" />
              <span class="bg-ui-accent" :style="{ height: day.bookedMinutes / workdayMinutes * 100 + '%' }" />
            </span>
            <span class="text-xs capitalize">{{ day.label.slice(0, 2) }} {{ day.date.slice(-2) }}</span>
          </button>
        </div>
        <p v-if="selectedDay && week.includes(selectedDay)" aria-live="polite" class="mt-3 text-xs text-ui-secondary">{{ dayLabel(selectedDay) }}</p>
      </BaseCard>

      <BaseCard as="section" padding="sm">
        <div class="flex flex-wrap items-center justify-between gap-2 xl:gap-3">
          <div>
            <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Послуги</h2>
            <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">Активні послуги персонального профілю майстра.</p>
          </div>
          <NuxtLink to="/my-services" class="base-button base-button--neutral min-h-8 gap-1.5 px-3 py-1.5 text-xs xl:gap-2 xl:px-4 xl:py-2 xl:text-sm">
            Послуги
            <ArrowRightIcon class="h-4 w-4" aria-hidden="true" />
          </NuxtLink>
        </div>

        <dl class="mt-2 grid grid-cols-3 gap-2 xl:mt-3 xl:gap-3">
          <BaseCard variant="subtle" padding="sm" class="rounded-xl xl:rounded-2xl">
            <dt class="truncate text-xs text-ui-muted xl:text-sm">Активні</dt>
            <dd class="mt-0.5 text-xl font-semibold text-ui-primary xl:mt-1 xl:text-2xl">{{ activeServices.length }}</dd>
          </BaseCard>
          <BaseCard variant="subtle" padding="sm" class="rounded-xl xl:rounded-2xl">
            <dt class="truncate text-xs text-ui-muted xl:text-sm">Тривалість</dt>
            <dd class="mt-0.5 truncate text-xl font-semibold text-ui-primary xl:mt-1 xl:text-2xl">{{ formatDuration(averageServiceDuration) }}</dd>
          </BaseCard>
          <BaseCard variant="subtle" padding="sm" class="rounded-xl xl:rounded-2xl">
            <dt class="truncate text-xs text-ui-muted xl:text-sm">Ціна</dt>
            <dd class="mt-0.5 truncate text-xl font-semibold text-ui-primary xl:mt-1 xl:text-2xl">{{ formatPrice(averageServicePrice) }}</dd>
          </BaseCard>
        </dl>

        <div class="mt-2 max-h-[16rem] divide-y divide-ui overflow-y-auto pr-1 xl:mt-3 xl:max-h-[18rem] xl:pr-2">
          <article v-for="service in activeServices" :key="service.id" class="py-2 xl:py-2.5">
            <div class="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start xl:gap-2">
              <div class="min-w-0">
                <p class="text-sm font-medium text-ui-primary">{{ service.name }}</p>
                <p v-if="service.description" class="mt-0.5 line-clamp-1 text-xs text-ui-muted">{{ service.description }}</p>
              </div>
              <div class="min-w-0">
                <p class="text-sm font-medium text-ui-secondary">{{ service.title_en || 'Без англійської назви' }}</p>
                <p v-if="service.description_en" class="mt-0.5 line-clamp-1 text-xs text-ui-muted">{{ service.description_en }}</p>
                <p v-else class="mt-0.5 text-xs text-ui-muted">Без опису англійською</p>
              </div>
              <div class="shrink-0 text-xs text-ui-muted sm:text-right">
                <p class="font-medium text-ui-primary">{{ formatPrice(service.price) }}</p>
                <p class="mt-0.5">{{ formatDuration(service.duration_minutes) }}</p>
              </div>
            </div>
          </article>
          <BaseEmptyState v-if="!activeServices.length" compact title="Активних послуг немає" />
        </div>
      </BaseCard>
    </div>

    <BaseCard as="section" padding="sm">
      <div class="flex flex-wrap items-center justify-between gap-2 xl:gap-3">
        <div>
          <h2 class="text-base font-semibold text-ui-primary xl:text-lg">Доступність</h2>
          <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">
            Вільні години на 30 днів · {{ workdayStart }}–{{ workdayEnd }}. Оберіть дату для деталей.
          </p>
        </div>
        <NuxtLink to="/my-time-blocks" class="base-button base-button--neutral min-h-8 gap-1.5 px-3 py-1.5 text-xs xl:gap-2 xl:px-4 xl:py-2 xl:text-sm">
          Доступність
          <ArrowRightIcon class="h-4 w-4" aria-hidden="true" />
        </NuxtLink>
      </div>

      <div class="mt-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div>
          <div class="grid grid-cols-7 gap-1.5 text-center text-xs">
            <span v-for="name in weekdays" :key="name" class="text-ui-muted">{{ name }}</span>
            <button v-for="(day, index) in availabilityRows" :key="day.date" type="button"
              class="calendar-day" :aria-pressed="selectedDate === day.date" :title="dayLabel(day)" :aria-label="dayLabel(day)"
              :style="{ gridColumnStart: index === 0 ? firstColumn : undefined, '--free': day.freeMinutes / workdayMinutes * 100 + '%' }"
              @click="selectedDate = day.date">
              {{ day.date.slice(-2) }}
              <span v-if="day.date.endsWith('-01')" class="block text-[10px]">{{ day.label.split(' ').at(-1) }}</span>
            </button>
          </div>
          <div class="mt-3 flex items-center justify-end gap-2 text-xs text-ui-muted">
            Немає вільного часу <span class="free-scale" /> Повний день
          </div>
        </div>
        <div v-if="selectedDay" aria-live="polite" class="space-y-2 rounded-xl bg-ui-disabled p-4 text-sm">
          <h3 class="font-semibold capitalize">{{ selectedDay.label }}</h3>
          <p v-if="!selectedDay.openMinutes" class="text-ui-muted">Не відкрито</p>
          <dl class="space-y-2 text-ui-secondary">
            <div class="flex justify-between"><dt>Відкрито</dt><dd>{{ formatDuration(selectedDay.openMinutes) }}</dd></div>
            <div class="flex justify-between"><dt>Заблоковано</dt><dd>{{ formatDuration(selectedDay.blockedMinutes) }}</dd></div>
            <div class="flex justify-between"><dt>Зайнято</dt><dd>{{ formatDuration(selectedDay.bookedMinutes) }}</dd></div>
            <div class="flex justify-between font-semibold text-ui-primary"><dt>Вільно</dt><dd>{{ formatDuration(selectedDay.freeMinutes) }}</dd></div>
          </dl>
          <p v-for="{ block } in selectedDay.blocks" :key="block.id" class="text-xs text-ui-secondary">
            {{ formatTime(block.start_at) }}–{{ formatTime(block.end_at) }} · {{ block.reason || 'Без причини' }}
          </p>
        </div>
      </div>
    </BaseCard>

  </div>
</template>

<style scoped>
.status-ring { mask: radial-gradient(circle, transparent 51%, black 52%); }
.week-column {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0;
  border-radius: 0.625rem;
}
.week-column:hover, .week-column[aria-pressed=true] { background: var(--bo-success-surface); }
.calendar-day {
  min-height: 2.5rem;
  border-radius: 0.5rem;
  font-weight: 600;
  background: color-mix(in srgb, var(--bo-accent) calc(var(--free) * 0.7), var(--bo-disabled-bg));
}
.calendar-day:hover, .calendar-day[aria-pressed=true] {
  outline: 2px solid var(--bo-text-primary);
  outline-offset: 1px;
}
.free-scale {
  width: 5rem;
  height: 0.5rem;
  border-radius: 1rem;
  background: linear-gradient(to right, var(--bo-disabled-bg), var(--bo-accent));
}
</style>
