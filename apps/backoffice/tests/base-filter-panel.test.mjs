import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import test from 'node:test'

const source = await readFile(new URL('../components/BaseFilterPanel.vue', import.meta.url), 'utf8')
const actions = await readFile(new URL('../components/BaseFilterActions.vue', import.meta.url), 'utf8')
const buttonTags = [...(source + actions).matchAll(/<BaseButton\b[\s\S]*?>/g)].map(match => match[0])
const appRoot = new URL('..', import.meta.url)
const migratedFilterFiles = [
  '../pages/products/index.vue',
  '../pages/brands.vue',
  '../pages/categories.vue',
  '../pages/customers/index.vue',
  '../pages/masters/index.vue',
  '../pages/services/index.vue',
  '../pages/promotions.vue',
  '../pages/messaging/templates.vue',
  '../pages/messaging/index.vue',
  '../components/messaging/SmsCampaignsPanel.vue',
  '../pages/reviews/index.vue',
  '../pages/my-bookings.vue',
  '../pages/bookings.vue',
  '../pages/time-blocks.vue',
  '../pages/admin/dashboards/barbershop.vue',
  '../pages/admin/statistics/index.vue',
  '../pages/blog/statistics.vue',
  '../components/statistics/MonthYearFilter.vue',
].map(path => new URL(path, import.meta.url))

test('BaseFilterPanel provides the semantic filter form contract', () => {
  assert.match(source, /<form\b/)
  assert.match(source, /@submit\.prevent="handleSubmit"/)
  assert.match(source, /data-testid="base-filter-panel"/)
  assert.match(source, /<BaseCard\b/)
  assert.match(source, /v-bind="attrs"/)
  assert.match(source, /class="base-filter-panel__card"/)
})

test('BaseFilterPanel provides correctly typed standard actions', () => {
  const submitButton = buttonTags.find(tag => /type="submit"/.test(tag))
  const clearButton = buttonTags.find(tag => /v-if="showClear"/.test(tag))
  assert.match(submitButton || '', /variant="primary"/)
  assert.match(clearButton || '', /type="button"/)
  assert.match(clearButton || '', /variant="neutral"/)
  assert.match(source, /applyLabel:\s*'Застосувати'/)
  assert.match(source, /clearLabel:\s*'Очистити'/)
  assert.match(source, /showClear:\s*true/)
})

test('filters render inline on desktop and open in BaseModal on mobile', () => {
  const trigger = buttonTags.find(tag => tag.includes('base-filter-trigger'))
  assert.match(trigger, /aria-haspopup="dialog"/)
  assert.match(trigger, /:aria-expanded="open"/)
  assert.match(trigger, /v-if="!desktop"/)
  assert.match(source, /:inline="desktop"/)
  assert.match(source, /<BaseModal v-model="open"/)
  assert.match(source, /emit\('open'\)/)
  assert.match(source, /:data-active="hasActiveFilters/)
})

test('loading guards Apply and Clear, and Clear keeps the editor open', () => {
  assert.match(source, /props\.loading \|\| props\.disabled/)
  assert.match(source, /if \(unavailable\.value \|\| props\.applyDisabled\) return\s*emit\('apply'\)/)
  assert.match(source, /if \(unavailable\.value\) return\s*emit\('clear'\)\s*}/)
  assert.match(source, /:aria-busy="loading \|\| undefined"/)
  assert.match(source, /<fieldset :disabled="unavailable"/)
  assert.match(source, /<template #loading>\s*<BaseLoader/)
})

test('BaseFilterPanel exposes its presentation slots and responsive layout hooks', () => {
  assert.match(source, /<slot :loading="loading" :disabled="unavailable" \/>/)
  assert.match(source, /name="actions"/)
  assert.match(source, /name="summary"/)
  assert.match(source, /name="after"/)
  assert.match(source, /rootClass\?: string/)
  assert.match(source, /cardClass\?: string/)
  assert.match(source, /layoutClass\?: string/)
  assert.match(source, /fieldsClass\?: string/)
  assert.match(source, /actionsClass\?: string/)
  assert.match(source, /:variant="variant"/)
  assert.match(source, /:padding="padding"/)
  assert.match(source, /md:grid-cols-2/)
  assert.match(actions, /sm:flex-row/)
  assert.match(actions, /xl:justify-end/)
})

test('BaseFilterPanel stays presentation-only', () => {
  assert.doesNotMatch(source, /useBackofficeApi|useAsyncData|useRoute|useRouter|\$fetch/)
})

test('every migrated filter uses the shared panel and approved controls', async () => {
  const violations = []

  for (const file of migratedFilterFiles) {
    const fileSource = await readFile(file, 'utf8')
    const panels = [...fileSource.matchAll(/<BaseFilterPanel\b[\s\S]*?<\/BaseFilterPanel>/g)].map(match => match[0])
    const fileName = relative(appRoot.pathname, file.pathname)

    if (!panels.length) {
      violations.push(`${fileName}: missing BaseFilterPanel`)
      continue
    }

    for (const panel of panels) {
      if (/<BaseSelect\b[^>]*\bnative\b/.test(panel) || /<select\b/.test(panel)) {
        violations.push(`${fileName}: native select in filter panel`)
      }
      if (/backoffice-modal-action-/.test(panel)) {
        violations.push(`${fileName}: legacy action class in filter panel`)
      }
      if (!/<(?:BaseInput|BaseSelect|BaseDateRange|BaseCalendar|BaseMultiSelect|MasterSelect|BaseSegmentedControl)\b/.test(panel)) {
        violations.push(`${fileName}: filter panel has no approved control`)
      }
    }
  }

  assert.deepEqual(violations, [])
})

test('the admin statistics master selector remains navigation, not an API filter', async () => {
  const adminStatisticsSource = await readFile(new URL('../pages/admin/statistics/index.vue', import.meta.url), 'utf8')

  assert.match(adminStatisticsSource, /<StatisticsMonthYearFilter/)
  assert.match(adminStatisticsSource, /<MasterSelect/)
  assert.match(adminStatisticsSource, /selectedBarberPath/)
  assert.doesNotMatch(adminStatisticsSource, /watch\(selectedBarberId/)
})
