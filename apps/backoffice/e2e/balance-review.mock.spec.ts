import { expect, test } from '@playwright/test'

test('journal holds possible duplicates and links to the original order', async ({ page }) => {
  test.setTimeout(90000)
  const user = { id: 1, email: 'admin.generated@example.com', role: 'admin', is_active: true, is_superuser: true, master_id: null }
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture', user })), user)
  let decision: boolean | null = null
  await page.route('**/api/v1/**', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.endsWith('/entries/auto/review')) {
      expect(request.postDataJSON()).toEqual({ include: true, previous: null, amount_minor: 10000 })
      decision = true
      return route.fulfill({ status: 204 })
    }
    if (url.pathname.endsWith('/entries')) {
      const entry = { kind: 'income', amount_minor: 10000, created_at: new Date().toISOString(), author_email: user.email }
      return route.fulfill({ json: [
        { ...entry, id: 'manual', description: 'Внесено вручну' },
        { ...entry, id: 'auto', description: 'Продаж №71', order_id: 71, decision, review_reason: decision ? null : 'Можливий збіг' },
      ] })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto('/general-balance', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('tbody tr')).toHaveCount(1, { timeout: 60000 })
  await expect(page.getByText('Можливий збіг')).toBeVisible()
  await page.getByRole('button', { name: 'Врахувати окремо' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Врахувати окремо' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await expect(page.locator('tbody a[href="/orders/71"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Редагувати запис' })).toHaveCount(1)
})
