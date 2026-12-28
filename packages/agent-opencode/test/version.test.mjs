import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'

// The executable exists, but no real package manager is run.
let installed = '1.9.9'
let latest = '1.10.0'
let upgrades = []
let applyChange = true
const exec = () => { throw new Error('use promisify') }
exec[promisify.custom] = async (_, args) => {
  if (args[0] === 'upgrade') {
    upgrades.push(args)
    if (applyChange) installed = args[1]
  }
  return { stdout: installed }
}
childProcess.execFile = exec
syncBuiltinESMExports()
globalThis.fetch = async () => Response.json({version: latest})
const { detect, upgrade, checkUpdate } = await import('../dist/index.js')

test('version comparison and exact update with post-install verification', async () => {
  const current = await detect(process.execPath)
  assert.equal((await checkUpdate(current)).available, true)
  assert.equal((await upgrade(current, latest)).version, '1.10.0')
  await assert.rejects(upgrade(current, latest), /已变化/)
  assert.deepEqual(upgrades, [['upgrade', '1.10.0']])
})

test('reject changed release, major jump, malformed response and downgrade', async () => {
  upgrades = []
  const current = await detect(process.execPath)
  for (latest of ['1.11.0', '2.0.0', '--major', '1.1.0']) {
    await assert.rejects(upgrade(current, latest === '1.11.0' ? '1.10.1' : latest))
  }
  assert.equal(upgrades.length, 0)
})

test('a successful exit alone does not establish a successful upgrade', async () => {
  latest = '1.20.0'
  applyChange = false
  await assert.rejects(upgrade(await detect(process.execPath), latest), /版本不符/)
})
