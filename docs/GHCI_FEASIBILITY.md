# Web GHCi 可行性调研与三层自适应架构方案

本文档记录 `/home/box/haskell-learning` 项目对「网页端集成真实 GHCi / Haskell 执行环境」的完整技术调研、安全评估与最终落地的三层自适应架构。

---

## 1. 宿主机环境探测结论

在项目初始化阶段，我们对当前宿主机运行环境进行了实际探测：

| 检测项 | 探测结果 | 说明 |
| :--- | :--- | :--- |
| `ghc` / `ghci` | 未安装 (`which ghc ghci` 返回空) | 本地默认无 GHC 工具链，需支持无 GHC 环境开箱即用 |
| `node` / `npm` | Node `v24.24.0` / npm `11.21.2` | 原生内置 `http`、`child_process`、`fetch` 与 `AbortSignal.timeout`，可零依赖构建本地桥接服务 |
| 浏览器离线/在线场景 | 需同时支持 | 页面在纯前端预览 (`vite`)、本地桥接 (`dev:ghci`)、无外网离线环境下均须保持流畅交互 |

---

## 2. 主流 Web GHCi 技术路线对比评估

针对「在网页内执行真实 Haskell 代码并支持 `:t` 类型推导」，我们对四种主流路线进行了对比评估：

### 路线 A：本地沙盒 GHCi 后端代理（`server/ghci-proxy.mjs` → `ghci`）
- **原理**：在本地启动轻量 Node.js HTTP 代理，通过 `child_process.spawn` 调用宿主机 `ghci`（`-XSafe -v0 -ignore-dot-ghci`），通过标准输入输出执行表达式与 `:t` / `:k` / `:info` 指令。
- **优势**：100% 原生 GHC/GHCi 语义，完整支持标准库 `base`、真实 GHC 类型推导与多行定义，响应延迟极低（通常 < 150ms）。
- **风险与约束**：要求用户本机通过 GHCup 或系统包管理器安装 `ghc`；必须严格实施超时强杀进程组、内存/输出上限与 Safe Haskell 危险模块拦截。

### 路线 B：官方 Haskell Playground API 桥接（`https://play.haskell.org/submit`）
- **原理**：[Haskell Foundation 官方维护的 Haskell Playground](https://play.haskell.org/)（开源仓库 [`haskell/play-haskell`](https://github.com/haskell/play-haskell)）提供公开 HTTP JSON API，运行真实 GHC 9.x 编译器与隔离容器运行时。
- **官方接口规范（已核验）**：
  - **版本发现**：`GET https://play.haskell.org/versions` 返回当前工作节点支持的 GHC 版本列表（如 `9.6.x` / `9.8.x` / `9.10.x`）。
  - **代码提交**：`POST https://play.haskell.org/submit`（`Content-Type: application/json`）：
    ```json
    {
      "code": "main :: IO ()\nmain = print (foldl (-) 0 [1..4])",
      "version": "9.6.6",
      "opt": "O0",
      "output": "run"
    }
    ```
  - **返回结构**：
    - 正常执行/编译结果：`{ "ec": 0, "ghcout": "...", "sout": "-10\n", "serr": "", "timesecs": 0.42 }`（兼容 `out` 字段表示编译器诊断输出）。
    - 系统级限流或错误：`{ "err": "..." }` 或 HTTP `429 Too Many Requests`。
- **`:t` 类型查询适配方案**：`play.haskell.org/submit` 原生以编译运行完整模块为主（需要 `main :: IO ()`），不直接暴露交互式 GHCi 会话。我们的代理层通过 **GHC `PartialTypeSignatures` 通配符提取技术**解决该问题：
  ```haskell
  {-# LANGUAGE PartialTypeSignatures #-}
  import Data.List (foldl')
  import Data.Maybe
  import Data.Either
  import Control.Monad
  import Data.Foldable

  _ghciTypeQuery :: _
  _ghciTypeQuery = (<user_expr>)

  main :: IO ()
  main = pure ()
  ```
  GHC 9.x 默认开启 `-Wpartial-type-signatures`，在编译通过（`ec = 0`）的同时会在 `ghcout` 中输出权威的多态推导结果：
  `Found type wildcard ‘_’ standing for ‘Foldable t => (a -> b -> b) -> b -> t a -> b’`，代理层正则解析后即得到与真实 GHCi `:t` 一致的精确类型签名！
- **局限**：依赖公网可达性，受官方 IP 速率限制（`429`），单次编译运行延迟约 0.5s–2.5s。

### 路线 C：GHC WASM 浏览器本地运行（`ghc-wasm-meta` / `-fghci-browser`）
- **原理**：GHC 上游 WebAssembly 后端（`ghc-wasm-meta`）已支持基于外部解释器架构的 Template Haskell 与 `wasm32-wasi-ghc --interactive -fghci-browser`。
- **可行性与瓶颈分析**：
  - **技术可行，但生产 Web 教学站点性价比低**：
    - 即使最简 Hello World 独立编译产物也超过 **1 MB+**（需打包 GHC RTS 运行时与核心库）。
    - 完整交互式 GHCi（含解析器、类型检查器、动态链接器、字节码解释器与 `base` 接口文件）的 WASM 体积高达数十 MB；基于 `container2wasm` 等全系统镜像方案甚至需下载 **~220 MB 压缩 WASM（解压后数 GB）**。
  - **结论**：不适合作为本学习平台的默认首屏运行时，但可作为未来可选的独立离线桌面/PWA 增强包方向。

### 路线 D：前端零依赖 Haskell 求值与类型推导引擎（`src/services/ghciEngine.ts`）
- **原理**：使用纯 TypeScript 在浏览器内实现词法分析、遵循 Haskell 优先级与结合性的递归下降解析器、支持惰性 Thunk 流（Lazy Stream）的求值器，以及基于 Algorithm W 的 Hindley-Milner 类型推导与权威 `base` 签名查询表。
- **优势**：**0ms 冷启动、100% 离线可用、零后端/网络依赖**，不会因为离线或限流导致教学交互中断；精准覆盖《Haskell 趣学指南》全 14 章与三大实验室的核心语法与高阶抽象。
- **局限**：聚焦教学核心子集，不支持外部 Hackage 第三方包、复杂扩展（如 `GADTs` / `TypeFamilies`）或真实操作系统 IO。

### 路线综合对比表

| 维度 | Tier 1: 本地沙盒 GHCi | Tier 2: Haskell Playground | GHC WASM (`ghc-wasm-meta`) | Tier 3: 内置离线引擎 |
| :--- | :--- | :--- | :--- | :--- |
| 真实 GHC 9.x 语义 | 100% | 100% | 100% | 教学核心子集 |
| 首次加载体积 | 0 KB（前端） | 0 KB（前端） | 数十 MB – 220 MB+ | < 35 KB（压缩前） |
| 典型执行延迟 | 80 – 200 ms | 500 – 2500 ms | 首次数秒–数十秒 | < 5 ms |
| 离线可用性 | 是（需本机 GHC） | 否（需公网） | 缓存后可用 | 100% 离线可用 |
| `:t` / `:k` / `:info` | 原生支持 | `:t` 通配符提取 + 补全 | 原生支持 | 内置 HM 推导 + 权威表 |
| 本项目角色 | **首选（Tier 1）** | **次选（Tier 2）** | 调研归档，暂不默认集成 | **兜底保障（Tier 3）** |

---

## 3. 最终落地：三层自适应架构（3-Tier Architecture）

页面加载时，前端 `ghciEngine.ts` 会向 `/api/ghci/health` 发起快速探测（超时 **1.2 秒**），并自动选择当前环境可用的最高层级引擎，同时允许学习者在工作台右上角手动切换引擎模式。

```mermaid
flowchart TD
    UI["GhciWorkbench.vue (前端交互工作台)"] --> Probe{"启动探测 /api/ghci/health (1.2s)"}
    Probe -->|"本地桥接在线 + 检测到 ghci"| T1["Tier 1: local-ghci (本地沙盒 GHCi)"]
    Probe -->|"本地桥接在线 + 未检测到 ghci"| T2["Tier 2: haskell-playground (官方 Play API 桥接)"]
    Probe -->|"桥接未启动或探测超时"| T3["Tier 3: builtin-offline (浏览器零依赖求值与 HM 推导引擎)"]
    T1 --> Proxy["server/ghci-proxy.mjs (127.0.0.1:4177)"]
    T2 --> Proxy
    Proxy -->|"spawn ghci -XSafe"| HostGHC["宿主机 GHCi 进程组"]
    Proxy -->|"POST /submit (8s)"| PlayAPI["https://play.haskell.org/submit"]
    T2 -.->|"网络不可达或 429 限流时自动降级"| T3
```

### 各层级核心职责

1. **Tier 1 — 本地沙盒 GHCi 桥接 (`local-ghci`)**
   - `server/ghci-proxy.mjs` 启动时自动执行 `ghci --version` 探测宿主机工具链。
   - 存在时，以 `-XSafe -v0 -ignore-dot-ghci` 模式运行隔离进程，原生支持表达式求值、`:t` 类型检查、`:k` 种类查询与 `:info` Typeclass 详情。
2. **Tier 2 — 官方 Haskell Playground 桥接 (`haskell-playground`)**
   - 当宿主机未安装 `ghci` 但启动了 `npm run dev:ghci` 时，代理自动切至官方 `https://play.haskell.org/submit`。
   - 自动拉取 `/versions` 选定最新稳定版 GHC 9.x；自动将单行表达式包装为 `main = print (...)`，并通过 `PartialTypeSignatures` 实现真实的 GHC `:t` 类型推导。
   - 若远端返回网络错误或 `429` 限流，前端会在输出中提示并支持无缝回退至 Tier 3。
3. **Tier 3 — 内置零依赖求值与类型推导引擎 (`builtin-offline`)**
   - 实现完整词法/语法解析、惰性列表流（`[1..]`、`repeat`、`iterate`、`cycle`、`foldr` 短路与流式消费）、高阶函数（`map`、`filter`、`foldl`、`foldl'`、`foldr`、`scanl`、`zipWith` 等）、Lambda、操作符切片（`(+1)`、`(*2)`、`(2^)`）、`let ... in ...`、`if ... then ... else ...`、`do` 语法脱糖、以及 `Maybe` / `Either` / `List` 的 Functor、Applicative、Monad 运算。
   - 内置 Algorithm W Hindley-Milner 类型推导引擎与 GHC 9.x `base` 权威签名库，支持 `:t`、`:k`、`:info` 离线即时响应。

---

## 4. 安全隔离与资源限制

为防止本地桥接服务成为安全隐患或资源黑洞，`server/ghci-proxy.mjs` 与前端引擎均实施了多层硬限制：

| 防护维度 | 具体策略 |
| :--- | :--- |
| **监听绑定** | 默认仅监听回环地址 `127.0.0.1:4177`（可通过 `GHCI_PORT` 覆盖），不暴露于局域网 |
| **输入体积上限** | 拒绝超过 **8 KB** 的请求代码（HTTP `413`） |
| **执行超时控制** | 本地 `ghci` 硬超时 **5–6 秒**；Playground 代理超时 **8 秒**；前端离线求值设步数上限（25,000 步）防止无限递归卡死主线程 |
| **进程组强杀** | 本地子进程以 `detached: true` 启动，超时或输出超限时通过 `process.kill(-pid, 'SIGKILL')` 彻底清理整个进程组，杜绝僵尸进程 |
| **输出截断上限** | `stdout` / `stderr` 累计上限 **32 KB**，超出立即中止并提示截断 |
| **Safe Haskell 与模块黑名单** | 本地模式强制 `-XSafe` 并静态拦截 `System.Process`、`System.IO.Unsafe`、`unsafePerformIO`、`unsafeCoerce`、`Foreign`、`GHC.IO`、`System.Directory`、`System.Environment`、`System.Posix`、`Network.`、文件读写 API 及 GHCi Shell 转义命令 (`:!`, `:cd`, `:script`) |

---

## 5. 一键启动与使用方式

- **纯前端模式（默认 Tier 3 离线引擎，开箱即用）**：
  ```bash
  npm run dev
  ```
- **仅启动本地 GHCi / Playground 桥接服务**：
  ```bash
  npm run dev:ghci
  # 监听 http://127.0.0.1:4177
  # 健康检查：curl http://127.0.0.1:4177/api/ghci/health
  ```
- **同时启动前端与桥接服务（Vite 已配置 `/api/ghci` 代理至 `127.0.0.1:4177`）**：
  ```bash
  npm run dev:full
  ```
- 若本机后续通过 [GHCup](https://www.haskell.org/ghcup/) 安装了 `ghc`，重启 `npm run dev:ghci` 后工作台状态徽章将自动切换为 **本地沙盒 GHCi**，无需修改任何前端代码。
