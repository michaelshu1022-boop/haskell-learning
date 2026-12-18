import type { Chapter } from '../../types/haskell';

export const ch09: Chapter = {
  id: 9,
  slug: 'input-and-output',
  partNumber: '第 09 章',
  lyahTitle: 'Input and Output',
  title: '输入与输出（IO）',
  subtitle: '纯净世界与副作用边界、do 块、return 真相、文件流、随机数状态与 ByteString',
  stage: 'abstractions',
  stageLabel: '第三阶段 · 类型抽象与代数结构',
  difficulty: '进阶',
  readingMinutes: 25,
  summary:
    '一门完全纯函数式的语言，如果永远不能读取键盘、写文件或发网络请求，就只是一台发烫的精密计算器。本章揭示 Haskell 如何在不牺牲引用透明的前提下与真实世界交互：把 IO 动作建模为第一等「效应蓝图」IO a，彻底纠偏 return 的常见误解，掌握高阶 IO 组合子、惰性文件流 interact / withFile、纯随机数状态传递，以及高性能 ByteString 与异常边界设计。',
  epigraph: {
    quote: 'Haskell 并不消灭副作用；它用 IO 类型筑起一道类型安全的玻璃墙，把纯净逻辑与真实世界清晰隔开。',
    source: 'Learn You a Haskell for Great Good! · Ch.9',
  },
  learningGoals: [
    '理解 IO a 的核心心智模型：IO 值不是副作用的执行本身，而是描述副作用的纯「动作蓝图」',
    '熟练使用 do 块、<- 动作解包与 let 纯绑定，践行「纯净核心 + 薄 IO 外壳」架构',
    '彻底纠正对 return 的命令式误解，掌握 when、sequence、mapM、mapM_、forever、forM 等控制组合子',
    '掌握 getContents、interact、withFile、readFile/writeFile 处理字符流与安全释放文件句柄',
    '理解命令行参数分发、System.Random 纯随机数状态传递直觉、ByteString 性能优势与异常边界',
  ],
  hackageRefs: [
    'typeclass-functor',
    'typeclass-monad',
    'prelude-map',
    'prelude-compose',
    'prelude-apply',
  ],
  sections: [
    {
      id: 'pure-world-and-io',
      heading: '纯洁世界与现实交互：IO a 是「蓝图」而非副作用本身',
      lead: '为什么 putStrLn "hello" 的类型是 IO ()，而不是像 C 语言那样返回一个 void？',
      content: [
        '在 Haskell 问世之初，最大的哲学难题是：纯函数要求「相同输入永远产生相同输出，且不改变外部世界」；可读取用户输入 getLine 每次调用显然会返回不同字符串，打印屏幕 putStrLn 也实实在在改变了终端像素。这两件事难道不是水火不容吗？',
        'Haskell 的回答堪称天才：区分「构造一个动作的描述」与「真正执行这个动作」。putStrLn :: String -> IO () 依然是一个 100% 纯粹的函数！只要你传入 "hello"，它每次都确定性地返回同一份类型为 IO () 的「蓝图值」（可以想象成一张写着「待会儿在屏幕打印 hello」的施工工单）。把两份 putStrLn 放进元组或列表里，屏幕上一个字符都不会出现——直到你把它拼装进程序唯一入口 main :: IO ()，交给 Haskell 运行时系统（RTS），RTS 才会按蓝图顺序真正与操作系统交互。',
        '为了把多个 IO 动作首尾串联成一个更大的 IO 动作，Haskell 提供了 do 语法块。在 do 块中，使用箭头 name <- getLine 从一个 IO String 动作里「取出执行后得到的纯 String 值」，绑定给局部变量 name；而如果要对已经取出的纯值做纯函数计算（例如大写的名字），绝不需要也不应该用 <-，而是使用普通的 let bigName = map toUpper name（注意在 do 块里的 let 不需要写 in）。',
        '这就自然引出了 Haskell 工程界最推崇的架构模式——「纯净核心，极薄外壳」（Functional Core, Imperative Shell）：尽可能把所有业务解析、校验、转换都写成不带 IO 的纯函数，只在 main 边缘薄薄一层 do 块里负责读入数据、调用纯函数、写出结果。这样的程序几乎 95% 的代码都能脱离磁盘与终端直接单元测试！',
      ],
      imperativeContrast: {
        title: '副作用随处发生 vs 类型隔离的 IO 外壳',
        imperativeLabel: 'Python（副作用可藏在任意函数中）',
        imperative: `def format_greeting():
    name = input("Name: ")  # 隐藏的 IO 副作用，难以纯测试
    print(f"Hello, {name.upper()}!")`,
        haskell: `-- 纯净核心：零副作用，极易测试
formatGreeting :: String -> String
formatGreeting name = "Hello, " ++ map toUpper name ++ "!"

-- 极薄 IO 外壳：类型签名明确宣告 IO ()
main :: IO ()
main = do
  putStrLn "Name:"
  name <- getLine
  putStrLn (formatGreeting name)`,
        insight:
          '在 Haskell 里，只要一个函数类型签名不含 IO，编译器就在数学上担保它绝不可能偷偷发网络请求、删文件或读取环境变量。',
      },
      keyPoints: [
        'IO a 代表一个「执行后会与外界交互并最终产出类型 a 结果」的动作蓝图；() 表示无有用返回值（Unit）',
        'do 块将多个 IO 动作按顺序粘合，最后一行表达式的类型决定整个 do 块的类型',
        '在 do 块中：<- 用于绑定 IO 动作的产出值；let 用于绑定纯表达式结果（无需 in）',
        '绝不能把 IO String 当成普通 String 传给纯函数（如 "Hi " ++ getLine 会直接类型报错），必须先用 <- 取出',
      ],
      code: {
        id: 'ch9-io-blueprint',
        title: '纯净核心 + 顺序 IO 动作演练',
        description: '演示用纯函数构造问候语，并在 do 块中顺序组合多个 putStrLn 动作（离线 GHCi 直接执行 IO 输出）。',
        code: `formatGreeting name = "Hello, " ++ map toUpper name ++ "!"
do { putStrLn "=== Pure Core + IO Shell ==="; putStrLn (formatGreeting "haskell"); putStrLn (formatGreeting "world") }`,
        typeQuery: 'putStrLn',
        expectedOutput: '=== Pure Core + IO Shell ===\nHello, HASKELL!\nHello, WORLD!',
      },
    },
    {
      id: 'io-combinators-and-return',
      heading: '核心 IO 动作与控制组合子：return 纠偏、when、sequence 与 mapM',
      lead: '请立刻忘掉 C/Java/Python 里的 return！在 Haskell 中，return 根本不会中止函数执行。',
      content: [
        '几乎每一位从命令式语言转来的初学者，都会在第一次见到 Haskell 的 return 时产生严重误解。如果在一个 do 块里连续写三行：return "haha"、putStrLn "still runs!"、return 4，程序绝不会在第一行就提前退出！Haskell 的 return :: Monad m => a -> m a（特化为 a -> IO a）只是把一个纯值包装进一个「什么副作用也不做、直接产出该值」的空壳 IO 动作里——它恰恰是 <- 的逆操作（<- 拆开 IO 盒子，return 装进 IO 盒子；在现代 GHC 中它和 pure 完全等价）。',
        '既然 IO 动作是一等公民，就像普通值一样可以装进列表、传给函数，Control.Monad 便为我们提供了一套优雅的控制流组合子：',
        '• when :: Applicative f => Bool -> f () -> f ()：接收一个布尔条件和一个动作，条件为 True 时执行该动作，为 False 时返回 return ()（空动作），比写冗长的 if cond then action else return () 清爽得多。',
        '• sequence :: (Traversable t, Monad m) => t (m a) -> m (t a)：把「一组 IO 动作的列表」[IO a] 顺序执行，收集成一个「返回结果列表的单个 IO 动作」IO [a]。例如 sequence [getLine, getLine, getLine] 连续读取三行输入。',
        '• mapM 与 mapM_：在列表上先 map 一个返回 IO 的函数再 sequence 实在太常见了，于是标准库把二者合成了 mapM f xs = sequence (map f xs)。如果不关心收集回来的 [()] 结果列表，就用带下划线的版本 mapM_（例如 mapM_ print [1,2,3]），它丢弃返回值、省去构造无用列表的开销。',
        '• forever 与 forM：forever action 无限重复执行某个 IO 动作（常用于 REPL 或事件循环）；forM 只是参数反过来的 mapM（先给列表，再给多行 do Lambda），读起来极像命令式里的 foreach 循环。',
      ],
      pitfall: {
        title: 'return 不会提前退出 do 块！',
        body: '把 return 当作 early return 写在 do 块中间，不仅不会中断后续语句，而且该行产出的包装值若未被绑定就会被静默丢弃。想做分支控制，必须使用 if-then-else 或 case 表达式。',
        wrongCode: 'do\n  return "early?"   -- 只是造了一个未使用的 IO String，继续往下执行！\n  putStrLn "Oops, I still ran!"',
        rightCode: 'do\n  let stop = True\n  if stop\n    then putStrLn "Stopped cleanly"\n    else putStrLn "Continuing..."',
      },
      keyPoints: [
        'return x :: IO a 仅把纯值 x 包装成无副作用的 IO 动作，绝不会提前跳出函数',
        'sequence 把 [IO a] 翻转为 IO [a]；mapM = sequence . map；mapM_ 丢弃结果列表更省内存',
        'when cond action 替代没有 else 分支的 if cond then action else return ()',
        'forM xs (\\x -> do ...) 等价于 flip mapM，在书写多行回调块时排版极佳',
      ],
      code: {
        id: 'ch9-return-and-sequence',
        title: '验证 return 不会早退，并用纯 >>= 串联 IO 动作',
        description: '验证在 do 块中 return 只是包装值而非提前返回，并用 foldr (>>) 顺序执行多个打印动作。',
        code: `do { a <- return "Haskell"; b <- return "IO"; putStrLn (a ++ " " ++ b); foldr (>>) (putStrLn "Done!") (map print [1, 2, 3]) }`,
        typeQuery: 'return',
        expectedOutput: 'Haskell IO\n1\n2\n3\nDone!',
      },
    },
    {
      id: 'files-and-lazy-streams',
      heading: '文件句柄与惰性字符流：interact、withFile 与纯转换管道',
      lead: '把整个标准输入看成一条可以按需拉取的惰性字符串，文件处理瞬间退化为你最熟悉的列表管道。',
      content: [
        '如果程序需要不断读取标准输入、逐行过滤长度小于 10 的短行并输出，用手动循环写 getLine 会非常繁琐。Haskell 提供了惰性流读取动作 getContents :: IO String：它不会一次性把几个 GB 的输入全吞进内存，而是惰性地按需从操作系统管道逐块拉取字符。',
        '由于「读取全部输入 -> 纯函数变换 String -> 打印输出」的模式出现频率极高，Prelude 直接封装了高阶函数 interact :: (String -> String) -> IO ()。你只需传给它一个纯函数 String -> String，例如 main = interact shortLinesOnly，其中 shortLinesOnly = unlines . filter ((<10) . length) . lines！原本复杂的流式 IO 程序瞬间浓缩为一行优雅的 Point-free 管道。',
        '读写磁盘文件时，System.IO 提供了底层句柄 API（openFile、hGetContents、hClose），但手动配对 openFile 和 hClose 存在隐患——万一中间发生异常，句柄可能泄漏。因此工程上应当优先使用高阶资源管理函数 withFile :: FilePath -> IOMode -> (Handle -> IO r) -> IO r，它底层基于 bracket 模式，保证无论读写成功还是抛出异常，文件句柄都会被确定性关闭。对于简单整文件读写，还可以使用便捷封装 readFile、writeFile 与 appendFile。',
      ],
      derivation: {
        title: '拆解 interact 背后的纯字符串转换管道（回文检测器）',
        steps: [
          {
            expression: 'lines input',
            note: '按换行符拆分为行列表 ["radar", "haskell", "level"]',
          },
          {
            expression: 'map (\\xs -> if xs == reverse xs then "palindrome" else "not a palindrome")',
            note: '对每一行执行纯函数回文判定',
          },
          {
            expression: 'unlines',
            note: '重新拼接为带换行符的输出字符串交给 interact 打印',
          },
        ],
      },
      keyPoints: [
        'interact :: (String -> String) -> IO () 将标准输入输出简化为单个纯函数变换',
        'lines 与 unlines 是处理行式文本流最核心的双向纯组合子',
        '操作文件句柄优先使用 withFile，利用 bracket 机制保证异常安全的自动关闭',
        '注意：惰性 readFile 在文件内容被完全消费前会保持文件句柄打开，生产大文件处理常改用严格 Text / ByteString 或流式库（conduit / streaming）',
      ],
      code: {
        id: 'ch9-interact-pure-core',
        title: '测试 interact 的纯核心：短行过滤与回文检测器',
        description: '无需真实 stdin，直接在 GHCi 中验证 LYAH 第九章 interact 背后的两个纯函数管道。',
        code: `let shortLinesOnly = unlines . filter ((<10) . length) . lines; respondPalindromes = unlines . map (\\xs -> if xs == reverse xs then "palindrome" else "not a palindrome") . lines; sample = "short\\nway too long line here\\nradar\\nlevel\\n" in (shortLinesOnly sample, respondPalindromes "radar\\nhaskell\\nlevel\\n")`,
        typeQuery: 'unlines',
        expectedOutput: '("short\\nradar\\nlevel\\n","palindrome\\nnot a palindrome\\npalindrome\\n")',
      },
    },
    {
      id: 'cli-todo-and-randomness',
      heading: '命令行 Todo 架构与 System.Random 纯随机数直觉',
      lead: '如何在没有可变全局种子的纯函数世界里，一次次掷出不同的骰子？',
      content: [
        '《Haskell 趣学指南》第九章用一份不到百行的命令行待办工具（todo add / view / remove）展示了真实 CLI 程序的结构：从 System.Environment 调用 getArgs :: IO [String] 获取命令行参数列表，用一张分发关联表 dispatch :: [(String, [String] -> IO ())] 把子命令名映射到对应的处理动作。删除第 n 条待办时，先用 zipWith (\\n line -> show n ++ " - " ++ line) [0..] 给待办编号，再用 delete 删掉目标项，最后写入临时文件并原子替换原文件，避免中途崩溃损坏数据。',
        '本章另一个极为精彩的思想实验是随机数（System.Random）。在命令式语言中，rand() 每次无参调用都返回不同的数字，因为它偷偷修改了内存里隐藏的全局随机数种子。但在纯函数式 Haskell 中，同一个函数给相同输入必须返回相同输出！那该怎么办？',
        '答案既简单又深远：把「随机数生成器状态 StdGen」显式当作参数传进去，并让函数同时返回「生成的随机值」与「更新后的新生成器状态」！也就是说，核心函数签名是 random :: (RandomGen g, Random a) => g -> (a, g)。要连掷三枚硬币，只需把第一次吐出的新生成器 gen1 喂给第二次调用，把 gen2 喂给第三次调用。这种「手工串联状态 (a, s)」的模式，正是我们在第 13 章将用 State Monad 自动化的真正原型！',
      ],
      imperativeContrast: {
        title: '隐藏全局种子 vs 显式纯状态线程化',
        imperativeLabel: 'C / JS Math.random（隐式全局状态）',
        imperative: `const c1 = Math.random() < 0.5;
const c2 = Math.random() < 0.5;
// 同样的表达式求值结果不同，破坏引用透明`,
        haskell: `-- 纯函数：传入当前生成器，返回 (结果, 下一个生成器)
threeCoins :: StdGen -> (Bool, Bool, Bool)
threeCoins gen =
  let (firstCoin,  newGen)   = random gen
      (secondCoin, newGen')  = random newGen
      (thirdCoin,  _)        = random newGen'
  in (firstCoin, secondCoin, thirdCoin)`,
        insight:
          '只要把相同种子 mkStdGen 21 传给 threeCoins，它在任何机器上永远重现完全一致的随机序列，极大方便确定性仿真与属性测试（QuickCheck）。',
      },
      keyPoints: [
        '命令行程序常用 dispatch :: [(String, [String] -> IO ())] 按子命令名路由处理逻辑',
        '纯随机数采用 g -> (a, g) 模式显式传递新旧生成器，保持 100% 引用透明与可重现性',
        '只有需要从操作系统熵池获取初始随机种子时，才在 IO 边界调用 getStdGen 或 newStdGen',
      ],
      code: {
        id: 'ch9-pure-prng-todo',
        title: '纯函数线性同余随机数生成器 + Todo 编号管道',
        description: '用纯函数 nextRand :: Int -> (Int, Int) 亲手演示状态线程化，同时演练 Todo 列表的纯编号与删除逻辑。',
        code: `let nextRand seed = let s' = (1103515245 * seed + 12345) \`mod\` 2147483648 in (s' \`mod\` 6 + 1, s'); (d1, g1) = nextRand 42; (d2, g2) = nextRand g1; (d3, _) = nextRand g2; tasks = ["Learn Monad", "Write BST", "Ship App"]; numbered = zipWith (\\n t -> show n ++ " - " ++ t) [0..] tasks in ((d1, d2, d3), numbered)`,
        typeQuery: 'zipWith',
        expectedOutput: '((4,5,1),["0 - Learn Monad","1 - Write BST","2 - Ship App"])',
      },
    },
    {
      id: 'bytestrings-and-exceptions',
      heading: 'ByteString 性能跃迁与纯/IO 异常边界',
      lead: '为什么处理大文件时不能直接用 String，以及何时该用 Either、何时才该抛出异常？',
      content: [
        '我们在第二章学过 String 其实是 [Char]——一条由单个字符节点串成的惰性单链表。对于小段文本或教学代码，它直观且能复用全部 Data.List 函数；但如果要读取几百兆的日志文件或二进制图片，每个字符在 64 位机器上连同链表指针与 Thunk 会消耗高达数十字节的内存，带来巨大的 GC 压力！',
        '为此，Haskell 生态提供了打包紧凑字节数组的 Data.ByteString（以及面向 Unicode 文本的 Data.Text）。ByteString 分为两种风味：严格字节串（Data.ByteString）把整个数据存放在一块连续内存中，读取极快但必须整块装入内存；惰性字节串（Data.ByteString.Lazy）则把数据组织成由 64KB 严格块（Chunk）组成的链表——既像普通链表一样支持流式处理几个 GB 的超大文件而只占常数内存，又拥有接近 C 语言连续数组的 CPU 缓存局部性。',
        '本章最后讨论异常（Exceptions）。虽然纯代码里也能见到 head [] 或 1 `div` 0 触发的运行期异常，但在 Haskell 的惯用工程哲学里，有一条极为清晰的分界线：纯代码里所有可预期的领域错误（找不到键、解析失败、除以零）都应当老老实实地用 Maybe 或 Either 表达在类型签名中；而只有在与外部不可控世界打交道的 IO 边界（文件突然被删、磁盘满、网络断开），才使用 Control.Exception 的 catch / try 与 isDoesNotExistError 捕获并优雅恢复系统级 IOException。',
      ],
      keyPoints: [
        'String = [Char] 链表内存开销大，生产环境处理二进制用 ByteString、处理 Unicode 文本用 Data.Text',
        'Lazy ByteString 以 64KB Chunk 为粒度按需加载，兼顾大文件低内存与高吞吐',
        '纯逻辑错误用 Maybe / Either 编入类型系统；IO 边界外部故障用 Control.Exception 的 catch / try 拦截',
      ],
      code: {
        id: 'ch9-safe-boundary',
        title: '用 Maybe / Either 取代不安全的纯代码异常',
        description: '对比直接调用偏函数 head 崩溃的风险，展示用安全总函数 safeHead 配合 either/maybe 守住纯代码边界。',
        code: `let safeHead xs = case xs of { [] -> Left "Empty input stream"; (x:_) -> Right x } in (safeHead [10,20,30], safeHead [], either ("Fallback: " ++) show (safeHead []))`,
        typeQuery: 'maybe',
        expectedOutput: '(Right 10,Left "Empty input stream","Fallback: Empty input stream")',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '把 Haskell 的 return 当成提前退出语句',
      detail: 'return 只是将纯值包装成 IO 动作（等价于 pure），绝不会中止 do 块中后续语句的执行。',
    },
    {
      title: '在 do 块中混用 <- 与 let',
      detail: '绑定 IO 动作的结果用 x <- action；绑定纯计算的结果用 let y = f x（且无需写 in）。',
    },
    {
      title: '用 String ([Char]) 处理大体积文件或网络流',
      detail: '链表结构会放大内存数十倍；生产中二进制流选 Data.ByteString(.Lazy)，文本流选 Data.Text。',
    },
  ],
  quizzes: [
    {
      id: 'ch9-q1',
      question: '下面这段 do 块执行后会发生什么？\ndo { return "stop"; putStrLn "hello" }',
      options: [
        '直接返回 "stop"，不会打印任何内容',
        '编译报错：return 必须位于 do 块最后一行',
        '忽略第一行包装的 "stop"，继续执行并打印 hello',
        '先打印 "stop"，再打印 "hello"',
      ],
      correctIndex: 2,
      hint: '牢记 return 在 Haskell 中的真实职责：它是 pure 的同义词，而非流程跳转关键字。',
      explanation:
        'return "stop" 只是构造了一个无副作用的 IO String 动作，且没有被 <- 绑定便被 (>>) 丢弃，紧接着程序会照常执行第二行 putStrLn "hello"。',
      codeCheck: 'do { return "stop"; putStrLn "hello" }',
    },
    {
      id: 'ch9-q2',
      question: '高阶函数 interact 的权威类型签名是什么？',
      options: [
        'IO String -> IO ()',
        '(String -> String) -> IO ()',
        '(String -> IO String) -> IO ()',
        'FilePath -> (String -> String) -> IO ()',
      ],
      correctIndex: 1,
      hint: 'interact 把从 stdin 读入的整段字符流交给一个纯转换函数，再把结果打印到 stdout。',
      explanation:
        'interact :: (String -> String) -> IO () 接收一个纯字符串转换函数，把惰性标准输入喂给它并将返回字符串写入标准输出，是「纯净核心 + 薄 IO 壳」的典范。',
      codeCheck: 'unlines (map reverse (lines "abc\\ndef\\n"))',
    },
    {
      id: 'ch9-q3',
      question: '为什么在 Haskell 纯代码中生成多个随机数时，random 函数需要返回二元组 (a, g)？',
      options: [
        '因为 Haskell 函数只能返回元组',
        '为了把两个随机数合并成一对提高效率',
        '因为纯函数不能修改隐藏全局种子，必须显式返回更新后的新生成器状态 g 供下次调用',
        '因为 StdGen 类型没有实现 Show 实例',
      ],
      correctIndex: 2,
      hint: '想想引用透明原则：若传入同一个旧生成器 g 两次，输出必然完全相同。',
      explanation:
        '在无可变全局状态的纯函数中，如果把旧生成器 g 传入两次只会得到相同的随机数；因此必须把演化后的新生成器状态连同随机数一起作为 (a, g) 返回，传递给下一次调用。',
      codeCheck: 'let step s = (s `mod` 10, s * 7 + 3); (a, s1) = step 5; (b, _) = step s1 in (a, b)',
    },
  ],
  exercises: [
    {
      prompt: '编写一个用于 interact 的纯核心函数 shoutLongLines :: String -> String：只保留长度大于 5 的行，并将这些行全部转为大写。测试输入 "hi\\nhaskell\\nok\\nfunctional\\n"。',
      hint: '用 lines 拆分，filter ((>5) . length) 过滤，map (map toUpper) 转大写，最后 unlines 拼接。',
      solution: 'shoutLongLines = unlines . map (map toUpper) . filter ((>5) . length) . lines',
      ghciCode: 'let shoutLongLines = unlines . map (map toUpper) . filter ((>5) . length) . lines in shoutLongLines "hi\\nhaskell\\nok\\nfunctional\\n"',
    },
    {
      prompt: '使用 do 块与 foldr (>>) 顺序打印 "Step 1"、"Step 2"、"Step 3" 三行日志。',
      hint: '把字符串列表 map putStrLn 得到 [IO ()]，再用 foldr (>>) (return ()) 串联。',
      solution: 'foldr (>>) (return ()) (map putStrLn ["Step 1", "Step 2", "Step 3"])',
      ghciCode: 'foldr (>>) (return ()) (map putStrLn ["Step 1", "Step 2", "Step 3"])',
    },
  ],
};
