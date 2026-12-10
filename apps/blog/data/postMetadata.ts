export type BlogPostVisibility = 'public' | 'unlisted'

export interface BlogPostMetadata {
  slug: string
  publishedAt: string
  modifiedAt?: string
  visibility?: BlogPostVisibility
}

export const postMetadata = {
  historyOfIdemNaBukvy: {
    slug: 'history-of-idem-na-bukvy',
    publishedAt: '2026-07-14',
  },
  barberingInTheMuseum: {
    slug: 'barbering-in-the-museum',
    publishedAt: '2026-03-16',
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

