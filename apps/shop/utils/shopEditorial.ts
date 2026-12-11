import type { BrandDto } from '@shared-types'
import type { ShopEditorialFetchError } from '~/types/shopEditorial'

export const isShopBrandSlug = (slug: string) =>
  slug.length >= 2 && slug.length <= 255 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)

export const shopBrandPagePath = (brand: BrandDto | null | undefined) =>
  brand?.id && brand.status === 'active' && isShopBrandSlug(brand.slug)
    ? `/brands/${brand.slug}`
    : undefined

export const shopEditorialErrorStatus = (error: unknown) => {
  const failure = error as ShopEditorialFetchError
  return Number(failure.statusCode || failure.response?.status || failure.data?.statusCode || failure.status || 0)
}

export const shopEditorialCopyLength = (values: Array<string | null | undefined>) =>
  values.reduce((total, value) => total + (value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().length, 0)

export const shopEditorialDateLabel = (value: string | null | undefined, locale: 'uk' | 'en') => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return ''
  const [yearText, monthText, dayText] = value.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return ''
  return new Intl.DateTimeFormat(locale === 'uk' ? 'uk-UA' : 'en-GB', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date)
}
