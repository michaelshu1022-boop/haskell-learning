import * as k from '../../lib/iso/iso-kit';
import type { Flat, Plan, Plane, Point3, Projection } from '../../lib/iso/iso-kit';

export const ZIPPER_WIDTH = 660;
export const ZIPPER_HEIGHT = 400;

export const PLATE: Plan = { x: -168, y: -96, w: 336, d: 192, r: 9 };
export const PLATE_H = 12;
export const FOOT_H = 5;

// Overhead gantry rails spanning the binary tree rack (left/center)
export const GANTRY_X_MIN = -142;
export const GANTRY_X_MAX = 36;
export const GANTRY_Y_BACK = -74;
export const GANTRY_Y_FRONT = 62;
export const GANTRY_Z = 76;

// Breadcrumb Hopper Magazine (right-back)
export const HOPPER_X = 112;
export const HOPPER_Y = -30;
export const HOPPER_PLAN: Plan = { x: HOPPER_X - 30, y: HOPPER_Y - 24, w: 60, d: 48, r: 4 };
export const HOPPER_H = 66;

// Depth Dial Gauge (right-front)
export const DIAL_POS: Plane = [116, 46];
export const DIAL_R = 20;
export const DIAL_Z = 20;
export const DIAL_H = 8;
export const DIAL_TOP = DIAL_Z + DIAL_H;

// 7-node binary tree structure
export interface TreeNode {
  id: string;
  value: number;
  pos: Plane; // x, y on baseplate
  zHeight: number;
  left?: TreeNode;
  right?: TreeNode;
}

export interface CrumbEntry {
  dir: 'LeftCrumb' | 'RightCrumb';
  parentVal: number;
  siblingSummary: string;
  siblingNode?: TreeNode;
  parentId: string;
  parentPos: Plane;
  parentZHeight: number;
}

export interface ZipperState {
  focus: TreeNode;
  crumbs: CrumbEntry[];
  modifiedIds: Set<string>;
}

export function createInitialTree(): TreeNode {
  return {
    id: 'root',
    value: 8,
    pos: [-54, -46],
    zHeight: 20,
    left: {
      id: 'L',
      value: 3,
      pos: [-98, -6],
      zHeight: 15,
      left: { id: 'LL', value: 1, pos: [-122, 36], zHeight: 10 },
      right: { id: 'LR', value: 6, pos: [-74, 36], zHeight: 10 },
    },
    right: {
      id: 'R',
      value: 10,
      pos: [-10, -6],
      zHeight: 15,
      left: { id: 'RL', value: 9, pos: [-34, 36], zHeight: 10 },
      right: { id: 'RR', value: 14, pos: [14, 36], zHeight: 10 },
    },
  };
}

export function createInitialZipper(): ZipperState {
  return {
    focus: createInitialTree(),
    crumbs: [],
    modifiedIds: new Set<string>(),
  };
}

function summarizeTree(node?: TreeNode): string {
  if (!node) return 'Empty';
  if (!node.left && !node.right) return `Leaf ${node.value}`;
  return `Node ${node.value} ..`;
}

export function zipperGoLeft(state: ZipperState): ZipperState | null {
  if (!state.focus.left) return null;
  const crumb: CrumbEntry = {
    dir: 'LeftCrumb',
    parentVal: state.focus.value,
    siblingSummary: summarizeTree(state.focus.right),
    siblingNode: state.focus.right,
    parentId: state.focus.id,
    parentPos: state.focus.pos,
    parentZHeight: state.focus.zHeight,
  };
  return {
    focus: state.focus.left,
    crumbs: [crumb, ...state.crumbs],
    modifiedIds: new Set(state.modifiedIds),
  };
}

export function zipperGoRight(state: ZipperState): ZipperState | null {
  if (!state.focus.right) return null;
  const crumb: CrumbEntry = {
    dir: 'RightCrumb',
    parentVal: state.focus.value,
    siblingSummary: summarizeTree(state.focus.left),
    siblingNode: state.focus.left,
    parentId: state.focus.id,
    parentPos: state.focus.pos,
    parentZHeight: state.focus.zHeight,
  };
  return {
    focus: state.focus.right,
    crumbs: [crumb, ...state.crumbs],
    modifiedIds: new Set(state.modifiedIds),
  };
}

export function zipperGoUp(state: ZipperState): ZipperState | null {
  if (state.crumbs.length === 0) return null;
  const [top, ...rest] = state.crumbs;
  const rebuilt: TreeNode =
    top.dir === 'LeftCrumb'
      ? {
          id: top.parentId,
          value: top.parentVal,
          pos: top.parentPos,
          zHeight: top.parentZHeight,
          left: state.focus,
          right: top.siblingNode,
        }
      : {
          id: top.parentId,
          value: top.parentVal,
          pos: top.parentPos,
          zHeight: top.parentZHeight,
          left: top.siblingNode,
          right: state.focus,
        };
  return {
    focus: rebuilt,
    crumbs: rest,
    modifiedIds: new Set(state.modifiedIds),
  };
}

export function zipperModify(state: ZipperState, delta = 10): ZipperState {
  const nextFocus: TreeNode = {
    ...state.focus,
    value: state.focus.value + delta,
  };
  const nextModified = new Set(state.modifiedIds);
  nextModified.add(nextFocus.id);
  return {
    focus: nextFocus,
    crumbs: state.crumbs,
    modifiedIds: nextModified,
  };
}

/** Reconstruct the full root tree (non-destructively) for rendering all 7 pedestals */
export function reconstructFullTree(state: ZipperState): TreeNode {
  let curr = state.focus;
  for (const crumb of state.crumbs) {
    curr =
      crumb.dir === 'LeftCrumb'
        ? {
            id: crumb.parentId,
            value: crumb.parentVal,
            pos: crumb.parentPos,
            zHeight: crumb.parentZHeight,
            left: curr,
            right: crumb.siblingNode,
          }
        : {
            id: crumb.parentId,
            value: crumb.parentVal,
            pos: crumb.parentPos,
            zHeight: crumb.parentZHeight,
            left: crumb.siblingNode,
            right: curr,
          };
  }
  return curr;
}

export function collectNodes(node: TreeNode, out: TreeNode[] = []): TreeNode[] {
  out.push(node);
  if (node.left) collectNodes(node.left, out);
  if (node.right) collectNodes(node.right, out);
  return out;
}

export function collectSubtreeIds(node: TreeNode, out = new Set<string>()): Set<string> {
  out.add(node.id);
  if (node.left) collectSubtreeIds(node.left, out);
  if (node.right) collectSubtreeIds(node.right, out);
  return out;
}

export function buildZipperGhciCode(state: ZipperState): { code: string; label: string } {
  const moves = [...state.crumbs]
    .reverse()
    .map((c) => (c.dir === 'LeftCrumb' ? 'goLeft' : 'goRight'));
  const chain = moves.length > 0 ? moves.join(' >>= ') : 'Just';
  const code = [
    'data Tree a = Empty | Node a (Tree a) (Tree a)',
    'data Crumb a = LeftCrumb a (Tree a) | RightCrumb a (Tree a)',
    'let goLeft (Node x l r, bs) = Just (l, LeftCrumb x r : bs)',
    '    goLeft (Empty, _) = Nothing',
    '    goRight (Node x l r, bs) = Just (r, RightCrumb x l : bs)',
    '    goRight (Empty, _) = Nothing',
    '    goUp (t, LeftCrumb x r : bs) = Just (Node x t r, bs)',
    '    goUp (t, RightCrumb x l : bs) = Just (Node x l t, bs)',
    '    goUp (_, []) = Nothing',
    '    modify f (Node x l r, bs) = Just (Node (f x) l r, bs)',
    '    modify _ (Empty, _) = Nothing',
    '    tree = Node 8 (Node 3 (Node 1 Empty Empty) (Node 6 Empty Empty)) (Node 10 (Node 9 Empty Empty) (Node 14 Empty Empty))',
    `in Just (tree, []) >>= ${chain}${state.modifiedIds.size > 0 ? ' >>= modify (+10)' : ''}`,
  ].join('\n');

  return {
    code,
    label: `Zipper 焦点路径 (${moves.length > 0 ? moves.join(' -> ') : 'root'})`,
  };
}

export const P: Projection = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [GANTRY_X_MIN - 6, GANTRY_Y_BACK - 6, GANTRY_Z + 18],
    [GANTRY_X_MAX + 6, GANTRY_Y_FRONT + 6, GANTRY_Z + 18],
    [HOPPER_X + 34, HOPPER_Y - 26, HOPPER_H + 14],
    [DIAL_POS[0] + DIAL_R + 8, DIAL_POS[1] + DIAL_R + 8, DIAL_TOP + 8],
  ],
  ZIPPER_WIDTH,
  ZIPPER_HEIGHT,
  { pad: 22, azimuth: 43, elevation: 32 },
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

/** Heavy machined baseplate, 4 feet, inset groove, corner screws, X/Y rulers & nameplate */
export function buildZipperBasePlate(): string {
  const parts: string[] = [];

  for (const [fx, fy] of byDepth(k.corners(PLATE, 18))) {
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

  // Recessed tree bay outline & calibrated tick rulers
  const treeBay: Plan = { x: GANTRY_X_MIN + 4, y: GANTRY_Y_BACK + 4, w: GANTRY_X_MAX - GANTRY_X_MIN - 8, d: GANTRY_Y_FRONT - GANTRY_Y_BACK - 8, r: 5 };
  parts.push(L(k.planOutline(treeBay, 0.2, P), { tone: 'lo' }));

  const xRuler = k.topTicks(GANTRY_X_MIN + 12, GANTRY_X_MAX - 12, 10, 4, GANTRY_Y_FRONT + 4, 0.25, [3.0, 5.2], P, 'x');
  parts.push(L(xRuler.minor, { tone: 'lo' }));
  parts.push(L(xRuler.major, { tone: 'mid' }));

  // Nameplate (front-left)
  const labelPlan: Plan = { x: -154, y: 70, w: 66, d: 17, r: 2 };
  parts.push(S(k.slabOf(labelPlan, 0, 1.4, P, 4), { tone: 'lo', flat: true }));
  parts.push(L(k.lineOnTop([-148, 75], [-98, 75], 1.55, P), { tone: 'mid', free: true }));
  parts.push(L(k.lineOnTop([-148, 79], [-110, 79], 1.55, P), { tone: 'lo', free: true }));
  parts.push(L(k.lineOnTop([-148, 83], [-122, 83], 1.55, P), { tone: 'faint', free: true }));

  // Linkage conduit from tree bay to Breadcrumb Hopper & Depth Dial
  parts.push(
    k.wireSvg(at([GANTRY_X_MAX, -26, 2]), at([HOPPER_PLAN.x, HOPPER_Y, 4]), {
      via: [at([60, -28, 1.5])],
      tone: 'mid',
      size: 1.3,
    }),
  );
  parts.push(
    k.wireSvg(at([HOPPER_X, HOPPER_PLAN.y + HOPPER_PLAN.d, 4]), at([DIAL_POS[0], DIAL_POS[1] - DIAL_R, 4]), {
      via: [at([114, 10, 1.5])],
      tone: 'mid',
      size: 1.3,
    }),
  );

  return parts.join('');
}

/** Back gantry stanchions & back X-rail (drawn behind tree pedestals) */
export function buildGantryBackFrame(): string {
  const parts: string[] = [];
  // Back two gantry columns
  for (const cx of [GANTRY_X_MIN, GANTRY_X_MAX]) {
    parts.push(S(k.cylinder(cx, GANTRY_Y_BACK, 3.8, 0, GANTRY_Z, P, 18, 0.3), { tone: 'mid' }));
  }
  // Back X-rail bar
  const backBar: Plan = {
    x: GANTRY_X_MIN - 3,
    y: GANTRY_Y_BACK - 3,
    w: GANTRY_X_MAX - GANTRY_X_MIN + 6,
    d: 6,
    r: 1.8,
  };
  parts.push(S(k.slabOf(backBar, GANTRY_Z - 4, 5.5, P, 6, 0.4), { tone: 'mid' }));
  return parts.join('');
}

/** 7-node Binary Tree Rack with connecting struts & focus/ancestor/shared-subtree hierarchy */
export function buildBinaryTreeRack(state: ZipperState): string {
  const parts: string[] = [];
  const fullRoot = reconstructFullTree(state);
  const allNodes = collectNodes(fullRoot);
  const focusSubtree = collectSubtreeIds(state.focus);
  const ancestorIds = new Set(state.crumbs.map((c) => c.parentId));

  // Structural isometric struts connecting parent -> children along baseplate
  function drawEdges(node: TreeNode) {
    for (const child of [node.left, node.right]) {
      if (!child) continue;
      const inFocus = focusSubtree.has(node.id) && focusSubtree.has(child.id);
      parts.push(
        L(k.segment([node.pos[0], node.pos[1], 3], [child.pos[0], child.pos[1], 3], P), {
          tone: inFocus ? 'hi' : 'lo',
          dashed: ancestorIds.has(node.id),
        }),
      );
      drawEdges(child);
    }
  }
  drawEdges(fullRoot);

  // Paint pedestals strictly back-to-front using depthOf!
  const sorted = [...allNodes].sort(
    (a, b) => k.depthOf([a.pos[0], a.pos[1], 0], P) - k.depthOf([b.pos[0], b.pos[1], 0], P),
  );

  for (const node of sorted) {
    const [nx, ny] = node.pos;
    const isFocus = node.id === state.focus.id;
    const inFocusSubtree = focusSubtree.has(node.id);
    const isAncestor = ancestorIds.has(node.id);
    const isModified = state.modifiedIds.has(node.id);

    // Base collar socket
    parts.push(
      S(k.cylinder(nx, ny, 14.5, 0, 3.8, P, 24, 0.35), {
        tone: isFocus ? 'mid' : 'lo',
      }),
    );

    // Cylindrical node pedestal
    parts.push(
      S(k.cylinder(nx, ny, 11.5, 3.8, node.zHeight, P, 28, 0.65), {
        tone: isFocus ? 'hi' : isAncestor ? 'lo' : inFocusSubtree ? 'hi' : 'mid',
        lit: isFocus,
        halo: isFocus,
        crease: 'lo',
      }),
    );

    // Top ring indicator for modified or focused node
    if (isFocus || isModified) {
      parts.push(
        L(k.ring(nx, ny, 9.2, 3.95 + node.zHeight, P, 24), {
          tone: isModified ? 'green' : 'lit',
        }),
      );
    }

    // Node numeric value engraved on pedestal cap
    const textOffset = node.value >= 10 ? -6.5 : -3.5;
    parts.push(
      k.faceTextSvg(k.topMatrix([nx + textOffset, ny + 3], 4.1 + node.zHeight, P, 'x'), String(node.value), {
        size: 6.2,
        tone: isFocus ? 'hi' : isAncestor ? 'lo' : 'mid',
      }),
    );
  }

  return parts.join('');
}

/** Front gantry stanchions & front X-rail (drawn after tree nodes) */
export function buildGantryFrontFrame(): string {
  const parts: string[] = [];
  for (const cx of [GANTRY_X_MIN, GANTRY_X_MAX]) {
    parts.push(S(k.cylinder(cx, GANTRY_Y_FRONT, 3.8, 0, GANTRY_Z, P, 18, 0.3), { tone: 'mid' }));
  }
  const frontBar: Plan = {
    x: GANTRY_X_MIN - 3,
    y: GANTRY_Y_FRONT - 3,
    w: GANTRY_X_MAX - GANTRY_X_MIN + 6,
    d: 6,
    r: 1.8,
  };
  parts.push(S(k.slabOf(frontBar, GANTRY_Z - 4, 5.5, P, 6, 0.4), { tone: 'mid' }));
  return parts.join('');
}

/** Moving Y-bridge beam built at X=0 reference (slides along X via translateAlong) */
export function buildCraneYBridge(): string {
  const bridge: Plan = {
    x: -6,
    y: GANTRY_Y_BACK - 3,
    w: 12,
    d: GANTRY_Y_FRONT - GANTRY_Y_BACK + 6,
    r: 2.5,
  };
  return S(k.slabOf(bridge, GANTRY_Z + 1, 6.5, P, 6, 0.5), {
    tone: 'hi',
    crease: 'lo',
  });
}

/** Moving magnetic focus trolley & stamping jib built at (0,0,0) reference */
export function buildCraneTrolley(): string {
  const parts: string[] = [];
  const carriage: Plan = { x: -12, y: -12, w: 24, d: 24, r: 3.5 };
  parts.push(
    S(k.slabOf(carriage, GANTRY_Z - 2, 11, P, 6, 0.6), {
      tone: 'hi',
      lit: true,
    }),
  );
  // Top knurled focus wheel on trolley
  parts.push(
    S(k.cylinder(0, 0, 7.5, GANTRY_Z + 9, 6, P, 22, 0.5), {
      tone: 'hi',
      inner: L(k.knurl(0, 0, 7.5, GANTRY_Z + 10, GANTRY_Z + 14, 18, P, 0.3), { tone: 'mid' }),
    }),
  );
  return parts.join('');
}

/** Vertical stamping plunger under the trolley (built at X=0, Y=0, Z=0 reference) */
export function buildCranePlunger(): string {
  return (
    S(k.cylinder(0, 0, 7.5, 0, 5.5, P, 22, 0.5), { tone: 'hi', lit: true }) +
    S(k.cylinder(0, 0, 2.8, 5.5, 22, P, 14, 0.25), { tone: 'mid' })
  );
}

/** Breadcrumb Hopper Magazine back frame + stacked Crumb trays + front rails */
export function buildHopperBackFrame(): string {
  const parts: string[] = [];
  parts.push(S(k.slabOf(HOPPER_PLAN, 0, 6.5, P, 6, 0.6), { tone: 'mid', crease: 'lo' }));
  parts.push(L(k.planOutline(k.insetPlan(HOPPER_PLAN, 4), 6.7, P, 6), { tone: 'faint' }));

  const backCols: Plane[] = [
    [HOPPER_PLAN.x + 5, HOPPER_PLAN.y + 5],
    [HOPPER_PLAN.x + HOPPER_PLAN.w - 5, HOPPER_PLAN.y + 5],
  ];
  for (const [cx, cy] of byDepth(backCols)) {
    parts.push(S(k.cylinder(cx, cy, 3.2, 6.5, HOPPER_H, P, 16, 0.3), { tone: 'mid' }));
  }
  return parts.join('');
}

/** Physical Crumb trays sitting inside the Breadcrumb Hopper (bottom = oldest, top = most recent) */
export function buildCrumbTrays(crumbs: CrumbEntry[]): string {
  const parts: string[] = [];
  // Bottom follower platen
  const followerZ = 14 - crumbs.length * 2.5;
  const spring = coilZ(HOPPER_X, HOPPER_Y, 6.5, followerZ, 8, 3, 12);
  parts.push(L(spring.back, { tone: 'lo' }));
  parts.push(L(spring.front, { tone: 'mid' }));

  const platen: Plan = { x: HOPPER_X - 20, y: HOPPER_Y - 14, w: 40, d: 28, r: 2.5 };
  parts.push(S(k.slabOf(platen, followerZ, 4, P, 6, 0.4), { tone: 'lo' }));

  // Stack crumbs from bottom (oldest) to top (head of Breadcrumbs list)
  const bottomUp = [...crumbs].reverse();
  bottomUp.forEach((crumb, idx) => {
    const z0 = followerZ + 4.4 + idx * 16;
    const isTop = idx === bottomUp.length - 1;
    const tray: Plan = { x: HOPPER_X - 21, y: HOPPER_Y - 15, w: 42, d: 30, r: 3 };
    parts.push(
      S(k.slabOf(tray, z0, 14, P, 6, 0.55), {
        tone: isTop ? 'hi' : 'mid',
        lit: isTop,
        halo: isTop,
      }),
    );
    const shortTag = `${crumb.dir === 'LeftCrumb' ? 'L' : 'R'}:${crumb.parentVal}`;
    parts.push(
      k.faceTextSvg(k.topMatrix([HOPPER_X - 11, HOPPER_Y + 3], z0 + 14.3, P, 'x'), shortTag, {
        size: 5.8,
        tone: 'hi',
      }),
    );
  });

  if (crumbs.length === 0) {
    parts.push(
      k.faceTextSvg(k.topMatrix([HOPPER_X - 12, HOPPER_Y + 3], followerZ + 4.4, P, 'x'), '[]', {
        size: 6,
        tone: 'lo',
      }),
    );
  }

  return parts.join('');
}

export function buildHopperFrontFrame(): string {
  const parts: string[] = [];
  const frontCols: Plane[] = [
    [HOPPER_PLAN.x + 5, HOPPER_PLAN.y + HOPPER_PLAN.d - 5],
    [HOPPER_PLAN.x + HOPPER_PLAN.w - 5, HOPPER_PLAN.y + HOPPER_PLAN.d - 5],
  ];
  for (const [cx, cy] of byDepth(frontCols)) {
    parts.push(S(k.cylinder(cx, cy, 3.2, 6.5, HOPPER_H, P, 16, 0.3), { tone: 'mid' }));
  }
  // Open-top collar rim
  parts.push(
    L(k.planOutline(k.insetPlan(HOPPER_PLAN, 2), 6.5 + HOPPER_H, P, 6), { tone: 'hi' }),
  );
  parts.push(
    k.faceTextSvg(
      k.topMatrix([HOPPER_PLAN.x + 8, HOPPER_PLAN.y + HOPPER_PLAN.d + 8], 0.4, P, 'x'),
      'CRUMBS',
      { size: 4.5, tone: 'lo' },
    ),
  );
  return parts.join('');
}

/** Front-right Tree Depth Dial Gauge */
export function buildDepthDial(): string {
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
  const ticks = k.radialTicks(dx, dy, DIAL_R - 3.5, 12, 6, DIAL_TOP + 0.25, [2.0, 3.8], P, startAngle, spanAngle);
  parts.push(L(ticks.minor, { tone: 'lo' }));
  parts.push(L(ticks.major, { tone: 'hi' }));

  parts.push(D([at([dx, dy, DIAL_TOP + 0.6])], { size: 1.4, tone: 'hi' }));
  parts.push(
    k.faceTextSvg(k.topMatrix([dx - 11, dy + 10], DIAL_TOP + 0.3, P, 'x'), 'DEPTH', {
      size: 4.3,
      tone: 'lo',
    }),
  );
  return parts.join('');
}

export function depthNeedlePath(depth: number): string {
  const [dx, dy] = DIAL_POS;
  const frac = Math.max(0, Math.min(2, depth)) / 2;
  const angle = ((-210 + frac * 240) * Math.PI) / 180;
  const r = DIAL_R - 5.2;
  const tail = 3.5;
  return k.pathOf([
    at([dx - Math.cos(angle) * tail, dy - Math.sin(angle) * tail, DIAL_TOP + 0.45]),
    at([dx + Math.cos(angle) * r, dy + Math.sin(angle) * r, DIAL_TOP + 0.45]),
  ]);
}
