<script setup lang="ts">
import {
  ArrowPathIcon,
  ArrowRightIcon,
  PlayIcon,
} from '@heroicons/vue/24/outline'
import type { Booking, Master, MasterAvailabilityWindow, MasterService, TimeBlock } from '~/composables/useBackofficeApi'

type AvailabilityTone = 'available' | 'partial' | 'blocked' | 'closed'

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
  statuses,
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
const rangeEnd = addDaysInput(today, 14)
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
      api.getMyBookings({ date_from: today, date_to: rangeEnd }),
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
const rangeRevenue = computed(() =>
  activeBookings.value.reduce((total, booking) => total + bookingPrice(booking), 0),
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

const daySummaries = computed(() =>
  Array.from({ length: 7 }, (_, index) => {
    const date = addDaysInput(today, index)
    const dayBookings = activeBookings.value.filter(booking => dateInputFromDateTime(bookingStart(booking)) === date)
    const dayBlocks = upcomingTimeBlocks.value.filter(block => dateInputFromDateTime(block.start_at) === date)
    const bookedMinutes = dayBookings.reduce((total, booking) => total + bookingDurationMinutes(booking), 0)
    const busyPercent = Math.min(100, Math.round((bookedMinutes / workdayMinutes) * 100))

    return {
      date,
      label: formatInputDate(date),
      bookings: dayBookings.length,
      blocks: dayBlocks.length,
      bookedMinutes,
      busyPercent,
    }
  }),
)

const statusSummaries = computed(() =>
  statuses
    .map(status => ({
      status,
      label: formatBookingStatus(status),
      count: bookings.value.filter(booking => booking.status === status).length,
    })),
)


const timeBlockOverlapMinutes = (block: TimeBlock, dateInput: string) => {
  const workStart = new Date(toKyivIso(dateInput, workdayStart)).getTime()
  const workEnd = new Date(toKyivIso(dateInput, workdayEnd)).getTime()
  const blockStart = new Date(block.start_at).getTime()
  const blockEnd = new Date(block.end_at).getTime()

  if ([workStart, workEnd, blockStart, blockEnd].some(Number.isNaN)) return 0

  const overlapStart = Math.max(workStart, blockStart)
  const overlapEnd = Math.min(workEnd, blockEnd)
  if (overlapEnd <= overlapStart) return 0

  return Math.round((overlapEnd - overlapStart) / 60000)
}

const availabilityOverlapMinutes = (window: MasterAvailabilityWindow, dateInput: string) => {
  const workStart = new Date(toKyivIso(dateInput, workdayStart)).getTime()
  const workEnd = new Date(toKyivIso(dateInput, workdayEnd)).getTime()
  const windowStart = new Date(window.start_at).getTime()
  const windowEnd = new Date(window.end_at).getTime()

  if ([workStart, workEnd, windowStart, windowEnd].some(Number.isNaN)) return 0

  const overlapStart = Math.max(workStart, windowStart)
  const overlapEnd = Math.min(workEnd, windowEnd)
  if (overlapEnd <= overlapStart) return 0

  return Math.round((overlapEnd - overlapStart) / 60000)
}

const availabilityBadgeTone = (tone: AvailabilityTone) => ({
  available: 'success',
  partial: 'warning',
  blocked: 'danger',
  closed: 'neutral',
} as const)[tone]

const availabilityRows = computed(() =>
  Array.from({ length: availabilityDays }, (_, index) => {
    const date = addDaysInput(today, index)
    const blocks = upcomingTimeBlocks.value
      .map(block => ({
        block,
        minutes: timeBlockOverlapMinutes(block, date),
      }))
      .filter(segment => segment.minutes > 0)
    const openSegments = availabilityWindows.value
      .map(window => ({
        window,
        minutes: availabilityOverlapMinutes(window, date),
      }))
      .filter(segment => segment.minutes > 0)

    const manualBlockedMinutes = Math.min(
      workdayMinutes,
      blocks.reduce((total, segment) => total + segment.minutes, 0),
    )
    const openMinutes = Math.min(
      workdayMinutes,
      openSegments.reduce((total, segment) => total + segment.minutes, 0),
    )
    const availableMinutes = Math.max(0, openMinutes - manualBlockedMinutes)
    const busyPercent = Math.min(100, Math.round((openMinutes / workdayMinutes) * 100))
    const tone: AvailabilityTone = openMinutes <= 0
      ? 'closed'
      : manualBlockedMinutes >= openMinutes
        ? 'blocked'
        : openMinutes < workdayMinutes || manualBlockedMinutes > 0
          ? 'partial'
          : 'available'
    const status = openMinutes <= 0
        ? 'Не відкрито'
        : manualBlockedMinutes >= openMinutes
          ? 'Повністю заблоковано'
          : openMinutes < workdayMinutes || manualBlockedMinutes > 0
            ? 'Частково відкрито'
            : 'Відкрито'

    return {
      date,
      label: formatInputDate(date),
      blocks,
      blockedMinutes: manualBlockedMinutes,
      openSegments,
      openMinutes,
      availableMinutes,
      busyPercent,
      status,
      tone,
    }
  }),
)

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
          <button
            v-if="!playerStarted"
            type="button"
            class="absolute inset-0 flex items-center justify-center bg-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
            aria-label="Відтворити відео: Як працює кабінет майстра"
            @click="startOnboarding"
          >
            <span class="flex h-14 w-14 items-center justify-center rounded-full bg-[#f4fff8] text-[#101a14] shadow-lg">
              <PlayIcon class="ml-1 h-6 w-6 fill-current" aria-hidden="true" />
            </span>
          </button>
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
      <div class="mt-2 grid grid-cols-3 gap-2 xl:mt-3 xl:gap-3">
        <BaseCard v-for="summary in statusSummaries" :key="summary.status" variant="subtle" padding="sm" class="rounded-xl xl:rounded-2xl">
          <p class="truncate text-xs text-ui-muted xl:text-sm">{{ summary.label }}</p>
          <p class="mt-0.5 text-xl font-semibold text-ui-primary xl:mt-1 xl:text-2xl">{{ summary.count }}</p>
        </BaseCard>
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
            <p class="mt-0.5 text-xs text-ui-muted xl:mt-1 xl:text-sm">Заповнення відносно робочого дня {{ workdayStart }}-{{ workdayEnd }}.</p>
          </div>
          <BaseBadge tone="info" size="md">
            {{ formatPrice(rangeRevenue) }}
          </BaseBadge>
        </div>
        <div class="mt-2 space-y-2 xl:mt-3 xl:space-y-3">
          <div v-for="day in daySummaries" :key="day.date" class="space-y-1.5 xl:space-y-2">
            <div class="flex items-center justify-between gap-3 text-xs xl:gap-4 xl:text-sm">
              <span class="font-medium text-ui-primary">{{ day.label }}</span>
              <span class="truncate text-right text-ui-muted">
                {{ `${day.bookings} записів · ${formatDuration(day.bookedMinutes)}` }}
              </span>
            </div>
            <div class="h-2 overflow-hidden rounded-full bg-ui-disabled">
              <div
                class="h-full rounded-full bg-ui-accent"
                :style="{ width: `${day.busyPercent}%` }"
              />
            </div>
            <p v-if="day.blocks" class="text-xs text-ui-muted">Блокування часу: {{ day.blocks }}</p>
          </div>
        </div>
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
            Місяць вперед за відкритими інтервалами {{ workdayStart }}-{{ workdayEnd }}.
          </p>
        </div>
        <NuxtLink to="/my-time-blocks" class="base-button base-button--neutral min-h-8 gap-1.5 px-3 py-1.5 text-xs xl:gap-2 xl:px-4 xl:py-2 xl:text-sm">
          Доступність
          <ArrowRightIcon class="h-4 w-4" aria-hidden="true" />
        </NuxtLink>
      </div>

      <BaseTable
        dense
        caption="Доступність майстра на місяць"
        wrapper-class="availability-table-scroll mt-2 rounded-xl xl:mt-3 xl:rounded-2xl"
        min-width="clamp(680px, 60vw, 760px)"
        table-class="text-xs xl:text-sm"
      >
        <template #head>
          <tr>
            <th>Дата</th>
            <th>Статус</th>
            <th>Відкрито</th>
            <th>Доступно</th>
            <th>Блокування часу</th>
          </tr>
        </template>
            <tr v-for="row in availabilityRows" :key="row.date">
              <td data-label="Дата" class="px-3 py-2 xl:px-4 xl:py-3">
                <p class="font-medium text-ui-primary">{{ row.label }}</p>
                <p class="mt-1 text-xs text-ui-muted">{{ `${workdayStart}-${workdayEnd}` }}</p>
              </td>
              <td data-label="Статус" class="px-3 py-2 xl:px-4 xl:py-3">
                <BaseBadge :tone="availabilityBadgeTone(row.tone)">
                  {{ row.status }}
                </BaseBadge>
              </td>
              <td data-label="Відкрито" class="px-3 py-2 xl:px-4 xl:py-3">
                <p class="font-medium text-ui-primary">{{ formatDuration(row.openMinutes) }}</p>
                <div class="mt-2 h-2 overflow-hidden rounded-full bg-ui-disabled">
                  <div class="h-full rounded-full bg-ui-success" :style="{ width: `${row.busyPercent}%` }" />
                </div>
              </td>
              <td data-label="Доступно" class="px-3 py-2 text-ui-secondary xl:px-4 xl:py-3">{{ formatDuration(row.availableMinutes) }}</td>
              <td data-label="Блокування часу" class="min-w-[210px] whitespace-normal">
                <div v-if="row.blocks.length" class="space-y-1">
                  <p v-for="segment in row.blocks.slice(0, 2)" :key="segment.block.id" class="text-sm text-ui-secondary">
                    {{ formatTime(segment.block.start_at) }}-{{ formatTime(segment.block.end_at) }} · {{ segment.block.reason || 'Без причини' }}
                  </p>
                  <p v-if="row.blocks.length > 2" class="text-xs text-ui-muted">
                    +{{ row.blocks.length - 2 }} ще
                  </p>
                </div>
                <span v-else class="text-ui-muted">{{ '-' }}</span>
              </td>
            </tr>
      </BaseTable>
    </BaseCard>

  </div>
</template>

<style scoped>
@media (max-width: 767px) {
  .availability-table-scroll {
    margin-left: -1rem;
    margin-right: -1rem;
    border-left-width: 0;
    border-right-width: 0;
    border-radius: 0;
  }

}
</style>
