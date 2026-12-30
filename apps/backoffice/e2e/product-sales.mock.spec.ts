import { expect, test } from '@playwright/test'
import type { ProductSalesReport } from '../utils/productSales'

const user = { id: 1, email: 'admin.generated@example.com', role: 'admin', is_active: true, is_superuser: true, master_id: null }
const amounts = { units: 1, gross_minor: 10000, refunds_minor: 0, cost_minor: 5000, fees_minor: 130, original_fee_minor: 130, after_bank_minor: 4870, rewards_minor: 0, direct_expenses_minor: 0, contribution_minor: 4870 }
const fixture: ProductSalesReport = {
  journal_balance_minor: -37639192, purchased_minor: 663600, recovered_minor: 89300, recovered_estimated: true,
  owner_capital_minor: 82500,
  replenishment: [{ product_id: 3, name: 'Тест', units: 2, amount_minor: 14900, estimate: false }],
  as_of: '2026-12-23T10:00:00Z', total: { ...amounts, rewards_minor: 1000, units: 2, gross_minor: 20000, cost_minor: 10000, fees_minor: 260, original_fee_minor: 260, after_bank_minor: 9740, contribution_minor: 8740 },
  channels: [{ ...amounts, channel: 'shop' }, { ...amounts, channel: 'backoffice_pos', rewards_minor: 1000, contribution_minor: 3870 }],
  products: (['shop', 'backoffice_pos'] as const).map(channel => ({
    ...amounts, channel, masters: channel === 'shop' ? [] : [
      { master_id: 42, name: 'Іван Тест', avatar_url: null, amount_minor: 1000 },
    ], contribution_minor: channel === 'shop' ? 4870 : 3870, rewards_minor: channel === 'shop' ? 0 : 1000, product_id: 3, display_image_url: '/fixture-sales.svg', name: 'Шампунь для щоденного використання', reward_bps: null, issues: [],
  })),
  product_count: 2, issues: ['Немає даних про податки'], taxes_minor: null, overhead_minor: 0, net_profit_minor: null,
  stock: { units: 12, reserved: 1, cost_minor: 70000, missing_cost_units: 0, retail_minor: 120000 },
}
test('product sales combines channels, handles partial data and clears stale results', async ({ page }) => {
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture', user })), user)
  await page.route('**/fixture-sales.svg', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="green"/></svg>',
  }))
  const report = structuredClone(fixture)
  let status = 200
  const months: (string | null)[] = []
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products/3')) return route.fulfill({ json: { id: 3, sku: 'TEST-3', display_image_urls: ['/fixture-sales.svg'], stock_quantity: 7, reserved_quantity: 1 } })
    if (path.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (path.endsWith('/shop-balance/product-sales')) {
      months.push(new URL(route.request().url()).searchParams.get('month'))
      expect(route.request().method()).toBe('GET')
      return route.fulfill({ status, json: status === 200 ? report : {} })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto('/general-balance', { waitUntil: 'domcontentloaded' })
  const tab = page.getByRole('tab', { name: 'Продажі товарів' })
  await expect(tab).toBeEnabled()
  expect(months).toHaveLength(0)
  await page.getByRole('tab', { name: 'Журнал' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab).toBeFocused()
  const channels = page.getByRole('table', { name: 'Канали продажу' })
  await expect(channels).toContainText('Сайт')
  await expect(channels).toContainText('Барбершоп')
  await expect(channels).toContainText('97,40')
  await expect(page.getByText(report.issues[0]!)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Продажі та повернення за каналами' })).toBeVisible()
  await expect(page.locator('img[src$="fixture-sales.svg"]:visible').first()).toBeVisible()
  const currentMonth = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit' }).format(new Date())
  const capital = page.getByRole('article').filter({ hasText: 'Закуплено товару' })
  const available = page.getByRole('article').filter({ hasText: 'Повернулося в обіг' })
  await expect(capital).toContainText(/6\s?636,00/)
  await expect(available).toContainText('893,00')
  await expect(page.getByText(/Капітал власника/)).toContainText('825,00')
  await expect(page.getByText(/На поповнення запасів/)).toContainText('149,00')
  await expect(available).toContainText('Оцінка за накладними')
  await expect(available).toContainText('≈')
  await capital.locator('..').screenshot({ path: test.info().outputPath('turnover.png') })
  const panel = page.getByRole('form', { name: 'Фільтри продажів товарів' })
  const period = panel.getByRole('textbox', { name: 'Період продажів' })
  await period.click()
  await panel.getByRole('button', { name: /^січень$/i }).click()
  await expect(period).toHaveValue(/січень/i)
  expect(months).toEqual([currentMonth])
  await panel.getByRole('button', { name: 'Застосувати' }).click()
  await expect.poll(() => months).toEqual([currentMonth, expect.stringMatching(/^20\d{2}-01$/)])
  await page.setViewportSize({ width: 375, height: 850 })
  const trigger = page.getByTestId('base-filter-trigger')
  await expect(trigger).toHaveAttribute('data-active', 'true')
  await trigger.click()
  await panel.locator('footer').getByRole('button', { name: 'Очистити', exact: true }).press('Enter')
  await expect(period).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(period).toHaveValue(/січень/i)
  await panel.locator('footer').getByRole('button', { name: 'Очистити', exact: true }).press('Enter')
  expect(months).toHaveLength(2)
  await panel.getByRole('button', { name: 'Застосувати' }).click()
  await expect(trigger).toHaveAttribute('data-active', 'false')
  await expect(channels).toBeVisible()
  expect(months).toEqual([currentMonth, expect.stringMatching(/-01$/), null])
  report.recovered_minor = 40000
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'backoffice:inventory-balance-updated' })))
  await expect(available).toContainText('400,00')
  expect(months.at(-1)).toBeNull()
  report.recovered_minor = 89300
  for (const width of [1792, 390]) {
    await page.setViewportSize({ width, height: 850 })
    await page.getByRole('button', { name: /Шампунь/ }).last().click()
    const dialog = page.getByRole('dialog', { name: /Шампунь/ })
    await expect(dialog).toContainText('TEST-3')
    await expect(dialog.getByRole('button', { name: /Іван Тест/ })).toBeVisible()
    await expect(dialog).toContainText('10,00')
    await dialog.getByRole('button', { name: /Переглянути всі фото/ }).click()
    await expect(page.getByRole('dialog', { name: /Фото:/ })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'До картки товару' })).toBeFocused()
    await page.getByRole('button', { name: 'До картки товару' }).click()
    await expect(dialog.getByRole('button', { name: /Переглянути всі фото/ })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
  for (const width of [375, 639, 640, 767, 768, 1279, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  report.stock = { ...report.stock, known_cost_minor: 60000, cost_minor: null, missing_cost_units: 2 }
  await page.getByRole('button', { name: 'Оновити', exact: true }).click()
  await expect(page.getByText(/600,00.*10 з 12 шт/)).toBeVisible()
  await expect(capital).toContainText(/6\s?636,00/)
  await expect(available).toContainText('893,00')
  await expect(page.getByText('У товарі · 70%')).toHaveCount(0)
  report.journal_balance_minor = -5000
  await page.getByRole('button', { name: 'Оновити', exact: true }).click()
  await expect(available).toContainText('893,00')
  await expect(page.getByText(/Дефіцит за журналом/)).toHaveCount(0)
  status = 404
  await page.getByRole('button', { name: 'Оновити', exact: true }).click()
  await expect(page.getByText('Звіт про продажі ще не підключено.')).toBeVisible()
  await expect(channels).toHaveCount(0)
  status = 403
  await page.getByRole('button', { name: 'Оновити', exact: true }).click()
  await expect(tab).toBeDisabled()
})
