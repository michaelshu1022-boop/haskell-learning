import type { Chapter } from '../../types/haskell';

export const ch11: Chapter = {
  id: 11,
  slug: 'functors-applicatives-monoids',
  partNumber: '第 11 章',
  lyahTitle: 'Functors, Applicative Functors and Monoids',
  title: 'Functors、Applicative Functors 与 Monoids',
  subtitle: '函子二定律、函数函子、应用函子 (<*>)、newtype 与半群/幺半群代数',
  stage: 'abstractions',
  stageLabel: '第三阶段 · 类型抽象与代数结构',
  difficulty: '核心难点',
  readingMinutes: 26,
  summary:
    '真正踏入 Haskell 类型抽象的核心殿堂：从“可映射盒子”跃升为“计算上下文”视角，看懂 IO 与函数类型 ((->) r) 为什么都是 Functor，并用反例体会 Functor 二定律的刚性约束；进而掌握 Applicative（pure、<*>、liftA2、sequenceA）如何将多元纯函数提升到独立上下文中；分辨 type、newtype 与 data 的底层差异；最后建立现代 GHC 9.x 中 Semigroup (<>) → Monoid → Foldable 的统一归约世界观。',
  epigraph: {
    quote: '在函数式编程中，抽象并非凭空造词，而是识别不同数据结构背后完全同构的运算律。',
    source: '《Haskell 趣学指南》第十一章导读',
  },
  learningGoals: [
    '理解 IO 与函数类型 ((->) r) 作为 Functor 的深层含义（对函数而言，fmap 就是函数组合 (.)）',
    '熟记 Functor 两条代数定律（单位律与组合律），并能构造破坏定律的“伪 Functor”反例',
    '掌握 Applicative（pure、<*>、<$>、liftA2、sequenceA）的多参上下文提升能力，分辨列表笛卡尔积与 ZipList 逐位对齐',
    '精确区分 type（别名）、newtype（零运行时开销、单构造子单字段、惰性匹配）与 data（完整代数类型）',
    '掌握现代 base（GHC 8.4+）中 Semigroup (<>) 作为 Monoid 超类的规则，熟练运用 Sum/Product/Any/All/Ordering/First/Last 与 Foldable.foldMap 折叠自定义树',
  ],
  relatedReduction: 'monad-desugar',
  relatedLab: 'monad',
  hackageRefs: [
    'typeclass-functor',
    'typeclass-applicative',
    'typeclass-semigroup',
    'typeclass-monoid',
    'foldable-foldr',
    'prelude-compose',
  ],
  sections: [
    {
      id: 'ch11-functor-advanced',
      heading: 'Functor 进阶：IO、函数函子 ((->) r) 与函子二定律',
      lead: '把 Functor 仅仅当成“装东西的容器”会限制想象力；更准确的直觉是：Functor 代表任何一种“计算语境（Computational Context）”。',
      content: [
        '在第八章中，我们认识了 Maybe、[] 与 Either e 这些直观的 Functor 实例。然而到了第十一章，《Haskell 趣学指南》给出了两个打破“盒子直觉”的重量级成员：IO 与函数类型 ((->) r)。对于 IO a 而言，它并非内存里装着一个现成的值，而是一段“将来与外部世界交互后会产出一个 a”的动作配方；对其执行 fmap f action，相当于在动作末尾无缝接上一道纯函数加工工序，因此 fmap reverse getLine 无需冗长的 do 块就能直接把读入的一行文字反转。',
        '更令人拍案叫绝的是函数类型构造子 ((->) r)（它的 Kind 同样是 * -> *，把输入类型 r 固定后，等待填补输出类型 a）。把 f 替换成 ((->) r) 代入 fmap :: (a -> b) -> f a -> f b，签名瞬间变成 (a -> b) -> (r -> a) -> (r -> b)——这不正是函数组合运算符 (.) 吗！也就是说，对一个接收环境 r 的延迟计算 g 来说，fmap f g 就是 f . g：先把输入喂给 g，再把结果送进 f。',
        '但是，光让 fmap 的类型签名通过 GHC 检查远远不够。为了保证库作者与编译器都能安全地信任每一个 Functor，任何合法实例都必须遵守两条代数定律：第一条是单位律（Identity）fmap id == id，要求用恒等函数映射不能暗中改动容器结构；第二条是组合律（Composition）fmap (f . g) == fmap f . fmap g，要求“先组合函数再映射一次”必须等价于“连续映射两次”。',
        '书中经典的反例是带计数器的“伪 Maybe”：data CMaybe a = CNothing | CJust Int a。如果有人在 fmap 中自作聪明地写成 fmap f (CJust counter x) = CJust (counter + 1) (f x)，它完全能通过编译，却同时破坏了两条定律——fmap id (CJust 0 "haha") 变成了 CJust 1 "haha"，不再等于原值！一旦存在这种违背定律的实例，重构代码时合并两次 fmap 就会引入诡异的逻辑漂移。',
      ],
      imperativeContrast: {
        title: '遍历变换 vs 语境提升（Lifting）',
        imperativeLabel: '命令式 / 面向对象视角',
        imperative: `// 每种容器/异步/函数各自发明一套转换 API：
const list2 = list.map(f);
const opt2  = opt !== null ? f(opt) : null;
const prom2 = promise.then(f);
const fn2   = (r) => f(g(r));`,
        haskell: `-- 统一收敛为同一个 Functor 接口 fmap（中缀写作 <$>）：
fmap f list
fmap f maybeVal
fmap f ioAction
fmap f g          -- 等价于 f . g`,
        insight:
          '无论是列表批量映射、可空值安全变换、异步/IO 后处理，还是函数复合管道，在数学上都是同一件事：把纯函数 (a -> b) 提升（lift）进上下文 f 中得到 (f a -> f b)。',
      },
      derivation: {
        title: '推导：为什么 ((->) r) 的 fmap 就是 (.)？',
        steps: [
          {
            expression: 'fmap :: Functor f => (a -> b) -> f a -> f b',
            note: '从 Functor 类型类的通用签名出发。',
          },
          {
            expression: '令 f = ((->) r)，则 f a 即为 (r -> a)，f b 即为 (r -> b)',
            note: '将一元类型构造子 ((->) r) 代入 f。',
          },
          {
            expression: 'fmap :: (a -> b) -> (r -> a) -> (r -> b)',
            note: '展开后与 (.) :: (b -> c) -> (a -> b) -> a -> c 完全同构（仅类型变量名不同）。',
          },
          {
            expression: '((*3) <$> (+100)) 1  ==>  ((*3) . (+100)) 1  ==>  3 * (1 + 100)  ==>  303',
            note: '先执行 (+100) 得 101，再由 (*3) 映射得 303。',
          },
        ],
      },
      keyPoints: [
        '(<$>) 是 fmap 的中缀版本（定义在 Data.Functor，Prelude 默认导出），右结合优先级 4',
        '可将 fmap :: (a -> b) -> (f a -> f b) 理解为“函数提升器（Lifting）”：输入纯函数，返回操作上下文的增强函数',
        'Functor 二定律并非 GHC 强制检查的语法约束，而是所有泛型抽象与融合优化赖以成立的契约',
      ],
      pitfall: {
        title: '直觉陷阱：二元类型构造子（如 Either 与 (->)）只能固定左参数',
        body: 'Functor 要求类型构造子的 Kind 为 * -> *。因此 Either 本身（Kind 为 * -> * -> *）不是 Functor，只有部分应用了左参数后的 Either e 才是 Functor，fmap 只会作用于 Right 中的值而跳过 Left；同理，对二元组 (a, b) 做 fmap 时，它实际上是 ((,) a) 的实例，只会变换第二个元素 b 而保持第一个元素 a 不变。',
        wrongCode: '-- 期望同时把二元组左右两项翻倍：\nfmap (*2) (10, 20)  -- 误以为会得到 (20, 40)',
        rightCode: '-- ((,) a) 的 Functor 实例只映射第二分量：\nfmap (*2) (10, 20)  -- 实际结果: (10, 40)',
      },
      code: {
        id: 'ch11-functor-fn-laws',
        title: '函数函子 ((->) r) 与 Functor 二定律检验',
        description: '验证 fmap id == id、组合律 fmap (f . g) == fmap f . fmap g，并直接把 (<$>) 用在函数与二元组上。',
        code: `let f = (*3)
    g = (+100)
    lawId = fmap id (Just 42) == id (Just 42)
    lawComp = fmap (f . g) [1,2,3] == (fmap f . fmap g) [1,2,3]
    fnMapped = (f <$> g) 1
    tupleMapped = fmap (*2) ("score", 21)
in (lawId, lawComp, fnMapped, tupleMapped)`,
        typeQuery: '(<$>)',
        expectedOutput: '(True,True,303,("score",42))',
      },
      extraCodes: [
        {
          id: 'ch11-cmaybe-counterexample',
          title: '反例构造：CMaybe 伪函子如何违背单位律',
          description: '亲眼看到在 fmap 中偷偷递增计数器如何导致 fmap id /= id。',
          code: `data CMaybe a = CNothing | CJust Int a
let badFmap _ CNothing = CNothing
    badFmap f (CJust c x) = CJust (c + 1) (f x)
    v = CJust 0 "haha"
in (v, badFmap id v)`,
          typeQuery: 'fmap',
          expectedOutput: '(CJust 0 "haha",CJust 1 "haha")',
        },
      ],
    },
    {
      id: 'ch11-applicative',
      heading: 'Applicative Functor：跨上下文的多元函数应用',
      lead: '当一个二元函数被 fmap 映射进第一个上下文后，得到的函数本身也被“关进盒子里”了——这就是 Applicative 登场的时刻。',
      content: [
        '试着思考 fmap (*) (Just 3) 的类型：由于 (*) :: Int -> Int -> Int 是柯里化的，映射后我们得到的是 Just (*3) :: Maybe (Int -> Int)——一个装着函数的盒子！此时若想把它作用到第二个盒子 Just 5 上，普通 Functor 束手无策，因为 fmap 只接收裸露在外的普通函数 (a -> b)，无法直接把盒子里的函数套在盒子里的参数上。',
        'Control.Applicative 中的 Applicative 类型类优雅地填补了这一空白。它以 Functor 为超类，定义了两个核心原语：pure :: a -> f a 负责把任意纯值放入最小、无额外副作用的默认上下文（如 Just x 或 [x]）；(<*>) :: f (a -> b) -> f a -> f b（常读作 "apply" 或 "ap"）负责拆开左侧的函数上下文与右侧的值上下文，应用后再合并语境。',
        '结合 (<$>) 与 (<*>)，我们可以写出酷似普通函数调用的 Applicative 风格：f <$> x <*> y <*> z。无论三元函数还是五元函数，只要它们依赖的上下文彼此独立，都可以这样流畅提升。现代 GHC（base 4.10+）还将 liftA2 :: (a -> b -> c) -> f a -> f b -> f c 纳入了 Applicative 类型类方法，有时比 f <$> x <*> y 更高效。',
        '不同类型对 (<*>) 的语义诠释各有千秋：在 Maybe 中，只要任一参数为 Nothing 就立刻短路返回 Nothing；在列表 [] 中，(<*>) 代表非确定性组合，会计算函数列表与参数列表的笛卡尔积 [f x | f <- fs, x <- xs]；在函数 ((->) r) 中，(f <*> g) r = f r (g r)，会把同一份输入 r 同时分发给两条支路再汇总！而如果你希望两个列表按位置“拉链式”逐一配对（zipWith），则可以改用 Control.Applicative.ZipList 包装器，其 pure x = ZipList (repeat x) 借助无限流保证与任意长度列表对齐。',
        '最后，利用 Applicative 还能写出极具实用价值的 sequenceA :: Applicative f => [f a] -> f [a]，它能把“一组带上下文的值”翻转为“上下文里的一组值”——例如把 [Just 3, Just 2, Just 1] 收集为 Just [3,2,1]，或把 [(+3), (+2), (+1)] 翻转为接收一个数同时返回三个结果列表的函数！',
      ],
      embedReduction: 'monad-desugar',
      imperativeContrast: {
        title: '表单多字段独立校验：手写空值判断 vs Applicative 提升',
        imperativeLabel: '命令式空值防御',
        imperative: `function buildUser(mName, mAge, mRole) {
  if (mName == null || mAge == null || mRole == null) {
    return null;
  }
  return { name: mName, age: mAge, role: mRole };
}`,
        haskell: `-- 直接将纯构造子 User 提升到 Maybe 上下文：
buildUser :: Maybe String -> Maybe Int -> Maybe String -> Maybe User
buildUser mName mAge mRole = User <$> mName <*> mAge <*> mRole`,
        insight:
          'Applicative 让你只写一次纯粹的业务构造逻辑，而把“缺失即短路”“全排列组合”“共享只读参数”等上下文规则完全交给类型类实例自动编排。',
      },
      derivation: {
        title: '逐步归约：(+) <$> Just 3 <*> Just 5 与函数 Applicative',
        steps: [
          {
            expression: '(+) <$> Just 3 <*> Just 5',
            note: '(<$>) 与 (<*>) 均为左结合、优先级 4，故从左向右分组。',
          },
          {
            expression: '(fmap (+) (Just 3)) <*> Just 5',
            note: '(<$>) 就是 fmap 的中缀别名。',
          },
          {
            expression: 'Just (3 +) <*> Just 5',
            note: '二元函数 (+) 部分应用 3 后得到被 Just 包裹的一元函数 (3 +)。',
          },
          {
            expression: 'Just ((3 +) 5)  ==>  Just 8',
            note: '(<*>) 将盒内函数作用到盒内值 5，若任意一侧为 Nothing 则直接返回 Nothing。',
          },
          {
            expression: '((+) <$> (+3) <*> (*100)) 5  ==>  (5 + 3) + (5 * 100)  ==>  508',
            note: '在 ((->) r) 上下文中，参数 5 被同时分发给 (+3) 与 (*100)，再由 (+) 合并。',
          },
        ],
      },
      keyPoints: [
        'Applicative 四定律：单位律 pure id <*> v == v；组合律 pure (.) <*> u <*> v <*> w == u <*> (v <*> w)；同态律 pure f <*> pure x == pure (f x)；交换律 u <*> pure y == pure ($ y) <*> u',
        'liftA2 (:) x xs 能直观表达“在上下文中把头部元素拼接到尾部列表”，是实现 sequenceA 的基石',
        '列表默认 Applicative 做笛卡尔积，ZipList 做逐位配对；二者的存在也直接引出了 newtype 包装器需求',
      ],
      pitfall: {
        title: '易错点：混淆 (<*>) 的“独立上下文”与 Monad 的“动态依赖上下文”',
        body: '在 Applicative 表达式 f <$> a <*> b 中，计算 b 时无法看到 a 解包出来的具体值——上下文的“结构骨架”在运行前就已经静态确定。正因如此，Applicative 既能支持并行/批处理优化（如 Haxl 并发拉取），也意味着凡是“根据前一步结果决定下一步走向”的逻辑都必须升级到第十二章的 Monad (>>=)。',
        wrongCode: '-- Applicative 无法表达“如果前一步的值大于 0 才继续，否则返回 Nothing”\n-- 因为 (<*>) 右侧是一个固定好的 f a，而非 (a -> f b)',
        rightCode: '-- 独立多参组合用 Applicative，依赖前值的条件分支用 Monad (>>=)：\n(+) <$> Just 3 <*> Just 5\nJust 3 >>= (\\x -> if x > 0 then Just (x + 5) else Nothing)',
      },
      code: {
        id: 'ch11-applicative-showcase',
        title: 'Applicative 三大场景：Maybe、List 笛卡尔积与函数分发',
        description: '一并体验 Maybe 提升、List 全组合、liftA2，以及函数 ((->) r) 的 Applicative 分发计算。',
        code: `let maybeSum = (+) <$> Just 3 <*> Just 5
    maybeFail = (+) <$> Just 3 <*> Nothing
    listCart = [(*2), (+10)] <*> [1, 2, 3]
    listLift = liftA2 (*) [2, 5] [8, 10]
    fnAp = ((+) <$> (+3) <*> (*100)) 5
in (maybeSum, maybeFail, listCart, listLift, fnAp)`,
        typeQuery: 'liftA2',
        expectedOutput: '(Just 8,Nothing,[2,4,6,11,12,13],[16,20,40,50],508)',
      },
      extraCodes: [
        {
          id: 'ch11-sequencea-ziplist',
          title: '手写 sequenceA 与 ZipList 逐位对齐对比',
          description: '用 foldr (liftA2 (:)) (pure []) 实现 sequenceA，并对比列表笛卡尔积与 ZipList 逐位相加。',
          code: `let seqA = foldr (liftA2 (:)) (pure [])
    zipAdd xs ys = zipWith (+) xs ys
    cartAdd xs ys = (+) <$> xs <*> ys
in (seqA [Just 3, Just 2, Just 1], seqA [Just 3, Nothing, Just 1], zipAdd [1,2,3] [10,20,30], cartAdd [1,2] [10,20])`,
          typeQuery: '(<*>)',
          expectedOutput: '(Just [3,2,1],Nothing,[11,22,33],[11,21,12,22])',
        },
      ],
    },
    {
      id: 'ch11-newtype',
      heading: 'newtype vs type vs data：零开销封装与惰性语义差异',
      lead: '为什么 Haskell 已经有 type 和 data，还要专门引入一个看似受限的 newtype 关键字？',
      content: [
        '在刚刚的 ZipList 案例中，我们遇到了 Haskell 类型类系统的核心规则：同一个类型对同一个 Typeclass 最多只能有一个全局实例。列表 [a] 已经把 Applicative 实例分配给了笛卡尔积，如果我们还想要“逐位对齐”的 Applicative 实例，就必须创造一个在类型检查器眼中截然不同的新类型——但同时，我们不希望在运行时多套一层指针装箱（Boxing）开销。',
        '这正是 newtype 的存在理由：newtype ZipList a = ZipList { getZipList :: [a] } 严格限制“只能有一个值构造子，且该构造子只能包含恰好一个字段”。正因这一约束，GHC 只需在编译期将其视为独立类型（从而允许挂载全新的 Typeclass 实例），而在生成机器码时把 ZipList 构造子完全擦除，使其底层内存表示与原类型 [a] 100% 相同，实现真正的零运行时成本（Zero-Cost Abstraction）。',
        '除此之外，newtype 与 data 在惰性模式匹配行为上还藏着一个微妙却重要的区别。当你对 data CoolBool = CoolBool { getCoolBool :: Bool } 做模式匹配 helloMe (CoolBool _) = "hello" 时，GHC 在运行时必须先强制求值参数外层的 CoolBool 构造子标签（哪怕内部字段用了通配符 _），因此传入 undefined 会立刻崩溃。',
        '但若改用 newtype CoolBool = CoolBool { getCoolBool :: Bool }，由于编译器在静态阶段就百分之百确信它只有唯一构造子且运行时根本没有外层壳，模式匹配 CoolBool _ 不会对参数做任何求值，直接返回 "hello"！这一特性让 newtype 不仅更快，也更惰性。',
      ],
      imperativeContrast: {
        title: '三剑客选型速查：type / newtype / data',
        imperativeLabel: '容易混淆的三种声明',
        imperative: `-- 1) type 仅起类型别名，编译器视其与原类型完全等价，不能单独写新实例：
type PhoneNumber = String

-- 2) data 创建通用代数类型（多构造子/多字段），运行时带构造子标签：
data Pair a b = Pair a b`,
        haskell: `-- 3) newtype 单构造子单字段：编译期是独立类型，运行期零额外开销：
newtype CharList = CharList { getCharList :: [Char] } deriving (Eq, Show)
newtype Pair b a = Pair { getPair :: (a, b) }
-- 翻转参数顺序后，即可为二元组的“第一分量”编写 Functor 实例！`,
        insight:
          '记忆口诀：只想让签名更易读用 type；想给已有类型换一套 Typeclass 实例或做类型安全封装（如 UserId / Email）用 newtype；需要定义全新数据结构（多分支或多字段）用 data。',
      },
      derivation: {
        title: '惰性差异推演：data vs newtype 面对 undefined',
        steps: [
          {
            expression: 'data CoolBool = CoolBool { getCoolBool :: Bool }',
            note: 'data 定义的类型在内存中存在一层构造子壳，匹配 CoolBool _ 时必须检查外层是否为底值 ⊥。',
          },
          {
            expression: 'helloMe (CoolBool _) = "hello"  ==>  helloMe undefined == *** Exception: Prelude.undefined',
            note: '由于需要先解包 data 构造子，undefined 被强制求值而抛出异常。',
          },
          {
            expression: 'newtype CoolBool = CoolBool { getCoolBool :: Bool }',
            note: 'newtype 在运行时被彻底擦除，内部与 Bool 表示一致，模式匹配本身无需检查外层构造子。',
          },
          {
            expression: 'helloMe (CoolBool _) = "hello"  ==>  helloMe undefined == "hello"',
            note: '匹配直接成功，从未触碰 undefined！',
          },
        ],
      },
      keyPoints: [
        'type：纯编译期同义词，完全可与原类型互换，无法独立定义 Typeclass 实例',
        'newtype：编译期独立类型 + 运行期零开销擦除；受限于恰好 1 个构造子、1 个字段',
        'data：最通用的代数数据类型，支持任意数量构造子（和类型）与字段（积类型）',
        '借助 newtype Pair b a = Pair (a, b) 交换类型参数位置，可以把 Functor 映射到二元组的第一分量',
      ],
      pitfall: {
        title: '易错点：试图用 newtype 声明多字段或多构造子类型',
        body: '一旦你的类型需要两个字段（如 Point Double Double）或两个分支（如 Left | Right），就不能使用 newtype，必须改用 data。如果希望减少单构造子多字段 data 的开销，GHC 提供了 {-# UNPACK #-} 与严格字段标记（!）进行优化，但那是另一回事。',
        wrongCode: '-- 编译错误：A newtype constructor must have exactly one field\nnewtype Point = Point Double Double',
        rightCode: '-- 多字段结构应使用 data：\ndata Point = Point !Double !Double deriving (Eq, Show)',
      },
      code: {
        id: 'ch11-newtype-pair-swap',
        title: '翻转参数顺序：对二元组第一分量做 Functor 映射',
        description: '模拟 LYAH 中的 newtype Pair b a 思路，实现只变换元组左元素的映射器，并对比标准 fmap。',
        code: `data SwappedPair b a = SwappedPair (a, b)
let mapFirst f (SwappedPair (a, b)) = SwappedPair (f a, b)
    getPair (SwappedPair p) = p
in (getPair (mapFirst (*100) (SwappedPair (4, "hello"))), fmap (*100) ("hello", 4))`,
        typeQuery: 'fst',
        expectedOutput: '((400,"hello"),("hello",400))',
      },
    },
    {
      id: 'ch11-semigroup-monoid',
      heading: 'Semigroup (<>) 与 Monoid：可结合的合并代数与包装器家族',
      lead: '加法配 0、乘法配 1、列表拼接配 []、逻辑与配 True——看似风马牛不相及的运算，共享同一套极其强大的代数骨架。',
      content: [
        '观察一下这些常见组合：列表拼接 (++) 与空列表 []、整数加法 (+) 与 0、整数乘法 (*) 与 1、布尔与 (&&) 与 True、布尔或 (||) 与 False。它们都有两个共同特征：第一，二元合并运算满足结合律 (x <> y) <> z == x <> (y <> z)；第二，存在一个单位元（Identity Element）mempty，无论放在左侧还是右侧合并，都不会改变另一个值。具备结合律的集合称为半群（Semigroup），再补上单位元就构成幺半群（Monoid）。',
        '注意现代 GHC 的重要演进：自 GHC 8.4（base 4.11，Semigroup-Monoid Proposal）起，Semigroup 正式成为 Monoid 的超类，且 (<>) 已由 Prelude 直接导出。在现代代码中，你应当优先使用简洁的 (<>) 而非历史名称 mappend；而 mconcat :: Monoid a => [a] -> a 的默认实现就是 foldr (<>) mempty，把一整个列表一次性归约合并。',
        '由于同一个数值类型 Int 在加法和乘法下各自构成合法的 Monoid，Data.Monoid 借助 newtype 提供了一整套语义明确的包装器：Sum（加法 + 单位元 0）、Product（乘法 + 单位元 1）、Any（逻辑或 + False）、All（逻辑与 + True），以及在 Maybe 上专门区分策略的 First（保留第一个 Just）与 Last（保留最后一个 Just）。',
        '其中最令工程师拍手称快的莫过于 Ordering（LT | EQ | GT）的 Monoid 实例！它的单位元是 EQ，合并规则是“若左侧不是 EQ 则直接保留左侧，仅当左侧为 EQ 时才看右侧”：LT <> _ = LT，GT <> _ = GT，EQ <> y = y。利用这条规则，多条件级联排序不再需要丑陋的嵌套 if-else：先比长度、长度相同再比元音数、仍相同再按字典序，只需把三个 compare 用 (<>) 一行串起来！',
      ],
      imperativeContrast: {
        title: '多条件排序比较器：嵌套 if-else vs Ordering Monoid',
        imperativeLabel: '命令式嵌套比较',
        imperative: `function lengthCompare(x, y) {
  if (x.length !== y.length) {
    return x.length < y.length ? -1 : 1;
  }
  const vx = countVowels(x), vy = countVowels(y);
  if (vx !== vy) {
    return vx < vy ? -1 : 1;
  }
  return x.localeCompare(y);
}`,
        haskell: `-- Ordering 的 (<>) 遇到非 EQ 自动保留左侧，遇 EQ 自动落入下一条规则：
lengthCompare :: String -> String -> Ordering
lengthCompare x y =
     (length x \`compare\` length y)
  <> (vowels x \`compare\` vowels y)
  <> (x \`compare\` y)
  where vowels = length . filter (\`elem\` "aeiou")`,
        insight:
          '结合律不仅让代码优雅，更具有工程威力：因为 (a <> b) <> (c <> d) == a <> (b <> (c <> d))，任何基于 Monoid 的归约都可以安全地分片并行计算（MapReduce 的数学本质）或缓存前缀和。',
      },
      derivation: {
        title: '推导：Ordering (<>) 如何短路完成三级比较',
        steps: [
          {
            expression: 'lengthCompare "zen" "ant"',
            note: '比较两个长度均为 3 的单词。',
          },
          {
            expression: 'compare 3 3 <> compare 1 1 <> compare "zen" "ant"',
            note: '长度都是 3，"zen" 含 1 个元音 e，"ant" 含 1 个元音 a。',
          },
          {
            expression: 'EQ <> EQ <> GT',
            note: '前两级比较均返回单位元 EQ，继续向右回退。',
          },
          {
            expression: 'EQ <> GT  ==>  GT',
            note: '最终由字典序一锤定音；若第一级长度已分胜负（如 "zen" vs "ants" 得 LT），惰性求值甚至不会计算后两级！',
          },
        ],
      },
      keyPoints: [
        'Semigroup 定律：(x <> y) <> z == x <> (y <> z)；Monoid 追加左右单位元律：mempty <> x == x 与 x <> mempty == x',
        '常见 newtype 包装器：Sum (+, 0)、Product (*, 1)、Any (||, False)、All (&&, True)、First / Last',
        'Maybe a 的默认 Monoid 实例要求内部 a 也是 Semigroup（Just x <> Just y = Just (x <> y)）；若内部无法合并而只想取首个非空值，则改用 First',
      ],
      pitfall: {
        title: '现代 GHC 9.x 必避坑：旧版 LYAH 漏写 Semigroup 超类实例',
        body: '《Haskell 趣学指南》成书于 GHC 7 时代，书中直接写 instance Monoid Foo where mempty = ...; mappend = ...。在现代 GHC 8.4+ / 9.x 中这会直接报错（No instance for (Semigroup Foo)）。现代标准写法是先实现 Semigroup 的 (<>)，再实现 Monoid 的 mempty（mappend 会自动默认等于 (<>)）。',
        wrongCode: '-- 在 GHC 9.x 中无法通过编译：\ninstance Monoid MyLog where\n  mempty = MyLog ""\n  mappend (MyLog a) (MyLog b) = MyLog (a ++ b)',
        rightCode: '-- GHC 9.x 规范写法：先 Semigroup，再 Monoid：\ninstance Semigroup MyLog where\n  MyLog a <> MyLog b = MyLog (a ++ b)\ninstance Monoid MyLog where\n  mempty = MyLog ""',
      },
      code: {
        id: 'ch11-monoid-ordering-mconcat',
        title: 'Ordering 级联比较、Maybe 合并与 mconcat',
        description: '利用 Ordering 的 (<>) 写出三级字符串比较器，并观察 Maybe 与字符串列表的 Monoid 合并。',
        code: `let vowels s = length (filter (\`elem\` "aeiou") s)
    lenCmp x y = compare (length x) (length y) <> compare (vowels x) (vowels y) <> compare x y
    maybeMerge = Just "Has" <> Nothing <> Just "kell"
    joined = mconcat ["Semi", "group", " -> ", "Monoid"]
in (lenCmp "zen" "ants", lenCmp "zen" "anna", lenCmp "zen" "ant", maybeMerge, joined)`,
        typeQuery: '(<>)',
        expectedOutput: '(LT,LT,GT,Just "Haskell","Semigroup -> Monoid")',
      },
      extraCodes: [
        {
          id: 'ch11-monoid-wrappers',
          title: '模拟 Sum、Product、Any、All 包装器归约',
          description: '对比同一组数据在不同 Monoid 语义（加法/乘法/或/与）下的折叠结果。',
          code: `let foldMonoid op z xs = foldr op z xs
    sumRes = foldMonoid (+) 0 [2, 3, 4]
    prodRes = foldMonoid (*) 1 [2, 3, 4]
    anyRes = foldMonoid (||) False [False, True, False]
    allRes = foldMonoid (&&) True [True, True, False]
in (sumRes, prodRes, anyRes, allRes)`,
          typeQuery: 'mconcat',
          expectedOutput: '(9,24,True,False)',
        },
      ],
    },
    {
      id: 'ch11-foldable',
      heading: 'Foldable 与 Monoid 的联姻：用 foldMap 折叠任意数据结构',
      lead: '一旦你为一个自定义数据结构实现了 foldMap，借助各种 Monoid 包装器，它就瞬间拥有了求和、求积、判存、转列表等一整套能力。',
      content: [
        '我们在第六章就已经见过 Data.Foldable——像 foldr、foldl、length、null、elem、sum、product 这些函数其实并不只服务于列表，它们对任意 Foldable 容器都生效。那么如何让自己定义的二叉搜索树 data Tree a = Empty | Node a (Tree a) (Tree a) 也成为 Foldable 呢？',
        '最惊艳的方式并不是费力手写 foldr，而是实现 Foldable 的另一核心方法：foldMap :: (Foldable t, Monoid m) => (a -> m) -> t a -> m。它只做两件事：先用一个转换函数把树里的每个节点值映射成某个 Monoid 值，再用 (<>) 把整棵树的结果优雅合并起来！对于空树 Empty，直接返回 mempty；对于节点 Node x l r，返回 foldMap f l <> f x <> foldMap f r（中序遍历合并）。',
        '仅仅写完这短短两行 foldMap，奇迹就发生了：把 f 设为 Sum 就能对整棵树求和；设为 Product 就能求积；设为 Any . (== 3) 就能判断树中是否存在 3；设为 (\\x -> [x]) 就能把整棵树中序摊平为列表！Monoid 的抽象威力在此刻得到了淋漓尽致的展现。',
      ],
      derivation: {
        title: '推导：一行 foldMap 如何同时派生出求积、存在性查询与转列表',
        steps: [
          {
            expression: 'foldMap f Empty = mempty; foldMap f (Node x l r) = foldMap f l <> f x <> foldMap f r',
            note: '仅需描述“空结构对应单位元，分支结构用 (<>) 连接”。',
          },
          {
            expression: 'getAny $ foldMap (\\x -> Any (x == 3)) testTree',
            note: '将每个元素映入 Any Monoid，只要任一节点为 3 即合并为 Any True。',
          },
          {
            expression: 'foldMap (\\x -> [x]) testTree',
            note: '将每个元素映入单元素列表 [x]，(<>) 按中序拼接出完整有序列表！',
          },
        ],
      },
      keyPoints: [
        'Foldable 最小完备定义只需实现 foldMap 或 foldr 之一，其余几十个方法（toList、elem、sum、minimum 等）全部自动派生',
        'foldMap 特别适合递归树形结构：无需手动穿针引线维护累加器，直接按结构递归再以 (<>) 拼接',
        '若将 foldMap 的合并顺序改为 f x <> foldMap f l <> foldMap f r，立刻切换为前序遍历',
      ],
      code: {
        id: 'ch11-foldable-tree',
        title: '用 foldMap 思想折叠自定义二叉树',
        description: '构造 LYAH 经典二叉树，通过传入不同 Monoid 策略（列表收集、求和、求积、存在判断）一键复用同一套树遍历框架。',
        code: `data Tree a = Empty | Node a (Tree a) (Tree a)
let foldTree combine emptyVal f Empty = emptyVal
    foldTree combine emptyVal f (Node x l r) =
      combine (foldTree combine emptyVal f l) (combine (f x) (foldTree combine emptyVal f r))
    testTree = Node 5 (Node 3 (Node 1 Empty Empty) (Node 6 Empty Empty)) (Node 9 (Node 8 Empty Empty) (Node 10 Empty Empty))
    inOrder = foldTree (++) [] (\\x -> [x]) testTree
    treeSum = foldTree (+) 0 id testTree
    hasSix  = foldTree (||) False (== 6) testTree
in (inOrder, treeSum, hasSix)`,
        typeQuery: 'foldr',
        expectedOutput: '([1,3,6,5,8,9,10],42,True)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: 'Functor 定律不可破坏',
      detail: '类型系统不检查定律，但 fmap 绝对不能修改容器结构（如偷偷反转列表或累加隐藏状态），否则 fmap id /= id 且组合融合会出错。',
    },
    {
      title: '现代 GHC 必须先写 Semigroup 实例再写 Monoid',
      detail: 'GHC 8.4+ 将 Semigroup 设为 Monoid 的超类，写自定义 Monoid 时必须先定义 (<>)，再定义 mempty。',
    },
    {
      title: 'fmap 对 Either e 与 (a, b) 只作用于最右侧类型参数',
      detail: 'Functor 的 Kind 是 * -> *，因此 Left 值与二元组第一分量在 fmap 过程中保持原样不被触碰。',
    },
    {
      title: '不要把 newtype 当作多字段结构体',
      detail: 'newtype 严格限制单构造子、单字段以换取运行时零开销；需要多字段或多分支时请使用 data。',
    },
  ],
  quizzes: [
    {
      id: 'ch11-q1',
      question: '对于函数 Functor ((->) r)，表达式 ((+3) <$> (*2)) 5 的求值结果是什么？',
      options: ['16', '13', '10', '类型错误，函数不能使用 <$>'],
      correctIndex: 1,
      hint: '回忆在函数上下文中 fmap 等价于函数组合 (.)，先应用右侧函数 (*2)，再应用左侧函数 (+3)。',
      explanation:
        '对 ((->) r) 而言，fmap f g = f . g。因此 ((+3) <$> (*2)) 5 等价于 ((+3) . (*2)) 5 = (5 * 2) + 3 = 13。',
      codeCheck: '((+3) <$> (*2)) 5',
    },
    {
      id: 'ch11-q2',
      question: '表达式 (*) <$> [2, 5, 10] <*> [8, 10] 会返回长度为多少的列表？',
      options: ['2（逐位对齐相乘）', '3（按较长列表对齐）', '6（全部组合的笛卡尔积）', '5（拼接两个列表）'],
      correctIndex: 2,
      hint: '标准列表 [] 的 Applicative 实例执行非确定性笛卡尔积；逐位对齐需要 ZipList。',
      explanation:
        '(*) <$> [2, 5, 10] 先得到三个部分应用函数 [(2*), (5*), (10*)]，再用 <*> 与 [8, 10] 做笛卡尔积，产出 [16,20,40,50,80,100]，长度为 3 × 2 = 6。',
      codeCheck: '(*) <$> [2, 5, 10] <*> [8, 10]',
    },
    {
      id: 'ch11-q3',
      question: '以下哪项准确描述了在 GHC 9.x 中 newtype 相比 data 的核心特征？',
      options: [
        'newtype 可以定义多个值构造子，但字段必须同类型',
        'newtype 只能有一个构造子且恰好一个字段，在编译期被视为独立类型、运行期被零开销擦除',
        'newtype 与 type 完全等价，无法单独编写新的 Typeclass 实例',
        'newtype 在模式匹配时比 data 更严格，遇到 undefined 会更早报错',
      ],
      correctIndex: 1,
      hint: '想想为什么 ZipList、Sum、Product 都用 newtype 包装，以及它们如何做到无装箱开销。',
      explanation:
        'newtype 严格限制为单构造子单字段，因此 GHC 在编译期允许它拥有独立的 Typeclass 实例，而在运行期直接擦除构造子包装实现零开销，且模式匹配比 data 更惰性。',
    },
  ],
  exercises: [
    {
      prompt: '使用 Applicative 风格（<$> 与 <*>），将三个 Maybe Int 值 Just 10、Just 20、Just 12 相加，并验证当其中一项替换为 Nothing 时会发生什么。',
      hint: '先把三元匿名函数 (\\x y z -> x + y + z) 用 <$> 提升进第一个 Maybe，再连续接两次 <*>。',
      solution:
        '(\\x y z -> x + y + z) <$> Just 10 <*> Just 20 <*> Just 12\n-- 结果: Just 42\n(\\x y z -> x + y + z) <$> Just 10 <*> Nothing <*> Just 12\n-- 结果: Nothing',
      ghciCode: '((\\x y z -> x + y + z) <$> Just 10 <*> Just 20 <*> Just 12, (\\x y z -> x + y + z) <$> Just 10 <*> Nothing <*> Just 12)',
    },
    {
      prompt: '利用 Ordering 的 Monoid 实例 (<>)，编写比较函数 cmpRecord (name1, score1) (name2, score2)：优先按分数从高到低排，分数相同再按姓名字母升序排。',
      hint: '分数降序只需把参数对调写成 compare score2 score1，再 (<>) compare name1 name2。',
      solution:
        'cmpRecord :: (String, Int) -> (String, Int) -> Ordering\ncmpRecord (n1, s1) (n2, s2) = compare s2 s1 <> compare n1 n2',
      ghciCode: 'let cmpRecord (n1, s1) (n2, s2) = compare s2 s1 <> compare n1 n2 in (cmpRecord ("Alice", 95) ("Bob", 90), cmpRecord ("Alice", 90) ("Bob", 90))',
    },
    {
      prompt: '解释为什么表达式 Just (+3) <*> Just 5 需要 Applicative，而 fmap (+3) (Just 5) 只需要 Functor？',
      hint: '观察函数 (+3) 是裸露在上下文外面，还是已经被装进了 Just 上下文里面。',
      solution:
        'fmap (+3) (Just 5) 的第一个参数 (+3) 是普通的纯函数 (a -> b)，Functor 即可胜任；而 Just (+3) <*> Just 5 的函数本身被包裹在上下文 Maybe (a -> b) 中，只有 Applicative 的 (<*>) 才能同时解包函数上下文与值上下文并组合它们。',
    },
  ],
};
