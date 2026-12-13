import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { parse } = createRequire(require.resolve('nuxt/package.json'))('vue/compiler-sfc')
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const normalize = tag => tag.replaceAll('-', '').replace(/^Lazy/i, '').toLowerCase()
const has = (node, name) => node.props.some(p => p.name === name || p.arg?.content === name)
const slot = (node, name) => node.children.find(child =>
  child.props?.some(p => p.name === 'slot' && p.arg?.content === name))

function* elements(node) {
  for (const child of node?.children ?? []) {
    if (!child.tag) continue
    yield child
    yield* elements(child)
  }
}

const files = ['app.vue']
for (const dir of ['components', 'layouts', 'pages']) {
  for (const path of readdirSync(new URL('../' + dir, import.meta.url), { recursive: true })) {
    if (path.endsWith('.vue')) files.push(join(dir, path))
  }
}

const templates = new Map(files.map(filename => {
  const { descriptor, errors } = parse(read(filename), { filename })
  assert.deepEqual(errors, [], filename)
  return [filename, [...elements(descriptor.template?.ast)]]
}))
const localPanels = new Set(['components/AppSidebar.vue', 'components/BaseFilterPanel.vue', 'components/PrincipalChangeGuard.vue'])
const dialogs = [...templates].filter(([, nodes]) => nodes.some(node => normalize(node.tag) === 'basemodal'))

test('a single application host renders the Pinia stack', () => {
  const hosts = [...templates].flatMap(([file, nodes]) =>
    nodes.filter(node => normalize(node.tag) === 'globalmodals').map(() => file))
  assert.deepEqual(hosts, ['app.vue'])
  const host = read('components/modals/GlobalModals.vue')
  assert.match(host, /useModalStore\(\)/)
  assert.match(host, /modalRegistry/)
  assert.match(host, /\.stack\b/)
})

test('business dialogs live in a domain and open through the registry', () => {
  const registry = read('utils/modal-registry.ts')
  const registered = new Set([...registry.matchAll(/import\(['"]~\/(components\/modals\/[^'"]+\.vue)['"]\)/g)].map(m => m[1]))
  assert.ok(registered.size)
  for (const path of registered) assert.ok(templates.has(path), path)
  for (const [file] of dialogs) {
    if (localPanels.has(file)) continue
    assert.match(file, /^components\/modals\/[^/]+\/[^/]+\.vue$/)
    const owner = file === 'components/modals/bookings/BookingDetailsModal.vue'
      ? 'components/modals/bookings/BookingDetailsHost.vue' : file
    assert.ok(registered.has(owner), file)
  }
  const names = new Set([...registered, ...dialogs.map(([path]) => path)].filter(path => !localPanels.has(path))
    .map(path => normalize(basename(path, '.vue'))))
  for (const [file, nodes] of templates) {
    for (const node of nodes) {
      if (file === 'components/modals/bookings/BookingDetailsHost.vue' && node.tag === 'BookingDetailsModal') continue
      assert.ok(!names.has(normalize(node.tag)), file + ': direct ' + node.tag)
      if (file !== 'components/BaseModal.vue') {
        assert.notEqual(node.tag, 'dialog', file)
        assert.ok(!has(node, 'aria-modal'), file)
        if (file !== 'components/BaseCalendar.vue') {
          assert.ok(!node.props.some(p => p.name === 'role' && ['dialog', 'alertdialog'].includes(p.value?.content)), file)
        }
      }
    }
  }
})

test('ModalHeading owns the title and the accessible close button', () => {
  const nodes = templates.get('components/ModalHeading.vue')
  const titles = nodes.filter(node => node.tag === 'h2')
  assert.equal(titles.length, 1)
  assert.ok(titles[0].children.some(child => child.tag === 'slot' && !has(child, 'name')))
  const buttons = nodes.filter(node => node.tag === 'ModalCloseButton')
  assert.equal(buttons.length, 1)
  for (const attr of ['disabled', 'click', 'aria-label']) assert.ok(has(buttons[0], attr), attr)
})

test('business dialogs use shared headings and forward the close lifecycle', () => {
  for (const [file, nodes] of templates) {
    if (localPanels.has(file)) continue
    for (const node of nodes) {
      const commerce = has(node, 'dialog-label')
      if (!commerce && normalize(node.tag) !== 'basemodal') continue
      if (!commerce) {
        for (const attr of ['model-value', 'after-leave']) {
          assert.ok(has(node, attr), file + ': missing ' + attr)
        }
        assert.ok(has(node, 'update:model-value') || has(node, 'close'), file)
      }
      assert.ok(slot(node, 'body'), file)
      if (file === 'components/modals/commerce/CommerceDialog.vue') {
        assert.ok(slot(node, 'head')?.children.some(child => child.tag === 'DialogHeading'))
        continue
      }
      const heading = slot(node, 'head')?.children.find(child => child.tag === 'ModalHeading')
      assert.ok(heading && (has(heading, 'close') || has(heading, 'hide-close')), file)
      assert.ok(!nodes.some(child => child.tag === 'ModalCloseButton'), file)
    }
  }
})

test('modal submit and dismissal groups use the shared footer', () => {
  for (const [file, nodes] of templates) {
    const body = file === 'components/AvailabilityWindowForm.vue'
      ? nodes
      : nodes.filter(node => normalize(node.tag) === 'basemodal' || has(node, 'dialog-label'))
          .map(node => slot(node, 'body')).filter(Boolean)
          .flatMap(slot => [slot, ...elements(slot)])
    for (const node of body) {
      const actions = node.props.some(p => p.name === 'class' && p.value?.content.split(/\s+/).includes('backoffice-modal-actions'))
      if (actions) assert.equal(node.tag, 'footer', file)
      const buttons = node.children.filter(child => child.tag === 'BaseButton')
      const submits = buttons.some(button => button.props.some(p => p.name === 'type' && p.value?.content === 'submit'))
      const dismisses = buttons.some(button => button.props.some(p => p.arg?.content === 'click' && p.exp?.content === 'close'))
      if (submits || (buttons.length > 1 && dismisses)) assert.ok(actions, file + ': missing modal actions footer')
    }
  }
})
