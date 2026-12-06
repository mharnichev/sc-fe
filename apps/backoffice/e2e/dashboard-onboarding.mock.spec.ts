import { expect, test, type Page } from '@playwright/test'

async function openDashboard(page: Page, now: string, createdAt?: string, admin = false) {
  const user = { id: 7, email: 'fixture@example.test', role: admin ? 'admin' : 'barber', is_superuser: admin, master_id: admin ? null : 7, is_active: true, created_at: createdAt }
  await page.clock.install({ time: new Date(now) })
  await page.addInitScript(user => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'fixture-only', user })), user)
  await page.route('**/api/v1/**', route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/auth/me') ? user : [] }))
  await page.goto('/dashboard')
  if (admin) await expect(page).toHaveURL(/\/admin\/dashboards\/barbershop/)
  else await expect(page.getByRole('heading', { name: 'Дашборд', exact: true })).toBeVisible()
}

for (const [year, lastDay] of [[2026, 28], [2028, 29]]) {
  test('first card plays video and expires at month boundary ' + year, async ({ page }) => {
    await openDashboard(page, year + '-02-' + lastDay + 'T11:59:00Z', year + '-01-31T12:00:00Z')
    await expect(page.locator('h2').first()).toHaveText('Як працює кабінет майстра')
    const open = page.getByRole('button', { name: /Відтворити відео/ })
    const video = page.locator('video')
    await expect(video).toBeVisible()
    await expect(video).toHaveAttribute('poster', '/onboarding/master-guide-preview.webp')
    await expect(open).toBeVisible()
    expect(await video.evaluate(async el => {
      const image = new Image()
      image.src = (el as HTMLVideoElement).poster
      await image.decode()
      return image.naturalWidth
    })).toBeGreaterThan(0)
    await open.click()
    await expect(open).toHaveCount(0)
    await expect(video).toHaveAttribute('src', '/onboarding/master-guide.mp4')
    await expect.poll(() => video.evaluate(el => (el as HTMLVideoElement).duration)).toBeGreaterThan(275)
    await expect.poll(() => video.evaluate(el => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
    await page.clock.fastForward(61000)
    await expect(video).toHaveCount(0)
    await expect(open).toHaveCount(0)
  })
}

for (const [label, created] of Object.entries({ expired: '2026-01-25T12:00:00Z', future: '2027-01-01T00:00:00Z', invalid: 'invalid-date', missing: undefined, admin: '2026-02-20T12:00:00Z' })) {
  test('video hidden for ' + label, async ({ page }) => {
    await openDashboard(page, '2026-02-28T12:00:00Z', created, label === 'admin')
    await expect(page.getByRole('button', { name: /Відтворити відео/ })).toHaveCount(0)
    await expect(page.locator('video[src="/onboarding/master-guide.mp4"]')).toHaveCount(0)
  })
}
