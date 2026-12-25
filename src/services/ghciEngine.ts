/**
 * Web GHCi 3-Tier Engine & Built-in Zero-Dependency Haskell Evaluator / HM Type Inferencer
 *
 * Tier 1: local-ghci         — Local sandboxed GHCi bridge (/api/ghci/eval -> ghci -XSafe)
 * Tier 2: haskell-playground — Official Haskell Playground bridge (/api/ghci/eval -> play.haskell.org/submit)
 * Tier 3: builtin-offline    — Zero-dependency in-browser lazy Haskell evaluator + Hindley-Milner type inferencer
 */

import { desugarHaskellLayout } from '../engine/haskellLayout';

export type GhciEngineMode = 'local-ghci' | 'haskell-playground' | 'builtin-offline';
export type GhciPreferredMode = 'auto' | GhciEngineMode;
export type GhciCommand = 'eval' | 'type' | 'info' | 'kind';

export interface OfflineEvalOptions {
  sessionId?: string;
  preamble?: string[];
}

export interface GhciHealthStatus {
  bridgeOnline: boolean;
  detectedMode: GhciEngineMode;
  localGhciAvailable: boolean;
  ghcVersion?: string;
  checkedAt: number;
}

export interface GhciEvalResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  inferredType?: string;
  engine: GhciEngineMode;
  ghcVersion?: string;
  elapsedMs: number;
  fallbackNotice?: string;
}

export const ENGINE_META: Record<
  GhciEngineMode,
  { label: string; shortLabel: string; description: string }
> = {
  'local-ghci': {
    label: '本地沙盒 GHCi',
    shortLabel: '本地 GHCi',
    description: '连接本机真实 ghci (-XSafe 沙盒)，支持完整 GHC 9.x 语义与原生 :t / :k / :info。',
  },
  'haskell-playground': {
    label: 'Haskell Playground 真实 GHC',
    shortLabel: 'Playground GHC',
    description: '经本地桥接服务安全代理至官方 play.haskell.org (Haskell Foundation 真实 GHC 9.x)。',
  },
  'builtin-offline': {
    label: '内置离线求值与类型推导引擎',
    shortLabel: '内置离线引擎',
    description: '100% 浏览器本地零依赖运行，支持惰性列表流、高阶函数、Monad 与 Hindley-Milner :t 类型推导。',
  },
};

const HEALTH_URL = '/api/ghci/health';
const EVAL_URL = '/api/ghci/eval';

/** Probe /api/ghci/health quickly (default 1.2s) to detect available tiers */
export async function probeGhciHealth(timeoutMs = 1200): Promise<GhciHealthStatus> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(HEALTH_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Ghci-Client': 'haskell-learning-web',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      ok?: boolean;
      mode?: 'local-ghci' | 'haskell-playground';
      localGhciAvailable?: boolean;
      ghcVersion?: string;
    };
    if (data.ok && (data.mode === 'local-ghci' || data.mode === 'haskell-playground')) {
      return {
        bridgeOnline: true,
        detectedMode: data.mode,
        localGhciAvailable: Boolean(data.localGhciAvailable),
        ghcVersion: data.ghcVersion,
        checkedAt: Date.now(),
      };
    }
  } catch {
    // Bridge not running or timed out — cleanly use builtin-offline
  } finally {
    globalThis.clearTimeout(timer);
  }

  return {
    bridgeOnline: false,
    detectedMode: 'builtin-offline',
    localGhciAvailable: false,
    checkedAt: Date.now(),
  };
}

export function getEffectiveEngine(
  health: GhciHealthStatus,
  preferred: GhciPreferredMode,
): GhciEngineMode {
  if (preferred === 'builtin-offline') return 'builtin-offline';
  if (preferred === 'local-ghci') {
    return health.bridgeOnline && health.localGhciAvailable ? 'local-ghci' : 'builtin-offline';
  }
  if (preferred === 'haskell-playground') {
    return health.bridgeOnline ? 'haskell-playground' : 'builtin-offline';
  }
  return health.bridgeOnline ? health.detectedMode : 'builtin-offline';
}

function parseLeadingCommand(
  rawCode: string,
  explicitCommand?: GhciCommand,
): { command: GhciCommand | 'help' | 'reset'; code: string } {
  const trimmed = rawCode.trim();
  if (/^:(?:help|h|\?)$/i.test(trimmed)) {
    return { command: 'help', code: '' };
  }
  if (/^:(?:reset|reload|r)$/i.test(trimmed)) {
    return { command: 'reset', code: '' };
  }
  if (explicitCommand && explicitCommand !== 'eval') {
    const stripped = trimmed.replace(/^:(?:type|t|kind|k|info|i)\s+/i, '').trim();
    return { command: explicitCommand, code: stripped };
  }
  const tMatch = trimmed.match(/^:(?:type|t)\s+([\s\S]+)$/i);
  if (tMatch) return { command: 'type', code: tMatch[1].trim() };
  const kMatch = trimmed.match(/^:(?:kind|k)\s+([\s\S]+)$/i);
  if (kMatch) return { command: 'kind', code: kMatch[1].trim() };
  const iMatch = trimmed.match(/^:(?:info|i)\s+([\s\S]+)$/i);
  if (iMatch) return { command: 'info', code: iMatch[1].trim() };
  return { command: explicitCommand || 'eval', code: trimmed };
}

/** Main unified entrypoint used by GhciWorkbench.vue */
export async function evaluateHaskell(
  rawCode: string,
  options: {
    command?: GhciCommand;
    preferredMode?: GhciPreferredMode;
    health?: GhciHealthStatus;
    sessionId?: string;
    preamble?: string[];
  } = {},
): Promise<GhciEvalResult> {
  const preferred = options.preferredMode ?? 'auto';
  const offlineOpts: OfflineEvalOptions | undefined =
    options.sessionId !== undefined || options.preamble !== undefined
      ? { sessionId: options.sessionId, preamble: options.preamble }
      : undefined;
  const health = options.health ?? {
    bridgeOnline: false,
    detectedMode: 'builtin-offline',
    localGhciAvailable: false,
    checkedAt: Date.now(),
  };

  const parsed = parseLeadingCommand(rawCode, options.command);
  if (parsed.command === 'help' || parsed.command === 'reset') {
    return evaluateOfflineHaskell(rawCode, options.command, offlineOpts);
  }

  const targetEngine = getEffectiveEngine(health, preferred);

  // If offline engine selected, or playground doesn't natively support :info, handle locally
  if (
    targetEngine === 'builtin-offline' ||
    (targetEngine === 'haskell-playground' && parsed.command === 'info')
  ) {
    const res = evaluateOfflineHaskell(rawCode, options.command, offlineOpts);
    if (targetEngine === 'haskell-playground' && parsed.command === 'info') {
      res.fallbackNotice = 'Play API 不直接提供 :info，已由内置 GHC 9.x 签名库即时返回。';
    }
    return res;
  }

  // Try remote/local bridge via /api/ghci/eval
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(EVAL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Ghci-Client': 'haskell-learning-web',
      },
      body: JSON.stringify({
        code: rawCode,
        command: options.command ?? 'eval',
        preferEngine: preferred === 'auto' ? 'auto' : targetEngine,
        ...(options.preamble && options.preamble.length > 0 ? { preamble: options.preamble } : {}),
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`桥接服务返回 HTTP ${res.status}`);
    }

    const data = (await res.json()) as GhciEvalResult & { networkError?: boolean };
    if (!data.ok && data.networkError && preferred === 'auto') {
      const offline = evaluateOfflineHaskell(rawCode, options.command, offlineOpts);
      offline.fallbackNotice = `${data.stderr || '远程引擎暂不可达'}，已自动切换内置离线引擎完成求值。`;
      return offline;
    }
    return data;
  } catch (err) {
    if (preferred === 'auto') {
      const offline = evaluateOfflineHaskell(rawCode, options.command, offlineOpts);
      offline.fallbackNotice = '本地桥接服务暂不可达，已自动回退至内置离线引擎。';
      return offline;
    }
    return {
      ok: false,
      stdout: '',
      stderr: `连接外部 GHCi 服务失败：${err instanceof Error ? err.message : String(err)}。可切换至「自动路由」或「内置离线引擎」继续运行。`,
      engine: targetEngine,
      elapsedMs: 0,
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

// ============================================================================
// TIER 3: BUILT-IN ZERO-DEPENDENCY HASKELL EVALUATOR & HINDLEY-MILNER ENGINE
// ============================================================================

const MAX_EVAL_STEPS = 250000;
const MAX_RECURSION_DEPTH = 900;
const MAX_PRINT_LIST_ITEMS = 120;

/** Authoritative GHC 9.x (base 4.18+) Prelude & Base Type Signatures */
const AUTHORITATIVE_TYPES: Record<string, string> = {
  // Higher-order & Combinators
  id: 'a -> a',
  const: 'a -> b -> a',
  flip: '(a -> b -> c) -> b -> a -> c',
  '.': '(b -> c) -> (a -> b) -> a -> c',
  $: '(a -> b) -> a -> b',
  curry: '((a, b) -> c) -> a -> b -> c',
  uncurry: '(a -> b -> c) -> (a, b) -> c',
  fst: '(a, b) -> a',
  snd: '(a, b) -> b',
  // Foldable & Lists
  foldr: 'Foldable t => (a -> b -> b) -> b -> t a -> b',
  foldl: 'Foldable t => (b -> a -> b) -> b -> t a -> b',
  "foldl'": 'Foldable t => (b -> a -> b) -> b -> t a -> b',
  foldr1: 'Foldable t => (a -> a -> a) -> t a -> a',
  foldl1: 'Foldable t => (a -> a -> a) -> t a -> a',
  scanl: '(b -> a -> b) -> b -> [a] -> [b]',
  scanr: '(a -> b -> b) -> b -> [a] -> [b]',
  map: '(a -> b) -> [a] -> [b]',
  filter: '(a -> Bool) -> [a] -> [a]',
  zip: '[a] -> [b] -> [(a, b)]',
  zip3: '[a] -> [b] -> [c] -> [(a, b, c)]',
  zipWith: '(a -> b -> c) -> [a] -> [b] -> [c]',
  take: 'Int -> [a] -> [a]',
  drop: 'Int -> [a] -> [a]',
  takeWhile: '(a -> Bool) -> [a] -> [a]',
  dropWhile: '(a -> Bool) -> [a] -> [a]',
  splitAt: 'Int -> [a] -> ([a], [a])',
  span: '(a -> Bool) -> [a] -> ([a], [a])',
  break: '(a -> Bool) -> [a] -> ([a], [a])',
  head: '[a] -> a',
  tail: '[a] -> [a]',
  init: '[a] -> [a]',
  last: '[a] -> a',
  null: 'Foldable t => t a -> Bool',
  length: 'Foldable t => t a -> Int',
  reverse: '[a] -> [a]',
  sum: '(Foldable t, Num a) => t a -> a',
  product: '(Foldable t, Num a) => t a -> a',
  maximum: '(Foldable t, Ord a) => t a -> a',
  minimum: '(Foldable t, Ord a) => t a -> a',
  elem: '(Foldable t, Eq a) => a -> t a -> Bool',
  notElem: '(Foldable t, Eq a) => a -> t a -> Bool',
  lookup: 'Eq a => a -> [(a, b)] -> Maybe b',
  and: 'Foldable t => t Bool -> Bool',
  or: 'Foldable t => t Bool -> Bool',
  any: 'Foldable t => (a -> Bool) -> t a -> Bool',
  all: 'Foldable t => (a -> Bool) -> t a -> Bool',
  concat: 'Foldable t => t [a] -> [a]',
  concatMap: 'Foldable t => (a -> [b]) -> t a -> [b]',
  iterate: '(a -> a) -> a -> [a]',
  repeat: 'a -> [a]',
  replicate: 'Int -> a -> [a]',
  cycle: '[a] -> [a]',
  nub: 'Eq a => [a] -> [a]',
  sort: 'Ord a => [a] -> [a]',
  intersperse: 'a -> [a] -> [a]',
  intercalate: '[a] -> [[a]] -> [a]',
  words: 'String -> [String]',
  unwords: '[String] -> String',
  lines: 'String -> [String]',
  unlines: '[String] -> String',
  ':': 'a -> [a] -> [a]',
  '++': '[a] -> [a] -> [a]',
  '!!': '[a] -> Int -> a',
  // Functor / Applicative / Monad / Semigroup / Monoid
  fmap: 'Functor f => (a -> b) -> f a -> f b',
  '<$>': 'Functor f => (a -> b) -> f a -> f b',
  '<$': 'Functor f => a -> f b -> f a',
  pure: 'Applicative f => a -> f a',
  '<*>': 'Applicative f => f (a -> b) -> f a -> f b',
  '*>': 'Applicative f => f a -> f b -> f b',
  '<*': 'Applicative f => f a -> f b -> f a',
  liftA2: 'Applicative f => (a -> b -> c) -> f a -> f b -> f c',
  '>>=': 'Monad m => m a -> (a -> m b) -> m b',
  '>>': 'Monad m => m a -> m b -> m b',
  '=<<': 'Monad m => (a -> m b) -> m a -> m b',
  '>=>': 'Monad m => (a -> m b) -> (b -> m c) -> a -> m c',
  '<=<': 'Monad m => (b -> m c) -> (a -> m b) -> a -> m c',
  return: 'Monad m => a -> m a',
  join: 'Monad m => m (m a) -> m a',
  liftM: 'Monad m => (a -> b) -> m a -> m b',
  guard: 'Alternative f => Bool -> f ()',
  filterM: 'Applicative m => (a -> m Bool) -> [a] -> m [a]',
  foldM: '(Foldable t, Monad m) => (b -> a -> m b) -> b -> t a -> m b',
  fail: 'MonadFail m => String -> m a',
  runWriter: 'Writer w a -> (a, w)',
  tell: 'Monad m => w -> WriterT w m ()',
  runReader: 'Reader r a -> r -> a',
  ask: 'Monad m => ReaderT r m r',
  runState: 'State s a -> s -> (a, s)',
  get: 'Monad m => StateT s m s',
  put: 'Monad m => s -> StateT s m ()',
  '<>': 'Semigroup a => a -> a -> a',
  mempty: 'Monoid a => a',
  mappend: 'Monoid a => a -> a -> a',
  mconcat: 'Monoid a => [a] -> a',
  // Maybe & Either
  Just: 'a -> Maybe a',
  Nothing: 'Maybe a',
  maybe: 'b -> (a -> b) -> Maybe a -> b',
  fromMaybe: 'a -> Maybe a -> a',
  isJust: 'Maybe a -> Bool',
  isNothing: 'Maybe a -> Bool',
  Left: 'a -> Either a b',
  Right: 'b -> Either a b',
  either: '(a -> c) -> (b -> c) -> Either a b -> c',
  isLeft: 'Either a b -> Bool',
  isRight: 'Either a b -> Bool',
  // Arithmetic, Comparisons, Logic, Show
  '+': 'Num a => a -> a -> a',
  '-': 'Num a => a -> a -> a',
  '*': 'Num a => a -> a -> a',
  '/': 'Fractional a => a -> a -> a',
  '^': '(Num a, Integral b) => a -> b -> a',
  '**': 'Floating a => a -> a -> a',
  div: 'Integral a => a -> a -> a',
  mod: 'Integral a => a -> a -> a',
  rem: 'Integral a => a -> a -> a',
  quot: 'Integral a => a -> a -> a',
  abs: 'Num a => a -> a',
  negate: 'Num a => a -> a',
  signum: 'Num a => a -> a',
  subtract: 'Num a => a -> a -> a',
  even: 'Integral a => a -> Bool',
  odd: 'Integral a => a -> Bool',
  gcd: 'Integral a => a -> a -> a',
  lcm: 'Integral a => a -> a -> a',
  max: 'Ord a => a -> a -> a',
  min: 'Ord a => a -> a -> a',
  compare: 'Ord a => a -> a -> Ordering',
  '==': 'Eq a => a -> a -> Bool',
  '/=': 'Eq a => a -> a -> Bool',
  '<': 'Ord a => a -> a -> Bool',
  '<=': 'Ord a => a -> a -> Bool',
  '>': 'Ord a => a -> a -> Bool',
  '>=': 'Ord a => a -> a -> Bool',
  '&&': 'Bool -> Bool -> Bool',
  '||': 'Bool -> Bool -> Bool',
  not: 'Bool -> Bool',
  True: 'Bool',
  False: 'Bool',
  otherwise: 'Bool',
  LT: 'Ordering',
  EQ: 'Ordering',
  GT: 'Ordering',
  show: 'Show a => a -> String',
  read: 'Read a => String -> a',
  print: 'Show a => a -> IO ()',
  putStrLn: 'String -> IO ()',
  succ: 'Enum a => a -> a',
  pred: 'Enum a => a -> a',
  sqrt: 'Floating a => a -> a',
  log: 'Floating a => a -> a',
  pi: 'Floating a => a',
  fromIntegral: '(Integral a, Num b) => a -> b',
  toUpper: 'Char -> Char',
  toLower: 'Char -> Char',
  ord: 'Char -> Int',
  chr: 'Int -> Char',
};

/** Authoritative :k (Kind) Queries */
const AUTHORITATIVE_KINDS: Record<string, string> = {
  Int: 'Int :: *',
  Integer: 'Integer :: *',
  Float: 'Float :: *',
  Double: 'Double :: *',
  Bool: 'Bool :: *',
  Char: 'Char :: *',
  String: 'String :: *',
  Ordering: 'Ordering :: *',
  '()': '() :: *',
  Maybe: 'Maybe :: * -> *',
  'Maybe Int': 'Maybe Int :: *',
  'Maybe String': 'Maybe String :: *',
  Either: 'Either :: * -> * -> *',
  'Either String': 'Either String :: * -> *',
  'Either String Int': 'Either String Int :: *',
  '[]': '[] :: * -> *',
  '[Int]': '[Int] :: *',
  IO: 'IO :: * -> *',
  'IO ()': 'IO () :: *',
  '(->)': '(->) :: * -> * -> *',
  '(,)': '(,) :: * -> * -> *',
  Functor: 'Functor :: (* -> *) -> Constraint',
  Applicative: 'Applicative :: (* -> *) -> Constraint',
  Monad: 'Monad :: (* -> *) -> Constraint',
  Foldable: 'Foldable :: (* -> *) -> Constraint',
  Traversable: 'Traversable :: (* -> *) -> Constraint',
  Semigroup: 'Semigroup :: * -> Constraint',
  Monoid: 'Monoid :: * -> Constraint',
  Eq: 'Eq :: * -> Constraint',
  Ord: 'Ord :: * -> Constraint',
  Show: 'Show :: * -> Constraint',
  Num: 'Num :: * -> Constraint',
};

/** Authoritative :info Queries (GHC 9.x / base 4.18+) */
const AUTHORITATIVE_INFO: Record<string, string> = {
  Functor: `type Functor :: (* -> *) -> Constraint
class Functor f where
  fmap :: (a -> b) -> f a -> f b
  (<$) :: a -> f b -> f a
  {-# MINIMAL fmap #-}
  	-- Defined in ‘GHC.Base’
instance Functor []
instance Functor Maybe
instance Functor (Either a)
instance Functor ((->) r)
instance Functor IO`,

  Applicative: `type Applicative :: (* -> *) -> Constraint
class Functor f => Applicative f where
  pure :: a -> f a
  (<*>) :: f (a -> b) -> f a -> f b
  liftA2 :: (a -> b -> c) -> f a -> f b -> f c
  (*>) :: f a -> f b -> f b
  (<*) :: f a -> f b -> f a
  {-# MINIMAL pure, ((<*>) | liftA2) #-}
  	-- Defined in ‘GHC.Base’
instance Applicative []
instance Applicative Maybe
instance Applicative (Either e)
instance Applicative ((->) r)
instance Applicative IO`,

  Monad: `type Monad :: (* -> *) -> Constraint
class Applicative m => Monad m where
  (>>=) :: m a -> (a -> m b) -> m b
  (>>) :: m a -> m b -> m b
  return :: a -> m a
  {-# MINIMAL (>>=) #-}
  	-- Defined in ‘GHC.Base’
instance Monad []
instance Monad Maybe
instance Monad (Either e)
instance Monad ((->) r)
instance Monad IO`,

  Foldable: `type Foldable :: (* -> *) -> Constraint
class Foldable t where
  foldMap :: Monoid m => (a -> m) -> t a -> m
  foldr :: (a -> b -> b) -> b -> t a -> b
  foldl :: (b -> a -> b) -> b -> t a -> b
  foldl' :: (b -> a -> b) -> b -> t a -> b
  null :: t a -> Bool
  length :: t a -> Int
  elem :: Eq a => a -> t a -> Bool
  sum :: Num a => t a -> a
  product :: Num a => t a -> a
  {-# MINIMAL foldMap | foldr #-}
  	-- Defined in ‘Data.Foldable’
instance Foldable []
instance Foldable Maybe
instance Foldable (Either a)`,

  Semigroup: `type Semigroup :: * -> Constraint
class Semigroup a where
  (<>) :: a -> a -> a
  {-# MINIMAL (<>) #-}
  	-- Defined in ‘GHC.Base’
instance Semigroup [a]
instance Semigroup a => Semigroup (Maybe a)
instance Semigroup (Either a b)`,

  Monoid: `type Monoid :: * -> Constraint
class Semigroup a => Monoid a where
  mempty :: a
  mappend :: a -> a -> a
  mconcat :: [a] -> a
  {-# MINIMAL mempty #-}
  	-- Defined in ‘GHC.Base’
instance Monoid [a]
instance Semigroup a => Monoid (Maybe a)
instance (Monoid a, Monoid b) => Monoid (a, b)`,

  Maybe: `type Maybe :: * -> *
data Maybe a = Nothing | Just a
  	-- Defined in ‘GHC.Maybe’
instance Functor Maybe
instance Applicative Maybe
instance Monad Maybe
instance Foldable Maybe
instance Semigroup a => Semigroup (Maybe a)
instance Semigroup a => Monoid (Maybe a)
instance Eq a => Eq (Maybe a)
instance Show a => Show (Maybe a)`,

  Either: `type Either :: * -> * -> *
data Either a b = Left a | Right b
  	-- Defined in ‘Data.Either’
instance Functor (Either a)
instance Applicative (Either e)
instance Monad (Either e)
instance Foldable (Either a)
instance (Eq a, Eq b) => Eq (Either a b)
instance (Show a, Show b) => Show (Either a b)`,

  '[]': `type [] :: * -> *
data [] a = [] | a : [a]
  	-- Defined in ‘GHC.Types’
instance Functor []
instance Applicative []
instance Monad []
instance Foldable []
instance Semigroup [a]
instance Monoid [a]`,

  Eq: `type Eq :: * -> Constraint
class Eq a where
  (==) :: a -> a -> Bool
  (/=) :: a -> a -> Bool
  {-# MINIMAL (==) | (/=) #-}
  	-- Defined in ‘GHC.Classes’`,

  Ord: `type Ord :: * -> Constraint
class Eq a => Ord a where
  compare :: a -> a -> Ordering
  (<) :: a -> a -> Bool
  (<=) :: a -> a -> Bool
  (>) :: a -> a -> Bool
  (>=) :: a -> a -> Bool
  max :: a -> a -> a
  min :: a -> a -> a
  {-# MINIMAL compare | (<=) #-}
  	-- Defined in ‘GHC.Classes’`,

  Num: `type Num :: * -> Constraint
class Num a where
  (+) :: a -> a -> a
  (-) :: a -> a -> a
  (*) :: a -> a -> a
  negate :: a -> a
  abs :: a -> a
  signum :: a -> a
  fromInteger :: Integer -> a
  {-# MINIMAL (+), (*), abs, signum, fromInteger, (negate | (-)) #-}
  	-- Defined in ‘GHC.Num’`,

  MonadFail: `type MonadFail :: (* -> *) -> Constraint
class Monad m => MonadFail m where
  fail :: String -> m a
  {-# MINIMAL fail #-}
  	-- Defined in ‘Control.Monad.Fail’`,

  Writer: `type Writer w = WriterT w Identity
runWriter :: Writer w a -> (a, w)
tell :: Monad m => w -> WriterT w m ()
  	-- Defined in ‘Control.Monad.Trans.Writer’`,

  Reader: `type Reader r = ReaderT r Identity
runReader :: Reader r a -> r -> a
ask :: Monad m => ReaderT r m r
local :: (r -> r) -> ReaderT r m a -> ReaderT r m a
  	-- Defined in ‘Control.Monad.Trans.Reader’`,

  State: `type State s = StateT s Identity
runState :: State s a -> s -> (a, s)
get :: Monad m => StateT s m s
put :: Monad m => s -> StateT s m ()
modify :: Monad m => (s -> s) -> StateT s m ()
  	-- Defined in ‘Control.Monad.Trans.State’`,
};

// ---------------- Lexer ----------------

type TokenKind =
  | 'INT'
  | 'FLOAT'
  | 'CHAR'
  | 'STRING'
  | 'VAR'
  | 'CON'
  | 'OP'
  | 'KW'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACK'
  | 'RBRACK'
  | 'LBRACE'
  | 'RBRACE'
  | 'COMMA'
  | 'SEMI'
  | 'BACKTICK'
  | 'EOF';

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

const KEYWORDS = new Set([
  'let',
  'in',
  'if',
  'then',
  'else',
  'case',
  'of',
  'do',
  'where',
]);

const OP_CHARS = new Set(Array.from('!#$%&*+./<=>?@\\^|-~:'));

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = src.length;

  while (i < len) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    const pos = i;

    if (ch === '(') {
      tokens.push({ kind: 'LPAREN', value: '(', pos });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RPAREN', value: ')', pos });
      i++;
      continue;
    }
    if (ch === '[') {
      tokens.push({ kind: 'LBRACK', value: '[', pos });
      i++;
      continue;
    }
    if (ch === ']') {
      tokens.push({ kind: 'RBRACK', value: ']', pos });
      i++;
      continue;
    }
    if (ch === '{') {
      tokens.push({ kind: 'LBRACE', value: '{', pos });
      i++;
      continue;
    }
    if (ch === '}') {
      tokens.push({ kind: 'RBRACE', value: '}', pos });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'COMMA', value: ',', pos });
      i++;
      continue;
    }
    if (ch === ';') {
      tokens.push({ kind: 'SEMI', value: ';', pos });
      i++;
      continue;
    }
    if (ch === '`') {
      tokens.push({ kind: 'BACKTICK', value: '`', pos });
      i++;
      continue;
    }

    // String literal
    if (ch === '"') {
      i++;
      let s = '';
      while (i < len && src[i] !== '"') {
        if (src[i] === '\\' && i + 1 < len) {
          const esc = src[i + 1];
          if (esc === 'n') s += '\n';
          else if (esc === 't') s += '\t';
          else if (esc === 'r') s += '\r';
          else if (esc === '\\') s += '\\';
          else if (esc === '"') s += '"';
          else s += esc;
          i += 2;
        } else {
          s += src[i++];
        }
      }
      if (src[i] !== '"') throw new Error(`未闭合的字符串字面量 (位置 ${pos})`);
      i++;
      tokens.push({ kind: 'STRING', value: s, pos });
      continue;
    }

    // Char literal
    if (ch === "'") {
      i++;
      let c = '';
      if (src[i] === '\\' && i + 1 < len) {
        const esc = src[i + 1];
        c = esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
        i += 2;
      } else {
        c = src[i++] ?? '';
      }
      if (src[i] !== "'") throw new Error(`无效的字符字面量 (位置 ${pos})`);
      i++;
      tokens.push({ kind: 'CHAR', value: c, pos });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      let num = '';
      while (i < len && /[0-9]/.test(src[i])) num += src[i++];
      if (src[i] === '.' && /[0-9]/.test(src[i + 1] ?? '')) {
        num += src[i++];
        while (i < len && /[0-9]/.test(src[i])) num += src[i++];
        tokens.push({ kind: 'FLOAT', value: num, pos });
      } else {
        tokens.push({ kind: 'INT', value: num, pos });
      }
      continue;
    }

    // Identifier / Constructor / Keyword
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < len && /[a-zA-Z0-9_']/.test(src[i])) id += src[i++];
      if (KEYWORDS.has(id)) {
        tokens.push({ kind: 'KW', value: id, pos });
      } else if (/[A-Z]/.test(id[0])) {
        tokens.push({ kind: 'CON', value: id, pos });
      } else {
        tokens.push({ kind: 'VAR', value: id, pos });
      }
      continue;
    }

    // Operators
    if (OP_CHARS.has(ch)) {
      // Special single-char backslash for lambdas (`\x -> ...`)
      if (ch === '\\') {
        tokens.push({ kind: 'OP', value: '\\', pos });
        i++;
        continue;
      }
      let op = '';
      while (i < len && OP_CHARS.has(src[i]) && src[i] !== '\\') {
        // Avoid consuming minus of negative literal right after another op like `(+ -1)`? No, standard Haskell splits by whitespace
        op += src[i++];
      }
      tokens.push({ kind: 'OP', value: op, pos });
      continue;
    }

    throw new Error(`词法错误：无法识别的字符 '${ch}' (位置 ${pos})`);
  }

  tokens.push({ kind: 'EOF', value: '', pos: len });
  return tokens;
}

// ---------------- AST ----------------

type Pattern =
  | { tag: 'pvar'; name: string }
  | { tag: 'pwild' }
  | { tag: 'punit' }
  | { tag: 'pint'; value: number }
  | { tag: 'pbool'; value: boolean }
  | { tag: 'pchar'; value: string }
  | { tag: 'pstr'; value: string }
  | { tag: 'pnil' }
  | { tag: 'pcons'; head: Pattern; tail: Pattern }
  | { tag: 'ptuple'; items: Pattern[] }
  | { tag: 'pcon'; name: string; args: Pattern[] };

type CompQual =
  | { tag: 'gen'; pat: Pattern; expr: Expr }
  | { tag: 'let'; bindings: Binding[] }
  | { tag: 'guard'; expr: Expr };

interface GuardedRhs {
  guard?: Expr;
  body: Expr;
}

interface BindingClause {
  params: Pattern[];
  guards: GuardedRhs[];
  whereBindings?: Binding[];
}

type Binding =
  | { kind: 'fun'; name: string; clauses: BindingClause[] }
  | { kind: 'pat'; pat: Pattern; value: Expr; whereBindings?: Binding[] };

type Expr =
  | { tag: 'int'; value: number }
  | { tag: 'float'; value: number }
  | { tag: 'bool'; value: boolean }
  | { tag: 'char'; value: string }
  | { tag: 'string'; value: string }
  | { tag: 'unit' }
  | { tag: 'var'; name: string }
  | { tag: 'con'; name: string }
  | { tag: 'opref'; op: string }
  | { tag: 'neg'; expr: Expr }
  | { tag: 'app'; fn: Expr; arg: Expr }
  | { tag: 'binop'; op: string; left: Expr; right: Expr; isBacktick?: boolean }
  | { tag: 'secleft'; left: Expr; op: string }
  | { tag: 'secright'; op: string; right: Expr }
  | { tag: 'lam'; params: Pattern[]; body: Expr }
  | { tag: 'let'; bindings: Binding[]; body: Expr }
  | { tag: 'if'; cond: Expr; thenE: Expr; elseE: Expr }
  | { tag: 'case'; scrut: Expr; alts: { pat: Pattern; body: Expr }[] }
  | { tag: 'list'; items: Expr[] }
  | { tag: 'range'; start: Expr; second?: Expr; end?: Expr }
  | { tag: 'comp'; expr: Expr; quals: CompQual[] }
  | { tag: 'tuple'; items: Expr[] }
  | { tag: 'typeann'; expr: Expr; typeStr: string };

// Operator precedence table (Haskell 2010 standard)
const OP_PREC: Record<string, { prec: number; assoc: 'left' | 'right' }> = {
  '.': { prec: 9, assoc: 'right' },
  '!!': { prec: 9, assoc: 'left' },
  '^': { prec: 8, assoc: 'right' },
  '^^': { prec: 8, assoc: 'right' },
  '**': { prec: 8, assoc: 'right' },
  '*': { prec: 7, assoc: 'left' },
  '/': { prec: 7, assoc: 'left' },
  div: { prec: 7, assoc: 'left' },
  mod: { prec: 7, assoc: 'left' },
  rem: { prec: 7, assoc: 'left' },
  quot: { prec: 7, assoc: 'left' },
  '+': { prec: 6, assoc: 'left' },
  '-': { prec: 6, assoc: 'left' },
  '<>': { prec: 6, assoc: 'right' },
  ':': { prec: 5, assoc: 'right' },
  '++': { prec: 5, assoc: 'right' },
  '==': { prec: 4, assoc: 'left' },
  '/=': { prec: 4, assoc: 'left' },
  '<': { prec: 4, assoc: 'left' },
  '<=': { prec: 4, assoc: 'left' },
  '>': { prec: 4, assoc: 'left' },
  '>=': { prec: 4, assoc: 'left' },
  elem: { prec: 4, assoc: 'left' },
  notElem: { prec: 4, assoc: 'left' },
  '<$>': { prec: 4, assoc: 'left' },
  '<$': { prec: 4, assoc: 'left' },
  '<*>': { prec: 4, assoc: 'left' },
  '*>': { prec: 4, assoc: 'left' },
  '<*': { prec: 4, assoc: 'left' },
  '&&': { prec: 3, assoc: 'right' },
  '||': { prec: 2, assoc: 'right' },
  '>>=': { prec: 1, assoc: 'left' },
  '>>': { prec: 1, assoc: 'left' },
  '=<<': { prec: 1, assoc: 'right' },
  '>=>': { prec: 1, assoc: 'right' },
  '<=<': { prec: 1, assoc: 'right' },
  $: { prec: 0, assoc: 'right' },
};

function getOpInfo(op: string, isBacktick = false): { prec: number; assoc: 'left' | 'right' } {
  if (OP_PREC[op]) return OP_PREC[op];
  return { prec: isBacktick ? 9 : 6, assoc: 'left' };
}

// ---------------- Recursive Descent Parser ----------------

class Parser {
  private tokens: Token[];
  private idx = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.idx + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.peek();
    if (t.kind !== 'EOF') this.idx++;
    return t;
  }

  private expect(kind: TokenKind, val?: string): Token {
    const t = this.peek();
    if (t.kind !== kind || (val !== undefined && t.value !== val)) {
      throw new Error(`语法错误：期望 ${val ?? kind}，但遇到了 '${t.value || t.kind}'`);
    }
    return this.next();
  }

  private isOp(val: string): boolean {
    const t = this.peek();
    return t.kind === 'OP' && t.value === val;
  }

  private isKw(val: string): boolean {
    const t = this.peek();
    return t.kind === 'KW' && t.value === val;
  }

  parseFullExpr(): Expr {
    const expr = this.parseExpr();
    if (this.peek().kind !== 'EOF') {
      throw new Error(`语法错误：意外的符号 '${this.peek().value}'`);
    }
    return expr;
  }

  parseExpr(): Expr {
    let expr = this.parseInfix(0);
    // Optional type annotation: expr :: Type
    if (this.isOp('::')) {
      this.next();
      const typeStr = this.readTypeAnnotation();
      expr = { tag: 'typeann', expr, typeStr };
    }
    return expr;
  }

  private readTypeAnnotation(): string {
    const parts: string[] = [];
    let parenDepth = 0;
    let brackDepth = 0;
    while (this.peek().kind !== 'EOF') {
      const t = this.peek();
      if (parenDepth === 0 && brackDepth === 0) {
        if (
          t.kind === 'RPAREN' ||
          t.kind === 'RBRACK' ||
          t.kind === 'RBRACE' ||
          t.kind === 'COMMA' ||
          t.kind === 'SEMI' ||
          (t.kind === 'OP' && t.value === '|') ||
          (t.kind === 'KW' && (t.value === 'in' || t.value === 'then' || t.value === 'else' || t.value === 'of' || t.value === 'where'))
        ) {
          break;
        }
      }
      if (t.kind === 'LPAREN') parenDepth++;
      else if (t.kind === 'RPAREN') parenDepth--;
      else if (t.kind === 'LBRACK') brackDepth++;
      else if (t.kind === 'RBRACK') brackDepth--;
      parts.push(this.next().value);
    }
    return parts.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\[\s+/g, '[').replace(/\s+\]/g, ']');
  }

  private parseInfix(minPrec: number): Expr {
    // Haskell 2010 §3.4: unary minus has precedence 6 (same as binary `-`), looser than `^` (8) and `*` (7)
    let left: Expr;
    if (minPrec <= 6 && this.isOp('-')) {
      this.next();
      const rhs = this.parseInfix(7);
      left = { tag: 'neg', expr: rhs };
    } else {
      left = this.parseApp();
    }

    while (true) {
      const t = this.peek();
      let op: string | null = null;
      let isBacktick = false;

      if (t.kind === 'OP' && t.value !== '->' && t.value !== '<-' && t.value !== '=' && t.value !== '|' && t.value !== '::' && t.value !== '..' && t.value !== '\\') {
        // Leave trailing operator before ')' for parseParen() left-section `(2^)`
        if (this.peek(1).kind === 'RPAREN') break;
        op = t.value;
      } else if (t.kind === 'BACKTICK') {
        const idTok = this.peek(1);
        const closeTok = this.peek(2);
        if ((idTok.kind === 'VAR' || idTok.kind === 'CON') && closeTok.kind === 'BACKTICK') {
          if (this.peek(3).kind === 'RPAREN') break;
          op = idTok.value;
          isBacktick = true;
        }
      }

      if (!op) break;
      const info = getOpInfo(op, isBacktick);
      if (info.prec < minPrec) break;

      if (isBacktick) {
        this.next(); // `
        this.next(); // fn
        this.next(); // `
      } else {
        this.next();
      }

      const nextMin = info.assoc === 'right' ? info.prec : info.prec + 1;
      const right = this.parseInfix(nextMin);
      left = { tag: 'binop', op, left, right, isBacktick };
    }

    return left;
  }

  private parseApp(): Expr {
    if (this.isOp('\\')) return this.parseLambda();
    if (this.isKw('if')) return this.parseIf();
    if (this.isKw('let')) return this.parseLet();
    if (this.isKw('case')) return this.parseCase();
    if (this.isKw('do')) return this.parseDo();

    let fn = this.parseAtom();
    while (this.canStartAtom()) {
      const arg = this.parseAtom();
      fn = { tag: 'app', fn, arg };
    }
    return fn;
  }

  private canStartAtom(): boolean {
    const t = this.peek();
    return (
      t.kind === 'INT' ||
      t.kind === 'FLOAT' ||
      t.kind === 'CHAR' ||
      t.kind === 'STRING' ||
      t.kind === 'VAR' ||
      t.kind === 'CON' ||
      t.kind === 'LPAREN' ||
      t.kind === 'LBRACK'
    );
  }

  private parseLambda(): Expr {
    this.expect('OP', '\\');
    const params: Pattern[] = [];
    while (!this.isOp('->') && this.peek().kind !== 'EOF') {
      params.push(this.parseAtomPattern());
    }
    if (params.length === 0) throw new Error('Lambda 表达式缺少参数');
    this.expect('OP', '->');
    const body = this.parseExpr();
    return { tag: 'lam', params, body };
  }

  private parseIf(): Expr {
    this.expect('KW', 'if');
    const cond = this.parseExpr();
    this.expect('KW', 'then');
    const thenE = this.parseExpr();
    this.expect('KW', 'else');
    const elseE = this.parseExpr();
    return { tag: 'if', cond, thenE, elseE };
  }

  private parseLet(): Expr {
    this.expect('KW', 'let');
    const hasBrace = this.peek().kind === 'LBRACE';
    if (hasBrace) this.next();

    const rawBindings: Binding[] = [];
    while (
      !this.isKw('in') &&
      this.peek().kind !== 'EOF' &&
      !(hasBrace && this.peek().kind === 'RBRACE')
    ) {
      if (this.peek().kind === 'SEMI') {
        this.next();
        continue;
      }
      rawBindings.push(this.parseSingleBinding());
      while (this.peek().kind === 'SEMI') this.next();
    }

    if (hasBrace) this.expect('RBRACE');
    const bindings = mergeBindings(rawBindings);
    if (this.isKw('in')) {
      this.next();
      const body = this.parseExpr();
      return { tag: 'let', bindings, body };
    }
    // Bare let in REPL context: return last bound variable as body
    const last = bindings[bindings.length - 1];
    if (last && last.kind === 'fun') {
      return { tag: 'let', bindings, body: { tag: 'var', name: last.name } };
    }
    return { tag: 'let', bindings, body: { tag: 'unit' } };
  }

  private parseWhereBindings(): Binding[] {
    this.expect('KW', 'where');
    if (this.peek().kind === 'LBRACE') {
      this.next();
      const raw: Binding[] = [];
      while (this.peek().kind !== 'EOF' && this.peek().kind !== 'RBRACE') {
        if (this.peek().kind === 'SEMI') {
          this.next();
          continue;
        }
        raw.push(this.parseSingleBinding());
        while (this.peek().kind === 'SEMI') this.next();
      }
      this.expect('RBRACE');
      return mergeBindings(raw);
    }
    return [this.parseSingleBinding()];
  }

  private parseGuardedRhs(): GuardedRhs[] {
    if (this.isOp('|')) {
      const guards: GuardedRhs[] = [];
      while (this.isOp('|')) {
        this.next();
        const guard = this.parseExpr();
        this.expect('OP', '=');
        const body = this.parseExpr();
        guards.push({ guard, body });
      }
      return guards;
    }
    this.expect('OP', '=');
    const body = this.parseExpr();
    return [{ body }];
  }

  private parseSingleBinding(): Binding {
    // 1. Try infix operator definition: `x -: f = f x`
    const savedInfix = this.idx;
    try {
      const p1 = this.parseAtomPattern();
      const opTok = this.peek();
      if (
        opTok.kind === 'OP' &&
        opTok.value !== '=' &&
        opTok.value !== '|' &&
        opTok.value !== '::' &&
        opTok.value !== '->' &&
        opTok.value !== '<-' &&
        opTok.value !== '\\' &&
        opTok.value !== '..' &&
        opTok.value !== ':'
      ) {
        this.next();
        const p2 = this.parseAtomPattern();
        if (this.isOp('=') || this.isOp('|')) {
          const guards = this.parseGuardedRhs();
          const whereBindings = this.isKw('where') ? this.parseWhereBindings() : undefined;
          return {
            kind: 'fun',
            name: opTok.value,
            clauses: [{ params: [p1, p2], guards, whereBindings }],
          };
        }
      }
    } catch {
      // fall through
    }
    this.idx = savedInfix;

    // 2. Try prefix operator definition: `(-:) x f = f x`
    if (
      this.peek().kind === 'LPAREN' &&
      this.peek(1).kind === 'OP' &&
      this.peek(2).kind === 'RPAREN'
    ) {
      this.next(); // (
      const opName = this.next().value;
      this.next(); // )
      const params: Pattern[] = [];
      while (!this.isOp('=') && !this.isOp('|') && this.peek().kind !== 'EOF') {
        params.push(this.parseAtomPattern());
      }
      const guards = this.parseGuardedRhs();
      const whereBindings = this.isKw('where') ? this.parseWhereBindings() : undefined;
      return { kind: 'fun', name: opName, clauses: [{ params, guards, whereBindings }] };
    }

    // 3. Normal function or variable binding (excluding `x:xs = ...` cons pattern)
    if (
      this.peek().kind === 'VAR' &&
      !(this.peek(1).kind === 'OP' && this.peek(1).value === ':')
    ) {
      const nameTok = this.next();
      const params: Pattern[] = [];
      while (!this.isOp('=') && !this.isOp('|') && this.peek().kind !== 'EOF') {
        params.push(this.parseAtomPattern());
      }
      const guards = this.parseGuardedRhs();
      const whereBindings = this.isKw('where') ? this.parseWhereBindings() : undefined;
      return { kind: 'fun', name: nameTok.value, clauses: [{ params, guards, whereBindings }] };
    }

    // 4. Pattern destructuring binding: `(a, b) = expr`, `[x, y] = expr`, `Just x = expr`, `x:xs = expr`
    const pat = this.parsePattern();
    this.expect('OP', '=');
    const value = this.parseExpr();
    const whereBindings = this.isKw('where') ? this.parseWhereBindings() : undefined;
    return { kind: 'pat', pat, value, whereBindings };
  }

  private parseCase(): Expr {
    this.expect('KW', 'case');
    const scrut = this.parseExpr();
    this.expect('KW', 'of');
    const hasBrace = this.peek().kind === 'LBRACE';
    if (hasBrace) this.next();
    const alts: { pat: Pattern; body: Expr }[] = [];
    while (this.peek().kind !== 'EOF' && !(hasBrace && this.peek().kind === 'RBRACE')) {
      const pat = this.parsePattern();
      this.expect('OP', '->');
      const body = this.parseExpr();
      alts.push({ pat, body });
      if (this.peek().kind === 'SEMI') this.next();
      else if (!hasBrace) break;
    }
    if (hasBrace) this.expect('RBRACE');
    return { tag: 'case', scrut, alts };
  }

  private parseDo(): Expr {
    this.expect('KW', 'do');
    const hasBrace = this.peek().kind === 'LBRACE';
    if (hasBrace) this.next();

    type DoStmt =
      | { kind: 'bind'; pat: Pattern; expr: Expr }
      | { kind: 'let'; bindings: Binding[] }
      | { kind: 'expr'; expr: Expr };

    const stmts: DoStmt[] = [];
    while (this.peek().kind !== 'EOF' && !(hasBrace && this.peek().kind === 'RBRACE')) {
      if (this.isKw('let')) {
        this.next();
        if (this.peek().kind === 'LBRACE') {
          this.next();
          const raw: Binding[] = [];
          while (this.peek().kind !== 'EOF' && this.peek().kind !== 'RBRACE') {
            if (this.peek().kind === 'SEMI') {
              this.next();
              continue;
            }
            raw.push(this.parseSingleBinding());
            while (this.peek().kind === 'SEMI') this.next();
          }
          this.expect('RBRACE');
          stmts.push({ kind: 'let', bindings: mergeBindings(raw) });
        } else {
          stmts.push({ kind: 'let', bindings: [this.parseSingleBinding()] });
        }
      } else {
        // Look ahead to see if this is `pat <- expr`
        const saved = this.idx;
        let isBind = false;
        let pat: Pattern | null = null;
        try {
          pat = this.parsePattern();
          if (this.isOp('<-')) {
            isBind = true;
            this.next();
          }
        } catch {
          isBind = false;
        }
        if (isBind && pat) {
          const expr = this.parseExpr();
          stmts.push({ kind: 'bind', pat, expr });
        } else {
          this.idx = saved;
          const expr = this.parseExpr();
          stmts.push({ kind: 'expr', expr });
        }
      }
      if (this.peek().kind === 'SEMI') {
        this.next();
      } else if (!hasBrace) {
        break;
      }
    }
    if (hasBrace) this.expect('RBRACE');
    if (stmts.length === 0) throw new Error('空的 do 语句块');

    // Desugar do-notation right-to-left into >>= and >>
    const last = stmts[stmts.length - 1];
    if (last.kind !== 'expr') throw new Error('do 块的最后一条语句必须是表达式');
    let acc: Expr = last.expr;
    for (let i = stmts.length - 2; i >= 0; i--) {
      const s = stmts[i];
      if (s.kind === 'bind') {
        acc = {
          tag: 'binop',
          op: '>>=',
          left: s.expr,
          right: { tag: 'lam', params: [s.pat], body: acc },
        };
      } else if (s.kind === 'let') {
        acc = { tag: 'let', bindings: s.bindings, body: acc };
      } else {
        acc = { tag: 'binop', op: '>>', left: s.expr, right: acc };
      }
    }
    return acc;
  }

  private parseAtom(): Expr {
    const t = this.peek();
    if (t.kind === 'INT') {
      this.next();
      return { tag: 'int', value: parseInt(t.value, 10) };
    }
    if (t.kind === 'FLOAT') {
      this.next();
      return { tag: 'float', value: parseFloat(t.value) };
    }
    if (t.kind === 'CHAR') {
      this.next();
      return { tag: 'char', value: t.value };
    }
    if (t.kind === 'STRING') {
      this.next();
      return { tag: 'string', value: t.value };
    }
    if (t.kind === 'VAR') {
      this.next();
      return { tag: 'var', name: t.value };
    }
    if (t.kind === 'CON') {
      this.next();
      if (t.value === 'True') return { tag: 'bool', value: true };
      if (t.value === 'False') return { tag: 'bool', value: false };
      return { tag: 'con', name: t.value };
    }
    if (t.kind === 'LPAREN') {
      return this.parseParen();
    }
    if (t.kind === 'LBRACK') {
      return this.parseListOrRangeOrComp();
    }
    throw new Error(`语法错误：此处无法解析 '${t.value || t.kind}'`);
  }

  private parseParen(): Expr {
    this.expect('LPAREN');
    // Unit ()
    if (this.peek().kind === 'RPAREN') {
      this.next();
      return { tag: 'unit' };
    }

    // Prefix operator (+), (>>=), etc. OR Right section (+1), (*2), (>3), (++ "!")
    // Carefully distinguish (-1) which is negative literal from (-) which is operator ref!
    if (this.peek().kind === 'OP' && this.peek().value !== '\\') {
      const opTok = this.peek();
      if (this.peek(1).kind === 'RPAREN') {
        this.next();
        this.next();
        return { tag: 'opref', op: opTok.value };
      }
      // If op is '-' followed by an expression, in Haskell `(-1)` is negation, NOT right section!
      if (opTok.value !== '-') {
        this.next();
        const right = this.parseExpr();
        this.expect('RPAREN');
        return { tag: 'secright', op: opTok.value, right };
      }
    }

    // Right backtick section: (`safeDiv` 4), (`mod` 2)
    if (
      this.peek().kind === 'BACKTICK' &&
      (this.peek(1).kind === 'VAR' || this.peek(1).kind === 'CON') &&
      this.peek(2).kind === 'BACKTICK'
    ) {
      this.next(); // `
      const op = this.next().value;
      this.next(); // `
      const right = this.parseExpr();
      this.expect('RPAREN');
      return { tag: 'secright', op, right };
    }

    const first = this.parseExpr();

    // Left section: (2^), (1+), ("hi " ++)
    if (
      this.peek().kind === 'OP' &&
      this.peek().value !== '::' &&
      this.peek(1).kind === 'RPAREN'
    ) {
      const op = this.next().value;
      this.expect('RPAREN');
      return { tag: 'secleft', left: first, op };
    }

    // Left backtick section: (10 `div`), (5 `elem`)
    if (
      this.peek().kind === 'BACKTICK' &&
      (this.peek(1).kind === 'VAR' || this.peek(1).kind === 'CON') &&
      this.peek(2).kind === 'BACKTICK' &&
      this.peek(3).kind === 'RPAREN'
    ) {
      this.next(); // `
      const op = this.next().value;
      this.next(); // `
      this.expect('RPAREN');
      return { tag: 'secleft', left: first, op };
    }

    // Tuple: (a, b, ...)
    if (this.peek().kind === 'COMMA') {
      const items: Expr[] = [first];
      while (this.peek().kind === 'COMMA') {
        this.next();
        items.push(this.parseExpr());
      }
      this.expect('RPAREN');
      return { tag: 'tuple', items };
    }

    this.expect('RPAREN');
    return first;
  }

  private parseListOrRangeOrComp(): Expr {
    this.expect('LBRACK');
    if (this.peek().kind === 'RBRACK') {
      this.next();
      return { tag: 'list', items: [] };
    }

    const first = this.parseExpr();

    // List comprehension: [ expr | quals... ]
    if (this.isOp('|')) {
      this.next();
      const quals: CompQual[] = [];
      while (this.peek().kind !== 'RBRACK' && this.peek().kind !== 'EOF') {
        if (this.isKw('let')) {
          this.next();
          quals.push({ tag: 'let', bindings: [this.parseSingleBinding()] });
        } else {
          const saved = this.idx;
          let isGen = false;
          let pat: Pattern | null = null;
          try {
            pat = this.parsePattern();
            if (this.isOp('<-')) {
              isGen = true;
              this.next();
            }
          } catch {
            isGen = false;
          }
          if (isGen && pat) {
            const expr = this.parseExpr();
            quals.push({ tag: 'gen', pat, expr });
          } else {
            this.idx = saved;
            const expr = this.parseExpr();
            quals.push({ tag: 'guard', expr });
          }
        }
        if (this.peek().kind === 'COMMA') this.next();
        else break;
      }
      this.expect('RBRACK');
      return { tag: 'comp', expr: first, quals };
    }

    // Range: [start..end] or [start..]
    if (this.isOp('..')) {
      this.next();
      let end: Expr | undefined;
      if (this.peek().kind !== 'RBRACK') {
        end = this.parseExpr();
      }
      this.expect('RBRACK');
      return { tag: 'range', start: first, end };
    }

    if (this.peek().kind === 'COMMA') {
      this.next();
      const second = this.parseExpr();
      // Stepped range: [start, second..end] or [start, second..]
      if (this.isOp('..')) {
        this.next();
        let end: Expr | undefined;
        if (this.peek().kind !== 'RBRACK') {
          end = this.parseExpr();
        }
        this.expect('RBRACK');
        return { tag: 'range', start: first, second, end };
      }
      const items: Expr[] = [first, second];
      while (this.peek().kind === 'COMMA') {
        this.next();
        items.push(this.parseExpr());
      }
      this.expect('RBRACK');
      return { tag: 'list', items };
    }

    this.expect('RBRACK');
    return { tag: 'list', items: [first] };
  }

  private parsePattern(): Pattern {
    let left = this.parseConPattern();
    if (this.isOp(':')) {
      this.next();
      const right = this.parsePattern();
      left = { tag: 'pcons', head: left, tail: right };
    }
    return left;
  }

  private parseConPattern(): Pattern {
    const t = this.peek();
    if (t.kind === 'CON' && t.value !== 'True' && t.value !== 'False') {
      this.next();
      const args: Pattern[] = [];
      while (
        this.peek().kind === 'VAR' ||
        this.peek().kind === 'CON' ||
        this.peek().kind === 'INT' ||
        this.peek().kind === 'CHAR' ||
        this.peek().kind === 'STRING' ||
        this.peek().kind === 'LPAREN' ||
        this.peek().kind === 'LBRACK'
      ) {
        args.push(this.parseAtomPattern());
      }
      return { tag: 'pcon', name: t.value, args };
    }
    return this.parseAtomPattern();
  }

  private parseAtomPattern(): Pattern {
    const t = this.peek();
    if (t.kind === 'VAR') {
      this.next();
      return t.value === '_' ? { tag: 'pwild' } : { tag: 'pvar', name: t.value };
    }
    if (t.kind === 'INT') {
      this.next();
      return { tag: 'pint', value: parseInt(t.value, 10) };
    }
    if (t.kind === 'CHAR') {
      this.next();
      return { tag: 'pchar', value: t.value };
    }
    if (t.kind === 'STRING') {
      this.next();
      return { tag: 'pstr', value: t.value };
    }
    if (t.kind === 'CON') {
      this.next();
      if (t.value === 'True') return { tag: 'pbool', value: true };
      if (t.value === 'False') return { tag: 'pbool', value: false };
      return { tag: 'pcon', name: t.value, args: [] };
    }
    if (t.kind === 'LBRACK') {
      this.next();
      if (this.peek().kind === 'RBRACK') {
        this.next();
        return { tag: 'pnil' };
      }
      const pats: Pattern[] = [this.parsePattern()];
      while (this.peek().kind === 'COMMA') {
        this.next();
        pats.push(this.parsePattern());
      }
      this.expect('RBRACK');
      let acc: Pattern = { tag: 'pnil' };
      for (let i = pats.length - 1; i >= 0; i--) {
        acc = { tag: 'pcons', head: pats[i], tail: acc };
      }
      return acc;
    }
    if (t.kind === 'LPAREN') {
      this.next();
      if (this.peek().kind === 'RPAREN') {
        this.next();
        return { tag: 'punit' };
      }
      if (this.isOp('-') && this.peek(1).kind === 'INT' && this.peek(2).kind === 'RPAREN') {
        this.next();
        const negVal = -parseInt(this.next().value, 10);
        this.expect('RPAREN');
        return { tag: 'pint', value: negVal };
      }
      const first = this.parsePattern();
      if (this.peek().kind === 'COMMA') {
        const items: Pattern[] = [first];
        while (this.peek().kind === 'COMMA') {
          this.next();
          items.push(this.parsePattern());
        }
        this.expect('RPAREN');
        return { tag: 'ptuple', items };
      }
      this.expect('RPAREN');
      return first;
    }
    throw new Error(`模式匹配语法错误：无法解析 '${t.value || t.kind}'`);
  }
}

function mergeBindings(raw: Binding[]): Binding[] {
  const result: Binding[] = [];
  const funIndex = new Map<string, number>();
  for (const b of raw) {
    if (b.kind === 'fun' && b.clauses.every((c) => c.params.length > 0)) {
      const existingIdx = funIndex.get(b.name);
      if (existingIdx !== undefined) {
        const existing = result[existingIdx];
        if (existing.kind === 'fun') {
          existing.clauses.push(...b.clauses);
          continue;
        }
      }
      funIndex.set(b.name, result.length);
    }
    result.push(b);
  }
  return result;
}

function collectPatternVars(pat: Pattern, out: string[] = []): string[] {
  switch (pat.tag) {
    case 'pvar':
      out.push(pat.name);
      break;
    case 'pcons':
      collectPatternVars(pat.head, out);
      collectPatternVars(pat.tail, out);
      break;
    case 'ptuple':
      for (const it of pat.items) collectPatternVars(it, out);
      break;
    case 'pcon':
      for (const a of pat.args) collectPatternVars(a, out);
      break;
    default:
      break;
  }
  return out;
}

// ---------------- Lazy Call-by-Need Runtime ----------------

interface Thunk {
  forced: boolean;
  value?: Value;
  compute: () => Value;
}

type Value =
  | { tag: 'int'; value: number }
  | { tag: 'float'; value: number }
  | { tag: 'bool'; value: boolean }
  | { tag: 'char'; value: string }
  | { tag: 'string'; value: string }
  | { tag: 'unit' }
  | { tag: 'nil' }
  | { tag: 'cons'; head: Thunk; tail: Thunk }
  | { tag: 'tuple'; items: Thunk[] }
  | { tag: 'maybe'; value: Thunk | null }
  | { tag: 'either'; isRight: boolean; value: Thunk }
  | { tag: 'ordering'; value: 'LT' | 'EQ' | 'GT' }
  | { tag: 'adt'; name: string; args: Thunk[] }
  | { tag: 'pure-poly'; value: Thunk }
  | { tag: 'mempty-poly' }
  | { tag: 'fn'; name?: string; apply: (arg: Thunk, ctx: EvalCtx) => Value }
  | { tag: 'io'; output: string; value: Value };

interface EvalCtx {
  steps: number;
  depth: number;
}

type Env = Map<string, Thunk>;

function tick(ctx: EvalCtx): void {
  ctx.steps++;
  if (ctx.steps > MAX_EVAL_STEPS) {
    throw new Error('求值步数超出上限（可能存在无限递归或对无限列表执行了严格折叠，请使用 take 截断）。');
  }
}

function mkThunk(compute: () => Value): Thunk {
  return { forced: false, compute };
}

function valThunk(value: Value): Thunk {
  return { forced: true, value, compute: () => value };
}

function force(t: Thunk, ctx: EvalCtx): Value {
  tick(ctx);
  if (!t.forced) {
    ctx.depth++;
    if (ctx.depth > MAX_RECURSION_DEPTH) {
      ctx.depth--;
      throw new Error('递归深度超出上限（可能存在无限递归，请检查递归终止条件）');
    }
    try {
      t.value = t.compute();
      t.forced = true;
    } finally {
      ctx.depth--;
    }
  }
  return t.value!;
}

/** Convert a String value lazily into a Cons list of Chars */
function asList(v: Value, ctx: EvalCtx): { tag: 'nil' } | { tag: 'cons'; head: Thunk; tail: Thunk } {
  if (v.tag === 'nil' || v.tag === 'cons') return v;
  if (v.tag === 'string') {
    const s = v.value;
    if (s.length === 0) return { tag: 'nil' };
    const build = (index: number): { tag: 'nil' } | { tag: 'cons'; head: Thunk; tail: Thunk } => {
      if (index >= s.length) return { tag: 'nil' };
      return {
        tag: 'cons',
        head: valThunk({ tag: 'char', value: s[index] }),
        tail: mkThunk(() => {
          tick(ctx);
          return build(index + 1);
        }),
      };
    };
    return build(0);
  }
  throw new Error(`类型错误：期望列表，但得到 ${showValue(v, ctx)}`);
}

function arrayToList(items: Thunk[]): Value {
  let acc: Value = { tag: 'nil' };
  for (let i = items.length - 1; i >= 0; i--) {
    acc = { tag: 'cons', head: items[i], tail: valThunk(acc) };
  }
  return acc;
}

function listToArray(v: Value, ctx: EvalCtx, limit = MAX_PRINT_LIST_ITEMS + 1): { items: Value[]; truncated: boolean } {
  const items: Value[] = [];
  let cur = asList(v, ctx);
  while (cur.tag === 'cons') {
    if (items.length >= limit) {
      return { items, truncated: true };
    }
    items.push(force(cur.head, ctx));
    cur = asList(force(cur.tail, ctx), ctx);
  }
  return { items, truncated: false };
}

function curried(
  arity: number,
  name: string,
  fn: (args: Thunk[], ctx: EvalCtx) => Value,
  collected: Thunk[] = [],
): Value {
  return {
    tag: 'fn',
    name,
    apply(arg: Thunk, ctx: EvalCtx): Value {
      tick(ctx);
      const next = [...collected, arg];
      if (next.length >= arity) {
        return fn(next, ctx);
      }
      return curried(arity, name, fn, next);
    },
  };
}

function numVal(v: Value): { n: number; isFloat: boolean } {
  if (v.tag === 'int') return { n: v.value, isFloat: false };
  if (v.tag === 'float') return { n: v.value, isFloat: true };
  throw new Error(`类型错误：期望数值 (Num)，得到 ${v.tag}`);
}

function mkNum(n: number, isFloat: boolean): Value {
  if (!Number.isFinite(n)) throw new Error('数值运算结果溢出或为 NaN');
  return isFloat || !Number.isInteger(n) ? { tag: 'float', value: n } : { tag: 'int', value: n };
}

function valuesEqual(a: Value, b: Value, ctx: EvalCtx): boolean {
  tick(ctx);
  if ((a.tag === 'int' || a.tag === 'float') && (b.tag === 'int' || b.tag === 'float')) {
    return a.value === b.value;
  }
  if (a.tag === 'string' && (b.tag === 'cons' || b.tag === 'nil')) {
    return valuesEqual(asList(a, ctx), b, ctx);
  }
  if ((a.tag === 'cons' || a.tag === 'nil') && b.tag === 'string') {
    return valuesEqual(a, asList(b, ctx), ctx);
  }
  if (a.tag !== b.tag) return false;
  switch (a.tag) {
    case 'bool':
    case 'char':
    case 'string':
    case 'ordering':
      return a.value === (b as typeof a).value;
    case 'unit':
    case 'nil':
      return true;
    case 'cons': {
      const bc = b as typeof a;
      return (
        valuesEqual(force(a.head, ctx), force(bc.head, ctx), ctx) &&
        valuesEqual(force(a.tail, ctx), force(bc.tail, ctx), ctx)
      );
    }
    case 'tuple': {
      const bt = b as typeof a;
      if (a.items.length !== bt.items.length) return false;
      return a.items.every((item, idx) => valuesEqual(force(item, ctx), force(bt.items[idx], ctx), ctx));
    }
    case 'maybe': {
      const bm = b as typeof a;
      if (a.value === null && bm.value === null) return true;
      if (a.value === null || bm.value === null) return false;
      return valuesEqual(force(a.value, ctx), force(bm.value, ctx), ctx);
    }
    case 'either': {
      const be = b as typeof a;
      if (a.isRight !== be.isRight) return false;
      return valuesEqual(force(a.value, ctx), force(be.value, ctx), ctx);
    }
    case 'adt': {
      const ba = b as typeof a;
      if (a.name !== ba.name || a.args.length !== ba.args.length) return false;
      return a.args.every((arg, idx) => valuesEqual(force(arg, ctx), force(ba.args[idx], ctx), ctx));
    }
    default:
      throw new Error(`类型错误：无法对 ${a.tag} 执行相等性比较 (Eq)`);
  }
}

function compareValues(a: Value, b: Value, ctx: EvalCtx): -1 | 0 | 1 {
  tick(ctx);
  if ((a.tag === 'int' || a.tag === 'float') && (b.tag === 'int' || b.tag === 'float')) {
    return a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
  }
  if (a.tag === 'char' && b.tag === 'char') {
    return a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
  }
  if (a.tag === 'string' && b.tag === 'string') {
    return a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
  }
  if (a.tag === 'string' && (b.tag === 'cons' || b.tag === 'nil')) {
    return compareValues(asList(a, ctx), b, ctx);
  }
  if ((a.tag === 'cons' || a.tag === 'nil') && b.tag === 'string') {
    return compareValues(a, asList(b, ctx), ctx);
  }
  if (a.tag === 'bool' && b.tag === 'bool') {
    return a.value === b.value ? 0 : a.value ? 1 : -1;
  }
  if (a.tag === 'ordering' && b.tag === 'ordering') {
    const rank = { LT: -1, EQ: 0, GT: 1 } as const;
    return rank[a.value] < rank[b.value] ? -1 : rank[a.value] > rank[b.value] ? 1 : 0;
  }
  if (a.tag === 'maybe' && b.tag === 'maybe') {
    if (a.value === null && b.value === null) return 0;
    if (a.value === null) return -1;
    if (b.value === null) return 1;
    return compareValues(force(a.value, ctx), force(b.value, ctx), ctx);
  }
  if (a.tag === 'either' && b.tag === 'either') {
    if (a.isRight !== b.isRight) return a.isRight ? 1 : -1;
    return compareValues(force(a.value, ctx), force(b.value, ctx), ctx);
  }
  if ((a.tag === 'nil' || a.tag === 'cons') && (b.tag === 'nil' || b.tag === 'cons')) {
    if (a.tag === 'nil' && b.tag === 'nil') return 0;
    if (a.tag === 'nil') return -1;
    if (b.tag === 'nil') return 1;
    const hc = compareValues(force(a.head, ctx), force(b.head, ctx), ctx);
    if (hc !== 0) return hc;
    return compareValues(force(a.tail, ctx), force(b.tail, ctx), ctx);
  }
  if (a.tag === 'tuple' && b.tag === 'tuple' && a.items.length === b.items.length) {
    for (let i = 0; i < a.items.length; i++) {
      const c = compareValues(force(a.items[i], ctx), force(b.items[i], ctx), ctx);
      if (c !== 0) return c;
    }
    return 0;
  }
  throw new Error(`类型错误：无法比较 ${a.tag} 与 ${b.tag} (Ord)`);
}

function applyFn(fnVal: Value, arg: Thunk, ctx: EvalCtx): Value {
  tick(ctx);
  if (fnVal.tag !== 'fn') {
    throw new Error(`类型错误：试图将非函数值 ${showValue(fnVal, ctx)} 当作函数调用`);
  }
  ctx.depth++;
  if (ctx.depth > MAX_RECURSION_DEPTH) {
    ctx.depth--;
    throw new Error('递归深度超出上限（可能存在无限递归，请检查递归终止条件）');
  }
  try {
    return fnVal.apply(arg, ctx);
  } finally {
    ctx.depth--;
  }
}

function appendLists(aVal: Value, bThunk: Thunk, ctx: EvalCtx): Value {
  const la = asList(aVal, ctx);
  if (la.tag === 'nil') return force(bThunk, ctx);
  return {
    tag: 'cons',
    head: la.head,
    tail: mkThunk(() => appendLists(force(la.tail, ctx), bThunk, ctx)),
  };
}

function concatLazy(listOfLists: Value, ctx: EvalCtx): Value {
  const outer = asList(listOfLists, ctx);
  if (outer.tag === 'nil') return { tag: 'nil' };
  const firstList = asList(force(outer.head, ctx), ctx);
  if (firstList.tag === 'nil') {
    return concatLazy(force(outer.tail, ctx), ctx);
  }
  return {
    tag: 'cons',
    head: firstList.head,
    tail: mkThunk(() =>
      appendLists(
        force(firstList.tail, ctx),
        mkThunk(() => concatLazy(force(outer.tail, ctx), ctx)),
        ctx,
      ),
    ),
  };
}

function mapLazy(fnVal: Value, listVal: Value, ctx: EvalCtx): Value {
  const l = asList(listVal, ctx);
  if (l.tag === 'nil') return { tag: 'nil' };
  return {
    tag: 'cons',
    head: mkThunk(() => applyFn(fnVal, l.head, ctx)),
    tail: mkThunk(() => mapLazy(fnVal, force(l.tail, ctx), ctx)),
  };
}

function filterLazy(predVal: Value, listVal: Value, ctx: EvalCtx): Value {
  let cur = asList(listVal, ctx);
  while (cur.tag === 'cons') {
    const keep = applyFn(predVal, cur.head, ctx);
    if (keep.tag !== 'bool') throw new Error('filter 谓词必须返回 Bool');
    if (keep.value) {
      const tailThunk = cur.tail;
      return {
        tag: 'cons',
        head: cur.head,
        tail: mkThunk(() => filterLazy(predVal, force(tailThunk, ctx), ctx)),
      };
    }
    cur = asList(force(cur.tail, ctx), ctx);
  }
  return { tag: 'nil' };
}

function zipWithLazy(fnVal: Value, xsVal: Value, ysVal: Value, ctx: EvalCtx): Value {
  const lx = asList(xsVal, ctx);
  if (lx.tag === 'nil') return { tag: 'nil' };
  const ly = asList(ysVal, ctx);
  if (ly.tag === 'nil') return { tag: 'nil' };
  return {
    tag: 'cons',
    head: mkThunk(() => applyFn(applyFn(fnVal, lx.head, ctx), ly.head, ctx)),
    tail: mkThunk(() => zipWithLazy(fnVal, force(lx.tail, ctx), force(ly.tail, ctx), ctx)),
  };
}

function foldrLazy(fnVal: Value, zThunk: Thunk, xsVal: Value, ctx: EvalCtx): Value {
  // Support Foldable for Maybe / Either / List
  if (xsVal.tag === 'maybe') {
    if (xsVal.value === null) return force(zThunk, ctx);
    return applyFn(applyFn(fnVal, xsVal.value, ctx), zThunk, ctx);
  }
  if (xsVal.tag === 'either') {
    if (!xsVal.isRight) return force(zThunk, ctx);
    return applyFn(applyFn(fnVal, xsVal.value, ctx), zThunk, ctx);
  }
  const l = asList(xsVal, ctx);
  if (l.tag === 'nil') return force(zThunk, ctx);
  const restThunk = mkThunk(() => foldrLazy(fnVal, zThunk, force(l.tail, ctx), ctx));
  return applyFn(applyFn(fnVal, l.head, ctx), restThunk, ctx);
}

function foldlEval(fnVal: Value, zThunk: Thunk, xsVal: Value, strict: boolean, ctx: EvalCtx): Value {
  if (xsVal.tag === 'maybe') {
    if (xsVal.value === null) return force(zThunk, ctx);
    return applyFn(applyFn(fnVal, zThunk, ctx), xsVal.value, ctx);
  }
  if (xsVal.tag === 'either') {
    if (!xsVal.isRight) return force(zThunk, ctx);
    return applyFn(applyFn(fnVal, zThunk, ctx), xsVal.value, ctx);
  }
  let accThunk = zThunk;
  let cur = asList(xsVal, ctx);
  while (cur.tag === 'cons') {
    const prevAcc = accThunk;
    const elem = cur.head;
    if (strict) {
      const forcedAcc = force(prevAcc, ctx);
      const nextVal = applyFn(applyFn(fnVal, valThunk(forcedAcc), ctx), elem, ctx);
      accThunk = valThunk(nextVal);
    } else {
      accThunk = mkThunk(() => applyFn(applyFn(fnVal, prevAcc, ctx), elem, ctx));
    }
    cur = asList(force(cur.tail, ctx), ctx);
  }
  return force(accThunk, ctx);
}

function evalRange(start: Value, second: Value | undefined, end: Value | undefined, ctx: EvalCtx): Value {
  if (start.tag === 'char') {
    const sCode = start.value.charCodeAt(0);
    const step = second && second.tag === 'char' ? second.value.charCodeAt(0) - sCode : 1;
    const eCode = end && end.tag === 'char' ? end.value.charCodeAt(0) : 126;
    if (step === 0) throw new Error('区间步长不能为 0');
    const build = (cur: number): Value => {
      if ((step > 0 && cur > eCode) || (step < 0 && cur < eCode)) return { tag: 'nil' };
      return {
        tag: 'cons',
        head: valThunk({ tag: 'char', value: String.fromCharCode(cur) }),
        tail: mkThunk(() => {
          tick(ctx);
          return build(cur + step);
        }),
      };
    };
    return build(sCode);
  }

  const s = numVal(start);
  const step = second ? numVal(second).n - s.n : 1;
  const isFloat = s.isFloat || (second ? numVal(second).isFloat : false) || (end ? numVal(end).isFloat : false);
  const endNum = end ? numVal(end).n : undefined;

  const build = (cur: number): Value => {
    if (endNum !== undefined) {
      if ((step >= 0 && cur > endNum + 1e-9) || (step < 0 && cur < endNum - 1e-9)) {
        return { tag: 'nil' };
      }
    }
    return {
      tag: 'cons',
      head: valThunk(mkNum(cur, isFloat)),
      tail: mkThunk(() => {
        tick(ctx);
        return build(cur + step);
      }),
    };
  };
  return build(s.n);
}

function matchPattern(pat: Pattern, thunk: Thunk, env: Env, ctx: EvalCtx): boolean {
  switch (pat.tag) {
    case 'pwild':
      return true;
    case 'punit': {
      const v = force(thunk, ctx);
      return v.tag === 'unit';
    }
    case 'pvar':
      env.set(pat.name, thunk);
      return true;
    case 'pint': {
      const v = force(thunk, ctx);
      return (v.tag === 'int' || v.tag === 'float') && v.value === pat.value;
    }
    case 'pbool': {
      const v = force(thunk, ctx);
      return v.tag === 'bool' && v.value === pat.value;
    }
    case 'pchar': {
      const v = force(thunk, ctx);
      return v.tag === 'char' && v.value === pat.value;
    }
    case 'pstr': {
      const v = force(thunk, ctx);
      return valuesEqual(v, { tag: 'string', value: pat.value }, ctx);
    }
    case 'pnil': {
      const v = asList(force(thunk, ctx), ctx);
      return v.tag === 'nil';
    }
    case 'pcons': {
      const v = asList(force(thunk, ctx), ctx);
      if (v.tag !== 'cons') return false;
      return matchPattern(pat.head, v.head, env, ctx) && matchPattern(pat.tail, v.tail, env, ctx);
    }
    case 'ptuple': {
      const v = force(thunk, ctx);
      if (v.tag !== 'tuple' || v.items.length !== pat.items.length) return false;
      for (let i = 0; i < pat.items.length; i++) {
        if (!matchPattern(pat.items[i], v.items[i], env, ctx)) return false;
      }
      return true;
    }
    case 'pcon': {
      const v = force(thunk, ctx);
      if (pat.name === 'Nothing') return v.tag === 'maybe' && v.value === null;
      if (pat.name === 'Just' && pat.args.length === 1) {
        return v.tag === 'maybe' && v.value !== null && matchPattern(pat.args[0], v.value, env, ctx);
      }
      if (pat.name === 'Left' && pat.args.length === 1) {
        return v.tag === 'either' && !v.isRight && matchPattern(pat.args[0], v.value, env, ctx);
      }
      if (pat.name === 'Right' && pat.args.length === 1) {
        return v.tag === 'either' && v.isRight && matchPattern(pat.args[0], v.value, env, ctx);
      }
      if (pat.name === 'LT' || pat.name === 'EQ' || pat.name === 'GT') {
        return v.tag === 'ordering' && v.value === pat.name;
      }
      if (v.tag === 'adt' && v.name === pat.name && v.args.length === pat.args.length) {
        for (let i = 0; i < pat.args.length; i++) {
          if (!matchPattern(pat.args[i], v.args[i], env, ctx)) return false;
        }
        return true;
      }
      return false;
    }
  }
}

/** Build the standard Prelude + Base runtime environment */
function createPreludeEnv(): Env {
  const env: Env = new Map();
  const reg = (name: string, val: Value) => env.set(name, valThunk(val));
  const regFn = (name: string, arity: number, fn: (args: Thunk[], ctx: EvalCtx) => Value) =>
    reg(name, curried(arity, name, fn));

  // Constructors & constants
  reg('True', { tag: 'bool', value: true });
  reg('False', { tag: 'bool', value: false });
  reg('otherwise', { tag: 'bool', value: true });
  reg('Nothing', { tag: 'maybe', value: null });
  reg('LT', { tag: 'ordering', value: 'LT' });
  reg('EQ', { tag: 'ordering', value: 'EQ' });
  reg('GT', { tag: 'ordering', value: 'GT' });
  reg('mempty', { tag: 'mempty-poly' });

  regFn('Just', 1, ([x]) => ({ tag: 'maybe', value: x }));
  regFn('Left', 1, ([x]) => ({ tag: 'either', isRight: false, value: x }));
  regFn('Right', 1, ([x]) => ({ tag: 'either', isRight: true, value: x }));

  // Combinators
  regFn('id', 1, ([x], ctx) => force(x, ctx));
  regFn('const', 2, ([x], ctx) => force(x, ctx));
  regFn('flip', 3, ([f, y, x], ctx) => applyFn(applyFn(force(f, ctx), x, ctx), y, ctx));
  regFn('.', 3, ([f, g, x], ctx) => applyFn(force(f, ctx), mkThunk(() => applyFn(force(g, ctx), x, ctx)), ctx));
  regFn('$', 2, ([f, x], ctx) => applyFn(force(f, ctx), x, ctx));
  regFn('curry', 3, ([f, a, b], ctx) => applyFn(force(f, ctx), valThunk({ tag: 'tuple', items: [a, b] }), ctx));
  regFn('uncurry', 2, ([f, p], ctx) => {
    const pv = force(p, ctx);
    if (pv.tag !== 'tuple' || pv.items.length !== 2) throw new Error('uncurry 需要二元组');
    return applyFn(applyFn(force(f, ctx), pv.items[0], ctx), pv.items[1], ctx);
  });
  regFn('fst', 1, ([p], ctx) => {
    const pv = force(p, ctx);
    if (pv.tag !== 'tuple' || pv.items.length !== 2) throw new Error('fst 需要二元组');
    return force(pv.items[0], ctx);
  });
  regFn('snd', 1, ([p], ctx) => {
    const pv = force(p, ctx);
    if (pv.tag !== 'tuple' || pv.items.length !== 2) throw new Error('snd 需要二元组');
    return force(pv.items[1], ctx);
  });
  regFn('error', 1, ([msg], ctx) => {
    const m = force(msg, ctx);
    throw new Error(`*** Exception: ${m.tag === 'string' ? m.value : showValue(m, ctx)}`);
  });
  env.set('undefined', mkThunk(() => {
    throw new Error('*** Exception: Prelude.undefined');
  }));

  // Arithmetic
  regFn('+', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return mkNum(na.n + nb.n, na.isFloat || nb.isFloat);
  });
  regFn('-', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return mkNum(na.n - nb.n, na.isFloat || nb.isFloat);
  });
  regFn('*', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return mkNum(na.n * nb.n, na.isFloat || nb.isFloat);
  });
  regFn('/', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    if (nb.n === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'float', value: na.n / nb.n };
  });
  regFn('^', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return mkNum(Math.pow(na.n, nb.n), na.isFloat || nb.n < 0);
  });
  regFn('^^', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return { tag: 'float', value: Math.pow(na.n, nb.n) };
  });
  regFn('**', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return { tag: 'float', value: Math.pow(na.n, nb.n) };
  });
  regFn('div', 2, ([a, b], ctx) => {
    const na = Math.trunc(numVal(force(a, ctx)).n);
    const nb = Math.trunc(numVal(force(b, ctx)).n);
    if (nb === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'int', value: Math.floor(na / nb) };
  });
  regFn('mod', 2, ([a, b], ctx) => {
    const na = Math.trunc(numVal(force(a, ctx)).n);
    const nb = Math.trunc(numVal(force(b, ctx)).n);
    if (nb === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'int', value: ((na % nb) + nb) % nb };
  });
  regFn('quot', 2, ([a, b], ctx) => {
    const na = Math.trunc(numVal(force(a, ctx)).n);
    const nb = Math.trunc(numVal(force(b, ctx)).n);
    if (nb === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'int', value: Math.trunc(na / nb) };
  });
  regFn('rem', 2, ([a, b], ctx) => {
    const na = Math.trunc(numVal(force(a, ctx)).n);
    const nb = Math.trunc(numVal(force(b, ctx)).n);
    if (nb === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'int', value: na % nb };
  });
  regFn('abs', 1, ([a], ctx) => {
    const na = numVal(force(a, ctx));
    return mkNum(Math.abs(na.n), na.isFloat);
  });
  regFn('negate', 1, ([a], ctx) => {
    const na = numVal(force(a, ctx));
    return mkNum(-na.n, na.isFloat);
  });
  regFn('signum', 1, ([a], ctx) => {
    const na = numVal(force(a, ctx));
    return mkNum(na.n > 0 ? 1 : na.n < 0 ? -1 : 0, na.isFloat);
  });
  regFn('subtract', 2, ([a, b], ctx) => {
    const na = numVal(force(a, ctx));
    const nb = numVal(force(b, ctx));
    return mkNum(nb.n - na.n, na.isFloat || nb.isFloat);
  });
  regFn('recip', 1, ([a], ctx) => {
    const na = numVal(force(a, ctx));
    if (na.n === 0) throw new Error('*** Exception: divide by zero');
    return { tag: 'float', value: 1 / na.n };
  });
  regFn('sqrt', 1, ([a], ctx) => ({ tag: 'float', value: Math.sqrt(numVal(force(a, ctx)).n) }));
  regFn('log', 1, ([a], ctx) => ({ tag: 'float', value: Math.log(numVal(force(a, ctx)).n) }));
  reg('pi', { tag: 'float', value: Math.PI });
  regFn('fromIntegral', 1, ([a], ctx) => force(a, ctx));
  regFn('ceiling', 1, ([a], ctx) => ({ tag: 'int', value: Math.ceil(numVal(force(a, ctx)).n) }));
  regFn('floor', 1, ([a], ctx) => ({ tag: 'int', value: Math.floor(numVal(force(a, ctx)).n) }));
  regFn('truncate', 1, ([a], ctx) => ({ tag: 'int', value: Math.trunc(numVal(force(a, ctx)).n) }));
  regFn('round', 1, ([a], ctx) => {
    const n = numVal(force(a, ctx)).n;
    const f = Math.floor(n);
    const diff = n - f;
    const rounded = diff < 0.5 ? f : diff > 0.5 ? f + 1 : (f % 2 === 0 ? f : f + 1);
    return { tag: 'int', value: rounded };
  });
  regFn('even', 1, ([a], ctx) => ({ tag: 'bool', value: Math.trunc(numVal(force(a, ctx)).n) % 2 === 0 }));
  regFn('odd', 1, ([a], ctx) => ({ tag: 'bool', value: Math.trunc(numVal(force(a, ctx)).n) % 2 !== 0 }));
  regFn('succ', 1, ([a], ctx) => {
    const v = force(a, ctx);
    if (v.tag === 'int') return { tag: 'int', value: v.value + 1 };
    if (v.tag === 'char') return { tag: 'char', value: String.fromCharCode(v.value.charCodeAt(0) + 1) };
    throw new Error('succ 期望 Enum 类型');
  });
  regFn('pred', 1, ([a], ctx) => {
    const v = force(a, ctx);
    if (v.tag === 'int') return { tag: 'int', value: v.value - 1 };
    if (v.tag === 'char') return { tag: 'char', value: String.fromCharCode(v.value.charCodeAt(0) - 1) };
    throw new Error('pred 期望 Enum 类型');
  });
  regFn('gcd', 2, ([a, b], ctx) => {
    let x = Math.abs(Math.trunc(numVal(force(a, ctx)).n));
    let y = Math.abs(Math.trunc(numVal(force(b, ctx)).n));
    while (y !== 0) {
      const t = y;
      y = x % y;
      x = t;
    }
    return { tag: 'int', value: x };
  });
  regFn('lcm', 2, ([a, b], ctx) => {
    const x = Math.abs(Math.trunc(numVal(force(a, ctx)).n));
    const y = Math.abs(Math.trunc(numVal(force(b, ctx)).n));
    if (x === 0 || y === 0) return { tag: 'int', value: 0 };
    let gx = x;
    let gy = y;
    while (gy !== 0) {
      const t = gy;
      gy = gx % gy;
      gx = t;
    }
    return { tag: 'int', value: (x / gx) * y };
  });

  // Comparisons & Logic (short-circuiting && and ||!)
  regFn('==', 2, ([a, b], ctx) => ({ tag: 'bool', value: valuesEqual(force(a, ctx), force(b, ctx), ctx) }));
  regFn('/=', 2, ([a, b], ctx) => ({ tag: 'bool', value: !valuesEqual(force(a, ctx), force(b, ctx), ctx) }));
  regFn('<', 2, ([a, b], ctx) => ({ tag: 'bool', value: compareValues(force(a, ctx), force(b, ctx), ctx) < 0 }));
  regFn('<=', 2, ([a, b], ctx) => ({ tag: 'bool', value: compareValues(force(a, ctx), force(b, ctx), ctx) <= 0 }));
  regFn('>', 2, ([a, b], ctx) => ({ tag: 'bool', value: compareValues(force(a, ctx), force(b, ctx), ctx) > 0 }));
  regFn('>=', 2, ([a, b], ctx) => ({ tag: 'bool', value: compareValues(force(a, ctx), force(b, ctx), ctx) >= 0 }));
  regFn('compare', 2, ([a, b], ctx) => {
    const c = compareValues(force(a, ctx), force(b, ctx), ctx);
    return { tag: 'ordering', value: c < 0 ? 'LT' : c > 0 ? 'GT' : 'EQ' };
  });
  regFn('max', 2, ([a, b], ctx) => {
    const va = force(a, ctx);
    const vb = force(b, ctx);
    return compareValues(va, vb, ctx) >= 0 ? va : vb;
  });
  regFn('min', 2, ([a, b], ctx) => {
    const va = force(a, ctx);
    const vb = force(b, ctx);
    return compareValues(va, vb, ctx) <= 0 ? va : vb;
  });
  regFn('&&', 2, ([a, b], ctx) => {
    const va = force(a, ctx);
    if (va.tag !== 'bool') throw new Error('(&&) 期望 Bool');
    if (!va.value) return { tag: 'bool', value: false }; // Lazy short-circuit!
    const vb = force(b, ctx);
    if (vb.tag !== 'bool') throw new Error('(&&) 期望 Bool');
    return vb;
  });
  regFn('||', 2, ([a, b], ctx) => {
    const va = force(a, ctx);
    if (va.tag !== 'bool') throw new Error('(||) 期望 Bool');
    if (va.value) return { tag: 'bool', value: true }; // Lazy short-circuit!
    const vb = force(b, ctx);
    if (vb.tag !== 'bool') throw new Error('(||) 期望 Bool');
    return vb;
  });
  regFn('not', 1, ([a], ctx) => {
    const va = force(a, ctx);
    if (va.tag !== 'bool') throw new Error('not 期望 Bool');
    return { tag: 'bool', value: !va.value };
  });

  // Lists & Foldable (preserving laziness!)
  regFn(':', 2, ([h, t]) => ({ tag: 'cons', head: h, tail: t }));
  regFn('++', 2, ([a, b], ctx) => appendLists(force(a, ctx), b, ctx));
  regFn('!!', 2, ([xs, idx], ctx) => {
    let n = Math.trunc(numVal(force(idx, ctx)).n);
    if (n < 0) throw new Error('*** Exception: Prelude.!!: negative index');
    let cur = asList(force(xs, ctx), ctx);
    while (cur.tag === 'cons') {
      if (n === 0) return force(cur.head, ctx);
      n--;
      cur = asList(force(cur.tail, ctx), ctx);
    }
    throw new Error('*** Exception: Prelude.!!: index too large');
  });
  regFn('head', 1, ([xs], ctx) => {
    const l = asList(force(xs, ctx), ctx);
    if (l.tag === 'nil') throw new Error('*** Exception: Prelude.head: empty list');
    return force(l.head, ctx);
  });
  regFn('tail', 1, ([xs], ctx) => {
    const l = asList(force(xs, ctx), ctx);
    if (l.tag === 'nil') throw new Error('*** Exception: Prelude.tail: empty list');
    return force(l.tail, ctx);
  });
  regFn('init', 1, ([xs], ctx) => {
    const { items } = listToArray(force(xs, ctx), ctx, MAX_EVAL_STEPS);
    if (items.length === 0) throw new Error('*** Exception: Prelude.init: empty list');
    return arrayToList(items.slice(0, -1).map(valThunk));
  });
  regFn('last', 1, ([xs], ctx) => {
    let cur = asList(force(xs, ctx), ctx);
    if (cur.tag === 'nil') throw new Error('*** Exception: Prelude.last: empty list');
    let lastHead = cur.head;
    while (cur.tag === 'cons') {
      lastHead = cur.head;
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return force(lastHead, ctx);
  });
  regFn('null', 1, ([xs], ctx) => {
    const v = force(xs, ctx);
    if (v.tag === 'maybe') return { tag: 'bool', value: v.value === null };
    if (v.tag === 'either') return { tag: 'bool', value: !v.isRight };
    return { tag: 'bool', value: asList(v, ctx).tag === 'nil' };
  });
  regFn('length', 1, ([xs], ctx) => {
    const v = force(xs, ctx);
    if (v.tag === 'maybe') return { tag: 'int', value: v.value === null ? 0 : 1 };
    if (v.tag === 'either') return { tag: 'int', value: v.isRight ? 1 : 0 };
    let count = 0;
    let cur = asList(v, ctx);
    while (cur.tag === 'cons') {
      count++;
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'int', value: count };
  });
  regFn('reverse', 1, ([xs], ctx) => {
    const { items } = listToArray(force(xs, ctx), ctx, MAX_EVAL_STEPS);
    return arrayToList(items.reverse().map(valThunk));
  });
  regFn('take', 2, ([nT, xsT], ctx) => {
    const takeRec = (n: number, xs: Value): Value => {
      if (n <= 0) return { tag: 'nil' };
      const l = asList(xs, ctx);
      if (l.tag === 'nil') return { tag: 'nil' };
      return {
        tag: 'cons',
        head: l.head,
        tail: mkThunk(() => takeRec(n - 1, force(l.tail, ctx))),
      };
    };
    return takeRec(Math.trunc(numVal(force(nT, ctx)).n), force(xsT, ctx));
  });
  regFn('drop', 2, ([nT, xsT], ctx) => {
    let n = Math.trunc(numVal(force(nT, ctx)).n);
    let cur = asList(force(xsT, ctx), ctx);
    while (n > 0 && cur.tag === 'cons') {
      n--;
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return cur;
  });
  regFn('takeWhile', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    const go = (xs: Value): Value => {
      const l = asList(xs, ctx);
      if (l.tag === 'nil') return { tag: 'nil' };
      const keep = applyFn(pred, l.head, ctx);
      if (keep.tag !== 'bool') throw new Error('takeWhile 谓词必须返回 Bool');
      if (!keep.value) return { tag: 'nil' };
      return { tag: 'cons', head: l.head, tail: mkThunk(() => go(force(l.tail, ctx))) };
    };
    return go(force(xsT, ctx));
  });
  regFn('dropWhile', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const keep = applyFn(pred, cur.head, ctx);
      if (keep.tag !== 'bool') throw new Error('dropWhile 谓词必须返回 Bool');
      if (!keep.value) break;
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return cur;
  });
  regFn('splitAt', 2, ([nT, xsT], ctx) => {
    const n = Math.trunc(numVal(force(nT, ctx)).n);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const k = Math.max(0, n);
    return {
      tag: 'tuple',
      items: [
        valThunk(arrayToList(items.slice(0, k).map(valThunk))),
        valThunk(arrayToList(items.slice(k).map(valThunk))),
      ],
    };
  });
  regFn('span', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    let idx = 0;
    while (idx < items.length) {
      const res = applyFn(pred, valThunk(items[idx]), ctx);
      if (res.tag !== 'bool' || !res.value) break;
      idx++;
    }
    return {
      tag: 'tuple',
      items: [
        valThunk(arrayToList(items.slice(0, idx).map(valThunk))),
        valThunk(arrayToList(items.slice(idx).map(valThunk))),
      ],
    };
  });
  regFn('break', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    let idx = 0;
    while (idx < items.length) {
      const res = applyFn(pred, valThunk(items[idx]), ctx);
      if (res.tag === 'bool' && res.value) break;
      idx++;
    }
    return {
      tag: 'tuple',
      items: [
        valThunk(arrayToList(items.slice(0, idx).map(valThunk))),
        valThunk(arrayToList(items.slice(idx).map(valThunk))),
      ],
    };
  });
  regFn('map', 2, ([fT, xsT], ctx) => mapLazy(force(fT, ctx), force(xsT, ctx), ctx));
  regFn('filter', 2, ([pT, xsT], ctx) => filterLazy(force(pT, ctx), force(xsT, ctx), ctx));
  regFn('foldr', 3, ([fT, zT, xsT], ctx) => foldrLazy(force(fT, ctx), zT, force(xsT, ctx), ctx));
  regFn('foldl', 3, ([fT, zT, xsT], ctx) => foldlEval(force(fT, ctx), zT, force(xsT, ctx), false, ctx));
  regFn("foldl'", 3, ([fT, zT, xsT], ctx) => foldlEval(force(fT, ctx), zT, force(xsT, ctx), true, ctx));
  regFn('foldl1', 2, ([fT, xsT], ctx) => {
    const l = asList(force(xsT, ctx), ctx);
    if (l.tag === 'nil') throw new Error('*** Exception: Prelude.foldl1: empty list');
    return foldlEval(force(fT, ctx), l.head, force(l.tail, ctx), false, ctx);
  });
  regFn('foldr1', 2, ([fT, xsT], ctx) => {
    const f = force(fT, ctx);
    const go = (xs: Value): Value => {
      const l = asList(xs, ctx);
      if (l.tag === 'nil') throw new Error('*** Exception: Prelude.foldr1: empty list');
      const tl = asList(force(l.tail, ctx), ctx);
      if (tl.tag === 'nil') return force(l.head, ctx);
      return applyFn(applyFn(f, l.head, ctx), mkThunk(() => go(tl)), ctx);
    };
    return go(force(xsT, ctx));
  });
  regFn('scanl', 3, ([fT, zT, xsT], ctx) => {
    const f = force(fT, ctx);
    const go = (accT: Thunk, xs: Value): Value => ({
      tag: 'cons',
      head: accT,
      tail: mkThunk(() => {
        const l = asList(xs, ctx);
        if (l.tag === 'nil') return { tag: 'nil' };
        const nextAcc = mkThunk(() => applyFn(applyFn(f, accT, ctx), l.head, ctx));
        return go(nextAcc, force(l.tail, ctx));
      }),
    });
    return go(zT, force(xsT, ctx));
  });
  regFn('scanr', 3, ([fT, zT, xsT], ctx) => {
    const f = force(fT, ctx);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const results: Thunk[] = new Array(items.length + 1);
    results[items.length] = zT;
    for (let i = items.length - 1; i >= 0; i--) {
      const x = valThunk(items[i]);
      const prev = results[i + 1];
      results[i] = valThunk(applyFn(applyFn(f, x, ctx), prev, ctx));
    }
    return arrayToList(results);
  });
  regFn('scanl1', 2, ([fT, xsT], ctx) => {
    const f = force(fT, ctx);
    const l = asList(force(xsT, ctx), ctx);
    if (l.tag === 'nil') return { tag: 'nil' };
    const go = (accT: Thunk, rest: Value): Value => ({
      tag: 'cons',
      head: accT,
      tail: mkThunk(() => {
        const rl = asList(rest, ctx);
        if (rl.tag === 'nil') return { tag: 'nil' };
        const nextAcc = mkThunk(() => applyFn(applyFn(f, accT, ctx), rl.head, ctx));
        return go(nextAcc, force(rl.tail, ctx));
      }),
    });
    return go(l.head, force(l.tail, ctx));
  });
  regFn('scanr1', 2, ([fT, xsT], ctx) => {
    const f = force(fT, ctx);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    if (items.length === 0) return { tag: 'nil' };
    const results: Thunk[] = new Array(items.length);
    results[items.length - 1] = valThunk(items[items.length - 1]);
    for (let i = items.length - 2; i >= 0; i--) {
      results[i] = valThunk(applyFn(applyFn(f, valThunk(items[i]), ctx), results[i + 1], ctx));
    }
    return arrayToList(results);
  });
  regFn('group', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    if (items.length === 0) return { tag: 'nil' };
    const groups: Thunk[] = [];
    let current: Value[] = [items[0]];
    for (let i = 1; i < items.length; i++) {
      if (valuesEqual(items[i], current[0], ctx)) {
        current.push(items[i]);
      } else {
        groups.push(valThunk(arrayToList(current.map(valThunk))));
        current = [items[i]];
      }
    }
    groups.push(valThunk(arrayToList(current.map(valThunk))));
    return arrayToList(groups);
  });
  regFn('partition', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const yes: Thunk[] = [];
    const no: Thunk[] = [];
    for (const it of items) {
      const r = applyFn(pred, valThunk(it), ctx);
      if (r.tag !== 'bool') throw new Error('partition 谓词必须返回 Bool');
      if (r.value) yes.push(valThunk(it));
      else no.push(valThunk(it));
    }
    return {
      tag: 'tuple',
      items: [valThunk(arrayToList(yes)), valThunk(arrayToList(no))],
    };
  });
  regFn('zip', 2, ([xsT, ysT], ctx) => {
    const pairFn = curried(2, '(,)', ([a, b]) => ({ tag: 'tuple', items: [a, b] }));
    return zipWithLazy(pairFn, force(xsT, ctx), force(ysT, ctx), ctx);
  });
  regFn('zip3', 3, ([xsT, ysT, zsT], ctx) => {
    const { items: xs } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const { items: ys } = listToArray(force(ysT, ctx), ctx, MAX_EVAL_STEPS);
    const { items: zs } = listToArray(force(zsT, ctx), ctx, MAX_EVAL_STEPS);
    const n = Math.min(xs.length, ys.length, zs.length);
    const out: Thunk[] = [];
    for (let i = 0; i < n; i++) {
      out.push(valThunk({ tag: 'tuple', items: [valThunk(xs[i]!), valThunk(ys[i]!), valThunk(zs[i]!)] }));
    }
    return arrayToList(out);
  });
  regFn('zipWith', 3, ([fT, xsT, ysT], ctx) => zipWithLazy(force(fT, ctx), force(xsT, ctx), force(ysT, ctx), ctx));
  regFn('unzip', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const lefts: Thunk[] = [];
    const rights: Thunk[] = [];
    for (const item of items) {
      if (item.tag !== 'tuple' || item.items.length !== 2) throw new Error('unzip 需要二元组列表');
      lefts.push(item.items[0]);
      rights.push(item.items[1]);
    }
    return { tag: 'tuple', items: [valThunk(arrayToList(lefts)), valThunk(arrayToList(rights))] };
  });
  regFn('sum', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    let total = 0;
    let isFloat = false;
    for (const it of items) {
      const n = numVal(it);
      total += n.n;
      if (n.isFloat) isFloat = true;
    }
    return mkNum(total, isFloat);
  });
  regFn('product', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    let total = 1;
    let isFloat = false;
    for (const it of items) {
      const n = numVal(it);
      total *= n.n;
      if (n.isFloat) isFloat = true;
    }
    return mkNum(total, isFloat);
  });
  regFn('maximum', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    if (items.length === 0) throw new Error('*** Exception: Prelude.maximum: empty list');
    let best = items[0];
    for (let i = 1; i < items.length; i++) {
      if (compareValues(items[i], best, ctx) > 0) best = items[i];
    }
    return best;
  });
  regFn('minimum', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    if (items.length === 0) throw new Error('*** Exception: Prelude.minimum: empty list');
    let best = items[0];
    for (let i = 1; i < items.length; i++) {
      if (compareValues(items[i], best, ctx) < 0) best = items[i];
    }
    return best;
  });
  regFn('elem', 2, ([xT, xsT], ctx) => {
    const target = force(xT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      if (valuesEqual(target, force(cur.head, ctx), ctx)) return { tag: 'bool', value: true };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: false };
  });
  regFn('notElem', 2, ([xT, xsT], ctx) => {
    const target = force(xT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      if (valuesEqual(target, force(cur.head, ctx), ctx)) return { tag: 'bool', value: false };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: true };
  });
  regFn('lookup', 2, ([keyT, xsT], ctx) => {
    const key = force(keyT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const pair = force(cur.head, ctx);
      if (pair.tag !== 'tuple' || pair.items.length !== 2) {
        throw new Error('lookup 期望关联列表 [(k, v)]');
      }
      if (valuesEqual(key, force(pair.items[0], ctx), ctx)) {
        return { tag: 'maybe', value: pair.items[1] };
      }
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'maybe', value: null };
  });
  regFn('and', 1, ([xsT], ctx) => {
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const h = force(cur.head, ctx);
      if (h.tag !== 'bool') throw new Error('and 期望 [Bool]');
      if (!h.value) return { tag: 'bool', value: false };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: true };
  });
  regFn('or', 1, ([xsT], ctx) => {
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const h = force(cur.head, ctx);
      if (h.tag !== 'bool') throw new Error('or 期望 [Bool]');
      if (h.value) return { tag: 'bool', value: true };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: false };
  });
  regFn('any', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const r = applyFn(pred, cur.head, ctx);
      if (r.tag === 'bool' && r.value) return { tag: 'bool', value: true };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: false };
  });
  regFn('all', 2, ([pT, xsT], ctx) => {
    const pred = force(pT, ctx);
    let cur = asList(force(xsT, ctx), ctx);
    while (cur.tag === 'cons') {
      const r = applyFn(pred, cur.head, ctx);
      if (r.tag === 'bool' && !r.value) return { tag: 'bool', value: false };
      cur = asList(force(cur.tail, ctx), ctx);
    }
    return { tag: 'bool', value: true };
  });
  regFn('concat', 1, ([xsT], ctx) => concatLazy(force(xsT, ctx), ctx));
  regFn('concatMap', 2, ([fT, xsT], ctx) => concatLazy(mapLazy(force(fT, ctx), force(xsT, ctx), ctx), ctx));
  regFn('iterate', 2, ([fT, xT], ctx) => {
    const f = force(fT, ctx);
    const go = (cur: Thunk): Value => ({
      tag: 'cons',
      head: cur,
      tail: mkThunk(() => go(mkThunk(() => applyFn(f, cur, ctx)))),
    });
    return go(xT);
  });
  regFn('repeat', 1, ([xT]) => {
    const go = (): Value => ({
      tag: 'cons',
      head: xT,
      tail: mkThunk(go),
    });
    return go();
  });
  regFn('replicate', 2, ([nT, xT], ctx) => {
    const n = Math.trunc(numVal(force(nT, ctx)).n);
    const items: Thunk[] = [];
    for (let i = 0; i < n; i++) items.push(xT);
    return arrayToList(items);
  });
  regFn('cycle', 1, ([xsT], ctx) => {
    const l = asList(force(xsT, ctx), ctx);
    if (l.tag === 'nil') throw new Error('*** Exception: Prelude.cycle: empty list');
    const go = (): Value => appendLists(l, mkThunk(go), ctx);
    return go();
  });
  regFn('nub', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const unique: Value[] = [];
    for (const it of items) {
      if (!unique.some((u) => valuesEqual(u, it, ctx))) unique.push(it);
    }
    return arrayToList(unique.map(valThunk));
  });
  regFn('sort', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const sorted = [...items].sort((a, b) => compareValues(a, b, ctx));
    return arrayToList(sorted.map(valThunk));
  });
  regFn('intersperse', 2, ([sepT, xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    const out: Thunk[] = [];
    items.forEach((it, idx) => {
      if (idx > 0) out.push(sepT);
      out.push(valThunk(it));
    });
    return arrayToList(out);
  });
  regFn('intercalate', 2, ([sepT, xssT], ctx) => {
    const { items } = listToArray(force(xssT, ctx), ctx, MAX_EVAL_STEPS);
    const out: Thunk[] = [];
    items.forEach((it, idx) => {
      if (idx > 0) out.push(sepT);
      out.push(valThunk(it));
    });
    return concatLazy(arrayToList(out), ctx);
  });

  // Strings & Char
  const valToStr = (v: Value, ctx: EvalCtx): string => {
    if (v.tag === 'string') return v.value;
    const { items } = listToArray(v, ctx, MAX_EVAL_STEPS);
    return items.map((c) => (c.tag === 'char' ? c.value : '')).join('');
  };
  regFn('words', 1, ([sT], ctx) => {
    const parts = valToStr(force(sT, ctx), ctx).trim().split(/\s+/).filter(Boolean);
    return arrayToList(parts.map((p) => valThunk({ tag: 'string', value: p })));
  });
  regFn('unwords', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    return { tag: 'string', value: items.map((i) => valToStr(i, ctx)).join(' ') };
  });
  regFn('lines', 1, ([sT], ctx) => {
    const s = valToStr(force(sT, ctx), ctx);
    if (!s) return { tag: 'nil' };
    const parts = s.replace(/\n$/, '').split('\n');
    return arrayToList(parts.map((p) => valThunk({ tag: 'string', value: p })));
  });
  regFn('unlines', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    return { tag: 'string', value: items.map((i) => valToStr(i, ctx) + '\n').join('') };
  });
  regFn('toUpper', 1, ([cT], ctx) => {
    const c = force(cT, ctx);
    if (c.tag !== 'char') throw new Error('toUpper 期望 Char');
    return { tag: 'char', value: c.value.toUpperCase() };
  });
  regFn('toLower', 1, ([cT], ctx) => {
    const c = force(cT, ctx);
    if (c.tag !== 'char') throw new Error('toLower 期望 Char');
    return { tag: 'char', value: c.value.toLowerCase() };
  });
  regFn('ord', 1, ([cT], ctx) => {
    const c = force(cT, ctx);
    if (c.tag !== 'char') throw new Error('ord 期望 Char');
    return { tag: 'int', value: c.value.charCodeAt(0) };
  });
  regFn('chr', 1, ([nT], ctx) => ({ tag: 'char', value: String.fromCharCode(Math.trunc(numVal(force(nT, ctx)).n)) }));
  regFn('show', 1, ([xT], ctx) => ({ tag: 'string', value: showValue(force(xT, ctx), ctx) }));
  regFn('read', 1, ([sT], ctx) => {
    const raw = valToStr(force(sT, ctx), ctx).trim();
    if (!raw) throw new Error('*** Exception: Prelude.read: no parse');
    if (/^[+-]?\d+$/.test(raw)) {
      return { tag: 'int', value: parseInt(raw, 10) };
    }
    if (/^[+-]?(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) {
      return { tag: 'float', value: parseFloat(raw) };
    }
    if (raw === 'True') return { tag: 'bool', value: true };
    if (raw === 'False') return { tag: 'bool', value: false };
    if (raw === '()') return { tag: 'unit' };
    if (raw === 'LT' || raw === 'EQ' || raw === 'GT') return { tag: 'ordering', value: raw };
    try {
      const tokens = tokenize(raw);
      const ast = new Parser(tokens).parseFullExpr();
      return evalExpr(ast, env, ctx);
    } catch {
      throw new Error(`*** Exception: Prelude.read: no parse for ${JSON.stringify(raw)}`);
    }
  });
  regFn('print', 1, ([xT], ctx) => ({ tag: 'io', output: showValue(force(xT, ctx), ctx), value: { tag: 'unit' } }));
  regFn('putStrLn', 1, ([sT], ctx) => ({
    tag: 'io',
    output: valToStr(force(sT, ctx), ctx),
    value: { tag: 'unit' },
  }));

  // Functor / Applicative / Monad / Semigroup / Monoid
  const fmapImpl = (fVal: Value, xVal: Value, ctx: EvalCtx): Value => {
    if (xVal.tag === 'maybe') {
      return xVal.value === null
        ? { tag: 'maybe', value: null }
        : { tag: 'maybe', value: mkThunk(() => applyFn(fVal, xVal.value!, ctx)) };
    }
    if (xVal.tag === 'either') {
      return !xVal.isRight
        ? xVal
        : { tag: 'either', isRight: true, value: mkThunk(() => applyFn(fVal, xVal.value, ctx)) };
    }
    if (xVal.tag === 'nil' || xVal.tag === 'cons' || xVal.tag === 'string') {
      return mapLazy(fVal, xVal, ctx);
    }
    if (xVal.tag === 'fn') {
      // Functor ((->) r): fmap = (.)
      return curried(1, 'fmap-fn', ([r], c) => applyFn(fVal, mkThunk(() => applyFn(xVal, r, c)), c));
    }
    if (xVal.tag === 'tuple' && xVal.items.length === 2) {
      return { tag: 'tuple', items: [xVal.items[0], mkThunk(() => applyFn(fVal, xVal.items[1], ctx))] };
    }
    throw new Error(`类型错误：${xVal.tag} 不是受支持的 Functor 实例`);
  };

  regFn('fmap', 2, ([fT, xT], ctx) => fmapImpl(force(fT, ctx), force(xT, ctx), ctx));
  regFn('<$>', 2, ([fT, xT], ctx) => fmapImpl(force(fT, ctx), force(xT, ctx), ctx));
  regFn('<$', 2, ([aT, xT], ctx) => fmapImpl(curried(1, 'const-a', () => force(aT, ctx)), force(xT, ctx), ctx));

  regFn('pure', 1, ([xT]) => ({ tag: 'pure-poly', value: xT }));
  regFn('return', 1, ([xT]) => ({ tag: 'pure-poly', value: xT }));

  const apImpl = (ffVal: Value, faVal: Value, ctx: EvalCtx): Value => {
    // Handle polymorphic pure on left side
    if (ffVal.tag === 'pure-poly') {
      return fmapImpl(force(ffVal.value, ctx), faVal, ctx);
    }
    // Handle polymorphic pure on right side
    if (faVal.tag === 'pure-poly') {
      const innerX = faVal.value;
      return fmapImpl(curried(1, 'apply-x', ([f], c) => applyFn(force(f, c), innerX, c)), ffVal, ctx);
    }
    if (ffVal.tag === 'maybe' && faVal.tag === 'maybe') {
      if (ffVal.value === null || faVal.value === null) return { tag: 'maybe', value: null };
      return {
        tag: 'maybe',
        value: mkThunk(() => applyFn(force(ffVal.value!, ctx), faVal.value!, ctx)),
      };
    }
    if (ffVal.tag === 'either' && faVal.tag === 'either') {
      if (!ffVal.isRight) return ffVal;
      if (!faVal.isRight) return faVal;
      return {
        tag: 'either',
        isRight: true,
        value: mkThunk(() => applyFn(force(ffVal.value, ctx), faVal.value, ctx)),
      };
    }
    if (
      (ffVal.tag === 'nil' || ffVal.tag === 'cons') &&
      (faVal.tag === 'nil' || faVal.tag === 'cons' || faVal.tag === 'string')
    ) {
      // List Applicative: [f x | f <- fs, x <- xs]
      const fs = listToArray(ffVal, ctx, MAX_EVAL_STEPS).items;
      const xs = listToArray(faVal, ctx, MAX_EVAL_STEPS).items;
      const out: Thunk[] = [];
      for (const f of fs) {
        for (const x of xs) {
          out.push(mkThunk(() => applyFn(f, valThunk(x), ctx)));
        }
      }
      return arrayToList(out);
    }
    if (ffVal.tag === 'fn' && faVal.tag === 'fn') {
      // Reader Applicative: (f <*> g) r = f r (g r)
      return curried(1, 'ap-fn', ([r], c) =>
        applyFn(applyFn(ffVal, r, c), mkThunk(() => applyFn(faVal, r, c)), c),
      );
    }
    throw new Error(`类型错误：(<*>) 两侧上下文不匹配 (${ffVal.tag} 与 ${faVal.tag})`);
  };

  regFn('<*>', 2, ([ffT, faT], ctx) => apImpl(force(ffT, ctx), force(faT, ctx), ctx));
  regFn('liftA2', 3, ([fT, aT, bT], ctx) => apImpl(fmapImpl(force(fT, ctx), force(aT, ctx), ctx), force(bT, ctx), ctx));
  regFn('*>', 2, ([aT, bT], ctx) => {
    const a = force(aT, ctx);
    const b = force(bT, ctx);
    if (a.tag === 'maybe' && a.value === null) return { tag: 'maybe', value: null };
    if (a.tag === 'either' && !a.isRight) return a;
    if ((a.tag === 'nil' || a.tag === 'cons' || a.tag === 'string') && (b.tag === 'nil' || b.tag === 'cons' || b.tag === 'string')) {
      const xs = listToArray(a, ctx, MAX_EVAL_STEPS).items;
      const ys = listToArray(b, ctx, MAX_EVAL_STEPS).items;
      const out: Thunk[] = [];
      for (let i = 0; i < xs.length; i++) {
        for (const y of ys) out.push(valThunk(y));
      }
      return arrayToList(out);
    }
    if (a.tag === 'io' && b.tag === 'io') {
      return { tag: 'io', output: [a.output, b.output].filter(Boolean).join('\n'), value: b.value };
    }
    return b;
  });
  regFn('<*', 2, ([aT, bT], ctx) => {
    const a = force(aT, ctx);
    const b = force(bT, ctx);
    if (a.tag === 'maybe' && a.value === null) return { tag: 'maybe', value: null };
    if (b.tag === 'maybe' && b.value === null) return { tag: 'maybe', value: null };
    if (a.tag === 'either' && !a.isRight) return a;
    if (b.tag === 'either' && !b.isRight) return b;
    if ((a.tag === 'nil' || a.tag === 'cons' || a.tag === 'string') && (b.tag === 'nil' || b.tag === 'cons' || b.tag === 'string')) {
      const xs = listToArray(a, ctx, MAX_EVAL_STEPS).items;
      const ys = listToArray(b, ctx, MAX_EVAL_STEPS).items;
      const out: Thunk[] = [];
      for (const x of xs) {
        for (let j = 0; j < ys.length; j++) out.push(valThunk(x));
      }
      return arrayToList(out);
    }
    if (a.tag === 'io' && b.tag === 'io') {
      return { tag: 'io', output: [a.output, b.output].filter(Boolean).join('\n'), value: a.value };
    }
    return a;
  });

  const bindImpl = (mVal: Value, kVal: Value, ctx: EvalCtx): Value => {
    if (mVal.tag === 'pure-poly') {
      return applyFn(kVal, mVal.value, ctx);
    }
    if (mVal.tag === 'maybe') {
      if (mVal.value === null) return { tag: 'maybe', value: null };
      const res = applyFn(kVal, mVal.value, ctx);
      if (res.tag === 'pure-poly') return { tag: 'maybe', value: res.value };
      return res;
    }
    if (mVal.tag === 'either') {
      if (!mVal.isRight) return mVal;
      const res = applyFn(kVal, mVal.value, ctx);
      if (res.tag === 'pure-poly') return { tag: 'either', isRight: true, value: res.value };
      return res;
    }
    if (mVal.tag === 'nil' || mVal.tag === 'cons' || mVal.tag === 'string') {
      const mapped = mapLazy(
        curried(1, 'bind-list-step', ([x], c) => {
          const r = applyFn(kVal, x, c);
          if (r.tag === 'pure-poly') return { tag: 'cons', head: r.value, tail: valThunk({ tag: 'nil' }) };
          return r;
        }),
        mVal,
        ctx,
      );
      return concatLazy(mapped, ctx);
    }
    if (mVal.tag === 'fn') {
      // Reader Monad: (m >>= k) r = k (m r) r
      return curried(1, 'bind-fn', ([r], c) => {
        const a = mkThunk(() => applyFn(mVal, r, c));
        const nextM = applyFn(kVal, a, c);
        if (nextM.tag === 'pure-poly') return force(nextM.value, c);
        return applyFn(nextM, r, c);
      });
    }
    if (mVal.tag === 'io') {
      const next = applyFn(kVal, valThunk(mVal.value), ctx);
      if (next.tag === 'io') {
        const combined = [mVal.output, next.output].filter(Boolean).join('\n');
        return { tag: 'io', output: combined, value: next.value };
      }
      if (next.tag === 'pure-poly') {
        return { tag: 'io', output: mVal.output, value: force(next.value, ctx) };
      }
      return next;
    }
    throw new Error(`类型错误：${mVal.tag} 不是受支持的 Monad 实例`);
  };

  regFn('>>=', 2, ([mT, kT], ctx) => bindImpl(force(mT, ctx), force(kT, ctx), ctx));
  regFn('=<<', 2, ([kT, mT], ctx) => bindImpl(force(mT, ctx), force(kT, ctx), ctx));
  regFn('>>', 2, ([m1T, m2T], ctx) =>
    bindImpl(force(m1T, ctx), curried(1, 'seq-k', (_, c) => force(m2T, c)), ctx),
  );
  regFn('>=>', 3, ([fT, gT, xT], ctx) => bindImpl(applyFn(force(fT, ctx), xT, ctx), force(gT, ctx), ctx));
  regFn('<=<', 3, ([gT, fT, xT], ctx) => bindImpl(applyFn(force(fT, ctx), xT, ctx), force(gT, ctx), ctx));
  regFn('join', 1, ([mmT], ctx) => bindImpl(force(mmT, ctx), curried(1, 'id', ([x], c) => force(x, c)), ctx));
  regFn('guard', 1, ([bT], ctx) => {
    const b = force(bT, ctx);
    if (b.tag !== 'bool') throw new Error('guard 期望 Bool');
    return b.value
      ? { tag: 'cons', head: valThunk({ tag: 'unit' }), tail: valThunk({ tag: 'nil' }) }
      : { tag: 'nil' };
  });
  regFn('foldM', 3, ([fT, zT, xsT], ctx) => {
    const f = force(fT, ctx);
    const go = (accT: Thunk, listVal: Value): Value => {
      const l = asList(listVal, ctx);
      if (l.tag === 'nil') return { tag: 'pure-poly', value: accT };
      const stepRes = applyFn(applyFn(f, accT, ctx), l.head, ctx);
      return bindImpl(
        stepRes,
        curried(1, 'foldM-next', ([nextAcc], c) => go(nextAcc, force(l.tail, c))),
        ctx,
      );
    };
    return go(zT, force(xsT, ctx));
  });
  regFn('filterM', 2, ([pT, xsT], ctx) => {
    const p = force(pT, ctx);
    const go = (listVal: Value): Value => {
      const l = asList(listVal, ctx);
      if (l.tag === 'nil') return { tag: 'pure-poly', value: valThunk({ tag: 'nil' }) };
      return bindImpl(
        applyFn(p, l.head, ctx),
        curried(1, 'filterM-flg', ([flgT], c) => {
          const flg = force(flgT, c);
          if (flg.tag !== 'bool') throw new Error('filterM 谓词必须返回 m Bool');
          return bindImpl(
            go(force(l.tail, c)),
            curried(1, 'filterM-ys', ([ysT]) => ({
              tag: 'pure-poly',
              value: flg.value
                ? valThunk({ tag: 'cons', head: l.head, tail: ysT })
                : ysT,
            })),
            c,
          );
        }),
        ctx,
      );
    };
    return go(force(xsT, ctx));
  });

  const semigroupImpl = (a: Value, b: Value, ctx: EvalCtx): Value => {
    if (a.tag === 'mempty-poly') return b;
    if (b.tag === 'mempty-poly') return a;
    if (a.tag === 'string' && b.tag === 'string') return { tag: 'string', value: a.value + b.value };
    if ((a.tag === 'nil' || a.tag === 'cons' || a.tag === 'string') && (b.tag === 'nil' || b.tag === 'cons' || b.tag === 'string')) {
      return appendLists(a, valThunk(b), ctx);
    }
    if (a.tag === 'maybe' && b.tag === 'maybe') {
      if (a.value === null) return b;
      if (b.value === null) return a;
      return { tag: 'maybe', value: mkThunk(() => semigroupImpl(force(a.value!, ctx), force(b.value!, ctx), ctx)) };
    }
    if (a.tag === 'ordering' && b.tag === 'ordering') {
      return a.value === 'EQ' ? b : a;
    }
    throw new Error(`类型错误：(<>) 不支持 ${a.tag} 与 ${b.tag}`);
  };
  regFn('<>', 2, ([aT, bT], ctx) => semigroupImpl(force(aT, ctx), force(bT, ctx), ctx));
  regFn('mappend', 2, ([aT, bT], ctx) => semigroupImpl(force(aT, ctx), force(bT, ctx), ctx));
  regFn('mconcat', 1, ([xsT], ctx) => {
    const { items } = listToArray(force(xsT, ctx), ctx, MAX_EVAL_STEPS);
    let acc: Value = { tag: 'mempty-poly' };
    for (const it of items) acc = semigroupImpl(acc, it, ctx);
    return acc;
  });

  // Maybe & Either helpers
  regFn('maybe', 3, ([defT, fT, mT], ctx) => {
    const m = force(mT, ctx);
    if (m.tag !== 'maybe') throw new Error('maybe 期望 Maybe 值');
    return m.value === null ? force(defT, ctx) : applyFn(force(fT, ctx), m.value, ctx);
  });
  regFn('fromMaybe', 2, ([defT, mT], ctx) => {
    const m = force(mT, ctx);
    if (m.tag !== 'maybe') throw new Error('fromMaybe 期望 Maybe 值');
    return m.value === null ? force(defT, ctx) : force(m.value, ctx);
  });
  regFn('isJust', 1, ([mT], ctx) => {
    const m = force(mT, ctx);
    return { tag: 'bool', value: m.tag === 'maybe' && m.value !== null };
  });
  regFn('isNothing', 1, ([mT], ctx) => {
    const m = force(mT, ctx);
    return { tag: 'bool', value: m.tag === 'maybe' && m.value === null };
  });
  regFn('either', 3, ([flT, frT, eT], ctx) => {
    const e = force(eT, ctx);
    if (e.tag !== 'either') throw new Error('either 期望 Either 值');
    return applyFn(force(e.isRight ? frT : flT, ctx), e.value, ctx);
  });
  regFn('isLeft', 1, ([eT], ctx) => {
    const e = force(eT, ctx);
    return { tag: 'bool', value: e.tag === 'either' && !e.isRight };
  });
  regFn('isRight', 1, ([eT], ctx) => {
    const e = force(eT, ctx);
    return { tag: 'bool', value: e.tag === 'either' && e.isRight };
  });

  return env;
}

function evalExpr(expr: Expr, env: Env, ctx: EvalCtx): Value {
  tick(ctx);
  ctx.depth++;
  if (ctx.depth > MAX_RECURSION_DEPTH) {
    ctx.depth--;
    throw new Error('递归深度超出上限（可能存在无限递归，请检查递归终止条件）');
  }
  try {
    return evalExprInner(expr, env, ctx);
  } finally {
    ctx.depth--;
  }
}

function evalExprInner(expr: Expr, env: Env, ctx: EvalCtx): Value {
  switch (expr.tag) {
    case 'int':
      return { tag: 'int', value: expr.value };
    case 'float':
      return { tag: 'float', value: expr.value };
    case 'bool':
      return { tag: 'bool', value: expr.value };
    case 'char':
      return { tag: 'char', value: expr.value };
    case 'string':
      return { tag: 'string', value: expr.value };
    case 'unit':
      return { tag: 'unit' };
    case 'var':
    case 'con': {
      const t = env.get(expr.name);
      if (!t) throw new Error(`未定义的变量或构造子：‘${expr.name}’`);
      return force(t, ctx);
    }
    case 'opref': {
      const t = env.get(expr.op);
      if (!t) throw new Error(`未定义的操作符：(${expr.op})`);
      return force(t, ctx);
    }
    case 'neg': {
      const v = numVal(evalExpr(expr.expr, env, ctx));
      return mkNum(-v.n, v.isFloat);
    }
    case 'app': {
      const fnVal = evalExpr(expr.fn, env, ctx);
      const argThunk = mkThunk(() => evalExpr(expr.arg, env, ctx));
      return applyFn(fnVal, argThunk, ctx);
    }
    case 'binop': {
      const opThunk = env.get(expr.op);
      if (!opThunk) throw new Error(`未定义的中缀操作符：‘${expr.op}’`);
      const opFn = force(opThunk, ctx);
      const lThunk = mkThunk(() => evalExpr(expr.left, env, ctx));
      const rThunk = mkThunk(() => evalExpr(expr.right, env, ctx));
      return applyFn(applyFn(opFn, lThunk, ctx), rThunk, ctx);
    }
    case 'secleft': {
      const opThunk = env.get(expr.op);
      if (!opThunk) throw new Error(`未定义的操作符：(${expr.op})`);
      const lThunk = mkThunk(() => evalExpr(expr.left, env, ctx));
      return curried(1, `(${expr.op})`, ([x], c) => applyFn(applyFn(force(opThunk, c), lThunk, c), x, c));
    }
    case 'secright': {
      const opThunk = env.get(expr.op);
      if (!opThunk) throw new Error(`未定义的操作符：(${expr.op})`);
      const rThunk = mkThunk(() => evalExpr(expr.right, env, ctx));
      return curried(1, `(${expr.op})`, ([x], c) => applyFn(applyFn(force(opThunk, c), x, c), rThunk, c));
    }
    case 'lam': {
      return buildLambda(expr.params, expr.body, env);
    }
    case 'let': {
      // Recursive lazy let-bindings (supports multi-clause functions, guards, where, and tuple/pattern destructuring)
      const localEnv = bindLetBindings(expr.bindings, env, ctx);
      return evalExpr(expr.body, localEnv, ctx);
    }
    case 'if': {
      const cond = evalExpr(expr.cond, env, ctx);
      if (cond.tag !== 'bool') throw new Error('if 条件表达式必须求值为 Bool');
      return evalExpr(cond.value ? expr.thenE : expr.elseE, env, ctx);
    }
    case 'case': {
      const scrutThunk = mkThunk(() => evalExpr(expr.scrut, env, ctx));
      for (const alt of expr.alts) {
        const altEnv: Env = new Map(env);
        if (matchPattern(alt.pat, scrutThunk, altEnv, ctx)) {
          return evalExpr(alt.body, altEnv, ctx);
        }
      }
      throw new Error('*** Exception: Non-exhaustive patterns in case');
    }
    case 'list': {
      return arrayToList(expr.items.map((item) => mkThunk(() => evalExpr(item, env, ctx))));
    }
    case 'range': {
      const s = evalExpr(expr.start, env, ctx);
      const sec = expr.second ? evalExpr(expr.second, env, ctx) : undefined;
      const e = expr.end ? evalExpr(expr.end, env, ctx) : undefined;
      return evalRange(s, sec, e, ctx);
    }
    case 'comp': {
      return evalComp(expr.expr, expr.quals, 0, env, ctx);
    }
    case 'tuple': {
      return { tag: 'tuple', items: expr.items.map((it) => mkThunk(() => evalExpr(it, env, ctx))) };
    }
    case 'typeann': {
      const val = evalExpr(expr.expr, env, ctx);
      const t = expr.typeStr.trim();
      if (val.tag === 'int' && (t === 'Double' || t === 'Float')) {
        return { tag: 'float', value: val.value };
      }
      if (val.tag === 'float' && (t === 'Int' || t === 'Integer')) {
        return { tag: 'int', value: Math.trunc(val.value) };
      }
      // Resolve polymorphic `pure` / `return` based on explicit type annotation like `pure 5 :: Maybe Int` or `pure 5 :: [Int]`
      if (val.tag === 'pure-poly') {
        if (t.startsWith('Maybe')) return { tag: 'maybe', value: val.value };
        if (t.startsWith('[')) return { tag: 'cons', head: val.value, tail: valThunk({ tag: 'nil' }) };
        if (t.startsWith('Either')) return { tag: 'either', isRight: true, value: val.value };
      }
      if (val.tag === 'mempty-poly') {
        if (t === 'String') return { tag: 'string', value: '' };
        if (t.startsWith('[')) return { tag: 'nil' };
        if (t.startsWith('Maybe')) return { tag: 'maybe', value: null };
        if (t === 'Ordering') return { tag: 'ordering', value: 'EQ' };
      }
      return val;
    }
  }
}

function evalGuardedRhs(guards: GuardedRhs[], env: Env, ctx: EvalCtx): Value | null {
  for (const g of guards) {
    if (!g.guard) {
      return evalExpr(g.body, env, ctx);
    }
    const condVal = evalExpr(g.guard, env, ctx);
    if (condVal.tag !== 'bool') {
      throw new Error('守卫条件 (Guard) 必须求值为 Bool');
    }
    if (condVal.value) {
      return evalExpr(g.body, env, ctx);
    }
  }
  return null;
}

function evalFunClauses(name: string, clauses: BindingClause[], closureEnv: Env, ctx: EvalCtx): Value {
  if (clauses.length === 1 && clauses[0].params.length === 0) {
    const clause = clauses[0];
    const clauseEnv = clause.whereBindings
      ? bindLetBindings(clause.whereBindings, closureEnv, ctx)
      : closureEnv;
    const res = evalGuardedRhs(clause.guards, clauseEnv, ctx);
    if (res !== null) return res;
    throw new Error(`*** Exception: Non-exhaustive guards in ${name}`);
  }

  const arity = Math.min(...clauses.map((c) => c.params.length));
  if (arity === 0) {
    for (const clause of clauses) {
      if (clause.params.length === 0) {
        const clauseEnv = clause.whereBindings
          ? bindLetBindings(clause.whereBindings, closureEnv, ctx)
          : closureEnv;
        const res = evalGuardedRhs(clause.guards, clauseEnv, ctx);
        if (res !== null) return res;
      }
    }
    throw new Error(`*** Exception: Non-exhaustive patterns in ${name}`);
  }

  return curried(arity, name, (args, callCtx) => {
    for (const clause of clauses) {
      const clauseEnv: Env = new Map(closureEnv);
      let matched = true;
      for (let i = 0; i < Math.min(clause.params.length, args.length); i++) {
        if (!matchPattern(clause.params[i], args[i], clauseEnv, callCtx)) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      const withWhere = clause.whereBindings
        ? bindLetBindings(clause.whereBindings, clauseEnv, callCtx)
        : clauseEnv;

      if (clause.params.length > args.length) {
        const remParams = clause.params.slice(args.length);
        return buildLambdaGuarded(name, remParams, clause.guards, withWhere);
      }

      const res = evalGuardedRhs(clause.guards, withWhere, callCtx);
      if (res !== null) return res;
    }
    throw new Error(`*** Exception: Non-exhaustive patterns in function ${name}`);
  });
}

function buildLambdaGuarded(name: string, params: Pattern[], guards: GuardedRhs[], closureEnv: Env): Value {
  const [first, ...rest] = params;
  return {
    tag: 'fn',
    name,
    apply(arg: Thunk, ctx: EvalCtx): Value {
      const nextEnv: Env = new Map(closureEnv);
      if (!matchPattern(first, arg, nextEnv, ctx)) {
        throw new Error(`*** Exception: Non-exhaustive patterns in function ${name}`);
      }
      if (rest.length === 0) {
        const res = evalGuardedRhs(guards, nextEnv, ctx);
        if (res === null) throw new Error(`*** Exception: Non-exhaustive guards in function ${name}`);
        return res;
      }
      return buildLambdaGuarded(name, rest, guards, nextEnv);
    },
  };
}

function bindLetBindings(bindings: Binding[], parentEnv: Env, ctx: EvalCtx, mutateTarget?: Env): Env {
  const localEnv: Env = mutateTarget ?? new Map(parentEnv);
  for (const b of bindings) {
    if (b.kind === 'fun') {
      localEnv.set(
        b.name,
        mkThunk(() => evalFunClauses(b.name, b.clauses, localEnv, ctx)),
      );
    } else {
      const rhsThunk = mkThunk(() => {
        const rhsEnv = b.whereBindings
          ? bindLetBindings(b.whereBindings, localEnv, ctx)
          : localEnv;
        return evalExpr(b.value, rhsEnv, ctx);
      });
      let matchedEnv: Env | null = null;
      const ensureMatched = (evalCtx: EvalCtx): Env => {
        if (!matchedEnv) {
          const tmp: Env = new Map();
          if (!matchPattern(b.pat, rhsThunk, tmp, evalCtx)) {
            throw new Error('*** Exception: Irrefutable pattern failed in let binding');
          }
          matchedEnv = tmp;
        }
        return matchedEnv;
      };
      for (const varName of collectPatternVars(b.pat)) {
        localEnv.set(
          varName,
          mkThunk(() => {
            const m = ensureMatched(ctx);
            return force(m.get(varName)!, ctx);
          }),
        );
      }
    }
  }
  return localEnv;
}

function buildLambda(params: Pattern[], body: Expr, closureEnv: Env): Value {
  const [first, ...rest] = params;
  return {
    tag: 'fn',
    apply(arg: Thunk, ctx: EvalCtx): Value {
      const nextEnv: Env = new Map(closureEnv);
      if (!matchPattern(first, arg, nextEnv, ctx)) {
        throw new Error('*** Exception: Non-exhaustive patterns in lambda');
      }
      if (rest.length === 0) {
        return evalExpr(body, nextEnv, ctx);
      }
      return buildLambda(rest, body, nextEnv);
    },
  };
}

function evalComp(body: Expr, quals: CompQual[], qIdx: number, env: Env, ctx: EvalCtx): Value {
  if (qIdx >= quals.length) {
    return { tag: 'cons', head: mkThunk(() => evalExpr(body, env, ctx)), tail: valThunk({ tag: 'nil' }) };
  }
  const q = quals[qIdx];
  if (q.tag === 'guard') {
    const cond = evalExpr(q.expr, env, ctx);
    if (cond.tag !== 'bool') throw new Error('列表推导守卫条件必须为 Bool');
    return cond.value ? evalComp(body, quals, qIdx + 1, env, ctx) : { tag: 'nil' };
  }
  if (q.tag === 'let') {
    const nextEnv = bindLetBindings(q.bindings, env, ctx);
    return evalComp(body, quals, qIdx + 1, nextEnv, ctx);
  }
  // Generator: pat <- listExpr (lazy!)
  const source = evalExpr(q.expr, env, ctx);
  const expandGen = (curList: Value): Value => {
    let cur = asList(curList, ctx);
    while (cur.tag === 'cons') {
      const nextEnv: Env = new Map(env);
      const tailThunk = cur.tail;
      if (matchPattern(q.pat, cur.head, nextEnv, ctx)) {
        const inner = evalComp(body, quals, qIdx + 1, nextEnv, ctx);
        return appendLists(inner, mkThunk(() => expandGen(force(tailThunk, ctx))), ctx);
      }
      cur = asList(force(tailThunk, ctx), ctx);
    }
    return { tag: 'nil' };
  };
  return expandGen(source);
}

function showValue(val: Value, ctx: EvalCtx, parensNeeded = false): string {
  switch (val.tag) {
    case 'int':
      return val.value < 0 && parensNeeded ? `(${val.value})` : String(val.value);
    case 'float': {
      const s = Number.isInteger(val.value) ? `${val.value}.0` : String(val.value);
      return val.value < 0 && parensNeeded ? `(${s})` : s;
    }
    case 'bool':
      return val.value ? 'True' : 'False';
    case 'char':
      return `'${val.value}'`;
    case 'string':
      return JSON.stringify(val.value);
    case 'unit':
      return '()';
    case 'ordering':
      return val.value;
    case 'adt': {
      if (val.args.length === 0) return val.name;
      const parts = val.args.map((a) => showValue(force(a, ctx), ctx, true));
      const text = `${val.name} ${parts.join(' ')}`;
      return parensNeeded ? `(${text})` : text;
    }
    case 'nil':
      return '[]';
    case 'cons': {
      const { items, truncated } = listToArray(val, ctx, MAX_PRINT_LIST_ITEMS);
      // Print [Char] as String literal if finite & all chars
      if (!truncated && items.length > 0 && items.every((i) => i.tag === 'char')) {
        return JSON.stringify(items.map((i) => (i as { tag: 'char'; value: string }).value).join(''));
      }
      const rendered = items.map((i) => showValue(i, ctx, false)).join(',');
      return truncated
        ? `[${rendered}, ... (已截断无限流，请使用 take n 查看前缀)]`
        : `[${rendered}]`;
    }
    case 'tuple': {
      const parts = val.items.map((t) => showValue(force(t, ctx), ctx, false));
      return `(${parts.join(',')})`;
    }
    case 'maybe': {
      if (val.value === null) return 'Nothing';
      const inner = showValue(force(val.value, ctx), ctx, true);
      const text = `Just ${inner}`;
      return parensNeeded ? `(${text})` : text;
    }
    case 'either': {
      const inner = showValue(force(val.value, ctx), ctx, true);
      const text = `${val.isRight ? 'Right' : 'Left'} ${inner}`;
      return parensNeeded ? `(${text})` : text;
    }
    case 'pure-poly':
      return `pure ${showValue(force(val.value, ctx), ctx, true)}  -- 提示：添加上下文（如 :: Maybe Int 或 >>=）以具化容器类型`;
    case 'mempty-poly':
      return 'mempty  -- 提示：添加类型标注（如 :: String 或 :: [Int]）以具化幺半群单位元';
    case 'io':
      return val.output || '()';
    case 'fn':
      return `<function${val.name ? ` ${val.name}` : ''}>  -- 提示：函数值无法直接 Show，可使用 :t 查看类型签名`;
  }
}

// ---------------- Hindley-Milner Type Inference (Algorithm W) ----------------

type HMType =
  | { tag: 'tvar'; id: number }
  | { tag: 'tcon'; name: string }
  | { tag: 'tapp'; fn: HMType; arg: HMType };

interface Constraint {
  cls: string;
  type: HMType;
}

interface Scheme {
  vars: number[];
  constraints: Constraint[];
  type: HMType;
}

const tCon = (name: string): HMType => ({ tag: 'tcon', name });
const tApp = (fn: HMType, arg: HMType): HMType => ({ tag: 'tapp', fn, arg });
const tArrow = (a: HMType, b: HMType): HMType => tApp(tApp(tCon('(->)'), a), b);
const tList = (a: HMType): HMType => tApp(tCon('[]'), a);
const tMaybe = (a: HMType): HMType => tApp(tCon('Maybe'), a);
const tEither = (a: HMType, b: HMType): HMType => tApp(tApp(tCon('Either'), a), b);
const tTuple = (items: HMType[]): HMType => {
  let acc: HMType = tCon(`(${','.repeat(items.length - 1)})`);
  for (const it of items) acc = tApp(acc, it);
  return acc;
};

type Subst = Map<number, HMType>;

function applySubst(s: Subst, t: HMType): HMType {
  switch (t.tag) {
    case 'tvar': {
      const bound = s.get(t.id);
      return bound ? applySubst(s, bound) : t;
    }
    case 'tcon':
      return t;
    case 'tapp':
      return tApp(applySubst(s, t.fn), applySubst(s, t.arg));
  }
}

function applySubstConstraints(s: Subst, cs: Constraint[]): Constraint[] {
  return cs.map((c) => ({ cls: c.cls, type: applySubst(s, c.type) }));
}

function composeSubst(s1: Subst, s2: Subst): Subst {
  const res: Subst = new Map();
  for (const [k, v] of s2) res.set(k, applySubst(s1, v));
  for (const [k, v] of s1) res.set(k, v);
  return res;
}

function ftvType(t: HMType, out = new Set<number>()): Set<number> {
  if (t.tag === 'tvar') out.add(t.id);
  else if (t.tag === 'tapp') {
    ftvType(t.fn, out);
    ftvType(t.arg, out);
  }
  return out;
}

function occursIn(id: number, t: HMType): boolean {
  return ftvType(t).has(id);
}

function unify(t1: HMType, t2: HMType): Subst {
  if (t1.tag === 'tvar') {
    if (t2.tag === 'tvar' && t1.id === t2.id) return new Map();
    if (occursIn(t1.id, t2)) throw new Error('类型错误：构造了无限递归类型 (Occurs check failed)');
    return new Map([[t1.id, t2]]);
  }
  if (t2.tag === 'tvar') {
    if (occursIn(t2.id, t1)) throw new Error('类型错误：构造了无限递归类型 (Occurs check failed)');
    return new Map([[t2.id, t1]]);
  }
  // Treat String and [Char] as identical in Haskell!
  if (t1.tag === 'tcon' && t1.name === 'String') {
    return unify(tList(tCon('Char')), t2);
  }
  if (t2.tag === 'tcon' && t2.name === 'String') {
    return unify(t1, tList(tCon('Char')));
  }
  if (t1.tag === 'tcon' && t2.tag === 'tcon') {
    if (t1.name === t2.name) return new Map();
    throw new Error(`类型不匹配：无法将 ‘${t1.name}’ 与 ‘${t2.name}’ 统一 (Couldn't match expected type ‘${t1.name}’ with actual type ‘${t2.name}’)`);
  }
  if (t1.tag === 'tapp' && t2.tag === 'tapp') {
    const s1 = unify(t1.fn, t2.fn);
    const s2 = unify(applySubst(s1, t1.arg), applySubst(s1, t2.arg));
    return composeSubst(s2, s1);
  }
  throw new Error(`类型不匹配：无法将 ‘${formatHMType(t1, new Map())}’ 与 ‘${formatHMType(t2, new Map())}’ 统一`);
}

class TypeInferencer {
  private nextId = 1;
  private constraints: Constraint[] = [];
  private env: Map<string, Scheme> = new Map();

  constructor() {
    this.initPreludeSchemes();
  }

  private fresh(): HMType {
    return { tag: 'tvar', id: this.nextId++ };
  }

  private mkScheme(
    builder: (v: () => HMType, c: (cls: string, t: HMType) => void) => HMType,
  ): Scheme {
    const startId = this.nextId;
    const cs: Constraint[] = [];
    const type = builder(
      () => this.fresh(),
      (cls, t) => cs.push({ cls, type: t }),
    );
    const vars: number[] = [];
    for (let id = startId; id < this.nextId; id++) vars.push(id);
    return { vars, constraints: cs, type };
  }

  private initPreludeSchemes(): void {
    const set = (
      name: string,
      builder: (v: () => HMType, c: (cls: string, t: HMType) => void) => HMType,
    ) => {
      this.env.set(name, this.mkScheme(builder));
    };

    const INT = tCon('Int');
    const FLOAT = tCon('Double');
    const BOOL = tCon('Bool');
    const CHAR = tCon('Char');
    const STR = tList(CHAR);
    const ORD = tCon('Ordering');
    const UNIT = tCon('()');

    set('True', () => BOOL);
    set('False', () => BOOL);
    set('otherwise', () => BOOL);
    set('LT', () => ORD);
    set('EQ', () => ORD);
    set('GT', () => ORD);
    set('Nothing', (v) => tMaybe(v()));
    set('Just', (v) => {
      const a = v();
      return tArrow(a, tMaybe(a));
    });
    set('Left', (v) => {
      const a = v();
      const b = v();
      return tArrow(a, tEither(a, b));
    });
    set('Right', (v) => {
      const a = v();
      const b = v();
      return tArrow(b, tEither(a, b));
    });

    // Combinators
    set('id', (v) => {
      const a = v();
      return tArrow(a, a);
    });
    set('const', (v) => {
      const a = v();
      const b = v();
      return tArrow(a, tArrow(b, a));
    });
    set('flip', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(a, tArrow(b, c)), tArrow(b, tArrow(a, c)));
    });
    set('.', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(b, c), tArrow(tArrow(a, b), tArrow(a, c)));
    });
    set('$', (v) => {
      const a = v();
      const b = v();
      return tArrow(tArrow(a, b), tArrow(a, b));
    });
    set('fst', (v) => {
      const a = v();
      const b = v();
      return tArrow(tTuple([a, b]), a);
    });
    set('snd', (v) => {
      const a = v();
      const b = v();
      return tArrow(tTuple([a, b]), b);
    });

    // Arithmetic
    for (const op of ['+', '-', '*', 'subtract']) {
      set(op, (v, c) => {
        const a = v();
        c('Num', a);
        return tArrow(a, tArrow(a, a));
      });
    }
    set('/', (v, c) => {
      const a = v();
      c('Fractional', a);
      return tArrow(a, tArrow(a, a));
    });
    set('^', (v, c) => {
      const a = v();
      const b = v();
      c('Num', a);
      c('Integral', b);
      return tArrow(a, tArrow(b, a));
    });
    set('**', (v, c) => {
      const a = v();
      c('Floating', a);
      return tArrow(a, tArrow(a, a));
    });
    for (const op of ['div', 'mod', 'quot', 'rem', 'gcd', 'lcm']) {
      set(op, (v, c) => {
        const a = v();
        c('Integral', a);
        return tArrow(a, tArrow(a, a));
      });
    }
    for (const op of ['abs', 'negate', 'signum']) {
      set(op, (v, c) => {
        const a = v();
        c('Num', a);
        return tArrow(a, a);
      });
    }
    for (const op of ['even', 'odd']) {
      set(op, (v, c) => {
        const a = v();
        c('Integral', a);
        return tArrow(a, BOOL);
      });
    }
    set('sqrt', () => tArrow(FLOAT, FLOAT));
    set('log', () => tArrow(FLOAT, FLOAT));
    set('pi', () => FLOAT);
    set('succ', (v, c) => {
      const a = v();
      c('Enum', a);
      return tArrow(a, a);
    });
    set('pred', (v, c) => {
      const a = v();
      c('Enum', a);
      return tArrow(a, a);
    });

    // Eq / Ord / Logic
    for (const op of ['==', '/=']) {
      set(op, (v, c) => {
        const a = v();
        c('Eq', a);
        return tArrow(a, tArrow(a, BOOL));
      });
    }
    for (const op of ['<', '<=', '>', '>=']) {
      set(op, (v, c) => {
        const a = v();
        c('Ord', a);
        return tArrow(a, tArrow(a, BOOL));
      });
    }
    for (const op of ['max', 'min']) {
      set(op, (v, c) => {
        const a = v();
        c('Ord', a);
        return tArrow(a, tArrow(a, a));
      });
    }
    set('compare', (v, c) => {
      const a = v();
      c('Ord', a);
      return tArrow(a, tArrow(a, ORD));
    });
    set('&&', () => tArrow(BOOL, tArrow(BOOL, BOOL)));
    set('||', () => tArrow(BOOL, tArrow(BOOL, BOOL)));
    set('not', () => tArrow(BOOL, BOOL));

    // Lists & Foldable
    set(':', (v) => {
      const a = v();
      return tArrow(a, tArrow(tList(a), tList(a)));
    });
    set('++', (v) => {
      const a = v();
      return tArrow(tList(a), tArrow(tList(a), tList(a)));
    });
    set('!!', (v) => {
      const a = v();
      return tArrow(tList(a), tArrow(INT, a));
    });
    set('map', (v) => {
      const a = v();
      const b = v();
      return tArrow(tArrow(a, b), tArrow(tList(a), tList(b)));
    });
    set('filter', (v) => {
      const a = v();
      return tArrow(tArrow(a, BOOL), tArrow(tList(a), tList(a)));
    });
    set('foldr', (v, c) => {
      const t = v();
      const a = v();
      const b = v();
      c('Foldable', t);
      return tArrow(tArrow(a, tArrow(b, b)), tArrow(b, tArrow(tApp(t, a), b)));
    });
    set('foldl', (v, c) => {
      const t = v();
      const b = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tArrow(b, tArrow(a, b)), tArrow(b, tArrow(tApp(t, a), b)));
    });
    set("foldl'", (v, c) => {
      const t = v();
      const b = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tArrow(b, tArrow(a, b)), tArrow(b, tArrow(tApp(t, a), b)));
    });
    set('foldl1', (v, c) => {
      const t = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tArrow(a, tArrow(a, a)), tArrow(tApp(t, a), a));
    });
    set('foldr1', (v, c) => {
      const t = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tArrow(a, tArrow(a, a)), tArrow(tApp(t, a), a));
    });
    set('scanl', (v) => {
      const b = v();
      const a = v();
      return tArrow(tArrow(b, tArrow(a, b)), tArrow(b, tArrow(tList(a), tList(b))));
    });
    set('scanr', (v) => {
      const a = v();
      const b = v();
      return tArrow(tArrow(a, tArrow(b, b)), tArrow(b, tArrow(tList(a), tList(b))));
    });
    set('zip', (v) => {
      const a = v();
      const b = v();
      return tArrow(tList(a), tArrow(tList(b), tList(tTuple([a, b]))));
    });
    set('zipWith', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(a, tArrow(b, c)), tArrow(tList(a), tArrow(tList(b), tList(c))));
    });
    for (const op of ['take', 'drop']) {
      set(op, (v) => {
        const a = v();
        return tArrow(INT, tArrow(tList(a), tList(a)));
      });
    }
    for (const op of ['takeWhile', 'dropWhile']) {
      set(op, (v) => {
        const a = v();
        return tArrow(tArrow(a, BOOL), tArrow(tList(a), tList(a)));
      });
    }
    for (const op of ['head', 'last']) {
      set(op, (v) => {
        const a = v();
        return tArrow(tList(a), a);
      });
    }
    for (const op of ['tail', 'init', 'reverse']) {
      set(op, (v) => {
        const a = v();
        return tArrow(tList(a), tList(a));
      });
    }
    set('null', (v, c) => {
      const t = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tApp(t, a), BOOL);
    });
    set('length', (v, c) => {
      const t = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tApp(t, a), INT);
    });
    for (const op of ['sum', 'product']) {
      set(op, (v, c) => {
        const t = v();
        const a = v();
        c('Foldable', t);
        c('Num', a);
        return tArrow(tApp(t, a), a);
      });
    }
    for (const op of ['maximum', 'minimum']) {
      set(op, (v, c) => {
        const t = v();
        const a = v();
        c('Foldable', t);
        c('Ord', a);
        return tArrow(tApp(t, a), a);
      });
    }
    for (const op of ['elem', 'notElem']) {
      set(op, (v, c) => {
        const t = v();
        const a = v();
        c('Foldable', t);
        c('Eq', a);
        return tArrow(a, tArrow(tApp(t, a), BOOL));
      });
    }
    set('lookup', (v, c) => {
      const a = v();
      const b = v();
      c('Eq', a);
      return tArrow(a, tArrow(tList(tTuple([a, b])), tMaybe(b)));
    });
    set('concat', (v, c) => {
      const t = v();
      const a = v();
      c('Foldable', t);
      return tArrow(tApp(t, tList(a)), tList(a));
    });
    set('concatMap', (v, c) => {
      const t = v();
      const a = v();
      const b = v();
      c('Foldable', t);
      return tArrow(tArrow(a, tList(b)), tArrow(tApp(t, a), tList(b)));
    });
    set('iterate', (v) => {
      const a = v();
      return tArrow(tArrow(a, a), tArrow(a, tList(a)));
    });
    set('repeat', (v) => {
      const a = v();
      return tArrow(a, tList(a));
    });
    set('replicate', (v) => {
      const a = v();
      return tArrow(INT, tArrow(a, tList(a)));
    });
    set('cycle', (v) => {
      const a = v();
      return tArrow(tList(a), tList(a));
    });
    set('show', (v, c) => {
      const a = v();
      c('Show', a);
      return tArrow(a, STR);
    });
    set('read', (v, c) => {
      const a = v();
      c('Read', a);
      return tArrow(STR, a);
    });
    set('print', (v, c) => {
      const a = v();
      c('Show', a);
      return tArrow(a, tApp(tCon('IO'), UNIT));
    });
    set('putStrLn', () => tArrow(STR, tApp(tCon('IO'), UNIT)));
    set('words', () => tArrow(STR, tList(STR)));
    set('unwords', () => tArrow(tList(STR), STR));

    // Functor / Applicative / Monad / Semigroup / Monoid
    for (const op of ['fmap', '<$>']) {
      set(op, (v, c) => {
        const f = v();
        const a = v();
        const b = v();
        c('Functor', f);
        return tArrow(tArrow(a, b), tArrow(tApp(f, a), tApp(f, b)));
      });
    }
    set('pure', (v, c) => {
      const f = v();
      const a = v();
      c('Applicative', f);
      return tArrow(a, tApp(f, a));
    });
    set('<*>', (v, c) => {
      const f = v();
      const a = v();
      const b = v();
      c('Applicative', f);
      return tArrow(tApp(f, tArrow(a, b)), tArrow(tApp(f, a), tApp(f, b)));
    });
    set('liftA2', (v, c) => {
      const f = v();
      const a = v();
      const b = v();
      const r = v();
      c('Applicative', f);
      return tArrow(tArrow(a, tArrow(b, r)), tArrow(tApp(f, a), tArrow(tApp(f, b), tApp(f, r))));
    });
    set('return', (v, c) => {
      const m = v();
      const a = v();
      c('Monad', m);
      return tArrow(a, tApp(m, a));
    });
    set('>>=', (v, c) => {
      const m = v();
      const a = v();
      const b = v();
      c('Monad', m);
      return tArrow(tApp(m, a), tArrow(tArrow(a, tApp(m, b)), tApp(m, b)));
    });
    set('=<<', (v, c) => {
      const m = v();
      const a = v();
      const b = v();
      c('Monad', m);
      return tArrow(tArrow(a, tApp(m, b)), tArrow(tApp(m, a), tApp(m, b)));
    });
    set('>>', (v, c) => {
      const m = v();
      const a = v();
      const b = v();
      c('Monad', m);
      return tArrow(tApp(m, a), tArrow(tApp(m, b), tApp(m, b)));
    });
    set('>=>', (v, c) => {
      const m = v();
      const a = v();
      const b = v();
      const r = v();
      c('Monad', m);
      return tArrow(tArrow(a, tApp(m, b)), tArrow(tArrow(b, tApp(m, r)), tArrow(a, tApp(m, r))));
    });
    set('<=<', (v, c) => {
      const m = v();
      const a = v();
      const b = v();
      const r = v();
      c('Monad', m);
      return tArrow(tArrow(b, tApp(m, r)), tArrow(tArrow(a, tApp(m, b)), tArrow(a, tApp(m, r))));
    });
    set('join', (v, c) => {
      const m = v();
      const a = v();
      c('Monad', m);
      return tArrow(tApp(m, tApp(m, a)), tApp(m, a));
    });
    set('foldM', (v, c) => {
      const t = v();
      const m = v();
      const b = v();
      const a = v();
      c('Foldable', t);
      c('Monad', m);
      return tArrow(tArrow(b, tArrow(a, tApp(m, b))), tArrow(b, tArrow(tApp(t, a), tApp(m, b))));
    });
    set('filterM', (v, c) => {
      const m = v();
      const a = v();
      c('Applicative', m);
      return tArrow(tArrow(a, tApp(m, BOOL)), tArrow(tList(a), tApp(m, tList(a))));
    });
    set('<>', (v, c) => {
      const a = v();
      c('Semigroup', a);
      return tArrow(a, tArrow(a, a));
    });
    set('mempty', (v, c) => {
      const a = v();
      c('Monoid', a);
      return a;
    });
    set('mappend', (v, c) => {
      const a = v();
      c('Monoid', a);
      return tArrow(a, tArrow(a, a));
    });
    set('mconcat', (v, c) => {
      const a = v();
      c('Monoid', a);
      return tArrow(tList(a), a);
    });
    set('maybe', (v) => {
      const b = v();
      const a = v();
      return tArrow(b, tArrow(tArrow(a, b), tArrow(tMaybe(a), b)));
    });
    set('fromMaybe', (v) => {
      const a = v();
      return tArrow(a, tArrow(tMaybe(a), a));
    });
    set('either', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(a, c), tArrow(tArrow(b, c), tArrow(tEither(a, b), c)));
    });
    set('isJust', (v) => tArrow(tMaybe(v()), BOOL));
    set('isNothing', (v) => tArrow(tMaybe(v()), BOOL));
    set('isLeft', (v) => tArrow(tEither(v(), v()), BOOL));
    set('isRight', (v) => tArrow(tEither(v(), v()), BOOL));

    // Additional Prelude & Data.List / Data.Char / Control.Applicative schemes
    set('curry', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(tTuple([a, b]), c), tArrow(a, tArrow(b, c)));
    });
    set('uncurry', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tArrow(a, tArrow(b, c)), tArrow(tTuple([a, b]), c));
    });
    set('error', (v) => tArrow(STR, v()));
    set('undefined', (v) => v());
    set('fromIntegral', (v, c) => {
      const a = v();
      const b = v();
      c('Integral', a);
      c('Num', b);
      return tArrow(a, b);
    });
    set('recip', (v, c) => {
      const a = v();
      c('Fractional', a);
      return tArrow(a, a);
    });
    for (const op of ['ceiling', 'floor', 'round', 'truncate']) {
      set(op, (v, c) => {
        const a = v();
        const b = v();
        c('RealFrac', a);
        c('Integral', b);
        return tArrow(a, b);
      });
    }
    set('group', (v, c) => {
      const a = v();
      c('Eq', a);
      return tArrow(tList(a), tList(tList(a)));
    });
    set('partition', (v) => {
      const a = v();
      return tArrow(tArrow(a, BOOL), tArrow(tList(a), tTuple([tList(a), tList(a)])));
    });
    set('sort', (v, c) => {
      const a = v();
      c('Ord', a);
      return tArrow(tList(a), tList(a));
    });
    set('nub', (v, c) => {
      const a = v();
      c('Eq', a);
      return tArrow(tList(a), tList(a));
    });
    set('toUpper', () => tArrow(CHAR, CHAR));
    set('toLower', () => tArrow(CHAR, CHAR));
    set('ord', () => tArrow(CHAR, INT));
    set('chr', () => tArrow(INT, CHAR));
    set('lines', () => tArrow(STR, tList(STR)));
    set('unlines', () => tArrow(tList(STR), STR));
    set('zip3', (v) => {
      const a = v();
      const b = v();
      const c = v();
      return tArrow(tList(a), tArrow(tList(b), tArrow(tList(c), tList(tTuple([a, b, c])))));
    });
    set('unzip', (v) => {
      const a = v();
      const b = v();
      return tArrow(tList(tTuple([a, b])), tTuple([tList(a), tList(b)]));
    });
    set('splitAt', (v) => {
      const a = v();
      return tArrow(INT, tArrow(tList(a), tTuple([tList(a), tList(a)])));
    });
    for (const op of ['span', 'break']) {
      set(op, (v) => {
        const a = v();
        return tArrow(tArrow(a, BOOL), tArrow(tList(a), tTuple([tList(a), tList(a)])));
      });
    }
    for (const op of ['and', 'or']) {
      set(op, (v, c) => {
        const t = v();
        c('Foldable', t);
        return tArrow(tApp(t, BOOL), BOOL);
      });
    }
    for (const op of ['any', 'all']) {
      set(op, (v, c) => {
        const t = v();
        const a = v();
        c('Foldable', t);
        return tArrow(tArrow(a, BOOL), tArrow(tApp(t, a), BOOL));
      });
    }
    set('intersperse', (v) => {
      const a = v();
      return tArrow(a, tArrow(tList(a), tList(a)));
    });
    set('intercalate', (v) => {
      const a = v();
      return tArrow(tList(a), tArrow(tList(tList(a)), tList(a)));
    });
    for (const op of ['scanl1', 'scanr1']) {
      set(op, (v) => {
        const a = v();
        return tArrow(tArrow(a, tArrow(a, a)), tArrow(tList(a), tList(a)));
      });
    }
    set('<$', (v, c) => {
      const f = v();
      const a = v();
      const b = v();
      c('Functor', f);
      return tArrow(a, tArrow(tApp(f, b), tApp(f, a)));
    });
    set('*>', (v, c) => {
      const f = v();
      const a = v();
      const b = v();
      c('Applicative', f);
      return tArrow(tApp(f, a), tArrow(tApp(f, b), tApp(f, b)));
    });
    set('<*', (v, c) => {
      const f = v();
      const a = v();
      const b = v();
      c('Applicative', f);
      return tArrow(tApp(f, a), tArrow(tApp(f, b), tApp(f, a)));
    });
    set('guard', (v, c) => {
      const f = v();
      c('Alternative', f);
      return tArrow(BOOL, tApp(f, UNIT));
    });
  }

  /** Register a user-defined ADT data constructor into the HM environment */
  registerDataCon(name: string, arity: number): void {
    this.env.set(
      name,
      this.mkScheme((v) => {
        const ret = tCon(name);
        const argTypes: HMType[] = [];
        for (let i = 0; i < arity; i++) argTypes.push(v());
        let acc: HMType = ret;
        for (let i = argTypes.length - 1; i >= 0; i--) {
          acc = tArrow(argTypes[i], acc);
        }
        return acc;
      }),
    );
  }

  /** Load preamble/session let-bindings into the HM environment (shadowing prior names) */
  loadBindings(bindings: Binding[]): void {
    const { localEnv, totalS } = this.inferBindings(bindings, this.env);
    this.env = applyEnvSubst(totalS, localEnv);
    this.constraints = applySubstConstraints(totalS, this.constraints);
  }

  private instantiate(scheme: Scheme): HMType {
    const subst: Subst = new Map();
    for (const v of scheme.vars) subst.set(v, this.fresh());
    for (const c of scheme.constraints) {
      this.constraints.push({ cls: c.cls, type: applySubst(subst, c.type) });
    }
    return applySubst(subst, scheme.type);
  }

  private bindPattern(pat: Pattern, localEnv: Map<string, Scheme>): HMType {
    switch (pat.tag) {
      case 'pwild':
        return this.fresh();
      case 'punit':
        return tCon('()');
      case 'pvar': {
        const tv = this.fresh();
        localEnv.set(pat.name, { vars: [], constraints: [], type: tv });
        return tv;
      }
      case 'pint': {
        const tv = this.fresh();
        this.constraints.push({ cls: 'Num', type: tv });
        return tv;
      }
      case 'pbool':
        return tCon('Bool');
      case 'pchar':
        return tCon('Char');
      case 'pstr':
        return tList(tCon('Char'));
      case 'pnil':
        return tList(this.fresh());
      case 'pcons': {
        const ht = this.bindPattern(pat.head, localEnv);
        const tt = this.bindPattern(pat.tail, localEnv);
        const s = unify(tList(ht), tt);
        return applySubst(s, tt);
      }
      case 'ptuple':
        return tTuple(pat.items.map((p) => this.bindPattern(p, localEnv)));
      case 'pcon': {
        if (pat.name === 'Nothing') return tMaybe(this.fresh());
        if (pat.name === 'Just' && pat.args.length === 1) return tMaybe(this.bindPattern(pat.args[0], localEnv));
        if (pat.name === 'Left' && pat.args.length === 1) return tEither(this.bindPattern(pat.args[0], localEnv), this.fresh());
        if (pat.name === 'Right' && pat.args.length === 1) return tEither(this.fresh(), this.bindPattern(pat.args[0], localEnv));
        return this.fresh();
      }
    }
  }

  infer(expr: Expr, env: Map<string, Scheme> = this.env): { subst: Subst; type: HMType } {
    switch (expr.tag) {
      case 'int': {
        const tv = this.fresh();
        this.constraints.push({ cls: 'Num', type: tv });
        return { subst: new Map(), type: tv };
      }
      case 'float': {
        const tv = this.fresh();
        this.constraints.push({ cls: 'Fractional', type: tv });
        return { subst: new Map(), type: tv };
      }
      case 'bool':
        return { subst: new Map(), type: tCon('Bool') };
      case 'char':
        return { subst: new Map(), type: tCon('Char') };
      case 'string':
        return { subst: new Map(), type: tList(tCon('Char')) };
      case 'unit':
        return { subst: new Map(), type: tCon('()') };
      case 'var':
      case 'con': {
        const sc = env.get(expr.name);
        if (!sc) throw new Error(`未定义的符号：‘${expr.name}’`);
        return { subst: new Map(), type: this.instantiate(sc) };
      }
      case 'opref': {
        const sc = env.get(expr.op);
        if (!sc) throw new Error(`未定义的操作符：(${expr.op})`);
        return { subst: new Map(), type: this.instantiate(sc) };
      }
      case 'neg': {
        const r = this.infer(expr.expr, env);
        this.constraints.push({ cls: 'Num', type: r.type });
        return r;
      }
      case 'app': {
        const r1 = this.infer(expr.fn, env);
        const r2 = this.infer(expr.arg, applyEnvSubst(r1.subst, env));
        const ret = this.fresh();
        const s3 = unify(applySubst(r2.subst, r1.type), tArrow(r2.type, ret));
        return {
          subst: composeSubst(s3, composeSubst(r2.subst, r1.subst)),
          type: applySubst(s3, ret),
        };
      }
      case 'binop': {
        return this.infer(
          { tag: 'app', fn: { tag: 'app', fn: { tag: 'opref', op: expr.op }, arg: expr.left }, arg: expr.right },
          env,
        );
      }
      case 'secleft': {
        return this.infer({ tag: 'app', fn: { tag: 'opref', op: expr.op }, arg: expr.left }, env);
      }
      case 'secright': {
        const xName = '__sec_x';
        return this.infer(
          {
            tag: 'lam',
            params: [{ tag: 'pvar', name: xName }],
            body: { tag: 'binop', op: expr.op, left: { tag: 'var', name: xName }, right: expr.right },
          },
          env,
        );
      }
      case 'lam': {
        const localEnv = new Map(env);
        const paramTypes = expr.params.map((p) => this.bindPattern(p, localEnv));
        const bodyRes = this.infer(expr.body, localEnv);
        let acc = bodyRes.type;
        for (let i = paramTypes.length - 1; i >= 0; i--) {
          acc = tArrow(applySubst(bodyRes.subst, paramTypes[i]), acc);
        }
        return { subst: bodyRes.subst, type: acc };
      }
      case 'let': {
        const { localEnv, totalS } = this.inferBindings(expr.bindings, env);
        const bodyR = this.infer(expr.body, applyEnvSubst(totalS, localEnv));
        return { subst: composeSubst(bodyR.subst, totalS), type: bodyR.type };
      }
      case 'if': {
        const rc = this.infer(expr.cond, env);
        const sc = unify(rc.type, tCon('Bool'));
        const s1 = composeSubst(sc, rc.subst);
        const rt = this.infer(expr.thenE, applyEnvSubst(s1, env));
        const s2 = composeSubst(rt.subst, s1);
        const re = this.infer(expr.elseE, applyEnvSubst(s2, env));
        const s3 = composeSubst(re.subst, s2);
        const su = unify(applySubst(s3, rt.type), re.type);
        const finalS = composeSubst(su, s3);
        return { subst: finalS, type: applySubst(finalS, re.type) };
      }
      case 'list': {
        const elemT = this.fresh();
        let totalS: Subst = new Map();
        for (const item of expr.items) {
          const r = this.infer(item, applyEnvSubst(totalS, env));
          const su = unify(applySubst(composeSubst(r.subst, totalS), elemT), r.type);
          totalS = composeSubst(su, composeSubst(r.subst, totalS));
        }
        return { subst: totalS, type: tList(applySubst(totalS, elemT)) };
      }
      case 'range': {
        const rs = this.infer(expr.start, env);
        let totalS = rs.subst;
        let elemT = rs.type;
        this.constraints.push({ cls: 'Enum', type: elemT });
        if (expr.second) {
          const r2 = this.infer(expr.second, applyEnvSubst(totalS, env));
          const su = unify(applySubst(r2.subst, elemT), r2.type);
          totalS = composeSubst(su, composeSubst(r2.subst, totalS));
          elemT = applySubst(totalS, elemT);
        }
        if (expr.end) {
          const r3 = this.infer(expr.end, applyEnvSubst(totalS, env));
          const su = unify(applySubst(r3.subst, elemT), r3.type);
          totalS = composeSubst(su, composeSubst(r3.subst, totalS));
          elemT = applySubst(totalS, elemT);
        }
        return { subst: totalS, type: tList(elemT) };
      }
      case 'comp': {
        const localEnv = new Map(env);
        let totalS: Subst = new Map();
        for (const q of expr.quals) {
          if (q.tag === 'gen') {
            const r = this.infer(q.expr, applyEnvSubst(totalS, localEnv));
            const patT = this.bindPattern(q.pat, localEnv);
            const su = unify(r.type, tList(patT));
            totalS = composeSubst(su, composeSubst(r.subst, totalS));
          } else if (q.tag === 'guard') {
            const r = this.infer(q.expr, applyEnvSubst(totalS, localEnv));
            const su = unify(r.type, tCon('Bool'));
            totalS = composeSubst(su, composeSubst(r.subst, totalS));
          } else {
            const br = this.inferBindings(q.bindings, applyEnvSubst(totalS, localEnv));
            for (const [k, v] of br.localEnv) localEnv.set(k, v);
            totalS = composeSubst(br.totalS, totalS);
          }
        }
        const rb = this.infer(expr.expr, applyEnvSubst(totalS, localEnv));
        return { subst: composeSubst(rb.subst, totalS), type: tList(rb.type) };
      }
      case 'tuple': {
        let totalS: Subst = new Map();
        const ts: HMType[] = [];
        for (const it of expr.items) {
          const r = this.infer(it, applyEnvSubst(totalS, env));
          totalS = composeSubst(r.subst, totalS);
          ts.push(r.type);
        }
        return { subst: totalS, type: tTuple(ts.map((t) => applySubst(totalS, t))) };
      }
      case 'case': {
        const rs = this.infer(expr.scrut, env);
        let totalS = rs.subst;
        const retT = this.fresh();
        for (const alt of expr.alts) {
          const localEnv = new Map(applyEnvSubst(totalS, env));
          const pt = this.bindPattern(alt.pat, localEnv);
          const sPat = unify(applySubst(totalS, rs.type), pt);
          totalS = composeSubst(sPat, totalS);
          const rb = this.infer(alt.body, applyEnvSubst(totalS, localEnv));
          const sRet = unify(applySubst(composeSubst(rb.subst, totalS), retT), rb.type);
          totalS = composeSubst(sRet, composeSubst(rb.subst, totalS));
        }
        return { subst: totalS, type: applySubst(totalS, retT) };
      }
      case 'typeann': {
        const r = this.infer(expr.expr, env);
        const ann = parseSimpleTypeText(expr.typeStr);
        if (ann) {
          const su = unify(r.type, ann);
          const fs = composeSubst(su, r.subst);
          return { subst: fs, type: applySubst(fs, ann) };
        }
        return r;
      }
    }
  }

  private inferBindings(
    bindings: Binding[],
    env: Map<string, Scheme>,
  ): { localEnv: Map<string, Scheme>; totalS: Subst } {
    const localEnv = new Map(env);
    let totalS: Subst = new Map();
    for (const b of bindings) {
      if (b.kind === 'fun') {
        const prevEnvForFtv = new Map(localEnv);
        prevEnvForFtv.delete(b.name);
        const placeholder = this.fresh();
        localEnv.set(b.name, { vars: [], constraints: [], type: placeholder });
        let fnType = placeholder;
        for (const clause of b.clauses) {
          const clauseEnv = new Map(applyEnvSubst(totalS, localEnv));
          const paramTypes = clause.params.map((p) => this.bindPattern(p, clauseEnv));
          if (clause.whereBindings && clause.whereBindings.length > 0) {
            const wr = this.inferBindings(clause.whereBindings, clauseEnv);
            for (const [k, v] of wr.localEnv) clauseEnv.set(k, v);
            totalS = composeSubst(wr.totalS, totalS);
          }
          const retT = this.fresh();
          for (const g of clause.guards) {
            if (g.guard) {
              const rg = this.infer(g.guard, applyEnvSubst(totalS, clauseEnv));
              const sg = unify(rg.type, tCon('Bool'));
              totalS = composeSubst(sg, composeSubst(rg.subst, totalS));
            }
            const rb = this.infer(g.body, applyEnvSubst(totalS, clauseEnv));
            const sRet = unify(applySubst(composeSubst(rb.subst, totalS), retT), rb.type);
            totalS = composeSubst(sRet, composeSubst(rb.subst, totalS));
          }
          let clauseType = applySubst(totalS, retT);
          for (let i = paramTypes.length - 1; i >= 0; i--) {
            clauseType = tArrow(applySubst(totalS, paramTypes[i]), clauseType);
          }
          const sClause = unify(applySubst(totalS, fnType), clauseType);
          totalS = composeSubst(sClause, totalS);
          fnType = applySubst(totalS, fnType);
        }
        // Sound Damas-Milner generalization: only quantify vars not free in outer env,
        // and carry matching typeclass constraints onto the generalized scheme.
        const outerFtv = ftvEnv(applyEnvSubst(totalS, prevEnvForFtv));
        const genVars = Array.from(ftvType(fnType)).filter((v) => !outerFtv.has(v));
        const genVarSet = new Set(genVars);
        const substConstraints = applySubstConstraints(totalS, this.constraints);
        const schemeConstraints: Constraint[] = [];
        const remainingConstraints: Constraint[] = [];
        for (const c of substConstraints) {
          const cFtv = ftvType(c.type);
          let mentionsGen = false;
          for (const id of cFtv) {
            if (genVarSet.has(id)) {
              mentionsGen = true;
              break;
            }
          }
          if (mentionsGen) {
            schemeConstraints.push(c);
          } else {
            remainingConstraints.push(c);
          }
        }
        this.constraints = remainingConstraints;
        localEnv.set(b.name, { vars: genVars, constraints: schemeConstraints, type: fnType });
      } else {
        const rhsEnv = new Map(applyEnvSubst(totalS, localEnv));
        if (b.whereBindings && b.whereBindings.length > 0) {
          const wr = this.inferBindings(b.whereBindings, rhsEnv);
          for (const [k, v] of wr.localEnv) rhsEnv.set(k, v);
          totalS = composeSubst(wr.totalS, totalS);
        }
        const r = this.infer(b.value, applyEnvSubst(totalS, rhsEnv));
        totalS = composeSubst(r.subst, totalS);
        const patT = this.bindPattern(b.pat, localEnv);
        const sPat = unify(applySubst(totalS, patT), applySubst(totalS, r.type));
        totalS = composeSubst(sPat, totalS);
      }
    }
    return { localEnv, totalS };
  }

  inferFormatted(expr: Expr): string {
    const res = this.infer(expr);
    const finalType = applySubst(res.subst, res.type);
    const finalConstraints = applySubstConstraints(res.subst, this.constraints);

    // Validate concrete constraints (e.g. reject `Num Char`, `Num [Int]`, etc.)
    const activeConstraints: Constraint[] = [];
    for (const c of finalConstraints) {
      const check = checkConcreteConstraint(c.cls, c.type);
      if (check === 'error') {
        throw new Error(
          `类型约束错误：‘${formatHMType(c.type, new Map())}’ 未实现 ${c.cls} 类型类 (No instance for (${c.cls} ${formatHMType(c.type, new Map())}))`,
        );
      }
      if (check === 'keep') {
        activeConstraints.push(c);
      }
    }

    // Assign friendly names a, b, c... (using t/f/m for higher-kinded vars)
    const freeIds = Array.from(ftvType(finalType));
    const varNames = new Map<number, string>();
    const normalLetters = ['a', 'b', 'c', 'd', 'e', 'g', 'h'];
    let nIdx = 0;
    for (const id of freeIds) {
      const isFoldable = activeConstraints.some((c) => c.cls === 'Foldable' && c.type.tag === 'tvar' && c.type.id === id);
      const isMonad = activeConstraints.some((c) => c.cls === 'Monad' && c.type.tag === 'tvar' && c.type.id === id);
      const isFunctor = activeConstraints.some(
        (c) => (c.cls === 'Functor' || c.cls === 'Applicative') && c.type.tag === 'tvar' && c.type.id === id,
      );
      if (isFoldable && !Array.from(varNames.values()).includes('t')) varNames.set(id, 't');
      else if (isMonad && !Array.from(varNames.values()).includes('m')) varNames.set(id, 'm');
      else if (isFunctor && !Array.from(varNames.values()).includes('f')) varNames.set(id, 'f');
      else varNames.set(id, normalLetters[nIdx++] ?? `t${nIdx}`);
    }

    // Deduplicate constraints mentioning free vars in finalType
    const dedup = new Map<string, string>();
    for (const c of activeConstraints) {
      if (c.type.tag === 'tvar' && varNames.has(c.type.id)) {
        const key = `${c.cls} ${varNames.get(c.type.id)}`;
        dedup.set(key, key);
      }
    }

    const csList = Array.from(dedup.values());
    const typeText = formatHMType(finalType, varNames);
    if (csList.length === 0) return typeText;
    if (csList.length === 1) return `${csList[0]} => ${typeText}`;
    return `(${csList.join(', ')}) => ${typeText}`;
  }
}

function ftvScheme(sc: Scheme, out = new Set<number>()): Set<number> {
  const bound = new Set(sc.vars);
  for (const id of ftvType(sc.type)) {
    if (!bound.has(id)) out.add(id);
  }
  for (const c of sc.constraints) {
    for (const id of ftvType(c.type)) {
      if (!bound.has(id)) out.add(id);
    }
  }
  return out;
}

function ftvEnv(env: Map<string, Scheme>): Set<number> {
  const out = new Set<number>();
  for (const sc of env.values()) {
    ftvScheme(sc, out);
  }
  return out;
}

function applyEnvSubst(s: Subst, env: Map<string, Scheme>): Map<string, Scheme> {
  if (s.size === 0) return env;
  const out = new Map<string, Scheme>();
  for (const [k, sc] of env) {
    if (sc.vars.length === 0) {
      out.set(k, { vars: [], constraints: applySubstConstraints(s, sc.constraints), type: applySubst(s, sc.type) });
    } else {
      const bound = new Set(sc.vars);
      const filteredS: Subst = new Map();
      for (const [id, t] of s) {
        if (!bound.has(id)) filteredS.set(id, t);
      }
      if (filteredS.size === 0) {
        out.set(k, sc);
      } else {
        out.set(k, {
          vars: sc.vars,
          constraints: applySubstConstraints(filteredS, sc.constraints),
          type: applySubst(filteredS, sc.type),
        });
      }
    }
  }
  return out;
}

function parseSimpleTypeText(text: string): HMType | null {
  const t = text.trim();
  if (t === 'Int' || t === 'Integer') return tCon('Int');
  if (t === 'Double' || t === 'Float') return tCon('Double');
  if (t === 'Bool') return tCon('Bool');
  if (t === 'Char') return tCon('Char');
  if (t === 'String') return tList(tCon('Char'));
  if (t === 'Ordering') return tCon('Ordering');
  if (t === '()') return tCon('()');
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = parseSimpleTypeText(t.slice(1, -1));
    return inner ? tList(inner) : null;
  }
  const maybeM = t.match(/^Maybe\s+(.+)$/);
  if (maybeM) {
    const inner = parseSimpleTypeText(maybeM[1]);
    return inner ? tMaybe(inner) : null;
  }
  const eitherM = t.match(/^Either\s+(\S+)\s+(.+)$/);
  if (eitherM) {
    const l = parseSimpleTypeText(eitherM[1]);
    const r = parseSimpleTypeText(eitherM[2]);
    return l && r ? tEither(l, r) : null;
  }
  return null;
}

function checkConcreteConstraint(cls: string, t: HMType): 'satisfied' | 'keep' | 'error' {
  if (t.tag === 'tvar') return 'keep';
  const headName = getTypeHead(t);
  switch (cls) {
    case 'Num':
      if (headName === 'Int' || headName === 'Double') return 'satisfied';
      return 'error';
    case 'RealFrac':
    case 'Fractional':
    case 'Floating':
      if (headName === 'Double') return 'satisfied';
      return 'error';
    case 'Alternative':
      if (headName === '[]' || headName === 'Maybe') return 'satisfied';
      return 'error';
    case 'Integral':
      if (headName === 'Int') return 'satisfied';
      return 'error';
    case 'Enum':
      if (headName === 'Int' || headName === 'Char' || headName === 'Bool' || headName === 'Double' || headName === 'Ordering') return 'satisfied';
      return 'error';
    case 'Functor':
    case 'Applicative':
    case 'Monad':
      if (headName === 'Maybe' || headName === '[]' || headName === 'Either' || headName === '(->)' || headName === 'IO') return 'satisfied';
      return 'error';
    case 'Foldable':
      if (headName === '[]' || headName === 'Maybe' || headName === 'Either') return 'satisfied';
      return 'error';
    case 'Semigroup':
    case 'Monoid':
      if (headName === '[]' || headName === 'Maybe' || headName === 'Ordering' || headName === 'String') return 'satisfied';
      return 'error';
    case 'Eq':
    case 'Ord':
    case 'Show':
      if (headName === '(->)') return 'error';
      return 'satisfied';
    default:
      return 'satisfied';
  }
}

function getTypeHead(t: HMType): string {
  if (t.tag === 'tcon') return t.name;
  if (t.tag === 'tapp') return getTypeHead(t.fn);
  return '';
}

function formatHMType(t: HMType, varNames: Map<number, string>, inArrowLeft = false): string {
  if (t.tag === 'tvar') return varNames.get(t.id) ?? `t${t.id}`;
  if (t.tag === 'tcon') return t.name;

  // Arrow: ((->) a) b
  if (t.fn.tag === 'tapp' && t.fn.fn.tag === 'tcon' && t.fn.fn.name === '(->)') {
    const left = formatHMType(t.fn.arg, varNames, true);
    const right = formatHMType(t.arg, varNames, false);
    const s = `${left} -> ${right}`;
    return inArrowLeft ? `(${s})` : s;
  }

  // List: [] a (display [Char] as String)
  if (t.fn.tag === 'tcon' && t.fn.name === '[]') {
    if (t.arg.tag === 'tcon' && t.arg.name === 'Char') return 'String';
    return `[${formatHMType(t.arg, varNames, false)}]`;
  }

  // Tuple: ((,) a) b
  const appChain: HMType[] = [];
  let cur: HMType = t;
  while (cur.tag === 'tapp') {
    appChain.unshift(cur.arg);
    cur = cur.fn;
  }
  if (cur.tag === 'tcon' && /^\(,+\)$/.test(cur.name)) {
    return `(${appChain.map((a) => formatHMType(a, varNames, false)).join(', ')})`;
  }

  const headStr = formatHMType(cur, varNames, false);
  const argsStr = appChain
    .map((a) => {
      const s = formatHMType(a, varNames, false);
      return s.includes(' ') && !s.startsWith('(') && !s.startsWith('[') ? `(${s})` : s;
    })
    .join(' ');
  return `${headStr} ${argsStr}`;
}

// ---------------- Session Management & Offline Entrypoint ----------------

const sessionEnvs = new Map<string, Env>();
const sessionPreambles = new Map<string, string[]>();

function getSessionEnv(sessionId = 'default'): Env {
  let env = sessionEnvs.get(sessionId);
  if (!env) {
    env = createPreludeEnv();
    sessionEnvs.set(sessionId, env);
  }
  return env;
}

function getSessionPreamble(sessionId = 'default'): string[] {
  let list = sessionPreambles.get(sessionId);
  if (!list) {
    list = [];
    sessionPreambles.set(sessionId, list);
  }
  return list;
}

export function resetOfflineSession(sessionId = 'default'): void {
  sessionEnvs.set(sessionId, createPreludeEnv());
  sessionPreambles.set(sessionId, []);
}

interface DataConSpec {
  name: string;
  arity: number;
}

function parseDataConstructors(line: string): DataConSpec[] {
  const eqIdx = line.indexOf('=');
  if (eqIdx === -1) return [];
  let rhs = line.slice(eqIdx + 1).trim();
  rhs = rhs.replace(/\bderiving\b[\s\S]*$/, '').trim();
  if (!rhs) return [];

  const alts = rhs.split('|').map((s) => s.trim()).filter(Boolean);
  const specs: DataConSpec[] = [];
  for (const alt of alts) {
    try {
      const toks = tokenize(alt);
      if (toks.length === 0 || toks[0].kind !== 'CON') continue;
      const name = toks[0].value;
      let arity = 0;
      let idx = 1;
      while (idx < toks.length && toks[idx].kind !== 'EOF') {
        const tk = toks[idx];
        if (tk.kind === 'LPAREN') {
          let depth = 1;
          idx++;
          while (idx < toks.length && depth > 0) {
            if (toks[idx].kind === 'LPAREN') depth++;
            else if (toks[idx].kind === 'RPAREN') depth--;
            idx++;
          }
          arity++;
        } else if (tk.kind === 'LBRACK') {
          let depth = 1;
          idx++;
          while (idx < toks.length && depth > 0) {
            if (toks[idx].kind === 'LBRACK') depth++;
            else if (toks[idx].kind === 'RBRACK') depth--;
            idx++;
          }
          arity++;
        } else if (tk.kind === 'VAR' || tk.kind === 'CON') {
          arity++;
          idx++;
        } else {
          idx++;
        }
      }
      specs.push({ name, arity });
    } catch {
      // ignore malformed alternative
    }
  }
  return specs;
}

function hasTopLevelEquals(line: string): boolean {
  const t = line.trim();
  if (/^(?:if|case|do|data|type|newtype|import|module)\b/.test(t) || t.startsWith('\\')) return false;
  if (/^let\b/.test(t) && /\bin\b/.test(t)) return false;
  let paren = 0;
  let brack = 0;
  let brace = 0;
  let letDepth = 0;
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && (inStr || inChar)) {
      i++;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = t[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
      continue;
    }
    if (inStr || inChar) continue;
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '[') brack++;
    else if (ch === ']') brack--;
    else if (ch === '{') brace++;
    else if (ch === '}') brace--;
    else if (paren === 0 && brack === 0 && brace === 0) {
      if (t.startsWith('let', i) && (i === 0 || !/[a-zA-Z0-9_']/.test(t[i - 1])) && !/[a-zA-Z0-9_']/.test(t[i + 3] || '')) {
        letDepth++;
        i += 2;
        continue;
      }
      if (t.startsWith('in', i) && (i === 0 || !/[a-zA-Z0-9_']/.test(t[i - 1])) && !/[a-zA-Z0-9_']/.test(t[i + 2] || '')) {
        letDepth = Math.max(0, letDepth - 1);
        i += 1;
        continue;
      }
      if (letDepth === 0 && ch === '=') {
        const prev = t[i - 1] || '';
        const next = t[i + 1] || '';
        if (!/[=!<>]/.test(prev) && !/[=><]/.test(next)) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Preprocess multi-line Haskell code (strip safe imports, extract data constructors, turn multi-line definitions + expr into let ... in ...) */
function preprocessMultiLineSource(raw: string): {
  exprSource: string;
  isSessionLet: boolean;
  boundName?: string;
  dataCons: DataConSpec[];
} {
  const cleaned = desugarHaskellLayout(raw);
  const dataCons: DataConSpec[] = [];
  const rawLines: string[] = [];

  for (const rawLine of cleaned.split('\n')) {
    const l = rawLine.trimEnd();
    const trimmed = l.trim();
    if (!trimmed) continue;
    if (/^(?:import|module)\s+/.test(trimmed) || trimmed.startsWith('{-#')) continue;
    if (/^data\s+[A-Z]/.test(trimmed)) {
      dataCons.push(...parseDataConstructors(trimmed));
      continue;
    }
    if (/^(?:type|newtype)\s+[A-Z]/.test(trimmed)) {
      continue;
    }
    rawLines.push(l);
  }

  if (rawLines.length === 0) {
    return { exprSource: '', isSessionLet: false, dataCons };
  }

  // Strip standalone type signatures like `main :: IO ()` or `f :: Int -> Int`
  const lines = rawLines.filter((l) => !/^\s*[a-z_][a-zA-Z0-9_']*\s*::\s*[^=]+$/.test(l));
  if (lines.length === 0) {
    return { exprSource: '', isSessionLet: false, dataCons };
  }

  if (lines.length === 1) {
    const single = lines[0].trim();
    // Handle `main = print (...)` or `main = putStrLn (...)`
    const mainMatch = single.match(/^main\s*=\s*([\s\S]+)$/);
    if (mainMatch) {
      return { exprSource: mainMatch[1].trim(), isSessionLet: false, dataCons };
    }
    // Handle REPL persistent `let x = ...` or `let { ... }` without `in`
    const bareLet = single.match(/^let\s+(?:\{|([a-z_][a-zA-Z0-9_']*)\b)([\s\S]*)$/);
    if (bareLet && !/\bin\b/.test(single)) {
      return { exprSource: single, isSessionLet: true, boundName: bareLet[1], dataCons };
    }
    // Handle single-line bare top-level binding like `double x = x * 2`
    if (hasTopLevelEquals(single)) {
      return { exprSource: `let { ${single} }`, isSessionLet: true, dataCons };
    }
    return { exprSource: single, isSessionLet: false, dataCons };
  }

  // Multi-line: separate top-level definitions from final expression / main
  const defs: string[] = [];
  let mainExpr: string | null = null;
  let lastExpr: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    const mMain = l.match(/^main\s*=\s*([\s\S]+)$/);
    if (mMain) {
      mainExpr = mMain[1].trim();
      continue;
    }
    if ((l.startsWith('|') || l.startsWith('where')) && defs.length > 0) {
      defs[defs.length - 1] += ' ' + l;
      continue;
    }
    const isLet = l.startsWith('let ') && !/\bin\b/.test(l);
    const isDef = hasTopLevelEquals(l);
    if (isLet) {
      defs.push(l.replace(/^let\s+/, ''));
    } else if (isDef) {
      defs.push(l);
    } else {
      lastExpr = l;
    }
  }

  const target = mainExpr ?? lastExpr;
  if (defs.length > 0 && target) {
    return { exprSource: `let { ${defs.join(' ; ')} } in ${target}`, isSessionLet: false, dataCons };
  }
  if (defs.length > 0 && !target) {
    return { exprSource: `let { ${defs.join(' ; ')} }`, isSessionLet: true, dataCons };
  }
  return { exprSource: lines.join(' '), isSessionLet: false, dataCons };
}

function registerDataConsInEnv(dataCons: DataConSpec[], targetEnv: Env): void {
  for (const spec of dataCons) {
    if (spec.arity === 0) {
      targetEnv.set(spec.name, valThunk({ tag: 'adt', name: spec.name, args: [] }));
    } else {
      targetEnv.set(
        spec.name,
        valThunk(
          curried(spec.arity, spec.name, (args) => ({
            tag: 'adt',
            name: spec.name,
            args,
          })),
        ),
      );
    }
  }
}

/** Collect locally bound names & load preamble blocks into an HM TypeInferencer */
function buildInferencerWithPreamble(preambleBlocks: string[]): {
  inferencer: TypeInferencer;
  localNames: Set<string>;
} {
  const inferencer = new TypeInferencer();
  const localNames = new Set<string>();
  for (const block of preambleBlocks) {
    if (!block.trim()) continue;
    try {
      const { exprSource, dataCons } = preprocessMultiLineSource(block);
      for (const spec of dataCons) {
        inferencer.registerDataCon(spec.name, spec.arity);
        localNames.add(spec.name);
      }
      if (!exprSource) continue;
      const ast = new Parser(tokenize(exprSource)).parseFullExpr();
      if (ast.tag === 'let') {
        inferencer.loadBindings(ast.bindings);
        for (const b of ast.bindings) {
          if (b.kind === 'fun') localNames.add(b.name);
          else for (const v of collectPatternVars(b.pat)) localNames.add(v);
        }
      }
    } catch {
      // Skip malformed/untypeable preamble entry without blocking subsequent bindings
    }
  }
  return { inferencer, localNames };
}

/** Load preamble blocks into a runtime Env */
function loadPreambleIntoEnv(preambleBlocks: string[], targetEnv: Env): void {
  for (const block of preambleBlocks) {
    if (!block.trim()) continue;
    const { exprSource, dataCons } = preprocessMultiLineSource(block);
    if (dataCons.length > 0) registerDataConsInEnv(dataCons, targetEnv);
    if (!exprSource) continue;
    const ast = new Parser(tokenize(exprSource)).parseFullExpr();
    if (ast.tag === 'let') {
      bindLetBindings(ast.bindings, targetEnv, { steps: 0, depth: 0 }, targetEnv);
    }
  }
}

/** Run the built-in zero-dependency offline Haskell engine */
export function evaluateOfflineHaskell(
  rawCode: string,
  explicitCommand?: GhciCommand,
  options?: OfflineEvalOptions,
): GhciEvalResult {
  const start = performance.now();
  const sessionId = options?.sessionId ?? 'default';
  const isEphemeral = sessionId === 'ephemeral';
  const extraPreamble = options?.preamble?.filter((s) => s.trim().length > 0) ?? [];
  const activePreambleBlocks: string[] = [
    ...(isEphemeral ? [] : getSessionPreamble(sessionId)),
    ...(extraPreamble.length > 0 ? [extraPreamble.join('\n')] : []),
  ];
  const parsed = parseLeadingCommand(rawCode, explicitCommand);

  if (parsed.command === 'help') {
    return {
      ok: true,
      stdout: [
        '内置 GHCi 交互命令速查：',
        '  <expr>          求值表达式（支持惰性列表 [1..]、高阶函数、Lambda、Maybe/Either/List Monad）',
        '  :t <expr>       使用 Hindley-Milner 推导或查询 GHC 9.x 类型签名',
        '  :k <Type>       查询类型或类型类的 Kind（如 :k Maybe, :k Either, :k Monad）',
        '  :info <Symbol>  查看 Typeclass / 数据类型定义与实例（如 :info Functor, :info Monad）',
        '  let x = <expr>  在当前离线会话中绑定变量或函数',
        '  :reset          重置当前会话绑定',
      ].join('\n'),
      stderr: '',
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  if (parsed.command === 'reset') {
    if (!isEphemeral) {
      resetOfflineSession(sessionId);
    }
    return {
      ok: true,
      stdout: '已重置离线 GHCi 会话环境。',
      stderr: '',
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  if (!parsed.code) {
    return {
      ok: false,
      stdout: '',
      stderr: '请输入有效的 Haskell 表达式或命令（输入 :help 查看帮助）。',
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  // :k <Type>
  if (parsed.command === 'kind') {
    const key = parsed.code.replace(/\s+/g, ' ').trim();
    const hit = AUTHORITATIVE_KINDS[key];
    if (hit) {
      return {
        ok: true,
        stdout: hit,
        stderr: '',
        inferredType: hit,
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
    return {
      ok: false,
      stdout: '',
      stderr: `未在离线 Kind 表中找到 ‘${key}’。支持查询：Maybe, Either, [], IO, (->), Functor, Applicative, Monad, Foldable, Monoid, Int, String 等。`,
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  // :info <Symbol>
  if (parsed.command === 'info') {
    const key = parsed.code.replace(/^\((.*)\)$/, '$1').trim();
    const hit = AUTHORITATIVE_INFO[key];
    if (hit) {
      return {
        ok: true,
        stdout: hit,
        stderr: '',
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
    if (activePreambleBlocks.length > 0) {
      const { inferencer, localNames } = buildInferencerWithPreamble(activePreambleBlocks);
      if (localNames.has(key)) {
        try {
          const ast = new Parser(tokenize(parsed.code.trim())).parseFullExpr();
          const inferred = inferencer.inferFormatted(ast);
          const displayName = /^[a-zA-Z_]/.test(key) ? key : `(${key})`;
          return {
            ok: true,
            stdout: `${displayName} :: ${inferred}\n  \t-- Defined in current interactive session`,
            stderr: '',
            inferredType: `${displayName} :: ${inferred}`,
            engine: 'builtin-offline',
            elapsedMs: Math.round(performance.now() - start),
          };
        } catch {
          // fall through to authoritative table
        }
      }
    }
    const sig = AUTHORITATIVE_TYPES[key];
    if (sig) {
      const displayName = /^[a-zA-Z_]/.test(key) ? key : `(${key})`;
      return {
        ok: true,
        stdout: `${displayName} :: ${sig}\n  \t-- Defined in GHC base (Prelude / Data.Foldable / Control.Monad)`,
        stderr: '',
        inferredType: `${displayName} :: ${sig}`,
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
    return {
      ok: false,
      stdout: '',
      stderr: `未在离线符号库中找到 ‘${parsed.code}’ 的 :info 信息。可尝试 :info Functor / Applicative / Monad / Foldable / Monoid / Maybe / Either。`,
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  // :t <expr>
  if (parsed.command === 'type') {
    const exprText = parsed.code.trim();
    const normalizedSym = exprText.replace(/^\((.*)\)$/, '$1').trim();
    const { inferencer, localNames } = buildInferencerWithPreamble(activePreambleBlocks);

    // Exact authoritative lookup for non-shadowed Prelude/Base symbols & operators
    if (
      !localNames.has(normalizedSym) &&
      AUTHORITATIVE_TYPES[normalizedSym] &&
      (exprText === normalizedSym || exprText === `(${normalizedSym})`)
    ) {
      const sig = `${exprText} :: ${AUTHORITATIVE_TYPES[normalizedSym]}`;
      return {
        ok: true,
        stdout: sig,
        stderr: '',
        inferredType: sig,
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
    // Gracefully handle Hackage Typeclass / multi-symbol reference names (e.g. `Functor (fmap, <$>)`, `maybe / fromMaybe`)
    const leadingHead = exprText.split(/[\s/(]/)[0]?.trim() ?? '';
    if (AUTHORITATIVE_INFO[exprText] || (leadingHead && AUTHORITATIVE_INFO[leadingHead] && /^([A-Z][a-zA-Z0-9]*)\s*(\(|\/|$)/.test(exprText))) {
      const targetKey = AUTHORITATIVE_INFO[exprText] ? exprText : leadingHead;
      return {
        ok: true,
        stdout: `-- ‘${targetKey}’ 为类型类或类型构造子，自动展示 :info GHC 9.x 类型签名与定义：\n${AUTHORITATIVE_INFO[targetKey]}`,
        stderr: '',
        inferredType: AUTHORITATIVE_KINDS[targetKey],
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
    if (exprText.includes(' / ')) {
      const parts = exprText.split(' / ').map((s) => s.trim()).filter(Boolean);
      const matched = parts
        .map((p) => {
          const clean = p.replace(/^\((.*)\)$/, '$1').trim();
          const sig = AUTHORITATIVE_TYPES[clean];
          return sig ? `${p} :: ${sig}` : AUTHORITATIVE_INFO[clean] ?? null;
        })
        .filter((x): x is string => Boolean(x));
      if (matched.length > 0) {
        return {
          ok: true,
          stdout: matched.join('\n'),
          stderr: '',
          inferredType: matched[0],
          engine: 'builtin-offline',
          elapsedMs: Math.round(performance.now() - start),
        };
      }
    }
    try {
      const { exprSource, dataCons } = preprocessMultiLineSource(exprText);
      for (const spec of dataCons) inferencer.registerDataCon(spec.name, spec.arity);
      const tokens = tokenize(exprSource);
      const ast = new Parser(tokens).parseFullExpr();
      const inferred = inferencer.inferFormatted(ast);
      const formatted = `${exprText} :: ${inferred}`;
      return {
        ok: true,
        stdout: formatted,
        stderr: '',
        inferredType: formatted,
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    } catch (err) {
      return {
        ok: false,
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }
  }

  // Default: eval expression
  try {
    const { exprSource, isSessionLet, dataCons } = preprocessMultiLineSource(parsed.code);
    const baseEnv: Env = isEphemeral ? createPreludeEnv() : getSessionEnv(sessionId);

    if (!exprSource) {
      if (dataCons.length > 0) {
        if (!isEphemeral) {
          registerDataConsInEnv(dataCons, baseEnv);
          getSessionPreamble(sessionId).push(parsed.code);
        }
        return {
          ok: true,
          stdout: `已在当前会话注册数据构造子：${dataCons.map((c) => c.name).join(', ')}`,
          stderr: '',
          engine: 'builtin-offline',
          elapsedMs: Math.round(performance.now() - start),
        };
      }
      return {
        ok: true,
        stdout: '已导入标准模块。',
        stderr: '',
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }

    const tokens = tokenize(exprSource);
    const ast = new Parser(tokens).parseFullExpr();
    const ctx: EvalCtx = { steps: 0, depth: 0 };

    // Persist session-level `let x = ...` definitions (skip persistence in ephemeral mode)
    if (isSessionLet && ast.tag === 'let') {
      const targetEnv: Env = isEphemeral
        ? baseEnv
        : extraPreamble.length > 0
          ? new Map(baseEnv)
          : baseEnv;
      if (extraPreamble.length > 0) {
        loadPreambleIntoEnv([extraPreamble.join('\n')], targetEnv);
      }
      registerDataConsInEnv(dataCons, targetEnv);
      const names: string[] = [];
      for (const b of ast.bindings) {
        if (b.kind === 'fun') names.push(b.name);
        else names.push(...collectPatternVars(b.pat));
      }
      bindLetBindings(ast.bindings, targetEnv, { steps: 0, depth: 0 }, targetEnv);
      if (!isEphemeral) {
        if (targetEnv !== baseEnv) {
          for (const [k, v] of targetEnv) baseEnv.set(k, v);
        }
        getSessionPreamble(sessionId).push(parsed.code);
      }
      return {
        ok: true,
        stdout: `已在当前会话绑定：${names.join(', ')}`,
        stderr: '',
        engine: 'builtin-offline',
        elapsedMs: Math.round(performance.now() - start),
      };
    }

    const evalEnv: Env =
      isEphemeral || dataCons.length > 0 || extraPreamble.length > 0
        ? new Map(baseEnv)
        : baseEnv;
    if (extraPreamble.length > 0) {
      loadPreambleIntoEnv([extraPreamble.join('\n')], evalEnv);
    }
    if (dataCons.length > 0) {
      registerDataConsInEnv(dataCons, evalEnv);
    }

    const value = evalExpr(ast, evalEnv, ctx);
    const output = showValue(value, ctx, false);

    // Best-effort lightweight type badge alongside eval output
    let inferredType: string | undefined;
    try {
      const { inferencer } = buildInferencerWithPreamble(activePreambleBlocks);
      for (const spec of dataCons) inferencer.registerDataCon(spec.name, spec.arity);
      inferredType = inferencer.inferFormatted(ast);
    } catch {
      // Optional enrichment; don't block eval output
    }

    return {
      ok: true,
      stdout: output,
      stderr: '',
      inferredType,
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  } catch (err) {
    return {
      ok: false,
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
      engine: 'builtin-offline',
      elapsedMs: Math.round(performance.now() - start),
    };
  }
}
