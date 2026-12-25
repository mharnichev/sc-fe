<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const title = computed(() => props.error.statusCode === 404
  ? 'Сторінку не знайдено'
  : 'Не вдалося відкрити сторінку')

useHead(() => ({ title: title.value }))
</script>

<template>
  <main class="bg-ui-page grid min-h-screen place-items-center p-4">
    <BaseCard class="w-full max-w-md">
      <h1 class="text-ui-secondary text-center text-3xl font-semibold">{{ error.statusCode }}</h1>
      <BaseEmptyState :title="title" compact>
        <template #actions>
          <BaseButton variant="primary" @click="clearError({ redirect: '/' })">На головну</BaseButton>
        </template>
      </BaseEmptyState>
    </BaseCard>
  </main>
</template>
