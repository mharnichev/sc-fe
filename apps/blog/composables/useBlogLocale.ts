import { blogTerms, localeOptions, type LocaleCode } from '~/data/locale'

export const useBlogLocale = () => {
  const { locale: currentLocale, setLocale } = useI18n()
  const locale = computed(() => currentLocale.value as LocaleCode)
  const localePath = useLocalePath()
  const localizedPath = (path: string, targetLocale = locale.value) => {
    const route = path === '/' ? '/blog/' : `/blog${path}`
    const localized = localePath(route, targetLocale)
    return path === '/' && localized && !localized.endsWith('/') ? `${localized}/` : localized
  }
  const localizedSitePath = (path: string) => {
    if (locale.value !== 'en') return path
    return path.startsWith('/') ? `/en${path}` : `/en/${path}`
  }
  const terms = computed(() => blogTerms[locale.value])

  return {
    locale,
    localeOptions,
    setLocale,
    localizedPath,
    localizedSitePath,
    terms,
  }
}
