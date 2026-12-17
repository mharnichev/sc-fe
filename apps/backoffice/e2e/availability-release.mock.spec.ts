import { expect, test, type Page } from '@playwright/test'

test.use({ locale: 'uk-UA', timezoneId: 'Europe/Kyiv' })

async function fixture(page: Page, admin: boolean) {
  const actor = { id: 13, email: 'calendar@example.test', role: admin ? 'admin' : 'barber', master_id: admin ? null : 13, is_active: true, is_superuser: false }
  const writes: Array<{ master_id?: number; start_at: string; end_at: string }> = []
  await page.clock.install({ time: new Date('2026-10-25T06:00:00Z') })
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture', refreshToken: '', user })), actor)
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort())
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname
    if (req.method() === 'POST' && path.endsWith('/availability/windows')) {
      expect(path).toBe(admin ? '/api/v1/backoffice/availability/windows' : '/api/v1/backoffice/masters/me/availability/windows')
      const body = req.postDataJSON(); writes.push(body)
      return route.fulfill({ json: { id: writes.length, master_id: 13, ...body } })
    }
    if (req.method() !== 'GET') return route.fulfill({ status: 403, json: { detail: 'Unexpected mutation' } })
    if (path.endsWith('/auth/me')) return route.fulfill({ json: actor })
    if (path.endsWith('/masters')) return route.fulfill({ json: [{ id: 13, admin_user_id: 13, first_name_uk: 'Тест', last_name_uk: 'Майстер', is_active: true, services: [] }] })
    return route.fulfill({ json: [] })
  })
  return writes
}

test('bookings header opens a draft, preserves selected day and saves independent times', async ({ page }) => {
  const writes = await fixture(page, false)
  await page.goto('/bookings')
  await page.getByRole('button', { name: 'Відкрити день для запису', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Відкрити для запису', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-selected-date]')).toHaveCount(1)
  expect(writes).toHaveLength(0)
  await dialog.locator('[data-date="2026-10-27"]').click()
  await dialog.getByLabel('Початок 2026-10-27', { exact: true }).fill('11:00')
  await dialog.getByRole('button', { name: /Відкрити 2/ }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toHaveLength(2)
  expect(writes[1]?.start_at).toBe('2026-10-27T09:00:00.000Z')
  expect(writes.every(body => body.master_id === undefined)).toBe(true)
})

test('admin availability requires explicit master selection and uses admin endpoint', async ({ page }) => {
  const writes = await fixture(page, true)
  await page.goto('/time-blocks')
  await page.getByRole('button', { name: 'Відкрити час', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Відкрити для запису', exact: true })
  await expect(dialog.locator('[data-date="2026-10-27"]')).toBeDisabled()
  expect(writes).toHaveLength(0)
  await dialog.getByRole('button', { name: /Виберіть майстра/ }).click()
  await dialog.getByRole('button', { name: /Тест Майстер/ }).click()
  await dialog.locator('[data-date="2026-10-27"]').click()
  await dialog.getByRole('button', { name: /Відкрити 1/ }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toHaveLength(1)
  expect(writes[0]?.master_id).toBe(13)
})

test('closed slot opens the multi-day picker with its exact time and no mutation', async ({ page }) => {
  const writes = await fixture(page, false)
  await page.goto('/bookings')
  const slot = page.locator('button[data-slot-id]:enabled').first()
  const interval = await slot.getAttribute('aria-label')
  await slot.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const [start, end] = (interval ?? '').split('-')
  if (!start || !end) throw new Error('Expected an availability slot with a start and end time')
  await expect(dialog.getByLabel('Початок для всіх', { exact: true })).toHaveValue(start)
  await expect(dialog.getByLabel('Завершення для всіх', { exact: true })).toHaveValue(end)
  await expect(dialog.locator('[data-selected-date]')).toHaveCount(1)
  expect(writes).toHaveLength(0)
})

test('manual booking open-time tab transfers the draft, never creates an interval implicitly', async ({ page }) => {
  const writes = await fixture(page, false)
  await page.route(/\/masters\/me\/availability(?:\?|$)/, route => route.fulfill({ json: [{ id: 1, master_id: 13, start_at: '2026-10-25T07:30:00Z', end_at: '2026-10-25T18:00:00Z' }] }))
  await page.goto('/bookings')
  await page.locator('button[data-slot-id*="2026-10-25"]:enabled').first().click()
  await expect(page.getByRole('heading', { name: 'Новий інтервал', exact: true })).toBeVisible()
  await page.getByRole('radio', { name: 'Відкрити', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-selected-date]')).toHaveCount(1)
  await expect(dialog.locator('[data-existing-date="2026-10-25"]')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Новий інтервал', exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  expect(writes).toHaveLength(0)
})

test('mobile master navigation exposes availability with a fitting label', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const writes = await fixture(page, false)
  await page.goto('/bookings')
  const nav = page.locator('.backoffice-bottom-nav')
  const availability = nav.getByRole('link', { name: 'Моя доступність', exact: true })
  await expect(availability).toBeVisible()
  await expect(availability).toHaveAttribute('href', '/my-time-blocks')
  expect(await nav.locator('a').evaluateAll(links => links.every(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))).toBe(true)
  await availability.click()
  await expect(page).toHaveURL(/\/my-time-blocks$/)
  await expect(page.getByRole('button', { name: 'Відкрити час', exact: true })).toBeVisible()
  expect(writes).toHaveLength(0)
})

test('spanning windows cannot be closed as a single day', async ({ page }) => {
  await fixture(page, false)
  let deletes = 0
  await page.route(/\/masters\/me\/availability(?:\?|$)/, route => route.fulfill({ json: [{ id: 51, master_id: 13, start_at: '2026-10-27T07:30:00Z', end_at: '2026-10-28T18:00:00Z' }] }))
  await page.route('**/masters/me/availability/51', route => { deletes++; return route.fulfill({ status: 204 }) })
  await page.goto('/my-time-blocks')
  await page.getByRole('button', { name: 'Відкрити час', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-date="2026-10-27"]').click()
  await expect(dialog.getByRole('button', { name: 'Закрити день', exact: true })).toBeDisabled()
  expect(deletes).toBe(0)
})

test('invalid schedule responses never enable mutations', async ({ page }) => {
  const writes = await fixture(page, false)
  await page.route(/\/masters\/me\/availability(?:\?|$)/, route => route.fulfill({ json: [{ id: -1, master_id: 13, start_at: 'invalid', end_at: 'invalid' }] }))
  await page.goto('/my-time-blocks')
  await page.getByRole('button', { name: 'Відкрити час', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.locator('[data-date="2026-10-27"]')).toBeDisabled()
  expect(writes).toHaveLength(0)
})

test('session change fences an in-flight batch before its next mutation', async ({ page }) => {
  const writes = await fixture(page, false)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/masters/me/availability/windows', async route => {
    writes.push(route.request().postDataJSON())
    await gate
    await route.fulfill({ json: { id: 70, master_id: 13, ...route.request().postDataJSON() } })
  })
  await page.goto('/my-time-blocks')
  await page.getByRole('button', { name: 'Відкрити час', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-date="2026-10-27"]').click()
  await dialog.locator('[data-date="2026-10-28"]').click()
  await dialog.getByRole('button', { name: /Відкрити 2/ }).click()
  await expect.poll(() => writes.length).toBe(1)
  try {
    await page.evaluate(() => {
      const root = document.querySelector('#__nuxt') as Element & { __vue_app__?: { config: { globalProperties: { $pinia?: { _s: Map<string, { sessionRevision: number }> } } } } }
      const auth = root.__vue_app__?.config.globalProperties.$pinia?._s.get('auth')
      if (!auth) throw new Error('Auth store missing from test runtime')
      auth.sessionRevision++
    })
    await expect(dialog).toHaveCount(0)
    release()
    await page.waitForTimeout(200)
    expect(writes).toHaveLength(1)
  } finally { release() }
})

for (const scenario of ['master', 'admin', '409', '404', '405', '401', 'occupied']) {
  test(`manual booking save on mobile: ${scenario}`, async ({ page }) => {
    const admin = scenario === 'admin'
    await page.setViewportSize({ width: 390, height: 844 })
    await fixture(page, admin)
    const posts: string[] = []
    const saved: unknown[] = []
    let checks = 0
    let renewals = 0
    await page.route('**/api/v1/**', async route => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path.endsWith('/auth/me')) checks++
      if (path.endsWith('/auth/session/renew')) {
        if (posts.length) renewals++
        const now = await page.evaluate(() => Date.now())
        return route.fulfill({ json: {
          session_generation: 'f'.repeat(32), server_time: new Date(now).toISOString(),
          access_expires_at: new Date(now + 240000).toISOString(),
          idle_expires_at: new Date(now + 3600000).toISOString(),
          absolute_expires_at: new Date(now + 86400000).toISOString(),
        } })
      }
      if (request.method() === 'POST' && path.endsWith('/bookings')) {
        posts.push(path)
        expect(request.headers()['x-expected-principal']).toBe('admin:13')
        const data = request.postDataJSON()
        expect(data.customer_name).toBe('Тест Клієнт')
        expect(data.service_ids).toEqual([8])
        if (scenario === 'occupied') return route.fulfill({ status: 409, json: { detail: 'slot_busy' } })
        if (scenario === '401') return route.fulfill({ status: 401, json: { detail: { code: 'access_token_expired' } } })
        if (Number(scenario)) return route.fulfill({ status: Number(scenario), json: { detail: scenario === '409' ? 'principal_context_changed' : 'Not Found' } })
        saved.push({ ...data, id: 91, master_id: 13, status: 'confirmed' })
        return route.fulfill({ status: 201, json: saved[0] })
      }
      if (path.endsWith('/services')) return route.fulfill({ json: [{ id: 8, name: 'Стрижка', title_uk: 'Стрижка', duration_minutes: 30, price: 200 }] })
      if (path.endsWith('/availability')) return route.fulfill({ json: [{ id: 1, master_id: 13, start_at: '2026-10-25T07:30:00Z', end_at: '2026-10-25T18:00:00Z' }] })
      if (path.endsWith('/calendar') || path.endsWith('/calendar/bookings')) return route.fulfill({ json: saved })
      return route.fallback()
    })
    await page.goto('/bookings')
    if (admin) {
      await page.getByRole('button', { name: /^Фільтри/ }).first().click()
      await page.locator('.base-select__trigger').filter({ hasText: 'Усі майстри' }).click()
      await page.getByRole('option').filter({ hasText: 'Тест Майстер' }).click()
      await page.getByRole('button', { name: 'Застосувати', exact: true }).click()
    }
    await page.locator('button[data-slot-id*="2026-10-25"]:enabled').first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Ручне бронювання', exact: true }).click()
    await dialog.locator('[data-multiselect-trigger]').click()
    await dialog.getByRole('checkbox', { name: /Стрижка/ }).click()
    await dialog.getByRole('button', { name: 'Закрити список', exact: true }).click()
    const name = dialog.getByLabel('Ім’я клієнта')
    await name.fill('Тест Клієнт')
    await dialog.locator('input[type=tel]').fill('0671234567')
    const before = checks
    await dialog.getByRole('button', { name: 'Створити бронювання' }).click()
    if (Number(scenario) || scenario === 'occupied') {
      if (scenario === '409') {
        await expect(page.getByText(/Сеанс змінився/).first()).toBeVisible()
        await expect.poll(() => checks).toBeGreaterThan(before)
        await expect(dialog).toHaveCount(0)
      } else {
        if (scenario === '401') {
          await expect.poll(() => renewals).toBe(1)
          await expect(page.getByText(/Сесію оновлено/).first()).toBeVisible()
        } else if (scenario === 'occupied') await expect(page.getByText(/Перевірте доступність/).first()).toBeVisible()
        else await expect(page.getByText(/Ручне бронювання зараз недоступне/).first()).toBeVisible()
        await expect(name).toHaveValue('Тест Клієнт')
      }
    } else {
      await expect(dialog).toHaveCount(0)
      await expect(page.getByText('Тест Клієнт').first()).toBeVisible()
    }
    expect(posts).toEqual([admin ? '/api/v1/backoffice/bookings' : '/api/v1/backoffice/masters/me/bookings'])
  })
}
