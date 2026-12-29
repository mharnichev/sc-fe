<script setup lang="ts">
const isOpen = defineModel<boolean>({ required: true })
const emit = defineEmits<{ 'after-leave': [] }>()
const { locale, terms } = useTerms()
const closeLabel = computed(() => locale.value === 'en' ? 'Close booking' : 'Закрити запис')
const loadingLabel = computed(() => locale.value === 'en' ? 'Loading booking...' : 'Завантажуємо запис...')
const { close: closeDrawer, updateOverlayCloseCursor } = useBookingOverlay(isOpen)
</script>

<template>
  <Teleport to="body">
    <Transition name="booking-drawer-overlay" appear>
      <div
        v-if="isOpen"
        class="booking-drawer-overlay fixed inset-0 z-[90] bg-neutral-950/72 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeDrawer"
        @pointermove="updateOverlayCloseCursor"
      />
    </Transition>

    <Transition name="booking-drawer-panel" appear @after-leave="emit('after-leave')">
      <aside
        v-if="isOpen"
        id="floating-booking-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="floating-booking-drawer-title"
        class="fixed inset-x-0 bottom-0 z-[100] flex h-[calc(100svh-60px)] max-h-[calc(100svh-60px)] flex-col rounded-t-lg bg-neutral-950 text-white md:inset-y-0 md:left-auto md:right-0 md:h-full md:max-h-none md:w-[min(45rem,92vw)] md:rounded-none"
      >
        <div class="flex shrink-0 items-start justify-between gap-3 px-3 py-2.5 sm:px-4 sm:py-3 md:px-5">
          <div>
            <p class="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-white/45 sm:text-xs sm:tracking-[0.22em]">{{ terms.home.booking.label }}</p>
            <h2 id="floating-booking-drawer-title" class="mt-0.5 text-xl font-semibold leading-tight text-white sm:mt-1 sm:text-2xl md:text-3xl">
              {{ terms.common.bookAppointment }}
            </h2>
          </div>
          <BaseButton
            type="button"
            class="modal-close-button shrink-0"
            variant="light"
            shape="circle"
            size="xs"
            :aria-label="closeLabel"
            @click="closeDrawer"
          >
            <svg class="h-5 w-5" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
            </svg>
          </BaseButton>
        </div>

        <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Suspense>
            <LazyBookingSection
              analytics-source="floating_booking"
              id-prefix="floating-booking"
              :listen-for-external-select="false"
              mode="drawer"
            />
            <template #fallback>
              <div class="bg-white/[0.03] p-6 text-sm text-white/60">
                {{ loadingLabel }}
              </div>
            </template>
          </Suspense>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.booking-drawer-overlay-enter-active,
.booking-drawer-overlay-leave-active {
  transition: opacity 220ms ease;
}

.booking-drawer-overlay {
  cursor: pointer;
}

.modal-close-button {
  border: 0;
  box-shadow: none;
}

@media (pointer: fine) {
  .booking-drawer-overlay {
    cursor: none;
  }

  .booking-drawer-overlay::after {
    position: fixed;
    top: var(--overlay-close-cursor-y, -3rem);
    left: var(--overlay-close-cursor-x, -3rem);
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 18 18' fill='none'%3E%3Cpath d='M13.5 4.5L4.5 13.5' stroke='%23fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M4.5 4.5L13.5 13.5' stroke='%23fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center / 18px 18px no-repeat,
      #101010;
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

  .booking-drawer-overlay:hover::after {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

.booking-drawer-overlay-enter-from,
.booking-drawer-overlay-leave-to {
  opacity: 0;
}

.booking-drawer-panel-enter-active,
.booking-drawer-panel-leave-active {
  transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.booking-drawer-panel-enter-from,
.booking-drawer-panel-leave-to {
  transform: translateY(100%);
}

@media (min-width: 768px) {
  .booking-drawer-panel-enter-from,
  .booking-drawer-panel-leave-to {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .booking-drawer-overlay-enter-active,
  .booking-drawer-overlay-leave-active,
  .booking-drawer-panel-enter-active,
  .booking-drawer-panel-leave-active {
    transition: none;
  }
}
</style>
