import { expect, test } from '@playwright/test'
for (const mobile of [false,true]) test(`notification opens exact pending registration ${mobile ? 'mobile' : 'desktop'} without approving`,async({page})=>{
 let missing=false
 const writes:{path:string,body:unknown}[]=[]
 const registration={id:77,email:'synthetic@example.test',first_name:'Synthetic',last_name:'Applicant',first_name_en:'Synthetic',last_name_en:'Applicant',phone:'+380501112230',description:'Synthetic application for review.',start_date:'2026-01-01',submitted_at:'2026-01-01T09:00:00Z',has_avatar:false}
 await page.setViewportSize({width:mobile?390:1440,height:mobile?844:1000})
 await page.route('**/*',route=>['localhost','127.0.0.1'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort())
 await page.route('**/api/v1/**',async route=>{
  const r=route.request(),path=new URL(r.url()).pathname
  if(path.endsWith('/auth/me'))return route.fulfill({json:{id:41,email:'admin@example.test',is_active:true,is_superuser:true,role:'admin'}})
  if(path.endsWith('/auth/session/renew')){const now=Date.now();return route.fulfill({json:{session_generation:'a'.repeat(32),server_time:new Date(now).toISOString(),access_expires_at:new Date(now+240000).toISOString(),idle_expires_at:new Date(now+3600000).toISOString(),absolute_expires_at:new Date(now+3600000).toISOString()}})}
  if(r.method()!=='GET'){writes.push({path,body:r.postDataJSON()});expect(path).toBe('/api/v1/backoffice/attention/events/61');expect(r.postDataJSON()).toEqual({unread:false});return route.fulfill({json:{ok:true}})}
  if(path.endsWith('/attention/unread'))return route.fulfill({json:{unread_count:writes.length?0:1}})
  if(path.endsWith('/attention/events'))return route.fulfill({json:{items:[{id:61,kind:'master_verified',target:'master',entity_id:77,created_at:'2026-01-01T09:00:00Z',priority:'normal',state:'new',assigned_to:null,unread:!writes.length,read_at:null}],next_before:null}})
  if(path.endsWith('/master-registrations'))return route.fulfill({json:missing?[]:[{...registration,id:78,first_name:'Other'},registration]})
  if(path.endsWith('/77/photo/photo'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="gray"/></svg>'})
  return route.fulfill({json:[]})
 })
 await page.goto('/settings/security')
 await page.getByRole('button',{name:/Внутрішні сповіщення:/}).click()
 await page.getByRole('button',{name:/Підтверджена заявка майстра.*#77/}).click()
 await expect(page).toHaveURL(/\/masters\?registration=77#master-registrations$/)
 const section=page.locator('#master-registrations')
 await expect(section.getByText('Synthetic application for review.',{exact:true})).toBeVisible()
 await expect(page.locator('#registration-review-77')).toHaveAttribute('aria-expanded','true')
 await expect(page.locator('#registration-review-78')).toHaveAttribute('aria-expanded','false')
 await expect(page.locator('#registration-review-77')).toBeFocused()
 expect(writes).toHaveLength(1)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await page.screenshot({path:`/tmp/sc-order-comms-audit/registration-${mobile?'mobile':'desktop'}.png`,fullPage:true,animations:'disabled'})
 missing=true
 await page.reload()
 await expect(section.getByText('Ця заявка вже опрацьована або недоступна.',{exact:false})).toBeVisible()
 await expect(section.getByRole('button',{name:'Схвалити заявку',exact:true})).toHaveCount(0)
 expect(writes).toHaveLength(1)
})
