import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: 'product-volumes.mock.spec.ts',
  workers: 1,
  timeout: 45000,
  reporter: 'list',
  use: {
    serviceWorkers: 'block',
    baseURL: 'http://127.0.0.1:6097/shop/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'NUXT_PUBLIC_DOBRODESK_ENABLED=false NUXT_API_BASE=http://127.0.0.1:16097/api/v1 NUXT_PUBLIC_API_BASE=http://127.0.0.1:16097/api/v1 NITRO_PORT=6097 NITRO_HOST=127.0.0.1 node .output/server/index.mjs',
    url: 'http://127.0.0.1:6097/shop/discount-sticker-uk.svg',
    reuseExistingServer: false,
    timeout: 120000,
  },
})
