import { capturePreviews } from './preview.mjs'
import { expect, test, type Page } from '@playwright/test'

const products = Array.from({ length: 8 }, (_, index) => ({
  id: index + 9100, category_id: 1, brand_id: 1,
  name: index === 0 ? 'The BlueBeards Revenge Professional Shampoo Long Product Name For Daily Hair Care' : `Fixture grooming product ${index + 1}`,
  name_en: `Fixture grooming product ${index + 1}`, product_type: 'Шампунь для щоденного догляду', product_type_en: 'Daily shampoo',
  package_size: index === 1 ? '500 ml + 250 ml refill pack' : index === 2 ? 500 : '500 мл', slug: `recent-fixture-${index + 1}`, sku: `RECENT-${index + 1}`,
  short_description: null, description: 'Mocked product', price: '12345.00', shop_price: '12345.00', compare_at_price: '15000.00', stock: 10,
  status: 'active', seo_title: null, seo_description: null, meta_keywords: null,
  category: { id: 1, name: 'Шампуні', name_en: 'Shampoo', slug: 'shampoo', parent_id: null },
  brand: { id: 1, name: 'Fixture', slug: 'fixture' },
  images: [{ id: index + 1, image: '/recent-fixture.svg', image_url: '/recent-fixture.svg', alt: 'Fixture bottle', sort_order: 0 }],
  category_tree: [], average_rating: '4.8', reviews_count: 12, parameters: {}, is_effectively_visible: true, is_available_for_purchase: true,
}))

async function fixture(page: Page, items = products, basket: typeof products = [], locale: 'uk' | 'en' = 'uk') {
  const writes: string[] = []
  await page.addInitScript(({ items, basket }) => {
    localStorage.setItem('shop-recently-viewed', JSON.stringify({ version: 1, products: items }))
    if (basket.length) localStorage.setItem('shop-cart', JSON.stringify({ items: basket.map(product => ({ product, quantity: 1 })) }))
  }, { items, basket })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', route => {
    const request = route.request(), url = new URL(request.url())
    if (url.pathname.endsWith('/public/customers/me')) return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } })
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${url.pathname}`)
      return route.fulfill({ status: 403, json: { detail: 'Mock fixture blocks mutations' } })
    }
    if (url.pathname.endsWith('/products')) return route.fulfill({ json: { items: url.searchParams.get('is_top') === 'true' ? [] : items, total: items.length, limit: 12, offset: 0 } })
    if (url.pathname.includes('/products/by-slug/')) return route.fulfill({ json: items[0] })
    if (/\/products\/\d+$/.test(url.pathname)) return route.fulfill({ json: items.find(item => item.id === Number(url.pathname.split('/').at(-1))) })
    if (url.pathname.endsWith('/brands') || url.pathname.endsWith('/categories')) return route.fulfill({ json: [] })
    return route.fulfill({ json: { items: [], total: 0 } })
  })
  await page.route('**/recent-fixture.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#f3f3f3"/><rect x="110" y="55" width="80" height="190" rx="12" fill="#203f4f"/><text x="150" y="145" fill="white" text-anchor="middle">FIXTURE</text></svg>' }))
  // Start on a page without product SSR data; navigate through Nuxt so all catalog requests use the browser mocks.
  await page.goto(locale === 'en' ? '/en/shop/contacts' : '/shop/contacts')
  await page.waitForFunction(() => {
    const app = (document.querySelector('#__nuxt') as HTMLElement & { __vue_app__?: { config: { globalProperties: { $nuxt?: { isHydrating: boolean } } } } } | null)?.__vue_app__
    return app?.config.globalProperties.$nuxt?.isHydrating === false
  })
  await page.locator(locale === 'en' ? 'a[href="/en/shop/"]:visible' : 'a[href="/shop/"]:visible').first().click()
  await expect(page).toHaveURL(locale === 'en' ? /\/en\/shop\/$/ : /\/shop\/$/)
  return writes
}

for (const [locale, width] of [['uk', 320], ['en', 1440]] as const) {
  test(`buy/cart/unavailable labels and basket copy work in ${locale} at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 1000 })
    await context.addCookies([{ name: 'shop-locale', value: locale, url: 'http://127.0.0.1:6078' }])
    const items = products.map((product, index) => index === 1 || index === 2 ? { ...product, stock: 0, is_available_for_purchase: false } : product)
    const writes = await fixture(page, items, [items[2]!], locale)
    const tiles = page.locator('.catalog-product-grid').first().locator('.catalog-product-tile')
    await expect(tiles).toHaveCount(items.length)
    // Bring the first product rows into view so the storefront reveal can run.
    await tiles.first().scrollIntoViewIfNeeded()
    await tiles.nth(2).scrollIntoViewIfNeeded()
    const button = (index: number) => tiles.nth(index).locator('.catalog-product-tile__cart:visible')
    const buy = locale === 'uk' ? 'Купити' : 'Buy', inCart = locale === 'uk' ? 'У кошику' : 'In cart'
    await expect(button(0)).toContainText(buy)
    await expect(button(1)).toContainText(locale === 'uk' ? 'Немає в наявності' : 'Out of stock')
    await expect(button(1)).toBeDisabled()
    await expect(button(2)).toContainText(inCart)
    await expect(button(2)).toBeEnabled()
    await button(2).click()
    await expect(button(2)).toBeDisabled()
    await button(0).click()
    await expect(button(0)).toContainText(inCart)
    await button(0).click()
    await expect(button(0)).toContainText(buy)
    await button(0).click()
    for (const control of await tiles.locator('.catalog-product-tile__cart:visible').all()) {
      expect(await control.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true)
    }
    await page.locator('.shop-header').getByRole('button', { name: locale === 'uk' ? 'Кошик' : 'Cart', exact: true }).filter({ visible: true }).click()
    await expect(page.getByText(locale === 'uk' ? 'Сума замовлення:' : 'Order total:', { exact: true })).toBeVisible()
    await expect(page.getByText(locale === 'uk' ? 'Остаточна сума підтверджується під час створення замовлення.' : 'The final total is confirmed when your order is placed.', { exact: true })).toBeVisible()
    const proceed = page.getByRole('link', { name: locale === 'uk' ? 'Перейти до оформлення' : 'Proceed to checkout', exact: true })
    await expect(proceed).toHaveAttribute('href', '/shop/checkout/purchase')
    if (capturePreviews) await page.screenshot({ path: `/tmp/shop-release-${locale}-${width}.png`, animations: 'disabled' })
    expect(writes).toEqual([])
  })
}

for (const width of [320, 390, 768, 1440]) {
  test(`recently viewed tiles match catalog and remain locally scrollable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 568 ? 844 : 1000 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const writes = await fixture(page)
    const grid = page.locator('.catalog-product-grid').first()
    const recent = page.locator('.recently-viewed-products')
    const viewport = recent.locator('.recently-viewed-products__viewport')
    await expect(grid.locator('.catalog-product-tile')).toHaveCount(products.length)
    await expect(recent.locator('.catalog-product-tile')).toHaveCount(products.length)
    await recent.scrollIntoViewIfNeeded()
    await expect.poll(async () => {
      const [a, b] = await Promise.all([grid.locator('.catalog-product-tile').first().boundingBox(), recent.locator('.catalog-product-tile').first().boundingBox()])
      return Math.abs(a!.width - b!.width)
    }).toBeLessThanOrEqual(1)
    const [catalogBox, recentBox] = await Promise.all([grid.locator('.catalog-product-tile').first().boundingBox(), recent.locator('.catalog-product-tile').first().boundingBox()])
    console.info(`${width}px: catalog ${catalogBox!.width.toFixed(2)}×${catalogBox!.height.toFixed(2)}, recently viewed ${recentBox!.width.toFixed(2)}×${recentBox!.height.toFixed(2)}`)
    expect(Math.abs(catalogBox!.height - recentBox!.height)).toBeLessThanOrEqual(1)
    if (width < 568) {
      for (const section of [grid, recent]) {
        for (const index of [0, 1]) {
          const tile = section.locator('.catalog-product-tile').nth(index)
          const layout = tile.locator('.catalog-product-tile__mobile-layout')
          const name = layout.locator('.catalog-product-tile__mobile-name')
          const type = layout.locator('.catalog-product-tile__mobile-type')
          const row = layout.locator('.catalog-product-tile__mobile-purchase-row')
          const price = row.locator(':scope > .catalog-product-tile__prices .catalog-product-tile__price')
          const button = row.locator('.catalog-product-tile__cart')
          await expect(name).toHaveText(products[index]!.name)
          await expect(name).toHaveCSS('font-size', '12px')
          await expect(name).toHaveCSS('font-weight', '600')
          await expect(type).toBeVisible()
          await expect(layout.locator('.catalog-product-tile__volume')).toHaveCount(0)
          await expect(price).toHaveText(/12\s*345\s*грн/)
          await expect(button).toBeVisible()
          const [nameBox, typeBox, rowBox, priceBox, buttonBox] = await Promise.all(
            [name, type, row, price, button].map(locator => locator.boundingBox()),
          )
          expect(nameBox!.width).toBeGreaterThanOrEqual(recentBox!.width - 40)
          expect(nameBox!.y + nameBox!.height).toBeLessThanOrEqual(typeBox!.y + 1)
          expect(typeBox!.y + typeBox!.height).toBeLessThanOrEqual(rowBox!.y + 1)
          expect(priceBox!.x + priceBox!.width <= buttonBox!.x + 1
            || priceBox!.y + priceBox!.height <= buttonBox!.y + 1).toBe(true)
        }
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    const fitted = await recent.locator('.catalog-product-tile').first().evaluate(tile => {
      const box = tile.getBoundingClientRect()
      return [...tile.querySelectorAll<HTMLElement>('.catalog-product-tile__price, .catalog-product-tile__cart')]
        .filter(element => element.getBoundingClientRect().width > 0)
        .every(element => { const rect = element.getBoundingClientRect(); return rect.left >= box.left - 1 && rect.right <= box.right + 1 })
    })
    expect(fitted).toBe(true)
    for (const tile of await recent.locator('.catalog-product-tile').all()) {
      const [rating, favorite] = await Promise.all([tile.locator('.catalog-product-tile__rating').boundingBox(), tile.locator('.catalog-product-tile__favorite').boundingBox()])
      expect(rating && favorite && (rating.y + rating.height <= favorite.y || favorite.y + favorite.height <= rating.y || rating.x + rating.width <= favorite.x || favorite.x + favorite.width <= rating.x)).toBe(true)
    }
    if (capturePreviews) await page.screenshot({ path: `output/recently-viewed-preview/${width}-start.png`, animations: 'disabled' })
    await expect(page.locator('vite-error-overlay')).toHaveCount(0)
    await expect(page.locator('vite-plugin-checker-error-overlay')).toHaveCount(0)
    if (capturePreviews) await recent.screenshot({ path: `output/recently-viewed-preview/${width}-block.png`, animations: 'disabled' })
    expect(await viewport.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
    await viewport.evaluate(element => { element.scrollLeft = element.scrollWidth })
    await expect.poll(() => viewport.evaluate(element => element.scrollWidth - element.clientWidth - element.scrollLeft)).toBeLessThanOrEqual(2)
    const [last, view] = await Promise.all([recent.locator('.recently-viewed-products__item').last().boundingBox(), viewport.boundingBox()])
    expect(last!.x + last!.width).toBeLessThanOrEqual(view!.x + view!.width + 2)
    if (width >= 568) await expect(recent.getByRole('button', { name: 'Наступні переглянуті товари', exact: true })).toBeDisabled()
    if (capturePreviews) await page.screenshot({ path: `output/recently-viewed-preview/${width}-end.png`, animations: 'disabled' })
    expect(writes).toEqual([])
  })
}
