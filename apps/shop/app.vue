<template>
  <div :inert="Boolean(auth.pendingPrincipalChange)" :aria-hidden="auth.pendingPrincipalChange ? 'true' : undefined">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
  <div class="app-modal-teleport" :inert="Boolean(auth.pendingPrincipalChange)" :aria-hidden="auth.pendingPrincipalChange ? 'true' : undefined" />
  <ClientOnly>
    <div :inert="Boolean(auth.pendingPrincipalChange)" :aria-hidden="auth.pendingPrincipalChange ? 'true' : undefined">
      <GlobalModals />
      <ShopToast />
    </div>
  </ClientOnly>
  <PrincipalChangeGuard />
</template>

<script setup lang="ts">
const auth = useCustomerAuthStore()
if (useRuntimeConfig().public.searchIndexingEnabled !== true) {
  useSeoMeta({ robots: 'noindex, follow' })
}
</script>
