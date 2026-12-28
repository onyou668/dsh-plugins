# dsh-plugins

为 DeepSeek Harness 开发独立插件，同时维护能被其他项目单独安装的 npm 包。一个子项目一个版本，用户可以只安装自己需要的插件。

**AI 参与开发前请先读 [AGENTS.md](AGENTS.md)，并完整阅读本页、[架构设计](docs/architecture.md) 和 [开发规范](docs/development.md)。**

## 首批项目

| 子项目 | 用途 |
| --- | --- |
| [OpenCode 委派插件](plugins/subagent-opencode/) | DSH 使用 subagent_opencode 委派任务，通过 Web/H5 检测和管理 Host 的 OpenCode |
| [agent-opencode](packages/agent-opencode/) | 独立调用本地 OpenCode CLI、检测和升级 |
| [a2a-runner](packages/a2a-runner/) | 将文本执行器作为 A2A 任务运行，提供本机服务和客户端 |

## 本地开发

使用 Node.js 24 LTS 和 pnpm 11。每个可发布包的目录里都有自己的 Makefile 和 justfile。进入目标包后任选一种工具，命令自动使用当前包，无需传包名。

~~~sh
cd plugins/subagent-opencode
just install
just dev
~~~

| 操作 | GNU Make | just |
| --- | --- | --- |
| 安装工作区依赖 | `make install` | `just install` |
| 查看当前包命令 | `make help` | `just help` |
| 静态检查 | `make lint` | `just lint` |
| 构建 | `make build` | `just build` |
| 构建并测试 | `make test` | `just test` |
| 本地运行 DSH 插件 | `make dev` | `just dev` |
| 预览 npm 文件清单 | `make files` | `just files` |
| 构建、测试并校验清单 | `make check` | `just check` |
| 打包当前包 | `make pack` | `just pack` |
| npm 发布预演 | `make publish-dry-run` | `just publish-dry-run` |
| 正式发布当前包 | `make publish` | `just publish` |

除了帮助和安装依赖，以上任务都会先用 Oxlint 检查当前包、工作区依赖和共享任务脚本。出现错误或警告时立即停止。构建和测试包含工作区依赖，打包和发布只处理当前包。压缩包保存在仓库的 `.artifacts/`，详见[发布规范](docs/development.md#验证与发布)。

OpenCode 插件的 `dev` 和 `run` 等效，需要 PATH 上有 `dsh` 命令。启动后打开终端打印的本机地址。独立配置保存在 `.artifacts/dsh/subagent-opencode/`。修改源码后按 Ctrl+C 停止，再次启动即可重新构建。两个公共库可通过 `test` 验证，无需启动 DSH。

在仓库根目录用 `pnpm install --frozen-lockfile` 安装依赖，用 `pnpm run repo list` 查看可发布项目。可用 `pnpm lint`、`pnpm build` 和 `pnpm check` 执行整个工作区的任务。
