<script setup lang="ts">
import { acquireBodyScrollLock, releaseBodyScrollLock } from '~/utils/bodyScrollLock'

type ModalType = 'default' | 'right'

const props = withDefaults(defineProps<{
  modelValue: boolean
  dialogLabel: string
  closeLabel: string
  type?: ModalType
  blockClose?: boolean
}>(), {
  type: 'default',
  blockClose: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'after-leave': []
}>()

const dialog = ref<HTMLElement | null>(null)
let previousActiveElement: HTMLElement | null = null
let bodyScrollLock: symbol | null = null

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const close = () => {
  if (props.blockClose) return
  emit('update:modelValue', false)
}

const updateOverlayCloseCursor = (event: PointerEvent) => {
  if (props.blockClose) return

  const overlay = event.currentTarget
  if (!(overlay instanceof HTMLElement)) return

  overlay.style.setProperty('--overlay-close-cursor-x', `${event.clientX}px`)
  overlay.style.setProperty('--overlay-close-cursor-y', `${event.clientY}px`)
}

const focusDialog = async () => {
  await nextTick()
  const target = dialog.value
  if (!target) return

  const firstFocusable = target.querySelector<HTMLElement>(focusableSelector)
  ;(firstFocusable || target).focus({ preventScroll: true })
}

const onKeydown = (event: KeyboardEvent) => {
  if (!props.modelValue) return

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }

  if (event.key !== 'Tab' || !dialog.value) return

  const focusableElements = [...dialog.value.querySelectorAll<HTMLElement>(focusableSelector)]
    .filter(element => element.tagName !== 'IFRAME' || element.getClientRects().length > 0)
  if (!focusableElements.length) {
    event.preventDefault()
    dialog.value.focus()
    return
  }

  const first = focusableElements[0]
  const last = focusableElements.at(-1)

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  }
  else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

const onDocumentKeydown = (event: KeyboardEvent) => {
  if (!props.modelValue || event.key !== 'Escape' || !dialog.value) return
  // A removed pagination button can leave focus on body, outside the modal subtree.
  const openDialogs = document.querySelectorAll('.base-modal:not(.base-modal-leave-active) [role="dialog"]')
  if (openDialogs.item(openDialogs.length - 1) !== dialog.value) return
  onKeydown(event)
}

watch(
  () => props.modelValue,
  async (isOpen) => {
    if (!import.meta.client) return

    if (isOpen) {
      previousActiveElement = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
      bodyScrollLock ??= acquireBodyScrollLock()
      document.addEventListener('keydown', onDocumentKeydown, true)
      await focusDialog()
      return
    }

    document.removeEventListener('keydown', onDocumentKeydown, true)
    releaseBodyScrollLock(bodyScrollLock)
    bodyScrollLock = null
    previousActiveElement?.focus()
    previousActiveElement = null
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (!import.meta.client) return
  document.removeEventListener('keydown', onDocumentKeydown, true)
  releaseBodyScrollLock(bodyScrollLock)
  bodyScrollLock = null
  previousActiveElement?.focus()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="base-modal" appear @after-leave="emit('after-leave')">
      <div
        v-if="modelValue"
        :class="[
          'base-modal fixed inset-0 z-[1000] flex max-w-full overflow-hidden',
          `base-modal--${type}`,
        ]"
        @keydown="onKeydown"
      >
        <div
          class="base-modal__backdrop pointer-events-none absolute inset-0 bg-neutral-950/72 backdrop-blur-sm"
          aria-hidden="true"
        />

        <button
          class="base-modal__overlay absolute inset-0 bg-transparent"
          :class="{ 'base-modal__overlay--closeable': !blockClose }"
          type="button"
          :disabled="blockClose"
          :aria-label="closeLabel"
          @click="close"
          @pointermove="updateOverlayCloseCursor"
        />

        <section
          ref="dialog"
          class="base-modal__container relative z-10 flex min-w-0 max-w-full flex-col overflow-hidden bg-white text-neutral-950"
          role="dialog"
          aria-modal="true"
          :aria-label="dialogLabel"
          tabindex="-1"
        >
          <div
            v-if="!blockClose"
            class="base-modal__close absolute right-3 top-3 z-20"
          >
            <BaseButton
              class="modal-close-button"
              type="button"
              variant="light"
              shape="circle"
              size="xs"
              :aria-label="closeLabel"
              @click="close"
            >
              <svg class="h-5 w-5" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              </svg>
            </BaseButton>
          </div>

          <header
            v-if="$slots.header"
            class="base-modal__header shrink-0 border-b border-neutral-200 bg-white px-4 py-3 pr-14 sm:px-6 sm:py-4 sm:pr-16"
          >
            <slot name="header" />
          </header>

          <div class="base-modal__content min-h-0 flex-1 overflow-y-auto">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.base-modal--default {
  align-items: flex-end;
  justify-content: center;
  padding: 0;
}

.base-modal--default .base-modal__container,
.base-modal--right .base-modal__container {
  width: 100vw;
  border-radius: 0.5rem 0.5rem 0 0;
}

.base-modal--right {
  align-items: flex-end;
  justify-content: center;
}

@media (max-width: 767px) {
  .base-modal--default .base-modal__container,
  .base-modal--right .base-modal__container {
    position: absolute;
    inset: 10svh 0 0;
    inset-block-start: 10dvh;
    height: auto;
    min-height: 0;
    max-height: none;
  }
}

.base-modal__overlay {
  border: 0;
}

.base-modal__overlay--closeable {
  cursor: pointer;
}

.modal-close-button {
  border: 0;
  box-shadow: none;
}

@media (pointer: fine) {
  .base-modal__overlay--closeable {
    cursor: none;
  }

  .base-modal__overlay--closeable::after {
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

  .base-modal__overlay--closeable:hover::after {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

/* Keep the transition classes until the delayed content fade finishes. */
.base-modal-enter-active {
  --base-modal-motion-easing: cubic-bezier(0.65, 0, 0.85, 0.55);
  transition: opacity 700ms var(--base-modal-motion-easing);
}

.base-modal-leave-active {
  --base-modal-motion-easing: cubic-bezier(0.55, 0.05, 0.75, 1);
  transition: opacity 300ms var(--base-modal-motion-easing);
}

.base-modal-enter-active .base-modal__backdrop {
  transition: opacity 332ms var(--base-modal-motion-easing);
}

.base-modal-leave-active .base-modal__backdrop {
  transition: opacity 300ms var(--base-modal-motion-easing);
}

.base-modal-enter-active .base-modal__container {
  transition: transform 332ms var(--base-modal-motion-easing);
}

.base-modal-leave-active .base-modal__container {
  transition: transform 300ms var(--base-modal-motion-easing);
}

.base-modal-enter-active :is(.base-modal__header, .base-modal__content, .base-modal__close) {
  transition: opacity 360ms var(--base-modal-motion-easing) 332ms;
}

.base-modal-leave-active :is(.base-modal__header, .base-modal__content, .base-modal__close) {
  transition: opacity 300ms var(--base-modal-motion-easing);
}

.base-modal-enter-from .base-modal__backdrop,
.base-modal-leave-to .base-modal__backdrop,
.base-modal-enter-from :is(.base-modal__header, .base-modal__content, .base-modal__close),
.base-modal-leave-to :is(.base-modal__header, .base-modal__content, .base-modal__close) {
  opacity: 0;
}

.base-modal-enter-from.base-modal--default .base-modal__container,
.base-modal-leave-to.base-modal--default .base-modal__container {
  transform: scale(0.96);
}

.base-modal-enter-from.base-modal--right .base-modal__container,
.base-modal-leave-to.base-modal--right .base-modal__container {
  transform: translateY(100%);
}

@media (min-width: 768px) {
  .base-modal--default {
    align-items: center;
    padding: 1.5rem;
  }

  .base-modal--default .base-modal__container {
    width: min(94vw, 64rem);
    height: auto;
    max-height: calc(100svh - 3rem);
    border-radius: 0;
  }

  .base-modal--right {
    align-items: stretch;
    justify-content: flex-end;
  }

  .base-modal--right .base-modal__container {
    width: min(45rem, 92vw);
    height: 100%;
    max-height: none;
    border-radius: 0;
  }

  .base-modal-enter-from.base-modal--right .base-modal__container,
  .base-modal-leave-to.base-modal--right .base-modal__container {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .base-modal-enter-active,
  .base-modal-leave-active,
  .base-modal-enter-active .base-modal__backdrop,
  .base-modal-leave-active .base-modal__backdrop,
  .base-modal-enter-active .base-modal__container,
  .base-modal-leave-active .base-modal__container,
  .base-modal-enter-active :is(.base-modal__header, .base-modal__content, .base-modal__close),
  .base-modal-leave-active :is(.base-modal__header, .base-modal__content, .base-modal__close) {
    transition: none;
  }
}
</style>
