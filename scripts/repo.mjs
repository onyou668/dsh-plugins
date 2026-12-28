import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'

// Run through pnpm's own entry point, including on Windows where pnpm.cmd needs a shell.
function pnpm(args, json = false) {
  const cli = process.env.npm_execpath
  if (!cli || !process.env.npm_config_user_agent?.startsWith('pnpm/')) throw new Error('请通过 pnpm run repo 执行')
  const js = /\.[cm]?js$/.test(cli)
  const result = spawnSync(js ? process.execPath : cli, js ? [cli, ...args] : args, {
    stdio: json ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8',
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
  if (json) return JSON.parse(result.stdout)
}

function manifestOf(pkg) {
  return JSON.parse(readFileSync(join(pkg.path, 'package.json'), 'utf8'))
}

function verify(pkg, packed) {
  const manifest = manifestOf(pkg)
  if (!Array.isArray(manifest.files) || !manifest.files.length) throw new Error(pkg.name + ' 缺少 files 白名单')
  const expected = new Set(['package.json', 'README.md', ...manifest.files])
  for (const { path } of packed.files) {
    const allowed = expected.delete(path) || /^licen[cs]e(\..+)?$/i.test(path)
    if (!allowed || /^(src|test)\/|\.map$/.test(path)) throw new Error(pkg.name + ' 意外打包了 ' + path)
  }
  if (expected.size) throw new Error(pkg.name + ' 缺少发布文件 ' + [...expected].join(', '))
  console.log(pkg.name + '@' + packed.version, packed.files.map(file => file.path).join(', '))
}

function main() {
  const [, , task, arg] = process.argv
  if (!task || task === 'help') {
    console.log([
      'make <任务> [PKG=子目录名]  /  just <任务> [子目录名]',
      'install  安装依赖    list  列出子项目    build  构建    test  构建并测试',
      'dev / run  启动隔离的 DSH Web，默认 subagent-opencode',
      'files  预览 npm 文件清单    check  构建、测试并校验清单',
      'pack  打包到 .artifacts/    publish-dry-run  测试并预演 npm 发布',
      'publish  测试并发布到 npm（只接受一个明确指定的包）',
    ].join('\n'))
    return
  }
  const dev = task === 'dev' || task === 'run'
  const publish = task === 'publish' || task === 'publish-dry-run'
  const preview = task === 'files' || task === 'check'
  if (!dev && !publish && !preview && !['list', 'build', 'test', 'pack'].includes(task)) throw new Error('未知任务 ' + task)
  if (process.argv.length > 4) throw new Error('只接受一个包名。预演发布请用 publish-dry-run')
  const selector = arg || process.env.DSH_PKG || (dev ? 'subagent-opencode' : '')
  if (task === 'publish' && !selector) throw new Error('发布时请指定一个包，例如 make publish PKG=subagent-opencode')
  const workspace = pnpm(['-r', 'list', '--depth', '-1', '--json'], true)
  const packages = workspace.filter(pkg => !pkg.private && (!selector || pkg.name === selector || basename(pkg.path) === selector))
  if (!packages.length || (selector && packages.length !== 1)) throw new Error('请用 list 查看可用包名并精确指定一个包')
  if (task === 'list') {
    for (const pkg of packages) console.log(relative('.', pkg.path), pkg.name + '@' + pkg.version)
    return
  }
  const [pkg] = packages
  if (dev && !manifestOf(pkg).dsh) throw new Error('dev 仅支持 DSH 插件')
  const filters = packages.flatMap(p => ['--filter', p.name])
  const withDeps = packages.flatMap(p => ['--filter', p.name + '...'])
  pnpm(['--fail-if-no-match', ...withDeps, 'run', 'build'])
  if (task === 'build') return
  if (dev) {
    process.env.DSH_HOME = resolve('.artifacts', 'dsh', basename(pkg.path))
    pnpm(['exec', 'dsh', 'plugin', '--profile', 'web', 'add', 'link:' + pkg.path])
    pnpm(['exec', 'dsh', '--profile', 'web', '--no-open', '--port', '0'])
    return
  }
  if (task === 'test' || task === 'check' || publish) pnpm([...withDeps, 'run', 'test'])
  if (task === 'test') return
  const output = pnpm([...filters, 'pack', '--json', '--pack-destination', '.artifacts', ...(preview ? ['--dry-run'] : [])], true)
  const archives = [output].flat()
  for (const item of packages) {
    const archive = archives.find(a => a.name === item.name && a.version === item.version)
    if (!archive) throw new Error('未打包 ' + item.name)
    verify(item, archive)
    if (!preview) console.log(relative('.', archive.filename))
    if (publish) pnpm(['exec', 'npm', 'publish', archive.filename, '--access', 'public', ...(task === 'publish' ? [] : ['--dry-run'])])
  }
}

try { main() } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
