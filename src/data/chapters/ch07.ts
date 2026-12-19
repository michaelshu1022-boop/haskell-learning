import type { Chapter } from '../../types/haskell';

export const ch07: Chapter = {
  id: 7,
  slug: 'modules',
  partNumber: '第 07 章',
  lyahTitle: 'Modules',
  title: '模块与标准库生态',
  subtitle: '模块导入、Data.List / Data.Char / Data.Map / Data.Set 选型与自定义模块封装',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 22,
  summary:
    '当代码规模增长后，直接全量导入标准库容易触发符号冲突，而盲目用列表处理查表与去重也会带来 O(n) 甚至 O(n^2) 性能瓶颈。学完本章后，你可以用 qualified 导入规范管理命名空间，按用途检索 Data.List 与 Data.Char，基于复杂度与语义标准切换到 Data.Map / Data.Set，并封装层次化的自定义模块。',
  epigraph: {
    quote: '模块化既在于隐藏内部实现细节，也在于为问题挑选契合其访问模式的标准库数据结构。',
    source: 'Learn You a Haskell for Great Good! · Ch.7',
  },
  learningGoals: [
    '掌握 import、按名导入、hiding 排除与 qualified as 限定导入四种命名空间治理方式',
    '熟练运用 Data.List 的切分、归并、排序、去重与惰性生成工具（intersperse、intercalate、span、break、iterate 等）',
    '使用 Data.Char 的编码转换与字符谓词（ord、chr、toUpper 等）编写凯撒密码与数字和检索',
    '理解关联列表 lookup O(n) 与 Data.Map / Data.Set 平衡树 O(log n) 的性能差异及去重提速技巧',
    '学会使用导出列表与嵌套子模块（Geometry.Sphere 等）组织清晰可复用的自定义模块',
  ],
  hackageRefs: [
    'prelude-map',
    'prelude-filter',
    'foldable-foldl-strict',
    'maybe-combinators',
    'prelude-compose',
  ],
  sections: [
    {
      id: 'module-imports',
      heading: '模块导入策略与命名空间治理',
      lead: 'Prelude 只默认加载最基础的函数，更丰富的列表、字符与容器工具分散在 base 与 containers 的各个专用模块中。',
      content: [
        '在 Haskell 中，一个模块（Module）是一组相互关联的函数、类型与类型类的集合。每当你启动 GHCi 或新建一个 .hs 文件时，编译器都会自动导入名为 Prelude 的基础模块，里面包含 map、filter、foldr、(+) 等最常用的符号。但只要涉及精细的列表操作、字符处理、平衡树字典或集合运算，就需要在文件顶部所有函数定义之前用 import 语句引入更多模块。',
        '最直接的写法是 import Data.List，它会把 Data.List 导出的全部函数一股脑塞进当前全局命名空间。当工程变大后，这种全量导入很容易引发命名冲突——例如 Data.Map 与 Prelude 同时定义了 filter、map、null、lookup。为此，Haskell 提供了三种精准的命名空间控制手段：按需白名单导入 import Data.List (nub, sort)；黑名单排除导入 import Data.List hiding (nub)；以及工程中最推荐的限定导入 import qualified Data.Map as M。',
        '使用 qualified as 之后，所有来自 Data.Map 的函数都必须带上前缀 M.（例如 M.filter、M.fromList、M.lookup），与 Prelude 的列表版 filter 井水不犯河水。阅读代码的人一眼就能辨认每个函数的归属模块，既杜绝歧义，又提升大型项目的可维护性。在 GHCi 交互终端中，则可以使用 :m + Data.List Data.Char 动态载入多个模块。',
      ],
      imperativeContrast: {
        title: 'Haskell 模块导入与 TypeScript / Python 对比',
        imperativeLabel: 'TypeScript ES Modules',
        imperative: `import { sortBy, uniq } from 'lodash';
import * as MapUtils from './mapUtils';`,
        haskell: `-- 仅导入指定符号（白名单）
import Data.List (nub, sort)
-- 排除冲突符号（黑名单）
import Data.List hiding (nub)
-- 限定前缀导入（推荐，避免与 Prelude 冲突）
import qualified Data.Map.Strict as M`,
        insight:
          '在现代 Haskell 工程中，对 Data.Map、Data.Set、Data.Text、Data.ByteString 等容器模块几乎一律采用 import qualified ... as 简短别名。',
      },
      keyPoints: [
        '所有 import 语句必须出现在模块声明之后、任何函数或类型定义之前',
        'import M (f, g) 只引入白名单；import M hiding (f) 排除冲突符号',
        'import qualified Data.Map.Strict as M 是处理 Prelude 同名冲突的标准工程范式',
        '在 GHCi 中可用 :m + Data.List Data.Map 临时加载模块做实验',
      ],
      pitfall: {
        title: '点号与限定前缀的空格陷阱',
        body: 'Haskell 中点号 (.) 既是函数组合运算符，也是模块限定符。M.filter（紧贴无空格）表示模块 M 中的 filter；而 M . filter（两侧有空格）会被解析为函数组合，若把 f . g 写成 f.g 则会报 Not in scope: f.g（编译器会寻找名为 f 的模块）。写函数组合时务必在 (.) 两侧留出空格，写限定名时则紧贴不留空格。',
        wrongCode: 'import qualified Data.Map as M\n-- 若把 f . g 写成 f.g，GHC 会报错：Not in scope: f.g',
        rightCode: 'M.lookup "k" phoneBook   -- 限定名紧贴点号\nlength . nub $ xs        -- 函数组合两侧留空格',
      },
      code: {
        id: 'ch7-num-uniques',
        title: '组合 nub 与 length 统计唯一元素个数',
        description: 'LYAH 第七章开篇示例：用 Data.List 的 nub 去除重复项，再与 length 组合计算不同元素数量。',
        code: 'let numUniques = length . nub in (numUniques [1,2,2,3,4,4,4,5], numUniques "mississippi")',
        typeQuery: 'nub',
        expectedOutput: '(5,4)',
      },
    },
    {
      id: 'data-list-arsenal',
      heading: 'Data.List 按用途分类：拼接、切分、查找与聚合',
      lead: '与其把 Data.List 当作零散 API 清单去背诵，不如按「拼接、切分、查找、聚合」四个常见任务维度建立索引。',
      content: [
        '【一、拼接与变形】intersperse 在相邻元素之间插入分隔符（如 intersperse \'.\' "MONKEY" 得 "M.O.N.K.E.Y"）；intercalate 在子列表之间插入分隔列表并压平（intercalate " " ["hey","there","guys"] 得 "hey there guys"）；concat 与 concatMap 负责将嵌套列表压平一层；transpose 按列转置二维矩阵，可将多个多项式的同次幂系数相加（map sum $ transpose [[0,3,5,9],[10,0,0,9],[8,5,1,-1]]）；需要按递推公式生成无限序列时，iterate f x 会惰性产出 [x, f x, f (f x), ...]。',
        '【二、切分与截断】splitAt n xs 按下标把列表一分为二；takeWhile 与 dropWhile 按前缀谓词截取或丢弃；span p xs 在一次遍历中同时返回 (takeWhile p xs, dropWhile p xs)，break p 则等价于 span (not . p)，在首次满足条件处切开。注意区分 partition p xs：span 只在前缀首次不满足条件处切一刀，而 partition 会扫描全表，把所有满足与不满足条件的元素分别归入左右两个列表。',
        '【三、查找与判定】除了成员检查 elem 与键值查找 lookup，find :: (a -> Bool) -> [a] -> Maybe a 会在找到首个满足谓词的元素时立即短路返回 Just x（找不到返回 Nothing）；elemIndex / findIndex 则返回首个匹配项的下标。涉及子串与子序列检查时，isPrefixOf、isInfixOf 与 isSuffixOf 可直接判断列表是否包含指定前缀、子串或后缀；and、or、any、all 则提供带惰性短路的布尔归约。',
        '【四、聚合、排序与分组】sort 对满足 Ord 约束的元素做升序归并排序；group 会把相邻的相等元素聚成子列表，因此将 sort 与 group 组合（map (\\l -> (head l, length l)) . group . sort）就能用纯函数统计词频。此外，nub 仅需 Eq 约束即可去重，但因只能两两比对，时间复杂度为 O(n^2)，大数据量去重应改用下文介绍的 Data.Set。',
      ],
      derivation: {
        title: '拆解 span 与 break 切分字符串的精确位置',
        steps: [
          {
            expression: 'span (/= \' \') "This is a sentence"',
            note: '持续吸收满足 (/= \' \') 的前缀字符，遇到第一个空格停止',
          },
          {
            expression: '("This", " is a sentence")',
            note: '左半部分是首个单词，右半部分保留空格及余下内容',
          },
          {
            expression: 'break (== 4) [1,2,3,4,5,6]',
            note: '等价于 span (/= 4)，在元素首次等于 4 时切开',
          },
          {
            expression: '([1,2,3], [4,5,6])',
            note: '切分点元素 4 留在右侧列表的头部',
          },
        ],
      },
      keyPoints: [
        '拼接与变形：intersperse / intercalate / concatMap / transpose / iterate',
        '切分与截断：splitAt 按位置切，span / break 按前缀谓词切，partition 按全局谓词二分',
        '查找与判定：find / elemIndex 安全返回 Maybe，isInfixOf 检索子串，any / all 惰性短路',
        '聚合与分组：group 仅合并相邻相等元素，统计全局频次前必须先 sort',
      ],
      pitfall: {
        title: '忘记先 sort 直接调用 group 导致同元素被拆散',
        body: 'Data.List.group 只把「紧挨在一起」的相等元素归入同一组。对未排序的 [1, 2, 1, 2] 直接调用 group 会得到 [[1],[2],[1],[2]]，统计频次时会把相同元素算成多组；必须先用 sort 聚集相同元素再 group。',
        wrongCode: 'group [1, 2, 1, 2]          -- 结果: [[1],[2],[1],[2]]',
        rightCode: 'group (sort [1, 2, 1, 2])   -- 结果: [[1,1],[2,2]]',
      },
      code: {
        id: 'ch7-datalist-ops',
        title: 'Data.List 拼接、切分与无限递推综合演练',
        description: '一次性体验 intersperse、intercalate、iterate、splitAt、span 与 break 的实际效果。',
        code: '(intersperse \'-\' "HASKELL", intercalate ", " ["Mon","Tue","Wed"], take 6 (iterate (*2) 1), span (<4) [1,2,3,4,2,1], break (== \' \') "learn haskell")',
        displayCode: `( intersperse '-' "HASKELL"
, intercalate ", " ["Mon", "Tue", "Wed"]
, take 6 (iterate (*2) 1)
, span (<4) [1,2,3,4,2,1]
, break (== ' ') "learn haskell"
)`,
        typeQuery: 'intercalate',
        expectedOutput: '("H-A-S-K-E-L-L","Mon, Tue, Wed",[1,2,4,8,16,32],([1,2,3],[4,2,1]),("learn"," haskell"))',
      },
      extraCodes: [
        {
          id: 'ch7-word-freq-pure',
          title: '纯函数子串匹配与排序去重',
          description: '利用 sort、words、concatMap 与 nub 处理英文句子，统计排序后的不重复单词列表。',
          code: 'let uniqueSortedWords = nub . sort . words in uniqueSortedWords "wa wa wee wa haskell rocks haskell"',
          displayCode: `let uniqueSortedWords = nub . sort . words
in uniqueSortedWords "wa wa wee wa haskell rocks haskell"`,
          typeQuery: 'sort',
          expectedOutput: '["haskell","rocks","wa","wee"]',
        },
      ],
    },
    {
      id: 'data-char-caesar',
      heading: 'Data.Char 与凯撒密码（Caesar Cipher）',
      lead: '字符不只是文字，在 Unicode 编码表里它们与整数一一对应。',
      content: [
        'Data.Char 模块提供了全套字符分类谓词与大小写/编码转换工具：isAlpha、isDigit、isAlphaNum、isSpace、isUpper、isLower 可以用来编写清晰可读的词法切分器；toUpper 与 toLower 负责大小写变换；digitToInt 与 intToDigit 则在字符 \'0\'..\'9\'/\'a\'..\'f\' 与整数 0..15 之间互转。',
        '其中最核心的一对桥梁函数是 ord :: Char -> Int 与 chr :: Int -> Char。它们将任意 Unicode 字符与其码点整数双向映射：例如 ord \'a\' == 97，chr 97 == \'a\'。有了这对函数，实现古老的凯撒密码（Caesar Cipher）几乎只需要一行组合表达式。',
        '凯撒密码的原理是把明文中的每个字符在字符表里向右平移固定的偏移量 shift。在 Haskell 中，encode shift msg 只需把单个字符的变换 chr . (+ shift) . ord 通过 map 映射到整个字符串上；而解密函数 decode shift 则根本不必重新写一遍逻辑——直接复用 encode (negate shift) 即可。这种用组合子表达逆运算的对称性，能直接减少重复代码。',
      ],
      derivation: {
        title: '追踪 encode 3 "Heeeey" 的字符编码管道',
        steps: [
          {
            expression: 'map ord "Heeeey"',
            note: '将每个字符转为 Unicode 码点：[72, 101, 101, 101, 101, 121]',
          },
          {
            expression: 'map (+ 3) [72, 101, 101, 101, 101, 121]',
            note: '整体平移偏移量 +3：[75, 104, 104, 104, 104, 124]',
          },
          {
            expression: 'map chr [75, 104, 104, 104, 104, 124]',
            note: '映射回字符："Khhhh|"',
          },
          {
            expression: 'encode (-3) "Khhhh|"  ==>  "Heeeey"',
            note: '负偏移准确还原原始明文',
          },
        ],
      },
      keyPoints: [
        'ord :: Char -> Int 与 chr :: Int -> Char 是字符与码点整数间的双向同构',
        'Data.Char 的谓词（isSpace、isDigit 等）常与 Data.List 的 span、all、filter 协作完成文本解析',
        'decode shift = encode (negate shift) 通过取反偏移量复用加密逻辑',
      ],
      code: {
        id: 'ch7-caesar-cipher',
        title: '凯撒密码加密与解密 + 大小写归一化',
        description: '用 ord/chr 构造 encode 与 decode，同时验证字符串大写归一化与求各位数字之和。',
        code: 'let encode shift = map (chr . (+ shift) . ord); decode shift = encode (negate shift); cipher = encode 3 "Haskell"; digitSum n = sum (map (\\c -> ord c - ord \'0\') (show n)) in (cipher, decode 3 cipher, map toUpper "haskell", digitSum 49999)',
        displayCode: `let encode shift = map (chr . (+ shift) . ord)
    decode shift = encode (negate shift)
    cipher = encode 3 "Haskell"
    digitSum n = sum (map (\\c -> ord c - ord '0') (show n))
in (cipher, decode 3 cipher, map toUpper "haskell", digitSum 49999)`,
        typeQuery: 'ord',
        expectedOutput: '("Kdvnhoo","Haskell","HASKELL",40)',
      },
    },
    {
      id: 'data-map-and-set',
      heading: 'Data.Map 键值映射与 Data.Set 集合运算',
      lead: '什么时候继续用列表 [(k, v)] / [a]，什么时候必须切换到平衡树 Data.Map / Data.Set？',
      content: [
        '想在 Haskell 里存一本电话簿（姓名到号码的映射），最直观的办法是构造一个二元组列表 [(String, String)]，称为关联列表（Association List）。Prelude 内置的 lookup :: Eq a => a -> [(a, b)] -> Maybe b 可以安全地按键查找：找到返回 Just val，找不到则返回 Nothing，在类型层面消除了空指针异常。然而，关联列表的查找必须从头到尾线性扫描，时间复杂度为 O(n)。',
        '当键的数量上升或需要频繁按键查询、更新时，标准容器库 containers 提供的 Data.Map（生产环境推荐使用严格值版本 Data.Map.Strict）才是合适选择。它的底层是一棵自平衡二叉搜索树（大小平衡树），要求键类型满足 Ord 约束，从而把查询（M.lookup）、插入（M.insert）与删除（M.delete）全部压低到 O(log n)。由于 Haskell 数据不可变，每次插入或更新都会通过「路径复制」（Structural Sharing）共享绝大部分未变动的子树，既安全又高效。',
        '判断是否从 [(k, v)] / [a] 切换到 Data.Map / Data.Set，需要同时看「复杂度」与「语义」两个维度：在复杂度上，列表查找 O(n)、去重 nub O(n^2)，而平衡树查找 O(log n)、去重 O(n log n)，只要数据规模超过几十项且反复查询，树容器就会拉开数量级差距；在语义上，[(k, v)] 与 [a] 允许重复项、保留原始插入顺序且仅需 Eq 约束（适合小配置表或不可排序类型），而 Data.Map 强制键唯一且有序（重复键通过 M.fromListWith 显式定义合并策略，如 (\\n1 n2 -> n1 ++ ", " ++ n2)），Data.Set 则强制元素唯一且有序，适合快速成员判定（S.member）与集合运算。',
        '围绕唯一有序集合，Data.Set 直接提供并集（S.union）、交集（S.intersection）、差集（S.difference）与子集判定（S.isSubsetOf）。在列表去重场景中，只要元素实现了 Ord 且不要求保留原始顺序，用 S.toList . S.fromList 替代 Data.List.nub 就能把复杂度从 O(n^2) 降到 O(n log n)，在万级数据上提速数百倍。',
      ],
      imperativeContrast: {
        title: '可变哈希表 vs 不可变平衡树 Map',
        imperativeLabel: 'Python dict（原地可变修改）',
        imperative: `phone_book = {"betty": "555-2938", "bonnie": "452-2928"}
phone_book["penny"] = "853-2492"  # 原地覆写，旧版本消失`,
        haskell: `import qualified Data.Map.Strict as M

phoneBook = M.fromList [("betty","555-2938"), ("bonnie","452-2928")]
-- 返回共享子树的新 Map，旧 phoneBook 仍完好无损
phoneBook2 = M.insert "penny" "853-2492" phoneBook`,
        insight:
          '持久化数据结构通过结构共享同时获得了「不可变安全」与「O(log n) 高效更新」，非常适合并发读取与历史快照。',
      },
      keyPoints: [
        '复杂度判据：[(k, v)] 查找 O(n)、nub 去重 O(n^2)；Data.Map 查找 O(log n)、Data.Set 去重 O(n log n)',
        '语义判据：列表保留顺序与重复项且只需 Eq；Map/Set 要求 Ord，保证键/元素唯一并支持有序遍历与集合运算',
        'M.fromListWith 允许在构建 Map 时按策略合并重复键（如累加计数或拼接多值）',
        '生产代码优先导入 Data.Map.Strict，防止惰性 Map 在值位累积 Thunk 引发空间泄漏',
      ],
      pitfall: {
        title: '惰性 Data.Map 的值位 Thunk 陷阱',
        body: 'Data.Map.Lazy 仅对键结构严格，而对存储的值保持惰性。如果用 M.insertWith (+) 反复统计百万词频，Lazy Map 会在每个键对应的槽位里堆满 1+1+1+... 的未求值 Thunk，最终耗尽内存或栈溢出。因此 GHC 现代实践几乎一律首选 Data.Map.Strict。',
        wrongCode: 'import qualified Data.Map as M  -- 默认指向 Lazy Map，高频累加易泄漏',
        rightCode: 'import qualified Data.Map.Strict as M  -- 值位强制 WHNF，空间稳定',
      },
      code: {
        id: 'ch7-assoc-lookup',
        title: '关联列表 lookup 与合并重复键模拟',
        description: '用标准库 lookup 安全检索电话簿，并用 foldr + maybe 实现可安全回退的查询逻辑。',
        code: 'let phoneBook = [("betty","555-2938"),("bonnie","452-2928"),("patsy","493-2928"),("lucille","205-2928")]; findKey k = fromMaybe "Not Found" . lookup k in (lookup "patsy" phoneBook, lookup "grace" phoneBook, findKey "betty" phoneBook, findKey "unknown" phoneBook)',
        displayCode: `let phoneBook =
      [ ("betty",   "555-2938")
      , ("bonnie",  "452-2928")
      , ("patsy",   "493-2928")
      , ("lucille", "205-2928")
      ]
    findKey k = fromMaybe "Not Found" . lookup k
in ( lookup "patsy" phoneBook
   , lookup "grace" phoneBook
   , findKey "betty" phoneBook
   , findKey "unknown" phoneBook
   )`,
        typeQuery: 'lookup',
        expectedOutput: '(Just "493-2928",Nothing,"555-2938","Not Found")',
      },
    },
    {
      id: 'custom-modules-geometry',
      heading: '构建自定义模块与层次化封装',
      lead: '只把经过深思熟虑的公共契约写进导出列表，把内部辅助函数藏在模块墙后。',
      content: [
        '学会消费标准库后，下一步是把自己的代码组织成结构清晰的自定义模块。模块文件的第一行使用 module 模块名 (导出列表) where 声明对外暴露的接口。若省略导出列表，模块内定义的所有顶层符号都会被公开；但良好的工程实践总是显式列出公共 API，把内部辅助函数（如计算矩形面积的 rectangleArea）藏在模块私有作用域中，日后重构实现时就不会破坏调用方代码。',
        '当一个领域下存在多个子主题时，Haskell 支持层次化模块名（Hierarchical Modules）。在《Haskell 趣学指南》的经典几何案例中，我们可以创建一个名为 Geometry 的文件夹，在其中放置三个文件：Geometry/Sphere.hs（声明 module Geometry.Sphere (volume, area) where）、Geometry/Cuboid.hs（声明 module Geometry.Cuboid (volume, area) where）与 Geometry/Cube.hs（声明 module Geometry.Cube (volume, area) where）。',
        '注意这里的命名优势：三个子模块都向外导出同名函数 volume 和 area，调用方只需分别写 import qualified Geometry.Sphere as Sphere 与 import qualified Geometry.Cube as Cube，就能清晰地调用 Sphere.volume 3 与 Cube.area 4，避免 sphereVolume、cubeArea 这种冗长的扁平命名。',
      ],
      keyPoints: [
        '模块名必须与文件路径精确匹配：module Geometry.Sphere 对应文件 Geometry/Sphere.hs',
        '显式导出列表是 Haskell 实现信息隐藏（Encapsulation）的核心机制',
        '层次化模块配合 qualified as，可让不同子模块安全复用 volume、area、empty、insert 等简洁动词',
      ],
      code: {
        id: 'ch7-geometry-module',
        title: '模拟 Geometry.Sphere 与 Geometry.Cuboid 模块计算',
        description: '演示球体与长方体的体积/表面积计算函数，以及如何将矩形面积隐藏为局部辅助逻辑。',
        code: 'let sphereVolume r = (4.0 / 3.0) * pi * (r ^ 3); rectArea a b = a * b; cuboidVolume a b c = rectArea a b * c; cuboidArea a b c = rectArea a b * 2 + rectArea a c * 2 + rectArea c b * 2; cubeVolume s = cuboidVolume s s s in (cuboidVolume 3 4 5, cuboidArea 3 4 5, cubeVolume 4, sphereVolume 1)',
        displayCode: `let sphereVolume r = (4.0 / 3.0) * pi * (r ^ 3)
    rectArea a b = a * b
    cuboidVolume a b c = rectArea a b * c
    cuboidArea a b c =
      rectArea a b * 2 + rectArea a c * 2 + rectArea c b * 2
    cubeVolume s = cuboidVolume s s s
in (cuboidVolume 3 4 5, cuboidArea 3 4 5, cubeVolume 4, sphereVolume 1)`,
        typeQuery: 'pi',
        expectedOutput: '(60,94,64,4.1887902047863905)',
      },
    },
  ],
  pitfallsSummary: [
    {
      title: '直接全量 import Data.Map 导致名称冲突',
      detail: 'Data.Map 与 Prelude 存在大量同名函数（map、filter、null、lookup），务必使用 import qualified Data.Map.Strict as M。',
    },
    {
      title: '在大数据上使用 Data.List.nub 去重',
      detail: 'nub 仅依赖 Eq 且时间复杂度为 O(n^2)，大数据去重应换用 Data.Set（O(n log n)）。',
    },
    {
      title: '忘记先 sort 就调用 Data.List.group',
      detail: 'group 仅合并相邻相等元素，[1,2,1] 经 group 后会变成 [[1],[2],[1]] 而非 [[1,1],[2]]。',
    },
  ],
  takeaways: [
    '你能根据命名冲突风险选择合适的 import 形式，并对 Data.Map、Data.Set 等容器模块规范使用 import qualified ... as。',
    '你能按「拼接、切分、查找、聚合」四个维度快速定位 Data.List 函数，并准确区分 span 与 partition、group 与 group . sort。',
    '你能从时间复杂度（O(n) / O(n^2) vs O(log n) / O(n log n)）和语义需求（唯一性、有序性、键类型约束）两个维度判断何时从列表切换到 Data.Map / Data.Set。',
    '你能使用显式导出列表隐藏内部辅助函数，并用层次化模块名（如 Geometry.Sphere）组织可复用代码。',
  ],
  nextChapterPreview:
    '熟悉标准库模块与容器选型后，下一章将学习用代数数据类型（ADT）与自定义 Typeclass 精确建模自己的业务领域。',
  quizzes: [
    {
      id: 'ch7-q1',
      question: '需要同时使用 Prelude 的 filter 和 Data.Map 的 filter，最规范的导入方式是？',
      options: [
        'import Data.Map',
        'import qualified Data.Map.Strict as M',
        'import Data.Map (filter)',
        '在文件底部写 import Data.Map',
      ],
      correctIndex: 1,
      hint: '想想既避免全局命名冲突又能清晰标明来源的写法。',
      explanation:
        'import qualified Data.Map.Strict as M 让 Map 的函数必须通过 M.filter 调用，既不遮蔽 Prelude.filter，又能避免 Lazy Map 的值位 Thunk 泄漏；同时 import 语句必须置于文件顶部。',
      codeCheck: 'lookup "a" [("a", 1), ("b", 2)]',
    },
    {
      id: 'ch7-q2',
      question: '表达式 span (< 4) [1, 2, 5, 2, 1] 的求值结果是什么？',
      options: [
        '([1, 2, 2, 1], [5])',
        '([1, 2], [5, 2, 1])',
        '([1, 2, 5], [2, 1])',
        '([5, 2, 1], [1, 2])',
      ],
      correctIndex: 1,
      hint: 'span 与 partition 不同，它只在「前缀首次不满足条件」处切一刀。',
      explanation:
        'span (< 4) 等价于 (takeWhile (< 4) xs, dropWhile (< 4) xs)。遇到 5 时条件首次失败，因此切分结果为 ([1, 2], [5, 2, 1])，后面的 2 和 1 不会被拉回前半段。',
      codeCheck: 'span (< 4) [1, 2, 5, 2, 1]',
    },
    {
      id: 'ch7-q3',
      question: '为什么在需要元素去重的大规模列表场景中，通常推荐 S.toList . S.fromList 而不是 Data.List.nub？',
      options: [
        'nub 不能处理数字列表',
        'S.fromList 无需 Ord 约束，比 nub 限制更少',
        'nub 复杂度为 O(n^2)，而基于平衡树的 Data.Set 去重只需 O(n log n)',
        'S.toList 会严格保持原始列表的插入顺序',
      ],
      correctIndex: 2,
      hint: '比较线性查找（仅用 Eq）与平衡二叉搜索树（使用 Ord）的算法复杂度。',
      explanation:
        'Data.List.nub 只要求 Eq 约束，只能两两比对，复杂度 O(n^2)；Data.Set 借助 Ord 构造平衡树，去重仅需 O(n log n)，但代价是会按升序重排元素。',
      codeCheck: 'nub [3, 1, 2, 1, 3, 2]',
    },
  ],
  exercises: [
    {
      prompt: '使用 Data.List 的 intercalate 与 words，把带有多余空格的字符串 "  hello   functional   world  " 规范化为用连字符连接的 slug："hello-functional-world"。',
      hint: 'words 会自动剥离首尾与连续空白，再用 intercalate "-" 连接。',
      solution: 'slugify = intercalate "-" . words',
      ghciCode: 'let slugify = intercalate "-" . words in slugify "  hello   functional   world  "',
    },
    {
      prompt: '参考 Data.Char 的 ord 与 chr，编写一个仅对小写字母 a-z 循环移位的凯撒加密函数 shiftLower n c（例如 \'z\' 移位 1 变为 \'a\'），并对 "xyz" 移位 3。',
      hint: '把字符减去 ord \'a\' 映射到 0..25，加上偏移量后 mod 26，再加回 ord \'a\'。',
      solution: 'shiftLower n c = chr (ord \'a\' + (ord c - ord \'a\' + n) `mod` 26)',
      ghciCode: 'let shiftLower n c = chr (ord \'a\' + (ord c - ord \'a\' + n) `mod` 26) in map (shiftLower 3) "xyz"',
    },
    {
      prompt: '利用 iterate 与 takeWhile，列出所有小于 1000 的 3 的幂次（1, 3, 9, 27, ...）。',
      hint: '从 1 开始不断 (*3)，用 takeWhile (< 1000) 截断无限流。',
      solution: 'takeWhile (< 1000) (iterate (*3) 1)',
      ghciCode: 'takeWhile (< 1000) (iterate (*3) 1)',
    },
  ],
};
