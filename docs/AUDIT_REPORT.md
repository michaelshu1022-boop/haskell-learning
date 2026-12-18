# `/home/box/haskell-learning` 独立全面代码与内容审查报告

- **审查对象**：`/home/box/haskell-learning`（Haskell 交互式学习专著 Web 应用）
- **审查日期**：2026-12-18
- **审查方式**：多子代理并行独立审计（只读模式，未修改任何业务代码与构建产物，未执行 `git push` 或线上部署）
- **审查覆盖域**：
  1. Haskell 语义与 Hackage 准确性（`chapters.ts`、`hackageSignatures.ts`、`docs/HACKAGE_VERIFICATION.md`、`LYAH_TOC.md`）
  2. 交互实验室算法与状态机（`foldSimulator.ts`、`monadSimulator.ts`、`microSimulators.ts` 及 `FoldLab.vue`、`MonadLab.vue`、`MicroLabs.vue`、`ChapterReader.vue`）
  3. 网页 GHCi 集成与安全（`server/ghci-proxy.mjs`、`src/services/ghciEngine.ts`、`src/components/GhciWorkbench.vue`、`scripts/dev-full.mjs`、`docs/GHCI_FEASIBILITY.md`）
  4. Manim Community 动画与媒体集成（`manim_scenes/*.py`、`public/animations/manifest.json`、3 个 `.mp4` 文件及 `AnimationShowcase.vue`）
  5. 前端工程、GSAP 动效、设计规范与构建体检（`useGsap.ts`、`tokens.css`、`global.css`、`App.vue`、核心组件、`DESIGN.md`、`SITE.md`、`vite.config.ts`）

---

## 执行摘要与验证快照

### 1. 问题分级统计

| 严重级别 | 数量 | 核心风险概览 |
| :--- | :---: | :--- |
| **P0（严重阻断 / 安全漏洞 / 核心错误）** | **14** | GSAP `clearProps: 'transform'` 导致三处核心 SVG 图表坍缩至 `(0,0)`；缺失 `ScrollTrigger.refresh()` 导致下方板块可能永久不可见；Playground `:t` 多态函数必报 `Ambiguous type variable`；本地 GHCi 沙盒多处高危绕过与 `CORS: *` 本地回环跨站风险；本地 GHCi 报错静默丢失与畸形 JSON 致代理崩溃；32 个章节示例中有 12 个、8 个实验室 GHCi 片段在默认离线引擎直接报错；第六/十章预期输出有误；Fold 无限流与多处负数括号语法错误；Zipper `modify` 破坏 `Tree Char`；Manim 视频缺失 `WHNF: 6`、`Just 8` 及 4 次 Breadcrumbs 弧线飞入全部失效 |
| **P1（明显缺陷 / 体验与工程问题）** | **20** | 单体 JS `689.74 kB` 触发分包警告；多处 GSAP 上下文/定时器泄漏与 `<KeepAlive>` 后台动画空转；`--ink-muted` 对比度未达 WCAG AA；ARIA 与移动端 44px 热区不合规；`foldl`/`foldl'` 惰性与 WHNF 建模偏差；Applicative Step 1 SVG 丢值盒；Either/Writer/State/反例模式边界缺陷；章节跳实验室未透传 `initialTab`；Playground 多行/IO 包装失败、无并发限流、非 2xx 误判成功；Manim 虚线外框消失、文字压边框、`/animations/` 硬编码路径与教学示例双模矛盾 |
| **P2（优化建议 / 细节完善）** | **12** | 非合成 CSS 过渡、`index.html` 缺 favicon 与衬线伪粗体、缺少 URL Hash 同步、文档标题大纲不统一、`hackageSignatures.ts` 与 `HACKAGE_VERIFICATION.md` 局部严谨度提升、Manim 中文字体回退与字幕同步、GHCi 终端多行历史翻页与 IME `Escape` 兼容、文档参数同步、实验室交互微调 |

### 2. 自动化与实测验证快照

- **TypeScript / Vue 类型检查**（`npm run typecheck`）：退出码 `0`，零报错（注：`tsconfig.json` 关闭了 `noUnusedLocals`/`noUnusedParameters`）。
- **生产构建体检**（`npx vite build --outDir /tmp/audit-vite-dist`，未触碰工作区 `dist/`）：
  - `index.html`：`1.18 kB`（gzip `0.72 kB`）
  - `assets/index-*.css`：`132.72 kB`（gzip `20.42 kB`）
  - `assets/index-*.js`：`689.74 kB`（gzip `232.24 kB`）—— **触发 Vite `> 500 kB` 分包警告**
- **只读离线求值矩阵实测**：
  - 全部 14 章 32 条示例代码逐一在 `evaluateOfflineHaskell` 中校验：**12 条报错、2 条输出与 `expectedOutput` 不一致**（含 1 处真实算术错、1 处浮点精度差、1 处 `Integer` 默认化不符）。
  - Monad 三定律 576 组全组合矩阵实测：全部 288 组标准实例成立，但负数参数 `x = -1` 导致 9 组 `ghciCode` 中 7 组语法报错。
- **Manim 媒体 `ffprobe` 与逐帧目视审查**：
  - `fold_reduction.mp4`：`657 KB`，1280×720 @ 30fps，H.264 High L3.1，`yuv420p`，无音轨，faststart 正常，实测时长 `14.57s`（`manifest.json` 写 `0:15`，组件默认写 `0:16`）。
  - `functor_applicative_monad.mp4`：`543 KB`，1280×720 @ 30fps，H.264 High L3.1，`yuv420p`，无音轨，faststart 正常，实测时长 `15.67s`（`manifest.json` 写 `0:16`，组件默认写 `0:18`）。
  - `zipper_navigation.mp4`：`538 KB`，1280×720 @ 30fps，H.264 High L3.1，`yuv420p`，无音轨，faststart 正常，实测时长 `12.50s`（`manifest.json` 写 `0:13`，组件默认写 `0:14`）。
  - 共抽取 28 张关键帧 PNG 逐帧核验，定位 3 处 P0 与 3 处 P1 实锤渲染缺陷。
- **实时浏览器自动化说明**：本次审计已成功拉起 `ghci-proxy`（`127.0.0.1:4177`）与 `vite preview`（`127.0.0.1:4174`），但调用内置 `browser` 子代理执行实时页面巡检时遭遇上游 API 区域限制错误（`FAILED_PRECONDITION (code 400): User location is not supported for the API use`），故本次未能采集浏览器自动化控制台截图与移动端实拍图；所有涉及 DOM/GSAP/CSS 的 P0/P1 结论均已基于源码与依赖库实现（如 `node_modules/gsap/CSSPlugin.js`）完成确定性核验，建议修复 P0 后在本地浏览器 DevTools（桌面 1280px 与移动 390px）执行最终回归验收。

---

## 一、P0（严重阻断 / 安全漏洞 / 核心错误）

### [P0-01] GSAP `clearProps: 'transform'` 永久移除 SVG `<g transform="translate(...)">` 属性，导致三处核心 SVG 图表坍缩重叠至 `(0, 0)`

- **涉及文件**：
  - `src/components/HeroSection.vue:109-114, 214, 239, 274`
  - `src/components/labs/FoldLab.vue:396-433, 938-944, 1067-1073`
  - `src/components/AnimationShowcase.vue:212-217, 542`
- **复现步骤**：
  1. 首页 Hero 右侧卡片点击 `<*>` 或 `>>=` 标签，等待 `0.36s` 后三个 `<g class="svg-morph-node">` 节点全部叠压在 SVG 左上角 `(0, 0)`。
  2. Fold 实验室点击「下一步」或切换算子/预设，等待 `0.32s` 后所有 `.svg-tree-node` 节点失去坐标并塌缩至 `(0, 0)`，连线悬空（即便开启 `prefers-reduced-motion: reduce`，`dur = 0` 仍触发 `clearProps` 立即破坏坐标）。
  3. 动画剧场切换至「Zipper 导航」并进入 SVG 步进模式，点击步进后右侧 Breadcrumbs `<g class="stage-anim-node" transform="translate(350, 52)">` 瞬间跳至 `(0, 0)` 盖住左侧二叉树。
- **根因分析**：
  经核验当前安装的 `node_modules/gsap/CSSPlugin.js:593-607`，GSAP 的 `_renderClearProps` 对 SVG 元素执行 `clearProps: 'transform'` 时会调用 `cache.svg && target.removeAttribute("transform")`。上述三处组件均在依赖 `transform="translate(x, y)"` 定位的 `<g>` 元素本身施加 `gsap.fromTo(..., { clearProps: 'transform...' })`：动画结束后属性被永久删除，且 Vue 不会重新 patch 未变化的静态/绑定 `:transform`。此外 `FoldLab.vue` 中 `.svg-tree-node` 与 `.node-kind-redex` 在同一 `<g>` 上并发抢占 `scale` 补间。
- **修复建议**：
  1. **定位层与动画层分离**：外层 `<g :transform="translate(...)">` 仅负责定位，内层嵌套无自身 `transform` 属性的 `<g class="...-inner">` 承载 GSAP 动效。
  2. 在 `FoldLab.vue:393` 中当 `prefersReducedMotion.value` 为 `true` 时直接 `return`，不再以 `duration: 0` 执行 `gsap.fromTo` 与 `clearProps`；对 `.node-kind-redex` 改用子元素脉冲或串行 Timeline 避免与节点缩放冲突。

---

### [P0-02] 全站从未调用 `ScrollTrigger.refresh()`，章节/实验室动态改变高度后下方 `.reveal-section` 可能永久卡死在 `opacity: 0; visibility: hidden`

- **涉及文件**：
  - `src/App.vue:93-104, 123-126, 180-197, 245, 284, 306, 327, 332`
  - `src/composables/useGsap.ts:65`
- **复现步骤**：
  在较高章节（如第 6 章）或较高实验室下停留于页面顶部区域（尚未滚动触发 `#animations` / `#hackage`），随后切换至篇幅明显更短的章节或实验室，再向下滚动至页面底部；或在顶部点击导航直达下方板块。
- **根因分析**：
  `App.vue:183-196` 对 4 个 `.reveal-section` 注册了 `gsap.from(sec, { autoAlpha: 0, y: 22, scrollTrigger: { start: 'top 86%', once: true } })`，挂载瞬间即把首屏下方板块置为 `opacity: 0; visibility: hidden;` 并缓存像素触发点。虽然 `useGsap.ts:65` 导出了 `refresh: () => ScrollTrigger.refresh()`，但全站零处调用。当切换章节、展开习题、切换实验室或筛选 Hackage 卡片导致页面高度大幅缩短时，未触发板块仍沿用旧的较大 `start` 坐标，滚到页底也无法越过触发阈值，导致板块永久空白不可见。
- **修复建议**：
  在 `App.vue` 中解构 `const { refresh } = useGsap(...)`，对 `activeChapterId`、`activeLab`、`hackageCategory`、`hackageQuery` 的变更及 `<main>` 的防抖 `ResizeObserver`（如 `120ms`）在 `nextTick()` 后统一调用 `refresh()`；并在 `scrollToSection` / `openLab` 跳转前确保目标板块刷新并显影。

---

### [P0-03] Playground 模式 `:t` 多态函数必然触发 `Ambiguous type variable`，且单态 `:t` / `:k` 存在正则解析失败与误判成功

- **涉及文件**：
  - `server/ghci-proxy.mjs:304-333, 383-393, 456-477`
  - `src/components/GhciWorkbench.vue:69-71`（内置快捷芯片 `:t foldr`、`:t (>>=)`、`:k Maybe` 直接触发）
- **复现步骤**：
  在无本地 `ghci` 环境（或手动选择 `Haskell Playground` 模式）下，在工作台执行 `:t foldr`、`:t (>>=)`、`:t fmap`、`:t (+)`，或执行单态 `:t True`、`:k Maybe` 及非法表达式 `:t 1 + "a"`。
- **根因分析（5 重叠加缺陷）**：
  1. **缺少额外约束通配符 `_ =>`（`Ambiguous type variable` 直接元凶）**：`server/ghci-proxy.mjs:311` 仅生成 `_ghciTypeQuery :: _`。在 `PartialTypeSignatures` 规则中，未写 `_ =>` 代表约束上下文为空 `()`。遇到带 Typeclass 约束的多态表达式（`Foldable t =>`、`Monad m =>`、`Functor f =>`）时，GHC 拒绝将约束泛化进签名，必然报错 `Ambiguous type variable ‘t0’ arising from a use of ‘foldr’ prevents the constraint ‘(Foldable t0)’ from being solved.`。
  2. **未关闭 `MonomorphismRestriction`**：`play.haskell.org/submit` 采用编译模式（`ghc` 而非 `ghci`），GHC 9.x（`GHC2021`）默认开启单态限制。无参绑定 `_ghciTypeQuery = ...` 在 MR 开启时仍会拒绝泛化重载约束，同时把 `(+)`、`1` 错误默认化为 `Integer`。
  3. **`extractTypeFromGhcOutput` 漏提约束通配符且尾边界正则失败**：
     - 启用 `_ => _` 后，GHC 会同时输出 `Found extra-constraints wildcard standing for ‘Foldable t’` 与 `Found type wildcard ‘_’ standing for ‘...’`，当前代码（line 386）完全未提取前者。
     - line 386 尾断言为 `(?:\s*\n\s*(?:Where:|To use|In the|$))`。对于单态 `:t True`、`:t not` 或 `:k Maybe`，GHC 9.x 不输出 `Where:`，下一行带项目符号 `• In the type signature:`（ASCII 下为 `* In the type signature:`），因未匹配 `[•*]\s+` 导致提取返回 `null`。
     - `[‘'`]([\s\S]*?)[’'`]` 未按左右引号配对，遇到含单引号的类型变量会提前截断。
  4. **未校验 `exitCode === 0` 即返回 `ok: true`**：lines 456–468 遇到语法/类型报错却仍带通配符告警时可能误返回 `ok: true`。
  5. **包裹未处理行尾注释与多行缩进**：`(${expr})` 遇到 `foldr -- note` 会注释掉闭合右括号 `)`。
- **代码级修复方案**：
  1. 在 `wrapForPlayground` 的 `type` 分支启用 `PartialTypeSignatures, NoMonomorphismRestriction` 并采用 `_ => _` + 缩进包裹；`kind` 分支移除易与 `:k []` 冲突的 `DataKinds`：
     ```javascript
     if (command === 'type') {
       const indentedExpr = code.trim().split(/\r?\n/).map((l) => `  ${l}`).join('\n');
       return [
         '{-# LANGUAGE PartialTypeSignatures, NoMonomorphismRestriction #-}',
         stdImports,
         '',
         '_ghciTypeQuery :: _ => _',
         '_ghciTypeQuery = (',
         indentedExpr,
         '  )',
         '',
         'main :: IO ()',
         'main = pure ()',
       ].join('\n');
     }
     ```
  2. 重写 `extractTypeFromGhcOutput`：成对匹配 Unicode `‘…’` 与 ASCII `` `…' ``，尾边界兼容 `[•*]\s+In\s+the`，分别提取 `Found extra-constraints wildcard`（忽略 `()`）与 `Found type wildcard`，拼接为 `${expr} :: ${constraints} => ${bodyType}`。
  3. 在 `executeHaskellPlayground:456` 先校验 `exitCode === 0 && !/(?:^|\n)[^\n]*\berror:/.test(ghcOut)` 再解析类型，避免报错被误判成功。

---

### [P0-04] 本地 GHCi 沙盒存在多处高危安全绕过（Shell 执行、扩展降级与宿主机文件读写）

- **涉及文件**：`server/ghci-proxy.mjs:28-40, 150-187, 205-213`
- **复现步骤**：
  1. 发送 `:! id`（带空格的标准 GHCi Shell 语法）：经 Node 实测，line 39 正则 `/(^|\n)\s*:(!|cd|edit|script|load|add|def)\b/.test(':! ls')` 返回 `false`（`!` 属 `\W`，后接空格不存在 `\b` 词边界），100% 绕过拦截并在宿主机执行任意 Shell 命令。
  2. 发送 `:set -XTemplateHaskell`、`:cmd pure ":! whoami"`、`:l /etc/passwd`、或在 `eval` 文本中插入独立行 `:}` 提前闭合 `:{ ... :}` 块并注入冒号命令，以及使用 `{-# OPTIONS_GHC ... #-}`，全部未在黑名单中拦截。
  3. 利用 `-XSafe` 允许的 `System.IO`（如 `withFile`、`openBinaryFile`、`hGetContents`、`Data.ByteString.readFile`）读写宿主机文件。
- **根因分析**：
  依赖残缺正则黑名单过滤 GHCi 元命令，且误将 `-XSafe`（Safe Haskell 仅保证类型安全、不限制 `IO` 与文件系统）当作 OS 级沙盒。
- **修复建议**：
  1. 在 `checkLocalSafety` 中彻底禁止用户输入中任何以 `:` 开头的行（`/(^|[\r\n])\s*:/`）以及 `/\{-#\s*OPTIONS/i`，所有 `:t`/`:k`/`:info` 仅由服务端按枚举白名单拼接（且先清洗 `\r`/`\n`）。
  2. 本地 `eval` 禁止直接执行任意 `IO`（可通过受限 Prelude 包装或 `show (...)` 强制仅求值纯 `Show` 表达式，并禁止 `import System.*`/`GHC.*`/`Data.ByteString*`/`Data.Text.IO*`）；若需允许 `IO`，应放入 `bwrap --unshare-net --ro-bind / / --tmpfs /tmp` 或无网只读容器隔离，并在文档明确标注安全边界。

---

### [P0-05] `Access-Control-Allow-Origin: *` 与缺失 `Host`/`Origin`/`Content-Type` 校验，造成本地回环 CSRF / DNS Rebinding 跨站代码执行链

- **涉及文件**：`server/ghci-proxy.mjs:530-553, 566-580`、`vite.config.ts:9-13, 18-22`
- **复现步骤**：
  开发者本地运行 `npm run dev:full` 时，浏览器访问任意第三方恶意网页即可通过 `fetch('http://127.0.0.1:4177/api/ghci/eval', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"code":"..."}' })` 无需预检直接触发本地求值并读取响应（结合 **[P0-04]** 可进一步升级为宿主机任意命令执行与敏感文件窃取）。
- **根因分析**：
  前端已通过 Vite 同源反向代理 `/api/ghci` 访问后端，但代理服务仍返回 `Access-Control-Allow-Origin: *`，且不校验 `Host`、`Origin` 与 `Content-Type: application/json`。
- **修复建议**：
  1. 移除 `Access-Control-Allow-Origin: *`；如确需支持跨域，仅严格白名单允许 `http://127.0.0.1:5173` / `localhost:5173` / `4173`，拒绝其余 `Origin`（返回 `403`）。
  2. 严格校验 `req.headers.host` 必须为 `127.0.0.1:4177` 或 `localhost:4177`（防 DNS Rebinding）。
  3. 强制 `POST /api/ghci/eval` 携带 `Content-Type: application/json` 与自定义防 CSRF 头（如 `X-Ghci-Client` 或 Vite 代理注入的随机启动令牌）。

---

### [P0-06] 本地 GHCi 错误判定硬编码 `<interactive>:1:1: error` 且前端隐藏 `ok: true` 的 `stderr`，导致报错静默消失

- **涉及文件**：`server/ghci-proxy.mjs:151-158, 238`、`src/components/GhciWorkbench.vue:500-501`
- **复现步骤**：
  本地 `ghci` 模式下运行 `1 + "a"`、`head []` 或 `unknownVar`。
- **根因分析**：
  `buildLocalGhciScript` 在用户代码前注入了 6 行 `preludeSetup`，用户代码实际行号从 `<interactive>:7:1` 起；GHCi 报错后继续执行 `:quit` 并以 `exitCode = 0` 退出。line 238 硬编码检查 `!cleanStderr.includes('<interactive>:1:1: error')` 永远为真，导致接口返回 `ok: true, stdout: "", stderr: "<interactive>:7:1: error: ..."`；前端 `GhciWorkbench.vue:500-501` 仅在 `!entry.ok` 时渲染 `entry.stderr`，结果终端呈现空白成功卡片，报错完全丢失。
- **修复建议**：
  1. 服务端改用通用错误匹配：`/(?:^|\n)[^\n]*\berror:/m.test(cleanStderr) || /(?:^|\n)\*\*\* Exception:/m.test(cleanStderr) || /(?:^|\n)Not in scope:/m.test(cleanStderr)`。
  2. 前端无论 `entry.ok` 真假均渲染非空 `entry.stderr`，并在 `ok && !stdout && !stderr` 时显示「（已执行，无标准输出）」提示。

---

### [P0-07] `http.createServer(async ...)` 缺少顶层异常保护，合法非对象 JSON（如 `null`）直接崩溃代理服务

- **涉及文件**：`server/ghci-proxy.mjs:520-521, 542-543, 581`
- **复现步骤**：
  向 `POST http://127.0.0.1:4177/api/ghci/eval` 发送 `Content-Type: application/json`、Body 为 `null`。
- **根因分析**：
  `readJsonBody` 解析 `null` 后直接返回，line 581 访问 `body.code` 抛出 `TypeError`，因 `http.createServer(async (req, res) => ...)` 无外层 `try/catch`，在 Node 24 下触发未捕获 Promise Rejection 直接杀死 `ghci-proxy.mjs`（并导致 `dev-full.mjs` 连带终止 Vite）。
- **修复建议**：
  在 `readJsonBody` 中校验结果必须为非 `null`、非数组的普通对象（否则返回 400），并在 `createServer` 回调最外层添加 `try/catch` 统一兜底返回 500 JSON。

---

### [P0-08] 课程示例代码及实验室「载入 GHCi」片段与默认离线 GHCi 引擎大面积不兼容（12 条章节代码 + 8 处实验室片段直接报错）

- **涉及文件**：
  - `src/data/chapters.ts:243, 338, 408, 448, 628, 696, 874, 893, 1088, 1192, 1211, 1285`
  - `src/services/ghciEngine.ts`（离线解析器与内置 Prelude）
  - `src/engine/monadSimulator.ts:966-971, 1162-1166, 1320-1325, 1418-1423, 1600-1608`
  - `src/engine/microSimulators.ts:1228, 1680-1699, 1819-1830`
- **复现步骤**：
  在默认内置离线引擎（或无网/无代理环境）中，点击章节代码卡片「在 GHCi 中运行」或点击 Monad/Micro 实验室的「载入 GHCi 验证」按钮：
  - **12 条章节代码报错**：
    - `ch3-typeclasses`、`ch10-rpn`：`未定义的变量或构造子：‘read’`
    - `ch7-assoc-lookup`：`未定义的变量或构造子：‘lookup’`（且 `:t lookup` 同样报错）
    - `ch4-guards-where`、`ch5-max-rec`：`模式匹配语法错误：无法解析 '|'`（不支持 `let` 内 Guards）
    - `ch5-quicksort`、`ch8-either-modeling`、`ch13-filterm-foldm`、`ch14-safe-zipper-monad`：**离线引擎中 `let` 同名多子句定义后写覆盖前写**，导致 `qsort`/`powerset`/`fwd` 抛 `Non-exhaustive patterns`，`safeDiv _ 0` 被覆盖直接抛 `divide by zero`！
    - `ch10-road-dp`：`语法错误：期望 VAR，但遇到了 '('`（不支持 `let (a,b) = ...` 元组解构）
    - `ch12-knight-list`：`求值步数超出上限`（超过 `MAX_EVAL_STEPS = 30000`）
    - `ch13-safe-rpn-either`：`语法错误：此处无法解析 '`'`（不支持反引号截面 `` (`safeDiv` 4) ``）
  - **8 处实验室 `ghciCode` 全部报错**：Tightrope / Either / Knight / Writer / State / Lazy `take-div0` / TreeZipper / ListZipper（因使用了隐式多行 `let` 布局、`let (a,b) = ...`、局部多子句、反引号左截面 `(10 \`div\`)` 及未定义自定义运算符 `-:`）。
- **修复建议**：
  1. **核心增强 `ghciEngine.ts`**：合并 `let` 同名多子句为顺序尝试的分支匹配；补充 Prelude 标准函数 `read`、`lookup`；支持 `let` 内元组模式解构、Guards、反引号截面及适度提高步数上限或优化列表推导式求值开销。
  2. **双端兼容实验室 `ghciCode`**：将 8 处实验室生成代码统一改为同时兼容真实 GHC 9.x 与内置 `ghciEngine` 的标准写法，并将全部章节与实验室代码纳入 CI 冒烟测试。

---

### [P0-09] 第六章与第十章课程示例 `expectedOutput` 存在明确的数学计算与 GHC 类型默认化错误

- **涉及文件**：
  - `src/data/chapters.ts:514-516`（`ch6-curry-map`）
  - `src/data/chapters.ts:874-876`（`ch10-rpn`）
- **复现步骤**：
  1. `ch6-curry-map` 代码为 `filter (\x -> x > 10) (zipWith (+) (map (*2) [1,2,3,4]) [5,6,7,8])`：
     `map (*2) [1,2,3,4] = [2,4,6,8]`，`zipWith (+) [2,4,6,8] [5,6,7,8] = [7,10,13,16]`，筛选 `> 10` 的真实结果为 **`[13,16]`**，但页面 `expectedOutput` 误写为 **`[12,16]`**（`6 + 7 = 13`，而非 `12`）。
  2. `ch10-rpn` 代码为 `let step ...; step xs num = read num : xs; solveRPN = head . foldl step [] . words in solveRPN "10 4 3 + 2 * -"`：
     该函数无浮点运算也无 `:: Double` 标注，类型为 `(Num a, Read a) => String -> a`。在真实 GHC 9.x（GHCi 及 Playground）下按 Haskell 2010 规则默认化为 `Integer`，输出 **`-4`** 而非页面宣称的 **`-4.0`**（且若学习者仿照修改输入为小数 `"2.5"` 会因 `Integer` 解析失败而直接崩溃）。
- **修复建议**：
  1. 将 `src/data/chapters.ts:516` 的 `expectedOutput` 修正为 `'[13,16]'`。
  2. 在 `src/data/chapters.ts:874` 为 `read num` 或 `solveRPN` 添加显式 `Double` 类型标注（如 `(read num :: Double) : xs`），使真实 GHC 与页面标注 `-4.0` 完全一致并支持小数输入。

---

### [P0-10] `foldSimulator.ts` 无限列表 `(++)` 字符流语义、空串发散判定与非等差整数列表外推存在三重失真

- **涉及文件**：`src/engine/foldSimulator.ts:448-458, 474-503, 1468-1469, 1770-1849`
- **复现步骤**：
  1. 算子 `(++)` + 无限列表 + `["Hello", "World"]` + `streamTake = 4`：页面展示 `take 4 (foldr (++) "" ("Hello" : "World" : repeat "World"))`，却输出 `"HelloWorldWorldWorld"`（20 字符），而真实 Haskell / GHCi 仅消费前 4 个字符输出 `"Hell"`。
  2. 算子 `(++)` + 无限列表 + `[""]` + `streamTake = 4`：真实 Haskell 中 `take 4 (foldr (++) "" ("" : repeat ""))` 永远找不到首字符而发散（`⊥`），模拟器却返回 `streaming` 与 `""`。
  3. 算子 `(:)` + 无限列表 + 非等差数组 `[1, 3, 7]` + `streamTake = 4`：页面表达式显示 `1 : 3 : 7 : [8..]`，但模拟器输出 `[1, 3, 7, 11]`，与自身生成的 GHCi 代码结果 `[1, 3, 7, 8]` 矛盾。
- **根因分析**：
  `(++)` 结果类型是 `String = [Char]`，模拟器误按源列表元素数而非字符数截取，且未检测全空串发散；`buildWorkingElements` 对非等差数组按末两项差值（`7 - 3 = 4`）外推，而 `formatInfiniteListHaskell` 硬编码 `[${last + 1}..]`。
- **修复建议**：
  对 `(++)` 无限流改为按字符累积至 `streamTake`，若前缀与重复尾部均为空串则产出 `diverged` 状态；统一 `buildWorkingElements` 与 `formatInfiniteListHaskell` 的尾部步长外推规则。

---

### [P0-11] 多处负数实参未加括号，生成非法 Haskell 表达式导致 GHCi 直接报错

- **涉及文件**：
  - `src/engine/monadSimulator.ts:1294-1295, 1324, 1668-1671, 1841, 1916, 2000, 2069, 2285, 2343, 2411`
  - `src/engine/foldSimulator.ts:493, 949, 1217, 1468, 1554, 1696, 1775, 1942, 2191-2193, 2225`
  - `src/components/labs/MonadLab.vue:1686, 2019`（内置快捷按钮直接触发）
- **复现步骤**：
  1. Monad 三定律点击内置选项 `x = -1`，9 组验证中有 7 组生成 `return -1`、`Just -1`、`Right -1`、`f -1`，送入真实 GHC 与离线引擎均报类型错误。
  2. Either 剧场点击内置按钮「年龄越界」（`age = -5`），生成 `vAge -5`，被解析为 `(vAge) - 5`。
  3. Fold 实验室输入负初值 `z = -5` 或负元素无限流，生成 `foldl (-) -5 ...`、`1 : -2 : ...` 均非法。
- **修复建议**：
  抽离公共 `fmtIntArg(n)` / 复用 `wrapNegative()`，凡作为函数实参或 `:` 操作数的负数一律包裹为 `(-n)`。

---

### [P0-12] 二叉树 Zipper `modify` 允许输入 2 字符且未转义，破坏 `Tree Char` 类型并生成非法字符字面量

- **涉及文件**：
  - `src/engine/microSimulators.ts:1482-1501, 1531-1544, 1680-1699`
  - `src/components/labs/MicroLabs.vue:1312-1319, 1518`
- **复现步骤**：
  进入「Zipper 与 Breadcrumbs → 二叉树 Zipper」，在修改框输入 `AB`、`'` 或 `\` 点击 `modify`，界面标注类型为 `(Tree Char, Breadcrumbs Char)`，却生成 `Node 'AB'` / `Node '''` 并导致「载入 GHCi」报词法错误。
- **修复建议**：
  若保持 `Tree Char`，将输入框 `maxlength` 改为 `1`，引擎截断为单字符并对 `'`、`\` 转义（`\'`、`\\`）；若希望支持多字符节点，统一改为 `Tree String` 与双引号字面量。

---

### [P0-13] Manim 视频两处核心结论卡片完全缺失未渲染：`fold_reduction.mp4` 丢失 `WHNF: 6`，`functor_applicative_monad.mp4` 丢失 `Just 8`

- **涉及文件**：
  - `manim_scenes/fold_reduction.py:344`（视频证据：`fold_reduction.mp4` `8.8s–9.5s`）
  - `manim_scenes/functor_applicative_monad.py:166`（视频证据：`functor_applicative_monad.mp4` `3.7s–4.6s`）
- **复现步骤**：
  1. 播放 `fold_reduction.mp4` 第二幕（`foldl'`）末尾（`8.5s–9.5s`）：`+3 · seq` 箭头指向空白，最终结果卡片 `WHNF: 6`（`s3`）自始至终未出现。
  2. 播放 `functor_applicative_monad.mp4` 第一幕（`Functor`）末尾（`3.7s–4.6s`）：`fmap` 右侧绿色箭头指向空白，输出盒 `Just 8`（`box_out`）自始至终未出现即淡出。
- **根因分析**：
  两处均在同一 `self.play()` 中对尚未入场的同一对象同时施加 `FadeIn(mob)` 与 `Indicate(mob)`。Manim Community 的 `Indicate` 基于 `Transform`，会在启动时缓存目标初始透明态并覆写 `FadeIn`，将目标对象永久吞没。
- **修复建议**：
  将 `FadeIn` 与 `Indicate` 拆分为先后两次 `self.play()`，重新渲染并转码覆盖 `public/animations/` 下对应 MP4。

---

### [P0-14] `zipper_navigation.mp4` 全部 4 次 Breadcrumbs 弧线飞入/飞回动画失效，出现原地放大遮挡、溢出边界与瞬移跳变

- **涉及文件**：`manim_scenes/zipper_navigation.py:247-253, 294-300, 336-343, 371-376`（视频证据：`3.2s–3.6s`、`5.5s–6.0s`、`8.2s–8.6s`、`10.0s–10.4s`）
- **复现步骤**：
  播放 `zipper_navigation.mp4`：
  - `goLeft`（`3.2s`）：`LeftCrumb 8` 在节点 8 原地放大至 100% 遮挡树根，随后直接瞬移至右侧栈底。
  - `goRight`（`5.8s`）：`RightCrumb 3` 在节点 3 原地放大，卡片左缘直接溢出左侧 `tree_panel` 外框，随后瞬移至栈顶。
  - `goUp #1`（`8.4s`）与 `goUp #2`（`10.2s`）：面包屑卡片在栈内原地缩小消失，从未沿返回弧线飞回树节点。
- **根因分析**：
  4 处均在同一 `self.play()` 中对同一 mobject 并发执行 `MoveAlongPath(mob, arc)` 与 `mob.animate.scale(...)`；`.animate` 构造的全量 `Transform` 覆盖了 `MoveAlongPath` 的位置插值。
- **修复建议**：
  封装单一 `UpdateFromAlphaFunc` 同步插值位置 `arc.point_from_proportion(alpha)`、缩放比例与透明度，确保每个 mobject 在单拍内仅受一个动画驱动，并重新渲染 `zipper_navigation.mp4`。

---

## 二、P1（明显缺陷 / 体验与工程问题）

### [P1-01] 第四章浮点预期输出与 IEEE-754 实测不符；第十三章 `typeQuery: 'join'` 依赖隐式导入

- **涉及文件**：`src/data/chapters.ts:357-359`（`ch4-let-in`）、`src/data/chapters.ts:1172`（`ch13-reader-fn`）
- **分析**：
  1. `[area | r <- [2, 4, 5, 6], let area = 3.14159 * r * r, area > 50]` 在真实 GHC `Double` 与 JS 下的第 3 项为 `113.09723999999999`，而非 `expectedOutput` 所写 `113.09724`。
  2. `ch13-reader-fn` 的 `typeQuery: 'join'` 未在界面说明需 `import Control.Monad`（在独立 GHCi 中会报 `Variable not in scope: join`）。
- **修复建议**：将 `ch4-let-in` 的圆周率改为整数或精确可表示二进制小数（如 `3.14` 仍会舍入，或改为计算正方形/矩形面积，或如实标注 IEEE-754 输出）；对非 `Prelude` 符号在 `typeQuery` 旁标注来源模块。

### [P1-02] Hackage 卡片向 Local GHCi / Playground 发送非法展示名导致编译语法错误

- **涉及文件**：`src/App.vue:400`、`src/components/ChapterReader.vue:264`、`src/data/hackageSignatures.ts:120, 140, 162, 194, 211, 238, 265, 322, 332, 342`
- **复现步骤**：在 Local GHCi 或 Playground 模式下点击 Hackage 卡片「GHCi 核验」，组件直接派发 `:t Functor (fmap, <$>)`、`:t maybe / fromMaybe`、`:t (<=<) / (>=>)`，真实 GHC 直接报 `parse error`。
- **修复建议**：为 `HackageSignature` 新增标准可执行字段 `ghciCommand`（如 `:info Functor`、`:t maybe`、`:t (<=<)`），由 `App.vue` / `ChapterReader.vue` 统一读取。

### [P1-03] `foldl` 对惰性算子（`const`、`flip (:)`）的归约顺序与栈深度建模失真且与自身文案矛盾

- **涉及文件**：`src/engine/foldSimulator.ts:1120-1185`
- **分析**：`simulateFoldl` 统一假定算子对左参严格、从最内层向外归约并记录 `stackDepth = n`。但对 `const`，最外层 WHNF 归约直接由外向内依次丢弃右侧元素（`O(1)` 栈深），模拟器却先规约最内层，与 line 1169 自身文案「外层 const 实际会依次丢弃右侧元素」直接矛盾；对 `flip (:)` 亦同理。
- **修复建议**：在触底 `[]` 后的归约阶段，为 `const` 与 `cons` 单独实现由外向内（outermost-in）的归约步进与真实栈深。

### [P1-04] `foldl'` 对 `(++)` 过度简化为 Normal Form 并标称 `O(1)` 空间，掩盖 WHNF 尾部 Thunk 泄漏

- **涉及文件**：`src/engine/foldSimulator.ts:1296-1371, 1447`
- **分析**：`seq` 仅将列表强制到最外层 `(:)` 构造子（WHNF），`foldl' (++) "" xs` 仍会在尾部累积 `O(n)` 层未求值 `(++)` Thunk。模拟器虽在 line 1312 注脚提到 WHNF 局限，但主视图每步直接坍缩为 `"Ha"`/`"Has"`/`"Hask"` 并将 `heapThunks` 归零、标称 `O(1) 严格空间（峰值 1）`，误导学习者。
- **修复建议**：对 `foldl'` + `(++)` 在主视图显式呈现 `'H' : <thunk>` 形态并递增尾部 Thunk 计数与空间复杂度说明。

### [P1-05] `foldSimulator.ts` 无限列表 `formatRemainingList` 固定切片截断，隐藏后续自定义元素并误判 `[first..]`

- **涉及文件**：`src/engine/foldSimulator.ts:505-538`
- **分析**：输入 `['True', 'True', 'True', 'False']` 时 Step 1 显示 `True : True : repeat True` 把第 4 项 `False` 隐藏，直到 Step 7 凭空短路；输入 `['1', '2', '3', '10']` 时 Step 1 仅看前两项差值 1 即误写为 `[2..]`。
- **修复建议**：当 `startIndex < config.elements.length` 时完整展示剩余自定义前缀，仅在全部前缀与尾部一致满足步长 `+1` 时才简写为 `[first..]`。

### [P1-06] `MonadLab.vue` Tab 1 Applicative 步骤 1 SVG 重复渲染函数盒子，完全丢失右侧值盒子

- **涉及文件**：`src/components/labs/MonadLab.vue:804-811`、`src/engine/monadSimulator.ts:401-403`
- **分析**：6 个 Applicative 预设中有 5 个因 `outputDisplay.length > 18` 触发第 805 行回退渲染 `innerValues[0]`（`fnBoxLabel`），与下方第 810 行 `fnLabel` 重复，导致 `valBoxLabel`（如 `[1, 2, 3]`、`Just 5`）在 Step 1 SVG 中彻底消失。
- **修复建议**：`pipelineMode === 'applicative'` 时，Step 1 SVG 上方虚线框改为渲染 `innerValues[1]`（值容器）或改为左右并排双容器布局。

### [P1-07] MonadLab 边界输入与反例模式多处缺陷（Either 空年龄、Writer `NaN` 循环、State 断裂、反例 `ghciCode` 失真）

- **涉及文件**：`src/engine/monadSimulator.ts:1208-1325, 1358-1383, 1494-1608, 1781-2412`
- **分析**：
  1. **Either**：清空年龄框后 `v-model.number` 产生 `""`，`"" >= 0 && "" <= 120` 为 `true` 被误判合法；模拟器的 `trim()` / `.includes('.')` 与 `ghciCode` 逻辑不一致；`doLine` 写三元组 `(n,a,e)` 而输出写 `User`。
  2. **Writer**：`b = NaN` 未做 `Number.isFinite` 保护，陷入 16 轮 `NaN mod NaN = NaN` 无效循环。
  3. **State**：空栈 `pop` 未定义下一状态变量导致后续行引用未定义 `s4`；元素不足时 `addTop` 未更新 `lastVal` 残留旧弹出值。
  4. **Monad 三定律反例模式**：开启「反例开关」后 `ghciCode` 仍执行标准 `return`/`>>=` 返回 `True`；且在 `x = -1, f2` 时两侧均为 `Nothing`/`Left`（`holds = true`），页面上方横幅说定律被破坏、下方绿色横幅却宣称「左单位元定律严格成立」。
- **修复建议**：补齐数值有限性校验与异常分支状态链；在 `brokenMode = true` 时为 `ghciCode` 注入 `badReturn`/`badBind` 定义，并在 `brokenMode && holds` 时以警告态提示当前输入未命中反例分支。

### [P1-08] 章节与实验室联动断层：`ChapterReader` → `App.vue` 从未向 `MicroLabs` / `MonadLab` 透传子标签 `initialTab`

- **涉及文件**：`src/components/ChapterReader.vue:31, 146-163`、`src/App.vue:123-126, 317-321`、`src/components/labs/MicroLabs.vue:70-94`
- **复现步骤**：阅读第 14 章《Zippers 数据结构》点击「前往单步实验」，仅跳转至 `MicroLabs` 默认页（柯里化与类型推导），未能切入 Zipper 微实验。
- **修复建议**：在 `Chapter` 增加可选 `relatedLabSubTab`，通过 `openLab(lab, subTab)` 透传至 `<MicroLabs :initial-tab>` 与 `<MonadLab>`。

### [P1-09] Playground `eval` 包装器在多行表达式、单行 `IO`、`LANGUAGE` Pragma 与裸 `let` 场景下编译失败

- **涉及文件**：`server/ghci-proxy.mjs:335-380`
- **分析**：多行 `do`/`case`/`let...in` 或 `data ... deriving (Show)` 被按最后一行拆成顶层定义与 `main = print (lastLine)`；单行 `putStrLn "hi"` 被包成 `main = print (putStrLn "hi")` 报无 `Show (IO ())` 实例；`{-# LANGUAGE ... #-}` 被拼到 `stdImports` 之后触发 pragma 位置错误；裸 `let f x = ...` 仅支持无参绑定。
- **修复建议**：抽离所有 `{-# ... #-}` 置顶；识别首行 `do`/`case`/`let`/`if`/`\` 或缩进续行整体包裹；对明显 `IO` 动作直接生成 `main = <expr>`。

### [P1-10] 代理服务缺少并发/速率限制，且进程退出及客户端断连时未清理 `detached` GHCi 孤儿进程

- **涉及文件**：`server/ghci-proxy.mjs:190-292, 566-642`
- **分析**：无并发信号量与限流，并发请求可瞬间耗尽本机内存或触发上游 429；`ghci` 以 `detached: true` 运行却未维护活跃进程集合与 `SIGINT`/`SIGTERM` 钩子，父进程退出或前端断开连接后慢计算进程沦为孤儿。
- **修复建议**：引入并发上限（本地 `2`、Playground `4`，超限返回 `429`）、维护 `activeChildren` 集合并在进程退出与 `res.on('close')`（非正常结束时）统一 `killProcessGroup` 与 `abort()`。

### [P1-11] Playground 非 2xx HTTP 状态误判为 `ok: true`，且前端对 4xx 业务报错误触发「离线回退」

- **涉及文件**：`server/ghci-proxy.mjs:427-487`、`src/services/ghciEngine.ts:187-203`
- **分析**：上游返回 `500/502/503` HTML 页时 `response.json().catch(() => ({}))` 得 `{}` 且 `exitCode` 落入 `0`，代理返回 `{ ok: true, stdout: "", stderr: "" }`；前端 `ghciEngine.ts` 将服务端合法返回的 `400`/`413` 混同网络故障，在 `auto` 模式下静默吞掉报错并把超长输入塞给浏览器离线引擎。
- **修复建议**：代理显式检查 `if (!response.ok)` 返回 `ok: false, networkError: status >= 500`；前端对 `4xx` 直接透出 `data.stderr` 不降级，仅在网络错/超时/429/5xx 时降级。

### [P1-12] `scripts/dev-full.mjs` 存在退出码覆盖竞态、缺 `error` 监听与启动竞态；`readJsonBody` 超限过早断链吞掉 413 响应

- **涉及文件**：`scripts/dev-full.mjs:4-28`、`server/ghci-proxy.mjs:509-516, 570-578`
- **分析**：`dev-full.mjs` 中一个子进程以 `1` 崩溃后，`shutdown` 杀掉另一个子进程时 `code ?? 0` 会把 `process.exitCode` 覆盖为 `0`；通过 `npx vite` 启动易遗留孙进程且未等待代理就绪；`ghci-proxy.mjs:513` 超限时立即 `req.destroy()` 切断 TCP 导致 413 JSON 无法送达客户端。
- **修复建议**：用 `node_modules/vite/bin/vite.js` 替代 `npx`，仅记录首个非零退出码并增加 `error` 监听与 `SIGKILL` 兜底；`readJsonBody` 超限时先 `req.pause()` 并待 `sendJson(413)` 的 `res.end` 回调后再关闭连接。

### [P1-13] 前端 GHCi 请求竞态、缺失取消能力，且引擎选择器与实际路由状态矛盾

- **涉及文件**：`src/components/GhciWorkbench.vue:130-192, 270-280, 392-404`、`src/services/ghciEngine.ts:98-110, 173-174`
- **分析**：请求在途（`running = true`）时点击快捷芯片或「在 GHCi 中运行」，编辑器内容被替换但执行被 `if (running.value) return` 静默丢弃，且旧请求返回后还会清空新片段的 `sourceLabel`；此外 `preferredMode` 停留在被禁用的 `'haskell-playground'` 时实际已静默走 `builtin-offline` 却无降级横幅。
- **修复建议**：引入请求序号 `activeRunSeq` 与 `activeAbortController` 支持中止旧请求并提供「停止」按钮；`refreshHealth()` 后若所选引擎不可用，自动复位 `'auto'` 或显式展示降级提示。

### [P1-14] Manim 视频三处已确证画面视觉缺陷（双层虚线外框消失、文字压边框、回溯节点半透明卡死）

- **涉及文件**：
  - `manim_scenes/functor_applicative_monad.py:325-331`（视频 `10.9s–12.7s`）：父组 `FadeIn(double_box)` 与子对象 `Indicate(outer_dash)` 并发，导致双层容器的 28 段琥珀色虚线外框彻底消失。
  - `manim_scenes/fold_reduction.py:64-96, 397-398`（视频 `10.9s`、`11.9s`）：`make_dashed_card()` 使用固定宽度 `3.0`/`2.8`，`foldr (:) [] [2,3]` 首尾字符直接压在蓝色虚线边框上。
  - `manim_scenes/zipper_navigation.py:345-351, 381-388`（视频 `9.45s`、`12.0s`）：`n3[0].animate.set_stroke(OK, width=2.8)` 未显式指定 `opacity=1.0`，覆盖了父组恢复透明度的动作，使回溯重建的节点 `3`、`8` 圆环卡死在 `0.30` 透明度。
- **修复建议**：将 `Indicate(outer_dash)` 拆到下一拍；`make_dashed_card()` 改为基于文本宽度动态计算 `max(width, text_group.width + 0.56)`；为 `set_stroke` 显式传入 `opacity=1.0` 并拆开父子并发动画，随后重新渲染三部 MP4。

### [P1-15] `AnimationShowcase.vue` 硬编码 `/animations/...` 不支持 `BASE_URL`；视频失败静默降级无提示/无重试且首屏存在布局闪跳（CLS）

- **涉及文件**：`src/components/AnimationShowcase.vue:18, 31, 44, 200-235, 335-355`、`public/animations/manifest.json:1-35`
- **分析**：
  1. 组件与清单硬编码以 `/` 开头的路径，子路径部署（`--base=/sub/`）下清单与 MP4 全部 404。
  2. 视频 `@error` 后 `v-if="!canShowVideo && activeAsset.fallbackReason"` 因 `manifest.json` 无 `fallbackReason` 字段而不显示任何降级提示或重试按钮。
  3. 首屏以 `rendered: false` 先渲染 SVG，等 `manifest.json` 返回再突然替换为 16:9 `<video>`，产生明显布局闪跳（CLS），且 `<video>` 缺 `poster` 与加载态。
- **修复建议**：使用 `import.meta.env.BASE_URL` 拼接资产路径；区分 `videoErrors[id]` 展示独立降级提示与「重试加载视频」按钮；引入清单骨架态与静态 `poster` 封面图。

### [P1-16] Manim 与 SVG 降级版的 Haskell 教学示例相互矛盾，且 SVG Zipper 面包屑栈序倒置

- **涉及文件**：
  - `manim_scenes/functor_applicative_monad.py:266-287` vs `src/components/AnimationShowcase.vue:128-136, 456-481`
  - `src/components/AnimationShowcase.vue:548-556`
  - `manim_scenes/zipper_navigation.py:228, 275`
- **分析**：
  1. Manim 第三幕使用 `safeHalf :: Double -> Maybe Double`（`Just 5 -> Just 2.5`），但 `Double` 除 2 永不失败缺乏使用 `Maybe` 的动机，且与同页 SVG 降级版的 `safeHalf :: Int -> Maybe Int`（`Just 6 -> Just 3`，奇数返回 `Nothing`）矛盾。
  2. SVG Zipper 面包屑将先压栈的 `LeftCrumb 8` 画在上方 `y=42`、栈顶 `RightCrumb 3` 画在下方 `y=96`，与 LIFO 惯例及 Manim 视频方向相反。
  3. `zipper_navigation.py:228` 写 `Node 10 (9) (14)` 省略了 `Leaf` 构造子，与第 275 行 `Leaf 1` 不一致。
- **修复建议**：将 Manim 第三幕统一为 `safeHalf :: Int -> Maybe Int` + `Just 6 -> Just 3`（或改为 `safeRecip`/`safeSqrt`）；翻转 SVG 面包屑堆叠顺序使栈顶在上；补全 `Node 10 (Leaf 9) (Leaf 14)`。

### [P1-17] 单体 JS 打包体积超标（`689.74 kB` / gzip `232.24 kB`），缺少按需分包与 `manualChunks`

- **涉及文件**：`src/App.vue:17-21`、`vite.config.ts:4-24`
- **分析**：首屏非必需的重型模块全部同步打入单一 chunk：`MonadLab`（~185 KB 源码）、`ghciEngine + GhciWorkbench`（~181 KB）、`MicroLabs`（~140 KB）、`FoldLab`（~138 KB）、`chapters.ts`（~58 KB）、`AnimationShowcase`（~33 KB）及 `gsap`（~377 KB）。
- **修复建议**：在 `App.vue` 对三大实验室、`AnimationShowcase`、`GhciWorkbench` 使用 `defineAsyncComponent(() => import(...))`（`GhciWorkbench` 延后至首次打开挂载），并在 `vite.config.ts` 配置 `manualChunks` 拆分 `vue`/`gsap`/`chapters`/`ghciEngine`，可将首屏 JS 降至 `~200 kB` 以内并消除 500 kB 告警。

### [P1-18] 多处绕过 `useGsap.ts` 导致 `gsap.context()` 泄漏、定时器泄漏、`<KeepAlive>` 后台空转及跨 `768px` 缩放重放

- **涉及文件**：
  - `src/components/labs/MicroLabs.vue:96-99`（每次点击新建 `gsap.context()` 且丢弃引用永不 `revert`，连点可致半透明卡死）
  - `src/components/AnimationShowcase.vue:62, 184, 213`（缺少 `onUnmounted` 清理 `setInterval`，裸调 `gsap.fromTo` 未托管且缺 `killTweensOf`）
  - `src/components/labs/MonadLab.vue:87-91, 147-186, 777, 819, 867, 954`（`<KeepAlive>` 切离缺少 `onDeactivated` 停止 `pipelineTl`/`lawTl`；播放期间点 SVG 步骤卡未打断 timeline）
  - `src/components/HeroSection.vue:101-115`（`watch` 内补间脱离上下文清理）
  - `src/composables/useGsap.ts:34-50`（无条件注册 `768px` 媒体查询导致跨宽缩放反复重放 Hero 与全页入场动画）
- **修复建议**：统一扩展 `useGsap.ts` 提供可回收的 `runScoped` 与可选响应式断点；为 `AnimationShowcase.vue` 补全 `onUnmounted`（含暂停视频与清理 timer）；为 `MonadLab.vue` 补全 `onDeactivated`、`watch(activeTab)` 清理以及点击步骤卡打断播放。

### [P1-19] `prefers-reduced-motion` 缺口、`--ink-muted` 对比度不达 WCAG AA、Brand 链接错位与 `body { overflow-x: hidden }` 风险

- **涉及文件**：
  - `src/App.vue:102, 119`（JS 显式传入 `{ behavior: 'smooth' }` 覆盖减动偏好）
  - `src/styles/tokens.css:11`（`--ink-muted: #7C8290` 在 `#F7F5F0` / `#FFFFFF` / `#EFECE5` 上对比度仅 `3.53:1` / `3.85:1` / `3.26:1`，均低于 WCAG AA `4.5:1`；另多处元数据字号低至 `0.7rem` / `10.5px`，低于 `DESIGN.md:45` 规定的最小 `14px`）
  - `src/components/AppHeader.vue:37`（Brand `<a href="#hero">` 却调用 `handleNavClick('curriculum')`）
  - `src/styles/global.css:30`（`body { overflow-x: hidden }` 在 Safari 等浏览器中会改变滚动容器并破坏 `position: sticky`）
- **修复建议**：根据 `prefers-reduced-motion` 动态切换滚动行为；将 `--ink-muted` 加深至 `#5E6472`（全表面 ≥ `5.1:1`）并适度放大过小标签；Brand 点击改回 `#hero`；将 `overflow-x: hidden` 改为 `overflow-x: clip`。

### [P1-20] 无障碍（ARIA Tabs / 控件标签 / 无声视频提示）与移动端 `44px` 触控热区不合规

- **涉及文件**：
  - ARIA 结构：`App.vue:297-314, 358-371`（筛选栏误用 `role="tablist"`）、`AnimationShowcase.vue:259-292, 336-346, 579-593`（`.step-dots` 有 `role="tablist"` 但内部按钮缺 `role="tab"`/`aria-selected`/`aria-label`；3 部无音轨 `<video>` 缺 `aria-label`、`muted`、「无声教学动画」说明与 `<track>` 字幕）、`MonadLab.vue:517`（`<nav role="tablist">` 覆写地标）、`GhciWorkbench.vue:319-350`（纯图标按钮缺 `aria-label`，全屏遮罩设 `aria-modal="false"`）、`ChapterReader.vue:315-320`（缺 `aria-expanded`）、`ChapterSidebar.vue:94`（进度条缺 `aria-label`）、`AppHeader.vue:46-56, 92`（缺 `aria-current`、移动菜单缺 `Escape` 关闭）。
  - 移动端 `< 768px` 热区低于 `44px`：`ChapterReader.vue:654, 787, 894`、`App.vue:590, 665`、`HeroSection.vue:454`、`AnimationShowcase.vue:757, 947`（因组件 `scoped` 样式优先级高于 `global.css` 导致全局 `44px` 覆盖失效）。
- **修复建议**：修正上述 ARIA 角色与键盘方向键/Escape 行为；为无声视频补全标识与 WebVTT 字幕轨；在各组件 `@media (max-width: 767px)` 中显式设 `min-height: 44px`。

---

## 三、P2（优化建议）

1. **[P2-01] 非合成属性 CSS 过渡与 SVG 属性动画**（`ChapterSidebar.vue:237` 动画 `width`、`GhciWorkbench.vue:620` 动画 `width`、`App.vue:598`/`ChapterReader.vue:433`/`MicroLabs.vue:1769, 1827` 使用 `transition: all`、`MonadLab.vue:139` 动画 `attr: { cx }`）：进度条改为 `transform: scaleX(...)`，`transition: all` 替换为精确属性列表以严格贴合 `DESIGN.md` 第 6 节性能规范。
2. **[P2-02] `index.html` 缺失 Favicon 与 `Instrument Serif` 合成加粗**（`index.html:1-17`、`global.css:134`、`HeroSection.vue:335`、`ChapterReader.vue:409`）：补充内联 SVG `λ` Favicon 消除 404；`Instrument Serif` 仅含 `400` 字重，标题设为 `font-weight: 500` 会触发英文伪粗体，建议改为 `400` 并在 Google Fonts 加载 `Noto Serif SC:wght@400;500;600`。
3. **[P2-03] 缺少 URL Hash 同步与浏览器历史回溯**（`App.vue:52-71, 93-126`）：当前章节仅存 `localStorage`，建议同步轻量 hash（如 `#chapter-06`、`#labs/monad`）以支持链接分享与前进/后退。
4. **[P2-04] 顶部导航滚动高亮盲区与语义标题层级不统一**（`App.vue:204-222`、`ChapterReader.vue:118`、`FoldLab.vue:507`）：位于 `#hero` 时导航仍默认高亮 `curriculum`；`ChapterReader.vue:118` 与 `FoldLab.vue:507` 在 `<h2>` 下仍使用 `<h2>`（同级 `MonadLab`/`MicroLabs` 为 `<h3>`），建议统一调整为 `<h3>`。
5. **[P2-05] `DESIGN.md` 局部细微偏差与 `tsconfig.json` 严格性**（`global.css:102, 183`、`HeroSection.vue:313`、`tsconfig.json:15-16`）：`.btn-secondary` 实白底与文档透明底略有差异；建议开启 `noUnusedLocals` 清理 `MicroLabs.vue:253` 死三元表达式与第 290 行未用 ref。
6. **[P2-06] Haskell 文档与课程细微表述严谨度**（`hackageSignatures.ts:121, 146, 164, 196`、`docs/HACKAGE_VERIFICATION.md:24`、`chapters.ts:318, 569, 1080, 1190-1191`）：
   - `docs/HACKAGE_VERIFICATION.md:24` 建议补充说明在 `base < 4.20`（含 Playground 当前默认的 GHC 9.6.6 / `base 4.18`）中 `Data.List.foldl'` 仍是列表专用签名，只有 `Data.Foldable.foldl'` 泛化为 `Foldable t =>`；
   - `hackageSignatures.ts:164, 196` 节选 `Applicative`/`Semigroup` 类定义时建议标注省略的 `(*>)`/`(<*)` 与 `sconcat`/`stimes`；`maybe` 同步标注 `Data.Maybe / Prelude`；
   - `chapters.ts:318` 描述称「使用 As-模式」但代码未使用；`chapters.ts:569` 习题题干措辞「小于 1000 且所有自然数平方根…」有语病；`chapters.ts:1080` 建议明确 `fail _ = []` 属于 `MonadFail []` 而非 `Monad []`；`chapters.ts:1190-1191` 标题与描述提及「安全累加/Kleisli」但代码仅实现 `powerset`。
7. **[P2-07] Manim 脚本中文字体混排回退、字幕同步与清理**（`manim_scenes/theme.py:52-53, 125`、`fold_reduction.py:19, 244, 273, 426`、`functor_applicative_monad.py:40, 85, 119, 178, 262, 273, 307, 339, 356`、`zipper_navigation.py:21, 145, 277, 303-314`、`manim_scenes/README.md`）：含中文标签避免走 `mono()` 隐式回退；为 `make_caption_bar` 加超宽缩放兜底；同步更新 Fold 结束态空间标尺与 Zipper `modify` 步字幕；补齐三幕签名中的 Typeclass 约束并修正 `m >>= f = join (fmap f m)`；清理 6 处未用导入并在 README 补充 Manim `v0.22.1` 及转码路径。
8. **[P2-08] `AnimationShowcase.vue` 清单时长统一、缓存策略与窄屏 SVG 可读性**（`AnimationShowcase.vue:20, 33, 46, 88, 222`、`public/animations/manifest.json`）：统一 `defaultManifest` 与 `manifest.json` 时长（`0:15`/`0:16`/`0:13`）；补充 `posterUrl` 与 `relatedChapterIds`；生产环境移除 `cache: 'no-store'`；窄屏下为 SVG 舞台设最小宽度支持横向平滑滚动；注明 Zipper「在 GHCi 中验证」示例为 List Zipper。
9. **[P2-09] GHCi 终端多行历史翻页、输入法 `Escape` 与无状态模式 `:reset`/`:help` 语义**（`GhciWorkbench.vue:198-211, 239-263`、`ghciEngine.ts:154-156, 4184-4211`）：允许光标在首/末行时翻阅多行历史；全局 `Escape` 忽略 `e.isComposing`；在无状态 Local/Playground 模式下区分 `:help` 文案并弱化「重置会话」按钮。
10. **[P2-10] GHCi 代理超时间隙、`EPIPE`/`EADDRINUSE` 健壮性、`HOME` 环境变量与文档同步**（`server/ghci-proxy.mjs:80, 210, 289, 408-425, 636`、`ghciEngine.ts:174, 4177`、`docs/GHCI_FEASIBILITY.md:53-60, 129, 132`）：前端超时从 `9s` 提升至 `12s` 对齐后端（版本探测 3s + 执行 8s）；绑定 `child.stdin.on('error')` 与 `server.on('error')`；避免无条件覆写 `HOME: '/tmp'` 破坏 GHCup shim；离线模式增加 16 KB 输入长度上限；同步更新 `GHCI_FEASIBILITY.md` 中 `_ => _` 写法、步数上限（`30000`）与安全边界说明。
11. **[P2-11] FoldLab 输入归一化反馈与 `&&`↔`||` 默认初值切换**（`FoldLab.vue:255-269, 281-286, 450`）：非法数值输入在失焦时回写或提示；`&&` 切 `||` 时若未手工修改初值则自动切为单位元 `False`；将 `config.streamTake` 加入 `watch`。
12. **[P2-12] MicroLabs 与 MonadLab 展示细节打磨**（`microSimulators.ts:154-168`、`MicroLabs.vue:1123`、`monadSimulator.ts:817, 1126, 1324`）：`checkConstraintSatisfied` 仅对 `Eq`/`Ord`/`Show` 递归列表元素（防止误判 `Num [Int]`）；素数筛尾部卡片改写为 `<thunk: sieve (filtered [6..])>` 并注明 Turner 试除筛；Tightrope `banana` 后保持坠落倾角；Knight 路径截断 8 条时显式提示总数；Either 字符串参数补齐转义与中英文一致。

---

## 四、正向亮点与已核验通过项

1. **现代 GHC 9.x / Hackage 体系整体对齐度高**：`hackageSignatures.ts` 与 `docs/HACKAGE_VERIFICATION.md` 全面覆盖 AMP（`Functor => Applicative => Monad`）、FTP（`Foldable t =>`）、SMP（`Semigroup => Monoid`）、MFP（`MonadFail`）、`base 4.20` `Prelude` 导出 `foldl'`、`filterM` 放宽至 `Applicative`、以及 `transformers` 中 `Writer`/`Reader`/`State` 别名体系（无过时构造子写法），全部 14 章完整覆盖 `LYAH_TOC.md`。
2. **交互实验室算法底盘扎实、无伪交互**：Fold 5 大内置预设与 7 算子在有限列表下的数学求值全部正确，`FoldLab.vue` 定时器清理到位；Monad 三定律 576 组全矩阵实测确系真实求值引擎而非硬编码，`do ⇄ >>=` 括号配平与走钢索/骑士漫游/Writer 日志语义准确；Hindley-Milner 类型合一与 Zipper 边界拦截可靠不崩溃。
3. **三层自适应 GHCi 架构清晰且前端零 XSS**：代理零外部依赖且默认仅绑定 `127.0.0.1`，前端全量使用 Vue 插值（无 `v-html`），内置完整惰性求值器保证无网可用。
4. **视觉设计系统与媒体封装基础优秀**：33 个 CSS Token 零未定义引用，严守 `DESIGN.md` 暖纸张色调与零纯黑/零禁用字体/零 Emoji 规范；Manim 色板与网页 1:1 对齐，3 部 MP4 均规范封装为 `H.264 + yuv420p + faststart`（单文件仅 ~550–657 KB），中文字形清晰无豆腐块。

---

## 五、建议修复优先级路线图

1. **第一批（立即止血 P0 安全与阻断）**：
   - 修复 **[P0-01]**（三处 SVG 定位层/动画层拆分）与 **[P0-02]**（补齐 `ScrollTrigger.refresh()`）；
   - 修复 **[P0-03]**（Playground `:t` 改为 `NoMonomorphismRestriction` + `_ => _` + 重写提取正则）与 **[P0-04]/[P0-05]/[P0-06]/[P0-07]**（代理安全加固、移除 `CORS: *`、修本地错误判定与 JSON 崩溃）；
   - 修正 **[P0-09]**（两处课程 `expectedOutput`）、**[P0-11]/[P0-12]**（负数括号与 Zipper 单字符转义）。
2. **第二批（核心交互与教学质量修复）**：
   - 修复 **[P0-08]**（补强 `ghciEngine.ts` 多子句 `let`/`read`/`lookup`/Guards 并同步 8 处实验室 `ghciCode`）与 **[P0-10]**（Fold 无限流 `(++)` 与非等差外推）；
   - 修复 **[P0-13]/[P0-14]/[P1-14]/[P1-16]** 并重新渲染 3 部 Manim MP4。
3. **第三批（体验、性能与无障碍打磨）**：
   - 实施 **[P1-17]** 异步分包消除 500 kB 告警，修复 **[P1-18]/[P1-19]/[P1-20]** 的动画泄漏、WCAG 对比度、ARIA 与移动端 44px 热区，并在本地浏览器完成桌面 + 390px 移动端端到端回归验证。
