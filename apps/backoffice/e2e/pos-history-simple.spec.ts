import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test('admin history filters survive pagination, details and reload on the old URL', async ({ page, browserName }, testInfo) => {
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
  // Desktop breakpoint transitions are covered by Chromium; WebKit opens each phone width directly.
  if (browserName === 'chromium') {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/product-sales?q=товар&employee_user_id=17&date_from=2026-12-01&date_to=2026-12-08&keep=1')
    for (const width of [375, 767, 768, 1279, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(page.getByRole('table', { name: 'Історія реальних POS-продажів' })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (width < 768) await expect(page.getByRole('button', { name: /^Фільтри/ })).toBeVisible()
      else await expect(page.getByLabel('Пошук продажу')).toBeVisible()
    }
  }
  const filters = page.getByTestId('base-filter-panel')
  const apply = filters.getByRole('button', { name: 'Застосувати', exact: true })
  const clear = filters.getByRole('button', { name: 'Очистити', exact: true })
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/admin/product-sales?q=товар&employee_user_id=17&date_from=2026-12-01&date_to=2026-12-08&keep=1')
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
    await page.getByTestId('base-filter-trigger').click()
    await expect(apply).toBeVisible()
    await expect(clear).toBeVisible()
    const [first, second] = await apply.or(clear).evaluateAll(controls => controls.map(control => {
      const { top, left, right } = control.getBoundingClientRect()
      return { top, left, right, height: (control as HTMLElement).offsetHeight }
    }))
    expect(Math.abs(first!.top - second!.top)).toBeLessThan(1)
    expect(first!.right).toBeLessThan(second!.left)
    expect(second!.right).toBeLessThanOrEqual(width)
    expect(first!.height).toBeGreaterThanOrEqual(44)
    expect(second!.height).toBeGreaterThanOrEqual(44)
  }
  await expect(filters.getByLabel('Пошук продажу')).toHaveValue('товар')
  await expect(filters.getByLabel('ID працівника')).toHaveValue('17')
  await filters.getByLabel('ID працівника').fill('abc')
  await expect(apply).toBeDisabled()
  await expect(filters.getByRole('alert')).toHaveText('Вкажіть додатний цілий ID працівника.')
  await filters.getByLabel('Пошук продажу').press('Enter')
  await expect(filters).toBeVisible()
  await filters.getByLabel('ID працівника').fill('17')
  await expect(apply).toBeEnabled()
  const previousQuery = requests.length
  await filters.getByLabel('Пошук продажу').fill('Reuzel')
  expect(requests).toHaveLength(previousQuery)
  await page.screenshot({ path: testInfo.outputPath('admin-foundation-filters-390.png'), fullPage: true, animations: 'disabled' })
  await filters.getByRole('button', { name: 'Застосувати', exact: true }).click()
  await expect.poll(() => requests.at(-1)?.searchParams.get('q')).toBe('Reuzel')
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
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/orders/pos?my_date_from=2026-12-01&my_date_to=2026-12-08&my_order_status=paid&my_scope=active&keep=1')
  await page.getByRole('tab', { name: 'Мої продажі' }).click()
  await expect.poll(() => queries.at(-1)?.get('date_from')).toBe('2026-12-01')
  expect(queries.at(-1)?.get('date_to')).toBe('2026-12-08')
  expect(queries.at(-1)?.get('order_status')).toBe('paid')
  expect(queries.at(-1)?.get('scope')).toBe('active')
  await page.getByTestId('base-filter-trigger').click()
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

test('sales previews, global master profile and authorized receipt', async ({ page }, info) => {
  const actor = { id: 18, email: 'synthetic@example.test', is_active: true, is_superuser: true, role: 'admin', can_record_sales: true, can_accept_qr_payments: true }
  const master = { id: 42, first_name_uk: 'Глеб', position_uk: 'Майстер', avatar_url: '/avatar.svg' }
  const sale = {
    order_id: 70, created_at: '2026-12-08T10:00:00Z', employee: { user_id: 17, master_id: 42, display_name: 'Глеб' },
    items: [{ product_id: 1, name: 'Reuzel Daily Shampoo', image_url: '/shampoo.svg', quantity: 2, unit_minor: 15000, total_minor: 30000 }],
    amount_minor: 30000, currency: 'UAH', order_status: 'completed', status: 'completed', payment_status: 'paid',
    receipt_status: 'accepted', handover_status: 'handed_over', source: 'quick_pos',
    payment: { status: 'paid' }, receipt: { status: 'accepted', pdf_url: null }, handover: { status: 'handed_over' }, blocking_reasons: [],
  }
  const returned = {
    ...sale, refunded: true, payment_status: 'reversed', stock_outcome: 'goods_returned',
    operations: [
      { kind: 'refunded', at: '2026-12-09T09:00:00Z', actor: { display_name: 'Адміністратор #18' }, reason: 'Помилкова покупка', external: true },
      { kind: 'goods_returned', at: '2026-12-10T09:30:00Z', actor: { display_name: 'Працівник #23' }, reason: 'Помилкова покупка' },
    ],
  }
  const own = { ...sale, order_id: 71, employee: { user_id: 18, master_id: null, display_name: 'Адміністратор' } }
  const mono: string[] = []
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user })), actor)
  await page.route('**/*.svg', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect x="10" y="5" width="28" height="38" rx="6" fill="teal"/></svg>' }))
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.includes('/master-mono/')) mono.push(path)
    if (path.endsWith('/auth/me')) return route.fulfill({ json: actor })
    if (path.endsWith('/public/masters')) return route.fulfill({ json: [master] })
    if (path.endsWith('/products/1')) return route.fulfill({ json: { id: 1, display_image_urls: ['/shampoo.svg', '/second.svg'] } })
    if (path.endsWith('/pos/sales/70')) return route.fulfill({ json: returned })
    if (path.endsWith('/pos/sales/71')) return route.fulfill({ json: own })
    if (path.endsWith('/orders/71')) return route.fulfill({ json: { receipt_pdf_path: path + '/receipt/pdf' } })
    if (path.endsWith('/receipt/pdf')) return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' })
    return route.fulfill({ json: { items: [returned, own], total: 2, page: 1, page_size: 20 } })
  })
  await page.goto('/admin/product-sales')
  const table = page.getByRole('table')
  await expect(table.getByRole('columnheader')).toHaveText(['№', 'Дата', 'Працівник', 'Товари', 'Сума', 'Замовлення', 'Оплата', 'Склад', 'Деталі'])
  await expect(table.getByText('Кошти повернено')).toHaveCount(1)
  await expect(table.getByText('Товар повернено на склад')).toHaveCount(1)
  const eye = table.getByLabel('Деталі продажу #70')
  await expect(eye).toHaveCSS('width', '32px')
  await expect(eye.locator('svg')).toHaveCSS('width', '16px')
  await expect(table.locator('img')).toHaveCount(3)
  await table.screenshot({ path: info.outputPath('table.png') })
  const dialog = page.getByRole('dialog')
  await table.getByRole('button', { name: /Інформація про майстра/ }).click()
  await expect(dialog).toContainText('Глеб')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await table.getByText('Reuzel', { exact: false }).first().click()
  await expect(dialog.locator('img')).toHaveCount(2)
  await expect(dialog.getByRole('link')).toHaveAttribute('href', '/products/1')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await table.getByLabel('Деталі продажу #70').click()
  await expect(dialog).toContainText('Готовий')
  await expect(dialog).toContainText('Звірку в адмінці виконав — Адміністратор #18')
  await expect(dialog).toContainText('Виконавець — Працівник #23')
  await expect(dialog).toContainText('Помилкова покупка')
  await expect(dialog.locator('time')).toHaveText(['09.12.26, 11:00', '10.12.26, 11:30'])
  await expect(dialog.getByText('Відкрити чек')).toHaveCount(0)
  expect(mono).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await table.getByLabel('Деталі продажу #71').click()
  await expect(dialog.getByText('Відкрити чек')).toBeVisible()
  await dialog.screenshot({ path: info.outputPath('details.png'), animations: 'disabled' })
  await dialog.getByText('Відкрити чек').click()
  await expect.poll(() => mono).toEqual(['/api/v1/backoffice/master-mono/orders/71', '/api/v1/backoffice/master-mono/orders/71/receipt/pdf'])
})
