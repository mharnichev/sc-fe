<script setup lang="ts">
import {
  locationAddress,
  locationCity,
  locationOpeningHoursText,
  locationPhoneHref,
  locationSeoDescription,
  locationSeoTitle,
  locationSocialDescription,
  locationSocialImage,
  locationSocialTitle,
} from '~/utils/localEditorial'
import type { LocalBusinessStructuredDataValue } from '~/composables/useStructuredData'

const { locale, terms } = useTerms()
const domain = useBarbershopDomain()
const { data: locationData, error: locationError } = await useAsyncData(
  'local-editorial-location-odesa',
  () => domain.getLocalLocation('odesa'),
)
if (locationError.value) {
  if (locationError.value.statusCode === 404) {
    throw createError({ statusCode: 404, statusMessage: 'Location page not found' })
  }
  throw createError({ statusCode: 503, statusMessage: 'Location page temporarily unavailable' })
}
if (!locationData.value) throw createError({ statusCode: 404, statusMessage: 'Location page not found' })
const location = computed(() => locationData.value!)
if (import.meta.server) {
  const event = useRequestEvent()
  if (event) {
    const updatedAt = new Date(location.value.content_updated_at)
    useResponseHeader('Last-Modified').value = updatedAt.toUTCString()
    useResponseHeader('X-Content-Updated-At').value = location.value.content_updated_at
  }
}
const contactAddress = computed(() => locationAddress(location.value, locale.value))
const locationHours = computed(() => locationOpeningHoursText(location.value, locale.value))
const hoursSummary = computed(() =>
  locationHours.value.map(({ day, time }) => `${day}: ${time}`).join('; '),
)
const phoneHref = computed(() => locationPhoneHref(location.value))

const page = computed(() => locale.value === 'en'
  ? {
      title: 'Soul Cuts Barbershop in Odesa',
      description: `Visit Soul Cuts in Odesa at ${contactAddress.value}. Compare haircuts, beard services and barbers, check opening hours, and choose an appointment online.`,
      eyebrow: 'Soul Cuts / Odesa',
      heading: 'Soul Cuts Barbershop in Odesa',
      intro: 'Planning a haircut, beard trim or shave? Compare services and barbers, check the price and appointment length, then choose a time that works for you.',
      bookingCta: 'Book online',
      servicesCta: 'View all services',
      locationLabel: 'Visit Soul Cuts',
      locationTitle: 'Address, hours and contacts',
      locationIntro: 'Use the map link for directions and check the hours below before setting out. You can call the studio if you have a question about your visit.',
      bookingTitle: 'Choose your appointment',
      bookingIntro: 'Select the service you need, then a barber, date and available time. You can also use Soulcuts Bot in Telegram to manage a booking.',
      contactsCta: 'Open contacts',
      faqLabel: 'FAQ',
      faqTitle: 'Practical details before your visit',
      faqDescription: 'The address, opening hours and ways to make an appointment.',
      faq: [
        {
          question: 'Where is Soul Cuts in Odesa?',
          answer: `Soul Cuts is located at ${contactAddress.value}.`,
        },
        {
          question: 'What are the opening hours?',
          answer: hoursSummary.value,
        },
        {
          question: 'How can I book an appointment?',
          answer: 'Use the online booking section to choose a service, barber, date and available time, or open Soulcuts Bot in Telegram.',
        },
      ],
    }
  : {
      title: 'Soul Cuts — барбершоп в Одесі',
      description: `Soul Cuts в Одесі за адресою ${contactAddress.value}. Порівняйте стрижки, послуги для бороди й барберів, перевірте графік та оберіть час онлайн.`,
      eyebrow: 'Soul Cuts / Одеса',
      heading: 'Soul Cuts — барбершоп в Одесі',
      intro: 'Плануєте стрижку, догляд за бородою чи гоління? Порівняйте послуги та барберів, дізнайтеся вартість і тривалість, а потім оберіть зручний час.',
      bookingCta: 'Записатися онлайн',
      servicesCta: 'Усі послуги',
      locationLabel: 'Візит до Soul Cuts',
      locationTitle: 'Адреса, графік і контакти',
      locationIntro: 'Скористайтеся посиланням на карту для маршруту й перевірте графік нижче перед виходом. Якщо маєте питання щодо візиту, зателефонуйте до студії.',
      bookingTitle: 'Оберіть свій візит',
      bookingIntro: 'Оберіть потрібну послугу, барбера, дату й доступний час. Керувати записом також можна через Soulcuts Bot у Telegram.',
      contactsCta: 'Відкрити контакти',
      faqLabel: 'FAQ',
      faqTitle: 'Практичні деталі перед візитом',
      faqDescription: 'Адреса, графік роботи й способи записатися.',
      faq: [
        {
          question: 'Де знаходиться Soul Cuts в Одесі?',
          answer: `Soul Cuts знаходиться за адресою ${contactAddress.value}.`,
        },
        {
          question: 'Який графік роботи Soul Cuts?',
          answer: hoursSummary.value,
        },
        {
          question: 'Як записатися до Soul Cuts?',
          answer: 'Скористайтеся блоком онлайн-запису, щоб обрати послугу, барбера, дату й доступний час, або відкрийте Soulcuts Bot у Telegram.',
        },
      ],
    })

const faqRoot = ref<HTMLElement | null>(null)
const activeAnimations = new WeakMap<HTMLElement, number>()
const accordionTiming = {
  heightDuration: 420,
  contentDuration: 260,
  heightEasing: 'cubic-bezier(0.3, 1, 0.3, 1)',
  contentEasing: 'cubic-bezier(0.3, 1, 0.3, 1)',
}

onMounted(() => {
  faqRoot.value?.querySelectorAll('details').forEach(details => {
    details.setAttribute('aria-expanded', details.hasAttribute('open') ? 'true' : 'false')
  })
})

function setAccordionState(details: HTMLDetailsElement, isOpen: boolean) {
  details.open = isOpen
  details.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
}

function clearAccordionAnimations(details: HTMLElement) {
  const activeAnimation = activeAnimations.get(details)

  if (activeAnimation) {
    window.clearTimeout(activeAnimation)
  }
  activeAnimations.delete(details)
}

function resetAccordionStyles(details: HTMLElement, content: HTMLElement) {
  details.style.height = ''
  details.style.overflow = ''
  details.style.transition = ''
  details.style.willChange = ''
  content.style.opacity = ''
  content.style.transform = ''
  content.style.transition = ''
  content.style.willChange = ''
}

function animateAccordion(details: HTMLDetailsElement, summary: HTMLElement, content: HTMLElement, shouldOpen: boolean) {
  clearAccordionAnimations(details)

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setAccordionState(details, shouldOpen)
    return
  }

  const startHeight = details.getBoundingClientRect().height

  details.style.overflow = 'hidden'
  details.style.height = `${startHeight}px`
  details.style.willChange = 'height'
  details.style.transition = 'none'
  content.style.transition = 'none'
  content.style.willChange = 'opacity, transform'

  if (shouldOpen) {
    setAccordionState(details, true)
    content.style.opacity = '0'
    content.style.transform = 'translateY(12px)'
  }
  else {
    details.setAttribute('aria-expanded', 'false')
  }

  let endHeight = summary.getBoundingClientRect().height

  if (shouldOpen) {
    details.style.height = 'auto'
    endHeight = details.getBoundingClientRect().height
    details.style.height = `${startHeight}px`
  }

  details.getBoundingClientRect()

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      details.style.transition = `height ${accordionTiming.heightDuration}ms ${accordionTiming.heightEasing}`
      content.style.transition = `opacity ${accordionTiming.contentDuration}ms ${accordionTiming.contentEasing} 80ms, transform ${accordionTiming.contentDuration}ms ${accordionTiming.contentEasing} 80ms`
      details.style.height = `${endHeight}px`
      content.style.opacity = shouldOpen ? '1' : '0'
      content.style.transform = shouldOpen ? 'translateY(0)' : 'translateY(8px)'
    })
  })

  const cleanupTimer = window.setTimeout(() => {
    if (!shouldOpen) {
      details.open = false
    }

    resetAccordionStyles(details, content)
    activeAnimations.delete(details)
  }, accordionTiming.heightDuration + 140)

  activeAnimations.set(details, cleanupTimer)
}

function onAccordionSummaryClick(event: MouseEvent) {
  event.preventDefault()

  const summary = event.currentTarget as HTMLElement
  const details = summary.closest('details')
  const content = summary.nextElementSibling

  if (!(details instanceof HTMLDetailsElement) || !(content instanceof HTMLElement)) {
    return
  }

  animateAccordion(details, summary, content, !details.open)
}

const seoTitle = computed(() => {
  const override = locale.value === 'en' ? location.value.seo_title_en : location.value.seo_title_uk
  return override?.trim() || page.value.title || locationSeoTitle(location.value, locale.value)
})
const seoDescription = computed(() => {
  const override = locale.value === 'en' ? location.value.seo_description_en : location.value.seo_description_uk
  return override?.trim() || page.value.description || locationSeoDescription(location.value, locale.value)
})
const socialTitle = computed(() => locationSocialTitle(location.value, locale.value))
const socialDescription = computed(() => locationSocialDescription(location.value, locale.value))
const socialImage = computed(() => locationSocialImage(location.value))

useSeo(seoTitle, seoDescription, {
  dateModified: () => location.value.content_updated_at,
  path: location.value.public_path,
  image: socialImage,
  imageAlt: computed(() => locale.value === 'en' ? location.value.photo_alt_en || seoTitle.value : location.value.photo_alt_uk || seoTitle.value),
  indexable: computed(() => location.value.is_indexable),
  socialTitle,
  socialDescription,
})

const localBusinessData = computed<LocalBusinessStructuredDataValue>(() => ({
  publicPath: location.value.public_path,
  name: locale.value === 'en' ? location.value.name_en : location.value.name_uk,
  description: seoDescription.value,
  phone: location.value.phone,
  streetAddress: contactAddress.value,
  city: locationCity(location.value, locale.value),
  mapUrl: location.value.map_url,
  imageUrl: socialImage.value,
  openingHours: location.value.opening_hours.map(item => ({
    dayOfWeek: item.day_of_week,
    opens: item.opens,
    closes: item.closes,
  })),
}))
useLocalBusinessStructuredData(localBusinessData)

useFaqStructuredData(() =>
  page.value.faq.map(item => ({
    question: item.question,
    answer: item.answer,
  })),
)
</script>

<template>
  <div class="bg-stone-100">
    <section data-header-theme="light" class="section-y pt-24 sm:pt-28 md:pt-32">
      <div class="site-container">
        <div class="max-w-4xl space-y-5" data-reveal="soft">
          <p class="type-eyebrow type-eyebrow--wide text-xs text-amber-700">
            {{ page.eyebrow }}
          </p>
          <h1 class="section-title text-4xl font-semibold leading-tight text-stone-950 md:text-6xl">
            {{ page.heading }}
          </h1>
          <p class="max-w-3xl text-sm leading-6 text-stone-700 md:text-lg md:leading-8">
            {{ page.intro }}
          </p>
          <div class="flex flex-col gap-3 sm:flex-row">
            <BaseButton to="/#booking">{{ page.bookingCta }}</BaseButton>
            <BaseButton to="/services" variant="light">
              {{ page.servicesCta }}
            </BaseButton>
          </div>
        </div>
      </div>
    </section>

    <section data-header-theme="light" class="section-y-tight bg-white">
      <div class="site-container grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div data-reveal="soft">
          <SectionLabel>{{ page.locationLabel }}</SectionLabel>
          <h2 class="section-title mt-1 md:text-4xl text-2xl font-semibold uppercase leading-tight tracking-normal text-neutral-950">{{ page.locationTitle }}</h2>
          <p class="mt-5 max-w-xl text-sm leading-6 text-neutral-600 md:text-base md:leading-8">
            {{ page.locationIntro }}
          </p>

          <dl class="mt-8 space-y-5 text-sm leading-7 text-neutral-700">
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ terms.pages.contacts.addressLabel }}</dt>
              <dd class="mt-1">
                <a
                  :href="location.map_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="font-semibold text-neutral-950"
                >
                  <BaseHoverUnderlineText>📍{{ contactAddress }}</BaseHoverUnderlineText>
                </a>
              </dd>
            </div>
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ terms.pages.contacts.phoneLabel }}</dt>
              <dd class="mt-1">
                <a :href="phoneHref" class="font-semibold text-neutral-950">
                  <BaseHoverUnderlineText>{{ location.phone }}</BaseHoverUnderlineText>
                </a>
              </dd>
            </div>
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ terms.pages.contacts.hoursLabel }}</dt>
              <dd class="mt-2">
                <div
                  v-for="{ day, time } in locationHours"
                  :key="day"
                  class="flex max-w-sm justify-between gap-6 border-b border-neutral-200 py-2 first:pt-0"
                >
                  <span>{{ day }}</span>
                  <span class="font-semibold text-neutral-950">{{ time }}</span>
                </div>
              </dd>
            </div>
          </dl>
        </div>

        <div class="space-y-5" data-reveal="soft" data-reveal-delay="120">
          <div>
            <SectionLabel>{{ terms.common.book }}</SectionLabel>
            <h2 class="section-title mt-1 text-2xl sm:text-3xl font-semibold text-neutral-950">{{ page.bookingTitle }}</h2>
            <p class="mt-4 max-w-2xl text-sm leading-6 text-neutral-600 md:text-base md:leading-8">
              {{ page.bookingIntro }}
            </p>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <article class="bg-stone-100 p-5">
              <h3 class="text-xl font-semibold text-neutral-950">{{ terms.common.bookAppointment }}</h3>
              <p class="mt-3 text-sm leading-7 text-neutral-600">
                {{ terms.home.booking.selectServiceAndMaster }}
              </p>
              <BaseButton class="mt-5" to="/#booking">{{ page.bookingCta }}</BaseButton>
            </article>

            <article class="bg-neutral-950 p-5 text-white">
              <p class="type-eyebrow text-xs text-white/55">{{ terms.home.bot.badge }}</p>
              <h3 class="mt-2 text-xl font-semibold">{{ terms.home.bot.title }}</h3>
              <p class="mt-3 text-sm leading-7 text-white/68">
                {{ terms.home.bot.description }}
              </p>
              <BaseButton
                class="mt-5"
                href="https://t.me/SoulcutsBot"
                target="_blank"
                rel="noopener noreferrer"
                variant="light"
              >
                {{ terms.home.bot.cta }}
              </BaseButton>
            </article>
          </div>

          <BaseButton to="/contacts" variant="light">{{ page.contactsCta }}</BaseButton>
        </div>
      </div>
    </section>

    <ServicesGrid show-catalogue-link hide-section-label />

    <LazyTeamSection booking-target="/#booking" hide-section-label />

    <LazyBlogSection />

    <section id="faq" ref="faqRoot" data-header-theme="light" class="section-y-tight bg-stone-100">
      <div class="site-container flex flex-col gap-8 md:gap-12">
        <div data-reveal="soft">
          <SectionLabel>{{ page.faqLabel }}</SectionLabel>
          <h2 class="section-title mt-1 md:text-4xl text-2xl font-semibold uppercase leading-tight tracking-normal text-neutral-950">{{ page.faqTitle }}</h2>
          <p class="mt-4 max-w-2xl text-sm leading-6 text-neutral-600 md:text-base md:leading-7">
            {{ page.faqDescription }}
          </p>
        </div>
        <div class="faq-accordions" data-reveal="soft" data-reveal-delay="140">
          <details v-for="item in page.faq" :key="item.question" class="faq-accordion" aria-expanded="false">
            <summary class="faq-accordion__summary items-start" @click="onAccordionSummaryClick">
              <span class="block text-lg font-semibold text-neutral-950 md:text-xl">
                {{ item.question }}
              </span>
              <svg class="faq-accordion__icon mt-1" viewBox="0 0 14 14" stroke="currentColor" fill="none" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M7 1V13M13 7H1" />
              </svg>
            </summary>
            <div class="faq-accordion__content">
              <div class="faq-accordion__answer text-sm leading-7 text-neutral-600 md:text-base md:leading-8">
                <p>{{ item.answer }}</p>
              </div>
            </div>
          </details>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.faq-accordions {
  display: grid;
  gap: 0.85rem;
}

.faq-accordion {
  box-sizing: border-box;
  border: 0;
}

.faq-accordions > .faq-accordion {
  background: rgb(23 23 23 / 0.025);
}

.faq-accordions > .faq-accordion:nth-child(2n) {
  background: rgb(23 23 23 / 0.04);
}

.faq-accordions > .faq-accordion:nth-child(3n) {
  background: rgb(23 23 23 / 0.032);
}

.faq-accordion__summary {
  display: flex;
  cursor: pointer;
  list-style: none;
  justify-content: space-between;
  gap: 1rem;
  padding-inline: 1rem;
  padding-block: 1.75rem;
}

.faq-accordion__summary::-webkit-details-marker {
  display: none;
}

.faq-accordion__summary:focus {
  outline: none;
}

.faq-accordion__summary:focus-visible {
  outline: 2px solid rgb(161 98 7);
  outline-offset: 3px;
}

.faq-accordion__icon {
  width: 0.875rem;
  height: 0.875rem;
  flex: 0 0 auto;
  transform: scaleY(-1) rotate(0deg);
  transition: transform 500ms cubic-bezier(0.3, 1, 0.3, 1);
}

.faq-accordion[aria-expanded='true'] > .faq-accordion__summary > .faq-accordion__icon {
  transform: scaleY(-1) rotate(45deg);
}

.faq-accordion__content {
  margin-block-start: -0.625rem;
  padding-inline: 1rem;
  padding-block-end: 2rem;
}

.faq-accordion__answer {
  background: rgb(23 23 23 / 0.06);
  padding: 1rem;
}

@media (min-width: 768px) {
  .faq-accordion__summary {
    gap: 1.5rem;
    padding-inline: 1.25rem;
    padding-block: 2rem;
  }

  .faq-accordion__content {
    padding-inline: 1.25rem;
  }

  .faq-accordion__answer {
    padding: 1.25rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .faq-accordion__icon {
    transition: none;
  }
}
</style>
