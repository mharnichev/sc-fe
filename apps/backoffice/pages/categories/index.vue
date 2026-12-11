<script setup lang="ts">
import { Bars3BottomLeftIcon, EyeIcon, PlusIcon, QueueListIcon } from '@heroicons/vue/24/outline'
import type { BaseTabValue } from '~/components/BaseTabs.vue'
import type { Category, CategoryTreeNode } from '~/composables/useBackofficeApi'
import { canManageCatalog } from '~/utils/catalogAccess'

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const catalogEditable = computed(() => canManageCatalog(auth.user))
const filters = reactive({
  search: typeof route.query.search === 'string' ? route.query.search : '',
  is_active: route.query.is_active === 'true' || route.query.is_active === 'false' ? route.query.is_active : '',
})
const draft = reactive({ ...filters })
const activeFilterCount = computed(() => [filters.search.trim(), filters.is_active].filter(Boolean).length)
const categoryStatusOptions = [
  { value: '', label: 'Будь-який статус' },
  { value: 'true', label: 'Показані' },
  { value: 'false', label: 'Приховані' },
]
const activeView = ref<BaseTabValue>(route.query.view === 'tree' ? 'tree' : 'flat')
const categoryViewTabs = [
  {
    value: 'flat',
    label: 'Плоский список',
    description: 'Таблиця всіх категорій',
    icon: Bars3BottomLeftIcon,
  },
  {
    value: 'tree',
    label: 'Дерево',
    description: 'Ієрархія та вкладеність',
    icon: QueueListIcon,
  },
]

const [{ data, pending, refresh }, { data: tree, refresh: refreshTree }] = await Promise.all([
  useAsyncData(() => `backoffice-categories-${encodeURIComponent(filters.search)}-${filters.is_active || 'all'}`, () =>
    api.getCategories(1, 200, {
      search: filters.search || undefined,
      is_active: filters.is_active === '' ? null : filters.is_active === 'true',
    })),
  useAsyncData('backoffice-category-tree', () => api.getCategoryTree()),
])

const flattenCategoryTree = (nodes: CategoryTreeNode[]): Category[] => nodes.flatMap(({ children, ...category }) => [
  category,
  ...flattenCategoryTree(children),
])
const categoryById = computed(() => new Map(flattenCategoryTree(tree.value || []).map(category => [category.id, category])))
const categoryParentLabel = (category: Category) => category.parent_id == null
  ? '—'
  : categoryById.value.get(category.parent_id)?.name || `Категорія #${category.parent_id}`

watch(activeView, view => {
  void router.replace({
    path: '/categories',
    query: { ...route.query, view: view === 'tree' ? 'tree' : undefined },
  })
})

watch(() => [route.query.search, route.query.is_active, route.query.view], ([search, isActive, view]) => {
  const nextSearch = typeof search === 'string' ? search : ''
  const nextStatus = isActive === 'true' || isActive === 'false' ? isActive : ''
  Object.assign(filters, { search: nextSearch, is_active: nextStatus })
  Object.assign(draft, filters)
  activeView.value = view === 'tree' ? 'tree' : 'flat'
})

const pendingCategoryIds = ref<Set<number>>(new Set())
const categoryToHide = ref<Category | null>(null)
const isHideConfirmOpen = computed({
  get: () => Boolean(categoryToHide.value),
  set: value => { if (!value) categoryToHide.value = null },
})

const categoryVisibilityLabel = (category: Category) => {
  if (category.is_effectively_visible) return 'Показана'
  if (category.hidden_reason === 'parent_category') return 'Прихована батьківською категорією'
  return 'Прихована вручну'
}

const categoryVisibilityTone = (category: Category) => category.is_effectively_visible ? 'success' : 'neutral'
const isCategoryPending = (categoryId: number) => pendingCategoryIds.value.has(categoryId)
const setCategoryPending = (categoryId: number, pending: boolean) => {
  const next = new Set(pendingCategoryIds.value)
  if (pending) next.add(categoryId)
  else next.delete(categoryId)
  pendingCategoryIds.value = next
}

const refreshCategories = async () => {
  await Promise.all([refresh(), refreshTree()])
}

const updateCategoryVisibility = async (category: Category) => {
  if (!catalogEditable.value || isCategoryPending(category.id)) return false
  setCategoryPending(category.id, true)
  try {
    await api.updateCategory(category.id, { is_active: !category.is_active })
    await refreshCategories()
    toast.success(category.is_active ? 'Категорію та її гілку приховано.' : 'Категорію показано.')
    return true
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося оновити видимість категорії.'))
    return false
  }
  finally {
    setCategoryPending(category.id, false)
  }
}

const requestCategoryVisibility = (category: Category) => {
  if (category.is_active) {
    categoryToHide.value = category
    return
  }
  void updateCategoryVisibility(category)
}

const handleCategoryVisibilityChange = (category: Category, event: Event) => {
  // Keep the server-confirmed state visible while the confirmation or request is pending.
  (event.target as HTMLInputElement).checked = category.is_active
  requestCategoryVisibility(category)
}

const confirmHideCategory = async () => {
  if (!categoryToHide.value) return
  const category = categoryToHide.value
  if (await updateCategoryVisibility(category)) categoryToHide.value = null
}

const applyFilters = async () => {
  Object.assign(filters, draft)
  await router.push({
    path: '/categories',
    query: {
      search: filters.search.trim() || undefined,
      is_active: filters.is_active || undefined,
      view: activeView.value === 'tree' ? 'tree' : undefined,
    },
  })
}

const clearFilters = () => {
  draft.search = ''
  draft.is_active = ''
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-sm uppercase tracking-[0.3em] text-cyan-700">Каталог</p>
        <h1 class="mt-2 text-3xl font-semibold text-slate-900">Категорії</h1>
      </div>
      <NuxtLink
        v-if="catalogEditable"
        :to="{ path: '/categories/new', query: { returnTo: route.fullPath } }"
        class="base-button base-button--primary min-h-11 gap-2 px-4"
      >
        <PlusIcon class="h-4 w-4" aria-hidden="true" />
        Створити категорію
      </NuxtLink>
    </div>
    <BaseTabs v-model="activeView" :tabs="categoryViewTabs" aria-label="Вигляд категорій">
      <template #default="{ activeTab, panelId, tabId }">
        <div
          v-if="activeTab === 'flat'"
          :id="panelId"
          role="tabpanel"
          :aria-labelledby="tabId"
          class="mt-5 space-y-5"
        >
          <BaseFilterPanel
            :loading="pending"
            :active-count="activeFilterCount"
            mobile-title="Фільтри категорій"
            fields-class="md:grid-cols-[minmax(0,1fr)_16rem]"
            @open="Object.assign(draft, filters)"
            @apply="applyFilters"
            @clear="clearFilters"
          >
            <BaseInput v-model="draft.search" placeholder="Пошук категорій" aria-label="Пошук категорій" />
            <BaseSelect
              v-model="draft.is_active"
              :options="categoryStatusOptions"
              aria-label="Ручна видимість категорії">
              <template #icon><EyeIcon class="h-4 w-4 shrink-0" aria-hidden="true" /></template>
            </BaseSelect>
          </BaseFilterPanel>

          <BaseTable
            sticky-actions
            caption="Таблиця категорій"
            min-width="48rem"
            :empty="!data?.items.length"
            empty-title="Категорій не знайдено"
          >
            <template #head>
              <tr>
                <th>Назва</th>
                <th>Батьківська категорія</th>
                <th>Статус</th>
                <th>Видимість</th>
                <th>Дія</th>
              </tr>
            </template>
            <tr v-for="item in data?.items || []" :key="item.id" :class="{ 'opacity-65': !item.is_effectively_visible }">
              <td>
                <NuxtLink
                  v-if="catalogEditable"
                  :to="{ path: `/categories/${item.id}/edit`, query: { returnTo: route.fullPath } }"
                  class="inline-flex min-h-11 flex-col justify-center font-medium text-ui-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
                >
                  {{ item.name }}
                  <span class="text-xs text-ui-muted" aria-hidden="true">{{ item.slug }}</span>
                </NuxtLink>
                <template v-else>
                  <p class="font-medium text-ui-primary">{{ item.name }}</p>
                  <p class="text-xs text-ui-muted">{{ item.slug }}</p>
                </template>
              </td>
              <td class="text-ui-secondary">{{ categoryParentLabel(item) }}</td>
              <td>
                <BaseBadge :tone="item.is_active ? 'success' : 'neutral'">
                  {{ item.is_active ? 'активний' : 'неактивний' }}
                </BaseBadge>
              </td>
              <td>
                <BaseBadge :tone="categoryVisibilityTone(item)">
                  {{ categoryVisibilityLabel(item) }}
                </BaseBadge>
              </td>
              <td>
                <BaseToggle
                  :checked="item.is_active"
                  :loading="isCategoryPending(item.id)"
                  :disabled="!catalogEditable"
                  :aria-label="`${item.is_active ? 'Приховати' : 'Показати'} категорію ${item.name}`"
                  @change="handleCategoryVisibilityChange(item, $event)"
                />
              </td>
            </tr>
          </BaseTable>
        </div>

        <BaseCard
          v-else
          :id="panelId"
          as="section"
          role="tabpanel"
          :aria-labelledby="tabId"
          class="mt-5 space-y-4"
        >
          <div>
            <h2 class="text-lg font-semibold text-ui-primary">Дерево категорій</h2>
            <p class="mt-1 text-sm text-ui-secondary">Лінії показують зв’язок із батьківською категорією, а номер рівня — глибину вкладеності.</p>
          </div>
          <BaseCard variant="subtle" padding="sm" class="text-sm text-ui-secondary">
            Перемикач батьківської категорії впливає на видимість усієї її гілки, але зберігає власні налаштування дочірніх категорій.
          </BaseCard>
          <div class="space-y-3">
            <CategoryTreeItem
              v-for="node in tree || []"
              :key="node.id"
              :node="node"
              :pending-ids="pendingCategoryIds"
              :editable="catalogEditable"
              @toggle="requestCategoryVisibility"
            />
          </div>
        </BaseCard>
      </template>
    </BaseTabs>
  </div>
  <ConfirmActionModal
    v-model="isHideConfirmOpen"
    title="Приховати категорію?"
    message="Категорія і вся її гілка будуть приховані з shop. Індивідуальні налаштування товарів і підкатегорій збережуться"
    confirm-label="Приховати категорію"
    :pending="categoryToHide ? isCategoryPending(categoryToHide.id) : false"
    destructive
    @confirm="confirmHideCategory"
  />
</template>
