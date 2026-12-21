<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { gsap } from 'gsap';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  GitBranch,
  Infinity as InfinityIcon,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Workflow,
  X,
} from 'lucide-vue-next';
import type {
  StudioEvalResult,
  VizKind,
  VizListItem,
  VizStep,
} from '../../types/studio';

const props = defineProps<{
  result: StudioEvalResult | null;
  currentStepIndex: number;
}>();

const emit = defineEmits<{
  (e: 'update:currentStepIndex', index: number): void;
}>();

type PlaybackSpeed = 0.5 | 1 | 2;

const SPEED_OPTIONS: { value: PlaybackSpeed; label: string; intervalMs: number }[] = [
  { value: 0.5, label: '0.5x', intervalMs: 1800 },
  { value: 1, label: '1x', intervalMs: 1050 },
  { value: 2, label: '2x', intervalMs: 520 },
];

const VIZ_KIND_META: Record<VizKind, { tag: string; label: string }> = {
  map: { tag: 'MAP', label: '列表映射' },
  filter: { tag: 'FILTER', label: '谓词过滤' },
  foldr: { tag: 'FOLDR', label: '右折叠' },
  foldl: { tag: 'FOLDL', label: '左折叠' },
  pipeline: { tag: 'PIPELINE', label: '函数组合管道' },
  comprehension: { tag: 'LIST COMP', label: '列表推导' },
  zipWith: { tag: 'ZIPWITH', label: '双列表配对' },
  'take-lazy': { tag: 'LAZY', label: '惰性按需流' },
  recursion: { tag: 'RECURSION', label: '等式递归栈' },
  generic: { tag: 'EVAL', label: '逐步求值' },
};

const RULE_KIND_CLASS: Record<VizStep['ruleKind'], string> = {
  input: 'rule-badge--info',
  transform: 'rule-badge--accent',
  predicate: 'rule-badge--warn',
  accumulate: 'rule-badge--accent',
  pipeline: 'rule-badge--info',
  lazy: 'rule-badge--warn',
  recursion: 'rule-badge--accent',
  result: 'rule-badge--ok',
};

const stageRef = ref<HTMLElement | null>(null);
const progressBarRef = ref<HTMLElement | null>(null);

const isPlaying = ref(false);
const speed = ref<PlaybackSpeed>(1);
const isScrubbing = ref(false);

// Non-reactive snapshot of previous step IDs so updating them does not cause extra re-renders
let prevOutputIds = new Set<string>();
let prevRejectedIds = new Set<string>();
let prevPipelineItemIds = new Set<string>();

let gsapCtx: gsap.Context | null = null;
let playTimer: ReturnType<typeof setInterval> | null = null;

const steps = computed<VizStep[]>(() => (props.result?.ok ? props.result.steps : []));
const totalSteps = computed(() => steps.value.length);

const safeStepIndex = computed(() => {
  if (totalSteps.value === 0) return 0;
  return Math.min(Math.max(0, props.currentStepIndex), totalSteps.value - 1);
});

const currentStep = computed<VizStep | null>(() => {
  if (totalSteps.value === 0) return null;
  return steps.value[safeStepIndex.value] ?? steps.value[0] ?? null;
});

const vizKind = computed<VizKind>(() => props.result?.vizKind ?? 'generic');
const vizMeta = computed(() => VIZ_KIND_META[vizKind.value] ?? VIZ_KIND_META.generic);

const progressPercent = computed(() => {
  if (totalSteps.value <= 1) return totalSteps.value === 1 ? 100 : 0;
  return (safeStepIndex.value / (totalSteps.value - 1)) * 100;
});

const canStepPrev = computed(() => totalSteps.value > 1 && safeStepIndex.value > 0);
const canStepNext = computed(
  () => totalSteps.value > 1 && safeStepIndex.value < totalSteps.value - 1,
);

const foldVariant = computed<'foldr' | 'foldl-strict' | 'foldl-lazy'>(() => {
  if (vizKind.value === 'foldr') return 'foldr';
  const expr = props.result?.expressionEvaluated ?? '';
  const title = props.result?.vizTitle ?? '';
  const stepAcc = currentStep.value?.accumulator;
  if (expr.includes("foldl'") || title.includes("foldl'") || stepAcc?.isThunk === false) {
    return 'foldl-strict';
  }
  return 'foldl-lazy';
});

const foldHeaderLabel = computed(() => {
  if (foldVariant.value === 'foldr') return '← foldr 右结合';
  if (foldVariant.value === 'foldl-strict') return "→ foldl' 严格 WHNF";
  return '→ foldl 左结合 Thunk 链';
});

const predicateVerdict = computed<'pass' | 'reject' | 'neutral'>(() => {
  const step = currentStep.value;
  if (!step) return 'neutral';
  const detail = step.transformDetail ?? '';
  if (/\bTrue\b|通过|保留|✓/i.test(detail)) return 'pass';
  if (/\bFalse\b|剔除|丢弃|未通过|×|✗/i.test(detail)) return 'reject';
  const activeIdx = step.activeInputIndex;
  const activeItem =
    activeIdx !== undefined ? step.inputItems?.[activeIdx] : step.inputItems?.find((i) => i.status === 'active');
  if (activeItem?.status === 'accepted') return 'pass';
  if (activeItem?.status === 'rejected') return 'reject';
  return 'neutral';
});

const expressionParts = computed(() => {
  const step = currentStep.value;
  if (!step) return { before: '', match: '', after: '', detachedHighlight: '' };
  const expr = step.expression || '';
  const hl = step.highlightExpr?.trim() ?? '';
  if (!hl) {
    return { before: expr, match: '', after: '', detachedHighlight: '' };
  }
  const idx = expr.indexOf(hl);
  if (idx === -1) {
    return { before: expr, match: '', after: '', detachedHighlight: hl };
  }
  return {
    before: expr.slice(0, idx),
    match: expr.slice(idx, idx + hl.length),
    after: expr.slice(idx + hl.length),
    detachedHighlight: '',
  };
});

const zipPairs = computed(() => {
  const step = currentStep.value;
  if (!step) return [];
  const primary = step.inputItems ?? [];
  const secondary = step.secondaryItems ?? [];
  const len = Math.max(primary.length, secondary.length);
  const pairs: {
    index: number;
    left?: VizListItem;
    right?: VizListItem;
    isActive: boolean;
    isDone: boolean;
  }[] = [];
  for (let i = 0; i < len; i += 1) {
    const left = primary[i];
    const right = secondary[i];
    const isActive =
      step.activeInputIndex === i ||
      left?.status === 'active' ||
      right?.status === 'active';
    const isDone =
      !isActive &&
      (left?.status === 'accepted' ||
        left?.status === 'accumulated' ||
        right?.status === 'accepted' ||
        right?.status === 'accumulated');
    pairs.push({ index: i, left, right, isActive, isDone });
  }
  return pairs;
});

function isItemActive(item: VizListItem, idx: number, step: VizStep): boolean {
  return item.status === 'active' || step.activeInputIndex === idx;
}

function isFreshOutput(item: VizListItem, idx: number, list: VizListItem[]): boolean {
  if (item.status === 'produced') return true;
  if (!prevOutputIds.has(item.id)) return true;
  return idx === list.length - 1 && prevOutputIds.size < list.length;
}

function isFreshRejected(item: VizListItem): boolean {
  return item.status === 'rejected' && !prevRejectedIds.has(item.id);
}

function isFreshPipelineItem(stageIdx: number, item: VizListItem, stageActive?: boolean): boolean {
  if (!stageActive) return false;
  if (item.status === 'produced') return true;
  return !prevPipelineItemIds.has(`${stageIdx}:${item.id}`);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function setStep(nextIndex: number): void {
  if (totalSteps.value === 0) return;
  const clamped = Math.min(Math.max(0, nextIndex), totalSteps.value - 1);
  emit('update:currentStepIndex', clamped);
}

function stopPlayback(): void {
  isPlaying.value = false;
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
}

function startPlaybackTimer(): void {
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
  const currentOption =
    SPEED_OPTIONS.find((opt) => opt.value === speed.value) ?? SPEED_OPTIONS[1];
  playTimer = setInterval(() => {
    if (!props.result?.ok || totalSteps.value <= 1) {
      stopPlayback();
      return;
    }
    if (safeStepIndex.value >= totalSteps.value - 1) {
      stopPlayback();
      return;
    }
    setStep(safeStepIndex.value + 1);
  }, currentOption.intervalMs);
}

function togglePlay(): void {
  if (!props.result?.ok || totalSteps.value <= 1) return;
  if (isPlaying.value) {
    stopPlayback();
    return;
  }
  if (safeStepIndex.value >= totalSteps.value - 1) {
    setStep(0);
  }
  isPlaying.value = true;
  startPlaybackTimer();
}

function handlePrev(): void {
  stopPlayback();
  if (canStepPrev.value) {
    setStep(safeStepIndex.value - 1);
  }
}

function handleNext(): void {
  stopPlayback();
  if (canStepNext.value) {
    setStep(safeStepIndex.value + 1);
  }
}

function handleReset(): void {
  stopPlayback();
  setStep(0);
}

function selectSpeed(nextSpeed: PlaybackSpeed): void {
  speed.value = nextSpeed;
  if (isPlaying.value) {
    startPlaybackTimer();
  }
}

function scrubToClientX(clientX: number): void {
  const bar = progressBarRef.value;
  if (!bar || totalSteps.value <= 1) return;
  const rect = bar.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const idx = Math.round(ratio * (totalSteps.value - 1));
  if (idx !== safeStepIndex.value) {
    setStep(idx);
  }
}

function onProgressPointerDown(event: PointerEvent): void {
  if (totalSteps.value <= 1) return;
  stopPlayback();
  isScrubbing.value = true;
  (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  scrubToClientX(event.clientX);
}

function onProgressPointerMove(event: PointerEvent): void {
  if (!isScrubbing.value) return;
  scrubToClientX(event.clientX);
}

function onProgressPointerUp(event: PointerEvent): void {
  if (!isScrubbing.value) return;
  isScrubbing.value = false;
  (event.currentTarget as HTMLElement | null)?.releasePointerCapture?.(event.pointerId);
}

function onProgressKeyDown(event: KeyboardEvent): void {
  if (totalSteps.value <= 1) return;
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    handlePrev();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    handleNext();
  } else if (event.key === 'Home') {
    event.preventDefault();
    handleReset();
  } else if (event.key === 'End') {
    event.preventDefault();
    stopPlayback();
    setStep(totalSteps.value - 1);
  }
}

function snapshotCurrentIds(step: VizStep | null): void {
  const outIds = new Set<string>();
  const rejIds = new Set<string>();
  const pipeIds = new Set<string>();
  if (step) {
    for (const item of step.outputItems ?? []) outIds.add(item.id);
    for (const item of step.inputItems ?? []) {
      if (item.status === 'rejected') rejIds.add(item.id);
    }
    step.pipelineStages?.forEach((stage, sIdx) => {
      for (const item of stage.items) {
        pipeIds.add(`${sIdx}:${item.id}`);
      }
    });
  }
  prevOutputIds = outIds;
  prevRejectedIds = rejIds;
  prevPipelineItemIds = pipeIds;
}

function runStepAnimation(): void {
  const stage = stageRef.value;
  if (!stage) return;

  gsapCtx?.revert();
  gsapCtx = null;

  if (prefersReducedMotion()) {
    snapshotCurrentIds(currentStep.value);
    return;
  }

  gsapCtx = gsap.context(() => {
    const activeTokens = stage.querySelectorAll<HTMLElement>('.viz-token--active');
    if (activeTokens.length > 0) {
      gsap.fromTo(
        activeTokens,
        { scale: 0.96, y: 2, opacity: 0.85 },
        {
          scale: 1.06,
          y: -3,
          opacity: 1,
          duration: 0.32,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const chambers = stage.querySelectorAll<HTMLElement>('.viz-chamber');
    if (chambers.length > 0) {
      gsap.fromTo(
        chambers,
        { scale: 0.96, opacity: 0.7 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.3,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const transformPills = stage.querySelectorAll<HTMLElement>('.viz-transform-pill');
    if (transformPills.length > 0) {
      gsap.fromTo(
        transformPills,
        { y: -4, scale: 0.94, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'back.out(1.3)',
          overwrite: 'auto',
        },
      );
    }

    const freshOutputs = stage.querySelectorAll<HTMLElement>('.viz-token--fresh-output');
    if (freshOutputs.length > 0) {
      gsap.fromTo(
        freshOutputs,
        { y: -10, scale: 0.88, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.38,
          stagger: 0.04,
          ease: 'back.out(1.4)',
          overwrite: 'auto',
        },
      );
    }

    const freshRejected = stage.querySelectorAll<HTMLElement>('.viz-token--fresh-rejected');
    if (freshRejected.length > 0) {
      gsap.fromTo(
        freshRejected,
        { y: 0, opacity: 0.82 },
        {
          y: 6,
          opacity: 0.35,
          duration: 0.34,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const accumulatorCards = stage.querySelectorAll<HTMLElement>('.viz-acc-pulse');
    if (accumulatorCards.length > 0) {
      gsap.fromTo(
        accumulatorCards,
        { scale: 0.97, opacity: 0.76 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.3,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const activeFrames = stage.querySelectorAll<HTMLElement>('.viz-frame--active');
    if (activeFrames.length > 0) {
      gsap.fromTo(
        activeFrames,
        { x: -6, scale: 0.97, opacity: 0.72 },
        {
          x: 0,
          scale: 1,
          opacity: 1,
          duration: 0.32,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const resolvedBadges = stage.querySelectorAll<HTMLElement>('.viz-frame-return');
    if (resolvedBadges.length > 0) {
      gsap.fromTo(
        resolvedBadges,
        { scale: 0.9, opacity: 0.6 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'back.out(1.3)',
          overwrite: 'auto',
        },
      );
    }

    const activePipelineLanes = stage.querySelectorAll<HTMLElement>('.viz-pipeline-lane--active');
    if (activePipelineLanes.length > 0) {
      gsap.fromTo(
        activePipelineLanes,
        { scale: 0.985, opacity: 0.8 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const activeZipPairs = stage.querySelectorAll<HTMLElement>('.viz-zip-pair--active');
    if (activeZipPairs.length > 0) {
      gsap.fromTo(
        activeZipPairs,
        { y: 2, scale: 0.96, opacity: 0.8 },
        {
          y: -3,
          scale: 1.05,
          opacity: 1,
          duration: 0.32,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }
  }, stage);

  snapshotCurrentIds(currentStep.value);
}

watch(
  () => props.result,
  async (nextResult) => {
    stopPlayback();
    prevOutputIds = new Set();
    prevRejectedIds = new Set();
    prevPipelineItemIds = new Set();
    if (nextResult?.ok) {
      await nextTick();
      runStepAnimation();
    } else {
      gsapCtx?.revert();
      gsapCtx = null;
    }
  },
);

watch(
  safeStepIndex,
  async () => {
    if (!props.result?.ok) return;
    await nextTick();
    runStepAnimation();
  },
);

onMounted(async () => {
  if (props.result?.ok) {
    await nextTick();
    runStepAnimation();
  }
});

onUnmounted(() => {
  stopPlayback();
  gsapCtx?.revert();
  gsapCtx = null;
});
</script>

<template>
  <section class="ev-root" aria-label="Evaluation Visualizer 求值可视化">
    <!-- Empty State -->
    <div v-if="!result" class="ev-state-card ev-state-card--empty">
      <div class="ev-state-icon">
        <Sparkles :size="18" />
      </div>
      <h3 class="ev-state-title">函数式求值可视化</h3>
      <p class="ev-state-desc">
        点击顶部「运行」或按 <kbd>Ctrl+Enter</kbd> 启动求值可视化，逐步观看 Haskell 数据流变换。
      </p>
      <div class="ev-hint-chips">
        <span class="ev-hint-chip">map (*2) [1,2,3]</span>
        <span class="ev-hint-chip">filter even [1..6]</span>
        <span class="ev-hint-chip">foldr / foldl</span>
        <span class="ev-hint-chip">(map (+1) . filter even)</span>
        <span class="ev-hint-chip">take 5 [1..]</span>
      </div>
    </div>

    <!-- Error / Diagnostic State -->
    <div v-else-if="!result.ok" class="ev-state-card ev-state-card--error" role="alert">
      <div class="ev-state-icon ev-state-icon--error">
        <AlertTriangle :size="18" />
      </div>
      <h3 class="ev-state-title">求值中断 · 发现 {{ result.diagnostics.length || 1 }} 处问题</h3>
      <p v-if="result.diagnostics[0]" class="ev-error-preview">
        <span class="ev-error-loc">
          第 {{ result.diagnostics[0].line }} 行第 {{ result.diagnostics[0].column }} 列
        </span>
        <span class="ev-error-msg">{{ result.diagnostics[0].message }}</span>
      </p>
      <p class="ev-state-desc">
        请前往右侧「结果与解释」或底部「Problems」面板查看详细诊断，点击条目即可直接跳转并聚焦至代码出错位置。
      </p>
    </div>

    <!-- Active Evaluation Visualizer -->
    <div v-else class="ev-shell">
      <!-- Compact Stage Header -->
      <header class="ev-header">
        <div class="ev-header-main">
          <span class="ev-kind-pill">{{ vizMeta.tag }}</span>
          <div class="ev-header-titles">
            <h3 class="ev-title">{{ result.vizTitle || vizMeta.label }}</h3>
            <p v-if="result.vizSubtitle" class="ev-subtitle">{{ result.vizSubtitle }}</p>
          </div>
        </div>
        <div class="ev-header-meta">
          <span v-if="result.inferredType" class="ev-type-pill" :title="result.inferredType">
            :: {{ result.inferredType }}
          </span>
        </div>
      </header>

      <!-- GSAP Visual Stage -->
      <div v-if="currentStep" ref="stageRef" class="ev-stage" :data-viz-kind="vizKind">
        <!-- 1. MAP STAGE -->
        <div v-if="vizKind === 'map'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输入列表 Input</span>
              <span v-if="currentStep.inputItems" class="viz-lane-count">
                {{ currentStep.inputItems.length }} 项
              </span>
            </div>
            <div class="viz-list-shell">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--idle': !isItemActive(item, idx, currentStep) && (!item.status || item.status === 'idle'),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span v-if="item.status === 'accepted' && !isItemActive(item, idx, currentStep)" class="viz-token-mark">
                    <Check :size="10" />
                  </span>
                </div>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">空列表</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-chamber viz-chamber--map">
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">函数映射节点</span>
              <span class="viz-op-badge">{{ currentStep.operatorLabel || 'f' }}</span>
            </div>
            <div v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </div>
            <div v-else class="viz-chamber-muted">{{ currentStep.title }}</div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>结果列表 Output</span>
              <span v-if="currentStep.outputItems" class="viz-lane-count">
                {{ currentStep.outputItems.length }} 项
              </span>
            </div>
            <div class="viz-list-shell viz-list-shell--output">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">待生成…</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 2. FILTER STAGE -->
        <div v-else-if="vizKind === 'filter'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输入列表 Input</span>
              <span class="viz-lane-count">{{ currentStep.inputItems?.length ?? 0 }} 项</span>
            </div>
            <div class="viz-list-shell">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--rejected': item.status === 'rejected',
                    'viz-token--fresh-rejected': isFreshRejected(item),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span v-if="item.status === 'accepted'" class="viz-token-mark viz-token-mark--ok">
                    <Check :size="10" />
                  </span>
                  <span v-else-if="item.status === 'rejected'" class="viz-token-mark viz-token-mark--reject">
                    <X :size="10" />
                  </span>
                </div>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber viz-chamber--filter"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">
                <Filter :size="11" /> 谓词判定门
              </span>
              <span class="viz-op-badge">{{ currentStep.operatorLabel || 'p' }}</span>
            </div>
            <div class="viz-verdict-row">
              <span v-if="currentStep.transformDetail" class="viz-transform-pill">
                {{ currentStep.transformDetail }}
              </span>
              <span
                v-if="predicateVerdict === 'pass'"
                class="viz-verdict-badge viz-verdict-badge--pass"
              >
                True ✓ 通过
              </span>
              <span
                v-else-if="predicateVerdict === 'reject'"
                class="viz-verdict-badge viz-verdict-badge--reject"
              >
                False × 剔除
              </span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>通过列表 Output</span>
              <span class="viz-lane-count">{{ currentStep.outputItems?.length ?? 0 }} 项</span>
            </div>
            <div class="viz-list-shell viz-list-shell--output">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">尚未通过项…</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 3. FOLDR / FOLDL STAGE -->
        <div v-else-if="vizKind === 'foldr' || vizKind === 'foldl'" class="viz-layout viz-layout--fold">
          <div class="viz-fold-banner" :class="`viz-fold-banner--${foldVariant}`">
            <span class="viz-fold-dir-pill">
              <ArrowLeft v-if="foldVariant === 'foldr'" :size="12" />
              <ArrowRight v-else :size="12" />
              {{ foldHeaderLabel }}
            </span>
            <span v-if="currentStep.operatorLabel" class="viz-op-badge">
              {{ currentStep.operatorLabel }}
            </span>
          </div>

          <div v-if="currentStep.inputItems?.length" class="viz-lane">
            <div class="viz-lane-label">
              <span>待归约序列</span>
              <span class="viz-lane-count">
                {{ foldVariant === 'foldr' ? '从右端基值回代' : '从左端依次折叠' }}
              </span>
            </div>
            <div class="viz-list-shell">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.inputItems"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accumulated': !isItemActive(item, idx, currentStep) && (item.status === 'accumulated' || item.status === 'accepted'),
                    'viz-token--thunk': item.status === 'thunk',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <!-- Accumulator / Reduction Register -->
          <div
            v-if="currentStep.accumulator"
            class="viz-acc-card viz-acc-pulse"
            :class="{
              'viz-acc-card--thunk': currentStep.accumulator.isThunk,
              'viz-acc-card--strict': !currentStep.accumulator.isThunk,
            }"
          >
            <div class="viz-acc-header">
              <span class="viz-acc-label">{{ currentStep.accumulator.label || '累加器 / 归约寄存器' }}</span>
              <span
                class="viz-acc-mode-badge"
                :class="currentStep.accumulator.isThunk ? 'viz-badge--thunk' : 'viz-badge--whnf'"
              >
                {{ currentStep.accumulator.isThunk ? 'Thunk 延迟链' : 'WHNF 严格值' }}
              </span>
            </div>
            <div class="viz-acc-value">{{ currentStep.accumulator.value }}</div>
            <div v-if="currentStep.accumulator.expr" class="viz-acc-expr">
              {{ currentStep.accumulator.expr }}
            </div>
          </div>

          <!-- Current Binary Reduction Box -->
          <div v-if="currentStep.transformDetail" class="viz-chamber viz-chamber--fold">
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">当前二元归约</span>
              <span v-if="currentStep.operatorLabel" class="viz-op-badge">
                {{ currentStep.operatorLabel }}
              </span>
            </div>
            <div class="viz-transform-pill">{{ currentStep.transformDetail }}</div>
          </div>
        </div>

        <!-- 4. PIPELINE STAGE -->
        <div v-else-if="vizKind === 'pipeline'" class="viz-layout viz-layout--pipeline">
          <template v-if="currentStep.pipelineStages?.length">
            <div
              v-for="(stage, sIdx) in currentStep.pipelineStages"
              :key="`${sIdx}-${stage.label}`"
              class="viz-pipeline-block"
            >
              <div
                class="viz-pipeline-lane"
                :class="{ 'viz-pipeline-lane--active': stage.active }"
              >
                <div class="viz-pipeline-lane-head">
                  <span class="viz-stage-idx">S{{ sIdx }}</span>
                  <span class="viz-stage-label">{{ stage.label }}</span>
                  <span v-if="stage.active" class="viz-stage-active-dot">当前阶段</span>
                </div>
                <div class="viz-list-shell viz-list-shell--compact">
                  <span class="viz-bracket">[</span>
                  <div class="viz-token-row">
                    <div
                      v-for="item in stage.items"
                      :key="item.id"
                      class="viz-token viz-token--sm"
                      :class="{
                        'viz-token--active': item.status === 'active',
                        'viz-token--accepted': item.status === 'accepted',
                        'viz-token--rejected': item.status === 'rejected',
                        'viz-token--output': stage.active && item.status === 'produced',
                        'viz-token--fresh-output': isFreshPipelineItem(sIdx, item, stage.active),
                      }"
                    >
                      <span class="viz-token-val">{{ item.value }}</span>
                      <span v-if="item.mappedValue" class="viz-token-mapped">→{{ item.mappedValue }}</span>
                    </div>
                    <span v-if="!stage.items.length" class="viz-empty-list">等待流入…</span>
                  </div>
                  <span class="viz-bracket">]</span>
                </div>
              </div>
              <div
                v-if="sIdx < currentStep.pipelineStages.length - 1"
                class="viz-flow-connector viz-flow-connector--tight"
              >
                <ArrowDown :size="12" class="viz-flow-arrow" />
              </div>
            </div>
          </template>
          <template v-else>
            <div v-if="currentStep.inputItems?.length" class="viz-lane">
              <div class="viz-lane-label"><span>输入列表</span></div>
              <div class="viz-list-shell viz-list-shell--compact">
                <span class="viz-bracket">[</span>
                <div class="viz-token-row">
                  <div
                    v-for="(item, idx) in currentStep.inputItems"
                    :key="item.id"
                    class="viz-token viz-token--sm"
                    :class="{ 'viz-token--active': isItemActive(item, idx, currentStep) }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
            <div v-if="currentStep.outputItems?.length" class="viz-lane">
              <div class="viz-lane-label"><span>阶段输出</span></div>
              <div class="viz-list-shell viz-list-shell--compact viz-list-shell--output">
                <span class="viz-bracket">[</span>
                <div class="viz-token-row">
                  <div
                    v-for="(item, idx) in currentStep.outputItems"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--output"
                    :class="{
                      'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
          </template>
          <div v-if="currentStep.transformDetail" class="viz-chamber viz-chamber--inline">
            <span class="viz-chamber-kicker">
              <Workflow :size="11" /> 阶段变换
            </span>
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>
        </div>

        <!-- 5. ZIPWITH STAGE -->
        <div v-else-if="vizKind === 'zipWith'" class="viz-layout viz-layout--zip">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>双输入对齐配对 (List A ∥ List B)</span>
              <span class="viz-lane-count">{{ zipPairs.length }} 对</span>
            </div>
            <div class="viz-zip-grid">
              <div
                v-for="pair in zipPairs"
                :key="pair.index"
                class="viz-zip-pair"
                :class="{
                  'viz-zip-pair--active': pair.isActive,
                  'viz-zip-pair--done': pair.isDone,
                }"
              >
                <div class="viz-zip-cell">
                  <span class="viz-zip-tag">A</span>
                  <span class="viz-token-val">{{ pair.left?.value ?? '—' }}</span>
                </div>
                <span class="viz-zip-link">∥</span>
                <div class="viz-zip-cell">
                  <span class="viz-zip-tag">B</span>
                  <span class="viz-token-val">{{ pair.right?.value ?? '—' }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-chamber viz-chamber--zip">
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">二元算子汇合</span>
              <span class="viz-op-badge">{{ currentStep.operatorLabel || 'f' }}</span>
            </div>
            <div v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>结果列表 Output</span>
              <span class="viz-lane-count">{{ currentStep.outputItems?.length ?? 0 }} 项</span>
            </div>
            <div class="viz-list-shell viz-list-shell--output">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">待汇合…</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 6. COMPREHENSION & TAKE-LAZY STAGE -->
        <div
          v-else-if="vizKind === 'comprehension' || vizKind === 'take-lazy'"
          class="viz-layout viz-layout--lanes"
        >
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <InfinityIcon v-if="vizKind === 'take-lazy'" :size="12" />
                <Layers v-else :size="12" />
                {{ vizKind === 'take-lazy' ? '惰性生成器流 (Thunk Tail)' : '生成器数据源 (Generator)' }}
              </span>
              <span class="viz-lane-count">{{ currentStep.inputItems?.length ?? 0 }} 节点</span>
            </div>
            <div class="viz-list-shell">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--rejected': item.status === 'rejected',
                    'viz-token--fresh-rejected': isFreshRejected(item),
                    'viz-token--thunk': item.status === 'thunk',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span v-if="item.status === 'thunk'" class="viz-thunk-tag">Thunk</span>
                  <span v-else-if="item.note" class="viz-token-note">{{ item.note }}</span>
                </div>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">
                {{ vizKind === 'take-lazy' ? '按需提取门控 (Demand)' : '守卫与投影 (Guard & Output)' }}
              </span>
              <span v-if="currentStep.operatorLabel" class="viz-op-badge">
                {{ currentStep.operatorLabel }}
              </span>
            </div>
            <div v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="13" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输出流 (Materialized Output)</span>
              <span class="viz-lane-count">{{ currentStep.outputItems?.length ?? 0 }} 项</span>
            </div>
            <div class="viz-list-shell viz-list-shell--output">
              <span class="viz-bracket">[</span>
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">按需等待求值…</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 7. RECURSION CALL STACK STAGE -->
        <div v-else-if="vizKind === 'recursion'" class="viz-layout viz-layout--recursion">
          <div class="viz-lane-label">
            <span class="viz-lane-label-icon">
              <GitBranch :size="12" /> 等式调用栈 (Call Stack)
            </span>
            <span class="viz-lane-count">{{ currentStep.callStack?.length ?? 0 }} 帧</span>
          </div>

          <div v-if="currentStep.callStack?.length" class="viz-callstack">
            <div
              v-for="(frame, fIdx) in currentStep.callStack"
              :key="`${fIdx}-${frame.depth}-${frame.call}`"
              class="viz-frame"
              :class="`viz-frame--${frame.state}`"
              :style="{ marginLeft: `${Math.min(frame.depth, 5) * 14}px` }"
            >
              <div class="viz-frame-left">
                <span class="viz-frame-depth">d{{ frame.depth }}</span>
                <code class="viz-frame-call">{{ frame.call }}</code>
              </div>
              <div class="viz-frame-right">
                <span v-if="frame.state === 'resolved' && frame.result !== undefined" class="viz-frame-return">
                  ⇒ {{ frame.result }}
                </span>
                <span v-else-if="frame.state === 'active'" class="viz-frame-pill viz-frame-pill--active">
                  归约中
                </span>
                <span v-else class="viz-frame-pill viz-frame-pill--pending">
                  挂起
                </span>
              </div>
            </div>
          </div>

          <div v-if="currentStep.transformDetail" class="viz-chamber viz-chamber--inline">
            <span class="viz-chamber-kicker">{{ currentStep.operatorLabel || '等式展开' }}</span>
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>
        </div>

        <!-- 8. GENERIC REDUCTION STAGE -->
        <div v-else class="viz-layout viz-layout--generic">
          <div class="viz-chamber viz-chamber--generic">
            <div class="viz-chamber-head">
              <span class="viz-chamber-kicker">{{ currentStep.title || '等式归约步骤' }}</span>
              <span v-if="currentStep.operatorLabel" class="viz-op-badge">
                {{ currentStep.operatorLabel }}
              </span>
            </div>
            <div v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </div>
            <div v-else class="viz-generic-expr">{{ currentStep.expression }}</div>
          </div>

          <div v-if="currentStep.outputItems?.length" class="viz-lane">
            <div class="viz-lane-label">
              <span>当前值</span>
            </div>
            <div class="viz-list-shell viz-list-shell--output">
              <div class="viz-token-row">
                <div
                  v-for="(item, idx) in currentStep.outputItems"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Interactive Transport & Playback Controls -->
      <div class="ev-transport">
        <div class="ev-transport-row">
          <div class="ev-transport-actions">
            <button
              type="button"
              class="ev-btn ev-btn--primary"
              :disabled="totalSteps <= 1"
              :aria-label="isPlaying ? '暂停播放' : '自动播放'"
              @click="togglePlay"
            >
              <Pause v-if="isPlaying" :size="13" />
              <Play v-else :size="13" />
              <span>{{ isPlaying ? '暂停' : '播放' }}</span>
            </button>

            <button
              type="button"
              class="ev-btn ev-btn--icon"
              :disabled="!canStepPrev"
              title="上一步"
              aria-label="上一步"
              @click="handlePrev"
            >
              <ChevronLeft :size="15" />
            </button>

            <button
              type="button"
              class="ev-btn ev-btn--icon"
              :disabled="!canStepNext"
              title="下一步"
              aria-label="下一步"
              @click="handleNext"
            >
              <ChevronRight :size="15" />
            </button>

            <button
              type="button"
              class="ev-btn ev-btn--icon"
              :disabled="safeStepIndex === 0 && !isPlaying"
              title="重置到第 1 步"
              aria-label="重置"
              @click="handleReset"
            >
              <RotateCcw :size="13" />
            </button>
          </div>

          <div class="ev-speed-group" role="group" aria-label="播放倍速">
            <button
              v-for="opt in SPEED_OPTIONS"
              :key="opt.value"
              type="button"
              class="ev-speed-btn"
              :class="{ 'ev-speed-btn--active': speed === opt.value }"
              @click="selectSpeed(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- Progress Scrubber + Step Counter -->
        <div class="ev-progress-row">
          <div
            ref="progressBarRef"
            class="ev-scrubber"
            role="slider"
            tabindex="0"
            aria-label="求值步骤进度条"
            :aria-valuemin="1"
            :aria-valuemax="Math.max(1, totalSteps)"
            :aria-valuenow="safeStepIndex + 1"
            @pointerdown="onProgressPointerDown"
            @pointermove="onProgressPointerMove"
            @pointerup="onProgressPointerUp"
            @pointercancel="onProgressPointerUp"
            @keydown="onProgressKeyDown"
          >
            <div class="ev-scrubber-track">
              <div class="ev-scrubber-fill" :style="{ width: `${progressPercent}%` }" />
              <div
                v-if="totalSteps > 1 && totalSteps <= 16"
                class="ev-scrubber-ticks"
                aria-hidden="true"
              >
                <span
                  v-for="n in totalSteps"
                  :key="n"
                  class="ev-scrubber-tick"
                  :class="{ 'ev-scrubber-tick--passed': n - 1 <= safeStepIndex }"
                  :style="{ left: `${((n - 1) / (totalSteps - 1)) * 100}%` }"
                />
              </div>
              <div class="ev-scrubber-thumb" :style="{ left: `${progressPercent}%` }" />
            </div>
          </div>
          <span class="ev-step-counter">
            Step {{ totalSteps > 0 ? safeStepIndex + 1 : 0 }} / {{ totalSteps }}
          </span>
        </div>
      </div>

      <!-- Current Step Expression & Pedagogical Explanation -->
      <div v-if="currentStep" class="ev-footer-info">
        <div class="ev-expr-strip">
          <div class="ev-expr-strip-head">
            <span class="ev-rule-badge" :class="RULE_KIND_CLASS[currentStep.ruleKind]">
              {{ currentStep.rule }}
            </span>
            <span v-if="expressionParts.detachedHighlight" class="ev-detached-hl">
              {{ expressionParts.detachedHighlight }}
            </span>
          </div>
          <code class="ev-expr-code">
            <span>{{ expressionParts.before }}</span>
            <mark v-if="expressionParts.match" class="ev-expr-highlight">{{ expressionParts.match }}</mark>
            <span>{{ expressionParts.after }}</span>
          </code>
        </div>

        <div class="ev-explanation-box">
          <div class="ev-explanation-title">{{ currentStep.title }}</div>
          <p class="ev-explanation-text">{{ currentStep.explanation }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ev-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  color: var(--ink-primary);
  font-family: var(--font-sans);
  overflow-x: hidden;
}

/* ---------- Empty & Error States ---------- */
.ev-state-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 1.15rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  box-shadow: var(--shadow-card);
}

.ev-state-card--error {
  border-color: rgba(166, 52, 52, 0.28);
  background: var(--semantic-error-soft);
}

.ev-state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: var(--accent);
}

.ev-state-icon--error {
  background: rgba(166, 52, 52, 0.14);
  color: var(--semantic-error);
}

.ev-state-title {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 650;
  color: var(--ink-primary);
  line-height: 1.3;
}

.ev-state-desc {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.ev-state-desc kbd {
  display: inline-block;
  padding: 0.08rem 0.35rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  border-radius: 4px;
  border: 1px solid var(--border-strong);
  background: var(--bg-elevated);
  color: var(--ink-primary);
}

.ev-hint-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.15rem;
}

.ev-hint-chip {
  padding: 0.18rem 0.48rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--ink-secondary);
}

.ev-error-preview {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  width: 100%;
  margin: 0;
  padding: 0.55rem 0.68rem;
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  font-size: 0.76rem;
}

.ev-error-loc {
  font-family: var(--font-mono);
  font-size: 0.71rem;
  font-weight: 600;
  color: var(--semantic-error);
}

.ev-error-msg {
  color: var(--ink-primary);
  line-height: 1.45;
  word-break: break-word;
}

/* ---------- Main Visualizer Shell ---------- */
.ev-shell {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  min-width: 0;
}

.ev-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  min-width: 0;
}

.ev-header-main {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  min-width: 0;
  flex: 1;
}

.ev-kind-pill {
  flex-shrink: 0;
  margin-top: 1px;
  padding: 0.16rem 0.44rem;
  border-radius: 4px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.ev-header-titles {
  min-width: 0;
}

.ev-title {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 650;
  color: var(--ink-primary);
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ev-subtitle {
  margin: 0.1rem 0 0;
  font-size: 0.73rem;
  color: var(--ink-muted);
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ev-header-meta {
  flex-shrink: 0;
  max-width: 44%;
}

.ev-type-pill {
  display: inline-block;
  max-width: 100%;
  padding: 0.16rem 0.46rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------- Visual Stage Surface ---------- */
.ev-stage {
  position: relative;
  padding: 0.78rem 0.82rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  box-shadow: var(--shadow-card);
  min-width: 0;
  overflow: hidden;
}

.viz-layout {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.viz-lane {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.viz-lane-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.71rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.viz-lane-label-icon {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.viz-lane-count {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--ink-muted);
}

.viz-list-shell {
  display: flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.46rem 0.55rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  min-height: 40px;
  min-width: 0;
}

.viz-list-shell--compact {
  padding: 0.34rem 0.46rem;
  min-height: 34px;
}

.viz-list-shell--output {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.viz-bracket {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--ink-muted);
  user-select: none;
}

.viz-token-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.34rem;
  min-width: 0;
  flex: 1;
}

.viz-empty-list {
  font-size: 0.73rem;
  font-style: italic;
  color: var(--ink-muted);
}

/* ---------- Token Chips ---------- */
.viz-token {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  padding: 0.2rem 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 550;
  line-height: 1.25;
  will-change: transform, opacity;
  max-width: 100%;
  word-break: break-word;
}

.viz-token--sm {
  padding: 0.14rem 0.42rem;
  font-size: 0.73rem;
}

.viz-token--active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: 0 4px 12px -6px var(--accent);
  font-weight: 700;
}

.viz-token--accepted {
  border-color: rgba(38, 106, 74, 0.34);
  background: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.viz-token--accumulated {
  border-color: var(--border-subtle);
  background: var(--bg-elevated);
  color: var(--ink-muted);
}

.viz-token--rejected {
  border-style: dashed;
  border-color: rgba(166, 52, 52, 0.35);
  background: var(--semantic-error-soft);
  color: var(--ink-muted);
  text-decoration: line-through;
  opacity: 0.38;
  transform: translateY(4px);
}

.viz-token--output {
  border-color: var(--accent-border);
  background: var(--bg-surface);
  color: var(--ink-primary);
}

.viz-token--produced {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 700;
}

.viz-token--thunk {
  border-style: dashed;
  border-color: var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
}

.viz-token-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
}

.viz-token-mark--ok {
  background: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.viz-token-mark--reject {
  background: var(--semantic-error-soft);
  color: var(--semantic-error);
}

.viz-thunk-tag,
.viz-token-note {
  font-size: 0.62rem;
  font-family: var(--font-sans);
  font-weight: 600;
  opacity: 0.85;
}

.viz-token-mapped {
  font-size: 0.68rem;
  color: var(--accent);
  font-weight: 650;
}

/* ---------- Flow Connectors & Transformation Chamber ---------- */
.viz-flow-connector {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
  color: var(--ink-muted);
}

.viz-flow-connector--tight {
  margin: -0.1rem 0;
}

.viz-flow-line {
  width: 1px;
  height: 6px;
  background: var(--border-strong);
}

.viz-flow-arrow {
  color: var(--accent);
}

.viz-chamber {
  display: flex;
  flex-direction: column;
  gap: 0.34rem;
  padding: 0.56rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent-border);
  background: var(--bg-elevated);
  will-change: transform, opacity;
  min-width: 0;
}

.viz-chamber--pass {
  border-color: rgba(38, 106, 74, 0.42);
  background: var(--semantic-ok-soft);
}

.viz-chamber--reject {
  border-color: rgba(166, 52, 52, 0.34);
  background: var(--semantic-error-soft);
}

.viz-chamber--inline {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.44rem 0.6rem;
}

.viz-chamber-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.viz-chamber-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--ink-secondary);
}

.viz-op-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.46rem;
  border-radius: 4px;
  background: var(--bg-code);
  color: var(--ink-code);
  font-family: var(--font-mono);
  font-size: 0.74rem;
  font-weight: 600;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.viz-transform-pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  padding: 0.22rem 0.54rem;
  border-radius: 5px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  word-break: break-word;
  max-width: 100%;
}

.viz-chamber-muted {
  font-size: 0.76rem;
  color: var(--ink-secondary);
}

.viz-verdict-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.viz-verdict-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.16rem 0.48rem;
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
}

.viz-verdict-badge--pass {
  background: var(--semantic-ok);
  color: var(--accent-contrast);
}

.viz-verdict-badge--reject {
  background: var(--semantic-error);
  color: #fcfbf8;
}

/* ---------- Fold Layout ---------- */
.viz-fold-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  padding: 0.36rem 0.56rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
}

.viz-fold-dir-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  font-family: var(--font-mono);
  font-size: 0.73rem;
  font-weight: 650;
  color: var(--accent);
}

.viz-fold-banner--foldl-lazy .viz-fold-dir-pill {
  color: var(--semantic-warn);
}

.viz-fold-banner--foldl-strict .viz-fold-dir-pill {
  color: var(--semantic-ok);
}

.viz-acc-card {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.58rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-canvas);
  will-change: transform, opacity;
}

.viz-acc-card--thunk {
  border-color: var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
}

.viz-acc-card--strict {
  border-color: rgba(38, 106, 74, 0.36);
  background: var(--semantic-ok-soft);
}

.viz-acc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.viz-acc-label {
  font-size: 0.71rem;
  font-weight: 650;
  color: var(--ink-secondary);
}

.viz-acc-mode-badge {
  padding: 0.1rem 0.42rem;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 700;
}

.viz-badge--thunk {
  background: var(--semantic-warn);
  color: #fcfbf8;
}

.viz-badge--whnf {
  background: var(--semantic-ok);
  color: var(--accent-contrast);
}

.viz-acc-value {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink-primary);
  word-break: break-word;
}

.viz-acc-expr {
  padding: 0.26rem 0.46rem;
  border-radius: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  font-family: var(--font-mono);
  font-size: 0.73rem;
  color: var(--ink-secondary);
  word-break: break-all;
}

/* ---------- Pipeline Layout ---------- */
.viz-pipeline-block {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.viz-pipeline-lane {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.44rem 0.52rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.viz-pipeline-lane--active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.viz-pipeline-lane-head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.viz-stage-idx {
  flex-shrink: 0;
  padding: 0.08rem 0.34rem;
  border-radius: 4px;
  background: var(--bg-elevated);
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 700;
  color: var(--ink-secondary);
}

.viz-pipeline-lane--active .viz-stage-idx {
  background: var(--accent);
  color: var(--accent-contrast);
}

.viz-stage-label {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.viz-stage-active-dot {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--accent);
}

/* ---------- ZipWith Layout ---------- */
.viz-zip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.46rem 0.52rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.viz-zip-pair {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.14rem;
  padding: 0.3rem 0.44rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  min-width: 48px;
  will-change: transform, opacity;
}

.viz-zip-pair--active {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: 0 4px 12px -6px var(--accent);
}

.viz-zip-pair--done {
  opacity: 0.62;
  background: var(--bg-elevated);
}

.viz-zip-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  font-weight: 600;
}

.viz-zip-tag {
  font-size: 0.6rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.viz-zip-link {
  font-size: 0.65rem;
  line-height: 1;
  color: var(--accent);
}

/* ---------- Recursion Call Stack Layout ---------- */
.viz-callstack {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  max-height: 210px;
  overflow-y: auto;
  padding-right: 0.15rem;
}

.viz-frame {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  padding: 0.36rem 0.54rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--border-strong);
  background: var(--bg-canvas);
  min-width: 0;
  will-change: transform, opacity;
}

.viz-frame--active {
  border-color: var(--accent-border);
  border-left-color: var(--accent);
  background: var(--accent-soft);
}

.viz-frame--resolved {
  border-color: rgba(38, 106, 74, 0.26);
  border-left-color: var(--semantic-ok);
  background: var(--semantic-ok-soft);
}

.viz-frame-left {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  min-width: 0;
}

.viz-frame-depth {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.64rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.viz-frame-call {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.viz-frame-right {
  flex-shrink: 0;
}

.viz-frame-return {
  display: inline-block;
  padding: 0.1rem 0.38rem;
  border-radius: 4px;
  background: var(--semantic-ok);
  color: var(--accent-contrast);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
}

.viz-frame-pill {
  display: inline-block;
  padding: 0.08rem 0.36rem;
  border-radius: 999px;
  font-size: 0.64rem;
  font-weight: 650;
}

.viz-frame-pill--active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.viz-frame-pill--pending {
  background: var(--bg-elevated);
  color: var(--ink-muted);
}

/* ---------- Generic Layout ---------- */
.viz-generic-expr {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-primary);
  word-break: break-word;
}

/* ---------- Transport & Playback Bar ---------- */
.ev-transport {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
  padding: 0.56rem 0.66rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.ev-transport-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.ev-transport-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
}

.ev-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  height: 28px;
  padding: 0 0.56rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.ev-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--bg-canvas);
}

.ev-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.ev-btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
  padding: 0 0.68rem;
}

.ev-btn--primary:hover:not(:disabled) {
  border-color: var(--accent-hover);
  background: var(--accent-hover);
  color: var(--accent-contrast);
}

.ev-btn--icon {
  width: 28px;
  padding: 0;
}

.ev-speed-group {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.ev-speed-btn {
  height: 22px;
  padding: 0 0.44rem;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.69rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.ev-speed-btn:hover {
  color: var(--ink-primary);
}

.ev-speed-btn--active {
  background: var(--accent);
  color: var(--accent-contrast);
}

/* ---------- Progress Scrubber ---------- */
.ev-progress-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.ev-scrubber {
  flex: 1;
  min-width: 0;
  padding: 6px 0;
  cursor: pointer;
  touch-action: none;
  outline: none;
}

.ev-scrubber:focus-visible .ev-scrubber-track {
  outline: 2px solid var(--focus-ring-color);
  outline-offset: 2px;
}

.ev-scrubber-track {
  position: relative;
  height: 6px;
  border-radius: 999px;
  background: var(--bg-elevated);
}

.ev-scrubber-fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 999px;
  background: var(--accent);
  transition: width 140ms var(--ease-out-quart);
}

.ev-scrubber-ticks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.ev-scrubber-tick {
  position: absolute;
  top: 50%;
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: var(--border-strong);
  transform: translate(-50%, -50%);
}

.ev-scrubber-tick--passed {
  background: var(--accent-contrast);
  opacity: 0.7;
}

.ev-scrubber-thumb {
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 2px solid var(--bg-surface);
  background: var(--accent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, -50%);
  transition: left 140ms var(--ease-out-quart);
}

.ev-step-counter {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

/* ---------- Expression & Explanation ---------- */
.ev-footer-info {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.ev-expr-strip {
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
  padding: 0.58rem 0.72rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-code);
  background: var(--bg-code);
  color: var(--ink-code);
  min-width: 0;
}

.ev-expr-strip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.ev-rule-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.44rem;
  border-radius: 4px;
  font-size: 0.68rem;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.rule-badge--accent {
  background: rgba(92, 169, 156, 0.2);
  color: #8ad6c9;
}

.rule-badge--info {
  background: rgba(125, 176, 227, 0.18);
  color: #9ec5ee;
}

.rule-badge--warn {
  background: rgba(223, 138, 93, 0.2);
  color: #f0ab86;
}

.rule-badge--ok {
  background: rgba(101, 185, 142, 0.2);
  color: #8cd4ae;
}

.ev-detached-hl {
  padding: 0.08rem 0.38rem;
  border-radius: 4px;
  background: rgba(92, 169, 156, 0.18);
  color: #a6e3d8;
  font-family: var(--font-mono);
  font-size: 0.7rem;
}

.ev-expr-code {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.77rem;
  line-height: 1.5;
  color: var(--ink-code);
  white-space: pre-wrap;
  word-break: break-word;
}

.ev-expr-highlight {
  padding: 0.05rem 0.26rem;
  border-radius: 3px;
  background: rgba(92, 169, 156, 0.28);
  color: #d4f7ef;
  font-weight: 650;
}

.ev-explanation-box {
  padding: 0.56rem 0.7rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
}

.ev-explanation-title {
  font-size: 0.77rem;
  font-weight: 650;
  color: var(--ink-primary);
  margin-bottom: 0.2rem;
}

.ev-explanation-text {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.55;
  color: var(--ink-secondary);
}

@media (prefers-reduced-motion: reduce) {
  .ev-scrubber-fill,
  .ev-scrubber-thumb,
  .ev-btn,
  .ev-speed-btn {
    transition: none;
  }
}
</style>
