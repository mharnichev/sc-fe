import { expect, test } from '@playwright/test'
for (const verified of [false, true]) test(`durable feedback ${verified ? 'verified phone without email' : 'guest email retry'}`, async ({ page }) => {
  await page.clock.install()
  const submissions: { body: Record<string, unknown>, key: string | undefined }[] = []
  const consoleErrors: string[] = []
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname
    if (path.endsWith('/auth/session/renew')) {
      const now = Date.now(); return route.fulfill({ json: { session_generation: 'a'.repeat(32), server_time: new Date(now).toISOString(), access_expires_at: new Date(now + 240000).toISOString(), idle_expires_at: new Date(now + 3600000).toISOString(), absolute_expires_at: new Date(now + 3600000).toISOString() } })
    }
    if (path.endsWith('/public/customers/me')) return verified ? route.fulfill({ json: { id: 2, phone: '+380501112230', phone_verified_at: '2026-01-01T00:00:00Z', name: 'Synthetic', surname: null, email: null, birthday: null, notes: null, is_active: true } }) : route.fulfill({ status: 401, json: {} })
    if (path.endsWith('/public/feedback/email')) {
      submissions.push({ body: request.postDataJSON(), key: request.headers()['idempotency-key'] })
      return submissions.length === 1 ? route.fulfill({ status: 503, json: { detail: 'injected-secret-must-not-log' } }) : route.fulfill({ status: 202, json: { message: 'Feedback accepted' } })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto('/shop/contacts')
  await page.waitForFunction(() => {
    const root = document.querySelector('#__nuxt') as HTMLElement & { __vue_app__?: { config: { globalProperties: { $nuxt?: { isHydrating: boolean } } } } }
    return root?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false
  })
  const form = page.locator('form')
  await form.locator('input[autocomplete="name"]').fill('Synthetic')
  if (!verified) await form.locator('input[type="email"]').fill('synthetic@example.test')
  else await expect(form.getByText('Без email відповідь надійде', { exact: false })).toBeVisible()
  await form.locator('textarea').fill('Synthetic request for delivery information.')
  await form.getByRole('button', { name: 'Відправити повідомлення', exact: true }).click()
  await expect.poll(() => submissions.length).toBe(1)
  await expect(form.getByText('Не вдалося відправити повідомлення.', { exact: false })).toBeVisible()
  await page.clock.fastForward(30001)
  await expect(form.getByRole('button', { name: 'Відправити повідомлення', exact: true })).toBeEnabled()
  await form.getByRole('button', { name: 'Відправити повідомлення', exact: true }).click()
  await expect.poll(() => submissions.length).toBe(2)
  expect(submissions[0]?.key).toMatch(/^[0-9a-f-]{36}$/)
  expect(submissions[1]?.key).toBe(submissions[0]?.key)
  expect(submissions[1]?.body).toEqual(verified ? { name: 'Synthetic', phone: '+380501112230', text: 'Synthetic request for delivery information.' } : { name: 'Synthetic', email: 'synthetic@example.test', text: 'Synthetic request for delivery information.' })
  await expect(form.locator('textarea')).toHaveValue('')
  expect(consoleErrors.some(text => text.includes('injected-secret'))).toBe(false)
})
