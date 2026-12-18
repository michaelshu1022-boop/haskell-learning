<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import '../../lib/iso/iso.css';
import { translateAlong } from '../../lib/iso/iso-kit';
import {
  MONAD_HEIGHT,
  MONAD_WIDTH,
  P,
  T1_X_END,
  T1_X_PRESS,
  T1_X_START,
  T2_X_COUPLE,
  T2_X_END,
  T2_X_START,
  T2_Y,
  T3_BYPASS_HOPPER,
  T3_X_OK_END,
  T3_X_START,
  T3_X_VALVE,
  T3_Y,
  buildBalanceStand,
  buildBasePlate,
  buildCapsuleSled,
  buildDiverterMechanism,
  buildDynamicBalanceBeam,
  buildImbalanceDial,
  buildMonadGhciSnippet,
  buildTrack1Back,
  buildTrack1Box,
  buildTrack1Front,
  buildTrack1Lid,
  buildTrack1Stamp,
  buildTrack2Base,
  buildTrack2Drums,
  buildTrack3Base,
  buildTrack3Capsule,
  coilZ,
  evaluatePierre,
  imbalanceNeedlePath,
  track2DrumPointers,
  type PierreStep,
  type PipeTrack,
} from './monadPipeModel';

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

// --- Interactive state ---
const activeTrack = ref<PipeTrack>('monad');

// Track 1: Functor fmap (+3)
const fmapHasVal = ref(true);
const fmapStamped = ref(false);
const fmapCycleTarget = ref(0); // 0 = intake, 1 = under press, 2 = output

// Track 2: Applicative <*>
const appHasFn = ref(true);
const appHasVal = ref(true);
const appCycleTarget = ref(0); // 0 = intake, 1 = meshing, 2 = output

// Track 3: Monad >>= + Pierre Tightrope
const pierreSteps = ref<PierreStep[]>([
  { kind: 'left', delta: 2, label: 'landLeft 2' },
  { kind: 'right', delta: 2, label: 'landRight 2' },
]);
const nestedMode = ref(false); // false = >>= flattened Just (l,r); true = fmap nested Just (Just (l,r))
const shortCircuitPulse = ref(0);

const pierreState = computed(() => evaluatePierre(pierreSteps.value));
const isNothing = computed(() => pierreState.value.pole === null);
const currentImbalance = computed(() => {
  if (pierreState.value.reason === 'banana') return 4.2;
  const [l, r] = pierreState.value.lastBalanced;
  return Math.abs(l - r);
});

// Static precomputed base & dial
const basePlateSvg = buildBasePlate();
const imbalanceDialSvg = buildImbalanceDial();

// Semi-static track structures (recomputed only on discrete state toggles, never per frame)
const track1BackSvg = computed(() => buildTrack1Back(activeTrack.value === 'functor'));
const track1BoxSvg = computed(() =>
  buildTrack1Box(
    fmapHasVal.value,
    fmapStamped.value && fmapHasVal.value ? '8' : '5',
    activeTrack.value === 'functor',
  ),
);
const track1LidSvg = computed(() => buildTrack1Lid(activeTrack.value === 'functor'));
const track1StampSvg = computed(() => buildTrack1Stamp(activeTrack.value === 'functor'));
const track1FrontSvg = computed(() => buildTrack1Front(activeTrack.value === 'functor'));

const track2BaseSvg = computed(() => buildTrack2Base(activeTrack.value === 'applicative'));
const track2DrumsSvg = computed(() => buildTrack2Drums(activeTrack.value === 'applicative'));
const track2FnCapsuleSvg = computed(() =>
  buildCapsuleSled(T2_Y - 10.5, '+3', appHasFn.value, activeTrack.value === 'applicative'),
);
const track2ValCapsuleSvg = computed(() =>
  buildCapsuleSled(T2_Y + 9.5, '5', appHasVal.value, activeTrack.value === 'applicative'),
);
const track2OutCapsuleSvg = computed(() =>
  buildCapsuleSled(
    T2_Y - 1,
    '8',
    appHasFn.value && appHasVal.value,
    activeTrack.value === 'applicative',
  ),
);

const balanceStandSvg = computed(() => buildBalanceStand(activeTrack.value === 'monad'));
const track3BaseSvg = computed(() => buildTrack3Base(activeTrack.value === 'monad', isNothing.value));

const track3CapsuleLabel = computed(() => {
  if (isNothing.value) return '∅';
  const [l, r] = pierreState.value.pole!;
  return nestedMode.value ? `J(${l},${r})` : `(${l},${r})`;
});
const track3CapsuleSvg = computed(() =>
  buildTrack3Capsule(
    track3CapsuleLabel.value,
    nestedMode.value,
    isNothing.value,
    activeTrack.value === 'monad',
  ),
);

// Dynamic SVG refs updated imperatively in rAF (zero Vue re-renders per frame)
const stageRef = ref<HTMLElement | null>(null);
const t1CarriageRef = ref<SVGGElement | null>(null);
const t1LidRef = ref<SVGGElement | null>(null);
const t1StampRef = ref<SVGGElement | null>(null);
const t1SpringBackRef = ref<SVGPathElement | null>(null);
const t1SpringFrontRef = ref<SVGPathElement | null>(null);

const t2FnRef = ref<SVGGElement | null>(null);
const t2ValRef = ref<SVGGElement | null>(null);
const t2OutRef = ref<SVGGElement | null>(null);
const t2FarPtrRef = ref<SVGPathElement | null>(null);
const t2NearPtrRef = ref<SVGPathElement | null>(null);

const balanceBeamRef = ref<SVGGElement | null>(null);
const diverterBackRef = ref<SVGGElement | null>(null);
const diverterFrontRef = ref<SVGGElement | null>(null);
const t3CapsuleRef = ref<SVGGElement | null>(null);
const dialNeedleRef = ref<SVGPathElement | null>(null);

// Live corner readout
const liveReadout = computed(() => {
  if (activeTrack.value === 'functor') {
    const inp = fmapHasVal.value ? 'Just 5' : 'Nothing';
    const out = fmapHasVal.value ? (fmapStamped.value ? 'Just 8' : 'Just 5') : 'Nothing';
    return `fmap (+3) · ${inp} -> ${out}`;
  }
  if (activeTrack.value === 'applicative') {
    const f = appHasFn.value ? 'Just (+3)' : 'Nothing';
    const v = appHasVal.value ? 'Just 5' : 'Nothing';
    const res = appHasFn.value && appHasVal.value ? 'Just 8' : 'Nothing';
    return `${f} <*> ${v} = ${res}`;
  }
  if (isNothing.value) {
    const cause = pierreState.value.reason === 'banana' ? 'banana!' : `|Δ|=${currentImbalance.value}>3`;
    return `>>= · BYPASS VENT (${cause}) · Nothing`;
  }
  const [l, r] = pierreState.value.pole!;
  const wrapped = nestedMode.value ? `Just (Just (${l},${r}))` : `Just (${l},${r})`;
  return `${nestedMode.value ? 'fmap (nested)' : '>>= (flat)'} · |Δ|=${Math.abs(l - r)} · ${wrapped}`;
});

// Physics state
const phys = {
  // Track 1
  t1x: T1_X_START,
  t1LidZ: 0,
  t1StampDz: 0,
  t1StampVel: 0,
  // Track 2
  t2InX: T2_X_START,
  t2OutX: T2_X_COUPLE + 20,
  t2GearAngle: 0,
  // Track 3
  beamTilt: 0,
  beamVel: 0,
  gateOpen: 0,
  dialVal: 0,
  t3x: T3_X_OK_END,
  t3y: T3_Y,
  t3z: 0,
};

let rafId = 0;
let lastTime = 0;
let isVisible = true;
let prefersReduced = false;
let observer: IntersectionObserver | null = null;
let sequenceTimer: number | null = null;
let lastBeamKey = '';
let lastDiverterKey = '';

function clearSeqTimer() {
  if (sequenceTimer !== null) {
    window.clearTimeout(sequenceTimer);
    sequenceTimer = null;
  }
}

// --- Track 1 actions ---
function runFmapCycle() {
  activeTrack.value = 'functor';
  clearSeqTimer();
  fmapStamped.value = false;
  fmapCycleTarget.value = 0;
  wake();
  if (prefersReduced) {
    fmapStamped.value = fmapHasVal.value;
    fmapCycleTarget.value = 2;
    return;
  }
  sequenceTimer = window.setTimeout(() => {
    fmapCycleTarget.value = 1;
    wake();
    sequenceTimer = window.setTimeout(() => {
      if (fmapHasVal.value) {
        fmapStamped.value = true;
        phys.t1StampVel = -110; // crisp pneumatic stamp impulse
      }
      wake();
      sequenceTimer = window.setTimeout(() => {
        fmapCycleTarget.value = 2;
        wake();
      }, 650);
    }, 550);
  }, 180);
}

function toggleFmapInput() {
  activeTrack.value = 'functor';
  fmapHasVal.value = !fmapHasVal.value;
  fmapStamped.value = false;
  fmapCycleTarget.value = 0;
  wake();
}

// --- Track 2 actions ---
function runApplicativeCycle() {
  activeTrack.value = 'applicative';
  clearSeqTimer();
  appCycleTarget.value = 0;
  wake();
  if (prefersReduced) {
    appCycleTarget.value = 2;
    return;
  }
  sequenceTimer = window.setTimeout(() => {
    appCycleTarget.value = 1;
    wake();
    sequenceTimer = window.setTimeout(() => {
      appCycleTarget.value = 2;
      wake();
    }, 780);
  }, 180);
}

// --- Track 3 (Pierre Monad) actions ---
function addPierreStep(kind: 'left' | 'right' | 'banana') {
  activeTrack.value = 'monad';
  if (pierreSteps.value.length >= 8) {
    pierreSteps.value = pierreSteps.value.slice(-7);
  }
  if (isNothing.value) {
    // Demonstrate Monad short-circuit: append step, capsule pulses inside bypass hopper without firing balance beam!
    shortCircuitPulse.value += 1;
  }
  const label = kind === 'banana' ? 'banana' : kind === 'left' ? 'landLeft 2' : 'landRight 2';
  pierreSteps.value = [...pierreSteps.value, { kind, delta: kind === 'banana' ? undefined : 2, label }];
  // Reset capsule to intake briefly so it visibly travels through diverter valve
  if (!prefersReduced) {
    phys.t3x = T3_X_START + 20;
    phys.t3y = T3_Y;
  }
  wake();
}

function resetPierre() {
  activeTrack.value = 'monad';
  pierreSteps.value = [];
  nestedMode.value = false;
  if (!prefersReduced) {
    phys.t3x = T3_X_START;
    phys.t3y = T3_Y;
  }
  wake();
}

function selectTrack(track: PipeTrack) {
  activeTrack.value = track;
  clearSeqTimer();
  if (track === 'functor') runFmapCycle();
  else if (track === 'applicative') runApplicativeCycle();
  else wake();
}

function emitGhci() {
  const { code, label } = buildMonadGhciSnippet(
    activeTrack.value,
    fmapHasVal.value,
    appHasFn.value,
    appHasVal.value,
    pierreState.value,
    nestedMode.value,
  );
  emit('load-ghci', code, label);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === '1') {
    e.preventDefault();
    selectTrack('functor');
  } else if (e.key === '2') {
    e.preventDefault();
    selectTrack('applicative');
  } else if (e.key === '3') {
    e.preventDefault();
    selectTrack('monad');
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    addPierreStep('left');
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    addPierreStep('right');
  } else if (e.key.toLowerCase() === 'b') {
    e.preventDefault();
    addPierreStep('banana');
  } else if (e.key.toLowerCase() === 'f') {
    e.preventDefault();
    nestedMode.value = !nestedMode.value;
    wake();
  } else if (e.key.toLowerCase() === 'r') {
    e.preventDefault();
    resetPierre();
  }
}

// --- Imperative SVG draw ---
function applyFrame() {
  // 1. Track 1 carriage, lid, stamp & helical return spring
  if (t1CarriageRef.value) {
    t1CarriageRef.value.setAttribute('transform', translateAlong(P, [phys.t1x, 0, 0]));
  }
  if (t1LidRef.value) {
    t1LidRef.value.setAttribute('transform', translateAlong(P, [phys.t1x, 0, phys.t1LidZ]));
  }
  if (t1StampRef.value) {
    t1StampRef.value.setAttribute('transform', translateAlong(P, [0, 0, phys.t1StampDz]));
  }
  const springCoil = coilZ(T1_X_PRESS, -58, 34.5 + phys.t1StampDz, 48, 3.6, 4.5, 14);
  if (t1SpringBackRef.value) t1SpringBackRef.value.setAttribute('d', springCoil.back);
  if (t1SpringFrontRef.value) t1SpringFrontRef.value.setAttribute('d', springCoil.front);

  // 2. Track 2 intake capsules, output capsule & meshing gear drum pointers
  if (t2FnRef.value) {
    t2FnRef.value.setAttribute('transform', translateAlong(P, [phys.t2InX, 0, 0]));
  }
  if (t2ValRef.value) {
    t2ValRef.value.setAttribute('transform', translateAlong(P, [phys.t2InX, 0, 0]));
  }
  if (t2OutRef.value) {
    t2OutRef.value.setAttribute('transform', translateAlong(P, [phys.t2OutX, 0, 0]));
  }
  const ptrs = track2DrumPointers(phys.t2GearAngle);
  if (t2FarPtrRef.value) t2FarPtrRef.value.setAttribute('d', ptrs.far);
  if (t2NearPtrRef.value) t2NearPtrRef.value.setAttribute('d', ptrs.near);

  // 3. Track 3 Pierre Balance Beam (rebuild only when tilt/state changes perceptibly)
  const [lb, rb] = pierreState.value.lastBalanced;
  const beamKey = `${phys.beamTilt.toFixed(3)}|${lb}|${rb}|${isNothing.value}|${activeTrack.value === 'monad'}`;
  if (balanceBeamRef.value && beamKey !== lastBeamKey) {
    lastBeamKey = beamKey;
    balanceBeamRef.value.innerHTML = buildDynamicBalanceBeam(
      phys.beamTilt,
      lb,
      rb,
      isNothing.value,
      activeTrack.value === 'monad',
    );
  }

  // 4. Track 3 Diverter Gate & Relief Coil Spring
  const divKey = `${phys.gateOpen.toFixed(3)}|${isNothing.value}`;
  if (divKey !== lastDiverterKey) {
    lastDiverterKey = divKey;
    const div = buildDiverterMechanism(phys.gateOpen, isNothing.value);
    if (diverterBackRef.value) diverterBackRef.value.innerHTML = div.backSpring + div.rod;
    if (diverterFrontRef.value) diverterFrontRef.value.innerHTML = div.frontSpring + div.gate;
  }

  // 5. Track 3 Monad Capsule position (slides straight to OK dock or diverts into Nothing vent hopper)
  if (t3CapsuleRef.value) {
    t3CapsuleRef.value.setAttribute('transform', translateAlong(P, [phys.t3x, phys.t3y, phys.t3z]));
  }

  // 6. Imbalance Dial Gauge needle
  if (dialNeedleRef.value) {
    dialNeedleRef.value.setAttribute('d', imbalanceNeedlePath(phys.dialVal));
  }
}

function tick(now: number) {
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 1 / 30) : 1 / 60;
  lastTime = now;
  const expFollow = (cur: number, tgt: number, tau: number) =>
    prefersReduced ? tgt : cur + (tgt - cur) * (1 - Math.exp(-dt / tau));

  // Track 1 targets
  const wantT1X =
    fmapCycleTarget.value === 0 ? T1_X_START : fmapCycleTarget.value === 1 ? T1_X_PRESS : T1_X_END;
  phys.t1x = expFollow(phys.t1x, wantT1X, 0.22);
  const underPress = Math.abs(phys.t1x - T1_X_PRESS) < 16 && fmapHasVal.value && fmapCycleTarget.value === 1;
  const wantLidZ = underPress ? 9.5 : 0;
  phys.t1LidZ = expFollow(phys.t1LidZ, wantLidZ, 0.14);

  // Track 1 spring-damped stamp plunger
  const wantStampDz = underPress && fmapStamped.value ? -9.0 : 0;
  if (prefersReduced) {
    phys.t1StampDz = wantStampDz;
    phys.t1StampVel = 0;
  } else {
    const stiff = 260;
    const damp = 18;
    phys.t1StampVel += ((wantStampDz - phys.t1StampDz) * stiff - phys.t1StampVel * damp) * dt;
    phys.t1StampDz += phys.t1StampVel * dt;
  }

  // Track 2 targets & meshing gear rotation
  const wantT2In = appCycleTarget.value === 0 ? T2_X_START : T2_X_COUPLE - 20;
  const wantT2Out = appCycleTarget.value === 2 ? T2_X_END : T2_X_COUPLE + 24;
  phys.t2InX = expFollow(phys.t2InX, wantT2In, 0.24);
  phys.t2OutX = expFollow(phys.t2OutX, wantT2Out, 0.24);
  if (!prefersReduced && (activeTrack.value === 'applicative' || Math.abs(phys.t2InX - wantT2In) > 0.5)) {
    const speed = appCycleTarget.value === 1 ? 3.2 : 0.65;
    phys.t2GearAngle += dt * speed;
  }

  // Track 3 Pierre Balance Beam tilt (spring-damped pendulum)
  const [lb, rb] = pierreState.value.lastBalanced;
  const diff = rb - lb; // positive leans right down, negative leans left down
  let wantTilt = Math.max(-0.42, Math.min(0.42, diff * 0.095));
  if (pierreState.value.reason === 'banana') wantTilt = 0.44;
  else if (isNothing.value) wantTilt = diff >= 0 ? 0.44 : -0.44;

  if (prefersReduced) {
    phys.beamTilt = wantTilt;
    phys.beamVel = 0;
  } else {
    const stiff = 130;
    const damp = 11;
    phys.beamVel += ((wantTilt - phys.beamTilt) * stiff - phys.beamVel * damp) * dt;
    phys.beamTilt += phys.beamVel * dt;
  }

  // Track 3 Diverter gate & dial needle
  const wantGate = isNothing.value ? 1 : 0;
  phys.gateOpen = expFollow(phys.gateOpen, wantGate, 0.14);
  phys.dialVal = expFollow(phys.dialVal, currentImbalance.value, 0.18);

  // Track 3 Capsule routing: straight along main track OR diverted down bypass chute into Nothing hopper
  if (isNothing.value) {
    if (phys.t3x < T3_X_VALVE - 4 && !prefersReduced) {
      phys.t3x = expFollow(phys.t3x, T3_X_VALVE, 0.16);
      phys.t3y = expFollow(phys.t3y, T3_Y, 0.14);
    } else {
      phys.t3x = expFollow(phys.t3x, T3_BYPASS_HOPPER[0], 0.22);
      phys.t3y = expFollow(phys.t3y, T3_BYPASS_HOPPER[1], 0.22);
    }
    phys.t3z = expFollow(phys.t3z, 4.5, 0.2);
  } else {
    phys.t3x = expFollow(phys.t3x, T3_X_OK_END, 0.24);
    phys.t3y = expFollow(phys.t3y, T3_Y, 0.18);
    phys.t3z = expFollow(phys.t3z, 0, 0.18);
  }

  applyFrame();

  const stillMoving =
    activeTrack.value === 'applicative' ||
    Math.abs(phys.t1x - wantT1X) > 0.08 ||
    Math.abs(phys.t1LidZ - wantLidZ) > 0.05 ||
    Math.abs(phys.t1StampDz - wantStampDz) > 0.05 ||
    Math.abs(phys.t1StampVel) > 0.2 ||
    Math.abs(phys.t2InX - wantT2In) > 0.08 ||
    Math.abs(phys.t2OutX - wantT2Out) > 0.08 ||
    Math.abs(phys.beamTilt - wantTilt) > 0.002 ||
    Math.abs(phys.beamVel) > 0.005 ||
    Math.abs(phys.gateOpen - wantGate) > 0.003 ||
    Math.abs(phys.dialVal - currentImbalance.value) > 0.01 ||
    Math.abs(phys.t3x - (isNothing.value ? T3_BYPASS_HOPPER[0] : T3_X_OK_END)) > 0.12 ||
    Math.abs(phys.t3y - (isNothing.value ? T3_BYPASS_HOPPER[1] : T3_Y)) > 0.12;

  if (isVisible && stillMoving && !prefersReduced) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = 0;
  }
}

function wake() {
  if (prefersReduced) {
    // Immediate settled pose
    const wantT1X =
      fmapCycleTarget.value === 0 ? T1_X_START : fmapCycleTarget.value === 1 ? T1_X_PRESS : T1_X_END;
    phys.t1x = wantT1X;
    phys.t1LidZ = 0;
    phys.t1StampDz = 0;
    phys.t2InX = appCycleTarget.value === 0 ? T2_X_START : T2_X_COUPLE - 20;
    phys.t2OutX = appCycleTarget.value === 2 ? T2_X_END : T2_X_COUPLE + 24;
    const [lb, rb] = pierreState.value.lastBalanced;
    phys.beamTilt = isNothing.value ? 0.44 : Math.max(-0.42, Math.min(0.42, (rb - lb) * 0.095));
    phys.gateOpen = isNothing.value ? 1 : 0;
    phys.dialVal = currentImbalance.value;
    phys.t3x = isNothing.value ? T3_BYPASS_HOPPER[0] : T3_X_OK_END;
    phys.t3y = isNothing.value ? T3_BYPASS_HOPPER[1] : T3_Y;
    phys.t3z = isNothing.value ? 4.5 : 0;
    applyFrame();
    return;
  }
  if (!rafId && isVisible) {
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }
}

watch([activeTrack, pierreState, nestedMode, fmapHasVal, appHasFn, appHasVal], () => {
  lastBeamKey = '';
  wake();
});

onMounted(() => {
  prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (stageRef.value && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[entries.length - 1]?.isIntersecting ?? true;
        if (isVisible) wake();
      },
      { rootMargin: '120px 0px' },
    );
    observer.observe(stageRef.value);
  }
  applyFrame();
  wake();
});

onBeforeUnmount(() => {
  clearSeqTimer();
  if (rafId) cancelAnimationFrame(rafId);
  observer?.disconnect();
});
</script>

<template>
  <div class="iso anatomy-widget" :data-theme="isoTheme">
    <figure class="iso-figure">
      <div class="iso-plate">
        <div class="iso-plate-corners" aria-hidden="true">
          <span class="iso-plate-corner" data-corner="fig">Fig 03</span>
          <span class="iso-plate-corner" data-corner="title">CONTEXT ASSEMBLY LINE &amp; KLEISLI DIVERTER</span>
          <span class="iso-plate-corner" data-corner="hint">1/2/3 SWITCH TRACK · ←/→ LAND BIRDS · B BANANA · F NESTING</span>
          <span class="iso-plate-corner" data-corner="readout">{{ liveReadout }}</span>
        </div>

        <div
          ref="stageRef"
          class="iso-stage"
          tabindex="0"
          role="region"
          aria-label="Three-track Functor, Applicative and Monad mechanical bench"
          @keydown="onKeydown"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="iso-svg"
            :viewBox="`0 0 ${MONAD_WIDTH} ${MONAD_HEIGHT}`"
            role="img"
            aria-label="Isometric three-track mechanical context assembly bench demonstrating Functor fmap, Applicative meshing coupler, and Monad >>= Pierre tightrope balance diverter valve."
          >
            <!-- 1. Heavy Machined Bedplate & Feet -->
            <g v-html="basePlateSvg" />

            <!-- 2. BACK TRACK (Track 1: Functor fmap) -->
            <g v-html="track1BackSvg" />
            <g ref="t1CarriageRef" data-part="fmap-box" v-html="track1BoxSvg" />
            <g ref="t1LidRef" data-part="fmap-lid" v-html="track1LidSvg" />
            <path ref="t1SpringBackRef" class="iso-line" data-tone="lo" />
            <g ref="t1StampRef" data-part="fmap-stamp" v-html="track1StampSvg" />
            <path ref="t1SpringFrontRef" class="iso-line" data-tone="mid" />
            <g v-html="track1FrontSvg" />

            <!-- 3. MIDDLE TRACK (Track 2: Applicative <*>) -->
            <g v-html="track2BaseSvg" />
            <g ref="t2FnRef" data-part="app-fn" v-html="track2FnCapsuleSvg" />
            <g ref="t2ValRef" data-part="app-val" v-html="track2ValCapsuleSvg" />
            <g v-html="track2DrumsSvg" />
            <path ref="t2FarPtrRef" class="iso-line" data-tone="lit" data-free="start" style="stroke-width: 1" />
            <path ref="t2NearPtrRef" class="iso-line" data-tone="lit" data-free="start" style="stroke-width: 1" />
            <g ref="t2OutRef" data-part="app-out" v-html="track2OutCapsuleSvg" />

            <!-- 4. BALANCE BEAM STAND & DIAL GAUGE (between Track 2 and Track 3) -->
            <g v-html="balanceStandSvg" />
            <g ref="balanceBeamRef" data-part="balance-beam" />
            <g v-html="imbalanceDialSvg" />
            <path
              ref="dialNeedleRef"
              data-part="dial-needle"
              class="iso-line"
              :data-tone="isNothing ? 'red' : 'lit'"
              data-free="start"
              style="stroke-width: 1.15"
            />

            <!-- 5. FRONT TRACK (Track 3: Monad >>= Flattening Diverter & Bypass Chute) -->
            <g v-html="track3BaseSvg" />
            <g ref="diverterBackRef" />
            <g ref="t3CapsuleRef" data-part="monad-capsule" v-html="track3CapsuleSvg" />
            <g ref="diverterFrontRef" />
          </svg>
        </div>
      </div>

      <!-- Tactile Instrument Controls (docked cleanly below the framed plate) -->
      <div class="anatomy-controls">
          <div class="control-row">
            <div class="control-group" role="tablist" aria-label="Assembly tracks">
              <button
                type="button"
                class="inst-btn"
                :class="{ active: activeTrack === 'functor' }"
                @click="selectTrack('functor')"
              >
                Track 1 · Functor <code>fmap</code>
              </button>
              <button
                type="button"
                class="inst-btn"
                :class="{ active: activeTrack === 'applicative' }"
                @click="selectTrack('applicative')"
              >
                Track 2 · Applicative <code>&lt;*&gt;</code>
              </button>
              <button
                type="button"
                class="inst-btn"
                :class="{ active: activeTrack === 'monad' }"
                @click="selectTrack('monad')"
              >
                Track 3 · Monad <code>&gt;&gt;=</code> 走钢索
              </button>
            </div>

            <button type="button" class="inst-btn inst-btn-primary" @click="emitGhci">
              在 GHCi 中运行当前算式
            </button>
          </div>

          <!-- Context-sensitive track levers -->
          <div v-if="activeTrack === 'functor'" class="control-row sub-row">
            <button type="button" class="inst-btn" @click="toggleFmapInput">
              输入容器：<code>{{ fmapHasVal ? 'Just 5' : 'Nothing' }}</code>（切换）
            </button>
            <button type="button" class="inst-btn" @click="runFmapCycle">
              执行冲压 <code>fmap (+3)</code>
            </button>
            <span class="pipe-trace">
              结果：<code>{{ fmapHasVal ? (fmapStamped ? 'Just 8' : 'Just 5') : 'Nothing（空壳原样通过）' }}</code>
            </span>
          </div>

          <div v-else-if="activeTrack === 'applicative'" class="control-row sub-row">
            <button type="button" class="inst-btn" @click="appHasFn = !appHasFn; runApplicativeCycle()">
              函数轨：<code>{{ appHasFn ? 'Just (+3)' : 'Nothing' }}</code>
            </button>
            <button type="button" class="inst-btn" @click="appHasVal = !appHasVal; runApplicativeCycle()">
              数值轨：<code>{{ appHasVal ? 'Just 5' : 'Nothing' }}</code>
            </button>
            <button type="button" class="inst-btn" @click="runApplicativeCycle">
              啮合执行 <code>&lt;*&gt;</code>
            </button>
            <span class="pipe-trace">
              结果：<code>{{ appHasFn && appHasVal ? 'Just 8' : 'Nothing（任一轨为空即空转）' }}</code>
            </span>
          </div>

          <div v-else class="control-row sub-row">
            <button type="button" class="inst-btn" @click="addPierreStep('left')">
              左落鸟 <code>landLeft 2</code>
            </button>
            <button type="button" class="inst-btn" @click="addPierreStep('right')">
              右落鸟 <code>landRight 2</code>
            </button>
            <button type="button" class="inst-btn inst-btn-danger" @click="addPierreStep('banana')">
              踩香蕉皮 <code>banana</code>
            </button>
            <button
              type="button"
              class="inst-btn"
              :class="{ active: nestedMode }"
              @click="nestedMode = !nestedMode"
            >
              {{ nestedMode ? '当前: fmap 嵌套 Just (Just x)' : '当前: >>= 压平 Just x' }}
            </button>
            <button type="button" class="inst-btn" @click="resetPierre">重置</button>
          </div>

          <div v-if="activeTrack === 'monad'" class="chain-readout">
            <span class="chain-label">链式管道：</span>
            <code>return (0,0)</code>
            <template v-for="(step, idx) in pierreSteps" :key="idx">
              <span class="chain-op">&gt;&gt;=</span>
              <code
                :class="{
                  'step-failed': pierreState.failedAtStep === idx,
                  'step-bypassed': pierreState.failedAtStep !== null && idx > pierreState.failedAtStep,
                }"
              >
                {{ step.label }}
              </code>
            </template>
            <span class="chain-eq">⇒</span>
            <code :class="isNothing ? 'step-failed' : 'step-ok'">
              {{
                isNothing
                  ? 'Nothing (分流阀已泄压，后续 >>= 自动短路)'
                  : nestedMode
                    ? `Just (Just (${pierreState.pole![0]}, ${pierreState.pole![1]}))`
                    : `Just (${pierreState.pole![0]}, ${pierreState.pole![1]})`
              }}
            </code>
          </div>
      </div>

      <figcaption class="iso-legend">
        <span class="iso-keys">
          <span class="iso-key">
            <svg class="iso-swatch" data-mark="lit" viewBox="0 0 16 10" aria-hidden="true">
              <path d="M2 4.5 8 1.5 14 4.5 14 6 8 9 2 6Z" />
              <path class="iso-swatch-crease" d="M2 4.5 8 7.5 14 4.5" />
            </svg>
            当前激活工位与承载上下文的焦点胶囊
          </span>
          <span class="iso-key">
            <svg class="iso-swatch" data-mark="raised" viewBox="0 0 16 10" aria-hidden="true">
              <path d="M2 4.5 8 1.5 14 4.5 14 6 8 9 2 6Z" />
              <path class="iso-swatch-crease" d="M2 4.5 8 7.5 14 4.5" />
            </svg>
            三条精密导轨（Functor 冲压门架 / Applicative 齿轮耦合器 / Monad 走钢索分流阀）
          </span>
          <span class="iso-key">
            <svg class="iso-swatch" data-mark="red" viewBox="0 0 16 10" aria-hidden="true">
              <path d="M1.5 5h13" />
            </svg>
            |L−R| &gt; 3 或 banana 触发 Nothing 弹簧泄压旁路
          </span>
        </span>
        <span class="iso-caption">
          三轨上下文装配台把 Functor、Applicative 与 Monad 的结构差异具象为同一台机械仪器：
          后轨 <code>fmap</code> 仅掀盖冲压盒内载荷而不改动外壳；中轨 <code>&lt;*&gt;</code> 将函数筒与数值筒在双齿轮耦合器中同步啮合；
          前轨 <code>&gt;&gt;=</code> 配备 Pierre 平衡杆天平与弹簧泄压分流阀——既通过 <code>join . fmap</code> 剥离多余嵌套外壳，又在失衡或踩到香蕉皮时瞬间切入 <code>Nothing</code> 泄压槽，使后续步骤无须触发即可机械短路。
        </span>
      </figcaption>
    </figure>
  </div>
</template>

<style scoped>
.anatomy-widget {
  width: 100%;
}
.anatomy-widget .iso-figure {
  margin: 0;
}
.anatomy-widget .iso-plate {
  padding: 46px 20px 44px;
}
.iso-stage {
  outline: none;
}
.iso-stage:focus-visible {
  box-shadow: 0 0 0 1px var(--anatomy-hi);
}
.anatomy-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  background: var(--anatomy-card);
  box-shadow: 0 0 0 1px var(--anatomy-mid);
  border-top: 1px solid var(--anatomy-faint);
}
.control-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sub-row {
  justify-content: flex-start;
}
.control-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.inst-btn {
  appearance: none;
  background: var(--anatomy-face);
  color: var(--anatomy-text);
  border: 1px solid var(--anatomy-lo);
  padding: 5px 10px;
  font-family: var(--anatomy-mono);
  font-size: 11.5px;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
}
.inst-btn:hover {
  border-color: var(--anatomy-hi);
  color: var(--anatomy-strong);
}
.inst-btn.active {
  border-color: var(--anatomy-lit);
  color: var(--anatomy-lit);
  background: var(--anatomy-shade-3);
}
.inst-btn-primary {
  border-color: var(--anatomy-hi);
  color: var(--anatomy-strong);
  font-weight: 600;
}
.inst-btn-danger:hover {
  border-color: var(--anatomy-red);
  color: var(--anatomy-red);
}
.pipe-trace {
  font-family: var(--anatomy-mono);
  font-size: 11.5px;
  color: var(--anatomy-muted);
}
.chain-readout {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 6px 8px;
  background: var(--anatomy-shade-1);
  border: 1px solid var(--anatomy-faint);
  font-family: var(--anatomy-mono);
  font-size: 11.5px;
  color: var(--anatomy-text);
}
.chain-label {
  color: var(--anatomy-muted);
}
.chain-op,
.chain-eq {
  color: var(--anatomy-muted);
}
.step-ok {
  color: var(--anatomy-green);
}
.step-failed {
  color: var(--anatomy-red);
  font-weight: 600;
}
.step-bypassed {
  opacity: 0.45;
  text-decoration: line-through;
}
code {
  font-family: var(--anatomy-mono);
}
</style>
