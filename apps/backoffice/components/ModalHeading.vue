<script setup lang="ts">
withDefaults(defineProps<{
  titleId?: string
  eyebrow?: string
  subtitle?: string
  closeLabel?: string
  disabled?: boolean
  hideClose?: boolean
}>(), { closeLabel: 'Закрити' })
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="flex min-w-0 items-center gap-3">
    <slot name="leading" />
    <div class="min-w-0 flex-1 space-y-1 break-words">
      <slot name="eyebrow">
        <p v-if="eyebrow" class="text-xs font-medium uppercase tracking-wider text-ui-accent">{{ eyebrow }}</p>
      </slot>
      <div class="flex flex-wrap items-center gap-2">
        <h2 :id="titleId" class="min-w-0 text-lg font-semibold leading-tight text-ui-primary"><slot /></h2>
        <slot name="trailing" />
      </div>
      <p v-if="subtitle" class="text-sm text-ui-secondary">{{ subtitle }}</p>
    </div>
    <ModalCloseButton
      v-if="!hideClose"
      class="shrink-0"
      :disabled="disabled"
      :aria-label="closeLabel"
      :title="closeLabel"
      @click="$emit('close')"
    />
  </div>
</template>
