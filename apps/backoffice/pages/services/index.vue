<script setup lang="ts">
import { CheckCircleIcon, EyeIcon, NoSymbolIcon, PencilIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { BaseService } from '~/composables/useBackofficeApi'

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
const {
  formatDuration,
  formatPrice,
  normalizeItems,
  normalizeTotal,
  serviceName,
  serviceNameEn,
  serviceDescriptionUk,
  serviceDescriptionEn,
  apiErrorMessage,
} = useBookingFormatting()

const page = ref(1)
const pageSize = 100
const filters = reactive({ search: '', is_active: '' })
const draft = reactive({ ...filters })
const activeFilterCount = computed(() => [filters.search.trim(), filters.is_active].filter(Boolean).length)
const activeStatusOptions = [
  { value: '', label: 'Будь-який статус' },
  { value: 'true', label: 'Активні' },
  { value: 'false', label: 'Неактивні' },
]
const modal = useModal()
const deletingId = ref<number | string | null>(null)

const { data, pending, error, refresh } = await useAsyncData(
  'admin-base-services',
  () => api.adminGetBaseServices(page.value, pageSize, {
    search: filters.search || undefined,
    is_active: filters.is_active === '' ? null : filters.is_active === 'true',
  }),
  { watch: [page] },
)

const services = computed(() => normalizeItems(data.value))
const total = computed(() => normalizeTotal(data.value))

const editService = async (service?: BaseService) => {
  const message = await modal.open('service.form', { service })
  if (!message) return
  toast.success(message)
  await refresh()
}

const ask = useConfirm()

const openToggleServiceConfirm = async (service: BaseService) => {
  const contextItems = [
    { label: 'Послуга', value: serviceName(service) },
    { label: 'Поточний статус', value: service.is_active ? 'активна' : 'неактивна' },
    { label: 'Новий статус', value: service.is_active ? 'неактивна' : 'активна' },
  ]
  const confirmed = await ask({
    title: service.is_active ? 'Деактивувати базову послугу?' : 'Активувати базову послугу?',
    message: service.is_active ? 'Ця базова послуга стане неактивною для нових налаштувань. Наявні персональні послуги майстрів не будуть перезаписані. Ви точно хочете виконати цю дію?' : 'Ця базова послуга знову стане доступною для використання. Ви точно хочете виконати цю дію?',
    confirmLabel: service.is_active ? 'Так, деактивувати' : 'Так, активувати',
    contextItems,
    destructive: Boolean(service.is_active),
    onConfirm: async () => {
      try {
        await api.adminUpdateBaseService(service.id, { is_active: !service.is_active })
        toast.success('Статус базової послуги оновлено.')
      }
      catch (cause) {
        toast.error(apiErrorMessage(cause, 'Не вдалося оновити статус базової послуги.'))
        return false
      }
    },
  })
  if (confirmed) await refresh()
}

const deleteService = async (service: BaseService) => {
  const confirmed = await ask({
    title: `Деактивувати послугу «${serviceName(service)}»?`,
    message: 'Персональні налаштування послуги у майстрів збережуться.',
    confirmLabel: 'Деактивувати',
    destructive: true,
    onConfirm: async () => {
      deletingId.value = service.id
      try {
        await api.adminDeleteBaseService(service.id)
        toast.success('Базову послугу деактивовано.')
      }
      catch (cause) {
        toast.error(apiErrorMessage(cause, 'Не вдалося видалити базову послугу.'))
        return false
      }
      finally {
        deletingId.value = null
      }
    },
  })
  if (confirmed) await refresh()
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
</script>

<template>
  <div class="space-y-4 xl:space-y-5">
    <div class="grid grid-cols-2 items-center gap-2 md:grid-cols-1 md:gap-4">
      <div class="contents md:flex md:flex-wrap md:items-start md:justify-between md:gap-3">
        <div class="col-span-2">
          <p class="ui-eyebrow text-xs uppercase tracking-[0.22em] xl:text-sm xl:tracking-[0.3em]">Послуги</p>
          <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:mt-2 xl:text-3xl">Базові послуги</h1>
        </div>
        <BaseButton type="button" variant="create" size="sm" class="w-full max-md:h-11 max-md:gap-1 max-md:px-2 max-md:text-center md:w-auto" @click="editService()">
          <PlusIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Створити базову послугу</span>
        </BaseButton>
      </div>

      <BaseFilterPanel
        class="min-w-0 [&_.base-filter-panel__mobile-trigger]:!h-11 [&_.base-filter-panel__mobile-trigger]:!w-full [&_.base-filter-panel__mobile-trigger]:!px-2 [&_.base-filter-panel__mobile-status]:hidden"
        :loading="pending"
        :active-count="activeFilterCount"
        mobile-title="Фільтри послуг"
        padding="sm"
        fields-class="md:grid-cols-[minmax(0,1fr)_16rem]"
        @open="Object.assign(draft, filters)"
        @apply="applyFilters"
        @clear="clearFilters"
      >
        <BaseInput v-model="draft.search" placeholder="Пошук базових послуг" aria-label="Пошук базових послуг" />
        <BaseSelect v-model="draft.is_active" :options="activeStatusOptions" aria-label="Статус базової послуги" menu-class="z-[220]">
          <template #icon><EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
        </BaseSelect>
      </BaseFilterPanel>
    </div>

    <section class="min-w-0 space-y-3">
      <p v-if="error" class="ui-status-danger rounded-xl px-3 py-2 text-xs xl:rounded-2xl xl:px-4 xl:py-3 xl:text-sm">
        {{ apiErrorMessage(error, 'Не вдалося завантажити базові послуги з /backoffice/admin/services.') }}
      </p>
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-base font-semibold text-ui-primary md:text-lg">Список послуг</h2>
        <p class="text-sm text-ui-muted">Усього: {{ total }}</p>
      </div>
      <BaseTable
        caption="Базові послуги"
        min-width="58rem"
        sticky-actions
        :loading="pending"
        loading-label="Завантаження базових послуг…"
        :empty="!services.length"
        empty-title="Базових послуг не знайдено"
      >
        <template #head>
          <tr>
            <th scope="col">Послуга (UK)</th>
            <th scope="col">Послуга (EN)</th>
            <th scope="col">Тривалість</th>
            <th scope="col">Ціна</th>
            <th scope="col">Статус</th>
            <th scope="col" class="w-px">Дії</th>
          </tr>
        </template>
        <tr v-for="service in services" :key="service.id">
          <td class="min-w-48 [overflow-wrap:anywhere]">
            <p class="font-medium text-ui-primary">{{ serviceName(service) }}</p>
            <p class="mt-1 text-xs text-ui-muted">{{ serviceDescriptionUk(service) || 'Без опису' }}</p>
          </td>
          <td class="min-w-48 [overflow-wrap:anywhere]">
            <p class="font-medium text-ui-primary">{{ serviceNameEn(service) || 'Без англійської назви' }}</p>
            <p class="mt-1 text-xs text-ui-muted">{{ serviceDescriptionEn(service) || 'Без опису англійською' }}</p>
          </td>
          <td class="whitespace-nowrap text-ui-secondary">{{ formatDuration(service.duration_minutes) }}</td>
          <td class="whitespace-nowrap text-ui-secondary">{{ formatPrice(service.price) }}</td>
          <td>
            <BaseBadge :tone="service.is_active ? 'success' : 'neutral'">
              {{ service.is_active ? 'Активна' : 'Неактивна' }}
            </BaseBadge>
          </td>
          <td>
            <div class="flex items-center gap-1.5" role="group" :aria-label="`Дії для послуги ${serviceName(service)}`">
              <BaseButton
                variant="icon"
                class="h-7 w-7"
                aria-label="Редагувати базову послугу"
                title="Редагувати"
                @click="editService(service)"
              >
                <PencilIcon class="h-3.5 w-3.5" aria-hidden="true" />
                <span class="sr-only">Редагувати</span>
              </BaseButton>
              <BaseButton
                variant="icon"
                class="h-7 w-7"
                :aria-label="service.is_active ? 'Деактивувати базову послугу' : 'Активувати базову послугу'"
                :title="service.is_active ? 'Деактивувати' : 'Активувати'"
                @click="openToggleServiceConfirm(service)"
              >
                <template v-if="service.is_active">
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
                :disabled="deletingId === service.id || !service.is_active"
                :aria-label="deletingId === service.id ? 'Деактивація базової послуги' : 'Видалити базову послугу'"
                :title="deletingId === service.id ? 'Деактивація...' : 'Видалити'"
                @click="deleteService(service)"
              >
                <TrashIcon class="h-3.5 w-3.5" aria-hidden="true" />
                <span class="sr-only">{{ deletingId === service.id ? 'Деактивація...' : 'Видалити' }}</span>
              </BaseButton>
            </div>
          </td>
        </tr>
      </BaseTable>
    </section>
  </div>
</template>
