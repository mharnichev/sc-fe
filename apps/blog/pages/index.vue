<script setup lang="ts">
import { useBlogPageLastModified } from '~/composables/useBlogPageLastModified'
import { blogCanonicalUrl, blogLocalizedPageHead, blogPageMeta } from '~/utils/blogSeo'
import { formatPostDate, formatReadMinutes, getFeaturedPost, getLatestPosts } from '~/data/posts'

const { locale, localizedPath, terms } = useBlogLocale()
const { trackBlogEvent } = useBlogAnalytics()
const featuredPost = computed(() => getFeaturedPost(locale.value))
const coverSizes = '(min-width: 1240px) 658px, (min-width: 1024px) calc(57.5vw - 55.2px), (min-width: 768px) calc(100vw - 48px), calc(100vw - 32px)'
const homepagePosts = computed(() => getLatestPosts(locale.value).slice(0, 6))

const handleFeaturedPostClick = (source: string) => {
  trackBlogEvent('post_click', {
    post_slug: featuredPost.value.slug,
    source,
  })
}

const siteUrl = String(useRuntimeConfig().public.siteUrl)
const canonicalUrl = computed(() => blogCanonicalUrl(siteUrl, '/', locale.value))

useHead(() => blogLocalizedPageHead(siteUrl, '/', locale.value))
useBlogPageLastModified('/')

useSeoMeta({
  ...blogPageMeta(() => terms.value.homeTitle, () => terms.value.homeDescription),
  ogUrl: () => canonicalUrl.value,
})

useHead(() => ({
  link: [
    {
      rel: 'preload',
      as: 'image',
      type: 'image/avif',
      imagesrcset: featuredPost.value.coverImageMobileAvifSrcset,
      imagesizes: coverSizes,
      media: '(max-width: 767px)',
      fetchpriority: 'high',
    },
    {
      rel: 'preload',
      as: 'image',
      type: 'image/avif',
      imagesrcset: featuredPost.value.coverImageAvifSrcset,
      imagesizes: coverSizes,
      media: '(min-width: 768px)',
      fetchpriority: 'high',
    },
  ],
}))
</script>

<template>
  <div>
    <section class="bg-neutral-950">
      <div class="site-container grid gap-6 pb-6 pt-[90px] md:gap-8 md:pb-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-stretch lg:pb-10">
        <NuxtLink
          class="group h-[200px] overflow-hidden bg-neutral-900 md:h-auto md:min-h-[24rem] lg:min-h-[36rem]"
          :to="localizedPath(`/posts/${featuredPost.slug}`)"
          @click="handleFeaturedPostClick('featured_cover')"
        >
          <picture class="block h-full w-full">
            <source :srcset="featuredPost.coverImageAvifSrcset" :sizes="coverSizes" media="(min-width: 768px)" type="image/avif">
            <source :srcset="featuredPost.coverImageMobileAvifSrcset" :sizes="coverSizes" media="(max-width: 767px)" type="image/avif">
            <source :srcset="featuredPost.coverImageSrcset" :sizes="coverSizes" media="(min-width: 768px)" type="image/webp">
            <img
              :src="featuredPost.coverImageMobile"
              :srcset="featuredPost.coverImageMobileSrcset"
              :sizes="coverSizes"
              :alt="featuredPost.coverImageAlt"
              class="h-full w-full object-cover"
              width="680"
              height="907"
              loading="eager"
              fetchpriority="high"
              decoding="async"
            >
          </picture>
        </NuxtLink>

        <div class="flex flex-col justify-between py-2 md:py-6 lg:py-8">
          <div>
            <p class="eyebrow">{{ terms.featuredPost }}</p>
            <h1 class="type-section-title mt-4 text-2xl leading-tight text-white sm:mt-5 sm:text-3xl lg:text-4xl uppercase">
              {{ featuredPost.title }}
            </h1>
            <p class="mt-4 max-w-xl text-sm leading-6 text-neutral-300 sm:mt-6 sm:text-base sm:leading-7">
              {{ featuredPost.excerpt }}
            </p>
          </div>

          <div class="mt-5 sm:mt-8">
            <div class="type-meta flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-400">
              <span class="text-white/65">{{ featuredPost.category }}</span>
              <time :datetime="featuredPost.publishedAt">{{ formatPostDate(featuredPost.publishedAt, locale) }}</time>
              <span>{{ formatReadMinutes(featuredPost.readMinutes, locale) }}</span>
            </div>
            <BaseButton
              :to="localizedPath(`/posts/${featuredPost.slug}`)"
              class="mt-6"
              variant="light"
              @click="handleFeaturedPostClick('featured_cta')"
            >
              {{ terms.readFeature }}
            </BaseButton>
          </div>
        </div>
      </div>
    </section>

    <section v-if="homepagePosts.length" class="section-y">
      <div class="site-container">
        <div class="flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p class="eyebrow">{{ terms.latest }}</p>
            <h2 class="section-heading mt-3">{{ terms.newStories }}</h2>
          </div>
          <NuxtLink class="type-meta w-fit text-sm text-white" :to="localizedPath('/posts')">
            <BaseHoverUnderlineText>{{ terms.viewAllPosts }}</BaseHoverUnderlineText>
          </NuxtLink>
        </div>

        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <PostCard v-for="post in homepagePosts" :key="post.slug" :post="post" compact borderless />
        </div>
      </div>
    </section>
  </div>
</template>
