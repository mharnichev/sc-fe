<script setup lang="ts">
import { ArrowPathIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { ShopEditorialKind, ShopEditorialLifecycle, ShopEditorialPageList, ShopEditorialStatus } from '~/types/shopEditorial'
import { shopEditorialDateLabel, shopEditorialLifecycleLabel } from '~/utils/shopEditorial'

const api = useApi()
const route = useRoute()
const router = useRouter()
const pageSize = 30
const firstValue = (value: unknown): string => {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : ''
  return typeof value === 'string' ? value : ''
}
const validKind = (value: string): ShopEditorialKind | '' => value === 'facet' || value === 'campaign' ? value : ''
const validStatus = (value: string): ShopEditorialStatus | '' => value === 'draft' || value === 'published' ? value : ''
const queryPage = (value: string) => {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1
}

const searchInput = ref(firstValue(route.query.search))
const search = ref(firstValue(route.query.search).trim())
const kind = ref(validKind(firstValue(route.query.kind)))
const status = ref(validStatus(firstValue(route.query.status)))
const page = ref(queryPage(firstValue(route.query.page)))
const { data, pending, error, refresh } = await useAsyncData(
  'backoffice-shop-editorial-list',
  () => api<ShopEditorialPageList>('/backoffice/shop-editorial/pages', {
    query: {
      page: page.value,
      page_size: pageSize,
      search: search.value || undefined,
      page_kind: kind.value || undefined,
      publication_status: status.value || undefined,
    },
  }),
  { watch: [page, kind, status, search] },
)
const totalPages = computed(() => Math.max(1, Math.ceil((data.value?.total || 0) / pageSize)))
const lifecycleTone = (value: ShopEditorialLifecycle) => value === 'published' || value === 'evergreen' ? 'success' : 'neutral'
const updatedDateLabel = (value: string) => new Intl.DateTimeFormat('uk-UA', { dateStyle: 'medium' }).format(new Date(value))

const syncFromQuery = (query: typeof route.query) => {
  searchInput.value = firstValue(query.search)
  search.value = searchInput.value.trim()
  kind.value = validKind(firstValue(query.kind))
  status.value = validStatus(firstValue(query.status))
  page.value = queryPage(firstValue(query.page))
}
watch(() => route.query, syncFromQuery, { deep: true })

const queryFor = (values: { search?: string, kind?: ShopEditorialKind | '', status?: ShopEditorialStatus | '', page?: number }) => {
  const query = { ...route.query }
  delete query.search
  delete query.kind
  delete query.status
  delete query.page
  if (values.search) query.search = values.search
  if (values.kind) query.kind = values.kind
  if (values.status) query.status = values.status
  if (values.page && values.page > 1) query.page = String(values.page)
  return query
}
const applyFilters = async () => {
  search.value = searchInput.value.trim()
  page.value = 1
  await router.push({ query: queryFor({ search: search.value, kind: kind.value, status: status.value }) })
}
const clearFilters = async () => {
  searchInput.value = ''
  search.value = ''
  kind.value = ''
  status.value = ''
  page.value = 1
  await router.push({ query: queryFor({}) })
}
const setKind = async (value: string | number | boolean | null) => {
  kind.value = validKind(String(value || ''))
  page.value = 1
  await router.push({ query: queryFor({ search: search.value, kind: kind.value, status: status.value }) })
}
const setStatus = async (value: string | number | boolean | null) => {
  status.value = validStatus(String(value || ''))
  page.value = 1
  await router.push({ query: queryFor({ search: search.value, kind: kind.value, status: status.value }) })
}
const goToPage = (value: number) => router.push({ query: queryFor({ search: search.value, kind: kind.value, status: status.value, page: value }) })
const rangeLabel = computed(() => {
  const total = data.value?.total || 0
  if (!total) return 'Сторінок немає'
  const first = (page.value - 1) * pageSize + 1
  const last = Math.min(page.value * pageSize, total)
  return `${first}–${last} із ${total}`
})
</script>

<template>
  <div class="space-y-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="ui-eyebrow text-xs uppercase tracking-[0.22em]">SEO · Магазин</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:text-3xl">Редакційні сторінки магазину</h1>
        <p class="mt-1 max-w-2xl text-sm leading-6 text-ui-secondary">Добірки за фільтрами та сезонні кампанії з власними URL, строками й налаштуваннями індексації.</p>
      </div>
      <NuxtLink
        :to="{ path: '/shop-editorial/new', query: { return_to: route.fullPath } }"
        class="base-button base-button--primary min-h-11 gap-1.5 px-3 py-0.5 text-xs"
      >
        <PlusIcon class="h-4 w-4" aria-hidden="true" />
        Створити сторінку
      </NuxtLink>
    </header>

    <form class="flex flex-wrap items-end gap-3" @submit.prevent="applyFilters">
      <BaseInput v-model="searchInput" label="Пошук" type="search" placeholder="Заголовок або URL" class="w-full sm:max-w-sm" />
      <BaseSelect
        :model-value="kind"
        label="Тип"
        :options="[
          { value: '', label: 'Усі типи' },
          { value: 'facet', label: 'Добірки' },
          { value: 'campaign', label: 'Кампанії' },
        ]"
        class="w-full sm:max-w-52"
        @update:model-value="setKind"
      />
      <BaseSelect
        :model-value="status"
        label="Стан публікації"
        :options="[
          { value: '', label: 'Усі стани' },
          { value: 'draft', label: 'Чернетки' },
          { value: 'published', label: 'Опубліковані' },
        ]"
        class="w-full sm:max-w-52"
        @update:model-value="setStatus"
      />
      <BaseButton type="submit" variant="secondary" class="min-h-11 px-4">Застосувати</BaseButton>
      <BaseButton type="button" variant="neutral" class="min-h-11 px-4" :disabled="!search && !kind && !status" @click="clearFilters">Очистити</BaseButton>
      <BaseButton
        type="button"
        variant="neutral"
        class="min-h-11 min-w-11 px-3"
        :disabled="pending"
        aria-label="Оновити список"
        title="Оновити список"
        @click="refresh"
      >
        <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
      </BaseButton>
    </form>

    <p v-if="error" class="ui-status-danger rounded-xl px-3 py-2 text-sm" role="alert">
      Не вдалося завантажити сторінки. Перевірте з’єднання та спробуйте ще раз.
    </p>

    <BaseCard as="section" padding="sm" class="space-y-3" aria-label="Редакційні сторінки магазину">
      <BaseTable
        sticky-actions
        dense
        caption="Редакційні сторінки магазину"
        min-width="58rem"
        :loading="pending"
        loading-label="Завантаження сторінок магазину…"
        :empty="!data?.items.length"
        empty-title="Редакційних сторінок ще немає"
      >
        <template #head>
          <tr class="text-xs uppercase">
            <th>Сторінка</th>
            <th>Тип</th>
            <th>Строки</th>
            <th>Стан</th>
            <th>Пошук</th>
            <th>Оновлено</th>
          </tr>
        </template>
        <tr v-for="item in data?.items || []" :key="item.id">
          <td data-label="Сторінка" class="px-3 py-2.5">
            <NuxtLink :to="{ path: `/shop-editorial/${item.id}`, query: { return_to: route.fullPath } }" class="group flex min-h-11 items-center font-medium text-ui-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent">
              {{ item.title_uk }}
            </NuxtLink>
            <p class="ml-1 break-all text-xs text-ui-muted">{{ item.url_path }}</p>
          </td>
          <td data-label="Тип" class="px-3 py-2.5 text-sm text-ui-secondary">
            {{ item.page_kind === 'facet' ? 'Добірка' : 'Кампанія' }}
          </td>
          <td data-label="Строки" class="px-3 py-2.5 text-sm text-ui-secondary">
            {{ shopEditorialDateLabel(item.starts_on) || '—' }}<span v-if="item.ends_on"> — {{ shopEditorialDateLabel(item.ends_on) }}</span>
          </td>
          <td data-label="Стан" class="px-3 py-2.5">
            <BaseBadge :tone="lifecycleTone(item.lifecycle)">{{ shopEditorialLifecycleLabel(item.lifecycle) }}</BaseBadge>
          </td>
          <td data-label="Пошук" class="px-3 py-2.5 text-sm text-ui-secondary">
            {{ item.is_indexable ? (item.is_effectively_indexable ? 'Дозволено' : 'Готується') : 'Вимкнено' }}
          </td>
          <td data-label="Оновлено" class="px-3 py-2.5 text-sm text-ui-secondary">
            {{ updatedDateLabel(item.updated_at) }}
          </td>
        </tr>
      </BaseTable>

      <footer class="flex flex-wrap items-center justify-between gap-3 px-2 py-1 text-sm text-ui-secondary">
        <span>{{ rangeLabel }}</span>
        <nav class="flex items-center gap-2" aria-label="Сторінки списку">
          <BaseButton variant="neutral" size="sm" class="min-h-11" :disabled="page <= 1 || pending" @click="goToPage(page - 1)">Попередня</BaseButton>
          <span aria-current="page">{{ page }} / {{ totalPages }}</span>
          <BaseButton variant="neutral" size="sm" class="min-h-11" :disabled="page >= totalPages || pending" @click="goToPage(page + 1)">Наступна</BaseButton>
        </nav>
      </footer>
    </BaseCard>
  </div>
</template>
