import { blogPostLastmod, isIndexableBlogPost, postMetadata } from './postMetadata'
import { getBlogSitemapPageMetadata } from './pageMetadata'

export interface BlogSitemapManifestItem {
  path: string
  lastmod?: string
}

export const blogSitemapLeaves: BlogSitemapManifestItem[] = [
  { path: '/blog/sitemap.xml' },
  { path: '/en/blog/sitemap.xml' },
]

export const getBlogSitemapManifestItems = (
  editorialModifiedAt: string | null,
): BlogSitemapManifestItem[] => {
  const editorialTimestamp = editorialModifiedAt ? Date.parse(editorialModifiedAt) : NaN
  const articleDates = [
    ...getBlogSitemapPageMetadata().map(page => page.lastmod),
    ...Object.values(postMetadata)
      .filter(isIndexableBlogPost)
      .map(post => blogPostLastmod(post)),
    Number.isFinite(editorialTimestamp) ? new Date(editorialTimestamp).toISOString() : undefined,
  ]
    .filter((lastmod): lastmod is string => Boolean(lastmod))
    .sort()
  const lastmod = articleDates.at(-1)
  return blogSitemapLeaves.map(leaf => lastmod ? { ...leaf, lastmod } : leaf)
}
