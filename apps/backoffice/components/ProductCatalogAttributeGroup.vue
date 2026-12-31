<script setup lang="ts">
import { PencilSquareIcon, PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { CatalogAttribute, CatalogAttributeValue } from '~/composables/useBackofficeApi'

const props = defineProps<{
  attribute: CatalogAttribute
  inputId: string
  modelValue: number[]
}>()

const emit = defineEmits<{
  'update:modelValue': [ids: number[]]
  editAttribute: [attribute: CatalogAttribute]
  editValue: [value: CatalogAttributeValue]
  createValue: [query: string]
}>()

const idPrefix = `catalog-value-${useId()}`
const search = ref('')
const searchInput = useTemplateRef<HTMLInputElement>('searchInput')
const open = ref(false)
const activeIndex = ref(-1)
const selectedValues = computed(() => props.attribute.values.filter(value => props.modelValue.includes(value.id)))
const options = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('uk-UA')
  return props.attribute.values.filter(value =>
    !props.modelValue.includes(value.id)
    && (!term || `${value.name} ${value.slug}`.toLocaleLowerCase('uk-UA').includes(term)),
  )
})
const exactValueExists = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('uk-UA')
  return props.attribute.values.some(value => value.name.toLocaleLowerCase('uk-UA') === term || value.slug === term)
})
const canCreateValue = computed(() => Boolean(search.value.trim()) && !exactValueExists.value)
const optionCount = computed(() => options.value.length + (canCreateValue.value ? 1 : 0))
const showOptions = computed(() => open.value && optionCount.value > 0)
const { opensUp, maxHeight } = useCatalogPickerPopup(searchInput, showOptions)
const listId = `${idPrefix}-options`

watch(() => selectedValues.value.length, (count, previousCount) => {
  if (count <= previousCount) return
  search.value = ''
  open.value = false
  activeIndex.value = -1
})

watch(activeIndex, async (index) => {
  if (index < 0 || !open.value) return
  await nextTick()
  document.getElementById(`${listId}-option-${index}`)?.scrollIntoView({ block: 'nearest' })
})

const selectValue = (value: CatalogAttributeValue) => {
  emit('update:modelValue', [...new Set([...props.modelValue, value.id])])
  search.value = ''
  open.value = false
  activeIndex.value = -1
}

const removeValue = (valueId: number) => {
  emit('update:modelValue', props.modelValue.filter(id => id !== valueId))
}

const onSearchKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    open.value = true
    if (!optionCount.value) return
    const direction = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = activeIndex.value < 0
      ? (direction > 0 ? 0 : optionCount.value - 1)
      : (activeIndex.value + direction + optionCount.value) % optionCount.value
    return
  }

  if (event.key === 'Escape') {
    if (showOptions.value) event.preventDefault()
    open.value = false
    activeIndex.value = -1
    return
  }

  if (event.key !== 'Enter') return
  event.preventDefault()
  if (activeIndex.value >= 0 && activeIndex.value < options.value.length) {
    selectValue(options.value[activeIndex.value]!)
  }
  else if (activeIndex.value === options.value.length && canCreateValue.value) {
    emit('createValue', search.value.trim())
    open.value = false
  }
  else if (options.value.length === 1) {
    selectValue(options.value[0]!)
  }
  else if (options.value.length === 0 && canCreateValue.value) {
    emit('createValue', search.value.trim())
    open.value = false
  }
}
</script>

<template>
  <section class="min-w-0 rounded-xl border border-ui p-3">
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <h5 class="text-sm font-semibold text-ui-primary [overflow-wrap:anywhere]">{{ attribute.name }}</h5>
        <p class="mt-0.5 min-w-0 text-xs text-ui-muted [overflow-wrap:anywhere]">
          {{ attribute.is_filterable ? 'Показувати у фільтрах' : 'Окрема характеристика' }}
          <span aria-hidden="true">·</span>
          <code>{{ attribute.slug }}</code>
        </p>
      </div>
      <BaseButton
        type="button"
        variant="secondary"
        size="sm"
        class="!min-h-11 min-w-11 shrink-0 gap-1.5 px-2.5"
        :aria-label="`Редагувати атрибут ${attribute.name}`"
        :title="`Редагувати атрибут ${attribute.name}`"
        @click="emit('editAttribute', attribute)"
      >
        <PencilSquareIcon class="h-4 w-4" aria-hidden="true" />
        <span class="sr-only sm:not-sr-only">Атрибут</span>
      </BaseButton>
    </div>

    <ul v-if="selectedValues.length" class="mt-3 flex flex-wrap gap-2" aria-label="Призначені значення">
      <li v-for="value in selectedValues" :key="value.id" class="flex min-h-11 max-w-full min-w-0 items-center gap-1 rounded-2xl bg-ui-subtle pl-3 pr-1 text-sm text-ui-primary">
        <span class="min-w-0 flex-1 py-1 [overflow-wrap:anywhere]">{{ value.name }}</span>
        <BaseButton variant="ghost"
          type="button"
          class="!p-0 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-ui-muted transition hover:bg-ui-hover hover:text-ui-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--bo-focus-border)]"
          :aria-label="`Редагувати значення ${value.name}`"
          :title="`Редагувати значення ${value.name}`"
          @click="emit('editValue', value)"
        >
          <PencilSquareIcon class="h-4 w-4" aria-hidden="true" />
        </BaseButton>
        <BaseButton variant="ghost"
          type="button"
          class="!p-0 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-ui-muted transition hover:bg-ui-hover hover:text-ui-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--bo-focus-border)]"
          :aria-label="`Вилучити значення ${value.name} з товару`"
          :title="`Вилучити ${value.name}`"
          @click="removeValue(value.id)"
        >
          <XMarkIcon class="h-4 w-4" aria-hidden="true" />
        </BaseButton>
      </li>
    </ul>

    <label :for="inputId" class="mt-3 block text-xs font-medium text-ui-secondary">
      Додати значення
    </label>
    <div class="relative mt-1">
      <input
        :id="inputId"
        ref="searchInput"
        v-model="search"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        :aria-expanded="showOptions"
        :aria-controls="showOptions ? listId : undefined"
        :aria-activedescendant="open && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined"
        :aria-label="`Пошук значення для ${attribute.name}`"
        autocomplete="off"
        maxlength="255"
        class="base-control min-h-11 w-full px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
        placeholder="Пошук або нове значення"
        @focus="open = true"
        @click="open = true"
        @input="open = true; activeIndex = -1"
        @blur="open = false; activeIndex = -1"
        @keydown="onSearchKeydown"
      >
      <div
        v-if="showOptions"
        :id="listId"
        role="listbox"
        :aria-label="`Значення атрибуту ${attribute.name}`"
        class="absolute inset-x-0 z-30 touch-pan-y overflow-y-auto overscroll-contain rounded-xl border border-ui bg-ui-surface p-1 shadow-xl"
        :class="opensUp ? 'bottom-full mb-1' : 'top-full mt-1'"
        :style="{ maxHeight: `${maxHeight}px` }"
      >
        <BaseButton variant="ghost"
          v-for="(value, index) in options"
          :id="`${listId}-option-${index}`"
          :key="value.id"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="activeIndex === index"
          class="flex min-h-11 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-lg px-3 py-2 text-left text-sm text-ui-primary hover:bg-ui-hover focus-visible:bg-ui-hover focus-visible:outline-none"
          :class="activeIndex === index ? 'bg-ui-subtle' : ''"
          @mousedown.prevent
          @click="selectValue(value)"
        >
          <span class="w-full min-w-0 [overflow-wrap:anywhere]">{{ value.name }}</span>
          <span class="w-full min-w-0 text-xs text-ui-muted [overflow-wrap:anywhere]">{{ value.slug }}</span>
        </BaseButton>
        <BaseButton variant="ghost"
          v-if="canCreateValue"
          :id="`${listId}-option-${options.length}`"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="activeIndex === options.length"
          class="flex min-h-11 w-full min-w-0 items-start rounded-lg px-3 py-2 text-left text-sm font-medium text-ui-accent hover:bg-ui-hover focus-visible:bg-ui-hover focus-visible:outline-none"
          :class="activeIndex === options.length ? 'bg-ui-accent-surface' : ''"
          @mousedown.prevent
          @click="emit('createValue', search.trim()); open = false"
        >
          <PlusIcon class="mr-2 mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span class="min-w-0 [overflow-wrap:anywhere]">Додати «{{ search.trim() }}»</span>
        </BaseButton>
      </div>
    </div>
  </section>
</template>
