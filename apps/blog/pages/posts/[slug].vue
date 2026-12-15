<script setup lang="ts">
import { blogArticleSchema, blogCanonicalPageHead, blogCanonicalUrl, blogImageUrl, blogLocalizedPageHead, blogPageMeta, serializeBlogJsonLd, validArticleModifiedAt } from '~/utils/blogSeo'
import { formatPostDate, getPostBySlug, getRelatedPosts, loadBlogPostImage, localizePost, type BlogPost, type BlogPostImageKey } from '~/data/posts'
import { blogLastModifiedHeader } from '~/data/pageMetadata'
import { blogPostLastmod } from '~/data/postMetadata'
import { useBlogEditorialContent } from '~/composables/useBlogEditorialContent'
import type { BlogEditorialPostDetail } from '~/data/blogEditorial'

type AssetModule = { default: string }

const { locale, localizedPath, localizedSitePath, terms } = useBlogLocale()
const { trackBlogEvent } = useBlogAnalytics()
const route = useRoute()
const slug = Array.isArray(route.params.slug) ? route.params.slug[0] : route.params.slug

if (typeof slug !== 'string' || !slug) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Post not found',
  })
}

const rawPost = getPostBySlug(slug)
const runtimeConfig = useRuntimeConfig()
const siteUrl = String(runtimeConfig.public.siteUrl)
const editorialContent = useBlogEditorialContent()
const redirectTarget = ref<string | null>(null)
const isRedirecting = ref(false)
const { data: editorialPost, error: editorialError } = await useAsyncData<BlogEditorialPostDetail | null>(
  `blog-editorial-post-${slug}`,
  async () => {
    if (rawPost) return null
    try {
      return await editorialContent.getPublished(slug, locale.value)
    }
    catch (error) {
      const failure = error as { statusCode?: number, response?: { status?: number } }
      const statusCode = failure.response?.status ?? failure.statusCode
      if (statusCode !== 404) throw error

      let location: string | null = null
      try {
        location = await editorialContent.resolveRedirect(`/blog/posts/${encodeURIComponent(slug)}`)
      }
      catch (redirectError) {
        const redirectFailure = redirectError as { statusCode?: number, response?: { status?: number } }
        if ((redirectFailure.response?.status ?? redirectFailure.statusCode) !== 404) throw redirectError
      }
      if (location) {
        const target = new URL(location, siteUrl)
        const siteOrigin = new URL(siteUrl).origin
        const defaultBlogPrefix = new URL(blogCanonicalUrl(siteUrl, '/', 'uk')).pathname.replace(/\/$/, '')
        const englishBlogPrefix = new URL(blogCanonicalUrl(siteUrl, '/', 'en')).pathname.replace(/\/$/, '')
        const blogPrefix = [englishBlogPrefix, defaultBlogPrefix]
          .find(prefix => target.pathname === prefix || target.pathname.startsWith(`${prefix}/`))
        const targetPath = blogPrefix ? target.pathname.slice(blogPrefix.length) || '/' : null
        if (target.origin === siteOrigin && targetPath) {
          const localizedTarget = localizedPath(targetPath, locale.value)
          if (localizedTarget && localizedTarget !== route.path) {
            redirectTarget.value = `${localizedTarget}${target.search}${target.hash}`
          }
        }
      }
      return null
    }
  },
  { watch: [locale] },
)

if (editorialError.value) {
  useResponseHeader('Cache-Control').value = 'no-store'
  useResponseHeader('Retry-After').value = '30'
  throw createError({
    statusCode: 503,
    statusMessage: 'Blog content is temporarily unavailable',
  })
}

if (!rawPost && !editorialPost.value) {
  if (!redirectTarget.value) {
    throw createError({ statusCode: 404, statusMessage: 'Post not found' })
  }
  await navigateTo(redirectTarget.value, { redirectCode: 301 })
  isRedirecting.value = true
}

const articleSlug = rawPost?.slug ?? editorialPost.value?.slug ?? slug
const articlePath = `/posts/${articleSlug}`
const hasEnglishTranslation = computed(() => rawPost ? true : Boolean(editorialPost.value?.has_english_translation))
const seoLocale = computed(() => locale.value === 'en' && hasEnglishTranslation.value ? 'en' : 'uk')
const articleUrl = computed(() => blogCanonicalUrl(siteUrl, articlePath, seoLocale.value))
const isUnlisted = rawPost?.visibility === 'unlisted'
const isEnglishPartial = computed(() => !rawPost && locale.value === 'en' && !hasEnglishTranslation.value)
const isNoindex = computed(() => Boolean(isUnlisted || editorialPost.value?.is_noindex || isEnglishPartial.value))
const hasLocalizedAlternates = computed(() => rawPost
  ? !isUnlisted
  : Boolean(editorialPost.value?.has_english_translation && !editorialPost.value.is_noindex))
const lastmod = rawPost
  ? blogPostLastmod(rawPost)
  : editorialPost.value?.modified_at.slice(0, 10) || null
const modifiedAt = rawPost
  ? validArticleModifiedAt(rawPost.publishedAt, rawPost.modifiedAt)
  : editorialPost.value
    ? validArticleModifiedAt(editorialPost.value.published_at, editorialPost.value.modified_at)
    : undefined

if (lastmod) {
  const lastModified = useResponseHeader('Last-Modified')
  lastModified.value = rawPost
    ? blogLastModifiedHeader(lastmod)
    : new Date(modifiedAt || editorialPost.value!.published_at).toUTCString()
}

if (isNoindex.value) {
  const robotsHeader = useResponseHeader('X-Robots-Tag')
  robotsHeader.value = 'noindex, nofollow, noarchive, nosnippet'
}

const post = computed(() => localizePost(rawPost as BlogPost, locale.value))
const relatedPosts = computed(() => rawPost ? getRelatedPosts(rawPost.slug, locale.value) : [])
const editorialParagraphs = computed(() => editorialPost.value?.body
  ?.split(/\r?\n\s*\r?\n/)
  .map(paragraph => paragraph.trim())
  .filter(Boolean) || [])
const editorialCoverUrl = computed(() => editorialPost.value?.cover_url
  ? blogImageUrl(siteUrl, editorialPost.value.cover_url)
  : null)
const pageTitle = computed(() => rawPost
  ? post.value.title
  : editorialPost.value?.seo_title || editorialPost.value?.title || '')
const pageDescription = computed(() => rawPost
  ? post.value.excerpt
  : editorialPost.value?.seo_description || editorialPost.value?.summary || '')
const editorialArticleSchema = computed(() => {
  const editorial = editorialPost.value
  if (!editorial) return null
  const publisherUrl = `${new URL(blogCanonicalUrl(siteUrl, '/', seoLocale.value)).origin}/`
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${articleUrl.value}#article`,
    url: articleUrl.value,
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl.value },
    headline: editorial.title,
    description: editorial.seo_description || editorial.summary || editorial.title,
    ...(editorialCoverUrl.value ? { image: [editorialCoverUrl.value] } : {}),
    datePublished: editorial.published_at,
    ...(modifiedAt ? { dateModified: modifiedAt } : {}),
    author: { '@type': 'Organization', name: 'Soul Cuts', url: publisherUrl },
    publisher: { '@type': 'Organization', name: 'Soul Cuts', url: publisherUrl },
    inLanguage: seoLocale.value === 'uk' ? 'uk-UA' : 'en-GB',
    articleSection: 'Blog',
    isPartOf: { '@type': 'Blog', name: 'Soulcuts Journal', url: blogCanonicalUrl(siteUrl, '/', seoLocale.value) },
  }
})
const postContent = ref<HTMLElement | null>(null)
const contentBackground = ref('')
const resolvedImageSources = ref<Partial<Record<BlogPostImageKey, string>>>({})
let mediaObserver: IntersectionObserver | null = null
let hasRequestedPostMedia = false

const articleImagesByParagraphIndex = computed(() => {
  const imagesByParagraph = new Map<number, Array<NonNullable<typeof post.value.articleImages>[number] & { placement: 'left' | 'right', src: string }>>()

  post.value.articleImages?.forEach((image, imageIndex) => {
    const src = resolvedImageSources.value[image.imageKey]
    if (!src) return

    const paragraphImages = imagesByParagraph.get(image.afterParagraphIndex) ?? []

    paragraphImages.push({
      ...image,
      src,
      placement: imageIndex % 2 === 0 ? 'right' : 'left',
    })
    imagesByParagraph.set(image.afterParagraphIndex, paragraphImages)
  })

  return imagesByParagraph
})

const resolvedGalleryImages = computed(() =>
  post.value.galleryImages?.flatMap((image) => {
    const src = resolvedImageSources.value[image.imageKey]
    return src ? [{ ...image, src }] : []
  }) ?? [],
)

const getArticleImagesAfter = (paragraphIndex: number) => articleImagesByParagraphIndex.value.get(paragraphIndex) ?? []
const contentBackgroundLoaders = [
  () => import('~/assets/images/background/bg-dark-1.png') as Promise<AssetModule>,
  () => import('~/assets/images/background/bg-dark-2.png') as Promise<AssetModule>,
]
const contentBackgroundIndex = [...articleSlug].reduce((sum, character) => sum + character.charCodeAt(0), 0) % contentBackgroundLoaders.length
const contentBackgroundStyle = computed(() =>
  contentBackground.value ? { backgroundImage: `url(${contentBackground.value})` } : undefined,
)

const loadPostMedia = async () => {
  if (hasRequestedPostMedia) return
  hasRequestedPostMedia = true

  const imageKeys = new Set<BlogPostImageKey>()
  post.value.articleImages?.forEach(image => imageKeys.add(image.imageKey))
  post.value.galleryImages?.forEach(image => imageKeys.add(image.imageKey))

  const [background, imageEntries] = await Promise.all([
    contentBackgroundLoaders[contentBackgroundIndex]?.(),
    Promise.all([...imageKeys].map(async key => [key, await loadBlogPostImage(key)] as const)),
  ])

  contentBackground.value = background?.default || ''
  resolvedImageSources.value = Object.fromEntries(imageEntries)
}

const observePostMedia = () => {
  const target = postContent.value

  if (!target || typeof window.IntersectionObserver !== 'function') {
    window.setTimeout(loadPostMedia, 3200)
    return
  }

  mediaObserver = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return

    mediaObserver?.disconnect()
    mediaObserver = null
    loadPostMedia()
  })

  mediaObserver.observe(target)
}

onMounted(() => {
  if (!rawPost) return
  trackBlogEvent('post_view', {
    post_slug: rawPost.slug,
    post_title: post.value.title,
  })
  observePostMedia()
})

onBeforeUnmount(() => {
  mediaObserver?.disconnect()
})

const handlePostBookingClick = () => {
  trackBlogEvent('navigation_click', {
    destination: 'barbershop_booking',
    post_slug: articleSlug,
    source: 'post_share_cta',
  })
}

useSeoMeta({
  ...blogPageMeta(() => pageTitle.value, () => pageDescription.value),
  robots: () => isNoindex.value ? 'noindex, nofollow, noarchive, nosnippet' : 'index, follow',
  ogImage: () => rawPost ? blogImageUrl(siteUrl, post.value.coverImage) : editorialCoverUrl.value || blogImageUrl(siteUrl, 'og-default.webp'),
  twitterImage: () => rawPost ? blogImageUrl(siteUrl, post.value.coverImage) : editorialCoverUrl.value || blogImageUrl(siteUrl, 'og-default.webp'),
  ogType: 'article',
  ogUrl: () => articleUrl.value,
  ogLocale: () => seoLocale.value === 'uk' ? 'uk_UA' : 'en_GB',
  articlePublishedTime: rawPost?.publishedAt || editorialPost.value?.published_at,
  articleModifiedTime: modifiedAt,
  twitterCard: 'summary_large_image',
})

useHead(() => {
  if (isRedirecting.value) return {}
  if (editorialPost.value) {
    if (isEnglishPartial.value) {
      return {
        ...blogCanonicalPageHead(siteUrl, articlePath, 'uk'),
      }
    }
    return {
      ...(hasLocalizedAlternates.value
        ? blogLocalizedPageHead(siteUrl, articlePath, seoLocale.value)
        : blogCanonicalPageHead(siteUrl, articlePath, seoLocale.value)),
      script: [{
        key: 'blog-article',
        type: 'application/ld+json',
        innerHTML: serializeBlogJsonLd(editorialArticleSchema.value),
      }],
    }
  }
  return {
    ...(hasLocalizedAlternates.value
      ? blogLocalizedPageHead(siteUrl, articlePath, locale.value)
      : blogCanonicalPageHead(siteUrl, articlePath, locale.value)),
    script: [{
      key: 'blog-article',
      type: 'application/ld+json',
      innerHTML: serializeBlogJsonLd(blogArticleSchema(siteUrl, post.value, locale.value, modifiedAt)),
    }],
    link: [
      ...(hasLocalizedAlternates.value
        ? blogLocalizedPageHead(siteUrl, articlePath, locale.value).link
        : blogCanonicalPageHead(siteUrl, articlePath, locale.value).link),
      {
        rel: 'preload', as: 'image', type: 'image/avif',
        imagesrcset: post.value.coverImageMobileAvifSrcset,
        imagesizes: '100vw', media: '(max-width: 767px)', fetchpriority: 'high',
      },
      {
        rel: 'preload', as: 'image', type: 'image/avif',
        imagesrcset: post.value.coverImageAvifSrcset,
        imagesizes: '100vw', media: '(min-width: 768px)', fetchpriority: 'high',
      },
    ],
  }
})
</script>

<template>
  <div v-if="isRedirecting" class="site-container py-20 text-center text-sm text-neutral-500" role="status">
    Перенаправлення…
  </div>
  <article v-else-if="editorialPost" class="bg-neutral-950">
    <header class="relative min-h-[calc(100svh+8rem)] sm:min-h-[calc(100svh+10rem)]">
      <div class="sticky top-0 h-[100svh] overflow-hidden bg-neutral-950">
        <picture v-if="editorialCoverUrl" class="absolute inset-0 h-full w-full">
          <img
            :src="editorialCoverUrl"
            :alt="editorialPost.cover_alt || ''"
            class="h-full w-full object-cover"
            width="1600"
            height="1060"
            loading="eager"
            fetchpriority="high"
            decoding="async"
          >
        </picture>
        <div class="absolute inset-0 bg-black/45" aria-hidden="true" />
        <div class="relative z-10 flex h-full w-full flex-col items-start justify-end px-4 pb-12 pt-24 text-left sm:px-6 sm:pb-16 lg:px-8">
          <h1 id="blog-editorial-title" class="blog-feature-title w-full max-w-none break-words text-white">
            {{ editorialPost.title }}
          </h1>
        </div>
      </div>
    </header>

    <div class="post-content-reveal relative z-10 -mt-10 bg-repeat text-neutral-100 shadow-none sm:-mt-12">
      <div class="site-container py-12 sm:py-16">
        <div class="mx-auto max-w-3xl">
          <p v-if="editorialPost.summary" class="text-xl font-medium leading-9 text-neutral-200">
            {{ editorialPost.summary }}
          </p>
          <p class="type-meta mt-5 text-xs text-neutral-500">
            <time :datetime="editorialPost.published_at">{{ formatPostDate(editorialPost.published_at, locale) }}</time>
          </p>
          <div class="mt-8 space-y-7 text-lg leading-9 text-neutral-300">
            <p v-for="(paragraph, index) in editorialParagraphs" :key="index" class="whitespace-pre-line">
              {{ paragraph }}
            </p>
          </div>
        </div>
      </div>
      <BlogSocialSharing :title="editorialPost.title" />
      <section class="site-container pb-4 sm:pb-8">
        <div class="mx-auto max-w-3xl py-8 text-center sm:py-10">
          <h2 class="text-2xl font-black leading-tight text-white sm:text-3xl">
            {{ terms.postBookingCtaTitle }}
          </h2>
          <p class="mx-auto mt-4 max-w-2xl text-base leading-8 text-white/65">
            {{ terms.postBookingCtaText }}
          </p>
          <BaseButton
            :href="localizedSitePath('/#booking-stepper')"
            class="mt-6 w-full sm:w-auto"
            variant="light"
            effect="waves"
            @click="handlePostBookingClick"
          >
            {{ terms.bookAppointment }}
          </BaseButton>
        </div>
      </section>
    </div>
  </article>
  <template v-else>
  <article class="bg-neutral-950">
    <header class="relative min-h-[calc(100svh+8rem)] sm:min-h-[calc(100svh+10rem)]">
        <div class="sticky top-0 h-[100svh] overflow-hidden bg-neutral-950">
          <picture class="absolute inset-0 h-full w-full">
            <source :srcset="post.coverImageAvifSrcset" sizes="100vw" media="(min-width: 768px)" type="image/avif">
            <source :srcset="post.coverImageMobileAvifSrcset" sizes="100vw" media="(max-width: 767px)" type="image/avif">
            <source :srcset="post.coverImageSrcset" sizes="100vw" media="(min-width: 768px)" type="image/webp">
            <img
              :src="post.coverImageMobile"
              :srcset="post.coverImageMobileSrcset"
              sizes="100vw"
              :alt="post.coverImageAlt"
              class="h-full w-full object-cover"
              width="680"
              height="1060"
              loading="eager"
              fetchpriority="high"
            decoding="async"
          >
        </picture>
        <div class="absolute inset-0 bg-black/45" aria-hidden="true" />

        <div class="relative z-10 flex h-full w-full flex-col items-start justify-end px-4 pb-12 pt-24 text-left sm:px-6 sm:pb-16 lg:px-8">
          <h1 class="blog-feature-title w-full max-w-none break-words text-white">
            {{ post.title }}
          </h1>
        </div>
      </div>
    </header>

    <div
      ref="postContent"
      class="post-content-reveal relative z-10 -mt-10 bg-repeat text-neutral-100 shadow-none sm:-mt-12"
      :style="contentBackgroundStyle"
    >
      <div class="site-container py-12 sm:py-16">
        <div class="mx-auto max-w-3xl">
          <p class="text-xl font-medium leading-9 text-neutral-200">
            {{ post.excerpt }}
          </p>
          <div class="mt-8 space-y-7 text-lg leading-9 text-neutral-300">
            <template v-for="(contentBlock, paragraphIndex) in post.content" :key="paragraphIndex">
              <p v-if="typeof contentBlock === 'string'">
                {{ contentBlock }}
              </p>
              <h2
                v-else-if="contentBlock.type === 'heading'"
                class="clear-both pt-8 text-3xl font-black leading-tight text-white sm:pt-12 sm:text-4xl"
              >
                {{ contentBlock.text }}
              </h2>
              <blockquote
                v-else-if="contentBlock.type === 'quote'"
                class="clear-both border-l-2 border-white/35 py-2 pl-6 text-xl font-medium italic leading-9 text-neutral-100 sm:pl-8 sm:text-2xl sm:leading-10"
              >
                <p>{{ contentBlock.text }}</p>
                <footer
                  v-if="contentBlock.attribution"
                  class="mt-4 text-sm font-semibold not-italic leading-6 text-neutral-400"
                >
                  — {{ contentBlock.attribution }}
                </footer>
              </blockquote>
              <ul
                v-else
                class="clear-both list-disc space-y-3 pl-6 marker:text-white/45"
              >
                <li v-for="item in contentBlock.items" :key="item">
                  {{ item }}
                </li>
              </ul>
              <BlogArticleImages
                :images="getArticleImagesAfter(paragraphIndex)"
                :layout="post.articleImageLayout"
                :image-fit="post.imageFit"
              />
            </template>
          </div>
        </div>
      </div>
      <BlogSocialSharing :title="post.title" />
      <section class="site-container pb-4 sm:pb-8">
        <div class="mx-auto max-w-3xl py-8 text-center sm:py-10">
          <h2 class="text-2xl font-black leading-tight text-white sm:text-3xl">
            {{ terms.postBookingCtaTitle }}
          </h2>
          <p class="mx-auto mt-4 max-w-2xl text-base leading-8 text-white/65">
            {{ terms.postBookingCtaText }}
          </p>
          <BaseButton
            :href="localizedSitePath('/#booking-stepper')"
            class="mt-6 w-full sm:w-auto"
            variant="light"
            effect="waves"
            @click="handlePostBookingClick"
          >
            {{ terms.bookAppointment }}
          </BaseButton>
        </div>
      </section>
      <ClientOnly v-if="resolvedGalleryImages.length">
        <LazyBlogPhotoCarousel
          :images="resolvedGalleryImages"
          :image-fit="post.imageFit"
        />
      </ClientOnly>
    </div>
  </article>

  <section v-if="relatedPosts.length" class="section-y bg-neutral-950">
    <div class="site-container">
      <div class="text-center">
        <h2 class="text-3xl font-black leading-tight text-white sm:text-4xl lg:text-5xl">{{ terms.recommended }}</h2>
      </div>

      <div class="recommended-posts-list mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="relatedPost in relatedPosts"
          :key="relatedPost.slug"
          class="recommended-post-card mx-auto w-full max-w-[18.75rem]"
        >
          <PostCard
            :post="relatedPost"
            compact
            recommended
          />
        </div>
      </div>
    </div>
  </section>
  </template>
</template>

<style scoped>
.post-content-reveal {
  border-top-left-radius: 0;
  border-top-right-radius: 0;
  box-shadow: none;
  transform: translateY(0);
}

.recommended-post-card :deep(img) {
  filter: grayscale(0);
}

.recommended-posts-list:hover .recommended-post-card :deep(img) {
  filter: grayscale(1);
}

.recommended-posts-list:hover .recommended-post-card:hover :deep(img) {
  filter: grayscale(0);
}

@supports (animation-timeline: view()) {
  .post-content-reveal {
    animation: post-content-rise linear both;
    animation-timeline: view();
    animation-range: entry 0% entry 70%;
  }
}

@keyframes post-content-rise {
  from {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
    opacity: 0.88;
    transform: translateY(2.5rem);
  }

  to {
    border-top-left-radius: 2rem;
    border-top-right-radius: 2rem;
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .post-content-reveal {
    animation: none;
  }
}
</style>
