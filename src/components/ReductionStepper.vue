<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue';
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
  Sigma,
} from 'lucide-vue-next';
import type { ReductionScenarioId } from '../types/haskell';
import {
  getReductionScenario,
  RULE_KIND_META,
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

const scenario = computed(() => getReductionScenario(props.scenarioId));
const variantIndex = ref(0);
const stepIndex = ref(0);
const isPlaying = ref(false);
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

const visibleTraceSteps = computed(() => {
  const indexed = steps.value.map((step, idx) => ({ step, idx }));
  return traceShowAll.value ? indexed : indexed.slice(0, stepIndex.value + 1);
});

function fullExpression(step: ReductionStep): string {
  return `${step.before}${step.redex}${step.after}`;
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

function startPlayback() {
  if (isFinalStep.value) {
    stepIndex.value = 0;
  }
  stopPlayback();
  isPlaying.value = true;
  const intervalMs = prefersReducedMotion() ? 2800 : 2100;
  playTimer = setInterval(() => {
    if (stepIndex.value < totalSteps.value - 1) {
      stepIndex.value += 1;
    } else {
      stopPlayback();
    }
  }, intervalMs);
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
  }
}

function goNextStep() {
  stopPlayback();
  if (stepIndex.value < totalSteps.value - 1) {
    stepIndex.value += 1;
  }
}

function resetStepper() {
  stopPlayback();
  stepIndex.value = 0;
}

function jumpToResult() {
  stopPlayback();
  stepIndex.value = Math.max(0, totalSteps.value - 1);
}

function jumpToStep(idx: number) {
  stopPlayback();
  stepIndex.value = Math.min(Math.max(0, idx), totalSteps.value - 1);
}

function selectVariant(idx: number) {
  stopPlayback();
  variantIndex.value = idx;
  stepIndex.value = 0;
}

function handleLoadGhci() {
  emit('load-ghci', activeVariant.value.ghciCode, activeVariant.value.ghciLabel);
}

function handleOpenLab() {
  emit('open-reduction-lab', props.scenarioId);
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    prevStep();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    goNextStep();
  }
}

watch(
  () => props.scenarioId,
  () => {
    stopPlayback();
    variantIndex.value = 0;
    stepIndex.value = 0;
  },
);

onBeforeUnmount(() => {
  stopPlayback();
});
</script>

<template>
  <section
    class="reduction-stepper"
    :class="{ 'is-compact': compact }"
    :aria-label="`等式归约步进器：${scenario.title}`"
    tabindex="0"
    @keydown="handleKeydown"
  >
    <!-- Top Editorial Header -->
    <header class="stepper-head">
      <div class="stepper-title-group">
        <span class="stepper-kicker mono-num">
          <Sigma :size="13" :stroke-width="1.9" />
          <span>EQUATIONAL REDUCTION · {{ scenario.num }}</span>
          <span class="kicker-sep" aria-hidden="true">/</span>
          <span>{{ scenario.enTitle }}</span>
        </span>
        <h3 class="stepper-title">{{ scenario.title }}</h3>
        <p v-if="!compact" class="stepper-tagline">{{ scenario.tagline }}</p>
      </div>

      <div class="stepper-head-actions">
        <button
          type="button"
          class="btn-secondary stepper-action-btn"
          @click="handleLoadGhci"
        >
          <Terminal :size="14" />
          <span>送入 GHCi 沙盒运行</span>
        </button>

        <button
          v-if="compact"
          type="button"
          class="btn-ghost stepper-lab-link"
          @click="handleOpenLab"
        >
          <span>在完整归约实验室打开</span>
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
        :class="{ 'is-active': variantIndex === idx }"
        @click="selectVariant(idx)"
      >
        <span class="variant-index mono-num">{{ String.fromCharCode(65 + idx) }}</span>
        <span>{{ compact ? variant.shortLabel : variant.label }}</span>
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
            {{ isFinalStep ? `STEP ${stepIndex + 1} / ${totalSteps} · 归约完成` : `STEP ${stepIndex + 1} / ${totalSteps}` }}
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

        <!-- Next-Step Equational Preview Cue -->
        <div v-if="nextStep" class="spotlight-next">
          <span class="next-arrow mono-num" aria-hidden="true">⇒</span>
          <code class="next-expr">{{ fullExpression(nextStep) }}</code>
        </div>
        <div v-else class="spotlight-qed mono-num">
          <span aria-hidden="true">∎</span>
          <span>已归约至最终范式（Normal Form），无更多活跃 Redex</span>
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

    <!-- Tactile Playback Controls & Step Progress Dots -->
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

        <button
          type="button"
          class="btn-ghost ctrl-icon-btn"
          :disabled="isFirstStep && !isPlaying"
          title="重置到第 1 步"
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
          title="跳至最终结果"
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
          <span>完整等式推导轨迹 (Full Trace)</span>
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
          @click="jumpToStep(idx)"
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
</style>
