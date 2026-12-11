import { expect, test, type Page } from '@playwright/test'
import type { MasterMonoState } from '../composables/useBackofficeApi'

const sessionCookie = '__Host-sc-backoffice'
const sessionToken = 'f'.repeat(43)

const pdfFixture = (() => {
  const stream = 'BT /F1 12 Tf 24 60 Td (LOCAL MOCK RECEIPT - NO PAYMENT) Tj ET\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 100] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let content = '%PDF-1.4\n% local mock fixture\n'
  const offsets = [0]
  objects.forEach((object, index) => { offsets.push(content.length); content += `${index + 1} 0 obj\n${object}\nendobj\n` })
  const xref = content.length
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  content += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return content
})()

const actorFixture = (master: boolean) => ({ id: 1, email: 'master-mono@example.test', is_active: true, is_superuser: !master, role: master ? 'barber' : 'admin', master_id: master ? 11 : null, can_record_sales: true, can_accept_qr_payments: true, can_post_inventory: !master })
const orderFixture = () => ({ id: 321, status: 'pending', channel: 'backoffice_pos', fulfillment_method: 'pickup', total_amount: '123.45', subtotal_amount: '123.45', discount_amount: '0.00', revision: 1, simulation: false, payment_status: 'unpaid', fulfillment_status: 'reserved', fiscal_status: 'not_requested', items: [{ id: 11, product_id: 8, product_name: 'Master mono fixture shampoo', quantity: 1, price: '123.45', total_price: '123.45', quantity_from_stock: 1, quantity_to_order: 0, quantity_received_for_order: 0 }], sales_actions: { can_record_payment: true, can_handover: false, blocking_reasons: [] as string[] }, payments: [] as unknown[], handovers: [] as unknown[] })
const setup = async (page: Page, master = true, options: { unknown?: boolean, unsafeUrl?: boolean, historical?: boolean, lostHandoverReply?: boolean, existingPaymentUrl?: string } = {}) => {
  const actor = actorFixture(master)
  let order = { ...orderFixture(), simulation: !master || !!options.historical }, truth = '', handovers = 0, stateReads = 0
  let state: MasterMonoState = { order_id: 321, revision: 1, mode: 'mono_checkbox', enabled: true, paid: false, receipt_accepted: false, status: 'not_started', amount_minor: 12345, invoice_id: null, payment_url: null, receipt_pdf_path: null, can_handover: false, blocking_reasons: [] as string[] }
  if (options.existingPaymentUrl) {
    state = {
      ...state,
      status: 'waiting',
      invoice_id: 'p2_synthetic_provider',
      payment_url: options.existingPaymentUrl,
      payment_url_source: 'mono_authenticated_create_v1',
      payment_url_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      blocking_reasons: ['waiting'],
    }
  }
  const handoverCommands: Array<{ body: unknown, key?: string }> = []
  const commands: Array<{ operation: string, body: any, key?: string }> = [], pdfHeaders: Array<Record<string, string>> = []
  const project = () => {
    if (!truth) return
    const accepted = truth === 'paid' || truth === 'receipt_issued'
    state = { ...state, paid: true, receipt_accepted: accepted, can_handover: accepted && !handovers, status: accepted ? 'accepted' : 'pending', receipt_pdf_path: accepted ? '/api/v1/backoffice/master-mono/orders/321/receipt/pdf' : null, blocking_reasons: accepted ? [] : ['pending'] }
    order = { ...order, revision: state.revision, payment_status: 'paid', fiscal_status: accepted ? 'master_mono_receipt_accepted' : 'pending', sales_actions: { can_record_payment: false, can_handover: accepted && !handovers, blocking_reasons: accepted ? [] : ['pending'] }, payments: [{ id: 9, amount_minor: 12345, method: 'monobank_qr', source: 'provider_confirmation', simulation: false, evidence: state.invoice_id, created_at: '2026-10-20T12:00:00Z' }] }
  }
  await page.addInitScript(() => {
    const artifacts: Array<{ type: string, bytes: number[] }> = []
    ;(window as any).__masterMonoPdfArtifacts = artifacts
    const createObjectURL = URL.createObjectURL.bind(URL)
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      if (blob instanceof Blob && blob.type === 'application/pdf') {
        void blob.arrayBuffer().then(bytes => artifacts.push({ type: blob.type, bytes: Array.from(new Uint8Array(bytes)) }))
      }
      return createObjectURL(blob)
    }
  })
  const { baseURL } = test.info().project.use
  if (!baseURL) throw new Error('Expected a local Backoffice base URL')
  await page.context().addCookies([{
    name: sessionCookie, value: sessionToken, domain: new URL(baseURL).hostname, path: '/',
    secure: true, httpOnly: true, sameSite: 'Lax',
  }])
  // Keep every browser request local; API calls below are fully intercepted fixtures.
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return ['blob:', 'data:'].includes(url.protocol) || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? route.continue() : route.abort()
  })
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname
    const isSessionBootstrap = path.endsWith('/auth/me')
    if (isSessionBootstrap || path === '/api/v1/backoffice/master-mono/orders/321/receipt/pdf') {
      const headers = await request.allHeaders()
      if (!isSessionBootstrap) pdfHeaders.push(headers)
      const hasSession = headers.cookie?.split(/;\s*/).includes(`${sessionCookie}=${sessionToken}`)
      const hasExpectedPrincipal = headers['x-expected-principal'] === `admin:${actor.id}`
      if (!hasSession || (!isSessionBootstrap && !hasExpectedPrincipal)) {
        return route.fulfill({ status: 401, json: { detail: 'Expected the fixture browser session' } })
      }
      if (isSessionBootstrap) return route.fulfill({ json: actor })
      return route.fulfill({ contentType: 'application/pdf', body: pdfFixture })
    }
    if (path.endsWith('/master-mono/orders/321')) { stateReads++; project(); return route.fulfill({ json: state }) }
    const operation = path.match(/\/master-mono\/orders\/321\/(start|refresh)$/)?.[1]
    if (operation) {
      const body = request.postDataJSON(); commands.push({ operation, body, key: request.headers()['idempotency-key'] })
      if (body.expected_revision !== state.revision) return route.fulfill({ status: 409, json: { detail: { code: 'revision_conflict', message: 'Reload state' } } })
      if (operation === 'start') state = { ...state, revision: state.revision + 1, invoice_id: options.unknown ? null : 'fixture-invoice-321', payment_url: options.unknown ? null : options.unsafeUrl ? 'https://evil.test/fixture-invoice-321' : 'https://pay.mbnk.biz/fixture-invoice-321', status: options.unknown ? 'creation_unknown' : 'waiting', blocking_reasons: [options.unknown ? 'creation_unknown' : 'waiting'] }
      if (operation === 'refresh') project()
      order.revision = state.revision
      return route.fulfill({ json: state })
    }
    if (path.endsWith('/orders/321/handover')) {
      const command = { body: request.postDataJSON(), key: request.headers()['idempotency-key'] }
      handoverCommands.push(command)
      if (handovers) {
        if (JSON.stringify(command) !== JSON.stringify(handoverCommands[0])) return route.fulfill({ status: 409, json: { detail: { code: 'idempotency_conflict' } } })
      } else {
        handovers++
        order = { ...order, revision: order.revision + 1, status: 'completed', fulfillment_status: 'handed_over', handovers: [{ id: 12, evidence: request.postDataJSON().evidence, simulation: false, created_at: '2026-10-20T12:01:00Z' }], sales_actions: { can_record_payment: false, can_handover: false, blocking_reasons: [] } }
        state = { ...state, revision: order.revision, can_handover: false }
      }
      if (options.lostHandoverReply && handoverCommands.length === 1) return route.abort('connectionreset')
      return route.fulfill({ json: order })
    }
    if (path.endsWith('/orders/321')) return route.fulfill({ json: order })
    if (path.endsWith('/321/fulfillment')) return route.fulfill({ json: { items: order.items } })
    if (path.endsWith('/readiness')) return route.fulfill({ json: { mode: 'mock_only', available: true, blocking_reasons: [], cash_registers: [{ id: 'MOCK-KASA-1', label: 'Mock register', credential_kind: 'mock', shift_status: 'open', shift_revision: 1 }] } })
    if (path.endsWith('/returns') || path.endsWith('/fiscal-documents') || path.endsWith('/qr-payment-attempts')) return route.fulfill({ json: [] })
    return route.fulfill({ json: { items: [], total: 0 } })
  })
  return { commands, handoverCommands, pdfHeaders, setTruth: (value: string) => { truth = value; state = { ...state, revision: state.revision + 1 } }, snapshot: () => ({ order, state, handovers, stateReads }) }
}

for (const image of ['legacy', 'processed'] as const) {
  test(`master POS uses the ${image} product photo when an older order has no snapshot or gallery`, async ({ page }) => {
    await setup(page, true, { historical: true })
    const legacyUrl = '/master-pos-legacy.svg'
    const processedUrl = '/master-pos-processed.svg'
    const expectedUrl = image === 'processed' ? processedUrl : legacyUrl
    await page.route('**/api/v1/backoffice/products/8/images', route => route.fulfill({ json: [] }))
    await page.route('**/api/v1/backoffice/products/8', route => route.fulfill({
      json: {
        id: 8,
        image_url: legacyUrl,
        images: [],
        display_image_urls: [expectedUrl],
      },
    }))
    await page.route('**/master-pos-*.svg', route => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="green"/></svg>',
    }))

    await page.goto('/orders/321')
    const item = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Master mono fixture shampoo', exact: true }) })
    const photo = item.locator('img')
    await expect(photo).toBeVisible()
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => ({
      path: new URL(img.src).pathname,
      width: img.naturalWidth,
    }))).toEqual({ path: expectedUrl, width: 32 })
  })
}

test('live master transport fixture: validated QR → pending receipt → authenticated PDF → explicit handover', async ({ page }) => {
  const fixture = await setup(page)
  await page.goto('/orders/321')
  const panel = page.getByRole('region', { name: 'mono → Checkbox', exact: true })
  await expect(panel).toBeVisible()
  await expect(page.getByRole('region', { name: 'monobank QR MOCK', exact: true })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Створити QR для оплати', exact: true }).click()
  await expect(panel.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  await expect(panel.getByRole('link')).toHaveAttribute('href', 'https://pay.mbnk.biz/fixture-invoice-321')
  await expect(panel.getByRole('combobox')).toHaveCount(0)
  await expect(panel.getByText(/MOCK|Змоделювати/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Підтвердити видачу', exact: true })).toHaveCount(0)
  fixture.setTruth('paid_receipt_pending')
  await expect(panel.getByText('Оплату підтверджено. Очікуємо чек;', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Підтвердити видачу', exact: true })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Перевірити статус', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Перевірити статус', exact: true })).toBeEnabled()
  fixture.setTruth('receipt_issued')
  await expect(panel.getByText('Оплату та чек підтверджено.', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Підстава видачі')).toBeVisible()
  expect(fixture.snapshot().handovers).toBe(0)
  const popup = page.waitForEvent('popup')
  await panel.getByRole('button', { name: 'Відкрити PDF-чек', exact: true }).click()
  const preview = await popup
  await expect.poll(() => fixture.pdfHeaders.length).toBe(1)
  const [pdfRequest] = fixture.pdfHeaders
  if (!pdfRequest) throw new Error('Expected one authenticated PDF request')
  expect(pdfRequest.cookie?.split(/;\s*/)).toContain(`${sessionCookie}=${sessionToken}`)
  expect(pdfRequest['x-expected-principal']).toBe(`admin:${actorFixture(true).id}`)
  expect(pdfRequest.authorization).toBeUndefined()
  await expect.poll(() => page.evaluate(() => (window as any).__masterMonoPdfArtifacts)).toEqual([{ type: 'application/pdf', bytes: Array.from(new TextEncoder().encode(pdfFixture)) }])
  await preview.close()
  await page.getByLabel('Підстава видачі').fill('fixture explicit handover')
  await expect(page.getByRole('button', { name: 'Підтвердити видачу', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Підтвердити видачу', exact: true }).click()
  await expect(page.getByText('Видачу підтверджено. Продаж завершено.', { exact: true })).toBeVisible()
  expect(fixture.snapshot().handovers).toBe(1)
  expect(fixture.commands.map(item => item.operation)).toEqual(['start', 'refresh'])
  for (const command of fixture.commands) { expect(command.key).toBeTruthy(); expect(command.body.expected_revision).toBeGreaterThan(0) }
})

test('opening an already bound POS order shows the exact short URL without another payment command', async ({ page }) => {
  const paymentUrl = 'https://pay.mbnk.biz/synthetic-short-token'
  const fixture = await setup(page, true, { existingPaymentUrl: paymentUrl })
  await page.setViewportSize({ width: 390, height: 844 })
  await Promise.all([
    page.waitForResponse(response => response.ok() && response.request().method() === 'GET'
      && new URL(response.url()).pathname === '/api/v1/backoffice/master-mono/orders/321'),
    page.goto('/orders/321'),
  ])
  const panel = page.getByRole('region', { name: 'mono → Checkbox', exact: true })
  const qr = panel.getByRole('img', { name: 'QR для оплати mono' })
  const link = panel.getByRole('link', { name: 'Відкрити платіжне посилання' })
  await expect(qr).toBeVisible()
  await expect(link).toHaveAttribute('href', paymentUrl)
  await expect(panel.getByRole('button', { name: 'Створити QR для оплати', exact: true })).toHaveCount(0)
  fixture.setTruth('paid_receipt_pending')
  await expect(panel.getByText(/Оплату підтверджено\. Очікуємо чек/)).toBeVisible()
  await expect(qr).toHaveCount(0)
  await expect(link).toHaveCount(0)
  expect(fixture.commands).toEqual([])
  expect(fixture.handoverCommands).toEqual([])
})

test('administrator retains legacy POS QR without querying master-only endpoint', async ({ page }) => {
  const fixture = await setup(page, false)
  await page.goto('/orders/321')
  await expect(page.getByRole('region', { name: 'monobank QR MOCK', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'mono → Checkbox', exact: true })).toHaveCount(0)
  expect(fixture.snapshot().stateReads).toBe(0)
})


test('unknown creation blocks another start, QR, and handover while polling GET', async ({ page }) => {
  const fixture = await setup(page, true, { unknown: true })
  await page.goto('/orders/321')
  const panel = page.getByRole('region', { name: 'mono → Checkbox', exact: true })
  await panel.getByRole('button', { name: 'Створити QR для оплати', exact: true }).click()
  await expect(panel.getByText('Перевіряємо створення рахунку. Не створюйте повторну оплату; зверніться до адміністратора.', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Створити QR для оплати', exact: true })).toHaveCount(0)
  await expect(panel.getByRole('img')).toHaveCount(0)
  await expect(panel.getByRole('link')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Підтвердити видачу', exact: true })).toHaveCount(0)
  const reads = fixture.snapshot().stateReads
  await expect.poll(() => fixture.snapshot().stateReads).toBeGreaterThan(reads)
  expect(fixture.commands.map(item => item.operation)).toEqual(['start'])
})

test('unsafe provider URL is never shown or encoded', async ({ page }) => {
  await setup(page, true, { unsafeUrl: true })
  await page.goto('/orders/321')
  const panel = page.getByRole('region', { name: 'mono → Checkbox', exact: true })
  await panel.getByRole('button', { name: 'Створити QR для оплати', exact: true }).click()
  await expect(panel.getByText('Очікуємо підтвердження оплати.', { exact: true })).toBeVisible()
  await expect(panel.getByRole('img')).toHaveCount(0)
  await expect(panel.getByRole('link')).toHaveCount(0)
})

test('historical simulated master sale is read-only without either simulator panel', async ({ page }) => {
  const fixture = await setup(page, true, { historical: true })
  await page.goto('/orders/321')
  await expect(page.getByRole('region', { name: 'Історичний тестовий продаж', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'mono → Checkbox', exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'monobank QR MOCK', exact: true })).toHaveCount(0)
  expect(fixture.snapshot().stateReads).toBe(0)
  expect(fixture.commands).toEqual([])
})


test('committed handover with lost reply retries the exact saved command after GET reports completed', async ({ page }) => {
  const fixture = await setup(page, true, { lostHandoverReply: true })
  await page.goto('/orders/321')
  const panel = page.getByRole('region', { name: 'mono → Checkbox', exact: true })
  await panel.getByRole('button', { name: 'Створити QR для оплати', exact: true }).click()
  fixture.setTruth('receipt_issued')
  await expect(page.getByLabel('Підстава видачі')).toBeVisible()
  await page.getByLabel('Підстава видачі').fill('explicit handover before lost reply')
  await page.getByRole('button', { name: 'Підтвердити видачу', exact: true }).click()
  await expect(page.getByText('Видачу підтверджено. Продаж завершено.', { exact: true })).toBeVisible()
  expect(fixture.snapshot().handovers).toBe(1)
  const retry = page.getByRole('button', { name: 'Повторити підтвердження видачі', exact: true })
  await expect(retry).toBeEnabled()
  await expect(page.getByLabel('Підстава видачі')).toBeDisabled()
  await retry.click()
  await expect(retry).toHaveCount(0)
  expect(fixture.handoverCommands).toHaveLength(2)
  expect(fixture.handoverCommands[1]).toEqual(fixture.handoverCommands[0])
  expect(fixture.handoverCommands[0]?.key).toBeTruthy()
  expect(fixture.snapshot().handovers).toBe(1)
  expect(fixture.snapshot().order.handovers).toHaveLength(1)
})

test('admin opens a paid POS order and reconciles a refund after the response is lost', async ({ page }) => {
  await setup(page, false)
  const order = { ...orderFixture(), status: 'completed', payment_status: 'paid', simulation: false }
  await page.route('**/api/v1/backoffice/orders/321', route => route.fulfill({ json: order }))
  let started = false
  let received = false
  let issued = false
  let writes = 0
  const response = () => ({
    revision: started ? 2 : 1,
    amount_minor: 12345,
    items: [{ name: 'POS shampoo', quantity: 1 }],
    money_status: started ? 'refunded' : 'not_started',
    receipt_status: issued ? 'issued' : started ? 'pending' : 'not_started',
    stock_status: received ? 'received' : 'awaiting_goods',
    receipt_url: null,
    can_start: !started,
    can_reconcile: started && !issued,
    can_receive: started && !received,
    reason: started ? 'Товар повернуто' : null,
  })
  await page.route('**/api/v1/backoffice/master-mono/orders/321/refund**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'GET') return route.fulfill({ json: response() })
    if (url.pathname.endsWith('/reconcile')) issued = true
    else if (url.pathname.endsWith('/receive')) received = true
    else {
      writes++
      expect(request.headers()['idempotency-key']).toBeTruthy()
      expect(request.postDataJSON()).toEqual({ expected_revision: 1, reason: 'Товар повернуто' })
      started = true
      return route.abort('connectionreset')
    }
    return route.fulfill({ json: response() })
  })

  const waitForRefund = () => page.waitForResponse(response => response.ok() && response.request().method() === 'GET'
    && new URL(response.url()).pathname === '/api/v1/backoffice/master-mono/orders/321/refund')
  await Promise.all([waitForRefund(), page.goto('/orders/321')])
  const refund = page.getByRole('heading', { name: 'Повернення через Mono' }).locator('..')
  await expect(refund.getByText('POS shampoo × 1')).toBeVisible()
  await refund.getByLabel('Причина повернення').fill('Товар повернуто')
  await refund.getByLabel('Підтверджую повне повернення коштів').check()
  await refund.getByRole('button', { name: 'Повернути кошти' }).click()
  await refund.getByRole('button', { name: 'Оновити стан' }).click()
  await expect(refund.getByText('Кошти повернено')).toBeVisible()
  await expect(refund.getByText('Очікується підтвердження')).toBeVisible()
  await refund.getByRole('button', { name: 'Звірити повернення' }).click()
  await expect(refund.getByText('Чек підтверджено')).toBeVisible()
  let dpsReads = 0
  await page.route('**/api/v1/backoffice/master-mono/orders/321/dps', async route => {
    expect(route.request().method()).toBe('GET')
    dpsReads++
    return route.fulfill({ json: {
      sale: { status: 'accepted', fiscal_code: 'fixture-sale', is_sent_dps: true, response_status: 'OK', response_id: 'sale-response' },
      refund: { status: 'rejected', is_sent_dps: false, response_status: 'INVALID', response_error_message: 'Тестова відповідь ДПС' },
    } })
  })
  await refund.getByRole('button', { name: 'Перевірити відповідь ДПС' }).click()
  await expect(refund.getByText('ДПС прийняла чек', { exact: true })).toBeVisible()
  await expect(refund.getByText('ДПС відхилила чек', { exact: true })).toBeVisible()
  await expect(refund.getByText('Тестова відповідь ДПС', { exact: true })).toBeVisible()
  expect(dpsReads).toBe(1)
  await refund.getByRole('button', { name: 'Підтвердити приймання товару на склад' }).click()
  await expect(refund.getByText('Товар прийнято')).toBeVisible()
  await Promise.all([waitForRefund(), page.reload()])
  await expect(refund.getByText('Товар прийнято')).toBeVisible()
  expect(writes).toBe(1)
})
