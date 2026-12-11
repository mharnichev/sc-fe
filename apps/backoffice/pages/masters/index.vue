<script setup lang="ts">
import { CheckCircleIcon, EyeIcon, NoSymbolIcon, PencilIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { initials } from '@shared-utils'
import type { Master } from '~/composables/useBackofficeApi'
import type { MasterRatingStatistics } from '~/types/reviews'
import { formatRating } from '~/utils/reviews'

const api = useBackofficeApi()
const auth = useAuthStore()
const assetUrl = useAssetUrl()
const toast = useBaseToastNotification()
const { masterName, normalizeItems, normalizeTotal, apiErrorMessage } = useBookingFormatting()

const canManageMasters = computed(() => Boolean(auth.user?.is_superuser))
const { canReviewMasterRegistrations } = useBackofficeAccess()
const page = ref(1)
const pageSize = 100
const filters = reactive({ search: '', is_active: '' })
const draft = reactive({ ...filters })
const activeFilterCount = computed(() => [filters.search.trim(), filters.is_active].filter(Boolean).length)
const activeStatusOptions = [
  { value: '', label: 'Будь-яка доступність' },
  { value: 'true', label: 'Доступні для запису' },
  { value: 'false', label: 'Недоступні для запису' },
]
const editing = ref<Master | null>(null)
const masterModalOpen = ref(false)
const togglingMaster = ref<Master | null>(null)
const togglePending = ref(false)

const { data, pending, error, refresh } = await useAsyncData(
  'admin-masters',
  () => {
    if (!canManageMasters.value) return Promise.resolve([] as Master[])
    return api.adminGetMasters(page.value, pageSize, {
      search: filters.search || undefined,
      is_active: filters.is_active === '' ? null : filters.is_active === 'true',
    })
  },
  { watch: [page] },
)
const { data: redirectMasters, refresh: refreshRedirectMasters } = await useAsyncData(
  'admin-master-redirect-options',
  () => canManageMasters.value ? api.adminGetMasters(1, pageSize, { is_active: true }) : Promise.resolve([] as Master[]),
)
const { data: ratingData, error: ratingError, refresh: refreshRatings } = await useAsyncData(
  'admin-master-review-ratings',
  () => canManageMasters.value ? api.adminGetMasterRatings() : Promise.resolve([] as MasterRatingStatistics[]),
)

const masters = computed(() => normalizeItems(data.value))
const allKnownMasters = computed(() => {
  const byId = new Map<number, Master>()
  for (const master of [...normalizeItems(redirectMasters.value), ...masters.value]) {
    byId.set(master.id, master)
  }
  return Array.from(byId.values())
})
const total = computed(() => normalizeTotal(data.value))
const ratingsByMaster = computed(() => new Map((ratingData.value || []).map(item => [item.master_id, item])))
const isMasterActive = (master: Master) => Boolean(master.is_active ?? master.status !== 'неактивний')
const isMasterTelegramConnected = (master: Master) => Boolean(master.telegram_chat_id?.trim())
const masterReviewsRoute = (master: Master, moderationStatus: 'approved' | 'pending') => ({
  path: '/reviews',
  query: { master_id: String(master.id), moderation_status: moderationStatus },
})
const masterRedirectId = (master: Master) => master.bookingRedirectMasterId ?? master.booking_redirect_master_id ?? null
const masterRedirectLabel = (master: Master) => {
  const redirectId = masterRedirectId(master)
  if (!redirectId) return ''
  const target = allKnownMasters.value.find(item => item.id === redirectId)
  return target ? masterName(target) : `Майстер #${redirectId}`
}
const masterImageUrl = (master: Master) =>
  assetUrl(master.avatar || master.avatar_url || master.photo || master.photo_url)
const masterInitials = (master: Master) => initials(masterName(master)) || 'SC'
const masterPositionLabel = (master: Master) =>
  master.position_uk || ({
    ambassador: 'Амбасадор',
    senior_master: 'Старший Майстер',
    master: 'Майстер',
  } as Record<string, string>)[master.position || ''] || 'Позицію не вказано'

const openCreateMaster = () => {
  editing.value = null
  masterModalOpen.value = true
}

const editMaster = (master: Master) => {
  editing.value = master
  masterModalOpen.value = true
}

const openApprovedMaster = async (id: number) => {
  if (!canManageMasters.value) return
  try {
    for (let lookupPage = 1; ; lookupPage++) {
      const result = await api.adminGetMasters(lookupPage, pageSize)
      const items = normalizeItems(result)
      const master = items.find(item => item.id === id)
      if (master) {
        editMaster(master)
        return
      }
      if (!items.length || lookupPage * pageSize >= normalizeTotal(result)) break
    }
    toast.error('Картку майстра не знайдено.')
  }
  catch {
    toast.error('Не вдалося відкрити картку майстра. Спробуйте ще раз.')
  }
}

const handleMasterSaved = async (message: string) => {
  toast.success(message)
  editing.value = null
  await refresh()
  await refreshRedirectMasters()
  await refreshRatings()
}

const handleMasterModalUpdate = (value: boolean) => {
  masterModalOpen.value = value
  if (!value) editing.value = null
}

const toggleContextItems = computed(() => {
  if (!togglingMaster.value) return []
  return [
    { label: 'Майстер', value: masterName(togglingMaster.value) },
    { label: 'Запис зараз', value: isMasterActive(togglingMaster.value) ? 'доступний' : 'недоступний' },
    { label: 'Запис після зміни', value: isMasterActive(togglingMaster.value) ? 'недоступний' : 'доступний' },
  ]
})

const openToggleMasterConfirm = (master: Master) => {
  if (!canManageMasters.value) return
  togglingMaster.value = master
}

const handleToggleConfirmUpdate = (value: boolean) => {
  if (!value && !togglePending.value) togglingMaster.value = null
}

const confirmToggleMaster = async () => {
  const master = togglingMaster.value
  if (!master) return

  togglePending.value = true
  try {
    await api.adminUpdateMaster(master.id, { is_active: !isMasterActive(master) })
    toast.success('Доступність для запису оновлено.')
    togglingMaster.value = null
    await refresh()
    await refreshRedirectMasters()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося оновити доступність для запису.'))
  }
  finally {
    togglePending.value = false
  }
}

const applyFilters = async () => {
  if (!canManageMasters.value) return
  Object.assign(filters, draft)
  const shouldRefreshImmediately = page.value === 1
  page.value = 1
  if (shouldRefreshImmediately) await refresh()
}

const clearFilters = () => {
  draft.search = ''
  draft.is_active = ''
}
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-4">
      <div class="contents md:flex md:flex-wrap md:items-start md:justify-between md:gap-4">
        <div class="col-span-2">
          <p class="ui-eyebrow text-sm uppercase tracking-[0.3em]">Адмін</p>
          <h1 class="mt-2 text-3xl font-semibold text-ui-primary">Майстри</h1>
        </div>
        <BaseButton
          v-if="canManageMasters"
          type="button"
          variant="create"
          size="lg"
          class="max-md:h-11 max-md:min-h-0 w-full px-2 text-xs md:w-auto"
          @click="openCreateMaster"
        >
          <PlusIcon class="h-4 w-4" aria-hidden="true" />
          Створити майстра
        </BaseButton>
      </div>

      <BaseFilterPanel
        v-if="canManageMasters"
        class="min-w-0 [&_.base-filter-panel__mobile-trigger]:!h-11 [&_.base-filter-panel__mobile-trigger]:!w-full [&_.base-filter-panel__mobile-trigger]:!px-2 [&_.base-filter-panel__mobile-status]:hidden"
        :loading="pending"
        :active-count="activeFilterCount"
        mobile-title="Фільтри майстрів"
        :disabled="!canManageMasters"
        padding="lg"
        fields-class="md:grid-cols-[minmax(0,1fr)_16rem]"
        @open="Object.assign(draft, filters)"
        @apply="applyFilters"
        @clear="clearFilters"
      >
        <BaseInput v-model="draft.search" placeholder="Пошук майстрів" aria-label="Пошук майстрів" :disabled="!canManageMasters" />
        <BaseSelect v-model="draft.is_active" :options="activeStatusOptions" aria-label="Доступність для запису" menu-class="z-[220]" :disabled="!canManageMasters">
          <template #icon><EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
        </BaseSelect>
      </BaseFilterPanel>
    </div>

    <p v-if="!canReviewMasterRegistrations" class="ui-status-warning rounded-2xl px-4 py-3 text-sm">
      Для керування майстрами потрібен доступ адміністратора.
    </p>

    <MasterRegistrationSection
      v-if="canReviewMasterRegistrations"
      :can-manage-masters="canManageMasters"
      @open-master="openApprovedMaster"
      @approved="canManageMasters && refresh()"
    />

    <BaseCard v-if="canManageMasters" as="section" padding="lg" class="space-y-5">
      <p v-if="error" class="ui-status-danger rounded-2xl px-4 py-3 text-sm">
        {{ apiErrorMessage(error, 'Не вдалося завантажити майстрів.') }}
      </p>
      <p v-if="ratingError" class="ui-status-warning rounded-2xl px-4 py-3 text-sm">Рейтинги майстрів недоступні: потрібен backend aggregate contract.</p>
      <BaseCard variant="subtle" padding="sm" class="text-sm text-ui-secondary">Total: {{ total }}</BaseCard>
      <BaseLoader v-if="pending" label="Завантаження майстрів…" />
      <BaseEmptyState v-else-if="!masters.length" compact title="Майстрів не знайдено" />
      <div v-else class="divide-y divide-ui">
        <article v-for="master in masters" :key="master.id" class="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center">
          <div class="flex items-center justify-end gap-2 md:col-span-2" role="group" :aria-label="`Дії для майстра ${masterName(master)}`">
            <NuxtLink class="base-button base-button--neutral min-h-8 px-3 py-1.5 text-xs" :to="`/masters/${master.id}/services`">Послуги</NuxtLink>
            <BaseButton
              variant="primary"
              class="h-9 w-9 !p-0"
              aria-label="Редагувати майстра"
              title="Редагувати"
              @click="editMaster(master)"
            >
              <PencilIcon class="h-4 w-4" aria-hidden="true" />
              <span class="sr-only">Редагувати</span>
            </BaseButton>
            <BaseButton
              :variant="isMasterActive(master) ? 'danger-icon' : 'success'"
              class="h-9 w-9 !p-0"
              :disabled="!canManageMasters"
              :aria-label="isMasterActive(master) ? 'Закрити запис' : 'Відкрити запис'"
              :title="isMasterActive(master) ? 'Закрити запис' : 'Відкрити запис'"
              @click="openToggleMasterConfirm(master)"
            >
              <template v-if="isMasterActive(master)">
                <NoSymbolIcon class="h-4 w-4" aria-hidden="true" />
                <span class="sr-only">Закрити запис</span>
              </template>
              <template v-else>
                <CheckCircleIcon class="h-4 w-4" aria-hidden="true" />
                <span class="sr-only">Відкрити запис</span>
              </template>
            </BaseButton>
          </div>
          <div class="flex items-start gap-3">
            <img
              v-if="masterImageUrl(master)"
              :src="masterImageUrl(master)"
              :alt="masterName(master)"
              class="h-14 w-14 shrink-0 rounded-2xl object-cover"
              loading="lazy"
            >
            <div v-else class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-ui-subtle text-sm font-semibold text-ui-muted">
              {{ masterInitials(master) }}
            </div>
            <div class="min-w-0 [overflow-wrap:anywhere]">
              <p class="font-medium text-ui-primary">{{ masterName(master) }}</p>
              <p class="text-sm text-ui-muted">{{ masterPositionLabel(master) }}</p>
              <p class="text-sm text-ui-muted">{{ master.phone || master.email || 'Без контактів' }}</p>
              <p v-if="masterRedirectId(master)" class="text-sm text-ui-muted">Онлайн-запис → {{ masterRedirectLabel(master) }}</p>
              <p v-if="ratingsByMaster.get(master.id)" class="mt-2 text-xs text-ui-secondary">
                <span class="font-semibold ui-status-warning rounded-full px-2 py-0.5">{{ formatRating(ratingsByMaster.get(master.id)?.approved_average_rating) }} ★</span>
                ·
                <NuxtLink
                  v-if="ratingsByMaster.get(master.id)?.approved_review_count"
                  :to="masterReviewsRoute(master, 'approved')"
                  class="font-medium underline decoration-current/40 underline-offset-2 transition-colors hover:text-ui-primary"
                >
                  {{ ratingsByMaster.get(master.id)?.approved_review_count }} схвалено
                </NuxtLink>
                <span v-else>0 схвалено</span>
                ·
                <NuxtLink
                  v-if="ratingsByMaster.get(master.id)?.pending_review_count"
                  :to="masterReviewsRoute(master, 'pending')"
                  class="font-medium underline decoration-current/40 underline-offset-2 transition-colors hover:text-ui-primary"
                >
                  {{ ratingsByMaster.get(master.id)?.pending_review_count }} очікують
                </NuxtLink>
                <span v-else>0 очікують</span>
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <BaseBadge :tone="isMasterActive(master) ? 'success' : 'neutral'">
              {{ isMasterActive(master) ? 'Запис відкрито' : 'Запис закрито' }}
            </BaseBadge>
            <BaseBadge v-if="master.login_enabled != null" :tone="master.login_enabled ? 'success' : 'neutral'">
              {{ master.login_enabled ? 'Профіль активний' : 'Профіль неактивний' }}
            </BaseBadge>
            <BaseBadge :tone="isMasterTelegramConnected(master) ? 'info' : 'neutral'">
              {{ isMasterTelegramConnected(master) ? 'TG підключено' : 'немає TG' }}
            </BaseBadge>
          </div>
        </article>
      </div>
    </BaseCard>

    <MasterFormModal
      v-if="canManageMasters"
      :model-value="masterModalOpen"
      :master="editing"
      :masters="allKnownMasters"
      :disabled="!canManageMasters"
      @saved="handleMasterSaved"
      @update:model-value="handleMasterModalUpdate"
    />
    <ConfirmActionModal
      v-if="canManageMasters"
      :model-value="Boolean(togglingMaster)"
      :title="togglingMaster && isMasterActive(togglingMaster) ? 'Закрити запис до майстра?' : 'Відкрити запис до майстра?'"
      :message="togglingMaster && isMasterActive(togglingMaster) ? 'Клієнти не зможуть створювати нові записи до майстра.' : 'Клієнти зможуть записуватися до майстра.'"
      :confirm-label="togglingMaster && isMasterActive(togglingMaster) ? 'Закрити запис' : 'Відкрити запис'"
      :context-items="toggleContextItems"
      :pending="togglePending"
      :destructive="Boolean(togglingMaster && isMasterActive(togglingMaster))"
      @confirm="confirmToggleMaster"
      @update:model-value="handleToggleConfirmUpdate"
    />
  </div>
</template>
