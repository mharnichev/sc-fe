import { expect, test } from '@playwright/test'
const token = 'X'.repeat(32)
const fixture = { order_number: '102', items: [{ name: 'Kent A 12T Handmade', quantity: 2, line_total_minor: 71800 }], total_minor: 71800, currency: 'UAH', status: 'pending', payment_confirmed: false, receipt_available: false, refund_confirmed: false, parcels: ['in_transit'], shipments: [{ status: 'in_transit', ttn: '00000000000000', np_tracking_url: 'https://novaposhta.ua/tracking/?cargo_number=00000000000000' }], expires_at: null }
for (const mobile of [false, true]) test(`private status without email ${mobile ? '@mobile' : 'desktop'}`, async ({ page, context }) => {
  let requests = 0
  let cookie: string | undefined
  const foreign: string[] = []
  await context.addCookies([{ name: 'status-test-cookie', value: 'must-not-send', url: test.info().project.use.baseURL as string }])
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') { foreign.push(url.origin); return route.abort() }
    if (url.pathname === '/api/v1/public/shop-status') {
      requests++; expect(request.method()).toBe('POST'); expect(request.postDataJSON()).toEqual({ token }); cookie = request.headers()['cookie']
      return route.fulfill({ json: fixture })
    }
    if (url.pathname.startsWith('/api/v1/')) return route.fulfill({ status: 401, json: { detail: 'Unauthorized' } })
    return route.continue()
  })
  const response = await page.goto(`/shop/status?ignored=remove#${token}`)
  expect(response?.headers()['referrer-policy']).toBe('no-referrer')
  expect(response?.headers()['cache-control']).toContain('no-store')
  expect(response?.headers()['x-robots-tag']).toContain('noindex')
  await expect(page.getByText('Замовлення №102')).toBeVisible()
  expect(page.url()).toMatch(/\/shop\/status$/)
  expect(cookie).toBeUndefined()
  await expect(page.getByText('Kent A 12T Handmade', { exact: false })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Відстежити у Новій пошті' })).toHaveAttribute('rel', 'noreferrer noopener')
  await expect(page.getByText('Для оплати при отриманні це нормально.', { exact: false })).toBeVisible()
  const leak = await page.evaluate(value => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, history: history.state }).includes(value), token)
  expect(leak).toBe(false); expect(foreign).toEqual([])
  expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: `/tmp/sc-order-comms-audit/status-${mobile ? 'mobile' : 'desktop'}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Оновити статус' }).click()
  await expect.poll(() => requests).toBe(2)
  await page.route('**/api/v1/public/shop-status', route => route.fulfill({ status: 404, json: { detail: 'Not found' } }))
  await page.getByRole('button', { name: 'Оновити статус' }).click()
  await expect(page.getByRole('heading', { name: 'Посилання недоступне' })).toBeVisible()
  await expect(page.getByText('Замовлення №102')).toHaveCount(0)
  await page.screenshot({ path: `/tmp/sc-order-comms-audit/status-expired-${mobile ? 'mobile' : 'desktop'}.png`, fullPage: true })
})
test('missing capability never requests status or renders order', async ({ page }) => {
  let called = false
  await page.route('**/api/v1/public/shop-status', route => { called = true; return route.abort() })
  await page.goto('/shop/status')
  await expect(page.getByRole('heading', { name: 'Посилання недоступне' })).toBeVisible()
  expect(called).toBe(false)
})

test('payment milestones and multiple shipments use verified safe links only', async ({ page }) => {
  await page.route('**/api/v1/public/shop-status', route => route.fulfill({ json: { ...fixture, payment_confirmed: true, receipt_available: true, refund_confirmed: true, shipments: [fixture.shipments[0], { status: 'preparing', ttn: '00000000000000', np_tracking_url: 'https://untrusted.example/tracking' }] } }))
  await page.goto(`/shop/status#${token}`)
  await expect(page.getByText('Фіскальний чек сформовано')).toBeVisible()
  await expect(page.getByText('Підтверджено повернення коштів. Воно може бути частковим.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Відстежити у Новій пошті' })).toHaveCount(1)
  await expect(page.getByText('Готуємо відправлення')).toBeVisible()
  await expect(page.locator('a[href*="untrusted"]')).toHaveCount(0)
})
