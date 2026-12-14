import { isPrivateShopPath } from '~/utils/shopPaths'

// Parallel useAsyncData calls finish in arbitrary order. Serialize their keys
// consistently so unchanged catalog HTML keeps its validator.
function ordered<T>(record: Record<string, T>) {
  return shallowReactive(Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b))))
}

export default defineNuxtPlugin((app) => {
  const path = app.ssrContext?.url.split('?')[0]
  if (!path || !/^\/(?:en\/)?shop\//.test(path) || isPrivateShopPath(path)) return

  app.hook('app:rendered', () => {
    app.payload.data = ordered(app.payload.data)
    app.payload._errors = ordered(app.payload._errors)
  })
})
