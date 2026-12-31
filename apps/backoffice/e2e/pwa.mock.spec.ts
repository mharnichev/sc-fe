import { expect, test, type Page } from '@playwright/test'
const actor = { id: 51, email: 'master@example.test', full_name: 'Fixture Master', role: 'barber', master_id: 7, is_active: true, is_superuser: false }
const sessionCookieName = '__Host-sc-backoffice'
const sessionCookieValue = 'p'.repeat(43)
const fixtureCookie = `${sessionCookieName}=${sessionCookieValue}`
const fixturePassword = 'fixture-password'
const sessionGeneration = 'a'.repeat(32)

function sessionMetadata() {
  const now = Date.now()
  const expires = new Date(now + 60 * 60_000).toISOString()
  return {
    next_step: 'authenticated',
    session_generation: sessionGeneration,
    server_time: new Date(now).toISOString(),
    access_expires_at: new Date(now + 4 * 60_000).toISOString(),
    idle_expires_at: expires,
    absolute_expires_at: expires,
  }
}

async function fixture(page: Page, fullName: string | null = actor.full_name) {
  const mutations: string[] = []
  const webkit = page.context().browser()?.browserType().name() === 'webkit'
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()
    // WebKit sends Secure cookies over HTTPS but omits Cookie from intercepted request metadata.
    const hasSession = webkit
      ? (await page.context().cookies(request.url())).some(cookie =>
          cookie.name === sessionCookieName && cookie.value === sessionCookieValue
          && cookie.secure && cookie.httpOnly && cookie.sameSite === 'Lax')
      : (await request.headerValue('cookie'))?.split(/;\s*/).includes(fixtureCookie)
    const unauthorized = () => route.fulfill({ status: 401, json: { detail: 'Fixture session required' } })
    if (path === '/api/v1/backoffice/auth/session' && method === 'POST') {
      if (await request.headerValue('origin') !== url.origin) return route.fulfill({ status: 403 })
      expect(request.postDataJSON()).toEqual({ username: actor.email, password: fixturePassword })
      return route.fulfill({
        headers: { 'set-cookie': `${fixtureCookie}; Path=/; Secure; HttpOnly; SameSite=Lax`, 'cache-control': 'no-store, private' },
        json: sessionMetadata(),
      })
    }
    if (path === '/api/v1/backoffice/auth/session/renew' && method === 'POST') {
      if (await request.headerValue('origin') !== url.origin) return route.fulfill({ status: 403 })
      if (!hasSession) return unauthorized()
      if (await request.headerValue('x-expected-principal') !== `admin:${actor.id}`) return route.fulfill({ status: 409 })
      expect(request.postDataJSON()).toEqual({ recent_user_activity: expect.any(Boolean) })
      return route.fulfill({ headers: { 'cache-control': 'no-store, private' }, json: sessionMetadata() })
    }
    if (method !== 'GET') {
      mutations.push(path)
      return route.fulfill({ status: 503, json: { detail: 'Fixture connection failure' } })
    }
    if (!hasSession) return unauthorized()
    if (path === '/api/v1/backoffice/auth/me') return route.fulfill({ headers: { 'x-session-generation': sessionGeneration }, json: { ...actor, full_name: fullName } })
    if (path.endsWith('/masters')) return route.fulfill({ json: [{ id: 7, admin_user_id: 51, name: 'Fixture Master', first_name: 'Fixture', last_name: 'Master', is_active: true, services: [] }] })
    if (/\/services|\/time-blocks|\/availability|\/bookings/.test(path)) return route.fulfill({ json: [] })
    return route.fulfill({ json: { items: [], total: 0 } })
  })
  return mutations
}
const install = (page: Page) => page.getByRole('button', { name: 'Додати на головний екран', exact: true })

async function signInToCalendar(page: Page) {
  await page.goto('/login?redirect=/bookings')
  await page.getByLabel('Email', { exact: true }).fill(actor.email)
  await page.getByLabel('Пароль', { exact: true }).fill(fixturePassword)
  await page.getByRole('button', { name: 'Увійти в backoffice' }).click()
  await expect(page).toHaveURL(url => url.pathname === '/bookings')
}

test('manifest, metadata and real square PNG icons; no service worker', async ({ page, request }) => {
  await fixture(page)
  await page.goto('/login')
  const manifest = await request.get('/manifest.webmanifest')
  expect(manifest.ok()).toBeTruthy()
  const data = await manifest.json()
  expect(data).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone', name: 'Soul Cuts Backoffice' })
  for (const [url, size] of [['/icons/apple-touch-icon.png?v=af9b93e44fcf', 180], ['/icons/icon-192.png?v=0ee94bef73eb', 192], ['/icons/icon-512.png?v=649f658cda27', 512]] as const) {
    const response = await request.get(url), png = await response.body()
    expect(response.headers()['content-type']).toContain('image/png')
    expect(png.readUInt32BE(16)).toBe(size); expect(png.readUInt32BE(20)).toBe(size)
  }
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('viewport-fit=cover')
  expect(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')).toBe('/icons/apple-touch-icon.png?v=af9b93e44fcf')
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
})

test('help is manual, localized, repeatable, responsive and hidden on desktop', async ({ page }, info) => {
  await fixture(page)
  await page.goto('/login')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  if (info.project.name === 'desktop') { await expect(install(page)).toHaveCount(0); return }
  for (let i = 0; i < 3; i++) {
    await install(page).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText(/Відкрити як вебпрограму/)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveJSProperty('scrollWidth', await page.getByRole('dialog').evaluate(el => el.clientWidth))
    if (i === 0) {
      await page.screenshot({ path: `/tmp/backoffice-pwa-help-${info.project.name}-uk.png` })
      await page.getByRole('button', { name: 'English', exact: true }).click()
      await expect(page.getByText(/Enable Open as Web App/)).toBeVisible()
      await page.screenshot({ path: `/tmp/backoffice-pwa-help-${info.project.name}-en.png` })
      await page.getByRole('button', { name: 'Українська', exact: true }).click()
    }
    await page.getByRole('button', { name: 'Закрити', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => document.body.style.position)).toBe('')
  }
  await page.getByLabel('Email', { exact: true }).fill('fixture@example.test')
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused()
  await page.setViewportSize({ width: 390, height: 420 })
  await install(page).click()
  await page.getByRole('button', { name: 'Закрити', exact: true }).click()
  await expect(page.getByRole('button', { name: /світлу тему/i })).toHaveCount(0)
  await install(page).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await page.screenshot({ path: `/tmp/backoffice-pwa-help-${info.project.name}-dark.png` })
})

test('installed mode suppresses help; offline banner recovers without mutations', async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }))
  const mutations = await fixture(page)
  await signInToCalendar(page)
  await expect(install(page)).toHaveCount(0)
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('.booking-calendar-grid')).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('alert')).toContainText('Offline')
  await context.setOffline(false)
  await expect(page.getByRole('alert')).toContainText('Back online')
  await page.getByRole('button', { name: 'Закрити / Dismiss' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.goto('/my-services')
  await expect(page.getByRole('heading', { name: 'Мої послуги', exact: true })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/bookings$/)
  await expect(page.locator('.booking-calendar-grid')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(/\/my-services$/)
  expect(mutations).toEqual([])
})


test('calendar help, landscape menu and display-mode detection', async ({ page }, info) => {
  await fixture(page)
  await signInToCalendar(page)
  await expect(page.locator('.booking-calendar-grid')).toBeVisible()
  if (info.project.name === 'desktop') return
  await expect(install(page)).toHaveCount(0)
  const menu = page.getByRole('button', { name: 'Відкрити меню', exact: true })
  await menu.click()
  const navigation = page.getByRole('dialog', { name: 'Навігація', exact: true })
  await expect(navigation.getByRole('button', { name: 'Вийти', exact: true })).toBeVisible()
  await navigation.getByRole('button', { name: 'Додати на головний екран', exact: true }).click()
  await page.getByRole('button', { name: 'Закрити', exact: true }).click()
  await expect(navigation).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(navigation).toBeVisible()
  await navigation.getByRole('button', { name: 'Закрити меню', exact: true }).click()
  await expect(navigation).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = query => {
      const result = original(query)
      if (query === '(display-mode: standalone)') Object.defineProperty(result, 'matches', { value: true })
      return result
    }
  })
  await page.reload()
  await menu.click()
  await expect(navigation).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Додати на головний екран', exact: true })).toHaveCount(0)
})

for (const avatar of ['working', 'broken', 'missing', 'unlisted']) {
  test(`release profile smoke: ${avatar} avatar and nested focus`, async ({ page }, info) => {
    test.skip(info.project.name === 'desktop', 'Mobile navigation is tested on Chromium and WebKit.')
    await page.setViewportSize({ width: 390, height: 844 })
    await fixture(page, avatar === 'unlisted' ? null : actor.full_name)
    await page.route('**/api/v1/public/masters', route => route.fulfill({ json: avatar === 'unlisted' ? [] : [{
      id: 7, admin_user_id: 51, first_name_uk: 'Андрій', last_name_uk: 'Тест', position_uk: avatar === 'missing' ? null : 'Старший майстер',
      is_active: false, is_online_booking_enabled: false, avatar_url: avatar === 'missing' ? null : '/fixture-profile.svg',
    }] }))
    await page.route('**/fixture-profile.svg', route => avatar === 'broken' ? route.fulfill({ status: 404 })
      : route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'}))
    await signInToCalendar(page)
    const trigger = page.getByRole('button', { name: 'Відкрити меню', exact: true })
    await trigger.click()
    const menu = page.getByRole('dialog', { name: 'Навігація' })
    const profile = menu.getByText(avatar === 'unlisted' ? actor.email : 'Fixture Master', { exact: true }).locator('../..')
    await expect(profile.getByText(avatar === 'missing' || avatar === 'unlisted' ? 'Майстер' : 'Старший майстер', { exact: true })).toBeVisible()
    if (avatar === 'working') {
      await expect.poll(() => profile.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    } else {
      await expect(profile.locator('img')).toHaveCount(0)
      await expect(profile.locator('svg')).toBeVisible()
    }
    const helpTrigger = menu.getByRole('button', { name: 'Додати на головний екран' })
    await helpTrigger.click()
    const help = page.getByRole('dialog', { name: 'Soul Cuts на iPhone / iPad' })
    await expect(help.getByRole('button', { name: 'Закрити', exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(help.getByRole('button', { name: 'English', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(help.getByRole('button', { name: 'Закрити', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(help).toBeHidden()
    await expect(menu).toBeVisible()
    await expect(helpTrigger).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
    await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('')
  })
}

test('startup and navigation stay dark with a legacy light preference', async ({ page }) => {
  await fixture(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() => localStorage.setItem('soulcuts-backoffice-theme', 'light'))
  const response = await page.goto('/login')
  expect(await response!.text()).toContain('bo-startup__logo')
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
  await expect(page.locator('.login-card')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
  await expect(page.locator('.login-card input').first()).toHaveCSS('color-scheme', 'dark')
  await expect(page.locator('.login-theme-toggle')).toHaveCount(0)
  await signInToCalendar(page)
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await expect(page.locator('.theme-toggle-button, .bo-startup')).toHaveCount(0)
})
