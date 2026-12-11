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

export interface ShopEditorialPage {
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
  publish_on: string | null
  starts_on: string | null
  ends_on: string | null
  keep_after_end: boolean
  created_at: string
  updated_at: string
}

export interface ShopEditorialPayload {
  page_kind: ShopEditorialKind
  slug?: string | null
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
  is_indexable: boolean
  publish_on: string | null
  starts_on: string | null
  ends_on: string | null
  keep_after_end: boolean
}

export interface ShopEditorialPageList {
  total: number
  page: number
  page_size: number
  items: ShopEditorialPage[]
}

export interface ShopEditorialCategoryOption {
  id: number
  name: string
  slug: string
  is_active?: boolean
  status?: string
  is_effectively_visible?: boolean
}

export interface ShopEditorialBrandOption {
  id: number
  name: string
  slug: string
  is_active?: boolean
}

export interface ShopEditorialOptionPage<TItem> {
  total: number
  page: number
  page_size: number
  items: TItem[]
}

export interface ShopEditorialBrand {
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
  created_at: string
  updated_at: string
}

export interface ShopEditorialBrandUpdate {
  description: string | null
  description_uk: string | null
  description_en: string | null
  history_uk: string | null
  history_en: string | null
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  is_indexable: boolean
}

export interface ShopEditorialBrandForm {
  description: string
  description_uk: string
  description_en: string
  history_uk: string
  history_en: string
  seo_title_uk: string
  seo_title_en: string
  seo_description_uk: string
  seo_description_en: string
  is_indexable: boolean
}

export interface ShopEditorialBrandUpdateResult extends ShopEditorialBrandUpdate {
  id: number
  name: string
  slug: string
  is_active: boolean
  is_effectively_indexable: boolean
  content_updated_at: string
  created_at: string
  updated_at: string
}
