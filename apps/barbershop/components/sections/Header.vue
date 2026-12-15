<script setup lang="ts">
type HeaderTheme = 'dark' | 'light'
const DESKTOP_NAV_QUERY = '(min-width: 1024px)'

const headerElement = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const headerTheme = ref<HeaderTheme>('dark')
const shouldRenderDesktopNav = ref(false)
const { locale, localeOptions, setLocale, localePath, terms } = useTerms()
const route = useRoute()
const mounted = ref(false)
const languageTarget = computed(() => mounted.value ? route.fullPath : route.path)
let desktopNavMediaQuery: MediaQueryList | null = null
let desktopMenuCloseTimer: ReturnType<typeof setTimeout> | null = null

const menuItems = computed(() => [
  ...(localePath('/') === route.path || route.path === '/en'
    ? []
    : [{ label: terms.value.common.homeLink, href: '/' }]),
  ...terms.value.nav,
  { label: locale.value === 'en' ? 'My appointments' : 'Мої записи', href: '/booking/manage' },
])
const menuButtonClass = computed(() =>
  headerTheme.value === 'dark'
    ? 'text-white hover:text-white/70'
    : 'text-neutral-950 hover:text-neutral-950/65',
)
const menuLinkClass = computed(() =>
  headerTheme.value === 'dark'
    ? 'text-white/60 hover:text-white/85'
    : 'text-neutral-950/45 hover:text-neutral-950/80',
)
const desktopMenuSurfaceClass = computed(() =>
  headerTheme.value === 'dark'
    ? 'border-white/10 desktop-menu-surface--dark'
    : 'border-neutral-950/10 desktop-menu-surface--light',
)
const raggedMenuSurfaceStyle = {
  clipPath: 'polygon(1px 4%, 6% 0, 18% 2%, 31% 0, 47% 3%, 64% 1%, 80% 3%, 100% 0, 97% 15%, 100% 32%, 97% 49%, 100% 67%, 98% 84%, 100% 100%, 84% 98%, 67% 100%, 50% 97%, 32% 100%, 15% 98%, 1px 100%, 11px 86%, 2px 75%, 10px 62%, 1px 48%, 9px 35%, 2px 23%, 12px 15%)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
}

const isDesktopViewport = () => import.meta.client ? window.matchMedia(DESKTOP_NAV_QUERY).matches : false

const syncDesktopNavRender = () => {
  if (!import.meta.client) return

  shouldRenderDesktopNav.value = isDesktopViewport()
  if (!shouldRenderDesktopNav.value) {
    isOpen.value = false
  }
}

const openDesktopMenu = () => {
  if (desktopMenuCloseTimer !== null) {
    clearTimeout(desktopMenuCloseTimer)
    desktopMenuCloseTimer = null
  }

  if (isDesktopViewport()) {
    isOpen.value = true
  }
}

const closeDesktopMenu = () => {
  if (isDesktopViewport()) {
    isOpen.value = false
  }
}

const scheduleDesktopMenuClose = () => {
  if (!isDesktopViewport()) return

  if (desktopMenuCloseTimer !== null) {
    clearTimeout(desktopMenuCloseTimer)
  }

  desktopMenuCloseTimer = setTimeout(() => {
    desktopMenuCloseTimer = null
    closeDesktopMenu()
  }, 180)
}

const handleDesktopFocusOut = (event: FocusEvent) => {
  const nav = event.currentTarget as HTMLElement | null
  const nextTarget = event.relatedTarget as Node | null

  if (nav && nextTarget && nav.contains(nextTarget)) {
    return
  }

  closeDesktopMenu()
}

const toggleMobileMenu = () => {
  if (isDesktopViewport()) {
    return
  }

  isOpen.value = !isOpen.value
}

const closeMenu = () => {
  isOpen.value = false
}

const waitForTarget = async (hash: string) => {
  const targetId = hash.replace(/^#/, '')

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const target = document.getElementById(targetId)
    if (target) return target

    await new Promise(resolve => window.setTimeout(resolve, 50))
  }

  return null
}

const scrollToHash = async (hash: string) => {
  if (!import.meta.client || !hash) return

  closeMenu()
  await nextTick()
  await new Promise(resolve => window.requestAnimationFrame(resolve))

  const target = await waitForTarget(hash)
  if (!target) return

  const top = target.getBoundingClientRect().top + window.scrollY

  window.history.replaceState(window.history.state, '', `${route.path}${window.location.search}${hash}`)
  window.scrollTo({
    top,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  })

  requestHeaderThemeUpdate()
}

const handleMenuItemClick = async (href: string) => {
  if (!import.meta.client) return

  const url = new URL(localePath(href), window.location.origin)

  if (!url.hash) {
    closeMenu()
    window.location.assign(`${url.pathname}${url.search}`)
    return
  }

  if (url.pathname !== route.path) {
    closeMenu()
    await navigateTo(`${url.pathname}${url.hash}`)
    await scrollToHash(url.hash)
    return
  }

  await scrollToHash(url.hash)
}

const syncBodyOverflow = () => {
  if (!import.meta.client) {
    return
  }

  const isMobileMenu = window.matchMedia('(max-width: 1023px)').matches
  document.body.style.overflow = isOpen.value && isMobileMenu ? 'hidden' : ''
}

watch(isOpen, syncBodyOverflow)

let themeFrame: number | null = null

const readThemeFromElement = (element: Element | null): HeaderTheme | null => {
  const section = element?.closest<HTMLElement>('[data-header-theme]')
  const theme = section?.dataset.headerTheme

  return theme === 'dark' || theme === 'light' ? theme : null
}

const updateHeaderTheme = () => {
  if (!import.meta.client) {
    return
  }

  themeFrame = null

  const desktopNav = document.getElementById('desktop-nav')
  const rect = desktopNav?.getBoundingClientRect()
  const sampleX = rect ? rect.left + Math.min(rect.width * 0.5, 120) : 48
  const sampleY = rect ? rect.top + Math.min(rect.height * 0.5, 80) : 48
  const elements = document.elementsFromPoint(sampleX, sampleY)
  const backgroundElement = elements.find(element => !headerElement.value?.contains(element)) || null

  headerTheme.value = readThemeFromElement(backgroundElement) || 'light'
}

const requestHeaderThemeUpdate = () => {
  if (!import.meta.client || themeFrame !== null) {
    return
  }

  themeFrame = window.requestAnimationFrame(updateHeaderTheme)
}

onMounted(() => {
  mounted.value = true
  if (import.meta.client) {
    desktopNavMediaQuery = window.matchMedia(DESKTOP_NAV_QUERY)
    shouldRenderDesktopNav.value = desktopNavMediaQuery.matches
    desktopNavMediaQuery.addEventListener('change', syncDesktopNavRender)
    window.addEventListener('resize', syncBodyOverflow)
    window.addEventListener('scroll', requestHeaderThemeUpdate, { passive: true })
    window.addEventListener('resize', requestHeaderThemeUpdate)
    requestHeaderThemeUpdate()
  }
})

onBeforeUnmount(() => {
  if (import.meta.client) {
    desktopNavMediaQuery?.removeEventListener('change', syncDesktopNavRender)
    window.removeEventListener('resize', syncBodyOverflow)
    window.removeEventListener('scroll', requestHeaderThemeUpdate)
    window.removeEventListener('resize', requestHeaderThemeUpdate)
    if (themeFrame !== null) {
      window.cancelAnimationFrame(themeFrame)
    }
    if (desktopMenuCloseTimer !== null) {
      clearTimeout(desktopMenuCloseTimer)
    }
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <header ref="headerElement">
    <div class="fixed right-4 top-4 z-50 flex items-center gap-1 rounded-full border border-white/10 bg-neutral-950 px-1 py-1 text-white">
      <NuxtLink
        v-for="option in localeOptions"
        :key="option.code"
        :to="localePath(languageTarget, option.code)"
        :hreflang="option.code"
        class="rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] transition-all duration-200"
        :class="locale === option.code ? 'bg-white text-neutral-950' : 'text-white/50 hover:text-white'"
        @click.prevent="setLocale(option.code)"
      >
        {{ option.label }}
      </NuxtLink>

      <div class="mx-0.5 h-4 w-px bg-white/10 lg:hidden" />

      <button
        type="button"
        class="px-3 py-1.5 text-sm font-semibold uppercase tracking-[0.18em] text-white transition-colors hover:text-white/60 lg:hidden"
        :aria-expanded="isOpen"
        @click="toggleMobileMenu"
      >
        {{ terms.common.menu }}
      </button>
    </div>

    <nav
      v-if="shouldRenderDesktopNav"
      id="desktop-nav"
      class="fixed left-4 top-4 z-40 hidden max-h-[calc(100vh-2rem)] flex-col items-start pr-3 lg:flex"
      :class="isOpen ? 'pointer-events-auto overflow-y-auto' : 'pointer-events-none overflow-hidden'"
      :aria-label="terms.common.menu"
      @mouseenter="openDesktopMenu"
      @mouseleave="scheduleDesktopMenuClose"
      @focusin="openDesktopMenu"
      @focusout="handleDesktopFocusOut"
    >
      <div class="pointer-events-auto">
        <button
          type="button"
          class="type-display group relative block text-left leading-[1.05] transition-colors duration-300"
          :class="menuButtonClass"
          style="font-size: clamp(2.2rem, 3.5vw, 4rem);"
          :aria-expanded="isOpen"
          @click="openDesktopMenu"
        >
          <AnimatedMenuText :text="terms.common.menu" />
        </button>
      </div>

      <div
        class="relative -ml-3 mt-1 flex flex-col items-start py-2 pl-7 pr-3"
        :class="isOpen ? 'pointer-events-auto' : 'pointer-events-none'"
      >
        <div
          class="absolute -inset-y-1 -right-2 left-3 border transition-opacity duration-200"
          :class="[desktopMenuSurfaceClass, isOpen ? 'opacity-100' : 'opacity-0']"
          :style="raggedMenuSurfaceStyle"
          aria-hidden="true"
        />
        <div
          v-for="(item, index) in menuItems"
          :key="item.href"
          class="relative z-10 transition-[opacity,transform] duration-200 ease-out"
          :class="isOpen ? 'pointer-events-auto opacity-100 translate-y-0' : 'pointer-events-none -translate-y-2.5 opacity-0'"
          :style="{ transitionDelay: isOpen ? `${index * 50}ms` : '0ms' }"
        >
          <LocaleLink
            :to="item.href"
            class="type-display group block text-left leading-[1.05] transition-colors duration-300"
            :class="menuLinkClass"
            style="font-size: clamp(2.2rem, 3.5vw, 4rem);"
            @click.prevent="handleMenuItemClick(item.href)"
          >
            <AnimatedMenuText :text="item.label" />
          </LocaleLink>
        </div>
      </div>
    </nav>

    <Transition
      enter-active-class="transition duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="isOpen" class="fixed inset-0 z-[60] bg-neutral-950 text-white lg:hidden">
        <div class="absolute right-[calc(env(safe-area-inset-right)+1rem)] top-[calc(env(safe-area-inset-top)+1rem)] z-10">
          <BaseButton
            type="button"
            class="[--sc-button-fill:#facc15] [--sc-button-hover-text:#0a0a0a]"
            variant="light"
            shape="circle"
            size="sm"
            :aria-label="terms.common.close"
            @click="closeMenu"
          >
            ×
          </BaseButton>
        </div>

        <nav class="flex h-full flex-col items-center overflow-y-auto px-8 py-20" :aria-label="terms.common.menu">
          <div class="relative my-auto w-full max-w-[44rem] shrink-0 px-5 py-4">
            <div
              class="mobile-menu-surface absolute -inset-x-2 -inset-y-1 border border-white/10"
              :style="raggedMenuSurfaceStyle"
              aria-hidden="true"
            />
            <LocaleLink
              v-for="item in menuItems"
              :key="item.href"
              :to="item.href"
              class="type-display relative z-10 block text-left text-[42px] leading-[1.08] text-white/35 min-[390px]:text-[52px] sm:text-7xl"
              @click.prevent="handleMenuItemClick(item.href)"
            >
              {{ item.label }}
            </LocaleLink>
          </div>
        </nav>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.desktop-menu-surface--dark {
  background: linear-gradient(145deg, rgb(28 32 38 / 0.28), rgb(34 29 36 / 0.24), rgb(14 18 20 / 0.36));
}

.desktop-menu-surface--light {
  background: linear-gradient(145deg, rgb(227 232 235 / 0.42), rgb(238 233 229 / 0.38), rgb(227 234 230 / 0.42));
}

.mobile-menu-surface {
  background: linear-gradient(145deg, #202227, #201e22, #191f1e);
}
</style>
