import { ref } from 'vue';
import type { ReductionScenarioId } from '../types/haskell';

export type ReductionRuleKind =
  | 'pattern'
  | 'beta'
  | 'thunk'
  | 'whnf'
  | 'share'
  | 'law'
  | 'desugar'
  | 'shortcircuit';

export interface ReductionStep {
  /** Expression text preceding the active redex */
  before: string;
  /** The exact active redex (or final normal-form result on the last step) */
  redex: string;
  /** Expression text following the active redex */
  after: string;
  /** Concise bilingual rule badge shown beside the step */
  rule: string;
  /** Semantic category for subtle editorial color-coding */
  ruleKind: ReductionRuleKind;
  /** Crisp Chinese explanation of WHY this exact reduction happens */
  explanation: string;
  /** Optional textual heap / binding / thunk-depth note */
  heapNote?: string;
}

export interface ReductionVariant {
  id: string;
  label: string;
  shortLabel: string;
  expression: string;
  summary: string;
  ghciCode: string;
  ghciLabel: string;
  relatedChapterId: number;
  relatedH99Ids?: string[];
  steps: ReductionStep[];
}

export interface ReductionScenario {
  id: ReductionScenarioId;
  num: string;
  title: string;
  shortTitle: string;
  enTitle: string;
  tagline: string;
  relatedChapterId: number;
  relatedChapterLabel: string;
  relatedH99Ids: string[];
  variants: ReductionVariant[];
}

export const RULE_KIND_META: Record<
  ReductionRuleKind,
  { label: string; short: string }
> = {
  pattern: { label: '模式匹配', short: 'MATCH' },
  beta: { label: 'β-代换', short: 'β-STEP' },
  thunk: { label: 'Thunk 延迟', short: 'THUNK' },
  whnf: { label: 'WHNF 强制', short: 'WHNF' },
  share: { label: '共享 / 范式', short: 'SHARE' },
  law: { label: '定律展开', short: 'LAW' },
  desugar: { label: '语法去糖', short: 'DESUGAR' },
  shortcircuit: { label: '短路求值', short: 'SHORT' },
};

export const REDUCTION_SCENARIOS: ReductionScenario[] = [
  {
    id: 'lazy-sharing',
    num: '01',
    title: '惰性求值与共享',
    shortTitle: '惰性求值与共享',
    enTitle: 'Call-by-Need · Thunks & Sharing',
    tagline:
      '外层按需驱动（Normal-Order）+ 堆节点原地覆写共享（Graph Reduction），延迟计算且绝不重复求值同一个绑定。',
    relatedChapterId: 1,
    relatedChapterLabel: '第 01 章 · 纯函数、惰性与类型思维',
    relatedH99Ids: ['1', '22'],
    variants: [
      {
        id: 'let-sharing',
        label: '共享求值 · let x = 1 + 2 in x * x',
        shortLabel: 'let 共享求值',
        expression: 'let x = 1 + 2 in x * x',
        summary:
          '对比 Call-by-Name 与 Call-by-Need：绑定 x 最初只分配一个 Thunk；首次被 (*) 需求时才强制求值并原地覆写堆节点为 3，第二次引用直接复用。',
        ghciCode: 'let x = 1 + 2 in x * x',
        ghciLabel: '等式归约 · Call-by-Need 共享求值',
        relatedChapterId: 1,
        relatedH99Ids: ['1', '22'],
        steps: [
          {
            before: '',
            redex: 'let x = 1 + 2',
            after: ' in x * x',
            rule: 'Thunk 延迟构建',
            ruleKind: 'thunk',
            explanation:
              'GHC 不会立刻计算 1 + 2，而是在堆（Heap）上分配一个悬置计算节点 THUNK(1 + 2)，将 x 绑定为指向该节点的指针，随即进入主体 x * x。',
            heapNote: '堆分配：x ↦ THUNK(1 + 2)  ·  加法次数：0',
          },
          {
            before: '',
            redex: 'x',
            after: ' * x',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '原生乘法 (*) 在两个参数上都是严格的（strict），首先要求左操作数 x 归约至弱头范式（WHNF）。GHC 顺着指针进入 x 指向的 Thunk。',
            heapNote: '堆状态：x ↦ THUNK(1 + 2) [进入求值 · BLACKHOLE]',
          },
          {
            before: '(',
            redex: '1 + 2',
            after: ') * x',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '展开并计算 Thunk 体 1 + 2 ⇒ 3（已是 WHNF）。注意右侧的第二个 x 依然指向同一块堆地址，尚未展开。',
            heapNote: '堆计算：1 + 2 ⇒ 3  ·  加法次数：1',
          },
          {
            before: '3 * ',
            redex: 'x',
            after: '',
            rule: '共享 Sharing',
            ruleKind: 'share',
            explanation:
              'Call-by-Need 的关键在于：GHC 用结果 3 原地覆写堆上的 THUNK(1 + 2)。当 (*) 需求右操作数 x 时，直接读取已求值的 3，不再重复计算。',
            heapNote: '堆已覆写：x ↦ 3 (WHNF, 已共享)  ·  命中缓存',
          },
          {
            before: '',
            redex: '3 * 3',
            after: '',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '乘法 (*) 的左右两个操作数均已就绪为 WHNF 整数 3，执行原生乘法运算。',
            heapNote: '堆状态：x ↦ 3  ·  1 + 2 全程仅执行 1 次',
          },
          {
            before: '',
            redex: '9',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '得到最终范式 9。与 Call-by-Name 会把 1 + 2 替换计算两遍不同，Call-by-Need 借助图归约共享保证了时间复杂度不退化。',
            heapNote: '最终范式：9  ·  共享避免 1 次重复求值',
          },
        ],
      },
      {
        id: 'take-infinite',
        label: '无限流按需展开 · take 3 [1..]',
        shortLabel: 'take 3 [1..]',
        expression: 'take 3 [1..]',
        summary:
          '外部消费者 take 3 驱动生产者 [1..]（即 enumFrom 1）：每次仅剥离一个 (:) 构造子，尾部 [4..] 始终保持休眠 Thunk，无限列表在有限步内安全终结。',
        ghciCode: 'take 3 [1..]',
        ghciLabel: '等式归约 · 无限列表按需展开',
        relatedChapterId: 2,
        relatedH99Ids: ['22', '1'],
        steps: [
          {
            before: 'take 3 ',
            redex: '[1..]',
            after: '',
            rule: '定律展开 Law Expansion',
            ruleKind: 'law',
            explanation:
              '区间语法糖 [1..] 去糖为 enumFrom 1。take 3 需要对其第二参数做模式匹配，因此只将 enumFrom 1 推进到最外层构造子 (:)。',
            heapNote: '外层需求：take 3 等待列表头部 WHNF',
          },
          {
            before: '',
            redex: 'take 3 (1 : enumFrom 2)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'enumFrom 1 产出 1 : THUNK(enumFrom 2) 即停止。匹配规则 take n (x:xs) = x : take (n-1) xs，立刻产出首元素 1。',
            heapNote: '尾部休眠：THUNK(enumFrom 2) 未展开',
          },
          {
            before: '1 : take 2 ',
            redex: 'enumFrom 2',
            after: '',
            rule: 'Thunk 延迟构建',
            ruleKind: 'thunk',
            explanation:
              '外部需求下一个元素，于是推动 enumFrom 2 仅展开一步成为 2 : THUNK(enumFrom 3)。',
            heapNote: '已产出：1  ·  尾部休眠：THUNK(enumFrom 3)',
          },
          {
            before: '1 : ',
            redex: 'take 2 (2 : enumFrom 3)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '再次命中 take n (x:xs) 分支，释放第 2 个元素 2，并将剩余配额递减为 take 1。',
            heapNote: '已产出：1, 2  ·  剩余配额：1',
          },
          {
            before: '1 : 2 : ',
            redex: 'take 1 (3 : enumFrom 4)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'enumFrom 3 按需吐出 3 : THUNK(enumFrom 4)，take 1 取出第 3 个元素 3，剩余调用变为 take 0 (enumFrom 4)。',
            heapNote: '已产出：1, 2, 3  ·  尾部休眠：THUNK(enumFrom 4)',
          },
          {
            before: '1 : 2 : 3 : ',
            redex: 'take 0 (enumFrom 4)',
            after: '',
            rule: '短路求值 Short-Circuit',
            ruleKind: 'shortcircuit',
            explanation:
              '命中基准情形 take 0 _ = []。通配符 _ 完全不触碰第二参数，因此 enumFrom 4 永远不会被求值，直接交由 GC 回收。',
            heapNote: 'THUNK(enumFrom 4) 被丢弃（从未求值）',
          },
          {
            before: '',
            redex: '[1, 2, 3]',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '1 : 2 : 3 : [] 即 [1, 2, 3]。惰性求值把「无穷数据生成」与「有限消费终止」解耦为两个独立模块。',
            heapNote: '最终范式：[1, 2, 3]  ·  仅分配 3 个 cons 节点',
          },
        ],
      },
    ],
  },
  {
    id: 'fold-comparison',
    num: '02',
    title: "foldr vs foldl vs foldl' 归约对比",
    shortTitle: 'Fold 归约对比',
    enTitle: "Right Fold · Lazy Left Fold · Strict Left Fold",
    tagline:
      "同一份列表 [1, 2, 3]，三种折叠的堆空间与终止性截然不同：foldl 堆叠 O(n) Thunk，foldl' 用 seq 保持 O(1)，foldr 支持右结合短路。",
    relatedChapterId: 6,
    relatedChapterLabel: '第 06 章 · 高阶函数',
    relatedH99Ids: ['5', '8', '46'],
    variants: [
      {
        id: 'foldl-lazy',
        label: '惰性左折叠 · foldl (+) 0 [1, 2, 3]',
        shortLabel: 'foldl（Thunk 堆积）',
        expression: 'foldl (+) 0 [1, 2, 3]',
        summary:
          'foldl 虽形似尾递归，但在惰性语义下并不立即算加法，而是在堆上筑起左嵌套 Thunk 链 (((0 + 1) + 2) + 3)，列表走完才被迫压栈坍缩。',
        ghciCode: 'foldl (+) 0 [1, 2, 3]',
        ghciLabel: '等式归约 · foldl 惰性左折叠',
        relatedChapterId: 6,
        relatedH99Ids: ['5', '1'],
        steps: [
          {
            before: '',
            redex: 'foldl (+) 0 (1 : 2 : 3 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '依据定义 foldl f z (x:xs) = foldl f (f z x) xs，构造新累加器 Thunk (0 + 1)，但不急着求值它。',
            heapNote: 'Thunk 深度：0 → 1',
          },
          {
            before: '',
            redex: 'foldl (+) (0 + 1) (2 : 3 : [])',
            after: '',
            rule: 'Thunk 延迟构建',
            ruleKind: 'thunk',
            explanation:
              '继续匹配元素 2。旧 Thunk (0 + 1) 未被求值，而是被包进更外层的 Thunk ((0 + 1) + 2) 中！',
            heapNote: 'Thunk 深度：2  ·  堆滞留 ((0 + 1) + 2)',
          },
          {
            before: '',
            redex: 'foldl (+) ((0 + 1) + 2) (3 : [])',
            after: '',
            rule: 'Thunk 延迟构建',
            ruleKind: 'thunk',
            explanation:
              '匹配末元素 3，链条膨胀至 (((0 + 1) + 2) + 3)。若列表含百万元素，堆上会堆积百万层未求值闭包导致 Space Leak！',
            heapNote: 'Thunk 深度：3  ·  典型空间泄漏形态 O(n)',
          },
          {
            before: '',
            redex: 'foldl (+) (((0 + 1) + 2) + 3) []',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '命中空列表基例 foldl _ z [] = z，直接交出整条巨型 Thunk 链。直到列表遍历完毕，一次加法都尚未执行！',
            heapNote: '列表已耗尽  ·  待求值 Thunk 深度：3',
          },
          {
            before: '((',
            redex: '0 + 1',
            after: ') + 2) + 3',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '打印最终值时最外层 (+) 严格要求左操作数，不得不层层压栈深入最内层的 (0 + 1)，再自内向外逐级坍缩。',
            heapNote: '栈深度：3 → 2  ·  0 + 1 ⇒ 1',
          },
          {
            before: '(',
            redex: '1 + 2',
            after: ') + 3',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '继续规约次内层 1 + 2 ⇒ 3，紧接着求值最外层 3 + 3 ⇒ 6。',
            heapNote: '栈深度：2 → 1  ·  1 + 2 ⇒ 3',
          },
          {
            before: '',
            redex: '6',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              "虽然算出了 6，但额外消耗了 O(n) 堆空间与求值栈。生产代码对严格数值折叠几乎总应改用 foldl'。",
            heapNote: '峰值堆空间：O(n)  ·  最终范式：6',
          },
        ],
      },
      {
        id: 'foldl-strict',
        label: "严格左折叠 · foldl' (+) 0 [1, 2, 3]",
        shortLabel: "foldl'（O(1) 严格）",
        expression: "foldl' (+) 0 [1, 2, 3]",
        summary:
          "Data.List.foldl' 在每次递归前经 seq 将新累加器强制求值至 WHNF：0 → 1 → 3 → 6，堆上始终只保留单个整数，实现恒定 O(1) 空间。",
        ghciCode: "foldl' (+) 0 [1, 2, 3]",
        ghciLabel: "等式归约 · foldl' 严格左折叠",
        relatedChapterId: 6,
        relatedH99Ids: ['5', '1'],
        steps: [
          {
            before: '',
            redex: "foldl' (+) 0 (1 : 2 : 3 : [])",
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              "依据定义 foldl' f z (x:xs) = let z' = f z x in z' `seq` foldl' f z' xs，构造 z' = 0 + 1 后先用 seq 拦截强制求值。",
            heapNote: 'Thunk 深度：0  ·  seq 阻止 Thunk 跨步累积',
          },
          {
            before: "let z' = ",
            redex: '0 + 1',
            after: " in z' `seq` foldl' (+) z' [2, 3]",
            rule: 'WHNF 强制求值 (seq)',
            ruleKind: 'whnf',
            explanation:
              "seq 强迫 z' = 0 + 1 立即在当前步坍缩为 WHNF 整数 1，绝不把未求值的 (+) 闭包带入下一轮递归！",
            heapNote: '累加器更新：0 → 1 (WHNF)  ·  堆空间：O(1)',
          },
          {
            before: '',
            redex: "foldl' (+) 1 (2 : 3 : [])",
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              "带着干净的 WHNF 整数 1 消费下一个元素 2，构造 z' = 1 + 2 并立刻送入 seq。",
            heapNote: '当前累加器：1  ·  Thunk 深度：0',
          },
          {
            before: "let z' = ",
            redex: '1 + 2',
            after: " in z' `seq` foldl' (+) z' [3]",
            rule: 'WHNF 强制求值 (seq)',
            ruleKind: 'whnf',
            explanation:
              '1 + 2 立刻归约至 3。无论列表有多长，堆上永远只维持一个常数大小的累加器寄存器。',
            heapNote: '累加器更新：1 → 3 (WHNF)  ·  堆空间：O(1)',
          },
          {
            before: "let z' = ",
            redex: '3 + 3',
            after: " in z' `seq` foldl' (+) z' []",
            rule: 'WHNF 强制求值 (seq)',
            ruleKind: 'whnf',
            explanation:
              '消费末元素 3，3 + 3 立刻求值至 6，随即以空列表 [] 进入终结分支。',
            heapNote: '累加器更新：3 → 6 (WHNF)  ·  堆空间：O(1)',
          },
          {
            before: '',
            redex: "foldl' (+) 6 []",
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              "命中基例 foldl' _ z [] = z，直接交出早已就绪的整数 6，零额外坍缩栈开销。",
            heapNote: '待算 Thunk：0  ·  累加器已就绪',
          },
          {
            before: '',
            redex: '6',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              "恒定 O(1) 堆空间完成归约！严格左折叠 foldl' 是处理大列表求和、计数与状态累积的首选。",
            heapNote: '峰值堆空间：O(1)  ·  最终范式：6',
          },
        ],
      },
      {
        id: 'foldr-shortcircuit',
        label: '右折叠短路 · foldr (&&) True (True : False : undefined)',
        shortLabel: 'foldr（遇 False 短路）',
        expression: 'foldr (&&) True (True : False : undefined)',
        summary:
          'foldr 将二元函数放在最外层：x `f` (foldr f z xs)。当 (&&) 遇见 False 时直接忽略第二参数，尾部的 undefined 永不被触碰！',
        ghciCode: 'foldr (&&) True (True : False : undefined)',
        ghciLabel: '等式归约 · foldr 短路求值',
        relatedChapterId: 6,
        relatedH99Ids: ['8', '46'],
        steps: [
          {
            before: '',
            redex: 'foldr (&&) True (True : False : undefined)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '按定义 foldr f z (x:xs) = f x (foldr f z xs)，立即把 (&&) 提到最外层，把剩余递归折叠包裹为惰性右参数。',
            heapNote: '右支休眠：THUNK(foldr (&&) True (False : undefined))',
          },
          {
            before: '',
            redex: 'True &&',
            after: ' (foldr (&&) True (False : undefined))',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '逻辑与定义：True && y = y；False && _ = False。首项为 True，因此把求值权交给右侧递归 Thunk。',
            heapNote: 'True && y ⇒ y  ·  按需推进至下一元素',
          },
          {
            before: '',
            redex: 'foldr (&&) True (False : undefined)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '仅剥离一层 (:) 构造子拿到 False，再次把 (&&) 置于最外层，而危险的 undefined 仍静卧在右参数 Thunk 内部。',
            heapNote: 'undefined 尚未触碰（安全休眠）',
          },
          {
            before: '',
            redex: 'False && (foldr (&&) True undefined)',
            after: '',
            rule: '短路求值 Short-Circuit',
            ruleKind: 'shortcircuit',
            explanation:
              '命中 False && _ = False！(&&) 对右参数非严格，整段 foldr (&&) True undefined 被直接丢弃，undefined 永远不会被求值！',
            heapNote: '短路生效：undefined 永不爆炸',
          },
          {
            before: '',
            redex: 'False',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              "安全得出 False！这正是为什么 foldr 能处理无限列表（如 and (repeat False)），而 foldl / foldl' 必须遍历到 [] 才能返回。",
            heapNote: '最终范式：False  ·  仅扫描 2 个元素',
          },
        ],
      },
    ],
  },
  {
    id: 'monad-desugar',
    num: '03',
    title: 'Monad >>= 与 do 语法去糖',
    shortTitle: 'Monad 与 do 去糖',
    enTitle: 'do-Notation Desugaring & Short-Circuit Bind',
    tagline:
      'do 语法块并非命令式语句序列，而是编译器按固定等式机械重写为嵌套 (>>=) 与 lambda 的语法糖；失败态借助实例定义自动短路。',
    relatedChapterId: 12,
    relatedChapterLabel: '第 12 章 · 来看看几种 Monad',
    relatedH99Ids: ['1', '31'],
    variants: [
      {
        id: 'do-desugar-ok',
        label: 'do 去糖与 β-代换 · Maybe 成功链',
        shortLabel: 'do 脱糖成功链',
        expression: 'do { x <- Just 4; y <- safeDiv 12 x; return (y + 1) }',
        summary:
          '先观察 GHC 把三行 do 块逐层脱糖为嵌套 >>= lambda，再追踪 Maybe 实例 Just v >>= f = f v 如何逐步代换求值至 Just 4。',
        ghciCode:
          'let safeDiv a b = if b == 0 then Nothing else Just (div a b) in do { x <- Just 4; y <- safeDiv 12 x; return (y + 1) }',
        ghciLabel: '等式归约 · Maybe do 语法去糖',
        relatedChapterId: 12,
        relatedH99Ids: ['1', '31'],
        steps: [
          {
            before: 'do { ',
            redex: 'x <- Just 4;',
            after: ' y <- safeDiv 12 x; return (y + 1) }',
            rule: 'do 去糖 Desugar',
            ruleKind: 'desugar',
            explanation:
              '套用去糖规则 do { p <- e; stmts } ≡ e >>= \\p -> do { stmts }，首行绑定被重写为 Just 4 >>= (\\x -> ...)。',
            heapNote: '去糖步骤 1/2：剥离外层 <- 绑定',
          },
          {
            before: 'Just 4 >>= \\x -> ',
            redex: 'do { y <- safeDiv 12 x; return (y + 1) }',
            after: '',
            rule: 'do 去糖 Desugar',
            ruleKind: 'desugar',
            explanation:
              '对剩余 do 块再次应用同一规则，拆解 y <- safeDiv 12 x，形成两层嵌套的 >>= lambda 表达式。',
            heapNote: '去糖完成：已完全还原为核心函数调用',
          },
          {
            before: '',
            redex: 'Just 4 >>= (\\x -> safeDiv 12 x >>= (\\y -> return (y + 1)))',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '展开 Maybe 的 Monad 实例：Just v >>= f = f v。打开盒盖取出 4，作为实参传入外层 lambda。',
            heapNote: 'Maybe (>>=) 解包成功：x ↦ 4',
          },
          {
            before: '',
            redex: 'safeDiv 12 4',
            after: ' >>= (\\y -> return (y + 1))',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '将 x = 4 代入 safeDiv 12 x。除数非零，12 `div` 4 = 3，安全产出带上下文的结果 Just 3。',
            heapNote: '作用域：x = 4  ·  safeDiv 12 4 ⇒ Just 3',
          },
          {
            before: '',
            redex: 'Just 3 >>= (\\y -> return (y + 1))',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '再次匹配 Just 3 >>= f = f 3，将 3 绑定给内层 lambda 形参 y。',
            heapNote: 'Maybe (>>=) 解包成功：y ↦ 3',
          },
          {
            before: '',
            redex: 'return (3 + 1)',
            after: '',
            rule: '定律展开 Law Expansion',
            ruleKind: 'law',
            explanation:
              '在 Maybe 中 return = pure = Just。计算 3 + 1 ⇒ 4 并重新装箱为 Just 4。',
            heapNote: '上下文装箱：return ≡ Just',
          },
          {
            before: '',
            redex: 'Just 4',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '最终范式 Just 4。do 块之所以像命令式代码，是因为每个绑定都把“剩余所有步骤”装进了嵌套 lambda 的词法作用域里。',
            heapNote: '最终范式：Just 4',
          },
        ],
      },
      {
        id: 'nothing-shortcircuit',
        label: '失败短路传播 · Nothing >>= _',
        shortLabel: 'Nothing 短路传播',
        expression:
          'Just 4 >>= safeDiv 12 >>= const Nothing >>= (\\z -> Just (z + 1))',
        summary:
          '一旦链路中任意一环返回 Nothing，借助左结合性与 Nothing >>= _ = Nothing，后续所有 lambda 立即跳过，零额外执行。',
        ghciCode:
          'let safeDiv a b = if b == 0 then Nothing else Just (div a b) in Just 4 >>= safeDiv 12 >>= const Nothing >>= (\\z -> Just (z + 1))',
        ghciLabel: '等式归约 · Maybe Nothing 短路传播',
        relatedChapterId: 12,
        relatedH99Ids: ['1'],
        steps: [
          {
            before: '',
            redex: 'Just 4 >>= safeDiv 12',
            after: ' >>= const Nothing >>= (\\z -> Just (z + 1))',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '(>>=) 为左结合（infixl 1），首先归约最左侧的 Just 4 >>= safeDiv 12，即调用 safeDiv 12 4。',
            heapNote: '左结合分组：((Just 4 >>= safeDiv 12) >>= const Nothing) >>= ...',
          },
          {
            before: '',
            redex: 'safeDiv 12 4',
            after: ' >>= const Nothing >>= (\\z -> Just (z + 1))',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '首步除法成功得到 Just 3，将其送入下一环 const Nothing。',
            heapNote: '当前上下文：Just 3',
          },
          {
            before: '',
            redex: 'Just 3 >>= const Nothing',
            after: ' >>= (\\z -> Just (z + 1))',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '解包 Just 3 并求值 const Nothing 3；由 const a _ = a 得 Nothing，模拟流水线中段发生失败。',
            heapNote: '上下文转为失败态：Nothing',
          },
          {
            before: '',
            redex: 'Nothing >>= (\\z -> Just (z + 1))',
            after: '',
            rule: '短路求值 Short-Circuit',
            ruleKind: 'shortcircuit',
            explanation:
              '命中短路分支 Nothing >>= _ = Nothing。右侧整个延续 lambda (\\z -> Just (z + 1)) 被直接跳过，不会被调用。',
            heapNote: '短路生效：(\\z -> Just (z + 1)) 从未执行',
          },
          {
            before: '',
            redex: 'Nothing',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '纯函数式早退完成！无需异常抛出或层层 if-null 判空，失败态沿 Monad 链路自动穿透至终点。',
            heapNote: '最终范式：Nothing',
          },
        ],
      },
    ],
  },
  {
    id: 'adt-zipper',
    num: '04',
    title: '模式匹配、ADT 与 Zipper 结构共享',
    shortTitle: 'ADT 与 Zipper',
    enTitle: 'Algebraic Data Types & Persistent Structural Sharing',
    tagline:
      '不可变数据从不“就地覆写”；无论是列表构造子模式匹配还是 Zipper 焦点上浮，都只重塑路径节点，未动子树零拷贝共享。',
    relatedChapterId: 14,
    relatedChapterLabel: '第 14 章 · Zippers 数据结构',
    relatedH99Ids: ['14', '55', '61'],
    variants: [
      {
        id: 'map-list-adt',
        label: '列表 ADT 模式匹配 · map (*2) (1 : 2 : [])',
        shortLabel: 'map 列表匹配',
        expression: 'map (*2) (1 : 2 : [])',
        summary:
          '列表本质是代数数据类型 data [a] = [] | a : [a]。逐步追踪 map 对构造子 (:) 与 [] 的模式解构与惰性逐层产出。',
        ghciCode: 'map (*2) (1 : 2 : [])',
        ghciLabel: '等式归约 · 列表 ADT 模式匹配',
        relatedChapterId: 4,
        relatedH99Ids: ['14', '5'],
        steps: [
          {
            before: '',
            redex: 'map (*2) (1 : 2 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '匹配构造子分支 map f (x:xs) = f x : map f xs，拆出首元素 1 与尾部 2 : []，立刻产生外层 (:) 构造子。',
            heapNote: '头元素 (*2) 1 与尾部 map (*2) [2] 暂为 Thunk',
          },
          {
            before: '',
            redex: '(*2) 1',
            after: ' : map (*2) (2 : [])',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '需求第一个元素的值时，展开操作符切片 (*2) 1 ⇒ 1 * 2 ⇒ 2；此时列表尾部仍处于未展开状态。',
            heapNote: '已产出元素：2  ·  尾部休眠',
          },
          {
            before: '2 : ',
            redex: 'map (*2) (2 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '按需继续匹配第二个构造子 2 : []，展开为 (*2) 2 : map (*2) []。',
            heapNote: '分配第 2 个 cons 节点',
          },
          {
            before: '2 : ',
            redex: '(*2) 2',
            after: ' : map (*2) []',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '求值第二元素 (*2) 2 ⇒ 4，随后只剩对空列表构造子 [] 的终结匹配。',
            heapNote: '已产出元素：2, 4',
          },
          {
            before: '2 : 4 : ',
            redex: 'map (*2) []',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '命中基准情形 map _ [] = []，封闭新列表末端。',
            heapNote: '递归终结：[]',
          },
          {
            before: '',
            redex: '[2, 4]',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '2 : 4 : [] 即 [2, 4]。原列表 (1 : 2 : []) 保持完全不可变，新结构由构造子逐层拼装而成。',
            heapNote: '最终范式：[2, 4]',
          },
        ],
      },
      {
        id: 'zipper-structural-sharing',
        label: 'Zipper 结构共享 · goLeft → modify (+10) → goUp',
        shortLabel: 'Zipper 零拷贝共享',
        expression: 'goUp (modify (+10) (goLeft (Node 8 (Node 3 (Leaf 1) (Leaf 6)) R, [])))',
        summary:
          '在不可变树 Node 8 (Node 3 (Leaf 1) (Leaf 6)) (Node 10 ..) 上左潜、修改并上浮：Breadcrumbs 暂存右子树指针 R，goUp 重建时 R 与双叶零拷贝共享！',
        ghciCode: [
          'data Tree a = Leaf a | Node a (Tree a) (Tree a) deriving (Show)',
          'data Crumb a = LeftCrumb a (Tree a) | RightCrumb a (Tree a) deriving (Show)',
          'goLeft (Node x l r, bs) = (l, LeftCrumb x r : bs)',
          'modify f (Node x l r, bs) = (Node (f x) l r, bs)',
          'goUp (t, LeftCrumb x r : bs) = (Node x t r, bs)',
          'tree = Node 8 (Node 3 (Leaf 1) (Leaf 6)) (Node 10 (Leaf 9) (Leaf 14))',
          'goUp (modify (+10) (goLeft (tree, [])))',
        ].join('\n'),
        ghciLabel: '等式归约 · Zipper 面包屑导航',
        relatedChapterId: 14,
        relatedH99Ids: ['55', '61', '62'],
        steps: [
          {
            before: 'goUp (modify (+10) (',
            redex: 'goLeft (Node 8 (Node 3 (Leaf 1) (Leaf 6)) R, [])',
            after: '))',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'goLeft 拆解根节点 Node 8 l r，焦点落向左子树 Node 3 (Leaf 1) (Leaf 6)，并把「父值 8 与右子树指针 R = Node 10 ..」压入面包屑栈。',
            heapNote: '面包屑栈：[LeftCrumb 8 R]  ·  R 仅保存引用指针',
          },
          {
            before: 'goUp (',
            redex: 'modify (+10) (Node 3 (Leaf 1) (Leaf 6), [LeftCrumb 8 R])',
            after: ')',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              'modify (+10) 仅把当前焦点节点值 3 更新为 3 + 10 = 13，构造新节点 Node 13；它的两个子叶 Leaf 1 与 Leaf 6 直接复用原堆指针！',
            heapNote: '新建节点：1 个 (Node 13)  ·  Leaf 1 / Leaf 6 零拷贝共享',
          },
          {
            before: '',
            redex: 'goUp (Node 13 (Leaf 1) (Leaf 6), [LeftCrumb 8 R])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'goUp 弹出栈顶面包屑 LeftCrumb 8 R，确认当前焦点原属左支，以 O(1) 拼装新父节点 Node 8 focus R。',
            heapNote: '弹出 LeftCrumb 8 R  ·  重建路径长度：1',
          },
          {
            before: '(',
            redex: 'Node 8 (Node 13 (Leaf 1) (Leaf 6)) R',
            after: ', [])',
            rule: '共享 Sharing (结构共享)',
            ruleKind: 'share',
            explanation:
              '持久化数据结构的核心优势：无论右子树 R = Node 10 .. 有多庞大，goUp 绝不拷贝 R，而是让新树直接共享指向原 R 的堆指针！',
            heapNote: '整次更新仅分配 2 个节点  ·  右子树 R 100% 共享',
          },
          {
            before: '',
            redex: '(Node 8 (Node 13 (Leaf 1) (Leaf 6)) (Node 10 ..), [])',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '焦点回到根部、面包屑栈归空。旧树与新树同时安全共存，所有未沿路径经过的子树都实现了零拷贝共享。',
            heapNote: '最终焦点：新根  ·  原树完整不可变',
          },
        ],
      },
    ],
  },
  {
    id: 'currying-compose',
    num: '05',
    title: '柯里化、部分应用与函数组合 (.)',
    shortTitle: '柯里化与组合',
    enTitle: 'Currying · Partial Application & Composition',
    tagline:
      'Haskell 中所有函数在语义上都只接受一个参数；部分应用天然构造专用函数，而 (.) 让多层变换以纯代数等式向右向左衔接。',
    relatedChapterId: 6,
    relatedChapterLabel: '第 06 章 · 高阶函数',
    relatedH99Ids: ['1', '5', '14'],
    variants: [
      {
        id: 'compose-sections',
        label: '函数组合与切片 · ((+1) . (*2)) 5',
        shortLabel: '((+1) . (*2)) 5',
        expression: '((+1) . (*2)) 5',
        summary:
          '展开组合定律 (f . g) x = f (g x)，观察实参 5 如何从右向左穿过操作符切片 (*2) 与 (+1)，揭示 Point-free 组合的代数求值顺序。',
        ghciCode: '((+1) . (*2)) 5',
        ghciLabel: '等式归约 · 函数组合与操作符切片',
        relatedChapterId: 6,
        relatedH99Ids: ['1', '5'],
        steps: [
          {
            before: '',
            redex: '((+1) . (*2)) 5',
            after: '',
            rule: '定律展开 Law Expansion',
            ruleKind: 'law',
            explanation:
              '展开函数组合定义 (f . g) x = f (g x)。令 f = (+1)、g = (*2)、x = 5，数据自右向左流经两个函数。',
            heapNote: '组合签名：(.) :: (b -> c) -> (a -> b) -> a -> c',
          },
          {
            before: '(+1) (',
            redex: '(*2) 5',
            after: ')',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '操作符右切片 (*2) 脱糖为 (\\x -> x * 2)。由于外层 (+1) 严格需要其整数输入，先对内层 (*2) 5 做 β-代换。',
            heapNote: '切片等价：(*2) ≡ (\\x -> x * 2)',
          },
          {
            before: '(+1) (',
            redex: '5 * 2',
            after: ')',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '计算内层原语乘法 5 * 2 ⇒ 10，把中间结果传递给外层切片 (+1)。',
            heapNote: '中间结果：10',
          },
          {
            before: '',
            redex: '(+1) 10',
            after: '',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '展开外层切片 (+1) ≡ (\\y -> y + 1)，将 10 代入得到 10 + 1。',
            heapNote: '切片等价：(+1) ≡ (\\y -> y + 1)',
          },
          {
            before: '',
            redex: '10 + 1',
            after: '',
            rule: 'WHNF 强制求值',
            ruleKind: 'whnf',
            explanation:
              '执行整数加法原语 10 + 1 ⇒ 11。',
            heapNote: '原语求值：10 + 1 ⇒ 11',
          },
          {
            before: '',
            redex: '11',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '归约至最终范式 11。记牢数学直觉：(f . g) x = f (g x)，靠近实参的右侧函数总是先被应用。',
            heapNote: '最终范式：11',
          },
        ],
      },
      {
        id: 'curried-map',
        label: '柯里化部分应用 · map (+1) [1, 2, 3]',
        shortLabel: 'map (+1) 柯里化',
        expression: 'map (+1) [1, 2, 3]',
        summary:
          '函数应用左结合：map (+1) [1, 2, 3] 实为 (map (+1)) [1, 2, 3]。先部分应用产出一个 [Int] -> [Int] 函数，再逐元素映射。',
        ghciCode: 'map (+1) [1, 2, 3]',
        ghciLabel: '等式归约 · 柯里化与部分应用',
        relatedChapterId: 6,
        relatedH99Ids: ['14', '21'],
        steps: [
          {
            before: '',
            redex: 'map (+1)',
            after: ' [1, 2, 3]',
            rule: 'β-代换 Substitution',
            ruleKind: 'beta',
            explanation:
              '因为 (->) 右结合，map :: (a -> b) -> ([a] -> [b])。先给 map 传入第一个实参 (+1)，部分应用得到新函数 incAll :: [Int] -> [Int]。',
            heapNote: '部分应用：incAll = map (+1) :: [Int] -> [Int]',
          },
          {
            before: '',
            redex: 'incAll (1 : 2 : 3 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '把列表传给部分应用后的 incAll，匹配首元素 1 并产出 (+1) 1 ⇒ 2，尾部保持 Thunk incAll [2, 3]。',
            heapNote: '已产出：2  ·  尾部休眠：incAll [2, 3]',
          },
          {
            before: '2 : ',
            redex: 'incAll (2 : 3 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '按需展开第二个元素 (+1) 2 ⇒ 3，尾部保持 incAll [3]。',
            heapNote: '已产出：2, 3',
          },
          {
            before: '2 : 3 : ',
            redex: 'incAll (3 : [])',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '按需展开第三个元素 (+1) 3 ⇒ 4，仅剩对空列表 [] 的终结调用。',
            heapNote: '已产出：2, 3, 4',
          },
          {
            before: '2 : 3 : 4 : ',
            redex: 'incAll []',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              '命中基例 map _ [] = []，结束列表构造。',
            heapNote: '递归终结：[]',
          },
          {
            before: '',
            redex: '[2, 3, 4]',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '最终范式 [2, 3, 4]。柯里化让 map (+1) 可以直接作为一等公民参与函数组合，省去冗余的临时参数包装。',
            heapNote: '最终范式：[2, 3, 4]',
          },
        ],
      },
    ],
  },
  {
    id: 'infinite-fibs',
    num: '06',
    title: '无穷流与共递归 fibs',
    shortTitle: '共递归无穷流',
    enTitle: 'Corecursion · Self-Referential Streams',
    tagline:
      '一行定义 fibs = 0 : 1 : zipWith (+) fibs (tail fibs)，靠堆上两个错位共享指针，以 O(n) 线性时间源源产出斐波那契无穷流。',
    relatedChapterId: 5,
    relatedChapterLabel: '第 05 章 · 递归思维与无穷结构',
    relatedH99Ids: ['22', '31'],
    variants: [
      {
        id: 'take-5-fibs',
        label: '自引用共递归 · take 5 fibs',
        shortLabel: 'take 5 fibs',
        expression: 'let fibs = 0 : 1 : zipWith (+) fibs (tail fibs) in take 5 fibs',
        summary:
          'fibs 与 tail fibs 并非各自重复计算，而是共享堆上同一条渐长链表的两个相邻节点指针；每推进一步只做 1 次加法并原地覆写下一个节点！',
        ghciCode: 'let fibs = 0 : 1 : zipWith (+) fibs (tail fibs) in take 5 fibs',
        ghciLabel: '等式归约 · 共递归斐波那契流',
        relatedChapterId: 5,
        relatedH99Ids: ['22', '31'],
        steps: [
          {
            before: 'take 5 (',
            redex: '0 : 1 : zipWith (+) fibs (tail fibs)',
            after: ')',
            rule: 'Thunk 延迟构建',
            ruleKind: 'thunk',
            explanation:
              '在堆上分配自引用流 fibs：前两项 0 与 1 是已就绪的「守卫构造子」（Guarded Constructors），第 3 项起为引用自身的悬置 Thunk z₀。',
            heapNote: '共享堆流：fibs ↦ [0, 1, THUNK(z₀)]',
          },
          {
            before: '',
            redex: 'take 5 (0 : 1 : z₀)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'take 连续匹配已就绪的前两项 0 与 1，直接产出 0 : 1 : take 3 z₀——此时连一次加法都还未触发！',
            heapNote: '已产出：0, 1  ·  现开始需求第 3 项 z₀',
          },
          {
            before: '0 : 1 : take 3 (',
            redex: 'zipWith (+) (0 : 1 : z₀) (1 : z₀)',
            after: ')',
            rule: '共享 Sharing (双指针错位)',
            ruleKind: 'share',
            explanation:
              '核心机制：fibs 指向节点 0，tail fibs 共享同一链表的下一节点 1。zipWith (+) 错位对齐并计算 0 + 1 = 1，原地覆写 z₀ ↦ 1 : z₁！',
            heapNote: '堆覆写：z₀ ↦ 1 : z₁  ·  fibs = [0, 1, 1, z₁]',
          },
          {
            before: '0 : 1 : ',
            redex: 'take 3 (1 : z₁)',
            after: '',
            rule: '模式匹配 Pattern Match',
            ruleKind: 'pattern',
            explanation:
              'take 3 取走刚写入堆流的第 3 项 1，剩余需求变为 take 2 z₁，两根共享指针准备同步右移一格。',
            heapNote: '已产出：0, 1, 1  ·  指针同步前进',
          },
          {
            before: '0 : 1 : 1 : take 2 (',
            redex: 'zipWith (+) (1 : 1 : z₁) (1 : z₁)',
            after: ')',
            rule: '共享 Sharing (读取刚写出的项)',
            ruleKind: 'share',
            explanation:
              '两根指针各右移一格，直接读到刚刚覆写出的 1 与 1！零回溯重算，一次加法得出 1 + 1 = 2 并原地覆写 z₁ ↦ 2 : z₂。',
            heapNote: '堆覆写：z₁ ↦ 2 : z₂  ·  fibs = [0, 1, 1, 2, z₂]',
          },
          {
            before: '0 : 1 : 1 : 2 : take 1 (',
            redex: 'zipWith (+) (1 : 2 : z₂) (2 : z₂)',
            after: ')',
            rule: '共享 Sharing (线性推进)',
            ruleKind: 'share',
            explanation:
              '指针再右移一格读取 1 与 2，相加得 1 + 2 = 3 并覆写 z₂ ↦ 3 : z₃。每产出 1 项只需 O(1) 次加法，避开了朴素递归的指数级重复计算。',
            heapNote: '堆覆写：z₂ ↦ 3 : z₃  ·  累计加法仅 3 次',
          },
          {
            before: '0 : 1 : 1 : 2 : 3 : ',
            redex: 'take 0 z₃',
            after: '',
            rule: '短路求值 Short-Circuit',
            ruleKind: 'shortcircuit',
            explanation:
              '配额归零，命中 take 0 _ = []！剩余无穷尾部 z₃ 永远保持休眠，不会继续展开。',
            heapNote: 'THUNK(z₃) 休眠丢弃  ·  安全终止',
          },
          {
            before: '',
            redex: '[0, 1, 1, 2, 3]',
            after: '',
            rule: '归约完成 Normal Form',
            ruleKind: 'share',
            explanation:
              '得到 [0, 1, 1, 2, 3]。递归是向内拆解有限输入直至基例，共递归（Corecursion）则是向外按需生长无限流。',
            heapNote: '最终范式：[0, 1, 1, 2, 3]  ·  总时间复杂度 O(n)',
          },
        ],
      },
    ],
  },
];

export const REDUCTION_SCENARIO_MAP: Record<ReductionScenarioId, ReductionScenario> =
  REDUCTION_SCENARIOS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<ReductionScenarioId, ReductionScenario>,
  );

export function getReductionScenario(id: ReductionScenarioId): ReductionScenario {
  return REDUCTION_SCENARIO_MAP[id] ?? REDUCTION_SCENARIOS[0];
}

// =============================================================================
// V4 Persisted Reduction Progress (`haskell-v4-reduction-progress`)
// =============================================================================

export const REDUCTION_PROGRESS_STORAGE_KEY = 'haskell-v4-reduction-progress';

export interface ReductionVariantProgress {
  completed: boolean;
  correctPredictions: number;
  totalPredictions: number;
  updatedAt: number;
}

export type ReductionProgressStore = Record<string, ReductionVariantProgress>;

export function makeVariantProgressKey(
  scenarioId: ReductionScenarioId,
  variantId: string,
): string {
  return `${scenarioId}:${variantId}`;
}

function readReductionProgress(): ReductionProgressStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REDUCTION_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: ReductionProgressStore = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Partial<ReductionVariantProgress>;
      clean[key] = {
        completed: Boolean(entry.completed),
        correctPredictions:
          typeof entry.correctPredictions === 'number' && Number.isFinite(entry.correctPredictions)
            ? Math.max(0, Math.floor(entry.correctPredictions))
            : 0,
        totalPredictions:
          typeof entry.totalPredictions === 'number' && Number.isFinite(entry.totalPredictions)
            ? Math.max(0, Math.floor(entry.totalPredictions))
            : 0,
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
      };
    }
    return clean;
  } catch {
    return {};
  }
}

function writeReductionProgress(store: ReductionProgressStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REDUCTION_PROGRESS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const reductionProgressState = ref<ReductionProgressStore>(readReductionProgress());

export function markReductionVariantCompleted(
  scenarioId: ReductionScenarioId,
  variantId: string,
): void {
  const key = makeVariantProgressKey(scenarioId, variantId);
  const existing = reductionProgressState.value[key];
  if (existing?.completed) return;
  const next: ReductionProgressStore = {
    ...reductionProgressState.value,
    [key]: {
      completed: true,
      correctPredictions: existing?.correctPredictions ?? 0,
      totalPredictions: existing?.totalPredictions ?? 0,
      updatedAt: Date.now(),
    },
  };
  reductionProgressState.value = next;
  writeReductionProgress(next);
}

export function recordReductionPrediction(
  scenarioId: ReductionScenarioId,
  variantId: string,
  isCorrect: boolean,
): void {
  const key = makeVariantProgressKey(scenarioId, variantId);
  const existing = reductionProgressState.value[key];
  const next: ReductionProgressStore = {
    ...reductionProgressState.value,
    [key]: {
      completed: existing?.completed ?? false,
      correctPredictions: (existing?.correctPredictions ?? 0) + (isCorrect ? 1 : 0),
      totalPredictions: (existing?.totalPredictions ?? 0) + 1,
      updatedAt: Date.now(),
    },
  };
  reductionProgressState.value = next;
  writeReductionProgress(next);
}

export function getVariantProgress(
  scenarioId: ReductionScenarioId,
  variantId: string,
): ReductionVariantProgress | null {
  return reductionProgressState.value[makeVariantProgressKey(scenarioId, variantId)] ?? null;
}

export function getScenarioProgressSummary(scenario: ReductionScenario): {
  completedVariants: number;
  totalVariants: number;
  allCompleted: boolean;
  correctPredictions: number;
} {
  let completedVariants = 0;
  let correctPredictions = 0;
  for (const variant of scenario.variants) {
    const entry = getVariantProgress(scenario.id, variant.id);
    if (entry?.completed) completedVariants += 1;
    if (entry?.correctPredictions) correctPredictions += entry.correctPredictions;
  }
  return {
    completedVariants,
    totalVariants: scenario.variants.length,
    allCompleted:
      scenario.variants.length > 0 && completedVariants >= scenario.variants.length,
    correctPredictions,
  };
}
