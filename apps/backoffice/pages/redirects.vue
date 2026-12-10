<script setup lang="ts">
import {
  ArrowUturnLeftIcon,
  PlusIcon,
} from '@heroicons/vue/24/outline'
import type { BaseSelectValue } from '~/components/BaseSelect.vue'
import type { SeoRedirect, SeoRedirectSection, SeoRedirectUpdatePayload } from '~/types/seoRedirect'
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
  sourceSection.value = value
  page.value = 1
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

const modalOpen = ref(false)
const editing = ref<SeoRedirect | null>(null)
const sourceDraft = ref('')
const targetDraft = ref('')
const saving = ref(false)
const formError = ref('')

const isAutomaticTargetChange = computed(() => editing.value?.origin === 'automatic'
  && targetDraft.value.trim() !== (editing.value.target_path || ''))
const canSave = computed(() => {
  if (saving.value) return false
  if (!editing.value) return true
  if (editing.value.origin === 'automatic') return isAutomaticTargetChange.value
  return true
})

const openCreate = () => {
  editing.value = null
  sourceDraft.value = ''
  targetDraft.value = ''
  formError.value = ''
  modalOpen.value = true
}

const openEdit = (redirect: SeoRedirect) => {
  editing.value = redirect
  sourceDraft.value = redirect.source_path
  targetDraft.value = redirect.target_path || ''
  formError.value = ''
  modalOpen.value = true
}

const closeEditor = () => {
  if (saving.value) return
  modalOpen.value = false
  editing.value = null
  formError.value = ''
}

const isSameSitePath = (value: string) => {
  const path = value.trim()
  if (!path.startsWith('/') || path.startsWith('//')) return false
  if (path.includes('?') || path.includes('#') || path.includes('\\') || /\s/.test(path)) return false
  if (path.includes('//') || /%2f|%5c/i.test(path)) return false
  return !path.split('/').some(segment => segment === '.' || segment === '..')
}

const validatePaths = () => {
  const source = sourceDraft.value.trim()
  const target = targetDraft.value.trim()
  if (!isSameSitePath(source)) {
    formError.value = 'Адреса «Звідки» має бути внутрішнім шляхом сайту з розділу магазину, блогу або барбершопу.'
    return false
  }
  if (!isSameSitePath(target)) {
    formError.value = 'Адреса «Куди» має бути внутрішнім шляхом сайту. Ціль може належати до будь-якого з трьох розділів.'
    return false
  }
  if (source === target) {
    formError.value = 'Адреси «Звідки» та «Куди» мають відрізнятися.'
    return false
  }
  return true
}

const saveRedirect = async () => {
  if (!catalogEditable.value || saving.value || !validatePaths()) return
  const sourcePath = sourceDraft.value.trim()
  const targetPath = targetDraft.value.trim()
  const current = editing.value
  saving.value = true
  formError.value = ''
  let saved = false
  try {
    if (!current) {
      await api.createSeoRedirect({ source_path: sourcePath, target_path: targetPath })
      toast.success('Перенаправлення додано.')
    }
    else {
      const payload: SeoRedirectUpdatePayload = {}
      if (current.origin === 'manual') {
        payload.source_path = sourcePath
        payload.target_path = targetPath
      }
      else if (targetPath !== (current.target_path || '')) {
        payload.target_path = targetPath
      }
      await api.updateSeoRedirect(current.id, payload)
      toast.success(current.origin === 'automatic' && targetPath !== (current.target_path || '')
        ? 'Ціль оновлено. Перенаправлення стало ручним.'
        : 'Перенаправлення оновлено.')
    }
    modalOpen.value = false
    editing.value = null
    saved = true
  }
  catch (cause) {
    formError.value = apiErrorMessage(cause, 'Не вдалося зберегти перенаправлення. Перевірте, чи адреси вільні та ціль існує.')
  }
  finally {
    saving.value = false
  }
  if (saved) await refresh()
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
  const shouldRefresh = page.value === 1 && search.value === nextSearch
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
      <BaseButton v-if="catalogEditable" variant="primary" class="min-h-11 gap-2 px-5 py-3 text-sm" @click="openCreate">
        <PlusIcon class="h-4 w-4" aria-hidden="true" /> Додати перенаправлення
      </BaseButton>
    </div>

    <BaseCard variant="subtle" padding="sm" class="space-y-3">
      <form class="flex flex-wrap items-end gap-2" role="search" @submit.prevent="submitSearch">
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
          :model-value="sourceSection"
          label="Розділ джерела"
          aria-labelledby="redirect-source-section-label"
          :options="sectionOptions"
          class="min-w-[12rem]"
          native
          @update:model-value="updateSourceSection"
        >
          <option v-for="option in sectionOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </BaseSelect>
        <BaseButton variant="neutral" type="submit">Знайти</BaseButton>
      </form>
    </BaseCard>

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
            @click="openEdit(redirect)"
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

  <BaseModal
    :model-value="modalOpen"
    max-width-class="max-w-lg"
    :aria-label="editing ? 'Редагування перенаправлення' : 'Нове перенаправлення'"
    :close-on-backdrop="!saving"
    :close-on-escape="!saving"
    @update:model-value="value => { if (!value) closeEditor() }"
    @close="closeEditor"
  >
    <template #head>
      <h2 class="text-xl font-semibold text-ui-primary">{{ editing ? 'Редагування перенаправлення' : 'Нове перенаправлення' }}</h2>
    </template>
    <template #body>
      <form class="space-y-4" @submit.prevent="saveRedirect">
        <BaseInput
          v-model="sourceDraft"
          label="Звідки"
          placeholder="/old-path"
          maxlength="500"
          :readonly="editing?.origin === 'automatic'"
          required
          hint="Внутрішній шлях із магазину, блогу або барбершопу."
        />
        <BaseInput
          v-model="targetDraft"
          label="Куди"
          placeholder="/new-path"
          maxlength="500"
          required
          hint="Ціль може бути в будь-якому розділі сайту, зокрема в іншому, ніж джерело."
        />
        <p v-if="editing?.origin === 'automatic'" class="rounded-xl bg-ui-subtle px-3 py-2 text-sm text-ui-secondary">
          Джерело автоматичного запису лишається незмінним. Після зміни цілі цей запис стане ручним.
        </p>
        <p v-if="formError" role="alert" class="rounded-xl bg-[var(--bo-danger-surface)] px-3 py-2 text-sm text-[var(--bo-danger-text)]">{{ formError }}</p>
        <div class="flex justify-end gap-2">
          <BaseButton type="button" variant="secondary" :disabled="saving" @click="closeEditor">Скасувати</BaseButton>
          <BaseButton type="submit" variant="primary" :loading="saving" :disabled="!canSave">
            <template v-if="saving" #loading>Збереження…</template>
            {{ editing ? 'Зберегти' : 'Додати' }}
          </BaseButton>
        </div>
      </form>
    </template>
  </BaseModal>
</template>
