# 参考教材目录：《Haskell 趣学指南》(Learn You a Haskell for Great Good! 中文版)

作者：Miran Lipovača（简体中文版：MnO2 繁 / 开源书屋 简，共 426 页）
来源：Michael 上传的附件 PDF

## 完整章节大纲
- **第一章 简介**：什么是 Haskell（纯函数式、惰性求值、静态强类型与类型推导）
- **第二章 从零开始**：GHCi 基础、第一个函数、List 入门、Range、List Comprehension、Tuple
- **第三章 Types and Typeclasses**：Type、Type variables、Typeclasses（Eq, Ord, Show, Read, Enum, Bounded, Num, Integral, Floating）
- **第四章 函数的语法**：Pattern matching、Guards、`where`、`let`、`case` expressions
- **第五章 递回 (Recursion)**：递归思维、Maximum、replicate/take/reverse/repeat/zip/elem、QuickSort
- **第六章 高阶函数 (Higher-Order Functions)**：Curried functions、`map` 与 `filter`、lambda、**`foldl` / `foldr` / `foldl1` / `foldr1` / `scanl` / `scanr`**、`$`、Function composition (`.`)
- **第七章 模组 (Modules)**：`Data.List`、`Data.Char`、`Data.Map`、`Data.Set`、自定义模块
- **第八章 构造我们自己的 Types 和 Typeclasses**：Algebraic Data Types (ADT)、Record Syntax、Type parameters、Derived instances、Type synonyms、递归数据结构（Tree/List）、Typeclasses 第二堂课、Functor typeclass、Kind (`* -> *`)
- **第九章 输入与输出 (IO)**：`IO a`、`do` 语法、文件与字符流、命令行参数、随机数、ByteStrings、Exceptions
- **第十章 函数式地思考来解决问题**：逆波兰表示法 (RPN)、Heathrow to London 路径规划
- **第十一章 Functors, Applicative Functors 与 Monoids**：Functor (`fmap` / `<$>`) 与 Functor Laws、Applicative (`pure` / `<*>`)、`newtype` (`type` vs `newtype` vs `data`)、Monoid (`mempty` / `mappend` / `mconcat`, Sum/Product/Any/All/Ordering/Maybe/Foldable)
- **第十二章 来看看几种 Monad**：Maybe Monad、Monad typeclass (`return` / `>>=` / `>>`)、走钢索 (Pierre)、`do` notation 脱糖、List Monad、骑士漫游 (Knight's quest)、Monad Laws（左单位元、右单位元、结合律）
- **第十三章 再来看看更多 Monad**：Writer Monad（Monoid + Difference Lists）、Reader Monad (`(->) r`)、State Monad（栈操作与随机性）、Error (`Either`) Monad、`liftM` / `join` / `filterM` / `foldM`、Safe RPN、Kleisli composition (`<=<`)、自定义 Monad
- **第十四章 Zippers 数据结构**：二叉树 Zipper（Breadcrumbs）、List Zipper、简易文件系统 Zipper

## 其他权威参考源
- Hackage 官方文档：`https://hackage-content.haskell.org/` / `https://hackage.haskell.org/`
- Haskell 官方文档与 GitHub 生态（如 GHC、base、`ghc-wasm-meta`、Haskell Playground 等）
- Manim Community：`https://www.manim.community/`
