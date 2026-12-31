import { expect, test, type Page } from '@playwright/test'
import type { AdminTelegramState } from '../types/adminTelegram'

const initial: AdminTelegramState = { available: true, eligible: true, connected: false, new_orders: false, pending: null, expires_at: null }
// Admin display role plus master_id is intentional: both roles can share a person.
const user = { id: 41, email: 'admin@example.test', role: 'admin', master_id: 7, is_active: true, is_superuser: true, totp_enabled: false }
async function fixture(page: Page, start: Partial<AdminTelegramState> = {}) {
  let state = { ...initial, ...start }
  let currentUser = { ...user }
  let releaseLink: (() => void) | null = null
  let heldLink: Promise<void> | null = null
  let failure = 0
  let linkOverride: string | null = null
  let consumeImmediately = false
  const writes: { method: string, path: string, body: unknown, principal: string | undefined }[] = []
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path.endsWith('/auth/me')) return route.fulfill({ json: currentUser })
    if (path.endsWith('/auth/session/renew')) {
      if (currentUser.id !== user.id) return route.fulfill({ status: 409, json: { detail: 'principal_context_changed' } })
      const now = Date.now()
      return route.fulfill({ json: { session_generation: 'fixture_session', server_time: new Date(now).toISOString(), access_expires_at: new Date(now + 240000).toISOString(), idle_expires_at: new Date(now + 3600000).toISOString(), absolute_expires_at: new Date(now + 7200000).toISOString() } })
    }
    if (path.includes('/admin-telegram')) {
      if (req.method() !== 'GET') writes.push({ method: req.method(), path, body: req.postData() ? req.postDataJSON() : null, principal: req.headers()['x-expected-principal'] })
      if (req.method() === 'GET' && path.endsWith('/me') && failure) return route.fulfill({ status: failure, json: {} })
      if (path.endsWith('/users')) return route.fulfill({ json: [{ admin_id: 41, connected: true, new_orders: true }] })
      if (path.endsWith('/link')) {
        if (heldLink) await heldLink
        state = { ...state, pending: consumeImmediately ? 'confirm' : 'start', expires_at: new Date(Date.now() + 240000).toISOString() }
        return route.fulfill({ json: { connect_link: linkOverride ?? `https://t.me/SoulCutsFixtureBot?start=a_${'X'.repeat(32)}`, expires_at: state.expires_at } })
      }
      if (path.endsWith('/confirm')) state = { ...state, connected: true, new_orders: false, pending: null, expires_at: null }
      if (req.method() === 'PATCH') state.new_orders = req.postDataJSON().new_orders
      if (req.method() === 'DELETE') state = { ...initial }
      return route.fulfill({ json: state })
    }
    if (path.endsWith('/admin-users')) return route.fulfill({ json: [{ ...user, totp_required: false, is_locked: false }] })
    if (path.endsWith('/unread')) return route.fulfill({ json: { unread_count: 0 } })
    return route.fulfill({ json: [] })
  })
  return { writes, holdLink: () => { heldLink = new Promise<void>(resolve => { releaseLink = resolve }) }, release: () => releaseLink?.(), switchUser: () => { currentUser = { ...user, id: 42 }; state = { ...initial, eligible: false } }, fail: (status: number) => { failure = status }, invalidLink: () => { linkOverride = 'https://evil.example.test/?start=secret' }, consume: () => { consumeImmediately = true }, setState: (next: Partial<AdminTelegramState>) => { state = { ...state, ...next } } }
}
const card = (page: Page) => page.getByRole('heading', { name: 'Telegram адміністратора', exact: true }).locator('..').locator('..').locator('..')
const shot = (page: Page, name: string) => page.screenshot({ path: `/tmp/sc-admin-telegram-${name}.png`, fullPage: true, animations: 'disabled' })

test('dual-role self consent, code string, explicit preference and disconnect; no master writes', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/settings/security')
  const panel = card(page)
  await expect(panel.getByText('Не підключено', { exact: true })).toBeVisible()
  expect(f.writes).toHaveLength(0)
  await expect(panel.getByRole('button', { name: 'Підключити Telegram', exact: true })).toBeDisabled()
  await shot(page, 'disconnected-desktop')
  await panel.getByRole('checkbox').check()
  await panel.getByRole('button', { name: 'Підключити Telegram', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Відкрити бота в Telegram' })).toBeVisible()
  expect(await page.locator('body').innerHTML()).not.toContain('start=a_')
  // No bot is opened: the transport boundary provides the verified pending state.
  f.setState({ pending: 'confirm' })
  await panel.getByRole('button', { name: 'Оновити стан' }).click()
  await expect(panel.getByText('Telegram очікує підтвердження в цьому браузері.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await shot(page, 'pending-mobile')
  await panel.getByLabel('Код із Telegram', { exact: true }).fill('00123456')
  await panel.getByRole('button', { name: 'Підтвердити мій Telegram' }).click()
  await expect(panel.getByRole('switch', { name: 'Нові замовлення з сайту' })).not.toBeChecked()
  await shot(page, 'connected-off-mobile')
  expect(f.writes.find(item => item.path.endsWith('/confirm'))?.body).toEqual({ code: '00123456' })
  await panel.getByRole('switch', { name: 'Нові замовлення з сайту' }).focus()
  await panel.getByRole('switch', { name: 'Нові замовлення з сайту' }).press('Space')
  await expect(panel.getByRole('switch')).toBeChecked()
  await page.reload()
  await expect(card(page).getByRole('switch')).toBeChecked()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await shot(page, 'connected-on-dual-role-desktop')
  await card(page).getByRole('button', { name: 'Відключити Telegram адміністратора', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Відключити Telegram адміністратора?' })
  await expect(modal).toBeVisible()
  await modal.getByRole('button', { name: 'Відключити', exact: true }).click()
  await expect(card(page).getByText('Не підключено', { exact: true })).toBeVisible()
  expect(f.writes.map(item => item.method)).toEqual(['POST', 'POST', 'PATCH', 'DELETE'])
  expect(f.writes.every(item => item.principal === 'admin:41')).toBe(true)
  expect(f.writes.every(item => item.path.includes('/admin-telegram/'))).toBe(true)
})

test('ineligible hides setup but preserves disconnect', async ({ page }) => {
  const f = await fixture(page, { eligible: false, available: false, connected: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings/security')
  await expect(card(page).getByText('Підключено', { exact: true })).toBeVisible()
  await expect(card(page).getByRole('switch')).toHaveCount(0)
  await expect(card(page).getByRole('checkbox')).toHaveCount(0)
  await expect(card(page).getByRole('button', { name: 'Відключити Telegram адміністратора', exact: true })).toBeVisible()
  await shot(page, 'ineligible-mobile')
  expect(f.writes).toHaveLength(0)
})

test('manager summary is read only and links only to own setup', async ({ page }) => {
  const f = await fixture(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/admin/users')
  const table = page.getByRole('table')
  await expect(table.getByText('Telegram адміністратора', { exact: true })).toBeVisible()
  await expect(table.getByText('Замовлення: увімкнено', { exact: true })).toBeVisible()
  await shot(page, 'manager-desktop')
  expect(f.writes).toHaveLength(0)
})

for (const status of [403, 503]) {
  test(`refresh ${status} closes setup and clears pending link until successful reconciliation`, async ({ page }) => {
    const f = await fixture(page)
    await page.goto('/settings/security')
    const panel = card(page)
    await panel.getByRole('checkbox').check()
    await panel.getByRole('button', { name: 'Підключити Telegram', exact: true }).click()
    await expect(panel.getByRole('button', { name: 'Відкрити бота в Telegram' })).toBeVisible()
    f.fail(status)
    await panel.getByRole('button', { name: 'Оновити стан' }).click()
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(panel.getByRole('checkbox')).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Скасувати підключення' })).toBeVisible()
    f.fail(0)
    await panel.getByRole('button', { name: 'Оновити стан' }).click()
    await expect(panel.getByRole('checkbox')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
    expect(f.writes).toHaveLength(1)
  })
}

test('consumed nonce immediately after link issuance drops launch button', async ({ page }) => {
  const f = await fixture(page)
  f.consume()
  await page.goto('/settings/security')
  await card(page).getByRole('checkbox').check()
  await card(page).getByRole('button', { name: 'Підключити Telegram', exact: true }).click()
  await expect(card(page).getByText('Telegram очікує підтвердження в цьому браузері.')).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
})

test('expires launch in memory and rejects untrusted launch URL', async ({ page }) => {
  const f = await fixture(page)
  await page.clock.install()
  await page.goto('/settings/security')
  await card(page).getByRole('checkbox').check()
  await card(page).getByRole('button', { name: 'Підключити Telegram', exact: true }).click()
  await expect(card(page).getByRole('button', { name: 'Відкрити бота в Telegram' })).toBeVisible()
  await page.clock.fastForward(241000)
  await expect(card(page).getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
  await expect(card(page).getByRole('alert')).toContainText('Час підключення минув')
  // Focus reconciliation uses the same refresh path and must retain the expiry reason.
  await card(page).getByRole('button', { name: 'Оновити стан' }).click()
  await expect(card(page).getByRole('alert')).toContainText('Час підключення минув')
  f.invalidLink()
  await card(page).getByRole('button', { name: 'Створити нове посилання', exact: true }).click()
  await expect(card(page).getByRole('alert')).toContainText('Посилання недоступне')
  await expect(card(page).getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
  expect(await page.locator('body').innerHTML()).not.toContain('evil.example')
})

test('in-flight link result cannot cross signed-in principal change', async ({ page }) => {
  const f = await fixture(page)
  await page.goto('/settings/security')
  await card(page).getByRole('checkbox').check()
  f.holdLink()
  await card(page).getByRole('button', { name: 'Підключити Telegram', exact: true }).click()
  await expect.poll(() => f.writes.length).toBe(1)
  f.switchUser()
  await page.evaluate(() => {
    const channel = new BroadcastChannel('soulcuts-backoffice-session-v1')
    channel.postMessage({ type: 'backoffice-session-changed' })
    channel.close()
  })
  await expect(page.getByRole('heading', { name: 'Сеанс змінився', exact: true })).toBeVisible()
  f.release()
  await page.getByRole('button', { name: 'Продовжити з поточним сеансом' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/settings/security')
  await expect(page.getByRole('heading', { name: 'Telegram адміністратора', exact: true })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Відкрити бота в Telegram' })).toHaveCount(0)
  await expect(card(page).getByRole('checkbox')).toHaveCount(0)
  expect(f.writes).toHaveLength(1)
  expect(f.writes[0]?.principal).toBe('admin:41')
  expect(await page.locator('body').innerHTML()).not.toContain('start=a_')
})
