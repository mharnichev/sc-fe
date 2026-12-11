<script setup lang="ts">
import { EyeSlashIcon } from '@heroicons/vue/24/outline'
import type { LocalEditorialLocationCreatePayload } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') return navigateTo('/')
  },
})

const route = useRoute()
const locationId = Number(route.params.id)
if (!Number.isInteger(locationId) || locationId <= 0) {
  throw createError({ statusCode: 404, statusMessage: 'Location page not found' })
}

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const saving = ref(false)
const { data: location, pending, error, refresh } = await useAsyncData(
  `backoffice-local-editorial-location-${locationId}`,
  () => api.adminGetLocalEditorialLocation(locationId),
)

const saveLocation = async (payload: LocalEditorialLocationCreatePayload) => {
  if (!location.value) return
  if (payload.slug !== location.value.slug) {
    toast.error('Публічний URL не можна змінювати після створення сторінки.')
    return
  }
  saving.value = true
  const { slug, ...update } = payload
  try {
    await api.adminUpdateLocalEditorialLocation(locationId, update)
    toast.success('Сторінку локації оновлено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зберегти зміни сторінки.'))
  }
  finally {
    saving.value = false
  }
}

const unpublishLocation = async () => {
  if (!location.value?.is_published || !window.confirm(`Зняти з публікації сторінку «${location.value.name_uk}»? Її URL залишиться закріпленим за цією сторінкою.`)) return
  saving.value = true
  try {
    await api.adminUnpublishLocalEditorialLocation(locationId)
    toast.success('Сторінку знято з публікації. Її URL збережено.')
    await refresh()
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося зняти сторінку з публікації.'))
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-4">
    <div>
      <NuxtLink to="/local-locations" class="inline-flex min-h-11 items-center text-sm text-ui-secondary underline-offset-4 hover:text-ui-primary hover:underline">
        ← Сторінки локацій
      </NuxtLink>
      <div v-if="location" class="mt-1 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold text-ui-primary xl:text-3xl">{{ location.name_uk }}</h1>
          <p class="mt-1 text-sm text-ui-secondary">{{ location.public_path }} · {{ location.city_uk }}</p>
        </div>
        <BaseBadge :tone="location.is_published ? 'success' : 'neutral'">
          {{ location.is_published ? 'Опублікована' : 'Чернетка' }}
        </BaseBadge>
      </div>
    </div>

    <BaseCard v-if="pending" padding="sm" class="text-sm text-ui-secondary">Завантаження сторінки…</BaseCard>
    <BaseCard v-else-if="error || !location" padding="sm" class="space-y-3">
      <p class="ui-status-danger text-sm" role="alert">{{ apiErrorMessage(error, 'Не вдалося відкрити сторінку локації.') }}</p>
      <BaseButton variant="secondary" size="sm" class="min-h-11" @click="refresh()">Спробувати ще раз</BaseButton>
    </BaseCard>
    <template v-else>
      <LocalEditorialLocationForm
        mode="edit"
        :initial-value="location"
        :busy="saving"
        @save="saveLocation"
        @cancel="navigateTo('/local-locations')"
      />
      <BaseButton
        v-if="location.is_published"
        type="button"
        variant="secondary"
        class="min-h-11"
        :disabled="saving"
        @click="unpublishLocation"
      >
        <EyeSlashIcon class="h-4 w-4" aria-hidden="true" />
        Зняти з публікації
      </BaseButton>
    </template>
  </div>
</template>
