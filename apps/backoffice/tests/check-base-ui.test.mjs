import test from 'node:test'
import assert from 'node:assert/strict'
import { addedViolations, violations } from '../scripts/check-base-ui.mjs'

const file = 'apps/backoffice/pages/orders/index.vue'
const template = body => '<template>\n' + body + '\n</template>'
const issues = body => violations(file, template(body))

test('Base controls, text links and non-template examples are allowed', () => {
  assert.deepEqual(violations(file, `<script setup>const example = '<input>'</script>
    <template>
      <!-- <button /> -->
      <BaseButton variant="primary" to="/orders" />
      <base-select inline-menu :options="options" />
      <BaseTable /><BaseBadge /><NuxtLink to="/orders">Orders</NuxtLink>
    </template>`), [])
})

test('native controls and simulated controls fail with source locations', () => {
  for (const tag of ['input', 'button', 'select', 'textarea', 'dialog', 'table']) {
    assert.equal(issues('<' + tag + ' />')[0].line, 2)
  }
  for (const body of ['<div role="button"/>', '<span class="base-badge"/>', '<span :class="{ \'bg-red-500\': bad }"/>', '<BaseModal/>']) {
    assert.equal(issues(body).length, 1, body)
  }
})

test('native select and unstyled buttons cannot bypass the design system', () => {
  for (const body of ['<base-select\n native />', '<BaseSelect :native="flag"/>', '<BaseButton/>', '<BaseButton variant="unstyled"/>']) {
    assert.equal(issues(body).length, 1, body)
  }
})

test('deep selectors are reported in scoped styles', () => {
  const source = template('<BaseCard />') + '\n<style scoped>\n:deep(.foo) { color: red }\n</style>'
  assert.equal(violations(file, source)[0].line, 5)
})

test('unchanged legacy violations only offset the original number of occurrences', () => {
  const before = template('<select />')
  assert.deepEqual(addedViolations(file, before, template('<BaseCard/><select />')), [])
  assert.equal(addedViolations(file, before, template('<select /><select />')).length, 1)
  assert.equal(addedViolations(file, before, template('<select disabled />')).length, 1)
  assert.equal(addedViolations(file, '', before).length, 1)
})

test('dialog selects use inline-menu, including in nested slots', () => {
  const dialog = body => issues('<ProductContent dialog-label="Details"><template #body>' + body + '</template></ProductContent>')
  assert.equal(dialog('<BaseSelect :options="options"/>').length, 1)
  assert.deepEqual(dialog('<BaseSelect inline-menu :options="options"/>'), [])
  assert.equal(issues('<component is="select"/>').length, 1)
  assert.equal(issues('<BaseSelect v-bind="{ native: true }"/>').length, 1)
})
