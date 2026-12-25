import { expect, test, type Page, type Request, type Route } from '@playwright/test'

const adminUser = {
  id: 1,
  email: 'smoke@soulcuts.test',
  full_name: 'Smoke Admin',
  role: 'admin',
  master_id: null,
  is_active: true,
  is_superuser: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const master = {
  id: 7,
  admin_user_id: 77,
  first_name_uk: 'Тест',
  last_name_uk: 'Майстер',
  full_name: 'Тест Майстер',
  position_uk: 'Барбер',
  is_active: true,
}

const service = {
  id: 11,
  name: 'Тестова стрижка',
  name_uk: 'Тестова стрижка',
  duration_minutes: 60,
  price: 500,
  is_active: true,
}

const pageFixture = (url: URL, items: unknown[] = [], total = 41) => ({
  items,
  total,
  page: Number(url.searchParams.get('page') || 1),
  page_size: Number(url.searchParams.get('page_size') || 20),
})

const reviewMetricsFixture = {
  date_from: null,
  date_to: null,
  timezone: 'Europe/Kyiv',
  cohort_definition: 'Completed visits in the selected period.',
  eligible_completed_visits: 0,
  requests_scheduled: 0,
  requests_sent: 0,
  requests_delivered: 0,
  review_form_opens: 0,
  review_form_opens_status: 'available',
  review_form_open_tracking_started_at: '2026-01-01T00:00:00Z',
  submitted_reviews: 0,
  approved_reviews: 0,
  review_conversion_rate: null,
  sent_to_open_rate: null,
  opened_to_submitted_rate: null,
  sent_and_submitted_count: 0,
  sent_and_opened_count: 0,
  opened_and_submitted_count: 0,
  submitted_without_sent_count: 0,
  average_moderation_time_minutes: null,
  average_rating_by_master: [],
}

const emptyMonthlyStatistics = {
  year: 2026,
  month: 9,
  barber: null,
  total_income: 0,
  completed_appointments: 0,
  unique_clients: 0,
  total_services_performed: 0,
  most_popular_services: [],
  revenue_by_service: [],
  average_check_per_appointment: 0,
  average_revenue_per_client: 0,
  clients: { new_clients: 0, returning_clients: 0 },
  cancelled_appointments: 0,
  no_show_appointments: 0,
  workload_by_day: [],
  workload_by_week: [],
  best_revenue_day: null,
  service_category_breakdown: [],
  tips: 0,
  bonuses: 0,
}

const dashboardFixture = {
  period: {
    current: { date_from: '2026-09-01', date_to: '2026-09-04', days: 4 },
    previous: null,
    timezone: 'Europe/Kyiv',
    applied_master_id: null,
    comparison_requested: false,
    max_range_days: 366,
    definitions: {
      gross_revenue: 'Completed booking totals.',
      available_minutes: 'Availability less time blocks.',
      booked_minutes: 'Bookings inside availability.',
      cancellation_rate: 'Cancelled divided by scheduled.',
      retention_cohort: 'Clients with an observable repeat window.',
      service_allocation: 'Allocated service snapshots.',
      no_show: 'Unavailable.',
      prime_time: 'Kyiv local prime time.',
    },
    signal_thresholds: {
      pending_bookings_min_count: 1,
      cancellation_min_count: 3,
      cancellation_min_rate_percent: 15,
      cancellation_min_increase_percentage_points: 5,
      unfilled_capacity_min_minutes: 120,
      unfilled_capacity_min_percent: 30,
      review_moderation_backlog_min_count: 1,
      failed_review_delivery_min_count: 1,
    },
  },
  executive: Object.fromEntries([
    'gross_revenue',
    'completed_visits',
    'unique_clients',
    'new_database_customers',
    'average_check',
    'booking_subtotal',
    'promotion_discount_amount',
  ].map(key => [key, { current: 0, previous: null, percent_change: null }])),
  capacity_and_leakage: {
    available_minutes: 0,
    booked_minutes: 0,
    utilisation_rate: 0,
    cancelled_visits: 0,
    cancellation_rate: { current: 0, previous: null, change_percentage_points: null },
    pending_unconfirmed_upcoming_bookings: 0,
    empty_upcoming_capacity_minutes: 0,
    empty_upcoming_capacity_rate: 0,
    prime_time_empty_windows: [],
    no_show_visits: null,
    no_show_status: 'unavailable',
  },
  retention: {
    new_clients: 0,
    returning_clients: 0,
    repeat_30_day: { window_days: 30, repeated_clients: 0, eligible_clients: 0, repeat_rate: null },
    repeat_45_day: { window_days: 45, repeated_clients: 0, eligible_clients: 0, repeat_rate: null },
    repeat_60_day: { window_days: 60, repeated_clients: 0, eligible_clients: 0, repeat_rate: null },
  },
  masters: [],
  services: [],
  booking_funnel: {
    calculation_version: 2,
    timezone: 'Europe/Kyiv',
    cohort_definition: 'Attempts started in the selected period.',
    master_attribution_definition: 'Early steps use the selected master.',
    status: 'empty',
    status_reason: 'No booking funnel events.',
    tracking_gap_count: 0,
    steps: [],
    step_to_step_conversion: [],
    overall_conversion: null,
    drop_offs: [],
    operational_alerts: [],
    alert_thresholds: {
      no_slot_min_count: 3,
      no_slot_rate_percent: 20,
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
    weekly_insight_uk: 'За вибраний період подій ще немає.',
    recommended_action: null,
    latest_weekly_digest: null,
  },
  telegram_bookings: {
    calculation_version: 1,
    timezone: 'Europe/Kyiv',
    period_basis: 'booking_created_at',
    created_bookings: { current: 0, previous: null, percent_change: null },
    unique_clients: { current: 0, previous: null, percent_change: null },
    status_counts: { pending: 0, confirmed: 0, completed: 0, cancelled: 0 },
    historical_data_status: 'partial_before_source_tracking',
  },
  actionable_signals: [],
}

const responseFor = (url: URL, method: string): unknown => {
  const path = url.pathname.replace(/.*\/api\/v1/, '')
  if (path === '/backoffice/auth/me') return adminUser
  if ([
    '/backoffice/blog-editorial/posts', '/backoffice/shop-editorial/pages', '/backoffice/seo/redirects',
    '/backoffice/orders', '/backoffice/segments', '/backoffice/inventory/stock', '/backoffice/pos/sales',
    '/backoffice/inventory/products/42/movements',
  ].includes(path)) return pageFixture(url, [], 0)
  if (path === '/backoffice/products/42') return { id: 42, name: 'Тестовий товар', images: [] }
  if (path === '/backoffice/messaging/campaign-offer-analytics') {
    return { total_discount_amount: 0, observed_completed_revenue: 0 }
  }

  if (path === '/backoffice/reviews/metrics') return reviewMetricsFixture
  if (path === '/backoffice/reviews/masters/statistics') return []
  if (path === '/backoffice/reviews/request-settings') {
    return {
      enabled: true,
      delay_minutes: 30,
      schedule_mode: 'next_day',
      send_time: '10:00',
      primary_channel: 'sms',
      sms_fallback_enabled: false,
      quiet_hours_enabled: true,
      quiet_hours_from: '21:00',
      quiet_hours_to: '09:00',
      frequency_cap_count: 1,
      frequency_cap_days: 30,
      submitted_frequency_cap_days: 90,
      exclusions: [],
      template_preview: '',
    }
  }
  if (path === '/backoffice/reviews') return pageFixture(url)

  if (path === '/backoffice/statistics/admin/dashboard') return dashboardFixture
  if (path === '/backoffice/booking-recovery/summary') {
    return {
      timezone: 'Europe/Kyiv',
      date_from: '2026-09-01',
      date_to: '2026-09-04',
      no_slot_sessions: 0,
      alternatives_requested: 0,
      alternatives_returned: 0,
      alternative_slots_returned: 0,
      alternative_slots_selected: 0,
      bookings_after_alternative: 0,
      alternative_recovery_rate_percent: null,
      waitlist_requests: 0,
      offers_sent: 0,
      offers_delivered: 0,
      offers_claimed: 0,
      offers_expired: 0,
      cancelled_slots_refilled: 0,
      average_cancellation_to_refill_seconds: null,
    }
  }
  if (path === '/backoffice/statistics/admin/monthly') {
    return {
      year: Number(url.searchParams.get('year') || 2026),
      month: Number(url.searchParams.get('month') || 9),
      barber_id: null,
      total_barbershop_monthly_revenue: 0,
      total_clients: 0,
      total_completed_appointments: 0,
      total_cancelled_appointments: 0,
      aggregate: emptyMonthlyStatistics,
      top_barbers: [],
      most_popular_services: [],
    }
  }
  if (path === '/backoffice/statistics/admin/barbers-comparison') {
    return {
      year: Number(url.searchParams.get('year') || 2026),
      month: Number(url.searchParams.get('month') || 9),
      barbers: [],
      top_performing_barbers: [],
    }
  }

  if (path === '/backoffice/blog/statistics') {
    return {
      period_start: '2026-08-05T00:00:00Z',
      period_end: '2026-09-04T23:59:59Z',
      total_subscribers: 0,
      active_subscribers: 0,
      unsubscribed_subscribers: 0,
      subscribe_events: 0,
      unsubscribe_events: 0,
      net_growth: 0,
      unsubscribe_rate: 0,
      events: [],
      by_date: [],
      by_source: [],
      by_language: [],
      unsubscribe_reasons: [],
    }
  }
  if (path === '/backoffice/blog/subscriptions' || path === '/backoffice/blog/events') return pageFixture(url, [], 0)

  if (path === '/backoffice/messaging/dashboard') {
    return {
      active_campaigns: 0,
      scheduled_campaigns: 0,
      messages_sent: 0,
      failed_messages: 0,
      delivery_rate: 0,
      review_requests_sent: 0,
    }
  }
  if (path === '/backoffice/messaging/audience/estimate') return { total: 0, eligible: 0, missing_chat_id: 0 }
  if (path === '/backoffice/messaging/audience/preview') return []
  if (path === '/backoffice/messaging/campaigns' || path === '/backoffice/messaging/sms-campaigns') return pageFixture(url)
  if (path === '/backoffice/messaging/templates') return pageFixture(url)

  if (path === '/backoffice/categories/tree') return []
  if (path === '/backoffice/categories') {
    return pageFixture(url, [{ id: 3, name: 'Тестова категорія', slug: 'smoke', is_active: true }])
  }
  if (path === '/backoffice/brands') return pageFixture(url, [{ id: 5, name: 'Тестовий бренд', is_active: true }], 1)
  if (path === '/backoffice/products') return pageFixture(url)
  if (path === '/backoffice/customers') return pageFixture(url)
  if (path === '/backoffice/masters') return pageFixture(url, [master])
  if (path === '/backoffice/admin/services') return pageFixture(url)
  if (path === '/backoffice/booking-services') return pageFixture(url, [service])
  if (path === '/backoffice/promotions') return pageFixture(url)

  if (path === '/public/masters') return [master]
  if (path === '/public/services') return [service]
  if (
    path === '/backoffice/calendar/bookings'
    || path === '/backoffice/calendar/time-blocks'
    || path === '/backoffice/calendar-holds'
    || path === '/backoffice/availability'
    || path === '/backoffice/masters/me/calendar'
    || path === '/backoffice/masters/me/calendar-capacity'
    || path === '/backoffice/masters/me/calendar-holds'
    || path === '/backoffice/masters/me/availability'
  ) return []
  if (path === '/backoffice/masters/me/bookings' || path === '/backoffice/masters/me/time-blocks') return []
  if (path === '/backoffice/messaging/masters/me/telegram-connect-link') {
    return { master_id: 7, bot_username: 'smoke_bot', connect_link: '', expires_in_days: 1, telegram_connected: false }
  }

  if (method === 'GET') return []
  return {}
}

const installBackend = async (page: Page, requests: Request[] = []) => {
  await page.addInitScript(user => {
    window.localStorage.setItem('backoffice-auth', JSON.stringify({
      accessToken: 'smoke-access-token',
      refreshToken: 'smoke-refresh-token',
      user,
    }))
  }, adminUser)

  await page.route('**/api/v1/**', async (route: Route) => {
    const request = route.request()
    requests.push(request)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: responseFor(new URL(request.url()), request.method()),
    })
  })
}

const apiRequests = (requests: Request[], path: string) => requests.filter(request => new URL(request.url()).pathname.endsWith(path))

test('mobile menu contains scrolling and restores the page on close and desktop resize', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await installBackend(page)
  await page.goto('/customers')
  await expect(page.getByRole('button', { name: 'Відкрити меню', exact: true })).toBeVisible()
  await page.locator('main').evaluate(element => { element.style.minHeight = '3000px' })
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300)
  // Open from an already-scrolled page, without auto-scrolling the trigger into view.
  await page.getByRole('button', { name: 'Відкрити меню', exact: true }).evaluate((element: HTMLButtonElement) => element.click())
  const menu = page.getByRole('dialog', { name: 'Навігація' })
  await expect(menu).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('fixed')
  const mainTop = await page.locator('main').evaluate(element => element.getBoundingClientRect().top)
  await expect.poll(() => menu.evaluate(element => Math.round(element.getBoundingClientRect().bottom))).toBe(700)
  await menu.getByRole('button', { name: 'Вийти', exact: true }).scrollIntoViewIfNeeded()
  await expect(menu.getByRole('button', { name: 'Вийти', exact: true })).toBeVisible()
  await menu.hover()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => page.locator('main').evaluate(element => element.getBoundingClientRect().top)).toBe(mainTop)
  await expect(page.getByRole('button', { name: 'Закрити меню', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Закрити меню', exact: true }).click()
  await expect(menu).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300)
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('')

  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: 'Відкрити меню', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(menu).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('')
  await page.setViewportSize({ width: 390, height: 700 })
  await page.getByRole('button', { name: 'Відкрити меню', exact: true }).click()
  await menu.getByRole('link', { name: 'Бренди', exact: true }).click()
  await expect(page).toHaveURL(/\/brands$/)
  await expect(menu).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('')
  await page.getByRole('button', { name: 'Відкрити меню', exact: true }).click()
  await menu.getByRole('link', { name: 'Бренди', exact: true }).click()
  await expect(menu).toHaveCount(0)
  await expect(page).toHaveURL(/\/brands$/)
})

test('brands: effective visibility includes all product pages and toggle failures preserve state', async ({ page }) => {
  await installBackend(page)
  const brands = ['Видимий', 'Закрита категорія', 'Закритий предок', 'Неактивні товари', 'Порожній', 'Вручну', 'Змішані категорії']
    .map((name, index) => ({ id: index + 1, name, slug: `brand-${index + 1}`, description: null, is_active: index !== 5 }))
  const product = (brand_id: number, is_active: boolean, hidden_reason: string | null) => ({
    brand_id, is_active, hidden_reason, is_effectively_visible: is_active && hidden_reason === null,
  })
  const productPages = [
    [product(1, false, 'product'), product(2, true, 'category'), product(3, true, 'parent_category'), product(4, false, 'product')],
    [product(1, true, null), product(6, true, null), product(7, true, 'category'), product(7, true, 'parent_category')],
  ]
  const loadedPages: number[] = []
  await page.route('**/backoffice/products?*', route => {
    const currentPage = Number(new URL(route.request().url()).searchParams.get('page'))
    loadedPages.push(currentPage)
    return route.fulfill({ json: { items: productPages[currentPage - 1], total: 8, page: currentPage, page_size: 4 } })
  })
  await page.route('**/backoffice/brands?*', route => route.fulfill({
    json: { items: brands, total: brands.length, page: 1, page_size: 200 },
  }))
  let failUpdate = false
  await page.route('**/backoffice/brands/2', async route => {
    expect(route.request().method()).toBe('PUT')
    if (failUpdate) return route.fulfill({ status: 500, json: { detail: 'Test update failure' } })
    brands[1]!.is_active = route.request().postDataJSON().is_active
    await route.fulfill({ json: brands[1] })
  })

  await page.goto('/brands')
  const card = (name: string) => page.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) })
  await expect(card('Видимий')).toContainText('Показаний у магазині')
  expect(loadedPages).toEqual([1, 2])
  await expect(card('Закрита категорія')).toContainText('Активні товари приховані через закриті категорії.')
  await expect(card('Закритий предок')).toContainText('Активні товари приховані через закриті батьківські категорії.')
  await expect(card('Неактивні товари')).toContainText('Усі товари бренду неактивні.')
  await expect(card('Порожній')).toContainText('У бренду ще немає товарів.')
  await expect(card('Вручну')).toContainText('Приховано вручну.')
  await expect(card('Змішані категорії')).toContainText('закриті категорії та закриті батьківські категорії')

  const categoryCard = card('Закрита категорія')
  await categoryCard.getByText('Показувати бренд', { exact: true }).click()
  await expect(categoryCard.getByRole('switch')).not.toBeChecked()
  await expect(categoryCard).toContainText('Приховано вручну.')
  await expect(categoryCard.getByRole('switch')).toBeEnabled()
  await categoryCard.getByText('Показувати бренд', { exact: true }).click()
  await expect(categoryCard.getByRole('switch')).toBeChecked()
  await expect(categoryCard).toContainText('Прихований у магазині')
  await expect(categoryCard).toContainText('Активні товари приховані через закриті категорії.')

  failUpdate = true
  await expect(categoryCard.getByRole('switch')).toBeEnabled()
  await categoryCard.getByText('Показувати бренд', { exact: true }).click()
  await expect(page.getByText('Test update failure', { exact: true })).toBeVisible()
  await expect(categoryCard.getByRole('switch')).toBeChecked()
  await expect(categoryCard.getByRole('switch')).toBeEnabled()
})

const assertSingleRequest = async (
  requests: Request[],
  path: string,
  before: number,
) => {
  await expect.poll(() => apiRequests(requests, path).length).toBe(before + 1)
  await new Promise(resolve => setTimeout(resolve, 100))
  expect(apiRequests(requests, path)).toHaveLength(before + 1)
  return new URL(apiRequests(requests, path).at(-1)!.url())
}

const selectOption = async (page: Page, panel: ReturnType<Page['locator']>, label: string, option: string) => {
  const trigger = panel.getByRole('button', { name: label, exact: true })
  await trigger.evaluate(element => element.scrollIntoView({ block: 'center' }))
  await trigger.click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

const migratedRoutes = [
  '/orders',
  '/blog/posts',
  '/shop-editorial',
  '/redirects',
  '/customers/segments',
  '/local-locations',
  '/catalog-attributes',
  '/messaging/offer-analytics',
  '/inventory',
  '/inventory/movements?product_id=42',
  '/admin/product-sales',
  '/shop-promotions',
  '/products',
  '/brands',
  '/categories',
  '/customers',
  '/masters',
  '/services',
  '/promotions',
  '/messaging/templates',
  '/messaging',
  '/reviews',
  '/my-bookings',
  '/my-time-blocks',
  '/bookings',
  '/time-blocks',
  '/admin/dashboards/barbershop',
  '/blog/statistics',
  '/admin/statistics',
] as const

test('master media uploads use the themed file picker', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await installBackend(page)
  await page.goto('/masters')
  await page.getByRole('button', { name: 'Створити майстра' }).click()

  const uploaders = page.locator('.base-file-input')
  await expect(uploaders).toHaveCount(3)
  await uploaders.first().scrollIntoViewIfNeeded()
  await expect(uploaders.first()).toContainText('Завантажити файл')
  await expect(uploaders.first()).toContainText('Натисніть або перетягніть сюди')
  await expect(uploaders.first().locator('input[type="file"]')).toHaveClass(/sr-only/)
  await uploaders.first().screenshot({ path: '/tmp/backoffice-base-file-input.png' })
})

test.describe('migrated filter panels', () => {
  test.beforeEach(async ({ page }) => {
    await installBackend(page)
  })

  test('every migrated route renders a filter panel without browser errors', async ({ page }) => {
    test.setTimeout(90_000)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(`page: ${error.message}`))
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`)
    })

    for (const route of migratedRoutes) {
      await test.step(route, async () => {
        errors.length = 0
        await page.goto(route)
        await expect(page).toHaveURL(url => url.pathname === route.split('?')[0])
        await expect(page.getByTestId('base-filter-panel').first()).toBeVisible()
        await page.waitForTimeout(75)
        expect(errors, `Browser errors on ${route}`).toEqual([])
      })
    }
  })

  test('full width filter forms and triggers fill their layout slot', async ({ page }) => {
    test.setTimeout(150_000)
    for (const route of migratedRoutes) {
      await test.step(route, async () => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto(route)
        const panel = page.getByTestId('base-filter-panel').first()
        await expect(panel).toBeVisible()
        const fillsHost = (element: HTMLElement | SVGElement) =>
          Math.abs(element.getBoundingClientRect().width - element.closest('.base-filter-panel__host')!.getBoundingClientRect().width) < 2
        expect(await panel.evaluate(fillsHost)).toBe(true)
        for (const width of [700, 390]) {
          await page.setViewportSize({ width, height: 844 })
          const trigger = page.getByTestId('base-filter-trigger').first()
          await expect(trigger).toBeVisible()
          expect(await trigger.evaluate(fillsHost)).toBe(true)
          if (width === 390) {
            await trigger.click()
            const dialog = page.getByRole('dialog')
            await expect(dialog.getByTestId('base-filter-panel')).toBeVisible()
            await expect(dialog.getByRole('button', { name: route === '/reviews' ? 'Застосувати до метрик' : 'Застосувати', exact: true })).toBeVisible()
            await dialog.getByRole('button', { name: 'Закрити фільтри' }).click()
            await expect(dialog).toBeHidden()
          }
        }
      })
    }
  })

  test('desktop actions stay together and move below all fields when space runs out', async ({ page }) => {
    await installBackend(page)
    await page.setViewportSize({ width: 2100, height: 900 })
    await page.goto('/customers')
    const panel = page.getByTestId('base-filter-panel')
    const fields = panel.locator('.base-filter-panel__fields')
    const actions = panel.locator('.base-filter-panel__actions')
    await expect(actions).toBeVisible()

    for (const width of [2100, 1024, 2100]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(async () => {
        const group = (await fields.boundingBox())!
        const buttons = (await actions.boundingBox())!
        return width === 1024
          ? buttons.y >= group.y + group.height
          : buttons.x >= group.x + group.width && buttons.y < group.y + group.height
      }).toBe(true)
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
  })

  test('representative panels remain usable at a mobile viewport', async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 390, height: 844 })
    for (const route of ['/products', '/bookings', '/messaging', '/reviews', '/admin/statistics']) {
      await test.step(route, async () => {
        await page.goto(route)
        const trigger = page.getByTestId('base-filter-trigger').first()
        await expect(trigger).toBeVisible()
        await trigger.click()
        const panelId = await trigger.getAttribute('aria-controls')
        expect(panelId).toBeTruthy()
        const panel = page.getByRole('dialog')
        await expect(panel).toBeVisible()
        await expect(panel).toHaveAttribute('id', panelId!)
        if (route === '/products') {
          await expect.poll(async () => (await panel.boundingBox())?.height).toBeCloseTo(844 * 0.95, 0)
        }
        await expect(panel.getByRole('button').first()).toBeVisible()
        await panel.getByRole('button', { name: 'Закрити фільтри' }).click()
        await expect(panel).toBeHidden()
      })
    }
  })
})

test('brands: search filters by name and exposes active mobile state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installBackend(page)
  await page.goto('/brands')
  const panel = page.getByTestId('base-filter-panel')
  const search = panel.getByLabel('Пошук брендів за назвою')

  await expect(page.getByRole('heading', { name: 'Тестовий бренд' })).toBeVisible()
  const trigger = page.getByTestId('base-filter-trigger')
  await trigger.click()
  await search.fill('відсутній')
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect(page.getByText('Брендів не знайдено')).toBeVisible()
  await expect(page.getByTestId('base-filter-trigger')).toHaveAttribute('data-active', 'true')

  await trigger.click()
  await panel.getByRole('button', { name: 'Очистити', exact: true }).click()
  await expect(page.getByText('Брендів не знайдено')).toBeVisible()
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Тестовий бренд' })).toBeVisible()
})

test('mobile filters: portalled select stays usable and Apply exposes active state', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/products')

  const trigger = page.getByTestId('base-filter-trigger')
  await trigger.click()
  const panelId = await trigger.getAttribute('aria-controls')
  expect(panelId).toBeTruthy()
  const panel = page.locator(`#${panelId}`)
  await expect.poll(async () => {
    const box = await panel.boundingBox()
    return box ? Math.round(box.y + box.height) : Number.POSITIVE_INFINITY
  }).toBeLessThanOrEqual(845)
  const panelBox = await panel.boundingBox()
  const clearButton = panel.getByRole('button', { name: 'Очистити', exact: true })
  const clearButtonBox = await clearButton.boundingBox()
  expect((panelBox?.y || 0) + (panelBox?.height || 0) - ((clearButtonBox?.y || 0) + (clearButtonBox?.height || 0))).toBeLessThan(48)

  await panel.getByRole('button', { name: 'Категорія', exact: true }).click()
  const listbox = page.getByRole('listbox')
  await expect(listbox).toBeVisible()
  const listboxBox = await listbox.boundingBox()
  expect((listboxBox?.y || 0) + (listboxBox?.height || 0)).toBeLessThanOrEqual(844)
  await listbox.getByRole('option', { name: 'Тестова категорія', exact: true }).click()
  const filteredRequest = page.waitForRequest(request => {
    const url = new URL(request.url())
    return url.pathname.endsWith('/backoffice/products') && url.searchParams.get('category_id') === '3'
  })
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await filteredRequest

  await expect(panel).toBeHidden()
  await expect(trigger).toHaveAttribute('data-active', 'true')
  await expect(trigger).toContainText('Активні: 1')
  await expect(trigger).toHaveCSS('color', 'rgb(172, 215, 183)')
})

for (const width of [390, 1024]) {
  test(`sticky actions remain accessible while scrolling at ${width}px`, async ({ page }) => {
    await installBackend(page, [])
    await page.route('**/backoffice/products?*', route => route.fulfill({
      json: pageFixture(new URL(route.request().url()), [{
        id: 1, name: 'Тестовий товар', price: 500, stock_quantity: 10, is_active: true,
      }]),
    }))
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/products')
    const table = page.getByRole('table')
    const scroll = page.getByRole('region', { name: 'Каталог товарів' })
    const action = table.getByRole('button', { name: 'Переглянути товар', exact: true })
    await expect(action).toBeVisible()
    await expect(action).toHaveAttribute('aria-haspopup', 'dialog')
    for (const fraction of [0, 0.5, 1]) {
      await scroll.evaluate((element, fraction) => {
        element.scrollLeft = (element.scrollWidth - element.clientWidth) * fraction
      }, fraction)
      const bounds = await scroll.boundingBox()
      expect(bounds).not.toBeNull()
      for (const cell of [table.locator('thead th').last(), table.locator('tbody tr').first().locator('td').last()]) {
        const box = await cell.boundingBox()
        expect(box).not.toBeNull()
        expect(Math.abs(box!.x + box!.width - (bounds!.x + bounds!.width))).toBeLessThan(3)
        await expect(cell).toHaveCSS('background-color', 'rgb(17, 17, 17)')
      }
      await action.click({ trial: true })
    }
    await page.screenshot({ path: `/tmp/backoffice-sticky-actions-${width}.png` })
    await action.click()
    const preview = page.getByRole('dialog', { name: 'Тестовий товар', exact: true })
    await expect(preview).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(preview).toBeHidden()
    await expect(action).toBeFocused()
  })
}

test('products: Apply, Enter, pagination reset and Clear keep the request contract', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.goto('/products')
  const panel = page.getByTestId('base-filter-panel')
  const search = panel.getByLabel('Пошук товарів за назвою')
  await expect(panel.getByRole('button', { name: 'Застосувати', exact: true })).toBeEnabled()
  await expect.poll(() => apiRequests(requests, '/backoffice/products').length).toBeGreaterThanOrEqual(1)

  let before = apiRequests(requests, '/backoffice/products').length
  await page.getByRole('button', { name: 'Наступна', exact: true }).click()
  let requestUrl = await assertSingleRequest(requests, '/backoffice/products', before)
  expect(requestUrl.searchParams.get('page')).toBe('2')

  await search.fill('pomade')
  before = apiRequests(requests, '/backoffice/products').length
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  requestUrl = await assertSingleRequest(requests, '/backoffice/products', before)
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.get('search')).toBe('pomade')

  await search.fill('clay')
  before = apiRequests(requests, '/backoffice/products').length
  await search.press('Enter')
  requestUrl = await assertSingleRequest(requests, '/backoffice/products', before)
  expect(requestUrl.searchParams.get('search')).toBe('clay')

  before = apiRequests(requests, '/backoffice/products').length
  await panel.getByRole('button', { name: 'Очистити', exact: true }).click()
  await expect(search).toHaveValue('')
  expect(apiRequests(requests, '/backoffice/products')).toHaveLength(before)
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  requestUrl = await assertSingleRequest(requests, '/backoffice/products', before)
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.has('search')).toBe(false)
  await expect(search).toHaveValue('')
})

test('bookings: master filter and Clear update calendar parameters', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.goto('/bookings')
  const panel = page.getByTestId('base-filter-panel')
  await expect(panel.getByRole('button', { name: 'Застосувати', exact: true })).toBeEnabled()

  const masterTrigger = panel.locator('.base-select__trigger').filter({ hasText: 'Усі майстри' })
  const selectedRequest = page.waitForRequest(request => {
    const url = new URL(request.url())
    return url.pathname.endsWith('/backoffice/calendar/bookings') && url.searchParams.get('master_id') === '7'
  })
  await masterTrigger.click()
  await page.getByRole('option').filter({ hasText: 'Тест Майстер' }).click()
  const selectedUrl = new URL((await selectedRequest).url())
  expect(selectedUrl.searchParams.get('date_from')).toBeTruthy()
  expect(selectedUrl.searchParams.get('date_to')).toBeTruthy()

  const statusTrigger = panel.locator('.base-select__trigger').filter({ hasText: 'Будь-який статус' })
  await statusTrigger.evaluate(element => element.scrollIntoView({ block: 'center' }))
  await statusTrigger.click()
  await page.getByRole('option').filter({ hasText: 'Очікує підтвердження' }).click()

  const applied = page.waitForRequest(request => {
    const url = new URL(request.url())
    return url.pathname.endsWith('/backoffice/calendar/bookings') && url.searchParams.get('master_id') === '7'
  })
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await applied
  await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBe('pending')

  const cleared = page.waitForRequest(request => {
    const url = new URL(request.url())
    return url.pathname.endsWith('/backoffice/calendar/bookings') && !url.searchParams.has('master_id')
  })
  await panel.getByRole('button', { name: 'Очистити', exact: true }).click()
  await cleared
  await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBeNull()
  await expect(masterTrigger).toContainText('Усі майстри')
})

test('messaging: campaign status Apply and Clear reset page and stale params', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.goto('/messaging')
  const section = page.locator('#campaigns')
  const panel = section.getByTestId('base-filter-panel')
  const mainCampaignRequests = () => apiRequests(requests, '/backoffice/messaging/campaigns')
    .filter(request => !new URL(request.url()).searchParams.has('recipient'))
  await expect(panel.getByRole('button', { name: 'Застосувати', exact: true })).toBeEnabled()
  await expect.poll(() => mainCampaignRequests().length).toBeGreaterThanOrEqual(1)

  let before = mainCampaignRequests().length
  await section.getByRole('button', { name: 'Наступна', exact: true }).click()
  await expect.poll(() => mainCampaignRequests().length).toBe(before + 1)
  expect(new URL(mainCampaignRequests().at(-1)!.url()).searchParams.get('page')).toBe('2')

  await selectOption(page, panel, 'Статус кампанії', 'Чернетка')
  before = mainCampaignRequests().length
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect.poll(() => mainCampaignRequests().length).toBe(before + 1)
  let requestUrl = new URL(mainCampaignRequests().at(-1)!.url())
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.get('status')).toBe('draft')
  await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBe('draft')

  before = mainCampaignRequests().length
  await panel.getByRole('button', { name: 'Очистити', exact: true }).click()
  await expect.poll(() => mainCampaignRequests().length).toBe(before + 1)
  requestUrl = new URL(mainCampaignRequests().at(-1)!.url())
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.has('status')).toBe(false)
  await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBeNull()
})

test('reviews: list filter Apply and Clear reset pagination and query parameters', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.goto('/reviews')
  const listPanel = page.getByRole('form', { name: 'Фільтри списку відгуків' })
  await expect(listPanel.getByRole('button', { name: 'Застосувати', exact: true })).toBeEnabled()
  await expect.poll(() => apiRequests(requests, '/backoffice/reviews').length).toBeGreaterThanOrEqual(1)

  let before = apiRequests(requests, '/backoffice/reviews').length
  await page.getByRole('button', { name: 'Далі', exact: true }).click()
  let requestUrl = await assertSingleRequest(requests, '/backoffice/reviews', before)
  expect(requestUrl.searchParams.get('page')).toBe('2')

  await selectOption(page, listPanel, 'Статус модерації відгуку', 'Очікує модерації')
  before = apiRequests(requests, '/backoffice/reviews').length
  await listPanel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  requestUrl = await assertSingleRequest(requests, '/backoffice/reviews', before)
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.get('moderation_status')).toBe('pending')
  await expect.poll(() => new URL(page.url()).searchParams.get('moderation_status')).toBe('pending')

  before = apiRequests(requests, '/backoffice/reviews').length
  await listPanel.getByRole('button', { name: 'Очистити', exact: true }).click()
  requestUrl = await assertSingleRequest(requests, '/backoffice/reviews', before)
  expect(requestUrl.searchParams.get('page')).toBe('1')
  expect(requestUrl.searchParams.has('moderation_status')).toBe(false)
  await expect.poll(() => new URL(page.url()).searchParams.get('moderation_status')).toBeNull()
})

test('statistics: month selection waits for Apply and refresh preserves parameters', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.goto('/admin/statistics')
  const panel = page.getByTestId('base-filter-panel')
  const apply = panel.getByRole('button', { name: 'Застосувати', exact: true })
  await expect(apply).toBeEnabled()
  const before = apiRequests(requests, '/backoffice/statistics/admin/monthly').length
  expect(before).toBeGreaterThanOrEqual(1)
  await panel.getByLabel('Місяць', { exact: true }).click()
  await page.getByRole('button', { name: /^січень$/i }).click()
  expect(apiRequests(requests, '/backoffice/statistics/admin/monthly')).toHaveLength(before)
  await apply.click()
  const selected = await assertSingleRequest(requests, '/backoffice/statistics/admin/monthly', before)
  expect(selected.searchParams.get('month')).toBe('1')
  await expect(apply).toBeEnabled()
  await apply.click()
  const refreshed = await assertSingleRequest(requests, '/backoffice/statistics/admin/monthly', before + 1)
  expect(refreshed.searchParams.get('month')).toBe('1')
  expect(refreshed.searchParams.get('year')).toBe(selected.searchParams.get('year'))
})

const noSlotMaster = { master_id: 7, master_name: 'Андрій Віканов', unique_sessions: 3, observations: 58, contexts: 52, checked_dates: 28, date_from: '2026-09-01', date_to: '2026-09-28', last_observed_at: '2026-09-28T12:00:00Z', unattributed_observations: 0 }
const noSlotAttempts = [38, 10, 10].map((observations, index) => ({
  attempt_id: `opaque-attempt-${index}`, observations, contexts: index ? 10 : 32,
  services: [{service_id: 11, service_name: 'Стрижка'}], durations_minutes: [60], checked_dates: 28,
  date_from: '2026-09-01', date_to: '2026-09-28', first_observed_at: '2026-09-01T12:00:00Z', last_observed_at: '2026-09-28T12:00:00Z',
  later_time_selection: index === 0, later_booking_same_master: index === 0, later_booking_other_master: index === 1, later_booking_unknown_master: false, rapid_checks: index === 0 ? 12 : 0,
}))
const noSlotDashboard = () => ({...dashboardFixture, booking_funnel: {...dashboardFixture.booking_funnel, no_slot_masters: [noSlotMaster], no_slot_snapshot_id: 58, no_slot_contexts_truncated: true}})
const installNoSlots = async (page: Page) => {
  await installBackend(page)
  await page.route('**/backoffice/statistics/admin/dashboard?*', route => route.fulfill({json: noSlotDashboard()}))
}
const attemptsResponse = { items: noSlotAttempts, total: 3, offset: 0, limit: 10, has_more: false, snapshot_id: 58 }
for (const width of [390, 1440]) {
  test(`no slots: compact summary and progressive evidence at ${width}px`, async ({ page }) => {
    await page.setViewportSize({width, height: 900})
    await installNoSlots(page)
    const requests: URL[] = []
    let fail = true
    await page.route('**/backoffice/statistics/admin/booking-no-slots?*', route => {
      const url = new URL(route.request().url()); requests.push(url)
      if (!url.searchParams.has('attempt_id')) {
        if (fail) { fail = false; return route.fulfill({status: 400, json: {detail: 'Unavailable'}}) }
        return route.fulfill({json: attemptsResponse})
      }
      const offset = Number(url.searchParams.get('offset'))
      return route.fulfill({json: {items: Array.from({length: Math.min(10, 38 - offset)}, (_, i) => ({target_date: `2026-09-${String((offset + i) % 28 + 1).padStart(2, '0')}`, services: [{service_id: 11, service_name: 'Стрижка'}], duration_minutes: 60, observed_at: '2026-09-28T12:00:00Z'})), total: 38, offset, limit: 10, has_more: offset + 10 < 38, snapshot_id: 58}})
    })
    await page.goto('/admin/dashboards/barbershop?preset=custom&date_from=2026-09-01&date_to=2026-09-28')
    const section = page.locator('.no-slots')
    await expect(section.getByTestId('no-slot-master')).toHaveCount(1)
    await expect(section).toContainText('3 сесії')
    await expect(section).toContainText('58 перевірок · 52 контексти')
    await expect(section.getByTestId('no-slot-attempt')).toHaveCount(0)
    expect(requests).toHaveLength(0)
    await section.scrollIntoViewIfNeeded()
    await section.screenshot({path: `/tmp/no-slots-summary-${width}.png`})
    await section.getByRole('button', {name: 'Розгорнути спроби: Андрій Віканов'}).click()
    await expect(section.getByRole('alert')).toContainText('Не вдалося')
    await section.getByRole('button', {name: 'Повторити', exact: true}).click()
    await expect(section.getByTestId('no-slot-attempt')).toHaveCount(3)
    await expect(section).toContainText('Пізніше записано до цього майстра')
    await expect(section).toContainText('Пізніше записано до іншого майстра')
    await expect(section.getByTestId('no-slot-check')).toHaveCount(0)
    await section.getByRole('button', {name: 'Переглянути перевірки', exact: true}).first().click()
    await expect(section.getByTestId('no-slot-check')).toHaveCount(10)
    await section.getByRole('button', {name: 'Показати ще перевірки'}).click()
    await expect(section.getByTestId('no-slot-check')).toHaveCount(20)
    await expect(section).toContainText('58 перевірок · 52 контексти')
    expect(requests.at(-1)!.searchParams.get('offset')).toBe('10')
    expect(requests.at(-1)!.searchParams.get('snapshot_id')).toBe('58')
    expect(requests[0]?.searchParams.get('date_from')).toBe('2026-09-01')
    expect(requests[0]?.searchParams.get('date_to')).toBe('2026-09-28')
    expect(requests[0]?.searchParams.get('master_id')).toBe('7')
    await expect(section).not.toContainText('opaque-attempt')
    expect(await section.evaluate(el => [...el.querySelectorAll('*'), el].filter(node => {const style = getComputedStyle(node); return ['auto','scroll'].includes(style.overflowY) && node.scrollHeight > node.clientHeight}).length)).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await section.screenshot({path: `/tmp/no-slots-expanded-${width}.png`})
  })
}

test('no slots: changing master discards pending details and forwards new filters', async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 900})
  await installNoSlots(page)
  let pending: Route | undefined
  await page.route('**/backoffice/statistics/admin/booking-no-slots?*', route => { pending = route })
  await page.goto('/admin/dashboards/barbershop?preset=custom&date_from=2026-09-01&date_to=2026-09-28')
  const section = page.locator('.no-slots')
  await section.getByRole('button', {name: 'Розгорнути спроби: Андрій Віканов'}).click()
  await expect(section.getByRole('status')).toContainText('Завантаження спроб')
  await expect.poll(() => Boolean(pending)).toBe(true)
  const panel = page.getByTestId('base-filter-panel')
  await panel.locator('.base-select__trigger').filter({hasText: 'Усі майстри'}).click()
  const filtered = page.waitForRequest(request => request.url().includes('/statistics/admin/dashboard?') && new URL(request.url()).searchParams.get('master_id') === '7')
  await page.getByRole('option').filter({hasText: 'Тест Майстер'}).click()
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await filtered
  await expect(section.getByRole('button', {name: 'Розгорнути спроби: Андрій Віканов'})).toHaveAttribute('aria-expanded', 'false')
  await pending!.fulfill({json: attemptsResponse})
  await expect(section.getByTestId('no-slot-attempt')).toHaveCount(0)
  await page.unroute('**/backoffice/statistics/admin/booking-no-slots?*')
  await page.route('**/backoffice/statistics/admin/booking-no-slots?*', route => {
    const query = new URL(route.request().url()).searchParams
    expect(query.get('master_id')).toBe('7')
    expect(query.get('snapshot_id')).toBe('58')
    expect(query.get('offset')).toBe('0')
    return route.fulfill({json: attemptsResponse})
  })
  await section.getByRole('button', {name: 'Розгорнути спроби: Андрій Віканов'}).click()
  await expect(section.getByTestId('no-slot-attempt')).toHaveCount(3)
})

for (const session of ['switched account', 'logged out'] as const) {
  test(`no slots: filter change sends no dashboard data request for a ${session} session`, async ({ page }) => {
    await installNoSlots(page)
    let sessionCheck: Route | undefined
    let revalidate = false
    await page.route('**/backoffice/auth/me', route => {
      if (!revalidate) return route.fulfill({ json: adminUser })
      sessionCheck = route
    })
    const filteredRequests: string[] = []
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname.includes('/statistics/admin/') && url.searchParams.get('master_id') === '7') {
        filteredRequests.push(url.pathname)
      }
    })

    await page.goto('/admin/dashboards/barbershop?preset=custom&date_from=2026-09-01&date_to=2026-09-28')
    await expect(page.locator('.no-slots').getByTestId('no-slot-master')).toHaveCount(1)
    revalidate = true
    const panel = page.getByTestId('base-filter-panel')
    await panel.locator('.base-select__trigger').filter({ hasText: 'Усі майстри' }).click()
    await page.getByRole('option').filter({ hasText: 'Тест Майстер' }).click()
    expect(filteredRequests).toEqual([])
    await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
    await expect.poll(() => Boolean(sessionCheck)).toBe(true)
    expect(filteredRequests).toEqual([])

    if (!sessionCheck) throw new Error('Expected a session check after applying the master filter')
    await sessionCheck.fulfill(session === 'logged out'
      ? { status: 401, json: { detail: 'Session expired' } }
      : { json: { ...adminUser, id: adminUser.id + 1 } })

    await expect(page.getByRole('heading', { name: 'Сеанс змінився' })).toBeVisible()
    await expect(page.locator('#backoffice-app-content')).toHaveAttribute('inert', '')
    expect(new URL(page.url()).searchParams.has('master_id')).toBe(false)
    expect(filteredRequests).toEqual([])
  })
}

test('no slots: checks without session identifiers remain inspectable without inventing sessions', async ({ page }) => {
  await installNoSlots(page)
  await page.route('**/backoffice/statistics/admin/dashboard?*', route => {
    const dashboard = noSlotDashboard()
    dashboard.booking_funnel.no_slot_masters = [{...noSlotMaster, unique_sessions: 0, observations: 2, unattributed_observations: 2}]
    return route.fulfill({json: dashboard})
  })
  await page.route('**/backoffice/statistics/admin/booking-no-slots?*', route => {
    const query = new URL(route.request().url()).searchParams
    const items = query.get('unattributed') === 'true' ? [{target_date: null, services: [], duration_minutes: null, observed_at: '2026-09-28T12:00:00Z'}, {target_date: '2026-09-28', services: [], duration_minutes: null, observed_at: '2026-09-28T12:00:01Z'}] : []
    expect(query.has('attempt_id')).toBe(false)
    return route.fulfill({json: {...attemptsResponse, items, total: items.length}})
  })
  await page.goto('/admin/dashboards/barbershop?preset=custom&date_from=2026-09-01&date_to=2026-09-28')
  const section = page.locator('.no-slots')
  await expect(section).toContainText('0 сесії')
  await section.getByRole('button', {name: 'Розгорнути спроби: Андрій Віканов'}).click()
  await expect(section).toContainText('Перевірки без ідентифікатора сесії · 2')
  await expect(section.getByRole('heading', {name: /Анонімна спроба/})).toHaveCount(0)
  await section.getByRole('button', {name: 'Переглянути перевірки', exact: true}).click()
  await expect(section.getByTestId('no-slot-check')).toHaveCount(2)
  await expect(section).toContainText('Дата не визначена')
})

for (const width of [390, 1440]) {
  test(`balance filter dropdowns return Tab focus to the filter at ${width}px`, async ({ page }) => {
    const user = { ...adminUser, email: 'admin.generated@example.com' }
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({
      accessToken: 'fixture',
      refreshToken: '',
      user,
    })), user)
    await page.route('**/api/v1/**', route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
      if (url.pathname.endsWith('/shop-balance/entries')) return route.fulfill({ json: [] })
      return route.fulfill({ json: responseFor(url, route.request().method()) })
    })

    await page.goto('/general-balance')
    if (width === 390) await page.getByTestId('base-filter-trigger').click()
    const panel = width === 390
      ? page.getByRole('dialog', { name: 'Фільтри загального балансу' })
      : page.getByRole('form', { name: 'Фільтри загального балансу' })
    const type = panel.getByRole('button', { name: 'Тип Усі типи' })
    for (const [tab, nextField] of [['Tab', /Сортування/], ['Shift+Tab', /День/]] as const) {
      await type.focus()
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('option', { name: 'Усі типи' })).toBeFocused()
      await page.keyboard.press(tab)
      await expect(page.getByRole('listbox')).toBeHidden()
      await expect(type).toBeFocused()
      await page.keyboard.press(tab)
      await expect(panel.getByRole('button', { name: nextField })).toBeFocused()
    }
  })
}


test('created bookings support legacy API, newest first, paging and the applied master', async ({ page }) => {
  await installBackend(page)
  const statuses = ['pending', 'confirmed', 'completed', 'cancelled']
  const rows = Array.from({ length: 13 }, (_, index) => ({
    id: index + 1, status: statuses[index % statuses.length], source: 'web',
    created_at: new Date(Date.UTC(2026, 8, 2, index)).toISOString(), start_at: '2026-09-03T09:00:00Z',
  }))
  rows.reverse()
  rows[0] = { ...rows[0]!, id: 101, created_at: '2026-09-02T12:00:00.123456Z' }
  rows[1] = { ...rows[1]!, id: 102, created_at: '2026-09-02T12:00:00.123455Z' }
  let mode: 'legacy' | 'rows' = 'legacy'
  const queries: URLSearchParams[] = []
  await page.route('**/backoffice/statistics/admin/dashboard?*', route => {
    const query = new URL(route.request().url()).searchParams
    queries.push(query)
    const entries = query.has('master_id') ? [] : rows
    return route.fulfill({ json: { ...dashboardFixture, ...(mode === 'rows' && {
      created_bookings_total: entries.length, created_bookings: entries,
    }) } })
  })
  const url = '/admin/dashboards/barbershop?preset=custom&date_from=2026-09-01&date_to=2026-09-04'
  const section = page.getByRole('region', { name: 'Створені записи за період' })
  await page.goto(url)
  await expect(section.getByText('Дані про створені записи недоступні')).toBeVisible()
  mode = 'rows'
  await page.reload()
  await expect(section.locator('tbody tr')).toHaveCount(10)
  const firstBooking = section.locator('tbody tr').first().getByRole('button', { name: 'Відкрити запис #101', exact: true })
  await expect(firstBooking).toHaveAttribute('aria-haspopup', 'dialog')
  await page.route('**/backoffice/bookings/101', route => {
    expect(route.request().method()).toBe('GET')
    return route.fulfill({ json: {
      ...rows[0], master_id: master.id, master, customer_name: 'Тестовий Клієнт',
      end_at: '2026-09-03T09:30:00Z', services: [],
    } })
  })
  const dashboardUrl = page.url()
  await firstBooking.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '#101 · Тестовий Клієнт' })).toBeVisible()
  await expect(page).toHaveURL(dashboardUrl)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(dashboardUrl)
  await expect(firstBooking).toBeVisible()
  await expect(section.getByText('Сайт').first()).toBeVisible()
  for (const status of ['Очікує', 'Підтверджено', 'Завершено', 'Скасовано']) {
    await expect(section.getByText(status, { exact: false }).first()).toBeVisible()
  }
  await section.getByRole('button', { name: 'Наступна сторінка' }).click()
  await expect(section.locator('tbody tr')).toHaveCount(3)
  const filters = page.getByTestId('base-filter-panel')
  await filters.locator('.base-select__trigger').filter({ hasText: 'Усі майстри' }).click()
  await page.getByRole('option').filter({ hasText: 'Тест Майстер' }).click()
  expect(queries.some(query => query.has('master_id'))).toBe(false)
  await filters.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect(section.getByText('Усього записів: 0')).toBeVisible()
  await expect(section.getByText('За вибраний період записів не створено')).toBeVisible()
  expect(queries.at(-1)?.get('master_id')).toBe('7')
})

test('report periods start this month in Kyiv and presets wait for Apply', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.clock.setFixedTime(new Date('2026-12-18T22:30:00Z'))
  for (const [path, endpoint, start, end] of [
    ['/reviews', '/reviews/metrics', '2026-12-01', '2026-12-19'],
    ['/messaging/offer-analytics', '/messaging/campaign-offer-analytics', '2026-11-30T22:00:00.000Z', '2026-12-19T22:00:00.000Z'],
  ] as const) {
    await page.goto(path)
    const panel = page.getByTestId('base-filter-panel').first()
    await expect(panel.getByRole('button', { name: 'Від початку місяця' })).toHaveAttribute('aria-pressed', 'true')
    const calls = () => apiRequests(requests, endpoint)
    await expect.poll(() => calls().length).toBe(1)
    const params = new URL(calls()[0]!.url()).searchParams
    expect(params.get('date_from')).toBe(start)
    expect(params.get('date_to')).toBe(end)
    await panel.getByRole('button', { name: '7 днів' }).click()
    await expect(panel.getByRole('button', { name: '7 днів' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls()).toHaveLength(1)
    await panel.getByRole('button', { name: /^Застосувати/ }).click()
    await expect.poll(() => calls().length).toBe(2)
    expect(new URL(calls()[1]!.url()).searchParams.get('date_from')).toBe(
      path === '/reviews' ? '2026-12-13' : '2026-12-12T22:00:00.000Z',
    )
  }
})

test('mobile master bookings include the entire selected Kyiv day', async ({ page }) => {
  const requests: Request[] = []
  await installBackend(page, requests)
  await page.clock.setFixedTime(new Date('2026-12-18T22:30:00Z'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/my-bookings')
  await page.getByTestId('base-filter-trigger').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Сьогодні', exact: true }).click()
  const endpoint = '/masters/me/bookings'
  expect(apiRequests(requests, endpoint)).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Застосувати' }).click()
  const url = await assertSingleRequest(requests, endpoint, 1)
  expect(url.searchParams.get('date_from')).toBe('2026-12-18T22:00:00.000Z')
  expect(url.searchParams.get('date_to')).toBe('2026-12-19T22:00:00.000Z')
})

test('statistics: daily chart changes metrics and ignores future dates', async ({ page }) => {
  await installBackend(page)
  await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'))
  await page.route('**/statistics/admin/monthly?*', route => route.fulfill({ json: {
    year: 2026, month: 12, top_barbers: [], most_popular_services: [],
    aggregate: { ...emptyMonthlyStatistics, clients: { new_clients: 1, returning_clients: 3 }, workload_by_day: [
      { date: '2026-12-01', completed_appointments: 3, revenue: '900.00' },
      { date: '2026-12-02', completed_appointments: 2, revenue: '1200.00' },
      { date: '2026-12-03', completed_appointments: 0, revenue: '0.00' },
    ] },
  } }))
  await page.goto('/admin/statistics')
  const chart = page.locator('.monthly-trends')
  const slider = chart.getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuemax', '2')
  await expect(slider).toHaveAttribute('aria-valuenow', '2')
  await chart.getByRole('button', { name: 'Візити' }).click()
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuenow', '2')
  await expect(chart).toContainText('75%')
})
