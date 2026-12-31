<script setup lang="ts">
import { DocumentDuplicateIcon, PencilIcon } from '@heroicons/vue/24/outline'
import type { MessageTemplate } from '~/types/messaging'
import ShopNoticeTemplates from '~/components/messaging/ShopNoticeTemplates.vue'

const api = useBackofficeApi()
const auth = useAuthStore()
const { campaignTypes, channels, campaignTypeLabel } = useMessagingUi()
const { canCreateMessagingDrafts, canSendMessagingCampaigns } = useBackofficeAccess()

const page = ref(1)
const pageSize = 20
const filters = reactive({ search: '', campaign_type: '', channel: '', language: '', is_active: null as boolean | null })
const activeFilterCount = computed(() => [
  filters.search.trim(),
  filters.campaign_type,
  filters.channel,
  filters.language,
].filter(Boolean).length + Number(filters.is_active !== null))
const modal = useModal()
const campaignTypeOptions = computed(() => [
  { value: '', label: 'Усі типи' },
  ...campaignTypes.map(type => ({ value: type.value, label: type.label })),
])
const channelOptions = computed(() => [
  { value: '', label: 'Усі канали' },
  ...channels.map(channel => ({ value: channel.value, label: channel.label })),
])
const languageOptions = [
  { value: '', label: 'Усі мови' },
  { value: 'uk', label: 'Українська' },
  { value: 'en', label: 'English' },
]

const { data, pending, error, refresh } = await useAsyncData('messaging-templates', () => api.getMessageTemplates(page.value, pageSize, filters), { watch: [page] })

const refreshFirstPage = async () => {
  if (page.value === 1) {
    await refresh()
    return
  }
  page.value = 1
  await nextTick()
}

const applyFilters = () => refreshFirstPage()

const clearFilters = async () => {
  Object.assign(filters, { search: '', campaign_type: '', channel: '', language: '', is_active: null })
  await refreshFirstPage()
}

const openEditor = async (template?: MessageTemplate) => {
  if (!canCreateMessagingDrafts.value) return
  if (await modal.open('messaging.template', { template })) await refresh()
}

const duplicate = async (template: MessageTemplate) => {
  await api.duplicateMessageTemplate(template.id)
  await refresh()
}

const ask = useConfirm()
const deleteTemplate = async (template: MessageTemplate) => {
  const confirmed = await ask({
    title: 'Видалити шаблон?',
    message: 'Шаблон буде видалено. Існуючі кампанії не зміняться, але нові кампанії більше не зможуть його обрати.',
    confirmLabel: 'Видалити',
    destructive: true,
    onConfirm: async () => {
      if (!canSendMessagingCampaigns.value) return false
      await api.deleteMessageTemplate(template.id)
    },
  })
  if (confirmed) await refresh()
}
</script>

<template>
  <div class="messaging-page space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="text-sm uppercase tracking-[0.3em] text-ui-accent">Messaging</p>
        <h1 class="mt-2 text-3xl font-semibold text-ui-primary">Шаблони повідомлень</h1>
      </div>
      <BaseButton v-if="canCreateMessagingDrafts" class="rounded-full bg-slate-950 px-5 py-3 text-sm font-medium text-white" @click="openEditor()">Новий шаблон</BaseButton>
    </div>

    <ShopNoticeTemplates v-if="auth.user?.is_superuser" />

    <BaseFilterPanel
      :loading="pending"
      :active-count="activeFilterCount"
      mobile-title="Фільтри шаблонів"
      fields-class="md:grid-cols-2 2xl:grid-cols-4"
      @apply="applyFilters"
      @clear="clearFilters"
    >
      <BaseInput v-model="filters.search" type="search" placeholder="Пошук шаблону" aria-label="Пошук шаблонів" />
      <BaseSelect v-model="filters.campaign_type" :options="campaignTypeOptions" aria-label="Тип кампанії шаблону" />
      <BaseSelect v-model="filters.channel" :options="channelOptions" aria-label="Канал шаблону" />
      <BaseSelect v-model="filters.language" :options="languageOptions" aria-label="Мова шаблону" />
    </BaseFilterPanel>

    <div v-if="error" class="rounded-[1.25rem] border border-ui-danger bg-ui-danger-surface p-5 text-sm text-ui-danger">Не вдалося завантажити шаблони.</div>
    <BaseTable
      sticky-actions
      caption="Шаблони повідомлень"
      min-width="56rem"
      :loading="pending"
      loading-label="Завантажуємо шаблони…"
      :empty="!data?.items.length"
      empty-title="Шаблонів ще немає"
    >
      <template #head>
          <tr>
            <th>Назва</th>
            <th>Тип</th>
            <th>Канал</th>
            <th>Мова</th>
            <th>Статус</th>
            <th>Дії</th>
          </tr>
      </template>
          <tr v-for="template in data?.items || []" :key="template.id">
            <td>
              <p class="font-medium text-ui-primary">{{ template.name }}</p>
              <p v-if="template.is_default" class="mt-1 text-xs text-ui-accent">За замовчуванням</p>
            </td>
            <td class="text-ui-secondary">{{ campaignTypeLabel(template.campaign_type) }}</td>
            <td><MessagingChannelBadge :channel="template.channel" /></td>
            <td class="text-ui-secondary">{{ template.language }}</td>
            <td>
              <BaseBadge :tone="template.is_active ? 'success' : 'neutral'">{{ template.is_active ? 'активний' : 'неактивний' }}</BaseBadge>
            </td>
            <td>
              <div class="flex gap-2">
                <BaseButton v-if="canCreateMessagingDrafts" variant="icon" aria-label="Редагувати шаблон" title="Редагувати" @click="openEditor(template)"><PencilIcon class="h-4 w-4" /></BaseButton>
                <BaseButton v-if="canCreateMessagingDrafts" variant="icon" aria-label="Дублювати шаблон" title="Дублювати" @click="duplicate(template)"><DocumentDuplicateIcon class="h-4 w-4" /></BaseButton>
                <BaseButton v-if="canSendMessagingCampaigns" variant="danger-icon" class="h-10 w-10 p-0" aria-label="Видалити шаблон" title="Видалити" @click="deleteTemplate(template)"><TrashIcon class="h-4 w-4" /></BaseButton>
              </div>
            </td>
          </tr>
    </BaseTable>
  </div>
</template>
