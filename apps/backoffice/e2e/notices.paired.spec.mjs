import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
const enabled = process.env.SC_NOTICE_PAIRED === '1';
test.beforeEach(async ({context}) => { await context.setOffline(false) });
test.skip(!enabled, 'Requires disposable sc-fe-notices-pair-api fixture; never point at production');
function backend(method, path, body = '', actor = 41, principal = '') {
  const args=['--silent','--show-error','--max-time','15','--write-out','\n%{http_code}','-X',method,'-H','Content-Type: application/json','-H',`X-Pair-Actor: ${actor}`];
  if (principal) args.push('-H',`X-Expected-Principal: ${principal}`);
  if (body) args.push('--data',body);
  args.push('http://127.0.0.1:8809'+path);
  const output=execFileSync('curl',args,{encoding:'utf8',timeout:20000});
  const index=output.lastIndexOf('\n');
  return {status:Number(output.slice(index+1)),body:output.slice(0,index)};
}
async function backendAsync(method,path,body,actor,principal,checkoutKey='') {
 const r=await fetch('http://127.0.0.1:8809'+path,{method,headers:{'Content-Type':'application/json','X-Pair-Actor':String(actor),...(principal?{'X-Expected-Principal':principal}:{}),...(checkoutKey?{'Idempotency-Key':checkoutKey}:{})},...(body?{body}:{}),signal:AbortSignal.timeout(15000)});
 return {status:r.status,body:await r.text()};
}
async function connect(page, actor = 41) {
    await page.route('**/*', route => {
        const u = new URL(route.request().url());
        return ['127.0.0.1', 'localhost'].includes(u.hostname) ? route.continue() : route.abort();
    });
    await page.route('**/api/v1/**', async (route) => {
        const req = route.request(), url = new URL(req.url());
        if (url.pathname.endsWith('/auth/session/renew')) {
            const now = Date.now();
            return route.fulfill({ json: { session_generation: 'a'.repeat(32), server_time: new Date(now).toISOString(), access_expires_at: new Date(now + 240000).toISOString(), idle_expires_at: new Date(now + 3600000).toISOString(), absolute_expires_at: new Date(now + 3600000).toISOString() } });
        }
        if (/\/backoffice\/(?:auth\/me|attention|shop-notices)/.test(url.pathname) || ['/api/v1/public/shop-status', '/api/v1/public/shop-status/bootstrap', '/api/v1/public/customers/me'].includes(url.pathname)) {
            const result = await backendAsync(req.method(), url.pathname + url.search, req.postData() || '', actor, await req.headerValue('x-expected-principal') || '', await req.headerValue('idempotency-key') || '');
            return route.fulfill({ status: result.status, contentType: 'application/json', body: result.body });
        }
        if (url.pathname.endsWith('/masters/me/bookings/108')) return route.fulfill({ json: { id:108,master_id:7,customer_name:'Synthetic paired booking',status:'confirmed',start_at:'2026-01-06T09:00:00Z',end_at:'2026-01-06T09:30:00Z',services:[],total_amount:'400.00',created_at:'2026-01-05T09:00:00Z' } });
        return route.fulfill({ json: [] });
    });
}
test('real v2 status DTO renders through Shop entrypoint', async ({ page }) => {
    await connect(page);
    await page.goto(`http://127.0.0.1:6606/shop/status#${'X'.repeat(32)}`);
    await expect(page.getByText('Замовлення №102')).toBeVisible();
    await expect(page.getByText('Kent A 12T Handmade', { exact: false })).toBeVisible();
    expect(page.url()).toBe('http://127.0.0.1:6606/shop/status');
});
test('real attention persistence and feedback queue; master authorization', async ({ page }) => {
    await connect(page);
    await page.goto('/dashboard');
    const bell = page.getByRole('button', { name: /^Внутрішні сповіщення:/ });
    await bell.click();
    await expect(page.getByRole('dialog', { name: 'Внутрішні сповіщення', exact: true })).toBeVisible();
    const initial = JSON.parse(backend('GET', '/api/v1/backoffice/attention/unread').body).unread_count;
    expect(initial).toBe(3);
    await page.getByRole('button', { name: /Нове звернення клієнта.*#71/ }).click();
    await expect(page.getByRole('heading', { name: 'Звернення клієнта' })).toBeVisible();
    expect(JSON.parse(backend('GET', '/api/v1/backoffice/attention/unread').body).unread_count).toBe(initial - 1);
    const path = '/api/v1/backoffice/attention/events/33';
    const before = JSON.parse(backend('GET', '/api/v1/backoffice/attention/events?unread=false').body).items[0].read_at;
    expect(backend('PATCH', path, '{"unread":false}', 41, 'admin:41').status).toBe(200);
    expect(JSON.parse(backend('GET', '/api/v1/backoffice/attention/events?unread=false').body).items[0].read_at).toBe(before);
    await page.getByLabel('Текст відповіді').fill('Synthetic paired response');
    await page.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click();
    await expect(page.getByText('Відповідь прийнята до надсилання.', { exact: false })).toBeVisible();
    const feedback = JSON.parse(backend('GET', '/api/v1/backoffice/attention/feedback/71').body);
    expect(feedback.deliveries.some((d) => d.status === 'queued')).toBe(true);
    expect(backend('GET', '/api/v1/backoffice/attention/events', '', 42).status).toBe(403);
    expect(backend('PATCH', path, '{"unread":false}', 42, 'admin:42').status).toBe(403);
    const own = JSON.parse(backend('GET', '/api/v1/backoffice/attention/master/events', '', 42).body);
    expect(own.items.length).toBeGreaterThan(0);
    expect(JSON.parse(backend('GET', '/api/v1/backoffice/attention/master/events', '', 43).body).items).toEqual([]);
    expect(backend('PATCH', `/api/v1/backoffice/attention/master/events/${own.items[0].id}`, '{"unread":false}', 43, 'admin:43').status).toBe(404);
    await page.reload();
    await expect(page.getByRole('button', { name: /Внутрішні сповіщення: 2 непрочитаних/ })).toBeVisible();
});
test('real SMS preview and optimistic versioned persistence', async ({ page }) => {
    await connect(page);
    await page.goto('/messaging/templates');
    await expect(page.getByRole('heading', { name: 'SMS магазину', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Перевірити та переглянути', exact: true }).click();
    await expect(page.getByText('UCS-2', { exact: false }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Зберегти шаблон', exact: true }).click();
    await expect(page.getByText('Шаблон збережено.', { exact: false })).toBeVisible();
    const templates = JSON.parse(backend('GET', '/api/v1/backoffice/shop-notices/templates').body);
    expect(templates.some((t) => t.version === 1)).toBe(true);
    const t = templates.find((t) => t.version === 1);
    expect(backend('PUT', `/api/v1/backoffice/shop-notices/templates/${t.kind}/${t.locale}`, JSON.stringify({ body: t.body, version: 0 }), 41, 'admin:41').status).toBe(409);
});

test('master browser uses real scoped inbox and persistent read endpoint', async ({ page }) => {
 await connect(page,42);
 await page.goto('/settings/security');
 const bell=page.getByRole('button',{name:/Внутрішні сповіщення: 1 непрочитаних/});
 await expect(bell).toBeVisible();
 await bell.click();
 await expect(page.getByRole('dialog',{name:'Внутрішні сповіщення',exact:true})).toBeVisible();
 expect(JSON.parse(backend('GET','/api/v1/backoffice/attention/master/unread','',42).body).unread_count).toBe(1);
 await page.getByRole('button',{name:/Ваше бронювання перенесено.*#108/}).click();
 await expect(page.getByRole('heading',{name:'#108 · Synthetic paired booking',exact:true})).toBeVisible();
 const own=JSON.parse(backend('GET','/api/v1/backoffice/attention/master/events','',42).body).items[0];
 expect(own.unread).toBe(false);expect(own.read_at).toBeTruthy();
 await expect(page.getByRole('button',{name:/Внутрішні сповіщення: 0 непрочитаних/})).toBeVisible();
});

for (const own of [false,true]) test(`real v3 bootstrap connects checkout to SMS status (${own?'owner':'guest'})`, async({page})=>{
 const actor=own?142:41;
 const response=JSON.parse(backend('GET','/api/v1/fixture/checkout','',actor).body);
 const key='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 const body={firstName:'Synthetic',lastName:'Buyer',phoneNumber:'+380501112230',shippingCompany:'novaPost',shippingMethod:'warehouse',shippingArea:'Test',shippingCity:'Test',shippingWarehouseNumber:'1',shippingStreet:'',buildingNumber:'',shippingApartment:'',paymentMethod:'cashOnDelivery',comment:'',items:[{product_id:123,quantity:2}]};
 await connect(page,actor);
 await page.addInitScript(({body,key,own})=>sessionStorage.setItem('shop-checkout-intent-v1',JSON.stringify({key,body,scope:own?'customer:42':'guest',expectedTotal:'718.00'})),{body,key,own});
 let creates=0;
 await page.route('**/api/v1/public/orders',async route=>{creates++;expect(route.request().headers()['idempotency-key']).toBe(key);return route.fulfill({status:201,json:response})});
 await page.goto('http://127.0.0.1:6606/shop/checkout/purchase');
 await page.getByRole('button',{name:'Перевірити замовлення',exact:true}).click();
 const link=page.getByTestId('checkout-status-link');
 await expect(link).toHaveAttribute('href',`/shop/status#${(own?'Y':'X').repeat(32)}`);
 await expect(page.getByTestId('creation-sms-state')).toHaveText('SMS із посиланням готується до надсилання.');
 expect(creates).toBe(1);
 expect(await page.evaluate(value=>JSON.stringify({...localStorage,...sessionStorage}).includes(value),(own?'Y':'X').repeat(32))).toBe(false);
 await link.click();
 await expect(page.getByText(`Замовлення №${response.id}`)).toBeVisible();
 expect(page.url()).toMatch(/\/shop\/status$/);
});
