请使用 **Swarm 模式**（并行拆分子代理）对当前项目 `/home/box/haskell-learning` 进行一次严格、客观、全面的独立代码与内容审查。

### 审查范围（建议按 5 个子代理并行审查）
1. **Haskell 语义与 Hackage 准确性审查**
   - 核查 `src/data/chapters.ts` 与 `src/data/hackageSignatures.ts` 中的类型签名、Typeclass 层次（如 `Functor => Applicative => Monad`、`Foldable` 下的 `foldl`/`foldr`/`foldl'`）、Monad/Functor/Applicative 定律及示例代码是否真实可编译、是否与 GHC 9.x / Hackage 官方文档一致，排查概念误差或过时写法。
2. **交互实验室算法与状态机审查**
   - 审查 `src/engine/foldSimulator.ts`、`monadSimulator.ts`、`microSimulators.ts` 及其 Vue 组件（`FoldLab.vue`、`MonadLab.vue`、`MicroLabs.vue`）：
     - `foldl` / `foldl'` / `foldr` 的求值顺序、Thunk 空间演化、惰性无限列表短路是否与真实 Haskell 语义一致；
     - Maybe/List/Either/Writer/State 与 `do` 脱糖、Monad 定律验证、Zipper 焦点/Breadcrumbs 是否存在边界 bug 或伪交互。
3. **网页 GHCi 集成与安全审查**
   - 审查 `server/ghci-proxy.mjs`、`src/services/ghciEngine.ts`、`src/components/GhciWorkbench.vue`、`scripts/dev-full.mjs`：
     - 重点复现并定位 Playground 模式下多态函数 `:t` 查询（例如 `:t foldr`）触发 `Ambiguous type variable` 报错的原因，并给出具体修复方案；
     - 审查本地 `ghci` 与 Playground 代理的超时控制、输入过滤、安全限制、错误处理与前端模式降级提示。
4. **Manim Community 动画与媒体集成审查**
   - 审查 `manim_scenes/*.py`、`public/animations/manifest.json`、3 个 `.mp4` 文件及 `AnimationShowcase.vue`：确认脚本质量、视频可播放性、概念表达准确性，排查路径、音量/字幕/遮挡或加载问题。
5. **前端工程、GSAP 动效与浏览器实测审查**
   - 审查 `useGsap.ts`（`ScrollTrigger` 卸载清理、重复注册、`prefers-reduced-motion`）、Stitch 视觉规范一致性、打包体积警告；
   - 启动本地预览实际打开页面，检查浏览器控制台错误、运行时警告、核心交互可用性与移动端适配。

### 约束与输出要求
- **本次只做审查与定位，不要直接修改业务代码**（除非审查本身需要临时运行只读测试）；**禁止** `git push` 或线上部署。
- 请将完整审查报告写入 `/home/box/haskell-learning/docs/AUDIT_REPORT.md`，按 **P0（严重阻断/错误） / P1（明显缺陷/体验问题） / P2（优化建议）** 分级列出每项问题的文件路径、复现步骤、根因分析与具体修复建议。
- 完成后在对话中输出简明中文审查摘要。
