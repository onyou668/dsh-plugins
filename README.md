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

使用 Node.js 24 LTS 和 pnpm 11，在根目录运行以下命令。

~~~sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
~~~

构建完成后将 plugins/subagent-opencode 目录作为本地插件添加到 DSH。更多设置、升级限制与验证方法见[插件说明](plugins/subagent-opencode/README.md)。开发环境可以直接运行工作区脚本，使用插件时不需要保留整个仓库。npm 发布和 GitHub Release 是独立的交付步骤。
