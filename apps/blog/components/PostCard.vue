<script setup lang="ts">
import type { LocalizedBlogPost } from '~/data/posts'
import { formatPostDate } from '~/data/posts'

const { locale, localizedPath, terms } = useBlogLocale()
const { trackBlogEvent } = useBlogAnalytics()

const props = defineProps<{
  post: LocalizedBlogPost
  compact?: boolean
  recommended?: boolean
  borderless?: boolean
}>()

const handlePostClick = () => {
  trackBlogEvent('post_click', {
    post_slug: props.post.slug,
    source: props.recommended ? 'recommended_posts' : 'post_card',
  })
}
</script>

<template>
  <article class="group h-full" :class="recommended ? 'bg-transparent' : 'bg-neutral-900'">
    <NuxtLink
      class="grid h-full transition"
      :class="recommended || borderless ? 'border-0' : 'border border-neutral-800 hover:border-white/45'"
      :to="localizedPath(`/posts/${post.slug}`)"
      @click="handlePostClick"
    >
      <div
        class="aspect-[4/3] overflow-hidden"
        :class="recommended ? 'w-full rounded-lg bg-transparent' : 'bg-neutral-800'"
      >
        <picture class="block h-full w-full">
          <source :srcset="post.coverImageAvifSrcset" sizes="(min-width: 1240px) 376px, (min-width: 1024px) calc((100vw - 112px) / 3), (min-width: 640px) calc((100vw - 72px) / 2), calc(100vw - 32px)" type="image/avif">
          <img
            :src="post.coverImage"
            :srcset="post.coverImageSrcset"
            sizes="(min-width: 1240px) 376px, (min-width: 1024px) calc((100vw - 112px) / 3), (min-width: 640px) calc((100vw - 72px) / 2), calc(100vw - 32px)"
            :alt="post.coverImageAlt"
            class="h-full w-full object-cover filter transition-[filter] duration-1000 ease-in-out"
            width="1600"
            height="1060"
            loading="lazy"
            decoding="async"
          >
        </picture>
      </div>
      <div class="flex h-full flex-col" :class="recommended ? 'pt-5' : 'p-5'">
        <div v-if="!recommended" class="type-meta flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          <span class="text-white/50">{{ post.category }}</span>
          <time :datetime="post.publishedAt">{{ formatPostDate(post.publishedAt, locale) }}</time>
        </div>
        <h2 class="type-section-title leading-tight text-white" :class="[compact ? 'text-xl' : 'text-2xl', recommended ? '' : 'mt-3']">
          {{ post.title }}
        </h2>
        <p class="mt-3 line-clamp-3 text-sm leading-7 text-neutral-400">
          {{ post.excerpt }}
        </p>
        <time v-if="recommended" class="type-meta mt-5 text-xs text-neutral-500" :datetime="post.publishedAt">
          {{ formatPostDate(post.publishedAt, locale) }}
        </time>
        <p v-else class="type-meta mt-5 text-xs text-white/70">
          {{ terms.readArticle }}
        </p>
      </div>
    </NuxtLink>
  </article>
</template>
