import type { Chapter } from '../../types/haskell';

export const ch13: Chapter = {
  id: 13,
  slug: 'for-a-few-monads-more',
  partNumber: '第 13 章',
  lyahTitle: 'For a Few Monads More',
  title: '再来看看更多 Monad',
  subtitle: '用 Writer、Reader、State 与 Either 封装日志、配置、状态与错误上下文，摆脱手工传参并复用单子组合子',
  stage: 'monads-structures',
  stageLabel: '第四阶段 · Monad 家族与不可变结构',
  difficulty: '核心难点',
  readingMinutes: 30,
  summary:
    '在没有全局变量、可变内存和隐式异常的纯函数代码中，如何不靠层层手工传参来记录日志、读取配置、更新状态并保留失败原因？学完本章后，你能对照选用 Writer（配差分列表）、Reader、State 与 Either 四类标准 Monad，并用 join、filterM、foldM 与 (<=<) 构建安全 RPN 求值器及自定义概率分布计算。',
  epigraph: {
    quote: '日志、只读配置、可变状态、带诊断信息的错误——命令式语言里各自为政的语言特性，在 Haskell 中统统收敛为同一个 Monad 接口。',
    source: '《Haskell 趣学指南》第十三章导读',
  },
  learningGoals: [
    '理解 Writer w a（只写追加 Monoid 日志）、Reader r a（只读共享环境）与 State s a（读写接力状态）各自携带的数据流方向与适用边界',
    '掌握 Writer 的 gcd\' 日志追踪与 Difference List ([a] -> [a]) 的 O(1) 追加优化',
    '掌握 Reader（原型即为函数 (->) r）的 ask、asks、local、runReader 与 State 的 get、put、modify、runState',
    '对比 Either e a 与 Maybe a 的异同：两者短路机制一致，但 Either 通过 Left e 保留首个失败现场的诊断原因',
    '熟练运用 liftM、ap、join、filterM（一行求幂集）、foldM（安全 RPN）与 Kleisli 组合 (<=<)，并理解自定义概率分布 Monad 的设计',
  ],
  relatedLab: 'monad',
  hackageRefs: [
    'trans-writer',
    'trans-reader',
    'trans-state',
    'either-combinator',
    'monad-join',
    'monad-liftm',
    'monad-filterm',
    'monad-foldm',
    'monad-kleisli',
  ],
  sections: [
    {
      id: 'ch13-writer-dlist',
      heading: 'Writer Monad 与 Difference Lists：只写追加日志与 O(1) 拼接',
      lead: 'Writer w a 携带的是“只写、向外追加的 Monoid 账本”：在不引入 IO 的前提下记录每一步轨迹或累计指标。',
      content: [
        '假设我们希望一边计算两个数的最大公约数 gcd，一边把每一步的余数推导过程记入日志，同时保持函数 100% 纯粹（不调用 putStrLn）。最朴素的做法是让函数返回二元组 (a, [String])，但每调用一步就得手动拆开元组并用 (++) 拼接新旧日志，既繁琐又容易遗漏。',
        'Control.Monad.Trans.Writer（在 transformers/mtl 中，type Writer w = WriterT w Identity）将这一模式抽象为标准的 Writer w a。从数据流方向看，Writer 是“只写输出（Out-only）”模型：它随计算结果向外携带一个满足 Monoid 约束的值 w，步骤中只能通过 tell 追加内容，而不会读回历史日志。具体而言，return x 生成 (x, mempty)，tell w 生成 ((), w)，而 (>>=) 在把值 x 传给下一步的同时，用 (<>) 把旧日志 v 与新日志 v\' 拼接成 v <> v\'。把 w 换成 Sum Int，就能在不改业务代码的情况下顺手累加耗时或费用。',
        '不过，《Haskell 趣学指南》紧接着指出了一个关键性能问题：在 Writer [String] 中，如果按左结合方式反复拼接普通链表（例如递归时先递归再 tell，形成 (((a ++ b) ++ c) ++ d)），由于单向链表 (++) 每次都要从头遍历左侧列表，总时间复杂度会退化为 O(n²)。',
        '解决这一问题的数据结构是差分列表（Difference List，newtype DiffList a = DiffList { getDiffList :: [a] -> [a] }）。它不直接存列表 xs，而是存一个“在任意尾部前面拼接 xs”的函数 (xs ++)。两个差分列表的拼接就是普通的函数组合 (.)：f <> g = DiffList (f . g)。无论按左结合还是右结合拼接多少次，每次追加都只是 O(1) 构造一个函数闭包，最后调用 fromDiffList（喂入空列表 []）时，整条链表一次性从右向左线性 O(n) 生成。',
      ],
      imperativeContrast: {
        title: '算法执行日志追踪：全局可变日志数组 vs Writer Monad',
        imperativeLabel: '命令式共享可变日志',
        imperative: `const logs = []; // 隐藏副作用，破坏引用透明与并发安全
function gcd(a, b) {
  if (b === 0) {
    logs.push(\`Finished with \${a}\`);
    return a;
  }
  logs.push(\`\${a} mod \${b} = \${a % b}\`);
  return gcd(b, a % b);
}`,
        haskell: `-- transformers / mtl 标准写法：纯函数返回 (结果, 日志)
gcd' :: Int -> Int -> Writer [String] Int
gcd' a b
  | b == 0    = tell ["Finished with " ++ show a] >> return a
  | otherwise = do
      tell [show a ++ " mod " ++ show b ++ " = " ++ show (a \`mod\` b)]
      gcd' b (a \`mod\` b)
-- 运行：runWriter (gcd' 8 3)`,
        insight:
          'Writer 让“产出业务值”与“附带审计日志/累加指标”彼此正交：算法保持纯函数可测性，而日志合并规则完全由 Monoid 实例决定。',
      },
      derivation: {
        title: '性能根因剖析：左结合列表 (++) O(n²) vs 差分列表 (.) O(n)',
        steps: [
          {
            expression: '普通列表左结合：((([1] ++ [2]) ++ [3]) ++ [4])',
            note: '每向右扩展一项，都必须重新从头遍历左侧已累积的全部元素，总拷贝步数 1 + 2 + 3 + ... + n = O(n²)。',
          },
          {
            expression: '差分列表表示：toDiffList xs = (xs ++)，fromDiffList f = f []',
            note: '把静态列表编码为等待尾部参数的函数。',
          },
          {
            expression: '左结合拼接：((( ([1]++) . ([2]++) ) . ([3]++) ) . ([4]++)) []',
            note: '依据函数组合定义 (f . g) x = f (g x)，求值时自动按右结合展开。',
          },
          {
            expression: '([1]++) (([2]++) (([3]++) (([4]++) [])))  ==>  1 : 2 : 3 : 4 : []',
            note: '每个元素仅访问一次，严格 O(n) 时间完成全部构建。',
          },
        ],
      },
      keyPoints: [
        'Writer w a 携带“只写追加（Out-only）”的 Monoid 日志 w，核心操作为 runWriter、tell 与 writer',
        '日志类型 w 不仅限于 [String]，可以是 Sum Int、Product Double、DiffList String、Seq Text 等任意 Monoid',
        '在生产工程中，除了 DiffList，也常使用 Data.Sequence.Seq（O(1) 两端追加）或 Control.Monad.Trans.Writer.CPS 避免严格性与空间泄漏问题',
      ],
      pitfall: {
        title: '性能陷阱：在高频递归中对 Writer [a] 做左结合追加导致 O(n²) 退化',
        body: '当递归写成“先递归再 tell”时，日志会按 ((([] ++ [1]) ++ [2]) ++ ... ++ [n]) 左结合拼接，每一步都要重拷贝前缀，n = 50000 时耗时剧增；此外懒惰版 Writer.Lazy 在循环中还容易在元组第二分量堆积深层 Thunk。改用 DiffList（以函数组合 (.) 追加）或 Data.Sequence.Seq 即可保持线性复杂度。',
        wrongCode: '-- 慢速 O(n²)：左结合反复拼接普通链表\nfoldl (\\acc x -> acc ++ [x]) [] [1..50000]',
        rightCode: '-- 线性 O(n)：用差分列表函数组合 (.) 追加，最后一次性喂入 []\n(foldl (\\acc x -> acc . (x :)) id [1..50000]) []',
      },
      code: {
        id: 'ch13-writer-gcd',
        title: '纯函数 Writer 模型实战：带完整推导日志的欧几里得 gcd\'',
        description: '直接写出 Writer 的核心原语 (returnW / tellW / bindW) 拆解其底层 (a, [String]) 结构，并追踪 gcd\' 8 3 的每一步余数日志。',
        code: `let returnW x = (x, [])
    tellW msg = ((), [msg])
    bindW (a, log1) k = let (b, log2) = k a in (b, log1 ++ log2)
    gcdLog a b
      | b == 0    = bindW (tellW ("Finished with " ++ show a)) (\\_ -> returnW a)
      | otherwise = bindW (tellW (show a ++ " mod " ++ show b ++ " = " ++ show (a \`mod\` b)))
                          (\\_ -> gcdLog b (a \`mod\` b))
in gcdLog 8 3`,
        displayCode: `let returnW x = (x, [])
    tellW msg = ((), [msg])
    bindW (a, log1) k =
      let (b, log2) = k a
      in (b, log1 ++ log2)
    gcdLog a b
      | b == 0 =
          bindW (tellW ("Finished with " ++ show a)) (\\_ -> returnW a)
      | otherwise =
          let entry = show a ++ " mod " ++ show b ++ " = " ++ show (a \`mod\` b)
          in bindW (tellW entry) (\\_ -> gcdLog b (a \`mod\` b))
in gcdLog 8 3`,
        typeQuery: 'runWriter',
        expectedOutput: '(1,["8 mod 3 = 2","3 mod 2 = 1","2 mod 1 = 0","Finished with 1"])',
      },
      extraCodes: [
        {
          id: 'ch13-difflist-demo',
          title: 'Difference List（差分列表）的 O(1) 追加与还原',
          description: '用函数组合 (.) 实现差分列表拼接 appendDL，再喂入 [] 一次性线性展平。',
          code: `let toDL xs = (xs ++)
    fromDL f = f []
    appendDL f g = f . g
    dl = appendDL (appendDL (toDL [1, 2]) (toDL [3, 4])) (toDL [5])
in fromDL dl`,
          typeQuery: '(.)',
          expectedOutput: '[1,2,3,4,5]',
        },
      ],
    },
    {
      id: 'ch13-reader',
      heading: 'Reader Monad ((->) r)：只读共享环境的隐式分发',
      lead: 'Reader r a 携带的是“只读、向内分发的环境 r”：第十一章见过的函数类型 ((->) r) 本身就是它的原型。',
      content: [
        '在大型应用中，往往有几十个底层纯函数都需要读取同一份只读配置（例如数据库连接参数、税率折扣配置、超时阈值、用户上下文 Env）。如果不用 Reader，你就不得不把 env 当作第一个参数一层又一层地手动透传给每一个辅助函数，让签名充满重复的“管道参数”。',
        '函数类型 ((->) r) 的 Monad 实例直接解决了这一问题：return x = \\_ -> x（忽略环境，恒返回 x）；h >>= f = \\w -> f (h w) w。从数据流方向看，Reader 是“只读输入（In-only）”模型：当最终环境 w 传入时，先把它喂给 h 得到中间结果 (h w)，再把中间结果喂给 f，同时把同一份未被修改的只读环境 w 再次交给 f (h w)。',
        '于是，在函数 Monad 的 do 块中（如 addStuff = do { a <- (*2); b <- (+10); return (a + b) }），(*2) 和 (+10) 就像是两个各自读取共享环境 r 的只读子计算：当你调用 addStuff 3 时，3 会同时流进 (*2) 产出 a = 6、流进 (+10) 产出 b = 13，最终汇总出 19。在 Control.Monad.Trans.Reader 中，这一机制封装为 Reader r a，提供 ask（获取完整环境）、asks f（用投影函数提取某个字段）、local g m（在局部子计算中临时变换环境视图，离开后不影响外层）与 runReader（注入环境并求值）。',
      ],
      imperativeContrast: {
        title: '跨多层读取共享配置：手传参数 vs Reader Monad',
        imperativeLabel: '层层显式透传 config',
        imperative: `function renderTitle(cfg) { return cfg.prefix + " Report"; }
function renderFooter(cfg) { return "By " + cfg.author; }
function renderPage(cfg) {
  return renderTitle(cfg) + " | " + renderFooter(cfg);
}`,
        haskell: `-- Reader Monad（及函数 (->) r 实例）自动分发只读环境：
renderPage :: Reader Config String
renderPage = do
  t <- renderTitle
  f <- renderFooter
  return (t ++ " | " ++ f)
-- 局部修改环境视图（不影响外层兄弟步骤）：
-- local (\\c -> c { prefix = "[DRAFT]" }) renderPage`,
        insight:
          'Reader 是纯函数式世界里的编译期类型安全依赖注入：无需全局单例或运行时反射，仅靠类型签名就能声明整棵调用树依赖何种只读环境。',
      },
      derivation: {
        title: '脱糖展开：((->) r) 的 (>>=) 如何把环境 3 同时喂给两处？',
        steps: [
          {
            expression: 'addStuff = do { a <- (*2); b <- (+10); return (a + b) }',
            note: '在函数 Monad ((->) Int) 中组合两个读取同一整数的计算。',
          },
          {
            expression: 'addStuff = (*2) >>= (\\a -> (+10) >>= (\\b -> return (a + b)))',
            note: '按标准 do 规则脱糖为嵌套的 (>>=)。',
          },
          {
            expression: '套用 (h >>= f) r = f (h r) r，令 r = 3：',
            note: '先算 h 3 = (*2) 3 = 6，绑定为 a = 6。',
          },
          {
            expression: '再以内层计算接收同一环境 r = 3：(+10) 3 = 13，绑定为 b = 13。',
            note: 'return (6 + 13) 忽略环境直接返回 19。',
          },
        ],
      },
      keyPoints: [
        'Reader r a 携带“只读输入（In-only）”环境 r；((->) r) 的 Monad 实例为 return x = \\_ -> x 与 (h >>= f) r = f (h r) r',
        'Control.Monad.Trans.Reader 常用原语：ask（读整个环境）、asks selector（读字段）、local transform action（局部变换环境）',
        '当各子步骤之间没有值依赖时，Reader 用 Applicative 写法（如 (+) <$> (*2) <*> (+10)）比 do 块更简洁',
      ],
      code: {
        id: 'ch13-reader-env',
        title: '函数即 Reader Monad：共享只读整数与配置元组',
        description: '利用 GHCi 原生支持的 ((->) r) Monad 实例，演示隐式共享同一输入参数与多字段只读配置。',
        code: `let addStuff = do
      a <- (*2)
      b <- (+10)
      return (a + b)
    formatBanner = do
      prefix <- fst
      width  <- snd
      return (prefix ++ ": " ++ replicate width '=')
in (addStuff 3, formatBanner ("Haskell", 5))`,
        typeQuery: 'runReader',
        expectedOutput: '(19,"Haskell: =====")',
      },
    },
    {
      id: 'ch13-state',
      heading: 'State Monad 与三者对照：纯函数状态线程化（Writer / Reader / State 对比）',
      lead: 'State s a 携带的是“可读可写、逐步接力的状态 s”——把 Writer、Reader、State 放在同一个价格计算任务中对比，三者分工一目了然。',
      content: [
        '在第九章生成多个随机数时，我们见过手工传递状态的麻烦：let (c1, g1) = random g0; (c2, g2) = random g1; (c3, g3) = random g2。这种手工“状态线程化（State Threading）”既冗长又容易出错——只要不小心把 g2 错写成 g1，编译器不会报错，程序却会静默复用旧状态。',
        'State Monad 用极简的模型消除了这个隐患：newtype State s a = State { runState :: s -> (a, s) }。一个 State s a 的值不是“当前状态本身”，而是一个“接收旧状态 s，计算并返回 (结果值 a, 新状态 s) 的状态转换函数”。它的 (>>=) 负责把两节转换器首尾相连：先用初始状态 s 运行 h 得到 (a, newState)，再把结果 a 喂给 f 得到下一个转换器，并自动把 newState 传给它。标准库提供了三个基本原语：get = state (\\s -> (s, s))（读取当前状态）、put newState = state (\\_ -> ((), newState))（写入新状态）、modify f = state (\\s -> ((), f s))（按函数更新状态）。',
        '以栈（type Stack = [Int]）为例：pop 弹出栈顶并返回剩余栈，push a 将元素压入栈顶。借助 State Monad，连续执行“压入 3 → 弹出 → 再弹出”可以直接写进 do 块，最后通过 runState stackManip [5, 8, 2] 注入初始栈，得到确定的 (弹出值, 新栈)。',
        '现在把 Writer、Reader 与 State 放在同一张表里对照它们各自“携带”什么：Writer w a = (a, w) 只向外出（追加式 Monoid 日志，写而不可读）；Reader r a = r -> a 只向内进（只读共享配置，读而不可改）；State s a = s -> (a, s) 既进又出（读写接力状态，每步读取旧态并产出新态）。不妨用同一个两步订单计价任务（原价 100，第一步满减 20 得 80，第二步加收 10% 税费得 88）分别改写：在 Writer 中，函数携带追加日志记录每步金额变化，输出 (88, ["discount -> 80", "tax -> 88"])；在 Reader 中，函数从只读配置 (20, 10) 中读取折扣与税率，不修改配置直接算出 88；在 State 中，函数把 (当前金额, 已执行步数) 作为可变感状态从 (100, 0) 逐步接力更新为 (80, 1) 再到 (88, 2)，同时返回最终价格 88 与终态 (88, 2)。',
      ],
      imperativeContrast: {
        title: '连续栈操作：手工传递 s1/s2/s3 vs State Monad 自动线程化',
        imperativeLabel: '纯函数手工传参（易写错状态变量名）',
        imperative: `stackManip :: Stack -> (Int, Stack)
stackManip stack =
  let ((), newStack1) = push 3 stack
      (a,  newStack2) = pop newStack1
  in  pop newStack2  -- 若不小心把 newStack1 写成 stack，编译器不会报警`,
        haskell: `-- State Monad 自动接力传递每一步的新状态：
stackManip :: State Stack Int
stackManip = do
  push 3
  _ <- pop
  pop
-- 注入初始栈运行：runState stackManip [5, 8, 2]  ==>  (5, [8, 2])`,
        insight:
          'State Monad 没有打破纯度，也没有修改任何内存地址；它只是用高阶函数把“旧状态 → 新状态”的接力藏进了 (>>=) 内部，既保留引用透明与可复现性，又消除手工编号 s1/s2/s3 的隐患。',
      },
      derivation: {
        title: '推导：State s a 的 (>>=) 接力规则与 Writer / Reader / State 数据流对照',
        steps: [
          {
            expression: 'Writer w a  ≅  (a, w)           -- 数据流：只出（Out-only 追加日志）',
            note: '只能用 tell 追加 Monoid 日志，不能在后续步骤读取已写入的日志。',
          },
          {
            expression: 'Reader r a  ≅  r -> a           -- 数据流：只进（In-only 只读环境）',
            note: '所有步骤共享同一只读配置 r，只能用 local 局部覆写子作用域。',
          },
          {
            expression: 'State s a   ≅  s -> (a, s)      -- 数据流：进 + 出（In+Out 状态接力）',
            note: 'return x = State $ \\s -> (x, s)；每一步都读取上一步产出的状态并传递新状态。',
          },
          {
            expression: 'h >>= f = State $ \\s -> let (a, s\') = runState h s in runState (f a) s\'',
            note: '先用 s 跑 h 拿到 (a, s\')，再把新状态 s\' 自动喂给 f a。',
          },
          {
            expression: 'runState (push 3 >> pop >> pop) [5,8,2]  ==>  ((),[3,5,8,2]) -> (3,[5,8,2]) -> (5,[8,2])',
            note: '全程无可变内存，同一初始栈运行多次结果完全一致。',
          },
        ],
      },
      keyPoints: [
        '按需选型口诀：只需记账/累加用 Writer，只需共享配置用 Reader，需要前后步读写联动状态才用 State',
        'State s a 就是 s -> (a, s) 的包装；runState 取 (结果, 终态)，evalState 只取结果 a，execState 只取终态 s',
        '随机种子 StdGen 传递可写成 randomSt = state random，三连抛硬币变成 (,,) <$> randomSt <*> randomSt <*> randomSt',
      ],
      pitfall: {
        title: '常见坑：手工状态线程化误传旧变量，或误以为 State 底层用了可变内存',
        body: '手工传参时若误把 newStack1 写成初始 stack，编译器完全不会报错，而是静默算出错误结果（如栈未弹出预期元素）；同样，直接把 State s a 值打印也会触发 GHC 错误“No instance for (Show (State Stack Int))”，因为 State 本身是函数，必须通过 runState / evalState / execState 传入初始状态才能求值。若确实需要 O(1) 就地可变数组，则应使用 Control.Monad.ST。',
        wrongCode: '-- 错传旧状态 stack 而非 newStack1，静默跳过 push 3 的效果：\nlet ((), newStack1) = push 3 stack\n    (a,  newStack2) = pop stack      -- 误用 stack，a 变成 5 而非 3\nin (a, newStack2)',
        rightCode: '-- 用 State Monad 自动接力，并始终用 runState 注入初始状态：\nrunState (push 3 >> pop >> pop) [5, 8, 2]  -- 结果: (5, [8, 2])',
      },
      code: {
        id: 'ch13-state-stack',
        title: '纯函数 State 引擎：手写 State 原语运行栈操作 stackManip',
        description: '直接用 s -> (a, s) 写出 returnS、bindS、getS、putS，执行 LYAH 经典的 push/pop/stackStuff 栈变换。',
        code: `let returnS x = \\s -> (x, s)
    bindS m k = \\s -> let (a, s') = m s in k a s'
    getS      = \\s -> (s, s)
    putS s'   = \\_ -> ((), s')
    pop       = bindS getS (\\(x:xs) -> bindS (putS xs) (\\_ -> returnS x))
    push a    = bindS getS (\\xs -> putS (a:xs))
    stackManip = bindS (push 3) (\\_ -> bindS pop (\\_ -> pop))
    stackStuff = bindS pop (\\a -> if a == 5 then push 5 else bindS (push 3) (\\_ -> push 8))
in (stackManip [5, 8, 2], stackStuff [9, 0, 2, 1, 0])`,
        displayCode: `let returnS x = \\s -> (x, s)
    bindS m k = \\s -> let (a, s') = m s in k a s'
    getS      = \\s -> (s, s)
    putS s'   = \\_ -> ((), s')
    pop       = bindS getS (\\(x:xs) -> bindS (putS xs) (\\_ -> returnS x))
    push a    = bindS getS (\\xs -> putS (a:xs))
    stackManip =
      bindS (push 3) (\\_ -> bindS pop (\\_ -> pop))
    stackStuff =
      bindS pop (\\a ->
        if a == 5
          then push 5
          else bindS (push 3) (\\_ -> push 8))
in (stackManip [5, 8, 2], stackStuff [9, 0, 2, 1, 0])`,
        typeQuery: 'runState',
        expectedOutput: '((5,[8,2]),((),[8,3,0,2,1,0]))',
      },
      extraCodes: [
        {
          id: 'ch13-wrs-contrast',
          title: '同一价格计算（100 减 20 再加 10% 税）在 Writer / Reader / State 中的直接对比',
          description: '用同一个订单计价任务对比三者各自携带的上下文：Writer 追加审计日志、Reader 共享只读配置、State 接力更新 (当前金额, 步数)。',
          code: `let bindW (a, w1) k = let (b, w2) = k a in (b, w1 ++ w2)
    priceWriter base = bindW (base - 20, ["discount -> " ++ show (base - 20)]) (\\sub -> let final = sub + sub \`div\` 10 in (final, ["tax -> " ++ show final]))
    priceReader base = do
      disc <- fst
      pct  <- snd
      let sub = base - disc
      return (sub + sub * pct \`div\` 100)
    bindS m k = \\s -> let (a, s') = m s in k a s'
    stepS f = \\(amt, n) -> let amt' = f amt in (amt', (amt', n + 1))
    priceState = bindS (stepS (\\x -> x - 20)) (\\_ -> stepS (\\x -> x + x \`div\` 10))
in (priceWriter 100, priceReader 100 (20, 10), priceState (100, 0))`,
          displayCode: `let -- 1) Writer：向外追加审计日志 (结果, 日志)
    bindW (a, w1) k = let (b, w2) = k a in (b, w1 ++ w2)
    priceWriter base =
      bindW (base - 20, ["discount -> " ++ show (base - 20)]) (\\sub ->
        let final = sub + sub \`div\` 10
        in (final, ["tax -> " ++ show final]))

    -- 2) Reader：向内读取只读配置 (discount, taxPct) -> 结果
    priceReader base = do
      disc <- fst
      pct  <- snd
      let sub = base - disc
      return (sub + sub * pct \`div\` 100)

    -- 3) State：读写接力状态 (金额, 步数) -> (结果, 新状态)
    bindS m k = \\s -> let (a, s') = m s in k a s'
    stepS f   = \\(amt, n) -> let amt' = f amt in (amt', (amt', n + 1))
    priceState =
      bindS (stepS (\\x -> x - 20))
            (\\_ -> stepS (\\x -> x + x \`div\` 10))
in ( priceWriter 100
   , priceReader 100 (20, 10)
   , priceState (100, 0)
   )`,
          typeQuery: '(>>=)',
          expectedOutput: '((88,["discount -> 80","tax -> 88"]),88,(88,(88,2)))',
        },
      ],
    },
    {
      id: 'ch13-either-error',
      heading: 'Either e 错误处理 Monad：对比 Maybe 与携带诊断原因的短路',
      lead: 'Maybe 只告诉你“失败了”，而 Either e a 在保持完全相同的短路机制的同时，把具体的失败原因原封不动带到终点。',
      content: [
        '先直接对比 Maybe a 与 Either e a：在短路控制流上，两者几乎是同构的——Nothing 对应 Left err，Just x 对应 Right x。对 Maybe 而言，Nothing >>= _ = Nothing；对 Either e 而言，Left err >>= _ = Left err。只要管道中的某一步失败，两者都会立刻跳过后续全部计算，直接把失败值传到终点。',
        '真正的分水岭在于“是否保留失败原因”。Maybe 的失败分支只有一个无参构造子 Nothing，因此无论管道里有十种可能的失败（除零、负数开方、字段缺失、权限不足），最终全被抹平为同一个 Nothing，调用方无从定位第一现场。而 Either e a 的左侧构造子 Left e 可以携带任意类型 e 的诊断信息（如 String 错误描述或自定义 ADT AppError），短路时原样保留最先出错那一步的 Left err，后续步骤既不会执行也不会覆盖它。',
        '工程选型原则很明确：当失败只有一种显而易见的含义时（例如 lookup 查无此键、取空列表首元素），使用 Maybe 更简洁；一旦存在多种失败原因且调用方需要区分、记录或向用户报错，就应选用 Either e。与传统 try/catch 异常相比，Either e 将错误显式写进函数类型签名（例如 parseOrder :: RawInput -> Either ParseError Order），迫使调用方通过模式匹配、either 消除子或继续 (>>=) 显式处理失败分支，不会遗漏未捕获异常。',
      ],
      imperativeContrast: {
        title: 'Maybe a vs Either e a：短路机制一致，诊断能力不同',
        imperativeLabel: 'Maybe a（丢弃失败原因）',
        imperative: `-- 除零与负数开方最终都坍缩为同一个 Nothing，无法区分出错位置：
safeDivM _ 0 = Nothing
safeDivM x y = Just (x / y)
safeSqrtM x  = if x < 0 then Nothing else Just (sqrt x)

-- 两种截然不同的非法输入返回完全相同的 Nothing：
Just 100  >>= (\`safeDivM\` 0) >>= safeSqrtM  -- Nothing
Just (-16) >>= (\`safeDivM\` 2) >>= safeSqrtM  -- Nothing`,
        haskell: `-- Either e a 同样在首个失败处短路，但 Left e 精准保留出错原因：
safeDivE _ 0 = Left "除数为 0"
safeDivE x y = Right (x / y)
safeSqrtE x  = if x < 0 then Left "负数不能开方" else Right (sqrt x)

-- 两条失败路径各自携带第一现场的 Left 信息直达终点：
Right 100  >>= (\`safeDivE\` 0) >>= safeSqrtE  -- Left "除数为 0"
Right (-16) >>= (\`safeDivE\` 2) >>= safeSqrtE  -- Left "负数不能开方"`,
        insight:
          '可以把 Maybe a 看作 Either () a 的特例：把错误载荷压缩成毫无信息的单元类型 ()。需要“知其然也知其所以然”时，只需把 () 换成具体错误类型 e，即可平滑升级为 Either e a。',
      },
      derivation: {
        title: '短路规则逐行对照：Nothing vs Left err',
        steps: [
          {
            expression: 'Maybe:  Nothing >>= _ = Nothing   |   Either: Left err >>= _ = Left err',
            note: '两者遇失败均直接短路，右侧函数完全不会被调用。',
          },
          {
            expression: 'Maybe:  Just x >>= f = f x        |   Either: Right x >>= f = f x',
            note: '成功分支均解包并将值交给下一步。',
          },
          {
            expression: 'Right (-16) >>= (`safeDiv` 2) >>= safeSqrt >>= checkLimit',
            note: '第 1 步得 Right (-8.0)；第 2 步返回 Left "错误：不能对负数 -8.0 开平方"；第 3 步 checkLimit 被跳过，原始 Left 信息完整保留。',
          },
        ],
      },
      keyPoints: [
        '按 Haskell 社区约定：Left 表示失败，Right 表示成功（Right = Correct）',
        'Maybe 适合单一明确的缺失语义；Either e 适合多原因失败、解析校验与业务错误传播',
        '工程实践中建议将左侧错误类型 e 定义为专属 ADT（如 data CalcError = DivByZero | NegativeSqrt | BadToken String），而非裸 String，便于模式匹配与国际化',
        'Control.Monad.Except（ExceptT）允许将 Either 的短路错误语义与 IO、State、Reader 等其他 Monad 叠加组合',
      ],
      pitfall: {
        title: '易错点：记反 Either 的类型参数顺序',
        body: 'Either e a 中，错误类型 e 必须在左侧，正常值类型 a 必须在右侧，因为 Functor、Applicative 和 Monad 只能作用于最后一个类型参数。如果写反成 Either Double String，(>>=) 会把 String 当作正常计算结果往下传递，而把正常的 Double 当作短路错误终止管道，后续对数值做 fmap (*2) 会直接报类型不匹配。',
        wrongCode: '-- 错误顺序：Right 成了错误信息，(>>=) 会绑定 String 而短路 Double：\nsafeDiv :: Double -> Double -> Either Double String',
        rightCode: '-- 正确顺序：Left 为错误，Right 为成功结果：\nsafeDiv :: Double -> Double -> Either String Double',
      },
      code: {
        id: 'ch13-either-pipeline',
        title: 'Either String 驱动的多阶段安全计算与错误精准定位',
        description: '串联安全除法、安全开方与阈值校验，观察不同非法输入如何各自停在首个出错阶段。',
        code: `let safeDiv x 0 = Left "错误：除数不能为 0"
    safeDiv x y = Right (x / y)
    safeSqrt x
      | x < 0     = Left ("错误：不能对负数 " ++ show x ++ " 开平方")
      | otherwise = Right (sqrt x)
    checkLimit x
      | x > 100   = Left "错误：结果超出安全上限 100"
      | otherwise = Right x
    pipeline a b = Right a >>= (\`safeDiv\` b) >>= safeSqrt >>= checkLimit
in (pipeline 100 4, pipeline 100 0, pipeline (-16) 2)`,
        typeQuery: 'either',
        expectedOutput: '(Right 5.0,Left "错误：除数不能为 0",Left "错误：不能对负数 -8.0 开平方")',
      },
    },
    {
      id: 'ch13-monad-combinators',
      heading: '实用单子组合子：liftM、ap、join、filterM、foldM、<=< 与概率 Monad',
      lead: '只要一个类型实现了 Monad（或 Applicative），就可以直接复用 Control.Monad 中一整套通用高阶组合子。',
      content: [
        'Control.Monad 模块提供了一批跨所有 Monad 复用的组合子。先看历史遗留的一对：liftM :: Monad m => (a -> b) -> m a -> m b 与 ap :: Monad m => m (a -> b) -> m a -> m b。在 GHC 7.10（AMP）之前，Monad 还没有以 Functor 和 Applicative 为超类，所以标准库用 (>>=) 和 return 分别重新实现了 fmap（即 liftM）和 (<*>)（即 ap）。如今它们在语义上已分别等价于 fmap 与 (<*>)，新代码直接写 (<$>) 和 (<*>) 即可。',
        '接下来是三个高频实用组合子：第一是 join :: Monad m => m (m a) -> m a（定义为 join mm = mm >>= id），能把任意两层相同 Monad 展平（如把 [[1,2],[3,4]] 压平为 [1,2,3,4]，把 Just (Just 9) 压平为 Just 9）；第二是 filterM :: Applicative m => (a -> m Bool) -> [a] -> m [a]，它把普通 filter 的布尔谓词升级为带语境的谓词——放进 Writer 中可以边过滤边记录保留或丢弃每个元素的原因，放进 List 上下文中，一行 filterM (\\_ -> [True, False]) [1,2,3] 会让每个元素同时走“保留”与“丢弃”两条分支，直接生成整个集合的幂集（Powerset）。',
        '第三是 foldM :: (Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b，即 foldl 的单子版本。回到第十章容易崩溃的 RPN 逆波兰计算器：只要把单步折叠函数改为返回 Maybe [Double]（遇到非法数字、除零或栈元素不足即返回 Nothing），再把 foldl 替换成 foldM，原来的求值器就变成了全函数版的安全 RPN 计算器。',
        '再配合 Kleisli 组合算子 (<=<)（以及从左向右读的 (>=>)），可以把任意多个 (a -> m b) 类型的函数像纯函数 (.) 一样串联起来——例如把 n 个骑士走日函数 moveKnight 用 foldr (<=<) return (replicate n moveKnight) 动态组合成“走任意 n 步”的函数。',
        '本章末尾还展示了如何自定义一个新的 Monad：离散概率分布 newtype Prob a = Prob { getProb :: [(a, Rational)] }。在它的 Monad 实例中，join（压平“分布的分布”）把内层每个事件的条件概率乘以外层分支的概率。依据这条贴合全概率公式的规则，就可以在 do 块中直接编写多枚硬币（正常硬币与偏心硬币）的联合概率推导，让 Monad 实例自动计算所有结局的精确概率分布。',
      ],
      derivation: {
        title: '推导：为什么 filterM (\\_ -> [True, False]) [1,2] 能一行算出幂集？',
        steps: [
          {
            expression: 'filterM (\\_ -> [True, False]) [1, 2]',
            note: '对元素 1，谓词返回 [True, False]——分裂出“保留 1”与“丢弃 1”两个分支。',
          },
          {
            expression: '分支 A（保留 1）：再对 [2] 递归得 [[2], []]，头部拼 1 ==> [[1,2], [1]]',
            note: 'List Monad 将剩余元素的所有子集与决策 True 组合。',
          },
          {
            expression: '分支 B（丢弃 1）：再对 [2] 递归得 [[2], []]，不拼 1 ==> [[2], []]',
            note: '与决策 False 组合。',
          },
          {
            expression: 'List Monad 展平合并 ==> [[1,2], [1], [2], []]',
            note: '恰好是集合 {1, 2} 的全部 2² = 4 个子集（幂集）。',
          },
        ],
      },
      keyPoints: [
        'liftM == fmap，ap == (<*>)，二者在现代 GHC 中主要用于维护旧代码兼容或教学演示 Monad 蕴含 Functor/Applicative',
        'filterM 在现代 base 中约束已放宽至 Applicative m =>，比 Monad 更通用',
        'foldM 遇 Nothing / Left 立即短路，是从纯 foldl 演进到安全解析器/状态校验器的标准路线',
        'Kleisli 组合 (<=<) 与 (>=>) 让任意动态长度的 Monadic 管道可以通过 foldr 组装',
        '自定义概率分布 Monad (Prob a) 说明 Monad 不仅用于模拟副作用——任何满足压平与单位元律的结构化计算（概率、解析器、并发任务）皆可成为 Monad',
      ],
      pitfall: {
        title: '易错点：对不同种类的嵌套 Monad 直接调用 join',
        body: 'join 的类型签名是 Monad m => m (m a) -> m a，内外两层必须是完全相同的 Monad。调用 join (Just [1, 2, 3]) 会触发 GHC 编译错误“Couldn\'t match type `[]` with `Maybe`”。跨不同 Monad 组合需要借助 Monad Transformers（如 MaybeT、StateT）或显式模式匹配。',
        wrongCode: '-- 编译错误：Couldn\'t match type \'[]\' with \'Maybe\'\njoin (Just [1, 2, 3])',
        rightCode: '-- 内外同构才可 join：\njoin (Just (Just [1, 2, 3]))  -- Just [1, 2, 3]\njoin [[1, 2], [3]]           -- [1, 2, 3]',
      },
      code: {
        id: 'ch13-combinators-showcase',
        title: 'Control.Monad 组合子全景：join、filterM 幂集、foldM 与 Kleisli (<=<)',
        description: '在同一示例中运行 filterM 求幂集、foldM 遇大数短路、join 展平与 Kleisli 动态多步组合。',
        code: `let powerset = filterM (\\_ -> [True, False]) [1, 2, 3]
    binSmalls acc x = if x > 9 then Nothing else Just (acc + x)
    sumOk   = foldM binSmalls 0 [2, 8, 3, 1]
    sumFail = foldM binSmalls 0 [2, 11, 3, 1]
    flatRes = join (Just (Just "flattened"))
    inc x   = Just (x + 1)
    dbl x   = Just (x * 2)
    composed = (dbl <=< inc <=< inc) 5
in (powerset, sumOk, sumFail, flatRes, composed)`,
        typeQuery: 'filterM',
        expectedOutput: '([[1,2,3],[1,2],[1,3],[1],[2,3],[2],[3],[]],Just 14,Nothing,Just "flattened",Just 14)',
      },
      extraCodes: [
        {
          id: 'ch13-safe-rpn-and-prob',
          title: '安全 RPN 计算器（foldM）与加权概率展平（Prob Monad 直觉）',
          description: '用 foldM 改写安全 RPN 处理栈下溢与除零，并演示离散概率分布“分布的分布”按条件概率相乘展平（joinProb）。',
          code: `let step (x:y:ys) "+" = Just ((y + x) : ys)
    step (x:y:ys) "-" = Just ((y - x) : ys)
    step (x:y:ys) "*" = Just ((y * x) : ys)
    step (0:_:_)  "/" = Nothing
    step (x:y:ys) "/" = Just ((y / x) : ys)
    step xs num       = if all (\`elem\` "0123456789.") num then Just ((read num :: Double) : xs) else Nothing
    safeRPN s = case foldM step [] (words s) of { Just [res] -> Just res; _ -> Nothing }
    joinProb outer = [(x, p * q) | (inner, p) <- outer, (x, q) <- inner]
    twoCoins = joinProb [([("HH", 0.5), ("HT", 0.5)], 0.5), ([("TH", 0.5), ("TT", 0.5)], 0.5)]
in (safeRPN "10 4 3 + 2 * -", safeRPN "10 0 /", safeRPN "10 +", twoCoins)`,
          displayCode: `let step (x:y:ys) "+" = Just ((y + x) : ys)
    step (x:y:ys) "-" = Just ((y - x) : ys)
    step (x:y:ys) "*" = Just ((y * x) : ys)
    step (0:_:_)  "/" = Nothing
    step (x:y:ys) "/" = Just ((y / x) : ys)
    step xs num
      | all (\`elem\` "0123456789.") num = Just ((read num :: Double) : xs)
      | otherwise                      = Nothing
    safeRPN s =
      case foldM step [] (words s) of
        Just [res] -> Just res
        _          -> Nothing
    joinProb outer =
      [(x, p * q) | (inner, p) <- outer, (x, q) <- inner]
    twoCoins =
      joinProb
        [ ([("HH", 0.5), ("HT", 0.5)], 0.5)
        , ([("TH", 0.5), ("TT", 0.5)], 0.5)
        ]
in ( safeRPN "10 4 3 + 2 * -"
   , safeRPN "10 0 /"
   , safeRPN "10 +"
   , twoCoins
   )`,
          typeQuery: 'foldM',
          expectedOutput: '(Just (-4.0),Nothing,Nothing,[("HH",0.25),("HT",0.25),("TH",0.25),("TT",0.25)])',
        },
      ],
    },
  ],
  pitfallsSummary: [
    {
      title: 'Writer 切忌左结合追加普通列表 [a]',
      detail: '左结合 (((a ++ b) ++ c) ++ d) 会退化为 O(n²)，应配合 Difference List（[a] -> [a]）或 Data.Sequence.Seq 实现 O(1) 追加。',
    },
    {
      title: 'State Monad 是纯函数封装，不是可变内存',
      detail: 'State s a 只是 s -> (a, s) 的包装，每次“状态更新”实际都是把新状态值作为参数传给下一步函数。',
    },
    {
      title: 'Either e a 的错误类型固定在左侧',
      detail: 'Monad 实例固定左参数 e 并对右参数 a 做绑定与映射，切记 Left 表示错误、Right 表示正确结果。',
    },
    {
      title: 'join 只能压平两层同构 Monad',
      detail: 'm (m a) -> m a 要求内外层完全相同；不同 Monad 嵌套需使用 Monad Transformer（如 MaybeT / StateT）。',
    },
  ],
  takeaways: [
    '能清楚区分 Writer（只写追加日志 (a, w)）、Reader（只读共享配置 r -> a）与 State（读写接力状态 s -> (a, s)）的数据流方向，并按场景选用。',
    '理解为什么左结合拼接列表会退化为 O(n²)，以及差分列表如何用函数组合 (.) 实现 O(1) 追加和 O(n) 展平。',
    '知道 Either e a 与 Maybe a 短路规则完全一致，但 Either 保留了首个出错步骤的 Left e 诊断信息，适合多错误分支的业务管道。',
    '能熟练运用 join、filterM、foldM 与 Kleisli 组合 (<=<) 将普通高阶函数升级为带上下文的安全计算（如安全 RPN 计算器与任意步数搜索）。',
    '理解自定义概率分布 Monad (Prob a) 的核心在于按全概率公式定义 join，从而意识到 Monad 同样适用于领域建模而非仅限于副作用。',
  ],
  nextChapterPreview:
    '下一章将转向纯函数式数据结构 Zipper：在零可变指针的前提下实现不可变树、列表与多叉文件系统的 O(1) 局部游走与编辑，并把导航操作与 Maybe Monad 结合以消除越界崩溃。',
  quizzes: [
    {
      id: 'ch13-q1',
      question: '为什么在 Writer Monad 中高频使用左结合拼接普通列表 [String] 会产生性能问题，而 Difference List 能解决它？',
      options: [
        '因为列表不支持 Monoid，而差分列表支持',
        '因为左结合 (++) 每次都要重头遍历左侧已累积链表导致 O(n²)，而差分列表用函数组合 (.) 实现 O(1) 追加并在最终喂入 [] 时 O(n) 线性构建',
        '因为差分列表底层调用了 C 语言的原地指针修改',
        '因为差分列表会自动丢弃重复的日志条目',
      ],
      correctIndex: 1,
      hint: '回忆单向链表的 (++) 复杂度取决于左侧列表长度，而函数组合 (f . g) 延迟到应用 [] 时按右结合展开。',
      explanation:
        '左结合 (((a ++ b) ++ c) ++ d) 每次都遍历左侧整条链表，总开销 O(n²)；差分列表将列表编码为 (xs ++)，拼接变为 (.)（O(1)），最终传入 [] 时按右结合线性构造，总开销 O(n)。',
    },
    {
      id: 'ch13-q2',
      question: '在 State s a（即 s -> (a, s) 的包装）中，原语 get 的定义等价于下面哪一项？',
      options: [
        '\\s -> ((), s)',
        '\\s -> (s, ())',
        '\\s -> (s, s)',
        '\\s -> (s, [])',
      ],
      correctIndex: 2,
      hint: 'get 既要把当前状态作为“返回值 a”交出去，又不能破坏或丢失当前状态本身。',
      explanation:
        'get = state (\\s -> (s, s))：将当前状态复制一份放到二元组左项（供 <- 绑定读取），同时原样保留到二元组右项作为后续步骤的状态。',
    },
    {
      id: 'ch13-q3',
      question: '表达式 filterM (\\_ -> [True, False]) [1, 2] 在 GHCi 中的求值结果是？',
      options: [
        '[[1, 2]]',
        '[[1, 2], [1], [2], []]',
        '[True, False, True, False]',
        '[[1], [2]]',
      ],
      correctIndex: 1,
      hint: '在列表非确定性上下文中，每个元素都会同时走“保留 (True)”与“丢弃 (False)”两条分支。',
      explanation:
        'filterM 对列表中的每个元素应用谓词 \\_ -> [True, False]，产生 2^n 条分支组合，恰好返回输入列表的完整幂集 [[1,2],[1],[2],[]]。',
      codeCheck: 'filterM (\\_ -> [True, False]) [1, 2]',
    },
  ],
  exercises: [
    {
      prompt: '使用 foldM 编写一个安全累乘函数 prodLimit :: [Int] -> Maybe Int：依次将列表元素相乘（初始值 1），但一旦乘积超过 100 立刻返回 Nothing。',
      hint: '定义步进函数 step acc x = if acc * x > 100 then Nothing else Just (acc * x)，再用 foldM step 1 驱动。',
      solution:
        'prodLimit :: [Int] -> Maybe Int\nprodLimit = foldM (\\acc x -> if acc * x > 100 then Nothing else Just (acc * x)) 1',
      ghciCode: 'let prodLimit = foldM (\\acc x -> if acc * x > 100 then Nothing else Just (acc * x)) 1 in (prodLimit [2, 3, 5], prodLimit [2, 10, 8])',
    },
    {
      prompt: '使用 Reader（函数 Monad (->) r）编写一个函数 stats :: [Int] -> (Int, Int, Int)，在不显式写参数 xs 的情况下，用 do 块或 Applicative 同时计算列表的 (长度, 总和, 最大值)。',
      hint: '在 ((->) [Int]) 中，length、sum、maximum 都是读取同一列表的 Reader 动作。',
      solution:
        'stats :: [Int] -> (Int, Int, Int)\nstats = do { l <- length; s <- sum; m <- maximum; return (l, s, m) }',
      ghciCode: 'let stats = do { l <- length; s <- sum; m <- maximum; return (l, s, m) } in stats [3, 9, 2, 14, 7]',
    },
    {
      prompt: '使用 Kleisli 组合算子 (<=<) 与 foldr，写出一个通用函数 inMany :: Int -> (Int, Int) -> [(Int, Int)]，计算国际象棋骑士走任意 n 步所能到达的所有位置。',
      hint: '用 replicate n moveKnight 生成 n 个单步函数列表，再用 foldr (<=<) return 组合成一个复合 Kleisli 函数。',
      solution:
        'inMany :: Int -> KnightPos -> [KnightPos]\ninMany n start = return start >>= foldr (<=<) return (replicate n moveKnight)',
    },
  ],
};
