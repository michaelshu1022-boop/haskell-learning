import type {
  CodeSnippetTemplate,
  CompletionItem,
  WorkspaceFile,
} from '../types/studio';

const BASE_TIME = 1734739200000;

function makeBuiltInFile(
  id: string,
  name: string,
  description: string,
  content: string,
): WorkspaceFile {
  return {
    id,
    name,
    description,
    content,
    savedContent: content,
    builtIn: true,
    updatedAt: BASE_TIME,
  };
}

export const BUILTIN_STUDIO_FILES: WorkspaceFile[] = [
  makeBuiltInFile(
    'builtin-map',
    '01_MapTransform.hs',
    '使用 map (*2) 逐元素映射列表并可视化转换过程',
    `-- 列表高阶函数：map 将函数逐元素映射到输入列表
-- 试着修改 (*2) 为 (+10) 或 (\\x -> x * x)，按 Ctrl+Enter 实时观察动画
map (*2) [1, 2, 3]`,
  ),
  makeBuiltInFile(
    'builtin-filter',
    '02_FilterEven.hs',
    '使用 filter even 逐项判定谓词并剔除未通过元素',
    `-- 谓词筛选：filter 仅保留使谓词返回 True 的元素
-- 也可尝试改为 filter (>3) [1, 2, 3, 4, 5, 6]
filter even [1, 2, 3, 4, 5, 6]`,
  ),
  makeBuiltInFile(
    'builtin-fold',
    '03_FoldCompare.hs',
    '对比 foldr 右结合与 foldl / foldl\' 左结合累加归约',
    `-- 折叠归约：观察右结合 foldr 与左结合 foldl / foldl' 的差异
-- 也可以把下面这一行替换为：
--   foldl (+) 0 [1, 2, 3, 4]
--   foldl' (+) 0 [1, 2, 3, 4]
--   foldr (-) 0 [1, 2, 3, 4]
foldr (+) 0 [1, 2, 3, 4]`,
  ),
  makeBuiltInFile(
    'builtin-pipeline',
    '04_ComposePipeline.hs',
    '函数组合 (.) 构建多阶段数据转换管道',
    `-- 多阶段函数组合管道：数据从右向左依次流经 filter even 与 map (+1)
-- 试着修改区间 [1..6] 或切换为 odd / (*3)
(map (+1) . filter even) [1..6]`,
  ),
  makeBuiltInFile(
    'builtin-comprehension',
    '05_ListComprehension.hs',
    '列表推导生成、守卫过滤与表达式变换',
    `-- 列表推导（List Comprehension）：生成器 + 守卫过滤 + 变换
-- 等价于 map (\\x -> x * x) (filter odd [1..5])
[x * x | x <- [1..5], odd x]`,
  ),
  makeBuiltInFile(
    'builtin-recursion',
    '06_RecursionQSort.hs',
    '经典函数式递归：快速排序 qsort 与阶乘 factorial',
    `-- 声明式快速排序：以首元素为枢轴，分治排序左右子列表
qsort :: Ord a => [a] -> [a]
qsort []     = []
qsort (p:xs) = qsort [x | x <- xs, x <= p] ++ [p] ++ qsort [x | x <- xs, x > p]

-- 也可尝试把最后一行改为 factorial 4（先取消下方注释）
-- factorial 0 = 1
-- factorial n = n * factorial (n - 1)
qsort [3, 1, 4, 1, 5]`,
  ),
  makeBuiltInFile(
    'builtin-lazy-zip',
    '07_LazyAndZip.hs',
    'zipWith 双向对齐归约与 take 惰性无限流按需拉取',
    `-- zipWith 将两个列表逐位配对并应用二元函数
-- 也可把最后一行替换为惰性无限流示例：take 5 [1..]
zipWith (+) [1, 2, 3] [10, 20, 30]`,
  ),
];

export const STUDIO_SNIPPETS: CodeSnippetTemplate[] = [
  // 1. 列表高阶函数
  {
    id: 'snip-map-double',
    title: 'map 逐元素翻倍',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '将一元函数 (*2) 映射到列表每个元素。',
    badge: 'map',
    code: 'map (*2) [1, 2, 3]',
  },
  {
    id: 'snip-filter-even',
    title: 'filter 筛选偶数',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '按谓词 even 保留通过项并剔除奇数。',
    badge: 'filter',
    code: 'filter even [1, 2, 3, 4, 5, 6]',
  },
  {
    id: 'snip-zipwith-add',
    title: 'zipWith 逐位相加',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '将两个列表对应位置的元素两两相加。',
    badge: 'zipWith',
    code: 'zipWith (+) [1, 2, 3] [10, 20, 30]',
  },

  // 2. 折叠 Fold
  {
    id: 'snip-foldr-sum',
    title: 'foldr 右结合求和',
    category: 'folds',
    categoryLabel: '折叠 Fold',
    description: '展开为 1 + (2 + (3 + (4 + 0))) 的右结合归约。',
    badge: 'foldr',
    code: 'foldr (+) 0 [1, 2, 3, 4]',
  },
  {
    id: 'snip-foldl-thunk',
    title: 'foldl 左结合 Thunk 链',
    category: 'folds',
    categoryLabel: '折叠 Fold',
    description: '演示惰性左折叠构建左嵌套 Thunk 表达式链。',
    badge: 'foldl',
    code: 'foldl (+) 0 [1, 2, 3, 4]',
  },
  {
    id: 'snip-foldl-strict',
    title: "foldl' 严格 WHNF 求和",
    category: 'folds',
    categoryLabel: '折叠 Fold',
    description: '每步用 seq 强制规约累加器，避免空间泄漏。',
    badge: "foldl'",
    code: "foldl' (+) 0 [1, 2, 3, 4]",
  },

  // 3. 函数组合与管道
  {
    id: 'snip-compose-pipe',
    title: '筛选偶数后加一管道',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '用 (.) 组合 filter even 与 map (+1) 形成两阶段管道。',
    badge: '(.)',
    code: '(map (+1) . filter even) [1..6]',
  },
  {
    id: 'snip-dollar-pipe',
    title: '使用 ($) 消除括号嵌套',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '通过右结合应用运算符 ($) 串联列表处理流。',
    badge: '($)',
    code: 'sum . map (*2) . filter (>2) $ [1..6]',
  },

  // 4. 列表推导
  {
    id: 'snip-comp-odd-sq',
    title: '奇数平方列表推导',
    category: 'comprehension',
    categoryLabel: '列表推导',
    description: '从 [1..5] 中筛出奇数并求平方。',
    badge: '[x | ...]',
    code: '[x * x | x <- [1..5], odd x]',
  },
  {
    id: 'snip-comp-pyth',
    title: '勾股三元组推导',
    category: 'comprehension',
    categoryLabel: '列表推导',
    description: '多生成器与守卫找出周长为 24 的直角三角形。',
    badge: '经典 LYAH',
    code: '[(a, b, c) | c <- [1..10], b <- [1..c], a <- [1..b], a^2 + b^2 == c^2, a + b + c == 24]',
  },

  // 5. 递归与模式匹配
  {
    id: 'snip-factorial',
    title: '阶乘递归（模式匹配）',
    category: 'recursion',
    categoryLabel: '递归与模式匹配',
    description: '展示递归展开与逐层回溯求值的调用栈过程。',
    badge: 'factorial',
    code: `factorial :: Int -> Int
factorial 0 = 1
factorial n = n * factorial (n - 1)

factorial 4`,
  },
  {
    id: 'snip-qsort',
    title: '声明式快速排序 qsort',
    category: 'recursion',
    categoryLabel: '递归与模式匹配',
    description: 'LYAH 经典三行快速排序，直观展示分治合并。',
    badge: 'qsort',
    code: `qsort :: Ord a => [a] -> [a]
qsort []     = []
qsort (p:xs) = qsort [x | x <- xs, x <= p] ++ [p] ++ qsort [x | x <- xs, x > p]

qsort [3, 1, 4, 1, 5]`,
  },

  // 6. Maybe / Either
  {
    id: 'snip-maybe-bind',
    title: 'Maybe 安全除法链 (>>=)',
    category: 'maybe-either',
    categoryLabel: 'Maybe / Either',
    description: '在 Maybe 上下文中安全串联可能失败的除法计算。',
    badge: 'Maybe',
    code: `safeDiv :: Int -> Int -> Maybe Int
safeDiv _ 0 = Nothing
safeDiv x y = Just (div x y)

Just 48 >>= (\\x -> safeDiv x 4) >>= (\\y -> safeDiv y 3)`,
  },
  {
    id: 'snip-either-branch',
    title: 'Either 携带错误原因分支',
    category: 'maybe-either',
    categoryLabel: 'Maybe / Either',
    description: '用 fmap 仅变换 Right 成功值，保留 Left 错误信息。',
    badge: 'Either',
    code: '(fmap (*3) (Right 14), fmap (*3) (Left "除数不能为零"))',
  },

  // 7. 惰性求值
  {
    id: 'snip-take-inf',
    title: 'take 5 [1..] 无限流按需拉取',
    category: 'laziness',
    categoryLabel: '惰性求值',
    description: '仅按需强制前 5 个自然数，其余尾部保持 Thunk 休眠。',
    badge: 'Lazy',
    code: 'take 5 [1..]',
  },
  {
    id: 'snip-take-step-inf',
    title: '惰性等差无限流 [2,4..]',
    category: 'laziness',
    categoryLabel: '惰性求值',
    description: '从无限偶数流中按需拉取前 6 项。',
    badge: 'Stream',
    code: 'take 6 [2, 4..]',
  },
];

export const PRELUDE_COMPLETIONS: CompletionItem[] = [
  // Keywords
  { label: 'let', kind: 'keyword', detail: 'let <bindings> in <expr>', doc: '引入局部作用域绑定表达式' },
  { label: 'in', kind: 'keyword', detail: 'keyword', doc: '与 let 配对指定求值主体' },
  { label: 'where', kind: 'keyword', detail: 'keyword', doc: '在函数定义尾部声明局部辅助绑定' },
  { label: 'case', kind: 'keyword', detail: 'case <expr> of ...', doc: '对任意表达式进行模式匹配分支' },
  { label: 'of', kind: 'keyword', detail: 'keyword', doc: '与 case 配对引出分支列表' },
  { label: 'if', kind: 'keyword', detail: 'if <cond> then <a> else <b>', doc: '条件表达式（必须包含 else 分支）' },
  { label: 'then', kind: 'keyword', detail: 'keyword', doc: '条件为 True 时的求值分支' },
  { label: 'else', kind: 'keyword', detail: 'keyword', doc: '条件为 False 时的求值分支' },
  { label: 'do', kind: 'keyword', detail: 'do-notation', doc: 'Monad 顺序绑定语法糖' },
  { label: 'data', kind: 'keyword', detail: 'data Name = Con ...', doc: '定义代数数据类型 (ADT)' },
  { label: 'type', kind: 'keyword', detail: 'type Alias = Target', doc: '声明类型别名' },
  { label: 'otherwise', kind: 'keyword', detail: 'Bool', doc: '守卫表达式中的默认兜底条件（等价于 True）' },

  // Higher-order & List Prelude Functions
  { label: 'map', kind: 'function', detail: '(a -> b) -> [a] -> [b]', doc: '将函数逐元素应用于列表并保持结构不变' },
  { label: 'filter', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '保留所有使谓词返回 True 的列表元素' },
  { label: 'foldr', kind: 'function', detail: 'Foldable t => (a -> b -> b) -> b -> t a -> b', doc: '右结合折叠，支持惰性流式构造与短路求值' },
  { label: 'foldl', kind: 'function', detail: 'Foldable t => (b -> a -> b) -> b -> t a -> b', doc: '惰性左折叠，大列表易产生 Thunk 堆积' },
  { label: "foldl'", kind: 'function', detail: 'Foldable t => (b -> a -> b) -> b -> t a -> b', doc: '严格左折叠，每步强制 WHNF 保持 O(1) 堆空间' },
  { label: 'foldr1', kind: 'function', detail: '(a -> a -> a) -> [a] -> a', doc: '无初始值的右折叠（要求非空）' },
  { label: 'foldl1', kind: 'function', detail: '(a -> a -> a) -> [a] -> a', doc: '无初始值的左折叠（要求非空）' },
  { label: 'scanl', kind: 'function', detail: '(b -> a -> b) -> b -> [a] -> [b]', doc: '记录每步累加中间值的左扫描' },
  { label: 'scanr', kind: 'function', detail: '(a -> b -> b) -> b -> [a] -> [b]', doc: '记录每步累加中间值的右扫描' },
  { label: 'zip', kind: 'function', detail: '[a] -> [b] -> [(a, b)]', doc: '将两个列表逐位配对成二元组列表' },
  { label: 'zipWith', kind: 'function', detail: '(a -> b -> c) -> [a] -> [b] -> [c]', doc: '用二元函数将两个列表逐位合并' },
  { label: 'take', kind: 'function', detail: 'Int -> [a] -> [a]', doc: '惰性提取列表前 n 个元素（可用于无限列表）' },
  { label: 'drop', kind: 'function', detail: 'Int -> [a] -> [a]', doc: '丢弃列表前 n 个元素并返回剩余部分' },
  { label: 'takeWhile', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '从头开始持续提取元素直至谓词首次为 False' },
  { label: 'dropWhile', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '从头开始丢弃满足谓词的元素' },
  { label: 'head', kind: 'function', detail: '[a] -> a', doc: '返回非空列表的首元素（空列表报错）' },
  { label: 'tail', kind: 'function', detail: '[a] -> [a]', doc: '返回除首元素外的剩余子列表' },
  { label: 'init', kind: 'function', detail: '[a] -> [a]', doc: '返回除末元素外的所有元素' },
  { label: 'last', kind: 'function', detail: '[a] -> a', doc: '返回非空列表的最后一个元素' },
  { label: 'null', kind: 'function', detail: 'Foldable t => t a -> Bool', doc: 'O(1) 判断结构是否为空' },
  { label: 'length', kind: 'function', detail: 'Foldable t => t a -> Int', doc: '计算列表或容器的元素个数' },
  { label: 'reverse', kind: 'function', detail: '[a] -> [a]', doc: '反转有限列表的元素顺序' },
  { label: 'sum', kind: 'function', detail: '(Foldable t, Num a) => t a -> a', doc: '对数值容器求和' },
  { label: 'product', kind: 'function', detail: '(Foldable t, Num a) => t a -> a', doc: '对数值容器求积' },
  { label: 'maximum', kind: 'function', detail: '(Foldable t, Ord a) => t a -> a', doc: '返回非空容器中的最大值' },
  { label: 'minimum', kind: 'function', detail: '(Foldable t, Ord a) => t a -> a', doc: '返回非空容器中的最小值' },
  { label: 'concat', kind: 'function', detail: '[[a]] -> [a]', doc: '将二维列表展平为一维列表' },
  { label: 'concatMap', kind: 'function', detail: '(a -> [b]) -> [a] -> [b]', doc: '先映射为列表再展平（等价于列表 Monad >>=）' },
  { label: 'elem', kind: 'function', detail: 'Eq a => a -> [a] -> Bool', doc: '判断元素是否存在于列表中' },
  { label: 'repeat', kind: 'function', detail: 'a -> [a]', doc: '构造无限重复同一元素的惰性列表' },
  { label: 'replicate', kind: 'function', detail: 'Int -> a -> [a]', doc: '生成包含 n 个相同元素的列表' },
  { label: 'iterate', kind: 'function', detail: '(a -> a) -> a -> [a]', doc: '生成 [x, f x, f (f x), ...] 无限序列' },
  { label: 'even', kind: 'function', detail: 'Integral a => a -> Bool', doc: '判断整数是否为偶数' },
  { label: 'odd', kind: 'function', detail: 'Integral a => a -> Bool', doc: '判断整数是否为奇数' },
  { label: 'id', kind: 'function', detail: 'a -> a', doc: '恒等函数，原样返回输入值' },
  { label: 'const', kind: 'function', detail: 'a -> b -> a', doc: '忽略第二个参数，始终返回第一个参数' },
  { label: 'flip', kind: 'function', detail: '(a -> b -> c) -> b -> a -> c', doc: '交换二元函数的前两个参数顺序' },
  { label: 'not', kind: 'function', detail: 'Bool -> Bool', doc: '布尔逻辑取反' },
  { label: 'abs', kind: 'function', detail: 'Num a => a -> a', doc: '求数值绝对值' },
  { label: 'max', kind: 'function', detail: 'Ord a => a -> a -> a', doc: '返回两个可比较值中较大者' },
  { label: 'min', kind: 'function', detail: 'Ord a => a -> a -> a', doc: '返回两个可比较值中较小者' },
  { label: 'div', kind: 'function', detail: 'Integral a => a -> a -> a', doc: '整数向下取整除法' },
  { label: 'mod', kind: 'function', detail: 'Integral a => a -> a -> a', doc: '整数取模运算' },
  { label: 'fst', kind: 'function', detail: '(a, b) -> a', doc: '提取二元组的第一个分量' },
  { label: 'snd', kind: 'function', detail: '(a, b) -> b', doc: '提取二元组的第二个分量' },
  { label: 'fmap', kind: 'function', detail: 'Functor f => (a -> b) -> f a -> f b', doc: '将纯函数提升进 Functor 上下文执行映射' },
  { label: 'pure', kind: 'function', detail: 'Applicative f => a -> f a', doc: '将纯值包裹进 Applicative 默认上下文' },
  { label: 'return', kind: 'function', detail: 'Monad m => a -> m a', doc: '将纯值包裹进 Monad 上下文（并非提前返回）' },
  { label: 'maybe', kind: 'function', detail: 'b -> (a -> b) -> Maybe a -> b', doc: '安全消除 Maybe，Nothing 时返回默认值' },
  { label: 'either', kind: 'function', detail: '(a -> c) -> (b -> c) -> Either a b -> c', doc: '完备消除 Either 的 Left 与 Right 分支' },
  { label: 'show', kind: 'function', detail: 'Show a => a -> String', doc: '将值序列化为可读字符串' },

  // Types & Constructors
  { label: 'Just', kind: 'type', detail: 'a -> Maybe a', doc: 'Maybe 成功携带值的构造子' },
  { label: 'Nothing', kind: 'type', detail: 'Maybe a', doc: 'Maybe 表示缺失或失败的构造子' },
  { label: 'Left', kind: 'type', detail: 'a -> Either a b', doc: 'Either 惯例用于承载错误信息的左分支' },
  { label: 'Right', kind: 'type', detail: 'b -> Either a b', doc: 'Either 惯例用于承载成功值的右分支' },
  { label: 'True', kind: 'type', detail: 'Bool', doc: '布尔真值' },
  { label: 'False', kind: 'type', detail: 'Bool', doc: '布尔假值' },
  { label: 'Int', kind: 'type', detail: 'Type', doc: '有界机器精度整数类型' },
  { label: 'Bool', kind: 'type', detail: 'Type', doc: '布尔类型（True | False）' },
  { label: 'String', kind: 'type', detail: 'type String = [Char]', doc: '字符列表别名' },
  { label: 'Maybe', kind: 'type', detail: 'Type -> Type', doc: '可选值容器类型' },
  { label: 'Either', kind: 'type', detail: 'Type -> Type -> Type', doc: '双分支结果容器类型' },

  // Operators
  { label: '>>=', kind: 'operator', detail: 'Monad m => m a -> (a -> m b) -> m b', doc: 'Monad 顺序绑定运算符 (bind)' },
  { label: '<$>', kind: 'operator', detail: 'Functor f => (a -> b) -> f a -> f b', doc: 'fmap 的中缀别名' },
  { label: '<*>', kind: 'operator', detail: 'Applicative f => f (a -> b) -> f a -> f b', doc: 'Applicative 上下文函数应用' },
  { label: '++', kind: 'operator', detail: '[a] -> [a] -> [a]', doc: '拼接两个列表' },
];
