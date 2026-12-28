import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { checkUpdate, detect, upgrade } from '@onyou668/agent-opencode'
import { runWorker } from './worker.js'
import { channel, type Config, type Reply, type Status } from './shared.js'

export const name = 'onyou-subagent-opencode'
interface Request {
  cwd: string
  prompt: { type: string; text?: string }[]
  signal: AbortSignal
}
type Rpc = (method: string, input: unknown, signal: AbortSignal, peer: {principal?: {kind: string}}) => Promise<Reply>
interface Host {
  inject(key: ['subagents'], fn: (ctx: {subagents: {registerProvider(provider: object): void}}) => void): void
  inject(key: ['connection', 'webServer'], fn: (ctx: {connection: {rpc: {handle(path: string, fn: Rpc): void}}}) => void): void
  inject(key: ['dshGo'], fn: (ctx: {dshGo: {panel(id: string, spec: object): void}}) => void): void
  effect(register: () => () => Promise<void>): void
}
const reason = (err: unknown) => err instanceof Error ? err.message : 'OpenCode 请求失败'

export function apply(ctx: Host, config: Config = {}) {
  const { executable, model, agent, timeoutMs = 1800000, maxConcurrent = 3 } = config
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647 ||
      !Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) throw new Error('无效的超时或并发配置')
  const active = new Set<AbortController>()
  const pending = new Set<Promise<unknown>>()
  let updating = false
  let stopped = false
  let checked: Status | undefined
  let checkGeneration = 0

  async function status(): Promise<Status> {
    const current = await detect(executable)
    return { ...current, running: active.size, updating }
  }

  async function manage(method: string, input: unknown) {
    if (stopped) throw new Error('插件已停止')
    if (method === 'detect') return status()
    if (method === 'check') {
      if (updating) throw new Error('正在升级，请稍后重新检查')
      const generation = ++checkGeneration
      checked = undefined
      const current = await detect(executable)
      const update = await checkUpdate(current)
      if (stopped || generation !== checkGeneration) throw new Error('已有新的检查，请刷新')
      // A second tab may check the same target against a different installation.
      const confirmation = update.available && !update.majorChange ? randomUUID() : undefined
      checked = { ...current, running: active.size, updating, update: { ...update, confirmation } }
      return checked
    }
    if (method !== 'upgrade') throw new Error('未知操作')
    if (updating || active.size) throw new Error('升级或委派正在运行，请稍后重试')
    const prior = checked
    if (!prior?.update?.confirmation || input !== prior.update.confirmation) {
      throw new Error('请先检查更新并确认目标版本')
    }
    checked = undefined
    updating = true
    try {
      const current = await detect(executable)
      if (current.path !== prior.path || current.version !== prior.version) throw new Error('安装已变化，请重新检查')
      const installed = await upgrade(current, prior.update.latest)
      return { ...installed, running: active.size, updating: false }
    } finally { updating = false }
  }

  // Connection registers a prefix route using the caller's Cordis WebServer scope.
  ctx.inject(['connection', 'webServer'], ({ connection }) => {
    connection.rpc.handle(channel, async (method, input, signal, peer) => {
      const fail = (message: string): Reply => ({ ok: false, error: { code: 'opencode/error', message, details: {} } })
      if (peer?.principal?.kind !== 'owner') return fail('仅 Host 所有者可管理 OpenCode')
      signal.throwIfAborted()
      const operation = manage(method, input)
      pending.add(operation)
      try { return { ok: true, value: await operation } }
      catch (error) { return fail(reason(error)) }
      finally { pending.delete(operation) }
    })
  })

  // Native views can read availability but do not grant rights to update a Host program.
  ctx.inject(['dshGo'], ({ dshGo }) => {
    dshGo.panel('environment', {
      view: () => ({ v: 1, type: 'stack', title: 'OpenCode', children: [
        { type: 'text', text: { $: 'data.status' } },
        { type: 'text', text: '在网页版的插件详情或聊天输入区展开「OpenCode 委派」，可检查更新。' },
      ] }),
      data: (_scope: unknown, emit: (data: {status: string}) => void) => {
        let mounted = true
        emit({ status: '检测中…' })
        void status().then(info => { if (mounted) emit({ status: 'OpenCode ' + info.version + ' · 运行中 ' + info.running }) },
          () => { if (mounted) emit({ status: '请检查 Host 上的 OpenCode 安装' }) })
        return () => { mounted = false }
      },
    })
  })

  ctx.effect(() => async () => {
    stopped = true
    for (const task of active) task.abort()
    await Promise.allSettled(pending)
  })

  ctx.inject(['subagents'], ({ subagents }) => subagents.registerProvider({
    name: 'opencode', inheritsParentContext: false,
    capabilities: { agentOptions: false, agentPreset: false, outputSchema: false, depthLimit: false },
    async start(request: Request) {
      request.signal.throwIfAborted()
      if (stopped || updating) throw new Error('OpenCode 暂时不可用')
      if (active.size >= maxConcurrent) throw new Error('OpenCode 并发任务已满')
      if (!isAbsolute(request.cwd) || request.prompt.some(p => p.type !== 'text')) throw new Error('需要工作目录和纯文本任务')
      const prompt = request.prompt.map(p => p.text).join('\n')
      if (!prompt.trim()) throw new Error('委派任务不能为空')
      const task = new AbortController()
      active.add(task)
      const timeout = AbortSignal.timeout(timeoutMs)
      const lifetime = AbortSignal.any([request.signal, task.signal, timeout])
      const result = (async () => {
        try {
          const directory = await stat(request.cwd).catch(() => undefined)
          if (!directory?.isDirectory()) throw new Error('工作目录不存在或不可访问，请重新选择工作区')
          const current = await detect(executable, lifetime)
          lifetime.throwIfAborted()
          if (!current.version.startsWith('1.')) throw new Error('当前仅适配 OpenCode CLI 1.x')
          const text = await runWorker(request.cwd, { path: current.path, agent, model }, prompt, lifetime)
          return { stopReason: 'completed', output: [{ type: 'text', text }] }
        } catch (error) {
          // Cleanup can outlast the timer. The first abort reason determines the outcome.
          const timedOut = timeout.aborted && lifetime.reason === timeout.reason
          if (lifetime.aborted && !timedOut) return { stopReason: 'aborted', output: [] }
          return { stopReason: 'error', output: [], diagnostic: timedOut ? 'OpenCode 委派超时' : reason(error) }
        } finally { active.delete(task) }
      })()
      pending.add(result)
      void result.finally(() => pending.delete(result))
      return { id: randomUUID(), result, async dispose() { task.abort(); await result } }
    },
  }))
}
