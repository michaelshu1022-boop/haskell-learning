export type FoldAlgorithm = 'foldl' | 'foldlPrime' | 'foldr';

export type FoldOperatorId = 'sub' | 'add' | 'cons' | 'append' | 'and' | 'or' | 'const';

export type FoldPhase =
  | 'init'
  | 'build-thunk'
  | 'strict-eval'
  | 'unfold'
  | 'base-case'
  | 'reduce'
  | 'stream-yield'
  | 'short-circuit'
  | 'done'
  | 'diverged';

export type TerminalStatus = 'done' | 'short-circuit' | 'streaming' | 'diverged';

export type ExprTokenKind =
  | 'paren-open'
  | 'paren-close'
  | 'op'
  | 'func'
  | 'keyword'
  | 'value'
  | 'thunk'
  | 'list'
  | 'ellipsis'
  | 'punct'
  | 'space';

export interface ExprToken {
  text: string;
  kind: ExprTokenKind;
  depth?: number;
  isRedex?: boolean;
}

export type TreeNodeKind =
  | 'thunk'
  | 'redex'
  | 'whnf'
  | 'call'
  | 'cons'
  | 'pruned'
  | 'diverged'
  | 'leaf';

export interface TreeNode {
  id: string;
  label: string;
  sublabel?: string;
  kind: TreeNodeKind;
  children?: TreeNode[];
}

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  sublabel?: string;
  kind: TreeNodeKind;
  depth: number;
}

export interface LayoutEdge {
  id: string;
  fromId: string;
  toId: string;
  d: string;
  kind: TreeNodeKind;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  viewBoxWidth: number;
  viewBoxHeight: number;
}

export interface FoldTraceFrame {
  step: number;
  algorithm: FoldAlgorithm;
  phase: FoldPhase;
  phaseLabel: string;
  expression: string;
  tokens: ExprToken[];
  explanation: string;
  detailNote?: string;
  heapThunks: number;
  maxHeapThunks: number;
  stackDepth: number;
  consumedCount: number;
  remainingPreview: string;
  activeRedex?: string;
  resultValue?: string;
  tree: TreeNode;
  isTerminal: boolean;
  terminalStatus?: TerminalStatus;
}

export interface FoldAlgorithmTrace {
  algorithm: FoldAlgorithm;
  displayName: string;
  chineseTitle: string;
  signature: string;
  haskellCall: string;
  frames: FoldTraceFrame[];
  peakThunks: number;
  peakStack: number;
  finalStatus: TerminalStatus;
  finalResult: string;
  spaceComplexity: string;
  verdict: string;
}

export interface FoldSimulationConfig {
  operator: FoldOperatorId;
  elements: string[];
  initialValue: string;
  infinite: boolean;
  streamTake?: number;
}

export interface FoldComparisonResult {
  config: FoldSimulationConfig;
  foldl: FoldAlgorithmTrace;
  foldlPrime: FoldAlgorithmTrace;
  foldr: FoldAlgorithmTrace;
  maxSteps: number;
  keyTakeaway: string;
}

export interface FoldOperatorMeta {
  id: FoldOperatorId;
  label: string;
  symbol: string;
  foldlOpDisplay: string;
  foldrOpDisplay: string;
  valueKind: 'int' | 'bool' | 'string' | 'list-int';
  defaultInitial: string;
  defaultElements: string[];
  defaultInfiniteElements: string[];
  lazyInSecondArg: boolean;
  guardedConstructor: boolean;
  typeNote: string;
  description: string;
}

export interface FoldPreset {
  id: string;
  title: string;
  badge: string;
  subtitle: string;
  insight: string;
  config: FoldSimulationConfig;
}

export const FOLD_OPERATORS: Record<FoldOperatorId, FoldOperatorMeta> = {
  sub: {
    id: 'sub',
    label: '减法 (-)',
    symbol: '-',
    foldlOpDisplay: '(-)',
    foldrOpDisplay: '(-)',
    valueKind: 'int',
    defaultInitial: '0',
    defaultElements: ['1', '2', '3', '4'],
    defaultInfiniteElements: ['1', '2', '3', '4'],
    lazyInSecondArg: false,
    guardedConstructor: false,
    typeNote: '(-) :: Num a => a -> a -> a（非结合、非交换）',
    description: '非结合二元运算：左括号与右括号产生完全不同的结果。',
  },
  add: {
    id: 'add',
    label: '加法 (+)',
    symbol: '+',
    foldlOpDisplay: '(+)',
    foldrOpDisplay: '(+)',
    valueKind: 'int',
    defaultInitial: '0',
    defaultElements: ['1', '2', '3', '4', '5'],
    defaultInfiniteElements: ['1', '2', '3', '4', '5'],
    lazyInSecondArg: false,
    guardedConstructor: false,
    typeNote: '(+) :: Num a => a -> a -> a（双参数严格）',
    description: '满足结合律，但 foldl 会在堆上堆积 O(n) Thunk，foldl\' 用 seq 保持 O(1) 空间。',
  },
  and: {
    id: 'and',
    label: '逻辑与 (&&)',
    symbol: '&&',
    foldlOpDisplay: '(&&)',
    foldrOpDisplay: '(&&)',
    valueKind: 'bool',
    defaultInitial: 'True',
    defaultElements: ['True', 'False', 'True', 'True'],
    defaultInfiniteElements: ['True', 'False'],
    lazyInSecondArg: true,
    guardedConstructor: false,
    typeNote: '(&&) :: Bool -> Bool -> Bool（False && _ = False 对第二参数惰性）',
    description: '遇到 False 时对第二参数完全不求值，foldr 可在无限列表上瞬间短路。',
  },
  or: {
    id: 'or',
    label: '逻辑或 (||)',
    symbol: '||',
    foldlOpDisplay: '(||)',
    foldrOpDisplay: '(||)',
    valueKind: 'bool',
    defaultInitial: 'False',
    defaultElements: ['False', 'True', 'False', 'False'],
    defaultInfiniteElements: ['False', 'True'],
    lazyInSecondArg: true,
    guardedConstructor: false,
    typeNote: '(||) :: Bool -> Bool -> Bool（True || _ = True 对第二参数惰性）',
    description: '遇到 True 时立即短路返回，foldr 无需触碰剩余无限尾部。',
  },
  cons: {
    id: 'cons',
    label: '列表构造 (:)',
    symbol: ':',
    foldlOpDisplay: '(flip (:))',
    foldrOpDisplay: '(:)',
    valueKind: 'list-int',
    defaultInitial: '[]',
    defaultElements: ['1', '2', '3', '4'],
    defaultInfiniteElements: ['1', '2', '3', '4'],
    lazyInSecondArg: true,
    guardedConstructor: true,
    typeNote: '(:) :: a -> [a] -> [a]；左折叠需 flip (:) :: [a] -> a -> [a]',
    description: 'foldr (:) [] 保持原序并支持无限流按需产出；foldl (flip (:)) 反转列表且必须遍历到底。',
  },
  append: {
    id: 'append',
    label: '拼接 (++)',
    symbol: '++',
    foldlOpDisplay: '(++)',
    foldrOpDisplay: '(++)',
    valueKind: 'string',
    defaultInitial: '""',
    defaultElements: ['"H"', '"a"', '"s"', '"k"'],
    defaultInfiniteElements: ['"H"', '"a"', '"s"', '"k"'],
    lazyInSecondArg: true,
    guardedConstructor: true,
    typeNote: '(++) :: [a] -> [a] -> [a]（对第一参数逐元匹配，对第二参数惰性）',
    description: '左嵌套 ((a ++ b) ++ c) 反复重扫左侧导致 O(n²) 开销；右嵌套线性且可流式消费。',
  },
  const: {
    id: 'const',
    label: '常函数 const',
    symbol: 'const',
    foldlOpDisplay: 'const',
    foldrOpDisplay: 'const',
    valueKind: 'int',
    defaultInitial: '0',
    defaultElements: ['10', '20', '30', '40'],
    defaultInfiniteElements: ['10', '20', '30', '40'],
    lazyInSecondArg: true,
    guardedConstructor: false,
    typeNote: 'const :: a -> b -> a（const x _ = x，完全丢弃第二参数）',
    description: 'foldr const 在首元素直接短路返回首元素；foldl const 遍历全表最终退回初始值 z。',
  },
};

export const FOLD_PRESETS: FoldPreset[] = [
  {
    id: 'sub-trap',
    title: '减法括号陷阱',
    badge: '左结合 vs 右结合',
    subtitle: '(-) 作用在 [1, 2, 3, 4]，初始值 z = 0',
    insight: 'foldl (-) 0 [1,2,3,4] = (((0-1)-2)-3)-4 = -10，而 foldr (-) 0 [1,2,3,4] = 1-(2-(3-(4-0))) = -2。',
    config: {
      operator: 'sub',
      elements: ['1', '2', '3', '4'],
      initialValue: '0',
      infinite: false,
    },
  },
  {
    id: 'thunk-leak',
    title: 'Thunk 空间泄漏',
    badge: 'O(n) 堆堆积 vs O(1)',
    subtitle: '(+) 作用在 [1, 2, 3, 4, 5]，初始值 z = 0',
    insight: '三者数学结果同为 15，但 foldl 在求值前筑起深度 5 的 Thunk 塔；foldl\' 借助 seq 每步立即坍缩到 WHNF，恒定 O(1) 空间。',
    config: {
      operator: 'add',
      elements: ['1', '2', '3', '4', '5'],
      initialValue: '0',
      infinite: false,
    },
  },
  {
    id: 'infinite-short-circuit',
    title: '无限列表短路',
    badge: '惰性短路 vs 发散',
    subtitle: '(&&) 作用在 True : False : repeat True，z = True',
    insight: 'foldr 展开至 False && <thunk> 时立刻短路返回 False；foldl 与 foldl\' 必须追到 [] 基例，在无限列表上永远发散。',
    config: {
      operator: 'and',
      elements: ['True', 'False'],
      initialValue: 'True',
      infinite: true,
    },
  },
  {
    id: 'list-stream',
    title: '列表重建与流式消费',
    badge: '惰性守卫递归',
    subtitle: '(:) / flip (:) 作用在无限列表 [1..]（take 4）',
    insight: 'foldr (:) [] 每步产出 (:) 构造子，take 4 可按需消费 1:2:3:4:<thunk>；切换为有限列表还可对比原序 vs 反转。',
    config: {
      operator: 'cons',
      elements: ['1', '2', '3', '4'],
      initialValue: '[]',
      infinite: true,
      streamTake: 4,
    },
  },
  {
    id: 'string-append',
    title: '字符串拼接方向',
    badge: 'O(n²) vs O(n) 惰性',
    subtitle: '(++) 作用在 ["H", "a", "s", "k"]，z = ""',
    insight: '左折叠构造 (((("" ++ "H") ++ "a") ++ "s") ++ "k") 导致左侧前缀被重复扫描；右折叠由外向内产出首字符，线性且可流式读取。',
    config: {
      operator: 'append',
      elements: ['"H"', '"a"', '"s"', '"k"'],
      initialValue: '""',
      infinite: false,
    },
  },
];

// ---------------------------------------------------------------------------
// Input sanitization & value helpers
// ---------------------------------------------------------------------------

function wrapNegative(val: string): string {
  const trimmed = val.trim();
  if (/^-\d+(?:\.\d+)?$/.test(trimmed)) {
    return `(${trimmed})`;
  }
  return trimmed;
}

function quoteHaskellString(s: string): string {
  const escaped = s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function parseIntSafe(raw: string, fallback = 0): number {
  const cleaned = raw.trim().replace(/^\((.*)\)$/, '$1');
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseBoolSafe(raw: string, fallback = true): boolean {
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'true' || lowered === 't' || lowered === '1') return true;
  if (lowered === 'false' || lowered === 'f' || lowered === '0') return false;
  return fallback;
}

function normalizeStringLiteral(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed;
  }
  const escaped = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function unquoteString(lit: string): string {
  const trimmed = lit.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function parseIntListLiteral(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const inner = trimmed.replace(/^\[/, '').replace(/\]$/, '').trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((s) => String(parseIntSafe(s, 0)));
}

function formatIntList(items: string[]): string {
  return `[${items.join(', ')}]`;
}

export function normalizeConfig(raw: FoldSimulationConfig): FoldSimulationConfig {
  const meta = FOLD_OPERATORS[raw.operator];
  const maxFinite = 6;
  const srcElements = raw.elements.slice(0, maxFinite);

  let elements: string[];
  let initialValue: string;

  if (meta.valueKind === 'int') {
    elements = srcElements.map((e) => String(parseIntSafe(e, 0)));
    initialValue = String(parseIntSafe(raw.initialValue, parseIntSafe(meta.defaultInitial, 0)));
  } else if (meta.valueKind === 'bool') {
    elements = srcElements.map((e) => (parseBoolSafe(e, true) ? 'True' : 'False'));
    initialValue = parseBoolSafe(raw.initialValue, parseBoolSafe(meta.defaultInitial, true))
      ? 'True'
      : 'False';
  } else if (meta.valueKind === 'string') {
    elements = srcElements.map((e) => normalizeStringLiteral(e));
    initialValue = normalizeStringLiteral(raw.initialValue ?? '""');
  } else {
    // list-int (cons)
    elements = srcElements.map((e) => String(parseIntSafe(e, 1)));
    initialValue = formatIntList(parseIntListLiteral(raw.initialValue || '[]'));
  }

  return {
    operator: raw.operator,
    elements,
    initialValue,
    infinite: raw.infinite,
    streamTake: raw.streamTake ?? 4,
  };
}

interface InfiniteIntRule {
  kind: 'unit' | 'arith' | 'prefix-unit';
  nums: number[];
  step: number;
}

function getInfiniteIntRule(base: string[]): InfiniteIntRule {
  const nums = base.map((v) => parseIntSafe(v, 1));
  if (nums.length <= 1) {
    return { kind: 'unit', nums: nums.length === 1 ? nums : [1], step: 1 };
  }
  const isUnitStep = nums.every((n, i) => (i === 0 ? true : n - nums[i - 1] === 1));
  if (isUnitStep) {
    return { kind: 'unit', nums, step: 1 };
  }
  const d = nums[1] - nums[0];
  const isArith = nums.every((n, i) => (i < 2 ? true : n - nums[i - 1] === d));
  if (isArith) {
    return { kind: 'arith', nums, step: d };
  }
  // Non-arithmetic prefix (e.g. [1, 3, 7]): extrapolate tail with +1 matching `(1 : 3 : 7 : [8..])`
  return { kind: 'prefix-unit', nums, step: 1 };
}

/**
 * Generates an expanded preview array for infinite lists so we can step
 * through concrete elements before hitting divergence / streaming cutoff.
 */
function buildWorkingElements(config: FoldSimulationConfig, minCount = 5): string[] {
  if (!config.infinite) {
    return [...config.elements];
  }

  const base = [...config.elements];
  const meta = FOLD_OPERATORS[config.operator];

  if (base.length === 0) {
    base.push(...meta.defaultInfiniteElements);
  }

  const targetCount = Math.max(minCount, base.length + 3);
  const out = [...base];

  if (meta.valueKind === 'int' || meta.valueKind === 'list-int') {
    const rule = getInfiniteIntRule(base);
    let cur = rule.nums[rule.nums.length - 1] ?? 0;
    while (out.length < targetCount) {
      cur += rule.step;
      out.push(String(cur));
    }
  } else if (meta.valueKind === 'bool') {
    const repeatVal = config.operator === 'and' ? 'True' : 'False';
    while (out.length < targetCount) {
      out.push(repeatVal);
    }
  } else {
    const repeatStr = base[base.length - 1] ?? '"H"';
    while (out.length < targetCount) {
      out.push(repeatStr);
    }
  }

  return out;
}

function formatInfiniteListHaskell(config: FoldSimulationConfig): string {
  const meta = FOLD_OPERATORS[config.operator];
  const base = config.elements.length > 0 ? config.elements : meta.defaultInfiniteElements;

  if (meta.valueKind === 'int' || meta.valueKind === 'list-int') {
    const rule = getInfiniteIntRule(base);
    if (rule.kind === 'unit') {
      return `[${rule.nums[0]}..]`;
    }
    if (rule.kind === 'arith') {
      return `[${rule.nums[0]}, ${rule.nums[1]}..]`;
    }
    const last = rule.nums[rule.nums.length - 1] ?? 1;
    return `(${base.map(wrapNegative).join(' : ')} : [${last + 1}..])`;
  }

  if (meta.valueKind === 'bool') {
    const repeatVal = config.operator === 'and' ? 'True' : 'False';
    return `(${base.join(' : ')} : repeat ${repeatVal})`;
  }

  const repeatStr = base[base.length - 1] ?? '"H"';
  return `(${base.join(' : ')} : repeat ${repeatStr})`;
}

function formatRemainingList(
  config: FoldSimulationConfig,
  workingElements: string[],
  startIndex: number
): string {
  if (!config.infinite) {
    const rest = workingElements.slice(startIndex);
    return `[${rest.join(', ')}]`;
  }

  const meta = FOLD_OPERATORS[config.operator];
  if (startIndex === 0) {
    return formatInfiniteListHaskell(config);
  }

  const base = config.elements.length > 0 ? config.elements : meta.defaultInfiniteElements;

  if (meta.valueKind === 'bool') {
    const rep = config.operator === 'and' ? 'True' : 'False';
    if (startIndex >= base.length) {
      return `(repeat ${rep})`;
    }
    return `(${base.slice(startIndex).join(' : ')} : repeat ${rep})`;
  }

  if (meta.valueKind === 'int' || meta.valueKind === 'list-int') {
    const rule = getInfiniteIntRule(base);
    const first = parseIntSafe(workingElements[startIndex] ?? '1', 1);
    if (rule.kind === 'unit') {
      return `[${first}..]`;
    }
    if (rule.kind === 'arith') {
      return `[${first}, ${first + rule.step}..]`;
    }
    if (startIndex >= base.length) {
      return `[${first}..]`;
    }
    const last = rule.nums[rule.nums.length - 1] ?? 1;
    return `(${base.slice(startIndex).map(wrapNegative).join(' : ')} : [${last + 1}..])`;
  }

  const rep = base[base.length - 1] ?? '"H"';
  if (startIndex >= base.length) {
    return `(repeat ${rep})`;
  }
  return `(${base.slice(startIndex).join(' : ')} : repeat ${rep})`;
}

// ---------------------------------------------------------------------------
// Evaluation primitive
// ---------------------------------------------------------------------------

function evalBinary(
  op: FoldOperatorId,
  left: string,
  right: string,
  isLeftFold: boolean
): string {
  switch (op) {
    case 'sub':
      return String(parseIntSafe(left) - parseIntSafe(right));
    case 'add':
      return String(parseIntSafe(left) + parseIntSafe(right));
    case 'and':
      return parseBoolSafe(left) && parseBoolSafe(right) ? 'True' : 'False';
    case 'or':
      return parseBoolSafe(left) || parseBoolSafe(right) ? 'True' : 'False';
    case 'append':
      return `"${unquoteString(left)}${unquoteString(right)}"`;
    case 'const':
      return left;
    case 'cons': {
      // foldr uses (:): left is elem, right is list
      // foldl/foldl' uses flip (:): left is acc list, right is elem -> elem : acc
      if (isLeftFold) {
        const accList = parseIntListLiteral(left);
        const elem = String(parseIntSafe(right));
        return formatIntList([elem, ...accList]);
      } else {
        const elem = String(parseIntSafe(left));
        const accList = parseIntListLiteral(right);
        return formatIntList([elem, ...accList]);
      }
    }
  }
}

function formatBinaryExpr(
  op: FoldOperatorId,
  left: string,
  right: string,
  isLeftFold: boolean
): string {
  if (op === 'const') {
    return `const ${wrapNegative(left)} ${wrapNegative(right)}`;
  }
  if (op === 'cons') {
    if (isLeftFold) {
      return `flip (:) ${left} ${wrapNegative(right)}`;
    }
    return `${wrapNegative(left)} : ${right}`;
  }
  const sym = FOLD_OPERATORS[op].symbol;
  return `${wrapNegative(left)} ${sym} ${wrapNegative(right)}`;
}

// ---------------------------------------------------------------------------
// Expression Tokenizer (depth-aware parentheses + active redex highlight)
// ---------------------------------------------------------------------------

export function tokenizeExpression(expr: string, activeRedexSubstring?: string): ExprToken[] {
  const redexStart =
    activeRedexSubstring && activeRedexSubstring.length > 0
      ? expr.indexOf(activeRedexSubstring)
      : -1;
  const redexEnd = redexStart >= 0 ? redexStart + (activeRedexSubstring?.length ?? 0) : -1;

  const tokens: ExprToken[] = [];
  let depth = 0;
  let i = 0;

  const markRedex = (start: number, end: number) =>
    redexStart >= 0 && start >= redexStart && end <= redexEnd;

  while (i < expr.length) {
    const ch = expr[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < expr.length && /\s/.test(expr[j])) j++;
      tokens.push({
        text: expr.slice(i, j),
        kind: 'space',
        isRedex: markRedex(i, j),
      });
      i = j;
      continue;
    }

    // String literal
    if (ch === '"') {
      let j = i + 1;
      while (j < expr.length && expr[j] !== '"') {
        if (expr[j] === '\\' && j + 1 < expr.length) j += 2;
        else j++;
      }
      if (j < expr.length) j++;
      tokens.push({
        text: expr.slice(i, j),
        kind: 'value',
        isRedex: markRedex(i, j),
      });
      i = j;
      continue;
    }

    // Placeholder <thunk> or <...>
    if (ch === '<') {
      const close = expr.indexOf('>', i);
      if (close > i) {
        const j = close + 1;
        tokens.push({
          text: expr.slice(i, j),
          kind: 'thunk',
          isRedex: markRedex(i, j),
        });
        i = j;
        continue;
      }
    }

    // Special operator sections like (+), (-), (:), (++), (&&), (||)
    const sectionMatch = expr.slice(i).match(/^\((\+|\-|:|\+\+|&&|\|\|)\)/);
    if (sectionMatch) {
      const text = sectionMatch[0];
      tokens.push({
        text,
        kind: 'op',
        isRedex: markRedex(i, i + text.length),
      });
      i += text.length;
      continue;
    }

    // Negative literal in parens e.g. (-10)
    const negMatch = expr.slice(i).match(/^\(-\d+\)/);
    if (negMatch) {
      const text = negMatch[0];
      tokens.push({
        text,
        kind: 'value',
        isRedex: markRedex(i, i + text.length),
      });
      i += text.length;
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({
        text: '(',
        kind: 'paren-open',
        depth,
        isRedex: markRedex(i, i + 1),
      });
      depth++;
      i++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      tokens.push({
        text: ')',
        kind: 'paren-close',
        depth,
        isRedex: markRedex(i, i + 1),
      });
      i++;
      continue;
    }

    // Ellipsis ... or ..
    if (expr.startsWith('...', i) || expr.startsWith('..', i)) {
      const len = expr.startsWith('...', i) ? 3 : 2;
      tokens.push({
        text: expr.slice(i, i + len),
        kind: 'ellipsis',
        isRedex: markRedex(i, i + len),
      });
      i += len;
      continue;
    }

    // Multi-char operators
    if (
      expr.startsWith('++', i) ||
      expr.startsWith('&&', i) ||
      expr.startsWith('||', i) ||
      expr.startsWith('`seq`', i)
    ) {
      const text = expr.startsWith('`seq`', i) ? '`seq`' : expr.slice(i, i + 2);
      tokens.push({
        text,
        kind: text === '`seq`' ? 'keyword' : 'op',
        isRedex: markRedex(i, i + text.length),
      });
      i += text.length;
      continue;
    }

    // Single-char operators (handle unary minus carefully)
    if (ch === '-' && i + 1 < expr.length && /\d/.test(expr[i + 1])) {
      let j = i + 1;
      while (j < expr.length && /\d/.test(expr[j])) j++;
      tokens.push({
        text: expr.slice(i, j),
        kind: 'value',
        isRedex: markRedex(i, j),
      });
      i = j;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === ':' || ch === '=') {
      tokens.push({
        text: ch,
        kind: ch === '=' ? 'punct' : 'op',
        isRedex: markRedex(i, i + 1),
      });
      i++;
      continue;
    }

    // Brackets & commas
    if (ch === '[' || ch === ']' || ch === ',') {
      tokens.push({
        text: ch,
        kind: 'list',
        isRedex: markRedex(i, i + 1),
      });
      i++;
      continue;
    }

    // Identifiers & numbers
    const wordMatch = expr.slice(i).match(/^[A-Za-z0-9_']+/);
    if (wordMatch) {
      const text = wordMatch[0];
      let kind: ExprTokenKind = 'value';
      if (text === 'foldl' || text === "foldl'" || text === 'foldr' || text === 'take' || text === 'repeat') {
        kind = 'func';
      } else if (text === 'let' || text === 'in' || text === 'seq' || text === 'flip' || text === 'const') {
        kind = text === 'const' ? 'op' : 'keyword';
      } else if (/^\d+$/.test(text) || text === 'True' || text === 'False') {
        kind = 'value';
      } else if (text === 'acc' || text === "acc'") {
        kind = 'thunk';
      }
      tokens.push({
        text,
        kind,
        isRedex: markRedex(i, i + text.length),
      });
      i += text.length;
      continue;
    }

    // Fallback single char
    tokens.push({
      text: ch,
      kind: 'punct',
      isRedex: markRedex(i, i + 1),
    });
    i++;
  }

  return tokens;
}

// ---------------------------------------------------------------------------
// Tree builders for left-nested / strict / right-nested traces
// ---------------------------------------------------------------------------

function buildLeftThunkTree(
  op: FoldOperatorId,
  baseLabel: string,
  baseKind: TreeNodeKind,
  items: string[],
  highlightInnermost: boolean
): TreeNode {
  const opLabel = op === 'cons' ? 'flip (:)' : FOLD_OPERATORS[op].symbol;

  let current: TreeNode = {
    id: `l-base`,
    label: baseLabel,
    kind: baseKind,
  };

  for (let i = 0; i < items.length; i++) {
    const isInnermost = i === 0 && highlightInnermost;
    current = {
      id: `l-op-${i}`,
      label: opLabel,
      sublabel: isInnermost ? '归约中' : 'Thunk',
      kind: isInnermost ? 'redex' : 'thunk',
      children: [
        current,
        {
          id: `l-el-${i}`,
          label: items[i],
          kind: 'leaf',
        },
      ],
    };
  }

  return current;
}

function buildLeftThunkExpr(
  op: FoldOperatorId,
  baseExpr: string,
  items: string[]
): { expr: string; innermostExpr?: string } {
  let acc = baseExpr;
  let innermostExpr: string | undefined;

  for (let i = 0; i < items.length; i++) {
    const combined = `(${formatBinaryExpr(op, acc, items[i], true)})`;
    if (i === 0) {
      innermostExpr = combined;
    }
    acc = combined;
  }

  // Strip outermost parens if there are items and it's top-level
  if (items.length > 0 && acc.startsWith('(') && acc.endsWith(')')) {
    const stripped = acc.slice(1, -1);
    if (items.length === 1) {
      innermostExpr = stripped;
    }
    return { expr: stripped, innermostExpr };
  }
  return { expr: acc, innermostExpr };
}

function buildRightNestedTree(
  op: FoldOperatorId,
  unfoldedItems: string[],
  tailNode: TreeNode,
  highlightInnermost: boolean,
  isConstructorStream = false
): TreeNode {
  const opLabel = FOLD_OPERATORS[op].symbol;
  let current = tailNode;

  for (let i = unfoldedItems.length - 1; i >= 0; i--) {
    const isInnermost = i === unfoldedItems.length - 1 && highlightInnermost;
    let kind: TreeNodeKind = 'thunk';
    let sublabel: string | undefined = '等待右枝';

    if (isInnermost) {
      kind = 'redex';
      sublabel = '归约中';
    } else if (isConstructorStream) {
      kind = 'cons';
      sublabel = '已产出 WHNF';
    }

    current = {
      id: `r-op-${i}`,
      label: opLabel,
      sublabel,
      kind,
      children: [
        {
          id: `r-el-${i}`,
          label: unfoldedItems[i],
          kind: isConstructorStream ? 'whnf' : 'leaf',
        },
        current,
      ],
    };
  }

  return current;
}

function buildRightNestedExpr(
  op: FoldOperatorId,
  unfoldedItems: string[],
  tailExpr: string
): { expr: string; innermostExpr?: string } {
  let acc = tailExpr;
  let innermostExpr: string | undefined;

  for (let i = unfoldedItems.length - 1; i >= 0; i--) {
    const inner = formatBinaryExpr(op, unfoldedItems[i], acc, false);
    if (i === unfoldedItems.length - 1) {
      innermostExpr = i === 0 ? inner : `(${inner})`;
    }
    acc = i === 0 ? inner : `(${inner})`;
  }

  return { expr: acc, innermostExpr };
}

// ---------------------------------------------------------------------------
// 1. Simulate `foldl` (Lazy Left Fold)
// ---------------------------------------------------------------------------

function simulateFoldl(config: FoldSimulationConfig): FoldAlgorithmTrace {
  const meta = FOLD_OPERATORS[config.operator];
  const items = buildWorkingElements(config, 5);
  const opName = meta.foldlOpDisplay;
  const fullListExpr = formatRemainingList(config, items, 0);
  const initArg = wrapNegative(config.initialValue);
  const haskellCall = `foldl ${opName} ${initArg} ${fullListExpr}`;

  const frames: FoldTraceFrame[] = [];
  let maxThunks = 0;

  const pushFrame = (partial: Omit<FoldTraceFrame, 'step' | 'algorithm' | 'maxHeapThunks' | 'tokens'>, redexSub?: string) => {
    maxThunks = Math.max(maxThunks, partial.heapThunks);
    frames.push({
      ...partial,
      step: frames.length,
      algorithm: 'foldl',
      maxHeapThunks: maxThunks,
      tokens: tokenizeExpression(partial.expression, redexSub),
    });
  };

  // Step 0: Initial call
  pushFrame({
    phase: 'init',
    phaseLabel: '初始调用',
    expression: haskellCall,
    explanation: `开始执行惰性左折叠 foldl：每次递归把新算子塞进累加器位置，但不急于求值。`,
    detailNote: `定义：foldl f z (x:xs) = foldl f (f z x) xs`,
    heapThunks: 0,
    stackDepth: 0,
    consumedCount: 0,
    remainingPreview: fullListExpr,
    tree: {
      id: 'l-call-init',
      label: `foldl ${opName}`,
      sublabel: '待展开',
      kind: 'call',
      children: [
        { id: 'l-z-init', label: config.initialValue, sublabel: 'z', kind: 'whnf' },
        { id: 'l-list-init', label: fullListExpr, sublabel: '输入列表', kind: 'leaf' },
      ],
    },
    isTerminal: false,
  });

  // Empty finite list
  if (!config.infinite && items.length === 0) {
    pushFrame({
      phase: 'done',
      phaseLabel: '基例完成',
      expression: config.initialValue,
      explanation: `列表为空 []，直接命中基例 foldl _ z [] = z，返回 ${config.initialValue}。`,
      heapThunks: 0,
      stackDepth: 0,
      consumedCount: 0,
      remainingPreview: '[]',
      resultValue: config.initialValue,
      tree: {
        id: 'l-done-empty',
        label: config.initialValue,
        sublabel: 'WHNF 完成',
        kind: 'whnf',
      },
      isTerminal: true,
      terminalStatus: 'done',
    });

    return {
      algorithm: 'foldl',
      displayName: 'foldl',
      chineseTitle: '惰性左折叠',
      signature: 'foldl :: (b -> a -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: 0,
      peakStack: 0,
      finalStatus: 'done',
      finalResult: config.initialValue,
      spaceComplexity: 'O(1)',
      verdict: '空列表直接返回初始值。',
    };
  }

  // Expansion phase: build nested thunks
  const expandLimit = config.infinite ? 5 : items.length;
  for (let i = 0; i < expandLimit; i++) {
    const consumed = items.slice(0, i + 1);
    const remaining = formatRemainingList(config, items, i + 1);
    const { expr: accExpr } = buildLeftThunkExpr(config.operator, config.initialValue, consumed);
    const accWrapped = `(${accExpr})`;
    const expr = `foldl ${opName} ${accWrapped} ${remaining}`;

    const thunkTree = buildLeftThunkTree(config.operator, config.initialValue, 'leaf', consumed, false);

    pushFrame(
      {
        phase: 'build-thunk',
        phaseLabel: `堆积 Thunk #${i + 1}`,
        expression: expr,
        explanation: `消费元素 ${items[i]}：堆上分配新的未求值 Thunk，累加器外层再套一层括号（当前 Thunk 深度 = ${i + 1}）。`,
        detailNote: config.infinite
          ? `列表无尽头，foldl 无法停止构造更深的左嵌套 Thunk。`
          : `因为 Haskell 惰性求值，外层 foldl 尚未被要求返回最终值，累加器暂不计算。`,
        heapThunks: i + 1,
        stackDepth: 1,
        consumedCount: i + 1,
        remainingPreview: remaining,
        tree: {
          id: `l-call-${i + 1}`,
          label: `foldl ${opName}`,
          sublabel: `剩余 ${remaining}`,
          kind: 'call',
          children: [
            thunkTree,
            { id: `l-rem-${i + 1}`, label: remaining, sublabel: '尾部', kind: 'leaf' },
          ],
        },
        isTerminal: false,
      },
      accWrapped
    );
  }

  // Infinite list diverges!
  if (config.infinite) {
    const consumed = items.slice(0, expandLimit);
    const { expr: accExpr } = buildLeftThunkExpr(config.operator, config.initialValue, consumed);
    const expr = `foldl ${opName} ((... ${accExpr} ...)) <无限尾部>`;
    const thunkTree = buildLeftThunkTree(config.operator, config.initialValue, 'leaf', consumed, false);

    pushFrame({
      phase: 'diverged',
      phaseLabel: '无限发散 / 堆溢出',
      expression: expr,
      explanation: `发散（⊥）：foldl 必须遍历到 [] 才能交出累加器；在无限列表上永远无法终止，并持续堆积 Thunk 直至耗尽内存。`,
      detailNote: `即使运算符 ${opName} 具备短路性质（如 && 或 const），foldl 在抵达 [] 前也不会检视累加器内部。`,
      heapThunks: expandLimit + 1,
      stackDepth: 1,
      consumedCount: expandLimit,
      remainingPreview: '∞ 无限尾部',
      resultValue: '⊥ (发散 / 不终止)',
      tree: {
        id: 'l-diverged',
        label: '⊥ 无限发散',
        sublabel: '永远找不到 []',
        kind: 'diverged',
        children: [thunkTree],
      },
      isTerminal: true,
      terminalStatus: 'diverged',
    });

    return {
      algorithm: 'foldl',
      displayName: 'foldl',
      chineseTitle: '惰性左折叠',
      signature: 'foldl :: (b -> a -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: maxThunks,
      peakStack: 1,
      finalStatus: 'diverged',
      finalResult: '⊥ (发散)',
      spaceComplexity: 'O(∞) 堆泄漏',
      verdict: '无法终止：必须遍历至 []，不断堆积 Thunk。',
    };
  }

  // Base case reached: [] -> release the full thunk tower!
  const { expr: fullThunkExpr, innermostExpr: firstLeftRedex } = buildLeftThunkExpr(
    config.operator,
    config.initialValue,
    items
  );
  const fullThunkTree = buildLeftThunkTree(config.operator, config.initialValue, 'leaf', items, true);

  pushFrame(
    {
      phase: 'base-case',
      phaseLabel: '抵达 []，释放 Thunk 塔',
      expression: fullThunkExpr,
      explanation: `终于到达列表末尾 []！此时堆上残留深度为 ${items.length} 的巨大左嵌套 Thunk 塔，现在必须一路下潜到最内层才能开始归约。`,
      detailNote:
        config.operator === 'append'
          ? `注意左嵌套 (++)：每次外层拼接都需重新遍历整个左侧累计字符串，总开销 O(n²)。`
          : `求值栈必须依次压入 ${items.length} 层等待帧才能触及最内层表达式。`,
      heapThunks: items.length,
      stackDepth: items.length,
      consumedCount: items.length,
      remainingPreview: '[]',
      tree: fullThunkTree,
      isTerminal: false,
    },
    firstLeftRedex
  );

  // Reduction phase: collapse from innermost left outward
  let accVal = config.initialValue;
  for (let i = 0; i < items.length; i++) {
    const nextVal = evalBinary(config.operator, accVal, items[i], true);
    const redexRaw = formatBinaryExpr(config.operator, accVal, items[i], true);
    const remainingOps = items.slice(i + 1);
    const { expr: afterExpr } = buildLeftThunkExpr(config.operator, nextVal, remainingOps);
    const remainingThunks = remainingOps.length;
    const isLast = i === items.length - 1;

    const treeAfter: TreeNode = isLast
      ? {
          id: `l-final-val`,
          label: nextVal,
          sublabel: 'WHNF 结果',
          kind: 'whnf',
        }
      : buildLeftThunkTree(config.operator, nextVal, 'whnf', remainingOps, true);

    pushFrame(
      {
        phase: isLast ? 'done' : 'reduce',
        phaseLabel: isLast ? '归约完成' : `栈展开归约 (${i + 1}/${items.length})`,
        expression: afterExpr,
        explanation: isLast
          ? `最外层归约 ${redexRaw} → ${nextVal}，整座 Thunk 塔坍缩完毕！`
          : `归约最内层 Redex：${redexRaw} → ${nextVal}，剩余 ${remainingThunks} 层 Thunk 待坍缩。`,
        detailNote:
          config.operator === 'const' && !isLast
            ? `由于 const x _ = x 对第二参数惰性，外层 const 实际会依次丢弃右侧元素，最终退回初始值 ${config.initialValue}。`
            : undefined,
        heapThunks: remainingThunks,
        stackDepth: remainingThunks,
        consumedCount: items.length,
        remainingPreview: '[]',
        activeRedex: `${redexRaw} → ${nextVal}`,
        resultValue: isLast ? nextVal : undefined,
        tree: treeAfter,
        isTerminal: isLast,
        terminalStatus: isLast ? 'done' : undefined,
      },
      isLast ? nextVal : remainingOps.length > 0 ? buildLeftThunkExpr(config.operator, nextVal, remainingOps).innermostExpr : nextVal
    );

    accVal = nextVal;
  }

  return {
    algorithm: 'foldl',
    displayName: 'foldl',
    chineseTitle: '惰性左折叠',
    signature: 'foldl :: (b -> a -> b) -> b -> [a] -> b',
    haskellCall,
    frames,
    peakThunks: maxThunks,
    peakStack: items.length,
    finalStatus: 'done',
    finalResult: accVal,
    spaceComplexity: `O(n) 峰值 ${maxThunks} 个 Thunk`,
    verdict:
      config.operator === 'cons'
        ? `反转列表得 ${accVal}（存在 Thunk 堆积）。`
        : config.operator === 'append'
          ? `得到 ${accVal}，但左嵌套 (++) 为 O(n²) 开销。`
          : `求得 ${accVal}，但遍历期间堆积了 ${maxThunks} 层 Thunk 引发空间泄漏。`,
  };
}

// ---------------------------------------------------------------------------
// 2. Simulate `foldl'` (Strict Left Fold with `seq`)
// ---------------------------------------------------------------------------

function simulateFoldlPrime(config: FoldSimulationConfig): FoldAlgorithmTrace {
  const meta = FOLD_OPERATORS[config.operator];
  const items = buildWorkingElements(config, 5);
  const opName = meta.foldlOpDisplay;
  const fullListExpr = formatRemainingList(config, items, 0);
  const initArg = wrapNegative(config.initialValue);
  const haskellCall = `foldl' ${opName} ${initArg} ${fullListExpr}`;

  const frames: FoldTraceFrame[] = [];
  let maxThunks = 0;

  const pushFrame = (partial: Omit<FoldTraceFrame, 'step' | 'algorithm' | 'maxHeapThunks' | 'tokens'>, redexSub?: string) => {
    maxThunks = Math.max(maxThunks, partial.heapThunks);
    frames.push({
      ...partial,
      step: frames.length,
      algorithm: 'foldlPrime',
      maxHeapThunks: maxThunks,
      tokens: tokenizeExpression(partial.expression, redexSub),
    });
  };

  pushFrame({
    phase: 'init',
    phaseLabel: '初始调用',
    expression: haskellCall,
    explanation: `开始执行严格左折叠 foldl'（Data.List）：每处理一个元素，立刻用 seq 将新累加器强制求值到 WHNF。`,
    detailNote: `定义：foldl' f z (x:xs) = let z' = f z x in z' \`seq\` foldl' f z' xs`,
    heapThunks: 0,
    stackDepth: 0,
    consumedCount: 0,
    remainingPreview: fullListExpr,
    tree: {
      id: 'p-call-init',
      label: `foldl' ${opName}`,
      sublabel: 'O(1) 严格',
      kind: 'call',
      children: [
        { id: 'p-z-init', label: config.initialValue, sublabel: 'WHNF', kind: 'whnf' },
        { id: 'p-list-init', label: fullListExpr, sublabel: '输入列表', kind: 'leaf' },
      ],
    },
    isTerminal: false,
  });

  if (!config.infinite && items.length === 0) {
    pushFrame({
      phase: 'done',
      phaseLabel: '基例完成',
      expression: config.initialValue,
      explanation: `列表为空 []，直接返回初始值 ${config.initialValue}。`,
      heapThunks: 0,
      stackDepth: 0,
      consumedCount: 0,
      remainingPreview: '[]',
      resultValue: config.initialValue,
      tree: {
        id: 'p-done-empty',
        label: config.initialValue,
        sublabel: 'WHNF 完成',
        kind: 'whnf',
      },
      isTerminal: true,
      terminalStatus: 'done',
    });

    return {
      algorithm: 'foldlPrime',
      displayName: "foldl'",
      chineseTitle: '严格左折叠',
      signature: "foldl' :: (b -> a -> b) -> b -> [a] -> b",
      haskellCall,
      frames,
      peakThunks: 0,
      peakStack: 0,
      finalStatus: 'done',
      finalResult: config.initialValue,
      spaceComplexity: 'O(1)',
      verdict: '空列表直接返回初始值。',
    };
  }

  let accVal = config.initialValue;
  const stepLimit = config.infinite ? 4 : items.length;

  for (let i = 0; i < stepLimit; i++) {
    const elem = items[i];
    const remaining = formatRemainingList(config, items, i + 1);
    const redexRaw = formatBinaryExpr(config.operator, accVal, elem, true);
    const nextVal = evalBinary(config.operator, accVal, elem, true);

    // Sub-step A: seq forces the single transient thunk immediately
    const seqExpr = `let acc' = ${redexRaw} in acc' \`seq\` foldl' ${opName} acc' ${remaining}`;
    pushFrame(
      {
        phase: 'strict-eval',
        phaseLabel: `seq 强制求值 #${i + 1}`,
        expression: seqExpr,
        explanation: `消费元素 ${elem}：创建单层瞬态表达式 (${redexRaw})，seq 立即强制其求值到 WHNF，不让 Thunk 堆积！`,
        detailNote:
          config.operator === 'append'
            ? `WHNF 提示：seq 只将列表求值到最外层 (:) 构造子，左嵌套 (++) 的内部拼接依然保持 O(n²) 复制成本。`
            : `堆上最多只存在 1 个瞬态 Thunk，恒定 O(1) 空间。`,
        heapThunks: 1,
        stackDepth: 1,
        consumedCount: i + 1,
        remainingPreview: remaining,
        activeRedex: `${redexRaw} → ${nextVal}`,
        tree: {
          id: `p-seq-${i}`,
          label: 'seq 强制求值',
          sublabel: 'WHNF 坍缩',
          kind: 'call',
          children: [
            {
              id: `p-redex-${i}`,
              label: config.operator === 'cons' ? 'flip (:)' : meta.symbol,
              sublabel: '立即求值',
              kind: 'redex',
              children: [
                { id: `p-acc-${i}`, label: accVal, sublabel: '旧 acc', kind: 'whnf' },
                { id: `p-el-${i}`, label: elem, kind: 'leaf' },
              ],
            },
            { id: `p-rem-a-${i}`, label: remaining, sublabel: '后续尾部', kind: 'leaf' },
          ],
        },
        isTerminal: false,
      },
      redexRaw
    );

    // Sub-step B: Collapsed WHNF passed to next tail call
    accVal = nextVal;
    const nextCallExpr = `foldl' ${opName} ${wrapNegative(accVal)} ${remaining}`;
    pushFrame(
      {
        phase: 'reduce',
        phaseLabel: `WHNF 已坍缩 (${i + 1}/${config.infinite ? '∞' : items.length})`,
        expression: nextCallExpr,
        explanation: `累加器已严格坍缩为 ${accVal}，尾递归进入下一轮（当前堆上 Thunk = 0）。`,
        heapThunks: 0,
        stackDepth: 1,
        consumedCount: i + 1,
        remainingPreview: remaining,
        activeRedex: `acc' = ${accVal}`,
        tree: {
          id: `p-next-${i}`,
          label: `foldl' ${opName}`,
          sublabel: '尾递归 O(1)',
          kind: 'call',
          children: [
            { id: `p-whnf-${i}`, label: accVal, sublabel: 'WHNF 累加器', kind: 'whnf' },
            { id: `p-rem-b-${i}`, label: remaining, sublabel: '剩余列表', kind: 'leaf' },
          ],
        },
        isTerminal: false,
      },
      wrapNegative(accVal)
    );
  }

  if (config.infinite) {
    pushFrame({
      phase: 'diverged',
      phaseLabel: '恒定空间但无限循环',
      expression: `foldl' ${opName} ${wrapNegative(accVal)} <无限尾部>`,
      explanation: `发散（⊥）：foldl' 虽然把内存稳稳压在 O(1)（不会像 foldl 那样堆溢出），但它依然要一直扫描到 []，在无限列表上永不终止！`,
      detailNote: `核心结论：foldl' 解决的是有限列表的空间泄漏问题，而非无限列表的终止性问题。`,
      heapThunks: 1,
      stackDepth: 1,
      consumedCount: stepLimit,
      remainingPreview: '∞ 无限尾部',
      resultValue: '⊥ (无限循环)',
      tree: {
        id: 'p-diverged',
        label: '⊥ 无限循环',
        sublabel: 'O(1) 空间但永不终止',
        kind: 'diverged',
        children: [
          { id: 'p-div-acc', label: accVal, sublabel: '当前 acc', kind: 'whnf' },
          { id: 'p-div-tail', label: '∞', sublabel: '永无 []', kind: 'diverged' },
        ],
      },
      isTerminal: true,
      terminalStatus: 'diverged',
    });

    return {
      algorithm: 'foldlPrime',
      displayName: "foldl'",
      chineseTitle: '严格左折叠',
      signature: "foldl' :: (b -> a -> b) -> b -> [a] -> b",
      haskellCall,
      frames,
      peakThunks: maxThunks,
      peakStack: 1,
      finalStatus: 'diverged',
      finalResult: '⊥ (发散)',
      spaceComplexity: 'O(1) 空间 · 永不终止',
      verdict: '内存保持 O(1)，但在无限列表上同样因找不到 [] 而发散。',
    };
  }

  // Final base case
  pushFrame({
    phase: 'done',
    phaseLabel: '归约完成',
    expression: accVal,
    explanation: `命中基例 foldl' _ !z [] = z：累加器早已是求值完毕的 WHNF，直接零开销返回 ${accVal}！`,
    heapThunks: 0,
    stackDepth: 0,
    consumedCount: items.length,
    remainingPreview: '[]',
    resultValue: accVal,
    tree: {
      id: 'p-done',
      label: accVal,
      sublabel: 'WHNF 完成',
      kind: 'whnf',
    },
    isTerminal: true,
    terminalStatus: 'done',
  });

  return {
    algorithm: 'foldlPrime',
    displayName: "foldl'",
    chineseTitle: '严格左折叠',
    signature: "foldl' :: (b -> a -> b) -> b -> [a] -> b",
    haskellCall,
    frames,
    peakThunks: maxThunks,
    peakStack: 1,
    finalStatus: 'done',
    finalResult: accVal,
    spaceComplexity: 'O(1) 严格空间（峰值 1）',
    verdict:
      config.operator === 'append'
        ? `得到 ${accVal}，但左嵌套 (++) 仍有 O(n²) 扫描成本，字符串拼接推荐 foldr。`
        : config.operator === 'cons'
          ? `O(1) 辅助空间反转列表得 ${accVal}。`
          : `严格归约完成：全程 O(1) 空间得到 ${accVal}，避免了 Thunk 空间泄漏。`,
  };
}

// ---------------------------------------------------------------------------
// 3. Simulate `foldr` (Lazy Right Fold)
// ---------------------------------------------------------------------------

function simulateFoldr(config: FoldSimulationConfig): FoldAlgorithmTrace {
  const meta = FOLD_OPERATORS[config.operator];
  const streamTake = Math.max(0, Math.trunc(config.streamTake ?? 4));
  const items = buildWorkingElements(config, Math.max(5, streamTake + config.elements.length + 2));
  const opName = meta.foldrOpDisplay;
  const fullListExpr = formatRemainingList(config, items, 0);
  const initArg = wrapNegative(config.initialValue);
  const isStreamWrapped = config.infinite && meta.guardedConstructor;
  const rawCall = `foldr ${opName} ${initArg} ${fullListExpr}`;
  const haskellCall = isStreamWrapped ? `take ${streamTake} (${rawCall})` : rawCall;

  const frames: FoldTraceFrame[] = [];
  let maxThunks = 0;

  const pushFrame = (partial: Omit<FoldTraceFrame, 'step' | 'algorithm' | 'maxHeapThunks' | 'tokens'>, redexSub?: string) => {
    maxThunks = Math.max(maxThunks, partial.heapThunks);
    frames.push({
      ...partial,
      step: frames.length,
      algorithm: 'foldr',
      maxHeapThunks: maxThunks,
      tokens: tokenizeExpression(partial.expression, redexSub),
    });
  };

  pushFrame({
    phase: 'init',
    phaseLabel: '初始调用',
    expression: haskellCall,
    explanation: `开始执行惰性右折叠 foldr：由外向内把列表构造子 (:) 替换为 ${opName}，把 [] 替换为 ${config.initialValue}。`,
    detailNote: `定义：foldr f z (x:xs) = f x (foldr f z xs) —— 外层 f 拥有是否求值右枝的决定权！`,
    heapThunks: 0,
    stackDepth: 0,
    consumedCount: 0,
    remainingPreview: fullListExpr,
    tree: {
      id: 'r-call-init',
      label: `foldr ${opName}`,
      sublabel: isStreamWrapped ? `外层 take ${streamTake}` : '由外向内展开',
      kind: 'call',
      children: [
        { id: 'r-list-init', label: fullListExpr, sublabel: '输入列表', kind: 'leaf' },
        { id: 'r-z-init', label: config.initialValue, sublabel: 'z', kind: 'whnf' },
      ],
    },
    isTerminal: false,
  });

  // Empty finite list
  if (!config.infinite && items.length === 0) {
    pushFrame({
      phase: 'done',
      phaseLabel: '基例完成',
      expression: config.initialValue,
      explanation: `列表为空 []，直接命中 foldr _ z [] = z，返回 ${config.initialValue}。`,
      heapThunks: 0,
      stackDepth: 0,
      consumedCount: 0,
      remainingPreview: '[]',
      resultValue: config.initialValue,
      tree: {
        id: 'r-done-empty',
        label: config.initialValue,
        sublabel: 'WHNF 完成',
        kind: 'whnf',
      },
      isTerminal: true,
      terminalStatus: 'done',
    });

    return {
      algorithm: 'foldr',
      displayName: 'foldr',
      chineseTitle: '惰性右折叠',
      signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: 0,
      peakStack: 0,
      finalStatus: 'done',
      finalResult: config.initialValue,
      spaceComplexity: 'O(1)',
      verdict: '空列表直接返回初始值。',
    };
  }

  // -------------------------------------------------------------------------
  // Case A: Short-circuiting operators (&&, ||, const)
  // -------------------------------------------------------------------------
  if (config.operator === 'and' || config.operator === 'or' || config.operator === 'const') {
    const limit = config.infinite ? Math.max(items.length, 5) : items.length;
    for (let i = 0; i < limit; i++) {
      const elem = items[i];
      const remaining = formatRemainingList(config, items, i + 1);
      const tailCall = `foldr ${opName} ${initArg} ${remaining}`;
      const stepExpr = formatBinaryExpr(config.operator, elem, `(${tailCall})`, false);

      // Check whether this element triggers immediate short-circuit!
      const shortCircuits =
        config.operator === 'const' ||
        (config.operator === 'and' && elem === 'False') ||
        (config.operator === 'or' && elem === 'True');

      const shortResult =
        config.operator === 'const'
          ? elem
          : config.operator === 'and'
            ? 'False'
            : 'True';

      // Unfold 1 layer
      pushFrame(
        {
          phase: 'unfold',
          phaseLabel: `外层展开 #${i + 1}`,
          expression: stepExpr,
          explanation: `将首元素 ${elem} 抽出至外层：${formatBinaryExpr(config.operator, elem, '<thunk>', false)}，右枝暂不展开。`,
          heapThunks: 1,
          stackDepth: 1,
          consumedCount: i + 1,
          remainingPreview: remaining,
          tree: {
            id: `r-sc-op-${i}`,
            label: meta.symbol,
            sublabel: shortCircuits ? '可短路！' : '检查左参',
            kind: 'redex',
            children: [
              { id: `r-sc-el-${i}`, label: elem, sublabel: '已检视', kind: 'whnf' },
              {
                id: `r-sc-tail-${i}`,
                label: `foldr ${opName} ...`,
                sublabel: '未求值 Thunk',
                kind: 'thunk',
              },
            ],
          },
          isTerminal: false,
        },
        stepExpr
      );

      if (shortCircuits) {
        const ruleText =
          config.operator === 'const'
            ? `const ${wrapNegative(elem)} _ = ${elem}`
            : config.operator === 'and'
              ? 'False && _ = False'
              : 'True || _ = True';

        pushFrame(
          {
            phase: 'short-circuit',
            phaseLabel: '惰性短路终止！',
            expression: shortResult,
            explanation: `触发模式匹配 ${ruleText}！完全丢弃未求值的右枝（${remaining}），仅检查 ${i + 1} 个元素即刻返回 ${shortResult}！`,
            detailNote: config.infinite
              ? `哪怕尾部是无限列表，只要第二参数未被需求，Haskell 就永远不会展开它。`
              : `后续剩余元素 ${remaining} 从未被触碰。`,
            heapThunks: 0,
            stackDepth: 0,
            consumedCount: i + 1,
            remainingPreview: `${remaining}（已剪枝）`,
            activeRedex: `${formatBinaryExpr(config.operator, elem, '<thunk>', false)} → ${shortResult}`,
            resultValue: shortResult,
            tree: {
              id: `r-sc-done-${i}`,
              label: shortResult,
              sublabel: '短路返回',
              kind: 'whnf',
              children: [
                {
                  id: `r-sc-pruned-${i}`,
                  label: remaining,
                  sublabel: '剪枝 · 永不求值',
                  kind: 'pruned',
                },
              ],
            },
            isTerminal: true,
            terminalStatus: 'short-circuit',
          },
          shortResult
        );

        return {
          algorithm: 'foldr',
          displayName: 'foldr',
          chineseTitle: '惰性右折叠',
          signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
          haskellCall,
          frames,
          peakThunks: maxThunks,
          peakStack: 1,
          finalStatus: 'short-circuit',
          finalResult: shortResult,
          spaceComplexity: 'O(1) 常数空间',
          verdict: `仅检视 ${i + 1} 个元素即短路返回 ${shortResult}，剩余列表从未求值！`,
        };
      }

      // Non-short-circuiting element: True && y = y, False || y = y -> tail-like step!
      const simplifyRule =
        config.operator === 'and' ? 'True && y = y' : 'False || y = y';

      pushFrame(
        {
          phase: 'reduce',
          phaseLabel: `外层化简 #${i + 1}`,
          expression: tailCall,
          explanation: `应用规则 ${simplifyRule}：外层运算符直接消去，无需堆积栈帧，继续按需展开右侧 ${remaining}。`,
          heapThunks: 0,
          stackDepth: 1,
          consumedCount: i + 1,
          remainingPreview: remaining,
          activeRedex: `${elem} ${meta.symbol} y → y`,
          tree: {
            id: `r-sc-next-${i}`,
            label: `foldr ${opName}`,
            sublabel: 'O(1) 尾步进',
            kind: 'call',
            children: [
              { id: `r-sc-rem-${i}`, label: remaining, sublabel: '待检视', kind: 'leaf' },
              { id: `r-sc-z-${i}`, label: config.initialValue, sublabel: 'z', kind: 'whnf' },
            ],
          },
          isTerminal: false,
        },
        tailCall
      );
    }

    // If infinite list never hit a short-circuiting value (e.g. repeat True for &&)
    if (config.infinite) {
      pushFrame({
        phase: 'diverged',
        phaseLabel: '未遇短路值 · 持续扫描',
        expression: `foldr ${opName} ${initArg} <无限尾部>`,
        explanation: `无限列表中始终未出现触发短路的元素（如 ${config.operator === 'and' ? 'False' : 'True'}），因此 foldr 也会持续扫描下去（但保持 O(1) 空间）。`,
        heapThunks: 0,
        stackDepth: 1,
        consumedCount: limit,
        remainingPreview: '∞ 无限尾部',
        resultValue: '⊥ (未遇短路值)',
        tree: {
          id: 'r-sc-div',
          label: '⊥ 未遇短路元素',
          sublabel: '需包含短路值',
          kind: 'diverged',
        },
        isTerminal: true,
        terminalStatus: 'diverged',
      });

      return {
        algorithm: 'foldr',
        displayName: 'foldr',
        chineseTitle: '惰性右折叠',
        signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
        haskellCall,
        frames,
        peakThunks: maxThunks,
        peakStack: 1,
        finalStatus: 'diverged',
        finalResult: '⊥ (未遇短路值)',
        spaceComplexity: 'O(1)',
        verdict: `列表中缺少 ${config.operator === 'and' ? 'False' : 'True'}，无法触发短路。`,
      };
    }

    // Finite list exhausted without short-circuit -> base case z
    pushFrame({
      phase: 'done',
      phaseLabel: '基例完成',
      expression: config.initialValue,
      explanation: `全部元素检验完毕且未提前短路，命中基例 foldr _ z [] = z，返回 ${config.initialValue}。`,
      heapThunks: 0,
      stackDepth: 0,
      consumedCount: items.length,
      remainingPreview: '[]',
      resultValue: config.initialValue,
      tree: {
        id: 'r-sc-base-done',
        label: config.initialValue,
        sublabel: 'WHNF 完成',
        kind: 'whnf',
      },
      isTerminal: true,
      terminalStatus: 'done',
    });

    return {
      algorithm: 'foldr',
      displayName: 'foldr',
      chineseTitle: '惰性右折叠',
      signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: maxThunks,
      peakStack: 1,
      finalStatus: 'done',
      finalResult: config.initialValue,
      spaceComplexity: 'O(1)',
      verdict: `逐元化简，最终抵达基例返回 ${config.initialValue}。`,
    };
  }

  // -------------------------------------------------------------------------
  // Case B: Guarded Constructor Streaming (`:` and `++`)
  // -------------------------------------------------------------------------
  if (meta.guardedConstructor) {
    // Special exact char-stream semantics for `(++)` on infinite lists:
    // String = [Char], so `take k (foldr (++) z xs)` consumes at most `k` characters,
    // and diverges (⊥) if prefix + repeated tail cannot supply `k` characters (e.g. `repeat ""`).
    if (config.infinite && config.operator === 'append') {
      if (streamTake === 0) {
        pushFrame({
          phase: 'stream-yield',
          phaseLabel: '字符流消费完成 (take 0)',
          expression: '<未求值 Thunk>  -- take 0 => ""',
          explanation: 'take 0 无需索取任何字符，立即返回空串 ""，无限列表完全保持未求值状态。',
          detailNote: '在 Haskell 惰性语义下，take 0 _ = [] 对列表参数完全非严格，哪怕列表本身发散也会立刻返回 ""。',
          heapThunks: 1,
          stackDepth: 1,
          consumedCount: 0,
          remainingPreview: `${fullListExpr}（完全未展开）`,
          resultValue: '""',
          tree: {
            id: 'r-append-take0',
            label: '""',
            sublabel: 'take 0 立即返回',
            kind: 'whnf',
            children: [
              {
                id: 'r-append-take0-pruned',
                label: fullListExpr,
                sublabel: '保留为 Thunk · 无需展开',
                kind: 'pruned',
              },
            ],
          },
          isTerminal: true,
          terminalStatus: 'streaming',
        });

        return {
          algorithm: 'foldr',
          displayName: 'foldr',
          chineseTitle: '惰性右折叠',
          signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
          haskellCall,
          frames,
          peakThunks: 1,
          peakStack: 1,
          finalStatus: 'streaming',
          finalResult: '""',
          spaceComplexity: 'O(1) 惰性流式',
          verdict: 'take 0 无需展开任何元素，直接返回 ""。',
        };
      }

      const base = config.elements.length > 0 ? config.elements : meta.defaultInfiniteElements;
      const repeatLit = base[base.length - 1] ?? '"H"';
      const repeatText = unquoteString(repeatLit);
      const prefixText = base.map(unquoteString).join('');
      const willDiverge = repeatText.length === 0 && prefixText.length < streamTake;

      if (willDiverge) {
        const probeLimit = Math.min(items.length, Math.max(base.length + 2, 4));
        let collectedChars = '';
        for (let i = 0; i < probeLimit; i++) {
          const chunkLit = items[i] ?? repeatLit;
          const chunkText = unquoteString(chunkLit);
          collectedChars += chunkText;
          const unfolded = items.slice(0, i + 1);
          const remaining = formatRemainingList(config, items, i + 1);
          const tailExpr = `foldr ${opName} ${initArg} ${remaining}`;
          const { expr: nested } = buildRightNestedExpr('append', unfolded, `(${tailExpr})`);

          pushFrame(
            {
              phase: 'unfold',
              phaseLabel: `展开空串探测 #${i + 1}`,
              expression: nested,
              explanation:
                chunkText.length === 0
                  ? `展开元素 ""：由于 "" ++ ys = ys 不产出任何字符（当前已收集 ${collectedChars.length}/${streamTake} 字符），必须继续强迫后续无限尾部！`
                  : `展开前缀 ${chunkLit} 收集 ${chunkText.length} 个字符（已收集 ${collectedChars.length}/${streamTake} 字符），仍不足 ${streamTake} 个字符，继续展开尾部。`,
              detailNote: `String 即 [Char]：take ${streamTake} 要求逐个找到 ${streamTake} 个 (:) 字符构造子，空串 "" 无法提供任何字符。`,
              heapThunks: 1,
              stackDepth: 1,
              consumedCount: i + 1,
              remainingPreview: remaining,
              activeRedex: chunkText.length === 0 ? '"" ++ ys → ys（0 字符）' : `产出 ${chunkLit}`,
              tree: buildRightNestedTree(
                'append',
                unfolded,
                {
                  id: `r-append-div-tail-${i}`,
                  label: `foldr (++) ...`,
                  sublabel: '继续搜索字符',
                  kind: 'thunk',
                },
                false,
                chunkText.length > 0
              ),
              isTerminal: false,
            },
            chunkLit
          );
        }

        const unfolded = items.slice(0, probeLimit);
        const tree = buildRightNestedTree(
          'append',
          unfolded,
          {
            id: 'r-append-diverged',
            label: '⊥ 空串无限发散',
            sublabel: 'repeat "" 产出 0 字符',
            kind: 'diverged',
          },
          false,
          false
        );

        pushFrame({
          phase: 'diverged',
          phaseLabel: '空串无限发散 (⊥)',
          expression: `${unfolded.join(' ++ ')} ++ <无限 "" 尾部>  -- ⊥`,
          explanation:
            collectedChars.length === 0
              ? `发散（⊥）：在 Haskell 中 String 即 [Char]，take ${streamTake} 至少需要找到第 1 个字符；但前缀与重复尾部全为空串 ""（"" ++ ys = ys），永远找不到任何字符而无限循环！`
              : `发散（⊥）：前缀仅产出了 ${collectedChars.length} 个字符（${quoteHaskellString(collectedChars)}），后续无限重复尾部全为空串 ""（"" ++ ys = ys），take ${streamTake} 永远找不到第 ${collectedChars.length + 1} 个字符而发散！`,
          detailNote: `只有当无限流能持续产出非空字符时，take ${streamTake} (foldr (++) "" xs) 才会在有限步内终止。`,
          heapThunks: 1,
          stackDepth: 1,
          consumedCount: probeLimit,
          remainingPreview: 'repeat ""（无限空串）',
          resultValue: '⊥ (空串发散)',
          tree,
          isTerminal: true,
          terminalStatus: 'diverged',
        });

        return {
          algorithm: 'foldr',
          displayName: 'foldr',
          chineseTitle: '惰性右折叠',
          signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
          haskellCall,
          frames,
          peakThunks: 1,
          peakStack: 1,
          finalStatus: 'diverged',
          finalResult: '⊥ (发散)',
          spaceComplexity: 'O(1) 空间 · 永不终止',
          verdict: `repeat "" 无法产出任何字符，take ${streamTake} 永远找不到所需字符而发散。`,
        };
      }

      // Convergent infinite character stream: accumulate characters up to `streamTake`
      let collectedChars = '';
      const yieldedChunks: string[] = [];
      let idx = 0;

      while (collectedChars.length < streamTake) {
        const chunkLit = items[idx] ?? repeatLit;
        const chunkText = unquoteString(chunkLit);
        const needed = streamTake - collectedChars.length;
        const takenFromChunk = chunkText.slice(0, needed);
        collectedChars += takenFromChunk;
        yieldedChunks.push(chunkLit);

        const remaining = formatRemainingList(config, items, idx + 1);
        const tailExpr = `foldr ${opName} ${initArg} ${remaining}`;
        const { expr: nested } = buildRightNestedExpr('append', yieldedChunks, `(${tailExpr})`);

        const tree = buildRightNestedTree(
          'append',
          yieldedChunks,
          {
            id: `r-stream-tail-${idx}`,
            label: `foldr ${opName} ...`,
            sublabel: '惰性 Thunk',
            kind: 'thunk',
          },
          false,
          true
        );

        const isPartialChunk = takenFromChunk.length < chunkText.length;
        pushFrame(
          {
            phase: 'stream-yield',
            phaseLabel: `按需消费字符 (${collectedChars.length}/${streamTake})`,
            expression: nested,
            explanation:
              chunkText.length === 0
                ? `展开元素 ""（0 字符）："" ++ ys = ys，当前已收集 ${collectedChars.length}/${streamTake} 字符，继续展开下一块。`
                : isPartialChunk
                  ? `右嵌套 (++) 逐字符交付 ${chunkLit}：只需取其前 ${takenFromChunk.length} 个字符 ${quoteHaskellString(takenFromChunk)} 即可凑满 take ${streamTake}（累计 ${quoteHaskellString(collectedChars)}），剩余字符与尾部均保持惰性！`
                  : `右嵌套 (++) 按需交付 ${chunkLit} 的全部 ${takenFromChunk.length} 个字符（已收集 ${collectedChars.length}/${streamTake} 字符：${quoteHaskellString(collectedChars)}），尾部保留为惰性 Thunk。`,
            detailNote: `String 等价于 [Char]：take ${streamTake} 按字符而非按源字符串个数截取。`,
            heapThunks: 1,
            stackDepth: 1,
            consumedCount: yieldedChunks.length,
            remainingPreview: remaining,
            activeRedex:
              chunkText.length === 0
                ? '"" ++ ys → ys'
                : `取字符 ${quoteHaskellString(takenFromChunk)} (${collectedChars.length}/${streamTake})`,
            tree,
            isTerminal: false,
          },
          chunkLit
        );

        idx++;
      }

      const streamValue = quoteHaskellString(collectedChars);
      const remaining = formatRemainingList(config, items, yieldedChunks.length);
      const streamExpr = `${yieldedChunks.join(' ++ ')} ++ <未求值 Thunk>`;
      const tree = buildRightNestedTree(
        'append',
        yieldedChunks,
        {
          id: 'r-stream-pruned',
          label: remaining,
          sublabel: '保留为 Thunk · 无需展开',
          kind: 'pruned',
        },
        false,
        true
      );

      pushFrame({
        phase: 'stream-yield',
        phaseLabel: `字符流消费完成 (take ${streamTake})`,
        expression: `${streamExpr}  -- take ${streamTake} => ${streamValue}`,
        explanation: `String 即 [Char]：take ${streamTake} 已收齐所需的 ${streamTake} 个字符 ${streamValue}（仅展开 ${yieldedChunks.length} 个源字符串），立即停止索取！未消费的后缀与无限尾部保持未求值。`,
        detailNote: `这就是惰性 (++) 的逐字符流式消费语义：消费者只支付实际读取字符的 O(k) 成本。`,
        heapThunks: 1,
        stackDepth: 1,
        consumedCount: yieldedChunks.length,
        remainingPreview: `${remaining}（惰性挂起）`,
        resultValue: streamValue,
        tree,
        isTerminal: true,
        terminalStatus: 'streaming',
      });

      return {
        algorithm: 'foldr',
        displayName: 'foldr',
        chineseTitle: '惰性右折叠',
        signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
        haskellCall,
        frames,
        peakThunks: 1,
        peakStack: 1,
        finalStatus: 'streaming',
        finalResult: streamValue,
        spaceComplexity: 'O(1) 惰性流式',
        verdict: `按字符流式产出 ${streamValue}（仅展开 ${yieldedChunks.length} 个源字符串），剩余无限尾部完全不求值！`,
      };
    }

    const yieldCount = config.infinite ? Math.min(streamTake, items.length) : items.length;

    for (let i = 0; i < yieldCount; i++) {
      const yielded = items.slice(0, i + 1);
      const remaining = formatRemainingList(config, items, i + 1);
      const tailExpr = `foldr ${opName} ${initArg} ${remaining}`;
      const { expr: nested } = buildRightNestedExpr(config.operator, yielded, `(${tailExpr})`);

      const tree = buildRightNestedTree(
        config.operator,
        yielded,
        {
          id: `r-stream-tail-${i}`,
          label: `foldr ${opName} ...`,
          sublabel: '惰性 Thunk',
          kind: 'thunk',
        },
        false,
        true
      );

      pushFrame(
        {
          phase: 'stream-yield',
          phaseLabel: `按需产出元素 #${i + 1}`,
          expression: nested,
          explanation:
            config.operator === 'cons'
              ? `外层构造子 (:) 立刻交付元素 ${items[i]}（已是 WHNF！），消费者可立即读取，尾部保留为按需展开的 Thunk。`
              : `右嵌套 (++) 立刻从左侧交付 ${items[i]} 的字符流，无需等待尾部拼接完成，全程线性 O(n)！`,
          detailNote: `守卫递归（Guarded Recursion）：递归调用被包裹在惰性构造子内部，生产者与消费者协同流式推进。`,
          heapThunks: 1,
          stackDepth: 1,
          consumedCount: i + 1,
          remainingPreview: remaining,
          activeRedex: `产出 ${items[i]}`,
          tree,
          isTerminal: false,
        },
        items[i]
      );
    }

    if (config.infinite) {
      const yielded = items.slice(0, yieldCount);
      const remaining = formatRemainingList(config, items, yieldCount);
      const streamValue = `[${yielded.join(', ')}]`;
      const streamExpr =
        yielded.length > 0
          ? `${yielded.map(wrapNegative).join(` ${meta.symbol} `)} ${meta.symbol} <未求值 Thunk>`
          : '<未求值 Thunk>';

      const tree = buildRightNestedTree(
        config.operator,
        yielded,
        {
          id: 'r-stream-pruned',
          label: remaining,
          sublabel: '保留为 Thunk · 无需展开',
          kind: 'pruned',
        },
        false,
        true
      );

      pushFrame({
        phase: 'stream-yield',
        phaseLabel: `流式消费完成 (take ${yieldCount})`,
        expression: `${streamExpr}  -- take ${yieldCount} => ${streamValue}`,
        explanation: `take ${yieldCount} 已收齐所需的 ${yieldCount} 项，停止索取！无限列表剩余部分永远保持为未求值的 <thunk>。`,
        detailNote: `这是 foldr 处理无限数据结构的核心特性：只要消费者只需求有限前缀，计算就会在 O(k) 步内终止。`,
        heapThunks: 1,
        stackDepth: 1,
        consumedCount: yieldCount,
        remainingPreview: `${remaining}（惰性挂起）`,
        resultValue: streamValue,
        tree,
        isTerminal: true,
        terminalStatus: 'streaming',
      });

      return {
        algorithm: 'foldr',
        displayName: 'foldr',
        chineseTitle: '惰性右折叠',
        signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
        haskellCall,
        frames,
        peakThunks: 1,
        peakStack: 1,
        finalStatus: 'streaming',
        finalResult: streamValue,
        spaceComplexity: 'O(1) 惰性流式',
        verdict: `流式按需产出 ${streamValue}，剩余无限尾部完全不求值！`,
      };
    }

    // Finite list guarded constructor: finish base case
    const finalVal =
      config.operator === 'cons'
        ? formatIntList([...items, ...parseIntListLiteral(config.initialValue)])
        : quoteHaskellString(`${items.map(unquoteString).join('')}${unquoteString(config.initialValue)}`);
    const { expr: baseExpr } = buildRightNestedExpr(config.operator, items, config.initialValue);

    pushFrame({
      phase: 'base-case',
      phaseLabel: '替换 [] 为初始值 z',
      expression: baseExpr,
      explanation: `到达 []，替换为 ${config.initialValue}。右结合结构完整保留原列表顺序，无须二次反转或重复扫描前缀！`,
      heapThunks: 0,
      stackDepth: 1,
      consumedCount: items.length,
      remainingPreview: '[]',
      tree: buildRightNestedTree(
        config.operator,
        items,
        { id: 'r-fin-z', label: config.initialValue, sublabel: '基例 z', kind: 'whnf' },
        false,
        true
      ),
      isTerminal: false,
    });

    pushFrame({
      phase: 'done',
      phaseLabel: '构造完成',
      expression: finalVal,
      explanation:
        config.operator === 'cons'
          ? `列表重建完成：${finalVal}（与原顺序完全一致，相当于列表恒等态射！）。`
          : `右嵌套字符串拼接完成：${finalVal}（每个字符仅被复制一次，严格线性 O(n)！）。`,
      heapThunks: 0,
      stackDepth: 0,
      consumedCount: items.length,
      remainingPreview: '[]',
      resultValue: finalVal,
      tree: {
        id: 'r-stream-done',
        label: finalVal,
        sublabel: '流式构造完成',
        kind: 'whnf',
      },
      isTerminal: true,
      terminalStatus: 'done',
    });

    return {
      algorithm: 'foldr',
      displayName: 'foldr',
      chineseTitle: '惰性右折叠',
      signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: 1,
      peakStack: 1,
      finalStatus: 'done',
      finalResult: finalVal,
      spaceComplexity: 'O(1) 增量流式',
      verdict:
        config.operator === 'cons'
          ? `保序重建 ${finalVal}，且可逐元素流式消费。`
          : `线性 O(n) 拼接得 ${finalVal}，避免左嵌套二次开销。`,
    };
  }

  // -------------------------------------------------------------------------
  // Case C: Strict binary operators (+, -)
  // -------------------------------------------------------------------------
  const unfoldLimit = config.infinite ? 5 : items.length;
  for (let i = 0; i < unfoldLimit; i++) {
    const unfolded = items.slice(0, i + 1);
    const remaining = formatRemainingList(config, items, i + 1);
    const tailCall = `foldr ${opName} ${initArg} ${remaining}`;
    const { expr } = buildRightNestedExpr(config.operator, unfolded, `(${tailCall})`);
    const tree = buildRightNestedTree(
      config.operator,
      unfolded,
      {
        id: `r-strict-tail-${i}`,
        label: `foldr ${opName}`,
        sublabel: remaining,
        kind: 'call',
      },
      false,
      false
    );

    pushFrame(
      {
        phase: 'unfold',
        phaseLabel: `向右展开 #${i + 1}`,
        expression: expr,
        explanation: `算子 ${opName} 对左右两参数都严格：为了算出外层 ${wrapNegative(items[i])} ${meta.symbol} (...)，必须先向下展开右枝（调用栈深度 = ${i + 1}）。`,
        detailNote: config.infinite
          ? `由于 ${opName} 严格需求第二参数，foldr 在无限列表上同样无法短路。`
          : `右结合括号逐层嵌套在右侧，等待触底 [] 后自底向上回代。`,
        heapThunks: i + 1,
        stackDepth: i + 1,
        consumedCount: i + 1,
        remainingPreview: remaining,
        tree,
        isTerminal: false,
      },
      tailCall
    );
  }

  if (config.infinite) {
    const unfolded = items.slice(0, unfoldLimit);
    const { expr } = buildRightNestedExpr(config.operator, unfolded, '<无限展开>');
    const tree = buildRightNestedTree(
      config.operator,
      unfolded,
      { id: 'r-strict-div', label: '⊥ 栈溢出', sublabel: '严格右参不终止', kind: 'diverged' },
      false,
      false
    );

    pushFrame({
      phase: 'diverged',
      phaseLabel: '严格右参 · 发散',
      expression: expr,
      explanation: `发散（⊥）：算子 ${opName} 必须先拿到右参数的值才能计算，因此 foldr 会不断压栈展开无限列表直至栈溢出！`,
      detailNote: `重要辨析：foldr 只有在 f 对第二参数惰性（如 &&、||、const、(:)、(++)）时才能驾驭无限列表！`,
      heapThunks: unfoldLimit + 1,
      stackDepth: unfoldLimit + 1,
      consumedCount: unfoldLimit,
      remainingPreview: '∞ 无限尾部',
      resultValue: '⊥ (栈溢出 / 发散)',
      tree,
      isTerminal: true,
      terminalStatus: 'diverged',
    });

    return {
      algorithm: 'foldr',
      displayName: 'foldr',
      chineseTitle: '惰性右折叠',
      signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
      haskellCall,
      frames,
      peakThunks: maxThunks,
      peakStack: unfoldLimit + 1,
      finalStatus: 'diverged',
      finalResult: '⊥ (发散)',
      spaceComplexity: 'O(∞) 栈溢出',
      verdict: `因为 ${opName} 对第二参数严格，foldr 无法在无限列表上短路。`,
    };
  }

  // Base case reached for strict operator
  const { expr: baseNested, innermostExpr: firstRightRedex } = buildRightNestedExpr(
    config.operator,
    items,
    config.initialValue
  );
  const baseTree = buildRightNestedTree(
    config.operator,
    items,
    { id: 'r-strict-z', label: config.initialValue, sublabel: '基例 z', kind: 'whnf' },
    true,
    false
  );

  pushFrame(
    {
      phase: 'base-case',
      phaseLabel: '触底 []，开始自右向左回代',
      expression: baseNested,
      explanation: `抵达 [] 并替换为 ${config.initialValue}！右结合表达式完全成形，现在从最深右侧括号逐层向上归约。`,
      heapThunks: items.length,
      stackDepth: items.length,
      consumedCount: items.length,
      remainingPreview: '[]',
      tree: baseTree,
      isTerminal: false,
    },
    firstRightRedex
  );

  // Collapse from rightmost innermost outward
  let rightAcc = config.initialValue;
  for (let i = items.length - 1; i >= 0; i--) {
    const elem = items[i];
    const nextVal = evalBinary(config.operator, elem, rightAcc, false);
    const redexRaw = formatBinaryExpr(config.operator, elem, rightAcc, false);
    const outerRemaining = items.slice(0, i);
    const isLast = i === 0;
    const { expr: afterExpr, innermostExpr } = isLast
      ? { expr: nextVal, innermostExpr: nextVal }
      : buildRightNestedExpr(config.operator, outerRemaining, wrapNegative(nextVal));

    const treeAfter: TreeNode = isLast
      ? {
          id: 'r-strict-done',
          label: nextVal,
          sublabel: 'WHNF 结果',
          kind: 'whnf',
        }
      : buildRightNestedTree(
          config.operator,
          outerRemaining,
          { id: `r-val-${i}`, label: nextVal, sublabel: '已回代', kind: 'whnf' },
          true,
          false
        );

    const stepNum = items.length - i;
    pushFrame(
      {
        phase: isLast ? 'done' : 'reduce',
        phaseLabel: isLast ? '归约完成' : `自右向左回代 (${stepNum}/${items.length})`,
        expression: afterExpr,
        explanation: isLast
          ? `最外层归约 ${redexRaw} → ${nextVal}，右折叠求值完毕！`
          : `归约最内侧右括号：${redexRaw} → ${nextVal}，剩余 ${outerRemaining.length} 层待回代。`,
        heapThunks: outerRemaining.length,
        stackDepth: outerRemaining.length,
        consumedCount: items.length,
        remainingPreview: '[]',
        activeRedex: `${redexRaw} → ${nextVal}`,
        resultValue: isLast ? nextVal : undefined,
        tree: treeAfter,
        isTerminal: isLast,
        terminalStatus: isLast ? 'done' : undefined,
      },
      innermostExpr
    );

    rightAcc = nextVal;
  }

  return {
    algorithm: 'foldr',
    displayName: 'foldr',
    chineseTitle: '惰性右折叠',
    signature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
    haskellCall,
    frames,
    peakThunks: maxThunks,
    peakStack: items.length,
    finalStatus: 'done',
    finalResult: rightAcc,
    spaceComplexity: `O(n) 调用栈深度 ${items.length}`,
    verdict:
      config.operator === 'sub'
        ? `右结合减法得 ${rightAcc}（与左折叠结果不同！）。`
        : `严格算子 ${opName} 下需 O(n) 栈帧求得 ${rightAcc}；大列表严格求和请改用 foldl'。`,
  };
}

// ---------------------------------------------------------------------------
// Combined 3-way simulation entry point
// ---------------------------------------------------------------------------

export function simulateAllFolds(rawConfig: FoldSimulationConfig): FoldComparisonResult {
  const config = normalizeConfig(rawConfig);
  const foldl = simulateFoldl(config);
  const foldlPrime = simulateFoldlPrime(config);
  const foldr = simulateFoldr(config);

  const maxSteps = Math.max(
    foldl.frames.length,
    foldlPrime.frames.length,
    foldr.frames.length
  );

  let keyTakeaway: string;
  if (config.infinite) {
    if (foldr.finalStatus === 'short-circuit') {
      keyTakeaway = `在无限列表上，foldr 借助 ${FOLD_OPERATORS[config.operator].foldrOpDisplay} 对第二参数的惰性在 ${foldr.frames.length - 1} 步内短路得 ${foldr.finalResult}；而 foldl 与 foldl' 必须遍历至 []，必然发散。`;
    } else if (foldr.finalStatus === 'streaming') {
      keyTakeaway = `在无限列表上，foldr 通过守卫构造子按需流式产出 ${foldr.finalResult}；foldl 与 foldl' 因试图消费整张表而永久发散。`;
    } else if (config.operator === 'append') {
      keyTakeaway = `在无限列表上，前缀与无限重复尾部 repeat "" 无法凑满所需字符数，foldr (++) 永远找不到下一个字符而发散，三者均无法终止。`;
    } else {
      keyTakeaway = `由于 ${FOLD_OPERATORS[config.operator].foldrOpDisplay} 对第二参数严格（或缺少短路元素），三者在无限列表上均无法终止——foldr 并非对所有算子都能处理无限列表。`;
    }
  } else if (foldl.finalResult !== foldr.finalResult) {
    keyTakeaway = `括号结合方向决定结果：foldl / foldl' 左结合得 ${foldl.finalResult}，而 foldr 右结合得 ${foldr.finalResult}；且 foldl' 将峰值 Thunk 从 ${foldl.peakThunks} 压至 ${foldlPrime.peakThunks}。`;
  } else if (config.operator === 'append') {
    keyTakeaway = `三者结果均为 ${foldr.finalResult}，但结构成本天差地别：左嵌套 (++) 为 O(n²) 重复扫描，foldr 右嵌套为 O(n) 线性且可流式消费。`;
  } else {
    keyTakeaway = `三者结果均为 ${foldlPrime.finalResult}，但 foldl 堆起 ${foldl.peakThunks} 层 Thunk 造成空间泄漏，foldl' 用 seq 维持 O(1) 恒定空间（峰值 ${foldlPrime.peakThunks}）。`;
  }

  return {
    config,
    foldl,
    foldlPrime,
    foldr,
    maxSteps,
    keyTakeaway,
  };
}

// ---------------------------------------------------------------------------
// GHCi Code Builder
// ---------------------------------------------------------------------------

export function buildGhciCode(
  rawConfig: FoldSimulationConfig,
  mode: 'compare' | FoldAlgorithm
): { code: string; label: string } {
  const config = normalizeConfig(rawConfig);
  const sim = simulateAllFolds(config);
  const meta = FOLD_OPERATORS[config.operator];

  const initArg = wrapNegative(config.initialValue);

  if (mode === 'compare') {
    if (config.infinite) {
      if (sim.foldr.finalStatus === 'short-circuit' || sim.foldr.finalStatus === 'streaming') {
        return {
          code: sim.foldr.haskellCall,
          label: `Fold 无限列表验证 · ${meta.label}`,
        };
      }
      const safeFinite = `[${config.elements.join(', ')}]`;
      return {
        code: [
          `import Data.List (foldl')`,
          `(foldl ${meta.foldlOpDisplay} ${initArg} ${safeFinite}, foldl' ${meta.foldlOpDisplay} ${initArg} ${safeFinite}, foldr ${meta.foldrOpDisplay} ${initArg} ${safeFinite})`,
        ].join('\n'),
        label: `Fold 三路对比 · ${meta.label}`,
      };
    }

    return {
      code: [
        `import Data.List (foldl')`,
        `(${sim.foldl.haskellCall}, ${sim.foldlPrime.haskellCall}, ${sim.foldr.haskellCall})`,
      ].join('\n'),
      label: `三路对比 · ${meta.label}`,
    };
  }

  const trace = sim[mode];
  const needsImport = mode === 'foldlPrime';
  const lines: string[] = [];
  if (needsImport) {
    lines.push(`import Data.List (foldl')`);
  }

  if (config.infinite && trace.finalStatus === 'diverged') {
    const safeFinite = `[${config.elements.join(', ')}]`;
    const opName = mode === 'foldr' ? meta.foldrOpDisplay : meta.foldlOpDisplay;
    lines.push(`${trace.displayName} ${opName} ${initArg} ${safeFinite}`);
  } else {
    lines.push(trace.haskellCall);
  }

  return {
    code: lines.join('\n'),
    label: `${trace.displayName} · ${meta.label}`,
  };
}

// ---------------------------------------------------------------------------
// Deterministic SVG Tree Layout (Zero-overlap Tidy Binary Layout)
// ---------------------------------------------------------------------------

interface MeasuredTree {
  node: TreeNode;
  depth: number;
  xIndex: number;
  width: number;
  height: number;
  children: MeasuredTree[];
}

function measureVisualChars(text: string): number {
  let units = 0;
  for (const ch of text) {
    // CJK / full-width characters take ~1.75x width of monospace ASCII
    units += /[\u3000-\u9FFF\uFF00-\uFFEF]/.test(ch) ? 1.75 : 1;
  }
  return units;
}

function estimateNodeWidth(node: TreeNode, compact: boolean): number {
  const labelUnits = measureVisualChars(node.label);
  const subUnits = node.sublabel ? measureVisualChars(node.sublabel) * 0.8 : 0;
  const maxUnits = Math.max(labelUnits, subUnits);
  const charW = compact ? 6.9 : 7.8;
  const pad = compact ? 20 : 26;
  return Math.max(
    compact ? 58 : 70,
    Math.min(compact ? 172 : 210, Math.ceil(maxUnits * charW + pad))
  );
}

export function layoutTree(root: TreeNode, compact = false): TreeLayout {
  let leafCounter = 0;
  let maxDepth = 0;

  function measure(node: TreeNode, depth: number): MeasuredTree {
    maxDepth = Math.max(maxDepth, depth);
    const width = estimateNodeWidth(node, compact);
    const height = node.sublabel ? (compact ? 38 : 42) : (compact ? 28 : 32);

    if (!node.children || node.children.length === 0) {
      const idx = leafCounter;
      leafCounter += 1;
      return { node, depth, xIndex: idx, width, height, children: [] };
    }

    const measuredChildren = node.children.map((c) => measure(c, depth + 1));
    const first = measuredChildren[0].xIndex;
    const last = measuredChildren[measuredChildren.length - 1].xIndex;
    const xIndex = (first + last) / 2;

    return { node, depth, xIndex, width, height, children: measuredChildren };
  }

  const measured = measure(root, 0);
  const colStep = compact ? 76 : 98;
  const rowStep = compact ? 58 : 68;
  const padX = compact ? 48 : 66;
  const padY = compact ? 28 : 34;

  const totalCols = Math.max(1, leafCounter);
  const rawNodes: LayoutNode[] = [];
  const rawEdges: { from: LayoutNode; to: LayoutNode; kind: TreeNodeKind }[] = [];

  function flatten(m: MeasuredTree): LayoutNode {
    const cx = padX + m.xIndex * colStep;
    const cy = padY + m.depth * rowStep;
    const ln: LayoutNode = {
      id: m.node.id,
      x: cx,
      y: cy,
      width: m.width,
      height: m.height,
      label: m.node.label,
      sublabel: m.node.sublabel,
      kind: m.node.kind,
      depth: m.depth,
    };
    rawNodes.push(ln);

    for (const child of m.children) {
      const childLn = flatten(child);
      rawEdges.push({ from: ln, to: childLn, kind: childLn.kind });
    }
    return ln;
  }

  flatten(measured);

  // Prevent horizontal collisions within the same depth level
  const byDepth = new Map<number, LayoutNode[]>();
  for (const n of rawNodes) {
    const arr = byDepth.get(n.depth) ?? [];
    arr.push(n);
    byDepth.set(n.depth, arr);
  }
  const minGap = compact ? 10 : 14;
  for (const row of byDepth.values()) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      const prev = row[i - 1];
      const cur = row[i];
      const needed = prev.x + prev.width / 2 + minGap + cur.width / 2;
      if (cur.x < needed) {
        cur.x = needed;
      }
    }
  }

  // Compute bounding box and normalize to clean positive coordinates
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = 0;

  for (const n of rawNodes) {
    minX = Math.min(minX, n.x - n.width / 2);
    maxX = Math.max(maxX, n.x + n.width / 2);
    maxY = Math.max(maxY, n.y + n.height / 2);
  }

  const marginX = compact ? 16 : 24;
  const shiftX = marginX - minX;
  for (const n of rawNodes) {
    n.x += shiftX;
  }

  const contentW = maxX - minX + marginX * 2;
  const viewBoxWidth = Math.max(compact ? 260 : 420, Math.ceil(contentW));
  const centerOffset = (viewBoxWidth - contentW) / 2;
  if (centerOffset > 0) {
    for (const n of rawNodes) {
      n.x += centerOffset;
    }
  }

  const viewBoxHeight = Math.max(
    compact ? 170 : 210,
    Math.ceil(maxY + padY)
  );

  // Build smooth cubic Bezier curves from parent bottom to child top
  const edges: LayoutEdge[] = rawEdges.map(({ from, to, kind }) => {
    const x1 = from.x;
    const y1 = from.y + from.height / 2;
    const x2 = to.x;
    const y2 = to.y - to.height / 2;
    const midY = (y1 + y2) / 2;
    return {
      id: `${from.id}__${to.id}`,
      fromId: from.id,
      toId: to.id,
      d: `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`,
      kind,
    };
  });

  // Unused totalCols guard
  void totalCols;
  void maxDepth;

  return {
    nodes: rawNodes,
    edges,
    viewBoxWidth,
    viewBoxHeight,
  };
}
