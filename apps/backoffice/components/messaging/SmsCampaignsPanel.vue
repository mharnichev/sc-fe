<script setup lang="ts">
import { ArrowPathIcon, BellAlertIcon, CheckCircleIcon, ClockIcon, EyeIcon, PencilIcon, PlayCircleIcon, PlusIcon, StarIcon } from '@heroicons/vue/24/outline'
import { scenarioBody, scenarioMetaNumber, type SmsScenarioDefinition } from '~/components/messaging/smsScenario'
import type { MessagingCampaign } from '~/types/messaging'

const api = useBackofficeApi()
const {
  statusLabel,
  statusClass,
  campaignTypeLabel,
} = useMessagingUi()
const { canCreateMessagingDrafts, canSendMessagingCampaigns } = useBackofficeAccess()
const { apiErrorMessage } = useBookingFormatting()
const toast = useBaseToastNotification()
const emit = defineEmits<{ changed: [] }>()

type SmsJob = 'pending' | 'reminders'

const scenarioDefinitions: SmsScenarioDefinition[] = [
  {
    key: 'booking_confirmation',
    name: 'SMS підтвердження запису',
    type: 'booking_confirmation',
    locationKey: 'sms_booking_confirmation',
    trigger: 'Одразу після створення запису',
    recipient: 'customer',
    defaultBody: '✅ Ви записані до майстра {master_name} на {appointment_date} о {appointment_time}. Чекаємо у {barbershop_name}.\n\n◉ Переглянути: {manage_url}\n\n❌ Скасувати: {cancel_url}',
    metadata: { recipient: 'customer', trigger: 'booking_created' },
    icon: CheckCircleIcon,
    toneClass: 'messaging-tone-success',
  },
  {
    key: 'two_hour_reminder',
    name: 'SMS нагадування за 2 години',
    type: 'appointment_reminder',
    locationKey: 'sms_booking_two_hour_reminder',
    trigger: 'За 2 години до запису, вікно 30 хв',
    recipient: 'customer',
    defaultBody: 'Нагадуємо, сьогодні о {appointment_time} у вас візит до майстра {master_name}. Будемо раді бачити вас у {barbershop_name}.',
    metadata: { recipient: 'customer', trigger: 'booking_upcoming', lead_hours: 2, window_minutes: 30 },
    icon: BellAlertIcon,
    toneClass: 'messaging-tone-warning',
  },
  {
    key: 'review_request',
    name: 'SMS запит відгуку після візиту',
    type: 'post_visit_review_request',
    locationKey: 'sms_post_visit_review_request',
    trigger: 'Через 2 години після завершення візиту',
    recipient: 'customer',
    defaultBody: 'Як вам візит до {master_name}?\n\nОдна хвилина, і ми ще краще: {{review_link}} ★',
    metadata: {
      recipient: 'customer',
      trigger: 'booking_completed',
      primary_channel: 'sms',
      fallback_channel: null,
      quiet_hours_enabled: true,
      quiet_hours_from: '21:00',
      quiet_hours_to: '09:00',
      frequency_cap_count: 1,
      frequency_cap_days: 30,
      exclusions: {},
    },
    icon: StarIcon,
    toneClass: 'messaging-tone-accent',
  },
]

const page = ref(1)
const pageSize = 20
const statusFilter = ref('')
const activeFilterCount = computed(() => statusFilter.value ? 1 : 0)
const runningJob = ref<SmsJob | null>(null)
const modal = useModal()

const { data, pending, error, refresh } = await useAsyncData(
  'messaging-sms-campaigns',
  async () => {
    const [customer, master] = await Promise.all([
      api.getMessagingCampaigns(page.value, pageSize, { status: statusFilter.value, recipient: 'customer', channel: 'sms', view: 'notifications' }),
      api.getMessagingCampaigns(page.value, pageSize, { status: statusFilter.value, recipient: 'master', view: 'notifications' }),
    ])
    return { customer, master }
  },
  { watch: [page] },
)

const campaigns = computed(() => [
  ...(data.value?.customer.items || []),
  ...(data.value?.master.items || []),
])
const campaignGroups = computed(() => [
  {
    key: 'customer',
    title: 'Повідомлення клієнтам',
    caption: 'SMS кампанії для клієнтів',
    emptyTitle: 'Повідомлень для клієнтів за цими фільтрами немає',
    total: data.value?.customer.total || 0,
    campaigns: data.value?.customer.items || [],
  },
  {
    key: 'master',
    title: 'Повідомлення майстрам',
    caption: 'Telegram та email кампанії для майстрів',
    emptyTitle: 'Повідомлень для майстрів за цими фільтрами немає',
    total: data.value?.master.total || 0,
    campaigns: data.value?.master.items || [],
  },
])
const scenarioByLocation = computed(() => new Map(campaigns.value.map(campaign => [campaign.location_key, campaign])))
const scenarioByName = computed(() => new Map(campaigns.value.map(campaign => [campaign.name, campaign])))
const smsScenarios = computed(() =>
  scenarioDefinitions.map(definition => ({
    definition,
    campaign:
      scenarioByLocation.value.get(definition.locationKey)
      || scenarioByName.value.get(definition.name)
      || null,
  })),
)

const statusOptions = [
  { value: '', label: 'Усі статуси' },
  { value: 'draft', label: 'Чернетка' },
  { value: 'active', label: 'Активна' },
  { value: 'paused', label: 'На паузі' },
  { value: 'completed', label: 'Завершена' },
  { value: 'archived', label: 'Архів' },
]
const campaignScenarioDefinition = (campaign: MessagingCampaign) =>
  scenarioDefinitions.find(item => item.locationKey === campaign.location_key || item.name === campaign.name) || null

const openEditor = async (definition: SmsScenarioDefinition, campaign: MessagingCampaign | null) => {
  if (!canCreateMessagingDrafts.value) return
  if (await modal.open('messaging.sms', { definition, campaign })) {
    await refresh()
    emit('changed')
  }
}

const openCampaignEditor = (campaign: MessagingCampaign) => {
  const definition = campaignScenarioDefinition(campaign)
  if (definition) openEditor(definition, campaign)
}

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
  statusFilter.value = ''
  await refreshFirstPage()
}

const runJob = async (job: SmsJob) => {
  if (!canSendMessagingCampaigns.value) return
  runningJob.value = job
  try {
    if (job === 'pending') {
      const result = await api.processPendingMessages()
      toast.success(`Оброблено повідомлень: ${result.processed}.`)
    }
    else {
      const result = await api.sendBookingSmsReminders()
      toast.success(`SMS нагадувань відправлено: ${result.sent}.`)
    }
    await refresh()
    emit('changed')
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося виконати SMS дію.'))
  }
  finally {
    runningJob.value = null
  }
}
</script>

<template>
  <div class="space-y-6">
    <section class="rounded-[1.75rem] border border-ui bg-ui-surface p-5 shadow-sm">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="text-xl font-semibold text-ui-primary">SMS сценарії</h2>
            <MessagingChannelBadge channel="sms" />
          </div>
          <p class="mt-1 max-w-2xl text-sm leading-6 text-ui-secondary">Автоматичні SMS для підтверджень, нагадувань і запитів відгуку після візиту.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <BaseButton class="messaging-secondary-action inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium" :disabled="pending" @click="refresh()">
            <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
            Оновити
          </BaseButton>
          <BaseButton
            v-if="canSendMessagingCampaigns"
            class="messaging-secondary-action inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
            :disabled="Boolean(runningJob)"
            @click="runJob('reminders')"
          >
            <ClockIcon class="h-4 w-4" aria-hidden="true" />
            {{ runningJob === 'reminders' ? 'Відправляємо...' : 'Нагадування 2г' }}
          </BaseButton>
          <BaseButton
            v-if="canSendMessagingCampaigns"
            class="messaging-primary-action inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
            :disabled="Boolean(runningJob)"
            @click="runJob('pending')"
          >
            <PlayCircleIcon class="h-4 w-4" aria-hidden="true" />
            {{ runningJob === 'pending' ? 'Обробляємо...' : 'Обробити чергу' }}
          </BaseButton>
        </div>
      </div>

      <div v-if="pending" class="mt-5 grid gap-4 lg:grid-cols-2">
        <div v-for="index in 2" :key="index" class="h-56 animate-pulse rounded-[1.25rem] bg-ui-subtle" />
      </div>
      <div v-else-if="error" class="mt-5 rounded-[1.25rem] border border-ui-danger bg-ui-danger-surface p-5 text-sm text-ui-danger">
        Не вдалося завантажити SMS кампанії. <BaseButton class="font-semibold underline" @click="refresh()">Спробувати ще раз</BaseButton>
      </div>
      <div v-else class="mt-5 grid gap-4 lg:grid-cols-2">
        <article
          v-for="item in smsScenarios"
          :key="item.definition.key"
          class="rounded-[1.25rem] border border-ui bg-ui-elevated p-4"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <span class="flex h-10 w-10 items-center justify-center rounded-full" :class="item.definition.toneClass">
                <component :is="item.definition.icon" class="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 class="font-semibold text-ui-primary">{{ item.definition.name }}</h3>
                <p class="mt-1 text-xs text-ui-secondary">{{ item.definition.trigger }}</p>
              </div>
            </div>
            <span class="rounded-full px-3 py-1 text-xs font-medium" :class="item.campaign ? statusClass(item.campaign.status) : 'bg-ui-danger-surface text-ui-danger'">
              {{ item.campaign ? statusLabel(item.campaign.status) : 'Не створено' }}
            </span>
          </div>

          <div class="mt-4 space-y-3 text-sm">
            <div class="flex justify-between gap-3">
              <span class="text-ui-secondary">Тип</span>
              <span class="font-medium text-ui-primary">{{ campaignTypeLabel(item.campaign?.type || item.definition.type) }}</span>
            </div>
            <div v-if="item.definition.key === 'two_hour_reminder'" class="flex justify-between gap-3">
              <span class="text-ui-secondary">Lead / window</span>
              <span class="font-medium text-ui-primary">
                {{ scenarioMetaNumber(item.campaign, 'lead_hours', 2) }}г / {{ scenarioMetaNumber(item.campaign, 'window_minutes', 30) }}хв
              </span>
            </div>
            <div v-if="item.campaign" class="flex justify-between gap-3">
              <span class="text-ui-secondary">Sent / failed</span>
              <span class="font-medium text-ui-primary">{{ item.campaign.sent_count }} / {{ item.campaign.failed_count }}</span>
            </div>
            <div>
              <p class="text-ui-secondary">Повідомлення</p>
              <p class="mt-1 min-h-16 whitespace-pre-line rounded-2xl bg-ui-surface p-3 leading-6 text-ui-primary">
                {{ scenarioBody(item.definition, item.campaign) }}
              </p>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap gap-2">
            <BaseButton variant="ghost"
              v-if="canCreateMessagingDrafts"
              class="!p-0 inline-flex h-10 w-10 items-center justify-center rounded-full border border-ui text-ui-primary"
              :aria-label="item.campaign ? 'Редагувати SMS сценарій' : 'Створити SMS сценарій'"
              :title="item.campaign ? 'Редагувати' : 'Створити'"
              @click="openEditor(item.definition, item.campaign)"
            >
              <PencilIcon v-if="item.campaign" class="h-4 w-4" aria-hidden="true" />
              <PlusIcon v-else class="h-4 w-4" aria-hidden="true" />
            </BaseButton>
            <NuxtLink
              v-if="item.campaign"
              :to="`/messaging/campaigns/${item.campaign.id}`"
              class="inline-flex h-10 w-10 items-center justify-center rounded-full border border-ui text-ui-primary"
              aria-label="Деталі SMS кампанії"
              title="Деталі"
            >
              <EyeIcon class="h-4 w-4" aria-hidden="true" />
            </NuxtLink>
          </div>
        </article>
      </div>
    </section>

    <section class="rounded-[1.75rem] border border-ui bg-ui-surface p-5 shadow-sm">
      <div>
        <div>
          <h2 class="text-xl font-semibold text-ui-primary">Кампанії за отримувачем</h2>
          <p class="mt-1 text-sm text-ui-secondary">SMS для клієнтів та Telegram- й email-повідомлення для майстрів.</p>
        </div>
      </div>

      <BaseFilterPanel
        class="mt-5"
        variant="subtle"
        padding="sm"
        aria-label="Фільтри SMS кампаній"
        :loading="pending"
        :active-count="activeFilterCount"
        mobile-title="Фільтри SMS кампаній"
        fields-class="sm:grid-cols-[minmax(0,16rem)]"
        @apply="applyFilters"
        @clear="clearFilters"
      >
        <BaseSelect v-model="statusFilter" :options="statusOptions" aria-label="Статус SMS кампанії" menu-class="z-[220]" />
      </BaseFilterPanel>

      <div class="mt-5 space-y-6">
        <section v-for="group in campaignGroups" :key="group.key">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 class="font-semibold text-ui-primary">{{ group.title }}</h3>
            <span class="rounded-full bg-ui-subtle px-3 py-1 text-xs font-medium text-ui-secondary">
              {{ group.total }}
            </span>
          </div>

          <BaseTable
            sticky-actions
            :caption="group.caption"
            min-width="72rem"
            :loading="pending"
            loading-label="Завантажуємо кампанії…"
            :empty="!group.campaigns.length"
            :empty-title="group.emptyTitle"
          >
            <template #head>
              <tr>
                <th>Назва</th>
                <th>Тип</th>
                <th>Канал</th>
                <th>Статус</th>
                <th>Location</th>
                <th>Sent / failed</th>
                <th>Оновлено</th>
                <th>Дії</th>
              </tr>
            </template>
            <tr v-for="campaign in group.campaigns" :key="campaign.id">
              <td class="font-medium text-ui-primary">{{ campaign.name }}</td>
              <td><MessagingCampaignTypeBadge :type="campaign.type" /></td>
              <td><MessagingChannelBadge :channel="campaign.channel" /></td>
              <td><MessagingCampaignStatusBadge :status="campaign.status" /></td>
              <td class="text-ui-secondary">{{ campaign.location_key || '—' }}</td>
              <td class="text-ui-secondary">{{ campaign.sent_count }} / {{ campaign.failed_count }}</td>
              <td class="whitespace-nowrap text-ui-secondary">{{ campaign.updated_at ? new Date(campaign.updated_at).toLocaleString('uk-UA') : '—' }}</td>
              <td>
                <div class="flex flex-wrap gap-2">
                  <BaseButton
                    v-if="canCreateMessagingDrafts && campaignScenarioDefinition(campaign)"
                    variant="icon"
                    aria-label="Редагувати SMS кампанію"
                    title="Редагувати"
                    @click="openCampaignEditor(campaign)"
                  >
                    <PencilIcon class="h-4 w-4" aria-hidden="true" />
                  </BaseButton>
                  <NuxtLink :to="`/messaging/campaigns/${campaign.id}`" class="base-button base-button--icon h-10 w-10 p-0" aria-label="Переглянути SMS кампанію" title="Деталі">
                    <EyeIcon class="h-4 w-4" aria-hidden="true" />
                  </NuxtLink>
                </div>
              </td>
            </tr>
          </BaseTable>
        </section>
      </div>

      <div class="mt-5 flex flex-wrap items-center gap-3">
        <BaseButton variant="ghost" :disabled="page === 1" class="rounded-full border border-ui px-4 py-2 text-sm disabled:opacity-50" @click="page = Math.max(1, page - 1)">Попередня</BaseButton>
        <span class="text-sm text-ui-secondary">Сторінка {{ page }}</span>
        <BaseButton variant="ghost" :disabled="!data || (page * pageSize >= data.customer.total && page * pageSize >= data.master.total)" class="rounded-full border border-ui px-4 py-2 text-sm disabled:opacity-50" @click="page += 1">Наступна</BaseButton>
      </div>
    </section>
  </div>
</template>
