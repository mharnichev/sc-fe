<script setup lang="ts">
import { ArrowPathIcon, CalendarDaysIcon, ChatBubbleLeftEllipsisIcon, ClockIcon, LockOpenIcon, NoSymbolIcon, PlusIcon, ReceiptPercentIcon, ScissorsIcon, UserIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { SessionPrincipalContextChangedError } from '@shared-utils'
import type { CalendarActionType } from '~/composables/useBookingCalendar'
import type { CustomerSummary, ManualBookingPayload } from '~/composables/useBackofficeApi'
import type { BookingCalendarActionInput, ModalEvents } from '../../../utils/modal-registry'

const props = defineProps<BookingCalendarActionInput & { modelValue: boolean }>()
const emit = defineEmits<ModalEvents<'booking.calendarAction'>>()
const api = useBackofficeApi()
const { isAdmin } = useBackofficeAccess()
const { toKyivIso, apiErrorMessage } = useBookingFormatting()
const calendar = useBookingCalendar()
const toast = useBaseToastNotification()
const { normalizePhone, isCompletePhone } = useUkrainianPhoneMask()

const { selection, masterId } = props
const services = computed(() => props.services.filter(service => !service.barber_id || Number(service.barber_id) === masterId))
const timeToMinutes = (time: string) => {
  const [hours = NaN, minutes = NaN] = time.split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

const minutesToTime = (minutes: number) => {
  const normalized = Math.max(0, minutes)
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`
}

const rangeDurationMinutes = (startTime: string, endTime: string) => {
  const startMinutes = timeToMinutes(startTime)
  const endMinutes = timeToMinutes(endTime)
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) return 0
  return endMinutes - startMinutes
}

const selectionDuration = rangeDurationMinutes(selection.startTime, selection.endTime) || calendar.slotMinutes
const defaultAction: CalendarActionType = calendar.rangeWithinAvailability(selection.startAt, selection.endAt, props.availabilityRanges)
  ? 'booking'
  : 'availability'
const initialForm = () => ({
  action: defaultAction as CalendarActionType,
  service_ids: [] as string[],
  promotion_code: '',
  date: selection.date,
  start_time: selection.startTime,
  end_time: selection.endTime,
  duration_minutes: selectionDuration,
  customer_name: '',
  customer_phone: '',
  note: '',
})
const form = reactive(initialForm())
const pending = ref(false)
const durationEdited = ref(false)
const syncingEndTime = ref(false)

const calendarActionOptions: Array<{ value: CalendarActionType, label: string, icon: typeof LockOpenIcon }> = [
  { value: 'availability', label: 'Відкрити', icon: LockOpenIcon },
  { value: 'booking', label: 'Ручне бронювання', icon: PlusIcon },
  { value: 'block', label: 'Блокування часу', icon: NoSymbolIcon },
]

const promotionOptions = computed(() => [
  { value: '', label: 'Без акції' },
  ...props.promotions.map(promotion => ({
    value: promotion.code,
    label: `${promotion.code} · ${promotion.discount_percent}%`,
  })),
])

const selectedServices = computed(() => {
  const selected = new Set(form.service_ids.map(Number))
  return services.value.filter(service => selected.has(Number(service.id)))
})

const selectedServicesDuration = computed(() =>
  selectedServices.value.reduce((total, service) => total + Number(service.duration_minutes || 0), 0),
)

const availabilityBusy = ref(false)
const modalBusy = computed(() => Boolean(pending.value || availabilityBusy.value))
const actionOptions = computed(() => calendarActionOptions.map(option => ({ ...option, disabled: modalBusy.value })))
const selectedMasterOptions = computed(() => props.masters.filter(master => master.id === props.masterId))
const setCalendarAction = (value: string | number | boolean) => {
  if (!modalBusy.value) form.action = value as CalendarActionType
}

const defaultDurationMinutes = () =>
  selectedServicesDuration.value || selectionDuration

const syncEndTimeFromDuration = () => {
  const startMinutes = timeToMinutes(form.start_time)
  const duration = Number(form.duration_minutes)
  if (startMinutes === null || !Number.isFinite(duration) || duration < 1) return
  syncingEndTime.value = true
  form.end_time = minutesToTime(startMinutes + Math.round(duration))
  nextTick(() => {
    syncingEndTime.value = false
  })
}

const setDurationFromRange = () => {
  const duration = rangeDurationMinutes(form.start_time, form.end_time)
  if (duration > 0) {
    form.duration_minutes = duration
  }
}

const resetForm = () => {
  if (modalBusy.value) return
  durationEdited.value = false
  Object.assign(form, initialForm())
}

const close = () => {
  if (!modalBusy.value) emit('update:modelValue', false)
}

const validate = () => {
  if (!form.date || !form.start_time || !form.end_time) return 'Виберіть початок і завершення інтервалу.'
  if (form.start_time >= form.end_time) return 'Час початку має бути раніше часу завершення.'
  if (form.start_time < calendar.workdayStart || form.end_time > calendar.workdayEnd) {
    return `Інтервал має бути в межах ${calendar.workdayStart}-${calendar.workdayEnd}.`
  }
  if (form.action === 'booking') {
    if (!form.service_ids.length) return 'Виберіть хоча б одну послугу для ручного бронювання.'
    if (!Number.isFinite(Number(form.duration_minutes)) || Number(form.duration_minutes) < 1) return 'Тривалість має бути більше 0 хвилин.'
    if (!form.customer_name.trim()) return 'Ім’я клієнта обов’язкове.'
    if (!form.customer_phone.trim()) return 'Телефон клієнта обов’язковий.'
    if (!isCompletePhone(form.customer_phone)) return 'Введіть повний український номер у форматі +380 XX XXX XX XX.'
  }
  return ''
}

const responseStatus = (cause: unknown) =>
  (cause as { response?: { status?: number } } | null)?.response?.status

const isMissingCreateEndpoint = (cause: unknown) => {
  const status = responseStatus(cause)
  return status === 404 || status === 405
}

const createManualBooking = async (start_at: string, end_at: string, serviceIds: number[]) => {
  const body: ManualBookingPayload = {
    master_id: masterId,
    service_id: serviceIds[0]!,
    service_ids: serviceIds,
    customer_name: form.customer_name.trim(),
    customer_phone: normalizePhone(form.customer_phone),
    customer_email: null,
    customer_comment: form.note.trim() || null,
    note: form.note.trim() || null,
    promotion_code: isAdmin.value ? form.promotion_code || null : null,
    start_at,
    end_at,
    status: 'confirmed',
  }
  if (!isAdmin.value) return api.createMyManualBooking(body)

  const duration = Number(form.duration_minutes)
  try {
    return await api.adminCreateBooking(body)
  } catch (cause) {
    if (!isMissingCreateEndpoint(cause)) throw cause
    return api.createPublicBooking({
      master_id: body.master_id,
      service_id: body.service_id,
      service_ids: body.service_ids,
      customer_name: body.customer_name,
      customer_phone: body.customer_phone,
      customer_email: body.customer_email,
      customer_comment: body.customer_comment,
      duration_minutes: duration,
      start_at,
    })
  }
}

const submit = async () => {
  const { action } = form
  if (!props.modelValue || modalBusy.value || action === 'availability') return
  const error = validate()
  if (error) return toast.warning(error)
  const start_at = toKyivIso(form.date, form.start_time)
  const end_at = toKyivIso(form.date, form.end_time)
  if (!isAdmin.value && new Date(end_at).getTime() <= Date.now()) return toast.warning('Минулі часові слоти недоступні.')
  if (calendar.rangeOverlapsBusy(start_at, end_at, props.busyRanges)) {
    return toast.warning(action === 'booking'
      ? 'Бронювання не може перетинатися з іншим бронюванням або блокуванням.'
      : 'Блокування не може перетинатися з бронюванням або іншим блокуванням.')
  }
  if (action === 'booking' && !isAdmin.value && !calendar.rangeWithinAvailability(start_at, end_at, props.availabilityRanges)) {
    return toast.warning('Спочатку відкрийте цей інтервал для запису.')
  }

  pending.value = true
  try {
    if (action === 'booking') {
      const serviceIds = form.service_ids.map(Number).filter(Number.isFinite)
      if (!serviceIds.length) return toast.warning('Виберіть хоча б одну послугу.')
      const booking = await createManualBooking(start_at, end_at, serviceIds)
      toast.bookingCreated()
      emit('resolve', { action, booking })
    } else {
      const block = { start_at, end_at, reason: form.note.trim() || null }
      if (isAdmin.value) await api.adminCreateTimeBlock({ ...block, master_id: masterId })
      else await api.createMyTimeBlock(block)
      toast.success('Блокування часу створено.')
      emit('resolve', { action })
    }
  } catch (cause) {
    if (action === 'booking' && !isAdmin.value) {
      if (cause instanceof SessionPrincipalContextChangedError || apiErrorMessage(cause, '') === 'principal_context_changed') {
        return toast.error('Сеанс змінився. Перевірте обліковий запис і календар перед повторним збереженням.')
      }
      if (responseStatus(cause) === 409) return toast.error('Не вдалося зберегти запис. Перевірте доступність вибраного часу.')
      if (cause instanceof Error && cause.message === 'Сесію оновлено. Повторіть операцію.') return toast.error(cause.message)
      if (isMissingCreateEndpoint(cause)) return toast.error('Ручне бронювання зараз недоступне. Спробуйте пізніше.')
    }
    toast.error(apiErrorMessage(cause, action === 'booking' ? 'Не вдалося створити бронювання.' : 'Не вдалося створити блокування часу.'))
  } finally {
    pending.value = false
  }
}

watch(
  () => form.service_ids.slice(),
  () => {
    if (form.action !== 'booking') return
    const nextDuration = defaultDurationMinutes()
    if (!durationEdited.value || form.duration_minutes <= calendar.slotMinutes) {
      form.duration_minutes = nextDuration
      durationEdited.value = false
      syncEndTimeFromDuration()
    }
  },
)

watch(
  () => [form.start_time, form.duration_minutes, form.action] as const,
  () => {
    if (form.action === 'booking') syncEndTimeFromDuration()
  },
)

watch(
  () => form.end_time,
  () => {
    if (syncingEndTime.value || form.action !== 'booking') return
    setDurationFromRange()
  },
)

const markDurationEdited = () => {
  durationEdited.value = true
}

const selectCustomer = (customer: CustomerSummary) => {
  form.customer_phone = customer.phone
  form.customer_name = [customer.name, customer.surname].filter(Boolean).join(' ').trim() || `Клієнт #${customer.id}`
}

const submitIcon = computed(() => {
  if (form.action === 'booking') return PlusIcon
  if (form.action === 'block') return NoSymbolIcon
  return LockOpenIcon
})

const submitClass = computed(() => {
  if (form.action === 'booking') return 'backoffice-modal-action-primary'
  if (form.action === 'block') return 'backoffice-modal-action-danger'
  return 'backoffice-modal-action-success'
})

const submitLabel = computed(() => {
  if (form.action === 'booking') return 'Створити бронювання'
  if (form.action === 'block') return 'Заблокувати час'
  return 'Відкрити для запису'
})
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    max-width-class="availability-modal max-w-4xl"
    fill-height
    :close-on-backdrop="!modalBusy"
    :close-on-escape="!modalBusy"
    @update:model-value="close"
    @after-leave="emit('after-leave')"
  >
    <template #head>
      <ModalHeading eyebrow="Календар" :disabled="modalBusy" @close="close">
        Новий інтервал
      </ModalHeading>
      <BaseSegmentedControl
        class="mt-2 shrink-0"
        aria-label="Дія з інтервалом"
        :model-value="form.action"
        :options="actionOptions"
        container-class="grid grid-cols-3 gap-1 rounded-xl bg-ui-subtle p-1 xl:gap-2 xl:rounded-2xl"
        option-class="inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-medium leading-tight transition xl:min-h-11 xl:gap-2 xl:rounded-xl xl:px-3 xl:py-2 xl:text-sm"
        active-class="bg-ui-surface text-ui-primary shadow-sm"
        inactive-class="text-ui-secondary hover:text-ui-primary"
        @update:model-value="setCalendarAction"
      />
    </template>

    <template #body>
      <div class="flex h-full min-h-full flex-col gap-3">


        <AvailabilityWindowForm
          class="flex-1"
          v-show="form.action === 'availability'"
          :active="modelValue && form.action === 'availability'"
          :admin="isAdmin"
          :masters="selectedMasterOptions"
          :initial-master-id="masterId"
          :initial-date="form.date"
          :initial-start-time="form.start_time"
          :initial-end-time="form.end_time"
          @busy="availabilityBusy = $event"
          @saved="emit('progress', $event)"
          @complete="emit('update:modelValue', false)"
        />
        <form v-show="form.action !== 'availability'" class="space-y-3 xl:space-y-5" @submit.prevent="submit">
        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 md:grid-cols-3 xl:gap-4">
          <label class="col-span-2 min-w-0 space-y-1 text-xs text-ui-secondary md:col-span-1 xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <CalendarDaysIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Дата
            </span>
            <BaseCalendar v-model="form.date" required class="min-w-0 w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3" />
          </label>
          <label class="min-w-0 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <ClockIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Початок
            </span>
            <BaseInput v-model="form.start_time" required type="time" :min="calendar.workdayStart" :max="calendar.workdayEnd" class="min-w-0 w-full rounded-xl border border-ui px-3 py-2 text-sm disabled:bg-ui-disabled disabled:text-ui-disabled xl:rounded-2xl xl:px-4 xl:py-3" />
          </label>
          <label class="min-w-0 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <ClockIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Завершення
            </span>
            <BaseInput v-model="form.end_time" required type="time" :min="calendar.workdayStart" :max="calendar.workdayEnd" class="min-w-0 w-full rounded-xl border border-ui px-3 py-2 text-sm disabled:bg-ui-disabled disabled:text-ui-disabled xl:rounded-2xl xl:px-4 xl:py-3" />
          </label>
        </div>

        <div
          v-if="form.action === 'booking'"
          class="grid gap-2 xl:gap-4"
          :class="isAdmin ? 'md:grid-cols-[minmax(0,1fr)_9rem_minmax(12rem,0.75fr)]' : 'md:grid-cols-[minmax(0,1fr)_9rem]'"
        >
          <div class="min-w-0 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <ScissorsIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Послуги
            </span>
            <ServiceMultiSelect v-model="form.service_ids" :services="services" />
          </div>
          <label class="min-w-0 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <ClockIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Тривалість, хв
            </span>
            <BaseInput v-model.number="form.duration_minutes"
              required
              type="number"
              min="1"
              step="1"
              class="w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3"
              @input="markDurationEdited" />
          </label>
          <label v-if="isAdmin" class="min-w-0 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <ReceiptPercentIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Акція
            </span>
            <BaseSelect
              :model-value="form.promotion_code"
              :options="promotionOptions"
              placeholder="Без акції"
              menu-class="z-[260]"
              aria-label="Акція"
              @update:model-value="form.promotion_code = String($event || '')"
            />
          </label>
        </div>

        <div v-if="form.action === 'booking'" class="grid grid-cols-1 gap-2 min-[676px]:grid-cols-2 xl:gap-4">
          <label class="space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
            <span class="inline-flex items-center gap-1.5 font-medium">
              <UserIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
              Ім’я клієнта
            </span>
            <BaseInput v-model="form.customer_name" required class="w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3" />
          </label>
          <BaseCustomerPhoneInput
            v-model="form.customer_phone"
            required
            label="Телефон клієнта"
            label-class="text-xs text-ui-secondary xl:text-sm"
            label-content-class="inline-flex items-center gap-1.5 font-medium"
            icon-class="h-4 w-4 text-ui-secondary"
            input-class="w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3"
            @select="selectCustomer"
          />
        </div>

        <label v-if="form.action !== 'availability'" class="block mt-2 space-y-1 text-xs text-ui-secondary xl:space-y-2 xl:text-sm">
          <span class="inline-flex items-center gap-1.5 font-medium">
            <ChatBubbleLeftEllipsisIcon class="h-4 w-4 text-ui-secondary" aria-hidden="true" />
            {{ form.action === 'booking' ? 'Коментар' : 'Причина' }}
          </span>
          <BaseTextarea v-model="form.note" rows="2" class="w-full rounded-xl border border-ui px-3 py-2 text-sm xl:rounded-2xl xl:px-4 xl:py-3" />
        </label>

        <footer class="backoffice-modal-actions pt-3 xl:pt-5">
          <BaseButton
            type="submit"
            :disabled="pending"
            class="backoffice-modal-action-button"
            :class="submitClass"
          >
            <component :is="submitIcon" v-if="!pending" class="h-4 w-4" aria-hidden="true" />
            {{ pending ? 'Збереження...' : submitLabel }}
          </BaseButton>
          <BaseButton type="button" class="backoffice-modal-action-button backoffice-modal-action-secondary" :disabled="modalBusy" @click="resetForm">
            <ArrowPathIcon class="h-4 w-4" aria-hidden="true" />
            Скинути
          </BaseButton>
          <BaseButton type="button" class="backoffice-modal-action-button backoffice-modal-action-neutral" @click="close">
            <XMarkIcon class="h-4 w-4" aria-hidden="true" />
            Скасувати
          </BaseButton>
        </footer>
        </form>
      </div>
    </template>
  </BaseModal>
</template>
