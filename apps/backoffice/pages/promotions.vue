<script setup lang="ts">
import {
  CalendarDaysIcon,
  CheckCircleIcon,
  EyeIcon,
  FunnelIcon,
  LanguageIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
  ReceiptPercentIcon,
  TicketIcon,
  UserGroupIcon,
} from '@heroicons/vue/24/outline'
import type { Promotion } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') {
      return navigateTo('/')
    }
  },
})

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage, formatDateTime, normalizeItems, normalizeTotal } = useBookingFormatting()

const page = ref(1)
const pageSize = 100
const filters = reactive({ search: '', is_active: '' })
const draft = reactive({ ...filters })
const activeFilterCount = computed(() => [filters.search.trim(), filters.is_active].filter(Boolean).length)
const editing = ref<Promotion | null>(null)
const promotionModalOpen = ref(false)
const togglingPromotion = ref<Promotion | null>(null)
const togglePending = ref(false)
const deletingPromotion = ref<Promotion | null>(null)
const deletePending = ref(false)

const { data, pending, error, refresh } = await useAsyncData(
  'admin-promotions',
  () => api.adminGetPromotions(page.value, pageSize, {
    search: filters.search || undefined,
    is_active: filters.is_active === '' ? null : filters.is_active === 'true',
  }),
  { watch: [page] },
)

const promotions = computed(() => normalizeItems(data.value))
const total = computed(() => normalizeTotal(data.value))
const activeCount = computed(() => promotions.value.filter(promotion => promotion.is_active).length)
const inactiveCount = computed(() => promotions.value.length - activeCount.value)
const activeStatusOptions = [
  { value: '', label: 'Будь-який статус' },
  { value: 'true', label: 'Активні' },
  { value: 'false', label: 'Неактивні' },
]

const promotionName = (promotion: Promotion) =>
  promotion.name_uk || promotion.name_en || promotion.code

const eligibilityLabel = (promotion: Promotion) => {
  if (promotion.eligibility_type === 'first_visit') {
    return 'Перший візит до барбершопу'
  }
  if (promotion.eligibility_type === 'inactive_customers') {
    return `Неактивні ${promotion.inactive_days || 90}+ днів`
  }
  if (promotion.eligibility_type === 'military_customers') {
    return 'Військові клієнти'
  }
  return 'Усі клієнти'
}

const applicationModeLabel = (promotion: Promotion) =>
  promotion.application_mode === 'automatic' ? 'Автоматично' : 'За кодом'

const promotionScopeLabel = (promotion: Promotion) => {
  const masters = promotion.applies_to_all_masters
    ? 'усі майстри'
    : `${promotion.master_ids?.length || 0} майстр.`
  const services = promotion.applies_to_all_services
    ? 'усі послуги'
    : `${promotion.base_service_ids?.length || 0} посл.`
  return `${masters} · ${services}`
}

const promotionPeriod = (promotion: Promotion) => {
  if (!promotion.starts_at && !promotion.ends_at) return 'Без обмеження'
  if (promotion.starts_at && promotion.ends_at) return `${formatDateTime(promotion.starts_at)} - ${formatDateTime(promotion.ends_at)}`
  if (promotion.starts_at) return `З ${formatDateTime(promotion.starts_at)}`
  return `До ${formatDateTime(promotion.ends_at)}`
}

const openCreatePromotion = () => {
  editing.value = null
  promotionModalOpen.value = true
}

const editPromotion = (promotion: Promotion) => {
  editing.value = promotion
  promotionModalOpen.value = true
}

const handlePromotionSaved = async (message: string) => {
  toast.success(message)
  editing.value = null
  await refresh()
}

const handlePromotionModalUpdate = (value: boolean) => {
  promotionModalOpen.value = value
  if (!value) editing.value = null
}

const applyFilters = async () => {
  Object.assign(filters, draft)
  const shouldRefreshImmediately = page.value === 1
  page.value = 1
  if (shouldRefreshImmediately) await refresh()
}

const clearFilters = () => {
  draft.search = ''
  draft.is_active = ''
}

const toggleContextItems = computed(() => {
  if (!togglingPromotion.value) return []
  return [
    { label: 'Акція', value: promotionName(togglingPromotion.value) },
    { label: 'Код', value: togglingPromotion.value.code },
    { label: 'Новий статус', value: togglingPromotion.value.is_active ? 'неактивна' : 'активна' },
  ]
})

const openTogglePromotionConfirm = (promotion: Promotion) => {
  togglingPromotion.value = promotion
}

const handleToggleConfirmUpdate = (value: boolean) => {
  if (!value && !togglePending.value) togglingPromotion.value = null
}

const confirmTogglePromotion = async () => {
  const promotion = togglingPromotion.value
  if (!promotion) return

  togglePending.value = true
  try {
    await api.adminUpdatePromotion(promotion.id, { is_active: !promotion.is_active })
    toast.success('Статус акції оновлено.')
    togglingPromotion.value = null
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося оновити статус акції.'))
  }
  finally {
    togglePending.value = false
  }
}

const deleteContextItems = computed(() => {
  if (!deletingPromotion.value) return []
  return [
    { label: 'Акція', value: promotionName(deletingPromotion.value) },
    { label: 'Код', value: deletingPromotion.value.code },
    { label: 'Знижка', value: `${deletingPromotion.value.discount_percent}%` },
  ]
})

const openDeletePromotionConfirm = (promotion: Promotion) => {
  deletingPromotion.value = promotion
}

const handleDeleteConfirmUpdate = (value: boolean) => {
  if (!value && !deletePending.value) deletingPromotion.value = null
}

const confirmDeletePromotion = async () => {
  const promotion = deletingPromotion.value
  if (!promotion) return

  deletePending.value = true
  try {
    await api.adminDeletePromotion(promotion.id)
    toast.success('Акцію деактивовано.')
    if (editing.value?.id === promotion.id) editing.value = null
    deletingPromotion.value = null
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося деактивувати акцію.'))
  }
  finally {
    deletePending.value = false
  }
}
</script>

<template>
  <div class="space-y-4 xl:space-y-5">
    <div class="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-4">
      <div class="contents md:order-1 md:flex md:flex-wrap md:items-start md:justify-between md:gap-3">
        <div class="col-span-2">
          <p class="text-xs uppercase tracking-[0.22em] text-cyan-700 xl:text-sm xl:tracking-[0.3em]">Барбершоп</p>
          <h1 class="mt-1 text-2xl font-semibold text-slate-900 xl:mt-2 xl:text-3xl">Акції</h1>
        </div>
        <BaseButton type="button" variant="create" size="sm" class="w-full max-md:h-11 max-md:px-2 md:w-auto" @click="openCreatePromotion">
          <PlusIcon class="h-4 w-4" aria-hidden="true" />
          Створити акцію
        </BaseButton>
      </div>

      <section class="order-2 col-span-2 grid grid-cols-3 gap-2 md:order-2 md:col-span-1 md:gap-3">
        <article class="rounded-[0.625rem] border border-slate-200 bg-white p-2.5 shadow-sm sm:p-4 xl:rounded-[0.75rem]">
          <p class="text-[0.625rem] uppercase tracking-wide sm:text-xs sm:tracking-[0.18em] text-slate-500">Усього</p>
          <p class="mt-1 text-lg sm:mt-2 sm:text-2xl font-semibold text-slate-900">{{ total }}</p>
        </article>
        <article class="rounded-[0.625rem] border border-slate-200 bg-white p-2.5 shadow-sm sm:p-4 xl:rounded-[0.75rem]">
          <p class="text-[0.625rem] uppercase tracking-wide sm:text-xs sm:tracking-[0.18em] text-slate-500">Активні</p>
          <p class="mt-1 text-lg sm:mt-2 sm:text-2xl font-semibold text-emerald-700">{{ activeCount }}</p>
        </article>
        <article class="rounded-[0.625rem] border border-slate-200 bg-white p-2.5 shadow-sm sm:p-4 xl:rounded-[0.75rem]">
          <p class="text-[0.625rem] uppercase tracking-wide sm:text-xs sm:tracking-[0.18em] text-slate-500">Неактивні</p>
          <p class="mt-1 text-lg sm:mt-2 sm:text-2xl font-semibold text-slate-700">{{ inactiveCount }}</p>
        </article>
      </section>

      <BaseFilterPanel
        class="min-w-0 md:order-3 [&_.base-filter-panel__mobile-trigger]:!h-11 [&_.base-filter-panel__mobile-trigger]:!w-full [&_.base-filter-panel__mobile-trigger]:!px-2 [&_.base-filter-panel__mobile-status]:hidden"
        :loading="pending"
        :active-count="activeFilterCount"
        mobile-title="Фільтри акцій"
        padding="sm"
        fields-class="md:grid-cols-[minmax(0,1fr)_16rem]"
        @open="Object.assign(draft, filters)"
        @apply="applyFilters"
        @clear="clearFilters"
      >
        <BaseInput v-model="draft.search" placeholder="Пошук за кодом або назвою" aria-label="Пошук акцій за кодом або назвою" />
        <BaseSelect v-model="draft.is_active" :options="activeStatusOptions" aria-label="Статус акції" menu-class="z-[220]">
          <template #icon><EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
        </BaseSelect>
      </BaseFilterPanel>
    </div>

    <section class="min-w-0 space-y-3 xl:space-y-4">
      <p v-if="error" class="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600 xl:rounded-2xl xl:px-4 xl:py-3 xl:text-sm">
        {{ apiErrorMessage(error, 'Не вдалося завантажити акції з /backoffice/promotions.') }}
      </p>

      <BaseTable
        sticky-actions
        dense
        caption="Акції"
        table-class="service-table"
        min-width="72rem"
        :loading="pending"
        loading-label="Завантаження акцій…"
        :empty="!promotions.length"
        empty-title="Акцій не знайдено"
      >
        <template #head>
            <tr>
              <th>Акція</th>
              <th>Знижка</th>
              <th>Застосування</th>
              <th>Аудиторія</th>
              <th>Область</th>
              <th>Період</th>
              <th>Статус</th>
              <th scope="col" class="w-px !px-[4px]"><span class="sr-only">Дії</span></th>
            </tr>
        </template>
            <tr v-for="promotion in promotions" :key="promotion.id">
              <td class="service-name-cell">
                <div class="min-w-0 text-left">
                  <p class="flex min-w-0 items-start gap-1.5 font-medium leading-snug text-ui-primary">
                    <TicketIcon class="mt-0.5 h-3.5 w-3.5 shrink-0 text-ui-accent" aria-hidden="true" />
                    <span class="min-w-0 break-words">{{ promotionName(promotion) }}</span>
                  </p>
                  <p class="mt-1 flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-ui-muted">
                    <span class="min-w-0 break-all">{{ promotion.code }}</span>
                  </p>
                  <p class="mt-1.5 break-words text-xs leading-5 text-ui-muted">{{ promotion.description_uk || 'Без опису' }}</p>
                  <p class="mt-1.5 flex min-w-0 items-start gap-1.5 text-xs font-medium leading-5 text-ui-secondary">
                    <LanguageIcon class="mt-0.5 h-3.5 w-3.5 shrink-0 text-ui-muted" aria-hidden="true" />
                    <span class="min-w-0 break-words">{{ promotion.name_en }}</span>
                  </p>
                </div>
              </td>
              <td>
                <BaseBadge tone="info" class="gap-1.5">
                  <ReceiptPercentIcon class="h-3.5 w-3.5" aria-hidden="true" />
                  {{ promotion.discount_percent }}%
                </BaseBadge>
              </td>
              <td class="text-ui-secondary">
                <BaseBadge :tone="promotion.application_mode === 'automatic' ? 'success' : 'neutral'">
                  {{ applicationModeLabel(promotion) }}
                </BaseBadge>
              </td>
              <td class="text-ui-secondary">
                <span class="inline-flex items-center gap-1.5 text-sm">
                  <UserGroupIcon class="h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
                  {{ eligibilityLabel(promotion) }}
                </span>
              </td>
              <td class="text-ui-secondary">
                <span class="inline-flex max-w-xs items-start gap-1.5 text-sm leading-5">
                  <FunnelIcon class="mt-0.5 h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
                  <span class="break-words">{{ promotionScopeLabel(promotion) }}</span>
                </span>
              </td>
              <td class="text-ui-secondary">
                <span class="inline-flex max-w-xs items-start gap-1.5 text-sm leading-5">
                  <CalendarDaysIcon class="mt-0.5 h-4 w-4 shrink-0 text-ui-muted" aria-hidden="true" />
                  <span class="break-words">{{ promotionPeriod(promotion) }}</span>
                </span>
              </td>
              <td>
                <div class="flex flex-wrap gap-1.5">
                  <BaseBadge :tone="promotion.is_active ? 'success' : 'neutral'">
                    {{ promotion.is_active ? 'активна' : 'неактивна' }}
                  </BaseBadge>
                  <BaseBadge :tone="promotion.is_public ? 'info' : 'neutral'">
                    {{ promotion.is_public ? 'публічна' : 'приватна' }}
                  </BaseBadge>
                </div>
              </td>
              <td class="service-actions w-px !px-[4px]">
                <div class="flex w-max flex-col items-center gap-1.5 md:flex-row">
                  <BaseButton
                    variant="icon"
                    class="h-7 w-7"
                    aria-label="Редагувати акцію"
                    title="Редагувати"
                    @click="editPromotion(promotion)"
                  >
                    <PencilIcon class="h-3.5 w-3.5" aria-hidden="true" />
                    <span class="sr-only">Редагувати</span>
                  </BaseButton>
                  <BaseButton
                    variant="icon"
                    class="h-7 w-7"
                    :aria-label="promotion.is_active ? 'Деактивувати акцію' : 'Активувати акцію'"
                    :title="promotion.is_active ? 'Деактивувати' : 'Активувати'"
                    @click="openTogglePromotionConfirm(promotion)"
                  >
                    <template v-if="promotion.is_active">
                      <NoSymbolIcon class="h-3.5 w-3.5" aria-hidden="true" />
                      <span class="sr-only">Деактивувати</span>
                    </template>
                    <template v-else>
                      <CheckCircleIcon class="h-3.5 w-3.5" aria-hidden="true" />
                      <span class="sr-only">Активувати</span>
                    </template>
                  </BaseButton>
                  <BaseButton
                    variant="danger-icon"
                    class="h-7 w-7 p-0"
                    :disabled="!promotion.is_active"
                    aria-label="Видалити акцію"
                    title="Видалити"
                    @click="openDeletePromotionConfirm(promotion)"
                  >
                    <TrashIcon class="h-3.5 w-3.5" aria-hidden="true" />
                    <span class="sr-only">Видалити</span>
                  </BaseButton>
                </div>
              </td>
            </tr>
      </BaseTable>
    </section>

    <PromotionFormModal
      :model-value="promotionModalOpen"
      :promotion="editing"
      @saved="handlePromotionSaved"
      @update:model-value="handlePromotionModalUpdate"
    />
    <ConfirmActionModal
      :model-value="Boolean(togglingPromotion)"
      :title="togglingPromotion?.is_active ? 'Деактивувати акцію?' : 'Активувати акцію?'"
      :message="togglingPromotion?.is_active ? 'Акція перестане застосовуватися до нових бронювань. Ви точно хочете виконати цю дію?' : 'Акція знову стане доступною для нових бронювань. Ви точно хочете виконати цю дію?'"
      :confirm-label="togglingPromotion?.is_active ? 'Так, деактивувати' : 'Так, активувати'"
      :context-items="toggleContextItems"
      :pending="togglePending"
      :destructive="Boolean(togglingPromotion?.is_active)"
      @confirm="confirmTogglePromotion"
      @update:model-value="handleToggleConfirmUpdate"
    />
    <ConfirmActionModal
      :model-value="Boolean(deletingPromotion)"
      title="Видалити акцію?"
      message="Backend виконує soft delete: акція стане неактивною і не застосовуватиметься до нових бронювань."
      confirm-label="Так, видалити"
      :context-items="deleteContextItems"
      :pending="deletePending"
      destructive
      @confirm="confirmDeletePromotion"
      @update:model-value="handleDeleteConfirmUpdate"
    />
  </div>
</template>
