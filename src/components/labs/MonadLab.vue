<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { gsap } from 'gsap';
import {
  Play,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  Terminal,
  Layers,
  GitBranch,
  Scale,
  Compass,
  Code,
  ArrowRight,
  Undo2,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Check,
  X,
  FileText,
  Database,
  Box,
} from 'lucide-vue-next';

import {
  FUNCTOR_CONTEXTS,
  FUNCTOR_FUNCTIONS,
  APPLICATIVE_PRESETS,
  MONAD_PRESETS,
  TIGHTROPE_PRESETS,
  LAW_FUNCTION_META,
  simulateFunctor,
  simulateApplicative,
  simulateMonadPipeline,
  simulateTightrope,
  simulateKnightQuest,
  simulateEitherValidation,
  simulateWriterGcd,
  simulateStateStack,
  verifyMonadLaw,
  posKey,
  formatPos,
  fmtIntArg,
  type PipelineMode,
  type FunctorContextId,
  type FunctorFnId,
  type ApplicativePresetId,
  type MonadPresetId,
  type TightropeAction,
  type KnightPos,
  type StackOp,
  type MonadLawId,
  type LawMonadType,
} from '../../engine/monadSimulator';

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const labRoot = ref<HTMLElement | null>(null);
const poleGroupRef = ref<SVGGElement | null>(null);
const pierreGroupRef = ref<SVGGElement | null>(null);
const pipelineSvgRef = ref<SVGSVGElement | null>(null);
const lawBoardRef = ref<HTMLElement | null>(null);

let mm: gsap.MatchMedia | null = null;
let reduceMotion = false;
let pipelineTl: gsap.core.Timeline | null = null;
let lawTl: gsap.core.Timeline | null = null;

onMounted(() => {
  if (!labRoot.value) return;
  mm = gsap.matchMedia();
  mm.add(
    {
      reduced: '(prefers-reduced-motion: reduce)',
      normal: '(prefers-reduced-motion: no-preference)',
    },
    (context) => {
      reduceMotion = Boolean(context.conditions?.reduced);
    },
    labRoot.value,
  );
});

onUnmounted(() => {
  pipelineTl?.kill();
  lawTl?.kill();
  mm?.revert();
});

// ============================================================================
// Top-level Sub-tabs
// ============================================================================
type MainTab = 'pipeline' | 'theater' | 'laws';
const activeTab = ref<MainTab>('pipeline');

// ============================================================================
// TAB 1: Pipeline Comparison (fmap <$> vs <*> vs >>=)
// ============================================================================
const pipelineMode = ref<PipelineMode>('functor');
const functorCtxId = ref<FunctorContextId>('just5');
const functorFnId = ref<FunctorFnId>('add3');
const applicativePresetId = ref<ApplicativePresetId>('list_cartesian');
const monadPresetId = ref<MonadPresetId>('list_branch');

const activeStageIndex = ref<number>(3);
const isPlayingPipeline = ref<boolean>(false);

const pipelineSim = computed(() => {
  if (pipelineMode.value === 'functor') {
    return simulateFunctor(functorCtxId.value, functorFnId.value);
  }
  if (pipelineMode.value === 'applicative') {
    return simulateApplicative(applicativePresetId.value);
  }
  return simulateMonadPipeline(monadPresetId.value);
});

const currentStage = computed(
  () => pipelineSim.value.stages[activeStageIndex.value] ?? pipelineSim.value.stages[0],
);

const animatePipelineStage = () => {
  if (!pipelineSvgRef.value || reduceMotion) return;
  const activeNodes = pipelineSvgRef.value.querySelectorAll('.pipe-stage-active');
  if (activeNodes.length > 0) {
    gsap.fromTo(
      activeNodes,
      { scale: 0.94, transformOrigin: '50% 50%' },
      { scale: 1, duration: 0.36, ease: 'back.out(1.7)', overwrite: 'auto' },
    );
  }
  const pulseDot = pipelineSvgRef.value.querySelector('.pipe-flow-pulse');
  if (pulseDot) {
    const targetX = [110, 290, 480, 670][activeStageIndex.value] ?? 110;
    gsap.to(pulseDot, {
      attr: { cx: targetX },
      duration: 0.42,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  }
};

const playPipelineSequence = () => {
  pipelineTl?.kill();
  if (reduceMotion) {
    activeStageIndex.value = 3;
    return;
  }
  isPlayingPipeline.value = true;
  activeStageIndex.value = 0;

  pipelineTl = gsap.timeline({
    onComplete: () => {
      isPlayingPipeline.value = false;
    },
  });

  [0, 1, 2, 3].forEach((idx) => {
    pipelineTl!.call(
      () => {
        activeStageIndex.value = idx;
      },
      [],
      idx * 0.85,
    );
  });
};

const stepPipeline = (delta: number) => {
  pipelineTl?.kill();
  isPlayingPipeline.value = false;
  const next = activeStageIndex.value + delta;
  if (next >= 0 && next <= 3) {
    activeStageIndex.value = next;
  }
};

const resetPipeline = () => {
  pipelineTl?.kill();
  isPlayingPipeline.value = false;
  activeStageIndex.value = 0;
};

watch([pipelineMode, functorCtxId, functorFnId, applicativePresetId, monadPresetId], () => {
  pipelineTl?.kill();
  isPlayingPipeline.value = false;
  activeStageIndex.value = 3;
  nextTick(animatePipelineStage);
});

watch(activeStageIndex, () => {
  nextTick(animatePipelineStage);
});

// ============================================================================
// TAB 2: Classic Monad Playgrounds + Bidirectional do <-> >>= Desugaring
// ============================================================================
type TheaterScenario = 'tightrope' | 'knight' | 'trio';
const activeScenario = ref<TheaterScenario>('tightrope');

// Shared bidirectional desugaring hover/click highlight id
const hoveredDesugarId = ref<string | null>(null);
const lockedDesugarId = ref<string | null>(null);

const activeDesugarId = computed(() => hoveredDesugarId.value ?? lockedDesugarId.value);

const toggleLockDesugar = (id: string) => {
  lockedDesugarId.value = lockedDesugarId.value === id ? null : id;
};

watch(activeScenario, () => {
  hoveredDesugarId.value = null;
  lockedDesugarId.value = null;
});

// ---------- Scenario A: Pierre's Tightrope ----------
const tightropeActions = ref<TightropeAction[]>([
  { type: 'landLeft', birds: 1 },
  { type: 'landRight', birds: 2 },
  { type: 'landLeft', birds: 2 },
]);

const tightropeTrace = computed(() => simulateTightrope(tightropeActions.value));

const addTightropeAction = (action: TightropeAction) => {
  if (tightropeActions.value.length >= 8) return;
  tightropeActions.value = [...tightropeActions.value, action];
};

const undoTightrope = () => {
  if (tightropeActions.value.length === 0) return;
  tightropeActions.value = tightropeActions.value.slice(0, -1);
};

const resetTightrope = () => {
  tightropeActions.value = [];
  lockedDesugarId.value = null;
};

const applyTightropePreset = (actions: TightropeAction[]) => {
  tightropeActions.value = actions.map((a) => ({ ...a }));
  lockedDesugarId.value = null;
};

const animateTightrope = () => {
  if (!poleGroupRef.value || !pierreGroupRef.value) return;
  const { finalTiltDeg, fell } = tightropeTrace.value;
  const dur = reduceMotion ? 0 : 0.55;

  gsap.to(poleGroupRef.value, {
    rotation: finalTiltDeg,
    svgOrigin: '240 124',
    duration: dur,
    ease: fell ? 'power2.in' : 'elastic.out(1, 0.55)',
    overwrite: 'auto',
  });

  gsap.to(pierreGroupRef.value, {
    y: fell ? 66 : 0,
    rotation: fell ? (finalTiltDeg >= 0 ? 32 : -32) : finalTiltDeg * 0.28,
    svgOrigin: '240 150',
    duration: dur,
    ease: fell ? 'bounce.out' : 'power2.out',
    overwrite: 'auto',
  });
};

watch(
  [tightropeTrace, activeTab, activeScenario],
  () => {
    if (activeTab.value === 'theater' && activeScenario.value === 'tightrope') {
      nextTick(animateTightrope);
    }
  },
  { immediate: true },
);

const activeTightropePair = computed(() => {
  const id = activeDesugarId.value;
  if (!id) return null;
  return tightropeTrace.value.desugarPairs.find((p) => p.stepId === id) ?? null;
});

// ---------- Scenario B: Knight's Quest (List Monad) ----------
const knightStart = ref<KnightPos>({ col: 6, row: 2 });
const knightTarget = ref<KnightPos>({ col: 6, row: 1 });
const knightStep = ref<number>(3);
const knightClickMode = ref<'start' | 'target'>('target');
const selectedKnightPathIdx = ref<number>(0);

const knightSim = computed(() => simulateKnightQuest(knightStart.value, knightTarget.value));

const visibleKnightReach = computed(() => {
  const set = new Set<string>();
  const list = knightSim.value.stepSets[knightStep.value] ?? [];
  for (const p of list) set.add(posKey(p));
  return set;
});

const activeKnightPath = computed(() => {
  const paths = knightSim.value.winningPaths;
  if (paths.length === 0) return null;
  return paths[selectedKnightPathIdx.value] ?? paths[0];
});

const handleBoardClick = (col: number, row: number) => {
  if (knightClickMode.value === 'start') {
    knightStart.value = { col, row };
  } else {
    knightTarget.value = { col, row };
  }
  selectedKnightPathIdx.value = 0;
};

const setKnightPreset = (start: KnightPos, target: KnightPos) => {
  knightStart.value = { ...start };
  knightTarget.value = { ...target };
  knightStep.value = 3;
  selectedKnightPathIdx.value = 0;
};

// Board SVG coordinate helpers (col 1..8 left-to-right, row 8..1 top-to-bottom)
const cellSize = 44;
const boardPad = 26;
const cellX = (col: number) => boardPad + (col - 1) * cellSize;
const cellY = (row: number) => boardPad + (8 - row) * cellSize;
const cellCenterX = (col: number) => cellX(col) + cellSize / 2;
const cellCenterY = (row: number) => cellY(row) + cellSize / 2;

const activeKnightPair = computed(() => {
  const id = activeDesugarId.value;
  if (!id) return null;
  return knightSim.value.desugarPairs.find((p) => p.stepId === id) ?? null;
});

// ---------- Scenario C: Either / Writer / State ----------
type TrioSubMode = 'either' | 'writer' | 'state';
const trioMode = ref<TrioSubMode>('either');

watch(trioMode, () => {
  hoveredDesugarId.value = null;
  lockedDesugarId.value = null;
});

// C1: Either
const eitherName = ref('haskell');
const eitherAge = ref(28);
const eitherEmail = ref('lambda@haskell.org');

const eitherTrace = computed(() =>
  simulateEitherValidation({
    name: eitherName.value,
    age: eitherAge.value,
    email: eitherEmail.value,
  }),
);

const applyEitherPreset = (name: string, age: number, email: string) => {
  eitherName.value = name;
  eitherAge.value = age;
  eitherEmail.value = email;
};

// C2: Writer
const writerA = ref(8);
const writerB = ref(3);
const writerTrace = computed(() => simulateWriterGcd(writerA.value, writerB.value));

const setWriterPreset = (a: number, b: number) => {
  writerA.value = a;
  writerB.value = b;
};

// C3: State Stack
const initialStack = [5, 8, 2];
const stackOps = ref<StackOp[]>([
  { type: 'push', value: 3 },
  { type: 'pop' },
  { type: 'pop' },
]);
const showManualPlumbing = ref(true);

const stateTrace = computed(() => simulateStateStack(initialStack, stackOps.value));

const addStackOp = (op: StackOp) => {
  if (stackOps.value.length >= 7) return;
  stackOps.value = [...stackOps.value, op];
};

const undoStackOp = () => {
  if (stackOps.value.length === 0) return;
  stackOps.value = stackOps.value.slice(0, -1);
};

const resetStackOps = () => {
  stackOps.value = [];
};

const activeTrioDesugarPairs = computed(() => {
  if (trioMode.value === 'either') return eitherTrace.value.desugarPairs;
  if (trioMode.value === 'writer') return writerTrace.value.desugarPairs;
  return stateTrace.value.desugarPairs;
});

const activeTrioPair = computed(() => {
  const id = activeDesugarId.value;
  if (!id) return null;
  return activeTrioDesugarPairs.value.find((p) => p.stepId === id) ?? null;
});

const activeTrioGhci = computed(() => {
  if (trioMode.value === 'either') {
    return { code: eitherTrace.value.ghciCode, label: 'Either String 校验管道' };
  }
  if (trioMode.value === 'writer') {
    return { code: writerTrace.value.ghciCode, label: `Writer GCD (${writerA.value}, ${writerB.value})` };
  }
  return { code: stateTrace.value.ghciCode, label: 'State Stack 栈操作' };
});

// ============================================================================
// TAB 3: Monad Laws Interactive Verifier
// ============================================================================
const lawId = ref<MonadLawId>('left-identity');
const lawMonad = ref<LawMonadType>('Maybe');
const lawX = ref<number>(4);
const lawMVariant = ref<'normal' | 'empty'>('normal');
const lawFVariant = ref<'f1' | 'f2'>('f1');
const lawGVariant = ref<'g1' | 'g2'>('g1');
const lawBrokenMode = ref<boolean>(false);

const lawEvalExpanded = ref<boolean>(true);
const lawRevealStep = ref<number>(99);

const lawResult = computed(() =>
  verifyMonadLaw({
    lawId: lawId.value,
    monad: lawMonad.value,
    xValue: lawX.value,
    mVariant: lawMVariant.value,
    fVariant: lawFVariant.value,
    gVariant: lawGVariant.value,
    brokenMode: lawBrokenMode.value,
  }),
);

const runLawAnimation = () => {
  lawTl?.kill();
  lawEvalExpanded.value = true;
  const maxSteps = Math.max(lawResult.value.lhsSteps.length, lawResult.value.rhsSteps.length);

  if (reduceMotion) {
    lawRevealStep.value = maxSteps + 1;
    return;
  }

  lawRevealStep.value = 0;
  lawTl = gsap.timeline();

  for (let i = 1; i <= maxSteps + 1; i++) {
    lawTl.call(
      () => {
        lawRevealStep.value = i;
        nextTick(() => {
          if (!lawBoardRef.value) return;
          const newlyShown = lawBoardRef.value.querySelectorAll(`[data-law-step="${i - 1}"]`);
          if (newlyShown.length > 0) {
            gsap.fromTo(
              newlyShown,
              { autoAlpha: 0, y: 10 },
              { autoAlpha: 1, y: 0, duration: 0.32, ease: 'power2.out', overwrite: 'auto' },
            );
          }
          if (i === maxSteps + 1) {
            const verdict = lawBoardRef.value.querySelector('.law-verdict-banner');
            if (verdict) {
              gsap.fromTo(
                verdict,
                { scale: 0.97, autoAlpha: 0.4 },
                { scale: 1, autoAlpha: 1, duration: 0.36, ease: 'back.out(1.6)', overwrite: 'auto' },
              );
            }
          }
        });
      },
      [],
      (i - 1) * 0.48,
    );
  }
};

watch([lawId, lawMonad, lawX, lawMVariant, lawFVariant, lawGVariant, lawBrokenMode], () => {
  lawTl?.kill();
  lawRevealStep.value = 99;
});

const lawCurrentFnMeta = computed(() => LAW_FUNCTION_META[lawMonad.value]);

const sendToGhci = (code: string, label?: string) => {
  emit('load-ghci', code, label);
};
</script>

<template>
  <div ref="labRoot" class="monad-lab">
    <!-- Top Bar: Sub-Lab Navigation -->
    <header class="ml-header">
      <div class="ml-header-copy">
        <span class="ml-kicker">FUNCTOR · APPLICATIVE · MONAD LABORATORY</span>
        <h3 class="ml-title">上下文计算管道、经典剧场与三定律验证</h3>
      </div>

      <nav class="ml-tabs" role="tablist" aria-label="Monad 实验室子模块">
        <button
          type="button"
          role="tab"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'pipeline' }"
          :aria-selected="activeTab === 'pipeline'"
          @click="activeTab = 'pipeline'"
        >
          <Layers :size="15" />
          <span>管道对比 (&lt;$&gt; · &lt;*&gt; · &gt;&gt;=)</span>
        </button>
        <button
          type="button"
          role="tab"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'theater' }"
          :aria-selected="activeTab === 'theater'"
          @click="activeTab = 'theater'"
        >
          <Compass :size="15" />
          <span>经典剧场与 do 双向脱糖</span>
        </button>
        <button
          type="button"
          role="tab"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'laws' }"
          :aria-selected="activeTab === 'laws'"
          @click="activeTab = 'laws'"
        >
          <Scale :size="15" />
          <span>Monad 三定律验证器</span>
        </button>
      </nav>
    </header>

    <!-- ================================================================== -->
    <!-- TAB 1: PIPELINE COMPARISON                                         -->
    <!-- ================================================================== -->
    <section v-if="activeTab === 'pipeline'" class="ml-panel" aria-label="Functor Applicative Monad 管道对比">
      <!-- Mode selector + controls -->
      <div class="pipe-toolbar">
        <div class="segmented-group" role="group" aria-label="选择抽象层级">
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': pipelineMode === 'functor' }"
            @click="pipelineMode = 'functor'"
          >
            <span class="mono-op">&lt;$&gt;</span>
            <span>Functor</span>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': pipelineMode === 'applicative' }"
            @click="pipelineMode = 'applicative'"
          >
            <span class="mono-op">&lt;*&gt;</span>
            <span>Applicative</span>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': pipelineMode === 'monad' }"
            @click="pipelineMode = 'monad'"
          >
            <span class="mono-op">&gt;&gt;=</span>
            <span>Monad</span>
          </button>
        </div>

        <div class="pipe-actions">
          <button type="button" class="btn-ghost" :disabled="activeStageIndex <= 0" @click="stepPipeline(-1)">
            <ChevronLeft :size="15" />
            <span>上一步</span>
          </button>
          <button type="button" class="btn-primary" @click="playPipelineSequence">
            <Play :size="14" />
            <span>{{ isPlayingPipeline ? '演示中...' : '全流程播放' }}</span>
          </button>
          <button type="button" class="btn-ghost" :disabled="activeStageIndex >= 3" @click="stepPipeline(1)">
            <span>下一步</span>
            <ChevronRight :size="15" />
          </button>
          <button type="button" class="btn-icon" title="回到第 1 步" @click="resetPipeline">
            <RotateCcw :size="14" />
          </button>
        </div>
      </div>

      <!-- Context & Function Pickers -->
      <div class="pipe-controls">
        <template v-if="pipelineMode === 'functor'">
          <div class="control-row">
            <span class="control-label">上下文盒子 f a</span>
            <div class="chip-group">
              <button
                v-for="ctx in FUNCTOR_CONTEXTS"
                :key="ctx.id"
                type="button"
                class="chip-btn mono"
                :class="{ 'is-active': functorCtxId === ctx.id }"
                @click="functorCtxId = ctx.id"
              >
                {{ ctx.label }}
              </button>
            </div>
          </div>
          <div class="control-row">
            <span class="control-label">纯函数 (a → b)</span>
            <div class="chip-group">
              <button
                v-for="fn in FUNCTOR_FUNCTIONS"
                :key="fn.id"
                type="button"
                class="chip-btn mono"
                :class="{ 'is-active': functorFnId === fn.id }"
                @click="functorFnId = fn.id"
              >
                {{ fn.label }} :: {{ fn.signature }}
              </button>
            </div>
          </div>
        </template>

        <template v-else-if="pipelineMode === 'applicative'">
          <div class="control-row">
            <span class="control-label">选择 Applicative 组合案例</span>
            <div class="chip-group">
              <button
                v-for="preset in APPLICATIVE_PRESETS"
                :key="preset.id"
                type="button"
                class="chip-btn mono"
                :class="{ 'is-active': applicativePresetId === preset.id }"
                @click="applicativePresetId = preset.id"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="control-row">
            <span class="control-label">选择 Monad 绑定案例</span>
            <div class="chip-group">
              <button
                v-for="preset in MONAD_PRESETS"
                :key="preset.id"
                type="button"
                class="chip-btn mono"
                :class="{ 'is-active': monadPresetId === preset.id }"
                @click="monadPresetId = preset.id"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>
        </template>
      </div>

      <!-- Authoritative Hackage Signature + Live Variable Substitution -->
      <div class="sig-banner">
        <div class="sig-left">
          <div class="sig-meta">
            <span class="sig-badge">{{ pipelineSim.className }}</span>
            <span class="sig-module mono">{{ pipelineSim.moduleName }}</span>
          </div>
          <code class="sig-code">{{ pipelineSim.hackageSignature }}</code>
          <div class="sig-instantiated">
            <span class="sig-arrow">实例化类型</span>
            <code class="mono">{{ pipelineSim.instantiatedSignature }}</code>
          </div>
        </div>

        <div class="sig-bindings">
          <div v-for="b in pipelineSim.bindings" :key="b.varName" class="binding-pill">
            <span class="binding-var mono">{{ b.varName }}</span>
            <span class="binding-tilde">~</span>
            <span class="binding-concrete mono">{{ b.concrete }}</span>
            <span class="binding-role">{{ b.role }}</span>
          </div>
        </div>
      </div>

      <!-- Interactive SVG Pipeline Canvas -->
      <div class="pipe-stage-wrap">
        <svg
          ref="pipelineSvgRef"
          class="pipe-svg"
          viewBox="0 0 780 232"
          role="img"
          :aria-label="`${pipelineSim.className} 管道演化图：${pipelineSim.expression}`"
        >
          <defs>
            <marker
              id="ml-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#7C8290" />
            </marker>
            <marker
              id="ml-arrow-accent"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1E5A50" />
            </marker>
          </defs>

          <!-- Baseline connecting track -->
          <line x1="110" y1="30" x2="670" y2="30" stroke="rgba(24,26,31,0.12)" stroke-width="2" />
          <circle class="pipe-flow-pulse" cx="670" cy="30" r="6" fill="#1E5A50" />

          <!-- Arrows between stage cards -->
          <line
            x1="196"
            y1="132"
            x2="216"
            y2="132"
            :stroke="activeStageIndex >= 1 ? '#1E5A50' : '#7C8290'"
            stroke-width="2"
            :marker-end="activeStageIndex >= 1 ? 'url(#ml-arrow-accent)' : 'url(#ml-arrow)'"
          />
          <line
            x1="382"
            y1="132"
            x2="402"
            y2="132"
            :stroke="activeStageIndex >= 2 ? '#1E5A50' : '#7C8290'"
            stroke-width="2"
            :marker-end="activeStageIndex >= 2 ? 'url(#ml-arrow-accent)' : 'url(#ml-arrow)'"
          />
          <line
            x1="572"
            y1="132"
            x2="592"
            y2="132"
            :stroke="activeStageIndex >= 3 ? '#1E5A50' : '#7C8290'"
            stroke-width="2"
            :marker-end="activeStageIndex >= 3 ? 'url(#ml-arrow-accent)' : 'url(#ml-arrow)'"
          />

          <!-- Stage 0: Input -->
          <g
            class="pipe-node"
            :class="{ 'pipe-stage-active': activeStageIndex === 0 }"
            style="cursor: pointer"
            @click="activeStageIndex = 0"
          >
            <text x="108" y="18" text-anchor="middle" class="svg-step-num">STEP 1 · INPUT</text>
            <rect
              x="22"
              y="54"
              width="172"
              height="156"
              rx="10"
              :fill="activeStageIndex === 0 ? '#FFFFFF' : '#F7F5F0'"
              :stroke="activeStageIndex === 0 ? '#1E5A50' : 'rgba(24,26,31,0.16)'"
              :stroke-width="activeStageIndex === 0 ? 2 : 1.2"
            />
            <text x="108" y="78" text-anchor="middle" class="svg-caption">
              {{ pipelineSim.stages[0].contextShell }} 上下文
            </text>
            <!-- Outer context box -->
            <rect
              x="38"
              y="90"
              width="140"
              height="52"
              rx="8"
              fill="rgba(30,90,80,0.08)"
              stroke="#1E5A50"
              stroke-dasharray="4 3"
            />
            <text x="108" y="121" text-anchor="middle" class="svg-mono-val">
              {{ pipelineSim.stages[0].outputDisplay.length > 18 ? pipelineSim.stages[0].innerValues[0] : pipelineSim.stages[0].outputDisplay }}
            </text>
            <!-- Function capsule -->
            <rect x="44" y="156" width="128" height="36" rx="6" fill="#1B1E24" />
            <text x="108" y="179" text-anchor="middle" class="svg-mono-dark">
              {{ pipelineSim.stages[0].fnLabel }}
            </text>
          </g>

          <!-- Stage 1: Unbox / Inspect -->
          <g
            class="pipe-node"
            :class="{ 'pipe-stage-active': activeStageIndex === 1 }"
            style="cursor: pointer"
            @click="activeStageIndex = 1"
          >
            <text x="300" y="18" text-anchor="middle" class="svg-step-num">STEP 2 · UNBOX</text>
            <rect
              x="218"
              y="54"
              width="164"
              height="156"
              rx="10"
              :fill="activeStageIndex === 1 ? '#FFFFFF' : '#F7F5F0'"
              :stroke="
                activeStageIndex === 1
                  ? pipelineSim.stages[1].shortCircuited
                    ? '#A63434'
                    : '#1E5A50'
                  : 'rgba(24,26,31,0.16)'
              "
              :stroke-width="activeStageIndex === 1 ? 2 : 1.2"
            />
            <text x="300" y="78" text-anchor="middle" class="svg-caption">
              {{ pipelineSim.stages[1].shortCircuited ? '上下文短路' : '解包取出内部值' }}
            </text>
            <rect
              x="236"
              y="96"
              width="128"
              height="74"
              rx="8"
              :fill="pipelineSim.stages[1].shortCircuited ? 'rgba(166,52,52,0.08)' : 'rgba(45,90,136,0.08)'"
              :stroke="pipelineSim.stages[1].shortCircuited ? '#A63434' : '#2D5A88'"
              stroke-dasharray="5 3"
            />
            <text x="300" y="128" text-anchor="middle" class="svg-mono-val">
              {{ pipelineSim.stages[1].outputDisplay.slice(0, 16) }}
            </text>
            <text x="300" y="152" text-anchor="middle" class="svg-sub-hint">
              {{ pipelineSim.stages[1].shortCircuited ? '跳过函数调用' : '外壳暂时挂起' }}
            </text>
            <text x="300" y="194" text-anchor="middle" class="svg-op-tag">
              算子 {{ pipelineSim.operator }}
            </text>
          </g>

          <!-- Stage 2: Apply / Nested Warning for Monad -->
          <g
            class="pipe-node"
            :class="{ 'pipe-stage-active': activeStageIndex === 2 }"
            style="cursor: pointer"
            @click="activeStageIndex = 2"
          >
            <text x="488" y="18" text-anchor="middle" class="svg-step-num">
              {{ pipelineMode === 'monad' ? 'STEP 3 · FMAP 嵌套!' : 'STEP 3 · APPLY' }}
            </text>
            <rect
              x="404"
              y="54"
              width="168"
              height="156"
              rx="10"
              :fill="activeStageIndex === 2 ? '#FFFFFF' : '#F7F5F0'"
              :stroke="
                pipelineSim.stages[2].highlightNestedWarning
                  ? '#A85722'
                  : activeStageIndex === 2
                    ? '#1E5A50'
                    : 'rgba(24,26,31,0.16)'
              "
              :stroke-width="activeStageIndex === 2 || pipelineSim.stages[2].highlightNestedWarning ? 2 : 1.2"
            />
            <text
              x="488"
              y="78"
              text-anchor="middle"
              class="svg-caption"
              :fill="pipelineSim.stages[2].highlightNestedWarning ? '#A85722' : '#525866'"
            >
              {{
                pipelineSim.stages[2].highlightNestedWarning
                  ? '双层外壳 m (m b)!'
                  : pipelineSim.stages[2].shortCircuited
                    ? '保持短路状态'
                    : '内部映射计算'
              }}
            </text>
            <!-- Double box for Monad nested m (m b) -->
            <rect
              v-if="pipelineSim.stages[2].highlightNestedWarning"
              x="418"
              y="90"
              width="140"
              height="86"
              rx="8"
              fill="rgba(168,87,34,0.08)"
              stroke="#A85722"
              stroke-width="1.5"
              stroke-dasharray="4 3"
            />
            <rect
              x="428"
              y="102"
              width="120"
              height="62"
              rx="6"
              :fill="
                pipelineSim.stages[2].highlightNestedWarning
                  ? '#FFFFFF'
                  : pipelineSim.stages[2].shortCircuited
                    ? 'rgba(166,52,52,0.08)'
                    : 'rgba(30,90,80,0.08)'
              "
              :stroke="
                pipelineSim.stages[2].highlightNestedWarning
                  ? '#A85722'
                  : pipelineSim.stages[2].shortCircuited
                    ? '#A63434'
                    : '#1E5A50'
              "
            />
            <text x="488" y="138" text-anchor="middle" class="svg-mono-sm">
              {{
                pipelineSim.stages[2].outputDisplay.length > 20
                  ? pipelineSim.stages[2].outputDisplay.slice(0, 19) + '…'
                  : pipelineSim.stages[2].outputDisplay
              }}
            </text>
            <text x="488" y="196" text-anchor="middle" class="svg-sub-hint">
              {{ pipelineSim.stages[2].highlightNestedWarning ? '需 join 消除外层' : pipelineSim.stages[2].fnLabel }}
            </text>
          </g>

          <!-- Stage 3: Rebox / Join Flatten -->
          <g
            class="pipe-node"
            :class="{ 'pipe-stage-active': activeStageIndex === 3 }"
            style="cursor: pointer"
            @click="activeStageIndex = 3"
          >
            <text x="676" y="18" text-anchor="middle" class="svg-step-num">
              {{ pipelineMode === 'monad' ? 'STEP 4 · JOIN 拍平' : 'STEP 4 · REBOX' }}
            </text>
            <rect
              x="594"
              y="54"
              width="164"
              height="156"
              rx="10"
              :fill="activeStageIndex === 3 ? '#FFFFFF' : '#F7F5F0'"
              :stroke="
                activeStageIndex === 3
                  ? pipelineSim.isShortCircuit
                    ? '#A63434'
                    : '#266A4A'
                  : 'rgba(24,26,31,0.16)'
              "
              :stroke-width="activeStageIndex === 3 ? 2.2 : 1.2"
            />
            <text x="676" y="78" text-anchor="middle" class="svg-caption">
              {{ pipelineMode === 'monad' ? '单层输出 m b' : '封装输出 f b' }}
            </text>
            <rect
              x="610"
              y="98"
              width="132"
              height="68"
              rx="8"
              :fill="pipelineSim.isShortCircuit ? 'rgba(166,52,52,0.10)' : 'rgba(38,106,74,0.10)'"
              :stroke="pipelineSim.isShortCircuit ? '#A63434' : '#266A4A'"
              stroke-width="1.8"
            />
            <text x="676" y="137" text-anchor="middle" class="svg-mono-val">
              {{
                pipelineSim.finalResult.length > 17
                  ? pipelineSim.finalResult.slice(0, 16) + '…'
                  : pipelineSim.finalResult
              }}
            </text>
            <text x="676" y="194" text-anchor="middle" class="svg-op-tag">
              {{ pipelineMode === 'monad' ? 'join 扁平化完成' : '最终结果' }}
            </text>
          </g>
        </svg>

        <!-- Active Stage Narrative Box -->
        <div
          class="stage-readout"
          :class="{
            'is-warn': currentStage.highlightNestedWarning,
            'is-error': currentStage.shortCircuited,
          }"
        >
          <div class="stage-readout-head">
            <strong>{{ currentStage.label }}</strong>
            <span class="mono stage-readout-val">{{ currentStage.outputDisplay }}</span>
          </div>
          <p class="stage-readout-text">{{ currentStage.caption }}</p>
        </div>
      </div>

      <!-- Bottom takeaway + GHCi trigger -->
      <div class="lab-footer-bar">
        <p class="footer-note">
          <Box :size="15" />
          <span>{{ pipelineSim.summaryNote }}</span>
        </p>
        <button
          type="button"
          class="btn-ghci"
          @click="sendToGhci(pipelineSim.ghciCode, pipelineSim.ghciLabel)"
        >
          <Terminal :size="14" />
          <span>载入 GHCi 验证</span>
        </button>
      </div>
    </section>

    <!-- ================================================================== -->
    <!-- TAB 2: CLASSIC MONAD THEATER + BIDIRECTIONAL do <-> >>= HIGHLIGHT  -->
    <!-- ================================================================== -->
    <section v-else-if="activeTab === 'theater'" class="ml-panel" aria-label="经典 Monad 实战剧场">
      <div class="theater-switcher" role="tablist" aria-label="选择经典剧场">
        <button
          type="button"
          class="scenario-pill"
          :class="{ 'is-active': activeScenario === 'tightrope' }"
          @click="activeScenario = 'tightrope'"
        >
          <strong>A. Maybe 走钢索</strong>
          <span>Pierre 平衡杆与 Nothing 短路</span>
        </button>
        <button
          type="button"
          class="scenario-pill"
          :class="{ 'is-active': activeScenario === 'knight' }"
          @click="activeScenario = 'knight'"
        >
          <strong>B. List 骑士漫游</strong>
          <span>8×8 棋盘非确定性三步分支</span>
        </button>
        <button
          type="button"
          class="scenario-pill"
          :class="{ 'is-active': activeScenario === 'trio' }"
          @click="activeScenario = 'trio'"
        >
          <strong>C. Either · Writer · State</strong>
          <span>显式错误 · 日志累积 · 隐式状态栈</span>
        </button>
      </div>

      <!-- ---------- SCENARIO A: PIERRE'S TIGHTROPE ---------- -->
      <div v-if="activeScenario === 'tightrope'" class="scenario-body">
        <div class="tightrope-grid">
          <!-- Interactive SVG Balance Pole Stage -->
          <div class="stage-card">
            <div class="stage-card-head">
              <div>
                <h4 class="card-title">Pierre 钢索平衡实时物理台</h4>
                <p class="card-sub">规则：只要 |左鸟 - 右鸟| &lt; 4 即可保持平衡；达 4 或踩香蕉皮立刻坠落为 Nothing</p>
              </div>
              <span
                class="status-badge mono"
                :class="tightropeTrace.fell ? 'badge-error' : 'badge-ok'"
              >
                {{ tightropeTrace.finalResult }}
              </span>
            </div>

            <svg class="tightrope-svg" viewBox="0 0 480 236" role="img" aria-label="Pierre 走钢索平衡杆示意图">
              <!-- Tightrope wire -->
              <line x1="20" y1="196" x2="460" y2="196" stroke="#525866" stroke-width="2.5" stroke-dasharray="6 4" />
              <circle cx="240" cy="196" r="5" fill="#1E5A50" />

              <!-- Safe zone angle guide -->
              <text x="240" y="24" text-anchor="middle" class="svg-sub-hint">
                当前差值 |{{ tightropeTrace.finalLeft }} - {{ tightropeTrace.finalRight }}| =
                {{ Math.abs(tightropeTrace.finalLeft - tightropeTrace.finalRight) }}
                （安全上限 &lt; 4）
              </text>

              <!-- Pierre figure + balance pole -->
              <g ref="pierreGroupRef">
                <!-- Head -->
                <circle
                  cx="240"
                  cy="104"
                  r="13"
                  :fill="tightropeTrace.fell ? '#A63434' : '#1E5A50'"
                />
                <!-- Torso -->
                <line
                  x1="240"
                  y1="117"
                  x2="240"
                  y2="162"
                  :stroke="tightropeTrace.fell ? '#A63434' : '#181A1F'"
                  stroke-width="3.5"
                  stroke-linecap="round"
                />
                <!-- Legs -->
                <line
                  x1="240"
                  y1="162"
                  x2="228"
                  y2="194"
                  :stroke="tightropeTrace.fell ? '#A63434' : '#181A1F'"
                  stroke-width="3"
                  stroke-linecap="round"
                />
                <line
                  x1="240"
                  y1="162"
                  x2="252"
                  y2="194"
                  :stroke="tightropeTrace.fell ? '#A63434' : '#181A1F'"
                  stroke-width="3"
                  stroke-linecap="round"
                />

                <!-- Rotating Balance Pole -->
                <g ref="poleGroupRef">
                  <line
                    x1="82"
                    y1="124"
                    x2="398"
                    y2="124"
                    :stroke="tightropeTrace.fell ? '#A63434' : '#A85722'"
                    stroke-width="5"
                    stroke-linecap="round"
                  />
                  <!-- Left end label & bird markers -->
                  <circle cx="88" cy="124" r="4" fill="#181A1F" />
                  <text x="88" y="146" text-anchor="middle" class="svg-mono-sm">L: {{ tightropeTrace.finalLeft }}</text>
                  <g v-for="i in Math.min(tightropeTrace.finalLeft, 8)" :key="`lb-${i}`">
                    <path
                      :d="`M ${96 + (i - 1) * 16} 118 Q ${100 + (i - 1) * 16} 106 ${108 + (i - 1) * 16} 114 Q ${104 + (i - 1) * 16} 120 ${96 + (i - 1) * 16} 118 Z`"
                      fill="#1E5A50"
                    />
                  </g>

                  <!-- Right end label & bird markers -->
                  <circle cx="392" cy="124" r="4" fill="#181A1F" />
                  <text x="392" y="146" text-anchor="middle" class="svg-mono-sm">R: {{ tightropeTrace.finalRight }}</text>
                  <g v-for="i in Math.min(tightropeTrace.finalRight, 8)" :key="`rb-${i}`">
                    <path
                      :d="`M ${384 - (i - 1) * 16} 118 Q ${380 - (i - 1) * 16} 106 ${372 - (i - 1) * 16} 114 Q ${376 - (i - 1) * 16} 120 ${384 - (i - 1) * 16} 118 Z`"
                      fill="#2D5A88"
                    />
                  </g>
                </g>
              </g>

              <!-- Fallen banner inside SVG -->
              <g v-if="tightropeTrace.fell">
                <rect x="130" y="198" width="220" height="28" rx="6" fill="rgba(166,52,52,0.12)" stroke="#A63434" />
                <text x="240" y="216" text-anchor="middle" class="svg-error-txt">
                  PIERRE FELL → Nothing (后续短路)
                </text>
              </g>
            </svg>

            <!-- Action Controls -->
            <div class="tightrope-controls">
              <div class="action-btn-row">
                <button type="button" class="act-btn mono" @click="addTightropeAction({ type: 'landLeft', birds: 1 })">
                  + landLeft 1
                </button>
                <button type="button" class="act-btn mono" @click="addTightropeAction({ type: 'landLeft', birds: 2 })">
                  + landLeft 2
                </button>
                <button type="button" class="act-btn mono" @click="addTightropeAction({ type: 'landRight', birds: 1 })">
                  + landRight 1
                </button>
                <button type="button" class="act-btn mono" @click="addTightropeAction({ type: 'landRight', birds: 2 })">
                  + landRight 2
                </button>
                <button type="button" class="act-btn act-btn--danger mono" @click="addTightropeAction({ type: 'banana' })">
                  + banana
                </button>
              </div>
              <div class="preset-bar">
                <span class="preset-label">经典剧本：</span>
                <button
                  v-for="p in TIGHTROPE_PRESETS"
                  :key="p.id"
                  type="button"
                  class="mini-chip"
                  @click="applyTightropePreset(p.actions)"
                >
                  {{ p.label }}
                </button>
                <span class="spacer" />
                <button type="button" class="btn-ghost btn-sm" :disabled="tightropeActions.length === 0" @click="undoTightrope">
                  <Undo2 :size="13" />
                  <span>撤销</span>
                </button>
                <button type="button" class="btn-ghost btn-sm" @click="resetTightrope">
                  <RotateCcw :size="13" />
                  <span>重置</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Step-by-step Chain Strip -->
          <div class="trace-card">
            <h4 class="card-title">绑定链执行轨迹</h4>
            <p class="card-sub">悬停或点击任意步骤，同步定位下方 do 语法与 >>= 脱糖位置</p>
            <ol class="step-chain">
              <li
                v-for="st in tightropeTrace.steps"
                :key="st.stepId"
                class="step-chain-item"
                :class="{
                  'is-hovered': activeDesugarId === st.stepId,
                  'is-short': st.shortCircuited,
                  'is-fail': st.justFell,
                }"
                @mouseenter="hoveredDesugarId = st.stepId"
                @mouseleave="hoveredDesugarId = null"
                @click="toggleLockDesugar(st.stepId)"
              >
                <div class="step-chain-top">
                  <span class="step-idx mono">#{{ st.index }}</span>
                  <code class="step-fn">{{ st.haskellFn }}</code>
                  <span
                    class="step-res mono"
                    :class="st.fell ? 'txt-error' : 'txt-ok'"
                  >
                    {{ st.resultDisplay }}
                  </span>
                </div>
                <p class="step-desc">
                  <span v-if="st.shortCircuited" class="tag-short">已短路跳过</span>
                  {{ st.explanation }}
                </p>
              </li>
            </ol>
          </div>
        </div>

        <!-- Bidirectional do <-> >>= Desugaring Highlighter -->
        <div class="desugar-box">
          <div class="desugar-head">
            <div class="desugar-title">
              <Code :size="15" />
              <strong>do 语法 ⇄ >>= 双向脱糖对照（悬停或点击任意行）</strong>
            </div>
            <code class="pointfree-tag">{{ tightropeTrace.pointFreeChain }}</code>
          </div>

          <div class="desugar-columns">
            <div class="code-pane">
              <div class="code-pane-label">do 语法糖 (Syntactic Sugar)</div>
              <div class="code-lines">
                <div class="code-static-line">routine :: Maybe Pole</div>
                <div class="code-static-line">routine = do</div>
                <button
                  v-for="pair in tightropeTrace.desugarPairs"
                  :key="`do-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[
                    `status-${pair.status}`,
                    { 'is-highlighted': activeDesugarId === pair.stepId },
                  ]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.doLine }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>

            <div class="code-pane">
              <div class="code-pane-label">脱糖后等价的 &gt;&gt;= 嵌套 Lambda</div>
              <div class="code-lines">
                <div class="code-static-line">routine :: Maybe Pole</div>
                <div class="code-static-line">routine =</div>
                <button
                  v-for="pair in tightropeTrace.desugarPairs"
                  :key="`bind-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[
                    `status-${pair.status}`,
                    { 'is-highlighted': activeDesugarId === pair.stepId },
                  ]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.bindPrefix }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>
          </div>

          <div v-if="activeTightropePair" class="desugar-callout">
            <ArrowRight :size="14" />
            <span>{{ activeTightropePair.explanation }}</span>
          </div>
        </div>

        <div class="lab-footer-bar">
          <p class="footer-note">
            <GitBranch :size="15" />
            <span>do 块中的每一行 <code>x &lt;- expr</code> 在编译器阶段都被机械翻译为 <code>expr &gt;&gt;= (\x -&gt; ...)</code>。</span>
          </p>
          <button
            type="button"
            class="btn-ghci"
            @click="sendToGhci(tightropeTrace.ghciCode, 'Maybe 走钢索 (Pierre)')"
          >
            <Terminal :size="14" />
            <span>将走钢索链载入 GHCi</span>
          </button>
        </div>
      </div>

      <!-- ---------- SCENARIO B: KNIGHT'S QUEST (LIST MONAD) ---------- -->
      <div v-else-if="activeScenario === 'knight'" class="scenario-body">
        <div class="knight-grid">
          <!-- 8x8 Interactive SVG Chessboard -->
          <div class="stage-card">
            <div class="stage-card-head">
              <div>
                <h4 class="card-title">8×8 棋盘非确定性分支演化 (in3)</h4>
                <p class="card-sub">
                  起点 <strong class="mono">{{ formatPos(knightStart) }}</strong> → 终点
                  <strong class="mono">{{ formatPos(knightTarget) }}</strong>
                </p>
              </div>
              <span
                class="status-badge mono"
                :class="knightSim.canReachIn3 ? 'badge-ok' : 'badge-warn'"
              >
                {{ knightSim.canReachIn3 ? `3 步可达 (${knightSim.winningPaths.length} 条路径)` : '3 步不可达' }}
              </span>
            </div>

            <div class="knight-toolbar">
              <div class="segmented-group segmented-sm">
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'is-active': knightClickMode === 'start' }"
                  @click="knightClickMode = 'start'"
                >
                  点击设起点
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'is-active': knightClickMode === 'target' }"
                  @click="knightClickMode = 'target'"
                >
                  点击设终点
                </button>
              </div>
              <div class="chip-group">
                <button
                  type="button"
                  class="mini-chip mono"
                  @click="setKnightPreset({ col: 6, row: 2 }, { col: 6, row: 1 })"
                >
                  LYAH (6,2)→(6,1)
                </button>
                <button
                  type="button"
                  class="mini-chip mono"
                  @click="setKnightPreset({ col: 6, row: 2 }, { col: 7, row: 3 })"
                >
                  不可达 (6,2)→(7,3)
                </button>
              </div>
            </div>

            <svg class="chess-svg" viewBox="0 0 404 404" role="img" aria-label="8x8 骑士漫游交互棋盘">
              <defs>
                <marker
                  id="knight-arrow"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#A85722" />
                </marker>
              </defs>

              <!-- 8x8 Grid -->
              <g v-for="row in 8" :key="`r-${row}`">
                <text :x="12" :y="cellCenterY(row) + 4" text-anchor="middle" class="board-axis">{{ row }}</text>
                <g v-for="col in 8" :key="`c-${col}-${row}`">
                  <rect
                    :x="cellX(col)"
                    :y="cellY(row)"
                    :width="cellSize"
                    :height="cellSize"
                    :fill="(col + row) % 2 === 0 ? '#EFECE5' : '#FFFFFF'"
                    stroke="rgba(24,26,31,0.14)"
                    stroke-width="0.8"
                    style="cursor: pointer"
                    @click="handleBoardClick(col, row)"
                  />
                  <!-- Reachable highlight at current step -->
                  <rect
                    v-if="visibleKnightReach.has(`${col},${row}`)"
                    :x="cellX(col) + 2"
                    :y="cellY(row) + 2"
                    :width="cellSize - 4"
                    :height="cellSize - 4"
                    rx="4"
                    fill="rgba(30, 90, 80, 0.22)"
                    stroke="#1E5A50"
                    stroke-width="1.2"
                    pointer-events="none"
                  />
                  <!-- Start marker -->
                  <g v-if="knightStart.col === col && knightStart.row === row" pointer-events="none">
                    <circle :cx="cellCenterX(col)" :cy="cellCenterY(row)" r="14" fill="#1E5A50" />
                    <text :x="cellCenterX(col)" :y="cellCenterY(row) + 4" text-anchor="middle" class="board-token">
                      S
                    </text>
                  </g>
                  <!-- Target marker -->
                  <g v-if="knightTarget.col === col && knightTarget.row === row" pointer-events="none">
                    <circle
                      :cx="cellCenterX(col)"
                      :cy="cellCenterY(row)"
                      r="14"
                      fill="none"
                      stroke="#A85722"
                      stroke-width="2.6"
                    />
                    <text
                      :x="cellCenterX(col)"
                      :y="cellCenterY(row) + 4"
                      text-anchor="middle"
                      class="board-token-target"
                    >
                      T
                    </text>
                  </g>
                </g>
              </g>

              <!-- Column labels -->
              <text
                v-for="col in 8"
                :key="`cx-${col}`"
                :x="cellCenterX(col)"
                :y="394"
                text-anchor="middle"
                class="board-axis"
              >
                {{ col }}
              </text>

              <!-- Highlighted Winning Path Arrows (when step === 3) -->
              <g v-if="activeKnightPath && knightStep === 3" pointer-events="none">
                <line
                  v-for="i in 3"
                  :key="`seg-${i}`"
                  :x1="cellCenterX(activeKnightPath.squares[i - 1].col)"
                  :y1="cellCenterY(activeKnightPath.squares[i - 1].row)"
                  :x2="cellCenterX(activeKnightPath.squares[i].col)"
                  :y2="cellCenterY(activeKnightPath.squares[i].row)"
                  stroke="#A85722"
                  stroke-width="2.5"
                  marker-end="url(#knight-arrow)"
                />
                <g v-for="(sq, idx) in activeKnightPath.squares.slice(1, 3)" :key="`wp-${idx}`">
                  <circle :cx="cellCenterX(sq.col)" :cy="cellCenterY(sq.row)" r="9" fill="#A85722" />
                  <text :x="cellCenterX(sq.col)" :y="cellCenterY(sq.row) + 3.5" text-anchor="middle" class="board-step-tag">
                    {{ idx + 1 }}
                  </text>
                </g>
              </g>
            </svg>
          </div>

          <!-- Branching Inspector & Path Picker -->
          <div class="trace-card">
            <h4 class="card-title">步进展开 List 非确定性分支</h4>
            <p class="card-sub">每执行一次 <code>&gt;&gt;= moveKnight</code>，所有候选落点同时分叉并由 concat 拍平</p>

            <div class="knight-step-bar">
              <button
                v-for="s in [0, 1, 2, 3]"
                :key="`ks-${s}`"
                type="button"
                class="kstep-btn"
                :class="{ 'is-active': knightStep === s }"
                @click="knightStep = s"
              >
                <span class="kstep-num">第 {{ s }} 步</span>
                <span class="kstep-meta mono">
                  {{ knightSim.rawBranchCounts[s] }} 分支 · {{ knightSim.stepSets[s].length }} 格
                </span>
              </button>
            </div>

            <div class="knight-paths-panel">
              <div class="sub-heading">
                <span>三步命中路径（点击在棋盘高亮路线）</span>
                <span class="mono">{{ knightSim.winningPaths.length }} 条</span>
              </div>

              <div v-if="knightSim.winningPaths.length > 0" class="path-list">
                <button
                  v-for="(p, idx) in knightSim.winningPaths.slice(0, 8)"
                  :key="p.id"
                  type="button"
                  class="path-chip mono"
                  :class="{ 'is-active': selectedKnightPathIdx === idx }"
                  @click="
                    selectedKnightPathIdx = idx;
                    knightStep = 3;
                  "
                >
                  {{ p.label }}
                </button>
              </div>
              <p v-else class="empty-hint">
                从 {{ formatPos(knightStart) }} 出发经 3 步无法抵达 {{ formatPos(knightTarget) }}（提示：骑士每步必切换黑白格，3 步后必落在异色格）。
              </p>
            </div>
          </div>
        </div>

        <!-- Synchronized do <-> >>= for Knight -->
        <div class="desugar-box">
          <div class="desugar-head">
            <div class="desugar-title">
              <Code :size="15" />
              <strong>List Monad：do 语法 ⇄ >>= 双向脱糖对照</strong>
            </div>
            <code class="pointfree-tag">in3 start = return start &gt;&gt;= moveKnight &gt;&gt;= moveKnight &gt;&gt;= moveKnight</code>
          </div>
          <div class="desugar-columns">
            <div class="code-pane">
              <div class="code-pane-label">do 语法块</div>
              <div class="code-lines">
                <div class="code-static-line">in3 :: KnightPos -&gt; [KnightPos]</div>
                <div class="code-static-line">in3 start = do</div>
                <button
                  v-for="pair in knightSim.desugarPairs"
                  :key="`kdo-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[`status-${pair.status}`, { 'is-highlighted': activeDesugarId === pair.stepId }]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.doLine }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>
            <div class="code-pane">
              <div class="code-pane-label">脱糖后等价的 &gt;&gt;= (即 concatMap)</div>
              <div class="code-lines">
                <div class="code-static-line">in3 :: KnightPos -&gt; [KnightPos]</div>
                <div class="code-static-line">in3 start =</div>
                <button
                  v-for="pair in knightSim.desugarPairs"
                  :key="`kbind-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[`status-${pair.status}`, { 'is-highlighted': activeDesugarId === pair.stepId }]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.bindPrefix }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>
          </div>
          <div v-if="activeKnightPair" class="desugar-callout">
            <ArrowRight :size="14" />
            <span>{{ activeKnightPair.explanation }}</span>
          </div>
        </div>

        <div class="lab-footer-bar">
          <p class="footer-note">
            <Compass :size="15" />
            <span>List Monad 的 <code>xs &gt;&gt;= f</code> 就是 <code>concat (map f xs)</code>：把非确定性搜索写成线性声明式代码。</span>
          </p>
          <button
            type="button"
            class="btn-ghci"
            @click="sendToGhci(knightSim.ghciCode, `List 骑士漫游 ${formatPos(knightStart)} -> ${formatPos(knightTarget)}`)"
          >
            <Terminal :size="14" />
            <span>在 GHCi 中计算 canReachIn3</span>
          </button>
        </div>
      </div>

      <!-- ---------- SCENARIO C: EITHER / WRITER / STATE ---------- -->
      <div v-else class="scenario-body">
        <div class="trio-subnav">
          <button
            type="button"
            class="chip-btn"
            :class="{ 'is-active': trioMode === 'either' }"
            @click="trioMode = 'either'"
          >
            <ShieldAlert :size="14" />
            <span>Either String（显式错误诊断）</span>
          </button>
          <button
            type="button"
            class="chip-btn"
            :class="{ 'is-active': trioMode === 'writer' }"
            @click="trioMode = 'writer'"
          >
            <FileText :size="14" />
            <span>Writer [String]（Monoid 审计日志）</span>
          </button>
          <button
            type="button"
            class="chip-btn"
            :class="{ 'is-active': trioMode === 'state' }"
            @click="trioMode = 'state'"
          >
            <Database :size="14" />
            <span>State Stack（隐式状态栈）</span>
          </button>
        </div>

        <!-- C1: Either String -->
        <div v-if="trioMode === 'either'" class="trio-grid">
          <div class="stage-card">
            <h4 class="card-title">输入校验表单（实时对比 Either vs Maybe）</h4>
            <div class="form-fields">
              <label class="field-item">
                <span>用户名（至少 3 字符）</span>
                <input v-model="eitherName" type="text" class="text-input mono" />
              </label>
              <label class="field-item">
                <span>年龄（0..120）</span>
                <input v-model.number="eitherAge" type="number" class="text-input mono" />
              </label>
              <label class="field-item">
                <span>邮箱（需含 @ 与 .）</span>
                <input v-model="eitherEmail" type="text" class="text-input mono" />
              </label>
            </div>
            <div class="preset-bar">
              <span class="preset-label">快速测试：</span>
              <button type="button" class="mini-chip" @click="applyEitherPreset('haskell', 28, 'lambda@haskell.org')">
                全部通过
              </button>
              <button type="button" class="mini-chip" @click="applyEitherPreset('hi', 28, 'lambda@haskell.org')">
                名称过短
              </button>
              <button type="button" class="mini-chip" @click="applyEitherPreset('haskell', -5, 'lambda@haskell.org')">
                年龄越界
              </button>
              <button type="button" class="mini-chip" @click="applyEitherPreset('haskell', 28, 'not-an-email')">
                邮箱无效
              </button>
            </div>
          </div>

          <div class="trace-card">
            <h4 class="card-title">Either String vs Maybe 输出对比</h4>
            <div class="compare-pair">
              <div class="compare-box" :class="eitherTrace.passedAll ? 'box-ok' : 'box-error'">
                <span class="compare-tag">Either String（保留精确诊断）</span>
                <code class="compare-val">{{ eitherTrace.finalEither }}</code>
              </div>
              <div class="compare-box box-muted">
                <span class="compare-tag">Maybe（静默丢失原因）</span>
                <code class="compare-val">{{ eitherTrace.finalMaybe }}</code>
              </div>
            </div>
            <ol class="step-chain">
              <li
                v-for="st in eitherTrace.steps"
                :key="st.stepId"
                class="step-chain-item"
                :class="{
                  'is-hovered': activeDesugarId === st.stepId,
                  'is-short': st.shortCircuited,
                  'is-fail': !st.passed && !st.shortCircuited,
                }"
                @mouseenter="hoveredDesugarId = st.stepId"
                @mouseleave="hoveredDesugarId = null"
                @click="toggleLockDesugar(st.stepId)"
              >
                <div class="step-chain-top">
                  <code class="step-fn">{{ st.field }}</code>
                  <span class="step-res mono" :class="st.passed ? 'txt-ok' : 'txt-error'">
                    {{ st.eitherDisplay }}
                  </span>
                </div>
                <p class="step-desc">{{ st.reason }}</p>
              </li>
            </ol>
          </div>
        </div>

        <!-- C2: Writer [String] -->
        <div v-else-if="trioMode === 'writer'" class="trio-grid">
          <div class="stage-card">
            <h4 class="card-title">Writer [String] 欧几里得 GCD 日志追踪</h4>
            <p class="card-sub">每次递归通过 <code>tell ["..."]</code> 追加日志，<code>&gt;&gt;=</code> 自动使用 Monoid 的 <code>&lt;&gt;</code> 拼接</p>

            <div class="form-fields form-fields--2col">
              <label class="field-item">
                <span>整数 a</span>
                <input v-model.number="writerA" type="number" min="1" max="999" class="text-input mono" />
              </label>
              <label class="field-item">
                <span>整数 b</span>
                <input v-model.number="writerB" type="number" min="0" max="999" class="text-input mono" />
              </label>
            </div>
            <div class="preset-bar">
              <span class="preset-label">经典案例：</span>
              <button type="button" class="mini-chip mono" @click="setWriterPreset(8, 3)">gcd' 8 3</button>
              <button type="button" class="mini-chip mono" @click="setWriterPreset(48, 18)">gcd' 48 18</button>
              <button type="button" class="mini-chip mono" @click="setWriterPreset(252, 105)">gcd' 252 105</button>
            </div>

            <div class="writer-result-box">
              <div>
                <span class="compare-tag">主返回值 a</span>
                <strong class="writer-val mono">{{ writerTrace.result }}</strong>
              </div>
              <div>
                <span class="compare-tag">累积 Monoid 日志 w</span>
                <span class="mono">{{ writerTrace.logs.length }} 条记录</span>
              </div>
            </div>
          </div>

          <div class="trace-card">
            <h4 class="card-title">tell 日志流水账（通过 &lt;&gt; 自动归并）</h4>
            <ol class="step-chain">
              <li
                v-for="(st, idx) in writerTrace.steps"
                :key="st.stepId"
                class="step-chain-item"
                :class="{ 'is-hovered': activeDesugarId === st.stepId }"
                @mouseenter="hoveredDesugarId = st.stepId"
                @mouseleave="hoveredDesugarId = null"
                @click="toggleLockDesugar(st.stepId)"
              >
                <div class="step-chain-top">
                  <span class="step-idx mono">#{{ idx + 1 }}</span>
                  <code class="step-fn">tell ["{{ st.logEntry }}"]</code>
                  <span class="step-res mono txt-ok">
                    {{ st.isBaseCase ? `return ${st.returnValue}` : `<> 拼接` }}
                  </span>
                </div>
              </li>
            </ol>
          </div>
        </div>

        <!-- C3: State Stack -->
        <div v-else class="trio-grid">
          <div class="stage-card">
            <div class="stage-card-head">
              <div>
                <h4 class="card-title">State Stack 实时栈视图</h4>
                <p class="card-sub">初始栈 <code class="mono">[5, 8, 2]</code>（左侧为栈顶），无需手写 s0, s1, s2 传递状态</p>
              </div>
              <span class="status-badge badge-ok mono">返回 {{ stateTrace.finalValue }}</span>
            </div>

            <!-- Visual Stack Tower -->
            <div class="stack-visual">
              <div class="stack-column">
                <span class="stack-col-label">当前栈状态 s</span>
                <div class="stack-slots">
                  <div v-if="stateTrace.finalStack.length === 0" class="stack-empty mono">[] (空栈)</div>
                  <div
                    v-for="(val, idx) in stateTrace.finalStack"
                    :key="`st-${idx}-${val}`"
                    class="stack-cell mono"
                    :class="{ 'is-top': idx === 0 }"
                  >
                    <span>{{ val }}</span>
                    <span v-if="idx === 0" class="top-tag">TOP</span>
                  </div>
                </div>
              </div>

              <div class="stack-actions">
                <div class="action-btn-row">
                  <button type="button" class="act-btn mono" @click="addStackOp({ type: 'push', value: 3 })">push 3</button>
                  <button type="button" class="act-btn mono" @click="addStackOp({ type: 'push', value: 7 })">push 7</button>
                  <button type="button" class="act-btn mono" @click="addStackOp({ type: 'pop' })">pop</button>
                  <button type="button" class="act-btn mono" @click="addStackOp({ type: 'addTop' })">addTop (+)</button>
                </div>
                <div class="preset-bar">
                  <button
                    type="button"
                    class="mini-chip"
                    @click="stackOps = [{ type: 'push', value: 3 }, { type: 'pop' }, { type: 'pop' }]"
                  >
                    LYAH stackManip
                  </button>
                  <button
                    type="button"
                    class="mini-chip"
                    @click="stackOps = [{ type: 'push', value: 4 }, { type: 'addTop' }, { type: 'pop' }]"
                  >
                    压栈求和再弹出
                  </button>
                  <button type="button" class="btn-ghost btn-sm" :disabled="stackOps.length === 0" @click="undoStackOp">
                    <Undo2 :size="13" />
                    <span>撤销</span>
                  </button>
                  <button type="button" class="btn-ghost btn-sm" @click="resetStackOps">
                    <RotateCcw :size="13" />
                    <span>清空</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="trace-card">
            <div class="stage-card-head">
              <h4 class="card-title">State Monad 如何消除手动线程化？</h4>
              <button type="button" class="mini-chip" @click="showManualPlumbing = !showManualPlumbing">
                {{ showManualPlumbing ? '查看执行轨迹' : '对比手动 s0/s1 传参' }}
              </button>
            </div>

            <div v-if="showManualPlumbing" class="manual-compare">
              <p class="card-sub">若不用 State Monad，你必须手动编号传递每一个新栈（极易错写成旧的 s0）：</p>
              <pre class="mini-code-block"><code>{{ stateTrace.manualPlumbingCode.join('\n') }}</code></pre>
            </div>
            <ol v-else class="step-chain">
              <li
                v-for="st in stateTrace.steps"
                :key="st.stepId"
                class="step-chain-item"
                :class="{ 'is-hovered': activeDesugarId === st.stepId }"
                @mouseenter="hoveredDesugarId = st.stepId"
                @mouseleave="hoveredDesugarId = null"
                @click="toggleLockDesugar(st.stepId)"
              >
                <div class="step-chain-top">
                  <span class="step-idx mono">#{{ st.index }}</span>
                  <code class="step-fn">{{ st.opLabel }}</code>
                  <span class="step-res mono txt-ok">[{{ st.stackAfter.join(', ') }}]</span>
                </div>
              </li>
            </ol>
          </div>
        </div>

        <!-- Synchronized do <-> >>= for Either / Writer / State -->
        <div class="desugar-box">
          <div class="desugar-head">
            <div class="desugar-title">
              <Code :size="15" />
              <strong>{{ trioMode.toUpperCase() }} Monad：do 语法 ⇄ >>= 双向脱糖对照</strong>
            </div>
          </div>
          <div class="desugar-columns">
            <div class="code-pane">
              <div class="code-pane-label">do 语法块</div>
              <div class="code-lines">
                <div class="code-static-line">pipeline = do</div>
                <button
                  v-for="pair in activeTrioDesugarPairs"
                  :key="`tdo-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[`status-${pair.status}`, { 'is-highlighted': activeDesugarId === pair.stepId }]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.doLine }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>
            <div class="code-pane">
              <div class="code-pane-label">脱糖后等价的 &gt;&gt;= 链</div>
              <div class="code-lines">
                <div class="code-static-line">pipeline =</div>
                <button
                  v-for="pair in activeTrioDesugarPairs"
                  :key="`tbind-${pair.stepId}`"
                  type="button"
                  class="code-sync-line"
                  :class="[`status-${pair.status}`, { 'is-highlighted': activeDesugarId === pair.stepId }]"
                  @mouseenter="hoveredDesugarId = pair.stepId"
                  @mouseleave="hoveredDesugarId = null"
                  @click="toggleLockDesugar(pair.stepId)"
                >
                  <span class="code-text">  {{ pair.bindPrefix }}</span>
                  <span class="code-state-pill">{{ pair.stateLabel }}</span>
                </button>
              </div>
            </div>
          </div>
          <div v-if="activeTrioPair" class="desugar-callout">
            <ArrowRight :size="14" />
            <span>{{ activeTrioPair.explanation }}</span>
          </div>
        </div>

        <div class="lab-footer-bar">
          <p class="footer-note">
            <Layers :size="15" />
            <span>尽管 Either、Writer、State 语义迥异，它们共享同一套 <code>do</code> / <code>&gt;&gt;=</code> 组合接口。</span>
          </p>
          <button
            type="button"
            class="btn-ghci"
            @click="sendToGhci(activeTrioGhci.code, activeTrioGhci.label)"
          >
            <Terminal :size="14" />
            <span>在 GHCi 中试跑</span>
          </button>
        </div>
      </div>
    </section>

    <!-- ================================================================== -->
    <!-- TAB 3: MONAD LAWS INTERACTIVE VERIFIER                             -->
    <!-- ================================================================== -->
    <section v-else class="ml-panel" aria-label="Monad 三定律交互验证器">
      <!-- Law selector -->
      <div class="law-selector-grid">
        <button
          type="button"
          class="law-card-btn"
          :class="{ 'is-active': lawId === 'left-identity' }"
          @click="lawId = 'left-identity'"
        >
          <span class="law-num">定律 I</span>
          <strong>左单位元 (Left Identity)</strong>
          <code class="mono">return x &gt;&gt;= f === f x</code>
        </button>
        <button
          type="button"
          class="law-card-btn"
          :class="{ 'is-active': lawId === 'right-identity' }"
          @click="lawId = 'right-identity'"
        >
          <span class="law-num">定律 II</span>
          <strong>右单位元 (Right Identity)</strong>
          <code class="mono">m &gt;&gt;= return === m</code>
        </button>
        <button
          type="button"
          class="law-card-btn"
          :class="{ 'is-active': lawId === 'associativity' }"
          @click="lawId = 'associativity'"
        >
          <span class="law-num">定律 III</span>
          <strong>结合律 (Associativity)</strong>
          <code class="mono">(m &gt;&gt;= f) &gt;&gt;= g === m &gt;&gt;= (\x -&gt; f x &gt;&gt;= g)</code>
        </button>
      </div>

      <!-- Controls Row -->
      <div class="law-controls">
        <div class="control-row">
          <span class="control-label">选择 Monad</span>
          <div class="chip-group">
            <button
              v-for="m in (['Maybe', 'List', 'Either'] as LawMonadType[])"
              :key="m"
              type="button"
              class="chip-btn mono"
              :class="{ 'is-active': lawMonad === m }"
              @click="lawMonad = m"
            >
              {{ m === 'Either' ? 'Either String' : m }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">输入值 x</span>
          <div class="chip-group">
            <button
              v-for="val in [4, 2, -1, 12]"
              :key="`x-${val}`"
              type="button"
              class="chip-btn mono"
              :class="{ 'is-active': lawX === val }"
              @click="lawX = val"
            >
              x = {{ val }}
            </button>
          </div>

          <template v-if="lawId !== 'left-identity'">
            <span class="control-label" style="margin-left: 0.75rem">上下文形态 m</span>
            <div class="chip-group">
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-active': lawMVariant === 'normal' }"
                @click="lawMVariant = 'normal'"
              >
                有值 ({{ lawMonad === 'Maybe' ? `Just ${fmtIntArg(lawX)}` : lawMonad === 'List' ? `[${lawX}, ${lawX + 1}]` : `Right ${fmtIntArg(lawX)}` }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-active': lawMVariant === 'empty' }"
                @click="lawMVariant = 'empty'"
              >
                空/失败 ({{ lawMonad === 'Maybe' ? 'Nothing' : lawMonad === 'List' ? '[]' : 'Left "err"' }})
              </button>
            </div>
          </template>
        </div>

        <div v-if="lawId !== 'right-identity'" class="control-row">
          <span class="control-label">Kleisli 函数 f</span>
          <div class="chip-group">
            <button
              v-for="opt in lawCurrentFnMeta.fOptions"
              :key="opt.id"
              type="button"
              class="chip-btn mono"
              :class="{ 'is-active': lawFVariant === opt.id }"
              @click="lawFVariant = opt.id"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div v-if="lawId === 'associativity'" class="control-row">
          <span class="control-label">Kleisli 函数 g</span>
          <div class="chip-group">
            <button
              v-for="opt in lawCurrentFnMeta.gOptions"
              :key="opt.id"
              type="button"
              class="chip-btn mono"
              :class="{ 'is-active': lawGVariant === opt.id }"
              @click="lawGVariant = opt.id"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- Counterexample Toggle + Expand Trigger -->
        <div class="law-action-bar">
          <button
            type="button"
            class="broken-toggle"
            :class="{ 'is-broken': lawBrokenMode }"
            @click="lawBrokenMode = !lawBrokenMode"
          >
            <AlertTriangle :size="15" />
            <span>反例开关：{{ lawBrokenMode ? '已启用破坏性自定义 Monad' : '关闭（使用标准合法实例）' }}</span>
          </button>

          <button type="button" class="btn-primary" @click="runLawAnimation">
            <Play :size="14" />
            <span>展开两侧求值</span>
          </button>
        </div>
      </div>

      <!-- Broken Counterexample Callout -->
      <div v-if="lawResult.brokenMode && lawResult.brokenDefinition" class="broken-banner">
        <div class="broken-banner-head">
          <ShieldAlert :size="16" />
          <strong>违规自定义实例（反例示范）</strong>
          <code class="mono">{{ lawResult.brokenDefinition }}</code>
        </div>
        <p>{{ lawResult.brokenReason }}</p>
      </div>

      <!-- Side-by-Side LHS vs RHS Evaluation Board -->
      <div ref="lawBoardRef" class="law-eval-board">
        <div class="eval-col">
          <div class="eval-col-head">
            <span class="eval-side-tag">左侧 (LHS)</span>
            <code class="eval-formula">{{ lawResult.lhsExpr }}</code>
          </div>
          <ol class="eval-step-list">
            <li
              v-for="(st, idx) in lawResult.lhsSteps"
              v-show="lawEvalExpanded && idx < lawRevealStep"
              :key="`lhs-${idx}`"
              :data-law-step="idx"
              class="eval-step-item"
              :class="{ 'is-final': idx === lawResult.lhsSteps.length - 1 }"
            >
              <span class="eval-step-badge mono">{{ st.label }}</span>
              <code class="eval-step-expr">{{ st.expr }}</code>
              <span class="eval-step-note">{{ st.note }}</span>
            </li>
          </ol>
        </div>

        <div class="eval-divider">
          <span
            class="eq-symbol mono"
            :class="lawResult.holds ? 'eq-ok' : 'eq-fail'"
          >
            {{ lawResult.holds ? '===' : '≠' }}
          </span>
        </div>

        <div class="eval-col">
          <div class="eval-col-head">
            <span class="eval-side-tag">右侧 (RHS)</span>
            <code class="eval-formula">{{ lawResult.rhsExpr }}</code>
          </div>
          <ol class="eval-step-list">
            <li
              v-for="(st, idx) in lawResult.rhsSteps"
              v-show="lawEvalExpanded && idx < lawRevealStep"
              :key="`rhs-${idx}`"
              :data-law-step="idx"
              class="eval-step-item"
              :class="{ 'is-final': idx === lawResult.rhsSteps.length - 1 }"
            >
              <span class="eval-step-badge mono">{{ st.label }}</span>
              <code class="eval-step-expr">{{ st.expr }}</code>
              <span class="eval-step-note">{{ st.note }}</span>
            </li>
          </ol>
        </div>
      </div>

      <!-- Verdict Banner -->
      <div
        class="law-verdict-banner"
        :class="lawResult.holds ? 'verdict-ok' : 'verdict-fail'"
      >
        <div class="verdict-icon">
          <ShieldCheck v-if="lawResult.holds" :size="20" />
          <X v-else :size="20" />
        </div>
        <div class="verdict-copy">
          <div class="verdict-top">
            <strong>{{ lawResult.holds ? '结构等价 — 定律成立' : '等价破坏 — 定律被违反' }}</strong>
            <span class="mono verdict-compare">
              LHS: {{ lawResult.lhsFinal }} &nbsp;{{ lawResult.holds ? '==' : '/=' }}&nbsp; RHS: {{ lawResult.rhsFinal }}
            </span>
          </div>
          <p class="verdict-msg">{{ lawResult.verdictSummary }}</p>
          <p class="verdict-intuition">工程直觉：{{ lawResult.doIntuition }}</p>
        </div>
      </div>

      <div class="lab-footer-bar">
        <p class="footer-note">
          <Check :size="15" />
          <span>GHC 编译器不会替你证明 Monad 定律，但 <code>do</code> 语法重构与代数推理都依赖这三条定律。</span>
        </p>
        <button
          type="button"
          class="btn-ghci"
          @click="sendToGhci(lawResult.ghciCode, `${lawResult.monad} ${lawResult.lawTitle}`)"
        >
          <Terminal :size="14" />
          <span>在 GHCi 中求值等式</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.monad-lab {
  background: var(--bg-surface, #FFFFFF);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  border-radius: var(--radius-lg, 14px);
  box-shadow: var(--shadow-paper, 0 12px 32px -20px rgba(24, 26, 31, 0.16));
  overflow: hidden;
  color: var(--ink-primary, #181A1F);
  font-family: var(--font-sans, system-ui, sans-serif);
}

.mono {
  font-family: var(--font-mono, ui-monospace, monospace);
}

/* Header */
.ml-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.4rem 1.6rem 1.2rem;
  background: var(--bg-elevated, #EFECE5);
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
}

.ml-kicker {
  display: block;
  font-family: var(--font-mono, monospace);
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  color: var(--accent, #1E5A50);
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.ml-title {
  margin: 0;
  font-family: var(--font-display, serif);
  font-size: 1.45rem;
  font-weight: 600;
  color: var(--ink-primary, #181A1F);
  line-height: 1.25;
}

.ml-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.ml-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 0.9rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-secondary, #525866);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s, color 0.2s;
}

.ml-tab-btn:hover {
  border-color: var(--border-strong, rgba(24, 26, 31, 0.22));
  color: var(--ink-primary, #181A1F);
}

.ml-tab-btn.is-active {
  background: var(--accent, #1E5A50);
  border-color: var(--accent, #1E5A50);
  color: #FFFFFF;
}

.ml-panel {
  padding: 1.5rem 1.6rem 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
}

/* Shared Buttons & Controls */
.segmented-group {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--radius-md, 10px);
  background: var(--bg-elevated, #EFECE5);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
}

.segmented-sm .seg-btn {
  padding: 0.35rem 0.65rem;
  font-size: 0.78rem;
}

.seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.85rem;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-secondary, #525866);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s, color 0.18s;
}

.seg-btn.is-active {
  background: var(--bg-surface, #FFFFFF);
  color: var(--accent, #1E5A50);
  box-shadow: 0 1px 3px rgba(24, 26, 31, 0.1);
}

.mono-op {
  font-family: var(--font-mono, monospace);
  font-weight: 700;
}

.btn-primary,
.btn-ghost,
.btn-icon,
.btn-ghci {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  border-radius: var(--radius-sm, 6px);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s, border-color 0.18s, color 0.18s;
}

.btn-primary {
  padding: 0.5rem 0.95rem;
  background: var(--accent, #1E5A50);
  color: #FFFFFF;
  border: 1px solid var(--accent, #1E5A50);
}

.btn-primary:hover {
  background: var(--accent-hover, #16443C);
}

.btn-ghost {
  padding: 0.46rem 0.78rem;
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-primary, #181A1F);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
}

.btn-ghost:hover:not(:disabled) {
  background: var(--bg-elevated, #EFECE5);
}

.btn-ghost:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-sm {
  padding: 0.34rem 0.62rem;
  font-size: 0.78rem;
}

.btn-icon {
  padding: 0.48rem;
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-secondary, #525866);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
}

.btn-icon:hover {
  color: var(--ink-primary, #181A1F);
  background: var(--bg-elevated, #EFECE5);
}

.btn-ghci {
  padding: 0.5rem 0.95rem;
  background: var(--bg-code, #1B1E24);
  color: var(--ink-code, #E6EAF0);
  border: 1px solid var(--bg-code, #1B1E24);
  white-space: nowrap;
}

.btn-ghci:hover {
  background: #282D36;
}

/* Tab 1: Pipeline */
.pipe-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem;
}

.pipe-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.pipe-controls {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 0.95rem 1.1rem;
  background: var(--bg-canvas, #F7F5F0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  border-radius: var(--radius-md, 10px);
}

.control-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.control-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
  min-width: 112px;
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.36rem 0.72rem;
  font-size: 0.8rem;
  border-radius: 6px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-primary, #181A1F);
  cursor: pointer;
  transition: border-color 0.18s, background-color 0.18s, color 0.18s;
}

.chip-btn:hover {
  border-color: var(--accent, #1E5A50);
}

.chip-btn.is-active {
  background: var(--accent-soft, rgba(30, 90, 80, 0.10));
  border-color: var(--accent, #1E5A50);
  color: var(--accent, #1E5A50);
  font-weight: 600;
}

/* Signature Banner */
.sig-banner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.15rem;
  background: var(--bg-code, #1B1E24);
  color: var(--ink-code, #E6EAF0);
  border-radius: var(--radius-md, 10px);
}

.sig-left {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.sig-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.sig-badge {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  background: rgba(30, 90, 80, 0.35);
  color: #9EE0D2;
  letter-spacing: 0.04em;
}

.sig-module {
  font-size: 0.76rem;
  color: #9AA3B2;
}

.sig-code {
  font-family: var(--font-mono, monospace);
  font-size: 0.94rem;
  color: #FFFFFF;
}

.sig-instantiated {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  color: #B6C0CE;
}

.sig-arrow {
  font-size: 0.72rem;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: #D2DAE6;
}

.sig-bindings {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.binding-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.35rem 0.62rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 0.78rem;
}

.binding-var {
  color: #9EE0D2;
  font-weight: 700;
}

.binding-tilde {
  color: #7C8290;
}

.binding-concrete {
  color: #FFFFFF;
  font-weight: 600;
}

.binding-role {
  font-size: 0.7rem;
  color: #9AA3B2;
  margin-left: 0.15rem;
}

/* Pipeline SVG */
.pipe-stage-wrap {
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  border-radius: var(--radius-md, 10px);
  background: var(--bg-canvas, #F7F5F0);
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.pipe-svg {
  width: 100%;
  height: auto;
  display: block;
}

.svg-step-num {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 700;
  fill: #525866;
  letter-spacing: 0.05em;
}

.svg-caption {
  font-size: 11.5px;
  font-weight: 600;
  fill: #525866;
}

.svg-mono-val {
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-weight: 700;
  fill: #181A1F;
}

.svg-mono-sm {
  font-family: var(--font-mono, monospace);
  font-size: 11.5px;
  font-weight: 600;
  fill: #181A1F;
}

.svg-mono-dark {
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 600;
  fill: #E6EAF0;
}

.svg-sub-hint {
  font-size: 10.5px;
  fill: #7C8290;
}

.svg-op-tag {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 600;
  fill: #1E5A50;
}

.svg-error-txt {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 700;
  fill: #A63434;
}

.stage-readout {
  padding: 0.85rem 1rem;
  border-radius: 8px;
  background: var(--bg-surface, #FFFFFF);
  border-left: 3px solid var(--accent, #1E5A50);
  border-top: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.08));
  border-right: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.08));
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.08));
}

.stage-readout.is-warn {
  border-left-color: var(--semantic-warn, #A85722);
  background: var(--semantic-warn-soft, rgba(168, 87, 34, 0.08));
}

.stage-readout.is-error {
  border-left-color: var(--semantic-error, #A63434);
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.08));
}

.stage-readout-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.88rem;
}

.stage-readout-val {
  font-weight: 700;
  color: var(--accent, #1E5A50);
}

.stage-readout-text {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-secondary, #525866);
  line-height: 1.55;
}

/* Footer bar */
.lab-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
}

.footer-note {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.83rem;
  color: var(--ink-secondary, #525866);
  line-height: 1.5;
}

/* Tab 2: Theater */
.theater-switcher {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.7rem;
}

.scenario-pill {
  text-align: left;
  padding: 0.8rem 1rem;
  border-radius: var(--radius-md, 10px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-canvas, #F7F5F0);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  transition: border-color 0.2s, background-color 0.2s;
}

.scenario-pill strong {
  font-size: 0.9rem;
  color: var(--ink-primary, #181A1F);
}

.scenario-pill span {
  font-size: 0.78rem;
  color: var(--ink-secondary, #525866);
}

.scenario-pill.is-active {
  background: var(--accent-soft, rgba(30, 90, 80, 0.10));
  border-color: var(--accent, #1E5A50);
}

.scenario-pill.is-active strong {
  color: var(--accent, #1E5A50);
}

.scenario-body {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.tightrope-grid,
.knight-grid,
.trio-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}

@media (max-width: 960px) {
  .tightrope-grid,
  .knight-grid,
  .trio-grid {
    grid-template-columns: 1fr;
  }
}

.stage-card,
.trace-card {
  background: var(--bg-canvas, #F7F5F0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  border-radius: var(--radius-md, 10px);
  padding: 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.stage-card-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.6rem;
}

.card-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ink-primary, #181A1F);
}

.card-sub {
  margin: 0.2rem 0 0;
  font-size: 0.79rem;
  color: var(--ink-secondary, #525866);
}

.status-badge {
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.26rem 0.62rem;
  border-radius: 6px;
}

.badge-ok {
  background: var(--semantic-ok-soft, rgba(38, 106, 74, 0.12));
  color: var(--semantic-ok, #266A4A);
}

.badge-error {
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.12));
  color: var(--semantic-error, #A63434);
}

.badge-warn {
  background: var(--semantic-warn-soft, rgba(168, 87, 34, 0.12));
  color: var(--semantic-warn, #A85722);
}

.tightrope-svg {
  width: 100%;
  max-height: 240px;
  background: var(--bg-surface, #FFFFFF);
  border-radius: 8px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.08));
}

.tightrope-controls {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.action-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.act-btn {
  padding: 0.42rem 0.72rem;
  font-size: 0.78rem;
  font-weight: 600;
  border-radius: 6px;
  border: 1px solid var(--accent, #1E5A50);
  background: var(--bg-surface, #FFFFFF);
  color: var(--accent, #1E5A50);
  cursor: pointer;
  transition: background-color 0.18s, color 0.18s;
}

.act-btn:hover {
  background: var(--accent, #1E5A50);
  color: #FFFFFF;
}

.act-btn--danger {
  border-color: var(--semantic-error, #A63434);
  color: var(--semantic-error, #A63434);
}

.act-btn--danger:hover {
  background: var(--semantic-error, #A63434);
  color: #FFFFFF;
}

.preset-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.preset-label {
  font-size: 0.76rem;
  color: var(--ink-muted, #7C8290);
  font-weight: 600;
}

.spacer {
  flex: 1;
}

.mini-chip {
  padding: 0.28rem 0.56rem;
  font-size: 0.75rem;
  border-radius: 5px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-secondary, #525866);
  cursor: pointer;
}

.mini-chip:hover {
  border-color: var(--accent, #1E5A50);
  color: var(--accent, #1E5A50);
}

/* Step chain list */
.step-chain {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 310px;
  overflow-y: auto;
}

.step-chain-item {
  padding: 0.6rem 0.75rem;
  border-radius: 7px;
  background: var(--bg-surface, #FFFFFF);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

.step-chain-item.is-hovered {
  border-color: var(--accent, #1E5A50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.08));
}

.step-chain-item.is-fail {
  border-left: 3px solid var(--semantic-error, #A63434);
}

.step-chain-item.is-short {
  opacity: 0.75;
  border-style: dashed;
}

.step-chain-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8rem;
}

.step-idx {
  color: var(--ink-muted, #7C8290);
  font-size: 0.74rem;
}

.step-fn {
  font-family: var(--font-mono, monospace);
  font-weight: 600;
  color: var(--ink-primary, #181A1F);
  flex: 1;
}

.step-res {
  font-weight: 700;
  font-size: 0.78rem;
}

.txt-ok {
  color: var(--semantic-ok, #266A4A);
}

.txt-error {
  color: var(--semantic-error, #A63434);
}

.step-desc {
  margin: 0.3rem 0 0;
  font-size: 0.77rem;
  color: var(--ink-secondary, #525866);
  line-height: 1.45;
}

.tag-short {
  display: inline-block;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.06rem 0.38rem;
  border-radius: 4px;
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.12));
  color: var(--semantic-error, #A63434);
  margin-right: 0.35rem;
}

/* Bidirectional do <-> >>= Desugaring Highlighter */
.desugar-box {
  border-radius: var(--radius-md, 10px);
  overflow: hidden;
  border: 1px solid rgba(24, 26, 31, 0.16);
  background: var(--bg-code, #1B1E24);
  color: var(--ink-code, #E6EAF0);
}

.desugar-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.7rem 1rem;
  background: rgba(255, 255, 255, 0.04);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.desugar-title {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.83rem;
  color: #FFFFFF;
}

.pointfree-tag {
  font-family: var(--font-mono, monospace);
  font-size: 0.75rem;
  color: #9EE0D2;
  background: rgba(30, 90, 80, 0.25);
  padding: 0.2rem 0.55rem;
  border-radius: 5px;
}

.desugar-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

@media (max-width: 820px) {
  .desugar-columns {
    grid-template-columns: 1fr;
  }
}

.code-pane {
  padding: 0.8rem 0.9rem;
}

.code-pane + .code-pane {
  border-left: 1px solid rgba(255, 255, 255, 0.08);
}

@media (max-width: 820px) {
  .code-pane + .code-pane {
    border-left: none;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
}

.code-pane-label {
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: #8E98A8;
  margin-bottom: 0.45rem;
  font-weight: 600;
}

.code-lines {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-family: var(--font-mono, monospace);
  font-size: 0.8rem;
}

.code-static-line {
  padding: 0.22rem 0.5rem;
  color: #8E98A8;
}

.code-sync-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  text-align: left;
  padding: 0.36rem 0.55rem;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: #E6EAF0;
  font-family: inherit;
  font-size: inherit;
  cursor: pointer;
  transition: background-color 0.14s, border-color 0.14s;
}

.code-text {
  white-space: pre-wrap;
  word-break: break-all;
}

.code-sync-line:hover,
.code-sync-line.is-highlighted {
  background: rgba(30, 90, 80, 0.36);
  border-color: #46B29E;
  color: #FFFFFF;
}

.code-sync-line.status-error.is-highlighted {
  background: rgba(166, 52, 52, 0.34);
  border-color: #E07070;
}

.code-sync-line.status-short-circuit {
  color: #8E98A8;
  text-decoration: line-through;
}

.code-state-pill {
  font-size: 0.7rem;
  padding: 0.1rem 0.42rem;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: #B6C0CE;
  white-space: nowrap;
  flex-shrink: 0;
}

.desugar-callout {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 1rem;
  font-size: 0.8rem;
  color: #B9E8DD;
  background: rgba(30, 90, 80, 0.20);
}

/* Knight Chessboard */
.knight-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.chess-svg {
  width: 100%;
  max-width: 390px;
  margin: 0 auto;
  display: block;
}

.board-axis {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  fill: #7C8290;
  font-weight: 600;
}

.board-token {
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-weight: 700;
  fill: #FFFFFF;
}

.board-token-target {
  font-family: var(--font-mono, monospace);
  font-size: 13px;
  font-weight: 700;
  fill: #A85722;
}

.board-step-tag {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 700;
  fill: #FFFFFF;
}

.knight-step-bar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}

.kstep-btn {
  padding: 0.55rem 0.7rem;
  border-radius: 7px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
  background: var(--bg-surface, #FFFFFF);
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.kstep-btn.is-active {
  border-color: var(--accent, #1E5A50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.10));
}

.kstep-num {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-primary, #181A1F);
}

.kstep-meta {
  font-size: 0.74rem;
  color: var(--ink-secondary, #525866);
}

.knight-paths-panel {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.sub-heading {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.path-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-height: 210px;
  overflow-y: auto;
}

.path-chip {
  text-align: left;
  padding: 0.45rem 0.68rem;
  font-size: 0.77rem;
  border-radius: 6px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-primary, #181A1F);
  cursor: pointer;
}

.path-chip.is-active {
  border-color: var(--semantic-warn, #A85722);
  background: var(--semantic-warn-soft, rgba(168, 87, 34, 0.10));
  color: var(--semantic-warn, #A85722);
  font-weight: 700;
}

.empty-hint {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ink-secondary, #525866);
  line-height: 1.5;
}

/* Scenario C: Trio */
.trio-subnav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.form-fields {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.form-fields--2col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.field-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.text-input {
  padding: 0.48rem 0.65rem;
  border-radius: 6px;
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-primary, #181A1F);
  font-size: 0.84rem;
}

.compare-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
}

.compare-box {
  padding: 0.65rem 0.75rem;
  border-radius: 7px;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-surface, #FFFFFF);
}

.box-ok {
  border-color: var(--semantic-ok, #266A4A);
  background: var(--semantic-ok-soft, rgba(38, 106, 74, 0.08));
}

.box-error {
  border-color: var(--semantic-error, #A63434);
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.08));
}

.box-muted {
  background: var(--bg-elevated, #EFECE5);
}

.compare-tag {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.compare-val {
  font-family: var(--font-mono, monospace);
  font-size: 0.78rem;
  word-break: break-all;
}

.writer-result-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 0.9rem;
  background: var(--bg-surface, #FFFFFF);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  border-radius: 8px;
}

.writer-val {
  display: block;
  font-size: 1.4rem;
  color: var(--accent, #1E5A50);
}

/* Stack visual */
.stack-visual {
  display: grid;
  grid-template-columns: 150px 1fr;
  gap: 0.9rem;
  align-items: start;
}

@media (max-width: 560px) {
  .stack-visual {
    grid-template-columns: 1fr;
  }
}

.stack-column {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.stack-col-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.stack-slots {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0.5rem;
  min-height: 112px;
  border-radius: 8px;
  background: var(--bg-surface, #FFFFFF);
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.18));
}

.stack-cell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.38rem 0.6rem;
  border-radius: 5px;
  background: var(--bg-elevated, #EFECE5);
  font-size: 0.85rem;
  font-weight: 700;
}

.stack-cell.is-top {
  background: var(--accent, #1E5A50);
  color: #FFFFFF;
}

.top-tag {
  font-size: 0.64rem;
  letter-spacing: 0.06em;
  opacity: 0.85;
}

.stack-empty {
  font-size: 0.78rem;
  color: var(--ink-muted, #7C8290);
  text-align: center;
  margin: auto 0;
}

.stack-actions {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.mini-code-block {
  margin: 0.4rem 0 0;
  padding: 0.75rem 0.9rem;
  border-radius: 7px;
  background: var(--bg-code, #1B1E24);
  color: var(--ink-code, #E6EAF0);
  font-family: var(--font-mono, monospace);
  font-size: 0.76rem;
  overflow-x: auto;
  line-height: 1.55;
}

/* Tab 3: Laws */
.law-selector-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.7rem;
}

.law-card-btn {
  text-align: left;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md, 10px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-canvas, #F7F5F0);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.law-card-btn.is-active {
  border-color: var(--accent, #1E5A50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.10));
}

.law-num {
  font-family: var(--font-mono, monospace);
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--accent, #1E5A50);
}

.law-card-btn strong {
  font-size: 0.9rem;
  color: var(--ink-primary, #181A1F);
}

.law-card-btn code {
  font-size: 0.76rem;
  color: var(--ink-secondary, #525866);
}

.law-controls {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md, 10px);
  background: var(--bg-canvas, #F7F5F0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
}

.law-action-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.55rem;
  border-top: 1px dashed var(--border-subtle, rgba(24, 26, 31, 0.14));
}

.broken-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.48rem 0.85rem;
  border-radius: 6px;
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  background: var(--bg-surface, #FFFFFF);
  color: var(--ink-secondary, #525866);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.broken-toggle.is-broken {
  border-color: var(--semantic-error, #A63434);
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.12));
  color: var(--semantic-error, #A63434);
}

.broken-banner {
  padding: 0.85rem 1rem;
  border-radius: 8px;
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.09));
  border: 1px solid var(--semantic-error, #A63434);
  color: var(--ink-primary, #181A1F);
}

.broken-banner-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  color: var(--semantic-error, #A63434);
  font-size: 0.84rem;
  margin-bottom: 0.35rem;
}

.broken-banner p {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-secondary, #525866);
}

.law-eval-board {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 54px minmax(0, 1fr);
  gap: 0.7rem;
  align-items: stretch;
}

@media (max-width: 840px) {
  .law-eval-board {
    grid-template-columns: 1fr;
  }
}

.eval-col {
  background: var(--bg-canvas, #F7F5F0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  border-radius: var(--radius-md, 10px);
  padding: 0.95rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.eval-col-head {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
}

.eval-side-tag {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--ink-muted, #7C8290);
  letter-spacing: 0.05em;
}

.eval-formula {
  font-family: var(--font-mono, monospace);
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-primary, #181A1F);
}

.eval-step-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.eval-step-item {
  padding: 0.62rem 0.75rem;
  border-radius: 7px;
  background: var(--bg-surface, #FFFFFF);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.10));
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.eval-step-item.is-final {
  border-color: var(--accent, #1E5A50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.08));
}

.eval-step-badge {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--accent, #1E5A50);
}

.eval-step-expr {
  font-family: var(--font-mono, monospace);
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-primary, #181A1F);
  word-break: break-all;
}

.eval-step-note {
  font-size: 0.76rem;
  color: var(--ink-secondary, #525866);
}

.eval-divider {
  display: flex;
  align-items: center;
  justify-content: center;
}

.eq-symbol {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1rem;
  font-weight: 700;
}

.eq-ok {
  background: var(--semantic-ok-soft, rgba(38, 106, 74, 0.14));
  color: var(--semantic-ok, #266A4A);
  border: 1.5px solid var(--semantic-ok, #266A4A);
}

.eq-fail {
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.14));
  color: var(--semantic-error, #A63434);
  border: 1.5px solid var(--semantic-error, #A63434);
}

.law-verdict-banner {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  padding: 1rem 1.15rem;
  border-radius: var(--radius-md, 10px);
  border: 1.5px solid transparent;
}

.verdict-ok {
  background: var(--semantic-ok-soft, rgba(38, 106, 74, 0.10));
  border-color: var(--semantic-ok, #266A4A);
}

.verdict-fail {
  background: var(--semantic-error-soft, rgba(166, 52, 52, 0.10));
  border-color: var(--semantic-error, #A63434);
}

.verdict-icon {
  margin-top: 2px;
  flex-shrink: 0;
}

.verdict-ok .verdict-icon {
  color: var(--semantic-ok, #266A4A);
}

.verdict-fail .verdict-icon {
  color: var(--semantic-error, #A63434);
}

.verdict-copy {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  flex: 1;
}

.verdict-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.verdict-compare {
  font-size: 0.82rem;
  font-weight: 700;
}

.verdict-msg,
.verdict-intuition {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-secondary, #525866);
  line-height: 1.5;
}

.verdict-intuition {
  color: var(--ink-primary, #181A1F);
}
</style>
