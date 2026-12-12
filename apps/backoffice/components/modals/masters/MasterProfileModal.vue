<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import type { Master } from '~/composables/useBackofficeApi'
import { initials } from '@shared-utils'

const props = defineProps<{
  modelValue: boolean
  masterId: number
  master?: Master | null
  name: string
  avatarUrl?: string | null
  pending?: boolean
  metrics?: { revenue: string, visits: string }
}>()
const emit = defineEmits<ModalEvents<'master.profile'>>()
const { masterName } = useBookingFormatting()
const profile = computed(() => props.master)
const showAvatar = ref(true)
const profileName = computed(() => profile.value ? masterName(profile.value) : props.name)
const positions = { ambassador: 'Амбасадор', senior_master: 'Старший майстер', master: 'Майстер' }
const position = computed(() => profile.value?.position_uk || (profile.value?.position ? positions[profile.value.position] : ''))
const services = computed(() => profile.value?.services?.map(service => service.title_uk || service.name).filter(Boolean) || [])
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :aria-label="`Інформація про майстра: ${profileName}`"
    max-width-class="max-w-md !h-auto"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head="{ close }">
      <div class="flex items-center gap-3">
        <div class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-ui bg-ui-subtle font-semibold text-ui-accent">
          <img v-if="avatarUrl && showAvatar" :src="avatarUrl" alt="" class="h-full w-full object-cover" @error="showAvatar = false" />
          <span v-else aria-hidden="true">{{ initials(profileName) || 'SC' }}</span>
        </div>
        <div class="min-w-0 flex-1">
          <h2 class="break-words text-base font-semibold text-ui-primary">{{ profileName }}</h2>
          <p v-if="position" class="text-sm text-ui-secondary">{{ position }}</p>
        </div>
        <ModalCloseButton @click="close" />
      </div>
    </template>
    <template #body>
      <div class="space-y-3 text-sm text-ui-secondary">
        <p v-if="pending" role="status">Завантаження профілю…</p>
        <p v-else-if="!profile">Деталі профілю недоступні.</p>
        <p v-if="profile?.description" class="whitespace-pre-line break-words">{{ profile.description }}</p>
        <p v-if="services.length" class="break-words"><span class="font-semibold text-ui-primary">Послуги</span> · {{ services.join(', ') }}</p>
        <dl v-if="metrics" class="grid grid-cols-2 gap-3">
          <div><dt>Виручка за період</dt><dd class="font-semibold text-ui-primary">{{ metrics.revenue }}</dd></div>
          <div><dt>Завершені візити</dt><dd class="font-semibold text-ui-primary">{{ metrics.visits }}</dd></div>
        </dl>
      </div>
    </template>
  </BaseModal>
</template>
