import { shopRoutePath } from '~/utils/shopPaths'
import { setHeader } from 'h3'
import { isSamePublicSiteRedirectPath } from '@shared-utils'
import { isSameShopRoute, shopRedirectRoutePath, shopRedirectSourcePath } from '~/utils/shopRedirect'

export const resolveMissingShopEditorialRedirect = async (requestedRoutePath: string): Promise<boolean> => {
  const route = useRoute()
  const { localizedPath } = useShopLocale()
  const event = useRequestEvent()
  const nuxtApp = useNuxtApp()
  const domain = useCatalogDomain()
  const sourcePath = shopRedirectSourcePath(shopRoutePath(requestedRoutePath), '/shop/')
  if (!sourcePath) return false

  const resolution = await domain.resolveShopRedirect(sourcePath)
  const internalDestination = resolution
    ? shopRedirectRoutePath(resolution.location, '/shop/')
    : null
  const destination = internalDestination ? localizedPath(internalDestination) : resolution?.location || null
  const isSameDestination = internalDestination
    ? isSameShopRoute(shopRoutePath(requestedRoutePath), internalDestination, '/shop/')
    : Boolean(resolution && isSamePublicSiteRedirectPath(sourcePath, resolution.location))
  if (route.path !== requestedRoutePath || !destination || isSameDestination) return false

  if (import.meta.server && event) setHeader(event, 'Cache-Control', 'no-store')
  await nuxtApp.runWithContext(() => navigateTo(destination, {
    redirectCode: 301,
    replace: true,
    external: !internalDestination,
  }))
  return true
}
