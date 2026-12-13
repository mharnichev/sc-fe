import type {
  BlogEditorialPostDetail,
  BlogEditorialPostListItem,
  BlogEditorialPostPage,
  BlogSiteRedirectResolution,
} from '~/data/blogEditorial'
import type { LocaleCode } from '~/data/locale'

export const useBlogEditorialContent = () => {
  const api = useBlogApi()
  // All pages of one SSR list share the same deadline, including redirect resolution.
  const signal = import.meta.server ? AbortSignal.timeout(5000) : undefined

  const listPublished = async (locale: LocaleCode, indexableOnly = false) => {
    const items: BlogEditorialPostListItem[] = []
    let total = Number.POSITIVE_INFINITY
    let page = 1

    while (items.length < total) {
      const result = await api<BlogEditorialPostPage>('/public/blog-editorial/posts', {
        signal,
        query: { locale, indexable_only: indexableOnly, page, page_size: 100 },
      })
      total = result.total
      items.push(...result.items)
      if (!result.items.length) break
      page += 1
    }

    return items
  }

  const getPublished = (slug: string, locale: LocaleCode) =>
    api<BlogEditorialPostDetail>(`/public/blog-editorial/posts/${encodeURIComponent(slug)}`, {
      signal,
      query: { locale },
    })

  const resolveRedirect = async (path: string) => {
    const response = await api<BlogSiteRedirectResolution>('/public/seo/redirects/resolve', {
      signal,
      query: { path },
    })
    return response.location
  }

  return { listPublished, getPublished, resolveRedirect }
}
