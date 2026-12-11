<script setup lang="ts">
import type { CatalogAttribute, CatalogAttributeValue } from '~/composables/useBackofficeApi'
import type { CatalogAttributeModalResult } from '~/types/catalogAttribute'
import { catalogAddressFromName } from '~/utils/catalogAddress'

const props = withDefaults(defineProps<{
  modelValue: boolean
  mode: 'attribute' | 'value'
  attribute?: CatalogAttribute | null
  value?: CatalogAttributeValue | null
  defaultName?: string
  requireFirstValue?: boolean
}>(), {
  attribute: null,
  value: null,
  defaultName: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [result: CatalogAttributeModalResult]
}>()

const api = useBackofficeApi()
const { apiErrorMessage } = useBookingFormatting()
const titleId = `catalog-attribute-modal-${useId()}-title`
const name = ref('')
const firstValueName = ref('')
const slug = ref('')
const slugTouched = ref(false)
const isFilterable = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const isEditing = computed(() => props.mode === 'attribute' ? Boolean(props.attribute) : Boolean(props.value))
const isCreatingAttribute = computed(() => props.mode === 'attribute' && !isEditing.value)
const focusFirstValue = computed(() => isCreatingAttribute.value && props.requireFirstValue && Boolean(props.defaultName.trim()))
const canSave = computed(() => Boolean(name.value.trim()) && (
  !isCreatingAttribute.value || !props.requireFirstValue || Boolean(firstValueName.value.trim())
))
const title = computed(() => {
  if (props.mode === 'attribute') return isEditing.value ? 'Редагувати атрибут' : 'Додати атрибут'
  return isEditing.value ? 'Редагувати значення' : 'Додати значення'
})

watch(name, value => {
  if (props.mode === 'attribute' && !slugTouched.value && !isEditing.value) {
    slug.value = catalogAddressFromName(value)
  }
})

watch(() => props.modelValue, open => {
  if (!open) return
  name.value = props.mode === 'attribute'
    ? props.attribute?.name ?? props.defaultName
    : props.value?.name ?? props.defaultName
  slug.value = props.mode === 'attribute'
    ? props.attribute?.slug ?? catalogAddressFromName(name.value)
    : props.value?.slug ?? ''
  slugTouched.value = false
  firstValueName.value = ''
  isFilterable.value = props.attribute?.is_filterable ?? false
  errorMessage.value = ''
})

const save = async () => {
  if (!canSave.value || saving.value) return
  saving.value = true
  errorMessage.value = ''

  try {
    const cleanName = name.value.trim()
    if (props.mode === 'attribute') {
      const cleanFirstValue = firstValueName.value.trim()
      const saved = props.attribute
        ? await api.updateCatalogAttribute(props.attribute.id, {
            name: cleanName,
            is_filterable: isFilterable.value,
          })
        : await api.createCatalogAttribute({
            name: cleanName,
            slug: slug.value.trim() || undefined,
            is_filterable: isFilterable.value,
            initial_value: cleanFirstValue ? { name: cleanFirstValue } : undefined,
          })
      emit('saved', { kind: 'attribute', attributeId: saved.id, valueId: cleanFirstValue ? saved.values[0]?.id : undefined })
    }
    else {
      if (!props.attribute) return
      const saved = props.value
        ? await api.updateCatalogAttributeValue(props.attribute.id, props.value.id, { name: cleanName })
        : await api.createCatalogAttributeValue(props.attribute.id, {
            name: cleanName,
            slug: slug.value.trim() || undefined,
          })
      emit('saved', { kind: 'value', attributeId: props.attribute.id, valueId: saved.id })
    }

    emit('update:modelValue', false)
  }
  catch (cause) {
    errorMessage.value = apiErrorMessage(cause, 'Не вдалося зберегти зміни.')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    compact
    max-width-class="max-w-lg"
    :aria-labelledby="titleId"
    :close-on-backdrop="!saving"
    :close-on-escape="!saving"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #head>
      <h2 :id="titleId" class="text-lg font-semibold text-ui-primary">{{ title }}</h2>
    </template>
    <template #body>
      <form class="min-w-0 space-y-4" @submit.stop.prevent="save">
        <p v-if="mode === 'value' && attribute" class="text-sm text-ui-secondary [overflow-wrap:anywhere]">
          {{ attribute.name }}
        </p>
        <BaseInput
          v-model="name"
          :autofocus="!focusFirstValue"
          required
          maxlength="255"
          :title="name"
          :label="mode === 'attribute' ? 'Назва атрибута' : 'Назва значення'"
          input-class="base-control min-h-11 min-w-0 w-full px-3 py-2 text-sm"
        />
        <BaseInput
          v-if="isCreatingAttribute"
          v-model="firstValueName"
          :autofocus="focusFirstValue"
          :required="requireFirstValue"
          :label="requireFirstValue ? 'Перше значення' : 'Перше значення (необов’язково)'"
          :title="firstValueName"
          maxlength="255"
          input-class="base-control min-h-11 min-w-0 w-full px-3 py-2 text-sm"
        />
        <BaseInput
          v-if="!isEditing"
          v-model="slug"
          label="Адреса (slug)"
          placeholder="Створюється з назви"
          hint="Можна змінити перед створенням. Після створення адреса залишиться сталою."
          maxlength="255"
          :title="slug"
          input-class="base-control min-h-11 min-w-0 w-full px-3 py-2 text-sm"
          @update:model-value="slugTouched = true"
        />
        <p v-else class="text-xs text-ui-muted [overflow-wrap:anywhere]">
          Стала адреса <code>{{ mode === 'attribute' ? attribute?.slug : value?.slug }}</code>
        </p>
        <p v-if="isEditing && mode === 'value'" class="text-xs text-ui-muted">
          Нова назва відображатиметься в усіх товарах із цим значенням.
        </p>
        <label v-if="mode === 'attribute'" class="flex min-h-11 items-center gap-3 text-sm text-ui-primary">
          <input
            v-model="isFilterable"
            type="checkbox"
            class="h-4 w-4 shrink-0 rounded border-ui text-cyan-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          >
          <span>Показувати у фільтрах</span>
        </label>
        <p v-if="errorMessage" role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 [overflow-wrap:anywhere]">
          {{ errorMessage }}
        </p>
        <div class="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <BaseButton type="button" variant="secondary" size="lg" :disabled="saving" @click="emit('update:modelValue', false)">
            Скасувати
          </BaseButton>
          <BaseButton type="submit" variant="primary" size="lg" :disabled="saving || !canSave" :loading="saving">
            {{ isEditing ? 'Зберегти' : 'Створити' }}
          </BaseButton>
        </div>
      </form>
    </template>
  </BaseModal>
</template>
