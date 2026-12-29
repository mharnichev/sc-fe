<script setup lang="ts">
const { locale, terms } = useTerms()
const bookingOpen = ref(false)
const openFaq = ref<Record<number, boolean>>({})
const address = computed(() => terms.value.home.contact.address.replace(/^\s*📍\s*/, '').trim())
const phoneHref = computed(() => `tel:${terms.value.home.contact.phone.replace(/[^\d+]/g, '')}`)
const page = computed(() => locale.value === 'en' ? {
  title: 'Discount for Ukrainian military in Odesa — Soul Cuts',
  description: 'Every barber at Soul Cuts in Odesa honours our discount for Ukrainian military personnel. Choose your service, barber and appointment time online.',
  label: 'With gratitude to Ukraine’s defenders',
  heading: 'Military discount at Soul Cuts in Odesa',
  intro: 'Thank you for your service. Every barber at Soul Cuts honours our shop’s discount for Ukrainian military personnel.',
  book: 'Book with the military discount', services: 'Services and prices',
  bookingTitle: 'Book with the military discount', loading: 'Loading appointments…',
  scopeTitle: 'Choose your barber',
  scope: 'Book with your regular barber or try someone new. The booking form shows the price for your chosen services.',
  conditions: 'If the discount is missing from your total, call us before confirming. We may ask for confirmation of eligibility at your visit.',
  stepsTitle: 'How to book with the defender discount',
  steps: ['Choose your services and barber.', 'Pick an available time.', 'At the contact details step, select “I am a defender of Ukraine” and check the total before confirming.'],
  thanksTitle: 'You are welcome at Soul Cuts',
  thanks: 'Whether you are on leave, passing through Odesa or live nearby, we would be glad to see you. We value your time and want your visit to be a chance to take care of yourself.',
  locationTitle: 'Where to find us in Odesa', map: 'Get directions', contacts: 'All contacts', faqTitle: 'Questions about the military discount',
  faq: [
    { question: 'Can I book with any barber?', answer: 'Yes. The military discount is offered by Soul Cuts and every barber on our team honours it.' },
    { question: 'What is the discount percentage?', answer: 'Check the current percentage and final price in the booking form or contact the barbershop by phone before your visit.' },
    { question: 'How do I apply the discount when booking?', answer: 'Select “I am a defender of Ukraine” in the booking form and check the final price. Confirmation of eligibility may be requested during the visit.' },
    { question: 'Where is the barbershop?', answer: `Soul Cuts is in Odesa at ${address.value}. Use the map link on this page for directions.` },
  ],
} : {
  title: 'Знижка для ЗСУ в Одесі — барбершоп Soul Cuts',
  description: 'Усі барбери Soul Cuts в Одесі підтримують знижку для військовослужбовців ЗСУ. Оберіть послугу, майстра та зручний час онлайн.',
  label: 'З вдячністю захисникам України',
  heading: 'Знижка для ЗСУ в Soul Cuts в Одесі',
  intro: 'Дякуємо за вашу службу. Знижку для військовослужбовців ЗСУ надає наш барбершоп, і її підтримують усі майстри Soul Cuts.',
  book: 'Записатися зі знижкою', services: 'Послуги та ціни',
  bookingTitle: 'Запис зі знижкою для ЗСУ', loading: 'Завантажуємо форму запису…',
  scopeTitle: 'Оберіть свого барбера',
  scope: 'Запишіться до майстра, якого вже знаєте, або оберіть когось із команди вперше. Вартість обраних послуг побачите у формі запису.',
  conditions: 'Якщо у підсумку не видно знижки, зателефонуйте нам перед підтвердженням запису. Під час візиту можемо попросити підтвердити право на знижку.',
  stepsTitle: 'Як записатися зі знижкою для захисників',
  steps: ['Оберіть послуги та барбера.', 'Знайдіть зручний день і час.', 'На кроці з контактними даними позначте «Я захисник України» й перевірте суму перед підтвердженням.'],
  thanksTitle: 'Вам завжди раді у Soul Cuts',
  thanks: 'Якщо ви у відпустці, проїздом в Одесі чи живете поруч — будемо раді бачити вас. Ми цінуємо ваш час і хочемо, щоб візит став нагодою подбати про себе та трохи перепочити.',
  locationTitle: 'Де нас знайти в Одесі', map: 'Прокласти маршрут', contacts: 'Усі контакти', faqTitle: 'Питання про знижку для ЗСУ',
  faq: [
    { question: 'Чи можна записатися до будь-якого майстра?', answer: 'Так. Це знижка від барбершопу Soul Cuts, яку підтримують усі наші барбери.' },
    { question: 'Який розмір знижки для ЗСУ?', answer: 'Актуальний відсоток знижки та підсумкову вартість уточнюйте у формі запису або телефоном перед візитом.' },
    { question: 'Як отримати знижку під час запису?', answer: 'У формі запису позначте «Я захисник України» та перевірте підсумкову вартість. Підтвердження права на знижку може знадобитися під час візиту.' },
    { question: 'Де знаходиться барбершоп?', answer: `Soul Cuts знаходиться в Одесі за адресою ${address.value}. Для маршруту скористайтеся посиланням на карту на цій сторінці.` },
  ],
})

useSeo(() => page.value.title, () => page.value.description, { path: '/znyzhka-dlia-zsu' })
useFaqStructuredData(() => page.value.faq)
</script>

<template>
  <div>
    <section data-header-theme="light" class="section-y pt-24 sm:pt-28 md:pt-32">
      <div class="site-container">
        <div class="max-w-4xl space-y-6">
          <SectionLabel>{{ page.label }}</SectionLabel>
          <h1 class="type-page-title text-4xl leading-tight md:text-6xl">{{ page.heading }}</h1>
          <p class="max-w-3xl text-base leading-8 text-neutral-700">{{ page.intro }}</p>
          <div class="flex flex-col gap-3 sm:flex-row">
            <BaseButton aria-haspopup="dialog" @click="bookingOpen = true">{{ page.book }}</BaseButton>
            <BaseButton to="/services" variant="light">{{ page.services }}</BaseButton>
          </div>
        </div>
      </div>
    </section>
    <section data-header-theme="light" class="section-y bg-white">
      <div class="site-container grid gap-12 lg:grid-cols-2">
        <div class="space-y-5">
          <h2 class="section-title md:text-4xl">{{ page.scopeTitle }}</h2>
          <p class="leading-8 text-neutral-700">{{ page.scope }}</p>
          <p class="border-l-2 border-amber-700 pl-5 text-sm leading-7 text-neutral-600">
            {{ page.conditions }}
            <a :href="phoneHref" class="whitespace-nowrap underline">{{ terms.home.contact.phone }}</a>
          </p>
          <LocaleLink to="/services" class="inline-block"><BaseHoverUnderlineText>{{ page.services }}</BaseHoverUnderlineText></LocaleLink>
        </div>
        <div>
          <h2 class="section-title md:text-4xl">{{ page.stepsTitle }}</h2>
          <ol class="mt-6 list-decimal space-y-4 pl-6 leading-8 text-neutral-700">
            <li v-for="step in page.steps" :key="step">{{ step }}</li>
          </ol>
        </div>
      </div>
    </section>
    <section data-header-theme="dark" class="section-y bg-neutral-950 text-white">
      <div class="site-container grid gap-12 lg:grid-cols-2">
        <div class="space-y-5">
          <h2 class="section-title-inverse md:text-4xl">{{ page.thanksTitle }}</h2>
          <p class="leading-8 text-white/75">{{ page.thanks }}</p>
          <BaseButton variant="light" aria-haspopup="dialog" @click="bookingOpen = true">{{ page.book }}</BaseButton>
        </div>
        <div class="space-y-5">
          <h2 class="text-2xl font-semibold">{{ page.locationTitle }}</h2>
          <p>{{ address }}</p>
          <a :href="phoneHref" class="inline-block"><BaseHoverUnderlineText>{{ terms.home.contact.phone }}</BaseHoverUnderlineText></a>
          <dl class="space-y-2 text-sm text-white/75">
            <div v-for="[day, time] in terms.home.contact.hours" :key="day" class="flex max-w-sm justify-between gap-4"><dt>{{ day }}</dt><dd>{{ time }}</dd></div>
          </dl>
          <div class="flex flex-wrap gap-5">
            <a :href="terms.home.contact.mapUrl" target="_blank" rel="noopener noreferrer"><BaseHoverUnderlineText>{{ page.map }}</BaseHoverUnderlineText></a>
            <LocaleLink to="/contacts"><BaseHoverUnderlineText>{{ page.contacts }}</BaseHoverUnderlineText></LocaleLink>
          </div>
        </div>
      </div>
    </section>
    <section data-header-theme="light" class="section-y">
      <div class="site-container max-w-4xl">
        <h2 class="section-title mb-8 md:text-4xl">{{ page.faqTitle }}</h2>
        <BaseAccordion
          v-for="(item, index) in page.faq"
          :key="item.question"
          v-model="openFaq[index]"
          class="border-b border-neutral-300"
          summary-class="items-center gap-4 py-5 text-lg font-semibold focus-visible:ring-2 focus-visible:ring-neutral-950/40"
          content-class="pb-5 leading-8 text-neutral-700"
        >
          <template #summary>{{ item.question }}</template>
          <p>{{ item.answer }}</p>
        </BaseAccordion>
      </div>
    </section>
    <RegisteredModal name="discountBooking" v-model="bookingOpen" type="right" :dialog-label="page.bookingTitle" :close-label="terms.common.close">
      <template #header>
        <h2 class="text-lg font-semibold">{{ page.bookingTitle }}</h2>
      </template>
      <div class="flex h-full min-h-0 flex-col bg-neutral-950 text-white">
        <Suspense>
          <LazyBookingSection analytics-source="regular_booking" id-prefix="discount-booking" mode="drawer" :listen-for-external-select="false" />
          <template #fallback>
            <p class="p-4 text-sm" role="status">{{ page.loading }}</p>
          </template>
        </Suspense>
      </div>
    </RegisteredModal>
  </div>
</template>
