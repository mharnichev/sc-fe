import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript-test-api'

const importSource = source => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`)
const localization = await importSource(await readFile(new URL('../utils/category-localization.ts', import.meta.url), 'utf8'))
const metadata = await importSource(await readFile(new URL('../utils/seoMetadata.ts', import.meta.url), 'utf8'))
const shopPaths = await readFile(new URL('../utils/shopPaths.ts', import.meta.url), 'utf8')
const itemListSource = (await readFile(new URL('../utils/catalogItemList.ts', import.meta.url), 'utf8'))
  .replace("import { shopPath } from './shopPaths'", '')
const itemList = await importSource(`${shopPaths}\n${itemListSource}`)
const productPage = await readFile(new URL('../pages/products/[slug].vue', import.meta.url), 'utf8')

test('English category metadata uses authored translations or a localized safe fallback', () => {
  assert.equal(localization.categorySeoDescription({ slug: 'unknown', name: 'Гігієна', name_en: 'Hygiene', description: 'Український опис' }, 'en'),
    'Browse Hygiene in the Soul Cuts grooming catalog and compare products before choosing.')
  assert.equal(localization.categorySeoDescription({ slug: 'kosmetika-dlia-volossia-shampun', name: 'Шампуні', name_en: 'Shampoo', description: '' }, 'en'),
    'Compare everyday shampoos with formulas for dry hair or deep cleansing after styling. Choose a bottle size that fits your routine.')
  assert.equal(localization.categorySeoDescription({ slug: 'unknown', name: 'Щітки', name_en: 'Brushes', description_en: 'Brushes for daily grooming.' }, 'en'),
    'Brushes for daily grooming.')
})

test('SEO titles remove duplicate store branding and descriptions end on whole words', () => {
  assert.equal(metadata.normalizeShopSeoTitle('  Beard Oil | Soul Cuts  '), 'Beard Oil')
  assert.equal(metadata.normalizeShopSeoTitle('Beard Oil'), 'Beard Oil')
  assert.equal(metadata.shopSeoDescriptionExcerpt('A short description'), 'A short description')
  assert.equal(metadata.shopSeoDescriptionExcerpt('Опис товару:  Шампунь'), 'Шампунь')
  assert.equal(metadata.shopSeoDescriptionExcerpt('Product description: Beard wash'), 'Beard wash')
  const excerpt = metadata.shopSeoDescriptionExcerpt('A useful short product description that should be used before a very long product description.', 52)
  assert.equal(excerpt, 'A useful short product description that should be…')
  assert.ok(excerpt.length <= 52)
})

test('catalog ItemList contains only indexable products with localized names and URLs', () => {
  const schema = itemList.catalogItemListSchema([
    { name: 'Олія для бороди', name_en: 'Beard Oil', slug: 'beard-oil' },
    { name: 'Помада', name_en: '', slug: 'pomade' },
    { name: 'Спрей', name_en: 'Spray', slug: 'spray', is_indexable: false },
  ], 'en', 'https://shop.example')
  assert.equal(schema.numberOfItems, 1)
  assert.equal(schema.itemListElement[0].name, 'Beard Oil')
  assert.equal(schema.itemListElement[0].url, 'https://shop.example/en/shop/products/beard-oil')
  assert.equal(schema.itemListElement[0].position, 1)
  assert.equal(itemList.catalogItemListSchema([{ name: 'Олія', slug: 'oliya' }], 'uk', 'https://shop.example').itemListElement[0].url,
    'https://shop.example/shop/products/oliya')
})

test('product variants use page-local ProductGroup definitions without fabricated prices', () => {
  assert.equal(metadata.productGroupName('American Crew 250мл'), 'American Crew')
  assert.equal(metadata.productGroupName('American Crew 450 ml'), 'American Crew')
  assert.equal(metadata.productGroupName('Depot No. 407'), 'Depot No. 407')
  const schema = productPage.slice(productPage.indexOf('const currentVariant ='), productPage.indexOf('</script>'))
  assert.match(schema, /'@type': 'ProductGroup'/)
  assert.match(schema, /productGroupID: item\.merchant_group_id/)
  assert.match(schema, /hasVariant: variants,/)
  assert.match(schema, /card.is_indexable === false/)
  assert.match(schema, /siblingProductSchema\(variant, card.sku, locale.value, absoluteUrl/)
  assert.doesNotMatch(schema, /isVariantOf|groupId|price: 0|price: '0'/)
  assert.match(schema, /price: actualPrice/)
  assert.match(schema, /actualPrice > 0/)
  assert.match(schema, /offers: offer/)
  assert.match(schema, /productEligible = Boolean\(offer \|\| aggregateRating\)/)
  assert.match(productPage, /shortProductDescription\.value\s*\|\|\s*plainProductDescription\.value/)
})

test('merchant IDs preserve short codes and distinguish long keys sharing a prefix', async () => {
  const key = 'a'.repeat(64)
  const id = await metadata.merchantGroupId(key)
  assert.match(id, /^g-[a-f0-9]{48}$/)
  assert.equal(id, await metadata.merchantGroupId(key))
  assert.notEqual(id, await metadata.merchantGroupId(key.slice(1) + 'b'))
  assert.equal(await metadata.merchantGroupId(key.slice(0, 50)), key.slice(0, 50))
  assert.equal(await metadata.merchantGroupId(null), null)
})

test('product metadata keeps the size, scent and edition distinct and leaves unknown names alone', () => {
  const title = metadata.productSeoTitle
  assert.equal(title('Strengthening Anti-Hairloss Shampoo — Depot No.105 Invigorating Shampoo 250 ml'),
    'Depot No. 105 Invigorating Shampoo 250 ml')
  assert.equal(title('Moisturizing Beard Shampoo "Elegant Sage" — Depot No. 501 Moisturizing & Clarifying Beard Shampoo 250 ml'),
    'Depot No. 501 Beard Shampoo Elegant Sage 250 ml')
  assert.equal(title('Matte Styling Pomade — Uppercut Matte Pomade Ltd Edition – Blacklight 100 g'),
    'Uppercut Matte Pomade Blacklight Limited Edition 100 g')
  assert.equal(title('New formula — Serum 500 ml'), 'New formula — Serum 500 ml')
})

test('volume offers use the displayed price and language without copying the main product stock or reviews', () => {
  const volume = { name: 'Шампунь', name_en: 'Shampoo', price: '361.50', is_available: true, image_url: '/media/a.webp', volume_ml: 350 }
  const offer = (changes = {}, lang = 'en') =>
    metadata.siblingProductSchema({ ...volume, ...changes }, 'A2', lang, 'https://shop.example/en/shop/products/a')
  const item = offer()
  assert.equal(item.name, 'Shampoo')
  assert.equal(offer({}, 'uk').name, 'Шампунь')
  assert.equal(item.sku, 'A2')
  assert.equal(item.size, '350 ml')
  assert.equal(item.image, 'https://shop.example/media/a.webp')
  assert.equal(item.aggregateRating, undefined)
  assert.deepEqual(item.offers, { '@type': 'Offer', priceCurrency: 'UAH', price: 361.5, url: item.url })
  for (const invalid of [{ price: '0' }, { price: 'NaN' }, { image_url: null }, { name_en: '' }, { is_available: false }]) {
    assert.equal(offer(invalid), null)
  }
})

test('category search labels distinguish identical names in different sections', () => {
  for (const parent of ['Для бороди', 'Після гоління']) {
    assert.equal(localization.categorySearchLabel([{ name: 'Косметика' }, { name: parent.toUpperCase() }, { name: 'БАЛЬЗАМ' }]), 'Бальзам ' + parent.toLowerCase())
  }
})

test('products and variant groups omit the fallback brand when the catalog has no brand', () => {
  assert.equal(productPage.match(/brand: item\.brand\.id && item\.brand\.name \?/g)?.length, 2)
})
