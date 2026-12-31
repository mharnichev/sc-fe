<script setup lang="ts">
import type { AdminDelegablePermission, AdminUser } from '~/composables/useBackofficeApi'

const api = useBackofficeApi()
const auth = useAuthStore()
const telegramApi = useAdminTelegramApi()
const toast = useBaseToastNotification()
const { apiErrorMessage } = useBookingFormatting()
const canManageUsers = computed(() => Boolean(auth.user?.is_superuser || auth.user?.can_manage_admin_users))
const canManageTotp = computed(() => canManageUsers.value && Boolean(auth.user?.totp_enabled))
const isSuperuser = computed(() => Boolean(auth.user?.is_superuser))
const canManageTarget = (user: AdminUser) => user.id !== auth.user?.id
  && (isSuperuser.value || (!user.is_superuser && !user.can_manage_admin_users))
const adminPermissionOptions: ReadonlyArray<{ key: AdminDelegablePermission, label: string }> = [
  { key: 'can_post_inventory', label: 'Склад' },
  { key: 'can_accept_qr_payments', label: 'Приймання QR-оплат' },
  { key: 'can_record_sales', label: 'Продажі' },
  { key: 'can_manage_shipments', label: 'Відправлення' },
  { key: 'can_fiscalize_returns', label: 'Фіскалізація повернень' },
  { key: 'can_fiscalize_sales', label: 'Фіскалізація продажів' },
  { key: 'can_manage_fiscal_settings', label: 'Параметри фіскалізації' },
]
const createForm = reactive({
  email: '',
  password: '',
  canManageAdminUsers: false,
  isSuperuser: false,
  permissions: Object.fromEntries(adminPermissionOptions.map(({ key }) => [key, false])) as Record<AdminDelegablePermission, boolean>,
})
const resetPassword = reactive({ adminId: null as number | null, value: '' })
type AdminAction = 'lock' | 'unlock' | 'totp-reset' | 'totp-disable' | 'totp-require' | 'totp-unrequire'
const ask = useConfirm()
const saving = ref(false)

const { data: users, pending, error, refresh } = await useAsyncData(
  'backoffice-admin-users',
  () => canManageUsers.value ? api.listAdminUsers() : Promise.resolve([] as AdminUser[]),
)

const { data: telegramUsers, error: telegramError } = await useAsyncData(
  'backoffice-admin-telegram-users',
  () => canManageUsers.value ? telegramApi.listUsers() : Promise.resolve([]),
)
const telegramFor = (adminId: number) => telegramUsers.value?.find(item => item.admin_id === adminId)

const canGrantPermission = (permission: AdminDelegablePermission) =>
  isSuperuser.value || Boolean(auth.user?.[permission])

const accountPermissions = (user: AdminUser) => {
  if (user.is_superuser) return 'Повний доступ'
  const permissions = adminPermissionOptions
    .filter(({ key }) => user[key])
    .map(({ label }) => label)
  return permissions.length ? permissions.join(', ') : 'Без спеціальних прав'
}

const actionTitle = (action: AdminAction) => {
  if (action === 'lock') return 'Заблокувати адміністратора?'
  if (action === 'unlock') return 'Розблокувати адміністратора?'
  if (action === 'totp-reset') return 'Скинути Google Authenticator?'
  if (action === 'totp-disable') return 'Вимкнути 2FA для облікового запису?'
  if (action === 'totp-require') return 'Зробити 2FA обов’язковою?'
  return 'Скасувати примусову вимогу 2FA?'
}

const actionMessage = (action: AdminAction, email: string) => {
  if (action === 'lock') return `Обліковий запис ${email} буде заблоковано, а його активні сеанси завершаться.`
  if (action === 'unlock') return `Обліковий запис ${email} знову зможе входити.`
  if (action === 'totp-reset') return `Ключ 2FA для ${email} буде видалено. Адміністратор має налаштувати автентифікатор заново; для майстра примусової вимоги не буде.`
  if (action === 'totp-disable') return `Автентифікатор і примусова вимога 2FA для ${email} будуть видалені. Активні сеанси завершаться.`
  if (action === 'totp-require') return `Якщо ${email} ще не підключив 2FA, під час наступного входу він має налаштувати Google Authenticator. Активні сеанси завершаться.`
  return `Для ${email} більше не вимагатиметься налаштувати 2FA під час входу. Уже підключений автентифікатор залишиться активним.`
}

const isMasterAccount = (user: AdminUser) => !user.is_superuser
  && (user.role === 'barber' || user.role === 'master' || user.master_id != null)
const submitCreate = async () => {
  if (!canManageUsers.value || saving.value) return
  saving.value = true
  try {
    await api.createAdminUser({
      email: createForm.email,
      password: createForm.password,
      can_manage_admin_users: isSuperuser.value && createForm.canManageAdminUsers,
      is_superuser: isSuperuser.value && createForm.isSuperuser,
      ...createForm.permissions,
    })
    createForm.email = ''
    createForm.password = ''
    createForm.canManageAdminUsers = false
    createForm.isSuperuser = false
    for (const { key } of adminPermissionOptions) createForm.permissions[key] = false
    await refresh()
    toast.success('Адміністратора створено.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося створити адміністратора.'))
  } finally {
    saving.value = false
  }
}

const submitPasswordReset = async (user: AdminUser) => {
  if (!canManageTotp.value || !canManageTarget(user) || !resetPassword.value || saving.value) return
  saving.value = true
  try {
    await api.resetAdminPassword(user.id, resetPassword.value)
    resetPassword.adminId = null
    resetPassword.value = ''
    await refresh()
    toast.success('Пароль змінено. Активні сеанси завершено.')
  } catch (cause) {
    toast.error(apiErrorMessage(cause, 'Не вдалося змінити пароль.'))
  } finally {
    saving.value = false
  }
}

const requestAction = async (user: AdminUser, action: AdminAction) => {
  if (!canManageTotp.value || !canManageTarget(user) || saving.value) return
  const confirmed = await ask({
    title: actionTitle(action),
    message: actionMessage(action, user.email),
    confirmLabel: action === 'lock' ? 'Заблокувати' : action === 'unlock' ? 'Розблокувати' : action === 'totp-reset' ? 'Скинути 2FA' : action === 'totp-disable' ? 'Вимкнути 2FA' : action === 'totp-require' ? 'Вимагати 2FA' : 'Не вимагати 2FA',
    destructive: ['lock', 'totp-reset', 'totp-disable', 'totp-require'].includes(action),
    onConfirm: () => confirmAction(user, action),
  })
  if (confirmed) await refresh()
}

const confirmAction = async (user: AdminUser, action: AdminAction) => {
  if (!canManageTotp.value || !canManageTarget(user) || saving.value) return false
  saving.value = true
  try {
    if (action === 'lock') await api.lockAdminUser(user.id)
    else if (action === 'unlock') await api.unlockAdminUser(user.id)
    else if (action === 'totp-reset') await api.resetAdminTotp(user.id)
    else if (action === 'totp-disable') await api.disableAdminTotp(user.id)
    else await api.setAdminTotpPolicy(user.id, action === 'totp-require')
    toast.success(action === 'lock' ? 'Обліковий запис заблоковано.' : action === 'unlock' ? 'Обліковий запис розблоковано.' : action === 'totp-reset' ? 'Google Authenticator скинуто.' : action === 'totp-disable' ? '2FA для облікового запису вимкнено.' : action === 'totp-require' ? 'Під час наступного входу потрібно налаштувати 2FA.' : 'Вимогу 2FA скасовано.')
  } catch (cause) {
    return apiErrorMessage(cause, 'Не вдалося змінити налаштування адміністратора.')
  } finally {
    saving.value = false
  }
}

const accountRole = (user: AdminUser) => user.role === 'barber' ? 'Майстер' : user.is_superuser ? 'Суперадміністратор' : user.can_manage_admin_users ? 'Керування адміністраторами' : 'Адміністратор'
const requiresTotp = (user: AdminUser) => user.totp_required || user.totp_reenrollment_required
const totpStatus = (user: AdminUser) => user.role === 'barber'
  ? user.totp_enabled ? 'Увімкнено майстром; код потрібен при вході' : 'Не вимагається для майстра'
  : user.totp_enabled ? 'Увімкнено, код потрібен при вході' : user.totp_required || user.totp_reenrollment_required ? 'Потрібно налаштувати при вході' : 'Вимкнено'
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold text-ui-primary">Адміністратори й майстри</h1>
        <p class="mt-1 max-w-2xl text-sm text-ui-secondary">Облікові записи, керування 2FA та аварійне блокування.</p>
      </div>
    </header>

    <p v-if="!canManageUsers" class="rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-ui-primary" role="alert">
      Для цієї сторінки потрібен дозвіл на керування адміністраторами.
    </p>
    <p v-else-if="!canManageTotp" class="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-ui-primary" role="status">
      Щоб змінювати 2FA, паролі або блокувати інші облікові записи, спершу підключіть 2FA собі в розділі
      <NuxtLink to="/settings/security" class="underline underline-offset-2">Безпека облікового запису</NuxtLink>.
    </p>

    <BaseCard v-if="canManageUsers" padding="md" class="space-y-4">
      <div>
        <h2 class="text-lg font-semibold text-ui-primary">Створити обліковий запис</h2>
        <p class="mt-1 text-sm text-ui-secondary">Початковий пароль має містити щонайменше 12 символів.</p>
      </div>
      <form class="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)_auto]" @submit.prevent="submitCreate">
        <BaseInput v-model="createForm.email" type="email" autocomplete="off" required maxlength="255" placeholder="Email" aria-label="Email адміністратора" />
        <BaseInput v-model="createForm.password" type="password" autocomplete="new-password" required minlength="12" maxlength="128" placeholder="Початковий пароль" aria-label="Початковий пароль" />
        <BaseButton type="submit" :loading="saving" loading-label="Створення..." class="min-h-11 rounded-xl px-5">Створити</BaseButton>
      </form>
      <div v-if="isSuperuser" class="flex flex-wrap gap-x-6 gap-y-3 text-sm text-ui-secondary">
        <label class="flex min-h-11 items-center gap-2">
          <input v-model="createForm.canManageAdminUsers" type="checkbox" class="h-4 w-4 accent-current">
          Дозволити керувати адміністраторами
        </label>
        <label class="flex min-h-11 items-center gap-2">
          <input v-model="createForm.isSuperuser" type="checkbox" class="h-4 w-4 accent-current">
          Суперадміністратор
        </label>
      </div>
      <fieldset class="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ui-secondary">
        <legend class="mb-1 font-medium text-ui-primary">Права нового адміністратора</legend>
        <label v-for="permission in adminPermissionOptions" v-show="canGrantPermission(permission.key)" :key="permission.key" class="flex min-h-11 items-center gap-2">
          <input v-model="createForm.permissions[permission.key]" type="checkbox" class="h-4 w-4 accent-current">
          {{ permission.label }}
        </label>
        <p v-if="!adminPermissionOptions.some(({ key }) => canGrantPermission(key))" class="w-full text-xs">
          Ви можете створювати облікові записи без додаткових прав.
        </p>
      </fieldset>
    </BaseCard>

    <p v-if="canManageUsers && error" class="text-sm text-ui-danger" role="alert">Не вдалося завантажити список адміністраторів.</p>
    <BaseTable
      v-if="canManageUsers"
      caption="Облікові записи адміністраторів і майстрів"
      min-width="58rem"
      :loading="pending"
      :empty="!users?.length"
      empty-title="Адміністраторів не знайдено"
    >
          <template #head>
            <tr>
              <th>Обліковий запис</th>
              <th>Роль і стан</th>
              <th>Права</th>
              <th>Двоетапна перевірка</th>
              <th>Telegram адміністратора</th>
              <th>Дії</th>
            </tr>
          </template>
            <tr v-for="user in users" :key="user.id" class="border-b border-ui last:border-b-0">
              <td class="align-top">
                <p class="font-medium text-ui-primary">{{ user.email }}</p>
                <p class="mt-1 text-xs text-ui-secondary">ID {{ user.id }}</p>
              </td>
              <td class="align-top text-ui-secondary">
                <p>{{ accountRole(user) }}</p>
                <p class="mt-1" :class="user.is_locked ? 'text-ui-danger' : user.is_active ? 'text-ui-success' : 'text-ui-warning'">
                  {{ user.is_locked ? 'Заблокований' : user.is_active ? 'Активний' : 'Неактивний' }}
                </p>
              </td>
              <td class="max-w-xs align-top text-xs text-ui-secondary">{{ accountPermissions(user) }}</td>
              <td class="align-top text-ui-secondary">
                <p>{{ user.totp_enabled ? 'Google Authenticator підключено' : 'Не налаштовано' }}</p>
                <p class="mt-1">{{ totpStatus(user) }}</p>
              </td>
              <td class="align-top">
                <div v-if="telegramFor(user.id)" class="flex flex-col items-start gap-2">
                  <BaseBadge :tone="telegramFor(user.id)?.connected ? 'success' : 'neutral'">{{ telegramFor(user.id)?.connected ? 'Підключено' : 'Не підключено' }}</BaseBadge>
                  <BaseBadge :tone="telegramFor(user.id)?.new_orders ? 'info' : 'neutral'">{{ telegramFor(user.id)?.new_orders ? 'Замовлення: увімкнено' : 'Замовлення: вимкнено' }}</BaseBadge>
                </div>
                <span v-else class="text-sm text-ui-muted">{{ telegramError ? 'Статус недоступний' : 'Немає даних' }}</span>
                <NuxtLink v-if="user.id === auth.user?.id" to="/settings/security" class="mt-2 block text-sm text-ui-accent underline">Мої налаштування</NuxtLink>
              </td>
              <td class="align-top">
                <div class="flex flex-wrap justify-end gap-2">
                  <BaseButton
                    v-if="!isMasterAccount(user) && canManageTarget(user)"
                    type="button"
                    variant="secondary"
                    class="min-h-11 rounded-xl px-3 text-xs"
                    :disabled="!canManageTotp"
                    @click="requestAction(user, requiresTotp(user) ? 'totp-unrequire' : 'totp-require')"
                  >
                    {{ requiresTotp(user) ? 'Не вимагати 2FA' : 'Вимагати 2FA' }}
                  </BaseButton>
                  <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-3 text-xs" :disabled="!canManageTotp || !canManageTarget(user)" @click="resetPassword.adminId = resetPassword.adminId === user.id ? null : user.id; resetPassword.value = ''">
                    Пароль
                  </BaseButton>
                  <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-3 text-xs" :disabled="!canManageTotp || !canManageTarget(user)" @click="requestAction(user, user.is_locked ? 'unlock' : 'lock')">
                    {{ user.is_locked ? 'Розблокувати' : 'Заблокувати' }}
                  </BaseButton>
                  <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-3 text-xs" :disabled="!canManageTotp || !canManageTarget(user) || (!user.totp_enabled && !user.totp_required && !user.totp_reenrollment_required)" @click="requestAction(user, 'totp-reset')">
                    Скинути 2FA
                  </BaseButton>
                  <BaseButton type="button" variant="secondary" class="min-h-11 rounded-xl px-3 text-xs" :disabled="!canManageTotp || !canManageTarget(user) || (!user.totp_enabled && !user.totp_required && !user.totp_reenrollment_required)" @click="requestAction(user, 'totp-disable')">
                    Вимкнути 2FA
                  </BaseButton>
                </div>
                <form v-if="resetPassword.adminId === user.id && canManageTarget(user)" class="mt-3 flex justify-end gap-2" @submit.prevent="submitPasswordReset(user)">
                  <BaseInput v-model="resetPassword.value" type="password" autocomplete="new-password" minlength="12" maxlength="128" required placeholder="Новий пароль" :aria-label="`Новий пароль для ${user.email}`" />
                  <BaseButton type="submit" :loading="saving" loading-label="Збереження..." class="min-h-11 shrink-0 rounded-xl px-3 text-xs">Зберегти</BaseButton>
                </form>
              </td>
            </tr>
    </BaseTable>
  </div>
</template>
