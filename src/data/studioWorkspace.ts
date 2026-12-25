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
    "对比 foldr 右结合与 foldl / foldl' 左结合累加归约",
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
  makeBuiltInFile(
    'builtin-map-zip',
    '08_MapZipCompose.hs',
    '两阶段嵌套组合：先 zip 配对两列表，再 map 解构元组相加',
    `-- 两阶段嵌套组合：先用 zip 逐位配对生成二元组，再由 map 解构求和
-- 顶部多阶段数据流将自动拆解 Stage 1 (zip) → Stage 2 (map)
map (\\(a, b) -> a + b) (zip [1, 2, 3] [10, 20, 30])`,
  ),
  makeBuiltInFile(
    'builtin-three-stage',
    '09_ThreeStagePipeline.hs',
    '三阶段函数组合管道：filter even → map (*2) → sum',
    `-- 三阶段函数组合管道：使用 (.) 与 ($) 串联筛选、映射与聚合
-- 自动拆解 Stage 1 (filter) → Stage 2 (map) → Stage 3 (sum)
sum . map (*2) . filter even $ [1..8]`,
  ),
  makeBuiltInFile(
    'builtin-zipwith-nested',
    '10_ZipWithNested.hs',
    '双分支多阶段组合：两路预处理后交由 zipWith (*) 逐位相乘',
    `-- 双分支多阶段组合：左路 map (+1) 与右路 filter odd 各自求值，再由 zipWith (*) 逐位相乘
-- 点击顶部任意阶段即可直接跳转并播放对应步进动画
zipWith (*) (map (+1) [1, 2, 3]) (filter odd [1..6])`,
  ),
  makeBuiltInFile(
    'builtin-partition-group-nub',
    '11_PartitionGroupNub.hs',
    '三阶段展平-排序-相邻分组管道（含 partition / nub 示例）',
    `-- 多阶段列表结构组合：concatMap 展平 → sort 排序 → group 相邻聚簇
-- 也可替换为：
--   partition even $ map (+1) $ takeWhile (<6) [1..10]
--   nub . concatMap (\\x -> [x, x * 2]) . filter (>1) $ [1..4]
group $ sort $ concatMap (\\x -> [x, x \`mod\` 3]) [1..5]`,
  ),
  makeBuiltInFile(
    'builtin-scan-takewhile',
    '12_ScanAndTakeWhile.hs',
    '三阶段边界切片-映射-前缀扫描：takeWhile → map → scanl',
    `-- 嵌套三阶段管道：先按谓词 takeWhile (<6) 截断前缀，再 map (*2)，最后 scanl (+) 0 生成前缀和
-- 也可替换为惰性无限流组合：
--   take 5 . map (*3) . filter odd . iterate (+1) $ 1
scanl (+) 0 (map (*2) (takeWhile (<6) [1..10]))`,
  ),
  makeBuiltInFile(
    'builtin-monad-context',
    '13_MaybeEitherListMonad.hs',
    'Functor / Monad 组合：Maybe / Either 与列表 Monad (>>=)',
    `-- 容器与单子多阶段链：Just 4 先经 >>= 变换，再由 fmap (*10) 提升运算
-- 也可替换为列表 Monad 分支展平或 Either 短路链：
--   [1, 2, 3] >>= (\\x -> [x, x * 10])
--   fmap (*3) (Right 12 >>= (\\x -> if even x then Right (div x 2) else Left "奇数"))
fmap (*10) (Just 4 >>= (\\x -> Just (x + 2)))`,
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
    id: 'snip-partition-even',
    title: 'partition 双轨分流',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '按谓词 even 同时将列表拆分为满足 True 与不满足 False 两路。',
    badge: 'partition',
    code: 'partition even [1..8]',
  },
  {
    id: 'snip-group-sorted',
    title: 'group 相邻相等分组',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '先 sort 排序再由 group 将连续相同元素聚簇为子列表。',
    badge: 'group',
    code: 'group $ sort [3, 1, 2, 1, 3, 2, 2]',
  },
  {
    id: 'snip-span-break',
    title: 'span / break 边界拆分',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '从左向右检测 (<4) 并在首个边界处拆分为 (前缀 fst, 剩余 snd)。',
    badge: 'span',
    code: 'span (<4) [1, 2, 3, 5, 2, 1]',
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
  {
    id: 'snip-concatmap-filter',
    title: '筛选后展平映射',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '先 filter (>1) 筛选，再由 concatMap 展开为两倍长度列表。',
    badge: 'concatMap',
    code: 'concatMap (\\x -> [x, x * 10]) (filter (>1) [1, 2, 3])',
  },
  {
    id: 'snip-nub-dedup',
    title: 'nub 列表保序去重',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '逐步核对已见集合 seen，保留首次出现并剔除重复项。',
    badge: 'nub',
    code: 'nub [1, 2, 1, 3, 2, 4]',
  },
  {
    id: 'snip-sort-list',
    title: 'sort 列表升序排序',
    category: 'higher-order',
    categoryLabel: '列表高阶函数',
    description: '对无序列表执行归并排序并观察重排结果。',
    badge: 'sort',
    code: 'sort [4, 1, 5, 2, 3]',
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
  {
    id: 'snip-scanl-prefix',
    title: 'scanl 前缀和扫描轨迹',
    category: 'folds',
    categoryLabel: '折叠 Fold',
    description: '保留每次左折叠累加器快照，生成完整前缀和列表。',
    badge: 'scanl',
    code: 'scanl (+) 0 [1, 2, 3, 4]',
  },
  {
    id: 'snip-any-shortcircuit',
    title: 'any 短路谓词检测管道',
    category: 'folds',
    categoryLabel: '折叠 Fold',
    description: 'takeWhile → map → any (>10) 观察命中即短路的惰性判定。',
    badge: 'any',
    code: 'any (>10) (map (*2) (takeWhile (<7) [1..10]))',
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
    id: 'snip-map-zip-compose',
    title: '配对后映射组合',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '先 zip 配对生成元组，再由 map 解构元组计算逐项和。',
    badge: 'map + zip',
    code: 'map (\\(a, b) -> a + b) (zip [1, 2, 3] [10, 20, 30])',
  },
  {
    id: 'snip-three-stage-sum',
    title: '三阶段过滤-映射-求和管道',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '通过 (.) 与 ($) 串联 filter even、map (*2) 与 sum。',
    badge: '3-Stage',
    code: 'sum . map (*2) . filter even $ [1..8]',
  },
  {
    id: 'snip-nub-concatmap-compose',
    title: '筛选-展平-去重组合链',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: 'filter (>1) → concatMap → nub 三阶段组合与去重。',
    badge: 'nub . concatMap',
    code: 'nub . concatMap (\\x -> [x, x * 2]) . filter (>1) $ [1..4]',
  },
  {
    id: 'snip-dollar-partition-chain',
    title: '($) 三阶段切片-映射-分流',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '右结合 ($) 串联 takeWhile (<6)、map (+1) 与 partition even。',
    badge: '$ Stack',
    code: 'partition even $ map (+1) $ takeWhile (<6) [1..10]',
  },
  {
    id: 'snip-nested-scanl-chain',
    title: '嵌套调用：过滤-翻倍-扫描',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: 'f (g (h x)) 嵌套拆解 filter even → map (*2) → scanl (+) 0。',
    badge: 'Nested',
    code: 'scanl (+) 0 (map (*2) (filter even [1..8]))',
  },
  {
    id: 'snip-zipwith-dual-branch',
    title: '双分支转换后逐位相乘',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '分别对两路列表执行 map (+1) 与 filter odd，再 zipWith (*) 合并。',
    badge: 'zipWith',
    code: 'zipWith (*) (map (+1) [1, 2, 3]) (filter odd [1..6])',
  },
  {
    id: 'snip-take-rev-map',
    title: '映射-反转-切片三阶段流',
    category: 'composition',
    categoryLabel: '函数组合与管道',
    description: '依次执行 map (*3)、reverse 与 take 4 的多阶段数据流。',
    badge: 'take . rev',
    code: 'take 4 . reverse . map (*3) $ [1..6]',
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
    id: 'snip-either-bind',
    title: 'Either 校验链与 fmap',
    category: 'maybe-either',
    categoryLabel: 'Maybe / Either',
    description: 'Right 经 (>>=) 校验后继续变换，若遇 Left 则自动短路传播。',
    badge: 'Either >>= ',
    code: 'fmap (*3) (Right 12 >>= (\\x -> if even x then Right (div x 2) else Left "奇数"))',
  },
  {
    id: 'snip-list-monad-bind',
    title: 'List Monad 分支展平 (>>=)',
    category: 'maybe-either',
    categoryLabel: 'Maybe / Either',
    description: '列表作为非确定性计算单子，对每项生成多分支并自动展平。',
    badge: 'List >>=',
    code: '[1, 2, 3] >>= (\\x -> [x, x * 10])',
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
    id: 'snip-iterate-pipeline',
    title: 'iterate 无限流多阶段管道',
    category: 'laziness',
    categoryLabel: '惰性求值',
    description: 'iterate (+1) 1 → filter odd → map (*3) 按需拉取前 5 项。',
    badge: 'iterate',
    code: 'take 5 . map (*3) . filter odd . iterate (+1) $ 1',
  },
  {
    id: 'snip-replicate-gen',
    title: 'replicate 重复构造列表',
    category: 'laziness',
    categoryLabel: '惰性求值',
    description: '按指定次数构造包含相同元素的不可变列表。',
    badge: 'replicate',
    code: 'replicate 5 42',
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
  { label: 'partition', kind: 'function', detail: '(a -> Bool) -> [a] -> ([a], [a])', doc: '按谓词将列表拆分为满足与不满足两个子列表组成的二元组' },
  { label: 'group', kind: 'function', detail: 'Eq a => [a] -> [[a]]', doc: '将列表中相邻相等的元素聚簇为子列表序列' },
  { label: 'foldr', kind: 'function', detail: 'Foldable t => (a -> b -> b) -> b -> t a -> b', doc: '右结合折叠，支持惰性流式构造与短路求值' },
  { label: 'foldl', kind: 'function', detail: 'Foldable t => (b -> a -> b) -> b -> t a -> b', doc: '惰性左折叠，大列表易产生 Thunk 堆积' },
  { label: "foldl'", kind: 'function', detail: 'Foldable t => (b -> a -> b) -> b -> t a -> b', doc: '严格左折叠，每步强制 WHNF 保持 O(1) 堆空间' },
  { label: 'foldr1', kind: 'function', detail: '(a -> a -> a) -> [a] -> a', doc: '无初始值的右折叠（要求非空）' },
  { label: 'foldl1', kind: 'function', detail: '(a -> a -> a) -> [a] -> a', doc: '无初始值的左折叠（要求非空）' },
  { label: 'scanl', kind: 'function', detail: '(b -> a -> b) -> b -> [a] -> [b]', doc: '记录每步累加中间值的左扫描' },
  { label: 'scanr', kind: 'function', detail: '(a -> b -> b) -> b -> [a] -> [b]', doc: '记录每步累加中间值的右扫描' },
  { label: 'zip', kind: 'function', detail: '[a] -> [b] -> [(a, b)]', doc: '将两个列表逐位配对成二元组列表' },
  { label: 'zip3', kind: 'function', detail: '[a] -> [b] -> [c] -> [(a, b, c)]', doc: '将三个列表逐位配对成三元组列表' },
  { label: 'zipWith', kind: 'function', detail: '(a -> b -> c) -> [a] -> [b] -> [c]', doc: '用二元函数将两个列表逐位合并' },
  { label: 'unzip', kind: 'function', detail: '[(a, b)] -> ([a], [b])', doc: '将二元组列表拆分为两个独立列表' },
  { label: 'curry', kind: 'function', detail: '((a, b) -> c) -> a -> b -> c', doc: '将接受二元组的函数转换为柯里化二元函数' },
  { label: 'uncurry', kind: 'function', detail: '(a -> b -> c) -> (a, b) -> c', doc: '将柯里化二元函数转换为接受二元组的函数' },
  { label: 'take', kind: 'function', detail: 'Int -> [a] -> [a]', doc: '惰性提取列表前 n 个元素（可用于无限列表）' },
  { label: 'drop', kind: 'function', detail: 'Int -> [a] -> [a]', doc: '丢弃列表前 n 个元素并返回剩余部分' },
  { label: 'takeWhile', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '从头开始持续提取元素直至谓词首次为 False' },
  { label: 'dropWhile', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '从头开始丢弃满足谓词的元素' },
  { label: 'span', kind: 'function', detail: '(a -> Bool) -> [a] -> ([a], [a])', doc: '按谓词拆分为满足前缀与剩余后缀的二元组' },
  { label: 'break', kind: 'function', detail: '(a -> Bool) -> [a] -> ([a], [a])', doc: '在首个满足谓词的元素处将列表拆分为两段' },
  { label: 'splitAt', kind: 'function', detail: 'Int -> [a] -> ([a], [a])', doc: '在位置 n 处将列表拆分为前 n 项与剩余部分' },
  { label: 'head', kind: 'function', detail: '[a] -> a', doc: '返回非空列表的首元素（空列表报错）' },
  { label: 'tail', kind: 'function', detail: '[a] -> [a]', doc: '返回除首元素外的剩余子列表' },
  { label: 'init', kind: 'function', detail: '[a] -> [a]', doc: '返回除末元素外的所有元素' },
  { label: 'last', kind: 'function', detail: '[a] -> a', doc: '返回非空列表的最后一个元素' },
  { label: 'null', kind: 'function', detail: 'Foldable t => t a -> Bool', doc: 'O(1) 判断结构是否为空' },
  { label: 'length', kind: 'function', detail: 'Foldable t => t a -> Int', doc: '计算列表或容器的元素个数' },
  { label: 'reverse', kind: 'function', detail: '[a] -> [a]', doc: '反转有限列表的元素顺序' },
  { label: 'sort', kind: 'function', detail: 'Ord a => [a] -> [a]', doc: '按升序对可比较列表元素执行排序' },
  { label: 'nub', kind: 'function', detail: 'Eq a => [a] -> [a]', doc: '去除列表中重复元素并保留首次出现顺序' },
  { label: 'intersperse', kind: 'function', detail: 'a -> [a] -> [a]', doc: '在列表相邻元素之间插入指定分隔元素' },
  { label: 'sum', kind: 'function', detail: '(Foldable t, Num a) => t a -> a', doc: '对数值容器求和' },
  { label: 'product', kind: 'function', detail: '(Foldable t, Num a) => t a -> a', doc: '对数值容器求积' },
  { label: 'maximum', kind: 'function', detail: '(Foldable t, Ord a) => t a -> a', doc: '返回非空容器中的最大值' },
  { label: 'minimum', kind: 'function', detail: '(Foldable t, Ord a) => t a -> a', doc: '返回非空容器中的最小值' },
  { label: 'and', kind: 'function', detail: 'Foldable t => t Bool -> Bool', doc: '判断布尔容器中所有元素是否全为 True' },
  { label: 'or', kind: 'function', detail: 'Foldable t => t Bool -> Bool', doc: '判断布尔容器中是否存在至少一个 True' },
  { label: 'any', kind: 'function', detail: 'Foldable t => (a -> Bool) -> t a -> Bool', doc: '判断容器中是否存在至少一个满足谓词的元素' },
  { label: 'all', kind: 'function', detail: 'Foldable t => (a -> Bool) -> t a -> Bool', doc: '判断容器中是否所有元素均满足谓词' },
  { label: 'concat', kind: 'function', detail: 'Foldable t => t [a] -> [a]', doc: '将二维列表或可折叠列表序列展平为一维列表' },
  { label: 'concatMap', kind: 'function', detail: 'Foldable t => (a -> [b]) -> t a -> [b]', doc: '先映射为列表再展平（等价于列表 Monad >>=）' },
  { label: 'elem', kind: 'function', detail: '(Foldable t, Eq a) => a -> t a -> Bool', doc: '判断元素是否存在于列表或容器中' },
  { label: 'repeat', kind: 'function', detail: 'a -> [a]', doc: '构造无限重复同一元素的惰性列表' },
  { label: 'replicate', kind: 'function', detail: 'Int -> a -> [a]', doc: '生成包含 n 个相同元素的列表' },
  { label: 'iterate', kind: 'function', detail: '(a -> a) -> a -> [a]', doc: '生成 [x, f x, f (f x), ...] 无限序列' },
  { label: 'cycle', kind: 'function', detail: '[a] -> [a]', doc: '将非空列表无限首尾循环拼接为惰性无限流' },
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
  { label: '.', kind: 'operator', detail: '(b -> c) -> (a -> b) -> a -> c', doc: '函数组合运算符，构建从右向左的数据流管道' },
  { label: '$', kind: 'operator', detail: '(a -> b) -> a -> b', doc: '低优先级右结合应用运算符，减少括号嵌套' },
  { label: ':', kind: 'operator', detail: 'a -> [a] -> [a]', doc: '列表构造运算符 (cons)，O(1) 在表头压入元素' },
  { label: '>>=', kind: 'operator', detail: 'Monad m => m a -> (a -> m b) -> m b', doc: 'Monad 顺序绑定运算符 (bind)' },
  { label: '<$>', kind: 'operator', detail: 'Functor f => (a -> b) -> f a -> f b', doc: 'fmap 的中缀别名' },
  { label: '<*>', kind: 'operator', detail: 'Applicative f => f (a -> b) -> f a -> f b', doc: 'Applicative 上下文函数应用' },
  { label: '++', kind: 'operator', detail: '[a] -> [a] -> [a]', doc: '拼接两个列表' },
];
