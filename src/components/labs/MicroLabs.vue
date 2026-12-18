<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { gsap } from 'gsap';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  CheckCircle2,
  ChevronsUp,
  Code2,
  Compass,
  Edit3,
  GitBranch,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-vue-next';
import {
  CURRYING_PRESETS,
  NON_STRICT_SCENARIOS,
  createInitialFibState,
  createInitialFilterState,
  createInitialListZipper,
  createInitialPrimesState,
  createInitialTreeZipper,
  demandNextEven,
  demandNextFib,
  demandNextPrime,
  evaluateCurrying,
  formatCrumbHaskell,
  formatTreeHaskell,
  formatType,
  generateListZipperGhci,
  generateTreeZipperGhci,
  layoutTreeZipper,
  listDeleteAtFocus,
  listGoBack,
  listGoForward,
  listInsertAtFocus,
  listModifyHead,
  listRewindAll,
  pickConflictingDemoArg,
  stepFilterSingleThunk,
  treeGoLeft,
  treeGoRight,
  treeGoUp,
  treeModifyFocus,
  treeTopMost,
  type CurryingPreset,
  type LazyFibState,
  type LazyFilterState,
  type LazyPresetId,
  type LazyPrimesState,
  type ListZipperState,
  type TreeZipperState,
  type TypedArg,
} from '../../engine/microSimulators';

export type MicroLabTab = 'currying' | 'lazy' | 'zipper';

const props = withDefaults(
  defineProps<{
    initialTab?: MicroLabTab;
  }>(),
  {
    initialTab: 'currying',
  }
);

const emit = defineEmits<{
  'load-ghci': [code: string, label?: string];
}>();

const rootRef = ref<HTMLElement | null>(null);
let mm: gsap.MatchMedia | null = null;
const prefersReducedMotion = ref(false);

const activeTab = ref<MicroLabTab>(props.initialTab);

watch(
  () => props.initialTab,
  (val) => {
    if (val) activeTab.value = val;
  }
);

function animateScoped(fn: () => void) {
  if (!rootRef.value || prefersReducedMotion.value) return;
  gsap.context(fn, rootRef.value);
}

onMounted(() => {
  if (!rootRef.value) return;
  mm = gsap.matchMedia();
  mm.add(
    {
      reduceMotion: '(prefers-reduced-motion: reduce)',
      normalMotion: '(prefers-reduced-motion: no-preference)',
    },
    (context) => {
      const reduced = Boolean(context.conditions?.reduceMotion);
      prefersReducedMotion.value = reduced;
      if (!reduced && rootRef.value) {
        gsap.from('.ml-stage-card', {
          autoAlpha: 0,
          y: 12,
          duration: 0.42,
          ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        });
      }
    },
    rootRef.value
  );
});

onUnmounted(() => {
  mm?.revert();
  mm = null;
});

watch(activeTab, async () => {
  await nextTick();
  animateScoped(() => {
    gsap.from('.ml-panel-active', {
      autoAlpha: 0,
      y: 10,
      duration: 0.32,
      ease: 'power2.out',
      clearProps: 'transform,opacity,visibility',
    });
  });
});

// ============================================================================
// MICRO-LAB 1: CURRYING & HINDLEY-MILNER TYPE INFERENCE
// ============================================================================

const selectedPresetId = ref<string>(CURRYING_PRESETS[0].id);
const appliedArgs = ref<TypedArg[]>([]);
const errorAttemptArg = ref<TypedArg | null>(null);
const showExplicitParens = ref<boolean>(true);

const activeCurryingPreset = computed<CurryingPreset>(
  () => CURRYING_PRESETS.find((p) => p.id === selectedPresetId.value) ?? CURRYING_PRESETS[0]
);

const curryingState = computed(() =>
  evaluateCurrying(activeCurryingPreset.value, appliedArgs.value, errorAttemptArg.value)
);

const activeSlotIndex = computed(() => curryingState.value.appliedArgs.length);

const availableSlotOptions = computed<TypedArg[]>(() => {
  const idx = activeSlotIndex.value;
  if (idx >= activeCurryingPreset.value.slotOptions.length) return [];
  return activeCurryingPreset.value.slotOptions[idx];
});

function selectCurryingPreset(presetId: string) {
  selectedPresetId.value = presetId;
  errorAttemptArg.value = null;
  const preset = CURRYING_PRESETS.find((p) => p.id === presetId);
  if (preset?.preApplied) {
    appliedArgs.value = [preset.preApplied.arg];
  } else {
    appliedArgs.value = [];
  }
  nextTick(() => {
    animateScoped(() => {
      gsap.from('.ml-peel-stage', {
        autoAlpha: 0,
        y: 8,
        duration: 0.28,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      });
    });
  });
}

function applyCurryingArg(arg: TypedArg) {
  errorAttemptArg.value = null;
  const test = evaluateCurrying(activeCurryingPreset.value, [...appliedArgs.value, arg], null);
  if (test.error) {
    errorAttemptArg.value = arg;
    nextTick(() => {
      animateScoped(() => {
        gsap.fromTo(
          '.ml-hm-error',
          { x: -6 },
          { x: 0, duration: 0.35, ease: 'elastic.out(1, 0.35)', clearProps: 'transform' }
        );
      });
    });
    return;
  }
  appliedArgs.value = [...appliedArgs.value, arg];
  nextTick(() => {
    animateScoped(() => {
      gsap.from('.ml-peeled-pill:last-child', {
        scale: 0.88,
        autoAlpha: 0,
        x: -10,
        duration: 0.32,
        ease: 'back.out(1.6)',
        clearProps: 'transform,opacity,visibility',
      });
      gsap.from('.ml-remaining-sig', {
        y: 5,
        autoAlpha: 0.4,
        duration: 0.28,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      });
    });
  });
}

function triggerTypeErrorDemo() {
  if (curryingState.value.isSaturated) {
    // Undo last arg first so we can demonstrate an error on the last slot
    appliedArgs.value = appliedArgs.value.slice(0, -1);
  }
  const stateNow = evaluateCurrying(activeCurryingPreset.value, appliedArgs.value, null);
  const badArg = pickConflictingDemoArg(activeCurryingPreset.value, stateNow);
  errorAttemptArg.value = badArg;
  nextTick(() => {
    animateScoped(() => {
      gsap.fromTo(
        '.ml-hm-error',
        { x: -7 },
        { x: 0, duration: 0.38, ease: 'elastic.out(1, 0.35)', clearProps: 'transform' }
      );
    });
  });
}

function undoCurryingArg() {
  if (errorAttemptArg.value) {
    errorAttemptArg.value = null;
    return;
  }
  const minLen = activeCurryingPreset.value.preApplied ? 0 : 0;
  if (appliedArgs.value.length > minLen) {
    appliedArgs.value = appliedArgs.value.slice(0, -1);
  }
}

function resetCurrying() {
  errorAttemptArg.value = null;
  if (activeCurryingPreset.value.preApplied) {
    appliedArgs.value = [activeCurryingPreset.value.preApplied.arg];
  } else {
    appliedArgs.value = [];
  }
}

function sendCurryingToGhci(typeOnly = false) {
  const st = curryingState.value;
  if (st.error && errorAttemptArg.value) {
    const brokenExpr = `${st.fullExpr} ${errorAttemptArg.value.expr}`;
    emit('load-ghci', brokenExpr, `验证类型错误: ${brokenExpr}`);
    return;
  }
  if (typeOnly || !st.isSaturated) {
    emit('load-ghci', `:t ${st.fullExpr}`, `查看类型 :t ${st.fullExpr}`);
  } else {
    emit('load-ghci', st.fullExpr, `运行柯里化表达式: ${st.fullExpr}`);
  }
}

// ============================================================================
// MICRO-LAB 2: LAZY EVALUATION & INFINITE LISTS
// ============================================================================

const activeLazyPreset = ref<LazyPresetId>('filter-even');

// 2A. filter even [1..]
const filterState = ref<LazyFilterState>(createInitialFilterState());
const filterTargetN = ref<number>(4);

function runFilterSingleStep() {
  if (filterState.value.sourceEvaluated.length >= 24) return;
  filterState.value = stepFilterSingleThunk(filterState.value);
  animateLazyPop();
}

function runFilterDemandEven() {
  if (filterState.value.outputStream.length >= 12) return;
  filterState.value = demandNextEven(filterState.value);
  animateLazyPop();
}

function resetFilterState() {
  filterState.value = createInitialFilterState();
}

// 2B. fibs
const fibState = ref<LazyFibState>(createInitialFibState());

function runDemandFib() {
  if (fibState.value.cells.length >= 12) return;
  fibState.value = demandNextFib(fibState.value);
  animateLazyPop();
}

function resetFibState() {
  fibState.value = createInitialFibState();
}

// 2C. primes sieve
const primesState = ref<LazyPrimesState>(createInitialPrimesState());

function runDemandPrime() {
  if (primesState.value.primes.length >= 10) return;
  primesState.value = demandNextPrime(primesState.value);
  animateLazyPop();
}

function resetPrimesState() {
  primesState.value = createInitialPrimesState();
}

// 2D. non-strict vs bottom
const selectedNonStrictId = ref<'head-map' | 'const-div0' | 'take-div0'>('const-div0');
const nonStrictStepIdx = ref<number>(0);

const activeNonStrictScenario = computed(
  () =>
    NON_STRICT_SCENARIOS.find((s) => s.id === selectedNonStrictId.value) ??
    NON_STRICT_SCENARIOS[0]
);

const activeNonStrictStep = computed(
  () => activeNonStrictScenario.value.steps[nonStrictStepIdx.value] ?? activeNonStrictScenario.value.steps[0]
);

function selectNonStrictScenario(id: 'head-map' | 'const-div0' | 'take-div0') {
  selectedNonStrictId.value = id;
  nonStrictStepIdx.value = 0;
  animateLazyPop();
}

function stepNonStrictNext() {
  const maxStep = activeNonStrictScenario.value.steps.length - 1;
  if (nonStrictStepIdx.value < maxStep) {
    nonStrictStepIdx.value += 1;
    animateLazyPop();
  }
}

function resetNonStrict() {
  nonStrictStepIdx.value = 0;
}

function animateLazyPop() {
  nextTick(() => {
    animateScoped(() => {
      gsap.from('.ml-whnf-latest', {
        scale: 0.82,
        autoAlpha: 0,
        duration: 0.34,
        ease: 'back.out(1.6)',
        clearProps: 'transform,opacity,visibility',
      });
    });
  });
}

function sendLazyToGhci() {
  if (activeLazyPreset.value === 'filter-even') {
    const n = Math.max(filterState.value.outputStream.length, filterTargetN.value);
    emit('load-ghci', `take ${n} (filter even [1..])`, `惰性筛选前 ${n} 个偶数`);
  } else if (activeLazyPreset.value === 'fibs') {
    const k = fibState.value.cells.length;
    emit(
      'load-ghci',
      `let fibs = 0 : 1 : zipWith (+) fibs (tail fibs) in take ${k} fibs`,
      `惰性斐波那契数列前 ${k} 项`
    );
  } else if (activeLazyPreset.value === 'primes') {
    const k = Math.max(primesState.value.primes.length, 6);
    emit(
      'load-ghci',
      `let sieve (p:xs) = p : sieve [x | x <- xs, x \`mod\` p /= 0] in take ${k} (sieve [2..])`,
      `埃拉托斯特尼筛法前 ${k} 个素数`
    );
  } else {
    emit(
      'load-ghci',
      activeNonStrictScenario.value.ghciCode,
      `非严格求值验证: ${activeNonStrictScenario.value.title}`
    );
  }
}

// ============================================================================
// MICRO-LAB 3: ZIPPER DATA STRUCTURES (TREE & LIST)
// ============================================================================

const zipperMode = ref<'tree' | 'list'>('tree');

// 3A. Binary Tree Zipper
const treeZipper = ref<TreeZipperState>(createInitialTreeZipper());
const treeModifyInput = ref<string>('Z');

const treeLayout = computed(() => layoutTreeZipper(treeZipper.value));

const treeFocusHaskell = computed(() => formatTreeHaskell(treeZipper.value.focus, 2));
const treeCrumbsHaskell = computed(() =>
  treeZipper.value.breadcrumbs.map((c) => formatCrumbHaskell(c))
);

function animateTreeZipperFocus() {
  nextTick(() => {
    animateScoped(() => {
      gsap.from('.ml-tree-halo', {
        scale: 0.94,
        autoAlpha: 0.4,
        transformOrigin: 'center center',
        duration: 0.3,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      });
      gsap.from('.ml-crumb-card:first-child', {
        y: -8,
        autoAlpha: 0,
        duration: 0.28,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      });
    });
  });
}

function handleTreeLeft() {
  treeZipper.value = treeGoLeft(treeZipper.value);
  animateTreeZipperFocus();
}

function handleTreeRight() {
  treeZipper.value = treeGoRight(treeZipper.value);
  animateTreeZipperFocus();
}

function handleTreeUp() {
  treeZipper.value = treeGoUp(treeZipper.value);
  animateTreeZipperFocus();
}

function sanitizeTreeModifyInput() {
  const chars = Array.from(treeModifyInput.value.trim());
  treeModifyInput.value = chars[0] ?? '';
}

function handleTreeModify(customVal?: string) {
  const raw = customVal ?? treeModifyInput.value;
  const cleanChar = Array.from(raw.trim())[0] ?? 'X';
  if (customVal === undefined) {
    treeModifyInput.value = cleanChar;
  }
  treeZipper.value = treeModifyFocus(treeZipper.value, cleanChar);
  animateTreeZipperFocus();
}

function handleTreeTopMost() {
  treeZipper.value = treeTopMost(treeZipper.value);
  animateTreeZipperFocus();
}

function handleTreeReset() {
  treeZipper.value = createInitialTreeZipper();
  animateTreeZipperFocus();
}

// 3B. List Zipper
const listZipper = ref<ListZipperState>(createInitialListZipper());
const listValueInput = ref<number>(99);

function animateListZipper() {
  nextTick(() => {
    animateScoped(() => {
      gsap.from('.ml-list-focus-head', {
        scale: 0.86,
        duration: 0.28,
        ease: 'back.out(1.6)',
        clearProps: 'transform',
      });
    });
  });
}

function handleListForward() {
  listZipper.value = listGoForward(listZipper.value);
  animateListZipper();
}

function handleListBack() {
  listZipper.value = listGoBack(listZipper.value);
  animateListZipper();
}

function handleListModify() {
  const num = Number.isFinite(listValueInput.value) ? Math.trunc(listValueInput.value) : 99;
  listZipper.value = listModifyHead(listZipper.value, num);
  animateListZipper();
}

function handleListInsert() {
  const num = Number.isFinite(listValueInput.value) ? Math.trunc(listValueInput.value) : 99;
  listZipper.value = listInsertAtFocus(listZipper.value, num);
  animateListZipper();
}

function handleListDelete() {
  listZipper.value = listDeleteAtFocus(listZipper.value);
  animateListZipper();
}

function handleListRewind() {
  listZipper.value = listRewindAll(listZipper.value);
  animateListZipper();
}

function handleListReset() {
  listZipper.value = createInitialListZipper();
  animateListZipper();
}

function sendZipperToGhci() {
  if (zipperMode.value === 'tree') {
    const code = generateTreeZipperGhci(treeZipper.value.moveHistory);
    emit('load-ghci', code, '运行二叉树 Zipper 操作链');
  } else {
    const code = generateListZipperGhci(listZipper.value.moveHistory);
    emit('load-ghci', code, '运行列表 Zipper 操作链');
  }
}

const fibSvgWidth = computed(() => Math.max(540, fibState.value.cells.length * 68 + 140));
</script>

<template>
  <section ref="rootRef" class="ml-root" aria-label="Haskell 核心概念交互微实验">
    <!-- Section Header & Tab Switcher -->
    <div class="ml-header">
      <div class="ml-header-copy">
        <span class="ml-eyebrow">
          <Sparkles :size="14" />
          <span>CORE MICRO-LABS</span>
        </span>
        <h3 class="ml-title">核心概念交互微实验室</h3>
        <p class="ml-subtitle">
          从 Hindley-Milner 类型合一、惰性按需展开到纯函数式 Zipper 结构共享，以可视化推演直击 Haskell 底层机制。
        </p>
      </div>

      <div class="ml-tabs" role="tablist" aria-label="微实验切换">
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'currying'"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'currying' }"
          @click="activeTab = 'currying'"
        >
          <Code2 :size="15" />
          <span>柯里化与类型推导</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'lazy'"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'lazy' }"
          @click="activeTab = 'lazy'"
        >
          <Zap :size="15" />
          <span>惰性求值与无限流</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'zipper'"
          class="ml-tab-btn"
          :class="{ 'is-active': activeTab === 'zipper' }"
          @click="activeTab = 'zipper'"
        >
          <GitBranch :size="15" />
          <span>Zipper 与 Breadcrumbs</span>
        </button>
      </div>
    </div>

    <!-- ================================================================== -->
    <!-- MICRO-LAB 1: CURRYING & HINDLEY-MILNER TYPE INFERENCE              -->
    <!-- ================================================================== -->
    <div v-if="activeTab === 'currying'" class="ml-stage-card ml-panel-active" role="tabpanel">
      <!-- Top Preset Selector Bar -->
      <div class="ml-toolbar">
        <div class="ml-preset-pills">
          <button
            v-for="preset in CURRYING_PRESETS"
            :key="preset.id"
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': preset.id === selectedPresetId }"
            @click="selectCurryingPreset(preset.id)"
          >
            <code>{{ preset.name }}</code>
          </button>
        </div>

        <div class="ml-toolbar-actions">
          <label class="ml-toggle-label">
            <input v-model="showExplicitParens" type="checkbox" />
            <span>显式右结合括号</span>
          </label>
          <button type="button" class="ml-btn-ghost" @click="undoCurryingArg" :disabled="appliedArgs.length === 0 && !errorAttemptArg">
            <Undo2 :size="14" />
            <span>撤回一步</span>
          </button>
          <button type="button" class="ml-btn-ghost" @click="resetCurrying">
            <RotateCcw :size="14" />
            <span>重置</span>
          </button>
          <button type="button" class="ml-btn-accent" @click="sendCurryingToGhci(false)">
            <Terminal :size="14" />
            <span>{{ curryingState.isSaturated ? '在 GHCi 中运行' : '在 GHCi 查看 :t' }}</span>
          </button>
        </div>
      </div>

      <!-- Asymmetric 2-Column Editorial Workspace -->
      <div class="ml-currying-grid">
        <!-- Left Main Stage: Arrow Peeling & Argument Feeder -->
        <div class="ml-currying-main">
          <div class="ml-code-banner ml-peel-stage">
            <div class="ml-banner-row">
              <span class="ml-banner-tag">原始签名</span>
              <code class="ml-sig-mono">{{ activeCurryingPreset.displaySignature }}</code>
            </div>

            <div class="ml-peel-flow">
              <div class="ml-peel-origin">
                <span class="ml-fn-chip">{{ activeCurryingPreset.baseExpr }}</span>
                <template v-for="(arg, idx) in curryingState.appliedArgs" :key="arg.id + '-' + idx">
                  <span class="ml-peeled-pill">
                    <span class="ml-peel-arg">{{ arg.expr }}</span>
                    <span class="ml-peel-type">:: {{ formatType(arg.type) }}</span>
                  </span>
                </template>
                <span v-if="errorAttemptArg" class="ml-peeled-pill is-error">
                  <span class="ml-peel-arg">{{ errorAttemptArg.expr }}</span>
                  <span class="ml-peel-type">:: {{ formatType(errorAttemptArg.type) }}</span>
                </span>
              </div>

              <div class="ml-peel-arrow-divider">
                <ArrowDown :size="16" />
                <span v-if="curryingState.appliedArgs.length === 0">等待传入第 1 个实参以剥离最左箭头</span>
                <span v-else-if="!curryingState.isSaturated">
                  已剥离 {{ curryingState.appliedArgs.length }} 层参数，得到部分应用函数 (Partially Applied Function)
                </span>
                <span v-else>所有参数已饱和 (Saturated)，可立即求值</span>
              </div>

              <div class="ml-remaining-sig">
                <div class="ml-remaining-expr">
                  <span class="ml-expr-label">当前表达式</span>
                  <code>{{ curryingState.fullExpr }}</code>
                </div>
                <div class="ml-remaining-type">
                  <span class="ml-expr-label">推导类型</span>
                  <code class="ml-type-highlight">
                    {{
                      showExplicitParens
                        ? curryingState.currentTypeExplicitParens
                        : curryingState.currentTypeFormatted
                    }}
                  </code>
                </div>
              </div>
            </div>

            <!-- Saturated Evaluation Result -->
            <div v-if="curryingState.isSaturated && curryingState.evaluatedValue !== null" class="ml-eval-result">
              <CheckCircle2 :size="16" />
              <span class="ml-eval-label">求值结果</span>
              <code class="ml-eval-val">{{ curryingState.evaluatedValue }}</code>
              <button type="button" class="ml-mini-ghci" @click="sendCurryingToGhci(true)">
                :t 验证类型
              </button>
            </div>

            <!-- Compile-Time HM Type Error Diagnosis -->
            <div v-if="curryingState.error" class="ml-hm-error" role="alert">
              <div class="ml-hm-error-head">
                <AlertTriangle :size="16" />
                <strong>{{ curryingState.error.headline }}</strong>
              </div>
              <p class="ml-hm-error-detail">{{ curryingState.error.detail }}</p>
              <pre class="ml-ghc-diagnostic">{{ curryingState.error.ghcMessage }}</pre>
            </div>
          </div>

          <!-- Interactive Argument Slot Feeder -->
          <div class="ml-feeder-box">
            <div class="ml-feeder-header">
              <div>
                <h4 class="ml-box-title">
                  <template v-if="!curryingState.isSaturated">
                    传入第 {{ activeSlotIndex + 1 }} 个实参：{{ activeCurryingPreset.paramLabels[activeSlotIndex] }}
                  </template>
                  <template v-else>
                    参数槽位已全部饱和（可撤回或重置继续试玩）
                  </template>
                </h4>
                <p v-if="!curryingState.isSaturated" class="ml-box-hint">
                  当前期望形参类型：
                  <code class="ml-inline-code">
                    {{ formatType(curryingState.remainingParams[0]) }}
                  </code>
                </p>
              </div>

              <button
                type="button"
                class="ml-btn-danger-outline"
                @click="triggerTypeErrorDemo"
              >
                <Ban :size="14" />
                <span>类型错误示范</span>
              </button>
            </div>

            <div v-if="!curryingState.isSaturated" class="ml-arg-grid">
              <button
                v-for="opt in availableSlotOptions"
                :key="opt.id"
                type="button"
                class="ml-arg-card"
                @click="applyCurryingArg(opt)"
              >
                <code class="ml-arg-expr">{{ opt.expr }}</code>
                <span class="ml-arg-type">:: {{ formatType(opt.type) }}</span>
                <span class="ml-arg-desc">{{ opt.description }}</span>
              </button>
            </div>

            <p class="ml-note-strip">{{ activeCurryingPreset.explanation }}</p>
          </div>
        </div>

        <!-- Right Sidebar: Live Unification Table & Constraints -->
        <aside class="ml-currying-aside">
          <div class="ml-aside-card">
            <h4 class="ml-aside-title">
              <Layers :size="15" />
              <span>Hindley-Milner 类型合一表</span>
            </h4>

            <div v-if="Object.keys(curryingState.substitution).length === 0" class="ml-empty-table">
              尚未绑定类型变量。传入首个实参后，系统将实时求解类型变量置换 (Substitution)。
            </div>

            <div v-else class="ml-unify-list">
              <div
                v-for="(boundType, varName) in curryingState.substitution"
                :key="varName"
                class="ml-unify-row"
              >
                <code class="ml-tvar">{{ varName }}</code>
                <span class="ml-assign-op">:=</span>
                <code class="ml-tbound">{{ formatType(boundType) }}</code>
              </div>
            </div>

            <!-- Typeclass Constraints -->
            <div v-if="curryingState.resolvedConstraints.length > 0" class="ml-constraints-block">
              <h5 class="ml-sub-heading">Typeclass 约束求解</h5>
              <div
                v-for="c in curryingState.resolvedConstraints"
                :key="c.cls + c.originalVar"
                class="ml-constraint-pill"
                :class="`is-${c.status}`"
              >
                <code>{{ c.cls }} {{ c.resolvedType }}</code>
                <span class="ml-constraint-status">
                  {{
                    c.status === 'satisfied'
                      ? '实例满足'
                      : c.status === 'pending'
                        ? '待特化'
                        : '缺少实例'
                  }}
                </span>
              </div>
            </div>

            <!-- Unification Trace Log -->
            <div v-if="curryingState.unificationHistory.length > 0" class="ml-trace-block">
              <h5 class="ml-sub-heading">推导步骤记录</h5>
              <ol class="ml-trace-ol">
                <li v-for="(step, idx) in curryingState.unificationHistory" :key="idx">
                  <code>{{ step.typeVar }} := {{ step.boundTo }}</code>
                  <span>{{ step.reason }}</span>
                </li>
              </ol>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- ================================================================== -->
    <!-- MICRO-LAB 2: LAZY EVALUATION & INFINITE LISTS                      -->
    <!-- ================================================================== -->
    <div v-if="activeTab === 'lazy'" class="ml-stage-card ml-panel-active" role="tabpanel">
      <div class="ml-toolbar">
        <div class="ml-preset-pills">
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': activeLazyPreset === 'filter-even' }"
            @click="activeLazyPreset = 'filter-even'"
          >
            <code>take n (filter even [1..])</code>
          </button>
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': activeLazyPreset === 'fibs' }"
            @click="activeLazyPreset = 'fibs'"
          >
            <code>fibs 共递归流</code>
          </button>
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': activeLazyPreset === 'primes' }"
            @click="activeLazyPreset = 'primes'"
          >
            <code>primes 埃氏筛</code>
          </button>
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': activeLazyPreset === 'non-strict' }"
            @click="activeLazyPreset = 'non-strict'"
          >
            <code>跳过 ⊥ (Bottom)</code>
          </button>
        </div>

        <div class="ml-toolbar-actions">
          <div class="ml-legend-inline">
            <span class="ml-legend-dot is-whnf">WHNF 已求值</span>
            <span class="ml-legend-dot is-thunk">Thunk 未展开</span>
          </div>
          <button type="button" class="ml-btn-accent" @click="sendLazyToGhci">
            <Terminal :size="14" />
            <span>在 GHCi 中运行</span>
          </button>
        </div>
      </div>

      <!-- 2A. take n (filter even [1..]) -->
      <div v-if="activeLazyPreset === 'filter-even'" class="ml-lazy-body">
        <div class="ml-lazy-controls">
          <button type="button" class="ml-btn-primary" @click="runFilterDemandEven" :disabled="filterState.outputStream.length >= 12">
            <Play :size="14" />
            <span>需求下一个偶数 (Force WHNF)</span>
          </button>
          <button type="button" class="ml-btn-secondary" @click="runFilterSingleStep" :disabled="filterState.sourceEvaluated.length >= 24">
            <ArrowRight :size="14" />
            <span>单步强制 1 个源 Thunk</span>
          </button>
          <button type="button" class="ml-btn-ghost" @click="resetFilterState">
            <RotateCcw :size="14" />
            <span>重置流</span>
          </button>

          <div class="ml-stat-chips">
            <span class="ml-stat-chip">已强制源节点: <strong>{{ filterState.thunksForced }}</strong></span>
            <span class="ml-stat-chip">已产出偶数: <strong>{{ filterState.outputStream.length }}</strong></span>
          </div>
        </div>

        <div class="ml-stream-lanes">
          <!-- Source stream [1..] -->
          <div class="ml-lane">
            <div class="ml-lane-label">
              <span>源无限列表</span>
              <code>[1..]</code>
            </div>
            <div class="ml-cell-track">
              <div
                v-for="(cell, idx) in filterState.sourceEvaluated"
                :key="cell.value"
                class="ml-cell"
                :class="[
                  cell.status === 'kept' ? 'is-whnf' : 'is-discarded',
                  idx === filterState.sourceEvaluated.length - 1 ? 'ml-whnf-latest' : '',
                ]"
              >
                <span class="ml-cell-val">{{ cell.value }}</span>
                <span class="ml-cell-tag">{{ cell.status === 'kept' ? 'even' : '丢弃' }}</span>
              </div>
              <div class="ml-cell is-thunk">
                <span class="ml-thunk-label">&lt;thunk: [{{ filterState.nextNatural }}..]&gt;</span>
              </div>
            </div>
          </div>

          <!-- Output stream -->
          <div class="ml-lane">
            <div class="ml-lane-label">
              <span>消费输出流</span>
              <code>filter even [1..]</code>
            </div>
            <div class="ml-cell-track">
              <div
                v-for="(val, idx) in filterState.outputStream"
                :key="val"
                class="ml-cell is-whnf is-output"
                :class="idx === filterState.outputStream.length - 1 ? 'ml-whnf-latest' : ''"
              >
                <span class="ml-cell-val">{{ val }}</span>
                <span class="ml-cell-tag">WHNF</span>
              </div>
              <div class="ml-cell is-thunk">
                <span class="ml-thunk-label">&lt;thunk: filter even [{{ filterState.nextNatural }}..]&gt;</span>
              </div>
            </div>
          </div>
        </div>

        <div class="ml-step-explain">
          <Compass :size="15" />
          <span>{{ filterState.lastStepNote }}</span>
        </div>
      </div>

      <!-- 2B. fibs corecursive graph -->
      <div v-else-if="activeLazyPreset === 'fibs'" class="ml-lazy-body">
        <div class="ml-lazy-controls">
          <button type="button" class="ml-btn-primary" @click="runDemandFib" :disabled="fibState.cells.length >= 12">
            <Play :size="14" />
            <span>需求下一项 fibs !! {{ fibState.cells.length }}</span>
          </button>
          <button type="button" class="ml-btn-ghost" @click="resetFibState">
            <RotateCcw :size="14" />
            <span>重置</span>
          </button>
          <code class="ml-inline-def">fibs = 0 : 1 : zipWith (+) fibs (tail fibs)</code>
        </div>

        <!-- SVG Corecursion Dependency Graph -->
        <div class="ml-svg-scroll">
          <svg :viewBox="`0 0 ${fibSvgWidth} 186`" class="ml-fib-svg" role="img" aria-label="斐波那契共递归依赖图">
            <defs>
              <marker id="ml-arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent, #1E5A50)" />
              </marker>
              <marker id="ml-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted, #7C8290)" />
              </marker>
            </defs>

            <!-- Dependency arcs from fib[i-2] and fib[i-1] into fib[i] -->
            <g v-for="cell in fibState.cells" :key="'arc-' + cell.index">
              <template v-if="cell.deps">
                <path
                  :d="`M ${42 + cell.deps[0] * 66} 88 Q ${(42 + cell.deps[0] * 66 + 42 + cell.index * 66) / 2} 14 ${42 + cell.index * 66 - 6} 84`"
                  fill="none"
                  :stroke="fibState.lastComputedIndex === cell.index ? 'var(--accent, #1E5A50)' : 'rgba(24, 26, 31, 0.18)'"
                  :stroke-width="fibState.lastComputedIndex === cell.index ? 2.2 : 1.2"
                  :marker-end="fibState.lastComputedIndex === cell.index ? 'url(#ml-arrow-accent)' : 'url(#ml-arrow-muted)'"
                />
                <path
                  :d="`M ${42 + cell.deps[1] * 66} 88 Q ${(42 + cell.deps[1] * 66 + 42 + cell.index * 66) / 2} 44 ${42 + cell.index * 66 - 2} 84`"
                  fill="none"
                  :stroke="fibState.lastComputedIndex === cell.index ? 'var(--semantic-info, #2D5A88)' : 'rgba(24, 26, 31, 0.16)'"
                  :stroke-width="fibState.lastComputedIndex === cell.index ? 2.2 : 1.2"
                  :marker-end="fibState.lastComputedIndex === cell.index ? 'url(#ml-arrow-accent)' : 'url(#ml-arrow-muted)'"
                />
              </template>
            </g>

            <!-- WHNF Fib Nodes -->
            <g
              v-for="cell in fibState.cells"
              :key="'node-' + cell.index"
              :class="{ 'ml-whnf-latest': fibState.lastComputedIndex === cell.index }"
            >
              <rect
                :x="16 + cell.index * 66"
                y="90"
                width="52"
                height="48"
                rx="8"
                :fill="
                  fibState.lastComputedIndex === cell.index
                    ? 'var(--accent, #1E5A50)'
                    : fibState.lastComputedIndex !== null &&
                        (cell.index === fibState.lastComputedIndex - 1 || cell.index === fibState.lastComputedIndex - 2)
                      ? 'var(--accent-soft, rgba(30, 90, 80, 0.12))'
                      : 'var(--bg-surface, #FFFFFF)'
                "
                :stroke="
                  fibState.lastComputedIndex === cell.index ||
                  (fibState.lastComputedIndex !== null &&
                    (cell.index === fibState.lastComputedIndex - 1 || cell.index === fibState.lastComputedIndex - 2))
                    ? 'var(--accent, #1E5A50)'
                    : 'rgba(24, 26, 31, 0.22)'
                "
                stroke-width="1.6"
              />
              <text
                :x="42 + cell.index * 66"
                y="114"
                text-anchor="middle"
                :fill="fibState.lastComputedIndex === cell.index ? '#FFFFFF' : 'var(--ink-primary, #181A1F)'"
                font-family="var(--font-mono)"
                font-size="15"
                font-weight="700"
              >
                {{ cell.value }}
              </text>
              <text
                :x="42 + cell.index * 66"
                y="131"
                text-anchor="middle"
                :fill="fibState.lastComputedIndex === cell.index ? 'rgba(255,255,255,0.85)' : 'var(--ink-muted, #7C8290)'"
                font-family="var(--font-mono)"
                font-size="10"
              >
                [{{ cell.index }}]
              </text>
            </g>

            <!-- Remaining Thunk Cell -->
            <g>
              <rect
                :x="16 + fibState.cells.length * 66"
                y="90"
                width="106"
                height="48"
                rx="8"
                fill="var(--bg-elevated, #EFECE5)"
                stroke="var(--ink-muted, #7C8290)"
                stroke-width="1.5"
                stroke-dasharray="5 4"
              />
              <text
                :x="69 + fibState.cells.length * 66"
                y="112"
                text-anchor="middle"
                fill="var(--ink-secondary, #525866)"
                font-family="var(--font-mono)"
                font-size="11"
              >
                &lt;thunk&gt;
              </text>
              <text
                :x="69 + fibState.cells.length * 66"
                y="128"
                text-anchor="middle"
                fill="var(--ink-muted, #7C8290)"
                font-family="var(--font-mono)"
                font-size="10"
              >
                zipWith (+) ...
              </text>
            </g>

            <!-- Caption -->
            <text x="16" y="168" fill="var(--ink-muted, #7C8290)" font-family="var(--font-sans)" font-size="11">
              图归约 (Graph Reduction) 共享已求值节点：计算 fibs !! k 仅需 O(1) 加法，避免指数级重复递归。
            </text>
          </svg>
        </div>

        <div class="ml-step-explain">
          <Compass :size="15" />
          <span>{{ fibState.lastStepNote }}</span>
        </div>
      </div>

      <!-- 2C. Primes Sieve -->
      <div v-else-if="activeLazyPreset === 'primes'" class="ml-lazy-body">
        <div class="ml-lazy-controls">
          <button type="button" class="ml-btn-primary" @click="runDemandPrime" :disabled="primesState.primes.length >= 10">
            <Play :size="14" />
            <span>需求下一个素数 (Force WHNF)</span>
          </button>
          <button type="button" class="ml-btn-ghost" @click="resetPrimesState">
            <RotateCcw :size="14" />
            <span>重置筛网</span>
          </button>
          <code class="ml-inline-def">sieve (p:xs) = p : sieve [x | x &lt;- xs, x `mod` p /= 0]</code>
        </div>

        <div class="ml-stream-lanes">
          <div class="ml-lane">
            <div class="ml-lane-label">
              <span>已产出素数流</span>
              <code>primes</code>
            </div>
            <div class="ml-cell-track">
              <div
                v-for="(p, idx) in primesState.primes"
                :key="p"
                class="ml-cell is-whnf is-output"
                :class="idx === primesState.primes.length - 1 ? 'ml-whnf-latest' : ''"
              >
                <span class="ml-cell-val">{{ p }}</span>
                <span class="ml-cell-tag">p#{{ idx + 1 }}</span>
              </div>
              <div class="ml-cell is-thunk">
                <span class="ml-thunk-label">&lt;thunk: sieve [{{ primesState.nextCandidate }}..]&gt;</span>
              </div>
            </div>
          </div>

          <div class="ml-lane">
            <div class="ml-lane-label">
              <span>已触碰的候选数</span>
              <span>已强制 {{ primesState.thunksForced }} 项</span>
            </div>
            <div class="ml-cell-track">
              <div
                v-for="item in primesState.tested"
                :key="item.n"
                class="ml-cell"
                :class="item.status === 'prime' ? 'is-whnf' : 'is-discarded'"
              >
                <span class="ml-cell-val">{{ item.n }}</span>
                <span class="ml-cell-tag">
                  {{ item.status === 'prime' ? '素数' : `÷${item.dividedBy}` }}
                </span>
              </div>
              <div class="ml-cell is-thunk">
                <span class="ml-thunk-label">&lt;thunk: [{{ primesState.nextCandidate }}..]&gt;</span>
              </div>
            </div>
          </div>

          <div v-if="primesState.primes.length > 0" class="ml-filter-stack">
            <span class="ml-filter-stack-label">动态叠加的惰性筛网管道：</span>
            <code v-for="p in primesState.primes" :key="'f-' + p" class="ml-filter-chip">
              mod {{ p }} /= 0
            </code>
          </div>
        </div>

        <div class="ml-step-explain">
          <Compass :size="15" />
          <span>{{ primesState.lastStepNote }}</span>
        </div>
      </div>

      <!-- 2D. Non-strict vs Bottom -->
      <div v-else class="ml-lazy-body">
        <div class="ml-nonstrict-switcher">
          <button
            v-for="sc in NON_STRICT_SCENARIOS"
            :key="sc.id"
            type="button"
            class="ml-sub-pill"
            :class="{ 'is-selected': sc.id === selectedNonStrictId }"
            @click="selectNonStrictScenario(sc.id)"
          >
            <code>{{ sc.title }}</code>
          </button>
        </div>

        <div class="ml-lazy-controls">
          <button
            type="button"
            class="ml-btn-primary"
            @click="stepNonStrictNext"
            :disabled="nonStrictStepIdx >= activeNonStrictScenario.steps.length - 1"
          >
            <Play :size="14" />
            <span>下一步归约 ({{ nonStrictStepIdx + 1 }} / {{ activeNonStrictScenario.steps.length }})</span>
          </button>
          <button type="button" class="ml-btn-ghost" @click="resetNonStrict">
            <RotateCcw :size="14" />
            <span>回到初始 Thunk</span>
          </button>
        </div>

        <div class="ml-nonstrict-compare">
          <div class="ml-compare-col is-lazy">
            <div class="ml-compare-head">
              <CheckCircle2 :size="15" />
              <span>Haskell 惰性求值 (Call-by-Need)</span>
            </div>
            <div class="ml-step-title">{{ activeNonStrictStep.title }}</div>
            <div class="ml-expr-box">
              <code>{{ activeNonStrictStep.exprDisplay }}</code>
            </div>
            <div class="ml-cell-track">
              <div
                v-for="(node, idx) in activeNonStrictStep.lazyNodes"
                :key="node.label + idx"
                class="ml-cell ml-whnf-latest"
                :class="{
                  'is-whnf': node.state === 'whnf',
                  'is-thunk': node.state === 'thunk',
                  'is-discarded': node.state === 'discarded',
                  'is-bottom-safe': node.state === 'bottom-skipped',
                }"
              >
                <span class="ml-cell-val-sm">{{ node.label }}</span>
                <span class="ml-cell-tag">
                  {{
                    node.state === 'whnf'
                      ? 'WHNF'
                      : node.state === 'thunk'
                        ? 'Thunk'
                        : node.state === 'bottom-skipped'
                          ? '⊥ 未求值'
                          : '已丢弃'
                  }}
                </span>
              </div>
            </div>
            <p class="ml-compare-note">{{ activeNonStrictStep.explanation }}</p>
            <div class="ml-outcome-badge is-ok">最终结果：{{ activeNonStrictScenario.lazyResult }}</div>
          </div>

          <div class="ml-compare-col is-strict">
            <div class="ml-compare-head">
              <AlertTriangle :size="15" />
              <span>严格求值对照 (Call-by-Value)</span>
            </div>
            <p class="ml-strict-desc">
              在严格求值语言（如 C / Python / JavaScript）中，函数调用前必须先把所有实参完全求值完毕：
            </p>
            <div class="ml-expr-box is-strict-box">
              <code>{{ activeNonStrictScenario.strictResult }}</code>
            </div>
            <p class="ml-compare-note">
              只要未使用的子表达式里包含无限递归或除零异常（在指称语义中记作 <code>⊥</code> / bottom），严格求值就会提前卡死或崩溃；而 Haskell 的非严格求值只在真正需要构造子时才展开。
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- ================================================================== -->
    <!-- MICRO-LAB 3: ZIPPER DATA STRUCTURES                                -->
    <!-- ================================================================== -->
    <div v-if="activeTab === 'zipper'" class="ml-stage-card ml-panel-active" role="tabpanel">
      <div class="ml-toolbar">
        <div class="ml-preset-pills">
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': zipperMode === 'tree' }"
            @click="zipperMode = 'tree'"
          >
            <GitBranch :size="14" />
            <span>二叉树 Zipper (Tree a, Breadcrumbs a)</span>
          </button>
          <button
            type="button"
            class="ml-pill"
            :class="{ 'is-selected': zipperMode === 'list' }"
            @click="zipperMode = 'list'"
          >
            <Layers :size="14" />
            <span>列表 Zipper ([a], [a])</span>
          </button>
        </div>

        <div class="ml-toolbar-actions">
          <button type="button" class="ml-btn-accent" @click="sendZipperToGhci">
            <Terminal :size="14" />
            <span>将操作链载入 GHCi</span>
          </button>
        </div>
      </div>

      <!-- 3A. Binary Tree Zipper -->
      <div v-if="zipperMode === 'tree'" class="ml-zipper-layout">
        <!-- Left: Controls + Interactive SVG Tree -->
        <div class="ml-zipper-visual">
          <div class="ml-zipper-controls">
            <button type="button" class="ml-btn-primary" @click="handleTreeLeft" :disabled="treeZipper.focus.kind === 'empty'">
              <ArrowLeft :size="14" />
              <span>goLeft</span>
            </button>
            <button type="button" class="ml-btn-primary" @click="handleTreeRight" :disabled="treeZipper.focus.kind === 'empty'">
              <span>goRight</span>
              <ArrowRight :size="14" />
            </button>
            <button type="button" class="ml-btn-secondary" @click="handleTreeUp" :disabled="treeZipper.breadcrumbs.length === 0">
              <ArrowUp :size="14" />
              <span>goUp</span>
            </button>
            <button type="button" class="ml-btn-secondary" @click="handleTreeTopMost" :disabled="treeZipper.breadcrumbs.length === 0">
              <ChevronsUp :size="14" />
              <span>topMost</span>
            </button>

            <div class="ml-modify-group">
              <input
                v-model="treeModifyInput"
                type="text"
                maxlength="1"
                class="ml-char-input"
                aria-label="修改焦点节点值（单字符 Char）"
                placeholder="Z"
                @input="sanitizeTreeModifyInput"
              />
              <button
                type="button"
                class="ml-btn-warn"
                @click="handleTreeModify()"
                :disabled="treeZipper.focus.kind === 'empty'"
              >
                <Edit3 :size="14" />
                <span>modify</span>
              </button>
            </div>

            <button type="button" class="ml-btn-ghost" @click="handleTreeReset">
              <RotateCcw :size="14" />
              <span>重置</span>
            </button>
          </div>

          <!-- Interactive SVG Tree Canvas -->
          <div class="ml-tree-canvas">
            <svg viewBox="0 0 560 306" class="ml-tree-svg" role="img" aria-label="二叉树 Zipper 焦点与面包屑路径图">
              <!-- Focus Subtree Bounding Halo -->
              <rect
                v-if="treeLayout.focusBounds"
                class="ml-tree-halo"
                :x="treeLayout.focusBounds.x"
                :y="treeLayout.focusBounds.y"
                :width="treeLayout.focusBounds.width"
                :height="treeLayout.focusBounds.height"
                rx="14"
                fill="rgba(30, 90, 80, 0.08)"
                stroke="var(--accent, #1E5A50)"
                stroke-width="1.6"
                stroke-dasharray="6 4"
              />
              <text
                v-if="treeLayout.focusBounds"
                :x="treeLayout.focusBounds.x + 10"
                :y="treeLayout.focusBounds.y + 15"
                fill="var(--accent, #1E5A50)"
                font-family="var(--font-mono)"
                font-size="10"
                font-weight="600"
              >
                Focus Subtree
              </text>

              <!-- Edges -->
              <g v-for="edge in treeLayout.edges" :key="edge.id">
                <line
                  :x1="edge.fromX"
                  :y1="edge.fromY"
                  :x2="edge.toX"
                  :y2="edge.toY"
                  :stroke="
                    edge.role === 'focus'
                      ? 'var(--accent, #1E5A50)'
                      : edge.role === 'crumb-path'
                        ? 'var(--semantic-warn, #A85722)'
                        : 'rgba(24, 26, 31, 0.16)'
                  "
                  :stroke-width="edge.role === 'focus' ? 2.2 : edge.role === 'crumb-path' ? 2 : 1.3"
                  :stroke-dasharray="edge.role === 'crumb-path' ? '4 3' : undefined"
                />
              </g>

              <!-- Nodes -->
              <g v-for="node in treeLayout.nodes" :key="node.id">
                <circle
                  :cx="node.x"
                  :cy="node.y"
                  :r="node.role === 'focus-root' ? 19 : 16"
                  :fill="
                    node.role === 'focus-root'
                      ? 'var(--accent, #1E5A50)'
                      : node.role === 'focus-descendant'
                        ? 'var(--bg-surface, #FFFFFF)'
                        : node.role === 'ancestor'
                          ? 'var(--bg-elevated, #EFECE5)'
                          : 'var(--bg-canvas, #F7F5F0)'
                  "
                  :stroke="
                    node.modified
                      ? 'var(--semantic-warn, #A85722)'
                      : node.role === 'focus-root' || node.role === 'focus-descendant'
                        ? 'var(--accent, #1E5A50)'
                        : node.role === 'ancestor'
                          ? 'var(--semantic-warn, #A85722)'
                          : 'rgba(24, 26, 31, 0.20)'
                  "
                  :stroke-width="node.role === 'focus-root' || node.modified ? 2.5 : 1.5"
                  :opacity="node.role === 'sibling-context' ? 0.58 : 1"
                />
                <text
                  :x="node.x"
                  :y="node.y + 5"
                  text-anchor="middle"
                  :fill="
                    node.role === 'focus-root'
                      ? '#FFFFFF'
                      : node.role === 'sibling-context'
                        ? 'var(--ink-muted, #7C8290)'
                        : 'var(--ink-primary, #181A1F)'
                  "
                  font-family="var(--font-mono)"
                  font-size="13"
                  font-weight="700"
                >
                  {{ node.value }}
                </text>
                <!-- Crumb Direction Tag on Ancestors -->
                <text
                  v-if="node.role === 'ancestor' && node.crumbSide"
                  :x="node.x + 22"
                  :y="node.y - 10"
                  fill="var(--semantic-warn, #A85722)"
                  font-family="var(--font-mono)"
                  font-size="9"
                  font-weight="600"
                >
                  {{ node.crumbSide === 'left' ? 'L' : 'R' }}
                </text>
              </g>

              <!-- Empty Focus Indicator -->
              <g v-if="treeZipper.focus.kind === 'empty'">
                <rect
                  x="195"
                  y="258"
                  width="170"
                  height="34"
                  rx="8"
                  fill="var(--bg-surface, #FFFFFF)"
                  stroke="var(--accent, #1E5A50)"
                  stroke-width="1.6"
                  stroke-dasharray="4 3"
                />
                <text
                  x="280"
                  y="279"
                  text-anchor="middle"
                  fill="var(--accent, #1E5A50)"
                  font-family="var(--font-mono)"
                  font-size="12"
                  font-weight="600"
                >
                  Focus = Empty
                </text>
              </g>
            </svg>

            <div class="ml-tree-legend">
              <span><i class="ml-dot is-focus-dot"></i> 当前焦点根</span>
              <span><i class="ml-dot is-crumb-dot"></i> Breadcrumbs 祖先路径</span>
              <span><i class="ml-dot is-shared-dot"></i> 结构共享未拷贝节点 ({{ treeZipper.sharedNodesCount }})</span>
              <span><i class="ml-dot is-mod-dot"></i> 路径复制新节点 ({{ treeZipper.copiedNodesCount }})</span>
            </div>
          </div>

          <div v-if="treeZipper.lastError" class="ml-zipper-alert">
            <AlertTriangle :size="15" />
            <span>{{ treeZipper.lastError }}</span>
          </div>
          <div v-else class="ml-step-explain">
            <Compass :size="15" />
            <span>{{ treeZipper.lastAction }}</span>
          </div>
        </div>

        <!-- Right: Live Breadcrumbs Stack & Exact Haskell Value -->
        <aside class="ml-zipper-aside">
          <div class="ml-aside-card">
            <h4 class="ml-aside-title">
              <Layers :size="15" />
              <span>Breadcrumbs 栈 (栈顶为最近父节点)</span>
            </h4>

            <div v-if="treeZipper.breadcrumbs.length === 0" class="ml-empty-table">
              <code>[]</code> — 当前焦点位于整棵树的根节点，尚无留下的面包屑。点击 <code>goLeft</code> 或 <code>goRight</code> 向下探索。
            </div>

            <div v-else class="ml-crumb-stack">
              <div
                v-for="(crumb, idx) in treeZipper.breadcrumbs"
                :key="crumb.parentId + '-' + idx"
                class="ml-crumb-card"
              >
                <div class="ml-crumb-top">
                  <span class="ml-crumb-badge" :class="crumb.side === 'left' ? 'is-left' : 'is-right'">
                    {{ crumb.side === 'left' ? 'LeftCrumb' : 'RightCrumb' }}
                  </span>
                  <span class="ml-crumb-depth">栈层 #{{ idx }}</span>
                </div>
                <code class="ml-crumb-code">{{ treeCrumbsHaskell[idx] }}</code>
              </div>
            </div>

            <!-- Live Haskell Tuple State -->
            <div class="ml-haskell-state-box">
              <div class="ml-state-label">实时 Haskell Zipper 值 :: (Tree Char, Breadcrumbs Char)</div>
              <pre class="ml-state-pre">( {{ treeFocusHaskell }}
, [ {{ treeCrumbsHaskell.join('\n  , ') }} ]
)</pre>
            </div>

            <div class="ml-immutability-note">
              <strong>为什么是 O(1) 纯不可变更新？</strong>
              <p>
                调用 <code>modify</code> 只创建 1 个新的焦点节点；回溯 <code>goUp</code> 时，未访问的另一侧兄弟子树仍完整保存在 Crumb 中并通过指针直接复用（Structural Sharing），不修改任何旧内存。
              </p>
            </div>
          </div>
        </aside>
      </div>

      <!-- 3B. List Zipper -->
      <div v-else class="ml-list-zipper-wrap">
        <div class="ml-zipper-controls">
          <button type="button" class="ml-btn-primary" @click="handleListBack" :disabled="listZipper.breadcrumbs.length === 0">
            <ArrowLeft :size="14" />
            <span>goBack</span>
          </button>
          <button type="button" class="ml-btn-primary" @click="handleListForward" :disabled="listZipper.focus.length === 0">
            <span>goForward</span>
            <ArrowRight :size="14" />
          </button>
          <button type="button" class="ml-btn-secondary" @click="handleListRewind" :disabled="listZipper.breadcrumbs.length === 0">
            <ChevronsUp :size="14" />
            <span>rewind (topMost)</span>
          </button>

          <div class="ml-modify-group">
            <input
              v-model.number="listValueInput"
              type="number"
              class="ml-num-input"
              aria-label="列表操作数值"
            />
            <button type="button" class="ml-btn-warn" @click="handleListModify" :disabled="listZipper.focus.length === 0">
              <Edit3 :size="14" />
              <span>modify</span>
            </button>
            <button type="button" class="ml-btn-secondary" @click="handleListInsert">
              <Plus :size="14" />
              <span>insert</span>
            </button>
            <button type="button" class="ml-btn-ghost" @click="handleListDelete" :disabled="listZipper.focus.length === 0">
              <Trash2 :size="14" />
              <span>delete</span>
            </button>
          </div>

          <button type="button" class="ml-btn-ghost" @click="handleListReset">
            <RotateCcw :size="14" />
            <span>重置</span>
          </button>
        </div>

        <!-- Split List Visualization: Reversed Breadcrumbs vs Focus List -->
        <div class="ml-list-stage">
          <div class="ml-list-half is-crumbs">
            <div class="ml-list-half-head">
              <span>Breadcrumbs 栈 (逆序存放，栈顶在右)</span>
              <code>bs = [{{ listZipper.breadcrumbs.join(', ') }}]</code>
            </div>
            <div class="ml-list-cells is-rtl">
              <div
                v-for="(val, idx) in listZipper.breadcrumbs"
                :key="'b-' + idx + '-' + val"
                class="ml-lcell is-crumb-cell"
                :class="{ 'is-stack-top': idx === 0 }"
              >
                <span class="ml-lcell-val">{{ val }}</span>
                <span class="ml-lcell-sub">{{ idx === 0 ? '栈顶 (b)' : `bs!!${idx}` }}</span>
              </div>
              <div v-if="listZipper.breadcrumbs.length === 0" class="ml-lcell-empty">[]</div>
            </div>
          </div>

          <div class="ml-list-cursor" aria-hidden="true">
            <span class="ml-cursor-label">O(1) 焦点游标</span>
            <span class="ml-cursor-bar"></span>
          </div>

          <div class="ml-list-half is-focus">
            <div class="ml-list-half-head">
              <span>Focus 子列表 (焦点元素在左端表头)</span>
              <code>xs = [{{ listZipper.focus.join(', ') }}]</code>
            </div>
            <div class="ml-list-cells">
              <div
                v-for="(val, idx) in listZipper.focus"
                :key="'f-' + idx + '-' + val"
                class="ml-lcell"
                :class="idx === 0 ? 'is-focus-head ml-list-focus-head' : 'is-focus-tail'"
              >
                <span class="ml-lcell-val">{{ val }}</span>
                <span class="ml-lcell-sub">{{ idx === 0 ? '焦点 (x)' : `tail` }}</span>
              </div>
              <div v-if="listZipper.focus.length === 0" class="ml-lcell-empty">[]</div>
            </div>
          </div>
        </div>

        <div class="ml-haskell-state-box">
          <div class="ml-state-label">实时 Haskell ListZipper 值 :: ([Int], [Int])</div>
          <pre class="ml-state-pre">([{{ listZipper.focus.join(', ') }}], [{{ listZipper.breadcrumbs.join(', ') }}])</pre>
        </div>

        <div v-if="listZipper.lastError" class="ml-zipper-alert">
          <AlertTriangle :size="15" />
          <span>{{ listZipper.lastError }}</span>
        </div>
        <div v-else class="ml-step-explain">
          <Compass :size="15" />
          <span>{{ listZipper.lastAction }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ml-root {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  color: var(--ink-primary, #181a1f);
  font-family: var(--font-sans, 'Plus Jakarta Sans', 'Noto Sans SC', system-ui, sans-serif);
}

/* Header & Tabs */
.ml-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1.25rem;
}

.ml-header-copy {
  max-width: 38rem;
}

.ml-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-family: var(--font-mono, monospace);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--accent, #1e5a50);
  text-transform: uppercase;
  margin-bottom: 0.35rem;
}

.ml-title {
  margin: 0;
  font-family: var(--font-display, 'Instrument Serif', 'Noto Serif SC', serif);
  font-size: clamp(1.55rem, 2.4vw, 2rem);
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink-primary, #181a1f);
}

.ml-subtitle {
  margin: 0.45rem 0 0;
  font-size: 0.92rem;
  line-height: 1.6;
  color: var(--ink-secondary, #525866);
}

.ml-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.3rem;
  background: var(--bg-elevated, #efece5);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
}

.ml-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 0.95rem;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-secondary, #525866);
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}

.ml-tab-btn:hover {
  color: var(--ink-primary, #181a1f);
}

.ml-tab-btn.is-active {
  background: var(--bg-surface, #ffffff);
  color: var(--accent, #1e5a50);
  border-color: var(--border-subtle, rgba(24, 26, 31, 0.1));
  box-shadow: 0 1px 3px rgba(24, 26, 31, 0.06);
}

/* Main Stage Surface */
.ml-stage-card {
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 14px;
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

/* Toolbar */
.ml-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.85rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
}

.ml-preset-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.ml-pill,
.ml-sub-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.42rem 0.78rem;
  border-radius: 7px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-secondary, #525866);
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.16s ease;
}

.ml-pill code,
.ml-sub-pill code {
  font-family: var(--font-mono, monospace);
  font-size: 0.8rem;
}

.ml-pill:hover,
.ml-sub-pill:hover {
  border-color: var(--accent, #1e5a50);
  color: var(--ink-primary, #181a1f);
}

.ml-pill.is-selected,
.ml-sub-pill.is-selected {
  background: var(--accent, #1e5a50);
  border-color: var(--accent, #1e5a50);
  color: #ffffff;
}

.ml-toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.ml-toggle-label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--ink-secondary, #525866);
  cursor: pointer;
  margin-right: 0.25rem;
}

.ml-toggle-label input {
  accent-color: var(--accent, #1e5a50);
}

/* Shared Buttons */
.ml-btn-primary,
.ml-btn-secondary,
.ml-btn-accent,
.ml-btn-ghost,
.ml-btn-warn,
.ml-btn-danger-outline {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.46rem 0.85rem;
  border-radius: 7px;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
  border: 1px solid transparent;
}

.ml-btn-primary {
  background: var(--accent, #1e5a50);
  color: #ffffff;
}

.ml-btn-primary:hover:not(:disabled) {
  background: var(--accent-hover, #16443c);
}

.ml-btn-accent {
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
}

.ml-btn-accent:hover:not(:disabled) {
  background: var(--accent, #1e5a50);
  color: #ffffff;
}

.ml-btn-secondary {
  background: var(--bg-elevated, #efece5);
  color: var(--ink-primary, #181a1f);
  border-color: var(--border-subtle, rgba(24, 26, 31, 0.12));
}

.ml-btn-secondary:hover:not(:disabled) {
  border-color: var(--accent, #1e5a50);
  color: var(--accent, #1e5a50);
}

.ml-btn-ghost {
  background: transparent;
  color: var(--ink-secondary, #525866);
  border-color: var(--border-subtle, rgba(24, 26, 31, 0.12));
}

.ml-btn-ghost:hover:not(:disabled) {
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-primary, #181a1f);
}

.ml-btn-warn {
  background: var(--semantic-warn, #a85722);
  color: #ffffff;
}

.ml-btn-warn:hover:not(:disabled) {
  opacity: 0.9;
}

.ml-btn-danger-outline {
  background: transparent;
  color: var(--semantic-error, #a63434);
  border-color: rgba(166, 52, 52, 0.35);
}

.ml-btn-danger-outline:hover:not(:disabled) {
  background: rgba(166, 52, 52, 0.08);
  border-color: var(--semantic-error, #a63434);
}

button:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

/* ============================================================================
   MICRO-LAB 1: CURRYING
   ============================================================================ */

.ml-currying-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(260px, 0.85fr);
  gap: 1.25rem;
  align-items: start;
}

.ml-currying-main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ml-code-banner {
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
  border-radius: 11px;
  padding: 1.15rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.ml-banner-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  padding-bottom: 0.7rem;
  border-bottom: 1px solid rgba(230, 234, 240, 0.12);
}

.ml-banner-tag {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.18rem 0.5rem;
  border-radius: 4px;
  background: rgba(230, 234, 240, 0.12);
  color: #cbd5e1;
}

.ml-sig-mono {
  font-family: var(--font-mono, monospace);
  font-size: 0.9rem;
  color: #e6eaf0;
}

.ml-peel-flow {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.ml-peel-origin {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.ml-fn-chip {
  font-family: var(--font-mono, monospace);
  font-size: 0.9rem;
  font-weight: 700;
  padding: 0.35rem 0.7rem;
  border-radius: 6px;
  background: rgba(30, 90, 80, 0.45);
  border: 1px solid rgba(94, 211, 189, 0.35);
  color: #ffffff;
}

.ml-peeled-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 0.38rem;
  padding: 0.32rem 0.65rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.18);
  font-family: var(--font-mono, monospace);
}

.ml-peeled-pill.is-error {
  background: rgba(166, 52, 52, 0.25);
  border-color: #f87171;
}

.ml-peel-arg {
  font-size: 0.86rem;
  font-weight: 600;
  color: #ffffff;
}

.ml-peel-type {
  font-size: 0.74rem;
  color: #94a3b8;
}

.ml-peel-arrow-divider {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  color: #94a3b8;
}

.ml-remaining-sig {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem 0.9rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.ml-remaining-expr,
.ml-remaining-type {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.65rem;
}

.ml-expr-label {
  font-size: 0.74rem;
  color: #94a3b8;
  min-width: 4.5rem;
}

.ml-remaining-expr code {
  font-family: var(--font-mono, monospace);
  font-size: 0.88rem;
  color: #e6eaf0;
}

.ml-type-highlight {
  font-family: var(--font-mono, monospace);
  font-size: 0.96rem;
  font-weight: 600;
  color: #7ee2cf;
}

.ml-eval-result {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  padding: 0.7rem 0.9rem;
  border-radius: 8px;
  background: rgba(38, 106, 74, 0.26);
  border: 1px solid rgba(74, 222, 128, 0.35);
  color: #dcfce7;
}

.ml-eval-label {
  font-size: 0.8rem;
  font-weight: 600;
}

.ml-eval-val {
  font-family: var(--font-mono, monospace);
  font-size: 0.95rem;
  font-weight: 700;
  color: #ffffff;
}

.ml-mini-ghci {
  margin-left: auto;
  padding: 0.24rem 0.6rem;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  font-family: var(--font-mono, monospace);
  font-size: 0.74rem;
  cursor: pointer;
}

.ml-mini-ghci:hover {
  background: rgba(255, 255, 255, 0.2);
}

.ml-hm-error {
  padding: 0.85rem 1rem;
  border-radius: 8px;
  background: rgba(166, 52, 52, 0.22);
  border: 1px solid rgba(248, 113, 113, 0.5);
  color: #fee2e2;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.ml-hm-error-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
}

.ml-hm-error-detail {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.5;
  color: #fecaca;
}

.ml-ghc-diagnostic {
  margin: 0.2rem 0 0;
  padding: 0.55rem 0.7rem;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.28);
  font-family: var(--font-mono, monospace);
  font-size: 0.76rem;
  white-space: pre-wrap;
  color: #fca5a5;
}

/* Argument Feeder */
.ml-feeder-box {
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 1rem 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.ml-feeder-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.ml-box-title {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink-primary, #181a1f);
}

.ml-box-hint {
  margin: 0.25rem 0 0;
  font-size: 0.82rem;
  color: var(--ink-secondary, #525866);
}

.ml-inline-code {
  font-family: var(--font-mono, monospace);
  font-size: 0.82rem;
  padding: 0.12rem 0.4rem;
  border-radius: 4px;
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
  font-weight: 600;
}

.ml-arg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 0.6rem;
}

.ml-arg-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.22rem;
  padding: 0.68rem 0.8rem;
  border-radius: 8px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-surface, #ffffff);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
}

.ml-arg-card:hover {
  border-color: var(--accent, #1e5a50);
  transform: translateY(-1px);
  box-shadow: 0 3px 10px rgba(30, 90, 80, 0.08);
}

.ml-arg-expr {
  font-family: var(--font-mono, monospace);
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--ink-primary, #181a1f);
}

.ml-arg-type {
  font-family: var(--font-mono, monospace);
  font-size: 0.74rem;
  color: var(--accent, #1e5a50);
}

.ml-arg-desc {
  font-size: 0.76rem;
  color: var(--ink-muted, #7c8290);
}

.ml-note-strip {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--ink-secondary, #525866);
  padding-top: 0.55rem;
  border-top: 1px dashed var(--border-subtle, rgba(24, 26, 31, 0.14));
}

/* Aside Unification Panel */
.ml-aside-card {
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 1rem 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.ml-aside-title {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-primary, #181a1f);
}

.ml-empty-table {
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--ink-muted, #7c8290);
  padding: 0.65rem 0.75rem;
  border-radius: 7px;
  border: 1px dashed var(--border-strong, rgba(24, 26, 31, 0.2));
  background: var(--bg-surface, #ffffff);
}

.ml-unify-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.ml-unify-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.48rem 0.7rem;
  border-radius: 7px;
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  font-family: var(--font-mono, monospace);
}

.ml-tvar {
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--semantic-info, #2d5a88);
}

.ml-assign-op {
  font-size: 0.82rem;
  color: var(--ink-muted, #7c8290);
}

.ml-tbound {
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--accent, #1e5a50);
}

.ml-sub-heading {
  margin: 0 0 0.45rem;
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted, #7c8290);
}

.ml-constraint-pill {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.44rem 0.68rem;
  border-radius: 7px;
  font-size: 0.8rem;
  margin-bottom: 0.35rem;
}

.ml-constraint-pill code {
  font-family: var(--font-mono, monospace);
  font-weight: 600;
}

.ml-constraint-pill.is-pending {
  background: var(--bg-surface, #ffffff);
  border: 1px dashed var(--border-strong, rgba(24, 26, 31, 0.22));
  color: var(--ink-secondary, #525866);
}

.ml-constraint-pill.is-satisfied {
  background: rgba(38, 106, 74, 0.1);
  border: 1px solid rgba(38, 106, 74, 0.32);
  color: var(--semantic-ok, #266a4a);
}

.ml-constraint-pill.is-unsatisfied {
  background: rgba(166, 52, 52, 0.1);
  border: 1px solid rgba(166, 52, 52, 0.32);
  color: var(--semantic-error, #a63434);
}

.ml-constraint-status {
  font-size: 0.72rem;
  font-weight: 600;
}

.ml-trace-ol {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  font-size: 0.78rem;
  color: var(--ink-secondary, #525866);
}

.ml-trace-ol li code {
  font-family: var(--font-mono, monospace);
  color: var(--ink-primary, #181a1f);
  font-weight: 600;
  margin-right: 0.35rem;
}

/* ============================================================================
   MICRO-LAB 2: LAZY EVALUATION
   ============================================================================ */

.ml-legend-inline {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  margin-right: 0.35rem;
}

.ml-legend-dot {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  color: var(--ink-secondary, #525866);
}

.ml-legend-dot::before {
  content: '';
  width: 11px;
  height: 11px;
  border-radius: 3px;
}

.ml-legend-dot.is-whnf::before {
  background: var(--accent-soft, rgba(30, 90, 80, 0.15));
  border: 1.5px solid var(--accent, #1e5a50);
}

.ml-legend-dot.is-thunk::before {
  background: var(--bg-elevated, #efece5);
  border: 1.5px dashed var(--ink-muted, #7c8290);
}

.ml-lazy-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ml-lazy-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.ml-stat-chips {
  margin-left: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ml-stat-chip {
  font-size: 0.8rem;
  padding: 0.32rem 0.65rem;
  border-radius: 6px;
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  color: var(--ink-secondary, #525866);
}

.ml-stat-chip strong {
  font-family: var(--font-mono, monospace);
  color: var(--accent, #1e5a50);
}

.ml-inline-def {
  margin-left: auto;
  font-family: var(--font-mono, monospace);
  font-size: 0.8rem;
  padding: 0.34rem 0.68rem;
  border-radius: 6px;
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
}

.ml-stream-lanes {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.ml-lane {
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 0.85rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.ml-lane-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.ml-lane-label code {
  font-family: var(--font-mono, monospace);
  color: var(--accent, #1e5a50);
}

.ml-cell-track {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.ml-cell {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 54px;
  padding: 0.42rem 0.62rem;
  border-radius: 8px;
  font-family: var(--font-mono, monospace);
}

.ml-cell.is-whnf {
  background: var(--bg-surface, #ffffff);
  border: 1.5px solid var(--accent, #1e5a50);
  color: var(--ink-primary, #181a1f);
}

.ml-cell.is-whnf.is-output {
  background: var(--accent, #1e5a50);
  color: #ffffff;
}

.ml-cell.is-whnf.is-output .ml-cell-tag {
  color: rgba(255, 255, 255, 0.82);
}

.ml-cell.is-discarded {
  background: var(--bg-elevated, #efece5);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
  color: var(--ink-muted, #7c8290);
  opacity: 0.72;
}

.ml-cell.is-thunk {
  background: var(--bg-elevated, #efece5);
  border: 1.5px dashed var(--ink-muted, #7c8290);
  color: var(--ink-secondary, #525866);
  padding: 0.52rem 0.85rem;
}

.ml-cell.is-bottom-safe {
  background: rgba(168, 87, 34, 0.1);
  border: 1.5px dashed var(--semantic-warn, #a85722);
  color: var(--semantic-warn, #a85722);
}

.ml-cell-val {
  font-size: 0.96rem;
  font-weight: 700;
}

.ml-cell-val-sm {
  font-size: 0.82rem;
  font-weight: 600;
}

.ml-cell-tag {
  font-size: 0.66rem;
  color: var(--ink-muted, #7c8290);
  margin-top: 0.1rem;
}

.ml-thunk-label {
  font-size: 0.78rem;
}

.ml-filter-stack {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.8rem;
  color: var(--ink-secondary, #525866);
}

.ml-filter-chip {
  font-family: var(--font-mono, monospace);
  font-size: 0.75rem;
  padding: 0.2rem 0.55rem;
  border-radius: 5px;
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
  border: 1px solid rgba(30, 90, 80, 0.24);
}

.ml-svg-scroll {
  overflow-x: auto;
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 0.75rem;
}

.ml-fib-svg {
  width: 100%;
  min-width: 540px;
  height: auto;
  display: block;
}

.ml-step-explain {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.72rem 0.95rem;
  border-radius: 8px;
  background: var(--accent-soft, rgba(30, 90, 80, 0.08));
  border-left: 3px solid var(--accent, #1e5a50);
  font-size: 0.84rem;
  line-height: 1.55;
  color: var(--ink-primary, #181a1f);
}

.ml-step-explain svg {
  flex-shrink: 0;
  margin-top: 0.18rem;
  color: var(--accent, #1e5a50);
}

/* Non-strict comparison */
.ml-nonstrict-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.ml-nonstrict-compare {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.9fr);
  gap: 1rem;
}

.ml-compare-col {
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.ml-compare-col.is-strict {
  background: rgba(166, 52, 52, 0.04);
  border-color: rgba(166, 52, 52, 0.22);
}

.ml-compare-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  font-weight: 700;
}

.ml-compare-col.is-lazy .ml-compare-head {
  color: var(--accent, #1e5a50);
}

.ml-compare-col.is-strict .ml-compare-head {
  color: var(--semantic-error, #a63434);
}

.ml-step-title {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-primary, #181a1f);
}

.ml-expr-box {
  padding: 0.65rem 0.85rem;
  border-radius: 7px;
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
  font-family: var(--font-mono, monospace);
  font-size: 0.82rem;
  overflow-x: auto;
}

.ml-expr-box.is-strict-box {
  background: rgba(166, 52, 52, 0.12);
  color: var(--semantic-error, #a63434);
  border: 1px solid rgba(166, 52, 52, 0.28);
}

.ml-compare-note,
.ml-strict-desc {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--ink-secondary, #525866);
}

.ml-outcome-badge.is-ok {
  margin-top: auto;
  padding: 0.48rem 0.72rem;
  border-radius: 6px;
  background: rgba(38, 106, 74, 0.12);
  color: var(--semantic-ok, #266a4a);
  font-size: 0.8rem;
  font-weight: 600;
}

/* ============================================================================
   MICRO-LAB 3: ZIPPER DATA STRUCTURES
   ============================================================================ */

.ml-zipper-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(280px, 0.92fr);
  gap: 1.25rem;
  align-items: start;
}

.ml-zipper-visual {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.ml-zipper-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.ml-modify-group {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding-left: 0.35rem;
  border-left: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
}

.ml-char-input,
.ml-num-input {
  width: 3.1rem;
  padding: 0.42rem 0.45rem;
  border-radius: 6px;
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  background: var(--bg-surface, #ffffff);
  color: var(--ink-primary, #181a1f);
  font-family: var(--font-mono, monospace);
  font-size: 0.84rem;
  font-weight: 600;
  text-align: center;
}

.ml-num-input {
  width: 4.1rem;
}

.ml-tree-canvas {
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.ml-tree-svg {
  width: 100%;
  height: auto;
  display: block;
}

.ml-tree-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.08));
  font-size: 0.74rem;
  color: var(--ink-secondary, #525866);
}

.ml-tree-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.ml-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.ml-dot.is-focus-dot {
  background: var(--accent, #1e5a50);
}

.ml-dot.is-crumb-dot {
  background: var(--bg-elevated, #efece5);
  border: 2px solid var(--semantic-warn, #a85722);
}

.ml-dot.is-shared-dot {
  background: var(--bg-canvas, #f7f5f0);
  border: 1.5px solid rgba(24, 26, 31, 0.35);
}

.ml-dot.is-mod-dot {
  background: var(--semantic-warn, #a85722);
}

.ml-zipper-alert {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.68rem 0.9rem;
  border-radius: 8px;
  background: rgba(166, 52, 52, 0.08);
  border-left: 3px solid var(--semantic-error, #a63434);
  color: var(--semantic-error, #a63434);
  font-size: 0.82rem;
}

/* Breadcrumbs Stack */
.ml-crumb-stack {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 220px;
  overflow-y: auto;
}

.ml-crumb-card {
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  border-radius: 8px;
  padding: 0.52rem 0.68rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.ml-crumb-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ml-crumb-badge {
  font-family: var(--font-mono, monospace);
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.12rem 0.42rem;
  border-radius: 4px;
}

.ml-crumb-badge.is-left {
  background: rgba(45, 90, 136, 0.12);
  color: var(--semantic-info, #2d5a88);
}

.ml-crumb-badge.is-right {
  background: rgba(168, 87, 34, 0.12);
  color: var(--semantic-warn, #a85722);
}

.ml-crumb-depth {
  font-size: 0.7rem;
  color: var(--ink-muted, #7c8290);
}

.ml-crumb-code {
  font-family: var(--font-mono, monospace);
  font-size: 0.74rem;
  color: var(--ink-primary, #181a1f);
  word-break: break-word;
}

.ml-haskell-state-box {
  background: var(--bg-code, #1b1e24);
  border-radius: 8px;
  padding: 0.75rem 0.9rem;
  color: var(--ink-code, #e6eaf0);
}

.ml-state-label {
  font-family: var(--font-mono, monospace);
  font-size: 0.7rem;
  color: #94a3b8;
  margin-bottom: 0.4rem;
}

.ml-state-pre {
  margin: 0;
  font-family: var(--font-mono, monospace);
  font-size: 0.75rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  color: #7ee2cf;
}

.ml-immutability-note {
  font-size: 0.78rem;
  line-height: 1.55;
  color: var(--ink-secondary, #525866);
  padding: 0.65rem 0.75rem;
  border-radius: 7px;
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
}

.ml-immutability-note strong {
  display: block;
  color: var(--ink-primary, #181a1f);
  margin-bottom: 0.22rem;
}

.ml-immutability-note p {
  margin: 0;
}

.ml-immutability-note code {
  font-family: var(--font-mono, monospace);
  font-size: 0.76rem;
  color: var(--accent, #1e5a50);
}

/* List Zipper */
.ml-list-zipper-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ml-list-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 0.9rem;
  align-items: stretch;
  background: var(--bg-canvas, #f7f5f0);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  border-radius: 10px;
  padding: 1rem;
}

.ml-list-half {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.ml-list-half-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.4rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-secondary, #525866);
}

.ml-list-half-head code {
  font-family: var(--font-mono, monospace);
  color: var(--ink-primary, #181a1f);
}

.ml-list-cells {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  min-height: 60px;
}

.ml-list-cells.is-rtl {
  flex-direction: row-reverse;
  justify-content: flex-start;
}

.ml-lcell {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  min-width: 56px;
  padding: 0.46rem 0.62rem;
  border-radius: 8px;
  font-family: var(--font-mono, monospace);
}

.ml-lcell.is-crumb-cell {
  background: var(--bg-elevated, #efece5);
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.18));
  color: var(--ink-secondary, #525866);
}

.ml-lcell.is-crumb-cell.is-stack-top {
  border-color: var(--semantic-warn, #a85722);
  color: var(--semantic-warn, #a85722);
  background: rgba(168, 87, 34, 0.08);
}

.ml-lcell.is-focus-head {
  background: var(--accent, #1e5a50);
  border: 1.5px solid var(--accent, #1e5a50);
  color: #ffffff;
}

.ml-lcell.is-focus-head .ml-lcell-sub {
  color: rgba(255, 255, 255, 0.85);
}

.ml-lcell.is-focus-tail {
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.2));
  color: var(--ink-primary, #181a1f);
}

.ml-lcell-val {
  font-size: 0.96rem;
  font-weight: 700;
}

.ml-lcell-sub {
  font-size: 0.66rem;
  color: var(--ink-muted, #7c8290);
}

.ml-lcell-empty {
  font-family: var(--font-mono, monospace);
  font-size: 0.85rem;
  color: var(--ink-muted, #7c8290);
  padding: 0.5rem 0.8rem;
  border: 1px dashed var(--border-strong, rgba(24, 26, 31, 0.2));
  border-radius: 7px;
}

.ml-list-cursor {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0 0.25rem;
}

.ml-cursor-label {
  font-family: var(--font-mono, monospace);
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--accent, #1e5a50);
  white-space: nowrap;
}

.ml-cursor-bar {
  width: 2px;
  height: 44px;
  background: var(--accent, #1e5a50);
  border-radius: 2px;
}

/* Responsive */
@media (max-width: 960px) {
  .ml-currying-grid,
  .ml-zipper-layout,
  .ml-nonstrict-compare {
    grid-template-columns: 1fr;
  }

  .ml-list-stage {
    grid-template-columns: 1fr;
  }

  .ml-list-cursor {
    flex-direction: row;
  }

  .ml-cursor-bar {
    width: 48px;
    height: 2px;
  }
}
</style>
