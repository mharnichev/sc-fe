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

const { locale } = useBlogLocale()
const route = useRoute()
const nuxtApp = useNuxtApp()
const config = useRuntimeConfig()
const isNotFound = computed(() => props.error.statusCode === 404)
const sourcePath = isNotFound.value
  ? publicSiteRedirectSourcePath(route.path, config.app.baseURL)
  : null
const lookupPath = sourcePath && isPublicSiteRedirectPath(sourcePath) ? sourcePath : null
const { data: resolvedLocation } = await useAsyncData(`blog-site-redirect:${lookupPath || 'not-found'}`, async () => {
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
  ? (isNotFound.value ? 'Цю історію не знайдено' : 'Журнал тимчасово загубив сторінку')
  : (isNotFound.value ? 'This story was not found' : 'The journal lost this page for a moment'))
const description = computed(() => locale.value === 'uk'
  ? (isNotFound.value ? 'Можливо, посилання змінилося. Усі матеріали чекають в архіві.' : 'Спробуйте оновити сторінку або повернутися трохи пізніше.')
  : (isNotFound.value ? 'The link may have changed. You can find every story in the archive.' : 'Refresh the page or come back a little later.'))
</script>

<template>
  <main class="blog-error-page">
    <FeedbackState
      :kind="isNotFound ? 'empty' : 'error'"
      face="sad-droopy-face"
      :title="title"
      :description="description"
      :seed="error.statusCode"
    >
      <button type="button" class="blog-error-page__button" @click="clearError({ redirect: '/' })">
        {{ locale === 'uk' ? 'На головну' : 'Home' }}
      </button>
      <NuxtLink class="blog-error-page__link" to="/posts">
        {{ locale === 'uk' ? 'Усі пости' : 'All posts' }}
      </NuxtLink>
    </FeedbackState>
  </main>
</template>

<style scoped>
.blog-error-page {
  display: grid;
  min-height: 100svh;
  place-items: center;
  background: #0a0a0a;
  padding: 1rem;
  color: #ffffff;
}

.blog-error-page :deep(.feedback-state) {
  --feedback-state-surface: #0a0a0a;
  max-width: 52rem;
}

.blog-error-page__button,
.blog-error-page__link {
  min-height: 2.75rem;
  border: 1px solid #ffffff;
  padding: 0.75rem 1rem;
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-decoration: none;
  text-transform: uppercase;
}

.blog-error-page__button {
  background: #ffffff;
  color: #0a0a0a;
  cursor: pointer;
}
</style>
