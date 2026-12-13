<script setup lang="ts">
import logoNameDark from '~/assets/images/main/sc-logo-name-dark.webp'
import logoVinylDark from '~/assets/logo-vinyl-dark.webp'

const { locale, terms } = useTerms()
const { resetCookieConsent } = useCookieConsent()
const { trackContactClick, trackEvent } = useAnalytics()

const currentYear = new Date().getFullYear()
const shouldShowFooterEmail = ref(false)
const phoneHref = computed(() => `tel:${terms.value.home.contact.phone.replace(/[^\d+]/g, '')}`)

const openFooterEmail = () => {
  trackContactClick('email', 'footer')

  if (!import.meta.client || !terms.value.home.contact.email) return

  window.location.href = `mailto:${terms.value.home.contact.email}`
}

onMounted(() => {
  shouldShowFooterEmail.value = true
})
</script>

<template>
  <footer data-header-theme="dark" class="overflow-hidden bg-neutral-950 py-8 text-white md:py-12">
    <div class="site-container w-full">
      <div class="grid gap-4 md:gap-8 lg:grid-cols-[minmax(0,1fr)_18.7rem] lg:items-end lg:gap-12">
        <div class="order-2 hidden md:block lg:order-2">
          <div class="relative mx-auto aspect-square w-full max-w-[min(44vw,8.75rem)] md:max-w-[min(56vw,13.5rem)] lg:mx-0 lg:max-w-[18.7rem]" aria-label="Soul Cuts">
            <img
              :src="logoVinylDark"
              alt=""
              class="footer-vinyl-spin h-full w-full object-contain"
              width="712"
              height="712"
              loading="lazy"
              fetchpriority="low"
              decoding="async"
              aria-hidden="true"
            >
            <div class="pointer-events-none absolute left-1/2 top-1/2 flex aspect-square w-[70%] -translate-x-1/2 -translate-y-1/2 items-center justify-center p-[6%]">
              <span class="absolute left-1/2 top-1/2 aspect-square w-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 shadow-[0_0_2rem_rgba(255,255,255,0.12)]" aria-hidden="true" />
              <img
                :src="logoNameDark"
                alt="Soul Cuts"
                class="relative z-10 w-full object-contain"
                width="360"
                height="102"
                loading="lazy"
                fetchpriority="low"
                decoding="async"
              >
            </div>
          </div>
        </div>

        <div class="order-1 w-full space-y-3 md:space-y-5 lg:order-1">
          <SectionLabel>{{ terms.home.cta.label }}</SectionLabel>
          <h2 class="section-title mt-3 w-full text-2xl font-semibold uppercase leading-tight md:mt-5 md:text-4xl">
            {{ terms.home.cta.title }}
          </h2>
          <p class="section-description max-w-2xl text-sm leading-6 text-white/65 md:text-base md:leading-8">
            {{ terms.home.cta.text }}
          </p>
          <BaseButton class="w-full md:w-auto" to="/#booking" variant="light" effect="waves" @click="trackEvent('booking_cta_click', { source: 'footer_cta' })">{{ terms.home.cta.button }}</BaseButton>
        </div>
      </div>

      <div class="mt-6 grid gap-8 md:mt-12 md:grid-cols-[minmax(0,1.35fr)_minmax(15rem,0.65fr)] md:gap-12">
        <div>
          <p class="type-eyebrow text-xs text-white/45">{{ terms.common.info }}</p>
          <div class="mt-4 grid gap-x-8 gap-y-3 text-sm text-white/70 min-[480px]:grid-cols-2 lg:grid-cols-3">
            <p class="min-[480px]:col-span-2 lg:col-span-3">
              <a
                :href="terms.home.contact.mapUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="transition hover:text-white"
                @click="trackContactClick('map', 'footer')"
              >
                <BaseHoverUnderlineText>{{ terms.home.contact.address }}</BaseHoverUnderlineText>
              </a>
            </p>
            <p>
              <a :href="phoneHref" class="transition hover:text-white" @click="trackContactClick('phone', 'footer')">
                <BaseHoverUnderlineText>{{ terms.home.contact.phone }}</BaseHoverUnderlineText>
              </a>
            </p>
            <p v-if="terms.home.contact.email">
              <button type="button" class="transition hover:text-white" @click="openFooterEmail">
                <BaseHoverUnderlineText>{{ shouldShowFooterEmail ? terms.home.contact.email : 'Email' }}</BaseHoverUnderlineText>
              </button>
            </p>
            <p>
              <a :href="locale === 'en' ? '/en/blog/' : '/blog/'" class="transition hover:text-white" @click="trackEvent('view_blog', { source: 'footer' })">
                <BaseHoverUnderlineText>{{ terms.home.journal.label }}</BaseHoverUnderlineText>
              </a>
            </p>
            <p>
              <LocaleLink to="/services" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.home.services.label }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/masters" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.home.team.title }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/contacts" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.pages.contacts.label }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/barbershop-odesa" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.common.localSeoPage }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/znyzhka-dlia-zsu" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ locale === 'en' ? 'Military discount' : 'Знижка для ЗСУ' }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/careers" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.home.recruitment.footerLink }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <LocaleLink to="/terms" class="transition hover:text-white">
                <BaseHoverUnderlineText>{{ terms.common.termsLinkLabel }}</BaseHoverUnderlineText>
              </LocaleLink>
            </p>
            <p>
              <button
                type="button"
                class="text-left transition hover:text-white"
                @click="resetCookieConsent"
              >
                <BaseHoverUnderlineText>{{ terms.common.cookieSettings }}</BaseHoverUnderlineText>
              </button>
            </p>
          </div>
        </div>
        <div>
          <p class="type-eyebrow text-xs text-white/45">{{ terms.common.hours }}</p>
          <dl class="mt-4 space-y-2 text-sm text-white/70">
            <div v-for="[day, time] in terms.home.contact.hours" :key="day" class="flex justify-between gap-4">
              <dt>{{ day }}</dt>
              <dd>{{ time }}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div class="mt-8 flex flex-col gap-2 pt-6 text-xs text-white/45 sm:flex-row sm:items-center sm:justify-between">
        <p>{{ terms.common.copyright }} {{ currentYear }} {{ terms.common.brand }}.</p>
        <p>{{ terms.common.rightsReserved }}</p>
      </div>
    </div>
  </footer>
</template>
