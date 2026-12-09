import { expect, test } from '@playwright/test'

test('preliminary document recovers stale revision and prints through authenticated API', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Expected a local Backoffice base URL')
  const origin = new URL(baseURL).origin
  const cookieName = '__Host-sc-backoffice'
  const sessionToken = 'f'.repeat(43)
  const user = { id: 1, email: 'fixture@example.test', is_active: true, is_superuser: true, role: 'admin' }
  const document = { id: 21, number: 'SC-123-1', version: 1, document_kind: 'preliminary', created_at: '2026-10-17T00:00:00Z', print_url: '/api/v1/backoffice/orders/123/preliminary-documents/21/print' }
  let revision = 1
  let created = false
  const commands: Array<{ key?: string, revision: number }> = []
  let authenticatedPrint = false
  await page.context().addCookies([{
    name: cookieName, value: sessionToken, domain: new URL(origin).hostname, path: '/',
    secure: true, httpOnly: true, sameSite: 'Lax',
  }])
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (path.startsWith('/api/v1/backoffice/')) {
      const headers = await request.allHeaders()
      if (!headers.cookie?.split(/;\s*/).includes(`${cookieName}=${sessionToken}`) || headers.authorization) {
        return route.fulfill({ status: 401, json: { detail: 'Fixture browser session required' } })
      }
      if (path === '/api/v1/backoffice/auth/me' && method === 'GET') return route.fulfill({ json: user })
      if (headers['x-expected-principal'] !== `admin:${user.id}`) {
        return route.fulfill({ status: 409, json: { detail: 'principal_context_changed' } })
      }
      if (method === 'POST' && headers.origin !== origin) {
        return route.fulfill({ status: 403, json: { detail: 'Invalid request origin' } })
      }
      if (path === '/api/v1/backoffice/auth/session/renew' && method === 'POST') {
        const now = Date.now()
        const expiry = new Date(now + 60 * 60_000).toISOString()
        return route.fulfill({ json: {
          session_generation: 'a'.repeat(32),
          server_time: new Date(now).toISOString(),
          access_expires_at: new Date(now + 4 * 60_000).toISOString(),
          idle_expires_at: expiry,
          absolute_expires_at: expiry,
        } })
      }
    }
    if (method === 'GET' && (path.endsWith('/returns') || path.endsWith('/fiscal-documents'))) return route.fulfill({ json: [] })
    if (path.endsWith('/preliminary-documents') && method === 'POST') {
      commands.push({ key: request.headers()['idempotency-key'], revision: request.postDataJSON().expected_revision })
      if (commands.length === 1) {
        revision = 2
        await route.fulfill({ status: 409, json: { detail: { code: 'revision_conflict', message: 'Reload order' } } }); return
      }
      created = true
      await route.fulfill({ status: 201, json: document }); return
    }
    if (path === '/api/v1/backoffice/orders/123/preliminary-documents/21/print' && method === 'GET') {
      authenticatedPrint = true
      await route.fulfill({ contentType: 'text/html', body: '<html><body><h1>SC-123-1</h1><p>Попереднє замовлення. Не є фіскальним чеком</p></body></html>' }); return
    }
    if (path.endsWith('/backoffice/orders/123')) {
      await route.fulfill({ json: { id: 123, status: 'pending', customer_name: 'Fixture', total_amount: '100.00', subtotal_amount: '100.00', discount_amount: '0.00', revision, items: [], payment_status: 'unpaid', fulfillment_status: 'reserved', fiscal_status: 'not_requested', preliminary_documents: created ? [document] : [] } }); return
    }
    await route.fulfill({ json: { items: [], total: 0 } })
  })
  await page.goto('/orders/123')
  await page.getByText('Документи та чеки', { exact: true }).click()
  const create = page.getByRole('button', { name: 'Створити нову версію документа' })
  await expect(create).toBeVisible()
  await expect(page.getByText('Не оплачено', { exact: true })).toBeVisible()
  await create.click()
  await expect(page.getByRole('alert')).toContainText('Reload order')
  await create.click()
  const print = page.getByRole('button', { name: 'SC-123-1 · v1 · Перегляд / друк' })
  await expect(print).toBeVisible()
  expect(commands).toHaveLength(2)
  expect(commands[0]?.revision).toBe(1)
  expect(commands[1]?.revision).toBe(2)
  expect(commands[0]?.key).not.toBe(commands[1]?.key)
  const popupPromise = page.waitForEvent('popup')
  await print.click()
  const popup = await popupPromise
  await expect(popup.getByRole('heading', { name: 'SC-123-1' })).toBeVisible()
  expect(authenticatedPrint).toBe(true)
  await expect(popup.getByText('Попереднє замовлення. Не є фіскальним чеком')).toBeVisible()
})
