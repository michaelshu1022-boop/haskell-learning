import type { TypeclassNodeId } from '../types/haskell';

export type TypeclassClusterId =
  | 'value-algebra'
  | 'container-effect'
  | 'traversal-dual'
  | 'generalised-morphism';

export interface TypeclassCluster {
  id: TypeclassClusterId;
  labelZh: string;
  labelEn: string;
  /** SVG bounding frame in 860x440 coordinate space */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TypeclassLaw {
  name: string;
  equation: string;
  explanation: string;
}

export interface TypeclassInstanceNote {
  typeName: string;
  behavior: string;
  example?: string;
}

export interface TypeclassNode {
  id: TypeclassNodeId;
  cluster: TypeclassClusterId;
  /** Center coordinates inside viewBox="0 0 860 440" */
  x: number;
  y: number;
  kind: string;
  kindShort: string;
  module: string;
  hackageUrl: string;
  chapterId: number;
  chapterLabel: string;
  superclasses: TypeclassNodeId[];
  subclasses: TypeclassNodeId[];
  companions?: TypeclassNodeId[];
  intuition: string;
  minimalDefinition: string;
  coreSignature: string;
  laws: TypeclassLaw[];
  instances: TypeclassInstanceNote[];
  ghciExample: string;
}

export interface TypeclassEdge {
  id: string;
  from: TypeclassNodeId;
  to: TypeclassNodeId;
  relation: 'superclass' | 'conceptual';
  label?: string;
  /** Explicit SVG path `d` in 860x440 coordinate space for crisp zero-crossing routing */
  path: string;
  labelPos?: { x: number; y: number };
}

export interface UnificationStep {
  step: number;
  source: string;
  constraint: string;
  detail: string;
}

export interface TypedHoleCandidate {
  id: string;
  code: string;
  typeSignature: string;
  isValid: boolean;
  evalResult?: string;
  ghcError?: string;
  explanation: string;
  /** Unambiguous runnable expression for GHCi verification */
  ghciCode: string;
}

export interface TypedHolePuzzle {
  id: string;
  title: string;
  conceptTag: string;
  relatedTypeclass?: TypeclassNodeId;
  /** Expression split around the interactive `_` hole */
  exprBefore: string;
  exprAfter: string;
  /** Whether the hole itself is wrapped in parens visually, e.g. `(_)` */
  holeDisplay: string;
  fullTemplate: string;
  inferredHoleType: string;
  ghcHoleDiagnostic: string;
  unificationSteps: UnificationStep[];
  candidates: TypedHoleCandidate[];
  defaultGhciTypeQuery: string;
}

/** Node box dimensions in the 860x440 SVG diagram */
export const GRAPH_VIEWBOX = {
  width: 860,
  height: 440,
  nodeWidth: 110,
  nodeHeight: 44,
} as const;

export const typeclassClusters: TypeclassCluster[] = [
  {
    id: 'value-algebra',
    labelZh: '值比较与代数',
    labelEn: 'Value & Algebra',
    x: 20,
    y: 26,
    width: 156,
    height: 382,
  },
  {
    id: 'container-effect',
    labelZh: '容器与效应脊柱',
    labelEn: 'Container & Effect Spine',
    x: 196,
    y: 26,
    width: 334,
    height: 382,
  },
  {
    id: 'traversal-dual',
    labelZh: '遍历与双参数',
    labelEn: 'Traversal & Dual-Param',
    x: 550,
    y: 26,
    width: 290,
    height: 222,
  },
  {
    id: 'generalised-morphism',
    labelZh: '广义态射',
    labelEn: 'Generalised Morphisms',
    x: 550,
    y: 270,
    width: 290,
    height: 138,
  },
];

export const typeclassNodes: TypeclassNode[] = [
  {
    id: 'Eq',
    cluster: 'value-algebra',
    x: 98,
    y: 88,
    kind: '* -> Constraint',
    kindShort: '*',
    module: 'Data.Eq / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Eq.html',
    chapterId: 3,
    chapterLabel: '第 03 章 · 类型与类型类',
    superclasses: [],
    subclasses: ['Ord'],
    intuition: '定义值之间的等价关系，让任意支持比较的类型都能安全使用 (==) 与 (/=) 判断相等。',
    minimalDefinition: '{-# MINIMAL (==) | (/=) #-}',
    coreSignature: `class Eq a where
  (==) :: a -> a -> Bool
  (/=) :: a -> a -> Bool`,
    laws: [
      {
        name: '自反性 (Reflexivity)',
        equation: 'x == x == True',
        explanation: '任何值必须与自身相等（IEEE 754 浮点数 NaN 属于著名硬件特例）。',
      },
      {
        name: '对称性 (Symmetry)',
        equation: 'x == y == y == x',
        explanation: '等价判断与左右操作数顺序无关。',
      },
      {
        name: '传递性 (Transitivity)',
        equation: 'x == y && y == z  ==>  x == z',
        explanation: '相等关系可跨中间值传递，确保等价类划分良定义。',
      },
      {
        name: '否定一致 (Negation)',
        equation: 'x /= y == not (x == y)',
        explanation: '不等号必须严格是等号的布尔取反，二者只需实现其一即可自动互推。',
      },
    ],
    instances: [
      {
        typeName: 'Int / Integer / Char / Bool',
        behavior: '直接按数值或构造子标签进行结构相等比较。',
        example: '42 == 42  -- True',
      },
      {
        typeName: 'Maybe a',
        behavior: '要求 Eq a；Nothing == Nothing 为 True，Just x == Just y 递归比较内部值。',
        example: 'Just 3 == Just 3  -- True',
      },
      {
        typeName: '[a]',
        behavior: '要求 Eq a；逐元素依次比较，长度与每项都相等才返回 True。',
        example: '[1,2] == [1,2,3]  -- False',
      },
      {
        typeName: 'Either a b',
        behavior: '要求 (Eq a, Eq b)；同侧构造子比较内部值，Left 与 Right 永不相等。',
        example: 'Right "ok" == Right "ok"  -- True',
      },
    ],
    ghciExample: '[Just 1 == Just 1, Nothing == Just 1, [1,2] /= [1,3]]',
  },
  {
    id: 'Ord',
    cluster: 'value-algebra',
    x: 98,
    y: 178,
    kind: '* -> Constraint',
    kindShort: '*',
    module: 'Data.Ord / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Ord.html',
    chapterId: 3,
    chapterLabel: '第 03 章 · 类型与类型类',
    superclasses: ['Eq'],
    subclasses: [],
    intuition: '在等价关系之上建立全序（Total Order），通过 Ordering 三值结果支撑排序、二分查找与有序集合。',
    minimalDefinition: '{-# MINIMAL compare | (<=) #-}',
    coreSignature: `class Eq a => Ord a where
  compare              :: a -> a -> Ordering  -- LT | EQ | GT
  (<), (<=), (>), (>=) :: a -> a -> Bool
  max, min             :: a -> a -> a`,
    laws: [
      {
        name: '反对称性 (Antisymmetry)',
        equation: 'x <= y && y <= x  ==>  x == y',
        explanation: '若两值互不大于对方，则它们在 Eq 意义下必然相等。',
      },
      {
        name: '传递性 (Transitivity)',
        equation: 'x <= y && y <= z  ==>  x <= z',
        explanation: '序关系可沿链传递，保证 sort 与 Data.Map 等结构行为确定。',
      },
      {
        name: '完全性 (Totality)',
        equation: 'x <= y || y <= x == True',
        explanation: '任意两个值之间都必须能比出大小或相等（全序而非偏序）。',
      },
      {
        name: '与 Eq 一致 (Consistency)',
        equation: '(compare x y == EQ) == (x == y)',
        explanation: 'compare 返回 EQ 当且仅当超类 Eq 的 (==) 返回 True。',
      },
    ],
    instances: [
      {
        typeName: 'Bool / Int / Char',
        behavior: 'Bool 中 False < True；数值与字符按自然序排列。',
        example: 'compare False True  -- LT',
      },
      {
        typeName: '[a] / String',
        behavior: '按字典序逐位比较，较短前缀排在前面。',
        example: '"apple" < "banana"  -- True',
      },
      {
        typeName: 'Maybe a',
        behavior: 'Nothing 严格小于任意 Just x，两个 Just 则比较内部值。',
        example: 'Nothing < Just 0  -- True',
      },
      {
        typeName: '(a, b)',
        behavior: '先比较第一分量，相等时再比较第二分量（利用 Ordering 的 Monoid 结合）。',
        example: '(1, "b") < (2, "a")  -- True',
      },
    ],
    ghciExample: '(compare 3 5, max (Just 2) Nothing, min "haskell" "erlang")',
  },
  {
    id: 'Semigroup',
    cluster: 'value-algebra',
    x: 98,
    y: 282,
    kind: '* -> Constraint',
    kindShort: '*',
    module: 'Data.Semigroup / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Semigroup.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: [],
    subclasses: ['Monoid'],
    intuition: '为类型配备满足结合律的二元合并操作 (<>)，无需强求“空元素”即可进行可拆分、可并行的规约。',
    minimalDefinition: '{-# MINIMAL (<>) | sconcat #-}',
    coreSignature: `class Semigroup a where
  (<>)    :: a -> a -> a
  sconcat :: NonEmpty a -> a
  stimes  :: Integral b => b -> a -> a`,
    laws: [
      {
        name: '结合律 (Associativity)',
        equation: '(x <> y) <> z == x <> (y <> z)',
        explanation: '括号如何分组不影响最终合并结果，支持树状并行归约与分块流式聚合。',
      },
    ],
    instances: [
      {
        typeName: '[a]',
        behavior: '(<>) 即列表拼接 (++)。',
        example: '"Hello, " <> "Haskell"  -- "Hello, Haskell"',
      },
      {
        typeName: 'NonEmpty a',
        behavior: '非空列表天然支持结合拼接，但不存在空列表，因此是 Semigroup 而非 Monoid。',
        example: '(1 :| [2]) <> (3 :| [])  -- 1 :| [2,3]',
      },
      {
        typeName: 'Sum a / Product a',
        behavior: '用 newtype 区分数值的加法半群与乘法半群。',
        example: 'Sum 3 <> Sum 4  -- Sum {getSum = 7}',
      },
      {
        typeName: 'a -> b',
        behavior: '要求 Semigroup b；对同一输入分别求值后用 (<>) 逐点合并输出。',
        example: '((++ "!") <> reverse) "hi"  -- "hi!ih"',
      },
    ],
    ghciExample: '([1,2] <> [3,4], Just "a" <> Just "b")',
  },
  {
    id: 'Monoid',
    cluster: 'value-algebra',
    x: 98,
    y: 372,
    kind: '* -> Constraint',
    kindShort: '*',
    module: 'Data.Monoid / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Monoid.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: ['Semigroup'],
    subclasses: [],
    intuition: '在 Semigroup 的结合运算上补齐“单位元 mempty”，使空集合折叠与增量累积拥有天然起点。',
    minimalDefinition: '{-# MINIMAL mempty #-}',
    coreSignature: `class Semigroup a => Monoid a where
  mempty  :: a
  mappend :: a -> a -> a  -- 默认等于 (<>)
  mconcat :: [a] -> a     -- 默认 foldr (<>) mempty`,
    laws: [
      {
        name: '左单位元 (Left Identity)',
        equation: 'mempty <> x == x',
        explanation: '在左侧与单位元合并必须完全保持 x 不变。',
      },
      {
        name: '右单位元 (Right Identity)',
        equation: 'x <> mempty == x',
        explanation: '在右侧与单位元合并也必须完全保持 x 不变。',
      },
      {
        name: '结合律与 mconcat 一致',
        equation: 'mconcat == foldr (<>) mempty',
        explanation: '继承 Semigroup 结合律，且批量合并 mconcat 语义与右折叠一致。',
      },
    ],
    instances: [
      {
        typeName: '[a]',
        behavior: '单位元为 []，合并为 (++)；mconcat 等价于 concat。',
        example: 'mconcat ["a", "", "bc"]  -- "abc"',
      },
      {
        typeName: 'Sum / Product / Any / All',
        behavior: '单位元分别为 Sum 0、Product 1、Any False、All True。',
        example: 'mconcat [Sum 2, Sum 5, mempty]  -- Sum 7',
      },
      {
        typeName: 'Ordering',
        behavior: '单位元为 EQ，EQ <> x = x，非 EQ 保持左侧结果；极适合写多字段比较器。',
        example: 'EQ <> LT <> GT  -- LT',
      },
      {
        typeName: 'Maybe a',
        behavior: '只要 a 是 Semigroup，Maybe a 就通过 Nothing 补全单位元而成为 Monoid。',
        example: 'Nothing <> Just "ok"  -- Just "ok"',
      },
    ],
    ghciExample: 'mconcat ["Func", "tional", " ", "Haskell"]',
  },
  {
    id: 'Functor',
    cluster: 'container-effect',
    x: 278,
    y: 88,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Data.Functor / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Functor.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: [],
    subclasses: ['Applicative', 'Traversable'],
    companions: ['Bifunctor'],
    intuition: '“可在不破坏外部结构的前提下，把纯函数 (a -> b) 提升到上下文 f 中逐值变换”的统一接口。',
    minimalDefinition: '{-# MINIMAL fmap #-}',
    coreSignature: `class Functor f where
  fmap  :: (a -> b) -> f a -> f b
  (<$)  :: a -> f b -> f a
(<$>) :: Functor f => (a -> b) -> f a -> f b`,
    laws: [
      {
        name: '单位律 (Identity)',
        equation: 'fmap id == id',
        explanation: '映射恒等函数不得改动容器的形状、元素个数或排列顺序。',
      },
      {
        name: '组合律 (Composition)',
        equation: 'fmap (f . g) == fmap f . fmap g',
        explanation: '先复合函数再映射一次，等价于连续映射两次，为编译器循环融合提供数学保证。',
      },
    ],
    instances: [
      {
        typeName: 'Maybe',
        behavior: '对 Just x 应用函数，遇到 Nothing 原样保留。',
        example: 'fmap (*10) (Just 3)  -- Just 30',
      },
      {
        typeName: '[]',
        behavior: 'fmap 即标准列表函数 map，逐元素变换且保持长度不变。',
        example: '(+1) <$> [1, 2, 3]  -- [2, 3, 4]',
      },
      {
        typeName: 'Either e',
        behavior: '固定左侧错误类型 e，仅对 Right x 执行函数，Left e 透传不变。',
        example: 'fmap show (Right 42)  -- Right "42"',
      },
      {
        typeName: '(->) r',
        behavior: 'fmap = (.)！把函数 g 映射到“读取环境 r 的函数”上，即对输出做后置复合。',
        example: 'fmap (*2) (+3) 10  -- 26',
      },
      {
        typeName: 'IO',
        behavior: '对 IO 动作将来产出的结果值做纯变换，不引入额外副作用。',
        example: 'fmap length getLine  -- IO Int',
      },
    ],
    ghciExample: '(fmap (*2) (Just 21), (+1) <$> [1,2,3], fmap show (Right 7 :: Either String Int))',
  },
  {
    id: 'Applicative',
    cluster: 'container-effect',
    x: 278,
    y: 224,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Control.Applicative / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Applicative.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: ['Functor'],
    subclasses: ['Alternative', 'Monad'],
    intuition: '把任意多元纯函数提升到多个**相互独立**的上下文中组合计算，结构在运行前即可静态确定。',
    minimalDefinition: '{-# MINIMAL pure, ((<*>) | liftA2) #-}',
    coreSignature: `class Functor f => Applicative f where
  pure   :: a -> f a
  (<*>)  :: f (a -> b) -> f a -> f b
  liftA2 :: (a -> b -> c) -> f a -> f b -> f c
  (*>)   :: f a -> f b -> f b`,
    laws: [
      {
        name: '单位律 (Identity)',
        equation: 'pure id <*> v == v',
        explanation: '用上下文内的恒等函数作用在 v 上，结果与 v 完全一致。',
      },
      {
        name: '组合律 (Composition)',
        equation: 'pure (.) <*> u <*> v <*> w == u <*> (v <*> w)',
        explanation: '嵌套的上下文函数应用满足结合律，保证计算组合顺序一致。',
      },
      {
        name: '同态律 (Homomorphism)',
        equation: 'pure f <*> pure x == pure (f x)',
        explanation: '先注入再应用等价于先应用再注入，说明 pure 本身不带任何额外效应。',
      },
      {
        name: '交换律 (Interchange)',
        equation: 'u <*> pure y == pure ($ y) <*> u',
        explanation: '将纯参数 y 喂给上下文函数 u，等价于把“应用到 y”这个纯动作作用在 u 上。',
      },
    ],
    instances: [
      {
        typeName: 'Maybe',
        behavior: '所有参数都为 Just 时应用函数，任一为 Nothing 则整体返回 Nothing。',
        example: '(+) <$> Just 3 <*> Just 4  -- Just 7',
      },
      {
        typeName: '[]',
        behavior: '对函数列表与参数列表做笛卡尔积组合（所有可能配对）。',
        example: '[(*2), (+10)] <*> [1, 2]  -- [2, 4, 11, 12]',
      },
      {
        typeName: 'Either e',
        behavior: '按从左到右的顺序遇到首个 Left 即短路（若要聚合全部错误可用 Validation）。',
        example: '(,) <$> Right 1 <*> Right "a"  -- Right (1,"a")',
      },
      {
        typeName: '(->) r',
        behavior: 'pure = const；(<*>) 将同一份只读环境 r 同时分发给两个函数并合并结果。',
        example: '((+) <$> (*2) <*> (+10)) 5  -- 25',
      },
      {
        typeName: 'IO',
        behavior: '按顺序执行多个 IO 动作并将它们的返回值传给纯函数组合。',
        example: '(++) <$> getLine <*> getLine  -- IO String',
      },
    ],
    ghciExample: '((+) <$> Just 3 <*> Just 4, [(*2), (+10)] <*> [1, 2, 3])',
  },
  {
    id: 'Alternative',
    cluster: 'container-effect',
    x: 452,
    y: 224,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Control.Applicative',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Applicative.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: ['Applicative'],
    subclasses: [],
    intuition: '“Applicative 维度上的 Monoid”：用 empty 表示失败/零分支，用 (<|>) 表示备选回退或分支并集。',
    minimalDefinition: '{-# MINIMAL empty, (<|>) #-}',
    coreSignature: `class Applicative f => Alternative f where
  empty :: f a
  (<|>) :: f a -> f a -> f a
  some  :: f a -> f [a]  -- 1 次或多次
  many  :: f a -> f [a]  -- 0 次或多次`,
    laws: [
      {
        name: '左单位律 (Left Identity)',
        equation: 'empty <|> x == x',
        explanation: '左侧失败分支与 x 选择合并时，透明回退到 x。',
      },
      {
        name: '右单位律 (Right Identity)',
        equation: 'x <|> empty == x',
        explanation: '右侧失败分支不影响已有的成功计算 x。',
      },
      {
        name: '结合律 (Associativity)',
        equation: '(x <|> y) <|> z == x <|> (y <|> z)',
        explanation: '多路备选方案的串联不依赖括号分组方式。',
      },
    ],
    instances: [
      {
        typeName: 'Maybe',
        behavior: 'empty = Nothing；(<|>) 返回从左到右第一个非 Nothing 的 Just 值。',
        example: 'Nothing <|> Just 7 <|> Just 9  -- Just 7',
      },
      {
        typeName: '[]',
        behavior: 'empty = []；(<|>) 即列表拼接 (++)，表达非确定性分支的并集。',
        example: '[1, 2] <|> [3, 4]  -- [1, 2, 3, 4]',
      },
      {
        typeName: 'Parser (Parsec / ReadP)',
        behavior: 'empty 表示解析失败，(<|>) 尝试备选语法分支，many/some 实现正则 * 与 +。',
        example: 'many digit  -- 解析 0 或多个数字字符',
      },
    ],
    ghciExample: 'import Control.Applicative\n(Nothing <|> Just 42 <|> Just 99, [1,2] <|> [3,4])',
  },
  {
    id: 'Monad',
    cluster: 'container-effect',
    x: 278,
    y: 366,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Control.Monad / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Monad.html',
    chapterId: 12,
    chapterLabel: '第 12 章 · 来看看几种 Monad',
    superclasses: ['Applicative'],
    subclasses: ['MonadFail'],
    companions: ['Arrow'],
    intuition: '支持“值依赖控制流”的顺序计算抽象：通过 (>>=) 让下一步计算的上下文结构动态取决于前一步解包出的值。',
    minimalDefinition: '{-# MINIMAL (>>=) #-}',
    coreSignature: `class Applicative m => Monad m where
  (>>=)  :: m a -> (a -> m b) -> m b
  (>>)   :: m a -> m b -> m b
  return :: a -> m a  -- 现代 GHC 中默认等于 pure`,
    laws: [
      {
        name: '左单位元 (Left Identity)',
        equation: 'return a >>= k == k a',
        explanation: '把纯值包装进 Monad 后再喂给 k，等价于直接把值传给 k。',
      },
      {
        name: '右单位元 (Right Identity)',
        equation: 'm >>= return == m',
        explanation: '取出值又原样用 return 包装回去，不得改变原有计算上下文。',
      },
      {
        name: '结合律 (Associativity)',
        equation: '(m >>= k) >>= h == m >>= (\\x -> k x >>= h)',
        explanation: '串联的 bind 链可自由重分组，保证 do 块可任意拆分提取为子函数而不改语义。',
      },
    ],
    instances: [
      {
        typeName: 'Maybe',
        behavior: '遇 Nothing 立即短路终止，Just x 解包传给下一步，免去层层判空。',
        example: 'Just 6 >>= (\\x -> if even x then Just (div x 2) else Nothing)',
      },
      {
        typeName: 'Either e',
        behavior: '与 Maybe 类似但携带详细错误值 Left e，适合多阶段业务校验管道。',
        example: 'Right 10 >>= (\\x -> Right (x + 5))  -- Right 15',
      },
      {
        typeName: '[]',
        behavior: 'm >>= f = concatMap f m，表达非确定性搜索与列表推导的底层语义。',
        example: '[1,2] >>= (\\x -> [x, -x])  -- [1,-1,2,-2]',
      },
      {
        typeName: 'IO',
        behavior: '严格按先后次序串联与外部世界交互的动作，同时维持语言整体引用透明。',
        example: 'getLine >>= putStrLn',
      },
      {
        typeName: '(->) r (Reader)',
        behavior: '自动把同一只读环境 r 贯穿传递给链上的每一步计算。',
        example: '(do a <- (*2); b <- (+10); pure (a + b)) 3  -- 19',
      },
    ],
    ghciExample: 'Just 8 >>= (\\x -> if even x then Just (div x 2) else Nothing)',
  },
  {
    id: 'MonadFail',
    cluster: 'container-effect',
    x: 452,
    y: 366,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Control.Monad.Fail',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Monad-Fail.html',
    chapterId: 12,
    chapterLabel: '第 12 章 · 来看看几种 Monad',
    superclasses: ['Monad'],
    subclasses: [],
    intuition: '自 GHC 8.8 起独立出的“可失败模式匹配”协议，明确区分哪些 Monad 能在 do 块模式匹配失败时安全收尾。',
    minimalDefinition: '{-# MINIMAL fail #-}',
    coreSignature: `class Monad m => MonadFail m where
  fail :: String -> m a`,
    laws: [
      {
        name: '左零元 (Left Zero)',
        equation: 'fail s >>= f == fail s',
        explanation: '一旦通过 fail 触发失败，后续经由 (>>=) 衔接的所有步骤都必须被短路忽略。',
      },
    ],
    instances: [
      {
        typeName: 'Maybe',
        behavior: 'fail _ = Nothing；在 Maybe 的 do 块中写 Just x <- expr 失败时安静返回 Nothing。',
        example: 'do { (x:_) <- Just ""; pure x }  -- Nothing',
      },
      {
        typeName: '[]',
        behavior: 'fail _ = []；模式不匹配的分支自动从非确定性结果集中剪枝丢弃。',
        example: 'do { (x:_) <- ["a", "", "bc"]; pure x }  -- "ab"',
      },
      {
        typeName: 'IO',
        behavior: 'fail msg = ioError (userError msg)，在 IO 中抛出受控异常。',
        example: 'fail "invalid config" :: IO ()',
      },
      {
        typeName: '注意：Either e 不是实例！',
        behavior: '无法从任意 String 构造多态错误类型 e，因此在 Either 的 do 块里写不可靠模式匹配会在编译期报错。',
      },
    ],
    ghciExample: 'do { (x:_) <- ["hi", "", "ok"]; pure x }',
  },
  {
    id: 'Bifunctor',
    cluster: 'traversal-dual',
    x: 620,
    y: 88,
    kind: '(* -> * -> *) -> Constraint',
    kindShort: '* -> * -> *',
    module: 'Data.Bifunctor',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Bifunctor.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: [],
    subclasses: [],
    companions: ['Functor'],
    intuition: '双类型参数的“协变函子”：能够同时或分别对二元容器的左、右两个类型槽位执行纯函数映射。',
    minimalDefinition: '{-# MINIMAL bimap | first, second #-}',
    coreSignature: `class Bifunctor p where
  bimap  :: (a -> b) -> (c -> d) -> p a c -> p b d
  first  :: (a -> b) -> p a c -> p b c
  second :: (b -> c) -> p a b -> p a c`,
    laws: [
      {
        name: '双参数单位律 (Identity)',
        equation: 'bimap id id == id',
        explanation: '对左右槽位均映射恒等函数，必须保持原数据结构不变。',
      },
      {
        name: '拆分一致 (Decomposition)',
        equation: 'bimap f g == first f . second g == second g . first f',
        explanation: '同时映射两个参数等价于先后分别映射，且左右互不干扰。',
      },
      {
        name: '组合律 (Composition)',
        equation: 'bimap (f . g) (h . i) == bimap f h . bimap g i',
        explanation: '两个维度各自满足函子组合律，可安全融合多次遍历。',
      },
    ],
    instances: [
      {
        typeName: '(,) (二元组)',
        behavior: 'first 改写 fst、second 改写 snd、bimap 同时变换二元组两项。',
        example: 'bimap (+1) show (3, True)  -- (4, "True")',
      },
      {
        typeName: 'Either',
        behavior: 'first 专门转换左侧错误类型 Left，second 等价于 Functor 的 fmap 转换 Right。',
        example: 'first ("Err: " ++) (Left "404")  -- Left "Err: 404"',
      },
      {
        typeName: 'Const',
        behavior: '只映射第一个实际存储的值，忽略第二个幽灵类型参数。',
        example: 'bimap (+1) not (Const 5)  -- Const 6',
      },
    ],
    ghciExample: 'import Data.Bifunctor\nbimap (+10) show (5, True)',
  },
  {
    id: 'Foldable',
    cluster: 'traversal-dual',
    x: 772,
    y: 88,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Data.Foldable / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Foldable.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: [],
    subclasses: ['Traversable'],
    intuition: '“可被逐元素压扁为单一汇总值”的数据结构抽象，将列表上的 foldr/foldl\'/sum/length 泛化到树、Maybe、Map 等容器。',
    minimalDefinition: '{-# MINIMAL foldMap | foldr #-}',
    coreSignature: `class Foldable t where
  foldMap :: Monoid m => (a -> m) -> t a -> m
  foldr   :: (a -> b -> b) -> b -> t a -> b
  foldl'  :: (b -> a -> b) -> b -> t a -> b
  toList  :: t a -> [a]
  length  :: t a -> Int`,
    laws: [
      {
        name: 'foldMap 与 foldr 互推一致',
        equation: 'foldMap f == foldr (mappend . f) mempty',
        explanation: '通过 Monoid 合并与通过右折叠汇总必须产出完全一致的遍历顺序与结果。',
      },
      {
        name: '列表化等价 (toList)',
        equation: 'foldMap f == foldMap f . toList',
        explanation: '任何 Foldable 结构的折叠结果都等价于先按序摊平为列表再折叠。',
      },
      {
        name: '与 Functor 兼容',
        equation: 'foldMap f . fmap g == foldMap (f . g)',
        explanation: '当 t 同时是 Functor 时，先 fmap 再折叠必须等价于把映射融合进 foldMap。',
      },
    ],
    instances: [
      {
        typeName: '[]',
        behavior: '最经典的线性容器，支持惰性右折叠 foldr 与 O(1) 空间严格左折叠 foldl\'。',
        example: 'foldMap show [1, 2, 3]  -- "123"',
      },
      {
        typeName: 'Maybe',
        behavior: '视作 0 或 1 个元素的微型容器：Nothing 折叠得 mempty，Just x 得 f x。',
        example: 'sum (Just 42)  -- 42; length Nothing  -- 0',
      },
      {
        typeName: 'Either e / (,) e',
        behavior: '仅折叠最后一个类型参数！注意 length (100, 200) == 1，初学者常被此惊艳。',
        example: 'sum (100, 200)  -- 200',
      },
      {
        typeName: 'Data.Tree / Data.Map k',
        behavior: '按固定遍历序（前序或键序）对树或映射中的所有值执行统一折叠。',
        example: 'toList (Just 7)  -- [7]',
      },
    ],
    ghciExample: '(foldMap show [1,2,3], sum (Just 42), length ("ignored", 99))',
  },
  {
    id: 'Traversable',
    cluster: 'traversal-dual',
    x: 696,
    y: 198,
    kind: '(* -> *) -> Constraint',
    kindShort: '* -> *',
    module: 'Data.Traversable / Prelude',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Data-Traversable.html',
    chapterId: 11,
    chapterLabel: '第 11 章 · Functors、Applicative 与 Monoids',
    superclasses: ['Functor', 'Foldable'],
    subclasses: [],
    intuition: '“在保持容器形状的前提下，带着 Applicative 效应遍历每个元素，并把内外两层上下文优雅翻转 (t (f a) -> f (t a))”。',
    minimalDefinition: '{-# MINIMAL traverse | sequenceA #-}',
    coreSignature: `class (Functor t, Foldable t) => Traversable t where
  traverse  :: Applicative f => (a -> f b) -> t a -> f (t b)
  sequenceA :: Applicative f => t (f a) -> f (t a)
  mapM      :: Monad m => (a -> m b) -> t a -> m (t b)
  sequence  :: Monad m => t (m a) -> m (t a)`,
    laws: [
      {
        name: '自然性 (Naturality)',
        equation: 't . traverse f == traverse (t . f)',
        explanation: '对任意保持 pure 与 (<*>) 的 Applicative 同态 t，在遍历外转换效应等价于在内部转换。',
      },
      {
        name: '单位律 (Identity)',
        equation: 'traverse Identity == Identity',
        explanation: '使用无副作用的 Identity 上下文遍历，必须完整保留原容器结构与全部元素。',
      },
      {
        name: '组合律 (Composition)',
        equation: 'traverse (Compose . fmap g . f) == Compose . fmap (traverse g) . traverse f',
        explanation: '两次带效应的遍历可以融合为在复合 Applicative 中的单次遍历。',
      },
    ],
    instances: [
      {
        typeName: '[]',
        behavior: 'sequenceA [Just 1, Just 2] 得 Just [1,2]；只要含一个 Nothing 即整体返回 Nothing。',
        example: 'traverse (\\x -> if x > 0 then Just x else Nothing) [1,2,3]',
      },
      {
        typeName: 'Maybe',
        behavior: '将 Maybe (f a) 翻转为 f (Maybe a)，Nothing 对应 pure Nothing。',
        example: 'sequenceA (Just [1, 2])  -- [Just 1, Just 2]',
      },
      {
        typeName: 'Either e / (,) e',
        behavior: '保留左侧值不变，将右侧携带的 Applicative 效应提升到最外层。',
        example: 'sequenceA ("tag", Just 5)  -- Just ("tag", 5)',
      },
    ],
    ghciExample: '(sequenceA [Just 1, Just 2, Just 3], sequenceA [Just 1, Nothing])',
  },
  {
    id: 'Category',
    cluster: 'generalised-morphism',
    x: 620,
    y: 356,
    kind: '(k -> k -> *) -> Constraint',
    kindShort: 'k -> k -> *',
    module: 'Control.Category',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Category.html',
    chapterId: 6,
    chapterLabel: '第 06 章 · 高阶函数',
    superclasses: [],
    subclasses: ['Arrow'],
    intuition: '将“恒等态射 id 与可结合的复合 (.)”从普通纯函数 (->) 抽象到任意双参数态射（如 Kleisli、Lens、电路）。',
    minimalDefinition: '{-# MINIMAL id, (.) #-}',
    coreSignature: `class Category cat where
  id  :: cat a a
  (.) :: cat b c -> cat a b -> cat a c
(>>>) :: Category cat => cat a b -> cat b c -> cat a c`,
    laws: [
      {
        name: '右单位律 (Right Identity)',
        equation: 'f . id == f',
        explanation: '在输入端先经过恒等态射再执行 f，等价于直接执行 f。',
      },
      {
        name: '左单位律 (Left Identity)',
        equation: 'id . f == f',
        explanation: '在输出端接上恒等态射，不改变态射 f 的行为。',
      },
      {
        name: '结合律 (Associativity)',
        equation: 'f . (g . h) == (f . g) . h',
        explanation: '态射串联管道无论先组合前半段还是后半段，语义完全相同。',
      },
    ],
    instances: [
      {
        typeName: '(->) (纯函数)',
        behavior: '就是 Prelude 中的 id 与函数复合 (.)，(>>>) 提供自左向右的数据流书写风格。',
        example: '((+1) >>> (*2) >>> show) 4  -- "10"',
      },
      {
        typeName: 'Kleisli m',
        behavior: '包装 a -> m b 的单子函数；id = Kleisli return，复合即 Kleisli 鱼运算符 (<=<)。',
        example: 'runKleisli (Kleisli Just >>> Kleisli (Just . (*2))) 5',
      },
      {
        typeName: 'Cokleisli w',
        behavior: '对偶于 Kleisli，态射形态为 w a -> b，服务于 Comonad 语境计算。',
      },
    ],
    ghciExample: 'import Control.Category ((>>>))\n((+1) >>> (*3) >>> show) 6',
  },
  {
    id: 'Arrow',
    cluster: 'generalised-morphism',
    x: 772,
    y: 356,
    kind: '(* -> * -> *) -> Constraint',
    kindShort: '* -> * -> *',
    module: 'Control.Arrow',
    hackageUrl: 'https://hackage.haskell.org/package/base/docs/Control-Arrow.html',
    chapterId: 13,
    chapterLabel: '第 13 章 · 再来看看更多 Monad',
    superclasses: ['Category'],
    subclasses: [],
    companions: ['Monad'],
    intuition: '把“输入到输出的计算管道”抽象为可分叉 (&&&)、可并行分轨 (***) 的静态数据流网络，能力介于 Applicative 与 Monad 之间。',
    minimalDefinition: '{-# MINIMAL arr, (first | (***)) #-}',
    coreSignature: `class Category a => Arrow a where
  arr    :: (b -> c) -> a b c
  first  :: a b c -> a (b, d) (c, d)
  second :: a b c -> a (d, b) (d, c)
  (***)  :: a b c -> a b' c' -> a (b, b') (c, c')
  (&&&)  :: a b c -> a b c'  -> a b (c, c')`,
    laws: [
      {
        name: '保持恒等 (Identity)',
        equation: 'arr id == id',
        explanation: '将纯恒等函数提升为 Arrow 必须得到范畴的单位态射 id。',
      },
      {
        name: '保持组合 (Composition)',
        equation: 'arr (f >>> g) == arr f >>> arr g',
        explanation: '纯函数先复合再提升，等价于先分别提升为 Arrow 再串联。',
      },
      {
        name: '乘积提升 (Extension)',
        equation: 'first (arr f) == arr (first f)',
        explanation: '把纯函数提升后再限定作用于元组首项，等价于在纯函数层先限定再提升。',
      },
      {
        name: '通道交换 (Exchange)',
        equation: 'first f >>> arr (id *** g) == arr (id *** g) >>> first f',
        explanation: '作用于元组不同轨道的独立计算可以自由交换顺序，互不干扰。',
      },
    ],
    instances: [
      {
        typeName: '(->) (纯函数)',
        behavior: '极其常用的元组分叉工具：(f &&& g) x = (f x, g x)，(f *** g) (x, y) = (f x, g y)。',
        example: '(show &&& (*2)) 7  -- ("7", 14)',
      },
      {
        typeName: 'Kleisli m',
        behavior: '任意 Monad m 都可通过 Kleisli m 自动成为 Arrow，展示 Monad 比基础 Arrow 更具动态性。',
        example: 'runKleisli (Kleisli Just &&& Kleisli (Just . (*2))) 4',
      },
      {
        typeName: 'SF (Yampa FRP)',
        behavior: '函数式响应式编程中的信号函数（Signal Function），天然避免动态切换导致的时间泄漏。',
      },
    ],
    ghciExample: 'import Control.Arrow ((&&&), (***))\n((show &&& (*2)) 7, ((+1) *** reverse) (9, "abc"))',
  },
];

export const typeclassNodeMap: Record<TypeclassNodeId, TypeclassNode> = typeclassNodes.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<TypeclassNodeId, TypeclassNode>,
);

/**
 * Clean zero-crossing hairline edges in 860x440 coordinate space.
 * Node boxes are 110x44 (halfW = 55, halfH = 22).
 */
export const typeclassEdges: TypeclassEdge[] = [
  // Cluster 1: Value & Algebra
  {
    id: 'eq-ord',
    from: 'Eq',
    to: 'Ord',
    relation: 'superclass',
    path: 'M 98 110 L 98 152',
  },
  {
    id: 'semigroup-monoid',
    from: 'Semigroup',
    to: 'Monoid',
    relation: 'superclass',
    path: 'M 98 304 L 98 346',
  },

  // Cluster 2: Container & Effect Spine
  {
    id: 'functor-applicative',
    from: 'Functor',
    to: 'Applicative',
    relation: 'superclass',
    path: 'M 278 110 L 278 198',
  },
  {
    id: 'applicative-alternative',
    from: 'Applicative',
    to: 'Alternative',
    relation: 'superclass',
    path: 'M 333 224 L 393 224',
  },
  {
    id: 'applicative-monad',
    from: 'Applicative',
    to: 'Monad',
    relation: 'superclass',
    path: 'M 278 246 L 278 340',
  },
  {
    id: 'monad-monadfail',
    from: 'Monad',
    to: 'MonadFail',
    relation: 'superclass',
    path: 'M 333 366 L 393 366',
  },

  // Cluster 3: Traversal & Dual-Param
  {
    id: 'functor-bifunctor',
    from: 'Functor',
    to: 'Bifunctor',
    relation: 'conceptual',
    label: '双参数扩展',
    path: 'M 333 88 L 561 88',
    labelPos: { x: 447, y: 80 },
  },
  {
    id: 'functor-traversable',
    from: 'Functor',
    to: 'Traversable',
    relation: 'superclass',
    path: 'M 333 102 C 446 128, 534 166, 637 192',
  },
  {
    id: 'foldable-traversable',
    from: 'Foldable',
    to: 'Traversable',
    relation: 'superclass',
    path: 'M 772 110 C 772 146, 738 156, 718 173',
  },

  // Cluster 4: Generalised Morphisms
  {
    id: 'category-arrow',
    from: 'Category',
    to: 'Arrow',
    relation: 'superclass',
    path: 'M 675 356 L 713 356',
  },
  {
    id: 'monad-arrow',
    from: 'Monad',
    to: 'Arrow',
    relation: 'conceptual',
    label: 'Kleisli m',
    path: 'M 278 388 L 278 424 Q 278 430 286 430 L 764 430 Q 772 430 772 422 L 772 382',
    labelPos: { x: 525, y: 424 },
  },
];

/**
 * 8 interactive Typed Holes (`_`) & Hindley-Milner type unification puzzles
 * inspired by GHC Typed Holes and Helsinki MOOC Lecture 3.
 */
export const typedHolePuzzles: TypedHolePuzzle[] = [
  {
    id: 'hole-fmap-maybe',
    title: 'Functor 映射空洞',
    conceptTag: 'Functor · fmap',
    relatedTypeclass: 'Functor',
    exprBefore: 'fmap ',
    exprAfter: ' (Just 3) :: Maybe String',
    holeDisplay: '_',
    fullTemplate: 'fmap _ (Just 3) :: Maybe String',
    inferredHoleType: 'Int -> String',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> String
• In the first argument of ‘fmap’, namely ‘_’
  In the expression: fmap _ (Just (3 :: Int)) :: Maybe String`,
    unificationSteps: [
      {
        step: 1,
        source: 'fmap',
        constraint: 'Functor f => (a -> b) -> f a -> f b',
        detail: '先查阅 fmap 的最一般多态类型，空洞位于第一参数位置 (a -> b)。',
      },
      {
        step: 2,
        source: 'Just 3',
        constraint: 'f ~ Maybe,  a ~ Int',
        detail: '第二参数是 Just 3（字面量默认按 Int 实例化），将容器构造子 f 锁死为 Maybe，输入类型 a 锁死为 Int。',
      },
      {
        step: 3,
        source: ':: Maybe String',
        constraint: 'f b ~ Maybe String  ⇒  b ~ String',
        detail: '外层类型标注要求结果为 Maybe String，与 f b 统一后解出输出类型 b ~ String。',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: Int -> String',
        detail: '把 a ~ Int 与 b ~ String 代回 (a -> b)，Hindley-Milner 推导出空洞精确类型为 Int -> String。',
      },
    ],
    candidates: [
      {
        id: 'show',
        code: 'show',
        typeSignature: 'Show a => a -> String',
        isValid: true,
        evalResult: 'Just "3"',
        explanation: 'show 在 a ~ Int 且 Show Int 实例存在时特化为 Int -> String，与空洞类型完全统一！',
        ghciCode: 'fmap show (Just (3 :: Int)) :: Maybe String',
      },
      {
        id: 'replicate-star',
        code: '(\\x -> replicate x \'*\')',
        typeSignature: 'Int -> String',
        isValid: true,
        evalResult: 'Just "***"',
        explanation: 'replicate :: Int -> a -> [a] 固定字符 \'*\' 后类型为 Int -> [Char]（即 Int -> String），完美匹配。',
        ghciCode: 'fmap (\\x -> replicate x \'*\') (Just (3 :: Int)) :: Maybe String',
      },
      {
        id: 'plus-one-wrong',
        code: '(+ 1)',
        typeSignature: 'Num a => a -> a',
        isValid: false,
        ghcError: `Couldn't match type ‘Int’ with ‘[Char]’
  Expected: Int -> String
    Actual: Int -> Int`,
        explanation: '(+ 1) 接受 Int 后仍返回 Int，无法满足外层标注期望的 Maybe String 容器结果。',
        ghciCode: ':t (+ 1)',
      },
    ],
    defaultGhciTypeQuery: ':t fmap show (Just (3 :: Int))',
  },
  {
    id: 'hole-foldr',
    title: '右折叠步进函数空洞',
    conceptTag: 'Foldable · foldr',
    relatedTypeclass: 'Foldable',
    exprBefore: 'foldr ',
    exprAfter: ' 0 [1, 2, 3, 4] :: Int',
    holeDisplay: '_',
    fullTemplate: 'foldr _ 0 [1, 2, 3, 4] :: Int',
    inferredHoleType: 'Int -> Int -> Int',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> Int -> Int
• In the first argument of ‘foldr’, namely ‘_’
  In the expression: foldr _ 0 ([1, 2, 3, 4] :: [Int]) :: Int`,
    unificationSteps: [
      {
        step: 1,
        source: 'foldr',
        constraint: 'Foldable t => (a -> b -> b) -> b -> t a -> b',
        detail: 'foldr 期望第一参数为“当前元素 a -> 右侧累加结果 b -> 新结果 b”。',
      },
      {
        step: 2,
        source: '0 与 :: Int',
        constraint: 'b ~ Int',
        detail: '初始值 0 与整体结果标注 :: Int 将累加器类型 b 统一为 Int。',
      },
      {
        step: 3,
        source: '[1, 2, 3, 4]',
        constraint: 't ~ [],  a ~ Int',
        detail: '列表字面量将容器 t 统一为 []，在整数列表中元素类型 a 统一为 Int。',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: Int -> Int -> Int',
        detail: '代入 (a -> b -> b) 得到 _ :: Int -> Int -> Int。',
      },
    ],
    candidates: [
      {
        id: 'plus',
        code: '(+)',
        typeSignature: 'Num a => a -> a -> a',
        isValid: true,
        evalResult: '10',
        explanation: '右结合展开为 1 + (2 + (3 + (4 + 0))) = 10，类型实例化为 Int -> Int -> Int。',
        ghciCode: 'foldr (+) 0 ([1, 2, 3, 4] :: [Int])',
      },
      {
        id: 'minus',
        code: '(-)',
        typeSignature: 'Num a => a -> a -> a',
        isValid: true,
        evalResult: '-2',
        explanation: '右折叠按 1 - (2 - (3 - (4 - 0))) = -2 求值，留意它与 foldl (-) 的 -10 截然不同！',
        ghciCode: 'foldr (-) 0 ([1, 2, 3, 4] :: [Int])',
      },
      {
        id: 'const',
        code: 'const',
        typeSignature: 'a -> b -> a',
        isValid: true,
        evalResult: '1',
        explanation: 'const 忽略第二个累加参数直接返回首元素 1，借助惰性求值甚至能安全作用于无限列表！',
        ghciCode: 'foldr const 0 ([1, 2, 3, 4] :: [Int])',
      },
      {
        id: 'even-wrong',
        code: 'even',
        typeSignature: 'Integral a => a -> Bool',
        isValid: false,
        ghcError: `Couldn't match expected type ‘Int -> Int’
            with actual type ‘Bool’
  Expected: Int -> Int -> Int
    Actual: Int -> Bool`,
        explanation: 'even 只吃 1 个参数并返回 Bool，既不接受第二个累加参数，返回值也不是 Int。',
        ghciCode: ':t even',
      },
    ],
    defaultGhciTypeQuery: ':t foldr (+) 0 ([1, 2, 3, 4] :: [Int])',
  },
  {
    id: 'hole-monad-bind',
    title: 'Monad 绑定 Kleisli 函数空洞',
    conceptTag: 'Monad · (>>=)',
    relatedTypeclass: 'Monad',
    exprBefore: 'Just 6 >>= ',
    exprAfter: ' :: Maybe Int',
    holeDisplay: '_',
    fullTemplate: 'Just 6 >>= _ :: Maybe Int',
    inferredHoleType: 'Int -> Maybe Int',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> Maybe Int
• In the second argument of ‘(>>=)’, namely ‘_’
  In the expression: Just (6 :: Int) >>= _ :: Maybe Int`,
    unificationSteps: [
      {
        step: 1,
        source: '(>>=)',
        constraint: 'Monad m => m a -> (a -> m b) -> m b',
        detail: 'bind 运算符接收一个带上下文的值 m a 和一个返回新上下文的 Kleisli 函数 (a -> m b)。',
      },
      {
        step: 2,
        source: 'Just 6',
        constraint: 'm ~ Maybe,  a ~ Int',
        detail: '左操作数确定单子上下文 m 为 Maybe，内部值类型 a 为 Int。',
      },
      {
        step: 3,
        source: ':: Maybe Int',
        constraint: 'm b ~ Maybe Int  ⇒  b ~ Int',
        detail: '返回类型标注要求 m b 为 Maybe Int，由此解出 b ~ Int。',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: Int -> Maybe Int',
        detail: '空洞必须吃进纯整数 Int，并产出包装好的 Maybe Int（不能只返回裸 Int）。',
      },
    ],
    candidates: [
      {
        id: 'safe-half',
        code: '(\\x -> if even x then Just (div x 2) else Nothing)',
        typeSignature: 'Int -> Maybe Int',
        isValid: true,
        evalResult: 'Just 3',
        explanation: '根据解包出的值 x 动态决定返回 Just 还是短路为 Nothing——这正是 Monad 相对 Applicative 的核心能力。',
        ghciCode: 'Just (6 :: Int) >>= (\\x -> if even x then Just (div x 2) else Nothing)',
      },
      {
        id: 'just-double',
        code: '(Just . (* 2))',
        typeSignature: 'Int -> Maybe Int',
        isValid: true,
        evalResult: 'Just 12',
        explanation: '(* 2) :: Int -> Int 与 Just :: Int -> Maybe Int 复合后，恰好构成 Int -> Maybe Int。',
        ghciCode: 'Just (6 :: Int) >>= (Just . (* 2))',
      },
      {
        id: 'pure-double-wrong',
        code: '(* 2)',
        typeSignature: 'Num a => a -> a',
        isValid: false,
        ghcError: `Couldn't match expected type ‘Maybe Int’
            with actual type ‘Int’
  Expected: Int -> Maybe Int
    Actual: Int -> Int`,
        explanation: '初学者高频误区：(* 2) 返回裸 Int 而非 Maybe Int。纯函数提升应使用 fmap / (<$>)，而非 (>>=)。',
        ghciCode: ':t (* 2)',
      },
    ],
    defaultGhciTypeQuery: ':t Just (6 :: Int) >>= (Just . (* 2))',
  },
  {
    id: 'hole-applicative',
    title: 'Applicative 提升二元函数空洞',
    conceptTag: 'Applicative · <$> / <*>',
    relatedTypeclass: 'Applicative',
    exprBefore: '',
    exprAfter: ' <$> Just 3 <*> Just 4 :: Maybe Int',
    holeDisplay: '(_)',
    fullTemplate: '(_) <$> Just 3 <*> Just 4 :: Maybe Int',
    inferredHoleType: 'Int -> Int -> Int',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> Int -> Int
• In the first argument of ‘(<$>)’, namely ‘_’
  In the first argument of ‘(<*>)’, namely ‘(_) <$> Just (3 :: Int)’`,
    unificationSteps: [
      {
        step: 1,
        source: '左结合剖析',
        constraint: '((_) <$> Just 3) <*> Just 4',
        detail: '(<$>) 与 (<*>) 均为 infixl 4（同优先级左结合），所以先计算左侧 (<$>) 再向右 (<*>)。',
      },
      {
        step: 2,
        source: '(<$>) 与 Just 3',
        constraint: '_ :: Int -> r,   (_) <$> Just 3 :: Maybe r',
        detail: '将空洞映射到 Just 3 内部，产出包装在 Maybe 中的中间结果 Maybe r。',
      },
      {
        step: 3,
        source: '(<*>) 与 Just 4',
        constraint: 'r ~ (Int -> c),   结果 :: Maybe c',
        detail: '(<*>) 要求左侧 Maybe r 内部必须装着一个函数，故柯里化展开 r ~ (Int -> c)。',
      },
      {
        step: 4,
        source: ':: Maybe Int',
        constraint: 'c ~ Int  ⇒  _ :: Int -> Int -> Int',
        detail: '结合最终返回 Maybe Int 解出 c ~ Int，从而推出空洞为二元整数函数 Int -> Int -> Int。',
      },
    ],
    candidates: [
      {
        id: 'app-plus',
        code: '(+)',
        typeSignature: 'Num a => a -> a -> a',
        isValid: true,
        evalResult: 'Just 7',
        explanation: '先得 Just (+ 3)，再应用到 Just 4 产出 Just 7，这就是经典 Applicative 风格。',
        ghciCode: '(+) <$> Just (3 :: Int) <*> Just 4',
      },
      {
        id: 'app-mul',
        code: '(*)',
        typeSignature: 'Num a => a -> a -> a',
        isValid: true,
        evalResult: 'Just 12',
        explanation: '(*) 满足 Int -> Int -> Int，依次喂入两个 Maybe 中的整数得到 Just 12。',
        ghciCode: '(*) <$> Just (3 :: Int) <*> Just 4',
      },
      {
        id: 'app-max',
        code: 'max',
        typeSignature: 'Ord a => a -> a -> a',
        isValid: true,
        evalResult: 'Just 4',
        explanation: 'max 在 Ord Int 下特化为 Int -> Int -> Int，取两值较大者返回 Just 4。',
        ghciCode: 'max <$> Just (3 :: Int) <*> Just 4',
      },
      {
        id: 'app-negate-wrong',
        code: 'negate',
        typeSignature: 'Num a => a -> a',
        isValid: false,
        ghcError: `Couldn't match expected type ‘Int -> Int’
            with actual type ‘Int’
  Expected: Int -> Int -> Int
    Actual: Int -> Int`,
        explanation: 'negate 是一元函数，negate <$> Just 3 已变成 Maybe Int（不再是函数），无法继续接 <*> Just 4！',
        ghciCode: ':t negate',
      },
    ],
    defaultGhciTypeQuery: ':t (+) <$> Just (3 :: Int) <*> Just 4',
  },
  {
    id: 'hole-zipwith',
    title: '异构列表拉链合并空洞',
    conceptTag: '高阶函数 · zipWith',
    exprBefore: 'zipWith ',
    exprAfter: ' [1, 2, 3] ["a", "b", "c"] :: [(Int, String)]',
    holeDisplay: '_',
    fullTemplate: 'zipWith _ [1, 2, 3] ["a", "b", "c"] :: [(Int, String)]',
    inferredHoleType: 'Int -> String -> (Int, String)',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> String -> (Int, String)
• In the first argument of ‘zipWith’, namely ‘_’
  In the expression: zipWith _ [1, 2, 3] ["a", "b", "c"] :: [(Int, String)]`,
    unificationSteps: [
      {
        step: 1,
        source: 'zipWith',
        constraint: '(a -> b -> c) -> [a] -> [b] -> [c]',
        detail: 'zipWith 逐位取出两个列表的元素 a 和 b，交由合并函数产出目标元素 c。',
      },
      {
        step: 2,
        source: '[1, 2, 3] 与 ["a","b","c"]',
        constraint: 'a ~ Int,  b ~ String',
        detail: '两个输入列表分别约束第一参数为数值（随结果统一为 Int）、第二参数为 String。',
      },
      {
        step: 3,
        source: ':: [(Int, String)]',
        constraint: '[c] ~ [(Int, String)]  ⇒  c ~ (Int, String)',
        detail: '目标列表元素为二元组 (Int, String)，彻底锁死输出类型 c。',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: Int -> String -> (Int, String)',
        detail: '空洞需要一个把 Int 和 String 组装为二元组 (Int, String) 的函数。',
      },
    ],
    candidates: [
      {
        id: 'tuple-ctor',
        code: '(,)',
        typeSignature: 'a -> b -> (a, b)',
        isValid: true,
        evalResult: '[(1,"a"),(2,"b"),(3,"c")]',
        explanation: '二元组构造子 (,) 本身就是纯函数！标准库中 zip 的定义其实就是 zip = zipWith (,)。',
        ghciCode: 'zipWith (,) ([1, 2, 3] :: [Int]) ["a", "b", "c"]',
      },
      {
        id: 'custom-pair',
        code: '(\\n s -> (n * 10, s ++ "!"))',
        typeSignature: 'Int -> String -> (Int, String)',
        isValid: true,
        evalResult: '[(10,"a!"),(20,"b!"),(30,"c!")]',
        explanation: '参数与返回类型与空洞逐位对应，并在配对的同时完成数值缩放与文本修饰。',
        ghciCode: 'zipWith (\\n s -> (n * 10, s ++ "!")) ([1, 2, 3] :: [Int]) ["a", "b", "c"]',
      },
      {
        id: 'flip-tuple-wrong',
        code: '(flip (,))',
        typeSignature: 'a -> b -> (b, a)',
        isValid: false,
        ghcError: `Couldn't match type ‘[Char]’ with ‘Int’
  Expected: Int -> String -> (Int, String)
    Actual: Int -> String -> (String, Int)`,
        explanation: 'flip (,) 把二元组左右分量颠倒成了 (String, Int)，与期望的 (Int, String) 发生类型错位。',
        ghciCode: ':t flip (,)',
      },
    ],
    defaultGhciTypeQuery: ':t zipWith (,) ([1, 2, 3] :: [Int]) ["a", "b", "c"]',
  },
  {
    id: 'hole-filter',
    title: '谓词过滤空洞',
    conceptTag: '高阶函数 · filter',
    exprBefore: 'filter ',
    exprAfter: ' [1..10] :: [Int]',
    holeDisplay: '_',
    fullTemplate: 'filter _ [1..10] :: [Int]',
    inferredHoleType: 'Int -> Bool',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> Bool
• In the first argument of ‘filter’, namely ‘_’
  In the expression: filter _ [1..10] :: [Int]`,
    unificationSteps: [
      {
        step: 1,
        source: 'filter',
        constraint: '(a -> Bool) -> [a] -> [a]',
        detail: 'filter 的第一参数是布尔谓词 (a -> Bool)，且输入与输出列表共享同一元素类型 a。',
      },
      {
        step: 2,
        source: ':: [Int]',
        constraint: '[a] ~ [Int]  ⇒  a ~ Int',
        detail: '结果类型 [Int] 反向统一了类型变量 a ~ Int，并同时将 [1..10] 特化为 [Int]。',
      },
      {
        step: 3,
        source: '合并解',
        constraint: '_ :: Int -> Bool',
        detail: '代入谓词位置得到 _ :: Int -> Bool。',
      },
    ],
    candidates: [
      {
        id: 'filter-even',
        code: 'even',
        typeSignature: 'Integral a => a -> Bool',
        isValid: true,
        evalResult: '[2,4,6,8,10]',
        explanation: 'even 在 Integral Int 实例下特化为 Int -> Bool，精准保留所有偶数。',
        ghciCode: 'filter even ([1..10] :: [Int])',
      },
      {
        id: 'filter-gt5',
        code: '(> 5)',
        typeSignature: '(Ord a, Num a) => a -> Bool',
        isValid: true,
        evalResult: '[6,7,8,9,10]',
        explanation: '运算符切片 (> 5) 等价于 (\\x -> x > 5)，满足 Int -> Bool 谓词契约。',
        ghciCode: 'filter (> 5) ([1..10] :: [Int])',
      },
      {
        id: 'filter-odd',
        code: 'odd',
        typeSignature: 'Integral a => a -> Bool',
        isValid: true,
        evalResult: '[1,3,5,7,9]',
        explanation: 'odd 同样满足 Int -> Bool，筛出区间内全部奇数。',
        ghciCode: 'filter odd ([1..10] :: [Int])',
      },
      {
        id: 'filter-mul2-wrong',
        code: '(* 2)',
        typeSignature: 'Num a => a -> a',
        isValid: false,
        ghcError: `Couldn't match type ‘Int’ with ‘Bool’
  Expected: Int -> Bool
    Actual: Int -> Int`,
        explanation: 'filter 只做筛选（要求 Bool），不负责元素变形；若要将每项乘 2 请改用 map。',
        ghciCode: ':t (* 2)',
      },
    ],
    defaultGhciTypeQuery: ':t filter even ([1..10] :: [Int])',
  },
  {
    id: 'hole-foldmap',
    title: 'Foldable + Monoid 联合空洞',
    conceptTag: 'Foldable · Monoid · foldMap',
    relatedTypeclass: 'Monoid',
    exprBefore: 'foldMap ',
    exprAfter: ' [1, 2, 3] :: String',
    holeDisplay: '_',
    fullTemplate: 'foldMap _ [1, 2, 3] :: String',
    inferredHoleType: 'Int -> String',
    ghcHoleDiagnostic: `• Found hole: _ :: Int -> String
• In the first argument of ‘foldMap’, namely ‘_’
  In the expression: foldMap _ ([1, 2, 3] :: [Int]) :: String`,
    unificationSteps: [
      {
        step: 1,
        source: 'foldMap',
        constraint: '(Foldable t, Monoid m) => (a -> m) -> t a -> m',
        detail: 'foldMap 先把每个元素映射为某个幺半群 m，再用 (<>) 与 mempty 合并整个容器。',
      },
      {
        step: 2,
        source: ':: String',
        constraint: 'm ~ String  (验证 Monoid [Char] 成立)',
        detail: '外部类型标注确定目标幺半群 m 为 String（单位元 ""，合并运算 (++)）。',
      },
      {
        step: 3,
        source: '[1, 2, 3]',
        constraint: 't ~ [],  a ~ Int',
        detail: '验证 Foldable [] 实例成立，并将列表元素类型 a 实例化为 Int。',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: Int -> String',
        detail: '代入 (a -> m) 即得空洞必须把 Int 编码为 String。',
      },
    ],
    candidates: [
      {
        id: 'fm-show',
        code: 'show',
        typeSignature: 'Show a => a -> String',
        isValid: true,
        evalResult: '"123"',
        explanation: '将 1, 2, 3 分别转为 "1", "2", "3"，再由 String 的 Monoid 实例拼接成 "123"。',
        ghciCode: 'foldMap show ([1, 2, 3] :: [Int])',
      },
      {
        id: 'fm-spaced',
        code: '(\\x -> show x ++ " ")',
        typeSignature: 'Int -> String',
        isValid: true,
        evalResult: '"1 2 3 "',
        explanation: '每项映射成带空格的字符串片段，经由 foldMap 一次遍历完成映射与拼接。',
        ghciCode: 'foldMap (\\x -> show x ++ " ") ([1, 2, 3] :: [Int])',
      },
      {
        id: 'fm-sum-wrong',
        code: 'Sum',
        typeSignature: 'a -> Sum a',
        isValid: false,
        ghcError: `Couldn't match expected type ‘[Char]’
            with actual type ‘Sum Int’
  Expected: Int -> String
    Actual: Int -> Sum Int`,
        explanation: '虽然 Sum Int 也是合法 Monoid，但外层标注要求返回 String，类型无法统一！',
        ghciCode: ':t foldMap Sum ([1, 2, 3] :: [Int])',
      },
    ],
    defaultGhciTypeQuery: ':t foldMap show ([1, 2, 3] :: [Int])',
  },
  {
    id: 'hole-either',
    title: '多态自由变量空洞',
    conceptTag: 'Either · 多态推导',
    relatedTypeclass: 'Bifunctor',
    exprBefore: 'either ',
    exprAfter: ' show (Right 42) :: String',
    holeDisplay: '_',
    fullTemplate: 'either _ show (Right 42) :: String',
    inferredHoleType: 'e -> String',
    ghcHoleDiagnostic: `• Found hole: _ :: e -> String
  Where: ‘e’ is an ambiguous/free type variable (unconstrained by Right 42)
• In the first argument of ‘either’, namely ‘_’`,
    unificationSteps: [
      {
        step: 1,
        source: 'either',
        constraint: '(a -> c) -> (b -> c) -> Either a b -> c',
        detail: 'either 要求分别提供处理 Left a 和 Right b 的两个分支函数，且二者返回相同类型 c。',
      },
      {
        step: 2,
        source: 'show 与 Right 42',
        constraint: 'b ~ Int,  c ~ String',
        detail: '右支值 Right 42 给出 b ~ Int，配合右支函数 show :: Int -> String 确定最终返回类型 c ~ String。',
      },
      {
        step: 3,
        source: '检查左支变量 a',
        constraint: 'a 保持多态（记作 e）',
        detail: '因为输入值 Right 42 从未提及左侧具体类型，类型变量 e 保持完全自由！',
      },
      {
        step: 4,
        source: '合并解',
        constraint: '_ :: e -> String',
        detail: '只要能接受某种类型 e 并返回 String（或顺带反向约束 e），均可合法填入该空洞！',
      },
    ],
    candidates: [
      {
        id: 'either-const',
        code: '(const "error")',
        typeSignature: 'e -> String',
        isValid: true,
        evalResult: '"42"',
        explanation: 'const "error" 对任意左支类型 e 都成立！因实际输入为 Right 42，运行走右支返回 "42"。',
        ghciCode: 'either (const "error") show (Right (42 :: Int) :: Either String Int)',
      },
      {
        id: 'either-id',
        code: 'id',
        typeSignature: 'a -> a  (统一为 e ~ String)',
        isValid: true,
        evalResult: '"42"',
        explanation: '填入 id 会把原本自由的左支类型变量 e 反向统一为 String（即输入特化为 Either String Int），合法且求值结果为 "42"！',
        ghciCode: 'either id show (Right (42 :: Int))',
      },
      {
        id: 'either-length-wrong',
        code: 'length',
        typeSignature: 'Foldable t => t a -> Int',
        isValid: false,
        ghcError: `Couldn't match type ‘Int’ with ‘[Char]’
  Expected: e -> String
    Actual: [x] -> Int`,
        explanation: 'either 强制左右两支返回同一类型 c；右支 show 返回 String，而 length 返回 Int，无法合并。',
        ghciCode: ':t length',
      },
    ],
    defaultGhciTypeQuery: ':t either id show (Right (42 :: Int))',
  },
];
