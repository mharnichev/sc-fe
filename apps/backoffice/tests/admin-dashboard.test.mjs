import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

const utilitySource = await readFile(new URL('../utils/adminDashboard.ts', import.meta.url), 'utf8')
const compiledUtility = ts.transpileModule(utilitySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const dashboard = await import(`data:text/javascript;base64,${Buffer.from(compiledUtility).toString('base64')}`)
const contractSource = await readFile(new URL('../utils/adminDashboardContract.ts', import.meta.url), 'utf8')
const compiledContract = ts.transpileModule(contractSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const contractModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledContract).toString('base64')}`
const contract = await import(contractModuleUrl)
const bookingFunnelUtilitySource = await readFile(new URL('../utils/bookingFunnelDashboard.ts', import.meta.url), 'utf8')
const compiledBookingFunnelUtility = ts.transpileModule(bookingFunnelUtilitySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(
  /from ['"]~\/utils\/adminDashboardContract['"]/,
  `from ${JSON.stringify(contractModuleUrl)}`,
)
const bookingFunnel = await import(
  `data:text/javascript;base64,${Buffer.from(compiledBookingFunnelUtility).toString('base64')}`,
)

const backendDashboardFixture = () => ({
  period: {
    current: { date_from: '2026-07-01', date_to: '2026-07-31', days: 31 },
    previous: { date_from: '2026-05-31', date_to: '2026-06-30', days: 31 },
    timezone: 'Europe/Kyiv',
    applied_master_id: null,
    comparison_requested: true,
    max_range_days: 366,
    definitions: {
      gross_revenue: 'Completed booking totals; revenue is not profit.',
      available_minutes: 'Availability less time blocks.',
      booked_minutes: 'Non-cancelled bookings inside availability.',
      cancellation_rate: 'Cancelled divided by all scheduled bookings.',
      retention_cohort: 'First completed visit in period with a fully observable repeat window.',
      service_allocation: 'Allocated snapshot values.',
      no_show: 'Unavailable.',
      prime_time: 'Kyiv local prime time.',
    },
    signal_thresholds: {
      pending_bookings_min_count: 1,
      cancellation_min_count: 3,
      cancellation_min_rate_percent: '15.00',
      cancellation_min_increase_percentage_points: '5.00',
      unfilled_capacity_min_minutes: 120,
      unfilled_capacity_min_percent: '30.00',
      review_moderation_backlog_min_count: 1,
      failed_review_delivery_min_count: 1,
    },
  },
  executive: {
    gross_revenue: { current: '900.00', previous: '750.00', percent_change: '20.00' },
    completed_visits: { current: 2, previous: 1, percent_change: '100.00' },
    unique_clients: { current: 2, previous: 1, percent_change: '100.00' },
    new_database_customers: { current: 3, previous: 2, percent_change: '50.00' },
    average_check: { current: '450.00', previous: '750.00', percent_change: '-40.00' },
    booking_subtotal: { current: '1000.00', previous: '800.00', percent_change: '25.00' },
    promotion_discount_amount: { current: '100.00', previous: '50.00', percent_change: '100.00' },
  },
  capacity_and_leakage: {
    available_minutes: 600,
    booked_minutes: 120,
    utilisation_rate: '20.00',
    cancelled_visits: 1,
    cancellation_rate: { current: '25.00', previous: '10.00', change_percentage_points: '15.00' },
    pending_unconfirmed_upcoming_bookings: 1,
    empty_upcoming_capacity_minutes: 480,
    empty_upcoming_capacity_rate: '80.00',
    prime_time_empty_windows: [],
    no_show_visits: null,
    no_show_status: 'unavailable',
  },
  retention: {
    new_clients: 1,
    returning_clients: 1,
    repeat_30_day: { window_days: 30, repeated_clients: 1, eligible_clients: 1, repeat_rate: '100.00' },
    repeat_45_day: { window_days: 45, repeated_clients: 0, eligible_clients: 0, repeat_rate: null },
    repeat_60_day: { window_days: 60, repeated_clients: 0, eligible_clients: 0, repeat_rate: null },
  },
  masters: [{
    master_id: 3,
    master_name: 'Андрій',
    gross_revenue: '900.00',
    completed_visits: 2,
    average_check: '450.00',
    available_minutes: 600,
    booked_minutes: 120,
    utilisation_rate: '20.00',
    revenue_per_available_hour: '90.00',
    new_clients: 1,
    returning_clients: 1,
    approved_rating: '5.0',
    approved_review_count: 1,
  }],
  services: [{
    service_id: 9,
    service_name: 'Стрижка',
    completed_visits: 2,
    gross_revenue: '900.00',
    subtotal: '1000.00',
    discounts: '100.00',
    average_realized_revenue_per_completed_service: '450.00',
  }],
  booking_funnel: {
    calculation_version: 3,
    timezone: 'Europe/Kyiv',
    cohort_definition: 'Attempts started in the selected period.',
    master_attribution_definition: 'Early steps follow the selected master in the same attempt.',
    status: 'available',
    status_reason: null,
    tracking_gap_count: 0,
    steps: [
      { event_type: 'booking_start', count: 100 },
      { event_type: 'service_selected', count: 80 },
      { event_type: 'master_selected', count: 60 },
      { event_type: 'slot_selected', count: 30 },
      { event_type: 'contact_entered', count: 15 },
      { event_type: 'booking_success', count: 0 },
    ],
    step_to_step_conversion: [
      { from_step: 'booking_start', to_step: 'service_selected', from_count: 100, to_count: 80, conversion_percent: '80.00', status: 'available', unavailable_reason: null },
      { from_step: 'service_selected', to_step: 'master_selected', from_count: 80, to_count: 60, conversion_percent: '75.00', status: 'available', unavailable_reason: null },
      { from_step: 'master_selected', to_step: 'slot_selected', from_count: 60, to_count: 30, conversion_percent: '50.00', status: 'available', unavailable_reason: null },
      { from_step: 'slot_selected', to_step: 'contact_entered', from_count: 30, to_count: 15, conversion_percent: '50.00', status: 'available', unavailable_reason: null },
      { from_step: 'contact_entered', to_step: 'booking_success', from_count: 15, to_count: 0, conversion_percent: '0.00', status: 'available', unavailable_reason: null },
    ],
    overall_conversion: {
      started: 100,
      succeeded: 0,
      conversion_percent: '0.00',
      status: 'available',
      unavailable_reason: null,
    },
    drop_offs: [
      { from_step: 'booking_start', to_step: 'service_selected', count: 20, drop_off_percent: '20.00', status: 'available' },
      { from_step: 'service_selected', to_step: 'master_selected', count: 20, drop_off_percent: '25.00', status: 'available' },
      { from_step: 'master_selected', to_step: 'slot_selected', count: 30, drop_off_percent: '50.00', status: 'available' },
      { from_step: 'slot_selected', to_step: 'contact_entered', count: 15, drop_off_percent: '50.00', status: 'available' },
      { from_step: 'contact_entered', to_step: 'booking_success', count: 15, drop_off_percent: '100.00', status: 'available' },
    ],
    operational_alerts: [
      { code: 'no_slot', count: 12, rate_percent: '20.00', triggered: true },
      { code: 'stale_schedule', count: 0, rate_percent: '0.00', triggered: false },
      { code: 'booking_error', count: 2, rate_percent: '4.00', triggered: true },
    ],
    alert_thresholds: {
      no_slot_min_count: 3,
      no_slot_rate_percent: '20.00',
      stale_schedule_count: 1,
      booking_error_count: 1,
      meaningful_step_sessions: 5,
    },
    no_slot_dates: [{
      target_date: '2026-07-30',
      observations: 8,
      unique_sessions: 6,
      affected_masters: 2,
      first_observed_at: '2026-07-23T08:15:00+03:00',
      last_observed_at: '2026-07-24T18:45:00+03:00',
    }, {
      target_date: '2026-07-31',
      observations: 4,
      unique_sessions: 4,
      affected_masters: 1,
      first_observed_at: '2026-07-24T10:00:00+03:00',
      last_observed_at: '2026-07-24T12:30:00+03:00',
    }],
    no_slot_outcomes: {
      status: 'available',
      affected_sessions: 6,
      booked_sessions: 2,
      time_selected_sessions: 1,
      unresolved_sessions: 2,
      pending_sessions: 1,
      denominator_sessions: 5,
      unresolved_rate_sessions: 2,
      unresolved_rate_percent: '40.00',
    },
    no_slot_contexts: [{
      target_date: '2026-07-30',
      master_id: 3,
      master_name: 'Андрій',
      services: [
        { service_id: 9, service_name: 'Стрижка' },
        { service_id: 10, service_name: 'Борода' },
      ],
      duration_minutes: 90,
      observations: 8,
      unique_sessions: 6,
      first_observed_at: '2026-07-23T08:15:00+03:00',
      last_observed_at: '2026-07-24T18:45:00+03:00',
    }],
    no_slot_context_limit: 250,
    no_slot_contexts_truncated: false,
    no_slot_unknown_date_count: 3,
    unattributed_booking_successes: 0,
    weekly_insight_uk: 'Найбільше відвідувачів зупиняються перед підтвердженням запису.',
    recommended_action: {
      code: 'investigate_booking_completion',
      title_uk: 'Перевірити завершення запису',
      explanation_uk: 'Перевірте валідацію та повідомлення про помилки.',
      recommended_backoffice_route: '/bookings',
      based_on: 'contact_entered_to_booking_success',
    },
    latest_weekly_digest: null,
  },
  telegram_bookings: {
    calculation_version: 1,
    timezone: 'Europe/Kyiv',
    period_basis: 'booking_created_at',
    created_bookings: { current: 4, previous: 2, percent_change: '100.00' },
    unique_clients: { current: 3, previous: 2, percent_change: '50.00' },
    status_counts: {
      pending: 1,
      confirmed: 2,
      completed: 0,
      cancelled: 1,
    },
    historical_data_status: 'partial_before_source_tracking',
  },
  actionable_signals: [{
    severity: 'warning',
    code: 'pending_bookings',
    title_uk: 'Є непідтверджені записи',
    explanation_uk: 'Потрібна дія адміністратора.',
    metric_value: '1',
    metric_unit: 'bookings',
    recommended_backoffice_route: '/bookings?status=pending',
  }],
})

const emptyBookingFunnelFixture = () => ({
  calculation_version: 2,
  timezone: 'Europe/Kyiv',
  cohort_definition: 'Attempts started in the selected period.',
  master_attribution_definition: 'Early steps follow the selected master in the same attempt.',
  status: 'empty',
  status_reason: 'No booking funnel events were recorded in the selected period.',
  tracking_gap_count: 0,
  steps: [],
  step_to_step_conversion: [],
  overall_conversion: null,
  drop_offs: [],
  operational_alerts: [],
  alert_thresholds: {
    no_slot_min_count: 3,
    no_slot_rate_percent: '20.00',
    stale_schedule_count: 1,
    booking_error_count: 1,
    meaningful_step_sessions: 5,
  },
  no_slot_dates: [],
  no_slot_contexts: [],
  no_slot_context_limit: 250,
  no_slot_contexts_truncated: false,
  no_slot_unknown_date_count: 0,
  unattributed_booking_successes: 0,
  weekly_insight_uk: 'За вибраний період подій воронки ще немає.',
  recommended_action: null,
  latest_weekly_digest: null,
})

test('dashboard presets are inclusive and calendar-safe', () => {
  assert.deepEqual(
    dashboard.resolveDashboardPreset('today', '2026-07-23'),
    { preset: 'today', dateFrom: '2026-07-23', dateTo: '2026-07-23' },
  )
  assert.deepEqual(
    dashboard.resolveDashboardPreset('7d', '2026-03-02'),
    { preset: '7d', dateFrom: '2026-02-24', dateTo: '2026-03-02' },
  )
  assert.deepEqual(
    dashboard.resolveDashboardPreset('30d', '2024-03-01'),
    { preset: '30d', dateFrom: '2024-02-01', dateTo: '2024-03-01' },
  )
  assert.deepEqual(
    dashboard.resolveDashboardPreset('mtd', '2026-07-23'),
    { preset: 'mtd', dateFrom: '2026-07-01', dateTo: '2026-07-23' },
  )
})

test('dashboard defaults to month-to-date and respects explicit periods', () => {
  assert.deepEqual(dashboard.resolveDashboardRange({}, '2026-07-23'),
    { preset: 'mtd', dateFrom: '2026-07-01', dateTo: '2026-07-23' })
  assert.deepEqual(dashboard.resolveDashboardRange({ preset: '30d' }, '2026-07-23'),
    { preset: '30d', dateFrom: '2026-06-24', dateTo: '2026-07-23' })
})

test('custom dashboard ranges reject invalid and reversed dates', () => {
  assert.deepEqual(
    dashboard.resolveDashboardRange({
      preset: 'custom',
      dateFrom: '2026-07-01',
      dateTo: '2026-07-23',
    }, '2026-07-23'),
    { preset: 'custom', dateFrom: '2026-07-01', dateTo: '2026-07-23' },
  )
  assert.deepEqual(
    dashboard.resolveDashboardRange({
      preset: 'custom',
      dateFrom: '2026-07-31',
      dateTo: '2026-07-01',
    }, '2026-07-23'),
    { preset: 'mtd', dateFrom: '2026-07-01', dateTo: '2026-07-23' },
  )
  assert.equal(dashboard.isDashboardDateInput('2026-02-30'), false)
  assert.equal(
    dashboard.dashboardDateRangeError('2025-01-01', '2026-01-02'),
    'Період не може перевищувати 366 календарних днів.',
  )
  assert.equal(dashboard.dashboardDateRangeError('2025-01-02', '2026-01-02'), null)
})

test('rates preserve backend percentage semantics and unavailable state', () => {
  assert.equal(dashboard.formatDashboardRate(0.625), '0,6%')
  assert.equal(dashboard.formatDashboardRate(62.5), '62,5%')
  assert.equal(dashboard.formatDashboardRate(null), 'Недоступно')
  assert.equal(dashboard.hasDashboardMetric(0), true)
})

test('action signal explanations use backend thresholds and metric units', () => {
  const thresholds = backendDashboardFixture().period.signal_thresholds

  assert.match(
    dashboard.dashboardSignalTriggerExplanation('pending_bookings', thresholds),
    /не менше 1/,
  )
  assert.match(
    dashboard.dashboardSignalTriggerExplanation('elevated_cancellations', thresholds),
    /не менше 3 записів.*15%.*5 в\. п\./,
  )
  assert.match(
    dashboard.dashboardSignalTriggerExplanation('unfilled_capacity', thresholds),
    /2 год.*30%/,
  )
  assert.equal(
    dashboard.formatDashboardSignalMetric({
      metric_value: '90',
      metric_unit: 'minutes',
    }),
    '1,5 год вільного часу',
  )
  assert.equal(
    dashboard.formatDashboardSignalMetric({
      metric_value: '7.5',
      metric_unit: 'percentage_points',
    }),
    '7,5 в. п. зростання',
  )
})

test('booking funnel mapping uses backend conversion and drop-off values without recalculation', () => {
  const funnel = backendDashboardFixture().booking_funnel
  const rows = bookingFunnel.mapBookingFunnelRows(funnel)

  assert.deepEqual(rows.map(row => row.step), [
    'booking_start',
    'service_selected',
    'master_selected',
    'slot_selected',
    'contact_entered',
    'booking_success',
  ])
  assert.equal(rows[3].count, 30)
  assert.equal(rows[3].conversion.conversion_percent, '50.00')
  assert.equal(rows[3].dropOff.count, 30)
  assert.equal(rows[5].conversion.conversion_percent, '0.00')
  assert.equal(rows[5].dropOff.drop_off_percent, '100.00')
})

test('booking funnel alert explanations use the supplied compound thresholds', () => {
  const thresholds = backendDashboardFixture().booking_funnel.alert_thresholds

  assert.match(
    bookingFunnel.bookingFunnelAlertTriggerExplanation('no_slot', thresholds),
    /сесій з порожнім пошуком сягає порога 3.*не менше 20%/,
  )
  assert.match(
    bookingFunnel.bookingFunnelAlertTriggerExplanation('stale_schedule', thresholds),
    /щонайменше 1/,
  )
  assert.match(
    bookingFunnel.bookingFunnelAlertTriggerExplanation('booking_error', thresholds),
    /щонайменше 1/,
  )
})

test('no-slot outcomes distinguish encounters, continuations, and unavailable legacy data', () => {
  const current = backendDashboardFixture()
  const parsed = contract.parseAdminDashboardResponse(current).booking_funnel
  assert.equal(parsed.calculation_version, 3)
  assert.deepEqual(bookingFunnel.bookingNoSlotOutcomeDisplay(parsed), {
    affected: 6,
    booked: 2,
    selected: 1,
    unresolved: 2,
    pending: 1,
    denominator: 5,
    rateSessions: 2,
    ratePercent: '40.00',
  })
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(parsed.no_slot_outcomes.unresolved_rate_percent), '40%')

  const legacy = backendDashboardFixture()
  legacy.booking_funnel.calculation_version = 2
  legacy.booking_funnel.operational_alerts[1].rate_percent = null
  legacy.booking_funnel.operational_alerts[2].rate_percent = null
  delete legacy.booking_funnel.no_slot_outcomes
  assert.equal(bookingFunnel.bookingNoSlotOutcomeDisplay(contract.parseAdminDashboardResponse(legacy).booking_funnel), null)

  const missingBaseline = backendDashboardFixture()
  missingBaseline.booking_funnel.no_slot_outcomes.denominator_sessions = 0
  missingBaseline.booking_funnel.no_slot_outcomes.unresolved_rate_sessions = 0
  missingBaseline.booking_funnel.no_slot_outcomes.unresolved_rate_percent = null
  const withoutRate = bookingFunnel.bookingNoSlotOutcomeDisplay(
    contract.parseAdminDashboardResponse(missingBaseline).booking_funnel,
  )
  assert.equal(withoutRate.booked, 2)
  assert.equal(withoutRate.unresolved, 2)
  assert.equal(withoutRate.ratePercent, null)
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(withoutRate.ratePercent), 'Недоступно')

  const unavailable = backendDashboardFixture()
  unavailable.booking_funnel.no_slot_outcomes.status = 'unavailable'
  assert.equal(bookingFunnel.bookingNoSlotOutcomeDisplay(contract.parseAdminDashboardResponse(unavailable).booking_funnel), null)
})

test('v3 full dashboard accepts bounded percentages for every operational alert', () => {
  const response = contract.parseAdminDashboardResponse(backendDashboardFixture())
  assert.equal(response.booking_funnel.operational_alerts[1].rate_percent, '0.00')
  assert.equal(response.booking_funnel.operational_alerts[2].rate_percent, '4.00')

  const withDigest = backendDashboardFixture()
  withDigest.booking_funnel.latest_weekly_digest = {
    scope: 'all_masters', period_start: '2026-07-20', period_end: '2026-07-26',
    generated_at: '2026-07-27T08:00:00Z', status: 'available',
    insight_uk: 'Підсумок за тиждень.', recommended_action: null,
    step_counts: withDigest.booking_funnel.steps,
    operational_alerts: withDigest.booking_funnel.operational_alerts,
  }
  assert.equal(
    contract.parseAdminDashboardResponse(withDigest).booking_funnel.latest_weekly_digest.operational_alerts[2].rate_percent,
    '4.00',
  )

  const invalid = backendDashboardFixture()
  invalid.booking_funnel.operational_alerts[2].rate_percent = '120.00'
  assert.throws(
    () => contract.parseAdminDashboardResponse(invalid),
    /booking_funnel\.operational_alerts\.2\.rate_percent/,
  )

  const legacy = backendDashboardFixture()
  legacy.booking_funnel.calculation_version = 2
  legacy.booking_funnel.operational_alerts[1].rate_percent = null
  legacy.booking_funnel.operational_alerts[2].rate_percent = null
  assert.equal(contract.parseAdminDashboardResponse(legacy).booking_funnel.operational_alerts[2].rate_percent, null)
})

test('no-slot outcome contract accepts master-selected denominators and rejects broken partitions', () => {
  const brokenPartition = backendDashboardFixture()
  brokenPartition.booking_funnel.no_slot_outcomes.pending_sessions = 2
  assert.throws(() => contract.parseAdminDashboardResponse(brokenPartition), /booking_funnel\.no_slot_outcomes/)

  const broaderDenominator = backendDashboardFixture()
  broaderDenominator.booking_funnel.no_slot_outcomes.denominator_sessions = 10
  assert.equal(contract.parseAdminDashboardResponse(broaderDenominator).booking_funnel.no_slot_outcomes.denominator_sessions, 10)

  const invalidRate = backendDashboardFixture()
  invalidRate.booking_funnel.no_slot_outcomes.unresolved_rate_percent = '120.00'
  assert.throws(() => contract.parseAdminDashboardResponse(invalidRate), /booking_funnel\.no_slot_outcomes\.unresolved_rate_percent/)
})

test('booking funnel percentages preserve backend percent units and zero conversions', () => {
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(0), '0%')
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(0.625), '0,6%')
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(62.5), '62,5%')
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(null), 'Недоступно')
  assert.equal(bookingFunnel.formatBookingFunnelPercentage(0, 'unavailable'), 'Недоступно')
})

test('booking funnel empty state is distinct from an observed zero conversion', () => {
  assert.equal(bookingFunnel.bookingFunnelDisplayState(emptyBookingFunnelFixture()), 'empty')
  assert.equal(
    bookingFunnel.bookingFunnelDisplayState(backendDashboardFixture().booking_funnel),
    'available',
  )
  assert.equal(
    bookingFunnel.mapBookingFunnelRows(emptyBookingFunnelFixture()).every(row => row.count === null),
    true,
  )
  assert.equal(
    bookingFunnel.mapBookingFunnelRows(backendDashboardFixture().booking_funnel)[5].count,
    0,
  )
})

test('master sorting uses quality metrics and always keeps unavailable rows last', () => {
  const rows = [
    { master_name: 'Андрій', gross_revenue: 5000, revenue_per_available_hour: 500 },
    { master_name: 'Богдан', gross_revenue: 7000, revenue_per_available_hour: null },
    { master_name: 'Василь', gross_revenue: 4000, revenue_per_available_hour: 800 },
  ]
  const descending = [...rows].sort((first, second) =>
    dashboard.compareDashboardMasterRows(first, second, 'revenue_per_available_hour', 'desc'))
  const ascending = [...rows].sort((first, second) =>
    dashboard.compareDashboardMasterRows(first, second, 'revenue_per_available_hour', 'asc'))

  assert.deepEqual(descending.map(row => row.master_name), ['Василь', 'Андрій', 'Богдан'])
  assert.deepEqual(ascending.map(row => row.master_name), ['Андрій', 'Василь', 'Богдан'])
})

test('returning-client share is explicit and sortable without treating an empty cohort as zero', () => {
  const rows = [
    { master_name: 'Андрій', new_clients: 4, returning_clients: 6 },
    { master_name: 'Богдан', new_clients: 0, returning_clients: 0 },
    { master_name: 'Василь', new_clients: 1, returning_clients: 4 },
  ]

  assert.equal(dashboard.dashboardReturningClientShare(rows[0]), 60)
  assert.equal(dashboard.dashboardReturningClientShare(rows[1]), null)
  assert.deepEqual(
    [...rows]
      .sort((first, second) =>
        dashboard.compareDashboardMasterRows(first, second, 'returning_client_share', 'desc'))
      .map(row => row.master_name),
    ['Василь', 'Андрій', 'Богдан'],
  )
})

test('BE dashboard fixture is runtime-validated before rendering', () => {
  const response = contract.parseAdminDashboardResponse(backendDashboardFixture())

  assert.equal(response.executive.gross_revenue.current, '900.00')
  assert.equal(response.executive.new_database_customers.current, 3)
  assert.equal(response.retention.repeat_30_day.eligible_clients, 1)
  assert.equal(response.masters[0].master_name, 'Андрій')
  assert.equal(response.services[0].average_realized_revenue_per_completed_service, '450.00')
  assert.equal(response.booking_funnel.steps[0].event_type, 'booking_start')
  assert.equal(response.booking_funnel.overall_conversion.conversion_percent, '0.00')
  assert.equal(response.booking_funnel.no_slot_dates[0].target_date, '2026-07-30')
  assert.equal(response.booking_funnel.no_slot_contexts[0].master_name, 'Андрій')
  assert.equal(response.booking_funnel.no_slot_contexts[0].services[1].service_name, 'Борода')
  assert.equal(response.booking_funnel.no_slot_contexts[0].duration_minutes, 90)
  assert.equal(response.booking_funnel.no_slot_unknown_date_count, 3)
  assert.equal(response.booking_funnel.recommended_action.recommended_backoffice_route, '/bookings')
  assert.equal(response.telegram_bookings.created_bookings.current, 4)
  assert.equal(response.telegram_bookings.status_counts.confirmed, 2)
  assert.equal(response.actionable_signals[0].recommended_backoffice_route, '/bookings?status=pending')
  assert.throws(
    () => contract.parseAdminDashboardResponse({ ...backendDashboardFixture(), executive: undefined }),
    /Invalid admin dashboard response at executive/,
  )
  const unsafeRoute = backendDashboardFixture()
  unsafeRoute.actionable_signals[0].recommended_backoffice_route = '//external.example'
  assert.throws(
    () => contract.parseAdminDashboardResponse(unsafeRoute),
    /recommended_backoffice_route/,
  )
  const malformedTelegram = backendDashboardFixture()
  malformedTelegram.telegram_bookings.status_counts.confirmed = -1
  assert.throws(
    () => contract.parseAdminDashboardResponse(malformedTelegram),
    /telegram_bookings\.status_counts\.confirmed/,
  )
  const malformedFunnel = backendDashboardFixture()
  malformedFunnel.booking_funnel.step_to_step_conversion[0].conversion_percent = null
  assert.throws(
    () => contract.parseAdminDashboardResponse(malformedFunnel),
    /booking_funnel\.step_to_step_conversion\.0\.conversion_percent/,
  )
  const mismatchedTransitionBase = backendDashboardFixture()
  mismatchedTransitionBase.booking_funnel.step_to_step_conversion[0].from_count = 99
  assert.throws(
    () => contract.parseAdminDashboardResponse(mismatchedTransitionBase),
    /booking_funnel\.step_to_step_conversion\.0/,
  )
  const inconsistentTransitionRate = backendDashboardFixture()
  inconsistentTransitionRate.booking_funnel.step_to_step_conversion[0].conversion_percent = '79.00'
  assert.throws(
    () => contract.parseAdminDashboardResponse(inconsistentTransitionRate),
    /booking_funnel\.step_to_step_conversion\.0/,
  )
  const inconsistentDropOff = backendDashboardFixture()
  inconsistentDropOff.booking_funnel.drop_offs[0].count = 19
  assert.throws(
    () => contract.parseAdminDashboardResponse(inconsistentDropOff),
    /booking_funnel\.drop_offs\.0/,
  )
  const inconsistentTrackingGap = backendDashboardFixture()
  inconsistentTrackingGap.booking_funnel.tracking_gap_count = 1
  assert.throws(
    () => contract.parseAdminDashboardResponse(inconsistentTrackingGap),
    /booking_funnel\.tracking_gap_count/,
  )
  const impossibleUnavailableOverall = backendDashboardFixture()
  impossibleUnavailableOverall.booking_funnel.overall_conversion = {
    started: 100,
    succeeded: 1,
    conversion_percent: null,
    status: 'unavailable',
    unavailable_reason: 'Synthetic malformed intersection.',
  }
  assert.throws(
    () => contract.parseAdminDashboardResponse(impossibleUnavailableOverall),
    /booking_funnel\.overall_conversion\.succeeded/,
  )
  const malformedNoSlotDate = backendDashboardFixture()
  malformedNoSlotDate.booking_funnel.no_slot_dates[0].target_date = '2026-02-31'
  assert.throws(
    () => contract.parseAdminDashboardResponse(malformedNoSlotDate),
    /booking_funnel\.no_slot_dates\.0\.target_date/,
  )
  const duplicateNoSlotService = backendDashboardFixture()
  duplicateNoSlotService.booking_funnel.no_slot_contexts[0].services[1].service_id = 9
  assert.throws(
    () => contract.parseAdminDashboardResponse(duplicateNoSlotService),
    /booking_funnel\.no_slot_contexts\.0\.services\.1\.service_id/,
  )
  const invalidNoSlotDuration = backendDashboardFixture()
  invalidNoSlotDuration.booking_funnel.no_slot_contexts[0].duration_minutes = 0
  assert.throws(
    () => contract.parseAdminDashboardResponse(invalidNoSlotDuration),
    /booking_funnel\.no_slot_contexts\.0\.duration_minutes/,
  )
  const excessiveNoSlotContexts = backendDashboardFixture()
  excessiveNoSlotContexts.booking_funnel.no_slot_context_limit = 0
  assert.throws(
    () => contract.parseAdminDashboardResponse(excessiveNoSlotContexts),
    /booking_funnel\.no_slot_context_limit/,
  )
  const inconsistentOperationalAlert = backendDashboardFixture()
  inconsistentOperationalAlert.booking_funnel.operational_alerts[2].triggered = false
  assert.throws(
    () => contract.parseAdminDashboardResponse(inconsistentOperationalAlert),
    /booking_funnel\.operational_alerts/,
  )
  const invalidFunnelThreshold = backendDashboardFixture()
  invalidFunnelThreshold.booking_funnel.alert_thresholds.no_slot_rate_percent = '120.00'
  assert.throws(
    () => contract.parseAdminDashboardResponse(invalidFunnelThreshold),
    /booking_funnel\.alert_thresholds\.no_slot_rate_percent/,
  )
  const missingThreshold = backendDashboardFixture()
  delete missingThreshold.period.signal_thresholds.unfilled_capacity_min_percent
  assert.throws(
    () => contract.parseAdminDashboardResponse(missingThreshold),
    /period\.signal_thresholds\.unfilled_capacity_min_percent/,
  )
  const invalidSignalUnit = backendDashboardFixture()
  invalidSignalUnit.actionable_signals[0].metric_unit = 'customers'
  assert.throws(
    () => contract.parseAdminDashboardResponse(invalidSignalUnit),
    /actionable_signals\.0\.metric_unit/,
  )
  const emptyFunnel = backendDashboardFixture()
  emptyFunnel.booking_funnel = emptyBookingFunnelFixture()
  assert.equal(contract.parseAdminDashboardResponse(emptyFunnel).booking_funnel.status, 'empty')

  const weeklyDigest = backendDashboardFixture()
  weeklyDigest.booking_funnel.latest_weekly_digest = {
    scope: 'all_masters',
    period_start: '2026-07-13',
    period_end: '2026-07-19',
    generated_at: '2026-07-20T01:00:00+03:00',
    status: 'available',
    insight_uk: 'Тижневий зріз.',
    recommended_action: null,
    step_counts: structuredClone(weeklyDigest.booking_funnel.steps),
    operational_alerts: structuredClone(weeklyDigest.booking_funnel.operational_alerts),
  }
  assert.equal(
    contract.parseAdminDashboardResponse(weeklyDigest)
      .booking_funnel.latest_weekly_digest.period_end,
    '2026-07-19',
  )
  weeklyDigest.booking_funnel.latest_weekly_digest.period_end = '2026-07-18'
  assert.throws(
    () => contract.parseAdminDashboardResponse(weeklyDigest),
    /booking_funnel\.latest_weekly_digest\.period_end/,
  )
})

test('dashboard page uses the single typed business endpoint without legacy metric assembly', async () => {
  const [
    apiSource,
    pageSource,
    bookingsSource,
    reviewsSource,
    metricHelpSource,
    bookingFunnelSource,
    telegramBookingsSource,
  ] = await Promise.all([
    readFile(new URL('../composables/useBackofficeApi.ts', import.meta.url), 'utf8'),
    readFile(new URL('../pages/admin/dashboards/barbershop.vue', import.meta.url), 'utf8'),
    readFile(new URL('../pages/bookings.vue', import.meta.url), 'utf8'),
    readFile(new URL('../pages/reviews/index.vue', import.meta.url), 'utf8'),
    readFile(new URL('../components/dashboard/MetricHelp.vue', import.meta.url), 'utf8'),
    readFile(new URL('../components/dashboard/BookingFunnelSection.vue', import.meta.url), 'utf8'),
    readFile(new URL('../components/dashboard/TelegramBookingsSection.vue', import.meta.url), 'utf8'),
  ])

  assert.match(apiSource, /api<unknown>\('\/backoffice\/statistics\/admin\/dashboard'/)
  assert.match(apiSource, /parseAdminDashboardResponse\(response\)/)
  assert.match(apiSource, /compare_to_previous: filters\.compare_to_previous/)
  assert.match(apiSource, /master_id: filters\.master_id \?\? undefined/)
  assert.match(pageSource, /const dashboardAsyncDataKey = computed/)
  assert.match(pageSource, /const reviewMetricsAsyncDataKey = computed/)
  assert.match(pageSource, /const bookingRecoveryAsyncDataKey = computed/)
  assert.match(pageSource, /useAsyncData\(\s*dashboardAsyncDataKey,/)
  assert.match(pageSource, /useAsyncData\(\s*reviewMetricsAsyncDataKey,/)
  assert.match(pageSource, /useAsyncData\(\s*bookingRecoveryAsyncDataKey,/)
  assert.doesNotMatch(pageSource, /adminGetMonthlyStatistics|adminGetBarbersComparison|adminGetBookings/)
  assert.doesNotMatch(pageSource, /dashboard\?\.kpis|dashboard\?\.capacity\./)
  assert.match(pageSource, /dashboard\?\.executive\.gross_revenue\.current/)
  assert.match(pageSource, /dashboard\?\.executive\.new_database_customers\.current/)
  assert.match(pageSource, /label="Клієнти з завершеним візитом"/)
  assert.doesNotMatch(pageSource, /label="Унікальні клієнти"/)
  assert.match(pageSource, /dashboard\?\.capacity_and_leakage\.available_minutes/)
  assert.match(pageSource, /dashboard\?\.booking_funnel/)
  assert.match(pageSource, /dashboard\?\.telegram_bookings/)
  assert.match(telegramBookingsSource, /Записи через Telegram/)
  assert.match(telegramBookingsSource, /summary\?\.created_bookings\.current/)
  assert.match(telegramBookingsSource, /summary\?\.status_counts\.confirmed/)
  assert.match(telegramBookingsSource, /Історія до запуску обліку джерела відновлена лише частково/)
  assert.match(bookingFunnelSource, /DashboardBookingNoSlots/)
  assert.match(bookingFunnelSource, /Що сталося після порожнього пошуку часу/)
  assert.match(bookingFunnelSource, /Пізніше записалися/)
  assert.match(bookingFunnelSource, /Без спостереженого продовження/)
  assert.match(bookingFunnelSource, /Дані про подальші дії після порожнього пошуку недоступні/)
  assert.match(bookingFunnelSource, /:masters="funnel\?\.no_slot_masters"/)
  assert.match(bookingFunnelSource, /:unknown-date-count="funnel\?\.no_slot_unknown_date_count"/)
  assert.match(bookingFunnelSource, /v-if="isRenderable"[\s\S]+aria-label="Кроки воронки/)
  assert.match(bookingFunnelSource, /Операційні сигнали за період залишаються доступними нижче/)
  assert.match(bookingFunnelSource, /funnel\.unattributed_booking_successes/)
  assert.doesNotMatch(bookingFunnelSource, /\{\{ funnel\.status_reason \}\}/)
  assert.doesNotMatch(
    bookingFunnelSource,
    /v-else-if="!funnel \|\| funnel\.status === 'unavailable'"/,
  )
  assert.match(pageSource, /retention\.repeat_30_day/)
  assert.match(bookingsSource, /route\.query\.status/)
  assert.match(reviewsSource, /route\.query\.moderation_status/)
  assert.match(reviewsSource, /route\.query\.request_state/)
  assert.doesNotMatch(pageSource, /label="Прибуток"/)
  assert.match(pageSource, /Europe\/Kyiv/)
  assert.match(pageSource, /Чому спрацювало/)
  assert.match(pageSource, /dashboardSignalTriggerExplanation/)
  assert.match(pageSource, /COUNT DISTINCT ReviewFormOpenEvent\.review_request_id/)
  assert.match(metricHelpSource, /QuestionMarkCircleIcon/)
  assert.match(metricHelpSource, /aria-expanded/)
  assert.match(metricHelpSource, /role="tooltip"/)
  assert.match(metricHelpSource, /event\.key === 'Escape'/)
})

test('no-slot master summaries preserve complete deduplicated totals independently of capped contexts', () => {
  const fixture = backendDashboardFixture()
  assert.equal(contract.parseAdminDashboardResponse(fixture).booking_funnel.no_slot_masters, undefined)
  fixture.booking_funnel.no_slot_masters = []
  assert.deepEqual(contract.parseAdminDashboardResponse(fixture).booking_funnel.no_slot_masters, [])
  const summary = {master_id: 7, master_name: 'Андрій Віканов', unique_sessions: 3, observations: 58, contexts: 52, checked_dates: 28, date_from: '2026-09-01', date_to: '2026-09-28', last_observed_at: '2026-09-28T12:00:00Z', unattributed_observations: 0}
  fixture.booking_funnel.no_slot_masters = [summary, {...summary, master_id: 8}]
  fixture.booking_funnel.no_slot_snapshot_id = 58
  fixture.booking_funnel.no_slot_contexts = []
  fixture.booking_funnel.no_slot_contexts_truncated = true
  const parsed = contract.parseAdminDashboardResponse(fixture).booking_funnel
  assert.deepEqual(parsed.no_slot_masters.map(master => master.unique_sessions), [3, 3])
  assert.equal(parsed.no_slot_masters[0].observations, 58)
  assert.equal(parsed.no_slot_snapshot_id, 58)
  fixture.booking_funnel.no_slot_masters.push(summary)
  assert.throws(() => contract.parseAdminDashboardResponse(fixture))
})

test('additive time observations keep old backend compatibility and distinguish absolute versus percentage loss', () => {
  const old = backendDashboardFixture()
  assert.equal(contract.parseAdminDashboardResponse(old).booking_funnel.selection_diagnostics, undefined)
  const fixture = backendDashboardFixture(), funnel = fixture.booking_funnel
  funnel.observation_diagnostics = { scope: 'event_period', event_counts: { time_step_viewed: 10, availability_requested: 12, availability_result: 8, availability_failed: 2, availability_cancelled: 2 }, initial_empty_results: 3, terminals_without_request: 1, interpretation: 'Client observations only' }
  funnel.selection_diagnostics = { scope: 'booking_start_cohort', largest_absolute_loss: { ...funnel.drop_offs[2] }, largest_percentage_loss: { ...funnel.drop_offs[4] }, small_sample_transitions: ['contact_entered_to_booking_success'], observation_incomplete: true, interpretation: 'No causal claim' }
  const parsed = contract.parseAdminDashboardResponse(fixture)
  assert.deepEqual(bookingFunnel.bookingLossDisplay(parsed.booking_funnel, 'largest_absolute_loss'), { label: 'Обрали майстра → Обрали час', count: 30, denominator: 60, percentage: '50%', smallSample: false })
  assert.deepEqual(bookingFunnel.bookingLossDisplay(parsed.booking_funnel, 'largest_percentage_loss'), { label: 'Ввели контакти → Завершили запис', count: 15, denominator: 15, percentage: '100%', smallSample: true })
  funnel.observation_diagnostics.failure_counts = { timeout: 1, network: 0, http_4xx: 0, http_5xx: 1, invalid_response: 0 }
  assert.equal(contract.parseAdminDashboardResponse(fixture).booking_funnel.observation_diagnostics.failure_counts.timeout, 1)
  funnel.observation_diagnostics.failure_counts.timeout = 2
  assert.throws(() => contract.parseAdminDashboardResponse(fixture))
  funnel.observation_diagnostics.failure_counts.timeout = 1
  funnel.observation_diagnostics.event_counts.availability_failed = -1
  assert.throws(() => contract.parseAdminDashboardResponse(fixture))
  funnel.observation_diagnostics.event_counts.availability_failed = 2
  funnel.selection_diagnostics.largest_absolute_loss.count = 900
  assert.throws(() => contract.parseAdminDashboardResponse(fixture))
})

test('dashboard charts accept absent series and distinguish unbooked hours from missing availability', () => {
  const fixture = backendDashboardFixture()
  const parse = () => contract.parseAdminDashboardResponse(fixture)
  assert.equal(parse().daily_revenue, undefined)
  fixture.hourly_load = [{ weekday: 1, hour: 9, available_minutes: 30, booked_minutes: 0 }]
  assert.equal(parse().hourly_load[0].booked_minutes, 0)
  fixture.hourly_load.push(fixture.hourly_load[0])
  assert.throws(parse, /hourly_load/)
  fixture.hourly_load.pop()
  fixture.hourly_load[0].booked_minutes = 31
  assert.throws(parse, /hourly_load/)
  fixture.hourly_load = []
  fixture.period.current = { days: 1, date_from: '2026-07-01', date_to: '2026-07-01' }
  fixture.period.previous = { days: 1, date_from: '2026-06-30', date_to: '2026-06-30' }
  fixture.daily_revenue = [{ day: '2026-07-01', gross_revenue: '900.00', previous_day: '2026-06-30', previous_gross_revenue: 0 }]
  assert.equal(parse().daily_revenue[0].previous_gross_revenue, 0)
  fixture.daily_revenue[0].previous_day = '2026-06-29'
  assert.throws(parse, /previous_day/)
  fixture.period.previous = null
  fixture.daily_revenue[0].previous_day = null
  fixture.daily_revenue[0].previous_gross_revenue = null
  assert.equal(parse().daily_revenue[0].previous_gross_revenue, null)
  fixture.daily_revenue = []
  assert.throws(parse, /daily_revenue/)
})
