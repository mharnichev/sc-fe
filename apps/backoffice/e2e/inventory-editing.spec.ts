import { receiptFinder, receiptSearchButton, scanReceiptCode } from './support/receipt-search'
import { expect, test, type Page } from '@playwright/test'

async function setup(page: Page, width: number, poster = true) {
  await page.setViewportSize({ width, height: 900 })
  const user = { id: 5, email: 'booking-ci@example.org', role: 'admin', is_superuser: poster, is_active: true, can_post_inventory: poster }
  const photo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="teal"/></svg>')
  const product = { id: 42, name: 'Shampoo 250ml', sku: 'EDIT', barcode: '42', purchase_unit_cost: '10.00', package_size: '250 мл', stock_quantity: 5, reserved_quantity: 0, available_quantity: 5, allow_backorder: false, display_image_urls: [photo] }
  const line = { id: 8, product_id: 42, barcode: '42', quantity: 5, purchase_unit_cost: '10.00', batch_number: null, expiration_date: null, allocations: [{ order_item_id: 90, quantity: 4 }], effective_quantity: 5, effective_purchase_unit_cost: '10.00', effective_purchase_value: '50.00', last_correction_id: null as number | null }
  const receipt = { id: 12, record_payment: false, revision: 1, status: 'draft', reason: 'Edit receipt', items: [line], created_at: '2026-11-03T00:00:00Z', posted_at: null as string | null, effective_purchase_value: '50.00' }
  const commands: Array<{ method: string, body: Record<string, any>, key: string | undefined }> = []
  const completed = new Set<string>()
  const history: Array<Record<string, unknown>> = []
  const state = { abortNext: false, conflictNext: false }
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'receipt-edit-test', user })), user)
  await page.route('**/*', async route => {
    const request = route.request()
    if (!['fetch', 'xhr'].includes(request.resourceType())) return route.continue()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/public/masters')) return route.fulfill({ json: [] })
    if (!path.includes('/backoffice/')) return route.continue()
    if (path.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (path.endsWith('/products/42')) return route.fulfill({ json: product })
    if (path.endsWith('/inventory/stock')) return route.fulfill({ json: { items: [{ ...product, on_hand: product.stock_quantity, reserved: 0, available: product.available_quantity }], total: 1 } })
    if (path.endsWith('/receipts/12/changes')) return route.fulfill({ json: { items: history, total: history.length } })
    if (path.endsWith('/receipts/12/payment')) {
      Object.assign(receipt, { record_payment: true, payment_date: request.postDataJSON().payment_date })
      receipt.revision++
      return route.fulfill({ json: receipt })
    }
    if (path.endsWith('/receipts/12/post')) {
      receipt.record_payment = request.postDataJSON()?.record_payment
      receipt.status = 'posted'; receipt.posted_at = '2026-11-03T12:00:00Z'; receipt.revision++
      product.purchase_unit_cost = receipt.items[0]?.purchase_unit_cost ?? '10.00'
      return route.fulfill({ json: receipt })
    }
    if (path.endsWith('/receipts/12/items/8') || path.endsWith('/receipts/12/items/8/corrections')) {
      const body = request.postDataJSON()
      const key = request.headers()['idempotency-key']
      commands.push({ method: request.method(), body, key })
      if (key && completed.has(key)) return route.fulfill({ json: receipt })
      if (state.conflictNext) { state.conflictNext = false; receipt.revision++; line.quantity = 7; line.effective_quantity = 7; return route.fulfill({ status: 409, json: { detail: 'Receipt revision changed' } }) }
      if (body.expected_revision !== receipt.revision) return route.fulfill({ status: 409, json: { detail: 'Receipt revision changed' } })
      if (request.method() === 'DELETE') receipt.items = []
      else if (path.endsWith('/corrections')) {
        line.effective_quantity = body.quantity; line.effective_purchase_unit_cost = body.purchase_unit_cost; line.last_correction_id = 1
        product.purchase_unit_cost = body.purchase_unit_cost
      } else {
        line.quantity = body.quantity; line.purchase_unit_cost = body.purchase_unit_cost; line.allocations = body.allocations
        line.effective_quantity = body.quantity; line.effective_purchase_unit_cost = body.purchase_unit_cost
      }
      line.effective_purchase_value = (line.effective_quantity * Number(line.effective_purchase_unit_cost)).toFixed(2)
      receipt.effective_purchase_value = receipt.items.length ? line.effective_purchase_value : '0.00'
      receipt.revision++
      if (key) completed.add(key)
      history.push({ id: receipt.revision, target_item_id: 8, actor_id: 5, operation: receipt.status === 'posted' ? 'posted_correction' : request.method() === 'DELETE' ? 'draft_delete' : 'draft_update', reason: body.reason, created_at: '2026-11-03T12:01:00Z', on_hand_delta: 0, purchase_value_delta: '0.00' })
      if (state.abortNext) { state.abortNext = false; return route.abort('failed') }
      return route.fulfill({ json: receipt })
    }
    if (path.endsWith('/receipts/12')) return route.fulfill({ json: receipt })
    return route.fulfill({ json: { items: [], total: 0 } })
  })
  await page.goto('/inventory/receiving?id=12')
  const rows = width < 768 ? page.locator('div[aria-label="Позиції приймання"]') : page.getByRole('table', { name: 'Позиції приймання' })
  await expect(rows.getByText('Shampoo 250ml', { exact: true })).toBeVisible()
  const modal = page.getByRole('dialog', { name: 'Редагування позиції приймання' })
  return { product, receipt, line, commands, state, rows, modal }
}

test('receipt gallery closes above the mobile item editor', async ({ page }) => {
  const { rows, modal } = await setup(page, 390)
  await rows.getByRole('button', { name: 'Редагувати', exact: true }).click()
  await expect(modal.getByRole('heading')).toBeInViewport()
  await modal.getByRole('button', { name: /Переглянути всі фото/ }).click()
  const gallery = page.getByRole('dialog', { name: 'Фото: Shampoo 250ml' })
  await expect(gallery.getByRole('heading')).toBeInViewport()
  await gallery.getByRole('button', { name: 'Закрити', exact: true }).click()
  await expect(gallery).toBeHidden()
  await modal.locator('header').getByRole('button', { name: 'Закрити', exact: true }).click()
  await expect(modal).toBeHidden()
})

for (const width of [390, 1440]) {
  test(`edit allocations, post cost, correct and remove draft at ${width}px`, async ({ page }) => {
    const s = await setup(page, width)
    const productSearch = receiptSearchButton(page)
    await expect(productSearch).toBeVisible()
    const edit = s.rows.getByRole('button', { name: 'Редагувати', exact: true })
    await expect(edit).toHaveClass(/base-button--info/)
    await expect(edit.locator('svg[aria-hidden="true"]')).toBeVisible()
    await edit.focus()
    await expect(edit).toBeFocused()
    await edit.press('Enter')
    await expect(s.modal.getByRole('button', { name: 'Видалити позицію' })).toHaveClass(/base-button--danger-outline/)
    await s.modal.getByLabel('Кількість, од.', { exact: true }).fill('3')
    await s.modal.getByLabel('Собівартість за одиницю, грн', { exact: true }).fill('12,50')
    await s.modal.getByLabel('Позиція замовлення #90', { exact: true }).fill('0')
    await s.modal.getByRole('button', { name: 'Зберегти зміни', exact: true }).click()
    await expect(s.modal).toBeHidden()
    expect(s.commands[0]?.body).toMatchObject({ quantity: 3, purchase_unit_cost: '12.50', expected_revision: 1, allocations: [] })
    expect(s.product.purchase_unit_cost).toBe('10.00')
    await page.getByRole('button', { name: 'Прийняти товари', exact: true }).click()
    await page.getByRole('button', { name: 'Провести', exact: true }).click()
    const correct = s.rows.getByRole('button', { name: 'Коригувати', exact: true })
    await expect(correct).toHaveClass(/base-button--warning/)
    await expect(correct.locator('svg[aria-hidden="true"]')).toBeVisible()
    await expect(productSearch).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Прийняти товари', exact: true })).toHaveCount(0)
    const summary = page.getByRole('region', { name: 'Підсумок приймання' })
    await expect(summary).toContainText('37,50 грн')
    await expect(summary).toContainText('Оплату не відмічено')
    expect(s.product.purchase_unit_cost).toBe('12.50')
    await correct.click()
    await s.modal.getByLabel('Кількість, од.', { exact: true }).fill('2')
    await s.modal.getByLabel('Собівартість за одиницю, грн', { exact: true }).fill('15')
    await s.modal.getByLabel('Причина зміни', { exact: true }).fill('Помилка у накладній')
    await s.modal.getByRole('button', { name: 'Зберегти зміни', exact: true }).click()
    await expect(s.modal).toBeHidden()
    await expect(s.rows.getByText('30,00 грн', { exact: true })).toBeVisible()
    expect(s.line.quantity).toBe(3)
    expect(s.product.purchase_unit_cost).toBe('15.00')
    expect(s.commands.at(-1)?.body).not.toHaveProperty('allocations')
    await page.locator('summary').filter({ hasText: 'Історія змін' }).click()
    await expect(page.getByLabel('Історія змін приймання').getByText('Помилка у накладній', { exact: true })).toBeVisible()
    await s.rows.screenshot({ path: `/tmp/inventory-corrected-${width}.png`, animations: 'disabled' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test('lost edit response restores after reload and retries same command/key without a duplicate correction', async ({ page }) => {
  const s = await setup(page, 390)
  s.state.abortNext = true
  await s.rows.getByRole('button', { name: 'Редагувати', exact: true }).click()
  await s.modal.getByLabel('Кількість, од.', { exact: true }).fill('6')
  await s.modal.getByRole('button', { name: 'Зберегти зміни', exact: true }).click()
  await expect(s.modal.getByRole('button', { name: 'Повторити запит', exact: true })).toBeVisible()
  page.on('dialog', dialog => dialog.accept())
  await page.reload()
  await expect(s.modal.getByRole('button', { name: 'Повторити запит', exact: true })).toBeVisible()
  await s.modal.getByRole('button', { name: 'Повторити запит', exact: true }).click()
  await expect(s.modal).toBeHidden()
  expect(s.commands).toHaveLength(2)
  expect(s.commands[1]).toEqual(s.commands[0])
  expect(s.receipt.revision).toBe(2)
})

test('stale revision reloads current values and draft deletion is confirmed', async ({ page }) => {
  const s = await setup(page, 1440)
  s.state.conflictNext = true
  await s.rows.getByRole('button', { name: 'Редагувати', exact: true }).click()
  await s.modal.getByRole('button', { name: 'Зберегти зміни', exact: true }).click()
  await expect(s.modal).toBeHidden()
  await s.rows.getByRole('button', { name: 'Редагувати', exact: true }).click()
  await expect(s.modal.getByLabel('Кількість, од.', { exact: true })).toHaveValue('7')
  await s.modal.getByRole('button', { name: 'Видалити позицію', exact: true }).click()
  await s.modal.getByRole('button', { name: 'Так, видалити', exact: true }).click()
  await expect(s.modal).toBeHidden()
  expect(s.commands.at(-1)?.method).toBe('DELETE')
  expect(s.commands.at(-1)?.body).toEqual({ expected_revision: 2, reason: 'Видалення помилкової позиції' })
  await expect(s.rows.getByRole('button', { name: 'Редагувати', exact: true })).toHaveCount(0)
})

test('warehouse viewer cannot edit or correct without posting permission', async ({ page }) => {
  const s = await setup(page, 390, false)
  await expect(s.rows.getByRole('button', { name: 'Редагувати', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Прийняти товари', exact: true })).toHaveCount(0)
})

test('paid receipt confirms the journal expense and draft revision', async ({ page }) => {
  await setup(page, 390)
  await page.getByRole('button', { name: 'Прийняти товари', exact: true }).click()
  const paid = page.getByRole('checkbox', { name: /Оплачено/ })
  await expect(paid).not.toBeChecked()
  await paid.check()
  await expect(page.getByText(/буде створено витрату на 50,00 грн/)).toBeVisible()
  const request = page.waitForRequest('**/receipts/12/post')
  await page.getByRole('button', { name: 'Провести', exact: true }).click()
  expect((await request).postDataJSON()).toEqual({ record_payment: true, expected_revision: 1 })
  await expect(page.getByText(/Витрата в журналі · 50,00 грн/)).toBeVisible()
})

test('record a later payment for a posted receipt without reposting stock', async ({ page }) => {
  const { receipt } = await setup(page, 390)
  receipt.status = 'posted'
  receipt.posted_at = '2025-01-01T12:00:00Z'
  await page.reload()
  const pay = page.getByRole('button', { name: 'Позначити оплаченим' })
  await pay.click()
  await expect(page.getByText(/буде створено витрату на 50,00 грн/)).toBeVisible()
  const request = page.waitForRequest('**/receipts/12/payment')
  await page.getByRole('button', { name: 'Підтвердити оплату' }).click()
  const put = await request
  expect(put.method()).toBe('PUT')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  expect(put.postDataJSON()).toEqual({ expected_revision: 1, payment_date: today })
  await expect(page.getByText(/Витрата в журналі · 50,00 грн/)).toBeVisible()
  await expect(pay).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/Витрата в журналі · 50,00 грн/)).toBeVisible()
})

test('a pending line blocks posting and the next product starts with clean batch fields', async ({ page }) => {
  const { product, receipt } = await setup(page, 390)
  await page.route('**/products/barcode/*', route => route.fulfill({
    json: route.request().url().endsWith('/42') ? product : { ...product, id: 44, name: 'Conditioner', barcode: '44', purchase_unit_cost: '37.50' },
  }))
  await page.route('**/receipts/12/items', route => {
    const body = route.request().postDataJSON()
    return route.fulfill({ json: { ...receipt, revision: 2, effective_purchase_value: '70.00', items: [
      ...receipt.items, { ...body, id: 9, allocations: [], effective_quantity: body.quantity, effective_purchase_value: '20.00', effective_purchase_unit_cost: body.purchase_unit_cost },
    ] } })
  })
  const search = receiptSearchButton(page)
  const scan = (code: string) => scanReceiptCode(page, code)
  const post = page.getByRole('button', { name: 'Прийняти товари' })
  const batchFields = page.locator('summary').filter({ hasText: 'Партія та термін' })
  const batch = page.getByLabel('Партія', { exact: true })
  const expiry = page.getByLabel('Термін придатності', { exact: true })
  const quantity = page.getByLabel('Кількість', { exact: true })
  await scan('42')
  await expect(post).toBeDisabled()
  await expect(quantity).toHaveValue('1')
  await expect(search).toBeFocused()
  const cost = page.getByLabel(/Закупівля, грн/)
  await cost.fill('11.25')
  await batchFields.click()
  await batch.fill('LOT')
  await expiry.fill('2029-01-01')
  await scan('42')
  await expect(quantity).toHaveValue('2')
  await scan('44')
  await expect(page.getByText('Спочатку додайте або скасуйте вибрану позицію.')).toBeVisible()
  await receiptFinder(page).getByRole('button', { name: 'Закрити пошук' }).click()
  await expect(receiptFinder(page)).toBeHidden()
  await expect(cost).toHaveValue('11.25')
  await expect(batch).toHaveValue('LOT')
  const request = page.waitForRequest('**/receipts/12/items')
  await page.getByRole('button', { name: 'Додати до приймання' }).click()
  expect((await request).postDataJSON()).toMatchObject({ quantity: 2, batch_number: 'LOT', expiration_date: '2029-01-01' })
  await expect(search).toBeFocused()
  await scan('44')
  await expect(quantity).toHaveValue('1')
  await expect(page.getByLabel(/Закупівля, грн/)).toHaveValue('37.5')
  await batchFields.click()
  await expect(batch).toHaveValue('')
  await expect(expiry).toHaveValue('')
  await expect(post).toBeDisabled()
  await page.getByRole('button', { name: 'Скасувати позицію' }).click()
  await expect(post).toBeEnabled()
})

test('mobile draft total stays below the items while adding a product', async ({ page }) => {
  const { rows, product } = await setup(page, 390)
  await page.route('**/products/barcode/42', route => route.fulfill({ json: product }))
  await scanReceiptCode(page, '42')
  const total = page.locator('.receipt-sticky').filter({ hasText: 'У чернетці' })
  await expect(total).toBeVisible()
  for (const width of [390, 320, 767]) {
    await page.setViewportSize({ width, height: 760 })
    const list = await rows.boundingBox()
    expect((await total.boundingBox())!.y).toBeGreaterThan(list!.y + list!.height)
    const edit = rows.getByRole('button', { name: 'Редагувати' })
    await edit.scrollIntoViewIfNeeded()
    await edit.click({ trial: true })
    await expect(page.getByRole('button', { name: 'Прийняти товари' })).toBeDisabled()
    await page.evaluate(() => window.scrollTo(0, 0))
  }
})

for (const width of [320, 390, 1440]) {
  test(`long receipt keeps the total and post button in view at ${width}px`, async ({ page }) => {
    const { receipt, line, rows } = await setup(page, width)
    receipt.items = Array.from({ length: 12 }, (_, index) => ({ ...line, id: index + 1 }))
    await page.reload()
    await expect(rows.getByText('Shampoo 250ml', { exact: true })).toHaveCount(12)
    await expect(page.getByRole('button', { name: 'Прийняти товари' })).toBeInViewport({ ratio: 1 })
    const total = page.getByText('Разом · 60 шт.')
    await expect(total).toBeInViewport()
    if (width < 768) {
      const content = page.locator('.receipt-content')
      const panel = page.locator('.receipt-sticky').filter({ has: total })
      const bounds = await content.boundingBox()
      expect(bounds!.y + bounds!.height).toBeLessThan((await panel.boundingBox())!.y)
      await content.evaluate(el => { el.scrollTop = el.scrollHeight })
      const last = rows.getByRole('button', { name: 'Редагувати' }).last()
      await expect(last).toBeInViewport({ ratio: 1 })
      await last.click({ trial: true })
      await expect(panel).toBeInViewport({ ratio: 1 })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
