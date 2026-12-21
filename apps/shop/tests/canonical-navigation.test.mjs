import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript-test-api'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const sourceModule = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}`)

const { shopBrandPagePath } = await sourceModule(await read('utils/shopEditorial.ts'))
test('brand page links are created only for active, valid brands', () => {
  assert.equal(shopBrandPagePath({ id: 42, status: 'active', slug: 'sample-brand' }), '/brands/sample-brand')
  assert.equal(shopBrandPagePath({ id: 42, status: 'inactive', slug: 'sample-brand' }), undefined)
  assert.equal(shopBrandPagePath({ id: 42, status: 'active', slug: 'not/a/slug' }), undefined)
})

const { productCategoryPaths } = await sourceModule(await read('utils/category-routing.ts'))
test('product breadcrumbs follow category routes for both parent and leaf assignments', async () => {
  assert.deepEqual(await productCategoryPaths([{ id: 0, slug: 'uncategorized' }], assert.fail), [])
  const parent = { id: 1, slug: 'care' }
  const leaf = { id: 2, slug: 'shampoo' }
  const getTree = async () => [{ ...parent, children: [{ ...leaf, children: [] }] }]
  assert.deepEqual(await productCategoryPaths([parent, leaf], getTree), ['/care', '/care/shampoo/goods/'])
  assert.deepEqual(await productCategoryPaths([parent], getTree), ['/care'])
  assert.deepEqual(await productCategoryPaths([{ ...parent, canonical_path: '/care' }], assert.fail), ['/care'])
})
