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

使用 Node.js 24 LTS 和 pnpm 11。在仓库根目录选用 GNU Make 或 just，两者共用 [scripts/repo.mjs](scripts/repo.mjs)。首次使用执行安装依赖，再运行所需任务。

| 操作 | Makefile | justfile |
| --- | --- | --- |
| 安装依赖 | `make install` | `just install` |
| 查看子项目 | `make list` | `just list` |
| 本地启动 DSH Web | `make dev` | `just dev` |
| 全部构建 | `make build` | `just build` |
| 构建并测试 | `make test` | `just test` |
| 构建、测试并检查发布清单 | `make check` | `just check` |
| 预览插件文件 | `make files PKG=subagent-opencode` | `just files subagent-opencode` |
| 打包全部公开项目 | `make pack` | `just pack` |
| 单独打包插件 | `make pack PKG=subagent-opencode` | `just pack subagent-opencode` |
| 单独打包公共库 | `make pack PKG=a2a-runner` | `just pack a2a-runner` |
| npm 发布预演 | `make publish-dry-run PKG=subagent-opencode` | `just publish-dry-run subagent-opencode` |
| 正式发布到 npm | `make publish PKG=subagent-opencode` | `just publish subagent-opencode` |

`dev` 和 `run` 等效，需要 PATH 上有 `dsh` 命令。默认构建并链接本地 OpenCode 插件，独立配置保存在 `.artifacts/dsh/subagent-opencode/`。打开终端打印的本机地址。修改源码后用 Ctrl+C 停止，再次运行即可重新构建。也可将构建后的插件目录添加到已有 DSH，详见[插件说明](plugins/subagent-opencode/README.md)。

项目可以用子目录名或完整 npm 包名选择。构建和测试会包含工作区依赖，打包只输出所选项目的 `.tgz` 到 `.artifacts/`。正式发布需要指定单个包并拥有 npm 对应 scope 的发布权限，详见[发布规范](docs/development.md#验证与发布)。

也可直接用 `pnpm install --frozen-lockfile`、`pnpm check` 和 `pnpm run repo pack subagent-opencode`。运行 `make help` 或 `just help` 查看命令。
