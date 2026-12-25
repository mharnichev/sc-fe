<script setup lang="ts">
import { CubeIcon } from '@heroicons/vue/24/outline'
import type { ProductDetailsInput } from '../utils/modal-registry'

const props = defineProps<ProductDetailsInput & { thumbnail?: boolean }>()
const modal = useModal()
const assetUrl = useAssetUrl()
const failed = ref('')
const photo = computed(() => assetUrl(props.image))
let lifetime: AbortController | undefined
watch(() => props.productId, () => lifetime?.abort())
onScopeDispose(() => lifetime?.abort())
async function open() {
  if (lifetime) return
  lifetime = new AbortController()
  const { productId, name, product, sale, period, image, photoIndex } = props
  try {
    await modal.open('product.details', { productId, name, product, sale, period, image, photoIndex }, { signal: lifetime.signal })
  } finally {
    lifetime = undefined
  }
}
</script>

<template>
  <BaseButton v-if="productId" variant="unstyled" aria-haspopup="dialog"
    :class="$slots.default ? undefined : 'inline-flex min-w-0 max-w-full items-center gap-2 text-left font-medium text-ui-accent hover:underline focus-visible:underline'"
    @click.stop="open">
    <slot>
      <span v-if="thumbnail" class="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-ui bg-ui-subtle">
        <img v-if="photo && photo !== failed" :src="photo" alt="" loading="lazy" class="size-full bg-ui-surface object-contain p-1" @error="failed = photo || ''" />
        <CubeIcon v-else class="size-5 text-ui-secondary" />
      </span>
      <span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{{ name }}</span>
    </slot>
  </BaseButton>
  <span v-else>{{ name }}</span>
</template>
