export type ShopEditorialKind = 'facet' | 'campaign'
export type ShopEditorialStatus = 'draft' | 'published'
export type ShopEditorialLifecycle = 'draft' | 'scheduled' | 'published' | 'expired' | 'evergreen'
export type ShopEditorialSort = 'newest' | 'price_asc' | 'price_desc'

export interface ShopEditorialFilters {
  brand_slug: string | null
  category_slug: string | null
  attribute_value_ids: number[]
  price_min: number | string | null
  price_max: number | string | null
  is_top: boolean | null
  in_stock: boolean | null
  sort: ShopEditorialSort
}

export interface ShopEditorialPageDto {
  id: number
  page_kind: ShopEditorialKind
  slug: string
  url_path: string
  title_uk: string
  title_en: string | null
  intro_uk: string
  intro_en: string | null
  content_uk: string
  content_en: string | null
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  filters: ShopEditorialFilters
  publication_status: ShopEditorialStatus
  lifecycle: ShopEditorialLifecycle
  is_indexable: boolean
  is_effectively_indexable: boolean
  content_updated_at: string
  publish_on: string | null
  starts_on: string | null
  ends_on: string | null
  keep_after_end: boolean
  created_at: string
  updated_at: string
}

export interface ShopEditorialBrandDto {
  id: number
  name: string
  slug: string
  description: string | null
  description_uk: string | null
  description_en: string | null
  history_uk: string | null
  history_en: string | null
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  is_active: boolean
  is_indexable: boolean
  is_effectively_indexable: boolean
  content_updated_at: string
}

export interface ShopEditorialSitemapItem {
  url_path: string
  lastmod: string
}

export interface ShopEditorialSitemapResponse {
  has_top_products: boolean
  items: ShopEditorialSitemapItem[]
}

export interface ShopEditorialFetchError extends Error {
  statusCode?: number
  status?: number
  response?: { status?: number }
  data?: { statusCode?: number }
}
