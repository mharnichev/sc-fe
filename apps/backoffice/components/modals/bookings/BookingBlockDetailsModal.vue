<script setup lang="ts">
import type { TimeBlock } from '~/composables/useBackofficeApi'
import type { ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<{ modelValue: boolean, block: TimeBlock }>()
const emit = defineEmits<ModalEvents<'booking.blockDetails'>>()
const api = useBackofficeApi()
const { isAdmin } = useBackofficeAccess()
const { formatDateTime, apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const deleting = ref(false)

const deleteBlock = async () => {
  if (deleting.value || !props.modelValue) return
  deleting.value = true
  try {
    if (isAdmin.value) await api.adminDeleteTimeBlock(props.block.id)
    else await api.deleteMyTimeBlock(props.block.id)
    emit('resolve', 'Блокування часу видалено.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося видалити блокування часу.'))
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :close-disabled="deleting"
    max-width-class="max-w-xl"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <ModalHeading eyebrow="Блокування" :disabled="deleting" @close="close">
        Недоступний час
      </ModalHeading>
    </template>
    <template #body>
      <div class="space-y-4">
        <BaseCard variant="subtle" padding="sm" class="rounded-2xl">
          <p class="font-medium text-ui-primary">{{ formatDateTime(block.start_at) }} - {{ formatDateTime(block.end_at) }}</p>
          <p class="mt-1 text-sm text-ui-muted">{{ block.reason || 'Без причини' }}</p>
        </BaseCard>
        <footer class="backoffice-modal-actions">
          <BaseButton
            type="button"
            variant="danger"
            :loading="deleting"
            :disabled="deleting"
            @click="deleteBlock"
          >
            <TrashIcon class="h-4 w-4" aria-hidden="true" />
            {{ deleting ? 'Видалення...' : 'Видалити блокування' }}
          </BaseButton>
        </footer>
      </div>
    </template>
  </BaseModal>
</template>
