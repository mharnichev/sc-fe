<script setup lang="ts">
import { FunnelIcon, XMarkIcon } from '@heroicons/vue/24/outline'

defineProps<{
  compact?: boolean
  loading?: boolean
  disabled?: boolean
  applyDisabled?: boolean
  showClear: boolean
  applyLabel: string
  clearLabel: string
}>()
defineEmits<{ clear: [] }>()
</script>

<template>
  <div class="base-filter-panel__actions" :class="compact ? 'grid grid-flow-col auto-cols-fr gap-2' : 'flex flex-col gap-3 sm:flex-row sm:flex-wrap xl:justify-end'">
    <slot>
      <BaseButton type="submit" variant="primary" class="w-full sm:w-auto" :disabled="applyDisabled" :loading="loading" loading-label="Застосування…">
        <FunnelIcon class="h-4 w-4" aria-hidden="true" />
        <span>{{ applyLabel }}</span>
      </BaseButton>
      <BaseButton v-if="showClear" type="button" variant="neutral" class="w-full sm:w-auto" :disabled="disabled" @click="$emit('clear')">
        <XMarkIcon class="h-4 w-4" aria-hidden="true" />
        <span>{{ clearLabel }}</span>
      </BaseButton>
    </slot>
  </div>
</template>
