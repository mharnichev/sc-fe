import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

test('backoffice surfaces use dark tokens even when the OS prefers light', async () => {
  const files = ['app.vue', 'error.vue', 'nuxt.config.ts']
  for (const dir of ['assets/css', 'components', 'layouts', 'pages', 'composables', 'plugins', 'stores', 'utils']) {
    for (const name of await readdir(join(root, dir), { recursive: true })) {
      if (/\.(vue|css|ts)$/.test(name)) files.push(join(dir, name))
    }
  }

  const found = []
  const light = /data-backoffice-theme|soulcuts-backoffice-theme|prefers-color-scheme|color-scheme:\s*light|\bdark:|\bbg-(?:white\b|[a-z]+-(?:50|100|200)\b|\[#f{3}(?:fff)?\])/i
  for (const file of files) {
    const lines = (await readFile(join(root, file), 'utf8')).split('\n')
    lines.forEach((line, index) => {
      if (file === 'components/orders/OrderQrMock.vue' && line.trim() === 'color-scheme: light;') return
      const match = line.match(light)
      if (match) found.push([file, index + 1, match[0]])
    })
  }
  assert.deepEqual(found, [])
})
