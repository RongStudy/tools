# Forge 前端依赖审计

审计日期为 2026 年 11 月 30 日（北京时间）。基线为 `main` 的 `da48477796a206c2aff68f881e71504e57479733`。范围覆盖 Web、Chrome MV3 和嵌入 Web 产物的 Go 发行方式，依赖范围以 npm 清单和锁文件为准。候选版本通过 registry、上游发布说明、包入口和 peer 约束评估。第 6 节记录原审计基线、后续复测和候选版本待验收项。

## 1. 当前依赖清单与升级对照

锁文件为 v3，包含 **35 个直接依赖**及 **459 个依赖安装路径**（440 个不同包名，54 个可选路径）。现有 macOS `node_modules` 中核对了 409 个版本，均与锁一致。其余 50 个路径均标记为可选。应用直接调用、配置或类型消费的入口见下表，传递依赖的声明来源、锁定版本、稳定版本和处理建议见附录。

「最新稳定」采用 npm 已发布的最高正式三段 SemVer，排除 alpha、beta、RC 和 canary。「—」表示本次 npm 审计未标记该锁定版本。DOMPurify 发布说明另有安全修复，已在表中单独标出。跨版本风险为上游已知变化或 Forge 需要验证的具体行为。[npm registry](https://registry.npmjs.org/)

### 1.1 运行时依赖（16 个）

| 依赖 | package.json | 锁定 | 最新稳定 | 安全 | 建议目标和主要兼容风险 | Forge 调用位置 |
| --- | --- | --- | --- | --- | --- | --- |
| `@monaco-editor/react` | `4.7.0` | 4.7.0 | 4.7.0 | — | 保持 4.7.0。4.8 为 RC，现有 peer 已接受两个 Monaco 候选版本 | [runtime](../src/monaco/runtime.ts)，[Mermaid](../src/pages/MermaidRenderer.tsx)、[JSON](../src/pages/JsonFormatter.tsx)、[暂存区](../src/pages/ScratchPad.tsx)、[Lottie](../src/pages/LottiePlayer.tsx) 的 Editor 与 [DiffEditor](../src/pages/CodeDiff.tsx) |
| `diff` | `^5.2.2` | 5.2.2 | 9.0.0 | — | 暂留 5.2.2。跨四个大版本单独验证按行比较、忽略空白、换行和类型，9.0.0 仍导出 `diffTrimmedLines`，需要比对空白处理语义 | [CodeDiff](../src/pages/CodeDiff.tsx#L264) |
| `dompurify` | `^3.4.17` | 3.4.17 | 3.5.0 | npm 未标记，上游另有安全修复 | 第一批到 3.5.0。复验 HTML 消毒、URL、Markdown 导出和 Mermaid 的 DOM 处理 | [Markdown](../src/utils/markdownRenderer.ts#L121)，[Monaco override](../package.json)，Mermaid 也消费同一份 |
| `highlight.js` | `^11.12.0` | 11.12.0 | 11.12.0 | — | 保持。未来变更检查 `lib/common`、主题 CSS 子路径、已知语言和纯文本回退 | [Markdown](../src/utils/markdownRenderer.ts#L12) |
| `jsonc-parser` | `^3.3.1` | 3.3.1 | 3.3.1 | — | 保持。4.x 尚无稳定版，涉及注释、容错解析和编辑位置 | [JSON 解析和格式化](../src/utils/jsonText.ts#L2) |
| `jsqr` | `^1.4.0` | 1.4.0 | 1.4.0 | — | 保持。替换需核对 worker、反色、多尺寸和噪点样本 | [QR 解码 worker](../src/workers/qr.worker.ts#L1) |
| `katex` | `0.18.10` | 0.18.10 | 0.19.1 | — | Markdown 批次候选 0.18.11，先固定 0.18.10 验 Marked，随后单独验证严格模式、字体和导出。0.19 超出扩展 peer | [Markdown 样式和导出](../src/utils/markdownRenderer.ts#L14)，扩展实际排版，[Mermaid override](../package.json) |
| `lottie-web` | `^5.13.0` | 5.13.0 | 5.13.0 | — | 保持。未来验证 light player 入口和播放生命周期 | [LottiePlayer](../src/pages/LottiePlayer.tsx#L5) |
| `marked` | `^16.4.2` | 16.4.2 | 18.3.0 | — | 推荐独立升 18.3.0。v17 改列表 token，v18 改块尾空行和上游类型构建。预期与 Mermaid、Monaco 形成独立副本 | [私有 Marked 实例](../src/utils/markdownRenderer.ts#L43) |
| `marked-katex-extension` | `^5.1.13` | 5.1.13 | 5.1.13 | — | 保持。peer 支持 Marked 18 和 KaTeX 0.18，复验自定义 tokenizer 顺序、中文相邻定界符及本地类型桥接 | [扩展注册](../src/utils/markdownRenderer.ts#L45)、[声明](../src/types/marked-katex-extension.d.ts)、[TS paths](../tsconfig.json) |
| `mermaid` | `^11.17.2` | 11.17.2 | 12.4.0 | — | 生产暂留 11.17.2，12.4.0 单独验收。新默认布局、look、图表几何与 Safari 基线会影响现有文档 | [加载和主题](../src/pages/MermaidRenderer.tsx#L140)、[独立图表](../src/pages/MermaidRenderer.tsx#L256)、[Markdown 图块](../src/pages/MermaidRenderer.tsx#L354) |
| `monaco-editor` | `0.57.0` | 0.57.0 | 0.58.0 | — | 推荐独立升 0.58.0。编辑器浮层远程图片默认禁用，新增 diff 后端，须回归 ESM worker、语言服务和 DiffEditor | [runtime](../src/monaco/runtime.ts)、[内置语言服务](../src/monaco/languageServices.ts)、[模型](../src/hooks/useMonacoModels.ts)、[JSON schema](../src/monaco/jsonSchema.ts) |
| `qrcode` | `^1.5.4` | 1.5.4 | 1.5.4 | — | 保持。未来核对 Canvas/Data URL、纠错级别和下载 | [生成 QR](../src/utils/qrCode.ts#L1) |
| `react` | `^18.2.0` | 18.3.1 | 19.3.1 | — | 暂留 18.3.1。19 涉及 ref、错误报告、类型、StrictMode 和测试模拟，需与 DOM 和类型包同批 | [应用入口](../src/main.tsx)、页面、Hooks、主题和 i18n |
| `react-dom` | `^18.2.0` | 18.3.1 | 19.3.1 | — | 同 React。入口已用 `createRoot`，仍需检查 portals、焦点、Editor 挂卸和测试 `act` | [入口](../src/main.tsx)、[AppShell](../src/components/AppShell.tsx)、[保存对话框](../src/components/SaveFileDialog.tsx) 等 portals |
| `react-router-dom` | `^7.18.4` | 7.18.4 | 7.18.7 | — | 可单独到 7.18.7。验证 Web 子路径和 Chrome hash 跳转、刷新与深链 | [Web 路由](../src/platform/web.tsx)、[Chrome 路由](../src/platform/chrome.tsx)、[AppShell](../src/components/AppShell.tsx) |

### 1.2 开发与测试依赖（19 个）

| 依赖 | package.json | 锁定 | 最新稳定 | 安全 | 建议目标和主要兼容风险 | Forge 调用位置 |
| --- | --- | --- | --- | --- | --- | --- |
| `@eslint/js` | `^10.0.1` | 10.0.1 | 10.0.1 | — | 保持。peer 要求 ESLint 10 | [ESLint 配置](../eslint.config.js) |
| `@testing-library/jest-dom` | `^6.9.1` | 6.9.1 | 8.0.0 | — | Vitest 4 批次先保持。8.0.0 的 Vitest peer 为 5，可在 Vitest 5 稳定后单独检查 matcher 注册、类型和变更 | [测试 setup](../src/test/setup.ts#L3)、页面和组件断言 |
| `@testing-library/react` | `^16.3.2` | 16.3.3 | 16.3.3 | — | 保持。确认 `@testing-library/dom` peer 随锁解析，React 19 批次回归 `act` 和 Hook 测试 | [MermaidRenderer.test](../src/pages/MermaidRenderer.test.tsx)、[useMonacoModels.test](../src/hooks/__tests__/useMonacoModels.test.ts) 等 |
| `@testing-library/user-event` | `^14.6.1` | 14.6.8 | 14.6.13 | — | 可选 14.6.13。复验焦点、键盘序列和计时 | [SaveFileDialog.test](../src/components/SaveFileDialog.test.tsx)、[AppShell.test](../src/components/AppShell.test.tsx) |
| `@types/diff` | `^5.0.8` | 5.2.3 | 8.0.0 | — | 保持 5.2.3。8.0.0 已废弃，是自带类型的 diff 的占位包。迁移 diff 时再检查是否移除 | [CodeDiff](../src/pages/CodeDiff.tsx) 的 `diff` 类型 |
| `@types/node` | `^24.13.6` | 24.19.2 | 26.6.11 | — | 可选 24.19.4，跟随 Node 24。大版本类型可能允许当前 Node 没有的 API | [TS Node 配置](../tsconfig.node.json)、[Vite 配置](../vite.config.ts)、Vite/Vitest 类型 peer |
| `@types/qrcode` | `^1.5.6` | 1.5.6 | 1.5.6 | — | 保持。与 `qrcode` API 同步验证 | [QR 生成和测试](../src/utils/qrCode.ts) |
| `@types/react` | `^18.2.43` | 18.3.31 | 19.3.3 | — | 保持或单独更新 18.3.32，19.x 随 React 19。复验 refs、JSX、事件类型 | [应用 TS 配置](../tsconfig.json)、各 TSX 和 Hooks |
| `@types/react-dom` | `^18.2.17` | 18.3.7 | 19.3.0 | — | 保持 18.3.7。19.x 随 React 19 和 React 类型包同批 | [入口](../src/main.tsx)、使用 portals 的组件 |
| `@vitejs/plugin-react` | `^4.7.0` | 4.7.0 | 6.3.0 | — | Vite 7 期间保持 4.7.0。Vite 8 优先验证 5.2.0 过渡版本，6.3.0 另测 Oxc、Fast Refresh 和可选编译器 peers | [Vite 配置](../vite.config.ts#L4) |
| `eslint` | `^10.12.0` | 10.12.0 | 10.16.0 | 中，传递 | 第一批 10.16.0，更新 `minimatch` 范围，验证 glob 和 lint 规则 | [脚本](../package.json)、[配置](../eslint.config.js) |
| `eslint-plugin-react-hooks` | `^7.1.1` | 7.1.1 | 7.1.1 | — | 保持。peer 已支持 ESLint 10，规则升级需验证 Hooks 和现有告警基线 | [Hooks 规则](../eslint.config.js) |
| `eslint-plugin-react-refresh` | `^0.4.26` | 0.4.26 | 0.5.8 | — | 暂留。0.x 的 0.5 另验 `only-export-components` 和 ESLint 10 peer | [React Refresh 规则](../eslint.config.js) |
| `globals` | `^17.13.0` | 17.13.0 | 17.14.0 | — | 可选 17.14.0。复验浏览器全局识别和 lint | [ESLint languageOptions](../eslint.config.js) |
| `jsdom` | `^29.1.1` | 29.1.1 | 31.0.1 | 依赖树有高危 `undici` | 保持 29.1.1，先更锁内 `undici`。31 改 CSS、页面解析和原生 Canvas 后端，Node 24 要求至少 24.15 | [Vitest 环境](../vite.config.ts)、[测试 setup](../src/test/setup.ts) |
| `typescript` | `^5.2.2` | 5.9.3 | 7.0.2 | — | 暂留 5.9.3，6.0.3 可单独评估。7 更换编译器实现，超出现行 `typescript-eslint` peer | [构建脚本](../package.json)、[TS 配置](../tsconfig.json) |
| `typescript-eslint` | `^8.71.2` | 8.71.2 | 8.74.0 | 中，传递 | 第一批 8.74.0，更新 parser 子树的 `minimatch`；同步验证 TS peer 和 lint | [ESLint 配置](../eslint.config.js) |
| `vite` | `^7.3.7` | 7.3.7 | 8.4.0 | — | 可先升 7.3.8，再独立迁移 8.4.0。Rolldown、Oxc、CSS 和 CJS 互操作改变双目标构建 | [Vite 配置](../vite.config.ts)、[入口](../index.html)、worker 和 CSS 导入 |
| `vitest` | `^4.1.11` | 4.1.11 | 5.1.2 | 中，传递 | 第一批 4.1.12 修复 mocker。5.1.2 另验 mock 生命周期、异步断言和 jsdom 全局 | [Vite test 配置](../vite.config.ts)、[测试 setup](../src/test/setup.ts)、`*.test.*` |

`@mermaid-js/language-service-monaco` 未声明、未锁定、无稳定版，当前 Forge 风险栏不适用。Registry 的 `latest` 为 13.0.0-alpha.1，`v13-alpha` 为 13.0.0-alpha.4。仅保留为源码编辑辅助实验候选。[npm 包元数据](https://registry.npmjs.org/@mermaid-js%2flanguage-service-monaco)

## 2. 安全审计与修复优先级

在当前锁文件上执行 `npm audit --registry=https://registry.npmjs.org --json` 和 `npm audit --omit=dev --registry=https://registry.npmjs.org --json`。生产审计 **0**，完整审计 **12 个被标记的包名，1 高、11 中**。12 个包名包含上游公告的传递标记。三个底层包涉及 11 条公告，均在开发或测试依赖图中。结果为执行当日 npm 公告库快照。

| 底层包 | 当前版本与受影响路径 | 建议修复与校验 |
| --- | --- | --- |
| `undici` | 7.30.0，高，来自 `jsdom@29.1.1` 的 `^7.25.0`。公告涉及网络错误处理、资源限制、TLS、完整性和跨源缓存，升级标准以公告中的修复边界为准 | 最低 7.30.1，推荐同线 7.30.2。先更新锁内传递依赖，`npm ls undici --all` 和测试确认。Node 自带的 Undici 另由 Node 更新管理。[TLS](https://github.com/advisories/GHSA-2m5v-pch6-74hx) · [跨源缓存](https://github.com/advisories/GHSA-4w7w-5xrc-9h26) · [EventSource](https://github.com/advisories/GHSA-4qv8-2p9j-2685) · [SRI](https://github.com/advisories/GHSA-f72v-6w45-q472) · [编码](https://github.com/advisories/GHSA-xjj6-f33q-929c) · [TLS 重协商](https://github.com/advisories/GHSA-qrxm-fqhp-jwvm) · [WebSocket](https://github.com/advisories/GHSA-9fm3-97px-rjf6) · [解压拦截器](https://github.com/advisories/GHSA-55wc-3pg8-jfw6) |
| `minimatch` | 10.2.6，中，`eslint`、`@eslint/config-array` 和 `@typescript-eslint/typescript-estree` 均引用 10.x。公告修复起点 11.0.1 | 推荐 `eslint@10.16.0` 和 `typescript-eslint@8.74.0` 一起更新。前者与其 config-array 走 `^11.0.5`，后者的 typescript-estree 走 `^11.0.1`。重算锁后检查所有解析路径。单改 `minimatch` 锁版本会越出当前 parent 的声明范围。[GitHub 公告](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [ESLint 10.15.0 修复记录](https://github.com/eslint/eslint/releases/tag/v10.15.0) · [typescript-estree 8.74.0 元数据](https://registry.npmjs.org/@typescript-eslint%2ftypescript-estree/8.74.0) |
| `@vitest/mocker` | 4.1.11，中，`vitest` 受传递标记。公告集中于 Vitest 开发服务 mock 注册路径，Forge 常规脚本为一次性 jsdom 测试 | `vitest@4.1.12` 配套 `@vitest/mocker@4.1.12`。先关闭本批告警，Vitest 5 可以独立评估。[mock 注册公告](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) · [Windows 路径公告](https://github.com/advisories/GHSA-xp26-3454-mjgp) |
| `dompurify` | 3.4.17 未计入上述 12 项。3.5.0 发布说明包含 `SAFE_FOR_TEMPLATES`、`IN_PLACE`、自定义元素和 hook 等安全修复，并宣布结束 3.4.x | 推荐第一批更新 3.5.0。Forge Markdown 调用传入 `USE_PROFILES: { html: true }`，报告没有把上游修复等同为当前配置下已证实的漏洞。复验三处消费者及其 DOM 行为。[DOMPurify 3.5.0](https://github.com/cure53/DOMPurify/releases/tag/3.5.0) |

### 安全边界与锁文件

- Markdown 先经 Marked 扩展和 DOMPurify，再注入页面。Mermaid 独立图及内嵌图的 SVG 由 Mermaid 在 `securityLevel: 'strict'` 下生成，随后注入各自容器。Markdown 的 HTML 消毒发生在异步插入 SVG 之前。SVG、PNG 和 HTML 导出都要从实际生成结果验证，尤其是 `foreignObject`、URL 和用户图表配置。KaTeX 扩展仍使用默认的信任行为，Forge 只显式设了 `throwOnError`、`errorColor` 和 `nonStandard`。[Markdown 渲染](../src/utils/markdownRenderer.ts) · [图表及导出](../src/pages/MermaidRenderer.tsx) · [Mermaid 安全配置](https://mermaid.ai/open-source/config/schema-docs/config-properties-securitylevel.html)
- Monaco 上游 0.57.0 精确依赖 DOMPurify 3.4.15，Forge override 当前让它与根及 Mermaid 共用 3.4.17。0.58.0 上游精确依赖 3.4.17，升 DOMPurify 3.5.0 后仍由 override 统一。保留 KaTeX 0.18 时，Mermaid 12.4.0 自己的 `^0.18.0` 已接受目标版本，是否清理 KaTeX override 应等候选锁树确认。避免把根 Marked 18 强制覆盖到 Monaco 的 14 或 Mermaid 的 16。[清单](../package.json) · [锁文件](../package-lock.json)
- 锁定下载来源为 430 个 npm 官方 registry 路径及 29 个镜像路径。官方 `npm audit` 已以官方公告端点运行。升级后应复核新增下载来源、`integrity`、可选平台包和生命周期脚本。当前 `allowScripts` 显式允许 `esbuild@0.28.2`，拒绝 `fsevents`，npm 11.21.0 提示项目 `.npmrc` 的同类配置由清单字段覆盖。[锁文件](../package-lock.json) · [npm allowScripts](https://docs.npmjs.com/cli/v11/using-npm/config#allow-scripts)

## 3. Monaco、VS Code 与 Mermaid 的边界

### 3.1 VS Code 1.121 的 Mermaid Markdown Features 能否直接用于 Monaco

不能直接加载到 Forge 的 standalone Monaco。VS Code 1.121 将原 Marketplace 扩展并入内置的 **Mermaid Markdown Features**，为 Markdown 预览、Notebook Markdown 单元格和聊天提供 Mermaid 渲染。扩展清单依赖 VS Code 扩展宿主、`markdown.markdownItPlugins`、`markdown.previewScripts`、Notebook renderer 及 Webview 上下文。它声明的 Mermaid 为 `^11.15.0`，与 Mermaid 13 语言服务是两套实现。VS Code 的浏览器扩展入口依然依赖扩展宿主。Monaco 官方 FAQ 明确 standalone Monaco 无法直接运行 VS Code 扩展。[VS Code 1.121 发布说明](https://code.visualstudio.com/updates/v1_121#_mermaid-diagrams-in-markdown-preview-and-notebooks) · [扩展清单](https://github.com/microsoft/vscode/blob/1.121.0/extensions/mermaid-markdown-features/package.json) · [Monaco FAQ](https://github.com/microsoft/monaco-editor/blob/v0.58.0/README.md#faq)

### 3.2 Monaco 0.58 的 Markdown 能力

Monaco 0.58 提供 Markdown 源码语法定义，以及用于 hover、补全详情、参数提示、内联补全警告和编辑器消息的 Markdown 渲染。它没有 VS Code Workbench 的整页 Markdown 预览命令、Webview 或 Mermaid fenced block 渲染。0.58 的 `markdownImages.allowedOrigins` 控制的是编辑器内 Markdown 浮层的远程图片。Forge 右侧预览和 HTML 导出走自己的 Marked、DOMPurify 和 Mermaid 链路，不受该编辑器选项控制。[Monaco 0.58 更新日志](https://github.com/microsoft/monaco-editor/blob/v0.58.0/CHANGELOG.md) · [Forge Markdown 渲染](../src/utils/markdownRenderer.ts) · [Forge 预览组件](../src/pages/MermaidRenderer.tsx)

### 3.3 Mermaid 13 Monaco Language Service 对 Forge 的适用性

功能上适合后续源码编辑辅助试点。13.0.0-alpha.4 的适配器接受宿主传入的 Monaco namespace，提供 Monarch 初始着色、语义 token、markers、补全、hover、定义、引用、重命名和折叠。Monaco peer `>=0.50.0` 同时覆盖 0.57 和 0.58。另一个 peer 精确绑定 `@mermaid-js/language-service@13.0.0-alpha.4`，后者需要 alpha core 和相应 diagram 包。上游目前列出 flowchart、sequence、class、state、ER 的专用语言支持，其余使用通用特性。动态导入的可选 diagram peer 可能在 bundler 解析期失败，要单独验证完整依赖图、分块和离线加载。[Monaco 适配器 README](https://cdn.jsdelivr.net/npm/@mermaid-js/language-service-monaco@13.0.0-alpha.4/README.md) · [语言服务 README](https://cdn.jsdelivr.net/npm/@mermaid-js/language-service@13.0.0-alpha.4/README.md)

Forge 当前由 `registerMermaidLanguage` 注册着色和五个 snippet，并将独立 Mermaid 的渲染错误写为 Monaco marker。适配器试点应检查两个 provider 的注册和释放、marker 所有权、异步结果、文件标签切换和诊断定位，尤其要对照 v13 源码诊断与 v11/v12 渲染语法。用于 Markdown 模型中的 Mermaid 围栏的语义服务还需由宿主管理围栏提取、坐标映射和嵌入式诊断。适配器本身面向 Mermaid 文本模型，Markdown 内嵌预览仍由现有渲染器完成。[当前 Monarch 与补全](../src/monaco/mermaid.ts) · [渲染诊断](../src/pages/MermaidRenderer.tsx#L303)

### 3.4 Mermaid 13 Alpha 的生产判断

当前采用 **11.17.2 生产基线，12.4.0 迁移候选，13.0.0-alpha.4 实验版本**。13 的 `alpha` tag 指向 alpha.0，`v13-alpha` 指向 alpha.4，二者打包的 diagram 集合不同。alpha.4 已引入模块化 core 和 diagram 插件、实例及 preload/prepare API，并移除旧 `mermaidAPI` 对象。旧调用可以在候选声明中找到部分兼容形态，严格模式、默认图表集合、导出及布局仍需真实浏览器验证。等待正式版、稳定 peer 依赖树和 Forge 的浏览器验收后再考虑生产切换。[Mermaid registry](https://registry.npmjs.org/mermaid) · [13 Alpha 公共 API](https://cdn.jsdelivr.net/npm/mermaid@13.0.0-alpha.4/dist/index.d.ts)

### 3.5 更成熟的集成选择

| 方案 | 覆盖范围 | 对 Forge 的判断 |
| --- | --- | --- |
| 当前 Monaco Monarch + snippets + 渲染反馈 | 独立 Mermaid 源码有高亮、补全和解析错误反馈。Markdown、KaTeX、Mermaid 渲染和导出沿用现有模块 | **优先保留**。API 已在 Forge 使用，依赖少，能以稳定 renderer 的解析能力补强错误位置。 |
| Shiki TextMate grammar + `@shikijs/monaco@4.6.0` | 可提升语法着色的细度，支持按需加载 grammar；语义导航和预览仍由宿主提供 | 只有高亮缺口明确时才评估。需要检查与现有 Monaco 主题、token provider 的接管关系和额外资源体积。[Shiki Monaco](https://shiki.style/packages/monaco) · [Mermaid grammar](https://github.com/shikijs/textmate-grammars-themes/blob/main/packages/tm-grammars/grammars/mermaid.json) |
| CodinGame VS Code API 宿主及其 Mermaid Markdown Features 移植包 | 查到正式发布的 `@codingame/monaco-vscode-mermaid-markdown-features-default-extension@40.1.1`，依赖同版 VS Code API 宿主，并需配套 Markdown 预览环境 | 如果产品需要引入 VS Code Workbench 或扩展生态才值得评估。迁移会影响 Forge 的编辑器集成、扩展运行时、Webview、worker、包体积和 MV3 CSP，现有导出功能仍需接回。[移植包元数据](https://registry.npmjs.org/@codingame%2fmonaco-vscode-mermaid-markdown-features-default-extension/40.1.1) · [宿主项目](https://github.com/CodinGame/monaco-vscode-api) |
| Mermaid 13 Monaco adapter | 自动诊断、语义着色、导航和重命名等源码辅助 | 本次调查中尚无符合 Forge standalone Monaco、具备同等源码语义能力的稳定替换包。当前先保留 Forge 集成，语言服务 alpha 仅用于独立试验。[适配器](https://www.npmjs.com/package/@mermaid-js/language-service-monaco) |

## 4. 升级兼容性

| 迁移 | 已核对的上游兼容性 | Forge 的迁移成本和验收重点 |
| --- | --- | --- |
| Mermaid 11.17.2 → 12.4.0 | 仍可从 `mermaid` 导入，仍有 `initialize(config)` 和 `render(id, text): Promise<RenderResult>`。12 默认 ELK、`redux-color` 和 `neo`，影响 flowchart、state、class、ER、requirement 等图。旧 `defaultRenderer` 字段失效，需用 `layout`。ES2024、Safari ≥17.4、Node ≥22.12.0。 | **中至高**。Forge 已指定 light `default` / dark `dark`，兼容试验显式使用 `layout: 'dagre'` 和 `look: 'classic'`，并保留图表源码的配置语义。对照旧文档中的 `defaultRenderer`、显式 ELK、front matter、主题和 viewBox。检查 ESM ELK 分块体积与延迟、旧 Safari 目标、错误 marker 及下表真实导出。保持包名导入，避免引用 Vite 的模块词法扫描不兼容的 `dist/mermaid.esm.min.mjs`。[12.0.0 Breaking Changes](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.0.0) · [12.4.0](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.4.0) · [12.4.0 API](https://cdn.jsdelivr.net/npm/mermaid@12.4.0/dist/mermaidAPI.d.ts) |
| Marked 16.4.2 → 18.3.0 | 17 改列表文本、松散列表、checkbox token 和 listItem renderer。18 改部分块 token 尾部空行，上游类型构建升级至 TS 6，包的 Node 下限仍为 20。Forge 使用的私有 `Marked`、`use`、`renderer.code({ text, lang })` 仍为支持的入口。 | **中**。对照嵌套或松散任务列表、表格后空行、围栏前后空行和缩进、注释中的 Mermaid 箭头、未闭合注释、中文公式、纯文本回退、HTML 导出。检查 TS 5.9 能消费声明和本地扩展类型。根 Marked 改 18 后，Mermaid 11.17.2 和 12.4.0 的 `^16.3.0` 会保留 16，Monaco 0.57/0.58 保留 14.0.0。将副本清单和 Web/Chrome 产物尺寸作为验证项。[Marked 17](https://github.com/markedjs/marked/releases/tag/v17.0.0) · [Marked 18](https://github.com/markedjs/marked/releases/tag/v18.0.0) · [18.3.0](https://github.com/markedjs/marked/releases/tag/v18.3.0) · [扩展 API](https://marked.js.org/using_pro) |
| 扩展 5.1.13 + Marked 18.3.0 + KaTeX | 扩展 5.1.13 的 peer 为 `marked >=4 <19`、`katex >=0.16 <0.19`。KaTeX 0.18.10 和 0.18.11 均匹配，0.19.1 超出。0.18.11 起，缺失字体度量及 strict callback 的警告、返回值与错误行为调整。 | **低至中**。先用 0.18.10 验 Marked，再单独验证 0.18.11。确认 `nonStandard` 中文定界符、行内和块级公式、非法 TeX、KaTeX CSS/字体 URL、Markdown HTML 导出及 Mermaid 节点公式。保持 `tsconfig.json` 本地映射和私有 Marked 实例，等版本测试证据再评估调整。[扩展元数据](https://registry.npmjs.org/marked-katex-extension/5.1.13) · [KaTeX 0.18.11](https://github.com/KaTeX/KaTeX/releases/tag/v0.18.11) · [KaTeX 0.19 说明](https://github.com/KaTeX/KaTeX/releases/tag/v0.19.0) |
| Monaco 0.57.0 → 0.58.0 | 发布包保持 `exports` 形态。已检查 Forge 所用 `editor`、`register.all`、语言 `register` 和五个 worker 的实际发布路径。wrapper 4.7.0 接受 `monaco-editor >=0.25.0 <1`。0.58 改远程图片默认策略，新引入 `@vscode/diff@0.0.2-145`，并更新 DOMPurify。 | **低至中**。保留 wrapper 和本地 ESM loader，确认 Web 与 MV3 首次加载、编辑器 worker、CSS/HTML/JSON/TS 服务、schema、键盘命令、标签模型生命周期、DiffEditor、主题和 Mermaid marker。检查编辑器 Markdown 图片变化和 diff worker 产物。浏览器 smoke 仍为迁移门槛。[Monaco 0.58 更新日志](https://github.com/microsoft/monaco-editor/blob/v0.58.0/CHANGELOG.md) · [0.58.0 发布包](https://registry.npmjs.org/monaco-editor/0.58.0) · [Forge runtime](../src/monaco/runtime.ts) |
| Vite 7.3.7 → 8.4.0 | 7/8 都接受当前 Node 24。Vite 8 改用 Rolldown/Oxc，CSS 默认 Lightning CSS，CJS 默认导入规则变化，浏览器默认目标从 Chrome/Edge 107、Firefox 104、Safari 16.0 抬到 Chrome/Edge 111、Firefox 114、Safari 16.4。plugin-react 4.7.0 peer 不接收 Vite 8。 | **中**。优先配 `@vitejs/plugin-react@5.2.0`，其 peer 同时覆盖 7 和 8；6.3.0 另验 Oxc React 转换。配置简单，无自定义 esbuild 或手工 chunk 配置，关注 `generateBundle` 的后置插件、工具路由 HTML、CJS 包（如 qrcode/jsqr）、`?worker` 和 `?inline`、KaTeX CSS URLs、Mermaid 懒载、Chrome 相对路径与 MV3 CSP。核对原生 Rolldown 可选依赖和生命周期脚本，按实际依赖图复核旧 esbuild 白名单。[Vite 8 迁移指南](https://vite.dev/guide/migration) · [plugin-react 5.2.0](https://registry.npmjs.org/@vitejs%2fplugin-react/5.2.0) · [Vite 配置](../vite.config.ts) |
| Vitest 4.1.11 → 5.1.2 | 5.1.2 要求已有 Vite peer `^6.4.0 || ^7.0.0 || ^8.0.0`，Node 24 满足，jsdom peer 为可选 `*`。默认 `clearMocks`，hoistable mock 必须模块顶层，未等待的异步断言会失败，jsdom 的 `window`/`globalThis` 赋值行为变化。Vitest browser-mode 的 `toHaveTextContent` 改为严格相等，Forge 当前使用 jsdom 与 jest-dom。 | **中**。先升 4.1.12 消除风险。评估 5.1.2 时固定 Vite 和 jsdom，集中复验 `vi.mock`、测试 setup 中 storage/全局对象重定义、fake timers、mock 调用次数和异步断言。项目未配置 Browser Mode、coverage、UI 或多 project，相关迁移范围有限。[Vitest 5 迁移指南](https://vitest.dev/guide/migration) · [5.1.2 peer](https://registry.npmjs.org/vitest/5.1.2) · [Forge 测试 setup](../src/test/setup.ts) |

## 5. Node.js 24 与 peerDependencies

- **CI 已通过。** 同一提交的 GitHub Actions 使用 Node 24，Web 和 Chrome 的 `npm ci` 与构建步骤均通过，Go 二进制任务复用通过的 Web 产物。仓库当前测试脚本未列入该 CI job。锁文件 engines 对 24.22.3 全部匹配，对 24.0.0 有一个 Linux x64 可选开发依赖例外，`@napi-rs/lzma-linux-x64-gnu@1.5.1` 需要 24.12 及以上。后续验证使用当前 Node 24 LTS 补丁版本，评估 jsdom 31 时要求至少 24.15。[CI 运行](https://github.com/RongStudy/tools/actions/runs/44698391908) · [工作流](../.github/workflows/deploy.yml)
- **本地 Node 24.5.0 已通过 TypeScript、lint 和 Web/Chrome 双构建，测试存在一项基线失败。** Mermaid 与 Markdown 相关的 51 项测试通过。全量测试为 410/411，通过单文件运行复现 `src/i18n.test.tsx` 第 31 行语言回退异常。该断言在模拟 `window.localStorage.getItem` 抛错后仍收到 `zh`，预期为 `en`。同一锁定树在 Node 25.2.1 为 411/411。本地另一份 Node 24.22.3 随应用签名，TypeScript/lint 通过，构建和测试启动时被 macOS Team ID 签名校验拦在 Rollup 原生模块加载处。干净 Node 24 LTS 上的全量测试需在第一批开始前复验。[语言测试](../src/i18n.test.tsx#L29) · [测试 setup](../src/test/setup.ts)
- **当前本地依赖图无 npm peer 错误。** `npm ls --all --json` 无 `problems`。React/DOM 18.3.1 及两套 18.x 类型满足 wrapper、Testing Library 和 React Router。Testing Library 自动解析的 `@testing-library/dom@10.4.2` 同时满足组件测试和 user-event。当前 jsdom 的 `canvas` 为可选 peer，现有锁中没有安装该 peer，PNG 通过真实浏览器验证。
- **编译器和 linter 应分开迁移。** ESLint 10.16.0 匹配 `@eslint/js@10.0.1`、Hooks 7.1.1 及 typescript-eslint 8.74.0。typescript-eslint 8.74.0 的 TS peer 为 `>=4.8.4 <6.1.0`，兼容 5.9.3 和候选 6.0.3，排除 7.0.2。TS 6 有默认值和弃用变化，TS 7 是原生编译器迁移，应分别验证 CLI、类型推断和 lint 生态。[TypeScript 6](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/) · [TypeScript 7](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) · [typescript-eslint peer](https://registry.npmjs.org/typescript-eslint/8.74.0)
- **React 19 具备主要 peer 前提，收益和范围需单独评估。** React 19.3.1 与 React DOM 19.3.1 应同时更新，类型目标为 React 19.3.3 和 React DOM 19.3.0。现有 wrapper、Router 和 React Testing Library 接受 React 19，仍需验证 UI、渲染错误、ref 和挂卸行为。[React 19 迁移指南](https://react.dev/blog/2024/04/25/react-19-upgrade-guide)

## 6. Mermaid 实测与迁移验收

2026 年 11 月 30 日在基线提交 `da48477796a206c2aff68f881e71504e57479733` 上构建了 Web 和 Chrome 产物。本地 Node 25.2.1 的 42 个测试文件、411 个测试及双构建通过。Node 24 的双构建通过及 i18n 测试基线见第 5 节。现有 Mermaid 页面测试 mock 了 Mermaid 和 Monaco，真实 SVG、Canvas 和浏览器事件的结果来自 Chrome 158 Headless 对 Web 产物的 smoke。导出检查在浏览器下载入口捕获生成的 Blob，检查实际内容。Chrome 扩展构建已验证，当时尚未验证扩展环境的浏览器交互。

| 功能 | 11 月 30 日基线与后续复测结果 | 12.4.0 待验收项 |
| --- | --- | --- |
| 独立 Mermaid / Markdown Mermaid | 独立默认流程图与 Markdown 内嵌流程图生成真实 SVG。Markdown 同时生成 KaTeX 数学公式。页面测试另覆盖坏图隔离和切换标签丢弃异步结果 | 至少覆盖 flowchart、sequence、class、state、ER、mindmap、显式 ELK、中文、长标签、公式标签、多个 fenced block 与错误图。验证 YAML front matter 的手动 Mermaid 模式。自动识别器当前会把首行 `---` 的 Mermaid 文件识别成 Markdown，图表类型关键字列表也需对照 v12 新图类型。[自动识别源码](../src/utils/detectFormat.ts) |
| 深浅主题 | 通过设置切换默认流程图的深浅主题，真实 SVG 样式随之重渲染 | 比对 light/dark 的独立图和内嵌图，验证同时渲染多个图块、切换标签和快速切换主题时的配置作用域 |
| SVG 导出 | 默认示例生成 16,562 字节 SVG，可被浏览器 XML parser 正常解析，具备 `viewBox`，含 8 个 `foreignObject` | 在独立查看器打开导出文件，检查尺寸、命名空间、文本及主题。覆盖用户 front matter、长标签、箭头及图表级样式 |
| PNG 导出 | **历史基线。** `da48477` 上，默认示例经 Blob URL 解码后在 `canvas.toBlob` 抛出画布污染错误。禁用 HTML 标签的对照样例成功生成 600×154 PNG。`beb37e4` 将中间 SVG 改为 data URL 后，`73ef962` 的默认示例和对照样例均通过复测。 | 升级后复测两种标签模式，并验证深浅主题、外部图片、长图、2× 分辨率和错误提示。[PNG 实现](../src/utils/mermaidExport.ts) |
| 缩放和拖拽 | 独立图实测放大至 200%、复位至 100%，内嵌图实测放大至 300%。两种容器用真实鼠标事件向左拖动均滚动 55 px，内嵌图全屏和 Esc 退出通过 | 保持独立图 50–200%、内嵌图 50–300%。每档 25%。验证放大后的边界、鼠标捕获与取消、不同 `viewBox`、触屏原生滚动及全屏行为。[独立图拖动](../src/pages/MermaidRenderer.tsx#L574) · [内嵌图交互](../src/utils/mermaidBlockViewer.ts) |
| Markdown HTML 导出 | 已捕获 HTML Blob，确认含真实内嵌 SVG 和 KaTeX 内容 | 另在离线环境打开导出文件，确认 SVG、代码高亮和 KaTeX 字体样式、居中布局、多个图块和内容安全边界。[HTML 导出](../src/pages/MermaidRenderer.tsx#L650) |

### PNG 导出复测

2026 年 12 月 3 日，以提交 `73ef962f40ef9e64b7ae9650716c3170a4787f84` 的本地生产构建复测。默认流程图的 SVG 含 8 个 `foreignObject`。对照样例禁用 HTML 标签并使用中文节点。两个样例均通过实际下载检查，覆盖 macOS Chrome 158.0.8127.108、Edge 158.0.4370.45、WebKit 27.2、Colima 中的 Firefox 159.0，以及 Chromium 159.0.8154.6 加载的 MV3 扩展。检查了下载文件名、PNG 签名和与 SVG `viewBox` 对应的 2× 尺寸。默认样例在 Chromium 和 WebKit 中为 1414×447，在 Firefox 中为 1385×443。macOS Safari 27.2 另通过默认样例的 PNG Blob 和尺寸检查。

候选版本结论来自发布包的 API、exports、worker 路径、engines、peer 及上游迁移说明。候选组合尚需实际安装后的 TypeScript、npm 解析、双构建和浏览器回归，浏览器实测结果适用于上文记录的提交和样例。

## 7. 建议分批升级与验证命令

下面命令供确认后执行。每批单独比较锁文件、安装脚本变化和运行基线，并使用 Node 24 LTS 的当前补丁版本。第一批开始前用同一 Node/npm 组合跑一次当前锁，记录 i18n 已知失败是否复现。

| 批次 | 版本与范围 | 额外验收 |
| --- | --- | --- |
| 1A · 开发依赖安全修复 | ESLint 10.16.0、typescript-eslint 8.74.0、Vitest 4.1.12、锁内 undici 7.30.2。保留 jsdom 29.1.1、TS 5.9.3 和 Vite 7 | 运行完整 lint、测试及审计，按所有路径确认三个告警源已修复 |
| 1B · 消毒器 | DOMPurify 3.5.0。审核 Monaco override 和 Mermaid 解析结果 | Markdown 消毒测试、图表、主题和实际导出。确认 build 中实际解析的 DOMPurify 版本 |
| 2 · Markdown | Marked 18.3.0、保持扩展 5.1.13 与 KaTeX 0.18.10。Marked 通过后另行验 KaTeX 0.18.11 | Markdown/KaTeX/HTML 导出，检查多份 Marked 和字体资源 |
| 3 · Monaco | Monaco 0.58.0、wrapper 固定 4.7.0 | 本地 ESM worker、JSON schema、CSS/HTML/TS 服务、编辑器模型、DiffEditor、Markdown hover 和独立 Mermaid marker |
| 4 · Mermaid 稳定大版本 | 候选 12.4.0。依第 6 节解决 PNG 基线及核验图表布局、浏览器支持。若验收未通过，保持 11.17.2 | 图表集合、旧配置、布局、SVG/PNG/HTML、双主题、缩放、拖动、全屏、离线运行及 chunk 差异 |
| 5A · 构建 | 可先补 Vite 7.3.8，再评估 Vite 8.4.0 + plugin-react 5.2.0。Vitest 固定 4.1.12，等构建基线通过再评估 plugin-react 6.3.0 | Web 直链、扩展 unpacked 加载、Go 嵌入产物、worker、原生构建包、CSS/字体、MV3 CSP 和包体积 |
| 5B · 测试 | Vitest 5.1.2，保留 jsdom 29.1.1 和当前工作中的 Vite。随后再独立评估 jest-dom 8.0.0 或 jsdom 31.0.1 | 测试数、mock 次序、全局 storage、异步断言、Linux 和 macOS Node 24 结果 |
| 6 · 小版本维护 | 按需选择 Router 7.18.7、user-event 14.6.13、globals 17.14.0、Node 类型 24.19.4、React 18 类型 18.3.32 | 同版本策略更新后运行公共验证，按变动复验路由、键盘或 lint |

每批在确认更新后的干净工作区运行以下公共验证。审计退出码 1 表示仍有命中，按该批范围记录和核对。

```bash
node --version
npm --version
npm ci
npm ls --all
npm run lint
npm test
npm run build:web
npm run build:chrome
npm audit --registry=https://registry.npmjs.org
npm audit --omit=dev --registry=https://registry.npmjs.org
```

在公共验证基础上逐批运行以下命令。链接到的源码和第 6 节提供手工验证用例。

```bash
# 1A，确认开发树的修复版本
npm ls eslint @eslint/config-array typescript-eslint minimatch jsdom undici vitest @vitest/mocker --all

# 1B，确认实际消毒链与 Markdown 集成
npm ls dompurify monaco-editor mermaid --all
npm test -- src/utils/__tests__/markdownRenderer.test.ts src/pages/MermaidRenderer.test.tsx

# 2，比较 parser 与 KaTeX 实例
npm ls marked marked-katex-extension katex mermaid monaco-editor --all
npm test -- src/utils/__tests__/markdownRenderer.test.ts src/utils/__tests__/detectFormat.test.ts src/pages/MermaidRenderer.test.tsx

# 3，核对 Monaco 及 worker 的依赖
npm ls monaco-editor @monaco-editor/react @monaco-editor/loader @vscode/diff --all
npm test -- src/monaco src/hooks/__tests__/useMonacoModels.test.ts src/pages/JsonFormatter.test.tsx src/pages/CodeDiff.test.tsx src/pages/CodeDiff.files.test.tsx src/pages/MermaidRenderer.test.tsx

# 4，核对图表依赖，随后以真实浏览器逐项验收第 6 节
npm ls mermaid @mermaid-js/parser elkjs katex marked dompurify --all
npm test -- src/pages/MermaidRenderer.test.tsx src/utils/__tests__/markdownRenderer.test.ts src/utils/__tests__/mermaidBlockViewer.test.ts
npm run preview -- --mode web --host 127.0.0.1
# 访问 /tools/mermaid/，在 chrome://extensions 加载 dist/chrome 后另验扩展

# 5A，确认构建产物、Web 直链、扩展和 Go 嵌入
npm ls vite @vitejs/plugin-react rolldown esbuild --all
test -s dist/web/mermaid/index.html && test -s dist/chrome/manifest.json
find dist/web/assets dist/chrome/assets -name '*worker*'
npm run build:go
# 另启动 Web/Chrome 开发模式，验证改变组件时的 Fast Refresh
npm run dev
npm run dev:chrome

# 5B，核对测试运行时，再用公共 npm test 核对全量
npm ls vite vitest @vitest/mocker jsdom @testing-library/jest-dom --all
npm test -- src/pages/MermaidRenderer.test.tsx src/components/AppShell.test.tsx src/components/SaveFileDialog.test.tsx src/hooks/__tests__/useDraftPersistence.test.tsx

# 6，仅针对选中的例行升级
npm ls react-router-dom @testing-library/user-event globals @types/node @types/react
npm test -- src/App.test.tsx src/components/AppShell.test.tsx src/components/SaveFileDialog.test.tsx
```

## 8. 暂不升级的依赖

- **Mermaid 13 Alpha、Monaco 语言服务 Alpha。** 当前优先保留现有编辑辅助，等待正式包、稳定 peer 和代表性图表的诊断一致性。生产 Mermaid 仍以 11.17.2 为基线，直到 12.4.0 通过第 6 节。
- **KaTeX 0.19.1。** 扩展 peer 明确排除 `0.19`，Mermaid 12.4.0 也声明 `^0.18.0`。继续使用兼容的 0.18 系列，待上游支持后验证公式、字符度量和样式。
- **React 19 和相关类型、diff 9、TypeScript 7、jsdom 31。** 均有独立迁移范围。TypeScript 7 还受 ESLint peer 阻断，jsdom 现有高危项可通过更新其 undici 传递依赖处理。
- **jest-dom 8、plugin-react 6、Vitest 5。** 随对应测试和构建批次评估，先完成现有版本线的修复与独立验证。

## 附录 A · 传递依赖全量清单

下表涵盖主表以外的 424 个锁定路径。路径的 `›` 表示嵌套 `node_modules`。声明来源列给出实际解析到该路径的直接父依赖、peer 或可选声明。有多个父项时逐项列出。风险类型是相对已锁定 SemVer 的迁移范围，具体 API 变更随对应直接依赖查证。「随上游」表示通过父依赖升级，保留 lockfile 的依赖约束。

<details>
<summary>展开 424 个路径</summary>

| 安装路径 | lock 分类 | 锁定 | 最新稳定 | npm 安全 | 建议和迁移范围 | 父依赖与声明 |
| --- | --- | --- | --- | --- | --- | --- |
| `@adobe/css-tools` | 开发 | 4.5.0 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@testing-library/jest-dom` `^4.4.0` |
| `@antfu/install-pkg` | 运行 | 2.1.0 | 2.1.0 | — | 随上游 · 同版本 | `@iconify/utils` `^2.0.1` |
| `@asamuzakjp/css-color` | 开发 | 5.1.11 | 7.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `jsdom` `^5.1.11` |
| `@asamuzakjp/dom-selector` | 开发 | 7.1.1 | 10.0.8 | — | 随上游 · 跨主版本，存在范围阻断 | `jsdom` `^7.1.1` |
| `@asamuzakjp/generational-cache` | 开发 | 1.0.1 | 3.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `@asamuzakjp/css-color` `^1.0.1`<br>`@asamuzakjp/dom-selector` `^1.0.1` |
| `@asamuzakjp/nwsapi` | 开发 | 2.3.9 | 2.3.9 | — | 随上游 · 同版本 | `@asamuzakjp/dom-selector` `^2.3.9` |
| `@babel/code-frame` | 开发 | 7.29.7 | 8.0.6 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/template` `^7.29.7`<br>`@babel/traverse` `^7.29.7`<br>`@testing-library/dom` `^7.10.4` |
| `@babel/compat-data` | 开发 | 7.29.7 | 8.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/helper-compilation-targets` `^7.29.7` |
| `@babel/core` | 开发 | 7.29.7 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/helper-module-transforms` `^7.0.0` (peer)<br>`@babel/plugin-transform-react-jsx-self` `^7.0.0-0` (peer)<br>`@babel/plugin-transform-react-jsx-source` `^7.0.0-0` (peer)<br>`@vitejs/plugin-react` `^7.28.0`<br>`eslint-plugin-react-hooks` `^7.24.4` |
| `@babel/generator` | 开发 | 7.29.8 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/traverse` `^7.29.8` |
| `@babel/helper-compilation-targets` | 开发 | 7.29.7 | 8.0.7 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7` |
| `@babel/helper-globals` | 开发 | 7.29.7 | 8.0.6 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/traverse` `^7.29.7` |
| `@babel/helper-module-imports` | 开发 | 7.29.7 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/helper-module-transforms` `^7.29.7` |
| `@babel/helper-module-transforms` | 开发 | 7.29.7 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7` |
| `@babel/helper-plugin-utils` | 开发 | 7.29.7 | 8.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/plugin-transform-react-jsx-self` `^7.29.7`<br>`@babel/plugin-transform-react-jsx-source` `^7.29.7` |
| `@babel/helper-string-parser` | 开发 | 7.29.7 | 8.1.3 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/types` `^7.29.7` |
| `@babel/helper-validator-identifier` | 开发 | 7.29.7 | 8.0.6 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/code-frame` `^7.29.7`<br>`@babel/helper-module-transforms` `^7.29.7`<br>`@babel/types` `^7.29.7` |
| `@babel/helper-validator-option` | 开发 | 7.29.7 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/helper-compilation-targets` `^7.29.7` |
| `@babel/helpers` | 开发 | 7.29.10 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7` |
| `@babel/parser` | 开发 | 7.29.9 | 8.1.3 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/generator` `^7.29.8`<br>`@babel/template` `^7.29.7`<br>`@babel/traverse` `^7.29.9`<br>`@types/babel__core` `^7.20.7`<br>`@types/babel__template` `^7.1.0`<br>`eslint-plugin-react-hooks` `^7.24.4` |
| `@babel/plugin-transform-react-jsx-self` | 开发 | 7.29.7 | 7.29.7 | — | 随上游 · 同版本 | `@vitejs/plugin-react` `^7.27.1` |
| `@babel/plugin-transform-react-jsx-source` | 开发 | 7.29.7 | 7.29.7 | — | 随上游 · 同版本 | `@vitejs/plugin-react` `^7.27.1` |
| `@babel/runtime` | 开发 | 7.29.10 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@testing-library/dom` `^7.12.5`<br>`@testing-library/react` `^7.12.5` |
| `@babel/template` | 开发 | 7.29.7 | 8.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/helpers` `^7.29.7`<br>`@babel/traverse` `^7.29.7` |
| `@babel/traverse` | 开发 | 7.29.10 | 8.1.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/helper-module-imports` `^7.29.7`<br>`@babel/helper-module-transforms` `^7.29.7` |
| `@babel/types` | 开发 | 7.29.8 | 8.1.3 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^7.29.7`<br>`@babel/generator` `^7.29.8`<br>`@babel/helper-module-imports` `^7.29.7`<br>`@babel/helpers` `^7.29.8`<br>`@babel/parser` `^7.29.8`<br>`@babel/template` `^7.29.7`<br>`@babel/traverse` `^7.29.8`<br>`@types/babel__core` `^7.20.7`<br>`@types/babel__generator` `^7.0.0`<br>`@types/babel__template` `^7.0.0`<br>`@types/babel__traverse` `^7.28.2` |
| `@braintree/sanitize-url` | 运行 | 7.1.2 | 7.1.2 | — | 随上游 · 同版本 | `mermaid` `^7.1.2` |
| `@bramus/specificity` | 开发 | 2.4.3 | 2.4.5 | — | 随上游 · 补丁 | `jsdom` `^2.4.2` |
| `@cacheable/memory` | 开发 | 2.2.0 | 2.2.0 | — | 随上游 · 同版本 | `cacheable` `^2.2.0` |
| `@cacheable/utils` | 开发 | 2.5.0 | 2.5.0 | — | 随上游 · 同版本 | `@cacheable/memory` `^2.5.0`<br>`cacheable` `^2.5.0` |
| `@chevrotain/types` | 运行 | 11.1.2 | 13.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@mermaid-js/parser` `~11.1.2` |
| `@csstools/color-helpers` | 开发 | 6.1.2 | 6.1.3 | — | 随上游 · 补丁 | `@csstools/css-color-parser` `^6.1.2` |
| `@csstools/css-calc` | 开发 | 3.4.3 | 3.4.4 | — | 随上游 · 补丁 | `@asamuzakjp/css-color` `^3.2.0`<br>`@csstools/css-color-parser` `^3.4.3` |
| `@csstools/css-color-parser` | 开发 | 4.2.6 | 4.2.8 | — | 随上游 · 补丁 | `@asamuzakjp/css-color` `^4.1.0` |
| `@csstools/css-parser-algorithms` | 开发 | 4.0.2 | 4.0.3 | — | 随上游 · 补丁 | `@asamuzakjp/css-color` `^4.0.0`<br>`@csstools/css-calc` `^4.0.2` (peer)<br>`@csstools/css-color-parser` `^4.0.2` (peer) |
| `@csstools/css-syntax-patches-for-csstree` | 开发 | 1.1.15 | 1.1.17 | — | 随上游 · 补丁 | `jsdom` `^1.1.3` |
| `@csstools/css-tokenizer` | 开发 | 4.0.2 | 4.0.3 | — | 随上游 · 补丁 | `@asamuzakjp/css-color` `^4.0.0`<br>`@csstools/css-calc` `^4.0.2` (peer)<br>`@csstools/css-color-parser` `^4.0.2` (peer)<br>`@csstools/css-parser-algorithms` `^4.0.2` (peer) |
| `@esbuild/aix-ppc64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/android-arm` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/android-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/android-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/darwin-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/darwin-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/freebsd-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/freebsd-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-arm` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-ia32` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-loong64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-mips64el` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-ppc64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-riscv64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-s390x` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/linux-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/netbsd-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/netbsd-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/openbsd-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/openbsd-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/openharmony-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/sunos-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/win32-arm64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/win32-ia32` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@esbuild/win32-x64` | 开发可选 | 0.28.2 | 0.28.2 | — | 与父包和平台一起更新 · 同版本 | `esbuild` `0.28.2` (可选) |
| `@eslint-community/eslint-utils` | 开发 | 4.10.1 | 4.10.1 | — | 随上游 · 同版本 | `@typescript-eslint/utils` `^4.9.1`<br>`eslint` `^4.8.0` |
| `@eslint-community/eslint-utils › eslint-visitor-keys` | 开发 | 3.4.3 | 5.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `@eslint-community/eslint-utils` `^3.4.3` |
| `@eslint-community/regexpp` | 开发 | 4.12.2 | 4.12.4 | — | 随上游 · 补丁 | `@typescript-eslint/eslint-plugin` `^4.12.2`<br>`eslint` `^4.12.2` |
| `@eslint/config-array` | 开发 | 0.23.5 | 0.23.7 | 中 | 随第一批 lint 父包修复 · 补丁 | `eslint` `^0.23.5` |
| `@eslint/config-helpers` | 开发 | 0.7.0 | 0.7.0 | — | 随上游 · 同版本 | `eslint` `^0.7.0` |
| `@eslint/core` | 开发 | 1.2.1 | 1.2.1 | — | 随上游 · 同版本 | `@eslint/config-helpers` `^1.2.1`<br>`@eslint/plugin-kit` `^1.2.1`<br>`eslint` `^1.2.1` |
| `@eslint/object-schema` | 开发 | 3.0.5 | 3.0.5 | — | 随上游 · 同版本 | `@eslint/config-array` `^3.0.5` |
| `@eslint/plugin-kit` | 开发 | 0.7.3 | 0.7.3 | — | 随上游 · 同版本 | `eslint` `^0.7.3` |
| `@exodus/bytes` | 开发 | 1.16.0 | 1.16.0 | — | 随上游 · 同版本 | `html-encoding-sniffer` `^1.6.0`<br>`jsdom` `^1.15.0`<br>`whatwg-url` `^1.11.0` |
| `@humanfs/core` | 开发 | 0.19.2 | 0.20.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `@humanfs/node` `^0.19.2` |
| `@humanfs/node` | 开发 | 0.16.8 | 0.17.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `eslint` `^0.16.6` |
| `@humanfs/types` | 开发 | 0.15.0 | 0.16.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `@humanfs/core` `^0.15.0`<br>`@humanfs/node` `^0.15.0` |
| `@humanwhocodes/module-importer` | 开发 | 1.0.1 | 1.0.1 | — | 随上游 · 同版本 | `eslint` `^1.0.1` |
| `@humanwhocodes/retry` | 开发 | 0.4.3 | 0.4.3 | — | 随上游 · 同版本 | `@humanfs/node` `^0.4.0`<br>`eslint` `^0.4.2` |
| `@iconify/types` | 运行 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `@iconify/utils` `^2.0.0` |
| `@iconify/utils` | 运行 | 3.1.7 | 3.1.7 | — | 随上游 · 同版本 | `mermaid` `^3.0.2` |
| `@jridgewell/gen-mapping` | 开发 | 0.3.13 | 0.3.13 | — | 随上游 · 同版本 | `@babel/generator` `^0.3.12`<br>`@jridgewell/remapping` `^0.3.5` |
| `@jridgewell/remapping` | 开发 | 2.3.5 | 2.3.5 | — | 随上游 · 同版本 | `@babel/core` `^2.3.5` |
| `@jridgewell/resolve-uri` | 开发 | 3.1.2 | 3.1.3 | — | 随上游 · 补丁 | `@jridgewell/trace-mapping` `^3.1.0` |
| `@jridgewell/sourcemap-codec` | 开发 | 1.6.0 | 1.6.0 | — | 随上游 · 同版本 | `@jridgewell/gen-mapping` `^1.5.0`<br>`@jridgewell/trace-mapping` `^1.4.14`<br>`magic-string` `^1.5.5` |
| `@jridgewell/trace-mapping` | 开发 | 0.3.31 | 0.3.31 | — | 随上游 · 同版本 | `@babel/generator` `^0.3.28`<br>`@jridgewell/gen-mapping` `^0.3.24`<br>`@jridgewell/remapping` `^0.3.24` |
| `@keyv/bigmap` | 开发 | 1.3.1 | 6.1.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@cacheable/memory` `^1.3.1` |
| `@keyv/serialize` | 开发 | 1.1.1 | 1.1.1 | — | 随上游 · 同版本 | `keyv` `^1.1.1` |
| `@mermaid-js/parser` | 运行 | 1.2.1 | 2.0.1 | — | Mermaid 12 同批至 2.0.1，核对图表 parser · 跨主版本，存在范围阻断 | `mermaid` `^1.2.1` |
| `@monaco-editor/loader` | 运行 | 1.7.0 | 1.7.0 | — | 保留本地 Monaco namespace，随 wrapper · 同版本 | `@monaco-editor/react` `^1.5.0` |
| `@napi-rs/lzma-linux-x64-gnu` | 开发可选 | 1.5.1 | 1.5.3 | — | 与父包和平台一起更新 · 补丁，存在范围阻断 | `rollup` `1.5.1` (可选) |
| `@rolldown/pluginutils` | 开发 | 1.0.0-beta.27 | 1.1.1 | — | 随上游 · 锁定预发布，保留上游范围 | `@vitejs/plugin-react` `1.0.0-beta.27` |
| `@rollup/rollup-android-arm-eabi` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-android-arm64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-darwin-arm64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-darwin-x64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-freebsd-arm64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-freebsd-x64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-arm-gnueabihf` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-arm-musleabihf` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-arm64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-arm64-musl` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-loong64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-loong64-musl` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-ppc64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-ppc64-musl` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-riscv64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-riscv64-musl` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-s390x-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-x64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-linux-x64-musl` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-openbsd-x64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-openharmony-arm64` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-win32-arm64-msvc` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-win32-ia32-msvc` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-win32-x64-gnu` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@rollup/rollup-win32-x64-msvc` | 开发可选 | 4.64.7 | 4.69.1 | — | 与父包和平台一起更新 · 同主版本，检查行为，存在范围阻断 | `rollup` `4.64.7` (可选) |
| `@standard-schema/spec` | 开发 | 1.1.0 | 1.1.0 | — | 随上游 · 同版本 | `@vitest/expect` `^1.1.0` |
| `@testing-library/dom` | 开发 | 10.4.2 | 10.4.2 | — | 保持 peer，随测试工具复核 · 同版本 | `@testing-library/react` `^10.0.0` (peer)<br>`@testing-library/user-event` `>=7.21.4` (peer) |
| `@testing-library/jest-dom › dom-accessibility-api` | 开发 | 0.6.3 | 0.7.1 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `@testing-library/jest-dom` `^0.6.3` |
| `@types/aria-query` | 开发 | 5.0.4 | 5.0.4 | — | 随上游 · 同版本 | `@testing-library/dom` `^5.0.1` |
| `@types/babel__core` | 开发 | 7.20.5 | 7.20.5 | — | 随上游 · 同版本 | `@vitejs/plugin-react` `^7.20.5` |
| `@types/babel__generator` | 开发 | 7.27.0 | 7.27.0 | — | 随上游 · 同版本 | `@types/babel__core` `*` |
| `@types/babel__template` | 开发 | 7.4.4 | 7.4.4 | — | 随上游 · 同版本 | `@types/babel__core` `*` |
| `@types/babel__traverse` | 开发 | 7.28.0 | 7.28.0 | — | 随上游 · 同版本 | `@types/babel__core` `*` |
| `@types/chai` | 开发 | 5.2.3 | 5.2.3 | — | 随上游 · 同版本 | `@vitest/expect` `^5.2.2` |
| `@types/d3` | 运行 | 7.4.3 | 7.4.3 | — | 随上游 · 同版本 | `mermaid` `^7.4.3` |
| `@types/d3-array` | 运行 | 3.2.2 | 3.2.2 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-contour` `*` |
| `@types/d3-axis` | 运行 | 3.0.6 | 3.0.6 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-brush` | 运行 | 3.0.6 | 3.0.6 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-chord` | 运行 | 3.0.6 | 3.0.6 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-color` | 运行 | 3.1.3 | 3.1.3 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-interpolate` `*` |
| `@types/d3-contour` | 运行 | 3.0.6 | 3.0.6 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-delaunay` | 运行 | 6.0.4 | 6.0.4 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-dispatch` | 运行 | 3.0.7 | 3.0.7 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-drag` | 运行 | 3.0.7 | 3.0.7 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-dsv` | 运行 | 3.0.7 | 3.0.7 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-fetch` `*` |
| `@types/d3-ease` | 运行 | 3.0.2 | 3.0.2 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-fetch` | 运行 | 3.0.7 | 3.0.7 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-force` | 运行 | 3.0.10 | 3.0.10 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-format` | 运行 | 3.0.4 | 3.0.4 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-geo` | 运行 | 3.1.1 | 3.1.1 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-hierarchy` | 运行 | 3.1.7 | 3.1.7 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-interpolate` | 运行 | 3.0.4 | 3.0.4 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-zoom` `*` |
| `@types/d3-path` | 运行 | 3.1.1 | 3.1.1 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-shape` `*` |
| `@types/d3-polygon` | 运行 | 3.0.2 | 3.0.2 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-quadtree` | 运行 | 3.0.6 | 3.0.6 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-random` | 运行 | 3.0.4 | 3.0.4 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-scale` | 运行 | 4.0.9 | 4.0.9 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-scale-chromatic` | 运行 | 3.1.0 | 3.1.0 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-selection` | 运行 | 3.0.12 | 3.0.13 | — | 随上游 · 补丁 | `@types/d3` `*`<br>`@types/d3-axis` `*`<br>`@types/d3-brush` `*`<br>`@types/d3-drag` `*`<br>`@types/d3-transition` `*`<br>`@types/d3-zoom` `*` |
| `@types/d3-shape` | 运行 | 3.2.0 | 3.2.0 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-time` | 运行 | 3.0.4 | 3.0.4 | — | 随上游 · 同版本 | `@types/d3` `*`<br>`@types/d3-scale` `*` |
| `@types/d3-time-format` | 运行 | 4.0.3 | 4.0.3 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-timer` | 运行 | 3.0.2 | 3.0.2 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-transition` | 运行 | 3.0.9 | 3.0.9 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/d3-zoom` | 运行 | 3.0.9 | 3.0.9 | — | 随上游 · 同版本 | `@types/d3` `*` |
| `@types/deep-eql` | 开发 | 4.0.2 | 4.0.2 | — | 随上游 · 同版本 | `@types/chai` `*` |
| `@types/esrecurse` | 开发 | 4.3.1 | 4.3.1 | — | 随上游 · 同版本 | `eslint-scope` `^4.3.1` |
| `@types/estree` | 开发 | 1.0.9 | 1.0.11 | — | 随上游 · 补丁，存在范围阻断 | `eslint` `^1.0.6`<br>`eslint-scope` `^1.0.8`<br>`estree-walker` `^1.0.0`<br>`rollup` `1.0.9` |
| `@types/geojson` | 运行 | 7946.0.16 | 7946.0.16 | — | 随上游 · 同版本 | `@types/d3-contour` `*`<br>`@types/d3-geo` `*` |
| `@types/json-schema` | 开发 | 7.0.15 | 7.0.15 | — | 随上游 · 同版本 | `@eslint/core` `^7.0.15` |
| `@types/prop-types` | 开发 | 15.7.15 | 15.7.15 | — | 随上游 · 同版本 | `@types/react` `*` |
| `@types/trusted-types` | 运行可选 | 2.0.7 | 2.0.7 | — | 随上游 · 同版本 | `dompurify` `^2.0.7` (可选) |
| `@typescript-eslint/eslint-plugin` | 开发 | 8.71.2 | 8.74.0 | 中 | 随第一批 lint 父包修复 · 同主版本，检查行为，存在范围阻断 | `typescript-eslint` `8.71.2` |
| `@typescript-eslint/eslint-plugin › ignore` | 开发 | 7.0.12 | 7.0.17 | — | 随上游 · 补丁 | `@typescript-eslint/eslint-plugin` `^7.0.5` |
| `@typescript-eslint/parser` | 开发 | 8.71.2 | 8.74.0 | 中 | 随第一批 lint 父包修复 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/eslint-plugin` `^8.71.2` (peer)<br>`typescript-eslint` `8.71.2` |
| `@typescript-eslint/project-service` | 开发 | 8.71.2 | 8.74.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/typescript-estree` `8.71.2` |
| `@typescript-eslint/scope-manager` | 开发 | 8.71.2 | 8.74.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/eslint-plugin` `8.71.2`<br>`@typescript-eslint/parser` `8.71.2`<br>`@typescript-eslint/utils` `8.71.2` |
| `@typescript-eslint/tsconfig-utils` | 开发 | 8.71.2 | 8.74.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/project-service` `^8.71.2`<br>`@typescript-eslint/typescript-estree` `8.71.2` |
| `@typescript-eslint/type-utils` | 开发 | 8.71.2 | 8.74.0 | 中 | 随第一批 lint 父包修复 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/eslint-plugin` `8.71.2` |
| `@typescript-eslint/types` | 开发 | 8.71.2 | 8.74.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/parser` `8.71.2`<br>`@typescript-eslint/project-service` `^8.71.2`<br>`@typescript-eslint/scope-manager` `8.71.2`<br>`@typescript-eslint/type-utils` `8.71.2`<br>`@typescript-eslint/typescript-estree` `8.71.2`<br>`@typescript-eslint/utils` `8.71.2`<br>`@typescript-eslint/visitor-keys` `8.71.2` |
| `@typescript-eslint/typescript-estree` | 开发 | 8.71.2 | 8.74.0 | 中 | 随第一批 lint 父包修复 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/parser` `8.71.2`<br>`@typescript-eslint/type-utils` `8.71.2`<br>`@typescript-eslint/utils` `8.71.2`<br>`typescript-eslint` `8.71.2` |
| `@typescript-eslint/typescript-estree › semver` | 开发 | 7.8.5 | 7.8.6 | — | 随上游 · 补丁 | `@typescript-eslint/typescript-estree` `^7.7.3` |
| `@typescript-eslint/utils` | 开发 | 8.71.2 | 8.74.0 | 中 | 随第一批 lint 父包修复 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/eslint-plugin` `8.71.2`<br>`@typescript-eslint/type-utils` `8.71.2`<br>`typescript-eslint` `8.71.2` |
| `@typescript-eslint/visitor-keys` | 开发 | 8.71.2 | 8.74.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `@typescript-eslint/eslint-plugin` `8.71.2`<br>`@typescript-eslint/parser` `8.71.2`<br>`@typescript-eslint/scope-manager` `8.71.2`<br>`@typescript-eslint/typescript-estree` `8.71.2` |
| `@upsetjs/venn.js` | 运行 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `mermaid` `^2.0.0` |
| `@vitest/expect` | 开发 | 4.1.11 | 5.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `4.1.11` |
| `@vitest/mocker` | 开发 | 4.1.11 | 5.1.2 | 中 | 随 Vitest 到 4.1.12，见第 2 节 · 跨主版本，存在范围阻断 | `vitest` `4.1.11` |
| `@vitest/pretty-format` | 开发 | 4.1.11 | 5.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@vitest/snapshot` `4.1.11`<br>`@vitest/utils` `4.1.11`<br>`vitest` `4.1.11` |
| `@vitest/runner` | 开发 | 4.1.11 | 4.1.12 | — | 随上游 · 补丁，存在范围阻断 | `vitest` `4.1.11` |
| `@vitest/snapshot` | 开发 | 4.1.11 | 5.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `4.1.11` |
| `@vitest/spy` | 开发 | 4.1.11 | 5.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@vitest/expect` `4.1.11`<br>`@vitest/mocker` `4.1.11`<br>`vitest` `4.1.11` |
| `@vitest/utils` | 开发 | 4.1.11 | 5.1.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@vitest/expect` `4.1.11`<br>`@vitest/runner` `4.1.11`<br>`@vitest/snapshot` `4.1.11`<br>`vitest` `4.1.11` |
| `acorn` | 开发 | 8.19.0 | 8.19.0 | — | 随上游 · 同版本 | `acorn-jsx` `^6.0.0 \|\| ^7.0.0 \|\| ^8.0.0` (peer)<br>`espree` `^8.16.0` |
| `acorn-jsx` | 开发 | 5.3.2 | 5.3.2 | — | 随上游 · 同版本 | `espree` `^5.3.2` |
| `ajv` | 开发 | 6.15.0 | 8.20.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^6.14.0` |
| `ansi-regex` | 运行 | 5.0.1 | 6.6.0 | — | 随上游 · 跨主版本，存在范围阻断 | `pretty-format` `^5.0.1`<br>`strip-ansi` `^5.0.1` |
| `ansi-styles` | 开发 | 5.2.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `pretty-format` `^5.0.0` |
| `aria-query` | 开发 | 5.3.0 | 5.3.2 | — | 随上游 · 补丁，存在范围阻断 | `@testing-library/dom` `5.3.0`<br>`@testing-library/jest-dom` `^5.0.0` |
| `assertion-error` | 开发 | 2.0.1 | 2.0.1 | — | 随上游 · 同版本 | `@types/chai` `^2.0.1` |
| `balanced-match` | 开发 | 4.0.4 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `brace-expansion` `^4.0.2` |
| `baseline-browser-mapping` | 开发 | 2.11.28 | 2.11.41 | — | 随上游 · 补丁 | `browserslist` `^2.11.26` |
| `bidi-js` | 开发 | 1.1.0 | 1.1.0 | — | 随上游 · 同版本 | `@asamuzakjp/dom-selector` `^1.0.3` |
| `brace-expansion` | 开发 | 5.0.12 | 5.1.2 | — | 随上游 · 同主版本，检查行为 | `minimatch` `^5.0.8` |
| `browserslist` | 开发 | 4.29.3 | 4.29.6 | — | 随上游 · 补丁 | `@babel/helper-compilation-targets` `^4.24.0`<br>`update-browserslist-db` `>= 4.21.0` (peer) |
| `cacheable` | 开发 | 2.5.0 | 2.5.0 | — | 随上游 · 同版本 | `flat-cache` `^2.5.0` |
| `camelcase` | 运行 | 5.3.1 | 10.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs-parser` `^5.0.0` |
| `caniuse-lite` | 开发 | 1.0.30001816 | 1.0.30001829 | — | 随上游 · 补丁 | `browserslist` `^1.0.30001813` |
| `chai` | 开发 | 6.3.0 | 6.3.0 | — | 随上游 · 同版本 | `@vitest/expect` `^6.2.2` |
| `cliui` | 运行 | 6.0.0 | 9.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs` `^6.0.0` |
| `color-convert` | 运行 | 2.0.1 | 3.1.3 | — | 随上游 · 跨主版本，存在范围阻断 | `wrap-ansi › ansi-styles` `^2.0.1` |
| `color-name` | 运行 | 1.1.4 | 2.1.1 | — | 随上游 · 跨主版本，存在范围阻断 | `color-convert` `~1.1.4` |
| `commander` | 运行 | 15.0.0 | 15.1.0 | — | 随上游 · 同主版本，检查行为 | `katex` `^15.0.0` |
| `convert-source-map` | 开发 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `@babel/core` `^2.0.0`<br>`@vitest/utils` `^2.0.0` |
| `cookie` | 运行 | 1.1.1 | 2.0.2 | — | 随上游 · 跨主版本，存在范围阻断 | `react-router` `^1.0.1` |
| `cose-base` | 运行 | 1.0.3 | 2.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `cytoscape-cose-bilkent` `^1.0.0` |
| `cross-spawn` | 开发 | 7.0.6 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^7.0.6` |
| `css-tree` | 开发 | 3.2.1 | 3.2.1 | — | 随上游 · 同版本 | `@asamuzakjp/dom-selector` `^3.2.1`<br>`@bramus/specificity` `^3.2.1`<br>`@csstools/css-syntax-patches-for-csstree` `^3.2.1` (可选 peer)<br>`jsdom` `^3.2.1` |
| `css.escape` | 开发 | 1.5.1 | 1.5.1 | — | 随上游 · 同版本 | `@testing-library/jest-dom` `^1.5.1` |
| `csstype` | 开发 | 3.2.3 | 3.2.4 | — | 随上游 · 补丁 | `@types/react` `^3.2.2` |
| `cytoscape` | 运行 | 3.34.3 | 3.35.0 | — | 随上游 · 同主版本，检查行为 | `cytoscape-cose-bilkent` `^3.2.0` (peer)<br>`cytoscape-fcose` `^3.2.0` (peer)<br>`mermaid` `^3.34.0` |
| `cytoscape-cose-bilkent` | 运行 | 4.1.0 | 4.1.0 | — | 随上游 · 同版本 | `mermaid` `^4.1.0` |
| `cytoscape-fcose` | 运行 | 2.2.0 | 2.2.0 | — | 随上游 · 同版本 | `mermaid` `^2.2.0` |
| `cytoscape-fcose › cose-base` | 运行 | 2.2.0 | 2.2.0 | — | 随上游 · 同版本 | `cytoscape-fcose` `^2.2.0` |
| `cytoscape-fcose › layout-base` | 运行 | 2.0.1 | 2.0.1 | — | 随上游 · 同版本 | `cytoscape-fcose › cose-base` `^2.0.0` |
| `d3` | 运行 | 7.9.0 | 7.9.2 | — | 随上游 · 补丁 | `dagre-d3-es` `^7.9.0`<br>`mermaid` `^7.9.0` |
| `d3-array` | 运行 | 3.2.4 | 3.2.5 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-contour` `^3.2.0`<br>`d3-geo` `2.5.0 - 3`<br>`d3-scale` `2.10.0 - 3`<br>`d3-time` `2 - 3` |
| `d3-axis` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-brush` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-chord` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-color` | 运行 | 3.1.0 | 3.1.1 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-interpolate` `1 - 3`<br>`d3-scale-chromatic` `1 - 3`<br>`d3-transition` `1 - 3` |
| `d3-contour` | 运行 | 4.0.2 | 4.0.3 | — | 随上游 · 补丁 | `d3` `4` |
| `d3-delaunay` | 运行 | 6.0.4 | 6.0.6 | — | 随上游 · 补丁 | `d3` `6` |
| `d3-dispatch` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-brush` `1 - 3`<br>`d3-drag` `1 - 3`<br>`d3-force` `1 - 3`<br>`d3-transition` `1 - 3`<br>`d3-zoom` `1 - 3` |
| `d3-drag` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-brush` `2 - 3`<br>`d3-zoom` `2 - 3` |
| `d3-dsv` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-fetch` `1 - 3` |
| `d3-dsv › commander` | 运行 | 7.2.0 | 15.1.0 | — | 随上游 · 跨主版本，存在范围阻断 | `d3-dsv` `7` |
| `d3-ease` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-transition` `1 - 3` |
| `d3-fetch` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-force` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-format` | 运行 | 3.1.2 | 3.1.3 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-scale` `1 - 3` |
| `d3-geo` | 运行 | 3.1.1 | 3.1.2 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-hierarchy` | 运行 | 3.1.2 | 3.1.3 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-interpolate` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-brush` `1 - 3`<br>`d3-scale` `1.2.0 - 3`<br>`d3-scale-chromatic` `1 - 3`<br>`d3-transition` `1 - 3`<br>`d3-zoom` `1 - 3` |
| `d3-path` | 运行 | 3.1.0 | 3.1.1 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-chord` `1 - 3`<br>`d3-shape` `^3.1.0` |
| `d3-polygon` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-quadtree` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-force` `1 - 3` |
| `d3-random` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-sankey` | 运行 | 0.12.3 | 0.12.3 | — | 随上游 · 同版本 | `mermaid` `^0.12.3` |
| `d3-sankey › d3-array` | 运行 | 2.12.1 | 3.2.5 | — | 随上游 · 跨主版本，存在范围阻断 | `d3-sankey` `1 - 2` |
| `d3-sankey › d3-path` | 运行 | 1.0.9 | 3.1.1 | — | 随上游 · 跨主版本，存在范围阻断 | `d3-sankey › d3-shape` `1` |
| `d3-sankey › d3-shape` | 运行 | 1.3.7 | 3.2.1 | — | 随上游 · 跨主版本，存在范围阻断 | `d3-sankey` `^1.2.0` |
| `d3-sankey › internmap` | 运行 | 1.0.1 | 2.0.3 | — | 随上游 · 跨主版本，存在范围阻断 | `d3-sankey › d3-array` `^1.0.0` |
| `d3-scale` | 运行 | 4.0.2 | 4.0.3 | — | 随上游 · 补丁 | `d3` `4` |
| `d3-scale-chromatic` | 运行 | 3.1.0 | 3.1.1 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-selection` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `@upsetjs/venn.js` `^3.0.0` (可选)<br>`d3` `3`<br>`d3-brush` `3`<br>`d3-drag` `3`<br>`d3-transition` `2 - 3` (peer)<br>`d3-zoom` `2 - 3` |
| `d3-shape` | 运行 | 3.2.0 | 3.2.1 | — | 随上游 · 补丁 | `d3` `3` |
| `d3-time` | 运行 | 3.1.0 | 3.1.1 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-scale` `2.1.1 - 3`<br>`d3-time-format` `1 - 3` |
| `d3-time-format` | 运行 | 4.1.0 | 4.1.1 | — | 随上游 · 补丁 | `d3` `4`<br>`d3-scale` `2 - 4` |
| `d3-timer` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `d3` `3`<br>`d3-force` `1 - 3`<br>`d3-transition` `1 - 3` |
| `d3-transition` | 运行 | 3.0.1 | 3.0.2 | — | 随上游 · 补丁 | `@upsetjs/venn.js` `^3.0.1` (可选)<br>`d3` `3`<br>`d3-brush` `3`<br>`d3-zoom` `2 - 3` |
| `d3-zoom` | 运行 | 3.0.0 | 3.0.1 | — | 随上游 · 补丁 | `d3` `3` |
| `dagre-d3-es` | 运行 | 7.0.14 | 7.1.0 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `mermaid` `7.0.14` |
| `data-urls` | 开发 | 7.0.0 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `jsdom` `^7.0.0` |
| `dayjs` | 运行 | 1.11.23 | 1.11.23 | — | 随上游 · 同版本 | `mermaid` `^1.11.21` |
| `debug` | 开发 | 4.4.3 | 4.4.3 | — | 随上游 · 同版本 | `@babel/core` `^4.1.0`<br>`@babel/traverse` `^4.3.1`<br>`@eslint/config-array` `^4.3.1`<br>`@typescript-eslint/parser` `^4.4.3`<br>`@typescript-eslint/project-service` `^4.4.3`<br>`@typescript-eslint/type-utils` `^4.4.3`<br>`@typescript-eslint/typescript-estree` `^4.4.3`<br>`eslint` `^4.3.2` |
| `decamelize` | 运行 | 1.2.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs` `^1.2.0`<br>`yargs-parser` `^1.2.0` |
| `decimal.js` | 开发 | 10.6.0 | 10.6.0 | — | 随上游 · 同版本 | `jsdom` `^10.6.0` |
| `deep-is` | 开发 | 0.1.4 | 0.1.4 | — | 随上游 · 同版本 | `optionator` `^0.1.3` |
| `delaunator` | 运行 | 5.1.0 | 5.1.0 | — | 随上游 · 同版本 | `d3-delaunay` `5` |
| `dequal` | 开发 | 2.0.3 | 2.0.3 | — | 随上游 · 同版本 | `aria-query` `^2.0.3` |
| `dijkstrajs` | 运行 | 1.0.3 | 1.0.3 | — | 随上游 · 同版本 | `qrcode` `^1.0.1` |
| `dom-accessibility-api` | 开发 | 0.5.16 | 0.7.1 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `@testing-library/dom` `^0.5.9` |
| `electron-to-chromium` | 开发 | 1.5.456 | 1.5.495 | — | 随上游 · 补丁 | `browserslist` `^1.5.439` |
| `emoji-regex` | 运行 | 8.0.0 | 11.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `string-width` `^8.0.0` |
| `entities` | 开发 | 8.1.0 | 9.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `parse5` `^8.0.0` |
| `es-module-lexer` | 开发 | 2.3.2 | 3.0.5 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `^2.0.0` |
| `es-toolkit` | 运行 | 1.52.0 | 1.53.2 | — | 随上游 · 同主版本，检查行为 | `mermaid` `^1.45.1` |
| `esbuild` | 开发 | 0.28.2 | 0.28.2 | — | 按 Vite 与 Linux/macOS 原生包、脚本白名单一起复核 · 同版本 | `vite` `^0.27.0 \|\| ^0.28.0` |
| `escalade` | 开发 | 3.2.0 | 3.2.0 | — | 随上游 · 同版本 | `update-browserslist-db` `^3.2.0` |
| `escape-string-regexp` | 开发 | 4.0.0 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^4.0.0` |
| `eslint-scope` | 开发 | 9.1.2 | 9.1.2 | — | 随上游 · 同版本 | `eslint` `^9.1.2` |
| `eslint-visitor-keys` | 开发 | 5.0.1 | 5.0.1 | — | 随上游 · 同版本 | `@typescript-eslint/visitor-keys` `^5.0.0`<br>`eslint` `^5.0.1`<br>`espree` `^5.0.1` |
| `espree` | 开发 | 11.2.0 | 11.2.0 | — | 随上游 · 同版本 | `eslint` `^11.2.0` |
| `esquery` | 开发 | 1.7.0 | 1.7.0 | — | 随上游 · 同版本 | `eslint` `^1.7.0` |
| `esrecurse` | 开发 | 4.3.0 | 4.3.0 | — | 随上游 · 同版本 | `eslint-scope` `^4.3.0` |
| `estraverse` | 开发 | 5.3.0 | 5.3.0 | — | 随上游 · 同版本 | `eslint-scope` `^5.2.0`<br>`esquery` `^5.1.0`<br>`esrecurse` `^5.2.0` |
| `estree-walker` | 开发 | 3.0.3 | 3.0.3 | — | 随上游 · 同版本 | `@vitest/mocker` `^3.0.3` |
| `esutils` | 开发 | 2.0.3 | 2.0.3 | — | 随上游 · 同版本 | `eslint` `^2.0.2` |
| `expect-type` | 开发 | 1.4.0 | 1.4.0 | — | 随上游 · 同版本 | `vitest` `^1.3.0` |
| `fast-deep-equal` | 开发 | 3.1.3 | 3.1.3 | — | 随上游 · 同版本 | `ajv` `^3.1.1`<br>`eslint` `^3.1.3` |
| `fast-json-stable-stringify` | 开发 | 2.1.0 | 2.1.0 | — | 随上游 · 同版本 | `ajv` `^2.0.0` |
| `fast-levenshtein` | 开发 | 2.0.6 | 3.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `optionator` `^2.0.6` |
| `fastdom` | 运行 | 1.0.12 | 1.0.12 | — | 随上游 · 同版本 | `mermaid` `1.0.12` |
| `fdir` | 开发 | 6.5.0 | 6.5.0 | — | 随上游 · 同版本 | `tinyglobby` `^6.5.0`<br>`vite` `^6.5.0` |
| `file-entry-cache` | 开发 | 11.1.5 | 11.1.5 | — | 随上游 · 同版本 | `eslint` `11.1.5 \|\| >11.1.6 <12` |
| `find-up` | 开发 | 5.0.0 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^5.0.0` |
| `flat-cache` | 开发 | 6.1.23 | 6.1.23 | — | 随上游 · 同版本 | `file-entry-cache` `^6.1.23` |
| `flatted` | 开发 | 3.4.4 | 3.5.0 | — | 随上游 · 同主版本，检查行为 | `flat-cache` `^3.4.2` |
| `fsevents` | 开发可选 | 2.3.3 | 2.3.3 | — | 与父包和平台一起更新 · 同版本 | `rollup` `~2.3.2` (可选)<br>`vite` `~2.3.3` (可选) |
| `gensync` | 开发 | 1.0.0-beta.2 | 0.1.0 | — | 随上游 · 锁定预发布，保留上游范围 | `@babel/core` `^1.0.0-beta.2` |
| `get-caller-file` | 运行 | 2.0.5 | 2.0.5 | — | 随上游 · 同版本 | `yargs` `^2.0.1` |
| `glob-parent` | 开发 | 6.0.2 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^6.0.2` |
| `hachure-fill` | 运行 | 0.5.2 | 0.5.2 | — | 随上游 · 同版本 | `roughjs` `^0.5.2` |
| `hashery` | 开发 | 1.5.1 | 3.0.6 | — | 随上游 · 跨主版本，存在范围阻断 | `@cacheable/utils` `^1.5.1`<br>`@keyv/bigmap` `^1.4.0` |
| `hermes-estree` | 开发 | 0.25.1 | 0.37.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `hermes-parser` `0.25.1` |
| `hermes-parser` | 开发 | 0.25.1 | 0.37.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `eslint-plugin-react-hooks` `^0.25.1` |
| `hookified` | 开发 | 1.15.1 | 3.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@cacheable/memory` `^1.15.1`<br>`@keyv/bigmap` `^1.15.0`<br>`cacheable` `^1.15.0`<br>`flat-cache` `^1.15.0`<br>`hashery` `^1.15.0` |
| `html-encoding-sniffer` | 开发 | 6.0.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `jsdom` `^6.0.0` |
| `iconv-lite` | 运行 | 0.6.3 | 0.7.3 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `d3-dsv` `0.6` |
| `ignore` | 开发 | 5.3.2 | 7.0.17 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint` `^5.2.0` |
| `import-meta-resolve` | 运行 | 4.2.0 | 4.2.0 | — | 随上游 · 同版本 | `@iconify/utils` `^4.2.0` |
| `imurmurhash` | 开发 | 0.1.4 | 0.1.4 | — | 随上游 · 同版本 | `eslint` `^0.1.4` |
| `indent-string` | 开发 | 4.0.0 | 6.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `redent` `^4.0.0` |
| `internmap` | 运行 | 2.0.3 | 2.0.3 | — | 随上游 · 同版本 | `d3-array` `1 - 2` |
| `is-extglob` | 开发 | 2.1.1 | 2.1.1 | — | 随上游 · 同版本 | `is-glob` `^2.1.1` |
| `is-fullwidth-code-point` | 运行 | 3.0.0 | 5.1.0 | — | 随上游 · 跨主版本，存在范围阻断 | `string-width` `^3.0.0` |
| `is-glob` | 开发 | 4.0.3 | 4.0.3 | — | 随上游 · 同版本 | `eslint` `^4.0.0`<br>`glob-parent` `^4.0.3` |
| `is-potential-custom-element-name` | 开发 | 1.0.1 | 1.0.1 | — | 随上游 · 同版本 | `@asamuzakjp/dom-selector` `^1.0.1`<br>`jsdom` `^1.0.1` |
| `isexe` | 开发 | 2.0.0 | 4.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `which` `^2.0.0` |
| `js-tokens` | 运行 | 4.0.0 | 10.0.2 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/code-frame` `^4.0.0`<br>`loose-envify` `^3.0.0 \|\| ^4.0.0` |
| `jsdom › lru-cache` | 开发 | 11.5.3 | 11.5.4 | — | 随上游 · 补丁 | `jsdom` `^11.3.5` |
| `jsesc` | 开发 | 3.1.0 | 3.1.0 | — | 随上游 · 同版本 | `@babel/generator` `^3.0.2` |
| `json-schema-traverse` | 开发 | 0.4.1 | 1.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `ajv` `^0.4.1` |
| `json-stable-stringify-without-jsonify` | 开发 | 1.0.1 | 1.0.1 | — | 随上游 · 同版本 | `eslint` `^1.0.1` |
| `json5` | 开发 | 2.2.3 | 2.2.3 | — | 随上游 · 同版本 | `@babel/core` `^2.2.3` |
| `keyv` | 开发 | 5.6.0 | 6.1.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@cacheable/memory` `^5.6.0`<br>`@cacheable/utils` `^5.6.0`<br>`@keyv/bigmap` `^5.6.0` (peer)<br>`cacheable` `^5.6.0` |
| `khroma` | 运行 | 2.1.0 | 2.1.0 | — | 随上游 · 同版本 | `mermaid` `^2.1.0` |
| `layout-base` | 运行 | 1.0.2 | 2.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `cose-base` `^1.0.0` |
| `levn` | 开发 | 0.4.1 | 0.4.1 | — | 随上游 · 同版本 | `@eslint/plugin-kit` `^0.4.1`<br>`optionator` `^0.4.1` |
| `locate-path` | 开发 | 6.0.0 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `find-up` `^6.0.0` |
| `lodash-es` | 运行 | 4.18.1 | 4.18.1 | — | 随上游 · 同版本 | `dagre-d3-es` `^4.17.21` |
| `loose-envify` | 运行 | 1.4.0 | 1.4.0 | — | 随上游 · 同版本 | `react` `^1.1.0`<br>`react-dom` `^1.1.0`<br>`scheduler` `^1.1.0` |
| `lru-cache` | 开发 | 5.1.1 | 11.5.4 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/helper-compilation-targets` `^5.1.1` |
| `lz-string` | 开发 | 1.5.0 | 1.5.0 | — | 随上游 · 同版本 | `@testing-library/dom` `^1.5.0` |
| `magic-string` | 开发 | 0.30.21 | 1.4.5 | — | 随上游 · 跨主版本，存在范围阻断 | `@vitest/mocker` `^0.30.21`<br>`@vitest/snapshot` `^0.30.21`<br>`vitest` `^0.30.21` |
| `mdn-data` | 开发 | 2.27.1 | 2.38.1 | — | 随上游 · 同主版本，检查行为，存在范围阻断 | `css-tree` `2.27.1` |
| `min-indent` | 开发 | 1.0.1 | 1.0.1 | — | 随上游 · 同版本 | `strip-indent` `^1.0.0` |
| `minimatch` | 开发 | 10.2.6 | 11.0.9 | 中 | 随 ESLint 两条链路，到 ≥11.0.1，见第 2 节 · 跨主版本，存在范围阻断 | `@eslint/config-array` `^10.2.4`<br>`@typescript-eslint/typescript-estree` `^10.2.2`<br>`eslint` `^10.2.5` |
| `monaco-editor › marked` | 运行 | 14.0.0 | 18.3.0 | — | 保留 Monaco 精确要求，见第 4 节 · 跨主版本，存在范围阻断 | `monaco-editor` `14.0.0` |
| `ms` | 开发 | 2.1.3 | 2.1.3 | — | 随上游 · 同版本 | `debug` `^2.1.3` |
| `nanoid` | 开发 | 3.3.20 | 6.0.2 | — | 随上游 · 跨主版本，存在范围阻断 | `postcss` `^3.3.20` |
| `natural-compare` | 开发 | 1.4.0 | 1.4.0 | — | 随上游 · 同版本 | `@typescript-eslint/eslint-plugin` `^1.4.0`<br>`eslint` `^1.4.0` |
| `node-releases` | 开发 | 2.0.59 | 2.0.66 | — | 随上游 · 补丁 | `browserslist` `^2.0.57` |
| `obug` | 开发 | 2.2.1 | 3.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `^2.1.1` |
| `optionator` | 开发 | 0.9.4 | 0.9.4 | — | 随上游 · 同版本 | `eslint` `^0.9.3` |
| `p-limit` | 开发 | 3.1.0 | 7.3.3 | — | 随上游 · 跨主版本，存在范围阻断 | `p-locate` `^3.0.2` |
| `p-locate` | 开发 | 5.0.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `locate-path` `^5.0.0` |
| `p-try` | 运行 | 2.2.0 | 3.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs › p-limit` `^2.0.0` |
| `package-manager-detector` | 运行 | 1.9.0 | 1.10.0 | — | 随上游 · 同主版本，检查行为 | `@antfu/install-pkg` `^1.8.0` |
| `parse5` | 开发 | 8.0.1 | 8.1.1 | — | 随上游 · 同主版本，检查行为 | `jsdom` `^8.0.1` |
| `path-data-parser` | 运行 | 0.1.0 | 0.1.0 | — | 随上游 · 同版本 | `points-on-path` `0.1.0`<br>`roughjs` `^0.1.0` |
| `path-exists` | 运行 | 4.0.0 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `find-up` `^4.0.0`<br>`yargs › find-up` `^4.0.0` |
| `path-key` | 开发 | 3.1.1 | 4.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `cross-spawn` `^3.1.0` |
| `pathe` | 开发 | 2.0.3 | 2.0.3 | — | 随上游 · 同版本 | `@vitest/runner` `^2.0.3`<br>`@vitest/snapshot` `^2.0.3`<br>`vitest` `^2.0.3` |
| `picocolors` | 开发 | 1.1.1 | 1.1.1 | — | 随上游 · 同版本 | `@babel/code-frame` `^1.1.1`<br>`@testing-library/dom` `1.1.1`<br>`@testing-library/jest-dom` `^1.1.1`<br>`postcss` `^1.1.1`<br>`update-browserslist-db` `^1.1.1` |
| `picomatch` | 开发 | 4.0.7 | 4.0.7 | — | 随上游 · 同版本 | `fdir` `^3 \|\| ^4` (可选 peer)<br>`tinyglobby` `^4.0.4`<br>`vite` `^4.0.3`<br>`vitest` `^4.0.3` |
| `pngjs` | 运行 | 5.0.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `qrcode` `^5.0.0` |
| `points-on-curve` | 运行 | 0.2.0 | 1.0.1 | — | 随上游 · 跨主版本，存在范围阻断 | `points-on-path` `0.2.0`<br>`roughjs` `^0.2.0` |
| `points-on-path` | 运行 | 0.2.1 | 0.2.1 | — | 随上游 · 同版本 | `roughjs` `^0.2.1` |
| `postcss` | 开发 | 8.5.30 | 8.5.34 | — | 随上游 · 补丁 | `vite` `^8.5.6` |
| `prelude-ls` | 开发 | 1.2.1 | 1.2.1 | — | 随上游 · 同版本 | `levn` `^1.2.1`<br>`optionator` `^1.2.1`<br>`type-check` `^1.2.1` |
| `pretty-format` | 开发 | 27.5.1 | 30.5.1 | — | 随上游 · 跨主版本，存在范围阻断 | `@testing-library/dom` `^27.0.2` |
| `punycode` | 开发 | 2.3.1 | 2.3.1 | — | 随上游 · 同版本 | `tr46` `^2.3.1`<br>`uri-js` `^2.1.0` |
| `qified` | 开发 | 0.10.1 | 0.13.3 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `cacheable` `^0.10.1` |
| `qified › hookified` | 开发 | 2.2.0 | 3.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `qified` `^2.1.1` |
| `react-is` | 开发 | 17.0.2 | 19.3.1 | — | 随上游 · 跨主版本，存在范围阻断 | `pretty-format` `^17.0.1` |
| `react-refresh` | 开发 | 0.17.0 | 0.19.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `@vitejs/plugin-react` `^0.17.0` |
| `react-router` | 运行 | 7.18.4 | 8.5.3 | — | 随上游 · 跨主版本，存在范围阻断 | `react-router-dom` `7.18.4` |
| `redent` | 开发 | 3.0.0 | 4.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@testing-library/jest-dom` `^3.0.0` |
| `require-directory` | 运行 | 2.1.1 | 2.1.1 | — | 随上游 · 同版本 | `yargs` `^2.1.1` |
| `require-from-string` | 开发 | 2.0.2 | 2.0.2 | — | 随上游 · 同版本 | `bidi-js` `^2.0.2` |
| `require-main-filename` | 运行 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `yargs` `^2.0.0` |
| `robust-predicates` | 运行 | 3.0.3 | 3.0.3 | — | 随上游 · 同版本 | `delaunator` `^3.0.2` |
| `rollup` | 开发 | 4.64.7 | 4.69.1 | — | 随上游 · 同主版本，检查行为 | `vite` `^4.43.0` |
| `roughjs` | 运行 | 4.6.6 | 4.6.6 | — | 随上游 · 同版本 | `mermaid` `^4.6.6` |
| `rw` | 运行 | 1.3.3 | 1.3.3 | — | 随上游 · 同版本 | `d3-dsv` `1` |
| `safer-buffer` | 运行 | 2.1.2 | 2.1.2 | — | 随上游 · 同版本 | `iconv-lite` `>= 2.1.2 < 3.0.0` |
| `saxes` | 开发 | 6.0.0 | 6.0.0 | — | 随上游 · 同版本 | `jsdom` `^6.0.0` |
| `scheduler` | 运行 | 0.23.2 | 0.28.0 | — | 随上游 · 0.x 跨次版本，存在范围阻断 | `react-dom` `^0.23.2` |
| `semver` | 开发 | 6.3.1 | 7.8.6 | — | 随上游 · 跨主版本，存在范围阻断 | `@babel/core` `^6.3.1`<br>`@babel/helper-compilation-targets` `^6.3.1` |
| `set-blocking` | 运行 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `yargs` `^2.0.0` |
| `set-cookie-parser` | 运行 | 2.7.2 | 4.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `react-router` `^2.6.0` |
| `shebang-command` | 开发 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `cross-spawn` `^2.0.0` |
| `shebang-regex` | 开发 | 3.0.0 | 4.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `shebang-command` `^3.0.0` |
| `siginfo` | 开发 | 2.0.0 | 2.0.0 | — | 随上游 · 同版本 | `why-is-node-running` `^2.0.0` |
| `source-map-js` | 开发 | 1.2.2 | 1.3.0 | — | 随上游 · 同主版本，检查行为 | `css-tree` `^1.2.1`<br>`postcss` `^1.2.2` |
| `stackback` | 开发 | 0.0.2 | 0.0.2 | — | 随上游 · 同版本 | `why-is-node-running` `0.0.2` |
| `state-local` | 运行 | 1.0.7 | 1.0.7 | — | 随上游 · 同版本 | `@monaco-editor/loader` `^1.0.6` |
| `std-env` | 开发 | 4.3.0 | 4.3.0 | — | 随上游 · 同版本 | `vitest` `^4.0.0-rc.1` |
| `strictdom` | 运行 | 1.0.1 | 1.0.1 | — | 随上游 · 同版本 | `fastdom` `^1.0.1` |
| `string-width` | 运行 | 4.2.3 | 9.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `cliui` `^4.2.0`<br>`wrap-ansi` `^4.1.0`<br>`yargs` `^4.2.0` |
| `strip-ansi` | 运行 | 6.0.1 | 7.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `cliui` `^6.0.0`<br>`string-width` `^6.0.1`<br>`wrap-ansi` `^6.0.0` |
| `strip-indent` | 开发 | 3.0.0 | 4.1.1 | — | 随上游 · 跨主版本，存在范围阻断 | `redent` `^3.0.0` |
| `stylis` | 运行 | 4.4.0 | 4.4.0 | — | 随上游 · 同版本 | `mermaid` `^4.3.6` |
| `symbol-tree` | 开发 | 3.2.4 | 3.2.4 | — | 随上游 · 同版本 | `jsdom` `^3.2.4` |
| `tinybench` | 开发 | 2.9.0 | 6.2.5 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `^2.9.0` |
| `tinyexec` | 运行 | 1.3.1 | 1.4.0 | — | 随上游 · 同主版本，检查行为 | `@antfu/install-pkg` `^1.3.1`<br>`vitest` `^1.0.2` |
| `tinyglobby` | 开发 | 0.2.17 | 0.2.17 | — | 随上游 · 同版本 | `@typescript-eslint/typescript-estree` `^0.2.15`<br>`vite` `^0.2.15`<br>`vitest` `^0.2.15` |
| `tinyrainbow` | 开发 | 3.2.0 | 3.2.0 | — | 随上游 · 同版本 | `@vitest/expect` `^3.1.0`<br>`@vitest/pretty-format` `^3.1.0`<br>`@vitest/utils` `^3.1.0`<br>`vitest` `^3.1.0` |
| `tldts` | 开发 | 7.4.18 | 7.6.4 | — | 随上游 · 同主版本，检查行为 | `tough-cookie` `^7.0.5` |
| `tldts-core` | 开发 | 7.4.18 | 7.6.4 | — | 随上游 · 同主版本，检查行为 | `tldts` `^7.4.18` |
| `tough-cookie` | 开发 | 6.0.2 | 6.1.0 | — | 随上游 · 同主版本，检查行为 | `jsdom` `^6.0.1` |
| `tr46` | 开发 | 6.0.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `whatwg-url` `^6.0.0` |
| `ts-api-utils` | 开发 | 2.5.0 | 2.5.0 | — | 随上游 · 同版本 | `@typescript-eslint/eslint-plugin` `^2.5.0`<br>`@typescript-eslint/type-utils` `^2.5.0`<br>`@typescript-eslint/typescript-estree` `^2.5.0` |
| `ts-dedent` | 运行 | 2.3.0 | 2.3.0 | — | 随上游 · 同版本 | `mermaid` `^2.2.0` |
| `type-check` | 开发 | 0.4.0 | 0.4.0 | — | 随上游 · 同版本 | `levn` `~0.4.0`<br>`optionator` `^0.4.0` |
| `undici` | 开发 | 7.30.0 | 8.14.0 | 高 | 保留 jsdom 29，更新至 7.30.2，见第 2 节 · 跨主版本，存在范围阻断 | `jsdom` `^7.25.0` |
| `undici-types` | 开发 | 7.24.6 | 8.14.0 | — | 随上游 · 跨主版本，存在范围阻断 | `@types/node` `>=7.24.0 <7.24.7` |
| `update-browserslist-db` | 开发 | 1.3.4 | 1.4.0 | — | 随上游 · 同主版本，检查行为 | `browserslist` `^1.3.3` |
| `uri-js` | 开发 | 4.4.1 | 4.4.1 | — | 随上游 · 同版本 | `ajv` `^4.2.2` |
| `uuid` | 运行 | 14.0.3 | 14.0.3 | — | 随上游 · 同版本 | `mermaid` `^11.1.0 \|\| ^12 \|\| ^13 \|\| ^14.0.0` |
| `w3c-xmlserializer` | 开发 | 5.0.0 | 6.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `jsdom` `^5.0.0` |
| `webidl-conversions` | 开发 | 8.0.1 | 8.0.1 | — | 随上游 · 同版本 | `jsdom` `^8.0.1`<br>`whatwg-url` `^8.0.1` |
| `whatwg-mimetype` | 开发 | 5.0.0 | 5.0.0 | — | 随上游 · 同版本 | `data-urls` `^5.0.0`<br>`jsdom` `^5.0.0` |
| `whatwg-url` | 开发 | 16.0.1 | 17.3.0 | — | 随上游 · 跨主版本，存在范围阻断 | `data-urls` `^16.0.0`<br>`jsdom` `^16.0.1` |
| `which` | 开发 | 2.0.2 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `cross-spawn` `^2.0.1` |
| `which-module` | 运行 | 2.0.1 | 2.0.1 | — | 随上游 · 同版本 | `yargs` `^2.0.0` |
| `why-is-node-running` | 开发 | 2.3.0 | 3.2.3 | — | 随上游 · 跨主版本，存在范围阻断 | `vitest` `^2.3.0` |
| `word-wrap` | 开发 | 1.2.5 | 1.2.5 | — | 随上游 · 同版本 | `optionator` `^1.2.5` |
| `wrap-ansi` | 运行 | 6.2.0 | 10.0.2 | — | 随上游 · 跨主版本，存在范围阻断 | `cliui` `^6.2.0` |
| `wrap-ansi › ansi-styles` | 运行 | 4.3.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `wrap-ansi` `^4.0.0` |
| `xml-name-validator` | 开发 | 5.0.0 | 5.0.0 | — | 随上游 · 同版本 | `jsdom` `^5.0.0`<br>`w3c-xmlserializer` `^5.0.0` |
| `xmlchars` | 开发 | 2.2.0 | 2.2.0 | — | 随上游 · 同版本 | `saxes` `^2.2.0` |
| `y18n` | 运行 | 4.0.3 | 5.0.8 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs` `^4.0.0` |
| `yallist` | 开发 | 3.1.1 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `lru-cache` `^3.0.2` |
| `yargs` | 运行 | 15.4.1 | 18.2.0 | — | 随上游 · 跨主版本，存在范围阻断 | `qrcode` `^15.3.1` |
| `yargs › find-up` | 运行 | 4.1.0 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs` `^4.1.0` |
| `yargs › locate-path` | 运行 | 5.0.0 | 8.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs › find-up` `^5.0.0` |
| `yargs › p-limit` | 运行 | 2.3.0 | 7.3.3 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs › p-locate` `^2.2.0` |
| `yargs › p-locate` | 运行 | 4.1.0 | 7.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs › locate-path` `^4.1.0` |
| `yargs-parser` | 运行 | 18.1.3 | 22.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `yargs` `^18.1.2` |
| `yocto-queue` | 开发 | 0.1.0 | 1.2.2 | — | 随上游 · 跨主版本，存在范围阻断 | `p-limit` `^0.1.0` |
| `zod` | 开发 | 4.6.7 | 4.6.7 | — | 随上游 · 同版本 | `eslint-plugin-react-hooks` `^3.25.0 \|\| ^4.0.0`<br>`zod-validation-error` `^3.25.0 \|\| ^4.0.0` (peer) |
| `zod-validation-error` | 开发 | 4.0.2 | 5.0.0 | — | 随上游 · 跨主版本，存在范围阻断 | `eslint-plugin-react-hooks` `^3.5.0 \|\| ^4.0.0` |

</details>
