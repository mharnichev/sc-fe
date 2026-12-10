import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript-test-api'

function declaration(path, name) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8').split('<script setup lang="ts">')[1].split('</script>')[0]
  const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue
    const node = statement.declarationList.declarations.find(node => ts.isIdentifier(node.name) && node.name.text === name)
    if (node) return ts.transpileModule(`const ${node.getText(ast)}`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText
  }
  throw new Error(`Missing declaration: ${name}`)
}
const page = declaration('../pages/products/[id].vue', 'initialValue')
const form = declaration('../components/ProductForm.vue', 'form')
const submit = declaration('../components/ProductForm.vue', 'submit')
const barbershopPriceEditable = declaration('../pages/products/[id].vue', 'barbershopPriceEditable')
const initialValue = product => new Function('product', 'computed', `${page}; return initialValue;`)({ value: product }, fn => fn())
const initialize = initial => new Function('props', 'reactive', `${form}; return form;`)({ initialValue: initial }, value => value)
function payload(state, { initialBarbershopPrice = null, value = initialBarbershopPrice, editBarbershopPrice = false } = {}) {
  let result
  new Function('form', 'catalogEditable', 'parseError', 'mergeStructuredAttributes', 'parseAttributeText', 'normalizeText', 'emit', 'toast', 'barbershopPriceOverride', 'initialBarbershopPrice', 'props', `${submit}; submit();`)(
    state, { value: true }, { value: '' }, value => value, () => state.attributes_json || {},
    value => value.trim() || null, (event, value) => { assert.equal(event, 'submit'); result = value },
    { warning: () => assert.fail('Unexpected validation warning') },
    { value }, initialBarbershopPrice, { editBarbershopPrice },
  )
  return result
}
const product = { name: 'Synthetic', slug: 'synthetic', price: '100.00', recommended_retail_price: '200.00',
  shop_price: '180.00', stock_quantity: 1, is_active: true, attributes_json: null }

test('editing another product field preserves independent shop price through page, form and payload', () => {
  const state = initialize(initialValue(product))
  state.name = 'Updated name'
  const result = payload(state)
  assert.equal(result.name, 'Updated name')
  assert.equal(result.shop_price, 180)
  assert.equal(result.price, 100)
  assert.equal(result.recommended_retail_price, 200)
  assert.equal(product.shop_price, '180.00')
})
for (const [value, expected] of [['829.00', 829], ['0.01', 0.01], ['0.00', 0], [null, null], [undefined, null]]) {
  test(`shop price mapping preserves ${String(value)}`, () => {
    const state = initialize(initialValue({ ...product, shop_price: value }))
    assert.equal(state.shop_price, expected)
    assert.equal(payload(state).shop_price, expected)
  })
}
test('explicit manual price edits and explicit clearing retain their intended payload', () => {
  const state = initialize(initialValue(product))
  state.shop_price = 145.25
  assert.equal(payload(state).shop_price, 145.25)
  state.shop_price = ''
  assert.equal(payload(state).shop_price, null)
})

test('admin can set and clear the manual barbershop price without changing Shop', () => {
  const initial = initialValue({ ...product, barbershop_price_override: '250.50' })
  assert.equal(initial.barbershop_price_override, 250.5)
  const state = initialize(initial)
  for (const [value, expected] of [[289.5, 289.5], [null, null], ['', null]]) {
    const result = payload(state, {
      initialBarbershopPrice: initial.barbershop_price_override, value, editBarbershopPrice: true,
    })
    assert.equal(result.barbershop_price_override, expected)
    assert.equal(result.shop_price, 180)
  }
})

test('untouched and non-admin barbershop price edits are omitted', () => {
  const state = initialize(initialValue(product))
  assert.ok(!Object.hasOwn(payload(state, { editBarbershopPrice: true }), 'barbershop_price_override'))
  assert.ok(!Object.hasOwn(payload(state, {
    initialBarbershopPrice: 250, editBarbershopPrice: true,
  }), 'barbershop_price_override'))
  assert.ok(!Object.hasOwn(payload(state, { value: 289.5 }), 'barbershop_price_override'))

  const source = readFileSync(new URL('../components/ProductForm.vue', import.meta.url), 'utf8')
  const pageSource = readFileSync(new URL('../pages/products/[id].vue', import.meta.url), 'utf8')
  assert.match(source, /<BaseInput v-if="editBarbershopPrice" label="Ціна барбершопу"/)
  assert.match(pageSource, /:edit-barbershop-price="barbershopPriceEditable"/)
  const canEditOverride = user => new Function('catalogAuth', 'computed', `${barbershopPriceEditable}; return barbershopPriceEditable;`)({ user }, getter => ({ value: getter() })).value
  assert.equal(canEditOverride({ is_active: true, is_superuser: true }), true)
  assert.equal(canEditOverride({ is_active: true, is_superuser: false }), false)
  assert.equal(canEditOverride({ is_active: false, is_superuser: true }), false)
})

test('compact overview uses server role prices and never substitutes or mutates catalog prices', () => {
  const metrics = declaration('../pages/products/[id].vue', 'productMetrics')
  for (const role of ['admin', 'master']) for (const value of [null, undefined, 0, '0.00', '720.00']) {
    const record = Object.freeze({ ...product, barbershop_price: '499.00', effective_shop_price: value })
    const result = new Function('product', 'computed', 'formatPrice', 'CurrencyDollarIcon', 'TagIcon', 'CubeIcon', 'isAdmin', 'isBarber', `${metrics}; return productMetrics;`)(
      { value: record }, fn => fn(), value => value, null, null, null, { value: role === 'admin' }, { value: role === 'master' },
    )
    assert.equal(result.find(metric => metric.label === 'Ціна барбершопу').value, '499.00')
    const site = result.find(metric => metric.label === 'Ціна сайту')
    if (role === 'admin') assert.equal(site.value, value ?? 'Ціна недоступна')
    else {
      assert.equal(site, undefined)
      assert.equal(result.find(metric => metric.label === 'Рекомендована'), undefined)
    }
    assert.equal(record.effective_shop_price, value)
    assert.equal(record.shop_price, '180.00')
    assert.equal(record.price, '100.00')
    assert.ok(result.some(metric => metric.label === 'На складі'))
    assert.ok(result.some(metric => metric.label === 'У резерві'))
    assert.ok(result.some(metric => metric.label === 'Доступно'))
  }
})
