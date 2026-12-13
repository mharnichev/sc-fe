export const useShopAsset = () =>
  (path: string) => path ? `/shop/${path.replace(/^\//, '')}` : ''
