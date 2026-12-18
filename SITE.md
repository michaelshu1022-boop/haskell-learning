# SITE.md — λ Haskell 交互式学习专著 (V2 Architecture Constitution)

## 1. Core Identity
- **Project Name:** λ Haskell 交互式学习专著 (Haskell Interactive Monograph V2)
- **Stitch Project ID:** `[Local Editorial Textbook V2 — Stitch-Aligned Spec]`
- **Mission:** Transform Miran Lipovača's 14-chapter *Learn You a Haskell for Great Good!* (《Haskell 趣学指南》) and authoritative GHC 9.x Hackage signatures into an immersive, editorial-grade Chinese interactive textbook where narrative prose, equational derivations, isometric mechanical apparatuses, Manim films, and a live 3-tier GHCi workbench live seamlessly inside a single reading flow.
- **Target Audience:** Chinese-speaking developers, CS students, and functional programming learners transitioning from imperative languages (Python/JS/C++/Java) to idiomatic Haskell.
- **Voice:** Scholarly, lucid, tactile, unhurried, deeply intuitive — explaining *why* Haskell is designed the way it is rather than listing dry syntax bullets.

---

## 2. Visual Language
- **Primary Vibe:** Editorial Monograph (Distill.pub / Bartosz Ciechanowski / Butterick's Practical Typography)
- **Secondary Vibe:** Tactile Isometric Mechanics (Anatomy interactive apparatuses embedded cleanly as textbook plates)
- **Tertiary Vibe:** Quiet Archival Dual-Theme Reading (Warm Paper `#F6F3EC` & Deep Ink `#141518` with singular Botanical Pine/Seafoam accent `#1E5A50` / `#5CA99C`)
- **Design System Reference:** See `DESIGN.md` at project root.

---

## 3. Architecture & File Structure
- **Framework:** Vue 3 (`<script setup lang="ts">`) + Vite 6 + TypeScript + GSAP (`ScrollTrigger` via `useGsap`) + `lucide-vue-next`.
- **Root App Shell:** `src/App.vue` orchestrating 4 clean modes via the 52px editorial masthead (`AppHeader.vue`) with persistent `localStorage` state (`activeChapterId`, `completedIds`, `readerTheme`, `sidebarOpen`).
- **Navigation Strategy:**
  - Top 52px masthead (`AppHeader.vue`): Left bookmark drawer toggle + `λ` colophon; Center 4 hairline-underline mode tabs (`精读` / `机械装置` / `GHCi 沙盒` / `Hackage 速查`); Right Paper/Ink reading theme toggle + discreet `GHCi` drawer button; Bottom edge 2px scroll-driven reading progress bar.
  - Left collapsible bookmark directory (`ChapterSidebar.vue`): 14 LYAH chapters grouped into 4 learning stages, subtle completion indicators, and expandable in-chapter section anchor navigation for the active chapter.
  - Global slide-over GHCi drawer (`GhciWorkbench.vue`) accessible from any code snippet, quiz check, apparatus button, or Hackage signature — and rendered inline (`embedded: true`) inside `GHCi 沙盒` mode.

```text
/home/box/haskell-learning
├── DESIGN.md                           # V2 Editorial Interactive Textbook Design System
├── SITE.md & .stitch/SITE.md           # V2 Site Constitution & Sitemap
├── index.html                          # Google Fonts + Monograph Metadata
├── public/
│   ├── animations/
│   │   ├── manifest.json               # 3 Manim mathematical motion films metadata
│   │   ├── fold_reduction.mp4          # Fold reduction & thunk evolution film
│   │   ├── functor_applicative_monad.mp4 # Functor / Applicative / Monad film
│   │   └── zipper_navigation.mp4       # Binary Tree Zipper navigation film
│   └── data/
│       └── hackage-index.json          # Live Hackage 19,901-package + 20 core-lib API index
├── server/
│   └── ghci-proxy.mjs                  # Local sandboxed GHCi + Haskell Playground bridge (P0-hardened)
└── src/
    ├── App.vue                         # 4-mode Editorial Textbook orchestrator
    ├── styles/
    │   ├── tokens.css                  # Warm Paper & Deep Ink dual-theme CSS tokens
    │   └── global.css                  # Editorial typography, buttons, focus, scrollbars
    ├── composables/
    │   └── useGsap.ts                  # Scoped gsap.matchMedia() + ScrollTrigger lifecycle
    ├── types/
    │   └── haskell.ts                  # Strongly-typed curriculum, apparatus, & Hackage contracts
    ├── data/
    │   ├── chapters/                   # 14 modular LYAH-aligned chapters (ch01.ts ~ ch14.ts + index.ts)
    │   └── hackageSignatures.ts        # Curated GHC 9.x base/transformers signatures + algebraic laws
    ├── services/
    │   └── ghciEngine.ts               # 3-tier execution engine (Local GHCi / Playground / Offline)
    └── components/
        ├── AppHeader.vue               # 52px editorial masthead + 2px reading progress bar
        ├── ChapterSidebar.vue          # Collapsible 14-chapter bookmark & section anchor tree
        ├── ChapterReader.vue           # Immersive 72ch prose + 940px breakout textbook reader
        ├── ManimEmbed.vue              # Inline editorial Manim cinema plate
        ├── ApparatusGallery.vue        # 4 Anatomy apparatuses + 3 Manim films gallery
        ├── HackageExplorer.vue         # Curated base + full Hackage JSON index explorer
        ├── GhciWorkbench.vue           # Slide-over drawer & inline embedded GHCi REPL
        └── anatomy/
            ├── LazyThunkAnatomy.vue    # Isometric Lazy Evaluation & Thunk conveyor apparatus
            ├── FoldMachineAnatomy.vue  # Isometric foldl / foldl' / foldr reduction press
            ├── MonadPipeAnatomy.vue    # Isometric Functor / Applicative / Monad context line
            └── ZipperCraneAnatomy.vue  # Isometric Binary Tree Zipper crane & breadcrumbs hopper
```

---

## 4. Live Sitemap (4 Modes + 14 Chapters)
- [x] `index.html` — Monograph entry & Google Fonts (`Instrument Serif`, `Noto Serif SC`, `Plus Jakarta Sans`, `Noto Sans SC`, `JetBrains Mono`)
- [x] **Mode 1: 精读 (`reader`)** — Default immersive reading view (`ChapterReader.vue` + `ChapterSidebar.vue`) covering all 14 LYAH chapters with inline code plates, imperative contrasts, equational derivations, embedded Anatomy apparatuses, Manim cinema plates, pitfalls, quizzes, and exercises:
  - [x] Stage 1 · 纯函数思维启蒙: Ch 01 简介, Ch 02 从零开始, Ch 03 Types & Typeclasses
  - [x] Stage 2 · 函数构造与抽象: Ch 04 函数的语法, Ch 05 递归, Ch 06 高阶函数, Ch 07 模块
  - [x] Stage 3 · 代数类型与纯 IO: Ch 08 自定义类型与 Typeclass, Ch 09 输入与输出, Ch 10 函数式解题实战
  - [x] Stage 4 · 范畴抽象与不可变结构: Ch 11 Functor / Applicative / Monoid, Ch 12 初识 Monad, Ch 13 更多 Monad, Ch 14 Zippers 数据结构
- [x] **Mode 2: 机械装置 (`apparatus`)** — `ApparatusGallery.vue` showcasing all 4 isometric Anatomy apparatuses (`LazyThunkAnatomy`, `FoldMachineAnatomy`, `MonadPipeAnatomy`, `ZipperCraneAnatomy`) and the 3-film Manim Mathematical Cinema (`ManimEmbed`).
- [x] **Mode 3: GHCi 沙盒 (`sandbox`)** — Full-workspace embedded `GhciWorkbench.vue` with 3-tier execution routing, quick presets, `:t` / `:k` / `:info`, and session history.
- [x] **Mode 4: Hackage 速查 (`hackage`)** — `HackageExplorer.vue` combining curated GHC `base` signatures + algebraic laws with async on-demand loading of `/data/hackage-index.json` (19,901 Hackage packages & 19,983 core library API signatures).

---

## 5. The Roadmap (Backlog)
- **High Priority:**
  - [x] Replace V1 dashboard shell with 52px editorial masthead & Paper/Ink dual reading themes.
  - [x] Build continuous `72ch`/`940px` ChapterReader supporting derivations, imperative contrasts, inline Anatomy apparatuses, Manim cinema embeds, pitfalls, quizzes, and exercises.
  - [x] Integrate 14 modular LYAH-aligned chapters (`src/data/chapters/*`) and 4 isometric Anatomy machines (`src/components/anatomy/*`).
  - [x] Support embedded full-workspace GHCi mode alongside the slide-over drawer.
- **Medium Priority:**
  - [x] Load and search full `/data/hackage-index.json` (core signatures + top packages) with instant 60-item pagination and silent fallback to curated `base` signatures.
  - [x] Wire GSAP `useGsap` scroll reveals and `ScrollTrigger.refresh()` across chapter switches, mode switches, sidebar toggles, and dynamic height changes.
- **Low Priority:**
  - [ ] Keyboard shortcuts (`[` / `]` for prev/next chapter, `/` to focus Hackage search) and print-friendly monograph stylesheet.

---

## 6. Creative Freedom Guidelines
- **Preserve Editorial Restraint:** Never reintroduce KPI stat cards, progress dials, or dashboard banners into the header or chapter opener.
- **Strict Motion Safety:** Respect `prefers-reduced-motion: reduce` globally and never apply `clearProps: 'transform'` to SVG `<g>` elements carrying static coordinate transforms.
- **Zero-Breakage Static Hosting:** Every interactive feature — including GHCi evaluation, Hackage lookup, and Manim playback — must gracefully handle offline/static deployment without uncaught console errors.
