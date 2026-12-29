<script setup lang="ts">
import type { CalendarDay } from '~/utils/bookingCalendarDay'

defineProps<{
  copy: { selected: string, close: string, previous: string, next: string }
  selectedDateLabel: string
  monthTitle: string
  weekdayLabels: string[]
  calendarDays: CalendarDay[]
  canGoPrevious: boolean
  canGoNext: boolean
  goToPreviousMonth: () => void
  goToNextMonth: () => void
  selectDate: (day: CalendarDay) => void
}>()

const isOpen = defineModel<boolean>({ required: true })
const emit = defineEmits<{ 'after-leave': [] }>()
const { close: closeSheet, updateOverlayCloseCursor } = useBookingOverlay(isOpen)
const desktop = window.matchMedia('(min-width: 768px)')
const sync = () => { if (desktop.matches) closeSheet() }
onMounted(() => {
  desktop.addEventListener('change', sync)
  sync()
})
onBeforeUnmount(() => desktop.removeEventListener('change', sync))
</script>

<template>
  <Teleport to="body">
    <Transition name="booking-calendar-overlay" appear @after-leave="emit('after-leave')">
      <div
        v-if="isOpen"
        class="booking-calendar-overlay fixed inset-0 z-[140] flex items-end bg-black/65 px-0 md:hidden"
        @click.self="closeSheet"
        @pointermove="updateOverlayCloseCursor"
      >
        <Transition name="booking-calendar-sheet" appear>
          <div
            id="booking-calendar-mobile"
            class="booking-calendar-sheet w-full rounded-t-lg border border-white/15 bg-neutral-950 p-4 text-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-calendar-title"
          >
            <div class="mx-auto mb-4 h-1 w-11 rounded-full bg-white/25" aria-hidden="true" />
            <div class="flex items-start justify-between gap-4">
              <div>
                <p class="type-eyebrow text-[0.68rem] text-white/45">{{ copy.selected }}</p>
                <h3 id="booking-calendar-title" class="mt-1 text-xl font-semibold leading-tight">{{ selectedDateLabel }}</h3>
              </div>
              <BaseButton
                type="button"
                class="shrink-0"
                variant="outline-light"
                shape="circle"
                size="sm"
                :aria-label="copy.close"
                @click="closeSheet"
              >
                <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
              </BaseButton>
            </div>

            <div class="mt-5 flex items-center justify-between gap-3">
              <BaseButton
                type="button"
                variant="outline-light"
                shape="circle"
                size="sm"
                :disabled="!canGoPrevious"
                :aria-label="copy.previous"
                @click="goToPreviousMonth"
              >
                <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </BaseButton>
              <p class="text-base font-semibold capitalize">{{ monthTitle }}</p>
              <BaseButton
                type="button"
                variant="outline-light"
                shape="circle"
                size="sm"
                :disabled="!canGoNext"
                :aria-label="copy.next"
                @click="goToNextMonth"
              >
                <svg class="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M7.5 4.5 13 10l-5.5 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </BaseButton>
            </div>

            <div class="mt-5 grid grid-cols-7 gap-1 text-center text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-white/40">
              <span v-for="weekday in weekdayLabels" :key="weekday">{{ weekday }}</span>
            </div>

            <div class="mt-2 grid grid-cols-7 gap-1">
              <button
                v-for="day in calendarDays"
                :key="day.value"
                type="button"
                class="relative flex h-11 items-center justify-center rounded-[4px] text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                :class="[
                  day.selected
                    ? 'bg-white text-neutral-950'
                    : day.disabled
                      ? 'cursor-not-allowed text-white/18'
                      : day.currentMonth
                        ? 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12] hover:text-white'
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
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.booking-calendar-sheet {
  max-height: min(82svh, 38rem);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-bottom: max(1rem, env(safe-area-inset-bottom));
}

.booking-calendar-overlay {
  cursor: pointer;
}

@media (pointer: fine) {
  .booking-calendar-overlay {
    cursor: none;
  }

  .booking-calendar-overlay::after {
    position: fixed;
    top: var(--overlay-close-cursor-y, -3rem);
    left: var(--overlay-close-cursor-x, -3rem);
    width: 42px;
    height: 42px;
    border: 2px solid #ffffff;
    border-radius: 50%;
    background:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 18 18' fill='none'%3E%3Cpath d='M13.5 4.5L4.5 13.5' stroke='%23fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M4.5 4.5L13.5 13.5' stroke='%23fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center / 18px 18px no-repeat,
      radial-gradient(circle, #101010 0 calc(100% - 4px), #ffffff calc(100% - 4px) 100%);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.28);
    content: '';
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, -50%) scale(0);
    transition:
      opacity 176ms ease,
      transform 242ms cubic-bezier(0.22, 1, 0.36, 1);
    will-change: transform, opacity;
  }

  .booking-calendar-overlay:hover::after {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

.booking-calendar-overlay-enter-active,
.booking-calendar-overlay-leave-active {
  transition: opacity 180ms ease;
}

.booking-calendar-overlay-enter-from,
.booking-calendar-overlay-leave-to {
  opacity: 0;
}

.booking-calendar-sheet-enter-active,
.booking-calendar-sheet-leave-active {
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.booking-calendar-sheet-enter-from,
.booking-calendar-sheet-leave-to {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .booking-calendar-overlay-enter-active,
  .booking-calendar-overlay-leave-active,
  .booking-calendar-sheet-enter-active,
  .booking-calendar-sheet-leave-active {
    transition: none;
  }
}
</style>
