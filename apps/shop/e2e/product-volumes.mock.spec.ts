import { expect, test, type Page } from '@playwright/test'

declare const process: { readonly platform: string }

type VolumeTouch = { type: string, trusted: boolean, touches: number, href: string | null }

const category = { id: 1, slug: 'volume-fixture-category', name: 'Догляд', children: [], description: null }
const brand = { id: 1, slug: 'volume-fixture-brand', name: 'Volume fixture', description: null }
const volumes = [30, 100, 250, 500]
const variants = volumes.map((volume, index) => ({
  id: 8100 + index,
  slug: 'volume-fixture-' + volume,
  volume_ml: volume,
  volume_label: volume + ' мл',
  price: String(100 + index * 50),
  image_url: '/volume-fixture.svg',
  is_available: true,
}))
const products = variants.map(variant => ({
  ...variant,
  name: 'Fixture pomade ' + variant.volume_label,
  name_en: 'Fixture pomade ' + variant.volume_ml + ' ml',
  sku: 'VOLUME-' + variant.id,
  package_size: variant.volume_label,
  category_id: category.id,
  brand_id: brand.id,
  category,
  brand,
  description: '<p>Product volume selection regression fixture.</p>',
  short_description: 'Choose a volume',
  images: [{ image: '/volume-fixture.svg' }, { image: '/volume-fixture.svg?second' }],
  stock: 10,
  status: 'active',
  is_effectively_visible: true,
  is_available_for_purchase: true,
  reviews_count: 0,
  average_rating: 0,
  volume_variants: variants,
}))

async function fixture(page: Page) {
  const writes: string[] = []
  const reads: string[] = []
  page.on('pageerror', error => console.error('Product page error:', error.message))
  page.on('requestfailed', request => console.error('Product request failed:', request.method(), request.url(), request.failure()?.errorText))
  page.on('console', message => {
    if (message.type() === 'error') console.error('Product browser console:', message.text())
  })
  await page.context().addCookies([{ name: 'shop-locale', value: 'uk', url: 'http://127.0.0.1' }])
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort()
  })
  await page.route('**/volume-fixture.svg*', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300"><rect width="240" height="300" fill="#ddd"/><rect x="80" y="40" width="80" height="220" fill="#333"/></svg>',
  }))
  await page.route('**/api/v1/**', route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (request.method() === 'POST' && /^\/api\/v1\/public\/products\/\d+\/view$/.test(path)) {
      return route.fulfill({ status: 204, body: '' })
    }
    if (request.method() !== 'GET') {
      writes.push(request.method() + ' ' + path)
      return route.fulfill({ status: 403, json: { detail: 'Fixture forbids writes' } })
    }
    reads.push(path)
    if (path.includes('/products/by-slug/')) {
      const product = products.find(item => path.endsWith('/' + item.slug))
      return route.fulfill({ status: product ? 200 : 404, json: product ? {
        ...product,
        offer_availability: 'InStock',
        gtin: null,
        variant_group_key: 'volume-fixture',
        volume_variant_cards: products,
      } : { detail: 'Unknown fixture' } })
    }
    if (path.endsWith('/categories/tree')) return route.fulfill({ json: [category] })
    if (path.endsWith('/brands')) return route.fulfill({ json: { items: [brand], total: 1 } })
    if (path.endsWith('/reviews')) return route.fulfill({ json: { items: [], total: 0, average_rating: null } })
    return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } })
  })
  // Hydrate without product SSR data, then navigate through the real Nuxt router.
  await page.goto('/shop/contacts')
  await page.waitForFunction(() => {
    const root = document.querySelector('#__nuxt') as HTMLElement & {
      __vue_app__?: { config: { globalProperties: { $nuxt?: { isHydrating: boolean } } } }
    }
    return root?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false
  })
  await page.evaluate(async slug => {
    const root = document.querySelector('#__nuxt') as HTMLElement & {
      __vue_app__: { config: { globalProperties: { $router: { push: (path: string) => Promise<unknown> } } } }
    }
    await root.__vue_app__.config.globalProperties.$router.push('/shop/products/' + slug)
  }, products[0]!.slug)
  return { reads, writes }
}

async function expectNoPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return
  const state = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    heading: document.querySelector('h1')?.textContent,
    volumeLists: document.querySelectorAll('.product-buy__variants-grid').length,
    volumeCards: document.querySelectorAll('.product-buy__variants-grid > li').length,
    mainText: document.querySelector('main')?.textContent?.slice(0, 6000),
  })).catch(error => ({ diagnosticError: String(error), url: page.url() }))
  await testInfo.attach('product-page-state', { body: JSON.stringify(state, null, 2), contentType: 'application/json' })
})

for (const width of [320, 390, 575, 768, 1440]) {
  test.describe('product volumes at ' + width + 'px', () => {
    const mobile = width <= 575
    test.use({ viewport: { width, height: 900 }, hasTouch: mobile, isMobile: mobile })

    test('full page retains layout, scrolling and volume navigation', async ({ page, browserName }) => {
      const { reads, writes } = await fixture(page)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const grid = page.locator('.product-buy__variants-grid')
      const cards = grid.locator(':scope > li')
      await expect(cards).toHaveCount(4)
      await grid.scrollIntoViewIfNeeded()
      await expect(page.locator('h1.product-buy__name')).toHaveText(products[0]!.name)
      await expect(grid).toHaveCSS('display', mobile ? 'flex' : 'grid')
      await expectNoPageOverflow(page)
      const geometry = await cards.evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect()
        return { top: rect.top, width: rect.width, transform: getComputedStyle(element).transform, style: element.getAttribute('style') }
      }))
      for (const card of geometry) expect(Math.abs(card.width - 140)).toBeLessThanOrEqual(1)
      if (mobile) {
        expect(geometry.every(card => Math.abs(card.top - geometry[0]!.top) < 1), JSON.stringify(geometry)).toBe(true)
        await expect(grid).toHaveCSS('overflow-x', 'auto')
        await expect.poll(() => grid.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0)
        await grid.scrollIntoViewIfNeeded()
        if (browserName === 'chromium') {
          // Native browser touch scrolling, rather than synthetic DOM events.
          const session = await page.context().newCDPSession(page)
          const box = (await grid.boundingBox())!
          const start = { x: box.x + box.width - 20, y: box.y + 30 }
          await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
          for (let step = 1; step <= 8; step++) {
            await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x - step * 20, y: start.y }] })
          }
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await session.detach()
          await expect.poll(() => grid.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
        }
        // Exercise the browser's horizontal scroller on both engines.
        await grid.evaluate(element => element.scrollTo({ left: element.scrollWidth, behavior: 'instant' }))
        await expect.poll(() => grid.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
      }
      const lastLink = cards.last().locator('.catalog-product-tile__cart--volume:visible')
      await expect(lastLink).toHaveAttribute('href', '/shop/products/' + products[3]!.slug)
      await lastLink.scrollIntoViewIfNeeded()
      if (mobile) {
        await page.evaluate(() => {
          const events: VolumeTouch[] = []
          const state = window as Window & { volumeTouches?: VolumeTouch[] }
          state.volumeTouches = events
          for (const type of ['touchstart', 'touchend']) {
            document.addEventListener(type, event => {
              const touch = event as TouchEvent
              const link = event.target instanceof Element ? event.target.closest('a') : null
              events.push({ type, trusted: event.isTrusted, touches: touch.changedTouches.length, href: link?.getAttribute('href') ?? null })
            }, { once: true, capture: true })
          }
        })
        await lastLink.tap()
        const touchEvents = await page.evaluate(() => (window as Window & { volumeTouches?: VolumeTouch[] }).volumeTouches)
        await test.info().attach('volume-touch-events', { body: JSON.stringify(touchEvents), contentType: 'application/json' })
        expect(touchEvents).toEqual(expect.arrayContaining([
          { type: 'touchstart', trusted: true, touches: 1, href: '/shop/products/' + products[3]!.slug },
          { type: 'touchend', trusted: true, touches: 1, href: '/shop/products/' + products[3]!.slug },
        ]))
      }
      else await lastLink.click()
      await expect(page).toHaveURL(new RegExp('/shop/products/' + products[3]!.slug + '$'))
      await expect(page.locator('h1.product-buy__name')).toHaveText(products[3]!.name)
      await expect(grid.locator('.catalog-product-tile__cart--volume[aria-current="page"]:visible')).toHaveText(products[3]!.volume_label)
      await expectNoPageOverflow(page)

      // The real link remains keyboard-focusable and Enter switches products.
      await grid.evaluate(element => element.scrollLeft = 0)
      await grid.locator(':scope > li').first().locator('.catalog-product-tile__link').focus()
      const tabTraversalKey = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
      for (let index = 0; index < 4; index++) {
        if (index > 0) await page.keyboard.press(tabTraversalKey)
        await page.keyboard.press(tabTraversalKey)
        const control = cards.nth(index).locator('.catalog-product-tile__cart--volume:visible')
        await expect(control).toBeFocused()
        const geometry = await control.evaluate(element => {
          const rect = element.getBoundingClientRect()
          const list = element.closest('.product-buy__variants-grid')!
          const viewport = list.getBoundingClientRect()
          const tile = element.closest('.catalog-product-tile')!.getBoundingClientRect()
          const style = getComputedStyle(element)
          const ring = parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset))
          return { left: rect.left - ring, right: rect.right + ring, top: rect.top - ring, bottom: rect.bottom + ring, viewport: viewport.toJSON(), tile: tile.toJSON(), ring, focusVisible: element.matches(':focus-visible'), scrollLeft: list.scrollLeft }
        })
        console.log('Keyboard geometry', width, index, JSON.stringify(geometry))
        expect(geometry.focusVisible).toBe(true)
        expect(geometry.ring).toBeGreaterThan(0)
        for (const clip of [geometry.viewport, geometry.tile]) {
          expect(geometry.left).toBeGreaterThanOrEqual(clip.left - 1)
          expect(geometry.right).toBeLessThanOrEqual(clip.right + 1)
          expect(geometry.top).toBeGreaterThanOrEqual(clip.top - 1)
          expect(geometry.bottom).toBeLessThanOrEqual(clip.bottom + 1)
        }
      }
      await expect(lastLink).toBeFocused()
      const firstLink = grid.locator(':scope > li').first().locator('.catalog-product-tile__cart--volume:visible')
      await firstLink.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(new RegExp('/shop/products/' + products[0]!.slug + '$'))
      await expect(page.locator('h1.product-buy__name')).toHaveText(products[0]!.name)
      await expectNoPageOverflow(page)
      const productReads = new Set(reads.filter(path => path.includes('/products/by-slug/')))
      expect(productReads).toEqual(new Set([products[0], products[3]].map(product => '/api/v1/public/products/by-slug/' + product!.slug)))
      expect(writes).toEqual([])
    })
  })
}
