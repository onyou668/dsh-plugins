import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { apply } from '../dist/index.js'

function host(config) {
  const api = {}
  const ctx = {
    inject(names, fn) { if (names.every(name => ctx[name])) fn(ctx) },
    webServer: {},
    on(name, callback) { api[name] = callback },
    subagents: { registerProvider(provider) { api.provider = provider } },
    connection: { rpc: { handle(_, callback) { api.handle = callback } } },
  }
  apply(ctx, config)
  api.rpc = (method, data, kind = 'owner') => api.handle(method, data, new AbortController().signal, { principal: { kind } })
  api.start = (cwd = process.cwd()) => api.provider.start({ cwd, prompt: [{ type: 'text', text: 'reply LOCAL_PROBE' }], signal: new AbortController().signal })
  return api
}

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

test('real CLI + local model stub through the packaged A2A worker', { skip: !process.env.TEST_OPENCODE }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-test-'))
  const requests = []
  const server = createServer(async (req, res) => {
    let input = ''
    for await (const chunk of req) input += chunk
    requests.push(input.includes('LOCAL_PROBE'))
    const payload = { id: 'chatcmpl-local', created: 1, model: 'mock', object: 'chat.completion.chunk' }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const choice of [{delta:{ role:'assistant', content:'LOCAL_OK' },finish_reason:null}, {delta:{},finish_reason:'stop'}]) {
      res.write('data: ' + JSON.stringify({ ...payload, choices: [{index:0, ...choice}] }) + '\n\n')
    }
    res.end('data: [DONE]\n\n')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => { server.close(); await rm(dir, { recursive: true, force: true, maxRetries: 3 }) })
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
  const plugin = host({ timeoutMs: 30000, model: 'localtest/mock' })
  t.after(() => plugin.dispose())
  const child = await plugin.start(dir)
  const result = await child.result
  assert.equal(result.stopReason, 'completed', result.diagnostic)
  assert.ok(requests.includes(true))
  assert.match(result.output[0].text, /LOCAL_OK/)
  await child.dispose()
})
