import type { Chapter } from '../../types/haskell';

export const ch04: Chapter = {
  id: 4,
  slug: 'syntax-in-functions',
  partNumber: '第 04 章',
  lyahTitle: 'Syntax in Functions',
  title: '函数的语法艺术：模式匹配、守卫、where、let 与 case',
  subtitle: '告别臃肿的嵌套 if-else，用声明式的数据解构与局部绑定写出如诗般清晰的函数体',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 22,
  summary:
    '本章全面展开《Haskell 趣学指南》第四章的五大核心语法利器：自上而下的 Pattern Matching 模式匹配（含元组/列表解构与 `@` As-Pattern）、优雅分层的 Guards 守卫、`where` 辅助绑定、`let ... in` 局部表达式，以及一切模式匹配背后的统一本质 `case ... of` 表达式。',
  epigraph: {
    quote: '模式匹配允许你直接按数据的形状定义函数，而不必像拆包裹一样层层调用索引和判空函数。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '精通对常量、元组、列表（`[]` 与 `x:xs`）以及 `@` As-Pattern 的模式匹配，牢记从特例到通配的书写顺序',
    '分清模式匹配（按数据结构形状分派）与 Guards 守卫（按布尔条件分派）的适用边界，写出清爽的 `bmiTell`',
    '熟练使用 `where` 在守卫之间共享计算结果与辅助定义，避免重复计算',
    '深刻理解 `let ... in` 作为“表达式”与 `where` 作为“语法构造”的本质差异，并能在列表推导中运用 `let`',
    '看穿函数参数模式匹配其实是 `case ... of` 语法糖的本质，灵活在表达式任意位置做模式分派',
  ],
  hackageRefs: ['maybe-combinators', 'either-combinator', 'prelude-apply'],
  sections: [
    {
      id: 'ch04-pattern-matching',
      heading: '一、Pattern Matching 模式匹配与 `@` As-Pattern',
      lead: '与其写一堆 `if x == 7 ... else if ...` 或手动调 `fst`/`head`，不如直接把参数长什么样画在等号左边。',
      content: [
        '模式匹配（Pattern Matching）是 Haskell 最让人上瘾的语法特性之一。定义函数时，你可以为不同形状的输入分别写多条等式，运行时会**严格自上而下**依次尝试匹配，命中第一条便执行其右侧表达式。来看原书开篇的 `lucky`：\n`lucky 7 = "LUCKY NUMBER SEVEN!"`\n`lucky x = "Sorry, you\'re out of luck, pal!"`\n当传入 `7` 时命中第一条；传入任意其他数字时落入第二条通配变量 `x`。切记：**最具体的模式必须写在上面，兜底的通配模式写在最后**——如果把 `lucky x` 放到第一行，它会贪婪地吞掉所有输入，下面的 `lucky 7` 永远暗无天日！',
        '把模式匹配和递归结合，数学定义几乎可以一字不差地变成代码。阶乘函数 `factorial` 只需两行：`factorial 0 = 1` 与 `factorial n = n * factorial (n - 1)`。面对元组，我们也不再需要繁琐的 `fst` 和 `snd`，直接按形状解构：`addVectors (x1, y1) (x2, y2) = (x1 + x2, y1 + y2)`，清晰得令人愉悦！',
        '对列表做模式匹配更是家常便饭。回想第 2 章学过的知识：`[1,2,3]` 本质上是 `1:2:3:[]`。因此我们可以直接用 `[]` 匹配空列表、用 `(x:xs)` 匹配至少含一个元素的列表（把头部绑给 `x`，尾部绑给 `xs`），甚至用 `(x:y:[])` 精准匹配长度为 2 的列表！注意：**带 `:` 的模式必须用圆括号括起来**，因为空格函数应用优先级高于 `:`。借此我们能轻松重写 `head\'` 和优雅描述列表前两项的 `tell` 函数，而不必担心空列表偷偷潜伏。',
        '有时你既想拆开列表拿到首元素 `x`，又想保留完整列表本身以便输出——难道要重新拼接 `x:xs` 吗？完全不必！使用 **As-Pattern（别名模式，符号 `@`）**：写 `all@(x:xs)` 就能同时把整个列表绑定给 `all`，把首字符绑给 `x`，把剩余部分绑给 `xs`！原书的 `capital all@(x:xs) = "The first letter of " ++ all ++ " is " ++ [x]` 就是这一技巧的教科书级范例。',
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
          '无需手动计算 `len(xs)`（对无限列表调用 `len` 还会死循环！），模式匹配直接按链表前两个节点的构造形态瞬间完成分派，O(1) 且安全。',
      },
      keyPoints: [
        '模式按从上到下顺序匹配，特例必须写在通配变量（或 `_`）之前，并务必覆盖所有可能分支以避免非穷尽匹配异常。',
        '列表模式 `(x:xs)` 必须加括号；`[]` 匹配空列表，`[x]` 匹配单元素列表，`(x:y:_)` 匹配至少两个元素的列表。',
        'As-Pattern `all@(x:xs)` 在解构的同时保留对完整原始值的引用，避免重复构造。',
      ],
      pitfall: {
        title: '直觉陷阱：模式顺序写反，或漏掉兜底分支触发 Non-exhaustive patterns',
        body: '如果你写一个只匹配 `\'a\'`、 `\'b\'`、 `\'c\'` 的函数而忘了通配分支，一旦传入 `\'d\'` 就会在运行时抛出 Non-exhaustive patterns 异常；同样，把 `(x:xs)` 的括号漏掉会引发语法错误。',
        wrongCode: 'head\' x:xs = x           -- 语法错误：缺少括号\nfactorial n = n * factorial (n - 1)\nfactorial 0 = 1          -- 逻辑死循环：0 被第一行提前吃掉！',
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
      heading: '二、Guards 守卫表达式：告别层层嵌套的 `if-else`',
      lead: '模式匹配检验数据“长什么样”，而守卫（Guards）检验数据的某个“布尔属性是否为真”。',
      content: [
        '模式匹配非常适合解构代数形状，但如果你要根据数值区间做判断——比如依据 BMI 指数给出四档健康评语，或者比较 `a` 和 `b` 谁更大——单靠模式匹配就力不从心了。这时候请出 **Guards（守卫）**！',
        '守卫紧跟在函数名与参数之后，由竖线 **`|`** 引导一个返回 `Bool` 的条件表达式，接着写 `=` 和对应分支的结果。注意：**在守卫模式下，函数参数列表后面绝对不能再写 `=`**，每个 `=` 只出现在各自守卫条件之后！与模式匹配一样，守卫从上到下依次求值，遇到第一个为 `True` 的条件就采用其右侧结果。',
        '守卫列表的最后一条通常写作 `| otherwise = ...`。其实 `otherwise` 并不是什么神秘关键字，在 Prelude 中它就是简简单单的 `otherwise = True`！但写成 `otherwise` 让代码读起来就像流畅的英文散文：“如果低于 18.5 就如何，如果低于 25.0 就如何，否则就如何。”',
        '你可以把模式匹配与守卫无缝结合起来：先在参数位置解构出元组或列表，紧接着用守卫检查解构出的字段满足哪些数值关系。例如编写自定义的 `myCompare` 时，甚至可以用反引号中缀定义 `a `myCompare` b`，配合三条守卫清晰地返回 `GT`、`EQ` 或 `LT`。',
      ],
      keyPoints: [
        '模式匹配按结构解构，守卫按布尔条件分流，二者常在同一函数中协同工作。',
        '使用守卫时，参数列表末尾不写 `=`，而是在每条 `| 条件 = 结果` 后分别写 `=`。',
        '最后一条守卫推荐用 `otherwise`（本质为 `True`）兜底，保证分支完备。',
      ],
      pitfall: {
        title: '直觉陷阱：在函数参数后面多写了一个多余的 `=`',
        body: '初学者刚从普通等式转向守卫时，常会顺手写成 `bmiTell bmi = | bmi <= 18.5 = ...`，这会导致解析错误——记住参数后直接换行缩进接 `|`。',
        wrongCode: 'max\' a b = | a > b = a | otherwise = b   -- 参数后多了 =',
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
      lead: '别在四条守卫里把 `weight / height ^ 2` 抄写四遍——用 `where` 把它提炼成一个优雅的名字。',
      content: [
        '在上一节的 BMI 例子中，如果函数接收的是身高 `height` 和体重 `weight`，难道要在每个守卫条件里都重复写一遍 `weight / height ^ 2 <= 18.5`、`weight / height ^ 2 <= 25.0` 吗？当然不要！不仅啰嗦易错，万一公式改了还得改三处。',
        '把 **`where`** 放在所有守卫分支的末尾，你就可以定义一组局部变量甚至辅助函数，它们在整个函数体的**所有守卫分支**中全部可见！例如：\n```haskell\nbmiTell weight height\n  | bmi <= skinny = "You\'re underweight!"\n  | bmi <= normal = "Looking good!"\n  | bmi <= fat    = "Getting overweight!"\n  | otherwise     = "Take care!"\n  where bmi = weight / height ^ 2\n        (skinny, normal, fat) = (18.5, 25.0, 30.0)\n```',
        '留意上面 `where` 块的第二个绝招：**`where` 里同样支持模式匹配**！我们用元组模式 `(skinny, normal, fat) = (18.5, 25.0, 30.0)` 一行就给三个阈值同时起了见名知意的名字，连“魔数”都被消灭得干干净净。记住缩进对齐规则：同一 `where` 块中的多条绑定必须左端对齐在同一列，这样 GHC 才能准确识别它们的边界。',
        '除了绑定常量和中间值，`where` 块里还可以定义局部**辅助函数**！例如 `calcBmis xs = [bmi w h | (w, h) <- xs] where bmi weight height = weight / height ^ 2`。请注意 `where` 的作用域局限：**`where` 绑定仅在当前这条模式匹配分支内部有效，无法跨不同模式等式共享**。如果想让多个模式分支共享同一个辅助函数，请将其提升为顶层定义。',
      ],
      keyPoints: [
        '`where` 写在函数分支末尾，其内部定义对该函数分支下的所有守卫均可见，既免去重复计算又大幅提升可读性。',
        '`where` 内部既可写简单变量、模式解构，也可定义局部辅助函数。',
        '同一 `where` 块的多条定义必须保持严格相同的缩进列。',
      ],
      code: {
        id: 'ch04-where-bmi',
        title: '原书经典：带 where 绑定的 bmiTell 与批量 calcBmis',
        description: '利用 where 共享 bmi 计算与阈值解构，并在列表推导外用 where 定义辅助函数。',
        code: 'bmiTell weight height | bmi <= skinny = "Underweight"\n                      | bmi <= normal = "Normal"\n                      | bmi <= fat    = "Overweight"\n                      | otherwise     = "Obese"\n  where { bmi = weight / height ^ 2; (skinny, normal, fat) = (18.5, 25.0, 30.0) }\ncalcBmis xs = [bmi w h | (w, h) <- xs]\n  where bmi w h = w / h ^ 2\n(bmiTell 70 1.75, bmiTell 52 1.75, calcBmis [(60, 1.5), (80, 2.0)])',
        expectedOutput: '("Normal","Underweight",[26.666666666666668,20.0])',
      },
    },
    {
      id: 'ch04-let-expressions',
      heading: '四、`let ... in` 表达式：`let` 与 `where` 的本质分界',
      lead: '和把绑定写在末尾的 `where` 相反，`let ... in` 先声明绑定再使用；更重要的是，它本身就是一个可以塞进任何角落的表达式！',
      content: [
        '初学时常有人问：`let ... in` 和 `where` 都能定义局部变量，到底有什么区别？答案在于**语法身份**的根本不同：**`where` 是依附于函数定义的语法构造，不能独立求值；而 `let <bindings> in <expression>` 本身就是一个货真价实的表达式！**',
        '这意味着，只要语法上允许放一个表达式（比如 `if` 的分支里、元组的某个分量里、算术加法的一侧），你就能把 `let ... in` 直接嵌进去！例如 `4 * (let a = 9 in a + 1) + 2` 会先算出括号内的 `10`，再得出 `42`；你甚至能在元组里写 `[let square x = x * x in (square 5, square 3, square 2)]` 定义只活在这一行里的迷你局部函数。',
        '看《趣学指南》的圆柱体表面积示例：\n```haskell\ncylinder r h =\n  let sideArea = 2 * pi * r * h\n      topArea  = pi * r ^ 2\n  in  sideArea + 2 * topArea\n```\n风格上，`let` 采取“自顶向下先交代零件再组装”的语序，`where` 采取“先给出高层主干公式，再在底部补充细节定义”的论文风格。需要注意的是，因为 `let` 作用域极其局部，它**不能跨越多个守卫分支共享**，这正是守卫场景偏爱 `where` 的原因。',
        '最后还有一个超实用场景——**在列表推导中使用 `let`**！在列表推导的 `|` 右侧写 `let bmi = w / h ^ 2`（注意此时**不需要**写 `in`，因为绑定自动对推导式输出部分及后续谓词可见），既能过滤又能复用中间值：`[bmi | (w, h) <- xs, let bmi = w / h ^ 2, bmi >= 25.0]`，比用 `where` 更加紧致灵巧！',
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
            note: '局部变量 a、b、c 离开各自的 let-in 后即失效，绝不污染外层作用域',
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
        expectedOutput: '(42,18.84,[26.666666666666668,27.777777777777775])',
      },
    },
    {
      id: 'ch04-case-expressions',
      heading: '五、`case ... of` 表达式：一切模式匹配的统一本质',
      lead: '你以为函数参数的模式匹配和 `case ... of` 是两套独立语法？其实前者不过是后者的语法糖！',
      content: [
        '几乎所有语言都有 `switch / case`，但 Haskell 的 `case ... of` 远比 C/Java 的 `switch` 强大：它不仅能按数字或字符跳转，还能对**任意数据结构做完整的模式匹配并绑定内部变量**，而且和 `let ... in`、`if ... then ... else` 一样，**`case ... of` 本身是一个有返回值的表达式**！',
        '其基本语法为：\n```haskell\ncase expression of\n  pattern1 -> result1\n  pattern2 -> result2\n  ...\n```\n回顾本章第一节写的 `head\'`，用 `case` 改写就是：\n`head\' xs = case xs of { [] -> error "Empty!"; (x:_) -> x }`。事实上，GHC 在编译早期脱糖阶段，正是把所有多等式函数参数模式匹配统一翻译成了底层的 `case ... of` 表达式！',
        '既然多等式已经很简洁，什么时候更应该显式使用 `case ... of` 呢？答案是：**当你想在一个大表达式的中间做模式匹配，又不想为此特意另起一个辅助函数时！**例如在拼接一段提示语时，直接把 `case xs of` 嵌进 `(++)` 运算符的右侧：`"The list is " ++ case xs of { [] -> "empty."; [_] -> "a singleton list."; _ -> "a longer list." }`。外层公共前缀 `"The list is "` 只写一次，分支差异清晰聚焦，堪称代码表达力的典范。',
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
      title: '试图在多条守卫之间共享 `let` 绑定',
      detail: '`let ... in` 作用域仅限于单条表达式内，跨守卫共享局部计算请使用 `where`。',
    },
  ],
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
        '`let ... in` 自身求值出一个结果，因此可出现在任何表达式位置（含列表推导）；`where` 不是表达式，但它能优雅地为整组守卫提供共享的局部定义。',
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
