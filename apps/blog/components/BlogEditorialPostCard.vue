<script setup lang="ts">
import type { BlogEditorialPostListItem } from '~/data/blogEditorial'
import { formatPostDate } from '~/data/posts'
import { blogImageUrl } from '~/utils/blogSeo'

const props = defineProps<{
  post: BlogEditorialPostListItem
}>()

const { locale, localizedPath, terms } = useBlogLocale()
const { trackBlogEvent } = useBlogAnalytics()
const siteUrl = String(useRuntimeConfig().public.siteUrl)
const coverUrl = computed(() => props.post.cover_url ? blogImageUrl(siteUrl, props.post.cover_url) : null)
const postPath = computed(() => localizedPath(
  `/posts/${props.post.slug}`,
  locale.value === 'en' && !props.post.has_english_translation ? 'uk' : locale.value,
))

const handlePostClick = () => {
  trackBlogEvent('post_click', {
    post_slug: props.post.slug,
    source: 'post_card',
  })
}
</script>

<template>
  <article class="group h-full bg-neutral-900">
    <NuxtLink
      class="grid h-full border border-neutral-800 transition hover:border-white/45"
      :to="postPath"
      @click="handlePostClick"
    >
      <div class="aspect-[4/3] overflow-hidden bg-neutral-800">
        <img
          v-if="coverUrl"
          :src="coverUrl"
          :alt="post.cover_alt || ''"
          class="h-full w-full object-cover transition-[filter] duration-1000 ease-in-out"
          width="1600"
          height="1060"
          loading="lazy"
          decoding="async"
        >
      </div>
      <div class="flex h-full flex-col p-5">
        <div class="type-meta flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          <span class="text-white/50">{{ locale === 'uk' ? 'Матеріал' : 'Article' }}</span>
          <time :datetime="post.published_at">{{ formatPostDate(post.published_at, locale) }}</time>
        </div>
        <h2 class="type-section-title mt-3 text-2xl leading-tight text-white">
          {{ post.title }}
        </h2>
        <p v-if="post.summary" class="mt-3 line-clamp-3 text-sm leading-7 text-neutral-400">
          {{ post.summary }}
        </p>
        <p class="type-meta mt-5 text-xs text-white/70">
          {{ terms.readArticle }}
        </p>
      </div>
    </NuxtLink>
  </article>
</template>
