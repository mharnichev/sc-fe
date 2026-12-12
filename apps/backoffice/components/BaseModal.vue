<script lang="ts">
let activeModalLocks = 0
let lockedScrollY = 0
let previousBodyOverflow = ''
let previousBodyPosition = ''
let previousBodyTop = ''
let previousBodyWidth = ''
let previousBodyPaddingRight = ''
let previousDocumentOverflow = ''

const lockDocumentScroll = () => {
  if (!import.meta.client) return

  activeModalLocks += 1
  if (activeModalLocks > 1) return

  const { body, documentElement } = document
  const scrollbarWidth = window.innerWidth - documentElement.clientWidth

  lockedScrollY = window.scrollY
  previousBodyOverflow = body.style.overflow
  previousBodyPosition = body.style.position
  previousBodyTop = body.style.top
  previousBodyWidth = body.style.width
  previousBodyPaddingRight = body.style.paddingRight
  previousDocumentOverflow = documentElement.style.overflow

  documentElement.style.overflow = 'hidden'
  body.style.overflow = 'hidden'
  body.style.position = 'fixed'
  body.style.top = `-${lockedScrollY}px`
  body.style.width = '100%'
  if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`
}

const unlockDocumentScroll = () => {
  if (!import.meta.client || activeModalLocks === 0) return

  activeModalLocks -= 1
  if (activeModalLocks > 0) return

  const { body, documentElement } = document
  documentElement.style.overflow = previousDocumentOverflow
  body.style.overflow = previousBodyOverflow
  body.style.position = previousBodyPosition
  body.style.top = previousBodyTop
  body.style.width = previousBodyWidth
  body.style.paddingRight = previousBodyPaddingRight
  window.scrollTo(0, lockedScrollY)
}
</script>

<script setup lang="ts">
import { useId } from 'vue'

const props = withDefaults(defineProps<{
  compact?: boolean
  bodyClass?: string
  dialogId?: string
  inline?: boolean
  modelValue: boolean
  maxWidthClass?: string
  fillHeight?: boolean
  layerClass?: string
  bottomSheet?: boolean
  ariaLabel?: string
  ariaLabelledby?: string
  rootClass?: string
  closeDisabled?: boolean
  closeOnBackdrop?: boolean
  closeOnEscape?: boolean
}>(), {
  maxWidthClass: 'max-w-3xl',
  layerClass: 'z-[300]',
  fillHeight: false,
  ariaLabel: 'Діалогове вікно',
  rootClass: '',
  closeOnBackdrop: true,
  closeOnEscape: true,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'after-leave': []
  close: []
}>()

let lockedByInstance = false
const panelRef = ref<HTMLElement | null>(null)
const previousFocusedElement = ref<HTMLElement | null>(null)
const generatedId = useId()
const titleId = `base-modal-${generatedId}-title`

const setScrollLock = (locked: boolean) => {
  if (locked && !lockedByInstance) {
    lockDocumentScroll()
    lockedByInstance = true
    return
  }

  if (!locked && lockedByInstance) {
    unlockDocumentScroll()
    lockedByInstance = false
  }
}

const prepareEnter = (element: Element) => {
  element.removeAttribute('aria-hidden')
  if (element instanceof HTMLElement) element.inert = false
}
const prepareLeave = (element: Element) => {
  element.setAttribute('aria-hidden', 'true')
  if (element instanceof HTMLElement) element.inert = true
}

const close = () => {
  if (props.closeDisabled) return
  emit('update:modelValue', false)
  emit('close')
}

const focusableSelector = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const focusInitialElement = () => {
  const panel = panelRef.value
  if (!panel) return
  const target = panel.querySelector<HTMLElement>('[autofocus]')
    || panel.querySelector<HTMLElement>(focusableSelector)
    || panel
  target.focus({ preventScroll: true })
}

watch(panelRef, panel => {
  if (panel && props.modelValue) focusInitialElement()
}, { flush: 'post' })

watch(() => props.closeDisabled, async (disabled) => {
  const panel = panelRef.value
  if (!panel || !props.modelValue) return
  if (disabled && panel.contains(document.activeElement)) {
    panel.focus({ preventScroll: true })
  } else if (!disabled && document.activeElement === panel) {
    await nextTick()
    if (props.modelValue && document.activeElement === panel) focusInitialElement()
  }
})

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && props.closeOnEscape) {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Tab') return

  const panel = panelRef.value
  const focusable = Array.from(panel?.querySelectorAll<HTMLElement>(focusableSelector) || [])
    .filter(element => element.offsetParent !== null)
  if (!focusable.length) {
    event.preventDefault()
    panel?.focus()
    return
  }

  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

watch(
  () => props.modelValue,
  async isOpen => {
    if (!import.meta.client) return
    setScrollLock(isOpen)
    if (isOpen) {
      previousFocusedElement.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
    } else {
      await nextTick()
      previousFocusedElement.value?.focus({ preventScroll: true })
      previousFocusedElement.value = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  setScrollLock(false)
})
</script>

<template>
  <slot v-if="inline" name="body" :close="close" />
  <Teleport v-else to="body">
    <Transition name="base-modal" appear @before-enter="prepareEnter" @before-leave="prepareLeave" @after-leave="emit('after-leave')">
    <div
      v-if="modelValue"
      class="base-modal__backdrop fixed inset-0 flex items-end justify-center overflow-hidden overscroll-none px-0 py-0 backdrop-blur-md"
      :class="[layerClass, rootClass, bottomSheet ? '' : 'sm:items-center sm:px-4 sm:py-6']"
      @click.self="closeOnBackdrop && close()"
      @keydown="handleKeydown"
    >
      <section
        ref="panelRef"
        class="backoffice-modal-panel base-modal__panel liquid-glass flex w-full flex-col overflow-hidden rounded-t-[0.75rem]"
        :class="[maxWidthClass, bottomSheet ? 'base-modal__panel--sheet' : 'sm:rounded-[0.875rem]', { 'base-modal__panel--fill': fillHeight, 'base-modal__panel--compact': compact && !fillHeight && !bottomSheet }]"
        :id="dialogId"
        role="dialog"
        aria-modal="true"
        :aria-label="ariaLabelledby ? undefined : ariaLabel"
        :aria-labelledby="ariaLabelledby"
        tabindex="-1"
      >
        <header v-if="$slots.head" class="base-modal__header shrink-0 border-b" :class="compact ? 'px-3 py-2 sm:px-5 sm:py-3' : 'px-4 py-4 sm:px-6 sm:py-5'">
          <slot name="head" :close="close" :title-id="titleId" />
        </header>

        <div v-if="$slots.body" :class="bodyClass || ['min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]', compact ? 'p-3 sm:px-5' : 'px-4 py-5 sm:px-6']">
          <slot name="body" :close="close" />
        </div>
      </section>
    </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.base-modal__panel { height: 95dvh; max-height: 95dvh; }
.base-modal__panel--sheet > :last-child:not(.base-modal__header) {
  padding-bottom: max(1.25rem, env(safe-area-inset-bottom));
}
.base-modal-enter-active, .base-modal-leave-active { transition: opacity 240ms ease; }
.base-modal-enter-active .base-modal__panel, .base-modal-leave-active .base-modal__panel {
  transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.base-modal-enter-from, .base-modal-leave-to { opacity: 0; }
.base-modal-enter-to .base-modal__panel--sheet,
.base-modal-leave-from .base-modal__panel--sheet { transform: translateY(0); }
.base-modal-enter-from .base-modal__panel { transform: translateY(18px) scale(0.99); }
.base-modal-leave-to .base-modal__panel { transform: translateY(8px) scale(0.995); }
.base-modal-enter-from .base-modal__panel--sheet,
.base-modal-leave-to .base-modal__panel--sheet { transform: translateY(100%); }
.base-modal-leave-active { pointer-events: none; }
.base-modal__panel--compact { height: auto; }
@media (min-width: 640px) {
  .base-modal__panel:not(.base-modal__panel--sheet) { height: auto; max-height: calc(100dvh - 3rem); }
  .base-modal__panel--fill:not(.base-modal__panel--sheet) { height: calc(100dvh - 3rem); }
}
@media (prefers-reduced-motion: reduce) {
  .base-modal-enter-active, .base-modal-leave-active,
  .base-modal-enter-active .base-modal__panel, .base-modal-leave-active .base-modal__panel { transition: none; }
  .base-modal-enter-from .base-modal__panel, .base-modal-leave-to .base-modal__panel { transform: none; }
}
</style>
