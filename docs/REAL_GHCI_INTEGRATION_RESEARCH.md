# `haskell-learning` 生产环境集成真实 GHCi 技术调研与落地方案

> **基线版本**：`main @ f18e4d7`（Vue 3.5 + TypeScript + Vite 6，生产托管于 Vercel `https://haskell-learning.vercel.app`）  
> **前置参考**：本文档承接并更新早期 V1 阶段的 [`docs/GHCI_FEASIBILITY.md`](./GHCI_FEASIBILITY.md)，直接基于当前 `f18e4d7` 的真实代码（`server/ghci-proxy.mjs`、`src/services/ghciEngine.ts`、`src/components/GhciWorkbench.vue`、`src/components/studio/ProgrammingWorkbench.vue`、`src/engine/studioEvaluator.ts`、`src/components/H99Arena.vue`）展开诊断与架构设计。

---

## 目录

1. [现状基线与差距诊断（Vercel 生产 vs 本地开发）](#1-现状基线与差距诊断vercel-生产-vs-本地开发)
2. [四种真实 GHCi 生产架构深度技术对比](#2-四种真实-ghci-生产架构深度技术对比)
3. [面向 `haskell-learning` 的具体推荐落地方案](#3-面向-haskell-learning-的具体推荐落地方案)
4. [安全加固矩阵（纵深防御设计）](#4-安全加固矩阵纵深防御设计)
5. [会话生命周期、进程池与容量成本估算](#5-会话生命周期进程池与容量成本估算)
6. [分阶段实施路线图与验收标准](#6-分阶段实施路线图与验收标准)
7. [关键参考资料](#7-关键参考资料)

---

## 1. 现状基线与差距诊断（Vercel 生产 vs 本地开发）

### 1.1 相对旧版 `docs/GHCI_FEASIBILITY.md` 的重要代码演进

旧版 `docs/GHCI_FEASIBILITY.md` 撰写于 V1 初始化阶段，其中若干结论已与当前 `f18e4d7` 实现存在明显偏差，需先对齐基线：

- **禁止启动自动探测**：旧文档描述「页面加载时自动探测 `/api/ghci/health`（1.2s）」，但当前 V6+ 架构为确保纯静态托管零报错，`GhciWorkbench.vue:139-145`、`ProgrammingWorkbench.vue:201-211` 均默认纯浏览器离线引擎，**仅在用户手动点击检测按钮时才请求 `/api/ghci/health`**；`H99Arena.vue:128-136` 更是硬编码返回 `bridgeOnline: false`。
- **离线引擎与可视化器体量已显著演进**：当前离线引擎与可组合可视化器已模块化拆分（`ghci-engine` 约 `103.85 KB`、`studio-engine` 约 `107.22 KB`），已具备命名隔离会话（`'drawer'` / `'workbench-repl'` / `'ephemeral'`）、Haskell 2010 缩进 layout 去糖（`src/engine/haskellLayout.ts`）、正确的一元负号优先级（`-2 ^ 2 == -4`）、递归深度保护（`900` 层 / `250,000` 步）、Damas-Milner `let` 泛化约束检验，以及 30+ Prelude 函数的多阶段可组合动画（`EvaluationVisualizer.vue`）。
- **本地代理已完成基础安全与多子句加固**：`server/ghci-proxy.mjs` 已补充多子句 `:{ ... :}` 包装（`formatDeclBlocks`）、并发上限 `MAX_CONCURRENT_GHCI = 3`、堆限制 `+RTS -M256m -RTS`、进程组 `SIGKILL`、8 KB 代码 / 32 KB 输出上限与 Host/Origin 校验。

### 1.2 本地开发 vs Vercel 生产能力矩阵

| 能力维度 | 本地 `npm run dev:full`（已装 `ghc`） | 本地 `npm run dev:full`（未装 `ghc`） | 本地 `npm run dev` | **Vercel 生产环境（当前静态 `dist/`）** |
| :--- | :--- | :--- | :--- | :--- |
| `/api/ghci/health` 与 `/api/ghci/eval` | `vite.config.ts:89-91` 反向代理至 `127.0.0.1:4177` | 同左（代理转发至 `play.haskell.org`） | Vite 错误兜底返回 HTTP 200 `{ bridgeOnline: false }` | **不存在**（仓内无 `api/` 与 `vercel.json`，返回 404/SPA HTML，手动探针必然失败） |
| 真实 GHC 9.x 编译与执行 | 手动检测后可用（`local-ghci`） | 手动检测后可用（`haskell-playground`，8s 超时/受 429 限流） | 不可用 | **完全不可用**（`play.haskell.org` 仅在代理端调用，且无生产可用网关） |
| 持久化 REPL `let` 绑定 | 离线模式有效；**`local-ghci` 跨请求失效** | 离线模式有效；**Playground 无状态** | 离线模式有效（限 JS 子集） | 仅离线模式有效（限 JS 子集） |
| H-99 88 题自动校验 | **离线兜底**（`H99Arena.vue:129-136` 硬编码禁用在线分支） | 同左 | 同左 | **离线兜底**（官方参考解实测仅约 25% 可离线通过，树/图/IO/扩展题为 0%） |
| 多阶段动画可视化（`EvaluationVisualizer`） | 浏览器引擎实时驱动；结果差异时自动降级 2 步结果卡 | 同左 | 浏览器引擎实时驱动 | 浏览器引擎实时驱动（0ms 响应） |

### 1.3 当前架构的六大核心技术缺口（代码级证据）

1. **`:t` / `:k` / `:info` 本质仍依赖静态查表与受限推导**
   - `src/services/ghciEngine.ts:246-610` 内置三张硬编码表：`AUTHORITATIVE_TYPES`（~135 项）、`AUTHORITATIVE_KINDS`（仅 32 项）、`AUTHORITATIVE_INFO`（仅 16 项）。
   - **`:k`（`5274-5294`）是 100% 精确字符串查表，零 Kind 推导**：输入 `:k Tree`、`:k Maybe [Int]`、`:k (,,)` 或自定义类型构造子/多态 Kind（`PolyKinds`）一律报错。
   - **`:info`（`5297-5348`）无法查询用户 `data`/`newtype`/`type` 类型名、自定义 `class`/`instance`、运算符优先级（`infixl`/`infixr`）与模块来源**。
   - **`:t`（`5351-5429`）对顶层显式类型签名（`5091` 行被直接剥离）无感知**；`parseSimpleTypeText`（`4805-4830`）仅支持最基础的单态类型，无法解析函数箭头、元组、约束与用户 ADT 注解。

2. **ADT / GADT / `newtype` / Record 语法 / `deriving` 存在结构性缺陷**
   - `newtype` 与 `type` 同义词在 `preprocessMultiLineSource`（`5080-5082`）被直接丢弃，不会注册构造子，导致 `newtype Wrapper = Wrapper Int` 在构造或模式匹配时立即报未定义。
   - 多行 `data` 声明（如分行写 `| Node ...` 或 `deriving (...)`）未被合并，续行会落入求值行导致语法错误（`5076-5083`）。
   - **Record 语法完全不可用**：`parseDataConstructors`（`4953-5002`）会将 `data Person = Person { name :: String, age :: Int }` 中的字段名与类型名一并计入构造子参数个数（错算为 4 元而非 2 元），且解析器不支持记录构造、字段访问函数与记录更新（`p { age = 2 }`）。
   - **GADT 与中缀数据构造子**（如 `data Expr a where ...`、`Tree a :*: Tree a`）无法解析。
   - **多构造子 ADT 的 HM 类型推断缺陷**：`registerDataCon`（`4367-4381`）把构造子的返回类型设为 `tCon(构造子名)` 而非 `tCon(类型名)`，导致 `data Tree a = Empty | Node a (Tree a) (Tree a)` 中 `Empty :: Empty` 与 `Node :: ... -> Node` 在 `:t` 推断时无法统一。
   - **`deriving (...)` 被整段剥离（`4957`）**：`Ord`（`compareValues:1887-1937`）、`Read`、`Enum`（`succ`/`pred`）、`Bounded`（`minBound`/`maxBound`）及 `DeriveFunctor` 均不支持用户自定义 ADT。

3. **自定义 Typeclass 与 GHC 语言扩展完全空白**
   - `KEYWORDS`（`640-650`）不包含 `class`、`instance`、`deriving`、`infix*`，自定义 `class`/`instance` 无法解析。
   - `checkConcreteConstraint`（`4832-4873`）硬编码约 14 个单参数类型类，对未知类静默返回 `'satisfied'`；所有 `{-# LANGUAGE ... #-}` 编译指令均被剥离（`5075`），不支持多参数类型类、`TypeFamilies`、`GADTs`、`OverloadedStrings`、`RankNTypes`、`LambdaCase`、`TypeApplications`、`FlexibleInstances` 等现代 Haskell 常用扩展。

4. **真实 GHCi 侧至今仍为「无状态单次进程」**
   - `server/ghci-proxy.mjs:530-542, 378-484` 每次 `POST /api/ghci/eval` 均新起一次 `ghci` 子进程并在脚本末尾拼接 `:quit`；单行 `let x = 42` 被改写为 `print (42)`，请求结束即销毁。
   - HTTP 协议（`ghciEngine.ts:199-204`）不传递 `sessionId`，服务端也无会话管理器；`GhciWorkbench.vue:249-254` 未向外部引擎传 `preamble`；`ProgrammingWorkbench.vue:853-860` 的底部 REPL 仅传编辑器文件定义，不保留上一轮 REPL 输入的 `let` 绑定——因此一旦切换为 `local-ghci`，**持久化 REPL 体验反而退化**。

5. **标准库外 Hackage 包缺失与 `import` 静默失真**
   - 离线模式 `ghciEngine.ts:5075, 5450-5456` 静默丢弃所有 `import` 行并返回「已导入标准模块」，连不存在的包也会「导入成功」。
   - `Data.Map`、`Data.Set`、`Data.Text`、`Data.ByteString`、`Data.Aeson`、`Control.Monad.State/Reader/Writer`、`Test.QuickCheck`、`Text.Parsec` 均无运行期实现（`Writer`/`Reader`/`State` 仅存在于静态查表文档中）。
   - 即使在本地代理中，`server/ghci-proxy.mjs:66-67` 也将 `Data.ByteString` 与 `Data.Text.IO` 正则拦截，且宿主机默认未预装常用教学 Hackage 包。

6. **H-99 与工作台缺乏统一的生产级真实 GHC 通道**
   - `H99Arena.vue:1028-1089` 已写好在线真实 GHC 校验逻辑，却因 `getSessionGhciHealth()` 硬编码 `bridgeOnline: false` 成为死代码；对于涉及 `import`/`class`/`instance`/`{-# LANGUAGE`/`System.Random` 的题目，生产用户完全无法自动校验。
   - 详见 [`ProgrammingWorkbench.vue:690-770`](../src/components/studio/ProgrammingWorkbench.vue)：工作台已有非常好的**混合雏形**（先跑本地 `evaluateStudioSource` 生成动画步进，若启用真 GHCi 则用真值覆盖，并在不一致/离线失败时退化为 2 步结果卡），但缺少真正可达的生产级 GHCi 后端与有状态协议。

---

## 2. 四种真实 GHCi 生产架构深度技术对比

### 2.1 综合决策对比矩阵

| 评估维度 | 方案 A：浏览器 GHC WASM (`ghc-wasm-meta` / WASI) | 方案 B：自托管沙盒 GHCi 微服务（Docker + `nsjail`/Firecracker） | 方案 C：公共执行 API（`play.haskell.org` / Judge0 / Wandbox） | **方案 D：混合架构（保留 JS 可视化 + 沙盒 GHCi 后端）** |
| :--- | :--- | :--- | :--- | :--- |
| **100% 真实 GHC 9.x 语义** | 高（字节码解释器；但缺 `CPP`/原生链接/部分 RTS 参数） | **100% 原生 GHC 9.10/9.12** | `play.haskell.org` 是；Judge0 仅 **GHC 8.8.1** | **100% 原生 GHC 9.10/9.12**（离线降级用 JS 子集） |
| **有状态交互式 REPL (`let`/`:l`/`:t`/`:k`/`:i`)** | 非开箱即用，需自研维护 GHC-API WASM 包装层 | **原生完整支持**（WebSocket + 持久化预热 GHCi 进程池） | **全部不支持**（均为无状态单次批处理） | **原生完整支持**（在线走 WS 会话池，断网回退离线命名会话） |
| **常用 Hackage 教学包** | 打包进 sysroot 会令体积暴涨至 100–220 MB+ | **支持**（Docker 构建期预装 `containers`/`mtl`/`text`/`QuickCheck`/`aeson` 等，运行期零下载） | `play.haskell.org` 有预装包；Judge0/Wandbox 极受限 | **支持**（同方案 B） |
| **首次加载 / 冷启动** | **~49 MB（仅 `base`）~ 220 MB 压缩包**；首访数秒至数十秒 | 前端 **0 KB 增量**；预热池附加 **<50 ms**（Fly.io 休眠唤醒约 0.5–1.5s） | 前端 0 KB；单次网络 + 编译 **0.5–4s** | 前端 **0 KB 增量**；可视化 **0 ms**；真实 GHCi **<50 ms 建连 / 30–150 ms 求值** |
| **安全隔离强度** | 浏览器天然沙盒（零服务端 RCE 风险） | **极高**（Firecracker 硬件隔离 或 `nsjail`/`bwrap` + cgroups v2 + seccomp + `-XSafe`） | 由第三方承担 | **极高**（同方案 B；且基础动画在浏览器跑，大幅削减服务端算力与攻击面） |
| **Vercel 兼容性** | 需配置 COOP/COEP 头（多线程 `SharedArrayBuffer`），高下载流量可能推高 Vercel 带宽费 | **极佳**（Vercel 托管静态前端，独立域名/子域直连 `https://` + `wss://` 后端） | 需代理规避 CORS/限流，Vercel 共享出口 IP 极易触发 `429` | **极佳**（完全契合现有静态部署模式，零改造 Vercel 托管结构） |
| **工程维护成本** | 极高（追踪上游 `ghc-wasm` API 变更、Safari/Brave Worker 兼容与 4 GB 内存限制） | 中（标准 Docker + `nsjail`/Fly.io 运维，代码完全可控） | 低（但受制于外部停服/限流/ToS） | **中**（复用现有 `EvaluationVisualizer` 与 `ProgrammingWorkbench` 混合回退机制） |
| **月度成本（起步 DAU 50–500）** | $0 算力（但有 CDN 大文件带宽成本） | **$6.5 – $25 / 月**（Hetzner CX23 €5.49 或 Fly.io 1–2GB） | 免费但不可商用（`play.haskell.org`）；Judge0 RapidAPI **$45–$170/月** | **$6.5 – $25 / 月**（静态前端 $0 + 单机/单实例沙盒后端，基础练习走本地零后端消耗） |
| **生产推荐评级** | ❌ 暂不作为主引擎（可列为长期观察） | ⚠️ 缺教学动画，需与前端可视化结合 | ❌ 严禁作为生产主后端 | ✅ **强烈推荐（最佳综合解）** |

---

### 2.2 方案 A 深度评估：浏览器端 GHC WASM（`ghc-wasm-meta` / WASI）

在 Haskell 社区中，围绕 WebAssembly 存在**三种极易混淆的技术形态**，必须严格区分：

1. **AOT 编译固定 Haskell 应用为 `.wasm`（`wasm32-wasi-ghc` + `browser_wasi_shim`）**：
   - 已非常成熟（用于 Reflex/Miso 前端应用或 `pandoc-wasm`），但产物体积因打包 GHC RTS 仍偏大（Hello World ~1 MB，`pandoc-wasm` 未压缩 ~58 MB / 压缩后 ~15–16 MB）。该模式仅能运行**预先编译好的代码**，无法在浏览器中编译用户任意输入的 Haskell 源码。
2. **GHC 上游 `-fghci-browser`（Tweag / Cheng Shao, 2024–2025）**：
   - 虽名为「GHCi Browser Mode」，但**并不是在浏览器里跑 GHC**！它是在本地宿主机（x86_64/arm64）运行 `wasm32-wasi-ghc --interactive -fghci-browser`，通过本地 WebSocket 驱动浏览器里的远程 `iserv` WASM 解释器，定位是前端 JSFFI 本地开发调试，**无法消除服务端**。
3. **真正纯浏览器内运行 GHC 编译器（2024–2026 实况）**：
   - **早期容器模拟方案（`container2wasm`, 2024）**：把完整 Linux + GHCi 容器通过 Bochs CPU 模拟编译到 WASM，压缩体积高达 **~220 MB**，启动和求值极慢，不可用于交互教学。
   - **原生 GHC-to-WASM 方案（`haskell-wasm/ghc-in-browser` 2025.10 / Serokell `ghc.dev` 2026.12）**：已证明可将基于 GHC API 的程序直接编译为 WASM 并在浏览器内用字节码解释器运行用户代码，但用于 `haskell-learning` 生产环境仍面临四重硬瓶颈：
     - **下载与内存门槛高**：仅含 `base` 与 `.hi` 接口文件的 GHC WASM sysroot 压缩后约 **49 MB**（LiveCodes 实测基准），加入常用包后迅速膨胀至 **100 MB+**；`wasm32` 线性内存硬顶 4 GB，而浏览器标签页在内存紧张时易 OOM 崩溃。
     - **非现成 GHCi REPL**：浏览器 WASI 无 `fork`/`exec`/`pipe`，无法调用 `clang`/`gcc`（`CPP`）、`wasm-ld` 或 `cabal`；`ghc-in-browser` 默认以 `Main.hs` 批运行为主，要实现完整有状态 `:t`/`:k`/`:info`/`:l` 必须自研并长期跟进上游 GHC API 的 WASM 封装层。
     - **Vercel 跨域隔离副作用**：若启用多线程 RTS 与 `SharedArrayBuffer`，Vercel 必须全局下发 `Cross-Origin-Opener-Policy: same-origin` 与 `Cross-Origin-Embedder-Policy: require-corp`，极易破坏外部字体、内嵌视频或第三方链接行为。
     - **跨浏览器稳定性风险**：社区实测显示不同浏览器（Safari / Brave / Chrome）的 WebWorker + WASI 兼容仍有差异。
- **附注 — MicroHs WASM（`@live-codes/browser-haskell`）**：体积仅 **~1.9 MB** 且启动瞬时，支持浏览器 REPL，但它是 Lennart Augustsson 的 SK 组合子独立实现（使用 `MiniPrelude`），**不是 GHC**，缺少 GHC 扩展与一致的报错信息，无法替代真实 GHCi 教学。

---

### 2.3 方案 B 深度评估：自托管沙盒 GHCi 微服务

#### 运行时引擎选型：为何选择「隔离 `ghci` 子进程池」而非 `hint` / `mueval`
- **不选 `hint`（进程内 GHC API）**：GHC 的 `HscEnv` 非线程安全，高并发下易崩溃；每次编译都会在主进程堆中累积符号与 AST 缓存（内存难回收）；单个用户 OOM 或 segfault 会直接拖垮整个后端进程。
- **不选 `mueval`**：面向无状态单表达式求值，难以支持多行模块定义、持久化 `let` 会话与交互式 `:t`/`:k`/`:info`，且对最新 GHC 9.x 适配滞后。
- **推荐「预热沙盒 `ghci` 子进程池」**：每个活跃会话独占一个 OS 级沙盒内的 `ghci` 进程，崩溃/超时/OOM 时 `SIGKILL` 整个进程组（或 cgroup）即可 100% 回收内存，并通过唯一随机哨兵提示符（Sentinel Prompt，类似 `ghcid` / `ghciwatch`）实现毫秒级同步输出与流式推送。

#### 隔离机制与托管平台兼容性（2025–2026 实测陷阱）

| 托管平台 | 底层隔离 | `nsjail` / `bwrap` 兼容性 | WebSocket 支持 | 2025–2026 参考价格 | 综合评语 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hetzner Cloud VPS**（CX23 / CPX22） | KVM 独立 Linux 内核 | ✅ **完整原生支持**（root + cgroups v2 + `nsjail`/`bwrap` + seccomp） | ✅ 原生无超时上限（Caddy 自动 TLS） | **CX23（2 vCPU / 4 GB RAM / 20 TB 流量）：€5.49/月（约 $6.49）** | **性价比之王**；单机可稳扛 ~18–25 并发 GHCi，适合个人/中小教学站点 |
| **Fly.io Machines** | **原生 Firecracker microVM** | ⚠️ 硬件 microVM 已提供强边界；内层可用 `bwrap`/`rlimit`（但嵌套 cgroup v2 控制器受限） | ✅ 原生支持，且支持空闲自动 `stop`/`suspend` 与请求唤醒 | `shared-cpu-1x` 1 GB：**~$6.70/月**；`shared-cpu-2x` 2 GB：**~$13.39/月**（休眠态仅收根卷 $0.15/GB-月） | **最佳托管 PaaS**；免运维内核与证书，自带硬件虚拟化边界与按需缩容 |
| **DigitalOcean / AWS Lightsail** | KVM 独立 Linux 内核 | ✅ 完整原生支持 | ✅ 原生支持 | 2 GB RAM：**$12–$18/月**；4 GB RAM：**$24/月** | 运维直观、账单固定，但单 GB 内存价格约为 Hetzner 的 3–4 倍 |
| **Google Cloud Run** | gVisor / 受限容器 | ❌ **不可用**（1/2 代均禁止 `CLONE_NEWUSER` / `uid_map`，`nsjail`/`bwrap` 报 `Operation not permitted`） | ⚠️ 强制 **60 分钟**断连，且连接存活期间持续按 CPU+内存计费 | 2 GB + 1 vCPU 常驻 24/7 约 **$75/月** | 无法做单容器多租户沙盒隔离，大镜像冷启动明显，不推荐 |
| **Railway** | 受限容器 / Sandboxes | ❌ 标准容器 `NoNewPrivs: 1` 禁用 `nsjail`；需用 Isolated VM Sandboxes | ✅ 原生支持 | 标准容器 ~$30/月（1 vCPU+1 GB）；Isolated VM **翻倍（~$60/月）** | 成本偏高，性价比不及 Fly.io / Hetzner |
| **Vercel Functions / Vercel Sandbox** | Fluid Compute / Firecracker microVM | Functions ❌；Vercel Sandbox ✅（原生 Firecracker + OCI 镜像） | Functions 最长 300s/800s；Sandbox 可暴露端口（Hobby 最长 45 分钟 / 10 并发） | Sandbox：活跃 CPU **$0.128/vCPU-hr** + 内存 **$0.0212/GB-hr**（24/7 约 $15.26/GB-月起） | 适合留在纯 Vercel 体系做短时按需沙盒，但稳定教学流量下成本明显高于 Hetzner/Fly.io |

---

### 2.4 方案 C 深度评估：公共 Playground / 在线执行 API

- **`play.haskell.org`（`haskell/play-haskell`）**：
  - 优点：GHC 8.4–9.14 版本新、预装热门 Hackage 包（`aeson`/`text`/`vector`/`mtl`/`QuickCheck` 等）、开源可自托管（其底层采用 `systemd-run` + `bwrap`）。
  - 致命短板：**严格无状态批编译运行 `main :: IO ()`**，官方明确不支持交互式 GHCi / `stdin`（Issue #49）；`:t`/`:k` 需靠 `PartialTypeSignatures` 奇技淫巧且不支持 `:info`；存在 IP 级 `429 Too Many Requests` 限流且**无任何 SLA**。若从 Vercel 服务端转发，全站用户共享出口 IP 很快触发封禁，也违背社区公共基础设施使用礼仪。
- **Judge0（CE / RapidAPI）**：
  - 致命短板：默认 CE v1.13.1 仍停留在 **2019 年的 GHC 8.8.1**；无状态批处理（无 REPL、无 `:t`/`:k`/`:info`）；RapidAPI Pro 起步 **$44.99/月**（2,000 次/日），Ultra **$89.99/月**；自托管依赖 `isolate` 且需要 `privileged: true`，在现代 cgroup v2 Linux 上兼容性问题频发。
- **Wandbox**：免费无 SLA、机房位于日本延迟波动大、存在未文档化 WAF 限流/封禁、纯无状态批处理，不可用于生产。
- **Piston API（`emkc.org`）**：**2026 年 2 月 15 日起公共 API 已全面转为白名单鉴权（返回 `401`）**，明确不向个人/作品集/商业应用发 Key，仅剩自托管开源镜像（且同样为无状态批执行）。
- **结论**：所有公共 API 均**排除**作为 `haskell-learning` 生产主引擎（`play.haskell.org` 仅保留在本地开发 `dev:ghci` 未装 `ghc` 时的开发者便利兜底）。

---

### 2.5 方案 D 深度评估：混合架构（Hybrid Architecture — 推荐核心路线）

方案 D 精准发挥本项目已经建立的独特优势，而不做推倒重来：

1. **视觉与教学层留在浏览器（0ms 零成本）**：
   - `EvaluationVisualizer.vue` + `composableTracer.ts` + `studioEvaluator.ts` 继续在纯浏览器端以 0ms 延迟提供 30+ 函数、任意 `.`/`$`/嵌套堆叠、双轨分流（`partition`/`span`/`break`）、分组聚类（`group`）与显式截断动画；
   - 离线引擎同时作为**零网络/后端故障时的瞬时兜底**，并保持页面首次加载 **0 自动探针**或按需轻量连接策略。
2. **语义权威与有状态执行交给自托管沙盒 GHCi 后端**：
   - 真实 GHC 9.10（预装 `containers`/`mtl`/`transformers`/`text`/`bytestring`/`QuickCheck`/`parsec`/`aeson`）处理：
     - **交互式有状态 REPL**（`GhciWorkbench` 抽屉 + `ProgrammingWorkbench` 底部 `StudioBottomConsole`）：跨轮次保留 `let` 绑定、模块加载、真实 `:t` / `:k` / `:info` / `:browse`；
     - **完整语言特性**：自定义 `data`/`newtype`/`GADTs`/Record/`deriving`、自定义 `class`/`instance`、现代 `{-# LANGUAGE ... #-}` 扩展；
     - **H-99 88 题真实校验**：彻底激活 `H99Arena.vue:1028-1089` 的真 GHC 校验管线，将 88 题可自动验证率从当前离线 ~25% 跃升至 **90%+**（仅剩纯开放讨论题与宿主 IO 题走自查）。
3. **结果一致性融合（无缝复用 `f18e4d7` 现有机制）**：
   - 在 `ProgrammingWorkbench.vue:690-770` 中已经实现了「先跑浏览器追踪器 + 真实 GHCi 校验覆盖 + 差异时降级 2 步真实结果卡 + 报错优先展示真实 GHC 诊断」。升级为生产混合架构后，这套融合机制可直接平滑承接，**既不牺牲动画体验，也绝不向学习者展示与真实 GHC 矛盾的错误结果**。

---

## 3. 面向 `haskell-learning` 的具体推荐落地方案

### 3.1 推荐系统拓扑

**首选部署组合**：Vercel 静态前端（`https://haskell-learning.vercel.app`）+ **Fly.io（首选省心 Firecracker 托管）或 Hetzner CX23 VPS（首选极致性价比 `nsjail` + Caddy）** 运行独立 `ghci-runner` 微服务（独立域名如 `https://ghci.haskell-learning.<domain>` / `wss://ghci.haskell-learning.<domain>`）。

```mermaid
flowchart LR
    subgraph Browser["浏览器端 (Vercel 静态部署)"]
        Reader["精读 14 章 / H-99 练习场"]
        Studio["ProgrammingWorkbench + StudioBottomConsole"]
        Drawer["GhciWorkbench 抽屉"]
        Viz["studioEvaluator + composableTracer + EvaluationVisualizer<br/>(0ms 本地动画 & 断网兜底)"]
        Client["src/services/remoteGhciClient.ts<br/>(REST + WebSocket 会话客户端)"]
    end

    subgraph Edge["TLS 网关 (Fly Proxy / Caddy)"]
        GW["Origin 校验 · IP 限流 · WSS 终止"]
    end

    subgraph Runner["自托管 ghci-runner 服务 (Node/Go + haskell:9.10-slim)"]
        API["HTTP /v1/eval (无状态批校验)<br/>WSS /v1/sessions (交互式 REPL)"]
        Pool["预热沙盒进程池 (2-4 Idle Workers)"]
        subgraph Sandbox["单会话 OS 沙盒 (Firecracker / nsjail + cgroups v2 + seccomp)"]
            GHCi["ghci -XSafe -fpackage-trust -ignore-dot-ghci<br/>+RTS -M128m -I1 -Fd -N1 -RTS"]
        end
    end

    Studio --> Viz
    Studio --> Client
    Drawer --> Client
    Reader --> Client
    Client -->|"HTTPS / WSS (用户触发或显式开启)"| GW
    GW --> API
    API --> Pool
    Pool --> Sandbox
```

### 3.2 精确前后端 API 契约

前端通过构建期环境变量配置 `VITE_GHCI_API_BASE`（如 `https://ghci.example.com`）与 `VITE_GHCI_WS_BASE`（如 `wss://ghci.example.com`）；当环境变量未配置时，自动保持现有本地 `/api/ghci` 与纯离线行为，实现 100% 向后兼容。

#### A. 无状态 HTTP 接口（适用于 H-99 批校验、代码卡片一键试跑、断线兜底）

1. **`GET /v1/health`**
   ```json
   {
     "ok": true,
     "engine": "remote-ghci",
     "ghcVersion": "9.10.1",
     "packages": ["base", "containers", "mtl", "transformers", "text", "bytestring", "QuickCheck", "parsec", "aeson"],
     "pool": { "idle": 3, "active": 2, "maxSessions": 18 },
     "wsSupported": true
   }
   ```

2. **`POST /v1/eval`**（向后兼容现有 `POST /api/ghci/eval` 字段）
   - **请求头**：`Content-Type: application/json`, `X-Ghci-Client: haskell-learning-web`
   - **请求体**：
     ```ts
     interface RemoteEvalRequest {
       code: string;                              // <= 16 KB
       command: 'eval' | 'type' | 'kind' | 'info' | 'test-batch';
       preamble?: string[];                       // 当前文件或题目给定 definitions
       extensions?: string[];                     // 允许白名单内的安全扩展，如 ["ScopedTypeVariables", "GADTs", "LambdaCase"]
       testCases?: Array<{ expr: string }>;       // 专供 H-99 单次批跑 1~5 组示例，减少往返！
       timeoutMs?: number;                        // 上限 5000 ms
     }
     ```
   - **响应体**：
     ```ts
     interface RemoteEvalResponse {
       ok: boolean;
       stdout: string;
       stderr: string;
       inferredType?: string;
       diagnostics?: Array<{
         severity: 'error' | 'warning';
         line: number;
         column: number;
         endColumn?: number;
         message: string;
       }>;
       batchResults?: Array<{
         expr: string;
         ok: boolean;
         stdout: string;
         stderr: string;
         inferredType?: string;
       }>;
       engine: 'remote-ghci';
       ghcVersion: string;
       elapsedMs: number;
       truncated?: boolean;
       errorCode?: 'RATE_LIMITED' | 'TIMEOUT' | 'MEMORY_LIMIT' | 'SANDBOX_REJECTED' | 'POOL_BUSY';
     }
     ```
   - **关键收益**：`test-batch` 模式让 H-99 一次 HTTP 请求就能加载题目定义 + 用户解答 + 批量执行 3–5 组示例并返回结构化行列诊断（直接驱动 `HaskellEditor` 波浪线），总耗时 < 350 ms！

#### B. 有状态 WebSocket 接口（适用于 `GhciWorkbench` 抽屉与 `ProgrammingWorkbench` 底部 REPL）

- **端点**：`WSS /v1/sessions`（通过 `Origin` 白名单 + 一次性短效 Turnstile/Token 可选防刷鉴权）
- **客户端 → 服务端消息协议（JSON）**：
  ```ts
  type ClientWsMessage =
    | { type: 'session.init'; clientSessionId: string; scope: 'drawer' | 'workbench-repl'; preamble?: string }
    | { type: 'load_file'; reqId: string; filename: string; content: string }   // 写入沙盒 tmpfs `/work/<filename>` 并 `:load`
    | { type: 'exec'; reqId: string; command: 'eval' | 'type' | 'kind' | 'info' | 'browse'; code: string }
    | { type: 'interrupt'; reqId: string }                                       // 发送 SIGINT 中断死循环
    | { type: 'reset'; reqId: string }                                           // 销毁当前进程并从预热池换新
    | { type: 'ping'; ts: number };
  ```
- **服务端 → 客户端消息协议（JSON）**：
  ```ts
  type ServerWsMessage =
    | { type: 'session.ready'; sessionId: string; ghcVersion: string; ttlSec: number }
    | { type: 'stream'; reqId: string; channel: 'stdout' | 'stderr'; chunk: string }
    | {
        type: 'result';
        reqId: string;
        ok: boolean;
        stdout: string;
        stderr: string;
        inferredType?: string;
        diagnostics?: Array<{ severity: 'error' | 'warning'; line: number; column: number; message: string }>;
        elapsedMs: number;
        truncated?: boolean;
      }
    | { type: 'session.reset'; reason: 'user' | 'timeout_kill' | 'oom' | 'idle_expired'; replayedPreamble: boolean }
    | { type: 'error'; reqId?: string; code: 'RATE_LIMITED' | 'SANDBOX_REJECTED' | 'POOL_BUSY' | 'PAYLOAD_TOO_LARGE'; message: string }
    | { type: 'pong'; ts: number };
  ```

#### C. 与现有前端代码的模块化集成边界（遵循 `.agents/skills/modular-engineering/SKILL.md`）

为避免继续膨胀 `ghciEngine.ts`（5,167 行）与 `ProgrammingWorkbench.vue`（3,037 行），所有新能力必须拆入专注小模块：
- `src/services/remoteGhciClient.ts`（~180 行）：封装 `/v1/health`、`/v1/eval`、结构化 GHC 错误解析与错误码映射；
- `src/composables/useRemoteGhciSession.ts`（~220 行）：封装 WebSocket 建连、心跳、指数退避重连、断线回放 `preamble` 与本地会话切换；
- `src/services/ghciEngine.ts`：仅扩展 `GhciEngineMode` 增加 `'remote-ghci'` 并将远端调用委托给 `remoteGhciClient.ts`；
- `src/components/H99Arena.vue`：移除 `getSessionGhciHealth()` 中的硬编码 `false`，按用户显式开关接入 `/v1/eval`（`command: 'test-batch'`）；
- `src/components/studio/ProgrammingWorkbench.vue` 与 `src/components/GhciWorkbench.vue`：在现有引擎切换弹层中将「手动连接远端真实 GHCi」作为一等选项，保持首次加载零探针与离线无缝降级。

---

## 4. 安全加固矩阵（纵深防御设计）

> **核心原则**：**Safe Haskell（`-XSafe`）绝不是安全沙盒！** 它只保证语言级类型安全与模块边界，无法阻止 CPU 死循环、堆爆炸、类型检查器指数爆炸、编译指令执行外部程序（`{-# OPTIONS_GHC -pgmP ... #-}`）以及 GHCi 自身 `:!` / `:def` 元命令逃逸。生产环境**必须实施「输入语法审查 + GHC 安全配置 + OS 级内核/虚拟化沙盒 + 网关防刷」四层纵深防御**。

| 攻击面 / 风险 | 具体攻击向量示例 | 必须落地的防御措施 |
| :--- | :--- | :--- |
| **1. 远程代码执行（RCE）与 FFI 逃逸** | `System.Process.readProcess`、`unsafePerformIO`、`Foreign.C`、`TemplateHaskell`、`{-# OPTIONS_GHC -pgmP /bin/sh #-}`、`-fplugin=...` | ① **输入预检**：强制剥离或拒绝一切 `{-# OPTIONS_GHC ... #-}`、`{-# LANGUAGE TemplateHaskell / QuasiQuotes / ForeignFunctionInterface / Unsafe / Trustworthy / CPP #-}`；<br>② **GHC 启动参数**：`-XSafe -fpackage-trust -trust base -trust containers -trust mtl -trust transformers -trust text -trust bytestring -trust QuickCheck -trust aeson -ignore-dot-ghci -fno-ghci-history`；<br>③ **OS 沙盒**：只读挂载根文件系统（`/usr`, `/lib`, `/opt/ghc` 全部 `ro`），容器内删除 `sh`/`bash`/`curl`/`wget`/`gcc`/`python` 等非必需二进制，使用 `seccomp-bpf` 禁止 `execve`（启动 `ghci` 后）、`socket`、`ptrace`、`mount`。 |
| **2. GHCi 交互式元命令逃逸** | `:! cat /etc/passwd`、`:def evil \_ -> readFile ...`、`:script`、`:cd`、`:edit`、`:set -XTemplateHaskell`、`:set prompt` | **严格命令白名单（非黑名单）**：网关解析用户发往 WS 的每条指令——凡以 `:` 开头仅允许白名单内的 `:t`/`:type`、`:k`/`:kind`、`:i`/`:info`、`:browse`（限已信任模块）、`:reset`，并对参数禁绝换行与反引号；多行代码强制包裹在服务端控制的 `:{` … `:}` 中且拒绝内部出现顶格 `:` 元命令。 |
| **3. Fork Bomb / 进程耗尽** | 利用 FFI 或子进程派生耗尽宿主机 PID 表 | ① `nsjail` / cgroups v2 设置 **`pids.max = 16`**（单 `ghci` 加单线程 RTS 仅需极少线程）；<br>② 启动加 **`+RTS -N1 -RTS`** 禁用多核 OS 线程派生；<br>③ 启用独立 PID namespace（`--unshare-pid`），退出即自动清理全部子孙进程。 |
| **4. 内存炸弹与 OOM** | `length [1..10^9]`、`let f x = (x,x) in f(f(f(...)))` 类型检查指数爆炸 | ① GHC RTS 软限制 **`+RTS -M128m -K16m -I1 -Fd -RTS`**（堆 128 MB、栈 16 MB，超限抛可捕获 `HeapExhausted`）；<br>② **OS 硬限制（对抗 Linux `MADV_FREE` RSS 延迟归还陷阱）**：cgroup v2 `memory.max = 220M`、`memory.swap.max = 0`（禁用 swap 防止抖动），OOM 仅杀该单会话进程并自动换新。 |
| **5. CPU 死循环与无限流刷屏** | `let x = x in x`、`[1..]`、`cycle "a"` 瞬间灌满 stdout | ① 单次求值硬超时 **4–5 秒**（`wall-clock`）+ cgroups `cpu.max = "50000 100000"`（单会话最多占 0.5 核）；<br>② 单次输出硬上限 **64 KB**（超过即截断并触发中断）；<br>③ 超时中断策略：先发 `SIGINT` 等待 400 ms 看哨兵提示符是否恢复，否则立即 `SIGKILL` 整个 cgroup 并从预热池换新。 |
| **6. 文件系统与密钥/环境变量泄露** | `readFile "/etc/passwd"`、`getEnv "FLY_API_TOKEN"`、写满 `/tmp` 磁盘 | ① 纯表达式求值默认封装在非 IO 上下文或禁止任意 IO 动作（`:load` 仅允许写入受限 `tmpfs` `/work`，配额 `size=4m,noexec,nosuid,nodev`）；<br>② **清空子进程环境变量**：仅传递 `PATH=/opt/ghc/bin`, `HOME=/work`, `LANG=C.UTF-8`，严禁把任何宿主机 Token/密钥注入沙盒环境；<br>③ 独立 Mount namespace，仅 bind-mount GHC 运行所需的最小只读目录。 |
| **7. 网络外连与 SSRF** | 访问云厂商元数据 `169.254.169.254`、扫描内网、外连矿池/C2 | **彻底断网**：沙盒层强制 `--unshare-net`（`nsjail` 默认 `clone_newnet: true` 且不配任何虚拟网卡，仅有隔离 loopback 或完全无网），从内核层面 100% 杜绝一切出站 TCP/UDP 与 SSRF。 |
| **8. 接口滥用与并发 DoS** | 恶意脚本并发创建 1,000 个 WebSocket 会话耗尽内存 | ① 严格 `Origin` 白名单（仅 `https://haskell-learning.vercel.app` 及本地开发源）；<br>② 网关层单 IP 限流：最多 **2 个并发 WS 会话**、HTTP `/v1/eval` **20 次/分钟** 令牌桶；<br>③ 全局最大会话硬上限（按宿主机内存动态计算，超载返回 `503 POOL_BUSY` 并提示前端自动切回纯浏览器引擎）；<br>④ 高流量或遇刷时按需在 WS 建连握手前接入 Cloudflare Turnstile 隐式校验。 |

#### 关键沙盒启动模板参考（`nsjail` + GHCi 哨兵）

```bash
# 仅示意核心隔离参数，具体路径按 Dockerfile 实际安装目录调整
nsjail \
  --mode o \
  --chroot /srv/ghci-rootfs \
  --user 65534 --group 65534 \
  --disable_proc \
  --clone_newnet --clone_newpid --clone_newipc --clone_newuts --clone_newns \
  --mount none:/work:tmpfs:size=4194304,mode=0700 \
  --cwd /work \
  --clearenv --env HOME=/work --env LANG=C.UTF-8 --env PATH=/opt/ghc/bin \
  --rlimit_as 512 --rlimit_fsize 4 --rlimit_nofile 64 --rlimit_nproc 16 \
  --cgroup_mem_max 230686720 --cgroup_pids_max 16 \
  --seccomp_policy /etc/ghci-runner/ghci.kafel \
  -- /opt/ghc/bin/ghci -v0 -ignore-dot-ghci -fno-ghci-history \
     -XSafe -fpackage-trust -trust base -trust containers -trust mtl \
     -trust transformers -trust text -trust bytestring -trust QuickCheck \
     +RTS -M128m -K16m -I1 -Fd -N1 -RTS
```

进程启动后由网关立即写入高熵随机哨兵并等待首条哨兵就绪后方投入预热池：
```haskell
:set prompt "\n__GHCI_DONE_<32hex_nonce>__\n"
:set prompt-cont "__GHCI_CONT_<32hex_nonce>__"
```

---

## 5. 会话生命周期、进程池与容量成本估算

### 5.1 会话生命周期与预热池状态机

1. **预热池（Pre-Warmed Idle Pool）**：服务常驻维护 `2–4` 个已完成 `base` 与常用包环境加载、停在哨兵提示符处的空闲沙盒 `ghci` 进程；新用户建连 WS 时直接领用（耗时 **< 50 ms**），后台异步补充新进程。
2. **串行请求队列**：每个会话内部维护单通道 FIFO 队列，确保连续发送的 `exec` / `load_file` 不会交错写入 `stdin`。
3. **健康回收策略**：
   - **空闲超时（Idle TTL）**：无交互满 **8 分钟**自动销毁子进程，释放 ~120–200 MB 内存；
   - **最大会话寿命（Max Lifetime）**：最长 **45 分钟**强制轮换，防止 GHCi 长会话符号表缓慢膨胀；
   - **崩溃/超时自愈**：若遇 OOM 或 `SIGINT` 失效被 `SIGKILL`，网关推送 `session.reset` 事件，前端保留用户的编辑器文件定义与历史 `let` 声明列表，在新会话就绪后可一键自动回放 `preamble` 恢复上下文。

### 5.2 内存容量测算与镜像体量

- **镜像体积**：基于官方 `haskell:9.10-slim`（约 400–450 MB 压缩）在构建期通过 `cabal install --lib` 预装 `containers`、`mtl`、`transformers`、`text`、`bytestring`、`QuickCheck`、`parsec`、`aeson`，并清理 Haddock 文档、`.p_o`/`.p_hi` profiling 文件与 `stack`/`cabal` 缓存，最终镜像约 **450–600 MB（压缩）/ 0.9–1.2 GB（解压）**。
- **单会话内存**：空闲 `ghci` 约 **80–150 MB RSS**；加载学习包并执行后约 **150–250 MB RSS**（以均值 **170 MB** 规划，预留 250–300 MB 给 OS + 网关 + 预热缓冲）：
  - **1 GB RAM**：稳态 **3–5 并发**（偏紧，仅适合极低频测试）；
  - **2 GB RAM**：稳态 **8–12 并发**；
  - **4 GB RAM**：稳态 **18–25 并发**。

### 5.3 月度成本分层估算（2025–2026 实际价目）

> 注：前端静态站点继续托管在 Vercel（Hobby 免费额度或既有计划，$0 增量）；得益于**混合架构（方案 D）**，大量精读阅读、基础列表动画步进与离线探索完全不消耗后端算力，真实并发会话数通常仅为在线活跃用户的 5%–15%。

| 阶段 / 规模 | 预估峰值并发 GHCi 会话 | **推荐 A：Hetzner VPS（`nsjail` + Caddy）** | **推荐 B：Fly.io Machines（Firecracker）** | 备选 C：Vercel Sandbox（纯 Vercel 生态） |
| :--- | :--- | :--- | :--- | :--- |
| **起步期**（DAU ~50，学习项目/个人公开） | 1–5 并发 | **CX23（2 vCPU / 4 GB）**：**€5.49/月（~$6.5）**（余量极大，固定账单零意外） | `shared-cpu-2x` 2 GB（开启空闲自动休眠 `auto_stop`）：实际按活跃时长约 **$4–$10/月**（全月常驻 $13.39） | 按需开箱每会话约 $0.05–$0.15/hr；低频使用约 **$5–$15/月**（受 Hobby 10 并发/45m 上限约束） |
| **成长期**（DAU ~500，社区传播/课程使用） | 8–18 并发 | **CX23（4 GB）** 仍可覆盖，或升配 **CPX31（4 vCPU / 8 GB）**：**~$15–$18/月** | 2 × `shared-cpu-2x` 2 GB（弹性伸缩 + 区域就近路由）：**~$18–$28/月** | 持续活跃多会话时约 **$40–$90/月**（需升级 Pro 计划 +$20/月） |
| **较高并发**（DAU ~2,000，公开课/训练营） | 30–60 并发 | 2 × 8 GB VPS（前端负载均衡 + 粘性 WS 会话）：**~$35–$45/月** | 4–6 × `shared-cpu-2x` 2 GB 或 2 × `performance` 4 GB：**~$55–$90/月** | 成本显著高于独立沙盒节点（$150+/月） |

**性价比与运维综合建议**：
- **若追求零内核运维、开箱即用硬件 Firecracker 隔离与低谷自动休眠**：选 **Fly.io（`shared-cpu-2x` 2 GB，$4–$14/月）**；
- **若团队/个人熟悉 Linux + Caddy 且追求最高内存并发比与绝对封顶账单**：选 **Hetzner CX23（4 GB RAM，$6.5/月）+ `nsjail` + cgroups v2**。

---

## 6. 分阶段实施路线图与验收标准

### Phase 0：沙盒镜像与安全红队验证（预计 2–3 天）
- 构建独立子目录或独立仓库 `ghci-runner/`：基于 `haskell:9.10-slim` 预装 `containers`/`mtl`/`transformers`/`text`/`bytestring`/`QuickCheck`/`parsec`/`aeson` 并瘦身。
- 完成 `nsjail`（或 Fly.io 内 `bwrap` + `rlimit`）+ `seccomp` + `+RTS -M128m -K16m -N1` 启动封装与哨兵协议。
- **验收**：红队脚本覆盖 10 类攻击样本（`:! ls`、`:def`、`unsafePerformIO`、`{-# OPTIONS_GHC -pgmP #-}`、`let x = x in x`、`length [1..10^9]`、`[1..]` 无限输出、尝试读 `/etc/passwd`、尝试连 `169.254.169.254`、Fork 并发冲击），全部被安全拦截且宿主机内存/PID 无泄漏。

### Phase 1：无状态 HTTP 真 GHCi 上线 + 激活 H-99 全量真校验（预计 2–3 天）
- 部署 `/v1/health` 与 `/v1/eval`（含 `test-batch` 批量校验与结构化行列诊断）至 Fly.io 或 Hetzner，配置 HTTPS 与 `Origin` 白名单。
- 前端新增模块化 `src/services/remoteGhciClient.ts`（通过 `VITE_GHCI_API_BASE` 注入，保持首屏 0 自动探针）。
- 接入 `GhciWorkbench`、`ProgrammingWorkbench`（单次运行 + 保留现有 `EvaluationVisualizer` 混合覆盖逻辑）以及 `H99Arena`（替换硬编码 `bridgeOnline: false`，支持一键启用真 GHC 批校验）。
- **验收**：Vercel 生产环境可手动切换「云端真实 GHC 9.10」，`data`/`newtype`/Record/自定义 `class`/`instance`/`Data.Map`/`Control.Monad.State` 全部实跑通过；H-99 88 题可自动校验率从 ~25% 提升至 >85%。

### Phase 2：WebSocket 持久化 GHCi 会话池（预计 3–4 天）
- 后端上线 `WSS /v1/sessions`、2–4 进程预热池、哨兵流式输出、`SIGINT` → `SIGKILL` 中断升级与空闲 TTL 回收。
- 前端新增 `src/composables/useRemoteGhciSession.ts`，接入 `GhciWorkbench` 抽屉与 `StudioBottomConsole` 底部 REPL，实现：
  - 跨轮次持久化 `let` 绑定与 `:load` 编辑器文件；
  - 真正原生的 `:t` / `:k` / `:info` / `:browse`（含自定义 ADT 与 Typeclass）；
  - 流式输出与「停止运行」中断按钮；断线自动重连并回放 `preamble`。
- **验收**：连续执行 `let f x = x * 2` → `f 21` → `:t f` → `data Tree a = Empty | Node a (Tree a) (Tree a)` → `:k Tree` → `:info Tree` 全部真 GHC 原生响应且延迟 < 150 ms；点击中断可在 1s 内终止 `let x = x in x` 并恢复会话。

### Phase 3：可观测性、防刷加固与闭环打磨（预计 1–2 天）
- 补齐 Prometheus/结构化日志（活跃会话数、P95 求值耗时、超时/OOM/限流次数）与告警。
- 完善 `503 POOL_BUSY` / `429 RATE_LIMITED` 时的前端无感降级提示（自动切回浏览器纯引擎，绝不中断学习体验）。
- 保持本地 `npm run dev:full` 与生产 `VITE_GHCI_API_BASE` 的完全一致契约，确保离线开发与线上生产双轨长期可维护。

---

## 7. 关键参考资料

- **GHC Safe Haskell 官方手册（保证边界与非目标）**：https://downloads.haskell.org/ghc/latest/docs/users_guide/exts/safe_haskell.html
- **Haskell Playground 官方架构详解（Tom Smeding, 2024.09, `bwrap` + `systemd-run`）**：https://www.haskell.org/blog/2024/09/15/haskell-playground/ 与 https://github.com/haskell/play-haskell
- **GHC WASM 浏览器进展**：
  - `haskell-wasm/ghc-in-browser`：https://github.com/haskell-wasm/ghc-in-browser
  - Tweag GHC WASM `-fghci-browser` 技术说明：https://www.tweag.io
  - Vaibhav Sagar *GHCi in the Browser* (`container2wasm` ~220 MB)：https://vaibhavsagar.com
  - LiveCodes Haskell WASM（MicroHs ~1.9 MB vs GHC WASM ~49 MB）：https://livecodes.io/docs/languages/haskell-wasm
- **公共执行 API 状态**：
  - Judge0（GHC 版本与定价）：https://judge0.com · https://github.com/judge0/judge0
  - Wandbox API：https://wandbox.org/api/compile.json
  - Piston API（2026-02-15 公共接口白名单化说明）：https://github.com/engineer-man/piston
- **沙盒与云平台文档/定价（2025–2026）**：
  - Fly.io Machines & Auto-stop 定价：https://fly.io/docs/about/pricing/ · https://fly.io/docs/launch/autostop-autostart/
  - Hetzner Cloud VPS 定价：https://www.hetzner.com/cloud/
  - Google Cloud Run WebSockets & 计费：https://cloud.google.com/run/docs/triggering/websockets · https://cloud.google.com/run/pricing
  - Railway 容器安全与定价：https://railway.com/pricing · https://docs.railway.com
  - Vercel Functions & Vercel Sandbox：https://vercel.com/docs/functions/limitations · https://vercel.com/docs/vercel-sandbox
  - Docker Hub 官方 `haskell:9.x-slim` 镜像：https://hub.docker.com/_/haskell
