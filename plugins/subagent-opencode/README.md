# OpenCode 委派插件

DSH 的主 Agent 通过 subagent_opencode 启动独立任务。插件随包提供本机 A2A 服务和 Web/H5 环境面板。目标为 DSH NEXT 0.3.0-rc.3 的外部子智能体接口与 OpenCode CLI 1.x。

在源码仓库的本目录运行 `make install` 和 `make dev`，或运行 `just install` 和 `just dev`，即可启动独立的 DSH Web 开发环境。也可以用 `make build` 构建后在已有 DSH 的插件管理器选择本目录并启用。

命令行程序和模型配置位于 Host。打开本插件详情，展开「OpenCode 委派」即可检测环境，无需先创建会话。已有会话也可从聊天输入区展开同一面板。委派时使用允许子智能体工具的预设。

## 试用

1. 在运行 DSH 的主机安装 OpenCode，配置模型并完成登录。在同一环境检查 opencode --version。Windows 支持 PATH 中的 opencode.exe 及 npm 全局安装的 opencode-ai/bin/opencode.exe。
2. 启用插件后开启新对话，输入「调用 subagent_opencode 阅读当前项目的 README，只分析不修改，返回三个要点」。主 Agent 收到子任务名称，工作结束后由 DSH 通知仍在线的父 Agent。中止请对该名称使用 interrupt_agent。
3. Host 检查工作目录和 CLI 后，为每次委派启动独立的回环 A2A 工作进程，使用随机令牌与端口。SendMessage 提交纯文本，SubscribeToTask 等待任务事件，GetTask 读取最终结果，CancelTask 中止执行。子进程通过标准输入将任务交给 opencode run --format json，不继承父会话历史，不开启 --auto。面板关闭不影响执行。插件停用会取消并等待已有委派退出。

任务使用当前工作目录、OpenCode 自身的模型与权限。共享目录中的文件可能被修改。首版没有工作树隔离、离线恢复、交互审批和远程 A2A 地址配置。需要授权时应在 Host 调整 OpenCode 配置。运行时不要求额外安装公共包。

## 检测和更新

Web/H5 中展开 OpenCode 委派会读取 Host 的程序路径、版本和当前插件的任务数。只有 owner 可以管理。点击「检查更新」查询 npm 的 opencode-ai 最新正式版。点击升级后还需确认。Host 会再次核对路径、本机版本和目标版本，调用 opencode upgrade 指定版本，再读回版本。跨主版本、委派忙碌、升级并发都会阻止升级。其他进程使用同一 OpenCode 的情况需要用户自行检查。

升级确认只对该插件最近一次成功检查有效，使用后失效。在其他标签页再次检查或检查失败时，原页面需要重新检查。更新插件时请同时重载 Host 和界面，以使用配套的确认流程。

dsh-go 原生界面在插件详情展示检测结果快照，升级使用网页版入口。插件本身的更新由 DSH 插件管理器负责。安装本地目录时，更新源码后重新构建并重载 Host 和页面。

## 可选配置

在 profile 的补丁中按 id 覆盖 onyou-subagent-opencode 的 config。executable 指定程序绝对路径，model 和 agent 省略时使用 OpenCode 默认值。timeoutMs 默认 1800000 毫秒，maxConcurrent 默认 3 个任务，另受 DSH 子智能体总数限制。

## 验证

在源码仓库的本目录执行 `make check` 或 `just check`。插件及其两个工作区依赖通过 lint 后才会构建、测试和校验清单。`make pack` 和 `just pack` 只打包插件。设置环境变量 TEST_OPENCODE=1 后测试还会运行本机 CLI，使用临时配置和本机模拟模型，不测试付费模型。原生面板可以用 dsh-go 仓库的 sdk/plugin-kit/bin/check.mjs 对构建后的插件目录执行 --load 校验。模拟测试未覆盖实际升级、真实设备或用户模型鉴权。
