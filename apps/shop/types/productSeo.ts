import type { PublicProductDetailDto } from '../domain/catalog'

export interface RecentProductPage {
  url_path: string
  lastmod: string
}

export interface PublicProductSeoRequest {
  slug: string
  product: PublicProductDetailDto
  revision: string
  htmlKey: string
  sequence: number
  finishRender?: () => void
}

declare module 'h3' {
  interface H3EventContext {
    catalogReadSignal?: AbortSignal
    catalogRetryAfter?: string
    publicProductSeo?: PublicProductSeoRequest
    publicProductLoadError?: { slug: string, error: unknown }
  }
}
