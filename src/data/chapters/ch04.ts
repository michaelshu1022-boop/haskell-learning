import type { Chapter } from '../../types/haskell';

export const ch04: Chapter = {
  id: 4,
  slug: 'syntax-in-functions',
  partNumber: '第 04 章',
  lyahTitle: 'Syntax in Functions',
  title: '函数语法结构：模式匹配、守卫、where、let 与 case',
  subtitle: '用模式匹配、守卫、where、let 与 case 清晰表达数据解构、条件分支与局部作用域',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 22,
  summary:
    '面对多层嵌套的 `if-else` 与反复调用 `head`/`fst` 的脆弱代码，初学者往往不知道该选用哪种函数体结构。学完本章后，你能按数据形状用模式匹配解构输入、用守卫扁平化布尔分支、清晰划分 `where` 与 `let` 的作用域，并在表达式内部使用 `case ... of`。',
  epigraph: {
    quote: '模式匹配允许你直接按数据的形状定义函数，而不必像拆包裹一样层层调用索引和判空函数。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '熟练对常量、元组、列表（`[]` 与 `x:xs`）以及 `@` As-Pattern 做模式匹配，牢记从特例到通配的书写顺序',
    '分清模式匹配（按数据结构形状分派）与 Guards 守卫（按布尔条件分派）的适用边界，写出扁平清晰的 `bmiTell`',
    '熟练使用 `where` 在守卫之间共享计算结果与辅助定义，避免重复计算',
    '理解 `let ... in` 作为“表达式”与 `where` 作为“语法构造”的本质差异，并能在列表推导中运用 `let`',
    '理解函数参数模式匹配等价于 `case ... of` 语法糖的本质，在表达式任意位置灵活做模式分派',
  ],
  hackageRefs: ['maybe-combinators', 'either-combinator', 'prelude-apply'],
  sections: [
    {
      id: 'ch04-pattern-matching',
      heading: '一、Pattern Matching 模式匹配与 `@` As-Pattern',
      lead: '与其写一堆 `if x == 7 ... else if ...` 或手动调 `fst`/`head`，不如直接把参数的结构形状写在等号左边。',
      content: [
        '模式匹配（Pattern Matching）让函数定义直接对应数据的构造形态。定义函数时，你可以为不同形状的输入分别写多条等式，运行时会**严格自上而下**依次尝试匹配，命中第一条便执行其右侧表达式。来看开篇示例 `lucky`：\n`lucky 7 = "LUCKY NUMBER SEVEN!"`\n`lucky x = "Sorry, you\'re out of luck, pal!"`\n当传入 `7` 时命中第一条；传入其他数字时落入第二条通配变量 `x`。切记：**最具体的模式必须写在上面，兜底的通配模式写在最后**——如果把 `lucky x` 放到第一行，它会吞掉所有输入，下面的 `lucky 7` 永远不会被触发。',
        '把模式匹配和递归结合，数学定义可以直接转写成代码。阶乘函数 `factorial` 只需两行：`factorial 0 = 1` 与 `factorial n = n * factorial (n - 1)`。面对元组，我们也不再需要反复调用 `fst` 和 `snd`，直接按形状解构：`addVectors (x1, y1) (x2, y2) = (x1 + x2, y1 + y2)`。',
        '对列表做模式匹配同样常见。回想第 2 章：`[1,2,3]` 本质上是 `1:2:3:[]`。因此我们可以直接用 `[]` 匹配空列表、用 `(x:xs)` 匹配至少含一个元素的列表（头部绑给 `x`，尾部绑给 `xs`），甚至用 `(x:y:[])` 精准匹配长度为 2 的列表。注意：**带 `:` 的模式必须用圆括号括起来**，因为空格函数应用优先级高于 `:`。**为什么这样写比 `if null xs` 加 `head`/`tail` 更好？** 模式匹配把“形状检验”和“安全解构”合并为一步：既消除了漏判空列表或越界索引的隐患，对无限列表也只需 O(1) 检查前几个节点，而且开启 GHC 警告 `-Wincomplete-patterns` 时编译器还能静态提醒你遗漏了哪种情况。',
        '有时你既想拆开列表拿到首元素 `x`，又想保留完整列表本身以便输出——使用 **As-Pattern（别名模式，符号 `@`）** 即可写为 `all@(x:xs)`，同时把整个列表绑给 `all`、首字符绑给 `x`、剩余部分绑给 `xs`。例如 `capital all@(x:xs) = "The first letter of " ++ all ++ " is " ++ [x]`。**为什么这样写更好？** 相比拆开后再手动拼接 `x:xs`，`@` 直接复用原始列表的引用，不额外分配新的链表节点，也让“既要整体又要局部”的意图在参数列表处一目了然。',
      ],
      imperativeContrast: {
        title: '描述列表前两项：下标与长度判断 vs 声明式模式匹配',
        imperativeLabel: 'Python / 长度检查与索引',
        imperative: `def tell(xs):
    if len(xs) == 0:
        return "The list is empty"
    elif len(xs) == 1:
        return f"One element: {xs[0]}"
    elif len(xs) == 2:
        return f"Two elements: {xs[0]} and {xs[1]}"
    else:
        return f"Long list, starts with {xs[0]} and {xs[1]}"`,
        haskell: `tell []       = "The list is empty"
tell [x]      = "One element: " ++ show x
tell [x, y]   = "Two elements: " ++ show x ++ " and " ++ show y
tell (x:y:_)  = "Long list, starts with " ++ show x ++ " and " ++ show y`,
        insight:
          '无需手动计算 `len(xs)`（对无限列表调用 `len` 会死循环），模式匹配直接按链表前两个节点的构造形态完成分派，O(1) 且安全。',
      },
      keyPoints: [
        '模式按从上到下顺序匹配，特例必须写在通配变量（或 `_`）之前，并覆盖所有可能分支以避免非穷尽匹配异常。',
        '列表模式 `(x:xs)` 必须加括号；`[]` 匹配空列表，`[x]` 匹配单元素列表，`(x:y:_)` 匹配至少两个元素的列表。',
        'As-Pattern `all@(x:xs)` 在解构的同时保留对完整原始值的引用，避免重复构造新节点。',
      ],
      pitfall: {
        title: '直觉陷阱：模式顺序写反，或漏掉兜底分支触发 Non-exhaustive patterns',
        body: '如果函数只匹配部分值而遗漏通配分支，传入未覆盖输入时会在运行时抛出 `*** Exception: Non-exhaustive patterns`。把通配分支写在特例前面更隐蔽：例如先写 `factorial n` 再写 `factorial 0`，传入 `5` 时会越过 `0` 一直递减到负数造成无限递归；此外漏掉 `(x:xs)` 的括号会报解析错误 `Parse error in pattern`。',
        wrongCode: 'head\' x:xs = x           -- 语法错误：Parse error in pattern（缺少括号）\nfactorial n = n * factorial (n - 1)\nfactorial 0 = 1          -- 逻辑错误：0 被第一行提前匹配，递归永不终止',
        rightCode: 'head\' (x:_) = x          -- 正确解构列表头部\nfactorial 0 = 1\nfactorial n = n * factorial (n - 1)',
      },
      code: {
        id: 'ch04-pattern-match',
        title: '模式匹配四合一：lucky、factorial、addVectors 与 tell',
        description: '综合演示常量匹配、递归阶乘、元组解构与列表形状分派。',
        code: 'let lucky 7 = "LUCKY NUMBER SEVEN!"\n    lucky _ = "Sorry, out of luck!"\n    factorial 0 = 1\n    factorial n = n * factorial (n - 1)\n    addVectors (x1, y1) (x2, y2) = (x1 + x2, y1 + y2)\n    tell [] = "empty"\n    tell [x] = "one: " ++ show x\n    tell (x:y:_) = "starts: " ++ show x ++ "," ++ show y\nin (lucky 7, factorial 5, addVectors (1, 2) (3, 5), tell [10, 20, 30])',
        expectedOutput: '("LUCKY NUMBER SEVEN!",120,(4,7),"starts: 10,20")',
      },
    },
    {
      id: 'ch04-guards',
      heading: '二、Guards 守卫表达式：扁平化的多分支布尔判断',
      lead: '模式匹配检验数据“长什么样”，而守卫（Guards）检验数据的某个“布尔属性是否为真”。',
      content: [
        '模式匹配适合按代数构造子拆解形状，但如果你要根据数值区间做判断——比如依据 BMI 指数给出四档健康评语，或者比较 `a` 和 `b` 谁更大——单靠模式匹配无法表达大小关系。这时就需要 **Guards（守卫）**。',
        '守卫紧跟在函数名与参数之后，由竖线 **`|`** 引导一个返回 `Bool` 的条件表达式，接着写 `=` 和对应分支的结果。注意：**在守卫模式下，函数参数列表后面不能再写 `=`**，每个 `=` 只出现在各自守卫条件之后。与模式匹配一样，守卫从上到下依次求值，遇到第一个为 `True` 的条件就采用其右侧结果。',
        '守卫列表的最后一条通常写作 `| otherwise = ...`。`otherwise` 并不是特殊关键字，在 Prelude 中它的定义就是 `otherwise = True`。写成 `otherwise` 能清晰表达“兜底分支”的意图。**为什么守卫比嵌套 `if ... then ... else` 更好？** 三层以上的嵌套 `if-else` 会让缩进不断右移，难以快速扫视所有条件；守卫把所有布尔条件对齐在同一列上，结构扁平，而且可以直接承接前面参数位置解构出的变量，同时配合下面的 `where` 共享公共计算。',
        '你可以把模式匹配与守卫无缝结合：先在参数位置解构出元组或列表，紧接着用守卫检查解构出的字段满足哪些数值关系。例如编写自定义的 `myCompare` 时，甚至可以用反引号中缀定义 `a `myCompare` b`，配合三条守卫清晰地返回 `GT`、`EQ` 或 `LT`。',
      ],
      keyPoints: [
        '模式匹配按结构解构，守卫按布尔条件分流，二者常在同一函数中协同工作。',
        '使用守卫时，参数列表末尾不写 `=`，而是在每条 `| 条件 = 结果` 后分别写 `=`。',
        '最后一条守卫推荐用 `otherwise`（本质为 `True`）兜底，保证分支完备。',
      ],
      pitfall: {
        title: '直觉陷阱：在函数参数后面多写了一个多余的 `=`',
        body: '刚从普通等式转向守卫时，常会顺手写成 `max\' a b = | a > b = a`，这会直接触发编译报错 `parse error on input \'|\'`——记住参数列表后不要写 `=`，直接换行缩进接 `|`。',
        wrongCode: 'max\' a b = | a > b = a | otherwise = b   -- 语法错误：parse error on input \'|\'',
        rightCode: 'max\' a b\n  | a > b     = a\n  | otherwise = b',
      },
      code: {
        id: 'ch04-guards-demo',
        title: '守卫实战：自定义 max\' 与三态比较 myCompare',
        description: '用清晰无嵌套的守卫实现 max\' 与三态比较 myCompare。',
        code: "max' a b | a > b = a\n         | otherwise = b\nmyCompare a b | a > b = GT\n              | a == b = EQ\n              | otherwise = LT\n(max' 18 42, myCompare 10 20, myCompare 7 7)",
        expectedOutput: '(42,LT,EQ)',
      },
    },
    {
      id: 'ch04-where-bindings',
      heading: '三、`where` 绑定：跨守卫复用计算与辅助函数',
      lead: '别在四条守卫里把 `weight / height ^ 2` 抄写四遍——用 `where` 把它提炼成一个清晰的名字。',
      content: [
        '在上一节的 BMI 例子中，如果函数接收的是身高 `height` 和体重 `weight`，在每条守卫条件里都重复写 `weight / height ^ 2 <= 18.5`、`weight / height ^ 2 <= 25.0` 既啰嗦又容易改漏。',
        '把 **`where`** 放在所有守卫分支的末尾，就可以定义一组局部变量甚至辅助函数，它们在整个函数体的**所有守卫分支**中全部可见：\n```haskell\nbmiTell weight height\n  | bmi <= skinny = "You\'re underweight!"\n  | bmi <= normal = "Looking good!"\n  | bmi <= fat    = "Getting overweight!"\n  | otherwise     = "Take care!"\n  where bmi = weight / height ^ 2\n        (skinny, normal, fat) = (18.5, 25.0, 30.0)\n```',
        '上面 `where` 块里的 `(skinny, normal, fat) = (18.5, 25.0, 30.0)` 展示了**`where` 同样支持模式匹配**，一次性给三个阈值赋予了自解释的名称，消除裸数字。**为什么这样写更好？** 一方面，公共表达式 `bmi` 只算一次并跨全部守卫共享，修改公式只需改一处；另一方面，`where` 遵循“先给出主干判断逻辑，再在下方补充公式与常量细节”的自顶向下阅读顺序，读函数时不必先穿过一堆中间变量才能看到主干。记住缩进规则：同一 `where` 块中的多条绑定必须左端对齐在同一列。',
        '除了常量和中间值，`where` 块里还可以定义局部**辅助函数**，例如 `calcBmis xs = [bmi w h | (w, h) <- xs] where bmi weight height = weight / height ^ 2`。请注意 `where` 的作用域边界：**`where` 绑定仅在当前这条模式匹配等式内部有效，不能跨不同的模式等式共享**。若多个模式分支都需要同一个辅助函数，应将其提升为顶层定义。',
      ],
      keyPoints: [
        '`where` 写在函数分支末尾，其内部定义对该分支下的所有守卫均可见，免去重复计算并提升可读性。',
        '`where` 内部既可写简单变量、模式解构，也可定义局部辅助函数。',
        '同一 `where` 块的多条定义必须保持相同缩进列，且作用域不能跨越两条独立的模式等式。',
      ],
      pitfall: {
        title: '直觉陷阱：指望 `where` 绑定跨两条模式匹配等式共享，或缩进未对齐',
        body: '`where` 只属于紧邻它的那一条模式等式。如果函数有两条等式，只在第二条末尾写了 `where prefix = "Hi, "`，第一条引用 `prefix` 时会报 `Variable not in scope: prefix`。同样，同一 `where` 块内若两行绑定左端未对齐，也会触发缩进解析错误。',
        wrongCode: 'greet "Alice" = prefix ++ "Alice"   -- 编译错误：Variable not in scope: prefix\ngreet name    = prefix ++ name\n  where prefix = "Hi, "',
        rightCode: 'greet name = prefix ++ name\n  where prefix = "Hi, "             -- 在同一等式内（或将 prefix 提升至顶层）',
      },
      code: {
        id: 'ch04-where-bmi',
        title: '原书经典：带 where 绑定的 bmiTell 与批量 calcBmis',
        description: '利用 where 共享 bmi 计算与阈值解构，并在列表推导外用 where 定义辅助函数。',
        code: 'bmiTell weight height | bmi <= skinny = "Underweight"\n                      | bmi <= normal = "Normal"\n                      | bmi <= fat    = "Overweight"\n                      | otherwise     = "Obese"\n  where { bmi = weight / height ^ 2; (skinny, normal, fat) = (18.5, 25.0, 30.0) }\ncalcBmis xs = [bmi w h | (w, h) <- xs]\n  where bmi w h = w / h ^ 2\n(bmiTell 70 1.75, bmiTell 52 1.75, calcBmis [(60, 1.5), (80, 2.0)])',
        displayCode: `bmiTell weight height
  | bmi <= skinny = "Underweight"
  | bmi <= normal = "Normal"
  | bmi <= fat    = "Overweight"
  | otherwise     = "Obese"
  where
    bmi = weight / height ^ 2
    (skinny, normal, fat) = (18.5, 25.0, 30.0)

calcBmis xs = [bmi w h | (w, h) <- xs]
  where bmi w h = w / h ^ 2

( bmiTell 70 1.75
, bmiTell 52 1.75
, calcBmis [(60, 1.5), (80, 2.0)]
)`,
        expectedOutput: '("Normal","Underweight",[26.666666666666668,20.0])',
      },
    },
    {
      id: 'ch04-let-expressions',
      heading: '四、`let ... in` 表达式：`let` 与 `where` 的本质分界',
      lead: '和写在末尾的 `where` 相反，`let ... in` 先声明绑定再使用；更重要的是，它本身就是一个可以放进任意位置的值表达式。',
      content: [
        '初学时常有人问：`let ... in` 和 `where` 都能定义局部变量，到底该怎么选？答案在于**语法身份与作用域边界**的不同：**`where` 是依附于函数定义的语法构造，不能独立求值；而 `let <bindings> in <expression>` 本身就是一个合法的表达式。**',
        '这意味着，只要语法上允许放一个表达式（比如 `if` 的分支里、元组的某个分量里、算术加法的一侧），就能把 `let ... in` 直接嵌进去。例如 `4 * (let a = 9 in a + 1) + 2` 会先算出括号内的 `10`，再得出 `42`；你甚至能在列表或元组里写 `[let square x = x * x in (square 5, square 3, square 2)]` 定义只活在这一行里的局部函数。',
        '看圆柱体表面积示例：\n```haskell\ncylinder r h =\n  let sideArea = 2 * pi * r * h\n      topArea  = pi * r ^ 2\n  in  sideArea + 2 * topArea\n```\n**为什么在这里要区分 `let` 与 `where`？** 这不是单纯的代码风格偏好，而是作用域设计：当你希望变量只存在于某个局部子表达式内、不泄漏到外层其他分支时，用 `let ... in`（自底向上：先备好零件再拼装）；当多个守卫需要共享同一批中间值、或者想让高层公式先于细节出现时，用 `where`（因为 `let` 无法跨越多个守卫分支共享）。',
        '另一个常见用法是**在列表推导中使用 `let`**。在列表推导的 `|` 右侧写 `let bmi = w / h ^ 2`（此时**不需要**写 `in`，因为绑定自动对推导式输出部分及后续谓词可见），既能过滤又能复用中间值：`[bmi | (w, h) <- xs, let bmi = w / h ^ 2, bmi >= 25.0]`，避免重复计算 `w / h ^ 2` 也省去了额外辅助函数。',
      ],
      derivation: {
        title: '`let ... in` 作为表达式参与复合求值',
        steps: [
          {
            expression: '4 * (let a = 9 in a + 1) + (let b = 3; c = 4 in b * c)',
            note: '同一行内可嵌入多个彼此隔离的 let-in 表达式（同行可用分号分隔绑定）',
          },
          {
            expression: '4 * (9 + 1) + (3 * 4)',
            note: '各自将局部绑定代换进 in 后的表达式主体',
          },
          {
            expression: '40 + 12  ==>  52',
            note: '局部变量 a、b、c 离开各自的 let-in 后即失效，不污染外层作用域',
          },
        ],
      },
      keyPoints: [
        '`let ... in` 是表达式，可放进任何需要值的位置；`where` 是语法构造，可跨多个守卫分支共享。',
        '在一行内写多个 `let` 绑定时，可用分号 `;` 分隔，如 `let a = 100; b = 200 in a + b`。',
        '列表推导中的 `let` 省略 `in`，所绑定名称对输出表达式以及它右侧的所有谓词可见。',
      ],
      code: {
        id: 'ch04-let-expressions-demo',
        title: '圆柱体表面积、行内 let-in 与列表推导中的 let',
        description: '一次体验 let-in 的局部作用域特性以及在列表推导中无 in 的简洁写法。',
        code: 'cylinder r h = let { sideArea = 2 * 3.14 * r * h; topArea = 3.14 * r ^ 2 } in sideArea + 2 * topArea\nheavyBmis xs = [bmi | (w, h) <- xs, let bmi = w / h ^ 2, bmi >= 25.0]\n(4 * (let a = 9 in a + 1) + 2, cylinder 1 2, heavyBmis [(60, 1.5), (65, 1.8), (90, 1.8)])',
        displayCode: `cylinder r h =
  let sideArea = 2 * 3.14 * r * h
      topArea  = 3.14 * r ^ 2
  in  sideArea + 2 * topArea

heavyBmis xs =
  [bmi | (w, h) <- xs, let bmi = w / h ^ 2, bmi >= 25.0]

( 4 * (let a = 9 in a + 1) + 2
, cylinder 1 2
, heavyBmis [(60, 1.5), (65, 1.8), (90, 1.8)]
)`,
        expectedOutput: '(42,18.84,[26.666666666666668,27.777777777777775])',
      },
    },
    {
      id: 'ch04-case-expressions',
      heading: '五、`case ... of` 表达式：一切模式匹配的统一本质',
      lead: '函数参数的多等式模式匹配和 `case ... of` 并非两套独立机制——前者本质上就是后者的语法糖。',
      content: [
        '许多语言都有 `switch / case`，但 Haskell 的 `case ... of` 远比基于整数跳转的 `switch` 通用：它能对**任意数据结构做完整的模式匹配并绑定内部变量**，而且和 `let ... in`、`if ... then ... else` 一样，**`case ... of` 本身是一个有返回值的表达式**。',
        '其基本语法为：\n```haskell\ncase expression of\n  pattern1 -> result1\n  pattern2 -> result2\n  ...\n```\n回顾本章第一节写的 `head\'`，用 `case` 改写就是：\n`head\' xs = case xs of { [] -> error "Empty!"; (x:_) -> x }`。事实上，GHC 在编译早期的脱糖阶段，正是把所有多等式函数参数模式匹配统一翻译成底层的 `case ... of` 表达式。',
        '既然多等式已经很简洁，什么时候更适合显式使用 `case ... of`？**为什么这样写更好？** 当公共外层逻辑（例如统一的字符串前缀 `"The list is "`）只需包裹一小段局部分支，或者你需要对某个中间表达式的求值结果直接解构时，内联 `case ... of` 可以把不变的外壳与变化的分支放在同一处，不必为了一个一次性分支另起辅助函数，避免命名污染与阅读跳转。',
      ],
      keyPoints: [
        '函数参数的多等式模式匹配在语义上完全等价于对参数执行 `case ... of`。',
        '`case ... of` 是表达式，可直接嵌入字符串拼接、算术运算或嵌套在其他函数调用内部。',
        '每个 `case` 分支必须返回相同类型的值，且同样按自上而下顺序尝试匹配。',
      ],
      code: {
        id: 'ch04-case-demo',
        title: '在表达式内部直接嵌入 `case ... of`',
        description: '使用 case 表达式复用公共前缀描述任意列表形态。',
        code: 'let describeList xs = "The list is " ++ case xs of { [] -> "empty."; [_] -> "a singleton list."; _ -> "a longer list." }\nin (describeList [], describeList [42], describeList [1, 2, 3])',
        displayCode: `let describeList xs =
      "The list is " ++ case xs of
        []  -> "empty."
        [_] -> "a singleton list."
        _   -> "a longer list."
in ( describeList []
   , describeList [42]
   , describeList [1, 2, 3]
   )`,
        expectedOutput: '("The list is empty.","The list is a singleton list.","The list is a longer list.")',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '通配模式放在特例模式上方',
      detail: '模式匹配自上而下执行，把 `f x = ...` 写在 `f 0 = ...` 上方会导致特例永远不可达。',
    },
    {
      title: '在守卫函数的参数后误加 `=`',
      detail: '守卫写法为 `f x | cond = ...`，参数与第一条 `|` 之间不能出现 `=`。',
    },
    {
      title: '混淆 `let` 与 `where` 的作用域边界',
      detail: '`let ... in` 作用域仅限于单条表达式内，不能跨守卫共享；`where` 可跨同分支的多个守卫共享，但不能跨不同模式等式共享。',
    },
  ],
  takeaways: [
    '你能按从特例到通配的顺序编写常量、元组与列表模式匹配，并知道为何 `(x:xs)` 必须加括号以及 `@` As-Pattern 的复用优势。',
    '你能根据“按结构分派”与“按布尔条件分派”的边界，合理选择模式匹配或 Guards 守卫。',
    '你能解释 `where` 与 `let ... in` 在语法身份和作用域上的区别，并在多守卫共享与列表推导中间变量场景中选对工具。',
    '你理解函数参数模式匹配在编译期会脱糖为 `case ... of`，并会在表达式内部直接用 `case` 消除冗余辅助函数。',
  ],
  nextChapterPreview:
    '掌握了模式匹配、守卫与局部绑定之后，下一章将把它们与数学归纳法结合起来，用递归替代命令式循环并剖析声明式 QuickSort。',
  quizzes: [
    {
      id: 'ch04-q1',
      question: '在模式匹配中使用 As-Pattern `firstLetter all@(x:xs)` 时，若传入 `"Haskell"`，`all`、`x`、`xs` 分别绑定为什么？',
      options: [
        '`all = "H"`, `x = \'a\'`, `xs = "skell"`',
        '`all = "Haskell"`, `x = \'H\'`, `xs = "askell"`',
        '`all = [\'H\']`, `x = "Haskell"`, `xs = ""`',
        '语法错误，`@` 不能用于字符串',
      ],
      correctIndex: 1,
      hint: '`@` 左侧绑定整个匹配到的值，右侧括号内按 `head : tail` 解构。',
      explanation:
        '字符串即 `[Char]`，As-Pattern `all@(x:xs)` 会将整个 `"Haskell"` 绑给 `all`，首字符 `\'H\'` 绑给 `x`，其余 `"askell"` 绑给 `xs`。',
    },
    {
      id: 'ch04-q2',
      question: '关于 `where` 与 `let ... in` 的核心区别，以下哪项描述正确？',
      options: [
        '`where` 只能绑定数字，`let` 才能绑定函数',
        '`let ... in` 本身是表达式，可嵌入任意表达式中；`where` 是语法构造，可跨同一分支的多个守卫共享绑定',
        '`where` 定义的变量是可变的，`let` 定义的变量不可变',
        '两者在语法和作用域上完全没有任何区别',
      ],
      correctIndex: 1,
      hint: '尝试在 `4 * ( ... ) + 2` 中分别放入 `let` 和 `where`，哪个是合法表达式？',
      explanation:
        '`let ... in` 自身求值出一个结果，因此可出现在任何表达式位置（含列表推导）；`where` 不是表达式，但它能为整组守卫提供共享的局部定义。',
      codeCheck: '4 * (let a = 9 in a + 1) + 2',
    },
    {
      id: 'ch04-q3',
      question: '以下哪种情况最适合使用 Guards（守卫）而不是单纯的 Pattern Matching（模式匹配）？',
      options: [
        '拆解三元组 `(a, b, c)` 取出第二个元素',
        '区分空列表 `[]` 与非空列表 `(x:xs)`',
        '判断数值 `score` 处于 `< 60`、`60..89` 还是 `>= 90` 区间',
        '获取字符串的第一个字符并保留完整字符串引用',
      ],
      correctIndex: 2,
      hint: '记住分工：模式匹配看“形状”，守卫看“布尔条件”。',
      explanation:
        '区间大小比较属于布尔谓词判断，而非有限代数构造子的结构匹配，因此最适合用 Guards 清晰分层。',
    },
  ],
  exercises: [
    {
      prompt: '使用模式匹配编写一个函数 `third (_, _, z)` 提取三元组的第三个分量，并测试 `third (10, "hi", True)`。',
      hint: '用下划线 `_` 忽略不关心的前两个分量。',
      solution: 'let third (_, _, z) = z in third (10, "hi", True)',
      ghciCode: 'let third (_, _, z) = z in third (10, "hi", True)',
    },
    {
      prompt: '用 Guards 和 `where` 编写 `grade score total`，按百分比 `pct = fromIntegral score / fromIntegral total * 100` 返回 `"A"` (≥90)、`"B"` (≥75)、`"C"` (≥60) 或 `"F"`。',
      hint: '在 `where` 中算出 `pct`，再对 `pct` 写四条守卫。',
      solution: 'grade score total | pct >= 90 = "A"\n                  | pct >= 75 = "B"\n                  | pct >= 60 = "C"\n                  | otherwise = "F"\n  where pct = fromIntegral score / fromIntegral total * 100\n(grade 47 50, grade 38 50, grade 25 50)',
      ghciCode: 'grade score total | pct >= 90 = "A"\n                  | pct >= 75 = "B"\n                  | pct >= 60 = "C"\n                  | otherwise = "F"\n  where pct = fromIntegral score / fromIntegral total * 100\n(grade 47 50, grade 38 50, grade 25 50)',
    },
    {
      prompt: '在列表推导中结合 `let` 绑定，从矩形宽高列表 `[(3,4), (5,6), (2,5), (7,4)]` 中挑出面积大于 20 的所有矩形面积。',
      hint: '在 `|` 右侧写 `(w, h) <- ... , let area = w * h, area > 20`。',
      solution: '[area | (w, h) <- [(3,4), (5,6), (2,5), (7,4)], let area = w * h, area > 20]',
      ghciCode: '[area | (w, h) <- [(3,4), (5,6), (2,5), (7,4)], let area = w * h, area > 20]',
    },
  ],
};
