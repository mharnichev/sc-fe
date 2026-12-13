export interface BlogEditorialPostListItem {
  id: number
  slug: string
  title: string
  summary: string | null
  cover_url: string | null
  cover_alt: string | null
  published_at: string
  modified_at: string
  is_noindex: boolean
  has_english_translation: boolean
}

export interface BlogEditorialPostDetail extends BlogEditorialPostListItem {
  body: string | null
  seo_title: string
  seo_description: string | null
}

export interface BlogEditorialPostPage {
  total: number
  page: number
  page_size: number
  items: BlogEditorialPostListItem[]
}

export interface BlogEditorialSitemapEntry {
  slug: string
  modified_at: string
}

export interface BlogEditorialSitemapLastmod {
  modified_at: string | null
}

export interface BlogSiteRedirectResolution {
  location: string
}
