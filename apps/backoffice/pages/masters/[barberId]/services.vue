<script setup lang="ts">
import { CheckCircleIcon, NoSymbolIcon, PencilIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { MasterService, BaseService, Master } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') {
      return navigateTo('/')
    }
  },
})

const route = useRoute()
const api = useBackofficeApi()
const toast = useBaseToastNotification()
const {
  masterName,
  formatDuration,
  formatPrice,
  normalizeItems,
  serviceName,
  serviceNameEn,
  serviceDescriptionUk,
  serviceDescriptionEn,
  apiErrorMessage,
} = useBookingFormatting()

const barberId = computed(() => String(route.params.barberId))
const { data: masters } = await useAsyncData('admin-barber-service-master-options', () => api.adminGetMasters(1, 200))
const masterOptions = computed<Master[]>(() => normalizeItems(masters.value))
const selectedMaster = computed(() => masterOptions.value.find(master => String(master.id) === barberId.value) || null)

const modal = useModal()
const deletingId = ref<number | string | null>(null)
const syncPending = ref(false)

const [{ data, pending, error, refresh }, { data: baseServiceData }] = await Promise.all([
  useAsyncData(
    'admin-barber-services',
    () => api.getMasterServices(barberId.value),
    { watch: [barberId] },
  ),
  useAsyncData('admin-barber-service-base-options', () => api.adminGetBaseServices(1, 200, { is_active: true })),
])

const services = computed(() => normalizeItems(data.value))
const baseServiceOptions = computed<BaseService[]>(() => normalizeItems(baseServiceData.value).filter(service => service.is_active))

const editService = async (service?: MasterService) => {
  const message = await modal.open('service.master', { service, barberId: barberId.value, baseServiceOptions: baseServiceOptions.value })
  if (!message) return
  toast.success(message)
  await refresh()
}

const ask = useConfirm()

const openToggleServiceConfirm = async (service: MasterService) => {
  const contextItems = [
    { label: 'Майстер', value: selectedMaster.value ? masterName(selectedMaster.value) : `#${barberId.value}` },
    { label: 'Послуга', value: serviceName(service) },
    { label: 'Поточний статус', value: service.is_active ? 'активна' : 'неактивна' },
    { label: 'Новий статус', value: service.is_active ? 'неактивна' : 'активна' },
  ]
  const confirmed = await ask({
    title: service.is_active ? 'Деактивувати послугу майстра?' : 'Активувати послугу майстра?',
    message: service.is_active ? 'Ця послуга стане неактивною саме для вибраного майстра. Історія записів збережеться. Ви точно хочете виконати цю дію?' : 'Ця послуга знову стане активною для вибраного майстра. Ви точно хочете виконати цю дію?',
    confirmLabel: service.is_active ? 'Так, деактивувати' : 'Так, активувати',
    contextItems,
    destructive: Boolean(service.is_active),
    onConfirm: async () => {
      try {
        await api.updateMasterService(barberId.value, service.id, { is_active: !service.is_active })
        toast.success('Статус послуги майстра оновлено.')
      }
      catch (cause) {
        toast.error(apiErrorMessage(cause, 'Не вдалося оновити статус послуги майстра.'))
        return false
      }
    },
  })
  if (confirmed) await refresh()
}

const deleteService = async (service: MasterService) => {
  const confirmed = await ask({
    title: `Деактивувати послугу «${serviceName(service)}»?`,
    message: 'Послуга зникне зі списку активних, але залишиться в історії.',
    confirmLabel: 'Деактивувати',
    destructive: true,
    onConfirm: async () => {
      deletingId.value = service.id
      try {
        await api.deleteMasterService(barberId.value, service.id)
        toast.success('Послугу майстра вимкнено.')
      }
      catch (cause) {
        toast.error(apiErrorMessage(cause, 'Не вдалося видалити послугу майстра.'))
        return false
      }
      finally {
        deletingId.value = null
      }
    },
  })
  if (confirmed) await refresh()
}

const syncDefaults = async () => {
  syncPending.value = true
  try {
    const result = await api.syncDefaultMasterServices(barberId.value)
    toast.success(`Synced ${result.created_count} missing default service${result.created_count === 1 ? '' : 's'}. Existing custom names and prices were not overwritten.`)
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося синхронізувати типові послуги.'))
  }
  finally {
    syncPending.value = false
  }
}

</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <NuxtLink to="/masters" class="text-sm font-medium text-ui-accent">Назад до майстрів</NuxtLink>
        <p class="mt-4 text-sm uppercase tracking-[0.3em] text-ui-accent">Адмін</p>
        <h1 class="mt-2 text-3xl font-semibold text-ui-primary">
          {{ selectedMaster ? `${masterName(selectedMaster)} Services` : `Майстер #${barberId} Services` }}
        </h1>
      </div>
      <div class="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <BaseButton type="button" class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-5 py-3 text-sm font-medium text-white" @click="editService()">
          <PlusIcon class="h-4 w-4" aria-hidden="true" />
          Створити послугу майстра
        </BaseButton>
        <BaseButton variant="ghost" :disabled="syncPending" class="rounded-full border border-ui px-5 py-3 text-sm font-medium text-ui-secondary disabled:opacity-60" @click="syncDefaults">
          {{ syncPending ? 'Синхронізація...' : 'Синхронізувати відсутні типові послуги' }}
        </BaseButton>
      </div>
    </div>
    <p class="rounded-2xl bg-ui-accent-surface px-4 py-3 text-sm text-ui-accent">
      Синхронізація додає лише відсутні активні базові послуги для цього майстра. Вона не перезаписує власні назви, ціни, тривалість або описи наявних послуг майстра.
    </p>

    <section class="space-y-5 rounded-[0.875rem] border border-ui bg-ui-surface p-6 shadow-sm">
        <p v-if="error" class="rounded-2xl bg-ui-danger-surface px-4 py-3 text-sm text-ui-danger">
          {{ apiErrorMessage(error, 'Не вдалося завантажити послуги майстра.') }}
        </p>
        <BaseTable
          sticky-actions
          dense
          caption="Послуги майстра"
          min-width="64rem"
          :loading="pending"
          loading-label="Завантаження послуг майстра…"
          :empty="!services.length"
          empty-title="Послуг майстра не знайдено"
        >
          <template #head>
              <tr>
                <th>Назва</th>
                <th>Тривалість</th>
                <th>Ціна</th>
                <th>Джерело</th>
                <th>Базова послуга</th>
                <th>Статус</th>
                <th>Дії</th>
              </tr>
          </template>
              <tr v-for="service in services" :key="service.id">
                <td>
                  <p class="font-medium text-ui-primary">{{ serviceName(service) }}</p>
                  <p class="mt-1 text-xs text-ui-muted">{{ serviceDescriptionUk(service) || 'Без опису' }}</p>
                  <p class="mt-2 text-xs font-medium text-ui-secondary">{{ serviceNameEn(service) || 'Без англійської назви' }}</p>
                  <p class="mt-1 text-xs text-ui-muted">{{ serviceDescriptionEn(service) || 'Без опису англійською' }}</p>
                </td>
                <td class="text-ui-secondary">{{ formatDuration(service.duration_minutes) }}</td>
                <td class="text-ui-secondary">{{ formatPrice(service.price) }}</td>
                <td>
                  <BaseBadge :tone="service.source_type === 'base' ? 'info' : 'neutral'">
                    {{ service.source_type }}
                  </BaseBadge>
                </td>
                <td class="text-ui-muted">
                  {{ service.base_service ? `${serviceName(service.base_service)} #${service.base_service.id}` : '-' }}
                </td>
                <td>
                  <BaseBadge :tone="service.is_active ? 'success' : 'neutral'">
                    {{ service.is_active ? 'активний' : 'неактивний' }}
                  </BaseBadge>
                </td>
                <td>
                  <div class="flex flex-wrap gap-2">
                    <BaseButton
                      variant="icon"
                      class="h-8 w-8"
                      aria-label="Редагувати послугу майстра"
                      title="Редагувати"
                      @click="editService(service)"
                    >
                      <PencilIcon class="h-4 w-4" aria-hidden="true" />
                      <span class="sr-only">Редагувати</span>
                    </BaseButton>
                    <BaseButton
                      variant="icon"
                      class="h-8 w-8"
                      :aria-label="service.is_active ? 'Деактивувати послугу майстра' : 'Активувати послугу майстра'"
                      :title="service.is_active ? 'Деактивувати' : 'Активувати'"
                      @click="openToggleServiceConfirm(service)"
                    >
                      <template v-if="service.is_active">
                        <NoSymbolIcon class="h-4 w-4" aria-hidden="true" />
                        <span class="sr-only">Деактивувати</span>
                      </template>
                      <template v-else>
                        <CheckCircleIcon class="h-4 w-4" aria-hidden="true" />
                        <span class="sr-only">Активувати</span>
                      </template>
                    </BaseButton>
                    <BaseButton
                      variant="danger-icon"
                      class="h-8 w-8 p-0"
                      :disabled="deletingId === service.id || !service.is_active"
                      :aria-label="deletingId === service.id ? 'Вимкнення послуги майстра' : 'Видалити послугу майстра'"
                      :title="deletingId === service.id ? 'Вимкнення...' : 'Видалити'"
                      @click="deleteService(service)"
                    >
                      <TrashIcon class="h-4 w-4" aria-hidden="true" />
                      <span class="sr-only">{{ deletingId === service.id ? 'Вимкнення...' : 'Видалити' }}</span>
                    </BaseButton>
                  </div>
                </td>
              </tr>
        </BaseTable>
    </section>

  </div>
</template>
