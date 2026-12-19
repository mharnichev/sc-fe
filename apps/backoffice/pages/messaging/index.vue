<script setup lang="ts">
import { ArchiveBoxIcon, ChatBubbleLeftRightIcon, DocumentDuplicateIcon, ExclamationTriangleIcon, EyeIcon, PaperAirplaneIcon, PauseIcon, PencilIcon, PlayIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { isNotificationType } from '~/utils/campaignAudience.mjs'
import type { AudienceRule, MessagingCampaign } from '~/types/messaging'

const api = useBackofficeApi()
const {
  campaignTypes,
  channels,
} = useMessagingUi()
const { canCreateMessagingDrafts, canSendMessagingCampaigns } = useBackofficeAccess()
const modal = useModal()

const { data, pending, error, refresh } = await useAsyncData('messaging-dashboard', () => api.getMessagingDashboard())
const route = useRoute()
const router = useRouter()
const communicationsView = computed(() => route.path === '/messaging/notifications' ? 'notifications' as const : 'campaigns' as const)
const isNotifications = computed(() => communicationsView.value === 'notifications')
const campaignsPage = ref(1)
const campaignsPageSize = 20
const campaignsSectionRef = ref<HTMLElement | null>(null)
const campaignStatusOptions = [
  { value: '', label: 'Усі статуси' },
  { value: 'draft', label: 'Чернетка' },
  { value: 'active', label: 'Активна' },
  { value: 'scheduled', label: 'Запланована' },
  { value: 'paused', label: 'На паузі' },
  { value: 'completed', label: 'Завершена' },
  { value: 'failed', label: 'Помилка' },
]
const campaignFilters = reactive({
  status: String(route.query.status || ''),
  type: '',
  channel: '',
  date_from: '',
  date_to: '',
  barber_id: null as number | null,
})
const activeCampaignFilterCount = computed(() => [
  campaignFilters.status,
  campaignFilters.type,
  campaignFilters.channel,
  campaignFilters.date_from,
  campaignFilters.date_to,
  campaignFilters.barber_id,
].filter(Boolean).length)
const [
  { data: campaignsData, pending: campaignsPending, error: campaignsError, refresh: refreshCampaigns },
  { data: masters },
] = await Promise.all([
  useAsyncData(() => `messaging-main-${communicationsView.value}`, () => api.getMessagingCampaigns(campaignsPage.value, campaignsPageSize, { ...campaignFilters, view: communicationsView.value }), { watch: [campaignsPage, communicationsView] }),
  useAsyncData('messaging-main-campaign-masters', () => api.adminGetMasters(1, 100)),
])
const telegramAudienceRules: AudienceRule[] = [{ type: 'all_clients' }]
const telegramAudiencePreviewLimit = 1000
const { data: telegramAudience, pending: telegramAudiencePending, error: telegramAudienceError, refresh: refreshTelegramAudience } = await useAsyncData(
  'messaging-telegram-audience',
  async () => {
    const [estimate, recipients] = await Promise.all([
      api.estimateMessagingAudience(telegramAudienceRules),
      api.previewMessagingRecipients(telegramAudienceRules, telegramAudiencePreviewLimit),
    ])
    return { estimate, recipients }
  },
)

const cards = computed(() => [
  { label: 'Активні кампанії', value: data.value?.active_campaigns || 0 },
  { label: 'Заплановані', value: data.value?.scheduled_campaigns || 0 },
  { label: 'Надіслано', value: data.value?.messages_sent || 0 },
  { label: 'Помилки', value: data.value?.failed_messages || 0 },
  { label: 'Доставка', value: `${data.value?.delivery_rate || 0}%` },
  { label: 'Запити відгуків', value: data.value?.review_requests_sent || 0 },
])
const telegramConnectedTotal = computed(() =>
  Math.max((telegramAudience.value?.estimate.total || 0) - (telegramAudience.value?.estimate.missing_chat_id || 0), 0),
)
const telegramConnectedRecipients = computed(() =>
  (telegramAudience.value?.recipients || []).filter(recipient => Boolean(recipient.telegram_chat_id)),
)
const masterItems = computed(() => Array.isArray(masters.value) ? masters.value : masters.value?.items || [])
const campaignTypeOptions = computed(() => [
  { value: '', label: 'Усі типи' },
  ...campaignTypes.filter(type => isNotificationType(type.value) === isNotifications.value).map(type => ({ value: type.value, label: type.label })),
])
const campaignChannelOptions = computed(() => [
  { value: '', label: 'Усі канали' },
  ...channels.map(channel => ({ value: channel.value, label: channel.label })),
])

const openCampaignEditor = async (campaign: MessagingCampaign) => {
  if (!isNotificationType(campaign.type)) { navigateTo(`/messaging/campaigns/${campaign.id}`); return }
  if (!canCreateMessagingDrafts.value) return
  if (await modal.open('messaging.campaign', { campaign, isNotifications: isNotifications.value })) {
    await refreshMessagingData()
  }
}

const refreshMessagingData = async () => {
  await Promise.all([refresh(), refreshCampaigns(), refreshTelegramAudience()])
}

const refreshCampaignsFirstPage = async () => {
  if (campaignsPage.value === 1) {
    await refreshCampaigns()
    return
  }
  campaignsPage.value = 1
  await nextTick()
}

const persistCampaignStatusQuery = () => {
  const query = { ...route.query }
  if (campaignFilters.status) query.status = campaignFilters.status
  else delete query.status
  return router.replace({ query })
}

const applyCampaignFilters = async () => {
  await persistCampaignStatusQuery()
  await refreshCampaignsFirstPage()
}

const clearCampaignFilters = async () => {
  campaignFilters.status = ''
  campaignFilters.type = ''
  campaignFilters.channel = ''
  campaignFilters.date_from = ''
  campaignFilters.date_to = ''
  campaignFilters.barber_id = null
  await persistCampaignStatusQuery()
  await refreshCampaignsFirstPage()
}

const viewFailedCampaigns = async () => {
  campaignFilters.status = 'failed'
  campaignFilters.type = ''
  campaignFilters.channel = ''
  campaignFilters.date_from = ''
  campaignFilters.date_to = ''
  campaignFilters.barber_id = null
  await persistCampaignStatusQuery()
  await refreshCampaignsFirstPage()
  await nextTick()
  campaignsSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const duplicateCampaign = async (campaign: MessagingCampaign) => {
  if (!canCreateMessagingDrafts.value) return
  const copy = await api.duplicateMessagingCampaign(campaign.id)
  if (campaign.offer_master_id || campaign.offer_promotion_id) { await navigateTo(`/messaging/campaigns/${copy.id}?duplicated=1`); return }
  await refreshMessagingData()
}

const ask = useConfirm()
const runCampaignAction = async (campaign: MessagingCampaign, action: 'archived' | 'delete' | 'paused' | 'active') => {
  const confirmed = await ask({
    title: action === 'delete' ? 'Видалити кампанію?' : 'Підтвердити дію',
    message: action === 'delete' ? 'Кампанію буде видалено. Цю дію не можна скасувати.' : 'Статус кампанії буде змінено.',
    confirmLabel: action === 'delete' ? 'Видалити' : 'Підтвердити',
    destructive: action === 'delete',
    onConfirm: async () => {
      if (!canSendMessagingCampaigns.value) return false
      if (action === 'delete') await api.deleteMessagingCampaign(campaign.id)
      else if (campaign.offer_master_id && action === 'paused') await api.pauseCampaign(campaign.id)
      else if (campaign.offer_master_id && action === 'active') await api.resumeCampaign(campaign.id)
      else await api.updateMessagingCampaignStatus(campaign.id, action)
    },
  })
  if (confirmed) await refreshMessagingData()
}
</script>

<template>
  <div class="messaging-page space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="ui-eyebrow text-sm uppercase tracking-[0.3em]">Комунікації</p>
        <h1 class="mt-2 text-3xl font-semibold text-ui-primary">{{ isNotifications ? 'Сповіщення' : 'Кампанії' }}</h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-ui-muted">
          {{ isNotifications ? 'Сервісні повідомлення за подіями: підтвердження, нагадування, скасування та запити відгуків.' : 'Маркетингові повідомлення: аудиторія, текст, канали, розклад і результати запусків.' }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <NuxtLink v-if="canCreateMessagingDrafts" :to="isNotifications ? '/messaging/campaigns/new?kind=notifications' : '/messaging/campaigns/new'" class="base-button base-button--primary min-h-11 gap-2 px-5 py-3 text-sm">
          <PlusIcon class="h-5 w-5" />
          {{ isNotifications ? 'Створити сповіщення' : 'Створити кампанію' }}
        </NuxtLink>
      </div>
    </div>

    <nav aria-label="Розділи комунікацій" class="flex flex-wrap gap-3"><NuxtLink to="/messaging/campaigns" class="base-button" :aria-current="!isNotifications ? 'page' : undefined">Кампанії</NuxtLink><NuxtLink to="/messaging/notifications" class="base-button" :aria-current="isNotifications ? 'page' : undefined">Сповіщення</NuxtLink><NuxtLink to="/messaging/templates" class="base-button">Шаблони</NuxtLink><NuxtLink to="/messaging/settings" class="base-button">Налаштування</NuxtLink></nav>
    <p class="text-xs text-ui-muted">Загальні показники всіх комунікацій (кампанії та сповіщення):</p>
    <BaseLoader v-if="pending" label="Завантаження комунікацій…" />
    <div v-else-if="error" class="ui-status-danger rounded-[1.25rem] p-5 text-sm">
      Не вдалося завантажити dashboard. <BaseButton class="font-semibold underline" @click="refresh()">Спробувати ще раз</BaseButton>
    </div>
    <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
      <BaseCard v-for="card in cards" :key="card.label" padding="sm">
        <p class="text-xs uppercase tracking-[0.18em] text-ui-muted">{{ card.label }}</p>
        <p class="mt-2 text-2xl font-semibold text-ui-primary">{{ card.value }}</p>
      </BaseCard>
    </div>

    <MessagingSmsCampaignsPanel v-if="isNotifications" @changed="refreshMessagingData" />

    <div v-if="!isNotifications" class="flex flex-wrap gap-3">
      <NuxtLink to="/messaging/offer-analytics" class="base-button base-button--neutral px-5 py-3 text-sm">Аналітика пропозицій</NuxtLink>
    </div>
    <section id="campaigns" ref="campaignsSectionRef" class="base-card rounded-[1.5rem] p-4 sm:p-5">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 class="text-xl font-semibold text-ui-primary">{{ isNotifications ? 'Подієві сповіщення' : 'Кампанії' }}</h2>
          <p class="mt-1 text-sm text-ui-muted">{{ isNotifications ? 'Налаштування подій і журнал доставки існуючих сповіщень.' : 'Маркетингові кампанії та історичні відправки з фільтрами, статусами й діями.' }}</p>
        </div>
      </div>

      <BaseFilterPanel
        class="mt-5"
        variant="subtle"
        padding="sm"
        aria-label="Фільтри кампаній"
        :loading="campaignsPending"
        :active-count="activeCampaignFilterCount"
        mobile-title="Фільтри кампаній"
        fields-class="md:grid-cols-2 xl:grid-cols-3"
        @apply="applyCampaignFilters"
        @clear="clearCampaignFilters"
      >
        <BaseSelect v-model="campaignFilters.status" :options="campaignStatusOptions" aria-label="Статус кампанії" menu-class="z-[220]" />
        <BaseSelect v-model="campaignFilters.type" :options="campaignTypeOptions" aria-label="Тип кампанії" menu-class="z-[220]" />
        <BaseSelect v-model="campaignFilters.channel" :options="campaignChannelOptions" aria-label="Канал кампанії" menu-class="z-[220]" />
        <BaseFilterPeriod class="col-span-full" v-model:date-from="campaignFilters.date_from" v-model:date-to="campaignFilters.date_to" />
        <BaseDateRange
          v-model:date-from="campaignFilters.date_from"
          v-model:date-to="campaignFilters.date_to"
          from-label="Дата від"
          to-label="Дата до"
          from-placeholder="Початок дати"
          to-placeholder="Кінець дати"
          input-class="base-control px-4 py-3 text-sm"
          class="md:col-span-2 xl:col-span-2"
        />
        <MasterSelect v-model="campaignFilters.barber_id" :masters="masterItems" label="Майстер" value-type="number" all-label="Усі майстри" compact menu-class="z-[220]" />
      </BaseFilterPanel>

      <div v-if="campaignsError" class="ui-status-danger mt-5 rounded-[1.25rem] p-5 text-sm">
        Не вдалося завантажити кампанії.
      </div>
      <BaseTable
        sticky-actions
        wrapper-class="mt-5"
        caption="Кампанії"
        min-width="72rem"
        :loading="campaignsPending"
        loading-label="Завантаження кампаній…"
        :empty="!campaignsData?.items.length"
        empty-title="Кампаній за цими фільтрами немає"
      >
        <template #head>
          <tr>
            <th>Назва</th><th>Тип</th><th>Канал</th><th>Статус</th><th v-if="!isNotifications">Аудиторія</th><th>Sent / failed</th><th>Заплановано</th><th>Автор</th><th>Дії</th>
          </tr>
        </template>
            <tr v-for="campaign in campaignsData?.items || []" :key="campaign.id">
              <td data-label="Назва" class="font-medium text-ui-primary">{{ campaign.name }}</td>
              <td data-label="Тип" class="px-4 py-3"><MessagingCampaignTypeBadge :type="campaign.type" /></td>
              <td data-label="Канал" class="px-4 py-3"><MessagingChannelBadge :channel="campaign.channel" /></td>
              <td data-label="Статус" class="px-4 py-3"><MessagingCampaignStatusBadge :status="campaign.status" /></td>
              <td v-if="!isNotifications" data-label="Аудиторія" class="text-ui-secondary">{{ campaign.audience_size }}</td>
              <td data-label="Sent / failed" class="text-ui-secondary">{{ campaign.sent_count }} / {{ campaign.failed_count }}</td>
              <td data-label="Заплановано" class="text-ui-secondary">{{ campaign.scheduled_at ? new Date(campaign.scheduled_at).toLocaleString('uk-UA') : '—' }}</td>
              <td data-label="Автор" class="text-ui-secondary">{{ campaign.created_by }}</td>
              <td data-label="Дії" class="px-4 py-3">
                <div class="flex flex-wrap gap-2">
                  <NuxtLink :to="`/messaging/campaigns/${campaign.id}`" class="base-button base-button--icon h-9 w-9 p-0" title="Деталі"><EyeIcon class="h-4 w-4" /></NuxtLink>
                  <BaseButton v-if="canCreateMessagingDrafts" variant="icon" class="h-9 w-9" title="Редагувати повідомлення" @click="openCampaignEditor(campaign)"><PencilIcon class="h-4 w-4" /></BaseButton>
                  <BaseButton v-if="canCreateMessagingDrafts" variant="icon" class="h-9 w-9" title="Дублювати" @click="duplicateCampaign(campaign)"><DocumentDuplicateIcon class="h-4 w-4" /></BaseButton>
                  <BaseButton v-if="canSendMessagingCampaigns && (isNotifications || ['active', 'paused'].includes(campaign.status))" variant="icon" class="h-9 w-9" :title="campaign.status === 'paused' ? 'Поновити' : 'Пауза'" @click="runCampaignAction(campaign, campaign.status === 'paused' ? 'active' : 'paused')">
                    <PlayIcon v-if="campaign.status === 'paused'" class="h-4 w-4" /><PauseIcon v-else class="h-4 w-4" />
                  </BaseButton>
                  <BaseButton v-if="canSendMessagingCampaigns" variant="icon" class="h-9 w-9" title="Архів" @click="runCampaignAction(campaign, 'archived')"><ArchiveBoxIcon class="h-4 w-4" /></BaseButton>
                  <BaseButton v-if="canSendMessagingCampaigns" variant="danger-icon" class="h-9 w-9 p-0" title="Видалити" @click="runCampaignAction(campaign, 'delete')"><TrashIcon class="h-4 w-4" /></BaseButton>
                </div>
              </td>
            </tr>
      </BaseTable>

      <div class="mt-5 flex flex-wrap items-center gap-3">
        <BaseButton variant="neutral" :disabled="campaignsPage === 1" @click="campaignsPage = Math.max(1, campaignsPage - 1)">Попередня</BaseButton>
        <span class="text-sm text-ui-muted">Сторінка {{ campaignsPage }}</span>
        <BaseButton variant="neutral" :disabled="!campaignsData || campaignsPage * campaignsPageSize >= campaignsData.total" @click="campaignsPage += 1">Наступна</BaseButton>
      </div>
    </section>

    <BaseCard as="section">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 class="text-xl font-semibold text-ui-primary">Telegram підключення клієнтів</h2>
          <p class="mt-1 text-sm text-ui-muted">Актуальний зріз клієнтів, які мають chat_id, маркетингову згоду або відписку.</p>
        </div>
        <BaseButton class="messaging-secondary-action rounded-full px-4 py-2 text-sm font-medium" :disabled="telegramAudiencePending" @click="refreshTelegramAudience()">
          Оновити
        </BaseButton>
      </div>

      <BaseLoader v-if="telegramAudiencePending" class="mt-5" label="Завантаження Telegram статистики…" />
      <div v-else-if="telegramAudienceError" class="ui-status-danger mt-5 rounded-2xl p-4 text-sm">
        Не вдалося завантажити Telegram статистику.
      </div>
      <template v-else>
        <div class="mt-5 grid gap-3 md:grid-cols-4">
          <BaseCard v-for="metric in [
            { label: 'Усього клієнтів', value: telegramAudience?.estimate.total || 0 },
            { label: 'TG підключено', value: telegramConnectedTotal },
            { label: 'Готові до маркетингу', value: telegramAudience?.estimate.eligible || 0 },
          ]" :key="metric.label" variant="subtle" padding="sm">
            <p class="text-xs uppercase tracking-[0.18em] text-ui-muted">{{ metric.label }}</p>
            <p class="mt-2 text-2xl font-semibold text-ui-primary">{{ metric.value }}</p>
          </BaseCard>
          <BaseCard variant="subtle" padding="sm">
            <p class="text-xs uppercase tracking-[0.18em] text-ui-muted">Без TG / opt-out</p>
            <p class="mt-2 text-2xl font-semibold text-ui-primary">
              {{ telegramAudience?.estimate.missing_chat_id || 0 }} / {{ telegramAudience?.estimate.opted_out || 0 }}
            </p>
          </BaseCard>
        </div>

        <div class="mt-5">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 class="font-semibold text-ui-primary">Підключені TG-акаунти</h3>
            <p class="text-xs text-ui-muted">
              Показано {{ telegramConnectedRecipients.length }} із {{ telegramConnectedTotal }} підключених.
            </p>
          </div>
          <MessagingRecipientPreviewTable
            :recipients="telegramConnectedRecipients"
            empty-label="Підключених Telegram акаунтів у поточному зрізі немає."
          />
        </div>
      </template>
    </BaseCard>

    <BaseCard as="section">
        <h2 class="text-xl font-semibold text-ui-primary">Швидкі дії</h2>
        <div class="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <NuxtLink to="/messaging/campaigns/new" class="base-card base-card--interactive flex items-center gap-3 rounded-2xl bg-ui-subtle p-4 text-sm font-medium text-ui-primary">
            <PaperAirplaneIcon class="h-5 w-5 text-ui-accent" /> Створити кампанію
          </NuxtLink>
          <NuxtLink to="/messaging/templates" class="base-card base-card--interactive flex items-center gap-3 rounded-2xl bg-ui-subtle p-4 text-sm font-medium text-ui-primary">
            <DocumentDuplicateIcon class="h-5 w-5 text-ui-accent" /> Створити шаблон
          </NuxtLink>
          <NuxtLink to="/messaging/settings" class="base-card base-card--interactive flex items-center gap-3 rounded-2xl bg-ui-subtle p-4 text-sm font-medium text-ui-primary">
            <ChatBubbleLeftRightIcon class="h-5 w-5 text-ui-accent" /> Тестовий отримувач
          </NuxtLink>
          <BaseButton
            type="button"
            class="ui-status-danger flex items-center gap-3 rounded-2xl p-4 text-left text-sm font-medium"
            @click="viewFailedCampaigns"
          >
            <ExclamationTriangleIcon class="h-5 w-5" /> Переглянути помилки
          </BaseButton>
        </div>
    </BaseCard>
  </div>
</template>
