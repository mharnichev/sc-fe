<script setup lang="ts">
import {
  ArrowUturnLeftIcon,
  PlusIcon,
} from '@heroicons/vue/24/outline'
import type { BaseSelectValue } from '~/components/BaseSelect.vue'
import type { SeoRedirect, SeoRedirectSection } from '~/types/seoRedirect'
import { canManageCatalog } from '~/utils/catalogAccess'

const api = useBackofficeApi()
const auth = useAuthStore()
const toast = useBaseToastNotification()
const { apiErrorMessage, formatDateTime } = useBookingFormatting()
const catalogEditable = computed(() => canManageCatalog(auth.user))

const page = ref(1)
const pageSize = 50
const search = ref('')
const searchDraft = ref('')
const sourceSection = ref<SeoRedirectSection | 'all'>('all')
const sectionDraft = ref(sourceSection.value)
const sectionOptions = [
  { value: 'all', label: 'Усі розділи' },
  { value: 'shop', label: 'Магазин' },
  { value: 'blog', label: 'Блог' },
  { value: 'barbershop', label: 'Барбершоп' },
]
const sectionLabel = (section: SeoRedirectSection) => ({
  shop: 'Магазин',
  blog: 'Блог',
  barbershop: 'Барбершоп',
})[section]
const updateSourceSection = (value: BaseSelectValue) => {
  if (value !== 'all' && value !== 'shop' && value !== 'blog' && value !== 'barbershop') return
  sectionDraft.value = value
}
const { data, pending, error, refresh } = await useAsyncData(
  'backoffice-seo-redirects',
  () => api.getSeoRedirects(
    pageSize,
    (page.value - 1) * pageSize,
    search.value,
    sourceSection.value === 'all' ? undefined : sourceSection.value,
  ),
  { watch: [page, search, sourceSection] },
)

const redirects = computed(() => data.value?.items || [])
const total = computed(() => data.value?.total || 0)
const firstVisible = computed(() => total.value ? (page.value - 1) * pageSize + 1 : 0)
const lastVisible = computed(() => Math.min(page.value * pageSize, total.value))
const pendingToggleIds = ref<number[]>([])
const isTogglePending = (redirectId: number) => pendingToggleIds.value.includes(redirectId)

const modal = useModal()
const openEditor = async (redirect?: SeoRedirect) => {
  if (await modal.open('catalog.redirect', { redirect })) await refresh()
}

const toggleRedirect = async (redirect: SeoRedirect, event: Event) => {
  const input = event.target as HTMLInputElement
  input.checked = redirect.is_active
  if (!catalogEditable.value || isTogglePending(redirect.id)) return
  pendingToggleIds.value = [...pendingToggleIds.value, redirect.id]
  try {
    await api.updateSeoRedirect(redirect.id, { is_active: !redirect.is_active })
    toast.success(redirect.is_active ? 'Перенаправлення вимкнено.' : 'Перенаправлення увімкнено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося змінити стан перенаправлення.'))
  }
  finally {
    pendingToggleIds.value = pendingToggleIds.value.filter(id => id !== redirect.id)
  }
}

const submitSearch = async () => {
  const nextSearch = searchDraft.value.trim().slice(0, 160)
  const shouldRefresh = page.value === 1 && search.value === nextSearch && sourceSection.value === sectionDraft.value
  sourceSection.value = sectionDraft.value
  search.value = nextSearch
  page.value = 1
  if (shouldRefresh) await refresh()
}

const previousPage = () => {
  if (page.value > 1) page.value -= 1
}

const nextPage = () => {
  if (page.value * pageSize < total.value) page.value += 1
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <h1 class="text-3xl font-semibold text-ui-primary">Перенаправлення</h1>
      <BaseButton v-if="catalogEditable" variant="primary" class="min-h-11 gap-2 px-5 py-3 text-sm" @click="openEditor()">
        <PlusIcon class="h-4 w-4" aria-hidden="true" /> Додати перенаправлення
      </BaseButton>
    </div>

    <BaseFilterPanel
      aria-label="Фільтри перенаправлень" mobile-title="Фільтри перенаправлень" fields-class="filter-columns-fluid"
      :loading="pending" :active="!!search || sourceSection !== 'all'"
      @open="searchDraft = search; sectionDraft = sourceSection"
      @apply="submitSearch"
      @clear="searchDraft = ''; sectionDraft = 'all'"
    >
      <BaseInput
        v-model="searchDraft"
        type="search"
        :maxlength="160"
        label="Пошук перенаправлень"
        placeholder="Шлях джерела або цілі"
        class="min-w-0 flex-1"
      />
      <BaseSelect
        id="redirect-source-section"
        :model-value="sectionDraft"
        label="Розділ джерела"
        aria-labelledby="redirect-source-section-label"
        :options="sectionOptions"
        class="min-w-[12rem]"
        @update:model-value="updateSourceSection"
      />
    </BaseFilterPanel>

    <p v-if="error" role="alert" class="text-sm text-[var(--bo-danger-text)]">{{ apiErrorMessage(error, 'Не вдалося завантажити перенаправлення.') }}</p>
    <p v-else-if="pending" role="status" class="text-sm text-ui-secondary">Завантажуємо перенаправлення…</p>

    <BaseTable
      v-else
      sticky-actions
      caption="Перенаправлення сайту"
      min-width="58rem"
      :empty="!redirects.length"
      empty-title="Перенаправлень не знайдено"
    >
      <template #head>
        <tr>
          <th>Звідки</th>
          <th>Куди</th>
          <th>Походження</th>
          <th>Створено</th>
          <th>Стан</th>
        </tr>
      </template>
      <tr v-for="redirect in redirects" :key="redirect.id">
        <td class="min-w-64">
          <button
            type="button"
            class="flex min-h-11 items-center gap-2 text-left font-medium text-ui-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
            :aria-label="`${redirect.origin === 'automatic' ? 'Змінити ціль перенаправлення' : 'Редагувати перенаправлення'} ${redirect.source_path}`"
            @click="openEditor(redirect)"
          >
            <ArrowUturnLeftIcon class="h-4 w-4 shrink-0 text-ui-accent" aria-hidden="true" />
            <span class="min-w-0">
              <span class="block break-all font-mono text-xs">{{ redirect.source_path }}</span>
              <span class="mt-1 block text-xs text-ui-muted">{{ sectionLabel(redirect.section) }}</span>
            </span>
          </button>
        </td>
        <td class="min-w-64">
          <code v-if="redirect.target_path" class="break-all text-xs text-ui-secondary">{{ redirect.target_path }}</code>
          <span v-else class="text-sm text-[var(--bo-warning-text)]">Ціль недоступна</span>
        </td>
        <td>
          <BaseBadge :tone="redirect.origin === 'automatic' ? 'info' : 'neutral'">
            {{ redirect.origin === 'automatic' ? 'Автоматичне' : 'Ручне' }}
          </BaseBadge>
        </td>
        <td class="whitespace-nowrap text-sm text-ui-secondary">{{ formatDateTime(redirect.created_at) }}</td>
        <td>
          <div class="flex items-center gap-2">
            <BaseBadge :tone="redirect.is_active ? 'success' : 'neutral'">{{ redirect.is_active ? 'Увімкнене' : 'Вимкнене' }}</BaseBadge>
            <BaseToggle
              :checked="redirect.is_active"
              :loading="isTogglePending(redirect.id)"
              :aria-label="`${redirect.is_active ? 'Вимкнути' : 'Увімкнути'} перенаправлення ${redirect.source_path}`"
              @change="toggleRedirect(redirect, $event)"
            />
          </div>
        </td>
      </tr>
    </BaseTable>

    <div v-if="!pending && !error && total" class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-ui-muted">Показано {{ firstVisible }}–{{ lastVisible }} із {{ total }}</p>
      <div class="flex gap-2">
        <BaseButton variant="neutral" :disabled="page === 1" @click="previousPage">Попередня</BaseButton>
        <BaseButton variant="neutral" :disabled="page * pageSize >= total" @click="nextPage">Наступна</BaseButton>
      </div>
    </div>
  </div>
</template>
