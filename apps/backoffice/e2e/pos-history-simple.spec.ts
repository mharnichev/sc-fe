import { expect, test } from '@playwright/test'

test('admin history filters survive pagination, details and reload on the old URL', async ({ page }, testInfo) => {
  const user = { email: 'synthetic@example.test', id: 18, is_active: true, is_superuser: true, role: 'admin', can_record_sales: true, can_accept_qr_payments: true }
  const requests: URL[] = []
  const sale = { order_id: 7001, checkout_id: null, intent_id: null, created_at: '2026-12-08T10:00:00Z', employee: { user_id: 17, master_id: 42, display_name: 'Тестовий майстер' }, items: [{ product_id: 1, name: 'Тестовий товар', quantity: 2, unit_minor: 15000, total_minor: 30000 }], amount_minor: 30000, currency: 'UAH', order_status: 'paid', status: 'paid_receipt_pending', payment_status: 'paid', receipt_status: 'pending', handover_status: 'not_ready', source: 'quick_pos' }
  await page.addInitScript(actor => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user: actor })), user)
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.endsWith('/pos/sales')) { requests.push(url); return route.fulfill({ json: { items: [sale], total: 21, page: Number(url.searchParams.get('page') || 1), page_size: 20 } }) }
    if (url.pathname.endsWith('/pos/sales/7001')) return route.fulfill({ json: { ...sale, revision: 1, blocking_reasons: [], payment: { status: 'paid', confirmed_at: null }, receipt: { status: 'pending', recorded_at: null }, handover: { status: 'not_ready', handed_over_at: null, actor_user_id: null }, actions: {} } })
    return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/product-sales?q=товар&employee_user_id=17&date_from=2026-12-01&date_to=2026-12-08&keep=1')
  for (const width of [375, 767, 768, 1279, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByRole('table', { name: 'Історія реальних POS-продажів' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (width < 768) await expect(page.getByRole('button', { name: /^Фільтри/ })).toBeVisible()
    else await expect(page.getByLabel('Пошук продажу')).toBeVisible()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  if (await page.getByRole('button', { name: /^Фільтри/ }).isVisible()) await page.getByRole('button', { name: /^Фільтри/ }).click()
  const filters = page.locator('[data-testid=base-filter-panel]').filter({visible:true})
  await expect(filters.getByLabel('Пошук продажу')).toHaveValue('товар')
  await expect(filters.getByLabel('ID працівника')).toHaveValue('17')
  await filters.getByLabel('ID працівника').fill('abc')
  await expect(filters.getByRole('button', { name: 'Застосувати', exact: true })).toBeDisabled()
  await expect(filters.getByRole('alert')).toHaveText('Вкажіть додатний цілий ID працівника.')
  await filters.getByLabel('Пошук продажу').press('Enter')
  await expect(filters).toBeVisible()
  await filters.getByLabel('ID працівника').fill('17')
  await expect(filters.getByRole('button', { name: 'Застосувати', exact: true })).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('admin-foundation-filters-390.png'), fullPage: true, animations: 'disabled' })
  await filters.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await page.getByRole('button', { name: 'Далі', exact: true }).click()
  await expect.poll(() => requests.at(-1)?.searchParams.get('page')).toBe('2')
  await expect(page).toHaveURL(/keep=1/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('admin-history-390.png'), fullPage: true })
  await page.getByRole('button', { name: 'Деталі продажу #7001' }).click()
  await expect(page.getByRole('dialog', { name: 'Деталі продажу' })).toBeVisible()
  await expect(page).toHaveURL(/sale=7001/)
  await page.screenshot({ path: testInfo.outputPath('admin-history-detail-390.png'), fullPage: true })
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Деталі продажу' })).toBeVisible()
  expect(requests.at(-1)?.searchParams.get('employee_user_id')).toBe('17')
  expect(requests.at(-1)?.searchParams.get('date_from')).toBe('2026-12-01')
})

test('personal history intersects period and order status on the server before paging', async ({ page }) => {
  const user = { email: 'synthetic@example.test', id: 17, is_active: true, is_superuser: false, role: 'barber', master_id: 42, can_record_sales: true, can_accept_qr_payments: true }
  const queries: URLSearchParams[] = []
  const adminRequests: string[] = []
  await page.addInitScript(actor => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user: actor })), user)
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.endsWith('/pos/capabilities')) return route.fulfill({ json: { can_search: true, can_start: true, can_view_admin_sales: false, cart_limits: { max_items: 20, max_quantity: 20 }, automatic_reconciliation_enabled: false } })
    if (url.pathname.endsWith('/pos/my-sales')) { queries.push(url.searchParams); return route.fulfill({ json: { items: [], total: 0, page: Number(url.searchParams.get('page') || 1), page_size: 20 } }) }
    if (url.pathname.includes('/pos/sales')) adminRequests.push(url.pathname)
    return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } })
  })
  await page.goto('/orders/pos?my_date_from=2026-12-01&my_date_to=2026-12-08&my_order_status=paid&my_scope=active&keep=1')
  await page.getByRole('tab', { name: 'Мої продажі' }).click()
  await expect.poll(() => queries.at(-1)?.get('date_from')).toBe('2026-12-01')
  expect(queries.at(-1)?.get('date_to')).toBe('2026-12-08')
  expect(queries.at(-1)?.get('order_status')).toBe('paid')
  expect(queries.at(-1)?.get('scope')).toBe('active')
  if (await page.getByRole('button', { name: /^Фільтри/ }).isVisible()) await page.getByRole('button', { name: /^Фільтри/ }).click()
  const dialog = page.locator('[data-testid=base-filter-panel]').filter({visible:true})
  await expect(dialog.getByLabel('Продажі з', { exact: true })).toBeVisible()
  await dialog.getByLabel('Пошук продажів').fill('Reuzel')
  await dialog.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect.poll(() => queries.at(-1)?.get('q')).toBe('Reuzel')
  expect(queries.at(-1)?.get('page')).toBe('1')
  expect(queries.at(-1)?.get('date_from')).toBe('2026-12-01')
  expect(adminRequests).toEqual([])
  await expect(page).toHaveURL(/keep=1/)
  await page.reload()
  await page.getByRole('tab', { name: 'Мої продажі' }).click()
  await expect.poll(() => queries.at(-1)?.get('q')).toBe('Reuzel')
})
