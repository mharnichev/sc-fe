<script setup lang="ts">
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { CatalogAttribute, CatalogAttributeValue } from '~/composables/useBackofficeApi'
import type { CatalogAttributeModalResult } from '~/types/catalogAttribute'

const props = defineProps<{
  modelValue: number[]
}>()

const emit = defineEmits<{
  'update:modelValue': [ids: number[]]
}>()

const api = useBackofficeApi()
const idPrefix = `product-catalog-attribute-${useId()}`
const { data: attributeData, pending, error, refresh } = await useAsyncData(
  'backoffice-product-catalog-attributes',
  () => api.getCatalogAttributes(),
)
const attributes = computed(() => attributeData.value ?? [])
const selectedValueIds = computed({
  get: () => [...new Set(props.modelValue ?? [])],
  set: (ids: number[]) => emit('update:modelValue', [...new Set(ids)]),
})
const selectedAttributeIds = computed(() => {
  const assignedIds = new Set<number>()
  for (const attribute of attributes.value) {
    if (attribute.values.some(value => selectedValueIds.value.includes(value.id))) assignedIds.add(attribute.id)
  }
  if (activeAttributeId.value !== null) assignedIds.add(activeAttributeId.value)
  return assignedIds
})
const selectedAttributes = computed(() => attributes.value.filter(attribute => selectedAttributeIds.value.has(attribute.id)))
const filterableAttributes = computed(() => selectedAttributes.value.filter(attribute => attribute.is_filterable))
const nonFilterableAttributes = computed(() => selectedAttributes.value.filter(attribute => !attribute.is_filterable))
const knownValueIds = computed(() => new Set(attributes.value.flatMap(attribute => attribute.values.map(value => value.id))))
const missingValueIds = computed(() => selectedValueIds.value.filter(id => !knownValueIds.value.has(id)))

const attributeSearch = ref('')
const attributeSearchInput = useTemplateRef<HTMLInputElement>('attributeSearchInput')
const attributeResultsOpen = ref(false)
const activeAttributeIndex = ref(-1)
const activeAttributeId = ref<number | null>(null)
const attributeOptions = computed(() => {
  const term = attributeSearch.value.trim().toLocaleLowerCase('uk-UA')
  return attributes.value.filter(attribute =>
    (term || !selectedAttributeIds.value.has(attribute.id))
    && (!term || `${attribute.name} ${attribute.slug}`.toLocaleLowerCase('uk-UA').includes(term)),
  )
})
const exactAttributeExists = computed(() => {
  const term = attributeSearch.value.trim().toLocaleLowerCase('uk-UA')
  return attributes.value.some(attribute => attribute.name.toLocaleLowerCase('uk-UA') === term || attribute.slug === term)
})
const canCreateAttribute = computed(() => Boolean(attributeSearch.value.trim()) && !exactAttributeExists.value)
const attributeOptionCount = computed(() => attributeOptions.value.length + (canCreateAttribute.value ? 1 : 0))
const showAttributeResults = computed(() => attributeResultsOpen.value && attributeOptionCount.value > 0)
const { opensUp, maxHeight } = useCatalogPickerPopup(attributeSearchInput, showAttributeResults)
const attributeListId = `${idPrefix}-attribute-options`
const modalReturnFocus = ref<HTMLElement | null>(null)
const valueSearchId = (attributeId: number) => `${idPrefix}-value-search-${attributeId}`

const rememberModalReturnFocus = () => {
  modalReturnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
}

watch(activeAttributeIndex, async (index) => {
  if (index < 0 || !attributeResultsOpen.value) return
  await nextTick()
  document.getElementById(`${attributeListId}-option-${index}`)?.scrollIntoView({ block: 'nearest' })
})

const selectAttribute = async (attribute: CatalogAttribute) => {
  activeAttributeId.value = attribute.id
  attributeSearch.value = ''
  attributeResultsOpen.value = false
  activeAttributeIndex.value = -1
  await nextTick()
  document.getElementById(valueSearchId(attribute.id))?.focus()
}

const removeUnknownValue = (valueId: number) => {
  selectedValueIds.value = selectedValueIds.value.filter(id => id !== valueId)
}

const onAttributeSearchKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    attributeResultsOpen.value = true
    if (!attributeOptionCount.value) return
    const direction = event.key === 'ArrowDown' ? 1 : -1
    activeAttributeIndex.value = activeAttributeIndex.value < 0
      ? (direction > 0 ? 0 : attributeOptionCount.value - 1)
      : (activeAttributeIndex.value + direction + attributeOptionCount.value) % attributeOptionCount.value
    return
  }

  if (event.key === 'Escape') {
    if (showAttributeResults.value) event.preventDefault()
    attributeResultsOpen.value = false
    activeAttributeIndex.value = -1
    return
  }

  if (event.key !== 'Enter') return
  event.preventDefault()
  if (activeAttributeIndex.value >= 0 && activeAttributeIndex.value < attributeOptions.value.length) {
    selectAttribute(attributeOptions.value[activeAttributeIndex.value]!)
  }
  else if (activeAttributeIndex.value === attributeOptions.value.length && canCreateAttribute.value) {
    openCreateAttribute(attributeSearch.value.trim())
  }
  else if (attributeOptions.value.length === 1) {
    selectAttribute(attributeOptions.value[0]!)
  }
  else if (attributeOptions.value.length === 0 && canCreateAttribute.value) {
    openCreateAttribute(attributeSearch.value.trim())
  }
}

const modalOpen = ref(false)
const modalMode = ref<'attribute' | 'value'>('attribute')
const modalAttribute = ref<CatalogAttribute | null>(null)
const modalValue = ref<CatalogAttributeValue | null>(null)
const modalDefaultName = ref('')

watch(modalOpen, async (isOpen) => {
  if (isOpen || !modalReturnFocus.value) return
  const target = modalReturnFocus.value
  await nextTick()
  if (target.isConnected) target.focus({ preventScroll: true })
  modalReturnFocus.value = null
})

const openCreateAttribute = (name = '') => {
  rememberModalReturnFocus()
  modalMode.value = 'attribute'
  modalAttribute.value = null
  modalValue.value = null
  modalDefaultName.value = name
  modalOpen.value = true
  attributeResultsOpen.value = false
}

const openEditAttribute = (attribute: CatalogAttribute) => {
  rememberModalReturnFocus()
  modalMode.value = 'attribute'
  modalAttribute.value = attribute
  modalValue.value = null
  modalDefaultName.value = attribute.name
  modalOpen.value = true
}

const openCreateValue = (attribute: CatalogAttribute, name = '') => {
  rememberModalReturnFocus()
  modalMode.value = 'value'
  modalAttribute.value = attribute
  modalValue.value = null
  modalDefaultName.value = name
  modalOpen.value = true
}

const openEditValue = (attribute: CatalogAttribute, value: CatalogAttributeValue) => {
  rememberModalReturnFocus()
  modalMode.value = 'value'
  modalAttribute.value = attribute
  modalValue.value = value
  modalDefaultName.value = value.name
  modalOpen.value = true
}

const handleModalSaved = async (result: CatalogAttributeModalResult) => {
  await refresh()
  if (result.kind === 'attribute') {
    activeAttributeId.value = result.attributeId
    attributeSearch.value = ''
    if (result.valueId !== undefined) selectedValueIds.value = [...selectedValueIds.value, result.valueId]
    return
  }
  selectedValueIds.value = [...selectedValueIds.value, result.valueId]
}

const activeAttribute = computed(() => attributes.value.find(attribute => attribute.id === activeAttributeId.value) ?? null)
</script>

<template>
  <section class="min-w-0 space-y-3">
    <h3 class="text-sm font-semibold text-ui-primary">Характеристики каталогу</h3>

    <div>
      <label :for="`${idPrefix}-attribute-search`" class="block text-xs font-medium text-ui-secondary">
        Додати атрибут
      </label>
      <div class="relative mt-1">
        <input
          :id="`${idPrefix}-attribute-search`"
          ref="attributeSearchInput"
          v-model="attributeSearch"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          :aria-expanded="showAttributeResults"
          :aria-controls="showAttributeResults ? attributeListId : undefined"
          :aria-activedescendant="attributeResultsOpen && activeAttributeIndex >= 0 ? `${attributeListId}-option-${activeAttributeIndex}` : undefined"
          autocomplete="off"
          maxlength="255"
          :disabled="pending"
          class="base-control min-h-11 w-full px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          placeholder="Пошук атрибуту"
          @focus="attributeResultsOpen = true"
          @click="attributeResultsOpen = true"
          @input="attributeResultsOpen = true; activeAttributeIndex = -1"
          @blur="attributeResultsOpen = false; activeAttributeIndex = -1"
          @keydown="onAttributeSearchKeydown"
        >
        <div
          v-if="showAttributeResults"
          :id="attributeListId"
          role="listbox"
          aria-label="Атрибути каталогу"
          class="absolute inset-x-0 z-30 touch-pan-y overflow-y-auto overscroll-contain rounded-xl border border-ui bg-ui-surface p-1 shadow-xl"
          :class="opensUp ? 'bottom-full mb-1' : 'top-full mt-1'"
          :style="{ maxHeight: `${maxHeight}px` }"
        >
          <button
            v-for="(attribute, index) in attributeOptions"
            :id="`${attributeListId}-option-${index}`"
            :key="attribute.id"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="activeAttributeIndex === index"
            class="flex min-h-11 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-lg px-3 py-2 text-left text-sm text-ui-primary hover:bg-ui-subtle focus-visible:bg-ui-subtle focus-visible:outline-none"
            :class="activeAttributeIndex === index ? 'bg-ui-subtle' : ''"
            @mousedown.prevent
            @click="selectAttribute(attribute)"
          >
            <span class="w-full min-w-0 [overflow-wrap:anywhere]">{{ attribute.name }}</span>
            <span class="w-full min-w-0 text-xs text-ui-muted">
              <template v-if="selectedAttributeIds.has(attribute.id)">У формі товару</template>
              <template v-else>{{ attribute.is_filterable ? 'Фільтр' : 'Інша характеристика' }}</template>
            </span>
          </button>
          <button
            v-if="canCreateAttribute"
            :id="`${attributeListId}-option-${attributeOptions.length}`"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="activeAttributeIndex === attributeOptions.length"
            class="flex min-h-11 w-full min-w-0 items-start rounded-lg px-3 py-2 text-left text-sm font-medium text-cyan-800 hover:bg-cyan-50 focus-visible:bg-cyan-50 focus-visible:outline-none"
            :class="activeAttributeIndex === attributeOptions.length ? 'bg-cyan-50' : ''"
            @mousedown.prevent
            @click="openCreateAttribute(attributeSearch.trim())"
          >
            <PlusIcon class="mr-2 mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span class="min-w-0 [overflow-wrap:anywhere]">Додати «{{ attributeSearch.trim() }}»</span>
          </button>
        </div>
      </div>
    </div>

    <p v-if="pending" role="status" class="text-xs text-ui-muted">Завантаження атрибутів…</p>
    <div v-else-if="error" class="flex flex-wrap items-center gap-2 text-xs text-rose-700">
      <p>Не вдалося завантажити атрибути каталогу.</p>
      <BaseButton type="button" variant="secondary" size="sm" class="!min-h-11" @click="refresh()">Спробувати ще раз</BaseButton>
    </div>

    <section v-if="filterableAttributes.length" class="space-y-2">
      <h4 class="text-xs font-semibold uppercase tracking-wide text-ui-secondary">Показувати у фільтрах</h4>
      <ProductCatalogAttributeGroup
        v-for="attribute in filterableAttributes"
        :key="attribute.id"
        v-model="selectedValueIds"
        :attribute="attribute"
        :input-id="valueSearchId(attribute.id)"
        @edit-attribute="openEditAttribute"
        @edit-value="openEditValue(attribute, $event)"
        @create-value="openCreateValue(attribute, $event)"
      />
    </section>

    <section v-if="nonFilterableAttributes.length" class="space-y-2">
      <h4 class="text-xs font-semibold uppercase tracking-wide text-ui-secondary">Інші характеристики</h4>
      <ProductCatalogAttributeGroup
        v-for="attribute in nonFilterableAttributes"
        :key="attribute.id"
        v-model="selectedValueIds"
        :attribute="attribute"
        :input-id="valueSearchId(attribute.id)"
        @edit-attribute="openEditAttribute"
        @edit-value="openEditValue(attribute, $event)"
        @create-value="openCreateValue(attribute, $event)"
      />
    </section>

    <ul v-if="missingValueIds.length" class="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" aria-label="Значення без запису в довіднику">
      <li v-for="valueId in missingValueIds" :key="valueId" class="flex min-h-11 items-center justify-between gap-2">
        <span>Значення #{{ valueId }} відсутнє в довіднику.</span>
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700"
          :aria-label="`Вилучити невідоме значення ${valueId}`"
          @click="removeUnknownValue(valueId)"
        >
          <XMarkIcon class="h-4 w-4" aria-hidden="true" />
        </button>
      </li>
    </ul>

    <p v-if="!selectedAttributes.length && !missingValueIds.length" class="rounded-lg bg-ui-subtle px-3 py-2 text-xs text-ui-muted">
      Для товару ще не вибрано характеристик.
    </p>
  </section>

  <CatalogAttributeFormModal
    v-model="modalOpen"
    :mode="modalMode"
    :attribute="modalAttribute"
    :value="modalValue"
    :default-name="modalDefaultName"
    :require-first-value="modalMode === 'attribute' && !modalAttribute"
    @saved="handleModalSaved"
  />
</template>
