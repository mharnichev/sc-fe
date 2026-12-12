<script setup lang="ts">
import { modalRegistry } from '~/utils/modal-registry'

const modal = useModalStore()
const router = useRouter()
const auth = useAuthStore()
watch([() => auth.user?.id, () => auth.sessionRevision, () => auth.pendingPrincipalChange], () => modal.closeAll(), { flush: 'sync' })
const toast = useBaseToastNotification()
const visibleEntries = computed(() => modal.stack.filter(entry =>
  entry.closing || !modal.stack.some(previous =>
    previous.closing && previous.key === entry.key && previous.identity === entry.identity,
  ),
))
const components = Object.fromEntries(Object.entries(modalRegistry).map(([key, load]) => [
  key,
  defineAsyncComponent<Component>({
    loader: async () => (await load()).default,
    onError(_error, _retry, fail) {
      for (const entry of modal.stack) {
        if (entry.key === key) modal.close(entry.id)
      }
      toast.error('Не вдалося завантажити вікно. Спробуйте ще раз.')
      fail()
    },
  }),
]))

watch(() => router.currentRoute.value.fullPath, () => modal.closeAll(), { flush: 'sync' })
onBeforeUnmount(modal.closeAll)
</script>

<template>
  <component
    :is="components[entry.key]"
    v-for="entry in visibleEntries"
    :key="entry.id"
    v-bind="entry.props"
    :model-value="!entry.closing"
    @vue:mounted="modal.markMounted(entry.id)"
    @after-leave="modal.finalize(entry.id)"
    @update:model-value="!$event && modal.close(entry.id)"
    @resolve="modal.resolve(entry.id, $event)"
    @progress="modal.progress(entry.id, $event)"
  />
</template>
