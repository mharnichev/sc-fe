export type SeoRedirectSection = 'shop' | 'blog' | 'barbershop'
export type SeoRedirectOrigin = 'manual' | 'automatic'

export interface SeoRedirect {
  id: number
  section: SeoRedirectSection
  source_path: string
  target_path: string | null
  origin: SeoRedirectOrigin
  is_active: boolean
  created_at: string
}

export interface SeoRedirectListResponse {
  items: SeoRedirect[]
  total: number
}

export interface SeoRedirectCreatePayload {
  source_path: string
  target_path: string
}

export interface SeoRedirectUpdatePayload {
  source_path?: string
  target_path?: string
  is_active?: boolean
}
