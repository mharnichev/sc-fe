<script setup lang="ts">
import { FunnelIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { useId } from 'vue'

defineOptions({ inheritAttrs: false })

type CardVariant = 'surface' | 'elevated' | 'subtle'
type CardPadding = 'none' | 'sm' | 'md' | 'lg'

const props = withDefaults(defineProps<{
  loading?: boolean
  loadingOverlayLabel?: string
  disabled?: boolean
  applyDisabled?: boolean
  compactMobileActions?: boolean
  clearKeepsOpen?: boolean
  applyLabel?: string
  clearLabel?: string
  showClear?: boolean
  ariaLabel?: string
  variant?: CardVariant
  padding?: CardPadding
  rootClass?: string
  cardClass?: string
  layoutClass?: string
  fieldsClass?: string
  actionsClass?: string
  active?: boolean | null
  activeCount?: number
  mobileTitle?: string
  mobileTriggerLabel?: string
}>(), {
  applyLabel: 'Застосувати',
  clearLabel: 'Очистити',
  showClear: true,
  ariaLabel: 'Фільтри',
  variant: 'surface',
  padding: 'md',
  compactMobileActions: true,
  clearKeepsOpen: true,
  rootClass: '',
  cardClass: '',
  layoutClass: '',
  fieldsClass: '',
  actionsClass: '',
  active: null,
  activeCount: 0,
  mobileTitle: 'Фільтри',
  mobileTriggerLabel: 'Фільтри',
})

const emit = defineEmits<{
  open: []
  apply: []
  clear: []
}>()

const attrs = useAttrs()
const generatedId = useId()
const dialogId = `base-filter-dialog-${generatedId}`
const formId = `base-filter-panel-${generatedId}`
const unavailable = computed(() => props.loading || props.disabled)
const actionProps = computed(() => ({
  loading: props.loading, applyDisabled: unavailable.value || props.applyDisabled,
  disabled: unavailable.value, showClear: props.showClear, applyLabel: props.applyLabel, clearLabel: props.clearLabel,
}))
const open = ref(false)
const desktop = ref(false)
let viewport: MediaQueryList | undefined

const syncViewport = () => {
  desktop.value = Boolean(viewport?.matches)
  if (desktop.value && !open.value) emit('open')
  open.value = false
}

onBeforeMount(() => {
  viewport = window.matchMedia('(min-width: 768px)')
  syncViewport()
  viewport.addEventListener('change', syncViewport)
})
onBeforeUnmount(() => viewport?.removeEventListener('change', syncViewport))
const hasActiveFilters = computed(() => props.active ?? props.activeCount > 0)
const mobileStatusLabel = computed(() => {
  return props.activeCount > 0 ? `Активні: ${props.activeCount}` : 'Активні'
})
const mobileAccessibleLabel = computed(() =>
  `${props.mobileTriggerLabel}. ${hasActiveFilters.value ? mobileStatusLabel.value : 'Активних фільтрів немає'}`,
)

const openPanel = () => {
  if (unavailable.value) return
  emit('open')
  open.value = !desktop.value
}

defineExpose({ openPanel })

const handleSubmit = () => {
  if (unavailable.value || props.applyDisabled) return
  emit('apply')
  open.value = false
}

const handleClear = () => {
  if (unavailable.value) return
  emit('clear')
  if (!props.clearKeepsOpen) open.value = false
}
</script>

<template>
  <BaseFilterFields class="base-filter-panel__host w-full min-w-0">
    <BaseButton
      v-if="!desktop"
      aria-haspopup="dialog"
      type="button"
      variant="neutral"
      size="sm"
      class="base-filter-panel__mobile-trigger w-full justify-center gap-3"
      :class="hasActiveFilters ? 'base-filter-panel__mobile-trigger--active' : ''"
      :disabled="unavailable"
      :loading="loading"
      :aria-label="mobileAccessibleLabel"
      :aria-expanded="open"
      :aria-controls="open ? dialogId : undefined"
      data-testid="base-filter-trigger"
      :data-active="hasActiveFilters ? 'true' : 'false'"
      @click="openPanel"
    >
      <template #loading>
        <BaseLoader as="span" inline size="sm" :label="loadingOverlayLabel || 'Завантаження…'" />
      </template>
      <span class="flex items-center gap-2">
        <span class="relative">
          <FunnelIcon class="h-4 w-4" aria-hidden="true" />
          <span v-if="hasActiveFilters" class="base-filter-panel__active-dot absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ring-2" aria-hidden="true" />
        </span>
        <span>{{ mobileTriggerLabel }}</span>
      </span>
      <span
        class="base-filter-panel__mobile-status rounded-full px-2 py-0.5 text-xs font-semibold"
        v-if="hasActiveFilters"
        :class="'base-filter-panel__mobile-status--active'"
      >
        {{ mobileStatusLabel }}
      </span>
    </BaseButton>

    <BaseModal v-model="open" :dialog-id="dialogId" :inline="desktop" :aria-label="mobileTitle" body-class="flex min-h-0 flex-1 flex-col">
      <template #head="{ close }">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-ui-primary">{{ mobileTitle }}</h2>
          <BaseButton type="button" variant="icon" aria-label="Закрити фільтри" @click="close">
            <XMarkIcon class="h-5 w-5" aria-hidden="true" />
          </BaseButton>
        </div>
      </template>
      <template #body>
        <form :id="formId" class="base-filter-panel relative w-full min-w-0" :class="[rootClass, { 'base-filter-panel--modal': !desktop }]" :aria-label="ariaLabel"
          :aria-busy="loading || undefined" :aria-disabled="disabled || undefined"
          data-testid="base-filter-panel" @submit.prevent="handleSubmit">
          <div v-if="!desktop" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            <fieldset :disabled="unavailable" class="min-w-0">
              <div class="base-filter-panel__fields grid min-w-0 gap-3">
                <slot :loading="loading" :disabled="unavailable" :apply="handleSubmit" />
              </div>
              <div v-if="$slots.summary" class="mt-3"><slot name="summary" :loading="loading" :disabled="unavailable" /></div>
              <div v-if="$slots.after" class="mt-3"><slot name="after" :loading="loading" :disabled="unavailable" /></div>
            </fieldset>
          </div>
          <fieldset v-else :disabled="unavailable" class="m-0 min-w-0 border-0 p-0">
            <BaseCard v-bind="attrs" :variant="variant" :padding="padding" class="base-filter-panel__card" :class="cardClass">
              <div
                class="base-filter-panel__layout flex flex-wrap items-end gap-4"
                :class="layoutClass"
              >
                <div
                  class="base-filter-panel__fields flex min-w-0 flex-wrap items-end gap-4"
                  :class="fieldsClass"
                >
                  <slot :loading="loading" :disabled="unavailable" :apply="handleSubmit" />
                </div>

                <BaseFilterActions v-bind="actionProps" class="ml-auto max-w-full" :class="actionsClass" @clear="handleClear">
                  <template v-if="$slots.actions" #default><slot name="actions" :loading="loading" :disabled="unavailable" :apply="handleSubmit" :clear="handleClear" /></template>
                </BaseFilterActions>
              </div>

              <div v-if="$slots.summary" class="base-filter-panel__summary mt-4">
                <slot name="summary" :loading="loading" :disabled="unavailable" />
              </div>

              <div v-if="$slots.after" class="base-filter-panel__after mt-4">
                <slot name="after" :loading="loading" :disabled="unavailable" />
              </div>
            </BaseCard>
          </fieldset>
          <footer v-if="!desktop" class="base-filter-panel__footer shrink-0 border-t px-4 pt-3">
            <BaseFilterActions v-bind="actionProps" :compact="compactMobileActions" @clear="handleClear">
              <template v-if="$slots.actions" #default><slot name="actions" :loading="loading" :disabled="unavailable" :apply="handleSubmit" :clear="handleClear" /></template>
            </BaseFilterActions>
          </footer>
          <BaseLoader v-if="loadingOverlayLabel && loading" overlay :label="loadingOverlayLabel" />
        </form>
      </template>
    </BaseModal>
  </BaseFilterFields>
</template>

<style scoped>
.base-filter-panel__card { width: 100%; min-width: 0; }
@media (max-width: 767px) {
  .base-filter-panel__host { container-type: inline-size; }
  .base-filter-panel__fields { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 15rem) {
  .base-filter-panel__mobile-trigger { padding-inline: .5rem; }
  .base-filter-panel__mobile-status { display: none; }
}

/* Wrap the entire action group before wrapping individual fields. */
.base-filter-panel__layout > .base-filter-panel__fields {
  flex: 1 1 max-content;
}

.base-filter-panel__layout > .base-filter-panel__fields > :deep(*) {
  flex: 1 1 auto;
  width: var(--filter-field-width, 15rem);
  min-width: 0;
}

.base-filter-panel__layout > .base-filter-panel__fields > :deep(.base-date-range) {
  width: 31rem;
  flex-grow: 2;
}

.base-filter-panel__layout > .base-filter-panel__fields > :deep(.period) {
  width: 33rem;
  flex-grow: 2;
}

.base-filter-panel__layout > .base-filter-panel__fields > :deep([role="alert"]) {
  width: 100%;
}

.base-filter-panel--modal { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.base-filter-panel__footer { border-color: var(--bo-border); padding-bottom: max(.75rem, env(safe-area-inset-bottom)); }

.base-filter-panel__fields :deep(:is(input:not([type="checkbox"], [type="radio"]), select, .base-select__trigger, [data-multiselect-trigger])),
.base-filter-panel :deep(.base-filter-panel__actions :is(button, a)),
.base-filter-panel__mobile-trigger {
  min-height: 2.75rem;
  border-radius: 0.5rem;
  padding-block: 0.5rem;
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.base-filter-panel__mobile-trigger--active {
  border-color: color-mix(in srgb, var(--bo-success) 68%, var(--bo-border)) !important;
  background: var(--bo-success-surface) !important;
  color: var(--bo-success-text) !important;
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--bo-success-text) 16%, transparent),
    0 0 0 4px color-mix(in srgb, var(--bo-success) 10%, transparent) !important;
}

.base-filter-panel__mobile-trigger--active:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--bo-success) 82%, var(--bo-border)) !important;
  background: color-mix(in srgb, var(--bo-success) 20%, var(--bo-control)) !important;
  color: var(--bo-success-text) !important;
}

.base-filter-panel__mobile-status--active {
  background: color-mix(in srgb, var(--bo-success) 18%, transparent);
  color: var(--bo-success-text) !important;
}

.base-filter-panel__active-dot {
  background: var(--bo-success);
  --tw-ring-color: var(--bo-surface);
}

</style>
