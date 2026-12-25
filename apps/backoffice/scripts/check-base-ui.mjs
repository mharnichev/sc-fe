import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Resolve the compiler from Nuxt's own Vue installation, as in the component tests.
const { parse } = createRequire(createRequire(import.meta.url).resolve('nuxt/package.json'))('vue/compiler-sfc')
const root = fileURLToPath(new URL('../../../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const native = new Map(Object.entries({
  button: 'BaseButton', input: 'BaseInput or a specialized Base field', select: 'BaseSelect',
  textarea: 'BaseTextarea', table: 'BaseTable', dialog: 'the global modal registry',
}))

export function violations(file, source) {
  const { descriptor, errors } = parse(source, { filename: file })
  if (errors.length) throw new Error(file + ': ' + errors[0].message)
  const issues = []
  const report = (loc, rule) => issues.push({ line: loc.start.line, rule, key: rule + ':' + loc.source.trim() })
  const visit = (node, inDialog = false) => {
    if (node.type === 1) {
      const prop = name => node.props.find(p => p.name === name || (p.name === 'bind' && p.arg?.content === name))
      const value = p => p?.value?.content ?? p?.exp?.content ?? ''
      const name = node.tag === 'component' ? value(prop('is')).replace(/^['"]|['"]$/g, '') : node.tag
      const tag = name.toLowerCase().replaceAll('-', '')
      inDialog ||= tag === 'basemodal' || !!prop('dialog-label')
      if (native.has(tag)) report(node.loc, 'Use ' + native.get(tag))
      if (tag === 'baseselect') {
        const optIn = prop('native') || node.props.find(p => p.name === 'bind' && !p.arg && /\bnative\s*:/.test(value(p)))
        if (optIn) report(optIn.loc, 'Use BaseSelect with options, without native')
        if (inDialog && !prop('inline-menu') && !prop('inlineMenu')) report(node.loc, 'Use inline-menu inside dialogs')
      }
      if (tag === 'basebutton' && (!prop('variant') || /\bunstyled\b/.test(value(prop('variant'))))) {
        report(node.loc, 'Use a styled BaseButton variant')
      }
      if (tag === 'basemodal' && !file.includes('/components/modals/')) report(node.loc, 'Use the global modal registry')
      if (/^(button|switch|checkbox|radio|combobox|dialog)$/.test(value(prop('role'))) && !tag.startsWith('base')) {
        report(node.loc, 'Use a Base control instead of a simulated control')
      }
      for (const attr of node.props) {
        if (attr.name !== 'class' && attr.arg?.content !== 'class') continue
        if (/\bbase-(button|card|badge|table|select|modal|loader)(?:--|__|\b)/.test(value(attr))) {
          report(attr.loc, 'Use the Base component instead of its internal classes')
        }
        if (/\b(?:text|bg|border|ring)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+\b/.test(value(attr))) {
          report(attr.loc, 'Use semantic theme tokens')
        }
      }
    }
    if (Array.isArray(node.children)) node.children.forEach(child => visit(child, inDialog))
  }
  if (descriptor.template?.ast) visit(descriptor.template.ast)
  for (const style of descriptor.styles) {
    style.content.split('\n').forEach((line, index) => {
      if (/:deep\s*\(/.test(line)) report({ start: { line: style.loc.start.line + index }, source: line }, 'Use public props instead of :deep()')
    })
  }
  return issues
}

// Grandfather only identical existing occurrences in the same file.
export function addedViolations(file, before, after) {
  const counts = new Map()
  for (const { key } of before ? violations(file, before) : []) counts.set(key, (counts.get(key) ?? 0) + 1)
  return violations(file, after).filter(({ key }) => {
    const remaining = counts.get(key) ?? 0
    if (!remaining) return true
    counts.set(key, remaining - 1)
    return false
  })
}

function check(base) {
  const ref = git('rev-parse', '--verify', '--end-of-options', base + '^{commit}').trim()
  const scope = 'apps/backoffice'
  const oldFiles = new Set(git('ls-tree', '-rz', '--name-only', ref, '--', scope).split('\0'))
  const files = new Set([
    ...git('diff', '-z', '--name-only', '--diff-filter=ACMRT', '--no-renames', ref, '--', scope).split('\0'),
    ...git('ls-files', '-z', '--others', '--exclude-standard', '--', scope).split('\0'),
  ])
  let checked = 0
  for (const file of files) {
    if (!file.endsWith('.vue')) continue
    // Only established primitives implement native controls.
    if (oldFiles.has(file) && /^apps\/backoffice\/components\/Base\w+\.vue$/.test(file)) continue
    const previous = oldFiles.has(file) ? git('show', ref + ':' + file) : ''
    const source = readFileSync(root + file, 'utf8')
    checked++
    for (const issue of addedViolations(file, previous, source)) {
      console.error(file + ':' + issue.line + ' ' + issue.rule)
      process.exitCode = 1
    }
  }
  console.log('Backoffice UI checked ' + checked + ' Vue files against ' + ref.slice(0, 10))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) check(process.argv[2] || 'HEAD')
