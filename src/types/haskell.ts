export type LearningStage =
  | 'foundations'
  | 'functions-types'
  | 'abstractions'
  | 'monads-structures';

export interface CodeSnippet {
  id: string;
  title: string;
  description: string;
  code: string;
  typeQuery?: string; // optional expression for :t
  expectedOutput?: string;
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

export interface ChapterSection {
  heading: string;
  content: string[]; // paragraphs
  keyPoints?: string[];
  pitfall?: string;
  code?: CodeSnippet;
}

export interface Chapter {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  stage: LearningStage;
  stageLabel: string;
  difficulty: '入门' | '基础' | '进阶' | '核心难点';
  summary: string;
  learningGoals: string[];
  relatedLab?: 'fold' | 'monad' | 'micro';
  hackageRefs: string[]; // ids into hackageSignatures
  sections: ChapterSection[];
  exercises: { prompt: string; hint: string; solution: string }[];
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
