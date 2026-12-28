import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { apply } from '../dist/index.js'
import { Context } from '@deepseek-ai/cordis'

function host(config) {
  const api = {}
  const ctx = {
    inject(names, fn) { if (names.every(name => ctx[name])) fn(ctx) },
    webServer: {},
    effect(register) { api.dispose = register() },
    subagents: { registerProvider(provider) { api.provider = provider } },
    connection: { rpc: { handle(_, callback) { api.handle = callback } } },
  }
  apply(ctx, config)
  api.rpc = (method, data, kind = 'owner') => api.handle(method, data, new AbortController().signal, { principal: { kind } })
  api.start = (cwd = process.cwd()) => api.provider.start({ cwd, prompt: [{ type: 'text', text: 'reply LOCAL_PROBE' }], signal: new AbortController().signal })
  return api
}

test('Cordis teardown stops delegations and fences old providers', async () => {
  const root = new Context()
  let provider
  root.provide('subagents', { registerProvider(value) { provider = value } })
  const fiber = root.plugin({ apply }, { executable: process.execPath })
  await fiber
  const request = { cwd: process.cwd(), prompt: [{ type: 'text', text: 'unused' }], signal: new AbortController().signal }
  const child = await provider.start(request)
  await fiber.dispose()
  assert.equal((await child.result).stopReason, 'aborted')
  await assert.rejects(provider.start(request), /不可用/)
})

test('cancellation during CLI detection wins over a later timeout', async () => {
  const plugin = host({ executable: process.execPath, timeoutMs: 1 })
  const child = await plugin.start()
  await child.dispose()
  assert.equal((await child.result).stopReason, 'aborted')
})

test('missing workspace fails with an actionable diagnostic and frees capacity', async () => {
  const plugin = host({ maxConcurrent: 1, executable: process.execPath })
  for (let i = 0; i < 2; i++) {
    const child = await plugin.start(join(tmpdir(), 'opencode-missing-worktree-test'))
    const result = await child.result
    assert.equal(result.stopReason, 'error')
    assert.match(result.diagnostic, /工作目录/)
  }
})

test('no UI required, missing CLI settles and is safe to dispose twice', async () => {
  const plugin = host({ executable: join(tmpdir(), 'missing-opencode-test-executable') })
  const child = await plugin.start()
  assert.equal((await child.result).stopReason, 'error')
  await Promise.all([child.dispose(), child.dispose()])
  assert.match((await plugin.rpc('detect')).error.message, /未找到/)
  await plugin.dispose()
  await assert.rejects(plugin.start(), /不可用/)
})

test('non-owner, unchecked upgrade, overlapping jobs, and upgrade while busy are refused', async () => {
  const plugin = host({ maxConcurrent: 1, executable: join(tmpdir(), 'missing-test-program') })
  assert.match((await plugin.rpc('check', null, 'guest')).error.message, /所有者/)
  assert.match((await plugin.rpc('upgrade', '--major')).error.message, /先检查/)
  const child = await plugin.start()
  const excess = plugin.start()
  const upgrade = plugin.rpc('upgrade', '1.0.0')
  await assert.rejects(excess, /并发/)
  assert.match((await upgrade).error.message, /正在运行/)
  await child.dispose()
})

test('real CLI + local model stub through the packaged A2A worker', { skip: !process.env.TEST_OPENCODE, timeout: 60000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-test-'))
  const requests = []
  let hold
  const server = createServer(async (req, res) => {
    let input = ''
    for await (const chunk of req) input += chunk
    requests.push(input.includes('LOCAL_PROBE'))
    if (hold && input.includes('LOCAL_PROBE')) {
      hold(res)
      return
    }
    const payload = { id: 'chatcmpl-local', created: 1, model: 'mock', object: 'chat.completion.chunk' }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const choice of [{delta:{ role:'assistant', content:'LOCAL_OK' },finish_reason:null}, {delta:{},finish_reason:'stop'}]) {
      res.write('data: ' + JSON.stringify({ ...payload, choices: [{index:0, ...choice}] }) + '\n\n')
    }
    res.end('data: [DONE]\n\n')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  Object.assign(process.env, {
    XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, XDG_STATE_HOME: dir,
    OPENCODE_DISABLE_MODELS_FETCH: 'true', OPENCODE_DISABLE_DEFAULT_PLUGINS: 'true',
    OPENCODE_CONFIG_CONTENT: JSON.stringify({ enabled_providers: ['localtest'],
      model: 'localtest/mock', small_model: 'localtest/mock',
      provider: { localtest: { npm: '@ai-sdk/openai-compatible', name: 'Local test',
        options: { baseURL: 'http://127.0.0.1:' + server.address().port + '/v1', apiKey: 'local-test' },
        models: { mock: { name: 'Mock' } } } },
    }),
  })
  const plugin = host({ timeoutMs: 30000, maxConcurrent: 1, model: 'localtest/mock' })
  t.after(() => plugin.dispose())
  const inFlight = new Promise(resolve => { hold = res => resolve({ closed: once(res, 'close') }) })
  const running = await plugin.start(dir)
  const { closed } = await Promise.race([inFlight, running.result.then(result => {
    throw new Error(result.diagnostic ?? 'unexpected early completion')
  })])
  await running.dispose()
  assert.equal((await running.result).stopReason, 'aborted')
  await closed
  hold = undefined
  // A clean stop releases the only slot, allowing an immediate retry.
  const child = await plugin.start(dir)
  const result = await child.result
  assert.equal(result.stopReason, 'completed', result.diagnostic)
  assert.ok(requests.includes(true))
  assert.match(result.output[0].text, /LOCAL_OK/)
  await child.dispose()
})
