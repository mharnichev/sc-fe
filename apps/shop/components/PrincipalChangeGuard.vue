<script setup lang="ts">
import type { IsolatedBodyElementState } from '~/types/principalChange'

const auth = useCustomerAuthStore()
const { localizedPath } = useShopLocale()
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
    if (outcome === 'changed') window.location.replace(localizedPath('/'))
  }
  finally {
    checking.value = false
  }
}
</script>

<template>
  <RegisteredModal name="principalChange"
    :model-value="Boolean(auth.pendingPrincipalChange)"
    :block-close="true"
    :manage-focus="true"
    :show-overlay="true"
    :root-class="'principal-change-guard'"
    teleport-target="body"
    content-type="secondary"
  >
    <template #header-title>
      Сесія змінилася
    </template>

    <div class="space-y-4 p-5 text-sm leading-6 sm:p-6">
      <p>
        У браузері змінився обліковий запис або завершився вхід. Дані відкритої сторінки залишаються заблокованими.
      </p>
      <p>
        Після підтвердження сторінка відкриється заново, а незбережені зміни буде втрачено.
      </p>
      <p v-if="auth.pendingPrincipalChange?.status === 'checking' || checking" class="text-neutral-600" role="status">
        Перевіряємо поточну сесію…
      </p>
      <p v-else-if="auth.pendingPrincipalChange?.status === 'error'" class="text-red-700" role="alert">
        {{ auth.pendingPrincipalChange.error }}
      </p>
    </div>

    <template #bottom-buttons>
      <div class="flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:justify-end sm:px-6">
        <BaseButton
          v-if="auth.pendingPrincipalChange?.status === 'changed'"
          size="md"
          :loading="checking"
          @click="acceptChange"
        >
          Продовжити з поточною сесією
        </BaseButton>
        <BaseButton
          v-else-if="auth.pendingPrincipalChange?.status === 'error'"
          variant="outline-dark"
          size="md"
          :loading="checking"
          @click="retryCheck"
        >
          Перевірити ще раз
        </BaseButton>
      </div>
    </template>
  </RegisteredModal>
</template>

<style scoped>
:global(.principal-change-guard) {
  z-index: 2147483647 !important;
}

:global(.principal-change-guard .base-modal__overlay) {
  background: #101010;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
</style>
