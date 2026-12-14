<script lang="ts">
import { BotSection, LazyBotSection, LazyReviewsSection, LazyTeamSection, ReviewsSection, TeamSection } from '#components'

// Render these sections in a stable order for SSR styles, keeping the browser chunks lazy.
const HomeBot = import.meta.server ? BotSection : LazyBotSection
const HomeTeam = import.meta.server ? TeamSection : LazyTeamSection
const HomeReviews = import.meta.server ? ReviewsSection : LazyReviewsSection
</script>

<script setup lang="ts">
type AssetModule = { default: string }

const { terms } = useTerms()
const bookingSectionPhotos = ref('')
const bookingMountRoot = ref<HTMLElement | null>(null)
const shouldMountBookingSection = ref(false)
const shouldMountDeferredSections = ref(false)
const mobileBookingPhoto = ref<HTMLElement | null>(null)
let bookingSectionObserver: IntersectionObserver | null = null
let mobileBookingPhotoObserver: IntersectionObserver | null = null
let bookingAnchorLockTimer: number | null = null
let bookingAnchorLockFrame: number | null = null
let bookingSectionObserveFrame: number | null = null
let bookingAnchorGeneration = 0
let homePageDisposed = false
let bookingAnchorSession: { hash: string, startedAt: number, generation: number, active: boolean } | null = null
let deferredSectionsMountTimer: number | null = null
const bookingHashTargets = new Set(['#booking', '#booking-stepper'])
const homeHashTargets = new Set(['#booking', '#booking-stepper', '#team', '#join-the-team', '#reviews'])
const hasHomeHashTarget = () => homeHashTargets.has(window.location.hash)
const stopBookingAnchorLock = () => {
  // Invalidate callbacks even if input arrives before their first RAF executes.
  bookingAnchorGeneration += 1
  if (bookingAnchorSession) bookingAnchorSession.active = false
  if (bookingAnchorLockFrame !== null) window.cancelAnimationFrame(bookingAnchorLockFrame)
  if (bookingAnchorLockTimer !== null) window.clearTimeout(bookingAnchorLockTimer)
  bookingAnchorLockFrame = null
  bookingAnchorLockTimer = null
}

const stopBookingAnchorLockOnInput = () => {
  stopBookingAnchorLock()
  window.removeEventListener('wheel', stopBookingAnchorLockOnInput)
  window.removeEventListener('touchstart', stopBookingAnchorLockOnInput)
  window.removeEventListener('pointerdown', stopBookingAnchorLockOnInput)
  window.removeEventListener('keydown', stopBookingAnchorLockOnInput)
}

const stopDeferredSectionsSchedule = () => {
  if (deferredSectionsMountTimer !== null) {
    window.clearTimeout(deferredSectionsMountTimer)
    deferredSectionsMountTimer = null
  }

  window.removeEventListener('scroll', mountDeferredSections)
  window.removeEventListener('wheel', mountDeferredSections)
  window.removeEventListener('touchstart', mountDeferredSections)
  window.removeEventListener('keydown', mountDeferredSections)
}

const loadBookingPhoto = async () => {
  if (bookingSectionPhotos.value) return

  const image = await import('~/assets/images/main/sc-open-img.webp') as AssetModule
  bookingSectionPhotos.value = image.default
}

const mountBookingSection = () => {
  if (shouldMountBookingSection.value) return

  shouldMountBookingSection.value = true
  bookingSectionObserver?.disconnect()
  bookingSectionObserver = null
}

const mountDeferredSections = () => {
  if (shouldMountDeferredSections.value) return

  shouldMountDeferredSections.value = true
  stopDeferredSectionsSchedule()
}

const observeBookingSection = () => {
  const target = bookingMountRoot.value

  if (!target || typeof window.IntersectionObserver !== 'function') {
    mountBookingSection()
    return
  }

  bookingSectionObserver = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return

    mountBookingSection()
  }, {
    rootMargin: '640px 0px',
  })

  bookingSectionObserver.observe(target)
}

// Mount completion may resume this navigation, never create another session.
const keepMountedBookingHashTargetAnchored = () => {
  const session = bookingAnchorSession
  if (!session || !session.active || homePageDisposed || session.hash !== window.location.hash) return
  if (bookingAnchorLockFrame !== null || bookingAnchorLockTimer !== null) return
  const isCurrent = () => !homePageDisposed && bookingAnchorSession === session
    && session.active && session.generation === bookingAnchorGeneration
    && session.hash === window.location.hash

  const scrollWhenReady = () => {
    if (!isCurrent()) return
    const targetId = session.hash.slice(1)
    const target = targetId === 'booking'
      ? document.querySelector<HTMLElement>('.booking-section:not(.booking-section--drawer)')
      : document.getElementById(targetId)
    if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' })
    if (!isCurrent()) return

    if (window.performance.now() - session.startedAt < 8000) {
      bookingAnchorLockTimer = window.setTimeout(() => {
        if (!isCurrent()) return
        bookingAnchorLockTimer = null
        scrollWhenReady()
      }, 100)
    }
    else stopBookingAnchorLockOnInput()
  }

  bookingAnchorLockFrame = window.requestAnimationFrame(() => {
    if (!isCurrent()) return
    bookingAnchorLockFrame = null
    scrollWhenReady()
  })
}

const handleBookingHashNavigation = () => {
  stopBookingAnchorLockOnInput()
  bookingAnchorSession = null
  if (homePageDisposed || !hasHomeHashTarget()) return

  bookingAnchorSession = { hash: window.location.hash, startedAt: window.performance.now(), generation: bookingAnchorGeneration, active: true }
  window.addEventListener('wheel', stopBookingAnchorLockOnInput, { once: true, passive: true })
  window.addEventListener('touchstart', stopBookingAnchorLockOnInput, { once: true, passive: true })
  window.addEventListener('pointerdown', stopBookingAnchorLockOnInput, { once: true })
  window.addEventListener('keydown', stopBookingAnchorLockOnInput, { once: true })
  if (bookingHashTargets.has(window.location.hash)) mountBookingSection()
  keepMountedBookingHashTargetAnchored()
}

const observeMobileBookingPhoto = () => {
  const target = mobileBookingPhoto.value

  if (!target || typeof window.IntersectionObserver !== 'function') {
    window.setTimeout(loadBookingPhoto, 3000)
    return
  }

  mobileBookingPhotoObserver = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return

    mobileBookingPhotoObserver?.disconnect()
    mobileBookingPhotoObserver = null
    loadBookingPhoto()
  }, {
    rootMargin: '240px 0px',
  })

  mobileBookingPhotoObserver.observe(target)
}

const scheduleDeferredSectionsMount = () => {
  if (shouldMountDeferredSections.value) return

  stopDeferredSectionsSchedule()
  window.addEventListener('scroll', mountDeferredSections, { once: true, passive: true })
  window.addEventListener('wheel', mountDeferredSections, { once: true, passive: true })
  window.addEventListener('touchstart', mountDeferredSections, { once: true, passive: true })
  window.addEventListener('keydown', mountDeferredSections, { once: true })

  deferredSectionsMountTimer = window.setTimeout(mountDeferredSections, 12000)
}

const scheduleDeferredSectionsMountAfterHashScroll = () => {
  if (shouldMountDeferredSections.value) return

  stopDeferredSectionsSchedule()
  window.addEventListener('wheel', mountDeferredSections, { once: true, passive: true })
  window.addEventListener('touchstart', mountDeferredSections, { once: true, passive: true })
  window.addEventListener('keydown', mountDeferredSections, { once: true })

  deferredSectionsMountTimer = window.setTimeout(scheduleDeferredSectionsMount, 8500)
}

onMounted(() => {
  window.addEventListener('hashchange', handleBookingHashNavigation)

  if (hasHomeHashTarget()) {
    handleBookingHashNavigation()
    if (bookingHashTargets.has(window.location.hash)) return
    scheduleDeferredSectionsMountAfterHashScroll()
    // Anchor positioning runs in the preceding animation frame callback. Observe
    // proximity afterwards so the initial top-of-page viewport cannot mount booking.
    bookingSectionObserveFrame = window.requestAnimationFrame(() => {
      bookingSectionObserveFrame = null
      if (!homePageDisposed) observeBookingSection()
    })
    return
  }

  observeBookingSection()
})

watch(shouldMountBookingSection, async (shouldMount) => {
  if (!shouldMount) return

  const session = bookingAnchorSession
  await nextTick()
  if (homePageDisposed) return
  observeMobileBookingPhoto()
  if (hasHomeHashTarget()) {
    scheduleDeferredSectionsMountAfterHashScroll()
  }
  else {
    scheduleDeferredSectionsMount()
  }
  if (bookingAnchorSession === session) keepMountedBookingHashTargetAnchored()
})

onBeforeUnmount(() => {
  homePageDisposed = true
  stopBookingAnchorLockOnInput()
  bookingAnchorSession = null
  if (bookingSectionObserveFrame !== null) window.cancelAnimationFrame(bookingSectionObserveFrame)
  bookingSectionObserveFrame = null
  stopDeferredSectionsSchedule()
  window.removeEventListener('hashchange', handleBookingHashNavigation)
  bookingSectionObserver?.disconnect()
  mobileBookingPhotoObserver?.disconnect()
})

useSeo(
  () => terms.value.seo.homeTitle,
  () => terms.value.seo.homeDescription,
)
</script>

<template>
  <div>
    <HeroSection />
    <IntroSection />
    <ServicesGrid />
    <div
      ref="bookingMountRoot"
      class="h-px scroll-mt-28"
      aria-hidden="true"
    />
    <ClientOnly v-if="shouldMountBookingSection">
      <LazyBookingSection />
      <section ref="mobileBookingPhoto" data-header-theme="dark" class="bg-neutral-950 px-4 pb-12 min-[560px]:hidden">
        <img
          v-if="bookingSectionPhotos"
          :src="bookingSectionPhotos"
          alt="photo booking"
          class="mx-auto w-full max-w-md object-contain"
          width="790"
          height="992"
          loading="lazy"
        >
      </section>
    </ClientOnly>
    <HomeBot />
    <HomeTeam hide-section-label show-description />
    <HomeReviews />
    <div class="bg-stone-100">
      <RecruitmentSection />
    </div>
    <ClientOnly v-if="shouldMountDeferredSections">
      <LazyBlogSection />
      <LazyIdemNaBukviMarquee />
      <LazyFAQSection />
      <LazyFeedbackSection />
    </ClientOnly>
  </div>
</template>
