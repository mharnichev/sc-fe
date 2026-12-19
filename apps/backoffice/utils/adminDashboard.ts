import type {
  DashboardActionCode,
  DashboardActionSignal,
  DashboardComparableMetric,
  DashboardMasterBreakdownItem,
  DashboardSignalThresholds,
} from '~/utils/adminDashboardContract'

export type AdminDashboardPreset = 'today' | '7d' | '30d' | 'mtd' | 'custom'
export type AdminDashboardMasterSortKey =
  | 'gross_revenue'
  | 'completed_visits'
  | 'average_check'
  | 'utilisation_rate'
  | 'revenue_per_available_hour'
  | 'returning_client_share'
  | 'approved_rating'
export type SortDirection = 'asc' | 'desc'
export interface AdminDashboardMetricComparison {
  absolute_change: null
  percentage_change: string | number | null
}

export interface DashboardDateRange {
  preset: AdminDashboardPreset
  dateFrom: string
  dateTo: string
}

const dateInputPattern = /^\d{4}-\d{2}-\d{2}$/
export const DASHBOARD_MAX_RANGE_DAYS = 366

export const addDashboardDays = (dateInput: string, days: number) => {
  const [year, month, day] = dateInput.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return dateInput
  const date = new Date(Date.UTC(year, month - 1, day + days, 12))
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export const isDashboardDateInput = (value: unknown): value is string => {
  if (typeof value !== 'string' || !dateInputPattern.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return false
  const parsed = new Date(Date.UTC(year, month - 1, day, 12))
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
}

export const resolveDashboardPreset = (
  preset: Exclude<AdminDashboardPreset, 'custom'>,
  today: string,
): DashboardDateRange => {
  if (preset === 'today') return { preset, dateFrom: today, dateTo: today }
  if (preset === '7d') return { preset, dateFrom: addDashboardDays(today, -6), dateTo: today }
  if (preset === '30d') return { preset, dateFrom: addDashboardDays(today, -29), dateTo: today }
  return { preset, dateFrom: `${today.slice(0, 7)}-01`, dateTo: today }
}

export const DEFAULT_DASHBOARD_PRESET = 'mtd'

export const resolveDashboardRange = (
  query: {
    preset?: unknown
    dateFrom?: unknown
    dateTo?: unknown
  },
  today: string,
): DashboardDateRange => {
  const preset = ['today', '7d', '30d', 'mtd', 'custom'].includes(String(query.preset))
    ? query.preset as AdminDashboardPreset
    : DEFAULT_DASHBOARD_PRESET

  if (
    preset === 'custom'
    && isDashboardDateInput(query.dateFrom)
    && isDashboardDateInput(query.dateTo)
    && dashboardDateRangeError(query.dateFrom, query.dateTo) === null
  ) {
    return { preset, dateFrom: query.dateFrom, dateTo: query.dateTo }
  }

  return resolveDashboardPreset(preset === 'custom' ? DEFAULT_DASHBOARD_PRESET : preset, today)
}

export const dashboardRangeDays = (dateFrom: string, dateTo: string) => {
  if (!isDashboardDateInput(dateFrom) || !isDashboardDateInput(dateTo)) return null
  const start = Date.parse(`${dateFrom}T12:00:00Z`)
  const end = Date.parse(`${dateTo}T12:00:00Z`)
  return Math.floor((end - start) / 86_400_000) + 1
}

export const dashboardDateRangeError = (dateFrom: string, dateTo: string) => {
  if (!dateFrom || !dateTo) return 'Оберіть початкову та кінцеву дати.'
  if (!isDashboardDateInput(dateFrom) || !isDashboardDateInput(dateTo)) {
    return 'Вкажіть коректні календарні дати.'
  }
  if (dateFrom > dateTo) return 'Початкова дата не може бути пізніше кінцевої.'
  const days = dashboardRangeDays(dateFrom, dateTo)
  if (days !== null && days > DASHBOARD_MAX_RANGE_DAYS) {
    return `Період не може перевищувати ${DASHBOARD_MAX_RANGE_DAYS} календарних днів.`
  }
  return null
}

export const hasDashboardMetric = (value: unknown) =>
  value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))

export const normalizeDashboardRate = (value: string | number | null | undefined) => {
  if (!hasDashboardMetric(value)) return null
  return Number(value)
}

export const formatDashboardRate = (
  value: string | number | null | undefined,
  maximumFractionDigits = 1,
) => {
  const percentage = normalizeDashboardRate(value)
  if (percentage === null) return 'Недоступно'
  return `${percentage.toLocaleString('uk-UA', { maximumFractionDigits })}%`
}

export const formatDashboardHours = (value: number | null | undefined) => {
  if (!hasDashboardMetric(value)) return 'Недоступно'
  return `${Number(value).toLocaleString('uk-UA', { maximumFractionDigits: 1 })} год`
}

export const formatDashboardMinutesAsHours = (value: number | null | undefined) =>
  hasDashboardMetric(value) ? formatDashboardHours(Number(value) / 60) : 'Недоступно'

export const dashboardMetricComparison = (
  metric: DashboardComparableMetric | null | undefined,
): AdminDashboardMetricComparison | null => {
  if (!metric || metric.previous === null) return null
  return {
    absolute_change: null,
    percentage_change: metric.percent_change,
  }
}

export const dashboardReturningClientShare = (
  row: Pick<DashboardMasterBreakdownItem, 'new_clients' | 'returning_clients'>,
) => {
  const clientCount = row.new_clients + row.returning_clients
  return clientCount > 0 ? row.returning_clients * 100 / clientCount : null
}

export const compareDashboardMasterRows = (
  first: DashboardMasterBreakdownItem,
  second: DashboardMasterBreakdownItem,
  key: AdminDashboardMasterSortKey,
  direction: SortDirection,
) => {
  const firstValue = key === 'returning_client_share'
    ? dashboardReturningClientShare(first)
    : first[key]
  const secondValue = key === 'returning_client_share'
    ? dashboardReturningClientShare(second)
    : second[key]
  const firstAvailable = hasDashboardMetric(firstValue)
  const secondAvailable = hasDashboardMetric(secondValue)

  if (firstAvailable !== secondAvailable) return firstAvailable ? -1 : 1
  if (!firstAvailable && !secondAvailable) {
    return first.master_name.localeCompare(second.master_name, 'uk')
  }

  const result = Number(firstValue) - Number(secondValue)
  return direction === 'asc' ? result : -result
}

export const dashboardActionLabels: Record<DashboardActionCode, string> = {
  pending_bookings: 'Відкрити непідтверджені записи',
  elevated_cancellations: 'Переглянути скасування',
  unfilled_capacity: 'Перевірити доступність',
  review_moderation_backlog: 'До модерації',
  failed_review_delivery: 'Перевірити доставку',
}

export const dashboardActionNextSteps: Record<DashboardActionCode, string> = {
  pending_bookings: 'Відкрийте записи зі статусом «очікує», зв’яжіться з клієнтом і підтвердьте або скасуйте запис.',
  elevated_cancellations: 'Перегляньте скасовані записи та знайдіть повторювані години або майстрів, після чого скоригуйте підтвердження записів.',
  unfilled_capacity: 'Перевірте, чи опублікований графік і блокування часу актуальні, та визначте вікна, які варто заповнити першими.',
  review_moderation_backlog: 'Перегляньте відгуки, що очікують, і схваліть або відхиліть кожен із них.',
  failed_review_delivery: 'Перевірте невдалі запити, канал доставки та коректність налаштувань перед повторною дією.',
}

const formatDashboardThresholdNumber = (value: string | number) =>
  Number(value).toLocaleString('uk-UA', { maximumFractionDigits: 1 })

export const dashboardSignalTriggerExplanation = (
  code: DashboardActionCode,
  thresholds: DashboardSignalThresholds,
) => {
  if (code === 'pending_bookings') {
    return `Сигнал з’являється, коли є не менше ${thresholds.pending_bookings_min_count} майбутніх записів зі статусом «очікує підтвердження».`
  }
  if (code === 'elevated_cancellations') {
    return [
      'Сигнал з’являється лише коли доступний попередній рівний період і одночасно виконані всі умови:',
      `скасовано не менше ${thresholds.cancellation_min_count} записів,`,
      `поточна частка скасувань не нижча за ${formatDashboardThresholdNumber(thresholds.cancellation_min_rate_percent)}%,`,
      `зростання становить щонайменше ${formatDashboardThresholdNumber(thresholds.cancellation_min_increase_percentage_points)} в. п.`,
    ].join(' ')
  }
  if (code === 'unfilled_capacity') {
    return `Сигнал з’являється, коли одночасно вільні щонайменше ${formatDashboardMinutesAsHours(thresholds.unfilled_capacity_min_minutes)} і це не менше ${formatDashboardThresholdNumber(thresholds.unfilled_capacity_min_percent)}% усієї майбутньої доступності.`
  }
  if (code === 'review_moderation_backlog') {
    return `Сигнал з’являється, коли модерації очікують щонайменше ${thresholds.review_moderation_backlog_min_count} відгуків.`
  }
  return `Сигнал з’являється, коли помилку доставки мають щонайменше ${thresholds.failed_review_delivery_min_count} запитів на відгук.`
}

export const formatDashboardSignalMetric = (signal: DashboardActionSignal) => {
  const value = Number(signal.metric_value)
  if (!Number.isFinite(value)) return 'Поточне значення недоступне'
  if (signal.metric_unit === 'percentage_points') {
    return `${formatDashboardThresholdNumber(value)} в. п. зростання`
  }
  if (signal.metric_unit === 'minutes') {
    return `${formatDashboardMinutesAsHours(value)} вільного часу`
  }
  const labels = {
    bookings: 'записів',
    reviews: 'відгуків',
    deliveries: 'помилок доставки',
  } as const
  return `${value.toLocaleString('uk-UA')} ${labels[signal.metric_unit]}`
}
