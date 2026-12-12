<script setup lang="ts">
import GlobalModals from '~/components/modals/GlobalModals.vue'
useBackofficeTheme()
const auth = useAuthStore()
</script>

<template>
  <div id="backoffice-app-content" :inert="Boolean(auth.pendingPrincipalChange)" :aria-hidden="auth.pendingPrincipalChange ? 'true' : undefined">
    <NuxtLoadingIndicator color="var(--bo-accent)" />
    <NetworkStatus />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <GlobalModals />
    <BaseToastNotification />
  </div>
  <PrincipalChangeGuard />
</template>
