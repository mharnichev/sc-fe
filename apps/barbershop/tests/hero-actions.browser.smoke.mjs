import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

// Start the homepage fixture with --api on :4183. Run the built app with
// NUXT_API_UPSTREAM_BASE=http://127.0.0.1:4183/api/v1 and NUXT_PUBLIC_SITE_URL
// equal to BARBERSHOP_RELEASE_ORIGIN, so the real support CSP permits embedding.
const require = createRequire(new URL('../../backoffice/package.json', import.meta.url))
const { chromium, expect } = require('@playwright/test')
const site = new URL(process.env.BARBERSHOP_RELEASE_ORIGIN || 'http://127.0.0.1:4193')
assert.ok(['localhost', '127.0.0.1'].includes(site.hostname), 'Run against an isolated local build')
const supportUrl = 'https://www.soulcuts.com.ua/support-widget'
const providerUrl = 'https://widget.dobrodesk.com/widget/loader/v1.min.js'
const promotion = {
  id: 1,
  name_uk: 'Перший візит',
  name_en: 'First visit',
  eligibility_type: 'first_visit',
  application_mode: 'automatic',
  discount_percent: 20,
}

const providerFixture = `
  const integrationId = document.currentScript.dataset.dobrodeskIntegration;
  window.DobroDeskWidget = command => {
    if (command === 'open') {
      window.dispatchEvent(new CustomEvent('dobrodesk:state', {
        detail: { integrationId, state: { presentation: 'panel', visible: true } },
      }));
    }
  };
  document.body.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('dobrodesk:event', { detail: { integrationId, event: { type: 'closed' } } }));
  });
  const close = document.createElement('button');
  close.textContent = 'Close fixture chat';
  document.body.append(close);
  window.dispatchEvent(new CustomEvent('dobrodesk:ready', { detail: { integrationId } }));
`

const heroWebm = width => width < 768
  ? '/videos/hero/soulcuts-mobile-720.webm'
  : '/videos/hero/soulcuts-desktop-light.webm'

const openPage = async (browser, { width, height, locale, offer, fallback }) => {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
  const supportRequests = []
  const pageErrors = []
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') return route.abort()
    if (url.href === supportUrl) {
      supportRequests.push(url.href)
      const response = await route.fetch({
        url: new URL('/support-widget', site).href,
        headers: { ...request.headers(), host: new URL(supportUrl).host },
      })
      assert.equal(response.status(), 200)
      assert.ok(response.headers()['content-security-policy'].includes(`frame-ancestors ${site.origin}`))
      return route.fulfill({ response })
    }
    if (url.href === providerUrl) {
      supportRequests.push(url.href)
      return route.fulfill({ contentType: 'application/javascript', body: providerFixture })
    }
    if (url.origin !== site.origin) return route.abort()
    if (url.pathname === '/api/v1/public/booking-promotions') return route.fulfill({ json: offer ? [promotion] : [] })
    if (fallback && url.pathname === heroWebm(width)) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))
  const response = await page.goto(new URL(locale === 'en' ? '/en' : '/', site).href, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  return { context, page, supportRequests, pageErrors }
}

const consent = async page => {
  await page.mouse.move(20, 20)
  await page.mouse.down()
  await page.mouse.up()
  const necessary = page.getByRole('button', { name: /Лише необхідні|Necessary only/i })
  await expect(necessary).toBeVisible()
  await necessary.click()
}

const checkChat = async (page, bar, supportRequests) => {
  const sandbox = page.locator('#dobrodesk-support-sandbox')
  const launcher = bar.getByRole('button', { name: 'Підтримка' })
  await launcher.click()
  const dialog = page.getByRole('dialog', { name: 'Підтримка' })
  await expect(dialog.locator('#dobrodesk-support-sandbox')).toBeVisible()
  assert.deepEqual(supportRequests, [supportUrl, providerUrl])
  await expect(sandbox).toHaveAttribute('src', supportUrl)
  await expect(sandbox).toHaveAttribute('referrerpolicy', 'no-referrer')
  const frame = page.frames().find(frame => frame.url() === supportUrl)
  assert.ok(frame)
  const parentAccessible = await frame.evaluate(() => {
    try { return Boolean(parent.document.body) } catch { return false }
  })
  assert.equal(parentAccessible, false)
  // A well-shaped message from the wrong window must be ignored.
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
    origin: 'https://www.soulcuts.com.ua',
    source: window,
    data: { source: 'soulcuts-support', type: 'closed' },
  })))
  await expect(dialog).toBeVisible()
  await sandbox.evaluate(element => window.dispatchEvent(new MessageEvent('message', {
    origin: 'https://example.invalid',
    source: element.contentWindow,
    data: { source: 'soulcuts-support', type: 'closed' },
  })))
  await expect(dialog).toBeVisible()
  // Exercise the provider's real cross-origin event without hit-testing its fixture button.
  const providerClose = frame.getByRole('button', { name: 'Close fixture chat' })
  await expect(providerClose).toBeVisible()
  await providerClose.evaluate(button => button.click())
  await expect(dialog).toBeHidden()
  await expect(sandbox).toHaveCount(0)

  await launcher.click()
  await expect(dialog.locator('#dobrodesk-support-sandbox')).toBeVisible()
  await dialog.getByRole('button', { name: 'Закрити підтримку' }).click()
  await expect(dialog).toBeHidden()
  await expect(sandbox).toHaveCount(0)
  await expect(launcher).toBeFocused()

  await launcher.click()
  await expect(dialog.locator('#dobrodesk-support-sandbox')).toBeVisible()
  await page.setViewportSize({ width: 576, height: 844 })
  await expect(dialog).toBeHidden()
  await expect(sandbox).toHaveCount(0)
  await expect(bar).toBeHidden()
  await expect(page.getByRole('button', { name: 'Відкрити чат підтримки' })).toBeVisible()
  await page.setViewportSize({ width: 575, height: 844 })
  await expect(bar).toBeVisible()
  await expect(page.getByRole('button', { name: 'Відкрити чат підтримки' })).toBeHidden()
  const requestCount = supportRequests.length
  await page.goto(new URL('/?fixture-private=1', site).href)
  await expect(bar.getByRole('button', { name: 'Підтримка' })).toHaveCount(0)
  await expect(sandbox).toHaveCount(0)
  assert.equal(supportRequests.length, requestCount)
}

const browser = await chromium.launch({ channel: process.env.BARBERSHOP_CHROME_CHANNEL || undefined })
try {
  const cases = [
    { width: 320, height: 568, offer: false, locale: 'uk' },
    { width: 375, height: 667, offer: true, locale: 'uk', fallback: true },
    { width: 390, height: 844, offer: true, locale: 'uk', chat: true },
    { width: 575, height: 844, offer: true, locale: 'en' },
    { width: 576, height: 844, offer: true, locale: 'en' },
    { width: 1440, height: 900, offer: true, locale: 'uk' },
  ]
  for (const fixture of cases) {
    const { context, page, supportRequests, pageErrors } = await openPage(browser, fixture)
    const { width, height, locale, offer, fallback, chat } = fixture
    const hero = page.locator('section').filter({ has: page.locator('h1') }).first()
    const video = hero.locator('video')
    const bar = page.locator('.phone-action-bar')
    const desktopActions = page.locator('.floating-desktop-action')
    const phone = width < 576
    if (phone) await expect(bar).toBeVisible()
    else await expect(bar).toBeHidden()
    await expect(desktopActions.first()).toBeHidden()

    const cta = hero.getByRole('button', { name: locale === 'en' ? 'Book a visit' : 'Записатися', exact: true })
    const badge = hero.locator('.hero-offer-badge')
    if (offer) await expect(badge).toContainText('−20%')
    else await expect(badge).toHaveCount(0)
    await expect(hero.locator('h1 + p')).toHaveCSS('font-size', width < 640 ? '12px' : '16px')
    await expect.poll(() => video.evaluate(element => ({
      file: new URL(element.currentSrc || location.href, location.href).pathname,
      playing: !element.paused && element.currentTime > 0 && !element.classList.contains('opacity-0'),
    })).catch(() => ({ file: '', playing: false })), { timeout: 15_000 }).toEqual({
      file: fallback ? '/videos/hero/soulcuts-fallback.mp4' : heroWebm(width),
      playing: true,
    })
    const videoBox = await video.boundingBox()
    const boundary = await (offer ? badge : cta).boundingBox()
    assert.ok(Math.abs(videoBox.y + videoBox.height - boundary.y) <= 1, 'Video must end at the offer or CTA')
    await expect(hero).toHaveCSS('background-color', 'rgb(10, 10, 10)')
    await expect(hero.locator('.hero-video-gradient')).toHaveCSS('background-image', /^linear-gradient/)

    await consent(page)
    for (const action of await desktopActions.all()) {
      if (phone) await expect(action).toBeHidden()
      else await expect(action).toBeVisible()
    }
    if (phone) await expect(bar.getByRole('button')).toHaveCount(2)
    assert.deepEqual(supportRequests, [], 'Provider must remain dormant until support is requested')

    await cta.click()
    const booking = page.locator('#floating-booking-drawer')
    await expect(booking).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(booking).toBeHidden()
    if (chat) await checkChat(page, bar, supportRequests)
    assert.deepEqual(pageErrors, [])
    console.log(`PASS Barbershop ${width}×${height} ${locale} offer=${offer} fallback=${Boolean(fallback)}`)
    await context.close()
  }
} finally {
  await browser.close()
}
