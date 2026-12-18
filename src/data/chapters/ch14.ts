import type { Chapter } from '../../types/haskell';

export const ch14: Chapter = {
  id: 14,
  slug: 'zippers',
  partNumber: '第 14 章',
  lyahTitle: 'Zippers',
  title: 'Zippers 数据结构',
  subtitle: '不可变树焦点机制、面包屑回溯栈、List Zipper、文件系统与 Maybe 安全导航',
  stage: 'monads-structures',
  stageLabel: '第四阶段 · Monad 家族与不可变结构',
  difficulty: '核心难点',
  readingMinutes: 24,
  summary:
    '以 Gerard Huet 发明的纯函数式数据结构杰作 Zipper 为全书画上圆满句点：直面“不可变树缺乏父指针、每次深层修改都要从根重建路径”的经典难题，通过把树“拉链式地由内向外翻转”为 (当前焦点子树, 面包屑回溯栈)，在零可变内存的前提下做到 O(1) 上下左右游走与原地感局部更新；进而推广到 List Zipper、多叉树文件系统 Zipper，并与第十二章的 Maybe Monad 合体实现绝不越界崩溃的安全链式导航。',
  epigraph: {
    quote: '在纯函数式世界里，我们不靠可变指针回到父节点，而是把沿途走过的世界折成面包屑放进口袋，需要时 O(1) 摊开复原。',
    source: '《Haskell 趣学指南》第十四章导读',
  },
  learningGoals: [
    '理解不可变数据结构做深层局部更新的痛点，建立“Focus（焦点）+ Context（上下文面包屑）”的空间直觉',
    '完整实现二叉树 Zipper：LeftCrumb / RightCrumb、goLeft、goRight、goUp、modify、attach、topMost 与 (-:) 管道算子',
    '掌握 List Zipper ([a], [a]) 双向 O(1) 移动与局部编辑原理，理解纯函数式文本编辑器光标模型',
    '能够将 Zipper 推广至任意多叉树结构（如简易文件系统 FSItem），并结合 Maybe Monad 与 (>>=) 实现安全防越界导航',
  ],
  relatedReduction: 'adt-zipper',
  relatedAnimation: 'zipper-navigation',
  relatedLab: 'micro',
  hackageRefs: ['maybe-combinators', 'typeclass-monad', 'prelude-compose'],
  sections: [
    {
      id: 'ch14-zipper-intuition',
      heading: '不可变树局部修改的困境与 Zipper 破局直觉',
      lead: '没有 parent 指针、也不能原地改字段——纯函数式树如何在不每次从根重走一遍的情况下，高效编辑深处的某个节点？',
      content: [
        '在 C、Java 或 Python 里，如果你想修改一棵百万节点二叉树深处的某片叶子，只需拿着指向该节点的指针直接覆写 node.value = \'P\'，想回到父节点就顺着 node.parent 指针往上爬。但在纯函数式的 Haskell 里，一切数据都是不可变的（Immutable）：节点内部不可能保存一个双向互指的可变 parent 指针（如果子节点指回父节点，修改子节点就会连环迫使整个宇宙同时重建）。',
        '最直接的纯函数修改方案是传递一串方向指令 [L, R, L]（从根节点一路指示向左还是向右），每修改一次就从树根重新递归下来并沿着路径重建父节点链。但如果你的编辑器光标正停留在第 50 层，需要连续编辑同一邻域的十个相邻节点，每次都从根节点重新走 50 步不仅效率低下（每次 O(depth)），在代码表达上也极其别扭。',
        '1997 年，法国计算机科学家 Gerard Huet 提出了名为 Zipper（拉链）的天才构想：既然我们一次只关心树里的某一个“当前聚焦子树（Focus）”，那就干脆把整棵树像拉开拉链一样“由内向外翻转”！我们不再总是抱着根节点不放，而是把当前聚焦的子树直接攥在手里，同时用一个栈（Breadcrumbs，灵感来自《糖果屋》沿途撒下的面包屑）记下刚才一路走下来时留下的每一个十字路口：每块面包屑里既记录“我们刚才是向左拐还是向右拐”，又完好无损地存下“父节点的值”以及“刚才没进去的那一侧兄弟子树”！',
        '令人惊叹的是，这种设计完美保留了纯不可变性的全部红利——未曾涉足的兄弟子树连一个字节都不会复制（完全结构共享 Structural Sharing），同时无论焦距藏在树多深的地方，向左右下潜、向上回溯、修改当前节点、甚至替换整棵子树，全部只需严格 O(1) 时间！',
      ],
      imperativeContrast: {
        title: '深层局部更新：可变 parent 指针 vs 纯函数 Zipper 焦点模型',
        imperativeLabel: '命令式可变树指针',
        imperative: `// 原地修改破坏历史快照，多线程读写必须加锁：
cursor = cursor.left;
cursor = cursor.right;
cursor.value = 'P';
cursor = cursor.parent; // 依赖维护易出错的双向父指针`,
        haskell: `-- Zipper 将整棵树表示为 (当前焦点子树, 面包屑上下文栈)：
-- 历史快照自动永久保留，每步移动与修改均为 O(1) 纯函数：
let newFocus = (freeTree, []) -: goLeft -: goRight -: modify (const 'P') -: goUp`,
        insight:
          'Zipper 在数据结构理论中有一个极富诗意的别名——“类型的形式导数（One-Hole Context）”：把原树上挖掉一个“洞（当前焦点）”，剩下的残缺外壳就是 Breadcrumbs；把焦点填回洞里，整棵树立刻完整如初！',
      },
      derivation: {
        title: '直觉推演：从根出发连续下潜时，树与面包屑栈如何同步变化？',
        steps: [
          {
            expression: '初始状态：(Node \'P\' leftTree rightTree, [])',
            note: '焦点在根节点，面包屑栈为空 []，表示尚未离开过根。',
          },
          {
            expression: '执行 goLeft  ==>  (leftTree, [LeftCrumb \'P\' rightTree])',
            note: '焦点移入左子树；父节点值 \'P\' 与未进入的右子树 rightTree 打包为 LeftCrumb 压入栈顶。',
          },
          {
            expression: '执行 modify (const \'X\')  ==>  (Node \'X\' ll lr, [LeftCrumb \'P\' rightTree])',
            note: 'O(1) 仅重建当前焦点根节点，栈内 rightTree 与全部未访问子树零拷贝共享！',
          },
          {
            expression: '执行 goUp  ==>  (Node \'P\' (Node \'X\' ll lr) rightTree, [])',
            note: '弹出栈顶 LeftCrumb \'P\' rightTree，把修改后的焦点放回左侧、rightTree 放回右侧，瞬间复原父节点！',
          },
        ],
      },
      keyPoints: [
        'Zipper = (Focus, Context)——将“关注点”置于数据结构最外层，使其可直接 O(1) 模式匹配',
        '每次局部修改只分配从修改点到未来回溯路径上的少量新节点，未触碰分支 100% 结构共享',
        '旧版本 Zipper 值在修改后依然完好无损，天然支持无限级 Undo / Redo 历史快照',
      ],
    },
    {
      id: 'ch14-tree-zipper',
      heading: '二叉树 Zipper 完整实现：Breadcrumbs、局部修改与 (-:) 管道',
      lead: '仅仅几十行纯代数数据类型与模式匹配，就能打造出精准可逆的纯函数式树形焦点模型。',
      content: [
        '如果面包屑只记录方向（data Direction = L | R），你会发现你可以一路往下走，却永远回不去了——因为丢掉了刚才经过的父节点值和另一侧兄弟子树！因此，真正可逆的面包屑必须定义为：data Crumb a = LeftCrumb a (Tree a) | RightCrumb a (Tree a)，再定义 type Breadcrumbs a = [Crumb a] 与 type Zipper a = (Tree a, Breadcrumbs a)。',
        '请仔细核对两个构造子的对称设计：当你对 (Node x l r, bs) 执行 goLeft 时，你走进了左子树 l，留下的是父值 x 和未走的右子树 r，所以压入 LeftCrumb x r，新状态为 (l, LeftCrumb x r : bs)；反之，执行 goRight 时，你走进了右子树 r，留下父值 x 和未走的左子树 l，压入 RightCrumb x l，新状态为 (r, RightCrumb x l : bs)。',
        '回退函数 goUp 则是完美的逆运算：若栈顶是 LeftCrumb x r，说明当前焦点 t 原本是 x 的左孩子，直接拼回 (Node x t r, bs)；若栈顶是 RightCrumb x l，说明当前焦点 t 原本是 x 的右孩子，拼回 (Node x l t, bs)！一路循环 goUp 直到面包屑为空 [] 的函数 topMost，则负责把拉链彻底拉合，还原整棵更新后的二叉树。',
        '在此之上，局部编辑只需两行：modify :: (a -> a) -> Zipper a -> Zipper a 直接把函数作用到焦点节点的值上；attach :: Tree a -> Zipper a -> Zipper a 可以用一棵全新的子树直接替换当前焦点（例如往空叶节点挂载新枝条）。最后，定义一个左结合的管道算子 x -: f = f x，原本由内向外套括号的 goUp (modify (const \'P\') (goRight (goLeft (tree, [])))) 就变成了顺滑的从左向右流式操作：(tree, []) -: goLeft -: goRight -: modify (const \'P\') -: topMost！',
      ],
      embedReduction: 'adt-zipper',
      derivation: {
        title: '核心操作签名的数学对称性',
        steps: [
          {
            expression: 'goLeft  (Node x l r, bs) = (l, LeftCrumb x r : bs)',
            note: '下潜至左子树，将 (父值, 右兄弟) 压入面包屑栈顶（O(1)）。',
          },
          {
            expression: 'goRight (Node x l r, bs) = (r, RightCrumb x l : bs)',
            note: '下潜至右子树，将 (父值, 左兄弟) 压入面包屑栈顶（O(1)）。',
          },
          {
            expression: 'goUp (t, LeftCrumb x r : bs) = (Node x t r, bs)',
            note: '左面包屑复原：当前焦点 t 装回左侧，存储的 r 装回右侧（O(1)）。',
          },
          {
            expression: 'goUp (t, RightCrumb x l : bs) = (Node x l t, bs)',
            note: '右面包屑复原：存储的 l 装回左侧，当前焦点 t 装回右侧（O(1)）。',
          },
          {
            expression: 'modify f (Node x l r, bs) = (Node (f x) l r, bs);  attach t (_, bs) = (t, bs)',
            note: '焦点改值与子树替换均无需触碰面包屑栈，严格 O(1)！',
          },
        ],
      },
      keyPoints: [
        '记住反直觉的关键点：LeftCrumb 保存的是“未进入的右子树”，RightCrumb 保存的是“未进入的左子树”',
        '(-:) 定义为 x -: f = f x（在现代 Data.Function 中标准库已内置为 (&) 运算符！）',
        '结合上方「ADT 与 Zipper 等式归约步进器」，单步观察 goLeft / goRight / modify / goUp 如何通过面包屑栈实现 O(1) 结构共享更新',
      ],
      pitfall: {
        title: '经典笔误：在 goUp 还原 RightCrumb 时把左右子树拼反',
        body: '写出 LeftCrumb x r 时你走的是左边，所以回来时焦点 t 在左、r 在右（Node x t r）；写出 RightCrumb x l 时你走的是右边，所以回来时存储的 l 必须在左、焦点 t 在右（Node x l t）。一旦写反，向上回退一次就会把整棵子树镜像翻转！',
        wrongCode: '-- 错把 RightCrumb 的左右顺序拼反：\ngoUp (t, RightCrumb x l : bs) = (Node x t l, bs)',
        rightCode: '-- 正确：l 是原本的左子树，当前焦点 t 是原本的右子树：\ngoUp (t, RightCrumb x l : bs) = (Node x l t, bs)',
      },
      code: {
        id: 'ch14-tree-zipper-full',
        title: '二叉树 Zipper 全套操作：下潜、改值、挂载与拉链还原',
        description: '使用 ADT 定义 Tree 与 Crumb，借助 (-:) 管道算子下潜至左子树的右节点改值为 \'P\'，再调用 topMost 还原整棵树。',
        code: `data Tree a = Empty | Node a (Tree a) (Tree a)
data Crumb a = LeftCrumb a (Tree a) | RightCrumb a (Tree a)
let (-:) x f = f x
    goLeft  (Node x l r, bs) = (l, LeftCrumb x r : bs)
    goRight (Node x l r, bs) = (r, RightCrumb x l : bs)
    goUp (t, LeftCrumb x r : bs)  = (Node x t r, bs)
    goUp (t, RightCrumb x l : bs) = (Node x l t, bs)
    modify f (Node x l r, bs) = (Node (f x) l r, bs)
    modify _ (Empty, bs)      = (Empty, bs)
    attach t (_, bs)          = (t, bs)
    topMost (t, []) = (t, [])
    topMost z       = topMost (goUp z)
    t0 = Node 'A' (Node 'B' (Node 'D' Empty Empty) (Node 'E' Empty Empty)) (Node 'C' Empty Empty)
    zEdited = (t0, []) -: goLeft -: goRight -: modify (const 'P')
    (tUpdated, _) = topMost zEdited
in (zEdited, tUpdated)`,
        typeQuery: 'flip',
        expectedOutput:
          "((Node 'P' Empty Empty,[RightCrumb 'B' (Node 'D' Empty Empty),LeftCrumb 'A' (Node 'C' Empty Empty)]),Node 'A' (Node 'B' (Node 'D' Empty Empty) (Node 'P' Empty Empty)) (Node 'C' Empty Empty))",
      },
    },
    {
      id: 'ch14-navigation-and-list',
      heading: '面包屑轨迹导航与 List Zipper：双栈光标的 O(1) 艺术',
      lead: '把列表视为“只有右孩子的一元退化树”，它的 Zipper 瞬间化繁为简，成为纯函数式文本编辑器的核心引擎。',
      content: [
        '理解了二叉树 Zipper 之后，再回过头来看最普通的单向列表 [a]，你会发现一个美妙的退化：列表的每一个非空节点 (x:xs) 只有一个“下一个分支”xs，根本没有分叉！因此，每当你沿着列表向前走一步，面包屑不需要区分左拐还是右拐，只需记下刚刚越过的那个元素 x 即可。',
        '于是，列表 Zipper 的类型声明精炼到只有一行：type ListZipper a = ([a], [a])！第一个列表存放“从当前光标位置开始向右延伸的剩余元素”，第二个列表则充当面包屑栈，以逆序存放“光标左侧已经越过的历史元素”。',
        '仔细体会这个“逆序存放”的精妙之处：假设整张列表是 [1, 2, 3, 4]，光标正停在 3 上，那么 ListZipper 的状态就是 ([3, 4], [2, 1])。此时紧邻光标左侧的元素 2 恰好端坐在面包屑栈的头部！因此无论你是向右前进一格 goForward (x:xs, bs) = (xs, x:bs)，还是向左后退一格 goBack (xs, b:bs) = (b:xs, bs)，又或者在光标处插入/删除/改写元素，全部只是单向链表的表头 (:) 拆装——严格 O(1) 时间！',
        '这并非纸上谈兵的玩具：纯函数式窗口管理器 XMonad 用 StackSet（本质上就是多层嵌套的 List Zipper）管理多显示器与当前焦点窗口；而著名的高效文本编辑器数据结构 Gap Buffer / 双栈光标模型，在数学上与 List Zipper 完全同构！',
      ],
      embedAnimation: 'zipper-navigation',
      imperativeContrast: {
        title: '编辑器光标移动与中间插入：单向链表 O(n) vs List Zipper O(1)',
        imperativeLabel: '普通单向链表按索引编辑',
        imperative: `// 在普通不可变链表第 k 处插入元素，每次都要从头拷贝前 k 个节点：
insertAt k val xs = take k xs ++ [val] ++ drop k xs  -- O(k) 耗时且无法直接向左回退`,
        haskell: `-- List Zipper 把光标拆成 (右侧列表, 逆序左侧栈)：
goForward (x:xs, bs) = (xs, x:bs)        -- O(1) 右移
goBack    (xs, b:bs) = (b:xs, bs)        -- O(1) 左移
insertCur v (xs, bs) = (v:xs, bs)        -- O(1) 光标处插入！`,
        insight:
          '把线性结构在焦点处“掰成两半”，让左侧那半倒转过来对着焦点，单向链表瞬间拥有了双向链表般的 O(1) 双向游走与局部插删能力，同时仍保持 100% 纯不可变！',
      },
      derivation: {
        title: '轨迹推演：在列表 [10, 20, 30, 40] 上游走、改写并还原',
        steps: [
          {
            expression: '初始状态：([10, 20, 30, 40], [])',
            note: '光标停在表头 10，左侧尚未越过任何元素。',
          },
          {
            expression: '两次 goForward  ==>  ([30, 40], [20, 10])',
            note: '越过 10 和 20；注意栈顶是最近越过的 20！',
          },
          {
            expression: 'modifyFocus (*10)  ==>  ([300, 40], [20, 10])',
            note: 'O(1) 改写当前光标元素 30 -> 300。',
          },
          {
            expression: 'goBack  ==>  ([20, 300, 40], [10])',
            note: 'O(1) 弹出 20 放回右侧列表头部，光标优雅左移一格。',
          },
          {
            expression: 'toList (xs, bs) = reverse bs ++ xs  ==>  [10, 20, 300, 40]',
            note: '需要还原完整列表时，将左侧栈反转并与右侧拼接即可。',
          },
        ],
      },
      keyPoints: [
        'ListZipper a = ([a], [a])：第一项为“当前及后续”，第二项为“已越过的逆序历史栈”',
        '前进、后退、光标处插入、删除、改写全为 O(1) 纯操作',
        '配合上方的 Manim 动画剧场，可以清晰看到焦点移动与面包屑入栈/出栈的镜像联动',
      ],
      code: {
        id: 'ch14-list-zipper-ops',
        title: 'List Zipper 全功能操作：前进、后退、插入与还原',
        description: '模拟文本光标在列表 [10,20,30,40] 上移动两次、修改焦点、插入新元素并左移还原。',
        code: `let (-:) x f = f x
    goForward (x:xs, bs)    = (xs, x:bs)
    goBack    (xs, b:bs)    = (b:xs, bs)
    modifyCur f (x:xs, bs)  = (f x : xs, bs)
    insertCur v (xs, bs)    = (v : xs, bs)
    toList    (xs, bs)      = reverse bs ++ xs
    z1 = ([10, 20, 30, 40], []) -: goForward -: goForward -: modifyCur (*10) -: insertCur 25 -: goBack
in (z1, toList z1)`,
        typeQuery: '(:)',
        expectedOutput: '(([20,25,300,40],[10]),[10,20,25,300,40])',
      },
    },
    {
      id: 'ch14-filesystem-and-safe-zipper',
      heading: '简易文件系统 Zipper 与 Maybe Monad 安全防越界',
      lead: 'Zipper 绝不仅限于二叉树和列表——把它推广到任意多叉树就能打造纯函数式目录浏览器，再套上 Maybe Monad 就能彻底根除越界崩溃！',
      content: [
        '现实世界的目录树是一棵多叉树：每个节点要么是一个文件 File Name Data，要么是一个包含任意多项子内容的文件夹 Folder Name [FSItem]。要为这样一棵多叉树构造 Zipper，只需思考一个核心问题：“当我从当前文件夹进入其中一个名为 target 的子项时，需要把什么存进面包屑 FSCrumb，将来 fsUp 时才能丝毫不差地还原父文件夹？”',
        '答案既优雅又直观：我们只需要记录三样东西——父文件夹的名字 name、位于目标子项左侧的所有兄弟项 ls，以及位于目标子项右侧的所有兄弟项 rs！即 data FSCrumb = FSCrumb Name [FSItem] [FSItem]。于是进入指定子项 fsTo name (Folder folderName items, bs) 只需用 break 沿着 items 找到目标 item，把左边切为 ls、右边切为 rs，压入 FSCrumb folderName ls rs 即可；而返回上级目录 fsUp (item, FSCrumb name ls rs : bs) 直接拼回 Folder name (ls ++ [item] ++ rs)！在此基础上，fsRename（重命名文件或目录）和 fsNewFile（在当前目录新建文件）都只需一两行纯代码！',
        '然而，回头审视我们迄今写的所有 goLeft、goRight、goUp 与 fsTo，它们都潜伏着一个不容忽视的工程隐患：它们都是“偏函数（Partial Functions）”！如果你对一棵空树 Empty 调用 goLeft，或者已经在根节点（面包屑为 []）却还执意调用 goUp，又或者 fsTo 了一个不存在的文件名，程序就会立刻抛出 Non-exhaustive patterns 运行时异常！',
        '解决办法正是第十二章的王牌搭档——Maybe Monad！我们把所有导航函数的返回类型全部升级为 Maybe (Zipper a)：合法移动返回 Just newZipper，触碰边界（空节点或根目录再向上）则优雅返回 Nothing！随后只需把流式算子 (-:) 替换为 (>>=)，整条导航链路就变成了 return (tree, []) >>= goLeft >>= goRight >>= goUp——一旦中途任何一步越界，整条链立刻安静地短路为 Nothing，永远不会崩溃！至此，ADT、模式匹配、高阶函数、Zipper 与 Monad 终于完美闭环。',
      ],
      keyPoints: [
        '多叉树（文件系统）面包屑 FSCrumb = FSCrumb 父目录名 左侧兄弟列表 右侧兄弟列表',
        'fsTo 用 break 定位目标项并拆分左右兄弟；fsUp 用 ls ++ [item] ++ rs 完整复原父文件夹顺序',
        '生产级 Zipper 永远应当把导航函数包装为 Zipper a -> Maybe (Zipper a)（或 Either NavError），配合 >>= 串联安全路径',
      ],
      pitfall: {
        title: '生产级必避坑：绝不要把未处理空边界的偏函数 Zipper 暴露给外部输入',
        body: '教材为了循序渐进，前半章先写了不带 Maybe 的 goLeft / goUp。但在真实应用中，用户输入的文件路径、树导航指令或编辑器快捷键随时可能撞到边界（空叶子、根节点、列表首尾）。务必为所有边界分支补齐返回 Nothing 的模式，并用 (>>=) 驱动导航！',
        wrongCode: '-- 偏函数版本：在根节点调用 goUp 会直接触发运行时异常崩溃！\ngoUp (t, LeftCrumb x r : bs) = (Node x t r, bs)',
        rightCode: '-- 安全全函数版本：用 Maybe 兜底所有边界：\nsafeGoUp (t, LeftCrumb x r : bs)  = Just (Node x t r, bs)\nsafeGoUp (t, RightCrumb x l : bs) = Just (Node x l t, bs)\nsafeGoUp (_, [])                  = Nothing',
      },
      code: {
        id: 'ch14-fs-zipper',
        title: '简易文件系统 Zipper：进入目录、重命名、新建文件与返回上级',
        description: '在不可变目录树中进入 "pics" 文件夹，新建文件 "lambda.png" 并重命名目录，再一路 fsUp 返回根目录。',
        code: `data FSItem = File String String | Folder String [FSItem]
data FSCrumb = FSCrumb String [FSItem] [FSItem]
let (-:) x f = f x
    nameIs name (Folder fn _) = name == fn
    nameIs name (File fn _)   = name == fn
    fsTo name (Folder folderName items, bs) =
      let (ls, item:rs) = break (nameIs name) items
      in (item, FSCrumb folderName ls rs : bs)
    fsUp (item, FSCrumb name ls rs : bs) = (Folder name (ls ++ [item] ++ rs), bs)
    fsRename newName (Folder _ items, bs) = (Folder newName items, bs)
    fsRename newName (File _ dat, bs)     = (File newName dat, bs)
    fsNewFile item (Folder folderName items, bs) = (Folder folderName (item : items), bs)
    myDisk = Folder "root" [File "readme.md" "LYAH", Folder "pics" [File "skull.jpg" "img"]]
    (updatedDisk, _) = (myDisk, []) -: fsTo "pics" -: fsNewFile (File "lambda.png" "svg") -: fsRename "gallery" -: fsUp
in updatedDisk`,
        typeQuery: 'break',
        expectedOutput:
          'Folder "root" [File "readme.md" "LYAH",Folder "gallery" [File "lambda.png" "svg",File "skull.jpg" "img"]]',
      },
      extraCodes: [
        {
          id: 'ch14-safe-maybe-zipper',
          title: 'Maybe Monad + 二叉树/列表 Zipper：越界安全短路导航',
          description: '将 goLeft / goRight / goUp 升级为返回 Maybe 的安全版本，用 (>>=) 链式导航并验证越界时优雅返回 Nothing。',
          code: `data Tree a = Empty | Node a (Tree a) (Tree a)
data Crumb a = LeftCrumb a (Tree a) | RightCrumb a (Tree a)
let goLeft  (Node x l r, bs) = Just (l, LeftCrumb x r : bs)
    goLeft  (Empty, _)       = Nothing
    goRight (Node x l r, bs) = Just (r, RightCrumb x l : bs)
    goRight (Empty, _)       = Nothing
    goUp (t, LeftCrumb x r : bs)  = Just (Node x t r, bs)
    goUp (t, RightCrumb x l : bs) = Just (Node x l t, bs)
    goUp (_, [])                  = Nothing
    t = Node 10 (Node 5 Empty Empty) (Node 20 Empty Empty)
    okPath   = return (t, []) >>= goLeft >>= goUp >>= goRight
    badDown  = return (t, []) >>= goLeft >>= goLeft >>= goLeft
    badUp    = return (t, []) >>= goUp
in (okPath, badDown, badUp)`,
          typeQuery: '(>>=)',
          expectedOutput: '(Just (Node 20 Empty Empty,[RightCrumb 10 (Node 5 Empty Empty)]),Nothing,Nothing)',
        },
      ],
    },
  ],
  pitfallsSummary: [
    {
      title: 'LeftCrumb 存右子树，RightCrumb 存左子树',
      detail: '因为你进入的是左侧，所以“被留在身后等待未来拼回”的是父节点值与右侧兄弟子树；切勿在 goUp 时拼反左右参数。',
    },
    {
      title: 'List Zipper 的左侧面包屑栈是逆序存放的',
      detail: '逆序才能保证紧邻光标左侧的元素永远位于栈顶实现 O(1) goBack；还原完整列表时务必 reverse bs ++ xs。',
    },
    {
      title: '裸 Zipper 导航函数是偏函数，越界会崩溃',
      detail: '实际工程中应始终使用 Zipper a -> Maybe (Zipper a)（或 Either）包装移动函数，并用 >>= 串联路径导航。',
    },
  ],
  quizzes: [
    {
      id: 'ch14-q1',
      question: '在二叉树 Zipper 中，当你对 (Node x l r, bs) 执行 goLeft 后，压入面包屑栈顶的是什么？',
      options: [
        'LeftCrumb x l（父节点值与刚刚进入的左子树）',
        'LeftCrumb x r（父节点值与未进入的右子树）',
        'RightCrumb x r（右方向标记与右子树）',
        '仅保存方向标记 L，无需保存子树',
      ],
      correctIndex: 1,
      hint: '左子树 l 已经成为当前焦点 Focus 了，需要被暂存起来以备将来 goUp 还原的是哪一部分？',
      explanation:
        '执行 goLeft 后，l 变为新的当前焦点，而父节点值 x 与未被进入的右子树 r 必须存入 LeftCrumb x r 中，这样将来调用 goUp 时才能拼回 Node x l r。',
    },
    {
      id: 'ch14-q2',
      question: '给定 List Zipper 状态 ([30, 40], [20, 10])，依次执行一次 goBack 与一次 modifyCur (+5) 后，状态变为？',
      options: [
        '([25, 30, 40], [10])',
        '([15, 30, 40], [20])',
        '([35, 40], [20, 10])',
        '([30, 40], [25, 10])',
      ],
      correctIndex: 0,
      hint: 'goBack 会弹出面包屑栈 [20, 10] 的栈顶元素 20 放回右侧列表头部，随后 modifyCur 只修改右侧列表的首元素。',
      explanation:
        'goBack ([30,40], [20,10]) 弹出 20 得到 ([20,30,40], [10])；接着 modifyCur (+5) 对当前焦点首元素 20 加 5，得到 ([25,30,40], [10])。',
      codeCheck: 'let goBack (xs, b:bs) = (b:xs, bs); modifyCur f (x:xs, bs) = (f x : xs, bs) in modifyCur (+5) (goBack ([30,40], [20,10]))',
    },
    {
      id: 'ch14-q3',
      question: '为什么在 Zipper 导航函数中引入 Maybe Monad（如 goLeft :: Zipper a -> Maybe (Zipper a)）是最佳实践？',
      options: [
        '因为 Maybe 能让 goLeft 的时间复杂度从 O(n) 降为 O(1)',
        '因为 Maybe 允许把导航失败（如对空子树下潜或在根节点上移）转为安全的 Nothing，并通过 >>= 自动短路整条导航链',
        '因为 Haskell 编译器禁止非 Maybe 返回类型的模式匹配',
        '因为 Maybe 可以自动把文件系统目录转成二叉树',
      ],
      correctIndex: 1,
      hint: '思考当用户连续执行 goLeft >>= goLeft >>= goLeft 超出树深时会发生什么。',
      explanation:
        '裸 Zipper 的 goLeft/goUp 在空树或根节点处是偏函数会抛异常；用 Maybe 包装后，越界返回 Nothing 并借 (>>=) 自动短路后续移动，使任意导航链都成为全函数。',
    },
  ],
  exercises: [
    {
      prompt: '在 List Zipper 中编写两个 O(1) 函数：deleteCur（删除当前光标焦点元素）与 goToStart（递归调用 goBack 回到列表最开头）。',
      hint: 'deleteCur 匹配 (x:xs, bs) 返回 (xs, bs)；goToStart 匹配 (xs, []) 为终止条件。',
      solution:
        'deleteCur :: ListZipper a -> ListZipper a\ndeleteCur (_:xs, bs) = (xs, bs)\ndeleteCur ([], bs)   = ([], bs)\n\ngoToStart :: ListZipper a -> ListZipper a\ngoToStart (xs, []) = (xs, [])\ngoToStart z        = goToStart (goBack z)',
      ghciCode: 'let goBack (xs, b:bs) = (b:xs, bs); deleteCur (_:xs, bs) = (xs, bs); goToStart (xs, []) = (xs, []); goToStart z = goToStart (goBack z) in goToStart (deleteCur ([30,40], [20,10]))',
    },
    {
      prompt: '将简易文件系统的 fsTo 与 fsUp 升级为安全版本 safeFsTo / safeFsUp（返回 Maybe FSZipper）：当目标文件名不存在于当前文件夹，或在根目录调用 safeFsUp 时返回 Nothing。',
      hint: '对 break (nameIs name) items 的结果进行模式匹配：若右侧列表为空 []，说明未找到目标项，返回 Nothing。',
      solution:
        'safeFsTo :: Name -> FSZipper -> Maybe FSZipper\nsafeFsTo name (Folder folderName items, bs) =\n  case break (nameIs name) items of\n    (ls, item:rs) -> Just (item, FSCrumb folderName ls rs : bs)\n    (_,  [])      -> Nothing\nsafeFsTo _ _ = Nothing\n\nsafeFsUp :: FSZipper -> Maybe FSZipper\nsafeFsUp (item, FSCrumb name ls rs : bs) = Just (Folder name (ls ++ [item] ++ rs), bs)\nsafeFsUp (_, []) = Nothing',
    },
    {
      prompt: '在安全二叉树 Zipper 中，使用 return (t, []) >>= goRight >>= goLeft 为一棵二叉树导航，并对比目标节点存在与不存在两种情形的输出。',
      hint: '确保 goLeft 与 goRight 对 Empty 返回 Nothing，再使用 >>= 连接。',
      solution:
        '当右子树的左节点存在时返回 Just (focus, breadcrumbs)；若中途遇到 Empty 则立刻短路返回 Nothing。',
    },
  ],
};
