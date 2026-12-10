import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'

const asDataModule = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}`
const sharedSource = await readFile(new URL('../../../packages/shared-utils/src/publicSiteRedirect.ts', import.meta.url), 'utf8')
const sharedModuleUrl = asDataModule(sharedSource)
const source = (await readFile(new URL('../utils/shopRedirect.ts', import.meta.url), 'utf8'))
  .replace("from '@shared-utils'", `from '${sharedModuleUrl}'`)
const module = await import(asDataModule(source))
const sharedRedirects = await import(sharedModuleUrl)

test('builds redirect lookup paths with or without the mounted app base', () => {
  assert.equal(module.shopRedirectSourcePath('/products/old-slug', '/shop/'), '/shop/products/old-slug')
  assert.equal(module.shopRedirectSourcePath('/shop/products/old-slug', '/shop/'), '/shop/products/old-slug')
  assert.equal(module.shopRedirectSourcePath('/catalog/old-slug/goods/', '/'), '/catalog/old-slug/goods/')
  assert.equal(module.shopRedirectSourcePath('/products/old-slug?token=secret', '/shop/'), null)
})

test('accepts only same-shop path destinations without query, fragments, or encoded separators', () => {
  assert.equal(module.shopRedirectRoutePath('/shop/products/new-slug', '/shop/'), '/products/new-slug')
  assert.equal(module.shopRedirectRoutePath('/shop/catalog/new-category/goods/', '/shop/'), '/catalog/new-category/goods/')
  assert.equal(module.shopRedirectRoutePath('/shop/catalog/%D1%88%D0%B0%D0%BC%D0%BF%D1%83%D0%BD%D1%8C/goods/', '/shop/'), '/catalog/%D1%88%D0%B0%D0%BC%D0%BF%D1%83%D0%BD%D1%8C/goods/')
  assert.equal(module.shopRedirectRoutePath('/shop/products/new-slug', '/'), '/shop/products/new-slug')

  for (const location of [
    'https://attacker.example/collect',
    '//attacker.example/collect',
    '/shopx/products/new-slug',
    '/shop/products/new-slug?token=secret',
    '/shop/products/new-slug#fragment',
    '/shop\\\\attacker.example',
    '/shop/%2f%2fattacker.example',
    '/shop/products/new%ZZslug',
    '/shop/products/../outside',
  ]) {
    assert.equal(module.shopRedirectRoutePath(location, '/shop/'), null, location)
  }
})

test('recognizes self redirects despite a trailing slash difference', () => {
  assert.equal(module.isSameShopRoute('/products/old-slug', '/products/old-slug/', '/shop/'), true)
  assert.equal(module.isSameShopRoute('/shop/products/old-slug', '/products/old-slug/', '/shop/'), true)
  assert.equal(module.isSameShopRoute('/products/old-slug', '/products/new-slug', '/shop/'), false)
})

test('validates same-section and cross-section redirects as root paths', () => {
  assert.equal(module.shopRedirectRoutePath('/shop/products/new-slug', '/shop/'), '/products/new-slug')
  assert.equal(module.shopRedirectRoutePath('/blog/posts/new-story', '/shop/'), null)
  assert.equal(sharedRedirects.getPublicSiteRedirectLocation({ location: '/blog/posts/new-story' }), '/blog/posts/new-story')
  assert.equal(sharedRedirects.getPublicSiteRedirectLocation({ location: 'https://attacker.example/collect' }), null)
  assert.equal(sharedRedirects.getPublicSiteRedirectLocation({ location: '/shop/%63abinet/settings' }), null)
  assert.equal(sharedRedirects.isPublicSiteRedirectPath('/%61pi/v1/public/seo/redirects/resolve'), false)
})
