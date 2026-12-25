import { expect, test, type Page } from '@playwright/test'
const token='X'.repeat(32),proof='A'.repeat(64),key='cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const body={firstName:'Synthetic',lastName:'Buyer',phoneNumber:'+380501112230',shippingCompany:'novaPost',shippingMethod:'warehouse',shippingArea:'Test',shippingCity:'Test',shippingWarehouseNumber:'1',shippingStreet:'',buildingNumber:'',shippingApartment:'',paymentMethod:'cashOnDelivery',comment:'',items:[{product_id:123,quantity:1}],shippingSettlementRef:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',shippingWarehouseRef:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}
async function fixture(page:Page,authenticated:boolean,mode='queued'){
 let creates=0,bootstraps=0
 const customer={id:42,name:'Synthetic',phone:body.phoneNumber,phone_verified_at:'2026-01-01T00:00:00Z',email:null}
 await page.context().addCookies([{name:'fixture-session',value:'private-fixture',url:'http://127.0.0.1:6606'}])
 await page.addInitScript(({body,key,authenticated})=>{sessionStorage.setItem('shop-checkout-intent-v1',JSON.stringify({key,body,scope:authenticated?'customer:42':'guest',expectedTotal:'100.00'}))},{body,key,authenticated})
 await page.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort())
 await page.route('**/api/v1/**',async route=>{
  const r=route.request(),path=new URL(r.url()).pathname
  if(path.endsWith('/customers/me'))return authenticated?route.fulfill({json:customer}):route.fulfill({status:401,json:{}})
  if(path.endsWith('/auth/session/renew')){const now=Date.now();return route.fulfill({json:{session_generation:'a'.repeat(32),server_time:new Date(now).toISOString(),access_expires_at:new Date(now+240000).toISOString(),idle_expires_at:new Date(now+3600000).toISOString(),absolute_expires_at:new Date(now+3600000).toISOString()}})}
  if(path.endsWith('/public/orders')&&r.method()==='POST'){
   creates++;expect(r.headers()['idempotency-key']).toBe(key)
   if(mode==='lost-response'&&creates===1)return route.fulfill({status:503,json:{detail:'Unknown synthetic outcome'}})
   return route.fulfill({status:201,json:{id:987,status:'pending',total_amount:'100.00',payment_method:'cashOnDelivery',items:[{id:1,product_id:123,product_name:'Synthetic product',quantity:1,price:'100.00',total_price:'100.00'}],guest_tracking_url:authenticated?null:`/api/v1/public/orders/tracking/${proof}`}})
  }
  if(path.endsWith('/public/shop-status/bootstrap')){
   bootstraps++;expect(r.headers()['idempotency-key']).toBe(key)
   expect(r.postDataJSON()).toEqual(authenticated?{order_id:987}:{order_id:987,guest_tracking_token:proof})
   expect(await r.headerValue('cookie')).toBe(authenticated?'fixture-session=private-fixture':null)
   expect(await r.headerValue('x-expected-principal')).toBe(authenticated?'customer:42':null)
   if(mode==='error')return route.fulfill({status:503,json:{detail:'injected-sensitive-error'}})
   return route.fulfill({json:{status_url:mode==='off'?null:mode==='malicious'?`https://outside.example/shop/status#${token}`:`https://soulcuts.com.ua/shop/status#${token}`,sms_eligible:mode!=='off',sms_state:mode==='off'?'unavailable':mode==='accepted'?'accepted':'queued'}})
  }
  if(path.endsWith('/public/shop-status'))return route.fulfill({json:{order_number:'987',items:[{name:'Synthetic product',quantity:1,line_total_minor:10000}],total_minor:10000,currency:'UAH',status:'pending',payment_confirmed:false,receipt_available:false,refund_confirmed:false,shipments:[],parcels:[],expires_at:null}})
  return route.fulfill({json:{items:[],total:0,enabled:false}})
 })
 return {creates:()=>creates,bootstraps:()=>bootstraps}
}
for(const authenticated of [false,true])for(const mobile of [false,true])test(`checkout status link ${authenticated?'account':'guest'} no email ${mobile?'mobile':'desktop'}`,async({page})=>{
 const f=await fixture(page,authenticated)
 await page.setViewportSize({width:mobile?390:1440,height:mobile?844:1000})
 await page.goto('/shop/checkout/purchase')
 await page.getByRole('button',{name:'Перевірити замовлення',exact:true}).click()
 const link=page.getByTestId('checkout-status-link')
 await expect(link).toHaveAttribute('href',`/shop/status#${token}`)
 await expect(page.getByTestId('creation-sms-state')).toHaveText('SMS із посиланням у черзі.')
 expect(f.creates()).toBe(1);expect(f.bootstraps()).toBe(1)
 expect(await page.evaluate(value=>JSON.stringify({local:{...localStorage},session:{...sessionStorage},history:history.state}).includes(value),token)).toBe(false)
 await page.screenshot({path:`/tmp/sc-order-comms-audit/checkout-status-${authenticated?'account':'guest'}-${mobile?'mobile':'desktop'}.png`,fullPage:true,animations:'disabled'})
 await link.click()
 await expect(page.getByText('Замовлення №987')).toBeVisible()
 expect(page.url()).toMatch(/\/shop\/status$/)
})
for(const mode of ['off','malicious','error','accepted','lost-response'])test(`checkout status bootstrap ${mode} preserves one order`,async({page})=>{
 const f=await fixture(page,false,mode)
 await page.goto('/shop/checkout/purchase')
 await page.getByRole('button',{name:'Перевірити замовлення',exact:true}).click()
 if(mode==='lost-response'){
  await expect(page.getByRole('alert').first()).toBeVisible()
  await page.reload()
  await page.getByRole('button',{name:'Перевірити замовлення',exact:true}).click()
 }
 await expect(page.getByTestId('order-confirmation')).toBeVisible()
 await expect.poll(f.bootstraps).toBe(1)
 if(['off','malicious','error'].includes(mode)){
  await expect(page.getByTestId('checkout-status-link')).toHaveCount(0)
  await expect(page.getByTestId('creation-sms-state')).toHaveCount(0)
 }else{
  await expect(page.getByTestId('checkout-status-link')).toBeVisible()
  if(mode==='accepted')await expect(page.getByTestId('creation-sms-state')).toHaveText('SMS із посиланням передано оператору.')
 }
 expect(f.creates()).toBe(mode==='lost-response'?2:1)
 expect(await page.evaluate(value=>JSON.stringify({...sessionStorage,...localStorage}).includes(value),token)).toBe(false)
})
