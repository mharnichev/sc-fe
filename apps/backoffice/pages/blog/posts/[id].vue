<script setup lang="ts">
import type { BlogEditorialPost, BlogEditorialPostWritePayload } from '~/types/blogEditorial'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser) return navigateTo('/dashboard')
  },
})

const route = useRoute()
const postId = Number(route.params.id)
if (!Number.isSafeInteger(postId) || postId < 1) {
  throw createError({ statusCode: 404, statusMessage: 'Blog article not found' })
}

const api = useBlogEditorialApi()
const { data: post, pending, error: loadError, refresh } = await useAsyncData(
  `blog-editorial-post-${postId}`,
  () => api.get(postId),
)
if (loadError.value || !post.value) {
  throw createError({ statusCode: 404, statusMessage: 'Blog article not found' })
}

const saving = ref(false)
const publishing = ref(false)
const error = ref<string | null>(null)
const errorMessage = (cause: unknown) => {
  const failure = cause as { data?: { detail?: unknown }, response?: { _data?: { detail?: unknown } } }
  const detail = failure.response?._data?.detail ?? failure.data?.detail
  return typeof detail === 'string' ? detail : 'Не вдалося зберегти зміни. Перевірте дані та спробуйте ще раз.'
}

const updatePost = async (payload: BlogEditorialPostWritePayload) => {
  saving.value = true
  error.value = null
  try {
    post.value = await api.update(postId, payload) as BlogEditorialPost
  }
  catch (cause) {
    error.value = errorMessage(cause)
  }
  finally {
    saving.value = false
  }
}

const setPublished = async (action: 'publish' | 'unpublish', payload: BlogEditorialPostWritePayload) => {
  publishing.value = true
  error.value = null
  try {
    if (action === 'publish') {
      await api.update(postId, payload)
      post.value = await api.publish(postId) as BlogEditorialPost
    }
    else {
      post.value = await api.unpublish(postId) as BlogEditorialPost
    }
    await refresh()
  }
  catch (cause) {
    error.value = errorMessage(cause)
  }
  finally {
    publishing.value = false
  }
}

const formatDateTime = (value: string) => new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value))
</script>

<template>
  <main class="mx-auto max-w-4xl space-y-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <NuxtLink to="/blog/posts" class="text-sm font-medium text-ui-secondary underline-offset-4 hover:underline">
          ← Матеріали блогу
        </NuxtLink>
        <h1 class="mt-3 text-2xl font-semibold text-ui-primary sm:text-3xl">Редагування статті</h1>
        <p v-if="post" class="mt-1 break-all text-sm text-ui-secondary">/blog/posts/{{ post.slug }}</p>
      </div>
      <p v-if="post" class="rounded-full px-3 py-1 text-sm font-medium" :class="post.status === 'published' ? 'bg-ui-success-surface text-ui-success' : 'bg-ui-subtle text-ui-secondary'">
        {{ post.status === 'published' ? 'Опубліковано' : 'Чернетка' }}
      </p>
    </header>

    <div v-if="pending" class="py-10 text-center text-sm text-ui-secondary" role="status">Завантаження статті…</div>
    <template v-else-if="post">
      <p v-if="post.published_at" class="text-sm text-ui-secondary">
        Уперше опубліковано {{ formatDateTime(post.published_at) }} · Остання зміна {{ formatDateTime(post.modified_at) }}
      </p>
      <BlogEditorialForm
        mode="edit"
        :initial-post="post"
        :saving="saving"
        :publishing="publishing"
        :error="error"
        @save="updatePost"
        @publish="payload => setPublished('publish', payload)"
        @unpublish="payload => setPublished('unpublish', payload)"
      />
    </template>
  </main>
</template>
