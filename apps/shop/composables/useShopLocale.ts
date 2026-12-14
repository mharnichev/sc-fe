import { shopLocaleOptions, shopTerms, type ShopLocaleCode } from '~/data/locale'
import { isPrivateShopPath, shopPath } from '~/utils/shopPaths'

export const useShopLocale = () => {
  const route = useRoute()
  // Public SSR always takes the language from the URL, including on product tiles.
  const preference = import.meta.server && !isPrivateShopPath(route.path) ? undefined : useCookie<ShopLocaleCode>('shop-locale', {
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
    sameSite: 'lax',
    secure: import.meta.client ? window.location.protocol === 'https:' : useRequestURL().protocol === 'https:',
  })
  // Checkout and account deep links have a single, language-neutral address.
  const locale = computed<ShopLocaleCode>(() => isPrivateShopPath(route.path)
    ? preference?.value === 'en' ? 'en' : 'uk'
    : route.path.startsWith('/en/') ? 'en' : 'uk')

  const setLocale = async (nextLocale: ShopLocaleCode) => {
    if (preference) preference.value = nextLocale
    if (!isPrivateShopPath(route.path)) await navigateTo(shopPath(route.fullPath, nextLocale))
  }

  return {
    locale,
    localeOptions: shopLocaleOptions,
    setLocale,
    terms: computed(() => shopTerms[locale.value]),
    dateLocale: computed(() => locale.value === 'uk' ? 'uk-UA' : 'en-US'),
    localizedPath: (path: string) => shopPath(path, locale.value),
  }
}
