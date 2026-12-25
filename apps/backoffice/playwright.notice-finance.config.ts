import { defineConfig } from '@playwright/test'
import sales from './playwright.sales-mock.config'

export default defineConfig({
  ...sales,
  projects: [
    {
      name: 'chromium',
      testMatch: ['admin-telegram.mock.spec.ts', 'attention.smoke.mock.spec.ts',
        'registration-link.smoke.mock.spec.ts', 'shop-notices.smoke.mock.spec.ts',
        'mobile-inventory.spec.ts', 'product-sales.mock.spec.ts'],
    },
    {
      name: 'webkit',
      use: { browserName: 'webkit' },
      testMatch: ['product-sales.mock.spec.ts'],
    },
  ],
})
