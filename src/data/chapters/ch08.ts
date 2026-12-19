import type { Chapter } from '../../types/haskell';

export const ch08: Chapter = {
  id: 8,
  slug: 'making-our-own-types',
  partNumber: '第 08 章',
  lyahTitle: 'Making Our Own Types and Typeclasses',
  title: '构造自定义类型与类型类',
  subtitle: '用代数数据类型、Record 与 Either 让非法状态无法被构造，并掌握自定义 Typeclass 与 Kind',
  stage: 'abstractions',
  stageLabel: '第三阶段 · 类型抽象与代数结构',
  difficulty: '核心难点',
  readingMinutes: 28,
  summary:
    '仅靠 Int、String 和元组描述复杂业务时，容易出现字段含义模糊、非法状态混入数据以及失败原因不明确的问题。学完本章后，你能用代数数据类型（ADT）、Record 语法、参数化类型与 Either 在编译期约束合法状态，构建纯函数式二叉搜索树，并理解自定义 Typeclass、Functor 与 Kind 阶梯。',
  epigraph: {
    quote: '在 Haskell 中，优秀架构的第一步不是写函数，而是设计让非法状态根本无法被表示出来的代数数据类型。',
    source: 'Learn You a Haskell for Great Good! · Ch.8',
  },
  learningGoals: [
    '理解代数数据类型（ADT）的和类型（|）与积类型（多字段）组合方式，认识到值构造子本身就是柯里化函数',
    '掌握 Record Syntax 记录语法、自动生成的字段投影函数以及不可变记录更新语法',
    '理解类型参数（Maybe a、Vector a），牢记「不在 data 声明中附加类型类约束」的基本原则',
    '熟练使用 deriving 自动派生、type 别名与 Either 错误建模（储物柜案例），以及递归二叉搜索树 Tree a',
    '能够定义自己的 Typeclass（TrafficLight、YesNo）、初步理解 Functor，并看懂 Kind（* 与 * -> *）',
  ],
  hackageRefs: [
    'maybe-combinators',
    'either-combinator',
    'typeclass-functor',
    'foldable-foldr',
  ],
  sections: [
    {
      id: 'algebraic-data-types',
      heading: '代数数据类型（ADT）与值构造子函数',
      lead: '为什么它叫「代数」数据类型？因为所有复杂结构都由加法（或）与乘法（且）两种代数运算搭建而成。',
      content: [
        '至此我们一直在使用标准库内置的 Int、Bool、列表与元组，而真正的领域建模始于 data 关键字。以最简单的 Bool 为例，它的定义十分直接：data Bool = False | True。等号左侧是类型构造子（Type Constructor），等号右侧由竖线 | 分隔的每一项称为值构造子（Value Constructor），表示该类型「要么是前者，要么是后者」——在类型代数中这称为和类型（Sum Type，对应枚举与带标签联合）。',
        '值构造子后面还可以携带若干字段，表示「同时包含字段 A 且包含字段 B」，这称为积类型（Product Type，对应结构体或元组）。把和类型与积类型结合起来，就是表达力很强的代数数据类型（ADT）。例如《Haskell 趣学指南》的经典图形建模：先定义二维坐标 data Point = Point Float Float，再定义 data Shape = Circle Point Float | Rectangle Point Point。为什么这样写更好？如果退而求其次用一个扁平结构体存 { kind :: String, radius :: Maybe Float, p1 :: Maybe Point, p2 :: Maybe Point }，调用方就可能拼出「kind 是圆却没有 radius」这类非法值，迫使每个函数到处写防御性判空；而用「和类型 + 积类型」组合后，一个 Circle 必然只带圆心与半径，一个 Rectangle 必然只带两个角点，非法状态在编译期就无法被构造出来。',
        '初学者常忽略两个重要事实：第一，类型名与值构造子名必须以大写字母开头，且两者分属不同命名空间，因此 data Point = Point Float Float 中前后两个 Point 互不冲突；第二，值构造子并不是特殊语法，它们就是普通的柯里化函数。查询 :t Circle 会看到 Point -> Float -> Shape，这意味着你可以像普通函数一样对它部分应用或传给 map，例如 map (Circle (Point 10 20)) [4,5,6,6] 就能一次性生成四个同心圆。',
        '在模块导出层面，ADT 还支持精细封装：module Shapes (Point(..), Shape(..), surface) where 中的 (..) 表示导出类型及其全部值构造子；如果改成只写 Shape 而不带 (..)，则只导出类型名而隐藏构造子，强制外部调用方只能通过你提供的智能构造器（如 baseCircle r）来创建合法图形，从编译期守住领域不变量。',
      ],
      imperativeContrast: {
        title: '类继承层级 vs 封闭的代数数据类型',
        imperativeLabel: 'TypeScript / OOP 类继承',
        imperative: `interface Shape { surface(): number; }
class Circle implements Shape { ... }
class Rectangle implements Shape { ... }
// 添加新操作往往需要修改每个子类的类定义`,
        haskell: `data Point = Point Float Float deriving (Show)
data Shape = Circle Point Float
           | Rectangle Point Point
           deriving (Show)

surface :: Shape -> Float
surface (Circle _ r) = pi * r ^ 2
surface (Rectangle (Point x1 y1) (Point x2 y2)) =
  abs (x2 - x1) * abs (y2 - y1)`,
        insight:
          'ADT 把所有合法形态集中在同一处声明，编译器会在模式匹配漏掉某个分支时发出警告，新增纯函数操作（如 nudge 平移、surface 面积）无需修改类型本身。',
      },
      keyPoints: [
        '和类型（|）表达互斥分支，积类型（多字段）表达字段组合，二者合力构成 ADT',
        '值构造子本身是标准柯里化函数，可直接部分应用、传入 map 或参与函数组合',
        '模式匹配针对的是值构造子（Circle / Rectangle），而非类型名（Shape）',
        '导出 Shape(..) 暴露全部构造子；仅导出 Shape 则隐藏内部表示实现抽象数据类型',
      ],
      code: {
        id: 'ch8-adt-shape',
        title: '自定义 Point / Shape ADT 与面积计算',
        description: '定义二维点与几何图形 ADT，用模式匹配计算面积并用 map (Circle ...) 批量生成同心圆。',
        code: `data Point = Point Float Float
data Shape = Circle Point Float | Rectangle Point Point
surface (Circle _ r) = pi * r ^ 2
surface (Rectangle (Point x1 y1) (Point x2 y2)) = abs (x2 - x1) * abs (y2 - y1)
(surface (Circle (Point 0 0) 10), surface (Rectangle (Point 0 0) (Point 10 15)), map (surface . Circle (Point 0 0)) [1, 2, 3])`,
        displayCode: `data Point = Point Float Float
data Shape = Circle Point Float | Rectangle Point Point

surface (Circle _ r) = pi * r ^ 2
surface (Rectangle (Point x1 y1) (Point x2 y2)) =
  abs (x2 - x1) * abs (y2 - y1)

( surface (Circle (Point 0 0) 10)
, surface (Rectangle (Point 0 0) (Point 10 15))
, map (surface . Circle (Point 0 0)) [1, 2, 3]
)`,
        typeQuery: 'pi',
        expectedOutput: '(314.1592653589793,150,[3.141592653589793,12.566370614359172,28.274333882308138])',
      },
    },
    {
      id: 'record-syntax',
      heading: 'Record Syntax 记录语法与不可变更新',
      lead: '当一个数据类型拥有五六个字段时，靠位置数第几个下划线既痛苦又极易出错——记录语法让字段拥有清晰的名字。',
      content: [
        '假设你要描述一个人的档案：名、姓、年龄、身高、电话与最爱的冰淇淋。如果用位置式 ADT 写成 data Person = Person String String Int Float String String，每次取电话号码都要写 phoneNumber (Person _ _ _ _ number _) = number，不仅枯燥，一旦调整字段顺序还会导致全场错位。',
        'Haskell 的记录语法（Record Syntax）直接解决了这一问题：在值构造子后用花括号逐一为字段命名并标注类型——data Person = Person { firstName :: String, lastName :: String, age :: Int, height :: Float, phoneNumber :: String, flavor :: String } deriving (Show)。编译器会自动为你生成每一个字段对应的顶层投影函数（例如 firstName :: Person -> String、age :: Person -> Int），而且自动派生的 Show 实例也会以更具可读性的键值对格式打印数据。',
        '构造记录值时，使用花括号按字段名赋值不再受顺序限制：Person { age = 43, firstName = "Buddy", ... }。更重要的是，记录语法支持简洁的不可变更新（Record Update）：写 let olderBuddy = buddy { age = age buddy + 1 }，便能只替换指定字段并复制其余所有字段，原值 buddy 保持完全不变。选型上，为什么位置式 ADT 与记录语法各有分工？对于字段少且顺序天然直观的数学或几何结构（如 Point Float Float、Vector a a a），位置式构造子简洁清晰；对于字段数达到 4 个以上的单构造子领域实体（如 Person、Config），记录语法能避免错位取值并大幅提升字段更新的可读性。',
      ],
      keyPoints: [
        'Record 语法自动为每个字段生成同名投影函数（如 age :: Person -> Int）',
        '支持按字段名构造（顺序无关）以及不可变局部更新 syntax：val { field = newVal }',
        '选型原则：1–3 字段的几何/数学结构适合位置式构造子；多字段单构造子实体适合 Record 语法',
        '同一模块内不同记录类型不能定义同名字段（否则投影函数冲突）；现代 GHC 9.2+ 可开启 OverloadedRecordDot / DuplicateRecordFields 缓解',
      ],
      pitfall: {
        title: '和类型中的部分记录字段（Partial Record Fields）',
        body: '虽然语法允许在多构造子和类型里混用记录字段（如 data Animal = Dog { barkVol :: Int } | Cat { meowPitch :: Int }），但如果对 Cat 调用自动生成的 barkVol 函数，程序会在运行期直接抛出异常 No match in record selector barkVol。因此记录语法应当只用于单构造子积类型，或在各分支各自包装独立的记录类型。',
        wrongCode: 'data Animal = Dog { barkVol :: Int } | Cat { meowPitch :: Int }\n-- 对 Cat 调用 barkVol 会在运行期抛出 No match in record selector',
        rightCode: 'data DogInfo = DogInfo { barkVol :: Int }\ndata CatInfo = CatInfo { meowPitch :: Int }\ndata Animal = Dog DogInfo | Cat CatInfo',
      },
      code: {
        id: 'ch8-person-accessors',
        title: '模拟记录投影函数与不可变更新模式',
        description: '展示记录类型背后投影函数与不可变更新的纯函数机制：新值共享未变字段，旧值丝毫不受影响。',
        code: `data Person = Person String String Int
firstName (Person fn _ _) = fn
age (Person _ _ a) = a
birthday (Person fn ln a) = Person fn ln (a + 1)
p1 = Person "Ada" "Lovelace" 36
p2 = birthday p1
(firstName p1, age p1, age p2)`,
        typeQuery: 'fst',
        expectedOutput: '("Ada",36,37)',
      },
    },
    {
      id: 'type-parameters',
      heading: '类型参数（Maybe a、Vector a）与约束禁区',
      lead: '值构造子接收值产出值；类型构造子接收类型产出新类型——这是泛型编程的真正源头。',
      content: [
        '就像函数可以通过参数抽象不同数值一样，类型也可以通过类型参数（Type Parameters）抽象不同的内部元素类型。最常见的例子是 data Maybe a = Nothing | Just a：这里的 Maybe 本身不是一个可以直接承载值的具体类型，而是一个类型构造子（Type Constructor）。喂给它 Int 就得到 Maybe Int，喂给它 String 就得到 Maybe String。唯有像 Nothing 这样不包含 a 的多态值，可以随时充当任意 Maybe a。',
        '另一个常见例子是三维数学向量：data Vector a = Vector a a a deriving (Show)。无论分量是 Int、Float 还是 Double，同一份 Vector a 定义都能通用。围绕它，我们可以轻松写出向量加法 vplus、标量数乘 vectMult 与向量点积 scalarMult，且只在这些运算函数的类型签名上要求 Num a => 约束。',
        '这里有一条重要原则：不要在 data 类型声明上添加类型类约束（现代 GHC 也已默认禁用 DatatypeContexts 扩展）。为什么这样写更好？假如写成 data (Ord k) => Map k v = ...，那么哪怕是一个根本不需要比较键大小的函数（例如仅仅把 Map 转为列表 toList），也被迫在签名里背上毫无意义的 Ord k 约束，造成整条调用链的约束污染。正确的做法是让 data 定义保持干净无约束，只在真正用到比较或算术的函数或 instance 签名上写约束。',
      ],
      keyPoints: [
        '类型构造子（如 Maybe、Vector、Either）接收类型参数，产出具体类型（如 Maybe Int）',
        '值构造子在值层面工作，类型构造子在类型层面工作，二者严格分层',
        '原则：不在 data 声明上附加类型类约束，约束只写在需要它的函数或 instance 签名中',
      ],
      pitfall: {
        title: '在 data 声明上附加类型类约束导致编译失败或约束污染',
        body: '在现代 GHC 中直接写 data Ord k => MyMap k v = MyMap [(k, v)] 会触发编译错误 Illegal datatype context (use DatatypeContexts): Ord k =>。即便强行开启过时扩展，连只做结构读取的 toList 也会被迫携带无用的 Ord k 约束。应把约束放在真正需要比较的函数签名上。',
        wrongCode: 'data Ord k => MyMap k v = MyMap [(k, v)]\n-- GHC 报错: Illegal datatype context (use DatatypeContexts)',
        rightCode: 'data MyMap k v = MyMap [(k, v)]\nlookupKey :: Ord k => k -> MyMap k v -> Maybe v',
      },
      code: {
        id: 'ch8-vector-adt',
        title: '参数化三维向量 Vector a 的加法、数乘与点积',
        description: 'LYAH 第八章经典 Vector a 案例：类型定义保持多态无约束，运算通过模式匹配直接实现。',
        code: `data Vector a = Vector a a a
vplus (Vector i j k) (Vector l m n) = Vector (i+l) (j+m) (k+n)
vectMult (Vector i j k) m = Vector (i*m) (j*m) (k*m)
scalarMult (Vector i j k) (Vector l m n) = i*l + j*m + k*n
(vplus (Vector 3 5 8) (Vector 9 2 8), vectMult (Vector 3 9 7) 10, scalarMult (Vector 4 9 5) (Vector 9 2 4))`,
        displayCode: `data Vector a = Vector a a a

vplus (Vector i j k) (Vector l m n) = Vector (i+l) (j+m) (k+n)
vectMult (Vector i j k) m           = Vector (i*m) (j*m) (k*m)
scalarMult (Vector i j k) (Vector l m n) = i*l + j*m + k*n

( vplus (Vector 3 5 8) (Vector 9 2 8)
, vectMult (Vector 3 9 7) 10
, scalarMult (Vector 4 9 5) (Vector 9 2 4)
)`,
        typeQuery: 'Just',
        expectedOutput: '(Vector 12 7 16,Vector 30 90 70,74)',
      },
    },
    {
      id: 'deriving-and-either',
      heading: 'deriving 自动派生、type 别名与 Either 储物柜案例',
      lead: '让编译器自动生成样板实例，并用 Either 把「为什么失败」清晰地写进返回类型。',
      content: [
        '自己造出新类型后，很快就会希望它能判等（Eq）、比大小（Ord）、打印（Show）、反序列化（Read）或者像星期一到星期日那样枚举（Enum、Bounded）。Haskell 允许你在 data 定义末尾直接写 deriving (Eq, Ord, Show, Read, Bounded, Enum)，让 GHC 自动按结构推导标准实例。其中自动派生 Ord 的比较规则非常明确：先定义的值构造子严格小于后定义的值构造子（因此 data Bool = False | True 中 False < True）；若构造子相同，则按字段从左到右逐一比较。',
        '除了用 data 创建全新类型，还可以用 type 关键字定义类型别名（Type Synonyms），给现有类型起一个更贴近业务的名称（例如 Prelude 的 type String = [Char] 或参数化别名 type AssocList k v = [(k, v)]）。那么何时选 type、何时选 data？type 只在编译期透明展开，能以零包装开销让签名更易读，但编译器不会阻止你把 type PhoneNumber = String 误传给需要 type Name = String 的函数；当领域存在互斥状态（如 Taken | Free）或希望编译器严格区分两种相同底层表示的值时，必须用 data（或第 11 章的 newtype）建立独立类型边界。',
        '当一个操作不仅可能失败，而且你希望告诉调用方「究竟是哪种原因失败」时，Maybe 的单个 Nothing 就显得信息不足了。这时可以使用标准库的双参数和类型 data Either a b = Left a | Right b。按全生态约定俗成的规则，Left 承载错误说明（如 String 或自定义错误枚举），Right 承载正确的计算结果（英语 Right 恰好有「正确」之意）。',
        '来看《Haskell 趣学指南》经典的中学储物柜查询案例 lockerLookup：每个储物柜处于 Taken（已占用）或 Free（空闲）两种状态之一，并配有一组开锁密码。查找指定编号储物柜时，可能发生两种不同失败——柜号不存在，或者柜子已被占用；只有存在且空闲时才返回密码。使用 Either String Code，三种结局全部被类型系统严格建模，调用方绝不可能遗漏任何一种异常分支。',
      ],
      derivation: {
        title: '追踪 lockerLookup 的三种分支结局',
        steps: [
          {
            expression: 'lockerLookup 101 lockers',
            note: '查到 (Free, "JAH3I") -> 返回 Right "JAH3I"（开锁成功）',
          },
          {
            expression: 'lockerLookup 100 lockers',
            note: '查到 (Taken, "ZD39I") -> 返回 Left "Locker 100 is already taken!"',
          },
          {
            expression: 'lockerLookup 102 lockers',
            note: 'lookup 返回 Nothing -> 返回 Left "Locker 102 doesn\'t exist!"',
          },
        ],
      },
      keyPoints: [
        'deriving (Eq, Ord, Enum, Bounded, Show, Read) 让编译器零样板生成结构化实例',
        'deriving Ord 按值构造子声明先后排序，同构造子则按字段从左向右字典序比较',
        'type 仅创建编译期透明别名提高可读性，不提供类型隔离；需要类型区分或分支状态时使用 data',
        'Either e a 约定 Left e 表示失败原因、Right a 表示成功结果，配合 either 组合子安全消费',
      ],
      code: {
        id: 'ch8-either-locker',
        title: 'Either 储物柜查询案例（lockerLookup）',
        description: '完整运行 LYAH 储物柜案例：清晰区分「柜号不存在」「已被占用」与「成功获取密码」三种结果。',
        code: `data LockerState = Taken | Free
lockers = [(100,(Taken,"ZD39I")),(101,(Free,"JAH3I")),(105,(Free,"QOTSA"))]
lockerLookup num table = case lookup num table of { Nothing -> Left ("Locker " ++ show num ++ " doesn't exist!"); Just (Taken, _) -> Left ("Locker " ++ show num ++ " is already taken!"); Just (Free, code) -> Right code }
(lockerLookup 101 lockers, lockerLookup 100 lockers, lockerLookup 999 lockers)`,
        displayCode: `data LockerState = Taken | Free

lockers =
  [ (100, (Taken, "ZD39I"))
  , (101, (Free,  "JAH3I"))
  , (105, (Free,  "QOTSA"))
  ]

lockerLookup num table =
  case lookup num table of
    Nothing          -> Left ("Locker " ++ show num ++ " doesn't exist!")
    Just (Taken, _)  -> Left ("Locker " ++ show num ++ " is already taken!")
    Just (Free, code) -> Right code

( lockerLookup 101 lockers
, lockerLookup 100 lockers
, lockerLookup 999 lockers
)`,
        typeQuery: 'either',
        expectedOutput: '(Right "JAH3I",Left "Locker 100 is already taken!",Left "Locker 999 doesn\'t exist!")',
      },
    },
    {
      id: 'recursive-data-structures',
      heading: '递归数据结构：自定义列表与二叉搜索树',
      lead: '当一个类型在自己的值构造子字段里引用自己时，链表、树与抽象语法树便应运而生。',
      content: [
        '既然构造子的字段可以是任意类型，它当然也可以是正在定义的这个类型本身。这种自引用定义就是递归数据结构。最简单的例子是自定义列表：data List a = Empty | Cons a (List a)，其中 Empty 对应 []，Cons 对应 (:)。事实上，Haskell 内置列表 [a] 只是把中缀构造子 (:) 与方括号做成了语法糖而已。你甚至可以声明带优先级的自定义中缀构造子（如 infixr 5 :-:，只要构造子以冒号 : 开头即可）。',
        '更进一步，让我们亲手构造一棵纯函数式二叉搜索树（Binary Search Tree, BST）：data Tree a = EmptyTree | Node a (Tree a) (Tree a) deriving (Show, Read, Eq)。一棵树要么是空树 EmptyTree，要么是一个保存值 a 并挂载左右两棵子树 Node a left right 的节点。二叉搜索树维护一条核心不变式：左子树所有节点值都小于当前节点，右子树所有节点值都大于当前节点。',
        '插入元素 treeInsert x tree 在纯函数式世界里格外干净：如果遇到 EmptyTree，就用 singleton x 生成一棵单节点叶子树；如果 x == a，返回原节点；如果 x < a，只递归重建左子树并直接复用（结构共享）原有右子树；如果 x > a，则只重建右子树。整条从根到叶的路径最多只新建 O(log n) 个节点。',
        '建树过程同样简洁：既然 treeInsert :: Ord a => a -> Tree a -> Tree a 的签名恰好是 (a -> b -> b)，我们只需把列表直接喂给第六章学过的 foldr treeInsert EmptyTree nums，一行代码就把整个列表折叠成了一棵有序二叉搜索树。',
      ],
      keyPoints: [
        '递归 ADT 用基本分支（EmptyTree）作为终止条件，用递归分支（Node a (Tree a) (Tree a)）承载子结构',
        '纯函数式树插入不会原地修改旧树，而是沿着根到叶路径复制新节点并共享其余子树',
        'foldr treeInsert EmptyTree nums 展示了高阶折叠与自定义递归结构的直接协作',
      ],
      code: {
        id: 'ch8-bst-tree',
        title: '纯函数式二叉搜索树：建树与 O(log n) 检索',
        description: '定义 Tree a，用 foldr treeInsert EmptyTree 批量插入元素并用 treeElem 检索目标值。',
        code: `data Tree a = EmptyTree | Node a (Tree a) (Tree a)
singleton x = Node x EmptyTree EmptyTree
treeInsert x EmptyTree = singleton x
treeInsert x (Node a left right) | x == a = Node x left right | x < a = Node a (treeInsert x left) right | otherwise = Node a left (treeInsert x right)
treeElem _ EmptyTree = False
treeElem x (Node a left right) | x == a = True | x < a = treeElem x left | otherwise = treeElem x right
numsTree = foldr treeInsert EmptyTree [8, 6, 4, 1, 7, 3, 5]
(treeElem 8 numsTree, treeElem 100 numsTree, treeElem 1 numsTree)`,
        displayCode: `data Tree a = EmptyTree | Node a (Tree a) (Tree a)

singleton x = Node x EmptyTree EmptyTree

treeInsert x EmptyTree = singleton x
treeInsert x (Node a left right)
  | x == a    = Node x left right
  | x < a     = Node a (treeInsert x left) right
  | otherwise = Node a left (treeInsert x right)

treeElem _ EmptyTree = False
treeElem x (Node a left right)
  | x == a    = True
  | x < a     = treeElem x left
  | otherwise = treeElem x right

numsTree = foldr treeInsert EmptyTree [8, 6, 4, 1, 7, 3, 5]
(treeElem 8 numsTree, treeElem 100 numsTree, treeElem 1 numsTree)`,
        typeQuery: 'foldr',
        expectedOutput: '(True,False,True)',
      },
    },
    {
      id: 'typeclasses-functor-kinds',
      heading: '自定义 Typeclass、Functor 初探与 Kind 系统',
      lead: '从「值有类型」更上一层楼：类型本身也有自己的「类型的类型」，称为 Kind。',
      content: [
        '前面我们用 deriving 让编译器自动生成 Eq 与 Show，但有时你需要自定义行为，或者干脆设计一套属于自己的多态接口。在 Haskell 中，Typeclass（类型类）就像一份行为契约，而不是面向对象里的「类」。以标准库 Eq 为例：class Eq a where (==) :: a -> a -> Bool; (/=) :: a -> a -> Bool，并在内部用相互递归给出默认实现（x /= y = not (x == y)），这样实现者只需提供最小完备定义（(==) 或 (/=) 之一）。',
        '来看交通灯的例子：data TrafficLight = Red | Yellow | Green。我们可以手写 instance Eq TrafficLight 决定灯色相等规则，手写 instance Show TrafficLight 让 Red 打印为 "Red light" 而非生硬的 "Red"。更有趣的是《Haskell 趣学指南》里模仿 JavaScript 弱类型真值判断的自定义类型类 class YesNo a where yesno :: a -> Bool——让 Int 的 0、空列表 []、Nothing 和 EmptyTree 返回 False，非空值返回 True。',
        '在此基础上，我们迎来贯穿后半本书的第一个高阶类型类——Functor。它的定义非常简短：class Functor f where fmap :: (a -> b) -> f a -> f b。请注意，这里的类型变量 f 不再是一个具体类型（如 Int 或 Bool），而是一个「接收一个类型参数的类型构造子」（如 Maybe、[]、Tree 或部分应用后的 Either e）。map 不过是列表上的 fmap。',
        '为了在编译期区分「具体类型」和「需要喂参数的类型构造子」，Haskell 引入了 Kind（类种，即类型的类型）系统，可在 GHCi 用 :k 查询：具体类型的 Kind 是 *（现代 GHC 也写作 Type），例如 Int :: *、Maybe Int :: *；接收一个类型参数的类型构造子 Kind 是 * -> *，例如 Maybe :: * -> *、[] :: * -> *、Tree :: * -> *；而 Either 需要两个类型参数才能变成具体类型，因此 Either :: * -> * -> *，部分应用一个参数后 Either String :: * -> *，恰好满足 Functor 对 f :: * -> * 的要求。',
      ],
      derivation: {
        title: '用 :k 透视类型构造子的 Kind 阶梯',
        steps: [
          {
            expression: ':k Int  ==>  Int :: *',
            note: '* 代表具体类型（可以拥有值的类型）',
          },
          {
            expression: ':k Maybe  ==>  Maybe :: * -> *',
            note: '接收一个具体类型，返回一个具体类型（如 Maybe Int）',
          },
          {
            expression: ':k Either  ==>  Either :: * -> * -> *',
            note: '接收两个具体类型；部分应用 Either String 得到 * -> *，因此 Functor 实例是 instance Functor (Either e)',
          },
          {
            expression: ':k Functor  ==>  Functor :: (* -> *) -> Constraint',
            note: 'Functor 自身是作用于 * -> * 类型构造子的约束',
          },
        ],
      },
      keyPoints: [
        'Typeclass 定义多态行为契约，instance 为具体类型提供实现，支持与类型定义解耦的「事后扩展」',
        'Functor 要求类型构造子 f 的 Kind 为 * -> *，因此列表是 Functor []，Either 必须固定左参数写成 Functor (Either e)',
        'Kind 是「类型的类型」：* 是具体类型，* -> * 是一元类型构造子，* -> * -> * 是二元类型构造子',
      ],
      pitfall: {
        title: '给 Functor 传入 Kind 不匹配的类型构造子',
        body: 'Functor 要求类型参数 f 的 Kind 必须是 * -> *。如果直接写 instance Functor Either where ...，GHC 会在编译期报错：Expected kind \'* -> *\', but \'Either\' has kind \'* -> * -> *\'。必须先部分应用左侧错误类型参数，写成 instance Functor (Either e)。',
        wrongCode: 'instance Functor Either where\n  fmap _ (Left e)  = Left e   -- Kind 错误：Either 是 * -> * -> *',
        rightCode: 'instance Functor (Either e) where\n  fmap _ (Left e)  = Left e\n  fmap f (Right x) = Right (f x)',
      },
      code: {
        id: 'ch8-functor-and-kind',
        title: '体验 fmap 跨容器映射与查询 :k Either',
        description: '对列表、Maybe、Either 三种不同上下文统一使用 fmap，直观体会 Functor 与 Kind (* -> *) 的统一抽象。',
        code: '(fmap (*2) [1,2,3], fmap (*2) (Just 10), fmap (*2) Nothing, fmap (++ "!") (Right "Haskell"), fmap (++ "!") (Left "err"))',
        displayCode: `( fmap (*2) [1, 2, 3]
, fmap (*2) (Just 10)
, fmap (*2) Nothing
, fmap (++ "!") (Right "Haskell")
, fmap (++ "!") (Left "err")
)`,
        typeQuery: 'fmap',
        expectedOutput: '([2,4,6],Just 20,Nothing,Right "Haskell!",Left "err")',
      },
      extraCodes: [
        {
          id: 'ch8-kind-query',
          title: '查询类型构造子 Either 的 Kind',
          description: '在 GHCi 中直接运行 :k Either 查看其高阶 Kind 签名。',
          code: ':k Either',
          expectedOutput: 'Either :: * -> * -> *',
        },
      ],
    },
  ],
  pitfallsSummary: [
    {
      title: '在 data 定义上添加类型类约束',
      detail: '例如 data Ord k => Map k v 会导致所有涉及 Map 的函数都背上不必要的约束；永远只在函数或 instance 上写约束。',
    },
    {
      title: '混淆类型构造子与值构造子',
      detail: '类型签名中只出现类型构造子（如 Shape、Maybe Int），模式匹配与表达式中只出现值构造子（如 Circle、Just x）。',
    },
    {
      title: '给 Functor 传入 Kind 不匹配的类型',
      detail: 'instance Functor Either 会因 Kind 冲突报错（期望 * -> *，实际 * -> * -> *），必须部分应用写成 instance Functor (Either e)。',
    },
  ],
  takeaways: [
    '你能用和类型（|）与积类型组合设计 ADT，让非法状态在类型层面无法被构造。',
    '你能分辨何时用 type 别名提高可读性、何时用 data 创建独立类型，以及为什么应避免在多构造子和类型里定义部分记录字段。',
    '你能解释为什么不在 data 声明中附加类型类约束，并能用 Either 清晰表达多种失败原因。',
    '你能用 :k 判断具体类型（*）与类型构造子（* -> *、* -> * -> *）的 Kind，并解释为什么 Functor 实例写成 Functor (Either e) 而非 Functor Either。',
  ],
  nextChapterPreview:
    '掌握自定义类型与类型类建模后，下一章将学习 Haskell 如何用 IO 类型将纯计算与终端、文件及外部副作用严格隔离。',
  quizzes: [
    {
      id: 'ch8-q1',
      question: '给定 data Shape = Circle Float | Rectangle Float Float，请问表达式 :t Circle 的类型是什么？',
      options: [
        'Shape',
        'Float -> Shape',
        'Shape -> Float',
        'Circle 不是函数，不能查类型',
      ],
      correctIndex: 1,
      hint: '回想一下值构造子在 Haskell 中的第一等身份。',
      explanation:
        '值构造子本身就是普通的柯里化函数。Circle 接收一个 Float 半径并构造出 Shape，所以其类型是 Float -> Shape。',
      codeCheck: ':t Just',
    },
    {
      id: 'ch8-q2',
      question: 'Either String 的 Kind（使用 :k Either String 查询）是什么？',
      options: [
        '*',
        '* -> *',
        '* -> * -> *',
        '(* -> *) -> Constraint',
      ],
      correctIndex: 1,
      hint: 'Either 的 Kind 是 * -> * -> *，喂入一个具体类型 String :: * 后还剩几个参数？',
      explanation:
        '类型构造子同样支持柯里化部分应用：Either :: * -> * -> * 吃掉一个具体类型 String :: * 后，剩下 * -> *，正因如此 Either String 才能成为 Functor 的实例。',
      codeCheck: ':k Either String',
    },
    {
      id: 'ch8-q3',
      question: '对于 data Day = Mon | Tue | Wed deriving (Eq, Ord, Enum, Bounded)，表达式 (Mon < Wed, succ Mon) 的结果是？',
      options: [
        '(True, Tue)',
        '(False, Tue)',
        '(True, Wed)',
        '编译报错：枚举类型不能比较大小',
      ],
      correctIndex: 0,
      hint: '自动派生 Ord 与 Enum 均遵循值构造子从左到右的声明顺序。',
      explanation:
        'deriving Ord 规定先声明的构造子更小（Mon < Tue < Wed），deriving Enum 规定 succ 取下一个声明的构造子，因此结果为 (True, Tue)。',
      codeCheck: '(False < True, succ \'a\')',
    },
  ],
  exercises: [
    {
      prompt: '基于二叉搜索树 data Tree a = EmptyTree | Node a (Tree a) (Tree a)，编写中序遍历函数 inorder :: Tree a -> [a]，验证它把任意插入顺序的树还原为升序列表。',
      hint: '空树返回 []；Node x l r 返回 inorder l ++ [x] ++ inorder r。',
      solution: 'inorder EmptyTree = []; inorder (Node x l r) = inorder l ++ [x] ++ inorder r',
      ghciCode: `data Tree a = EmptyTree | Node a (Tree a) (Tree a)
treeInsert x EmptyTree = Node x EmptyTree EmptyTree
treeInsert x (Node a l r) | x == a = Node x l r | x < a = Node a (treeInsert x l) r | otherwise = Node a l (treeInsert x r)
inorder EmptyTree = []
inorder (Node x l r) = inorder l ++ [x] ++ inorder r
inorder (foldr treeInsert EmptyTree [8, 6, 4, 1, 7, 3, 5])`,
    },
    {
      prompt: '编写一个对自定义二叉树做逐节点映射的函数 treeMap :: (a -> b) -> Tree a -> Tree b，把树中所有节点数值乘以 10 后做中序遍历。',
      hint: '这正是后续 Tree 成为 Functor 实例时 fmap 的核心实现。',
      solution: 'treeMap _ EmptyTree = EmptyTree; treeMap f (Node x l r) = Node (f x) (treeMap f l) (treeMap f r)',
      ghciCode: `data Tree a = EmptyTree | Node a (Tree a) (Tree a)
treeMap _ EmptyTree = EmptyTree
treeMap f (Node x l r) = Node (f x) (treeMap f l) (treeMap f r)
inorder EmptyTree = []
inorder (Node x l r) = inorder l ++ [x] ++ inorder r
t = Node 5 (Node 2 EmptyTree EmptyTree) (Node 8 EmptyTree EmptyTree)
inorder (treeMap (*10) t)`,
    },
    {
      prompt: '用 Either String Double 编写一个安全除法 safeDiv :: Double -> Double -> Either String Double，除以 0 时返回 Left "Division by zero"，并用 either 函数将结果格式化为字符串。',
      hint: 'either id (\\v -> "Result: " ++ show v) 可以分别处理 Left 和 Right 两种情况。',
      solution: 'safeDiv _ 0 = Left "Division by zero"; safeDiv x y = Right (x / y)',
      ghciCode: 'let safeDiv _ 0 = Left "Division by zero"; safeDiv x y = Right (x / y); render = either ("Error: " ++) (\\v -> "OK: " ++ show v) in (render (safeDiv 10 2), render (safeDiv 10 0))',
    },
  ],
};
