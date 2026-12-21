import type { MaybeRefOrGetter } from 'vue'
import { toValue } from 'vue'
import { getRequestURL, setHeader } from 'h3'
import { shopHttpLastModified, shopIndexableUrl, shopPublicPaths, validShopLastmod } from '~/utils/shopSeo'
import { shopPath, shopRoutePath } from '~/utils/shopPaths'
import { normalizeShopSeoTitle, shopSocialImage } from '~/utils/seoMetadata'

export const useSeo = (
  title: MaybeRefOrGetter<string>,
  description: MaybeRefOrGetter<string>,
  extras: Parameters<typeof useSeoMeta>[0] = {},
  indexable: () => boolean | 'noindex, follow' = () => true,
  canonicalUrl?: MaybeRefOrGetter<string | null | undefined>,
  lastModified?: MaybeRefOrGetter<string | null | undefined>,
  emitHttpLastModified = true,
  hasEnglishCopy?: MaybeRefOrGetter<boolean>,
) => {
  const route = useRoute()
  const config = useRuntimeConfig()
  const { locale } = useShopLocale()
  const defaultSocialImage = shopSocialImage(config.public.siteUrl)
  const canonical = computed(() => {
    if (indexable() !== true) return null
    const explicit = canonicalUrl ? toValue(canonicalUrl) : null
    if (explicit) return new URL(explicit, config.public.siteUrl).href

    const url = new URL(route.fullPath, config.public.siteUrl)
    const basePath = shopPath('/', locale.value).replace(/\/+$/, '')
    return shopIndexableUrl(config.public.siteUrl, basePath, shopRoutePath(route.path), url.searchParams)
  })
  const isStaticTranslatedRoute = computed(() => {
    const path = shopRoutePath(route.path).replace(/\/+$/, '') || '/'
    return shopPublicPaths.some(publicPath => publicPath === path)
  })
  const alternateLinks = computed(() => {
    if (!canonical.value || config.public.searchIndexingEnabled !== true) return []
    const available = hasEnglishCopy === undefined ? isStaticTranslatedRoute.value : toValue(hasEnglishCopy)
    if (!available) return []

    const canonicalUrl = new URL(canonical.value)
    const pathWithQuery = `${canonicalUrl.pathname}${canonicalUrl.search}`
    const ukrainian = new URL(shopPath(pathWithQuery, 'uk'), config.public.siteUrl).href
    const english = new URL(shopPath(pathWithQuery, 'en'), config.public.siteUrl).href

    return [
      { rel: 'alternate' as const, hreflang: 'uk', href: ukrainian },
      { rel: 'alternate' as const, hreflang: 'en', href: english },
      { rel: 'alternate' as const, hreflang: 'x-default', href: ukrainian },
    ]
  })
  const robots = computed(() => {
    if (!canonical.value) {
      const listing = ['/catalog', '/sale', '/top'].includes(shopRoutePath(route.path).replace(/\/+$/, ''))
      return listing || indexable() === 'noindex, follow' ? 'noindex, follow' : 'noindex, nofollow'
    }
    if (config.public.searchIndexingEnabled !== true) return 'noindex, follow'
  })

  if (import.meta.server) {
    const event = useRequestEvent()
    if (event) {
      const isCanonicalHost = getRequestURL(event).host === new URL(config.public.siteUrl).host
      watch([canonical, robots], ([url]) => {
        setHeader(event, 'X-Robots-Tag', isCanonicalHost ? (robots.value ?? 'index, follow') : 'noindex, nofollow')
        const value = lastModified ? toValue(lastModified) : null
        const date = validShopLastmod(value)
        if (url && date) {
          setHeader(event, 'X-Content-Updated-At', date)
          const httpDate = emitHttpLastModified ? shopHttpLastModified(value) : null
          if (httpDate) setHeader(event, 'Last-Modified', httpDate)
        }
      }, { immediate: true, flush: 'sync' })
    }
  }

  useHead(() => ({
    titleTemplate: normalizeShopSeoTitle(toValue(title)).length > 57 ? '%s' : '%s | Soul Cuts',
    link: [
      ...(canonical.value ? [{ rel: 'canonical' as const, href: canonical.value }] : []),
      ...alternateLinks.value,
    ],
  }))
  useSeoMeta({
    title: () => normalizeShopSeoTitle(toValue(title)),
    description,
    ogSiteName: 'Soul Cuts',
    ogType: 'website',
    ogLocale: () => locale.value === 'en' ? 'en_GB' : 'uk_UA',
    ogTitle: () => normalizeShopSeoTitle(toValue(title)),
    ogDescription: description,
    ogUrl: () => canonical.value ?? undefined,
    ogImage: defaultSocialImage,
    twitterCard: 'summary_large_image',
    twitterImage: defaultSocialImage,
    ...extras,
    robots: () => robots.value,
  })
  return canonical
}
