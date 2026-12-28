import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { delegate, listen } from '../dist/index.js'

test('real JSON-RPC: reject missing bearer, then deliver artifact', async t => {
  const runner = await listen('echo', async prompt => '收到 ' + prompt)
  t.after(() => runner.close())
  const denied = await fetch('http://127.0.0.1:' + runner.address.port + '/rpc', { method: 'POST' })
  assert.equal(denied.status, 403)
  assert.equal(await delegate(runner.address, '任务', AbortSignal.timeout(3000)), '收到 任务')
})

test('execution failure is reported to the caller', async t => {
  const runner = await listen('broken', async () => { throw new Error('no model') })
  t.after(() => runner.close())
  await assert.rejects(delegate(runner.address, 'test', AbortSignal.timeout(3000)), /no model/)
})

test('CancelTask interrupts a running executor before close', async t => {
  const controller = new AbortController()
  let cancelled = false
  const runner = await listen('slow', async (_, signal) => {
    setTimeout(() => controller.abort(), 100)
    signal.onabort = () => { cancelled = true }
    return wait(5000, 'late', { signal })
  })
  t.after(() => runner.close())
  await assert.rejects(delegate(runner.address, 'job', controller.signal), { name: 'AbortError' })
  assert.equal(cancelled, true)
})

test('cancellation before SendMessage returns still reaches admitted work', async t => {
  const controller = new AbortController()
  let cancelled = false
  const runner = await listen('early', async (_, signal) => {
    signal.onabort = () => { cancelled = true }
    controller.abort()
    return wait(1500, 'late', { signal })
  })
  t.after(() => runner.close())
  await assert.rejects(delegate(runner.address, 'job', controller.signal), { name: 'AbortError' })
  assert.equal(cancelled, true)
})
