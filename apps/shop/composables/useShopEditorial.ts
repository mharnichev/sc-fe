import type {
  ShopEditorialBrandDto,
  ShopEditorialPageDto,
} from '~/types/shopEditorial'

export const useShopEditorial = () => {
  const api = useApi()

  const getBrandPage = (slug: string) =>
    api<ShopEditorialBrandDto>(`/public/shop-editorial/brands/${encodeURIComponent(slug)}`, {
      retry: 0,
      timeout: 5000,
    })

  const getPage = (slug: string) =>
    api<ShopEditorialPageDto>(`/public/shop-editorial/pages/${encodeURIComponent(slug)}`, {
      retry: 0,
      timeout: 5000,
    })

  return { getBrandPage, getPage }
}
