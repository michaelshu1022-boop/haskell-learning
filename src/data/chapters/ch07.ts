import type { Chapter } from '../../types/haskell';

export const ch07: Chapter = {
  id: 7,
  slug: 'modules',
  partNumber: '第 07 章',
  lyahTitle: 'Modules',
  title: '模块与标准库生态',
  subtitle: '命名空间治理、Data.List / Data.Char / Data.Map / Data.Set 与自定义模块封装',
  stage: 'functions-types',
  stageLabel: '第二阶段 · 类型与函数构造',
  difficulty: '基础',
  readingMinutes: 22,
  summary:
    '真实的 Haskell 程序不会把一切都堆在一个文件里。本章带你熟悉 Haskell 的模块导入策略与命名冲突治理，系统巡礼 base 与 containers 中最常用的四个核心模块——Data.List、Data.Char、Data.Map 与 Data.Set，结合凯撒密码与数据结构复杂度分析建立标准库选型直觉，并亲手设计层次化的自定义几何模块。',
  epigraph: {
    quote: '优秀的模块化不仅在于隐藏实现细节，更在于把最契合问题结构的标准库抽象信手拈来。',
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
      lead: 'Prelude 默认为你打开了一扇门，但真正丰富的宝库藏在 base 与 containers 的各个专业模块之中。',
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
        body: 'Haskell 中点号 (.) 既是函数组合运算符，也是模块限定符。M.filter（紧贴无空格）表示模块 M 中的 filter；而 M . filter（两侧有空格）会被解析为函数组合！写函数组合时务必在 (.) 两侧留出空格，写限定名时则紧贴不留空格。',
        wrongCode: 'import qualified Data.Map as M\n-- 若把 f . g 写成 f.g，GHC 会寻找名为 f 的模块！',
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
      heading: 'Data.List 常用利器：拼接、切分、遍历与搜索',
      lead: '在亲手写递归循环之前，先翻一遍 Data.List——九成常见的列表操作早已有了经过优化的标准实现。',
      content: [
        'Data.List 是日常编程出场率最高的模块。先看几把「粘合与塑形」利器：intersperse 会在相邻元素之间插入一个分隔元素（例如 intersperse \'.\' "MONKEY" 得 "M.O.N.K.E.Y"）；intercalate 则是它的列表升级版，把一个分隔列表插进嵌套列表之间并压平（intercalate " " ["hey","there","guys"] 得 "hey there guys"）；transpose 用于矩阵转置，按列重组二维列表，用来把多个多项式的同次幂系数相加（map sum $ transpose [[0,3,5,9],[10,0,0,9],[8,5,1,-1]]）尤为巧妙；concat 与 concatMap 则负责把嵌套列表压平一层。',
        '逻辑聚合家族同样极其顺手：and 与 or 将布尔列表折叠为单个 Bool；any 与 all 在检测谓词时具备惰性短路特性，遇到决定性元素立即返回。当需要按递推公式生成无限序列时，iterate f x 会惰性地产生 [x, f x, f (f x), ...]，例如 take 10 (iterate (*2) 1) 一行生成 2 的幂次表。',
        '切分列表是文本解析与流式处理的核心操作：splitAt n xs 按下标把列表一分为二；takeWhile 与 dropWhile 按前缀谓词截取或丢弃；而 span 与 break 则把它们打包成一次遍历返回二元组——span p xs 等价于 (takeWhile p xs, dropWhile p xs)，而 break p 等价于 span (not . p)，在首次满足条件处切开。',
        '最后是排序与分组：sort 对任意 Ord 元素升序排列；group 会把相邻的相等元素聚成子列表。因此 sort 与 group 组合起来（map (\\l -> (head l, length l)) . group . sort）就能用纯函数一行统计词频！此外，Data.List 的 nub 能按 Eq 去重，但它采用两两比较的 O(n^2) 算法，小列表很顺手，大列表则应交给后文的 Data.Set。',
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
        'intersperse 插入单元素，intercalate 插入分隔子列表并压平，concatMap = concat . map',
        'iterate f x 惰性构造无限递推流，极适合生成几何数列、牛顿迭代逼近等序列',
        'span p 在谓词首次为 False 处切分；break p 在谓词首次为 True 处切分',
        'group 只合并相邻相同元素，统计全局频次前务必先 sort',
      ],
      code: {
        id: 'ch7-datalist-ops',
        title: 'Data.List 拼接、切分与无限递推综合演练',
        description: '一次性体验 intersperse、intercalate、iterate、splitAt、span 与 break 的实际效果。',
        code: '(intersperse \'-\' "HASKELL", intercalate ", " ["Mon","Tue","Wed"], take 6 (iterate (*2) 1), span (<4) [1,2,3,4,2,1], break (== \' \') "learn haskell")',
        typeQuery: 'intercalate',
        expectedOutput: '("H-A-S-K-E-L-L","Mon, Tue, Wed",[1,2,4,8,16,32],([1,2,3],[4,2,1]),("learn"," haskell"))',
      },
      extraCodes: [
        {
          id: 'ch7-word-freq-pure',
          title: '纯函数子串匹配与排序去重',
          description: '利用 sort、words、concatMap 与 nub 处理英文句子，统计排序后的不重复单词列表。',
          code: 'let uniqueSortedWords = nub . sort . words in uniqueSortedWords "wa wa wee wa haskell rocks haskell"',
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
        '凯撒密码的原理是把明文中的每个字符在字符表里向右平移固定的偏移量 shift。在 Haskell 中，encode shift msg 只需把单个字符的变换 chr . (+ shift) . ord 通过 map 映射到整个字符串上；而解密函数 decode shift 则根本不必重新写一遍逻辑——直接复用 encode (negate shift) 即可！这种用组合子表达逆运算的对称性，正是函数式思维的独特魅力。',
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
            note: '负偏移完美还原原始明文',
          },
        ],
      },
      keyPoints: [
        'ord :: Char -> Int 与 chr :: Int -> Char 是字符与码点整数间的双向同构',
        'Data.Char 的谓词（isSpace、isDigit 等）常与 Data.List 的 span、all、filter 协作完成文本解析',
        'decode shift = encode (negate shift) 体现了用对称性复用的函数式设计美学',
      ],
      code: {
        id: 'ch7-caesar-cipher',
        title: '凯撒密码加密与解密 + 大小写归一化',
        description: '用 ord/chr 构造 encode 与 decode，同时验证字符串大写归一化与求各位数字之和。',
        code: 'let encode shift = map (chr . (+ shift) . ord); decode shift = encode (negate shift); cipher = encode 3 "Haskell"; digitSum n = sum (map (\\c -> ord c - ord \'0\') (show n)) in (cipher, decode 3 cipher, map toUpper "haskell", digitSum 49999)',
        typeQuery: 'ord',
        expectedOutput: '("Kdvnhoo","Haskell","HASKELL",40)',
      },
    },
    {
      id: 'data-map-and-set',
      heading: 'Data.Map 键值映射与 Data.Set 集合运算',
      lead: '从 O(n) 的关联列表升级到 O(log n) 的平衡二叉树，理解容器选型如何左右数量级性能。',
      content: [
        '想在 Haskell 里存一本电话簿（姓名到号码的映射），最直观的办法是构造一个二元组列表 [(String, String)]，称为关联列表（Association List）。Prelude 内置的 lookup :: Eq a => a -> [(a, b)] -> Maybe b 可以安全地按键查找：找到返回 Just val，找不到则返回 Nothing，彻底避免空指针异常。然而，关联列表的查找必须从头到尾线性扫描，时间复杂度为 O(n)。',
        '当键的数量上升到成千上万时，标准容器库 containers 提供的 Data.Map（在现代工程中更推荐使用严格值版本 Data.Map.Strict）才是正解。它的底层是一棵自平衡二叉搜索树（大小平衡树），要求键类型满足 Ord 约束，从而把查询（M.lookup）、插入（M.insert）与删除（M.delete）全部压低到 O(log n)。由于 Haskell 数据不可变，每次插入或更新都会通过「路径复制」（Structural Sharing）共享绝大部分未变动的子树，既安全又高效。',
        '常用的 Data.Map 构建方式是 M.fromList :: Ord k => [(k, v)] -> M.Map k v。注意若输入列表中出现重复键，M.fromList 默认保留后出现的值；若希望把同键的多个值合并起来（例如同一个人存了多个号码），则使用 M.fromListWith (\\n1 n2 -> n1 ++ ", " ++ n2) 自定义冲突归并函数。',
        '类似地，Data.Set 基于平衡树实现了无重复的有序集合，支持高效的并集（S.union）、交集（S.intersection）、差集（S.difference）与子集判定（S.isSubsetOf）。一个极其实用的工程技巧是列表去重：Data.List.nub 只需 Eq 约束但复杂度高达 O(n^2)；只要元素实现了 Ord，用 S.toList . S.fromList 去重只需 O(n log n)，在万级数据上往往能提速数百倍（代价是会按升序重排元素）。',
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
        '关联列表 lookup 只需 Eq 约束，复杂度 O(n)；Data.Map 需 Ord 约束，复杂度 O(log n)',
        'M.fromListWith 允许在构建 Map 时优雅合并重复键（如累加计数或拼接多值）',
        '生产代码优先导入 Data.Map.Strict，防止惰性 Map 在值位累积 Thunk 引发空间泄漏',
        'Data.Set 去重复杂度 O(n log n)，远胜 Data.List.nub 的 O(n^2)，但要求 Ord 且会重排序',
      ],
      pitfall: {
        title: '惰性 Data.Map 的值位 Thunk 陷阱',
        body: 'Data.Map.Lazy 仅对键结构严格，而对存储的值保持惰性。如果用 M.insertWith (+) 反复统计百万词频，Lazy Map 会在每个键对应的槽位里堆满 1+1+1+... 的未求值 Thunk！因此 GHC 现代最佳实践几乎一律首选 Data.Map.Strict。',
        wrongCode: 'import qualified Data.Map as M  -- 默认指向 Lazy Map，高频累加易泄漏',
        rightCode: 'import qualified Data.Map.Strict as M  -- 值位强制 WHNF，空间稳定',
      },
      code: {
        id: 'ch7-assoc-lookup',
        title: '关联列表 lookup 与合并重复键模拟',
        description: '用标准库 lookup 安全检索电话簿，并用 foldr + maybe 实现可安全回退的查询逻辑。',
        code: 'let phoneBook = [("betty","555-2938"),("bonnie","452-2928"),("patsy","493-2928"),("lucille","205-2928")]; findKey k = fromMaybe "Not Found" . lookup k in (lookup "patsy" phoneBook, lookup "grace" phoneBook, findKey "betty" phoneBook, findKey "unknown" phoneBook)',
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
        '注意这里的命名美感：三个子模块都向外导出同名函数 volume 和 area，调用方只需分别写 import qualified Geometry.Sphere as Sphere 与 import qualified Geometry.Cube as Cube，就能流畅地调用 Sphere.volume 3 与 Cube.area 4，彻底告别 sphereVolume、cubeArea 这种冗长的扁平命名！',
      ],
      keyPoints: [
        '模块名必须与文件路径精确匹配：module Geometry.Sphere 对应文件 Geometry/Sphere.hs',
        '显式导出列表是 Haskell 实现信息隐藏（Encapsulation）的核心机制',
        '层次化模块配合 qualified as，可让不同子模块优雅复用 volume、area、empty、insert 等简洁动词',
      ],
      code: {
        id: 'ch7-geometry-module',
        title: '模拟 Geometry.Sphere 与 Geometry.Cuboid 模块计算',
        description: '演示球体与长方体的体积/表面积计算函数，以及如何将矩形面积隐藏为局部辅助逻辑。',
        code: 'let sphereVolume r = (4.0 / 3.0) * pi * (r ^ 3); rectArea a b = a * b; cuboidVolume a b c = rectArea a b * c; cuboidArea a b c = rectArea a b * 2 + rectArea a c * 2 + rectArea c b * 2; cubeVolume s = cuboidVolume s s s in (cuboidVolume 3 4 5, cuboidArea 3 4 5, cubeVolume 4, sphereVolume 1)',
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
