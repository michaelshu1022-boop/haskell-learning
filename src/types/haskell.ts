export type LearningStage =
  | 'foundations'
  | 'functions-types'
  | 'abstractions'
  | 'monads-structures';

export type ReductionScenarioId =
  | 'lazy-sharing'
  | 'fold-comparison'
  | 'monad-desugar'
  | 'adt-zipper'
  | 'currying-compose'
  | 'infinite-fibs';

export type TypeclassNodeId =
  | 'Eq'
  | 'Ord'
  | 'Semigroup'
  | 'Monoid'
  | 'Functor'
  | 'Applicative'
  | 'Alternative'
  | 'Monad'
  | 'MonadFail'
  | 'Foldable'
  | 'Traversable'
  | 'Bifunctor'
  | 'Category'
  | 'Arrow';

export type AnimationId =
  | 'fold-reduction'
  | 'functor-applicative-monad'
  | 'zipper-navigation';

export type AppMode =
  | 'reader'
  | 'reduction'
  | 'typeclass'
  | 'h99'
  | 'sandbox'
  | 'hackage';

export type ReaderTheme = 'paper' | 'ink';

export interface CodeSnippet {
  id: string;
  title: string;
  description: string;
  code: string;
  displayCode?: string; // optional formatted multi-line version for reading while `code` stays directly runnable in GHCi
  typeQuery?: string; // optional expression for :t
  expectedOutput?: string;
}

export interface DerivationStep {
  expression: string;
  note: string;
}

export interface ImperativeContrast {
  title: string;
  imperativeLabel?: string;
  imperative: string;
  haskell: string;
  insight: string;
}

export interface PitfallCallout {
  title: string;
  body: string;
  wrongCode?: string;
  rightCode?: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
  codeCheck?: string;
}

export interface ChapterExercise {
  prompt: string;
  hint: string;
  solution: string;
  ghciCode?: string;
}

export interface HackageSignature {
  id: string;
  name: string;
  module: string;
  signature: string;
  hackageUrl: string;
  category: 'typeclass' | 'function' | 'monad' | 'foldable';
  summary: string;
  laws?: { name: string; equation: string; explanation: string }[];
}

export interface HackagePackageItem {
  name: string;
  module?: string;
  signature?: string;
  synopsis?: string;
  category?: string;
  hackageUrl: string;
  source: 'base-curated' | 'hackage-index';
}

export interface ChapterSection {
  id: string;
  heading: string;
  lead?: string;
  content: string[]; // rich editorial narrative paragraphs
  imperativeContrast?: ImperativeContrast;
  derivation?: {
    title: string;
    steps: DerivationStep[];
  };
  keyPoints?: string[];
  pitfall?: PitfallCallout;
  code?: CodeSnippet;
  extraCodes?: CodeSnippet[];
  embedReduction?: ReductionScenarioId;
  embedAnimation?: AnimationId;
}

export interface Chapter {
  id: number;
  slug: string;
  partNumber: string; // e.g. '第 01 章'
  lyahTitle: string; // Original LYAH English chapter title
  title: string;
  subtitle: string;
  stage: LearningStage;
  stageLabel: string;
  difficulty: '入门' | '基础' | '进阶' | '核心难点';
  readingMinutes: number;
  summary: string;
  epigraph?: {
    quote: string;
    source?: string;
  };
  learningGoals: string[];
  relatedReduction?: ReductionScenarioId;
  relatedAnimation?: AnimationId;
  relatedLab?: 'fold' | 'monad' | 'micro';
  hackageRefs: string[]; // ids into hackageSignatures
  sections: ChapterSection[];
  pitfallsSummary?: { title: string; detail: string }[];
  takeaways?: string[]; // 3-5 self-check takeaway statements at chapter close
  nextChapterPreview?: string; // one-sentence bridge into the next chapter
  quizzes: QuizQuestion[];
  exercises: ChapterExercise[];
}

export interface AnimationAsset {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  videoUrl: string;
  scriptPath: string;
  durationLabel: string;
  concepts: string[];
  rendered: boolean;
  fallbackReason?: string;
}

export type H99Category =
  | 'Lists'
  | 'Arithmetic'
  | 'Logic & Codes'
  | 'Binary Trees'
  | 'Multiway Trees'
  | 'Graphs'
  | 'Miscellaneous';

export interface H99Solution {
  variant: number;
  note: string;
  code: string;
}

export interface H99Hints {
  approach: string;
  signature: string;
  keywords: string[];
}

export interface H99Problem {
  id: string;
  numberSort: number;
  title: string;
  zhSummary: string;
  category: H99Category;
  categoryZh: string;
  group: string;
  groupUrl: string;
  difficulty: '*' | '**' | '***' | null;
  difficultyLevel: number | null;
  description: string;
  definitions: string[];
  examplesHaskell: string[];
  examplesOther: { lang: string; text: string }[];
  solutionExpected: boolean;
  noSolutionNote: string | null;
  specialKind: 'standard' | 'discussion' | 'io-random';
  solutionsUrl: string;
  solutionCount: number;
  solutions: H99Solution[];
  signatures: string[];
  hints: H99Hints;
  relatedChapters: number[];
  relatedReductionId?: ReductionScenarioId;
}

export interface H99Dataset {
  source: string;
  attribution: string;
  problemCount: number;
  categories: { id: H99Category; labelZh: string; count: number }[];
  problems: H99Problem[];
}
