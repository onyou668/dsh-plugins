# 开发规范

## 开发前

完整阅读根 README、架构设计、本文和涉及包的说明。检查工作区与目标 Host 版本。按实际需求选择普通 npm 库、DSH 公共库、插件或开发工具。优先在已有模块内完成同一职责的改动。

## 包与依赖

- 采用 TypeScript、ESM 与 pnpm workspace。公开包有独立名称、版本、README、exports、files、构建和测试。通用库输出 JS 和声明文件，命令行与运行时入口分开。示例和仓库根设 private。
- 包间从公开入口引入，开发期使用 workspace:^。用 pnpm pack 检查发布内容，普通库保留正常运行依赖，保证发布后不引用本地路径或 workspace 协议。插件可打包内部依赖，宿主 React、Cordis 等共享实例由 DSH 提供。
- 发布范围由各子项目 package.json 的 `files` 逐文件指定。公共库列出运行时 JS 和类型声明，插件列出 Host、Client、Worker 和补丁等实际使用的文件。新增运行时文件时同步维护该清单。npm 自动包含 package.json、README 和适用的许可证。源码、测试、源码映射、构建工具和本地配置留在仓库。
- 不把密钥、机器路径、任务内容或生成产物写入版本库。外部程序参数单独传递，避免拼接 shell。升级需要用户明确操作，不能与本插件任务冲突。
- UI 按架构文档选择入口。Web 只通过 Host 执行业务操作，Native 在缺少桥时安全跳过。会话和配置按相应的授权范围隔离。

## 验证与发布

- 每个可独立发布到 npm 的子项目在自己的 package.json 旁提供 Makefile 和 justfile。根目录只提供 pnpm 工作区命令。新包可参考 [a2a-runner](../packages/a2a-runner/) 或 [OpenCode 插件](../plugins/subagent-opencode/)，复用 [任务脚本](../scripts/repo.mjs) 和 [just 公共命令](../scripts/package.just)。在子项目目录执行时自动选中当前包，根项目和 private 项目不参与发布。
- 每个包都提供 `lint` 脚本，使用共享的 [Oxlint 配置](../.oxlintrc.json) 检查源码、测试和构建脚本。错误和警告都会阻止后续操作。Make 和 just 在构建前先检查共享脚本、当前包及其工作区依赖。包内直接运行 build、test 和 prepack 也须校验本包的 lint。帮助、列出项目和安装依赖可在检查未通过时使用。
- 在包目录运行 `make files` 预览发布清单，`make pack` 生成独立压缩包。两者都检查缺失和意外包含的文件。`make check` 还会运行测试。just 对应命令见[根 README](../README.md#本地开发)。
- 在包目录运行 `make publish-dry-run` 依次检查 lint、构建、测试、打包、校验清单，再用 npm 对压缩包预演发布。核对版本与权限后，`make publish` 重新走同一流程并上传该次校验过的压缩包。三个包的 publishConfig 指向 npm 官方 registry，访问级别为 public。命令不自动递增版本或创建 Git 标签。
- 构建依赖后验证受影响包。测试覆盖正常结果、失败和取消，协议或更新改动要验证前后版本与错误分支。使用临时目录安装打包产物，确认脱离工作区后仍能导入。
- UI 检查窄侧栏、手机、桌面、主题、触控及面板重开。原生清单用匹配版本的 dsh-go plugin-kit 检查。分别记录模拟与真机结果。
- 更新包说明、使用示例和兼容性边界。各包使用独立语义版本，发布前用 Changesets 记录影响和版本，检查依赖它的独立插件是否需要重新打包。Git 标签建议采用 包名@版本。npm、GitHub Release 只在明确要求发布时执行。
- 统一构建、脚手架、Playground、CI 和 Changesets 可随包规模逐步启用，已提供的命令以当前 package.json 为准。
