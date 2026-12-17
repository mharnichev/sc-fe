import { readFile } from 'node:fs/promises'
import ts from 'typescript-test-api'

const entry = new URL('../../../../packages/shared-utils/src/index.ts', import.meta.url)
const source = await readFile(entry, 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})

// A data URL has no directory, so resolve local module specifiers against the source file.
const code = outputText.replace(/from (['"])(\.\/[^'"]+)\1/g, (_, quote, path) => {
  const url = new URL(path, entry)
  if (!url.pathname.endsWith('.ts')) url.pathname += '.ts'
  return 'from ' + JSON.stringify(url.href)
})
export const sharedUrl = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
