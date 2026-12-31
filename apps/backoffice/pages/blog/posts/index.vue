<script setup lang="ts">
import { ArrowPathIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { BlogEditorialStatus } from '~/types/blogEditorial'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser) return navigateTo('/dashboard')
  },
})

const api = useBlogEditorialApi()
const page = ref(1)
const searchInput = ref('')
const search = ref('')
const statusFilter = ref<BlogEditorialStatus | ''>('')
const statusDraft = ref(statusFilter.value)
const pageSize = 30
const { data, pending, error, refresh } = await useAsyncData(
  'blog-editorial-posts',
  () => api.list({ page: page.value, page_size: pageSize, search: search.value, status: statusFilter.value }),
  { watch: [page, search, statusFilter] },
)

const posts = computed(() => data.value?.items || [])
const totalPages = computed(() => Math.max(1, Math.ceil((data.value?.total || 0) / pageSize)))
const errorText = computed(() => error.value ? 'Не вдалося завантажити матеріали. Перевірте з’єднання та спробуйте ще раз.' : '')
const submitSearch = () => {
  page.value = 1
  statusFilter.value = statusDraft.value
  search.value = searchInput.value.trim()
}
const formatDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—'
const statusLabel = (status: BlogEditorialStatus) => status === 'published' ? 'Опубліковано' : 'Чернетка'
const statusClass = (status: BlogEditorialStatus) => status === 'published'
  ? 'bg-ui-success-surface text-ui-success'
  : 'bg-ui-subtle text-ui-secondary'
</script>

<template>
  <main class="space-y-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold text-ui-primary sm:text-3xl">Матеріали блогу</h1>
        <p class="mt-1 text-sm text-ui-secondary">Створюйте, редагуйте та публікуйте статті.</p>
      </div>
      <BaseButton
        type="button"
        variant="secondary"
        :disabled="pending"
        class="min-h-11 min-w-11 px-3"
        aria-label="Оновити список"
        title="Оновити список"
        @click="refresh"
      >
        <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
      </BaseButton>
      <NuxtLink
        to="/blog/posts/new"
        class="inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
      >
        <PlusIcon class="h-4 w-4" aria-hidden="true" />
        Нова стаття
      </NuxtLink>
    </header>

    <BaseFilterPanel
      aria-label="Фільтри матеріалів" mobile-title="Фільтри матеріалів" fields-class="filter-columns-fluid"
      :loading="pending" :active="!!(search || statusFilter)"
      @open="searchInput = search; statusDraft = statusFilter"
      @apply="submitSearch"
      @clear="searchInput = ''; statusDraft = ''"
    >
      <BaseInput
        v-model="searchInput"
        label="Пошук"
        type="search"
        placeholder="Назва або URL"
      />
      <BaseSelect
        v-model="statusDraft"
        label="Статус"
        :options="[
          { value: '', label: 'Усі матеріали' },
          { value: 'draft', label: 'Чернетки' },
          { value: 'published', label: 'Опубліковані' },
        ]"
      />
    </BaseFilterPanel>

    <p v-if="errorText" class="rounded-xl border border-ui-danger bg-ui-danger-surface px-4 py-3 text-sm text-ui-danger" role="alert">
      {{ errorText }}
    </p>

    <section class="overflow-hidden rounded-2xl border border-ui bg-ui-surface" aria-label="Статті блогу">
      <div v-if="pending" class="px-4 py-10 text-center text-sm text-ui-secondary" role="status">
        Завантаження матеріалів…
      </div>
      <div v-else-if="!posts.length" class="px-4 py-10 text-center">
        <p class="font-medium text-ui-primary">Матеріалів поки немає</p>
        <p class="mt-1 text-sm text-ui-secondary">Створіть першу статтю для блогу.</p>
      </div>
      <div v-else class="divide-y divide-ui">
        <article v-for="post in posts" :key="post.id" class="px-4 py-4 sm:px-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <NuxtLink
                :to="`/blog/posts/${post.id}`"
                class="text-base font-semibold text-ui-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bo-focus-border)]"
              >
                {{ post.title.uk || post.title.en || 'Без назви' }}
              </NuxtLink>
              <p class="mt-1 break-all text-sm text-ui-secondary">/blog/posts/{{ post.slug }}</p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <span class="rounded-full px-2.5 py-1 text-xs font-medium" :class="statusClass(post.status)">
                {{ statusLabel(post.status) }}
              </span>
              <span v-if="post.is_noindex" class="text-xs text-ui-secondary">noindex</span>
            </div>
          </div>
          <p v-if="post.summary.uk || post.summary.en" class="mt-2 line-clamp-2 text-sm leading-6 text-ui-secondary">
            {{ post.summary.uk || post.summary.en }}
          </p>
          <p class="mt-2 text-xs text-ui-secondary">
            {{ post.status === 'published' ? 'Опубліковано' : 'Оновлено' }}: {{ formatDate(post.published_at || post.updated_at) }}
          </p>
        </article>
      </div>
    </section>

    <nav v-if="totalPages > 1" class="flex items-center justify-between gap-3" aria-label="Сторінки матеріалів">
      <BaseButton type="button" variant="secondary" :disabled="page <= 1 || pending" class="min-h-11 px-4" @click="page--">
        Назад
      </BaseButton>
      <p class="text-sm text-ui-secondary">Сторінка {{ page }} з {{ totalPages }}</p>
      <BaseButton type="button" variant="secondary" :disabled="page >= totalPages || pending" class="min-h-11 px-4" @click="page++">
        Далі
      </BaseButton>
    </nav>
  </main>
</template>
