import { publicI18n } from '../../i18n.config'
declare const process: {
  env: Record<string, string | undefined>
}

const sharedTypesPath = new URL('../../packages/shared-types/src/index.ts', import.meta.url).pathname
const sharedUtilsPath = new URL('../../packages/shared-utils/src/index.ts', import.meta.url).pathname
const sharedBrandLogosPath = new URL('../../packages/shared-assets/brand-logos', import.meta.url).pathname

export default defineNuxtConfig({
  devtools: { enabled: false },
  spaLoadingTemplate: './spa-loading-template.html',
  ssr: true,
  i18n: {
    ...publicI18n,
    customRoutes: 'config',
    pages: {
      status: false,
      cabinet: false,
      checkout: false,
      favorites: false,
      'general-balance': false,
      'mock-fiscal-documents/[token]': false,
      'payment/[id]': false,
      'tracking/[token]': false,
      'products/id/[id]': false,
    },
  },
  hooks: {
    'pages:extend'(pages) {
      for (const page of pages) page.path = '/shop' + page.path
    },
    'build:manifest'(manifest) {
      for (const asset of Object.values(manifest)) {
        if (asset.resourceType === 'image') asset.prefetch = false
      }
    },
  },
  modules: ['@nuxtjs/tailwindcss', '@pinia/nuxt', '@nuxtjs/i18n'],
  css: [
    '~/assets/css/animations/reveal.css',
    '~/assets/css/main.css',
    '~/assets/css/typography.css',
  ],
  components: [
    {
      path: '~/components',
      pathPrefix: false,
    },
    {
      path: new URL('../../packages/shared-ui/components', import.meta.url).pathname,
      pathPrefix: false,
    },
  ],
  runtimeConfig: {
    apiBase: process.env.NUXT_API_BASE || 'http://127.0.0.1:8000/api/v1',
    productCacheWarmupEnabled: false,
    public: {
      siteUrl: 'https://soulcuts.com.ua',
      searchIndexingEnabled: false,
      sentryDsn: '',
      sentryEnvironment: 'production',
      sentryRelease: '',
      dobrodeskEnabled: process.env.NUXT_PUBLIC_DOBRODESK_ENABLED === 'true',
      dobrodeskIntegrationId: process.env.NUXT_PUBLIC_DOBRODESK_INTEGRATION_ID || 'wgt_3ba0ea807f451e69170cb4bbfeb74ba0',
      apiBase: process.env.NUXT_PUBLIC_API_BASE || '/api/v1',
    },
  },
  nitro: {
    // Resolve SSR route modules at process startup instead of on the first page request.
    inlineDynamicImports: process.env.NODE_ENV === 'production',
    devProxy: {
      '/api/v1': {
        target: process.env.NUXT_DEV_API_TARGET || 'http://127.0.0.1:8000/api/v1',
        changeOrigin: false,
      },
    },
    publicAssets: [
      { dir: new URL('./public', import.meta.url).pathname, baseURL: '/shop', fallthrough: true },
      {
        dir: sharedBrandLogosPath,
        baseURL: '/shop/brand-logos',
        maxAge: 60 * 60 * 24 * 365,
      },
    ],
  },
  routeRules: {
    '/shop/status': { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } },
    '/shop/cabinet': {
      ssr: false,
      prerender: false,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    },
    '/shop/cabinet/**': {
      ssr: false,
      prerender: false,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    },
    '/shop/payment/**': { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } },
    '/shop/checkout/recover': { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } },
    '/shop/mock-fiscal-documents/**': { headers: { 'Referrer-Policy': 'no-referrer' } },
    '/**': {
      headers: {
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    },
  },
  typescript: {
    strict: true,
    // Run Vue SFC checks separately with Golar instead of Nuxt's vue-tsc hook.
    typeCheck: false,
    // Keep the storefront's existing index-access checks across the Nuxt upgrade.
    tsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
  },
  imports: {
    dirs: ['composables', 'domain', 'stores'],
  },
  alias: {
    '@shared-types': sharedTypesPath,
    '@shared-utils': sharedUtilsPath,
  },
  app: {
    baseURL: '/',
    buildAssetsDir: '/shop/_nuxt/',
    head: {
      titleTemplate: '%s | Soul Cuts',
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [{ name: 'theme-color', content: '#ffffff' }],
    },
  },
})
