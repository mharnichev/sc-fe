<script setup lang="ts">
const modal = useModal()
let controller: AbortController | undefined
onScopeDispose(() => controller?.abort())
function openHelp(event: MouseEvent) {
  // WebKit does not focus tapped buttons. BaseModal restores the active element on close.
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  if (controller && !controller.signal.aborted) return
  const request = new AbortController()
  controller = request
  void modal.open('app.install', { content: reactive({ locale, copy }) }, { signal: request.signal })
    .finally(() => { if (controller === request) controller = undefined })
}

const locale = ref<'uk' | 'en'>('uk')
const eligible = ref(false)
let displayMode: MediaQueryList | undefined
const update = () => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = displayMode?.matches || (navigator as Navigator & { standalone?: boolean }).standalone
  eligible.value = ios && !standalone
  if (!eligible.value) controller?.abort()
}
onMounted(() => {
  displayMode = matchMedia('(display-mode: standalone)')
  displayMode.addEventListener('change', update)
  window.addEventListener('pageshow', update)
  update()
})
onBeforeUnmount(() => {
  displayMode?.removeEventListener('change', update)
  window.removeEventListener('pageshow', update)
})
const copy = computed(() => locale.value === 'uk' ? {
  cta: 'Додати на головний екран', title: 'Soul Cuts на iPhone / iPad', close: 'Закрити',
  intro: 'Відкривайте backoffice з іконки, як застосунок.',
  steps: ['Відкрийте admin.soulcuts.com.ua у Safari.', 'Натисніть «Поширити» (Share). Залежно від вигляду Safari ця дія може бути в меню сторінки.', 'Виберіть «На початковий екран» (Add to Home Screen). Якщо пункту немає, перевірте «Редагувати дії».', 'Увімкніть «Відкрити як вебпрограму» (Open as Web App), якщо цей перемикач доступний, і натисніть «Додати».'],
  note: 'Запускайте з іконки Soul Cuts. Може знадобитися повторний вхід. Для роботи й збереження змін потрібен інтернет.',
} : {
  cta: 'Add to Home Screen', title: 'Soul Cuts on iPhone / iPad', close: 'Close',
  intro: 'Open backoffice from its icon, like an app.',
  steps: ['Open admin.soulcuts.com.ua in Safari.', 'Tap Share. Depending on your Safari layout, you may find it in the page menu.', 'Choose Add to Home Screen. If it is missing, check Edit Actions.', 'Enable Open as Web App if the switch is available, then tap Add.'],
  note: 'Launch from the Soul Cuts icon. You may need to sign in again. An internet connection is required to work and save changes.',
})
</script>

<template>
  <template v-if="eligible">
    <BaseButton variant="unstyled" type="button" class="mt-2 min-h-11 w-full rounded-xl px-3 text-sm text-[var(--bo-text-secondary)] hover:text-[var(--bo-text-primary)] focus-visible:outline focus-visible:outline-2" @click="openHelp">{{ copy.cta }}</BaseButton>
  </template>
</template>
