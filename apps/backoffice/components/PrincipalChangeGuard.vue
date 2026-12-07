<script setup lang="ts">
import type { IsolatedBodyElementState } from '~/types/principalChange'

const auth = useAuthStore()
const checking = ref(false)
const isolatedBodyElements = new Map<HTMLElement, IsolatedBodyElementState>()
const previousFocusedElement = ref<HTMLElement | null>(null)
let bodyObserver: MutationObserver | undefined

const restoreBody = () => {
  for (const [element, previous] of isolatedBodyElements) {
    element.inert = previous.inert
    if (previous.ariaHidden === null) element.removeAttribute('aria-hidden')
    else element.setAttribute('aria-hidden', previous.ariaHidden)
  }
  isolatedBodyElements.clear()
}

const isolateBody = () => {
  if (!import.meta.client) return
  if (!auth.pendingPrincipalChange) {
    restoreBody()
    return
  }

  if (!isolatedBodyElements.size && document.activeElement instanceof HTMLElement
    && !document.activeElement.closest('.principal-change-guard')) {
    previousFocusedElement.value = document.activeElement
  }
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement) || child.classList.contains('principal-change-guard')) continue
    if (!isolatedBodyElements.has(child)) {
      isolatedBodyElements.set(child, {
        inert: child.inert,
        ariaHidden: child.getAttribute('aria-hidden'),
      })
    }
    child.inert = true
    child.setAttribute('aria-hidden', 'true')
  }
}

watch(() => Boolean(auth.pendingPrincipalChange), active => {
  if (active) isolateBody()
  else {
    restoreBody()
    void nextTick(() => {
      const target = previousFocusedElement.value
      if (target?.isConnected && !target.closest('[inert], [aria-hidden="true"]')) target.focus()
      previousFocusedElement.value = null
    })
  }
}, { flush: 'sync' })

onMounted(() => {
  bodyObserver = new MutationObserver(isolateBody)
  bodyObserver.observe(document.body, { childList: true })
  isolateBody()
})

onBeforeUnmount(() => {
  bodyObserver?.disconnect()
  restoreBody()
})

const retryCheck = async () => {
  checking.value = true
  try {
    await auth.revalidateFromAnotherTab()
  }
  catch {
    // The store keeps the page blocked and exposes a retry message.
  }
  finally {
    checking.value = false
  }
}

const acceptChange = async () => {
  checking.value = true
  try {
    const outcome = await auth.acceptPendingPrincipalChange()
    if (outcome === 'changed') {
      window.location.replace(auth.pendingPrincipalChange?.principalId === null ? '/login' : '/dashboard')
    }
  }
  finally {
    checking.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="Boolean(auth.pendingPrincipalChange)"
    :root-class="'principal-change-guard'"
    :close-on-backdrop="false"
    :close-on-escape="false"
    aria-label="Перевірка поточної сесії Soulcuts"
    max-width-class="max-w-xl"
    compact
  >
    <template #head="{ titleId }">
      <h2 :id="titleId" class="text-base font-semibold">
        Сеанс змінився
      </h2>
    </template>

    <template #body>
      <div class="space-y-4 text-sm leading-6">
        <p>
          У браузері змінився обліковий запис або завершився вхід. Дані відкритої сторінки залишаються заблокованими.
        </p>
        <p>
          Після підтвердження сторінка відкриється заново, а незбережені зміни буде втрачено.
        </p>
        <p v-if="auth.pendingPrincipalChange?.status === 'checking' || checking" class="text-secondary" role="status">
          Перевіряємо поточний сеанс…
        </p>
        <p v-else-if="auth.pendingPrincipalChange?.status === 'error'" class="text-danger" role="alert">
          {{ auth.pendingPrincipalChange.error }}
        </p>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <BaseButton
            v-if="auth.pendingPrincipalChange?.status === 'changed'"
            variant="primary"
            size="lg"
            :loading="checking"
            @click="acceptChange"
          >
            Продовжити з поточним сеансом
          </BaseButton>
          <BaseButton
            v-else-if="auth.pendingPrincipalChange?.status === 'error'"
            variant="secondary"
            size="lg"
            :loading="checking"
            @click="retryCheck"
          >
            Перевірити ще раз
          </BaseButton>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped>
:global(.principal-change-guard) {
  z-index: 2147483647 !important;
  background: #101010;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
</style>
