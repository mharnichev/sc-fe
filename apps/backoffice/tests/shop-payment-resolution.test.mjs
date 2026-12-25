import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript-test-api'
const require = createRequire(import.meta.url), vue = await import(pathToFileURL(createRequire(require.resolve('nuxt/package.json')).resolve('vue')).href)
let sequence = 0
const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}#${sequence++}`)
const tick = () => new Promise(resolve => setImmediate(resolve)), deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const hash = 'a'.repeat(64), reference = '11111111-1111-4111-8111-111111111111', intentId = '22222222-2222-4222-8222-222222222222'
const policy = { id: 'bank-closure', approved: true, environment: 'test', issuer: 'SyntheticBank', account: 'SyntheticAccount', document_types: ['bank_closure_statement'] }
const common = (revision = 1) => ({ expected_revision: revision, expected_profile_id: 'profile-A', expected_profile_hash: hash })
const snapshot = () => ({ order_id: 321, revision: 5, enabled: true, paid_profile_id: 'profile-A', paid_profile_hash: hash, invoice_profile_id: 'profile-A', invoice_profile_hash: hash, cases: [], actions: { open_paid_cancellation: true, replay_open_paid_cancellation: true, open_invoice_review: true, replay_open_invoice_review: true }, blocking_reasons: [] })
const record = (kind = 'paid_cancellation', status = kind === 'paid_cancellation' ? 'awaiting_sale' : 'inspection_required', revision = 1) => ({ id: 7, kind, order_id: 321, revision, order_revision: 6, profile_id: 'profile-A', profile_hash: hash, protocol: kind === 'paid_cancellation' ? 'full_sale_then_return' : 'inspect_correct_or_bank_closure', test_context: true, status, reason: 'Synthetic full cancellation', snapshot: { order_id: 321, amount_minor: 20000, currency: 'UAH', goods_in_custody: true, reserved_lines: [{ order_item_id: 501, product_id: 8, quantity: 2 }], intent_id: intentId, reference, original_invoice_id: 'originalInvoice', known_invoice_ids: ['originalInvoice'], payment_confirmation_id: kind === 'paid_cancellation' ? 2 : null, test_context: true }, known_invoice_ids: ['originalInvoice'], observations: [], correction: null, closure: null, finalization: null, exceptions: [], financial_return_id: null, sale_document_id: null, manual_policy: policy, manual_policy_hash: hash, actions: { inspect: kind === 'invoice_review', correct_invoice: kind === 'invoice_review', close_unpaid: kind === 'invoice_review', financial_claim: status === 'awaiting_claim', finalize_paid: status === 'ready_to_finalize', replay_open: true, replay_inspect: true, replay_correct_invoice: true, replay_close_unpaid: true, replay_financial_claim: true, replay_finalize_paid: true }, blocking_reasons: [] })
const withCase = item => ({ ...snapshot(), revision: item.order_revision, cases: [item], actions: { replay_open_paid_cancellation: true, replay_open_invoice_review: true } })
const observation = (id, invoice, ref = reference) => ({ id, invoice_id: invoice, error_code: null, proof: { verified: true, invoice_id: invoice, reference: ref, amount_minor: 20000, final_amount_minor: null, currency: 'UAH', currency_code: 980, status: 'created', created_at: '2026-10-19T10:00:00Z', modified_at: '2026-10-19T10:00:00Z', observed_at: '2026-10-19T10:00:00Z', has_cancellations: false, authority: 'test', transport: 'mock_http', proof_hash: hash }, proof_hash: hash, operator_id: 2, created_at: '2026-10-19T10:00:00Z' })
const setup = async ({ api, storage = new Map(), component = 'OrderShopPaymentResolution' } = {}) => {
 const auth = vue.reactive({ user: { id: 2, can_record_sales: true, can_manage_fiscal_settings: true } }), props = vue.reactive({ order: { id: 321, channel: 'shop', revision: 5, fulfillment_method: 'pickup' }, refreshToken: 0, profileReady: true }), events = []
 const sales = await importSource(await readFile(new URL('../utils/orderSales.ts', import.meta.url), 'utf8'))
 Object.assign(globalThis, vue, sales, { useAuthStore: () => auth, useApi: () => api || (async () => snapshot()), defineProps: () => props, defineEmits: () => (...args) => events.push(args), useBookingFormatting: () => ({ formatDateTime: String, formatMoney: String }), localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } })
 Object.assign(globalThis, await importSource((await readFile(new URL('../composables/useOrderSalesCommand.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '').replace(/import\.meta\.client/g, 'true')))
 Object.assign(globalThis, await importSource((await readFile(new URL('../utils/shopPayments.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '')))
 const utilities = await importSource((await readFile(new URL('../utils/shopPaymentResolution.ts', import.meta.url), 'utf8')).replace(/import\.meta\.client/g, 'true'));Object.assign(globalThis, utilities, await importSource((await readFile(new URL('../utils/shopCheckboxFiscal.ts', import.meta.url), 'utf8')).replace(/^import .*\n/gm, '').replace(/import\.meta\.client/g, 'true')))
 const source = (await readFile(new URL(`../components/orders/${component}.vue`, import.meta.url), 'utf8')).split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*\n/gm, '').replace(/import\.meta\.client/g, 'true')
 const exports = component === 'OrderShopPaymentResolution' ? 'state, loading, error, read, paid, review, inspect, correction, claim, close, finalize, selectedId, record, recovered, recovering, reason, custody, invoiceId, foreignId, replacementId, correctionConfirmed, claimReason, claimConfirmed, finalizeConfirmed, bankType, bankSource, bankDocument, bankLine, bankDate, bankVerified, noMoney, noHold, allInvoicesClosed, workerStopped, workerStoppedAt, workerEvidence, bankEvidence, canOpen, canCase, openCase, runCase, reload, testContext' : component === 'OrderShopPayments' ? 'state, pinnedInvoiceId, invoiceId, canRun, send, verify' : 'state, record, canRecord, receiveReturn, receive'
 const module = await importSource(`export function instantiate() {\n${source}\nreturn {${exports}};\n}`), scope = vue.effectScope(), panel = scope.run(() => module.instantiate());await tick()
 return { panel, auth, props, events, storage, utilities, stop: () => scope.stop() }
}
const fillOpen = panel => { panel.reason.value = 'Synthetic cancellation or review'; panel.custody.value = true }
const fillClosure = panel => { panel.bankType.value = 'bank_closure_statement';panel.bankSource.value = 'Synthetic external bank closure document';panel.bankDocument.value = 'DOC-1';panel.bankLine.value = 'LINE-1';panel.bankDate.value = '2026-10-19T13:00:00';panel.noMoney.value = true;panel.noHold.value = true;panel.allInvoicesClosed.value = true;panel.bankVerified.value = true }

test('mount only reads and off/denied/wrong-order states cannot mutate', async () => {
 for(const kind of ['off','denied','wrong-order']){const calls=[];const f=await setup({api:async(_p,o)=>{calls.push(o?.method||'GET');if(kind==='denied')throw{status:403};const s=snapshot();if(kind==='off')s.actions={};if(kind==='wrong-order')s.order_id=999;return s}});fillOpen(f.panel);await f.panel.openCase('paid_cancellation');assert.deepEqual(calls,['GET']);f.stop()}
})
test('full paid cancellation sends custody, revision and server profile only; never client lines/money/receipt',async()=>{
 let current=snapshot();const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase(record());return current.cases[0]}return current}});fillOpen(f.panel);await f.panel.openCase('paid_cancellation');assert.deepEqual(posts[0].body,{...common(5),reason:'Synthetic cancellation or review',goods_in_custody:true});assert.equal(posts[0].path,'/backoffice/shop-payment-resolutions/orders/321/paid-cancellation');assert.equal(f.panel.record.value.status,'awaiting_sale');assert.equal(posts.length,1);assert.equal(f.storage.size,0);f.stop()
})
test('opening requires explicit custody and never creates original sale automatically',async()=>{
 let posts=0;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST')posts++;return snapshot()}});f.panel.reason.value='Reason';await f.panel.openCase('paid_cancellation');assert.equal(posts,0);f.stop()
})
test('financial claim is separate and sends whole-case identity, never physical or quantity authority',async()=>{
 const item=record('paid_cancellation','awaiting_claim',2);let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:3,status:'awaiting_refund',financial_return_id:17});return current.cases[0]}return current}});f.panel.claimReason.value='Full refund basis';f.panel.claimConfirmed.value=true;await f.panel.runCase('financial_claim');assert.deepEqual(posts[0].body,{...common(2),reason:'Full refund basis'});assert.equal(posts[0].path,'/backoffice/shop-payment-resolutions/cases/7/financial-claim');assert.equal(f.panel.record.value.financial_return_id,17);assert.equal(posts.length,1);f.stop()
})
test('paid finalize needs fresh permission and explicit separate confirmation',async()=>{
 const item=record('paid_cancellation','ready_to_finalize',4);let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:5,status:'closed_paid',finalization:{id:9}});return current.cases[0]}return current}});await f.panel.runCase('finalize_paid');assert.equal(posts.length,0);f.panel.finalizeConfirmed.value=true;await f.panel.runCase('finalize_paid');assert.deepEqual(posts[0].body,{...common(4),confirm:true});assert.equal(f.panel.record.value.status,'closed_paid');f.stop()
})
test('inspection is an explicit GET-bank-backed command, never automatic order money',async()=>{
 const item=record('invoice_review');let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:2,status:'review_required',observations:[observation(1,o.body.invoice_id)]});return current.cases[0]}return current}});f.panel.invoiceId.value='candidate';await f.panel.runCase('inspect');assert.deepEqual(posts[0].body,{...common(),invoice_id:'candidate'});assert.equal(f.panel.record.value.status,'review_required');assert.equal(posts.length,1);f.stop()
})
test('correction selects two immutable observations and cannot silently verify or record money',async()=>{
 const item={...record('invoice_review','review_required',3),observations:[observation(1,'foreign','foreign-reference'),observation(2,'own')]};let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:4,status:'corrected',correction:{id:8,original_invoice_id:'foreign',replacement_invoice_id:'own'}});return current.cases[0]}return current}});f.panel.foreignId.value='1';f.panel.replacementId.value='2';await f.panel.runCase('correct_invoice');assert.equal(posts.length,0);f.panel.correctionConfirmed.value=true;await f.panel.runCase('correct_invoice');assert.deepEqual(posts[0].body,{...common(3),foreign_observation_id:1,replacement_observation_id:2});assert.equal(f.panel.record.value.status,'corrected');assert.equal(posts.length,1);f.stop()
})
test('manual closure uses current server candidate list/policy and all four exact attestations',async()=>{
 const item={...record('invoice_review','review_required',3),known_invoice_ids:['own','secondOwn']};let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:4,status:'closed_unpaid',closure:{id:10},finalization:{id:11}});return current.cases[0]}return current}});fillClosure(f.panel);for(const field of ['noMoney','noHold','allInvoicesClosed','bankVerified']){f.panel[field].value=false;await f.panel.runCase('close_unpaid');assert.equal(posts.length,0);f.panel[field].value=true}await f.panel.runCase('close_unpaid');assert.deepEqual(posts[0].body,{...common(3),expected_manual_policy_id:policy.id,expected_manual_policy_hash:hash,evidence:{type:'bank_closure_statement',source:'Synthetic external bank closure document',issuer:policy.issuer,account:policy.account,document_id:'DOC-1',line_id:'LINE-1',order_id:321,intent_id:intentId,reference,known_invoice_ids:['own','secondOwn'],verified_at:new Date('2026-10-19T13:00:00').toISOString(),verified:true,no_money:true,no_hold:true,all_reference_invoices_closed:true}});assert.equal(posts.length,1);assert.equal(f.panel.record.value.status,'closed_unpaid');f.stop()
})
test('abandoned dispatch requires current evidence and explicit worker-stop confirmation', async () => {
  const item = record('invoice_review', 'review_required', 3)
  let current = { ...withCase(item), invoice_dispatch_in_flight: true }
  const posts = []
  const fixture = await setup({ api: async (path, options) => {
    if (options?.method !== 'POST') return current
    posts.push({ path, body: options.body })
    current = withCase({ ...item, status: 'closed_unpaid', revision: 4, finalization: { id: 8 } })
    return current.cases[0]
  } })
  const { panel } = fixture
  fillClosure(panel)
  await panel.runCase('close_unpaid')
  assert.equal(posts.length, 0)

  current = { ...current, cases: [{ ...item, actions: { close_abandoned_dispatch: true } }] }
  await panel.reload()
  fillClosure(panel)
  panel.workerStoppedAt.value = '2026-10-19T12:00:00'
  panel.workerEvidence.value = 'Synthetic stop record 1'
  panel.workerStopped.value = true
  panel.workerEvidence.value = 'Synthetic stop record 2'
  await panel.runCase('close_unpaid')
  assert.equal(posts.length, 0)

  panel.workerStopped.value = true
  await panel.runCase('close_unpaid')
  assert.equal(posts.length, 1)
  assert.equal(posts[0].path, '/backoffice/shop-payment-resolutions/cases/7/close-unpaid')
  assert.deepEqual(posts[0].body.evidence.abandoned_dispatch, {
    worker_stopped: true,
    stopped_at: new Date('2026-10-19T12:00:00').toISOString(),
    evidence: 'Synthetic stop record 2',
  })
  fixture.stop()
})
test('failure/expired/404 observations cannot manufacture absent close permission or guessed candidates',async()=>{
 for(const kind of ['expired','failure','404']){const item={...record('invoice_review','review_required'),actions:{inspect:true},observations:[{...observation(1,'candidate'),...(kind==='404'?{proof:null,error_code:'monobank_unavailable'}:{proof:{...observation(1,'candidate').proof,status:kind}})}]};let posts=0;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST')posts++;return withCase(item)}});fillClosure(f.panel);await f.panel.runCase('close_unpaid');assert.equal(posts,0);f.stop()}
})
test('late-success quarantine preserves closure and exposes no financial/physical reopening command',async()=>{
 const item={...record('invoice_review','financial_exception',5),closure:{id:9},finalization:{id:10},exceptions:[{id:11,observation_id:3,reason:'late_success',amount_minor:20000,currency:'UAH',operator_id:2,created_at:'2026-10-19T13:00:00Z'}],actions:{inspect:true}};let posts=0;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST')posts++;return withCase(item)}});fillClosure(f.panel);f.panel.finalizeConfirmed.value=true;f.panel.claimReason.value='No';f.panel.claimConfirmed.value=true;await f.panel.runCase('close_unpaid');await f.panel.runCase('finalize_paid');await f.panel.runCase('financial_claim');assert.equal(posts,0);assert.equal(f.panel.record.value.finalization.id,10);f.stop()
})
test('lost finalize ACK reload reuses exact key/body flagoff and hydrates newest canonical revision',async()=>{
 const storage=new Map(),posts=[];const item=record('paid_cancellation','ready_to_finalize',4);let current=withCase(item),accepted
 const api=async(_p,o)=>{if(o?.method!=='POST')return current;posts.push(o);if(!accepted){accepted={...item,revision:5,status:'closed_paid',finalization:{id:9}};current={...withCase({...accepted,revision:8}),enabled:false};throw Error('Committed response lost')}return accepted}
 const first=await setup({api,storage});first.panel.finalizeConfirmed.value=true;await first.panel.runCase('finalize_paid');first.stop();const second=await setup({api,storage});await second.panel.runCase('finalize_paid');assert.deepEqual(posts[1],posts[0]);assert.equal(second.panel.record.value.revision,8);assert.equal(storage.size,0);second.stop()
})
test('known open ACK with failed GET recovers exact filtered original case by GET only after profile change',async()=>{
 const storage=new Map();let posts=0,fail=false,current=snapshot();const original=record();const api=async(path,o)=>{if(o?.method==='POST'){posts++;current={...snapshot(),actions:{}};fail=true;return original}if(fail)throw Error('Canonical read unavailable');if(path.endsWith('/cases/7'))return original;return current}
 const first=await setup({api,storage});fillOpen(first.panel);await first.panel.openCase('paid_cancellation');assert.equal(JSON.parse([...storage.values()][0]).resultId,7);first.stop();fail=false;current={...snapshot(),paid_profile_id:'B',paid_profile_hash:'b'.repeat(64),cases:[],actions:{}}
 const second=await setup({api,storage});await tick();await second.panel.openCase('paid_cancellation');assert.equal(posts,1);assert.equal(storage.size,0);assert.equal(second.panel.record.value.id,7);second.stop()
})
test('unknown open cannot retarget another profile and preserves old exact intent',async()=>{
 let current=snapshot(),posts=0;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST'){posts++;throw Error('Unknown')}return current}});fillOpen(f.panel);await f.panel.openCase('paid_cancellation');const original=[...f.storage.values()][0];current={...snapshot(),paid_profile_id:'B',paid_profile_hash:'b'.repeat(64)};await f.panel.reload();fillOpen(f.panel);await f.panel.openCase('paid_cancellation');assert.equal(posts,1);assert.equal([...f.storage.values()][0],original);f.stop()
})
for(const change of ['actor','order','permissions','unmount'])test(`late R4 ACK after ${change} never clears saved intent or emits stale changes`,async()=>{
 const wait=deferred();const f=await setup({api:async(path,o)=>o?.method==='POST'?wait.promise:{...snapshot(),order_id:path.includes('/322')?322:321}});fillOpen(f.panel);const pending=f.panel.openCase('paid_cancellation');await tick();if(change==='actor')f.auth.user={id:3};else if(change==='order')f.props.order={id:322,channel:'shop',revision:1};else if(change==='permissions')f.auth.user={id:2,can_record_sales:false};else f.stop();wait.resolve(record());await pending;assert.equal(f.storage.size,1);assert.deepEqual(f.events,[]);f.stop()
})
test('same identity refresh preserves callback and double activation sends one POST',async()=>{
 const wait=deferred();let posts=0,current=snapshot();const f=await setup({api:async(_p,o)=>{if(o?.method==='POST'){posts++;return wait.promise}return current}});fillOpen(f.panel);const a=f.panel.openCase('paid_cancellation'),b=f.panel.openCase('paid_cancellation');await tick();f.props.refreshToken++;await tick();current=withCase(record());wait.resolve(current.cases[0]);await Promise.all([a,b]);assert.equal(posts,1);assert.equal(f.storage.size,0);assert.deepEqual(f.events,[['changed']]);f.stop()
})
test('fresh saved-target read revocation blocks exact retry while pending and after permissions denied',async()=>{
 const wait=deferred(),item=record('paid_cancellation','ready_to_finalize',4);let current=withCase(item),defer=false,filtered=false;const f=await setup({api:async(path,o)=>{if(o?.method==='POST')throw Error('Unknown');if(path.endsWith('/cases/7'))return defer?wait.promise:item;return filtered?{...snapshot(),actions:{}}:current}});f.panel.finalizeConfirmed.value=true;await f.panel.runCase('finalize_paid');filtered=true;await f.panel.reload();await tick();assert.equal(f.panel.canCase('finalize_paid'),true);defer=true;const loading=f.panel.reload();await tick();assert.equal(f.panel.canCase('finalize_paid'),false);wait.resolve({...item,actions:{}});await loading;assert.equal(f.panel.canCase('finalize_paid'),false);assert.equal(f.storage.size,1);f.stop()
})
for(const [status,code,clears]of [[409,'resolution_correction_invalid',true],[503,'resolution_correction_invalid',false],[409,'resolution_identity_conflict',false],[409,'idempotency_conflict',false]])test(`${status} ${code} ${clears?'releases proven refusal':'preserves unknown intent'}`,async()=>{
 const f=await setup({api:async(_p,o)=>{if(o?.method==='POST')throw{status,data:{detail:{code,message:'Not accepted'}}};return snapshot()}});fillOpen(f.panel);await f.panel.openCase('paid_cancellation');assert.equal(f.storage.size,clears?0:1);f.stop()
})
test('revision conflict only clears after successful canonical read; unreadable truth retains request',async()=>{
 for(const failRead of [false,true]){let attempted=false;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST'){attempted=true;throw{status:409,data:{detail:{code:'revision_conflict'}}}}if(attempted&&failRead)throw Error('Read failed');return snapshot()}});fillOpen(f.panel);await f.panel.openCase('paid_cancellation');assert.equal(f.storage.size,failRead?1:0);f.stop()}
})
test('canonical R4 return explicitly has no physical receipt and stale physical action never sends',async()=>{
 for(const fields of [{cancellation_case_id:7,physical_not_required:true},{cancellation_case_id:7,physical_not_required:false},{physical_not_required:true}]){const ret={id:17,order_id:321,sale_document_id:3,revision:1,amount_minor:20000,currency:'UAH',lines:[{order_item_id:501,product_id:8,name:'Product',quantity:2,total_minor:20000}],reason:'Full cancel',authority:'test',transport:'mock_http',refund:null,physical_receipt:null,fiscal_document:null,actions:{refund:true,physical_receipt:true},blocking_reasons:[],...fields};const current={order_id:321,revision:6,profile:'checkbox',authority:'test',transport:'mock_http',sale_document:null,returns:[ret],actions:{},blocking_reasons:[]};let posts=0;const f=await setup({component:'OrderShopCheckboxReturns',api:async(path,o)=>{if(o?.method==='POST')posts++;return path.endsWith('/readiness')?{profile:'checkbox',authority:'test',transport:'mock_http',profile_id:'profile-A',register:{id:'profile-A'}}:current}});assert.equal(f.panel.canRecord('physical_receipt'),false);await f.panel.receiveReturn();assert.equal(posts,0);assert.equal(f.panel.canRecord('refund'),true);assert.equal(f.utilities.resolutionMoney(20000,'UAH'),'200.00 грн');f.stop()}
})
test('foreign and unknown currencies are shown in original minor units and never labelled UAH',async()=>{
 const f=await setup();assert.equal(f.utilities.resolutionMoney(12345,'UAH'),'123.45 грн');assert.match(f.utilities.resolutionMoney(12345,null,392),/^12345 мінімальних одиниць.*392/);assert.doesNotMatch(f.utilities.resolutionMoney(12345,null,392),/грн|UAH|123.45/);assert.match(f.utilities.resolutionMoney(12345,null),/валюту не підтверджено/);assert.equal(f.utilities.resolutionMoney(null,null),'Суму не підтверджено');f.stop()
})

test('R2 uses only the effective corrected invoice; provenance does not automatically accept money',async()=>{
 const current={enabled:true,test_context:true,profile_id:'profile-A',profile_hash:hash,authority:'test',order_id:321,revision:8,mode:'prepayment',intent:{id:intentId,reference,amount_minor:20000,currency:'UAH',invoice_id:'foreign',effective_invoice_id:'own',correction_id:9,status:'awaiting_verification'},payment:null,evidence:null,actions:{verify_invoice:true},blocking_reasons:[],verification_status:null,readiness:{enabled:true,provider_available:true,profile_id:'profile-A',profile_hash:hash,manual_policy:null,manual_policy_hash:null,replay_actions:{verify:true},authority:'test',transport:'mock_http',blocking_reasons:[]}},posts=[]
 const f=await setup({component:'OrderShopPayments',api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});return{...current,verification_status:'processing'}}return current}});assert.equal(f.panel.pinnedInvoiceId.value,'own');assert.equal(posts.length,0);f.panel.invoiceId.value='DO_NOT_SEND';await f.panel.send('verify');assert.deepEqual(posts[0].body,{...common(8),invoice_id:'own'});assert.equal(f.panel.state.value.intent.invoice_id,'foreign');assert.equal(f.panel.state.value.intent.correction_id,9);assert.equal(f.panel.state.value.payment,null);f.stop()
})
test('Backoffice exactR4 projections translate canonical refund/review/custody facts without raw enums',async()=>{
 const source=(await readFile(new URL('../components/orders/OrderProjections.vue',import.meta.url),'utf8')).split('<script setup lang="ts">')[1].split('</script>')[0].replace('@heroicons/vue/24/outline', import.meta.resolve('@heroicons/vue/24/outline'))
 for(const payment of ['refunded','simulated_refunded','financial_exception','simulated_financial_exception']){Object.assign(globalThis,vue,{defineProps:()=>({order:{payment_status:payment,fulfillment_status:'cancelled_before_handover',fiscal_status:'not_requested'}})});const actual=(await importSource(source+'\nexport {rows};')).rows.value;assert.notEqual(actual[0][1],payment);assert.notEqual(actual[1][1],'cancelled_before_handover');if(payment.startsWith('simulated_'))assert.match(actual[0][1],/Тест/);else assert.doesNotMatch(actual[0][1],/Тест/)}
})

test('positively confirmed empty known-invoice list is preserved as[] in manual closure evidence',async()=>{
 const item={...record('invoice_review','review_required',3),known_invoice_ids:[]};let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...item,revision:4,status:'closed_unpaid',closure:{id:9,...o.body.evidence},finalization:{id:10}});return current.cases[0]}return current}});fillClosure(f.panel);assert.deepEqual(f.panel.bankEvidence.value.known_invoice_ids,[]);await f.panel.runCase('close_unpaid');assert.deepEqual(posts[0].body.evidence.known_invoice_ids,[]);assert.equal(posts[0].body.expected_manual_policy_hash,hash);assert.equal(f.panel.record.value.status,'closed_unpaid');assert.equal(f.storage.size,0);f.stop()
})
test('missing or unknown server invoice list is not interpreted as confirmedempty and cannot close',async()=>{
 for(const ids of [undefined,null]){const item={...record('invoice_review'),known_invoice_ids:ids};let posts=0;const f=await setup({api:async(_p,o)=>{if(o?.method==='POST')posts++;return withCase(item)}});fillClosure(f.panel);await f.panel.runCase('close_unpaid');assert.equal(posts,0);assert.equal(f.panel.state.value,null);f.stop()}
})
test('same-revision bank policy identity/hash change resets all attestations before a new close command',async()=>{
 const item=record('invoice_review','review_required',3);let current=withCase(item);const posts=[];const f=await setup({api:async(path,o)=>{if(o?.method==='POST'){posts.push({path,...o});current=withCase({...current.cases[0],revision:4,status:'closed_unpaid',closure:{id:9,...o.body.evidence},finalization:{id:10}});return current.cases[0]}return current}});fillClosure(f.panel);assert.ok(f.panel.bankEvidence.value);current=withCase({...item,manual_policy:{...policy,id:'bank-B',issuer:'OtherBank',account:'OtherAccount'},manual_policy_hash:'b'.repeat(64)});await f.panel.reload();for(const field of ['bankVerified','noMoney','noHold','allInvoicesClosed'])assert.equal(f.panel[field].value,false);await f.panel.runCase('close_unpaid');assert.equal(posts.length,0);fillClosure(f.panel);await f.panel.runCase('close_unpaid');assert.equal(posts[0].body.expected_manual_policy_id,'bank-B');assert.equal(posts[0].body.expected_manual_policy_hash,'b'.repeat(64));assert.equal(posts[0].body.evidence.issuer,'OtherBank');assert.equal(posts[0].body.evidence.account,'OtherAccount');f.stop()
})
test('pending bank closure keeps original policy/document exact after current policy reload changes',async()=>{
 const item=record('invoice_review','review_required',3);let current=withCase(item),accepted;const posts=[];const f=await setup({api:async(_p,o)=>{if(o?.method!=='POST')return current;posts.push(o);if(!accepted){accepted={...item,revision:4,status:'closed_unpaid',closure:{id:9,...o.body.evidence},finalization:{id:10}};current=withCase({...accepted,manual_policy:{...policy,id:'bank-B',issuer:'OtherBank',account:'OtherAccount'},manual_policy_hash:'b'.repeat(64)});throw Error('Committed response lost')}return accepted}});fillClosure(f.panel);await f.panel.runCase('close_unpaid');await f.panel.reload();assert.equal(f.panel.bankVerified.value,false);await f.panel.runCase('close_unpaid');assert.deepEqual(posts[1],posts[0]);assert.equal(posts[1].body.expected_manual_policy_id,policy.id);assert.equal(f.storage.size,0);f.stop()
})
