<script setup lang="ts">
import type { CalendarDay } from '~/utils/bookingCalendarDay'

type LocaleCode = 'uk' | 'en'

const props = withDefaults(defineProps<{
  modelValue: string
  min: string
  max: string
  locale: LocaleCode
  disabledWeekdays?: number[]
  inline?: boolean
  availability?: Record<string, 'unknown' | 'loading' | 'available' | 'unavailable' | 'error'>
}>(), {
  disabledWeekdays: () => [],
  inline: false,
  availability: () => ({}),
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const dateLocale = computed(() => props.locale === 'en' ? 'en-US' : 'uk-UA')

const copy = computed(() => props.locale === 'en'
  ? {
      open: 'Choose date',
      selected: 'Selected date',
      close: 'Close',
      previous: 'Previous month',
      next: 'Next month',
      unavailable: 'Unavailable',
      today: 'Today',
      states: { unknown: 'Not checked', loading: 'Checking availability', available: 'Times available', unavailable: 'No times available', error: 'Availability check failed' },
    }
  : {
      open: 'Обрати дату',
      selected: 'Обрана дата',
      close: 'Закрити',
      previous: 'Попередній місяць',
      next: 'Наступний місяць',
      unavailable: 'Недоступно',
      today: 'Сьогодні',
      states: { unknown: 'Ще не перевірено', loading: 'Перевіряємо час', available: 'Є вільний час', unavailable: 'Вільного часу немає', error: 'Помилка перевірки' },
    },
)

const parseDateInput = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null

  return new Date(year, month - 1, day)
}

const formatDateInput = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const addDays = (date: Date, days: number) => {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

const addMonths = (date: Date, months: number) =>
  new Date(date.getFullYear(), date.getMonth() + months, 1)

const monthStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1)

const compareMonths = (first: Date, second: Date) =>
  first.getFullYear() * 12 + first.getMonth() - (second.getFullYear() * 12 + second.getMonth())

const todayValue = formatDateInput(new Date())
const initialVisibleDate = parseDateInput(props.modelValue) || parseDateInput(props.min) || new Date()
const visibleMonth = ref(monthStart(initialVisibleDate))

const selectedDate = computed(() => parseDateInput(props.modelValue))
const minDate = computed(() => parseDateInput(props.min))
const maxDate = computed(() => parseDateInput(props.max))

const formatFullDate = (date: Date) =>
  new Intl.DateTimeFormat(dateLocale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)

const formatSelectedDate = (date: Date) =>
  new Intl.DateTimeFormat(dateLocale.value, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(date)

const selectedDateLabel = computed(() => {
  if (!selectedDate.value) return copy.value.open
  return formatSelectedDate(selectedDate.value)
})

const monthTitle = computed(() =>
  new Intl.DateTimeFormat(dateLocale.value, {
    month: 'long',
    year: 'numeric',
  }).format(visibleMonth.value),
)

const weekdayLabels = computed(() =>
  Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(dateLocale.value, { weekday: 'short' }).format(new Date(2026, 0, 5 + index)),
  ),
)

const isDateDisabled = (date: Date) => {
  const value = formatDateInput(date)
  if (props.min && value < props.min) return true
  if (props.max && value > props.max) return true

  return props.disabledWeekdays.includes(date.getDay())
}

const calendarDays = computed<CalendarDay[]>(() => {
  const firstDay = monthStart(visibleMonth.value)
  const offset = (firstDay.getDay() + 6) % 7
  const gridStart = addDays(firstDay, -offset)

  return Array.from({ length: 42 }, (_, index) => {
    const date = addDays(gridStart, index)
    const value = formatDateInput(date)
    const disabled = isDateDisabled(date)

    return {
      value,
      label: `${formatFullDate(date)}, ${disabled ? copy.value.unavailable : copy.value.states[props.availability[value] || 'unknown']}`,
      availability: props.availability[value] || 'unknown',
      day: date.getDate(),
      currentMonth: date.getMonth() === visibleMonth.value.getMonth(),
      disabled,
      selected: props.modelValue === value,
      today: value === todayValue,
    }
  })
})

const canGoPrevious = computed(() => {
  if (!minDate.value) return true
  return compareMonths(visibleMonth.value, monthStart(minDate.value)) > 0
})

const canGoNext = computed(() => {
  if (!maxDate.value) return true
  return compareMonths(visibleMonth.value, monthStart(maxDate.value)) < 0
})

const isOpen = ref(false)
const calendarProps = computed(() => ({
  copy: copy.value,
  selectedDateLabel: selectedDateLabel.value,
  monthTitle: monthTitle.value,
  weekdayLabels: weekdayLabels.value,
  calendarDays: calendarDays.value,
  canGoPrevious: canGoPrevious.value,
  canGoNext: canGoNext.value,
  goToPreviousMonth, goToNextMonth, selectDate,
}))

const openSheet = () => {
  isOpen.value = true
}

const closeSheet = () => {
  isOpen.value = false
}

const goToPreviousMonth = () => {
  if (!canGoPrevious.value) return
  visibleMonth.value = addMonths(visibleMonth.value, -1)
}

const goToNextMonth = () => {
  if (!canGoNext.value) return
  visibleMonth.value = addMonths(visibleMonth.value, 1)
}

const selectDate = (day: CalendarDay) => {
  if (day.disabled) return

  emit('update:modelValue', day.value)
  if (!props.inline) closeSheet()
}

watch(
  () => props.modelValue,
  (value) => {
    const date = parseDateInput(value)
    if (date) {
      visibleMonth.value = monthStart(date)
    }
  },
)
</script>

<template>
  <p class="mb-2 text-xs text-white/65" role="status">{{ locale === 'en' ? 'Green: times available · Grey: no times · Amber: check failed · Pulsing: checking · Outline: not checked' : 'Зелений: є час · Сірий: немає · Жовтий: помилка · Пульсація: перевірка · Контур: не перевірено' }}</p>
  <div class="booking-date-picker">
    <button
      v-if="!inline"
      type="button"
      class="flex min-h-14 w-full items-center justify-between gap-3 border border-white/15 bg-white/[0.04] px-4 py-3 text-left text-white transition hover:border-white/40 hover:bg-white/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/55 md:hidden"
      :aria-expanded="isOpen"
      aria-controls="booking-calendar-mobile"
      @click="openSheet"
    >
      <span>
        <span class="block text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-white/45">{{ copy.selected }}</span>
        <span class="mt-1 block text-base font-semibold leading-tight">{{ selectedDateLabel }}</span>
      </span>
      <svg class="h-5 w-5 shrink-0 text-white/60" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 4.5h10A1.5 1.5 0 0 1 16.5 6v9A1.5 1.5 0 0 1 15 16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z" stroke="currentColor" stroke-width="1.5" />
        <path d="M6.5 3.5v3M13.5 3.5v3M3.8 8.2h12.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>

    <div
      :class="
        inline
          ? 'booking-calendar--inline block'
          : 'hidden md:block'
      "
    >
      <div class="flex items-center justify-between gap-3">
        <BaseButton
          type="button"
          variant="outline-light"
          shape="circle"
          size="xs"
          :disabled="!canGoPrevious"
          :aria-label="copy.previous"
          @click="goToPreviousMonth"
        >
          <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </BaseButton>
        <p class="text-sm font-semibold capitalize text-white">{{ monthTitle }}</p>
        <BaseButton
          type="button"
          variant="outline-light"
          shape="circle"
          size="xs"
          :disabled="!canGoNext"
          :aria-label="copy.next"
          @click="goToNextMonth"
        >
          <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M7.5 4.5 13 10l-5.5 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </BaseButton>
      </div>

      <div
        class="booking-calendar__weekdays grid grid-cols-7 text-center font-semibold uppercase text-white/40"
        :class="inline ? 'mt-3 gap-0.5 text-[0.58rem] tracking-[0.08em]' : 'mt-4 gap-1 text-[0.62rem] tracking-[0.12em]'"
      >
        <span v-for="weekday in weekdayLabels" :key="weekday">{{ weekday }}</span>
      </div>

      <div
        class="booking-calendar__days grid grid-cols-7"
        :class="inline ? 'mt-1.5 gap-0.5' : 'mt-2 gap-1'"
      >
        <button
          v-for="day in calendarDays"
          :key="day.value"
          type="button"
          class="booking-calendar__day relative flex items-center justify-center rounded-[4px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          :class="[
            inline ? 'h-8 text-xs' : 'aspect-square min-h-9 text-sm',
            day.selected
              ? 'bg-white text-neutral-950'
              : day.disabled
                ? 'cursor-not-allowed text-white/18'
                : day.currentMonth
                  ? 'bg-white/[0.06] text-white/78 hover:bg-white/[0.12] hover:text-white'
                  : 'bg-white/[0.025] text-white/30 hover:bg-white/[0.07] hover:text-white/60',
          ]"
          :disabled="day.disabled"
          :aria-label="day.label"
          :data-availability="day.availability"
          :aria-current="day.today ? 'date' : undefined"
          @click="selectDate(day)"
        >
          <span>{{ day.day }}</span>
          <span v-if="!day.disabled" class="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full" :class="{
            'bg-emerald-400': day.availability === 'available',
            'bg-neutral-500': day.availability === 'unavailable',
            'bg-amber-400': day.availability === 'error',
            'bg-white/60 animate-pulse': day.availability === 'loading',
            'border border-white/40': day.availability === 'unknown',
          }" aria-hidden="true" />
          <span v-if="day.today && !day.selected" class="absolute bottom-1 h-0.5 w-3 bg-red-700" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
  <RegisteredModal v-if="!inline" name="bookingDate" v-model="isOpen" v-bind="calendarProps" />
</template>

<style scoped>
@media (max-width: 767px) {
  .booking-calendar--inline .booking-calendar__weekdays {
    margin-top: 0.375rem;
  }

  .booking-calendar--inline .booking-calendar__days {
    margin-top: 0.1875rem;
  }

  .booking-calendar--inline .booking-calendar__day {
    height: 1.44rem;
  }
}
</style>
