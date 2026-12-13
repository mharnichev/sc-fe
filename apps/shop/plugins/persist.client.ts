import { refreshLegacyProductPresentation } from '~/utils/product-presentation-refresh'

const readSnapshot = <T>(key: string): Partial<T> | null => {
  const snapshot = localStorage.getItem(key)
  if (!snapshot) return null

  try {
    return JSON.parse(snapshot) as Partial<T>
  }
  catch {
    localStorage.removeItem(key)
    return null
  }
}

export default defineNuxtPlugin(nuxtApp => {
  // Unscoped snapshots from an old signed-in tab cannot be restored as guest data.
  const legacyGuest = !readSnapshot<Record<string, unknown>>('shop-customer-auth')?.accessToken
  localStorage.removeItem('shop-customer-auth')

  const persistenceReady = useState<boolean>('shop-persistence-ready', () => false)
  let isRestored = false

  const restorePersistedState = () => {
    if (isRestored) return
    isRestored = true

    const cart = useCartStore()
    const favorites = useFavoritesStore()
    const customerAuth = useCustomerAuthStore()

    const scope = customerAuth.isAuthenticated ? `customer:${customerAuth.customer!.id}` : 'guest'
    const unscopedOwner = legacyGuest ? 'guest' : undefined
    const cartSnapshot = readSnapshot<typeof cart.$state>('shop-cart')
    const cachedAccountScope = scope === 'guest' && cartSnapshot?.ownerScope?.startsWith('customer:') ? cartSnapshot.ownerScope : null
    const allowConfirmedAnonymousCarryovers = () => {
      if (customerAuth.sessionStatus !== 'anonymous') return

      const sourceScopes = new Set<string>()
      if (cachedAccountScope) sourceScopes.add(cachedAccountScope)
      for (const item of cart.items) {
        if (item.carriedFrom?.scope) sourceScopes.add(item.carriedFrom.scope)
      }
      for (const sourceScope of sourceScopes) cart.allowCarryoverMerge(sourceScope)
    }
    if (cartSnapshot && (cartSnapshot.ownerScope || unscopedOwner) === scope) {
      cart.$patch({ items: cartSnapshot.items || [], ownerScope: scope })
    }
    else if (cachedAccountScope) {
      cart.restoreSignedOut(cartSnapshot?.items || [], cachedAccountScope, false)
    }

    const favoritesSnapshot = readSnapshot<typeof favorites.$state>('shop-favorites')
    if (favoritesSnapshot && (favoritesSnapshot.ownerScope || unscopedOwner) === scope) {
      favorites.$patch({ items: favoritesSnapshot.items || [], products: favoritesSnapshot.products || [], ownerScope: scope })
    }

    cart.$subscribe((_mutation, state) => {
      localStorage.setItem('shop-cart', JSON.stringify({ items: state.items, ownerScope: state.ownerScope }))
    }, { immediate: true })

    favorites.$subscribe((_mutation, state) => {
      localStorage.setItem('shop-favorites', JSON.stringify({
        items: state.items,
        ownerScope: state.ownerScope,
        products: state.products,
      }))
    }, { immediate: true })

    if (scope === 'guest') {
      const snapshots = [...(cart.items || []).map(item => item.product), ...(favorites.products || [])]
      if (snapshots.length) {
        const isCurrentSession = customerAuth.captureSession()
        void refreshLegacyProductPresentation(snapshots, useCatalogDomain().getProduct, (saved, enriched) => {
          const cartItem = cart.items.find(item => item.product === saved)
          if (cartItem) cartItem.product = enriched
          const favoriteIndex = favorites.products.indexOf(saved)
          if (favoriteIndex >= 0) favorites.products.splice(favoriteIndex, 1, enriched)
        }, () => isCurrentSession() && !customerAuth.isAuthenticated && cart.ownerScope === 'guest' && favorites.ownerScope === 'guest')
      }
    }

    return customerAuth.fetchMe().then(async () => {
      if (scope === 'guest' || !customerAuth.isAuthenticated) return
      await Promise.allSettled([cart.syncFromServer(), favorites.syncFromServer()])
    }).catch(allowConfirmedAnonymousCarryovers).finally(() => { persistenceReady.value = true })
  }

  // A direct SPA entry has no server markup to hydrate. Restore the guest cart
  // before the first session check can merge it into the customer's cart.
  if (nuxtApp.payload?.serverRendered === false) return restorePersistedState()
  nuxtApp.hook('app:mounted', () => { void restorePersistedState() })
})
