import { expect, test, type Page } from '@playwright/test'

const admin = { id: 41, email: 'admin@example.test', full_name: 'Fixture Admin', role: 'admin', master_id: null, is_active: true, is_superuser: true }
const challengeCookie = '__Host-sc-backoffice-mfa'
const challengeToken = 'm'.repeat(43)
const sessionCookie = '__Host-sc-backoffice'
const sessionToken = 's'.repeat(43)
const sessionGeneration = 'g'.repeat(32)

function authenticatedSession() {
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

async function keepRequestsLocal(page: Page) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol)
      ? route.continue()
      : route.abort()
  })
}

test('login requires TOTP before opening a protected page', async ({ page }) => {
  let sessionRequests = 0
  let totpRequests = 0
  let authenticatedUserRequests = 0
  await keepRequestsLocal(page)
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname

    if (path === '/api/v1/backoffice/auth/session' && request.method() === 'POST') {
      sessionRequests++
      expect(await request.headerValue('origin')).toBe(url.origin)
      expect(request.postDataJSON()).toEqual({ username: admin.email, password: 'LocalFixturePassword1!' })
      return route.fulfill({
        headers: {
          'set-cookie': `${challengeCookie}=${challengeToken}; Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Lax`,
          'cache-control': 'no-store, private',
        },
        json: { next_step: 'totp_code', challenge_expires_at: new Date(Date.now() + 5 * 60_000).toISOString() },
      })
    }

    if (path === '/api/v1/backoffice/auth/session/verify-totp' && request.method() === 'POST') {
      totpRequests++
      expect(await request.headerValue('origin')).toBe(url.origin)
      expect((await request.headerValue('cookie')) || '').toContain(`${challengeCookie}=${challengeToken}`)
      expect(request.postDataJSON()).toEqual({ code: '123456' })
      return route.fulfill({
        headers: {
          'set-cookie': `${sessionCookie}=${sessionToken}; Path=/; Secure; HttpOnly; SameSite=Lax`,
          'cache-control': 'no-store, private',
        },
        json: authenticatedSession(),
      })
    }

    if (path === '/api/v1/backoffice/auth/me') {
      const cookies = (await request.headerValue('cookie')) || ''
      if (!cookies.includes(`${sessionCookie}=${sessionToken}`)) {
        return route.fulfill({ status: 401, json: { detail: 'Authenticated fixture session required' } })
      }
      authenticatedUserRequests++
      return route.fulfill({ headers: { 'x-session-generation': sessionGeneration }, json: admin })
    }

    return route.fulfill({ json: [] })
  })

  await page.goto('/login?redirect=/bookings')
  await page.getByLabel('Email', { exact: true }).fill(admin.email)
  await page.getByLabel('Пароль', { exact: true }).fill('LocalFixturePassword1!')
  await page.getByRole('button', { name: 'Увійти в backoffice', exact: true }).click()
  await expect(page.locator('#login-totp-code')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Підтвердити код', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/login\?redirect=\/bookings$/)
  expect(authenticatedUserRequests).toBe(0)

  await page.locator('#login-totp-code').fill('123456')
  await page.getByRole('button', { name: 'Підтвердити код', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/bookings')
  expect(sessionRequests).toBe(1)
  expect(totpRequests).toBe(1)
  expect(authenticatedUserRequests).toBeGreaterThan(0)
})

test('master registration validates the form, confirms email and reaches submitted state', async ({ page }) => {
  const requests: string[] = []
  await keepRequestsLocal(page)
  await page.route('**/api/v1/public/master-registrations**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    requests.push(`${request.method()} ${path}`)
    if (path === '/api/v1/public/master-registrations' && request.method() === 'POST') {
      return route.fulfill({ json: { status: 'email_verification_required', verification_id: 'fixture-verification' } })
    }
    if (path === '/api/v1/public/master-registrations/email-verifications/fixture-verification/confirm' && request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ code: '123456' })
      return route.fulfill({ json: { status: 'pending' } })
    }
    return route.fulfill({ status: 404, json: { detail: 'Unexpected registration request' } })
  })

  await page.goto('/register')
  await expect(page.getByRole('heading', { name: 'Реєстрація майстра', exact: true })).toBeVisible()
  await page.locator('[name="email"]').fill('olena@example.test')
  await page.locator('[name="first_name"]').fill('Олена')
  await page.locator('[name="last_name"]').fill('Тестова')
  await page.locator('[name="first_name_en"]').fill('Olena')
  await page.locator('[name="last_name_en"]').fill('Testova')
  await page.locator('[name="phone"]').fill('+380671234567')
  await page.locator('[name="start_date"]').fill('2026-12-10')
  await page.locator('[name="password"]').fill('LocalFixturePassword1!')
  await page.locator('[name="password_confirmation"]').fill('LocalFixturePassword1!')
  await page.locator('[name="description"]').fill('Майстриня з досвідом роботи.')
  const portrait = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rK8AAAAASUVORK5CYII='), character => character.charCodeAt(0))
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: portrait,
  })
  await page.getByRole('button', { name: 'Надіслати заявку', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Підтвердьте email', exact: true })).toBeVisible()
  await expect(page.getByText('olena@example.test', { exact: true })).toBeVisible()

  await page.getByLabel('Код із листа', { exact: true }).fill('123456')
  await page.getByRole('button', { name: 'Підтвердити email', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Заявку надіслано', exact: true })).toBeVisible()
  expect(requests).toEqual([
    'POST /api/v1/public/master-registrations',
    'POST /api/v1/public/master-registrations/email-verifications/fixture-verification/confirm',
  ])
})
