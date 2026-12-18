import type { Chapter } from '../../types/haskell';

export const ch01: Chapter = {
  id: 1,
  slug: 'intro-to-haskell',
  partNumber: '第 01 章',
  lyahTitle: 'Introduction',
  title: '走近 Haskell：纯函数、惰性与类型思维',
  subtitle: '打破“按步骤修改内存”的命令式惯性，建立声明式、按需计算与编译期证明的新世界观',
  stage: 'foundations',
  stageLabel: '第一阶段 · 纯函数基石',
  difficulty: '入门',
  readingMinutes: 14,
  summary:
    '本章对应《Haskell 趣学指南》第一章，从第一性原理出发拆解 Haskell 最具辨识度的三大支柱：纯函数与引用透明性、按需驱动的惰性求值（Lazy Evaluation），以及 Hindley-Milner 静态强类型推导体系。',
  epigraph: {
    quote: '在命令式语言里，你告诉计算机该做什么；而在函数式语言里，你告诉计算机事物“是什么”。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '理解“纯函数式编程”与引用透明性（Referential Transparency）如何消除隐蔽状态与副作用 bug',
    '掌握惰性求值与 Thunk（挂起计算）的按需拉取机制，学会优雅表达无限数据流',
    '体会静态强类型与 Hindley-Milner 自动类型推导如何在编译期捕获逻辑错误',
    '开始习惯用不可变数据的“变换管道”而非原地循环突变来建模问题',
  ],
  relatedReduction: 'lazy-sharing',
  hackageRefs: ['prelude-map', 'prelude-filter', 'prelude-compose'],
  sections: [
    {
      id: 'ch01-pure-functional',
      heading: '一、什么是纯函数式编程与引用透明性',
      lead: '在 Haskell 的世界里，函数不是“一段顺带改写全局状态的指令”，而是数学意义上从输入到输出的确定映射。',
      content: [
        '大多数程序员最早接触的都是命令式语言（如 C、Java、Python、JavaScript）。在命令式编程中，程序的核心是“状态（State）与指令序列”：你声明一个变量 `total = 0`，写一个 `for` 循环，一轮又一轮地把 `total` 覆盖成新值，中途可能还顺便打印日志、修改外部数组或发起网络请求。这种方式贴近冯·诺依曼计算机的硬件直觉，但随着系统变大，任何一处函数调用都可能悄悄篡改你看不见的共享状态，调试成本会呈指数级攀升。',
        'Haskell 选择了截然不同的道路——纯粹的函数式编程（Purely Functional Programming）。在 Haskell 中，你不再描述“第一步改写 A，第二步覆写 B”，而是直接陈述“结果是什么”。比如，列表之和就是“空列表为 0，非空列表等于首元素加上剩余列表之和”。一旦某个名字绑定到一个值，它就永远不可变（Immutable）：`x = 5` 不是把 5 塞进名为 `x` 的内存盒子等待日后覆盖，而是声明了一条永恒成立的数学等式。',
        '由此诞生了函数式编程最强大的性质——引用透明性（Referential Transparency）。如果一个函数用完全相同的参数调用两次，它被语言语义保证永远返回完全相同的结果，绝不会因为“此时是星期二”或者“刚才另一个线程改了某个全局变量”而表现失常。这意味着你可以像做代数化简一样，在任何表达式中放心地把函数调用替换成它的返回值，而程序含义纹丝不动。',
        '那么程序总得读写文件、操作终端、连接网络吧？Haskell 并非拒绝副作用，而是把纯逻辑与副作用严格隔离在类型系统层面：任何涉及真实世界交互的操作都会被显式标记在 `IO` 类型中（第 9 章深入展开）。结果就是，绝大多数业务代码都停留在干净、可预测、可并行、极易测试的“纯函数安全区”里。',
      ],
      imperativeContrast: {
        title: '计算列表中所有偶数的平方和：原地突变 vs 声明式管道',
        imperativeLabel: 'Python / 命令式循环',
        imperative: `nums = [1, 2, 3, 4, 5, 6]
total = 0
for n in nums:
    if n % 2 == 0:
        total += n * n   # 不断覆写可变变量 total
return total`,
        haskell: `-- Haskell：描述数据如何变换，无任何可变状态
sum [x * x | x <- [1..6], even x]
-- 或以高阶函数管道表达：
sum (map (^2) (filter even [1..6]))`,
        insight:
          '命令式代码把“筛选、变换、累加”三件事揉进同一个循环与可变累加器中；Haskell 将每一步拆成独立、可复用的纯函数组合，既无循环越界风险，也天然支持等式推理。',
      },
      derivation: {
        title: '引用透明性的代换推理（Equational Reasoning）',
        steps: [
          {
            expression: 'let square x = x * x in square (2 + 3) + square (2 + 3)',
            note: '同一表达式出现两次，由于 square 纯粹且无副作用，每次调用必定给出相同结果',
          },
          {
            expression: 'let y = square (2 + 3) in y + y',
            note: '安全提取公共子表达式（CSE），绝不担心少执行一次隐蔽副作用',
          },
          {
            expression: 'let y = 25 in y + y',
            note: '用纯计算结果 25 等价替换 square 5',
          },
          {
            expression: '50',
            note: '像化简高中代数题一样直达最终答案',
          },
        ],
      },
      keyPoints: [
        '纯函数只依赖输入参数决定输出，绝不偷偷修改外部状态或发起隐式 I/O。',
        '不可变性让“值”真正成为值，并发读取天然免锁、零数据竞争。',
        '引用透明性使编译器能够安全执行重排、融合、缓存等激进优化，也让程序员能靠“代换”手工证明代码正确性。',
      ],
      pitfall: {
        title: '直觉陷阱：在 Haskell 里写 `x = x + 1` 不是自增！',
        body: '在 C/Python 中 `x = x + 1` 表示把变量 `x` 加 1 后存回去；在 Haskell 中 `=` 是数学定义而非赋值语句，`x = x + 1` 定义了一个无限递归、永不收敛的死循环（称为 bottom / ⊥）。',
        wrongCode: 'let x = 5; x = x + 1 in x   -- 错误思维：试图覆写 x',
        rightCode: 'let x = 5; y = x + 1 in y   -- 正确思维：为新值赋予新绑定名',
      },
      code: {
        id: 'ch01-pure-pipeline',
        title: '纯函数与等式代换体验',
        description: '观察纯函数如何在不修改原始列表的前提下完成筛选、映射与聚合。',
        code: 'let nums = [1..10]\n    evens = filter even nums\n    squares = map (\\x -> x * x) evens\nin (nums, squares, sum squares)',
        expectedOutput: '([1,2,3,4,5,6,7,8,9,10],[4,16,36,64,100],220)',
      },
    },
    {
      id: 'ch01-lazy-evaluation',
      heading: '二、惰性求值（Lazy Evaluation）与按需计算',
      lead: '除非结果真正被需要，否则 Haskell 绝不提前计算任何表达式——这一特性彻底改变了我们组织数据结构与算法的方式。',
      content: [
        '绝大多数主流语言采用严格求值（Strict / Eager Evaluation）：当你调用 `f (1 + 2)` 时，运行时会先把 `1 + 2` 算成 `3`，再把 `3` 传给 `f`。哪怕函数 `f` 根本没用到这个参数，计算也已经发生了。',
        'Haskell 默认采用惰性求值（严格来说是按需调用 Call-by-Need）。当你写下 `xs = [1..]` 时，Haskell 并不是疯狂地向内存塞入无穷多个整数直到内存耗尽，而是只在堆上放下一张轻巧的“承诺票据”——称为 **Thunk**（挂起的未求值计算）。它向你保证：“等你真要看第一个元素时，我再把 `1` 算出来，顺便留下生产 `[2..]` 的下一张票据。”',
        '这种按需拉取（Demand-driven）模型带来了惊人的表现力。首先，你可以像写普通列表一样定义无限数据结构：全体自然数 `[1..]`、无限斐波那契数列、甚至一棵无限深的游戏博弈树，然后把“如何生成数据”和“消费多少数据（如 `take 10`）”彻底解耦。',
        '其次，惰性求值让多步列表转换能够以“流水线”形式逐元素推进，而不是每一步都分配一整份庞大的中间数组。当你写 `take 5 (map (*2) [1..])` 时，`take 5` 向 `map` 要 1 个元素，`map` 向 `[1..]` 要 1 个元素，算出 `2` 就立刻交付——整个过程只触碰了源列表的前 5 项，后面的无穷多个数连算都没算过。下方的等式归约步进器将把 Thunk 的创建、WHNF 强制求值与按需共享逐步展开，点击单步推进亲自体验！',
      ],
      embedReduction: 'lazy-sharing',
      derivation: {
        title: '按需归约：`take 3 (map (*10) [1..])` 的真实求值轨迹',
        steps: [
          {
            expression: 'take 3 (map (*10) [1..])',
            note: '需求从最外层 take 3 发起：它想知道列表是否为空，并需要第 1 个元素',
          },
          {
            expression: '(1 * 10) : take 2 (map (*10) [2..])',
            note: '[1..] 仅吐出头部 1 与新的 Thunk [2..]；map 立刻产出第一个元素 10',
          },
          {
            expression: '10 : 20 : take 1 (map (*10) [3..])',
            note: '继续拉取第 2 个元素，[3..] 仍以挂起 Thunk 存在，尚未展开',
          },
          {
            expression: '10 : 20 : 30 : take 0 (map (*10) [4..])',
            note: '拉取第 3 个元素后计数归零',
          },
          {
            expression: '[10, 20, 30]',
            note: 'take 0 _ = [] 直接丢弃剩余 Thunk，[4..] 永远不会被求值！',
          },
        ],
      },
      keyPoints: [
        'Thunk 是挂起在堆上的“计算承诺”，仅在外部需要观察值（进入 WHNF 弱头范式）时才被强迫求值，且结果会被就地缓存避免重复计算。',
        '惰性求值允许无限列表、无限树以及自定义控制流（甚至像 `if` 或短路逻辑 `&&` 那样延迟分支求值）。',
        '惰性并非全无代价：若在长列表累加中不断嵌套未求值的 Thunk（例如不慎使用惰性 `foldl`），可能造成内存暴涨的“空间泄漏”（第 6 章将结合 `foldl\'` 详解）。',
      ],
      pitfall: {
        title: '直觉陷阱：无限列表一旦缺少消费上限就会永不终止',
        body: '定义 `let ones = repeat 1` 本身是瞬间完成的 O(1) 操作，但如果你直接让 GHCi 打印整个 `ones` 或对它调用 `length ones` / `last ones`，由于消费者索要全部元素，求值就会无限进行下去。',
        wrongCode: 'length [1..]          -- 试图遍历无限列表直到终点，永远无法返回',
        rightCode: 'take 8 (repeat 1)     -- 用有限消费者按需截取前 8 项',
      },
      code: {
        id: 'ch01-lazy-infinite',
        title: '消费无限流：前 10 个能被 7 整除的平方数',
        description: '对无限列表 [1..] 先映射平方、再按条件过滤，最后仅拉取前 10 项。',
        code: 'take 10 [x * x | x <- [1..], mod (x * x) 7 == 0]',
        expectedOutput: '[49,196,441,784,1225,1764,2401,3136,3969,4900]',
      },
      extraCodes: [
        {
          id: 'ch01-lazy-shortcircuit',
          title: '惰性短路：未被使用的危险计算不会触发错误',
          description: 'const 42 只返回第一个参数，第二个参数中的除零表达式从未被求值。',
          code: 'const 42 (div 1 0)',
          typeQuery: 'const',
          expectedOutput: '42',
        },
      ],
    },
    {
      id: 'ch01-static-types',
      heading: '三、静态强类型与 Hindley-Milner 类型推导',
      lead: '你既享有编译器在运行前排除整类逻辑错误的严密防护，又不必像早期 Java 那样把冗长的类型名抄写十遍。',
      content: [
        '提到“静态类型”，不少人脑海里会浮现出繁琐的样板代码：给每个局部变量都标上长长的泛型声明，写起来束手束脚。但 Haskell 的静态类型系统恰恰相反——它建立在经典的 Hindley-Milner 类型推导算法之上，能在你完全不写类型标注的情况下，自动推导出整个程序最一般、最精确的类型。',
        '例如，当你写 `a = 5 + 4`，GHC 无需你声明 `int a`，就能自动知道 `a` 是一个数值类型；当你写 `double x = x + x`，GHC 甚至能推导出它不仅适用于 `Int`，还适用于 `Double`、`Integer` 等任何实现了加法能力（`Num` 类型类）的类型。',
        '同时，Haskell 是极其“诚实”的强类型语言：它拒绝危险的隐式类型转换。在 JavaScript 中 `"5" + 3` 会悄悄产出 `"53"`，而 `"5" - 3` 又变成 `2`；在 Haskell 中，把字符串和整数相加会直接被编译器拦在门外，绝不允许这种模棱两可的隐患潜伏到线上生产环境。',
        '更妙的是，随着你在本书中不断深入，你会发现 Haskell 的类型系统不仅是“抓虫工具”，更是“设计语言”：在写一行实现代码之前，先写出函数的类型签名，往往就已经理清了一半的架构逻辑。这也是为什么 Haskell 社区常说：“一旦通过了类型检查，程序十有八九第一次运行就对了。”',
      ],
      imperativeContrast: {
        title: '类型诚实度：隐式强制转换 vs 编译期拒绝',
        imperativeLabel: 'JavaScript / 弱动态类型',
        imperative: `"5" + 3       // "53"  （悄悄把数字转成字符串拼接）
"5" - 3       // 2     （又悄悄把字符串转成数字相减）
[] + {}       // "[object Object]"`,
        haskell: `-- Haskell：编译期立刻报错，必须显式表明意图
show 5 ++ show 3   -- "53"（明确要字符串拼接）
(5 :: Int) + 3     -- 8   （明确要数值相加）`,
        insight:
          '拒绝隐式转换看似严格，实则把无数难以察觉的运行时怪象消灭在敲下回车的那一刻。',
      },
      keyPoints: [
        '静态类型：所有表达式的类型在编译期确定，不存在“线上跑了三天才报字符串不能减数字”的尴尬。',
        '类型推导：GHC 自动推导最通用的多态类型，但为顶层函数手写类型签名被视为极佳的文档与自检习惯。',
        '在 GHCi 中随时可用 `:t <表达式>` 询问编译器它推导出的精确类型。',
      ],
      code: {
        id: 'ch01-type-inference',
        title: '用 :t 观察 Hindley-Milner 类型推导',
        description: '查询 Prelude 常用高阶函数 map 的多态类型签名，感受类型变量 a 与 b 的普适性。',
        code: ':t map',
        typeQuery: 'map',
        expectedOutput: 'map :: (a -> b) -> [a] -> [b]',
      },
    },
    {
      id: 'ch01-thinking-in-pipelines',
      heading: '四、为什么学 Haskell：从数据管道思考世界',
      lead: '即便你日常工作写的是 TypeScript、Rust、Go 或 Python，Haskell 赋予你的函数式思维也会永久提升你的代码审美与抽象能力。',
      content: [
        'Miran Lipovača 在《Haskell 趣学指南》开篇便坦言，初学 Haskell 时大脑会经历一段奇妙的“重新布线”期。没有 `for` 循环，没有 `i++`，没有 `null` 空指针，甚至不能随意给变量重新赋值——起初你可能会觉得绑手绑脚，但很快就会惊叹于原来复杂逻辑可以如此简洁而笃定。',
        '在命令式思维里，我们习惯把问题想成“一步步指挥机器人搬运内存里的箱子”；而在 Haskell 的数据管道思维里，我们把问题拆解成一连串细小、正交、可验证的纯变换：先过滤无效数据，再映射到目标结构，最后折叠归约为结果。每一个零件都只有几行，可以单独测试，也能像乐高积木一样通过函数组合 `(.)` 拼装成宏大的系统。',
        '更深远的影响在于现代编程语言生态本身：Rust 的 `Option`/`Result` 与 Trait、TypeScript 的代数判别联合类型、Swift/Kotlin 的不可变集合与高阶链式操作、React 的纯组件与单向数据流，背后都清晰地闪烁着 Haskell 与 ML 家族的思想火光。掌握 Haskell，等于直抵这些现代范式的源头活水。',
      ],
      keyPoints: [
        '把问题分解为“不可变数据 + 小而纯的变换函数 + 声明式组合”。',
        '学会阅读类型签名：在 Haskell 中，函数的类型往往比一页注释更能精准传达它的职责。',
        '不要急于用命令式套路硬套 Haskell，放空成见，跟着接下来几章的 GHCi 实验亲手建立直觉。',
      ],
      code: {
        id: 'ch01-pipeline-demo',
        title: '小零件拼装数据管道',
        description: '用 filter、map、reverse 与 sum 串联起一段零变量突变的数据处理链。',
        code: 'let wordsLen = map length ["Haskell", "is", "pure", "and", "lazy"]\nin (wordsLen, filter (> 3) wordsLen, sum wordsLen)',
        expectedOutput: '([7,2,4,3,4],[7,4,4],20)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '把 `=` 当作命令式赋值',
      detail: '在 Haskell 中 `=` 代表不可变的定义（等式），同一作用域不能覆写同名变量；递归定义如 `x = x + 1` 会导致无限循环而非自增。',
    },
    {
      title: '忘记为无限列表提供有限消费者',
      detail: '惰性求值让 `[1..]` 可以安全定义，但最终仍需借助 `take`、索引或短路逻辑限定消费范围，否则打印或全量聚合会永不终止。',
    },
    {
      title: '期待语言自动做字符串与数字的隐式转换',
      detail: 'Haskell 是强类型语言，数值与文本间必须显式调用 `show`、`read` 或 `fromIntegral` 等转换函数。',
    },
  ],
  quizzes: [
    {
      id: 'ch01-q1',
      question: '关于“引用透明性（Referential Transparency）”，以下哪一项描述最准确？',
      options: [
        '所有变量都必须以指针引用方式传递以节省内存',
        '相同输入调用同一纯函数永远产生相同输出，且表达式可与其求值结果自由等价替换',
        '函数可以直接修改调用者作用域中的外部引用变量',
        '编译器会自动把所有字符串转换成数字以便比较',
      ],
      correctIndex: 1,
      hint: '回想代数方程中“如果 y = f(x)，则任何地方的 f(x) 都可替换成 y”。',
      explanation:
        '引用透明性是纯函数式编程的核心性质：因为没有隐藏副作用或可变状态依赖，任何表达式都能安全替换为其求值结果而不改变程序行为。',
    },
    {
      id: 'ch01-q2',
      question: '在 Haskell 中求值 `take 4 [10, 20..]` 为什么不会导致内存溢出或死循环？',
      options: [
        'GHC 会自动把无限列表截断为长度 1000 的数组',
        '因为 Haskell 采用惰性求值，仅在 take 4 按需索取时展开前 4 个 Thunk，后续元素从未被计算',
        '因为 `..` 运算符在遇到大数时会自动停止',
        '因为 `take` 函数在底层启动了多线程强制中断计算',
      ],
      correctIndex: 1,
      hint: '思考 Thunk 的按需拉取（Call-by-Need）机制。',
      explanation:
        '在惰性求值下，`[10, 20..]` 是一个按需生成元素的 Thunk 流。`take 4` 只拉取 4 次后就返回 `[]`，剩余无限部分彻底不会被求值。',
      codeCheck: 'take 4 [10, 20..]',
    },
    {
      id: 'ch01-q3',
      question: '为什么在 Haskell 中执行 `const "ok" (div 1 0)` 会返回 `"ok"` 而不会触发除零异常？',
      options: [
        'Haskell 把除以 0 定义为返回 0',
        '因为字符串优先级高于算术运算',
        'const 忽略第二个参数，惰性求值下未被需要的 (div 1 0) 从未被求值',
        'GHCi 自动捕获并静默忽略了所有运行时异常',
      ],
      correctIndex: 2,
      hint: '查看 `const x y = x` 的定义，它用到 `y` 了吗？',
      explanation:
        '在严格求值语言里，实参会在进入函数前先算完，因而 `div 1 0` 立刻崩掉；在 Haskell 中参数按需传入，`const` 从不检查第二个参数，因此 `div 1 0` 保持未求值状态。',
      codeCheck: 'const "ok" (div 1 0)',
    },
  ],
  exercises: [
    {
      prompt: '使用无限列表 `[1..]` 与列表过滤，求出前 8 个同时能被 3 和 5 整除的正整数。',
      hint: '用 `take 8` 限制消费数量，并在列表推导或 `filter` 中检查 `mod x 15 == 0`。',
      solution: 'take 8 [x | x <- [1..], mod x 3 == 0 && mod x 5 == 0]',
      ghciCode: 'take 8 [x | x <- [1..], mod x 3 == 0 && mod x 5 == 0]',
    },
    {
      prompt: '编写一个纯函数管道：对列表 `[1..12]` 先筛选奇数，再将每个数乘以 3，最后求和。',
      hint: '组合使用 `sum`、`map (*3)` 与 `filter odd`。',
      solution: 'sum (map (*3) (filter odd [1..12]))',
      ghciCode: 'sum (map (*3) (filter odd [1..12]))',
    },
    {
      prompt: '在 GHCi 中利用 `:t` 查看 `filter` 的推导类型，并思考为什么它接受的是 `(a -> Bool)` 而不是 `(Int -> Bool)`。',
      hint: '在命令行输入 `:t filter`，观察其中的类型变量 `a`。',
      solution: ':t filter   -- filter :: (a -> Bool) -> [a] -> [a]，参数多态使其适用于任意元素类型',
      ghciCode: ':t filter',
    },
  ],
};
