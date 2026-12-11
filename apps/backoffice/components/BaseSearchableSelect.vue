<script setup lang="ts">
import type { BaseSelectOption, BaseSelectValue } from './BaseSelect.vue'

const props = withDefaults(defineProps<{
  modelValue?: BaseSelectValue
  options: BaseSelectOption[]
  label: string
  searchLabel: string
  searchPlaceholder?: string
  placeholder?: string
  disabled?: boolean
}>(), {
  searchPlaceholder: 'Пошук',
  placeholder: 'Оберіть значення',
})

const emit = defineEmits<{
  'update:modelValue': [value: BaseSelectValue]
}>()

const search = ref('')
const filteredOptions = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('uk-UA')
  if (!query) return props.options
  const matching = props.options.filter(option => option.label.toLocaleLowerCase('uk-UA').includes(query))
  const selected = props.options.find(option => String(option.value) === String(props.modelValue ?? ''))
  return selected && !matching.some(option => String(option.value) === String(selected.value))
    ? [selected, ...matching]
    : matching
})
</script>

<template>
  <div class="space-y-2">
    <BaseInput
      v-model="search"
      type="search"
      :label="searchLabel"
      :placeholder="searchPlaceholder"
      :disabled="disabled"
      autocomplete="off"
    />
    <BaseSelect
      :model-value="modelValue"
      :options="filteredOptions"
      :aria-label="label"
      :placeholder="placeholder"
      :disabled="disabled"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
