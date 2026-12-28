import { channel, type Reply, type Status } from './shared.js'
import type * as ReactAPI from 'react'

type Call = (method: string, input: string | null, signal: AbortSignal) => Promise<Reply>
interface Context {
  slots: {
    inject(name: string, setup: () => unknown): void
    register(options: object, panel: ReactAPI.ComponentType<{call: Call}>): unknown
  }
  connection: { rpc: { call: (path: string, ...args: Parameters<Call>) => ReturnType<Call> } }
}
declare const window: Window & { __ModuleLoader__: { load(plugin: object): void } }

window.__ModuleLoader__.load({
  id: '@onyou668/dsh-plugin-subagent-opencode',
  factory(require: (name: 'react') => typeof ReactAPI) {
    const React = require('react')
    function Panel({ call }: { call: Call }) {
      const [info, setInfo] = React.useState<Status>()
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [confirm, setConfirm] = React.useState(false)
      const current = React.useRef<AbortController | null>(null)
      React.useEffect(() => () => current.current?.abort(), [])
      async function request(method: string) {
        if (busy) return
        const controller = current.current = new AbortController()
        setBusy(method)
        setError('')
        setConfirm(false)
        try {
          const response = await call(method, method === 'upgrade' ? info!.update!.latest : null, controller.signal)
          if (!response.ok) throw new Error(response.error.message)
          setInfo(response.value)
        } catch (e) {
          if (method !== 'check') setInfo(undefined)
          setError(e instanceof Error ? e.message : '无法连接 Host')
        } finally { if (!controller.signal.aborted) setBusy('') }
      }
      const update = info?.update
      const disabled = !!busy || info?.updating
      const button: ReactAPI.CSSProperties = { minHeight: 44, padding: '4px 12px', borderRadius: 8,
        border: '1px solid currentColor', color: 'inherit', background: 'transparent', cursor: 'pointer' }
      return <details style={{fontSize: 13, lineHeight: 1.6, minWidth: 0, overflowWrap: 'anywhere'}}
        onToggle={e => { if (e.currentTarget.open) void request('detect') }}>
        <summary style={{cursor: 'pointer', paddingBlock: 10}}>OpenCode 委派 {info && ' · ' + info.version}</summary>
        <div aria-live="polite">
          {info && <div>{info.path}<br/>运行中 {info.running} 个任务 {info.updating && ' · 升级中'}</div>}
          {update && <div>npm 最新版 {update.latest} {update.majorChange ? ' · 跨主版本请手动处理' : !update.available && ' · 无需更新'}</div>}
          {error && <div role="alert">{error}</div>}
          {busy && (busy === 'upgrade' ? '正在升级 Host 上的 OpenCode…' : '正在检查…')}
          {confirm && <div>确定将 Host 上的 OpenCode 从 {info?.version} 升级到 {update?.latest}？此操作会影响共用该程序的其他项目。</div>}
        </div>
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, marginBlock: 8}}>
          <button type="button" style={button} disabled={!!busy} onClick={() => request('detect')}>检测环境</button>
          <button type="button" style={button} disabled={disabled} onClick={() => request('check')}>检查更新</button>
          {update?.available && !update.majorChange && <button type="button" style={button}
            disabled={disabled || !!info?.running} onClick={() => confirm ? request('upgrade') : setConfirm(true)}>
            {confirm ? '确认升级' : '升级到 ' + update.latest}</button>}
          {confirm && <button type="button" style={button} onClick={() => setConfirm(false)}>取消</button>}
        </div>
      </details>
    }
    return {
      inject: ['slots', 'connection'],
      apply(ctx: Context) {
        const name = 'conversation.composer.dock'
        const call: Call = (...args) => ctx.connection.rpc.call(channel, ...args)
        ctx.slots.inject(name, () => ctx.slots.register({ name, id: 'onyou-opencode', inject: () => ({ call }) }, Panel))
      },
    }
  },
})
