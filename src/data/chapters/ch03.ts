import type { Chapter } from '../../types/haskell';

export const ch03: Chapter = {
  id: 3,
  slug: 'types-and-typeclasses',
  partNumber: '第 03 章',
  lyahTitle: 'Types and Typeclasses',
  title: '类型与类型类：读懂 Haskell 的“契约语言”',
  subtitle: '深入基础类型、参数多态类型变量，以及 Eq / Ord / Show / Read / Enum / Bounded / Num 家族的约束机制',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 20,
  summary:
    '本章对应《Haskell 趣学指南》第三章，带你彻底看懂 `::` 后的每一处类型声明：辨析有界 `Int` 与任意精度 `Integer`，理解类型变量如何赋予函数通用多态能力，并系统梳理 Prelude 中最核心的九大 Typeclasses 与 `fromIntegral` 数值转换技巧。',
  epigraph: {
    quote: '类型类就像是行为的接口契约：如果一个类型属于某个类型类，它就承诺支持并实现该类型类所描述的能力。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '熟练阅读显式类型签名（含多参数箭头链）并区分 `Int` vs `Integer`、`Float` vs `Double`、`Char` vs `String`',
    '理解类型变量（如 `a`、`b`）与参数多态如何让 `head`、`fst` 等函数一次编写、通用于万物',
    '掌握 `Eq`、`Ord`（含 `Ordering` 的 `LT`/`EQ`/`GT`）、`Show` 与 `Read`（含类型注解消除歧义）四大日常类型类',
    '厘清 `Enum`、`Bounded`、`Num`、`Integral`、`Floating` 的层次关系，熟练用 `fromIntegral` 衔接整数与浮点运算',
  ],
  hackageRefs: ['prelude-map', 'prelude-filter', 'prelude-apply'],
  sections: [
    {
      id: 'ch03-explicit-types',
      heading: '一、显式类型声明与核心基础类型',
      lead: '一切表达式在编译期都有确切的类型；学会先写签名再写实现，是迈向地道 Haskell 风格的第一步。',
      content: [
        '在 GHCi 中输入 `:t \'a\'`，会看到 `\'a\' :: Char`。符号 `::` 读作“具有类型（has type of）”。请注意一条铁律：**所有具体类型的名称都必须以大写字母开头**（如 `Int`、`Bool`、`Char`），而函数名、参数名与稍后会学到的类型变量都以小写字母开头。',
        '函数同样是拥有类型的一等公民！虽然 GHC 的类型推导极其聪明，但按照 Haskell 工程最佳实践，我们总是习惯为顶层函数手写显式类型签名。例如 `removeNonUppercase :: [Char] -> [Char]`（也可等价写作 `String -> String`）表示接受一个字符串并返回一个字符串。而多参数函数如 `addThree :: Int -> Int -> Int -> Int` 初看似乎有点奇怪——为什么参数之间和返回值之间全都是箭头 `->`？其实这与第 6 章的“柯里化”密切相关，现阶段记住一条简洁口诀即可：**在一串由 `->` 连接的类型签名中，最后一个类型永远是返回值，前面所有类型都是依次传入的参数。**',
        '日常最常打交道的六大基础类型各有其明确职责：\n- **`Int`**：有界定长整数（在现代 64 位 GHC 上范围约为 $-2^{63}$ 到 $2^{63}-1$），贴合 CPU 寄存器，运算极快但存在溢出边界；\n- **`Integer`**：任意精度大整数，不受 64 位限制（算出 `50!` 也不费吹灰之力），代价是略低于 `Int` 的运行速度；\n- **`Float`** 与 **`Double`**：分别是单精度与双精度浮点数，绝大多数科学计算与业务代码应优先使用精度翻倍的 `Double`；\n- **`Bool`**：仅包含 `True` 与 `False` 两个值；\n- **`Char`**：单个 Unicode 字符（用单引号包裹，如 `\'λ\'`），而 **`String`** 仅仅是 `[Char]` 的类型别名（双引号包裹）。',
        '元组本身也是类型，只不过不同类型的元素组合出无限多种元组类型，例如 `(True, \'a\') :: (Bool, Char)`。空元组 `()` 既是类型名也是该类型唯一的值，常被称作 Unit。',
      ],
      derivation: {
        title: '阅读多参数函数签名：为何全是 `->`？',
        steps: [
          {
            expression: 'addThree :: Int -> Int -> Int -> Int',
            note: '直观读法：接收三个 Int 参数，返回一个 Int 结果',
          },
          {
            expression: 'addThree :: Int -> (Int -> (Int -> Int))',
            note: '由于箭头 (->) 右结合，本质上它每次吃掉一个 Int，返回等待剩余参数的新函数',
          },
          {
            expression: 'addThree 1 2 3  ==>  (((addThree 1) 2) 3)  ==>  6',
            note: '函数空格应用左结合，恰好与右结合的箭头一一咬合，完美呼应！',
          },
        ],
      },
      keyPoints: [
        '具体类型名首字母一律大写；`::` 读作“具有类型”。',
        '需要超大数运算（如阶乘、密码学、高精度计数）时用 `Integer`，追求高速定长计数时用 `Int`。',
        '多参数函数签名中，由 `->` 分隔的最后一项为返回值类型，其余均为参数类型。',
      ],
      code: {
        id: 'ch03-integer-factorial',
        title: 'Int vs Integer：轻松计算 30 的阶乘',
        description: '利用 Prelude 的 product 与任意精度大整数思想（此处演示阶乘与基础类型表达式）。',
        code: 'let addThree x y z = x + y + z\n    fact n = product [1..n]\nin (addThree 10 20 30, fact 12, "Hello" == [\'H\',\'e\',\'l\',\'l\',\'o\'])',
        expectedOutput: '(60,479001600,True)',
      },
    },
    {
      id: 'ch03-type-variables',
      heading: '二、类型变量（Type Variables）与参数多态',
      lead: '为什么 `head` 既能取整数列表的首元素，又能取字符串或元组列表的首元素？答案藏在小写字母 `a` 里。',
      content: [
        '在 GHCi 中查询 `head` 的类型，你会得到：`head :: [a] -> a`。注意这个小写的 `a`——既然大写字母开头才是具体类型，那么这个小写的 `a` 是什么？它就是**类型变量（Type Variable）**，意味着 `a` 可以代表**任意**具体类型！',
        '带有类型变量的函数被称为**多态函数（Polymorphic Function）**（更准确地说是“参数多态”）。`head :: [a] -> a` 向我们作出了双重承诺：第一，它可以工作在任何元素类型的列表上，无论是 `[Int]`、`[Char]` 还是 `[(Bool, Double)]`；第二，既然签名中前后出现的是同一个字母 `a`，那么无论你传入什么元素的列表，它返回的值就必定与列表元素完全同类型。',
        '再来看二元组提取函数 `fst :: (a, b) -> a`。这里出现了两个不同的类型变量 `a` 和 `b`。初学者偶尔会误以为“字母不同就说明两个类型必须不同”，**其实并非如此**！`a` 和 `b` 只是表示“两个位置的类型**可以**互不相同”，当然它们完全也可以恰好都是 `Int`，例如 `fst (1, 2)` 依然合法，此时 `a` 和 `b` 同时实例化为 `Int`。',
        '参数多态还藏着一个迷人的“超能力”：仅凭类型签名，你就能推知函数能做什么、绝不能做什么。以 `fst :: (a, b) -> a` 为例，由于函数对 `a` 和 `b` 一无所知（既不能做加法也不能比较大小），唯一能诚实构造出类型为 `a` 的结果的办法，就是把传入的第一个分量原封不动地交出来——这种由类型唯一锁死行为的现象，在函数式领域被称为“免费定理（Theorems for Free）”。',
      ],
      imperativeContrast: {
        title: '泛型多态：Java / TypeScript 尖括号语法 vs Haskell 极简类型变量',
        imperativeLabel: 'TypeScript / 显式泛型参数',
        imperative: `function fst<A, B>(pair: [A, B]): A {
  return pair[0];
}
function head<A>(list: A[]): A {
  return list[0];
}`,
        haskell: `fst  :: (a, b) -> a
head :: [a] -> a`,
        insight:
          'Haskell 的小写类型变量默认全称量化（∀ a b.），无需繁琐的尖括号声明，读起来如数学公式般清澈透明。',
      },
      keyPoints: [
        '类型变量通常用单字母 `a`、`b`、`c` 表示，小写开头，代表任意具体类型。',
        '不同的类型变量（如 `a` 和 `b`）允许取不同类型，也完全允许取相同类型。',
        '类型越通用（约束越少），函数内部能“作弊”或引入意外假设的空间就越小。',
      ],
      code: {
        id: 'ch03-poly-types',
        title: '查询多态函数类型签名与跨类型复用',
        description: '验证 fst 与 head 如何在不同具体类型上无缝工作，同时用 :t 查看 fst 的多态签名。',
        code: "(fst (42, \"Haskell\"), fst (True, False), head [\"pure\", \"lazy\"], head [(1, 'a'), (2, 'b')])",
        typeQuery: 'fst',
        expectedOutput: '(42,True,"pure",(1,\'a\'))',
      },
    },
    {
      id: 'ch03-typeclasses-core',
      heading: '三、Typeclasses 类型类入门：Eq、Ord、Show 与 Read',
      lead: '当函数不仅需要“任意类型”，还需要该类型支持“判等”、“排序”或“转字符串”时，Typeclass 约束闪亮登场。',
      content: [
        '现在请你查一下相等运算符 `(==)` 的类型：`(==) :: Eq a => a -> a -> Bool`。签名里突然多了一个粗箭头 `=>`！请把 `=>` 左侧的内容称为**类型类约束（Class Constraint）**。整句话读作：“对于任何属于 `Eq` 类型类的类型 `a`，`(==)` 接收两个 `a` 类型的值，返回一个 `Bool`。”（温馨提示：函数本身通常不是 `Eq` 实例，因为判定任意两个程序是否等价在计算理论上是不可判定的！）',
        '如果你熟悉 OOP，千万不要把 Typeclass 和 Java/C++ 里的 `class` 混为一谈——Typeclass 更像是 Rust 的 Trait 或更强大的接口契约，它定义了“一个类型应当支持哪些行为”，而各个具体类型通过实现（Instance）来加入这个俱乐部。下面介绍日常最频繁遇到的四大核心 Typeclass：',
        '1. **`Eq`**：支持相等性测试的类型，提供 `(==)` 与 `(/=)` 两个方法。除函数和 `IO` 外，几乎所有标准数据类型都实现了 `Eq`。\n2. **`Ord`**：支持全序比较的类型（它要求类型先是 `Eq`），提供 `>`、`<`、`>=`、`<=` 以及极其优雅的 `compare :: Ord a => a -> a -> Ordering`。`compare` 返回三值枚举 `Ordering` 之一：**`LT`（小于）、`EQ`（等于）或 `GT`（大于）**。\n3. **`Show`**：能够呈现为字符串的类型，核心函数 `show :: Show a => a -> String`（如 `show 3` 得 `"3"`，`show True` 得 `"True"`）。GHCi 之所以能把表达式结果印在屏幕上，靠的就是 `Show`。\n4. **`Read`**：`Show` 的逆操作！`read :: Read a => String -> a` 把字符串解析成某个具体类型的值。',
        '使用 `read` 时有一个经典的“悬空类型”现象：如果你在 GHCi 里孤零零地敲 `read "4"`，编译器会困惑地抗议——你究竟想把 `"4"` 解析成 `Int`、`Double` 还是 `Integer`？解决之道有两种：一是把 `read "4"` 放进上下文中让类型推导生效（如 `read "4" + 2` 结合了 `+` 或与已知类型运算）；二是直接加上显式**类型注解（Type Annotation）**，如 `read "4" :: Int` 或 `read "[1,2,3]" :: [Int]`。',
      ],
      keyPoints: [
        '粗箭头 `=>` 左侧是类型类约束（如 `Eq a =>`、`Ord a =>`），右侧是函数实际类型签名。',
        '`Ord` 的核心函数 `compare` 返回 `Ordering` 类型的三个构造子：`LT`、`EQ`、`GT`。',
        '`show` 将值转为字符串，`read` 将字符串解析为值；当上下文无法确定 `read` 的目标类型时，必须使用 `:: 目标类型` 显式注解。',
      ],
      pitfall: {
        title: '直觉陷阱：孤立调用 `read "5"` 引发歧义类型错误（Ambiguous type variable）',
        body: '`read` 的签名是 `Read a => String -> a`，返回值类型 `a` 完全没有在参数中出现。如果外部表达式没有提供任何线索，GHC 无法猜测你要哪种类型，就会报错。',
        wrongCode: 'read "5"                  -- 报错：无法确定要解析成 Int、Double 还是其他 Read 类型',
        rightCode: 'read "5" :: Int           -- 5（显式注解目标类型）\n(read "5" :: Double) + 2  -- 7.0',
      },
      code: {
        id: 'ch03-eq-ord-show',
        title: '体验 Eq、Ord (compare) 与 Show',
        description: '验证字符串字典序比较、compare 返回 LT/EQ/GT 以及 show 将各类型转为文本。',
        code: '(compare 5 3, compare "Abrakadabra" "Zebra", "show: " ++ show (10 + 20), show [True, False])',
        typeQuery: 'compare',
        expectedOutput: '(GT,LT,"show: 30","[True,False]")',
      },
    },
    {
      id: 'ch03-numeric-enum-bounded',
      heading: '四、枚举与数值 Typeclasses：Enum、Bounded、Num 与 `fromIntegral`',
      lead: '为什么 `length [1,2,3] + 3.2` 会被 GHC 拒绝？理清数值类型类层级，这一困惑迎刃而解。',
      content: [
        '除了四大基础类型类，Prelude 还为序列和数学计算设计了层次分明的五个重要 Typeclass：\n- **`Enum`**：连续有序、可枚举的类型，支持 `succ`（后继）与 `pred`（前驱），也是我们第 2 章能够写 Range 区间 `[1..10]` 和 `[\'a\'..\'z\']` 的幕后功臣。`Bool`、`Char`、`Ordering`、`Int`、`Integer`、`Float`、`Double` 均属于 `Enum`。\n- **`Bounded`**：拥有明确下界和上界的类型，提供多态常量 `minBound` 与 `maxBound`（例如 `minBound :: Bool` 是 `False`，`maxBound :: Char` 是最大 Unicode 码位）。注意 `Integer` 无边界，因此不属于 `Bounded`。',
        '接下来是数值三兄弟：\n- **`Num`**：广义数值类型类，支持 `+`、`-`、`*`、`abs`、`signum`。有趣的是，你在 Haskell 里写下的字面量 `20` 本身是多态常量：`20 :: Num a => a`！它就像一只变色龙，既可以当 `Int` 用，也可以当 `Double` 或 `Integer` 用。\n- **`Integral`**：仅包含整数类型（`Int` 与 `Integer`），支持整除 `div` 与取余 `mod`。\n- **`Floating`**：仅包含浮点数类型（`Float` 与 `Double`），支持 `sin`、`cos`、`sqrt`、`exp`、`log` 等实数超越函数。',
        '现在揭晓一个无数 Haskell 新手都会撞上的经典名场面：在 GHCi 里写 `length [1,2,3,4] + 3.2`，编译器为什么会报错？查看 `length` 的历史/标准签名（在现代 GHC 9.x 中是 `Foldable t => t a -> Int`），你会发现它**铁板钉钉地返回具体类型 `Int`**！而加法 `(+)` 的类型是 `Num a => a -> a -> a`，要求左右两边必须是完全相同的类型 `a`。但 `3.2` 是浮点（`Fractional`），绝不可能是 `Int`，而 Haskell 又严禁隐式类型提升，于是编译失败。',
        '破解这一难题的万能钥匙正是 **`fromIntegral :: (Integral a, Num b) => a -> b`**！它接收任意整数类型（如 `Int` 或 `Integer`），将其优雅地转换为任意广义数值类型 `Num b`——于是 `fromIntegral (length [1,2,3,4]) + 3.2` 立刻丝滑得出 `7.2`！这正是 Haskell 类型系统“宁可显式转换，绝不偷偷丢精度”哲学的绝佳注脚。',
      ],
      derivation: {
        title: '类型统一过程：为何 `fromIntegral` 能拯救 `length xs + 3.2`',
        steps: [
          {
            expression: 'length [1,2,3,4] :: Int',
            note: 'length 固定返回具体类型 Int（属于 Integral）',
          },
          {
            expression: 'fromIntegral (length [1,2,3,4]) :: Num b => b',
            note: 'fromIntegral 将具体 Int 提升为多态数值类型 b',
          },
          {
            expression: '(+) :: Num a => a -> a -> a   与   3.2 :: Fractional c => c',
            note: '加法要求两侧类型统一，3.2 将类型变量 b 约束为浮点（如 Double）',
          },
          {
            expression: 'fromIntegral (length [1,2,3,4]) + 3.2  ==>  7.2',
            note: '类型推导圆满闭合，显式、安全、无歧义地完成求和！',
          },
        ],
      },
      keyPoints: [
        '`Enum` 驱动 `succ`、`pred` 与区间语法 `[a..b]`；`Bounded` 提供 `minBound` 与 `maxBound`。',
        '数字字面量（如 `42`）具有多态类型 `Num a => a`，直到上下文迫使其落定为具体数值类型。',
        '当需要把 `Int`（如 `length` 的结果）与浮点数相加减乘除时，请使用 `fromIntegral` 显式转换。',
      ],
      pitfall: {
        title: '直觉陷阱：直接把 `length xs` 和小数相加',
        body: '由于 `length` 返回固定类型 `Int`，无法直接与小数（`Double` / `Fractional`）进行 `(+)` 或 `(/)` 运算，必须包一层 `fromIntegral`。',
        wrongCode: 'length [1, 2, 3, 4] + 3.2              -- 类型错误：Int 不能直接加 Fractional',
        rightCode: 'fromIntegral (length [1, 2, 3, 4]) + 3.2  -- 7.2',
      },
      code: {
        id: 'ch03-fromintegral-enum',
        title: 'Enum 后继/前驱与 fromIntegral 衔接浮点运算',
        description: '测试 succ、pred 以及用 fromIntegral 计算列表平均值。',
        code: "let avg xs = fromIntegral (sum xs) / fromIntegral (length xs)\nin (succ 'B', pred 10, fromIntegral (length [1,2,3,4]) + 3.2, avg [10, 20, 35, 45])",
        typeQuery: 'fromIntegral',
        expectedOutput: "('C',9,7.2,27.5)",
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '混淆具体类型（大写）与类型变量（小写）',
      detail: '大写开头如 `Int`、`Char` 是具体类型；小写开头如 `a`、`b` 是可代换任意类型的类型变量。',
    },
    {
      title: '无上下文地调用 `read`',
      detail: '单写 `read "42"` 无法推导出目标类型，需配合外部运算上下文或显式类型注解 `read "42" :: Int`。',
    },
    {
      title: '混用 `Int` 与浮点数做算术运算',
      detail: 'Haskell 拒绝隐式数值提升，`length xs / 2` 或 `length xs + 3.2` 会报错，须先用 `fromIntegral` 转换。',
    },
  ],
  quizzes: [
    {
      id: 'ch03-q1',
      question: '对于函数签名 `mystery :: (a, b) -> (b, a)`，以下说法哪一项正确？',
      options: [
        '`a` 和 `b` 必须是互不相同的两种类型，不能同时为 `Int`',
        '`a` 和 `b` 是类型变量，可以相同也可以不同；函数接收任意二元组并返回分量类型互换的新二元组',
        '`a` 和 `b` 必须都实现 `Num` 类型类才能调用',
        '该函数只能用于长度为 2 的列表',
      ],
      correctIndex: 1,
      hint: '检查签名中是否存在 `=>` 约束，以及不同类型变量能否实例化为同一类型。',
      explanation:
        '类型变量 `a`、`b` 没有附加任何类型类约束，且不同字母只代表“允许不同”，并不禁止它们同时实例化为 `Int`。例如 `mystery (1, 2)` 完全合法。',
    },
    {
      id: 'ch03-q2',
      question: '在 Haskell 中，表达式 `compare 10 20` 的返回值和返回类型分别是什么？',
      options: [
        '`-1 :: Int`',
        '`True :: Bool`',
        '`LT :: Ordering`',
        '`"less" :: String`',
      ],
      correctIndex: 2,
      hint: '`Ord` 类型类的 `compare` 方法返回一个专门表示三态序关系的枚举类型。',
      explanation:
        '与 C/Java 返回 `-1/0/1` 魔数不同，Haskell 的 `compare` 返回语义清晰的代数类型 `Ordering`，仅含 `LT`、`EQ`、`GT` 三个值；因为 10 < 20，故返回 `LT`。',
      codeCheck: 'compare 10 20',
    },
    {
      id: 'ch03-q3',
      question: '为什么表达式 `length [1, 2, 3] + 1.5` 会触发编译期类型错误，而怎样修改才能通过？',
      options: [
        '因为列表不能求长度，应改用 `size`',
        '因为 `length` 返回 `Int` 而 `1.5` 是浮点类型，Haskell 不允许隐式转换；改为 `fromIntegral (length [1, 2, 3]) + 1.5` 即可',
        '因为 `+` 不支持小数运算，必须改用 `+.`',
        '因为需要先把 `1.5` 改成字符串 `"1.5"`',
      ],
      correctIndex: 1,
      hint: '回忆 `Integral` 转为通用 `Num` 的标准桥接函数。',
      explanation:
        '`length` 返回 `Int`，`(+)` 要求两侧同类型，而 `1.5` 不能作为 `Int`。使用 `fromIntegral :: (Integral a, Num b) => a -> b` 将 `Int` 显式转为通用数值类型即可与 `1.5` 相加得 `4.5`。',
      codeCheck: 'fromIntegral (length [1, 2, 3]) + 1.5',
    },
  ],
  exercises: [
    {
      prompt: '编写一个计算整数列表平均值的纯函数 `mean xs`，使得 `mean [1, 2, 3, 4]` 返回 `2.5`。',
      hint: '同时对 `sum xs` 和 `length xs` 应用 `fromIntegral`，再使用浮点除法 `(/)`。',
      solution: 'let mean xs = fromIntegral (sum xs) / fromIntegral (length xs) in mean [1, 2, 3, 4]',
      ghciCode: 'let mean xs = fromIntegral (sum xs) / fromIntegral (length xs) in mean [1, 2, 3, 4]',
    },
    {
      prompt: '使用 `compare` 判断两个字符串 `"Haskell"` 和 `"GHC"` 的字典序关系，并用 `show` 把结果拼成 `"Result: GT"`。',
      hint: '将 `show (compare "Haskell" "GHC")` 拼接在 `"Result: "` 后面。',
      solution: '"Result: " ++ show (compare "Haskell" "GHC")',
      ghciCode: '"Result: " ++ show (compare "Haskell" "GHC")',
    },
    {
      prompt: '利用 `succ` 与 `pred` 验证字符枚举：求 `\'m\'` 的后继字符与前驱字符组成的二元组。',
      hint: '直接构造 `(pred \'m\', succ \'m\')`。',
      solution: "(pred 'm', succ 'm')",
      ghciCode: "(pred 'm', succ 'm')",
    },
  ],
};
