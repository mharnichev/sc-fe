<script setup lang="ts">
import type { ModalEvents, BalanceEntry } from '../../../utils/modal-registry'
import { PencilIcon } from '@heroicons/vue/24/outline'
import TrashIcon from '~/components/TrashIcon.vue'

defineProps<{ modelValue: boolean, entry: BalanceEntry, busy: boolean }>()
const emit = defineEmits<ModalEvents<'balance.details'>>()
const timeFormat = new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    @after-leave="emit('after-leave')"
    @update:model-value="emit('update:modelValue', $event)"
    aria-label="Опис запису"
    max-width-class="max-w-lg"
  >
    <template #head="{ close }">
      <ModalHeading @close="close">Опис запису</ModalHeading>
    </template>
    <template #body="{ close }">
      <div>
        <div class="space-y-3">
          <p class="whitespace-pre-wrap break-words">{{ entry.description }}</p>
          <p class="break-words text-sm text-ui-muted">
            {{ entry.author_email }} · {{ timeFormat.format(new Date(entry.created_at)) }}
          </p>
          <p v-if="entry.updated_at" class="break-words text-sm text-ui-muted">
            Відредаговано {{ timeFormat.format(new Date(entry.updated_at)) }}
            <span v-if="entry.updated_by_email"> · {{ entry.updated_by_email }}</span>
          </p>
        </div>
        <footer class="backoffice-modal-actions border-t border-ui pt-4 mt-4">
          <NuxtLink v-if="entry.receipt_id" class="underline" :to="`/inventory/receiving?id=${entry.receipt_id}`" @click="close">Приймання №{{ entry.receipt_id }}</NuxtLink>
          <NuxtLink v-else-if="entry.order_id" class="underline" :to="`/orders/${entry.order_id}`" @click="close">Замовлення №{{ entry.order_id }}</NuxtLink>
          <BaseButton v-else-if="!entry.automatic" block variant="primary" :disabled="busy" @click="emit('resolve', 'edit')">
            <PencilIcon class="h-4 w-4" aria-hidden="true" /> Редагувати
          </BaseButton>
          <BaseButton v-if="!entry.receipt_id && !entry.order_id && !entry.automatic" block variant="danger" :disabled="busy" @click="emit('resolve', 'delete')">
            <TrashIcon class="h-4 w-4" aria-hidden="true" /> Видалити
          </BaseButton>
          <BaseButton block variant="secondary" @click="close">Закрити</BaseButton>
        </footer>
      </div>
    </template>
  </BaseModal>
</template>
