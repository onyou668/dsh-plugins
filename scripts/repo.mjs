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
  const cwd = process.cwd()
  process.chdir(resolve(import.meta.dirname, '..'))
  const local = relative('.', cwd)
  if (!task || task === 'help') {
    console.log([
      local ? local + '    make <任务>  /  just <任务>' : 'pnpm run repo <任务> [子目录名或包名]',
      local ? 'install  安装工作区依赖' : 'list  查看可发布包',
      'lint  静态检查    build  构建    test  构建并测试',
      ...(local && !manifestOf({ path: cwd }).dsh ? [] : ['dev / run  启动隔离的 DSH Web']),
      'files  预览 npm 文件清单    check  构建、测试并校验清单',
      'pack  打包到仓库 .artifacts/    publish-dry-run  测试并预演 npm 发布',
      local ? 'publish  测试并发布当前包到 npm' : 'publish  仅发布一个明确指定的包',
    ].join('\n'))
    return
  }
  const dev = task === 'dev' || task === 'run'
  const publish = task === 'publish' || task === 'publish-dry-run'
  const preview = task === 'files' || task === 'check'
  if (!dev && !publish && !preview && !['list', 'lint', 'build', 'test', 'pack'].includes(task)) throw new Error('未知任务 ' + task)
  if (process.argv.length > 4) throw new Error('只接受一个包名。预演发布请用 publish-dry-run')
  if (local && arg) throw new Error('在子项目内执行时只能操作当前包')
  const selector = arg || (dev ? 'subagent-opencode' : '')
  if (task === 'publish' && !local && !selector) throw new Error('请在需要发布的子项目内执行 make publish 或 just publish')
  const workspace = pnpm(['-r', 'list', '--depth', '-1', '--json'], true)
  const packages = workspace.filter(pkg => !pkg.private && (local
    ? relative(cwd, pkg.path) === ''
    : !selector || pkg.name === selector || basename(pkg.path) === selector))
  if (!packages.length || ((local || selector) && packages.length !== 1)) throw new Error('请用 pnpm -w run repo list 查看可用包名')
  if (task === 'list') {
    for (const pkg of packages) console.log(relative('.', pkg.path), pkg.name + '@' + pkg.version)
    return
  }
  const [pkg] = packages
  if (dev && !manifestOf(pkg).dsh) throw new Error('dev 仅支持 DSH 插件')
  const filters = packages.flatMap(p => ['--filter', p.name])
  const withDeps = packages.flatMap(p => ['--filter', p.name + '...'])
  // Finish the entire dependency graph's lint pass before the first compiler runs.
  pnpm(['exec', 'oxlint', '--deny-warnings', 'scripts'])
  pnpm(['--fail-if-no-match', ...withDeps, 'run', 'lint'])
  if (task === 'lint') return
  pnpm([...withDeps, 'run', 'build'])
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
