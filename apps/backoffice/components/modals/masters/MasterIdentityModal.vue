<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'

defineProps<{
  modelValue: boolean
  masterId: number
  displayName: string
  imageUrl: string
  initials: string
  position: string
}>()
const emit = defineEmits<ModalEvents<'master.identity'>>()
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    max-width-class="max-w-sm"
    aria-label="Деталі майстра"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close, titleId }">
      <div class="flex items-start justify-between gap-4">
        <div>
          <p class="ui-eyebrow text-sm uppercase tracking-[0.25em]">Майстер</p>
          <h2 :id="titleId" class="mt-2 text-2xl font-semibold text-ui-primary">Деталі майстра</h2>
        </div>
        <ModalCloseButton @click="close" />
      </div>
    </template>
    <template #body>
      <div class="flex items-center gap-3">
        <span class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-ui bg-ui-subtle text-sm font-semibold text-ui-secondary">
          <img v-if="imageUrl" :src="imageUrl" :alt="displayName" class="h-full w-full object-cover">
          <span v-else>{{ initials }}</span>
        </span>
        <div class="min-w-0">
          <p class="break-words text-lg font-semibold text-ui-primary">{{ displayName }}</p>
          <p class="mt-1 text-sm text-ui-muted">{{ position }}</p>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
