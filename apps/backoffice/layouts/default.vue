<script setup lang="ts">
const auth = useAuthStore()
const sidebarCollapsed = ref(false)
const attention = useAttentionStore()
const refreshAttention = () => { if (document.visibilityState === 'visible') void attention.refreshCount() }
onMounted(() => {
  void attention.refreshCount()
  window.addEventListener('focus', refreshAttention)
  document.addEventListener('visibilitychange', refreshAttention)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshAttention)
  document.removeEventListener('visibilitychange', refreshAttention)
})
watch(() => attention.available, available => { if (available) void attention.refreshCount() })
const shellReady = computed(() => Boolean(auth.initialized && auth.isAuthenticated && auth.user))
</script>

<template>
  <div v-if="shellReady" class="min-h-screen min-w-0 max-md:has-[.receipt-docked]:min-h-dvh">
    <div class="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.08),transparent_28rem)]" />
    <div
      class="relative grid min-h-screen min-w-0 grid-cols-1 grid-rows-[auto_1fr] max-md:has-[.receipt-docked]:min-h-0 max-md:has-[.receipt-docked]:h-dvh transition-[grid-template-columns] duration-200 xl:grid-rows-[minmax(0,1fr)]"
      :class="sidebarCollapsed ? 'xl:grid-cols-[5.5rem_minmax(0,1fr)]' : 'xl:grid-cols-[18rem_minmax(0,1fr)]'"
    >
      <AppSidebar v-model:collapsed="sidebarCollapsed" />
      <main class="min-w-0 overflow-y-auto has-[.receipt-sticky]:overflow-visible max-md:has-[.receipt-docked]:min-h-0 max-md:has-[.receipt-docked]:pb-[max(1rem,env(safe-area-inset-bottom))] px-1 pt-4 pb-28 sm:pt-6 xl:px-2 xl:py-7">
        <div class="mx-auto w-full min-w-0 max-w-[1680px] max-md:has-[.receipt-docked]:h-full">
          <slot />
        </div>
      </main>
    </div>
  </div>
</template>
