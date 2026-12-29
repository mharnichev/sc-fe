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
  <div role="status" aria-live="polite" aria-atomic="true">
    <p v-if="showSupportNotice" class="support-handoff-notice">
      {{ supportLocale === 'en' ? 'Your question has been passed to our team. Keep the chat open for a reply.' : 'Ваше запитання передано команді. Залиште чат відкритим, щоб побачити відповідь.' }}
    </p>
  </div>
</template>

<script setup lang="ts">
provideScopedModals()
const auth = useCustomerAuthStore()
if (useRuntimeConfig().public.searchIndexingEnabled !== true) {
  useSeoMeta({ robots: 'noindex, follow' })
}
const waitingForSupport = useState('support-waiting', () => false)
const { locale: supportLocale } = useShopLocale()
const showSupportNotice = ref(false)
let supportTimer: ReturnType<typeof setTimeout> | undefined
watch(waitingForSupport, (waiting) => {
  clearTimeout(supportTimer)
  showSupportNotice.value = waiting
  if (waiting) supportTimer = setTimeout(() => { showSupportNotice.value = false }, 9000)
})
onBeforeUnmount(() => clearTimeout(supportTimer))
</script>

<style scoped>
.support-handoff-notice {
  position: fixed;
  z-index: 2147483647;
  top: max(12px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  width: min(380px, calc(100vw - 32px));
  margin: 0;
  padding: 12px 16px;
  border: 1px solid #606060;
  border-radius: 8px;
  color: white;
  background: #181818;
  font-size: 15px;
  line-height: 1.4;
  pointer-events: none;
}
</style>
