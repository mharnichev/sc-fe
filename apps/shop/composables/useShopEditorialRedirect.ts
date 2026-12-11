import { setHeader } from 'h3'
import { isSamePublicSiteRedirectPath } from '@shared-utils'
import { isSameShopRoute, shopRedirectRoutePath, shopRedirectSourcePath } from '~/utils/shopRedirect'

export const resolveMissingShopEditorialRedirect = async (requestedRoutePath: string): Promise<boolean> => {
  const route = useRoute()
  const config = useRuntimeConfig()
  const event = useRequestEvent()
  const nuxtApp = useNuxtApp()
  const domain = useCatalogDomain()
  const sourcePath = shopRedirectSourcePath(requestedRoutePath, config.app.baseURL)
  if (!sourcePath) return false

  const resolution = await domain.resolveShopRedirect(sourcePath)
  const internalDestination = resolution
    ? shopRedirectRoutePath(resolution.location, config.app.baseURL)
    : null
  const destination = internalDestination || resolution?.location || null
  const isSameDestination = internalDestination
    ? isSameShopRoute(requestedRoutePath, internalDestination, config.app.baseURL)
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
