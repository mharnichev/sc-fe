import { findReceiptProduct, receiptSearchButton } from './support/receipt-search'
import { expect, test } from '@playwright/test'

for (const width of [390, 1440]) {
  test(`selection, inline quantity and quick add at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const user = { id: 5, email: 'booking-ci@example.org', role: 'admin', is_superuser: true, is_active: true, can_post_inventory: true }
    const photo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="teal"/></svg>')
    const product = { id: 42, name: 'Test shampoo', sku: 'PHOTO', package_size: '250 мл', purchase_unit_cost: '19.75', barcode: '123', on_hand: 4, reserved: 0, available: 4, allow_backorder: false, display_image_urls: [photo, photo + '#second'] }
    const draft = { id: 12, reason: 'Test receipt', status: 'draft', items: [], created_at: '2026-11-03T00:00:00Z', posted_at: null }
    let added: Record<string, unknown> | undefined
    await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'test', user })), user)
    await page.route('**/*', async route => {
      const request = route.request()
      if (!['fetch', 'xhr'].includes(request.resourceType())) return route.continue()
      const path = new URL(request.url()).pathname
      if (path.endsWith('/public/masters')) return route.fulfill({ json: [] })
      if (!path.includes('/backoffice/')) return route.continue()
      if (path.endsWith('/auth/me')) return route.fulfill({ json: user })
      if (path.endsWith('/receipts/12/items')) {
        added = request.postDataJSON()
        return route.fulfill({ json: { ...draft, items: [{ id: 1, ...added, allocations: [] }] } })
      }
      if (path.endsWith('/receipts/12')) return route.fulfill({ json: draft })
      if (path.endsWith('/stock')) return route.fulfill({ json: { items: [product], total: 1 } })
      if (path.endsWith('/products/42')) return route.fulfill({ json: product })
      return route.fulfill({ json: { items: [], total: 0 } })
    })
    await page.goto('/inventory/receiving?id=12')
    const finder = await findReceiptProduct(page, 'shampoo')
    await expect(finder.getByLabel('Назва або SKU')).toHaveValue('shampoo')
    await expect(finder.getByText(/Закупівля · 19,75 грн/)).toBeVisible()
    await finder.getByRole('button', { name: `Додати: ${product.name}`, exact: true }).click()
    await expect(finder).toBeHidden()
    await expect(page.getByRole('button', { name: 'Test shampoo', exact: true })).toHaveCount(1)
    await expect(page.locator('form img').first()).toBeVisible()
    await expect.poll(() => page.locator('.inventory-receipt-quantity-fields').evaluate(element => {
      const bounds = element.getBoundingClientRect()
      return bounds.top >= 0 && bounds.bottom <= window.innerHeight
    })).toBe(true)
    await expect(page.getByRole('spinbutton', { name: 'Закупівля, грн/од. (Закупівельна вартість за одиницю, грн)', exact: true })).toHaveValue('19.75')
    await page.getByLabel('Кількість', { exact: true }).fill('3')
    await page.getByLabel(/Закупівля, грн/).fill('25.50')
    const add = page.getByRole('button', { name: 'Додати до приймання' })
    await expect(add).toContainText('76,50')
    await add.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(receiptSearchButton(page)).toBeFocused()
    const items = width < 768 ? page.locator('div[aria-label="Позиції приймання"]') : page.getByRole('table', { name: 'Позиції приймання', exact: true })
    await expect(items.getByText('Test shampoo', { exact: true })).toBeVisible()
    await expect(items.getByText('76,50 грн', { exact: true })).toBeVisible()
    await expect(items.locator('img').first()).toBeVisible()
    await items.getByRole('button', { name: 'Test shampoo', exact: true }).click()
    await expect(page.getByRole('dialog', { name: /Test shampoo/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await items.screenshot({ path: `/tmp/inventory-items-${width}.png`, animations: 'disabled' })
    expect(added).toMatchObject({ product_id: 42, quantity: 3, purchase_unit_cost: '25.50' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
