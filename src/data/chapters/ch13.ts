import type { Chapter } from '../../types/haskell';

export const ch13: Chapter = {
  id: 13,
  slug: 'for-a-few-monads-more',
  partNumber: '第 13 章',
  lyahTitle: 'For a Few Monads More',
  title: '再来看看更多 Monad',
  subtitle: 'Writer 与差分列表、Reader、State、Either 与 Control.Monad 实战组合子',
  stage: 'monads-structures',
  stageLabel: '第四阶段 · Monad 家族与不可变结构',
  difficulty: '核心难点',
  readingMinutes: 30,
  summary:
    '从 Maybe 与 List 出发，全面解锁真实工程中最核心的四大标准 Monad 武器库：用 Writer 携带 Monoid 审计日志并用 Difference List 消除 O(n²) 拼接瓶颈；用 Reader ((->) r) 优雅共享只读配置；用 State (s -> (a, s)) 在零可变变量的前提下线程化传递状态（栈与随机数）；用 Either e 取代无声失败。最后集齐 Control.Monad 瑞士军刀（liftM、ap、join、filterM、foldM、<=<），打造安全 RPN 计算器并窥见自定义概率分布 Monad 的设计美学。',
  epigraph: {
    quote: '日志、只读配置、可变状态、带诊断信息的异常——命令式语言里各自为政的语言特性，在 Haskell 中统统收敛为同一个 Monad 接口。',
    source: '《Haskell 趣学指南》第十三章导读',
  },
  learningGoals: [
    '理解 Writer w a 的本质 (a, w) 与 Monoid 日志约束，掌握 gcd\' 日志追踪与 Difference List ([a] -> [a]) 的 O(1) 追加优化',
    '掌握 Reader Monad（原型即为函数 (->) r）如何通过 ask、local、runReader 消除层层透传配置参数的样板代码',
    '理解 State s a 的核心模型 s -> (a, s)，能用 get、put、runState 实现纯函数栈操作与随机数状态传递',
    '善用 Either e 作为携带错误上下文的短路 Monad，理解其相比 Maybe 的工程优势',
    '熟练运用 liftM、ap、join、filterM（一行求幂集）、foldM（安全 RPN）与 Kleisli 组合 (<=<)，并能构思自定义概率分布 Monad',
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
      heading: 'Writer Monad 与 Difference Lists：纯函数日志审计与 O(1) 追加',
      lead: '想在不引入 IO 的纯算法里记录每一步的调试轨迹或计费总额？让返回值随身带上一个 Monoid “小账本”吧。',
      content: [
        '假设我们希望一边计算两个数的最大公约数 gcd，一边把每一步的余数推导过程完整记入日志，同时保持函数 100% 纯粹（不调用 putStrLn）。最朴素的想法是让函数返回二元组 (a, [String])，但每调用一步就得手动拆开元组并用 (++) 拼接新旧日志，繁琐且极易遗漏。',
        'Control.Monad.Trans.Writer（在 transformers/mtl 中，type Writer w = WriterT w Identity）将这一模式抽象为标准的 Writer w a。它唯一的约束是日志类型 w 必须是 Monoid：return x 生成 (x, mempty)（附带空日志），tell w 生成 ((), w)（写入一条日志但不产出业务值），而 (>>=) 在把值 x 传给下一步计算的同时，自动用 (<>) 把旧日志 v 与新日志 v\' 拼接成 v <> v\'！不仅能记录字符串列表，只要把 w 换成 Sum Int，就能顺手统计每步的耗时或开销！',
        '然而，《Haskell 趣学指南》紧接着抛出了一个极具含金量的性能警示：在 Writer [String] 中，如果用左结合的方式反复拼接列表（例如倒计时递归先递归再 tell，形成 (((a ++ b) ++ c) ++ d)），由于标准链表 (++) 每次都需要完整遍历左侧列表，总时间复杂度会急剧恶化为 O(n²)！',
        '解决这一顽疾的绝妙数据结构叫做差分列表（Difference List，newtype DiffList a = DiffList { getDiffList :: [a] -> [a] }）。它不直接存列表 xs，而是存一个“在任意尾部前面拼接 xs”的函数 (xs ++)。神奇的是，两个差分列表的拼接就是普通的函数组合 (.)：f <> g = DiffList (f . g)！无论按左结合还是右结合拼接一万次，每次追加都只是 O(1) 构造一个函数闭包，最后调用 fromDiffList（即喂入空列表 []）时，整条链表一次性从右向左线性 O(n) 生成！',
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
          'Writer 让“产出值”与“附带审计日志/累加指标”彻底正交：业务算法保持纯函数可测性，而日志合并规则完全由 Monoid 实例决定。',
      },
      derivation: {
        title: '性能本质剖析：左结合列表 (++) O(n²) vs 差分列表 (.) O(n)',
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
            note: '依据函数组合定义 (f . g) x = f (g x)，求值时自动按右结合展开！',
          },
          {
            expression: '([1]++) (([2]++) (([3]++) (([4]++) [])))  ==>  1 : 2 : 3 : 4 : []',
            note: '每个元素仅访问一次，严格 O(n) 时间完成全部构建！',
          },
        ],
      },
      keyPoints: [
        'Writer w a 的核心操作：runWriter :: Writer w a -> (a, w)、tell :: w -> Writer w ()、writer :: (a, w) -> Writer w a',
        '日志类型 w 不仅限于 [String]，可以是 Sum Int、Product Double、DiffList String、Seq Text 等任何 Monoid',
        '在真实生产工程中，除了 DiffList，也常使用 Data.Sequence.Seq（O(1) 两端追加）或 Control.Monad.Trans.Writer.CPS 避免严格性与空间泄漏问题',
      ],
      pitfall: {
        title: '性能陷阱：切勿在高频循环中对 Writer [a] 做左结合追加',
        body: '此外，标准懒惰版 Control.Monad.Trans.Writer.Lazy 在循环几百万次 tell 时还容易在日志元组第二分量上堆积深层 Thunk 导致内存暴涨。工程上推荐改用 Control.Monad.Trans.Writer.CPS 或 Writer.Strict 搭配 DList / Seq。',
      },
      code: {
        id: 'ch13-writer-gcd',
        title: '纯函数 Writer 模型实战：带完整推导日志的欧几里得 gcd\'',
        description: '直接写出 Writer 的核心原语 (returnW / tellW / bindW) 揭示其底层 (a, [String]) 本质，并追踪 gcd\' 8 3 的每一步余数日志。',
        code: `let returnW x = (x, [])
    tellW msg = ((), [msg])
    bindW (a, log1) k = let (b, log2) = k a in (b, log1 ++ log2)
    gcdLog a b
      | b == 0    = bindW (tellW ("Finished with " ++ show a)) (\\_ -> returnW a)
      | otherwise = bindW (tellW (show a ++ " mod " ++ show b ++ " = " ++ show (a \`mod\` b)))
                          (\\_ -> gcdLog b (a \`mod\` b))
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
      heading: 'Reader Monad ((->) r)：隐式共享只读环境的优雅组合',
      lead: '第十一章我们发现函数 ((->) r) 是 Functor 和 Applicative；其实它还是一个极其优雅的 Monad——被称为 Reader Monad！',
      content: [
        '在大型应用中，往往有几十个底层纯函数都需要读取同一份只读配置（例如数据库连接参数、主题色、超时阈值、用户上下文 Env）。如果不用 Reader，你就不得不把 env 当作第一个参数一层又一层地手动透传给每一个辅助函数，让签名充斥着毫无业务价值的“管道噪音”。',
        '看看函数类型 ((->) r) 的 Monad 实例是如何妙手回春的：return x = \\_ -> x（忽略环境，恒返回 x）；h >>= f = \\w -> f (h w) w！请把这行定义多读两遍：当最终环境 w 传入时，先把它喂给 h 得到中间结果 (h w)，再把中间结果喂给 f，同时把同一份只读环境 w 再次交给 f (h w)！',
        '于是，在函数 Monad 的 do 块中（如 addStuff = do { a <- (*2); b <- (+10); return (a + b) }），(*2) 和 (+10) 就像是两个各自读取共享环境 r 的“只读任务”：当你最后调用 addStuff 3 时，3 会同时流进 (*2) 产出 a = 6、流进 (+10) 产出 b = 13，最终汇总出 19！在 Control.Monad.Trans.Reader 中，这一机制被封装为 Reader r a，并提供了 ask（获取完整环境）、asks f（用投影函数提取环境中的某个字段）、local g m（在局部子计算中临时修改环境视图，离开后自动复原）与 runReader（注入环境并求值）。',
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
-- 或者直接用局部修改环境：local (\\c -> c { prefix = "[DRAFT]" }) renderPage`,
        insight:
          'Reader 就是纯函数式世界里的“编译期类型安全依赖注入（Dependency Injection）”：无需全局单例或运行时反射，仅靠类型签名就能声明整棵调用树依赖何种只读环境。',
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
            note: 'return (6 + 13) 忽略环境直接返回 19！',
          },
        ],
      },
      keyPoints: [
        '((->) r) 的 Monad 实例：return x = \\_ -> x；(h >>= f) r = f (h r) r',
        'Control.Monad.Trans.Reader 常用三件套：ask（读整个环境）、asks selector（读字段）、local transform action（局部变换环境）',
        '当各子步骤之间没有值依赖时，Reader 用 Applicative 写法（如 (+) <$> (*2) <*> (+10)）比 do 块更简洁',
      ],
      code: {
        id: 'ch13-reader-env',
        title: '函数即 Reader Monad：共享只读整数与配置元组',
        description: '利用 GHCi 原生支持的 ((->) r) Monad 实例，体验隐式共享同一输入参数与多字段只读配置。',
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
      heading: 'State Monad：纯函数式状态线程化（栈操作与随机数）',
      lead: '没有可变变量，如何优雅地写栈操作、图遍历、编译器符号表或伪随机数生成器？答案是：把状态变化本身封装成一等函数 s -> (a, s)。',
      content: [
        '在第九章生成多个随机数时，我们曾尝过手工传递状态的苦头：let (c1, g1) = random g0; (c2, g2) = random g1; (c3, g3) = random g2。这种“状态线程化（State Threading）”样板既冗长又危险——只要手抖把 g2 错写成 g1，编译器完全不会报警，却会悄悄产生重复的随机数！',
        'State Monad 一针见血地消除了这个隐患。它的核心定义简单到令人难以置信：newtype State s a = State { runState :: s -> (a, s) }。请看清楚：一个 State s a 的值并不是“当前状态本身”，而是一个“接收旧状态 s，计算并返回 (结果值 a, 新状态 s) 的状态转换器”！',
        '它的 (>>=) 定义就像把两节传送带首尾相连：先用初始状态 s 运行第一个状态转换器 h 得到 (a, newState)，再把结果 a 喂给 f 得到下一个转换器 g，最后自动把 newState 喂给 g！开发者全程再也不用手动命名 s1、s2、s3！标准库贴心地提供了三个基本原语：get = state (\\s -> (s, s))（读取当前状态作为结果且不改变状态）、put newState = state (\\_ -> ((), newState))（覆盖为新状态）、modify f = state (\\s -> ((), f s))（按函数更新状态）。',
        '以经典的栈（type Stack = [Int]）操作为例：pop 从栈顶弹出元素并返回剩余栈，push a 将元素压入栈顶并返回 ()。借助 State Monad，连续执行“压入 3 → 弹出 → 再弹出”只需像写自然语言一样写进 do 块，最后通过 runState stackManip [5, 8, 2] 注入初始栈，就能纯粹、可复现地得到最终 (弹出值, 新栈)！',
      ],
      imperativeContrast: {
        title: '连续栈操作：手工传递 s1/s2/s3 vs State Monad 自动线程化',
        imperativeLabel: '纯函数手工传参（极易写错下标）',
        imperative: `stackManip :: Stack -> (Int, Stack)
stackManip stack =
  let ((), newStack1) = push 3 stack
      (a,  newStack2) = pop newStack1
  in  pop newStack2  -- 只要不小心把 newStack1 写成 stack 就埋下隐蔽 Bug！`,
        haskell: `-- State Monad 自动接力传递每一步的新状态：
stackManip :: State Stack Int
stackManip = do
  push 3
  _ <- pop
  pop
-- 注入初始栈运行：runState stackManip [5, 8, 2]  ==>  (5, [8, 2])`,
        insight:
          'State Monad 并没有打破 Haskell 的纯度——它没有修改任何一块内存！它只是用高阶函数把“旧状态 → 新状态”的接力棒藏进了 (>>=) 的胶水里，既保留了引用透明与时间旅行调试能力，又获得了命令式般的书写手感。',
      },
      derivation: {
        title: '推导：State s a 的 (>>=) 如何自动完成状态接力？',
        steps: [
          {
            expression: 'newtype State s a = State { runState :: s -> (a, s) }',
            note: 'State 是一个封装了状态转移函数的单子。',
          },
          {
            expression: 'return x = State $ \\s -> (x, s)',
            note: '注入纯值 x，同时原封不动保留当前状态 s。',
          },
          {
            expression: 'h >>= f = State $ \\s -> let (a, newState) = runState h s in runState (f a) newState',
            note: '先用 s 跑 h 拿到 (a, newState)，再把 newState 无缝喂给 f a！',
          },
          {
            expression: 'runState (push 3 >> pop >> pop) [5,8,2]  ==>  ((),[3,5,8,2]) -> (3,[5,8,2]) -> (5,[8,2])',
            note: '全程无任何可变内存，同一初始栈跑一万次结果都完全一致。',
          },
        ],
      },
      keyPoints: [
        'State s a 本质上是函数 s -> (a, s)；runState 负责供给初始状态并取出 (结果, 终态)',
        '配套辅助函数：evalState 只取最终结果 a，execState 只取最终状态 s',
        '在 get / put / modify 之上，随机种子 StdGen 传递也能直接写成 randomSt = state random，三连抛硬币变成 (,,) <$> randomSt <*> randomSt <*> randomSt',
      ],
      pitfall: {
        title: '认知陷阱：误以为 State Monad 底层使用了可变内存指针',
        body: 'State Monad 是 100% 纯函数式的，没有任何 IO 或内存覆写——它的全部秘密只是把 s -> (a, s) 函数串成闭包。如果你确实需要 O(1) 就地可变数组性能（且局部对外保持纯接口），Haskell 另有 ST Monad（Control.Monad.ST）与 STRef / STUArray 专门胜任。',
      },
      code: {
        id: 'ch13-state-stack',
        title: '纯函数 State 引擎：手写 State 原语运行栈操作 stackManip',
        description: '直接用 s -> (a, s) 写出 returnS、bindS、getS、putS，完整执行 LYAH 经典的 push/pop/stackStuff 栈变换！',
        code: `let returnS x = \\s -> (x, s)
    bindS m k = \\s -> let (a, s') = m s in k a s'
    getS      = \\s -> (s, s)
    putS s'   = \\_ -> ((), s')
    pop       = bindS getS (\\(x:xs) -> bindS (putS xs) (\\_ -> returnS x))
    push a    = bindS getS (\\xs -> putS (a:xs))
    stackManip = bindS (push 3) (\\_ -> bindS pop (\\_ -> pop))
    stackStuff = bindS pop (\\a -> if a == 5 then push 5 else bindS (push 3) (\\_ -> push 8))
in (stackManip [5, 8, 2], stackStuff [9, 0, 2, 1, 0])`,
        typeQuery: 'runState',
        expectedOutput: '((5,[8,2]),((),[8,3,0,2,1,0]))',
      },
    },
    {
      id: 'ch13-either-error',
      heading: 'Either e 错误处理 Monad：带着诊断信息优雅短路',
      lead: 'Maybe 告诉你“失败了”，但生产系统往往还想追问一句：“究竟是哪一步、因为什么原因失败的？”',
      content: [
        '在真实业务逻辑中，Maybe 往往显得过于沉默——当整条十步校验管道最终返回 Nothing 时，调用方根本无从得知是“除零错误”“负数开方”“字段缺失”还是“权限不足”。',
        'Either e a 完美解决了这个痛点：它有两个构造子，Left e 承载错误值（例如 String 错误消息或自定义的 AppError 代数数据类型），Right a 承载成功计算的结果。当固定左侧错误类型 e 后，Either e 就是一个标准的 Monad：return x = Right x；Left err >>= _ = Left err（遇到首个错误即刻短路，精准保留第一现场的错误原因）；Right x >>= f = f x（成功则继续向下一站传递）。',
        '相比传统语言的 try/catch 异常机制，Either e 最大的优势在于“错误显式编码在类型签名中”：阅读 parseOrder :: RawInput -> Either ParseError Order 的一瞬间，编译器就强制调用方必须正视并处理失败分支（通过模式匹配、either 消除子或继续 (>>=) 传播），绝不会漏接一个隐藏的未检查异常导致线上崩溃。',
      ],
      keyPoints: [
        '按 Haskell 社区铁律：Left 表示失败（Left = Wrong），Right 表示成功（Right = Correct）',
        '工程实践中建议将左侧错误类型 e 定义为专属 ADT（如 data CalcError = DivByZero | NegativeSqrt | BadToken String），而非裸 String，便于模式匹配与国际化',
        'Control.Monad.Except（ExceptT）允许将 Either 的短路错误语义与 IO、State、Reader 等其他 Monad 叠加组合',
      ],
      pitfall: {
        title: '易错点：记反 Either 的类型参数顺序',
        body: 'Either e a 中，错误类型 e 必须在左侧，正常值类型 a 必须在右侧！因为 Functor、Applicative 和 Monad 只能作用于最后一个类型参数。如果写反成 Either Result Error，那么 (>>=) 会把 Error 当作正常值往下传递而把 Result 当作短路错误！',
        wrongCode: '-- 错误顺序！Right 成了错误信息：\nsafeDiv :: Double -> Double -> Either Double String',
        rightCode: '-- 正确顺序：Left 为错误，Right 为成功结果：\nsafeDiv :: Double -> Double -> Either String Double',
      },
      code: {
        id: 'ch13-either-pipeline',
        title: 'Either String 驱动的多阶段安全计算与错误精准定位',
        description: '串联安全除法、安全开方与阈值校验，观察不同非法输入如何各自精准停在首个出错阶段。',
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
      lead: '掌握了 Monad 接口本身，就等于免费获得了 Control.Monad 里一整套适用于所有 Monad 的通用高阶算法！',
      content: [
        'Control.Monad 模块提供了一批跨所有 Monad 复用的强大组合子。先看历史遗留的一对：liftM :: Monad m => (a -> b) -> m a -> m b 与 ap :: Monad m => m (a -> b) -> m a -> m b。在 GHC 7.10（AMP）之前，Monad 还没有以 Functor 和 Applicative 为超类，所以库作者用 (>>=) 和 return 分别重新实现了 fmap（即 liftM）和 (<*>)（即 ap）。如今它们在语义上已分别等价于 fmap 与 (<*>)，新代码直接写 (<$>) 和 (<*>) 即可。',
        '接下来是三大真正惊艳的瑞士军刀：第一是 join :: Monad m => m (m a) -> m a（定义为 join mm = mm >>= id），能把任意两层相同 Monad 展平（如把 [[1,2],[3,4]] 压平为 [1,2,3,4]，把 Just (Just 9) 压平为 Just 9）；第二是 filterM :: Applicative m => (a -> m Bool) -> [a] -> m [a]，它把普通 filter 的布尔谓词升级为带语境的谓词——如果放进 Writer 中，它能边过滤边记录为何保留或丢弃每个元素；如果放进 List 上下文中，一行 filterM (\\_ -> [True, False]) [1,2,3] 就能因为每个元素同时探索“选”与“不选”两个平行宇宙，瞬间生成整个集合的幂集（Powerset）！',
        '第三是 foldM :: (Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b，即 foldl 的 Monadic 升级版。回到第十章脆弱的 RPN 逆波兰计算器：只要把单步折叠函数升级为返回 Maybe [Double]（遇到非法数字或栈元素不足即返回 Nothing），再把 foldl 替换成 foldM，原来会在非法输入时崩溃的程序立刻蜕变为坚不可摧的安全 RPN 求值器！',
        '再配合 Kleisli 组合算子 (<=<)（以及从左向右读的 (>=>)），你可以把任意多个 (a -> m b) 类型的函数像纯函数 (.) 一样无缝串联——例如把 n 个骑士走日函数 moveKnight 用 foldr (<=<) return (replicate n moveKnight) 动态组合成“走任意 n 步”的函数！',
        '书的末尾更进一步展示了如何从零发明一个全新的自定义 Monad：离散概率分布 newtype Prob a = Prob { getProb :: [(a, Rational)] }。在它的 Monad 实例中，join（压平“分布的分布”）的做法是把内层每个事件的条件概率乘以外层分支的概率！只需这一条自然贴合全概率公式的规则，你就能直接在 do 块中编写多枚硬币（正常硬币 + 灌铅硬币）的联合概率推导，让类型系统自动为你算出所有结局的精确概率分布！',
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
            note: '恰好是集合 {1, 2} 的全部 2² = 4 个子集（幂集）！',
          },
        ],
      },
      keyPoints: [
        'liftM == fmap，ap == (<*>)，二者在现代 GHC 中主要用于维护旧代码兼容或教学演示 Monad 蕴含 Functor/Applicative',
        'filterM 在现代 base 中约束已放宽至 Applicative m =>，比 Monad 更通用',
        'foldM 遇 Nothing / Left 立即短路，是从纯 foldl 演进到安全解析器/状态校验器的标准路线',
        'Kleisli 组合 (<=<) 与 (>=>) 让任意动态长度的 Monadic 管道可以通过 foldr 组装',
        '自定义概率分布 Monad (Prob a) 证明了 Monad 绝不仅限于“副作用”——任何满足压平与单位元律的结构化计算（概率、解析器、并发任务）皆可成为 Monad',
      ],
      pitfall: {
        title: '易错点：对不同种类的嵌套 Monad 试图直接调用 join',
        body: 'join 的类型签名是 Monad m => m (m a) -> m a，内外两层必须是完全相同的 Monad！你可以 join (Just (Just 3)) 或 join [[1,2],[3]]，但绝不能 join (Just [1,2]) 或 join [Just 1, Nothing]——跨不同 Monad 组合需要借助 Monad Transformers（如 MaybeT、StateT）或显式模式匹配。',
        wrongCode: '-- 编译错误！外层是 Maybe，内层是 []，类型不匹配：\njoin (Just [1, 2, 3])',
        rightCode: '-- 内外同构才可 join：\njoin (Just (Just [1, 2, 3]))  -- Just [1, 2, 3]\njoin [[1, 2], [3]]           -- [1, 2, 3]',
      },
      code: {
        id: 'ch13-combinators-showcase',
        title: 'Control.Monad 组合子全景：join、filterM 幂集、foldM 与 Kleisli (<=<)',
        description: '在一格代码里直接运行 filterM 一行求幂集、foldM 遇大数短路、join 展平与 Kleisli 动态多步组合！',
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
      detail: 'State s a 仅仅是 s -> (a, s) 的语法糖，所有“状态更新”本质都是把新状态值作为参数传给下一步函数。',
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
      question: '在 State s a（本质为 s -> (a, s)）中，原语 get 的定义等价于下面哪一项？',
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
      hint: '在 ((->) [Int]) 中，length、sum、maximum 都是读取同一列表的 Reader 动作！',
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
