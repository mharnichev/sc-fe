<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import type { InventoryProduct } from '~/types/inventory'
import { productDisplayImages } from '~/utils/productImages'

const props = defineProps<{ modelValue: boolean, product: InventoryProduct }>()
const emit = defineEmits<ModalEvents<'inventory.photos'>>()
const photoIndex = ref(0)
const photos = computed(() => productDisplayImages(props.product))
const assetUrl = useAssetUrl()
</script>

<template>
  <BaseModal :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" @after-leave="emit('after-leave')" style="--modal-bg: var(--bo-surface)" max-width-class="max-w-4xl" :aria-label="`Фото: ${product.name}`">
    <template #head><div class="flex items-center justify-between gap-3"><h2 class="min-w-0 break-words font-semibold">{{ product.name }}</h2><ModalCloseButton @click="emit('update:modelValue', false)" /></div></template>
    <template #body>
      <img v-if="photos[photoIndex]" :src="assetUrl(photos[photoIndex])" :alt="`${product.name} — фото ${photoIndex + 1}`" class="h-[50dvh] w-full rounded-xl object-contain">
      <p role="status" class="my-3 text-center text-sm text-ui-secondary">{{ photoIndex + 1 }} / {{ photos.length }} · Натисніть мініатюру для перегляду</p>
      <div class="flex flex-wrap justify-center gap-2"><BaseButton variant="unstyled" v-for="(photo, index) in photos" :key="photo" type="button" :aria-label="`Фото ${index + 1}`" :aria-pressed="photoIndex === index" class="rounded-xl p-1" :class="photoIndex === index ? 'bg-ui-accent text-[var(--bo-on-accent)]' : 'bg-ui-subtle'" @click="photoIndex = index"><img :src="assetUrl(photo)" alt="" class="h-16 w-16 rounded-lg object-contain" loading="lazy"></BaseButton></div>
    </template>
  </BaseModal>
</template>
