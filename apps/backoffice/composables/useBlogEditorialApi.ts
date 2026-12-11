import type {
  BlogEditorialPost,
  BlogEditorialPostPage,
  BlogEditorialPostWritePayload,
  BlogEditorialStatus,
} from '~/types/blogEditorial'

export const useBlogEditorialApi = () => {
  const api = useApi()
  const root = '/backoffice/blog-editorial/posts'

  const list = (options: { page: number, page_size: number, search?: string, status?: BlogEditorialStatus | '' }) =>
    api<BlogEditorialPostPage>(root, {
      query: {
        page: options.page,
        page_size: options.page_size,
        search: options.search || undefined,
        status: options.status || undefined,
      },
    })

  const get = (postId: number) => api<BlogEditorialPost>(`${root}/${postId}`)

  const create = (payload: BlogEditorialPostWritePayload) =>
    api<BlogEditorialPost>(root, { method: 'POST', body: payload })

  const update = (postId: number, payload: BlogEditorialPostWritePayload) =>
    api<BlogEditorialPost>(`${root}/${postId}`, { method: 'PUT', body: payload })

  const publish = (postId: number) =>
    api<BlogEditorialPost>(`${root}/${postId}/publish`, { method: 'POST' })

  const unpublish = (postId: number) =>
    api<BlogEditorialPost>(`${root}/${postId}/unpublish`, { method: 'POST' })

  return { list, get, create, update, publish, unpublish }
}
