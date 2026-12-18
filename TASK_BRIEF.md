请在当前项目目录 `/home/box/haskell-learning` 从零搭建一个高质量、强交互的 Haskell 学习 Web 应用（Vue 3 + Vite，中文界面）。请直接使用 Swarm 模式并行推进调研、设计、开发与验证。

### 一、内容与参考来源
1. **核心教材**：参考项目根目录下的 `LYAH_TOC.md`（已整理自 Michael 上传的《Haskell 趣学指南》/ Learn You a Haskell for Great Good! 全 14 章目录），按从入门到进阶的清晰学习路径组织内容。
2. **权威文档**：结合互联网官方资料与 GitHub 开源生态，尤其是 `https://hackage-content.haskell.org/`（如 `base`、`Prelude`、`Data.Foldable`、`Control.Monad`）的权威类型签名、Typeclass 定义与规律（Functor/Applicative/Monad Laws）。不要编造 API 或类型签名。

### 二、重难点交互实验室（核心亮点，可玩性要高）
针对 Haskell 最容易绕晕的知识点，设计可单步调试、可改参试玩的交互模块：
1. **Fold 实验室（`foldl` vs `foldr` vs `foldl'`）**：
   - 可视化括号展开与归约过程（单步/自动播放），支持切换列表、二元函数（如 `(-)`、`(:)`、`(++)`、`(&&)`）与初始值；
   - 直观演示 `foldl` 的 Thunk 堆积（空间泄漏）、`foldl'` 的严格求值，以及 `foldr` 在惰性无限列表上的短路/流式消费能力。
2. **Functor / Applicative / Monad 交互实验室**：
   - 可视化对比 `fmap (<$>)`、`<*>`、`>>=` 的类型管道与上下文解包/重组过程；
   - 互动演练经典场景：Maybe（走钢索平衡）、List（非确定性分支 / 骑士路径）、Either、Writer/State，并支持 `do` 语法与脱糖后的 `>>=` 链双向高亮对照；
   - 可交互验证 Monad 三定律（Left Identity / Right Identity / Associativity）。
3. **其他关键概念交互微实验**：
   - 柯里化（Currying）与部分应用、类型推导（Type Inference）可视化；
   - 惰性求值（Lazy Evaluation）与无限列表按需展开；
   - Zipper 数据结构（二叉树/列表焦点移动与 Breadcrumbs 实时状态）。

### 三、Manim Community 动画渲染
- 评估并在最需要数学/结构直觉的难点（例如 `foldl` vs `foldr` 归约树、Functor/Monad 态射变换）使用 Manim Community（`https://www.manim.community/`，本机已有 `python3`、`uv`、`ffmpeg`）渲染精简高质量教学动画（MP4/WebM，嵌入页面播放，并在仓库保留 Manim 源码脚本）。
- 若环境缺少 LaTeX，请使用 Manim 的 `Text` / `MarkupText` / 几何图形避免 LaTeX 依赖；若受限于环境无法完成渲染，请明确记录原因并以高质量 GSAP + SVG 交互动画替代，确保页面完整可用。

### 四、网页集成 GHCi（重点调研并落地）
- 调研并实现网页集成 GHCi 的最佳可行方案，让学习者能在页面内直接运行 Haskell 代码、查看 `:t` 类型推导并一键载入各章节示例代码试跑：
  - 优先评估真实可执行方案（例如：本机安装/启动轻量沙盒化 GHCi 后端代理、GHC WASM 浏览器运行、或桥接官方 Haskell Playground API），并做好超时与安全限制；
  - 若需要本地后端服务，请提供一键启动方式，并在前端明确显示当前引擎状态（如本地 GHCi / WASM / Playground / 降级模拟模式），保证无论离线还是在线页面都能流畅交互。

### 五、前端视觉与动效要求
- **Stitch Skill**：使用已配置的 Stitch skill 规划整站视觉系统、信息层级与组件排版，保证精致、高可读性的交互式技术教科书质感。
- **GSAP Skill**：使用已安装的 GSAP skills 实现专业级全站动效（`ScrollTrigger` 滚动编排、平滑过渡、时间轴可控的演示动画，并兼容 `prefers-reduced-motion`）。

### 六、交付与本地验证
- 请完成 `npm run build` 确保零报错，并启动本地预览验证所有交互实验室、GHCi 面板、Manim 动画与 GSAP 动效均能正常渲染与操作。
- 仅在本地开发与验证，**不要**推送到 GitHub，也**不要**执行线上部署。
