import * as k from '../../lib/iso/iso-kit';
import type { Flat, Plan, Plane, Point3, Projection } from '../../lib/iso/iso-kit';

export type PipeTrack = 'functor' | 'applicative' | 'monad';

export interface PierreStep {
  kind: 'left' | 'right' | 'banana';
  delta?: number;
  label: string;
}

export interface PierreState {
  pole: [number, number] | null; // null => Nothing (fell!)
  lastBalanced: [number, number];
  failedAtStep: number | null;
  reason: 'ok' | 'imbalance' | 'banana';
  steps: PierreStep[];
}

export const MONAD_WIDTH = 660;
export const MONAD_HEIGHT = 400;

// Heavy machined bedplate
export const PLATE: Plan = { x: -166, y: -96, w: 332, d: 192, r: 9 };
export const PLATE_H = 12;
export const FOOT_H = 5;

// Track Y centrelines (far to near along Y under azimuth 43°)
export const T1_Y = -58; // Functor fmap track (back)
export const T2_Y = -4;  // Applicative <*> dual-rail track (middle)
export const T3_Y = 54;  // Monad >>= tightrope & diverter track (front)

// Key X stations
export const T1_X_START = -114;
export const T1_X_PRESS = -4;
export const T1_X_END = 104;

export const T2_X_START = -114;
export const T2_X_COUPLE = 10;
export const T2_X_END = 106;

export const T3_X_START = -116;
export const T3_X_VALVE = 10;
export const T3_X_OK_END = 102;
export const T3_BYPASS_HOPPER: Plane = [44, 78];

// Balance beam fulcrum (between Track 2 and Track 3)
export const BALANCE_PIVOT: Point3 = [-18, 28, 36];

// Imbalance dial gauge (front-right corner of Track 3)
export const DIAL_POS: Plane = [124, 30];
export const DIAL_R = 17;
export const DIAL_Z = 24;
export const DIAL_H = 8;
export const DIAL_TOP = DIAL_Z + DIAL_H;

// Projection fitted to entire apparatus including tall gantry & dial
export const P: Projection = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [T1_X_PRESS, T1_Y - 18, 76],
    [BALANCE_PIVOT[0], BALANCE_PIVOT[1], 62],
    [DIAL_POS[0] + DIAL_R + 6, DIAL_POS[1] + DIAL_R, DIAL_TOP + 6],
    [T3_BYPASS_HOPPER[0] + 18, T3_BYPASS_HOPPER[1] + 16, 22],
  ],
  MONAD_WIDTH,
  MONAD_HEIGHT,
  { pad: 24, azimuth: 43, elevation: 32 },
);

const at = (pt: Point3): Flat => k.iso(pt, P);
const S = (paths: k.SolidPaths, style?: k.SolidStyle) => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle) => k.lineSvg(d, style);
const D = (pts: Flat[], style?: { size?: number; tone?: k.Tone; pulse?: boolean }) => k.dotsSvg(pts, style);
const byDepth = (pts: Plane[]) => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/** Vertical helical coil spring split into back/front halves for true painter's order */
export function coilZ(
  cx: number,
  cy: number,
  zFrom: number,
  zTo: number,
  radius: number,
  turns: number,
  perTurn = 16,
): { back: string; front: string } {
  const count = Math.max(1, Math.round(turns * perTurn));
  const back: string[] = [];
  const front: string[] = [];
  let run: Flat[] = [];
  let near: boolean | null = null;
  for (let i = 0; i <= count; i++) {
    const share = i / count;
    const angle = share * turns * Math.PI * 2;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const z = zFrom + (zTo - zFrom) * share;
    const facing = k.depthOf([nx, ny, 0], P) > 0;
    const flat = at([cx + radius * nx, cy + radius * ny, z]);
    if (near === null) near = facing;
    if (facing !== near) {
      run.push(flat);
      (near ? front : back).push(k.pathOf(run));
      run = [flat];
      near = facing;
      continue;
    }
    run.push(flat);
  }
  if (run.length > 1) (near ? front : back).push(k.pathOf(run));
  return { back: back.join(''), front: front.join('') };
}

/** Pure functional model of Pierre's Tightrope Balance */
export function evaluatePierre(steps: PierreStep[]): PierreState {
  let pole: [number, number] | null = [0, 0];
  let lastBalanced: [number, number] = [0, 0];
  let failedAtStep: number | null = null;
  let reason: 'ok' | 'imbalance' | 'banana' = 'ok';

  steps.forEach((step, idx) => {
    if (pole === null) return; // Monad >>= short-circuit: Nothing >>= _ = Nothing
    if (step.kind === 'banana') {
      pole = null;
      failedAtStep = idx;
      reason = 'banana';
      return;
    }
    const [l, r] = pole;
    const next: [number, number] =
      step.kind === 'left' ? [l + (step.delta ?? 2), r] : [l, r + (step.delta ?? 2)];
    lastBalanced = next;
    if (Math.abs(next[0] - next[1]) > 3) {
      pole = null;
      failedAtStep = idx;
      reason = 'imbalance';
    } else {
      pole = next;
    }
  });

  return { pole, lastBalanced, failedAtStep, reason, steps };
}

/** Build the heavy machined baseplate, 4 flanged feet, grooves, ruler & engraved label plate */
export function buildBasePlate(): string {
  const out: string[] = [];
  // Soft ground halo
  out.push(`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`);
  // 4 flanged feet sorted back-to-front
  for (const [fx, fy] of byDepth(k.corners(PLATE, 24))) {
    out.push(S(k.cylinder(fx, fy, 7.5, -PLATE_H - FOOT_H, 1.8, P, 28), { tone: 'lo' }));
    out.push(S(k.cylinder(fx, fy, 5.6, -PLATE_H - FOOT_H + 1.8, FOOT_H - 1.8, P, 28), { tone: 'mid' }));
  }
  // Main cast-iron slab with bevel & side seam
  const seam = k.sideSeam(PLATE, -PLATE_H / 2, P, 8);
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: 'mid', inner: L(seam, { tone: 'faint' }) }));
  // Perimeter inset groove
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5.5), 0, P, 8), { tone: 'lo' }));
  // Track lane divider grooves (edge-to-edge inside perimeter groove)
  for (const gy of [-32, 24]) {
    out.push(L(k.lineOnTop([PLATE.x + 5.5, gy], [PLATE.x + PLATE.w - 5.5, gy], 0, P), { tone: 'faint' }));
  }
  // 4 corner socket screws with rings
  const screws = k.corners(PLATE, 11);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.3, 0, P, 16)).join(''), { tone: 'lo' }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5, tone: 'mid' }));

  // Front millimeter ruler strip with topTicks
  const strip: Plan = { x: -146, y: PLATE.y + PLATE.d - 14, w: 170, d: 6.5, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.7, P, 3), { tone: 'lo', crease: 'none' }));
  const ticks = k.topTicks(strip.x + 5, strip.x + strip.w - 5, 4, 5, strip.y + 0.6, 0.7, [2.0, 3.8], P, 'x');
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  out.push(D([at([strip.x + 2.5, strip.y + 3.2, 0.7]), at([strip.x + strip.w - 2.5, strip.y + 3.2, 0.7])], { size: 0.45 }));

  // Engraved brass/steel instrument nameplate (front-right corner)
  const nameplate: Plan = { x: 86, y: PLATE.y + PLATE.d - 22, w: 62, d: 14, r: 1.5 };
  out.push(S(k.slabOf(nameplate, 0, 0.9, P, 4), { tone: 'lo', crease: 'none' }));
  out.push(L(k.planOutline(k.insetPlan(nameplate, 1.5), 0.9, P, 3), { tone: 'faint' }));
  out.push(L(k.lineOnTop([nameplate.x + 6, nameplate.y + 4.5], [nameplate.x + 42, nameplate.y + 4.5], 0.9, P), { tone: 'lo', free: true }));
  out.push(L(k.lineOnTop([nameplate.x + 6, nameplate.y + 7.2], [nameplate.x + 52, nameplate.y + 7.2], 0.9, P), { tone: 'faint', free: true }));
  out.push(L(k.lineOnTop([nameplate.x + 6, nameplate.y + 9.8], [nameplate.x + 31, nameplate.y + 9.8], 0.9, P), { tone: 'faint', free: true }));
  out.push(D([at([nameplate.x + 3, nameplate.y + 7, 0.9]), at([nameplate.x + nameplate.w - 3, nameplate.y + 7, 0.9])], { size: 0.45 }));
  out.push(k.faceTextSvg(k.topMatrix([nameplate.x + 31, nameplate.y + 8.5], 0.95, P, 'x'), 'KLEISLI-03', { size: 2.3, tone: 'mid', anchor: 'middle' }));

  return out.join('');
}

/** Track 1 (Functor fmap) static rails, end stops & far gantry stanchion (drawn BEFORE carriage) */
export function buildTrack1Back(active: boolean): string {
  const out: string[] = [];
  const railTone: k.Tone = active ? 'hi' : 'mid';
  // Twin rails
  for (const ry of [T1_Y - 12, T1_Y + 8]) {
    out.push(S(k.slabOf({ x: -136, y: ry, w: 268, d: 4, r: 0.9 }, 0, 2.8, P, 3, 0.35), { tone: railTone }));
    out.push(D([-130, -68, 68, 126].map((x) => at([x, ry + 2, 2.8])), { size: 0.4 }));
  }
  // End stops
  for (const sx of [-141, 132]) {
    out.push(S(k.slabOf({ x: sx, y: T1_Y - 14, w: 5, d: 28, r: 1.1 }, 0, 6.2, P, 3, 0.4), { tone: 'mid' }));
    out.push(D([at([sx + 2.5, T1_Y - 9, 6.2]), at([sx + 2.5, T1_Y + 9, 6.2])], { size: 0.45 }));
  }
  // Track micro-tag
  out.push(k.faceTextSvg(k.topMatrix([-128, T1_Y - 18], 0.2, P, 'x'), 'FMAP', { size: 2.6, tone: active ? 'hi' : 'lo' }));

  // Far gantry stanchion (y = T1_Y - 18)
  const fx = T1_X_PRESS;
  const fy = T1_Y - 19;
  out.push(S(k.slabOf({ x: fx - 7, y: fy - 6, w: 14, d: 12, r: 2 }, 0, 5, P, 4, 0.5), { tone: 'mid' }));
  out.push(S(k.cylinder(fx, fy, 4.4, 5, 3, P, 24), { tone: 'mid' }));
  out.push(S(k.cylinder(fx, fy, 2.8, 8, 42, P, 24), { tone: 'mid', crease: 'none' }));
  out.push(L([22, 36].map((z) => k.sideArc(fx, fy, 2.8, z, P, 16)).join(''), { tone: 'faint' }));
  return out.join('');
}

/** Track 1 moving context-box carriage base + inner payload (built at x = 0, moved via translateAlong) */
export function buildTrack1Box(hasValue: boolean, valueText: string, active: boolean): string {
  const out: string[] = [];
  const basePlan: Plan = { x: -16, y: T1_Y - 14, w: 32, d: 28, r: 2.4 };
  out.push(`<path class="iso-halo" d="${k.haloOf(k.insetPlan(basePlan, 2), 2.8, 0.1, P)}" style="filter:blur(3.5px)"/>`);
  // Machined sled carriage with corner bushings
  out.push(S(k.slabOf(basePlan, 2.8, 3.6, P, 4, 0.4), { tone: 'mid' }));
  for (const [bx, by] of byDepth(k.corners(basePlan, 3))) {
    out.push(D([at([bx, by, 6.4])], { size: 0.4, tone: 'lo' }));
  }
  // Sealed Context Box lower walls (the Maybe shell!)
  const shell: Plan = { x: -12, y: T1_Y - 10, w: 24, d: 20, r: 2 };
  const seam = k.sideSeam(shell, 12, P, 4);
  out.push(
    S(k.slabOf(shell, 6.4, 11.5, P, 4, 0.6), {
      tone: active ? 'hi' : 'mid',
      lit: active && !hasValue,
      inner: L(seam, { tone: 'faint' }),
    }),
  );
  // Inner recessed cavity outline
  out.push(L(k.planOutline(k.insetPlan(shell, 2.4), 17.9, P, 4), { tone: 'lo' }));
  // Inner payload block (ONLY present for Just x; empty for Nothing!)
  if (hasValue) {
    const payload: Plan = { x: -7.5, y: T1_Y - 6, w: 15, d: 12, r: 1.4 };
    out.push(S(k.slabOf(payload, 15.5, 6.5, P, 4, 0.45), { tone: 'hi', lit: active, crease: 'lo' }));
    out.push(k.faceTextSvg(k.topMatrix([0, T1_Y + 0.8], 22.1, P, 'x'), valueText, { size: 3.1, tone: 'hi', anchor: 'middle' }));
  } else {
    out.push(k.faceTextSvg(k.topMatrix([0, T1_Y + 0.8], 18.0, P, 'x'), '∅', { size: 3.2, tone: 'lo', anchor: 'middle' }));
  }
  return out.join('');
}

/** Track 1 lifting context-box lid (moved vertically relative to carriage when under stamp!) */
export function buildTrack1Lid(active: boolean): string {
  const out: string[] = [];
  const lid: Plan = { x: -12.4, y: T1_Y - 10.4, w: 24.8, d: 20.8, r: 2 };
  out.push(S(k.slabOf(lid, 18.2, 3.0, P, 4, 0.5), { tone: active ? 'hi' : 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(lid, 2.2), 21.2, P, 4), { tone: 'faint' }));
  // Small top lift lug
  out.push(S(k.slabOf({ x: -3.2, y: T1_Y - 2, w: 6.4, d: 4, r: 0.8 }, 21.2, 2.2, P, 3), { tone: 'mid' }));
  out.push(D([at([-9.5, T1_Y - 7.5, 21.2]), at([9.5, T1_Y + 7.5, 21.2])], { size: 0.4 }));
  return out.join('');
}

/** Track 1 moving vertical stamp plunger (built at rest z = 0, translated down by dz) */
export function buildTrack1Stamp(active: boolean): string {
  const out: string[] = [];
  const sx = T1_X_PRESS;
  const sy = T1_Y;
  // Die plate
  out.push(S(k.cylinder(sx, sy, 6.2, 31, 3.2, P, 28, 0.4), { tone: 'hi', lit: active }));
  // Vertical piston rod
  out.push(S(k.cylinder(sx, sy, 2.1, 34.2, 16, P, 20), { tone: 'hi', crease: 'none', lit: active }));
  return out.join('');
}

/** Track 1 gantry overhead crossbeam, press housing, knurled regulator & near stanchion (drawn AFTER carriage) */
export function buildTrack1Front(active: boolean): string {
  const out: string[] = [];
  const gx = T1_X_PRESS;
  // Overhead gantry crossbeam spanning far to near stanchion
  const beam: Plan = { x: gx - 8, y: T1_Y - 23, w: 16, d: 46, r: 2.5 };
  out.push(S(k.slabOf(beam, 48, 7, P, 4, 0.6), { tone: 'mid' }));
  out.push(D([at([gx, T1_Y - 19, 55]), at([gx, T1_Y + 19, 55])], { size: 0.45 }));
  // Central pneumatic cylinder housing
  out.push(S(k.cylinder(gx, T1_Y, 6.8, 55, 11, P, 32, 0.5), { tone: active ? 'hi' : 'mid' }));
  out.push(L(k.sideArc(gx, T1_Y, 6.8, 60.5, P, 20), { tone: 'faint' }));
  // Knurled pressure knob on top of press
  out.push(S(k.cylinder(gx, T1_Y, 4.6, 66, 4.5, P, 28), { tone: 'mid' }));
  out.push(L(k.knurl(gx, T1_Y, 4.6, 66, 70.5, 26, P, 0.35), { tone: 'lo' }));
  out.push(k.faceTextSvg(k.topMatrix([gx, T1_Y + 0.8], 70.6, P, 'x'), '+3', { size: 2.6, tone: active ? 'hi' : 'mid', anchor: 'middle' }));

  // Near gantry stanchion (y = T1_Y + 19)
  const ny = T1_Y + 19;
  out.push(S(k.slabOf({ x: gx - 7, y: ny - 6, w: 14, d: 12, r: 2 }, 0, 5, P, 4, 0.5), { tone: 'mid' }));
  out.push(S(k.cylinder(gx, ny, 4.4, 5, 3, P, 24), { tone: 'mid' }));
  out.push(S(k.cylinder(gx, ny, 2.8, 8, 40, P, 24), { tone: 'mid', crease: 'none' }));
  out.push(L([22, 36].map((z) => k.sideArc(gx, ny, 2.8, z, P, 16)).join(''), { tone: 'faint' }));
  return out.join('');
}

/** Track 2 (Applicative <*>) dual intake rails, gearbox housing, & output rail (drawn BEFORE capsules) */
export function buildTrack2Base(active: boolean): string {
  const out: string[] = [];
  const railTone: k.Tone = active ? 'hi' : 'mid';
  // Far intake rail (function capsule rail: y = T2_Y - 12)
  out.push(S(k.slabOf({ x: -136, y: T2_Y - 15, w: 138, d: 3.4, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  out.push(S(k.slabOf({ x: -136, y: T2_Y - 6, w: 138, d: 3.4, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  // Near intake rail (value capsule rail: y = T2_Y + 10)
  out.push(S(k.slabOf({ x: -136, y: T2_Y + 5, w: 138, d: 3.4, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  out.push(S(k.slabOf({ x: -136, y: T2_Y + 14, w: 138, d: 3.4, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  // Left intake end stop
  out.push(S(k.slabOf({ x: -141, y: T2_Y - 16, w: 5, d: 35, r: 1.1 }, 0, 6.2, P, 3, 0.4), { tone: 'mid' }));
  out.push(D([at([-138.5, T2_Y - 11, 6.2]), at([-138.5, T2_Y + 13, 6.2])], { size: 0.45 }));

  // Output rail after coupler
  out.push(S(k.slabOf({ x: 30, y: T2_Y - 7, w: 102, d: 3.6, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  out.push(S(k.slabOf({ x: 30, y: T2_Y + 5, w: 102, d: 3.6, r: 0.8 }, 0, 2.6, P, 3, 0.3), { tone: railTone }));
  out.push(S(k.slabOf({ x: 132, y: T2_Y - 10, w: 5, d: 22, r: 1.1 }, 0, 6.2, P, 3, 0.4), { tone: 'mid' }));

  // Geared meshing coupler housing baseplate at x = T2_X_COUPLE
  const box: Plan = { x: T2_X_COUPLE - 14, y: T2_Y - 20, w: 34, d: 42, r: 3 };
  out.push(S(k.slabOf(box, 0, 8.5, P, 5, 0.6), { tone: 'mid', inner: L(k.sideSeam(box, 4.2, P, 5), { tone: 'faint' }) }));
  out.push(L(k.planOutline(k.insetPlan(box, 2.5), 8.5, P, 4), { tone: 'faint' }));
  out.push(D(k.corners(box, 4).map(([x, y]) => at([x, y, 8.5])), { size: 0.45 }));
  out.push(k.faceTextSvg(k.topMatrix([-128, T2_Y - 19], 0.2, P, 'x'), '<*>', { size: 2.6, tone: active ? 'hi' : 'lo' }));
  return out.join('');
}

/** Track 2 interlocking cylindrical gear drums (far drum + near drum) */
export function buildTrack2Drums(active: boolean): string {
  const out: string[] = [];
  const drums: Array<{ y: number; r: number }> = [
    { y: T2_Y - 8.5, r: 8.6 },
    { y: T2_Y + 9.2, r: 8.6 },
  ];
  for (const drum of drums) {
    out.push(S(k.cylinder(T2_X_COUPLE + 3, drum.y, drum.r, 8.5, 11, P, 36, 0.5), { tone: active ? 'hi' : 'mid', lit: active }));
    out.push(L(k.knurl(T2_X_COUPLE + 3, drum.y, drum.r, 9.2, 18.8, 32, P, 0.4), { tone: 'lo' }));
    out.push(L(k.ring(T2_X_COUPLE + 3, drum.y, drum.r - 2.2, 19.5, P, 32), { tone: 'lo' }));
    const rTicks = k.radialTicks(T2_X_COUPLE + 3, drum.y, drum.r - 2.6, 16, 4, 19.5, [1.2, 2.2], P);
    out.push(L(rTicks.minor, { tone: 'lo' }), L(rTicks.major, { tone: 'mid' }));
    out.push(S(k.cylinder(T2_X_COUPLE + 3, drum.y, 2.4, 19.5, 2.2, P, 20), { tone: 'mid' }));
  }
  return out.join('');
}

/** Dynamic pointer lines on the two meshing drums (rebuilt each animation frame) */
export function track2DrumPointers(angleRad: number): { far: string; near: string } {
  const cx = T2_X_COUPLE + 3;
  const r = 6.2;
  const fy = T2_Y - 8.5;
  const ny = T2_Y + 9.2;
  const far = k.lineOnTop(
    [cx - Math.cos(angleRad) * 2.2, fy - Math.sin(angleRad) * 2.2],
    [cx + Math.cos(angleRad) * r, fy + Math.sin(angleRad) * r],
    19.8,
    P,
  );
  // Counter-rotating meshing drum!
  const near = k.lineOnTop(
    [cx - Math.cos(-angleRad + Math.PI) * 2.2, ny - Math.sin(-angleRad + Math.PI) * 2.2],
    [cx + Math.cos(-angleRad + Math.PI) * r, ny + Math.sin(-angleRad + Math.PI) * r],
    19.8,
    P,
  );
  return { far, near };
}

/** Track 2 cylindrical capsule on mini-sled (function, value, or output) */
export function buildCapsuleSled(yCenter: number, label: string, present: boolean, active: boolean): string {
  const out: string[] = [];
  const sled: Plan = { x: -10, y: yCenter - 6.5, w: 20, d: 13, r: 1.8 };
  out.push(S(k.slabOf(sled, 2.6, 3.0, P, 4, 0.35), { tone: 'mid' }));
  if (present) {
    out.push(S(k.cylinder(0, yCenter, 5.4, 5.6, 10.5, P, 28, 0.45), { tone: 'hi', lit: active }));
    out.push(L(k.sideArc(0, yCenter, 5.4, 10.5, P, 18), { tone: 'faint' }));
    out.push(k.faceTextSvg(k.topMatrix([0, yCenter + 0.8], 16.2, P, 'x'), label, { size: 2.5, tone: 'hi', anchor: 'middle' }));
  } else {
    // Open empty ring cradle showing Nothing
    out.push(S(k.cylinder(0, yCenter, 5.4, 5.6, 2.6, P, 28), { tone: 'lo' }));
    out.push(L(k.ring(0, yCenter, 3.6, 8.2, P, 20), { tone: 'faint' }));
    out.push(k.faceTextSvg(k.topMatrix([0, yCenter + 0.8], 8.3, P, 'x'), '∅', { size: 2.6, tone: 'lo', anchor: 'middle' }));
  }
  return out.join('');
}

/** Pierre's Balance Fulcrum Pedestal + Tilt Arc Scale (static base) */
export function buildBalanceStand(active: boolean): string {
  const out: string[] = [];
  const [px, py, pz] = BALANCE_PIVOT;
  // Base flange & stepped column
  out.push(S(k.slabOf({ x: px - 12, y: py - 9, w: 24, d: 18, r: 2.4 }, 0, 5.5, P, 4, 0.5), { tone: 'mid' }));
  out.push(D(k.corners({ x: px - 12, y: py - 9, w: 24, d: 18, r: 2.4 }, 3.2).map(([x, y]) => at([x, y, 5.5])), { size: 0.4 }));
  out.push(S(k.cylinder(px, py, 5.4, 5.5, 4, P, 28), { tone: 'mid' }));
  out.push(S(k.cylinder(px, py, 3.1, 9.5, pz - 12.5, P, 24), { tone: 'mid', crease: 'none' }));
  out.push(L([18, 26].map((z) => k.sideArc(px, py, 3.1, z, P, 16)).join(''), { tone: 'faint' }));
  // Pivot yoke head
  out.push(S(k.slabOf({ x: px - 5.5, y: py - 4.5, w: 11, d: 9, r: 2 }, pz - 3, 6.5, P, 4, 0.4), { tone: active ? 'hi' : 'mid' }));
  // Calibrated balance zero-reference scale behind beam
  out.push(S(k.slabOf({ x: px - 18, y: py - 7, w: 36, d: 2.6, r: 0.7 }, pz + 6, 4.5, P, 3), { tone: 'lo' }));
  const bTicks = k.sideTicks(px - 14, px + 14, 4, 2, py - 4.4, pz + 10.5, [1.5, 2.8], P, 'x');
  out.push(L(bTicks.minor, { tone: 'lo' }), L(bTicks.major, { tone: 'mid' }));
  return out.join('');
}

/** Dynamic Pierre Balance Beam + Bird Weight Discs (rebuilt smoothly per frame with tilt angle!) */
export function buildDynamicBalanceBeam(tiltRad: number, leftBirds: number, rightBirds: number, fallen: boolean, active: boolean): string {
  const out: string[] = [];
  const [px, py, pz] = BALANCE_PIVOT;
  const halfLen = 28;
  const dx = Math.cos(tiltRad) * halfLen;
  const dz = Math.sin(tiltRad) * halfLen;

  const leftTip: Point3 = [px - dx, py, pz + dz];
  const rightTip: Point3 = [px + dx, py, pz - dz];

  // Beam upper & lower edge chords to give real machined bar thickness
  const topLeft: Point3 = [leftTip[0], py, leftTip[2] + 2.4];
  const topRight: Point3 = [rightTip[0], py, rightTip[2] + 2.4];
  const botLeft: Point3 = [leftTip[0], py, leftTip[2] - 1.8];
  const botRight: Point3 = [rightTip[0], py, rightTip[2] - 1.8];
  const beamPoly = k.pathOf([at(topLeft), at(topRight), at(botRight), at(botLeft)], true);

  out.push(`<path class="iso-fill" d="${beamPoly}"/>`);
  out.push(`<path class="iso-shade" data-shade="${fallen ? '0' : '2'}" d="${beamPoly}"/>`);
  out.push(L(beamPoly, { tone: fallen ? 'red' : active ? 'lit' : 'hi' }));

  // Vertical balance pointer needle rising from pivot perpendicular to beam
  const needleTip: Point3 = [px + Math.sin(tiltRad) * 14, py, pz + Math.cos(tiltRad) * 14];
  out.push(L(k.segment([px, py, pz + 1.5], needleTip, P), { tone: fallen ? 'red' : 'lit', free: 'end' }));

  // Pivot pin dot
  out.push(S(k.cylinder(px, py, 2.2, pz - 1, 3.2, P, 16), { tone: 'hi' }));

  // Hanging bird-weight pans at leftTip and rightTip
  const drawPan = (tip: Point3, count: number) => {
    const panZ = tip[2] - 10;
    // Suspension hanger rod
    out.push(L(k.segment(tip, [tip[0], tip[1], panZ + 2], P), { tone: 'mid' }));
    // Pan saucer disc
    out.push(S(k.cylinder(tip[0], tip[1], 7.2, panZ, 2.0, P, 24, 0.3), { tone: active ? 'hi' : 'mid' }));
    // Stacked machined brass weight discs representing birds (up to 6 visible discs)
    const shown = Math.min(count, 6);
    for (let i = 0; i < shown; i++) {
      out.push(
        S(k.cylinder(tip[0], tip[1], 4.8 - i * 0.25, panZ + 2.0 + i * 2.4, 2.2, P, 20, 0.25), {
          tone: 'hi',
          lit: active && !fallen,
        }),
      );
    }
  };
  drawPan(leftTip, leftBirds);
  drawPan(rightTip, rightBirds);

  return out.join('');
}

/** Track 3 (Monad >>=) rails, diverter manifold, bypass chute & Nothing relief hopper */
export function buildTrack3Base(active: boolean, bypassed: boolean): string {
  const out: string[] = [];
  const railTone: k.Tone = active ? 'hi' : 'mid';

  // Intake twin rails (x: -136 .. 2)
  for (const ry of [T3_Y - 10, T3_Y + 6]) {
    out.push(S(k.slabOf({ x: -136, y: ry, w: 138, d: 3.8, r: 0.9 }, 0, 2.8, P, 3, 0.35), { tone: railTone }));
    out.push(D([-130, -70, -10].map((x) => at([x, ry + 1.9, 2.8])), { size: 0.4 }));
  }
  // Intake end stop
  out.push(S(k.slabOf({ x: -141, y: T3_Y - 12, w: 5, d: 24, r: 1.1 }, 0, 6.2, P, 3, 0.4), { tone: 'mid' }));

  // Normal OK output rails (x: 22 .. 124)
  for (const ry of [T3_Y - 10, T3_Y + 6]) {
    out.push(S(k.slabOf({ x: 22, y: ry, w: 102, d: 3.8, r: 0.9 }, 0, 2.8, P, 3, 0.35), { tone: !bypassed && active ? 'hi' : 'mid' }));
  }
  out.push(S(k.slabOf({ x: 124, y: T3_Y - 12, w: 5, d: 24, r: 1.1 }, 0, 6.2, P, 3, 0.4), { tone: 'mid' }));

  // Diverter Valve Manifold Floor Plate
  const valvePad: Plan = { x: 0, y: T3_Y - 14, w: 24, d: 28, r: 2.5 };
  out.push(S(k.slabOf(valvePad, 0, 2.2, P, 4, 0.35), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(valvePad, 2), 2.2, P, 4), { tone: 'faint' }));

  // Nothing Pressure-Relief Bypass Chute (angled floor trough leading to hopper)
  const chuteRing: Plane[] = [
    [6, T3_Y + 10],
    [22, T3_Y + 10],
    [T3_BYPASS_HOPPER[0] + 10, T3_BYPASS_HOPPER[1] - 4],
    [T3_BYPASS_HOPPER[0] - 8, T3_BYPASS_HOPPER[1] - 4],
  ];
  out.push(S(k.extrude(chuteRing, 0, 2.2, P, { convex: true }), { tone: bypassed ? 'hi' : 'lo' }));

  // Cylindrical Nothing Relief Vent Hopper at front
  const [hx, hy] = T3_BYPASS_HOPPER;
  out.push(S(k.cylinder(hx, hy, 14, 0, 11.5, P, 36, 0.6), { tone: bypassed ? 'hi' : 'mid', lit: bypassed && active }));
  out.push(L(k.sideArc(hx, hy, 14, 5.5, P, 24), { tone: 'faint' }));
  out.push(L(k.ring(hx, hy, 10.6, 11.5, P, 32), { tone: bypassed ? 'red' : 'lo' }));
  out.push(L(k.ring(hx, hy, 7.2, 11.5, P, 24), { tone: 'faint' }));
  out.push(k.faceTextSvg(k.topMatrix([hx, hy + 1.2], 11.6, P, 'x'), 'NOTHING', { size: 2.3, tone: bypassed ? 'hi' : 'lo', anchor: 'middle' }));

  // Spring anchor post beside valve (for relief bypass coil spring)
  out.push(S(k.slabOf({ x: -16, y: T3_Y + 14, w: 7, d: 8, r: 1.4 }, 0, 12, P, 3, 0.4), { tone: 'mid' }));
  out.push(D([at([-12.5, T3_Y + 18, 12])], { size: 0.45 }));

  out.push(k.faceTextSvg(k.topMatrix([-128, T3_Y - 15], 0.2, P, 'x'), '>>= BIND', { size: 2.6, tone: active ? 'hi' : 'lo' }));
  return out.join('');
}

/** Dynamic spring-loaded Diverter Gate Vane + Horizontal Return Coil Spring */
export function buildDiverterMechanism(gateOpen: number, bypassed: boolean): { backSpring: string; rod: string; frontSpring: string; gate: string } {
  // gateOpen: 0 = straight through (Just), 1 = angled across main line diverting to bypass chute (Nothing)
  const rodEnd = -9 + (1 - gateOpen) * 14;
  const springY = T3_Y + 18;
  const springZ = 8;
  const c = k.coil(-9, rodEnd, [springY, springZ], 2.8, 5.5, 'x', P, 14);

  const rod = S(k.slabOf({ x: -10, y: springY - 1.1, w: 18, d: 2.2, r: 0.9 }, springZ - 1.1, 2.2, P, 2), { tone: 'mid', crease: 'none' });

  // Pivoting diverter blade rooted at [18, T3_Y - 11] swinging across track
  const pivotX = 18;
  const pivotY = T3_Y - 11;
  const angle = -0.15 + gateOpen * 0.92; // radians from -x toward +y
  const len = 21;
  const thick = 2.6;
  const ux = -Math.cos(angle);
  const uy = Math.sin(angle);
  const nx = -uy * (thick / 2);
  const ny = ux * (thick / 2);
  const bladeRing: Plane[] = [
    [pivotX + nx, pivotY + ny],
    [pivotX + ux * len + nx, pivotY + uy * len + ny],
    [pivotX + ux * len - nx, pivotY + uy * len - ny],
    [pivotX - nx, pivotY - ny],
  ];
  const gate =
    S(k.extrude(bladeRing, 2.4, 11, P, { convex: true }), { tone: bypassed ? 'hi' : 'mid', lit: bypassed }) +
    S(k.cylinder(pivotX, pivotY, 3.0, 2.4, 12.6, P, 20), { tone: 'hi' });

  return {
    backSpring: L(c.back, { tone: 'lo' }),
    rod,
    frontSpring: L(c.front, { tone: bypassed ? 'red' : 'mid' }),
    gate,
  };
}

/** Track 3 Monad Capsule (supports toggling fmap double-box nesting vs >>= single-box flattening!) */
export function buildTrack3Capsule(label: string, nestedDoubleBox: boolean, isNothing: boolean, active: boolean): string {
  const out: string[] = [];
  const sled: Plan = { x: -14, y: -11, w: 28, d: 22, r: 2.4 };
  out.push(`<path class="iso-halo" d="${k.haloOf(k.insetPlan(sled, 2), 2.8, 0.1, P)}" style="filter:blur(3.5px)"/>`);
  out.push(S(k.slabOf(sled, 2.8, 3.2, P, 4, 0.35), { tone: 'mid' }));

  // Outer redundant box when demonstrating fmap double-wrapping Just (Just x)
  if (nestedDoubleBox && !isNothing) {
    const outerBox: Plan = { x: -13, y: -10, w: 26, d: 20, r: 2.2 };
    out.push(S(k.slabOf(outerBox, 6.0, 14.5, P, 4, 0.55), { tone: 'mid', inner: L(k.sideSeam(outerBox, 13, P, 4), { tone: 'faint' }) }));
    out.push(L(k.planOutline(k.insetPlan(outerBox, 2.2), 20.5, P, 4), { tone: 'lo' }));
  }

  // Primary Maybe capsule
  const innerBox: Plan = nestedDoubleBox && !isNothing
    ? { x: -8.5, y: -6.5, w: 17, d: 13, r: 1.5 }
    : { x: -10.5, y: -8, w: 21, d: 16, r: 1.8 };
  const baseZ = nestedDoubleBox && !isNothing ? 16.5 : 6.0;
  const h = nestedDoubleBox && !isNothing ? 8.5 : 12.5;
  out.push(
    S(k.slabOf(innerBox, baseZ, h, P, 4, 0.5), {
      tone: 'hi',
      lit: active && !isNothing,
      crease: 'lo',
    }),
  );
  out.push(
    k.faceTextSvg(k.topMatrix([0, 0.8], baseZ + h + 0.15, P, 'x'), label, {
      size: nestedDoubleBox ? 2.2 : 2.7,
      tone: isNothing ? 'lo' : 'hi',
      anchor: 'middle',
    }),
  );
  return out.join('');
}

/** Machined Imbalance Dial Gauge on Track 3 (0..4+ imbalance scale) */
export function buildImbalanceDial(): string {
  const out: string[] = [];
  const [x, y] = DIAL_POS;
  // Support column
  out.push(S(k.cylinder(x, y, 5.2, 0, 4, P, 24), { tone: 'mid' }));
  out.push(S(k.cylinder(x, y, 2.8, 4, DIAL_Z - 4, P, 20), { tone: 'mid', crease: 'none' }));
  out.push(L(k.sideArc(x, y, 2.8, 14, P, 14), { tone: 'faint' }));
  // Dial puck
  out.push(S(k.cylinder(x, y, DIAL_R, DIAL_Z, DIAL_H, P, 56, 0.7), { tone: 'hi', crease: 'lo' }));
  out.push(L(k.knurl(x, y, DIAL_R, DIAL_TOP - 3.0, DIAL_TOP, 72, P, 0.3), { tone: 'lo' }));
  out.push(L(k.sideArc(x, y, DIAL_R, DIAL_TOP - 3.0, P, 36), { tone: 'faint' }));
  out.push(L(k.ring(x, y, DIAL_R - 2.0, DIAL_TOP, P, 56), { tone: 'lo' }));
  // Radial ticks (-120° to +120° span)
  const ticks = k.radialTicks(x, y, DIAL_R - 2.6, 24, 6, DIAL_TOP, [1.2, 2.6], P, -Math.PI * 0.75, Math.PI * 1.5);
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  // Side crown
  out.push(S(k.slabOf({ x: x + DIAL_R - 1, y: y - 2.2, w: 4.2, d: 4.4, r: 1.0 }, DIAL_Z + 1.8, 4.4, P, 3), { tone: 'mid' }));
  out.push(L(k.ring(x, y, 1.5, DIAL_TOP, P, 16), { tone: 'mid' }));
  out.push(k.faceTextSvg(k.topMatrix([x, y + 7.5], DIAL_TOP, P, 'x'), '|L-R|', { size: 2.2, tone: 'lo', anchor: 'middle' }));
  return out.join('');
}

/** Recomputable needle path for the Imbalance Dial Gauge (diff 0..4) */
export function imbalanceNeedlePath(imbalance: number): string {
  const clamped = Math.max(0, Math.min(4.2, imbalance));
  const angle = -Math.PI * 0.75 + (clamped / 4.2) * Math.PI * 1.5;
  const [x, y] = DIAL_POS;
  const sx = Math.sin(angle);
  const sy = -Math.cos(angle);
  return k.lineOnTop(
    [x - sx * 3.0, y - sy * 3.0],
    [x + sx * (DIAL_R - 3.6), y + sy * (DIAL_R - 3.6)],
    DIAL_TOP + 0.25,
    P,
  );
}

/** Generate valid, runnable GHCi code matching the exact active track & current state */
export function buildMonadGhciSnippet(
  track: PipeTrack,
  fmapHasVal: boolean,
  appHasFn: boolean,
  appHasVal: boolean,
  pierre: PierreState,
  nestedMode: boolean,
): { code: string; label: string } {
  if (track === 'functor') {
    const input = fmapHasVal ? 'Just 5' : 'Nothing';
    return {
      label: `Functor fmap (+3) (${input})`,
      code: [
        `-- Track 1: Functor fmap lifts (+3) into Maybe without altering the box`,
        `(fmap (+3) (${input}), (+3) <$> (${input}))`,
      ].join('\n'),
    };
  }
  if (track === 'applicative') {
    const fnStr = appHasFn ? 'Just (+3)' : 'Nothing';
    const valStr = appHasVal ? 'Just 5' : 'Nothing';
    return {
      label: `Applicative (${fnStr}) <*> (${valStr})`,
      code: [
        `-- Track 2: Applicative <*> meshes a wrapped function with a wrapped value`,
        `(${fnStr}) <*> (${valStr})`,
      ].join('\n'),
    };
  }
  const chain = pierre.steps.length
    ? pierre.steps
        .map((s) => (s.kind === 'banana' ? 'banana' : s.kind === 'left' ? `landLeft ${s.delta ?? 2}` : `landRight ${s.delta ?? 2}`))
        .join(' >>= ')
    : 'landLeft 2 >>= landRight 2';

  const compareLine = nestedMode
    ? `-- fmap nests Maybe (Maybe Pole) whereas (>>=) flattens via join . fmap:\n(fmap (landLeft 2) (Just (0, 0)), Just (0, 0) >>= landLeft 2)`
    : `-- >>= flattens each step and short-circuits on Nothing:\nreturn (0, 0) >>= ${chain}`;

  return {
    label: `Monad >>= Pierre (${pierre.pole ? `Just (${pierre.pole[0]},${pierre.pole[1]})` : 'Nothing'})`,
    code: [
      `type Birds = Int`,
      `type Pole = (Birds, Birds)`,
      `landLeft :: Birds -> Pole -> Maybe Pole`,
      `landLeft n (l, r) | abs ((l + n) - r) < 4 = Just (l + n, r) | otherwise = Nothing`,
      `landRight :: Birds -> Pole -> Maybe Pole`,
      `landRight n (l, r) | abs (l - (r + n)) < 4 = Just (l, r + n) | otherwise = Nothing`,
      `banana :: Pole -> Maybe Pole`,
      `banana _ = Nothing`,
      compareLine,
    ].join('\n'),
  };
}
