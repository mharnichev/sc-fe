import { blogPostListingLastmod, isIndexableBlogPost, postMetadata } from './postMetadata'

export type BlogIndexablePagePath = '/' | '/posts' | '/about' | '/contacts' | '/terms'

export interface BlogSitemapPageMetadata {
  path: BlogIndexablePagePath
  lastmod: string
}

// UTC content revision dates from significant copy/content changes in git history.
export const blogPageRevisionDates = {
  '/': '2026-06-08', // Initial public home copy: 2148688.
  '/posts': '2026-06-08', // Initial public archive copy: 2148688.
  '/about': '2026-07-12', // Substantive copy and image updates: f967841.
  '/contacts': '2026-10-19', // Updated opening hours: cf498f7.
  '/terms': '2026-07-22', // Published current legal text: 464854a.
} satisfies Record<BlogIndexablePagePath, string>

const blogPostListingPages = new Set<BlogIndexablePagePath>(['/', '/posts'])

export const blogPageLastmod = (path: BlogIndexablePagePath, now?: number) => {
  const pageRevisionDate = blogPageRevisionDates[path]
  if (!blogPostListingPages.has(path)) return pageRevisionDate

  return Object.values(postMetadata)
    .filter(isIndexableBlogPost)
    .map(post => blogPostListingLastmod(post, now))
    .filter((lastmod): lastmod is string => Boolean(lastmod))
    .reduce((latest, lastmod) => lastmod > latest ? lastmod : latest, pageRevisionDate)
}

export const getBlogSitemapPageMetadata = (now?: number): BlogSitemapPageMetadata[] =>
  (Object.keys(blogPageRevisionDates) as BlogIndexablePagePath[]).map(path => ({
    path,
    lastmod: blogPageLastmod(path, now),
  }))

export const blogLastModifiedHeader = (lastmod: string) =>
  new Date(`${lastmod}T00:00:00Z`).toUTCString()
