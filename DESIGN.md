# Design System: λ Haskell 交互式学习专著 (V3 Editorial Interactive Textbook)

## 1. Visual Theme & Atmosphere
An **Immersive Editorial Interactive Textbook & Explorable Mathematical Lab** inspired by *Distill.pub*, Well-Typed's `visualize-cbn` equational reduction pedagogy, *Butterick's Practical Typography*, and finely typeset academic monographs.

- **Density:** *Gallery-Airy Editorial* (3.5 / 10) — Generous reading margins, unhurried vertical rhythm, zero administrative clutter or KPI boxes.
- **Variance:** *Offset Asymmetric* (7 / 10) — Scholarly left-anchored asymmetric chapter openers, `72ch` prose column paired with `940px` breakout plates for Equational Reduction steppers, code comparisons, and Manim cinema plates.
- **Motion:** *Restrained Tactile Choreography* (5 / 10) — Calm GSAP ScrollTrigger reading reveals, whisper-thin 2px scroll-linked chapter progress rule, crisp redex transitions inside the Equational Reduction Stepper, and complete `prefers-reduced-motion` fidelity.
- **Dual Reading Mood:** Seamlessly toggle between **Warm Paper (`paper`)** — archival cotton stock with charcoal ink for daytime deep study — and **Deep Ink (`ink`)** — low-glare obsidian manuscript paper with soft ivory ink for night reading.

---

## 2. Color Palette & Roles

### Theme A: Warm Paper (`:root` / `data-reader-theme="paper"`)
- **Warm Archival Paper** (`#F6F3EC`) — Primary reading canvas background; zero harsh white glare.
- **Cotton Folio Surface** (`#FCFBF8`) — Subtle elevated plate fill for breakout apparatus frames, quizzes, and side drawers.
- **Pressed Linen** (`#EDE8DD`) — Soft tonal band for hover states, active bookmark tint, and secondary chips.
- **Charcoal Manuscript Ink** (`#1A1B1E`) — Primary serif headings and body copy (never pure `#000000`).
- **Graphite Secondary Ink** (`#4E535E`) — Lead paragraphs, epigraph sources, and supporting annotations.
- **Muted Slate Ink** (`#767B86`) — Line indices, reading duration metadata, and subtle hairline labels.
- **Whisper Hairline** (`rgba(26, 27, 30, 0.10)`) — 1px typographic rules separating sections, tables, and plates.
- **Structural Rule** (`rgba(26, 27, 30, 0.22)`) — Active borders, focus outlines, and interactive control edges.
- **Botanical Pine** (`#1E5A50`) — **Singular Primary Accent** (saturation < 55%) for active mode underline, primary "在 GHCi 运行" buttons, chapter progress line, and interactive links.
- **Botanical Pine Deep** (`#15433B`) — Primary accent hover/pressed depth.
- **Pine Tint** (`rgba(30, 90, 80, 0.09)`) — Subtle highlight wash for active chapters and selected choices.
- **Obsidian Code Well** (`#181B20`) — Dedicated dark code and GHCi terminal surface with **Mist Code Ink** (`#E8ECF2`).

### Theme B: Deep Ink (`[data-reader-theme="ink"]`)
- **Deep Obsidian Ink** (`#141518`) — Primary nocturnal reading canvas (never pure `#000000`).
- **Charcoal Folio** (`#1C1E23`) — Elevated plate surface for apparatuses, derivations, and modals.
- **Slate Linen** (`#24272E`) — Soft tonal tint for interactive rows and secondary pills.
- **Warm Ivory Ink** (`#ECEAE4`) — Primary display titles and reading prose.
- **Silvered Ash Ink** (`#A9AEB8`) — Secondary commentary, leads, and captions.
- **Muted Pewter** (`#7C828E`) — Footnotes, timestamps, and hairline labels.
- **Nocturne Hairline** (`rgba(236, 234, 228, 0.11)`) — 1px structural dividers.
- **Botanical Seafoam** (`#5CA99C`) — **Singular Primary Accent** calibrated for dark contrast (AA/AAA legible), paired with **Seafoam Deep** (`#74BFB2`) on hover and **Seafoam Tint** (`rgba(92, 169, 156, 0.14)`).
- **Abyss Code Well** (`#0F1115`) — Recessed terminal and code plate surface.

### Semantic Pedagogical Accents (Used Strictly for Teaching Signals)
- **Terracotta Pitfall** (`#A85328` paper / `#DF8A5D` ink) — Left rule for "易错点 / 直觉陷阱" callouts and warning states.
- **Crimson Fault** (`#A63434` paper / `#E27C7C` ink) — Wrong quiz answers and GHCi error output.
- **Sage Verified** (`#266A4A` paper / `#65B98E` ink) — Correct quiz feedback, completed chapter dot, and verified type checks.

---

## 3. Typography Rules
- **Display & Chapter Titles:** `'Instrument Serif', 'Noto Serif SC', serif` — Tight tracking (`-0.025em`), controlled editorial scale (`clamp(2.1rem, 4.2vw, 3.25rem)`), hierarchy established through weight, italic contrast, and negative space rather than oversized banners.
- **Body Prose:** `'Plus Jakarta Sans', 'Noto Sans SC', system-ui, sans-serif` — Relaxed scholarly leading (`1.85`), comfortable reading measure capped at `72ch` (`--measure: 72ch`), `1.03rem` (`16.5px`) base body size with generous paragraph rhythm (`1.15rem` between paragraphs).
- **Code, Types & Tabular Numerals:** `'JetBrains Mono', ui-monospace, monospace` — Used for all Haskell expressions, Hackage type signatures, equational derivation steps, chapter indices (`01`–`14`), and GHCi REPL sessions (`font-variant-numeric: tabular-nums`).
- **Banned Fonts:** `Inter`, `Roboto`, generic system serifs (`Times New Roman`, `Georgia`, `Garamond`, `Palatino`).

---

## 4. Component Stylings
- **Editorial Masthead (`AppHeader`):** Whisper-quiet `52px` sticky chrome with hairline bottom rule and translucent backdrop (`backdrop-filter: blur(10px)`). Left: minimalist bookmark sidebar toggle + `λ` colophon wordmark. Center: 6 clean hairline-underline mode tabs (`精读` / `归约步进` / `类型类图谱` / `H-99 练习场` / `GHCi 沙盒` / `Hackage 速查`). Right: Paper/Ink toggle + discreet `GHCi` drawer toggle. Bottom edge: ultra-thin `2px` scroll-driven chapter reading progress bar in the primary accent. Zero KPI pills or stat badges.
- **Bookmark Directory (`ChapterSidebar`):** Minimal collapsible left folio (`276px` desktop, overlay drawer on mobile) organizing all 14 LYAH chapters across 4 stages, with tiny `6px` completion dots and expandable in-chapter section anchor links for the active chapter.
- **Chapter Opener (Asymmetric Scholarly Header):** Left-aligned editorial header with monospace part numeral + original English LYAH title, serif Chinese display title, optional italicized epigraph with thin left rule, understated metadata line (stage, difficulty, reading minutes), and a quiet expandable learning-goals strip. Zero centered marketing hero or bouncing scroll cues.
- **Breakout Plates (`--breakout: 940px`):** Inline Equational Reduction steppers (`ReductionStepper`), Manim motion cinema plates (`ManimEmbed`), and Imperative-vs-Haskell 2-column contrast plates expand smoothly beyond the `72ch` prose column while staying centered in the reading canvas.
- **V3 Knowledge Enrichment Appendices:** Every chapter concludes with GHC User's Guide extension cards (`GHC 常用扩展速览`), HaskellWiki deep notes (`常见误区与性能陷阱`), interactive cross-links into Reduction scenarios & Typeclass Graph nodes, and curated H-99 problem cards (`本章相关 H-99 练习`).
- **Buttons:** Tactile flat construction with `1px` downward press (`translateY(1px)` on `:active`), zero outer neon glows. Solid accent fill reserved for primary actions (`在 GHCi 运行`); hairline outline or subtle ghost buttons for secondary actions (`:t 类型检查`, `复制`, `展开提示`). Minimum `44px` tap target on mobile.
- **Pitfall Callouts:** Flat archival note anchored by a `3px` Terracotta left border (`border-left: 3px solid var(--semantic-warn)`), optional side-by-side wrong vs. right code contrast.
- **Interactive Quizzes & Exercises:** Bordered folio blocks with hairline dividers, instant inline right/wrong feedback, progressive hint disclosure, and one-click verification inside GHCi.

---

## 5. Layout Principles
- **Reading-First Single Spine:** The main viewport defaults immediately to **精读 (Chapter Reader)** so learners begin reading and experimenting without navigating through marketing decks or dashboard tiles.
- **Dual Measure Rhythm:**
  - Prose spine: `max-width: min(72ch, 100%)` centered within the reading pane.
  - Breakout plates: `max-width: min(940px, 100%)` for code comparisons, Equational Reduction steppers, and Manim 16:9 cinema frames.
- **CSS Grid over Flexbox Hacks:** All 2-column code comparisons, chapter footers, and Hackage rows use clean CSS Grid with automatic single-column collapse below `768px`.
- **Full-Viewport Safety:** Full-height workspaces (GHCi Sandbox, mobile drawers) use `100dvh` rather than `100vh`.
- **Zero Horizontal Overflow:** Code blocks scroll internally (`overflow-x: auto`); page root enforces `overflow-x: clip`.

---

## 6. Motion & Interaction
- **GSAP + Vue Lifecycle (`useGsap`):** Every animation registers inside `gsap.matchMedia()` scoped to its component root and calls `revert()` cleanly on unmount.
- **ScrollTrigger Discipline:**
  - Subtle `y: 14 -> 0`, `opacity: 0 -> 1` section entrance reveals (`power3.out`, `0.55s`) disabled automatically under `prefers-reduced-motion: reduce`.
  - **Mandatory SVG Invariant:** NEVER call `clearProps: 'transform'` on any SVG `<g>` element carrying a static `transform` attribute. Animate only HTML containers or inner wrapper nodes without static SVG transforms.
  - **Layout Synchronization:** Trigger `ScrollTrigger.refresh()` after chapter switches, mode switches, sidebar open/close transitions, and `ResizeObserver` height changes.
- **Hardware-Accelerated Properties Only:** Transitions and GSAP tweens animate exclusively `transform` and `opacity`.

---

## 7. Anti-Patterns (Strictly Banned)
- **NO Admin-Dashboard Aesthetics:** Zero KPI counter cards, zero metric tiles, zero progress ring widgets in the top bar, zero "SYSTEM // 2025" labels.
- **NO AI Neon / Purple-Blue Gradients:** Strictly forbidden across buttons, borders, shadows, and illustrations.
- **NO Generic 3-Column Equal Card Grids:** Use sequential editorial plates, 2-column contrasts, or asymmetric layouts.
- **NO Emojis in UI Chrome:** Use crisp `lucide-vue-next` line icons (`1.5px–1.75px` stroke) and mathematical glyphs (`λ`, `::`, `>>=`, `→`).
- **NO Pure Black (`#000000`)** and **NO `Inter` Font**.
- **NO Centered Marketing Heroes** and **NO Filler Scroll Prompts** ("Scroll to explore", bouncing chevrons).
- **NO Fabricated Metrics or Slop Copy** ("Elevate", "Seamless", "Unleash", "Next-Gen").
