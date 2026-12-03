import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../pages/znyzhka-dlia-zsu.vue', import.meta.url), 'utf8')
const footer = await readFile(new URL('../components/sections/Footer.vue', import.meta.url), 'utf8')
const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]

test('military page provides both locales, matching FAQ data and in-page booking', () => {
  for (const locale of ['uk', 'en']) {
    let seo
    let faq
    const compiled = ts.transpileModule(script, {
      compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const run = new Function('useTerms', 'ref', 'computed', 'useSeo', 'useFaqStructuredData', `${compiled}\nreturn page.value`)
    const page = run(
      () => ({ locale: { value: locale }, terms: { value: { home: { contact: { address: 'Test address', phone: '+380 00' } } } } }),
      value => ({ value }),
      getter => ({ get value() { return getter() } }),
      (title, description, options) => { seo = { title: title(), description: description(), options } },
      getter => { faq = getter() },
    )
    assert.equal(seo.options.path, '/znyzhka-dlia-zsu')
    assert.equal(seo.title, page.title)
    assert.equal(seo.description, page.description)
    assert.deepEqual(faq, page.faq)
    assert.equal(faq.length, 4)
    assert.ok(faq.every(item => item.question.length > 10 && item.answer.length > 20))
    assert.match(faq.at(-1).answer, /Test address/)
    assert.match(faq[0].answer, locale === 'en' ? /every barber/i : /усі наші барбери/)
    assert.ok(page.bookingTitle.length > 0)
    assert.equal(page.steps.length, 3)
    assert.ok(page.conditions.length > 80)
    assert.ok(page.heading.includes(locale === 'en' ? 'Military discount' : 'ЗСУ'))
  }
  const triggers = [...source.matchAll(/<BaseButton\b([^>]*)>\s*\{\{ page\.book \}\}\s*<\/BaseButton>/g)]
  assert.equal(triggers.length, 2)
  for (const [, attrs] of triggers) {
    assert.match(attrs, /aria-haspopup="dialog"/)
    assert.match(attrs, /@click="bookingOpen = true"/)
    assert.doesNotMatch(attrs, /(?:to|href)=/)
  }
  assert.match(script, /bookingOpen = ref\(false\)/)
  const modal = source.match(/<BaseModal\b([^>]*)>([\s\S]*?)<\/BaseModal>/)
  assert.ok(modal)
  assert.match(modal[1], /v-model="bookingOpen"/)
  assert.match(modal[1], /:dialog-label="page.bookingTitle"/)
  const booking = modal[2].match(/<LazyBookingSection\b([^>]*)\/>/)
  assert.ok(booking)
  for (const prop of ['mode="drawer"', 'id-prefix="discount-booking"', ':listen-for-external-select="false"', 'analytics-source="regular_booking"']) {
    assert.ok(booking[1].includes(prop), prop)
  }
  assert.doesNotMatch(source, /to="\/#booking"/)
  assert.doesNotMatch(source, /\$fetch|useFetch|defender=true|military=true/)
  assert.match(footer, /to="\/znyzhka-dlia-zsu"/)
  assert.match(footer, /Military discount/)
})
