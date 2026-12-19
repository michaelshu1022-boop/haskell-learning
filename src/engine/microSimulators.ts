// Pure simulation engines for Haskell Core Micro-Labs:
// 1. Currying & Hindley-Milner Type Inference
// 2. Lazy Evaluation & Infinite Lists (Demand-Driven WHNF)
// 3. Zipper Data Structures (Binary Tree Zipper & List Zipper)

// ============================================================================
// 1. CURRYING & HINDLEY-MILNER TYPE INFERENCE
// ============================================================================

export type HMType =
  | { kind: 'var'; name: string }
  | { kind: 'con'; name: string }
  | { kind: 'list'; elem: HMType }
  | { kind: 'fun'; from: HMType; to: HMType };

export interface TypeConstraint {
  cls: 'Ord' | 'Num' | 'Show' | 'Eq';
  typeVar: string;
}

export interface TypedArg {
  id: string;
  expr: string;
  type: HMType;
  description: string;
  isErrorDemo?: boolean;
  // Runtime representation for live evaluation once saturated
  runtimeKind: 'int' | 'string' | 'bool' | 'intList' | 'stringList' | 'boolList' | 'fn1' | 'fn2';
  value: unknown;
}

export interface CurryingPreset {
  id: string;
  name: string;
  displaySignature: string;
  baseExpr: string;
  constraints: TypeConstraint[];
  paramTypes: HMType[];
  returnType: HMType;
  paramLabels: string[];
  slotOptions: TypedArg[][];
  errorDemos: TypedArg[]; // Per-slot guaranteed type error demo
  preApplied?: {
    exprPrefix: string;
    arg: TypedArg;
    note: string;
  };
  evaluate: (args: TypedArg[]) => string;
  explanation: string;
}

export interface ResolvedConstraint {
  cls: string;
  originalVar: string;
  resolvedType: string;
  status: 'pending' | 'satisfied' | 'unsatisfied';
}

export interface UnificationStep {
  typeVar: string;
  boundTo: string;
  reason: string;
}

export interface UnificationError {
  slotIndex: number;
  argExpr: string;
  argType: string;
  expectedType: string;
  headline: string;
  detail: string;
  ghcMessage: string;
}

export interface CurryingEvaluationState {
  appliedArgs: TypedArg[];
  substitution: Record<string, HMType>;
  unificationHistory: UnificationStep[];
  resolvedConstraints: ResolvedConstraint[];
  remainingParams: HMType[];
  remainingReturnType: HMType;
  currentTypeFormatted: string;
  currentTypeExplicitParens: string;
  fullExpr: string;
  isSaturated: boolean;
  evaluatedValue: string | null;
  error: UnificationError | null;
}

// Type constructors
export const tVar = (name: string): HMType => ({ kind: 'var', name });
export const tCon = (name: string): HMType => ({ kind: 'con', name });
export const tList = (elem: HMType): HMType => ({ kind: 'list', elem });
export const tFun = (from: HMType, to: HMType): HMType => ({ kind: 'fun', from, to });

export function buildFunctionType(params: HMType[], ret: HMType): HMType {
  let acc = ret;
  for (let i = params.length - 1; i >= 0; i--) {
    acc = tFun(params[i], acc);
  }
  return acc;
}

export function formatType(t: HMType, explicitRightParens = false): string {
  switch (t.kind) {
    case 'var':
      return t.name;
    case 'con':
      return t.name;
    case 'list':
      return `[${formatType(t.elem, false)}]`;
    case 'fun': {
      const leftStr =
        t.from.kind === 'fun' ? `(${formatType(t.from, false)})` : formatType(t.from, false);
      const rightStr = formatType(t.to, explicitRightParens);
      if (explicitRightParens && t.to.kind === 'fun') {
        return `${leftStr} -> (${rightStr})`;
      }
      return `${leftStr} -> ${rightStr}`;
    }
  }
}

export function applySubst(t: HMType, subst: Record<string, HMType>): HMType {
  switch (t.kind) {
    case 'var': {
      const bound = subst[t.name];
      if (!bound) return t;
      return applySubst(bound, subst);
    }
    case 'con':
      return t;
    case 'list':
      return tList(applySubst(t.elem, subst));
    case 'fun':
      return tFun(applySubst(t.from, subst), applySubst(t.to, subst));
  }
}

function occursIn(varName: string, t: HMType, subst: Record<string, HMType>): boolean {
  const resolved = applySubst(t, subst);
  switch (resolved.kind) {
    case 'var':
      return resolved.name === varName;
    case 'con':
      return false;
    case 'list':
      return occursIn(varName, resolved.elem, subst);
    case 'fun':
      return occursIn(varName, resolved.from, subst) || occursIn(varName, resolved.to, subst);
  }
}

function checkConstraintSatisfied(cls: TypeConstraint['cls'], t: HMType): boolean {
  if (t.kind === 'con') {
    if (cls === 'Ord' || cls === 'Eq' || cls === 'Show') {
      return ['Int', 'String', 'Bool', 'Char', 'Ordering'].includes(t.name);
    }
    if (cls === 'Num') {
      return t.name === 'Int';
    }
  }
  if (t.kind === 'list') {
    return checkConstraintSatisfied(cls, t.elem);
  }
  // Functions do not have Ord/Eq/Show/Num instances in Prelude
  return false;
}

function unifyTypes(
  expected: HMType,
  actual: HMType,
  subst: Record<string, HMType>,
  argExpr: string,
  newSteps: UnificationStep[]
): { ok: true; subst: Record<string, HMType> } | { ok: false; expectedStr: string; actualStr: string; reason: string } {
  const e = applySubst(expected, subst);
  const a = applySubst(actual, subst);

  if (e.kind === 'var') {
    if (a.kind === 'var' && a.name === e.name) {
      return { ok: true, subst };
    }
    if (occursIn(e.name, a, subst)) {
      return {
        ok: false,
        expectedStr: formatType(e),
        actualStr: formatType(a),
        reason: `发生无限类型递归 (Occurs check failed: ${e.name} 出现在 ${formatType(a)} 中)`,
      };
    }
    const nextSubst = { ...subst, [e.name]: a };
    newSteps.push({
      typeVar: e.name,
      boundTo: formatType(a),
      reason: `由实参 ${argExpr} :: ${formatType(actual)} 合一推导`,
    });
    return { ok: true, subst: nextSubst };
  }

  if (a.kind === 'var') {
    if (occursIn(a.name, e, subst)) {
      return {
        ok: false,
        expectedStr: formatType(e),
        actualStr: formatType(a),
        reason: `发生无限类型递归 (Occurs check failed)`,
      };
    }
    return { ok: true, subst: { ...subst, [a.name]: e } };
  }

  if (e.kind === 'con' && a.kind === 'con') {
    if (e.name === a.name) return { ok: true, subst };
    return {
      ok: false,
      expectedStr: e.name,
      actualStr: a.name,
      reason: `具体类型冲突：此处已被约束为 ${e.name}，但传入了 ${a.name}`,
    };
  }

  if (e.kind === 'list' && a.kind === 'list') {
    return unifyTypes(e.elem, a.elem, subst, argExpr, newSteps);
  }

  if (e.kind === 'fun' && a.kind === 'fun') {
    const r1 = unifyTypes(e.from, a.from, subst, argExpr, newSteps);
    if (!r1.ok) return r1;
    return unifyTypes(e.to, a.to, r1.subst, argExpr, newSteps);
  }

  return {
    ok: false,
    expectedStr: formatType(e),
    actualStr: formatType(a),
    reason: `类型构造器不匹配：期望形状为 ${formatType(e)}，但实参为 ${formatType(a)}`,
  };
}

// Runtime helpers for clean Haskell value formatting
function formatHaskellValue(val: unknown): string {
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (typeof val === 'string') return `"${val}"`;
  if (Array.isArray(val)) {
    return `[${val.map(formatHaskellValue).join(', ')}]`;
  }
  return String(val);
}

export const CURRYING_PRESETS: CurryingPreset[] = [
  {
    id: 'map',
    name: 'map',
    displaySignature: 'map :: (a -> b) -> [a] -> [b]',
    baseExpr: 'map',
    constraints: [],
    paramTypes: [tFun(tVar('a'), tVar('b')), tList(tVar('a'))],
    returnType: tList(tVar('b')),
    paramLabels: ['映射函数 f', '输入列表 xs'],
    explanation:
      'Haskell 中所有多参数函数都是单参数函数的嵌套。map 接收一个 (a -> b) 后，先剥离最左侧箭头，返回特化后的新函数 [a] -> [b]。',
    slotOptions: [
      [
        {
          id: 'map-fn-inc',
          expr: '(+1)',
          type: tFun(tCon('Int'), tCon('Int')),
          description: '整数加一',
          runtimeKind: 'fn1',
          value: (x: number) => x + 1,
        },
        {
          id: 'map-fn-show',
          expr: 'show',
          type: tFun(tCon('Int'), tCon('String')),
          description: '整数转字符串',
          runtimeKind: 'fn1',
          value: (x: number) => String(x),
        },
        {
          id: 'map-fn-even',
          expr: 'even',
          type: tFun(tCon('Int'), tCon('Bool')),
          description: '判断偶数',
          runtimeKind: 'fn1',
          value: (x: number) => x % 2 === 0,
        },
        {
          id: 'map-fn-length',
          expr: 'length',
          type: tFun(tCon('String'), tCon('Int')),
          description: '求字符串长度',
          runtimeKind: 'fn1',
          value: (s: string) => s.length,
        },
      ],
      [
        {
          id: 'map-xs-ints',
          expr: '[1, 2, 3, 4]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [1, 2, 3, 4],
        },
        {
          id: 'map-xs-tens',
          expr: '[10, 21, 32]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [10, 21, 32],
        },
        {
          id: 'map-xs-strs',
          expr: '["hi", "haskell", "fp"]',
          type: tList(tCon('String')),
          description: '字符串列表',
          runtimeKind: 'stringList',
          value: ['hi', 'haskell', 'fp'],
        },
      ],
    ],
    errorDemos: [
      {
        id: 'map-err-0',
        expr: '"hi"',
        type: tCon('String'),
        description: '错误示范：非函数值',
        isErrorDemo: true,
        runtimeKind: 'string',
        value: 'hi',
      },
      {
        id: 'map-err-1',
        expr: '["hi", "ok"]',
        type: tList(tCon('String')),
        description: '错误示范：元素类型冲突',
        isErrorDemo: true,
        runtimeKind: 'stringList',
        value: ['hi', 'ok'],
      },
    ],
    evaluate: (args) => {
      const fn = args[0].value as (x: unknown) => unknown;
      const xs = args[1].value as unknown[];
      return formatHaskellValue(xs.map(fn));
    },
  },
  {
    id: 'zipWith',
    name: 'zipWith',
    displaySignature: 'zipWith :: (a -> b -> c) -> [a] -> [b] -> [c]',
    baseExpr: 'zipWith',
    constraints: [],
    paramTypes: [
      tFun(tVar('a'), tFun(tVar('b'), tVar('c'))),
      tList(tVar('a')),
      tList(tVar('b')),
    ],
    returnType: tList(tVar('c')),
    paramLabels: ['二元组合函数 f', '左列表 xs', '右列表 ys'],
    explanation:
      'zipWith 连续剥离三层箭头：先固定二元组合子，再绑定第一条列表，最后绑定第二条列表。每一次部分应用都生成严格类型化的高阶函数。',
    slotOptions: [
      [
        {
          id: 'zw-fn-add',
          expr: '(+)',
          type: tFun(tCon('Int'), tFun(tCon('Int'), tCon('Int'))),
          description: '整数相加',
          runtimeKind: 'fn2',
          value: (a: number, b: number) => a + b,
        },
        {
          id: 'zw-fn-gt',
          expr: '(>)',
          type: tFun(tCon('Int'), tFun(tCon('Int'), tCon('Bool'))),
          description: '大小比较',
          runtimeKind: 'fn2',
          value: (a: number, b: number) => a > b,
        },
        {
          id: 'zw-fn-tag',
          expr: '(\\n s -> s ++ ":" ++ show n)',
          type: tFun(tCon('Int'), tFun(tCon('String'), tCon('String'))),
          description: '跨类型拼接',
          runtimeKind: 'fn2',
          value: (n: number, s: string) => `${s}:${n}`,
        },
      ],
      [
        {
          id: 'zw-xs-1',
          expr: '[1, 2, 3]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [1, 2, 3],
        },
        {
          id: 'zw-xs-2',
          expr: '[10, 2, 30]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [10, 2, 30],
        },
      ],
      [
        {
          id: 'zw-ys-int',
          expr: '[4, 5, 6]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [4, 5, 6],
        },
        {
          id: 'zw-ys-str',
          expr: '["a", "b", "c"]',
          type: tList(tCon('String')),
          description: '字符串列表',
          runtimeKind: 'stringList',
          value: ['a', 'b', 'c'],
        },
      ],
    ],
    errorDemos: [
      {
        id: 'zw-err-0',
        expr: '42',
        type: tCon('Int'),
        description: '错误示范：非二元函数',
        isErrorDemo: true,
        runtimeKind: 'int',
        value: 42,
      },
      {
        id: 'zw-err-1',
        expr: '["hi"]',
        type: tList(tCon('String')),
        description: '错误示范：期望 [Int]',
        isErrorDemo: true,
        runtimeKind: 'stringList',
        value: ['hi'],
      },
      {
        id: 'zw-err-2',
        expr: '[True, False]',
        type: tList(tCon('Bool')),
        description: '错误示范：类型 b 冲突',
        isErrorDemo: true,
        runtimeKind: 'boolList',
        value: [true, false],
      },
    ],
    evaluate: (args) => {
      const fn = args[0].value as (a: unknown, b: unknown) => unknown;
      const xs = args[1].value as unknown[];
      const ys = args[2].value as unknown[];
      const len = Math.min(xs.length, ys.length);
      const out: unknown[] = [];
      for (let i = 0; i < len; i++) {
        out.push(fn(xs[i], ys[i]));
      }
      return formatHaskellValue(out);
    },
  },
  {
    id: 'foldr',
    name: 'foldr',
    displaySignature: 'foldr :: (a -> b -> b) -> b -> [a] -> b',
    baseExpr: 'foldr',
    constraints: [],
    paramTypes: [tFun(tVar('a'), tFun(tVar('b'), tVar('b'))), tVar('b'), tList(tVar('a'))],
    returnType: tVar('b'),
    paramLabels: ['折叠函数 f', '初始累加值 z', '待折叠列表 xs'],
    explanation:
      '观察类型变量 b 在 (a -> b -> b)、初始值 z 与最终返回值中的三次同步约束：一旦确定折叠函数，初始值类型便被锁定。',
    slotOptions: [
      [
        {
          id: 'fr-fn-add',
          expr: '(+)',
          type: tFun(tCon('Int'), tFun(tCon('Int'), tCon('Int'))),
          description: '累加求和',
          runtimeKind: 'fn2',
          value: (a: number, b: number) => a + b,
        },
        {
          id: 'fr-fn-sub',
          expr: '(-)',
          type: tFun(tCon('Int'), tFun(tCon('Int'), tCon('Int'))),
          description: '右结合相减',
          runtimeKind: 'fn2',
          value: (a: number, b: number) => a - b,
        },
        {
          id: 'fr-fn-fmt',
          expr: '(\\x acc -> show x ++ " -> " ++ acc)',
          type: tFun(tCon('Int'), tFun(tCon('String'), tCon('String'))),
          description: '异构类型折叠',
          runtimeKind: 'fn2',
          value: (x: number, acc: string) => `${x} -> ${acc}`,
        },
      ],
      [
        {
          id: 'fr-z-0',
          expr: '0',
          type: tCon('Int'),
          description: '整数初值 0',
          runtimeKind: 'int',
          value: 0,
        },
        {
          id: 'fr-z-10',
          expr: '10',
          type: tCon('Int'),
          description: '整数初值 10',
          runtimeKind: 'int',
          value: 10,
        },
        {
          id: 'fr-z-str',
          expr: '"[]"',
          type: tCon('String'),
          description: '字符串初值',
          runtimeKind: 'string',
          value: '[]',
        },
      ],
      [
        {
          id: 'fr-xs-1',
          expr: '[1, 2, 3, 4]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [1, 2, 3, 4],
        },
        {
          id: 'fr-xs-2',
          expr: '[5, 10, 15]',
          type: tList(tCon('Int')),
          description: '整数列表',
          runtimeKind: 'intList',
          value: [5, 10, 15],
        },
      ],
    ],
    errorDemos: [
      {
        id: 'fr-err-0',
        expr: 'show',
        type: tFun(tCon('Int'), tCon('String')),
        description: '错误示范：一元函数无法匹配 a -> b -> b',
        isErrorDemo: true,
        runtimeKind: 'fn1',
        value: (x: number) => String(x),
      },
      {
        id: 'fr-err-1',
        expr: 'True',
        type: tCon('Bool'),
        description: '错误示范：与累加器 b 冲突',
        isErrorDemo: true,
        runtimeKind: 'bool',
        value: true,
      },
      {
        id: 'fr-err-2',
        expr: '["x", "y"]',
        type: tList(tCon('String')),
        description: '错误示范：期望 [Int]',
        isErrorDemo: true,
        runtimeKind: 'stringList',
        value: ['x', 'y'],
      },
    ],
    evaluate: (args) => {
      const fn = args[0].value as (a: unknown, b: unknown) => unknown;
      const z = args[1].value;
      const xs = args[2].value as unknown[];
      let acc = z;
      for (let i = xs.length - 1; i >= 0; i--) {
        acc = fn(xs[i], acc);
      }
      return formatHaskellValue(acc);
    },
  },
  {
    id: 'max',
    name: 'max',
    displaySignature: 'max :: Ord a => a -> a -> a',
    baseExpr: 'max',
    constraints: [{ cls: 'Ord', typeVar: 'a' }],
    paramTypes: [tVar('a'), tVar('a')],
    returnType: tVar('a'),
    paramLabels: ['第一个比较值 x', '第二个比较值 y'],
    explanation:
      '带有 Typeclass 约束 Ord a => 的多态函数：传入第一个参数后，不仅将 a 合一为具体类型，还会在编译期检查该类型是否存在 Ord 实例。',
    slotOptions: [
      [
        {
          id: 'max-x-42',
          expr: '42',
          type: tCon('Int'),
          description: 'Int (满足 Ord)',
          runtimeKind: 'int',
          value: 42,
        },
        {
          id: 'max-x-str',
          expr: '"haskell"',
          type: tCon('String'),
          description: 'String (满足 Ord)',
          runtimeKind: 'string',
          value: 'haskell',
        },
        {
          id: 'max-x-bool',
          expr: 'False',
          type: tCon('Bool'),
          description: 'Bool (满足 Ord)',
          runtimeKind: 'bool',
          value: false,
        },
      ],
      [
        {
          id: 'max-y-17',
          expr: '17',
          type: tCon('Int'),
          description: 'Int',
          runtimeKind: 'int',
          value: 17,
        },
        {
          id: 'max-y-99',
          expr: '99',
          type: tCon('Int'),
          description: 'Int',
          runtimeKind: 'int',
          value: 99,
        },
        {
          id: 'max-y-str',
          expr: '"lambda"',
          type: tCon('String'),
          description: 'String',
          runtimeKind: 'string',
          value: 'lambda',
        },
        {
          id: 'max-y-bool',
          expr: 'True',
          type: tCon('Bool'),
          description: 'Bool',
          runtimeKind: 'bool',
          value: true,
        },
      ],
    ],
    errorDemos: [
      {
        id: 'max-err-0',
        expr: '(+1)',
        type: tFun(tCon('Int'), tCon('Int')),
        description: '错误示范：函数类型没有 Ord 实例',
        isErrorDemo: true,
        runtimeKind: 'fn1',
        value: (x: number) => x + 1,
      },
      {
        id: 'max-err-1',
        expr: '"hi"',
        type: tCon('String'),
        description: '错误示范：传入 String 与已合一类型冲突',
        isErrorDemo: true,
        runtimeKind: 'string',
        value: 'hi',
      },
    ],
    evaluate: (args) => {
      const x = args[0].value as number | string | boolean;
      const y = args[1].value as number | string | boolean;
      return formatHaskellValue(x >= y ? x : y);
    },
  },
  {
    id: 'compareWithHundred',
    name: 'compareWithHundred',
    displaySignature: 'compareWithHundred = compare 100 :: Int -> Ordering',
    baseExpr: 'compare',
    constraints: [{ cls: 'Ord', typeVar: 'a' }],
    paramTypes: [tVar('a'), tVar('a')],
    returnType: tCon('Ordering'),
    paramLabels: ['基准值 (已部分应用 100)', '待比较整数 x'],
    preApplied: {
      exprPrefix: 'compare',
      arg: {
        id: 'cwh-100',
        expr: '100',
        type: tCon('Int'),
        description: '已部分应用基准值 100 :: Int',
        runtimeKind: 'int',
        value: 100,
      },
      note: 'compare :: Ord a => a -> (a -> Ordering) 先吃掉 100 :: Int，得到 compareWithHundred :: Int -> Ordering',
    },
    explanation:
      'LYAH 第 6 章经典示例：无需显式写参数 x，直接将 compare 100 定义为 compareWithHundred，借助部分应用剥离首个参数并将约束 Ord a 特化为 Ord Int。',
    slotOptions: [
      [
        {
          id: 'cwh-100-slot',
          expr: '100',
          type: tCon('Int'),
          description: '基准值 100',
          runtimeKind: 'int',
          value: 100,
        },
      ],
      [
        {
          id: 'cwh-arg-99',
          expr: '99',
          type: tCon('Int'),
          description: '100 与 99 比较 -> GT',
          runtimeKind: 'int',
          value: 99,
        },
        {
          id: 'cwh-arg-100',
          expr: '100',
          type: tCon('Int'),
          description: '100 与 100 比较 -> EQ',
          runtimeKind: 'int',
          value: 100,
        },
        {
          id: 'cwh-arg-150',
          expr: '150',
          type: tCon('Int'),
          description: '100 与 150 比较 -> LT',
          runtimeKind: 'int',
          value: 150,
        },
      ],
    ],
    errorDemos: [
      {
        id: 'cwh-err-0',
        expr: '(+1)',
        type: tFun(tCon('Int'), tCon('Int')),
        description: '错误示范：缺少 Ord 实例',
        isErrorDemo: true,
        runtimeKind: 'fn1',
        value: (x: number) => x + 1,
      },
      {
        id: 'cwh-err-1',
        expr: '"hi"',
        type: tCon('String'),
        description: '错误示范：期望 Int 却传入 String',
        isErrorDemo: true,
        runtimeKind: 'string',
        value: 'hi',
      },
    ],
    evaluate: (args) => {
      const a = args[0].value as number;
      const b = args[1].value as number;
      if (a > b) return 'GT';
      if (a < b) return 'LT';
      return 'EQ';
    },
  },
];

export function evaluateCurrying(
  preset: CurryingPreset,
  appliedArgs: TypedArg[],
  attemptedErrorArg?: TypedArg | null
): CurryingEvaluationState {
  let subst: Record<string, HMType> = {};
  const history: UnificationStep[] = [];
  let error: UnificationError | null = null;
  const acceptedArgs: TypedArg[] = [];

  const argsToProcess = attemptedErrorArg
    ? [...appliedArgs, attemptedErrorArg]
    : [...appliedArgs];

  for (let i = 0; i < argsToProcess.length; i++) {
    const arg = argsToProcess[i];
    if (i >= preset.paramTypes.length) break;

    const expectedParam = applySubst(preset.paramTypes[i], subst);
    const stepLog: UnificationStep[] = [];
    const res = unifyTypes(expectedParam, arg.type, subst, arg.expr, stepLog);

    if (!res.ok) {
      error = {
        slotIndex: i,
        argExpr: arg.expr,
        argType: formatType(arg.type),
        expectedType: formatType(expectedParam),
        headline: `第 ${i + 1} 个参数类型合一失败 (Type Mismatch)`,
        detail: res.reason,
        ghcMessage: `• Couldn't match expected type '${res.expectedStr}' with actual type '${res.actualStr}'\n• In the argument '${arg.expr}' of '${preset.baseExpr}'`,
      };
      break;
    }

    // Check typeclass constraints on newly unified variables
    let constraintViolation: UnificationError | null = null;
    for (const c of preset.constraints) {
      const resolved = applySubst(tVar(c.typeVar), res.subst);
      if (resolved.kind !== 'var' && !checkConstraintSatisfied(c.cls, resolved)) {
        const resolvedStr = formatType(resolved);
        constraintViolation = {
          slotIndex: i,
          argExpr: arg.expr,
          argType: formatType(arg.type),
          expectedType: `${c.cls} ${c.typeVar} => ${formatType(expectedParam)}`,
          headline: `Typeclass 约束未满足 (Missing Instance)`,
          detail: `类型变量 ${c.typeVar} 被合一为 ${resolvedStr}，但 ${resolvedStr} 没有实现 ${c.cls} 类型类实例。`,
          ghcMessage: `• No instance for (${c.cls} (${resolvedStr})) arising from a use of '${preset.baseExpr}'`,
        };
        break;
      }
    }

    if (constraintViolation) {
      error = constraintViolation;
      break;
    }

    subst = res.subst;
    history.push(...stepLog);
    acceptedArgs.push(arg);
  }

  const remainingParams = preset.paramTypes
    .slice(acceptedArgs.length)
    .map((p) => applySubst(p, subst));
  const remainingReturnType = applySubst(preset.returnType, subst);

  const resolvedConstraints: ResolvedConstraint[] = preset.constraints.map((c) => {
    const resolved = applySubst(tVar(c.typeVar), subst);
    if (resolved.kind === 'var') {
      return {
        cls: c.cls,
        originalVar: c.typeVar,
        resolvedType: resolved.name,
        status: 'pending',
      };
    }
    const ok = checkConstraintSatisfied(c.cls, resolved);
    return {
      cls: c.cls,
      originalVar: c.typeVar,
      resolvedType: formatType(resolved),
      status: ok ? 'satisfied' : 'unsatisfied',
    };
  });

  const activePendingConstraints = resolvedConstraints
    .filter((c) => c.status === 'pending')
    .map((c) => `${c.cls} ${c.resolvedType}`);
  const constraintPrefix =
    activePendingConstraints.length > 0 ? `${activePendingConstraints.join(', ')} => ` : '';

  const remTypeAst = buildFunctionType(remainingParams, remainingReturnType);
  const currentTypeFormatted = `${constraintPrefix}${formatType(remTypeAst, false)}`;
  const currentTypeExplicitParens = `${constraintPrefix}${formatType(remTypeAst, true)}`;

  const exprParts = [preset.baseExpr, ...acceptedArgs.map((a) => a.expr)];
  const fullExpr = exprParts.join(' ');
  const isSaturated = acceptedArgs.length === preset.paramTypes.length && !error;
  const evaluatedValue = isSaturated ? preset.evaluate(acceptedArgs) : null;

  return {
    appliedArgs: acceptedArgs,
    substitution: subst,
    unificationHistory: history,
    resolvedConstraints,
    remainingParams,
    remainingReturnType,
    currentTypeFormatted,
    currentTypeExplicitParens,
    fullExpr,
    isSaturated,
    evaluatedValue,
    error,
  };
}

export function pickConflictingDemoArg(
  preset: CurryingPreset,
  state: CurryingEvaluationState
): TypedArg {
  const nextSlot = state.appliedArgs.length;
  const baseDemo = preset.errorDemos[Math.min(nextSlot, preset.errorDemos.length - 1)];
  // For max where user may have chosen String for slot 0, ensure slot 1 error demo actually conflicts!
  if (preset.id === 'max' && nextSlot === 1) {
    const aSubst = state.substitution['a'];
    if (aSubst && formatType(aSubst) === 'String') {
      return {
        id: 'max-err-1-int',
        expr: '42',
        type: tCon('Int'),
        description: '错误示范：期望 String 却传入 Int',
        isErrorDemo: true,
        runtimeKind: 'int',
        value: 42,
      };
    }
  }
  if (preset.id === 'map' && nextSlot === 1) {
    const aSubst = state.substitution['a'];
    if (aSubst && formatType(aSubst) === 'String') {
      return {
        id: 'map-err-1-int',
        expr: '[1, 2, 3]',
        type: tList(tCon('Int')),
        description: '错误示范：期望 [String] 却传入 [Int]',
        isErrorDemo: true,
        runtimeKind: 'intList',
        value: [1, 2, 3],
      };
    }
  }
  if (preset.id === 'foldr' && nextSlot === 1) {
    const bSubst = state.substitution['b'];
    if (bSubst && formatType(bSubst) === 'String') {
      return {
        id: 'fr-err-1-int',
        expr: '0',
        type: tCon('Int'),
        description: '错误示范：期望 String 却传入 Int',
        isErrorDemo: true,
        runtimeKind: 'int',
        value: 0,
      };
    }
  }
  return baseDemo;
}

// ============================================================================
// 2. LAZY EVALUATION & INFINITE LISTS SIMULATOR
// ============================================================================

export type LazyPresetId = 'filter-even' | 'fibs' | 'primes' | 'non-strict';

export interface LazyFilterCell {
  value: number;
  status: 'kept' | 'discarded';
}

export interface LazyFilterState {
  nextNatural: number;
  sourceEvaluated: LazyFilterCell[];
  outputStream: number[];
  thunksForced: number;
  lastStepNote: string;
}

export function createInitialFilterState(): LazyFilterState {
  return {
    nextNatural: 1,
    sourceEvaluated: [],
    outputStream: [],
    thunksForced: 0,
    lastStepNote: '初始状态：filter even [1..] 整体是一个未求值的 Thunk，内存占用 O(1)，尚未生成任何数字。',
  };
}

export function stepFilterSingleThunk(state: LazyFilterState): LazyFilterState {
  const n = state.nextNatural;
  const isEven = n % 2 === 0;
  const sourceEvaluated: LazyFilterCell[] = [
    ...state.sourceEvaluated,
    { value: n, status: isEven ? 'kept' : 'discarded' },
  ];
  const outputStream = isEven ? [...state.outputStream, n] : [...state.outputStream];
  const lastStepNote = isEven
    ? `强制 [${n}..] 头部 -> 得到 WHNF ${n}；检查 even ${n} == True -> 立即产出 ${n} : <thunk: filter even [${n + 1}..]> 并暂停。`
    : `强制 [${n}..] 头部 -> 得到 WHNF ${n}；检查 even ${n} == False -> 丢弃 ${n}，尾部 [${n + 1}..] 保持 Thunk 等待下一次需求。`;

  return {
    nextNatural: n + 1,
    sourceEvaluated,
    outputStream,
    thunksForced: state.thunksForced + 1,
    lastStepNote,
  };
}

export function demandNextEven(state: LazyFilterState): LazyFilterState {
  let curr = state;
  const startLen = curr.outputStream.length;
  let guard = 0;
  while (curr.outputStream.length === startLen && guard < 10) {
    curr = stepFilterSingleThunk(curr);
    guard++;
  }
  return curr;
}

// Fibonacci corecursion
export interface FibCell {
  index: number;
  value: number;
  deps: [number, number] | null;
  formula: string;
}

export interface LazyFibState {
  cells: FibCell[];
  lastComputedIndex: number | null;
  lastStepNote: string;
}

export function createInitialFibState(): LazyFibState {
  return {
    cells: [
      { index: 0, value: 0, deps: null, formula: '基础种子 0' },
      { index: 1, value: 1, deps: null, formula: '基础种子 1' },
    ],
    lastComputedIndex: null,
    lastStepNote:
      'fibs = 0 : 1 : zipWith (+) fibs (tail fibs)。前两项已在 WHNF，后续无穷项挂起在 <thunk: zipWith (+)> 中。',
  };
}

export function demandNextFib(state: LazyFibState): LazyFibState {
  const idx = state.cells.length;
  const prev2 = state.cells[idx - 2];
  const prev1 = state.cells[idx - 1];
  const val = prev2.value + prev1.value;
  const nextCell: FibCell = {
    index: idx,
    value: val,
    deps: [idx - 2, idx - 1],
    formula: `fibs!!${idx - 2} (${prev2.value}) + fibs!!${idx - 1} (${prev1.value})`,
  };
  return {
    cells: [...state.cells, nextCell],
    lastComputedIndex: idx,
    lastStepNote: `需求 fibs !! ${idx} -> 直接复用已记忆化 (Memoized) 的 WHNF 节点 fibs!!${idx - 2}=${prev2.value} 与 fibs!!${idx - 1}=${prev1.value}，仅耗时 O(1) 得出 ${val}，剩余尾部继续保持 Thunk。`,
  };
}

// Sieve of Eratosthenes
export interface PrimeCandidate {
  n: number;
  status: 'prime' | 'filtered';
  dividedBy?: number;
}

export interface LazyPrimesState {
  nextCandidate: number;
  primes: number[];
  tested: PrimeCandidate[];
  thunksForced: number;
  lastStepNote: string;
}

export function createInitialPrimesState(): LazyPrimesState {
  return {
    nextCandidate: 2,
    primes: [],
    tested: [],
    thunksForced: 0,
    lastStepNote:
      'primes = sieve [2..]。尚未发起任何需求，整个无穷自然数流 [2..] 与筛网管道均处于未展开 Thunk 状态。',
  };
}

export function demandNextPrime(state: LazyPrimesState): LazyPrimesState {
  let candidate = state.nextCandidate;
  const tested = [...state.tested];
  let forced = state.thunksForced;
  const eliminatedNotes: string[] = [];

  while (candidate < 200) {
    forced++;
    const divisor = state.primes.find((p) => candidate % p === 0);
    if (divisor !== undefined) {
      tested.push({ n: candidate, status: 'filtered', dividedBy: divisor });
      eliminatedNotes.push(`${candidate}(被${divisor}筛除)`);
      candidate++;
    } else {
      tested.push({ n: candidate, status: 'prime' });
      const nextPrimes = [...state.primes, candidate];
      const filterDesc =
        eliminatedNotes.length > 0 ? `跳过合数 ${eliminatedNotes.join('、')} 后，` : '';
      return {
        nextCandidate: candidate + 1,
        primes: nextPrimes,
        tested,
        thunksForced: forced,
        lastStepNote: `${filterDesc}强制 WHNF 得到新素数 ${candidate}，并向惰性管道追加筛网 (x \`mod\` ${candidate} /= 0)；[${candidate + 1}..] 保持未求值 Thunk。`,
      };
    }
  }
  return state;
}

// Non-strict evaluation vs bottom
export interface NonStrictStep {
  step: number;
  title: string;
  exprDisplay: string;
  lazyNodes: { label: string; state: 'whnf' | 'thunk' | 'discarded' | 'bottom-skipped' }[];
  explanation: string;
}

export interface NonStrictScenario {
  id: 'head-map' | 'const-div0' | 'take-div0';
  title: string;
  expr: string;
  ghciCode: string;
  strictResult: string;
  lazyResult: string;
  steps: NonStrictStep[];
}

export const NON_STRICT_SCENARIOS: NonStrictScenario[] = [
  {
    id: 'head-map',
    title: 'head (map (^2) [1..])',
    expr: 'head (map (^2) [1..])',
    ghciCode: 'head (map (^2) [1..])',
    strictResult: '无限循环 / 栈溢出 (严格求值试图先算完整个 [1..])',
    lazyResult: '1 (仅强制首个元素，忽略无限尾部)',
    steps: [
      {
        step: 0,
        title: '初始挂起表达式',
        exprDisplay: '<thunk: head (map (^2) [1..])>',
        lazyNodes: [{ label: 'head (map (^2) [1..])', state: 'thunk' }],
        explanation: '外部尚未请求打印结果，整个表达式只是一个顶层 Thunk。',
      },
      {
        step: 1,
        title: 'head 需求外层构造子 (:)',
        exprDisplay: 'head (<thunk: 1^2> : <thunk: map (^2) [2..]>)',
        lazyNodes: [
          { label: '1^2', state: 'thunk' },
          { label: 'map (^2) [2..]', state: 'thunk' },
        ],
        explanation: 'head 模式匹配 (x:_) 只需强制一层 cons (:)，迫使 [1..] 只产出 1，尾部 [2..] 完全不展开。',
      },
      {
        step: 2,
        title: '丢弃无限尾部',
        exprDisplay: '<thunk: 1^2>   (已丢弃 <thunk: map (^2) [2..] >)',
        lazyNodes: [
          { label: '1^2', state: 'thunk' },
          { label: 'map (^2) [2..]', state: 'discarded' },
        ],
        explanation: 'head 返回头部 thunk 1^2，并将通配符 _ 对应的无限列表尾部直接丢弃给 GC。',
      },
      {
        step: 3,
        title: '归约至最终 WHNF 值',
        exprDisplay: '1',
        lazyNodes: [
          { label: '1', state: 'whnf' },
          { label: 'map (^2) [2..]', state: 'discarded' },
        ],
        explanation: 'GHCi 输出结果时强制 1^2 -> 1。整个过程仅进行了 1 次平方运算。',
      },
    ],
  },
  {
    id: 'const-div0',
    title: 'const 42 (1 `div` 0)',
    expr: 'const 42 (1 `div` 0)',
    ghciCode: 'const 42 (1 `div` 0)',
    strictResult: '*** Exception: divide by zero (⊥ 崩溃)',
    lazyResult: '42 (第二个参数从未被求值，直接跳过 ⊥)',
    steps: [
      {
        step: 0,
        title: '传入未求值参数 (Call-by-Need)',
        exprDisplay: 'const <thunk: 42> <thunk: 1 `div` 0>',
        lazyNodes: [
          { label: 'x = 42', state: 'thunk' },
          { label: '_ = 1 `div` 0 (⊥)', state: 'thunk' },
        ],
        explanation: '与严格求值语言不同，Haskell 不会在进入 const 前先计算 1 `div` 0，而是将其封装为 Thunk 传入。',
      },
      {
        step: 1,
        title: '按定义展开 const x _ = x',
        exprDisplay: '<thunk: 42>   (跳过 <thunk: 1 `div` 0>)',
        lazyNodes: [
          { label: '42', state: 'thunk' },
          { label: '1 `div` 0 (⊥ 已跳过)', state: 'bottom-skipped' },
        ],
        explanation: 'const 的定义直接忽略第二参数 _，导致会抛出除零异常的 bottom (⊥) 表达式永远不会被触发。',
      },
      {
        step: 2,
        title: '安全返回 WHNF 结果',
        exprDisplay: '42',
        lazyNodes: [
          { label: '42', state: 'whnf' },
          { label: '1 `div` 0 (从未求值)', state: 'bottom-skipped' },
        ],
        explanation: '只强制第一参数得到 42，体现了非严格语义 (Non-strict semantics) 的按需特性。',
      },
    ],
  },
  {
    id: 'take-div0',
    title: 'take 3 (map (10 `div`) [5, 2, 1, 0])',
    expr: 'take 3 (map (10 `div`) [5, 2, 1, 0])',
    ghciCode: 'take 3 (map (div 10) [5, 2, 1, 0])',
    strictResult: '*** Exception: divide by zero (处理第 4 项 10 `div` 0 时崩溃)',
    lazyResult: '[2, 5, 10] (第 4 项从未被消费)',
    steps: [
      {
        step: 0,
        title: '列表元素均为独立 Thunk',
        exprDisplay: 'take 3 [<thunk:10/5>, <thunk:10/2>, <thunk:10/1>, <thunk:10/0>]',
        lazyNodes: [
          { label: '10 `div` 5', state: 'thunk' },
          { label: '10 `div` 2', state: 'thunk' },
          { label: '10 `div` 1', state: 'thunk' },
          { label: '10 `div` 0 (⊥)', state: 'thunk' },
        ],
        explanation: 'map 不会急切遍历列表，而是构造由 Thunk 组成的惰性骨架。',
      },
      {
        step: 1,
        title: 'take 3 仅消费前三个节点',
        exprDisplay: '2 : 5 : 10 : []   (丢弃 <thunk: 10 `div` 0>)',
        lazyNodes: [
          { label: '2', state: 'whnf' },
          { label: '5', state: 'whnf' },
          { label: '10', state: 'whnf' },
          { label: '10 `div` 0 (⊥ 已跳过)', state: 'bottom-skipped' },
        ],
        explanation: '当 take 的计数器归零时立即返回 []，隐藏在第 4 位的除零表达式不会被求值。',
      },
    ],
  },
];

// ============================================================================
// 3. ZIPPER DATA STRUCTURES (BINARY TREE ZIPPER & LIST ZIPPER)
// ============================================================================

export type TreeNode =
  | { kind: 'empty' }
  | {
      kind: 'node';
      id: string;
      value: string;
      left: TreeNode;
      right: TreeNode;
      modified?: boolean;
    };

export type TreeCrumb =
  | { side: 'left'; parentId: string; value: string; rightSubtree: TreeNode; modified?: boolean }
  | { side: 'right'; parentId: string; value: string; leftSubtree: TreeNode; modified?: boolean };

export interface TreeZipperState {
  focus: TreeNode;
  breadcrumbs: TreeCrumb[];
  moveHistory: string[];
  lastAction: string;
  lastError: string | null;
  copiedNodesCount: number;
  sharedNodesCount: number;
}

export interface PositionedTreeNode {
  id: string;
  value: string;
  x: number;
  y: number;
  role: 'focus-root' | 'focus-descendant' | 'ancestor' | 'sibling-context';
  crumbSide?: 'left' | 'right';
  modified: boolean;
}

export interface PositionedTreeEdge {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  role: 'focus' | 'crumb-path' | 'context';
  side: 'L' | 'R';
}

const emptyTree: TreeNode = { kind: 'empty' };

export function normalizeTreeChar(raw: string): string {
  const trimmed = raw.trim();
  const chars = Array.from(trimmed);
  return chars[0] ?? 'X';
}

export function formatHaskellChar(ch: string): string {
  const first = Array.from(ch)[0] ?? 'X';
  switch (first) {
    case '\\':
      return "'\\\\'";
    case "'":
      return "'\\''";
    case '\n':
      return "'\\n'";
    case '\t':
      return "'\\t'";
    case '\r':
      return "'\\r'";
    default:
      return `'${first}'`;
  }
}

function fmtIntArg(n: number): string {
  return n < 0 ? `(${n})` : String(n);
}

function mkNode(id: string, value: string, left: TreeNode = emptyTree, right: TreeNode = emptyTree): TreeNode {
  return { kind: 'node', id, value, left, right, modified: false };
}

export function createInitialFreeTree(): TreeNode {
  // LYAH Ch.14 inspired binary tree with clean 3-level structure (9 nodes)
  return mkNode(
    'n-P',
    'P',
    mkNode(
      'n-O',
      'O',
      mkNode('n-L1', 'L', mkNode('n-N', 'N'), mkNode('n-T', 'T')),
      mkNode('n-Y', 'Y', mkNode('n-S', 'S'), mkNode('n-A', 'A'))
    ),
    mkNode(
      'n-L2',
      'L',
      mkNode('n-W', 'W', mkNode('n-C', 'C'), mkNode('n-R', 'R')),
      mkNode('n-A2', 'A', mkNode('n-A3', 'A'), mkNode('n-C2', 'C'))
    )
  );
}

function countNodes(t: TreeNode): number {
  if (t.kind === 'empty') return 0;
  return 1 + countNodes(t.left) + countNodes(t.right);
}

function countModifiedNodes(t: TreeNode): number {
  if (t.kind === 'empty') return 0;
  return (t.modified ? 1 : 0) + countModifiedNodes(t.left) + countModifiedNodes(t.right);
}

export function reconstructRootTree(focus: TreeNode, breadcrumbs: TreeCrumb[]): TreeNode {
  let curr = focus;
  for (const crumb of breadcrumbs) {
    if (crumb.side === 'left') {
      curr = {
        kind: 'node',
        id: crumb.parentId,
        value: crumb.value,
        left: curr,
        right: crumb.rightSubtree,
        modified: Boolean(crumb.modified || (curr.kind === 'node' && curr.modified)),
      };
    } else {
      curr = {
        kind: 'node',
        id: crumb.parentId,
        value: crumb.value,
        left: crumb.leftSubtree,
        right: curr,
        modified: Boolean(crumb.modified || (curr.kind === 'node' && curr.modified)),
      };
    }
  }
  return curr;
}

export function createInitialTreeZipper(): TreeZipperState {
  const root = createInitialFreeTree();
  return {
    focus: root,
    breadcrumbs: [],
    moveHistory: [],
    lastAction: '初始化 Zipper：焦点位于根节点 P，Breadcrumbs 为空列表 []。',
    lastError: null,
    copiedNodesCount: 0,
    sharedNodesCount: countNodes(root),
  };
}

export function treeGoLeft(state: TreeZipperState): TreeZipperState {
  if (state.focus.kind === 'empty') {
    return {
      ...state,
      lastError: 'goLeft 返回 Nothing：当前焦点已是 Empty 叶子，无法继续向左下潜。',
    };
  }
  const { id, value, left, right, modified } = state.focus;
  const crumb: TreeCrumb = {
    side: 'left',
    parentId: id,
    value,
    rightSubtree: right,
    modified,
  };
  const nextBreadcrumbs = [crumb, ...state.breadcrumbs];
  const full = reconstructRootTree(left, nextBreadcrumbs);
  const copied = countModifiedNodes(full);
  return {
    focus: left,
    breadcrumbs: nextBreadcrumbs,
    moveHistory: [...state.moveHistory, 'goLeft'],
    lastAction: `goLeft：焦点移至左子树 (${left.kind === 'node' ? left.value : 'Empty'})，将 LeftCrumb ${formatHaskellChar(value)} (右子树) 压入 Breadcrumbs 栈顶（O(1)）。`,
    lastError: null,
    copiedNodesCount: copied,
    sharedNodesCount: countNodes(full) - copied,
  };
}

export function treeGoRight(state: TreeZipperState): TreeZipperState {
  if (state.focus.kind === 'empty') {
    return {
      ...state,
      lastError: 'goRight 返回 Nothing：当前焦点已是 Empty 叶子，无法继续向右下潜。',
    };
  }
  const { id, value, left, right, modified } = state.focus;
  const crumb: TreeCrumb = {
    side: 'right',
    parentId: id,
    value,
    leftSubtree: left,
    modified,
  };
  const nextBreadcrumbs = [crumb, ...state.breadcrumbs];
  const full = reconstructRootTree(right, nextBreadcrumbs);
  const copied = countModifiedNodes(full);
  return {
    focus: right,
    breadcrumbs: nextBreadcrumbs,
    moveHistory: [...state.moveHistory, 'goRight'],
    lastAction: `goRight：焦点移至右子树 (${right.kind === 'node' ? right.value : 'Empty'})，将 RightCrumb ${formatHaskellChar(value)} (左子树) 压入 Breadcrumbs 栈顶（O(1)）。`,
    lastError: null,
    copiedNodesCount: copied,
    sharedNodesCount: countNodes(full) - copied,
  };
}

export function treeGoUp(state: TreeZipperState): TreeZipperState {
  if (state.breadcrumbs.length === 0) {
    return {
      ...state,
      lastError: 'goUp 返回 Nothing：Breadcrumbs 已为空，当前焦点已在整棵树的根节点。',
    };
  }
  const [top, ...rest] = state.breadcrumbs;
  const focusModified = state.focus.kind === 'node' && Boolean(state.focus.modified);
  const rebuilt: TreeNode =
    top.side === 'left'
      ? {
          kind: 'node',
          id: top.parentId,
          value: top.value,
          left: state.focus,
          right: top.rightSubtree,
          modified: Boolean(top.modified || focusModified),
        }
      : {
          kind: 'node',
          id: top.parentId,
          value: top.value,
          left: top.leftSubtree,
          right: state.focus,
          modified: Boolean(top.modified || focusModified),
        };
  const full = reconstructRootTree(rebuilt, rest);
  const copied = countModifiedNodes(full);
  return {
    focus: rebuilt,
    breadcrumbs: rest,
    moveHistory: [...state.moveHistory, 'goUp'],
    lastAction: `goUp：弹出栈顶 ${top.side === 'left' ? 'LeftCrumb' : 'RightCrumb'} ${formatHaskellChar(top.value)}，以 O(1) 缝合回父节点（未改动的兄弟子树直接指针复用）。`,
    lastError: null,
    copiedNodesCount: copied,
    sharedNodesCount: countNodes(full) - copied,
  };
}

export function treeModifyFocus(state: TreeZipperState, newVal: string): TreeZipperState {
  const cleanVal = normalizeTreeChar(newVal);
  const charLit = formatHaskellChar(cleanVal);
  if (state.focus.kind === 'empty') {
    return {
      ...state,
      lastError: 'modify 无效：当前焦点为 Empty，需先 goUp 回到具体 Node 节点再修改值。',
    };
  }
  const oldVal = state.focus.value;
  const nextFocus: TreeNode = {
    ...state.focus,
    value: cleanVal,
    modified: true,
  };
  const full = reconstructRootTree(nextFocus, state.breadcrumbs);
  const copied = countModifiedNodes(full);
  return {
    focus: nextFocus,
    breadcrumbs: state.breadcrumbs,
    moveHistory: [...state.moveHistory, `modify (const ${charLit})`],
    lastAction: `modify：纯函数 O(1) 替换焦点值 ${formatHaskellChar(oldVal)} -> ${charLit}。原有左右子树与 Breadcrumbs 中所有兄弟子树 100% 结构共享，无需拷贝整棵树。`,
    lastError: null,
    copiedNodesCount: copied,
    sharedNodesCount: countNodes(full) - copied,
  };
}

export function treeTopMost(state: TreeZipperState): TreeZipperState {
  if (state.breadcrumbs.length === 0) {
    return {
      ...state,
      lastAction: 'topMost：已在根节点，无需向上缝合。',
      lastError: null,
    };
  }
  let curr = state;
  while (curr.breadcrumbs.length > 0) {
    curr = treeGoUp(curr);
  }
  return {
    ...curr,
    moveHistory: [...state.moveHistory, 'topMost'],
    lastAction: `topMost：沿 Breadcrumbs 逐层回溯至根节点，仅重塑了路径上的 ${curr.copiedNodesCount} 个节点，其余 ${curr.sharedNodesCount} 个节点完全结构共享。`,
    lastError: null,
  };
}

export function formatTreeHaskell(t: TreeNode, maxDepth = 3): string {
  if (t.kind === 'empty') return 'Empty';
  const charLit = formatHaskellChar(t.value);
  if (maxDepth <= 0) return `Node ${charLit} ...`;
  const l = t.left.kind === 'empty' ? 'Empty' : `(${formatTreeHaskell(t.left, maxDepth - 1)})`;
  const r = t.right.kind === 'empty' ? 'Empty' : `(${formatTreeHaskell(t.right, maxDepth - 1)})`;
  return `Node ${charLit} ${l} ${r}`;
}

export function formatCrumbHaskell(c: TreeCrumb): string {
  const charLit = formatHaskellChar(c.value);
  if (c.side === 'left') {
    const sub = c.rightSubtree.kind === 'empty' ? 'Empty' : `(${formatTreeHaskell(c.rightSubtree, 1)})`;
    return `LeftCrumb ${charLit} ${sub}`;
  }
  const sub = c.leftSubtree.kind === 'empty' ? 'Empty' : `(${formatTreeHaskell(c.leftSubtree, 1)})`;
  return `RightCrumb ${charLit} ${sub}`;
}

export function layoutTreeZipper(state: TreeZipperState): {
  nodes: PositionedTreeNode[];
  edges: PositionedTreeEdge[];
  focusBounds: { x: number; y: number; width: number; height: number } | null;
} {
  const fullTree = reconstructRootTree(state.focus, state.breadcrumbs);
  // Path from root down to focus
  const pathFromRoot = [...state.breadcrumbs].reverse();
  const ancestorIds = new Set(state.breadcrumbs.map((b) => b.parentId));
  const crumbSideById = new Map<string, 'left' | 'right'>(
    state.breadcrumbs.map((b) => [b.parentId, b.side])
  );
  const focusRootId = state.focus.kind === 'node' ? state.focus.id : null;

  const focusSubtreeIds = new Set<string>();
  function collectIds(t: TreeNode) {
    if (t.kind === 'empty') return;
    focusSubtreeIds.add(t.id);
    collectIds(t.left);
    collectIds(t.right);
  }
  collectIds(state.focus);

  // Track which path edges belong to the breadcrumb trail
  const crumbEdgeKeys = new Set<string>();
  let walk = fullTree;
  for (const crumb of pathFromRoot) {
    if (walk.kind !== 'node') break;
    const nextNode = crumb.side === 'left' ? walk.left : walk.right;
    if (nextNode.kind === 'node') {
      crumbEdgeKeys.add(`${walk.id}->${nextNode.id}`);
    }
    walk = nextNode;
  }

  const nodes: PositionedTreeNode[] = [];
  const edges: PositionedTreeEdge[] = [];
  const SVG_WIDTH = 560;
  const LEVEL_Y = [46, 118, 192, 266];

  function traverse(t: TreeNode, depth: number, minX: number, maxX: number) {
    if (t.kind === 'empty') return;
    const x = (minX + maxX) / 2;
    const y = LEVEL_Y[depth] ?? 46 + depth * 72;

    let role: PositionedTreeNode['role'] = 'sibling-context';
    if (t.id === focusRootId) {
      role = 'focus-root';
    } else if (focusSubtreeIds.has(t.id)) {
      role = 'focus-descendant';
    } else if (ancestorIds.has(t.id)) {
      role = 'ancestor';
    }

    nodes.push({
      id: t.id,
      value: t.value,
      x,
      y,
      role,
      crumbSide: crumbSideById.get(t.id),
      modified: Boolean(t.modified),
    });

    const mid = (minX + maxX) / 2;
    if (t.left.kind === 'node') {
      const childX = (minX + mid) / 2;
      const childY = LEVEL_Y[depth + 1] ?? 46 + (depth + 1) * 72;
      const key = `${t.id}->${t.left.id}`;
      const edgeRole =
        focusSubtreeIds.has(t.id) && focusSubtreeIds.has(t.left.id)
          ? 'focus'
          : crumbEdgeKeys.has(key)
            ? 'crumb-path'
            : 'context';
      edges.push({
        id: key,
        fromX: x,
        fromY: y,
        toX: childX,
        toY: childY,
        role: edgeRole,
        side: 'L',
      });
      traverse(t.left, depth + 1, minX, mid);
    }
    if (t.right.kind === 'node') {
      const childX = (mid + maxX) / 2;
      const childY = LEVEL_Y[depth + 1] ?? 46 + (depth + 1) * 72;
      const key = `${t.id}->${t.right.id}`;
      const edgeRole =
        focusSubtreeIds.has(t.id) && focusSubtreeIds.has(t.right.id)
          ? 'focus'
          : crumbEdgeKeys.has(key)
            ? 'crumb-path'
            : 'context';
      edges.push({
        id: key,
        fromX: x,
        fromY: y,
        toX: childX,
        toY: childY,
        role: edgeRole,
        side: 'R',
      });
      traverse(t.right, depth + 1, mid, maxX);
    }
  }

  traverse(fullTree, 0, 20, SVG_WIDTH - 20);

  // Compute bounding box around the focus subtree for the crisp accent halo
  const focusNodes = nodes.filter((n) => n.role === 'focus-root' || n.role === 'focus-descendant');
  let focusBounds: { x: number; y: number; width: number; height: number } | null = null;
  if (focusNodes.length > 0) {
    const xs = focusNodes.map((n) => n.x);
    const ys = focusNodes.map((n) => n.y);
    const padX = 28;
    const padY = 26;
    const minX = Math.min(...xs) - padX;
    const maxX = Math.max(...xs) + padX;
    const minY = Math.min(...ys) - padY;
    const maxY = Math.max(...ys) + padY;
    focusBounds = {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  return { nodes, edges, focusBounds };
}

export function generateTreeZipperGhci(history: string[]): string {
  const steps = history.length > 0 ? history : ['goLeft', 'goRight'];
  const chain = steps
    .map((s) => (s.includes(' ') && !s.startsWith('(') ? `(${s})` : s))
    .join(' `pipe` ');
  return `let { pipe x f = f x; freeTree = [("",'P'),("L",'O'),("LL",'L'),("LLL",'N'),("LLR",'T'),("LR",'Y'),("LRL",'S'),("LRR",'A'),("R",'L'),("RL",'W'),("RLL",'C'),("RLR",'R'),("RR",'A'),("RRL",'A'),("RRR",'C')]; findVal k xs = case xs of { [] -> Nothing; ((p,v):rest) -> if p == k then Just v else findVal k rest }; goLeft (bs, t) = ('L':bs, t); goRight (bs, t) = ('R':bs, t); goUp (bs, t) = case bs of { (_:rest) -> (rest, t); [] -> ([], t) }; modify f (bs, t) = let { p = reverse bs } in (bs, map (\\(k,v) -> if k == p then (k, f v) else (k, v)) t); topMost (bs, t) = case bs of { [] -> ([], t); _ -> topMost (goUp (bs, t)) }; view (bs, t) = (findVal (reverse bs) t, bs) } in view (([], freeTree) \`pipe\` ${chain})`;
}

// ============================================================================
// LIST ZIPPER SIMULATOR
// ============================================================================

export interface ListZipperState {
  focus: number[];
  breadcrumbs: number[]; // Stored reversed for O(1) cons/uncons!
  moveHistory: string[];
  lastAction: string;
  lastError: string | null;
}

export function createInitialListZipper(): ListZipperState {
  return {
    focus: [1, 2, 3, 4, 5, 6],
    breadcrumbs: [],
    moveHistory: [],
    lastAction: '初始化 ListZipper ([1,2,3,4,5,6], [])：焦点位于表头 1，左侧 Breadcrumbs 为空栈。',
    lastError: null,
  };
}

export function listGoForward(state: ListZipperState): ListZipperState {
  if (state.focus.length === 0) {
    return {
      ...state,
      lastError: 'goForward 失败：焦点列表已空 []，无法继续前进。',
    };
  }
  const [x, ...xs] = state.focus;
  return {
    focus: xs,
    breadcrumbs: [x, ...state.breadcrumbs],
    moveHistory: [...state.moveHistory, 'goForward'],
    lastAction: `goForward：从焦点表头 O(1) 取出 ${x}，通过 (:) 压入 Breadcrumbs 栈顶（逆序存放保证 O(1)）。`,
    lastError: null,
  };
}

export function listGoBack(state: ListZipperState): ListZipperState {
  if (state.breadcrumbs.length === 0) {
    return {
      ...state,
      lastError: 'goBack 失败：Breadcrumbs 已为空 []，无法继续回退。',
    };
  }
  const [b, ...bs] = state.breadcrumbs;
  return {
    focus: [b, ...state.focus],
    breadcrumbs: bs,
    moveHistory: [...state.moveHistory, 'goBack'],
    lastAction: `goBack：从 Breadcrumbs 栈顶 O(1) 弹出 ${b}，重新 cons 到焦点列表头部。`,
    lastError: null,
  };
}

export function listModifyHead(state: ListZipperState, newVal: number): ListZipperState {
  if (state.focus.length === 0) {
    return {
      ...state,
      lastError: 'modify 失败：当前焦点列表为空，请先 goBack 或 insert。',
    };
  }
  const [oldHead, ...rest] = state.focus;
  return {
    focus: [newVal, ...rest],
    breadcrumbs: state.breadcrumbs,
    moveHistory: [...state.moveHistory, `(\\(x:xs, bs) -> (${fmtIntArg(newVal)}:xs, bs))`],
    lastAction: `O(1) 不可变修改：焦点表头 ${oldHead} -> ${newVal}，尾部 [${rest.join(', ')}] 与 Breadcrumbs 完全结构共享。`,
    lastError: null,
  };
}

export function listInsertAtFocus(state: ListZipperState, val: number): ListZipperState {
  return {
    focus: [val, ...state.focus],
    breadcrumbs: state.breadcrumbs,
    moveHistory: [...state.moveHistory, `(\\(xs, bs) -> (${fmtIntArg(val)}:xs, bs))`],
    lastAction: `O(1) 插入元素 ${val} 到当前焦点位置（单次 cons，无需遍历列表）。`,
    lastError: null,
  };
}

export function listDeleteAtFocus(state: ListZipperState): ListZipperState {
  if (state.focus.length === 0) {
    return {
      ...state,
      lastError: 'delete 失败：当前焦点列表为空。',
    };
  }
  const [removed, ...rest] = state.focus;
  return {
    focus: rest,
    breadcrumbs: state.breadcrumbs,
    moveHistory: [...state.moveHistory, `(\\(x:xs, bs) -> (xs, bs))`],
    lastAction: `O(1) 删除当前焦点元素 ${removed}，直接指向原尾部列表。`,
    lastError: null,
  };
}

export function listRewindAll(state: ListZipperState): ListZipperState {
  if (state.breadcrumbs.length === 0) {
    return {
      ...state,
      lastAction: '已在列表最左端，无需回卷。',
      lastError: null,
    };
  }
  const restored = [...[...state.breadcrumbs].reverse(), ...state.focus];
  return {
    focus: restored,
    breadcrumbs: [],
    moveHistory: [...state.moveHistory, 'rewind'],
    lastAction: `topMost / rewind：将全部 Breadcrumbs 逆序缝合回列表头部，还原完整列表 [${restored.join(', ')}]。`,
    lastError: null,
  };
}

export function generateListZipperGhci(history: string[]): string {
  const steps = history.length > 0 ? history : ['goForward', 'goForward', 'goBack'];
  const chain = steps.join(' `pipe` ');
  return `let { pipe x f = f x; goForward (x:xs, bs) = (xs, x:bs); goBack (xs, b:bs) = (b:xs, bs); rewind z = case z of { (xs, []) -> (xs, []); _ -> rewind (goBack z) } } in ([1,2,3,4,5,6] :: [Int], [] :: [Int]) \`pipe\` ${chain}`;
}
