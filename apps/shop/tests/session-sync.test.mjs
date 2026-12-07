import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = path => readFile(new URL(path, import.meta.url), 'utf8')
const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None } }).outputText

const createChannelHarness = () => {
  const instances = [], sent = []
  class Channel {
    constructor(name) { this.name = name; this.listeners = new Set(); instances.push(this) }
    addEventListener(type, listener) { if (type === 'message') this.listeners.add(listener) }
    removeEventListener(type, listener) { if (type === 'message') this.listeners.delete(listener) }
    postMessage(data) {
      sent.push(data)
      for (const instance of instances) {
        if (instance !== this && instance.name === this.name) {
          for (const listener of instance.listeners) listener({ data })
        }
      }
    }
    deliver(data) { for (const listener of this.listeners) listener({ data }) }
  }
  return { Channel, instances, sent }
}

const loadSync = async (path, harness) => {
  const context = vm.createContext({ BroadcastChannel: harness.Channel, window: {}, exports: {} })
  vm.runInContext(compile(await source(path)), context)
  return context.exports
}

for (const [file, changedType, broadcastName, listenName] of [
  ['../utils/customerSessionSync.ts', 'customer-session-changed', 'broadcastCustomerSessionChange', 'listenForCustomerSessionChanges'],
  ['../../backoffice/utils/sessionSync.ts', 'backoffice-session-changed', 'broadcastBackofficeSessionChange', 'listenForBackofficeSessionChanges'],
]) {
  test(`${changedType} contains no identity data and ignores unrelated messages`, async () => {
    const harness = createChannelHarness()
    const sender = await loadSync(file, harness)
    const receiver = await loadSync(file, harness)
    let received = 0
    const stop = receiver[listenName](() => received++)

    sender[broadcastName]()
    assert.equal(received, 1)
    assert.equal(JSON.stringify(harness.sent), JSON.stringify([{ type: changedType }]))

    const receiveChannel = harness.instances.at(-1)
    receiveChannel.deliver({ type: 'session-changed', customerId: 99, accessToken: 'must-not-be-read' })
    assert.equal(received, 1)
    stop()
    sender[broadcastName]()
    assert.equal(received, 1)
  })
}
