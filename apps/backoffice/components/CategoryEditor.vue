<script setup lang="ts">
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import type { BaseSelectOption, BaseSelectValue } from '~/components/BaseSelect.vue'
import type { Category, CategoryPayload, CategoryTreeNode } from '~/composables/useBackofficeApi'
import type { CategoryEditorForm } from '~/types/category'
import { canManageCatalog } from '~/utils/catalogAccess'
import { catalogAddressFromName } from '~/utils/catalogAddress'
import { categoryPathLabels } from '~/utils/categoryPaths'

const props = defineProps<{
  categoryId: number | null
}>()

const api = useBackofficeApi()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const catalogEditable = computed(() => canManageCatalog(auth.user))
const isNew = computed(() => props.categoryId === null)
const rootRouteSlugs = new Set([
  'brands', 'cabinet', 'catalog', 'checkout', 'contacts', 'delivery-payment',
  'editorial', 'favorites', 'general-balance', 'mock-fiscal-documents', 'payment',
  'products', 'sale', 'top', 'tracking',
])

const [{ data: category, pending, error, refresh }, { data: tree, pending: treePending, error: treeError, refresh: refreshTree }] = await Promise.all([
  useAsyncData(
    `backoffice-category-${props.categoryId ?? 'new'}`,
    () => props.categoryId === null ? Promise.resolve(null) : api.getCategory(props.categoryId),
  ),
  useAsyncData('backoffice-category-editor-tree', () => api.getCategoryTree()),
])

const form = reactive<CategoryEditorForm>({
  name: '',
  name_en: '',
  slug: '',
  description: '',
  description_en: '',
  parent_id: null,
  is_active: true,
  seo_title: '',
  seo_description: '',
  is_indexable: true,
})
const savedForm = ref(JSON.stringify(form))
const initialSlug = ref('')
const initialParentId = ref<number | null>(null)
const autoSlug = ref(isNew.value)
const saving = ref(false)
const confirmPathChange = ref(false)
const dirty = computed(() => savedForm.value !== JSON.stringify(form))

const syncCategory = (value: Category | null | undefined) => {
  if (!value) return
  Object.assign(form, {
    name: value.name,
    name_en: value.name_en ?? '',
    slug: value.slug,
    description: value.description ?? '',
    description_en: value.description_en ?? '',
    parent_id: value.parent_id,
    is_active: value.is_active,
    seo_title: value.seo_title ?? '',
    seo_description: value.seo_description ?? '',
    is_indexable: value.is_indexable !== false,
  })
  initialSlug.value = value.slug
  initialParentId.value = value.parent_id
  savedForm.value = JSON.stringify(form)
}
watch(category, syncCategory, { immediate: true })

watch(() => form.name, name => {
  if (isNew.value && autoSlug.value) form.slug = catalogAddressFromName(name)
})

const generateSlug = () => {
  if (isNew.value) autoSlug.value = true
  form.slug = catalogAddressFromName(form.name)
}

const flattenCategoryTree = (nodes: CategoryTreeNode[]): Category[] => nodes.flatMap(({ children, ...node }) => [
  node,
  ...flattenCategoryTree(children),
])

const allCategories = computed(() => flattenCategoryTree(tree.value || []))
const categoryLabels = computed(() => categoryPathLabels(allCategories.value))

const collectSubtreeIds = (node: CategoryTreeNode, ids: Set<number>) => {
  ids.add(node.id)
  for (const child of node.children) collectSubtreeIds(child, ids)
}

const excludedParentIds = computed(() => {
  const excluded = new Set<number>()
  if (props.categoryId === null) return excluded
  const current = allCategories.value.find(item => item.id === props.categoryId)
  const addDescendants = (nodes: CategoryTreeNode[]) => {
    for (const node of nodes) {
      if (node.id === props.categoryId) {
        collectSubtreeIds(node, excluded)
        return true
      }
      if (addDescendants(node.children)) return true
    }
    return false
  }
  if (current) addDescendants(tree.value || [])
  else excluded.add(props.categoryId)
  return excluded
})

const parentOptions = computed<BaseSelectOption[]>(() => [
  { value: null, label: 'Коренева категорія' },
  ...allCategories.value
    .filter(item => !excludedParentIds.value.has(item.id))
    .map(item => ({ value: item.id, label: categoryLabels.value.get(item.id) || item.name })),
])

const setParent = (value: BaseSelectValue) => {
  form.parent_id = typeof value === 'number' && !excludedParentIds.value.has(value) ? value : null
}

const slugError = computed(() => {
  const slug = form.slug.trim()
  if (!isNew.value && slug === initialSlug.value && form.parent_id === initialParentId.value) return ''
  if (!slug) return 'Укажіть адресу категорії.'
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return 'Використовуйте малі латинські літери, цифри та дефіси між словами.'
  if (slug === 'goods' || (form.parent_id === null && rootRouteSlugs.has(slug))) return 'Цю адресу вже використовує магазин.'
  if (allCategories.value.some(item => item.id !== props.categoryId && item.slug === slug)) return 'Ця адреса вже належить іншій категорії.'
  return ''
})

const pathChanged = computed(() => Boolean(category.value && (
  form.slug.trim() !== initialSlug.value || form.parent_id !== initialParentId.value
)))
const redirectWarning = computed(() => {
  if (form.slug.trim() !== initialSlug.value && form.parent_id !== initialParentId.value) {
    return 'Зміняться адреса та місце категорії в дереві. Перенаправлення зі старої сторінки потрібно буде перевірити в розділі «Перенаправлення».'
  }
  if (form.slug.trim() !== initialSlug.value) {
    return 'Зміниться адреса категорії. Перенаправлення зі старої сторінки потрібно буде перевірити в розділі «Перенаправлення».'
  }
  return 'Зміниться адреса сторінки через переміщення в дереві. Перенаправлення зі старої сторінки потрібно буде перевірити в розділі «Перенаправлення».'
})

const requestedReturn = typeof route.query.returnTo === 'string' ? route.query.returnTo : '/categories'
const returnTo = computed(() => /^\/categories(?:[/?#]|$)/.test(requestedReturn) && !requestedReturn.startsWith('//')
  ? requestedReturn
  : '/categories')
const retryLoad = async () => {
  await Promise.all([refresh(), refreshTree()])
}

const buildPayload = (): CategoryPayload => ({
  name: form.name.trim(),
  name_en: form.name_en.trim() || null,
  slug: form.slug.trim(),
  description: form.description.trim() || null,
  description_en: form.description_en.trim() || null,
  parent_id: form.parent_id,
  is_active: form.is_active,
  seo_title: form.seo_title.trim() || null,
  seo_description: form.seo_description.trim() || null,
  is_indexable: form.is_indexable,
})

const save = async () => {
  if (saving.value || !catalogEditable.value || !form.name.trim() || slugError.value) return
  saving.value = true
  try {
    const saved = isNew.value
      ? await api.createCategory(buildPayload())
      : await api.updateCategory(props.categoryId!, buildPayload())
    syncCategory(saved)
    toast.success(isNew.value ? 'Категорію створено.' : 'Зміни категорії збережено.')
    await Promise.all([refresh(), refreshTree()])
    if (isNew.value) {
      await router.replace({ path: `/categories/${saved.id}/edit`, query: { returnTo: returnTo.value } })
    }
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, isNew.value ? 'Не вдалося створити категорію.' : 'Не вдалося зберегти зміни категорії.'))
  }
  finally {
    saving.value = false
    confirmPathChange.value = false
  }
}

const requestSave = () => {
  if (!dirty.value || saving.value || slugError.value || !form.name.trim()) return
  if (pathChanged.value) {
    confirmPathChange.value = true
    return
  }
  void save()
}

onBeforeRouteLeave(() => {
  if (!dirty.value || saving.value) return
  return window.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
})
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <NuxtLink :to="returnTo" class="text-sm font-medium text-ui-primary hover:underline">← До категорій</NuxtLink>
        <h1 class="mt-3 text-2xl font-semibold text-slate-900">{{ isNew ? 'Створити категорію' : category?.name || 'Редагувати категорію' }}</h1>
      </div>
      <BaseBadge v-if="category" :tone="category.is_active ? 'success' : 'neutral'">
        {{ category.is_active ? 'Показана' : 'Прихована' }}
      </BaseBadge>
    </header>

    <div v-if="pending || treePending" role="status" class="text-sm text-ui-muted">Завантажуємо категорію…</div>
    <div v-else-if="error || treeError || (!isNew && !category)" role="alert" class="space-y-3 text-sm text-red-700">
      <p>Не вдалося завантажити категорію або список батьківських категорій.</p>
      <BaseButton variant="neutral" size="lg" :loading="pending || treePending" @click="retryLoad">Спробувати ще раз</BaseButton>
    </div>

    <form v-else-if="catalogEditable" class="space-y-6" @submit.prevent="requestSave">
      <section class="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Основні дані</h2>
          <p class="mt-1 text-sm text-slate-600">Назва українською є основною. Назви й описи англійською можна додати окремо.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseInput v-model="form.name" label="Назва українською" required maxlength="255" />
          <BaseInput v-model="form.name_en" label="Назва англійською (необов’язково)" maxlength="255" />
          <div class="space-y-2">
            <div class="flex flex-wrap items-end justify-between gap-2">
              <BaseInput
                v-model="form.slug"
                class="min-w-0 flex-1"
                label="Адреса категорії"
                hint="Частина посилання на сторінку категорії."
                :error="form.name.trim() || form.slug.trim() ? slugError : ''"
                maxlength="255"
                required
                @update:model-value="autoSlug = false"
              />
              <BaseButton type="button" variant="secondary" size="lg" class="mb-1" @click="generateSlug">
                <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
                Створити з назви
              </BaseButton>
            </div>
            <p v-if="!isNew" class="text-xs text-ui-muted">Під час перейменування адреса не змінюється автоматично.</p>
          </div>
          <BaseSearchableSelect
            :model-value="form.parent_id"
            :options="parentOptions"
            label="Батьківська категорія"
            search-label="Знайти батьківську категорію"
            search-placeholder="Пошук за назвою"
            placeholder="Коренева категорія"
            @update:model-value="setParent"
          />
          <BaseTextarea v-model="form.description" label="Опис українською" rows="4" />
          <BaseTextarea v-model="form.description_en" label="Опис англійською (необов’язково)" rows="4" />
        </div>
        <BaseToggle v-model="form.is_active" label="Показувати категорію в магазині" />
      </section>

      <section class="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Вигляд у пошуку</h2>
          <p class="mt-1 text-sm text-slate-600">Якщо поля не заповнені, сторінка використовує назву та опис категорії.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <BaseInput
            v-model="form.seo_title"
            label="Заголовок для пошуку"
            hint="Стислий заголовок із назвою категорії. У видачі довгий текст може обрізатися."
            maxlength="255"
          />
          <BaseTextarea
            v-model="form.seo_description"
            label="Опис для пошуку"
            hint="Одне-два речення про асортимент або критерії вибору."
            rows="3"
            maxlength="500"
          />
        </div>
        <BaseToggle v-model="form.is_indexable" label="Дозволити індексацію пошуковими системами" />
      </section>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-ui-muted" aria-live="polite">
          {{ dirty ? 'Є незбережені зміни' : 'Усі зміни збережено' }}
        </p>
        <BaseButton type="submit" variant="primary" size="lg" :loading="saving" :disabled="!dirty || !form.name.trim() || Boolean(slugError)">
          {{ isNew ? 'Створити категорію' : 'Зберегти зміни' }}
        </BaseButton>
      </div>
    </form>
  </div>

  <ConfirmActionModal
    v-model="confirmPathChange"
    title="Змінити адресу або місце категорії?"
    :message="redirectWarning"
    confirm-label="Зберегти зміни"
    :pending="saving"
    @confirm="save"
  />
</template>
