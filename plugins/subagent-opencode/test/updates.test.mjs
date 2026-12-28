import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'

// Exercise the bundled Host, without invoking a package manager or the registry.
let installed, online, installs
const invoke = () => { throw new Error('expected promisified execFile') }
invoke[promisify.custom] = async (_, args) => {
  if (args[0] === 'upgrade') {
    installs++
    installed = args[1]
  }
  return { stdout: installed }
}
childProcess.execFile = invoke
syncBuiltinESMExports()
globalThis.fetch = async () => online ? Response.json({ version: '1.20.0' }) : new Response('', { status: 503 })
const { apply } = await import('../dist/index.js')

function setup() {
  installed = '1.9.0'
  online = true
  installs = 0
  let rpc
  const ctx = {
    webServer: {},
    connection: { rpc: { handle(_, fn) { rpc = fn } } },
    inject(keys, setup) { if (keys.every(key => ctx[key])) setup(ctx) },
    effect(fn) { fn() },
  }
  apply(ctx, { executable: process.execPath })
  return (method, data) => rpc(method, data, new AbortController().signal, { principal: { kind: 'owner' } })
}

const approval = info => info.update.confirmation

test('an old tab cannot confirm an upgrade checked against another installation', async () => {
  const rpc = setup()
  const first = (await rpc('check')).value
  installed = '1.10.1'
  const second = (await rpc('check')).value
  assert.equal((await rpc('upgrade', approval(first))).ok, false)
  assert.equal(installs, 0)
  const request = rpc('upgrade', approval(second))
  assert.equal((await rpc('upgrade', approval(second))).ok, false)
  assert.equal((await request).value.version, '1.20.0')
  assert.equal(installs, 1)
})

test('a failed refresh invalidates the previous upgrade action', async () => {
  const rpc = setup()
  const prior = (await rpc('check')).value
  online = false
  assert.equal((await rpc('check')).ok, false)
  online = true
  assert.equal((await rpc('upgrade', approval(prior))).ok, false)
  assert.equal(installs, 0)
})
