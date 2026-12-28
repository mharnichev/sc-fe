import { expect, test, type Page } from '@playwright/test'

const admin = { id: 1, role: 'admin', is_active: true, is_superuser: false, email: 'admin.generated@example.com' }
const decimal = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function hryvnia(amountMinor: number) {
  const amount = decimal.format(Math.abs(amountMinor) / 100).replace(/\s/g, '\\s')
  return new RegExp(`^${amountMinor < 0 ? '−' : ''}${amount}\\s(?:грн|₴)$`)
}
const fixtureDate = '2026-12-01'
const entriesPath = '/shop-balance/entries'

function entry(kind: 'income' | 'expense', amount: number, id: string = kind) {
  return {
    id,
    kind,
    description: kind === 'income' ? 'Продаж косметики' : 'Закупівля товару',
    amount_minor: amount,
    author_email: admin.email,
    created_at: fixtureDate + 'T12:00:00Z',
    entry_date: fixtureDate,
  }
}

async function mockApi(page: Page, entries: ReturnType<typeof entry>[], user = admin) {
  const requests: string[] = []
  const writes: string[] = []
  await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'))
  await page.addInitScript(actor => {
    localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture-only', user: actor }))
  }, user)
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.hostname !== '127.0.0.1') return route.abort()
    if (!url.pathname.includes('/api/v1/')) return route.continue()
    if (request.method() === 'POST' && url.pathname === '/api/v1/backoffice/auth/session/renew') {
      const headers = await request.allHeaders()
      expect(headers.origin).toBe(url.origin)
      expect(headers['x-expected-principal']).toBe(`admin:${user.id}`)
      expect(request.postDataJSON()).toEqual({ recent_user_activity: expect.any(Boolean) })
      return route.fulfill({
        headers: { 'cache-control': 'no-store, private' },
        json: {
          session_generation: 'a'.repeat(32),
          server_time: '2026-12-06T12:00:00Z',
          access_expires_at: '2026-12-06T12:04:00Z',
          idle_expires_at: '2026-12-07T12:00:00Z',
          absolute_expires_at: '2026-12-13T12:00:00Z',
        },
      })
    }
    if (request.method() !== 'GET') {
      writes.push(request.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.endsWith(entriesPath)) {
      requests.push(url.searchParams.get('month') || '')
      return route.fulfill({ json: entries })
    }
    return route.fulfill({ json: { items: [], total: 0 } })
  })
  return { requests, writes }
}

for (const { name, width, income, expense } of [
  { name: 'positive desktop', width: 1440, income: 1_850_000, expense: 480_000 },
  { name: 'negative mobile', width: 390, income: 480_000, expense: 1_850_000 },
  { name: 'zero narrow mobile', width: 320, income: 480_000, expense: 480_000 },
  { name: 'large totals narrow mobile', width: 320, income: 99_999_999_999, expense: 89_999_999_999 },
]) {
  test(`monthly balance cards show ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const api = await mockApi(page, [entry('income', income), entry('expense', expense)])
    await page.goto('/general-balance')

    const monthly = page.getByRole('region', { name: 'Підсумки за місяцями' })
    await expect(monthly).not.toHaveClass(/\bbase-card\b/)
    await expect(monthly.getByRole('heading', { name: '2026-12' })).toBeVisible()
    const cards = monthly.locator('.base-card')
    await expect(cards).toHaveCount(3)
    for (const [label, amount] of [['Доходи', income], ['Витрати', expense], ['Зміна грошей', income - expense]] as const) {
      const card = cards.filter({ hasText: label })
      await expect(card.locator('dd')).toHaveText(hryvnia(amount))
      await expect(card.locator('svg')).toHaveCount(1)
    }
    expect(await monthly.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(api.requests).toEqual(['2026-12'])
    expect(api.writes).toEqual([])
  })
}

test('monthly balance shows zero totals for a month without entries', async ({ page }) => {
  const api = await mockApi(page, [])
  await page.goto('/general-balance')
  const monthly = page.getByRole('region', { name: 'Підсумки за місяцями' })
  await expect(page.getByText('За вибраними умовами записів немає', { exact: true })).toBeVisible()
  await expect(monthly.locator('.balance-month-card dd')).toHaveText(Array(3).fill(hryvnia(0)))
  expect(api.requests).toEqual(['2026-12'])
  expect(api.writes).toEqual([])
})

test('a master cannot access general balance or request its entries', async ({ page }) => {
  const api = await mockApi(page, [], { ...admin, role: 'barber', email: 'master@example.test' })
  await page.goto('/general-balance')
  await expect(page).not.toHaveURL(/\/general-balance(?:[/?#]|$)/)
  await expect(page.getByRole('heading', { name: 'Підсумки за місяцями' })).toHaveCount(0)
  expect(api.requests).toEqual([])
  expect(api.writes).toEqual([])
})


test('applying only the kind filter after saving retains the journal month returned by the API', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const api = await mockApi(page, [])
  await page.route('**/shop-balance/entries', route => route.request().method() === 'POST'
    ? route.fulfill({ json: { ...entry('expense', 1000), entry_date: '2026-11-30' } })
    : route.fallback())
  await page.goto('/general-balance')
  await expect.poll(() => api.requests).toEqual(['2026-12'])
  await page.getByRole('button', { name: 'Додати запис', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Опис', exact: true }).fill('Мок-запис')
  await dialog.getByRole('textbox', { name: 'Сума, грн', exact: true }).fill('10')
  await dialog.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect.poll(() => api.requests).toEqual(['2026-12', '2026-11'])
  const panel = page.getByTestId('base-filter-panel')
  await panel.getByRole('button', { name: /^Тип /i }).click()
  await page.getByRole('option', { name: 'Витрата', exact: true }).click()
  await panel.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect(panel.getByRole('textbox', { name: 'Місяць журналу' })).toHaveValue(/листопад 2026/i)
  expect(api.requests).toEqual(['2026-12', '2026-11'])
})

test('balance chart groups same-day amounts in minor units and allows day selection', async ({ page }) => {
  const api = await mockApi(page, [
    entry('income', 12345), entry('income', 11, 'second'), entry('expense', 20000),
    { ...entry('expense', 501, 'later'), entry_date: '2026-12-03' },
  ])
  await page.goto('/general-balance')
  const chart = page.locator('.balance-movement')
  await chart.getByRole('button', { name: /^01\.12/ }).click()
  await expect(chart.locator('[aria-live]')).toContainText('123,56')
  await expect(chart.locator('[aria-live]')).toContainText('−76,44')
  await chart.getByRole('button', { name: /^03\.12/ }).click()
  await expect(chart.locator('[aria-live]')).toContainText('−5,01')
  expect(api.writes).toEqual([])
})
