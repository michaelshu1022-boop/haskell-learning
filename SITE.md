# SITE.md — Haskell 交互式学习平台项目宪章

## 1. Core Identity

- **Project Name:** Haskell 交互式函数式编程专著（Haskell Interactive Learning Platform）
- **Stitch Project ID:** `[local-monograph-haskell-learning]`
- **Mission:** 以《Haskell 趣学指南》（Learn You a Haskell for Great Good!）完整 14 章体系为学习主干，结合 Hackage 官方 GHC `base` 权威类型签名、可单步推演的重难点交互实验室、Manim Community 教学动画与网页端多级 GHCi 实时工作台，帮助中文学习者真正吃透纯函数式编程的核心直觉。
- **Target Audience:** 具备基础编程经验、希望系统攻克 Haskell 惰性求值、高阶折叠、代数数据类型、Functor / Applicative / Monad 与 Zipper 的开发者、计算机专业学生与函数式编程爱好者。
- **Voice:** 精准、克制、清晰、富有数学美感与教学同理心——像一本可以亲手拨动齿轮的精装函数式编程专著。

## 2. Visual Language

- **Primary Vibe:** Editorial Monograph（编辑部技术专著）
- **Secondary Vibe:** Mathematical Precision（数学结构精确感）
- **Tertiary Vibe:** Warm Tactile Paper（暖纸张触感与深石板代码对比）
- **Design System Source of Truth:** 详见根目录 [DESIGN.md](./DESIGN.md) 与样式令牌 [src/styles/tokens.css](./src/styles/tokens.css)。

## 3. Architecture & File Structure

本项目基于 **Vue 3 + Vite + TypeScript** 构建单页交互式学习应用，辅以零外部依赖的本地 Node.js GHCi 代理与 Manim Community 动画脚本目录：

- `DESIGN.md` / `SITE.md` — 视觉规范与整站宪章
- `index.html` — 字体加载（Instrument Serif, Plus Jakarta Sans, JetBrains Mono, Noto Serif SC, Noto Sans SC）与应用挂载点
- `src/styles/` — 设计令牌（`tokens.css`）与编辑部全局排版规则（`global.css`）
- `src/types/haskell.ts` — 章节、代码片段、Hackage 签名与动画清单的共享类型契约
- `src/composables/useGsap.ts` — 兼容 `prefers-reduced-motion` 与组件卸载自动回收的 GSAP 编排工具
- `src/data/` — 14 章完整课程内容（`chapters.ts`）与经 Hackage 核验的权威类型签名库（`hackageSignatures.ts`）
- `src/engine/` — 纯 TypeScript 驱动的 Fold 归约器、Monad 状态机与柯里化/惰性/Zipper 推演引擎
- `src/services/ghciEngine.ts` & `server/ghci-proxy.mjs` — 三级降级 GHCi 架构（本地沙盒 GHCi → 官方 Haskell Playground → 浏览器内置离线求值与类型推导引擎）
- `src/components/` — 顶栏导航、非对称 Hero、14 章目录与阅读器、Manim 动画剧场、GHCi 实时工作台及三大交互实验室（`labs/FoldLab.vue`, `labs/MonadLab.vue`, `labs/MicroLabs.vue`）
- `manim_scenes/` & `public/animations/` — Manim Community 无 LaTeX 教学动画脚本与渲染产物清单

**Navigation Strategy:** 固定顶部导航栏提供四大核心分区锚点平滑切换（`课程路径`、`交互实验室`、`动画剧场`、`Hackage 速查`），右侧常驻「GHCi 工作台」抽屉切换按钮，任何章节代码或实验室表达式均可一键注入 GHCi 即时验证。

## 4. Live Sitemap & Delivery Status

- [x] `index.html` — 应用入口与中英排版字体配置
- [x] `#hero`（`HeroSection.vue`）— 非对称编辑部首屏与交互式类型签名卡片
- [x] `#curriculum`（`ChapterSidebar.vue` + `ChapterReader.vue`）— 四阶段 14 章完整教材阅读器、本地进度追踪、陷阱提示、习题解析与 Hackage 卡片
- [x] `#labs`（`FoldLab.vue` / `MonadLab.vue` / `MicroLabs.vue`）— 重难点可单步交互实验室集群
- [x] `#animations`（`AnimationShowcase.vue`）— Manim Community 教学动画剧场与 GSAP+SVG 交互回退视图
- [x] `#hackage`（`App.vue` 集成速查目录）— 按分类与关键字检索的 Hackage 权威类型签名与代数定律索引
- [x] `GhciWorkbench.vue` — 可展开/收起的底部与侧边 GHCi 实时求值与 `:t` 类型检查工作台

## 5. The Roadmap (Backlog)

### High Priority（核心交付）
- 完成设计系统与令牌落地，统一编辑部纸张质感与深石板代码视觉。
- 落地 14 章《Haskell 趣学指南》结构化中文内容及经核验的 Hackage 类型签名数据。
- 完成 Fold 实验室（`foldl` vs `foldl'` vs `foldr`）、Functor/Applicative/Monad 实验室与三大核心微实验。
- 实现三级 GHCi 网页集成（本地代理 + Haskell Playground + 内置离线引擎），支持一键载入运行与 `:t` 查询。

### Medium Priority（教学增强）
- 渲染并接入 Manim Community 教学动画（Fold 归约树、Functor/Applicative/Monad 态射演化、Zipper 导航），并提供无缝 GSAP+SVG 交互演示备选。
- 在阅读器中支持学习进度 `localStorage` 持久化、阶段切换与一键跳转对应交互实验室。
- 在 Monad 实验室中实现 `do` 语法块与脱糖后 `>>=` 链条的双向悬停/点击高亮联动。

### Low Priority（后续扩展建议）
- 支持导出个人学习进度与练习笔记为 Markdown。
- 增加自定义代数数据类型（ADT）图形化构造器练习。

## 6. Creative Freedom Guidelines

- **保持学术克制与可玩性平衡：** 允许并鼓励在交互实验室中通过精准的 SVG 几何动画与实时状态反馈放大 Haskell 抽象概念的直觉，但所有视觉表达必须服务于数学语义，不做无意义的装饰特效。
- **类型真实性红线：** 所有展示的类型签名与代数定律必须忠于 GHC `base`（现代 `Foldable` / `Semigroup` / `Applicative` 继承体系），若与原书早期列表特化版本有差异，需明确标注说明。
- **离线与可访问性韧性：** 即使在无外网、无本地 GHC 或开启系统减少动态效果的情况下，页面依然必须保持 100% 功能可用、排版整洁且无阻塞报错。
