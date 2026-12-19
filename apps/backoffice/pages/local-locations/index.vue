<script setup lang="ts">
import { MapPinIcon, PlusIcon } from '@heroicons/vue/24/outline'
import type { LocalEditorialLocation } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') return navigateTo('/')
  },
})

const api = useBackofficeApi()
const query = ref('')
const draft = ref(query.value)
const { data, pending, error, refresh } = await useAsyncData(
  'backoffice-local-editorial-locations',
  () => api.adminGetLocalEditorialLocations(),
)
const locations = computed(() => {
  const search = query.value.trim().toLocaleLowerCase('uk-UA')
  const rows = data.value || []
  if (!search) return rows
  return rows.filter(location => [
    location.name_uk,
    location.name_en,
    location.city_uk,
    location.city_en,
    location.slug,
    location.address_uk,
    location.address_en,
  ].some(value => value.toLocaleLowerCase('uk-UA').includes(search)))
})
const formatUpdatedAt = (value: string) => new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv',
}).format(new Date(value))
const { apiErrorMessage } = useBookingFormatting()
</script>

<template>
  <div class="space-y-4 xl:space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="ui-eyebrow text-xs uppercase tracking-[0.22em]">SEO</p>
        <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:text-3xl">Сторінки локацій</h1>
        <p class="mt-1 max-w-2xl text-sm leading-6 text-ui-secondary">Адреси, графік роботи, фото, пошуковий вигляд і доступність сторінок барбершопу.</p>
      </div>
      <NuxtLink to="/local-locations/new" class="base-button base-button--primary min-h-11 gap-1.5 px-3 py-0.5 text-xs">
        <PlusIcon class="h-4 w-4" aria-hidden="true" />
        Додати сторінку
      </NuxtLink>
    </div>

    <BaseFilterPanel
      aria-label="Фільтри локацій" mobile-title="Фільтри локацій" fields-class="filter-columns-fluid"
      :loading="pending" :active="!!query"
      @open="draft = query"
      @apply="query = draft"
      @clear="draft = ''"
    >
      <BaseInput v-model="draft" label="Пошук сторінок" placeholder="Назва, місто, адреса або URL-ідентифікатор" />
    </BaseFilterPanel>

    <BaseCard as="section" padding="sm" class="space-y-3">
      <p v-if="error" class="ui-status-danger rounded-xl px-3 py-2 text-sm" role="alert">
        {{ apiErrorMessage(error, 'Не вдалося завантажити сторінки локацій.') }}
      </p>
      <BaseTable
        sticky-actions
        dense
        caption="Сторінки локацій барбершопу"
        min-width="46rem"
        :loading="pending"
        loading-label="Завантаження сторінок локацій…"
        :empty="!locations.length"
        empty-title="Сторінок локацій не знайдено"
      >
        <template #head>
          <tr class="text-xs uppercase">
            <th>Локація</th>
            <th>Публічний шлях</th>
            <th>Стан</th>
            <th>Оновлено</th>
          </tr>
        </template>
        <tr v-for="location in locations" :key="location.id">
            <td data-label="Локація" class="px-3 py-2.5">
              <NuxtLink :to="`/local-locations/${location.id}`" class="group flex min-h-11 items-center gap-2 font-medium text-ui-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent">
                <MapPinIcon class="h-4 w-4 shrink-0 text-ui-accent" aria-hidden="true" />
                <span>{{ location.name_uk }}</span>
              </NuxtLink>
              <p class="ml-6 text-xs text-ui-muted">{{ location.city_uk }} · {{ location.address_uk }}</p>
            </td>
            <td data-label="Публічний шлях" class="px-3 py-2.5">
              <a :href="location.public_path" target="_blank" class="break-all text-sm text-ui-secondary underline-offset-4 hover:underline">
                {{ location.public_path }}
              </a>
            </td>
            <td data-label="Стан" class="px-3 py-2.5">
              <div class="flex flex-wrap gap-1.5">
                <BaseBadge :tone="location.is_published ? 'success' : 'neutral'">
                  {{ location.is_published ? 'Опублікована' : 'Чернетка' }}
                </BaseBadge>
                <BaseBadge :tone="location.is_published && location.is_indexable ? 'success' : 'neutral'">
                  {{ location.is_indexable ? 'Індексована' : 'Noindex' }}
                </BaseBadge>
              </div>
            </td>
            <td data-label="Оновлено" class="px-3 py-2.5 text-sm text-ui-secondary">
              {{ formatUpdatedAt(location.content_updated_at) }}
            </td>
        </tr>
      </BaseTable>
    </BaseCard>
    <BaseButton v-if="error" variant="secondary" size="sm" class="min-h-11" @click="refresh()">Спробувати ще раз</BaseButton>
  </div>
</template>
