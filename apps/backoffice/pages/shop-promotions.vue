<script setup lang="ts">
import {
  BoltIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  HashtagIcon,
  NoSymbolIcon,
  PencilIcon,
  PlusIcon,
  TicketIcon,
} from '@heroicons/vue/24/outline'
import type { ShopPromotion } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') return navigateTo('/')
  },
})

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage, formatDateTime, normalizeItems, normalizeTotal } = useBookingFormatting()

const page = ref(1)
const pageSize = 100
const normalizeProductQuery = (value: string | (string | null)[] | null | undefined) => {
  const candidate = Array.isArray(value) ? value[0] : value
  return typeof candidate === 'string' && /^\d+$/.test(candidate) ? candidate : ''
}
const route = useRoute()
const router = useRouter()
const filters = reactive({ search: '', is_active: '', trigger: '', status: '', product_id: normalizeProductQuery(route.query.product_id) })
const draft = reactive({ ...filters })
const modal = useModal()
const pendingToggleId = ref<number | null>(null)

const { data, pending, error, refresh } = await useAsyncData(
  'admin-shop-promotions',
  () => api.adminGetShopPromotions(page.value, pageSize, {
    search: filters.search || undefined,
    is_active: filters.is_active === '' ? null : filters.is_active === 'true',
    trigger: filters.trigger || undefined,
    status: filters.status || undefined,
    product_id: filters.product_id ? Number(filters.product_id) : undefined,
  }),
  { watch: [page] },
)

const promotions = computed(() => normalizeItems(data.value))
const total = computed(() => normalizeTotal(data.value))
const activeCount = computed(() => promotions.value.filter(promotion => promotion.status === 'active').length)
const inactiveCount = computed(() => promotions.value.filter(promotion => promotion.status === 'disabled').length)
const activeFilterCount = computed(() => [filters.search.trim(), filters.is_active, filters.trigger, filters.status, filters.product_id].filter(Boolean).length)

const activeOptions = [
  { value: '', label: 'Будь-який стан' },
  { value: 'true', label: 'Увімкнені' },
  { value: 'false', label: 'Вимкнені' },
]
const triggerOptions = [
  { value: '', label: 'Будь-який спосіб' },
  { value: 'automatic', label: 'Автоматичні' },
  { value: 'promocode', label: 'За промокодом' },
]
const statusOptions = [
  { value: '', label: 'Будь-який статус' },
  { value: 'active', label: 'Активні' },
  { value: 'scheduled', label: 'Заплановані' },
  { value: 'expired', label: 'Завершені' },
  { value: 'disabled', label: 'Вимкнені' },
]

const openEdit = async (promotion?: ShopPromotion) => {
  const message = await modal.open('promotion.shop', { promotion })
  if (!message) return
  toast.success(message)
  await refresh()
}

const openAffectedProducts = (promotion: ShopPromotion) =>
  modal.open('promotion.products', { promotionId: promotion.id, name: promotion.name })

const applyFilters = async () => {
  Object.assign(filters, draft)
  if (route.query.product_id !== undefined && !filters.product_id) {
    const query = { ...route.query }
    delete query.product_id
    await router.replace({ query })
  }
  const immediate = page.value === 1
  page.value = 1
  if (immediate) await refresh()
}
const clearFilters = () => {
  draft.search = ''
  draft.is_active = ''
  draft.trigger = ''
  draft.status = ''
  draft.product_id = ''
}

watch(() => route.query.product_id, async value => {
  const productId = normalizeProductQuery(value)
  if (productId === filters.product_id) return
  const immediate = page.value === 1
  filters.product_id = productId
  draft.product_id = productId
  page.value = 1
  if (immediate) await refresh()
})

const promotionPeriod = (promotion: ShopPromotion) => {
  if (!promotion.starts_at && !promotion.ends_at) return 'Без обмеження'
  if (promotion.starts_at && promotion.ends_at) return `${formatDateTime(promotion.starts_at)} — ${formatDateTime(promotion.ends_at)}`
  if (promotion.starts_at) return `З ${formatDateTime(promotion.starts_at)}`
  return `До ${formatDateTime(promotion.ends_at)}`
}
const scopeLabel = (promotion: ShopPromotion) => promotion.applies_to_all_products
  ? 'Усі товари'
  : `${promotion.product_ids.length} товарів · ${promotion.category_ids.length} категорій · ${promotion.brand_ids.length} брендів`
const discountLabel = (promotion: ShopPromotion) => {
  if (promotion.discount_type === 'percent') return `${promotion.discount_value}%`
  if (promotion.discount_type === 'fixed_price') return `Ціна ${promotion.discount_value}`
  return `−${promotion.discount_value}`
}
const statusLabel = (promotion: ShopPromotion) => ({
  disabled: 'Вимкнена',
  scheduled: 'Запланована',
  active: 'Активна',
  expired: 'Завершена',
}[promotion.status] || promotion.status)
const statusTone = (promotion: ShopPromotion) => ({
  disabled: 'neutral',
  scheduled: 'info',
  active: 'success',
  expired: 'warning',
}[promotion.status] || 'neutral') as 'neutral' | 'info' | 'success' | 'warning'

const togglePromotion = async (promotion: ShopPromotion) => {
  pendingToggleId.value = promotion.id
  try {
    await api.adminUpdateShopPromotion(promotion.id, { is_active: !promotion.is_active })
    toast.success(promotion.is_active ? 'Акцію товарів вимкнено.' : 'Акцію товарів увімкнено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося змінити статус акції.'))
  }
  finally {
    pendingToggleId.value = null
  }
}

</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p class="ui-eyebrow text-sm uppercase tracking-[0.3em]">Онлайн-магазин</p>
        <h1 class="mt-2 text-3xl font-semibold text-ui-primary">Акції товарів</h1>
        <p class="mt-2 max-w-2xl text-sm text-ui-muted">Окремі знижки магазину. Вони не змішуються з акціями клієнтів Soul Cuts.</p>
      </div>
      <BaseButton variant="primary" class="min-h-11 gap-2 px-5 py-3 text-sm" @click="openEdit()">
        <PlusIcon class="h-4 w-4" aria-hidden="true" /> Створити акцію
      </BaseButton>
    </div>

    <section class="grid gap-3 sm:grid-cols-3">
      <BaseCard variant="subtle" padding="sm"><p class="text-xs uppercase tracking-[0.18em] text-ui-muted">Усього</p><p class="mt-2 text-2xl font-semibold text-ui-primary">{{ total }}</p></BaseCard>
      <BaseCard variant="subtle" padding="sm"><p class="text-xs uppercase tracking-[0.18em] text-ui-muted">Активні</p><p class="mt-2 text-2xl font-semibold text-ui-success">{{ activeCount }}</p></BaseCard>
      <BaseCard variant="subtle" padding="sm"><p class="text-xs uppercase tracking-[0.18em] text-ui-muted">Вимкнені</p><p class="mt-2 text-2xl font-semibold text-ui-secondary">{{ inactiveCount }}</p></BaseCard>
    </section>

    <BaseFilterPanel
      :loading="pending"
      :active-count="activeFilterCount"
      mobile-title="Фільтри акцій товарів"
      fields-class="filter-columns-fluid"
      @open="Object.assign(draft, filters)"
      @apply="applyFilters"
      @clear="clearFilters"
    >
      <BaseInput v-model="draft.search" type="search" placeholder="Пошук за назвою або кодом" aria-label="Пошук акцій товарів" />
      <BaseInput v-model="draft.product_id" type="number" min="1" placeholder="ID товару" aria-label="Фільтр за ID товару">
        <template #icon><HashtagIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
      </BaseInput>
      <BaseSelect v-model="draft.is_active" :options="activeOptions" aria-label="Увімкнення акції">
        <template #icon><EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
      </BaseSelect>
      <BaseSelect v-model="draft.trigger" :options="triggerOptions" aria-label="Спосіб застосування">
        <template #icon><BoltIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
      </BaseSelect>
      <BaseSelect v-model="draft.status" :options="statusOptions" aria-label="Статус акції">
        <template #icon><ClipboardDocumentCheckIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
      </BaseSelect>
    </BaseFilterPanel>

    <section class="rounded-[0.75rem] border border-ui bg-ui-surface p-3 shadow-sm xl:p-4">
      <p v-if="error" class="mb-3 rounded-2xl bg-ui-danger-surface px-4 py-3 text-sm text-ui-danger">{{ apiErrorMessage(error, 'Не вдалося завантажити акції товарів.') }}</p>
      <BaseTable sticky-actions caption="Акції товарів" min-width="110rem" :loading="pending" :empty="!promotions.length" empty-title="Акцій товарів не знайдено">
        <template #head>
          <tr><th>Акція</th><th>Знижка</th><th>Область</th><th>Період</th><th>Статус</th><th>Пріоритет</th><th>Промокод</th><th>Ліміти</th><th>Дії</th></tr>
        </template>
        <tr v-for="promotion in promotions" :key="promotion.id">
          <td class="min-w-64"><div class="flex items-start gap-2"><TicketIcon class="mt-0.5 h-4 w-4 shrink-0 text-ui-accent" aria-hidden="true" /><div><p class="font-medium text-ui-primary">{{ promotion.name }}</p><p class="mt-1 text-xs text-ui-muted">{{ promotion.description || 'Без опису' }}</p></div></div></td>
          <td><BaseBadge tone="info">{{ discountLabel(promotion) }} · {{ promotion.discount_type }}</BaseBadge></td>
          <td class="text-ui-secondary">{{ scopeLabel(promotion) }}<p v-if="promotion.include_subcategories && promotion.category_ids.length" class="mt-1 text-xs text-ui-muted">з підкатегоріями</p></td>
          <td class="text-ui-secondary">{{ promotionPeriod(promotion) }}</td>
          <td><BaseBadge :tone="statusTone(promotion)">{{ statusLabel(promotion) }}</BaseBadge></td>
          <td class="text-ui-secondary">{{ promotion.priority }}</td>
          <td class="font-medium text-ui-primary">{{ promotion.code || '—' }}</td>
          <td class="text-ui-secondary">{{ promotion.trigger === 'automatic' ? '—' : `${promotion.usage_limit ?? '∞'} / ${promotion.usage_limit_per_customer ?? '∞'}` }}</td>
          <td>
            <div class="flex flex-wrap gap-2">
              <BaseButton
                variant="icon"
                class="h-8 w-8"
                :aria-label="`Переглянути товари акції ${promotion.name}`"
                title="Переглянути товари"
                @click="openAffectedProducts(promotion)"
              >
                <EyeIcon class="h-4 w-4" aria-hidden="true" />
              </BaseButton>
              <BaseButton
                variant="icon"
                class="h-8 w-8"
                :disabled="pendingToggleId === promotion.id"
                :aria-label="promotion.is_active ? 'Вимкнути акцію' : 'Увімкнути акцію'"
                :title="promotion.is_active ? 'Вимкнути акцію' : 'Увімкнути акцію'"
                @click="togglePromotion(promotion)"
              >
                <NoSymbolIcon v-if="promotion.is_active" class="h-4 w-4" aria-hidden="true" />
                <CheckCircleIcon v-else class="h-4 w-4" aria-hidden="true" />
              </BaseButton>
              <BaseButton variant="icon" class="h-8 w-8" aria-label="Редагувати акцію" title="Редагувати акцію" @click="openEdit(promotion)">
                <PencilIcon class="h-4 w-4" aria-hidden="true" />
              </BaseButton>
            </div>
          </td>
        </tr>
      </BaseTable>
    </section>

    <p class="flex items-start gap-2 rounded-2xl bg-ui-warning-surface px-4 py-3 text-sm text-ui-warning"><ExclamationTriangleIcon class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Backend визначає допустимість, конфлікти та переможну ціну; frontend не перераховує ціни товарів.</p>

  </div>
</template>
