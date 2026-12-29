<script setup lang="ts">
import { modalRegistry } from '~/utils/modal-registry'
import favicon from '../barbershop/assets/sc-ico.ico'

// Capture and clear newsletter proofs before the async dialog is requested.
useBlogSubscription()
const { isOpen } = useSubscribeModal()
const localeHead = useLocaleHead({ seo: false })

useHead({
  link: [
    {
      rel: 'icon',
      type: 'image/x-icon',
      href: favicon,
    },
    {
      rel: 'preload',
      as: 'font',
      type: 'font/woff2',
      href: '/blog/fonts/cy-grotesk/cy-grotesk-key-400.c28dc18eed.woff2',
      crossorigin: 'anonymous',
    },
    {
      rel: 'preload',
      as: 'font',
      type: 'font/woff2',
      href: '/blog/fonts/cy-grotesk/cy-grotesk-key-700.b99354bb8a.woff2',
      crossorigin: 'anonymous',
    },
    {
      rel: 'preload',
      as: 'font',
      type: 'font/woff2',
      href: '/blog/fonts/cy-grotesk/cy-grotesk-key-900.8c05da4989.woff2',
      crossorigin: 'anonymous',
    },
  ],
})

useHead(() => ({
  htmlAttrs: localeHead.value.htmlAttrs,
}))
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <Transition appear
    enter-active-class="transition duration-300 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-200 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <component v-if="isOpen" :is="modalRegistry.subscription" />
  </Transition>
</template>
