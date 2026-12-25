import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: './e2e', testMatch: ['checkout-status-link.mock.spec.ts', 'online-payment.mock.spec.ts', 'sale-catalog.mock.spec.ts', 'recently-viewed-layout.mock.spec.ts', 'cabinet-shell.mock.spec.ts', 'page-transition.mock.spec.ts', 'favicon.mock.spec.ts', 'header-search-heading.mock.spec.ts', 'mobile/header-inline-search.mock.spec.ts'], workers: 1, timeout: 45000, reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:6098/shop/', serviceWorkers: 'block', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: 'NUXT_PUBLIC_DOBRODESK_ENABLED=false NUXT_API_BASE=http://127.0.0.1:6099/api/v1 NUXT_PUBLIC_API_BASE=/api/v1 NITRO_PORT=6098 NITRO_HOST=127.0.0.1 node .output/server/index.mjs', url: 'http://127.0.0.1:6098/shop/discount-sticker-uk.svg', reuseExistingServer: false, timeout: 120000 },
})
