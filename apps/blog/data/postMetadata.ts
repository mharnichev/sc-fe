export type BlogPostVisibility = 'public' | 'unlisted'

export interface BlogPostMetadata {
  slug: string
  publishedAt: string
  modifiedAt?: string
  listingModifiedAt?: string
  visibility?: BlogPostVisibility
}

export const postMetadata = {
  historyOfIdemNaBukvy: {
    slug: 'history-of-idem-na-bukvy',
    publishedAt: '2026-07-14',
    modifiedAt: '2026-08-02', // Substantive Ukrainian article copy added in b3e9867.
    listingModifiedAt: '2026-08-02', // Changed from unlisted to public in 59150ad.
  },
  barberingInTheMuseum: {
    slug: 'barbering-in-the-museum',
    publishedAt: '2026-03-16',
    modifiedAt: '2026-07-03', // Significant article and gallery images added in b48504c.
  },
} satisfies Record<string, BlogPostMetadata>

export const isIndexableBlogPost = (post: BlogPostMetadata) => post.visibility !== 'unlisted'

const verifiedDate = (value: string | undefined, now: number) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().startsWith(value) && timestamp <= now
    ? value
    : null
}

export const blogPostLastmod = (post: BlogPostMetadata, now = Date.now()) => {
  const publishedAt = verifiedDate(post.publishedAt, now)
  const modifiedAt = verifiedDate(post.modifiedAt, now)
  if (!publishedAt) return null
  return modifiedAt && modifiedAt > publishedAt ? modifiedAt : publishedAt
}

export const blogPostListingLastmod = (post: BlogPostMetadata, now = Date.now()) => {
  const publishedAt = verifiedDate(post.publishedAt, now)
  const listingModifiedAt = verifiedDate(post.listingModifiedAt, now)
  if (!publishedAt) return null
  return listingModifiedAt && listingModifiedAt > publishedAt ? listingModifiedAt : publishedAt
}

