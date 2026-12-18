import type { Chapter } from '../types/haskell';

/**
 * Complete 14-chapter curriculum structured after
 * "Learn You a Haskell for Great Good!" (《Haskell 趣学指南》)
 * and aligned with modern GHC 9.x (base 4.18–4.20+) Hackage signatures.
 */
export const chapters: Chapter[] = [
  // =========================================================================
  // 第一阶段：纯函数思维启蒙 (Chapters 1 - 3)
  // =========================================================================
  {
    id: 1,
    slug: 'introduction',
    title: '第一章：简介',
    subtitle: '纯函数式、惰性求值与静态强类型推导',
    stage: 'foundations',
    stageLabel: '第一阶段：纯函数思维启蒙',
    difficulty: '入门',
    summary:
      '从指令式编程切换至声明式纯函数思维：理解引用透明、按需惰性求值，以及 Hindley-Milner 静态强类型系统如何在编译期消除一整类缺陷。',
    learningGoals: [
      '理解纯函数（Pure Function）与引用透明（Referential Transparency）的数学含义',
      '认识惰性求值（Lazy Evaluation）如何让无限数据结构成为日常抽象',
      '区分静态类型检查与全局类型推导（Type Inference）的协作方式',
    ],
    hackageRefs: ['prelude-map', 'prelude-filter'],
    sections: [
      {
        heading: '纯函数式编程与引用透明',
        content: [
          '在指令式语言中，程序由一连串修改可变状态的步骤组成；而在 Haskell 中，程序更像一组数学定义——你描述“结果是什么”，而不是“一步步修改哪个内存槽”。',
          '纯函数具备两条核心约束：相同输入永远产生相同输出，且求值过程不产生隐藏副作用（如修改全局变量或隐式读写磁盘）。这种性质称为引用透明，使编译器与人类都能用等式替换（Equational Reasoning）安全地推导和重构代码。',
        ],
        keyPoints: [
          '无隐藏可变状态：函数类型签名直接暴露其依赖与效应',
          '引用透明允许任意子表达式与其求值结果自由互换',
          '隔离副作用（通过 IO 类型）而非消灭副作用',
        ],
        code: {
          id: 'ch1-pure-expr',
          title: '声明式纯表达式组合',
          description: '用纯函数筛选并平方前 5 个偶数，无需循环计数器与可变数组。',
          code: 'take 5 (map (^2) (filter even [1..]))',
          typeQuery: 'map (^2)',
          expectedOutput: '[4,16,36,64,100]',
        },
      },
      {
        heading: '惰性求值（非严格语义）',
        content: [
          'Haskell 默认采用惰性求值：表达式在被真正需要输出或用于分支判断之前，不会被急切计算，而是以名为 Thunk 的延迟计算节点暂存。',
          '得益于惰性求值，你可以直接构造无限列表 [1..]，并将其与筛选、映射管道组合。消费端 take 5 只会驱动上游生产恰好满足需求的最小元素集合。',
        ],
        keyPoints: [
          '按需驱动（Call-by-Need）：同一绑定最多求值一次并共享结果',
          '将数据生成与消费终止条件彻底解耦，提升模块化能力',
        ],
        pitfall:
          '惰性并不总是免费：如果像 foldl 那样反复累积未求值的计算链而未及时强制求值，会在堆内存中形成深层 Thunk 堆积（空间泄漏）。第六章的 Fold 实验室将深入剖析这一现象。',
        code: {
          id: 'ch1-lazy-const',
          title: '跳过未使用的危险计算',
          description: 'const 只返回第一个参数，第二个参数中的除零表达式从未被求值。',
          code: 'const 42 (1 `div` 0)',
          typeQuery: 'const',
          expectedOutput: '42',
        },
      },
      {
        heading: '静态强类型与类型推导',
        content: [
          'Haskell 拥有严格的静态类型系统，拒绝一切隐式类型转换（例如不会自动把整数与字符串拼接）。所有类型不匹配都在编译期被拦截，而非留到线上崩溃。',
          '与此同时，基于 Hindley-Milner 算法的类型推导让代码保持简洁：即便省略大部分局部类型标注，GHC 也能推导出最通用的多态类型；但在顶层函数编写显式签名仍是清晰表达设计意图的最佳实践。',
        ],
        keyPoints: [
          '编译期静态检查 + 零隐式强制转换',
          '全局类型推导自动计算出最通用多态签名',
        ],
      },
    ],
    exercises: [
      {
        prompt: '使用无限列表 [1..]、filter、map 和 take，求前 6 个能被 3 整除的正整数的立方。',
        hint: '先用 filter (\\x -> x `mod` 3 == 0) [1..] 筛选，再用 map (^3) 映射，最后 take 6。',
        solution: 'take 6 (map (^3) (filter (\\x -> x `mod` 3 == 0) [1..]))\n-- 结果: [27,216,729,1728,3375,5832]',
      },
      {
        prompt: '解释为什么 head (map (*10) [1..]) 能够瞬间终止并返回 10，而 length [1..] 永远不会结束。',
        hint: '观察 head 与 length 各自需要对列表脊柱（spine）强制求值到什么程度。',
        solution:
          'head 只需要匹配列表的第一个构造子 (x:_)，因此 [1..] 只展开首元素 1 并对其计算 1 * 10 = 10 即停止；length 必须遍历整条脊柱直到空列表 []，在无限列表上永远无法到达终点。',
      },
    ],
  },

  {
    id: 2,
    slug: 'starting-out',
    title: '第二章：从零开始',
    subtitle: 'GHCi 基础、列表、Range、列表推导式与元组',
    stage: 'foundations',
    stageLabel: '第一阶段：纯函数思维启蒙',
    difficulty: '入门',
    summary:
      '上手 GHCi 交互式环境与基础表达式语法，掌握 Haskell 最核心的内置复合结构——同构列表（List）、区间序列（Range）、列表推导式（List Comprehension）与异构元组（Tuple）。',
    learningGoals: [
      '掌握函数调用优先级、中缀转换（反引号）与前缀括号写法',
      '区分列表构造子 (:)（O(1) 头插）与拼接 (++)（O(n) 遍历左侧）的性能差异',
      '熟练编写带多重生成器与守卫条件的列表推导式，理解列表与元组的类型差异',
    ],
    hackageRefs: ['prelude-map', 'prelude-filter'],
    sections: [
      {
        heading: '函数调用、中缀形式与第一个函数',
        content: [
          '在 Haskell 中，函数应用不需要括号，只需用空格分隔函数名与参数，并且函数应用拥有最高优先级（例如 succ 9 + max 5 4 + 1 等价于 (succ 9) + (max 5 4) + 1）。',
          '任意双参普通函数用反引号包裹即可转为中缀形式（如 92 `div` 10）；反之，中缀运算符用圆括号包裹即可转为前缀函数（如 (+) 3 4）。此外，if ... then ... else ... 在 Haskell 中是表达式而非语句，因此 else 分支绝对不可省略。',
        ],
        keyPoints: [
          '函数应用优先级高于所有中缀算术与比较运算符',
          '负数字面量作为参数时需加括号，如 max 3 (-5)',
          'if-then-else 是必有返回值的表达式，两分支类型必须一致',
        ],
        code: {
          id: 'ch2-basic-fn',
          title: '首个自定义条件函数',
          description: '若数值不超过 100 则翻倍，否则保持原值；体验表达式式 if-then-else。',
          code: 'let doubleSmall x = if x > 100 then x else x * 2 in (doubleSmall 42, doubleSmall 120)',
          typeQuery: 'div',
          expectedOutput: '(84,120)',
        },
      },
      {
        heading: '列表（List）与区间（Range）',
        content: [
          '列表是同构（homogeneous）单向链表，所有元素必须具有相同类型。字符串 String 本质上就是字符列表 [Char] 的类型别名，因此所有列表函数都能直接操作字符串。',
          '用 (:) 在头部追加元素只需 O(1) 时间；而 (++) 必须遍历左侧完整列表以找到尾部，在大列表左端反复拼接会导致二次方性能退化。Range 语法 [1..10]、[2,4..20] 与无限区间 [1..] 则是枚举 Enum 类型的语法糖。',
        ],
        keyPoints: [
          '1 : 2 : 3 : [] 是 [1, 2, 3] 的底层构造形式',
          '常用操作：head / tail / init / last / null / length / take / drop / elem',
        ],
        pitfall:
          'head、tail、init、last 在空列表 [] 上会直接抛出运行时异常；同时避免在浮点数上使用步长区间（如 [0.1, 0.3 .. 1]），因为二进制浮点精度误差会产生意料之外的边界元素。',
        code: {
          id: 'ch2-list-range',
          title: '列表头插、拼接与 Range 步长',
          description: '对比 (:) 头插与 Range 生成，并用 take 截断周期无限列表。',
          code: "(0 : [1,2,3], [2,4..12], take 7 (cycle \"HA \"))",
          typeQuery: '(:)',
          expectedOutput: '([0,1,2,3],[2,4,6,8,10,12],"HA HA H")',
        },
      },
      {
        heading: '列表推导式与元组（Tuple）',
        content: [
          '列表推导式源自数学中的集合构建符号：例如 [x * 2 | x <- [1..10], x * 2 >= 12] 由输出表达式、生成器（<-）与可选过滤谓词组成。多个生成器会产生笛卡尔积组合。',
          '与列表不同，元组可以容纳不同类型的元素，但长度本身编码在类型之中——(Int, String) 与 (Int, String, Bool) 是完全不同的类型。常用 zip 将两个列表配对为二元组列表。',
        ],
        keyPoints: [
          '列表长度可变但元素同类型；元组元素可异构但长度固定于类型中',
          'zip 会自动按较短列表截断，因此可安全与无限列表 [1..] 配对编号',
        ],
        code: {
          id: 'ch2-pythagoras',
          title: '列表推导式求解周长为 24 的直角三角形',
          description: '用三元元组与守卫条件声明式筛选满足勾股定理且周长为 24 的整数边长。',
          code: '[(a,b,c) | c <- [1..10], b <- [1..c], a <- [1..b], a^2 + b^2 == c^2, a+b+c == 24]',
          typeQuery: 'zip',
          expectedOutput: '[(6,8,10)]',
        },
      },
    ],
    exercises: [
      {
        prompt: '写一个列表推导式，找出 1 到 50 之间所有能被 3 或 5 整除、但不能同时被 15 整除的整数。',
        hint: '在竖线右侧添加两个逗号分隔的过滤谓词，或使用 (||) 与 (/=)。',
        solution: '[x | x <- [1..50], x `mod` 3 == 0 || x `mod` 5 == 0, x `mod` 15 /= 0]',
      },
      {
        prompt: '使用 zip 与无限列表 [1..]，为列表 ["Functor", "Applicative", "Monad"] 自动添加从 1 开始的序号。',
        hint: 'zip [1..] 会按第二个有限列表的长度自动停止。',
        solution: 'zip [1..] ["Functor", "Applicative", "Monad"]\n-- 结果: [(1,"Functor"),(2,"Applicative"),(3,"Monad")]',
      },
    ],
  },

  {
    id: 3,
    slug: 'types-and-typeclasses',
    title: '第三章：Types 与 Typeclasses',
    subtitle: '静态类型签名、多态类型变量与核心 Typeclass 体系',
    stage: 'foundations',
    stageLabel: '第一阶段：纯函数思维启蒙',
    difficulty: '基础',
    summary:
      '系统理解 Haskell 的类型系统基石：阅读箭头签名、认识参数多态中的类型变量，并掌握 Eq、Ord、Show、Read、Enum、Bounded、Num、Integral、Floating 等核心 Typeclass 约束。',
    learningGoals: [
      '能使用 GHCi 的 :t 命令准确解读任意多态函数与运算符的类型签名',
      '理解类型类（Typeclass）与面向对象接口的本质区别：基于约束的临时多态（Ad-hoc Polymorphism）',
      '掌握数值类型类层次（Num / Integral / Fractional / Floating）及 fromIntegral 的显式转换用法',
    ],
    relatedLab: 'micro',
    hackageRefs: ['prelude-apply', 'prelude-compose', 'maybe-combinators'],
    sections: [
      {
        heading: '阅读类型签名与类型变量',
        content: [
          '在 Haskell 中，所有具体类型首字母必须大写（如 Int、Integer、Float、Double、Bool、Char、Ordering），而小写字母（如 a、b）表示类型变量（Type Variable），代表“任意类型”。',
          '包含类型变量的函数称为多态函数（Polymorphic Function）。例如 fst :: (a, b) -> a 表明它不关心二元组内具体装的是什么类型，只保证返回第一项的同类型值——类型本身就构成了强有力的行为契约。',
        ],
        keyPoints: [
          ':: 读作“具有类型”（has type of）',
          'Int 为机器字长有界整数，Integer 为任意精度大整数',
          '函数箭头 -> 天然右结合：a -> b -> c 等价于 a -> (b -> c)',
        ],
        code: {
          id: 'ch3-poly-types',
          title: '观察多态函数在具体类型上的实例化',
          description: '同一个 fst 与 head 函数可用于任意类型组合，由编译器自动统一类型变量。',
          code: '(fst ("Haskell", 9.10), head [True, False])',
          typeQuery: 'fst',
          expectedOutput: '("Haskell",True)',
        },
      },
      {
        heading: '核心 Typeclass：Eq、Ord、Show、Read、Enum、Bounded',
        content: [
          'Typeclass 定义了一组行为契约；类型签名中 => 左侧称为类约束（Class Constraint）。例如 (==) :: Eq a => a -> a -> Bool 表示只有实现了 Eq 实例的类型才能做相等比较。',
          'Ord 要求类型先满足 Eq，提供 compare :: Ord a => a -> a -> Ordering（返回 LT、EQ 或 GT）。Show 负责转为字符串，Read 负责从字符串解析回值；Enum 支持前驱/后继与区间生成，Bounded 规定 minBound 与 maxBound。',
        ],
        keyPoints: [
          '类约束位于 => 符号左侧，多个约束用元组形式书写，如 (Eq a, Show a) =>',
          'Read 解析孤立表达式时常需显式类型注解，例如 read "42" :: Int',
        ],
        pitfall:
          '如果直接执行 read "5" 而不给任何上下文提示，GHC 无法确定你想解析成 Int、Double 还是 Integer，从而报出 Ambiguous type variable 错误。使用显式标注 read "5" :: Int 或参与已知类型运算即可消除歧义。',
        code: {
          id: 'ch3-typeclasses',
          title: 'Ord 比较、Show 序列化与显式 Read 解析',
          description: '同时体验 compare 返回 Ordering 以及显式类型注解消除 Read 歧义。',
          code: '(compare 5 8, show [1,2,3], (read "42" :: Int) + 8)',
          typeQuery: 'compare',
          expectedOutput: '(LT,"[1,2,3]",50)',
        },
      },
      {
        heading: '数值类型类层次与 fromIntegral',
        content: [
          '数字字面量本身是多态的：在 GHCi 中查询 :t 20 会得到 Num a => a，意味着 20 可以按上下文充当 Int、Integer、Float 或 Double。',
          '但当整数专用函数（如 length 返回 Int）与浮点数（Double）混算时，Haskell 拒绝隐式转换。标准做法是用 fromIntegral :: (Integral a, Num b) => a -> b 将整数显式提升为更通用的 Num 类型。',
        ],
        keyPoints: [
          'Num 是所有数值类型的基础类；Integral 包含 Int 与 Integer；Floating 包含 Float 与 Double',
          '计算列表均值时务必用 fromIntegral (length xs) 作为浮点除法的分母',
        ],
        code: {
          id: 'ch3-fromintegral',
          title: '使用 fromIntegral 计算列表平均值',
          description: 'length 返回 Int，经 fromIntegral 转换后方可安全参与 (/) 浮点除法。',
          code: 'let xs = [10, 20, 35, 45] :: [Int] in fromIntegral (sum xs) / fromIntegral (length xs)',
          typeQuery: 'fromIntegral',
          expectedOutput: '27.5',
        },
      },
    ],
    exercises: [
      {
        prompt: '推测表达式 :t (==) 与 :t (>) 的类型签名，并说明为什么函数类型 (Int -> Int) 默认不是 Eq 的实例。',
        hint: '思考在有限时间内判断两个任意函数对所有输入是否产生相同输出是否可计算。',
        solution:
          '(==) :: Eq a => a -> a -> Bool；(>) :: Ord a => a -> a -> Bool。函数相等性在一般情况下等价于停机问题（不可判定），因此函数类型默认不实现 Eq。',
      },
      {
        prompt: '为什么 length [1,2,3] + 3.2 会触发类型错误？写出修复后的表达式。',
        hint: 'length 返回具体类型 Int，而 3.2 具有 Fractional 约束。',
        solution: 'fromIntegral (length [1,2,3]) + 3.2\n-- 结果: 6.2',
      },
    ],
  },

  // =========================================================================
  // 第二阶段：函数语法与高阶抽象 (Chapters 4 - 7)
  // =========================================================================
  {
    id: 4,
    slug: 'syntax-in-functions',
    title: '第四章：函数的语法',
    subtitle: '模式匹配、Guards、where、let 与 case 表达式',
    stage: 'functions-types',
    stageLabel: '第二阶段：函数语法与高阶抽象',
    difficulty: '基础',
    summary:
      '掌握 Haskell 极具表达力的函数定义语法：通过构造子模式匹配解构数据，用 Guards 编写清晰的多条件分支，区分 where 绑定与 let-in 表达式的作用域差异，并用 case 处理任意位置的结构分发。',
    learningGoals: [
      '熟练对字面量、元组、列表 (x:xs) 与 as-模式 (all@(x:xs)) 进行完备模式匹配',
      '掌握 Guards 守卫语句与 otherwise 兜底分支的写法',
      '清晰区分 where（跨越多个 Guard 共享）与 let ... in ...（本身就是表达式）的适用场景',
    ],
    hackageRefs: ['maybe-combinators', 'either-combinator'],
    sections: [
      {
        heading: '模式匹配（Pattern Matching）与 As-模式',
        content: [
          '模式匹配按自上而下的顺序检验输入数据的构造形状，并在匹配成功的瞬间将内部成分绑定到变量。例如匹配列表时，[] 对应空列表，(x:xs) 将首元素绑定为 x、剩余尾部绑定为 xs。',
          '当你想在解构数据的同时保留整体引用时，可以使用 As-模式（如 all@(x:xs)），避免重新构造 x:xs 带来的冗余表达。',
        ],
        keyPoints: [
          '始终将最具体的模式放在前面，将通配符 _ 或兜底变量模式放在最后',
          '使用 GHC 编译选项 -Wincomplete-patterns 可在编译期捕获遗漏分支',
        ],
        pitfall:
          '遗漏边界模式（如只写 (x:xs) 而忘记 []）会导致运行时 Non-exhaustive patterns 崩溃。永远为代数数据结构提供完备匹配。',
        code: {
          id: 'ch4-pattern-match',
          title: '元组与列表模式匹配',
          description: '通过模式匹配安全描述列表长度，并使用 As-模式读取首字符。',
          code: 'let describe xs = case xs of { [] -> "空列表"; [x] -> "单元素: " ++ show x; (x:y:_) -> "至少两个元素，前两项为 " ++ show (x, y) } in (describe ([] :: [Int]), describe [7], describe [1,2,3])',
          typeQuery: 'maybe',
          expectedOutput: '("空列表","单元素: 7","至少两个元素，前两项为 (1,2)")',
        },
      },
      {
        heading: 'Guards 守卫与 where 局部绑定',
        content: [
          '模式匹配检查数据的“形状”，而 Guards（以竖线 | 引导的布尔表达式）检查值的“属性”。最后一个分支通常写为 | otherwise（otherwise 就是 Prelude 中定义为 True 的常量）。',
          'where 子句写在函数体末尾，定义的局部辅助变量与函数可以跨越当前模式下的所有 Guards 共享，既避免重复计算，又让主逻辑从顶层意图读起。',
        ],
        keyPoints: [
          '模式匹配看结构形状，Guards 看布尔条件',
          'where 是语法绑定结构（非独立表达式），作用域覆盖同组所有 Guards',
        ],
        code: {
          id: 'ch4-guards-where',
          title: 'Guards 与 where 结合计算 BMI 分级',
          description: '在 where 中计算一次 bmi 并在所有守卫分支中复用。',
          code: 'let bmiTell w h | bmi <= 18.5 = "偏轻" | bmi <= 25.0 = "正常" | bmi <= 30.0 = "偏重" | otherwise = "过重" where bmi = w / h ^ 2 in bmiTell 68 1.75',
          typeQuery: 'otherwise',
          expectedOutput: '"正常"',
        },
      },
      {
        heading: 'let ... in ... 与 case ... of ... 表达式',
        content: [
          '与 where 不同，let <绑定> in <表达式> 本身就是一个合法的表达式，可以嵌入到元组、列表、算术式甚至列表推导式的任意位置，作用域仅限于对应的 in 子句内部。',
          '函数参数上的模式匹配本质上只是 case 表达式的语法糖。凡是需要在表达式中途对某个计算结果做结构分支时，case expr of ... 都能胜任。',
        ],
        keyPoints: [
          'let 绑定局部化强、可嵌套在任意表达式内部（包括列表推导式中，此时省略 in）',
          'case 表达式在分支对齐上遵循缩进布局规则，或用花括号分号显式分隔',
        ],
        code: {
          id: 'ch4-let-in',
          title: 'let 表达式与列表推导式内局部绑定',
          description: '在列表推导式中用 let 绑定计算圆面积，只保留大于 50 的项。',
          code: '[area | r <- [2, 4, 5, 6], let area = 3.14159 * r * r, area > 50]',
          typeQuery: 'either',
          expectedOutput: '[50.26544,78.53975,113.09724]',
        },
      },
    ],
    exercises: [
      {
        prompt: '写一个安全函数 safeHead :: [a] -> Maybe a，对空列表返回 Nothing，对非空列表返回 Just 首元素。',
        hint: '分别匹配 [] 与 (x:_) 两种构造子模式。',
        solution: 'safeHead :: [a] -> Maybe a\nsafeHead []    = Nothing\nsafeHead (x:_) = Just x',
      },
      {
        prompt: '使用 let 表达式计算圆柱体表面积（侧面积 2*pi*r*h + 两底面积 2*pi*r^2），并求 r=3, h=5 的结果。',
        hint: '在 let 中分别定义 sideArea 与 topArea，再在 in 中求和。',
        solution: 'let r = 3; h = 5; sideArea = 2 * pi * r * h; topArea = pi * r ^ 2 in sideArea + 2 * topArea',
      },
    ],
  },

  {
    id: 5,
    slug: 'recursion',
    title: '第五章：递回 (Recursion)',
    subtitle: '声明式归纳思维、基础列表递归与快速排序',
    stage: 'functions-types',
    stageLabel: '第二阶段：函数语法与高阶抽象',
    difficulty: '基础',
    summary:
      '在没有 while 与 for 循环的纯函数世界里，递归是表达重复计算的核心方式。通过边界条件（Edge Condition）与规模缩减归纳，优雅写出 maximum、take、reverse、zip 以及经典的声明式 QuickSort。',
    learningGoals: [
      '建立“边界条件 + 子问题归纳假设”的递归思考框架',
      '理解结构递归如何自然贴合列表构造子 [] 与 (x:xs)',
      '体会无边界递归（如 repeat）在惰性求值下的合法性与意义',
    ],
    hackageRefs: ['prelude-filter', 'foldable-foldr'],
    sections: [
      {
        heading: '递归思维：边界条件与归纳步骤',
        content: [
          '设计递归函数通常只需两步：首先确定不可再分的边界条件（例如空列表 []、单元素列表 [x] 或计数归零 0）；其次假设函数已经能正确处理更小规模的子问题，在此基础上组合当前元素。',
          '以求列表最大值为例：单元素 [x] 的最大值就是 x；而 (x:xs) 的最大值就是 x 与“xs 的最大值”二者中较大者。无需维护任何可变 maxSoFar 变量。',
        ],
        keyPoints: [
          '边界条件决定递归何时停止；规模缩减保证有限输入必能到达边界',
          '加法递归的常见单位元是 0，乘法是 1，列表拼接是 []',
        ],
        code: {
          id: 'ch5-max-rec',
          title: '递归定义 maximum 与 replicate',
          description: '按结构归纳求解列表最大值，并用守卫递归构造重复元素列表。',
          code: 'let myMax [x] = x; myMax (x:xs) = max x (myMax xs); myRep n x | n <= 0 = [] | otherwise = x : myRep (n - 1) x in (myMax [3,9,2,14,7], myRep 4 "λ")',
          typeQuery: 'replicate',
          expectedOutput: '(14,["λ","λ","λ","λ"])',
        },
      },
      {
        heading: '经典列表递归与无限核心递归',
        content: [
          'Prelude 中的 take、reverse、zip、elem 都可以用两三行结构递归清晰表达。值得注意的是，take 同时具备两个边界条件：计数 n <= 0 或输入列表为空 []，只要满足其一即立刻停止。',
          '对于 repeat x = x : repeat x 这样没有终止边界的定义，在严格语言中会立刻栈溢出，但在 Haskell 中它是完全合法的核心递归（Corecursion）：每一步都在构造子 (:) 保护下产出头部，供 take 按需消费。',
        ],
        keyPoints: [
          '多参数递归（如 take、zip）必须检查所有可能率先耗尽的边界',
          '被构造子 (:) 保护的无限递归称为守卫递归（Guarded Recursion），可在惰性求值下安全流式消费',
        ],
        pitfall:
          '朴素递归版 reverse (x:xs) = reverse xs ++ [x] 每次都在尾部做 (++)，时间复杂度高达 O(n^2)。实际工程中应使用累加器（或第六章的 foldl\' (flip (:)) []）降至 O(n)。',
        code: {
          id: 'ch5-zip-take',
          title: '双列表结构递归 zip 与惰性 repeat',
          description: '体验 take 从无限 repeat 流中安全截取有限片段。',
          code: 'take 5 (repeat 7)',
          typeQuery: 'take',
          expectedOutput: '[7,7,7,7,7]',
        },
      },
      {
        heading: '声明式快速排序（QuickSort）',
        content: [
          '《Haskell 趣学指南》最负盛名的展示案例之一便是快速排序：空列表已有序；非空列表 (x:xs) 则以 x 为基准，将小于等于 x 的元素排好序放左边，大于 x 的元素排好序放右边，中间拼上 [x]。',
          '这段代码几乎就是快速排序数学定义的逐字翻译。尽管它并非原地修改内存的 C 风格实现，却精准展现了函数式抽象直抵算法本质的表达力。',
        ],
        keyPoints: [
          '基准划分 + 递归排序 + 拼接三步直白对应算法思想',
          '仅需 Ord a 约束即可对数字、字符、字符串或任意可排序类型生效',
        ],
        code: {
          id: 'ch5-quicksort',
          title: '声明式快速排序',
          description: '用列表推导式划分左右子列表并递归归并排序结果。',
          code: 'let qsort [] = []; qsort (x:xs) = qsort [a | a <- xs, a <= x] ++ [x] ++ qsort [a | a <- xs, a > x] in qsort [10,2,5,3,1,6,7,4,2,3,4,8,9]',
          typeQuery: 'filter',
          expectedOutput: '[1,2,2,3,3,4,4,5,6,7,8,9,10]',
        },
      },
    ],
    exercises: [
      {
        prompt: '使用递归编写 myElem :: Eq a => a -> [a] -> Bool，判断元素是否存在于列表中。',
        hint: '空列表返回 False；匹配 (x:xs) 时先判断 a == x，否则递归检查 xs。',
        solution: 'myElem :: Eq a => a -> [a] -> Bool\nmyElem _ []     = False\nmyElem a (x:xs) = (a == x) || myElem a xs',
      },
      {
        prompt: '如何用带累加器的尾递归将 reverse 的复杂度从 O(n^2) 优化为 O(n)？',
        hint: '定义辅助函数 go acc [] = acc; go acc (x:xs) = go (x:acc) xs。',
        solution: 'fastReverse :: [a] -> [a]\nfastReverse = go []\n  where\n    go acc []     = acc\n    go acc (x:xs) = go (x : acc) xs',
      },
    ],
  },

  {
    id: 6,
    slug: 'higher-order-functions',
    title: '第六章：高阶函数',
    subtitle: '柯里化、map/filter、Lambda、Fold 家族与函数组合',
    stage: 'functions-types',
    stageLabel: '第二阶段：函数语法与高阶抽象',
    difficulty: '进阶',
    summary:
      '高阶函数是函数式编程的引擎：深入理解自动柯里化（Currying）与部分应用，掌握 map、filter、Lambda，彻底攻克 foldl / foldl\' / foldr / scanl / scanr 的括号方向、空间泄漏与无限流差异，并用 ($) 与 (.) 编写优雅的 Point-Free 管道。',
    learningGoals: [
      '理解 Haskell 中所有多参函数本质上都是柯里化单参函数，熟练运用中缀截面（Section）',
      '彻底分辨 foldr、foldl 与严格 foldl\' 在结合方向、Thunk 空间占用与无限列表短路上的本质区别',
      '认识现代 GHC base 中 foldr/foldl/foldl\' 的 Foldable t => 泛化签名及其列表特化形式',
      '运用 ($) 与 (.) 组合出清晰无嵌套括号的数据流管道',
    ],
    relatedLab: 'fold',
    hackageRefs: [
      'prelude-map',
      'prelude-filter',
      'foldable-foldr',
      'foldable-foldl',
      'foldable-foldl-strict',
      'foldable-foldr1',
      'foldable-foldl1',
      'list-scanl',
      'list-scanr',
      'prelude-apply',
      'prelude-compose',
    ],
    sections: [
      {
        heading: '柯里化、部分应用与高阶映射过滤',
        content: [
          '在 Haskell 里，所有函数严格来说都只接收一个参数。max :: Ord a => a -> a -> a 实际等价于 a -> (a -> a)：当你只传入一个参数 max 4 时，它返回一个等待第二个参数的新函数。',
          '这种特性让部分应用（Partial Application）与中缀截面（如 (/10)、(+3)）异常自然，配合 map、filter、zipWith 与匿名函数 Lambda（\\x -> ...），大多数手写递归都能被提炼为一行意图明确的高阶组合。',
        ],
        keyPoints: [
          '-> 右结合，函数应用左结合：f a b == (f a) b',
          '中缀截面：(+10) 等价于 \\x -> x + 10，(10/) 等价于 \\x -> 10 / x',
          'zipWith 将二元函数成对作用于两个列表的对应元素',
        ],
        code: {
          id: 'ch6-curry-map',
          title: '柯里化部分应用、zipWith 与 Lambda',
          description: '先部分应用 (*2)，再用 zipWith 合并两列表，并用匿名函数过滤筛选。',
          code: 'filter (\\x -> x > 10) (zipWith (+) (map (*2) [1,2,3,4]) [5,6,7,8])',
          typeQuery: 'zipWith',
          expectedOutput: '[13,16]',
        },
      },
      {
        heading: 'Fold 家族核心剖析：foldl、foldl\' 与 foldr',
        content: [
          '折叠（Fold）将递归遍历数据结构并归约为单值的通用模式抽离了出来。在现代 GHC base（4.8+）中，foldr、foldl、foldl\'、foldr1、foldl1 已泛化为 Data.Foldable 的方法（签名带 Foldable t =>），但对于初学者，先从列表特化形式理解最为直观：foldr :: (a -> b -> b) -> b -> [a] -> b，而 foldl / foldl\' :: (b -> a -> b) -> b -> [a] -> b。',
          '三者差异极其关键：第一，对非结合运算（如减法），foldl (-) 0 [1,2,3,4] 展开为 (((0-1)-2)-3)-4 = -10，而 foldr (-) 0 [1,2,3,4] 展开为 1-(2-(3-(4-0))) = -2。第二，foldl 惰性累积左嵌套 Thunk，在百万级列表上极易触发栈溢出或内存暴涨；严格版 foldl\'（GHC 9.10 / base 4.20 起已进入 Prelude）在每一步强制求值累加器到 WHNF，以 O(1) 常数空间运行。第三，foldr 从外向内展开，当二元函数对第二参数惰性时（如 (&&)、(:)）可在无限列表上提前短路或流式消费，而 foldl 与 foldl\' 面对无限列表必然永不终止！',
        ],
        keyPoints: [
          '记忆参数顺序：foldr 的函数是 (元素 -> 累加器 -> 新累加器)；foldl / foldl\' 是 (累加器 -> 元素 -> 新累加器)',
          '做数值汇总（如求和、计数）时，永远优先用 foldl\' 而非 foldl',
          '构造列表、短路逻辑或处理无限列表时，应选用 foldr',
          'scanl / scanr 记录每一步中间累加结果，是调试折叠过程的绝佳显微镜',
        ],
        pitfall:
          '不要盲目把 foldl 机械换成 foldr 或反之：若二元函数不满足结合律与交换律（例如减法 (-) 或字符串拼接 (++)），更换折叠方向会直接改变计算结果或时间复杂度。强烈建议打开「Fold 实验室」亲手单步观察三路归约树！',
        code: {
          id: 'ch6-fold-compare',
          title: '对比 foldl、foldr 减法差异与 scanl 中间轨迹',
          description: '直观观察同一列表在左折叠与右折叠下的括号差异，以及无限列表上的 foldr 短路。',
          code: '(foldl (-) 0 [1,2,3,4], foldr (-) 0 [1,2,3,4], scanl (+) 0 [1,2,3,4], foldr (&&) True (True : False : repeat True))',
          typeQuery: 'foldr',
          expectedOutput: '(-10,-2,[0,1,3,6,10],False)',
        },
      },
      {
        heading: '函数应用 ($) 与函数组合 (.)',
        content: [
          '运算符 ($) 的定义极简：f $ x = f x，但它是最低优先级右结合运算符（infixr 0）。这使它能把 f (g (h x)) 改写为清爽的 f $ g $ h x，大幅减少右侧堆积的闭括号。',
          '函数组合运算符 (.) 定义为 (f . g) x = f (g x)，类型签名为 (b -> c) -> (a -> b) -> a -> c。借助 (.)，我们可以省略显式末端参数，写出简洁的 Point-Free 风格函数管道。',
        ],
        keyPoints: [
          '($) 消除嵌套括号，也可作为高阶函数使用：map ($ 3) [(4+), (10*), (^2)]',
          '(.) 从右向左组合纯函数转换阶段，与数学复合函数 f ∘ g 完全一致',
        ],
        code: {
          id: 'ch6-compose-dollar',
          title: '用 (.) 与 ($) 构建数据管道',
          description: '计算所有小于 10000 的奇数平方和，体验清晰的无括号链式组合。',
          code: 'sum . takeWhile (< 10000) . filter odd . map (^2) $ [1..]',
          typeQuery: '(.)',
          expectedOutput: '166650',
        },
      },
    ],
    exercises: [
      {
        prompt: '仅使用 foldr 重新实现 map 函数：myMap :: (a -> b) -> [a] -> [b]。',
        hint: 'foldr 把每个元素 x 与已转换好的尾部 acc 用 (:) 连接起来。',
        solution: 'myMap :: (a -> b) -> [a] -> [b]\nmyMap f = foldr (\\x acc -> f x : acc) []',
      },
      {
        prompt: '计算小于 1000 且所有自然数平方根的累加和首次超过 1000 需要多少项（提示：用 scanl1 与 takeWhile）。',
        hint: '先对 [1..] 做 map sqrt，再用 scanl1 (+) 求前缀和，最后统计 takeWhile (< 1000) 的长度并加 1。',
        solution: 'length (takeWhile (< 1000) (scanl1 (+) (map sqrt [1..]))) + 1\n-- 结果: 131',
      },
    ],
  },

  {
    id: 7,
    slug: 'modules',
    title: '第七章：模组 (Modules)',
    subtitle: '导入策略、Data.List / Char / Map / Set 与自定义模块',
    stage: 'functions-types',
    stageLabel: '第二阶段：函数语法与高阶抽象',
    difficulty: '基础',
    summary:
      '学会利用 Haskell 丰富的标准库组织真实项目：掌握选择性导入、隐藏导入与限定导入（qualified），熟悉 Data.List、Data.Char、Data.Map、Data.Set 的核心操作，并设计清晰封装的自定义模块。',
    learningGoals: [
      '掌握 import / hiding / qualified as 的命名空间冲突管理最佳实践',
      '熟悉 Data.List、Data.Char、Data.Map 与 Data.Set 的典型高频函数与复杂度特点',
      '能够编写带显式导出列表的自定义模块并拆分多文件层次结构',
    ],
    hackageRefs: ['list-scanl', 'list-scanr', 'foldable-foldl-strict'],
    sections: [
      {
        heading: '模块导入方式与命名空间管理',
        content: [
          '默认情况下每个源文件只自动导入 Prelude。引入额外模块时，Haskell 提供了精确控制符号可见性的语法：import Data.List (nub, sort) 仅导入指定函数；import Data.List hiding (nub) 排除冲突项。',
          '对于与 Prelude 存在大量同名函数（如 map、filter、null、lookup）的容器模块（如 Data.Map、Data.Set），社区铁律是使用限定导入：import qualified Data.Map as M，然后写作 M.lookup、M.fromList。',
        ],
        keyPoints: [
          'import qualified Data.Map.Strict as Map 既避免名称冲突又明确数据容器来源',
          '在 GHCi 中可用 :m + Data.List Data.Char 动态加载模块进行交互实验',
        ],
        code: {
          id: 'ch7-list-ops',
          title: '列表分词、排序与去重管道',
          description: '利用 Prelude 与列表操作统计词频思路的前置处理步骤。',
          code: 'let ws = words "haskell is pure and haskell is lazy" in (length ws, filter (== "haskell") ws)',
          typeQuery: 'words',
          expectedOutput: '(7,["haskell","haskell"])',
        },
      },
      {
        heading: '常用标准库：Data.List、Data.Char、Data.Map 与 Data.Set',
        content: [
          'Data.List 扩展了大量实用组合子：intersperse、intercalate、transpose、group、sort、partition、find、tails 等；Data.Char 提供字符分类（isAlpha、isDigit、isSpace）与编码转换（ord、chr，可轻松编写凯撒密码）。',
          '当需要按键检索或集合去重时，关联列表 [(k, v)] 的查找是 O(n) 的，应改用基于平衡二叉树的 Data.Map（O(log n) 检索与插入，要求键满足 Ord）或 Data.Set（O(log n) 集合交并差，比 O(n^2) 的 Data.List.nub 快几个数量级）。',
        ],
        keyPoints: [
          'Data.Map.Strict 相比 Lazy 版本更能避免值位置堆积 Thunk',
          '对大列表去重，若元素满足 Ord，用 Set.toList . Set.fromList（O(n log n)）远优于 nub（O(n^2)）',
        ],
        pitfall:
          'Data.List.nub 仅依赖 Eq 约束，内部通过线性扫描去重，时间复杂度为 O(n^2)。处理成千上万条数据时务必换用 Data.Set。',
        code: {
          id: 'ch7-assoc-lookup',
          title: '关联列表安全查找与 Maybe 返回',
          description: 'Prelude 内置的 lookup 在键不存在时返回 Nothing，避免异常崩溃。',
          code: 'let env = [("GHC", "9.10"), ("base", "4.20"), ("cabal", "3.12")] in (lookup "GHC" env, lookup "rust" env)',
          typeQuery: 'lookup',
          expectedOutput: '(Just "9.10",Nothing)',
        },
      },
      {
        heading: '编写自定义模块与层次化组织',
        content: [
          '通过 module Geometry.Cube (volume, area) where 语法，你可以将相关类型与函数封装为模块，并仅导出对外公开的 API，把内部辅助实现完全隐藏在模块边界之内。',
          '层次化模块名直接映射目录路径（例如 Geometry.Cube 对应 Geometry/Cube.hs），使中大型 Haskell 项目能够按领域清晰分层。',
        ],
        keyPoints: [
          '显式导出列表是维护封装边界与控制公共接口面积的关键习惯',
          '导出数据类型时，Shape(..) 导出所有值构造子，而仅写 Shape 则将其隐藏为抽象数据类型（Smart Constructor 模式）',
        ],
      },
    ],
    exercises: [
      {
        prompt: '用 Prelude 的 words 与 unwords 编写一个函数，将句子中长度大于 3 的单词保留并重新拼回字符串。',
        hint: '先用 words 拆分成单词列表，再 filter ((> 3) . length)，最后 unwords。',
        solution: 'unwords . filter ((> 3) . length) . words $ "to be or not to be functional"\n-- 结果: "functional"',
      },
      {
        prompt: '为什么导入 Data.Map 时通常写作 import qualified Data.Map.Strict as Map 而不是直接 import Data.Map？',
        hint: '思考 Data.Map 中有哪些与 Prelude 同名的函数，以及严格版本在更新累加值时的优势。',
        solution:
          '第一，Data.Map 导出了 map、filter、null、lookup 等与 Prelude 重名的标识符，不加 qualified 会导致歧义错误；第二，Data.Map.Strict 在插入/更新时严格求值 Value，可防止长期更新字典时产生 Thunk 空间泄漏。',
      },
    ],
  },

  // =========================================================================
  // 第三阶段：代数类型与实战建模 (Chapters 8 - 11)
  // =========================================================================
  {
    id: 8,
    slug: 'making-our-own-types',
    title: '第八章：构造自定义 Types 与 Typeclasses',
    subtitle: '代数数据类型 (ADT)、记录语法、递归树与 Kind 系统',
    stage: 'abstractions',
    stageLabel: '第三阶段：代数类型与实战建模',
    difficulty: '进阶',
    summary:
      '学习 Haskell 领域建模的利器：用代数数据类型（和类型 + 积类型）精确刻画业务状态使非法状态无法表示，掌握 Record 语法、类型参数、派生实例、递归二叉搜索树、自定义 Typeclass 与 Kind（* -> *）。',
    learningGoals: [
      '掌握使用 data 定义和类型（Sum Type）与积类型（Product Type）的建模技巧',
      '清晰区分 type（类型别名）与 data（新代数类型）以及参数化类型构造子',
      '理解递归代数类型（Tree a）与自定义 Typeclass 实例的编写规范',
      '读懂 GHCi 的 :k 命令输出，区分具体类型（*）与一元类型构造子（* -> *）',
    ],
    relatedLab: 'micro',
    hackageRefs: ['maybe-combinators', 'either-combinator', 'typeclass-functor'],
    sections: [
      {
        heading: '代数数据类型（ADT）与 Record 语法',
        content: [
          '关键字 data 允许你自由组合“或”（和类型，用 | 分隔多个值构造子）与“且”（积类型，一个构造子携带多个字段）。例如 data Shape = Circle Float Float Float | Rectangle Float Float Float Float。',
          '当字段较多时，Record 语法（data Person = Person { firstName :: String, age :: Int }）会自动为每个字段生成读取函数，并支持优雅的不可变记录更新语法 person { age = 31 }。',
        ],
        keyPoints: [
          '值构造子本质上就是普通函数：Circle :: Float -> Float -> Float -> Shape，支持柯里化与 map',
          'deriving (Eq, Ord, Show, Read) 让编译器自动生成标准样板实例',
        ],
        code: {
          id: 'ch8-either-modeling',
          title: '用 Either 精确建模带错误原因的领域结果',
          description: '相比只返回一个布尔值或异常，Either a b 在类型层面强制调用者处理失败分支。',
          code: 'let safeDiv _ 0 = Left "除数不能为零"; safeDiv x y = Right (x / y) in (either id show (safeDiv 10 2), either id show (safeDiv 10 0))',
          typeQuery: 'Right',
          expectedOutput: '("5.0","除数不能为零")',
        },
      },
      {
        heading: '类型参数、类型别名与递归数据结构',
        content: [
          '类型构造子可以接收类型参数，正如标准库的 data Maybe a = Nothing | Just a 与 data Either a b = Left a | Right b。不要在 data 声明头部添加类型类约束——把约束留给真正需要它的函数签名。',
          '当数据类型的字段递归引用自身时，便诞生了不可变树结构：data Tree a = EmptyTree | Node a (Tree a) (Tree a)。插入新节点时，旧树完全不被修改，未变动子树通过结构共享（Structural Sharing）直接复用。',
        ],
        keyPoints: [
          'type 仅创建同义别名（如 type String = [Char]），不产生新类型；data 创建全新独立类型',
          '递归代数类型 + 模式匹配让二叉搜索树的插入与查找仅需寥寥数行纯函数',
        ],
        pitfall:
          '避免使用已经废弃的 DatatypeContexts 风格（如 data Ord a => Tree a = ...），这会强迫甚至不需要比较元素的辅助函数也背上无谓的 Ord 约束。',
        code: {
          id: 'ch8-maybe-chain',
          title: '参数化容器 Maybe 与 fromMaybe 风格消除',
          description: '用 Prelude.maybe 对 Maybe 值提供默认值并应用转换函数。',
          code: '(maybe "缺失" (\\x -> "结果=" ++ show (x * 2)) (Just 21), maybe "缺失" show (Nothing :: Maybe Int))',
          typeQuery: 'maybe',
          expectedOutput: '("结果=42","缺失")',
        },
      },
      {
        heading: '自定义 Typeclass、Functor 初探与 Kind (* -> *)',
        content: [
          '通过 class 与 instance 关键字，我们可以定义新的抽象协议并为任意类型实现多态行为。例如 Functor 并不约束具体值类型，而是约束“接收一个类型参数的类型构造子 f”。',
          '类型本身也有自己的“类型”，称为 Kind（在 GHCi 中用 :k 查看）：Int 与 Maybe Int 的 Kind 都是 *（现代 GHC 显示为 Type），表示可直接拥有值的具体类型；Maybe 与 [] 的 Kind 是 * -> *；Either 的 Kind 则是 * -> * -> *，因此只有部分应用后的 Either e 才能成为 Functor！',
        ],
        keyPoints: [
          '具体值类型拥有 Kind *（Type）；Functor 要求 f :: * -> *',
          'Either a b 有两个参数，必须固定左侧错误类型 e 后，Either e :: * -> * 才满足 Functor 的 Kind 要求',
        ],
        code: {
          id: 'ch8-functor-either',
          title: 'Functor 作用于 Either 的右侧类型参数',
          description: 'fmap 只变换 Right 内的值，Left 错误信息原样短路穿透。',
          code: '(fmap (*3) (Right 14 :: Either String Int), fmap (*3) (Left "解析失败" :: Either String Int))',
          typeQuery: 'fmap',
          expectedOutput: '(Right 42,Left "解析失败")',
        },
      },
    ],
    exercises: [
      {
        prompt: '写出下面四个类型表达式的 Kind：Int、Maybe、Maybe Int、Either String。',
        hint: '在 GHCi 中可使用 :k 命令验证（其中 * 与 Type 等价）。',
        solution: 'Int :: *\nMaybe :: * -> *\nMaybe Int :: *\nEither String :: * -> *',
      },
      {
        prompt: '基于 data Tree a = EmptyTree | Node a (Tree a) (Tree a)，写出计算二叉树节点总数的纯函数 treeSize :: Tree a -> Int。',
        hint: 'EmptyTree 返回 0，Node _ l r 返回 1 + treeSize l + treeSize r。',
        solution: 'treeSize :: Tree a -> Int\ntreeSize EmptyTree    = 0\ntreeSize (Node _ l r) = 1 + treeSize l + treeSize r',
      },
    ],
  },

  {
    id: 9,
    slug: 'input-and-output',
    title: '第九章：输入与输出 (IO)',
    subtitle: 'IO a 的纯度隔离、do 语法、流式文件处理与异常',
    stage: 'abstractions',
    stageLabel: '第三阶段：代数类型与实战建模',
    difficulty: '进阶',
    summary:
      '解开初学者最大的疑问——“纯函数式语言如何与真实世界交互？”理解 IO a 作为一等公民“动作描述值”的设计哲学，掌握 do 块组合、纯核心与薄 IO 壳层架构，以及文件流、随机数与异常处理基础。',
    learningGoals: [
      '理解 IO a 是一个“待执行的副作用动作蓝图”，构造它本身仍然是纯的',
      '熟练区分 do 块中的 <-（绑定动作结果）与 let（纯表达式绑定），以及 return 在 IO 中的真实含义',
      '学会使用 interact 等纯字符串变换模式将核心业务逻辑与 IO 彻底分离',
    ],
    hackageRefs: ['typeclass-monad', 'typeclass-functor', 'prelude-compose'],
    sections: [
      {
        heading: 'IO a：把副作用封装为一等公民值',
        content: [
          '在 Haskell 中，putStrLn "Hello" 的类型是 IO ()，getLine 的类型是 IO String。调用它们并不会立刻在求值时偷偷修改终端，而是构造出一个描述“将要执行该 IO 动作并产出结果”的值。',
          '只有当这些 IO 动作被串联并赋值给程序唯一入口 main :: IO () 时，GHC 运行时系统才会按顺序真正执行它们。纯函数无法私自把 IO String 拆包成普通 String，从而在类型系统层面筑起纯度防火墙。',
        ],
        keyPoints: [
          'IO a 表示“执行后产出类型 a 结果的 I/O 动作”',
          '最佳实践是“Functional Core, Imperative Shell”：90% 逻辑写在纯函数中，main 仅做薄层衔接',
        ],
        pitfall:
          '新手常把 Haskell 的 return 误解为 C/Java/Python 中的“提前结束函数并返回”。在 Haskell 里，return 仅仅是把纯值包装进 IO 上下文（return :: a -> IO a），并不会中断后续 do 语句的执行！',
        code: {
          id: 'ch9-pure-core',
          title: '纯核心文本转换（interact 背后的纯函数）',
          description: '编写可用于 interact 的纯函数 String -> String：逐行过滤并反转非空行。',
          code: 'unlines . map reverse . filter (not . null) . lines $ "Haskell\\n\\nPure IO\\nLazy"',
          typeQuery: 'lines',
          expectedOutput: '"lleksaH\\nOI eruP\\nyzaL\\n"',
        },
      },
      {
        heading: 'do 语法、控制组合子与文件流',
        content: [
          '使用 do 代码块可以将多个 IO 动作串联起来：name <- getLine 从动作中提取运行时读入的字符串，而 let upper = map toUpper name 则绑定纯计算结果（无需 in）。',
          '标准库 Control.Monad 与 System.IO 提供了 when、forever、mapM_、forM、withFile 等组合子。尤其是 withFile 遵循 Bracket 资源管理模式，无论是否发生异常都能确保文件句柄及时关闭。',
        ],
        keyPoints: [
          '在 do 块中：提取 IO 结果用 <-，绑定纯值用 let',
          'mapM_ / forM_ 用于执行一串动作并丢弃无意义的 [()] 返回列表',
          '读写文件优先采用 withFile，避免遗漏 hClose 导致句柄泄漏',
        ],
        code: {
          id: 'ch9-io-fmap',
          title: '用 <$> 直接把纯函数映射进 IO / 上下文',
          description: '对 IO 动作返回的值做纯变换时，不必总写冗长的 do 块，fmap (<$>) 一步到位。',
          code: 'fmap (unwords . reverse . words) (Just "learn you a haskell")',
          typeQuery: '(<$>)',
          expectedOutput: 'Just "haskell a you learn"',
        },
      },
      {
        heading: '命令行参数、纯随机数与 ByteString 性能',
        content: [
          'System.Environment 的 getArgs 与 getProgName 获取命令行参数。随机数生成则体现纯函数式设计精髓：生成器接收种子 StdGen 并返回 (随机值, 新种子)，将状态流显式化。',
          '由于标准 String 是按字符构成的链表，处理数十 MB 以上大文件时内存与 CPU 开销较高。生产环境应切换为紧凑字节数组 Data.ByteString（二进制）或 Data.Text（UTF-8 文本），并借助 Control.Exception.catch 处理 IO 异常。',
        ],
        keyPoints: [
          '纯随机数 API 通过传递新旧 StdGen 保持可复现性与引用透明',
          '高频文本/网络 I/O 优先使用 Data.Text 与 Data.ByteString 替代 String',
        ],
      },
    ],
    exercises: [
      {
        prompt: '下面这段 IO 代码存在什么常见误解？运行时会打印什么？\ndo { return "early"; putStrLn "still runs" }',
        hint: '回忆 return 在 Haskell 中只是纯值包装，不是控制流提前返回语句。',
        solution:
          'return "early" 构造了一个产出 "early" 的无副作用 IO 动作并立即丢弃其结果，不会中断 do 块，程序会继续执行并打印 "still runs"。',
      },
      {
        prompt: '写出一个纯函数 shortLinesOnly :: String -> String，只保留长度小于 10 的行（可直接传给 interact）。',
        hint: '依次组合 lines、filter ((< 10) . length) 与 unlines。',
        solution: 'shortLinesOnly :: String -> String\nshortLinesOnly = unlines . filter ((< 10) . length) . lines',
      },
    ],
  },

  {
    id: 10,
    slug: 'functionally-solving-problems',
    title: '第十章：函数式地思考来解决问题',
    subtitle: '逆波兰表达式 (RPN) 计算器与 Heathrow 到 London 最短路径',
    stage: 'abstractions',
    stageLabel: '第三阶段：代数类型与实战建模',
    difficulty: '进阶',
    summary:
      '通过两个经典实战项目，将前面九章学到的高阶函数、折叠、代数数据类型与纯度分离融会贯通：十行代码打造逆波兰计算器，以及用动态规划折叠求解最优路线。',
    learningGoals: [
      '掌握“把状态机转化为 foldl 累加器转换函数”的函数式建模范式',
      '用十行以内纯代码实现支持多运算符的逆波兰（RPN）计算器',
      '通过 Heathrow to London 案例理解如何用代数类型与折叠实现无可变数组的动态规划',
    ],
    hackageRefs: ['foldable-foldl', 'foldable-foldl-strict', 'prelude-compose'],
    sections: [
      {
        heading: '实战一：逆波兰表达式（RPN）计算器',
        content: [
          '逆波兰表达式（后缀表达式，如 "10 4 3 + 2 * -"）无需括号就能无歧义表达运算顺序。求值过程本质上是一个栈的演化：读到数字压栈；读到二元运算符则弹出栈顶两数，计算后再将结果压回栈顶。',
          '在 Haskell 中，你不需要可变栈结构：把栈列表 [Double] 当作 foldl 的累加器，把单个 token 一步步折叠进栈里，最后取 head 即得最终结果！',
        ],
        keyPoints: [
          '状态演化 = foldl 步进函数 + 不可变累加器列表',
          '模式匹配 (x:y:ys) 注意栈顶顺序：后压入的 x 是右操作数，y 是左操作数，减法应写作 (y - x)',
        ],
        pitfall:
          '处理减法 "-" 与除法 "/" 时最容易写反操作数顺序：计算 "10 4 -" 时，先压入 10 再压入 4，栈结构为 4 : 10 : []，因此匹配 (x:y:ys) 时结果必须是 (y - x) 而非 (x - y)。此外当前纯列表版在输入非法时会抛错，第十三章将用 foldM 升级为安全的 Maybe 版本。',
        code: {
          id: 'ch10-rpn',
          title: '十行纯函数 RPN 计算器',
          description: '用 foldl 将 token 序列逐步归约为栈，计算 "10 4 3 + 2 * -"。',
          code: 'let step (x:y:ys) "*" = (x * y):ys; step (x:y:ys) "+" = (x + y):ys; step (x:y:ys) "-" = (y - x):ys; step xs num = (read num :: Double) : xs; solveRPN = head . foldl step [] . words in solveRPN "10 4 3 + 2 * -"',
          typeQuery: 'foldl',
          expectedOutput: '-4.0',
        },
      },
      {
        heading: '实战二：Heathrow 到 London 最短路径建模',
        content: [
          '从希思罗机场到伦敦市中心有 A、B 两条并行主路及若干横向联络道 C。每段路可建模为一个三元组区间 Section = Section Int Int Int（分别代表 A 段、B 段与交叉段 C 的耗时）。',
          '要到达下一组路口的新 A 点，只有两条候选路径：从旧 A 点直行，或从旧 B 点直行后跨过 C。每次只需保留当前通往 A 与通往 B 的两条最优路径元组 (Path, Path)，从左到右折叠全部路段即可在线性时间 O(n) 内求出全局最短路径！',
        ],
        keyPoints: [
          '将路段抽象为代数类型，把每一步最优子结构（DP 转移方程）写成纯函数 roadStep',
          '动态规划在函数式语言中常自然表现为携带最优状态元组的 foldl',
        ],
        code: {
          id: 'ch10-road-dp',
          title: 'Heathrow 到 London 线性折叠最短路径',
          description: '输入教材经典 4 组路段 [(50,10,30),(5,90,20),(40,2,25),(10,8,0)]，求出最优路径与总耗时。',
          code: 'let step (pA, pB) (a, b, c) = let cA = sum (map snd pA); cB = sum (map snd pB); nA = if cA + a <= cB + b + c then (\'A\', a):pA else (\'C\', c):(\'B\', b):pB; nB = if cB + b <= cA + a + c then (\'B\', b):pB else (\'C\', c):(\'A\', a):pA in (nA, nB); (bestA, bestB) = foldl step ([], []) [(50,10,30),(5,90,20),(40,2,25),(10,8,0)]; best = if sum (map snd bestA) <= sum (map snd bestB) then reverse bestA else reverse bestB in (best, sum (map snd best))',
          typeQuery: 'snd',
          expectedOutput: "([('B',10),('C',30),('A',5),('C',20),('B',2),('B',8),('C',0)],75)",
        },
      },
      {
        heading: '函数式拆解问题的通用方法论',
        content: [
          '回顾这两个看似截然不同的问题，它们共享完全一致的解题蓝图：先设计贴合问题域的不可变数据结构，再写出单步纯转移函数，最后用高阶组合子（foldl / map / filter）驱动整条数据流。',
          '此外，在 Heathrow 路径实现中，我们每次用 (:) 往路径头部追加新节点（O(1)），全部折叠完毕后再做一次 reverse，这是函数式编程中避免尾部 (++) 二次方开销的经典惯用法。',
        ],
        keyPoints: [
          '数据建模 → 单步转移函数 → 折叠驱动，是纯函数实战的黄金三步',
          '累加列表时坚持头插 (:) + 末尾一次性 reverse',
        ],
      },
    ],
    exercises: [
      {
        prompt: '为上面的 solveRPN 添加对一元操作符 "ln"（自然对数）和汇总操作 "sum"（将当前栈内全部数字求和为一个数）的支持。',
        hint: '"ln" 匹配 (x:xs) -> log x : xs；"sum" 匹配 xs -> [sum xs]。',
        solution: 'step (x:xs) "ln"  = log x : xs\nstep xs     "sum" = [sum xs]',
      },
      {
        prompt: '在 Heathrow 路径算法中，为什么在 (Path, Path) 中除了保存路径本身，通常还会一并缓存当前累计耗时 (Int, Path)？',
        hint: '观察上述简化代码每一步都调用 sum (map snd pA) 的时间复杂度。',
        solution:
          '若每步都对历史路径重算 sum，处理 N 段路会退化为 O(N^2)；将累计耗时一并缓存为 (Cost, Path) 后，每步转移只需 O(1) 加法，整体严格保持 O(N)。',
      },
    ],
  },

  {
    id: 11,
    slug: 'functors-applicatives-monoids',
    title: '第十一章：Functors、Applicative Functors 与 Monoids',
    subtitle: '函子定律、应用函子 (<*>)、newtype 与半群/幺半群',
    stage: 'abstractions',
    stageLabel: '第三阶段：代数类型与实战建模',
    difficulty: '核心难点',
    summary:
      '迈入 Haskell 代数抽象的核心殿堂：掌握 Functor 的两大定律与函数函子 ((->) r)，理解 Applicative 如何将多元纯函数提升到独立上下文中，分辨 type / newtype / data，并掌握现代 base 的 Semigroup (<>) 与 Monoid 体系。',
    learningGoals: [
      '熟记并能验证 Functor 两大定律（单位律与组合律）',
      '理解 Applicative（pure / <*> / liftA2）相比 Functor 多出的多参上下文组合能力及四大定律',
      '明确 type、newtype（零运行时开销、单构造子单字段）与 data 的区别',
      '掌握 Semigroup (<>) 作为 Monoid 超类的现代体系及 Sum/Product/Any/All/Ordering 包装器',
    ],
    relatedLab: 'monad',
    hackageRefs: [
      'typeclass-functor',
      'typeclass-applicative',
      'typeclass-semigroup',
      'typeclass-monoid',
    ],
    sections: [
      {
        heading: 'Functor 进阶：((->) r) 函数函子与两大定律',
        content: [
          'Functor 的本质是“可被映射的上下文”。除了 Maybe、[]、Either e、IO 之外，函数类型 ((->) r) 也是一个极其优雅的 Functor：对函数来说，fmap 就是函数组合 (.)！将 f 映射到一个等待参数 r 的计算 g 上，就得到了先运行 g 再应用 f 的新计算 f . g。',
          '仅仅通过类型检查还不够，合法的 Functor 实例必须严格遵守两条代数定律：单位律 fmap id == id，以及组合律 fmap (f . g) == fmap f . fmap g。遵守定律确保 fmap 只变换内部值，绝不暗中增删元素或反转顺序。',
        ],
        keyPoints: [
          '(<$>) 是 fmap 的中缀别名：(+3) <$> Just 5 == Just 8',
          '对函数 ((->) r) 而言，fmap f g == f . g，即 (+3) <$> (*2) $ 5 == 13',
          '类型系统不自动强制定律，但编译器优化与库使用者都依赖定律成立',
        ],
        code: {
          id: 'ch11-functor-laws',
          title: '验证 Functor 组合律与函数函子',
          description: '同时在 Maybe、列表与函数 ((->) r) 上验证 fmap (f . g) == (fmap f . fmap g)。',
          code: 'let f = (*2); g = (+3) in (fmap (f . g) (Just 5) == (fmap f . fmap g) (Just 5), (f <$> g) 5)',
          typeQuery: '(<$>)',
          expectedOutput: '(True,16)',
        },
      },
      {
        heading: 'Applicative Functors：跨上下文的多元函数应用',
        content: [
          '当你用 fmap (+) (Just 3) 把二元函数 (+) 映射进 Just 3 时，得到的是一个被包在上下文里的函数 Just (+3) :: Maybe (Int -> Int)。Functor 对此无能为力，因为它只能应用“裸露”的纯函数。',
          'Applicative 正是为此而生：pure :: a -> f a 将纯值放入最小上下文；(<*>) :: f (a -> b) -> f a -> f b 将上下文内的函数应用于上下文内的参数。于是我们可以写出极具声明力的 Applicative 风格：(+) <$> Just 3 <*> Just 5。对列表而言，(<*>) 执行所有函数与所有值的笛卡尔积组合！',
        ],
        keyPoints: [
          '现代 GHC base 中 liftA2 :: (a -> b -> c) -> f a -> f b -> f c 也是 Applicative 类方法',
          'Applicative 适合各分支彼此独立的上下文计算（例如表单字段并行校验、笛卡尔积）',
          '若想让列表按位置逐一配对而非笛卡尔积，可使用 Control.Applicative.ZipList 包装器',
        ],
        code: {
          id: 'ch11-applicative',
          title: 'Maybe 与 List 的 Applicative 风格应用',
          description: '对比 Maybe 的短路传播与列表的笛卡尔积展开。',
          code: '((+) <$> Just 3 <*> Just 5, (+) <$> Just 3 <*> Nothing, [(*2), (+10)] <*> [1,2,3])',
          typeQuery: '(<*>)',
          expectedOutput: '(Just 8,Nothing,[2,4,6,11,12,13])',
        },
      },
      {
        heading: 'newtype 与现代 Semigroup / Monoid 体系',
        content: [
          '同一种底层类型往往有多种合法的代数结构——例如整数在加法下以 0 为单位元构成 Monoid，在乘法下以 1 为单位元也构成 Monoid。Haskell 要求每个类型对同一 Typeclass 最多只有一个实例，因此我们用 newtype（如 Sum、Product、Any、All、ZipList）以零运行时开销包装出新类型。',
          '在现代 GHC（base 4.11+）中，Semigroup（提供结合运算 <>）已成为 Monoid 的超类。任何 Monoid 实例都必须先定义 Semigroup 的 (<>)，再定义单位元 mempty。mconcat 则是基于 foldr (<>) mempty 的批量合并。',
        ],
        keyPoints: [
          'type 起别名（不建新类型）；newtype 单构造子单字段（零装箱开销）；data 可定义任意复杂 ADT',
          'Ordering 的 Monoid 实例优先保留左侧非 EQ 结果，非常适合多字段级联排序（如先按长度再按字典序）',
          'Foldable 的 foldMap :: (Foldable t, Monoid m) => (a -> m) -> t a -> m 将任意结构映射为 Monoid 后统一归约',
        ],
        pitfall:
          '如果你按照旧版 LYAH 教材直接写 instance Monoid MyType where mempty = ...; mappend = ...，现代 GHC 9.x 会报错提示缺少 Semigroup 实例！正确写法是先写 instance Semigroup MyType where (<>) = ...，再写 instance Monoid MyType where mempty = ...。',
        code: {
          id: 'ch11-monoid',
          title: 'Semigroup (<>)、mconcat 与 Ordering 级联比较',
          description: '利用 Ordering 的 Monoid 特性，一行写出“先比长度、再比字母序”的比较器。',
          code: 'let lenCmp x y = compare (length x) (length y) <> compare x y in (lenCmp "zen" "ants", lenCmp "zen" "ant", mconcat ["Func", "tor", " & ", "Monoid"])',
          typeQuery: '(<>)',
          expectedOutput: '(LT,GT,"Functor & Monoid")',
        },
      },
    ],
    exercises: [
      {
        prompt: '计算表达式 (*) <$> [2, 5, 10] <*> [8, 10, 11] 的结果，并说明为什么其长度为 9。',
        hint: '列表的 Applicative 实例对左侧每个函数与右侧每个值取笛卡尔积。',
        solution: '[16,20,22,40,50,55,80,100,110]（3 个部分应用函数 × 3 个右操作数 = 9 个结果）。',
      },
      {
        prompt: '使用 Applicative 的 liftA2（或 <$> 与 <*>），将三个 Maybe Int 值相加：Just 10、Just 20、Just 12。',
        hint: '先用 (\\x y z -> x + y + z) <$> Just 10，再连续两次 <*>。',
        solution: '(\\x y z -> x + y + z) <$> Just 10 <*> Just 20 <*> Just 12\n-- 结果: Just 42',
      },
    ],
  },

  // =========================================================================
  // 第四阶段：Monad 进阶与 Zipper (Chapters 12 - 14)
  // =========================================================================
  {
    id: 12,
    slug: 'a-fistful-of-monads',
    title: '第十二章：来看看几种 Monad',
    subtitle: 'Maybe 走钢索、do 语法脱糖、List 骑士漫游与 Monad 三定律',
    stage: 'monads-structures',
    stageLabel: '第四阶段：Monad 进阶与 Zipper',
    difficulty: '核心难点',
    summary:
      '彻底破除 Monad 的神秘感：从 Applicative 自然过渡到 bind (>>=)，通过走钢索（Pierre）体验 Maybe 的优雅短路，看穿 do 语法到 >>= 的机械脱糖，借助 List Monad 求解国际象棋骑士三步路径，并掌握 Monad 三定律与 MonadFail。',
    learningGoals: [
      '理解 Monad (>>=) :: m a -> (a -> m b) -> m b 解决的核心问题：下一步上下文结构依赖前一步的解包值',
      '能够手写任意 do 代码块到 (>>=) 与 (>>) 的等价脱糖形式',
      '掌握 Maybe（可失败计算）与 List（非确定性多分支搜索）两大经典 Monad 实战模型',
      '理解并能检验 Monad 三定律（左单位元、右单位元、结合律）及现代 MonadFail 的角色',
    ],
    relatedLab: 'monad',
    hackageRefs: [
      'typeclass-monad',
      'typeclass-monadfail',
      'monad-join',
      'maybe-combinators',
    ],
    sections: [
      {
        heading: '从 Applicative 到 Monad：为什么需要 (>>=)？',
        content: [
          'Applicative 已经能组合多个上下文，但它的局限在于各步骤的上下文结构必须事先独立确定。如果你手里有一个上下文值 m a，并希望根据解包出的值 a 动态决定下一步产生怎样的上下文（a -> m b），若强行用 fmap 会得到双层嵌套的 m (m b)。',
          'Monad 的 bind 运算符 (>>=) :: Monad m => m a -> (a -> m b) -> m b 正是“先映射、再压平（join）”的合一操作。在现代 GHC 中，Applicative 是 Monad 的超类，return 的默认定义就是 pure。',
        ],
        keyPoints: [
          '直观公式：m >>= f  ==  join (fmap f m)',
          'Functor 变换内部值；Applicative 组合独立上下文；Monad 串联依赖前值的上下文管道',
        ],
        code: {
          id: 'ch12-pierre-maybe',
          title: 'Maybe Monad：皮埃尔走钢索（Pierre）',
          description: '左右平衡杆鸟数之差达到 4 即失衡返回 Nothing，后续落鸟步骤自动短路传播。',
          code: 'let landL n (l,r) = if abs ((l+n)-r) < 4 then Just (l+n, r) else Nothing; landR n (l,r) = if abs (l-(r+n)) < 4 then Just (l, r+n) else Nothing in (return (0,0) >>= landL 1 >>= landR 4 >>= landL (-1) >>= landR (-2), return (0,0) >>= landL 2 >>= landR 2 >>= landL 1)',
          typeQuery: '(>>=)',
          expectedOutput: '(Nothing,Just (3,2))',
        },
      },
      {
        heading: 'do 语法脱糖、MonadFail 与 List 非确定性搜索',
        content: [
          'do 语法并非什么魔法，它只是编译器机械展开为 (>>=) 与 (>>) 的语法糖：每一行 x <- action 都会展开为 action >>= (\\x -> 剩余代码块)。当你在 do 块中写入可失败的模式匹配（例如 Just x <- ...）时，现代 GHC（base 4.13+）会调用 Control.Monad.Fail.MonadFail 中的 fail。',
          '列表 [] 作为 Monad 代表“带有多个可能结果的非确定性计算”：xs >>= f 将每个可能值喂给 f 产生多个分支，再 concat 展平为一维结果列表。经典的国际象棋“骑士漫游（Knight\'s Quest）”只需把单步合法跳法 moveKnight 通过 >>= 串联三次，即可穷举三步可达的全部格位！',
        ],
        keyPoints: [
          '列表推导式 [ (x, y) | x <- xs, y <- ys ] 本质上就是 List Monad 的 do 语法糖',
          '在 List Monad 中，return x = [x]，xs >>= f = concat (map f xs)，fail _ = []',
        ],
        pitfall:
          '不要在 do 块里对每一个纯表达式都无脑套上 return 再用 <- 拆包；纯计算直接用 let 绑定，清晰且高效。前往「Functor / Applicative / Monad 实验室」体验走钢索、骑士棋盘以及 do ↔ >>= 双向联动高亮！',
        code: {
          id: 'ch12-knight-list',
          title: 'List Monad：骑士三步可达性搜索',
          description: '从 (6,2) 出发连续三次 bind moveKnight，判断能否在 3 步内抵达 (6,1) 与 (7,3)。',
          code: "let move (c,r) = [(c',r') | (c',r') <- [(c+2,r-1),(c+2,r+1),(c-2,r-1),(c-2,r+1),(c+1,r-2),(c+1,r+2),(c-1,r-2),(c-1,r+2)], c' `elem` [1..8], r' `elem` [1..8]]; in3 start = return start >>= move >>= move >>= move in ((6,1) `elem` in3 (6,2), (7,3) `elem` in3 (6,2))",
          typeQuery: 'return',
          expectedOutput: '(True,False)',
        },
      },
      {
        heading: 'Monad 三定律：为什么必须遵守？',
        content: [
          '如同 Functor 与 Monoid，Monad 实例必须满足三条核心代数定律：左单位元（return x >>= f == f x）、右单位元（m >>= return == m）以及结合律（(m >>= f) >>= g == m >>= (\\x -> f x >>= g)）。',
          '结合律的意义尤为深远：它保证你在 do 代码块中任意抽取子函数、或把多层嵌套的 do 块压平为单层时，程序的语义绝不会发生微妙漂移。',
        ],
        keyPoints: [
          '左单位元：return 不应给计算注入任何多余副作用',
          '右单位元：用 return 结束链条等价于什么都不做',
          '结合律：计算序列只关心先后顺序，不关心嵌套括号如何分组',
        ],
        code: {
          id: 'ch12-monad-laws',
          title: '在 Maybe 上检验 Monad 三定律',
          description: '分别验证左单位元、右单位元与结合律两侧完全相等。',
          code: 'let f x = if x > 0 then Just (x * 2) else Nothing; g x = Just (x + 1); m = Just 5 in ( (return 5 >>= f) == f 5, (m >>= return) == m, ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g)) )',
          typeQuery: '(>>)',
          expectedOutput: '(True,True,True)',
        },
      },
    ],
    exercises: [
      {
        prompt: '将下面的 do 代码块手工脱糖为显式的 (>>=) 链：\ndo { x <- Just 3; y <- Just "!"; Just (show x ++ y) }',
        hint: '每遇到一次 <- 就引入一个 Lambda 参数包裹剩余部分。',
        solution: 'Just 3 >>= (\\x -> Just "!" >>= (\\y -> Just (show x ++ y)))\n-- 结果: Just "3!"',
      },
      {
        prompt: '预测表达式 [1, 2, 3] >>= (\\x -> [x, -x]) 的求值结果，并说明如果将其中的函数换成 const [] 会得到什么。',
        hint: '列表的 bind 是 concatMap。',
        solution: '[1,-1,2,-2,3,-3]；若换为 const []，所有分支均为空列表，concat 展平后结果为 []（代表该路径全部剪枝失败）。',
      },
    ],
  },

  {
    id: 13,
    slug: 'for-a-few-monads-more',
    title: '第十三章：再来看看更多 Monad',
    subtitle: 'Writer、Reader、State、Either 与 Control.Monad 实战组合子',
    stage: 'monads-structures',
    stageLabel: '第四阶段：Monad 进阶与 Zipper',
    difficulty: '核心难点',
    summary:
      '系统掌握工程实践中最常用的四大标准 Monad——Writer（日志审计）、Reader（只读环境）、State（纯函数状态机）与 Either（带诊断信息的失败），以及 join、filterM、foldM、Kleisli 组合 (<=<) 与安全 RPN 重构。',
    learningGoals: [
      '理解 Writer（基于 Monoid 日志合并）、Reader（(->) r 环境共享）与 State（s -> (a, s) 状态线程化）的本质结构',
      '认识 Difference List 如何解决 Writer 左结合列表拼接 O(n^2) 的性能陷阱',
      '熟练运用 Control.Monad 组合子：join、filterM（幂集）、foldM（安全 RPN）与 Kleisli 箭头 (<=<)',
    ],
    relatedLab: 'monad',
    hackageRefs: [
      'trans-writer',
      'trans-reader',
      'trans-state',
      'either-combinator',
      'monad-join',
      'monad-liftm',
      'monad-filterm',
      'monad-foldm',
      'monad-kleisli',
    ],
    sections: [
      {
        heading: 'Writer、Reader 与 State 的本质剖析',
        content: [
          'Writer w a 将计算结果 a 与一个 Monoid 日志 w 配对为 (a, w)：每次 tell 追加日志，bind 自动用 (<>) 合并前后日志。需要注意的是，频繁对标准列表做左结合 (++) 会产生 O(n^2) 开销，可改用 Difference List（[a] -> [a] 函数表示）或严格/CPS 变体优化至 O(1) 追加。',
          'Reader r a（原型就是函数类型 r -> a）让一整棵调用树共享同一份只读配置，省去层层手传 config 参数的样板代码。State s a 则封装了状态转移函数 s -> (a, s)，借由 get、put、modify 优雅编写栈操作、游戏状态与随机数序列，彻底消除手写 s1、s2、s3 串错变量的风险。',
        ],
        keyPoints: [
          'Writer：附加只写日志流，要求 w 满足 Monoid',
          'Reader：共享只读环境，本质就是函数 Monad ((->) r)',
          'State：纯函数状态机，本质是 s -> (a, s)，通过 runState 注入初始状态求值',
        ],
        code: {
          id: 'ch13-reader-fn',
          title: '函数即 Reader Monad：共享单一环境参数',
          description: '((->) r) 的 Monad 实例自动将同一个输入同时喂给 (*2) 与 (+10)，再合并结果。',
          code: 'let addStuff = do { a <- (*2); b <- (+10); return (a + b) } in addStuff 3',
          typeQuery: 'join',
          expectedOutput: '19',
        },
      },
      {
        heading: 'Control.Monad 利器：join、filterM、foldM 与 Kleisli (<=<)',
        content: [
          'Control.Monad 汇聚了跨所有 Monad 通用的高阶组合子：join :: Monad m => m (m a) -> m a 压平一层嵌套；filterM :: Applicative m => (a -> m Bool) -> [a] -> m [a]（现代 base 已放宽至 Applicative 约束）配合列表上下文能一行求出任意集合的幂集！',
          'foldM :: (Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b 是 foldl 的 Monadic 升级版，任意一步返回 Nothing 或 Left 即刻短路终止。Kleisli 组合运算符 (<=<) 与 (>=>) 则让你像用 (.) 组合纯函数那样直接串联 a -> m b 类型的带副作用函数！',
        ],
        keyPoints: [
          'filterM (const [True, False]) xs 借非确定性布尔分支一行生成幂集',
          '在 Kleisli 组合 (>=>) 下，Monad 三定律呈现出极简的幺半群形态：return >=> f == f、f >=> return == f、(f >=> g) >=> h == f >=> (g >=> h)',
        ],
        pitfall:
          '初学者有时会困惑于 liftM 与 fmap 的区别：liftM 是 AMP（GHC 7.10）之前 Monad 尚未以 Functor 为超类时的历史产物，在现代 GHC 中语义与 fmap 完全一致，日常代码优先写 fmap 或 (<$>)。',
        code: {
          id: 'ch13-filterm-foldm',
          title: '用 Monad 列表推导模拟 filterM 幂集与安全累加',
          description: '在无额外 import 的 Prelude 环境下体验 Kleisli 思路与幂集构造。',
          code: 'let powerset [] = [[]]; powerset (x:xs) = powerset xs >>= (\\ys -> [x:ys, ys]) in powerset [1,2,3]',
          typeQuery: '(>>=)',
          expectedOutput: '[[1,2,3],[2,3],[1,3],[3],[1,2],[2],[1],[]]',
        },
      },
      {
        heading: '用 Maybe / Either + foldM 重构安全 RPN 计算器',
        content: [
          '回到第十章的 RPN 计算器：当时若用户输入非法数字（如 "1 2 foo +"）或栈元素不足，read 与不完备模式会直接触发运行时崩溃。',
          '引入 safeRead（基于 reads）与 Maybe / Either 之后，只需把步进函数类型升级为 [Double] -> String -> Maybe [Double] 并交由 foldM 驱动，所有解析错误、栈下溢与末尾多余元素都会被静态捕获并优雅返回 Nothing（或 Left 错误说明）！',
        ],
        keyPoints: [
          'Either String 相比 Maybe 更适合生产校验：它在短路的同时完整保留了具体错误诊断消息',
          '从 foldl 平滑升级到 foldM，展示了高阶抽象在需求演进时的复用威力',
        ],
        code: {
          id: 'ch13-safe-rpn-either',
          title: 'Either String 驱动的安全求值管道',
          description: '按步执行带错误信息的计算链，任一步失败立刻返回精确错误原因。',
          code: 'let safeDiv x 0 = Left "除零错误"; safeDiv x y = Right (x / y); safeSqrt x = if x < 0 then Left "负数无法开平方" else Right (sqrt x) in (Right 100 >>= (`safeDiv` 4) >>= safeSqrt, Right (-16) >>= safeSqrt >>= (`safeDiv` 2))',
          typeQuery: 'either',
          expectedOutput: '(Right 5.0,Left "负数无法开平方")',
        },
      },
    ],
    exercises: [
      {
        prompt: '写出用 foldM 实现的安全求和函数 binSmalls :: Int -> Int -> Maybe Int：若当前元素大于 9 则失败返回 Nothing，否则累加并返回 Just (acc + x)。',
        hint: '利用条件表达式返回 Nothing 或 Just (acc + x)，随后即可传给 foldM binSmalls 0 xs。',
        solution: 'binSmalls :: Int -> Int -> Maybe Int\nbinSmalls acc x\n  | x > 9     = Nothing\n  | otherwise = Just (acc + x)',
      },
      {
        prompt: '使用 Kleisli 运算符 (<=<)（或直接用 >>=），将两个安全函数 f x = Just (x + 1) 与 g x = if x > 0 then Just (x * 10) else Nothing 组合为一个新函数 h。',
        hint: '(f <=< g) x 等价于 g x >>= f。',
        solution: 'h :: Int -> Maybe Int\nh x = g x >>= f\n-- 若已 import Control.Monad，可直接写作 h = f <=< g',
      },
    ],
  },

  {
    id: 14,
    slug: 'zippers',
    title: '第十四章：Zippers 数据结构',
    subtitle: '二叉树 Breadcrumbs、列表 Zipper 与不可变局部更新',
    stage: 'monads-structures',
    stageLabel: '第四阶段：Monad 进阶与 Zipper',
    difficulty: '核心难点',
    summary:
      '领略 Gerard Huet 发明的纯函数式数据结构杰作——Zipper：在完全不可变（Immutable）的前提下，通过“当前焦点 + 面包屑（Breadcrumbs）上下文栈”，以 O(1) 时间自由游走与局部修改二叉树、列表乃至虚拟文件系统。',
    learningGoals: [
      '理解为什么普通不可变树只能从根向下修改（O(depth)），而 Zipper 能实现聚焦点的 O(1) 游走与原地感修改',
      '掌握二叉树 Breadcrumbs（LeftCrumb / RightCrumb）如何保存父节点与未走分支的完整上下文',
      '掌握 List Zipper ([a], [a]) 的双向 O(1) 移动模型及文件系统 Zipper 的扩展应用',
    ],
    relatedLab: 'micro',
    hackageRefs: ['maybe-combinators', 'typeclass-monad'],
    sections: [
      {
        heading: '二叉树 Zipper 与面包屑（Breadcrumbs）',
        content: [
          '在纯函数式世界里，数据默认不可变。如果只持有二叉树根节点，每次想修改深层某个叶子节点，都必须从根一路向下寻找并重建整条祖先链。',
          'Zipper 的洞见极为巧妙：把数据结构“拉链式地由内向外翻转”——用一个二元组 (当前聚焦子树, 面包屑列表) 表示整棵树！每当你向左子树下潜（goLeft）时，把原父节点的值与未进入的右子树打包成一块 LeftCrumb 压入面包屑栈顶；向右潜入则压入 RightCrumb。于是回退（goUp）只需弹出栈顶面包屑即可 O(1) 复原父节点！',
        ],
        keyPoints: [
          'Zipper = (当前焦点 Focus, 从焦点回到根的上下文路径 Breadcrumbs)',
          'goLeft、goRight、goUp 与 modify 全部为严格 O(1) 纯函数操作',
          '未经过的兄弟子树保持完全结构共享，不发生任何深拷贝',
        ],
        code: {
          id: 'ch14-list-zipper',
          title: 'List Zipper：双向 O(1) 游走与局部改写',
          description: '用 (前方元素列表, 后方面包屑栈) 实现列表游标的前进、后退与修改焦点元素。',
          code: 'let goForward (x:xs, bs) = (xs, x:bs); goBack (xs, b:bs) = (b:xs, bs); modifyFocus f (x:xs, bs) = (f x : xs, bs); z0 = ([10,20,30,40], []) in goBack (modifyFocus (*10) (goForward (goForward z0)))',
          typeQuery: '(:)',
          expectedOutput: '([20,300,40],[10])',
        },
      },
      {
        heading: '列表 Zipper 与虚拟文件系统焦点模型',
        content: [
          '列表的 Zipper 甚至比树更精炼：type ListZipper a = ([a], [a])。第一项是从当前光标开始向后的列表，第二项是已经越过的左侧元素（以逆序压栈存放）。因此无论向前走一格还是向后退一格，都只是 O(1) 的头部元素搬运，这正是纯函数式文本编辑器光标缓冲区的底层原理。',
          '同理，一个多叉树文件系统（File | Folder Name [FSItem]）的 Zipper 只需在每块面包屑 FSCrumb 中记录“当前目录名、焦点左侧的同级项、焦点右侧的同级项”，就能实现纯不可变的 cd 切换目录、重命名与新建文件！',
        ],
        keyPoints: [
          'List Zipper 的面包屑栈天然逆序，恰好让紧邻光标左侧的元素位于栈顶，实现 O(1) 回退',
          '从代数微积分视角看，Zipper 恰好对应数据类型的“一阶形式导数”（洞 Context）',
        ],
        pitfall:
          '对空子树调用 goLeft 或在根节点调用 goUp 会导致不安全的模式匹配崩溃。生产级 Zipper 应当结合第十二章的 Maybe Monad（goLeft :: Zipper a -> Maybe (Zipper a)），用 >>= 安全串联一整串路径导航！',
        code: {
          id: 'ch14-safe-zipper-monad',
          title: '结合 Maybe Monad 的安全 List Zipper 导航',
          description: '将游走函数升级为返回 Maybe 的安全版本，越界时自动返回 Nothing 而非异常。',
          code: 'let fwd (x:xs, bs) = Just (xs, x:bs); fwd ([], _) = Nothing; bwd (xs, b:bs) = Just (b:xs, bs); bwd (_, []) = Nothing in (Just ([1,2,3], []) >>= fwd >>= fwd >>= bwd, Just ([1], []) >>= fwd >>= fwd)',
          typeQuery: '(>>=)',
          expectedOutput: '(Just ([2,3],[1]),Nothing)',
        },
      },
      {
        heading: '融会贯通：从不可变结构到完整函数式思维',
        content: [
          '走完这十四章，你会发现 Zipper 恰好把全书所有核心概念串成了一条闭环：代数数据类型定义树与面包屑，模式匹配与递归驱动结构变换，高阶辅助算子 (-:) 让流式链式调用清晰易读，而 Maybe Monad 则为每一次越界导航兜底。',
          '建议现在前往「核心概念微实验 → Zipper 可视化」亲手点击 goLeft / goRight / goUp / modify，实时观察树焦点光环与右侧 Breadcrumbs 栈的 O(1) 同步演化！',
        ],
        keyPoints: [
          'ADT 建模 + 纯函数不可变共享 + Typeclass/Monad 组合，构成了 Haskell 工程实践的完整拼图',
          '在微实验室中亲手操作 Zipper 与 Breadcrumbs 是建立空间直觉的最快方式',
        ],
      },
    ],
    exercises: [
      {
        prompt: '给定列表 Zipper 处于状态 ([3, 4, 5], [2, 1])，执行一次 goBack 后状态是什么？再将焦点元素替换为 99 后，如何恢复出完整列表？',
        hint: 'goBack 将面包屑栈顶元素 2 放回前列表头部；恢复完整列表时不断 goBack 直到面包屑为空。',
        solution:
          'goBack 后为 ([2,3,4,5], [1])；修改焦点后为 ([99,3,4,5], [1])；再次 goBack 至面包屑为空得到完整列表 [1,99,3,4,5]。',
      },
      {
        prompt: '为什么二叉树 Zipper 的 LeftCrumb 必须保存右子树（而不需要保存左子树）？',
        hint: '思考当你执行 goLeft 时，左子树去哪儿了。',
        solution:
          '因为左子树已经变成了当前的焦点（Focus），而原父节点的值与未进入的右子树需要暂存在 LeftCrumb 中，以便将来执行 goUp 时重新拼装回完整父节点 Node x focus rightSubtree。',
      },
    ],
  },
];
