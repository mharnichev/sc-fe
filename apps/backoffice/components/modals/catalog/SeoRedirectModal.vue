<script setup lang="ts">
import type { ModalEvents } from '../../../utils/modal-registry'
import type { SeoRedirect, SeoRedirectUpdatePayload } from '~/types/seoRedirect'
import { canManageCatalog } from '~/utils/catalogAccess'

const props = defineProps<{ modelValue: boolean, redirect?: SeoRedirect }>()
const emit = defineEmits<ModalEvents<'catalog.redirect'>>()
const api = useBackofficeApi()
const auth = useAuthStore()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const catalogEditable = computed(() => canManageCatalog(auth.user))

const editing = props.redirect
const sourceDraft = ref(editing?.source_path ?? '')
const targetDraft = ref(editing?.target_path ?? '')
const saving = ref(false)
const formError = ref('')

const isAutomaticTargetChange = computed(() => editing?.origin === 'automatic'
  && targetDraft.value.trim() !== (editing.target_path || ''))
const canSave = computed(() => {
  if (!catalogEditable.value || saving.value) return false
  if (!editing) return true
  if (editing.origin === 'automatic') return isAutomaticTargetChange.value
  return true
})

const isSameSitePath = (value: string) => {
  const path = value.trim()
  if (!path.startsWith('/') || path.startsWith('//')) return false
  if (path.includes('?') || path.includes('#') || path.includes('\\') || /\s/.test(path)) return false
  if (path.includes('//') || /%2f|%5c/i.test(path)) return false
  return !path.split('/').some(segment => segment === '.' || segment === '..')
}

const validatePaths = () => {
  const source = sourceDraft.value.trim()
  const target = targetDraft.value.trim()
  if (!isSameSitePath(source)) {
    formError.value = 'Адреса «Звідки» має бути внутрішнім шляхом сайту з розділу магазину, блогу або барбершопу.'
    return false
  }
  if (!isSameSitePath(target)) {
    formError.value = 'Адреса «Куди» має бути внутрішнім шляхом сайту. Ціль може належати до будь-якого з трьох розділів.'
    return false
  }
  if (source === target) {
    formError.value = 'Адреси «Звідки» та «Куди» мають відрізнятися.'
    return false
  }
  return true
}

const saveRedirect = async () => {
  if (!props.modelValue || !catalogEditable.value || !canSave.value || !validatePaths()) return
  const sourcePath = sourceDraft.value.trim()
  const targetPath = targetDraft.value.trim()
  const current = editing
  saving.value = true
  formError.value = ''
  try {
    if (!current) {
      await api.createSeoRedirect({ source_path: sourcePath, target_path: targetPath })
      toast.success('Перенаправлення додано.')
    }
    else {
      const payload: SeoRedirectUpdatePayload = {}
      if (current.origin === 'manual') {
        payload.source_path = sourcePath
        payload.target_path = targetPath
      }
      else if (targetPath !== (current.target_path || '')) {
        payload.target_path = targetPath
      }
      await api.updateSeoRedirect(current.id, payload)
      toast.success(current.origin === 'automatic' && targetPath !== (current.target_path || '')
        ? 'Ціль оновлено. Перенаправлення стало ручним.'
        : 'Перенаправлення оновлено.')
    }
    emit('resolve', true)
  }
  catch (cause) {
    formError.value = apiErrorMessage(cause, 'Не вдалося зберегти перенаправлення. Перевірте, чи адреси вільні та ціль існує.')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    max-width-class="max-w-lg"
    :aria-label="editing ? 'Редагування перенаправлення' : 'Нове перенаправлення'"
    :close-disabled="saving"
    @update:model-value="emit('update:modelValue', $event)"
    @after-leave="emit('after-leave')"
  >
    <template #head>
      <ModalHeading hide-close>
        {{ editing ? 'Редагування перенаправлення' : 'Нове перенаправлення' }}
      </ModalHeading>
    </template>
    <template #body="{ close }">
      <form class="space-y-4" @submit.prevent="saveRedirect">
        <BaseInput
          v-model="sourceDraft"
          label="Звідки"
          placeholder="/old-path"
          maxlength="500"
          :readonly="editing?.origin === 'automatic'"
          required
          hint="Внутрішній шлях із магазину, блогу або барбершопу."
        />
        <BaseInput
          v-model="targetDraft"
          label="Куди"
          placeholder="/new-path"
          maxlength="500"
          required
          hint="Ціль може бути в будь-якому розділі сайту, зокрема в іншому, ніж джерело."
        />
        <p v-if="editing?.origin === 'automatic'" class="rounded-xl bg-ui-subtle px-3 py-2 text-sm text-ui-secondary">
          Джерело автоматичного запису лишається незмінним. Після зміни цілі цей запис стане ручним.
        </p>
        <p v-if="formError" role="alert" class="rounded-xl bg-[var(--bo-danger-surface)] px-3 py-2 text-sm text-[var(--bo-danger-text)]">{{ formError }}</p>
        <footer class="backoffice-modal-actions">
          <BaseButton type="button" variant="secondary" :disabled="saving" @click="close">Скасувати</BaseButton>
          <BaseButton type="submit" variant="primary" :loading="saving" :disabled="!canSave">
            <template v-if="saving" #loading>Збереження…</template>
            {{ editing ? 'Зберегти' : 'Додати' }}
          </BaseButton>
        </footer>
      </form>
    </template>
  </BaseModal>
</template>
