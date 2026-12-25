<script lang="ts">
// Ensure each incoming code handoff from chapters / drawer executes once across remounts
let lastHandledWorkbenchNonce = 0;
</script>

<script setup lang="ts">
import {
  ref,
  computed,
  watch,
  onMounted,
  onUnmounted,
  nextTick,
  type ComponentPublicInstance,
} from 'vue';
import {
  FileCode2,
  Files,
  Code2,
  Play,
  Save,
  RotateCcw,
  Trash2,
  Pencil,
  Check,
  X,
  Cpu,
  Laptop,
  RefreshCw,
  Sparkles,
  FileText,
  AlertCircle,
  CornerDownLeft,
  Copy,
  Crosshair,
  Search,
  Plus,
  Layers,
  ExternalLink,
} from 'lucide-vue-next';
import {
  evaluateStudioSource,
  evaluateReplExpression,
  resetReplSession,
  extractLocalCompletions,
  analyzeStaticDiagnostics,
} from '../../engine/studioEvaluator';
import {
  BUILTIN_STUDIO_FILES,
  STUDIO_SNIPPETS,
  PRELUDE_COMPLETIONS,
} from '../../data/studioWorkspace';
import {
  probeGhciHealth,
  evaluateHaskell,
  type GhciHealthStatus,
} from '../../services/ghciEngine';
import type { IncomingGhciCode } from '../GhciWorkbench.vue';
import type {
  WorkspaceFile,
  CodeSnippetTemplate,
  CompletionItem,
  StudioDiagnostic,
  StudioEvalResult,
  ConsoleOutputEntry,
  SnippetCategory,
} from '../../types/studio';
import HaskellEditor from './HaskellEditor.vue';
import EvaluationVisualizer from './EvaluationVisualizer.vue';
import StudioBottomConsole, { type ReplLineEntry } from './StudioBottomConsole.vue';

interface HaskellEditorExposed {
  focusLocation: (line: number, column?: number) => void;
  insertAtCursor: (text: string) => void;
  focus: () => void;
}

interface BottomConsoleExposed {
  focusRepl: () => void;
  scrollOutputToBottom: () => void;
  scrollReplToBottom: () => void;
}

const WORKBENCH_REPL_SESSION_ID = 'workbench-repl';

const STORAGE_FILES_KEY = 'haskell-v6-studio-files';
const STORAGE_ACTIVE_FILE_KEY = 'haskell-v6-studio-active-file';

const SNIPPET_CATEGORY_ORDER: { id: SnippetCategory; label: string }[] = [
  { id: 'higher-order', label: '列表高阶函数' },
  { id: 'folds', label: '折叠 Fold' },
  { id: 'composition', label: '函数组合与管道' },
  { id: 'comprehension', label: '列表推导' },
  { id: 'recursion', label: '递归与模式匹配' },
  { id: 'maybe-either', label: 'Maybe / Either' },
  { id: 'laziness', label: '惰性求值' },
];

const props = withDefaults(
  defineProps<{
    incomingCode?: IncomingGhciCode | null;
  }>(),
  {
    incomingCode: null,
  },
);

const cloneBuiltInFiles = (): WorkspaceFile[] =>
  BUILTIN_STUDIO_FILES.map((file) => ({ ...file }));

const loadPersistedFiles = (): WorkspaceFile[] => {
  const defaults = cloneBuiltInFiles();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_FILES_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;

    const validStored: WorkspaceFile[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<WorkspaceFile>;
      if (typeof rec.id !== 'string' || typeof rec.name !== 'string' || typeof rec.content !== 'string') {
        continue;
      }
      if (seenIds.has(rec.id)) continue;
      seenIds.add(rec.id);
      const canonicalBuiltIn = BUILTIN_STUDIO_FILES.find((b) => b.id === rec.id);
      validStored.push({
        id: rec.id,
        name: rec.name,
        content: rec.content,
        savedContent: typeof rec.savedContent === 'string' ? rec.savedContent : rec.content,
        builtIn: Boolean(canonicalBuiltIn || rec.builtIn),
        description: rec.description ?? canonicalBuiltIn?.description,
        updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
      });
    }

    if (validStored.length === 0) return defaults;

    // Ensure any newly introduced built-in files are always available
    for (const builtIn of defaults) {
      if (!seenIds.has(builtIn.id)) {
        validStored.push(builtIn);
      }
    }
    return validStored;
  } catch {
    return defaults;
  }
};

const loadPersistedActiveId = (availableFiles: WorkspaceFile[]): string => {
  const fallback = availableFiles[0]?.id ?? BUILTIN_STUDIO_FILES[0]?.id ?? '01-map';
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = window.localStorage.getItem(STORAGE_ACTIVE_FILE_KEY);
    if (stored && availableFiles.some((f) => f.id === stored)) {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  return fallback;
};

const files = ref<WorkspaceFile[]>(loadPersistedFiles());
const activeFileId = ref<string>(loadPersistedActiveId(files.value));

const activeFile = computed<WorkspaceFile>(() => {
  const found = files.value.find((f) => f.id === activeFileId.value);
  if (found) return found;
  return files.value[0] ?? cloneBuiltInFiles()[0]!;
});

const isDirty = (file: WorkspaceFile): boolean => file.content !== file.savedContent;

const activeFileIsDirty = computed(() => isDirty(activeFile.value));

// Zone 1: Left sidebar state
const leftTab = ref<'files' | 'snippets'>('files');
const snippetSearch = ref('');
const renamingFileId = ref<string | null>(null);
const renameDraft = ref('');
let activeRenameInputEl: HTMLInputElement | null = null;
const setRenameInputRef = (el: Element | ComponentPublicInstance | null) => {
  activeRenameInputEl = el instanceof HTMLInputElement ? el : null;
};

// Zone 2: Editor, toolbar & engine state
const editorRef = ref<HaskellEditorExposed | null>(null);
const cursorPos = ref<{ line: number; column: number }>({ line: 1, column: 1 });
const saveToastVisible = ref(false);
let saveToastTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let persistDebounceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let staticDiagTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

// Strictly pure-browser by default — ZERO automatic network probing on mount!
const engineMode = ref<'browser-studio' | 'local-ghci'>('browser-studio');
const enginePopoverOpen = ref(false);
const probingLocal = ref(false);
const localProbeFeedback = ref<string | null>(null);
const localHealth = ref<GhciHealthStatus>({
  bridgeOnline: false,
  detectedMode: 'builtin-offline',
  localGhciAvailable: false,
  checkedAt: 0,
});
const running = ref(false);

// Zone 3: Right pane (Visualizer + Result & Explanation)
const rightTab = ref<'visualizer' | 'explanation'>('visualizer');
const evalResult = ref<StudioEvalResult | null>(null);
const lastEvaluatedFileId = ref<string | null>(null);
const lastEvaluatedContent = ref<string>('');
const currentStepIndex = ref(0);
const copiedResult = ref(false);

// Zone 4: Bottom Console / Output / Problems / REPL
const bottomConsoleRef = ref<BottomConsoleExposed | null>(null);
const bottomTab = ref<'output' | 'problems' | 'repl'>('output');
const bottomCollapsed = ref(false);
const bottomPaneHeight = ref(136);
const resizingBottom = ref(false);

const outputEntries = ref<ConsoleOutputEntry[]>([]);
let nextOutputId = 1;

const replEntries = ref<ReplLineEntry[]>([]);
const replRunning = ref(false);
let nextReplId = 1;

const currentEngineLabel = computed(() => {
  if (engineMode.value === 'local-ghci' && localHealth.value.bridgeOnline) {
    return localHealth.value.localGhciAvailable ? '本地 GHCi' : 'Playground GHC';
  }
  return '纯引擎';
});

// Static diagnostics (debounced while typing) + runtime diagnostics
const staticDiagnostics = ref<StudioDiagnostic[]>([]);

const mergedDiagnostics = computed<StudioDiagnostic[]>(() => {
  const combined: StudioDiagnostic[] = [];
  const seen = new Set<string>();

  const pushUnique = (diag: StudioDiagnostic) => {
    const key = `${diag.line}:${diag.column}:${diag.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    combined.push(diag);
  };

  if (
    evalResult.value &&
    lastEvaluatedFileId.value === activeFile.value.id &&
    lastEvaluatedContent.value === activeFile.value.content
  ) {
    for (const d of evalResult.value.diagnostics) {
      pushUnique(d);
    }
  }

  for (const d of staticDiagnostics.value) {
    pushUnique(d);
  }

  return combined.sort((a, b) => a.line - b.line || a.column - b.column);
});

const allCompletions = computed<CompletionItem[]>(() => {
  const locals = extractLocalCompletions(activeFile.value.content);
  const seen = new Set<string>();
  const merged: CompletionItem[] = [];
  for (const item of [...locals, ...PRELUDE_COMPLETIONS]) {
    if (seen.has(item.label)) continue;
    seen.add(item.label);
    merged.push(item);
  }
  return merged;
});

const groupedSnippets = computed(() => {
  const q = snippetSearch.value.trim().toLowerCase();
  const filtered = q
    ? STUDIO_SNIPPETS.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.categoryLabel.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q),
      )
    : STUDIO_SNIPPETS;

  return SNIPPET_CATEGORY_ORDER.map((cat) => ({
    ...cat,
    items: filtered.filter((s) => s.category === cat.id),
  })).filter((group) => group.items.length > 0);
});

const EXAMPLE_SHORT_LABELS: Record<string, string> = {
  'builtin-map': '01 · map (*2)',
  'builtin-filter': '02 · filter even',
  'builtin-fold': '03 · foldr / foldl',
  'builtin-pipeline': '04 · 组合管道 (.)',
  'builtin-comprehension': '05 · 列表推导',
  'builtin-recursion': '06 · 递归 qsort',
  'builtin-lazy-zip': '07 · zipWith 惰性',
  'builtin-map-zip': '08 · map + zip 组合',
  'builtin-three-stage': '09 · 三阶段组合流',
  'builtin-zipwith-nested': '10 · 双分支 zipWith',
  'builtin-partition-group-nub': '11 · concatMap/sort/group',
  'builtin-scan-takewhile': '12 · scanl 嵌套流',
  'builtin-monad-context': '13 · fmap / >>= 上下文',
};

const formatExampleOptionLabel = (example: WorkspaceFile): string =>
  EXAMPLE_SHORT_LABELS[example.id] ??
  example.name.replace(/\.hs$/, '').replace(/^(\d+)_/, '$1 · ');

const activeBuiltInId = computed<string>(() => {
  return BUILTIN_STUDIO_FILES.some((b) => b.id === activeFile.value.id)
    ? activeFile.value.id
    : '';
});

const formatTimestamp = (): string => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
};

const persistWorkspaceNow = () => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_FILES_KEY, JSON.stringify(files.value));
    window.localStorage.setItem(STORAGE_ACTIVE_FILE_KEY, activeFileId.value);
  } catch {
    // Ignore localStorage quota / private mode errors
  }
};

const schedulePersistWorkspace = () => {
  if (persistDebounceTimer) globalThis.clearTimeout(persistDebounceTimer);
  persistDebounceTimer = globalThis.setTimeout(() => {
    persistWorkspaceNow();
  }, 240);
};

const scheduleStaticAnalysis = (source: string) => {
  if (staticDiagTimer) globalThis.clearTimeout(staticDiagTimer);
  staticDiagTimer = globalThis.setTimeout(() => {
    staticDiagnostics.value = analyzeStaticDiagnostics(source);
  }, 160);
};

const appendOutput = (entry: Omit<ConsoleOutputEntry, 'id' | 'timestamp'>) => {
  outputEntries.value.push({
    ...entry,
    id: nextOutputId++,
    timestamp: formatTimestamp(),
  });
  if (outputEntries.value.length > 80) {
    outputEntries.value = outputEntries.value.slice(-80);
  }
  bottomConsoleRef.value?.scrollOutputToBottom();
};

const extractPreambleLines = (source: string): string[] => {
  const lines = source.split('\n');
  const preamble: string[] = [];
  let inDefinition = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    if (/^module\s+/i.test(trimmed)) {
      inDefinition = false;
      continue;
    }
    const isIndented = /^\s+/.test(rawLine);
    if (isIndented) {
      if (inDefinition) preamble.push(rawLine);
      continue;
    }
    const isDecl =
      /^(?:import|data|newtype|type|class|instance|infix[lr]?)\b/.test(trimmed) ||
      /^[a-z_][a-zA-Z0-9_']*\s*::/.test(trimmed) ||
      /^[a-z_][a-zA-Z0-9_']*(?:\s+[^=\n]*)?=(?![=>])/.test(trimmed) ||
      /^let\s+/.test(trimmed);
    if (isDecl) {
      preamble.push(rawLine);
      inDefinition = true;
    } else {
      inDefinition = false;
    }
  }
  return preamble;
};

const parseGhciErrorDiagnostic = (stderrText: string): StudioDiagnostic => {
  const locMatch = stderrText.match(/:(\d+):(\d+):/);
  const lineOnlyMatch = !locMatch ? stderrText.match(/\bline\s+(\d+)/i) : null;
  const line = locMatch ? Number(locMatch[1]) : lineOnlyMatch ? Number(lineOnlyMatch[1]) : 1;
  const column = locMatch ? Number(locMatch[2]) : 1;

  let source: StudioDiagnostic['source'] = 'runtime';
  if (/parse error|lexical error|unexpected/i.test(stderrText)) {
    source = 'syntax';
  } else if (/couldn't match|no instance|not in scope|ambiguous type|type/i.test(stderrText)) {
    source = 'type';
  }

  return {
    id: `ghci-err-${Date.now()}`,
    severity: 'error',
    line: Number.isFinite(line) && line > 0 ? line : 1,
    column: Number.isFinite(column) && column > 0 ? column : 1,
    message: stderrText,
    suggestion: '请根据本地 GHCi 错误提示检查语法、类型签名或作用域定义。',
    source,
  };
};

const buildLocalGhciFallbackTrace = (
  exprLabel: string,
  value: string,
  inferredType: string,
  engineLabel: string,
): Pick<StudioEvalResult, 'vizKind' | 'vizTitle' | 'vizSubtitle' | 'stages' | 'steps'> => {
  const displayExpr = exprLabel.trim() || '(求值表达式)';
  return {
    vizKind: 'generic',
    vizTitle: `${engineLabel} 求值结果`,
    vizSubtitle: '由本地 GHCi 直接求值并同步到可视化舞台',
    stages: [],
    steps: [
      {
        index: 0,
        title: '提交求值表达式',
        rule: engineLabel,
        ruleKind: 'input',
        expression: displayExpr,
        operatorLabel: engineLabel,
        explanation: `已通过${engineLabel}对当前文件上下文与表达式完成求值。`,
      },
      {
        index: 1,
        title: '求值完成',
        rule: '最终结果',
        ruleKind: 'result',
        expression: value,
        operatorLabel: engineLabel,
        redex: {
          before: '',
          active: displayExpr,
          after: '',
          replacement: value,
        },
        transformDetail: `${displayExpr} ⇒ ${value}`,
        explanation: `${engineLabel}返回最终结果 ${value}${inferredType ? ` :: ${inferredType}` : ''}。`,
      },
    ],
  };
};

// --- File management ---
const handleSelectFile = (fileId: string, autoRun = true) => {
  if (renamingFileId.value && renamingFileId.value !== fileId) {
    cancelRename();
  }
  activeFileId.value = fileId;
  persistWorkspaceNow();
  staticDiagnostics.value = analyzeStaticDiagnostics(activeFile.value.content);
  if (autoRun) {
    void handleRun();
  }
};

const makeUniqueFileName = (baseStem: string): string => {
  const cleanStem = baseStem.replace(/\.hs$/i, '').replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '') || 'Scratch';
  let candidate = `${cleanStem}.hs`;
  let idx = 1;
  while (files.value.some((f) => f.name.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${cleanStem}${idx}.hs`;
    idx += 1;
  }
  return candidate;
};

const handleCreateNewFile = (customName?: string, initialContent?: string, runImmediately = false) => {
  const fileName = makeUniqueFileName(customName ?? 'Script');
  const content =
    initialContent ??
    `-- ${fileName} — Haskell 编程工作台\n-- 按 Ctrl+Enter 运行并可视化，Ctrl+S 保存\n\nmap (*2) [1, 2, 3]\n`;
  const newFile: WorkspaceFile = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: fileName,
    content,
    savedContent: content,
    builtIn: false,
    updatedAt: Date.now(),
  };
  files.value = [...files.value, newFile];
  activeFileId.value = newFile.id;
  leftTab.value = 'files';
  persistWorkspaceNow();
  staticDiagnostics.value = analyzeStaticDiagnostics(content);

  if (runImmediately) {
    void handleRun();
  } else {
    void nextTick(() => {
      editorRef.value?.focus();
    });
  }
};

const startRename = (file: WorkspaceFile) => {
  renamingFileId.value = file.id;
  renameDraft.value = file.name;
  void nextTick(() => {
    const input = activeRenameInputEl;
    if (input && typeof input.focus === 'function') {
      input.focus();
      const dotIdx = file.name.lastIndexOf('.');
      input.setSelectionRange(0, dotIdx > 0 ? dotIdx : file.name.length);
    }
  });
};

const commitRename = (file: WorkspaceFile) => {
  if (renamingFileId.value !== file.id) return;
  const trimmed = renameDraft.value.trim();
  renamingFileId.value = null;
  activeRenameInputEl = null;
  if (!trimmed) return;
  const normalized = /\.hs$/i.test(trimmed) ? trimmed : `${trimmed}.hs`;
  const duplicate = files.value.some(
    (f) => f.id !== file.id && f.name.toLowerCase() === normalized.toLowerCase(),
  );
  if (duplicate) return;
  file.name = normalized;
  file.updatedAt = Date.now();
  persistWorkspaceNow();
};

const cancelRename = () => {
  renamingFileId.value = null;
  activeRenameInputEl = null;
  renameDraft.value = '';
};

const handleDeleteOrResetFile = (file: WorkspaceFile) => {
  if (file.builtIn) {
    const canonical = BUILTIN_STUDIO_FILES.find((b) => b.id === file.id);
    if (!canonical) return;
    file.content = canonical.content;
    file.savedContent = canonical.content;
    file.name = canonical.name;
    file.updatedAt = Date.now();
    persistWorkspaceNow();
    if (activeFile.value.id === file.id) {
      staticDiagnostics.value = analyzeStaticDiagnostics(file.content);
      void handleRun();
    }
    return;
  }

  const nextFiles = files.value.filter((f) => f.id !== file.id);
  if (nextFiles.length === 0) return;
  const wasActive = activeFileId.value === file.id;
  files.value = nextFiles;
  if (wasActive) {
    activeFileId.value = nextFiles[0]!.id;
    staticDiagnostics.value = analyzeStaticDiagnostics(activeFile.value.content);
    void handleRun();
  }
  persistWorkspaceNow();
};

const handleResetActiveFile = () => {
  const file = activeFile.value;
  const canonical = BUILTIN_STUDIO_FILES.find((b) => b.id === file.id);
  if (canonical) {
    file.content = canonical.content;
    file.savedContent = canonical.content;
  } else {
    file.content = file.savedContent;
  }
  file.updatedAt = Date.now();
  persistWorkspaceNow();
  staticDiagnostics.value = analyzeStaticDiagnostics(file.content);
  void handleRun();
};

const handleLoadBuiltInExample = (event: Event) => {
  const target = event.target as HTMLSelectElement;
  const selectedId = target.value;
  if (!selectedId) return;
  const existing = files.value.find((f) => f.id === selectedId);
  if (existing) {
    handleSelectFile(existing.id, true);
  } else {
    const builtIn = BUILTIN_STUDIO_FILES.find((b) => b.id === selectedId);
    if (builtIn) {
      files.value = [...files.value, { ...builtIn }];
      handleSelectFile(builtIn.id, true);
    }
  }
};

// --- Snippets ---
const handleInsertSnippet = (snippet: CodeSnippetTemplate) => {
  if (editorRef.value) {
    editorRef.value.insertAtCursor(snippet.code);
    editorRef.value.focus();
  } else {
    const file = activeFile.value;
    const sep = file.content.endsWith('\n') || !file.content ? '' : '\n\n';
    file.content = `${file.content}${sep}${snippet.code}`;
    schedulePersistWorkspace();
    scheduleStaticAnalysis(file.content);
  }
};

const handleOpenSnippetInNewFile = (snippet: CodeSnippetTemplate) => {
  const stem = snippet.id.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Snippet';
  const header = `-- ${snippet.title}：${snippet.description}\n${snippet.code}\n`;
  handleCreateNewFile(stem, header, true);
};

// --- Editor bindings ---
const handleCodeChange = (nextCode: string) => {
  activeFile.value.content = nextCode;
  activeFile.value.updatedAt = Date.now();
  schedulePersistWorkspace();
  scheduleStaticAnalysis(nextCode);
};

const handleCursorChange = (pos: { line: number; column: number }) => {
  cursorPos.value = pos;
};

const handleSave = () => {
  const file = activeFile.value;
  file.savedContent = file.content;
  file.updatedAt = Date.now();
  persistWorkspaceNow();

  saveToastVisible.value = true;
  if (saveToastTimer) globalThis.clearTimeout(saveToastTimer);
  saveToastTimer = globalThis.setTimeout(() => {
    saveToastVisible.value = false;
  }, 1800);
};

const focusDiagnosticLocation = (diag: StudioDiagnostic) => {
  editorRef.value?.focusLocation(diag.line, diag.column);
};

// --- Manual-only local GHCi health probe (NEVER runs automatically) ---
const handleManualProbeLocalGhci = async () => {
  if (probingLocal.value) return;
  probingLocal.value = true;
  localProbeFeedback.value = null;
  try {
    const status = await probeGhciHealth(1200);
    localHealth.value = status;
    if (status.bridgeOnline) {
      engineMode.value = 'local-ghci';
      localProbeFeedback.value = status.localGhciAvailable
        ? `已连接本地 GHCi${status.ghcVersion ? ` (GHC ${status.ghcVersion})` : ''}`
        : '已连接本地代理（Haskell Playground 模式）';
    } else {
      engineMode.value = 'browser-studio';
      localProbeFeedback.value = '未检测到本地 GHCi 代理，已保持浏览器纯引擎。';
    }
  } finally {
    probingLocal.value = false;
  }
};

// --- Execution ---
const handleRun = async () => {
  if (running.value) return;
  const file = activeFile.value;
  const source = file.content;

  running.value = true;
  try {
    // Always run our zero-network browser evaluator & step tracer first
    const studioRes = evaluateStudioSource(source);
    let finalRes: StudioEvalResult = studioRes;

    // Optional manual local GHCi override when explicitly enabled by the user
    if (engineMode.value === 'local-ghci' && localHealth.value.bridgeOnline) {
      const ghciRes = await evaluateHaskell(source, {
        command: 'eval',
        preferredMode: localHealth.value.localGhciAvailable ? 'local-ghci' : 'haskell-playground',
        health: localHealth.value,
      });

      if (ghciRes.ok) {
        const ghciVal = ghciRes.stdout.trim();
        const resolvedVal = ghciVal || studioRes.value;
        const resolvedType = ghciRes.inferredType || studioRes.inferredType || 'a';
        const resolvedEngine =
          ghciRes.engine === 'builtin-offline' ? 'browser-studio' : ghciRes.engine;
        const needsFallbackTrace =
          !studioRes.ok ||
          studioRes.steps.length === 0 ||
          (ghciVal !== '' && ghciVal !== studioRes.value.trim());

        const fallbackTrace = needsFallbackTrace
          ? buildLocalGhciFallbackTrace(
              studioRes.expressionEvaluated && studioRes.expressionEvaluated !== '(definitions)'
                ? studioRes.expressionEvaluated
                : file.name,
              resolvedVal,
              resolvedType,
              resolvedEngine === 'haskell-playground' ? 'Playground GHC' : '本地 GHCi',
            )
          : {};

        finalRes = {
          ...studioRes,
          ...fallbackTrace,
          ok: true,
          value: resolvedVal,
          inferredType: resolvedType,
          elapsedMs: ghciRes.elapsedMs,
          engine: resolvedEngine,
          diagnostics: [],
        };
      } else {
        const stderrText = ghciRes.stderr.trim();
        const ghciDiagnostics: StudioDiagnostic[] = stderrText
          ? [parseGhciErrorDiagnostic(stderrText)]
          : studioRes.diagnostics.length > 0
            ? studioRes.diagnostics
            : [
                {
                  id: `ghci-err-${Date.now()}`,
                  severity: 'error',
                  line: 1,
                  column: 1,
                  message: '本地 GHCi 求值失败',
                  suggestion: '请检查表达式语法或类型签名。',
                  source: 'runtime',
                },
              ];

        finalRes = {
          ...studioRes,
          ok: false,
          steps: [],
          stages: [],
          elapsedMs: ghciRes.elapsedMs,
          engine: ghciRes.engine === 'builtin-offline' ? 'browser-studio' : ghciRes.engine,
          diagnostics: ghciDiagnostics,
        };
      }
    }

    evalResult.value = finalRes;
    lastEvaluatedFileId.value = file.id;
    lastEvaluatedContent.value = source;
    staticDiagnostics.value = analyzeStaticDiagnostics(source);
    currentStepIndex.value = 0;

    if (finalRes.ok) {
      appendOutput({
        kind: 'result',
        title: `${file.name} · ${finalRes.expressionEvaluated || '求值完成'}`,
        body: finalRes.value,
        inferredType: finalRes.inferredType,
        elapsedMs: finalRes.elapsedMs,
      });
      if (bottomTab.value === 'problems' && mergedDiagnostics.value.length === 0) {
        bottomTab.value = 'output';
      }
    } else {
      const firstDiag = finalRes.diagnostics[0];
      appendOutput({
        kind: 'error',
        title: `${file.name} · 求值诊断`,
        body: firstDiag
          ? `第 ${firstDiag.line} 行第 ${firstDiag.column} 列：${firstDiag.message}`
          : '代码存在语法或求值错误，请查看 Problems 面板。',
        elapsedMs: finalRes.elapsedMs,
      });
      if (bottomTab.value !== 'repl') {
        bottomTab.value = 'problems';
      }
      if (bottomCollapsed.value) {
        bottomCollapsed.value = false;
      }
    }
  } finally {
    running.value = false;
  }
};

const handleCopyResult = async () => {
  if (!evalResult.value?.value) return;
  try {
    await navigator.clipboard.writeText(evalResult.value.value);
    copiedResult.value = true;
    globalThis.setTimeout(() => {
      copiedResult.value = false;
    }, 1500);
  } catch {
    // Ignore clipboard failure
  }
};

// --- REPL (persistent 'workbench-repl' session + optional local GHCi routing) ---
const handleReplReset = () => {
  resetReplSession(WORKBENCH_REPL_SESSION_ID);
  replEntries.value.push({
    id: nextReplId++,
    expr: ':reset',
    ok: true,
    value: '已重置持久化 REPL 会话绑定（已清除先前的 let 定义）。',
    elapsedMs: 0,
    timestamp: formatTimestamp(),
    engineLabel: currentEngineLabel.value,
    isSystemNotice: true,
  });
  if (replEntries.value.length > 60) {
    replEntries.value = replEntries.value.slice(-60);
  }
  bottomConsoleRef.value?.scrollReplToBottom();
};

const handleReplSubmit = async (rawExpr: string) => {
  const expr = rawExpr.trim();
  if (!expr || replRunning.value) return;

  if (/^:(?:reset|reload|r)$/i.test(expr)) {
    handleReplReset();
    return;
  }

  replRunning.value = true;
  try {
    if (engineMode.value === 'local-ghci' && localHealth.value.bridgeOnline) {
      const preamble = extractPreambleLines(activeFile.value.content);
      const ghciRes = await evaluateHaskell(expr, {
        preferredMode: localHealth.value.localGhciAvailable ? 'local-ghci' : 'haskell-playground',
        health: localHealth.value,
        sessionId: WORKBENCH_REPL_SESSION_ID,
        preamble,
      });
      const engineLabel =
        ghciRes.engine === 'local-ghci'
          ? '本地 GHCi'
          : ghciRes.engine === 'haskell-playground'
            ? 'Playground GHC'
            : '纯引擎';

      replEntries.value.push({
        id: nextReplId++,
        expr,
        ok: ghciRes.ok,
        value: ghciRes.stdout.trim() || (ghciRes.ok ? '()' : ''),
        inferredType: ghciRes.inferredType,
        error: ghciRes.ok ? undefined : ghciRes.stderr.trim() || '求值失败',
        elapsedMs: ghciRes.elapsedMs,
        timestamp: formatTimestamp(),
        engineLabel,
      });
    } else {
      const res = evaluateReplExpression(expr, activeFile.value.content, {
        sessionId: WORKBENCH_REPL_SESSION_ID,
      });
      replEntries.value.push({
        id: nextReplId++,
        expr,
        ok: res.ok,
        value: res.value,
        inferredType: res.inferredType,
        error: res.error,
        elapsedMs: res.elapsedMs,
        timestamp: formatTimestamp(),
        engineLabel: '纯引擎',
      });
    }

    if (replEntries.value.length > 60) {
      replEntries.value = replEntries.value.slice(-60);
    }
  } finally {
    replRunning.value = false;
    bottomConsoleRef.value?.scrollReplToBottom();
  }
};

const handleClearBottom = (tab: 'output' | 'repl') => {
  if (tab === 'output') {
    outputEntries.value = [];
  } else if (tab === 'repl') {
    replEntries.value = [];
  }
};

// --- Incoming code handoff from chapters / GHCi drawer ---
const applyIncomingCode = (incoming: IncomingGhciCode) => {
  const trimmedCode = incoming.code.trim();
  if (!trimmedCode) return;

  // Route GHCi meta-commands (:t, :k, :info) directly to the bottom REPL instead of Scratch.hs
  if (/^:(?:t|type|k|kind|i|info)\b/i.test(trimmedCode)) {
    bottomTab.value = 'repl';
    bottomCollapsed.value = false;
    void nextTick(() => {
      bottomConsoleRef.value?.focusRepl();
      void handleReplSubmit(trimmedCode);
    });
    return;
  }

  const scratchId = 'user-incoming-scratch';
  const headerComment = incoming.label ? `-- 来自：${incoming.label}\n` : '';
  const content = `${headerComment}${trimmedCode}\n`;
  const existing = files.value.find((f) => f.id === scratchId);

  let targetFileId = scratchId;

  if (existing && isDirty(existing)) {
    // Preserve user's unsaved modifications in Scratch.hs by creating a new unique ScratchN.hs
    const newId = `user-incoming-scratch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    files.value = [
      ...files.value,
      {
        id: newId,
        name: makeUniqueFileName('Scratch'),
        content,
        savedContent: content,
        builtIn: false,
        description: incoming.label ?? '来自教材的代码片段',
        updatedAt: Date.now(),
      },
    ];
    targetFileId = newId;
  } else if (existing) {
    existing.content = content;
    existing.savedContent = content;
    existing.updatedAt = Date.now();
  } else {
    files.value = [
      ...files.value,
      {
        id: scratchId,
        name: makeUniqueFileName('Scratch'),
        content,
        savedContent: content,
        builtIn: false,
        description: incoming.label ?? '来自教材的代码片段',
        updatedAt: Date.now(),
      },
    ];
  }

  activeFileId.value = targetFileId;
  rightTab.value = 'visualizer';
  persistWorkspaceNow();
  staticDiagnostics.value = analyzeStaticDiagnostics(content);
  void nextTick(() => {
    void handleRun();
  });
};

watch(
  () => props.incomingCode?.nonce,
  (nonce) => {
    const incoming = props.incomingCode;
    if (!nonce || !incoming || nonce === lastHandledWorkbenchNonce) return;
    lastHandledWorkbenchNonce = nonce;
    applyIncomingCode(incoming);
  },
  { immediate: true },
);

const handleWorkbenchKeydown = (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    handleSave();
  }
};

const handleDocumentClick = (event: MouseEvent) => {
  if (!enginePopoverOpen.value) return;
  const target = event.target as HTMLElement | null;
  if (!target?.closest('.studio-engine-wrap')) {
    enginePopoverOpen.value = false;
  }
};

const diagnosticSourceLabel = (source: StudioDiagnostic['source']): string => {
  if (source === 'syntax') return '语法';
  if (source === 'type') return '类型';
  return '运行时';
};

const jumpToVisualizerStep = (stepIdx: number) => {
  currentStepIndex.value = stepIdx;
  rightTab.value = 'visualizer';
};

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
  staticDiagnostics.value = analyzeStaticDiagnostics(activeFile.value.content);
  // Immediately evaluate initial active file using 100% browser pure engine
  if (!evalResult.value) {
    void handleRun();
  }
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
  if (saveToastTimer) globalThis.clearTimeout(saveToastTimer);
  if (persistDebounceTimer) globalThis.clearTimeout(persistDebounceTimer);
  if (staticDiagTimer) globalThis.clearTimeout(staticDiagTimer);
});
</script>

<template>
  <div
    class="studio-workbench"
    :class="{ 'is-resizing': resizingBottom }"
    @keydown="handleWorkbenchKeydown"
  >
    <!-- ZONE 1: Left Sidebar — Files & Snippets -->
    <aside class="studio-left-pane" aria-label="工作区文件与代码片段">
      <div class="left-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="left-tab-btn"
          :class="{ 'is-active': leftTab === 'files' }"
          :aria-selected="leftTab === 'files'"
          @click="leftTab = 'files'"
        >
          <Files :size="13" />
          <span>文件</span>
          <span class="tab-count mono-num">{{ files.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="left-tab-btn"
          :class="{ 'is-active': leftTab === 'snippets' }"
          :aria-selected="leftTab === 'snippets'"
          @click="leftTab = 'snippets'"
        >
          <Code2 :size="13" />
          <span>片段</span>
          <span class="tab-count mono-num">{{ STUDIO_SNIPPETS.length }}</span>
        </button>
      </div>

      <!-- Files Panel -->
      <div v-if="leftTab === 'files'" class="left-panel-body">
        <div class="left-files-bar">
          <button
            type="button"
            class="new-file-btn"
            data-testid="studio-new-file"
            title="新建 Haskell 文件"
            @click="handleCreateNewFile()"
          >
            <Plus :size="13" />
            <span>新建</span>
          </button>
        </div>

        <ul class="file-tree-list" role="listbox" aria-label="Haskell 工作区文件">
          <li
            v-for="file in files"
            :key="file.id"
            class="file-row"
            :class="{ 'is-active': file.id === activeFile.id }"
            role="option"
            :aria-selected="file.id === activeFile.id"
            @click="handleSelectFile(file.id)"
          >
            <FileCode2 :size="14" class="file-icon" />

            <input
              v-if="renamingFileId === file.id"
              :ref="setRenameInputRef"
              v-model="renameDraft"
              type="text"
              class="file-rename-input mono-num"
              @click.stop
              @keydown.enter.prevent="commitRename(file)"
              @keydown.esc.prevent="cancelRename"
              @blur="commitRename(file)"
            />
            <span v-else class="file-name mono-num" :title="file.description || file.name">
              {{ file.name }}
            </span>

            <span
              v-if="isDirty(file)"
              class="file-dirty-dot"
              title="有未保存更改 (Ctrl+S 保存)"
              aria-label="未保存"
            />

            <div v-if="renamingFileId !== file.id" class="file-row-actions" @click.stop>
              <button
                type="button"
                class="file-action-btn"
                title="重命名"
                aria-label="重命名文件"
                @click="startRename(file)"
              >
                <Pencil :size="12" />
              </button>
              <button
                v-if="!file.builtIn"
                type="button"
                class="file-action-btn is-danger"
                title="删除文件"
                aria-label="删除文件"
                @click="handleDeleteOrResetFile(file)"
              >
                <Trash2 :size="12" />
              </button>
              <button
                v-else-if="isDirty(file)"
                type="button"
                class="file-action-btn"
                title="恢复内置示例原码"
                aria-label="恢复内置示例"
                @click="handleDeleteOrResetFile(file)"
              >
                <RotateCcw :size="12" />
              </button>
            </div>
          </li>
        </ul>
      </div>

      <!-- Snippets Panel -->
      <div v-else class="left-panel-body snippets-panel-body">
        <div class="snippet-search-wrap">
          <Search :size="13" class="snippet-search-icon" />
          <input
            v-model="snippetSearch"
            type="text"
            class="snippet-search-input"
            placeholder="筛选片段..."
            aria-label="筛选代码片段"
          />
          <button
            v-if="snippetSearch"
            type="button"
            class="snippet-search-clear"
            aria-label="清除搜索"
            @click="snippetSearch = ''"
          >
            <X :size="12" />
          </button>
        </div>

        <div class="snippets-scroll">
          <section
            v-for="group in groupedSnippets"
            :key="group.id"
            class="snippet-group"
          >
            <h3 class="snippet-group-title">{{ group.label }}</h3>
            <div class="snippet-cards">
              <article
                v-for="snippet in group.items"
                :key="snippet.id"
                class="snippet-card"
                :title="snippet.description"
              >
                <div class="snippet-card-head">
                  <span class="snippet-title">{{ snippet.title }}</span>
                </div>
                <pre class="snippet-code-preview mono-num">{{ snippet.code.split('\n')[0] }}</pre>
                <div class="snippet-actions">
                  <button
                    type="button"
                    class="snippet-act-btn"
                    title="插入到编辑器当前光标处"
                    @click="handleInsertSnippet(snippet)"
                  >
                    <CornerDownLeft :size="11" />
                    <span>插入</span>
                  </button>
                  <button
                    type="button"
                    class="snippet-act-btn is-accent"
                    title="新建 .hs 文件打开并立即运行"
                    @click="handleOpenSnippetInNewFile(snippet)"
                  >
                    <ExternalLink :size="11" />
                    <span>新文件</span>
                  </button>
                </div>
              </article>
            </div>
          </section>

          <p v-if="groupedSnippets.length === 0" class="snippets-empty">
            未找到匹配的代码片段。
          </p>
        </div>
      </div>
    </aside>

    <!-- ZONE 2 + ZONE 4: Center Main Column (Toolbar + Editor + Resizable Bottom Console) -->
    <section class="studio-center-pane" aria-label="代码编辑器与控制台">
      <!-- Top Single-Row Toolbar -->
      <header class="studio-toolbar">
        <div class="toolbar-file-meta">
          <span class="active-file-pill mono-num" :title="activeFile.name">
            <FileCode2 :size="13" class="pill-file-icon" />
            <span class="pill-file-name">{{ activeFile.name }}</span>
            <span
              v-if="activeFileIsDirty"
              class="toolbar-dirty-dot"
              title="有未保存修改"
            />
          </span>

          <Transition name="toast-fade">
            <span v-if="saveToastVisible" class="save-toast" role="status">
              <Check :size="12" />
              <span>已保存</span>
            </span>
          </Transition>
        </div>

        <div class="toolbar-actions">
          <label class="example-select-wrap" title="快速切换内置可视化示例">
            <span class="sr-only">示例代码快速加载</span>
            <select
              class="example-select"
              :value="activeBuiltInId"
              aria-label="示例代码快速加载"
              @change="handleLoadBuiltInExample"
            >
              <option value="" disabled>选择示例...</option>
              <option
                v-for="example in BUILTIN_STUDIO_FILES"
                :key="example.id"
                :value="example.id"
              >
                {{ formatExampleOptionLabel(example) }}
              </option>
            </select>
          </label>

          <button
            type="button"
            class="tb-btn tb-btn-ghost tb-btn-icon"
            :title="activeFile.builtIn ? '恢复当前示例初始代码' : '恢复到上次保存状态'"
            :aria-label="activeFile.builtIn ? '恢复当前示例初始代码' : '恢复到上次保存状态'"
            @click="handleResetActiveFile"
          >
            <RotateCcw :size="13" />
          </button>

          <button
            type="button"
            class="tb-btn tb-btn-secondary"
            title="保存当前文件 (Ctrl+S)"
            @click="handleSave"
          >
            <Save :size="13" />
            <span>保存</span>
          </button>

          <button
            type="button"
            class="tb-btn tb-btn-primary"
            :disabled="running"
            title="运行当前文件并更新可视化 (Ctrl+Enter)"
            data-testid="studio-run-btn"
            @click="handleRun"
          >
            <Play :size="13" />
            <span>{{ running ? '运行中' : '运行' }}</span>
            <kbd class="tb-kbd">⌃↵</kbd>
          </button>

          <!-- Engine Badge + Optional Manual Local GHCi Popover (ZERO auto-probe!) -->
          <div class="studio-engine-wrap">
            <button
              type="button"
              class="engine-pill"
              :class="{ 'is-local': engineMode === 'local-ghci' }"
              title="查看执行引擎或手动切换本地 GHCi 代理"
              @click.stop="enginePopoverOpen = !enginePopoverOpen"
            >
              <span class="engine-dot" aria-hidden="true" />
              <Laptop v-if="engineMode === 'local-ghci'" :size="12" />
              <Cpu v-else :size="12" />
              <span>{{ engineMode === 'local-ghci' ? '本地 GHCi' : '纯引擎' }}</span>
            </button>

            <div v-if="enginePopoverOpen" class="engine-popover" @click.stop>
              <div class="engine-popover-head">
                <span>执行引擎</span>
                <button
                  type="button"
                  class="engine-pop-close"
                  aria-label="关闭引擎设置"
                  @click="enginePopoverOpen = false"
                >
                  <X :size="12" />
                </button>
              </div>
              <p class="engine-popover-note">
                默认使用浏览器纯引擎，本地 GHCi 仅在手动检测后连接。
              </p>

              <div class="engine-mode-choices">
                <button
                  type="button"
                  class="engine-choice-btn"
                  :class="{ 'is-selected': engineMode === 'browser-studio' }"
                  @click="engineMode = 'browser-studio'"
                >
                  <Cpu :size="13" />
                  <span>浏览器纯引擎（默认）</span>
                  <Check v-if="engineMode === 'browser-studio'" :size="12" class="choice-check" />
                </button>

                <button
                  type="button"
                  class="engine-choice-btn"
                  :class="{ 'is-selected': engineMode === 'local-ghci' }"
                  :disabled="!localHealth.bridgeOnline"
                  @click="engineMode = 'local-ghci'"
                >
                  <Laptop :size="13" />
                  <span>本地 GHCi{{ localHealth.bridgeOnline ? '' : '（未连接）' }}</span>
                  <Check v-if="engineMode === 'local-ghci'" :size="12" class="choice-check" />
                </button>
              </div>

              <button
                type="button"
                class="engine-probe-action"
                :disabled="probingLocal"
                @click="handleManualProbeLocalGhci"
              >
                <RefreshCw :size="12" :class="{ 'is-spinning': probingLocal }" />
                <span>{{ probingLocal ? '正在检测本地代理...' : '手动检测本地 GHCi 代理' }}</span>
              </button>

              <p v-if="localProbeFeedback" class="engine-probe-feedback">
                {{ localProbeFeedback }}
              </p>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Haskell Code Editor -->
      <div class="studio-editor-host">
        <HaskellEditor
          ref="editorRef"
          :model-value="activeFile.content"
          :diagnostics="mergedDiagnostics"
          :completions="allCompletions"
          @update:model-value="handleCodeChange"
          @run="handleRun"
          @save="handleSave"
          @cursor-change="handleCursorChange"
        />
      </div>

      <!-- ZONE 4: Bottom Console / Output / Problems / REPL -->
      <StudioBottomConsole
        ref="bottomConsoleRef"
        v-model:active-tab="bottomTab"
        v-model:collapsed="bottomCollapsed"
        v-model:height="bottomPaneHeight"
        :cursor-pos="cursorPos"
        :output-entries="outputEntries"
        :diagnostics="mergedDiagnostics"
        :repl-entries="replEntries"
        :engine-label="currentEngineLabel"
        :repl-running="replRunning"
        @resizing-change="resizingBottom = $event"
        @clear="handleClearBottom"
        @focus-diagnostic="focusDiagnosticLocation"
        @submit-repl="handleReplSubmit"
        @reset-repl="handleReplReset"
      />
    </section>

    <!-- ZONE 3: Right Pane — Evaluation Visualizer + Result & Explanation -->
    <aside class="studio-right-pane" aria-label="可视化求值与结果解释">
      <header class="right-header">
        <div class="right-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="right-tab-btn"
            :class="{ 'is-active': rightTab === 'visualizer' }"
            :aria-selected="rightTab === 'visualizer'"
            @click="rightTab = 'visualizer'"
          >
            <Sparkles :size="13" />
            <span>可视化</span>
          </button>
          <button
            type="button"
            role="tab"
            class="right-tab-btn"
            :class="{ 'is-active': rightTab === 'explanation' }"
            :aria-selected="rightTab === 'explanation'"
            @click="rightTab = 'explanation'"
          >
            <FileText :size="13" />
            <span>结果与解释</span>
            <span
              v-if="evalResult && !evalResult.ok"
              class="right-err-dot"
              aria-label="包含错误"
            />
          </button>
        </div>
      </header>

      <!-- Compact Single-Row Result & Type Ribbon -->
      <div v-if="rightTab === 'visualizer' && evalResult" class="viz-summary-strip">
        <template v-if="evalResult.ok">
          <div class="summary-value-row mono-num">
            <span class="summary-val" :title="evalResult.value">{{ evalResult.value }}</span>
            <span class="summary-type" :title="evalResult.inferredType">
              :: {{ evalResult.inferredType }}
            </span>
          </div>
          <span class="summary-meta mono-num">
            {{ evalResult.steps.length }} 步 · {{ evalResult.elapsedMs }} ms
          </span>
        </template>
        <template v-else>
          <div class="summary-error-row">
            <div class="summary-error-text">
              <AlertCircle :size="13" class="summary-err-icon" />
              <span v-if="evalResult.diagnostics[0]">
                L{{ evalResult.diagnostics[0].line }}:{{ evalResult.diagnostics[0].column }} · {{ evalResult.diagnostics[0].message }}
              </span>
              <span v-else>求值失败，请查看错误诊断。</span>
            </div>
            <button
              v-if="evalResult.diagnostics[0]"
              type="button"
              class="summary-locate-btn"
              @click="focusDiagnosticLocation(evalResult.diagnostics[0])"
            >
              <Crosshair :size="12" />
              <span>定位</span>
            </button>
          </div>
        </template>
      </div>

      <!-- Tab 1: GSAP Evaluation Visualizer -->
      <div v-if="rightTab === 'visualizer'" class="right-pane-scroll viz-scroll">
        <EvaluationVisualizer
          :result="evalResult"
          :current-step-index="currentStepIndex"
          @update:current-step-index="currentStepIndex = $event"
        />
      </div>

      <!-- Tab 2: Result & Semantic Explanation -->
      <div v-else class="right-pane-scroll explanation-scroll">
        <div v-if="!evalResult" class="explanation-empty">
          运行当前文件后显示求值结果与逐步解释。
        </div>

        <!-- Successful Result & Step Explanations -->
        <template v-else-if="evalResult.ok">
          <div class="result-card">
            <div class="result-value-wrap">
              <pre class="result-value-block mono-num">{{ evalResult.value }}</pre>
              <button
                type="button"
                class="copy-result-btn"
                title="复制求值结果"
                @click="handleCopyResult"
              >
                <Check v-if="copiedResult" :size="12" />
                <Copy v-else :size="12" />
                <span>{{ copiedResult ? '已复制' : '复制' }}</span>
              </button>
            </div>
            <div class="result-metrics-grid">
              <div class="metric-box">
                <span class="metric-label">推导类型</span>
                <span class="metric-val mono-num">{{ evalResult.inferredType }}</span>
              </div>
              <div class="metric-box">
                <span class="metric-label">归约步数</span>
                <span class="metric-val mono-num">{{ evalResult.steps.length }} 步</span>
              </div>
              <div class="metric-box">
                <span class="metric-label">求值耗时</span>
                <span class="metric-val mono-num">{{ evalResult.elapsedMs }} ms</span>
              </div>
            </div>
          </div>

          <section
            v-if="evalResult.stages && evalResult.stages.length >= 2"
            class="explain-stages-card"
            aria-label="多阶段数据流拆解"
          >
            <div class="explain-stages-head">
              <span class="explain-stages-title">
                <Layers :size="12" />
                <span>多阶段数据流拆解</span>
              </span>
              <span class="explain-stages-count mono-num">
                {{ evalResult.stages.length }} 阶段
              </span>
            </div>
            <div class="explain-stages-flow">
              <template v-for="(stage, sIdx) in evalResult.stages" :key="stage.id">
                <button
                  type="button"
                  class="explain-stage-pill"
                  :class="{
                    'is-active':
                      currentStepIndex >= stage.startStepIndex &&
                      currentStepIndex <= stage.endStepIndex,
                  }"
                  :title="`${stage.inputExpr} → ${stage.outputSummary}`"
                  @click="jumpToVisualizerStep(stage.startStepIndex)"
                >
                  <span class="explain-stage-name">
                    Stage {{ stage.stageIndex + 1 }} · {{ stage.label || stage.name }}
                  </span>
                  <span class="explain-stage-io mono-num">
                    {{ stage.outputSummary }}
                  </span>
                </button>
                <span
                  v-if="sIdx < evalResult.stages.length - 1"
                  class="explain-stage-arrow"
                  aria-hidden="true"
                >
                  →
                </span>
              </template>
            </div>
          </section>

          <section class="steps-explain-section">
            <div class="steps-explain-head">
              <h3>逐步语义解释</h3>
            </div>

            <ol class="steps-explain-list">
              <li
                v-for="(step, idx) in evalResult.steps"
                :key="step.index"
                class="explain-step-card"
                :class="{ 'is-current': idx === currentStepIndex }"
                @click="currentStepIndex = idx"
              >
                <div class="explain-step-top">
                  <span class="explain-step-num mono-num">#{{ idx + 1 }}</span>
                  <span
                    v-if="
                      evalResult.stages &&
                      evalResult.stages.length >= 2 &&
                      step.stageIndex !== undefined
                    "
                    class="explain-step-stage mono-num"
                  >
                    S{{ step.stageIndex + 1 }}
                  </span>
                  <span class="explain-step-title">{{ step.title }}</span>
                  <span class="explain-step-rule">{{ step.rule }}</span>
                  <button
                    type="button"
                    class="explain-jump-btn"
                    title="在可视化动画中查看此步"
                    @click.stop="jumpToVisualizerStep(idx)"
                  >
                    <Play :size="10" />
                    <span>动画</span>
                  </button>
                </div>
                <code class="explain-step-expr mono-num">{{ step.expression }}</code>
                <p class="explain-step-body">{{ step.explanation }}</p>
              </li>
            </ol>
          </section>
        </template>

        <!-- Error Diagnostics & Locate-in-Editor -->
        <template v-else>
          <div class="error-diag-stack">
            <div class="error-banner-head">
              <AlertCircle :size="16" class="error-banner-icon" />
              <div>
                <h3 class="error-banner-title">代码求值未通过</h3>
                <p class="error-banner-sub">
                  共 {{ evalResult.diagnostics.length }} 处问题，点击下方定位至出错行。
                </p>
              </div>
            </div>

            <article
              v-for="diag in evalResult.diagnostics"
              :key="diag.id"
              class="error-diag-card"
            >
              <div class="error-diag-meta">
                <span class="error-diag-source">{{ diagnosticSourceLabel(diag.source) }}错误</span>
                <span class="error-diag-loc mono-num">
                  第 {{ diag.line }} 行 · 第 {{ diag.column }} 列
                </span>
              </div>
              <p class="error-diag-msg">{{ diag.message }}</p>
              <p v-if="diag.suggestion" class="error-diag-tip">
                <strong>修复建议：</strong>{{ diag.suggestion }}
              </p>
              <button
                type="button"
                class="locate-error-btn"
                @click="focusDiagnosticLocation(diag)"
              >
                <Crosshair :size="13" />
                <span>定位到错误行 (Ln {{ diag.line }}, Col {{ diag.column }})</span>
              </button>
            </article>
          </div>
        </template>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.studio-workbench {
  --studio-left-w: 208px;
  --studio-right-w: 556px;

  width: 100%;
  height: calc(100vh - var(--header-height));
  display: grid;
  grid-template-columns: var(--studio-left-w) minmax(0, 1fr) var(--studio-right-w);
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
}

.studio-workbench.is-resizing {
  user-select: none;
  cursor: ns-resize;
}

@media (max-width: 1360px) {
  .studio-workbench {
    --studio-left-w: 194px;
    --studio-right-w: 472px;
  }
}

/* ===========================
   ZONE 1: Left Sidebar
   =========================== */
.studio-left-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background-color: var(--bg-surface);
  border-right: 1px solid var(--border-subtle);
  overflow: hidden;
}

.left-tabs {
  height: 36px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  flex-shrink: 0;
}

.left-tab-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  min-width: 0;
  padding: 0 0.25rem;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
}

.left-tab-btn:hover {
  color: var(--ink-primary);
  background-color: var(--bg-elevated);
}

.left-tab-btn.is-active {
  color: var(--accent);
  border-bottom-color: var(--accent);
  background-color: var(--bg-surface);
}

.tab-count {
  font-size: 0.65rem;
  font-weight: 500;
  color: var(--ink-muted);
  opacity: 0.76;
  white-space: nowrap;
}

.left-panel-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.left-files-bar {
  padding: 0.36rem 0.38rem 0.22rem;
  flex-shrink: 0;
}

.new-file-btn {
  width: 100%;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.24rem;
  padding: 0 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-secondary);
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.new-file-btn:hover {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.file-tree-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  list-style: none;
  margin: 0;
  padding: 0.16rem 0.32rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.36rem 0.4rem;
  border-radius: var(--radius-sm);
  color: var(--ink-secondary);
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.file-row:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.file-row.is-active {
  background-color: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.file-icon {
  flex-shrink: 0;
  opacity: 0.8;
}

.file-name {
  flex: 1;
  min-width: 0;
  font-size: 0.74rem;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-rename-input {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 0.32rem;
  border-radius: 3px;
  border: 1px solid var(--accent);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.75rem;
  outline: none;
}

.file-dirty-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background-color: var(--semantic-warn);
  flex-shrink: 0;
}

.file-row-actions {
  display: none;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.file-row:hover .file-row-actions,
.file-row.is-active .file-row-actions {
  display: inline-flex;
}

.file-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.file-action-btn:hover {
  background-color: var(--bg-surface);
  color: var(--ink-primary);
}

.file-action-btn.is-danger:hover {
  color: var(--semantic-error);
  background-color: var(--semantic-error-soft);
}

/* Snippets Panel */
.snippet-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0.45rem 0.55rem;
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.snippet-search-icon {
  position: absolute;
  left: 0.95rem;
  color: var(--ink-muted);
  pointer-events: none;
}

.snippet-search-input {
  width: 100%;
  height: 28px;
  padding: 0 1.65rem 0 1.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.74rem;
  outline: none;
}

.snippet-search-input:focus {
  border-color: var(--accent);
}

.snippet-search-clear {
  position: absolute;
  right: 0.85rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.snippets-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.5rem 0.52rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.snippet-group {
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
}

.snippet-group-title {
  font-size: 0.69rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--accent);
  padding: 0 0.15rem;
}

.snippet-cards {
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
}

.snippet-card {
  padding: 0.42rem 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.26rem;
}

.snippet-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}

.snippet-title {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-primary);
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.snippet-code-preview {
  margin: 0;
  padding: 0.24rem 0.38rem;
  border-radius: 4px;
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-size: 0.68rem;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.snippet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.28rem;
  margin-top: 0.1rem;
}

.snippet-act-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.22rem;
  height: 24px;
  padding: 0 0.32rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.68rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.12s ease, color 0.12s ease, background-color 0.12s ease;
}

.snippet-act-btn:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.snippet-act-btn.is-accent {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.snippet-act-btn.is-accent:hover {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

.snippets-empty {
  padding: 1.2rem 0.5rem;
  text-align: center;
  font-size: 0.76rem;
  color: var(--ink-muted);
}

/* ===========================
   ZONE 2: Center Main Pane
   =========================== */
.studio-center-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background-color: var(--bg-canvas);
}

.studio-toolbar {
  height: 40px;
  padding: 0 0.62rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: nowrap;
  gap: 0.45rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  flex-shrink: 0;
  min-width: 0;
}

.toolbar-file-meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}

.active-file-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.pill-file-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.pill-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbar-dirty-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background-color: var(--semantic-warn);
  flex-shrink: 0;
}

.save-toast {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.14rem 0.44rem;
  border-radius: 999px;
  background-color: var(--semantic-ok-soft);
  color: var(--semantic-ok);
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.18s ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 0.3rem;
  flex-shrink: 0;
}

.example-select-wrap {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.example-select {
  height: 26px;
  line-height: 24px;
  max-width: 148px;
  padding: 0 0.4rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-secondary);
  font-size: 0.71rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  outline: none;
}

.example-select:focus {
  border-color: var(--accent);
}

@media (max-width: 1360px) {
  .example-select {
    max-width: 126px;
  }
}

@media (max-width: 1340px) {
  .tb-kbd {
    display: none;
  }
}

.tb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.24rem;
  height: 26px;
  padding: 0 0.48rem;
  border-radius: var(--radius-sm);
  font-size: 0.73rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.tb-btn-icon {
  width: 26px;
  padding: 0;
}

.tb-btn-ghost {
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
}

.tb-btn-ghost:hover {
  background-color: var(--bg-elevated);
  border-color: var(--border-subtle);
  color: var(--ink-primary);
}

.tb-btn-secondary {
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
}

.tb-btn-secondary:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.tb-btn-primary {
  border: 1px solid var(--accent);
  background-color: var(--accent);
  color: var(--accent-contrast);
  padding: 0 0.6rem;
}

.tb-btn-primary:hover:not(:disabled) {
  background-color: var(--accent-hover);
  border-color: var(--accent-hover);
}

.tb-btn-primary:disabled {
  opacity: 0.65;
  cursor: wait;
}

.tb-kbd {
  margin-left: 0.12rem;
  padding: 0.02rem 0.24rem;
  font-size: 0.62rem;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.14);
  color: inherit;
  min-width: auto;
}

/* Engine Popover */
.studio-engine-wrap {
  position: relative;
  flex-shrink: 0;
}

.engine-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  height: 26px;
  padding: 0 0.46rem;
  border-radius: 999px;
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.engine-pill.is-local {
  border-color: var(--semantic-info);
  background-color: var(--semantic-info-soft);
  color: var(--semantic-info);
}

.engine-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background-color: var(--semantic-ok);
  flex-shrink: 0;
}

.engine-pill.is-local .engine-dot {
  background-color: currentColor;
}

.engine-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 40;
  width: 274px;
  padding: 0.72rem 0.78rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  box-shadow: var(--shadow-float);
  display: flex;
  flex-direction: column;
  gap: 0.52rem;
}

.engine-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.engine-pop-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.engine-pop-close:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.engine-popover-note {
  font-size: 0.71rem;
  line-height: 1.46;
  color: var(--ink-muted);
}

.engine-mode-choices {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.engine-choice-btn {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  width: 100%;
  padding: 0.4rem 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-secondary);
  font-size: 0.73rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.engine-choice-btn.is-selected {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.engine-choice-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.choice-check {
  margin-left: auto;
}

.engine-probe-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.34rem;
  height: 30px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
}

.engine-probe-action:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.engine-probe-feedback {
  font-size: 0.7rem;
  line-height: 1.4;
  color: var(--ink-secondary);
}

.is-spinning {
  animation: studio-spin 0.85s linear infinite;
}

@keyframes studio-spin {
  to {
    transform: rotate(360deg);
  }
}

.studio-editor-host {
  flex: 1 1 0;
  min-height: 140px;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

/* ===========================
   ZONE 3: Right Pane
   =========================== */
.studio-right-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background-color: var(--bg-surface);
  border-left: 1px solid var(--border-subtle);
  overflow: hidden;
}

.right-header {
  height: 36px;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  flex-shrink: 0;
}

.right-tabs {
  height: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.right-tab-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.32rem;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
}

.right-tab-btn:hover {
  color: var(--ink-primary);
  background-color: var(--bg-elevated);
}

.right-tab-btn.is-active {
  color: var(--accent);
  border-bottom-color: var(--accent);
  background-color: var(--bg-surface);
}

.right-err-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background-color: var(--semantic-error);
}

/* Compact Single-Row Result & Type Ribbon above Visualizer */
.viz-summary-strip {
  min-height: 34px;
  padding: 0.32rem 0.72rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-shrink: 0;
  min-width: 0;
}

.summary-value-row {
  flex: 1 1 auto;
  display: flex;
  align-items: baseline;
  gap: 0.42rem;
  min-width: 0;
  overflow: hidden;
  font-size: 0.79rem;
}

.summary-val {
  flex: 0 1 auto;
  min-width: 0;
  font-weight: 700;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-type {
  flex: 1 2 auto;
  min-width: 0;
  font-size: 0.71rem;
  color: var(--accent);
  opacity: 0.88;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-meta {
  flex-shrink: 0;
  font-size: 0.68rem;
  color: var(--ink-muted);
  white-space: nowrap;
}

.summary-error-row {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.summary-error-text {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  min-width: 0;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--semantic-error);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-err-icon {
  flex-shrink: 0;
}

.summary-locate-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  padding: 0.18rem 0.48rem;
  border-radius: 4px;
  border: 1px solid var(--semantic-error);
  background-color: var(--semantic-error-soft);
  color: var(--semantic-error);
  font-size: 0.69rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
}

.summary-locate-btn:hover {
  background-color: var(--semantic-error);
  color: #fff;
}

.right-pane-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.viz-scroll {
  padding: 0.65rem 0.72rem 1rem;
}

.explanation-scroll {
  padding: 0.75rem 0.8rem 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.explanation-empty {
  padding: 1.5rem 0.5rem;
  text-align: center;
  font-size: 0.78rem;
  color: var(--ink-muted);
}

/* Result Card */
.result-card {
  padding: 0.65rem 0.72rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.result-value-wrap {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.52rem 0.6rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-code);
}

.copy-result-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.16rem 0.42rem;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background-color: rgba(255, 255, 255, 0.06);
  color: var(--ink-code);
  opacity: 0.78;
  font-size: 0.68rem;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: opacity 0.14s ease, border-color 0.14s ease;
}

.copy-result-btn:hover {
  opacity: 1;
  border-color: var(--accent);
}

.result-value-block {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0.04rem 0;
  background: transparent;
  color: var(--ink-code);
  font-size: 0.84rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.result-metrics-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 0.85fr) minmax(0, 0.9fr);
  gap: 0.42rem;
}

.metric-box {
  padding: 0.36rem 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
}

.metric-label {
  font-size: 0.65rem;
  color: var(--ink-muted);
}

.metric-val {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Multi-Stage Composite Breakdown in Explanation Tab */
.explain-stages-card {
  padding: 0.62rem 0.68rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  display: flex;
  flex-direction: column;
  gap: 0.46rem;
}

.explain-stages-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.explain-stages-title {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--accent);
}

.explain-stages-count {
  font-size: 0.66rem;
  font-weight: 600;
  padding: 0.06rem 0.36rem;
  border-radius: 999px;
  background-color: var(--bg-surface);
  color: var(--accent);
  border: 1px solid var(--accent-border);
}

.explain-stages-flow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.32rem;
}

.explain-stage-pill {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.08rem;
  max-width: 100%;
  padding: 0.3rem 0.48rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.explain-stage-pill:hover {
  border-color: var(--accent);
}

.explain-stage-pill.is-active {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

.explain-stage-name {
  font-size: 0.69rem;
  font-weight: 700;
  color: var(--accent);
  white-space: nowrap;
}

.explain-stage-io {
  font-size: 0.67rem;
  color: var(--ink-secondary);
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.explain-stage-arrow {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--accent);
  opacity: 0.75;
  flex-shrink: 0;
}

.explain-step-stage {
  font-size: 0.64rem;
  font-weight: 700;
  padding: 0.04rem 0.28rem;
  border-radius: 3px;
  background-color: var(--accent-soft);
  color: var(--accent);
  border: 1px solid var(--accent-border);
}

/* Step Explanations */
.steps-explain-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.steps-explain-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.steps-explain-head h3 {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.steps-explain-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.46rem;
}

.explain-step-card {
  padding: 0.56rem 0.64rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.explain-step-card:hover {
  border-color: var(--border-strong);
}

.explain-step-card.is-current {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.explain-step-top {
  display: flex;
  align-items: center;
  gap: 0.36rem;
  flex-wrap: wrap;
}

.explain-step-num {
  font-size: 0.67rem;
  font-weight: 700;
  padding: 0.04rem 0.32rem;
  border-radius: 3px;
  background-color: var(--bg-elevated);
  color: var(--ink-secondary);
}

.explain-step-card.is-current .explain-step-num {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

.explain-step-title {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.explain-step-rule {
  margin-left: auto;
  font-size: 0.66rem;
  color: var(--accent);
}

.explain-step-expr {
  display: block;
  padding: 0.26rem 0.42rem;
  border-radius: 4px;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  font-size: 0.73rem;
  color: var(--ink-primary);
  overflow-x: auto;
}

.explain-step-body {
  font-size: 0.74rem;
  line-height: 1.5;
  color: var(--ink-secondary);
}

.explain-jump-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.18rem;
  padding: 0.1rem 0.38rem;
  border-radius: 4px;
  border: 1px solid var(--accent-border);
  background-color: var(--bg-surface);
  color: var(--accent);
  font-size: 0.66rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.explain-jump-btn:hover {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

/* Error Diagnostics Stack */
.error-diag-stack {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.error-banner-head {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.62rem 0.7rem;
  border-radius: var(--radius-md);
  border: 1px solid rgba(166, 52, 52, 0.34);
  background-color: var(--semantic-error-soft);
}

.error-banner-icon {
  color: var(--semantic-error);
  flex-shrink: 0;
  margin-top: 2px;
}

.error-banner-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--semantic-error);
}

.error-banner-sub {
  margin-top: 0.16rem;
  font-size: 0.73rem;
  line-height: 1.45;
  color: var(--ink-secondary);
}

.error-diag-card {
  padding: 0.68rem 0.74rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.error-diag-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.error-diag-source {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.08rem 0.4rem;
  border-radius: 3px;
  background-color: var(--semantic-error);
  color: #fff;
}

.error-diag-loc {
  font-size: 0.71rem;
  color: var(--ink-muted);
}

.error-diag-msg {
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.48;
  color: var(--ink-primary);
}

.error-diag-tip {
  font-size: 0.74rem;
  line-height: 1.48;
  color: var(--ink-secondary);
  padding: 0.42rem 0.52rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-surface);
  border-left: 2px solid var(--accent);
}

.locate-error-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.34rem;
  height: 30px;
  padding: 0 0.65rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--semantic-error);
  background-color: var(--semantic-error);
  color: #fff;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.locate-error-btn:hover {
  filter: brightness(0.92);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
