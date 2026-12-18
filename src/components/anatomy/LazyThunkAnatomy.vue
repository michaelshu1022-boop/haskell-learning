<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '../../lib/iso/iso.css';
import { translateAlong } from '../../lib/iso/iso-kit';
import {
  LAZY_HEIGHT,
  LAZY_WIDTH,
  MAX_DEMAND,
  P,
  RAIL_X_END,
  RAIL_X_START,
  STREAM_VALUES,
  TOWER_H,
  TOWER_X,
  TOWER_Y,
  buildActiveFeedCapsule,
  buildBasePlate,
  buildCompactorRam,
  buildConveyorFrontRail,
  buildEvaluatedCapsules,
  buildHeapDial,
  buildStreamDrum,
  buildThunkStack,
  buildTowerBackFrame,
  buildTowerFrontFrame,
  coilZ,
  drumPointerPath,
  evaluateLazyState,
  heapNeedlePath,
  type LazyMode,
} from './lazyThunkModel';

const props = withDefaults(
  defineProps<{
    theme?: 'paper' | 'ink';
  }>(),
  { theme: 'paper' },
);

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const isoTheme = computed(() => (props.theme === 'ink' ? 'dark' : 'light'));

const mode = ref<LazyMode>('take');
const demand = ref<number>(3);
const autoRunning = ref<boolean>(false);

const snapshot = computed(() => evaluateLazyState(mode.value, demand.value));
const isStrict = computed(() => mode.value === 'foldl-strict');

// Static precomputed base assemblies
const basePlateSvg = buildBasePlate();
const conveyorFrontRailSvg = buildConveyorFrontRail();
const towerBackFrameSvg = buildTowerBackFrame();
const heapDialSvg = buildHeapDial();

// Semi-static assemblies (rebuilt only on discrete state toggles, never per frame)
const streamDrumSvg = computed(() => buildStreamDrum(mode.value === 'take'));
const evaluatedCapsulesSvg = computed(() => buildEvaluatedCapsules(mode.value, demand.value));
const activeCapsuleSvg = computed(() => {
  const val = demand.value > 0 ? String(STREAM_VALUES[Math.min(demand.value, MAX_DEMAND) - 1]) : '1';
  return buildActiveFeedCapsule(val, demand.value > 0);
});
const thunkStackSvg = computed(() =>
  buildThunkStack(mode.value, demand.value, snapshot.value.accValue),
);
const compactorRamSvg = computed(() => buildCompactorRam(isStrict.value));
const towerFrontFrameSvg = computed(() => buildTowerFrontFrame(isStrict.value));

// Live SVG DOM refs animated imperatively in rAF (zero Vue re-renders per frame)
const stageRef = ref<HTMLElement | null>(null);
const drumPointerRef = ref<SVGPathElement | null>(null);
const feedCapsuleRef = ref<SVGGElement | null>(null);
const compactorRamRef = ref<SVGGElement | null>(null);
const springBackRef = ref<SVGPathElement | null>(null);
const springFrontRef = ref<SVGPathElement | null>(null);
const dialNeedleRef = ref<SVGPathElement | null>(null);

// Animation state (physical targets & smoothed values)
let animDrumAngle = demand.value * (Math.PI / 3);
let targetDrumAngle = animDrumAngle;
let animCapsuleX = 0;
let targetCapsuleX = 0;
let animRamZ = 68;
let targetRamZ = 68;
let animHeap = snapshot.value.heapThunks;
let targetHeap = animHeap;

let rafId: number | null = null;
let autoTimer: ReturnType<typeof setInterval> | null = null;
let isVisible = true;
let prefersReduced = false;
let observer: IntersectionObserver | null = null;

function computeTargets() {
  targetDrumAngle = demand.value * (Math.PI / 3);
  const railSpan = RAIL_X_END - RAIL_X_START - 24;
  targetCapsuleX = demand.value === 0 ? 0 : (demand.value / MAX_DEMAND) * railSpan;

  if (mode.value === 'foldl-strict') {
    // Compactor clamps cleanly above the WHNF ingot without occluding its front-face readout
    targetRamZ = demand.value > 0 ? 24.5 : 54;
  } else if (mode.value === 'foldl') {
    // Rises upward as un-evaluated Thunk wafers pile up
    targetRamZ = Math.min(76, 18 + Math.max(1, demand.value) * 10.5);
  } else {
    targetRamZ = 62;
  }

  targetHeap = snapshot.value.heapThunks;
}

function applyFrame() {
  if (drumPointerRef.value) {
    drumPointerRef.value.setAttribute('d', drumPointerPath(animDrumAngle));
  }
  if (feedCapsuleRef.value) {
    feedCapsuleRef.value.setAttribute('transform', translateAlong(P, [animCapsuleX, 0, 0]));
  }
  if (compactorRamRef.value) {
    compactorRamRef.value.setAttribute('transform', translateAlong(P, [0, 0, animRamZ]));
  }
  if (springBackRef.value && springFrontRef.value) {
    const c = coilZ(TOWER_X, TOWER_Y, animRamZ + 8, 7 + TOWER_H, 8.5, 5, 12);
    springBackRef.value.setAttribute('d', c.back);
    springFrontRef.value.setAttribute('d', c.front);
  }
  if (dialNeedleRef.value) {
    dialNeedleRef.value.setAttribute('d', heapNeedlePath(animHeap));
  }
}

let lastTime = 0;
function tick(now: number) {
  if (!isVisible) {
    rafId = null;
    return;
  }
  const dt = lastTime === 0 ? 0.016 : Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (prefersReduced) {
    animDrumAngle = targetDrumAngle;
    animCapsuleX = targetCapsuleX;
    animRamZ = targetRamZ;
    animHeap = targetHeap;
    applyFrame();
    rafId = null;
    return;
  }

  const alpha = 1 - Math.exp(-9 * dt);
  animDrumAngle += (targetDrumAngle - animDrumAngle) * alpha;
  animCapsuleX += (targetCapsuleX - animCapsuleX) * alpha;
  animRamZ += (targetRamZ - animRamZ) * alpha;
  animHeap += (targetHeap - animHeap) * alpha;

  applyFrame();

  const settled =
    Math.abs(targetDrumAngle - animDrumAngle) < 0.002 &&
    Math.abs(targetCapsuleX - animCapsuleX) < 0.05 &&
    Math.abs(targetRamZ - animRamZ) < 0.05 &&
    Math.abs(targetHeap - animHeap) < 0.005;

  if (!settled) {
    rafId = requestAnimationFrame(tick);
  } else {
    animDrumAngle = targetDrumAngle;
    animCapsuleX = targetCapsuleX;
    animRamZ = targetRamZ;
    animHeap = targetHeap;
    applyFrame();
    rafId = null;
  }
}

function wakeLoop() {
  computeTargets();
  if (rafId === null && isVisible) {
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }
}

function pullDemand() {
  if (demand.value >= MAX_DEMAND) {
    demand.value = 1;
  } else {
    demand.value += 1;
  }
}

function resetMachine() {
  stopAuto();
  demand.value = 0;
}

function stopAuto() {
  autoRunning.value = false;
  if (autoTimer !== null) {
    clearInterval(autoTimer);
    autoTimer = null;
  }
}

function toggleAuto() {
  if (autoRunning.value) {
    stopAuto();
    return;
  }
  autoRunning.value = true;
  if (demand.value >= MAX_DEMAND) demand.value = 0;
  autoTimer = setInterval(() => {
    if (demand.value >= MAX_DEMAND) {
      demand.value = 0;
    } else {
      demand.value += 1;
    }
  }, 1150);
}

function selectMode(next: LazyMode) {
  mode.value = next;
  if (demand.value === 0) demand.value = 2;
}

function onKeydown(e: KeyboardEvent) {
  if (e.code === 'Space' || e.code === 'ArrowRight') {
    e.preventDefault();
    pullDemand();
  } else if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    resetMachine();
  }
}

function runInGhci() {
  emit('load-ghci', snapshot.value.ghciCode, snapshot.value.ghciLabel);
}

watch([mode, demand], () => {
  wakeLoop();
});

onMounted(() => {
  prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  computeTargets();
  animDrumAngle = targetDrumAngle;
  animCapsuleX = targetCapsuleX;
  animRamZ = targetRamZ;
  animHeap = targetHeap;
  applyFrame();

  if (stageRef.value && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isVisible = Boolean(entry?.isIntersecting);
        if (isVisible) wakeLoop();
      },
      { threshold: 0.05 },
    );
    observer.observe(stageRef.value);
  }
});

onBeforeUnmount(() => {
  stopAuto();
  observer?.disconnect();
  observer = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
});

const captionText = computed(() => {
  if (mode.value === 'take') {
    return '左侧无限流滚筒 [1..] 平时静止不动；每拉取一次 Demand，仅棘轮步进一格并产出单个已求值胶囊，其余无穷元素仍保持休眠 Thunk。';
  }
  if (mode.value === 'foldl') {
    return '惰性左折叠 foldl 不主动压实累加器，每步都在右侧堆塔上叠加一层未求值 Thunk（O(n) 空间攀升），表盘指针持续右偏直至遍历结束。';
  }
  return "严格左折叠 foldl' 接通顶部 seq 液压压实阀：每送入一个元素即刻将累加器规约到 WHNF，堆深度表盘始终稳定在 O(1) 常数区。";
});
</script>

<template>
  <figure
    ref="stageRef"
    class="iso anatomy-card"
    :data-theme="isoTheme"
    tabindex="0"
    aria-label="Fig 01: Lazy Thunk Conveyor and Strictness Press"
    @keydown="onKeydown"
  >
    <div class="iso-plate anatomy-plate" @click="pullDemand">
      <div class="iso-plate-corners" aria-hidden="true">
        <span class="iso-plate-corner" data-corner="fig">FIG 01</span>
        <span class="iso-plate-corner" data-corner="title">LAZY THUNK CONVEYOR &amp; STRICTNESS PRESS</span>
        <span class="iso-plate-corner" data-corner="hint">CLICK PLATE / SPACE · DEMAND +1</span>
        <span class="iso-plate-corner" data-corner="readout">{{ snapshot.readout }}</span>
      </div>

      <svg
        class="iso-svg"
        :viewBox="`0 0 ${LAZY_WIDTH} ${LAZY_HEIGHT}`"
        role="img"
        aria-label="等距惰性求值 Thunk 传送带与严格压实装置"
      >
        <!-- Layer 1: Baseplate, feet, conveyor trench, tray, nameplate -->
        <g v-html="basePlateSvg" />

        <!-- Layer 2: Infinite stream feed drum & back rail -->
        <g v-html="streamDrumSvg" />
        <path ref="drumPointerRef" class="iso-line" data-tone="lit" />

        <!-- Layer 3: Moving feed capsule along rail -->
        <g ref="feedCapsuleRef" v-html="activeCapsuleSvg" />

        <!-- Layer 4: Front conveyor rail & crank knob (occludes capsule base) -->
        <g v-html="conveyorFrontRailSvg" />

        <!-- Layer 5: Evaluated capsules sitting in the Take Buffer tray -->
        <g v-html="evaluatedCapsulesSvg" />

        <!-- Layer 6: Thunk Accumulator Tower (back columns -> stack -> spring back -> ram -> spring front -> front columns) -->
        <g v-html="towerBackFrameSvg" />
        <g v-html="thunkStackSvg" />
        <path ref="springBackRef" class="iso-line" data-tone="lo" />
        <g ref="compactorRamRef" v-html="compactorRamSvg" />
        <path ref="springFrontRef" class="iso-line" data-tone="mid" />
        <g v-html="towerFrontFrameSvg" />

        <!-- Layer 7: Heap Depth Dial Gauge -->
        <g v-html="heapDialSvg" />
        <path
          ref="dialNeedleRef"
          class="iso-line"
          :data-tone="mode === 'foldl' && demand >= 4 ? 'red' : isStrict ? 'green' : 'lit'"
        />
      </svg>
    </div>

    <!-- Live expression readout strip -->
    <div class="anatomy-readout-strip">
      <code class="anatomy-expr">{{ snapshot.expression }}</code>
      <button type="button" class="anatomy-ghci-btn" @click.stop="runInGhci">
        在 GHCi 中运行当前算式
      </button>
    </div>

    <!-- Tactile instrument controls -->
    <div class="anatomy-controls" @click.stop>
      <div class="anatomy-mode-group" role="tablist" aria-label="选择求值阀门模式">
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'take' }"
          :aria-selected="mode === 'take'"
          @click="selectMode('take')"
        >
          take N [1..] 惰性拉取
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'foldl' }"
          :aria-selected="mode === 'foldl'"
          @click="selectMode('foldl')"
        >
          foldl 惰性 Thunk 堆积
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'foldl-strict' }"
          :aria-selected="mode === 'foldl-strict'"
          @click="selectMode('foldl-strict')"
        >
          foldl' 严格 WHNF 压实
        </button>
      </div>

      <div class="anatomy-action-group">
        <button type="button" class="anatomy-btn anatomy-btn--primary" @click="pullDemand">
          拉取下一个需求 (Demand +1)
        </button>
        <button type="button" class="anatomy-btn" @click="toggleAuto">
          {{ autoRunning ? '暂停运转' : '自动运转' }}
        </button>
        <button type="button" class="anatomy-btn" @click="resetMachine">重置装置</button>
      </div>
    </div>

    <!-- Anatomy legend & caption -->
    <figcaption class="iso-legend">
      <div class="iso-keys">
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="lit" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          当前受需求驱动的焦点构件
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="red" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          foldl 未求值 Thunk 堆空间堆积
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="green" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          foldl' seq 严格压实（恒定 O(1) 堆）
        </span>
      </div>
      <p class="anatomy-caption">{{ captionText }}</p>
    </figcaption>
  </figure>
</template>

<style scoped>
.anatomy-card {
  margin: 1.75rem 0;
  outline: none;
}

.anatomy-card:focus-visible .anatomy-plate {
  box-shadow: 0 0 0 2px var(--accent, #1e5a50);
}

.anatomy-plate {
  cursor: pointer;
  user-select: none;
  padding: 46px 18px 42px;
}

.anatomy-readout-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
  padding: 0.6rem 0.9rem;
  border: 1px solid var(--anatomy-faint);
  background: var(--anatomy-card);
}

.anatomy-expr {
  font-family: var(--anatomy-mono);
  font-size: 0.8rem;
  color: var(--anatomy-strong);
  word-break: break-word;
}

.anatomy-ghci-btn {
  font-family: var(--anatomy-mono);
  font-size: 0.74rem;
  padding: 0.38rem 0.75rem;
  min-height: 34px;
  border: 1px solid var(--anatomy-mid);
  background: transparent;
  color: var(--anatomy-strong);
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s, transform 0.1s;
}

.anatomy-ghci-btn:hover {
  border-color: var(--anatomy-hi);
  background: var(--anatomy-shade-2);
}

.anatomy-ghci-btn:active {
  transform: translateY(1px);
}

.anatomy-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.65rem;
}

.anatomy-mode-group,
.anatomy-action-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.anatomy-btn {
  font-family: var(--anatomy-mono);
  font-size: 0.76rem;
  padding: 0.42rem 0.8rem;
  min-height: 36px;
  border: 1px solid var(--anatomy-lo);
  background: var(--anatomy-card);
  color: var(--anatomy-text);
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s, color 0.15s, transform 0.1s;
}

.anatomy-btn:hover {
  border-color: var(--anatomy-hi);
  color: var(--anatomy-strong);
}

.anatomy-btn:active {
  transform: translateY(1px);
}

.anatomy-btn--active,
.anatomy-btn--primary {
  border-color: var(--anatomy-strong);
  background: var(--anatomy-strong);
  color: var(--anatomy-card);
}

.anatomy-btn--active:hover,
.anatomy-btn--primary:hover {
  color: var(--anatomy-card);
  opacity: 0.92;
}

.anatomy-caption {
  margin: 0;
  color: var(--anatomy-text);
}
</style>
