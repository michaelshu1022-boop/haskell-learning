<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { gsap } from 'gsap';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Infinity as InfinityIcon,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Workflow,
  X,
} from 'lucide-vue-next';
import type {
  CompositeStage,
  StudioEvalResult,
  VizKind,
  VizListItem,
  VizStep,
} from '../../types/studio';
import VisualizerTruncationBadge from './VisualizerTruncationBadge.vue';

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
  zipWith: { tag: 'ZIPWITH', label: '双列表二元配对' },
  zip: { tag: 'ZIP', label: '多轨对齐配对' },
  'take-lazy': { tag: 'LAZY', label: '惰性按需流' },
  slice: { tag: 'SLICE', label: '序列切片截取' },
  partition: { tag: 'PARTITION', label: '二分过滤' },
  group: { tag: 'GROUP', label: '相邻分组' },
  reorder: { tag: 'REORDER', label: '序列重排合并' },
  container: { tag: 'CONTEXT', label: '容器上下文计算' },
  recursion: { tag: 'RECURSION', label: '等式递归栈' },
  generic: { tag: 'REDUCE', label: '等式归约' },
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
const ribbonTrackRef = ref<HTMLElement | null>(null);

const isPlaying = ref(false);
const speed = ref<PlaybackSpeed>(1);
const isScrubbing = ref(false);

// Non-reactive snapshot of previous step IDs so updating them does not cause extra re-renders
let prevOutputIds = new Set<string>();
let prevSecondaryOutputIds = new Set<string>();
let prevRejectedIds = new Set<string>();
let prevPipelineItemIds = new Set<string>();
let lastStageKey = '';
let lastStepIndex = -1;
let lastResultRef: StudioEvalResult | null = null;
let animToken = 0;
let isUnmounted = false;

let gsapCtx: gsap.Context | null = null;
let playTimer: ReturnType<typeof setInterval> | null = null;

const steps = computed<VizStep[]>(() => (props.result?.ok ? props.result.steps : []));
const totalSteps = computed(() => steps.value.length);

const safeStepIndex = computed(() => {
  if (totalSteps.value === 0) return 0;
  return Math.min(Math.max(0, props.currentStepIndex), totalSteps.value - 1);
});

const activeStep = computed<VizStep | null>(() => {
  if (totalSteps.value === 0) return null;
  return steps.value[safeStepIndex.value] ?? steps.value[0] ?? null;
});

// Alias kept for template clarity
const currentStep = activeStep;

const compositeStages = computed<CompositeStage[]>(() =>
  props.result?.ok && props.result.stages ? props.result.stages : [],
);

const hasCompositeStages = computed(() => compositeStages.value.length >= 2);

const activeStageIndex = computed<number>(() => {
  if (!hasCompositeStages.value) return 0;
  const step = activeStep.value;
  if (step) {
    if (
      typeof step.stageIndex === 'number' &&
      step.stageIndex >= 0 &&
      step.stageIndex < compositeStages.value.length
    ) {
      return step.stageIndex;
    }
    if (step.stageId) {
      const byId = compositeStages.value.findIndex((s) => s.id === step.stageId);
      if (byId !== -1) return byId;
    }
  }
  const byRange = compositeStages.value.findIndex(
    (s) => safeStepIndex.value >= s.startStepIndex && safeStepIndex.value <= s.endStepIndex,
  );
  return byRange !== -1 ? byRange : 0;
});

const activeVizKind = computed<VizKind>(
  () => activeStep.value?.stepVizKind ?? props.result?.vizKind ?? 'generic',
);

const vizMeta = computed(
  () => VIZ_KIND_META[activeVizKind.value] ?? VIZ_KIND_META.generic,
);

const progressPercent = computed(() => {
  if (totalSteps.value <= 1) return totalSteps.value === 1 ? 100 : 0;
  return (safeStepIndex.value / (totalSteps.value - 1)) * 100;
});

const canStepPrev = computed(() => totalSteps.value > 1 && safeStepIndex.value > 0);
const canStepNext = computed(
  () => totalSteps.value > 1 && safeStepIndex.value < totalSteps.value - 1,
);

const isConcatMapStep = computed(() => {
  const step = activeStep.value;
  const text = `${step?.operatorLabel ?? ''} ${step?.stageLabel ?? ''} ${step?.title ?? ''}`;
  return /concatMap/i.test(text);
});

const foldVariant = computed<'foldr' | 'foldl-strict' | 'foldl-lazy'>(() => {
  if (activeVizKind.value === 'foldr') return 'foldr';
  const step = activeStep.value;
  const contextText = [
    step?.operatorLabel ?? '',
    step?.stageLabel ?? '',
    step?.title ?? '',
    props.result?.vizTitle ?? '',
    props.result?.expressionEvaluated ?? '',
  ].join(' ');
  if (contextText.includes("foldl'") || step?.accumulator?.isThunk === false) {
    return 'foldl-strict';
  }
  return 'foldl-lazy';
});

const isScanFold = computed(() => {
  const step = activeStep.value;
  const text = [
    step?.operatorLabel ?? '',
    step?.stageLabel ?? '',
    step?.title ?? '',
    props.result?.vizTitle ?? '',
  ].join(' ');
  return /\bscan[lr]1?\b/i.test(text);
});

const foldHeaderLabel = computed(() => {
  if (isScanFold.value) {
    return activeVizKind.value === 'foldr' ? 'scanr 右扫描' : 'scanl 左扫描';
  }
  if (foldVariant.value === 'foldr') return 'foldr 右结合';
  if (foldVariant.value === 'foldl-strict') return "foldl' 严格 WHNF";
  return 'foldl 左结合 Thunk';
});

const predicateVerdict = computed<'pass' | 'reject' | 'neutral'>(() => {
  const step = activeStep.value;
  if (!step) return 'neutral';
  const detail = step.transformDetail ?? '';
  if (/\bTrue\b|通过|保留|✓/i.test(detail)) return 'pass';
  if (/\bFalse\b|剔除|丢弃|未通过|截断|×|✗/i.test(detail)) return 'reject';
  const activeIdx = step.activeInputIndex;
  const activeItem =
    activeIdx !== undefined
      ? step.inputItems?.[activeIdx]
      : step.inputItems?.find((i) => i.status === 'active');
  if (activeItem?.status === 'accepted') return 'pass';
  if (activeItem?.status === 'rejected') return 'reject';
  return 'neutral';
});

const expressionParts = computed(() => {
  const step = activeStep.value;
  if (!step) return { before: '', match: '', after: '', detachedHighlight: '' };
  const expr = step.expression || '';
  const hl = step.highlightExpr?.trim() || step.redex?.active?.trim() || '';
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

const hasTertiaryItems = computed(() => Boolean(activeStep.value?.tertiaryItems?.length));

const zipTuples = computed(() => {
  const step = activeStep.value;
  if (!step) return [];
  const primary = step.inputItems ?? [];
  const secondary = step.secondaryItems ?? [];
  const tertiary = step.tertiaryItems ?? [];
  const len = Math.max(primary.length, secondary.length, tertiary.length);
  const rows: {
    index: number;
    left?: VizListItem;
    right?: VizListItem;
    third?: VizListItem;
    isActive: boolean;
    isDone: boolean;
  }[] = [];
  for (let i = 0; i < len; i += 1) {
    const left = primary[i];
    const right = secondary[i];
    const third = tertiary[i];
    const isActive =
      step.activeInputIndex === i ||
      left?.status === 'active' ||
      right?.status === 'active' ||
      third?.status === 'active';
    const isDone =
      !isActive &&
      (left?.status === 'accepted' ||
        left?.status === 'accumulated' ||
        right?.status === 'accepted' ||
        right?.status === 'accumulated' ||
        third?.status === 'accepted' ||
        third?.status === 'accumulated');
    rows.push({ index: i, left, right, third, isActive, isDone });
  }
  return rows;
});

interface ParsedContainerToken {
  wrapper: string;
  inner: string;
  tone: 'ok' | 'short-circuit' | 'neutral';
}

function parseContainerToken(raw: string): ParsedContainerToken {
  const trimmed = raw.trim();
  if (trimmed === 'Nothing') {
    return { wrapper: 'Nothing', inner: '∅', tone: 'short-circuit' };
  }
  const justMatch = trimmed.match(/^Just\s+(.+)$/);
  if (justMatch) {
    return { wrapper: 'Just', inner: justMatch[1].trim(), tone: 'ok' };
  }
  const rightMatch = trimmed.match(/^Right\s+(.+)$/);
  if (rightMatch) {
    return { wrapper: 'Right', inner: rightMatch[1].trim(), tone: 'ok' };
  }
  const leftMatch = trimmed.match(/^Left\s+(.+)$/);
  if (leftMatch) {
    return { wrapper: 'Left', inner: leftMatch[1].trim(), tone: 'short-circuit' };
  }
  return { wrapper: 'Context', inner: trimmed, tone: 'neutral' };
}

const containerShortCircuited = computed(() => {
  const step = activeStep.value;
  if (!step || activeVizKind.value !== 'container') return false;
  const detail = `${step.transformDetail ?? ''} ${step.explanation ?? ''}`;
  if (/Nothing|Left\s|短路|跳过/.test(detail)) return true;
  const outs = step.outputItems ?? [];
  if (outs.some((it) => parseContainerToken(it.value).tone === 'short-circuit')) return true;
  return false;
});

function isDenseList(items?: VizListItem[]): boolean {
  if (!items || items.length === 0) return false;
  if (items.length >= 6) return true;
  return (
    items.length >= 5 &&
    items.some((item) => item.status === 'accepted' || item.status === 'rejected')
  );
}

function isLongTokenValue(value: string): boolean {
  return value.length >= 5 || value.includes(',') || value.includes('(');
}

function isSliceBoundaryAfter(items: VizListItem[] | undefined, idx: number): boolean {
  if (!items || idx >= items.length - 1) return false;
  const curr = items[idx]?.status;
  const next = items[idx + 1]?.status;
  const currKept = curr === 'accepted' || curr === 'produced';
  const nextKept = next === 'accepted' || next === 'produced';
  const currDrop = curr === 'rejected';
  const nextDrop = next === 'rejected';
  return (currKept && nextDrop) || (currDrop && nextKept);
}

function isItemActive(item: VizListItem, idx: number, step: VizStep): boolean {
  return item.status === 'active' || step.activeInputIndex === idx;
}

function isFreshOutput(item: VizListItem, idx: number, list: VizListItem[]): boolean {
  if (item.status === 'produced') return true;
  if (!prevOutputIds.has(item.id)) return true;
  return idx === list.length - 1 && prevOutputIds.size < list.length;
}

function isFreshSecondaryOutput(item: VizListItem, idx: number, list: VizListItem[]): boolean {
  if (item.status === 'produced') return true;
  if (!prevSecondaryOutputIds.has(item.id)) return true;
  return idx === list.length - 1 && prevSecondaryOutputIds.size < list.length;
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

function jumpToStage(stage: CompositeStage): void {
  stopPlayback();
  setStep(stage.startStepIndex);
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

function onRootKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!props.result?.ok || totalSteps.value <= 1) return;

  const target = event.target as HTMLElement | null;
  if (target) {
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
      return;
    }
    if ((event.key === ' ' || event.code === 'Space') && tag === 'BUTTON') {
      return;
    }
  }

  if (event.key === ' ' || event.code === 'Space') {
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'ArrowLeft') {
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
  const secOutIds = new Set<string>();
  const rejIds = new Set<string>();
  const pipeIds = new Set<string>();
  if (step) {
    for (const item of step.outputItems ?? []) outIds.add(item.id);
    for (const item of step.secondaryOutputItems ?? []) secOutIds.add(item.id);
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
  prevSecondaryOutputIds = secOutIds;
  prevRejectedIds = rejIds;
  prevPipelineItemIds = pipeIds;
}

function getStageKey(): string {
  const step = activeStep.value;
  return `${step?.stageId ?? activeStageIndex.value}:${activeVizKind.value}`;
}

function runStepAnimation(options: { skipEntrance?: boolean } = {}): void {
  const stage = stageRef.value;
  if (!stage) return;

  gsapCtx?.revert();
  gsapCtx = null;

  const nextStageKey = getStageKey();
  const stageChanged = lastStageKey !== '' && lastStageKey !== nextStageKey;
  lastStageKey = nextStageKey;

  if (prefersReducedMotion() || options.skipEntrance) {
    snapshotCurrentIds(activeStep.value);
    return;
  }

  gsapCtx = gsap.context(() => {
    if (stageChanged) {
      const layoutEl = stage.querySelector<HTMLElement>('.viz-layout');
      if (layoutEl) {
        gsap.fromTo(
          layoutEl,
          { opacity: 0.72, y: 5 },
          {
            opacity: 1,
            y: 0,
            duration: 0.24,
            ease: 'power2.out',
            overwrite: 'auto',
          },
        );
      }
    }

    const activeTokens = stage.querySelectorAll<HTMLElement>('.viz-token--active');
    if (activeTokens.length > 0) {
      gsap.fromTo(
        activeTokens,
        { scale: 0.96, y: 2, opacity: 0.85 },
        {
          scale: 1.05,
          y: -2,
          opacity: 1,
          duration: 0.3,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const chambers = stage.querySelectorAll<HTMLElement>('.viz-chamber');
    if (chambers.length > 0) {
      gsap.fromTo(
        chambers,
        { scale: 0.97, opacity: 0.74 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const transformPills = stage.querySelectorAll<HTMLElement>('.viz-transform-pill');
    if (transformPills.length > 0) {
      gsap.fromTo(
        transformPills,
        { y: -4, scale: 0.95, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'back.out(1.25)',
          overwrite: 'auto',
        },
      );
    }

    const freshOutputs = stage.querySelectorAll<HTMLElement>('.viz-token--fresh-output');
    if (freshOutputs.length > 0) {
      gsap.fromTo(
        freshOutputs,
        { y: -8, scale: 0.9, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.36,
          stagger: 0.04,
          ease: 'back.out(1.35)',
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
          y: 4,
          opacity: 0.38,
          duration: 0.32,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const accumulatorCards = stage.querySelectorAll<HTMLElement>('.viz-acc-pulse');
    if (accumulatorCards.length > 0) {
      gsap.fromTo(
        accumulatorCards,
        { scale: 0.97, opacity: 0.78 },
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
        { y: 2, scale: 0.96, opacity: 0.82 },
        {
          y: -2,
          scale: 1.04,
          opacity: 1,
          duration: 0.3,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const containerEmerge = stage.querySelectorAll<HTMLElement>('.viz-container-emerge');
    if (containerEmerge.length > 0) {
      gsap.fromTo(
        containerEmerge,
        { y: -6, scale: 0.94, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.34,
          stagger: 0.05,
          ease: 'back.out(1.25)',
          overwrite: 'auto',
        },
      );
    }

    const redexActive = stage.querySelectorAll<HTMLElement>('.viz-redex-active');
    if (redexActive.length > 0) {
      gsap.fromTo(
        redexActive,
        { scale: 0.95, opacity: 0.72 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.28,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const redexReplacement = stage.querySelectorAll<HTMLElement>('.viz-redex-replace-row');
    if (redexReplacement.length > 0) {
      gsap.fromTo(
        redexReplacement,
        { y: -4, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.3,
          delay: 0.06,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }

    const sliceCuts = stage.querySelectorAll<HTMLElement>('.viz-slice-cut');
    if (sliceCuts.length > 0) {
      gsap.fromTo(
        sliceCuts,
        { scaleY: 0.4, opacity: 0 },
        {
          scaleY: 1,
          opacity: 1,
          duration: 0.26,
          ease: 'power2.out',
          overwrite: 'auto',
        },
      );
    }
  }, stage);

  snapshotCurrentIds(activeStep.value);
}

watch(
  [() => props.result, safeStepIndex],
  async ([nextResult, nextIdx]) => {
    const resultChanged = nextResult !== lastResultRef;
    const prevIdx = lastStepIndex;
    lastResultRef = nextResult;
    lastStepIndex = nextIdx;

    const token = ++animToken;

    if (resultChanged) {
      stopPlayback();
      prevOutputIds = new Set();
      prevSecondaryOutputIds = new Set();
      prevRejectedIds = new Set();
      prevPipelineItemIds = new Set();
      lastStageKey = '';
    }

    if (!nextResult?.ok) {
      gsapCtx?.revert();
      gsapCtx = null;
      return;
    }

    await nextTick();
    if (isUnmounted || token !== animToken) return;

    const skipEntrance =
      !resultChanged && (isScrubbing.value || (prevIdx >= 0 && nextIdx < prevIdx));
    runStepAnimation({ skipEntrance });
  },
);

watch(
  activeStageIndex,
  async () => {
    if (!hasCompositeStages.value) return;
    await nextTick();
    const track = ribbonTrackRef.value;
    const activeChip = track?.querySelector<HTMLElement>('.ev-stage-chip.is-active');
    activeChip?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  },
);

onMounted(async () => {
  lastResultRef = props.result;
  lastStepIndex = safeStepIndex.value;
  if (props.result?.ok) {
    const token = ++animToken;
    await nextTick();
    if (isUnmounted || token !== animToken) return;
    runStepAnimation();
  }
});

onUnmounted(() => {
  isUnmounted = true;
  animToken += 1;
  stopPlayback();
  gsapCtx?.revert();
  gsapCtx = null;
});
</script>

<template>
  <section
    class="ev-root"
    tabindex="0"
    aria-label="Evaluation Visualizer 求值可视化"
    @keydown="onRootKeyDown"
  >
    <!-- Empty State -->
    <div v-if="!result" class="ev-state-card ev-state-card--empty">
      <div class="ev-state-head">
        <div class="ev-state-icon">
          <Sparkles :size="15" />
        </div>
        <h3 class="ev-state-title">求值可视化</h3>
      </div>
      <p class="ev-state-desc">
        按 <kbd>Ctrl+Enter</kbd> 运行表达式，逐步查看数据流与等式归约。
      </p>
      <div class="ev-hint-chips">
        <span class="ev-hint-chip">filter even [1..6]</span>
        <span class="ev-hint-chip">sum . map (*2) . filter even $ [1..6]</span>
        <span class="ev-hint-chip">Just 5 &gt;&gt;= \x -&gt; Just (x*2)</span>
      </div>
    </div>

    <!-- Error / Diagnostic State -->
    <div v-else-if="!result.ok" class="ev-state-card ev-state-card--error" role="alert">
      <div class="ev-state-head">
        <div class="ev-state-icon ev-state-icon--error">
          <AlertTriangle :size="15" />
        </div>
        <h3 class="ev-state-title">求值中断 · {{ result.diagnostics.length || 1 }} 处错误</h3>
      </div>
      <p v-if="result.diagnostics[0]" class="ev-error-preview">
        <span class="ev-error-loc">
          L{{ result.diagnostics[0].line }}:{{ result.diagnostics[0].column }}
        </span>
        <span class="ev-error-msg">{{ result.diagnostics[0].message }}</span>
      </p>
      <p class="ev-state-desc">
        详见底部「Problems」面板，点击条目可定位源码。
      </p>
    </div>

    <!-- Active Evaluation Visualizer -->
    <div v-else class="ev-shell">
      <!-- Unified Top Header: Composite Stage Ribbon OR Compact Single-Stage Header -->
      <nav
        v-if="hasCompositeStages"
        class="ev-stage-ribbon"
        aria-label="多阶段数据流"
      >
        <div
          ref="ribbonTrackRef"
          class="ev-ribbon-track"
          :class="{ 'is-scrollable': compositeStages.length >= 5 }"
        >
          <template v-for="(stage, idx) in compositeStages" :key="stage.id">
            <button
              type="button"
              class="ev-stage-chip"
              :class="{
                'is-active': idx === activeStageIndex,
                'is-completed': idx < activeStageIndex,
              }"
              :aria-current="idx === activeStageIndex ? 'step' : undefined"
              :title="`Stage ${idx + 1}: ${stage.label} (${stage.inputSummary} → ${stage.outputSummary})`"
              @click="jumpToStage(stage)"
            >
              <div class="ev-stage-chip-top">
                <span class="ev-stage-chip-num">{{ idx + 1 }}</span>
                <span class="ev-stage-chip-name">{{ stage.name || stage.label }}</span>
                <span
                  v-if="stage.truncation"
                  class="ev-stage-chip-trunc"
                  :title="`显示前 ${stage.truncation.shown} / 共 ${stage.truncation.total} 项（已省略 ${stage.truncation.omitted} 项）`"
                >
                  …
                </span>
                <Check
                  v-if="idx < activeStageIndex"
                  :size="10"
                  class="ev-stage-chip-check"
                />
              </div>
              <div class="ev-stage-chip-out">
                → {{ stage.outputSummary }}
              </div>
            </button>
            <ArrowRight
              v-if="idx < compositeStages.length - 1"
              :size="11"
              class="ev-ribbon-arrow"
              aria-hidden="true"
            />
          </template>
        </div>
      </nav>

      <header v-else class="ev-header-compact">
        <span class="ev-kind-pill">{{ vizMeta.tag }}</span>
        <h3 class="ev-title">{{ result.vizTitle || vizMeta.label }}</h3>
      </header>

      <!-- GSAP Visual Stage -->
      <div v-if="currentStep" ref="stageRef" class="ev-stage" :data-viz-kind="activeVizKind">
        <!-- 1. MAP / CONCATMAP STAGE -->
        <div v-if="activeVizKind === 'map'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输入</span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--idle': !isItemActive(item, idx, currentStep) && (!item.status || item.status === 'idle'),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span
                    v-if="item.status === 'accepted' && !isItemActive(item, idx, currentStep)"
                    class="viz-token-mark"
                  >
                    <Check :size="10" />
                  </span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-chamber viz-chamber--map">
            <span class="viz-op-badge">
              {{ currentStep.operatorLabel || (isConcatMapStep ? 'concatMap' : 'f') }}
            </span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>{{ isConcatMapStep ? '展平输出' : '输出' }}</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 2. FILTER & PARTITION STAGE -->
        <div
          v-else-if="activeVizKind === 'filter' || activeVizKind === 'partition'"
          class="viz-layout viz-layout--lanes"
        >
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输入</span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--rejected': item.status === 'rejected',
                    'viz-token--fresh-rejected': isFreshRejected(item),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span v-if="item.status === 'accepted'" class="viz-token-mark viz-token-mark--ok">
                    <Check :size="9" />
                  </span>
                  <span v-else-if="item.status === 'rejected'" class="viz-token-mark viz-token-mark--reject">
                    <X :size="9" />
                  </span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber viz-chamber--filter"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <span class="viz-op-badge">{{ currentStep.operatorLabel || 'p' }}</span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span
              v-if="predicateVerdict === 'pass'"
              class="viz-verdict-badge viz-verdict-badge--pass"
            >
              {{ activeVizKind === 'partition' ? '✓ 归入左轨' : '✓ 通过' }}
            </span>
            <span
              v-else-if="predicateVerdict === 'reject'"
              class="viz-verdict-badge viz-verdict-badge--reject"
            >
              {{ activeVizKind === 'partition' ? '→ 归入右轨' : '× 剔除' }}
            </span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <!-- Dual-Output Split Row for partition or any dual-output step -->
          <div
            v-if="activeVizKind === 'partition' || currentStep.secondaryOutputItems !== undefined"
            class="viz-dual-output-grid"
          >
            <div class="viz-dual-box viz-dual-box--primary">
              <div class="viz-dual-head">
                <span class="viz-dual-label">{{ currentStep.outputLabel || '满足 True' }}</span>
                <span class="viz-dual-count">{{ currentStep.outputItems?.length ?? 0 }}</span>
              </div>
              <div
                class="viz-list-shell viz-list-shell--compact viz-list-shell--dual-ok"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.outputItems ?? []"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--output"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                      'viz-token--produced': item.status === 'produced',
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                  <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>

            <div class="viz-dual-box viz-dual-box--secondary">
              <div class="viz-dual-head">
                <span class="viz-dual-label">{{ currentStep.secondaryOutputLabel || '不满足 False' }}</span>
                <span class="viz-dual-count">{{ currentStep.secondaryOutputItems?.length ?? 0 }}</span>
              </div>
              <div
                class="viz-list-shell viz-list-shell--compact viz-list-shell--dual-alt"
                :class="{ 'is-dense': isDenseList(currentStep.secondaryOutputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.secondaryOutputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.secondaryOutputItems ?? []"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--secondary-out"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--fresh-output': isFreshSecondaryOutput(item, idx, currentStep.secondaryOutputItems ?? []),
                      'viz-token--produced': item.status === 'produced',
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                  <span v-if="!(currentStep.secondaryOutputItems?.length)" class="viz-empty-list">∅</span>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
          </div>

          <div v-else class="viz-lane">
            <div class="viz-lane-label">
              <span>{{ currentStep.outputLabel || '输出' }}</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 2b. GROUP STAGE (Adjacent Equality Grouping) -->
        <div v-else-if="activeVizKind === 'group'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <Layers :size="11" /> 输入序列
              </span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--accumulated': !isItemActive(item, idx, currentStep) && item.status === 'accumulated',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber viz-chamber--group"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <span class="viz-op-badge">{{ currentStep.operatorLabel || 'group (==)' }}</span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>{{ currentStep.outputLabel || '分组输出' }}</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output viz-token--cluster"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 3. ZIP / ZIPWITH / ZIP3 STAGE -->
        <div
          v-else-if="activeVizKind === 'zip' || activeVizKind === 'zipWith'"
          class="viz-layout viz-layout--zip"
        >
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>对齐</span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-zip-grid"
              :class="{ 'is-dense': zipTuples.length >= 6 }"
            >
              <div
                v-for="pair in zipTuples"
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
                <template v-if="hasTertiaryItems">
                  <span class="viz-zip-link">∥</span>
                  <div class="viz-zip-cell">
                    <span class="viz-zip-tag">C</span>
                    <span class="viz-token-val">{{ pair.third?.value ?? '—' }}</span>
                  </div>
                </template>
              </div>
              <span
                v-if="currentStep.truncation"
                class="viz-token viz-token--ellipsis"
                :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
              >
                … +{{ currentStep.truncation.omitted }}
              </span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-chamber viz-chamber--zip">
            <span class="viz-op-badge">
              {{
                currentStep.operatorLabel ||
                  (activeVizKind === 'zip' ? (hasTertiaryItems ? '(a, b, c)' : '(a, b)') : 'f')
              }}
            </span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输出</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 4. SLICE STAGE (take, drop, takeWhile, dropWhile, span, break, splitAt, head, tail, init, last) -->
        <div v-else-if="activeVizKind === 'slice'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <Scissors :size="11" /> 输入
              </span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <template v-for="(item, idx) in currentStep.inputItems ?? []" :key="item.id">
                  <div
                    class="viz-token"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--active': isItemActive(item, idx, currentStep),
                      'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                      'viz-token--rejected': item.status === 'rejected',
                      'viz-token--fresh-rejected': isFreshRejected(item),
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                    <span v-if="item.status === 'accepted'" class="viz-token-mark viz-token-mark--ok">
                      <Check :size="9" />
                    </span>
                    <span v-else-if="item.status === 'rejected'" class="viz-token-mark viz-token-mark--reject">
                      <X :size="9" />
                    </span>
                  </div>
                  <span
                    v-if="isSliceBoundaryAfter(currentStep.inputItems, idx)"
                    class="viz-slice-cut"
                    title="切片边界"
                    aria-hidden="true"
                  />
                </template>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber viz-chamber--slice"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <span class="viz-op-badge">{{ currentStep.operatorLabel || 'slice' }}</span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <!-- Dual-output for span / break / splitAt -->
          <div
            v-if="currentStep.secondaryOutputItems !== undefined"
            class="viz-dual-output-grid"
          >
            <div class="viz-dual-box viz-dual-box--primary">
              <div class="viz-dual-head">
                <span class="viz-dual-label">{{ currentStep.outputLabel || '前缀 (fst)' }}</span>
                <span class="viz-dual-count">{{ currentStep.outputItems?.length ?? 0 }}</span>
              </div>
              <div
                class="viz-list-shell viz-list-shell--compact viz-list-shell--dual-ok"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.outputItems ?? []"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--output"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                      'viz-token--produced': item.status === 'produced',
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                  <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>

            <div class="viz-dual-box viz-dual-box--secondary">
              <div class="viz-dual-head">
                <span class="viz-dual-label">{{ currentStep.secondaryOutputLabel || '剩余 (snd)' }}</span>
                <span class="viz-dual-count">{{ currentStep.secondaryOutputItems?.length ?? 0 }}</span>
              </div>
              <div
                class="viz-list-shell viz-list-shell--compact viz-list-shell--dual-alt"
                :class="{ 'is-dense': isDenseList(currentStep.secondaryOutputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.secondaryOutputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.secondaryOutputItems ?? []"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--secondary-out"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--fresh-output': isFreshSecondaryOutput(item, idx, currentStep.secondaryOutputItems ?? []),
                      'viz-token--produced': item.status === 'produced',
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                  <span v-if="!(currentStep.secondaryOutputItems?.length)" class="viz-empty-list">∅</span>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
          </div>

          <div v-else class="viz-lane">
            <div class="viz-lane-label">
              <span>{{ currentStep.outputLabel || '输出' }}</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 5. FOLDR / FOLDL / SCAN / AGGREGATE STAGE -->
        <div v-else-if="activeVizKind === 'foldr' || activeVizKind === 'foldl'" class="viz-layout viz-layout--fold">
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
              <span>输入</span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accumulated': !isItemActive(item, idx, currentStep) && (item.status === 'accumulated' || item.status === 'accepted'),
                    'viz-token--thunk': item.status === 'thunk',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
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
              <span class="viz-acc-label">{{ currentStep.accumulator.label || '累加器' }}</span>
              <span
                class="viz-acc-mode-badge"
                :class="currentStep.accumulator.isThunk ? 'viz-badge--thunk' : 'viz-badge--whnf'"
              >
                {{ currentStep.accumulator.isThunk ? 'Thunk' : 'WHNF' }}
              </span>
            </div>
            <div class="viz-acc-value">{{ currentStep.accumulator.value }}</div>
            <div v-if="currentStep.accumulator.expr" class="viz-acc-expr">
              {{ currentStep.accumulator.expr }}
            </div>
          </div>

          <!-- Current Binary Reduction Box -->
          <div v-if="currentStep.transformDetail" class="viz-chamber viz-chamber--fold">
            <span v-if="currentStep.operatorLabel" class="viz-op-badge">
              {{ currentStep.operatorLabel }}
            </span>
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>

          <!-- Optional Output Lane for scanl / scanr -->
          <div v-if="currentStep.outputItems?.length" class="viz-lane">
            <div class="viz-lane-label">
              <span>{{ isScanFold ? '扫描输出' : '输出' }}</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 6. REORDER STAGE (reverse, sort, nub, intersperse, concat, ++) -->
        <div v-else-if="activeVizKind === 'reorder'" class="viz-layout viz-layout--lanes">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <ArrowUpDown :size="11" /> 输入
              </span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                    'viz-token--accepted': !isItemActive(item, idx, currentStep) && item.status === 'accepted',
                    'viz-token--rejected': item.status === 'rejected',
                    'viz-token--fresh-rejected': isFreshRejected(item),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                  <span v-if="item.status === 'rejected'" class="viz-token-mark viz-token-mark--reject">
                    <X :size="9" />
                  </span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
                <span v-if="!(currentStep.inputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>

            <div
              v-if="currentStep.secondaryItems?.length"
              class="viz-secondary-merge"
            >
              <span class="viz-merge-op">++</span>
              <div
                class="viz-list-shell viz-list-shell--compact"
                :class="{ 'is-dense': isDenseList(currentStep.secondaryItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.secondaryItems) }"
                >
                  <div
                    v-for="item in currentStep.secondaryItems"
                    :key="item.id"
                    class="viz-token viz-token--sm"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--active': item.status === 'active',
                      'viz-token--accepted': item.status === 'accepted',
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-chamber viz-chamber--reorder">
            <span class="viz-op-badge">{{ currentStep.operatorLabel || 'reorder' }}</span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输出</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 7. CONTAINER STAGE (Maybe, Either, >>=, <*>, fmap) -->
        <div v-else-if="activeVizKind === 'container'" class="viz-layout viz-layout--container">
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <Box :size="11" /> 上下文
              </span>
            </div>
            <div class="viz-context-row">
              <template v-if="currentStep.inputItems?.length">
                <div
                  v-for="item in currentStep.inputItems"
                  :key="item.id"
                  class="viz-context-box"
                  :class="[
                    `viz-context-box--${parseContainerToken(item.value).tone}`,
                    { 'viz-token--active': item.status === 'active' },
                  ]"
                >
                  <span class="viz-context-tag">{{ parseContainerToken(item.value).wrapper }}</span>
                  <span class="viz-context-inner">{{ parseContainerToken(item.value).inner }}</span>
                </div>
              </template>
              <template v-if="currentStep.secondaryItems?.length">
                <span class="viz-merge-op">×</span>
                <div
                  v-for="item in currentStep.secondaryItems"
                  :key="item.id"
                  class="viz-context-box"
                  :class="`viz-context-box--${parseContainerToken(item.value).tone}`"
                >
                  <span class="viz-context-tag">{{ parseContainerToken(item.value).wrapper }}</span>
                  <span class="viz-context-inner">{{ parseContainerToken(item.value).inner }}</span>
                </div>
              </template>
              <div
                v-if="!(currentStep.inputItems?.length) && !(currentStep.secondaryItems?.length)"
                class="viz-context-box viz-context-box--neutral"
              >
                <span class="viz-context-tag">Context</span>
                <span class="viz-context-inner">{{ currentStep.expression }}</span>
              </div>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber viz-chamber--container"
            :class="{ 'viz-chamber--reject': containerShortCircuited }"
          >
            <span class="viz-op-badge">{{ currentStep.operatorLabel || '>>=' }}</span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-chamber-muted">{{ currentStep.title }}</span>
            <span
              v-if="containerShortCircuited"
              class="viz-verdict-badge viz-verdict-badge--reject"
            >
              短路
            </span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输出</span>
            </div>
            <div class="viz-context-row">
              <template v-if="currentStep.outputItems?.length">
                <div
                  v-for="item in currentStep.outputItems"
                  :key="item.id"
                  class="viz-context-box viz-context-box--output viz-container-emerge"
                  :class="`viz-context-box--${parseContainerToken(item.value).tone}`"
                >
                  <span class="viz-context-tag">{{ parseContainerToken(item.value).wrapper }}</span>
                  <span class="viz-context-inner">{{ parseContainerToken(item.value).inner }}</span>
                </div>
              </template>
              <span v-else class="viz-empty-list">∅</span>
            </div>
          </div>
        </div>

        <!-- 8. PIPELINE STAGE -->
        <div v-else-if="activeVizKind === 'pipeline'" class="viz-layout viz-layout--pipeline">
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
                  <span v-if="stage.active" class="viz-stage-active-dot" aria-label="当前阶段" />
                </div>
                <div
                  class="viz-list-shell viz-list-shell--compact"
                  :class="{ 'is-dense': isDenseList(stage.items) }"
                >
                  <span class="viz-bracket">[</span>
                  <div
                    class="viz-token-row"
                    :class="{ 'is-dense': isDenseList(stage.items) }"
                  >
                    <div
                      v-for="item in stage.items"
                      :key="item.id"
                      class="viz-token viz-token--sm"
                      :class="{
                        'viz-token--wide': isLongTokenValue(item.value),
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
                    <span v-if="!stage.items.length" class="viz-empty-list">∅</span>
                  </div>
                  <span class="viz-bracket">]</span>
                </div>
              </div>
              <div
                v-if="sIdx < currentStep.pipelineStages.length - 1"
                class="viz-flow-connector viz-flow-connector--tight"
              >
                <ArrowDown :size="11" class="viz-flow-arrow" />
              </div>
            </div>
          </template>
          <template v-else>
            <div v-if="currentStep.inputItems?.length" class="viz-lane">
              <div class="viz-lane-label">
                <span>输入</span>
                <VisualizerTruncationBadge
                  v-if="currentStep.truncation"
                  :truncation="currentStep.truncation"
                />
              </div>
              <div
                class="viz-list-shell viz-list-shell--compact"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.inputItems"
                    :key="item.id"
                    class="viz-token viz-token--sm"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
                      'viz-token--active': isItemActive(item, idx, currentStep),
                    }"
                  >
                    <span class="viz-token-val">{{ item.value }}</span>
                  </div>
                  <span
                    v-if="currentStep.truncation"
                    class="viz-token viz-token--sm viz-token--ellipsis"
                    :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                  >
                    … +{{ currentStep.truncation.omitted }}
                  </span>
                </div>
                <span class="viz-bracket">]</span>
              </div>
            </div>
            <div v-if="currentStep.outputItems?.length" class="viz-lane">
              <div class="viz-lane-label"><span>输出</span></div>
              <div
                class="viz-list-shell viz-list-shell--compact viz-list-shell--output"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <span class="viz-bracket">[</span>
                <div
                  class="viz-token-row"
                  :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
                >
                  <div
                    v-for="(item, idx) in currentStep.outputItems"
                    :key="item.id"
                    class="viz-token viz-token--sm viz-token--output"
                    :class="{
                      'viz-token--wide': isLongTokenValue(item.value),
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
            <Workflow :size="12" class="viz-chamber-icon" />
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>
        </div>

        <!-- 9. COMPREHENSION & TAKE-LAZY STAGE -->
        <div
          v-else-if="activeVizKind === 'comprehension' || activeVizKind === 'take-lazy'"
          class="viz-layout viz-layout--lanes"
        >
          <div class="viz-lane">
            <div class="viz-lane-label">
              <span class="viz-lane-label-icon">
                <InfinityIcon v-if="activeVizKind === 'take-lazy'" :size="11" />
                <Layers v-else :size="11" />
                {{ activeVizKind === 'take-lazy' ? '惰性流' : '生成器' }}
              </span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems ?? []"
                  :key="item.id"
                  class="viz-token"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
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
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div
            class="viz-chamber"
            :class="{
              'viz-chamber--pass': predicateVerdict === 'pass',
              'viz-chamber--reject': predicateVerdict === 'reject',
            }"
          >
            <span v-if="currentStep.operatorLabel" class="viz-op-badge">
              {{ currentStep.operatorLabel }}
            </span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
          </div>

          <div class="viz-flow-connector">
            <span class="viz-flow-line" />
            <ArrowDown :size="12" class="viz-flow-arrow" />
          </div>

          <div class="viz-lane">
            <div class="viz-lane-label">
              <span>输出</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <span class="viz-bracket">[</span>
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems ?? []"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span v-if="!(currentStep.outputItems?.length)" class="viz-empty-list">∅</span>
              </div>
              <span class="viz-bracket">]</span>
            </div>
          </div>
        </div>

        <!-- 10. RECURSION CALL STACK STAGE -->
        <div v-else-if="activeVizKind === 'recursion'" class="viz-layout viz-layout--recursion">
          <div class="viz-lane-label">
            <span class="viz-lane-label-icon">
              <GitBranch :size="11" /> 调用栈
            </span>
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
            <span v-if="currentStep.operatorLabel" class="viz-op-badge">
              {{ currentStep.operatorLabel }}
            </span>
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>
        </div>

        <!-- 11. GENERIC UNIVERSAL REDEX REDUCTION STAGE -->
        <div v-else class="viz-layout viz-layout--generic">
          <div v-if="currentStep.redex" class="viz-redex-card">
            <div v-if="currentStep.operatorLabel" class="viz-redex-meta">
              <span class="viz-op-badge">{{ currentStep.operatorLabel }}</span>
            </div>

            <div class="viz-redex-line">
              <span v-if="currentStep.redex.before" class="viz-redex-ctx">{{ currentStep.redex.before }}</span>
              <mark class="viz-redex-active">{{ currentStep.redex.active }}</mark>
              <span v-if="currentStep.redex.after" class="viz-redex-ctx">{{ currentStep.redex.after }}</span>
            </div>

            <div v-if="currentStep.redex.replacement !== undefined" class="viz-redex-replace-row">
              <span class="viz-redex-arrow">⇒</span>
              <span class="viz-redex-replacement">{{ currentStep.redex.replacement }}</span>
            </div>
          </div>

          <div v-else class="viz-chamber viz-chamber--generic">
            <span v-if="currentStep.operatorLabel" class="viz-op-badge">
              {{ currentStep.operatorLabel }}
            </span>
            <span v-if="currentStep.transformDetail" class="viz-transform-pill">
              {{ currentStep.transformDetail }}
            </span>
            <span v-else class="viz-generic-expr">{{ currentStep.expression }}</span>
          </div>

          <div
            v-if="currentStep.redex && currentStep.transformDetail && currentStep.transformDetail !== currentStep.redex.replacement"
            class="viz-chamber viz-chamber--inline"
          >
            <span class="viz-transform-pill">{{ currentStep.transformDetail }}</span>
          </div>

          <div v-if="currentStep.inputItems?.length" class="viz-lane">
            <div class="viz-lane-label">
              <span>输入</span>
              <VisualizerTruncationBadge
                v-if="currentStep.truncation"
                :truncation="currentStep.truncation"
              />
            </div>
            <div
              class="viz-list-shell viz-list-shell--compact"
              :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
            >
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.inputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.inputItems"
                  :key="item.id"
                  class="viz-token viz-token--sm"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--active': isItemActive(item, idx, currentStep),
                  }"
                >
                  <span class="viz-token-val">{{ item.value }}</span>
                </div>
                <span
                  v-if="currentStep.truncation"
                  class="viz-token viz-token--sm viz-token--ellipsis"
                  :title="`已省略其余 ${currentStep.truncation.omitted} 项，最终结果按完整列表求值`"
                >
                  … +{{ currentStep.truncation.omitted }}
                </span>
              </div>
            </div>
          </div>

          <div v-if="currentStep.outputItems?.length" class="viz-lane">
            <div class="viz-lane-label">
              <span>输出</span>
            </div>
            <div
              class="viz-list-shell viz-list-shell--output"
              :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
            >
              <div
                class="viz-token-row"
                :class="{ 'is-dense': isDenseList(currentStep.outputItems) }"
              >
                <div
                  v-for="(item, idx) in currentStep.outputItems"
                  :key="item.id"
                  class="viz-token viz-token--output"
                  :class="{
                    'viz-token--wide': isLongTokenValue(item.value),
                    'viz-token--fresh-output': isFreshOutput(item, idx, currentStep.outputItems ?? []),
                    'viz-token--produced': item.status === 'produced',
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
              <Pause v-if="isPlaying" :size="12" />
              <Play v-else :size="12" />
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
              <ChevronLeft :size="14" />
            </button>

            <button
              type="button"
              class="ev-btn ev-btn--icon"
              :disabled="!canStepNext"
              title="下一步"
              aria-label="下一步"
              @click="handleNext"
            >
              <ChevronRight :size="14" />
            </button>

            <button
              type="button"
              class="ev-btn ev-btn--icon"
              :disabled="safeStepIndex === 0 && !isPlaying"
              title="重置到第 1 步"
              aria-label="重置"
              @click="handleReset"
            >
              <RotateCcw :size="12" />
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
            {{ totalSteps > 0 ? safeStepIndex + 1 : 0 }} / {{ totalSteps }}
          </span>
        </div>
      </div>

      <!-- Unified Step Expression & Explanation Footer -->
      <div v-if="currentStep" class="ev-footer-info">
        <div class="ev-expr-strip">
          <span class="ev-rule-badge" :class="RULE_KIND_CLASS[currentStep.ruleKind]">
            {{ currentStep.rule }}
          </span>
          <code class="ev-expr-code">
            <span>{{ expressionParts.before }}</span>
            <mark v-if="expressionParts.match" class="ev-expr-highlight">{{ expressionParts.match }}</mark>
            <span>{{ expressionParts.after }}</span>
          </code>
          <span v-if="expressionParts.detachedHighlight" class="ev-detached-hl">
            {{ expressionParts.detachedHighlight }}
          </span>
        </div>

        <div class="ev-explanation-box">
          <p class="ev-explanation-text">
            <strong v-if="currentStep.title" class="ev-explanation-lead">{{ currentStep.title }}</strong>
            <span v-if="currentStep.title && currentStep.explanation" class="ev-explanation-sep">·</span>
            <span>{{ currentStep.explanation }}</span>
          </p>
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
  outline: none;
}

.ev-root:focus-visible {
  box-shadow: 0 0 0 2px var(--accent-border);
  border-radius: var(--radius-md);
}

/* ---------- Empty & Error States ---------- */
.ev-state-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.9rem 0.95rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  box-shadow: var(--shadow-card);
}

.ev-state-card--error {
  border-color: rgba(166, 52, 52, 0.28);
  background: var(--semantic-error-soft);
}

.ev-state-head {
  display: flex;
  align-items: center;
  gap: 0.46rem;
}

.ev-state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: var(--accent);
  flex-shrink: 0;
}

.ev-state-icon--error {
  background: rgba(166, 52, 52, 0.14);
  color: var(--semantic-error);
}

.ev-state-title {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 650;
  color: var(--ink-primary);
  line-height: 1.3;
}

.ev-state-desc {
  margin: 0;
  font-size: 0.77rem;
  line-height: 1.48;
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
  font-size: 0.68rem;
  color: var(--ink-secondary);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  gap: 0.44rem;
  min-width: 0;
}

.ev-header-compact {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 24px;
  min-width: 0;
}

.ev-kind-pill {
  flex-shrink: 0;
  padding: 0.12rem 0.4rem;
  border-radius: 4px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.64rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.04em;
}

.ev-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 650;
  color: var(--ink-primary);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

/* ---------- Top Composite Stage Ribbon (多阶段数据流) ---------- */
.ev-stage-ribbon {
  display: flex;
  align-items: center;
  padding: 0.34rem 0.42rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  box-shadow: var(--shadow-card);
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.ev-ribbon-track {
  display: flex;
  align-items: stretch;
  gap: 0.22rem;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.ev-ribbon-track.is-scrollable {
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 2px;
  scrollbar-width: thin;
}

.ev-stage-chip {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.12rem;
  min-width: 0;
  padding: 0.26rem 0.42rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--ink-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease;
}

.ev-ribbon-track.is-scrollable .ev-stage-chip {
  flex: 0 0 auto;
  min-width: 96px;
  max-width: 144px;
}

.ev-stage-chip:hover {
  border-color: var(--border-strong);
  background: var(--bg-elevated);
}

.ev-stage-chip.is-completed {
  border-color: rgba(38, 106, 74, 0.3);
  background: var(--semantic-ok-soft);
}

.ev-stage-chip.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: 0 2px 8px -5px var(--accent);
}

.ev-stage-chip-top {
  display: flex;
  align-items: center;
  gap: 0.24rem;
  width: 100%;
  min-width: 0;
}

.ev-stage-chip-num {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 0.22rem;
  border-radius: 3px;
  background: var(--bg-elevated);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.61rem;
  font-weight: 700;
  line-height: 1;
}

.ev-stage-chip.is-active .ev-stage-chip-num {
  background: var(--accent);
  color: var(--accent-contrast);
}

.ev-stage-chip.is-completed .ev-stage-chip-num {
  background: var(--semantic-ok);
  color: var(--accent-contrast);
}

.ev-stage-chip-name {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ev-stage-chip-check {
  flex-shrink: 0;
  margin-left: auto;
  color: var(--semantic-ok);
}

.ev-stage-chip-trunc {
  flex-shrink: 0;
  padding: 0 0.22rem;
  border-radius: 3px;
  border: 1px solid var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-weight: 700;
  line-height: 1.2;
}

.ev-stage-chip-out {
  width: 100%;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ev-stage-chip.is-active .ev-stage-chip-out {
  color: var(--accent);
  font-weight: 600;
}

.ev-ribbon-arrow {
  align-self: center;
  flex-shrink: 0;
  color: var(--ink-muted);
  opacity: 0.7;
}

/* ---------- Visual Stage Surface ---------- */
.ev-stage {
  position: relative;
  padding: 0.56rem 0.64rem;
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
  gap: 0.32rem;
  min-width: 0;
  will-change: transform, opacity;
}

.viz-lane {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.viz-lane-label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.67rem;
  font-weight: 600;
  color: var(--ink-muted);
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.viz-lane-label-icon {
  display: inline-flex;
  align-items: center;
  gap: 0.26rem;
}

.viz-list-shell {
  display: flex;
  align-items: center;
  gap: 0.24rem;
  padding: 0.34rem 0.44rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  min-height: 34px;
  min-width: 0;
}

.viz-list-shell.is-dense {
  gap: 0.18rem;
  padding: 0.3rem 0.36rem;
  min-height: 32px;
}

.viz-list-shell--compact {
  padding: 0.28rem 0.38rem;
  min-height: 30px;
}

.viz-list-shell--output {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.viz-bracket {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--ink-muted);
  user-select: none;
}

.viz-list-shell.is-dense .viz-bracket {
  font-size: 0.8rem;
}

.viz-token-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
  flex: 1;
}

.viz-token-row.is-dense {
  gap: 4px;
}

.viz-empty-list {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--ink-muted);
  opacity: 0.65;
  padding: 0 0.14rem;
}

/* ---------- Token Chips ---------- */
.viz-token {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.22rem;
  padding: 0.2rem 0.46rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-mono);
  font-size: 0.77rem;
  font-weight: 550;
  line-height: 1.25;
  will-change: transform, opacity;
  max-width: 100%;
  word-break: break-word;
}

.viz-token-row.is-dense .viz-token {
  min-width: 24px;
  padding: 0.16rem 0.32rem;
  gap: 0.14rem;
  font-size: 0.74rem;
}

.viz-token--wide {
  font-size: 0.72rem;
  padding: 0.18rem 0.4rem;
}

.viz-token-row.is-dense .viz-token--wide {
  font-size: 0.7rem;
  padding: 0.15rem 0.34rem;
}

.viz-token--sm {
  padding: 0.14rem 0.38rem;
  font-size: 0.72rem;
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
  transform: translateY(3px);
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

.viz-token--ellipsis {
  border-style: dashed;
  border-color: var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
  font-size: 0.68rem;
  font-weight: 600;
  cursor: help;
}

.viz-token--cluster {
  border-radius: 999px;
  padding: 0.18rem 0.54rem;
  border-color: var(--accent-border);
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.03);
}

.viz-token--cluster.viz-token--produced {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

.viz-token--secondary-out {
  border-color: var(--semantic-warn-border);
  background: var(--bg-surface);
  color: var(--ink-primary);
}

.viz-token--secondary-out.viz-token--produced {
  border-color: var(--semantic-warn);
  background: var(--semantic-warn);
  color: var(--accent-contrast);
}

/* ---------- Dual-Output Split Row (partition / span / break) ---------- */
.viz-dual-output-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.42rem;
  min-width: 0;
}

.viz-dual-box {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.viz-dual-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
  font-size: 0.66rem;
  font-weight: 650;
  line-height: 1.2;
}

.viz-dual-box--primary .viz-dual-label {
  color: var(--semantic-ok);
}

.viz-dual-box--secondary .viz-dual-label {
  color: var(--semantic-warn);
}

.viz-dual-count {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  padding: 0.02rem 0.3rem;
  border-radius: 999px;
  background: var(--bg-elevated);
  color: var(--ink-muted);
}

.viz-list-shell--dual-ok {
  border-color: rgba(38, 106, 74, 0.38);
  background: var(--semantic-ok-soft);
}

.viz-list-shell--dual-alt {
  border-color: var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
}

.viz-token-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  flex-shrink: 0;
}

.viz-token-row.is-dense .viz-token-mark {
  width: 11px;
  height: 11px;
}

.viz-token-mark--ok {
  background: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.viz-token-mark--reject {
  background: var(--semantic-error-soft);
  color: var(--semantic-error);
}

.viz-slice-cut {
  display: inline-block;
  width: 2px;
  height: 22px;
  border-radius: 2px;
  background: var(--accent);
  margin: 0 1px;
  flex-shrink: 0;
  will-change: transform, opacity;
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
  margin: -0.08rem 0;
  color: var(--ink-muted);
}

.viz-flow-connector--tight {
  margin: -0.14rem 0;
}

.viz-flow-line {
  width: 1px;
  height: 4px;
  margin-bottom: -2px;
  background: var(--border-strong);
}

.viz-flow-arrow {
  color: var(--accent);
}

.viz-chamber {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.38rem;
  padding: 0.38rem 0.54rem;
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
  padding: 0.34rem 0.5rem;
  gap: 0.34rem;
}

.viz-chamber-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.viz-op-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0.14rem 0.44rem;
  border-radius: 4px;
  background: var(--bg-code);
  color: var(--ink-code);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.viz-transform-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.16rem 0.46rem;
  border-radius: 5px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.25;
  word-break: break-word;
  max-width: 100%;
}

.viz-chamber-muted {
  font-size: 0.74rem;
  color: var(--ink-secondary);
}

.viz-verdict-badge {
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  flex-shrink: 0;
  padding: 0.14rem 0.44rem;
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.68rem;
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

/* ---------- Reorder Secondary Merge ---------- */
.viz-secondary-merge {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.viz-secondary-merge .viz-list-shell {
  flex: 1;
}

.viz-merge-op {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--accent);
}

/* ---------- Container Context Boxes ---------- */
.viz-context-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
  padding: 0.45rem 0.52rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.viz-context-box {
  display: inline-flex;
  align-items: stretch;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  max-width: 100%;
  will-change: transform, opacity;
}

.viz-context-box--ok {
  border-color: var(--accent-border);
}

.viz-context-box--short-circuit {
  border-style: dashed;
  border-color: var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
}

.viz-context-box--output {
  box-shadow: 0 3px 10px -6px var(--accent);
}

.viz-context-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.24rem 0.46rem;
  background: var(--bg-elevated);
  color: var(--ink-secondary);
  font-weight: 700;
  font-size: 0.71rem;
  border-right: 1px solid var(--border-subtle);
}

.viz-context-box--ok .viz-context-tag {
  background: var(--accent);
  color: var(--accent-contrast);
  border-right-color: transparent;
}

.viz-context-box--short-circuit .viz-context-tag {
  background: var(--semantic-warn);
  color: #fcfbf8;
  border-right-color: transparent;
}

.viz-context-inner {
  display: inline-flex;
  align-items: center;
  padding: 0.24rem 0.54rem;
  color: var(--ink-primary);
  font-weight: 600;
  word-break: break-word;
}

/* ---------- Fold Layout ---------- */
.viz-fold-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.28rem 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
}

.viz-fold-dir-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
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
  gap: 0.22rem;
  padding: 0.44rem 0.56rem;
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
  font-size: 0.88rem;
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
  font-size: 0.72rem;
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
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
}

/* ---------- Zip / ZipWith / Zip3 Layout ---------- */
.viz-zip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
  padding: 0.44rem 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.viz-zip-grid.is-dense {
  gap: 4px;
  padding: 0.36rem 0.38rem;
}

.viz-zip-pair {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.14rem;
  padding: 0.28rem 0.42rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  min-width: 44px;
  will-change: transform, opacity;
}

.viz-zip-grid.is-dense .viz-zip-pair {
  min-width: 38px;
  padding: 0.22rem 0.32rem;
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
  gap: 0.22rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
}

.viz-zip-tag {
  font-size: 0.59rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.viz-zip-link {
  font-size: 0.64rem;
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

/* ---------- Generic Universal Redex Reduction Card ---------- */
.viz-redex-card {
  display: flex;
  flex-direction: column;
  gap: 0.34rem;
  padding: 0.46rem 0.56rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent-border);
  background: var(--bg-canvas);
  min-width: 0;
}

.viz-redex-meta {
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.viz-redex-line {
  padding: 0.42rem 0.52rem;
  border-radius: 5px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  line-height: 1.55;
  color: var(--ink-primary);
  word-break: break-word;
}

.viz-redex-ctx {
  color: var(--ink-secondary);
}

.viz-redex-active {
  display: inline-block;
  padding: 0.04rem 0.34rem;
  margin: 0 0.08rem;
  border-radius: 4px;
  border: 1px solid var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
  will-change: transform, opacity;
}

.viz-redex-replace-row {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  flex-wrap: wrap;
  will-change: transform, opacity;
}

.viz-redex-arrow {
  font-family: var(--font-mono);
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--accent);
}

.viz-redex-replacement {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.5rem;
  border-radius: 5px;
  background: var(--semantic-ok-soft);
  border: 1px solid rgba(38, 106, 74, 0.32);
  color: var(--semantic-ok);
  font-family: var(--font-mono);
  font-size: 0.77rem;
  font-weight: 700;
  word-break: break-word;
}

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
  gap: 0.34rem;
  padding: 0.44rem 0.56rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.ev-transport-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.ev-transport-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
}

.ev-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.26rem;
  height: 26px;
  padding: 0 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 0.72rem;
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
  padding: 0 0.62rem;
}

.ev-btn--primary:hover:not(:disabled) {
  border-color: var(--accent-hover);
  background: var(--accent-hover);
  color: var(--accent-contrast);
}

.ev-btn--icon {
  width: 26px;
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
  height: 20px;
  padding: 0 0.4rem;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.67rem;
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
  gap: 0.54rem;
  min-width: 0;
}

.ev-scrubber {
  flex: 1;
  min-width: 0;
  padding: 4px 0;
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
  height: 5px;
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
  width: 3px;
  height: 3px;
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
  width: 11px;
  height: 11px;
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
  font-size: 0.7rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ink-secondary);
}

/* ---------- Unified Expression & Explanation Footer ---------- */
.ev-footer-info {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  overflow: hidden;
  min-width: 0;
}

.ev-expr-strip {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.34rem 0.48rem;
  padding: 0.44rem 0.6rem;
  background: var(--bg-code);
  color: var(--ink-code);
  min-width: 0;
}

.ev-rule-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0.1rem 0.38rem;
  border-radius: 4px;
  font-size: 0.66rem;
  font-weight: 650;
  line-height: 1.25;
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
  padding: 0.06rem 0.34rem;
  border-radius: 4px;
  background: rgba(92, 169, 156, 0.18);
  color: #a6e3d8;
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.ev-expr-code {
  flex: 1 1 200px;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.45;
  color: var(--ink-code);
  white-space: pre-wrap;
  word-break: break-word;
}

.ev-expr-highlight {
  padding: 0.04rem 0.24rem;
  border-radius: 3px;
  background: rgba(92, 169, 156, 0.28);
  color: #d4f7ef;
  font-weight: 650;
}

.ev-explanation-box {
  padding: 0.44rem 0.6rem;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
}

.ev-explanation-text {
  margin: 0;
  font-size: 0.75rem;
  line-height: 1.48;
  color: var(--ink-secondary);
}

.ev-explanation-lead {
  font-weight: 650;
  color: var(--ink-primary);
}

.ev-explanation-sep {
  margin: 0 0.3rem;
  color: var(--ink-muted);
}

/* ---------- 1280px Laptop Calibration (~472px Right Pane) ---------- */
@media (max-width: 1360px) {
  .ev-stage {
    padding: 0.5rem 0.54rem;
  }

  .viz-list-shell {
    gap: 0.22rem;
    padding: 0.32rem 0.38rem;
  }

  .viz-list-shell.is-dense {
    gap: 0.16rem;
    padding: 0.28rem 0.34rem;
  }

  .viz-token-row {
    gap: 0.26rem;
  }

  .viz-token-row.is-dense {
    gap: 4px;
  }

  .viz-token {
    padding: 0.18rem 0.4rem;
    font-size: 0.75rem;
  }

  .viz-token-row.is-dense .viz-token {
    min-width: 24px;
    padding: 0.15rem 0.3rem;
    gap: 0.12rem;
    font-size: 0.73rem;
  }

  .ev-stage-chip {
    padding: 0.22rem 0.36rem;
  }

  .ev-ribbon-track.is-scrollable .ev-stage-chip {
    min-width: 86px;
    max-width: 132px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ev-scrubber-fill,
  .ev-scrubber-thumb,
  .ev-btn,
  .ev-speed-btn,
  .ev-stage-chip {
    transition: none;
  }
}
</style>
