import { defineConfig, devices } from '@playwright/test'
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env || {}
const posMobile = env.POS_MOBILE_WEBKIT === '1'
const port = posMobile ? 6117 : 6073
const apiBase = posMobile ? '/api/v1' : 'http://127.0.0.1:9/api/v1'
const baseURL = `http://127.0.0.1:${port}`
const salesSpecs = ['order-sales.mock.spec.ts', 'order-online-cancellation.mock.spec.ts', 'order-documents.mock.spec.ts', 'pos-sale.spec.ts', 'pos-history-simple.spec.ts', 'master-mono.mock.spec.ts']

export default defineConfig({
  testDir: './e2e',
  testMatch: posMobile ? ['pos-sale.spec.ts', 'pos-history-simple.spec.ts'] : salesSpecs,
  grep: posMobile ? /simple POS entry and saved checkout.* (320|375|390)$|simple admin POS history tab|history filters survive pagination|personal history intersects/ : undefined,
  workers: 1,
  timeout: posMobile ? 60000 : 30000,
  expect: { timeout: posMobile ? 10000 : 5000 },
  reporter: 'list',
  outputDir: posMobile ? 'test-results/pos-mobile-webkit' : 'test-results',
  use: {
    ...(posMobile ? devices['iPhone 13'] : devices['Desktop Chrome']),
    baseURL,
  },
  webServer: {
    command: `NUXT_PUBLIC_API_BASE=${apiBase} NITRO_PORT=${port} NITRO_HOST=127.0.0.1 node .output/server/index.mjs`,
    url: baseURL, reuseExistingServer: false, timeout: 120000,
  },
})
