import type {
  BlogEditorialPostListItem,
  BlogEditorialPostPage,
  BlogEditorialSitemapEntry,
  BlogEditorialSitemapLastmod,
} from '../../data/blogEditorial'

export const listIndexableEditorialPosts = async (apiBase: string): Promise<BlogEditorialSitemapEntry[]> => {
  const api = $fetch.create({ baseURL: apiBase, credentials: 'omit', retry: 0, timeout: 1500 })
  const posts: BlogEditorialPostListItem[] = []
  let total = Number.POSITIVE_INFINITY
  let page = 1

  while (posts.length < total) {
    const result = await api<BlogEditorialPostPage>('/public/blog-editorial/posts', {
      query: { locale: 'uk', indexable_only: true, page, page_size: 100 },
    })
    total = result.total
    posts.push(...result.items)
    if (!result.items.length) break
    page += 1
  }

  return posts.map(post => ({ slug: post.slug, modified_at: post.modified_at }))
}

export const getLatestIndexableEditorialModifiedAt = async (apiBase: string): Promise<string | null> => {
  const api = $fetch.create({ baseURL: apiBase, credentials: 'omit', retry: 0, timeout: 1500 })
  const result = await api<BlogEditorialSitemapLastmod>('/public/blog-editorial/sitemap-lastmod')
  return result.modified_at
}
