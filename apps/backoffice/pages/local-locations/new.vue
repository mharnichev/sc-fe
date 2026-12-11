<script setup lang="ts">
import type { LocalEditorialLocationCreatePayload } from '~/composables/useBackofficeApi'

definePageMeta({
  middleware: () => {
    const auth = useAuthStore()
    if (!auth.user?.is_superuser && auth.user?.role !== 'admin') return navigateTo('/')
  },
})

const api = useBackofficeApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const saving = ref(false)

const createLocation = async (payload: LocalEditorialLocationCreatePayload) => {
  saving.value = true
  try {
    const location = await api.adminCreateLocalEditorialLocation(payload)
    toast.success('Сторінку локації створено.')
    await navigateTo(`/local-locations/${location.id}`)
  }
  catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося створити сторінку локації. Перевірте, чи URL-ідентифікатор ще не використано.'))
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
      <h1 class="mt-1 text-2xl font-semibold text-ui-primary xl:text-3xl">Нова сторінка локації</h1>
    </div>
    <LocalEditorialLocationForm mode="create" :busy="saving" @save="createLocation" @cancel="navigateTo('/local-locations')" />
  </div>
</template>
