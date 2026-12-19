import type { Chapter } from '../../types/haskell';

export const ch10: Chapter = {
  id: 10,
  slug: 'functionally-solving-problems',
  partNumber: '第 10 章',
  lyahTitle: 'Functionally Solving Problems',
  title: '函数式地思考与解题',
  subtitle: '用不可变栈折叠实现 RPN 计算器，并用 ADT 与路径头插求解 Heathrow to London 最短路径',
  stage: 'abstractions',
  stageLabel: '第三阶段 · 类型抽象与代数结构',
  difficulty: '进阶',
  readingMinutes: 22,
  summary:
    '离开可变数组和循环变量后，初学者往往不知道如何实现依赖栈状态或动态规划转移表的算法。学完本章后，你能将状态机归约为不可变折叠累加器，从零写出可扩展的逆波兰（RPN）计算器，并用代数数据类型与 O(n) 路径头插法求解 Heathrow to London 最短路径问题。',
  epigraph: {
    quote: '在命令式编程里我们修改循环变量；在函数式编程里，我们定义数据如何沿着 foldl 一步步演化出最优解。',
    source: 'Learn You a Haskell for Great Good! · Ch.10',
  },
  learningGoals: [
    '掌握将「带可变栈的状态机」转化为纯函数 foldl 折叠归约的建模方法',
    '能够从零写出支持基本四则运算、浮点、乘方、对数与全栈求和的 RPN 计算器并逐 token 追踪栈演化',
    '学会用代数数据类型（Section、Label、Path）精准刻画希思罗到伦敦的道路网络',
    '理解如何用 roadStep 与 foldl 实现无可变数组、时间复杂度 O(n) 的纯函数式动态规划',
  ],
  hackageRefs: [
    'foldable-foldl',
    'foldable-foldl-strict',
    'prelude-compose',
    'prelude-apply',
    'prelude-map',
  ],
  sections: [
    {
      id: 'rpn-calculator-design',
      heading: '逆波兰表示法（RPN）计算器：用 foldl 驱动纯栈归约',
      lead: '不借助可变数组和循环索引，如何用一次从左到右的折叠完成带栈状态的表达式求值？',
      content: [
        '我们在学校里习惯了中缀表达式，比如 10 - (4 + 3) * 2。中缀写法需要括号与乘除优先于加减的规则才能消除歧义；而逆波兰表示法（Reverse Polish Notation, RPN，又称后缀表达式）把运算符写在两个操作数之后：上述表达式写成 "10 4 3 + 2 * -"。它的优势在于消除了括号与优先级表——只要从左到右扫描每一个词素（token）：遇到数字就压入栈顶；遇到二元运算符，就弹出栈顶两个数做运算，再把结果压回栈顶。扫描结束时，栈里剩下的唯一元素就是最终答案。',
        '如果用命令式思维写 RPN 计算器，你会立刻想到一个可变数组 stack = [] 和一个 for 循环不断 push / pop。但用函数式视角重新审视这个过程：输入是一条由空格切分出的 token 列表 words expr :: [String]，初始状态是一个空栈 [] :: [Double]，每消费一个 token 就把旧栈变换成新栈——这正是第六章所学的左折叠 foldl :: (stack -> token -> stack) -> stack -> [token] -> stack。',
        '一旦识别出 foldl 骨架，整套 RPN 归约可以浓缩为一行主管道：solveRPN = head . foldl foldingFunction [] . words。至于核心状态转移函数 foldingFunction，只需用模式匹配按栈顶元素与当前运算符分情况处理即可。特别需要注意一个极易写反的细节：因为列表头部 (x:y:ys) 代表栈顶，x 是后压入的右操作数，y 才是先压入的左操作数。对于满足交换律的 + 和 * 顺序无所谓，但对于减法 (-) 与除法 (/)，必须计算 y - x 与 y / x，绝不能写成 x - y。',
      ],
      imperativeContrast: {
        title: '可变栈循环 vs 纯函数 foldl 归约',
        imperativeLabel: 'Python 可变栈循环',
        imperative: `def solve_rpn(expr: str) -> float:
    stack = []
    for tok in expr.split():
        if tok == '+':
            x, y = stack.pop(), stack.pop()
            stack.append(y + x)
        elif tok == '-':
            x, y = stack.pop(), stack.pop()
            stack.append(y - x)
        ...
    return stack[-1]`,
        haskell: `solveRPN :: String -> Double
solveRPN = head . foldl foldingFunction [] . words
  where
    foldingFunction (x:y:ys) "*" = (x * y) : ys
    foldingFunction (x:y:ys) "+" = (x + y) : ys
    foldingFunction (x:y:ys) "-" = (y - x) : ys
    foldingFunction xs numberStr = read numberStr : xs`,
        insight:
          '无需任何 push/pop 副作用：列表头部 (:) 就是 O(1) 压栈，模式匹配 (x:y:ys) 就是 O(1) 弹出双操作数。',
      },
      derivation: {
        title: '逐 Token 追踪 solveRPN "10 4 3 + 2 * -" 的栈演化',
        steps: [
          {
            expression: '初始栈：[]',
            note: 'words 将字符串拆分为 ["10","4","3","+","2","*","-"]',
          },
          {
            expression: '读入 "10", "4", "3"  ==>  [3, 4, 10]',
            note: '依次头插压栈，列表最左端 3 是最新压入的栈顶',
          },
          {
            expression: '读入 "+"  ==>  (4 + 3) : [10]  ==>  [7, 10]',
            note: '弹出 x=3, y=4 相加得 7 并压回栈顶',
          },
          {
            expression: '读入 "2"  ==>  [2, 7, 10]',
            note: '压入数字 2',
          },
          {
            expression: '读入 "*"  ==>  (7 * 2) : [10]  ==>  [14, 10]',
            note: '弹出 x=2, y=7 相乘得 14',
          },
          {
            expression: '读入 "-"  ==>  (10 - 14) : []  ==>  [-4]',
            note: '关键顺序：y=10 在前，x=14 在后，计算 y - x = -4，head 取结果 -4',
          },
        ],
      },
      keyPoints: [
        'solveRPN = head . foldl foldingFunction [] . words 是 Point-free 组合与折叠建模的典型示例',
        '用列表模拟栈时，头部是栈顶：(x:y:ys) 中 x 是右操作数（后入栈），y 是左操作数（先入栈）',
        '非交换运算符（-、/、**）务必写作 y - x、y / x、y ** x',
      ],
      pitfall: {
        title: '减法与除法弹栈顺序写反',
        body: '对于输入 "10 4 -"，栈在遇到 "-" 时是 [4, 10]（4 在栈顶，10 在栈底）。若误写成 x - y 会算出 4 - 10 = -6，而正确含义 10 - 4 应为 y - x = 6。',
        wrongCode: 'foldingFunction (x:y:ys) "-" = (x - y) : ys   -- "10 4 -" 错算成 -6',
        rightCode: 'foldingFunction (x:y:ys) "-" = (y - x) : ys   -- "10 4 -" 正确算出 6',
      },
      code: {
        id: 'ch10-rpn-basic',
        title: '可实时运行的纯函数 RPN 计算器',
        description: '直接在浏览器 GHCi 中运行完整 solveRPN，同时用 scanl 观察每一步的栈快照。',
        code: `let step (x:y:ys) "*" = (x * y) : ys; step (x:y:ys) "+" = (x + y) : ys; step (x:y:ys) "-" = (y - x) : ys; step xs numStr = read numStr : xs; solveRPN = head . foldl step [] . words in (solveRPN "10 4 3 + 2 * -", solveRPN "2 3 + 5 *", scanl step [] (words "10 4 3 + 2 * -"))`,
        displayCode: `let step (x:y:ys) "*" = (x * y) : ys
    step (x:y:ys) "+" = (x + y) : ys
    step (x:y:ys) "-" = (y - x) : ys
    step xs numStr    = read numStr : xs
    solveRPN = head . foldl step [] . words
in ( solveRPN "10 4 3 + 2 * -"
   , solveRPN "2 3 + 5 *"
   , scanl step [] (words "10 4 3 + 2 * -")
   )`,
        typeQuery: 'foldl',
        expectedOutput: '(-4,25,[[],[10],[4,10],[3,4,10],[7,10],[2,7,10],[14,10],[-4]])',
      },
    },
    {
      id: 'rpn-extensions-and-dsl',
      heading: '扩展 RPN 为微型领域语言：浮点、乘方、ln 与 sum',
      lead: '当指令集从基础四则运算扩展到一元函数与全栈聚合时，模式匹配如何保持清晰的扩展结构？',
      content: [
        '刚才的基础版 RPN 已经展示了模式匹配的清晰度，现在来看它的扩展方式也很直接。想支持浮点除法 "/" 和幂运算 "^"（在浮点上使用 **）？只需各自加一条匹配 (x:y:ys) 的分支；想支持一元数学算子如自然对数 "ln" 或平方根 "sqrt"？只需匹配单栈顶元素 (x:xs)，把 log x 或 sqrt x 压回；甚至想支持一个消耗「整个当前栈」的聚合算子 "sum"？只需写 foldingFunction xs "sum" = [sum xs]。',
        '短短十行代码，你不仅实现了一个计算器，实际上还创造了一门微型的基于栈的领域特定语言（Stack-based DSL，类似于 Forth 与 PostScript 的核心求值引擎）。把每个 token 看作一条「栈变换指令」，foldl 就是在依次执行整段字节码程序。',
        '敏锐的读者此时一定会追问一个工程问题：目前的版本如果遇到非法输入（例如 "1 2 * +" 栈里元素不够，或者 "10 hello +" 里的 read 解析失败），会直接抛出运行期异常崩溃。如何把它改造成完全容错、返回 Maybe Double 的安全计算器？答案是把 foldl 升级为第 13 章即将深入学习的单子折叠 foldM :: Monad m => (b -> a -> m b) -> b -> [a] -> m b——每一步返回 Maybe [Double]，一旦某步解析失败或栈下溢立刻返回 Nothing 并自动短路后续所有步骤。',
      ],
      keyPoints: [
        '一元算子匹配 (x:xs)，二元算子匹配 (x:y:ys)，聚合算子（如 sum）直接消费整条栈 xs',
        'RPN 归约构成了一台基于栈的微型虚拟机（Stack VM），可直接通过新增模式分支扩展指令集',
        '若需防崩溃容错，可将 foldl 升级为配合 Maybe / Either 的 foldM（详见第 13 章）',
      ],
      pitfall: {
        title: '通配数字分支写在运算符分支之前导致 read 崩溃',
        body: 'Haskell 按从上到下的顺序尝试模式匹配。若把兜底数字解析分支 step xs numStr = read numStr : xs 排在 "+"、"-" 等运算符之前，遇到 "+" 时会先命中该分支并执行 read "+"，立刻抛出运行期异常 Prelude.read: no parse。所有具体指令分支都必须排在通配数字分支之前。',
        wrongCode: 'step xs numStr    = read numStr : xs\nstep (x:y:ys) "+" = (x + y) : ys  -- 永不到达，遇到 "+" 报 Prelude.read: no parse',
        rightCode: 'step (x:y:ys) "+" = (x + y) : ys\nstep xs numStr    = read numStr : xs  -- 兜底数字分支放最后',
      },
      code: {
        id: 'ch10-rpn-extended',
        title: '扩展版 RPN 引擎：支持 /、**、ln、sqrt 与 sum',
        description: '测试含浮点除法、乘方、自然对数、平方根及全栈求和指令的增强版 RPN 表达式。',
        code: `let step (x:y:ys) "*" = (x * y) : ys; step (x:y:ys) "+" = (x + y) : ys; step (x:y:ys) "-" = (y - x) : ys; step (x:y:ys) "/" = (y / x) : ys; step (x:y:ys) "^" = (y ** x) : ys; step (x:xs) "ln" = log x : xs; step (x:xs) "sqrt" = sqrt x : xs; step xs "sum" = [sum xs]; step xs numStr = read numStr : xs; solveRPN = head . foldl step [] . words in (solveRPN "2.7 ln", solveRPN "10 10 10 10 sum 4 /", solveRPN "10 2 ^", solveRPN "9 sqrt 4 +")`,
        displayCode: `let step (x:y:ys) "*" = (x * y) : ys
    step (x:y:ys) "+" = (x + y) : ys
    step (x:y:ys) "-" = (y - x) : ys
    step (x:y:ys) "/" = (y / x) : ys
    step (x:y:ys) "^" = (y ** x) : ys
    step (x:xs) "ln"  = log x : xs
    step (x:xs) "sqrt"= sqrt x : xs
    step xs "sum"     = [sum xs]
    step xs numStr    = read numStr : xs
    solveRPN = head . foldl step [] . words
in ( solveRPN "2.7 ln"
   , solveRPN "10 10 10 10 sum 4 /"
   , solveRPN "10 2 ^"
   , solveRPN "9 sqrt 4 +"
   )`,
        typeQuery: 'log',
        expectedOutput: '(0.9932517730102834,10.0,100.0,7.0)',
      },
    },
    {
      id: 'heathrow-to-london-modeling',
      heading: 'Heathrow to London 最短路径：问题剖析与代数建模',
      lead: '面对图论最短路径问题，函数式解法的第一步通常是设计贴合问题几何形态的数据类型。',
      content: [
        '现在来看《Haskell 趣学指南》第十章的第二个综合案例：你刚降落在伦敦希思罗机场（Heathrow），需要尽快赶往伦敦市中心（London）。从机场到市中心有两条平行的主干道 A 和 B，沿途有若干横向交叉连接路 C 可以在 A 路与 B 路之间来回切换。每段路都有对应的通行耗时，例如原书经典路网数据：第一段 A=50、B=10、C=30；第二段 A=5、B=90、C=20；第三段 A=40、B=2、C=25；第四段 A=10、B=8、C=0（终点无需再交叉）。',
        '与其把这张图硬塞进命令式的邻接矩阵，不如观察它规整的线性重复结构：整条路网不过是一连串首尾相连的「路段单元（Section）」。每个 Section 包含三个整数：A 路耗时、B 路耗时与交叉路 C 耗时。于是我们可以立即写下清晰的代数建模：',
        '• data Section = Section { getA :: Int, getB :: Int, getC :: Int }（一段路的三条边权）\n• type RoadSystem = [Section]（整条路网就是 Section 列表）\n• data Label = A | B | C（路径上每一步的转向标记）\n• type Path = [(Label, Int)]（一条完整路线及其每步耗时）',
        '为了能直接读取按行排列的纯数字文本文件（每 3 个数字构成一个 Section），我们可以定义一个辅助切分函数 groupsOf :: Int -> [a] -> [[a]]：只要输入非空，就取 take n xs 作为当前组，并对 drop n xs 递归切分。这样原始输入字符串经 lines -> map read -> groupsOf 3 -> map (\\[a,b,c] -> Section a b c) 就干净利落地变成了强类型的 RoadSystem。',
      ],
      keyPoints: [
        '利用道路网的线性分段结构，将其建模为 [Section] 而非复杂的通用图邻接表',
        'Label = A | B | C 与 Path = [(Label, Int)] 让最终输出不仅给出最短耗时，还完整保留每一步走法',
        'groupsOf 3 把扁平数字流清晰切分成三元组，自然衔接外部文本输入与内部代数模型',
      ],
      code: {
        id: 'ch10-heathrow-groups',
        title: '用 groupsOf 3 解析希思罗到伦敦的路网数据',
        description: '把原书 12 个路权数字按每组 3 个切分，映射为强类型的 Section 列表。',
        code: `data Section = Section Int Int Int
groupsOf 0 _ = []
groupsOf _ [] = []
groupsOf n xs = take n xs : groupsOf n (drop n xs)
rawNums = [50, 10, 30, 5, 90, 20, 40, 2, 25, 10, 8, 0]
toSection (a:b:c:_) = Section a b c
map toSection (groupsOf 3 rawNums)`,
        typeQuery: 'splitAt',
        expectedOutput: '[Section 50 10 30,Section 5 90 20,Section 40 2 25,Section 10 8 0]',
      },
    },
    {
      id: 'heathrow-to-london-dp',
      heading: '函数式动态规划：roadStep 与 foldl 求解最优路线',
      lead: '只需要记住「此刻到达 A 侧的最优路径」与「到达 B 侧的最优路径」，就能在 O(n) 时间内一步步推导出全局最短路径。',
      content: [
        '暴搜所有可能路线会产生指数级分支（每过一段路路径数翻倍），但仔细观察最优子结构就会发现动态规划的突破口：假设我们已经知道了走到第 k 个路口时，分别停在 A 侧的最短路径 pathA 和停在 B 侧的最短路径 pathB。现在迎来下一段路 Section a b c，到达下一个 A 路口只有两种候选走法：① 从当前 A 侧直走 a（总耗时 priceA + a）；② 从当前 B 侧直走 b 再走交叉路 c 切过来（总耗时 priceB + b + c）。取两者中耗时更小的一条，就是新的最优 pathA。同理，到达下一个 B 路口只需比较「从 B 直走 b」与「从 A 直走 a 再交叉 c」。',
        '这一状态转移同样适合用左折叠 foldl 表达。我们的折叠状态不再是单个数字，而是二元组 (Path, Path)——同时承载到达 A 侧与 B 侧的两条最优路径，初始状态为 ([], [])。单步转移函数 roadStep :: (Path, Path) -> Section -> (Path, Path) 接收旧的双路径与当前路段，吐出新的双路径。',
        '这里还有一个关键的复杂度细节：在每一步往路径追加新节点时，我们绝不用 path ++ [(A, a)] 在尾部拼接（那会导致 O(n^2) 退化），而是始终用 (A, a) : path 在头部 O(1) 压入（交叉时先压入 B/A 再压入 C，写作 (C, c) : (B, b) : pathB），直到整条路网折叠完毕、选出总耗时更短的那条路径后，再在最外层执行一次 O(n) 的 reverse，把路线翻回从机场出发到伦敦的正序。',
      ],
      derivation: {
        title: '逐步推演 Heathrow -> London 最优路径（总耗时 75）',
        steps: [
          {
            expression: '第 1 段 Section 50 10 30',
            note: '到 A：直走 50 vs 经 B 交叉 10+30=40（更优，路径 B10->C30）；到 B：直走 10（更优，路径 B10）',
          },
          {
            expression: '第 2 段 Section 5 90 20',
            note: '到 A：40+5=45（更优，B10->C30->A5）；到 B：10+90=100 vs 40+5+20=65（更优，B10->C30->A5->C20）',
          },
          {
            expression: '第 3 段 Section 40 2 25',
            note: '到 A：45+40=85 vs 65+2+25=92（更优，总耗时 85）；到 B：65+2=67（更优，总耗时 67）',
          },
          {
            expression: '第 4 段 Section 10 8 0',
            note: '到 A：85+10=95 vs 67+8+0=75（更优）；到 B：67+8=75（最终最短路径 B10->C30->A5->C20->B2->B8，总耗时 75）',
          },
        ],
      },
      keyPoints: [
        '把动态规划状态压缩为 (Path, Path) 二元组，用 foldl roadStep ([], []) 从左向右线性扫描求解',
        '路径构建采用 O(1) 头插 (:) 并在终点一次性 reverse，避免尾部 (++) 带来的二次方性能陷阱',
        '注意压栈顺序：先走 B 再走 C 时，由于最终要 reverse，头插顺序必须是 (C, c) : (B, b) : pathB',
      ],
      pitfall: {
        title: '交叉路径头插顺序写反导致最终路线颠倒',
        body: '由于最优路径在终点才做一次 reverse，每一步头插必须把「后发生的路段」放在列表最外层。若从 B 侧先走 b 再走交叉路 c 时误写成 (B, b) : (C, c) : pathB，最终 reverse 后会输出 [(C,30),(B,10),...]，与实际行驶顺序完全颠倒。',
        wrongCode: 'crossPathA = (B, b) : (C, c) : pathB  -- reverse 后变成先走 C 再走 B，路线错乱',
        rightCode: 'crossPathA = (C, c) : (B, b) : pathB  -- reverse 后正确得到先走 B 再走 C',
      },
      code: {
        id: 'ch10-heathrow-solver',
        title: '完整运行 Heathrow to London 最短路径求解器',
        description: '用 roadStep + foldl 计算原书路网的最优路线与最短总耗时（75）。',
        code: `data Section = Section Int Int Int
data Label = A | B | C
roadStep (pathA, pathB) (Section a b c) = let priceA = sum (map snd pathA); priceB = sum (map snd pathB); forwardA = priceA + a; crossA = priceB + b + c; forwardB = priceB + b; crossB = priceA + a + c; newA = if forwardA <= crossA then (A, a) : pathA else (C, c) : (B, b) : pathB; newB = if forwardB <= crossB then (B, b) : pathB else (C, c) : (A, a) : pathA in (newA, newB)
optimalPath roadSystem = let (bestA, bestB) = foldl roadStep ([], []) roadSystem in if sum (map snd bestA) <= sum (map snd bestB) then reverse bestA else reverse bestB
heathrowToLondon = [Section 50 10 30, Section 5 90 20, Section 40 2 25, Section 10 8 0]
best = optimalPath heathrowToLondon
(best, sum (map snd best))`,
        displayCode: `data Section = Section Int Int Int
data Label = A | B | C

roadStep (pathA, pathB) (Section a b c) =
  let priceA   = sum (map snd pathA)
      priceB   = sum (map snd pathB)
      forwardA = priceA + a
      crossA   = priceB + b + c
      forwardB = priceB + b
      crossB   = priceA + a + c
      newA = if forwardA <= crossA
               then (A, a) : pathA
               else (C, c) : (B, b) : pathB
      newB = if forwardB <= crossB
               then (B, b) : pathB
               else (C, c) : (A, a) : pathA
  in (newA, newB)

optimalPath roadSystem =
  let (bestA, bestB) = foldl roadStep ([], []) roadSystem
  in if sum (map snd bestA) <= sum (map snd bestB)
       then reverse bestA
       else reverse bestB

heathrowToLondon =
  [ Section 50 10 30
  , Section 5 90 20
  , Section 40 2 25
  , Section 10 8 0
  ]
best = optimalPath heathrowToLondon
(best, sum (map snd best))`,
        typeQuery: 'snd',
        expectedOutput: '([(B,10),(C,30),(A,5),(C,20),(B,2),(B,8),(C,0)],75)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: 'RPN 栈顶顺序导致减法/除法颠倒',
      detail: '列表栈头 (x:y:ys) 中 x 是后入栈的右操作数，减法与除法必须写作 y - x 与 y / x。',
    },
    {
      title: '在 roadStep 中反复使用 (++) 拼接路径尾部',
      detail: '每步尾部拼接会使总复杂度退化为 O(n^2)；应全程头部 (:) 并在最终结果处一次性 reverse。',
    },
    {
      title: '头插两步（先走主路再交叉）时搞反顺序',
      detail: '因为最后要 reverse，先走 B 再走 C 必须把后发生的 (C, c) 放在最外层：(C, c) : (B, b) : pathB。',
    },
  ],
  takeaways: [
    '你能把依赖可变栈或滚动状态表的命令式循环，重构为带不可变状态累加器的 foldl / foldl\' 归约。',
    '你能解释 RPN 栈匹配 (x:y:ys) 中非交换运算符必须写为 y - x / y / x 的原因，并能按优先级顺序安全扩展一元与聚合指令。',
    '你能根据问题的结构特征设计专用 ADT（如 Section、Label、Path），并用 O(1) 头插加终点一次性 reverse 避免 O(n^2) 拼接。',
    '你能识别在折叠累加器中缓存子状态（如 ((costA, pathA), (costB, pathB))）以消除重复求值、达到严格 O(n) 的优化思路。',
  ],
  nextChapterPreview:
    '通过两个完整案例巩固纯函数式建模后，下一章将系统展开 Functor 定律、Applicative 应用函子、newtype 与 Semigroup/Monoid 代数结构。',
  quizzes: [
    {
      id: 'ch10-q1',
      question: '逆波兰表达式 "10 4 3 + 2 * -" 的求值结果是多少？',
      options: ['4', '-4', '24', '-24'],
      correctIndex: 1,
      hint: '还原为中缀表达式即 10 - ((4 + 3) * 2)。',
      explanation:
        '先算 4 + 3 = 7，再算 7 * 2 = 14，最后弹出栈顶 14 与次栈顶 10，执行 y - x = 10 - 14 = -4。',
      codeCheck: '10 - (4 + 3) * 2',
    },
    {
      id: 'ch10-q2',
      question: '在 Heathrow to London 的 roadStep 实现中，为什么把路径元素用 (:) 插在头部，最后再统一 reverse？',
      options: [
        '因为 Haskell 列表不支持 (++) 运算符',
        '因为头插 (:) 是 O(1)，而反复尾部拼接 (++) 会导致整体退化为 O(n^2)',
        '因为 foldl 只能返回倒序列表',
        '因为 reverse 能够自动去掉耗时为 0 的路段',
      ],
      correctIndex: 1,
      hint: '回顾单向链表的构造代价。',
      explanation:
        '单链表头部构造 (:) 为 O(1) 常数时间，而每次 (++) 都要遍历整条左侧路径；全程头插再在终点 reverse 一次，能将路径构建严格保持在 O(n)。',
      codeCheck: 'reverse (("C", 30) : ("B", 10) : [])',
    },
    {
      id: 'ch10-q3',
      question: '为了进一步优化 roadStep 避免每一步都用 sum (map snd pathA) 重新求整条路径耗时，最函数式的改进方案是？',
      options: [
        '声明一个全局可变计数器变量',
        '把累加器状态改为 ((Int, Path), (Int, Path))，同时缓存当前最优路径的累计总耗时',
        '把 foldl 换成 map',
        '删除 Path 中的耗时字段',
      ],
      correctIndex: 1,
      hint: '动态规划状态元组里除了路径本身，还能多携带一个累计整数。',
      explanation:
        '原书示例为教学简洁每步调用 sum (map snd pathA)，这会使时间复杂度变成 O(n^2)；只要在 foldl 的累加器里顺便缓存当前总耗时 ((costA, pathA), (costB, pathB))，每步加法 O(1)，整体即为严格 O(n)。',
      codeCheck: 'let step (cost, xs) x = (cost + x, x : xs) in foldl step (0, []) [10, 30, 5]',
    },
  ],
  exercises: [
    {
      prompt: '在 RPN 计算器中增加取余算子 "mod"（整数版，使用 `mod`）与交换栈顶两个元素的指令 "swap"，计算 "10 3 swap -"（等价于 3 - 10 = -7）。',
      hint: 'swap 匹配 (x:y:ys) 并返回 (y:x:ys)。',
      solution: 'step (x:y:ys) "swap" = y : x : ys',
      ghciCode: 'let step (x:y:ys) "-" = (y - x) : ys; step (x:y:ys) "swap" = y : x : ys; step (x:y:ys) "mod" = (y `mod` x) : ys; step xs s = read s : xs; solveRPN = head . foldl step [] . words in (solveRPN "10 3 swap -", solveRPN "17 5 mod")',
    },
    {
      prompt: '优化 Heathrow to London 求解器：在 foldl\' 累加器中缓存当前总耗时 ((costA, pathA), (costB, pathB))，无需每步调用 sum，以真正 O(n) 复杂度求出原书路网的最优解。',
      hint: '每步直接用 costA + a 计算 forwardA，新状态同时更新 cost 与头插后的 path。',
      solution: 'foldl\' roadStepFast ((0, []), (0, [])) heathrowToLondon',
      ghciCode: `data Section = Section Int Int Int
data Label = A | B | C
roadStepFast ((cA, pA), (cB, pB)) (Section a b c) = let fA = cA + a; xA = cB + b + c; fB = cB + b; xB = cA + a + c; nextA = if fA <= xA then (fA, (A, a) : pA) else (xA, (C, c) : (B, b) : pB); nextB = if fB <= xB then (fB, (B, b) : pB) else (xB, (C, c) : (A, a) : pA) in (nextA, nextB)
optimalFast rs = let ((cA, pA), (cB, pB)) = foldl' roadStepFast ((0, []), (0, [])) rs in if cA <= cB then (cA, reverse pA) else (cB, reverse pB)
optimalFast [Section 50 10 30, Section 5 90 20, Section 40 2 25, Section 10 8 0]`,
    },
  ],
};
