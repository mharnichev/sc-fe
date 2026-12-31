<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import { CheckCircleIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline'

interface ContextItem {
  label: string
  value: string
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  contextItems?: ContextItem[]
  pending?: boolean
  error?: string
  destructive?: boolean
}>(), {
  cancelLabel: 'Скасувати',
  contextItems: () => [],
  pending: false,
  destructive: false,
})

const emit = defineEmits<ModalEvents<'common.confirm'>>()

const confirm = () => {
  if (props.pending || !props.modelValue) return
  emit('resolve', true)
}
</script>

<template>
  <BaseModal :aria-label="title" :model-value="modelValue" :close-disabled="pending" @after-leave="emit('after-leave')" max-width-class="max-w-lg" @update:model-value="emit('update:modelValue', $event)">
    <template #head="{ close }">
      <ModalHeading :disabled="pending" @close="close">
        {{ title }}
        <template #eyebrow>
          <p class="text-xs font-medium uppercase tracking-wider" :class="destructive ? 'text-[var(--bo-danger-text)]' : 'text-ui-accent'">Підтвердження</p>
        </template>
      </ModalHeading>
    </template>

    <template #body="{ close }">
      <div class="space-y-5">
        <p class="break-words text-sm leading-6 text-ui-secondary">{{ message }}</p>

        <dl v-if="contextItems.length" class="space-y-3 rounded-2xl bg-ui-elevated p-4 text-sm">
          <div v-for="item in contextItems" :key="item.label" class="grid gap-1 sm:grid-cols-[130px_1fr]">
            <dt class="font-medium text-ui-secondary">{{ item.label }}</dt>
            <dd class="font-medium text-ui-primary">{{ item.value }}</dd>
          </div>
        </dl>

        <p v-if="error" role="alert" class="text-sm text-ui-danger">{{ error }}</p>
        <footer class="backoffice-modal-actions">
          <BaseButton type="button" class="backoffice-modal-action-button backoffice-modal-action-neutral" :disabled="pending" @click="close">
            <XMarkIcon class="h-4 w-4" aria-hidden="true" />
            {{ cancelLabel }}
          </BaseButton>
          <BaseButton
            type="button"
            :disabled="pending"
            class="backoffice-modal-action-button"
            :class="destructive ? 'backoffice-modal-action-danger' : 'backoffice-modal-action-primary'"
            @click="confirm"
          >
            <component :is="destructive ? ExclamationTriangleIcon : CheckCircleIcon" v-if="!pending" class="h-4 w-4" aria-hidden="true" />
            {{ pending ? 'Виконується...' : confirmLabel }}
          </BaseButton>
        </footer>
      </div>
    </template>
  </BaseModal>
</template>
