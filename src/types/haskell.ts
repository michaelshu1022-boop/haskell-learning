export type LearningStage =
  | 'foundations'
  | 'functions-types'
  | 'abstractions'
  | 'monads-structures';

export type AnatomyId =
  | 'lazy-thunk'
  | 'fold-machine'
  | 'monad-pipe'
  | 'zipper-crane';

export type AnimationId =
  | 'fold-reduction'
  | 'functor-applicative-monad'
  | 'zipper-navigation';

export type AppMode = 'reader' | 'apparatus' | 'sandbox' | 'hackage';

export type ReaderTheme = 'paper' | 'ink';

export interface CodeSnippet {
  id: string;
  title: string;
  description: string;
  code: string;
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
  embedAnatomy?: AnatomyId;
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
  relatedAnatomy?: AnatomyId;
  relatedAnimation?: AnimationId;
  relatedLab?: 'fold' | 'monad' | 'micro';
  hackageRefs: string[]; // ids into hackageSignatures
  sections: ChapterSection[];
  pitfallsSummary?: { title: string; detail: string }[];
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
