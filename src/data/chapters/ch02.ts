import type { Chapter } from '../../types/haskell';

export const ch02: Chapter = {
  id: 2,
  slug: 'starting-out',
  partNumber: '第 02 章',
  lyahTitle: 'Starting Out',
  title: '从零开始：GHCi、函数、列表、区间与元组',
  subtitle: '在 GHCi 中编写首批函数，掌握列表底层结构、区间生成、列表推导与定长元组配对',
  stage: 'foundations',
  stageLabel: '第一阶段 · 纯函数基石',
  difficulty: '入门',
  readingMinutes: 22,
  summary:
    '初进 GHCi 时，函数空格调用的优先级、必须带 `else` 的 `if` 表达式，以及 `(:)` 与 `(++)` 的性能差异往往最容易踩坑。学完本章后，你能编写并组合基础函数，合理选用列表操作与区间推导，并用元组和 `zip` 完成常见的数据配对与筛选。',
  epigraph: {
    quote: '在 Haskell 里，函数调用享有最高优先级——甚至不需要用括号把参数圈起来。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '熟练使用 GHCi 执行算术、布尔逻辑、前缀/中缀转换及负数括号规范',
    '编写首个自定义函数（doubleMe、doubleUs、doubleSmallNumber），理解 `if` 必须带 `else` 的表达式原则',
    '分清 `(++)` 与 `(:)` 在底层链表结构上的时间复杂度差异，熟练运用 `head/tail/init/last/take/drop/elem` 等基础列表函数',
    '利用 Range 区间、无限流生成函数（cycle/repeat/replicate）与列表推导解决组合筛选问题（如直角三角形）',
    '理解 Tuple 与 List 的本质区别（定长异构 vs 变长同构），掌握 `fst`/`snd` 与 `zip` 编号技巧',
  ],
  hackageRefs: ['prelude-map', 'prelude-filter', 'prelude-apply'],
  sections: [
    {
      id: 'ch02-ghci-basics',
      heading: '一、GHCi 交互与基础运算：前缀、中缀与布尔逻辑',
      lead: '在写完整脚本之前，先通过 GHCi 熟悉四则运算、布尔比较以及前缀与中缀函数调用规则。',
      content: [
        'GHCi（Glasgow Haskell Compiler interactive）是 Haskell 的交互式 REPL 环境，也是学习阶段最好的实验台。在其中敲入任何合法表达式，它都会立刻求值并返回结果。四则运算 `+`、`-`、`*`、`/` 与直觉一致，但有一个初学者极易踩坑的小细节：**负数在参与运算时最好套上括号**。例如 `5 * (-3)` 清晰无误，而写成 `5 * -3` 会让解析器困惑并直接报错。',
        '布尔代数由 `True` 和 `False` 构成（注意首字母大写）。逻辑与是 `&&`，逻辑或是 `||`，逻辑非是 `not`（而不是 `!`）。判断相等使用 `==`，而判断“不相等”在 Haskell 中写作 **`/=`**（模拟数学符号 ≠），而非 C/JS 风格的 `!=`——这一点几乎每位新人都曾手滑写错过。',
        '在 Haskell 中，普通函数调用完全不需要括号和逗号，而是直接用空格分隔参数：`min 9 10` 返回 `9`，`max 100 101` 返回 `101`，`succ 8` 返回 `9`。更关键的是，**函数调用（空格应用）拥有所有运算中最高的优先级**。所以 `succ 9 + max 5 4 + 1` 等价于 `(succ 9) + (max 5 4) + 1`，而如果你想先算 `9 * 10` 再求后继，就必须显式加括号：`succ (9 * 10)`。',
        '双参数函数还有一项实用的语法规则：默认它们以“前缀（Prefix）”方式调用，比如 `div 92 10`；但只要用反引号（`` ` ``）把函数名包起来，它就变成“中缀（Infix）”运算符：`92 `div` 10`，读起来就是“92 整除 10”。反过来，像 `+`、`*` 这样的中缀运算符套上圆括号 `(+)` 也能变成前缀函数：`(+) 3 4`。',
      ],
      keyPoints: [
        '不等于写作 `/=` 而非 `!=`，逻辑非是 `not` 而非 `!`。',
        '负数作为运算符右操作数时务必加括号，例如 `5 * (-3)`。',
        '函数空格调用优先级最高：`succ 9 * 10` 是 `(succ 9) * 10 = 100`，而非 `succ 90`。',
        '反引号可将二元前缀函数转为中缀（`92 `div` 10`），圆括号可将中缀运算符转为前缀（`(+) 2 3`）。',
      ],
      pitfall: {
        title: '直觉陷阱：忘记给负数加括号，或误把 `!=` 当作不等号',
        body: 'Haskell 的词法规则允许自定义符号组合，`5 * -3` 会触发解析错误 `Precedence parsing error: cannot mix \'*\' and prefix \'-\'`；同样 `!=` 并非标准 Prelude 运算符，敲入 `5 != 4` 会报 `Variable not in scope: !=`，请统一使用 `/=`。',
        wrongCode: '5 * -3   -- 解析错误：不能混写 * 与前缀负号\n5 != 4   -- 编译错误：Variable not in scope: !=',
        rightCode: '5 * (-3) -- -15\n5 /= 4   -- True',
      },
      code: {
        id: 'ch02-basics-eval',
        title: '算术、布尔比较与中缀反引号',
        description: '一次性检验负数括号、不等号 /=、最高优先级的函数调用以及反引号中缀整除。',
        code: '(5 * (-3), 5 /= 4, not (True && False), succ 9 + max 5 4 + 1, 92 `div` 10)',
        displayCode: `( 5 * (-3)
, 5 /= 4
, not (True && False)
, succ 9 + max 5 4 + 1
, 92 \`div\` 10
)`,
        expectedOutput: '(-15,True,True,16,9)',
      },
    },
    {
      id: 'ch02-first-functions',
      heading: '二、第一个函数与 `if ... then ... else` 表达式哲学',
      lead: '从 `doubleMe` 到 `doubleSmallNumber`，观察 Haskell 里“万物皆表达式”的求值规则。',
      content: [
        '在 Haskell 中定义函数与调用函数如出一辙：先写函数名，空格分隔参数名，写上 `=`，右侧就是返回结果的表达式。例如第一个函数 `doubleMe x = x + x`。定义好之后，你可以像用内置函数一样调用 `doubleMe 9` 得到 `18`，而且因为 `+` 支持多种数值类型，`doubleMe 8.3` 同样成立。',
        '接着我们可以组合已有函数来构造新函数：`doubleUs x y = doubleMe x + doubleMe y`。这正是函数式编程的日常工作方式——不断把微小、确信正确的函数拼接成更复杂的函数，从而避免把重复逻辑到处复制粘贴。顺带一提，在 Haskell 脚本中函数定义的先后顺序无关紧要，哪怕 `doubleUs` 写在 `doubleMe` 前面也完全合法。',
        '现在来看带条件判断的函数：`doubleSmallNumber x = if x > 100 then x else x * 2`。请注意，在 Haskell 中，**`if ... then ... else` 中的 `else` 分支是强制的，不能省略**。为什么？因为在命令式语言里，`if` 是一条“语句（Statement）”，条件不满足时跳过不执行即可；而在 Haskell 中，`if` 是一个“表达式（Expression）”，而**每个表达式都必须求值出某个具体的值**（并且 `then` 与 `else` 两个分支必须返回相同的类型）。',
        '正因为 `if` 本身是个有返回值的表达式，我们可以直接把整个 `if` 放进更大的算术表达式中：比如 `doubleSmallNumber\' x = (if x > 100 then x else x * 2) + 1`。留意函数名末尾的单引号 `\'`——在 Haskell 中，`\'` 是合法的标识符字符，社区通常用它表示某函数的“微调版”或“严格求值版”（比如第 6 章的 `foldl\'`）。此外，函数名必须以小写字母开头；没有任何参数的定义（如 `conanO\'Brien = "It\'s a-me, Conan O\'Brien!"`）被称为定义（Definition）或名字，它始终等价于其右侧的值。',
      ],
      imperativeContrast: {
        title: '条件语句 vs 条件表达式',
        imperativeLabel: 'JavaScript / 命令式 if 语句',
        imperative: `function doubleSmallNumberPlusOne(x) {
  let res;
  if (x > 100) {
    res = x;
  } else {
    res = x * 2;
  }
  return res + 1;
}`,
        haskell: `doubleSmallNumber' x =
  (if x > 100 then x else x * 2) + 1`,
        insight:
          '因为 Haskell 的 if-then-else 本身就是一个表达式，它可以直接参与 `+ 1` 运算，根本不需要先声明临时可变变量 `res` 再分别赋值。',
      },
      keyPoints: [
        '函数名必须以小写字母开头；单引号 `\'` 可用于命名微调版函数（如 `doubleSmallNumber\'`）。',
        'Haskell 的 `if ... then ... else` 是表达式而非语句，必须包含 `else` 且两分支返回类型必须一致。',
        '把小函数组合为大函数是 Haskell 避免重复与保证正确性的核心习惯。',
      ],
      code: {
        id: 'ch02-first-funcs',
        title: '定义并调用 doubleMe、doubleUs 与 doubleSmallNumber\'',
        description: '体验函数复用以及将 if-then-else 表达式直接嵌入算术计算。',
        code: "let doubleMe x = x + x\n    doubleUs x y = doubleMe x + doubleMe y\n    doubleSmallNumber' x = (if x > 100 then x else x * 2) + 1\nin (doubleMe 9, doubleUs 4 9, doubleSmallNumber' 50, doubleSmallNumber' 120)",
        displayCode: `let doubleMe x = x + x
    doubleUs x y = doubleMe x + doubleMe y
    doubleSmallNumber' x = (if x > 100 then x else x * 2) + 1
in ( doubleMe 9
   , doubleUs 4 9
   , doubleSmallNumber' 50
   , doubleSmallNumber' 120
   )`,
        expectedOutput: '(18,26,101,121)',
      },
    },
    {
      id: 'ch02-lists-intro',
      heading: '三、List 列表入门：构造、`++` vs `:` 与常用原语',
      lead: '列表是 Haskell 中最常用的同构数据结构；理解它的单向链表本质，才能写出正确且复杂度可控的代码。',
      content: [
        'Haskell 中的列表（List）是**同构（Homogeneous）**数据结构，意味着同一个列表中的所有元素必须具有相同类型：`[1, 2, 3, 4]` 合法，但 `[1, 2, \'a\']` 会触发编译错误。值得注意的是，**字符串本质上就是字符列表**。`"hello"` 就是 `[\'h\', \'e\', \'l\', \'l\', \'o\']` 的语法糖，因此所有列表函数都能直接用在字符串上。',
        '合并两个列表使用拼接运算符 `(++)`：`[1, 2, 3] ++ [4, 5]` 得到 `[1, 2, 3, 4, 5]`，`"hello" ++ " " ++ "world"` 得到 `"hello world"`。但你必须注意 `(++)` 的性能特征：Haskell 的列表底层是**单向链表**，执行 `xs ++ ys` 时运行时必须从头遍历完整个左侧列表 `xs`，时间复杂度为 O(len xs)。如果在递归中反复在列表末尾追加单个元素，复杂度会退化为 O(n²)。',
        '相反，往列表头部插入单个元素使用 **cons 运算符 `(:)`**，例如 `5 : [1, 2, 3]` 立刻得到 `[5, 1, 2, 3]`，时间复杂度始终是 **O(1)**。事实上，`[1, 2, 3]` 本身就是 `1 : 2 : 3 : []` 的语法糖，其中 `[]` 是空列表。若要按 0 基下标取元素，可用 `(!!)` 运算符（如 `"Steve Buscemi" !! 6` 得 `\'B\'`），但同样要记住链表随机索引是 O(n) 且越界会抛运行时异常。',
        '把一个列表想象成一只毛毛虫有助于记忆四个基础提取函数：`head` 是头（首元素），`tail` 是去掉头后剩下的身体（其余列表），`last` 是尾巴尖（末元素），`init` 是去掉尾尖后剩下的前半身。除此之外，Prelude 还提供了一组常用基础函数：`null` 判空（比 `length xs == 0` 更好，因为支持无限列表）、`length` 求长、`reverse` 反转、`take n` / `drop n` 截取或丢弃前 n 项、`maximum` / `minimum`、`sum` / `product`，以及 `elem` 判断成员归属（常配合反引号写作 ``4 `elem` [3,4,5,6]``）。',
      ],
      derivation: {
        title: '列表语法糖与 cons 构造子 `(:)` 的展开结构',
        steps: [
          {
            expression: '[1, 2, 3]',
            note: '我们日常书写的方括号列表字面量',
          },
          {
            expression: '1 : (2 : (3 : []))',
            note: '(:) 是右结合的链表节点构造子，[] 代表链表终点',
          },
          {
            expression: '0 : [1, 2, 3]  ==>  0 : 1 : 2 : 3 : []',
            note: '在头部 cons 只需新建 1 个节点指向原链表，O(1) 常数时间且共享原列表内存',
          },
          {
            expression: '[1, 2, 3] ++ [4]  ==>  1 : (2 : (3 : [4]))',
            note: '在尾部追加必须逐个重建左侧全部节点，耗时 O(n)',
          },
        ],
      },
      keyPoints: [
        '字符串 `String` 就是 `[Char]` 的类型别名，所有列表操作都无缝适用于字符串。',
        '优先在头部使用 `(:)`（O(1)），避免对长列表反复在左侧使用 `(++)`（O(n)）。',
        '列表比较（`>`、`<`、`==`）按字典序逐元素进行：`[3, 2, 1] > [2, 10, 100]` 为 `True`。',
        '`head`/`tail`/`last`/`init` 作用于空列表 `[]` 会抛出运行时异常，用 `null` 或模式匹配防护。',
      ],
      pitfall: {
        title: '直觉陷阱：对空列表调用 `head []` 或混淆 `:` 与 `++` 的参数类型',
        body: '`:` 左侧必须是单个元素、右侧是列表（`a -> [a] -> [a]`）；`++` 两侧必须都是列表（`[a] -> [a] -> [a]`）。写 `5 ++ [1, 2, 3]` 会触发类型错误 `No instance for (Num [a])`，而 `head []` 则在运行时直接崩溃并抛出 `*** Exception: Prelude.head: empty list`。',
        wrongCode: '5 ++ [1, 2, 3]    -- 类型错误：No instance for (Num [a])\nhead []           -- 运行时异常：Prelude.head: empty list',
        rightCode: '5 : [1, 2, 3]     -- [5,1,2,3]\n[5] ++ [1, 2, 3]  -- [5,1,2,3]',
      },
      code: {
        id: 'ch02-list-primitives',
        title: '列表常用操作全景演示',
        description: '一次检验 cons、拼接、索引、毛毛虫四件套（head/tail/init/last）与 elem 成员测试。',
        code: "let xs = 0 : [1, 2, 3, 4] ++ [5]\nin (head xs, tail xs, init xs, last xs, xs !! 3, 4 `elem` xs, reverse (take 3 xs))",
        displayCode: `let xs = 0 : [1, 2, 3, 4] ++ [5]
in ( head xs
   , tail xs
   , init xs
   , last xs
   , xs !! 3
   , 4 \`elem\` xs
   , reverse (take 3 xs)
   )`,
        expectedOutput: '(0,[1,2,3,4,5],[0,1,2,3,4],5,3,True,[2,1,0])',
      },
    },
    {
      id: 'ch02-ranges',
      heading: '四、Range 区间与无限列表生成函数',
      lead: '只需写出开头和步长，Haskell 就能生成规律的有限序列或按需展开的无限数据流。',
      content: [
        '如果要构造包含 1 到 20 的列表，手写 `[1,2,3,...,20]` 未免太累了。Haskell 的 Range（区间）语法让你直接写 `[1..20]`，甚至对字符也同样有效：`[\'a\'..\'z\']` 直接生成 26 个小写英文字母，`[\'K\'..\'Z\']` 生成大写字母切片（因为字符与整数都属于可枚举类型 `Enum`）。',
        '你还可以给出前两项来指定步长（Step）：`[2,4..20]` 生成 2 到 20 的偶数，`[3,6..20]` 生成 3 的倍数。要生成**递减列表**时，切记不能写 `[20..1]`（这会得到空列表 `[]`，因为默认步长是 +1），而必须明确给出第二步让 Haskell 知道方向：`[20,19..1]`。',
        '如果不写上限，你就得到了一个**无限区间**：`[13,26..]` 代表 13 的全体正倍数。配合惰性求值，写 `take 6 [13,26..]` 比先心算第 6 个数是多少再写上限直观得多。同样，Prelude 还提供了三个实用的无限/重复列表构造器：',
        '- `cycle` 接受一个非空列表并无限循环拼接：`take 10 (cycle [1,2,3])` 得 `[1,2,3,1,2,3,1,2,3,1]`；\n- `repeat` 接受单个元素产出无限重复流：`take 5 (repeat 5)` 得 `[5,5,5,5,5]`；\n- 如果只是想重复固定次数，直接用 `replicate 3 10`（得 `[10,10,10]`）更加简洁清晰。',
      ],
      keyPoints: [
        '递减区间必须显式提供第二项指明负步长，例如 `[20,19..1]`，不可写成 `[20..1]`。',
        '尽量避免在 Range 中使用浮点数（如 `[0.1, 0.3 .. 1]`），因为 IEEE 754 浮点精度误差会产生出人意料的越界项。',
        '`cycle`、`repeat` 与无上限 Range `[1..]` 都是惰性无限流，须与 `take` 等消费者配合使用。',
      ],
      pitfall: {
        title: '直觉陷阱：递减区间写成 `[10..1]` 会静默返回空列表 `[]`',
        body: '省略第二项时，Haskell 默认步长为 `+1`，从 10 递增到 1 立刻超过上界，因此静默求值为 `[]` 而不是报错。另外浮点数步长 `[0.1, 0.3 .. 1]` 会因 IEEE 754 精度误差多出一个 `1.0999999999999999`。',
        wrongCode: '[10..1]           -- 静默返回 []\n[0.1, 0.3 .. 1]   -- 浮点误差导致末尾多出 1.0999999999999999',
        rightCode: '[10,9..1]         -- [10,9,8,7,6,5,4,3,2,1]',
      },
      code: {
        id: 'ch02-ranges-demo',
        title: '区间、递减步长与 cycle / repeat / replicate',
        description: '体验有限区间、字母序列、递减步长以及按需截取无限流。',
        code: "([2,4..12], [10,8..2], ['a'..'f'], take 7 (cycle [1,2,3]), replicate 4 'H')",
        displayCode: `( [2,4..12]
, [10,8..2]
, ['a'..'f']
, take 7 (cycle [1,2,3])
, replicate 4 'H'
)`,
        expectedOutput: '([2,4,6,8,10,12],[10,8,6,4,2],"abcdef",[1,2,3,1,2,3,1],"HHHH")',
      },
    },
    {
      id: 'ch02-list-comprehensions',
      heading: '五、List Comprehension 列表推导：数学集合论的直译',
      lead: '如果你学过中学数学的集合描述法 {2x | x ∈ N, x ≤ 10}，那你其实已经会写 Haskell 列表推导了。',
      content: [
        '数学家描述“前 10 个自然数的两倍”时，会写 $\\{2 \\cdot x \\mid x \\in \\mathbb{N},\\; x \\le 10\\}$。Haskell 几乎原封不动地把这套记法搬进了代码：`[x * 2 | x <- [1..10]]`。竖线 `|` 右侧的 `x <- [1..10]` 称为生成器（Generator），依次把列表中的元素绑定给 `x`；竖线左侧的 `x * 2` 则是输出变换表达式。',
        '我们可以在逗号后面加上任意多个**谓词（Predicate / 过滤条件）**。例如只保留翻倍后不小于 12 的结果：`[x * 2 | x <- [1..10], x * 2 >= 12]`；或者找出 50 到 100 之间所有除以 7 余 3 的数：`[x | x <- [50..100], mod x 7 == 3]`。再看经典的 `boomBangs`：它接收一个列表，只挑出奇数，把小于 10 的替换成 `"BOOM!"`，大于等于 10 的替换成 `"BANG!"`，一行推导式即可同时完成过滤与分支映射。',
        '列表推导还支持**多个生成器**，其效果是对多个列表做笛卡尔积组合：写 `[x * y | x <- [2,5,10], y <- [8,10,11]]`，右侧的 `y` 变化得更快，会为每个 `x` 遍历全部 `y`，一共生成 3 × 3 = 9 种乘积组合；你同样可以在末尾附加上如 `x * y > 50` 这样的联合过滤条件。',
        '结合多生成器与谓词，来看一个经典组合筛选问题——**寻找周长为 24 且各边长不超过 10 的整数直角三角形**。我们用 `c` 表示斜边、限制 `b <- [1..c]` 和 `a <- [1..b]` 来避免重复排列，再添上勾股定理 `a^2 + b^2 == c^2` 与周长约束 `a + b + c == 24`，无需嵌套循环与 `break`，问题陈述本身就是可执行的答案。',
      ],
      imperativeContrast: {
        title: '寻找周长为 24 的直角三角形：三层嵌套循环 vs 声明式推导',
        imperativeLabel: 'Python / 嵌套循环',
        imperative: `triples = []
for c in range(1, 11):
    for b in range(1, c + 1):
        for a in range(1, b + 1):
            if a*a + b*b == c*c and a + b + c == 24:
                triples.append((a, b, c))`,
        haskell: `[(a, b, c) | c <- [1..10], b <- [1..c], a <- [1..b],
             a^2 + b^2 == c^2, a + b + c == 24]`,
        insight:
          '这正是函数式编程的常见破题模板：先声明候选解空间（所有边长组合），再叠加筛选约束，答案自然筛出。',
      },
      keyPoints: [
        '列表推导结构为 `[输出表达式 | 生成器1, 生成器2, ..., 谓词1, 谓词2]`。',
        '字符串也是列表，因此可直接对字符串做列表推导来过滤字符，如 `[c | c <- str, c `elem` [\'A\'..\'Z\']]`。',
        '用 `_` 作为不关心的占位变量，可写出简洁的 `length\' xs = sum [1 | _ <- xs]`。',
      ],
      code: {
        id: 'ch02-boombangs',
        title: '原书经典：boomBangs 与自定义字符串过滤',
        description: '在列表推导中融合条件表达式与谓词筛选，同时演示对字符串去除小写字符。',
        code: "let boomBangs xs = [if x < 10 then \"BOOM!\" else \"BANG!\" | x <- xs, odd x]\n    removeNonUppercase st = [c | c <- st, c `elem` ['A'..'Z']]\nin (boomBangs [7..13], removeNonUppercase \"IdontLIKEFROGS\")",
        displayCode: `let boomBangs xs =
      [if x < 10 then "BOOM!" else "BANG!" | x <- xs, odd x]
    removeNonUppercase st =
      [c | c <- st, c \`elem\` ['A'..'Z']]
in ( boomBangs [7..13]
   , removeNonUppercase "IdontLIKEFROGS"
   )`,
        expectedOutput: '(["BOOM!","BOOM!","BANG!","BANG!"],"ILIKEFROGS")',
      },
      extraCodes: [
        {
          id: 'ch02-right-triangles',
          title: '组合筛选实战：求边长 ≤ 10 且周长为 24 的直角三角形',
          description: '用三生成器加勾股定理与周长谓词，一行求得唯一整数解 (6, 8, 10)。',
          code: '[(a, b, c) | c <- [1..10], b <- [1..c], a <- [1..b], a^2 + b^2 == c^2, a + b + c == 24]',
          displayCode: `[ (a, b, c)
| c <- [1..10]
, b <- [1..c]
, a <- [1..b]
, a^2 + b^2 == c^2
, a + b + c == 24
]`,
          expectedOutput: '[(6,8,10)]',
        },
      ],
    },
    {
      id: 'ch02-tuples-and-zip',
      heading: '六、Tuple 元组与 `zip` 配对操作',
      lead: '当你需要把几个不同类型的值打包成一个固定形状的整体时，元组（Tuple）是直接且类型安全的选择。',
      content: [
        '初看之下，元组 `(1, "hello")` 和列表 `[1, 2]` 似乎都是存放多个值的容器，但它们在类型系统中的定位截然相反：**列表长度不固定，但所有元素必须同类型；元组长度固定且写进类型里，但每个位置可以是不同类型**。因此二元组 `(1, 2)` 和三元组 `(1, 2, 3)` 在 Haskell 眼中属于完全不同的类型——你不能把它们放进同一个列表中，就像 `[(1,2), (8,11,5)]` 会被编译器直接拒绝。',
        '正因为长度受类型约束，如果你用二元组 `(x, y)` 表示二维平面上的点，编译器就能帮你杜绝“不小心混入一个三维坐标点”的低级错误。同时注意，Haskell 中不存在“单元素元组”（因为 `(5)` 就是普通括号包裹的 `5`），但存在零元素空元组 `()`，称为 Unit，常用来表示“无有意义返回值”的占位结果。',
        '对于最常见的**二元组（Pair）**，Prelude 提供了两个直截了当的提取函数：`fst` 取第一分量，`snd` 取第二分量。请记住：`fst` 和 `snd` 只能用于二元组，无法直接用于三元组或四元组（多元素元组通常在第 4 章用模式匹配来解构）。',
        '另一个常用的列表与元组桥梁函数是 **`zip`**。它接收两个列表，像拉链一样把对应位置的元素两两配对成二元组列表。如果两个列表长度不等，较长列表多出的尾部会被直接截断丢弃。这一特性与惰性无限列表结合得很紧密：把无限自然数 `[1..]` 和任意有限列表 `zip` 起来，就能直接为每个元素贴上递增编号。',
      ],
      keyPoints: [
        '元组是定长、可异构的复合值；二元组 `(a, b)` 与三元组 `(a, b, c)` 类型互不兼容。',
        '`fst :: (a, b) -> a` 与 `snd :: (a, b) -> b` 仅适用于二元组。',
        '`zip` 按较短列表自动截断，因此 `zip [1..] xs` 是给有限列表编号的标准惯用法。',
      ],
      pitfall: {
        title: '直觉陷阱：试图把不同长度的元组放进同一列表，或对三元组用 `fst`',
        body: '元组的元素个数直接编码在类型中，`[(1,2), (3,4,5)]` 违反列表同构原则；同理 `fst` 的签名限定参数为二元组 `(a, b)`，传入三元组会直接报 `Couldn\'t match expected type \'(a, b)\' with actual type \'(a0, b0, c0)\'`。',
        wrongCode: '[(1, 2), (3, 4, 5)]   -- 类型错误：二元组与三元组不能共存于同一列表\nfst (1, 2, 3)         -- 类型错误：fst 仅接受二元组 (a, b)',
        rightCode: '[(1, 2), (3, 4)]      -- 合法的 [(Int, Int)]\nfst (1, 2)            -- 1',
      },
      code: {
        id: 'ch02-tuple-zip',
        title: 'fst / snd 与无限编号拉链 zip',
        description: '利用 zip 将无限序号 [1..] 与水果列表精准配对，并用 fst/snd 提取分量。',
        code: 'let labeled = zip [1..] ["apple", "orange", "cherry"]\nin (labeled, fst (head labeled), snd (last labeled))',
        expectedOutput: '([(1,"apple"),(2,"orange"),(3,"cherry")],1,"cherry")',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '`if` 漏写 `else` 或两分支类型不一致',
      detail: 'Haskell 的 `if` 是表达式而非控制语句，缺失 `else` 会报语法错误，两分支类型不同会报类型错误。',
    },
    {
      title: '在长列表尾部反复用 `(++)` 追加',
      detail: '列表是单向链表，`xs ++ [x]` 需要 O(n) 遍历；构造列表应优先从头部用 `(:)` 拼接。',
    },
    {
      title: '空列表调用 `head`/`tail` 与递减区间忘写步长',
      detail: '`[10..1]` 会悄悄算出空列表 `[]`，必须写作 `[10,9..1]`；调用 `head`/`tail` 前应确保非空或改用模式匹配。',
    },
  ],
  takeaways: [
    '你能解释 `succ 9 * 10` 为何等于 `100`，并熟练用反引号与括号在前缀、中缀调用间切换。',
    '你能说明为什么 `if ... then ... else` 不能省略 `else`，且两分支必须具有相同类型。',
    '你能区分 `(:)` 的 O(1) 头部构造与 `(++)` 的 O(n) 左侧遍历成本，并避免对空列表直接调用 `head`/`tail`。',
    '你能用 Range、列表推导、定长元组和 `zip [1..]` 组合解决多条件筛选与序列配对问题。',
  ],
  nextChapterPreview:
    '会写基础表达式和列表之后，下一章将系统拆解 `::` 背后的类型系统、多态类型变量与类型类约束规则。',
  quizzes: [
    {
      id: 'ch02-q1',
      question: '表达式 `succ 9 * 10` 在 Haskell 中的求值结果是多少？',
      options: ['91', '100', '90', '语法错误，缺少括号'],
      correctIndex: 1,
      hint: '记住函数应用（空格调用）在所有运算符中优先级最高。',
      explanation:
        '因为函数空格调用优先级高于乘法 `*`，`succ 9 * 10` 被解析为 `(succ 9) * 10`，即 `10 * 10 = 100`。若想先乘再求后继，需写 `succ (9 * 10)`。',
      codeCheck: 'succ 9 * 10',
    },
    {
      id: 'ch02-q2',
      question: '以下哪段表达式能合法地把数字 `1` 插入到列表 `[2, 3, 4]` 的最前端，且时间复杂度为 O(1)？',
      options: ['1 ++ [2, 3, 4]', '[1] : [2, 3, 4]', '1 : [2, 3, 4]', '[2, 3, 4] : 1'],
      correctIndex: 2,
      hint: '检查 `(:)` 的类型签名：`a -> [a] -> [a]`。',
      explanation:
        'cons 运算符 `(:)` 左侧接收单个元素、右侧接收同类型列表，在链表头部新建一个节点，耗时 O(1)。`(++)` 则要求两侧都是列表。',
      codeCheck: '1 : [2, 3, 4]',
    },
    {
      id: 'ch02-q3',
      question: '为什么表达式 `zip [1..] ["a", "b", "c"]` 能正常终止并返回结果？',
      options: [
        '因为 `zip` 最多只处理前 10 个元素',
        '因为惰性求值且 `zip` 在较短列表耗尽时立刻终止，无需继续拉取 `[1..]`',
        '因为字符串列表长度会自动限制左侧 Range 的上界',
        '它其实不会终止，会陷入无限循环',
      ],
      correctIndex: 1,
      hint: '想想拉链两侧一长一短时会怎么收尾。',
      explanation:
        '`zip` 遇到任意一侧为空列表 `[]` 即停止返回 `[]`。配合惰性求值，`[1..]` 只被拉取了前 3 项，得到 `[(1,"a"),(2,"b"),(3,"c")]`。',
      codeCheck: 'zip [1..] ["a", "b", "c"]',
    },
  ],
  exercises: [
    {
      prompt: '编写列表推导式，找出 1 到 50 之间所有能被 3 整除但不能被 2 整除的整数。',
      hint: '使用两个过滤谓词：`mod x 3 == 0` 与 `odd x`（或 `mod x 2 /= 0`）。',
      solution: '[x | x <- [1..50], mod x 3 == 0, odd x]',
      ghciCode: '[x | x <- [1..50], mod x 3 == 0, odd x]',
    },
    {
      prompt: '给定两个列表 `adjs = ["lazy", "pure"]` 与 `nouns = ["cat", "monad", "list"]`，用多生成器列表推导生成全部 6 种 `"形容词 名词"` 组合字符串。',
      hint: '用 `a ++ " " ++ n` 拼接字符串。',
      solution: '[a ++ " " ++ n | a <- ["lazy", "pure"], n <- ["cat", "monad", "list"]]',
      ghciCode: '[a ++ " " ++ n | a <- ["lazy", "pure"], n <- ["cat", "monad", "list"]]',
    },
    {
      prompt: '利用 `zip` 和无限列表 `[1..]`，找出单词 `"Haskell"` 中所有位于偶数位置（从 1 开始编号）的字符列表。',
      hint: '先 `zip [1..] "Haskell"`，再用列表推导筛选 `even i`。',
      solution: '[c | (i, c) <- zip [1..] "Haskell", even i]',
      ghciCode: '[c | (i, c) <- zip [1..] "Haskell", even i]',
    },
  ],
};
