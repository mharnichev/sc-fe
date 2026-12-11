<script setup lang="ts">
import { CheckCircleIcon, ExclamationTriangleIcon, InformationCircleIcon, XCircleIcon } from '@heroicons/vue/24/outline'

const props = withDefaults(defineProps<{
  tone?: 'info' | 'success' | 'warning' | 'danger'
  title?: string
  role?: 'note' | 'status' | 'alert'
}>(), {
  tone: 'info',
  role: 'note',
})

const icons = {
  info: InformationCircleIcon,
  success: CheckCircleIcon,
  warning: ExclamationTriangleIcon,
  danger: XCircleIcon,
}
</script>

<template>
  <div :role="role" class="base-notice flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-sm leading-snug" :class="`base-notice--${tone}`">
    <component :is="icons[props.tone]" class="base-notice__icon h-5 w-5 shrink-0" aria-hidden="true" />
    <div class="min-w-0 space-y-1 break-words">
      <p v-if="title" class="font-semibold">{{ title }}</p>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.base-notice {
  --notice-surface: color-mix(in srgb, var(--bo-surface) 83%, CanvasText);
  border: 1px solid var(--bo-border);
  border-inline-start: 3px solid var(--notice-accent);
  background: linear-gradient(105deg, color-mix(in srgb, var(--notice-accent) 16%, var(--notice-surface)), var(--notice-surface) 76%);
  color: CanvasText;
}

:global(html[data-backoffice-theme='light'] .base-notice) {
  --notice-surface: color-mix(in srgb, var(--bo-surface) 94%, CanvasText);
}

.base-notice--info {
  --notice-accent: var(--bo-info);
  --notice-icon: var(--bo-info-text);
}

.base-notice--success {
  --notice-accent: var(--bo-success);
  --notice-icon: var(--bo-success-text);
}

.base-notice--warning {
  --notice-accent: var(--bo-warning);
  --notice-icon: var(--bo-warning-text);
}

.base-notice--danger {
  --notice-accent: var(--bo-danger);
  --notice-icon: var(--bo-danger-text);
}

.base-notice__icon {
  color: var(--notice-icon);
}
</style>
