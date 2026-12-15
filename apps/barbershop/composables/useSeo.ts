import { toValue, type MaybeRefOrGetter } from 'vue'
import { isPublicLocalizedPage, localizedPublicPath, unlocalizedPath } from '~/utils/localeRoutes'
import { barbershopPageEditorialLastmod } from '~/data/pageEditorialLastmod'
import defaultOgImage from '~/assets/images/main/sc-open-img.webp'

interface SeoOptions {
  breadcrumbs?: MaybeRefOrGetter<readonly { name: string, path: string }[]>
  dateModified?: MaybeRefOrGetter<string | undefined>
  image?: MaybeRefOrGetter<string | undefined>
  imageAlt?: MaybeRefOrGetter<string>
  indexable?: MaybeRefOrGetter<boolean>
  socialTitle?: MaybeRefOrGetter<string>
  socialDescription?: MaybeRefOrGetter<string>
  path?: MaybeRefOrGetter<string>
  type?: MaybeRefOrGetter<'website' | 'article' | 'profile'>
}

const normalizeRoutePath = (path: string) => {
  const cleanPath = path.split('#')[0]?.split('?')[0] || '/'
  const withLeadingSlash = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`
  return withLeadingSlash === '/' ? withLeadingSlash : withLeadingSlash.replace(/\/+$/, '')
}

export const useSeo = (
  title: MaybeRefOrGetter<string>,
  description: MaybeRefOrGetter<string>,
  options: SeoOptions = {},
) => {
  const route = useRoute()
  const { absoluteUrl } = useSiteUrl()
  const { locale, terms } = useTerms()

  const pagePath = () => localizedPublicPath(normalizeRoutePath(toValue(options.path) || route.path), locale.value)
  const pageUrl = () => absoluteUrl(pagePath())
  const imageUrl = () => absoluteUrl(toValue(options.image) || defaultOgImage)
  const socialTitle = () => toValue(options.socialTitle) || toValue(title)
  const socialDescription = () => toValue(options.socialDescription) || toValue(description)

  useSeoMeta({
    title: () => toValue(title),
    description: () => toValue(description),
    robots: () => toValue(options.indexable) === false
      ? 'noindex, nofollow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    author: () => terms.value.common.brand,
    ogTitle: socialTitle,
    ogDescription: socialDescription,
    ogSiteName: () => terms.value.common.brand,
    ogType: () => toValue(options.type) || 'website',
    ogUrl: pageUrl,
    ogImage: imageUrl,
    ogImageAlt: () => toValue(options.imageAlt) || socialTitle(),
    ogLocale: () => locale.value === 'uk' ? 'uk_UA' : 'en_GB',
    twitterCard: 'summary_large_image',
    twitterTitle: socialTitle,
    twitterDescription: socialDescription,
    twitterImage: imageUrl,
  })

  useHead({
    titleTemplate: title => title && !/soul\s*cuts/i.test(title) ? `${title} | Soul Cuts Barbershop Odesa` : title ?? null,
    link: [
      {
        key: 'canonical',
        rel: 'canonical',
        href: pageUrl,
      },
      ...(isPublicLocalizedPage(route.path) ? (['uk', 'en'] as const) : []).map(language => ({
        key: `alternate-${language}`,
        rel: 'alternate' as const,
        hreflang: language,
        href: () => absoluteUrl(localizedPublicPath(unlocalizedPath(pagePath()), language)),
      })),
      ...(isPublicLocalizedPage(route.path) ? [{
        key: 'alternate-default', rel: 'alternate' as const, hreflang: 'x-default' as const,
        href: () => absoluteUrl(unlocalizedPath(pagePath())),
      }] : []),
    ],
  })

  if (import.meta.server) {
    const editorialDates: Readonly<Record<string, string | undefined>> = barbershopPageEditorialLastmod
    const dateModified = () => toValue(options.dateModified) || editorialDates[unlocalizedPath(pagePath())]
    useWebPageStructuredData(title, description, pagePath, dateModified)
    useBreadcrumbStructuredData(title, pagePath, options.breadcrumbs)
  }
}
