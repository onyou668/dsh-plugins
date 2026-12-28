import { channel, type Reply, type Status } from './shared.js'
import type * as ReactAPI from 'react'

type Call = (method: string, input: string | null, signal: AbortSignal) => Promise<Reply>
type DetailSubject = { kind: 'bundle'; pkg: { name: string } } | { kind: 'row' | 'item' }
interface Context {
  slots: {
    inject(name: string, setup: () => unknown): void
    register<Props>(options: object, panel: ReactAPI.ComponentType<Props>): unknown
  }
  connection: { rpc: { call: (path: string, ...args: Parameters<Call>) => ReturnType<Call> } }
}
declare const window: Window & { __ModuleLoader__: { load(plugin: object): void } }
const packageName = '@onyou668/dsh-plugin-subagent-opencode'

window.__ModuleLoader__.load({
  id: packageName,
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
        if (current.current) return
        const controller = current.current = new AbortController()
        setBusy(method)
        setError('')
        setConfirm(false)
        try {
          const approval = method === 'upgrade' ? info?.update?.confirmation : undefined
          const response = await call(method, approval ?? null, controller.signal)
          if (controller.signal.aborted) return
          if (!response.ok) throw new Error(response.error.message)
          setInfo(response.value)
        } catch (e) {
          if (controller.signal.aborted) return
          setInfo(method === 'check' && info ? { ...info, update: undefined } : undefined)
          setError(e instanceof Error ? e.message : '无法连接 Host')
        } finally {
          current.current = null
          if (!controller.signal.aborted) setBusy('')
        }
      }
      const update = info?.update
      const disabled = !!busy || info?.updating
      const button: ReactAPI.CSSProperties = { minHeight: 44, padding: '4px 12px', borderRadius: 8,
        border: '1px solid currentColor', color: 'inherit', background: 'transparent', cursor: 'pointer' }
      return <details style={{fontSize: 13, lineHeight: 1.6, minWidth: 0, overflowWrap: 'anywhere'}}
        onToggle={e => { if (e.currentTarget.open) void request('detect') }}>
        <summary style={{cursor: 'pointer', paddingBlock: 12}}>OpenCode 委派 {info && ' · ' + info.version}</summary>
        <div aria-live="polite">
          {info && <div>{info.path}<br/>运行中 {info.running} 个任务 {info.updating && ' · 升级中'}</div>}
          {info && !info.version.startsWith('1.') && <div>当前插件仅支持 OpenCode CLI 1.x</div>}
          {update && <div>npm 最新版 {update.latest} {update.majorChange ? ' · 跨主版本请手动处理' : !update.available && ' · 无需更新'}</div>}
          {error && <div role="alert">{error}</div>}
          {busy && (busy === 'upgrade' ? '正在升级 Host 上的 OpenCode…' : '正在检查…')}
          {confirm && <div>确定将 Host 上的 OpenCode 从 {info?.version} 升级到 {update?.latest}？此操作会影响共用该程序的其他项目。</div>}
        </div>
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, marginBlock: 8}}>
          <button type="button" style={button} disabled={!!busy} onClick={() => request('detect')}>检测环境</button>
          <button type="button" style={button} disabled={disabled} onClick={() => request('check')}>检查更新</button>
          {update?.confirmation && <button type="button" style={button}
            disabled={disabled || !!info?.running} onClick={() => confirm ? request('upgrade') : setConfirm(true)}>
            {confirm ? '确认升级' : '升级到 ' + update.latest}</button>}
          {confirm && <button type="button" style={button} onClick={() => setConfirm(false)}>取消</button>}
        </div>
      </details>
    }
    function Detail({ call, subject }: { call: Call; subject: DetailSubject }) {
      return subject.kind === 'bundle' && subject.pkg.name === packageName ? <Panel call={call}/> : null
    }
    return {
      inject: ['slots', 'connection'],
      apply(ctx: Context) {
        const call: Call = (...args) => ctx.connection.rpc.call(channel, ...args)
        const inject = () => ({ call })
        const dock = 'conversation.composer.dock'
        const detail = 'plugins.detail.section'
        ctx.slots.inject(dock, () => ctx.slots.register({ name: dock, id: 'onyou-opencode', inject }, Panel))
        ctx.slots.inject(detail, () => ctx.slots.register({ name: detail, id: 'onyou-opencode-environment', inject }, Detail))
      },
    }
  },
})
