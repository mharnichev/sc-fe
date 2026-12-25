<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  hint?: string
  tone?: 'dark' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'slate'
  loading?: boolean
}>()

const toneClass = (tone?: string) => `statistics-stat-card--${tone || 'slate'}`
</script>

<template>
  <BaseCard as="article" padding="none" class="statistics-stat-card h-full min-w-0 p-2.5 sm:p-3 xl:min-h-32 xl:p-5" :class="toneClass(tone)">
    <div v-if="loading" class="animate-pulse space-y-2 xl:space-y-4">
      <div class="h-3 w-24 max-w-full rounded bg-current/10 xl:h-4 xl:w-28" />
      <div class="h-7 w-32 max-w-full rounded bg-current/10 xl:h-8 xl:w-36" />
      <div class="h-3 w-24 max-w-full rounded bg-current/10" />
    </div>
    <template v-else>
      <p class="statistics-stat-card__label flex items-center gap-2 text-xs xl:text-sm"><slot name="icon" />{{ label }}</p>
      <p class="statistics-stat-card__value mt-1.5 break-words text-lg sm:text-3xl font-semibold leading-tight xl:mt-3 xl:text-4xl">{{ value }}</p>
      <p v-if="hint" class="statistics-stat-card__hint mt-1.5 text-xs leading-4 xl:mt-3 xl:text-sm xl:leading-5">{{ hint }}</p>
    </template>
  </BaseCard>
</template>
