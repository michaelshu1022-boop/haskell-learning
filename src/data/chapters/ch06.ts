import type { Chapter } from '../../types/haskell';

export const ch06: Chapter = {
  id: 6,
  slug: 'higher-order-functions',
  partNumber: '第 06 章',
  lyahTitle: 'Higher Order Functions',
  title: '高阶函数',
  subtitle: '把重复的列表遍历提炼为柯里化、部分应用与 map / filter / fold，再用 ($) 与 (.) 串联函数管道',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '核心难点',
  readingMinutes: 26,
  summary:
    '刚从命令式循环转向函数式递归时，很容易陷入重复手写列表遍历模板，或误用惰性 foldl 引发内存泄漏。学完本章后，你能熟练运用柯里化、map/filter/zipWith、Lambda 与 ($) / (.) 组合构建声明式数据管道，并能根据短路需求与内存模型在 foldr、foldl\' 与 scanl 之间做出正确选择。',
  epigraph: {
    quote: '在 Haskell 里，所有函数严格来说都只接收一个参数；所谓多参数函数，实际上是一串逐层嵌套的柯里化函数。',
    source: 'Learn You a Haskell for Great Good! · Ch.6',
  },
  learningGoals: [
    '准确理解柯里化（Currying）与右结合箭头 a -> b -> c 的等价结构，熟练使用部分应用与中缀截断（Sections）',
    '掌握 zipWith、flip、map、filter 等高阶组合子，能用纯函数管道解决 Collatz 序列等经典问题',
    '准确区分 foldl、foldr、foldl\'、foldl1/foldr1 与 scanl/scanr 的参数顺序、结合方向、短路能力与内存模型',
    '理解 foldl 引发 Thunk 空间泄漏的根源，养成在数值严格累加场景使用 foldl\' 的工程习惯',
    '熟练运用函数应用运算符 ($) 与函数组合运算符 (.) 消除冗余括号并构建 Point-free 风格管道',
  ],
  relatedReduction: 'fold-comparison',
  relatedAnimation: 'fold-reduction',
  relatedLab: 'fold',
  hackageRefs: [
    'prelude-map',
    'prelude-filter',
    'foldable-foldr',
    'foldable-foldl',
    'foldable-foldl-strict',
    'foldable-foldl1',
    'foldable-foldr1',
    'list-scanl',
    'list-scanr',
    'prelude-apply',
    'prelude-compose',
  ],
  sections: [
    {
      id: 'currying-and-sections',
      heading: '柯里化（Currying）与中缀部分应用',
      lead: '为什么 max 4 5 的类型签名写作 Ord a => a -> a -> a，而缺少一个参数却不会报错？',
      content: [
        '在大多数命令式语言里，一个接收两个参数的函数就像一台必须同时投入两枚硬币才能启动的机器；只投一枚硬币立刻会触发编译错误或运行期参数缺失异常。而在 Haskell 中，表面上接收多个参数的函数，实际上全部是柯里化函数（Curried Functions）——它们每次只接收一个参数，然后返回一个新的函数去接收下一个参数。',
        '这一设计直接刻在类型系统的语法规则里：类型箭头 (->) 是右结合的，因此 max :: Ord a => a -> a -> a 与 max :: Ord a => a -> (a -> a) 完全等价；而函数应用（空格）则是左结合的，所以 max 4 5 实际上意味着 (max 4) 5。当你只写 max 4 时，Haskell 并不是「少传了参数」，而是合法地求值出了一个类型为 (Ord a, Num a) => a -> a 的新函数——它的唯一职责就是把输入与 4 比较并取较大者。',
        '把参数只喂一部分的做法称为部分应用（Partial Application）。它让我们可以随时从通用函数「现场裁剪」出专用小函数，无需像 Java 那样编写工厂类或适配器。对中缀运算符而言，部分应用还有一种简洁的写法叫中缀截断（Sections）：用括号把运算符和它某一侧的参数括起来，例如 (/10) 表示「除以 10」，(`elem` [\'A\'..\'Z\']) 表示「是否是大写字母」。',
      ],
      imperativeContrast: {
        title: '从工厂函数到自然部分应用',
        imperativeLabel: 'JavaScript / 常规多参函数',
        imperative: `const multThree = (x, y, z) => x * y * z;
// 想固定第一个参数，必须手动包一层新箭头函数
const multWithNine = (y, z) => multThree(9, y, z);
const divideByTen = (x) => x / 10;`,
        haskell: `multThree :: Num a => a -> a -> a -> a
multThree x y z = x * y * z

-- 只需喂入部分参数，直接得到新函数
multWithNine = multThree 9
divideByTen  = (/10)`,
        insight:
          '因为所有函数天然柯里化，部分应用在 Haskell 中不需要任何额外包装语法，从而为高阶函数组合铺平了道路。',
      },
      derivation: {
        title: '追踪 multThree 3 5 9 的逐层柯里化求值',
        steps: [
          {
            expression: 'multThree 3 5 9',
            note: '函数应用左结合，等价于 (((multThree 3) 5) 9)',
          },
          {
            expression: '(\\y -> \\z -> 3 * y * z) 5 9',
            note: '喂入第一个参数 3，返回一个等待 y 和 z 的二元函数',
          },
          {
            expression: '(\\z -> 3 * 5 * z) 9',
            note: '喂入第二个参数 5，返回一个只等待 z 的一元函数',
          },
          {
            expression: '3 * 5 * 9  ==>  135',
            note: '喂入最后一个参数 9，完成最终归约',
          },
        ],
      },
      keyPoints: [
        '类型签名中 (->) 右结合：a -> b -> c 严格等同于 a -> (b -> c)',
        '表达式中函数应用左结合：f x y 严格等同于 (f x) y',
        '中缀截断 (x `op`) 固定左操作数，(`op` y) 固定右操作数',
        '部分应用生成的函数本身无法被直接打印（函数类型不是 Show 实例），但可直接传给 map、filter 等高阶函数',
      ],
      pitfall: {
        title: '减号截断 (-4) 的词法陷阱',
        body: '对于几乎所有中缀运算符，(+4)、(*2)、(/10) 都是合法的右截断函数；唯有减号例外：Haskell 语法把 (-4) 解析为负数字面量 -4，而不是「减去 4 的函数」。若需要表达 \\x -> x - 4，必须使用标准库提供的 subtract 4。',
        wrongCode: 'map (-4) [10, 20, 30]   -- 类型错误：(-4) 是数值而非函数',
        rightCode: 'map (subtract 4) [10, 20, 30]  -- 结果: [6, 16, 26]',
      },
      code: {
        id: 'ch6-currying-sections',
        title: '部分应用与中缀截断实战',
        description: '利用部分应用 compare 100、中缀截断 (/10) 与 subtract 4 快速派生专用函数。',
        code: 'let multThree x y z = x * y * z; multWithNine = multThree 9 in (multWithNine 2 3, map (/10) [20, 50, 100], map (subtract 4) [10, 20, 30])',
        displayCode: `let multThree x y z = x * y * z
    multWithNine = multThree 9
in ( multWithNine 2 3
   , map (/10) [20, 50, 100]
   , map (subtract 4) [10, 20, 30]
   )`,
        typeQuery: 'compare 100',
        expectedOutput: '(54,[2.0,5.0,10.0],[6,16,26])',
      },
    },
    {
      id: 'higher-order-toolbox',
      heading: '高阶工具箱：zipWith、flip、map、filter 与 Collatz 链',
      lead: '当递归模板反复出现时，把它抽象成接收「策略函数」的高阶组合子，而不是每次重写一遍循环骨架。',
      content: [
        '第五章我们手写了大量列表递归函数，你可能已经察觉到某种高度相似的骨架：遍历列表、对头部做点事情、再对尾部递归。高阶函数的核心价值，在于把「遍历结构」与「元素操作」彼此解耦。以 zipWith 为例，它的签名是 (a -> b -> c) -> [a] -> [b] -> [c]：你只需传入任意二元组合函数（如 (+)、max、(*) 甚至 (++)），它就能把两条列表按位拉链式地合并成一条新列表。',
        '另一个小巧却高频的组合子是 flip :: (a -> b -> c) -> b -> a -> c，它把任意二元函数的前两个参数对调。当你想用部分应用固定一个函数的第二个参数，或者把参数顺序与现有管道对齐时，flip 能省去大量样板代码。例如 flip div 2 就是「整除 2」，flip zip [1,2,3] "abc" 则能把索引放进元组右侧。',
        '日常使用频率最高的两个组合子是 map 与 filter：map :: (a -> b) -> [a] -> [b] 保持列表形状不变、逐元素变换；filter :: (a -> Bool) -> [a] -> [a] 按谓词保留元素。得益于 Haskell 的惰性求值，即便你对一个庞大的降序列表 [100000,99999..] 做 filter，只要外层只取 head，求值器会在找到第一个满足条件的数时立刻停机，绝不会白白计算其余元素。',
        '让我们用《Haskell 趣学指南》中的经典案例来综合运用这些组合子：Collatz 序列（冰雹猜想）。规则很简单：对任意正整数 n，若 n == 1 则序列终止；若 n 为偶数则下一步为 n `div` 2；若 n 为奇数则下一步为 n * 3 + 1。我们要统计 1 到 100 之间，有多少个起点的 Collatz 链长度严格大于 15。只需写出单个起点的纯函数 chain，再把 map chain [1..100] 与 filter 串起来即可直接得出答案。',
      ],
      keyPoints: [
        '高阶函数通过参数化「行为」，把显式递归封装到经过验证的标准库组合子中',
        'map 与 filter 都是完全惰性的，与 takeWhile、head 组合时会在满足条件后立即短路停止',
        'flip 在部分应用与函数组合中极为有用，能把参数顺序调整到最便于柯里化的位置',
      ],
      code: {
        id: 'ch6-zipwith-flip',
        title: '自制 zipWith\' 与 flip\' 的高阶组合',
        description: '同一套 zipWith 骨架既能做向量相加、逐项取大，也能嵌套处理二维矩阵。',
        code: 'let zipWith\' _ [] _ = []; zipWith\' _ _ [] = []; zipWith\' f (x:xs) (y:ys) = f x y : zipWith\' f xs ys in (zipWith\' (+) [4,2,5,6] [2,6,2,3], zipWith\' max [6,3,2,1] [7,3,1,5], flip zip [1,2,3] "abc")',
        displayCode: `let zipWith' _ [] _          = []
    zipWith' _ _ []          = []
    zipWith' f (x:xs) (y:ys) = f x y : zipWith' f xs ys
in ( zipWith' (+) [4,2,5,6] [2,6,2,3]
   , zipWith' max [6,3,2,1] [7,3,1,5]
   , flip zip [1,2,3] "abc"
   )`,
        typeQuery: 'zipWith',
        expectedOutput: '([6,8,7,9],[7,3,2,5],[(\'a\',1),(\'b\',2),(\'c\',3)])',
      },
      extraCodes: [
        {
          id: 'ch6-collatz-chains',
          title: 'Collatz 冰雹序列：统计长度 > 15 的链条数',
          description: 'LYAH 第六章经典案例：先定义单条 chain，再用 map 与 filter 统计 1..100 中长度大于 15 的链数量。',
          code: 'let chain 1 = [1]; chain n | even n = n : chain (n `div` 2) | otherwise = n : chain (n * 3 + 1); isLong xs = length xs > 15 in (chain 13, length (filter isLong (map chain [1..100])))',
          displayCode: `let chain 1 = [1]
    chain n
      | even n    = n : chain (n \`div\` 2)
      | otherwise = n : chain (n * 3 + 1)
    isLong xs = length xs > 15
in (chain 13, length (filter isLong (map chain [1..100])))`,
          typeQuery: 'filter',
          expectedOutput: '([13,40,20,10,5,16,8,4,2,1],66)',
        },
        {
          id: 'ch6-largest-divisible',
          title: '惰性筛选：100000 以内最大的 3829 倍数',
          description: '配合倒序区间与 head，filter 找到第一个命中项后立即停机。',
          code: 'head (filter (\\x -> x `mod` 3829 == 0) [100000,99999..])',
          typeQuery: 'takeWhile',
          expectedOutput: '99554',
        },
      ],
    },
    {
      id: 'lambdas-and-patterns',
      heading: 'Lambda 匿名函数与模式匹配参数',
      lead: '只用一次的小函数不必起名字；用一撇反斜杠 \\ 写下希腊字母 λ 的模样。',
      content: [
        '在上面的 Collatz 统计中，我们专门为 length xs > 15 取了个名字 isLong，但这个函数在整段程序里只出现了一次。遇到这种一次性回调逻辑时，Lambda（匿名函数）是最自然的选择。Haskell 用反斜杠 \\ 模拟 λ 符号，写作 \\xs -> length xs > 15，并且通常用圆括号括起来，以免它的作用域一路向右吞掉整行剩余表达式。',
        'Lambda 不仅可以接收多个参数（如 \\a b -> (a * 30 + 3) / b），而且支持直接在参数位进行模式匹配。比如在 map (\\(a, b) -> a + b) [(1,2),(3,5),(6,3)] 中，Lambda 顺手把二元组拆成了 a 和 b。同时，Lambda 也能直接看出柯里化的展开形式：addThree x y z = x + y + z 与 addThree = \\x -> \\y -> \\z -> x + y + z 在语义上完全一致。',
        '不过，使用 Lambda 时需要保持克制。很多初学者在刚学会 Lambda 后，会忍不住写出 map (\\x -> x + 3) [1,6,3,2] 这样多余的代码，其实部分应用 map (+3) [1,6,3,2] 既更简洁又更直接。另一个需要注意的限制是：Lambda 只允许写一个模式分支，如果模式匹配失败（例如对空列表匹配 \\(x:xs) -> x），没有第二条方程兜底，会直接触发运行期异常。',
      ],
      keyPoints: [
        '语法：\\arg1 arg2 -> body，通常用圆括号界定范围，避免吞噬右侧表达式',
        '凡是能用部分应用或中缀截断（如 (+3)、flip (:)）清晰表达的场合，优先不用 Lambda',
        'Lambda 参数支持模式匹配解构元组或单构造子类型，但切勿用于可能失败的多构造子匹配（如 (x:xs)）',
      ],
      pitfall: {
        title: '不要把可失败模式放进 Lambda',
        body: '由于 Lambda 不能像顶层函数那样写多条模式方程，对列表写 \\(x:xs) -> x 一旦遇到空列表 [] 就会立刻崩溃。对于可能失败的分支，应当在内部使用 case 表达式或安全的模式函数。',
        wrongCode: 'map (\\(x:_) -> x) [[1,2], [], [3]]   -- 遇到 [] 立即抛出 Non-exhaustive patterns',
        rightCode: 'map (\\xs -> case xs of { (x:_) -> Just x; [] -> Nothing }) [[1,2], [], [3]]',
      },
      code: {
        id: 'ch6-lambda-patterns',
        title: 'Lambda 解构元组与多元 zipWith',
        description: '用 Lambda 直接解构二元组列表，以及作为 zipWith 的三参数匿名运算。',
        code: '(map (\\(a, b) -> a + b) [(1,2),(3,5),(6,3),(2,6)], zipWith (\\a b -> (a * 30 + 3) / b) [5,4,3,2,1] [1,2,3,4,5])',
        displayCode: `( map (\\(a, b) -> a + b) [(1,2), (3,5), (6,3), (2,6)]
, zipWith (\\a b -> (a * 30 + 3) / b) [5,4,3,2,1] [1,2,3,4,5]
)`,
        typeQuery: '\\(a, b) -> a + b',
        expectedOutput: '([3,8,9,8],[153.0,61.5,31.0,15.75,6.6])',
      },
    },
    {
      id: 'fold-family-anatomy',
      heading: 'Fold 家族解析：foldl、foldr 与结构同态',
      lead: '几乎所有把列表「压扁」成一个值（或重建成另一条列表）的递归模式，最终都归于 foldr 与 foldl。',
      content: [
        '仔细审视第五章和本章的递归函数：sum、product、elem、reverse、map、filter，它们全都遵循同一种结构——空列表返回基准值 z，非空列表把当前元素与剩余部分的结果合并。Fold（折叠）正是把这种「归约递归」抽象出来的通用高阶抽象。在现代 GHC 9.x（base 4.18+）中，foldr 与 foldl 的签名已泛化到 Foldable t 约束，当 t 为列表 [] 时，它们分别特化为 foldr :: (a -> b -> b) -> b -> [a] -> b 与 foldl :: (b -> a -> b) -> b -> [a] -> b。',
        '初学者最容易踩坑的是二元折叠函数的参数顺序：在 foldl（左折叠）中，累加器在左侧 (\\acc x -> ...)，每次从列表头部取出一个元素向左吸收；而在 foldr（右折叠）中，列表元素在左侧、累加器在右侧 (\\x acc -> ...)。记法非常直观——看字母 l / r 在单词哪一端，累加器 acc 就靠在参数列表的那一端（foldl 的 acc 在 left，foldr 的 acc 在 right）。',
        '更深一层看，foldr 拥有清晰的代数解释——结构同态（Catamorphism）。任何列表 [x1, x2, x3] 都是由构造子 (:) 与空表 [] 搭成的右结合链表 x1 : (x2 : (x3 : []))。foldr f z 所做的事情，就是机械地把每一个 (:) 替换成函数 f，把末尾的 [] 替换成初始值 z，从而直接得到 f x1 (f x2 (f x3 z))。这一视角直接解释了为什么 foldr (:) [] xs 恒等于 xs，以及为什么 map f xs 可以直接写成 foldr (\\x acc -> f x : acc) [] xs（头部追加只需 O(1)，而若用 foldl 尾部拼接 (++) 则会退化为 O(n^2)）。',
        '更重要的是，foldr 具备处理无限列表的能力。只要二元函数 f 在某些情况下不需要求值它的第二个参数（例如逻辑与 (&&) 遇到 False，或构造子 (:) 先吐出列表头部），foldr 就能直接短路或惰性地逐个产出元素，永远不必走到无限列表的尽头。相比之下，foldl 必须先一路遍历到列表末尾构造出最外层表达式，因此永远无法在无限列表上停机。',
        '此外，标准库还提供了无需显式初始值的变体 foldl1 与 foldr1，它们默认把列表的首元素或末元素当作初始累加器（如 maximum\' = foldr1 max）。但它们属于偏函数（Partial Functions）：一旦传入空列表 [] 就会抛出运行期异常，因此只在能静态或逻辑上保证非空时使用。',
      ],
      derivation: {
        title: '直观对比 foldl (-) 0 [1,2,3] 与 foldr (-) 0 [1,2,3]',
        steps: [
          {
            expression: 'foldl (-) 0 [1, 2, 3]',
            note: '左结合展开：(((0 - 1) - 2) - 3)',
          },
          {
            expression: '(((-1) - 2) - 3)  ==>  ((-3) - 3)  ==>  -6',
            note: '减法不满足结合律，左结合一路减下去得 -6',
          },
          {
            expression: 'foldr (-) 0 [1, 2, 3]',
            note: '右结合替换 (:) -> (-)、[] -> 0：1 - (2 - (3 - 0))',
          },
          {
            expression: '1 - (2 - 3)  ==>  1 - (-1)  ==>  2',
            note: '右结合交替抵消得 2，与左结合结果完全不同',
          },
        ],
      },
      keyPoints: [
        '参数顺序规则：foldl 使用 (\\acc x -> ...)；foldr 使用 (\\x acc -> ...)',
        'foldr 是列表的结构同态：把 (:) 换为 f、把 [] 换为 z，天然支持短路与无限列表',
        '用折叠构造新列表时优先用 foldr + (:)，避免 foldl + (++) 造成 O(n^2) 退化',
        'foldl1 / foldr1 省去初始值，但遇到空列表 [] 会崩溃',
      ],
      embedReduction: 'fold-comparison',
      code: {
        id: 'ch6-fold-compare',
        title: '左折叠 vs 右折叠与无限列表短路',
        description: '验证减法在 foldl/foldr 下的差异、用 foldr 实现 map，以及 foldr (&&) 在无限列表上的立即短路。',
        code: '(foldl (-) 0 [1,2,3], foldr (-) 0 [1,2,3], foldr (\\x acc -> x * 2 : acc) [] [1,2,3,4], foldr (&&) True (False : repeat True))',
        displayCode: `( foldl (-) 0 [1,2,3]
, foldr (-) 0 [1,2,3]
, foldr (\\x acc -> x * 2 : acc) [] [1,2,3,4]
, foldr (&&) True (False : repeat True)
)`,
        typeQuery: 'foldr',
        expectedOutput: '(-6,2,[2,4,6,8],False)',
      },
    },
    {
      id: 'fold-thunk-and-scans',
      heading: 'Thunk 空间泄漏、foldl\' 严格归约与 scanl / scanr 轨迹',
      lead: '为什么资深 Haskeller 总说「生产代码几乎永远不要用惰性 foldl」？',
      content: [
        '看到 foldl (+) 0 [1..1000000] 时，你也许会以为它像 C 语言的 for 循环一样，用一个寄存器变量 sum 边遍历边累加，只占 O(1) 常数内存。然而在 Haskell 默认的惰性求值下，事实恰恰相反：foldl 在遍历列表时并不会真的把 0 + 1 算成 1，而是在堆内存中层层包裹出一个巨大的延迟求值链（Thunk）：((((0 + 1) + 2) + 3) + ... + 1000000)。直到整条列表遍历完毕、外部要求打印最终结果时，运行时系统才被迫一层层剥开这百万层 Thunk——不仅耗尽数十兆堆内存，还极易触发栈溢出（Stack Overflow）。这种现象正是 Haskell 中常见的「空间泄漏」（Space Leak）。',
        '解决办法是使用严格左折叠 foldl\'（注意末尾的撇号）。foldl\' 在每一步迭代进入下一元素之前，都会通过 seq 把新累加器强制归约到弱头部范式（WHNF，对 Int/Double 等基础数值即完全算出具体数字），把堆上潜在的 Thunk 链当场压实为一个标量值，真正实现 O(1) 常数空间累加。值得一提的是，过去必须从 Data.List 或 Data.Foldable 显式导入 foldl\'，而自 GHC 9.10（base 4.20）起，Haskell 核心库委员会已正式将 foldl\' 加入 Prelude 默认导出。',
        '如果说 foldl / foldr 只交给你旅程终点的最终答案，那么 scanl 与 scanr 则是打开了黑盒的「飞行记录仪」：它们把折叠过程中每一步的中间累加器全都保留在结果列表里。scanl 的初始值在结果头部，末元素等于 foldl 的结果；scanr 的初始值在结果尾部，首元素等于 foldr 的结果。',
        'scanl 在配合无限列表时非常实用。来看原书的经典提问：所有自然数的平方根依次累加，需要多少项才能首次超过 1000？用 foldl 根本无法在无限列表 [1..] 上求解，而用 scanl1 (+) (map sqrt [1..]) 则会惰性地逐项吐出前缀和，再用 takeWhile (< 1000) 截断并计数加 1，一行代码即可求得答案。',
      ],
      imperativeContrast: {
        title: '堆上 Thunk 堆积 vs 严格原地压实',
        imperativeLabel: '惰性 foldl（空间泄漏隐患）',
        imperative: `-- 每一步只包裹 Thunk，不立刻做加法：
foldl (+) 0 [1, 2, 3, 4]
=> foldl (+) (0 + 1) [2, 3, 4]
=> foldl (+) ((0 + 1) + 2) [3, 4]
=> foldl (+) (((0 + 1) + 2) + 3) [4]
=> ((((0 + 1) + 2) + 3) + 4)  -- O(n) 堆空间`,
        haskell: `-- foldl' 每步将累加器强制求值到 WHNF：
foldl' (+) 0 [1, 2, 3, 4]
=> foldl' (+) 1 [2, 3, 4]
=> foldl' (+) 3 [3, 4]
=> foldl' (+) 6 [4]
=> 10  -- O(1) 常数空间`,
        insight:
          '口诀：需要惰性产出列表或短路时用 foldr；需要将整个结构严格归约为单个标量（如求和、计数、构建 Map）时用 foldl\'；几乎永远避开惰性 foldl。',
      },
      pitfall: {
        title: '不要用 filter (<1000) 去截断无限 scanl 列表',
        body: '求自然数平方根和首次超过 1000 时，必须用 takeWhile (<1000) 而非 filter (<1000)。因为 filter 在看到第一个 >= 1000 的数后，不知道后续无限流里还会不会再变小，会一直向后检查导致永不终止。',
        wrongCode: 'length (filter (<1000) (scanl1 (+) (map sqrt [1..])))  -- 永不终止',
        rightCode: 'length (takeWhile (<1000) (scanl1 (+) (map sqrt [1..]))) + 1  -- 立即返回 131',
      },
      embedAnimation: 'fold-reduction',
      code: {
        id: 'ch6-foldl-strict-and-scan',
        title: '严格 foldl\' 与 scanl 无限前缀和',
        description: '演示 foldl\' 严格求和、scanl/scanr 中间轨迹，以及 LYAH 经典问题「自然数平方根累加超 1000 需要多少项」。',
        code: '(foldl\' (+) 0 [1..100], scanl (+) 0 [3,5,2,1], scanr (+) 0 [3,5,2,1], length (takeWhile (<1000) (scanl (+) 0 (map sqrt [1..]))))',
        displayCode: `( foldl' (+) 0 [1..100]
, scanl (+) 0 [3,5,2,1]
, scanr (+) 0 [3,5,2,1]
, length (takeWhile (<1000) (scanl (+) 0 (map sqrt [1..])))
)`,
        typeQuery: "foldl'",
        expectedOutput: '(5050,[0,3,8,10,11],[11,8,3,1,0],131)',
      },
    },
    {
      id: 'apply-and-composition',
      heading: '($) 函数应用运算符与 (.) 函数组合（Point-free 风格）',
      lead: '如何消除层层嵌套的右括号，把多步数据变换改写成自右向左的清晰流水线？',
      content: [
        '写多了嵌套的高阶表达式后，代码里很快就会长出一串恼人的右括号：sum (filter (> 10) (map (*2) [2..10]))。Haskell 引入了一个定义朴素却十分实用的运算符 ($) :: (a -> b) -> a -> b，它的定义只有一行：f $ x = f x。它和普通空格的区别在于优先级与结合性：普通空格拥有最高优先级（10）且左结合，而 ($) 拥有最低优先级（infixr 0 $）且右结合。这意味着 ($) 就像一扇隐形的左括号，一直延伸到表达式的最右端才自动闭合。于是上面的表达式立刻简化为 sum $ filter (> 10) $ map (*2) [2..10]。',
        '不仅如此，既然 ($) 本身是一个一等函数，它还可以把「喂入参数」本身当成操作来映射。例如 map ($ 3) [(4+), (10*), (^2), sqrt] 会把数字 3 依次送进列表里的四个函数，一次性产出四个计算结果。',
        '常与 ($) 配合使用的是数学课上早已熟悉的函数组合运算符 (.) :: (b -> c) -> (a -> b) -> a -> c，定义为 (f . g) x = f (g x)。当你只需要把几个一元函数首尾相接、构造出一个全新函数时，(.) 能让你省去中间形参变量——这种不显式写出输入参数的编程风格被称为 Point-free（无点风格，这里的 Point 指代数学上的参数点，而非点号本身）。',
        '例如，将 fn x = ceiling (negate (tan (cos (max 50 x)))) 改写为 fn = ceiling . negate . tan . cos . max 50，不仅消灭了所有括号与重复提及的 x，而且把整个计算流程清晰地读作一条自右向左的变换管道。在多参数场景下，也可以配合 ($) 与 (.) 写出清晰易读的表达式，例如计算所有小于 10000 的奇数平方和：sum . takeWhile (<10000) . filter odd . map (^2) $ [1..]。',
      ],
      embedReduction: 'currying-compose',
      derivation: {
        title: '用 (.) 与 ($) 将嵌套调用重构为 Point-free 管道',
        steps: [
          {
            expression: 'oddSquareSum = sum (takeWhile (<10000) (filter odd (map (^2) [1..])))',
            note: '原始嵌套版本：括号层级深，阅读时需不断配对括号',
          },
          {
            expression: 'oddSquareSum = sum . takeWhile (<10000) . filter odd . map (^2) $ [1..]',
            note: '用 (.) 串联纯转换函数，用 ($) 在最右侧一次性喂入无限数据源 [1..]',
          },
          {
            expression: 'map (negate . abs) [5,-3,-6,7,-3,2]',
            note: 'Point-free 替代 Lambda (\\x -> negate (abs x))，清晰直白',
          },
        ],
      },
      keyPoints: [
        '($) 优先级最低（0）且右结合，常用来消除右侧层层嵌套的圆括号',
        'map ($ 3) [f, g, h] 展示了「把同一数据广播到一组函数」的高阶技巧',
        '(.) 是函数组合：先应用右侧函数再应用左侧函数，适合构造无冗余中间变量的 Point-free 函数',
        'Point-free 旨在提升清晰度而非追求写法简短：若组合链过长反而晦涩，适度用 let 拆出命名中间步骤是更好的工程习惯',
      ],
      code: {
        id: 'ch6-dollar-and-compose',
        title: '($) 广播应用与 (.) 函数组合管道',
        description: '体验 map ($ 3) 广播调用、Point-free 组合，以及计算小于 10000 的奇数平方和。',
        code: '(map ($ 3) [(4+), (10*), (^2)], map (negate . sum . tail) [[1..5],[3..6],[1..7]], sum . takeWhile (<10000) . filter odd . map (^2) $ [1..])',
        displayCode: `( map ($ 3) [(4+), (10*), (^2)]
, map (negate . sum . tail) [[1..5], [3..6], [1..7]]
, sum . takeWhile (<10000) . filter odd . map (^2) $ [1..]
)`,
        typeQuery: '(.)',
        expectedOutput: '([7,30,9],[-14,-15,-27],166650)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '减号部分应用误写成 (-4)',
      detail: '(-4) 在语法上表示负数 -4 而非函数，必须使用 subtract 4。',
    },
    {
      title: '混淆 foldl 与 foldr 的参数顺序',
      detail: 'foldl 的函数是 (acc -> x -> acc)，foldr 的函数是 (x -> acc -> acc)，弄反会导致类型错误或结果颠倒。',
    },
    {
      title: '在大数据累加中使用惰性 foldl',
      detail: '惰性 foldl 会在堆上构建 O(n) 深度的未求值 Thunk 链引发空间泄漏，严格数值归约务必改用 foldl\'。',
    },
    {
      title: '对无限 scanl 列表误用 filter',
      detail: 'filter 永远不会提前终止，截断单调递增的无限列表必须使用 takeWhile。',
    },
  ],
  takeaways: [
    '你能利用箭头 (->) 右结合与函数应用左结合的规则，推导出部分应用（如 max 4、(/10)、subtract 4）的类型签名。',
    '你能根据参数顺序和短路行为区分 foldr 与 foldl，并判断何时必须用 foldr 处理无限列表或 O(1) 头插构造。',
    '你能解释为什么惰性 foldl 会在堆上堆积 Thunk 引发空间泄漏，以及 foldl\' 如何通过 WHNF 严格求值保持 O(1) 空间。',
    '你能使用 ($) 消除冗余右括号，并用 (.) 将多层嵌套调用重构为清晰的 Point-free 函数组合管道。',
  ],
  nextChapterPreview:
    '掌握高阶组合子后，下一章将进入模块系统与标准库生态，学习如何治理命名空间并按场景选用 Data.List、Data.Char、Data.Map 与 Data.Set。',
  quizzes: [
    {
      id: 'ch6-q1',
      question: '下面哪个表达式的求值结果是 [6, 16, 26]（把列表中每个数都减去 4）？',
      options: [
        'map (-4) [10, 20, 30]',
        'map (subtract 4) [10, 20, 30]',
        'map (4 -) [10, 20, 30]',
        'map (flip subtract 4) [10, 20, 30]',
      ],
      correctIndex: 1,
      hint: '回想一下 (-4) 的词法解析规则，以及 subtract x y 的定义是 y - x。',
      explanation:
        '(-4) 会被解析为负数字面量而非截断函数；(4 -) 计算的是 4 - x，会得到 [-6,-16,-26]；唯有 subtract 4 等价于 \\x -> x - 4，因此返回 [6, 16, 26]。',
      codeCheck: 'map (subtract 4) [10, 20, 30]',
    },
    {
      id: 'ch6-q2',
      question: '关于 foldr、foldl 与 foldl\'，下列说法哪一项是正确的？',
      options: [
        'foldl 可以安全地对无限列表短路求值，而 foldr 不能',
        'foldr 的折叠函数签名是 (acc -> x -> acc)，累加器位于第一参数',
        'foldl\' 在每步强制累加器求值到 WHNF，避免 foldl 的 Thunk 空间泄漏',
        '用 foldl (\\acc x -> acc ++ [f x]) [] 实现 map 比用 foldr 更快',
      ],
      correctIndex: 2,
      hint: '结合方向、短路能力与堆上 Thunk 累积是区分三者的核心。',
      explanation:
        'foldl\' 通过每步强制求值累加器到 WHNF，以 O(1) 常数空间完成严格左归约；相反，只有 foldr 支持无限列表短路与 O(1) 头部构造 (:)，且其折叠函数参数顺序为 (x -> acc -> acc)。',
      codeCheck: "foldl' (+) 0 [1..100]",
    },
    {
      id: 'ch6-q3',
      question: '表达式 map (negate . abs) [5, -3, -6, 7] 的求值结果是什么？',
      options: [
        '[5, 3, 6, 7]',
        '[-5, 3, 6, -7]',
        '[-5, -3, -6, -7]',
        '类型错误，negate 与 abs 不能用 (.) 组合',
      ],
      correctIndex: 2,
      hint: '函数组合 (f . g) x 先执行右侧的 g，再执行左侧的 f。',
      explanation:
        '(negate . abs) x 等价于 negate (abs x)：先对每个数取绝对值变成正数，再统一取负，因此所有元素都变成负数 [-5, -3, -6, -7]。',
      codeCheck: 'map (negate . abs) [5, -3, -6, 7]',
    },
  ],
  exercises: [
    {
      prompt: '使用 foldr 从零实现标准库函数 filter\' :: (a -> Bool) -> [a] -> [a]，并筛选出 [1..15] 中所有能被 3 整除的数。',
      hint: '在 foldr 的回调函数 (\\x acc -> ...) 中用 if p x then x : acc else acc，初始值为 []。',
      solution: 'filter\' p = foldr (\\x acc -> if p x then x : acc else acc) []',
      ghciCode: 'let filter\' p = foldr (\\x acc -> if p x then x : acc else acc) [] in filter\' (\\x -> x `mod` 3 == 0) [1..15]',
    },
    {
      prompt: '使用 foldl 与 flip (:) 一行实现 O(n) 复杂度的列表反转函数 reverse\'，并反转 "Haskell"。',
      hint: '注意 foldl 的函数需要接收 (acc -> x -> acc)，而 (:) 的参数顺序是 (x -> acc -> acc)，flip (:) 恰好吻合。',
      solution: 'reverse\' = foldl (flip (:)) []',
      ghciCode: 'let reverse\' = foldl (flip (:)) [] in reverse\' "Haskell"',
    },
    {
      prompt: '使用函数组合 (.) 与 ($) 写成 Point-free 风格，计算 [1..20] 中所有偶数的立方和。',
      hint: '从右向左依次串联 filter even、map (^3) 与 sum。',
      solution: 'evenCubeSum = sum . map (^3) . filter even',
      ghciCode: 'let evenCubeSum = sum . map (^3) . filter even in evenCubeSum [1..20]',
    },
  ],
};
