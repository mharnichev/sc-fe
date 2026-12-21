const publicLists = new Set([
  '/public/products',
  '/public/products/catalog',
  '/public/categories',
  '/public/categories/tree',
  '/public/brands',
])

interface PendingRead<T> {
  controller: AbortController
  result: Promise<T>
  readers: number
}

const pending = new Map<string, PendingRead<unknown>>()

// Only the default GET transport with query parameters can be shared.
// A custom base, header, hook or credentials policy gets its own request.
export const isPublicCatalogRead = (path: string, options?: object) =>
  publicLists.has(path) && Object.keys(options ?? {}).every(name => name === 'query' || name === 'signal')

// Share work only while the upstream request is running. Each render keeps
// its own deadline and its own copy of the JSON response.
export async function readPublicCatalog<T>(key: string, deadline: AbortSignal, load: (signal: AbortSignal) => Promise<T>): Promise<T> {
  deadline.throwIfAborted()
  let entry = pending.get(key) as PendingRead<T> | undefined
  const joined = Boolean(entry)
  if (!entry) {
    if (pending.size >= 128 || key.length > 8192) return load(deadline)
    const controller = new AbortController()
    const result = load(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])).finally(() => {
      if (pending.get(key) === entry) pending.delete(key)
    })
    entry = { controller, result, readers: 0 }
    pending.set(key, entry)
  }

  entry.readers++
  const cancelled = Promise.withResolvers<never>()
  const abort = () => cancelled.reject(deadline.reason)
  deadline.addEventListener('abort', abort, { once: true })
  try {
    const value = await Promise.race([entry.result, cancelled.promise])
    return joined ? structuredClone(value) : value
  }
  finally {
    deadline.removeEventListener('abort', abort)
    if (--entry.readers === 0 && pending.get(key) === entry) {
      pending.delete(key)
      entry.controller.abort()
    }
  }
}

// Preserve the upstream window only for actual throttling, not timeouts or 5xx.
export function catalogRetryAfter(error: unknown) {
  if (error instanceof Error && 'response' in error && error.response instanceof Response && error.response.status === 429) {
    return error.response.headers.get('retry-after') ?? '30'
  }
}
