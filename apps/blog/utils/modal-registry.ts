import { defineAsyncComponent } from 'vue'

export const modalRegistry = {
  subscription: defineAsyncComponent(() => import('~/components/BlogSubscribeModal.vue')),
}
