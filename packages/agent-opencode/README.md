# @onyou668/agent-opencode

在源码仓库的本目录运行 `make check` 或 `just check`，依次执行 lint、构建、测试和清单校验。使用 `make pack` 或 `just pack` 单独打包本库。

Node.js ESM 库，可单独使用，不依赖 DSH。执行环境需要 OpenCode CLI 1.x 正式版及其模型配置。

~~~js
import { detect, checkUpdate, execute } from '@onyou668/agent-opencode'
const current = await detect() // 也可传可执行文件绝对路径
console.log(current.version, await checkUpdate(current))
const text = await execute(current.path, { cwd: process.cwd(), prompt: '概述项目', signal: AbortSignal.timeout(120000) })
~~~

检测只读本机。查询使用 npm 官方 opencode-ai/latest。upgrade 仅在调用方确认后执行指定的同主版本更新，调用方负责阻止并发操作。CLI 从标准输入读任务，按行解析 JSON 输出，不自动放行权限。执行目录和程序路径应来自可信配置。

可传入 detect(path, signal) 以取消正在进行的版本检测。若按 PATH 查找，传入 detect(undefined, signal)。
