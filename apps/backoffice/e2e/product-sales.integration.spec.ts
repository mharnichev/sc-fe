import { expect, test } from '@playwright/test'
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env || {}

// Local snapshot test only. The sales endpoint and balance journal use real HTTP.
test('sales report reconciles local backend with November refund and December sale', async ({ page }) => {
  const token = env.SALES_LOCAL_TEST_TOKEN
  test.skip(!token, 'Needs the isolated, seeded local sales database')
  const user = { id: 10001, email: 'admin.generated@example.com', role: 'admin', is_active: true, is_superuser: true, master_id: null }
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture', user })), user)
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.includes('/backoffice/shop-balance/')) {
      const response = await route.fetch({
        url: 'http://127.0.0.1:55484' + url.pathname + url.search,
        headers: { Authorization: 'Bearer ' + token },
        maxRedirects: 0,
      })
      expect(response.status()).toBe(200)
      return route.fulfill({ response })
    }
    return route.fulfill({ json: [] })
  })
  await page.setViewportSize({ width: 1792, height: 1080 })
  await page.goto('/general-balance')
  await page.getByRole('tab', { name: 'Продажі товарів' }).click()
  const filters = page.getByRole('form', { name: 'Фільтри продажів товарів' })
  await filters.getByRole('button', { name: 'Очистити', exact: true }).click()
  await Promise.all([
    page.waitForResponse(response => response.url().includes('/shop-balance/product-sales') && !new URL(response.url()).searchParams.has('month')),
    filters.getByRole('button', { name: 'Застосувати' }).click(),
  ])
  const products = page.getByRole('table', { name: 'Товари за каналами' })
  await expect(products.getByRole('row').filter({ hasText: 'American Crew' })).toContainText('514,70')
  await expect(products.getByRole('row').filter({ hasText: 'Reuzel' })).toContainText('7,01')
  await expect(products.getByRole('row').filter({ hasText: 'Reuzel' })).toContainText('354,01')
  await expect(products).toContainText('Повернення комісії не підтверджено')
  await expect(page.getByText(/160,69/).first()).toBeVisible()
  await expect(page.getByText(/Без собівартості 426/)).toBeVisible()
  await expect(page.getByRole('table', { name: 'Канали продажу' })).toContainText('18,31')

  for (const width of [375, 768, 1280, 1792]) {
    await page.setViewportSize({ width, height: 1080 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  if (env.SALES_PREVIEW_PATH) {
    await page.getByRole('tabpanel').screenshot({ path: env.SALES_PREVIEW_PATH })
  }
})
