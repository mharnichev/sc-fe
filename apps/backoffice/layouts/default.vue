<script setup lang="ts">
const auth = useAuthStore()
const sidebarCollapsed = ref(false)
const shellReady = computed(() => Boolean(auth.initialized && auth.isAuthenticated && auth.user))
</script>

<template>
  <div v-if="shellReady" class="min-h-screen min-w-0">
    <div class="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.08),transparent_28rem)]" />
    <div
      class="relative grid min-h-screen min-w-0 grid-cols-1 grid-rows-[auto_1fr] transition-[grid-template-columns] duration-200 xl:grid-rows-[minmax(0,1fr)]"
      :class="sidebarCollapsed ? 'xl:grid-cols-[5.5rem_minmax(0,1fr)]' : 'xl:grid-cols-[18rem_minmax(0,1fr)]'"
    >
      <AppSidebar v-model:collapsed="sidebarCollapsed" />
      <main class="min-w-0 overflow-y-auto px-1 pt-4 pb-28 sm:pt-6 xl:px-2 xl:py-7">
        <div class="mx-auto w-full min-w-0 max-w-[1680px]">
          <slot />
        </div>
      </main>
    </div>
  </div>
</template>
