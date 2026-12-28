import { fork } from 'node:child_process'
import { once } from 'node:events'
import { delegate, type Address } from '@onyou668/a2a-runner'
import type { Launch } from './shared.js'

export async function runWorker(cwd: string, launch: Launch, prompt: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  for (const key of Object.keys(env)) {
    if (/^(DSH_|DEEPSEEK_HARNESS_|NODE_OPTIONS$|NODE_PATH$)/i.test(key)) Reflect.deleteProperty(env, key)
  }
  const worker = fork(new URL('./server.js', import.meta.url), [], {
    cwd, env, execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  // Closing the parent IPC channel can precede the Windows 'close' event indefinitely.
  const exited = new Promise<void>(resolve => {
    worker.once('exit', () => resolve())
    worker.once('error', () => { if (!worker.pid) resolve() })
  })
  const closed = new AbortController()
  worker.once('exit', () => closed.abort(new Error('A2A 子进程已退出')))
  worker.on('error', () => closed.abort(new Error('无法启动 A2A 子进程')))
  const lifetime = AbortSignal.any([signal, closed.signal])
  try {
    const startup = AbortSignal.timeout(15000)
    const ready = once(worker, 'message', { signal: AbortSignal.any([lifetime, startup]) })
    worker.send(launch)
    const [address] = await ready.catch(error => {
      lifetime.throwIfAborted()
      if (startup.aborted) throw new Error('A2A 子进程启动超时')
      throw error
    }) as [Address]
    return await delegate(address, prompt, lifetime)
  } finally {
    if (worker.connected) worker.disconnect()
    const force = setTimeout(() => worker.kill('SIGKILL'), 6000)
    await exited
    clearTimeout(force)
  }
}
