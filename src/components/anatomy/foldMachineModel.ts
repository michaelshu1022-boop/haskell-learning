import * as k from '../../lib/iso/iso-kit';
import type { Flat, Plan, Plane, Point3, Projection } from '../../lib/iso/iso-kit';

export type FoldMode = 'foldl' | 'foldl-strict' | 'foldr';
export type FoldOp = '-' | ':' | '&&';

export const FOLD_WIDTH = 660;
export const FOLD_HEIGHT = 400;

export const PLATE: Plan = { x: -168, y: -94, w: 336, d: 188, r: 9 };
export const PLATE_H = 12;
export const FOOT_H = 5;

// Top calibrated slug rail
export const RAIL_Y_BACK = -56;
export const RAIL_Y_FRONT = -24;
export const SLUG_XS = [-102, -46, 10, 66] as const;

// Reversible drive carriage press frame
export const CARRIAGE_Y = -40;
export const PRESS_Z_BASE = 18;
export const PRESS_H = 68;

// Operator Cam Wheel (front-left)
export const CAM_POS: Plane = [-116, 40];
export const CAM_R = 23;
export const CAM_H = 22;

// Short-Circuit Bypass Gate (front-center-right)
export const GATE_POS: Plane = [18, 36];

// Result & Pressure Dial Gauge (front-right)
export const DIAL_POS: Plane = [118, 42];
export const DIAL_R = 20;
export const DIAL_Z = 20;
export const DIAL_H = 8;
export const DIAL_TOP = DIAL_Z + DIAL_H;

export const P: Projection = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [SLUG_XS[0] - 28, RAIL_Y_BACK - 16, PRESS_Z_BASE + PRESS_H + 18],
    [SLUG_XS[3] + 34, RAIL_Y_BACK - 16, PRESS_Z_BASE + PRESS_H + 18],
    [DIAL_POS[0] + DIAL_R + 8, DIAL_POS[1] + DIAL_R + 8, DIAL_TOP + 8],
  ],
  FOLD_WIDTH,
  FOLD_HEIGHT,
  { pad: 22, azimuth: 43, elevation: 31 },
);

const at = (pt: Point3): Flat => k.iso(pt, P);
const S = (paths: k.SolidPaths, style?: k.SolidStyle) => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle) => k.lineSvg(d, style);
const D = (pts: Flat[], style?: { size?: number; tone?: k.Tone; pulse?: boolean }) =>
  k.dotsSvg(pts, style);
const byDepth = (pts: Plane[]) =>
  [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

export function coilZ(
  cx: number,
  cy: number,
  zFrom: number,
  zTo: number,
  radius: number,
  turns: number,
  perTurn = 14,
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

export interface FoldStepSnapshot {
  step: number;
  maxSteps: number;
  slugs: string[];
  activeIndex: number; // 0..3 or -1
  consumedMask: boolean[];
  skippedMask: boolean[];
  shortCircuited: boolean;
  thunkDepth: number; // 0..4
  expression: string;
  readout: string;
  resultText: string;
  ghciCode: string;
  ghciLabel: string;
}

export function getSlugsForOp(op: FoldOp): string[] {
  if (op === '&&') return ['True', 'False', 'True', 'True'];
  return ['1', '2', '3', '4'];
}

export function evaluateFoldStep(mode: FoldMode, op: FoldOp, rawStep: number): FoldStepSnapshot {
  const slugs = getSlugsForOp(op);
  const maxSteps = mode === 'foldr' && op === '&&' ? 2 : 4;
  const step = Math.max(0, Math.min(maxSteps, rawStep));

  const consumedMask = [false, false, false, false];
  const skippedMask = [false, false, false, false];
  let activeIndex = -1;
  let shortCircuited = false;
  let thunkDepth = 0;
  let expression = '';
  let resultText = '';
  let ghciCode = '';
  let ghciLabel = '';

  if (op === '-') {
    const nums = [1, 2, 3, 4];
    if (mode === 'foldl') {
      ghciCode = 'foldl (-) 0 [1, 2, 3, 4]';
      ghciLabel = '惰性左折叠 foldl (-) 0 [1..4]';
      let expr = '0';
      for (let i = 0; i < step; i++) {
        consumedMask[i] = true;
        expr = `(${expr} - ${nums[i]})`;
      }
      activeIndex = step > 0 ? step - 1 : 0;
      thunkDepth = step;
      resultText = step === 4 ? '-10' : `${step} Thunks`;
      expression =
        step === 0
          ? 'foldl (-) 0 [1,2,3,4]  — 初始累加器 z = 0（左结合待展开）'
          : step < 4
            ? `展开 Thunk 链：${expr}  （剩余 [${nums.slice(step).join(',')}]）`
            : `((((0 - 1) - 2) - 3) - 4)  ==>  -10`;
    } else if (mode === 'foldl-strict') {
      ghciCode = "foldl' (-) 0 [1, 2, 3, 4]";
      ghciLabel = "严格左折叠 foldl' (-) 0 [1..4]";
      let acc = 0;
      for (let i = 0; i < step; i++) {
        consumedMask[i] = true;
        acc = acc - nums[i];
      }
      activeIndex = step > 0 ? step - 1 : 0;
      thunkDepth = step > 0 ? 1 : 0;
      resultText = String(acc);
      expression =
        step === 0
          ? "foldl' (-) 0 [1,2,3,4]  — WHNF acc = 0"
          : `seq 立即压实：acc' = ${acc}  （剩余 [${nums.slice(step).join(',')}]，恒定 O(1) 堆）`;
    } else {
      // foldr (-) 0 [1,2,3,4] = 1 - (2 - (3 - (4 - 0))) = -2
      ghciCode = 'foldr (-) 0 [1, 2, 3, 4]';
      ghciLabel = '右折叠 foldr (-) 0 [1..4]';
      for (let i = 0; i < step; i++) {
        consumedMask[i] = true;
      }
      activeIndex = step > 0 ? step - 1 : 0;
      thunkDepth = step;
      const stages = [
        'foldr (-) 0 [1,2,3,4]  — 将 (:) 替换为 (-)、[] 替换为 0',
        '1 - (foldr (-) 0 [2,3,4])',
        '1 - (2 - (foldr (-) 0 [3,4]))',
        '1 - (2 - (3 - (foldr (-) 0 [4])))',
        '1 - (2 - (3 - (4 - 0)))  ==>  -2',
      ];
      expression = stages[step];
      resultText = step === 4 ? '-2' : `右展开 ${step}/4`;
    }
  } else if (op === ':') {
    if (mode === 'foldr') {
      ghciCode = 'foldr (:) [] [1, 2, 3, 4]';
      ghciLabel = '右折叠流式构造 foldr (:) [] [1..4]';
      for (let i = 0; i < step; i++) consumedMask[i] = true;
      activeIndex = step > 0 ? step - 1 : 0;
      shortCircuited = step > 0; // produces outer constructor immediately without forcing tail
      thunkDepth = 1;
      const out = slugs.slice(0, step);
      expression =
        step === 0
          ? 'foldr (:) [] [1,2,3,4]  — 外层构造子可立即按需吐出'
          : step < 4
            ? `${out.join(' : ')} : <惰性尾流>  （支持无限列表 [1..]！）`
            : '1 : (2 : (3 : (4 : [])))  ==>  [1,2,3,4]';
      resultText = `[${out.join(',')}${step < 4 ? '..' : ''}]`;
    } else {
      // foldl / foldl' (flip (:)) [] [1,2,3,4] reverses list!
      const fnName = mode === 'foldl-strict' ? "foldl'" : 'foldl';
      ghciCode = `${fnName} (flip (:)) [] [1, 2, 3, 4]`;
      ghciLabel = `${fnName} (flip (:)) [] [1..4] 反转列表`;
      for (let i = 0; i < step; i++) consumedMask[i] = true;
      activeIndex = step > 0 ? step - 1 : 0;
      thunkDepth = mode === 'foldl-strict' ? (step > 0 ? 1 : 0) : step;
      const rev = slugs.slice(0, step).reverse();
      expression =
        step === 0
          ? `${fnName} (flip (:)) [] [1,2,3,4]  — 从左压栈构造反序列表`
          : `累加列表：[${rev.join(', ')}]  （必须扫完整个列表才能输出首个元素，无法用于无限流）`;
      resultText = `[${rev.join(',')}]`;
    }
  } else {
    // op === '&&' with [True, False, True, True]
    if (mode === 'foldr') {
      ghciCode = 'foldr (&&) True [True, False, True, True]';
      ghciLabel = '右折叠短路求值 foldr (&&) True [True, False, True, True]';
      if (step >= 1) consumedMask[0] = true;
      if (step >= 2) {
        consumedMask[1] = true;
        skippedMask[2] = true;
        skippedMask[3] = true;
        shortCircuited = true;
      }
      activeIndex = step === 0 ? 0 : step === 1 ? 0 : 1;
      thunkDepth = step === 2 ? 0 : step;
      const stages = [
        'foldr (&&) True [True, False, True, True]  — 检查首元素',
        'True && (foldr (&&) True [False, True, True])  — 需继续拉取第二项',
        'False && <未触碰的剩余列表>  ==>  False  （短路阀门弹开！后两项完全不求值）',
      ];
      expression = stages[step];
      resultText = step === 2 ? 'False (短路!)' : '求值中…';
    } else {
      const fnName = mode === 'foldl-strict' ? "foldl'" : 'foldl';
      ghciCode = `${fnName} (&&) True [True, False, True, True]`;
      ghciLabel = `${fnName} (&&) True 无法短路需全量遍历`;
      for (let i = 0; i < step; i++) consumedMask[i] = true;
      activeIndex = step > 0 ? step - 1 : 0;
      thunkDepth = mode === 'foldl-strict' ? (step > 0 ? 1 : 0) : step;
      const bools = [true, false, true, true];
      let acc = true;
      for (let i = 0; i < step; i++) acc = acc && bools[i];
      expression =
        step === 0
          ? `${fnName} (&&) True [True, False, True, True]  — 左折叠必须遍历至末尾`
          : step < 4
            ? `已扫 ${step}/4 项（当前 acc = ${acc ? 'True' : 'False'}），仍无法短路跳过后续元素`
            : `全部 4 项遍历完毕 ==> False （相比 foldr 多做了 2 步无用扫描）`;
      resultText = step === 4 ? 'False (全扫)' : acc ? 'True' : 'False';
    }
  }

  const modeLabel = mode === 'foldl-strict' ? "FOLDL'" : mode.toUpperCase();
  const readout = `${modeLabel} (${op}) · STEP ${step}/${maxSteps} · ${resultText}`;

  return {
    step,
    maxSteps,
    slugs,
    activeIndex,
    consumedMask,
    skippedMask,
    shortCircuited,
    thunkDepth,
    expression,
    readout,
    resultText,
    ghciCode,
    ghciLabel,
  };
}

/** Heavy machined baseplate, feet, grooves, corner screws, feed ruler & nameplate */
export function buildFoldBasePlate(): string {
  const parts: string[] = [];

  const footCenters = byDepth(k.corners(PLATE, 18));
  for (const [fx, fy] of footCenters) {
    parts.push(
      S(k.cylinder(fx, fy, 9, -PLATE_H - FOOT_H, FOOT_H, P, 24, 0.5), {
        tone: 'lo',
        halo: true,
      }),
    );
  }

  const seam = L(k.sideSeam(PLATE, -PLATE_H * 0.5, P), { tone: 'faint' });
  parts.push(
    S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 10, 1.0), {
      tone: 'mid',
      crease: 'lo',
      halo: true,
      inner: seam,
    }),
  );

  parts.push(L(k.planOutline(k.insetPlan(PLATE, 5.5), 0.15, P, 10), { tone: 'faint' }));

  const screwPts = k.corners(PLATE, 12);
  for (const [sx, sy] of screwPts) {
    parts.push(L(k.ring(sx, sy, 2.3, 0.2, P, 18), { tone: 'lo' }));
  }
  parts.push(
    D(
      screwPts.map(([sx, sy]) => at([sx, sy, 0.25])),
      { size: 0.65, tone: 'mid' },
    ),
  );

  // Machined bed slot for input slugs
  const bedPlan: Plan = { x: -126, y: RAIL_Y_BACK - 10, w: 222, d: 52, r: 4 };
  parts.push(L(k.planOutline(bedPlan, 0.2, P), { tone: 'lo' }));

  // Calibrated ruler along front edge of rail bed
  const ruler = k.topTicks(-116, 86, 8, 4, RAIL_Y_FRONT + 10, 0.25, [3.0, 5.5], P, 'x');
  parts.push(L(ruler.minor, { tone: 'lo' }));
  parts.push(L(ruler.major, { tone: 'mid' }));

  // Back rail + stanchions
  for (const rx of [-118, -18, 86]) {
    parts.push(S(k.cylinder(rx, RAIL_Y_BACK, 3.2, 0, 15, P, 16, 0.3), { tone: 'lo' }));
  }
  const backRail: Plan = { x: -122, y: RAIL_Y_BACK - 2.5, w: 214, d: 5, r: 1.5 };
  parts.push(S(k.slabOf(backRail, 14, 4.5, P, 6, 0.4), { tone: 'mid' }));

  // Engraved nameplate (bottom-center-left)
  const labelPlan: Plan = { x: -64, y: 66, w: 66, d: 18, r: 2 };
  parts.push(S(k.slabOf(labelPlan, 0, 1.4, P, 4), { tone: 'lo', flat: true }));
  parts.push(L(k.lineOnTop([-58, 72], [-10, 72], 1.55, P), { tone: 'mid', free: true }));
  parts.push(L(k.lineOnTop([-58, 76], [-22, 76], 1.55, P), { tone: 'lo', free: true }));
  parts.push(L(k.lineOnTop([-58, 80], [-34, 80], 1.55, P), { tone: 'faint', free: true }));

  // Connecting linkage wires from cam wheel to gate and dial
  parts.push(
    k.wireSvg(at([CAM_POS[0] + CAM_R, CAM_POS[1], 4]), at([GATE_POS[0] - 22, GATE_POS[1], 4]), {
      via: [at([-52, 40, 1.5])],
      tone: 'mid',
      size: 1.3,
    }),
  );
  parts.push(
    k.wireSvg(at([GATE_POS[0] + 28, GATE_POS[1], 4]), at([DIAL_POS[0] - DIAL_R, DIAL_POS[1], 4]), {
      via: [at([74, 40, 1.5])],
      tone: 'mid',
      size: 1.3,
    }),
  );

  return parts.join('');
}

/** Input slugs sitting along the feed rail */
export function buildInputSlugs(snap: FoldStepSnapshot): string {
  const parts: string[] = [];
  for (let i = 0; i < snap.slugs.length; i++) {
    const sx = SLUG_XS[i];
    const sy = CARRIAGE_Y;
    const isActive = i === snap.activeIndex && snap.step > 0;
    const isConsumed = snap.consumedMask[i];
    const isSkipped = snap.skippedMask[i];

    // Pedestal socket
    const sock: Plan = { x: sx - 16, y: sy - 11, w: 32, d: 22, r: 3 };
    parts.push(S(k.slabOf(sock, 0, 4.5, P, 6, 0.4), { tone: 'lo' }));

    // Data slug block
    const slugH = isConsumed ? 11 : 15;
    const slugPlan: Plan = { x: sx - 13, y: sy - 8.5, w: 26, d: 17, r: 2.5 };
    parts.push(
      S(k.slabOf(slugPlan, 4.6, slugH, P, 6, 0.55), {
        tone: isSkipped ? 'faint' : isActive ? 'hi' : isConsumed ? 'mid' : 'hi',
        lit: isActive,
        halo: isActive,
      }),
    );

    const lbl = snap.slugs[i] === 'True' ? 'T' : snap.slugs[i] === 'False' ? 'F' : snap.slugs[i];
    parts.push(
      k.faceTextSvg(k.topMatrix([sx - 4.5, sy + 2.5], 4.9 + slugH, P, 'x'), lbl, {
        size: 6.2,
        tone: isSkipped ? 'faint' : isActive ? 'hi' : 'mid',
      }),
    );
  }
  return parts.join('');
}

/** Front guide rail + associativity direction arrows (drawn in front of slugs) */
export function buildFoldFrontRail(mode: FoldMode): string {
  const parts: string[] = [];
  for (const rx of [-118, -18, 86]) {
    parts.push(S(k.cylinder(rx, RAIL_Y_FRONT, 3.2, 0, 15, P, 16, 0.3), { tone: 'lo' }));
  }
  const frontRail: Plan = { x: -122, y: RAIL_Y_FRONT - 2.5, w: 214, d: 5, r: 1.5 };
  parts.push(S(k.slabOf(frontRail, 14, 4.5, P, 6, 0.4), { tone: 'mid' }));

  // Direction indicator flow line along front rail
  const fromPt: Plane = mode === 'foldr' ? [82, RAIL_Y_FRONT] : [-114, RAIL_Y_FRONT];
  const toPt: Plane = mode === 'foldr' ? [-114, RAIL_Y_FRONT] : [82, RAIL_Y_FRONT];
  parts.push(
    L(k.lineOnTop(fromPt, toPt, 18.8, P), {
      tone: mode === 'foldl-strict' ? 'green' : mode === 'foldr' ? 'blue' : 'lit',
      flow: true,
    }),
  );

  return parts.join('');
}

/** Overhead sliding reduction press carriage built at X=0 reference, moved along X via translateAlong */
export function buildPressCarriage(mode: FoldMode): string {
  const parts: string[] = [];
  const cx = 0;
  const isStrict = mode === 'foldl-strict';

  // Back & front vertical bridge pillars spanning the rails
  parts.push(S(k.cylinder(cx, RAIL_Y_BACK, 3.4, 18, 44, P, 16, 0.3), { tone: 'mid' }));
  parts.push(S(k.cylinder(cx, RAIL_Y_FRONT, 3.4, 18, 44, P, 16, 0.3), { tone: 'mid' }));

  // Bridge beam across rails
  const beam: Plan = { x: cx - 10, y: RAIL_Y_BACK - 4, w: 20, d: RAIL_Y_FRONT - RAIL_Y_BACK + 8, r: 3 };
  parts.push(S(k.slabOf(beam, 60, 8, P, 6, 0.6), { tone: 'hi', crease: 'lo' }));

  // Top associativity selector turret + knurled cap
  parts.push(
    S(k.cylinder(cx, CARRIAGE_Y, 8.5, 68, 7, P, 24, 0.5), {
      tone: 'hi',
      lit: isStrict,
      inner: L(k.knurl(cx, CARRIAGE_Y, 8.5, 69, 74, 18, P, 0.3), { tone: 'mid' }),
    }),
  );

  // Mode badge engraved on bridge
  const tag = mode === 'foldl-strict' ? "L'" : mode === 'foldr' ? 'R' : 'L';
  parts.push(
    k.faceTextSvg(k.topMatrix([cx - 4, CARRIAGE_Y + 2], 75.3, P, 'x'), tag, {
      size: 6,
      tone: 'hi',
    }),
  );

  return parts.join('');
}

/** Stamping plunger head under the carriage (built at X=0, Z=0 reference) */
export function buildPressStampHead(mode: FoldMode): string {
  const stamp: Plan = { x: -11, y: CARRIAGE_Y - 7, w: 22, d: 14, r: 2 };
  return (
    S(k.slabOf(stamp, 0, 6, P, 6, 0.4), {
      tone: 'hi',
      lit: mode === 'foldl-strict' || mode === 'foldr',
    }) + S(k.cylinder(0, CARRIAGE_Y, 3.5, 6, 18, P, 16, 0.25), { tone: 'mid' })
  );
}

/** Front-left Operator Cam Wheel ((-), (:), (&&)) */
export function buildOperatorCamWheel(op: FoldOp): string {
  const parts: string[] = [];
  const [cx, cy] = CAM_POS;

  parts.push(S(k.cylinder(cx, cy, CAM_R + 4, 0, 5, P, 32, 0.5), { tone: 'lo' }));
  const knurls = L(k.knurl(cx, cy, CAM_R, 6, CAM_H - 2, 26, P, 0.35), { tone: 'mid' });
  parts.push(
    S(k.cylinder(cx, cy, CAM_R, 5, CAM_H - 5, P, 36, 0.8), {
      tone: 'hi',
      crease: 'lo',
      halo: true,
      inner: knurls,
    }),
  );

  const ticks = k.radialTicks(cx, cy, CAM_R - 3.5, 18, 3, CAM_H + 0.2, [2.0, 3.6], P);
  parts.push(L(ticks.minor, { tone: 'lo' }));
  parts.push(L(ticks.major, { tone: 'mid' }));

  // Central hub
  parts.push(S(k.cylinder(cx, cy, 5.5, CAM_H, 4.5, P, 20, 0.4), { tone: 'hi', lit: true }));
  parts.push(
    k.faceTextSvg(k.topMatrix([cx - 8, cy + 14], CAM_H + 0.3, P, 'x'), `(${op})`, {
      size: 5.8,
      tone: 'hi',
    }),
  );

  return parts.join('');
}

export function camPointerPath(angleRad: number): string {
  const [cx, cy] = CAM_POS;
  const r = CAM_R - 5;
  const z = CAM_H + 4.8;
  return k.pathOf([
    at([cx, cy, z]),
    at([cx + Math.cos(angleRad) * r, cy + Math.sin(angleRad) * r, z]),
  ]);
}

/** Front-center-right Short-Circuit Bypass Valve housing */
export function buildBypassGateBase(shortCircuited: boolean): string {
  const parts: string[] = [];
  const [gx, gy] = GATE_POS;
  const housing: Plan = { x: gx - 24, y: gy - 16, w: 48, d: 32, r: 4 };
  parts.push(
    S(k.slabOf(housing, 0, 12, P, 6, 0.6), {
      tone: shortCircuited ? 'hi' : 'mid',
      lit: shortCircuited,
      crease: 'lo',
    }),
  );
  parts.push(L(k.planOutline(k.insetPlan(housing, 4), 12.2, P, 6), { tone: 'faint' }));
  // Pivot cylinder
  parts.push(S(k.cylinder(gx - 12, gy, 4.2, 12, 8, P, 18, 0.3), { tone: 'hi' }));
  parts.push(
    k.faceTextSvg(
      k.topMatrix([gx - 14, gy + 12], 12.3, P, 'x'),
      shortCircuited ? 'SHORT-CIRCUIT' : 'GATE CLOSED',
      { size: 4.1, tone: shortCircuited ? 'hi' : 'lo' },
    ),
  );
  return parts.join('');
}

/** Dynamic bypass gate lever path (rotates open when short-circuited) */
export function bypassGateLeverPath(openAmount: number): string {
  const [gx, gy] = GATE_POS;
  const angle = -0.1 + openAmount * 1.15; // swings open!
  const len = 24;
  return k.pathOf([
    at([gx - 12, gy, 20.5]),
    at([gx - 12 + Math.cos(angle) * len, gy - Math.sin(angle) * len, 20.5]),
  ]);
}

/** Front-right Thunk Pressure / Step Dial Gauge */
export function buildPressureDial(): string {
  const parts: string[] = [];
  const [dx, dy] = DIAL_POS;

  parts.push(S(k.cylinder(dx, dy, 6.2, 0, DIAL_Z, P, 20, 0.4), { tone: 'lo' }));
  parts.push(
    S(k.cylinder(dx, dy, DIAL_R, DIAL_Z, DIAL_H, P, 36, 0.8), {
      tone: 'mid',
      crease: 'lo',
      halo: true,
    }),
  );
  parts.push(L(k.ring(dx, dy, DIAL_R - 3, DIAL_TOP + 0.2, P, 36), { tone: 'faint' }));

  const startAngle = (-210 * Math.PI) / 180;
  const spanAngle = (240 * Math.PI) / 180;
  const ticks = k.radialTicks(dx, dy, DIAL_R - 3.5, 16, 4, DIAL_TOP + 0.25, [2.0, 3.8], P, startAngle, spanAngle);
  parts.push(L(ticks.minor, { tone: 'lo' }));
  parts.push(L(ticks.major, { tone: 'hi' }));

  parts.push(D([at([dx, dy, DIAL_TOP + 0.6])], { size: 1.4, tone: 'hi' }));
  parts.push(
    k.faceTextSvg(k.topMatrix([dx - 11, dy + 10], DIAL_TOP + 0.3, P, 'x'), 'THUNK', {
      size: 4.3,
      tone: 'lo',
    }),
  );
  return parts.join('');
}

export function pressureNeedlePath(thunkDepth: number): string {
  const [dx, dy] = DIAL_POS;
  const frac = Math.max(0, Math.min(4, thunkDepth)) / 4;
  const angle = ((-210 + frac * 240) * Math.PI) / 180;
  const r = DIAL_R - 5.2;
  const tail = 3.5;
  return k.pathOf([
    at([dx - Math.cos(angle) * tail, dy - Math.sin(angle) * tail, DIAL_TOP + 0.45]),
    at([dx + Math.cos(angle) * r, dy + Math.sin(angle) * r, DIAL_TOP + 0.45]),
  ]);
}
