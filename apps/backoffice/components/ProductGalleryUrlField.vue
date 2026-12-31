<script setup lang="ts">
interface ProductGalleryUrlFieldProps {
  modelValue: string
  position: number
  inputClass: string
}

type ProductGalleryUrlFieldEmits = {
  'update:modelValue': [value: string]
  remove: []
}

defineProps<ProductGalleryUrlFieldProps>()
const emit = defineEmits<ProductGalleryUrlFieldEmits>()

const updateModelValue = (value: string | number | null) => {
  if (typeof value === 'string') emit('update:modelValue', value)
}
</script>

<template>
  <div class="grid gap-2 sm:grid-cols-[1fr_auto]">
    <BaseInput
      :model-value="modelValue"
      :label="`Зображення ${position}`"
      type="url"
      placeholder="https://cdn.example.com/product.webp"
      :input-class="inputClass"
      @update:model-value="updateModelValue"
    />
    <BaseButton variant="ghost"
      type="button"
      class="!p-0 inline-flex h-10 w-10 sm:mt-6 items-center justify-center rounded-full border border-ui-danger text-ui-danger transition hover:bg-ui-hover"
      aria-label="Видалити зображення з галереї"
      title="Видалити"
      @click="emit('remove')"
    >
      <TrashIcon class="h-4 w-4" aria-hidden="true" />
    </BaseButton>
  </div>
</template>
