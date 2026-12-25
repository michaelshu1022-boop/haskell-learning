---
name: modular-engineering
description: >-
  Software engineering guardrails for haskell-learning: enforces clear module
  boundaries, prevents monolithic files from growing further, requires extracting
  focused composables/engine modules/subcomponents, and preserves evaluation-to-visualization
  fidelity across desktop workflows. Use before adding features, fixing bugs, or
  refactoring any engine, service, or Vue SFC in this repository.
---

# Modular Software Engineering Skill (`haskell-learning`)

Follow these rules whenever modifying or extending `/home/box/haskell-learning`.

## 1. File-Size & Monolith Guardrails

Several legacy files in this repo already exceed 1,500–5,000 lines (`ghciEngine.ts`, `composableTracer.ts`, `EvaluationVisualizer.vue`, `ProgrammingWorkbench.vue`, `H99Arena.vue`, `ChapterReader.vue`). **Stop the bleeding immediately:**

1. **Hard Growth Freeze on Oversized Files (> 800 lines)**:
   - Never append substantial new features (> ~40–60 lines of new logic or UI) directly into an already oversized file.
   - Instead, create a focused new module (`src/engine/<topic>.ts`, `src/composables/use<Topic>.ts`, `src/utils/<topic>.ts`, or `src/components/studio/<Part>.vue`) and import it from the existing file.
   - Whenever touching a monolith, leave it **smaller or cleaner** than you found it (remove unreachable dead code and extract cohesive helpers).
2. **Target Size for New Files**:
   - Engine / pure utility modules: **100–350 lines** (single clear domain: layout desugaring, source splitting, stage builders, prose tokenization, history stack).
   - Vue composables: **80–220 lines** (explicit state + side effects, no template).
   - Vue SFCs: **150–450 lines** (presentational UI + thin orchestration; business/parsing logic lives in `.ts` modules, not inside `<script setup>`).

## 2. Module Boundaries & Separation of Concerns

| Layer | Directory | Allowed Responsibilities | Forbidden |
| --- | --- | --- | --- |
| **Pure Language / Engine** | `src/engine/`, `src/services/` | Tokenizing, layout desugaring, source splitting, evaluation, type inference, composable tracing, diagnostics | Vue reactivity (`ref`/`computed`), DOM APIs, `localStorage` |
| **Reactive Composables** | `src/composables/` | Stateful UI logic (editor history, GHCi session state, storage persistence) | Raw HTML strings, layout CSS |
| **Data & Catalogs** | `src/data/` | Static typed curricula, examples, snippets, lookup tables | Mutable Vue refs or side effects |
| **UI Components** | `src/components/` | Focused visual presentation, user input, accessibility, scoped CSS | Duplicated parsers, inline 500-line evaluators |
| **Local Proxy Server** | `server/` | Sandboxed local GHCi process management, security validation, resource limits | Unbounded process spawning or unguarded REPL overwrites |

## 3. Correctness & Engine-to-Visualizer Invariants

1. **No Fabricated Traces**:
   - Every visualization stage must be driven by **real evaluated intermediate values** from the evaluator (`outputVal` of Stage *k* feeds directly into Stage *k+1*).
   - Never match a user function by name alone (`fact`, `qsort`, etc.) to synthesize a canned animation that contradicts the actual evaluated result.
2. **Explicit Truncation**:
   - When a list exceeds the visual display budget (e.g. `> 10` items), always surface an explicit truncation indicator (`shown / total`, `+N` omitted) and ensure the final step / accumulator matches the **true evaluated result** of the full input.
3. **Isolated Execution Sessions**:
   - Background traces, type checks, and file runs must use an isolated/ephemeral environment so they never wipe a user's interactive REPL or GHCi drawer `let` bindings.
   - Zero automatic probing of `/api/ghci/health` or `localhost` on page load or navigation; local GHCi probing is strictly manual opt-in.
4. **Safe Rendering**:
   - Never introduce unsanitized `v-html`. Keep prose rendering AST-tokenized and escape all syntax-highlighted tokens and attributes.

## 4. Verification Checklist Before Committing

1. Run `npm run typecheck` (`vue-tsc --noEmit`) — must exit `0`.
2. Run `npm run build` (`vite build`) — must exit `0`.
3. Run automated engine/GHCi/visualizer tests covering:
   - Persistent `let` bindings, `:t` on local functions, multiline layout, clear error reporting, unary minus precedence;
   - Single-function and stacked multi-function (`f . g . h`, `f $ g $ h x`, `f (g (h x))`) trace-vs-eval parity and explicit truncation.
4. Verify desktop viewports (`1440×900` and `1280×800`) — 0 console/page/HTTP errors, 0 horizontal overflow, single-line toolbars.
