<script setup lang="ts">
import { CheckCircleIcon, EyeIcon, NoSymbolIcon, PencilIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { Master } from '~/composables/useBackofficeApi'
import type { MasterRatingStatistics } from '~/types/reviews'
import { formatRating } from '~/utils/reviews'

const route = useRoute()
const registrationId = computed(() => {
  const value = route.query.registration
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
})
const api = useBackofficeApi()
const auth = useAuthStore()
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
const modal = useModal()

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
const masterPositionLabel = (master: Master) =>
  master.position_uk || ({
    ambassador: 'Амбасадор',
    senior_master: 'Старший Майстер',
    master: 'Майстер',
  } as Record<string, string>)[master.position || ''] || 'Позицію не вказано'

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

const editMaster = async (master?: Master) => {
  if (!canManageMasters.value) return
  const message = await modal.open('master.form', { master, masters: allKnownMasters.value })
  if (!message) return
  toast.success(message)
  await refresh()
  await refreshRedirectMasters()
  await refreshRatings()
}

const ask = useConfirm()

const openToggleMasterConfirm = async (master: Master) => {
  if (!canManageMasters.value) return
  const contextItems = [
    { label: 'Майстер', value: masterName(master) },
    { label: 'Запис зараз', value: isMasterActive(master) ? 'доступний' : 'недоступний' },
    { label: 'Запис після зміни', value: isMasterActive(master) ? 'недоступний' : 'доступний' },
  ]
  const confirmed = await ask({
    title: isMasterActive(master) ? 'Закрити запис до майстра?' : 'Відкрити запис до майстра?',
    message: isMasterActive(master) ? 'Клієнти не зможуть створювати нові записи до майстра.' : 'Клієнти зможуть записуватися до майстра.',
    confirmLabel: isMasterActive(master) ? 'Закрити запис' : 'Відкрити запис',
    contextItems,
    destructive: Boolean(isMasterActive(master)),
    onConfirm: async () => {
      if (!canManageMasters.value) return false
      try {
        await api.adminUpdateMaster(master.id, { is_active: !isMasterActive(master) })
        toast.success('Доступність для запису оновлено.')
      }
      catch (cause) {
        toast.error(apiErrorMessage(cause, 'Не вдалося оновити доступність для запису.'))
        return false
      }
    },
  })
  if (confirmed) {
    await refresh()
    await refreshRedirectMasters()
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
          @click="editMaster()"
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
      :registration-id="registrationId"
      @open-master="openApprovedMaster"
      @approved="canManageMasters && refresh()"
    />

    <section v-if="canManageMasters" class="min-w-0 space-y-3">
      <p v-if="error" class="ui-status-danger rounded-2xl px-4 py-3 text-sm">
        {{ apiErrorMessage(error, 'Не вдалося завантажити майстрів.') }}
      </p>
      <p v-if="ratingError" class="ui-status-warning rounded-2xl px-4 py-3 text-sm">Рейтинги майстрів недоступні: потрібен backend aggregate contract.</p>
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-base font-semibold text-ui-primary md:text-lg">Список майстрів</h2>
        <p class="text-sm text-ui-muted">Усього: {{ total }}</p>
      </div>
      <BaseTable
        caption="Список майстрів"
        min-width="58rem"
        sticky-actions
        :loading="pending"
        loading-label="Завантаження майстрів…"
        :empty="!masters.length"
        empty-title="Майстрів не знайдено"
      >
        <template #head>
          <tr>
            <th scope="col">Майстер</th>
            <th scope="col">Контакти</th>
            <th scope="col">Рейтинг і відгуки</th>
            <th scope="col">Онлайн-запис</th>
            <th scope="col">Профіль і Telegram</th>
            <th scope="col" class="w-px">Дії</th>
          </tr>
        </template>
        <tr v-for="master in masters" :key="master.id">
          <td>
            <div class="flex items-center gap-3">
              <MasterProfileAvatar :master-id="master.id" :master="master" :name="masterName(master)" />
              <div class="min-w-0 [overflow-wrap:anywhere]">
                <p class="font-medium text-ui-primary">{{ masterName(master) }}</p>
                <p class="text-sm text-ui-muted">{{ masterPositionLabel(master) }}</p>
                <NuxtLink class="text-xs font-medium underline underline-offset-2" :to="`/masters/${master.id}/services`">Послуги</NuxtLink>
              </div>
            </div>
          </td>
          <td class="break-words">{{ master.phone || master.email || 'Без контактів' }}</td>
          <td>
            <div v-if="ratingsByMaster.get(master.id)" class="flex flex-col items-start gap-1 whitespace-nowrap text-xs text-ui-secondary">
              <span class="font-semibold ui-status-warning rounded-full px-2 py-0.5">{{ formatRating(ratingsByMaster.get(master.id)?.approved_average_rating) }} ★</span>
              <NuxtLink
                v-if="ratingsByMaster.get(master.id)?.approved_review_count"
                :to="masterReviewsRoute(master, 'approved')"
                class="font-medium underline decoration-current/40 underline-offset-2 transition-colors hover:text-ui-primary"
              >
                {{ ratingsByMaster.get(master.id)?.approved_review_count }} схвалено
              </NuxtLink>
              <span v-else>0 схвалено</span>
              <NuxtLink
                v-if="ratingsByMaster.get(master.id)?.pending_review_count"
                :to="masterReviewsRoute(master, 'pending')"
                class="font-medium underline decoration-current/40 underline-offset-2 transition-colors hover:text-ui-primary"
              >
                {{ ratingsByMaster.get(master.id)?.pending_review_count }} очікують
              </NuxtLink>
              <span v-else>0 очікують</span>
            </div>
            <span v-else class="text-ui-muted">—</span>
          </td>
          <td>
            <BaseBadge :tone="isMasterActive(master) ? 'success' : 'neutral'">
              {{ isMasterActive(master) ? 'Запис відкрито' : 'Запис закрито' }}
            </BaseBadge>
            <p v-if="masterRedirectId(master)" class="mt-1 text-xs text-ui-muted">Онлайн-запис → {{ masterRedirectLabel(master) }}</p>
          </td>
          <td>
            <div class="flex flex-col items-start gap-1">
              <BaseBadge v-if="master.login_enabled != null" :tone="master.login_enabled ? 'success' : 'neutral'">
                {{ master.login_enabled ? 'Профіль активний' : 'Профіль неактивний' }}
              </BaseBadge>
              <BaseBadge :tone="isMasterTelegramConnected(master) ? 'info' : 'neutral'">
                {{ isMasterTelegramConnected(master) ? 'TG підключено' : 'немає TG' }}
              </BaseBadge>
            </div>
          </td>
          <td>
            <div class="flex items-center justify-end gap-2" role="group" :aria-label="`Дії для майстра ${masterName(master)}`">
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
          </td>
        </tr>
      </BaseTable>
    </section>
  </div>
</template>
