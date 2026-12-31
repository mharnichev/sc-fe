import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library'
import { test, expect, type Page } from '@playwright/test'
import type { PosCheckout } from '../types/posSale'
const offer = {barbershop_price:'310.00',effective_shop_price:'720.00',id:101,name:'Reuzel Blue',brand_name:'Reuzel',sku:'R-001',barcode:'00000101',image_url:'/media/pos-test.svg',display_image_urls:['/media/pos-test.svg?front','/media/pos-test.svg?side'],variant_label:'113 г',amount_minor:31000,currency:'UAH',available_quantity:2,can_sell:true,blocking_reasons:[]}
const uuid='22222222-2222-4222-8222-222222222222'
async function setup(page:Page, options:{role?:'master'|'admin';cash?:boolean;rolePrices?:boolean;unlinkedMaster?:boolean;lostCreate?:boolean;priceChange?:boolean;lostHandover?:boolean;manualRefresh?:boolean; secondOffer?:boolean; lostBeforeCommit?:boolean; promotions?:boolean; projectCheckout?: (checkout: PosCheckout) => PosCheckout; verifyCheckout?: (checkout: PosCheckout) => PosCheckout | null}={}) {
 const role=options.role || 'master', user={id:role==='admin'?18:17,is_active:true,is_superuser:role==='admin',role:role==='admin'?'admin':options.unlinkedMaster?'master':'barber',master_id:role==='admin'||options.unlinkedMaster?null:42,can_record_sales:true,can_accept_qr_payments:true,email:'synthetic@example.test'}
 let current:any=null, revoked=false, paused=false, handovers=0, creates=0
 const firstRevision='1'.repeat(64), changedRevision='2'.repeat(64)
 function quote(items: {product_id:number; quantity:number}[], code: string | null, promotion: number | null, changed = false) {
  const priced = items.map(item => {
   const automatic = options.promotions && item.product_id === 101
   const selected = promotion === 12 && item.product_id === 102
   const base = options.rolePrices ? (role === 'master' ? 49900 : 72000) : changed ? 32000 : 31000
   const net = options.rolePrices ? (code ? (role === 'master' ? 39900 : 60000) : role === 'master' ? 44900 : 65000) : code ? 28000 : selected ? 27000 : automatic ? 29000 : base
   return {...item, base_unit_minor: base, unit_minor: net, subtotal_minor: base * item.quantity,
    discount_minor: (base - net) * item.quantity, amount_minor: net * item.quantity,
    discount_source: code ? 'promo_code' : selected ? 'selected_promotion' : automatic ? 'automatic' : null,
    promotion_id: code ? 77 : selected ? 12 : automatic ? 11 : null,
    promotion_name: code ? 'Синтетична акція' : selected ? 'Акція для Green' : automatic ? 'Автоакція Blue' : null, promotion_code: code}
  })
  const subtotal = priced.reduce((sum,item) => sum + item.quantity * item.base_unit_minor, 0)
  const amount = priced.reduce((sum,item) => sum + item.quantity * item.unit_minor, 0)
  return {items:priced, currency:'UAH', subtotal_minor:subtotal, discount_minor:subtotal-amount, amount_minor:amount, applied_promo_code:code, promotion_id:promotion,
   available_promotions:options.promotions && items.some(item=>item.product_id===102) ? [{id:12,name:'Акція для Green',product_ids:[102]}] : [],
   quote_revision:changed ? changedRevision : firstRevision}
 }
 const requests:{path:string;method:string;body:any;key?:string;query:URLSearchParams}[]=[], external:string[]=[], consoleErrors:string[]=[]
 page.on('pageerror',e=>consoleErrors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('Failed to resolve component'))consoleErrors.push(m.text())})
 await page.addInitScript(user=>localStorage.setItem('backoffice-auth',JSON.stringify({accessToken:'synthetic-only',user})),user)
 await page.route('**/*',async route=>{
  const req=route.request(), url=new URL(req.url())
  if(!['127.0.0.1','localhost'].includes(url.hostname)){external.push(url.origin);return route.abort()}
  if(url.pathname==='/media/pos-test.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="white"/><circle cx="32" cy="32" r="22" fill="navy"/></svg>'})
  if(!url.pathname.includes('/api/v1/'))return route.continue()
  if(url.pathname.endsWith('/auth/me'))return route.fulfill({json:user})
  if(url.pathname.endsWith('/receipt/pdf'))return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\n%%EOF'})
  if(url.pathname.endsWith('/backoffice/products/101/images')) {
   requests.push({path:url.pathname,method:req.method(),body:null,query:url.searchParams})
   return route.fulfill({json:[
    {id:3,product_id:101,sort_order:30,is_active:false,image_url:'/media/pos-test.svg?inactive'},
    {id:2,product_id:101,sort_order:20,is_active:true,image_url:'/media/pos-test.svg?side'},
    {id:1,product_id:101,sort_order:10,is_active:true,image_url:'/media/pos-test.svg?front'},
   ]})
  }
  const posPrefix = '/backoffice/pos'
  const posIndex = url.pathname.indexOf(posPrefix + '/')
  if (posIndex < 0) return route.fulfill({json:[]})
  const path = url.pathname.slice(posIndex + posPrefix.length)
  const body = req.postData() ? req.postDataJSON() : null
  requests.push({path,method:req.method(),body,key:req.headers()['idempotency-key'],query:url.searchParams})
  if(revoked)return route.fulfill({status:403,json:{detail:{code:'permission_denied'}}})
  if(path==='/capabilities')return route.fulfill({json:{mode:'mono_checkbox',currency:'UAH',max_quantity:1,cart_limits:{max_items:100,max_quantity:100},can_search:true,can_start:!paused,can_start_cash:options.cash === true,can_view_admin_sales:role==='admin',automatic_reconciliation_enabled:options.manualRefresh !== true,poll_after_ms:30000,blocking_reasons:[]}})
  if(path==='/products')return route.fulfill({json:{items:[{...offer,...(options.rolePrices ? {barbershop_price:'499.00',effective_shop_price:role==='admin'?'720.00':null,amount_minor:role==='admin'?65000:44900} : {})},{...offer,id:102,name:'Reuzel Green',sku:'R-002',barcode:'00000102',available_quantity:options.secondOffer?4:0,can_sell:!!options.secondOffer}],total:2,page:1,page_size:20}})
  if(path==='/checkouts/active')return route.fulfill({json:{items:current&&current.status!=='completed'?[current]:[],total:current?1:0,page:1,page_size:20}})
  if(path.startsWith('/checkouts/by-intent/'))return current?route.fulfill({json:current}):route.fulfill({status:404,json:{detail:{code:'missing'}}})
  if(path==='/cart/quote') {
   if(body.promo_code && body.promo_code !== 'SYNTHETIC')return route.fulfill({status:409,json:{detail:{code:'promo_not_applicable'}}})
   if (body.promotion_id && !body.items.some((item:{product_id:number})=>item.product_id===102))return route.fulfill({status:409,json:{detail:{code:'promotion_not_applicable'}}})
   return route.fulfill({json:quote(body.items,body.promo_code,body.promotion_id)})
  }
  if(path==='/checkouts'){
   creates++
   if(options.lostBeforeCommit&&creates===1)return route.abort('failed')
   if(options.priceChange && body.quote_revision!==changedRevision)return route.fulfill({status:409,json:{detail:{code:'price_changed',current_quote:quote(body.items,body.promo_code,body.promotion_id,true)}}})
   const priced=quote(body.items,body.promo_code,body.promotion_id,options.priceChange)
   current={checkout_id:uuid,intent_id:body.intent_id,order_id:9001,revision:3,created_at:'2026-11-06T10:00:00Z',employee:{user_id:user.id,master_id:user.master_id,display_name:'Synthetic seller'},items:priced.items.map(item=>({...item,name:item.product_id===101?offer.name:'Reuzel Green',sku:offer.sku,barcode:offer.barcode,image_url:offer.image_url,variant_label:offer.variant_label,total_minor:item.unit_minor*item.quantity})),order_status:'pending',amount_minor:priced.amount_minor,currency:'UAH',status:'awaiting_payment',payment:{provider:'monobank',status:'pending',invoice_id:'POS_SYNTHETIC_INVOICE_101',confirmed_at:null,qr_payload:'https://pay.mbnk.biz/POS_SYNTHETIC_INVOICE_101'},receipt:{issuer:'checkbox',status:'not_requested',recorded_at:null,pdf_url:null},handover:{status:'not_ready',actor_user_id:null,handed_over_at:null},actions:{can_resume:false,can_refresh:true,can_handover:false,can_recover_invoice:false,can_start_new:false},poll_after_ms:30000,blocking_reasons:[]}
   if (options.projectCheckout) current = options.projectCheckout(current)
   if(options.lostCreate&&creates===1)return route.abort('failed')
   return route.fulfill({status:201,json:current})
  }
  if(path.endsWith('/handover')){handovers++;current={...current,revision:current.revision+1,status:'completed',order_status:'completed',handover:{status:'handed_over',actor_user_id:user.id,handed_over_at:'2026-11-06T10:05:00Z'},actions:{...current.actions,can_handover:false,can_start_new:true}};if(options.lostHandover&&handovers===1)return route.abort('failed');return route.fulfill({json:current})}
  if (path.endsWith('/verify-invoice') && options.verifyCheckout) {
   const verified = options.verifyCheckout(current)
   if (!verified) return route.fulfill({ status: 503, json: { detail: { code: 'master_mono_candidate_unavailable' } } })
   current = verified
   return route.fulfill({ json: current })
  }
  if(path.startsWith('/checkouts/'))return route.fulfill({json:current})
  if(path.startsWith('/sales')){
   if(role!=='admin')return route.fulfill({status:403,json:{detail:{code:'permission_denied'}}})
   const summary={order_id:7001,checkout_id:null,intent_id:null,created_at:'2026-11-06T10:00:00Z',employee:{user_id:17,master_id:42,display_name:'Інший продавець'},items:[{product_id:101,name:'Reuzel Blue',sku:'R-001',quantity:2,unit_minor:31000,total_minor:62000},{product_id:102,name:'Reuzel Green',sku:'R-002',quantity:3,unit_minor:20000,total_minor:60000}],amount_minor:122000,currency:'UAH',order_status:'completed',status:'completed',payment_status:'paid',receipt_status:'accepted',handover_status:'handed_over',source:'existing_mono_pos'}
   if(path==='/sales')return route.fulfill({json:{items:[summary],total:21,page:Number(url.searchParams.get('page')||1),page_size:20}})
   return route.fulfill({json:{...summary,payment:{provider:'monobank',status:'paid',invoice_id:'synthetic',confirmed_at:'2026-11-06T10:01:00Z',qr_payload:null},receipt:{issuer:'checkbox',status:'accepted',recorded_at:'2026-11-06T10:02:00Z',pdf_url:null},handover:{status:'handed_over',actor_user_id:17,handed_over_at:'2026-11-06T10:05:00Z'},actions:{can_resume:false,can_refresh:false,can_handover:false,can_recover_invoice:false,can_start_new:false}}})
  }
  return route.fulfill({status:404,json:{detail:{code:'missing'}}})
 })
 return {requests,external,consoleErrors,get current(){return current},get handovers(){return handovers},truth(status:'pending'|'receipt_error'|'ready'|'unknown'){
  current={...current,revision:current.revision+1,status:status==='ready'?'ready_to_handover':status==='unknown'?'requires_review':'paid_receipt_pending',payment:{...current.payment,status:status==='unknown'?'unknown':'paid',qr_payload:status==='unknown'?current.payment.qr_payload:null},receipt:{...current.receipt,status:status==='ready'?'accepted':status==='receipt_error'?'failed':'pending',pdf_url:status==='ready'?'/api/v1/backoffice/master-mono/orders/9001/receipt/pdf':null},handover:{...current.handover,status:status==='ready'?'ready':'not_ready'},actions:{...current.actions,can_handover:status==='ready'}}
 },revoke(){revoked=true},pause(){paused=true}}
}
async function openHistoryFilters(page:Page) {
 const trigger=page.getByRole('button',{name:/^Фільтри/})
 if((page.viewportSize()?.width ?? 1280)<768) await trigger.click()
}
async function openCurrent(page:Page) { await page.getByRole('button', { name: 'Поточний продаж · Відкрити', exact: true }).click() }
async function select(page:Page){await page.getByLabel('Знайти товар',{exact:true}).fill('00000101');await page.getByLabel('Знайти товар',{exact:true}).press('Enter');await page.getByRole('button',{name:/Додати: Reuzel Blue/}).click();await page.getByRole('region',{name:'Панель кошика'}).getByText('310,00', {exact:false}).waitFor();await page.getByRole('button',{name:'Перейти до оплати',exact:true}).click()}

const opaquePaymentUrl = 'https://pay.mbnk.biz/i/pay?session=synthetic%2Btoken%3D'
const shortPaymentUrl = 'https://pay.mbnk.biz/sensitive-provider-data-never-log'
const attestedPaymentUrl = 'https://pay.merchant-fixture.net/pay/a%2FB?token=%2B%3D'
const attestedSource = 'mono_authenticated_create_v1' as const
const providerInvoiceId = 'p2_synthetic_provider'
const fixtureExpiry = () => new Date(Date.now() + 600_000).toISOString()

for (const [kind, paymentUrl, source] of [
  ['nested opaque legacy', opaquePaymentUrl, null],
  ['short opaque legacy', shortPaymentUrl, null],
  ['authenticated create response', attestedPaymentUrl, attestedSource],
] as const) {
test(`authorized master gets a QR for the exact verified ${kind} URL after one checkout`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await setup(page, {
    projectCheckout: checkout => ({
      ...checkout,
      payment: { ...checkout.payment, invoice_id: providerInvoiceId, qr_payload: paymentUrl,
        payment_url_source: source, payment_url_expires_at: source ? fixtureExpiry() : null },
    }),
  })
  await page.goto('/orders/pos')
  await select(page)

  const sale = page.getByRole('region', { name: 'Поточний продаж' })
  const qr = sale.getByRole('img', { name: 'QR для оплати mono' })
  await expect(qr).toBeVisible()
  await expect(sale.getByText(/адміністратор/i)).toHaveCount(0)
  const screenshot = await qr.screenshot({ path: testInfo.outputPath('opaque-mono-qr.png') })
  const rendered = await page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const rgba = context.getImageData(0, 0, image.width, image.height).data
    const pixels = Array.from({ length: image.width * image.height }, (_, i) => {
      const offset = i * 4
      return (rgba[offset]! << 16) | (rgba[offset + 1]! << 8) | rgba[offset + 2]!
    })
    return { width: image.width, height: image.height, pixels }
  }, Array.from<number>(screenshot))
  const pixels = new RGBLuminanceSource(Int32Array.from(rendered.pixels), rendered.width, rendered.height)
  const decoded = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(pixels))).getText()
  expect(decoded).toBe(paymentUrl)
  expect(await page.evaluate(() => localStorage.getItem('sc-pos:v1:17'))).not.toContain(paymentUrl)
  expect(fixture.requests.filter(request => request.method === 'POST' && request.path.startsWith('/checkouts'))
    .map(request => request.path)).toEqual(['/checkouts'])
  expect(fixture.external).toEqual([])
})
}

for (const [name, qrPayload, orderStatus, paymentStatus, invoiceId, source] of [
  ['unattested new host', attestedPaymentUrl, 'pending', 'pending'],
  ['credentials', 'https://pay.merchant-fixture.net@other.net/i/pay', 'pending', 'pending', undefined, attestedSource],
  ['explicit port', 'https://pay.merchant-fixture.net:443/i/pay', 'pending', 'pending', undefined, attestedSource],
  ['obfuscated loopback', 'https://0x7f000001/i/pay', 'pending', 'pending', undefined, attestedSource],
  ['unsafe path', 'https://pay.merchant-fixture.net/i/%2e%2e/pay?session=synthetic', 'pending', 'pending', undefined, attestedSource],
  ['malformed encoding', 'https://pay.merchant-fixture.net/i/pay?session=bad%zz', 'pending', 'pending', undefined, attestedSource],
  ['missing invoice identity', attestedPaymentUrl, 'pending', 'pending', null, attestedSource],
  ['missing URL', null, 'pending', 'pending'],
  ['paid', shortPaymentUrl, 'paid', 'paid'],
  ['cancelled', attestedPaymentUrl, 'cancelled', 'pending', undefined, attestedSource],
] as const) {
  test(`POS omits the payment QR for ${name}`, async ({ page }) => {
    const fixture = await setup(page, {
      projectCheckout: checkout => ({
        ...checkout,
        order_status: orderStatus,
        payment: { ...checkout.payment, status: paymentStatus, qr_payload: qrPayload,
          invoice_id: invoiceId === null ? null : checkout.payment.invoice_id,
          payment_url_source: source, payment_url_expires_at: source ? fixtureExpiry() : null },
      }),
    })
    await page.goto('/orders/pos')
    await select(page)
    const sale = page.getByRole('region', { name: 'Поточний продаж' })
    await expect(sale.getByRole('heading', { name: 'Стан продажу' })).toBeVisible()
    await expect(sale.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
    if (orderStatus === 'pending') {
      await expect(sale.getByText(/QR для оплати поки недоступний/)).toBeVisible()
      await sale.getByRole('button', { name: invoiceId === null ? 'Оновити' : 'Дані продажу', exact: true }).click()
      await expect.poll(() => fixture.requests.filter(request => request.method === 'GET' && request.path === `/checkouts/${uuid}`).length).toBe(1)
    }
    expect(fixture.requests.filter(request => request.method === 'POST' && request.path.startsWith('/checkouts'))
      .map(request => request.path)).toEqual(['/checkouts'])
    expect(fixture.external).toEqual([])
  })
}

test('an attested QR disappears when its bank validity ends even with manual reconciliation', async ({ page }) => {
  const now = Date.now()
  await page.clock.install({ time: now })
  const expiry = new Date(now + 12_000).toISOString()
  const fixture = await setup(page, {
    manualRefresh: true,
    projectCheckout: checkout => ({ ...checkout, payment: {
      ...checkout.payment, qr_payload: attestedPaymentUrl,
      payment_url_source: attestedSource, payment_url_expires_at: expiry,
    } }),
  })
  await page.goto('/orders/pos')
  await select(page)
  const qr = page.getByRole('img', { name: 'QR для оплати mono' })
  await expect(qr).toBeVisible()
  await page.clock.runFor(12_000)
  await expect(qr).toHaveCount(0)
  await expect(page.getByText(/QR для оплати поки недоступний/)).toBeVisible()
  expect(fixture.requests.filter(request => request.path === '/checkouts' && request.method === 'POST')).toHaveLength(1)
  expect(fixture.external).toEqual([])
})

test('the saved invoice can be verified after reload without creating another checkout', async ({ page }) => {
  let attempts = 0
  const fixture = await setup(page, {
    manualRefresh: true,
    projectCheckout: checkout => ({ ...checkout, status: 'requires_review', blocking_reasons: ['creation_unknown'],
      payment: { ...checkout.payment, status: 'unknown', invoice_id: null, qr_payload: null },
      actions: { ...checkout.actions, can_refresh: false, can_verify_invoice: true } }),
    verifyCheckout: checkout => ++attempts === 1 ? null : ({
      ...checkout, revision: checkout.revision + 1, status: 'awaiting_payment', blocking_reasons: [],
      payment: { ...checkout.payment, status: 'pending', invoice_id: providerInvoiceId,
        qr_payload: attestedPaymentUrl, payment_url_source: attestedSource, payment_url_expires_at: fixtureExpiry() },
      actions: { ...checkout.actions, can_refresh: true, can_verify_invoice: false },
    }),
  })
  await page.goto('/orders/pos')
  await select(page)
  const verify = page.getByRole('button', { name: 'Перевірити оплату', exact: true })
  const qr = page.getByRole('img', { name: 'QR для оплати mono' })
  await expect(qr).toHaveCount(0)
  await verify.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Результат ще не підтверджено' })).toBeVisible()
  await page.reload();await openCurrent(page)
  await expect(verify).toBeEnabled()
  expect(attempts).toBe(1)
  await expect(qr).toHaveCount(0)
  await verify.click()
  await expect(qr).toBeVisible()
  const posts = fixture.requests.filter(request => request.method === 'POST' && request.path.startsWith('/checkouts'))
  expect(posts.map(({ path }) => path)).toEqual(['/checkouts', '/checkouts/' + uuid + '/verify-invoice', '/checkouts/' + uuid + '/verify-invoice'])
  const [, verification, retry] = posts
  if (!verification || !retry) throw new Error('Expected both invoice verification requests')
  expect(verification.key).toBeTruthy()
  expect(verification.key).toBe(retry.key)
  expect(verification.body).toEqual({ expected_revision: 3 })
  expect(retry.body).toEqual(verification.body)
  expect(await page.evaluate(() => localStorage.getItem('sc-pos:v1:17'))).not.toContain(attestedPaymentUrl)
  expect(fixture.external).toEqual([])
})

for(const role of ['master','admin'] as const)test(`${role}: same cart sale, QR, backend receipt then one automatic completion`,async({page})=>{
 await page.clock.install();const f=await setup(page,{role,cash:true,lostHandover:true});await page.goto('/orders/pos')
 expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
 await select(page);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toBeVisible();expect(f.requests.find(r=>r.path==='/products')?.query.get('q')).toBe('00000101')
 const create=f.requests.find(r=>r.path==='/checkouts')!;expect(Object.keys(create.body).sort()).toEqual(['currency','intent_id','items','promo_code','promotion_id','quote_revision']);expect(create.body.items).toEqual([{product_id:101,quantity:1}]);expect(f.current.employee.user_id).toBe(role==='admin'?18:17)
 f.truth('pending');await page.clock.runFor(30000);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toHaveCount(0);await expect(page.getByText(/Повторно платити не потрібно/)).toBeVisible();await expect(page.getByRole('button',{name:'Товар видано',exact:true})).toHaveCount(0)
 f.truth('receipt_error');await page.clock.runFor(30000);await expect(page.getByText('Чек затримується',{exact:true})).toBeVisible();expect(f.requests.filter(r=>r.path==='/checkouts')).toHaveLength(1)
 f.truth('ready');await page.clock.runFor(30000);await expect.poll(()=>f.handovers).toBe(1)
 await expect(page.getByRole('button',{name:'Оновити',exact:true})).toBeVisible();await page.reload();await openCurrent(page);await expect(page.getByText('Продаж завершено.',{exact:true})).toBeVisible();expect(f.handovers).toBe(1)
 await expect(page.getByRole('button',{name:'Новий продаж',exact:true})).toBeVisible();expect(f.external).toEqual([]);expect(f.consoleErrors).toEqual([])
})
test('changed price is confirmed explicitly and the same intent/key survives reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await setup(page, { priceChange: true })
  await page.goto('/orders/pos')
  await select(page)
  await expect(page.getByText('Розрахунок кошика змінився', { exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('changed-quote-master-dark-390.png'), animations: 'disabled' })

  const first = fixture.requests.find(request => request.path === '/checkouts')
  if (!first) throw new Error('Expected the initial checkout request')
  await page.reload()
  await openCurrent(page)
  expect(fixture.requests.filter(request => request.path === '/checkouts')).toHaveLength(1)

  await page.getByRole('button', { name: 'Погоджуюсь на нову суму' }).click()
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  const [, confirmed] = fixture.requests.filter(request => request.path === '/checkouts')
  if (!confirmed) throw new Error('Expected the checkout request with the confirmed price')
  expect(confirmed.key).toBe(first.key)
  expect(confirmed.body.intent_id).toBe(first.body.intent_id)
  expect(confirmed.body.quote_revision).toBe('2'.repeat(64))
})
test('lost create resumes by intent; unknown state cannot expose QR or offer a new invoice',async({page})=>{
 await page.setViewportSize({width:390,height:844});const f=await setup(page,{lostCreate:true,manualRefresh:true});await page.goto('/orders/pos');await select(page);await expect(page.getByRole('button',{name:'Відновити цей продаж',exact:true})).toBeVisible();await page.reload();await openCurrent(page);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toBeVisible();expect(f.requests.filter(r=>r.path==='/checkouts')).toHaveLength(1);f.truth('unknown');await page.getByRole('button',{name:'Оновити стан',exact:true}).click();await expect(page.getByText(/Оплату не підтверджено/)).toBeVisible();await page.screenshot({path:test.info().outputPath('unknown-master-dark-390.png'),animations:'disabled'});await expect(page.getByRole('img',{name:'QR для оплати mono'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Новий продаж',exact:true})).toHaveCount(0)
})
test('revoked access suppresses QR and all handover actions',async({page})=>{
 const f=await setup(page,{manualRefresh:true});await page.goto('/orders/pos');await select(page);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toBeVisible();f.revoke();await page.getByRole('button',{name:'Оновити стан',exact:true}).click();await expect(page.getByText(/Доступ до продажу втрачено/)).toBeVisible();await expect(page.getByRole('img',{name:'QR для оплати mono'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Товар видано',exact:true})).toHaveCount(0)
})
test('admin history preserves multi-item quantities and sends server filters before paging',async({page})=>{
 const f=await setup(page,{role:'admin'});await page.goto('/admin/product-sales');await expect(page.getByRole('cell',{name:'7001',exact:true})).toBeVisible();await expect(page.getByText('Reuzel Blue × 2',{exact:true})).toBeVisible();await openHistoryFilters(page);await page.getByLabel('Пошук продажу').fill('Reuzel');await page.getByLabel('Статус замовлення',{exact:true}).click();await page.getByRole('option',{name:'Завершено',exact:true}).click();await page.getByRole('button',{name:'Застосувати',exact:true}).click();await expect.poll(()=>f.requests.filter(r=>r.path==='/sales'&&r.query.get('order_status')==='completed').length).toBe(1);await page.getByRole('button',{name:'Далі',exact:true}).click();await expect.poll(()=>f.requests.filter(r=>r.path==='/sales'&&r.query.get('page')==='2'&&r.query.get('order_status')==='completed').length).toBe(1);await page.getByRole('button',{name:'Деталі продажу #7001'}).click();const dialog=page.getByRole('dialog',{name:'Деталі продажу'});await expect(dialog.getByText('Існуючий реальний mono-продаж · Лише перегляд',{exact:true})).toBeVisible();await expect(dialog.getByText('Reuzel Green · 3 шт.',{exact:true})).toBeVisible();expect(f.requests.every(r=>r.method==='GET')).toBe(true)
})
test('master cannot fetch admin history',async({page})=>{
 const f=await setup(page);await page.goto('/admin/product-sales');await expect(page).toHaveURL(/orders\/pos/);expect(f.requests.some(r=>r.path.startsWith('/sales'))).toBe(false)
})
for(const role of ['master','admin'] as const)test(`render ${role} dark at 320/390/1440`,async({page},testInfo)=>{
 const f=await setup(page,{role});await page.goto('/orders/pos');await select(page);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toBeVisible();const measurements=[]
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:900});const qr=page.getByRole('img',{name:'QR для оплати mono'});const box=await qr.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(240);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);await expect(page.locator('html')).toHaveCSS('color-scheme','dark');measurements.push({width,qr:box,overflow:await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)});await page.screenshot({path:test.info().outputPath(`pos-${role}-dark-${width}.png`),fullPage:true})}
 await testInfo.attach('measurements',{body:JSON.stringify(measurements),contentType:'application/json'});expect(f.external).toEqual([]);expect(f.consoleErrors).toEqual([])
})


test('master can edit a priced cart while payment is unavailable, without creating a checkout', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await setup(page, { role: 'master' })
  fixture.pause()
  await page.goto('/orders/pos')
  const search = page.getByLabel('Знайти товар', { exact: true })
  await search.fill('Reuzel')
  await search.press('Enter')
  const add = page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
  await expect(add).toBeEnabled()
  await add.click()
  await expect(page.getByText('Оплата тимчасово недоступна. Товари можна додавати в кошик.')).toBeVisible()
  const bar = page.getByRole('region', { name: 'Панель кошика' })
  await expect(bar.getByText('Кошик · 1 шт.')).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  await bar.getByRole('button', { name: /Відкрити кошик/ }).click()
  const cart = page.getByRole('dialog', { name: 'Кошик', exact: true })
  const increase = cart.getByRole('button', { name: 'Збільшити кількість: Reuzel Blue' })
  await increase.click()
  await expect(cart.getByText('2', { exact: true })).toBeVisible()
  await expect(increase).toBeDisabled()
  await expect.poll(() => fixture.requests.filter(request => request.path === '/cart/quote').at(-1)?.body.items).toEqual([{ product_id: 101, quantity: 2 }])
  await expect(cart.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('paused-master-cart-390.png'), animations: 'disabled' })
  await cart.getByRole('button', { name: 'Зменшити кількість: Reuzel Blue' }).click()
  await expect(cart.getByText('1', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await add.click()
  await expect(bar.getByText('Кошик · 2 шт.')).toBeVisible()
  await expect(add).toBeDisabled()
  expect(fixture.requests.filter(request => request.method === 'POST' && request.path === '/checkouts')).toEqual([])
})

test('admin date filters and narrow read-only history are usable without page overflow',async({page},testInfo)=>{
 const f=await setup(page,{role:'admin'});await page.setViewportSize({width:320,height:900});await page.goto('/admin/product-sales')
 await openHistoryFilters(page)
 await expect(page.getByRole('dialog', { name: 'Фільтри продажів' })).toBeVisible()
 await page.getByLabel('ID працівника',{exact:true}).fill('17')
 await page.getByLabel('Продажі з',{exact:true}).click()
 const start=page.getByRole('dialog',{name:'Продажі з',exact:true})
 await expect(start).toBeVisible()
 const openOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
 await start.getByRole('button',{name:'5',exact:true}).first().click()
 await page.getByLabel('Продажі до',{exact:true}).click()
 await page.getByRole('dialog',{name:'Продажі до',exact:true}).getByRole('button',{name:'6',exact:true}).first().click()
 await page.getByRole('button',{name:'Застосувати',exact:true}).click()
 await expect.poll(()=>f.requests.filter(r=>r.path==='/sales'&&r.query.get('employee_user_id')==='17'&&r.query.has('date_from')&&r.query.has('date_to')).length).toBe(1)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBe(0)
 await page.screenshot({path:test.info().outputPath('admin-history-320.png'),fullPage:true})
 await testInfo.attach('history-calendar-measurement',{body:JSON.stringify({width:320,openOverflow,filters:Object.fromEntries(f.requests.filter(r=>r.path==='/sales').at(-1)!.query)}),contentType:'application/json'})
 expect(openOverflow).toBe(0)
})


test('master edits the cart while payments are unavailable without creating a checkout', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await setup(page, { role: 'master' })
  fixture.pause()
  await page.goto('/orders/pos')
  const search = page.getByLabel('Знайти товар', { exact: true })
  await search.fill('Reuzel')
  await search.press('Enter')
  const add = page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
  await expect(add).toBeEnabled()
  await add.click()
  await expect(page.getByText('Оплата тимчасово недоступна. Товари можна додавати в кошик.')).toBeVisible()
  const bar = page.getByRole('region', { name: 'Панель кошика' })
  await expect(bar.getByText('Кошик · 1 шт.')).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  await bar.getByRole('button', { name: /Відкрити кошик/ }).click()
  const cart = page.getByRole('dialog', { name: 'Кошик', exact: true })
  const increase = cart.getByRole('button', { name: 'Збільшити кількість: Reuzel Blue' })
  await increase.click()
  await expect(cart.getByText('2', { exact: true })).toBeVisible()
  await expect(increase).toBeDisabled()
  await expect.poll(() => fixture.requests.filter(request => request.path === '/cart/quote').at(-1)?.body.items).toEqual([{ product_id: 101, quantity: 2 }])
  await expect(cart.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('paused-master-cart-390.png'), animations: 'disabled' })
  await cart.getByRole('button', { name: 'Зменшити кількість: Reuzel Blue' }).click()
  await expect(cart.getByText('1', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await add.click()
  await expect(bar.getByText('Кошик · 2 шт.')).toBeVisible()
  await expect(add).toBeDisabled()
  expect(fixture.requests.filter(request => request.method === 'POST' && request.path === '/checkouts')).toEqual([])
})

test('pause creation after payment still restores and hands over the existing sale exactly once',async({page})=>{
 const f=await setup(page,{lostHandover:true});await page.goto('/orders/pos');await select(page);await expect(page.getByRole('img',{name:'QR для оплати mono'})).toBeVisible()
 f.truth('ready');f.pause();await page.reload();await openCurrent(page)
 const hand=page.getByRole('button',{name:'Завершити продаж',exact:true});await expect(hand).toBeEnabled()
 await page.screenshot({path:test.info().outputPath('paused-ready-mobile.png'),fullPage:true})
 await hand.evaluate((button:HTMLButtonElement)=>{button.click();button.click()});await expect(page.getByRole('button',{name:'Оновити',exact:true})).toBeVisible()
 const sent=f.requests.find(r=>r.path.endsWith('/handover'))!;expect(sent.key).toMatch(/^[0-9a-f-]{36}$/)
 await page.reload();await openCurrent(page);await expect(page.getByText('Продаж завершено.',{exact:true})).toBeVisible();expect(f.handovers).toBe(1);expect(f.requests.filter(r=>r.path==='/checkouts')).toHaveLength(1)
 await expect(page.getByRole('button',{name:'Новий продаж',exact:true})).toHaveCount(0)
})
test('debounced typing and Enter produce one retail GET, never a checkout POST',async({page})=>{
 const f=await setup(page);await page.goto('/orders/pos');const input=page.getByLabel('Знайти товар',{exact:true})
 await input.fill('Re');await input.fill('Reuzel');await expect(page.getByRole('button',{name:/Додати: Reuzel Blue/})).toBeVisible()
 expect(f.requests.filter(r=>r.path==='/products').length).toBe(1);expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
 await input.fill('SKU');await input.press('Enter');await page.waitForTimeout(400)
 expect(f.requests.filter(r=>r.path==='/products'&&r.query.get('q')==='SKU')).toHaveLength(1)
 expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
})
test('leading-zero POS camera uses only exact lean retail lookup plus UPC fallback, without cost DTO',async({page})=>{
 const f=await setup(page);const retail:string[]=[],leaks:string[]=[]
 await page.route('**/api/v1/**/inventory/**',route=>{leaks.push(route.request().url());return route.fulfill({json:{barcode:'0123456789012',purchase_unit_cost:'12.34'}})})
 await page.route('**/pos/products?**',route=>{const url=new URL(route.request().url());retail.push(url.searchParams.get('q')!);return route.fulfill({json:{items:[{...offer,barcode:url.searchParams.get('q')==='0123456789012'?'other':'123456789012'}],total:1,page:1,page_size:Number(url.searchParams.get('page_size'))}})})
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}})
  Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{configurable:true,writable:true,value:null});HTMLMediaElement.prototype.play=async()=>{}
  Object.defineProperties(HTMLVideoElement.prototype,{videoWidth:{configurable:true,get:()=>1280},videoHeight:{configurable:true,get:()=>720},readyState:{configurable:true,get:()=>4}})
  CanvasRenderingContext2D.prototype.drawImage=()=>{}
  ;(window as unknown as {Worker:unknown}).Worker=class{onmessage?: (event:{data:unknown})=>void;constructor(){setTimeout(()=>this.onmessage?.({data:{type:'ready'}}),0)}postMessage(){setTimeout(()=>this.onmessage?.({data:{type:'result',barcode:'0123456789012'}}),0)}terminate(){}}
 })
 await page.goto('/orders/pos');await page.getByRole('button',{name:'Сканувати штрихкод',exact:true}).click()
 await expect(page.getByRole('dialog',{name:'Сканування штрихкоду',exact:true})).toHaveCount(0)
 await expect(page.getByLabel('Знайти товар',{exact:true})).toHaveValue('123456789012');await expect(page.getByRole('button',{name:/Додати: Reuzel Blue/})).toBeVisible()
 expect(retail).toEqual(['0123456789012','123456789012','123456789012']);expect(leaks).toEqual([]);expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0);expect(f.external).toEqual([])
})


test('typing stays editable during a retail GET and older replies cannot replace newer candidates',async({page})=>{
 const f=await setup(page);let release:()=>void=()=>{};let started=false
 const slow=new Promise<void>(resolve=>{release=resolve})
 await page.route('**/pos/products?**',async route=>{
  const q=new URL(route.request().url()).searchParams.get('q')
  if(q==='slow'){started=true;await slow}
  await route.fulfill({json:{items:[{...offer,name:q==='slow'?'Old response':'Fresh response'}],total:1,page:1,page_size:20}})
 })
 await page.goto('/orders/pos');const input=page.getByLabel('Знайти товар',{exact:true})
 await input.fill('slow');await input.press('Enter');await expect.poll(()=>started).toBe(true);await expect(input).toBeEnabled()
 await input.fill('fresh');await input.press('Enter');await expect(page.getByRole('button',{name:/Додати: Fresh response/})).toBeVisible()
 release();await page.waitForTimeout(350);await expect(page.getByRole('button',{name:/Додати: Old response/})).toHaveCount(0)
 expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
})
for(const role of ['master','admin'] as const)test(`search render ${role} dark at 320/390/1440`,async({page},testInfo)=>{
 const f=await setup(page,{role});await page.goto('/orders/pos')
 await page.getByLabel('Знайти товар',{exact:true}).fill('Reuzel');await expect(page.getByRole('button',{name:/Додати: Reuzel Blue/})).toBeVisible()
 const measurements=[]
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:900});const input=page.getByLabel('Знайти товар',{exact:true}),product=page.getByRole('button',{name:/Додати: Reuzel Blue/}),scan=page.getByRole('button',{name:'Сканувати штрихкод',exact:true})
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);expect(overflow).toBe(0);expect((await scan.boundingBox())!.height).toBeGreaterThanOrEqual(44);expect((await product.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await input.focus();await expect(input).toBeFocused();await expect(page.locator('html')).toHaveCSS('color-scheme','dark')
  measurements.push({width,overflow,input:await input.boundingBox(),product:await product.boundingBox(),scan:await scan.boundingBox()})
  await page.screenshot({path:test.info().outputPath(`search-${role}-dark-${width}.png`),fullPage:true})
 }
 await testInfo.attach('search-measurements',{body:JSON.stringify(measurements),contentType:'application/json'});expect(f.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0);expect(f.external).toEqual([]);expect(f.consoleErrors).toEqual([])
})

test('master sees the quantity and a single progress indicator while preparing the QR', async ({ page }, info) => {
  const fixture = await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/pos/checkouts', async route => {
    await pending
    await route.fallback()
  })
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
  const add = page.getByRole('button', { name: 'Додати: Reuzel Blue' })
  await add.click()
  const result = page.getByRole('article').filter({ hasText: 'Reuzel Blue' })
  await expect(result).toContainText('У кошику · 1')
  await add.click()
  await expect(result).toContainText('У кошику · 2')
  await result.getByRole('button', { name: 'Зменшити: Reuzel Blue' }).click()
  await expect(result).toContainText('У кошику · 1')
  await add.click()
  const bar = page.getByRole('region', { name: 'Панель кошика' })
  await expect(bar).toContainText('620,00')
  await page.screenshot({ path: info.outputPath('selected-390.png'), animations: 'disabled' })
  await bar.getByRole('button', { name: 'Перейти до оплати' }).click()
  try {
    await expect(page.getByText('Готуємо QR цього продажу')).toBeVisible()
    await expect(page.locator('.base-loader:visible')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Відновити цей продаж' })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('preparing-390.png'), animations: 'disabled' })
  } finally {
    release()
  }
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  expect(fixture.requests.filter(request => request.path === '/checkouts')).toHaveLength(1)
  expect(fixture.consoleErrors).toEqual([])
})

test('cart collects items and supports quantity edits before any checkout', async ({ page }) => {
  const fixture = await setup(page, { secondOffer: true })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/orders/pos')
  const basket = page.getByRole('button', { name: /Відкрити кошик/ })
  await expect(basket).toHaveCount(0)
  const search = page.getByLabel('Знайти товар', { exact: true })
  await search.fill('Reuzel')
  await search.press('Enter')
  const addBlue = page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
  await addBlue.click()
  await addBlue.click()
  await page.getByRole('button', { name: 'Додати: Reuzel Green', exact: true }).click()
  await expect(basket).toContainText('3 шт.')
  await basket.click()
  const dialog = page.getByRole('dialog', { name: 'Кошик' })
  await expect(dialog.getByText('Reuzel Blue', { exact: true })).toBeVisible()
  const incrementButton = dialog.getByRole('button', { name: 'Збільшити кількість: Reuzel Blue' })
  const removeButton = dialog.getByRole('button', { name: 'Видалити: Reuzel Blue' })
  await expect.poll(async () => (await incrementButton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  const increment = (await incrementButton.boundingBox())!
  const remove = (await removeButton.boundingBox())!
  const line = (await dialog.getByRole('listitem').filter({ hasText: 'Reuzel Blue' }).boundingBox())!
  expect(remove.y).toBeGreaterThanOrEqual(increment.y + increment.height)
  expect(Math.abs(remove.width - line.width)).toBeLessThanOrEqual(1)
  await expect(removeButton.locator('svg')).toBeVisible()
  expect(increment.height).toBeGreaterThanOrEqual(44)
  expect(remove.height).toBeGreaterThanOrEqual(44)
  await dialog.getByRole('button', { name: 'Зменшити кількість: Reuzel Blue' }).click()
  await expect(dialog.getByLabel('Кількість: Reuzel Blue', { exact: true })).toHaveText('1')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(basket).toContainText('2 шт.')
  await basket.click()
  await dialog.getByRole('button', { name: 'Видалити: Reuzel Blue' }).click()
  await dialog.getByRole('button', { name: 'Видалити: Reuzel Green' }).click()
  await expect(dialog).toBeHidden()
  await expect(basket).toHaveCount(0)
  expect(fixture.requests.filter(r => r.path === '/checkouts' && r.method === 'POST')).toHaveLength(0)
})

test('multi-item checkout starts once without a manual discount', async ({ page }) => {
  const fixture = await setup(page, { role: 'admin', secondOffer: true })
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
  await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
  await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
  await page.getByRole('button', { name: 'Додати: Reuzel Green' }).click()
  await page.getByRole('button', { name: /Відкрити кошик/ }).click()
  const cart = page.getByRole('dialog', { name: 'Кошик' })
  const pay = cart.getByRole('button', { name: 'Перейти до оплати' })
  await expect(cart).toContainText('930,00')
  await expect(cart).not.toContainText('Промокод')
  await expect(cart).not.toContainText('Знижка')
  await expect(cart).not.toContainText('Сума товарів')
  await expect(cart.getByText('До оплати', { exact: true })).toBeVisible()
  await expect(pay).toBeEnabled()
  expect(fixture.requests.filter(r => r.path === '/checkouts')).toHaveLength(0)
  await pay.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  const posts = fixture.requests.filter(r => r.path === '/checkouts')
  expect(posts).toHaveLength(1)
  expect(posts[0]?.body.items).toEqual([{ product_id: 101, quantity: 2 }, { product_id: 102, quantity: 1 }])
  expect(posts[0]?.body.promo_code).toBeNull()
})

test('reload only reads a missing cart intent; explicit recovery replays the exact request', async ({ page }) => {
  const fixture = await setup(page, { lostBeforeCommit: true })
  await page.goto('/orders/pos')
  await select(page)
  await expect(page.getByRole('button', { name: 'Відновити цей продаж' })).toBeVisible()
  await page.reload();await openCurrent(page)
  await expect(page.getByRole('alert')).toContainText('Рахунок ще не знайдено')
  expect(fixture.requests.filter(r => r.path === '/checkouts')).toHaveLength(1)
  await page.getByRole('button', { name: 'Відновити цей продаж' }).click()
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  const posts = fixture.requests.filter(r => r.path === '/checkouts')
  expect(posts).toHaveLength(2)
  const [initial, retry] = posts
  if (!initial || !retry) throw new Error('Expected the initial checkout and its retry')
  expect(retry.key).toBe(initial.key)
  expect(retry.body).toEqual(initial.body)
})

for (const role of ['master', 'admin'] as const) {
  test(`cart render ${role} dark at 320/390/1440`, async ({ page }, testInfo) => {
    const fixture = await setup(page, { role, secondOffer: true })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/orders/pos')
    await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
    await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
    const green = page.getByRole('button', { name: 'Додати: Reuzel Green' })
    await green.click()
    const bar = page.getByRole('region', { name: 'Панель кошика' })
    await expect(bar).toContainText('620,00')
    const cdp = await page.context().newCDPSession(page)
    const measurements = []
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 740 })
      const inset = width < 640 ? 28 : 0
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: inset, bottomMax: inset } })
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const bounds = (await bar.boundingBox())!
      if (width === 1440) {
        const search = (await page.getByRole('region', { name: 'Пошук товарів' }).boundingBox())!
        expect(Math.abs(bounds.x - search.x)).toBeLessThanOrEqual(1)
        const pay = bar.getByRole('button', { name: 'Перейти до оплати' })
        await pay.hover()
        await expect.poll(() => pay.evaluate(node => {
          const probe = document.createElement('span')
          probe.style.backgroundColor = 'var(--bo-action-hover)'
          node.append(probe)
          const expected = getComputedStyle(probe).backgroundColor
          probe.remove()
          return getComputedStyle(node).backgroundColor === expected
        })).toBe(true)
        await page.mouse.move(1, 1)
      }
      const navigation = page.getByRole('navigation', { name: 'Швидка навігація майстра' })
      const nav = await navigation.isVisible() ? await navigation.boundingBox() : null
      const lastProduct = (await green.boundingBox())!
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBe(0)
      expect(lastProduct.y + lastProduct.height).toBeLessThanOrEqual(bounds.y)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(Math.min(740, nav?.y ?? 740) + 1)
      const bottomPadding = await bar.evaluate(node => Number.parseFloat(getComputedStyle(node).paddingBottom))
      expect(bottomPadding).toBe(12 + (nav ? 0 : inset))
      if (nav) expect(740 - (bounds.y + bounds.height)).toBeGreaterThanOrEqual(64 + inset)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: testInfo.outputPath(`bar-${width}.png`), animations: 'disabled' })
      await bar.getByRole('button', { name: /Відкрити кошик/ }).click()
      const dialog = page.getByRole('dialog', { name: 'Кошик' })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Перейти до оплати' })).toBeEnabled()
      await expect.poll(async () => { const box = (await dialog.boundingBox())!; return box.y + box.height }).toBeLessThanOrEqual(741)
      const modal = (await dialog.boundingBox())!
      expect(modal.width).toBeLessThanOrEqual(width)
      expect(modal.y + modal.height).toBeLessThanOrEqual(741)
      await expect.poll(() => dialog.evaluate(node => getComputedStyle(node.parentElement!).opacity)).toBe('1')
      await page.screenshot({ path: testInfo.outputPath(`cart-${width}.png`), animations: 'disabled' })
      await page.keyboard.press('Escape')
      await expect(page.locator('[role=dialog][aria-label=Кошик]')).toHaveCount(0)
      measurements.push({ width, overflow, bounds, nav, lastProduct, modal, inset, bottomPadding })
    }
    await testInfo.attach('cart-measurements', { body: JSON.stringify(measurements), contentType: 'application/json' })
    expect(fixture.external).toEqual([])
    expect(fixture.consoleErrors).toEqual([])
  })
}

for (const role of ['master', 'admin'] as const) test(`automatic discount uses the server total and persists on checkout replay: ${role}`, async ({ page }) => {
  const fixture = await setup(page, { role, secondOffer: true, promotions: true, lostBeforeCommit: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
  await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
  await page.getByRole('button', { name: 'Додати: Reuzel Green' }).click()
  await page.getByRole('button', { name: /Відкрити кошик/ }).click()
  const cart = page.getByRole('dialog', { name: 'Кошик' })
  await expect(cart).toContainText('600,00')
  await expect(cart.getByText('Сума товарів')).toBeVisible()
  await expect(cart).toContainText('620,00')
  await expect(cart.getByText('Знижка')).toBeVisible()
  await expect(cart.getByText('Знижка').locator('..')).toContainText('20,00')
  await expect(cart.getByText('До оплати', { exact: true }).locator('..')).toContainText('600,00')
  await expect(cart.getByRole('button', { name: /^Акція/ })).toHaveCount(0)
  await expect(cart).not.toContainText('Автоакція Blue')
  await expect(cart).not.toContainText('Промокод')
  await cart.getByRole('button', { name: 'Перейти до оплати' }).click()
  await expect(page.getByRole('button', { name: 'Відновити цей продаж' })).toBeVisible()
  await page.reload();await openCurrent(page)
  await expect(page.getByRole('alert')).toContainText('Рахунок ще не знайдено')
  await page.getByRole('button', { name: 'Відновити цей продаж' }).click()
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  const posts = fixture.requests.filter(r => r.path === '/checkouts')
  expect(posts).toHaveLength(2)
  const [initial, retry] = posts
  if (!initial || !retry) throw new Error('Expected the initial checkout and its retry')
  expect(initial.body.promotion_id).toBeNull()
  expect(fixture.current.amount_minor).toBe(60000)
  expect(initial.body.promo_code).toBeNull()
  expect(retry.body).toEqual(initial.body)
  expect(retry.key).toBe(initial.key)
})

for (const [role, width] of [['master',320],['master',390],['admin',1440]] as const) {
  test(`product gallery and inline scan ${role} dark ${width}`, async ({ page }) => {
    const fixture = await setup(page, { role })
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/orders/pos')
    const field = page.getByLabel('Знайти товар', { exact: true })
    const scan = page.getByRole('button', { name: 'Сканувати штрихкод', exact: true })
    await field.fill('Reuzel')
    const details = page.getByRole('button', { name: 'Деталі: Reuzel Blue', exact: true })
    await expect(details).toBeVisible()
    await expect(details).toHaveAccessibleDescription(/310,00/)
    const bounds = (await field.boundingBox())!, camera = (await scan.boundingBox())!
    expect(camera.width).toBeGreaterThanOrEqual(44)
    expect(camera.height).toBeGreaterThanOrEqual(44)
    expect(Math.abs(camera.x + camera.width - (bounds.x + bounds.width))).toBeLessThanOrEqual(1)
    expect(Math.abs(camera.y - bounds.y)).toBeLessThanOrEqual(1)
    await page.screenshot({path:test.info().outputPath(`search-${role}-dark-${width}.png`), animations:'disabled'})
    await details.click()
    const dialog = page.getByRole('dialog', { name: 'Деталі товару', exact: true })
    await expect(dialog.getByRole('img')).toHaveCount(2)
    await expect(dialog.getByRole('img').first()).toHaveAttribute('src', /front$/)
    await expect(dialog.getByRole('img').last()).toHaveAttribute('src', /side$/)
    await expect(dialog.getByText(/Доступно: 2 шт/)).toBeVisible()
    await expect(dialog).not.toContainText(/закупівл|собіварт|purchase_unit_cost/i)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({path:test.info().outputPath(`details-${role}-dark-${width}.png`), animations:'disabled'})
    await page.keyboard.press('Escape')
    await expect(details).toBeFocused()
    await page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('region', { name: 'Панель кошика' })).toBeVisible()
    expect(fixture.requests.filter(r => r.path.endsWith('/images'))).toHaveLength(0)
    expect(fixture.requests.some(r => r.path.startsWith('/inventory') || r.path === '/backoffice/products/101')).toBe(false)
    expect(fixture.requests.some(r => r.path === '/checkouts' && r.method === 'POST')).toBe(false)
    expect(fixture.external).toEqual([])
    expect(fixture.consoleErrors).toEqual([])
  })
}

async function recoveryFixture(page: Page, role: 'master' | 'admin', mode: 'ready' | 'blocked' | 'lost' | 'conflict' | 'not-found' | 'no-link' = 'ready') {
  const admin = role === 'admin'
  const user = { id: admin ? 18 : 17, is_active: true, is_superuser: admin, role: admin ? 'admin' : 'barber', master_id: admin ? null : 42, can_record_sales: true, can_accept_qr_payments: true, email: 'synthetic@example.test' }
  const intentId = '33333333-3333-4333-8333-333333333333'
  const record = { key: '44444444-4444-4444-8444-444444444444', checkout_id: uuid, body: { intent_id: intentId, items: [{product_id: 101, quantity: 1}], currency: 'UAH', quote_revision: '1'.repeat(64), promo_code: null, promotion_id: null } }
  const recovery = { reference: 'synthetic-bank-reference', requested_at: '2026-11-08T12:00:00Z', can_attach: mode !== 'blocked' }
  const noActions = { can_resume: false, can_refresh: false, can_handover: false, can_recover_invoice: false, can_start_new: false }
  let revision = 2, attached = false
  const requests: { path: string; method: string; key?: string; body: any }[] = []
  const attachments = () => requests.filter(request => request.path.endsWith('/recover-invoice'))
  const status = (history: boolean) => ({
    checkout_id: uuid, intent_id: intentId, order_id: 9001, revision, created_at: recovery.requested_at,
    employee: { user_id: history ? 17 : user.id, master_id: history ? 42 : user.master_id, display_name: 'Synthetic seller' },
    items: [{ product_id: 101, name: 'Reuzel · синтетичний товар', sku: 'R-001', barcode: '00000101', image_url: null, variant_label: '113 г', quantity: 1, unit_minor: 62900, total_minor: 62900 }],
    order_status: 'pending', amount_minor: 62900, currency: 'UAH', status: 'requires_review', source: 'quick_pos',
    payment_status: 'unknown', receipt_status: 'not_requested', handover_status: 'not_ready',
    payment: { provider: 'monobank', status: 'unknown', invoice_id: attached ? 'synthetic-invoice-9001' : null, confirmed_at: null, qr_payload: null },
    receipt: { issuer: 'checkbox', status: 'not_requested', recorded_at: null, pdf_url: null },
    handover: { status: 'not_ready', actor_user_id: null, handed_over_at: null },
    actions: history ? noActions : { ...noActions, can_recover_invoice: admin && !attached && recovery.can_attach, can_refresh: attached },
    blocking_reasons: mode === 'blocked' ? ['master_mono_disabled', 'creation_unknown'] : ['creation_unknown'],
    invoice_recovery: admin && !attached ? recovery : null, poll_after_ms: 10000,
  })
  await page.addInitScript(({ user, record, admin }) => {
    localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user }))
    const key = 'sc-pos:v1:' + user.id
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(record))
  }, { user, record, admin })
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname
    if (url.hostname !== '127.0.0.1') return route.abort('blockedbyclient')
    if (!path.includes('/api/v1/')) return route.continue()
    if (path.endsWith('/auth/session/renew')) return route.fulfill({status:204})
    requests.push({path, method: request.method(), key: request.headers()['idempotency-key'], body: request.postData() ? request.postDataJSON() : null})
    if (path.endsWith('/auth/me')) return route.fulfill({json:user})
    if (path.endsWith('/pos/capabilities')) return route.fulfill({json:{mode:'mono_checkbox',currency:'UAH',can_search:true,can_start:true,can_view_admin_sales:admin,automatic_reconciliation_enabled:false,cart_limits:{max_items:100,max_quantity:100},poll_after_ms:10000,blocking_reasons:[]}})
    if (path.endsWith('/checkouts/active')) return route.fulfill({json:{items:[status(false)],total:1,page:1,page_size:20}})
    if (path.endsWith('/by-intent/' + intentId) || path.endsWith('/checkouts/' + uuid)) return route.fulfill({json:status(false)})
    if (path.endsWith('/pos/sales')) return route.fulfill({json:{items:[status(true)],total:1,page:1,page_size:20}})
    if (path.endsWith('/pos/sales/9001')) return route.fulfill({json:status(true)})
    if (path.endsWith('/master-mono/orders/9001/recover-invoice')) {
      if (mode === 'lost' && attachments().length === 1) return route.abort('failed')
      if (mode === 'not-found' && attachments().length === 1) return route.fulfill({status:404,json:{detail:{code:'master_mono_recovery_invoice_not_found'}}})
      if (mode === 'no-link') return route.fulfill({status:409,json:{detail:{code:'master_mono_recovery_url_required'}}})
      if (mode === 'conflict' && attachments().length === 1) {
        revision++
        return route.fulfill({status:409,json:{detail:{code:'revision_conflict'}}})
      }
      attached = true
      return route.fulfill({json:{order_id:9001,revision:++revision,invoice_id:request.postDataJSON().invoice_id,paid:false,payment_url:null}})
    }
    if (request.method() !== 'GET') return route.fulfill({status:500,json:{detail:'unexpected mutation'}})
    return route.fulfill({json:[]})
  })
  return { requests, attachments }
}

for (const role of ['master', 'admin'] as const) {
  test(`unbound invoice: ${role} can read the same sale without a payment command`, async ({page}, testInfo) => {
    await page.setViewportSize(role === 'master' ? {width:320,height:780} : {width:1440,height:900})
    const f = await recoveryFixture(page, role, role === 'admin' ? 'blocked' : 'ready')
    await page.goto('/orders/pos')
    await openCurrent(page)
    const sale = page.getByRole('region', {name:'Поточний продаж'})
    await expect(sale.getByText('Продаж #9001', {exact:true})).toBeVisible()
    await expect(sale.getByText('Стан не підтверджено', {exact:true})).toBeVisible()
    await expect(sale.getByText(/Не вдалося підтвердити рахунок mono/)).toBeVisible()
    await sale.getByText('Деталі оплати та чека', {exact:true}).click()
    await expect(sale.getByText(/Рахунок міг бути створений/)).toBeVisible()
    if (role === 'master') {
      await expect(sale.getByText(/адміністратор/i)).toHaveCount(0)
      await expect(sale.getByText('synthetic-bank-reference')).toHaveCount(0)
    } else await expect(sale.getByText(/інтеграція mono недоступна/i)).toBeVisible()
    await expect(sale.getByRole('button',{name:'Прив’язати наявний рахунок',exact:true})).toHaveCount(0)
    await expect(page.getByRole('button',{name:'Новий продаж',exact:true})).toHaveCount(0)
    await expect(page.getByRole('img',{name:'QR для оплати mono'})).toHaveCount(0)
    const read = sale.getByRole('button', { name: 'Дані продажу', exact: true })
    await read.focus()
    await expect(read).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(()=>f.requests.filter(r=>r.path.endsWith('/checkouts/' + uuid)).length).toBe(1)
    await page.reload();await openCurrent(page)
    await expect(sale.getByText('Продаж #9001', {exact:true})).toBeVisible()
    expect(f.requests.filter(r=>r.method!=='GET')).toEqual([])
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({ path:testInfo.outputPath(role + '-unbound.png'), animations:'disabled' })
  })
}

for (const mode of ['lost','conflict','not-found'] as const) {
  test(`manager history recovery handles ${mode} without creating a second invoice`, async ({page},testInfo) => {
    const f = await recoveryFixture(page,'admin',mode)
    await page.setViewportSize({width:1440,height:900})
    await page.goto('/admin/product-sales?q=9001')
    const details = page.getByRole('button',{name:'Деталі продажу #9001'})
    await details.click()
    const dialog = page.getByRole('dialog',{name:'Деталі продажу'})
    await expect(dialog.getByText('synthetic-bank-reference')).toBeVisible()
    const invoice = dialog.getByRole('textbox',{name:'ID рахунку mono',exact:true})
    await invoice.fill(mode === 'not-found' ? 'mistyped-invoice' : 'synthetic-invoice-9001')
    expect(f.attachments()).toHaveLength(0)
    await dialog.getByRole('button',{name:'Прив’язати наявний рахунок',exact:true}).click()
    await expect.poll(()=>f.attachments().length).toBe(1)
    await expect(dialog.getByRole('alert')).toBeVisible()
    if(mode==='lost') {
      await page.reload()
      await expect(dialog).toBeVisible()
      await expect(invoice).toBeDisabled()
      await expect(invoice).toHaveValue('synthetic-invoice-9001')
      expect(f.attachments()).toHaveLength(1)
      await dialog.getByRole('button',{name:'Повторити прив’язку',exact:true}).click()
    } else {
      await expect.poll(()=>f.requests.filter(r=>r.path.endsWith('/pos/sales/9001')).length).toBe(2)
      await invoice.fill('synthetic-invoice-9001')
      await dialog.getByRole('button',{name:'Прив’язати наявний рахунок',exact:true}).click()
    }
    await expect.poll(()=>f.attachments().length).toBe(2)
    const [first, second] = f.attachments()
    if (!first || !second) throw new Error('Expected the two invoice attachment requests')
    expect(first.body).toEqual({invoice_id:mode === 'not-found' ? 'mistyped-invoice' : 'synthetic-invoice-9001',expected_revision:2})
    expect(first.key).toBeTruthy()
    if (mode==='lost') expect(second).toEqual(first)
    else {
      expect(second.key).not.toBe(first.key)
      expect(second.body).toEqual({invoice_id:'synthetic-invoice-9001',expected_revision:mode === 'conflict' ? 3 : 2})
    }
    await expect(invoice).toHaveCount(0)
    await expect(dialog.getByText(/Потребує перевірки/).first()).toBeVisible()
    expect(f.requests.filter(r=>r.method!=='GET')).toEqual(f.attachments())
    await page.screenshot({path:testInfo.outputPath('admin-history-' + mode + '.png'),animations:'disabled'})
  })
}

test('manager recovery without a bank payment link keeps the original sale and key', async ({ page }) => {
  const fixture = await recoveryFixture(page, 'admin', 'no-link')
  const saleReads = () => fixture.requests.filter(request => request.method === 'GET' && request.path.endsWith('/pos/sales/9001')).length
  await page.goto('/admin/product-sales?q=9001')
  const details = page.getByRole('button', { name: 'Деталі продажу #9001' })
  const dialog = page.getByRole('dialog', { name: 'Деталі продажу' })
  const field = dialog.getByRole('textbox', { name: 'ID рахунку mono', exact: true })
  const alert = dialog.getByRole('alert')
  await details.click()
  await field.fill('synthetic-invoice-9001')
  await dialog.getByRole('button', { name: 'Прив’язати наявний рахунок', exact: true }).click()
  await expect(alert).toHaveText('Mono підтвердив рахунок. Оригінальне посилання для оплати недоступне. Перечитайте стан продажу.')
  await expect.poll(saleReads).toBe(2)
  await dialog.getByRole('button', { name: 'Перечитати збережений стан', exact: true }).click()
  await expect.poll(saleReads).toBe(3)
  expect(fixture.attachments()).toHaveLength(1)
  expect(fixture.attachments()[0]).toMatchObject({
    method: 'POST', key: expect.any(String), body: { invoice_id: 'synthetic-invoice-9001', expected_revision: 2 },
  })
  await expect(dialog.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Товар видано', exact: true })).toHaveCount(0)

  await page.reload()
  await expect(dialog).toBeVisible()
  await expect(field).toBeDisabled()
  await expect(field).toHaveValue('synthetic-invoice-9001')
  expect(fixture.attachments()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Повторити прив’язку', exact: true }).click()
  await expect(alert).toContainText('Оригінальне посилання для оплати недоступне')
  expect(fixture.attachments()).toHaveLength(2)
  expect(fixture.attachments()[1]).toEqual(fixture.attachments()[0])
  expect(fixture.requests.filter(request => request.method !== 'GET')).toEqual(fixture.attachments())
})

test('0150 closed sale exits to fresh stock after reread and reload without replaying the old intent', async ({ page, context }) => {
  const intentId = '33333333-3333-4333-8333-333333333333'
  const key = '44444444-4444-4444-8444-444444444444'
  const selectionToken = '55555555-5555-4555-8555-555555555555'
  const oldRecord = {
    key, checkout_id: uuid,
    body: { intent_id: intentId, currency: 'UAH', items: [{ product_id: 101, quantity: 1 }], quote_revision: '1'.repeat(64), promo_code: null, promotion_id: null },
  }
  let closed = false
  const reads: string[] = []
  const state = (): PosCheckout => ({
    checkout_id: uuid, intent_id: intentId, order_id: 5, revision: closed ? 3 : 2, created_at: '2026-11-09T07:57:55Z',
    employee: { user_id: 17, master_id: 42, display_name: 'Synthetic master' },
    items: [{ product_id: 101, name: offer.name, sku: offer.sku, barcode: offer.barcode, image_url: null, variant_label: offer.variant_label, quantity: 1, unit_minor: 62900, total_minor: 62900 }],
    order_status: closed ? 'cancelled' : 'pending', amount_minor: 62900, currency: 'UAH', status: 'requires_review',
    payment: { provider: 'monobank', status: closed ? 'expired' : 'unknown', invoice_id: null, confirmed_at: null, qr_payload: null },
    receipt: { issuer: 'checkbox', status: 'not_requested', recorded_at: null, pdf_url: null },
    handover: { status: 'not_ready', actor_user_id: null, handed_over_at: null },
    actions: { can_resume: false, can_refresh: false, can_handover: false, can_recover_invoice: false, can_start_new: closed },
    blocking_reasons: closed ? ['master_mono_sale_closed', 'cancelled'] : ['creation_unknown'], poll_after_ms: 10000,
  })
  const install = async (tab: Page) => {
    const fixture = await setup(tab, { manualRefresh: true })
    await tab.route(/\/pos\/checkouts\//, async route => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      expect(request.method()).toBe('GET')
      reads.push(path)
      if (path.endsWith('/active')) {
        const items = closed ? [] : [state()]
        return route.fulfill({ json: { items, total: items.length, page: 1, page_size: 20 } })
      }
      expect(path.endsWith('/' + intentId) || path.endsWith('/' + uuid)).toBe(true)
      return route.fulfill({ json: state() })
    })
    await tab.route(/\/pos\/products(?:\?|$)/, route => route.fulfill({
      json: { items: [{ ...offer, available_quantity: closed ? 1 : 0, can_sell: closed }], total: 1, page: 1, page_size: 20 },
    }))
    return fixture
  }
  await page.addInitScript(({ oldRecord, selectionToken }) => {
    if (localStorage.getItem('closure-fixture-initialized')) return
    localStorage.setItem('closure-fixture-initialized', 'true')
    localStorage.setItem('sc-pos:v1:17', JSON.stringify({ version: 2, current: oldRecord, selection_token: selectionToken, deferred: [] }))
    sessionStorage.setItem('sc-pos:v1:17:selection', selectionToken)
  }, { oldRecord, selectionToken })
  const fixture = await install(page)
  await page.goto('/orders/pos')
  await openCurrent(page)
  const sale = page.getByRole('region', { name: 'Поточний продаж' })
  const exit = page.getByRole('button', { name: 'Новий продаж', exact: true })
  await expect(sale.getByText('Продаж #5', { exact: true })).toBeVisible()
  await expect(exit).toHaveCount(0)
  const other = await context.newPage()
  const otherFixture = await install(other)
  await other.goto('/orders/pos')
  await expect(other.getByRole('button', { name: 'Поточний продаж · Відкрити', exact: true })).toBeVisible()

  closed = true
  await sale.getByRole('button', { name: 'Дані продажу', exact: true }).click()
  await expect(sale.getByText('Строк дії рахунку минув, оплату не отримано.')).toBeVisible()
  await expect(sale.getByRole('heading', { name: 'Продаж скасовано', exact: true })).toBeVisible()
  await expect(sale.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
  await expect(sale.getByRole('button', { name: 'Товар видано', exact: true })).toHaveCount(0)
  await page.reload();await openCurrent(page)
  await expect(exit).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sc-pos:v1:17')!).current)).toMatchObject(oldRecord)
  const beforeExit = reads.filter(path => path.endsWith('/' + uuid)).length
  await exit.click()
  await expect(page.getByLabel('Знайти товар')).toBeVisible()
  await expect(other.getByLabel('Знайти товар')).toBeVisible()
  expect(reads.filter(path => path.endsWith('/' + uuid))).toHaveLength(beforeExit + 1)
  expect(await page.evaluate(() => localStorage.getItem('sc-pos:v1:17'))).toBeNull()

  await page.getByLabel('Знайти товар').fill(offer.barcode)
  await page.getByLabel('Знайти товар').press('Enter')
  await expect(page.getByRole('button', { name: 'Додати: Reuzel Blue' })).toBeEnabled()
  await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
  await expect(page.getByRole('button', { name: 'Перейти до оплати', exact: true })).toBeEnabled()
  expect([...fixture.requests, ...otherFixture.requests].filter(request => request.method === 'POST' && request.path.startsWith('/checkouts'))).toEqual([])
})

test('another tab cannot silently replace the invoice the manager confirmed', async ({ page }) => {
  const f = await recoveryFixture(page, 'admin')
  await page.goto('/admin/product-sales?q=9001')
  await page.getByRole('button', { name:'Деталі продажу #9001' }).click()
  const dialog = page.getByRole('dialog', { name:'Деталі продажу' })
  const field = dialog.getByRole('textbox', { name:'ID рахунку mono', exact:true })
  await field.fill('invoice-chosen-in-this-tab')
  const saved = { key:'55555555-5555-4555-8555-555555555555', body:{ invoice_id:'invoice-saved-in-another-tab', expected_revision:2 } }
  await page.evaluate(command => localStorage.setItem('sc-sales:v1:18:pos-attach-invoice:9001', JSON.stringify(command)), saved)
  await dialog.getByRole('button', { name:'Прив’язати наявний рахунок', exact:true }).click()
  await expect(dialog.getByRole('alert')).toContainText('В іншій вкладці збережено інший рахунок')
  await expect(field).toHaveValue(saved.body.invoice_id)
  expect(f.attachments()).toHaveLength(0)
  await dialog.getByRole('button', { name:'Повторити прив’язку', exact:true }).click()
  await expect.poll(() => f.attachments().length).toBe(1)
  expect(f.attachments()[0]).toMatchObject(saved)
})

const closeOrderId = 5
const closeStorageKey = 'sc-sales:v1:18:pos-close-expired-unpaid:5'
const closeButton = 'Перевірити й закрити продаж'
const retryCloseButton = 'Перевірити стан і повторити запит'
async function expiredCloseFixture(page: Page, mode: 'manual' | 'lost' | 'committed' | 'refused' | 'stale' | 'own', admin = true) {
  const user = { id: admin ? 18 : 17, is_active: true, is_superuser: admin, role: admin ? 'admin' : 'barber', can_record_sales: true, can_accept_qr_payments: true, email: 'synthetic@example.test' }
  const own = mode === 'own', saleId = own ? 9005 : closeOrderId
  const requests: { method: string; path: string; key?: string; body: unknown }[] = []
  const external: string[] = []
  let closed = false, quarantined = false, revision = 2
  let releaseResponse: () => void = () => {}
  const firstResponse = new Promise<void>(resolve => { releaseResponse = resolve })
  const state = (id: number, history = true) => {
    const boundLegacySale = id === 4
    const done = id === saleId && closed
    const payment = boundLegacySale || (done && !quarantined) ? 'expired' : 'unknown'
    const receipt = done && quarantined ? 'requires_review' : 'not_requested'
    return {
      order_id: id, checkout_id: uuid, intent_id: '33333333-3333-4333-8333-333333333333',
      revision: id === saleId ? revision : 2, source: 'quick_pos', created_at: '2026-11-09T08:00:00Z',
      employee: { user_id: own ? 18 : 17, master_id: own ? null : 42, display_name: 'Synthetic seller' },
      items: [{ product_id: 248, name: 'Synthetic product', quantity: 1, unit_minor: 62900, total_minor: 62900 }],
      amount_minor: 62900, currency: 'UAH', order_status: done || boundLegacySale ? 'cancelled' : 'pending', status: 'requires_review',
      payment_status: payment, receipt_status: receipt, handover_status: 'not_ready',
      payment: { provider: 'monobank', status: payment, invoice_id: boundLegacySale ? 'synthetic-old-invoice' : null, confirmed_at: null, qr_payload: null },
      receipt: { issuer: 'checkbox', status: receipt, recorded_at: null, pdf_url: null },
      handover: { status: 'not_ready', actor_user_id: null, handed_over_at: null },
      actions: { can_resume: false, can_refresh: false, can_handover: false, can_recover_invoice: own && !history && !done, can_start_new: own && !history && done },
      can_manual_cancel: mode === 'manual' && admin && id === saleId && !done,
      stock_outcome: done ? 'reserve_released' : null,
      operations: mode === 'manual' && done ? [{ kind: 'cancelled', at: '2026-12-31T10:00:00Z',
        reason: 'Тестовий продаж', actor: { display_name: 'Адміністратор #18' } }] : [],
      manual_cancel_reason: mode === 'manual' && done ? 'Тестовий продаж' : null,
      invoice_recovery: (own || mode === 'manual') && id === saleId && !done
        ? { reference: 'synthetic-bank-reference', requested_at: '2026-11-09T08:00:00Z', can_attach: true } : null, can_check_expired_close: mode !== 'manual' && admin && id === saleId && !done,
      blocking_reasons: done ? quarantined ? ['master_mono_closed_conflict'] : ['master_mono_sale_closed', 'cancelled'] : ['creation_unknown'],
    }
  }
  const posts = () => requests.filter(request => request.method !== 'GET')
  await page.context().addInitScript(user => {
    localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user }))
  }, user)
  await page.context().route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname
    if (url.hostname !== '127.0.0.1') { external.push(url.origin); return route.abort('blockedbyclient') }
    if (!path.includes('/api/v1/')) return route.continue()
    if (path.endsWith('/auth/session/renew')) return route.fulfill({status:204})
    requests.push({ path, method: request.method(), key: request.headers()['idempotency-key'], body: request.postData() ? request.postDataJSON() : null })
    if (path.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (path.endsWith('/pos/capabilities')) return route.fulfill({ json: {
      mode: 'mono_checkbox', can_search: true, can_start: true, can_view_admin_sales: admin, automatic_reconciliation_enabled: false, poll_after_ms: 30000,
    } })
    if (path.endsWith('/checkouts/active')) {
      const items = own && !closed ? [state(saleId, false)] : []
      return route.fulfill({ json: { items, total: items.length, page: 1, page_size: 20 } })
    }
    if (own && (path.includes('/checkouts/by-intent/') || path.endsWith('/checkouts/' + uuid))) {
      return route.fulfill({ json: state(saleId, false) })
    }
    if (own && path.endsWith('/orders/' + saleId + '/recover-invoice') && request.method() === 'POST') {
      return route.abort('failed')
    }
    if (path.endsWith('/pos/sales')) {
      const items = [state(3), state(4), state(saleId)].filter(item => !url.searchParams.has('order_status') || item.order_status === url.searchParams.get('order_status'))
      return route.fulfill({ json: { items, total: items.length, page: 1, page_size: 20 } })
    }
    if (/\/pos\/sales\/\d+$/.test(path)) return route.fulfill({ json: state(Number(path.split('/').at(-1))) })
    if (mode === 'manual' && path.endsWith('/pos/sales/' + saleId + '/cancel') && request.method() === 'POST') {
      closed = true
      revision++
      return route.abort('failed') // Lost response must be resolved by re-reading the sale.
    }
    if (path.endsWith('/master-mono/orders/' + saleId + '/close-expired-unpaid') && request.method() === 'POST') {
      if (mode === 'lost' && posts().length === 1) { await firstResponse; return route.abort('failed') }
      if (mode === 'refused') return route.fulfill({ status: 409, json: { detail: { code: 'master_mono_close_unpaid_unproven' } } })
      closed = true
      revision++
      if (mode === 'committed') return route.abort('failed')
      return route.fulfill({ json: { order_id: saleId, revision, status: 'cancelled' } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  const open = async (tab: Page, id = saleId) => {
    const dialog = tab.getByRole('dialog', { name: 'Деталі продажу' })
    if (new URL(tab.url()).searchParams.get('sale') !== String(id)) await tab.getByRole('button', { name: `Деталі продажу #${id}` }).click()
    await expect(dialog.getByRole('heading', { name: `Продаж #${id}` })).toBeVisible()
    return dialog
  }
  return { requests, external, posts, open, saleId, releaseResponse, changeRevision: () => { revision++ }, quarantine: () => { quarantined = true; revision++ } }
}

test('admin expired close confirms the canonical sale after a lost success and shows later quarantine', async ({ page }) => {
  const fixture = await expiredCloseFixture(page, 'committed')
  await page.goto('/admin/product-sales')
  await openHistoryFilters(page)
  await page.getByLabel('Статус замовлення', { exact: true }).click()
  await page.getByRole('option', { name: 'Очікує', exact: true }).click()
  await page.getByRole('button', { name: 'Застосувати', exact: true }).click()
  const dialog = await fixture.open(page)
  await expect(dialog.getByText(/Резерв звільниться, лише якщо/)).toBeVisible()
  await dialog.getByRole('button', { name: closeButton }).click()
  await expect(dialog.getByText('Продаж закрито. Резерв товару знято.')).toBeVisible()
  await expect(page.locator('button[aria-label="Деталі продажу #5"]')).toHaveCount(0)
  const [post] = fixture.posts()
  if (!post) throw new Error('Expected an expired sale close request')
  expect(post.body).toEqual({ expected_revision: 2 })
  expect(post.key).toMatch(/^[a-f0-9-]{14}4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  const reads = fixture.requests.filter(r => r.path.endsWith('/pos/sales/5') || r === post)
  expect(reads.map(r => r.method)).toEqual(['GET', 'GET', 'POST', 'GET'])
  expect(await page.evaluate(key => localStorage.getItem(key), closeStorageKey)).toBeNull()
  fixture.quarantine()
  await dialog.getByRole('button', { name: 'Перечитати стан', exact: true }).click()
  await expect(dialog.getByText('Продаж закрито. Нові дані про оплату потребують звірки.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: closeButton })).toHaveCount(0)
  expect(fixture.posts()).toHaveLength(1)
  expect(fixture.external).toEqual([])
})

test('admin expired close persists the original key, excludes another tab, and retries only after explicit GET', async ({ page }) => {
  const fixture = await expiredCloseFixture(page, 'lost')
  const other = await page.context().newPage()
  await Promise.all([page.goto('/admin/product-sales'), other.goto('/admin/product-sales')])
  const [first, second] = await Promise.all([fixture.open(page), fixture.open(other)])
  try {
    await first.getByRole('button', { name: closeButton }).click()
    await expect.poll(() => fixture.posts().length).toBe(1)
    await second.getByRole('button', { name: retryCloseButton }).click()
    await expect(second.getByText(/В іншій вкладці вже триває/)).toBeVisible()
    expect(fixture.posts()).toHaveLength(1)
  } finally {
    fixture.releaseResponse()
  }
  await expect(first.getByText(/Закриття не підтверджено. Запит збережено/)).toBeVisible()
  await page.reload()
  const restored = await fixture.open(page)
  await expect(restored.getByRole('button', { name: retryCloseButton })).toBeVisible()
  const [post] = fixture.posts()
  if (!post) throw new Error('Expected an expired sale close request')
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), closeStorageKey)
  expect(saved).toEqual({ key: post.key, body: post.body })
  expect(fixture.posts()).toHaveLength(1)
  const offset = fixture.requests.length
  await restored.getByRole('button', { name: retryCloseButton }).click()
  await expect(restored.getByText('Продаж закрито. Резерв товару знято.')).toBeVisible()
  expect(fixture.posts()).toEqual([post, post])
  expect(fixture.requests.slice(offset, offset + 3).map(r => r.method)).toEqual(['GET', 'POST', 'GET'])
  expect(fixture.external).toEqual([])
})

test('admin expired close hides the action for unknown order 3 and stops on a stale revision', async ({ page }) => {
  const fixture = await expiredCloseFixture(page, 'stale')
  await page.goto('/admin/product-sales')
  const unknown = await fixture.open(page, 3)
  await expect(unknown.getByRole('region', { name: 'Закрити продаж' })).toHaveCount(0)
  await unknown.press('Escape')
  const ordinaryCancellation = await fixture.open(page, 4)
  await expect(ordinaryCancellation.getByRole('region', { name: 'Закрити продаж' })).toHaveCount(0)
  await ordinaryCancellation.press('Escape')
  const candidate = await fixture.open(page)
  fixture.changeRevision()
  await candidate.getByRole('button', { name: closeButton }).click()
  await expect(candidate.getByText(/Стан продажу змінився/)).toBeVisible()
  expect(fixture.posts()).toEqual([])
  expect(await page.evaluate(key => localStorage.getItem(key), closeStorageKey)).toBeNull()
})

test('admin expired close preserves the command when bank proof is refused', async ({ page }) => {
  const fixture = await expiredCloseFixture(page, 'refused')
  await page.goto('/admin/product-sales')
  const dialog = await fixture.open(page)
  await dialog.getByRole('button', { name: closeButton }).click()
  await expect(dialog.getByText('Перевірка mono та чека не підтвердила умови закриття.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: retryCloseButton })).toBeVisible()
  await expect(dialog.getByText('Продаж закрито. Резерв товару знято.')).toHaveCount(0)
  expect(fixture.posts()).toHaveLength(1)
  const [post] = fixture.posts()
  if (!post?.key) throw new Error('Expected a close request with an idempotency key')
  expect(await page.evaluate(key => localStorage.getItem(key), closeStorageKey)).toContain(post.key)
})

test('master cannot access the admin expired close or trigger any sale command', async ({ page }) => {
  const fixture = await expiredCloseFixture(page, 'stale', false)
  await page.goto('/admin/product-sales')
  await expect(page).toHaveURL(/\/orders\/pos/)
  await expect(page.getByRole('button', { name: closeButton })).toHaveCount(0)
  expect(fixture.requests.some(r => r.path.includes('/pos/sales'))).toBe(false)
  expect(fixture.posts()).toEqual([])
})


test('own-admin expired close archives an exact lost bind only on fresh terminal exit, without replay', async ({ page, context }) => {
  const fixture = await expiredCloseFixture(page, 'own')
  const id = fixture.saleId
  const pendingKey = `sc-sales:v1:18:pos-attach-invoice:${id}`
  const archiveKey = `sc-sales:v1:18:pos-attach-invoice-closed:${id}`
  const foreignOrder = 'sc-sales:v1:18:pos-attach-invoice:3'
  const foreignActor = `sc-sales:v1:17:pos-attach-invoice:${id}`
  await page.addInitScript(({ foreignOrder, foreignActor }) => {
    if (localStorage.getItem('own-closure-initialized')) return
    localStorage.setItem('own-closure-initialized', 'true')
    const token = '55555555-5555-4555-8555-555555555555'
    const record = { checkout_id: '22222222-2222-4222-8222-222222222222', body: {
      intent_id: '33333333-3333-4333-8333-333333333333', currency: 'UAH', selection_only: true,
    } }
    localStorage.setItem('sc-pos:v1:18', JSON.stringify({ version: 2, current: record, selection_token: token, deferred: [] }))
    sessionStorage.setItem('sc-pos:v1:18:selection', token)
    localStorage.setItem(foreignOrder, 'foreign-order-record')
    localStorage.setItem(foreignActor, 'foreign-actor-record')
  }, { foreignOrder, foreignActor })
  await page.goto('/orders/pos')
  await openCurrent(page)
  const sale = page.getByRole('region', { name: 'Поточний продаж' })
  await expect(sale.getByText(`Продаж #${id}`, { exact: true })).toBeVisible()

  const history = await context.newPage()
  await history.goto('/admin/product-sales')
  const dialog = await fixture.open(history)
  await dialog.getByLabel('ID рахунку mono').fill('saved-synthetic-invoice')
  await dialog.getByRole('button', { name: 'Прив’язати наявний рахунок', exact: true }).click()
  await expect(dialog.getByText(/Результат прив’язки не підтверджено/)).toBeVisible()
  const pending = await page.evaluate(key => localStorage.getItem(key), pendingKey)
  const [post] = fixture.posts()
  if (!post?.key || !pending) throw new Error('Expected a stored invoice attachment with an idempotency key')
  expect(JSON.parse(pending)).toEqual({ key: post.key, body: { invoice_id: 'saved-synthetic-invoice', expected_revision: 2 } })

  const stale = await context.newPage()
  await stale.goto('/admin/product-sales')
  const staleDialog = await fixture.open(stale)
  const staleRetry = staleDialog.getByRole('button', { name: 'Повторити прив’язку', exact: true })
  await expect(staleRetry).toBeVisible()

  await dialog.getByRole('button', { name: closeButton }).click()
  await expect(dialog.getByText('Продаж закрито. Резерв товару знято.')).toBeVisible()
  await page.reload();await openCurrent(page)
  const exit = page.getByRole('button', { name: 'Новий продаж', exact: true })
  await expect(exit).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), pendingKey)).toBe(pending)
  const offset = fixture.requests.length
  await exit.click()
  await expect(page.getByLabel('Знайти товар')).toBeVisible()
  expect(fixture.requests.slice(offset).filter(r => r.path.endsWith('/checkouts/' + uuid)).map(r => r.method)).toEqual(['GET'])
  const storage = await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [pendingKey, archiveKey, foreignOrder, foreignActor])
  expect(storage).toEqual([null, pending, 'foreign-order-record', 'foreign-actor-record'])

  await staleRetry.click()
  await expect(staleDialog.getByText('Продаж закрито. Резерв товару знято.')).toBeVisible()
  expect(fixture.posts().map(r => r.path.split('/').at(-1))).toEqual(['recover-invoice', 'close-expired-unpaid'])
  expect(await page.evaluate(key => localStorage.getItem(key), pendingKey)).toBeNull()
  expect(fixture.external).toEqual([])
})

test('personal history applies dialog filters, resets pagination and ignores stale results', async ({ page }) => {
  const user = { id: 17, is_active: true, is_superuser: false, role: 'barber', master_id: 42, can_record_sales: true, can_accept_qr_payments: true }
  const queries: URLSearchParams[] = []
  let failNextHistory = false
  let delayedDetails: Promise<void> | undefined
  let movedToCompleted = false
  let releaseOlder: () => void = () => {}
  const olderResponse = new Promise<void>(resolve => { releaseOlder = resolve })
  const active = { order_id: 7, checkout_id: uuid, intent_id: '33333333-3333-4333-8333-333333333333', created_at: '2026-11-09T16:26:46Z', employee: { user_id: 17, master_id: 42, display_name: 'Продавець' },
    items: [{ product_id: 1, name: 'Глина Reuzel Matt Clay 35 г', sku: 'RZ-35', quantity: 1, unit_minor: 62900, total_minor: 62900 }],
    amount_minor: 62900, currency: 'UAH', order_status: 'pending', status: 'paid_receipt_pending', payment_status: 'paid',
    receipt_status: 'pending', handover_status: 'not_ready', source: 'quick_pos' }
  const completed = { ...active, checkout_id: null, intent_id: null, order_id: 12, amount_minor: 129900, order_status: 'completed', status: 'completed', receipt_status: 'accepted', handover_status: 'handed_over' }
  const cancelled = { ...active, checkout_id: null, intent_id: null, order_id: 6, order_status: 'cancelled', status: 'requires_review', payment_status: 'expired', receipt_status: 'not_requested' }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(actor => localStorage.setItem('backoffice-auth', JSON.stringify({ accessToken: 'synthetic-only', user: actor })), user)
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: user })
    if (url.pathname.endsWith('/pos/capabilities')) return route.fulfill({ json: { mode: 'mono_checkbox', can_search: true, can_start: true, automatic_reconciliation_enabled: false } })
    if (url.pathname.endsWith('/pos/checkouts/' + uuid)) {
      if (delayedDetails) {
        await delayedDetails
        movedToCompleted = true
        return route.fulfill({ json: {
          ...active, order_status: 'completed', status: 'completed', payment: { status: 'paid' },
          receipt: { status: 'accepted' }, handover: { status: 'handed_over' }, blocking_reasons: [],
        } })
      }
      return route.fulfill({ json: {
        ...active, payment: { status: 'paid' }, receipt: { status: 'pending' }, handover: { status: 'not_ready' }, blocking_reasons: [],
      } })
    }
    if (url.pathname.endsWith('/pos/my-sales')) {
      const params = url.searchParams
      queries.push(params)
      if (failNextHistory) {
        failNextHistory = false
        return route.fulfill({ status: 503, json: { detail: 'fixture unavailable' } })
      }
      const current = Number(params.get('page'))
      const scope = params.get('scope'), sort = params.get('sort'), term = params.get('q')
      if (sort === 'oldest') await olderResponse
      if (scope === 'active') return route.fulfill({ json: {
        items: movedToCompleted ? [] : [active], total: movedToCompleted ? 0 : 1, page: current, page_size: 20,
      } })
      const items = term ? [] : scope === 'completed' ? [sort === 'amount_asc' ? { ...completed, order_id: 4 } : completed]
        : current === 1 ? [active, ...Array.from({ length: 19 }, (_, i) => ({ ...completed, order_id: 100 + i }))] : [cancelled]
      return route.fulfill({ json: { items, total: term ? 0 : scope === 'completed' ? 1 : 21, page: current, page_size: 20 } })
    }
    return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } })
  })
  await page.goto('/orders/pos')
  const historyTab = page.getByRole('tab', { name: 'Мої продажі' })
  await historyTab.click()
  const history = page.getByRole('region', { name: 'Мої продажі' })
  const filterButton = history.getByRole('button', { name: /^Фільтри/ })
  const dialog = page.locator('[data-testid=base-filter-panel]').filter({visible:true})
  const sortButton = dialog.getByRole('button', { name: /^Сортування/ })
  const search = dialog.getByRole('searchbox', { name: 'Пошук продажів' })
  const apply = dialog.getByRole('button', { name: 'Застосувати', exact: true })
  const showFilters = async () => {
    await filterButton.click()
    await expect(dialog).toBeVisible()
  }
  const selectSort = async (name: string) => {
    await sortButton.click()
    await dialog.getByRole('option', { name, exact: true }).click()
    await expect(sortButton).toBeFocused()
  }
  const selectScope = async (name:string) => { await dialog.getByRole('button',{name:/^Статус продажу/}).click(); await dialog.getByRole('option',{name,exact:true}).click() }
  const sale = (id: number) => history.locator('article').filter({ has: page.getByRole('heading', { name: 'Продаж #' + id, exact: true }) })
  await expect(sale(7).getByText('Оплачено · очікуємо чек')).toBeVisible()
  await expect(sale(7).getByText('Оплачено', { exact: true })).toBeVisible()
  await expect(sale(7).getByText('Очікується', { exact: true })).toBeVisible()
  await expect(sale(7).getByRole('term')).toHaveText(['Оплата', 'Фіскальний чек'])
  await expect(sale(7).getByRole('definition')).toHaveText(['Оплачено', 'Очікується'])
  await expect(sale(7).getByRole('button', { name: /Товар видано|Підтвердити видачу/ })).toHaveCount(0)
  await sale(7).getByRole('button', { name: 'Деталі продажу #7' }).click()
  await expect(sale(7).getByRole('button', { name: 'Продовжити цей продаж' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await history.getByRole('button', { name: 'Показати ще' }).click()
  await expect(sale(6)).toBeVisible()
  expect(queries.at(-1)?.get('page')).toBe('2')
  const queryCount = queries.length
  await expect(history.getByRole('searchbox')).toHaveCount(0)
  await showFilters()
  await expect(page.getByRole('dialog', {name:'Фільтри продажів',exact:true}).getByRole('button', { name: 'Закрити фільтри', exact:true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', {name:'Скинути',exact:true})).toBeFocused()
  await selectScope('Завершені')
  await search.fill('Не застосовано')
  await sortButton.press('ArrowDown')
  const listbox = dialog.getByRole('listbox', { name: 'Сортування' })
  await expect(listbox).toBeVisible()
  await expect(listbox.getByRole('option', { name: 'Спочатку нові' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(apply).toBeFocused()
  await sortButton.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(listbox).toHaveCount(0)
  await expect(sortButton).toBeFocused()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(filterButton).toBeFocused()
  expect(queries).toHaveLength(queryCount)

  await showFilters()
  await expect(search).toHaveValue('Не застосовано')
  await search.fill('')
  await expect(dialog.getByRole('button',{name:/^Статус продажу/})).toHaveAccessibleName(/Завершені/)
  await selectScope('Завершені')
  await apply.click()
  await expect(sale(12)).toBeVisible()
  await expect(sale(7)).toHaveCount(0)
  await expect(filterButton).toHaveAccessibleName(/Активні: 1/)
  expect(queries.at(-1)?.get('page')).toBe('1')
  expect(queries.at(-1)?.get('scope')).toBe('completed')

  await showFilters()
  await expect(dialog.getByRole('button',{name:/^Статус продажу/})).toHaveAccessibleName(/Завершені/)
  await selectSort('Спочатку давні')
  await apply.click()
  await expect.poll(() => queries.at(-1)?.get('sort')).toBe('oldest')
  await expect(history.getByText('Завантажуємо мої продажі')).toBeVisible()
  await showFilters()
  await expect(sortButton).toHaveAccessibleName(/Спочатку давні/)
  await selectSort('Від меншої суми')
  await apply.click()
  await expect(sale(4)).toBeVisible()
  const stale = page.waitForResponse(response => new URL(response.url()).searchParams.get('sort') === 'oldest')
  releaseOlder()
  await (await stale).finished()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(sale(12)).toHaveCount(0)
  expect(queries.at(-1)?.get('scope')).toBe('completed')
  expect(queries.at(-1)?.get('sort')).toBe('amount_asc')
  expect(queries.at(-1)?.get('page')).toBe('1')

  await showFilters()
  await search.fill(' Reuzel ')
  await search.press('Enter')
  await expect(history.getByText('За цими умовами продажів немає')).toBeVisible()
  expect(queries.at(-1)?.get('q')).toBe('Reuzel')
  await expect(filterButton).toHaveAccessibleName(/Активні: 3/)
  const beforeReset = queries.length
  await showFilters()
  await dialog.getByRole('button', { name: 'Скинути' }).click()
  await expect(search).toHaveValue('')
  await apply.click()
  await expect(sale(7)).toBeVisible()
  await expect(filterButton).toBeFocused()
  await expect(filterButton).toHaveAccessibleName('Фільтри. Активних фільтрів немає')
  expect(queries).toHaveLength(beforeReset + 1)
  expect(Object.fromEntries(queries.at(-1)!)).toEqual({ scope: 'all', sort: 'newest', page: '1', page_size: '20' })

  failNextHistory = true
  await showFilters()
  await search.fill('fixture-retry')
  await apply.click()
  await expect(history.getByRole('alert')).toHaveText('Не вдалося завантажити мої продажі. Спробуйте ще раз.')
  await history.getByRole('button', { name: 'Спробувати ще раз' }).click()
  await expect(history.getByText('За цими умовами продажів немає')).toBeVisible()
  expect(queries.at(-1)?.get('q')).toBe('fixture-retry')
  expect(queries.at(-1)?.get('page')).toBe('1')

  for (const destination of ['filters', 'tab', 'modal', 'removed card'] as const) {
    await test.step(`late details response with focus on ${destination}`, async () => {
      movedToCompleted = false
      await page.reload()
      await historyTab.click()
      await showFilters()
      await selectScope('В роботі')
      await apply.click()
      await expect(sale(7)).toBeVisible()

      let releaseDetails = () => {}
      delayedDetails = new Promise<void>(resolve => { releaseDetails = resolve })
      const details = sale(7).getByRole('button', { name: 'Деталі продажу #7' })
      await details.click()
      await expect(details).toBeFocused()
      const closeModal = page.getByRole('dialog', {name:'Фільтри продажів',exact:true}).getByRole('button', { name: 'Закрити фільтри', exact:true })
      if (destination === 'filters') await filterButton.focus()
      if (destination === 'tab') await historyTab.focus()
      if (destination === 'modal') await showFilters()
      releaseDetails()

      const notice = history.getByText('Продаж #7: Завершено. Список оновлено.')
      await expect(notice).toBeVisible()
      await expect(sale(7)).toHaveCount(0)
      if (destination === 'filters') await expect.soft(filterButton).toBeFocused({ timeout: 1500 })
      if (destination === 'tab') await expect.soft(historyTab).toBeFocused({ timeout: 1500 })
      if (destination === 'removed card') await expect(notice).toBeFocused()
      if (destination === 'modal') {
        await expect(closeModal).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(filterButton).toBeFocused()
      }
    })
  }
})

for (const role of ['master', 'admin'] as const) {
  test(`role prices preserve server amount, barcode and quote: ${role}`, async ({ page }, testInfo) => {
    const fixture = await setup(page, { role, rolePrices: true, unlinkedMaster: role === 'master' })
    const current = role === 'master' ? '449,00' : '650,00'
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/orders/pos')
    const input = page.getByLabel('Знайти товар', { exact: true })
    await input.fill('Reuzel')
    await input.press('Enter')
    const result = page.getByRole('region', { name: 'Пошук товарів' }).locator('article').first()
    await expect(result).not.toContainText('Ціна барбершопу')
    await expect(result).toContainText(current)
    await expect(result).not.toContainText('Ціна сайту')
    await result.getByRole('button', { name: 'Деталі: Reuzel Blue' }).click()
    const detail = page.getByRole('dialog', { name: 'Деталі товару' })
    await expect(detail).toContainText('Ціна барбершопу: 499,00')
    await expect(detail).toContainText(`Ціна продажу: ${current}`)
    if (role === 'master') await expect(detail).not.toContainText('Ціна сайту')
    else await expect(detail).toContainText('Ціна сайту: 720,00')
    await page.keyboard.press('Escape')
    await input.fill('00000101')
    await input.press('Enter')
    await expect.poll(() => fixture.requests.filter(r => r.path === '/products').at(-1)?.query.get('q')).toBe('00000101')
    await result.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
    await page.getByRole('button', { name: /Відкрити кошик/ }).click()
    const cart = page.getByRole('dialog', { name: 'Кошик', exact: true })
    await expect(cart).toContainText(`Ціна продажу: ${current}`)
    await expect(cart).not.toContainText('Ціна барбершопу')
    await expect(cart).not.toContainText('Ціна сайту')
    await expect(cart).not.toContainText('Промокод')
    await expect(cart.getByText('До оплати', { exact: true }).locator('..')).toContainText(current)
    const quoted = fixture.requests.filter(r => r.path === '/cart/quote').at(-1)!
    expect(quoted.body.promo_code).toBeNull()
    expect(quoted.body.promotion_id).toBeNull()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`role-prices-${role}-390.png`) })
    await cart.getByRole('button', { name: 'Перейти до оплати', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Поточний продаж' })).toContainText(current)
    const create = fixture.requests.find(r => r.path === '/checkouts')!
    expect(create.body.quote_revision).toBe('1'.repeat(64))
    expect(create.body.items).toEqual([{ product_id: 101, quantity: 1 }])
    expect(Object.keys(create.body).sort()).toEqual(['currency', 'intent_id', 'items', 'promo_code', 'promotion_id', 'quote_revision'])
    expect(create.body.promo_code).toBeNull()
    expect(create.body.promotion_id).toBeNull()
    expect(fixture.current.amount_minor).toBe(role === 'master' ? 44900 : 65000)
    expect(fixture.external).toEqual([])
    expect(fixture.consoleErrors).toEqual([])
  })
}

test('master cannot add an old API offer without barbershop price', async ({ page }) => {
  const fixture = await setup(page, { unlinkedMaster: true })
  await page.route('**/pos/products?**', route => route.fulfill({ json: { items: [{ ...offer, barbershop_price: undefined, effective_shop_price: undefined, amount_minor: 72000 }], total: 1, page: 1, page_size: 20 } }))
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('legacy')
  await expect(page.getByRole('button', { name: 'Додати: Reuzel Blue' })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Пошук товарів' })).toContainText('Ціна недоступна')
  await expect(page.getByRole('region', { name: 'Пошук товарів' })).not.toContainText('720,00')
  await expect(page.getByRole('button', { name: /Відкрити кошик/ })).toHaveCount(0)
  expect(fixture.requests.filter(r => r.method === 'POST')).toHaveLength(0)
})

test('linked barber has no promo input and rejects legacy prices', async ({ page }) => {
  const fixture = await setup(page)
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
  await page.getByRole('button', { name: 'Додати: Reuzel Blue' }).click()
  await page.getByRole('button', { name: /Відкрити кошик/ }).click()
  await expect(page.getByRole('dialog', { name: 'Кошик', exact: true }).getByText('Промокод')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.route('**/pos/products?**', route => route.fulfill({ json: { items: [{ ...offer, id: 105, name: 'Legacy', barbershop_price: undefined, amount_minor: 72000 }], total: 1, page: 1, page_size: 20 } }))
  await page.getByLabel('Знайти товар', { exact: true }).fill('legacy')
  await expect(page.getByRole('button', { name: 'Додати: Legacy' })).toBeDisabled()
  expect(fixture.requests.filter(r => r.path === '/checkouts')).toHaveLength(0)
})
for (const role of ['master', 'admin'] as const) for (const width of [320, 375, 390, 1440]) {
  test(`simple POS entry and saved checkout keep search first: ${role} ${width}`, async ({ page }, testInfo) => {
    const fixture = await setup(page, { role })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/orders/pos')
    if (width < 1280) await page.getByRole('button', { name: 'Відкрити меню', exact: true }).click()
    await page.getByRole('link', { name: 'Продати товар', exact: true }).filter({ visible: true }).first().click()
    await expect(page).toHaveURL(/\/orders\/pos$/)
    await expect(page.locator('[role=dialog][aria-label="Навігація"]')).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Продати', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByLabel('Знайти товар', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Панель кошика' })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`simple-${role}-${width}-empty.png`), fullPage: true })
    await select(page)
    await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
    const key = 'sc-pos:v1:' + (role === 'admin' ? 18 : 17)
    const saved = await page.evaluate(key => localStorage.getItem(key), key)
    await page.getByRole('button', { name: 'До пошуку товарів', exact: true }).click()
    await expect(page.getByLabel('Знайти товар', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Поточний продаж · Відкрити', exact: true })).toBeVisible()
    await expect(page.getByLabel('Знайти товар', { exact: true })).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Додати: Reuzel Blue' })).toHaveCount(0)
    const searched = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.pathname.endsWith('/pos/products') && url.searchParams.get('q') === 'Reuzel' && response.ok()
    })
    await page.getByLabel('Знайти товар', { exact: true }).fill('Reuzel')
    await (await searched).finished()
    const addNext = page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
    await expect(addNext).toBeEnabled()
    await addNext.click()
    const draft = page.getByRole('region', { name: 'Панель кошика' })
    await expect(draft).toContainText('310,00')
    await expect(draft.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(saved)
    await openCurrent(page)
    await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
    await page.getByRole('button', { name: 'До пошуку товарів', exact: true }).click()
    await expect(draft).toContainText('1 шт.')
    await expect(draft).toContainText('310,00')
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(saved)
    await page.reload()
    await expect(page.getByLabel('Знайти товар', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath(`simple-${role}-${width}-saved-entry.png`), fullPage: true })
    await page.getByRole('button', { name: 'Поточний продаж · Відкрити', exact: true }).click()
    await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
    expect(fixture.requests.filter(r => r.path === '/checkouts' && r.method === 'POST')).toHaveLength(1)
    expect(fixture.external).toEqual([])
    expect(fixture.consoleErrors).toEqual([])
  })
}

test('next cart survives recovery of a submitted intent without an invoice', async ({ page }) => {
  const fixture = await setup(page, { role: 'master', lostBeforeCommit: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/orders/pos')
  await select(page)
  const recover = page.getByRole('button', { name: 'Відновити цей продаж', exact: true })
  const back = page.getByRole('button', { name: 'До пошуку товарів', exact: true })
  await expect(recover).toBeVisible()
  await back.click()
  const draft = page.getByRole('region', { name: 'Панель кошика' })
  await expect(draft).toHaveCount(0)
  const search = page.getByLabel('Знайти товар', { exact: true })
  await search.fill('Reuzel')
  await search.press('Enter')
  const add = page.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
  await expect(add).toBeEnabled()
  await add.click()
  await expect(draft).toContainText('310,00')
  await expect(draft.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  const checkoutRequests = () => fixture.requests.filter(request => request.method === 'POST' && request.path === '/checkouts')
  expect(checkoutRequests()).toHaveLength(1)
  await openCurrent(page)
  await recover.click()
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  await back.click()
  await expect(draft).toContainText('1 шт.')
  const [initial, replay] = checkoutRequests()
  expect(checkoutRequests()).toHaveLength(2)
  expect(replay?.key).toBe(initial?.key)
  expect(replay?.body).toEqual(initial?.body)
})

test('opening a sale selected in another tab preserves the next cart draft', async ({ page, context }) => {
  const original = await setup(page, { role: 'master', manualRefresh: true })
  await page.goto('/orders/pos')
  await select(page)
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  const next = await context.newPage()
  await next.setViewportSize({ width: 390, height: 844 })
  const second = await setup(next, { role: 'master', manualRefresh: true })
  await next.route('**/pos/checkouts/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/active')) {
      return route.fulfill({ json: { items: [original.current], total: 1, page: 1, page_size: 20 } })
    }
    expect(route.request().method()).toBe('GET')
    expect(url.pathname).toMatch(new RegExp('/' + original.current.checkout_id + '$'))
    return route.fulfill({ json: original.current })
  })
  await next.goto('/orders/pos')
  const search = next.getByLabel('Знайти товар', { exact: true })
  await search.fill('Reuzel')
  await search.press('Enter')
  const add = next.getByRole('button', { name: 'Додати: Reuzel Blue', exact: true })
  await expect(add).toBeEnabled()
  await add.click()
  const draft = next.getByRole('region', { name: 'Панель кошика' })
  await expect(draft).toContainText('310,00')
  await expect(draft.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  await openCurrent(next)
  await next.getByRole('button', { name: 'Відкрити збережений продаж', exact: true }).click()
  await expect(next.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  await next.getByRole('button', { name: 'До пошуку товарів', exact: true }).click()
  await expect(draft).toContainText('1 шт.')
  await expect(draft.getByRole('button', { name: 'Перейти до оплати' })).toBeDisabled()
  expect(second.requests.filter(request => request.method === 'POST' && request.path === '/checkouts')).toEqual([])
  expect(original.requests.filter(request => request.method === 'POST' && request.path === '/checkouts')).toHaveLength(1)
})

test('simple POS paid receipt wait, issue and new sale use authoritative same checkout', async ({ page }, testInfo) => {
  const fixture = await setup(page, { manualRefresh: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/orders/pos')
  await select(page)
  await page.screenshot({ path: testInfo.outputPath('simple-qr-390.png'), fullPage: true })
  fixture.truth('pending')
  await page.getByRole('button', { name: 'Оновити стан', exact: true }).click()
  const paid = page.getByText('Оплачено', { exact: true })
  await expect(paid).toBeVisible()
  expect(await paid.evaluate(node => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--bo-success-text)'
    document.body.append(probe)
    const expected = getComputedStyle(probe).color
    probe.remove()
    return getComputedStyle(node).color === expected
  })).toBe(true)
  await expect(page.getByText('Очікуємо чек', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Товар видано', exact: true })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('simple-paid-waiting-receipt-390.png'), fullPage: true })
  fixture.truth('ready')
  await page.getByRole('button', { name: 'Оновити стан', exact: true }).click()
  await expect.poll(() => fixture.handovers).toBe(1)
  await expect(page.getByRole('button', { name: 'Завершити продаж' })).toHaveCount(0)
  const newSale = page.getByRole('button', { name: 'Новий продаж', exact: true })
  const previousSale = page.getByRole('region', { name: 'Поточний продаж', exact: true })
  await expect(newSale).toBeVisible()
  await expect(previousSale.getByRole('button', { name: 'Новий продаж', exact: true })).toHaveCount(0)
  const action = (await newSale.boundingBox())!
  expect(action.y + action.height).toBeLessThan((await previousSale.boundingBox())!.y)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('simple-completed-390.png'), animations: 'disabled' })
  await newSale.click()
  await expect(page.getByLabel('Знайти товар', { exact: true })).toBeVisible()
  await expect(page.getByText('Нещодавно продані')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Нещодавно продані')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('recent-390.png'), animations: 'disabled' })
  await page.getByRole('button', { name: 'Знайти знову: Reuzel Blue' }).click()
  await expect(page.getByRole('button', { name: 'Додати: Reuzel Blue' })).toBeEnabled()
  expect(fixture.handovers).toBe(1)
  expect(fixture.requests.filter(r => r.path === '/checkouts' && r.method === 'POST')).toHaveLength(1)
})


test('simple admin POS history tab reads the authorized all-sales API', async ({ page }, testInfo) => {
 const fixture=await setup(page,{role:'admin'})
 await page.setViewportSize({width:390,height:844})
 await page.goto('/orders/pos')
 await expect(page.getByLabel('Знайти товар',{exact:true})).toBeVisible()
 await page.getByRole('tab',{name:'Історія',exact:true}).click()
 await expect(page.getByRole('cell',{name:'7001',exact:true})).toBeVisible()
 expect(fixture.requests.some(r=>r.path==='/sales')).toBe(true)
 expect(fixture.requests.some(r=>r.path==='/my-sales')).toBe(false)
 await openHistoryFilters(page)
 await expect(page.locator('[data-testid=base-filter-panel]').filter({visible:true}).getByLabel('ID працівника')).toBeVisible()
 await page.screenshot({path:testInfo.outputPath('simple-admin-filters-390.png'),fullPage:true})
})

for (const role of ['master', 'admin'] as const) test(`open POS sales preserve separate intents and verify close: ${role}`, async ({ page }, info) => {
  const checkouts: PosCheckout[] = []
  const attempts: { key: string | undefined; revision: number }[] = []
  const priorityPages: number[] = []
  const productQueries: string[][] = []
  let closed = false
  const fixture = await setup(page, {
    role, manualRefresh: true,
    projectCheckout: checkout => {
      const index = checkouts.length
      const copy = { ...checkout, order_id: 9001 + index,
        checkout_id: index === 0 ? uuid : '33333333-3333-4333-8333-333333333333',
        payment: { ...checkout.payment, invoice_id: 'FIXTURE_' + index, qr_payload: 'https://pay.mbnk.biz/FIXTURE_' + index },
        actions: { ...checkout.actions, can_close: index === 0 },
      }
      checkouts.push(copy)
      return copy
    },
  })
  await page.route('**/pos/checkouts/**', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.endsWith('/active')) {
      const first = checkouts[0]
      const extra = first ? Array.from({ length: 20 }, (_, i): PosCheckout => ({
        ...first,
        status: i === 0 ? 'paid_receipt_pending' : i === 1 ? 'requires_review' : i === 19 ? 'ready_to_handover' : first.status,
        payment: { ...first.payment, status: i === 0 || i === 19 ? 'paid' : i === 1 ? 'unknown' : 'pending' },
        receipt: { ...first.receipt, status: i === 19 ? 'accepted' : i === 0 ? 'pending' : 'not_requested' },
        handover: { ...first.handover, status: i === 19 ? 'ready' : 'not_ready' },
        order_id: 9100 + i, checkout_id: '44444444-4444-4444-8444-' + String(i).padStart(12, '0'),
        actions: { ...first.actions, can_close: false },
      })) : []
      const own = [...checkouts.filter((_, index) => index || !closed), ...extra]
      const index = Number(url.searchParams.get('page'))
      if (url.searchParams.has('product_id')) {
        productQueries.push(url.searchParams.getAll('product_id'))
        return route.fulfill({ json: { items: own, total: own.length, page: 1, page_size: 50 } })
      }
      if (url.searchParams.get('sort') === 'priority') {
        priorityPages.push(index)
        const rank = (row: PosCheckout) => ['ready_to_handover', 'requires_review', 'awaiting_payment', 'paid_receipt_pending'].indexOf(row.status)
        own.sort((a, b) => rank(a) - rank(b))
      }
      return route.fulfill({ json: { items: own.slice((index - 1) * 20, index * 20), total: own.length, page: index, page_size: 20 } })
    }
    const checkout = checkouts.find(row => url.pathname.endsWith('/' + row.checkout_id)
      || url.pathname.endsWith('/' + row.intent_id) || url.pathname.endsWith('/' + row.checkout_id + '/close'))
    if (!checkout) return route.fulfill({ status: 404, json: { detail: { code: 'checkout_not_found' } } })
    if (url.pathname.endsWith('/close')) {
      expect(request.method()).toBe('POST')
      attempts.push({ key: request.headers()['idempotency-key'], revision: request.postDataJSON().expected_revision })
      if (attempts.length === 1) return route.fulfill({ status: 409, json: { detail: { code: 'master_mono_close_unpaid_unproven' } } })
      if (attempts.length === 2) return route.fulfill({ status: 503, json: { detail: { code: 'master_mono_close_verification_unavailable' } } })
      closed = true
      return route.fulfill({ json: { order_id: checkout.order_id, revision: checkout.revision + 1, order_status: 'cancelled' } })
    }
    expect(request.method()).toBe('GET')
    return route.fulfill({ json: closed && checkout.order_id === 9001 ? {
      ...checkout, revision: checkout.revision + 1, order_status: 'cancelled', status: 'requires_review',
      payment: { ...checkout.payment, status: 'expired', qr_payload: null },
      actions: { ...checkout.actions, can_close: false, can_start_new: true, can_refresh: false },
      blocking_reasons: ['master_mono_sale_closed'],
    } : checkout })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/orders/pos')
  const opened = page.getByRole('tab', { name: /^Відкриті/ })
  await expect(opened).toHaveText('Відкриті')
  await expect(page.getByRole('tab', { name: role === 'master' ? 'Мої продажі' : 'Історія', exact: true })).toBeVisible()
  await select(page)
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  await expect(opened).toContainText('21')
  await page.getByRole('button', { name: 'Відкласти продаж', exact: true }).click()
  await page.getByRole('button', { name: 'Відкласти й відкрити пошук', exact: true }).click()
  await select(page)
  await expect(page.getByText('Продаж #9002', { exact: true })).toBeVisible()
  const posts = fixture.requests.filter(item => item.path === '/checkouts' && item.method === 'POST')
  expect(posts).toHaveLength(2)
  expect(posts[0]?.key).toBeTruthy()
  expect(posts[1]?.key).not.toBe(posts[0]?.key)
  expect(posts[1]?.body.intent_id).not.toBe(posts[0]?.body.intent_id)
  await page.getByRole('button', { name: 'Відкласти продаж', exact: true }).click()
  await page.getByRole('button', { name: 'Відкласти й відкрити пошук', exact: true }).click()
  await opened.click()
  const list = page.getByRole('region', { name: 'Відкриті продажі', exact: true })
  await expect(opened).toContainText('22')
  const cards = list.getByRole('article')
  await expect(cards.first()).toContainText('Оплата та чек підтверджені')
  await expect(cards.nth(1)).toContainText('Потрібна перевірка')
  await expect(cards).toHaveCount(20)
  await expect(cards.first()).toContainText('#9119')
  const badge = opened.getByText('22', { exact: true })
  const status = list.getByText('Очікує оплати', { exact: true }).first()
  await expect(badge).toHaveCSS('color', await status.evaluate(element => getComputedStyle(element).color))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(badge).toHaveCSS('animation-name', 'none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(badge).toHaveCSS('animation-name', 'pulse')
  await page.screenshot({ path: info.outputPath('open-sales-390.png'), animations: 'disabled' })
  expect(productQueries).toContainEqual(['101', '102'])
  expect(priorityPages).toContain(1)
  expect(priorityPages).not.toContain(2)
  await expect(list.getByText('Продаж #9100', { exact: true })).toHaveCount(0)
  await list.getByRole('button', { name: 'Показати ще' }).click()
  await expect(cards).toHaveCount(22)
  expect(priorityPages.filter(page => page === 2)).toHaveLength(1)
  await expect(cards.last()).toContainText('Оплачено · очікуємо чек')
  await expect(cards.first()).toContainText('#9119')
  await list.getByRole('button', { name: 'Деталі продажу #9001', exact: true }).click()
  const details = page.getByRole('dialog', { name: 'Деталі продажу', exact: true })
  await expect(details.getByText('Продаж #9001', { exact: true })).toBeVisible()
  await expect(details.getByText('Reuzel Blue', { exact: true })).toBeVisible()
  await expect(details.getByText(/Чек: Ще не запитано/)).toBeVisible()
  await expect(details.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
  await details.getByRole('button', { name: 'Продовжити продаж', exact: true }).click()
  await expect(details.getByRole('img', { name: 'QR для оплати mono' })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Оновити стан', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('sale-details-390.png'), animations: 'disabled' })
  expect(fixture.requests.filter(item => item.path === '/checkouts' && item.method === 'POST')).toHaveLength(2)
  await page.keyboard.press('Escape')
  await expect(details).toHaveCount(0)
  if (role === 'master') {
    await page.getByRole('tab', { name: 'Продати', exact: true }).click()
    await openCurrent(page)
    await page.getByRole('button', { name: 'Відкласти продаж', exact: true }).click()
    await page.getByRole('button', { name: 'Відкласти й відкрити пошук', exact: true }).click()
    await opened.click()
  }
  await expect(list.getByRole('button', { name: 'Перевірити закриття продажу #9002' })).toHaveCount(0)
  await list.getByRole('button', { name: 'Перевірити закриття продажу #9001', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Перевірка закриття продажу', exact: true })
  await expect(modal.getByText('Reuzel Blue', { exact: true })).toBeVisible()
  await expect(modal.getByText(/Чек: Ще не запитано/)).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Перевірити й закрити', exact: true })).toBeVisible()
  await expect.poll(() => modal.evaluate(node => getComputedStyle(node.parentElement!).opacity)).toBe('1')
  await page.screenshot({ path: info.outputPath('sale-quick-close-390.png'), animations: 'disabled' })
  await modal.getByRole('button', { name: 'Перевірити й закрити', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('Продаж залишається відкритим.')
  await modal.getByRole('button', { name: 'Перевірити стан і повторити запит', exact: true }).click()
  await expect(modal.getByRole('alert')).toContainText('тимчасово недоступна')
  await modal.getByRole('button', { name: 'Перевірити стан і повторити запит', exact: true }).click()
  await expect(modal.getByText('Продаж закрито. Резерв товару знято.')).toBeVisible()
  expect(attempts).toHaveLength(3)
  expect(attempts[0]?.key).toBeTruthy()
  expect(attempts.every(item => item.key === attempts[0]?.key && item.revision === 3)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(opened).toContainText('21')
  await expect(list.getByRole('button', { name: 'Деталі продажу #9001', exact: true })).toHaveCount(0)
  if (role === 'master') {
    await page.reload()
    await opened.click()
    await expect(opened).toContainText('21')
    await expect(list.getByRole('button', { name: 'Деталі продажу #9001', exact: true })).toHaveCount(0)
  }
})

test('simple deferred checkout keeps catalog first and reopens the same intent', async ({ page }, testInfo) => {
 const fixture=await setup(page,{manualRefresh:true,projectCheckout:checkout=>({...checkout,status:'requires_review',blocking_reasons:['creation_unknown'],payment:{...checkout.payment,status:'unknown',invoice_id:null,qr_payload:null},actions:{...checkout.actions,can_refresh:false,can_verify_invoice:true}})})
 await page.setViewportSize({width:390,height:844})
 await page.goto('/orders/pos');await select(page)
 await page.getByRole('button',{name:'Відкласти',exact:true}).click()
 await page.getByRole('button',{name:'Відкласти й відкрити пошук',exact:true}).click()
 await expect(page.getByLabel('Знайти товар',{exact:true})).toBeVisible()
 await page.reload()
 await expect(page.getByLabel('Знайти товар',{exact:true})).toBeVisible()
 await expect(page.getByRole('img',{name:'QR для оплати mono'})).toHaveCount(0)
 await page.getByRole('button',{name:'Поточний продаж · Відкрити',exact:true}).click()
 await expect(page.getByRole('button',{name:'Перевірити оплату',exact:true})).toBeVisible()
 await page.screenshot({path:testInfo.outputPath('simple-unknown-390.png'),fullPage:true})
 expect(fixture.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(1)
})

for(const role of ['master','admin'] as const) test(`simple cart survives history filters and same-actor revalidation: ${role}`, async ({page},testInfo)=>{
 const fixture=await setup(page,{role})
 await page.route('**/pos/my-sales*',route=>route.fulfill({json:{items:[],total:0,page:1,page_size:20}}))
 await page.setViewportSize({width:390,height:844})
 await page.goto('/orders/pos')
 await page.getByLabel('Знайти товар',{exact:true}).fill('Reuzel')
 await page.getByRole('button',{name:'Додати: Reuzel Blue',exact:true}).click()
 const bar=page.getByRole('region',{name:'Панель кошика'})
 await expect(bar).toContainText('1 шт.')
 await expect(bar).toContainText('310,00')
 await page.getByRole('tab',{name:role==='admin'?'Історія':'Мої продажі',exact:true}).click()
 await openHistoryFilters(page)
 const dialog=page.locator('[data-testid=base-filter-panel]').filter({visible:true})
 await dialog.getByLabel(role==='admin'?'Пошук продажу':'Пошук продажів',{exact:true}).fill('Reuzel')
 await dialog.getByRole('button',{name:'Застосувати',exact:true}).click()
 await expect(dialog).not.toBeVisible()
 await expect(page).toHaveURL(role==='admin'?/[?&]q=Reuzel/:/my_q=Reuzel/)
 await page.getByRole('tab',{name:'Продати',exact:true}).click()
 await expect(bar).toContainText('1 шт.')
 await expect(bar).toContainText('310,00')
 await page.screenshot({path:testInfo.outputPath(`simple-filled-${role}-390.png`),fullPage:true})
 expect(fixture.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
})

for(const role of ['master','admin'] as const) test(`foundation POS uses shared controls: ${role} dark`,async({page},testInfo)=>{
 const fixture=await setup(page,{role,secondOffer:true})
 await page.emulateMedia({reducedMotion:'reduce'})
 for(const width of [375,390,767,768,1279,1280]){
  await page.setViewportSize({width,height:844})
  await page.goto('/orders/pos')
  const search=page.getByLabel('Знайти товар',{exact:true})
  await expect(search).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0)
  if(width===390)await page.screenshot({path:testInfo.outputPath(`foundation-${role}-dark-empty.png`),fullPage:true,animations:'disabled'})
  await search.fill('Reuzel')
  await page.getByRole('button',{name:'Додати: Reuzel Blue',exact:true}).click()
  const bar=page.getByRole('region',{name:'Панель кошика'})
  await expect(bar.getByRole('button',{name:'Перейти до оплати',exact:true})).toBeEnabled()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0)
  if(width===390){
   await page.screenshot({path:testInfo.outputPath(`foundation-${role}-dark-search.png`),fullPage:true,animations:'disabled'})
   await bar.getByRole('button',{name:/Відкрити кошик/}).click()
   const cart=page.getByRole('dialog',{name:'Кошик',exact:true})
   await expect(cart).toBeVisible()
   await page.screenshot({path:testInfo.outputPath(`foundation-${role}-dark-cart.png`),fullPage:true,animations:'disabled'})
   await page.keyboard.press('Escape')
  }
 }
 expect(fixture.requests.filter(r=>r.path==='/checkouts'&&r.method==='POST')).toHaveLength(0)
 expect(fixture.consoleErrors).toEqual([])
})

test('paid sale under review never asks for payment or allows handover', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await setup(page, {
    projectCheckout: checkout => ({
      ...checkout, status: 'requires_review',
      payment: { ...checkout.payment, status: 'paid', qr_payload: null, confirmed_at: checkout.created_at },
      receipt: { ...checkout.receipt, status: 'accepted', recorded_at: checkout.created_at },
    }),
  })
  await page.goto('/orders/pos')
  await select(page)
  await expect(page.getByText('Оплачено', { exact: true })).toBeVisible()
  await expect(page.getByText(/Продаж потребує перевірки/)).toBeVisible()
  await expect(page.getByText(/Оплату не підтверджено/)).toHaveCount(0)
  await expect(page.getByRole('img', { name: 'QR для оплати mono' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Товар видано' })).toHaveCount(0)
  expect(fixture.requests.filter(request => request.path === '/checkouts')).toHaveLength(1)
  await page.screenshot({ path: info.outputPath('paid-review-390.png'), animations: 'disabled' })
})

test('cash checkout with QR offline completes once and recovers after reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const f = await setup(page, { cash: true, projectCheckout: c => ({
    ...c, status: 'completed', order_status: 'completed',
    payment: { provider: 'cash', status: 'paid', invoice_id: null, confirmed_at: c.created_at, qr_payload: null },
    receipt: { issuer: null, status: 'not_requested', recorded_at: null, pdf_url: null },
    handover: { status: 'handed_over', actor_user_id: c.employee.user_id, handed_over_at: c.created_at },
    actions: { ...c.actions, can_refresh: false, can_start_new: true },
  }) })
  f.pause()
  await page.goto('/orders/pos')
  await page.getByLabel('Знайти товар', { exact: true }).fill('00000101')
  await page.getByLabel('Знайти товар', { exact: true }).press('Enter')
  await page.getByRole('button', { name: /Додати: Reuzel Blue/ }).click()
  await expect(page.getByRole('radio', { name: 'Карткою (QR)' }).locator('svg')).toBeVisible()
  await page.getByRole('button', { name: /Відкрити кошик/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: 'Готівкою' }).press('Space')
  await expect(dialog.getByRole('radio', { name: 'Готівкою' })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Готівку отримано, товар видано' }).click()
  await expect(page.getByText('Оплачено готівкою · Товар видано')).toBeVisible()
  await page.reload()
  await openCurrent(page)
  await expect(page.getByText('Оплачено готівкою · Товар видано')).toBeVisible()
  expect(f.requests.filter(r => r.method === 'POST' && r.path !== '/cart/quote').map(r => r.path)).toEqual(['/checkouts'])
  expect(f.requests.find(r => r.path === '/checkouts')?.body.cash_received_and_handed_over_minor).toBe(31000)
  expect(f.external).toEqual([])
})


test('admin manual cancellation requires reconciliation and rereads a lost response', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  const fixture = await expiredCloseFixture(page, 'manual')
  await page.goto('/admin/product-sales')
  const dialog = await fixture.open(page)
  const submit = dialog.getByRole('button', { name: 'Скасувати продаж', exact: true })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Причина скасування').fill('Тестовий продаж')
  await expect(submit).toBeDisabled()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('checkbox')).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await expect(submit).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText(/Продаж скасовано. Резерв товару знято/)).toBeVisible()
  await expect(submit).toHaveCount(0)
  await expect(dialog).toContainText('Виконавець — Адміністратор #18')
  await expect(dialog).toContainText('Причина — Тестовий продаж')
  await expect(dialog.getByText('Резерв знято', { exact: true })).toBeVisible()
  await expect(dialog.locator('time')).toHaveText('31.12.26, 12:00')
  expect(fixture.posts()).toHaveLength(1)
  expect(fixture.posts()[0]?.body).toEqual({ expected_revision: 2, reason: 'Тестовий продаж', reconciled: true })
})
