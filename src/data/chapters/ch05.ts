import type { Chapter } from '../../types/haskell';

export const ch05: Chapter = {
  id: 5,
  slug: 'recursion',
  partNumber: '第 05 章',
  lyahTitle: 'Recursion',
  title: '递归思维：用数学归纳法替代循环',
  subtitle: '用边界条件、结构缩减与惰性余递归替代可变循环，编写并分析从 maximum\' 到声明式 QuickSort 的递归函数',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 20,
  summary:
    '离开 `for` 循环和可变计数器后，初学者常对“如何重复处理任意长度的数据”感到无从下手。学完本章后，你能按边界条件与结构缩减设计递归函数、利用惰性求值构造有限消费的无限流，并能手推声明式 QuickSort 的归约过程及其工程性能权衡。',
  epigraph: {
    quote: '在 Haskell 中你不会说“把循环变量 i 从 0 加到 n”，而是声明“空列表的结果是什么，以及把大问题拆成首元素和剩余列表后结果是什么”。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '理解为什么纯函数式语言用递归而非可变循环变量来表达重复计算，并掌握边界条件前置与结构严格缩减的设计原则',
    '熟练写出 `maximum\'`、`replicate\'`、`take\'`、`reverse\'` 的递归定义与守卫配合',
    '掌握惰性无限递归（如 `repeat\'`）与双列表同步递归（`zip\'`）以及短路递归（`elem\'`）的设计套路',
    '理解声明式 QuickSort 作为递归规格的分治思想，能够手工推演其逐层归约步骤，并辨析它与原地数组排序的工程权衡',
  ],
  relatedReduction: 'infinite-fibs',
  hackageRefs: ['prelude-map', 'prelude-filter', 'foldable-foldr'],
  sections: [
    {
      id: 'ch05-recursive-mindset',
      heading: '一、递归思维与边界条件（Edge Condition）',
      lead: '为什么纯函数式语言没有 `for` 和 `while` 却依然能处理任意长度的数据？答案在于把“反复修改计数器”转化为按数据结构展开的递归定义。',
      content: [
        '在命令式语言中，重复做一件事通常意味着设置计数器 `i = 0`、在 `while` 或 `for` 循环中不断修改变量状态。但在纯函数式世界里，没有可以反复覆写的循环计数器——那么我们该如何处理任意长度的列表或树？答案是**递归（Recursion）**：用函数自身来定义函数。',
        '递归的思路与中学学过的**数学归纳法**相同。构思任何递归函数只需要清晰回答两个问题：\n1. **边界条件（Edge Condition / Base Case）是什么？** 也就是最简单、可以直接报出答案、不再继续递归的最小输入。例如空列表 `[]`、单元素列表 `[x]`、计数 `0` 或负数。\n2. **归纳步（Recursive Step）怎么缩小规模？** 假设函数已经能正确处理“规模更小的子问题”（比如列表的尾部 `xs` 或 `n - 1`），那该如何把当前这一步的元素 `x` 和子问题的答案拼起来，得到完整答案？',
        '**为什么把边界条件写在最前面、并保证结构严格缩减更好？** 一方面，模式匹配自上而下执行，把最具体的停机情况放在顶部能防止被通配递归分支抢先吃掉；另一方面，只要每一层递归都沿着严格变小的子结构前进（列表 `(x:xs)` 缩为 `xs`，正整数 `n` 缩为 `n - 1` 并用 `n <= 0` 兜底），你就无需在脑海里追踪十层调用栈——数学归纳法直接保证了任意有限输入都会终止并给出正确结果。',
        '以斐波那契数列为例：第 0 项是 0，第 1 项是 1（边界条件）；第 $n$ 项等于第 $n-1$ 项与第 $n-2$ 项之和（归纳步）。再比如列表求和 `sum\'`：空列表之和是 `0`，非空列表 `(x:xs)` 之和等于 `x + sum\' xs`。等你写熟了手写递归，第 6 章会进一步把这些反复出现的列表遍历骨架抽象为 `map`、`filter` 和 `fold`。',
      ],
      imperativeContrast: {
        title: '求列表元素之和：可变累加循环 vs 数学归纳定义',
        imperativeLabel: 'C / 命令式 for 循环',
        imperative: `int sum_array(const int *arr, int n) {
    int acc = 0;
    for (int i = 0; i < n; i++) {
        acc += arr[i];
    }
    return acc;
}`,
        haskell: `sum' :: Num a => [a] -> a
sum' []     = 0
sum' (x:xs) = x + sum' xs`,
        insight:
          '命令式实现需要维护下标 `i`、边界 `n` 与可变变量 `acc` 三个状态；递归定义直接把“列表和是什么”翻译成两行无状态的数学等式。',
      },
      keyPoints: [
        '写递归的基本步骤：先在顶部锁定边界条件（Base Case），再确保归纳步把输入拆成“当前元素 + 严格更小的子结构”。',
        '数值计数型边界应防御性地写 `n <= 0` 而非仅匹配 `0`，防止负数输入越过边界造成死循环。',
        '列表本身就是递归定义的数据结构（要么是 `[]`，要么是 `x : xs`），因此可以直接配合模式匹配逐层拆解。',
      ],
      pitfall: {
        title: '直觉陷阱：遗漏负数边界导致 `replicate\' (-2) 5` 无限递归',
        body: '如果只写 `replicate\' 0 _ = []` 而没有用守卫拦截 `n <= 0`，一旦传入负数（如 `replicate\' (-1) 5`），递归参数会沿着 `-1 -> -2 -> -3 ...` 持续远离 `0`，永不终止直到耗尽内存或超时。',
        wrongCode: 'replicate\' 0 _ = []\nreplicate\' n x = x : replicate\' (n - 1) x   -- replicate\' (-1) 5 会无限递归',
        rightCode: 'replicate\' n x\n  | n <= 0    = []\n  | otherwise = x : replicate\' (n - 1) x',
      },
      code: {
        id: 'ch05-sum-fib',
        title: '热身：递归版 sum\'、length\' 与斐波那契数列',
        description: '用最精炼的两条到三条等式，分别表达列表求和、求长与斐波那契数列。',
        code: "let sum' [] = 0\n    sum' (x:xs) = x + sum' xs\n    length' [] = 0\n    length' (_:xs) = 1 + length' xs\n    fib 0 = 0\n    fib 1 = 1\n    fib n = fib (n - 1) + fib (n - 2)\nin (sum' [1..10], length' \"Haskell\", map fib [0..8])",
        expectedOutput: '(55,7,[0,1,1,2,3,5,8,13,21])',
      },
    },
    {
      id: 'ch05-classic-recursions',
      heading: '二、经典递归函数推导：`maximum\'`、`replicate\'`、`take\'` 与 `reverse\'`',
      lead: '从零写出 Prelude 中四个最具代表性的递归函数，观察单边界、双边界与复杂度特征。',
      content: [
        '先看 **`maximum\' :: Ord a => [a] -> a`**。如何递归定义“非空列表的最大值”？先定边界：空列表没有最大值（显式抛错或改用 `Maybe`），**单元素列表 `[x]` 的最大值就是 `x` 本身**。对于更长的列表 `(x:xs)`，先递归求出尾部最大值 `maximum\' xs`，再用内置的 `max` 函数与首元素比较：`maximum\' (x:xs) = max x (maximum\' xs)`。**为什么这样写比用 `where maxTail = maximum\' xs` 加 `if/guards` 更好？** 它把“两值取大”的职责直接交给 `max`，递归等式只负责沿着列表结构拆解，代码更短且减少了写反比较方向的机会。',
        '接着看 **`replicate\' :: Int -> a -> [a]`**（生成一个包含 `n` 个 `x` 的列表）。这里需要按数值范围判断，因此用守卫比纯模式匹配更安全：当 `n <= 0` 时直接返回 `[]`；否则返回 `x : replicate\' (n - 1) x`——把一个 `x` 放在“剩余 `n - 1` 个 `x`”的最前面。',
        '第三个经典案例 **`take\' :: Int -> [a] -> [a]`** 有**两个**独立的边界条件：第一，无论列表还有多少元素，只要 `n <= 0` 就停手返回 `[]`（注意这条守卫故意不写 `otherwise`，让 `n > 0` 的情况自然“跌落”到下一条模式匹配）；第二，无论 `n` 多大，只要列表已空 `take\' _ [] = []`，也返回 `[]`；最后，当 `n > 0` 且列表非空 `(x:xs)` 时，取出 `x` 并递归 `x : take\' (n - 1) xs`。**为什么这样拆分两条边界更好？** 计数归零与列表耗尽是两个正交的停机条件，分列成两条短等式，比把它们嵌套进一层 `if-else` 更易核对是否遗漏。',
        '第四个函数 **`reverse\' :: [a] -> [a]`** 的直觉同样直白：空列表反转还是 `[]`；`(x:xs)` 反转就是先把尾部 `xs` 反转好，再把 `x` 粘到末尾：`reverse\' (x:xs) = reverse\' xs ++ [x]`。（小预告：这种朴素写法虽然清晰易懂，但因为反复在右侧追加导致每次 `(++)` 遍历已反转部分，总耗时为 $O(n^2)$，第 6 章我们会用累加器与 `foldl` 把它优化成 $O(n)$。）',
      ],
      derivation: {
        title: '逐步展开：`maximum\' [2, 5, 1]` 的递归归约链',
        steps: [
          {
            expression: "maximum' [2, 5, 1]",
            note: '匹配 (x:xs)，其中 x = 2, xs = [5, 1]',
          },
          {
            expression: "max 2 (maximum' [5, 1])",
            note: '继续展开子问题 maximum\' [5, 1]',
          },
          {
            expression: "max 2 (max 5 (maximum' [1]))",
            note: '触及单元素边界条件 maximum\' [1] = 1',
          },
          {
            expression: 'max 2 (max 5 1)  ==>  max 2 5  ==>  5',
            note: '结果自底向上层层汇总，返回最终最大值 5',
          },
        ],
      },
      keyPoints: [
        '在 `take\'` 中，不带 `otherwise` 的守卫在条件为 `False` 时会自动继续向下匹配后续模式等式。',
        '`maximum\' (x:xs) = max x (maximum\' xs)` 通过复用 `max`，把两值比较与列表递归解耦。',
        '递归函数常常不只一个边界条件（如 `take\'` 需同时防范 `n <= 0` 与空列表 `[]`）。',
      ],
      pitfall: {
        title: '直觉陷阱：忘记为空列表定义分支，导致 `maximum\' []` 抛出非穷尽匹配异常',
        body: '如果只写了 `[x]` 和 `(x:xs)` 两条分支，一旦输入空列表 `[]`，运行时会直接崩溃并报 `*** Exception: Non-exhaustive patterns in function maximum\'`。至少应显式写出 `maximum\' [] = error "maximum of empty list"` 让错误信息清晰可读，或在工程代码中将返回类型改为更安全的 `Maybe a`（第 8 章详述）。',
        wrongCode: 'maximum\' [x] = x\nmaximum\' (x:xs) = max x (maximum\' xs)  -- maximum\' [] 报错：Non-exhaustive patterns',
        rightCode: 'maximum\' []     = error "maximum of empty list"\nmaximum\' [x]    = x\nmaximum\' (x:xs) = max x (maximum\' xs)',
      },
      code: {
        id: 'ch05-four-classics',
        title: '亲手重铸 maximum\'、replicate\'、take\' 与 reverse\'',
        description: '验证四个基础递归函数的正确性，包括边界条件（n <= 0、空列表、单元素列表）。',
        code: "let maximum' [x] = x\n    maximum' (x:xs) = max x (maximum' xs)\n    replicate' n x\n      | n <= 0    = []\n      | otherwise = x : replicate' (n - 1) x\n    take' n _ | n <= 0 = []\n    take' _ [] = []\n    take' n (x:xs) = x : take' (n - 1) xs\n    reverse' [] = []\n    reverse' (x:xs) = reverse' xs ++ [x]\nin (maximum' [2, 9, 5, 1], replicate' 4 'A', take' 3 [10,20,30,40], take' 5 [1,2], reverse' [1,2,3,4])",
        displayCode: `let maximum' [x]    = x
    maximum' (x:xs) = max x (maximum' xs)

    replicate' n x
      | n <= 0    = []
      | otherwise = x : replicate' (n - 1) x

    take' n _ | n <= 0 = []
    take' _ []         = []
    take' n (x:xs)     = x : take' (n - 1) xs

    reverse' []     = []
    reverse' (x:xs) = reverse' xs ++ [x]
in ( maximum' [2, 9, 5, 1]
   , replicate' 4 'A'
   , take' 3 [10,20,30,40]
   , take' 5 [1,2]
   , reverse' [1,2,3,4]
   )`,
        expectedOutput: '(9,"AAAA",[10,20,30],[1,2],[4,3,2,1])',
      },
    },
    {
      id: 'ch05-infinite-and-dual',
      heading: '三、无限结构与双列表递归：`repeat\'`、`zip\'` 与 `elem\'`',
      lead: '在惰性求值下，没有边界条件的递归也能安全构造无限流；双列表递归与短路递归则体现模式匹配的清晰分工。',
      content: [
        '前面反复强调“有限递归必须有边界条件”，现在来看一个重要例外——**`repeat\' x = x : repeat\' x`**。它没有边界条件，却在 Haskell 中完全合法且实用。原因在于第 1 章学过的惰性求值：`(:)` 构造子并不会提前把右侧的 `repeat\' x` 展开到底，而是先交出头部 `x`，把尾部包装成挂起的 Thunk。当你运行 `take\' 5 (repeat\' 3)` 时，`take\'` 充当外部的终止边界，拉取 5 次便停止。这种依靠构造子按需持续产出数据而不要求自身终结的递归形式，在函数式理论中被称为**余递归（Corecursion）**。',
        '接着看双列表同步递归的代表 **`zip\' :: [a] -> [b] -> [(a, b)]`**。既然同时遍历两个列表，自然有两个独立终止条件：只要左侧空了 `zip\' _ [] = []`，或者右侧空了 `zip\' [] _ = []`，拉链就立刻结束；否则同时拆开两侧头部配对：`(x, y) : zip\' xs ys`。正因为任一侧为空就会终止，它可以直接配合无限流 `repeat\'` 使用，比如 `zip\' [1, 2, 3] (repeat\' "ok")` 会精准产出 3 个配对。',
        '最后看成员检查函数 **`elem\' :: Eq a => a -> [a] -> Bool`**。边界是空列表：`elem\' _ [] = False`（空列表不包含任何元素）；递归步检查首元素 `x`：如果 `a == x` 直接**短路返回 `True`**，不必继续扫描剩余列表；否则继续向尾部求证 `elem\' a xs`。因为短路求值，即使在无限列表中查找存在的元素（例如 ``5 `elem\'` [1..]``），也能在第 5 步直接返回 `True`；不过查找不存在的元素时仍不会终止。',
      ],
      keyPoints: [
        '得益于惰性求值，像 `repeat\' x = x : repeat\' x` 这样生产无限结构的余递归完全合法，只要交由有限消费者按需拉取即可。',
        '双列表递归（如 `zip\'`）只需把两侧各自的空列表边界都写清楚，代码结构就很清晰。',
        '`elem\'` 在命中目标时立刻短路返回 `True`，无需遍历余下元素。',
      ],
      embedReduction: 'infinite-fibs',
      code: {
        id: 'ch05-repeat-zip-elem',
        title: '无限流 repeat\'、双列表 zip\' 与短路 elem\'',
        description: '组合自定义无限流 repeat\'、zip\' 与 elem\'，直观验证惰性截断与短路求值。',
        code: "let repeat' x = x : repeat' x\n    zip' _ [] = []\n    zip' [] _ = []\n    zip' (x:xs) (y:ys) = (x, y) : zip' xs ys\n    elem' _ [] = False\n    elem' a (x:xs)\n      | a == x    = True\n      | otherwise = elem' a xs\nin (take 5 (repeat' 7), zip' [1,2,3] (repeat' \"hi\"), elem' 5 [1..], elem' 9 [1,3,5,7])",
        displayCode: `let repeat' x = x : repeat' x

    zip' _ []          = []
    zip' [] _          = []
    zip' (x:xs) (y:ys) = (x, y) : zip' xs ys

    elem' _ [] = False
    elem' a (x:xs)
      | a == x    = True
      | otherwise = elem' a xs
in ( take 5 (repeat' 7)
   , zip' [1,2,3] (repeat' "hi")
   , elem' 5 [1..]
   , elem' 9 [1,3,5,7]
   )`,
        expectedOutput: '([7,7,7,7,7],[(1,"hi"),(2,"hi"),(3,"hi")],True,False)',
      },
    },
    {
      id: 'ch05-quicksort',
      heading: '四、声明式 QuickSort：递归规格与工程权衡',
      lead: '怎样用递归直接表达“有序列表的定义”，又该如何看待这种写法与原地数组排序之间的取舍？',
      content: [
        '在命令式教科书里，快速排序通常需要几十行数组下标、双指针与原地交换代码；如果先放下内存布局，纯粹从“一个排好序的列表究竟是什么”出发来陈述它的分治不变量，只需要两条规则：',
        '1. **边界条件**：空列表 `[]` 已经是排好序的，直接返回 `[]`；\n2. **分治归纳步**：对于非空列表 `(x:xs)`，选首元素 `x` 作为基准值（Pivot）。那么整个排好序的列表，必然等于：\n   - **所有小于等于 `x` 的元素排好序的结果**（`smallerSorted`）\n   - 拼上基准元素 `[x]`\n   - 再拼上 **所有严格大于 `x` 的元素排好序的结果**（`biggerSorted`）。',
        '结合第 2 章的列表推导和第 4 章的局部绑定，整个定义直接写成可执行代码：\n```haskell\nquicksort :: Ord a => [a] -> [a]\nquicksort [] = []\nquicksort (x:xs) =\n  let smallerSorted = quicksort [a | a <- xs, a <= x]\n      biggerSorted  = quicksort [a | a <- xs, a > x]\n  in  smallerSorted ++ [x] ++ biggerSorted\n```\n留意它的多态类型 `Ord a => [a] -> [a]`：无需修改实现，它既能排序整数列表，也能直接把字符串里的字符按字典序排列。',
        '**为什么这段代码值得学习，又有哪些工程权衡？** 作为**递归规格（Recursive Specification）**，它直接把排序不变量写成了代码，消除了下标越界、指针错位与边界 off-by-one 错误；同时在惰性求值下，仅取最小元素 `head (quicksort xs)` 只需展开左侧分支，平均仅耗时 $O(n)$。但相比经典原地数组 QuickSort，它也有明确的性能代价：每层划分对 `xs` 遍历了两次、反复构造新链表而非原地交换、且固定选首元素作基准在已排序列表上会退化为 $O(n^2)$。因此真实工程中，标准库 `Data.List.sort` 采用的是稳定的自底向上归并排序，而对内存吞吐敏感的场景则会借助 `Data.Vector.Algorithms` 的可变数组实现。分清“算法规格表达”与“底层内存实现”的边界，是工程落地的关键。',
      ],
      derivation: {
        title: '手推 QuickSort：`quicksort [5, 1, 9, 4, 6, 7, 3]` 的分治归约树',
        steps: [
          {
            expression: 'quicksort [5, 1, 9, 4, 6, 7, 3]',
            note: 'Pivot = 5；左侧筛选 <=5 得 [1, 4, 3]，右侧筛选 >5 得 [9, 6, 7]',
          },
          {
            expression: 'quicksort [1, 4, 3] ++ [5] ++ quicksort [9, 6, 7]',
            note: '递归拆解左右两棵独立子问题，彼此无共享可变状态',
          },
          {
            expression: '(quicksort [] ++ [1] ++ quicksort [4, 3]) ++ [5] ++ (quicksort [6, 7] ++ [9] ++ quicksort [])',
            note: '左枝 Pivot = 1；右枝 Pivot = 9，空列表直接触达边界 []',
          },
          {
            expression: '([] ++ [1] ++ ([3] ++ [4] ++ [])) ++ [5] ++ (([] ++ [6] ++ [7]) ++ [9] ++ [])',
            note: '子列表 [4, 3] 排成 [3, 4]，[6, 7] 排成 [6, 7]',
          },
          {
            expression: '[1, 3, 4, 5, 6, 7, 9]',
            note: '所有有序片段依次拼接，得到最终有序列表',
          },
        ],
      },
      keyPoints: [
        '声明式 QuickSort 的核心是“基准左侧全 ≤ x，基准右侧全 > x，两边各自递归排序再拼接”。',
        '多态约束 `Ord a =>` 让同一份代码适用于整数、浮点数、字符、字符串乃至元组。',
        '划分条件必须一侧包含等号（`<= x` 与 `> x`），否则与基准相等的重复元素会被丢失。',
      ],
      pitfall: {
        title: '直觉陷阱：QuickSort 划分条件写成 `< x` 和 `> x` 导致重复元素丢失',
        body: '如果左侧用 `a < x`、右侧用 `a > x`，列表中所有与基准 `x` 相等的重复元素会被两边同时过滤掉。例如执行 `quicksort [3, 1, 3, 2, 3]` 会错误地返回 `[1, 2, 3]` 而非 `[1, 2, 3, 3, 3]`。务必在其中一侧包含等号（`a <= x`）。',
        wrongCode: 'smallerSorted = quicksort [a | a <- xs, a < x]   -- quicksort [3,1,3,2,3] 错误返回 [1,2,3]',
        rightCode: 'smallerSorted = quicksort [a | a <- xs, a <= x]  -- quicksort [3,1,3,2,3] 正确返回 [1,2,3,3,3]',
      },
      code: {
        id: 'ch05-quicksort-demo',
        title: '运行经典声明式 QuickSort（数字与字符串双测）',
        description: '测试含重复元素的整数列表以及英语句子的字符排序。',
        code: 'quicksort :: Ord a => [a] -> [a]\nquicksort [] = []\nquicksort (x:xs) = let { smallerSorted = quicksort [a | a <- xs, a <= x]; biggerSorted = quicksort [a | a <- xs, a > x] } in smallerSorted ++ [x] ++ biggerSorted\n(quicksort [10,2,5,3,1,6,7,4,2,3,4,8,9], quicksort "the quick brown fox")',
        displayCode: `quicksort :: Ord a => [a] -> [a]
quicksort [] = []
quicksort (x:xs) =
  let smallerSorted = quicksort [a | a <- xs, a <= x]
      biggerSorted  = quicksort [a | a <- xs, a > x]
  in  smallerSorted ++ [x] ++ biggerSorted

( quicksort [10,2,5,3,1,6,7,4,2,3,4,8,9]
, quicksort "the quick brown fox"
)`,
        expectedOutput: '([1,2,2,3,3,4,4,5,6,7,8,9,10],"   bcefhiknooqrtuwx")',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '遗漏边界条件或未拦截负数输入',
      detail: '数值计数型递归（如 `take\'`、`replicate\'`）应使用 `n <= 0` 而非仅匹配 `0`，防止负数参数引发永不收敛的递归。',
    },
    {
      title: 'QuickSort 漏掉等号丢失重复元素',
      detail: '分治划分时必须一侧用 `<= x`、另一侧用 `> x`，确保列表中与 Pivot 相等的重复项被完整保留。',
    },
    {
      title: '把朴素尾部 `(++)` 递归误认为线性复杂度',
      detail: '`reverse\' (x:xs) = reverse\' xs ++ [x]` 虽然清晰，但每层拼接耗时 O(n)，总复杂度为 O(n²)，工程中应改用累加器或 `foldl\'`。',
    },
  ],
  takeaways: [
    '你能按“边界条件前置 + 结构严格缩减”的原则设计列表与数值递归，并用 `n <= 0` 防御负数输入。',
    '你能处理多边界递归（如 `take\'` 与 `zip\'`），并解释无边界的余递归 `repeat\'` 在惰性求值下为何能安全配合有限消费者终止。',
    '你能手推声明式 QuickSort 的归约树，说明为何必须用 `<= x` 保留重复项，以及它与原地数组排序之间的可读性与性能权衡。',
    '你能识别朴素 `reverse\'` 因反复调用 `(++)` 导致的 $O(n^2)$ 复杂度问题，为后续引入累加器与折叠做好准备。',
  ],
  nextChapterPreview:
    '亲手写过一遍常见列表递归后，下一章将把这些重复出现的遍历骨架提炼为高阶函数——深入柯里化、`map`/`filter`、`fold` 归约家族与函数组合管道。',
  quizzes: [
    {
      id: 'ch05-q1',
      question: '在自定义 `take\'` 时，写下 `take\' n _ | n <= 0 = []` 且故意不写 `otherwise` 分支，会发生什么？',
      options: [
        '编译直接报错，守卫必须永远包含 `otherwise`',
        '当 `n > 0` 时该守卫求值为 `False`，自动继续向下尝试下一条模式匹配等式',
        '程序会在运行时立刻抛出 Non-exhaustive guards 异常',
        '无论 `n` 是多少都返回空列表',
      ],
      correctIndex: 1,
      hint: '回忆守卫与后续模式等式之间的“跌落（fall-through）”规则。',
      explanation:
        '当一条模式等式的守卫全部为 `False` 时，GHC 会自动落入下一条模式匹配等式（如 `take\' _ [] = []` 和 `take\' n (x:xs) = ...`），使数值守卫与列表模式顺畅衔接。',
    },
    {
      id: 'ch05-q2',
      question: '表达式 `elem\' 4 [1..]`（在无限自然数列表中查找 `4`）会怎样运行？',
      options: [
        '陷入死循环，因为 `[1..]` 是无限列表',
        '在第 4 步匹配到 `4 == 4` 时立刻短路返回 `True`',
        '抛出栈溢出错误',
        '返回 `False`，因为 `elem\'` 不支持区间语法',
      ],
      correctIndex: 1,
      hint: '回想 `elem\'` 在 `a == x` 时是否还会递归检查 `xs`。',
      explanation:
        '当 `a == x` 成立时，`elem\'` 直接返回 `True` 而不再触碰剩余的无限 Thunk；不过请注意，查找不存在的元素（如 `elem\' 0 [1..]`）才会永不终止。',
      codeCheck: 'elem 4 [1..]',
    },
    {
      id: 'ch05-q3',
      question: '如果将声明式 QuickSort 的两行列表推导错写成 `[a | a <- xs, a < x]` 和 `[a | a <- xs, a > x]`，执行 `quicksort [3, 1, 3, 2, 3]` 会得到什么？',
      options: [
        '`[1, 2, 3, 3, 3]`',
        '`[1, 2, 3]`（所有与 Pivot 相等的重复元素都被丢弃了）',
        '`[3, 3, 3, 2, 1]`',
        '无限递归死循环',
      ],
      correctIndex: 1,
      hint: '当 Pivot `x = 3` 时，`xs` 里的另外两个 `3` 既不满足 `< 3` 也不满足 `> 3`。',
      explanation:
        '因为两个推导式都排除了 `a == x`，多余的重复元素全部被悄悄过滤掉了。这虽然恰好能起到“排序并去重”的效果，但作为通用排序算法则是严重 Bug，务必在一侧保留等号 `<=`。',
    },
  ],
  exercises: [
    {
      prompt: '编写递归函数 `product\'`，计算列表中所有数的乘积（思考：空列表的乘积边界应该是 `0` 还是 `1`？）。',
      hint: '乘法单位元是 `1`——若空列表返回 `0`，所有乘积都会变成 `0`。',
      solution: "let product' [] = 1\n    product' (x:xs) = x * product' xs\nin product' [1, 2, 3, 4, 5]",
      ghciCode: "let product' [] = 1\n    product' (x:xs) = x * product' xs\nin product' [1, 2, 3, 4, 5]",
    },
    {
      prompt: '用递归实现 `drop\' :: Int -> [a] -> [a]`，丢弃列表前 `n` 个元素并返回剩余列表（妥善处理 `n <= 0` 与空列表边界）。',
      hint: '当 `n <= 0` 时原样返回整个列表 `xs`；列表为空返回 `[]`；否则丢掉 `x` 递归 `drop\' (n - 1) xs`。',
      solution: "let drop' n xs | n <= 0 = xs\n    drop' _ [] = []\n    drop' n (_:xs) = drop' (n - 1) xs\nin (drop' 3 [1,2,3,4,5], drop' 0 [1,2], drop' 5 [1,2])",
      ghciCode: "let drop' n xs | n <= 0 = xs\n    drop' _ [] = []\n    drop' n (_:xs) = drop' (n - 1) xs\nin (drop' 3 [1,2,3,4,5], drop' 0 [1,2], drop' 5 [1,2])",
    },
    {
      prompt: '改造声明式 QuickSort，写一个降序排列函数 `quicksortDesc`，让 `[3, 1, 4, 1, 5, 9, 2]` 输出 `[9, 5, 4, 3, 2, 1, 1]`。',
      hint: '把严格大于 `x` 的部分放到基准 `[x]` 左边，小于等于 `x` 的部分放到右边即可。',
      solution: 'quicksortDesc [] = []\nquicksortDesc (x:xs) = let { bigger = quicksortDesc [a | a <- xs, a > x]; smaller = quicksortDesc [a | a <- xs, a <= x] } in bigger ++ [x] ++ smaller\nquicksortDesc [3, 1, 4, 1, 5, 9, 2]',
      ghciCode: 'quicksortDesc [] = []\nquicksortDesc (x:xs) = let { bigger = quicksortDesc [a | a <- xs, a > x]; smaller = quicksortDesc [a | a <- xs, a <= x] } in bigger ++ [x] ++ smaller\nquicksortDesc [3, 1, 4, 1, 5, 9, 2]',
    },
  ],
};
