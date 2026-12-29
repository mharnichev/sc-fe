import { expect, test, type Page } from '@playwright/test'

const product = {
  id: 123, name: 'Modal fixture', slug: 'modal-fixture', price: '100.00', stock: 10,
  images: ['/fixture-1.svg', '/fixture-2.svg'], category_tree: [],
  category: { id: 1, name: 'Shampoo', slug: 'shampoo' },
  brand: { id: 1, name: 'Fixture brand', slug: 'fixture' },
  is_available_for_purchase: true, is_effectively_visible: true,
}

test.beforeEach(async ({ page }) => {
  await page.route('https://**', route => route.abort())
  await page.route('**/fixture-*.svg', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"/>',
  }))
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/products/catalog')) return route.fulfill({ json: {
      items: [product], total: 1, offset: 0, limit: 20, price: { min: 10, max: 200 },
      filters: { brand: { slug: 'brand', name: 'Brand', values: [{ slug: 'fixture', name: 'Fixture brand', count: 1 }] } },
    } })
    if (path.endsWith('/by-slug/modal-fixture')) return route.fulfill({ json: product })
    if (path.includes('/categories')) return route.fulfill({ json: [] })
    return route.fulfill({ json: { items: [], total: 0 } })
  })
})

async function navigate(page: Page, path: string) {
  // Client navigation keeps API calls inside the browser fixtures.
  await page.goto('/shop/contacts')
  type Root = HTMLElement & { __vue_app__?: { config: { globalProperties: {
    $nuxt: { isHydrating: boolean }
    $router: { push: (path: string) => Promise<unknown> }
  } } } }
  await page.waitForFunction(() => {
    const app = document.querySelector<Root>('#__nuxt')?.__vue_app__
    return app?.config.globalProperties.$nuxt?.isHydrating === false
  })
  await page.evaluate(async path => {
    const app = document.querySelector<Root>('#__nuxt')!.__vue_app__!
    await app.config.globalProperties.$router.push(path)
  }, path)
}

test('catalog sorting, filter draft cancellation and application @mobile', async ({ page }) => {
  await navigate(page, '/shop/catalog')
  const dialog = page.getByRole('dialog')
  const sort = page.locator('.catalog-route__head-actions button').first()
  await sort.click()
  await dialog.locator('.base-choice').nth(1).click()
  await expect(page).toHaveURL(/ordering=newest/)
  await expect(dialog).toHaveCount(0)
  const filters = page.locator('.catalog-filter-trigger')
  await filters.click()
  await dialog.getByText('Fixture brand', { exact: true }).click()
  await expect(page).not.toHaveURL(/brand=/)
  await dialog.locator('.base-modal__close').click()
  await expect(dialog).toHaveCount(0)
  await expect(filters).toBeFocused()
  await filters.click()
  await expect(dialog.getByRole('checkbox').first()).not.toBeChecked()
  await dialog.getByText('Fixture brand', { exact: true }).click()
  await dialog.locator('.catalog-route__filter-actions button').last().click()
  await expect(page).toHaveURL(/brand=fixture/)
  await expect(dialog).toHaveCount(0)
})

test('product gallery zoom, keyboard navigation and reopening', async ({ page }) => {
  await navigate(page, '/shop/products/modal-fixture')
  const opener = page.locator('.product-gallery__image-button').first()
  await opener.click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('.product-gallery-modal__stage').click()
  await expect(dialog.locator('.product-gallery-modal__image--zoomed')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.locator('.product-gallery-modal__image')).toHaveAttribute('src', /fixture-2.svg/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await opener.click()
  await expect(dialog.locator('.product-gallery-modal__image')).toHaveAttribute('src', /fixture-1.svg/)
})

test('checkout terms close without submitting the order @mobile', async ({ page }) => {
  await page.addInitScript(product => localStorage.setItem('shop-cart', JSON.stringify({ items: [{ product, quantity: 1 }] })), product)
  await navigate(page, '/shop/checkout/purchase')
  await page.locator('.checkout-payment-terms:visible').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.delivery-payment__list')).toBeVisible()
  await dialog.locator('.base-modal__close').click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/checkout\/purchase/)
})

test('payment method submits the selected option and closes on success', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('shop-order-payment-token:987', 'fixture'))
  const state = { order_id: 987, enabled: true, status: 'not_started', paid: false, revision: 3, attempt_id: null,
    actions: { change_method: true }, available_payment_methods: ['cash', 'cashOnDelivery'] }
  await page.route('**/987/online-payment', route => route.fulfill({ json: state }))
  await page.route('**/987/online-payment/change-method', route => {
    expect(route.request().postDataJSON()).toEqual({ payment_method: 'cashOnDelivery', expected_revision: 3, expected_attempt_id: null })
    return route.fulfill({ json: { ...state, actions: {}, reason: 'offline_payment_selected', order: { payment_method: 'cashOnDelivery' } } })
  })
  await navigate(page, '/shop/payment/987')
  await page.getByText('Обрати інший спосіб оплати', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('.base-choice').last().click()
  await dialog.getByText('Підтвердити спосіб оплати', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Обрати інший спосіб оплати', { exact: true })).toHaveCount(0)
})

test('session change blocks the app while the global guard remains interactive', async ({ page }) => {
  await navigate(page, '/shop/contacts')
  const setPending = (active: boolean) => page.evaluate(active => {
    type AuthState = { pendingPrincipalChange: import('../types/principalChange').PendingPrincipalChange | null }
    type Root = HTMLElement & { __vue_app__: { config: { globalProperties: {
      $pinia: { state: { value: { 'customer-auth': AuthState } } }
    } } } }
    const root = document.querySelector<Root>('#__nuxt')!
    root.__vue_app__.config.globalProperties.$pinia.state.value['customer-auth'].pendingPrincipalChange =
      active ? { status: 'changed', principalId: 7, error: '' } : null
  }, active)
  await setPending(true)
  const root = page.locator('#__nuxt')
  await expect(root).toHaveAttribute('inert', '')
  const guard = page.getByRole('dialog', { name: 'Сесія змінилася' })
  await expect(guard.getByRole('button', { name: 'Продовжити з поточною сесією' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(guard).toBeVisible()
  await setPending(false)
  await expect(guard).toHaveCount(0)
  await expect(root).not.toHaveAttribute('inert')
})
