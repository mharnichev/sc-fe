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
