import { expect, test, type Page } from '@playwright/test'

const defaultBody = 'Soul Cuts: №{order_number} відправлено. ТТН {ttn}. НП: {np_tracking_url} Статус: {order_status_url}'
const admin = { id: 41, email: 'admin@example.test', role: 'admin', master_id: null, is_active: true, is_superuser: true }
const sample = (body: string) => body.replace('{order_number}', '123456').replace('{ttn}', '00000000000000').replace('{np_tracking_url}', 'https://novaposhta.ua/tracking/?cargo_number=00000000000000').replace('{order_status_url}', `https://example.invalid/shop/status#${'X'.repeat(32)}`)

async function fixture(page: Page, superuser = true) {
  let version = 0
  let persisted = defaultBody
  let conflict = false
  const writes: { path: string; method: string; body: Record<string, unknown>; principal: string | null }[] = []
  const reads: string[] = []
  const template = () => ({ kind: 'dispatched', locale: 'uk', version, body: persisted, required: ['order_number', 'order_status_url', 'ttn', 'np_tracking_url'], preview: { sample: sample(persisted), encoding: 'UCS-2', units: 235, segments: 4, cost_uah: null } })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/backoffice/auth/session/renew')) {
      const now = Date.now()
      return route.fulfill({ json: { session_generation: 'a'.repeat(32), server_time: new Date(now).toISOString(), access_expires_at: new Date(now + 4 * 60_000).toISOString(), idle_expires_at: new Date(now + 60 * 60_000).toISOString(), absolute_expires_at: new Date(now + 60 * 60_000).toISOString() } })
    }
    if (request.method() === 'GET') reads.push(path)
    else writes.push({ path, method: request.method(), body: request.postDataJSON(), principal: await request.headerValue('x-expected-principal') })
    if (path.endsWith('/backoffice/auth/me')) return route.fulfill({ json: { ...admin, is_superuser: superuser } })
    if (path.endsWith('/backoffice/attention/unread')) return route.fulfill({ json: { unread_count: 0 } })
    if (path.endsWith('/backoffice/messaging/templates')) return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20, pages: 0 } })
    if (path.includes('/backoffice/shop-notices/')) {
      if (!superuser) return route.fulfill({ status: 403, json: {} })
      if (request.method() === 'GET') return route.fulfill({ json: [template()] })
      if (path.endsWith('/preview')) {
        const draft = request.postDataJSON()
        return route.fulfill({ json: { sample: sample(draft.body), encoding: 'UCS-2', units: 235, segments: 4, cost_uah: draft.unit_cost_uah == null ? null : 4 * draft.unit_cost_uah } })
      }
      if (conflict) return route.fulfill({ status: 409, json: { detail: 'secret-fixture-error-must-not-render' } })
      const draft = request.postDataJSON()
      if (draft.version !== version) return route.fulfill({ status: 409, json: {} })
      persisted = draft.body
      version++
      return route.fulfill({ json: template() })
    }
    return route.fulfill({ json: [] })
  })
  return { writes, reads, conflict: () => { conflict = true; version++; persisted = defaultBody + ' Оновлено.' } }
}
const editor = (page: Page) => page.locator('[aria-labelledby="shop-notice-title"]')

test('Shop SMS actual templates page: synthetic preview, explicit versioned save, draft conflict and mobile layout', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/messaging/templates')
  const panel = editor(page)
  await expect(panel.getByRole('heading', { name: 'SMS магазину', exact: true })).toBeVisible()
  const body = panel.getByLabel('Текст SMS', { exact: true })
  const save = panel.getByRole('button', { name: 'Зберегти шаблон', exact: true })
  const preview = panel.getByRole('button', { name: 'Перевірити та переглянути', exact: true })
  await expect(body).toHaveValue(defaultBody)
  await expect(save).toBeDisabled()
  expect(f.writes).toHaveLength(0)
  await body.fill('Неприпустимий текст {phone}')
  await expect(preview).toBeDisabled()
  await body.fill(defaultBody)
  await panel.getByLabel('Ціна сегмента, грн (необов’язково)', { exact: true }).fill('0.50')
  await preview.focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByText(sample(defaultBody), { exact: true })).toBeVisible()
  await expect(panel.getByText('Орієнтовна вартість: 2.00 грн', { exact: true })).toBeVisible()
  await expect(save).toBeEnabled()
  await page.screenshot({ path: '/tmp/sc-shop-sms-desktop-preview.png', fullPage: false })
  await body.fill(defaultBody + ' Дякуємо.')
  await expect(save).toBeDisabled()
  await expect(panel.getByText(sample(defaultBody), { exact: true })).toHaveCount(0)
  await preview.click()
  await save.click()
  await expect(panel.getByText('Шаблон збережено. Повідомлення не надсилалися.', { exact: true })).toBeVisible()
  const firstSave = f.writes.find(write => write.method === 'PUT')
  expect(firstSave).toMatchObject({ path: '/api/v1/backoffice/shop-notices/templates/dispatched/uk', principal: 'admin:41', body: { version: 0, body: defaultBody + ' Дякуємо.' } })
  await page.reload()
  await expect(body).toHaveValue(defaultBody + ' Дякуємо.')
  await body.fill(defaultBody + ' Мій чернетковий текст.')
  await preview.click()
  f.conflict()
  await save.click()
  await expect(panel.getByText('Шаблон змінив інший адміністратор.', { exact: false })).toBeVisible()
  await expect(body).toHaveValue(defaultBody + ' Мій чернетковий текст.')
  await expect(panel).not.toContainText('secret-fixture-error-must-not-render')
  await expect(save).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '/tmp/sc-shop-sms-mobile-conflict.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await panel.getByRole('button', { name: 'Завантажити актуальну версію', exact: true }).click()
  await expect(body).toHaveValue(defaultBody + ' Оновлено.')
  await expect(save).toBeDisabled()
  await preview.click()
  await expect(panel.getByText(sample(defaultBody + ' Оновлено.'), { exact: true })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '/tmp/sc-shop-sms-mobile-preview.png', fullPage: true })
  expect(f.writes.every(write => write.path.startsWith('/api/v1/backoffice/shop-notices/templates/'))).toBe(true)
  expect(f.reads).toContain('/api/v1/backoffice/messaging/templates')
})

test('non-superuser admin keeps existing messaging page and cannot load Shop SMS scenarios', async ({ page }) => {
  const f = await fixture(page, false)
  await page.goto('/messaging/templates')
  await expect(page.getByRole('heading', { name: 'Шаблони повідомлень', exact: true })).toBeVisible()
  await expect(editor(page)).toHaveCount(0)
  expect(f.reads.some(path => path.includes('/shop-notices/'))).toBe(false)
  expect(f.writes).toHaveLength(0)
})
