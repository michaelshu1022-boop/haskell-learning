# Hackage 与 GHC `base` 权威类型签名验证记录

本文档记录本学习平台所引用的所有核心 Haskell 类型签名、Typeclass 定义与代数定律的权威核验结果。所有条目均依据 Hackage 官方文档（`hackage.haskell.org` / `hackage-content.haskell.org`）针对现代 **GHC 9.x（`base` 4.18–4.20+）** 与 **`transformers`** 包进行逐项核对，不编造任何 API 或 URL。

---

## 一、从《Haskell 趣学指南》(LYAH) 到现代 GHC 9.x 的关键演进

《Haskell 趣学指南》原书成书于 GHC 6.12–7.0 时代。在现代 GHC 9.x（`base` 4.18–4.20+）中，标准库经历了以下五次重要的官方演进（均已在本平台课程与速查卡片中明确标注，避免初学者在 GHCi 中执行 `:t` 时产生困惑）：

1. **AMP（Applicative-Monad Proposal，GHC 7.10 / `base` 4.8）**
   - `Applicative` 正式成为 `Monad` 的超类（`class Applicative m => Monad m`）。
   - `return` 的默认实现即为 `pure`；任何自定义 `Monad` 实例都必须先实现 `Functor` 与 `Applicative`。
2. **FTP（Foldable-Traversable Proposal，GHC 7.10 / `base` 4.8）**
   - `Prelude` 中的 `foldr`、`foldl`、`foldr1`、`foldl1`、`length`、`null`、`elem`、`sum`、`product`、`maximum`、`minimum`、`concat` 均已泛化为 `Foldable t =>` 方法，不再仅限于列表 `[a]`。
   - 列表 `[a]` 是 `Foldable` 的标准实例之一；教程中同时给出权威的 `Foldable t =>` 签名与列表特化形式 `[a]`，方便平滑过渡。
3. **SMP（Semigroup-Monoid Proposal，GHC 8.4 / `base` 4.11）**
   - `Semigroup`（提供结合二元运算 `(<>)`）成为 `Monoid` 的超类（`class Semigroup a => Monoid a`）。
   - `mappend` 保留为历史兼容方法，默认实现为 `mappend = (<>)`；现代代码推荐优先使用 `(<>)`。
4. **MFP（MonadFail Proposal，GHC 8.8 / `base` 4.13）**
   - `fail :: String -> m a` 已从 `Monad` 中移出，独立至 `Control.Monad.Fail.MonadFail`（`class Monad m => MonadFail m`）。
   - 当 `do` 块中出现可失败的模式匹配（如 `Just x <- action`）时，GHC 要求目标 Monad 具备 `MonadFail` 约束。
5. **CLC `Prelude` 导出 `foldl'`（GHC 9.10 / `base` 4.20）**
   - 严格左折叠 `foldl'` 现已作为 `Foldable` 方法由 `Prelude` 直接导出（在 `base < 4.20` 环境中需显式导入 `Data.List` 或 `Data.Foldable`）。
   - 此举旨在将避免空间泄漏（space leak）的 `foldl'` 设为左折叠的默认选择。
6. **`Control.Monad` 约束泛化**
   - `filterM :: Applicative m => (a -> m Bool) -> [a] -> m [a]`（现代 `base` 仅需 `Applicative` 约束，不再要求 `Monad`）。
   - `foldM :: (Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b`（支持任意 `Foldable t` 结构）。
   - `liftA2` 成为 `Applicative` 的类方法，最小完整定义为 `pure, ((<*>) | liftA2)`。

---

## 二、已核验模块与签名清单

### 1. `Prelude` 与 `Data.Foldable` / `Data.List`

| 标识符 | 模块 | 现代 `base` 权威签名 | 列表 `[a]` 特化形式 | Hackage 文档链接 |
| :--- | :--- | :--- | :--- | :--- |
| `map` | `Prelude` / `Data.List` | `(a -> b) -> [a] -> [b]` | 同左 | https://hackage.haskell.org/package/base/docs/Prelude.html |
| `filter` | `Prelude` / `Data.List` | `(a -> Bool) -> [a] -> [a]` | 同左 | https://hackage.haskell.org/package/base/docs/Prelude.html |
| `(.)` | `Prelude` | `(b -> c) -> (a -> b) -> a -> c` | — | https://hackage.haskell.org/package/base/docs/Prelude.html |
| `($)` | `Prelude` | `(a -> b) -> a -> b` | — | https://hackage.haskell.org/package/base/docs/Prelude.html |
| `foldr` | `Data.Foldable` / `Prelude` | `Foldable t => (a -> b -> b) -> b -> t a -> b` | `(a -> b -> b) -> b -> [a] -> b` | https://hackage.haskell.org/package/base/docs/Data-Foldable.html |
| `foldl` | `Data.Foldable` / `Prelude` | `Foldable t => (b -> a -> b) -> b -> t a -> b` | `(b -> a -> b) -> b -> [a] -> b` | https://hackage.haskell.org/package/base/docs/Data-Foldable.html |
| `foldl'` | `Data.Foldable` / `Prelude` (base >= 4.20) | `Foldable t => (b -> a -> b) -> b -> t a -> b` | `(b -> a -> b) -> b -> [a] -> b` | https://hackage.haskell.org/package/base/docs/Data-Foldable.html |
| `foldr1` | `Data.Foldable` / `Prelude` | `Foldable t => (a -> a -> a) -> t a -> a` | `(a -> a -> a) -> [a] -> a` | https://hackage.haskell.org/package/base/docs/Data-Foldable.html |
| `foldl1` | `Data.Foldable` / `Prelude` | `Foldable t => (a -> a -> a) -> t a -> a` | `(a -> a -> a) -> [a] -> a` | https://hackage.haskell.org/package/base/docs/Data-Foldable.html |
| `scanl` | `Data.List` / `Prelude` | `(b -> a -> b) -> b -> [a] -> [b]` | 同左 | https://hackage.haskell.org/package/base/docs/Data-List.html |
| `scanr` | `Data.List` / `Prelude` | `(a -> b -> b) -> b -> [a] -> [b]` | 同左 | https://hackage.haskell.org/package/base/docs/Data-List.html |

> 说明：`scanl` 与 `scanr` 属于列表专用函数，返回包含初始值在内的全部中间归约状态，满足 `last (scanl f z xs) == foldl f z xs` 与 `head (scanr f z xs) == foldr f z xs`。

---

### 2. `Data.Maybe` 与 `Data.Either`

| 标识符 | 模块 | 权威签名 | Hackage 文档链接 |
| :--- | :--- | :--- | :--- |
| `maybe` | `Data.Maybe` / `Prelude` | `b -> (a -> b) -> Maybe a -> b` | https://hackage.haskell.org/package/base/docs/Data-Maybe.html |
| `fromMaybe` | `Data.Maybe` | `a -> Maybe a -> a` | https://hackage.haskell.org/package/base/docs/Data-Maybe.html |
| `either` | `Data.Either` / `Prelude` | `(a -> c) -> (b -> c) -> Either a b -> c` | https://hackage.haskell.org/package/base/docs/Data-Either.html |

---

### 3. 核心代数 Typeclass 与定律

#### `Functor` (`Data.Functor` / `Prelude`)
- 链接：https://hackage.haskell.org/package/base/docs/Data-Functor.html
- 定义：
  ```haskell
  class Functor f where
    fmap :: (a -> b) -> f a -> f b
    (<$) :: a -> f b -> f a
  -- 中缀别名:
  (<$>) :: Functor f => (a -> b) -> f a -> f b
  (<$>) = fmap
  ```
- 定律：
  1. **Identity（单位律）**：`fmap id == id`
  2. **Composition（组合律）**：`fmap (f . g) == fmap f . fmap g`

#### `Applicative` (`Control.Applicative` / `Prelude`)
- 链接：https://hackage.haskell.org/package/base/docs/Control-Applicative.html
- 定义：
  ```haskell
  class Functor f => Applicative f where
    pure   :: a -> f a
    (<*>)  :: f (a -> b) -> f a -> f b
    liftA2 :: (a -> b -> c) -> f a -> f b -> f c
  ```
- 定律：
  1. **Identity（单位律）**：`pure id <*> v == v`
  2. **Composition（组合律）**：`pure (.) <*> u <*> v <*> w == u <*> (v <*> w)`
  3. **Homomorphism（同态律）**：`pure f <*> pure x == pure (f x)`
  4. **Interchange（交换律）**：`u <*> pure y == pure ($ y) <*> u`
  5. **与 `Functor` 一致性**：`fmap f x == pure f <*> x`

#### `Semigroup` 与 `Monoid` (`Data.Semigroup` / `Data.Monoid`)
- 链接：
  - https://hackage.haskell.org/package/base/docs/Data-Semigroup.html
  - https://hackage.haskell.org/package/base/docs/Data-Monoid.html
- 定义：
  ```haskell
  class Semigroup a where
    (<>) :: a -> a -> a

  class Semigroup a => Monoid a where
    mempty  :: a
    mappend :: a -> a -> a
    mconcat :: [a] -> a
  ```
- 定律：
  1. **Associativity（结合律，继承自 `Semigroup`）**：`(x <> y) <> z == x <> (y <> z)`
  2. **Left Identity（左单位元）**：`mempty <> x == x`
  3. **Right Identity（右单位元）**：`x <> mempty == x`
  4. **Concatenation（折叠一致性）**：`mconcat == foldr (<>) mempty`

#### `Monad` 与 `MonadFail` (`Control.Monad` / `Control.Monad.Fail`)
- 链接：
  - https://hackage.haskell.org/package/base/docs/Control-Monad.html
  - https://hackage.haskell.org/package/base/docs/Control-Monad-Fail.html
- 定义：
  ```haskell
  class Applicative m => Monad m where
    (>>=)  :: m a -> (a -> m b) -> m b
    (>>)   :: m a -> m b -> m b
    return :: a -> m a

  class Monad m => MonadFail m where
    fail :: String -> m a
  ```
- 定律：
  1. **Left Identity（左单位元）**：`return a >>= k == k a`
  2. **Right Identity（右单位元）**：`m >>= return == m`
  3. **Associativity（结合律）**：`m >>= (\x -> k x >>= h) == (m >>= k) >>= h`
  4. **`MonadFail` Left Zero（左零元）**：`fail s >>= f == fail s`

---

### 4. `Control.Monad` 常用组合子

| 标识符 | 现代 `base` 权威签名 | 说明 | Hackage 文档链接 |
| :--- | :--- | :--- | :--- |
| `join` | `Monad m => m (m a) -> m a` | 展平一层嵌套 Monad：`join m = m >>= id` | https://hackage.haskell.org/package/base/docs/Control-Monad.html |
| `liftM` | `Monad m => (a -> b) -> m a -> m b` | 将纯函数提升至 Monad（语义等价于 `fmap`） | https://hackage.haskell.org/package/base/docs/Control-Monad.html |
| `filterM` | `Applicative m => (a -> m Bool) -> [a] -> m [a]` | 带上下文谓词的列表过滤（现代 `base` 仅需 `Applicative`） | https://hackage.haskell.org/package/base/docs/Control-Monad.html |
| `foldM` | `(Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b` | Monadic 左折叠，任意一步失败即短路 | https://hackage.haskell.org/package/base/docs/Control-Monad.html |
| `(<=<)` | `Monad m => (b -> m c) -> (a -> m b) -> a -> m c` | 右到左 Kleisli 箭头组合（对应纯函数 `(.)`） | https://hackage.haskell.org/package/base/docs/Control-Monad.html |
| `(>=>)` | `Monad m => (a -> m b) -> (b -> m c) -> a -> m c` | 左到右 Kleisli 箭头组合：`f >=> g = \x -> f x >>= g` | https://hackage.haskell.org/package/base/docs/Control-Monad.html |

---

### 5. `transformers` 标准 Monad Transformer

| 模块 | 核心类型与函数签名 | Hackage 文档链接 |
| :--- | :--- | :--- |
| `Control.Monad.Trans.Writer` | `type Writer w = WriterT w Identity`<br>`runWriter :: Writer w a -> (a, w)`<br>`tell :: Monad m => w -> WriterT w m ()` | https://hackage.haskell.org/package/transformers/docs/Control-Monad-Trans-Writer.html |
| `Control.Monad.Trans.Reader` | `type Reader r = ReaderT r Identity`<br>`runReader :: Reader r a -> r -> a`<br>`ask :: Monad m => ReaderT r m r` | https://hackage.haskell.org/package/transformers/docs/Control-Monad-Trans-Reader.html |
| `Control.Monad.Trans.State` | `type State s = StateT s Identity`<br>`runState :: State s a -> s -> (a, s)`<br>`get :: Monad m => StateT s m s`<br>`put :: Monad m => s -> StateT s m ()` | https://hackage.haskell.org/package/transformers/docs/Control-Monad-Trans-State.html |

> 注：在 `mtl` 包中，`tell`、`ask`、`get`、`put` 以 `MonadWriter`、`MonadReader`、`MonadState` 类型类方法形式重载；在纯 `transformers` 中则以具体的 `WriterT` / `ReaderT` / `StateT` 签名提供。两套签名均已核对一致。
