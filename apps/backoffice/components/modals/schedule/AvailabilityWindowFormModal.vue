<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import { LockOpenIcon } from '@heroicons/vue/24/outline'
import type { Master } from '~/composables/useBackofficeApi'

withDefaults(defineProps<{
  modelValue: boolean
  admin?: boolean
  masters?: Master[]
  disabled?: boolean
  initialDate?: string
  initialMasterId?: number | null
  initialStartTime?: string
  initialEndTime?: string
}>(), { admin: false, masters: () => [], disabled: false })
const emit = defineEmits<ModalEvents<'schedule.availability'>>()
const busy = ref(false)
const close = () => { if (!busy.value) emit('update:modelValue', false) }
const complete = () => emit('update:modelValue', false)
</script>

<template>
  <BaseModal :model-value="modelValue" @after-leave="emit('after-leave')" fill-height max-width-class="availability-modal max-w-4xl" aria-label="Відкрити для запису" :close-on-backdrop="!busy" :close-on-escape="!busy" @update:model-value="close">
    <template #head>
      <ModalHeading :eyebrow="admin ? 'Адмін · Доступність' : 'Доступність'" :disabled="busy" @close="close">
        Графік для запису
        <template #leading><LockOpenIcon class="h-5 w-5 text-ui-muted" aria-hidden="true" /></template>
      </ModalHeading>
    </template>
    <template #body>
      <AvailabilityWindowForm
        v-if="modelValue"
        :admin="admin"
        :masters="masters"
        :disabled="disabled"
        :initial-date="initialDate"
        :initial-master-id="initialMasterId"
        :initial-start-time="initialStartTime"
        :initial-end-time="initialEndTime"
        @busy="busy = $event"
        @saved="emit('progress', $event)"
        @complete="complete"
      />
    </template>
  </BaseModal>
</template>

<style>
@media (max-width: 639px) {
  .availability-modal .base-modal__header .backoffice-modal-close-button { min-height: 32px; height: 32px; width: 32px; }
  .availability-modal .base-modal__header { padding: 6px; }
  .availability-modal .base-modal__header + div { padding: 6px; }
}
</style>
