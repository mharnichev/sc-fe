<script setup lang="ts">
import { setHeader } from 'h3'
import {
  getPublicSiteRedirectLocation,
  isPublicSiteRedirectPath,
  isSamePublicSiteRedirectPath,
  publicSiteRedirectSourcePath,
} from '@shared-utils'
import FeedbackState from '~/components/ui/FeedbackState.vue'

const props = defineProps<{
  error: {
    statusCode?: number
  }
}>()

const { locale } = useTerms()
const route = useRoute()
const nuxtApp = useNuxtApp()
const config = useRuntimeConfig()
if (import.meta.server && props.error.statusCode === 503) {
  const event = useRequestEvent()
  if (event) {
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
  }
}
const isNotFound = computed(() => props.error.statusCode === 404)
const sourcePath = isNotFound.value
  ? publicSiteRedirectSourcePath(route.path, config.app.baseURL)
  : null
const lookupPath = sourcePath && isPublicSiteRedirectPath(sourcePath) ? sourcePath : null
const { data: resolvedLocation } = await useAsyncData(`barbershop-site-redirect:${lookupPath || 'not-found'}`, async () => {
  if (!lookupPath) return null

  try {
    const response = await $fetch<unknown>('/public/seo/redirects/resolve', {
      baseURL: import.meta.server ? config.apiBase : config.public.apiBase,
      query: { path: lookupPath },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      retry: 0,
      timeout: 400,
    })

    return getPublicSiteRedirectLocation(response)
  }
  catch {
    return null
  }
})
const redirectLocation = resolvedLocation.value && lookupPath
  && !isSamePublicSiteRedirectPath(lookupPath, resolvedLocation.value)
  ? resolvedLocation.value
  : null

if (redirectLocation) {
  if (import.meta.server) {
    const event = useRequestEvent()
    if (event) setHeader(event, 'Cache-Control', 'no-store')
  }

  await nuxtApp.runWithContext(() => navigateTo(redirectLocation, {
    redirectCode: 301,
    replace: true,
    external: true,
  }))
}

const title = computed(() => locale.value === 'uk'
  ? (isNotFound.value ? 'Такої сторінки немає' : 'Щось пішло не так')
  : (isNotFound.value ? 'This page does not exist' : 'Something went wrong'))
const description = computed(() => locale.value === 'uk'
  ? (isNotFound.value ? 'Поверніться на головну або перейдіть до запису.' : 'Спробуйте оновити сторінку. Якщо не допоможе — поверніться трохи пізніше.')
  : (isNotFound.value ? 'Return home or continue to booking.' : 'Refresh the page. If that does not help, come back a little later.'))
</script>

<template>
  <main class="barbershop-error-page">
    <FeedbackState
      :kind="isNotFound ? 'empty' : 'error'"
      face="sad-droopy-face"
      :title="title"
      :description="description"
      :seed="error.statusCode"
    >
      <button type="button" class="barbershop-error-page__button" @click="clearError({ redirect: '/' })">
        {{ locale === 'uk' ? 'На головну' : 'Home' }}
      </button>
      <LocaleLink class="barbershop-error-page__link" to="/#booking">
        {{ locale === 'uk' ? 'Записатися' : 'Book now' }}
      </LocaleLink>
    </FeedbackState>
  </main>
</template>

<style scoped>
.barbershop-error-page {
  display: grid;
  min-height: 100svh;
  place-items: center;
  background: #f5f5f4;
  padding: 1rem;
  color: #0a0a0a;
}

.barbershop-error-page :deep(.feedback-state) {
  --feedback-state-surface: #ffffff;
  max-width: 52rem;
  background: #ffffff;
}

.barbershop-error-page__button,
.barbershop-error-page__link {
  min-height: 2.75rem;
  border: 1px solid #0a0a0a;
  padding: 0.75rem 1rem;
  color: #0a0a0a;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-decoration: none;
  text-transform: uppercase;
}

.barbershop-error-page__button {
  background: #0a0a0a;
  color: #ffffff;
  cursor: pointer;
}
</style>
