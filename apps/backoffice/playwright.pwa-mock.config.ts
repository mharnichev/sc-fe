import { defineConfig, devices } from '@playwright/test'
const port = 6084
const baseURL = `https://127.0.0.1:${port}`

export default defineConfig({
  testDir: './e2e', testMatch: 'pwa.mock.spec.ts', workers: 1,
  reporter: 'list', outputDir: '/tmp/backoffice-pwa-results',
  use: { baseURL, trace: 'retain-on-failure', ignoreHTTPSErrors: true },
  projects: [
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: [
      'set -eu',
      'tls_dir=$(mktemp -d)',
      `trap 'rm -f "$tls_dir/key.pem" "$tls_dir/cert.pem"; rmdir "$tls_dir"' EXIT`,
      'openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$tls_dir/key.pem" -out "$tls_dir/cert.pem" 2>/dev/null',
      'export NITRO_SSL_CERT="$(cat "$tls_dir/cert.pem")" NITRO_SSL_KEY="$(cat "$tls_dir/key.pem")"',
      'rm -f "$tls_dir/key.pem" "$tls_dir/cert.pem"; rmdir "$tls_dir"; trap - EXIT',
      `NUXT_PUBLIC_API_BASE=/api/v1 NITRO_PORT=${port} NITRO_HOST=127.0.0.1 exec node .output/server/index.mjs`,
    ].join('\n'),
    url: baseURL, ignoreHTTPSErrors: true, reuseExistingServer: false, timeout: 120000,
  },
})
