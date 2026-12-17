import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const source = (await readFile(new URL('../composables/useStructuredData.ts', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '')
const compiled = stripTypeScriptTypes(source.replace(/^export /gm, ''))
const createHarness = async () => {
  const scripts = []
  const siteUrl = 'https://soulcuts.com.ua'
  const mocks = {
    localizedPublicPath: path => path,
    toValue: value => typeof value === 'function' ? value() : value,
    businessLogo: '/logo.webp',
    defaultBusinessImage: '/business.webp',
    useHead: head => scripts.push(...(head.script || [])),
    useSiteUrl: () => ({ siteUrl, absoluteUrl: path => new URL(path, `${siteUrl}/`).toString() }),
    useTerms: () => ({
      terms: { value: { common: { brand: 'Soul Cuts', bookAppointment: 'Book' }, seo: { homeDescription: 'Salon', servicesTitle: 'Services' }, home: { contact: { phone: '+380000000000', address: 'Street', mapUrl: 'https://maps.example/' } } } },
      locale: { value: 'uk' },
    }),
    useRoute: () => ({ path: '/' }),
  }
  const api = await new Function('mocks', `const { ${Object.keys(mocks).join(', ')} } = mocks; ${compiled}; return { useServiceCatalogStructuredData, useServiceStructuredData, useBarberStructuredData, useLocalBusinessStructuredData }`)(mocks)
  const capture = () => scripts.splice(0).map(script => JSON.parse(typeof script.innerHTML === 'function' ? script.innerHTML() : script.innerHTML))
  return { api, capture, siteUrl }
}

test('service catalog uses ordered ListItems, valid Offer and Service properties', async () => {
  const { api, capture, siteUrl } = await createHarness()
  api.useServiceCatalogStructuredData([{ name: 'Haircut', price: 600, durationMinutes: 45 }])
  const catalog = capture()[0]
  assert.equal(catalog['@type'], 'OfferCatalog')
  assert.equal('provider' in catalog, false)
  assert.equal(catalog.itemListElement[0]['@type'], 'ListItem')
  assert.equal(catalog.itemListElement[0].position, 1)
  const offer = catalog.itemListElement[0].item
  assert.equal(offer['@type'], 'Offer')
  assert.equal('position' in offer, false)
  assert.equal(offer.seller['@id'], `${siteUrl}/#local-business`)
  assert.equal(offer.itemOffered['@type'], 'Service')
  assert.equal('duration' in offer.itemOffered, false)
})

test('service detail and Person schema omit unsupported duration and person ratings', async () => {
  const { api, capture } = await createHarness()
  api.useServiceStructuredData({ name: 'Haircut', description: 'Cut', durationMinutes: 45, path: '/services/cut', offers: [{ name: 'Haircut', price: 600, durationMinutes: 45 }] })
  const service = capture()[0]
  assert.equal(service['@type'], 'Service')
  assert.equal('duration' in service, false)
  assert.equal('duration' in service.offers[0].itemOffered, false)

  api.useBarberStructuredData({ name: 'Master', path: '/masters/master', rating: { ratingValue: 4.9, reviewCount: 20 }, reviews: [{ authorName: 'Guest', rating: 5, body: 'Great' }], services: [] })
  const person = capture()[0]
  assert.equal(person['@type'], 'Person')
  assert.equal('aggregateRating' in person, false)
  assert.equal('review' in person, false)
})

test('location page schema includes a local organization and the matching website', async () => {
  const { api, capture, siteUrl } = await createHarness()
  api.useLocalBusinessStructuredData({ publicPath: '/locations/center', name: 'Soul Cuts Center', description: 'Salon in Odesa', phone: '+380000000000', streetAddress: 'Street 1', city: 'Одеса', mapUrl: 'https://maps.example/', openingHours: [] })
  const schemas = capture()
  assert.equal(schemas[0]['@type'], 'HairSalon')
  assert.equal(schemas[0].logo, `${siteUrl}/logo.webp`)
  assert.equal(schemas[0].name, 'Soul Cuts Center')
  assert.equal(schemas[1]['@type'], 'WebSite')
  assert.equal(schemas[1].publisher['@id'], `${siteUrl}/#local-business`)
})

test('default salon schema publishes daily Kyiv opening hours', async () => {
  const { api, capture } = await createHarness()
  api.useLocalBusinessStructuredData()
  assert.deepEqual(capture()[0].openingHoursSpecification, [{
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    opens: '09:30',
    closes: '21:00',
  }])
})
