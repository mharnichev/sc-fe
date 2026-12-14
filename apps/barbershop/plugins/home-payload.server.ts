// Parallel useAsyncData calls finish in arbitrary order. Serialize their keys
// consistently so unchanged home HTML keeps its validator.
function ordered<T>(record: Record<string, T>) {
  return shallowReactive(Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b))))
}

export default defineNuxtPlugin((app) => {
  const path = app.ssrContext?.url.split('?')[0]
  if (path !== '/' && path !== '/en/') return

  app.hook('app:rendered', () => {
    app.payload.data = ordered(app.payload.data)
    app.payload._errors = ordered(app.payload._errors)
  })
})
