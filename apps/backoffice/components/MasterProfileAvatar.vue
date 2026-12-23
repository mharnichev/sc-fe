<script setup lang="ts">
import { initials } from '@shared-utils'
import type { Master } from '~/composables/useBackofficeApi'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  showName?: boolean
  masterId: number
  name: string
  avatarUrl?: string | null
  master?: Master | null
  metrics?: { revenue: string, visits: string }
}>()

const { getPublicMasters } = useBackofficeApi()
const assetUrl = useAssetUrl()
const pending = ref(false)
const failedAvatar = ref('')
const fetchedMaster = ref<Master>()
const profile = computed(() => props.master?.id === props.masterId ? props.master
  : fetchedMaster.value?.id === props.masterId ? fetchedMaster.value : undefined)
const avatar = computed(() => {
  const master = profile.value
  return props.avatarUrl || assetUrl(master?.avatar || master?.avatar_url || master?.photo || master?.photo_url)
})
const showAvatar = computed(() => Boolean(avatar.value && failedAvatar.value !== avatar.value))
const modal = useModal()
const lifetime = new AbortController()
onScopeDispose(() => lifetime.abort())

const openProfile = async () => {
  const id = props.masterId
  void modal.open('master.profile', {
    masterId: id,
    name: props.name,
    get master() { return profile.value },
    get avatarUrl() { return showAvatar.value ? avatar.value : undefined },
    get pending() { return pending.value },
    get metrics() { return props.metrics },
  }, { signal: lifetime.signal })
  if (profile.value || pending.value) return
  pending.value = true
  try {
    const masters = await getPublicMasters()
    if (id === props.masterId) fetchedMaster.value = masters.find(master => master.id === id)
  } catch {
    if (id === props.masterId) fetchedMaster.value = undefined
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <BaseButton variant="unstyled"
    v-bind="$attrs"
    type="button"
    :class="showName ? 'min-h-11' : 'h-9 w-9'"
    class="inline-flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    :aria-label="`Інформація про майстра: ${name}`"
    aria-haspopup="dialog"
    @click.stop="openProfile"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <span :class="showName ? 'h-9 w-9' : 'h-full w-full'" class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-ui bg-ui-subtle text-xs font-semibold text-ui-accent">
      <img v-if="showAvatar" :src="avatar" alt="" class="h-full w-full object-cover" loading="lazy" @error="failedAvatar = avatar || ''" />
      <slot v-else name="fallback"><span aria-hidden="true">{{ initials(name) || 'SC' }}</span></slot>
    </span>
    <span v-if="showName" class="text-left">{{ name }}</span>
  </BaseButton>
</template>
