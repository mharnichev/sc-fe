<script setup lang="ts">
import {
  locationAddress,
  locationCity,
  locationName,
  locationOpeningHoursText,
  locationPhoneHref,
  locationSeoDescription,
  locationSeoTitle,
  locationSocialDescription,
  locationSocialImage,
  locationSocialTitle,
} from '~/utils/localEditorial'
import type { LocalBusinessStructuredDataValue } from '~/composables/useStructuredData'
import { localizedPublicPath, unlocalizedPath } from '~/utils/localeRoutes'

const route = useRoute()
const { locale } = useTerms()
const domain = useBarbershopDomain()
const slug = computed(() => String(route.params.slug || ''))
const { data: locationData, error: locationError } = await useAsyncData(
  () => `local-editorial-location-${slug.value}`,
  () => domain.getLocalLocation(slug.value),
)

if (locationError.value) {
  if (locationError.value.statusCode === 404) {
    throw createError({ statusCode: 404, statusMessage: 'Location page not found' })
  }
  throw createError({ statusCode: 503, statusMessage: 'Location page temporarily unavailable' })
}
if (!locationData.value) {
  throw createError({ statusCode: 404, statusMessage: 'Location page not found' })
}

const location = computed(() => locationData.value!)
const canonicalPath = computed(() => localizedPublicPath(location.value.public_path, locale.value))
if (unlocalizedPath(route.path) !== location.value.public_path) {
  await navigateTo(canonicalPath.value, { redirectCode: 301, replace: true })
}

if (import.meta.server) {
  const event = useRequestEvent()
  if (event) {
    const updatedAt = new Date(location.value.content_updated_at)
    useResponseHeader('Last-Modified').value = updatedAt.toUTCString()
    useResponseHeader('X-Content-Updated-At').value = location.value.content_updated_at
  }
}

const name = computed(() => locationName(location.value, locale.value))
const city = computed(() => locationCity(location.value, locale.value))
const address = computed(() => locationAddress(location.value, locale.value))
const title = computed(() => locationSeoTitle(location.value, locale.value))
const description = computed(() => locationSeoDescription(location.value, locale.value))
const socialTitle = computed(() => locationSocialTitle(location.value, locale.value))
const socialDescription = computed(() => locationSocialDescription(location.value, locale.value))
const socialImage = computed(() => locationSocialImage(location.value))
const imageAlt = computed(() => locale.value === 'en'
  ? location.value.photo_alt_en || name.value
  : location.value.photo_alt_uk || name.value)
const openingHours = computed(() => locationOpeningHoursText(location.value, locale.value))
const phoneHref = computed(() => locationPhoneHref(location.value))
const copy = computed(() => locale.value === 'en'
  ? {
      address: 'Address',
      book: 'Book an appointment',
      directions: 'Open map directions',
      hours: 'Opening hours',
      visit: 'Visit Soul Cuts',
    }
  : {
      address: 'Адреса',
      book: 'Записатися на візит',
      directions: 'Прокласти маршрут',
      hours: 'Графік роботи',
      visit: 'Візит до Soul Cuts',
    })

useSeo(title, description, {
  dateModified: () => location.value.content_updated_at,
  path: location.value.public_path,
  image: socialImage,
  imageAlt,
  indexable: computed(() => location.value.is_indexable),
  socialTitle,
  socialDescription,
})

const localBusinessData = computed<LocalBusinessStructuredDataValue>(() => ({
  publicPath: location.value.public_path,
  name: name.value,
  description: description.value,
  phone: location.value.phone,
  streetAddress: address.value,
  city: city.value,
  mapUrl: location.value.map_url,
  imageUrl: socialImage.value,
  openingHours: location.value.opening_hours.map(item => ({
    dayOfWeek: item.day_of_week,
    opens: item.opens,
    closes: item.closes,
  })),
}))
useLocalBusinessStructuredData(localBusinessData)
</script>

<template>
  <main class="bg-stone-100">
    <section data-header-theme="light" class="section-y pt-24 sm:pt-28 md:pt-32">
      <div class="site-container grid items-center gap-8 lg:grid-cols-[1fr_0.8fr] lg:gap-16">
        <div class="max-w-3xl space-y-5" data-reveal="soft">
          <p class="type-eyebrow type-eyebrow--wide text-xs text-amber-700">
            {{ copy.visit }} / {{ city }}
          </p>
          <h1 class="section-title text-4xl font-semibold leading-tight text-stone-950 md:text-6xl">
            {{ name }}
          </h1>
          <p class="max-w-3xl text-sm leading-6 text-stone-700 md:text-lg md:leading-8">
            {{ description }}
          </p>
          <div class="flex flex-col gap-3 sm:flex-row">
            <BaseButton to="/#booking">{{ copy.book }}</BaseButton>
            <BaseButton :href="location.map_url" target="_blank" rel="noopener noreferrer" variant="light">
              {{ copy.directions }}
            </BaseButton>
          </div>
        </div>
        <img
          v-if="location.photo_url"
          :src="location.photo_url"
          :alt="imageAlt"
          width="960"
          height="720"
          class="aspect-[4/3] w-full object-cover"
          fetchpriority="high"
        >
      </div>
    </section>

    <section data-header-theme="light" class="section-y-tight bg-white">
      <div class="site-container grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div data-reveal="soft">
          <SectionLabel>{{ copy.visit }}</SectionLabel>
          <h2 class="section-title mt-1 text-2xl font-semibold uppercase leading-tight tracking-normal text-neutral-950 md:text-4xl">
            {{ city }}
          </h2>
          <dl class="mt-8 space-y-5 text-sm leading-7 text-neutral-700">
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ copy.address }}</dt>
              <dd class="mt-1 font-semibold text-neutral-950">{{ address }}</dd>
            </div>
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ locale === 'en' ? 'Phone' : 'Телефон' }}</dt>
              <dd class="mt-1">
                <a :href="phoneHref" class="font-semibold text-neutral-950">
                  <BaseHoverUnderlineText>{{ location.phone }}</BaseHoverUnderlineText>
                </a>
              </dd>
            </div>
            <div>
              <dt class="type-eyebrow text-xs text-neutral-500">{{ copy.hours }}</dt>
              <dd class="mt-2">
                <div
                  v-for="entry in openingHours"
                  :key="`${entry.day}-${entry.time}`"
                  class="flex max-w-sm justify-between gap-6 border-b border-neutral-200 py-2 first:pt-0"
                >
                  <span>{{ entry.day }}</span>
                  <span class="font-semibold text-neutral-950">{{ entry.time }}</span>
                </div>
              </dd>
            </div>
          </dl>
        </div>

        <div class="bg-stone-100 p-6 sm:p-8" data-reveal="soft" data-reveal-delay="120">
          <SectionLabel>{{ locale === 'en' ? 'Online booking' : 'Онлайн-запис' }}</SectionLabel>
          <h2 class="section-title mt-2 text-2xl font-semibold text-neutral-950 sm:text-3xl">
            {{ copy.book }}
          </h2>
          <p class="mt-4 max-w-2xl text-sm leading-6 text-neutral-600 md:text-base md:leading-8">
            {{ locale === 'en'
              ? 'Choose a service, barber, date and available time in the online booking form.'
              : 'Оберіть послугу, барбера, дату й доступний час у формі онлайн-запису.' }}
          </p>
          <BaseButton class="mt-5" to="/#booking">{{ copy.book }}</BaseButton>
        </div>
      </div>
    </section>
  </main>
</template>
