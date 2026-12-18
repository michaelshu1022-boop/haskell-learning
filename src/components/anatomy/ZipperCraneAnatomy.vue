<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '../../lib/iso/iso.css';
import { translateAlong } from '../../lib/iso/iso-kit';
import {
  GANTRY_Z,
  P,
  ZIPPER_HEIGHT,
  ZIPPER_WIDTH,
  buildBinaryTreeRack,
  buildCranePlunger,
  buildCraneTrolley,
  buildCraneYBridge,
  buildCrumbTrays,
  buildDepthDial,
  buildGantryBackFrame,
  buildGantryFrontFrame,
  buildHopperBackFrame,
  buildHopperFrontFrame,
  buildZipperBasePlate,
  buildZipperGhciCode,
  coilZ,
  createInitialZipper,
  depthNeedlePath,
  zipperGoLeft,
  zipperGoRight,
  zipperGoUp,
  zipperModify,
  type ZipperState,
} from './zipperCraneModel';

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

const zipper = ref<ZipperState>(createInitialZipper());
const modifyPulse = ref<number>(0); // bumps plunger downward briefly on modify!

const canLeft = computed(() => Boolean(zipper.value.focus.left));
const canRight = computed(() => Boolean(zipper.value.focus.right));
const canUp = computed(() => zipper.value.crumbs.length > 0);
const depth = computed(() => zipper.value.crumbs.length);

// Static precomputed base assemblies
const basePlateSvg = buildZipperBasePlate();
const gantryBackSvg = buildGantryBackFrame();
const gantryFrontSvg = buildGantryFrontFrame();
const craneYBridgeSvg = buildCraneYBridge();
const craneTrolleySvg = buildCraneTrolley();
const cranePlungerSvg = buildCranePlunger();
const hopperBackSvg = buildHopperBackFrame();
const hopperFrontSvg = buildHopperFrontFrame();
const depthDialSvg = buildDepthDial();

// Semi-static dynamic structures
const treeRackSvg = computed(() => buildBinaryTreeRack(zipper.value));
const crumbTraysSvg = computed(() => buildCrumbTrays(zipper.value.crumbs));

const readoutText = computed(() => {
  const f = zipper.value.focus.value;
  return `FOCUS ${f} · DEPTH ${depth.value} · CRUMBS ${zipper.value.crumbs.length}`;
});

const tupleExpression = computed(() => {
  const f = zipper.value.focus;
  const focusStr =
    f.left || f.right
      ? `Node ${f.value} (${f.left ? f.left.value : '∅'}) (${f.right ? f.right.value : '∅'})`
      : `Leaf ${f.value}`;
  const crumbsStr =
    zipper.value.crumbs.length === 0
      ? '[]'
      : `[${zipper.value.crumbs.map((c) => `${c.dir} ${c.parentVal} (${c.siblingSummary})`).join(', ')}]`;
  return `(${focusStr}, ${crumbsStr})`;
});

// Live SVG refs updated imperatively in rAF
const stageRef = ref<HTMLElement | null>(null);
const bridgeRef = ref<SVGGElement | null>(null);
const trolleyRef = ref<SVGGElement | null>(null);
const plungerRef = ref<SVGGElement | null>(null);
const springBackRef = ref<SVGPathElement | null>(null);
const springFrontRef = ref<SVGPathElement | null>(null);
const dialNeedleRef = ref<SVGPathElement | null>(null);

let animX = zipper.value.focus.pos[0];
let animY = zipper.value.focus.pos[1];
let animPlungerZ = 48;
let animDepth = 0;

let targetX = animX;
let targetY = animY;
let targetPlungerZ = 48;
let targetDepth = 0;

let rafId: number | null = null;
let pulseResetTimer: ReturnType<typeof setTimeout> | null = null;
let isVisible = true;
let prefersReduced = false;
let observer: IntersectionObserver | null = null;

function computeTargets() {
  const [fx, fy] = zipper.value.focus.pos;
  targetX = fx;
  targetY = fy;
  const pedestalTop = 4 + zipper.value.focus.zHeight;
  targetPlungerZ = modifyPulse.value > 0 ? pedestalTop + 1.5 : pedestalTop + 20;
  targetDepth = depth.value;
}

function applyFrame() {
  if (bridgeRef.value) {
    bridgeRef.value.setAttribute('transform', translateAlong(P, [animX, 0, 0]));
  }
  if (trolleyRef.value) {
    trolleyRef.value.setAttribute('transform', translateAlong(P, [animX, animY, 0]));
  }
  if (plungerRef.value) {
    plungerRef.value.setAttribute('transform', translateAlong(P, [animX, animY, animPlungerZ]));
  }
  if (springBackRef.value && springFrontRef.value) {
    const c = coilZ(animX, animY, animPlungerZ + 6, GANTRY_Z - 2, 4.6, 4, 12);
    springBackRef.value.setAttribute('d', c.back);
    springFrontRef.value.setAttribute('d', c.front);
  }
  if (dialNeedleRef.value) {
    dialNeedleRef.value.setAttribute('d', depthNeedlePath(animDepth));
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
    animX = targetX;
    animY = targetY;
    animPlungerZ = targetPlungerZ;
    animDepth = targetDepth;
    applyFrame();
    rafId = null;
    return;
  }

  const alpha = 1 - Math.exp(-10 * dt);
  animX += (targetX - animX) * alpha;
  animY += (targetY - animY) * alpha;
  animPlungerZ += (targetPlungerZ - animPlungerZ) * alpha;
  animDepth += (targetDepth - animDepth) * alpha;

  applyFrame();

  const settled =
    Math.abs(targetX - animX) < 0.05 &&
    Math.abs(targetY - animY) < 0.05 &&
    Math.abs(targetPlungerZ - animPlungerZ) < 0.05 &&
    Math.abs(targetDepth - animDepth) < 0.004;

  if (!settled) {
    rafId = requestAnimationFrame(tick);
  } else {
    animX = targetX;
    animY = targetY;
    animPlungerZ = targetPlungerZ;
    animDepth = targetDepth;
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

function doGoLeft() {
  const next = zipperGoLeft(zipper.value);
  if (next) zipper.value = next;
}

function doGoRight() {
  const next = zipperGoRight(zipper.value);
  if (next) zipper.value = next;
}

function doGoUp() {
  const next = zipperGoUp(zipper.value);
  if (next) zipper.value = next;
}

function doModify() {
  zipper.value = zipperModify(zipper.value, 10);
  modifyPulse.value = 1;
  if (pulseResetTimer !== null) clearTimeout(pulseResetTimer);
  pulseResetTimer = setTimeout(() => {
    modifyPulse.value = 0;
    pulseResetTimer = null;
  }, 320);
}

function doReset() {
  zipper.value = createInitialZipper();
  modifyPulse.value = 0;
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    doGoLeft();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    doGoRight();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    doGoUp();
  } else if (e.key === 'm' || e.key === 'M') {
    e.preventDefault();
    doModify();
  } else if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    doReset();
  }
}

function runInGhci() {
  const { code, label } = buildZipperGhciCode(zipper.value);
  emit('load-ghci', code, label);
}

watch([zipper, modifyPulse], () => {
  wakeLoop();
});

onMounted(() => {
  prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  computeTargets();
  animX = targetX;
  animY = targetY;
  animPlungerZ = targetPlungerZ;
  animDepth = targetDepth;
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
  if (pulseResetTimer !== null) {
    clearTimeout(pulseResetTimer);
    pulseResetTimer = null;
  }
  observer?.disconnect();
  observer = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
});
</script>

<template>
  <figure
    ref="stageRef"
    class="iso anatomy-card"
    :data-theme="isoTheme"
    tabindex="0"
    aria-label="Fig 04: Zipper Focus Gantry Crane and Breadcrumb Hopper"
    @keydown="onKeydown"
  >
    <div class="iso-plate anatomy-plate">
      <div class="iso-plate-corners" aria-hidden="true">
        <span class="iso-plate-corner" data-corner="fig">FIG 04</span>
        <span class="iso-plate-corner" data-corner="title">ZIPPER FOCUS CRANE &amp; CRUMB HOPPER</span>
        <span class="iso-plate-corner" data-corner="hint">ARROWS · M MODIFY · R RESET</span>
        <span class="iso-plate-corner" data-corner="readout">{{ readoutText }}</span>
      </div>

      <svg
        class="iso-svg"
        :viewBox="`0 0 ${ZIPPER_WIDTH} ${ZIPPER_HEIGHT}`"
        role="img"
        aria-label="等距二叉树 Zipper 焦距吊臂与面包屑料斗装置"
      >
        <!-- Layer 1: Machined baseplate, feet, rulers, conduits -->
        <g v-html="basePlateSvg" />

        <!-- Layer 2: Gantry back columns & rail -->
        <g v-html="gantryBackSvg" />

        <!-- Layer 3: 7-Node Binary Tree Rack (sorted back-to-front) -->
        <g v-html="treeRackSvg" />

        <!-- Layer 4: Gantry front columns & rail -->
        <g v-html="gantryFrontSvg" />

        <!-- Layer 5: Overhead Focus Gantry Crane (Y-bridge, spring, plunger, trolley) -->
        <g ref="bridgeRef" v-html="craneYBridgeSvg" />
        <path ref="springBackRef" class="iso-line" data-tone="lo" />
        <g ref="plungerRef" v-html="cranePlungerSvg" />
        <path ref="springFrontRef" class="iso-line" data-tone="mid" />
        <g ref="trolleyRef" v-html="craneTrolleySvg" />

        <!-- Layer 6: Breadcrumb Hopper Magazine (back frame -> trays -> front frame) -->
        <g v-html="hopperBackSvg" />
        <g v-html="crumbTraysSvg" />
        <g v-html="hopperFrontSvg" />

        <!-- Layer 7: Depth Dial Gauge -->
        <g v-html="depthDialSvg" />
        <path ref="dialNeedleRef" class="iso-line" data-tone="lit" />
      </svg>
    </div>

    <div class="anatomy-readout-strip">
      <code class="anatomy-expr">{{ tupleExpression }}</code>
      <button type="button" class="anatomy-ghci-btn" @click="runInGhci">
        在 GHCi 中运行当前路径
      </button>
    </div>

    <div class="anatomy-controls">
      <div class="anatomy-action-group" role="group" aria-label="操控 Zipper 吊臂移动">
        <button
          type="button"
          class="anatomy-btn"
          :disabled="!canLeft"
          @click="doGoLeft"
        >
          goLeft (左潜)
        </button>
        <button
          type="button"
          class="anatomy-btn"
          :disabled="!canRight"
          @click="doGoRight"
        >
          goRight (右潜)
        </button>
        <button
          type="button"
          class="anatomy-btn"
          :disabled="!canUp"
          @click="doGoUp"
        >
          goUp (回溯拼装)
        </button>
      </div>

      <div class="anatomy-action-group">
        <button type="button" class="anatomy-btn anatomy-btn--primary" @click="doModify">
          modify (+10) 原地冲压
        </button>
        <button type="button" class="anatomy-btn" @click="doReset">复位整树</button>
      </div>
    </div>

    <figcaption class="iso-legend">
      <div class="iso-keys">
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="lit" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          当前吊臂锁定的 Focus 焦点与栈顶 Crumb
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="green" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          经 O(1) 不可变 modify 更新的节点
        </span>
        <span class="iso-key">
          <svg class="iso-swatch" data-mark="dashed" viewBox="0 0 16 10"><path d="M1 5h14" /></svg>
          已拆入右侧料斗的祖先边（goUp 原样拼回，兄弟子树零拷贝共享）
        </span>
      </div>
      <p class="anatomy-caption">
        操控龙门吊臂执行 goLeft / goRight 下潜时，父节点与未触碰的兄弟分支被自动压入右侧 Breadcrumbs
        弹簧料斗；按下 modify (+10) 仅在焦点处 O(1) 冲压更新，执行 goUp 时逐层弹回料斗并零拷贝复原整棵树。
      </p>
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
  font-size: 0.78rem;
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

.anatomy-btn:hover:not(:disabled) {
  border-color: var(--anatomy-hi);
  color: var(--anatomy-strong);
}

.anatomy-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.anatomy-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.anatomy-btn--primary {
  border-color: var(--anatomy-strong);
  background: var(--anatomy-strong);
  color: var(--anatomy-card);
}

.anatomy-btn--primary:hover:not(:disabled) {
  color: var(--anatomy-card);
  opacity: 0.92;
}

.anatomy-caption {
  margin: 0;
  color: var(--anatomy-text);
}
</style>
