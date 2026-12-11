export interface LocationOpeningHoursDto {
  day_of_week: number[]
  opens: string
  closes: string
}

export interface PublicLocalLocationDto {
  id: number
  slug: string
  public_path: string
  name_uk: string
  name_en: string
  city_uk: string
  city_en: string
  address_uk: string
  address_en: string
  phone: string
  opening_hours: LocationOpeningHoursDto[]
  map_url: string
  photo_url: string | null
  photo_alt_uk: string | null
  photo_alt_en: string | null
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  social_title_uk: string | null
  social_title_en: string | null
  social_description_uk: string | null
  social_description_en: string | null
  social_image_url: string | null
  is_published: boolean
  is_indexable: boolean
  content_updated_at: string
}

export interface LocalLocationSitemapEntryDto {
  url_path: string
  lastmod: string
}

export type EditorialSeoTargetType = 'master' | 'base_service'

export interface PublicEditorialSeoOverrideDto {
  target_type: EditorialSeoTargetType
  target_id: number
  seo_title_uk: string | null
  seo_title_en: string | null
  seo_description_uk: string | null
  seo_description_en: string | null
  social_title_uk: string | null
  social_title_en: string | null
  social_description_uk: string | null
  social_description_en: string | null
  social_image_url: string | null
  is_indexable: boolean
  content_updated_at: string
}

export interface EditorialSeoSitemapEntryDto {
  target_type: EditorialSeoTargetType
  target_id: number
  lastmod: string
}

export const locationName = (location: PublicLocalLocationDto, locale: string) =>
  locale === 'en' ? location.name_en : location.name_uk

export const locationCity = (location: PublicLocalLocationDto, locale: string) =>
  locale === 'en' ? location.city_en : location.city_uk

export const locationAddress = (location: PublicLocalLocationDto, locale: string) =>
  locale === 'en' ? location.address_en : location.address_uk

export const locationSeoTitle = (location: PublicLocalLocationDto, locale: string) => {
  const override = locale === 'en' ? location.seo_title_en : location.seo_title_uk
  return override?.trim() || locationName(location, locale)
}

export const locationSeoDescription = (location: PublicLocalLocationDto, locale: string) => {
  const override = locale === 'en' ? location.seo_description_en : location.seo_description_uk
  if (override?.trim()) return override.trim()
  const address = locationAddress(location, locale)
  return locale === 'en'
    ? `${locationName(location, locale)} at ${address}. Check opening hours, use the map and book an appointment online.`
    : `${locationName(location, locale)} за адресою ${address}. Перевірте графік, відкрийте карту й оберіть час онлайн.`
}

export const locationSocialTitle = (location: PublicLocalLocationDto, locale: string) => {
  const override = locale === 'en' ? location.social_title_en : location.social_title_uk
  return override?.trim() || locationSeoTitle(location, locale)
}

export const locationSocialDescription = (location: PublicLocalLocationDto, locale: string) => {
  const override = locale === 'en' ? location.social_description_en : location.social_description_uk
  return override?.trim() || locationSeoDescription(location, locale)
}

export const locationSocialImage = (location: PublicLocalLocationDto) =>
  location.social_image_url?.trim() || location.photo_url || undefined

export const locationPhoneHref = (location: PublicLocalLocationDto) =>
  `tel:${location.phone.replace(/[^\d+]/g, '')}`

const weekdayNames = {
  uk: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

export const locationOpeningHoursText = (location: PublicLocalLocationDto, locale: string) => {
  const days = weekdayNames[locale === 'en' ? 'en' : 'uk']
  return location.opening_hours.map((entry) => {
    const activeDays = entry.day_of_week
      .filter(day => Number.isInteger(day) && day >= 1 && day <= 7)
      .sort((left, right) => left - right)
    const dayLabel = activeDays.length === 7
      ? (locale === 'en' ? 'Daily' : 'Щодня')
      : activeDays.map(day => days[day - 1]).join(', ')
    return { day: dayLabel, time: `${entry.opens}–${entry.closes}` }
  })
}
