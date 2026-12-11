import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { stripTypeScriptTypes } from 'node:module'
import { parseAst } from 'vite'

test('website booking sends SMS consent for any selected master', async () => {
  const component = await readFile(new URL('../components/sections/BookingSection.vue', import.meta.url), 'utf8')
  const script = component.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)?.[1]
  assert.ok(script)
  const source = parseAst(stripTypeScriptTypes(script))
  const payloads = []
  const visit = node => {
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression'
      && !node.callee.computed && node.callee.object.type === 'Identifier'
      && node.callee.object.name === 'domain' && node.callee.property.name === 'createBooking') {
      payloads.push(node.arguments[0])
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => { if (child?.type) visit(child) })
      else if (value?.type) visit(value)
    }
  }
  visit(source)
  assert.equal(payloads.length, 1)
  const payload = payloads[0]
  assert.equal(payload?.type, 'ObjectExpression')
  const property = name => payload.properties.find(item => item.type === 'Property'
    && !item.computed && !item.shorthand && item.kind === 'init' && item.key.name === name)
  assert.equal(property('sms_consent')?.value.type, 'Literal')
  assert.equal(property('sms_consent')?.value.value, true)
  const master = property('master_id')?.value
  assert.equal(master?.type, 'MemberExpression')
  assert.equal(script.slice(master.start, master.end), 'selectedMasterId.value')
})

test('booking disclosure names review and promotional SMS in both languages', async () => {
  const terms = await readFile(new URL('../data/terms.ts', import.meta.url), 'utf8')
  assert.match(terms, /bookingConsentSuffix: '[^']*SMS[^']*відгук[^']*акції[^']*відмовитися/)
  assert.match(terms, /bookingConsentSuffix: '[^']*SMS[^']*review requests[^']*promotions[^']*unsubscribe/)
})
