import type { CampaignStatus, CampaignType, MessagingChannel } from '~/types/messaging'

export const useMessagingUi = () => {
  const variables = [
    '#client',
    '#service',
    '#date',
    '{{client_name}}',
    '{{barber_name}}',
    '{{appointment_date}}',
    '{{appointment_time}}',
    '{{service_name}}',
    '{{barbershop_name}}',
    '{{review_link}}',
    '{{discount_code}}',
    '{master_name}',
    '{customer_name}',
    '{appointment_date}',
    '{appointment_time}',
    '{appointment_end_time}',
    '{barbershop_name}',
    '{manage_url}',
    '{cancel_url}',
    '{month_name}',
    '{month}',
    '{coverage_percent}',
    '{low_coverage_percent}',
    '{target_percent}',
  ]
  const bookingActivityVariableNames = ['manage_url', 'cancel_url'] as const

  const hasTemplateVariable = (body: string, name: string) =>
    new RegExp(
      `{{\\s*${name}\\s*}}|(?<!{){\\s*${name}\\s*}(?!})|(^|[^\\w/])#${name}\\b`,
    ).test(body)

  const missingTemplateVariables = (body: string, names: readonly string[]) =>
    names.filter(name => !hasTemplateVariable(body, name))

  const formatTemplateVariables = (names: readonly string[]) =>
    names.map(name => `{${name}}`).join(', ')

  const campaignTypes: Array<{ value: CampaignType, label: string, helper: string }> = [
    { value: 'manual', label: 'Ручна кампанія', helper: 'Разова розсилка вибраній аудиторії.' },
    { value: 'booking_confirmation', label: 'Підтвердження запису', helper: 'Транзакційне SMS одразу після створення запису.' },
    { value: 'post_visit_review_request', label: 'Запит відгуку після візиту', helper: 'Автоматично після завершення бронювання.' },
    { value: 'appointment_reminder', label: 'Нагадування про запис', helper: 'Перед майбутнім візитом клієнта.' },
    { value: 'birthday_greeting', label: 'Привітання з днем народження', helper: 'Для клієнтів з днем народження цього місяця.' },
    { value: 're_engagement', label: 'Повернення неактивних клієнтів', helper: 'Для клієнтів без візитів певний час.' },
    { value: 'first_visit_follow_up', label: 'Після першого візиту', helper: 'Підтримати контакт з новим клієнтом.' },
    { value: 'loyalty_vip', label: 'VIP повідомлення', helper: 'Персональні пропозиції для найцінніших клієнтів.' },
    { value: 'master_schedule_reminder', label: 'Нагадування майстрам про графік', helper: 'Наприкінці місяця нагадує майстрам відкрити час на наступний місяць.' },
    { value: 'master_booking_created', label: 'Новий запис для майстра', helper: 'Повідомляє майстра одразу після бронювання візиту.' },
    { value: 'master_booking_cancelled', label: 'Скасування запису для майстра', helper: 'Повідомляє майстра, коли клієнт скасовує візит.' },
  ]

  const channels: Array<{ value: MessagingChannel, label: string, enabled: boolean }> = [
    { value: 'telegram', label: 'Telegram', enabled: true },
    { value: 'sms', label: 'SMS', enabled: true },
    { value: 'whatsapp', label: 'WhatsApp', enabled: false },
    { value: 'email', label: 'Email', enabled: false },
  ]

  const campaignTypeLabel = (type?: string | null) =>
    campaignTypes.find(item => item.value === type)?.label || 'Кампанія'

  const channelLabel = (channel?: string | null) =>
    channels.find(item => item.value === channel)?.label || channel || 'Канал'

  const statusLabel = (status?: string | null) => ({
    draft: 'Чернетка',
    active: 'Активна',
    scheduled: 'Запланована',
    paused: 'На паузі',
    completed: 'Завершена',
    archived: 'Архів',
    failed: 'Помилка',
    sent: 'Надіслано',
    retrying: 'Повтор',
  }[status || ''] || 'Невідомо')

  const statusClass = (status?: CampaignStatus | string | null) => ({
    draft: 'bg-ui-subtle text-ui-secondary',
    active: 'bg-ui-success-surface text-ui-success',
    scheduled: 'bg-ui-accent-surface text-ui-accent',
    paused: 'bg-ui-warning-surface text-ui-warning',
    completed: 'bg-ui-info-surface text-ui-info',
    archived: 'bg-ui-subtle text-ui-secondary',
    failed: 'bg-ui-danger-surface text-ui-danger',
    sent: 'bg-ui-success-surface text-ui-success',
    retrying: 'bg-ui-warning-surface text-ui-warning',
  }[status || ''] || 'bg-ui-subtle text-ui-secondary')

  const interpolateMessage = (body: string, sample: Record<string, string>) => {
    const withKnownVariables = variables.reduce((value, variable) => {
      const key = variable.startsWith('#') ? variable.slice(1) : variable.replace(/[{}]/g, '')
      return value.replaceAll(variable, sample[key] || variable)
    }, body)
    return withKnownVariables
      .replace(/{{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*}}/g, (match, key) => sample[key] || match)
      .replace(/(?<![\w/])#([a-zA-Z_][a-zA-Z0-9_]*)\b/g, (match, key) => sample[key] || match)
      .replace(/{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*}/g, (match, key) => sample[key] || match)
  }

  const sampleClient = {
    client: 'Олена',
    service: 'Стрижка та борода',
    date: '31.05.2026 15:30',
    client_name: 'Олена',
    customer_name: 'Олена',
    barber_name: 'Андрій',
    master_name: 'Андрій',
    appointment_date: '31.05.2026',
    appointment_time: '15:30',
    appointment_end_time: '16:30',
    service_name: 'Стрижка та борода',
    barbershop_name: 'Soul Cuts',
    review_link: 'https://g.page/r/example',
    discount_code: 'SOUL10',
    manage_url: 'https://soulcuts.com.ua/booking/manage#secure-link',
    cancel_url: 'https://soulcuts.com.ua/booking/cancel#secure-link',
    month_name: 'вересень',
    month: '09.2026',
    coverage_percent: '22.5',
    low_coverage_percent: '30',
    target_percent: '50',
  }

  return {
    variables,
    bookingActivityVariableNames,
    missingTemplateVariables,
    formatTemplateVariables,
    campaignTypes,
    channels,
    campaignTypeLabel,
    channelLabel,
    statusLabel,
    statusClass,
    interpolateMessage,
    sampleClient,
  }
}
