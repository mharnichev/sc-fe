<script setup lang="ts">
import { useBlogPageLastModified } from '~/composables/useBlogPageLastModified'
import { blogCanonicalUrl, blogLocalizedPageHead, blogPageMeta } from '~/utils/blogSeo'
import FeedbackState from '~/components/ui/FeedbackState.vue'
import { getLocalizedPosts } from '~/data/posts'
import { useBlogEditorialContent } from '~/composables/useBlogEditorialContent'
import { postMetadata } from '~/data/postMetadata'

const { locale, terms } = useBlogLocale()
const staticPosts = computed(() => getLocalizedPosts(locale.value))
const staticSlugs = new Set(Object.values(postMetadata).map(post => post.slug))
const editorialContent = useBlogEditorialContent()
const { data: editorialPosts, error: editorialError } = await useAsyncData(
  'blog-editorial-post-list',
  () => editorialContent.listPublished(locale.value),
  { watch: [locale] },
)
const posts = computed(() => [
  ...staticPosts.value.map(post => ({ kind: 'static' as const, slug: post.slug, publishedAt: post.publishedAt, post })),
  ...(editorialPosts.value || [])
    .filter(post => !staticSlugs.has(post.slug))
    .map(post => ({ kind: 'editorial' as const, slug: post.slug, publishedAt: post.published_at, post })),
].sort((first, second) => Date.parse(second.publishedAt) - Date.parse(first.publishedAt)))
const emptyPostsTitle = computed(() => locale.value === 'uk' ? 'Поки без нових історій' : 'No new stories yet')
const emptyPostsDescription = computed(() => locale.value === 'uk'
  ? 'Ми вже готуємо наступний матеріал. Загляньте трохи пізніше.'
  : 'We are already preparing the next story. Check back soon.')

const siteUrl = String(useRuntimeConfig().public.siteUrl)
const canonicalUrl = computed(() => blogCanonicalUrl(siteUrl, '/posts', locale.value))

useHead(() => blogLocalizedPageHead(siteUrl, '/posts', locale.value))
const pageLastmod = useBlogPageLastModified('/posts')
const latestEditorialDate = computed(() => (editorialPosts.value || [])
  .filter(post => !staticSlugs.has(post.slug))
  .map(post => Date.parse(post.modified_at))
  .filter(Number.isFinite)
  .map(timestamp => new Date(timestamp).toISOString())
  .sort()
  .at(-1) || null)
const listLastmod = computed(() => [pageLastmod, latestEditorialDate.value]
  .filter((value): value is string => Boolean(value))
  .sort()
  .at(-1) || pageLastmod)
if (editorialError.value && import.meta.server) {
  setResponseStatus(503)
  useResponseHeader('Cache-Control').value = 'no-store'
  useResponseHeader('Retry-After').value = '30'
}
if (listLastmod.value) {
  useResponseHeader('Last-Modified').value = new Date(listLastmod.value).toUTCString()
}

useSeoMeta({
  ...blogPageMeta(() => terms.value.allPosts, () => terms.value.postsDescription),
  ogUrl: () => canonicalUrl.value,
})
</script>

<template>
  <div>
    <section class="border-b border-neutral-800 bg-neutral-950 py-12 sm:py-16">
      <div class="site-container">
        <p class="type-meta text-xs text-white/50">{{ terms.archive }}</p>
        <h1 class="mt-4 text-5xl font-black leading-none text-white sm:text-7xl">
          {{ terms.allPosts }}
        </h1>
        <p class="mt-5 max-w-2xl text-base leading-8 text-neutral-400">
          {{ terms.postsDescription }}
        </p>
      </div>
    </section>

    <section class="section-y">
      <div class="site-container">
        <div v-if="posts.length" class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <template v-for="item in posts" :key="item.slug">
            <PostCard v-if="item.kind === 'static'" :post="item.post" />
            <BlogEditorialPostCard v-else :post="item.post" />
          </template>
        </div>
        <FeedbackState
          v-else
          class="border border-neutral-800 bg-neutral-950 text-white"
          kind="empty"
          face="sad-droopy-face"
          :title="emptyPostsTitle"
          :description="emptyPostsDescription"
          style="--feedback-state-surface: #0a0a0a"
        />
        <p v-if="editorialError" class="mt-5 text-center text-sm text-neutral-500" role="status">
          {{ locale === 'uk' ? 'Нові матеріали поки недоступні.' : 'New articles are temporarily unavailable.' }}
        </p>
      </div>
    </section>
  </div>
</template>
