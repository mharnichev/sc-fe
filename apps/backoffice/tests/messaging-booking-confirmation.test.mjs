import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript-test-api'


const uiSource = await readFile(
  new URL('../composables/useMessagingUi.ts', import.meta.url),
  'utf8',
)
const compiledUi = ts.transpileModule(uiSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { useMessagingUi } = await import(
  `data:text/javascript;base64,${Buffer.from(compiledUi).toString('base64')}`
)
const smsPanelSource = await readFile(
  new URL('../components/messaging/SmsCampaignsPanel.vue', import.meta.url),
  'utf8',
)
const smsEditorSource = await readFile(
  new URL('../components/modals/messaging/SmsScenarioModal.vue', import.meta.url),
  'utf8',
)
const campaignEditorSource = await readFile(
  new URL('../components/modals/messaging/CampaignEditorModal.vue', import.meta.url),
  'utf8',
)
const campaignWizardSource = await readFile(
  new URL('../pages/messaging/campaigns/new.vue', import.meta.url),
  'utf8',
)


test('booking confirmation preview renders both configurable activity links', () => {
  const {
    variables,
    sampleClient,
    interpolateMessage,
    bookingActivityVariableNames,
    missingTemplateVariables,
  } = useMessagingUi()
  const body = [
    'Ви записані до {master_name} о {appointment_time}.',
    'Переглянути: {manage_url}',
    'Скасувати: {cancel_url}',
  ].join('\n')

  assert.ok(variables.includes('{manage_url}'))
  assert.ok(variables.includes('{cancel_url}'))
  assert.deepEqual(missingTemplateVariables(body, bookingActivityVariableNames), [])
  assert.deepEqual(
    missingTemplateVariables('Переглянути: {manage_url}', bookingActivityVariableNames),
    ['cancel_url'],
  )
  assert.deepEqual(
    missingTemplateVariables(
      'Переглянути: {{ manage_url }} Скасувати: #cancel_url',
      bookingActivityVariableNames,
    ),
    [],
  )
  assert.equal(interpolateMessage(body, sampleClient), [
    'Ви записані до Андрій о 15:30.',
    'Переглянути: https://soulcuts.com.ua/booking/manage#secure-link',
    'Скасувати: https://soulcuts.com.ua/booking/cancel#secure-link',
  ].join('\n'))
})


test('master schedule reminder is available in messaging with preview variables', () => {
  const { campaignTypes, campaignTypeLabel, variables, sampleClient, interpolateMessage } = useMessagingUi()

  assert.ok(campaignTypes.some(item => item.value === 'master_schedule_reminder'))
  assert.equal(campaignTypeLabel('master_schedule_reminder'), 'Нагадування майстрам про графік')
  assert.ok(variables.includes('{coverage_percent}'))
  assert.equal(
    interpolateMessage('{master_name}: {month_name}, {coverage_percent}% → {target_percent}%', sampleClient),
    'Андрій: вересень, 22.5% → 50%',
  )
})


test('all backoffice booking confirmation editors require managed links', () => {
  assert.ok(smsPanelSource.includes('✅ Ви записані до майстра {master_name} на {appointment_date} о {appointment_time}. Чекаємо у {barbershop_name}.\\n\\n◉ Переглянути: {manage_url}\\n\\n❌ Скасувати: {cancel_url}'))
  assert.match(smsEditorSource, /requiredMissingVariables\.length > 0/)
  assert.match(campaignEditorSource, /campaignEditorRequiredMissingVariables\.length > 0/)
  assert.match(campaignWizardSource, /form\.type === 'booking_confirmation' && form\.channel === 'sms'/)
})


test('customer SMS and all master campaigns are split into recipient tables', () => {
  assert.match(smsPanelSource, /title: 'Повідомлення клієнтам'/)
  assert.match(smsPanelSource, /title: 'Повідомлення майстрам'/)
  assert.match(smsPanelSource, /v-for="group in campaignGroups"/)
  assert.match(smsPanelSource, /getMessagingCampaigns\(page\.value, pageSize, \{ status: statusFilter\.value, recipient: 'customer', channel: 'sms', view: 'notifications' \}\)/)
  assert.match(smsPanelSource, /getMessagingCampaigns\(page\.value, pageSize, \{ status: statusFilter\.value, recipient: 'master', view: 'notifications' \}\)/)
  assert.match(smsPanelSource, /caption: 'Telegram та email кампанії для майстрів'/)
  assert.match(smsPanelSource, /Telegram- й email-повідомлення для майстрів/)
  assert.doesNotMatch(smsPanelSource, /group\.key === 'master'[^\n]+channel="telegram"/)
  assert.doesNotMatch(smsPanelSource, /campaigns\.value\.filter\(campaign => campaignRecipient/)
})


test('SMS scenario defaults use provider-safe BMP symbols and copy', () => {
  assert.ok(smsPanelSource.includes('Як вам візит до {master_name}?\\n\\nОдна хвилина, і ми ще краще: {{review_link}} ★'))
  assert.doesNotMatch(smsPanelSource, /[👀🤔💪]/u)
})
