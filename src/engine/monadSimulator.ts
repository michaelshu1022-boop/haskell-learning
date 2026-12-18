// ============================================================================
// Functor / Applicative / Monad Interactive Simulation Engine
// Pure TypeScript — zero DOM dependencies, mathematically aligned with GHC base
// ============================================================================

export type PipelineMode = 'functor' | 'applicative' | 'monad';

export function fmtIntArg(n: number): string {
  return n < 0 ? `(${n})` : String(n);
}

function wrapNegativeStr(s: string): string {
  const trimmed = s.trim();
  return /^-\d+(?:\.\d+)?$/.test(trimmed) ? `(${trimmed})` : trimmed;
}

function quoteHaskellString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export interface TypeBinding {
  varName: string;
  concrete: string;
  role: string;
}

export interface PipelineStage {
  index: number;
  id: 'input' | 'unbox' | 'apply' | 'rebox';
  label: string;
  subtitle: string;
  caption: string;
  contextShell: string;
  innerValues: string[];
  fnLabel: string;
  /** For Monad apply stage, shows nested m (m b) produced by plain fmap */
  nestedValue?: string;
  outputDisplay: string;
  shortCircuited: boolean;
  highlightNestedWarning?: boolean;
}

export interface PipelineSimulation {
  mode: PipelineMode;
  operator: string;
  className: 'Functor' | 'Applicative' | 'Monad';
  moduleName: string;
  hackageSignature: string;
  instantiatedSignature: string;
  bindings: TypeBinding[];
  expression: string;
  finalResult: string;
  isShortCircuit: boolean;
  ghciCode: string;
  ghciLabel: string;
  stages: PipelineStage[];
  summaryNote: string;
}

// ---------- Tab 1: Functor Options ----------

export type FunctorContextId = 'just5' | 'nothing' | 'list123' | 'right5' | 'leftErr';
export type FunctorFnId = 'add3' | 'mul2' | 'show';

export interface FunctorContextOption {
  id: FunctorContextId;
  label: string;
  contextName: string;
  typeCon: string;
  innerType: string;
  values: number[];
  isEmpty: boolean;
  emptyTag?: string;
}

export interface FunctorFnOption {
  id: FunctorFnId;
  label: string;
  haskell: string;
  signature: string;
  outputType: string;
  apply: (n: number) => string;
}

export const FUNCTOR_CONTEXTS: FunctorContextOption[] = [
  {
    id: 'just5',
    label: 'Just 5',
    contextName: 'Maybe',
    typeCon: 'Maybe',
    innerType: 'Int',
    values: [5],
    isEmpty: false,
  },
  {
    id: 'nothing',
    label: 'Nothing',
    contextName: 'Maybe',
    typeCon: 'Maybe',
    innerType: 'Int',
    values: [],
    isEmpty: true,
    emptyTag: 'Nothing',
  },
  {
    id: 'list123',
    label: '[1, 2, 3]',
    contextName: 'List',
    typeCon: '[]',
    innerType: 'Int',
    values: [1, 2, 3],
    isEmpty: false,
  },
  {
    id: 'right5',
    label: 'Right 5',
    contextName: 'Either String',
    typeCon: 'Either String',
    innerType: 'Int',
    values: [5],
    isEmpty: false,
  },
  {
    id: 'leftErr',
    label: 'Left "err"',
    contextName: 'Either String',
    typeCon: 'Either String',
    innerType: 'Int',
    values: [],
    isEmpty: true,
    emptyTag: 'Left "err"',
  },
];

export const FUNCTOR_FUNCTIONS: FunctorFnOption[] = [
  {
    id: 'add3',
    label: '(+3)',
    haskell: '(+3)',
    signature: 'Int -> Int',
    outputType: 'Int',
    apply: (n) => String(n + 3),
  },
  {
    id: 'mul2',
    label: '(*2)',
    haskell: '(*2)',
    signature: 'Int -> Int',
    outputType: 'Int',
    apply: (n) => String(n * 2),
  },
  {
    id: 'show',
    label: 'show',
    haskell: 'show',
    signature: 'Int -> String',
    outputType: 'String',
    apply: (n) => `"${n}"`,
  },
];

function wrapFunctorOutput(ctx: FunctorContextOption, mapped: string[]): string {
  if (ctx.isEmpty) return ctx.emptyTag ?? 'Nothing';
  if (ctx.typeCon === 'Maybe') return `Just ${wrapNegativeStr(mapped[0])}`;
  if (ctx.typeCon === '[]') return `[${mapped.join(', ')}]`;
  return `Right ${wrapNegativeStr(mapped[0])}`;
}

export function simulateFunctor(
  ctxId: FunctorContextId,
  fnId: FunctorFnId,
): PipelineSimulation {
  const ctx = FUNCTOR_CONTEXTS.find((c) => c.id === ctxId) ?? FUNCTOR_CONTEXTS[0];
  const fn = FUNCTOR_FUNCTIONS.find((f) => f.id === fnId) ?? FUNCTOR_FUNCTIONS[0];

  const mapped = ctx.values.map(fn.apply);
  const finalResult = wrapFunctorOutput(ctx, mapped);
  const fTypeA = ctx.typeCon === '[]' ? `[${ctx.innerType}]` : `${ctx.typeCon} ${ctx.innerType}`;
  const fTypeB = ctx.typeCon === '[]' ? `[${fn.outputType}]` : `${ctx.typeCon} ${fn.outputType}`;
  const expr = `${fn.haskell} <$> ${ctx.label}`;

  const ghciExpr =
    ctx.id === 'leftErr'
      ? `${fn.haskell} <$> (Left "err" :: Either String Int)`
      : ctx.id === 'right5'
        ? `${fn.haskell} <$> (Right 5 :: Either String Int)`
        : ctx.id === 'nothing'
          ? `${fn.haskell} <$> (Nothing :: Maybe Int)`
          : `${fn.haskell} <$> (${ctx.label} :: ${fTypeA})`;

  const stages: PipelineStage[] = [
    {
      index: 0,
      id: 'input',
      label: '1. 输入盒子与纯函数',
      subtitle: 'Pure function + Context f a',
      caption: `纯函数 ${fn.haskell} 不知道外部上下文 ${ctx.typeCon} 的存在，等待 fmap (<$>) 将其提升进容器。`,
      contextShell: ctx.contextName,
      innerValues: ctx.isEmpty ? [ctx.emptyTag ?? 'Empty'] : ctx.values.map(String),
      fnLabel: fn.haskell,
      outputDisplay: ctx.label,
      shortCircuited: false,
    },
    {
      index: 1,
      id: 'unbox',
      label: '2. 拆开上下文外壳',
      subtitle: ctx.isEmpty ? 'Short-circuit empty context' : 'Extract inner value(s)',
      caption: ctx.isEmpty
        ? `检测到空/错误上下文 ${ctx.emptyTag}：fmap 不会调用 ${fn.haskell}，直接短路保留原结构。`
        : `保留 ${ctx.typeCon} 外壳结构，取出内部元素 ${ctx.values.join(', ')} 准备变换。`,
      contextShell: ctx.contextName,
      innerValues: ctx.isEmpty ? [ctx.emptyTag ?? 'Empty'] : ctx.values.map(String),
      fnLabel: fn.haskell,
      outputDisplay: ctx.isEmpty ? (ctx.emptyTag ?? 'Nothing') : ctx.values.join(', '),
      shortCircuited: ctx.isEmpty,
    },
    {
      index: 2,
      id: 'apply',
      label: '3. 应用纯函数 (a -> b)',
      subtitle: ctx.isEmpty ? 'Bypassed (0 applications)' : 'Apply pure transformation',
      caption: ctx.isEmpty
        ? `纯函数 ${fn.haskell} 被跳过，上下文保持 ${ctx.emptyTag} 不变。`
        : ctx.values.map((v, i) => `${fn.haskell} ${v} = ${mapped[i]}`).join(' ； '),
      contextShell: ctx.contextName,
      innerValues: ctx.isEmpty ? [ctx.emptyTag ?? 'Empty'] : mapped,
      fnLabel: fn.haskell,
      outputDisplay: ctx.isEmpty ? (ctx.emptyTag ?? 'Nothing') : mapped.join(', '),
      shortCircuited: ctx.isEmpty,
    },
    {
      index: 3,
      id: 'rebox',
      label: '4. 保持结构重新封装 f b',
      subtitle: 'Re-wrap into identical shape',
      caption: ctx.isEmpty
        ? `输出仍为 ${finalResult}，类型由 ${fTypeA} 变换为 ${fTypeB}。`
        : `将结果按原容器形状封装回 ${ctx.typeCon}，得到 ${finalResult} :: ${fTypeB}。`,
      contextShell: ctx.contextName,
      innerValues: ctx.isEmpty ? [ctx.emptyTag ?? 'Empty'] : mapped,
      fnLabel: fn.haskell,
      outputDisplay: finalResult,
      shortCircuited: ctx.isEmpty,
    },
  ];

  return {
    mode: 'functor',
    operator: '<$>',
    className: 'Functor',
    moduleName: 'Data.Functor / Prelude',
    hackageSignature: '(<$>) :: Functor f => (a -> b) -> f a -> f b',
    instantiatedSignature: `(${fn.signature}) -> ${fTypeA} -> ${fTypeB}`,
    bindings: [
      { varName: 'f', concrete: ctx.typeCon, role: '上下文容器' },
      { varName: 'a', concrete: ctx.innerType, role: '输入值类型' },
      { varName: 'b', concrete: fn.outputType, role: '输出值类型' },
    ],
    expression: expr,
    finalResult,
    isShortCircuit: ctx.isEmpty,
    ghciCode: ghciExpr,
    ghciLabel: `Functor: ${expr}`,
    stages,
    summaryNote:
      'Functor 保证“只改内容，不改容器形状”：它无法决定生成 Nothing 或改变列表长度，因为传入的是纯函数 a -> b。',
  };
}

// ---------- Tab 1: Applicative Options ----------

export type ApplicativePresetId =
  | 'just_just'
  | 'just_nothing'
  | 'nothing_just'
  | 'list_cartesian'
  | 'right_right'
  | 'right_left';

export interface ApplicativePreset {
  id: ApplicativePresetId;
  label: string;
  shortDesc: string;
  typeCon: string;
  fnBoxLabel: string;
  valBoxLabel: string;
  fnItems: { label: string; apply: (n: number) => number }[];
  valItems: number[];
  fnEmpty?: string;
  valEmpty?: string;
  ghciCode: string;
}

export const APPLICATIVE_PRESETS: ApplicativePreset[] = [
  {
    id: 'just_just',
    label: 'Just (+3) <*> Just 5',
    shortDesc: '两侧皆有值，解包组合',
    typeCon: 'Maybe',
    fnBoxLabel: 'Just (+3)',
    valBoxLabel: 'Just 5',
    fnItems: [{ label: '(+3)', apply: (n) => n + 3 }],
    valItems: [5],
    ghciCode: 'Just (+3) <*> Just (5 :: Int)',
  },
  {
    id: 'just_nothing',
    label: 'Just (+3) <*> Nothing',
    shortDesc: '右侧参数缺失，短路为 Nothing',
    typeCon: 'Maybe',
    fnBoxLabel: 'Just (+3)',
    valBoxLabel: 'Nothing',
    fnItems: [{ label: '(+3)', apply: (n) => n + 3 }],
    valItems: [],
    valEmpty: 'Nothing',
    ghciCode: 'Just (+3) <*> (Nothing :: Maybe Int)',
  },
  {
    id: 'nothing_just',
    label: 'Nothing <*> Just 5',
    shortDesc: '左侧函数缺失，无法应用',
    typeCon: 'Maybe',
    fnBoxLabel: 'Nothing',
    valBoxLabel: 'Just 5',
    fnItems: [],
    valItems: [5],
    fnEmpty: 'Nothing',
    ghciCode: '(Nothing :: Maybe (Int -> Int)) <*> Just 5',
  },
  {
    id: 'list_cartesian',
    label: '[(*2), (+10)] <*> [1, 2, 3]',
    shortDesc: '非确定性笛卡尔积分支组合',
    typeCon: '[]',
    fnBoxLabel: '[(*2), (+10)]',
    valBoxLabel: '[1, 2, 3]',
    fnItems: [
      { label: '(*2)', apply: (n) => n * 2 },
      { label: '(+10)', apply: (n) => n + 10 },
    ],
    valItems: [1, 2, 3],
    ghciCode: '[(*2), (+10)] <*> [1, 2, 3 :: Int]',
  },
  {
    id: 'right_right',
    label: 'Right (*2) <*> Right 7',
    shortDesc: 'Either 两侧均成功，计算 Right 14',
    typeCon: 'Either String',
    fnBoxLabel: 'Right (*2)',
    valBoxLabel: 'Right 7',
    fnItems: [{ label: '(*2)', apply: (n) => n * 2 }],
    valItems: [7],
    ghciCode: '(Right (*2) :: Either String (Int -> Int)) <*> Right 7',
  },
  {
    id: 'right_left',
    label: 'Right (*2) <*> Left "err"',
    shortDesc: 'Either 保留首个 Left 错误信息',
    typeCon: 'Either String',
    fnBoxLabel: 'Right (*2)',
    valBoxLabel: 'Left "err"',
    fnItems: [{ label: '(*2)', apply: (n) => n * 2 }],
    valItems: [],
    valEmpty: 'Left "err"',
    ghciCode: '(Right (*2) :: Either String (Int -> Int)) <*> Left "err"',
  },
];

export function simulateApplicative(presetId: ApplicativePresetId): PipelineSimulation {
  const preset =
    APPLICATIVE_PRESETS.find((p) => p.id === presetId) ?? APPLICATIVE_PRESETS[0];

  const shortCircuit = Boolean(preset.fnEmpty || preset.valEmpty);
  const shortTag = preset.fnEmpty ?? preset.valEmpty ?? 'Nothing';

  const pairs: string[] = [];
  const results: string[] = [];
  if (!shortCircuit) {
    for (const fn of preset.fnItems) {
      for (const v of preset.valItems) {
        const res = fn.apply(v);
        pairs.push(`${fn.label} ${v} = ${res}`);
        results.push(String(res));
      }
    }
  }

  let finalResult: string;
  if (shortCircuit) {
    finalResult = shortTag;
  } else if (preset.typeCon === '[]') {
    finalResult = `[${results.join(', ')}]`;
  } else if (preset.typeCon === 'Maybe') {
    finalResult = `Just ${results[0]}`;
  } else {
    finalResult = `Right ${results[0]}`;
  }

  const fFn =
    preset.typeCon === '[]'
      ? '[Int -> Int]'
      : `${preset.typeCon} (Int -> Int)`;
  const fA = preset.typeCon === '[]' ? '[Int]' : `${preset.typeCon} Int`;

  const stages: PipelineStage[] = [
    {
      index: 0,
      id: 'input',
      label: '1. 双容器输入 f (a -> b) 与 f a',
      subtitle: 'Wrapped function + Wrapped value',
      caption: `函数本身也位于上下文 ${preset.typeCon} 内部：左侧 ${preset.fnBoxLabel}，右侧 ${preset.valBoxLabel}。`,
      contextShell: preset.typeCon,
      innerValues: [preset.fnBoxLabel, preset.valBoxLabel],
      fnLabel: preset.fnBoxLabel,
      outputDisplay: `${preset.fnBoxLabel} <*> ${preset.valBoxLabel}`,
      shortCircuited: false,
    },
    {
      index: 1,
      id: 'unbox',
      label: '2. 协同检视双侧上下文',
      subtitle: shortCircuit ? 'Context failure detected' : 'Unbox both containers',
      caption: shortCircuit
        ? `检测到上下文失败（${shortTag}）：只要函数盒子或参数盒子任意一方失败，应用即短路。`
        : preset.typeCon === '[]'
          ? `展开两侧列表：${preset.fnItems.length} 个函数 × ${preset.valItems.length} 个参数，将产生 ${preset.fnItems.length * preset.valItems.length} 组笛卡尔配对。`
          : `两侧容器均包含有效值，取出函数 ${preset.fnItems[0].label} 与参数 ${preset.valItems[0]}。`,
      contextShell: preset.typeCon,
      innerValues: shortCircuit
        ? [shortTag]
        : [
            preset.fnItems.map((f) => f.label).join(', '),
            preset.valItems.map(String).join(', '),
          ],
      fnLabel: '<*>',
      outputDisplay: shortCircuit ? shortTag : '配对就绪',
      shortCircuited: shortCircuit,
    },
    {
      index: 2,
      id: 'apply',
      label: '3. 跨盒子组合应用',
      subtitle: shortCircuit ? 'Skipped application' : 'Apply every wrapped function to value',
      caption: shortCircuit
        ? `由于上下文已短路为 ${shortTag}，不会执行任何内部函数调用。`
        : pairs.join(' ； '),
      contextShell: preset.typeCon,
      innerValues: shortCircuit ? [shortTag] : results,
      fnLabel: '<*>',
      outputDisplay: shortCircuit ? shortTag : results.join(', '),
      shortCircuited: shortCircuit,
    },
    {
      index: 3,
      id: 'rebox',
      label: '4. 合并上下文输出 f b',
      subtitle: 'Combine contexts into f b',
      caption: `Applicative 将两个独立计算上下文合并为单个结果 ${finalResult} :: ${fA}。`,
      contextShell: preset.typeCon,
      innerValues: shortCircuit ? [shortTag] : results,
      fnLabel: '<*>',
      outputDisplay: finalResult,
      shortCircuited: shortCircuit,
    },
  ];

  return {
    mode: 'applicative',
    operator: '<*>',
    className: 'Applicative',
    moduleName: 'Control.Applicative / Prelude',
    hackageSignature: '(<*>) :: Applicative f => f (a -> b) -> f a -> f b',
    instantiatedSignature: `${fFn} -> ${fA} -> ${fA}`,
    bindings: [
      { varName: 'f', concrete: preset.typeCon, role: 'Applicative 容器' },
      { varName: 'a', concrete: 'Int', role: '参数类型' },
      { varName: 'b', concrete: 'Int', role: '结果类型' },
    ],
    expression: preset.label,
    finalResult,
    isShortCircuit: shortCircuit,
    ghciCode: preset.ghciCode,
    ghciLabel: `Applicative: ${preset.label}`,
    stages,
    summaryNote:
      'Applicative 允许把带上下文的函数作用到带上下文的值上（支撑多参数提升 f <$> x <*> y），但两侧计算结构相互独立，后者无法依赖前者解包出的具体值。',
  };
}

// ---------- Tab 1: Monad Options ----------

export type MonadPresetId =
  | 'maybe_ok'
  | 'maybe_fail'
  | 'maybe_nothing'
  | 'list_branch'
  | 'either_ok'
  | 'either_fail';

export interface MonadPreset {
  id: MonadPresetId;
  label: string;
  shortDesc: string;
  typeCon: 'Maybe' | '[]' | 'Either String';
  inputDisplay: string;
  kleisliName: string;
  kleisliCode: string;
  kleisliDef: string;
  innerValues: number[];
  shortTag?: string;
  /** Result per element as string representation of m b */
  applyKleisli: (n: number) => { rawDisplay: string; flatItems: string[]; isFail?: boolean; failTag?: string };
  ghciCode: string;
}

export const MONAD_PRESETS: MonadPreset[] = [
  {
    id: 'maybe_ok',
    label: 'Just 6 >>= halfIfEven',
    shortDesc: '偶数成功减半，展示 fmap 嵌套与 join 扁平化',
    typeCon: 'Maybe',
    inputDisplay: 'Just 6',
    kleisliName: 'halfIfEven',
    kleisliCode: '\\x -> if even x then Just (x `div` 2) else Nothing',
    kleisliDef: 'halfIfEven x = if even x then Just (x `div` 2) else Nothing',
    innerValues: [6],
    applyKleisli: (n) =>
      n % 2 === 0
        ? { rawDisplay: `Just ${n / 2}`, flatItems: [String(n / 2)] }
        : { rawDisplay: 'Nothing', flatItems: [], isFail: true, failTag: 'Nothing' },
    ghciCode: 'Just (6 :: Int) >>= (\\x -> if even x then Just (x `div` 2) else Nothing)',
  },
  {
    id: 'maybe_fail',
    label: 'Just 5 >>= halfIfEven',
    shortDesc: '输入有值，但 Kleisli 箭头决定失败为 Nothing',
    typeCon: 'Maybe',
    inputDisplay: 'Just 5',
    kleisliName: 'halfIfEven',
    kleisliCode: '\\x -> if even x then Just (x `div` 2) else Nothing',
    kleisliDef: 'halfIfEven x = if even x then Just (x `div` 2) else Nothing',
    innerValues: [5],
    applyKleisli: (n) =>
      n % 2 === 0
        ? { rawDisplay: `Just ${n / 2}`, flatItems: [String(n / 2)] }
        : { rawDisplay: 'Nothing', flatItems: [], isFail: true, failTag: 'Nothing' },
    ghciCode: 'Just (5 :: Int) >>= (\\x -> if even x then Just (x `div` 2) else Nothing)',
  },
  {
    id: 'maybe_nothing',
    label: 'Nothing >>= halfIfEven',
    shortDesc: '上游已是 Nothing，直接短路跳过箭头',
    typeCon: 'Maybe',
    inputDisplay: 'Nothing',
    kleisliName: 'halfIfEven',
    kleisliCode: '\\x -> if even x then Just (x `div` 2) else Nothing',
    kleisliDef: 'halfIfEven x = if even x then Just (x `div` 2) else Nothing',
    innerValues: [],
    shortTag: 'Nothing',
    applyKleisli: () => ({ rawDisplay: 'Nothing', flatItems: [], isFail: true, failTag: 'Nothing' }),
    ghciCode: '(Nothing :: Maybe Int) >>= (\\x -> if even x then Just (x `div` 2) else Nothing)',
  },
  {
    id: 'list_branch',
    label: '[1, 2, 3] >>= (\\x -> [x, -x])',
    shortDesc: 'fmap 得到 [[1,-1],[2,-2],[3,-3]]，join(concat) 拍平！',
    typeCon: '[]',
    inputDisplay: '[1, 2, 3]',
    kleisliName: 'pm',
    kleisliCode: '\\x -> [x, -x]',
    kleisliDef: 'pm x = [x, -x]',
    innerValues: [1, 2, 3],
    applyKleisli: (n) => ({ rawDisplay: `[${n}, ${-n}]`, flatItems: [String(n), String(-n)] }),
    ghciCode: '[1, 2, 3 :: Int] >>= (\\x -> [x, -x])',
  },
  {
    id: 'either_ok',
    label: 'Right 10 >>= safeDiv2',
    shortDesc: 'Right (Right 5) 经由 join 消除双层 Right',
    typeCon: 'Either String',
    inputDisplay: 'Right 10',
    kleisliName: 'safeDiv2',
    kleisliCode: '\\x -> if even x then Right (x `div` 2) else Left "奇数无法整除"',
    kleisliDef: 'safeDiv2 x = if even x then Right (x `div` 2) else Left "奇数无法整除"',
    innerValues: [10],
    applyKleisli: (n) =>
      n % 2 === 0
        ? { rawDisplay: `Right ${n / 2}`, flatItems: [String(n / 2)] }
        : { rawDisplay: 'Left "奇数无法整除"', flatItems: [], isFail: true, failTag: 'Left "奇数无法整除"' },
    ghciCode: '(Right 10 :: Either String Int) >>= (\\x -> if even x then Right (x `div` 2) else Left "not even")',
  },
  {
    id: 'either_fail',
    label: 'Right 7 >>= safeDiv2',
    shortDesc: 'Right (Left "...") 经由 join 拍平为 Left "..."',
    typeCon: 'Either String',
    inputDisplay: 'Right 7',
    kleisliName: 'safeDiv2',
    kleisliCode: '\\x -> if even x then Right (x `div` 2) else Left "奇数无法整除"',
    kleisliDef: 'safeDiv2 x = if even x then Right (x `div` 2) else Left "奇数无法整除"',
    innerValues: [7],
    applyKleisli: (n) =>
      n % 2 === 0
        ? { rawDisplay: `Right ${n / 2}`, flatItems: [String(n / 2)] }
        : { rawDisplay: 'Left "奇数无法整除"', flatItems: [], isFail: true, failTag: 'Left "奇数无法整除"' },
    ghciCode: '(Right 7 :: Either String Int) >>= (\\x -> if even x then Right (x `div` 2) else Left "not even")',
  },
];

export function simulateMonadPipeline(presetId: MonadPresetId): PipelineSimulation {
  const preset = MONAD_PRESETS.find((p) => p.id === presetId) ?? MONAD_PRESETS[0];
  const upstreamEmpty = Boolean(preset.shortTag);

  const perElement = preset.innerValues.map((v) => preset.applyKleisli(v));

  let nestedDisplay: string;
  let finalResult: string;
  let finalInner: string[];
  let isShort = upstreamEmpty;

  if (upstreamEmpty) {
    nestedDisplay = preset.shortTag!;
    finalResult = preset.shortTag!;
    finalInner = [preset.shortTag!];
  } else if (preset.typeCon === '[]') {
    nestedDisplay = `[${perElement.map((r) => r.rawDisplay).join(', ')}]`;
    finalInner = perElement.flatMap((r) => r.flatItems);
    finalResult = `[${finalInner.join(', ')}]`;
  } else if (preset.typeCon === 'Maybe') {
    const r = perElement[0];
    nestedDisplay = `Just (${r.rawDisplay})`;
    finalResult = r.rawDisplay;
    finalInner = r.isFail ? [r.failTag ?? 'Nothing'] : r.flatItems;
    isShort = Boolean(r.isFail);
  } else {
    const r = perElement[0];
    nestedDisplay = `Right (${r.rawDisplay})`;
    finalResult = r.rawDisplay;
    finalInner = r.isFail ? [r.failTag ?? 'Left "err"'] : r.flatItems;
    isShort = Boolean(r.isFail);
  }

  const mA = preset.typeCon === '[]' ? '[Int]' : `${preset.typeCon} Int`;
  const mMA =
    preset.typeCon === '[]'
      ? '[[Int]]'
      : `${preset.typeCon} (${preset.typeCon} Int)`;

  const stages: PipelineStage[] = [
    {
      index: 0,
      id: 'input',
      label: '1. 输入 m a 与 Kleisli 箭头',
      subtitle: 'Context m a + Arrow (a -> m b)',
      caption: `输入为 ${preset.inputDisplay} :: ${mA}；箭头 ${preset.kleisliName} 接收纯值却会生成全新上下文 ${mA}。`,
      contextShell: preset.typeCon,
      innerValues: upstreamEmpty ? [preset.shortTag!] : preset.innerValues.map(String),
      fnLabel: preset.kleisliName,
      outputDisplay: preset.inputDisplay,
      shortCircuited: false,
    },
    {
      index: 1,
      id: 'unbox',
      label: '2. 解包喂给 Kleisli 箭头',
      subtitle: upstreamEmpty ? 'Upstream already empty' : 'Feed unwrapped value(s) into a -> m b',
      caption: upstreamEmpty
        ? `上游上下文已是 ${preset.shortTag}：bind (>>=) 直接短路，不执行 ${preset.kleisliName}。`
        : `将内部值 ${preset.innerValues.join(', ')} 取出，送入产生新上下文的函数 ${preset.kleisliName}。`,
      contextShell: preset.typeCon,
      innerValues: upstreamEmpty ? [preset.shortTag!] : preset.innerValues.map(String),
      fnLabel: preset.kleisliCode,
      outputDisplay: upstreamEmpty ? preset.shortTag! : preset.innerValues.join(', '),
      shortCircuited: upstreamEmpty,
    },
    {
      index: 2,
      id: 'apply',
      label: '3. 若只用 fmap 会产生双层嵌套 m (m b)！',
      subtitle: upstreamEmpty ? 'No nested shell created' : `fmap yields ${mMA}`,
      caption: upstreamEmpty
        ? `空上下文保持为 ${preset.shortTag}。`
        : `关键痛点：如果只用 fmap，外层容器未剥离而箭头又包了一层，得到双层嵌套 ${nestedDisplay} :: ${mMA}！`,
      contextShell: `${preset.typeCon} (${preset.typeCon})`,
      innerValues: upstreamEmpty ? [preset.shortTag!] : perElement.map((r) => r.rawDisplay),
      fnLabel: `fmap ${preset.kleisliName}`,
      nestedValue: nestedDisplay,
      outputDisplay: nestedDisplay,
      shortCircuited: upstreamEmpty,
      highlightNestedWarning: !upstreamEmpty,
    },
    {
      index: 3,
      id: 'rebox',
      label: '4. 经由 join 扁平化为单层 m b',
      subtitle: 'join :: Monad m => m (m b) -> m b',
      caption: upstreamEmpty
        ? `结果保持 ${finalResult}。`
        : `(m >>= f) 等价于 join (fmap f m)：剥掉冗余外层（对 List 即 concat），将 ${nestedDisplay} 拍平为 ${finalResult} :: ${mA}！`,
      contextShell: preset.typeCon,
      innerValues: finalInner,
      fnLabel: 'join',
      outputDisplay: finalResult,
      shortCircuited: isShort,
    },
  ];

  return {
    mode: 'monad',
    operator: '>>=',
    className: 'Monad',
    moduleName: 'Control.Monad / Prelude',
    hackageSignature: '(>>=) :: Monad m => m a -> (a -> m b) -> m b',
    instantiatedSignature: `${mA} -> (Int -> ${mA}) -> ${mA}`,
    bindings: [
      { varName: 'm', concrete: preset.typeCon, role: 'Monad 上下文' },
      { varName: 'a', concrete: 'Int', role: '解包后的值类型' },
      { varName: 'b', concrete: 'Int', role: '新上下文内值类型' },
    ],
    expression: preset.label,
    finalResult,
    isShortCircuit: isShort,
    ghciCode: preset.ghciCode,
    ghciLabel: `Monad: ${preset.label}`,
    stages,
    summaryNote:
      'Monad 的核心超能力是“后续上下文结构可以依赖前一步的值”：本质上 (>>=) = \\m f -> join (fmap f m)，用 join 消除双层嵌套 m (m b)。',
  };
}

// ============================================================================
// Tab 2: Classic Monad Playgrounds + Bidirectional do <-> >>= Desugaring
// ============================================================================

export interface DesugarPair {
  stepId: string;
  doLine: string;
  bindPrefix: string;
  bindSuffix?: string;
  stateLabel: string;
  status: 'ok' | 'warn' | 'error' | 'short-circuit';
  explanation: string;
}

// ---------- Scenario A: Pierre's Tightrope (Maybe Monad) ----------

export type TightropeAction =
  | { type: 'landLeft'; birds: number }
  | { type: 'landRight'; birds: number }
  | { type: 'banana' };

export interface TightropeStep {
  stepId: string;
  index: number;
  label: string;
  haskellFn: string;
  left: number;
  right: number;
  diff: number;
  tiltDeg: number;
  fell: boolean;
  justFell: boolean;
  shortCircuited: boolean;
  resultDisplay: string;
  explanation: string;
}

export interface TightropeTrace {
  steps: TightropeStep[];
  finalLeft: number;
  finalRight: number;
  finalTiltDeg: number;
  fell: boolean;
  finalResult: string;
  desugarPairs: DesugarPair[];
  pointFreeChain: string;
  ghciCode: string;
}

export function actionToHaskell(action: TightropeAction): string {
  if (action.type === 'landLeft') return `landLeft ${fmtIntArg(action.birds)}`;
  if (action.type === 'landRight') return `landRight ${fmtIntArg(action.birds)}`;
  return 'banana';
}

export function actionToLabel(action: TightropeAction): string {
  if (action.type === 'landLeft') return `左侧落 ${action.birds} 只鸟`;
  if (action.type === 'landRight') return `右侧落 ${action.birds} 只鸟`;
  return '踩到香蕉皮 (banana)';
}

export function simulateTightrope(actions: TightropeAction[]): TightropeTrace {
  const steps: TightropeStep[] = [];
  let left = 0;
  let right = 0;
  let fell = false;

  const initStep: TightropeStep = {
    stepId: 'step-0',
    index: 0,
    label: '起点上钢索',
    haskellFn: 'return (0, 0)',
    left: 0,
    right: 0,
    diff: 0,
    tiltDeg: 0,
    fell: false,
    justFell: false,
    shortCircuited: false,
    resultDisplay: 'Just (0, 0)',
    explanation: 'Pierre 带着空平衡杆踏上钢索，初始上下文为 Just (0, 0)。',
  };
  steps.push(initStep);

  actions.forEach((act, idx) => {
    const stepNum = idx + 1;
    const stepId = `step-${stepNum}`;
    const fnStr = actionToHaskell(act);

    if (fell) {
      steps.push({
        stepId,
        index: stepNum,
        label: actionToLabel(act),
        haskellFn: fnStr,
        left,
        right,
        diff: Math.abs(left - right),
        tiltDeg: right >= left ? 42 : -42,
        fell: true,
        justFell: false,
        shortCircuited: true,
        resultDisplay: 'Nothing',
        explanation: `上游已是 Nothing：根据 Nothing >>= _ = Nothing，跳过 ${fnStr} 直接短路！`,
      });
      return;
    }

    if (act.type === 'banana') {
      fell = true;
      steps.push({
        stepId,
        index: stepNum,
        label: actionToLabel(act),
        haskellFn: 'banana',
        left,
        right,
        diff: Math.abs(left - right),
        tiltDeg: 44,
        fell: true,
        justFell: true,
        shortCircuited: false,
        resultDisplay: 'Nothing',
        explanation: '踩到香蕉皮（banana _ = Nothing）：无论当前是否平衡，立刻滑落钢索返回 Nothing！',
      });
      return;
    }

    const nextLeft = act.type === 'landLeft' ? left + act.birds : left;
    const nextRight = act.type === 'landRight' ? right + act.birds : right;
    const diff = Math.abs(nextLeft - nextRight);

    left = nextLeft;
    right = nextRight;

    if (diff >= 4) {
      fell = true;
      steps.push({
        stepId,
        index: stepNum,
        label: actionToLabel(act),
        haskellFn: fnStr,
        left,
        right,
        diff,
        tiltDeg: nextRight >= nextLeft ? 42 : -42,
        fell: true,
        justFell: true,
        shortCircuited: false,
        resultDisplay: 'Nothing',
        explanation: `左右鸟数差 |${left} - ${right}| = ${diff} >= 4，超过安全阈值，Pierre 失衡坠落，返回 Nothing！`,
      });
    } else {
      const tiltDeg = (right - left) * 7.5;
      steps.push({
        stepId,
        index: stepNum,
        label: actionToLabel(act),
        haskellFn: fnStr,
        left,
        right,
        diff,
        tiltDeg,
        fell: false,
        justFell: false,
        shortCircuited: false,
        resultDisplay: `Just (${left}, ${right})`,
        explanation: `|${left} - ${right}| = ${diff} < 4，维持平衡，状态推进为 Just (${left}, ${right})。`,
      });
    }
  });

  // Build synchronized do <-> >>= desugaring pairs
  const desugarPairs: DesugarPair[] = [];
  const varNames = (n: number) => (n === 0 ? 'start' : `p${n}`);

  if (actions.length === 0) {
    desugarPairs.push({
      stepId: 'step-0',
      doLine: 'return (0, 0)',
      bindPrefix: 'return (0, 0)',
      stateLabel: 'Just (0, 0)',
      status: 'ok',
      explanation: '仅包含初始值，无后续 bind 链接。',
    });
  } else {
    desugarPairs.push({
      stepId: 'step-0',
      doLine: 'start <- return (0, 0)',
      bindPrefix: 'return (0, 0) >>= (\\start ->',
      stateLabel: 'Just (0, 0)',
      status: 'ok',
      explanation: 'do 块中的 `start <- return (0, 0)` 脱糖为将 (0,0) 绑定到 lambda 参数 `start`。',
    });

    actions.forEach((act, idx) => {
      const step = steps[idx + 1];
      const prevVar = varNames(idx);
      const currVar = varNames(idx + 1);
      const isLast = idx === actions.length - 1;
      const fnExpr =
        act.type === 'banana' ? `banana ${prevVar}` : `${actionToHaskell(act)} ${prevVar}`;

      const status: DesugarPair['status'] = step.shortCircuited
        ? 'short-circuit'
        : step.justFell
          ? 'error'
          : step.diff === 3
            ? 'warn'
            : 'ok';

      if (isLast) {
        desugarPairs.push({
          stepId: step.stepId,
          doLine: fnExpr,
          bindPrefix: `  ${fnExpr}${')'.repeat(actions.length)}`,
          stateLabel: step.resultDisplay,
          status,
          explanation: step.explanation,
        });
      } else if (act.type === 'banana') {
        desugarPairs.push({
          stepId: step.stepId,
          doLine: `${currVar} <- banana ${prevVar}`,
          bindPrefix: `  banana ${prevVar} >>= (\\${currVar} ->`,
          stateLabel: step.resultDisplay,
          status,
          explanation: step.explanation,
        });
      } else {
        desugarPairs.push({
          stepId: step.stepId,
          doLine: `${currVar} <- ${fnExpr}`,
          bindPrefix: `  ${fnExpr} >>= (\\${currVar} ->`,
          stateLabel: step.resultDisplay,
          status,
          explanation: step.explanation,
        });
      }
    });
  }

  const pointFreeChain =
    actions.length === 0
      ? 'return (0, 0) :: Maybe (Int, Int)'
      : `return (0, 0) >>= ${actions.map(actionToHaskell).join(' >>= ')}`;

  const ghciEvalChain =
    actions.length === 0
      ? '(return (0, 0) :: Maybe (Int, Int))'
      : `((return (0, 0) :: Maybe (Int, Int)) >>= ${actions.map(actionToHaskell).join(' >>= ')})`;

  const ghciCode = `let { landLeft n (l,r) = if abs ((l+n)-r) < 4 then Just (l+n, r) else Nothing; landRight n (l,r) = if abs (l-(r+n)) < 4 then Just (l, r+n) else Nothing; banana _ = (Nothing :: Maybe (Int, Int)) } in ${ghciEvalChain}`;

  const last = steps[steps.length - 1];

  return {
    steps,
    finalLeft: last.left,
    finalRight: last.right,
    finalTiltDeg: last.tiltDeg,
    fell: last.fell,
    finalResult: last.resultDisplay,
    desugarPairs,
    pointFreeChain,
    ghciCode,
  };
}

export const TIGHTROPE_PRESETS: { id: string; label: string; actions: TightropeAction[] }[] = [
  {
    id: 'balanced',
    label: '安全过索',
    actions: [
      { type: 'landLeft', birds: 1 },
      { type: 'landRight', birds: 2 },
      { type: 'landLeft', birds: 2 },
      { type: 'landRight', birds: 1 },
    ],
  },
  {
    id: 'imbalance',
    label: '失衡坠落 + 短路',
    actions: [
      { type: 'landLeft', birds: 2 },
      { type: 'landLeft', birds: 2 },
      { type: 'landRight', birds: 2 },
      { type: 'landLeft', birds: 1 },
    ],
  },
  {
    id: 'banana_slip',
    label: '中途香蕉皮',
    actions: [
      { type: 'landLeft', birds: 1 },
      { type: 'banana' },
      { type: 'landRight', birds: 1 },
    ],
  },
];

// ---------- Scenario B: Knight's Quest (List Monad) ----------

export interface KnightPos {
  col: number; // 1..8
  row: number; // 1..8
}

export interface KnightPath {
  id: string;
  squares: KnightPos[]; // length 4: [start, p1, p2, target]
  label: string;
}

export interface KnightSimulation {
  start: KnightPos;
  target: KnightPos;
  stepSets: KnightPos[][]; // index 0..3 deduplicated reachable squares
  rawBranchCounts: number[]; // index 0..3 total non-deterministic list length (with duplicates)
  canReachIn3: boolean;
  winningPaths: KnightPath[];
  desugarPairs: DesugarPair[];
  ghciCode: string;
}

const KNIGHT_DELTAS: [number, number][] = [
  [2, -1],
  [2, 1],
  [-2, -1],
  [-2, 1],
  [1, -2],
  [1, 2],
  [-1, -2],
  [-1, 2],
];

export function posKey(p: KnightPos): string {
  return `${p.col},${p.row}`;
}

export function formatPos(p: KnightPos): string {
  return `(${p.col},${p.row})`;
}

export function moveKnight(pos: KnightPos): KnightPos[] {
  const out: KnightPos[] = [];
  for (const [dc, dr] of KNIGHT_DELTAS) {
    const c = pos.col + dc;
    const r = pos.row + dr;
    if (c >= 1 && c <= 8 && r >= 1 && r <= 8) {
      out.push({ col: c, row: r });
    }
  }
  return out;
}

function dedupePos(list: KnightPos[]): KnightPos[] {
  const seen = new Set<string>();
  const res: KnightPos[] = [];
  for (const p of list) {
    const k = posKey(p);
    if (!seen.has(k)) {
      seen.add(k);
      res.push(p);
    }
  }
  return res;
}

export function simulateKnightQuest(
  start: KnightPos,
  target: KnightPos,
): KnightSimulation {
  const raw0 = [start];
  const raw1 = raw0.flatMap(moveKnight);
  const raw2 = raw1.flatMap(moveKnight);
  const raw3 = raw2.flatMap(moveKnight);

  const step0 = dedupePos(raw0);
  const step1 = dedupePos(raw1);
  const step2 = dedupePos(raw2);
  const step3 = dedupePos(raw3);

  const winningPaths: KnightPath[] = [];
  const p1List = moveKnight(start);
  for (const p1 of p1List) {
    const p2List = moveKnight(p1);
    for (const p2 of p2List) {
      const p3List = moveKnight(p2);
      for (const p3 of p3List) {
        if (p3.col === target.col && p3.row === target.row) {
          const squares = [start, p1, p2, p3];
          winningPaths.push({
            id: squares.map(posKey).join('->'),
            squares,
            label: squares.map(formatPos).join(' → '),
          });
        }
      }
    }
  }

  const canReachIn3 = winningPaths.length > 0;

  const desugarPairs: DesugarPair[] = [
    {
      stepId: 'k-0',
      doLine: `start <- return ${formatPos(start)}`,
      bindPrefix: `return ${formatPos(start)} >>= (\\start ->`,
      stateLabel: `1 个起点 ${formatPos(start)}`,
      status: 'ok',
      explanation: '将起点包装为单元素列表 [start]，开启非确定性分支计算。',
    },
    {
      stepId: 'k-1',
      doLine: 'first  <- moveKnight start',
      bindPrefix: '  moveKnight start >>= (\\first ->',
      stateLabel: `${raw1.length} 条分支 (${step1.length} 格)`,
      status: 'ok',
      explanation: `第 1 步走马：从 ${formatPos(start)} 展开 ${raw1.length} 个合法落点，后续计算会对每一个分支分别执行。`,
    },
    {
      stepId: 'k-2',
      doLine: 'second <- moveKnight first',
      bindPrefix: '    moveKnight first >>= (\\second ->',
      stateLabel: `${raw2.length} 条分支 (${step2.length} 格)`,
      status: 'ok',
      explanation: `第 2 步走马：对每个 first 分支再次调用 moveKnight 并用 concat 扁平化，共产生 ${raw2.length} 条路径（覆盖 ${step2.length} 个不同格子）。`,
    },
    {
      stepId: 'k-3',
      doLine: 'moveKnight second',
      bindPrefix: '      moveKnight second)))',
      stateLabel: canReachIn3
        ? `${raw3.length} 条分支 · 命中 ${winningPaths.length} 条路径`
        : `${raw3.length} 条分支 · 无法到达 ${formatPos(target)}`,
      status: canReachIn3 ? 'ok' : 'warn',
      explanation: canReachIn3
        ? `第 3 步汇总 ${raw3.length} 个终点，${formatPos(target)} 位于结果列表中（共 ${winningPaths.length} 条三步路线）！`
        : `第 3 步汇总 ${raw3.length} 个终点，但目标 ${formatPos(target)} 不在 3 步可达集合内。`,
    },
  ];

  const ghciCode = `let { moveKnight (c,r) = filter (\\(c',r') -> c' >= 1 && c' <= 8 && r' >= 1 && r' <= 8) [(c+2,r-1),(c+2,r+1),(c-2,r-1),(c-2,r+1),(c+1,r-2),(c+1,r+2),(c-1,r-2),(c-1,r+2)]; in3 start = return start >>= moveKnight >>= moveKnight >>= moveKnight } in ${formatPos(target)} \`elem\` in3 ${formatPos(start)}`;

  return {
    start,
    target,
    stepSets: [step0, step1, step2, step3],
    rawBranchCounts: [raw0.length, raw1.length, raw2.length, raw3.length],
    canReachIn3,
    winningPaths,
    desugarPairs,
    ghciCode,
  };
}

// ---------- Scenario C: Either / Writer / State Comparison ----------

// C1: Either String Validation
export interface EitherValidationInput {
  name: string;
  age: number;
  email: string;
}

export interface EitherStepResult {
  stepId: string;
  field: string;
  passed: boolean;
  shortCircuited: boolean;
  eitherDisplay: string;
  maybeDisplay: string;
  reason: string;
}

export interface EitherValidationTrace {
  steps: EitherStepResult[];
  finalEither: string;
  finalMaybe: string;
  passedAll: boolean;
  desugarPairs: DesugarPair[];
  ghciCode: string;
}

export function simulateEitherValidation(input: EitherValidationInput): EitherValidationTrace {
  const steps: EitherStepResult[] = [];
  let failed = false;
  let errorMsg = '';

  const nameOk = input.name.trim().length >= 3;
  if (!nameOk) {
    failed = true;
    errorMsg = '用户名长度至少 3 个字符';
  }
  steps.push({
    stepId: 'e-1',
    field: 'validateName',
    passed: nameOk,
    shortCircuited: false,
    eitherDisplay: nameOk ? `Right "${input.name.trim()}"` : `Left "${errorMsg}"`,
    maybeDisplay: nameOk ? `Just "${input.name.trim()}"` : 'Nothing',
    reason: nameOk ? '用户名合法，继续下一阶段校验。' : `校验失败：${errorMsg}。`,
  });

  const ageArg = fmtIntArg(input.age);
  const safeNameLit = quoteHaskellString(input.name);
  const safeEmailLit = quoteHaskellString(input.email);

  const ageOk = !failed && input.age >= 0 && input.age <= 120;
  if (!failed && !ageOk) {
    failed = true;
    errorMsg = '年龄必须在 0..120 之间';
  }
  steps.push({
    stepId: 'e-2',
    field: 'validateAge',
    passed: ageOk,
    shortCircuited: !nameOk,
    eitherDisplay: !nameOk
      ? `Left "${errorMsg}" (短路)`
      : ageOk
        ? `Right ${ageArg}`
        : `Left "${errorMsg}"`,
    maybeDisplay: !nameOk ? 'Nothing (短路)' : ageOk ? `Just ${ageArg}` : 'Nothing',
    reason: !nameOk
      ? '上游已产生 Left，跳过年龄校验。'
      : ageOk
        ? '年龄处于合法区间。'
        : `校验失败：${errorMsg}。`,
  });

  const emailOk = !failed && input.email.includes('@') && input.email.includes('.');
  if (!failed && !emailOk) {
    failed = true;
    errorMsg = '邮箱必须包含 @ 与域名后缀';
  }
  const prevFailed = !nameOk || !ageOk;
  steps.push({
    stepId: 'e-3',
    field: 'validateEmail',
    passed: emailOk,
    shortCircuited: prevFailed,
    eitherDisplay: prevFailed
      ? `Left "${errorMsg}" (短路)`
      : emailOk
        ? `Right "${input.email.trim()}"`
        : `Left "${errorMsg}"`,
    maybeDisplay: prevFailed ? 'Nothing (短路)' : emailOk ? `Just "${input.email.trim()}"` : 'Nothing',
    reason: prevFailed
      ? '上游已产生 Left，跳过邮箱校验。'
      : emailOk
        ? '邮箱格式合法。'
        : `校验失败：${errorMsg}。`,
  });

  const passedAll = !failed;
  const finalEither = passedAll
    ? `Right (User "${input.name.trim()}" ${ageArg} "${input.email.trim()}")`
    : `Left "${errorMsg}"`;
  const finalMaybe = passedAll
    ? `Just (User "${input.name.trim()}" ${ageArg} "${input.email.trim()}")`
    : 'Nothing';

  const desugarPairs: DesugarPair[] = [
    {
      stepId: 'e-1',
      doLine: `n <- validateName ${safeNameLit}`,
      bindPrefix: `validateName ${safeNameLit} >>= (\\n ->`,
      stateLabel: steps[0].eitherDisplay,
      status: steps[0].passed ? 'ok' : 'error',
      explanation: steps[0].reason,
    },
    {
      stepId: 'e-2',
      doLine: `a <- validateAge ${ageArg}`,
      bindPrefix: `  validateAge ${ageArg} >>= (\\a ->`,
      stateLabel: steps[1].eitherDisplay,
      status: steps[1].shortCircuited ? 'short-circuit' : steps[1].passed ? 'ok' : 'error',
      explanation: steps[1].reason,
    },
    {
      stepId: 'e-3',
      doLine: `e <- validateEmail ${safeEmailLit}`,
      bindPrefix: `    validateEmail ${safeEmailLit} >>= (\\e ->`,
      stateLabel: steps[2].eitherDisplay,
      status: steps[2].shortCircuited ? 'short-circuit' : steps[2].passed ? 'ok' : 'error',
      explanation: steps[2].reason,
    },
    {
      stepId: 'e-4',
      doLine: 'return (n, a, e)',
      bindPrefix: '      Right (n, a, e)))',
      stateLabel: finalEither,
      status: passedAll ? 'ok' : 'short-circuit',
      explanation: passedAll
        ? '全部校验通过，组合构造 Right 结果。'
        : `与 Maybe 静默返回 Nothing 不同，Either 精确携带了错误原因：Left "${errorMsg}"。`,
    },
  ];

  const ghciCode = `let { vName s = if length s >= 3 then Right s else Left "name too short"; vAge n = if n >= 0 && n <= 120 then Right n else Left "age out of range"; vMail m = if '@' \`elem\` m && '.' \`elem\` m then Right m else Left "invalid email" } in vName ${safeNameLit} >>= (\\n -> vAge ${ageArg} >>= (\\a -> vMail ${safeEmailLit} >>= (\\e -> Right (n, a, e))))`;

  return {
    steps,
    finalEither,
    finalMaybe,
    passedAll,
    desugarPairs,
    ghciCode,
  };
}

// C2: Writer [String] (GCD with tell audit log)
export interface WriterStep {
  stepId: string;
  a: number;
  b: number;
  logEntry: string;
  accumulatedLogs: string[];
  isBaseCase: boolean;
  returnValue?: number;
}

export interface WriterTrace {
  initialA: number;
  initialB: number;
  steps: WriterStep[];
  result: number;
  logs: string[];
  desugarPairs: DesugarPair[];
  ghciCode: string;
}

export function simulateWriterGcd(rawA: number, rawB: number): WriterTrace {
  const a0 = Math.max(1, Math.min(999, Math.abs(Math.round(rawA)) || 8));
  const b0 = Math.max(0, Math.min(999, Math.abs(Math.round(rawB))));

  const steps: WriterStep[] = [];
  const logs: string[] = [];
  let a = a0;
  let b = b0;
  let guard = 0;

  while (b !== 0 && guard < 16) {
    const rem = a % b;
    const entry = `${a} mod ${b} = ${rem}`;
    logs.push(entry);
    steps.push({
      stepId: `w-${guard + 1}`,
      a,
      b,
      logEntry: entry,
      accumulatedLogs: [...logs],
      isBaseCase: false,
    });
    a = b;
    b = rem;
    guard++;
  }

  const doneEntry = `Finished with ${a}`;
  logs.push(doneEntry);
  steps.push({
    stepId: `w-${guard + 1}`,
    a,
    b: 0,
    logEntry: doneEntry,
    accumulatedLogs: [...logs],
    isBaseCase: true,
    returnValue: a,
  });

  const desugarPairs: DesugarPair[] = steps.map((st, idx) => {
    if (st.isBaseCase) {
      return {
        stepId: st.stepId,
        doLine: `tell ["${st.logEntry}"] >> return ${st.returnValue}`,
        bindPrefix: `${'  '.repeat(idx)}tell ["${st.logEntry}"] >>= (\\_ -> return ${st.returnValue})${')'.repeat(idx)}`,
        stateLabel: `(${st.returnValue}, ${st.accumulatedLogs.length} 条日志)`,
        status: 'ok',
        explanation: `到达基例 b = 0：追加收尾日志并通过 Monoid (<>) 合并全部 ${st.accumulatedLogs.length} 条日志，返回 GCD = ${st.returnValue}。`,
      };
    }
    return {
      stepId: st.stepId,
      doLine: `tell ["${st.logEntry}"]`,
      bindPrefix: `${'  '.repeat(idx)}tell ["${st.logEntry}"] >>= (\\_ ->`,
      stateLabel: `日志 <> ["${st.logEntry}"]`,
      status: 'ok',
      explanation: `Writer 的 (>>=) 自动使用 Monoid 的 (<>) 将新日志 ["${st.logEntry}"] 拼接到历史日志末尾。`,
    };
  });

  const ghciCode = `let { gcdLog a b = if b == 0 then (a, ["Finished with " ++ show a]) else case gcdLog b (a \`mod\` b) of { (res, lg) -> (res, (show a ++ " mod " ++ show b ++ " = " ++ show (a \`mod\` b)) : lg) } } in gcdLog ${fmtIntArg(a0)} ${fmtIntArg(b0)}`;

  return {
    initialA: a0,
    initialB: b0,
    steps,
    result: a,
    logs,
    desugarPairs,
    ghciCode,
  };
}

// C3: State Stack Manipulator
export type StackOp =
  | { type: 'push'; value: number }
  | { type: 'pop' }
  | { type: 'addTop' };

export interface StackStepTrace {
  stepId: string;
  index: number;
  opLabel: string;
  haskellOp: string;
  returnedVal: string;
  stackBefore: number[];
  stackAfter: number[];
  manualThreadCode: string;
  error?: string;
}

export interface StateStackTrace {
  initialStack: number[];
  steps: StackStepTrace[];
  finalValue: string;
  finalStack: number[];
  desugarPairs: DesugarPair[];
  manualPlumbingCode: string[];
  ghciCode: string;
}

export function simulateStateStack(
  initialStack: number[],
  ops: StackOp[],
): StateStackTrace {
  const steps: StackStepTrace[] = [];
  let stack = [...initialStack];
  let lastVal = '()';
  const manualLines: string[] = [`let s0 = [${initialStack.join(', ')}]`];

  ops.forEach((op, idx) => {
    const stepId = `s-${idx + 1}`;
    const before = [...stack];
    const prevS = `s${idx}`;
    const nextS = `s${idx + 1}`;

    if (op.type === 'push') {
      stack = [op.value, ...stack];
      lastVal = '()';
      const valArg = fmtIntArg(op.value);
      const manualLine = `    ((), ${nextS}) = push ${valArg} ${prevS}`;
      manualLines.push(manualLine);
      steps.push({
        stepId,
        index: idx + 1,
        opLabel: `push ${valArg}`,
        haskellOp: `push ${valArg}`,
        returnedVal: '()',
        stackBefore: before,
        stackAfter: [...stack],
        manualThreadCode: manualLine.trim(),
      });
    } else if (op.type === 'pop') {
      if (stack.length === 0) {
        lastVal = 'Nothing (空栈)';
        const manualLine = `    -- 空栈无法 pop ${prevS}`;
        manualLines.push(manualLine);
        steps.push({
          stepId,
          index: idx + 1,
          opLabel: 'pop (空栈)',
          haskellOp: 'pop',
          returnedVal: '空栈保护',
          stackBefore: before,
          stackAfter: [],
          manualThreadCode: manualLine.trim(),
          error: '栈为空，已保持当前空栈状态',
        });
      } else {
        const [top, ...rest] = stack;
        stack = rest;
        lastVal = String(top);
        const manualLine = `    (v${idx + 1}, ${nextS}) = pop ${prevS}  -- v${idx + 1} = ${top}`;
        manualLines.push(manualLine);
        steps.push({
          stepId,
          index: idx + 1,
          opLabel: `pop -> ${top}`,
          haskellOp: 'pop',
          returnedVal: String(top),
          stackBefore: before,
          stackAfter: [...stack],
          manualThreadCode: manualLine.trim(),
        });
      }
    } else {
      // addTop: pop a, pop b, push (a + b)
      if (stack.length < 2) {
        const manualLine = `    -- 元素不足 2 个，跳过 addTop ${prevS}`;
        manualLines.push(manualLine);
        steps.push({
          stepId,
          index: idx + 1,
          opLabel: 'addTop (元素不足)',
          haskellOp: 'addTop',
          returnedVal: '跳过',
          stackBefore: before,
          stackAfter: [...stack],
          manualThreadCode: manualLine.trim(),
          error: '栈内至少需要 2 个元素才能执行 addTop',
        });
      } else {
        const [a, b, ...rest] = stack;
        const sum = a + b;
        stack = [sum, ...rest];
        lastVal = String(sum);
        const manualLine = `    (v${idx + 1}, ${nextS}) = addTop ${prevS}  -- ${a}+${b} = ${sum}`;
        manualLines.push(manualLine);
        steps.push({
          stepId,
          index: idx + 1,
          opLabel: `addTop (${a}+${b}=${sum})`,
          haskellOp: 'addTop',
          returnedVal: String(sum),
          stackBefore: before,
          stackAfter: [...stack],
          manualThreadCode: manualLine.trim(),
        });
      }
    }
  });

  manualLines.push(`in (${lastVal}, s${ops.length})`);

  const desugarPairs: DesugarPair[] =
    steps.length === 0
      ? [
          {
            stepId: 's-0',
            doLine: 'return ()',
            bindPrefix: 'State (\\s -> ((), s))',
            stateLabel: `((), [${initialStack.join(', ')}])`,
            status: 'ok',
            explanation: '尚未添加栈指令，状态保持初始栈不变。',
          },
        ]
      : steps.map((st, idx) => {
          const isLast = idx === steps.length - 1;
          const indent = '  '.repeat(idx);
          const binder = st.haskellOp.startsWith('push') ? '_' : `v${idx + 1}`;
          return {
            stepId: st.stepId,
            doLine: isLast
              ? st.haskellOp
              : binder === '_'
                ? st.haskellOp
                : `${binder} <- ${st.haskellOp}`,
            bindPrefix: isLast
              ? `${indent}${st.haskellOp}${')'.repeat(idx)}`
              : `${indent}${st.haskellOp} >>= (\\${binder} ->`,
            stateLabel: `(${st.returnedVal}, [${st.stackAfter.join(', ')}])`,
            status: st.error ? 'warn' : 'ok',
            explanation: st.error
              ? st.error
              : `State 的 (>>=) 隐式将前一步新栈 [${st.stackBefore.join(', ')}] 传入 ${st.haskellOp}，产出 (${st.returnedVal}, [${st.stackAfter.join(', ')}])，彻底消除手动传参 s0, s1, s2！`,
          };
        });

  const progExpr =
    ops.length === 0
      ? '(\\s -> ((), s))'
      : `${ops.map((o) => (o.type === 'push' ? `push ${fmtIntArg(o.value)}` : o.type)).join(' `bind` (\\_ -> ')}${ops.length > 1 ? ')'.repeat(ops.length - 1) : ''}`;

  const ghciCode = `let { push x xs = ((), x:xs); pop xs = case xs of { (x:rest) -> (x, rest); [] -> (0, []) }; addTop xs = case xs of { (a:b:rest) -> (a+b, (a+b):rest); _ -> (0, xs) }; bind st f = \\s -> case st s of { (a, s') -> f a s' }; prog = ${progExpr} } in prog ([${initialStack.join(', ')}] :: [Int])`;

  return {
    initialStack,
    steps,
    finalValue: lastVal,
    finalStack: stack,
    desugarPairs,
    manualPlumbingCode: manualLines,
    ghciCode,
  };
}

// ============================================================================
// Tab 3: Monad Laws Interactive Verifier
// ============================================================================

export type MonadLawId = 'left-identity' | 'right-identity' | 'associativity';
export type LawMonadType = 'Maybe' | 'List' | 'Either';

export interface LawEvalStep {
  label: string;
  expr: string;
  note: string;
}

export interface LawVerificationResult {
  lawId: MonadLawId;
  lawTitle: string;
  lawEquation: string;
  doIntuition: string;
  monad: LawMonadType;
  brokenMode: boolean;
  brokenDefinition?: string;
  brokenReason?: string;
  lhsExpr: string;
  rhsExpr: string;
  lhsSteps: LawEvalStep[];
  rhsSteps: LawEvalStep[];
  lhsFinal: string;
  rhsFinal: string;
  holds: boolean;
  verdictSummary: string;
  ghciCode: string;
}

export interface LawInputConfig {
  lawId: MonadLawId;
  monad: LawMonadType;
  xValue: number;
  mVariant: 'normal' | 'empty';
  fVariant: 'f1' | 'f2';
  gVariant: 'g1' | 'g2';
  brokenMode: boolean;
}

// Concrete Kleisli functions for each Monad
type MaybeVal = { tag: 'Just'; val: number } | { tag: 'Nothing' };
type EitherVal = { tag: 'Right'; val: number } | { tag: 'Left'; err: string };

const fmtMaybe = (m: MaybeVal): string =>
  m.tag === 'Just' ? `Just ${fmtIntArg(m.val)}` : 'Nothing';
const fmtList = (xs: number[]): string => `[${xs.join(', ')}]`;
const fmtEither = (e: EitherVal): string =>
  e.tag === 'Right' ? `Right ${fmtIntArg(e.val)}` : `Left "${e.err}"`;

export const LAW_FUNCTION_META: Record<
  LawMonadType,
  {
    fOptions: { id: 'f1' | 'f2'; label: string; code: string }[];
    gOptions: { id: 'g1' | 'g2'; label: string; code: string }[];
  }
> = {
  Maybe: {
    fOptions: [
      { id: 'f1', label: 'f(x) = Just (x + 3)', code: '\\x -> Just (x + 3)' },
      {
        id: 'f2',
        label: 'f(x) = if x > 0 then Just (x + 1) else Nothing',
        code: '\\x -> if x > 0 then Just (x + 1) else Nothing',
      },
    ],
    gOptions: [
      { id: 'g1', label: 'g(y) = Just (y * 2)', code: '\\y -> Just (y * 2)' },
      {
        id: 'g2',
        label: 'g(y) = if y < 20 then Just (y * 2) else Nothing',
        code: '\\y -> if y < 20 then Just (y * 2) else Nothing',
      },
    ],
  },
  List: {
    fOptions: [
      { id: 'f1', label: 'f(x) = [x, x + 10]', code: '\\x -> [x, x + 10]' },
      { id: 'f2', label: 'f(x) = [x, -x]', code: '\\x -> [x, -x]' },
    ],
    gOptions: [
      { id: 'g1', label: 'g(y) = [y, y * 2]', code: '\\y -> [y, y * 2]' },
      { id: 'g2', label: 'g(y) = [y + 1]', code: '\\y -> [y + 1]' },
    ],
  },
  Either: {
    fOptions: [
      { id: 'f1', label: 'f(x) = Right (x + 3)', code: '\\x -> Right (x + 3)' },
      {
        id: 'f2',
        label: 'f(x) = if x > 0 then Right (x + 1) else Left "non-pos"',
        code: '\\x -> if x > 0 then Right (x + 1) else Left "non-pos"',
      },
    ],
    gOptions: [
      { id: 'g1', label: 'g(y) = Right (y * 2)', code: '\\y -> Right (y * 2)' },
      {
        id: 'g2',
        label: 'g(y) = if y < 20 then Right (y * 2) else Left "too-big"',
        code: '\\y -> if y < 20 then Right (y * 2) else Left "too-big"',
      },
    ],
  },
};

export function verifyMonadLaw(cfg: LawInputConfig): LawVerificationResult {
  const { lawId, monad, xValue, mVariant, fVariant, gVariant, brokenMode } = cfg;

  const lawMeta: Record<
    MonadLawId,
    { title: string; eq: string; intuition: string }
  > = {
    'left-identity': {
      title: '左单位元 (Left Identity)',
      eq: 'return x >>= f  ===  f x',
      intuition:
        '把纯值包进默认上下文再喂给 f，必须等价于直接调用 f x —— return 不能悄悄附带任何额外副作用。',
    },
    'right-identity': {
      title: '右单位元 (Right Identity)',
      eq: 'm >>= return  ===  m',
      intuition:
        '从上下文 m 中取出值再原样用 return 包回去，必须与原值 m 完全一致 —— do { x <- m; return x } 可以安全化简为 m。',
    },
    associativity: {
      title: '结合律 (Associativity)',
      eq: '(m >>= f) >>= g  ===  m >>= (\\x -> f x >>= g)',
      intuition:
        '嵌套的 do 块可以任意重新加括号或拆分子函数，只要执行顺序不变，计算结果必须完全等价！',
    },
  };

  const meta = lawMeta[lawId];
  const fMeta = LAW_FUNCTION_META[monad].fOptions.find((o) => o.id === fVariant)!;
  const gMeta = LAW_FUNCTION_META[monad].gOptions.find((o) => o.id === gVariant)!;
  const xArg = fmtIntArg(xValue);

  // ---------- MAYBE ----------
  if (monad === 'Maybe') {
    const f = (x: number): MaybeVal =>
      fVariant === 'f1'
        ? { tag: 'Just', val: x + 3 }
        : x > 0
          ? { tag: 'Just', val: x + 1 }
          : { tag: 'Nothing' };

    const g = (y: number): MaybeVal =>
      gVariant === 'g1'
        ? { tag: 'Just', val: y * 2 }
        : y < 20
          ? { tag: 'Just', val: y * 2 }
          : { tag: 'Nothing' };

    const stdReturn = (x: number): MaybeVal => ({ tag: 'Just', val: x });
    const stdBind = (m: MaybeVal, k: (v: number) => MaybeVal): MaybeVal =>
      m.tag === 'Nothing' ? { tag: 'Nothing' } : k(m.val);

    const m: MaybeVal = mVariant === 'empty' ? { tag: 'Nothing' } : { tag: 'Just', val: xValue };

    if (lawId === 'left-identity') {
      const ret = brokenMode ? (x: number): MaybeVal => ({ tag: 'Just', val: x + 1 }) : stdReturn;
      const wrapped = ret(xValue);
      const lhsRes = stdBind(wrapped, f);
      const rhsRes = f(xValue);
      const holds = fmtMaybe(lhsRes) === fmtMaybe(rhsRes);

      return {
        lawId,
        lawTitle: meta.title,
        lawEquation: meta.eq,
        doIntuition: meta.intuition,
        monad,
        brokenMode,
        brokenDefinition: brokenMode ? 'badReturn x = Just (x + 1)' : undefined,
        brokenReason: brokenMode
          ? '破坏点：错误的 return 偷偷给值加了 1，导致 return x >>= f 不再等于 f x！'
          : undefined,
        lhsExpr: `return ${xArg} >>= f`,
        rhsExpr: `f ${xArg}`,
        lhsSteps: [
          {
            label: 'Step 1',
            expr: `${brokenMode ? 'badReturn' : 'return'} ${xArg} >>= f`,
            note: brokenMode ? '使用篡改后的 badReturn 包装纯值' : '用标准 return = Just 包装纯值',
          },
          {
            label: 'Step 2',
            expr: `${fmtMaybe(wrapped)} >>= f`,
            note: `得到 ${fmtMaybe(wrapped)}，解包传入 Kleisli 函数 f`,
          },
          {
            label: 'Step 3',
            expr: `f ${wrapped.tag === 'Just' ? fmtIntArg(wrapped.val) : ''}`,
            note: `执行 ${fMeta.code}`,
          },
          {
            label: 'Result',
            expr: fmtMaybe(lhsRes),
            note: '左侧求值完毕',
          },
        ],
        rhsSteps: [
          {
            label: 'Step 1',
            expr: `f ${xArg}`,
            note: `直接将纯值 ${xValue} 传入 ${fMeta.code}`,
          },
          {
            label: 'Result',
            expr: fmtMaybe(rhsRes),
            note: '右侧求值完毕',
          },
        ],
        lhsFinal: fmtMaybe(lhsRes),
        rhsFinal: fmtMaybe(rhsRes),
        holds,
        verdictSummary: holds
          ? `左右两侧均化简为 ${fmtMaybe(lhsRes)}，左单位元定律严格成立！`
          : `左侧为 ${fmtMaybe(lhsRes)}，右侧为 ${fmtMaybe(rhsRes)} —— 反例破坏了左单位元！`,
        ghciCode: `let { f = ${fMeta.code} } in (return (${xValue} :: Int) >>= f) == f ${xArg}`,
      };
    }

    if (lawId === 'right-identity') {
      const bind = brokenMode
        ? (mv: MaybeVal, k: (v: number) => MaybeVal): MaybeVal =>
            mv.tag === 'Nothing' ? { tag: 'Just', val: 0 } : k(mv.val + 1)
        : stdBind;
      const lhsRes = bind(m, stdReturn);
      const rhsRes = m;
      const holds = fmtMaybe(lhsRes) === fmtMaybe(rhsRes);

      return {
        lawId,
        lawTitle: meta.title,
        lawEquation: meta.eq,
        doIntuition: meta.intuition,
        monad,
        brokenMode,
        brokenDefinition: brokenMode
          ? 'badBind Nothing _ = Just 0; badBind (Just x) k = k (x + 1)'
          : undefined,
        brokenReason: brokenMode
          ? '破坏点：错误的 bind 篡改了内部值且把 Nothing 变成了 Just 0，导致 m >>= return 改变了原值 m！'
          : undefined,
        lhsExpr: `${fmtMaybe(m)} >>= return`,
        rhsExpr: fmtMaybe(m),
        lhsSteps: [
          {
            label: 'Step 1',
            expr: `${fmtMaybe(m)} ${brokenMode ? '`badBind`' : '>>='} Just`,
            note: brokenMode ? '应用篡改后的 badBind' : '将 m 绑定到 return (Just)',
          },
          {
            label: 'Step 2',
            expr:
              m.tag === 'Nothing'
                ? brokenMode
                  ? 'Just 0'
                  : 'Nothing'
                : `Just (${brokenMode ? `${m.val} + 1` : m.val})`,
            note:
              m.tag === 'Nothing'
                ? brokenMode
                  ? 'badBind 违规复活了 Nothing'
                  : 'Nothing >>= _ = Nothing'
                : brokenMode
                  ? 'badBind 在解包时额外 +1'
                  : '原样重新包入 Just',
          },
          {
            label: 'Result',
            expr: fmtMaybe(lhsRes),
            note: '左侧求值完毕',
          },
        ],
        rhsSteps: [
          {
            label: 'Step 1',
            expr: fmtMaybe(rhsRes),
            note: '右侧本身即原上下文 m，无需任何计算',
          },
          {
            label: 'Result',
            expr: fmtMaybe(rhsRes),
            note: '右侧求值完毕',
          },
        ],
        lhsFinal: fmtMaybe(lhsRes),
        rhsFinal: fmtMaybe(rhsRes),
        holds,
        verdictSummary: holds
          ? `左右两侧均为 ${fmtMaybe(lhsRes)}，右单位元定律严格成立！`
          : `左侧为 ${fmtMaybe(lhsRes)}，而原值 m 为 ${fmtMaybe(rhsRes)} —— 右单位元被破坏！`,
        ghciCode: `((${fmtMaybe(m)} :: Maybe Int) >>= return) == (${fmtMaybe(m)} :: Maybe Int)`,
      };
    }

    // Associativity (Maybe)
    const bind = brokenMode
      ? (mv: MaybeVal, k: (v: number) => MaybeVal): MaybeVal => {
          if (mv.tag === 'Nothing') return { tag: 'Just', val: 0 };
          const r = k(mv.val);
          return r.tag === 'Just' ? { tag: 'Just', val: r.val + 1 } : r;
        }
      : stdBind;

    const lhsMid = bind(m, f);
    const lhsRes = bind(lhsMid, g);
    const rhsRes = bind(m, (x) => bind(f(x), g));
    const holds = fmtMaybe(lhsRes) === fmtMaybe(rhsRes);

    const fOfX = m.tag === 'Just' ? f(m.val) : null;
    const innerRhs = fOfX ? bind(fOfX, g) : null;

    return {
      lawId,
      lawTitle: meta.title,
      lawEquation: meta.eq,
      doIntuition: meta.intuition,
      monad,
      brokenMode,
      brokenDefinition: brokenMode
        ? 'badBind Nothing _ = Just 0; badBind (Just x) k = fmap (+1) (k x)'
        : undefined,
      brokenReason: brokenMode
        ? '破坏点：每次 badBind 都在结果上注入 +1，而 g 会将数字乘 2 —— 加 1 发生在乘 2 之前还是之后导致结合律彻底崩塌！'
        : undefined,
      lhsExpr: `(${fmtMaybe(m)} >>= f) >>= g`,
      rhsExpr: `${fmtMaybe(m)} >>= (\\x -> f x >>= g)`,
      lhsSteps: [
        {
          label: 'Step 1',
          expr: `(${fmtMaybe(m)} ${brokenMode ? '`badBind`' : '>>='} f) ${brokenMode ? '`badBind`' : '>>='} g`,
          note: '先计算左侧括号内 (m >>= f)',
        },
        {
          label: 'Step 2',
          expr: `${fmtMaybe(lhsMid)} ${brokenMode ? '`badBind`' : '>>='} g`,
          note: `得到中间值 ${fmtMaybe(lhsMid)}，再喂给 g`,
        },
        {
          label: 'Result',
          expr: fmtMaybe(lhsRes),
          note: '左侧求值完毕',
        },
      ],
      rhsSteps: [
        {
          label: 'Step 1',
          expr: `${fmtMaybe(m)} ${brokenMode ? '`badBind`' : '>>='} (\\x -> f x ${brokenMode ? '`badBind`' : '>>='} g)`,
          note: '先解包 m，将 x 送入组合后的右括号箭头',
        },
        {
          label: 'Step 2',
          expr:
            m.tag === 'Just'
              ? `(${fmtMaybe(fOfX!)} ${brokenMode ? '`badBind`' : '>>='} g) => ${fmtMaybe(innerRhs!)}${brokenMode ? ' (外层再 +1)' : ''}`
              : brokenMode
                ? 'badBind Nothing _ = Just 0'
                : 'Nothing (直接短路)',
          note:
            m.tag === 'Just'
              ? `先在右括号内计算 f ${fmtIntArg(m.val)} >>= g`
              : '外层遇到 Nothing 立即处理',
        },
        {
          label: 'Result',
          expr: fmtMaybe(rhsRes),
          note: '右侧求值完毕',
        },
      ],
      lhsFinal: fmtMaybe(lhsRes),
      rhsFinal: fmtMaybe(rhsRes),
      holds,
      verdictSummary: holds
        ? `无论括号左结合还是右结合，结果均为 ${fmtMaybe(lhsRes)}，结合律成立！`
        : `左结合得到 ${fmtMaybe(lhsRes)}，右结合得到 ${fmtMaybe(rhsRes)} —— 结合律被破坏，do 块重构将改变程序含义！`,
      ghciCode: `let { f = ${fMeta.code}; g = ${gMeta.code}; m = ${fmtMaybe(m)} :: Maybe Int } in ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g))`,
    };
  }

  // ---------- LIST ----------
  if (monad === 'List') {
    const f = (x: number): number[] => (fVariant === 'f1' ? [x, x + 10] : [x, -x]);
    const g = (y: number): number[] => (gVariant === 'g1' ? [y, y * 2] : [y + 1]);

    const stdReturn = (x: number): number[] => [x];
    const stdBind = (xs: number[], k: (v: number) => number[]): number[] => xs.flatMap(k);

    const m: number[] = mVariant === 'empty' ? [] : [xValue, xValue + 1];

    if (lawId === 'left-identity') {
      const ret = brokenMode ? (x: number): number[] => [x, x] : stdReturn;
      const wrapped = ret(xValue);
      const lhsRes = stdBind(wrapped, f);
      const rhsRes = f(xValue);
      const holds = fmtList(lhsRes) === fmtList(rhsRes);

      return {
        lawId,
        lawTitle: meta.title,
        lawEquation: meta.eq,
        doIntuition: meta.intuition,
        monad,
        brokenMode,
        brokenDefinition: brokenMode ? 'badReturn x = [x, x]' : undefined,
        brokenReason: brokenMode
          ? '破坏点：错误的 return 复制了元素 [x, x]，导致 return x >>= f 把结果多拼接了一遍！'
          : undefined,
        lhsExpr: `return ${xArg} >>= f`,
        rhsExpr: `f ${xArg}`,
        lhsSteps: [
          {
            label: 'Step 1',
            expr: `${fmtList(wrapped)} >>= f`,
            note: brokenMode ? 'badReturn 产生重复列表' : '标准 return 产生单元素列表 [x]',
          },
          {
            label: 'Step 2',
            expr: `concatMap f ${fmtList(wrapped)}`,
            note: `对列表每个元素执行 ${fMeta.code} 并拍平`,
          },
          {
            label: 'Result',
            expr: fmtList(lhsRes),
            note: '左侧求值完毕',
          },
        ],
        rhsSteps: [
          {
            label: 'Step 1',
            expr: `f ${xArg}`,
            note: `直接调用 ${fMeta.code}`,
          },
          {
            label: 'Result',
            expr: fmtList(rhsRes),
            note: '右侧求值完毕',
          },
        ],
        lhsFinal: fmtList(lhsRes),
        rhsFinal: fmtList(rhsRes),
        holds,
        verdictSummary: holds
          ? `两侧结果均为 ${fmtList(lhsRes)}，List Monad 左单位元成立！`
          : `左侧为 ${fmtList(lhsRes)}，右侧为 ${fmtList(rhsRes)} —— 重复元素破坏了左单位元！`,
        ghciCode: `let { f = ${fMeta.code} } in (return (${xValue} :: Int) >>= f) == f ${xArg}`,
      };
    }

    if (lawId === 'right-identity') {
      const bind = brokenMode
        ? (xs: number[], k: (v: number) => number[]): number[] => [...xs.flatMap(k).reverse(), 0]
        : stdBind;
      const lhsRes = bind(m, stdReturn);
      const rhsRes = m;
      const holds = fmtList(lhsRes) === fmtList(rhsRes);

      return {
        lawId,
        lawTitle: meta.title,
        lawEquation: meta.eq,
        doIntuition: meta.intuition,
        monad,
        brokenMode,
        brokenDefinition: brokenMode ? 'badBind xs k = reverse (concatMap k xs) ++ [0]' : undefined,
        brokenReason: brokenMode
          ? '破坏点：错误的 bind 翻转了顺序并追加了 0，导致 m >>= return 不再等于原列表 m！'
          : undefined,
        lhsExpr: `${fmtList(m)} >>= return`,
        rhsExpr: fmtList(m),
        lhsSteps: [
          {
            label: 'Step 1',
            expr: `${brokenMode ? 'badBind' : 'concatMap'} (\\x -> [x]) ${fmtList(m)}`,
            note: '将每个元素包装为单元素列表并拼接',
          },
          {
            label: 'Result',
            expr: fmtList(lhsRes),
            note: '左侧求值完毕',
          },
        ],
        rhsSteps: [
          {
            label: 'Step 1',
            expr: fmtList(rhsRes),
            note: '右侧保持原列表 m 不变',
          },
          {
            label: 'Result',
            expr: fmtList(rhsRes),
            note: '右侧求值完毕',
          },
        ],
        lhsFinal: fmtList(lhsRes),
        rhsFinal: fmtList(rhsRes),
        holds,
        verdictSummary: holds
          ? `两侧均为 ${fmtList(lhsRes)}，右单位元成立！`
          : `左侧为 ${fmtList(lhsRes)}，右侧为 ${fmtList(rhsRes)} —— 右单位元失败！`,
        ghciCode: `((${fmtList(m)} :: [Int]) >>= return) == ${fmtList(m)}`,
      };
    }

    // Associativity (List)
    const bind = brokenMode
      ? (xs: number[], k: (v: number) => number[]): number[] => [...xs].reverse().flatMap(k)
      : stdBind;

    // For empty list in broken mode, use [xValue, xValue+1] fallback note or append sentinel so counterexample always fires
    const effectiveBind =
      brokenMode && m.length === 0
        ? (xs: number[], k: (v: number) => number[]): number[] =>
            xs.length === 0 ? [0] : [...xs].reverse().flatMap(k)
        : bind;

    const lhsMid = effectiveBind(m, f);
    const lhsRes = effectiveBind(lhsMid, g);
    const rhsRes = effectiveBind(m, (x) => effectiveBind(f(x), g));
    const holds = fmtList(lhsRes) === fmtList(rhsRes);

    return {
      lawId,
      lawTitle: meta.title,
      lawEquation: meta.eq,
      doIntuition: meta.intuition,
      monad,
      brokenMode,
      brokenDefinition: brokenMode
        ? m.length === 0
          ? 'badBind [] _ = [0]; badBind xs k = concatMap k (reverse xs)'
          : 'badBind xs k = concatMap k (reverse xs)'
        : undefined,
      brokenReason: brokenMode
        ? '破坏点：在展开前先 reverse 列表，左结合先整体翻转再展开，右结合按子块局部翻转，导致最终元素顺序不一致！'
        : undefined,
      lhsExpr: `(${fmtList(m)} >>= f) >>= g`,
      rhsExpr: `${fmtList(m)} >>= (\\x -> f x >>= g)`,
      lhsSteps: [
        {
          label: 'Step 1',
          expr: `(${fmtList(m)} ${brokenMode ? '`badBind`' : '>>='} f) ${brokenMode ? '`badBind`' : '>>='} g`,
          note: '先对整个列表执行 m >>= f',
        },
        {
          label: 'Step 2',
          expr: `${fmtList(lhsMid)} ${brokenMode ? '`badBind`' : '>>='} g`,
          note: `得到中间扁平列表 ${fmtList(lhsMid)}，再应用 g`,
        },
        {
          label: 'Result',
          expr: fmtList(lhsRes),
          note: '左侧求值完毕',
        },
      ],
      rhsSteps: [
        {
          label: 'Step 1',
          expr: `${fmtList(m)} ${brokenMode ? '`badBind`' : '>>='} (\\x -> f x ${brokenMode ? '`badBind`' : '>>='} g)`,
          note: '逐个元素计算子块 (f x >>= g) 再拼接',
        },
        {
          label: 'Step 2',
          expr:
            m.length === 0
              ? brokenMode
                ? 'badBind [] _ = [0]'
                : '[]'
              : (brokenMode ? [...m].reverse() : m)
                  .map((v) => fmtList(effectiveBind(f(v), g)))
                  .join(' ++ '),
          note: '将每个元素生成的子列表按顺序 concat',
        },
        {
          label: 'Result',
          expr: fmtList(rhsRes),
          note: '右侧求值完毕',
        },
      ],
      lhsFinal: fmtList(lhsRes),
      rhsFinal: fmtList(rhsRes),
      holds,
      verdictSummary: holds
        ? `两侧拼接结果完全一致：${fmtList(lhsRes)}，结合律成立！`
        : `左结合得到 ${fmtList(lhsRes)}，右结合得到 ${fmtList(rhsRes)} —— 顺序分歧证明结合律被破坏！`,
      ghciCode: `let { f = ${fMeta.code}; g = ${gMeta.code}; m = ${fmtList(m)} :: [Int] } in ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g))`,
    };
  }

  // ---------- EITHER STRING ----------
  const f = (x: number): EitherVal =>
    fVariant === 'f1'
      ? { tag: 'Right', val: x + 3 }
      : x > 0
        ? { tag: 'Right', val: x + 1 }
        : { tag: 'Left', err: 'non-pos' };

  const g = (y: number): EitherVal =>
    gVariant === 'g1'
      ? { tag: 'Right', val: y * 2 }
      : y < 20
        ? { tag: 'Right', val: y * 2 }
        : { tag: 'Left', err: 'too-big' };

  const stdReturn = (x: number): EitherVal => ({ tag: 'Right', val: x });
  const stdBind = (e: EitherVal, k: (v: number) => EitherVal): EitherVal =>
    e.tag === 'Left' ? e : k(e.val);

  const m: EitherVal =
    mVariant === 'empty' ? { tag: 'Left', err: 'err' } : { tag: 'Right', val: xValue };

  if (lawId === 'left-identity') {
    const ret = brokenMode ? (x: number): EitherVal => ({ tag: 'Right', val: x + 1 }) : stdReturn;
    const wrapped = ret(xValue);
    const lhsRes = stdBind(wrapped, f);
    const rhsRes = f(xValue);
    const holds = fmtEither(lhsRes) === fmtEither(rhsRes);

    return {
      lawId,
      lawTitle: meta.title,
      lawEquation: meta.eq,
      doIntuition: meta.intuition,
      monad,
      brokenMode,
      brokenDefinition: brokenMode ? 'badReturn x = Right (x + 1)' : undefined,
      brokenReason: brokenMode
        ? '破坏点：错误的 return 偷偷偏移了值，破坏了 return x >>= f === f x！'
        : undefined,
      lhsExpr: `return ${xArg} >>= f`,
      rhsExpr: `f ${xArg}`,
      lhsSteps: [
        {
          label: 'Step 1',
          expr: `${fmtEither(wrapped)} >>= f`,
          note: brokenMode ? '使用篡改后的 badReturn' : '用标准 Right 包装纯值',
        },
        {
          label: 'Result',
          expr: fmtEither(lhsRes),
          note: '左侧求值完毕',
        },
      ],
      rhsSteps: [
        {
          label: 'Step 1',
          expr: `f ${xArg}`,
          note: `直接应用 ${fMeta.code}`,
        },
        {
          label: 'Result',
          expr: fmtEither(rhsRes),
          note: '右侧求值完毕',
        },
      ],
      lhsFinal: fmtEither(lhsRes),
      rhsFinal: fmtEither(rhsRes),
      holds,
      verdictSummary: holds
        ? `两侧均求值为 ${fmtEither(lhsRes)}，左单位元成立！`
        : `左侧为 ${fmtEither(lhsRes)}，右侧为 ${fmtEither(rhsRes)} —— 左单位元失败！`,
      ghciCode: `let { f = (${fMeta.code}) :: Int -> Either String Int } in (return ${xArg} >>= f) == f ${xArg}`,
    };
  }

  if (lawId === 'right-identity') {
    const bind = brokenMode
      ? (ev: EitherVal, k: (v: number) => EitherVal): EitherVal =>
          ev.tag === 'Left' ? { tag: 'Left', err: `!${ev.err}` } : k(ev.val + 1)
      : stdBind;
    const lhsRes = bind(m, stdReturn);
    const rhsRes = m;
    const holds = fmtEither(lhsRes) === fmtEither(rhsRes);

    return {
      lawId,
      lawTitle: meta.title,
      lawEquation: meta.eq,
      doIntuition: meta.intuition,
      monad,
      brokenMode,
      brokenDefinition: brokenMode
        ? 'badBind (Left e) _ = Left ("!" ++ e); badBind (Right x) k = k (x + 1)'
        : undefined,
      brokenReason: brokenMode
        ? '破坏点：badBind 修改了错误前缀与内部数值，导致 m >>= return 改变了原有上下文！'
        : undefined,
      lhsExpr: `${fmtEither(m)} >>= return`,
      rhsExpr: fmtEither(m),
      lhsSteps: [
        {
          label: 'Step 1',
          expr: `${fmtEither(m)} ${brokenMode ? '`badBind`' : '>>='} Right`,
          note: '将 Either 值绑定到 return (Right)',
        },
        {
          label: 'Result',
          expr: fmtEither(lhsRes),
          note: '左侧求值完毕',
        },
      ],
      rhsSteps: [
        {
          label: 'Step 1',
          expr: fmtEither(rhsRes),
          note: '右侧即原值 m',
        },
        {
          label: 'Result',
          expr: fmtEither(rhsRes),
          note: '右侧求值完毕',
        },
      ],
      lhsFinal: fmtEither(lhsRes),
      rhsFinal: fmtEither(rhsRes),
      holds,
      verdictSummary: holds
        ? `两侧均为 ${fmtEither(lhsRes)}，右单位元成立！`
        : `左侧为 ${fmtEither(lhsRes)}，右侧为 ${fmtEither(rhsRes)} —— 右单位元被破坏！`,
      ghciCode: `((${fmtEither(m)} :: Either String Int) >>= return) == (${fmtEither(m)} :: Either String Int)`,
    };
  }

  // Associativity (Either)
  const bind = brokenMode
    ? (ev: EitherVal, k: (v: number) => EitherVal): EitherVal => {
        if (ev.tag === 'Left') return { tag: 'Right', val: 0 };
        const r = k(ev.val);
        return r.tag === 'Right' ? { tag: 'Right', val: r.val + 1 } : r;
      }
    : stdBind;

  const lhsMid = bind(m, f);
  const lhsRes = bind(lhsMid, g);
  const rhsRes = bind(m, (x) => bind(f(x), g));
  const holds = fmtEither(lhsRes) === fmtEither(rhsRes);

  return {
    lawId,
    lawTitle: meta.title,
    lawEquation: meta.eq,
    doIntuition: meta.intuition,
    monad,
    brokenMode,
    brokenDefinition: brokenMode
      ? 'badBind (Left _) _ = Right 0; badBind (Right x) k = fmap (+1) (k x)'
      : undefined,
    brokenReason: brokenMode
      ? '破坏点：badBind 在每次绑定后额外 +1，与 g 的乘 2 操作不满足分配/结合顺序，导致两侧分叉！'
      : undefined,
    lhsExpr: `(${fmtEither(m)} >>= f) >>= g`,
    rhsExpr: `${fmtEither(m)} >>= (\\x -> f x >>= g)`,
    lhsSteps: [
      {
        label: 'Step 1',
        expr: `(${fmtEither(m)} ${brokenMode ? '`badBind`' : '>>='} f) ${brokenMode ? '`badBind`' : '>>='} g`,
        note: '先计算左括号 m >>= f',
      },
      {
        label: 'Step 2',
        expr: `${fmtEither(lhsMid)} ${brokenMode ? '`badBind`' : '>>='} g`,
        note: `得到 ${fmtEither(lhsMid)} 后继续传入 g`,
      },
      {
        label: 'Result',
        expr: fmtEither(lhsRes),
        note: '左侧求值完毕',
      },
    ],
    rhsSteps: [
      {
        label: 'Step 1',
        expr: `${fmtEither(m)} ${brokenMode ? '`badBind`' : '>>='} (\\x -> f x ${brokenMode ? '`badBind`' : '>>='} g)`,
        note: '先解包 m 并交由右侧嵌套链执行',
      },
      {
        label: 'Result',
        expr: fmtEither(rhsRes),
        note: '右侧求值完毕',
      },
    ],
    lhsFinal: fmtEither(lhsRes),
    rhsFinal: fmtEither(rhsRes),
    holds,
    verdictSummary: holds
      ? `左结合与右结合均化简为 ${fmtEither(lhsRes)}，结合律严格成立！`
      : `左结合得到 ${fmtEither(lhsRes)}，右结合得到 ${fmtEither(rhsRes)} —— 结合律被破坏！`,
    ghciCode: `let { f = ${fMeta.code}; g = ${gMeta.code}; m = ${fmtEither(m)} :: Either String Int } in ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g))`,
  };
}
