export type BlogEditorialStatus = 'draft' | 'published'
export type BlogEditorialLocale = 'uk' | 'en'

export interface BlogEditorialTranslations {
  uk: string | null
  en: string | null
}

export interface BlogEditorialPost {
  id: number
  slug: string
  status: BlogEditorialStatus
  is_noindex: boolean
  title: BlogEditorialTranslations
  summary: BlogEditorialTranslations
  body: BlogEditorialTranslations
  seo_title: BlogEditorialTranslations
  seo_description: BlogEditorialTranslations
  cover_url: string | null
  cover_alt: BlogEditorialTranslations
  published_at: string | null
  modified_at: string
  created_at: string
  updated_at: string
}

export interface BlogEditorialPostPage {
  total: number
  page: number
  page_size: number
  items: BlogEditorialPost[]
}

export interface BlogEditorialPostWritePayload {
  slug?: string
  title_uk: string
  title_en: string | null
  summary_uk: string | null
  summary_en: string | null
  body_uk: string | null
  body_en: string | null
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  cover_url: string | null
  cover_alt_uk: string | null
  cover_alt_en: string | null
  is_noindex: boolean
}
