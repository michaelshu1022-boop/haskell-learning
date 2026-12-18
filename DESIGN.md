# Design System: Haskell 交互式函数式编程专著（Haskell Interactive Learning Platform）

## 1. Visual Theme & Atmosphere

本平台采用**「编辑部技术专著 × 现代数学实验室」（Editorial Technical Monograph & Mathematical Laboratory）**的视觉语言：以温暖的米白纸张底色取代刺眼的纯白与浮夸的深色霓虹，以深松针青作为克制的单一主强调色，搭配深石板灰的代码终端与清晰的高对比排印，营造安静、理性、像精装学术专著与建筑师工作台一般耐读的学习氛围。

- **Density（信息密度）：** 5 / 10 — Daily App Balanced（阅读区保持呼吸感与 65ch 行宽；交互实验室与 GHCi 工作台采用清晰分隔的结构化信息网格）。
- **Variance（构图变化度）：** 7 / 10 — Offset Asymmetric（主视觉采用不对称编辑分栏，模块间以 12 栏不等宽栅格、两栏对比和顶边分割线组织，严格避免均分三列卡片墙）。
- **Motion（动效质感）：** 6 / 10 — Choreographed Precision（使用 GSAP + `ScrollTrigger` 与 `gsap.matchMedia()`，以克制的阻尼缓动表现归约树演化、类型推导剥离与上下文拆箱，完整响应 `prefers-reduced-motion`）。

## 2. Color Palette & Roles

全站严格限定单一主强调色（Deep Botanical Teal，饱和度约 50%），绝不混用紫色、荧光青或冷暖冲突的灰阶，绝不使用纯黑 `#000000`。

### Surfaces & Backgrounds
- **Warm Editorial Paper** (`#F7F5F0`, `--bg-canvas`) — 全站主画布背景，模拟高端无涂布印刷纸张，降低长时间阅读代码与推导公式的视觉疲劳。
- **Crisp Monograph Surface** (`#FFFFFF`, `--bg-surface`) — 章节阅读面板、实验工作区与类型签名卡片表面。
- **Linen Elevated** (`#EFECE5`, `--bg-elevated`) — 侧边栏分组底色、代码头部工具条、按键次级表面与轻度凹陷区域。
- **Obsidian Slate Code** (`#1B1E24`, `--bg-code`) — 所有 Haskell 代码块、Manim 脚本预览与 GHCi 实时终端背景，提供深沉但非纯黑的代码对比场。

### Typography & Ink
- **Charcoal Ink** (`#181A1F`, `--ink-primary`) — 主标题、正文与核心数学符号，保持高对比度而不生硬。
- **Slate Secondary** (`#525866`, `--ink-secondary`) — 章节导语、辅助说明、类型律注释与表单标签。
- **Pewter Muted** (`#7C8290`, `--ink-muted`) — 章节序号、Hackage 模块路径、时间戳与弱化元数据。
- **Code Chalk** (`#E6EAF0`, `--ink-code`) — 深色代码区内的主前景色。

### Structural Borders
- **Hairline Ink** (`rgba(24, 26, 31, 0.10)`, `--border-subtle`) — 1px 结构分隔线、阅读栏边界与表格横线。
- **Defined Hairline** (`rgba(24, 26, 31, 0.22)`, `--border-strong`) — 交互控件常态边框、激活态轮廓与强调分隔线。

### Single Primary Accent
- **Deep Botanical Teal** (`#1E5A50`, `--accent`) — 全站唯一主强调色：主 CTA、当前章节标记、Functor/Monad 焦点框、激活标签与键盘焦点环。
- **Pine Hover** (`#16443C`, `--accent-hover`) — 主按钮与关键链接的悬停态。
- **Botanical Wash** (`rgba(30, 90, 80, 0.10)`, `--accent-soft`) — 选中状态底色、关键学习目标高亮与交互焦点光晕。

### Semantic Tokens（仅用于教学语义编码）
- **Ochre Amber** (`#A85722`, `--semantic-warn`) — `foldl` Thunk 堆积告警、惰性求值陷阱提示（Pitfall）与延迟节点。
- **Terracotta Error** (`#A63434`, `--semantic-error`) — Hindley-Milner 类型错误、`Nothing` 短路跌落、发散循环与 GHCi 报错。
- **Forest Evaluated** (`#266A4A`, `--semantic-ok`) — WHNF 严格求值完成、Monad 定律校验通过、已掌握章节标记。
- **Prussian Type Blue** (`#2D5A88`, `--semantic-info`) — 类型签名箭头 `::` / `->`、Hackage 权威引用标签与类型变量代换高亮。

## 3. Typography Rules

- **Display / Editorial Titles（`--font-display`）：** `'Instrument Serif', 'Noto Serif SC', serif`。仅用于 Hero 大标题、版块开篇标题与章节主标题；字距紧凑（`-0.02em`），行高克制（`1.08–1.2`），通过字重、衬线节奏与墨色层级而非夸张字号建立权威感。在交互实验室控制条、GHCi 终端与工具栏内部禁止使用衬线体。
- **Body & Interface UI（`--font-sans`）：** `'Plus Jakarta Sans', 'Noto Sans SC', system-ui, sans-serif`。正文最小 `1rem`（16px，辅助元数据最小 `0.875rem` / 14px），行高 `1.75`，阅读段落限制在 `65ch` 以内。
- **Code, Signatures & Metrics（`--font-mono`）：** `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`。用于全部 Haskell 代码、类型签名、`:t` 输出、章节编号、步骤计数器与高密度数值；启用 `font-variant-numeric: tabular-nums` 保证单步演示时不产生跳动。
- **Responsive Scaling：** 大标题采用 `clamp(2.25rem, 4.4vw, 4rem)` 平滑缩放；版块垂直间距采用 `clamp(3.5rem, 7vw, 6rem)`。
- **Strict Bans：** 严禁使用 `Inter`、严禁使用 `Times New Roman` / `Georgia` / `Garamond` / `Palatino`。

## 4. Component Stylings

- **Buttons：** 扁平结构、无外发光。主按钮使用 `--accent` 填充与 `--bg-surface` 文字，悬停切换 `--accent-hover`，按下提供 `translateY(1px)` 的触觉反馈；次级按钮采用透明底 + `1px solid --border-strong`；所有按钮保证不小于 `44px` 最小点击热区（紧凑工具条内保持 `min-height: 36px` 并在移动端扩至 `44px`）。
- **Cards & Containers：** 仅在需要清晰层级时使用 `--bg-surface` 与极柔和的暖色调阴影（`0 10px 30px -18px rgba(24, 26, 31, 0.14)`），圆角控制在 `12px–16px`（克制的建筑几何比例）。在章节目录与速查索引等高密度区域，优先使用 `1px` 顶边/底边分割线与留白替代重卡片堆叠。
- **Code Blocks & Signatures：** 统一以深石板灰 `--bg-code` 呈现，顶部附带 `--bg-elevated` 或深灰工具栏，提供一键「在 GHCi 中运行」与「检查 :t 类型」操作按钮。
- **Inputs & Selectors：** 标签永远位于控件上方（禁止浮动标签），错误信息清晰显示于控件下方；聚焦态使用 `2px solid --accent` 外轮廓（`outline-offset: 2px`）。
- **Empty & Fallback States：** Manim 视频尚未渲染或离线降级时，提供构图完整的交互式 GSAP + SVG 教学演示画布，而非空白框或通用旋转加载圈；数据加载态使用与容器同尺寸的骨架条。
- **Iconography：** 严禁在界面、代码说明或按钮中使用任何 Emoji；图标统一采用 `lucide-vue-next` 线性图标（`stroke-width: 1.75`）与标准 Haskell 数学符号（`λ`、`→`、`::`、`<\$>`、`<*>`、`>>=`）。

## 5. Layout Principles

- **Max-Width Containment：** 全站主体最大宽度 `1380px`，水平居中，桌面端左右留白 `clamp(1.25rem, 3vw, 2.5rem)`。
- **Asymmetric Hero：** 首屏使用 `min-height: min(86dvh, 760px)` 与非对称 12 栏网格（左侧 7 栏编辑排印 + 嵌入式类型公式徽章 + 唯一主 CTA「进入交互实验室」；右侧 5 栏交互式 Lambda / Typeclass 推导预览卡片）。严禁使用居中 Hero，严禁出现「向下滚动探索」或跳动箭头等填充文案。
- **No 3-Equal-Column Cards：** 所有功能区与速查列表采用不对称双栏、侧栏 + 主阅读区（`300px 1fr`）或 2 列交替网格，不出现 3 列等宽营销卡片行。
- **No Overlapping Zones：** 文字、图表与代码区域各自拥有清晰独立的网格轨道，不采用绝对定位堆叠文字覆盖图形。
- **Mobile Collapse (< 768px)：** 所有多栏布局严格折叠为单栏，章节目录收起为可展开抽屉，严禁出现水平溢出滚动条。

## 6. Motion & Interaction

- **Engine & Lifecycle：** 使用 GSAP 3 + `ScrollTrigger`（仅在 `src/main.ts` 注册一次）。全部组件动效通过 `src/composables/useGsap.ts` 创建，基于 `gsap.matchMedia()` 作用域化管理，并在 `onUnmounted` 自动 `revert()`，杜绝 DOM 泄漏。
- **Easing & Physics：** 默认使用带有克制收尾阻尼的缓动（`power3.out` 用于入场，`power2.inOut` 用于节点位移，`back.out(1.25)` 用于 WHNF 归约成型），不使用生硬的线性位移。
- **Hardware Acceleration：** 仅动画化 `transform`（`x`, `y`, `scale`, `rotation`）与 `opacity` / `autoAlpha`，严禁动画化 `width`、`height`、`top`、`left`。
- **Accessibility：** 当 `(prefers-reduced-motion: reduce)` 生效时，跳过滚动入场位移动画并将持续时间归零，同时保持所有交互实验室状态切换清晰可读。

## 7. Anti-Patterns (Banned)

以下视觉与交互模式在本项目中被**严格禁止**：
1. 任何位置出现 Emoji。
2. 使用 `Inter` 字体或 `Times New Roman` / `Georgia` / `Garamond` 等传统默认衬线。
3. 使用纯黑 `#000000` 或纯白无层次界面。
4. 紫色/青色 AI 霓虹渐变、霓虹外发光阴影或大面积渐变标题文字。
5. 三等分均宽卡片功能行与居中对齐 Hero。
6. 编造虚构的统计数字或指标栏（如「99.9% 好评」「10,000+ 学员」「12ms 响应」）。
7. 懒惰的 `LABEL // 2025` 装饰性斜杠标签与「Elevate / Seamless / Unleash / Next-Gen」等空洞宣传词。
8. 「向下滚动探索」「Scroll to explore」文案及上下跳动的箭头图标。
9. 任意元素重叠遮挡或移动端水平滚动溢出。
10. 未经 Hackage 核实的虚构 Haskell 类型签名或失效外链。
