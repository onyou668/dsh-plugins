import { spawn, execFile } from 'node:child_process'
import { access, realpath, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, delimiter, join } from 'node:path'
import { homedir } from 'node:os'
import { promisify, stripVTControlCharacters } from 'node:util'
import { createInterface } from 'node:readline'

const windows = process.platform === 'win32'
const invoke = promisify(execFile)
const stable = /^\d+\.\d+\.\d+$/
export interface Installation { path: string; version: string }
export interface Update { latest: string; available: boolean; majorChange: boolean }

async function executable(path?: string) {
  if (path && !isAbsolute(path)) throw new Error('请为 OpenCode 配置绝对路径')
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute)
  const candidates = path ? [path] : dirs.flatMap(dir => windows
    ? [join(dir, 'opencode.exe'), join(dir, 'node_modules/opencode-ai/bin/opencode.exe')]
    : [join(dir, 'opencode')])
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK)
      if (!(await stat(candidate)).isFile()) continue
      return await realpath(candidate)
    } catch { /* Continue looking in PATH. */ }
  }
  throw new Error('Host 未找到 OpenCode。请先安装 opencode-ai 或配置可执行文件绝对路径。')
}

export async function detect(path?: string, signal?: AbortSignal): Promise<Installation> {
  signal?.throwIfAborted()
  const file = await executable(path)
  signal?.throwIfAborted()
  const { stdout } = await invoke(file, ['--version'], {
    cwd: homedir(), timeout: 10000, windowsHide: true, maxBuffer: 65536, signal,
  })
  const version = stripVTControlCharacters(stdout).trim().replace(/^v/, '')
  if (!stable.test(version)) throw new Error('不能识别 OpenCode 正式版版本号')
  return { path: file, version }
}

export async function checkUpdate(current: Installation): Promise<Update> {
  const response = await fetch('https://registry.npmjs.org/opencode-ai/latest', {
    signal: AbortSignal.timeout(12000), redirect: 'error',
  })
  if (!response.ok) throw new Error('npm 版本查询失败 HTTP ' + response.status)
  const { version: latest } = await response.json() as { version: string }
  if (typeof latest !== 'string' || !stable.test(latest)) throw new Error('npm 版本信息无效')
  const before = current.version.split('.').map(Number)
  const after = latest.split('.').map(Number)
  const diff = after.findIndex((n, i) => before[i] !== n)
  return { latest, available: diff >= 0 && after[diff] > before[diff], majorChange: diff === 0 }
}

export async function upgrade(current: Installation, target: string): Promise<Installation> {
  const found = await detect(current.path)
  if (found.version !== current.version) throw new Error('安装版本已变化，请重新检查')
  const update = await checkUpdate(found)
  if (!update.available || update.majorChange || update.latest !== target) {
    throw new Error('目标版本已变化或需要跨主版本升级，请重新检查')
  }
  await invoke(found.path, ['upgrade', update.latest], {
    timeout: 180000, windowsHide: true, cwd: homedir(),
  }).catch(() => { throw new Error('OpenCode 升级失败，请在 Host 终端检查安装方式和权限') })
  const installed = await detect(current.path)
  if (installed.version !== target) throw new Error('升级后版本不符，请检查 Host 的 PATH 和安装方式')
  return installed
}

export interface Execution {
  prompt: string
  cwd: string
  signal: AbortSignal
  agent?: string
  model?: string
}

export async function execute(file: string, { prompt, cwd, signal, agent, model }: Execution) {
  signal.throwIfAborted()
  if (!isAbsolute(file) || !isAbsolute(cwd) || !prompt.trim()) throw new Error('无效的执行路径或空任务')
  const args = ['run', '--format', 'json']
  if (agent) args.push('--agent', agent)
  if (model) args.push('--model', model)
  const child = spawn(file, args, { cwd, windowsHide: true, detached: !windows,
    env: { ...process.env, OPENCODE_DISABLE_AUTOUPDATE: 'true' } })
  const done = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  const stop = () => {
    if (!child.pid || child.exitCode !== null) return
    if (windows) {
      execFile(join(process.env.SystemRoot ?? 'C:/Windows', 'System32/taskkill.exe'),
        ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }, err => { if (err) child.kill() })
    } else {
      try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
    }
  }
  signal.addEventListener('abort', stop, { once: true })
  child.stderr.resume()
  child.stdin.on('error', () => { /* A failed spawn or early exit is handled below. */ })
  child.stdin.end(prompt)
  const output: string[] = []
  let failure = false
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  lines.on('line', line => {
    if (!line.trim()) return
    try {
      const event = JSON.parse(line)
      if (event.type === 'error') failure = true
      if (event.type === 'text' && typeof event.part?.text === 'string') output.push(event.part.text)
    } catch { /* Ignore non-JSON CLI banners. */ }
  })
  try {
    const code = await done
    signal.throwIfAborted()
    if (code !== 0 || failure) throw new Error('OpenCode 运行失败，请检查模型、登录和工具权限')
    const text = output.join('\n').trim()
    if (!text) throw new Error('OpenCode 没有返回文本结果')
    return text
  } finally {
    signal.removeEventListener('abort', stop)
    lines.close()
  }
}
