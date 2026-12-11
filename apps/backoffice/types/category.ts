export interface CategoryEditorForm {
  name: string
  name_en: string
  slug: string
  description: string
  description_en: string
  parent_id: number | null
  is_active: boolean
  seo_title: string
  seo_description: string
  is_indexable: boolean
}
