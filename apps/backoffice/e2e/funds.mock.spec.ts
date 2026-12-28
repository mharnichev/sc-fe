import { expect, test } from '@playwright/test'

test('owner investment stays separate from sales, confirmed charges are read-only', async ({ page }) => {
  test.setTimeout(90000)
  const user = { id: 1, email: 'admin.generated@example.com', role: 'admin', is_active: true, is_superuser: true, master_id: null }
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture', user })), user)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date())
  const item = { key: 'reward/13', label: 'Винагорода · Тест · №13', amount: 800, day: today, currency: 'UAH', order_id: 13 }
  const entry = { id: 'capital', description: 'Власні кошти', entry_date: today, created_at: new Date().toISOString(), author_email: user.email, kind: 'income', capital: true, amount_minor: 10000 }
  let recorded = false
  await page.route('**/api/v1/**', route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (path.endsWith('/expenses/paid')) {
      expect(req.postDataJSON()).toEqual({ key: item.key, amount: 800, day: today, paid: today })
      recorded = true
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/expenses')) return route.fulfill({ json: { items: recorded ? [] : [item, { ...item, key: 'plan/2/test', label: 'HOSTiQ', order_id: null, scheduled: true }], plans: [], external_rewards: false } })
    if (path.endsWith('/entries')) return route.fulfill({ json: recorded ? [entry,
      { ...entry, id: 'expense', kind: 'expense', amount_minor: 800, automatic: true, capital: false, description: item.label, order_id: 13 }] : [entry] })
    return route.fulfill({ json: [] })
  })
  await page.goto('/general-balance', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Власні кошти')).toBeVisible({ timeout: 60000 })
  await expect(page.getByText(/Внески мінус повернення капіталу/)).toContainText('100,00')
  await expect(page.locator('dl').getByText('Доходи', { exact: true }).locator('..')).toContainText('0,00')
  await page.getByText(/Виплати й підписки/).click()
  await expect(page.getByRole('button', { name: 'Уточнити суму' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Уточнити суму' })).toBeVisible()
  await page.getByRole('button', { name: 'Уже оплачено' }).click()
  await page.getByRole('button', { name: 'Записати витрату' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Записати витрату' }).click()
  await expect(page.locator('tbody a[href="/orders/13"]')).toBeVisible()
  await expect(page.locator('dl').getByText('Зміна грошей').locator('..')).toContainText('92,00')
  await expect(page.getByRole('button', { name: 'Редагувати запис' })).toHaveCount(1)
})
