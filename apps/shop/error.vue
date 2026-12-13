<script setup lang="ts">
import { setHeader } from 'h3'
import FeedbackState from '~/components/ui/FeedbackState.vue'

const props = defineProps<{
  error: {
    statusCode?: number
  }
}>()

if (import.meta.server && props.error.statusCode === 503) {
  const event = useRequestEvent()
  if (event) {
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'Retry-After', 30)
  }
}

const { locale } = useShopLocale()
const shopAsset = useShopAsset()
const isNotFound = computed(() => props.error.statusCode === 404)
const title = computed(() => {
  if (locale.value === 'en') return isNotFound.value ? 'Page not found' : 'Something went wrong'
  return isNotFound.value ? 'Сторінку не знайдено' : 'Щось пішло не так'
})
const description = computed(() => {
  if (locale.value === 'en') return isNotFound.value ? 'Browse the catalog to find a product, or go back to the home page.' : 'Please refresh the page or try again in a moment.'
  return isNotFound.value ? 'Знайдіть потрібний товар у каталозі або поверніться на головну.' : 'Оновіть сторінку або спробуйте ще раз за мить.'
})

useHead({
  title: () => `${props.error.statusCode || 500} — ${title.value}`,
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  htmlAttrs: { lang: () => locale.value },
})
</script>

<template>
  <main class="shop-error-page">
    <FeedbackState
      title-tag="h1"
      :kind="isNotFound ? 'empty' : 'error'"
      face="sad-droopy-face"
      :title="title"
      :description="description"
      :seed="error.statusCode"
    >
      <template v-if="isNotFound" #illustration>
        <div class="shop-error-page__artwork">
          <span class="shop-error-page__code">404</span>
          <img
            :src="shopAsset('/illustrations/retro-cartoon-404.png')"
            alt=""
            width="768"
            height="768"
            decoding="async"
          >
        </div>
      </template>
      <BaseButton type="button" @click="clearError({ redirect: '/' })">
        {{ locale === 'en' ? 'Home' : 'На головну' }}
      </BaseButton>
      <BaseButton type="button" variant="outline-dark" @click="clearError({ redirect: '/catalog' })">
        {{ locale === 'en' ? 'Catalog' : 'Каталог' }}
      </BaseButton>
    </FeedbackState>
  </main>
</template>

<style scoped>
.shop-error-page {
  display: grid;
  min-height: 100svh;
  place-items: center;
  background: #ffffff;
  padding: 1rem;
  color: #0a0a0a;
}
.shop-error-page :deep(.feedback-state) {
  --feedback-state-surface: #ffffff;
  max-width: 52rem;
  border: 0;
  background: #ffffff;
  padding: clamp(1rem, 3vw, 2rem);
}
.shop-error-page__artwork {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  gap: clamp(0.5rem, 2vw, 1.5rem);
}
.shop-error-page__code {
  font-size: clamp(4.5rem, 16vw, 10rem);
  font-weight: 900;
  letter-spacing: 0;
  line-height: 1;
}
.shop-error-page__artwork img {
  display: block;
  width: min(18rem, 40vw);
  height: auto;
  object-fit: contain;
}
</style>
