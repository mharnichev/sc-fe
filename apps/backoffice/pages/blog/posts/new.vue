<script setup lang="ts">
import type { BlogEditorialPostWritePayload } from '~/types/blogEditorial'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser) return navigateTo('/dashboard')
  },
})

const api = useBlogEditorialApi()
const saving = ref(false)
const error = ref<string | null>(null)

const errorMessage = (cause: unknown) => {
  const failure = cause as { data?: { detail?: unknown }, response?: { _data?: { detail?: unknown } } }
  const detail = failure.response?._data?.detail ?? failure.data?.detail
  return typeof detail === 'string' ? detail : 'Не вдалося створити матеріал. Перевірте дані та спробуйте ще раз.'
}

const createPost = async (payload: BlogEditorialPostWritePayload) => {
  saving.value = true
  error.value = null
  try {
    const post = await api.create(payload)
    await navigateTo(`/blog/posts/${post.id}`)
  }
  catch (cause) {
    error.value = errorMessage(cause)
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="mx-auto max-w-4xl space-y-5">
    <header>
      <NuxtLink to="/blog/posts" class="text-sm font-medium text-ui-secondary underline-offset-4 hover:underline">
        ← Матеріали блогу
      </NuxtLink>
      <h1 class="mt-3 text-2xl font-semibold text-ui-primary sm:text-3xl">Нова стаття</h1>
      <p class="mt-1 text-sm text-ui-secondary">Спочатку збережіть чернетку, а потім опублікуйте її.</p>
    </header>

    <BlogEditorialForm mode="create" :saving="saving" :error="error" @save="createPost" />
  </main>
</template>
