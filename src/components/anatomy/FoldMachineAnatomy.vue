<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '../../lib/iso/iso.css';
import { translateAlong } from '../../lib/iso/iso-kit';
import {
  CARRIAGE_Y,
  FOLD_HEIGHT,
  FOLD_WIDTH,
  P,
  SLUG_XS,
  buildBypassGateBase,
  buildFoldBasePlate,
  buildFoldFrontRail,
  buildInputSlugs,
  buildOperatorCamWheel,
  buildPressCarriage,
  buildPressStampHead,
  buildPressureDial,
  bypassGateLeverPath,
  camPointerPath,
  coilZ,
  evaluateFoldStep,
  pressureNeedlePath,
  type FoldMode,
  type FoldOp,
} from './foldMachineModel';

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

const mode = ref<FoldMode>('foldr');
const op = ref<FoldOp>('-');
const step = ref<number>(2);
const autoRunning = ref<boolean>(false);

const snap = computed(() => evaluateFoldStep(mode.value, op.value, step.value));

// Static base & dial
const basePlateSvg = buildFoldBasePlate();
const pressureDialSvg = buildPressureDial();

// Semi-static assemblies rebuilt only on discrete mode/op/step changes
const inputSlugsSvg = computed(() => buildInputSlugs(snap.value));
const frontRailSvg = computed(() => buildFoldFrontRail(mode.value));
const pressCarriageSvg = computed(() => buildPressCarriage(mode.value));
const pressStampSvg = computed(() => buildPressStampHead(mode.value));
const camWheelSvg = computed(() => buildOperatorCamWheel(op.value));
const bypassGateSvg = computed(() => buildBypassGateBase(snap.value.shortCircuited));

// Live animated SVG refs (rAF imperative updates, zero Vue re-renders per frame)
const stageRef = ref<HTMLElement | null>(null);
const carriageGroupRef = ref<SVGGElement | null>(null);
const stampGroupRef = ref<SVGGElement | null>(null);
const springBackRef = ref<SVGPathElement | null>(null);
const springFrontRef = ref<SVGPathElement | null>(null);
const camPtrRef = ref<SVGPathElement | null>(null);
const gateLeverRef = ref<SVGPathElement | null>(null);
const dialNeedleRef = ref<SVGPathElement | null>(null);

let animCarriageX: number = SLUG_XS[0];
let targetCarriageX: number = SLUG_XS[0];
let animStampZ = 42;
let targetStampZ = 42;
let animCamAngle = 0;
let targetCamAngle = 0;
let animGateOpen = 0;
let targetGateOpen = 0;
let animThunk = 0;
let targetThunk = 0;

let rafId: number | null = null;
let autoTimer: ReturnType<typeof setInterval> | null = null;
let isVisible = true;
let prefersReduced = false;
let observer: IntersectionObserver | null = null;

function computeTargets() {
  const idx = snap.value.activeIndex >= 0 ? snap.value.activeIndex : 0;
  targetCarriageX = SLUG_XS[idx];
  targetStampZ = snap.value.step === 0 ? 44 : mode.value === 'foldl-strict' ? 23 : 29;
  targetCamAngle = op.value === '-' ? -0.9 : op.value === ':' ? 0.35 : 1.55;
  targetGateOpen = snap.value.shortCircuited ? 1 : 0;
  targetThunk = snap.value.thunkDepth;
}

function applyFrame() {
  if (carriageGroupRef.value) {
    carriageGroupRef.value.setAttribute('transform', translateAlong(P, [animCarriageX, 0, 0]));
  }
  if (stampGroupRef.value) {
    stampGroupRef.value.setAttribute(
      'transform',
      translateAlong(P, [animCarriageX, 0, animStampZ]),
    );
  }
  if (springBackRef.value && springFrontRef.value) {
    const c = coilZ(animCarriageX, CARRIAGE_Y, animStampZ + 6, 60, 5.2, 4, 12);
    springBackRef.value.setAttribute('d', c.back);
    springFrontRef.value.setAttribute('d', c.front);
  }
  if (camPtrRef.value) {
    camPtrRef.value.setAttribute('d', camPointerPath(animCamAngle));
  }
  if (gateLeverRef.value) {
    gateLeverRef.value.setAttribute('d', bypassGateLeverPath(animGateOpen));
  }
  if (dialNeedleRef.value) {
    dialNeedleRef.value.setAttribute('d', pressureNeedlePath(animThunk));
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
    animCarriageX = targetCarriageX;
    animStampZ = targetStampZ;
    animCamAngle = targetCamAngle;
    animGateOpen = targetGateOpen;
    animThunk = targetThunk;
    applyFrame();
    rafId = null;
    return;
  }

  const alpha = 1 - Math.exp(-9.5 * dt);
  animCarriageX += (targetCarriageX - animCarriageX) * alpha;
  animStampZ += (targetStampZ - animStampZ) * alpha;
  animCamAngle += (targetCamAngle - animCamAngle) * alpha;
  animGateOpen += (targetGateOpen - animGateOpen) * alpha;
  animThunk += (targetThunk - animThunk) * alpha;

  applyFrame();

  const settled =
    Math.abs(targetCarriageX - animCarriageX) < 0.05 &&
    Math.abs(targetStampZ - animStampZ) < 0.05 &&
    Math.abs(targetCamAngle - animCamAngle) < 0.004 &&
    Math.abs(targetGateOpen - animGateOpen) < 0.004 &&
    Math.abs(targetThunk - animThunk) < 0.004;

  if (!settled) {
    rafId = requestAnimationFrame(tick);
  } else {
    animCarriageX = targetCarriageX;
    animStampZ = targetStampZ;
    animCamAngle = targetCamAngle;
    animGateOpen = targetGateOpen;
    animThunk = targetThunk;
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

function stepForward() {
  if (step.value >= snap.value.maxSteps) {
    step.value = 0;
  } else {
    step.value += 1;
  }
}

function resetMachine() {
  stopAuto();
  step.value = 0;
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
  if (step.value >= snap.value.maxSteps) step.value = 0;
  autoTimer = setInterval(() => {
    if (step.value >= snap.value.maxSteps) {
      step.value = 0;
    } else {
      step.value += 1;
    }
  }, 1250);
}

function setMode(next: FoldMode) {
  mode.value = next;
  step.value = Math.min(step.value, next === 'foldr' && op.value === '&&' ? 2 : 4);
}

function setOp(next: FoldOp) {
  op.value = next;
  step.value = next === '&&' && mode.value === 'foldr' ? 2 : 2;
}

function onKeydown(e: KeyboardEvent) {
  if (e.code === 'Space' || e.code === 'ArrowRight') {
    e.preventDefault();
    stepForward();
  } else if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    resetMachine();
  }
}

function runInGhci() {
  emit('load-ghci', snap.value.ghciCode, snap.value.ghciLabel);
}

watch([mode, op, step], () => {
  wakeLoop();
});

onMounted(() => {
  prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  computeTargets();
  animCarriageX = targetCarriageX;
  animStampZ = targetStampZ;
  animCamAngle = targetCamAngle;
  animGateOpen = targetGateOpen;
  animThunk = targetThunk;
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
  if (op.value === '&&' && mode.value === 'foldr') {
    return '切换到 foldr 与 (&&) 后，读到第二个 False 立即弹开旁路短路阀，后续元素完全不进入求值冲头——这也是 foldr 能处理无限列表的机械原理。';
  }
  if (op.value === '-') {
    return '对于非结合运算符 (-)，foldl / foldl\' 左结合计算 ((((0-1)-2)-3)-4) = -10，而 foldr 右结合计算 1-(2-(3-(4-0))) = -2；右侧表盘同步显示 Thunk 堆压差。';
  }
  return '对于列表构造子 (:)，foldr (:) [] 直接从外层流式吐出构造子，而 foldl (flip (:)) [] 必须先将整个列表压栈反转，无法用于无限流。';
});
</script>

<template>
  <figure
    ref="stageRef"
    class="iso anatomy-card"
    :data-theme="isoTheme"
    tabindex="0"
    aria-label="Fig 02: Fold Reduction Press"
    @keydown="onKeydown"
  >
    <div class="iso-plate anatomy-plate" @click="stepForward">
      <div class="iso-plate-corners" aria-hidden="true">
        <span class="iso-plate-corner" data-corner="fig">FIG 02</span>
        <span class="iso-plate-corner" data-corner="title">FOLD REDUCTION PRESS</span>
        <span class="iso-plate-corner" data-corner="hint">CLICK PLATE / SPACE · STEP</span>
        <span class="iso-plate-corner" data-corner="readout">{{ snap.readout }}</span>
      </div>

      <svg
        class="iso-svg"
        :viewBox="`0 0 ${FOLD_WIDTH} ${FOLD_HEIGHT}`"
        role="img"
        aria-label="等距 Fold 归约压机与短路分流阀"
      >
        <!-- Layer 1: Machined baseplate, feet, back rail, wiring -->
        <g v-html="basePlateSvg" />

        <!-- Layer 2: Input data slugs on calibrated rail -->
        <g v-html="inputSlugsSvg" />

        <!-- Layer 3: Front rail & directional flow line -->
        <g v-html="frontRailSvg" />

        <!-- Layer 4: Moving Reduction Press Carriage + spring + stamping head -->
        <path ref="springBackRef" class="iso-line" data-tone="lo" />
        <g ref="stampGroupRef" v-html="pressStampSvg" />
        <path ref="springFrontRef" class="iso-line" data-tone="mid" />
        <g ref="carriageGroupRef" v-html="pressCarriageSvg" />

        <!-- Layer 5: Operator Cam Wheel (front-left) -->
        <g v-html="camWheelSvg" />
        <path ref="camPtrRef" class="iso-line" data-tone="lit" />

        <!-- Layer 6: Short-Circuit Bypass Gate (front-center-right) -->
        <g v-html="bypassGateSvg" />
        <path
          ref="gateLeverRef"
          class="iso-line"
          :data-tone="snap.shortCircuited ? 'green' : 'mid'"
        />

        <!-- Layer 7: Thunk Pressure Dial Gauge (front-right) -->
        <g v-html="pressureDialSvg" />
        <path
          ref="dialNeedleRef"
          class="iso-line"
          :data-tone="mode === 'foldl' && snap.thunkDepth >= 3 ? 'red' : mode === 'foldl-strict' ? 'green' : 'lit'"
        />
      </svg>
    </div>

    <div class="anatomy-readout-strip">
      <code class="anatomy-expr">{{ snap.expression }}</code>
      <button type="button" class="anatomy-ghci-btn" @click.stop="runInGhci">
        在 GHCi 中运行当前算式
      </button>
    </div>

    <div class="anatomy-controls" @click.stop>
      <div class="anatomy-mode-group" role="tablist" aria-label="切换折叠方向与严格性">
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'foldl' }"
          :aria-selected="mode === 'foldl'"
          @click="setMode('foldl')"
        >
          foldl (惰性左折)
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'foldl-strict' }"
          :aria-selected="mode === 'foldl-strict'"
          @click="setMode('foldl-strict')"
        >
          foldl' (严格左折)
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': mode === 'foldr' }"
          :aria-selected="mode === 'foldr'"
          @click="setMode('foldr')"
        >
          foldr (右结合/短路)
        </button>
      </div>

      <div class="anatomy-mode-group" role="tablist" aria-label="切换运算符凸轮">
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': op === '-' }"
          :aria-selected="op === '-'"
          @click="setOp('-')"
        >
          运算符 (-)
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': op === ':' }"
          :aria-selected="op === ':'"
          @click="setOp(':')"
        >
          运算符 (:)
        </button>
        <button
          type="button"
          role="tab"
          class="anatomy-btn"
          :class="{ 'anatomy-btn--active': op === '&&' }"
          :aria-selected="op === '&&'"
          @click="setOp('&&')"
        >
          运算符 (&amp;&amp;)
        </button>
      </div>

      <div class="anatomy-action-group">
        <button type="button" class="anatomy-btn anatomy-btn--primary" @click="stepForward">
          单步归约
        </button>
        <button type="button" class="anatomy-btn" @click="toggleAuto">
          {{ autoRunning ? '暂停' : '自动运行' }}
        </button>
        <button type="button" class="anatomy-btn" @click="resetMachine">复位</button>
      </div>
    </div>

    <figcaption class="iso-legend">
      <div class="iso-keys">
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="blue" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          foldr 右结合流式构造
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="green" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          短路旁路阀开启 / foldl' 严格压实
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="red" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          foldl Thunk 堆压攀升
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
  gap: 0.65rem;
  flex-wrap: wrap;
  margin-top: 0.65rem;
}

.anatomy-mode-group,
.anatomy-action-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.anatomy-btn {
  font-family: var(--anatomy-mono);
  font-size: 0.75rem;
  padding: 0.4rem 0.75rem;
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
