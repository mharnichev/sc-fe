<script setup lang="ts">
import { BellIcon } from '@heroicons/vue/24/outline'
const attention = useAttentionStore()
const modal = useModal()
function open(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  void modal.open('attention.list', {})
}
</script>

<template>
  <BaseButton v-if="attention.available" variant="icon" class="relative shrink-0" aria-haspopup="dialog"
    :aria-label="`Внутрішні сповіщення: ${attention.unread} непрочитаних`" @click="open">
    <BellIcon class="h-5 w-5" aria-hidden="true" />
    <span v-if="attention.unread" class="absolute -right-1 -top-1 min-w-5 rounded-full bg-[var(--bo-action)] px-1 text-center text-xs font-semibold text-[var(--bo-on-action)]" aria-hidden="true">{{ attention.unread > 99 ? '99+' : attention.unread }}</span>
  </BaseButton>
</template>
