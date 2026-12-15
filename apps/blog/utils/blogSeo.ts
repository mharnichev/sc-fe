import type { LocalizedBlogPost } from '../data/posts'
import type { LocaleCode } from '../data/locale'

const excerpt = (value: string, limit: number) => {
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length <= limit) return text
  const head = text.slice(0, limit - 1)
  const boundary = head.lastIndexOf(' ')
  return (boundary > 0 ? head.slice(0, boundary) : head) + '…'
}

export const blogMetaDescription = (description: string) => excerpt(description, 160)

export const blogPageMeta = (title: () => string, description: () => string) => {
  const socialTitle = () => excerpt(title(), 70)
  const summary = () => blogMetaDescription(description())
  return {
    title: () => excerpt(title(), 60),
    description: summary,
    ogTitle: socialTitle,
    ogDescription: summary,
    twitterTitle: socialTitle,
    twitterDescription: summary,
  }
}

export const validArticleModifiedAt = (publishedAt: string, modifiedAt?: string, now = Date.now()) => {
  if (!modifiedAt) return undefined
  const publishedTimestamp = Date.parse(publishedAt)
  const modifiedTimestamp = Date.parse(modifiedAt)
  if (!Number.isFinite(publishedTimestamp) || !Number.isFinite(modifiedTimestamp)) return undefined
  if (modifiedTimestamp <= publishedTimestamp || modifiedTimestamp > now) return undefined
  return modifiedAt
}

// Production serves the journal at /blog, even when the shared site URL is an origin.
export const blogBaseUrl = (siteUrl: string) => {
  const configured = new URL(siteUrl)
  if (!['http:', 'https:'].includes(configured.protocol) || configured.username || configured.password || configured.search || configured.hash || !['', '/blog'].includes(configured.pathname.replace(/\/+$/, ''))) {
    throw new Error('Invalid blog site URL')
  }
  return `${configured.origin}/blog`
}

export const blogCanonicalUrl = (siteUrl: string, path: string, locale: LocaleCode) => {
  const defaultBase = blogBaseUrl(siteUrl)
  const base = locale === 'en' ? `${new URL(defaultBase).origin}/en/blog` : defaultBase
  // Route queries (including tracking parameters) never form part of a canonical.
  const pathname = path.split(/[?#]/, 1)[0] || '/'
  const relativePath = pathname.replace(/^\/+|\/+$/g, '')
  return relativePath ? `${base}/${relativePath}` : `${base}/`
}

export const blogCanonicalPageHead = (siteUrl: string, path: string, locale: LocaleCode) => ({
  link: [{ rel: 'canonical' as const, href: blogCanonicalUrl(siteUrl, path, locale) }],
  meta: [{ property: 'og:locale', content: locale === 'uk' ? 'uk_UA' : 'en_GB' }],
})

export const blogLocalizedPageHead = (siteUrl: string, path: string, locale: LocaleCode) => ({
  link: [
    { rel: 'canonical' as const, href: blogCanonicalUrl(siteUrl, path, locale) },
    { rel: 'alternate' as const, hreflang: 'uk', href: blogCanonicalUrl(siteUrl, path, 'uk') },
    { rel: 'alternate' as const, hreflang: 'en', href: blogCanonicalUrl(siteUrl, path, 'en') },
    { rel: 'alternate' as const, hreflang: 'x-default', href: blogCanonicalUrl(siteUrl, path, 'uk') },
  ],
  meta: [
    { property: 'og:locale', content: locale === 'uk' ? 'uk_UA' : 'en_GB' },
    { property: 'og:locale:alternate', content: locale === 'uk' ? 'en_GB' : 'uk_UA' },
  ],
})

export const blogImageUrl = (siteUrl: string, image: string) => new URL(image, `${blogBaseUrl(siteUrl)}/`).toString()

export const blogArticleSchema = (siteUrl: string, post: LocalizedBlogPost, locale: LocaleCode, modifiedAt?: string) => {
  const url = blogCanonicalUrl(siteUrl, `/posts/${post.slug}`, locale)
  const publisher = {
    '@type': 'Organization',
    name: 'Soul Cuts',
    url: new URL(blogBaseUrl(siteUrl)).origin + '/',
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    headline: post.title,
    description: post.excerpt,
    image: [blogImageUrl(siteUrl, post.coverImage)],
    datePublished: post.publishedAt,
    ...(modifiedAt ? { dateModified: modifiedAt } : {}),
    author: {
      '@type': post.authorType,
      name: post.author,
      ...(post.authorType === 'Organization' ? { url: publisher.url } : {}),
    },
    publisher,
    inLanguage: locale === 'uk' ? 'uk-UA' : 'en-GB',
    articleSection: post.category,
    isPartOf: {
      '@type': 'Blog',
      name: 'Soulcuts Journal',
      url: blogCanonicalUrl(siteUrl, '/', locale),
    },
  }
}

// Keep inline JSON parseable without allowing text to terminate its script element.
export const serializeBlogJsonLd = (value: unknown) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029')
