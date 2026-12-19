import type { Chapter } from '../../types/haskell';

export const ch01: Chapter = {
  id: 1,
  slug: 'intro-to-haskell',
  partNumber: '第 01 章',
  lyahTitle: 'Introduction',
  title: '走近 Haskell：纯函数、惰性与类型思维',
  subtitle: '从纯函数与引用透明性、按需惰性求值到静态类型推导，建立无隐式状态的编程直觉',
  stage: 'foundations',
  stageLabel: '第一阶段 · 纯函数基石',
  difficulty: '入门',
  readingMinutes: 14,
  summary:
    '习惯了命令式循环与可变状态后，初学者往往困惑于“不能修改变量、没有 for 循环该如何写程序”。学完本章后，你能用引用透明性化简纯表达式、区分按需惰性求值与严格求值的差异，并读懂 GHCi 自动推导出的基础类型签名。',
  epigraph: {
    quote: '在命令式语言里，你告诉计算机该做什么；而在函数式语言里，你告诉计算机事物“是什么”。',
    source: 'Miran Lipovača, Learn You a Haskell for Great Good!',
  },
  learningGoals: [
    '理解“纯函数式编程”与引用透明性（Referential Transparency）如何消除隐蔽状态与副作用 bug',
    '掌握惰性求值与 Thunk（挂起计算）的按需拉取机制，学会用有限消费者安全处理无限数据流',
    '体会静态强类型与 Hindley-Milner 自动类型推导如何在编译期捕获逻辑错误',
    '开始习惯用不可变数据的“变换管道”而非原地循环突变来建模问题',
  ],
  relatedReduction: 'lazy-sharing',
  hackageRefs: ['prelude-map', 'prelude-filter', 'prelude-compose'],
  sections: [
    {
      id: 'ch01-pure-functional',
      heading: '一、什么是纯函数式编程与引用透明性',
      lead: '在 Haskell 中，函数不是“顺带改写全局状态的指令序列”，而是从输入到输出的确定映射。',
      content: [
        '大多数程序员最早接触的都是命令式语言（如 C、Java、Python、JavaScript）。在命令式编程中，程序的核心是“状态（State）与指令序列”：你声明一个变量 `total = 0`，写一个 `for` 循环，一轮又一轮地把 `total` 覆盖成新值，中途可能还顺便打印日志、修改外部数组或发起网络请求。这种方式贴近冯·诺依曼计算机的硬件直觉，但随着系统变大，任何一处函数调用都可能悄悄篡改你看不见的共享状态，调试成本随之攀升。',
        'Haskell 选择了另一条道路——纯函数式编程（Purely Functional Programming）。在 Haskell 中，你不再描述“第一步改写 A，第二步覆写 B”，而是直接陈述“结果是什么”。比如，列表之和就是“空列表为 0，非空列表等于首元素加上剩余列表之和”。一旦某个名字绑定到一个值，它就不可变（Immutable）：`x = 5` 不是把 5 塞进名为 `x` 的内存盒子等待日后覆盖，而是声明了一条恒成立的等式。',
        '由此诞生了函数式编程的核心性质——引用透明性（Referential Transparency）。如果一个函数用完全相同的参数调用两次，语言语义保证它永远返回相同的结果，不会因为“当前时间不同”或者“另一个线程修改了全局变量”而改变行为。这意味着你可以像做代数化简一样，在任何表达式中放心地把函数调用替换成它的返回值，而程序含义保持不变。',
        '那么程序总得读写文件、操作终端、连接网络吧？Haskell 并非拒绝副作用，而是把纯逻辑与副作用严格隔离在类型系统层面：任何涉及真实世界交互的操作都会被显式标记在 `IO` 类型中（第 9 章深入展开）。这样一来，绝大多数业务逻辑都停留在可预测、可并行、易于单元测试的“纯函数安全区”里。',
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
          '命令式代码把“筛选、变换、累加”三件事揉进同一个循环与可变累加器中；Haskell 将每一步拆成独立、可复用的纯函数组合，既无循环越界风险，也支持等式推理。',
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
            note: '安全提取公共子表达式（CSE），不必担心少执行一次隐蔽副作用',
          },
          {
            expression: 'let y = 25 in y + y',
            note: '用纯计算结果 25 等价替换 square 5',
          },
          {
            expression: '50',
            note: '像化简高中代数题一样得出最终答案',
          },
        ],
      },
      keyPoints: [
        '纯函数只依赖输入参数决定输出，不修改外部状态，也不发起隐式 I/O。',
        '不可变性让“值”真正成为值，并发读取天然免锁、无数据竞争。',
        '引用透明性使编译器能够安全执行重排、融合、缓存等优化，也让程序员能靠“代换”手工验证代码正确性。',
      ],
      pitfall: {
        title: '直觉陷阱：在 Haskell 里写 `x = x + 1` 不是自增',
        body: '在 C/Python 中 `x = x + 1` 表示把变量 `x` 加 1 后写回内存；在 Haskell 中 `=` 是等式定义而非赋值语句。写 `let x = x + 1 in x` 会定义一个永不收敛的无限递归（称为 bottom / ⊥），求值时会卡死或触发 `<<loop>>` / 栈溢出；而在同一 `let` 块中重复定义同名 `x` 则会触发编译错误 `Multiple declarations of \'x\'`。',
        wrongCode: 'let x = 5; x = x + 1 in x   -- 编译报错：Multiple declarations of \'x\'（若单独写 let x = x + 1 in x 则无限循环）',
        rightCode: 'let x = 5; y = x + 1 in y   -- 6：为新值赋予新的绑定名',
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
      lead: '为什么 `[1..]` 不会撑爆内存？在按需计算模型下，只有在结果真正被观察时，表达式才会被展开。',
      content: [
        '绝大多数主流语言采用严格求值（Strict / Eager Evaluation）：当你调用 `f (1 + 2)` 时，运行时会先把 `1 + 2` 算成 `3`，再把 `3` 传给 `f`。哪怕函数 `f` 根本没用到这个参数，计算也已经发生了。',
        'Haskell 默认采用惰性求值（准确来说是按需调用 Call-by-Need）。当你写下 `xs = [1..]` 时，Haskell 并不是向内存塞入无穷多个整数，而是只在堆上放下一张轻巧的“承诺票据”——称为 **Thunk**（挂起的未求值计算）。它记录的含义是：“等你真要看第一个元素时，我再把 `1` 算出来，顺便留下生产 `[2..]` 的下一张票据。”',
        '这种按需拉取（Demand-driven）模型带来两项直接好处。首先，你可以像写普通列表一样定义无限数据结构：全体自然数 `[1..]`、无限斐波那契数列、甚至一棵无限深的游戏博弈树，然后把“如何生成数据”和“消费多少数据（如 `take 10`）”解耦开来。',
        '其次，惰性求值让多步列表转换能够以流水线形式逐元素推进，而不必每一步都分配一整份庞大的中间数组。当你写 `take 5 (map (*2) [1..])` 时，`take 5` 向 `map` 要 1 个元素，`map` 向 `[1..]` 要 1 个元素，算出 `2` 就立刻交付——整个过程只触碰了源列表的前 5 项，后面的无穷多个数从未计算。下方的等式归约步进器会把 Thunk 的创建、WHNF 强制求值与按需共享逐步展开，可以点击单步推进观察这一过程。',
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
            note: 'take 0 _ = [] 直接丢弃剩余 Thunk，[4..] 永远不会被求值。',
          },
        ],
      },
      keyPoints: [
        'Thunk 是挂起在堆上的计算承诺，仅在外部需要观察值（进入 WHNF 弱头范式）时才被强制求值，且结果会被就地缓存避免重复计算。',
        '惰性求值允许无限列表、无限树以及自定义控制流（如延迟分支求值与短路逻辑）。',
        '惰性并非全无代价：若在长列表累加中不断嵌套未求值的 Thunk（例如不慎使用惰性 `foldl`），可能造成内存暴涨的“空间泄漏”（第 6 章将结合 `foldl\'` 详解）。',
      ],
      pitfall: {
        title: '直觉陷阱：无限列表一旦缺少有限消费者就会永不终止',
        body: '定义 `let ones = repeat 1` 本身是 O(1) 操作，但如果你直接打印整个 `ones`，或对它调用需要遍历到末尾的函数（如 `length [1..]`、`last [1..]`），消费者会持续强制展开下一个 Thunk，程序将一直运行不返回，直到超时或耗尽内存。',
        wrongCode: 'length [1..]          -- 试图遍历无限列表直到终点，永不终止',
        rightCode: 'take 8 (repeat 1)     -- [1,1,1,1,1,1,1,1]：用有限消费者截取前 8 项',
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
      lead: '如何在不写满屏类型样板的前提下，让编译器在运行前拦住类型不匹配的错误？',
      content: [
        '提到“静态类型”，不少人会联想到繁琐的样板代码：给每个局部变量都标上长长的泛型声明。Haskell 的静态类型系统则建立在 Hindley-Milner 类型推导算法之上，能在不写类型标注的情况下，自动推导出整个程序最一般、最精确的类型。',
        '例如，当你写 `a = 5 + 4`，GHC 无需你声明 `int a`，就能自动知道 `a` 是一个数值类型；当你写 `double x = x + x`，GHC 还能推导出它不仅适用于 `Int`，也适用于 `Double`、`Integer` 等任何实现了加法能力（`Num` 类型类）的类型。',
        '同时，Haskell 是严格的强类型语言：它拒绝隐式类型转换。在 JavaScript 中 `"5" + 3` 会悄悄产出 `"53"`，而 `"5" - 3` 又变成 `2`；在 Haskell 中，把字符串和整数相加会直接在编译期报错，不让这类模棱两可的行为进入运行时。',
        '进一步说，随着你在本书中逐步深入，会发现 Haskell 的类型系统不仅是检错工具，也是设计工具：在写实现代码之前，先写出函数的类型签名，往往就已经理清了一半的接口边界与数据流向。',
      ],
      imperativeContrast: {
        title: '类型严格性：隐式强制转换 vs 编译期拒绝',
        imperativeLabel: 'JavaScript / 弱动态类型',
        imperative: `"5" + 3       // "53"  （悄悄把数字转成字符串拼接）
"5" - 3       // 2     （又悄悄把字符串转成数字相减）
[] + {}       // "[object Object]"`,
        haskell: `-- Haskell：编译期立刻报错，必须显式表明意图
show 5 ++ show 3   -- "53"（明确要字符串拼接）
(5 :: Int) + 3     -- 8   （明确要数值相加）`,
        insight:
          '拒绝隐式转换看似严格，实则把难以察觉的运行时怪象消灭在编译阶段。',
      },
      keyPoints: [
        '静态类型：所有表达式的类型在编译期确定，避免线上运行时才暴露出类型不匹配。',
        '类型推导：GHC 自动推导最通用的多态类型，但为顶层函数手写类型签名是良好的文档与自检习惯。',
        '在 GHCi 中随时可用 `:t <表达式>` 询问编译器它推导出的精确类型。',
      ],
      pitfall: {
        title: '直觉陷阱：期待字符串与数字能用 `+` 自动拼接',
        body: 'Haskell 不会把数字隐式转成字符串，也不会把字符串隐式解析成数字。执行 `"5" + 3` 会直接触发编译错误 `No instance for (Num String) arising from a use of \'+\'`。请显式用 `show` 转文本后拼接，或用 `read` 解析后再相加。',
        wrongCode: '"5" + 3             -- 编译错误：No instance for (Num String)',
        rightCode: 'show 5 ++ show 3    -- "53"\n(read "5" :: Int) + 3 -- 8',
      },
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
      heading: '四、为什么学 Haskell：用数据变换管道拆解问题',
      lead: '即便日常开发使用 TypeScript、Rust、Go 或 Python，纯变换与不可变数据的拆解方式依然直接适用。',
      content: [
        'Miran Lipovača 在《Haskell 趣学指南》开篇提到，初学 Haskell 时大脑会经历一段“重新布线”的适应期。没有 `for` 循环，没有 `i++`，没有 `null` 空指针，也不能给变量重新赋值——起初可能会觉得不顺手，但一旦习惯按数据流思考，很多复杂控制流会自然简化。',
        '在命令式思维里，我们习惯把问题想成“一步步修改内存里的状态”；而在 Haskell 的数据管道思维里，我们把问题拆解成一连串小而独立、可单独验证的纯变换：先过滤无效数据，再映射到目标结构，最后折叠归约为结果。每个零件只有几行，既方便测试，也能通过函数组合 `(.)` 拼装成更大的程序。',
        '这种思路已经广泛融入现代编程语言生态：Rust 的 `Option`/`Result` 与 Trait、TypeScript 的判别联合类型、Swift/Kotlin 的不可变集合与高阶链式操作、React 的纯组件与单向数据流，背后都能看到 Haskell 与 ML 家族的设计脉络。学习 Haskell，能帮助你从根源理解这些特性。',
      ],
      keyPoints: [
        '把问题分解为“不可变数据 + 小而纯的变换函数 + 声明式组合”。',
        '学会阅读类型签名：在 Haskell 中，函数的类型往往比大段注释更能准确传达它的职责。',
        '不要急于用命令式套路硬套 Haskell，跟着后续章节的 GHCi 实验逐步建立直觉。',
      ],
      code: {
        id: 'ch01-pipeline-demo',
        title: '小零件拼装数据管道',
        description: '用 filter、map、reverse 与 sum 串联起一段零变量突变的数据处理链。',
        code: 'let wordsLen = map length ["Haskell", "is", "pure", "and", "lazy"]\nin (wordsLen, filter (> 3) wordsLen, sum wordsLen)',
        displayCode: `let wordsLen = map length ["Haskell", "is", "pure", "and", "lazy"]
in ( wordsLen
   , filter (> 3) wordsLen
   , sum wordsLen
   )`,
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
  takeaways: [
    '你能解释引用透明性的含义，并用等式代换手工化简纯表达式，而不必担心隐式副作用。',
    '你能说明 `take 3 (map (*10) [1..])` 与 `const 42 (div 1 0)` 为何在惰性求值下正常终止，而 `length [1..]` 不会。',
    '你理解为什么 Haskell 拒绝 `"5" + 3` 这类隐式转换，并会在 GHCi 中用 `:t` 查看自动推导出的类型签名。',
    '你能把简单的筛选—映射—聚合循环改写为无可变状态的纯函数数据管道。',
  ],
  nextChapterPreview:
    '建立纯函数与惰性求值的直觉后，下一章我们将直接进入 GHCi，动手编写首批函数并掌握列表、区间、列表推导与元组的操作规则。',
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
        '在惰性求值下，`[10, 20..]` 是一个按需生成元素的 Thunk 流。`take 4` 只拉取 4 次后就返回 `[]`，剩余无限部分完全不会被求值。',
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
