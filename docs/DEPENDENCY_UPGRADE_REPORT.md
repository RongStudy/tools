# Forge 依赖升级报告

2026 年 12 月 10 日（北京时间）。基线为 `main` 的 `adaaee2`。本轮覆盖 npm 依赖、Web、Chrome MV3、Go 独立启动器和 GitHub Actions。

## 1. 执行摘要

- 基线有 37 个直接依赖。同名升级 21 个，其中 13 个跨主版本。另将 `react-router-dom` 7 替换为 `react-router` 8，移除已由 `diff` 自带的 `@types/diff`，把构建配置直接使用的 `lightningcss` 和 `rolldown` 声明为开发依赖。最终有 38 个直接依赖，矩阵覆盖前后 40 个不同的直接依赖名。
- 12 项涉及代码、测试或构建配置迁移（按矩阵里的「是」计数，含 Router 替换和两个显式构建依赖）。三个已知版本上限分别是 KaTeX 0.18、TypeScript 6.0 和随 Vite 对齐的 Rolldown 1.4。`@types/node` 按 Node 24 支持线更新。
- React 与 React DOM 由 18.3.1 同步升级至 19.3.1。升级后的依赖树中各有一个实例。Web 保留 BrowserRouter 和 `/tools/`，扩展保留 HashRouter。
- npm 锁文件的解析路径由 481 个降至 436 个，130 个同路径条目的版本发生变化。全量 npm 审计从 17 个包标记降至 2 个，严重级从 1 个降至 0 个。两个剩余标记均来自 Monaco 的 DOMPurify 依赖链。Web 和扩展的产物使用 DOMPurify 3.5.1。

## 2. 依赖升级矩阵

版本是 npm 锁定值。最新稳定版来自官方 registry，排除预发布和废弃版本。适配栏也计入配套测试或构建配置的变更。[npm registry](https://registry.npmjs.org/)

| 包 | 原版本 | 本轮版本 | 最新稳定 | 类型 | 适配 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| `@monaco-editor/react` | 4.7.0 | 4.7.0 | 4.7.0 | 保持 | — | Peer 支持 React 19 与 Monaco 0.58 |
| `diff` | 5.2.2 | 9.0.0 | 9.0.0 | Major | 是 | 改用 `diffLines`，保留统一差异复制的空白处理 |
| `dompurify` | 3.4.17 | 3.5.1 | 3.5.1 | Minor | 是 | Markdown 与 Mermaid 使用根依赖，Monaco 通过专用实例使用补丁版 |
| `highlight.js` | 11.12.0 | 11.12.0 | 11.12.0 | 保持 | — | Markdown 高亮 |
| `jsonc-parser` | 3.3.1 | 3.3.1 | 3.3.1 | 保持 | — | JSON 和 JSONC |
| `jsqr` | 1.4.0 | 1.4.0 | 1.4.0 | 保持 | — | QR 解码 Worker |
| `katex` | 0.18.10 | 0.18.10 | 0.19.1 | 受限 | — | 扩展要求 `>=0.16 <0.19`，Mermaid 要求 `^0.18.0`，0.18.11 已由作者标记废弃 |
| `lottie-web` | 5.13.0 | 5.13.0 | 5.13.0 | 保持 | — | 本地动画与 URL 播放 |
| `marked` | 16.4.2 | 18.4.1 | 18.4.1 | Major | 否 | 列表 token 和块尾空行调整适用于现有 API，Markdown 单测与浏览器渲染通过 |
| `marked-katex-extension` | 5.1.13 | 5.1.13 | 5.1.13 | 保持 | — | Peer 接受 Marked 18 |
| `mermaid` | 11.17.2 | 12.4.1 | 12.4.1 | Major | 是 | 默认保留 Dagre 和 classic，继续支持文档显式选择布局 |
| `monaco-editor` | 0.57.0 | 0.58.0 | 0.58.0 | 0.x Minor | 是 | 编辑器及 Worker 正常加载，构建替换其内嵌 sanitizer |
| `qrcode` | 1.5.4 | 1.5.4 | 1.5.4 | 保持 | — | PNG 生成及解码往返通过 |
| `react` | 18.3.1 | 19.3.1 | 19.3.1 | Major | 否 | 运行时入口原已用 `createRoot` 和 JSX 转换，源码迁移在类型行 |
| `react-dom` | 18.3.1 | 19.3.1 | 19.3.1 | Major | 否 | 与 React 同版本，portal 与焦点测试通过 |
| `react-router-dom` → `react-router` | 7.18.4 | 8.5.4 | 8.5.4 | 替换及 Major | 是 | Router 8 的正式入口，双平台路由和测试导入迁移 |
| `@eslint/js` | 10.0.1 | 10.0.1 | 10.0.1 | 保持 | — | Peer 接受 ESLint 10 |
| `@fullhuman/postcss-purgecss` | 9.1.0 | 9.1.0 | 9.1.0 | 保持 | — | PostCSS 8，应用 CSS 清理与首屏内联 CSS 继续生效 |
| `@testing-library/jest-dom` | 6.9.1 | 8.0.0 | 8.0.0 | Major | 是 | 切换 `/vitest` 入口，注册 matcher 及其类型 |
| `@testing-library/react` | 16.3.3 | 16.3.3 | 16.3.3 | 保持 | — | Peer 接受 React 与类型包 19 |
| `@testing-library/user-event` | 14.6.8 | 14.6.15 | 14.6.15 | Patch | 否 | 键盘和焦点回归通过 |
| `@types/diff` | 5.2.3 | — | 7.0.2 | 移除 | — | `diff` 9 自带声明，`latest` 标签的 8.0.0 是废弃占位包 |
| `@types/node` | 24.19.2 | 24.19.5 | 26.6.12 | Patch | 否 | 使用与 CI 和最低支持环境相同的 Node 24 类型 |
| `@types/qrcode` | 1.5.6 | 1.5.6 | 1.5.6 | 保持 | — | QR 类型 |
| `@types/react` | 18.3.31 | 19.3.3 | 19.3.3 | Major | 是 | 显式初始化 ref，按实际 DOM 生命周期允许 null |
| `@types/react-dom` | 18.3.7 | 19.3.0 | 19.3.0 | Major | 否 | 与 React 19 的类型匹配 |
| `@vitejs/plugin-react` | 4.7.0 | 6.3.1 | 6.3.1 | Major | 否 | 使用 Vite 8 的 React 转换与 Fast Refresh，保留 `react()` 配置 |
| `eslint` | 10.12.0 | 10.16.0 | 10.16.0 | Minor | 否 | 现有规则与零告警阈值通过 |
| `eslint-plugin-react-hooks` | 7.1.1 | 7.1.1 | 7.1.1 | 保持 | — | Hooks 规则 |
| `eslint-plugin-react-refresh` | 0.4.26 | 0.5.8 | 0.5.8 | 0.x Minor | 否 | 现有导出规则通过 |
| `globals` | 17.13.0 | 17.15.0 | 17.15.0 | Minor | 否 | 浏览器全局变量检查通过 |
| `jsdom` | 29.1.1 | 31.1.0 | 31.1.0 | Major | 是 | 模拟环境开始解释媒体查询，调整断言以保留业务覆盖，Node 24 至少 24.15 |
| `lightningcss` | — | 1.33.0 | 1.33.0 | 新增直接声明 | 是 | 首屏内联 CSS 压缩，与 Vite 去重 |
| `playwright` | 1.65.2 | 1.65.2 | 1.65.2 | 保持 | — | Chromium、扩展和额外浏览器检查 |
| `rolldown` | — | 1.4.0 | 1.5.0 | 新增直接声明及对齐 | 是 | 与 Vite 8.4.2 的 `~1.4.0` 共用一个解析实例，用于内联预加载脚本 |
| `typescript` | 5.9.3 | 6.0.3 | 7.0.2 | Major | 是 | 适配 DOM 守卫收窄与构建插件签名，typescript-eslint 限制 `<6.1.0` |
| `typescript-eslint` | 8.71.2 | 8.75.0 | 8.75.0 | Minor | 否 | ESLint 10 和 TS 6 的 Peer 均满足 |
| `vite` | 7.3.7 | 8.4.2 | 8.4.2 | Major | 是 | 自定义构建钩子迁至 Rolldown，保留按路由输出、延迟加载和扩展文件 |
| `vitest` | 4.1.11 | 5.1.2 | 5.1.2 | Major | 否 | 全量套件正常执行，更新测试环境入口及异步断言见第 4 节 |

升级依据和主要变更包括 React 19 的 ref 类型约束、React Router 8 的包入口、Vite 8 的 Rolldown 选项、Vitest 5 的 runner、TypeScript 6 的 DOM 类型、JsDiff 8 的内置类型、Marked 17/18 的 token 行为，以及 Mermaid 12 的布局默认值和 Safari 17.4 底线。[React](https://react.dev/blog/2024/04/25/react-19-upgrade-guide) · [React Router](https://reactrouter.com/upgrading/v8) · [Vite](https://vite.dev/guide/migration) · [Vitest](https://vitest.dev/guide/migration) · [TypeScript](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/) · [JsDiff](https://github.com/kpdecker/jsdiff/blob/master/release-notes.md) · [Marked 17](https://github.com/markedjs/marked/releases/tag/v17.0.0) · [Marked 18](https://github.com/markedjs/marked/releases/tag/v18.0.0) · [Mermaid 12](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.0.0)

### 传递依赖

- 使用 `npm outdated --all --long --json`、`npm ls --all --json` 和两版 lockfile 核对声明来源及可升级解析。保留由上游固定的多个 Marked 版本，根版本为 18，Mermaid 为 16，Monaco 为 14。锁文件覆盖各平台的原生可选包，安装验证运行在 macOS ARM64。
- 重要更新包括 `cross-spawn` 7.0.6 → 7.1.2、`minimatch` 10.2.6 → 11.0.12、`undici` 7.30.0 → 8.14.1、`@vitest/mocker` 4.1.11 → 5.1.2，及 React 运行时的 scheduler。移除了旧 Vite 构建使用的 esbuild 和 Rollup，以及两个 npm override。
- Monaco 0.58.0 精确依赖 `@vscode/diff@0.0.2-145`。该传递版本由 Monaco 随稳定版指定，Forge 通过 Monaco 编辑器消费。Babel 依赖链也继续解析既有的 `gensync@1.0.0-beta.2`。直接升级目标均为稳定版。
- 构建选项采用官方 registry 后，436 个锁条目全部指向 `registry.npmjs.org`。归档完整性字段随锁保留。npm 12 的脚本策略保留对可选 `fsevents` 的拒绝。锁中的 `khroma` 未声明 license 字段，包内提供 MIT LICENSE。Mermaid 12 新带入双许可 EPL-2.0/GPL-3.0-or-later 的 `elkjs`。Forge 按 EPL-2.0 随产物提供许可正文及上游源码位置，并为其余打包依赖生成许可清单。[许可源码说明](../public/licenses/elkjs-source.txt)

## 3. React 迁移

- 查验了应用入口、Hook、ref、portal、惰性路由和 Context 的调用方式。现有 `createRoot`、`StrictMode` 与现代 JSX 转换继续适用。应用是客户端渲染，无 SSR 或 hydration，也没有应用级 React Error Boundary。Router 的变更集中在导入入口，React 渲染错误的上游行为变化没有新增调用点。
- React 19 的 ref 迁移涉及 `DirectoryTree`、`SplitPaneDivider`、`FolderWorkspace`、`RegexTester` 与相关草稿、Mermaid、Monaco Hooks。React Router 导入迁移涉及 Workbench、Home、AppShell、FolderWorkspace、Web/Chrome 平台适配及其测试。
- `npm ls react react-dom @types/react @types/react-dom` 和 `npm explain react` / `npm explain react-dom` 显示 Monaco、Router 和 Testing Library 共用 React 19.3.1。Chromium 开发和生产回归记录了页面错误、控制台警告和错误，以及本地资源的异常响应。覆盖启动、路由、惰性加载、portal 对话框、键盘、主题 Context、草稿恢复和 Monaco 编辑器的挂载及切换。

## 4. 代码、配置与交付变化

- `vite.config.ts` 与 `src/routePreloads.ts` 将设备判定打入内联脚本，继续复用运行时的设备识别逻辑。保留 Pages 的 11 个真实 HTML 入口、手机预加载限制、JSON 专用预加载和 Lottie 按需分包。
- `src/monaco/domPurify.ts` 给 Monaco 独立的 DOMPurify 实例。Monaco 会在消毒时增删 hooks，实例隔离保留了 Markdown 与 Mermaid 的配置边界。
- `CodeDiff` 用新版 `diffLines` 生成复制文本。保留忽略行首尾空白、结尾空行和换行边界。新版函数自带类型。`mermaidRenderer` 为改用 ELK 的现有图种保留 Dagre，思维导图继续使用 Mermaid 的 cose-bilkent 默认布局。全局外观保留 classic，消毒继续使用 strict。
- jsdom 31 识别了 1024px 视口下的媒体查询。分栏互作用例通过标签和 separator 角色定位，保留键盘、指针和比例断言。桌面可见性由实际浏览器覆盖。主题测试固定初始深色，缩放测试仍检查实际宽度与声明的最大宽度。Lottie 单测等待异步播放初始化完成后检查资源路径。
- 增加统一差异复制的回归用例和覆盖 10 个工具的 Chromium 开发/生产测试，包含真实 MV3 扩展加载。文档和工作流同步 npm 12.2.3、Node 24.15+ 与 GitHub Actions 当前公开主版本。Go 构建及检查切到 1.27.x，module 继续支持 Go 1.26，且仅依赖标准库。[npm 12 发布说明](https://github.com/npm/cli/releases/tag/v12.0.0) · [Go 1.27 发布说明](https://go.dev/doc/go1.27)

## 5. 验证结果

基线使用原始锁文件。在 Node 24.24.0 下，应用与构建配置的 `tsc`、`npm run lint`、`npm test`（50 文件，494 项）、`npm run build:web`、`npm run build:chrome` 和现有 Chromium 测试（14 项）通过。原版 Go 检查在 Go 1.26.11 下通过。基线已存在大分包警告，以及 npm 提示用户级安装脚本配置由项目字段覆盖。原锁审计返回全量 17 项（1 严重、4 高、12 中），生产 4 项（3 高、1 中）。

| 检查 | 结果 | 执行与证据 |
| --- | --- | --- |
| 干净安装 | PASS | Node 24.24.0 和 npm 12.2.3，`npm ci --strict-peer-deps --registry=https://registry.npmjs.org --no-audit` 安装 410 个当前平台包。安全审计独立执行 |
| 依赖完整性与 Peer | PASS | `npm ls --all --json` 退出码 0。React、Router、测试工具与 Monaco 的 Peer 对齐 |
| TypeScript | PASS | `./node_modules/.bin/tsc --noEmit` 和 `./node_modules/.bin/tsc -p tsconfig.node.json --noEmit` |
| ESLint 与 diff 格式 | PASS | `npm run lint` 零告警，`git diff --check` 通过。仓库无独立前端格式化器 |
| 单元、组件与集成测试 | PASS | `npm test`，50 个文件 495 项。覆盖草稿同步、主题、焦点、路由、编辑器模型、格式化、导出和 Worker 逻辑 |
| React 回归 | PASS | React/Router 批次的 `npm test -- src/App.test.tsx src/components/AppShell.test.tsx src/pages/FolderWorkspace.test.tsx src/hooks/__tests__/useMonacoModels.test.ts` 先通过 77 项，最终全量再次通过 |
| Chromium E2E | PASS | `npm run test:browser`，37 项通过。包括现有 14 项启动与布局回归和新增开发/生产交互、扩展验证 |
| WebKit | PASS | Playwright WebKit 27.2 加载生产的 JSON 编辑器、Mermaid 默认 SVG 和目录工作区，实际导入本地目录测试用文件 |
| Firefox | BLOCKED | Playwright Firefox 159.0 启动即退出，报 `Could not find profile folder`。默认临时路径和独立 `/tmp` profile 均复现，未运行应用断言 |
| Web / Chrome 生产构建 | PASS | `npm run build:web`、`npm run build:chrome`。扩展的产物由 Playwright Chromium 加载并打开 `index.html#/json`，本地 Monaco 加载和刷新通过 |
| Pages 路由及独立启动器 | PASS（本地） | `npm run build:go` 用 Go 1.27.5 构建五个平台产物。启动 macOS ARM64 版，验证 `/tools/` 下 11 个入口与 Web HTML 字节一致，静态资源和许可证可访问，未知路径为 404 |
| Go 静态与竞态检查 | PASS | 在 `go/` 执行 `gofmt -l .`、`go vet ./...`、`go test -race ./...`。Go 1.26.11 和 1.27.5 均通过 |
| 产物中的 sanitizer | PASS | 用 `vite build --mode web --sourcemap` 和 `vite build --mode chrome --sourcemap` 输出临时产物。Source map 显示两个目标都包含根包的 `dompurify/dist/purify.es.mjs` 和 Monaco 的独立实例，未包含 Monaco 的内嵌 DOMPurify |
| npm 安全审计 | WARN | `npm audit --registry=https://registry.npmjs.org --json` 及 `npm audit --omit=dev --registry=https://registry.npmjs.org --json` 均报告 2 个包标记，见第 6 节 |
| GitHub Pages 远程部署、签名及发行 | NOT EXECUTED | 本地检查了工作流结构、构建和实际子路径，远程发布无运行记录 |

### 构建体积

以全部产物中每个 JS/CSS 文件独立 gzip 后求和，数值取 KiB 并四舍五入。两轮均使用 Node 24.24.0。

| 指标 | Web 基线 | Web 升级后 | Chrome 基线 | Chrome 升级后 |
| --- | ---: | ---: | ---: | ---: |
| JS 文件数 | 199 | 234 | 199 | 234 |
| JS gzip 总量 | 4,892 | 5,480 | 4,892 | 5,480 |
| CSS 文件数 | 26 | 26 | 26 | 26 |
| CSS gzip 总量 | 58.2 | 58.5 | 61.9 | 62.1 |
| Bundler 日志耗时 | 40.25 s | 约 2 s | 40.27 s | 约 2 s |

Mermaid 12 新带入的 ELK 懒加载分包约 451 KiB gzip，占整站 JS 增量的大部分。Monaco 主分包约从 705 KiB 降为 692 KiB，Lottie 分包约 47 KiB 降至 46 KiB。Chromium 新窗口打开 Web 首页至网络空闲，JS 实际请求从 3 个、101.6 KiB gzip 增至 4 个、124.3 KiB gzip，增量主要在包含 React DOM 与 Router 的应用入口。首页资源拦截仍确认 Monaco、Mermaid 和 Lottie 保持按需加载，受限设备不会触发 Workbench 或 JSON 预加载。构建耗时是本机样本，表中基线两个目标并行执行。独立重跑基线 Web 时，Vite 日志耗时为 18.00 s。

## 6. 未解决事项

| 事项 | 当前状态和处理 |
| --- | --- |
| Monaco 0.58.0 / DOMPurify 3.4.17 | Monaco 的包清单精确固定旧版本，源码内还有一份相同版本的副本。相关公告的修复边界为 3.4.18 / 3.5.0。Forge 两个浏览器目标都将 Monaco 的运行时导入换成已经修复的 3.5.1。npm 仍报告旧版本高危，并标记 Monaco 为受影响的中危上游。待 Monaco 出版采用更新消毒器的稳定版后，重测并移除 Vite 别名。 [GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) · [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) |
| TypeScript 7.0.2 | 已用范围内最新稳定的 6.0.3。typescript-eslint 8.75.0 的 parser/插件仍要求 `>=4.8.4 <6.1.0`，待公开支持 TypeScript 7 后一并迁移。 [Peer 声明](https://registry.npmjs.org/typescript-eslint/8.75.0) |
| KaTeX 0.19.1 | 两个上游依赖均限定 0.18，0.18.11 因有破坏性变更被废弃。保持 0.18.10，以保证公式渲染和导出样式一致。待 Marked 扩展和 Mermaid 升级其声明范围。 [扩展 Peer](https://registry.npmjs.org/marked-katex-extension/5.1.13) · [Mermaid 依赖](https://registry.npmjs.org/mermaid/12.4.1) |
| Rolldown 1.5.0 | Vite 8.4.2 依赖 `~1.4.0`。内联脚本构建也使用该解析版本，避免两套原生打包器并存。 [Vite 依赖](https://registry.npmjs.org/vite/8.4.2) |
| Mermaid 旧版图表选项 | Mermaid 12 移除了部分图种的 `defaultRenderer`。显式选择 ELK 布局的旧文档需要改为 `layout: elk`。 [Mermaid 12 发布说明](https://github.com/mermaid-js/mermaid/releases/tag/mermaid%4012.0.0) |
| Firefox、Safari 旧版及远程 Pages | Firefox 本机启动受阻，Safari 最低版本依据 Mermaid 上游支持范围。WebKit 验证只覆盖本机 Playwright 引擎，Pages 远端部署尚未验证。 |
| 大分包警告 | Vite 仍报告部分懒加载分包超过 500 kB，包括 Monaco、Mermaid 的 ELK 和图表依赖。已验证首屏与编辑器的按需加载边界。 |

## 7. 最终评估

**READY WITH WARNINGS**。清单与锁文件可重现，React 19 及 Web、Chrome、Go 产物通过本地检查。Monaco 在锁文件上的审计告警、Firefox 环境阻塞和远程部署验证缺口见上节。

## 附录 A · npm 锁文件依赖对照

以下按照 npm 包名归并平台和嵌套路径。同版本出现多条解析路径时显示次数。只在根目录直接声明且没有嵌套副本的包见第 2 节。共 508 个前后不同包名，附表覆盖其中 470 个含传递依赖的包名。

「registry 提示」记录 npm outdated 在基线或最终安装树中显示的 latest 候选。空白表示该命令没有返回候选，适用于已同步、已退出依赖图或当前平台未安装的条目。可选平台包的实际解析以 lockfile 为准。

<details>
<summary>展开传递依赖版本</summary>

| npm 包 | 基线锁定 | 最终锁定 | Registry 提示 |
| --- | --- | --- | --- |
| `@adobe/css-tools` | 4.5.0 | 4.5.0 | 5.0.0 |
| `@antfu/install-pkg` | 2.1.0 | 2.1.0 | — |
| `@asamuzakjp/css-color` | 5.1.11 | — | 6.0.7 |
| `@asamuzakjp/dom-selector` | 7.1.1 | — | 8.3.2 |
| `@asamuzakjp/generational-cache` | 1.0.1 | — | 3.0.1 |
| `@asamuzakjp/nwsapi` | 2.3.9 | — | — |
| `@babel/code-frame` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/compat-data` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/core` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/generator` | 7.29.8 | 7.29.17 | 8.1.5 |
| `@babel/helper-compilation-targets` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-globals` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-module-imports` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-module-transforms` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-plugin-utils` | 7.29.7 | — | 8.1.5 |
| `@babel/helper-string-parser` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-validator-identifier` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helper-validator-option` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/helpers` | 7.29.10 | 7.29.17 | 8.1.5 |
| `@babel/parser` | 7.29.9 | 7.29.18 | 8.1.6 |
| `@babel/plugin-transform-react-jsx-self` | 7.29.7 | — | — |
| `@babel/plugin-transform-react-jsx-source` | 7.29.7 | — | — |
| `@babel/runtime` | 7.29.10 | 7.29.17 | 8.1.5 |
| `@babel/template` | 7.29.7 | 7.29.17 | 8.1.5 |
| `@babel/traverse` | 7.29.10 | 7.29.18 | 8.1.6 |
| `@babel/types` | 7.29.8 | 7.29.18 | 8.1.6 |
| `@braintree/sanitize-url` | 7.1.2 | 7.1.2 | — |
| `@bramus/specificity` | 2.4.3 | — | 2.4.5 |
| `@cacheable/memory` | 2.2.0 | 2.2.0 | — |
| `@cacheable/utils` | 2.5.0 | 2.5.0 | — |
| `@chevrotain/cst-dts-gen` | — | 13.2.0 | 13.3.0 |
| `@chevrotain/gast` | — | 13.2.0 | 13.3.0 |
| `@chevrotain/regexp-to-ast` | — | 13.2.0 | 13.3.0 |
| `@chevrotain/types` | 11.1.2 | 13.2.0 | 13.3.0 |
| `@chevrotain/utils` | — | 13.2.0 | 13.3.0 |
| `@csstools/color-helpers` | 6.1.2 | — | 6.1.3 |
| `@csstools/css-calc` | 3.4.3 | — | 3.4.4 |
| `@csstools/css-color-parser` | 4.2.6 | — | 4.2.8 |
| `@csstools/css-parser-algorithms` | 4.0.2 | — | 4.0.3 |
| `@csstools/css-syntax-patches-for-csstree` | 1.1.15 | — | 1.1.17 |
| `@csstools/css-tokenizer` | 4.0.2 | — | 4.0.3 |
| `@esbuild/aix-ppc64` | 0.28.2（可选） | — | — |
| `@esbuild/android-arm` | 0.28.2（可选） | — | — |
| `@esbuild/android-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/android-x64` | 0.28.2（可选） | — | — |
| `@esbuild/darwin-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/darwin-x64` | 0.28.2（可选） | — | — |
| `@esbuild/freebsd-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/freebsd-x64` | 0.28.2（可选） | — | — |
| `@esbuild/linux-arm` | 0.28.2（可选） | — | — |
| `@esbuild/linux-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/linux-ia32` | 0.28.2（可选） | — | — |
| `@esbuild/linux-loong64` | 0.28.2（可选） | — | — |
| `@esbuild/linux-mips64el` | 0.28.2（可选） | — | — |
| `@esbuild/linux-ppc64` | 0.28.2（可选） | — | — |
| `@esbuild/linux-riscv64` | 0.28.2（可选） | — | — |
| `@esbuild/linux-s390x` | 0.28.2（可选） | — | — |
| `@esbuild/linux-x64` | 0.28.2（可选） | — | — |
| `@esbuild/netbsd-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/netbsd-x64` | 0.28.2（可选） | — | — |
| `@esbuild/openbsd-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/openbsd-x64` | 0.28.2（可选） | — | — |
| `@esbuild/openharmony-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/sunos-x64` | 0.28.2（可选） | — | — |
| `@esbuild/win32-arm64` | 0.28.2（可选） | — | — |
| `@esbuild/win32-ia32` | 0.28.2（可选） | — | — |
| `@esbuild/win32-x64` | 0.28.2（可选） | — | — |
| `@eslint-community/eslint-utils` | 4.10.1 | 4.10.1 | — |
| `@eslint-community/regexpp` | 4.12.2 | 4.12.4 | 4.12.4 |
| `@eslint/config-array` | 0.23.5 | 0.23.7 | 0.23.7 |
| `@eslint/config-helpers` | 0.7.0 | 0.7.0 | — |
| `@eslint/core` | 1.2.1 | 1.2.1 | — |
| `@eslint/object-schema` | 3.0.5 | 3.0.5 | — |
| `@eslint/plugin-kit` | 0.7.3 | 0.7.3 | — |
| `@exodus/bytes` | 1.16.0 | 1.16.0 | — |
| `@humanfs/core` | 0.19.2 | 0.19.2 | 0.20.0 |
| `@humanfs/node` | 0.16.8 | 0.16.8 | 0.17.0 |
| `@humanfs/types` | 0.15.0 | 0.15.0 | 0.16.0 |
| `@humanwhocodes/module-importer` | 1.0.1 | 1.0.1 | — |
| `@humanwhocodes/retry` | 0.4.3 | 0.4.3 | — |
| `@iconify/types` | 2.0.0 | 2.0.0 | — |
| `@iconify/utils` | 3.1.7 | 3.1.8 | 3.1.8 |
| `@isaacs/nonrecursive-glob-match` | — | 1.1.0 | — |
| `@jridgewell/gen-mapping` | 0.3.13 | 0.3.13 | — |
| `@jridgewell/remapping` | 2.3.5 | 2.3.5 | — |
| `@jridgewell/resolve-uri` | 3.1.2 | 3.1.3 | 3.1.3 |
| `@jridgewell/sourcemap-codec` | 1.6.0 | 1.6.0 | — |
| `@jridgewell/trace-mapping` | 0.3.31 | 0.3.31 | — |
| `@keyv/bigmap` | 1.3.1 | 1.3.1 | 6.2.0 |
| `@keyv/serialize` | 1.1.1 | 1.1.1 | — |
| `@mermaid-js/parser` | 1.2.1 | 2.0.1 | 2.0.1 |
| `@monaco-editor/loader` | 1.7.0 | 1.7.0 | — |
| `@napi-rs/lzma-linux-x64-gnu` | 1.5.1（可选） | — | — |
| `@nodelib/fs.scandir` | 2.1.5 | 2.1.5 | 4.0.1 |
| `@nodelib/fs.stat` | 2.0.5 | 2.0.5 | 4.0.0 |
| `@nodelib/fs.walk` | 1.2.8 | 1.2.8 | 3.0.1 |
| `@oxc-project/types` | — | 0.161.0 | 0.162.0 |
| `@remix-run/route-pattern` | — | 0.22.1 | 1.1.0 |
| `@rolldown/binding-android-arm-eabi` | — | 1.4.0（可选） | — |
| `@rolldown/binding-android-arm64` | — | 1.4.0（可选） | — |
| `@rolldown/binding-darwin-arm64` | — | 1.4.0（可选） | 1.5.0 |
| `@rolldown/binding-darwin-x64` | — | 1.4.0（可选） | — |
| `@rolldown/binding-freebsd-x64` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-arm-gnueabihf` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-arm64-gnu` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-arm64-musl` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-ppc64-gnu` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-s390x-gnu` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-x64-gnu` | — | 1.4.0（可选） | — |
| `@rolldown/binding-linux-x64-musl` | — | 1.4.0（可选） | — |
| `@rolldown/binding-openharmony-arm64` | — | 1.4.0（可选） | — |
| `@rolldown/binding-wasm32-wasi` | — | 1.4.0（可选） | — |
| `@rolldown/binding-win32-arm64-msvc` | — | 1.4.0（可选） | — |
| `@rolldown/binding-win32-x64-msvc` | — | 1.4.0（可选） | — |
| `@rolldown/pluginutils` | 1.0.0-beta.27 | 1.1.2 | 1.1.2 |
| `@rollup/rollup-android-arm-eabi` | 4.64.7（可选） | — | — |
| `@rollup/rollup-android-arm64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-darwin-arm64` | 4.64.7（可选） | — | 4.70.2 |
| `@rollup/rollup-darwin-x64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-freebsd-arm64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-freebsd-x64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-arm-gnueabihf` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-arm-musleabihf` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-arm64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-arm64-musl` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-loong64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-loong64-musl` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-ppc64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-ppc64-musl` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-riscv64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-riscv64-musl` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-s390x-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-x64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-linux-x64-musl` | 4.64.7（可选） | — | — |
| `@rollup/rollup-openbsd-x64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-openharmony-arm64` | 4.64.7（可选） | — | — |
| `@rollup/rollup-win32-arm64-msvc` | 4.64.7（可选） | — | — |
| `@rollup/rollup-win32-ia32-msvc` | 4.64.7（可选） | — | — |
| `@rollup/rollup-win32-x64-gnu` | 4.64.7（可选） | — | — |
| `@rollup/rollup-win32-x64-msvc` | 4.64.7（可选） | — | — |
| `@standard-schema/spec` | 1.1.0 | — | — |
| `@testing-library/dom` | 10.4.2 | 10.4.2 | — |
| `@types/aria-query` | 5.0.4 | 5.0.4 | — |
| `@types/babel__core` | 7.20.5 | — | — |
| `@types/babel__generator` | 7.27.0 | — | 7.27.1 |
| `@types/babel__template` | 7.4.4 | — | — |
| `@types/babel__traverse` | 7.28.0 | — | — |
| `@types/chai` | 5.2.3 | 5.2.3 | — |
| `@types/d3` | 7.4.3 | 7.4.3 | — |
| `@types/d3-array` | 3.2.2 | 3.2.2 | — |
| `@types/d3-axis` | 3.0.6 | 3.0.6 | — |
| `@types/d3-brush` | 3.0.6 | 3.0.6 | — |
| `@types/d3-chord` | 3.0.6 | 3.0.6 | — |
| `@types/d3-color` | 3.1.3 | 3.1.3 | — |
| `@types/d3-contour` | 3.0.6 | 3.0.6 | — |
| `@types/d3-delaunay` | 6.0.4 | 6.0.4 | — |
| `@types/d3-dispatch` | 3.0.7 | 3.0.7 | — |
| `@types/d3-drag` | 3.0.7 | 3.0.7 | — |
| `@types/d3-dsv` | 3.0.7 | 3.0.7 | — |
| `@types/d3-ease` | 3.0.2 | 3.0.2 | — |
| `@types/d3-fetch` | 3.0.7 | 3.0.7 | — |
| `@types/d3-force` | 3.0.10 | 3.0.10 | — |
| `@types/d3-format` | 3.0.4 | 3.0.4 | — |
| `@types/d3-geo` | 3.1.1 | 3.1.1 | — |
| `@types/d3-hierarchy` | 3.1.7 | 3.1.7 | — |
| `@types/d3-interpolate` | 3.0.4 | 3.0.4 | — |
| `@types/d3-path` | 3.1.1 | 3.1.1 | — |
| `@types/d3-polygon` | 3.0.2 | 3.0.2 | — |
| `@types/d3-quadtree` | 3.0.6 | 3.0.6 | — |
| `@types/d3-random` | 3.0.4 | 3.0.4 | — |
| `@types/d3-scale` | 4.0.9 | 4.0.9 | — |
| `@types/d3-scale-chromatic` | 3.1.0 | 3.1.0 | — |
| `@types/d3-selection` | 3.0.12 | 3.0.14 | 3.0.14 |
| `@types/d3-shape` | 3.2.0 | 3.2.0 | — |
| `@types/d3-time` | 3.0.4 | 3.0.4 | — |
| `@types/d3-time-format` | 4.0.3 | 4.0.3 | — |
| `@types/d3-timer` | 3.0.2 | 3.0.2 | — |
| `@types/d3-transition` | 3.0.9 | 3.0.9 | — |
| `@types/d3-zoom` | 3.0.9 | 3.0.9 | — |
| `@types/deep-eql` | 4.0.2 | 4.0.2 | — |
| `@types/esrecurse` | 4.3.1 | 4.3.1 | — |
| `@types/estree` | 1.0.9 | 1.0.11 | 1.0.11 |
| `@types/geojson` | 7946.0.16 | 7946.0.16 | — |
| `@types/json-schema` | 7.0.15 | 7.0.15 | — |
| `@types/prop-types` | 15.7.15 | — | — |
| `@types/trusted-types` | 2.0.7（可选） | 2.0.7（可选） | — |
| `@typescript-eslint/eslint-plugin` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/parser` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/project-service` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/scope-manager` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/tsconfig-utils` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/type-utils` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/types` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/typescript-estree` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/utils` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@typescript-eslint/visitor-keys` | 8.71.2 | 8.75.0 | 8.75.0 |
| `@upsetjs/venn.js` | 2.0.0 | 2.0.0 | — |
| `@vitest/expect` | 4.1.11 | — | 5.1.2 |
| `@vitest/mocker` | 4.1.11 | 5.1.2 | 5.1.2 |
| `@vitest/pretty-format` | 4.1.11 | — | 5.1.2 |
| `@vitest/runner` | 4.1.11 | — | — |
| `@vitest/snapshot` | 4.1.11 | — | 5.1.2 |
| `@vitest/spy` | 4.1.11 | 5.1.2 | 5.1.2 |
| `@vitest/utils` | 4.1.11 | — | 5.1.2 |
| `@vscode/diff` | — | 0.0.2-145 | 0.0.2-0 |
| `acorn` | 8.19.0 | 8.19.0 | — |
| `acorn-jsx` | 5.3.2 | 5.3.2 | — |
| `ajv` | 6.15.0 | 6.15.0 | 8.20.0 |
| `ansi-regex` | 5.0.1 | 5.0.1 | 6.6.0 |
| `ansi-styles` | 5.2.0、4.3.0 | 5.2.0、4.3.0 | 7.0.0 |
| `aria-query` | 5.3.0 | 5.3.0 | 5.3.2 |
| `assertion-error` | 2.0.1 | 2.0.1 | — |
| `balanced-match` | 4.0.4 | 4.0.4 | 5.0.0 |
| `baseline-browser-mapping` | 2.11.28 | 2.11.43 | 2.11.43 |
| `bcp-47` | — | 3.0.1 | — |
| `bcp-47-match` | — | 3.0.0 | — |
| `bidi-js` | 1.1.0 | — | — |
| `brace-expansion` | 5.0.12 | 5.1.4 | 5.1.4 |
| `braces` | 3.0.3 | 3.0.3 | — |
| `browserslist` | 4.29.3 | 4.29.6 | 4.29.6 |
| `cacheable` | 2.5.0 | 2.5.0 | — |
| `camelcase` | 5.3.1 | 5.3.1 | 10.0.0 |
| `caniuse-lite` | 1.0.30001816 | 1.0.30001832 | 1.0.30001832 |
| `chai` | 6.3.0 | 6.3.0 | — |
| `chevrotain` | — | 13.2.0 | 13.3.0 |
| `cliui` | 6.0.0 | 6.0.0 | 9.0.1 |
| `color-convert` | 2.0.1 | 2.0.1 | 3.1.3 |
| `color-name` | 1.1.4 | 1.1.4 | 2.1.1 |
| `commander` | 15.0.0、7.2.0 | 15.1.0、7.2.0 | 15.1.0 |
| `convert-source-map` | 2.0.0 | 2.0.0 | — |
| `cookie` | 1.1.1 | — | 2.0.2 |
| `cookie-es` | — | 3.1.1 | — |
| `cose-base` | 1.0.3、2.2.0 | 1.0.3、2.2.0 | 2.2.0 |
| `cross-spawn` | 7.0.6 | 7.1.2 | 8.0.0 |
| `css-tree` | 3.2.1 | — | — |
| `css.escape` | 1.5.1 | 1.5.1 | — |
| `csstype` | 3.2.3 | 3.2.4 | 3.2.4 |
| `cytoscape` | 3.34.3 | 3.35.1 | 3.35.1 |
| `cytoscape-cose-bilkent` | 4.1.0 | 4.1.0 | — |
| `cytoscape-fcose` | 2.2.0 | 2.2.0 | — |
| `d3` | 7.9.0 | 7.9.2 | 7.9.2 |
| `d3-array` | 3.2.4、2.12.1 | 3.2.5、2.12.1 | 3.2.5 |
| `d3-axis` | 3.0.0 | 3.0.1 | 3.0.1 |
| `d3-brush` | 3.0.0 | 3.0.1 | 3.0.1 |
| `d3-chord` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-color` | 3.1.0 | 3.1.1 | 3.1.1 |
| `d3-contour` | 4.0.2 | 4.0.3 | 4.0.3 |
| `d3-delaunay` | 6.0.4 | 6.0.6 | 6.0.6 |
| `d3-dispatch` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-drag` | 3.0.0 | 3.0.1 | 3.0.1 |
| `d3-dsv` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-ease` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-fetch` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-force` | 3.0.0 | 3.0.1 | 3.0.1 |
| `d3-format` | 3.1.2 | 3.1.3 | 3.1.3 |
| `d3-geo` | 3.1.1 | 3.1.2 | 3.1.2 |
| `d3-hierarchy` | 3.1.2 | 3.1.3 | 3.1.3 |
| `d3-interpolate` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-path` | 3.1.0、1.0.9 | 3.1.1、1.0.9 | 3.1.1 |
| `d3-polygon` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-quadtree` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-random` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-sankey` | 0.12.3 | 0.12.3 | — |
| `d3-scale` | 4.0.2 | 4.0.3 | 4.0.3 |
| `d3-scale-chromatic` | 3.1.0 | 3.1.1 | 3.1.1 |
| `d3-selection` | 3.0.0 | 3.0.1 | 3.0.1 |
| `d3-shape` | 1.3.7、3.2.0 | 1.3.7、3.2.1 | 3.2.1 |
| `d3-time` | 3.1.0 | 3.1.1 | 3.1.1 |
| `d3-time-format` | 4.1.0 | 4.1.1 | 4.1.1 |
| `d3-timer` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-transition` | 3.0.1 | 3.0.2 | 3.0.2 |
| `d3-zoom` | 3.0.0 | 3.0.1 | 3.0.1 |
| `dagre-d3-es` | 7.0.14 | 7.0.14 | 7.1.0 |
| `data-urls` | 7.0.0 | 8.0.0 | 8.0.0 |
| `dayjs` | 1.11.23 | 1.11.23 | — |
| `debug` | 4.4.3 | 4.4.3 | — |
| `decamelize` | 1.2.0 | 1.2.0 | 7.0.0 |
| `decimal.js` | 10.6.0 | 10.6.0 | — |
| `deep-is` | 0.1.4 | 0.1.4 | — |
| `delaunator` | 5.1.0 | 5.1.0 | — |
| `dequal` | 2.0.3 | 2.0.3 | — |
| `detect-libc` | — | 2.1.2 | — |
| `dijkstrajs` | 1.0.3 | 1.0.3 | — |
| `dom-accessibility-api` | 0.6.3、0.5.16 | 0.6.3、0.5.16 | 0.7.1 |
| `dompurify` | 3.4.17 | 3.5.1、3.4.17 | 3.5.1 |
| `electron-to-chromium` | 1.5.456 | 1.5.505 | 1.5.505 |
| `elkjs` | — | 0.12.2 | — |
| `emoji-regex` | 8.0.0 | 8.0.0 | 11.0.0 |
| `entities` | 8.1.0 | 9.0.0 | 9.0.0 |
| `es-module-lexer` | 2.3.2 | 2.3.2 | 3.0.5 |
| `es-toolkit` | 1.52.0 | 1.53.2 | 1.53.2 |
| `esbuild` | 0.28.2 | — | — |
| `escalade` | 3.2.0 | 3.2.0 | — |
| `escape-string-regexp` | 4.0.0 | 4.0.0 | 5.0.0 |
| `eslint-scope` | 9.1.2 | 9.1.2 | — |
| `eslint-visitor-keys` | 3.4.3、5.0.1 | 3.4.3、5.0.1 | 5.0.1 |
| `espree` | 11.2.0 | 11.2.0 | — |
| `esquery` | 1.7.0 | 1.7.0 | — |
| `esrecurse` | 4.3.0 | 4.3.0 | — |
| `estraverse` | 5.3.0 | 5.3.0 | — |
| `estree-walker` | 3.0.3 | 3.0.3 | — |
| `esutils` | 2.0.3 | 2.0.3 | — |
| `expect-type` | 1.4.0 | 1.4.0 | — |
| `fast-deep-equal` | 3.1.3 | 3.1.3 | — |
| `fast-glob` | 3.3.3 | 3.3.3 | — |
| `fast-json-stable-stringify` | 2.1.0 | 2.1.0 | — |
| `fast-levenshtein` | 2.0.6 | 2.0.6 | 3.0.0 |
| `fastdom` | 1.0.12 | — | — |
| `fastq` | 1.20.3 | 1.20.3 | — |
| `fdir` | 6.5.0 | 6.5.0 | — |
| `file-entry-cache` | 11.1.5 | 11.1.5 | — |
| `fill-range` | 7.1.1 | 7.1.1 | — |
| `find-up` | 5.0.0、4.1.0 | 5.0.0、4.1.0 | 8.0.0 |
| `flat-cache` | 6.1.23 | 6.1.23 | — |
| `flatted` | 3.4.4 | 3.6.1 | 3.6.1 |
| `fsevents` | 2.3.3（可选） | 2.3.3（可选） | — |
| `gensync` | 1.0.0-beta.2 | 1.0.0-beta.2 | — |
| `get-caller-file` | 2.0.5 | 2.0.5 | — |
| `glob-parent` | 5.1.2、6.0.2 | 5.1.2、6.0.2 | 7.0.0 |
| `hachure-fill` | 0.5.2 | 0.5.2 | — |
| `hashery` | 1.5.1 | 1.5.1 | 3.0.6 |
| `hermes-estree` | 0.25.1 | 0.25.1 | 0.37.0 |
| `hermes-parser` | 0.25.1 | 0.25.1 | 0.37.0 |
| `hookified` | 1.15.1、2.2.0 | 1.15.1、2.2.0 | 3.3.0 |
| `html-encoding-sniffer` | 6.0.0 | 7.0.0 | 7.0.0 |
| `iconv-lite` | 0.6.3 | 0.6.3 | 0.7.3 |
| `ignore` | 7.0.12、5.3.2 | 7.0.17、5.3.2 | 7.0.17 |
| `import-meta-resolve` | 4.2.0 | 4.2.0 | — |
| `imurmurhash` | 0.1.4 | 0.1.4 | — |
| `indent-string` | 4.0.0 | 4.0.0 | 6.0.0 |
| `internmap` | 1.0.1、2.0.3 | 1.0.1、2.0.3 | 2.0.3 |
| `is-alphabetical` | — | 2.0.1 | — |
| `is-alphanumerical` | — | 2.0.1 | — |
| `is-decimal` | — | 2.0.1 | — |
| `is-extglob` | 2.1.1 | 2.1.1 | — |
| `is-fullwidth-code-point` | 3.0.0 | 3.0.0 | 5.1.0 |
| `is-glob` | 4.0.3 | 4.0.3 | — |
| `is-number` | 7.0.0 | 7.0.0 | — |
| `is-potential-custom-element-name` | 1.0.1 | 1.0.1 | — |
| `isexe` | 2.0.0 | 2.0.0 | 4.0.0 |
| `js-tokens` | 4.0.0 | 4.0.0 | 10.0.2 |
| `jsesc` | 3.1.0 | 3.1.0 | — |
| `json-schema-traverse` | 0.4.1 | 0.4.1 | 1.0.0 |
| `json-stable-stringify-without-jsonify` | 1.0.1 | 1.0.1 | — |
| `json5` | 2.2.3 | 2.2.3 | — |
| `keyv` | 5.6.0 | 5.6.0 | 6.2.0 |
| `khroma` | 2.1.0 | 2.1.0 | — |
| `layout-base` | 2.0.1、1.0.2 | 2.0.1、1.0.2 | 2.0.1 |
| `levn` | 0.4.1 | 0.4.1 | — |
| `lightningcss-android-arm64` | — | 1.33.0（可选） | — |
| `lightningcss-darwin-arm64` | — | 1.33.0（可选） | — |
| `lightningcss-darwin-x64` | — | 1.33.0（可选） | — |
| `lightningcss-freebsd-x64` | — | 1.33.0（可选） | — |
| `lightningcss-linux-arm-gnueabihf` | — | 1.33.0（可选） | — |
| `lightningcss-linux-arm64-gnu` | — | 1.33.0（可选） | — |
| `lightningcss-linux-arm64-musl` | — | 1.33.0（可选） | — |
| `lightningcss-linux-x64-gnu` | — | 1.33.0（可选） | — |
| `lightningcss-linux-x64-musl` | — | 1.33.0（可选） | — |
| `lightningcss-win32-arm64-msvc` | — | 1.33.0（可选） | — |
| `lightningcss-win32-x64-msvc` | — | 1.33.0（可选） | — |
| `locate-path` | 6.0.0、5.0.0 | 6.0.0、5.0.0 | 8.0.0 |
| `lodash-es` | 4.18.1 | 4.18.1 | — |
| `loose-envify` | 1.4.0 | — | — |
| `lru-cache` | 11.5.3、5.1.1 | 11.6.0、5.1.1 | 11.6.0 |
| `lz-string` | 1.5.0 | 1.5.0 | — |
| `magic-string` | 0.30.21 | 1.4.5 | 1.4.5 |
| `marked` | 16.4.2、14.0.0 | 18.4.1、16.4.2、14.0.0 | 18.4.1 |
| `mdn-data` | 2.27.1 | — | 2.38.1 |
| `merge2` | 1.4.1 | 1.4.1 | — |
| `micromatch` | 4.0.8 | 4.0.8 | — |
| `min-indent` | 1.0.1 | 1.0.1 | — |
| `minimatch` | 10.2.6 | 11.0.12 | 11.0.12 |
| `ms` | 2.1.3 | 2.1.3 | — |
| `nanoid` | 3.3.20 | 3.3.20 | 6.0.2 |
| `napi-windows-process-start-time` | — | 0.1.0（可选） | — |
| `natural-compare` | 1.4.0 | 1.4.0 | — |
| `node-releases` | 2.0.59 | 2.0.68 | 2.0.68 |
| `obug` | 2.2.1 | 3.0.0 | 3.0.0 |
| `optionator` | 0.9.4 | 0.9.4 | — |
| `p-limit` | 3.1.0、2.3.0 | 3.1.0、2.3.0 | 7.3.3 |
| `p-locate` | 5.0.0、4.1.0 | 5.0.0、4.1.0 | 7.0.0 |
| `p-try` | 2.2.0 | 2.2.0 | 3.0.0 |
| `package-manager-detector` | 1.9.0 | 1.10.0 | 1.10.0 |
| `parse5` | 8.0.1 | 8.1.1 | 8.1.1 |
| `parse5-parser-stream` | — | 8.1.1 | — |
| `path-data-parser` | 0.1.0 | 0.1.0 | — |
| `path-exists` | 4.0.0 | 4.0.0 | 5.0.0 |
| `path-key` | 3.1.1 | 3.1.1 | 4.0.0 |
| `pathe` | 2.0.3 | — | — |
| `picocolors` | 1.1.1 | 1.1.1 | — |
| `picomatch` | 2.3.2、4.0.7 | 2.3.2、4.0.7 ×3 | 4.0.7 |
| `playwright-core` | 1.65.2 | 1.65.2 | — |
| `pngjs` | 5.0.0 | 5.0.0 | 7.0.0 |
| `points-on-curve` | 0.2.0 | 0.2.0 | 1.0.1 |
| `points-on-path` | 0.2.1 | 0.2.1 | — |
| `postcss` | 8.5.30 | 8.5.34 | 8.5.34 |
| `postcss-selector-parser` | 7.2.1 | 7.2.1 | — |
| `prelude-ls` | 1.2.1 | 1.2.1 | — |
| `pretty-format` | 27.5.1 | 27.5.1 | 30.5.1 |
| `punycode` | 2.3.1 | 2.3.1 | — |
| `purgecss` | 9.1.0 | 9.1.0 | — |
| `qified` | 0.10.1 | 0.10.1 | 0.13.3 |
| `queue-microtask` | 1.2.3 | 1.2.3 | — |
| `react-is` | 17.0.2 | 17.0.2 | 19.3.1 |
| `react-refresh` | 0.17.0 | — | 0.19.0 |
| `redent` | 3.0.0 | 3.0.0 | 4.0.0 |
| `require-directory` | 2.1.1 | 2.1.1 | — |
| `require-from-string` | 2.0.2 | — | — |
| `require-main-filename` | 2.0.0 | 2.0.0 | — |
| `reusify` | 1.1.0 | 1.1.0 | — |
| `robust-predicates` | 3.0.3 | 3.0.3 | — |
| `rollup` | 4.64.7 | — | 4.70.2 |
| `roughjs` | 4.6.6 | 4.6.6 | — |
| `run-parallel` | 1.2.0 | 1.2.0 | — |
| `rw` | 1.3.3 | 1.3.3 | — |
| `safer-buffer` | 2.1.2 | 2.1.2 | — |
| `saxes` | 6.0.0 | 6.0.0 | — |
| `scheduler` | 0.23.2 | 0.28.0 | 0.28.0 |
| `semver` | 7.8.5、6.3.1 | 7.8.6、6.3.2 | 7.8.6 |
| `set-blocking` | 2.0.0 | 2.0.0 | — |
| `set-cookie-parser` | 2.7.2 | — | 4.0.0 |
| `shebang-command` | 2.0.0 | 2.0.0 | — |
| `shebang-regex` | 3.0.0 | 3.0.0 | 4.0.0 |
| `siginfo` | 2.0.0 | — | — |
| `source-map-js` | 1.2.2 | 1.3.0 | 1.3.0 |
| `stackback` | 0.0.2 | — | — |
| `state-local` | 1.0.7 | 1.0.7 | — |
| `std-env` | 4.3.0 | 4.3.0 | — |
| `strictdom` | 1.0.1 | — | — |
| `string-width` | 4.2.3 | 4.2.3 | 9.0.0 |
| `strip-ansi` | 6.0.1 | 6.0.1 | 7.2.0 |
| `strip-indent` | 3.0.0 | 3.0.0 | 4.1.1 |
| `stylis` | 4.4.0 | 4.4.0 | — |
| `symbol-tree` | 3.2.4 | — | — |
| `tinybench` | 2.9.0 | 6.2.5 | 6.2.5 |
| `tinyexec` | 1.3.1 | 1.5.1 | 1.5.1 |
| `tinyglobby` | 0.2.17 | 0.2.17 | — |
| `tinyrainbow` | 3.2.0 | — | 3.2.1 |
| `tldts` | 7.4.18 | 7.6.6 | 7.6.6 |
| `tldts-core` | 7.4.18 | 7.6.6 | 7.6.6 |
| `to-regex-range` | 5.0.1 | 5.0.1 | — |
| `tough-cookie` | 6.0.2 | 6.1.0 | 6.1.0 |
| `tr46` | 6.0.0 | 7.0.0 | 7.0.0 |
| `ts-api-utils` | 2.5.0 | 2.5.0 | — |
| `ts-dedent` | 2.3.0 | 2.3.0 | — |
| `type-check` | 0.4.0 | 0.4.0 | — |
| `undici` | 7.30.0 | 8.14.1 | 8.14.1 |
| `undici-types` | 7.24.6 | 7.24.6 | 8.14.1 |
| `update-browserslist-db` | 1.3.4 | 1.4.0 | 1.4.0 |
| `uri-js` | 4.4.1 | 4.4.1 | — |
| `util-deprecate` | 1.0.2 | 1.0.2 | — |
| `uuid` | 14.0.3 | — | — |
| `w3c-xmlserializer` | 5.0.0 | 6.0.0 | — |
| `webidl-conversions` | 8.0.1 | 8.0.1 | — |
| `whatwg-mimetype` | 5.0.0 | 5.0.0 | — |
| `whatwg-url` | 16.0.1 | 17.3.1 | 17.3.1 |
| `which` | 2.0.2 | 2.0.2 | 7.0.0 |
| `which-module` | 2.0.1 | 2.0.1 | — |
| `why-is-node-running` | 2.3.0 | 3.2.1 | 3.2.3 |
| `word-wrap` | 1.2.5 | 1.2.5 | — |
| `wrap-ansi` | 6.2.0 | 6.2.0 | 10.0.2 |
| `xml-name-validator` | 5.0.0 | 5.0.0 | — |
| `xmlchars` | 2.2.0 | 2.2.0 | — |
| `y18n` | 4.0.3 | 4.0.3 | 5.0.8 |
| `yallist` | 3.1.1 | 3.1.1 | 5.0.0 |
| `yargs` | 15.4.1 | 15.4.1 | 18.2.1 |
| `yargs-parser` | 18.1.3 | 18.1.3 | 22.0.0 |
| `yocto-queue` | 0.1.0 | 0.1.0 | 1.2.2 |
| `zod` | 4.6.7 | 4.6.7 | — |
| `zod-validation-error` | 4.0.2 | 4.0.2 | 5.0.0 |

</details>

## Finalization Audit

复核日期为 2026 年 12 月 10 日（北京时间）。上文是上一轮实施记录，本节记录随后对工作区的独立验收。依赖清单和 lockfile 保持升级后的版本。

### Monaco 与 DOMPurify

`npm ls dompurify monaco-editor` 确认根与 Mermaid 使用 DOMPurify 3.5.1。最新稳定的 Monaco 0.58.0 在清单中精确要求 3.4.17，且在 ESM 源码中内嵌同版本。官方 registry 的 0.59.0 是开发版。升级根包或单独覆盖 npm 依赖图只能改变 npm 解析，内嵌文件仍由 Monaco 提供。本次保留现有 Vite 别名与独立实例，等待 Monaco 的稳定版同时更新依赖与内嵌文件。[Monaco 稳定版](https://github.com/microsoft/monaco-editor/releases/tag/v0.58.0) · [官方包清单](https://registry.npmjs.org/monaco-editor/0.58.0)

| 公告 | 严重度 | 受影响版本与路径 | 修复及本次结论 |
| --- | --- | --- | --- |
| [GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) / CVE-2026-140391 | 中危 | `<3.4.18`，`node_modules/monaco-editor/node_modules/dompurify` 为 3.4.17 | 最早修复 3.4.18。锁文件仍受标记，生产 Web 和 MV3 的运行时已使用 3.5.1 |
| [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) / CVE-2026-144292 | 高危 | `<3.5.0`，同一嵌套路径 | 最早修复 3.5.0。锁文件仍受标记，生产 Web 和 MV3 的运行时已使用 3.5.1 |

两个公告的必要条件包括用 `SAFE_FOR_TEMPLATES: true` 消毒攻击者可控的 HTML，使用会重新解析的 HTML sink，并交给会执行该语法的模板编译器。Forge 的 Monaco 消毒调用构造自己的标签、属性和协议许可规则，未开启 `SAFE_FOR_TEMPLATES`。Forge 的 Markdown 通过 Marked 生成 HTML 再使用 DOMPurify 的 HTML profile。Mermaid 的 SVG 在 `strict` 模式下通过 DOMPurify，图表数据由 Mermaid 解释。这些路径中未发现 Vue/AngularJS 一类下游模板编译步骤。判断针对 Forge 当前产物及调用链。

- 检查了本地 Monaco ESM 入口、惰性加载模块、`domSanitize.js`、动态模块和 Worker。Monaco 的唯一源码 sanitizer 导入是 `./dompurify/dompurify.js`，由 Vite 指向 `src/monaco/domPurify.ts`。Web 和 Chrome 的 sourcemap 构建分别检查了 217 和 216 个 JS 映射，两个目标各含 8 个 Worker 映射。仅主线程的编辑器桥和根 DOMPurify 模块命中，未发现 Worker 或备用入口打包旧实现。
- Chromium 使用真实生产 Web 和加载后的 MV3 扩展。测试在真实 Monaco 注册悬浮提示，检查正常加粗与安全链接保留、惰性 `iframe` 被剔除。检查实际加载的 DOMPurify 模块版本，并在共享实例上安装观察 hook。Monaco 悬浮提示未调用或清除该 hook，共享实例之后仍能执行它并过滤惰性标记。Markdown 端也验证普通标题、KaTeX 与内嵌 Mermaid 成功渲染，惰性 `iframe` 元素未进入预览 DOM。测试使用数据标记并检查输出结构。
- 测试遍历两个目标的全部生产 JavaScript，包括 Worker 与扩展后台脚本，检查没有 3.4.17 的版本标记，每份产物只有一个 sanitizer 实现分包，Monaco 的编辑器分包实际引用同一分包。独立实例共享同一实现代码。
- npm 全量与生产审计仍各为 0 严重、1 高、1 中。高危包条目聚合了表中两条公告。中危条目是 npm 给 `node_modules/monaco-editor` 的传递依赖标记，并非新增的独立公告。保留审计结果供后续跟踪。

### Firefox、WebKit 和 Safari

- 本机为 macOS 27.2.1（26B131）ARM64，Playwright 1.65.2。Firefox 159.0 的 Playwright 构建号为 1572，可执行文件为 ARM64，包声明最低 macOS 10.15。默认 `TMPDIR` 与所建 profile 归当前用户。未发现 `MOZ_*`、`XRE_*` 或 Playwright 环境变量覆盖原始浏览器路径。
- 用 `PLAYWRIGHT_BROWSERS_PATH=<新目录> npx playwright install firefox` 重新下载到独立目录。最小测试用 `firefox.launch()` 打开 data URL，默认缓存和新下载均在加载应用前退出。对 `/private/tmp` 的新 profile 使用 `launchPersistentContext` 仍失败，新下载 stderr 同时记录 `sandbox_extension_issue_file_to_process … Operation not permitted` 和 `Could not find profile folder`。有界面的最小测试也在浏览器进程退出时中止。
- `FORGE_BROWSER=firefox PLAYWRIGHT_BROWSERS_PATH=<新目录> node --test scripts/tool-regression.browser.mjs` 到启动阶段即失败，应用断言未执行。生产回归套件支持在正常的 Playwright Firefox 环境中直接运行。
- `FORGE_BROWSER=webkit node --test scripts/tool-regression.browser.mjs` 使用 Playwright WebKit 27.2，通过 23 个检查，跳过 Chromium 专属的 MV3 测试。真实 Safari 与 Safari 17.4 最低版本未测试。

### Pages 生产托管和入口覆盖

使用本次构建的 `dist/web`，由 Node HTTP 静态服务器挂载在 `/tools/`。目录地址自动补斜杠，缺失路径返回 404，无 SPA fallback。Chromium 和 WebKit 对每个地址直接导航、核对实际返回的静态 HTML、检查页面渲染并刷新。11 个独立入口由首页加 10 个工具组成。检查了各入口的 JS/CSS 地址、路由懒加载、JSON Worker、QR Worker、正则 Worker、Mermaid 和 Lottie 资源。浏览器测试收集控制台错误、警告及本地请求失败。

在 WebKit 中，标题刚出现就立即刷新时，曾复现即将离开的 JSON 页面输出 Monaco Worker 加载警告。刷新后的页面能重新创建 Worker。入口用例在刷新前后等待编辑器就绪，并在 JSON 页面实际触发一次语法诊断。功能用例也验证语法诊断能在输入有效 JSON 后清除。保留原有控制台错误和警告断言。快速刷新仍可能中断上一份文档的 Worker 初始化。

| 生产地址 | 页面 | Chromium 与 WebKit 浏览器验证 |
| --- | --- | --- |
| `/tools/` | 首页 | 工具导航、Settings 主题切换、搜索跳转 |
| `/tools/json/` | JSON Format | 编辑、格式化、JSON Worker URL、语法诊断、刷新恢复草稿 |
| `/tools/scratch-pad/` | Scratch Pad | Monaco 文本、切换标签后恢复原文本 |
| `/tools/folder-workspace/` | Folder Workspace | 实际目录快照导入、文件树、打开文件 |
| `/tools/code-diff/` | Code Diff | 编辑原始与修改文本、切换统一视图 |
| `/tools/url-codec/` | Encode / Decode | Base64 编码与解码往返 |
| `/tools/qr-code/` | QR Code | 生成 PNG、上传同一图片并由 Worker 解码 |
| `/tools/mermaid/` | Mermaid / Markdown | 默认流程图、思维导图、KaTeX、Markdown 消毒、内嵌图和显式 ELK |
| `/tools/timestamp/` | Timestamp Converter | 时间戳转换与时区选择 |
| `/tools/regex/` | Regex Tester | 正则 Worker 返回双匹配 |
| `/tools/lottie/` | Lottie Player | 本地示例 SVG、暂停和重新播放 |

`actionlint -color=false .github/workflows/deploy.yml` 通过。推送到 main 可触发实际部署，PR 执行构建和检查。`github-pages` artifact 名称同时适用于 Pages 部署和 Go 打包。上传 action 将 `dist/web` 的目录内容直接放进 `artifact.tar`，Go job 解包布局相同。部署 job 设置了 Pages 与 ID token 权限。只读确认当前网站 `/tools/json` 和 `/tools/folder-workspace` 返回 301 并落到带斜杠的 200 路径，随机不存在的路径返回 404。GitHub API 最新成功部署仍是基线 `adaaee2`。当前未提交的升级产物仅通过本地生产托管验证。[公开部署记录](https://api.github.com/repos/RongStudy/tools/deployments/8275166707/statuses) · [Pages 上传 action](https://github.com/actions/upload-pages-artifact/blob/v5/action.yml)

### 性能复测

使用独立 checkout 的 `adaaee2` 产物与本轮实际生产产物。各 JS 文件单独用 Node zlib gzip。首页用 Chromium 新上下文记录至网络空闲的本地 JS 请求。下面的来源归因使用 sourcemap 的生成字节跨度，单位为未 gzip 的 KiB，取近似值。

| Web 指标 | 基线 | 本轮 |
| --- | ---: | ---: |
| 全部 JS 文件 | 199 | 234 |
| 全部 JS gzip 合计 | 4,892.0 KiB | 5,479.8 KiB |
| 首页 JS 请求 | 3 | 4 |
| 首页 JS gzip 合计 | 101.6 KiB | 124.4 KiB |
| 首页 React DOM 的 JS 生成字节 | 158.6 KiB | 201.4 KiB |
| 首页 React 核心的 JS 生成字节 | 7.3 KiB | 7.9 KiB |
| 首页 Router 及路由依赖的 JS 生成字节 | 34.7 KiB | 35.5 KiB |
| ELK 懒加载分包 | — | 451.4 KiB gzip |

首页增长主要来自 React DOM，Router 的贡献小于 1 KiB。ELK 约占全站 JS gzip 增量的 77%。首页与未进入相关工具的路由未预加载 Monaco、Mermaid 或 Lottie。Mermaid 默认流程图和思维导图未请求 ELK，显式设为 `layout: elk` 的文件触发下载并生成图。物理分包和 npm 依赖树都确认 React 与 React DOM 各一份。首页没有额外的 core-js、regenerator 或 Babel runtime。保留 Vite 的 modulepreload 辅助代码。

WebKit 曾报告路由动态加载又预加载已执行的应用入口。现在 Web 为入口使用专用文件名，只从 JS 动态导入的 preload 列表排除同一个入口，保留依赖本身及其他 JS/CSS 的预加载。WebKit 生产回归复测未再出现该警告。压缩体积仍保留上述增长。

### Go 和最终回归

`go.mod` 仍声明 `go 1.26.0`，没有第三方 Go 依赖。Go 1.26.11 和 1.27.5 各自用 `GOTOOLCHAIN=local` 执行 `go build ./...`、`go vet ./...`、`go test -count=1 ./...` 和 `go test -race -count=1 ./...`。两版本均用 `CGO_ENABLED=0` 交叉编译 darwin/arm64、darwin/amd64、windows/amd64、windows/arm64 和 linux/amd64，并检查生成文件的工具链版本。实际运行两版 macOS ARM64 二进制，验证 11 个 HTML 入口和 234 个 JS 文件的 HTTP 响应与最终 Web 产物字节一致。CI 的 `go-check` 增加 1.26.x / 1.27.x 矩阵，发行产物继续用 1.27.x。

最终回归中，Mermaid 拖入带文件句柄的用例曾在新标签出现后、聚焦 effect 执行前断言失败。文件已加载，标签已选中。拖入和文件选择两条用例现在等待焦点实际移到新标签，保留焦点和保存状态断言。使用 Node 24.24.0 / npm 12.2.3 从锁文件重新安装后，两轮完整 `npm test` 均为 495 项通过。

| Check | Result | Evidence | Remaining Issues |
| --- | --- | --- | --- |
| DOMPurify runtime security | PASS | `npm run test:browser` 使用真实 Web / MV3 Monaco 悬浮提示、共享 hook、Markdown 惰性 DOM 断言及全 JS 扫描。Worker 和懒加载路径的 sourcemap 检查通过 | 上游稳定包仍需更新内嵌 sanitizer |
| npm security audit | WARN | `npm audit --registry=https://registry.npmjs.org --json` 和对应 `--omit=dev` 均返回 1 高、1 中。依赖路径和可达性见上文 | 保留 npm 告警，已实测生产产物使用 3.5.1 |
| Firefox | BLOCKED | 全新 Playwright Firefox 159.0 安装，最小启动测试和应用套件均在浏览器启动阶段退出 | 应用断言需在 Firefox 可启动的环境运行 |
| WebKit | PASS | `FORGE_BROWSER=webkit node --test scripts/tool-regression.browser.mjs`，23 通过，1 个 MV3 检查按平台跳过 | 覆盖 Playwright WebKit 27.2。初始化期间立即刷新可能导致即将离开的页面输出 Worker 警告 |
| Real Safari | NOT TESTED | 本轮执行了 Playwright WebKit | Safari 本体和旧版未验证 |
| Pages production path | PASS | 无 SPA fallback 的 `/tools/` 静态托管，实际资源、Worker 与 404 验证通过。工作流静态检查通过 | 最新升级未部署到远端 |
| 11-entry coverage | PASS | Chromium 与 WebKit 均直接打开并刷新 11 个入口，同时验证 10 项工具操作 | — |
| Performance | WARN | 首页 101.6 → 124.4 KiB gzip。默认场景无 ELK 请求，重复入口预加载已移除 | 仍有部分大分包警告 |
| Go 1.26 | PASS | 1.26.11 构建、vet、普通与 race tests、五目标编译、本机启动均通过 | 非本机目标已编译 |
| Go 1.27 | PASS | 1.27.5 同等检查通过，`npm run build:go` 也通过 | 非本机目标已编译 |
| Full regression suite | PASS | `npm ci --strict-peer-deps --registry=https://registry.npmjs.org --no-audit` 安装 410 个包。`npm ls --all`、React 与 Monaco peer 检查、两个 TS 检查、ESLint、495 个 Vitest 检查、50 个 Chromium 浏览器检查及 Web/Chrome 生产构建均通过 | Firefox 和远程部署限制见各自条目 |

**READY WITH WARNINGS**。生产 Web、Chrome 扩展和 Go 启动器已有可运行的本地验证。剩余发布风险是 Monaco 的依赖图告警、Firefox/Safari 浏览器环境覆盖缺口及远端部署尚未执行。
