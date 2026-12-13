// The locale always precedes the section. A cookie must never change public HTML.
export const publicI18n = {
  strategy: 'prefix_except_default' as const,
  defaultLocale: 'uk' as const,
  locales: [
    { code: 'uk' as const, language: 'uk-UA' },
    { code: 'en' as const, language: 'en-GB' },
  ],
  detectBrowserLanguage: false as const,
}
