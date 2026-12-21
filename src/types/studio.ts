export type SnippetCategory =
  | 'higher-order'
  | 'folds'
  | 'composition'
  | 'comprehension'
  | 'recursion'
  | 'maybe-either'
  | 'laziness';

export interface WorkspaceFile {
  id: string;
  name: string;
  content: string;
  savedContent: string;
  builtIn?: boolean;
  description?: string;
  updatedAt: number;
}

export interface CodeSnippetTemplate {
  id: string;
  title: string;
  category: SnippetCategory;
  categoryLabel: string;
  description: string;
  code: string;
  badge?: string;
}

export interface CompletionItem {
  label: string;
  kind: 'keyword' | 'function' | 'type' | 'operator' | 'local';
  detail: string;
  doc: string;
  insertText?: string;
}

export interface StudioDiagnostic {
  id: string;
  severity: 'error' | 'warning';
  line: number; // 1-based
  column: number; // 1-based
  endColumn?: number;
  message: string;
  suggestion?: string;
  source: 'syntax' | 'type' | 'runtime';
}

export type VizKind =
  | 'map'
  | 'filter'
  | 'foldr'
  | 'foldl'
  | 'pipeline'
  | 'comprehension'
  | 'zipWith'
  | 'take-lazy'
  | 'recursion'
  | 'generic';

export interface VizListItem {
  id: string;
  value: string;
  status?: 'idle' | 'active' | 'accepted' | 'rejected' | 'produced' | 'thunk' | 'accumulated';
  mappedValue?: string;
  note?: string;
}

export interface VizPipelineStage {
  label: string;
  items: VizListItem[];
  active?: boolean;
}

export interface VizCallFrame {
  depth: number;
  call: string;
  state: 'pending' | 'active' | 'resolved';
  result?: string;
}

export interface VizStep {
  index: number;
  title: string;
  rule: string;
  ruleKind:
    | 'input'
    | 'transform'
    | 'predicate'
    | 'accumulate'
    | 'pipeline'
    | 'lazy'
    | 'recursion'
    | 'result';
  expression: string;
  highlightExpr?: string;
  explanation: string;
  inputItems?: VizListItem[];
  secondaryItems?: VizListItem[];
  activeInputIndex?: number;
  operatorLabel?: string;
  transformDetail?: string;
  outputItems?: VizListItem[];
  accumulator?: {
    label: string;
    value: string;
    expr?: string;
    isThunk?: boolean;
  };
  pipelineStages?: VizPipelineStage[];
  callStack?: VizCallFrame[];
}

export interface StudioEvalResult {
  ok: boolean;
  value: string;
  inferredType: string;
  elapsedMs: number;
  engine: 'browser-studio' | 'local-ghci' | 'haskell-playground';
  expressionEvaluated: string;
  vizKind: VizKind;
  vizTitle: string;
  vizSubtitle: string;
  steps: VizStep[];
  diagnostics: StudioDiagnostic[];
  stdoutLines: string[];
}

export interface ConsoleOutputEntry {
  id: number;
  timestamp: string;
  kind: 'info' | 'result' | 'error';
  title: string;
  body: string;
  inferredType?: string;
  elapsedMs?: number;
}
