<script setup lang="ts">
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
    <BaseToastNotification />
  </div>
  <PrincipalChangeGuard />
</template>
