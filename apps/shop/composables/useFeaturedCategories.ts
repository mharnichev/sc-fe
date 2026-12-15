import type { CategoryTreeNodeDto } from '@shared-types'
import { categoryDestination, categoryGoodsPath, categoryLandingPath } from '~/utils/category-routing'

const featured = [
  { parent: 'kosmetika', slug: 'kosmetika-dlia-borodi', uk: 'ДЛЯ БОРОДИ', en: 'FOR BEARD' },
  { parent: 'kosmetika', slug: 'kosmetika-dlia-volossia', uk: 'ДЛЯ ВОЛОССЯ', en: 'FOR HAIR' },
  { parent: 'kosmetika', slug: 'kosmetika-dlia-tila', uk: 'ДЛЯ ТІЛА', en: 'FOR BODY' },
  { parent: '', slug: 'profesiini-grebeni-ta-shchitki', uk: 'ГРЕБЕНІ ТА ЩІТКИ', en: 'COMBS AND BRUSHES' },
] as const

export const useFeaturedCategories = () => {
  const categoryTree = useState<CategoryTreeNodeDto[]>('shop-navigation-tree', () => [])
  // The header renders before the client fetches the complete navigation tree.
  const links = computed(() => featured.map(({ slug, parent, uk, en }) => ({
    slug, uk, en,
    to: categoryTree.value.length
      ? categoryDestination(categoryTree.value, { slug }).path
      : parent ? categoryLandingPath([parent, slug]) : categoryGoodsPath([slug]),
  })))
  return { categoryTree, links }
}
