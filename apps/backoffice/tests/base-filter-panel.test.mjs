import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import test from 'node:test'

const source = await readFile(new URL('../components/BaseFilterPanel.vue', import.meta.url), 'utf8')
const actions = await readFile(new URL('../components/BaseFilterActions.vue', import.meta.url), 'utf8')
const modal = await readFile(new URL('../components/BaseModal.vue', import.meta.url), 'utf8')
const buttonTags = [...(source + actions).matchAll(/<BaseButton\b[\s\S]*?>/g)].map(match => match[0])
const appRoot = new URL('..', import.meta.url)
const migratedFilterFiles = [
  '../components/master-rewards/RewardPeriodFilter.vue',
  '../components/master-rewards/Workspace.vue',
  '../components/messaging/SendLogsTable.vue',
  '../components/messaging/NewMasterCampaignReview.vue',
  '../components/pos/PosSaleHistory.vue',
  '../pages/admin/product-sales.vue',
  '../pages/blog/posts/index.vue',
  '../pages/catalog-attributes.vue',
  '../pages/customers/segments/index.vue',
  '../pages/general-balance.vue',
  '../pages/inventory/index.vue',
  '../pages/inventory/movements.vue',
  '../pages/local-locations/index.vue',
  '../pages/messaging/offer-analytics.vue',
  '../pages/my-time-blocks.vue',
  '../pages/orders/index.vue',
  '../pages/redirects.vue',
  '../pages/shop-editorial/index.vue',
  '../pages/shop-promotions.vue',
  '../pages/products/index.vue',
  '../pages/brands/index.vue',
  '../pages/categories/index.vue',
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

test('filters render inline on desktop and use the accessible BaseModal on mobile', async () => {
  const trigger = buttonTags.find(tag => tag.includes('base-filter-trigger'))
  assert.match(trigger, /aria-haspopup="dialog"/)
  assert.match(trigger, /:aria-expanded="open"/)
  assert.match(trigger, /v-if="!desktop"/)
  const dialog = await readFile(new URL('../components/modals/common/FilterPanelModal.vue', import.meta.url), 'utf8')
  assert.match(source, /modal\.open\('common\.filters', \{ formId, dialogId/)
  assert.match(source, /<Teleport v-if="desktop \|\| target" :disabled="desktop"/)
  assert.match(dialog, /<BaseModal .*:dialog-id="dialogId"/)
  assert.match(source, /:aria-controls="open \? dialogId : undefined"/)
  assert.match(source, /emit\('open'\)/)
  assert.match(source, /:data-active="hasActiveFilters/)
  assert.match(modal, /role="dialog"\s+aria-modal="true"/)
  assert.match(modal, /:class="\[layerClass, rootClass,/)
  assert.match(modal, /<slot v-if="inline" name="body"/)
})

test('BaseFilterPanel guards actions and preserves clear and mobile layout options', () => {
  assert.match(source, /loading\?: boolean/)
  assert.match(source, /disabled\?: boolean/)
  assert.match(source, /const unavailable = computed\(\(\) => props\.loading \|\| props\.disabled\)/)
  assert.match(source, /if \(unavailable\.value \|\| props\.applyDisabled\) return\s*emit\('apply'\)\s*closePanel\(\)/)
  assert.match(source, /if \(unavailable\.value\) return\s*emit\('clear'\)\s*if \(!props\.clearKeepsOpen\) closePanel\(\)/)
  assert.match(source, /compactMobileActions: true/)
  assert.match(source, /clearKeepsOpen: true/)
  assert.match(source, /:compact="compactMobileActions"/)
  assert.match(source, /:aria-disabled="disabled \|\| undefined"/)
  assert.match(source, /:aria-busy="loading \|\| undefined"/)
  assert.match(source, /<fieldset[^>]*:disabled="unavailable"/)
  assert.match(source, /<template #loading>\s*<BaseLoader/)
})

test('BaseFilterPanel exposes its presentation slots and responsive layout hooks', () => {
  assert.match(source, /<slot :loading="loading" :disabled="unavailable" :apply="handleSubmit" \/>/)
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
  assert.match(source, /base-filter-panel__layout flex flex-wrap items-end/)
  assert.match(source, /flex: 1 1 max-content/)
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
