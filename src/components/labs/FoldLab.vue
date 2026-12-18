<script setup lang="ts">
import { computed, nextTick, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { gsap } from 'gsap';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  GitBranch,
  Infinity as InfinityIcon,
  Layers,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Terminal,
  X,
  Zap,
} from 'lucide-vue-next';
import {
  FOLD_OPERATORS,
  FOLD_PRESETS,
  buildGhciCode,
  layoutTree,
  simulateAllFolds,
  type FoldAlgorithm,
  type FoldAlgorithmTrace,
  type FoldOperatorId,
  type FoldPreset,
  type FoldSimulationConfig,
  type FoldTraceFrame,
  type TreeLayout,
  type TreeNodeKind,
} from '../../engine/foldSimulator';

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const labRoot = ref<HTMLElement | null>(null);
const activePresetId = ref<string>(FOLD_PRESETS[0].id);
const viewMode = ref<'compare' | FoldAlgorithm>('compare');
const showParamEditor = ref<boolean>(true);

const config = reactive<FoldSimulationConfig>({
  operator: FOLD_PRESETS[0].config.operator,
  elements: [...FOLD_PRESETS[0].config.elements],
  initialValue: FOLD_PRESETS[0].config.initialValue,
  infinite: FOLD_PRESETS[0].config.infinite,
  streamTake: FOLD_PRESETS[0].config.streamTake ?? 4,
});

const newElemInput = ref<string>('');
const currentStep = ref<number>(0);
const isPlaying = ref<boolean>(false);
const playbackSpeed = ref<number>(1);
const prefersReducedMotion = ref<boolean>(false);

let playTimer: ReturnType<typeof setInterval> | null = null;
let mm: gsap.MatchMedia | null = null;
let stepCtx: gsap.Context | null = null;

// ---------------------------------------------------------------------------
// Computed Simulation & Frames
// ---------------------------------------------------------------------------

const operatorList = Object.values(FOLD_OPERATORS);
const currentOpMeta = computed(() => FOLD_OPERATORS[config.operator]);

const simulation = computed(() =>
  simulateAllFolds({
    operator: config.operator,
    elements: [...config.elements],
    initialValue: config.initialValue,
    infinite: config.infinite,
    streamTake: config.streamTake,
  })
);

const totalSteps = computed(() => {
  if (viewMode.value === 'compare') {
    return Math.max(1, simulation.value.maxSteps);
  }
  return Math.max(1, simulation.value[viewMode.value].frames.length);
});

const maxStepIndex = computed(() => Math.max(0, totalSteps.value - 1));

function frameForAlgorithm(algo: FoldAlgorithm): FoldTraceFrame {
  const trace = simulation.value[algo];
  const idx = Math.min(currentStep.value, trace.frames.length - 1);
  return trace.frames[Math.max(0, idx)];
}

const compareLanes = computed(() => {
  const algos: FoldAlgorithm[] = ['foldl', 'foldlPrime', 'foldr'];
  return algos.map((algo) => {
    const trace = simulation.value[algo];
    const frame = frameForAlgorithm(algo);
    const treeLayout = layoutTree(frame.tree, true);
    return { algo, trace, frame, treeLayout };
  });
});

const singleTrace = computed<FoldAlgorithmTrace>(() => {
  const algo: FoldAlgorithm = viewMode.value === 'compare' ? 'foldl' : viewMode.value;
  return simulation.value[algo];
});

const singleFrame = computed<FoldTraceFrame>(() => {
  const algo: FoldAlgorithm = viewMode.value === 'compare' ? 'foldl' : viewMode.value;
  return frameForAlgorithm(algo);
});

const singleTreeLayout = computed<TreeLayout>(() => layoutTree(singleFrame.value.tree, false));

const peakScaleDenominator = computed(() => {
  const sim = simulation.value;
  return Math.max(
    4,
    sim.foldl.peakThunks,
    sim.foldlPrime.peakThunks,
    sim.foldr.peakThunks
  );
});

const meterEntries = computed(() => {
  const algos: FoldAlgorithm[] = ['foldl', 'foldlPrime', 'foldr'];
  const denom = peakScaleDenominator.value;
  return algos.map((algo) => {
    const trace = simulation.value[algo];
    const frame = frameForAlgorithm(algo);
    const liveRatio = Math.min(1, frame.heapThunks / denom);
    const peakRatio = Math.min(1, frame.maxHeapThunks / denom);

    let tone: 'ok' | 'warn' | 'error' | 'info' = 'info';
    if (frame.terminalStatus === 'diverged') {
      tone = 'error';
    } else if (algo === 'foldlPrime') {
      tone = 'ok';
    } else if (frame.terminalStatus === 'short-circuit' || frame.terminalStatus === 'streaming') {
      tone = 'ok';
    } else if (frame.heapThunks >= 3) {
      tone = 'error';
    } else if (frame.heapThunks >= 2) {
      tone = 'warn';
    } else if (frame.isTerminal) {
      tone = 'ok';
    }

    return {
      algo,
      displayName: trace.displayName,
      chineseTitle: trace.chineseTitle,
      heapThunks: frame.heapThunks,
      maxHeapThunks: frame.maxHeapThunks,
      stackDepth: frame.stackDepth,
      liveRatio,
      peakRatio,
      tone,
      phaseLabel: frame.phaseLabel,
      spaceComplexity: trace.spaceComplexity,
      terminalStatus: frame.terminalStatus,
    };
  });
});

// ---------------------------------------------------------------------------
// Playback & Config Controls
// ---------------------------------------------------------------------------

function stopPlayback() {
  isPlaying.value = false;
  if (playTimer !== null) {
    clearInterval(playTimer);
    playTimer = null;
  }
}

function startPlayback() {
  if (currentStep.value >= maxStepIndex.value) {
    currentStep.value = 0;
  }
  stopPlayback();
  isPlaying.value = true;
  const intervalMs = Math.round(1250 / playbackSpeed.value);
  playTimer = setInterval(() => {
    if (currentStep.value < maxStepIndex.value) {
      currentStep.value += 1;
    } else {
      stopPlayback();
    }
  }, intervalMs);
}

function togglePlayback() {
  if (isPlaying.value) {
    stopPlayback();
  } else {
    startPlayback();
  }
}

function stepPrev() {
  stopPlayback();
  if (currentStep.value > 0) {
    currentStep.value -= 1;
  }
}

function stepNext() {
  stopPlayback();
  if (currentStep.value < maxStepIndex.value) {
    currentStep.value += 1;
  }
}

function resetPlayback() {
  stopPlayback();
  currentStep.value = 0;
}

function jumpToEnd() {
  stopPlayback();
  currentStep.value = maxStepIndex.value;
}

function setSpeed(speed: number) {
  playbackSpeed.value = speed;
  if (isPlaying.value) {
    startPlayback();
  }
}

function applyPreset(preset: FoldPreset) {
  stopPlayback();
  activePresetId.value = preset.id;
  config.operator = preset.config.operator;
  config.elements = [...preset.config.elements];
  config.initialValue = preset.config.initialValue;
  config.infinite = preset.config.infinite;
  config.streamTake = preset.config.streamTake ?? 4;
  currentStep.value = 0;
}

function selectOperator(opId: FoldOperatorId) {
  stopPlayback();
  activePresetId.value = 'custom';
  const prevKind = FOLD_OPERATORS[config.operator].valueKind;
  const nextMeta = FOLD_OPERATORS[opId];
  config.operator = opId;

  if (prevKind !== nextMeta.valueKind) {
    config.elements = config.infinite
      ? [...nextMeta.defaultInfiniteElements]
      : [...nextMeta.defaultElements];
    config.initialValue = nextMeta.defaultInitial;
  }
  currentStep.value = 0;
}

function toggleInfinite(val: boolean) {
  stopPlayback();
  activePresetId.value = 'custom';
  config.infinite = val;
  if (val && config.elements.length === 0) {
    config.elements = [...currentOpMeta.value.defaultInfiniteElements];
  }
  currentStep.value = 0;
}

function updateElementAt(index: number, value: string) {
  stopPlayback();
  activePresetId.value = 'custom';
  config.elements[index] = value;
  currentStep.value = Math.min(currentStep.value, maxStepIndex.value);
}

function removeElementAt(index: number) {
  stopPlayback();
  activePresetId.value = 'custom';
  if (config.infinite && config.elements.length <= 1) return;
  config.elements.splice(index, 1);
  currentStep.value = 0;
}

function addElement() {
  if (config.elements.length >= 6) return;
  stopPlayback();
  activePresetId.value = 'custom';

  const trimmed = newElemInput.value.trim();
  const meta = currentOpMeta.value;
  let nextVal = trimmed;

  if (!nextVal) {
    if (meta.valueKind === 'int' || meta.valueKind === 'list-int') {
      const last = Number.parseInt(config.elements[config.elements.length - 1] ?? '0', 10);
      nextVal = String(Number.isFinite(last) ? last + 1 : 1);
    } else if (meta.valueKind === 'bool') {
      nextVal = config.operator === 'and' ? 'True' : 'False';
    } else {
      const sample = ['"e"', '"l"', '"l"', '"!"'];
      nextVal = sample[config.elements.length % sample.length];
    }
  }

  config.elements.push(nextVal);
  newElemInput.value = '';
  currentStep.value = 0;
}

function toggleBoolElement(index: number) {
  const cur = config.elements[index]?.trim().toLowerCase() === 'true';
  updateElementAt(index, cur ? 'False' : 'True');
}

function toggleBoolInitial() {
  stopPlayback();
  activePresetId.value = 'custom';
  const cur = config.initialValue.trim().toLowerCase() === 'true';
  config.initialValue = cur ? 'False' : 'True';
  currentStep.value = 0;
}

function switchViewMode(mode: 'compare' | FoldAlgorithm) {
  stopPlayback();
  viewMode.value = mode;
  currentStep.value = Math.min(currentStep.value, maxStepIndex.value);
}

function handleLoadGhci() {
  const payload = buildGhciCode(
    {
      operator: config.operator,
      elements: [...config.elements],
      initialValue: config.initialValue,
      infinite: config.infinite,
      streamTake: config.streamTake,
    },
    viewMode.value
  );
  emit('load-ghci', payload.code, payload.label);
}

// ---------------------------------------------------------------------------
// Visual helper mappings
// ---------------------------------------------------------------------------

function nodeKindClass(kind: TreeNodeKind): string {
  return `node-kind-${kind}`;
}

function statusBadgeText(frame: FoldTraceFrame): string {
  if (frame.terminalStatus === 'diverged') return '发散 ⊥';
  if (frame.terminalStatus === 'short-circuit') return '短路完成';
  if (frame.terminalStatus === 'streaming') return '流式产出';
  if (frame.terminalStatus === 'done') return '求值完成';
  return frame.phaseLabel;
}

function statusToneClass(frame: FoldTraceFrame): string {
  if (frame.terminalStatus === 'diverged') return 'tone-error';
  if (
    frame.terminalStatus === 'short-circuit' ||
    frame.terminalStatus === 'streaming' ||
    frame.terminalStatus === 'done'
  ) {
    return 'tone-ok';
  }
  if (frame.phase === 'build-thunk') return 'tone-warn';
  if (frame.phase === 'strict-eval' || frame.phase === 'stream-yield') return 'tone-accent';
  return 'tone-info';
}

// ---------------------------------------------------------------------------
// GSAP Transitions (gsap.matchMedia + scoped gsap.context)
// ---------------------------------------------------------------------------

function animateStepTransition() {
  if (!labRoot.value) return;

  stepCtx?.revert();
  stepCtx = null;

  if (prefersReducedMotion.value) return;

  const root = labRoot.value;
  stepCtx = gsap.context(() => {
    const innerNodes = root.querySelectorAll('.svg-tree-node-inner');
    const edges = root.querySelectorAll('.svg-tree-edge');
    const redexRings = root.querySelectorAll('.redex-pulse-ring');
    const narrationCards = root.querySelectorAll('.live-narration-card');

    if (innerNodes.length > 0) {
      gsap.fromTo(
        innerNodes,
        { autoAlpha: 0.25, scale: 0.92, transformOrigin: 'center center' },
        {
          autoAlpha: 1,
          scale: 1,
          duration: 0.32,
          stagger: 0.025,
          ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        }
      );
    }

    if (edges.length > 0) {
      gsap.fromTo(
        edges,
        { autoAlpha: 0.2 },
        {
          autoAlpha: 1,
          duration: 0.32,
          ease: 'power1.out',
          clearProps: 'opacity,visibility',
        }
      );
    }

    if (redexRings.length > 0) {
      gsap.fromTo(
        redexRings,
        { scale: 0.96, opacity: 0.7, transformOrigin: 'center center' },
        {
          scale: 1.07,
          opacity: 0,
          duration: 0.48,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        }
      );
    }

    if (narrationCards.length > 0) {
      gsap.fromTo(
        narrationCards,
        { autoAlpha: 0.6, y: 4 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.27,
          ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        }
      );
    }
  }, root);
}

watch(
  [currentStep, viewMode, () => config.operator, () => config.infinite, () => config.initialValue, () => config.elements.join('|')],
  async () => {
    if (currentStep.value > maxStepIndex.value) {
      currentStep.value = maxStepIndex.value;
    }
    await nextTick();
    animateStepTransition();
  }
);

onMounted(() => {
  if (!labRoot.value) return;
  mm = gsap.matchMedia();
  mm.add(
    {
      reduceMotion: '(prefers-reduced-motion: reduce)',
      normalMotion: '(prefers-reduced-motion: no-preference)',
    },
    (context) => {
      const reduce = Boolean(context.conditions?.reduceMotion);
      prefersReducedMotion.value = reduce;

      if (!reduce) {
        gsap.from('.fold-lab-entrance', {
          autoAlpha: 0,
          y: 14,
          duration: 0.45,
          stagger: 0.06,
          ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        });
      }
    },
    labRoot.value
  );
});

onDeactivated(() => {
  stopPlayback();
});

onUnmounted(() => {
  stopPlayback();
  stepCtx?.revert();
  stepCtx = null;
  mm?.revert();
  mm = null;
});
</script>

<template>
  <section ref="labRoot" class="fold-lab" aria-label="Fold 折叠归约实验室">
    <!-- Top Editorial Header -->
    <header class="fold-header fold-lab-entrance">
      <div class="fold-header-copy">
        <div class="fold-kicker">
          <GitBranch :size="14" aria-hidden="true" />
          <span>交互实验室 · 折叠归约与求值策略</span>
        </div>
        <h2 class="fold-title">Fold 实验室：<code>foldl</code> vs <code>foldl'</code> vs <code>foldr</code></h2>
        <p class="fold-subtitle">
          单步透视左结合 Thunk 堆堆积、<code>seq</code> 严格坍缩到 WHNF，以及右折叠在无限列表上的惰性短路与流式消费。
        </p>
      </div>

      <div class="fold-header-actions">
        <div class="mode-switcher" role="tablist" aria-label="视图模式">
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'compare'"
            class="mode-btn"
            :class="{ active: viewMode === 'compare' }"
            @click="switchViewMode('compare')"
          >
            <Columns3 :size="15" aria-hidden="true" />
            <span>三路同步对比</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'foldl'"
            class="mode-btn mono"
            :class="{ active: viewMode === 'foldl' }"
            @click="switchViewMode('foldl')"
          >
            foldl
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'foldlPrime'"
            class="mode-btn mono"
            :class="{ active: viewMode === 'foldlPrime' }"
            @click="switchViewMode('foldlPrime')"
          >
            foldl'
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'foldr'"
            class="mode-btn mono"
            :class="{ active: viewMode === 'foldr' }"
            @click="switchViewMode('foldr')"
          >
            foldr
          </button>
        </div>

        <button type="button" class="ghci-btn" @click="handleLoadGhci">
          <Terminal :size="15" aria-hidden="true" />
          <span>将当前表达式载入 GHCi 验证</span>
        </button>
      </div>
    </header>

    <!-- Preset Scenarios Strip -->
    <div class="presets-bar fold-lab-entrance" role="group" aria-label="经典教学预设场景">
      <button
        v-for="preset in FOLD_PRESETS"
        :key="preset.id"
        type="button"
        class="preset-pill"
        :class="{ active: activePresetId === preset.id }"
        @click="applyPreset(preset)"
      >
        <span class="preset-badge">{{ preset.badge }}</span>
        <span class="preset-title">{{ preset.title }}</span>
        <span class="preset-sub">{{ preset.subtitle }}</span>
      </button>
    </div>

    <!-- Custom Parameters Workbench -->
    <div class="param-panel fold-lab-entrance">
      <div class="param-panel-head">
        <button
          type="button"
          class="param-toggle"
          :aria-expanded="showParamEditor"
          @click="showParamEditor = !showParamEditor"
        >
          <SlidersHorizontal :size="15" aria-hidden="true" />
          <span>自定义参数：算子 <code>f</code> · 初始值 <code>z</code> · 列表 <code>xs</code></span>
        </button>
        <span class="param-type-note">{{ currentOpMeta.typeNote }}</span>
      </div>

      <div v-show="showParamEditor" class="param-grid">
        <!-- Operator Selection -->
        <div class="param-group">
          <label class="param-label">二元算子 <code>f</code></label>
          <div class="op-pills">
            <button
              v-for="op in operatorList"
              :key="op.id"
              type="button"
              class="op-pill"
              :class="{ active: config.operator === op.id }"
              @click="selectOperator(op.id)"
            >
              <span class="op-sym">{{ op.symbol }}</span>
              <span class="op-name">{{ op.label.split(' ')[0] }}</span>
            </button>
          </div>
        </div>

        <!-- Initial Value z & Finite/Infinite Toggle -->
        <div class="param-group param-group-compact">
          <label class="param-label">初始值 <code>z</code></label>
          <div v-if="currentOpMeta.valueKind === 'bool'" class="bool-toggle-row">
            <button
              type="button"
              class="seg-mini-btn mono"
              :class="{ active: config.initialValue === 'True' }"
              @click="config.initialValue !== 'True' && toggleBoolInitial()"
            >
              True
            </button>
            <button
              type="button"
              class="seg-mini-btn mono"
              :class="{ active: config.initialValue === 'False' }"
              @click="config.initialValue !== 'False' && toggleBoolInitial()"
            >
              False
            </button>
          </div>
          <input
            v-else
            v-model="config.initialValue"
            type="text"
            class="param-input mono"
            aria-label="初始值 z"
            @input="activePresetId = 'custom'; currentStep = 0; stopPlayback()"
          />
        </div>

        <div class="param-group param-group-compact">
          <label class="param-label">列表形态</label>
          <div class="bool-toggle-row">
            <button
              type="button"
              class="seg-mini-btn"
              :class="{ active: !config.infinite }"
              @click="toggleInfinite(false)"
            >
              有限列表
            </button>
            <button
              type="button"
              class="seg-mini-btn"
              :class="{ active: config.infinite }"
              @click="toggleInfinite(true)"
            >
              <InfinityIcon :size="13" aria-hidden="true" />
              <span>无限列表</span>
            </button>
          </div>
        </div>

        <!-- List Elements Editor -->
        <div class="param-group param-group-list">
          <label class="param-label">
            <span>{{ config.infinite ? '无限列表前缀元素' : '输入列表元素' }}</span>
            <span v-if="config.infinite && currentOpMeta.guardedConstructor" class="take-inline">
              · 消费者 <code>take</code>
              <select
                v-model.number="config.streamTake"
                class="take-select mono"
                aria-label="take 消费数量"
                @change="currentStep = 0; stopPlayback()"
              >
                <option :value="2">2</option>
                <option :value="3">3</option>
                <option :value="4">4</option>
                <option :value="5">5</option>
              </select>
            </span>
          </label>
          <div class="elements-editor">
            <span class="list-bracket mono">[</span>
            <div v-for="(el, idx) in config.elements" :key="idx" class="elem-chip">
              <button
                v-if="currentOpMeta.valueKind === 'bool'"
                type="button"
                class="elem-bool-btn mono"
                @click="toggleBoolElement(idx)"
                title="点击切换 True / False"
              >
                {{ el }}
              </button>
              <input
                v-else
                :value="el"
                type="text"
                class="elem-input mono"
                :aria-label="`第 ${idx + 1} 个列表元素`"
                @change="updateElementAt(idx, ($event.target as HTMLInputElement).value)"
              />
              <button
                type="button"
                class="elem-del"
                :disabled="config.infinite && config.elements.length <= 1"
                aria-label="删除元素"
                @click="removeElementAt(idx)"
              >
                <X :size="12" aria-hidden="true" />
              </button>
            </div>
            <span v-if="config.infinite" class="infinite-tail-badge mono">, ... ∞</span>
            <span class="list-bracket mono">]</span>

            <form v-if="config.elements.length < 6" class="add-elem-form" @submit.prevent="addElement">
              <input
                v-model="newElemInput"
                type="text"
                class="add-elem-input mono"
                :placeholder="currentOpMeta.valueKind === 'bool' ? 'True/False' : currentOpMeta.valueKind === 'string' ? '&quot;x&quot;' : '新值'"
                aria-label="添加列表元素"
              />
              <button type="submit" class="add-elem-btn" title="添加元素">
                <Plus :size="13" aria-hidden="true" />
                <span>添加</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>

    <!-- Playback Transport + Scrub Bar -->
    <div class="transport-bar fold-lab-entrance">
      <div class="transport-buttons">
        <button type="button" class="ctrl-btn" title="重置到第 0 步" @click="resetPlayback">
          <RotateCcw :size="15" aria-hidden="true" />
          <span>重置</span>
        </button>
        <button
          type="button"
          class="ctrl-btn"
          :disabled="currentStep <= 0"
          @click="stepPrev"
        >
          <ChevronLeft :size="16" aria-hidden="true" />
          <span>上一步</span>
        </button>
        <button
          type="button"
          class="ctrl-btn ctrl-btn-primary"
          @click="togglePlayback"
        >
          <Pause v-if="isPlaying" :size="15" aria-hidden="true" />
          <Play v-else :size="15" aria-hidden="true" />
          <span>{{ isPlaying ? '暂停' : '自动播放' }}</span>
        </button>
        <button
          type="button"
          class="ctrl-btn"
          :disabled="currentStep >= maxStepIndex"
          @click="stepNext"
        >
          <span>下一步</span>
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ctrl-btn"
          :disabled="currentStep >= maxStepIndex"
          title="直达终态"
          @click="jumpToEnd"
        >
          <SkipForward :size="15" aria-hidden="true" />
          <span>终态</span>
        </button>
      </div>

      <div class="scrub-wrap">
        <span class="step-counter mono">
          Step <strong>{{ currentStep }}</strong> / {{ maxStepIndex }}
        </span>
        <input
          v-model.number="currentStep"
          type="range"
          min="0"
          :max="maxStepIndex"
          step="1"
          class="step-slider"
          aria-label="归约步骤进度条"
          @input="stopPlayback"
        />
      </div>

      <div class="speed-control" role="group" aria-label="自动播放步速">
        <span class="speed-label">步速</span>
        <button
          v-for="spd in [0.6, 1, 1.6, 2.4]"
          :key="spd"
          type="button"
          class="speed-pill mono"
          :class="{ active: playbackSpeed === spd }"
          @click="setSpeed(spd)"
        >
          {{ spd }}x
        </button>
      </div>
    </div>

    <!-- Real-time Heap Thunk Meter & Memory Profile Bar -->
    <div class="thunk-meter-panel fold-lab-entrance">
      <div class="meter-header">
        <div class="meter-title-group">
          <Layers :size="15" aria-hidden="true" />
          <h3>堆 Thunk 占用与空间剖面实时对比</h3>
        </div>
        <span class="meter-legend">
          <i class="swatch swatch-warn" />未求值 Thunk 堆积
          <i class="swatch swatch-ok" />O(1) 严格 WHNF / 惰性按需
          <i class="swatch swatch-error" />空间泄漏 / 发散
        </span>
      </div>

      <div class="meter-rows">
        <div v-for="entry in meterEntries" :key="entry.algo" class="meter-row">
          <div class="meter-row-label">
            <code class="meter-algo-name">{{ entry.displayName }}</code>
            <span class="meter-algo-sub">{{ entry.chineseTitle }}</span>
          </div>

          <div class="meter-track" :aria-label="`${entry.displayName} 堆 Thunk 数量 ${entry.heapThunks}`">
            <div
              class="meter-peak-ghost"
              :style="{ transform: `scaleX(${Math.max(entry.peakRatio, 0.02)})` }"
            />
            <div
              class="thunk-meter-fill"
              :class="`fill-${entry.tone}`"
              :style="{ transform: `scaleX(${entry.heapThunks === 0 ? 0.015 : Math.max(entry.liveRatio, 0.06)})` }"
            />
          </div>

          <div class="meter-stats mono">
            <span class="meter-num" :class="`text-${entry.tone}`">
              {{ entry.heapThunks }} Thunk
            </span>
            <span class="meter-peak">峰值 {{ entry.maxHeapThunks }}</span>
            <span class="meter-space">{{ entry.spaceComplexity }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- =================================================================== -->
    <!-- MODE 1: Synchronized 3-Way Comparison Workbench                     -->
    <!-- =================================================================== -->
    <div v-if="viewMode === 'compare'" class="compare-grid fold-lab-entrance">
      <article
        v-for="lane in compareLanes"
        :key="lane.algo"
        class="lane-card"
        :class="{
          'lane-diverged': lane.frame.terminalStatus === 'diverged',
          'lane-ok': lane.frame.terminalStatus === 'short-circuit' || lane.frame.terminalStatus === 'streaming',
        }"
      >
        <div class="lane-head">
          <div>
            <div class="lane-title-row">
              <code class="lane-algo">{{ lane.trace.displayName }}</code>
              <span class="lane-cn">{{ lane.trace.chineseTitle }}</span>
            </div>
            <span class="status-pill" :class="statusToneClass(lane.frame)">
              <AlertTriangle v-if="lane.frame.terminalStatus === 'diverged'" :size="12" aria-hidden="true" />
              <Zap v-else-if="lane.frame.terminalStatus === 'short-circuit' || lane.frame.terminalStatus === 'streaming'" :size="12" aria-hidden="true" />
              <CheckCircle2 v-else-if="lane.frame.terminalStatus === 'done'" :size="12" aria-hidden="true" />
              <span>{{ statusBadgeText(lane.frame) }}</span>
            </span>
          </div>
          <button
            type="button"
            class="expand-btn"
            title="切换至该算法单路深潜视图"
            @click="switchViewMode(lane.algo)"
          >
            <Maximize2 :size="13" aria-hidden="true" />
            <span>深潜</span>
          </button>
        </div>

        <!-- Live Color-Coded Parenthesized Expression -->
        <div class="expr-box">
          <div class="expr-box-meta">
            <span>当前归约表达式</span>
            <span v-if="lane.frame.activeRedex" class="redex-pill mono">
              {{ lane.frame.activeRedex }}
            </span>
          </div>
          <div class="expr-code mono" role="status" aria-live="polite">
            <span
              v-for="(tok, tIdx) in lane.frame.tokens"
              :key="tIdx"
              class="tok"
              :class="[
                `tok-${tok.kind}`,
                tok.depth !== undefined ? `paren-d${tok.depth % 4}` : '',
                { 'tok-redex': tok.isRedex },
              ]"
            >{{ tok.text }}</span>
          </div>
        </div>

        <!-- SVG Reduction Tree -->
        <div class="svg-stage svg-stage-compact">
          <svg
            :viewBox="`0 0 ${lane.treeLayout.viewBoxWidth} ${lane.treeLayout.viewBoxHeight}`"
            class="reduction-svg"
            role="img"
            :aria-label="`${lane.trace.displayName} 归约树可视化`"
          >
            <g class="svg-edges">
              <path
                v-for="edge in lane.treeLayout.edges"
                :key="edge.id"
                :d="edge.d"
                class="svg-tree-edge"
                :class="`edge-kind-${edge.kind}`"
                fill="none"
              />
            </g>
            <g class="svg-nodes">
              <g
                v-for="node in lane.treeLayout.nodes"
                :key="node.id"
                class="svg-tree-node"
                :class="nodeKindClass(node.kind)"
                :transform="`translate(${node.x}, ${node.y})`"
              >
                <g class="svg-tree-node-inner">
                  <rect
                    v-if="node.kind === 'redex'"
                    :x="-node.width / 2 - 3"
                    :y="-node.height / 2 - 3"
                    :width="node.width + 6"
                    :height="node.height + 6"
                    rx="9"
                    class="redex-pulse-ring"
                  />
                  <rect
                    :x="-node.width / 2"
                    :y="-node.height / 2"
                    :width="node.width"
                    :height="node.height"
                    rx="7"
                    class="node-rect"
                  />
                  <text
                    :y="node.sublabel ? -3 : 4"
                    text-anchor="middle"
                    class="node-label mono"
                  >
                    {{ node.label }}
                  </text>
                  <text
                    v-if="node.sublabel"
                    y="12"
                    text-anchor="middle"
                    class="node-sublabel"
                  >
                    {{ node.sublabel }}
                  </text>
                </g>
              </g>
            </g>
          </svg>
        </div>

        <!-- Step Narration -->
        <div class="live-narration-card lane-narration">
          <p class="narration-main">{{ lane.frame.explanation }}</p>
          <p v-if="lane.frame.detailNote" class="narration-note">{{ lane.frame.detailNote }}</p>
        </div>

        <!-- Lane Footer Metrics -->
        <div class="lane-footer mono">
          <div class="metric-cell">
            <span class="metric-k">当前 Thunk</span>
            <strong class="metric-v">{{ lane.frame.heapThunks }}</strong>
          </div>
          <div class="metric-cell">
            <span class="metric-k">已消费元素</span>
            <strong class="metric-v">{{ lane.frame.consumedCount }}</strong>
          </div>
          <div class="metric-cell metric-result">
            <span class="metric-k">终态结果</span>
            <strong class="metric-v">{{ lane.trace.finalResult }}</strong>
          </div>
        </div>
      </article>
    </div>

    <!-- =================================================================== -->
    <!-- MODE 2: Single Algorithm Deep-Dive View                             -->
    <!-- =================================================================== -->
    <div v-else class="single-workbench fold-lab-entrance">
      <!-- Left: Large SVG Stage + Live Expression -->
      <div class="single-primary">
        <div class="single-head">
          <div>
            <div class="lane-title-row">
              <code class="single-algo">{{ singleTrace.displayName }}</code>
              <span class="single-cn">{{ singleTrace.chineseTitle }}</span>
              <span class="status-pill" :class="statusToneClass(singleFrame)">
                {{ statusBadgeText(singleFrame) }}
              </span>
            </div>
            <div class="single-sig mono">{{ singleTrace.signature }}</div>
          </div>
          <div class="single-result-box mono">
            <span class="metric-k">最终求值</span>
            <strong>{{ singleTrace.finalResult }}</strong>
          </div>
        </div>

        <div class="expr-box expr-box-lg">
          <div class="expr-box-meta">
            <span>括号嵌套与活跃 Redex</span>
            <span v-if="singleFrame.activeRedex" class="redex-pill mono">
              {{ singleFrame.activeRedex }}
            </span>
          </div>
          <div class="expr-code expr-code-lg mono" role="status" aria-live="polite">
            <span
              v-for="(tok, tIdx) in singleFrame.tokens"
              :key="tIdx"
              class="tok"
              :class="[
                `tok-${tok.kind}`,
                tok.depth !== undefined ? `paren-d${tok.depth % 4}` : '',
                { 'tok-redex': tok.isRedex },
              ]"
            >{{ tok.text }}</span>
          </div>
        </div>

        <div class="svg-stage svg-stage-lg">
          <div class="svg-legend">
            <span class="legend-item"><i class="dot dot-thunk" />未求值 Thunk</span>
            <span class="legend-item"><i class="dot dot-redex" />当前归约 Redex</span>
            <span class="legend-item"><i class="dot dot-whnf" />已求值 WHNF</span>
            <span class="legend-item"><i class="dot dot-cons" />惰性构造产出</span>
            <span class="legend-item"><i class="dot dot-pruned" />短路剪枝 / 挂起</span>
          </div>

          <svg
            :viewBox="`0 0 ${singleTreeLayout.viewBoxWidth} ${singleTreeLayout.viewBoxHeight}`"
            class="reduction-svg reduction-svg-lg"
            role="img"
            :aria-label="`${singleTrace.displayName} 归约树深潜视图`"
          >
            <g class="svg-edges">
              <path
                v-for="edge in singleTreeLayout.edges"
                :key="edge.id"
                :d="edge.d"
                class="svg-tree-edge"
                :class="`edge-kind-${edge.kind}`"
                fill="none"
              />
            </g>
            <g class="svg-nodes">
              <g
                v-for="node in singleTreeLayout.nodes"
                :key="node.id"
                class="svg-tree-node"
                :class="nodeKindClass(node.kind)"
                :transform="`translate(${node.x}, ${node.y})`"
              >
                <g class="svg-tree-node-inner">
                  <rect
                    v-if="node.kind === 'redex'"
                    :x="-node.width / 2 - 3"
                    :y="-node.height / 2 - 3"
                    :width="node.width + 6"
                    :height="node.height + 6"
                    rx="10"
                    class="redex-pulse-ring"
                  />
                  <rect
                    :x="-node.width / 2"
                    :y="-node.height / 2"
                    :width="node.width"
                    :height="node.height"
                    rx="8"
                    class="node-rect"
                  />
                  <text
                    :y="node.sublabel ? -3 : 4"
                    text-anchor="middle"
                    class="node-label mono"
                  >
                    {{ node.label }}
                  </text>
                  <text
                    v-if="node.sublabel"
                    y="13"
                    text-anchor="middle"
                    class="node-sublabel"
                  >
                    {{ node.sublabel }}
                  </text>
                </g>
              </g>
            </g>
          </svg>
        </div>

        <div class="live-narration-card single-narration">
          <div class="narration-step-tag mono">Step {{ singleFrame.step }} · {{ singleFrame.phaseLabel }}</div>
          <p class="narration-main">{{ singleFrame.explanation }}</p>
          <p v-if="singleFrame.detailNote" class="narration-note">{{ singleFrame.detailNote }}</p>
        </div>
      </div>

      <!-- Right: Trace Timeline List + Metrics -->
      <aside class="single-sidebar">
        <div class="sidebar-stats">
          <div class="stat-tile">
            <span class="stat-label">当前堆 Thunk</span>
            <strong class="stat-val mono">{{ singleFrame.heapThunks }}</strong>
          </div>
          <div class="stat-tile">
            <span class="stat-label">峰值 Thunk</span>
            <strong class="stat-val mono">{{ singleTrace.peakThunks }}</strong>
          </div>
          <div class="stat-tile">
            <span class="stat-label">剩余列表</span>
            <strong class="stat-val mono stat-val-sm">{{ singleFrame.remainingPreview }}</strong>
          </div>
          <div class="stat-tile">
            <span class="stat-label">空间特征</span>
            <strong class="stat-val stat-val-sm">{{ singleTrace.spaceComplexity }}</strong>
          </div>
        </div>

        <div class="trace-list-card">
          <div class="trace-list-head">
            <h4>完整归约轨迹（点击任意步跳转）</h4>
            <span class="mono">{{ singleTrace.frames.length }} 步</span>
          </div>
          <ol class="trace-list">
            <li
              v-for="fr in singleTrace.frames"
              :key="fr.step"
              class="trace-row"
              :class="{ active: fr.step === singleFrame.step }"
              @click="stopPlayback(); currentStep = fr.step"
            >
              <span class="trace-step-num mono">{{ fr.step }}</span>
              <div class="trace-row-body">
                <div class="trace-row-top">
                  <span class="trace-phase">{{ fr.phaseLabel }}</span>
                  <span class="trace-thunk mono">Thunk: {{ fr.heapThunks }}</span>
                </div>
                <code class="trace-expr">{{ fr.expression }}</code>
              </div>
            </li>
          </ol>
        </div>
      </aside>
    </div>

    <!-- Editorial Takeaway & Selection Rulebook -->
    <footer class="takeaway-footer fold-lab-entrance">
      <div class="takeaway-callout">
        <ArrowRight :size="16" class="takeaway-icon" aria-hidden="true" />
        <div>
          <span class="takeaway-label">当前实验核心结论</span>
          <p class="takeaway-text">{{ simulation.keyTakeaway }}</p>
        </div>
      </div>

      <div class="rulebook-strip">
        <div class="rule-item">
          <code class="rule-badge rule-ok">foldl'</code>
          <span>有限列表且算子对累加器严格（如 <code>(+)</code>、统计计数）：用 <code>Data.List.foldl'</code> 保持 O(1) 恒定空间。</span>
        </div>
        <div class="rule-item">
          <code class="rule-badge rule-accent">foldr</code>
          <span>算子对第二参数惰性（如 <code>(&&)</code>、<code>(||)</code>、<code>(:)</code>、<code>(++)</code>）：支持短路与无限列表流式消费。</span>
        </div>
        <div class="rule-item">
          <code class="rule-badge rule-warn">foldl</code>
          <span>几乎总是陷阱：既无法提前短路无限列表，又会在有限列表上堆积 O(n) Thunk 导致空间泄漏。</span>
        </div>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.fold-lab {
  --fl-canvas: var(--bg-canvas, #f7f5f0);
  --fl-surface: var(--bg-surface, #ffffff);
  --fl-elevated: var(--bg-elevated, #efece5);
  --fl-code: var(--bg-code, #1b1e24);
  --fl-ink: var(--ink-primary, #181a1f);
  --fl-ink-2: var(--ink-secondary, #525866);
  --fl-ink-muted: var(--ink-muted, #7c8290);
  --fl-ink-code: var(--ink-code, #e6eaf0);
  --fl-border: var(--border-subtle, rgba(24, 26, 31, 0.1));
  --fl-border-strong: var(--border-strong, rgba(24, 26, 31, 0.22));
  --fl-accent: var(--accent, #1e5a50);
  --fl-accent-hover: var(--accent-hover, #16443c);
  --fl-accent-soft: var(--accent-soft, rgba(30, 90, 80, 0.1));
  --fl-warn: var(--semantic-warn, #a85722);
  --fl-error: var(--semantic-error, #a63434);
  --fl-ok: var(--semantic-ok, #266a4a);
  --fl-info: var(--semantic-info, #2d5a88);
  --fl-font-display: var(--font-display, 'Instrument Serif', 'Noto Serif SC', serif);
  --fl-font-sans: var(--font-sans, 'Plus Jakarta Sans', 'Noto Sans SC', system-ui, sans-serif);
  --fl-font-mono: var(--font-mono, 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace);

  color: var(--fl-ink);
  font-family: var(--fl-font-sans);
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.mono {
  font-family: var(--fl-font-mono);
}

/* Header */
.fold-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1rem 1.5rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--fl-border);
}

.fold-header-copy {
  max-width: 44rem;
}

.fold-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--fl-accent);
  margin-bottom: 0.4rem;
}

.fold-title {
  margin: 0;
  font-family: var(--fl-font-display);
  font-size: clamp(1.5rem, 2.4vw, 2rem);
  font-weight: 600;
  line-height: 1.25;
  color: var(--fl-ink);
}

.fold-title code {
  font-family: var(--fl-font-mono);
  font-size: 0.85em;
  font-weight: 600;
  background: var(--fl-elevated);
  padding: 0.1rem 0.35rem;
  border-radius: 5px;
  color: var(--fl-accent);
}

.fold-subtitle {
  margin: 0.45rem 0 0;
  font-size: 0.92rem;
  line-height: 1.6;
  color: var(--fl-ink-2);
}

.fold-subtitle code {
  font-family: var(--fl-font-mono);
  font-size: 0.86em;
  background: var(--fl-elevated);
  padding: 0.06rem 0.3rem;
  border-radius: 4px;
}

.fold-header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.mode-switcher {
  display: inline-flex;
  background: var(--fl-elevated);
  border: 1px solid var(--fl-border);
  border-radius: 9px;
  padding: 3px;
  gap: 2px;
}

.mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: none;
  background: transparent;
  color: var(--fl-ink-2);
  font-size: 0.82rem;
  font-weight: 600;
  padding: 0.4rem 0.72rem;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.mode-btn:hover {
  color: var(--fl-ink);
}

.mode-btn.active {
  background: var(--fl-surface);
  color: var(--fl-accent);
  box-shadow: 0 1px 2px rgba(24, 26, 31, 0.08);
}

.ghci-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  background: var(--fl-accent);
  color: #ffffff;
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 0.5rem 0.92rem;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, transform 0.14s ease;
}

.ghci-btn:hover {
  background: var(--fl-accent-hover);
  transform: translateY(-1px);
}

/* Presets Bar */
.presets-bar {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
  gap: 0.65rem;
}

.preset-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  text-align: left;
  padding: 0.7rem 0.85rem;
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 10px;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
}

.preset-pill:hover {
  border-color: var(--fl-border-strong);
  background: #fcfbf9;
}

.preset-pill.active {
  border-color: var(--fl-accent);
  background: var(--fl-accent-soft);
  box-shadow: inset 0 0 0 1px var(--fl-accent);
}

.preset-badge {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--fl-accent);
}

.preset-title {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--fl-ink);
}

.preset-sub {
  font-size: 0.76rem;
  color: var(--fl-ink-2);
  line-height: 1.35;
}

/* Parameter Panel */
.param-panel {
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  padding: 0.85rem 1rem;
}

.param-panel-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 1rem;
}

.param-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  background: none;
  border: none;
  padding: 0;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--fl-ink);
  cursor: pointer;
}

.param-toggle code {
  font-family: var(--fl-font-mono);
  color: var(--fl-accent);
}

.param-type-note {
  font-family: var(--fl-font-mono);
  font-size: 0.76rem;
  color: var(--fl-ink-2);
  background: var(--fl-elevated);
  padding: 0.22rem 0.55rem;
  border-radius: 6px;
}

.param-grid {
  margin-top: 0.85rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--fl-border);
  display: grid;
  grid-template-columns: minmax(220px, 1.4fr) auto auto minmax(260px, 1.8fr);
  gap: 0.9rem 1.1rem;
  align-items: start;
}

@media (max-width: 1080px) {
  .param-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .param-grid {
    grid-template-columns: 1fr;
  }
}

.param-group {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.param-label {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--fl-ink-2);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.op-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.op-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: 1px solid var(--fl-border);
  background: var(--fl-canvas);
  color: var(--fl-ink);
  border-radius: 7px;
  padding: 0.3rem 0.55rem;
  font-size: 0.78rem;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.op-pill:hover {
  border-color: var(--fl-border-strong);
}

.op-pill.active {
  background: var(--fl-accent);
  border-color: var(--fl-accent);
  color: #ffffff;
}

.op-sym {
  font-family: var(--fl-font-mono);
  font-weight: 700;
}

.op-name {
  font-size: 0.73rem;
  opacity: 0.88;
}

.param-input {
  width: 96px;
  padding: 0.36rem 0.55rem;
  border: 1px solid var(--fl-border-strong);
  border-radius: 7px;
  background: var(--fl-canvas);
  color: var(--fl-ink);
  font-size: 0.85rem;
}

.param-input:focus {
  outline: 2px solid var(--fl-accent);
  outline-offset: 1px;
}

.bool-toggle-row {
  display: inline-flex;
  background: var(--fl-elevated);
  border: 1px solid var(--fl-border);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}

.seg-mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: none;
  background: transparent;
  color: var(--fl-ink-2);
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.32rem 0.6rem;
  border-radius: 6px;
  cursor: pointer;
}

.seg-mini-btn.active {
  background: var(--fl-surface);
  color: var(--fl-accent);
  box-shadow: 0 1px 2px rgba(24, 26, 31, 0.08);
}

.take-inline {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--fl-accent);
}

.take-select {
  border: 1px solid var(--fl-border-strong);
  background: var(--fl-canvas);
  border-radius: 5px;
  padding: 0.08rem 0.3rem;
  font-size: 0.78rem;
  color: var(--fl-ink);
}

.elements-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.list-bracket {
  font-size: 1rem;
  font-weight: 700;
  color: var(--fl-ink-muted);
}

.elem-chip {
  display: inline-flex;
  align-items: center;
  background: var(--fl-elevated);
  border: 1px solid var(--fl-border);
  border-radius: 7px;
  padding: 0.16rem 0.25rem 0.16rem 0.4rem;
  gap: 0.2rem;
}

.elem-input {
  width: 44px;
  border: none;
  background: transparent;
  color: var(--fl-ink);
  font-size: 0.82rem;
  font-weight: 600;
  text-align: center;
}

.elem-input:focus {
  outline: none;
  background: var(--fl-surface);
  border-radius: 4px;
}

.elem-bool-btn {
  border: none;
  background: transparent;
  color: var(--fl-accent);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0.1rem 0.2rem;
}

.elem-del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--fl-ink-muted);
  cursor: pointer;
  padding: 2px;
  border-radius: 4px;
}

.elem-del:hover:not(:disabled) {
  color: var(--fl-error);
  background: rgba(166, 52, 52, 0.1);
}

.elem-del:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.infinite-tail-badge {
  font-size: 0.8rem;
  color: var(--fl-info);
  font-weight: 600;
}

.add-elem-form {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: 0.25rem;
}

.add-elem-input {
  width: 64px;
  padding: 0.25rem 0.42rem;
  border: 1px dashed var(--fl-border-strong);
  border-radius: 6px;
  background: var(--fl-canvas);
  font-size: 0.78rem;
  color: var(--fl-ink);
}

.add-elem-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  border: 1px solid var(--fl-border-strong);
  background: var(--fl-surface);
  color: var(--fl-ink);
  border-radius: 6px;
  padding: 0.25rem 0.5rem;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.add-elem-btn:hover {
  border-color: var(--fl-accent);
  color: var(--fl-accent);
}

/* Playback Transport */
.transport-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem 1.25rem;
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  padding: 0.7rem 1rem;
}

.transport-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.ctrl-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: 1px solid var(--fl-border-strong);
  background: var(--fl-canvas);
  color: var(--fl-ink);
  border-radius: 8px;
  padding: 0.42rem 0.72rem;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.ctrl-btn:hover:not(:disabled) {
  border-color: var(--fl-accent);
  color: var(--fl-accent);
}

.ctrl-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.ctrl-btn-primary {
  background: var(--fl-accent);
  border-color: var(--fl-accent);
  color: #ffffff;
}

.ctrl-btn-primary:hover:not(:disabled) {
  background: var(--fl-accent-hover);
  border-color: var(--fl-accent-hover);
  color: #ffffff;
}

.scrub-wrap {
  flex: 1 1 220px;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.step-counter {
  font-size: 0.82rem;
  color: var(--fl-ink-2);
  white-space: nowrap;
}

.step-counter strong {
  color: var(--fl-accent);
}

.step-slider {
  flex: 1;
  accent-color: var(--fl-accent);
  cursor: pointer;
}

.speed-control {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.speed-label {
  font-size: 0.76rem;
  color: var(--fl-ink-muted);
  margin-right: 0.15rem;
}

.speed-pill {
  border: 1px solid var(--fl-border);
  background: var(--fl-canvas);
  color: var(--fl-ink-2);
  border-radius: 6px;
  padding: 0.22rem 0.45rem;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.speed-pill.active {
  background: var(--fl-accent-soft);
  border-color: var(--fl-accent);
  color: var(--fl-accent);
}

/* Heap Thunk Meter */
.thunk-meter-panel {
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  padding: 0.85rem 1rem;
}

.meter-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-bottom: 0.7rem;
}

.meter-title-group {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--fl-ink);
}

.meter-title-group h3 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 700;
}

.meter-legend {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.74rem;
  color: var(--fl-ink-2);
}

.swatch {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  margin-right: 0.25rem;
}

.swatch-warn {
  background: var(--fl-warn);
}
.swatch-ok {
  background: var(--fl-ok);
}
.swatch-error {
  background: var(--fl-error);
}

.meter-rows {
  display: flex;
  flex-direction: column;
  gap: 0.52rem;
}

.meter-row {
  display: grid;
  grid-template-columns: 150px minmax(140px, 1fr) 265px;
  align-items: center;
  gap: 0.8rem;
}

@media (max-width: 820px) {
  .meter-row {
    grid-template-columns: 1fr;
    gap: 0.3rem;
  }
}

.meter-row-label {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.meter-algo-name {
  font-family: var(--fl-font-mono);
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--fl-ink);
}

.meter-algo-sub {
  font-size: 0.74rem;
  color: var(--fl-ink-muted);
}

.meter-track {
  position: relative;
  height: 11px;
  border-radius: 999px;
  background: var(--fl-elevated);
  overflow: hidden;
  border: 1px solid var(--fl-border);
}

.meter-peak-ghost {
  position: absolute;
  inset: 0;
  background: rgba(24, 26, 31, 0.08);
  transform-origin: left center;
  transition: transform 0.28s ease;
}

.thunk-meter-fill {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  transform-origin: left center;
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.24s ease;
}

.fill-ok {
  background: var(--fl-ok);
}
.fill-info {
  background: var(--fl-info);
}
.fill-warn {
  background: var(--fl-warn);
}
.fill-error {
  background: var(--fl-error);
}

.meter-stats {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.65rem;
  font-size: 0.74rem;
}

@media (max-width: 820px) {
  .meter-stats {
    justify-content: flex-start;
  }
}

.meter-num {
  font-weight: 700;
}

.text-ok {
  color: var(--fl-ok);
}
.text-info {
  color: var(--fl-info);
}
.text-warn {
  color: var(--fl-warn);
}
.text-error {
  color: var(--fl-error);
}

.meter-peak {
  color: var(--fl-ink-muted);
}

.meter-space {
  color: var(--fl-ink-2);
  background: var(--fl-elevated);
  padding: 0.1rem 0.42rem;
  border-radius: 5px;
}

/* 3-Way Synchronized Comparison Grid */
.compare-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.9rem;
  align-items: stretch;
}

@media (max-width: 1120px) {
  .compare-grid {
    grid-template-columns: 1fr;
  }
}

.lane-card {
  display: flex;
  flex-direction: column;
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  overflow: hidden;
  transition: border-color 0.2s ease;
}

.lane-card.lane-diverged {
  border-color: rgba(166, 52, 52, 0.42);
}

.lane-card.lane-ok {
  border-color: rgba(38, 106, 74, 0.42);
}

.lane-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.8rem 0.9rem 0.65rem;
  border-bottom: 1px solid var(--fl-border);
  background: #fbfaf7;
}

.lane-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.35rem;
}

.lane-algo,
.single-algo {
  font-family: var(--fl-font-mono);
  font-size: 1rem;
  font-weight: 700;
  color: var(--fl-ink);
}

.lane-cn,
.single-cn {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--fl-ink-2);
}

.expand-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: 1px solid var(--fl-border);
  background: var(--fl-surface);
  color: var(--fl-ink-2);
  border-radius: 6px;
  padding: 0.24rem 0.5rem;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.expand-btn:hover {
  border-color: var(--fl-accent);
  color: var(--fl-accent);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
}

.tone-ok {
  background: rgba(38, 106, 74, 0.12);
  color: var(--fl-ok);
}
.tone-warn {
  background: rgba(168, 87, 34, 0.13);
  color: var(--fl-warn);
}
.tone-error {
  background: rgba(166, 52, 52, 0.13);
  color: var(--fl-error);
}
.tone-info {
  background: rgba(45, 90, 136, 0.12);
  color: var(--fl-info);
}
.tone-accent {
  background: var(--fl-accent-soft);
  color: var(--fl-accent);
}

/* Expression Dark Code Box with Depth-Colored Parentheses */
.expr-box {
  background: var(--fl-code);
  color: var(--fl-ink-code);
  padding: 0.65rem 0.85rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.expr-box-lg {
  border-radius: 10px;
  padding: 0.85rem 1rem;
  margin-bottom: 0.85rem;
}

.expr-box-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.7rem;
  color: #9aa3b2;
  margin-bottom: 0.4rem;
}

.redex-pill {
  background: rgba(30, 90, 80, 0.38);
  color: #a7f3d0;
  border: 1px solid rgba(110, 231, 183, 0.35);
  padding: 0.1rem 0.42rem;
  border-radius: 5px;
  font-size: 0.7rem;
  font-weight: 600;
}

.expr-code {
  font-size: 0.79rem;
  line-height: 1.65;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-word;
  min-height: 2.6rem;
}

.expr-code-lg {
  font-size: 0.96rem;
  min-height: 2.9rem;
}

.tok-func {
  color: #7dd3fc;
  font-weight: 600;
}
.tok-keyword {
  color: #f9a8d4;
  font-weight: 600;
}
.tok-op {
  color: #fcd34d;
  font-weight: 700;
}
.tok-value {
  color: #e6eaf0;
}
.tok-thunk {
  color: #fdba74;
  font-style: italic;
}
.tok-list {
  color: #94a3b8;
}
.tok-ellipsis {
  color: #93c5fd;
}

/* Color-coded matching parenthesis nesting depth */
.paren-d0 {
  color: #6ee7b7;
  font-weight: 700;
}
.paren-d1 {
  color: #fbbf24;
  font-weight: 700;
}
.paren-d2 {
  color: #f472b6;
  font-weight: 700;
}
.paren-d3 {
  color: #60a5fa;
  font-weight: 700;
}

.tok-redex {
  background: rgba(251, 191, 36, 0.22);
  border-bottom: 1.5px solid #fbbf24;
  border-radius: 2px;
}

/* SVG Stage */
.svg-stage {
  background: var(--fl-canvas);
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0.5rem;
}

.svg-stage-compact {
  min-height: 205px;
  flex: 1 1 auto;
}

.svg-stage-lg {
  border: 1px solid var(--fl-border);
  border-radius: 10px;
  min-height: 310px;
  padding: 0.75rem;
}

.svg-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.75rem;
  width: 100%;
  font-size: 0.72rem;
  color: var(--fl-ink-2);
  margin-bottom: 0.35rem;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.dot-thunk {
  background: var(--fl-warn);
}
.dot-redex {
  background: var(--fl-info);
}
.dot-whnf {
  background: var(--fl-ok);
}
.dot-cons {
  background: var(--fl-accent);
}
.dot-pruned {
  background: var(--fl-ink-muted);
}

.reduction-svg {
  width: 100%;
  height: auto;
  max-height: 255px;
  display: block;
}

.reduction-svg-lg {
  max-height: 360px;
}

.svg-tree-edge {
  stroke: rgba(24, 26, 31, 0.25);
  stroke-width: 1.6;
}

.edge-kind-pruned {
  stroke-dasharray: 4 3;
  stroke: rgba(124, 130, 144, 0.55);
}

.edge-kind-redex {
  stroke: var(--fl-info);
  stroke-width: 2;
}

.edge-kind-diverged {
  stroke: var(--fl-error);
  stroke-dasharray: 4 3;
}

.node-rect {
  fill: var(--fl-surface);
  stroke: var(--fl-border-strong);
  stroke-width: 1.3;
}

.redex-pulse-ring {
  fill: none;
  stroke: var(--fl-info);
  stroke-width: 1.8;
  opacity: 0;
  pointer-events: none;
}

.node-label {
  font-size: 11.5px;
  font-weight: 700;
  fill: var(--fl-ink);
}

.node-sublabel {
  font-size: 9.2px;
  fill: var(--fl-ink-2);
  font-family: var(--fl-font-sans);
}

/* Tree Node Semantic Kinds */
.node-kind-thunk .node-rect {
  fill: #fff7ed;
  stroke: var(--fl-warn);
  stroke-width: 1.5;
}
.node-kind-thunk .node-label {
  fill: var(--fl-warn);
}

.node-kind-redex .node-rect {
  fill: #eff6ff;
  stroke: var(--fl-info);
  stroke-width: 2;
}
.node-kind-redex .node-label {
  fill: var(--fl-info);
}

.node-kind-whnf .node-rect {
  fill: #ecfdf5;
  stroke: var(--fl-ok);
  stroke-width: 1.6;
}
.node-kind-whnf .node-label {
  fill: var(--fl-ok);
}

.node-kind-cons .node-rect {
  fill: rgba(30, 90, 80, 0.1);
  stroke: var(--fl-accent);
  stroke-width: 1.6;
}
.node-kind-cons .node-label {
  fill: var(--fl-accent);
}

.node-kind-call .node-rect {
  fill: var(--fl-elevated);
  stroke: var(--fl-ink-2);
}

.node-kind-pruned .node-rect {
  fill: #f3f4f6;
  stroke: var(--fl-ink-muted);
  stroke-dasharray: 4 3;
}
.node-kind-pruned .node-label {
  fill: var(--fl-ink-muted);
}

.node-kind-diverged .node-rect {
  fill: #fef2f2;
  stroke: var(--fl-error);
  stroke-width: 1.8;
}
.node-kind-diverged .node-label {
  fill: var(--fl-error);
}

/* Narration & Footer */
.lane-narration {
  padding: 0.7rem 0.9rem;
  border-top: 1px solid var(--fl-border);
  background: var(--fl-surface);
  min-height: 76px;
}

.narration-main {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--fl-ink);
}

.narration-note {
  margin: 0.32rem 0 0;
  font-size: 0.75rem;
  line-height: 1.45;
  color: var(--fl-ink-2);
}

.lane-footer {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--fl-border);
  background: var(--fl-elevated);
}

.metric-cell {
  padding: 0.5rem 0.65rem;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  border-right: 1px solid var(--fl-border);
}

.metric-cell:last-child {
  border-right: none;
}

.metric-k {
  font-size: 0.67rem;
  color: var(--fl-ink-muted);
  font-family: var(--fl-font-sans);
}

.metric-v {
  font-size: 0.8rem;
  color: var(--fl-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Single Algorithm Deep-Dive Layout */
.single-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(290px, 1fr);
  gap: 1rem;
  align-items: start;
}

@media (max-width: 960px) {
  .single-workbench {
    grid-template-columns: 1fr;
  }
}

.single-primary {
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  padding: 1rem;
}

.single-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 0.85rem;
}

.single-sig {
  font-size: 0.78rem;
  color: var(--fl-ink-2);
}

.single-result-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  background: var(--fl-elevated);
  border: 1px solid var(--fl-border);
  border-radius: 8px;
  padding: 0.35rem 0.65rem;
}

.single-result-box strong {
  font-size: 0.94rem;
  color: var(--fl-accent);
}

.single-narration {
  margin-top: 0.85rem;
  padding: 0.8rem 0.95rem;
  background: var(--fl-elevated);
  border-radius: 10px;
  border: 1px solid var(--fl-border);
}

.narration-step-tag {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--fl-accent);
  margin-bottom: 0.3rem;
}

.single-sidebar {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.sidebar-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
}

.stat-tile {
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.stat-label {
  font-size: 0.72rem;
  color: var(--fl-ink-muted);
}

.stat-val {
  font-size: 1.05rem;
  color: var(--fl-ink);
}

.stat-val-sm {
  font-size: 0.8rem;
  word-break: break-word;
}

.trace-list-card {
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 12px;
  overflow: hidden;
}

.trace-list-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.65rem 0.85rem;
  background: var(--fl-elevated);
  border-bottom: 1px solid var(--fl-border);
  font-size: 0.8rem;
}

.trace-list-head h4 {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
}

.trace-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 410px;
  overflow-y: auto;
}

.trace-row {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.58rem 0.85rem;
  border-bottom: 1px solid var(--fl-border);
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.trace-row:last-child {
  border-bottom: none;
}

.trace-row:hover {
  background: var(--fl-canvas);
}

.trace-row.active {
  background: var(--fl-accent-soft);
  box-shadow: inset 3px 0 0 var(--fl-accent);
}

.trace-step-num {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: var(--fl-elevated);
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--fl-ink-2);
}

.trace-row.active .trace-step-num {
  background: var(--fl-accent);
  color: #ffffff;
}

.trace-row-body {
  min-width: 0;
  flex: 1;
}

.trace-row-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.18rem;
}

.trace-phase {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--fl-ink);
}

.trace-thunk {
  font-size: 0.7rem;
  color: var(--fl-ink-muted);
}

.trace-expr {
  display: block;
  font-family: var(--fl-font-mono);
  font-size: 0.73rem;
  color: var(--fl-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Takeaway Footer */
.takeaway-footer {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.takeaway-callout {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  background: var(--fl-accent-soft);
  border: 1px solid rgba(30, 90, 80, 0.24);
  border-radius: 10px;
}

.takeaway-icon {
  color: var(--fl-accent);
  flex-shrink: 0;
  margin-top: 0.15rem;
}

.takeaway-label {
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--fl-accent);
  margin-bottom: 0.18rem;
}

.takeaway-text {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.55;
  color: var(--fl-ink);
  font-weight: 500;
}

.rulebook-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.65rem;
}

.rule-item {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.65rem 0.8rem;
  background: var(--fl-surface);
  border: 1px solid var(--fl-border);
  border-radius: 9px;
  font-size: 0.79rem;
  line-height: 1.5;
  color: var(--fl-ink-2);
}

.rule-item code:not(.rule-badge) {
  font-family: var(--fl-font-mono);
  font-size: 0.88em;
  color: var(--fl-ink);
  background: var(--fl-elevated);
  padding: 0.05rem 0.28rem;
  border-radius: 4px;
}

.rule-badge {
  flex-shrink: 0;
  font-family: var(--fl-font-mono);
  font-size: 0.76rem;
  font-weight: 700;
  padding: 0.14rem 0.45rem;
  border-radius: 6px;
}

.rule-ok {
  background: rgba(38, 106, 74, 0.12);
  color: var(--fl-ok);
}
.rule-accent {
  background: var(--fl-accent-soft);
  color: var(--fl-accent);
}
.rule-warn {
  background: rgba(168, 87, 34, 0.13);
  color: var(--fl-warn);
}
</style>
