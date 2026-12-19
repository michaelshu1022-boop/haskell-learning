<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Terminal,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Layers,
  CheckCircle2,
  XCircle,
  Sigma,
  Sparkles,
  Eye,
  Check,
  Lightbulb,
} from 'lucide-vue-next';
import type { ReductionScenarioId } from '../types/haskell';
import {
  getReductionScenario,
  RULE_KIND_META,
  markReductionVariantCompleted,
  recordReductionPrediction,
  getVariantProgress,
  type ReductionRuleKind,
  type ReductionStep,
} from '../data/reductionScenarios';

const props = withDefaults(
  defineProps<{
    scenarioId: ReductionScenarioId;
    compact?: boolean;
  }>(),
  {
    compact: false,
  },
);

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'open-reduction-lab', scenarioId: ReductionScenarioId): void;
}>();

type PlaybackSpeed = 'slow' | 'normal' | 'fast';
type PredictionState = 'idle' | 'wrong' | 'correct' | 'revealed';

interface PredictionOption {
  rule: string;
  ruleKind: ReductionRuleKind;
  shortTag: string;
}

const SPEED_OPTIONS: { id: PlaybackSpeed; label: string; ms: number }[] = [
  { id: 'slow', label: '慢', ms: 3000 },
  { id: 'normal', label: '正常', ms: 2000 },
  { id: 'fast', label: '快', ms: 1100 },
];

const FALLBACK_RULE_POOL: { rule: string; ruleKind: ReductionRuleKind }[] = [
  { rule: '模式匹配 Pattern Match', ruleKind: 'pattern' },
  { rule: 'β-代换 Substitution', ruleKind: 'beta' },
  { rule: 'Thunk 延迟构建', ruleKind: 'thunk' },
  { rule: 'WHNF 强制求值', ruleKind: 'whnf' },
  { rule: '共享 Sharing', ruleKind: 'share' },
  { rule: '定律展开 Law Expansion', ruleKind: 'law' },
  { rule: 'do 去糖 Desugar', ruleKind: 'desugar' },
  { rule: '短路求值 Short-Circuit', ruleKind: 'shortcircuit' },
  { rule: '归约完成 Normal Form', ruleKind: 'share' },
];

const RULE_HINT_BY_KIND: Record<ReductionRuleKind, string> = {
  pattern: '观察外层函数的定义分支：下一步需要拆解构造子或进行模式匹配。',
  beta: '注意函数体或运算符切片：下一步会把参数直接代换进表达式主体。',
  thunk: '记住 Haskell 默认惰性求值：下一步不会立刻算出结果，而是延迟构建 Thunk。',
  whnf: '留意严格操作或 seq：外层需求正在迫使当前红线部分强制归约至 WHNF。',
  share: '观察堆节点是否已被覆写共享，或检查表达式是否已经化简为最终范式。',
  law: '对照标准定义或语法糖等价式：下一步会展开该符号对应的代数规则。',
  desugar: '先别急着求值内部值：编译器会先把 do 语法糖机械改写为 (>>=) 链。',
  shortcircuit: '留意非严格参数或失败分支：后半段表达式可能被直接跳过而不求值。',
};

const RULE_PURPOSE_BY_KIND: Record<ReductionRuleKind, string> = {
  pattern: '按构造子分支拆解模式',
  beta: '将参数直接代换进函数体或算子',
  thunk: '延迟封装尚未求值的 Thunk 节点',
  whnf: '在严格需求下强制归约至弱头范式 (WHNF)',
  share: '复用已覆写的堆节点或确认归约至最终范式',
  law: '按标准定义或代数恒等式展开符号',
  desugar: '将 do 语法糖机械改写为 (>>=) 链',
  shortcircuit: '在非严格参数或失败分支处直接跳过后续计算',
};

const scenario = computed(() => getReductionScenario(props.scenarioId));
const variantIndex = ref(0);
const stepIndex = ref(0);
const isPlaying = ref(false);
const playbackSpeed = ref<PlaybackSpeed>('normal');
const predictMode = ref(false);
const predictionState = ref<PredictionState>('idle');
const pickedRule = ref<string | null>(null);
const pickedOption = ref<PredictionOption | null>(null);
const wrongTriedRules = ref<string[]>([]);
const scoredSteps = ref<Record<string, boolean>>({});
const runPredictStats = ref<Record<string, { correct: number; total: number }>>({});
const showFullTrace = ref(!props.compact);
const traceShowAll = ref(true);

let playTimer: ReturnType<typeof setInterval> | null = null;

const activeVariant = computed(() => {
  const list = scenario.value.variants;
  return list[variantIndex.value] ?? list[0];
});

const steps = computed(() => activeVariant.value.steps);
const totalSteps = computed(() => steps.value.length);
const currentStep = computed<ReductionStep>(
  () => steps.value[stepIndex.value] ?? steps.value[0],
);
const nextStep = computed<ReductionStep | null>(() =>
  stepIndex.value < totalSteps.value - 1 ? steps.value[stepIndex.value + 1] : null,
);
const isFirstStep = computed(() => stepIndex.value <= 0);
const isFinalStep = computed(() => stepIndex.value >= totalSteps.value - 1);

const activeVariantProgress = computed(() =>
  getVariantProgress(scenario.value.id, activeVariant.value.id),
);

const showNextPreview = computed(() => {
  if (!nextStep.value) return false;
  if (!predictMode.value || isPlaying.value) return true;
  return predictionState.value === 'correct' || predictionState.value === 'revealed';
});

const showPredictPrompt = computed(
  () => predictMode.value && !isPlaying.value && Boolean(nextStep.value),
);

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const predictionOptions = computed<PredictionOption[]>(() => {
  const target = nextStep.value;
  if (!target) return [];

  const pool = new Map<string, ReductionRuleKind>();
  pool.set(target.rule, target.ruleKind);

  // Gather candidate rules from the active variant first, then sibling variants
  for (const s of activeVariant.value.steps) {
    if (!pool.has(s.rule)) {
      pool.set(s.rule, s.ruleKind);
    }
  }
  for (const v of scenario.value.variants) {
    for (const s of v.steps) {
      if (!pool.has(s.rule)) {
        pool.set(s.rule, s.ruleKind);
      }
    }
  }
  for (const fallback of FALLBACK_RULE_POOL) {
    if (pool.size >= 4) break;
    if (!pool.has(fallback.rule)) {
      pool.set(fallback.rule, fallback.ruleKind);
    }
  }

  const distractors: PredictionOption[] = [];
  for (const [rule, ruleKind] of pool.entries()) {
    if (rule === target.rule) continue;
    distractors.push({
      rule,
      ruleKind,
      shortTag: RULE_KIND_META[ruleKind].short,
    });
  }

  const seedBase = `${scenario.value.id}:${activeVariant.value.id}:${stepIndex.value}`;
  distractors.sort(
    (a, b) =>
      deterministicHash(`${seedBase}:${a.rule}`) - deterministicHash(`${seedBase}:${b.rule}`),
  );

  const selected: PredictionOption[] = [
    {
      rule: target.rule,
      ruleKind: target.ruleKind,
      shortTag: RULE_KIND_META[target.ruleKind].short,
    },
    ...distractors.slice(0, 3),
  ];

  selected.sort(
    (a, b) =>
      deterministicHash(`${seedBase}:order:${a.rule}`) -
      deterministicHash(`${seedBase}:order:${b.rule}`),
  );

  return selected;
});

const wrongHintText = computed(() => {
  const target = nextStep.value;
  if (!target) return '';
  const strategyHint = RULE_HINT_BY_KIND[target.ruleKind];
  const focusPiece = currentStep.value.redex.trim();
  const focusPhrase =
    focusPiece && focusPiece.length <= 36 ? `「${focusPiece}」` : '当前高亮片段';
  const picked = pickedOption.value;

  if (picked) {
    if (picked.ruleKind !== target.ruleKind) {
      return `「${picked.rule}」用于${RULE_PURPOSE_BY_KIND[picked.ruleKind]}，而${focusPhrase}此时并不触发这一步；${strategyHint}`;
    }
    return `「${picked.rule}」虽同属${RULE_KIND_META[picked.ruleKind].label}，但与${focusPhrase}对应的具体改写规则不同；${strategyHint}`;
  }
  return `留意${focusPhrase}：${strategyHint}`;
});

const activeVariantRunKey = computed(() => `${scenario.value.id}:${activeVariant.value.id}`);

const activeRunPredictSummary = computed(() => {
  const run = runPredictStats.value[activeVariantRunKey.value];
  if (run && run.total > 0) {
    return {
      isCurrentRun: true,
      correct: run.correct,
      total: run.total,
      pct: Math.round((run.correct / run.total) * 100),
    };
  }
  const saved = activeVariantProgress.value;
  if (saved && saved.totalPredictions > 0) {
    return {
      isCurrentRun: false,
      correct: saved.correctPredictions,
      total: saved.totalPredictions,
      pct: Math.round((saved.correctPredictions / saved.totalPredictions) * 100),
    };
  }
  return null;
});

const variantSummaryData = computed(() => {
  const stepList = steps.value;
  const finalStep = stepList[stepList.length - 1];
  const ruleChain = stepList.map((step, idx) => ({
    index: idx + 1,
    rule: step.rule,
    ruleKind: step.ruleKind,
    shortTag: RULE_KIND_META[step.ruleKind].short,
  }));

  const uniqueHeapNotes: string[] = [];
  for (const step of stepList) {
    const note = step.heapNote?.trim();
    if (note && !uniqueHeapNotes.includes(note)) {
      uniqueHeapNotes.push(note);
    }
  }
  // Pick initial, peak/notable middle (if any), and final heap notes directly from step data
  const keyHeapNotes: string[] = [];
  if (uniqueHeapNotes.length <= 2) {
    keyHeapNotes.push(...uniqueHeapNotes);
  } else {
    keyHeapNotes.push(uniqueHeapNotes[0]);
    const finalNote = uniqueHeapNotes[uniqueHeapNotes.length - 1];
    const peakNote =
      uniqueHeapNotes.slice(1, -1).find((n) => /O\(|泄漏|峰值|共享|覆写|短路|环状/.test(n)) ??
      uniqueHeapNotes[Math.floor(uniqueHeapNotes.length / 2)];
    if (peakNote && peakNote !== uniqueHeapNotes[0] && peakNote !== finalNote) {
      keyHeapNotes.push(peakNote);
    }
    if (finalNote !== uniqueHeapNotes[0]) {
      keyHeapNotes.push(finalNote);
    }
  }

  return {
    ruleChain,
    summaryText: activeVariant.value.summary,
    finalExplanation: finalStep?.explanation ?? '',
    keyHeapNotes,
    hasNextVariant: variantIndex.value < scenario.value.variants.length - 1,
    nextVariantLabel:
      variantIndex.value < scenario.value.variants.length - 1
        ? scenario.value.variants[variantIndex.value + 1].shortLabel
        : '',
  };
});

const visibleTraceSteps = computed(() => {
  const indexed = steps.value.map((step, idx) => ({ step, idx }));
  return traceShowAll.value ? indexed : indexed.slice(0, stepIndex.value + 1);
});

function fullExpression(step: ReductionStep): string {
  return `${step.before}${step.redex}${step.after}`;
}

function resetStepPrediction() {
  predictionState.value = 'idle';
  pickedRule.value = null;
  pickedOption.value = null;
  wrongTriedRules.value = [];
}

function togglePredictMode() {
  stopPlayback();
  predictMode.value = !predictMode.value;
  resetStepPrediction();
  if (predictMode.value) {
    traceShowAll.value = false;
  }
}

function submitPrediction(option: PredictionOption) {
  const target = nextStep.value;
  if (!target) return;
  if (predictionState.value === 'correct' || predictionState.value === 'revealed') return;

  pickedRule.value = option.rule;
  pickedOption.value = option;
  const runKey = `${scenario.value.id}:${activeVariant.value.id}`;
  const stepKey = `${runKey}:${stepIndex.value}`;

  const bumpRunStats = (isCorrect: boolean) => {
    const prev = runPredictStats.value[runKey] ?? { correct: 0, total: 0 };
    runPredictStats.value = {
      ...runPredictStats.value,
      [runKey]: {
        correct: prev.correct + (isCorrect ? 1 : 0),
        total: prev.total + 1,
      },
    };
  };

  if (option.rule === target.rule) {
    predictionState.value = 'correct';
    if (!scoredSteps.value[stepKey]) {
      scoredSteps.value = { ...scoredSteps.value, [stepKey]: true };
      bumpRunStats(true);
      recordReductionPrediction(scenario.value.id, activeVariant.value.id, true);
    }
  } else {
    predictionState.value = 'wrong';
    if (!wrongTriedRules.value.includes(option.rule)) {
      wrongTriedRules.value = [...wrongTriedRules.value, option.rule];
    }
    if (!scoredSteps.value[stepKey]) {
      scoredSteps.value = { ...scoredSteps.value, [stepKey]: true };
      bumpRunStats(false);
      recordReductionPrediction(scenario.value.id, activeVariant.value.id, false);
    }
  }
}

function revealPrediction() {
  if (!nextStep.value) return;
  predictionState.value = 'revealed';
}

function stopPlayback() {
  isPlaying.value = false;
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getIntervalMs(): number {
  const found = SPEED_OPTIONS.find((item) => item.id === playbackSpeed.value);
  const base = found ? found.ms : 2000;
  return prefersReducedMotion() ? base + 700 : base;
}

function startPlayback() {
  if (isFinalStep.value) {
    stepIndex.value = 0;
  }
  stopPlayback();
  resetStepPrediction();
  isPlaying.value = true;
  playTimer = setInterval(() => {
    if (stepIndex.value < totalSteps.value - 1) {
      stepIndex.value += 1;
    } else {
      stopPlayback();
    }
  }, getIntervalMs());
}

function setSpeed(speed: PlaybackSpeed) {
  playbackSpeed.value = speed;
  if (isPlaying.value) {
    startPlayback();
  }
}

function togglePlay() {
  if (isPlaying.value) {
    stopPlayback();
  } else {
    startPlayback();
  }
}

function prevStep() {
  stopPlayback();
  if (stepIndex.value > 0) {
    stepIndex.value -= 1;
    resetStepPrediction();
  }
}

function goNextStep() {
  stopPlayback();
  if (stepIndex.value < totalSteps.value - 1) {
    stepIndex.value += 1;
    resetStepPrediction();
  }
}

function resetStepper() {
  stopPlayback();
  stepIndex.value = 0;
  resetStepPrediction();
}

function jumpToResult() {
  stopPlayback();
  stepIndex.value = Math.max(0, totalSteps.value - 1);
  resetStepPrediction();
}

function jumpToStep(idx: number) {
  stopPlayback();
  stepIndex.value = Math.min(Math.max(0, idx), totalSteps.value - 1);
  resetStepPrediction();
}

function selectVariant(idx: number) {
  stopPlayback();
  variantIndex.value = idx;
  stepIndex.value = 0;
  resetStepPrediction();
}

function isVariantDone(variantId: string): boolean {
  return Boolean(getVariantProgress(scenario.value.id, variantId)?.completed);
}

function handleLoadGhci() {
  emit('load-ghci', activeVariant.value.ghciCode, activeVariant.value.ghciLabel);
}

function handleOpenLab() {
  emit('open-reduction-lab', props.scenarioId);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function isInsideOpenDialog(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement && target.closest('[role="dialog"]')) return true;
  return Boolean(document.querySelector('.shortcuts-dialog'));
}

function handleKeydown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (isEditableTarget(event.target) || isInsideOpenDialog(event.target)) return;

  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    prevStep();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    goNextStep();
  } else if (event.key === ' ' || event.code === 'Space') {
    // Avoid hijacking Space when focused directly on a button
    if (event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'Home') {
    event.preventDefault();
    resetStepper();
  } else if (event.key === 'End') {
    event.preventDefault();
    jumpToResult();
  } else if (event.key === 'p' || event.key === 'P') {
    event.preventDefault();
    togglePredictMode();
  }
}

function handleContainerKeydown(event: KeyboardEvent) {
  // Standalone mode uses window listener so shortcuts work without clicking the card first
  if (!props.compact) return;
  handleKeydown(event);
}

watch(
  isFinalStep,
  (reachedEnd) => {
    if (reachedEnd) {
      markReductionVariantCompleted(scenario.value.id, activeVariant.value.id);
    }
  },
  { immediate: true },
);

watch(
  () => props.scenarioId,
  () => {
    stopPlayback();
    variantIndex.value = 0;
    stepIndex.value = 0;
    resetStepPrediction();
  },
);

onMounted(() => {
  if (!props.compact) {
    window.addEventListener('keydown', handleKeydown);
  }
});

onBeforeUnmount(() => {
  stopPlayback();
  if (!props.compact) {
    window.removeEventListener('keydown', handleKeydown);
  }
});
</script>

<template>
  <section
    class="reduction-stepper"
    :class="{ 'is-compact': compact }"
    :aria-label="`等式归约步进器：${scenario.title}`"
    tabindex="0"
    @keydown="handleContainerKeydown"
  >
    <!-- Top Editorial Header -->
    <header class="stepper-head">
      <div class="stepper-title-group">
        <span class="stepper-kicker mono-num">
          <Sigma :size="13" :stroke-width="1.9" />
          <span>场景 {{ scenario.num }}</span>
          <span class="kicker-sep" aria-hidden="true">·</span>
          <span>{{ scenario.enTitle }}</span>
        </span>
        <h3 class="stepper-title">{{ scenario.title }}</h3>
        <p v-if="!compact" class="stepper-tagline">{{ scenario.tagline }}</p>
      </div>

      <div class="stepper-head-actions">
        <button
          type="button"
          class="predict-toggle-btn"
          :class="{ 'is-active': predictMode }"
          :aria-pressed="predictMode"
          title="开启后先预测下一步规则再揭晓结果（快捷键 P）"
          @click="togglePredictMode"
        >
          <Sparkles :size="14" />
          <span>{{ predictMode ? '预测模式：已开启' : '预测模式' }}</span>
          <span
            v-if="activeVariantProgress && activeVariantProgress.correctPredictions > 0"
            class="predict-score-pill mono-num"
          >
            答对 {{ activeVariantProgress.correctPredictions }}
          </span>
        </button>

        <button
          type="button"
          class="btn-secondary stepper-action-btn"
          @click="handleLoadGhci"
        >
          <Terminal :size="14" />
          <span>送入 GHCi 运行</span>
        </button>

        <button
          v-if="compact"
          type="button"
          class="btn-ghost stepper-lab-link"
          @click="handleOpenLab"
        >
          <span>在归约步进页打开</span>
          <ArrowUpRight :size="14" />
        </button>
      </div>
    </header>

    <!-- Variant Switcher (when scenario has multiple sub-variants) -->
    <div v-if="scenario.variants.length > 1" class="variant-bar" role="tablist" aria-label="归约示例变体切换">
      <button
        v-for="(variant, idx) in scenario.variants"
        :key="variant.id"
        type="button"
        role="tab"
        :aria-selected="variantIndex === idx"
        class="variant-pill"
        :class="{
          'is-active': variantIndex === idx,
          'is-done': isVariantDone(variant.id),
        }"
        @click="selectVariant(idx)"
      >
        <span class="variant-index mono-num">{{ String.fromCharCode(65 + idx) }}</span>
        <span>{{ compact ? variant.shortLabel : variant.label }}</span>
        <Check
          v-if="isVariantDone(variant.id)"
          :size="13"
          class="variant-done-icon"
          aria-label="已完成"
        />
      </button>
    </div>

    <!-- Active Variant Overview & Original Expression Strip -->
    <div class="expression-banner">
      <div class="banner-formula">
        <span class="banner-prompt mono-num" aria-hidden="true">λ&gt;</span>
        <code class="banner-code">{{ activeVariant.expression }}</code>
      </div>
      <p class="banner-summary">{{ activeVariant.summary }}</p>
    </div>

    <!-- Main Spotlight Derivation Card -->
    <div class="spotlight-card" :class="{ 'is-final': isFinalStep }">
      <div class="spotlight-meta">
        <div class="spotlight-step-tag mono-num">
          <CheckCircle2 v-if="isFinalStep" :size="14" class="final-icon" />
          <span>
            {{
              isFinalStep
                ? `第 ${stepIndex + 1} / ${totalSteps} 步 · 归约完成`
                : `第 ${stepIndex + 1} / ${totalSteps} 步`
            }}
          </span>
        </div>

        <span class="rule-badge" :class="`kind-${currentStep.ruleKind}`">
          <span class="rule-badge-code mono-num">{{ RULE_KIND_META[currentStep.ruleKind].short }}</span>
          <span>{{ currentStep.rule }}</span>
        </span>
      </div>

      <!-- Active Expression with Inline Highlighted Redex -->
      <div class="spotlight-expr-wrap" role="region" aria-live="polite" aria-label="当前归约表达式">
        <div class="spotlight-expr">
          <span class="expr-sign mono-num" aria-hidden="true">{{ stepIndex === 0 ? '⊢' : '=' }}</span>
          <code class="expr-line">
            <span v-if="currentStep.before" class="expr-context">{{ currentStep.before }}</span>
            <mark
              class="expr-redex"
              :class="[`kind-${currentStep.ruleKind}`, { 'is-result': isFinalStep }]"
            >{{ currentStep.redex }}</mark>
            <span v-if="currentStep.after" class="expr-context">{{ currentStep.after }}</span>
          </code>
        </div>

        <!-- Next-Step Equational Preview Cue (Hidden in Predict Mode until solved or revealed) -->
        <div v-if="nextStep && showNextPreview" class="spotlight-next">
          <span class="next-arrow mono-num" aria-hidden="true">⇒</span>
          <code class="next-expr">{{ fullExpression(nextStep) }}</code>
        </div>
        <div v-else-if="nextStep && predictMode && !isPlaying" class="spotlight-hidden-cue">
          <Sparkles :size="13" aria-hidden="true" />
          <span>已隐藏下一步预览，请先在下方预测第 {{ stepIndex + 2 }} 步使用的规则</span>
        </div>
        <div v-else-if="!nextStep" class="spotlight-qed mono-num">
          <span aria-hidden="true">∎</span>
          <span>已归约至最终范式（Normal Form），无更多活跃 Redex</span>
        </div>
      </div>

      <!-- Predict-First Interactive Panel -->
      <div
        v-if="showPredictPrompt && nextStep"
        class="predict-panel"
        role="region"
        aria-label="先预测下一步归约规则"
      >
        <div class="predict-head">
          <div class="predict-question">
            <span class="predict-badge mono-num">先想一步</span>
            <span>下一步（第 {{ stepIndex + 2 }} 步）会使用哪条规则来改写表达式？</span>
          </div>
          <button
            v-if="predictionState !== 'correct' && predictionState !== 'revealed'"
            type="button"
            class="btn-ghost predict-reveal-btn"
            @click="revealPrediction"
          >
            <Eye :size="13" />
            <span>直接揭晓</span>
          </button>
        </div>

        <div class="predict-options" role="group" aria-label="候选归约规则">
          <button
            v-for="opt in predictionOptions"
            :key="opt.rule"
            type="button"
            class="predict-option-btn"
            :class="{
              'is-correct':
                (predictionState === 'correct' || predictionState === 'revealed') &&
                opt.rule === nextStep.rule,
              'is-wrong': wrongTriedRules.includes(opt.rule),
              'is-picked': pickedRule === opt.rule,
            }"
            :disabled="predictionState === 'correct' || predictionState === 'revealed'"
            @click="submitPrediction(opt)"
          >
            <span class="predict-opt-code mono-num">{{ opt.shortTag }}</span>
            <span class="predict-opt-label">{{ opt.rule }}</span>
          </button>
        </div>

        <!-- Targeted Hint on Wrong Guess -->
        <div
          v-if="predictionState === 'wrong'"
          class="predict-feedback is-wrong"
          role="status"
          aria-live="polite"
        >
          <XCircle :size="16" class="predict-fb-icon" />
          <div class="predict-fb-body">
            <strong>再想一下，这条规则不是下一步的动作</strong>
            <p>{{ wrongHintText }}</p>
          </div>
          <button
            type="button"
            class="btn-secondary predict-fb-action"
            @click="revealPrediction"
          >
            直接揭晓
          </button>
        </div>

        <!-- Crisp Confirmation & Explanation on Correct Guess or Manual Reveal -->
        <div
          v-else-if="predictionState === 'correct' || predictionState === 'revealed'"
          class="predict-feedback"
          :class="predictionState === 'correct' ? 'is-correct' : 'is-revealed'"
          role="status"
          aria-live="polite"
        >
          <CheckCircle2
            v-if="predictionState === 'correct'"
            :size="16"
            class="predict-fb-icon"
          />
          <Lightbulb v-else :size="16" class="predict-fb-icon" />
          <div class="predict-fb-body">
            <strong>
              {{
                predictionState === 'correct'
                  ? `预测正确 · 下一步应用「${nextStep.rule}」`
                  : `已揭晓 · 下一步应用「${nextStep.rule}」`
              }}
            </strong>
            <p>{{ nextStep.explanation }}</p>
          </div>
          <button
            type="button"
            class="btn-primary predict-fb-action"
            @click="goNextStep"
          >
            <span>进入第 {{ stepIndex + 2 }} 步</span>
            <ChevronRight :size="14" />
          </button>
        </div>
      </div>

      <!-- Crisp Explanation & Optional Heap / Thunk State -->
      <div class="spotlight-body">
        <p class="spotlight-explanation">{{ currentStep.explanation }}</p>
        <div v-if="currentStep.heapNote" class="heap-note mono-num">
          <Layers :size="13" :stroke-width="1.8" class="heap-icon" />
          <span>{{ currentStep.heapNote }}</span>
        </div>
      </div>
    </div>

    <!-- Editorial Final-Step Variant Summary Panel -->
    <section
      v-if="isFinalStep"
      class="variant-summary-card"
      aria-label="本组归约小结"
    >
      <div class="summary-head">
        <div class="summary-title-group">
          <CheckCircle2 :size="15" class="summary-icon" />
          <h4 class="summary-title">本组归约小结</h4>
          <span class="summary-step-count mono-num">共 {{ totalSteps }} 步</span>
          <span
            v-if="activeRunPredictSummary"
            class="summary-predict-pill mono-num"
          >
            {{ activeRunPredictSummary.isCurrentRun ? '本轮预测' : '历史预测' }}
            {{ activeRunPredictSummary.correct }}/{{ activeRunPredictSummary.total }}
            ({{ activeRunPredictSummary.pct }}%)
          </span>
        </div>

        <button
          v-if="variantSummaryData.hasNextVariant"
          type="button"
          class="btn-secondary summary-next-variant-btn"
          @click="selectVariant(variantIndex + 1)"
        >
          <span>下一变体：{{ variantSummaryData.nextVariantLabel }}</span>
          <ChevronRight :size="14" />
        </button>
      </div>

      <div class="summary-rule-chain" aria-label="本组应用的规则序列">
        <span class="summary-section-label">规则序列</span>
        <ol class="summary-chain-list">
          <li
            v-for="(item, idx) in variantSummaryData.ruleChain"
            :key="item.index"
            class="summary-chain-item"
          >
            <span class="summary-rule-chip" :class="`kind-${item.ruleKind}`">
              <span class="summary-rule-code mono-num">{{ item.shortTag }}</span>
              <span>{{ item.rule }}</span>
            </span>
            <span
              v-if="idx < variantSummaryData.ruleChain.length - 1"
              class="summary-chain-arrow mono-num"
              aria-hidden="true"
            >→</span>
          </li>
        </ol>
      </div>

      <div class="summary-takeaways">
        <div class="summary-takeaway-row">
          <span class="summary-section-label">核心结论</span>
          <p class="summary-takeaway-text">{{ variantSummaryData.summaryText }}</p>
        </div>

        <div
          v-if="variantSummaryData.keyHeapNotes.length > 0"
          class="summary-takeaway-row"
        >
          <span class="summary-section-label">堆与求值轨迹</span>
          <ul class="summary-heap-list mono-num">
            <li v-for="(note, idx) in variantSummaryData.keyHeapNotes" :key="idx">
              {{ note }}
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Tactile Playback Controls, Speed Selector & Step Progress Dots -->
    <div class="controls-bar">
      <div class="controls-buttons">
        <button
          type="button"
          class="btn-secondary ctrl-btn"
          :disabled="isFirstStep"
          aria-label="上一步"
          @click="prevStep"
        >
          <ChevronLeft :size="15" />
          <span>上一步</span>
        </button>

        <button
          type="button"
          class="btn-primary ctrl-btn ctrl-play"
          :aria-label="isPlaying ? '暂停自动推演' : '自动步进播放'"
          @click="togglePlay"
        >
          <Pause v-if="isPlaying" :size="14" />
          <Play v-else :size="14" />
          <span>{{ isPlaying ? '暂停' : isFinalStep ? '重播' : '自动步进' }}</span>
        </button>

        <button
          type="button"
          class="btn-secondary ctrl-btn"
          :disabled="isFinalStep"
          aria-label="下一步"
          @click="goNextStep"
        >
          <span>下一步</span>
          <ChevronRight :size="15" />
        </button>

        <!-- Speed Selector -->
        <div class="speed-switch" role="group" aria-label="自动播放速度">
          <button
            v-for="opt in SPEED_OPTIONS"
            :key="opt.id"
            type="button"
            class="speed-btn"
            :class="{ 'is-active': playbackSpeed === opt.id }"
            :aria-pressed="playbackSpeed === opt.id"
            @click="setSpeed(opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>

        <button
          type="button"
          class="btn-ghost ctrl-icon-btn"
          :disabled="isFirstStep && !isPlaying"
          title="重置到第 1 步 (Home)"
          aria-label="重置到第 1 步"
          @click="resetStepper"
        >
          <RotateCcw :size="14" />
          <span class="ctrl-label-sm">重置</span>
        </button>

        <button
          type="button"
          class="btn-ghost ctrl-icon-btn"
          :disabled="isFinalStep"
          title="跳至最终结果 (End)"
          aria-label="跳至最终结果"
          @click="jumpToResult"
        >
          <SkipForward :size="14" />
          <span class="ctrl-label-sm">跳至结果</span>
        </button>
      </div>

      <!-- Clickable Step Progress Dots -->
      <nav class="step-dots" aria-label="归约步骤跳转">
        <button
          v-for="(step, idx) in steps"
          :key="idx"
          type="button"
          class="step-dot mono-num"
          :class="{
            'is-current': idx === stepIndex,
            'is-visited': idx < stepIndex,
          }"
          :aria-current="idx === stepIndex ? 'step' : undefined"
          :aria-label="`第 ${idx + 1} 步：${step.rule}`"
          :title="`第 ${idx + 1} 步 · ${step.rule}`"
          @click="jumpToStep(idx)"
        >
          {{ idx + 1 }}
        </button>
      </nav>
    </div>

    <!-- Subtle Inline Keyboard Shortcut Hint -->
    <div class="kbd-hint-bar mono-num" aria-label="键盘快捷键提示">
      <span>快捷键：</span>
      <kbd>←</kbd><kbd>→</kbd> 步进
      <span class="kbd-sep" aria-hidden="true">·</span>
      <kbd>Space</kbd> 播放/暂停
      <span class="kbd-sep" aria-hidden="true">·</span>
      <kbd>Home</kbd>/<kbd>End</kbd> 首尾
      <span class="kbd-sep" aria-hidden="true">·</span>
      <kbd>P</kbd> 预测模式
    </div>

    <!-- Collapsible Full Equational Derivation Trace -->
    <div class="trace-panel">
      <div class="trace-header">
        <button
          type="button"
          class="trace-toggle"
          :aria-expanded="showFullTrace"
          @click="showFullTrace = !showFullTrace"
        >
          <ChevronUp v-if="showFullTrace" :size="15" />
          <ChevronDown v-else :size="15" />
          <span>完整推导轨迹</span>
          <span class="trace-count mono-num">{{ totalSteps }} 步</span>
        </button>

        <div v-if="showFullTrace" class="trace-scope-switch">
          <button
            type="button"
            class="scope-btn"
            :class="{ 'is-active': !traceShowAll }"
            @click="traceShowAll = false"
          >
            仅看当前进度
          </button>
          <button
            type="button"
            class="scope-btn"
            :class="{ 'is-active': traceShowAll }"
            @click="traceShowAll = true"
          >
            显示全部
          </button>
        </div>
      </div>

      <ol v-if="showFullTrace" class="trace-list">
        <li
          v-for="{ step, idx } in visibleTraceSteps"
          :key="idx"
          class="trace-row"
          :class="{
            'is-current': idx === stepIndex,
            'is-future': idx > stepIndex,
            'is-final': idx === totalSteps - 1,
          }"
          tabindex="0"
          role="button"
          :aria-label="`跳至第 ${idx + 1} 步：${step.rule}`"
          @click="jumpToStep(idx)"
          @keydown.enter.prevent="jumpToStep(idx)"
          @keydown.space.prevent="jumpToStep(idx)"
        >
          <span class="trace-op mono-num" aria-hidden="true">
            {{ idx === 0 ? '⊢' : '⇒' }}
          </span>

          <div class="trace-expr-col">
            <code class="trace-expr">
              <span v-if="step.before">{{ step.before }}</span>
              <mark
                class="trace-redex"
                :class="[`kind-${step.ruleKind}`, { 'is-result': idx === totalSteps - 1 }]"
              >{{ step.redex }}</mark>
              <span v-if="step.after">{{ step.after }}</span>
            </code>
          </div>

          <span class="trace-rule mono-num" :class="`kind-${step.ruleKind}`">
            {{ step.rule }}
          </span>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.reduction-stepper {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  box-shadow: var(--shadow-paper);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.reduction-stepper:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Header */
.stepper-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem 1.2rem;
  padding: 1.2rem 1.4rem 1.05rem;
  border-bottom: 1px solid var(--border-subtle);
}

.is-compact .stepper-head {
  padding: 1rem 1.2rem 0.9rem;
}

.stepper-title-group {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  min-width: 0;
  flex: 1 1 280px;
}

.stepper-kicker {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.36rem;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--accent);
}

.kicker-sep {
  opacity: 0.4;
}

.stepper-title {
  font-family: var(--font-display);
  font-size: 1.42rem;
  font-weight: 600;
  line-height: 1.24;
  color: var(--ink-primary);
}

.is-compact .stepper-title {
  font-size: 1.25rem;
}

.stepper-tagline {
  font-size: 0.88rem;
  line-height: 1.65;
  color: var(--ink-secondary);
  max-width: 64ch;
}

.stepper-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  flex-shrink: 0;
}

.stepper-lab-link {
  color: var(--accent);
  font-size: 0.8rem;
}

/* Variant Pill Switcher */
.variant-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding: 0.78rem 1.4rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
}

.is-compact .variant-bar {
  padding: 0.65rem 1.2rem;
}

.variant-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 34px;
  padding: 0.32rem 0.76rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8rem;
  font-weight: 500;
  line-height: 1.3;
  transition: border-color 0.15s var(--ease-out-quart), background-color 0.15s var(--ease-out-quart), color 0.15s var(--ease-out-quart);
}

.variant-pill:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.variant-pill.is-active {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.variant-index {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 3px;
  font-size: 0.68rem;
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
}

.variant-pill.is-active .variant-index {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

/* Expression Banner */
.expression-banner {
  padding: 0.85rem 1.4rem;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.is-compact .expression-banner {
  padding: 0.75rem 1.2rem;
}

.banner-formula {
  display: flex;
  align-items: baseline;
  gap: 0.55rem;
  padding: 0.52rem 0.82rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-code);
  border: 1px solid var(--border-code);
  overflow-x: auto;
}

.banner-prompt {
  color: var(--ink-code-muted);
  font-size: 0.8rem;
  user-select: none;
  flex-shrink: 0;
}

.banner-code {
  color: var(--ink-code);
  font-size: 0.86rem;
  line-height: 1.5;
  white-space: nowrap;
}

.banner-summary {
  font-size: 0.84rem;
  line-height: 1.66;
  color: var(--ink-secondary);
}

/* Main Spotlight Derivation Card */
.spotlight-card {
  margin: 1.15rem 1.4rem 0.95rem;
  padding: 1.1rem 1.2rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-elevated);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  transition: border-color 0.2s var(--ease-out-quart);
}

.is-compact .spotlight-card {
  margin: 0.95rem 1.2rem 0.85rem;
  padding: 0.95rem 1rem;
}

.spotlight-card.is-final {
  border-color: var(--semantic-ok);
}

.spotlight-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.8rem;
}

.spotlight-step-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.final-icon {
  color: var(--semantic-ok);
}

/* Rule Badges (Semantic Editorial Tints) */
.rule-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.22rem 0.62rem;
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
}

.rule-badge-code {
  font-size: 0.65rem;
  letter-spacing: 0.05em;
  opacity: 0.78;
}

.rule-badge.kind-pattern,
.trace-rule.kind-pattern {
  color: var(--accent);
  background-color: var(--accent-soft);
  border-color: var(--accent-border);
}

.rule-badge.kind-beta,
.trace-rule.kind-beta {
  color: var(--semantic-info);
  background-color: var(--semantic-info-soft);
  border-color: rgba(45, 90, 136, 0.28);
}

.rule-badge.kind-thunk,
.trace-rule.kind-thunk {
  color: var(--semantic-warn);
  background-color: var(--semantic-warn-soft);
  border-color: var(--semantic-warn-border);
}

.rule-badge.kind-whnf,
.trace-rule.kind-whnf {
  color: var(--semantic-warn);
  background-color: var(--semantic-warn-soft);
  border-color: var(--semantic-warn-border);
}

.rule-badge.kind-share,
.trace-rule.kind-share {
  color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  border-color: rgba(38, 106, 74, 0.32);
}

.rule-badge.kind-law,
.trace-rule.kind-law {
  color: var(--semantic-info);
  background-color: var(--semantic-info-soft);
  border-color: rgba(45, 90, 136, 0.28);
}

.rule-badge.kind-desugar,
.trace-rule.kind-desugar {
  color: var(--accent);
  background-color: var(--accent-soft);
  border-color: var(--accent-border);
}

.rule-badge.kind-shortcircuit,
.trace-rule.kind-shortcircuit {
  color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  border-color: rgba(38, 106, 74, 0.32);
}

/* Expression Spotlight Box */
.spotlight-expr-wrap {
  padding: 0.9rem 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  overflow-x: auto;
}

.spotlight-expr {
  display: flex;
  align-items: baseline;
  gap: 0.65rem;
  min-width: max-content;
}

.expr-sign {
  color: var(--ink-muted);
  font-size: 0.92rem;
  user-select: none;
  flex-shrink: 0;
}

.expr-line {
  font-family: var(--font-mono);
  font-size: 1.02rem;
  line-height: 1.65;
  color: var(--ink-primary);
  white-space: pre;
}

.is-compact .expr-line {
  font-size: 0.94rem;
}

.expr-context {
  color: var(--ink-secondary);
}

/* Highlighted Active Redex — Editorial Tint + Underline (Zero Neon Glow) */
.expr-redex {
  font-family: inherit;
  font-weight: 600;
  padding: 0.14em 0.34em;
  border-radius: 4px;
  border-bottom: 2px solid var(--accent);
  background-color: var(--accent-soft);
  color: var(--ink-primary);
}

.expr-redex.kind-thunk,
.expr-redex.kind-whnf {
  background-color: var(--semantic-warn-soft);
  border-bottom-color: var(--semantic-warn);
}

.expr-redex.kind-beta,
.expr-redex.kind-law {
  background-color: var(--semantic-info-soft);
  border-bottom-color: var(--semantic-info);
}

.expr-redex.kind-share,
.expr-redex.kind-shortcircuit,
.expr-redex.is-result {
  background-color: var(--semantic-ok-soft);
  border-bottom-color: var(--semantic-ok);
}

/* Next-Step Cue */
.spotlight-next {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  padding-top: 0.55rem;
  border-top: 1px dashed var(--border-subtle);
  min-width: max-content;
}

.next-arrow {
  color: var(--accent);
  font-size: 0.88rem;
  font-weight: 700;
  flex-shrink: 0;
}

.next-expr {
  font-family: var(--font-mono);
  font-size: 0.86rem;
  color: var(--ink-muted);
  white-space: pre;
}

.spotlight-qed {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--border-subtle);
  font-size: 0.78rem;
  color: var(--semantic-ok);
  font-weight: 600;
}

/* Explanation & Heap Note */
.spotlight-body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.spotlight-explanation {
  font-size: 0.9rem;
  line-height: 1.72;
  color: var(--ink-primary);
}

.heap-note {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  align-self: flex-start;
  padding: 0.28rem 0.65rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.75rem;
  line-height: 1.45;
  max-width: 100%;
  word-break: break-word;
}

.heap-icon {
  color: var(--accent);
  flex-shrink: 0;
}

/* Tactile Playback Controls */
.controls-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 0 1.4rem 1.05rem;
}

.is-compact .controls-bar {
  padding: 0 1.2rem 0.9rem;
}

.controls-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
}

.ctrl-btn {
  padding: 0.38rem 0.76rem;
  font-size: 0.8rem;
}

.ctrl-play {
  min-width: 96px;
}

.ctrl-icon-btn {
  padding: 0.34rem 0.56rem;
  font-size: 0.78rem;
}

.step-dots {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.32rem;
}

.step-dot {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-muted);
  font-size: 0.72rem;
  font-weight: 600;
  display: inline-grid;
  place-items: center;
  padding: 0;
  transition: background-color 0.14s var(--ease-out-quart), border-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.step-dot:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.step-dot.is-visited {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.step-dot.is-current {
  border-color: var(--accent);
  background-color: var(--accent);
  color: var(--accent-contrast);
}

/* Collapsible Full Trace */
.trace-panel {
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.trace-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding: 0.68rem 1.4rem;
}

.is-compact .trace-header {
  padding: 0.6rem 1.2rem;
}

.trace-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  border: 0;
  background: transparent;
  padding: 0.2rem 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.trace-toggle:hover {
  color: var(--accent);
}

.trace-count {
  font-size: 0.72rem;
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
}

.trace-scope-switch {
  display: inline-flex;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  overflow: hidden;
  background-color: var(--bg-elevated);
}

.scope-btn {
  border: 0;
  background: transparent;
  padding: 0.24rem 0.58rem;
  font-size: 0.73rem;
  color: var(--ink-muted);
  transition: background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.scope-btn.is-active {
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-weight: 600;
}

.trace-list {
  list-style: none;
  margin: 0;
  padding: 0.25rem 1.4rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
}

.is-compact .trace-list {
  padding: 0.2rem 1.2rem 1rem;
}

.trace-row {
  display: grid;
  grid-template-columns: 1.35rem minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 0.45rem 0.75rem;
  padding: 0.46rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out-quart), border-color 0.14s var(--ease-out-quart), opacity 0.14s var(--ease-out-quart);
}

.trace-row:hover {
  background-color: var(--bg-elevated);
}

.trace-row.is-current {
  background-color: var(--accent-soft);
  border-color: var(--accent-border);
}

.trace-row.is-future {
  opacity: 0.62;
}

.trace-row.is-future:hover {
  opacity: 0.92;
}

.trace-op {
  color: var(--ink-muted);
  font-size: 0.82rem;
  text-align: center;
}

.trace-row.is-current .trace-op {
  color: var(--accent);
  font-weight: 700;
}

.trace-expr-col {
  overflow-x: auto;
}

.trace-expr {
  font-family: var(--font-mono);
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--ink-primary);
  white-space: nowrap;
}

.trace-redex {
  font-family: inherit;
  padding: 0.04em 0.24em;
  border-radius: 3px;
  background-color: var(--accent-soft);
  color: var(--ink-primary);
  font-weight: 600;
}

.trace-redex.kind-thunk,
.trace-redex.kind-whnf {
  background-color: var(--semantic-warn-soft);
}

.trace-redex.kind-beta,
.trace-redex.kind-law {
  background-color: var(--semantic-info-soft);
}

.trace-redex.kind-share,
.trace-redex.kind-shortcircuit,
.trace-redex.is-result {
  background-color: var(--semantic-ok-soft);
}

.trace-rule {
  font-size: 0.69rem;
  padding: 0.12rem 0.45rem;
  border-radius: 3px;
  border: 1px solid var(--border-subtle);
  white-space: nowrap;
}

/* Mobile Responsive (390px) */
@media (max-width: 767px) {
  .stepper-head,
  .variant-bar,
  .expression-banner,
  .controls-bar,
  .trace-header,
  .trace-list {
    padding-left: 1rem;
    padding-right: 1rem;
  }

  .spotlight-card {
    margin-left: 1rem;
    margin-right: 1rem;
    padding: 0.9rem;
  }

  .stepper-head-actions {
    width: 100%;
  }

  .stepper-action-btn {
    flex: 1 1 auto;
  }

  .controls-buttons {
    width: 100%;
  }

  .ctrl-btn {
    flex: 1 1 auto;
  }

  .step-dot {
    width: 34px;
    height: 34px;
  }

  .trace-row {
    grid-template-columns: 1.2rem minmax(0, 1fr);
  }

  .trace-rule {
    grid-column: 2;
    justify-self: start;
  }
}

/* =========================================
   V4 Predict Mode, Speed Switch & Micro-interactions
   ========================================= */
.predict-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 36px;
  padding: 0.36rem 0.78rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.16s var(--ease-out-quart),
    border-color 0.16s var(--ease-out-quart),
    color 0.16s var(--ease-out-quart),
    transform 0.13s var(--ease-out-quart);
}

.predict-toggle-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.predict-toggle-btn:active,
.ctrl-btn:active:not(:disabled),
.variant-pill:active,
.step-dot:active,
.predict-option-btn:active:not(:disabled) {
  transform: translateY(1px) scale(0.985);
}

.predict-toggle-btn.is-active {
  background-color: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
}

.predict-score-pill {
  font-size: 0.69rem;
  padding: 0.06rem 0.4rem;
  border-radius: 999px;
  background-color: var(--accent-soft);
  color: var(--accent);
}

.predict-toggle-btn.is-active .predict-score-pill {
  background-color: rgba(255, 255, 255, 0.22);
  color: var(--accent-contrast);
}

.variant-done-icon {
  color: var(--semantic-ok);
  flex-shrink: 0;
}

.spotlight-hidden-cue {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--border-subtle);
  font-size: 0.78rem;
  color: var(--accent);
  font-weight: 500;
}

.predict-panel {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 0.88rem 0.96rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent-border);
  background-color: var(--bg-surface);
  animation: stepper-pop 0.16s var(--ease-out-quart);
}

.predict-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.predict-question {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.predict-badge {
  font-size: 0.69rem;
  font-weight: 700;
  padding: 0.1rem 0.42rem;
  border-radius: 4px;
  background-color: var(--accent-soft);
  color: var(--accent);
}

.predict-reveal-btn {
  font-size: 0.76rem;
  padding: 0.24rem 0.55rem;
  color: var(--ink-secondary);
}

.predict-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.predict-option-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 40px;
  padding: 0.48rem 0.72rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s var(--ease-out-quart),
    background-color 0.15s var(--ease-out-quart),
    transform 0.13s var(--ease-out-quart),
    opacity 0.15s var(--ease-out-quart);
}

.predict-option-btn:hover:not(:disabled) {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.predict-option-btn:disabled {
  cursor: default;
}

.predict-option-btn.is-wrong {
  border-color: var(--semantic-error);
  background-color: var(--semantic-error-soft);
  color: var(--semantic-error);
  opacity: 0.85;
}

.predict-option-btn.is-correct {
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  color: var(--semantic-ok);
  font-weight: 600;
}

.predict-opt-code {
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.08rem 0.34rem;
  border-radius: 3px;
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
  flex-shrink: 0;
}

.predict-option-btn.is-correct .predict-opt-code {
  background-color: var(--bg-surface);
  color: var(--semantic-ok);
}

.predict-option-btn.is-wrong .predict-opt-code {
  background-color: var(--bg-surface);
  color: var(--semantic-error);
}

.predict-opt-label {
  min-width: 0;
  line-height: 1.35;
}

.predict-feedback {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.68rem 0.82rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  animation: stepper-pop 0.16s var(--ease-out-quart);
}

.predict-feedback.is-wrong {
  background-color: var(--semantic-error-soft);
  border-color: var(--semantic-error);
}

.predict-feedback.is-correct {
  background-color: var(--semantic-ok-soft);
  border-color: var(--semantic-ok);
}

.predict-feedback.is-revealed {
  background-color: var(--bg-elevated);
  border-color: var(--border-strong);
}

.predict-fb-icon {
  flex-shrink: 0;
}

.predict-feedback.is-wrong .predict-fb-icon {
  color: var(--semantic-error);
}

.predict-feedback.is-correct .predict-fb-icon {
  color: var(--semantic-ok);
}

.predict-feedback.is-revealed .predict-fb-icon {
  color: var(--accent);
}

.predict-fb-body {
  flex: 1;
  min-width: 0;
}

.predict-fb-body strong {
  display: block;
  font-size: 0.82rem;
  color: var(--ink-primary);
  margin-bottom: 0.15rem;
}

.predict-fb-body p {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.predict-fb-action {
  flex-shrink: 0;
  font-size: 0.78rem;
  padding: 0.34rem 0.68rem;
}

/* Playback Speed Selector */
.speed-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
}

.speed-btn {
  border: 0;
  background: transparent;
  padding: 0.24rem 0.5rem;
  border-radius: 4px;
  font-size: 0.73rem;
  font-weight: 500;
  color: var(--ink-muted);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.speed-btn:hover {
  color: var(--ink-primary);
}

.speed-btn.is-active {
  background-color: var(--bg-surface);
  color: var(--accent);
  font-weight: 600;
}

/* Inline Keyboard Hint */
.kbd-hint-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.32rem;
  padding: 0 1.4rem 0.85rem;
  font-size: 0.71rem;
  color: var(--ink-muted);
}

.is-compact .kbd-hint-bar {
  padding: 0 1.2rem 0.75rem;
}

.kbd-hint-bar kbd {
  display: inline-block;
  padding: 0.04rem 0.34rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-elevated);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  line-height: 1.3;
}

.kbd-sep {
  opacity: 0.45;
}

/* V5 Final-Step Variant Summary Panel */
.variant-summary-card {
  margin: 0 1.4rem 0.95rem;
  padding: 0.95rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--accent-border);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  animation: stepper-pop 0.16s var(--ease-out-quart);
}

.is-compact .variant-summary-card {
  margin: 0 1.2rem 0.85rem;
}

.summary-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.85rem;
}

.summary-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.summary-icon {
  color: var(--semantic-ok);
  flex-shrink: 0;
}

.summary-title {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.summary-step-count {
  font-size: 0.72rem;
  color: var(--ink-muted);
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.summary-predict-pill {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--accent);
  padding: 0.08rem 0.48rem;
  border-radius: 999px;
  background-color: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.summary-next-variant-btn {
  font-size: 0.76rem;
  padding: 0.3rem 0.65rem;
}

.summary-rule-chain,
.summary-takeaway-row {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  align-items: baseline;
  gap: 0.55rem;
}

.summary-section-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-muted);
  white-space: nowrap;
}

.summary-chain-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.32rem 0.28rem;
}

.summary-chain-item {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
}

.summary-rule-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.14rem 0.46rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.73rem;
  line-height: 1.35;
}

.summary-rule-code {
  font-size: 0.64rem;
  font-weight: 700;
  color: var(--accent);
}

.summary-rule-chip.kind-thunk .summary-rule-code,
.summary-rule-chip.kind-whnf .summary-rule-code {
  color: var(--semantic-warn);
}

.summary-rule-chip.kind-share .summary-rule-code {
  color: var(--semantic-ok);
}

.summary-rule-chip.kind-shortcircuit .summary-rule-code {
  color: var(--semantic-error);
}

.summary-chain-arrow {
  font-size: 0.72rem;
  color: var(--ink-muted);
  opacity: 0.65;
}

.summary-takeaways {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-subtle);
}

.summary-takeaway-text {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.62;
  color: var(--ink-secondary);
}

.summary-heap-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.24rem;
  font-size: 0.74rem;
  line-height: 1.5;
  color: var(--ink-secondary);
}

.summary-heap-list li {
  padding: 0.2rem 0.48rem;
  border-radius: 4px;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

/* V5 Focus-Visible Accessibility */
.reduction-stepper button:focus-visible,
.trace-row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (max-width: 767px) {
  .summary-rule-chain,
  .summary-takeaway-row {
    grid-template-columns: 1fr;
    gap: 0.25rem;
  }

  .predict-options {
    grid-template-columns: 1fr;
  }

  .predict-feedback {
    flex-direction: column;
    align-items: flex-start;
  }

  .kbd-hint-bar {
    display: none;
  }
}

@keyframes stepper-pop {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .predict-panel,
  .predict-feedback,
  .variant-summary-card {
    animation: none;
  }

  .predict-toggle-btn,
  .predict-option-btn,
  .variant-pill,
  .step-dot,
  .speed-btn,
  .spotlight-card {
    transition: none;
  }

  .predict-toggle-btn:active,
  .ctrl-btn:active:not(:disabled),
  .variant-pill:active,
  .step-dot:active,
  .predict-option-btn:active:not(:disabled) {
    transform: none;
  }
}
</style>
