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

- [Makefile](../Makefile) 和 [justfile](../justfile) 共用根目录的任务脚本。新包加入 pnpm workspace 后可用 `make list` 查看。根项目和 private 项目不参与发布。
- `make files` 构建后用 pnpm 预览并校验清单，`make pack` 生成独立压缩包。两者都检查缺失和意外包含的文件。`pnpm check` 同时运行测试和清单校验。只检查一个包时加 `PKG=子目录名`，just 的对应写法见[根 README](../README.md#本地开发)。
- `make publish-dry-run PKG=subagent-opencode` 运行构建、测试、打包、清单校验，再用 npm 对生成的压缩包预演发布。省略包名时预演全部公开包。核对版本与权限后，`make publish PKG=subagent-opencode` 重新走同一流程并上传该次校验过的压缩包。三个包的 publishConfig 指向 npm 官方 registry，访问级别为 public。命令不自动递增版本或创建 Git 标签。
- 构建依赖后验证受影响包。测试覆盖正常结果、失败和取消，协议或更新改动要验证前后版本与错误分支。使用临时目录安装打包产物，确认脱离工作区后仍能导入。
- UI 检查窄侧栏、手机、桌面、主题、触控及面板重开。原生清单用匹配版本的 dsh-go plugin-kit 检查。分别记录模拟与真机结果。
- 更新包说明、使用示例和兼容性边界。各包使用独立语义版本，发布前用 Changesets 记录影响和版本，检查依赖它的独立插件是否需要重新打包。Git 标签建议采用 包名@版本。npm、GitHub Release 只在明确要求发布时执行。
- 统一构建、脚手架、Playground、CI 和 Changesets 可随包规模逐步启用，已提供的命令以当前 package.json 为准。
