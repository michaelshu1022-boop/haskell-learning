# SITE.md — λ Haskell 交互式学习专著 (V3 Architecture Constitution)

## 1. Core Identity
- **Project Name:** λ Haskell 交互式学习专著 (Haskell Interactive Monograph V3)
- **Stitch Project ID:** `[Local Editorial Textbook V3 — Equational Pedagogy Upgrade]`
- **Mission:** Transform Miran Lipovača's 14-chapter *Learn You a Haskell for Great Good!* (《Haskell 趣学指南》), HaskellWiki's Typeclassopedia & H-99 (Ninety-Nine Haskell Problems), GHC User's Guide language extensions, and authoritative Hackage signatures into an immersive Chinese interactive textbook featuring step-by-step equational reduction, an interactive Typeclass hierarchy & Typed Holes lab, a full 88-problem H-99 practice arena, Manim mathematical films, and a live 3-tier GHCi workbench.
- **Target Audience:** Chinese-speaking developers, CS students, and functional programming learners transitioning from imperative languages (Python/JS/C++/Java) to idiomatic Haskell.
- **Voice:** Scholarly, lucid, mathematical, unhurried, deeply intuitive — explaining *why* Haskell is designed the way it is through equational reasoning rather than dry syntax bullets.

---

## 2. Visual Language
- **Primary Vibe:** Editorial Monograph (*Distill.pub* / *Butterick's Practical Typography*)
- **Secondary Vibe:** Explorable Equational Pedagogy (redex-highlighted step-by-step derivation lab, clean SVG Typeclass hierarchy graph, and focused H-99 coding arena)
- **Tertiary Vibe:** Quiet Archival Dual-Theme Reading (Warm Paper `#F6F3EC` & Deep Ink `#141518` with singular Botanical Pine/Seafoam accent `#1E5A50` / `#5CA99C`)
- **Design System Reference:** See `DESIGN.md` at project root.

---

## 3. Architecture & File Structure
- **Framework:** Vue 3 (`<script setup lang="ts">`) + Vite 6 + TypeScript + GSAP (`ScrollTrigger` via `useGsap`) + `lucide-vue-next`.
- **Root App Shell:** `src/App.vue` orchestrating 6 clean modes via the 52px editorial masthead (`AppHeader.vue`) with persistent `localStorage` state (`activeChapterId`, `completedIds`, `readerTheme`, `sidebarOpen`) and cross-mode deep-linking (`open-reduction`, `open-typeclass`, `open-h99`, `search-hackage`, `select-chapter`, `load-ghci`).
- **Navigation Strategy:**
  - Top 52px masthead (`AppHeader.vue`): Left bookmark drawer toggle + `λ` colophon; Center 6 hairline-underline mode tabs (`精读` / `归约步进` / `类型类图谱` / `H-99 练习场` / `GHCi 沙盒` / `Hackage 速查`); Right Paper/Ink reading theme toggle + discreet `GHCi` drawer button; Bottom edge 2px scroll-driven reading progress bar.
  - Left collapsible bookmark directory (`ChapterSidebar.vue`): 14 LYAH chapters grouped into 4 learning stages, subtle completion indicators, and expandable in-chapter section anchor navigation for the active chapter.
  - Global slide-over GHCi drawer (`GhciWorkbench.vue`) accessible from any code snippet, reduction step, typeclass hole, H-99 example, quiz check, or Hackage signature — and rendered inline (`embedded: true`) inside `GHCi 沙盒` mode.

```text
/home/box/haskell-learning
├── DESIGN.md                           # V3 Editorial Interactive Textbook Design System
├── SITE.md & .stitch/SITE.md           # V3 Site Constitution & Sitemap
├── index.html                          # Google Fonts + Monograph Metadata
├── public/
│   ├── favicon.svg                     # λ Monograph Vector Favicon
│   ├── animations/
│   │   ├── manifest.json               # 3 Manim mathematical motion films metadata
│   │   ├── fold_reduction.mp4          # Fold reduction & thunk evolution film
│   │   ├── functor_applicative_monad.mp4 # Functor / Applicative / Monad film
│   │   └── zipper_navigation.mp4       # Binary Tree Zipper navigation film
│   └── data/
│       ├── h99-problems.json           # All 88 official H-99 problems + canonical solutions
│       └── hackage-index.json          # Live Hackage 19,901-package + 20 core-lib API index
├── server/
│   └── ghci-proxy.mjs                  # Local sandboxed GHCi + Haskell Playground bridge (P0-hardened)
└── src/
    ├── App.vue                         # 6-mode V3 Editorial Textbook orchestrator + cross-links
    ├── styles/
    │   ├── tokens.css                  # Warm Paper & Deep Ink dual-theme CSS tokens
    │   └── global.css                  # Editorial typography, buttons, focus, scrollbars
    ├── composables/
    │   └── useGsap.ts                  # Scoped gsap.matchMedia() + ScrollTrigger lifecycle
    ├── types/
    │   └── haskell.ts                  # Strongly-typed curriculum, reduction, typeclass, H-99 & Hackage types
    ├── data/
    │   ├── chapters/                   # 14 modular LYAH-aligned chapters (ch01.ts ~ ch14.ts + index.ts)
    │   ├── chapterKnowledge.ts         # Per-chapter GHC extensions, HaskellWiki deep insights & H-99 links
    │   ├── reductionScenarios.ts       # 6 Equational Reduction & Evaluation Stepper scenarios
    │   ├── typeclassGraphData.ts       # 14 Typeclassopedia nodes, laws, instances & Typed Holes lab
    │   └── hackageSignatures.ts        # Curated GHC 9.x base/transformers signatures + algebraic laws
    ├── services/
    │   └── ghciEngine.ts               # 3-tier execution engine (Local GHCi / Playground / Offline)
    └── components/
        ├── AppHeader.vue               # 52px editorial masthead (6 modes) + 2px reading progress bar
        ├── ChapterSidebar.vue          # Collapsible 14-chapter bookmark & section anchor tree
        ├── ChapterReader.vue           # Immersive 72ch prose + 940px breakout textbook reader
        ├── ReductionStepper.vue        # Reusable Equational Reduction & Redex Highlighting Stepper
        ├── ReductionLabView.vue        # Full Equational Reduction Lab (6 scenarios) + 3 Manim films
        ├── TypeclassGraph.vue          # Interactive Typeclassopedia hierarchy graph + Typed Holes lab
        ├── H99Arena.vue                # Full 88-problem H-99 practice arena with offline graceful fallback
        ├── ManimEmbed.vue              # Inline editorial Manim cinema plate
        ├── HackageExplorer.vue         # Curated base + full Hackage JSON index explorer
        └── GhciWorkbench.vue           # Slide-over drawer & inline embedded GHCi REPL
```

---

## 4. Live Sitemap (6 Modes + 14 Chapters)
- [x] `index.html` — Monograph entry & Google Fonts (`Instrument Serif`, `Noto Serif SC`, `Plus Jakarta Sans`, `Noto Sans SC`, `JetBrains Mono`)
- [x] **Mode 1: 精读 (`reader`)** — Default immersive reading view (`ChapterReader.vue` + `ChapterSidebar.vue`) covering all 14 LYAH chapters with inline code plates, imperative contrasts, equational derivations, embedded `ReductionStepper` plates, Manim cinema plates, pitfalls, quizzes, exercises, GHC extensions, HaskellWiki deep notes, interactive lab links, and curated H-99 cards.
- [x] **Mode 2: 归约步进 (`reduction`)** — `ReductionLabView.vue` showcasing all 6 Equational Reduction scenarios (`lazy-sharing`, `fold-comparison`, `monad-desugar`, `adt-zipper`, `currying-compose`, `infinite-fibs`) plus the 3-film Manim Mathematical Cinema (`ManimEmbed`).
- [x] **Mode 3: 类型类图谱 (`typeclass`)** — `TypeclassGraph.vue` visualizing the Typeclassopedia hierarchy (`Eq` → `Ord`, `Semigroup` → `Monoid`, `Functor` → `Applicative` → `Monad`, `Alternative`, `MonadFail`, `Foldable`, `Traversable`, `Bifunctor`, `Category` → `Arrow`) with laws, instances, cross-links to Hackage & chapters, and an interactive Typed Holes (`_`) unification inspector.
- [x] **Mode 4: H-99 练习场 (`h99`)** — `H99Arena.vue` loading `/data/h99-problems.json` (88 problems across 7 categories), with filters, local progress & draft persistence, progressive hints, canonical multi-solution comparison, and optional live GHCi evaluation.
- [x] **Mode 5: GHCi 沙盒 (`sandbox`)** — Full-workspace embedded `GhciWorkbench.vue` with 3-tier execution routing, quick presets, `:t` / `:k` / `:info`, and session history.
- [x] **Mode 6: Hackage 速查 (`hackage`)** — `HackageExplorer.vue` combining curated GHC `base` signatures + algebraic laws with async on-demand loading of `/data/hackage-index.json` (19,901 Hackage packages & 19,983 core library API signatures), supporting deep-linked `initialQuery` searches from the Typeclass Graph.

---

## 5. Creative Freedom & Engineering Guidelines
- **Preserve Editorial Restraint:** Never reintroduce KPI stat cards, progress dials, or dashboard banners into the header or chapter opener.
- **Strict Motion Safety:** Respect `prefers-reduced-motion: reduce` globally and never apply `clearProps: 'transform'` to SVG `<g>` elements carrying static coordinate transforms.
- **Zero-Breakage Static Hosting:** Every interactive feature — including GHCi evaluation, H-99 problem verification, Hackage lookup, Typed Holes, and Manim playback — must gracefully handle offline/static deployment with zero console errors or 404/500 responses.
