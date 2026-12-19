<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import {
  Search,
  X,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Play,
  Terminal,
  Copy,
  Lightbulb,
  Code2,
  BookOpen,
  GitBranch,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  ListFilter,
  FileCode2,
  AlertCircle,
  Info,
  Shuffle,
  Eye,
  EyeOff,
  Trash2,
  Wand2,
  RefreshCw,
  History,
  ArrowRight,
  Columns2,
} from 'lucide-vue-next';
import {
  probeGhciHealth,
  evaluateHaskell,
  ENGINE_META,
  type GhciHealthStatus,
  type GhciEngineMode,
} from '../services/ghciEngine';
import { getChapterById } from '../data/chapters';
import type {
  H99Category,
  H99Dataset,
  H99Problem,
  ReductionScenarioId,
} from '../types/haskell';

const props = defineProps<{
  initialProblemId?: string | null;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'open-reduction', scenarioId: ReductionScenarioId): void;
}>();

type ProblemStatus = 'attempted' | 'solved';
type DifficultyFilter = 'all' | '*' | '**' | '***' | 'unrated';
type StatusFilter = 'all' | 'unsolved' | 'solved';

interface ParsedExampleCase {
  expr: string;
  expected: string;
  isTruncated: boolean;
  hasComments: boolean;
}

interface TestCaseOutcome {
  expr: string;
  expected: string;
  actual: string;
  matched: boolean;
  informational: boolean;
  inferredType?: string;
}

interface VerificationResult {
  kind: 'pass' | 'mismatch' | 'offline-checklist' | 'error' | 'empty';
  errorTag?: '语法或类型错误' | '结果不一致';
  headline: string;
  detail: string;
  engine?: GhciEngineMode;
  cases?: TestCaseOutcome[];
  stderr?: string;
}

const STATUS_STORAGE_KEY = 'haskell-v3-h99-status';
const DRAFTS_STORAGE_KEY = 'haskell-v3-h99-drafts';
const LAST_PROBLEM_STORAGE_KEY = 'haskell-v4-h99-last';

const REDUCTION_LABELS: Record<ReductionScenarioId, string> = {
  'lazy-sharing': '惰性求值与 Thunk 共享',
  'fold-comparison': "foldr vs foldl vs foldl' 归约对比",
  'monad-desugar': 'Monad >>= 与 do 语法去糖',
  'adt-zipper': '模式匹配与代数数据类型 / Zipper',
  'currying-compose': '柯里化与高阶函数组合 (.)',
  'infinite-fibs': '无穷流与共递归 (fibs)',
};

const SELF_CHECK_ITEMS = [
  {
    id: 'edge-cases',
    label: '边界条件完备',
    hint: '空列表 []、单元素 [x]、零/负数或空树 Empty 是否都已安全处理？',
  },
  {
    id: 'polymorphism',
    label: '类型签名最通用',
    hint: '是否避免写死 Int/Char，仅保留必需的类型类约束（如 Eq a）？',
  },
  {
    id: 'complexity',
    label: '复杂度与惰性安全',
    hint: "是否避免循环中左结合 (++) 退化为 O(n²)，或未严格化的 foldl 空间泄漏？",
  },
  {
    id: 'manual-trace',
    label: '手推示例一致',
    hint: '对照题目示例输入逐步等式归约，输出结构、类型与顺序是否完全一致？',
  },
] as const;

// Session-cached localhost GHCi health (never probes on non-localhost hosts)
let cachedLocalHealth: GhciHealthStatus | null = null;
let inflightHealthProbe: Promise<GhciHealthStatus> | null = null;

function isLocalHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

async function getSessionGhciHealth(): Promise<GhciHealthStatus> {
  if (!isLocalHost()) {
    return {
      bridgeOnline: false,
      detectedMode: 'builtin-offline',
      localGhciAvailable: false,
      checkedAt: Date.now(),
    };
  }
  if (cachedLocalHealth) return cachedLocalHealth;
  if (!inflightHealthProbe) {
    inflightHealthProbe = probeGhciHealth(1000).then((res) => {
      cachedLocalHealth = res;
      inflightHealthProbe = null;
      return res;
    });
  }
  return inflightHealthProbe;
}

// Dataset state
const dataset = ref<H99Dataset | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);

// Filters & selection
const selectedCategory = ref<H99Category | 'all'>('all');
const selectedDifficulty = ref<DifficultyFilter>('all');
const selectedStatusFilter = ref<StatusFilter>('all');
const searchQuery = ref('');
const selectedProblemId = ref<string>('1');
const mobileDrawerOpen = ref(false);

// Persisted progress & drafts
const statusMap = ref<Record<string, ProblemStatus>>({});
const draftsMap = ref<Record<string, string>>({});
const lastVisitedProblemId = ref<string | null>(null);

// Workspace interactive state
const hintLevelByProblem = ref<Record<string, number>>({});
const solutionsOpen = ref(false);
const compareSideBySide = ref(false);
const breakdownExpanded = ref(true);
const activeSolutionIndex = ref(0);
const verifying = ref(false);
const verifyResult = ref<VerificationResult | null>(null);
const checklistByProblem = ref<Record<string, Record<string, boolean>>>({});
const copiedKey = ref<string | null>(null);
const lastEngineStatus = ref<'unprobed' | 'online' | 'offline'>('unprobed');
const detectedGhciVersion = ref<string | undefined>(undefined);

const workspaceRef = ref<HTMLElement | null>(null);
const railListRef = ref<HTMLElement | null>(null);
const searchInputRef = ref<HTMLInputElement | null>(null);

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return fallback;
}

function saveStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private browsing errors
  }
}

function loadLastProblemId(): string | null {
  try {
    const raw = window.localStorage.getItem(LAST_PROBLEM_STORAGE_KEY);
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      const parsed = JSON.parse(trimmed);
      return typeof parsed === 'string' && parsed.trim() ? parsed.trim() : null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

function saveLastProblemId(id: string) {
  lastVisitedProblemId.value = id;
  try {
    window.localStorage.setItem(LAST_PROBLEM_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

function formatProblemCode(id: string): string {
  if (/^\d+$/.test(id)) {
    return `P${id.padStart(2, '0')}`;
  }
  return `P${id}`;
}

function difficultyLabel(diff: H99Problem['difficulty']): string {
  if (diff === '*') return '* 入门';
  if (diff === '**') return '** 进阶';
  if (diff === '***') return '*** 挑战';
  return '未标注';
}

function difficultyShort(diff: H99Problem['difficulty']): string {
  return diff ?? '—';
}

async function fetchDataset() {
  loading.value = true;
  loadError.value = null;
  try {
    const res = await fetch('/data/h99-problems.json', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`加载题库失败（HTTP ${res.status}）`);
    }
    const json = (await res.json()) as H99Dataset;
    if (!json || !Array.isArray(json.problems) || json.problems.length === 0) {
      throw new Error('题库数据格式异常或为空');
    }
    dataset.value = json;

    // Respect initialProblemId if provided
    if (props.initialProblemId) {
      selectProblemById(props.initialProblemId, true);
    } else if (!json.problems.some((p) => p.id === selectedProblemId.value)) {
      selectedProblemId.value = json.problems[0].id;
    }
  } catch (err) {
    loadError.value =
      err instanceof Error ? err.message : '无法加载 H-99 题库数据，请稍后重试。';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  statusMap.value = loadStorage<Record<string, ProblemStatus>>(STATUS_STORAGE_KEY, {});
  draftsMap.value = loadStorage<Record<string, string>>(DRAFTS_STORAGE_KEY, {});
  lastVisitedProblemId.value = loadLastProblemId();
  window.addEventListener('keydown', handleGlobalKeydown);
  fetchDataset();
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
});

const allProblems = computed<H99Problem[]>(() => dataset.value?.problems ?? []);

const solvedCount = computed(() => {
  let count = 0;
  for (const p of allProblems.value) {
    if (statusMap.value[p.id] === 'solved') count++;
  }
  return count;
});

const attemptedCount = computed(() => {
  let count = 0;
  for (const p of allProblems.value) {
    if (statusMap.value[p.id] === 'attempted') count++;
  }
  return count;
});

const progressPercent = computed(() => {
  const total = allProblems.value.length || 88;
  return Math.round((solvedCount.value / total) * 100);
});

const solvedCountByCategory = computed<Record<string, number>>(() => {
  const map: Record<string, number> = {};
  for (const p of allProblems.value) {
    if (statusMap.value[p.id] === 'solved') {
      map[p.category] = (map[p.category] ?? 0) + 1;
    }
  }
  return map;
});

const categoryBreakdown = computed(() => {
  const cats = dataset.value?.categories ?? [];
  return [...cats]
    .sort((a, b) => b.count - a.count)
    .map((cat) => {
      const solved = solvedCountByCategory.value[cat.id] ?? 0;
      const pct = cat.count > 0 ? Math.round((solved / cat.count) * 100) : 0;
      return {
        id: cat.id,
        labelZh: cat.labelZh,
        solved,
        total: cat.count,
        pct,
      };
    });
});

const DIFFICULTY_BUCKETS: {
  id: Exclude<DifficultyFilter, 'all'>;
  label: string;
}[] = [
  { id: '*', label: '* 入门' },
  { id: '**', label: '** 进阶' },
  { id: '***', label: '*** 挑战' },
  { id: 'unrated', label: '未标注' },
];

const difficultyBreakdown = computed(() => {
  const totals: Record<Exclude<DifficultyFilter, 'all'>, number> = {
    '*': 0,
    '**': 0,
    '***': 0,
    unrated: 0,
  };
  const solved: Record<Exclude<DifficultyFilter, 'all'>, number> = {
    '*': 0,
    '**': 0,
    '***': 0,
    unrated: 0,
  };
  for (const p of allProblems.value) {
    const bucket: Exclude<DifficultyFilter, 'all'> =
      p.difficulty === '*' || p.difficulty === '**' || p.difficulty === '***'
        ? p.difficulty
        : 'unrated';
    totals[bucket] += 1;
    if (statusMap.value[p.id] === 'solved') {
      solved[bucket] += 1;
    }
  }
  return DIFFICULTY_BUCKETS.map((b) => {
    const total = totals[b.id];
    const done = solved[b.id];
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return {
      id: b.id,
      label: b.label,
      solved: done,
      total,
      pct,
    };
  });
});

function toggleCategoryFilter(catId: H99Category) {
  selectedCategory.value = selectedCategory.value === catId ? 'all' : catId;
}

function toggleDifficultyFilter(diffId: Exclude<DifficultyFilter, 'all'>) {
  selectedDifficulty.value = selectedDifficulty.value === diffId ? 'all' : diffId;
}

const filteredProblems = computed<H99Problem[]>(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return allProblems.value.filter((p) => {
    if (selectedCategory.value !== 'all' && p.category !== selectedCategory.value) {
      return false;
    }
    if (selectedDifficulty.value !== 'all') {
      if (selectedDifficulty.value === 'unrated') {
        if (p.difficulty !== null) return false;
      } else if (p.difficulty !== selectedDifficulty.value) {
        return false;
      }
    }
    const st = statusMap.value[p.id];
    if (selectedStatusFilter.value === 'solved' && st !== 'solved') return false;
    if (selectedStatusFilter.value === 'unsolved' && st === 'solved') return false;

    if (query) {
      const code = formatProblemCode(p.id).toLowerCase();
      const haystack = [
        p.id.toLowerCase(),
        code,
        `p${p.id.toLowerCase()}`,
        p.title.toLowerCase(),
        p.zhSummary.toLowerCase(),
        p.category.toLowerCase(),
        p.categoryZh.toLowerCase(),
        p.signatures.join(' ').toLowerCase(),
        p.hints.keywords.join(' ').toLowerCase(),
      ].join(' ');
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
});

const activeProblem = computed<H99Problem | null>(() => {
  const found = allProblems.value.find((p) => p.id === selectedProblemId.value);
  return found ?? filteredProblems.value[0] ?? allProblems.value[0] ?? null;
});

const activeFilteredIndex = computed(() => {
  if (!activeProblem.value) return -1;
  return filteredProblems.value.findIndex((p) => p.id === activeProblem.value?.id);
});

const prevProblem = computed<H99Problem | null>(() => {
  const idx = activeFilteredIndex.value;
  if (idx > 0) return filteredProblems.value[idx - 1];
  return null;
});

const nextProblem = computed<H99Problem | null>(() => {
  const idx = activeFilteredIndex.value;
  if (idx >= 0 && idx < filteredProblems.value.length - 1) {
    return filteredProblems.value[idx + 1];
  }
  return null;
});

const resumeProblem = computed<H99Problem | null>(() => {
  const id = lastVisitedProblemId.value;
  if (!id) return null;
  return allProblems.value.find((p) => p.id === id) ?? null;
});

const recommendedNextProblem = computed<{ problem: H99Problem; outsideFilter: boolean } | null>(() => {
  const list = filteredProblems.value;
  if (list.length > 0) {
    const startIdx = activeFilteredIndex.value >= 0 ? activeFilteredIndex.value + 1 : 0;
    for (let offset = 0; offset < list.length; offset++) {
      const cand = list[(startIdx + offset) % list.length];
      if (statusMap.value[cand.id] !== 'solved' && cand.id !== activeProblem.value?.id) {
        return { problem: cand, outsideFilter: false };
      }
    }
    // If the only unsolved item in filter is the current problem, still pick the first unsolved in filter
    const firstInFilter = list.find((p) => statusMap.value[p.id] !== 'solved');
    if (firstInFilter) {
      return { problem: firstInFilter, outsideFilter: false };
    }
  }
  const fallback = allProblems.value.find((p) => statusMap.value[p.id] !== 'solved');
  return fallback ? { problem: fallback, outsideFilter: true } : null;
});

const firstMismatchCase = computed<TestCaseOutcome | null>(() => {
  if (!verifyResult.value || verifyResult.value.kind !== 'mismatch') return null;
  return verifyResult.value.cases?.find((c) => !c.matched) ?? null;
});

const currentDraft = computed<string>({
  get() {
    const id = activeProblem.value?.id;
    if (!id) return '';
    return draftsMap.value[id] ?? '';
  },
  set(val: string) {
    const id = activeProblem.value?.id;
    if (!id) return;
    draftsMap.value = { ...draftsMap.value, [id]: val };
    saveStorage(DRAFTS_STORAGE_KEY, draftsMap.value);
  },
});

const currentStatus = computed<ProblemStatus | null>(() => {
  const id = activeProblem.value?.id;
  if (!id) return null;
  return statusMap.value[id] ?? null;
});

const currentHintLevel = computed(() => {
  const id = activeProblem.value?.id;
  if (!id) return 0;
  return hintLevelByProblem.value[id] ?? 0;
});

const currentChecklist = computed<Record<string, boolean>>(() => {
  const id = activeProblem.value?.id;
  if (!id) return {};
  return checklistByProblem.value[id] ?? {};
});

const checkedChecklistCount = computed(() => {
  const map = currentChecklist.value;
  return SELF_CHECK_ITEMS.filter((item) => Boolean(map[item.id])).length;
});

function setProblemStatus(id: string, status: ProblemStatus | null) {
  const next = { ...statusMap.value };
  if (status === null) {
    delete next[id];
  } else {
    next[id] = status;
  }
  statusMap.value = next;
  saveStorage(STATUS_STORAGE_KEY, next);
}

function toggleSolved(id: string) {
  if (statusMap.value[id] === 'solved') {
    setProblemStatus(id, null);
  } else {
    setProblemStatus(id, 'solved');
  }
}

function markAttemptedIfUnsolved(id: string) {
  if (statusMap.value[id] !== 'solved') {
    setProblemStatus(id, 'attempted');
  }
}

function scrollRailToProblem(id: string) {
  nextTick(() => {
    const container = railListRef.value;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`[data-h99-id="${CSS.escape(id)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}

function selectProblemById(rawId: string, resetFiltersIfHidden = false) {
  const normalized = rawId.trim().replace(/^P0*/i, '') || rawId.trim();
  const match = allProblems.value.find(
    (p) =>
      p.id.toLowerCase() === rawId.trim().toLowerCase() ||
      p.id.toLowerCase() === normalized.toLowerCase() ||
      formatProblemCode(p.id).toLowerCase() === rawId.trim().toLowerCase(),
  );
  if (!match) return;

  selectedProblemId.value = match.id;
  saveLastProblemId(match.id);
  solutionsOpen.value = false;
  activeSolutionIndex.value = 0;
  verifyResult.value = null;
  mobileDrawerOpen.value = false;

  if (resetFiltersIfHidden) {
    const visible = filteredProblems.value.some((p) => p.id === match.id);
    if (!visible) {
      selectedCategory.value = 'all';
      selectedDifficulty.value = 'all';
      selectedStatusFilter.value = 'all';
      searchQuery.value = '';
    }
  }

  scrollRailToProblem(match.id);
  nextTick(() => {
    workspaceRef.value?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}

function handleResumeLast() {
  if (!resumeProblem.value) return;
  selectProblemById(resumeProblem.value.id, true);
}

function handleRecommendNext() {
  const rec = recommendedNextProblem.value;
  if (!rec) return;
  selectProblemById(rec.problem.id, rec.outsideFilter);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function isInsideOpenDialog(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement && target.closest('[role="dialog"]')) return true;
  return Boolean(document.querySelector('.shortcuts-dialog'));
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (isEditableElement(e.target) || isInsideOpenDialog(e.target)) return;

  if (
    (e.key === '[' && !e.metaKey && !e.ctrlKey && !e.altKey) ||
    (e.altKey && !e.metaKey && !e.ctrlKey && e.key === 'ArrowLeft')
  ) {
    if (prevProblem.value) {
      e.preventDefault();
      selectProblemById(prevProblem.value.id, false);
    }
    return;
  }

  if (
    (e.key === ']' && !e.metaKey && !e.ctrlKey && !e.altKey) ||
    (e.altKey && !e.metaKey && !e.ctrlKey && e.key === 'ArrowRight')
  ) {
    if (nextProblem.value) {
      e.preventDefault();
      selectProblemById(nextProblem.value.id, false);
    }
    return;
  }

  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    searchInputRef.value?.focus();
    searchInputRef.value?.select();
  }
}

watch(
  () => props.initialProblemId,
  (newId) => {
    if (!newId) return;
    if (dataset.value) {
      selectProblemById(newId, true);
    } else {
      selectedProblemId.value = newId;
    }
  },
  { immediate: true },
);

function resetAllFilters() {
  selectedCategory.value = 'all';
  selectedDifficulty.value = 'all';
  selectedStatusFilter.value = 'all';
  searchQuery.value = '';
}

function hasBalancedDelimiters(text: string): boolean {
  let paren = 0;
  let brack = 0;
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && (inStr || inChar)) {
      i++;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = text[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
      continue;
    }
    if (inStr || inChar) continue;
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '[') brack++;
    else if (ch === ']') brack--;
  }
  return paren <= 0 && brack <= 0 && !inStr && !inChar;
}

/** Parse `λ> expr` + expected output pairs from H-99 `examplesHaskell` blocks */
function parseHaskellExamples(examples: string[]): ParsedExampleCase[] {
  const cases: ParsedExampleCase[] = [];
  for (const block of examples) {
    const lines = block.split(/\r?\n/);
    let currentExprLines: string[] = [];
    let currentOutputLines: string[] = [];
    let readingExpr = false;

    const flush = () => {
      if (currentExprLines.length === 0) return;
      const expr = currentExprLines.join(' ').replace(/\s+/g, ' ').trim();
      const rawOut = currentOutputLines.join('\n').trim();
      if (expr) {
        cases.push({
          expr,
          expected: rawOut,
          isTruncated: /\.\.\./.test(rawOut) || /\(altogether\s+\d+/i.test(rawOut),
          hasComments: /(^|\n)\s*--/.test(rawOut),
        });
      }
      currentExprLines = [];
      currentOutputLines = [];
      readingExpr = false;
    };

    for (const rawLine of lines) {
      const promptMatch = rawLine.match(/^\s*(?:λ>|Prelude>|Main>|\*>)\s*(.*)$/);
      if (promptMatch) {
        flush();
        currentExprLines.push(promptMatch[1].trim());
        readingExpr = true;
        continue;
      }

      if (currentExprLines.length === 0) continue;

      const trimmed = rawLine.trim();
      if (readingExpr) {
        const joinedSoFar = currentExprLines.join(' ');
        const incomplete =
          !hasBalancedDelimiters(joinedSoFar) ||
          /[,$]$/.test(joinedSoFar.trim()) ||
          // Single identifier on prompt line followed by deeply indented argument (e.g. P12 `decodeModified\n [Multiple ...]`)
          (/^[a-zA-Z_'][a-zA-Z0-9_']*$/.test(joinedSoFar.trim()) && /^\s{2,}/.test(rawLine));
        if (incomplete && trimmed.length > 0) {
          currentExprLines.push(trimmed);
          continue;
        }
        readingExpr = false;
      }

      if (trimmed.length > 0 || currentOutputLines.length > 0) {
        currentOutputLines.push(rawLine);
      }
    }
    flush();
  }
  return cases;
}

const parsedActiveExamples = computed<ParsedExampleCase[]>(() => {
  if (!activeProblem.value) return [];
  return parseHaskellExamples(activeProblem.value.examplesHaskell);
});

/** Normalize Haskell Show output for fair comparison (collapse formatting whitespace outside strings) */
function normalizeHaskellOutput(raw: string): string {
  const trimmed = raw.trim();
  let out = '';
  let inStr = false;
  let inChar = false;
  let prevSpace = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && (inStr || inChar)) {
      out += ch + (trimmed[i + 1] ?? '');
      i++;
      prevSpace = false;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      out += ch;
      prevSpace = false;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = trimmed[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) {
        out += ch;
        prevSpace = false;
        continue;
      }
      inChar = !inChar;
      out += ch;
      prevSpace = false;
      continue;
    }
    if (inStr || inChar) {
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) {
      prevSpace = true;
      continue;
    }
    if (prevSpace && out.length > 0 && !'([,'.includes(out[out.length - 1]) && !')]},'.includes(ch)) {
      out += ' ';
    }
    prevSpace = false;
    out += ch;
  }
  return out;
}

/** Extract primary target function name from examples or signatures */
function inferPrimarySignature(problem: H99Problem): { name: string; signature: string } {
  const firstExpr = parsedActiveExamples.value[0]?.expr ?? '';
  const exprHeadMatch = firstExpr.match(/^([a-z_][a-zA-Z0-9_']*)\b/);
  const exprFn = exprHeadMatch ? exprHeadMatch[1] : null;

  if (exprFn) {
    const matchingSig = problem.signatures.find((s) =>
      new RegExp(`^${exprFn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*::`).test(s.trim()),
    );
    if (matchingSig) {
      return { name: exprFn, signature: matchingSig.trim().replace(/\s+/g, ' ') };
    }
  }

  const hintSig = (problem.hints.signature || problem.signatures[0] || '').trim();
  const sigMatch = hintSig.match(/^(\([^)]+\)|[a-z_][a-zA-Z0-9_']*)\s*::/);
  if (sigMatch) {
    return { name: sigMatch[1], signature: hintSig.replace(/\s+/g, ' ') };
  }

  return {
    name: exprFn ?? `solveP${problem.id}`,
    signature: exprFn ? `${exprFn} :: a -> a` : `solveP${problem.id} :: a -> a`,
  };
}

function fillSignatureTemplate() {
  const p = activeProblem.value;
  if (!p) return;
  const { name, signature } = inferPrimarySignature(p);
  const parts: string[] = [];
  if (p.definitions.length > 0) {
    parts.push(...p.definitions.map((d) => d.trim()));
    parts.push('');
  }
  parts.push(`-- ${formatProblemCode(p.id)}: ${p.title}`);
  parts.push(signature);
  parts.push(`${name} = undefined`);
  currentDraft.value = parts.join('\n');
  verifyResult.value = null;
}

function clearDraft() {
  currentDraft.value = '';
  verifyResult.value = null;
}

function handleEditorKeydown(e: KeyboardEvent) {
  if (e.key === 'Tab') {
    e.preventDefault();
    const target = e.target as HTMLTextAreaElement;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const val = currentDraft.value;
    currentDraft.value = `${val.slice(0, start)}  ${val.slice(end)}`;
    nextTick(() => {
      target.selectionStart = target.selectionEnd = start + 2;
    });
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    runVerification();
  }
}

function buildCombinedSource(problem: H99Problem, userCode: string, testExpr: string): string {
  const sections: string[] = [];
  // Prepend problem type definitions if user didn't already define them
  for (const def of problem.definitions) {
    const typeNameMatch = def.match(/^(?:data|type|newtype)\s+([A-Z][A-Za-z0-9_']*)/m);
    const alreadyDefined =
      typeNameMatch &&
      new RegExp(`^(?:data|type|newtype)\\s+${typeNameMatch[1]}\\b`, 'm').test(userCode);
    if (!alreadyDefined) {
      sections.push(def.trim());
    }
  }
  if (userCode.trim()) {
    sections.push(userCode.trim());
  }
  sections.push(testExpr.trim());
  return sections.join('\n');
}

function sendExampleToGhci(problem: H99Problem) {
  const cases = parseHaskellExamples(problem.examplesHaskell);
  const expr = cases[0]?.expr ?? problem.examplesHaskell[0] ?? '';
  const draft = currentDraft.value.trim();
  let payload = expr;
  if (draft && expr) {
    payload = buildCombinedSource(problem, draft, expr);
  } else if (problem.definitions.length > 0 && expr) {
    payload = `${problem.definitions.join('\n')}\n${expr}`;
  }
  emit('load-ghci', payload, `H-99 ${formatProblemCode(problem.id)} 示例`);
}

function sendDraftToGhci(problem: H99Problem) {
  const draft = currentDraft.value.trim();
  const cases = parseHaskellExamples(problem.examplesHaskell);
  const expr = cases[0]?.expr ?? '';
  const payload = draft
    ? expr
      ? buildCombinedSource(problem, draft, expr)
      : draft
    : expr || `-- H-99 ${formatProblemCode(problem.id)}: ${problem.title}`;
  emit('load-ghci', payload, `H-99 ${formatProblemCode(problem.id)} 草稿`);
}

function sendSolutionToGhci(problem: H99Problem, solCode: string, variantNum: number) {
  const cases = parseHaskellExamples(problem.examplesHaskell);
  const expr = cases[0]?.expr ?? '';
  const payload = expr ? buildCombinedSource(problem, solCode, expr) : solCode;
  emit('load-ghci', payload, `H-99 ${formatProblemCode(problem.id)} 解法 ${variantNum}`);
}

async function copyText(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null;
    }, 1600);
  } catch {
    // Clipboard unavailable
  }
}

function revealNextHint() {
  const id = activeProblem.value?.id;
  if (!id) return;
  const cur = hintLevelByProblem.value[id] ?? 0;
  if (cur < 3) {
    hintLevelByProblem.value = { ...hintLevelByProblem.value, [id]: cur + 1 };
  }
}

function resetHints() {
  const id = activeProblem.value?.id;
  if (!id) return;
  hintLevelByProblem.value = { ...hintLevelByProblem.value, [id]: 0 };
}

function toggleChecklistItem(itemId: string) {
  const id = activeProblem.value?.id;
  if (!id) return;
  const cur = checklistByProblem.value[id] ?? {};
  checklistByProblem.value = {
    ...checklistByProblem.value,
    [id]: { ...cur, [itemId]: !cur[itemId] },
  };
}

function cleanSolutionNote(note: string): string {
  return note
    .replace(/^==+\s*(.+?)\s*==+$/gm, '【$1】')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function needsFullGhc(code: string, problem: H99Problem): boolean {
  if (problem.specialKind === 'io-random') return true;
  if (/^\s*import\s+/m.test(code)) return true;
  if (/^\s*instance\s+/m.test(code)) return true;
  if (/^\s*class\s+/m.test(code)) return true;
  if (/\{-#\s*LANGUAGE/i.test(code)) return true;
  if (/\b(putStr|putStrLn|print|getStdGen|newStdGen|randomR|randomRIO|IO\b)/.test(code)) {
    return true;
  }
  return false;
}

function isSyntaxOrTypeError(stderr: string, problem: H99Problem): boolean {
  if (!stderr) return false;
  if (
    /语法错误|词法错误|类型错误|模式匹配语法错误|未闭合|无效的字符|Lambda 表达式|do 块|Parse error|Couldn't match|No instance for|Type mismatch|期望 Bool|期望 Enum|需要二元组|Exception:|divide by zero|negative index|求值步数超出上限/i.test(
      stderr,
    )
  ) {
    return true;
  }
  // If the primary target function itself is reported undefined, treat as a user code error
  const targetName = inferPrimarySignature(problem).name;
  if (targetName && stderr.includes(`‘${targetName}’`)) {
    return true;
  }
  return false;
}

async function runVerification() {
  const problem = activeProblem.value;
  if (!problem) return;

  if (problem.specialKind === 'discussion') {
    setProblemStatus(problem.id, 'solved');
    verifyResult.value = {
      kind: 'pass',
      headline: '概念辨析题已标记掌握',
      detail: '本题侧重类型系统证明或算法复杂度分析，已完成思考并记入进度。',
    };
    return;
  }

  const code = currentDraft.value.trim();
  if (!code) {
    verifyResult.value = {
      kind: 'empty',
      headline: '请先在代码区编写你的解答',
      detail: '可以点击上方「填入函数签名模板」快速起手，再运行校验。',
    };
    return;
  }

  markAttemptedIfUnsolved(problem.id);
  verifying.value = true;
  verifyResult.value = null;

  try {
    const health = await getSessionGhciHealth();
    lastEngineStatus.value = health.bridgeOnline ? 'online' : 'offline';
    detectedGhciVersion.value = health.ghcVersion;

    const allCases = parseHaskellExamples(problem.examplesHaskell);
    const runnableCases = allCases.filter((c) => c.expr.length > 0).slice(0, 3);

    // Case 1: Local GHCi proxy is online -> run real GHCi verification
    if (health.bridgeOnline && runnableCases.length > 0 && problem.specialKind !== 'io-random') {
      const outcomes: TestCaseOutcome[] = [];
      let firstError: string | null = null;
      let usedEngine: GhciEngineMode = health.detectedMode;

      for (const tc of runnableCases) {
        const combined = buildCombinedSource(problem, code, tc.expr);
        const res = await evaluateHaskell(combined, {
          preferredMode: 'auto',
          health,
        });
        usedEngine = res.engine;
        if (!res.ok) {
          firstError = res.stderr || '求值失败';
          break;
        }
        const actual = res.stdout.trim();
        const informational = !tc.expected || tc.isTruncated || tc.hasComments;
        const matched =
          informational ||
          normalizeHaskellOutput(actual) === normalizeHaskellOutput(tc.expected);
        outcomes.push({
          expr: tc.expr,
          expected: tc.expected,
          actual,
          matched,
          informational,
          inferredType: res.inferredType,
        });
      }

      if (firstError) {
        verifyResult.value = {
          kind: 'error',
          errorTag: '语法或类型错误',
          headline: '语法或类型检查未通过',
          detail: '代码未能通过编译或运行时检查，请核对类型签名、模式匹配或缩进语法。',
          engine: usedEngine,
          stderr: firstError,
        };
      } else if (outcomes.every((o) => o.matched)) {
        setProblemStatus(problem.id, 'solved');
        verifyResult.value = {
          kind: 'pass',
          headline: `校验通过（${outcomes.length} 组示例全部匹配）`,
          detail: `已通过 ${ENGINE_META[usedEngine].shortLabel}${detectedGhciVersion.value ? ` (GHC ${detectedGhciVersion.value})` : ''} 自动验证，并标记为已通过。`,
          engine: usedEngine,
          cases: outcomes,
        };
      } else {
        const firstFailIdx = outcomes.findIndex((o) => !o.matched);
        verifyResult.value = {
          kind: 'mismatch',
          errorTag: '结果不一致',
          headline: `结果不一致（第 ${firstFailIdx + 1} 组示例未匹配）`,
          detail: '代码可以正常求值，但输出与示例期望不同。请先核对下方首个不一致示例。',
          engine: usedEngine,
          cases: outcomes,
        };
      }
      return;
    }

    // Case 2: Offline / Static mode (zero network requests!)
    const canTryOfflineEval =
      problem.specialKind === 'standard' &&
      runnableCases.length > 0 &&
      !needsFullGhc(code, problem);

    if (canTryOfflineEval) {
      const outcomes: TestCaseOutcome[] = [];
      let offlineUnsupported = false;
      let runtimeErr = '';

      for (const tc of runnableCases.slice(0, 2)) {
        const combined = buildCombinedSource(problem, code, tc.expr);
        const res = await evaluateHaskell(combined, {
          preferredMode: 'builtin-offline',
        });
        if (!res.ok) {
          offlineUnsupported = true;
          runtimeErr = res.stderr;
          break;
        }
        const actual = res.stdout.trim();
        const informational = !tc.expected || tc.isTruncated || tc.hasComments;
        const matched =
          informational ||
          normalizeHaskellOutput(actual) === normalizeHaskellOutput(tc.expected);
        outcomes.push({
          expr: tc.expr,
          expected: tc.expected,
          actual,
          matched,
          informational,
          inferredType: res.inferredType,
        });
      }

      if (!offlineUnsupported && outcomes.length > 0) {
        if (outcomes.every((o) => o.matched)) {
          setProblemStatus(problem.id, 'solved');
          verifyResult.value = {
            kind: 'pass',
            headline: `离线纯函数校验通过（${outcomes.length} 组示例匹配）`,
            detail: '内置浏览器求值引擎已验证你的实现与示例输出一致，已标记为已通过。',
            engine: 'builtin-offline',
            cases: outcomes,
          };
          return;
        }
        const firstFailIdx = outcomes.findIndex((o) => !o.matched);
        verifyResult.value = {
          kind: 'mismatch',
          errorTag: '结果不一致',
          headline: `结果不一致（第 ${firstFailIdx + 1} 组示例未匹配）`,
          detail: '代码已在内置离线引擎正常运行，但返回值与期望不一致，请对比下方输入、期望与实际输出。',
          engine: 'builtin-offline',
          cases: outcomes,
        };
        return;
      }

      // Distinguish genuine syntax/type/runtime errors from unsupported GHC features
      if (isSyntaxOrTypeError(runtimeErr, problem)) {
        verifyResult.value = {
          kind: 'error',
          errorTag: '语法或类型错误',
          headline: '语法或类型错误',
          detail: '求值前或求值中检测到语法、类型或运行时错误，请对照下方诊断信息修改后再试。',
          engine: 'builtin-offline',
          stderr: runtimeErr,
        };
        return;
      }

      // Offline evaluator couldn't parse advanced GHC syntax/features -> graceful self-check mode
      verifyResult.value = {
        kind: 'offline-checklist',
        headline: '当前使用静态自查模式',
        detail:
          '你的代码包含外部模块、语言扩展或完整 GHC 特性，超出了内置纯函数引擎的范围。可使用下方自查清单逐项核验，或送入 GHCi 工作台分段测试。',
        engine: 'builtin-offline',
        stderr: runtimeErr || undefined,
      };
      return;
    }

    // IO-random or no pure testable example offline
    verifyResult.value = {
      kind: 'offline-checklist',
      headline:
        problem.specialKind === 'io-random'
          ? '随机 / IO 题静态自查模式'
          : '当前使用静态自查模式',
      detail:
        problem.specialKind === 'io-random'
          ? '本题涉及随机源或 IO 副作用，浏览器离线引擎不执行宿主机 IO。建议将核心算法拆为纯函数并通过下方清单自查。'
          : '本题没有单一确定性纯输出示例，或需要完整 GHC 模块环境。请结合下方自查清单与社区多解法完成核验。',
      engine: 'builtin-offline',
    };
  } finally {
    verifying.value = false;
  }
}

function openHintsFromResult() {
  const id = activeProblem.value?.id;
  if (!id) return;
  if ((hintLevelByProblem.value[id] ?? 0) === 0) {
    hintLevelByProblem.value = { ...hintLevelByProblem.value, [id]: 1 };
  }
  nextTick(() => {
    document.getElementById('h99-hints-section')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  });
}

function openSolutionsFromResult(sideBySide = false) {
  solutionsOpen.value = true;
  if (sideBySide) {
    compareSideBySide.value = true;
  }
  nextTick(() => {
    document.getElementById('h99-solutions-section')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  });
}

function chapterLabel(chId: number): string {
  const ch = getChapterById(chId);
  if (!ch) return `第 ${String(chId).padStart(2, '0')} 章`;
  return `${ch.partNumber} · ${ch.title}`;
}

const activeSolution = computed(() => {
  const sols = activeProblem.value?.solutions ?? [];
  if (sols.length === 0) return null;
  const idx = Math.min(activeSolutionIndex.value, sols.length - 1);
  return sols[idx];
});

interface CodeStructuralProfile {
  nonEmptyLines: number;
  traits: string[];
}

function analyzeCodeStructure(code: string): CodeStructuralProfile {
  const rawLines = code.split(/\r?\n/);
  const meaningfulLines = rawLines
    .map((line) => line.replace(/--.*$/, '').trim())
    .filter((line) => line.length > 0);
  const joined = meaningfulLines.join('\n');

  const traits: string[] = [];

  if (/\b(foldr1?|foldl1?'?|foldMap|scanl1?|scanr1?)\b/.test(joined)) {
    traits.push('高阶折叠 (fold/scan)');
  }
  if (
    /\b(map|filter|concatMap|concat|zip|zipWith|group|span|break|takeWhile|dropWhile|splitAt|reverse|replicate|uncurry|curry|flip|const|head|tail|init|last|elem|nub|sort|partition|iterate)\b/.test(
      joined,
    )
  ) {
    traits.push('标准库组合子');
  }
  if (/(?:\s\.\s|\s\$\s|&&&|<\*>|<\$>|>>=|=<<)/.test(joined)) {
    traits.push('函数组合 / Point-free 管道');
  }

  // Detect self-recursion on top-level or local bindings
  const definedFns = new Set<string>();
  const rhsBodies: string[] = [];
  for (const line of meaningfulLines) {
    const defMatch = line.match(/^([a-z_][a-zA-Z0-9_']*)\b[^=]*=(?!=)(.*)$/);
    if (defMatch && defMatch[1] !== 'where' && defMatch[1] !== 'let' && defMatch[1] !== 'in') {
      definedFns.add(defMatch[1]);
      rhsBodies.push(defMatch[2]);
    } else if (line.includes('=') && !line.includes('==') && !line.includes('/=') && !line.includes('<=') && !line.includes('>=')) {
      rhsBodies.push(line.slice(line.indexOf('=') + 1));
    }
  }
  const rhsAll = rhsBodies.join('\n');
  let hasRecursion = false;
  for (const fn of definedFns) {
    const escaped = fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`).test(rhsAll)) {
      hasRecursion = true;
      break;
    }
  }
  if (hasRecursion) {
    traits.push('显式递归');
  }
  if (/\[\s*[^\]|]+\|\s*[^\]|]+<-/.test(joined)) {
    traits.push('列表推导');
  }
  if (/\b(where|let)\b/.test(joined)) {
    traits.push('局部辅助定义 (where/let)');
  }
  if (/\b(case|if)\b/.test(joined) || /^\|\s/.test(joined) || /\s\|\s[^|]/.test(joined)) {
    traits.push('条件守卫 / 分支匹配');
  }

  return {
    nonEmptyLines: meaningfulLines.length,
    traits,
  };
}

const solutionComparison = computed(() => {
  const sol = activeSolution.value;
  if (!sol) return null;
  const draftTrimmed = currentDraft.value.trim();
  const solProfile = analyzeCodeStructure(sol.code);
  const draftProfile = draftTrimmed ? analyzeCodeStructure(draftTrimmed) : null;

  return {
    hasDraft: Boolean(draftTrimmed),
    draftLines: draftProfile?.nonEmptyLines ?? 0,
    draftTraits: draftProfile?.traits ?? [],
    solLines: solProfile.nonEmptyLines,
    solTraits: solProfile.traits,
    cleanedNote: sol.note ? cleanSolutionNote(sol.note) : '',
    approachHint: activeProblem.value?.hints.approach ?? '',
  };
});
</script>

<template>
  <section class="h99-arena" aria-label="H-99 练习场">
    <!-- Top Editorial Banner + Slim Hairline Progress -->
    <header class="h99-hero">
      <div class="h99-hero-copy">
        <span class="h99-eyebrow">HaskellWiki 经典 88 题</span>
        <h1 class="h99-title">H-99 练习场</h1>
        <p class="h99-subtitle">
          在这里挑选题目编写 Haskell 解法、运行示例校验并按需展开三级提示；草稿与通过状态会自动保存在本地。
        </p>
      </div>

      <div class="h99-hero-side">
        <div class="h99-progress-inline" aria-label="练习进度">
          <div class="h99-progress-row">
            <span class="h99-progress-text">
              已通过 <strong class="mono-num">{{ solvedCount }} / {{ allProblems.length || 88 }}</strong>
            </span>
            <span v-if="attemptedCount > 0" class="h99-progress-sep" aria-hidden="true">·</span>
            <span v-if="attemptedCount > 0" class="h99-progress-muted">尝试中 {{ attemptedCount }}</span>
            <span class="h99-progress-pct mono-num">{{ progressPercent }}%</span>
            <button
              v-if="!loading && dataset"
              type="button"
              class="h99-breakdown-toggle"
              :aria-expanded="breakdownExpanded"
              @click="breakdownExpanded = !breakdownExpanded"
            >
              <span>{{ breakdownExpanded ? '收起分布' : '进度分布' }}</span>
              <ChevronUp v-if="breakdownExpanded" :size="12" />
              <ChevronDown v-else :size="12" />
            </button>
          </div>
          <div
            class="h99-progress-track"
            role="progressbar"
            :aria-valuenow="solvedCount"
            aria-valuemin="0"
            :aria-valuemax="allProblems.length || 88"
          >
            <div class="h99-progress-fill" :style="{ width: `${progressPercent}%` }" />
          </div>
        </div>

        <div v-if="!loading && dataset" class="h99-quick-actions">
          <button
            v-if="resumeProblem"
            type="button"
            class="h99-btn h99-btn--subtle"
            :title="`回到上次打开的 ${formatProblemCode(resumeProblem.id)}：${resumeProblem.title}`"
            @click="handleResumeLast"
          >
            <History :size="14" />
            <span>继续上次 {{ formatProblemCode(resumeProblem.id) }}</span>
          </button>

          <button
            type="button"
            class="h99-btn h99-btn--outline"
            :disabled="!recommendedNextProblem"
            :title="
              recommendedNextProblem
                ? `跳转到未通过题目 ${formatProblemCode(recommendedNextProblem.problem.id)}`
                : '全部题目均已通过'
            "
            @click="handleRecommendNext"
          >
            <span>{{
              recommendedNextProblem
                ? `推荐下一题 (${formatProblemCode(recommendedNextProblem.problem.id)})`
                : '全部已通过'
            }}</span>
            <ArrowRight :size="14" />
          </button>
        </div>
      </div>
    </header>

    <!-- Skeleton Loading State -->
    <div v-if="loading" class="h99-skeleton-wrap" aria-busy="true" aria-label="正在加载 H-99 题库">
      <div class="h99-skel-pills">
        <span v-for="i in 6" :key="i" class="h99-skel-pill" />
      </div>
      <div class="h99-skel-grid">
        <div class="h99-skel-rail">
          <div v-for="i in 8" :key="i" class="h99-skel-row" />
        </div>
        <div class="h99-skel-main">
          <div class="h99-skel-line h99-skel-line--lg" />
          <div class="h99-skel-line h99-skel-line--md" />
          <div class="h99-skel-block" />
          <div class="h99-skel-block h99-skel-block--tall" />
        </div>
      </div>
    </div>

    <!-- Graceful Error State -->
    <div v-else-if="loadError" class="h99-error-card" role="alert">
      <AlertCircle :size="20" />
      <div class="h99-error-body">
        <h2>题库暂时无法加载</h2>
        <p>{{ loadError }}</p>
      </div>
      <button type="button" class="h99-btn h99-btn--primary" @click="fetchDataset">
        <RefreshCw :size="14" />
        重新加载
      </button>
    </div>

    <!-- Loaded Arena -->
    <template v-else-if="dataset">
      <!-- Compact Editorial Progress Breakdown (Category & Difficulty Click-to-Filter) -->
      <section
        v-if="breakdownExpanded"
        class="h99-breakdown-strip"
        aria-label="按分类与难度进度分布"
      >
        <div class="h99-breakdown-row">
          <span class="h99-breakdown-label">按分类</span>
          <div class="h99-breakdown-items" role="group" aria-label="按分类进度筛选">
            <button
              v-for="cat in categoryBreakdown"
              :key="cat.id"
              type="button"
              class="h99-breakdown-item"
              :class="{
                'is-active': selectedCategory === cat.id,
                'is-complete': cat.total > 0 && cat.solved === cat.total,
              }"
              :aria-pressed="selectedCategory === cat.id"
              :title="`${cat.labelZh}：已通过 ${cat.solved} / ${cat.total}（点击筛选，再次点击重置）`"
              @click="toggleCategoryFilter(cat.id)"
            >
              <span class="h99-bd-meta">
                <span class="h99-bd-name">{{ cat.labelZh }}</span>
                <span class="h99-bd-ratio mono-num">{{ cat.solved }}/{{ cat.total }}</span>
              </span>
              <span class="h99-bd-track" aria-hidden="true">
                <span class="h99-bd-fill" :style="{ width: `${cat.pct}%` }" />
              </span>
            </button>
          </div>
        </div>

        <div class="h99-breakdown-row">
          <span class="h99-breakdown-label">按难度</span>
          <div class="h99-breakdown-items h99-breakdown-items--diff" role="group" aria-label="按难度进度筛选">
            <button
              v-for="diff in difficultyBreakdown"
              :key="diff.id"
              type="button"
              class="h99-breakdown-item"
              :class="{
                'is-active': selectedDifficulty === diff.id,
                'is-complete': diff.total > 0 && diff.solved === diff.total,
              }"
              :aria-pressed="selectedDifficulty === diff.id"
              :title="`${diff.label}：已通过 ${diff.solved} / ${diff.total}（点击筛选，再次点击重置）`"
              @click="toggleDifficultyFilter(diff.id)"
            >
              <span class="h99-bd-meta">
                <span class="h99-bd-name">{{ diff.label }}</span>
                <span class="h99-bd-ratio mono-num">{{ diff.solved }}/{{ diff.total }}</span>
              </span>
              <span class="h99-bd-track" aria-hidden="true">
                <span class="h99-bd-fill" :style="{ width: `${diff.pct}%` }" />
              </span>
            </button>
          </div>
        </div>
      </section>

      <!-- Filter Controls -->
      <div class="h99-filters-bar">
        <!-- Category Pills -->
        <div class="h99-cat-scroll" role="tablist" aria-label="题库分类筛选">
          <button
            type="button"
            role="tab"
            :aria-selected="selectedCategory === 'all'"
            class="h99-cat-pill"
            :class="{ 'is-active': selectedCategory === 'all' }"
            @click="selectedCategory = 'all'"
          >
            <span>全部</span>
            <span class="h99-pill-count">{{ dataset.problemCount }}</span>
          </button>

          <button
            v-for="cat in dataset.categories"
            :key="cat.id"
            type="button"
            role="tab"
            :aria-selected="selectedCategory === cat.id"
            class="h99-cat-pill"
            :class="{ 'is-active': selectedCategory === cat.id }"
            @click="selectedCategory = cat.id"
          >
            <span>{{ cat.labelZh }}</span>
            <span class="h99-pill-count">
              <template v-if="solvedCountByCategory[cat.id]">
                {{ solvedCountByCategory[cat.id] }}/{{ cat.count }}
              </template>
              <template v-else>{{ cat.count }}</template>
            </span>
          </button>
        </div>

        <!-- Secondary Search + Difficulty + Status -->
        <div class="h99-subfilters">
          <div class="h99-search-wrap">
            <Search :size="15" class="h99-search-icon" />
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              type="search"
              class="h99-search-input"
              placeholder="搜索题号 (P01 / 54A)、标题、关键词或签名…（按 / 聚焦）"
              aria-label="搜索 H-99 题目"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="h99-search-clear"
              aria-label="清空搜索"
              @click="searchQuery = ''"
            >
              <X :size="14" />
            </button>
          </div>

          <div class="h99-filter-group">
            <label class="h99-sr-only" for="h99-diff-select">难度筛选</label>
            <select
              id="h99-diff-select"
              v-model="selectedDifficulty"
              class="h99-select"
            >
              <option value="all">全部难度</option>
              <option value="*">* 入门</option>
              <option value="**">** 进阶</option>
              <option value="***">*** 挑战</option>
              <option value="unrated">未标注</option>
            </select>

            <div class="h99-segmented" role="group" aria-label="完成状态筛选">
              <button
                type="button"
                class="h99-seg-btn"
                :class="{ 'is-active': selectedStatusFilter === 'all' }"
                @click="selectedStatusFilter = 'all'"
              >
                全部
              </button>
              <button
                type="button"
                class="h99-seg-btn"
                :class="{ 'is-active': selectedStatusFilter === 'unsolved' }"
                @click="selectedStatusFilter = 'unsolved'"
              >
                未完成
              </button>
              <button
                type="button"
                class="h99-seg-btn"
                :class="{ 'is-active': selectedStatusFilter === 'solved' }"
                @click="selectedStatusFilter = 'solved'"
              >
                已通过
              </button>
            </div>

            <span class="h99-kbd-hint mono-num" aria-label="键盘快捷键提示">
              <kbd>[</kbd><kbd>]</kbd> 切题 · <kbd>/</kbd> 搜索
            </span>

            <!-- Mobile rail toggle -->
            <button
              type="button"
              class="h99-mobile-rail-btn"
              :aria-expanded="mobileDrawerOpen"
              @click="mobileDrawerOpen = !mobileDrawerOpen"
            >
              <ListFilter :size="15" />
              <span>题目目录 ({{ filteredProblems.length }})</span>
              <ChevronDown v-if="!mobileDrawerOpen" :size="14" />
              <ChevronUp v-else :size="14" />
            </button>
          </div>
        </div>
      </div>

      <!-- Main Split Layout -->
      <div class="h99-layout">
        <!-- Left Problem List Rail (sticky on desktop, collapsible panel on mobile) -->
        <aside
          class="h99-rail"
          :class="{ 'is-mobile-open': mobileDrawerOpen }"
          aria-label="H-99 题目列表"
        >
          <div class="h99-rail-head">
            <span class="h99-rail-count">
              匹配 <strong>{{ filteredProblems.length }}</strong> / {{ dataset.problemCount }} 题
            </span>
            <button
              v-if="
                selectedCategory !== 'all' ||
                selectedDifficulty !== 'all' ||
                selectedStatusFilter !== 'all' ||
                searchQuery
              "
              type="button"
              class="h99-text-link"
              @click="resetAllFilters"
            >
              重置筛选
            </button>
          </div>

          <div v-if="filteredProblems.length === 0" class="h99-rail-empty">
            <p>当前筛选条件下没有匹配的题目。</p>
            <button type="button" class="h99-btn h99-btn--ghost" @click="resetAllFilters">
              显示全部 88 题
            </button>
          </div>

          <ul v-else ref="railListRef" class="h99-rail-list" role="listbox">
            <li
              v-for="item in filteredProblems"
              :key="item.id"
              :data-h99-id="item.id"
              role="option"
              :aria-selected="activeProblem?.id === item.id"
            >
              <button
                type="button"
                class="h99-rail-item"
                :class="{
                  'is-active': activeProblem?.id === item.id,
                  'is-solved': statusMap[item.id] === 'solved',
                }"
                @click="selectProblemById(item.id, false)"
              >
                <span class="h99-rail-status" :title="statusMap[item.id] === 'solved' ? '已通过' : statusMap[item.id] === 'attempted' ? '尝试中' : '未开始'">
                  <CheckCircle2
                    v-if="statusMap[item.id] === 'solved'"
                    :size="15"
                    class="h99-ic-solved"
                  />
                  <Clock
                    v-else-if="statusMap[item.id] === 'attempted'"
                    :size="15"
                    class="h99-ic-attempted"
                  />
                  <Circle v-else :size="14" class="h99-ic-idle" />
                </span>

                <span class="h99-rail-main">
                  <span class="h99-rail-top">
                    <span class="h99-rail-code">{{ formatProblemCode(item.id) }}</span>
                    <span class="h99-rail-diff" :data-level="item.difficultyLevel ?? 0">
                      {{ difficultyShort(item.difficulty) }}
                    </span>
                    <span
                      v-if="item.specialKind === 'discussion'"
                      class="h99-mini-tag h99-mini-tag--info"
                    >
                      思考
                    </span>
                    <span
                      v-else-if="item.specialKind === 'io-random'"
                      class="h99-mini-tag h99-mini-tag--warn"
                    >
                      IO
                    </span>
                  </span>
                  <span class="h99-rail-title">{{ item.title }}</span>
                </span>
              </button>
            </li>
          </ul>
        </aside>

        <!-- Right Problem Workspace -->
        <main v-if="activeProblem" ref="workspaceRef" class="h99-workspace">
          <!-- Workspace Header Card -->
          <article class="h99-card h99-statement-card">
            <div class="h99-problem-topbar">
              <div class="h99-badges">
                <span class="h99-num-badge">{{ formatProblemCode(activeProblem.id) }}</span>
                <span class="h99-cat-badge">{{ activeProblem.categoryZh }}</span>
                <span
                  class="h99-diff-badge"
                  :data-level="activeProblem.difficultyLevel ?? 0"
                >
                  {{ difficultyLabel(activeProblem.difficulty) }}
                </span>
                <span
                  v-if="activeProblem.specialKind === 'discussion'"
                  class="h99-kind-badge h99-kind-badge--info"
                >
                  概念 / 类型证明
                </span>
                <span
                  v-else-if="activeProblem.specialKind === 'io-random'"
                  class="h99-kind-badge h99-kind-badge--warn"
                >
                  随机 / IO
                </span>
              </div>

              <div class="h99-topbar-actions">
                <div class="h99-pager">
                  <button
                    type="button"
                    class="h99-icon-btn"
                    :disabled="!prevProblem"
                    title="上一题"
                    aria-label="上一题"
                    @click="prevProblem && selectProblemById(prevProblem.id)"
                  >
                    <ChevronLeft :size="16" />
                  </button>
                  <button
                    type="button"
                    class="h99-icon-btn"
                    :disabled="!nextProblem"
                    title="下一题"
                    aria-label="下一题"
                    @click="nextProblem && selectProblemById(nextProblem.id)"
                  >
                    <ChevronRight :size="16" />
                  </button>
                </div>

                <button
                  type="button"
                  class="h99-status-btn"
                  :class="{ 'is-solved': currentStatus === 'solved' }"
                  @click="toggleSolved(activeProblem.id)"
                >
                  <CheckCircle2 v-if="currentStatus === 'solved'" :size="15" />
                  <Circle v-else :size="15" />
                  <span>{{ currentStatus === 'solved' ? '已通过' : '标记已通过' }}</span>
                </button>

                <a
                  :href="activeProblem.solutionsUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="h99-wiki-link"
                  title="在 HaskellWiki 查看原题解页面"
                >
                  <span>Wiki 题解</span>
                  <ExternalLink :size="13" />
                </a>
              </div>
            </div>

            <h2 class="h99-problem-title">{{ activeProblem.title }}</h2>

            <!-- Chinese Pedagogical Guidance -->
            <div class="h99-zh-guide">
              <span class="h99-zh-label">中文导学</span>
              <p>{{ activeProblem.zhSummary }}</p>
            </div>

            <!-- Original English Statement -->
            <div v-if="activeProblem.description" class="h99-en-desc">
              <div class="h99-section-micro-label">原题说明 · Original Statement</div>
              <p class="h99-en-text">{{ activeProblem.description }}</p>
            </div>

            <!-- Special Callout: Discussion / Type-as-Proof -->
            <div
              v-if="activeProblem.specialKind === 'discussion'"
              class="h99-special-banner h99-special-banner--info"
            >
              <div class="h99-special-icon">
                <Info :size="18" />
              </div>
              <div class="h99-special-body">
                <h3>概念辨析与类型证明思考题</h3>
                <p>
                  这道题在 Haskell 中属于经典的概念或类型思考题
                  <template v-if="activeProblem.noSolutionNote">
                    （原题标注：<code>{{ activeProblem.noSolutionNote }}</code>）
                  </template>
                  ：例如在静态代数数据类型下，非法树结构在编译期即被类型系统排除，或本题旨在比较两种算法的时间复杂度而非单一函数提交。请在下方梳理你的分析结论，思考完毕后即可标记掌握。
                </p>
                <div class="h99-special-actions">
                  <button
                    type="button"
                    class="h99-btn h99-btn--primary"
                    @click="setProblemStatus(activeProblem.id, 'solved')"
                  >
                    <Check :size="15" />
                    {{
                      currentStatus === 'solved'
                        ? '已标记掌握（可随时复习）'
                        : '我已思考完毕，标记已掌握'
                    }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Special Callout: Random / IO -->
            <div
              v-else-if="activeProblem.specialKind === 'io-random'"
              class="h99-special-banner h99-special-banner--warn"
            >
              <div class="h99-special-icon">
                <Shuffle :size="18" />
              </div>
              <div class="h99-special-body">
                <h3>随机与 I/O 交互练习提示</h3>
                <p>
                  本题涉及随机数生成（如 <code>System.Random</code>）或终端输出。内置浏览器离线引擎不直接执行宿主机 IO，建议将核心逻辑写成纯函数（显式传入 <code>StdGen</code> 或返回 <code>String</code>），并通过下方的<strong>离线自查清单</strong>完成核验。
                </p>
              </div>
            </div>

            <!-- Given Data Definitions -->
            <div v-if="activeProblem.definitions.length > 0" class="h99-code-section">
              <div class="h99-code-header">
                <span class="h99-code-title">
                  <FileCode2 :size="14" />
                  题目给定类型定义
                </span>
                <button
                  type="button"
                  class="h99-code-action"
                  @click="copyText('defs', activeProblem.definitions.join('\n\n'))"
                >
                  <Check v-if="copiedKey === 'defs'" :size="13" />
                  <Copy v-else :size="13" />
                  <span>{{ copiedKey === 'defs' ? '已复制' : '复制定义' }}</span>
                </button>
              </div>
              <pre class="h99-code-pre"><code>{{ activeProblem.definitions.join('\n\n') }}</code></pre>
            </div>

            <!-- Haskell Examples -->
            <div v-if="activeProblem.examplesHaskell.length > 0" class="h99-code-section">
              <div class="h99-code-header">
                <span class="h99-code-title">
                  <Terminal :size="14" />
                  Haskell / GHCi 示例
                </span>
                <div class="h99-code-header-actions">
                  <button
                    type="button"
                    class="h99-code-action"
                    @click="copyText('ex', activeProblem.examplesHaskell.join('\n\n'))"
                  >
                    <Check v-if="copiedKey === 'ex'" :size="13" />
                    <Copy v-else :size="13" />
                    <span>{{ copiedKey === 'ex' ? '已复制' : '复制' }}</span>
                  </button>
                  <button
                    type="button"
                    class="h99-code-action h99-code-action--accent"
                    @click="sendExampleToGhci(activeProblem)"
                  >
                    <Play :size="13" />
                    <span>送入 GHCi 沙盒</span>
                  </button>
                </div>
              </div>
              <pre class="h99-code-pre"><code>{{ activeProblem.examplesHaskell.join('\n\n') }}</code></pre>
            </div>

            <!-- Other Language Reference (when no Haskell example exists) -->
            <div
              v-else-if="activeProblem.examplesOther.length > 0"
              class="h99-code-section"
            >
              <div class="h99-code-header">
                <span class="h99-code-title">
                  <Code2 :size="14" />
                  原版示例参考（{{ activeProblem.examplesOther[0].lang }}）
                </span>
              </div>
              <pre class="h99-code-pre"><code>{{ activeProblem.examplesOther.map((e) => e.text).join('\n\n') }}</code></pre>
            </div>
          </article>

          <!-- Code Editor & Verification Card -->
          <section class="h99-card h99-editor-card" aria-label="代码编写与校验区">
            <div class="h99-card-head">
              <div class="h99-card-head-left">
                <h3 class="h99-card-title">
                  <Code2 :size="16" />
                  <span>{{
                    activeProblem.specialKind === 'discussion'
                      ? '思考笔记与类型草稿'
                      : 'Haskell 解答编写区'
                  }}</span>
                </h3>
                <span class="h99-save-hint">草稿自动保存于浏览器本地</span>
              </div>

              <div class="h99-editor-tools">
                <button
                  v-if="activeProblem.specialKind !== 'discussion'"
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  @click="fillSignatureTemplate"
                >
                  <Wand2 :size="14" />
                  <span>填入函数签名模板</span>
                </button>
                <button
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  :disabled="!currentDraft"
                  @click="clearDraft"
                >
                  <Trash2 :size="14" />
                  <span>清空草稿</span>
                </button>
                <button
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  @click="sendDraftToGhci(activeProblem)"
                >
                  <Terminal :size="14" />
                  <span>送入 GHCi</span>
                </button>
              </div>
            </div>

            <div class="h99-editor-frame">
              <textarea
                v-model="currentDraft"
                class="h99-textarea"
                spellcheck="false"
                autocomplete="off"
                autocapitalize="off"
                :rows="activeProblem.specialKind === 'discussion' ? 5 : 9"
                :placeholder="
                  activeProblem.specialKind === 'discussion'
                    ? '-- 在此记录你的类型证明思路、复杂度对比或关键推论…'
                    : '-- 在此编写你的 Haskell 实现（支持 Tab 缩进，Ctrl/Cmd + Enter 运行校验）\n-- 点击上方「填入函数签名模板」可快速生成类型签名与定义骨架'
                "
                aria-label="Haskell 解答代码编辑器"
                @keydown="handleEditorKeydown"
              />
            </div>

            <div class="h99-verify-bar">
              <button
                type="button"
                class="h99-btn h99-btn--primary"
                :disabled="verifying"
                @click="runVerification"
              >
                <Play v-if="!verifying" :size="15" />
                <RefreshCw v-else :size="15" class="h99-spin" />
                <span>{{
                  verifying
                    ? '校验运行中…'
                    : activeProblem.specialKind === 'discussion'
                      ? '完成思考并标记掌握'
                      : '运行校验'
                }}</span>
              </button>

              <span class="h99-engine-pill">
                <template v-if="lastEngineStatus === 'online'">
                  本地 GHCi 代理在线{{ detectedGhciVersion ? ` · GHC ${detectedGhciVersion}` : '' }}
                </template>
                <template v-else-if="lastEngineStatus === 'offline'">
                  内置离线纯函数引擎 / 自查模式
                </template>
                <template v-else>
                  支持离线纯函数校验 · 静态环境零报错
                </template>
              </span>
            </div>

            <!-- Verification Result Area -->
            <div
              v-if="verifyResult"
              class="h99-result-box"
              :class="`h99-result-box--${verifyResult.kind}`"
              role="status"
            >
              <div class="h99-result-head">
                <CheckCircle2 v-if="verifyResult.kind === 'pass'" :size="18" />
                <AlertCircle
                  v-else-if="verifyResult.kind === 'mismatch' || verifyResult.kind === 'error'"
                  :size="18"
                />
                <Sparkles v-else :size="18" />
                <div class="h99-result-titles">
                  <div class="h99-result-title-row">
                    <strong>{{ verifyResult.headline }}</strong>
                    <span
                      v-if="verifyResult.errorTag"
                      class="h99-error-kind-tag"
                      :class="verifyResult.kind === 'error' ? 'is-syntax' : 'is-mismatch'"
                    >
                      {{ verifyResult.errorTag }}
                    </span>
                  </div>
                  <p>{{ verifyResult.detail }}</p>
                </div>
              </div>

              <!-- Structured First Mismatch Comparison (Input / Expected / Actual) -->
              <div v-if="firstMismatchCase" class="h99-first-mismatch">
                <div class="h99-mismatch-label">首个不一致示例</div>
                <dl class="h99-diff-grid">
                  <div class="h99-diff-row">
                    <dt>输入</dt>
                    <dd><code>{{ firstMismatchCase.expr }}</code></dd>
                  </div>
                  <div class="h99-diff-row is-expected">
                    <dt>期望</dt>
                    <dd><code>{{ firstMismatchCase.expected || '（无固定期望输出）' }}</code></dd>
                  </div>
                  <div class="h99-diff-row is-actual">
                    <dt>实际</dt>
                    <dd><code>{{ firstMismatchCase.actual || '（空输出）' }}</code></dd>
                  </div>
                </dl>
              </div>

              <!-- Evaluated Case Diff List -->
              <div v-if="verifyResult.cases && verifyResult.cases.length > 0" class="h99-cases-list">
                <div
                  v-for="(c, idx) in verifyResult.cases"
                  :key="idx"
                  class="h99-case-row"
                  :class="c.matched ? 'is-pass' : 'is-fail'"
                >
                  <div class="h99-case-expr">
                    <span class="h99-case-badge">{{ c.matched ? '通过' : '不一致' }}</span>
                    <code>λ&gt; {{ c.expr }}</code>
                  </div>
                  <div class="h99-case-outputs">
                    <div v-if="!c.matched && c.expected" class="h99-case-io">
                      <span class="h99-case-lbl">期望</span>
                      <code>{{ c.expected }}</code>
                    </div>
                    <div class="h99-case-io">
                      <span class="h99-case-lbl">实际</span>
                      <code>{{ c.actual }}</code>
                    </div>
                    <div v-if="c.inferredType" class="h99-case-io">
                      <span class="h99-case-lbl">类型</span>
                      <code>{{ c.inferredType }}</code>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Stderr box -->
              <pre
                v-if="verifyResult.stderr && verifyResult.kind === 'error'"
                class="h99-stderr-pre"
              ><code>{{ verifyResult.stderr }}</code></pre>

              <!-- Interactive Offline Self-Check Checklist -->
              <div v-if="verifyResult.kind === 'offline-checklist'" class="h99-checklist-box">
                <div class="h99-checklist-head">
                  <span class="h99-checklist-title">离线纯函数自查清单</span>
                  <span class="h99-checklist-count">
                    已完成 {{ checkedChecklistCount }} / {{ SELF_CHECK_ITEMS.length }}
                  </span>
                </div>

                <ul class="h99-checklist">
                  <li v-for="item in SELF_CHECK_ITEMS" :key="item.id">
                    <label class="h99-check-label">
                      <input
                        type="checkbox"
                        class="h99-checkbox"
                        :checked="Boolean(currentChecklist[item.id])"
                        @change="toggleChecklistItem(item.id)"
                      />
                      <span class="h99-check-text">
                        <strong>{{ item.label }}</strong>
                        <span>{{ item.hint }}</span>
                      </span>
                    </label>
                  </li>
                </ul>

                <div class="h99-checklist-actions">
                  <button
                    type="button"
                    class="h99-btn h99-btn--primary"
                    @click="setProblemStatus(activeProblem.id, 'solved')"
                  >
                    <Check :size="14" />
                    <span>{{
                      currentStatus === 'solved' ? '已标记为通过' : '自查无误，标记已通过'
                    }}</span>
                  </button>
                  <button type="button" class="h99-btn h99-btn--subtle" @click="openHintsFromResult">
                    <Lightbulb :size="14" />
                    <span>查看渐进提示</span>
                  </button>
                  <button
                    type="button"
                    class="h99-btn h99-btn--subtle"
                    @click="openSolutionsFromResult(false)"
                  >
                    <Eye :size="14" />
                    <span>对照社区解法</span>
                  </button>
                  <button
                    type="button"
                    class="h99-btn h99-btn--subtle"
                    @click="sendDraftToGhci(activeProblem)"
                  >
                    <Terminal :size="14" />
                    <span>在 GHCi 沙盒调试</span>
                  </button>
                </div>
              </div>

              <!-- Quick follow-up actions on pass -->
              <div
                v-if="verifyResult.kind === 'pass' && activeProblem.solutionCount > 0"
                class="h99-result-actions"
              >
                <button
                  type="button"
                  class="h99-btn h99-btn--outline"
                  @click="openSolutionsFromResult(true)"
                >
                  <Columns2 :size="14" />
                  <span>与社区解法并排对照</span>
                </button>
              </div>

              <!-- Quick follow-up actions on mismatch / error -->
              <div
                v-if="verifyResult.kind === 'mismatch' || verifyResult.kind === 'error'"
                class="h99-result-actions"
              >
                <button type="button" class="h99-btn h99-btn--subtle" @click="openHintsFromResult">
                  <Lightbulb :size="14" />
                  <span>获取渐进提示</span>
                </button>
                <button
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  @click="openSolutionsFromResult(false)"
                >
                  <Eye :size="14" />
                  <span>对照社区解法</span>
                </button>
                <button
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  @click="sendDraftToGhci(activeProblem)"
                >
                  <Terminal :size="14" />
                  <span>送入 GHCi 沙盒逐步排查</span>
                </button>
              </div>
            </div>
          </section>

          <!-- Progressive 3-Level Hints Card -->
          <section id="h99-hints-section" class="h99-card h99-hints-card" aria-label="三级渐进式提示">
            <div class="h99-card-head">
              <div class="h99-card-head-left">
                <h3 class="h99-card-title">
                  <Lightbulb :size="16" />
                  <span>渐进式提示（不直接剧透答案）</span>
                </h3>
                <span class="h99-hint-step-tag">已揭示 {{ currentHintLevel }} / 3 级</span>
              </div>

              <div class="h99-editor-tools">
                <button
                  v-if="currentHintLevel > 0"
                  type="button"
                  class="h99-btn h99-btn--subtle"
                  @click="resetHints"
                >
                  <RotateCcw :size="13" />
                  <span>收起提示</span>
                </button>
                <button
                  type="button"
                  class="h99-btn h99-btn--outline"
                  :disabled="currentHintLevel >= 3"
                  @click="revealNextHint"
                >
                  <Lightbulb :size="14" />
                  <span>{{
                    currentHintLevel === 0
                      ? '揭示第 1 级：思路提示'
                      : currentHintLevel === 1
                        ? '揭示第 2 级：推荐类型签名'
                        : currentHintLevel === 2
                          ? '揭示第 3 级：关键函数与切入点'
                          : '全部 3 级提示已展开'
                  }}</span>
                </button>
              </div>
            </div>

            <div class="h99-hints-grid">
              <!-- Level 1 -->
              <div class="h99-hint-tier" :class="{ 'is-revealed': currentHintLevel >= 1 }">
                <div class="h99-hint-tier-head">
                  <span class="h99-tier-num">L1</span>
                  <span class="h99-tier-name">思路提示</span>
                </div>
                <p v-if="currentHintLevel >= 1" class="h99-hint-body">
                  {{ activeProblem.hints.approach }}
                </p>
                <p v-else class="h99-hint-locked">点击上方按钮先揭示解题思路。</p>
              </div>

              <!-- Level 2 -->
              <div class="h99-hint-tier" :class="{ 'is-revealed': currentHintLevel >= 2 }">
                <div class="h99-hint-tier-head">
                  <span class="h99-tier-num">L2</span>
                  <span class="h99-tier-name">推荐类型签名</span>
                </div>
                <div v-if="currentHintLevel >= 2" class="h99-hint-sig-wrap">
                  <code class="h99-hint-sig">{{ activeProblem.hints.signature }}</code>
                </div>
                <p v-else class="h99-hint-locked">按需展开函数类型签名约束。</p>
              </div>

              <!-- Level 3 -->
              <div class="h99-hint-tier" :class="{ 'is-revealed': currentHintLevel >= 3 }">
                <div class="h99-hint-tier-head">
                  <span class="h99-tier-num">L3</span>
                  <span class="h99-tier-name">关键函数与切入点</span>
                </div>
                <div v-if="currentHintLevel >= 3" class="h99-keyword-list">
                  <code
                    v-for="kw in activeProblem.hints.keywords"
                    :key="kw"
                    class="h99-keyword-chip"
                  >
                    {{ kw }}
                  </code>
                  <span
                    v-if="activeProblem.hints.keywords.length === 0"
                    class="h99-hint-locked"
                  >
                    本题以代数类型构造或模式匹配为主，无需特定标准库函数。
                  </span>
                </div>
                <p v-else class="h99-hint-locked">卡住时再查看常用 Prelude / Base 组合子提示。</p>
              </div>
            </div>
          </section>

          <!-- Multi-Solution Comparison Card -->
          <section
            id="h99-solutions-section"
            class="h99-card h99-solutions-card"
            aria-label="社区多解法对照"
          >
            <div class="h99-solutions-toggle-bar">
              <div class="h99-card-head-left">
                <h3 class="h99-card-title">
                  <Sparkles :size="16" />
                  <span>社区多解法对照</span>
                </h3>
                <span class="h99-save-hint">
                  <template v-if="activeProblem.solutionCount > 0">
                    收录 {{ activeProblem.solutionCount }} 种典型 Haskell 风格写法（递归 / 折叠 / Point-free 等）
                  </template>
                  <template v-else>
                    概念思考题，无单一标准代码答案
                  </template>
                </span>
              </div>

              <button
                type="button"
                class="h99-btn h99-btn--outline"
                @click="solutionsOpen = !solutionsOpen"
              >
                <EyeOff v-if="solutionsOpen" :size="14" />
                <Eye v-else :size="14" />
                <span>
                  {{
                    solutionsOpen
                      ? '收起社区解法'
                      : activeProblem.solutionCount > 0
                        ? `查看社区多解法对照 (${activeProblem.solutionCount} 种)`
                        : '查看题解说明'
                  }}
                </span>
              </button>
            </div>

            <div v-if="solutionsOpen" class="h99-solutions-body">
              <div v-if="activeProblem.solutions.length === 0" class="h99-no-sol-note">
                <Info :size="16" />
                <div>
                  <p>
                    本题在 HaskellWiki 原题库中标注为
                    <strong>{{ activeProblem.noSolutionNote || '开放讨论题' }}</strong>，无需提交单一函数实现。
                  </p>
                  <a
                    :href="activeProblem.solutionsUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="h99-inline-ext"
                  >
                    前往 HaskellWiki 查看社区讨论 ↗
                  </a>
                </div>
              </div>

              <template v-else-if="activeSolution">
                <!-- Variant Tabs + Side-by-Side Comparison Toggle -->
                <div class="h99-sol-toolbar">
                  <div
                    v-if="activeProblem.solutions.length > 1"
                    class="h99-sol-tabs"
                    role="tablist"
                    aria-label="社区解法切换"
                  >
                    <button
                      v-for="(sol, idx) in activeProblem.solutions"
                      :key="sol.variant"
                      type="button"
                      role="tab"
                      :aria-selected="activeSolutionIndex === idx"
                      class="h99-sol-tab"
                      :class="{ 'is-active': activeSolutionIndex === idx }"
                      @click="activeSolutionIndex = idx"
                    >
                      解法 {{ sol.variant }}
                    </button>
                  </div>
                  <span v-else class="h99-sol-single-tag mono-num">
                    解法 {{ activeSolution.variant }}
                  </span>

                  <button
                    type="button"
                    class="h99-compare-toggle"
                    :class="{ 'is-active': compareSideBySide }"
                    :aria-pressed="compareSideBySide"
                    @click="compareSideBySide = !compareSideBySide"
                  >
                    <Columns2 :size="14" />
                    <span>{{ compareSideBySide ? '退出并排对照' : '与我的草稿并排对照' }}</span>
                  </button>
                </div>

                <!-- Side-by-Side Comparison View (Read-only Draft vs Community Solution) -->
                <template v-if="compareSideBySide && solutionComparison">
                  <div class="h99-compare-grid" aria-label="草稿与社区解法并排对照">
                    <!-- Left Pane: User Draft (Strictly Read-Only Preview) -->
                    <div class="h99-code-section h99-compare-pane">
                      <div class="h99-code-header">
                        <span class="h99-code-title">
                          <FileCode2 :size="14" />
                          <span>我的当前草稿</span>
                          <span class="h99-compare-badge mono-num">只读预览</span>
                        </span>
                        <span v-if="solutionComparison.hasDraft" class="h99-compare-lines mono-num">
                          {{ solutionComparison.draftLines }} 行代码
                        </span>
                      </div>
                      <pre
                        v-if="solutionComparison.hasDraft"
                        class="h99-code-pre h99-compare-pre"
                      ><code>{{ currentDraft }}</code></pre>
                      <div v-else class="h99-compare-empty">
                        <p>当前尚未编写草稿。可在上方代码区写下你的思路，此处会自动只读同步以便对照（不会改动你的草稿）。</p>
                      </div>
                    </div>

                    <!-- Right Pane: Active Community Variant -->
                    <div class="h99-code-section h99-compare-pane">
                      <div class="h99-code-header">
                        <span class="h99-code-title">
                          <Code2 :size="14" />
                          <span>社区参考解法 {{ activeSolution.variant }}</span>
                        </span>
                        <div class="h99-code-header-actions">
                          <button
                            type="button"
                            class="h99-code-action"
                            @click="
                              copyText(
                                `sol-${activeProblem.id}-${activeSolution.variant}`,
                                activeSolution.code,
                              )
                            "
                          >
                            <Check
                              v-if="copiedKey === `sol-${activeProblem.id}-${activeSolution.variant}`"
                              :size="13"
                            />
                            <Copy v-else :size="13" />
                            <span>{{
                              copiedKey === `sol-${activeProblem.id}-${activeSolution.variant}`
                                ? '已复制'
                                : '复制代码'
                            }}</span>
                          </button>
                          <button
                            type="button"
                            class="h99-code-action h99-code-action--accent"
                            @click="
                              sendSolutionToGhci(
                                activeProblem,
                                activeSolution.code,
                                activeSolution.variant,
                              )
                            "
                          >
                            <Play :size="13" />
                            <span>送入 GHCi</span>
                          </button>
                        </div>
                      </div>
                      <pre class="h99-code-pre h99-compare-pre"><code>{{ activeSolution.code }}</code></pre>
                    </div>
                  </div>

                  <!-- Restrained Difference & Approach Notes -->
                  <div class="h99-compare-notes" aria-label="差异与思路对照">
                    <div class="h99-compare-notes-head">差异与思路对照</div>
                    <ul class="h99-compare-cue-list">
                      <li v-if="solutionComparison.hasDraft">
                        <strong>体量对比：</strong>
                        <span>你的草稿共 {{ solutionComparison.draftLines }} 行有效代码，社区解法 {{ activeSolution.variant }} 共 {{ solutionComparison.solLines }} 行。</span>
                      </li>
                      <li v-else>
                        <strong>对照建议：</strong>
                        <span>先写出自己的初始版本（哪怕是朴素递归），再与右侧社区变体比较会更容易看出函数组合或折叠的简化点。</span>
                      </li>
                      <li>
                        <strong>写法特征：</strong>
                        <span v-if="solutionComparison.hasDraft">
                          你的草稿侧重「{{
                            solutionComparison.draftTraits.length > 0
                              ? solutionComparison.draftTraits.join('、')
                              : '直接模式匹配 / 表达式定义'
                          }}」；社区解法 {{ activeSolution.variant }} 侧重「{{
                            solutionComparison.solTraits.length > 0
                              ? solutionComparison.solTraits.join('、')
                              : '直接模式匹配 / 表达式定义'
                          }}」。
                        </span>
                        <span v-else>
                          社区解法 {{ activeSolution.variant }} 使用了「{{
                            solutionComparison.solTraits.length > 0
                              ? solutionComparison.solTraits.join('、')
                              : '直接模式匹配 / 表达式定义'
                          }}」。
                        </span>
                      </li>
                      <li v-if="solutionComparison.cleanedNote">
                        <strong>社区解法附注：</strong>
                        <span class="h99-compare-note-text">{{ solutionComparison.cleanedNote }}</span>
                      </li>
                      <li v-if="solutionComparison.approachHint">
                        <strong>题库思路要点：</strong>
                        <span>{{ solutionComparison.approachHint }}</span>
                      </li>
                    </ul>
                  </div>
                </template>

                <!-- Default Single-Pane Community Solution View -->
                <template v-else>
                  <!-- Solution Note -->
                  <p v-if="activeSolution.note" class="h99-sol-note">
                    {{ cleanSolutionNote(activeSolution.note) }}
                  </p>

                  <!-- Solution Code Block -->
                  <div class="h99-code-section">
                    <div class="h99-code-header">
                      <span class="h99-code-title">
                        <Code2 :size="14" />
                        解法 {{ activeSolution.variant }} · Haskell
                      </span>
                      <div class="h99-code-header-actions">
                        <button
                          type="button"
                          class="h99-code-action"
                          @click="
                            copyText(
                              `sol-${activeProblem.id}-${activeSolution.variant}`,
                              activeSolution.code,
                            )
                          "
                        >
                          <Check
                            v-if="copiedKey === `sol-${activeProblem.id}-${activeSolution.variant}`"
                            :size="13"
                          />
                          <Copy v-else :size="13" />
                          <span>{{
                            copiedKey === `sol-${activeProblem.id}-${activeSolution.variant}`
                              ? '已复制'
                              : '复制代码'
                          }}</span>
                        </button>
                        <button
                          type="button"
                          class="h99-code-action h99-code-action--accent"
                          @click="
                            sendSolutionToGhci(
                              activeProblem,
                              activeSolution.code,
                              activeSolution.variant,
                            )
                          "
                        >
                          <Play :size="13" />
                          <span>送入 GHCi</span>
                        </button>
                      </div>
                    </div>
                    <pre class="h99-code-pre"><code>{{ activeSolution.code }}</code></pre>
                  </div>
                </template>
              </template>
            </div>
          </section>

          <!-- Cross-Links & Attribution Footer -->
          <footer class="h99-card h99-crosslinks-card">
            <div class="h99-crosslinks-group">
              <div class="h99-cross-row">
                <span class="h99-cross-label">
                  <BookOpen :size="14" />
                  关联教材章节
                </span>
                <div class="h99-chip-row">
                  <button
                    v-for="chId in activeProblem.relatedChapters"
                    :key="chId"
                    type="button"
                    class="h99-link-chip"
                    @click="emit('select-chapter', chId)"
                  >
                    <span>{{ chapterLabel(chId) }}</span>
                    <ChevronRight :size="13" />
                  </button>
                </div>
              </div>

              <div v-if="activeProblem.relatedReductionId" class="h99-cross-row">
                <span class="h99-cross-label">
                  <GitBranch :size="14" />
                  等式归约演练
                </span>
                <div class="h99-chip-row">
                  <button
                    type="button"
                    class="h99-link-chip h99-link-chip--accent"
                    @click="emit('open-reduction', activeProblem.relatedReductionId)"
                  >
                    <span>
                      在等式归约步进器中演练：{{ REDUCTION_LABELS[activeProblem.relatedReductionId] }}
                    </span>
                    <ChevronRight :size="13" />
                  </button>
                </div>
              </div>
            </div>

            <div class="h99-attribution">
              <span>{{ dataset.attribution }}</span>
              <a
                :href="dataset.source"
                target="_blank"
                rel="noopener noreferrer"
                class="h99-inline-ext"
              >
                HaskellWiki H-99 原址 ↗
              </a>
            </div>
          </footer>
        </main>
      </div>
    </template>
  </section>
</template>

<style scoped>
.h99-arena {
  width: 100%;
  max-width: var(--container-max);
  margin: 0 auto;
  padding: clamp(1.25rem, 2.5vw, 2rem) clamp(1rem, 2.4vw, 1.5rem) 4rem;
  color: var(--ink-primary);
  font-family: var(--font-sans);
  box-sizing: border-box;
}

.h99-arena *,
.h99-arena *::before,
.h99-arena *::after {
  box-sizing: border-box;
}

.h99-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

/* Editorial Hero Banner */
.h99-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 340px);
  gap: 1.4rem;
  align-items: end;
  padding-bottom: 1.35rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-subtle);
}

.h99-eyebrow {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.74rem;
  letter-spacing: 0.04em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.4rem;
}

.h99-title {
  margin: 0 0 0.45rem;
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 3.2vw, 2.35rem);
  font-weight: 600;
  line-height: 1.18;
  letter-spacing: -0.01em;
  color: var(--ink-primary);
}

.h99-subtitle {
  margin: 0;
  max-width: 64ch;
  font-size: 0.92rem;
  line-height: 1.66;
  color: var(--ink-secondary);
}

/* Slim Hairline Progress & Quick Actions (De-KPI) */
.h99-hero-side {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.h99-progress-inline {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.h99-progress-row {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  font-size: 0.82rem;
  color: var(--ink-secondary);
}

.h99-progress-text strong {
  color: var(--ink-primary);
  font-weight: 600;
}

.h99-progress-sep {
  opacity: 0.45;
}

.h99-progress-muted {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.h99-progress-pct {
  margin-left: auto;
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.h99-progress-track {
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: var(--border-subtle);
  overflow: hidden;
}

.h99-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.28s var(--ease-out-quart);
}

.h99-quick-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.h99-kbd-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  font-size: 0.71rem;
  color: var(--ink-muted);
}

.h99-kbd-hint kbd {
  padding: 0.04rem 0.32rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background: var(--bg-elevated);
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

/* Filter Bar */
.h99-filters-bar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}

.h99-cat-scroll {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.h99-cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.78rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
  white-space: nowrap;
}

.h99-cat-pill:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.h99-cat-pill.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
  font-weight: 600;
}

.h99-pill-count {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  opacity: 0.85;
}

.h99-subfilters {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.h99-search-wrap {
  position: relative;
  flex: 1 1 260px;
  max-width: 440px;
}

.h99-search-icon {
  position: absolute;
  left: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ink-muted);
  pointer-events: none;
}

.h99-search-input {
  width: 100%;
  padding: 0.5rem 2.1rem 0.5rem 2.2rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 0.85rem;
  outline: none;
  transition: border-color 0.16s ease;
}

.h99-search-input::placeholder {
  color: var(--ink-muted);
}

.h99-search-input:focus {
  border-color: var(--accent);
}

.h99-search-clear {
  position: absolute;
  right: 0.5rem;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.h99-search-clear:hover {
  color: var(--ink-primary);
  background: var(--bg-elevated);
}

.h99-filter-group {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.h99-select {
  padding: 0.48rem 0.75rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 0.82rem;
  cursor: pointer;
  outline: none;
}

.h99-select:focus {
  border-color: var(--accent);
}

.h99-segmented {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
}

.h99-seg-btn {
  padding: 0.34rem 0.68rem;
  border: none;
  border-radius: calc(var(--radius-md) - 2px);
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.h99-seg-btn.is-active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.h99-mobile-rail-btn {
  display: none;
  align-items: center;
  gap: 0.4rem;
  padding: 0.46rem 0.78rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

/* Split Layout */
.h99-layout {
  display: grid;
  grid-template-columns: 316px minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

/* Left Rail */
.h99-rail {
  position: sticky;
  top: calc(var(--header-height) + 16px);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-paper);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - var(--header-height) - 36px);
}

.h99-rail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.72rem 0.95rem;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-elevated);
  font-size: 0.78rem;
  color: var(--ink-secondary);
}

.h99-text-link {
  border: none;
  background: transparent;
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

.h99-text-link:hover {
  text-decoration: underline;
}

.h99-rail-empty {
  padding: 2rem 1rem;
  text-align: center;
  color: var(--ink-secondary);
  font-size: 0.86rem;
}

.h99-rail-list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  flex: 1 1 auto;
}

.h99-rail-list li + li {
  border-top: 1px solid var(--border-subtle);
}

.h99-rail-item {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.72rem 0.9rem;
  border: none;
  border-left: 3px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--ink-primary);
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.h99-rail-item:hover {
  background: var(--bg-elevated);
}

.h99-rail-item.is-active {
  background: var(--accent-soft);
  border-left-color: var(--accent);
}

.h99-rail-status {
  flex-shrink: 0;
  margin-top: 2px;
  display: inline-flex;
}

.h99-ic-solved {
  color: var(--semantic-ok);
}

.h99-ic-attempted {
  color: var(--semantic-warn);
}

.h99-ic-idle {
  color: var(--ink-muted);
  opacity: 0.6;
}

.h99-rail-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.h99-rail-top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.h99-rail-code {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--accent);
}

.h99-rail-diff {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.h99-rail-diff[data-level='2'] {
  color: var(--semantic-warn);
}

.h99-rail-diff[data-level='3'] {
  color: var(--semantic-error);
}

.h99-mini-tag {
  font-size: 0.66rem;
  font-weight: 600;
  padding: 0.05rem 0.36rem;
  border-radius: 4px;
}

.h99-mini-tag--info {
  background: var(--semantic-info-soft);
  color: var(--semantic-info);
}

.h99-mini-tag--warn {
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
}

.h99-rail-title {
  font-size: 0.83rem;
  line-height: 1.4;
  color: var(--ink-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Right Workspace */
.h99-workspace {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.h99-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: clamp(1rem, 2.2vw, 1.5rem);
  box-shadow: var(--shadow-paper);
  min-width: 0;
}

/* Problem Topbar */
.h99-problem-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.9rem;
}

.h99-badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.h99-num-badge {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.22rem 0.56rem;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--accent-contrast);
}

.h99-cat-badge {
  font-size: 0.78rem;
  font-weight: 500;
  padding: 0.22rem 0.58rem;
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--ink-secondary);
}

.h99-diff-badge {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.22rem 0.55rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
}

.h99-diff-badge[data-level='1'] {
  color: var(--semantic-ok);
  background: var(--semantic-ok-soft);
  border-color: transparent;
}

.h99-diff-badge[data-level='2'] {
  color: var(--semantic-warn);
  background: var(--semantic-warn-soft);
  border-color: transparent;
}

.h99-diff-badge[data-level='3'] {
  color: var(--semantic-error);
  background: var(--semantic-error-soft);
  border-color: transparent;
}

.h99-kind-badge {
  font-size: 0.74rem;
  font-weight: 600;
  padding: 0.22rem 0.56rem;
  border-radius: var(--radius-sm);
}

.h99-kind-badge--info {
  background: var(--semantic-info-soft);
  color: var(--semantic-info);
}

.h99-kind-badge--warn {
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
}

.h99-topbar-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.h99-pager {
  display: inline-flex;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.h99-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: none;
  background: var(--bg-surface);
  color: var(--ink-secondary);
  cursor: pointer;
}

.h99-icon-btn + .h99-icon-btn {
  border-left: 1px solid var(--border-subtle);
}

.h99-icon-btn:hover:not(:disabled) {
  background: var(--bg-elevated);
  color: var(--ink-primary);
}

.h99-icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.h99-status-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  padding: 0.38rem 0.72rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.16s ease;
}

.h99-status-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.h99-status-btn.is-solved {
  background: var(--semantic-ok-soft);
  border-color: transparent;
  color: var(--semantic-ok);
}

.h99-wiki-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.38rem 0.65rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
  font-size: 0.78rem;
  text-decoration: none;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.h99-wiki-link:hover {
  border-color: var(--accent-border);
  color: var(--accent);
}

.h99-problem-title {
  margin: 0 0 1rem;
  font-family: var(--font-display);
  font-size: clamp(1.35rem, 2.4vw, 1.78rem);
  font-weight: 500;
  line-height: 1.28;
  color: var(--ink-primary);
}

/* Chinese Guidance Callout */
.h99-zh-guide {
  padding: 0.85rem 1rem;
  border-left: 3px solid var(--accent);
  background: var(--accent-soft);
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  margin-bottom: 1rem;
}

.h99-zh-label {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--accent);
  margin-bottom: 0.25rem;
}

.h99-zh-guide p {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.68;
  color: var(--ink-primary);
}

/* English Original Description */
.h99-en-desc {
  margin-bottom: 1rem;
}

.h99-section-micro-label {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ink-muted);
  margin-bottom: 0.38rem;
}

.h99-en-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.72;
  color: var(--ink-secondary);
  white-space: pre-line;
}

/* Special Banners */
.h99-special-banner {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  padding: 0.95rem 1.05rem;
  border-radius: var(--radius-md);
  margin: 1rem 0;
}

.h99-special-banner--info {
  background: var(--semantic-info-soft);
  border: 1px solid rgba(45, 90, 136, 0.24);
}

.h99-special-banner--warn {
  background: var(--semantic-warn-soft);
  border: 1px solid var(--semantic-warn-border);
}

.h99-special-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.h99-special-banner--info .h99-special-icon {
  color: var(--semantic-info);
}

.h99-special-banner--warn .h99-special-icon {
  color: var(--semantic-warn);
}

.h99-special-body h3 {
  margin: 0 0 0.35rem;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.h99-special-body p {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.h99-special-body code {
  font-family: var(--font-mono);
  font-size: 0.8em;
  padding: 0.08rem 0.32rem;
  border-radius: 4px;
  background: var(--bg-surface);
  color: var(--ink-primary);
}

.h99-special-actions {
  margin-top: 0.75rem;
}

/* Code Blocks */
.h99-code-section {
  margin-top: 0.95rem;
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border-code);
  background: var(--bg-code);
}

.h99-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.5rem 0.8rem;
  background: var(--bg-code-header);
  border-bottom: 1px solid var(--border-code);
}

.h99-code-title {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--ink-code-muted);
}

.h99-code-header-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.h99-code-action {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.55rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(232, 236, 242, 0.16);
  background: transparent;
  color: var(--ink-code);
  font-size: 0.74rem;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.h99-code-action:hover {
  background: rgba(255, 255, 255, 0.08);
}

.h99-code-action--accent {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.h99-code-action--accent:hover {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.h99-code-pre {
  margin: 0;
  padding: 0.9rem 1rem;
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: 0.82rem;
  line-height: 1.62;
  color: var(--ink-code);
}

/* Editor Card */
.h99-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}

.h99-card-head-left {
  display: flex;
  align-items: baseline;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.h99-card-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.h99-save-hint {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.h99-editor-tools {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.h99-editor-frame {
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border-strong);
  background: var(--bg-code);
  transition: border-color 0.15s ease;
}

.h99-editor-frame:focus-within {
  border-color: var(--accent);
}

.h99-textarea {
  display: block;
  width: 100%;
  min-height: 168px;
  padding: 0.95rem 1rem;
  border: none;
  background: transparent;
  color: var(--ink-code);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  line-height: 1.65;
  resize: vertical;
  outline: none;
  tab-size: 2;
}

.h99-textarea::placeholder {
  color: var(--ink-code-muted);
  opacity: 0.75;
}

.h99-verify-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.85rem;
}

.h99-engine-pill {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--ink-muted);
}

/* Shared Buttons */
.h99-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.48rem 0.9rem;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-family: var(--font-sans);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.h99-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.h99-btn--primary {
  background: var(--accent);
  color: var(--accent-contrast);
}

.h99-btn--primary:hover:not(:disabled) {
  background: var(--accent-hover);
}

.h99-btn--outline {
  background: var(--bg-surface);
  border-color: var(--accent-border);
  color: var(--accent);
}

.h99-btn--outline:hover:not(:disabled) {
  background: var(--accent-soft);
}

.h99-btn--subtle {
  background: var(--bg-elevated);
  border-color: var(--border-subtle);
  color: var(--ink-primary);
  font-weight: 500;
  padding: 0.38rem 0.7rem;
  font-size: 0.78rem;
}

.h99-btn--subtle:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.h99-btn--ghost {
  background: transparent;
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.h99-spin {
  animation: h99-spin 0.9s linear infinite;
}

@keyframes h99-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Verification Result Box */
.h99-result-box {
  margin-top: 1rem;
  padding: 1rem 1.05rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
}

.h99-result-box--pass {
  background: var(--semantic-ok-soft);
  border-color: rgba(38, 106, 74, 0.28);
}

.h99-result-box--mismatch,
.h99-result-box--error {
  background: var(--semantic-error-soft);
  border-color: rgba(166, 52, 52, 0.28);
}

.h99-result-box--offline-checklist,
.h99-result-box--empty {
  background: var(--semantic-warn-soft);
  border-color: var(--semantic-warn-border);
}

.h99-result-head {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
}

.h99-result-box--pass .h99-result-head > svg {
  color: var(--semantic-ok);
  flex-shrink: 0;
  margin-top: 2px;
}

.h99-result-box--mismatch .h99-result-head > svg,
.h99-result-box--error .h99-result-head > svg {
  color: var(--semantic-error);
  flex-shrink: 0;
  margin-top: 2px;
}

.h99-result-box--offline-checklist .h99-result-head > svg,
.h99-result-box--empty .h99-result-head > svg {
  color: var(--semantic-warn);
  flex-shrink: 0;
  margin-top: 2px;
}

.h99-result-titles strong {
  display: block;
  font-size: 0.9rem;
  color: var(--ink-primary);
  margin-bottom: 0.2rem;
}

.h99-result-titles p {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.h99-cases-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.8rem;
}

.h99-case-row {
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.h99-case-expr {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.4rem;
}

.h99-case-expr code {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-primary);
  word-break: break-word;
}

.h99-case-badge {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.1rem 0.38rem;
  border-radius: 4px;
}

.h99-case-row.is-pass .h99-case-badge {
  background: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.h99-case-row.is-fail .h99-case-badge {
  background: var(--semantic-error-soft);
  color: var(--semantic-error);
}

.h99-case-outputs {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.h99-case-io {
  display: flex;
  align-items: baseline;
  gap: 0.55rem;
  font-size: 0.78rem;
}

.h99-case-lbl {
  flex-shrink: 0;
  color: var(--ink-muted);
  min-width: 52px;
}

.h99-case-io code {
  font-family: var(--font-mono);
  color: var(--ink-primary);
  word-break: break-word;
}

.h99-stderr-pre {
  margin: 0.75rem 0 0;
  padding: 0.75rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--bg-code);
  color: var(--ink-code);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  line-height: 1.55;
  overflow-x: auto;
}

/* Interactive Offline Checklist */
.h99-checklist-box {
  margin-top: 0.9rem;
  padding: 0.9rem 0.95rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.h99-checklist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.65rem;
}

.h99-checklist-title {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.h99-checklist-count {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--accent);
}

.h99-checklist {
  list-style: none;
  margin: 0 0 0.85rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.h99-check-label {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  cursor: pointer;
}

.h99-checkbox {
  margin-top: 3px;
  accent-color: var(--accent);
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

.h99-check-text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  font-size: 0.82rem;
  line-height: 1.5;
}

.h99-check-text strong {
  color: var(--ink-primary);
}

.h99-check-text span {
  color: var(--ink-secondary);
}

.h99-checklist-actions,
.h99-result-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
}

/* Progressive Hints */
.h99-hint-step-tag {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
}

.h99-hints-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.h99-hint-tier {
  padding: 0.85rem 0.9rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-strong);
  background: var(--bg-canvas);
  transition: all 0.18s ease;
}

.h99-hint-tier.is-revealed {
  border-style: solid;
  border-color: var(--accent-border);
  background: var(--bg-surface);
}

.h99-hint-tier-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.5rem;
}

.h99-tier-num {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.1rem 0.36rem;
  border-radius: 4px;
  background: var(--bg-elevated);
  color: var(--ink-secondary);
}

.h99-hint-tier.is-revealed .h99-tier-num {
  background: var(--accent-soft);
  color: var(--accent);
}

.h99-tier-name {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.h99-hint-body {
  margin: 0;
  font-size: 0.83rem;
  line-height: 1.62;
  color: var(--ink-secondary);
}

.h99-hint-locked {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.55;
  color: var(--ink-muted);
}

.h99-hint-sig-wrap {
  overflow-x: auto;
}

.h99-hint-sig {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  padding: 0.42rem 0.6rem;
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--ink-primary);
  word-break: break-word;
}

.h99-keyword-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.h99-keyword-chip {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  padding: 0.2rem 0.48rem;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: var(--accent);
}

/* Multi-Solution Comparison */
.h99-solutions-toggle-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.h99-solutions-body {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-subtle);
}

.h99-no-sol-note {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  font-size: 0.86rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.h99-no-sol-note svg {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--semantic-info);
}

.h99-no-sol-note p {
  margin: 0 0 0.4rem;
}

.h99-sol-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.85rem;
}

.h99-sol-tab {
  padding: 0.34rem 0.72rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.h99-sol-tab:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.h99-sol-tab.is-active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
}

.h99-sol-note {
  margin: 0 0 0.75rem;
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--ink-secondary);
  white-space: pre-line;
}

/* Cross-links & Attribution Footer */
.h99-crosslinks-group {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.h99-cross-row {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.h99-cross-label {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  min-width: 112px;
  padding-top: 0.32rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-secondary);
}

.h99-chip-row {
  flex: 1 1 240px;
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.h99-link-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.35rem 0.68rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: left;
}

.h99-link-chip:hover {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
}

.h99-link-chip--accent {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.h99-link-chip--accent:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.h99-attribution {
  margin-top: 1.1rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  font-size: 0.76rem;
  line-height: 1.55;
  color: var(--ink-muted);
}

.h99-inline-ext {
  color: var(--accent);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.h99-inline-ext:hover {
  text-decoration: underline;
}

/* Skeleton & Error States */
.h99-skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.h99-skel-pills {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.h99-skel-pill,
.h99-skel-row,
.h99-skel-line,
.h99-skel-block {
  background: var(--bg-elevated);
  border-radius: var(--radius-md);
  animation: h99-pulse 1.5s ease-in-out infinite;
}

.h99-skel-pill {
  width: 96px;
  height: 32px;
  border-radius: 999px;
}

.h99-skel-grid {
  display: grid;
  grid-template-columns: 316px minmax(0, 1fr);
  gap: 1.25rem;
}

.h99-skel-rail {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.h99-skel-row {
  height: 54px;
}

.h99-skel-main {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.h99-skel-line--lg {
  height: 32px;
  width: 65%;
}

.h99-skel-line--md {
  height: 20px;
  width: 88%;
}

.h99-skel-block {
  height: 110px;
}

.h99-skel-block--tall {
  height: 200px;
}

@keyframes h99-pulse {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

.h99-error-card {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
  padding: 1.25rem;
  border-radius: var(--radius-lg);
  background: var(--semantic-error-soft);
  border: 1px solid rgba(166, 52, 52, 0.25);
  color: var(--semantic-error);
}

.h99-error-body {
  flex: 1 1 220px;
}

.h99-error-body h2 {
  margin: 0 0 0.25rem;
  font-size: 1rem;
  color: var(--ink-primary);
}

.h99-error-body p {
  margin: 0;
  font-size: 0.86rem;
  color: var(--ink-secondary);
}

/* Responsive Breakpoints (Tablet & Mobile 390px) */
@media (max-width: 980px) {
  .h99-hero {
    grid-template-columns: 1fr;
    gap: 1rem;
  }

  .h99-layout,
  .h99-skel-grid {
    grid-template-columns: 1fr;
  }

  .h99-mobile-rail-btn {
    display: inline-flex;
  }

  .h99-rail {
    position: static;
    max-height: 360px;
    display: none;
  }

  .h99-rail.is-mobile-open {
    display: flex;
  }

  .h99-hints-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 540px) {
  .h99-arena {
    padding: 1rem 0.75rem 3rem;
  }

  .h99-cat-scroll {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 0.25rem;
    -webkit-overflow-scrolling: touch;
  }

  .h99-search-wrap {
    max-width: none;
    flex-basis: 100%;
  }

  .h99-filter-group {
    width: 100%;
    justify-content: space-between;
  }

  .h99-mobile-rail-btn {
    width: 100%;
    justify-content: center;
  }

  .h99-topbar-actions {
    width: 100%;
    justify-content: space-between;
  }

  .h99-verify-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .h99-cross-row {
    flex-direction: column;
    gap: 0.45rem;
  }

  .h99-cross-label {
    padding-top: 0;
  }

  .h99-kbd-hint {
    display: none;
  }
}

/* V4 Verification Diff & Micro-interactions */
.h99-result-box {
  animation: h99-fade-in 0.16s var(--ease-out-quart);
}

.h99-result-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.2rem;
}

.h99-result-title-row strong {
  margin-bottom: 0;
}

.h99-error-kind-tag {
  font-family: var(--font-mono);
  font-size: 0.69rem;
  font-weight: 700;
  padding: 0.1rem 0.45rem;
  border-radius: 4px;
}

.h99-error-kind-tag.is-syntax {
  background: var(--semantic-error-soft);
  color: var(--semantic-error);
  border: 1px solid rgba(166, 52, 52, 0.28);
}

.h99-error-kind-tag.is-mismatch {
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
  border: 1px solid var(--semantic-warn-border);
}

.h99-first-mismatch {
  margin-top: 0.8rem;
  padding: 0.78rem 0.88rem;
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
}

.h99-mismatch-label {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--semantic-error);
  margin-bottom: 0.48rem;
}

.h99-diff-grid {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
}

.h99-diff-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: baseline;
  gap: 0.5rem;
  font-size: 0.8rem;
  padding: 0.28rem 0.48rem;
  border-radius: 4px;
  background: var(--bg-canvas);
}

.h99-diff-row dt {
  font-weight: 600;
  color: var(--ink-muted);
}

.h99-diff-row dd {
  margin: 0;
  overflow-x: auto;
}

.h99-diff-row dd code {
  font-family: var(--font-mono);
  color: var(--ink-primary);
  word-break: break-word;
}

.h99-diff-row.is-expected {
  background: var(--semantic-ok-soft);
}

.h99-diff-row.is-expected dt {
  color: var(--semantic-ok);
}

.h99-diff-row.is-actual {
  background: var(--semantic-error-soft);
}

.h99-diff-row.is-actual dt {
  color: var(--semantic-error);
}

.h99-btn:active:not(:disabled),
.h99-cat-pill:active,
.h99-seg-btn:active,
.h99-icon-btn:active:not(:disabled),
.h99-status-btn:active,
.h99-sol-tab:active,
.h99-breakdown-item:active,
.h99-compare-toggle:active {
  transform: translateY(1px) scale(0.985);
}

/* V5 Compact Editorial Progress Breakdown (Category & Difficulty) */
.h99-breakdown-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-left: 0.25rem;
  padding: 0.14rem 0.42rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.71rem;
  font-family: var(--font-sans);
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
}

.h99-breakdown-toggle:hover {
  color: var(--ink-primary);
  border-color: var(--border-strong);
  background: var(--bg-elevated);
}

.h99-breakdown-strip {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.7rem 0.9rem;
  margin-bottom: 1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.h99-breakdown-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: center;
  gap: 0.65rem;
}

.h99-breakdown-label {
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ink-muted);
  white-space: nowrap;
}

.h99-breakdown-items {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.4rem;
}

.h99-breakdown-items--diff {
  grid-template-columns: repeat(4, minmax(110px, 168px));
}

.h99-breakdown-item {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.36rem 0.52rem 0.3rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--ink-secondary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.h99-breakdown-item:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.h99-breakdown-item.is-active {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--accent);
}

.h99-bd-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.3rem;
  min-width: 0;
}

.h99-bd-name {
  font-size: 0.74rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.h99-breakdown-item.is-active .h99-bd-name {
  font-weight: 600;
}

.h99-bd-ratio {
  font-size: 0.7rem;
  color: var(--ink-muted);
  flex-shrink: 0;
}

.h99-breakdown-item.is-active .h99-bd-ratio {
  color: var(--accent);
}

.h99-bd-track {
  display: block;
  width: 100%;
  height: 2px;
  border-radius: 999px;
  background: var(--border-subtle);
  overflow: hidden;
}

.h99-bd-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.24s var(--ease-out-quart);
}

.h99-breakdown-item.is-complete .h99-bd-fill {
  background: var(--semantic-ok);
}

/* V5 Side-by-Side Solution Comparison */
.h99-sol-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}

.h99-sol-toolbar .h99-sol-tabs {
  margin-bottom: 0;
}

.h99-sol-single-tag {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.h99-compare-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  padding: 0.34rem 0.72rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.h99-compare-toggle:hover {
  border-color: var(--accent-border);
  color: var(--accent);
}

.h99-compare-toggle.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.h99-compare-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  align-items: stretch;
}

.h99-compare-pane {
  margin-top: 0;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.h99-compare-pre {
  flex: 1;
  max-height: 360px;
  overflow: auto;
}

.h99-compare-badge {
  padding: 0.05rem 0.36rem;
  border-radius: 4px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--ink-muted);
  font-size: 0.66rem;
  font-weight: 500;
}

.h99-compare-lines {
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.h99-compare-empty {
  flex: 1;
  display: flex;
  align-items: center;
  padding: 1.15rem 1rem;
  background: var(--bg-canvas);
  color: var(--ink-muted);
  font-size: 0.82rem;
  line-height: 1.65;
}

.h99-compare-empty p {
  margin: 0;
}

.h99-compare-notes {
  margin-top: 0.85rem;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.h99-compare-notes-head {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-primary);
  margin-bottom: 0.48rem;
}

.h99-compare-cue-list {
  margin: 0;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
  font-size: 0.82rem;
  line-height: 1.62;
  color: var(--ink-secondary);
}

.h99-compare-cue-list strong {
  color: var(--ink-primary);
  font-weight: 600;
}

.h99-compare-note-text {
  white-space: pre-line;
}

/* V5 Keyboard Focus-Visible Accessibility */
.h99-arena button:focus-visible,
.h99-arena a:focus-visible,
.h99-arena select:focus-visible,
.h99-arena input[type='checkbox']:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.h99-search-input:focus-visible {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

@media (max-width: 1120px) {
  .h99-breakdown-items {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 980px) {
  .h99-compare-grid {
    grid-template-columns: 1fr;
  }

  .h99-breakdown-row {
    grid-template-columns: 1fr;
    gap: 0.35rem;
  }

  .h99-breakdown-items,
  .h99-breakdown-items--diff {
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  }
}

@keyframes h99-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .h99-result-box,
  .h99-skel-pill,
  .h99-skel-row,
  .h99-skel-line,
  .h99-skel-block {
    animation: none;
  }

  .h99-progress-fill,
  .h99-bd-fill,
  .h99-cat-pill,
  .h99-seg-btn,
  .h99-hint-tier,
  .h99-sol-tab,
  .h99-link-chip,
  .h99-breakdown-item,
  .h99-compare-toggle {
    transition: none;
  }

  .h99-btn:active:not(:disabled),
  .h99-cat-pill:active,
  .h99-seg-btn:active,
  .h99-icon-btn:active:not(:disabled),
  .h99-status-btn:active,
  .h99-sol-tab:active,
  .h99-breakdown-item:active,
  .h99-compare-toggle:active {
    transform: none;
  }
}
</style>
