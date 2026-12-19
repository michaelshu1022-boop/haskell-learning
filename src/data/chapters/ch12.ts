import type { Chapter } from '../../types/haskell';

export const ch12: Chapter = {
  id: 12,
  slug: 'a-fistful-of-monads',
  partNumber: '第 12 章',
  lyahTitle: 'A Fistful of Monads',
  title: '来看看几种 Monad',
  subtitle: '当后续步骤依赖前一步的值时，用 (>>=) 压平嵌套上下文，并用 do 记法组织 Maybe 与 List 计算',
  stage: 'monads-structures',
  stageLabel: '第四阶段 · Monad 家族与不可变结构',
  difficulty: '核心难点',
  readingMinutes: 30,
  summary:
    '当后续步骤的失败或分支结构取决于前一步解包出的具体值时，fmap 会产生双层嵌套，Applicative 也无法把前值喂给下一步，这正是引入 Monad (>>=) 的直接原因。学完本章后，你能用 (>>=) 与 do 脱糖规则写出 Maybe 短路管道与 List 非确定性搜索（如 Pierre 走钢索与骑士走日），并运用 Monad 三定律与 Kleisli 组合安全重构单子代码。',
  epigraph: {
    quote: 'Monad 不过是在 Applicative 的基础上多了一项本领：允许下一步计算的语境骨架，动态取决于上一步解包出的具体值。',
    source: '《Haskell 趣学指南》第十二章导读',
  },
  learningGoals: [
    '厘清 Functor (fmap)、Applicative (<*>) 与 Monad (>>=) 三者的能力边界，理解 m >>= f == join (fmap f m)',
    '掌握现代 GHC 中 Monad 类型类（return、>>=、>>）的 AMP 层次（Applicative 超类）以及 MonadFail 的职责拆分',
    '通过 Pierre 走钢索（landLeft / landRight / banana）掌握 Maybe Monad 的短路组合',
    '能够将任意 do 代码块机械且准确地脱糖为嵌套的 (>>=) 与 (>>) 表达式',
    '熟练使用 List Monad 与 guard 解决非确定性搜索问题（包括经典国际象棋骑士三步可达问题）',
    '理解并验证 Monad 三定律（左单位元、右单位元、结合律）及其在重构与范畴论中的意义',
  ],
  relatedReduction: 'monad-desugar',
  relatedAnimation: 'functor-applicative-monad',
  relatedLab: 'monad',
  hackageRefs: [
    'typeclass-monad',
    'typeclass-monadfail',
    'monad-join',
    'typeclass-applicative',
    'maybe-combinators',
  ],
  sections: [
    {
      id: 'ch12-why-monad',
      heading: '从 Functor、Applicative 到 Monad：为什么嵌套盒子需要 (>>=)？',
      lead: '把三个类型类的核心签名放在一起对照，就能直接看清 Monad 解决的究竟是什么问题。',
      content: [
        '把三个类型类的核心运算符并排对比：Functor 提供 (<$>) :: (a -> b) -> f a -> f b，用裸露的纯函数改造盒内值；Applicative 提供 (<*>) :: f (a -> b) -> f a -> f b，把盒内函数作用在盒内值上；而 Monad 提供 (>>=) :: m a -> (a -> m b) -> m b（读作 bind），接收一个带上下文的值 m a，再把它喂给一个“接收普通值 a、返回新上下文 m b”的函数。',
        '为什么 Functor 处理不了 (a -> m b)？试着拿 fmap 把函数 half x = if even x then Just (x `div` 2) else Nothing 映射到 Just 8 上：fmap half (Just 8) 会产出 Just (Just 4) :: Maybe (Maybe Int)，形成了两层嵌套；再映射一次就会变成 Maybe (Maybe (Maybe Int))。我们需要一个“压平函数” join :: Monad m => m (m a) -> m a，把 Just (Just 4) 压平为 Just 4，把 Just Nothing 压平为 Nothing。而 m >>= f 正是 join (fmap f m) 的合并操作。',
        '再看 Monad 类型类的现代定义（GHC 7.10 的 Applicative-Monad Proposal 之后，Applicative 成为 Monad 的超类）：它包含三个方法——核心绑定 (>>=) :: m a -> (a -> m b) -> m b、丢弃前值的顺序串联 (>>) :: m a -> m b -> m b（默认定义为 m >> k = m >>= \\_ -> k），以及注入纯值的 return :: a -> m a（现代默认定义就是 pure）。',
        '值得特别留意的现代 GHC 变化是 fail 的去向：在旧版《Haskell 趣学指南》中，fail :: String -> m a 曾属于 Monad 类型类，但这导致许多不会失败的 Monad（如 Identity、Reader、State）被迫用 error 崩溃实现 fail。自 GHC 8.8（base 4.13）起，fail 已正式拆分到独立的 Control.Monad.Fail.MonadFail 类型类中，只有支持安全失败的 Monad（如 Maybe 返回 Nothing、List 返回 []）才实现它。',
      ],
      embedAnimation: 'functor-applicative-monad',
      imperativeContrast: {
        title: '三层抽象的能力差异一览',
        imperativeLabel: '按需求逐级升级',
        imperative: `-- 1) 只需要改盒子里面的值，不会新产生失败/分支：
fmap (*2) (Just 5)                    -- Just 10

-- 2) 多个彼此独立的盒子组合在一起：
(+) <$> Just 3 <*> Just 5             -- Just 8

-- 3) 错误尝试：用 fmap 套入一个会返回 Maybe 的函数：
fmap (\\x -> Just (x + 1)) (Just 5)   -- Just (Just 6)  <-- 产生双层嵌套`,
        haskell: `-- 4) Monad 的 (>>=) 边映射边压平，支持动态决定下一步是否失败：
Just 5 >>= (\\x -> if x > 0 then Just (x + 1) else Nothing)
-- 结果: Just 6

-- 恒等式：
join (fmap f m) == (m >>= f)`,
        insight:
          '能用 Functor 就不用 Applicative，能用 Applicative 就不用 Monad——越弱的抽象暴露的静态结构越多，越容易分析、并行与推理。',
      },
      derivation: {
        title: '推导：fmap 产生双层嵌套 vs (>>=) 压平为单层',
        steps: [
          {
            expression: 'half x = if even x then Just (x `div` 2) else Nothing',
            note: '一个接收普通整数、但可能失败并返回 Maybe Int 的函数。',
          },
          {
            expression: 'fmap half (Just 8)  ==>  Just (half 8)  ==>  Just (Just 4)',
            note: '仅用 fmap 会把新产生的 Maybe 套在原有的 Just 内部，类型膨胀为 Maybe (Maybe Int)。',
          },
          {
            expression: 'join (Just (Just 4))  ==>  Just 4',
            note: 'join 拆掉外层壳，恢复为单层 Maybe Int。',
          },
          {
            expression: 'Just 8 >>= half >>= half  ==>  Just 4 >>= half  ==>  Just 2',
            note: '使用 (>>=) 可以任意串联 half，无论连多少步，结果始终保持单层 Maybe Int。',
          },
          {
            expression: 'Just 8 >>= half >>= half >>= half >>= half  ==>  Just 1 >>= half  ==>  Nothing',
            note: '一旦某一步遇到奇数 1 返回 Nothing，后续所有步骤自动短路。',
          },
        ],
      },
      keyPoints: [
        '核心等价关系：m >>= f == join (fmap f m)，同时 join mm == mm >>= id',
        '在现代 GHC 中，Applicative 是 Monad 的超类，因此所有 Monad 自动都是 Functor 与 Applicative',
        'return 在 Haskell 中只是“把纯值装入最小语境（即 pure）”，与 C/Java/Python 里的提前退出函数语句毫无关系',
      ],
      pitfall: {
        title: '初学头号误区：把 Haskell 的 return 当作提前结束控制流',
        body: '受命令式语言习惯影响，许多初学者以为在 do 块中间写一行 return "stop" 就会立即跳出函数并返回 Just "stop"。实际上 return "stop" 只是构造了一个携带值的纯 Monad 动作，在 do { return "stop"; Just "still here" } 中脱糖为 return "stop" >> Just "still here"，前一个值被 (>>) 丢弃，最终求值结果是 Just "still here"。',
        wrongCode: '-- 误以为 return "stop" 会中断执行：\ndo { return "stop"; Just "still here" }  -- 实际结果: Just "still here"',
        rightCode: '-- 若想在 Maybe 中中止，应返回 Nothing（或用 if/guard 控制分支）：\ndo { Nothing; Just "still here" }        -- 结果: Nothing',
      },
      code: {
        id: 'ch12-fmap-join-bind',
        title: '直观对比 fmap 嵌套、join 压平与 (>>=) 链式求值',
        description: '对 Just 20 连续做整除 2 操作，对比 fmap 产生的双层 Just 与 (>>=) 的扁平短路。',
        code: `let half x = if even x then Just (x \`div\` 2) else Nothing
    nested = fmap half (Just 20)
    flattened = join nested
    chainOk = Just 20 >>= half >>= half
    chainFail = Just 20 >>= half >>= half >>= half
in (nested, flattened, chainOk, chainFail)`,
        typeQuery: 'join',
        expectedOutput: '(Just (Just 10),Just 10,Just 5,Nothing)',
      },
    },
    {
      id: 'ch12-pierre-tightrope',
      heading: '经典案例：Pierre 走钢索（含香蕉皮短路）',
      lead: '如果每走一步都可能失衡坠落，如何把一连串可能失败的动作串成一条无需重复判空的管道？',
      content: [
        '《Haskell 趣学指南》用走钢索演员 Pierre 的例子来说明 Maybe Monad 的短路机制。Pierre 手持一根长平衡杆，杆的左右两侧不时会有小鸟停落或飞走。我们可以用二元组 type Pole = (Birds, Birds) 表示左右两侧当前的鸟数。',
        '规则很明确：只要左右鸟数之差的绝对值严格小于 4（即 abs (left - right) < 4），Pierre 就能保持平衡；一旦差距达到 4 或以上，就会立刻失衡坠落。因此，左侧落鸟函数 landLeft :: Birds -> Pole -> Maybe Pole 与右侧落鸟函数 landRight :: Birds -> Pole -> Maybe Pole 都返回 Maybe Pole：安全时返回 Just 新状态，失衡时返回 Nothing。',
        '现在考虑连续发生五次落鸟事件，而且中间还可能踩到一块必然让人滑倒的香蕉皮 banana :: Pole -> Maybe Pole（banana _ = Nothing）。在没有 Monad 之前，必须在每一步之后手动写繁琐的 case ... of Nothing -> Nothing; Just pole -> ...。',
        '借助 Maybe 的 (>>=) 实例（Nothing >>= _ = Nothing; Just x >>= f = f x），整段过程可以直接写成一条从左向右的管道：return (0,0) >>= landLeft 1 >>= landRight 4 >>= landLeft (-1) >>= landRight (-2)。更关键的是，哪怕最后算总账左右只差 2 只鸟，只要中途某一步曾经失衡（例如 (1, 4) 之后左侧飞走 1 只变成 (0, 4)，差值达到 4），Nothing 就会把后续所有操作全部短路，不会让已经坠落的 Pierre 在后续步骤里“恢复平衡”。',
      ],
      embedReduction: 'monad-desugar',
      imperativeContrast: {
        title: '多步可失败操作：层层空指针防御 vs Maybe (>>=) 流水线',
        imperativeLabel: '命令式提前判空样板',
        imperative: `let pole = [0, 0];
pole = landLeft(1, pole);
if (pole === null) return null;
pole = landRight(4, pole);
if (pole === null) return null;
pole = banana(pole);
if (pole === null) return null;
pole = landLeft(1, pole);
return pole;`,
        haskell: `-- Maybe Monad 自动接管每一步的 Nothing 短路传播：
return (0, 0)
  >>= landLeft 1
  >>= landRight 4
  >>= banana
  >>= landLeft 1
-- 或直接用 (>>) 丢弃前值并强行注入失败：
return (0, 0) >>= landLeft 1 >> Nothing >>= landRight 1`,
        insight:
          '对照上方的「等式归约步进器」：每一次 (>>=) 都是一条带短路的化简规则——上游送来 Just 就解包送进下一步；上游送来 Nothing 就直接短路到终点，省去重复判空。',
      },
      derivation: {
        title: '轨迹追踪：为什么中途失衡后即便最后总数平衡仍是 Nothing？',
        steps: [
          {
            expression: 'return (0,0) >>= landLeft 1 >>= landRight 4 >>= landLeft (-1) >>= landRight (-2)',
            note: '注意中途 (1,4) 差 3 仍安全，但下一步变为 (0,4) 差 4 时会触发失衡。',
          },
          {
            expression: 'Step 1: Just (0,0) >>= landLeft 1  ==>  Just (1,0)',
            note: '|1 - 0| = 1 < 4，保持平衡。',
          },
          {
            expression: 'Step 2: Just (1,0) >>= landRight 4  ==>  Just (1,4)',
            note: '|1 - 4| = 3 < 4，仍在允许范围内。',
          },
          {
            expression: 'Step 3: Just (1,4) >>= landLeft (-1)  ==>  Nothing',
            note: '左侧飞走 1 只变成 (0,4)，|0 - 4| = 4 不小于 4，Pierre 坠落。',
          },
          {
            expression: 'Step 4: Nothing >>= landRight (-2)  ==>  Nothing',
            note: '即使右侧随后飞走 2 只本可变成 (0,2)，Nothing 短路规则保证已坠落状态不可逆转。',
          },
        ],
      },
      keyPoints: [
        '在 Maybe Monad 中，(>>) 可直接用来模拟无条件失败（相当于踩到香蕉皮）：Just (1,0) >> Nothing == Nothing',
        '用 return (0,0) 作为起点比硬编码 Just (0,0) 更具多态性，将来换用 Either String 追踪失衡原因时起点代码无需改动',
        '纯函数 (-:) x f = f x 只负责普通值传参，而 (>>=) 才是带“失败记忆”的语境管道',
      ],
      pitfall: {
        title: '易错点：把所有落鸟变化量直接加总，忽略中间步骤的不变量检查',
        body: '如果跳过每步的 Maybe 校验，直接把左、右变化量分别累加得到 (1 - 1, 4 - 2) = (0, 2)，最终检查 abs (0 - 2) < 4 会错误返回 Just (0, 2)，完全掩盖了第 3 步处于 (0, 4) 时已经坠落的事实。正如账户余额不能中途透支后再补平，逐步 (>>=) 绑定才能守护每一步的不变量。',
        wrongCode: '-- 错误：只检查最终净值，漏掉中途 (0,4) 失衡，错得 Just (0, 2)\nlet (l, r) = (1 + (-1), 4 + (-2))\nin if abs (l - r) < 4 then Just (l, r) else Nothing',
        rightCode: '-- 正确：每一步都经由 Maybe (>>=) 校验，第 3 步即短路为 Nothing\nreturn (0, 0) >>= landLeft 1 >>= landRight 4 >>= landLeft (-1) >>= landRight (-2)',
      },
      code: {
        id: 'ch12-pierre-full',
        title: 'Pierre 走钢索全场景模拟（安全、失衡、香蕉皮）',
        description: '对比安全走完全程、中途短暂失衡（最终总和看似平衡）与踩到 banana 香蕉皮三种情形。',
        code: `let landLeft n (l, r)  = if abs ((l + n) - r) < 4 then Just (l + n, r) else Nothing
    landRight n (l, r) = if abs (l - (r + n)) < 4 then Just (l, r + n) else Nothing
    banana _           = Nothing
    safeWalk   = return (0, 0) >>= landLeft 2 >>= landRight 2 >>= landLeft 1
    midFall    = return (0, 0) >>= landLeft 1 >>= landRight 4 >>= landLeft (-1) >>= landRight (-2)
    slipBanana = return (0, 0) >>= landLeft 1 >>= banana >>= landRight 1
in (safeWalk, midFall, slipBanana)`,
        displayCode: `let landLeft n (l, r)
      | abs ((l + n) - r) < 4 = Just (l + n, r)
      | otherwise             = Nothing
    landRight n (l, r)
      | abs (l - (r + n)) < 4 = Just (l, r + n)
      | otherwise             = Nothing
    banana _ = Nothing

    safeWalk =
      return (0, 0) >>= landLeft 2 >>= landRight 2 >>= landLeft 1
    midFall =
      return (0, 0) >>= landLeft 1 >>= landRight 4 >>= landLeft (-1) >>= landRight (-2)
    slipBanana =
      return (0, 0) >>= landLeft 1 >>= banana >>= landRight 1
in (safeWalk, midFall, slipBanana)`,
        typeQuery: '(>>=)',
        expectedOutput: '(Just (3,2),Nothing,Nothing)',
      },
      extraCodes: [
        {
          id: 'ch12-pierre-seq-op',
          title: '用 (>>) 替代 banana 直接注入短路信号',
          description: '验证 m >> Nothing 与 m >>= banana 的等价短路行为。',
          code: `let landLeft n (l, r) = if abs ((l + n) - r) < 4 then Just (l + n, r) else Nothing
in (return (0,0) >>= landLeft 2 >> Nothing >>= landLeft 1, Just 3 >> Just 9)`,
          displayCode: `let landLeft n (l, r) =
      if abs ((l + n) - r) < 4 then Just (l + n, r) else Nothing
in ( return (0, 0) >>= landLeft 2 >> Nothing >>= landLeft 1
   , Just 3 >> Just 9
   )`,
          typeQuery: '(>>)',
          expectedOutput: '(Nothing,Just 9)',
        },
      ],
    },
    {
      id: 'ch12-do-desugaring',
      heading: 'do 记法逐层脱糖：看清语法糖背后的 (>>=) 与 MonadFail',
      lead: 'do 代码块不是命令式后门，而是编译器按三条固定规则机械翻译为 (>>=) 与 (>>) 的语法糖。',
      content: [
        '当一个计算需要同时引用前面多步解包出的变量时，手写多层嵌套的 Lambda（Just 3 >>= (\\x -> Just "!" >>= (\\y -> Just (show x ++ y)))）很快会向右缩进。为此，Haskell 提供了可读性更高的 do 记法——不仅适用于第九章的 IO，同样适用于所有 Monad。',
        '理解 do 记法的关键是掌握三条机械脱糖（Desugaring）规则：第一，绑定行 x <- expr; rest 脱糖为 expr >>= (\\x -> rest)；第二，无绑定动作行 expr; rest 脱糖为 expr >> rest；第三，局部纯绑定 let a = e; rest 脱糖为 let a = e in rest（注意 do 块内的 let 不写 in）。',
        '还有一个重要细节：如果在 do 块里对 <- 左侧写了可能匹配失败的模式，例如 (x:xs) <- Just ""（把空字符串匹配为非空列表），编译器不会直接让程序抛异常崩溃，而是把这行脱糖为带兜底分支的 case，并在模式失配时自动调用 MonadFail 的 fail。对 Maybe 而言 fail _ = Nothing，对 List 而言 fail _ = []，模式失配就被转成了上下文内的正常失败值。',
      ],
      derivation: {
        title: '逐行脱糖对照：do 记法 ↔ 嵌套 (>>=) 链',
        steps: [
          {
            expression: 'do { x <- Just 3; y <- Just "!"; let s = show x ++ y; Just s }',
            note: '原始 do 块：同时使用两次 <- 解包与一次纯 let 绑定。',
          },
          {
            expression: 'Just 3 >>= (\\x -> do { y <- Just "!"; let s = show x ++ y; Just s })',
            note: '第一行 x <- Just 3 脱糖为外层 >>= 与匿名函数 \\x -> ...。',
          },
          {
            expression: 'Just 3 >>= (\\x -> Just "!" >>= (\\y -> do { let s = show x ++ y; Just s }))',
            note: '第二行 y <- Just "!" 脱糖为内层 >>= 与 \\y -> ...（此时 x 与 y 均在作用域内）。',
          },
          {
            expression: 'Just 3 >>= (\\x -> Just "!" >>= (\\y -> let s = show x ++ y in Just s))',
            note: '第三行纯绑定 let s = ... 转为标准 let ... in ... 表达式。',
          },
          {
            expression: '最终求值 ==> Just "3!"（若任一处换成 Nothing，整条链立刻短路返回 Nothing）',
            note: 'do 记法与显式 >>= 在编译结果上完全等价。',
          },
        ],
      },
      keyPoints: [
        '三条规则：提取上下文值用 <-（转 >>=），忽略值仅串联上下文用裸行（转 >>），纯计算用 let（转 let-in）',
        'do 块的最后一行不能是 <- 绑定，必须是一个直接返回目标 Monad 类型 m b 的表达式',
        'do 块中写 Nothing 单独占一行（如 Pierre 踩香蕉皮），脱糖后就是 ... >> Nothing >> ...，直接短路',
      ],
      pitfall: {
        title: '易错点：在 do 块中给纯值误用 <-，或给上下文值误用 let',
        body: '<- 的右侧必须是与当前 do 块同类型的 Monad 动作（如 Maybe a）；写 x <- 3 会触发 GHC 编译错误“No instance for (Num (Maybe a))”（编译器试图把字面量 3 当作 Maybe 类型）。反之，如果用 let x = Just 42，那么 x 的类型仍是 Maybe Int 而不是解包后的 Int。',
        wrongCode: '-- 编译错误：No instance for (Num (Maybe a)) arising from the literal 3\ndo\n  x <- 3\n  y <- Just 5\n  return (x + y)',
        rightCode: '-- 正确：纯值用 let，Maybe 动作才用 <- 解包\ndo\n  let x = 3\n  y <- Just 5\n  return (x + y)   -- 结果: Just 8',
      },
      code: {
        id: 'ch12-do-vs-bind',
        title: '验证 do 记法与显式 (>>=) 脱糖结果完全等价',
        description: '用 do 块重写 Pierre 走钢索与双变量解包，并与手工脱糖后的 (>>=) 版本直接比对。',
        code: `let fooDo = do
      x <- Just 3
      y <- Just "!"
      Just (show x ++ y)
    fooBind = Just 3 >>= (\\x -> Just "!" >>= (\\y -> Just (show x ++ y)))
    landL n (l, r) = if abs ((l + n) - r) < 4 then Just (l + n, r) else Nothing
    landR n (l, r) = if abs (l - (r + n)) < 4 then Just (l, r + n) else Nothing
    routine = do
      start  <- return (0, 0)
      first  <- landL 2 start
      second <- landR 2 first
      landL 1 second
in (fooDo, fooDo == fooBind, routine)`,
        typeQuery: '(>>=)',
        expectedOutput: '(Just "3!",True,Just (3,2))',
      },
    },
    {
      id: 'ch12-list-knight',
      heading: 'List Monad、guard 剪枝与骑士走日（Knight\'s Quest）',
      lead: '如果 Maybe 代表“0 个或 1 个结果”，那么列表 [] 作为 Monad 就代表“同时在所有分支中探索 0 个、1 个或多个结果”。',
      content: [
        '列表 [] 的 Monad 实例非常简短：return x = [x]（把确定值放进单元素列表），xs >>= f = concat (map f xs)（对当前每个可能取值分别展开出下一步结果列表，再用 concat 压平成一维列表），而失败值 fail _ = []（空列表代表“此路不通，该分支被剪除”）。',
        '有了这层视角，第二章学过的列表推导式 [(n, ch) | n <- [1,2], ch <- [\'a\',\'b\']]，在底层其实就是 List Monad 的 do 记法语法糖。那么推导式里的过滤条件（如 x > 5）在 Monad 里对应什么？答案是 Control.Monad.guard :: Alternative f => Bool -> f ()。',
        'guard 的实现很直接：当布尔条件为 True 时，它返回 [()]（一个装有单元值的单元素列表，让后续 (>>) 继续执行）；当条件为 False 时，它返回 []（空列表，与后续任何列表做 concatMap 都变成空列表 []），从而在非确定性搜索中剪除不合法分支。',
        '国际象棋“骑士走日（Knight\'s Quest）”是 List Monad 的典型示例。棋盘坐标为 (列 c, 行 r)（1..8），骑士每一步可以走 8 个“日”字方向。只要把合法单步跳法写成一个非确定性函数 moveKnight :: (Int, Int) -> [(Int, Int)]，从起点出发走三步所能到达的全部位置只需一行：in3 start = return start >>= moveKnight >>= moveKnight >>= moveKnight。无需手写三重循环或临时队列，List Monad 会自动把所有 3 步分支展开并压平。',
      ],
      imperativeContrast: {
        title: '三步可达位置搜索：三重嵌套循环 vs List Monad 三连 (>>=)',
        imperativeLabel: '命令式三重嵌套循环',
        imperative: `const reached = [];
for (const p1 of moveKnight(start)) {
  for (const p2 of moveKnight(p1)) {
    for (const p3 of moveKnight(p2)) {
      reached.push(p3);
    }
  }
}
return reached.some(([c, r]) => c === end[0] && r === end[1]);`,
        haskell: `-- 非确定性计算直接串联：
in3 :: KnightPos -> [KnightPos]
in3 start = return start >>= moveKnight >>= moveKnight >>= moveKnight

canReachIn3 :: KnightPos -> KnightPos -> Bool
canReachIn3 start end = end \`elem\` in3 start`,
        insight:
          'List Monad 把“遍历分支 + 收集结果 + 剪枝回溯”这一控制流模式抽象为 (>>=) 与 guard。调用者只需描述单步转移规则，多步搜索通过串联即可得到。',
      },
      derivation: {
        title: '推导：列表 (>>=) 如何展开为笛卡尔积与 guard 剪枝',
        steps: [
          {
            expression: '[1, 2] >>= (\\n -> [\'a\', \'b\'] >>= (\\ch -> return (n, ch)))',
            note: 'List Monad 版本的嵌套配对，完全等价于 do { n <- [1,2]; ch <- "ab"; return (n,ch) }。',
          },
          {
            expression: 'concat [[\'a\',\'b\'] >>= (\\ch -> [(1,ch)]), [\'a\',\'b\'] >>= (\\ch -> [(2,ch)])]',
            note: '外层 >>= 对 1 和 2 分别映射再 concat。',
          },
          {
            expression: 'concat [[(1,\'a\'), (1,\'b\')], [(2,\'a\'), (2,\'b\')]]  ==>  [(1,\'a\'),(1,\'b\'),(2,\'a\'),(2,\'b\')]',
            note: '内层展平后再与外层展平，结果与列表推导式一致。',
          },
          {
            expression: 'guard (5 > 2) >> return "cool"  ==>  [()] >> ["cool"]  ==>  ["cool"]',
            note: '条件为真时 guard 产出 [()] 放行；若条件为假则产出 []，[] >> ["cool"] == [] 完成剪枝。',
          },
        ],
      },
      keyPoints: [
        '在 List Monad 中：return x = [x]，xs >>= f = concatMap f xs，mzero / empty = []',
        'guard True == [()]（保留当前分支），guard False == []（剪除当前分支）',
        '骑士走日案例中，若想走任意 n 步，只需在第 13 章学完 Kleisli 组合 (<=<) 后把 n 个 moveKnight 折叠组合起来',
      ],
      code: {
        id: 'ch12-knight-quest',
        title: '骑士走日（Knight\'s Quest）：三步可达性求解',
        description: '定义单步骑士走法 moveKnight，通过三次 (>>=) 推导从 (6,2) 能否在 3 步内抵达 (6,1) 与 (7,3)。',
        code: `let moveKnight (c, r) = do
      (c', r') <- [(c+2,r-1),(c+2,r+1),(c-2,r-1),(c-2,r+1),(c+1,r-2),(c+1,r+2),(c-1,r-2),(c-1,r+2)]
      guard (c' \`elem\` [1..8] && r' \`elem\` [1..8])
      return (c', r')
    in3 start = return start >>= moveKnight >>= moveKnight >>= moveKnight
    canReachIn3 start end = end \`elem\` in3 start
in (moveKnight (6, 2), canReachIn3 (6, 2) (6, 1), canReachIn3 (6, 2) (7, 3))`,
        displayCode: `let moveKnight (c, r) = do
      (c', r') <-
        [ (c + 2, r - 1), (c + 2, r + 1)
        , (c - 2, r - 1), (c - 2, r + 1)
        , (c + 1, r - 2), (c + 1, r + 2)
        , (c - 1, r - 2), (c - 1, r + 2)
        ]
      guard (c' \`elem\` [1..8] && r' \`elem\` [1..8])
      return (c', r')
    in3 start =
      return start >>= moveKnight >>= moveKnight >>= moveKnight
    canReachIn3 start end = end \`elem\` in3 start
in ( moveKnight (6, 2)
   , canReachIn3 (6, 2) (6, 1)
   , canReachIn3 (6, 2) (7, 3)
   )`,
        typeQuery: 'guard',
        expectedOutput: '([(8,1),(8,3),(4,1),(4,3),(7,4),(5,4)],True,False)',
      },
      extraCodes: [
        {
          id: 'ch12-list-guard-sevens',
          title: '用 List Monad 与 guard 筛选 1..50 中含数字 7 的数',
          description: '复刻 LYAH 的 sevensOnly，演示 guard 在 do 块中的声明式剪枝。',
          code: `let sevensOnly = do
      x <- [1..50]
      guard ('7' \`elem\` show x)
      return x
in sevensOnly`,
          typeQuery: 'guard',
          expectedOutput: '[7,17,27,37,47]',
        },
      ],
    },
    {
      id: 'ch12-monad-laws',
      heading: 'Monad 三定律与范畴论视角：为什么定律是重构的安全网？',
      lead: '和 Functor、Monoid 一样，不是随便写个通过类型检查的 (>>=) 就是合法 Monad——它必须满足三条定律。',
      content: [
        '第一条是左单位元律（Left Identity）：return x >>= f == f x。它要求“把纯值 x 装进最小上下文再喂给 f”，必须和“直接把 x 喂给 f”结果一致。也就是说，return 不能额外夹带副作用（例如对 List 而言 [x] >>= f == f x ++ [] == f x，对 Maybe 而言 Just x >>= f == f x）。',
        '第二条是右单位元律（Right Identity）：m >>= return == m。把一个上下文值拆出来再立刻用 return 原样装回去，结果必须与原值相同，不能在拆装过程中丢失信息或颠倒列表顺序。',
        '第三条是结合律（Associativity）：(m >>= f) >>= g == m >>= (\\x -> f x >>= g)。这条定律在日常编程中很实用——它保证你在 do 代码块中把连续几行抽成独立的辅助函数，或者把嵌套的子 do 块拍平成外层 do 块，程序行为在所有情况下都保持等价。',
        '如果觉得结合律的 Lambda 括号不够直观，可以用 Kleisli 箭头组合算子 (<=<) :: Monad m => (b -> m c) -> (a -> m b) -> a -> m c（定义为 (f <=< g) x = g x >>= f）重写三定律：return <=< f == f，f <=< return == f，以及 (f <=< g) <=< h == f <=< (g <=< h)。在 Kleisli 函数的视角下，Monad 三定律就是第十一章学过的“左单位元、右单位元、结合律”，也就是常说的“Monad 是自函子范畴上的幺半群”的直观工程对应。',
      ],
      derivation: {
        title: '用 Kleisli 组合 (<=<) 对照 Monad 三定律的幺半群结构',
        steps: [
          {
            expression: '左单位元：return x >>= f  ==  f x   <==>   f <=< return == f',
            note: '在右侧先做 return 相当于恒等操作。',
          },
          {
            expression: '右单位元：m >>= return  ==  m   <==>   return <=< f == f',
            note: '在左侧最后做 return 同样相当于恒等操作。',
          },
          {
            expression: '结合律：(m >>= f) >>= g == m >>= (\\x -> f x >>= g)   <==>   (h <=< g) <=< f == h <=< (g <=< f)',
            note: '三条定律直接对应幺半群公理：左单位元、右单位元、结合律。',
          },
        ],
      },
      keyPoints: [
        '左单位元：return x >>= f == f x',
        '右单位元：m >>= return == m',
        '结合律：(m >>= f) >>= g == m >>= (\\x -> f x >>= g)',
        '结合律保障了 do 代码块可以像纯函数一样自由拆解与内联重构而不引入隐性 Bug',
      ],
      pitfall: {
        title: '易错点：把结合律写成 (m >>= f) >>= g == m >>= (f >>= g)',
        body: '注意类型签名：(>>=) 的左侧是上下文值 m a，右侧是函数 (a -> m b)。直接写 m >>= (f >>= g) 时，f 是函数而不是 m a，GHC 会报类型不匹配错误（Couldn\'t match expected type `m b` with actual type `a -> m b`）。必须借助 Lambda 写成 m >>= (\\x -> f x >>= g)，或者使用专门组合 Kleisli 函数的 (>=>) / (<=<)。',
        wrongCode: '-- 编译错误：f 的类型是 a -> m b，不能直接放到 >>= 左侧：\nm >>= (f >>= g)',
        rightCode: '-- 正确写法（Lambda 形式或 Kleisli 算子）：\nm >>= (\\x -> f x >>= g)\n-- 或：m >>= (f >=> g)',
      },
      code: {
        id: 'ch12-monad-laws-check',
        title: '同时在 Maybe 与 List 上检验 Monad 三定律及 Kleisli 结合律',
        description: '验证三条 Monad 定律在 Maybe 与 List 上全部成立，并对比 (>=>) 管道组合。',
        code: `let f x = if x > 0 then Just (x * 2) else Nothing
    g x = Just (x + 3)
    m   = Just 5
    leftId  = (return 5 >>= f) == f 5
    rightId = (m >>= return) == m
    assoc   = ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g))
    kleisli = (f >=> g) 5 == (return 5 >>= f >>= g)
    listAssoc = (([1,2] >>= (\\x -> [x, -x])) >>= (\\y -> [y * 10])) == ([1,2] >>= (\\x -> [x, -x] >>= (\\y -> [y * 10])))
in (leftId, rightId, assoc, kleisli, listAssoc)`,
        displayCode: `let f x = if x > 0 then Just (x * 2) else Nothing
    g x = Just (x + 3)
    m   = Just 5
    leftId  = (return 5 >>= f) == f 5
    rightId = (m >>= return) == m
    assoc   = ((m >>= f) >>= g) == (m >>= (\\x -> f x >>= g))
    kleisli = (f >=> g) 5 == (return 5 >>= f >>= g)
    listAssoc =
      (([1, 2] >>= (\\x -> [x, -x])) >>= (\\y -> [y * 10]))
      == ([1, 2] >>= (\\x -> [x, -x] >>= (\\y -> [y * 10])))
in (leftId, rightId, assoc, kleisli, listAssoc)`,
        typeQuery: '(>=>)',
        expectedOutput: '(True,True,True,True,True)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: 'return 不会中断 do 块',
      detail: 'return 只是将纯值包装成最小上下文（等价于 pure），不是命令式的提前退出语句。',
    },
    {
      title: '不要在 do 块里对所有纯值强行 return + <-',
      detail: '纯计算直接用 let x = expr 绑定即可；只有右侧本身是 Monad 动作时才用 <-。',
    },
    {
      title: '现代 GHC 8.8+ 中 fail 已移至 MonadFail',
      detail: '在 do 块中编写可失败模式匹配（如 (x:xs) <- action）要求目标 Monad 具备 MonadFail 实例。',
    },
    {
      title: '小心区分 (>>=) 与 (<=<) / (>=>)',
      detail: '(>>=) 把“值”喂给“函数”；(>=>) 与 (<=<) 则直接把两个 Kleisli 函数 (a -> m b) 与 (b -> m c) 组合成新函数。',
    },
  ],
  takeaways: [
    '能用 m >>= f == join (fmap f m) 解释 Monad 的核心作用，区分何时用 fmap、何时用 (<*>)、何时必须用 (>>=)。',
    '能将任意包含 <-、无绑定动作行与 let 的 do 代码块手动脱糖为等价的 (>>=)、(>>) 与 let-in 表达式。',
    '理解 Maybe Monad 的逐步短路如何守护中间状态不变量，以及 List Monad 配合 guard 如何实现非确定性搜索与剪枝。',
    '能写出并检验 Monad 三定律（左单位元、右单位元、结合律），并用 Kleisli 算子 (<=<) / (>=>) 组合单子函数。',
  ],
  nextChapterPreview:
    '下一章将在 Maybe 与 List 之外引入真实工程中最常用的四个标准 Monad——Writer、Reader、State 与 Either，并配合 Control.Monad 组合子把日志、配置、状态与错误诊断统一纳入纯函数管道。',
  quizzes: [
    {
      id: 'ch12-q1',
      question: '下面哪段显式 (>>=) 表达式与 do { x <- Just 3; y <- Just 4; return (x + y) } 完全等价？',
      options: [
        'Just 3 >>= Just 4 >>= return (x + y)',
        'Just 3 >>= (\\x -> Just 4 >>= (\\y -> return (x + y)))',
        '(Just 3 >>= \\x -> Just 4) >>= (\\y -> return (x + y))',
        'Just 3 >> Just 4 >> return (3 + 4)',
      ],
      correctIndex: 1,
      hint: '注意第二个变量 y 的作用域必须嵌套在 x 的 Lambda 内部，否则无法同时访问 x 与 y。',
      explanation:
        'do 记法自顶向下逐层嵌套脱糖：x <- Just 3 展开为外层 Just 3 >>= (\\x -> ...)，这样内层的 \\y -> return (x + y) 才能同时捕获 x 和 y。',
      codeCheck: 'Just 3 >>= (\\x -> Just 4 >>= (\\y -> return (x + y)))',
    },
    {
      id: 'ch12-q2',
      question: '在 List Monad 中，表达式 [1, 2, 3] >>= (\\x -> [x, -x]) 的求值结果是？',
      options: [
        '[[1,-1],[2,-2],[3,-3]]',
        '[1,-1,2,-2,3,-3]',
        '[1,2,3,-1,-2,-3]',
        '类型错误，列表不支持 >>=',
      ],
      correctIndex: 1,
      hint: 'List 的 bind 实现为 concat (map f xs)——先对每个元素映射出子列表，再按顺序拍平。',
      explanation:
        'map 产出 [[1,-1],[2,-2],[3,-3]]，随后 List Monad 的压平操作 concat 将其展平为 [1,-1,2,-2,3,-3]。',
      codeCheck: '[1, 2, 3] >>= (\\x -> [x, -x])',
    },
    {
      id: 'ch12-q3',
      question: '在 Pierre 走钢索中，为什么 return (0,0) >>= landLeft 1 >> Nothing >>= landRight 1 最终一定返回 Nothing？',
      options: [
        '因为 landRight 1 本身会使平衡杆失衡',
        '因为 (>>) 忽略左侧成功结果并强行切换到 Nothing，而 Nothing >>= f 永远短路返回 Nothing',
        '因为 return (0,0) 返回的是 Nothing',
        '因为 >> 的优先级高于 >>= 导致右侧先求值',
      ],
      correctIndex: 1,
      hint: '回忆 Maybe 的 bind 定义：Nothing >>= _ = Nothing，以及 m >> k = m >>= \\_ -> k。',
      explanation:
        'landLeft 1 (0,0) 虽返回 Just (1,0)，但紧随其后的 >> Nothing 丢弃该成功状态并强制产出 Nothing；随后 Nothing >>= landRight 1 触发 Maybe 短路规则，直接返回 Nothing。',
    },
  ],
  exercises: [
    {
      prompt: '将 do 代码块手工脱糖为显式的 (>>=) 与 (>>)，并在 GHCi 中验证两者结果一致：\ndo { a <- Just 10; b <- Just 2; if b == 0 then Nothing else Just (a `div` b) }',
      hint: '将每一行 <- 替换为 >>= (\\var -> ...)，并在最内层保留条件分支。',
      solution:
        'Just 10 >>= (\\a -> Just 2 >>= (\\b -> if b == 0 then Nothing else Just (a `div` b)))\n-- 结果: Just 5',
      ghciCode: 'Just 10 >>= (\\a -> Just 2 >>= (\\b -> if b == 0 then Nothing else Just (a `div` b)))',
    },
    {
      prompt: '使用 List Monad 的 do 记法与 guard，找出所有满足 x + y == 10 且 x < y 的正整数对 (x, y)（x, y 均取自 [1..9]）。',
      hint: '先用 x <- [1..9] 与 y <- [1..9] 生成组合，再用 guard (x + y == 10 && x < y) 过滤。',
      solution:
        'do { x <- [1..9]; y <- [1..9]; guard (x + y == 10 && x < y); return (x, y) }\n-- 结果: [(1,9),(2,8),(3,7),(4,6)]',
      ghciCode: 'do { x <- [1..9]; y <- [1..9]; guard (x + y == 10 && x < y); return (x, y) }',
    },
    {
      prompt: '在骑士走日（Knight\'s Quest）问题中，如果不仅想知道能否在 3 步内到达终点，还想打印出完整路径 [[Pos]]，moveKnight 的返回类型应如何调整？',
      hint: '把单个位置 Pos 替换为“走过的路径列表 [Pos]”（头元素为当前位置），每步将新位置用 (:) 压入路径头部。',
      solution:
        '让单步函数接收路径 (pos:history) 并返回 [nextPos : pos : history | nextPos <- moveKnight pos]，再串联三次 >>=，最后筛选 head path == end 并 reverse 即得全部合法路径。',
    },
  ],
};
