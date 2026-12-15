import type { BlogEditorialSitemapEntry, BlogEditorialSitemapLastmod } from '../../data/blogEditorial'

const options = { credentials: 'omit', retry: 0, timeout: 5000 } as const

export const listIndexableEditorialPosts = (apiBase: string, locale: 'uk' | 'en' = 'uk') =>
  $fetch<BlogEditorialSitemapEntry[]>('/public/blog-editorial/sitemap-entries', {
    ...options,
    baseURL: apiBase,
    query: locale === 'en' ? { locale } : undefined,
  })

export const getLatestIndexableEditorialModifiedAt = async (apiBase: string): Promise<string | null> => {
  const result = await $fetch<BlogEditorialSitemapLastmod>('/public/blog-editorial/sitemap-lastmod', {
    ...options,
    baseURL: apiBase,
  })
  return result.modified_at
}
