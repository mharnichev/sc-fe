<script setup lang="ts">
const props = withDefaults(defineProps<{
  value: number | string | null
  max?: number
}>(), { max: 100 })
const width = computed(() => props.max > 0 ? Math.max(0, Math.min(100, Number(props.value) / props.max * 100)) : 0)
</script>

<template>
  <div v-if="value != null && Number.isFinite(Number(value))" aria-hidden="true" class="h-2 overflow-hidden rounded-full bg-ui-disabled">
    <div class="h-full rounded-full bg-ui-accent motion-safe:transition-[width]" :style="{ width: width + '%' }" />
  </div>
</template>
