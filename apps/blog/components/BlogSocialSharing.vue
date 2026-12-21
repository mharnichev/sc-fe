<script setup lang="ts">
const props = defineProps<{
  title: string
  isLight?: boolean
}>()

const route = useRoute()
const runtimeConfig = useRuntimeConfig()
const { terms } = useBlogLocale()
const { trackBlogEvent } = useBlogAnalytics()
const copied = ref(false)

const shareUrl = computed(() => new URL(route.path, runtimeConfig.public.siteUrl).toString())
const encodedShareUrl = computed(() => encodeURIComponent(shareUrl.value))
const encodedTitle = computed(() => encodeURIComponent(props.title))

const shareLinks = computed(() => [
  {
    label: 'Facebook',
    icon: 'facebook',
    href: `https://www.facebook.com/sharer.php?u=${encodedShareUrl.value}`,
  },
  {
    label: 'X',
    icon: 'x',
    href: `https://twitter.com/intent/tweet?text=${encodedTitle.value}&url=${encodedShareUrl.value}`,
  },
  {
    label: terms.value.shareEmail,
    icon: 'email',
  },
])

const copyLink = async () => {
  if (!import.meta.client || !navigator.clipboard) {
    return
  }

  await navigator.clipboard.writeText(shareUrl.value)
  trackBlogEvent('share_click', {
    method: 'copy_link',
    title: props.title,
  })
  copied.value = true
  window.setTimeout(() => {
    copied.value = false
  }, 1800)
}

const handleShareClick = (method: string, icon: string) => {
  trackBlogEvent('share_click', {
    method,
    title: props.title,
  })
  if (icon === 'email') {
    window.location.href = `mailto:?subject=${encodedTitle.value}&body=${encodeURIComponent(`${terms.value.shareEmailBody} ${shareUrl.value}`)}`
  }
}
</script>

<template>
  <section
    class="social-sharing mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-14"
    :class="isLight ? 'text-neutral-950' : 'text-white'"
    :aria-label="terms.shareStory"
  >
    <h2
      class="sharing-title type-eyebrow text-xs"
      :class="isLight ? 'text-neutral-600' : 'text-white/55'"
    >
      {{ terms.shareStory }}
    </h2>
    <div class="mt-5 flex items-center justify-center gap-3">
      <BaseButton
        v-for="link in shareLinks"
        :key="link.label"
        :href="link.href"
        :title="`${terms.shareTo} ${link.label}`"
        :variant="isLight ? 'outline-dark' : 'outline-light'"
        shape="circle"
        :target="link.href ? '_blank' : undefined"
        :rel="link.href ? 'noopener noreferrer' : undefined"
        @click="handleShareClick(link.label, link.icon)"
      >
        <span class="sr-only">{{ link.label }}</span>
        <svg
          v-if="link.icon === 'facebook'"
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M14.25 8.25V6.9c0-.66.54-1.2 1.2-1.2h1.8V2.25h-2.7a4.05 4.05 0 0 0-4.05 4.05v1.95H7.8v3.6h2.7v9.9h3.75v-9.9h2.7l.45-3.6z" />
        </svg>
        <svg
          v-else-if="link.icon === 'x'"
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M17.53 3h3.13l-6.84 7.82L21.88 21h-6.31l-4.94-6.46L4.97 21H1.84l7.31-8.36L1.42 3h6.47l4.47 5.91zm-1.1 16.21h1.73L6.95 4.7H5.09z" />
        </svg>
        <svg
          v-else
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4.75 6.75h14.5v10.5H4.75z"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linejoin="round"
          />
          <path
            d="m5.25 7.25 6.75 5.5 6.75-5.5"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </BaseButton>
      <BaseButton
        type="button"
        :variant="isLight ? 'outline-dark' : 'outline-light'"
        shape="circle"
        :aria-label="copied ? terms.copiedLink : terms.copyLink"
        :title="copied ? terms.copiedLink : terms.copyLink"
        @click="copyLink"
      >
        <span class="sr-only">{{ copied ? terms.copiedLink : terms.copyLink }}</span>
        <svg
          v-if="copied"
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M20 6 9 17l-5-5"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <svg
          v-else
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 4.93"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07L13 19.07"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </BaseButton>
    </div>
  </section>
</template>
