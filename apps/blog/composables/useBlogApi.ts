const isRelativeApiPath = (request: unknown) =>
  typeof request === 'string'
  && request.startsWith('/')
  && !request.startsWith('//')

export const useBlogApi = () => {
  const config = useRuntimeConfig()

  return $fetch.create({
    baseURL: import.meta.server ? config.apiBase : config.public.apiBase,
    credentials: 'omit',
    retry: 0,
    onRequest({ request }) {
      if (!isRelativeApiPath(request)) {
        throw new Error('Blog API requests must use same-boundary relative paths')
      }
    },
  })
}
