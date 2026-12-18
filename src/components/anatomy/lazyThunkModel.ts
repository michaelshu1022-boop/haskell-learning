import * as k from '../../lib/iso/iso-kit';
import type { Flat, Plan, Plane, Point3, Projection } from '../../lib/iso/iso-kit';

export type LazyMode = 'take' | 'foldl' | 'foldl-strict';

export const LAZY_WIDTH = 660;
export const LAZY_HEIGHT = 400;

export const MAX_DEMAND = 6;
export const STREAM_VALUES = [1, 2, 3, 4, 5, 6] as const;

// Heavy machined benchplate
export const PLATE: Plan = { x: -168, y: -94, w: 336, d: 188, r: 9 };
export const PLATE_H = 12;
export const FOOT_H = 5;

// Station geometry (world coordinates)
export const DRUM_CENTER: Plane = [-116, -24];
export const DRUM_R = 24;
export const DRUM_Z = 2;
export const DRUM_H = 44;

export const RAIL_Y_BACK = -44;
export const RAIL_Y_FRONT = -4;
export const RAIL_X_START = -84;
export const RAIL_X_END = 42;

export const TRAY_PLAN: Plan = { x: -72, y: 26, w: 120, d: 48, r: 5 };

// Vertical Thunk Accumulator Tower & Strictness Press (right half)
export const TOWER_X = 86;
export const TOWER_Y = -22;
export const TOWER_BASE: Plan = { x: TOWER_X - 30, y: TOWER_Y - 24, w: 60, d: 48, r: 4 };
export const TOWER_H = 92;

// Heap Depth Dial Gauge (front-right)
export const DIAL_POS: Plane = [118, 44];
export const DIAL_R = 21;
export const DIAL_Z = 22;
export const DIAL_H = 8;
export const DIAL_TOP = DIAL_Z + DIAL_H;

export const P: Projection = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [DRUM_CENTER[0] - DRUM_R - 8, DRUM_CENTER[1] - DRUM_R, DRUM_Z + DRUM_H + 14],
    [TOWER_X + 34, TOWER_Y - 26, TOWER_H + 22],
    [TOWER_X - 32, TOWER_Y + 26, TOWER_H + 22],
    [DIAL_POS[0] + DIAL_R + 6, DIAL_POS[1] + DIAL_R + 6, DIAL_TOP + 8],
  ],
  LAZY_WIDTH,
  LAZY_HEIGHT,
  { pad: 22, azimuth: 43, elevation: 31 },
);

const at = (pt: Point3): Flat => k.iso(pt, P);
const S = (paths: k.SolidPaths, style?: k.SolidStyle) => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle) => k.lineSvg(d, style);
const D = (pts: Flat[], style?: { size?: number; tone?: k.Tone; pulse?: boolean }) =>
  k.dotsSvg(pts, style);
const byDepth = (pts: Plane[]) =>
  [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

/** Vertical helical coil spring split into back/front halves for true painter's order */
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

/** Pure functional model state for the current demand count & mode */
export interface LazySnapshot {
  demand: number;
  evaluatedItems: number[];
  heapThunks: number;
  accValue: number;
  expression: string;
  readout: string;
  ghciCode: string;
  ghciLabel: string;
}

export function evaluateLazyState(mode: LazyMode, demand: number): LazySnapshot {
  const n = Math.max(0, Math.min(MAX_DEMAND, demand));
  const items = STREAM_VALUES.slice(0, n) as unknown as number[];
  const sum = items.reduce((a, b) => a + b, 0);

  if (mode === 'take') {
    const tailText = n === 0 ? '<thunk: [1..]>' : `${items.join(' : ')} : <thunk: [${n + 1}..]>`;
    return {
      demand: n,
      evaluatedItems: items,
      heapThunks: 1, // single deferred generator thunk
      accValue: n,
      expression: `take ${n} [1..]  =>  ${tailText}`,
      readout: `DEMAND ${n} · THUNKS 1 · [${items.join(', ')}]`,
      ghciCode: `take ${Math.max(1, n)} [1..]`,
      ghciLabel: `惰性按需拉取 take ${Math.max(1, n)} [1..]`,
    };
  }

  if (mode === 'foldl') {
    let expr = '0';
    for (const v of items) {
      expr = `(${expr} + ${v})`;
    }
    const heapThunks = n;
    return {
      demand: n,
      evaluatedItems: items,
      heapThunks,
      accValue: sum,
      expression:
        n === 0
          ? 'foldl (+) 0 [1..6]  =>  acc = 0 (未展开)'
          : `堆上未求值 Thunk 塔：${expr}  （深 ${n} 层，遍历结束才爆栈求值 = ${sum}）`,
      readout: `STEP ${n}/6 · HEAP ${heapThunks} THUNKS (O(n))`,
      ghciCode: 'foldl (+) 0 [1, 2, 3, 4, 5, 6]',
      ghciLabel: '惰性左折叠 foldl (+) 0 [1..6]',
    };
  }

  // foldl' strict WHNF
  return {
    demand: n,
    evaluatedItems: items,
    heapThunks: n > 0 ? 1 : 0,
    accValue: sum,
    expression:
      n === 0
        ? "foldl' (+) 0 [1..6]  =>  WHNF acc = 0"
        : `严格压实 WHNF：seq 立即归约得 acc' = ${sum}（堆深度恒定 O(1)）`,
    readout: `STEP ${n}/6 · WHNF=${sum} · HEAP O(1)`,
    ghciCode: "foldl' (+) 0 [1, 2, 3, 4, 5, 6]",
    ghciLabel: "严格左折叠 foldl' (+) 0 [1..6]",
  };
}

/** Heavy baseplate, 4 feet, inset groove, corner screws, ruler strip, nameplate */
export function buildBasePlate(): string {
  const parts: string[] = [];

  // 4 rubber/steel feet in depth order
  const footInset = 18;
  const footCenters = byDepth(k.corners(PLATE, footInset));
  for (const [fx, fy] of footCenters) {
    parts.push(
      S(k.cylinder(fx, fy, 9, -PLATE_H - FOOT_H, FOOT_H, P, 24, 0.5), {
        tone: 'lo',
        halo: true,
      }),
    );
  }

  // Main base slab with bevel & seam
  const seam = L(k.sideSeam(PLATE, -PLATE_H * 0.5, P), { tone: 'faint' });
  parts.push(
    S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 10, 1.0), {
      tone: 'mid',
      crease: 'lo',
      halo: true,
      inner: seam,
    }),
  );

  // Inset perimeter groove
  const groove = k.insetPlan(PLATE, 5.5);
  parts.push(L(k.planOutline(groove, 0.15, P, 10), { tone: 'faint' }));

  // 4 corner screws with machined counterbore rings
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

  // Recessed conveyor bed trench
  const bedPlan: Plan = { x: RAIL_X_START - 6, y: RAIL_Y_BACK - 8, w: RAIL_X_END - RAIL_X_START + 16, d: 56, r: 4 };
  parts.push(L(k.planOutline(bedPlan, 0.2, P), { tone: 'lo' }));
  // Calibrated tick ruler along conveyor bed front edge
  const ruler = k.topTicks(RAIL_X_START + 4, RAIL_X_END - 4, 6, 3, RAIL_Y_FRONT + 7, 0.25, [3.2, 5.4], P, 'x');
  parts.push(L(ruler.minor, { tone: 'lo' }));
  parts.push(L(ruler.major, { tone: 'mid' }));

  // Output demand tray (front-left)
  parts.push(
    S(k.slabOf(TRAY_PLAN, 0, 4.5, P, 6, 0.5), {
      tone: 'lo',
      crease: 'faint',
    }),
  );
  parts.push(L(k.planOutline(k.insetPlan(TRAY_PLAN, 3.5), 4.65, P, 6), { tone: 'mid' }));
  parts.push(
    k.faceTextSvg(k.topMatrix([TRAY_PLAN.x + 8, TRAY_PLAN.y + 42], 4.8, P, 'x'), 'TAKE BUFFER', {
      size: 4.5,
      tone: 'lo',
    }),
  );

  // Engraved benchtop nameplate (front-left corner)
  const labelPlan: Plan = { x: -154, y: 66, w: 62, d: 18, r: 2 };
  parts.push(S(k.slabOf(labelPlan, 0, 1.4, P, 4), { tone: 'lo', flat: true }));
  parts.push(L(k.lineOnTop([-148, 72], [-104, 72], 1.55, P), { tone: 'mid', free: true }));
  parts.push(L(k.lineOnTop([-148, 76], [-116, 76], 1.55, P), { tone: 'lo', free: true }));
  parts.push(L(k.lineOnTop([-148, 80], [-126, 80], 1.55, P), { tone: 'faint', free: true }));

  // Structural wiring trace from tower to dial gauge
  parts.push(
    k.wireSvg(at([TOWER_X + 24, TOWER_Y + 24, 2]), at([DIAL_POS[0] - DIAL_R + 2, DIAL_POS[1] - 6, 4]), {
      via: [at([108, 12, 1])],
      tone: 'mid',
      size: 1.3,
    }),
  );

  return parts.join('');
}

/** Left infinite stream drum [1..] with knurled wheel & feed chute */
export function buildStreamDrum(active: boolean): string {
  const parts: string[] = [];
  const [cx, cy] = DRUM_CENTER;

  // Pedestal base collar
  parts.push(
    S(k.cylinder(cx, cy, DRUM_R + 5, 0, 5, P, 36, 0.6), {
      tone: 'lo',
      crease: 'faint',
    }),
  );

  // Main cylindrical stream drum with knurled upper band
  const knurls = L(k.knurl(cx, cy, DRUM_R, DRUM_Z + 28, DRUM_Z + DRUM_H - 3, 28, P, 0.35), {
    tone: active ? 'mid' : 'lo',
  });
  const seam = L(k.sideArc(cx, cy, DRUM_R, DRUM_Z + 26, P, 28), { tone: 'lo' });
  parts.push(
    S(k.cylinder(cx, cy, DRUM_R, DRUM_Z, DRUM_H, P, 36, 0.8), {
      tone: active ? 'hi' : 'mid',
      crease: 'lo',
      inner: seam + knurls,
    }),
  );

  // Top recessed hub & radial index ticks
  const ticks = k.radialTicks(cx, cy, DRUM_R - 4, 24, 4, DRUM_Z + DRUM_H + 0.25, [2.2, 4.0], P);
  parts.push(L(ticks.minor, { tone: 'lo' }));
  parts.push(L(ticks.major, { tone: 'mid' }));

  // Central spindle cap
  parts.push(
    S(k.cylinder(cx, cy, 6.5, DRUM_Z + DRUM_H, 5.5, P, 24, 0.4), {
      tone: 'hi',
      lit: active,
    }),
  );

  // Engraved [1..] mark on top rim
  parts.push(
    k.faceTextSvg(k.topMatrix([cx - 11, cy + 16], DRUM_Z + DRUM_H + 0.3, P, 'x'), '[1..]', {
      size: 5.8,
      tone: active ? 'hi' : 'mid',
    }),
  );

  // Conveyor back guide rail + stanchions
  for (const rx of [RAIL_X_START, (RAIL_X_START + RAIL_X_END) / 2, RAIL_X_END]) {
    parts.push(
      S(k.cylinder(rx, RAIL_Y_BACK, 3.2, 0, 14, P, 16, 0.3), {
        tone: 'lo',
      }),
    );
  }
  const backRail: Plan = { x: RAIL_X_START - 4, y: RAIL_Y_BACK - 2.5, w: RAIL_X_END - RAIL_X_START + 8, d: 5, r: 1.5 };
  parts.push(S(k.slabOf(backRail, 13, 4.5, P, 6, 0.4), { tone: 'mid' }));

  return parts.join('');
}

/** Rotating drum index pointer path (updated per frame via rAF) */
export function drumPointerPath(angleRad: number): string {
  const [cx, cy] = DRUM_CENTER;
  const z = DRUM_Z + DRUM_H + 5.8;
  const r = DRUM_R - 5.5;
  return k.pathOf([
    at([cx, cy, z]),
    at([cx + Math.cos(angleRad) * r, cy + Math.sin(angleRad) * r, z]),
  ]);
}

/** Conveyor front rail + end stops (drawn after moving capsules for true occlusion) */
export function buildConveyorFrontRail(): string {
  const parts: string[] = [];
  for (const rx of [RAIL_X_START, (RAIL_X_START + RAIL_X_END) / 2, RAIL_X_END]) {
    parts.push(
      S(k.cylinder(rx, RAIL_Y_FRONT, 3.2, 0, 14, P, 16, 0.3), {
        tone: 'lo',
      }),
    );
  }
  const frontRail: Plan = { x: RAIL_X_START - 4, y: RAIL_Y_FRONT - 2.5, w: RAIL_X_END - RAIL_X_START + 8, d: 5, r: 1.5 };
  parts.push(S(k.slabOf(frontRail, 13, 4.5, P, 6, 0.4), { tone: 'mid' }));

  // Knurled demand crank knob mounted on front end-stop
  parts.push(
    S(k.cylinder(RAIL_X_END + 6, RAIL_Y_FRONT + 2, 6, 11, 7, P, 20, 0.5), {
      tone: 'hi',
      inner: L(k.knurl(RAIL_X_END + 6, RAIL_Y_FRONT + 2, 6, 12, 17, 16, P, 0.3), { tone: 'mid' }),
    }),
  );

  return parts.join('');
}

/** Evaluated token capsule sleds sitting in conveyor/tray based on current demand */
export function buildEvaluatedCapsules(mode: LazyMode, demand: number): string {
  const parts: string[] = [];
  if (demand <= 0) return '';

  // Evaluated values lined up neatly inside the front Take Buffer tray
  const shown = Math.min(demand, MAX_DEMAND);
  for (let i = 0; i < shown; i++) {
    const val = STREAM_VALUES[i];
    const tx = TRAY_PLAN.x + 12 + i * 18;
    const ty = TRAY_PLAN.y + 13;
    const isLatest = i === shown - 1;
    const capPlan: Plan = { x: tx, y: ty, w: 14, d: 22, r: 2.5 };
    parts.push(
      S(k.slabOf(capPlan, 4.6, 11, P, 6, 0.5), {
        tone: isLatest ? 'hi' : 'mid',
        lit: isLatest && mode === 'take',
        halo: isLatest,
      }),
    );
    parts.push(
      k.faceTextSvg(k.topMatrix([tx + 5, ty + 14], 15.9, P, 'x'), String(val), {
        size: 6,
        tone: isLatest ? 'hi' : 'mid',
      }),
    );
  }

  return parts.join('');
}

/** Single moving feed capsule at rest position (translated smoothly via translateAlong) */
export function buildActiveFeedCapsule(label: string, lit: boolean): string {
  const cap: Plan = { x: RAIL_X_START + 2, y: (RAIL_Y_BACK + RAIL_Y_FRONT) / 2 - 9, w: 18, d: 18, r: 3 };
  return (
    S(k.slabOf(cap, 12, 15, P, 6, 0.6), { tone: 'hi', lit, halo: true }) +
    k.faceTextSvg(k.topMatrix([cap.x + 6, cap.y + 12], 27.3, P, 'x'), label, {
      size: 6.4,
      tone: 'hi',
    })
  );
}

/** Back frame of the Thunk Accumulator Tower (behind stacked thunks & compactor ram) */
export function buildTowerBackFrame(): string {
  const parts: string[] = [];

  // Heavy steel tower platen base
  parts.push(
    S(k.slabOf(TOWER_BASE, 0, 7, P, 6, 0.6), {
      tone: 'mid',
      crease: 'lo',
    }),
  );
  parts.push(L(k.planOutline(k.insetPlan(TOWER_BASE, 4), 7.2, P, 6), { tone: 'faint' }));

  // Back two vertical guide columns
  const backCols: Plane[] = [
    [TOWER_BASE.x + 6, TOWER_BASE.y + 6],
    [TOWER_BASE.x + TOWER_BASE.w - 6, TOWER_BASE.y + 6],
  ];
  for (const [cx, cy] of byDepth(backCols)) {
    parts.push(S(k.cylinder(cx, cy, 3.8, 7, TOWER_H, P, 18, 0.3), { tone: 'mid' }));
  }

  // Vertical heap depth tick ruler on back-left column
  const sideRule = k.sideTicks(10, 74, 8, 2, TOWER_BASE.y + 4, 7, [2.5, 4.5], P, 'x');
  parts.push(L(sideRule.minor, { tone: 'faint' }));

  return parts.join('');
}

/** Thunk blocks stacked inside the Accumulator Tower (O(n) pile in foldl vs single WHNF block in foldl') */
export function buildThunkStack(mode: LazyMode, demand: number, accValue: number): string {
  const parts: string[] = [];
  const zBase = 7.2;

  if (mode === 'foldl-strict') {
    // Single compacted WHNF steel ingot (constant O(1) height!)
    const ingot: Plan = { x: TOWER_X - 20, y: TOWER_Y - 14, w: 40, d: 28, r: 3.5 };
    parts.push(
      S(k.slabOf(ingot, zBase, 14, P, 6, 0.7), {
        tone: 'hi',
        lit: true,
        halo: true,
      }),
    );
    // Engrave WHNF readout on the exposed front-left vertical face so the overhead SEQ ram never overlaps it
    parts.push(
      k.faceTextSvg(
        k.sideMatrix([TOWER_X - 15, TOWER_Y + 14.15], zBase + 10.5, P, 'left'),
        `WHNF ${accValue}`,
        {
          size: 5.8,
          tone: 'hi',
        },
      ),
    );
    return parts.join('');
  }

  if (mode === 'take') {
    // Single sleeping generator thunk waiting on demand
    const gen: Plan = { x: TOWER_X - 19, y: TOWER_Y - 13, w: 38, d: 26, r: 3 };
    parts.push(
      S(k.slabOf(gen, zBase, 12, P, 6, 0.6), {
        tone: 'mid',
        crease: 'faint',
      }),
    );
    parts.push(
      k.faceTextSvg(k.topMatrix([TOWER_X - 13, TOWER_Y + 3], zBase + 12.3, P, 'x'), `[${demand + 1}..]`, {
        size: 5.5,
        tone: 'mid',
      }),
    );
    return parts.join('');
  }

  // foldl lazy mode: stack of un-evaluated Thunk wafers growing vertically!
  const count = Math.max(1, demand);
  for (let i = 0; i < count; i++) {
    const z0 = zBase + i * 10.5;
    const isTop = i === count - 1;
    const wafer: Plan = { x: TOWER_X - 20, y: TOWER_Y - 14, w: 40, d: 28, r: 2.8 };
    parts.push(
      S(k.slabOf(wafer, z0, 9.2, P, 6, 0.45), {
        tone: isTop ? 'hi' : 'mid',
        lit: isTop && demand >= 4,
        crease: 'lo',
      }),
    );
    if (isTop) {
      const lbl = demand === 0 ? 'acc=0' : `(+${STREAM_VALUES[i]})`;
      parts.push(
        k.faceTextSvg(k.topMatrix([TOWER_X - 11, TOWER_Y + 3], z0 + 9.5, P, 'x'), lbl, {
          size: 5.4,
          tone: 'hi',
        }),
      );
    }
  }
  return parts.join('');
}

/** Movable hydraulic Strictness Compactor Plunger (built at Z=0 reference, moved along Z via translateAlong) */
export function buildCompactorRam(isStrict: boolean): string {
  const parts: string[] = [];
  const head: Plan = { x: TOWER_X - 22, y: TOWER_Y - 16, w: 44, d: 32, r: 3 };
  parts.push(
    S(k.slabOf(head, 0, 8, P, 6, 0.55), {
      tone: isStrict ? 'hi' : 'mid',
      lit: isStrict,
    }),
  );
  // Central piston rod rising into overhead bridge
  parts.push(S(k.cylinder(TOWER_X, TOWER_Y, 5.5, 8, 28, P, 20, 0.4), { tone: 'mid' }));
  // Engraved seq stamp on top
  parts.push(
    k.faceTextSvg(k.topMatrix([TOWER_X - 8, TOWER_Y + 12], 8.2, P, 'x'), isStrict ? 'SEQ' : 'LAZY', {
      size: 5.0,
      tone: isStrict ? 'hi' : 'lo',
    }),
  );
  return parts.join('');
}

/** Front columns, overhead bridge crown & strictness selector knob (drawn over the stack) */
export function buildTowerFrontFrame(isStrict: boolean): string {
  const parts: string[] = [];

  // Front two guide columns
  const frontCols: Plane[] = [
    [TOWER_BASE.x + 6, TOWER_BASE.y + TOWER_BASE.d - 6],
    [TOWER_BASE.x + TOWER_BASE.w - 6, TOWER_BASE.y + TOWER_BASE.d - 6],
  ];
  for (const [cx, cy] of byDepth(frontCols)) {
    parts.push(S(k.cylinder(cx, cy, 3.8, 7, TOWER_H, P, 18, 0.3), { tone: 'mid' }));
  }

  // Overhead gantry crown bridge
  const crown: Plan = {
    x: TOWER_BASE.x - 2,
    y: TOWER_BASE.y - 2,
    w: TOWER_BASE.w + 4,
    d: TOWER_BASE.d + 4,
    r: 4,
  };
  parts.push(
    S(k.slabOf(crown, 7 + TOWER_H, 10, P, 8, 0.7), {
      tone: 'hi',
      crease: 'lo',
    }),
  );

  // Top knurled strictness valve handwheel
  parts.push(
    S(k.cylinder(TOWER_X, TOWER_Y, 11, 17 + TOWER_H, 7, P, 28, 0.6), {
      tone: 'hi',
      lit: isStrict,
      inner: L(k.knurl(TOWER_X, TOWER_Y, 11, 18 + TOWER_H, 23 + TOWER_H, 22, P, 0.3), {
        tone: 'mid',
      }),
    }),
  );

  // Status indicator line along crown front edge
  parts.push(
    L(k.lineOnTop([crown.x + 8, crown.y + crown.d - 4], [crown.x + crown.w - 8, crown.y + crown.d - 4], 17.2 + TOWER_H, P), {
      tone: isStrict ? 'green' : 'red',
    }),
  );

  return parts.join('');
}

/** Heap Depth Dial Gauge (static housing + radial ticks) */
export function buildHeapDial(): string {
  const parts: string[] = [];
  const [dx, dy] = DIAL_POS;

  // Pedestal post
  parts.push(S(k.cylinder(dx, dy, 6.5, 0, DIAL_Z, P, 20, 0.4), { tone: 'lo' }));

  // Bezel housing
  parts.push(
    S(k.cylinder(dx, dy, DIAL_R, DIAL_Z, DIAL_H, P, 36, 0.8), {
      tone: 'mid',
      crease: 'lo',
      halo: true,
    }),
  );
  // Inner dial face recess ring
  parts.push(L(k.ring(dx, dy, DIAL_R - 3, DIAL_TOP + 0.2, P, 36), { tone: 'faint' }));

  // 240° sweep radial ticks (from -210° to +30°)
  const startAngle = (-210 * Math.PI) / 180;
  const spanAngle = (240 * Math.PI) / 180;
  const ticks = k.radialTicks(dx, dy, DIAL_R - 3.5, 18, 3, DIAL_TOP + 0.25, [2.0, 3.8], P, startAngle, spanAngle);
  parts.push(L(ticks.minor, { tone: 'lo' }));
  parts.push(L(ticks.major, { tone: 'hi' }));

  // Center jewel pivot dot
  parts.push(D([at([dx, dy, DIAL_TOP + 0.6])], { size: 1.4, tone: 'hi' }));

  // Dial label
  parts.push(
    k.faceTextSvg(k.topMatrix([dx - 9, dy + 11], DIAL_TOP + 0.3, P, 'x'), 'HEAP', {
      size: 4.6,
      tone: 'lo',
    }),
  );

  return parts.join('');
}

/** Dynamic dial needle path for heap level 0..6 */
export function heapNeedlePath(heapLevel: number): string {
  const [dx, dy] = DIAL_POS;
  const clamped = Math.max(0, Math.min(MAX_DEMAND, heapLevel));
  const frac = clamped / MAX_DEMAND;
  const angle = ((-210 + frac * 240) * Math.PI) / 180;
  const r = DIAL_R - 5.5;
  const tail = 3.8;
  return k.pathOf([
    at([dx - Math.cos(angle) * tail, dy - Math.sin(angle) * tail, DIAL_TOP + 0.45]),
    at([dx + Math.cos(angle) * r, dy + Math.sin(angle) * r, DIAL_TOP + 0.45]),
  ]);
}
