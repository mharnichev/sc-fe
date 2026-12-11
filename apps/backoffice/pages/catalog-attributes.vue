<script setup lang="ts">
import { ChevronRightIcon, PencilSquareIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { CatalogAttribute, CatalogAttributeValue } from '~/composables/useBackofficeApi'
import type { CatalogAttributeModalResult } from '~/types/catalogAttribute'
import { canManageCatalog } from '~/utils/catalogAccess'

const api = useBackofficeApi()
const auth = useAuthStore()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const catalogEditable = computed(() => canManageCatalog(auth.user))
const { data, pending, error, refresh } = await useAsyncData(
  'backoffice-catalog-attributes',
  () => api.getCatalogAttributes(),
)
const attributes = computed(() => data.value ?? [])
const search = ref('')
const searchTerm = computed(() => search.value.trim().toLocaleLowerCase('uk-UA'))
const filteredAttributes = computed(() => {
  const term = searchTerm.value
  return attributes.value.flatMap(attribute => {
    if (!term || `${attribute.name} ${attribute.slug}`.toLocaleLowerCase('uk-UA').includes(term)) {
      return [{ attribute, values: attribute.values, matchedValue: false }]
    }

    const values = attribute.values.filter(value =>
      `${value.name} ${value.slug}`.toLocaleLowerCase('uk-UA').includes(term),
    )
    return values.length ? [{ attribute, values, matchedValue: true }] : []
  })
})

const expandedAttributes = ref(new Map<number, boolean>())
watch(searchTerm, () => expandedAttributes.value.clear())
const isExpanded = (id: number, matchedValue: boolean) => expandedAttributes.value.get(id) ?? matchedValue
const toggleValues = (id: number, matchedValue: boolean) => {
  expandedAttributes.value.set(id, !isExpanded(id, matchedValue))
}

const pendingAttributeIds = ref<Set<number>>(new Set())
const setAttributePending = (id: number, isPending: boolean) => {
  const next = new Set(pendingAttributeIds.value)
  if (isPending) next.add(id)
  else next.delete(id)
  pendingAttributeIds.value = next
}

const updateFilterability = async (attribute: CatalogAttribute, event: Event) => {
  const checkbox = event.target as HTMLInputElement
  const nextValue = checkbox.checked
  checkbox.checked = attribute.is_filterable
  if (!catalogEditable.value || pendingAttributeIds.value.has(attribute.id)) return

  setAttributePending(attribute.id, true)
  try {
    await api.updateCatalogAttribute(attribute.id, {
      name: attribute.name,
      is_filterable: nextValue,
    })
    await refresh()
    toast.success(nextValue ? 'Атрибут показуватиметься у фільтрах.' : 'Атрибут буде окремою характеристикою.')
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося змінити показ атрибуту у фільтрах.'))
  }
  finally {
    setAttributePending(attribute.id, false)
  }
}

const modalOpen = ref(false)
const modalMode = ref<'attribute' | 'value'>('attribute')
const modalAttribute = ref<CatalogAttribute | null>(null)
const modalValue = ref<CatalogAttributeValue | null>(null)
const modalDefaultName = ref('')

const openCreateAttribute = () => {
  modalMode.value = 'attribute'
  modalAttribute.value = null
  modalValue.value = null
  modalDefaultName.value = ''
  modalOpen.value = true
}

const openEditAttribute = (attribute: CatalogAttribute) => {
  modalMode.value = 'attribute'
  modalAttribute.value = attribute
  modalValue.value = null
  modalDefaultName.value = attribute.name
  modalOpen.value = true
}

const openCreateValue = (attribute: CatalogAttribute) => {
  modalMode.value = 'value'
  modalAttribute.value = attribute
  modalValue.value = null
  modalDefaultName.value = ''
  modalOpen.value = true
}

const openEditValue = (attribute: CatalogAttribute, value: CatalogAttributeValue) => {
  modalMode.value = 'value'
  modalAttribute.value = attribute
  modalValue.value = value
  modalDefaultName.value = value.name
  modalOpen.value = true
}

const handleModalSaved = async (result: CatalogAttributeModalResult) => {
  await refresh()
  const attribute = attributes.value.find(item => item.id === result.attributeId)
  if (attribute && !filteredAttributes.value.some(row => row.attribute.id === attribute.id)) {
    search.value = attribute.name
    await nextTick()
  }
  expandedAttributes.value.set(result.attributeId, true)
  toast.success(result.kind === 'attribute'
    ? 'Атрибут збережено.'
    : 'Значення збережено.')
}
</script>

<template>
  <main class="mx-auto max-w-5xl space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-xs font-medium uppercase tracking-wide text-ui-muted">Каталог магазину</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary">Атрибути товарів</h1>
        <p class="mt-1 max-w-2xl text-sm text-ui-secondary">
          Керуйте характеристиками та значеннями, які можна призначати товарам.
        </p>
      </div>
      <BaseButton
        v-if="catalogEditable"
        type="button"
        variant="primary"
        class="!min-h-11 gap-2"
        @click="openCreateAttribute"
      >
        <PlusIcon class="h-4 w-4" aria-hidden="true" />
        Додати атрибут
      </BaseButton>
    </header>

    <label :for="'catalog-attributes-search'" class="block max-w-xl text-xs font-medium text-ui-secondary">
      Пошук атрибутів і значень
      <input
        id="catalog-attributes-search"
        v-model="search"
        type="search"
        autocomplete="off"
        class="base-control mt-1 min-h-11 w-full px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
        placeholder="Назва або slug"
      >
    </label>

    <p v-if="pending" role="status" class="text-sm text-ui-muted">Завантаження атрибутів…</p>
    <div v-else-if="error" class="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <p>Не вдалося завантажити атрибути каталогу.</p>
      <BaseButton type="button" variant="secondary" class="!min-h-11" @click="refresh()">Спробувати ще раз</BaseButton>
    </div>
    <ul v-else-if="filteredAttributes.length" class="divide-y divide-ui overflow-hidden rounded-xl border border-ui bg-ui-surface">
      <li v-for="{ attribute, values, matchedValue } in filteredAttributes" :key="attribute.id" class="min-w-0 p-3 sm:px-4">
        <div class="flex min-w-0 items-start gap-2">
          <h2 class="min-w-0 flex-1">
            <button
              type="button"
              class="flex min-h-11 w-full min-w-0 items-start gap-2 rounded-md py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
              :aria-expanded="isExpanded(attribute.id, matchedValue)"
              :aria-controls="isExpanded(attribute.id, matchedValue) ? `catalog-attribute-values-${attribute.id}` : undefined"
              @click="toggleValues(attribute.id, matchedValue)"
            >
              <ChevronRightIcon
                class="mt-1 size-4 shrink-0 text-ui-muted transition-transform"
                :class="{ 'rotate-90': isExpanded(attribute.id, matchedValue) }"
                aria-hidden="true"
              />
              <span class="min-w-0">
                <span class="block text-sm font-semibold text-ui-primary [overflow-wrap:anywhere]">{{ attribute.name }}</span>
                <span class="mt-0.5 block text-xs text-ui-muted [overflow-wrap:anywhere]">
                  {{ attribute.slug }}
                  <span aria-hidden="true"> · </span>
                  Значень {{ attribute.values.length }}
                  <template v-if="attribute.is_filterable"> · У фільтрах</template>
                </span>
              </span>
            </button>
          </h2>
          <BaseButton
            v-if="catalogEditable"
            type="button"
            variant="secondary"
            size="sm"
            class="!min-h-11 min-w-11 shrink-0 gap-1.5"
            :aria-label="`Редагувати атрибут ${attribute.name}`"
            :title="`Редагувати атрибут ${attribute.name}`"
            @click="openEditAttribute(attribute)"
          >
            <PencilSquareIcon class="h-4 w-4" aria-hidden="true" />
            <span class="sr-only sm:not-sr-only">Редагувати</span>
          </BaseButton>
        </div>

        <section
          v-if="isExpanded(attribute.id, matchedValue)"
          :id="`catalog-attribute-values-${attribute.id}`"
          class="mt-2 border-t border-ui pt-2"
        >
          <label class="flex min-h-11 flex-wrap items-center gap-2 text-sm text-ui-primary">
            <input
              type="checkbox"
              :checked="attribute.is_filterable"
              :disabled="!catalogEditable || pendingAttributeIds.has(attribute.id)"
              class="h-4 w-4 shrink-0 rounded border-ui text-cyan-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:opacity-60"
              @change="updateFilterability(attribute, $event)"
            >
            <span>Показувати у фільтрах</span>
            <span v-if="pendingAttributeIds.has(attribute.id)" role="status" class="text-xs text-ui-muted">Збереження…</span>
          </label>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-semibold text-ui-primary">Значення <span class="font-normal text-ui-muted">({{ attribute.values.length }})</span></h3>
            <BaseButton
              v-if="catalogEditable"
              type="button"
              variant="secondary"
              size="sm"
              class="!min-h-11 gap-1.5"
              @click="openCreateValue(attribute)"
            >
              <PlusIcon class="h-4 w-4" aria-hidden="true" />
              Додати значення
            </BaseButton>
          </div>
          <ul
            v-if="values.length"
            :tabindex="values.length > 6 ? 0 : undefined"
            :aria-label="`Значення атрибута ${attribute.name}`"
            class="mt-2 max-h-80 divide-y divide-ui-subtle overflow-y-auto overscroll-contain rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          >
            <li v-for="value in values" :key="value.id" class="flex min-h-12 items-center justify-between gap-3 py-1.5">
              <div class="min-w-0">
                <p class="text-sm text-ui-primary [overflow-wrap:anywhere]">{{ value.name }}</p>
                <p class="text-xs text-ui-muted [overflow-wrap:anywhere]">{{ value.slug }}</p>
              </div>
              <BaseButton
                v-if="catalogEditable"
                type="button"
                variant="secondary"
                size="sm"
                class="!min-h-11 min-w-11 shrink-0 gap-1.5"
                :aria-label="`Редагувати значення ${value.name} в атрибуті ${attribute.name}`"
                :title="`Редагувати значення ${value.name}`"
                @click="openEditValue(attribute, value)"
              >
                <PencilSquareIcon class="h-4 w-4" aria-hidden="true" />
                <span class="sr-only sm:not-sr-only">Редагувати</span>
              </BaseButton>
            </li>
          </ul>
          <p v-else class="mt-2 rounded-lg bg-ui-subtle px-3 py-2 text-xs text-ui-muted">
            Значень ще немає.
          </p>
        </section>
      </li>
    </ul>
    <p v-else class="rounded-xl border border-dashed border-ui px-4 py-8 text-center text-sm text-ui-muted">
      {{ search.trim() ? 'За цим пошуком нічого не знайдено.' : 'Атрибутів ще немає.' }}
    </p>
  </main>

  <CatalogAttributeFormModal
    v-model="modalOpen"
    :mode="modalMode"
    :attribute="modalAttribute"
    :value="modalValue"
    :default-name="modalDefaultName"
    @saved="handleModalSaved"
  />
</template>
