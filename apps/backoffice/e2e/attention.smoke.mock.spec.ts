import { expect, test, type Page } from '@playwright/test'
import type { AttentionEvent, AttentionKind } from '../types/attention'

const admin = { id: 41, email: 'admin@example.test', full_name: 'Fixture Admin', role: 'admin', master_id: null, is_active: true, is_superuser: true }
const master = { id: 42, email: 'master@example.test', full_name: 'Fixture Master', role: 'master', master_id: 7, is_active: true, is_superuser: false }
const adminItems = [
  { id: 33, kind: 'feedback', priority: 'high', created_at: '2026-01-05T09:00:00Z', target: 'feedback', entity_id: 71, unread: true, read_at: null, state: 'new', assigned_to: null },
  { id: 32, kind: 'order_created', priority: 'high', created_at: '2026-01-05T08:00:00Z', target: 'order', entity_id: 102, unread: false, read_at: '2026-01-05T08:01:00Z', state: 'new', assigned_to: null },
  { id: 31, kind: 'fiscal_unknown', priority: 'critical', created_at: '2026-01-05T07:00:00Z', target: 'order', entity_id: 103, unread: true, read_at: null, state: 'in_work', assigned_to: 41 },
]
const masterItems = [
  { id: 51, kind: 'booking_rescheduled', created_at: '2026-01-05T09:00:00Z', target: 'booking', entity_id: 108, unread: true, read_at: null },
  { id: 50, kind: 'booking_cancelled', created_at: '2026-01-04T09:00:00Z', target: 'booking', entity_id: 107, unread: false, read_at: '2026-01-04T10:00:00Z' },
]

const allAdminKinds: AttentionKind[] = [
  'order_created', 'order_paid', 'order_cancelled', 'feedback', 'master_verified', 'overdue',
  'payment_without_sale', 'refund_stale', 'payment_resolution_pending', 'financial_exception',
  'fiscal_unknown', 'fiscal_stale', 'payment_stale', 'tracking_stale', 'np_return_pending', 'delivery_attention',
]
const allMasterKinds: AttentionKind[] = ['booking_confirmed', 'booking_rescheduled', 'booking_cancelled']
const variants = (kinds: AttentionKind[]): AttentionEvent[] => kinds.map((kind, index) => ({
  id: 300 - index, kind, target: kind.startsWith('booking_') ? 'booking' : kind === 'feedback' ? 'feedback' : kind === 'master_verified' ? 'master' : 'order',
  entity_id: 200 + index, created_at: new Date(Date.UTC(2026, 0, 5, 12, 0) - index * 60_000).toISOString(),
  unread: index % 2 === 0, read_at: index % 2 === 0 ? null : '2026-01-05T12:01:00Z',
  ...(!kind.startsWith('booking_') ? { priority: index === 10 ? 'critical' as const : 'high' as const, state: index % 3 === 0 ? 'new' as const : index % 3 === 1 ? 'in_work' as const : 'resolved' as const } : {}),
}))

async function fixture(page: Page, initialUser: typeof admin | typeof master = admin, allKinds = false) {
  let user = { ...initialUser }
  const items: Record<number, any[]> = { 41: allKinds ? variants(allAdminKinds) : structuredClone(adminItems), 42: allKinds ? variants(allMasterKinds) : structuredClone(masterItems) }
  const writes: { path: string, body: any, principal: string | null }[] = []
  const reads: string[] = []
  let reply: string | null = null
  let failRead = false
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path.endsWith('/backoffice/auth/me')) return route.fulfill({ json: user })
    if (path.includes('/backoffice/attention')) {
      reads.push(`${request.method()} ${path}`)
      if (path.includes('/feedback/71')) {
        if (!user.is_superuser) return route.fulfill({ status: 403, json: {} })
        if (request.method() === 'POST') {
          writes.push({ path, body: request.postDataJSON(), principal: await request.headerValue('x-expected-principal') })
          reply = request.postDataJSON().text
          return route.fulfill({ status: 202, json: { ok: true } })
        }
        return route.fulfill({ json: { id: 71, name: 'Synthetic Customer', email: null, phone: null, topic: 'delivery', text: 'Synthetic fixture: please clarify delivery status.', order_id: null, reply,
          deliveries: reply ? [{ purpose: 'reply', status: 'queued', attempts: 0 }] : [{ purpose: 'ack', status: 'failed', attempts: 2 }] } })
      }
      const isMasterPath = path.includes('/attention/master/')
      if (isMasterPath === user.is_superuser) return route.fulfill({ status: 403, json: {} })
      if (path.endsWith('/unread')) return route.fulfill({ json: { unread_count: (items[user.id] ?? []).filter(item => item.unread).length } })
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON()
        writes.push({ path, body, principal: await request.headerValue('x-expected-principal') })
        if (failRead && 'unread' in body) return route.fulfill({ status: 503, json: {} })
        const item = (items[user.id] ?? []).find(item => item.id === Number(path.split('/').at(-1)))
        if (!item) return route.fulfill({ status: 404, json: {} })
        Object.assign(item, body)
        return route.fulfill({ json: { ok: true } })
      }
      if (path.endsWith('/events')) {
        const unread = url.searchParams.get('unread')
        const list = (items[user.id] ?? []).filter(item => unread == null || item.unread === (unread === 'true'))
        // An accidentally mixed DTO must still never show an admin event to a master.
        return route.fulfill({ json: { items: user.is_superuser ? list : [...list, adminItems[0]], next_before: null } })
      }
    }
    if (path.endsWith('/masters/me/bookings/108')) return route.fulfill({ json: { id: 108, master_id: 7, customer_name: 'Synthetic booking fixture', status: 'confirmed', start_at: '2026-01-06T09:00:00Z', end_at: '2026-01-06T09:30:00Z', services: [], total_amount: '400.00', created_at: '2026-01-05T09:00:00Z' } })
    return route.fulfill({ json: [] })
  })
  return { writes, reads, items, switchUser: () => { user = { ...master } }, failRead: () => { failRead = true } }
}
const bell = (page: Page) => page.getByRole('button', { name: /^Внутрішні сповіщення:/ })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Внутрішні сповіщення', exact: true })
const screenshot = async (page: Page, name: string) => {
  await expect(page.locator('.base-modal-enter-active, .base-modal-leave-active')).toHaveCount(0)
  const backdrop = page.locator('.base-modal__backdrop:visible').last()
  if (await backdrop.count()) await expect(backdrop).toHaveCSS('opacity', '1')
  if (await dialog(page).count()) {
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page).getByRole('tabpanel')).toHaveAttribute('aria-busy', 'false')
  }
  await page.screenshot({ path: `/tmp/sc-attention-${name}.png`, fullPage: false, animations: 'disabled' })
}

test('admin bell GET-only, explicit read, history, shared resolution independence and refresh', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/settings/security')
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 2 непрочитаних')
  await screenshot(page, 'admin-desktop-bell')
  await bell(page).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByText('Нове звернення клієнта', { exact: false })).toBeVisible()
  expect(f.writes).toHaveLength(0)
  await expect(dialog(page).locator('.base-notice--danger')).toHaveCount(1)
  await expect(dialog(page).locator('.base-notice--warning')).toHaveCount(1)
  await screenshot(page, 'admin-desktop-new')
  await dialog(page).getByRole('tab', { name: 'Усі', exact: true }).click()
  await expect(dialog(page).getByText('Нове замовлення з сайту', { exact: false })).toBeVisible()
  await screenshot(page, 'admin-desktop-all')
  await dialog(page).getByRole('button', { name: /Нове звернення клієнта/ }).click()
  await expect(page).toHaveURL(/\/attention\/feedback\/71$/)
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 1 непрочитаних')
  expect(f.writes[0]).toMatchObject({ body: { unread: false }, principal: 'admin:41' })
  expect(f.items[41]?.find(item => item.id === 33)?.state).toBe('new')
  await page.reload()
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 1 непрочитаних')
  await bell(page).click()
  await dialog(page).getByRole('tab', { name: 'Переглянуті', exact: true }).click()
  await expect(dialog(page).getByRole('button', { name: /Нове звернення клієнта/ })).toBeVisible()
  await screenshot(page, 'admin-desktop-viewed')
  await dialog(page).getByRole('button', { name: /Нове звернення клієнта/ }).click()
  expect(f.writes.filter(write => 'unread' in write.body)).toHaveLength(1)
  await bell(page).click()
  await dialog(page).getByRole('tab', { name: 'Переглянуті', exact: true }).click()
  await dialog(page).getByRole('button', { name: 'Взяти в роботу', exact: true }).first().click()
  await expect.poll(() => f.writes.filter(write => 'state' in write.body).length).toBe(1)
  expect(f.writes.at(-1)?.body).toEqual({ state: 'in_work' })
  expect(f.writes.filter(write => 'unread' in write.body)).toHaveLength(1)
})

test('mobile master sees only own safe booking events; keyboard opens and does not mark on open', async ({ page }) => {
  const f = await fixture(page, master)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings/security')
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 1 непрочитаних')
  await screenshot(page, 'master-mobile-bell')
  await bell(page).focus()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: /Ваше бронювання перенесено/ })).toBeVisible()
  await expect(dialog(page).getByText('Нове звернення клієнта', { exact: false })).toHaveCount(0)
  expect(f.writes).toHaveLength(0)
  await expect(dialog(page).locator('.base-notice--warning')).toHaveCount(1)
  await screenshot(page, 'master-mobile-new')
  await dialog(page).getByRole('tab', { name: 'Усі', exact: true }).click()
  await expect(dialog(page).getByRole('button', { name: /Ваше бронювання скасовано/ })).toBeVisible()
  await screenshot(page, 'master-mobile-all')
  for (const label of ['Нові', 'Переглянуті', 'Усі']) {
    const box = await dialog(page).getByRole('tab', { name: label, exact: true }).boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await screenshot(page, 'master-desktop-all')
  const booking = dialog(page).getByRole('button', { name: /Ваше бронювання перенесено/ })
  await booking.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => f.writes.length).toBe(1)
  expect(f.writes[0]).toMatchObject({ path: '/api/v1/backoffice/attention/master/events/51', body: { unread: false }, principal: 'admin:42' })
  await expect(page.getByRole('heading', { name: '#108 · Synthetic booking fixture', exact: true })).toBeVisible()
  await screenshot(page, 'master-booking-detail')
  await page.goto('/attention/feedback/71')
  await expect(page).not.toHaveURL(/\/attention\/feedback\/71$/)
  expect(f.reads.some(path => path === 'GET /api/v1/backoffice/attention/feedback/71')).toBe(false)
})

test('failed read stays unread; account switch clears old items; feedback reply reflects accepted vs delivered', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/attention/feedback/71')
  await expect(page.getByRole('heading', { name: 'Звернення клієнта', exact: true })).toBeVisible()
  await expect(page.getByText('Помилка надсилання', { exact: true })).toBeVisible()
  await page.getByLabel('Текст відповіді', { exact: true }).fill('Synthetic fixture reply only.')
  await page.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click()
  await expect(page.getByText('Відповідь прийнята до надсилання. Це не підтвердження доставки.', { exact: true })).toBeVisible()
  await expect(page.getByText('У черзі', { exact: true })).toBeVisible()
  await screenshot(page, 'feedback-mobile-reply-queued')
  expect(f.writes[0]).toMatchObject({ body: { text: 'Synthetic fixture reply only.' }, principal: 'admin:41' })
  f.failRead()
  await bell(page).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: /Нове звернення клієнта/ })).toBeVisible()
  await screenshot(page, 'admin-mobile-new')
  await dialog(page).getByRole('button', { name: /Нове звернення клієнта/ }).click()
  await expect(dialog(page).getByText('Не вдалося позначити сповіщення переглянутим.', { exact: false })).toBeVisible()
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 2 непрочитаних')
  f.switchUser()
  await page.goto('/settings/security')
  await page.reload()
  await expect(bell(page)).toHaveAccessibleName('Внутрішні сповіщення: 1 непрочитаних')
  await bell(page).click()
  await expect(dialog(page).getByRole('button', { name: /Ваше бронювання перенесено/ })).toBeVisible()
  await expect(dialog(page).getByText('Нове звернення клієнта', { exact: false })).toHaveCount(0)
})


for (const [role, user, kinds] of [['admin', admin, allAdminKinds], ['master', master, allMasterKinds]] as const) {
  for (const width of [390, 1440]) {
    test(`${role} all notification kinds, unread gradient and viewed history at ${width}px`, async ({ page }) => {
      const f = await fixture(page, user, true)
      const consoleErrors: string[] = []
      page.on('console', message => { if (message.type() === 'error' || message.text().includes('Failed to resolve component')) consoleErrors.push(message.text()) })
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
      await page.goto('/settings/security')
      await bell(page).click()
      await dialog(page).getByRole('tab', { name: 'Усі', exact: true }).click()
      await expect(dialog(page).locator('li')).toHaveCount(kinds.length)
      expect(f.writes).toHaveLength(0)
      await expect(dialog(page).locator('.base-notice--success')).toHaveCount(1)
      const unread = dialog(page).getByRole('region', { name: 'Нові', exact: true }).locator('li').first()
      const viewed = dialog(page).getByRole('region', { name: 'Переглянуті', exact: true }).locator('li').first()
      await expect(unread.locator('.base-notice')).toHaveCSS('background-image', /linear-gradient/)
      await expect(viewed.locator('.base-card')).toHaveCSS('background-image', 'none')
      await expect(unread.getByText('Нове · не переглянуто', { exact: true })).toBeVisible()
      await expect(viewed.getByText('Переглянуто', { exact: true })).toBeVisible()
      const measurements = await dialog(page).evaluate(el => ({
        width: el.getBoundingClientRect().width, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        unreadBackground: getComputedStyle(el.querySelector('.base-notice')!).backgroundImage,
        viewedBackground: getComputedStyle(el.querySelector('.base-card')!).backgroundImage,
      }))
      console.log(JSON.stringify({ role, viewport: width, ...measurements }))
      expect(measurements.scrollWidth).toBeLessThanOrEqual(measurements.clientWidth)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      for (const kind of kinds) {
        const item = f.items[user.id]!.find(item => item.kind === kind)!
        const row = dialog(page).locator('li').filter({ has: page.getByRole('button', { name: new RegExp(`#${item.entity_id} `) }) })
        await expect(row).toHaveCount(1)
        await row.scrollIntoViewIfNeeded()
        await screenshot(page, `${role}-${width}-kind-${kind}`)
      }
      expect(consoleErrors.filter(message => !message.includes('favicon'))).toEqual([])
      if (role === 'admin') {
        const registration = dialog(page).getByRole('button', { name: /Підтверджена заявка майстра/ })
        await registration.focus()
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(/\/masters\?registration=204#master-registrations$/)
        expect(f.writes).toEqual([{ path: '/api/v1/backoffice/attention/events/296', body: { unread: false }, principal: 'admin:41' }])
      }
    })
  }
}
