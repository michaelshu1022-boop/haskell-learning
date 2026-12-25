<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import {
  Play,
  Code2,
  Copy,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  XCircle,
  BookMarked,
  Terminal,
  Lightbulb,
  ExternalLink,
  Sliders,
  Sparkles,
  StepForward,
  Network,
  Trophy,
  ArrowUpRight,
  RotateCcw,
  BookmarkCheck,
  Library,
  ArrowRight,
} from 'lucide-vue-next';
import type {
  Chapter,
  CodeSnippet,
  ReaderTheme,
  ReductionScenarioId,
  TypeclassNodeId,
} from '../types/haskell';
import { getSignatureById } from '../data/hackageSignatures';
import {
  getChapterKnowledge,
  REDUCTION_SCENARIO_META,
  TYPECLASS_NODE_META,
} from '../data/chapterKnowledge';
import ManimEmbed from './ManimEmbed.vue';
import ReductionStepper from './ReductionStepper.vue';
import { parseInlineRuns, parseProseBlocks } from '../utils/proseTokenizer';

const props = defineProps<{
  chapter: Chapter;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  isCompleted: boolean;
  readerTheme: ReaderTheme;
  requestedSectionId?: string;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'open-in-workbench', code: string, label?: string): void;
  (e: 'toggle-complete', chapterId: number): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'active-section', sectionId: string): void;
  (e: 'layout-change'): void;
  (e: 'open-reduction', scenarioId: ReductionScenarioId): void;
  (e: 'open-typeclass', nodeId: TypeclassNodeId): void;
  (e: 'open-h99', problemId: string): void;
}>();

const QUIZ_STORAGE_KEY = 'haskell-v4-quiz-answers';
const TAKEAWAY_STORAGE_KEY = 'haskell-v4-takeaways';

const readStoredQuizAnswers = (): Record<string, number> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(QUIZ_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === 'number' && Number.isInteger(val) && val >= 0) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
};

const readStoredTakeaways = (): Record<string, boolean> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TAKEAWAY_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val === true) clean[key] = true;
    }
    return clean;
  } catch {
    return {};
  }
};

const articleRef = ref<HTMLElement | null>(null);
const goalsOpen = ref(false);
const resourcesOpen = ref(false);
const copiedSnippetId = ref<string | null>(null);

// Persisted Interactive Quiz & Takeaway self-check state
const selectedAnswers = ref<Record<string, number>>(readStoredQuizAnswers());
const checkedTakeaways = ref<Record<string, boolean>>(readStoredTakeaways());
const revealedHints = ref<Record<string, boolean>>({});
const openInlineChecks = ref<Record<string, boolean>>({});

// Pedagogically aligned inline self-check checkpoints per chapter:
// Maps section index (0-based) -> chapter.quizzes index (0-based), sharing `haskell-v4-quiz-answers`.
const CHAPTER_INLINE_CHECKS: Record<number, ReadonlyArray<{ secIdx: number; quizIdx: number }>> = {
  1: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 1, quizIdx: 1 },
  ],
  2: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 2, quizIdx: 1 },
  ],
  3: [
    { secIdx: 1, quizIdx: 0 },
    { secIdx: 2, quizIdx: 1 },
  ],
  4: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 3, quizIdx: 1 },
  ],
  5: [
    { secIdx: 1, quizIdx: 0 },
    { secIdx: 2, quizIdx: 1 },
  ],
  6: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 4, quizIdx: 1 },
  ],
  7: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 3, quizIdx: 2 },
  ],
  8: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 3, quizIdx: 2 },
  ],
  9: [
    { secIdx: 1, quizIdx: 0 },
    { secIdx: 3, quizIdx: 2 },
  ],
  10: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 3, quizIdx: 1 },
  ],
  11: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 2, quizIdx: 2 },
  ],
  12: [
    { secIdx: 1, quizIdx: 2 },
    { secIdx: 3, quizIdx: 1 },
  ],
  13: [
    { secIdx: 0, quizIdx: 0 },
    { secIdx: 2, quizIdx: 1 },
  ],
  14: [
    { secIdx: 1, quizIdx: 0 },
    { secIdx: 2, quizIdx: 1 },
  ],
};

// Exercise accordions
const openExHints = ref<Record<number, boolean>>({});
const openExSolutions = ref<Record<number, boolean>>({});

watch(
  selectedAnswers,
  (val) => {
    try {
      window.localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(val));
    } catch {
      // ignore storage quota errors
    }
  },
  { deep: true },
);

watch(
  checkedTakeaways,
  (val) => {
    try {
      window.localStorage.setItem(TAKEAWAY_STORAGE_KEY, JSON.stringify(val));
    } catch {
      // ignore storage quota errors
    }
  },
  { deep: true },
);

const isResourceSectionAnchor = (sectionId?: string): boolean => {
  if (!sectionId) return false;
  return (
    sectionId.endsWith('-extensions') ||
    sectionId.endsWith('-insights') ||
    sectionId.endsWith('-h99') ||
    sectionId.endsWith('-resources')
  );
};

// Auto-expand 延伸资料 if navigated directly to an anchor inside it
watch(
  () => props.requestedSectionId,
  (secId) => {
    if (isResourceSectionAnchor(secId) && !resourcesOpen.value) {
      resourcesOpen.value = true;
      nextTick(() => emit('layout-change'));
    }
  },
  { immediate: true },
);

// Reset ephemeral interactive disclosures when switching chapters (keep persisted quiz answers!)
watch(
  () => props.chapter.id,
  () => {
    revealedHints.value = {};
    openInlineChecks.value = {};
    openExHints.value = {};
    openExSolutions.value = {};
    copiedSnippetId.value = null;
    resourcesOpen.value = isResourceSectionAnchor(props.requestedSectionId);
    nextTick(() => {
      setupSectionObserver();
      emit('layout-change');
    });
  },
);

const relatedSignatures = computed(() =>
  (props.chapter.hackageRefs ?? [])
    .map((id) => getSignatureById(id))
    .filter((sig): sig is NonNullable<typeof sig> => Boolean(sig)),
);

const chapterKnowledge = computed(() => getChapterKnowledge(props.chapter.id));

const hasPracticeGroup = computed(() => {
  return Boolean(
    (props.chapter.pitfallsSummary && props.chapter.pitfallsSummary.length > 0) ||
      (props.chapter.quizzes && props.chapter.quizzes.length > 0) ||
      (props.chapter.exercises && props.chapter.exercises.length > 0),
  );
});

const resourceCounts = computed(() => {
  const extCount = chapterKnowledge.value?.ghcExtensions.length ?? 0;
  const insightCount = chapterKnowledge.value?.deepInsights.length ?? 0;
  const labCount =
    (chapterKnowledge.value?.relatedReductionIds.length ?? 0) +
    (chapterKnowledge.value?.relatedTypeclassIds.length ?? 0);
  const h99Count = chapterKnowledge.value?.relatedH99.length ?? 0;
  const hackageCount = relatedSignatures.value.length;
  const total = extCount + insightCount + labCount + h99Count + hackageCount;
  const parts: string[] = [];
  if (extCount > 0) parts.push(`GHC 扩展 ${extCount} 项`);
  if (insightCount > 0) parts.push(`深度笔记 ${insightCount} 篇`);
  if (labCount > 0) parts.push(`关联实验 ${labCount} 项`);
  if (h99Count > 0) parts.push(`H-99 练习 ${h99Count} 题`);
  if (hackageCount > 0) parts.push(`Hackage 签名 ${hackageCount} 项`);
  return {
    extCount,
    insightCount,
    labCount,
    h99Count,
    hackageCount,
    total,
    summaryText: parts.join(' · '),
  };
});

const hasResourcesGroup = computed(() => resourceCounts.value.total > 0);

const chapterQuizStats = computed(() => {
  const quizzes = props.chapter.quizzes ?? [];
  let answered = 0;
  let correct = 0;
  for (const q of quizzes) {
    const ans = selectedAnswers.value[q.id];
    if (ans !== undefined) {
      answered += 1;
      if (ans === q.correctIndex) correct += 1;
    }
  }
  return { total: quizzes.length, answered, correct };
});

interface InlineCheckBinding {
  secIdx: number;
  quizIdx: number;
  quiz: NonNullable<Chapter['quizzes']>[number];
}

const inlineCheckBindings = computed<InlineCheckBinding[]>(() => {
  const quizzes = props.chapter.quizzes ?? [];
  const secCount = props.chapter.sections.length;
  if (quizzes.length === 0 || secCount === 0) return [];

  const configured = CHAPTER_INLINE_CHECKS[props.chapter.id];
  const pairs =
    configured ??
    [
      ...(secCount >= 2 && quizzes.length >= 1
        ? [{ secIdx: Math.floor(secCount / 3), quizIdx: 0 }]
        : []),
      ...(secCount >= 4 && quizzes.length >= 2
        ? [{ secIdx: Math.floor((secCount * 2) / 3), quizIdx: 1 }]
        : []),
    ];

  const out: InlineCheckBinding[] = [];
  for (const pair of pairs) {
    const quiz = quizzes[pair.quizIdx];
    if (quiz && pair.secIdx >= 0 && pair.secIdx < secCount) {
      out.push({ secIdx: pair.secIdx, quizIdx: pair.quizIdx, quiz });
    }
  }
  return out;
});

const inlineCheckBySection = computed<Record<number, InlineCheckBinding>>(() => {
  const map: Record<number, InlineCheckBinding> = {};
  for (const binding of inlineCheckBindings.value) {
    map[binding.secIdx] = binding;
  }
  return map;
});

const toggleInlineCheck = (quizId: string) => {
  openInlineChecks.value = {
    ...openInlineChecks.value,
    [quizId]: !openInlineChecks.value[quizId],
  };
  nextTick(() => emit('layout-change'));
};

const jumpToChapterQuiz = (quizId: string) => {
  const target =
    document.getElementById(`quiz-card-${quizId}`) ??
    document.getElementById(`ch-${props.chapter.id}-quizzes`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
};

const takeawayKey = (idx: number) => `${props.chapter.id}:${idx}`;

const chapterTakeawayStats = computed(() => {
  const total = props.chapter.takeaways?.length ?? 0;
  let checked = 0;
  for (let i = 0; i < total; i += 1) {
    if (checkedTakeaways.value[takeawayKey(i)]) checked += 1;
  }
  return {
    total,
    checked,
    allDone: total > 0 && checked === total,
    percent: total > 0 ? Math.round((checked / total) * 100) : 0,
  };
});

const hasInlineReduction = computed(() =>
  props.chapter.sections.some((sec) => Boolean(sec.embedReduction)),
);

const chapterBridgeLinks = computed(() => {
  const knowledge = chapterKnowledge.value;
  if (!knowledge) return null;
  const reductionIds = hasInlineReduction.value
    ? knowledge.relatedReductionIds.slice(0, 1)
    : knowledge.relatedReductionIds.slice(0, 2);
  const typeclassIds = knowledge.relatedTypeclassIds.slice(0, 2);
  const primaryH99 = knowledge.relatedH99[0] ?? null;
  const hasAny = reductionIds.length > 0 || typeclassIds.length > 0 || Boolean(primaryH99);
  if (!hasAny) return null;
  return {
    reductionIds,
    typeclassIds,
    primaryH99,
    h99Total: knowledge.relatedH99.length,
  };
});

const openResourcesAndScroll = () => {
  if (!resourcesOpen.value) {
    resourcesOpen.value = true;
  }
  nextTick(() => {
    setupSectionObserver();
    emit('layout-change');
    const el = document.getElementById(`ch-${props.chapter.id}-resources`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
};

const toggleTakeaway = (idx: number) => {
  const key = takeawayKey(idx);
  const next = { ...checkedTakeaways.value };
  if (next[key]) {
    delete next[key];
  } else {
    next[key] = true;
  }
  checkedTakeaways.value = next;
};

const resetChapterQuizzes = () => {
  const next = { ...selectedAnswers.value };
  for (const q of props.chapter.quizzes ?? []) {
    delete next[q.id];
  }
  selectedAnswers.value = next;
  nextTick(() => emit('layout-change'));
};

const toggleResources = () => {
  resourcesOpen.value = !resourcesOpen.value;
  nextTick(() => {
    setupSectionObserver();
    emit('layout-change');
  });
};

const formatH99Badge = (id: string) =>
  /^\d+$/.test(id) ? `P${id.padStart(2, '0')}` : `P${id}`;

const formatDifficultyLabel = (diff: '*' | '**' | '***' | null) => {
  if (diff === '*') return '★ 入门';
  if (diff === '**') return '★★ 中等';
  if (diff === '***') return '★★★ 进阶';
  return '综合';
};

const sectionAnchorId = (secId: string | undefined, idx: number) =>
  secId || `sec-${props.chapter.id}-${idx}`;

const allSectionCodes = (code?: CodeSnippet, extraCodes?: CodeSnippet[]): CodeSnippet[] => {
  const list: CodeSnippet[] = [];
  if (code) list.push(code);
  if (extraCodes && extraCodes.length > 0) list.push(...extraCodes);
  return list;
};

const handleCopyCode = async (snippet: CodeSnippet) => {
  try {
    await navigator.clipboard.writeText(snippet.displayCode || snippet.code);
    copiedSnippetId.value = snippet.id;
    globalThis.setTimeout(() => {
      if (copiedSnippetId.value === snippet.id) copiedSnippetId.value = null;
    }, 1500);
  } catch {
    // Ignore clipboard restrictions
  }
};

const runSnippet = (snippet: CodeSnippet) => {
  emit('load-ghci', snippet.code, `${props.chapter.partNumber} · ${snippet.title}`);
};

const openSnippetInWorkbench = (snippet: CodeSnippet) => {
  emit('open-in-workbench', snippet.code, `${props.chapter.partNumber} · ${snippet.title}`);
};

const checkSnippetType = (snippet: CodeSnippet) => {
  if (!snippet.typeQuery) return;
  const query = snippet.typeQuery.startsWith(':') ? snippet.typeQuery : `:t ${snippet.typeQuery}`;
  emit('load-ghci', query, `类型检查 · ${snippet.title}`);
};

const selectQuizOption = (quizId: string, optionIdx: number) => {
  selectedAnswers.value = { ...selectedAnswers.value, [quizId]: optionIdx };
  nextTick(() => emit('layout-change'));
};

const toggleQuizHint = (quizId: string) => {
  revealedHints.value = { ...revealedHints.value, [quizId]: !revealedHints.value[quizId] };
  nextTick(() => emit('layout-change'));
};

const toggleExHint = (idx: number) => {
  openExHints.value = { ...openExHints.value, [idx]: !openExHints.value[idx] };
  nextTick(() => emit('layout-change'));
};

const toggleExSolution = (idx: number) => {
  openExSolutions.value = { ...openExSolutions.value, [idx]: !openExSolutions.value[idx] };
  nextTick(() => emit('layout-change'));
};

const toggleGoals = () => {
  goalsOpen.value = !goalsOpen.value;
  nextTick(() => emit('layout-change'));
};

const queryHackageType = (name: string) => {
  const firstToken = name.split('/')[0]?.trim().split(' ')[0]?.trim() ?? name;
  emit('load-ghci', `:t ${firstToken}`, `Hackage 签名验证 · ${firstToken}`);
};

// Track current reading section for sidebar highlight
let sectionObserver: IntersectionObserver | null = null;

const setupSectionObserver = () => {
  sectionObserver?.disconnect();
  sectionObserver = null;
  if (!articleRef.value || typeof IntersectionObserver === 'undefined') return;

  const targets = articleRef.value.querySelectorAll<HTMLElement>('[data-section-anchor]');
  if (targets.length === 0) return;

  sectionObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      const topEntry = visible[0];
      if (topEntry) {
        const id = topEntry.target.getAttribute('data-section-anchor');
        if (id) emit('active-section', id);
      }
    },
    {
      rootMargin: '-72px 0px -65% 0px',
      threshold: 0.01,
    },
  );

  targets.forEach((el) => sectionObserver?.observe(el));
};

onMounted(() => {
  setupSectionObserver();
});

onUnmounted(() => {
  sectionObserver?.disconnect();
  sectionObserver = null;
});
</script>

<template>
  <article ref="articleRef" class="monograph-reader" :key="chapter.id">
    <!-- Asymmetric Scholarly Chapter Opener (No generic centered marketing hero) -->
    <header class="chapter-opener reveal-block">
      <div class="opener-eyebrow-row mono-num">
        <span class="opener-part">{{ chapter.partNumber }}</span>
        <span class="opener-meta-sep" aria-hidden="true">·</span>
        <span class="opener-meta">{{ chapter.difficulty }}</span>
        <span class="opener-meta-sep" aria-hidden="true">·</span>
        <span class="opener-meta">{{ chapter.readingMinutes }} 分钟</span>
        <template v-if="chapter.lyahTitle">
          <span class="opener-divider" aria-hidden="true">/</span>
          <span class="opener-lyah">{{ chapter.lyahTitle }}</span>
        </template>
      </div>

      <h1 class="opener-title">{{ chapter.title }}</h1>
      <p class="opener-subtitle">{{ chapter.subtitle }}</p>

      <blockquote v-if="chapter.epigraph" class="opener-epigraph">
        <p class="epigraph-quote">“{{ chapter.epigraph.quote }}”</p>
        <footer v-if="chapter.epigraph.source" class="epigraph-source">
          — {{ chapter.epigraph.source }}
        </footer>
      </blockquote>

      <p class="opener-summary">{{ chapter.summary }}</p>

      <!-- Compact Expandable Learning Goals Strip (Collapsed by default) -->
      <div v-if="chapter.learningGoals.length > 0" class="goals-strip">
        <button
          type="button"
          class="goals-toggle"
          :aria-expanded="goalsOpen"
          @click="toggleGoals"
        >
          <span class="goals-toggle-left">
            <BookMarked :size="13" />
            <span>阅读目标</span>
            <span class="goals-count mono-num">· {{ chapter.learningGoals.length }}</span>
          </span>
          <ChevronDown
            :size="14"
            class="goals-chevron"
            :class="{ 'is-rotated': goalsOpen }"
          />
        </button>

        <ol v-if="goalsOpen" class="goals-list">
          <li v-for="(goal, gIdx) in chapter.learningGoals" :key="gIdx" class="goal-item">
            <span class="goal-idx mono-num">0{{ gIdx + 1 }}</span>
            <span>{{ goal }}</span>
          </li>
        </ol>
      </div>
    </header>

    <!-- Continuous Immersive Vertical Reading Flow -->
    <div class="chapter-flow">
      <section
        v-for="(sec, sIdx) in chapter.sections"
        :id="sectionAnchorId(sec.id, sIdx)"
        :key="sectionAnchorId(sec.id, sIdx)"
        :data-section-anchor="sectionAnchorId(sec.id, sIdx)"
        class="reading-section reveal-block"
      >
        <div class="prose-col">
          <div class="section-heading-wrap">
            <span class="section-index mono-num">§ {{ chapter.id }}.{{ sIdx + 1 }}</span>
            <h2 class="section-heading">{{ sec.heading }}</h2>
          </div>

          <p v-if="sec.lead" class="section-lead">{{ sec.lead }}</p>

          <div class="prose-paragraphs">
            <template v-for="(para, pIdx) in sec.content" :key="pIdx">
              <template v-for="(block, bIdx) in parseProseBlocks(para)" :key="`${pIdx}-${bIdx}`">
                <p v-if="block.type === 'paragraph'" class="prose-p">
                  <template v-for="(run, rIdx) in block.runs" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">
                      <template v-for="(child, cIdx) in run.children" :key="cIdx">
                        <code v-if="child.kind === 'code'" class="inline-code">{{ child.text }}</code>
                        <span v-else-if="child.kind === 'math'" class="prose-math">{{ child.text }}</span>
                        <template v-else>{{ child.text }}</template>
                      </template>
                    </strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </p>

                <ol v-else-if="block.type === 'list' && block.ordered" class="prose-list prose-list--ordered">
                  <li v-for="(itemRuns, iIdx) in block.items" :key="iIdx" class="prose-list-item">
                    <template v-for="(run, rIdx) in itemRuns" :key="rIdx">
                      <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                      <strong v-else-if="run.kind === 'bold'" class="prose-strong">
                        <template v-for="(child, cIdx) in run.children" :key="cIdx">
                          <code v-if="child.kind === 'code'" class="inline-code">{{ child.text }}</code>
                          <span v-else-if="child.kind === 'math'" class="prose-math">{{ child.text }}</span>
                          <template v-else>{{ child.text }}</template>
                        </template>
                      </strong>
                      <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                      <template v-else>{{ run.text }}</template>
                    </template>
                  </li>
                </ol>

                <ul v-else-if="block.type === 'list'" class="prose-list">
                  <li v-for="(itemRuns, iIdx) in block.items" :key="iIdx" class="prose-list-item">
                    <template v-for="(run, rIdx) in itemRuns" :key="rIdx">
                      <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                      <strong v-else-if="run.kind === 'bold'" class="prose-strong">
                        <template v-for="(child, cIdx) in run.children" :key="cIdx">
                          <code v-if="child.kind === 'code'" class="inline-code">{{ child.text }}</code>
                          <span v-else-if="child.kind === 'math'" class="prose-math">{{ child.text }}</span>
                          <template v-else>{{ child.text }}</template>
                        </template>
                      </strong>
                      <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                      <template v-else>{{ run.text }}</template>
                    </template>
                  </li>
                </ul>

                <pre v-else class="prose-fenced-code"><code>{{ block.code }}</code></pre>
              </template>
            </template>
          </div>
        </div>

        <!-- Optional Imperative vs Haskell 2-Column Breakout Comparison Plate -->
        <div v-if="sec.imperativeContrast" class="breakout-plate contrast-plate">
          <div class="contrast-header">
            <h3 class="contrast-title">{{ sec.imperativeContrast.title }}</h3>
          </div>

          <div class="contrast-grid">
            <div class="contrast-col contrast-col--imperative">
              <div class="contrast-col-head mono-num">
                {{ sec.imperativeContrast.imperativeLabel || '命令式' }}
              </div>
              <pre class="contrast-code"><code>{{ sec.imperativeContrast.imperative }}</code></pre>
            </div>

            <div class="contrast-col contrast-col--haskell">
              <div class="contrast-col-head mono-num">Haskell</div>
              <pre class="contrast-code"><code>{{ sec.imperativeContrast.haskell }}</code></pre>
            </div>
          </div>

          <p class="contrast-insight">
            <Lightbulb :size="14" class="insight-icon" />
            <span>{{ sec.imperativeContrast.insight }}</span>
          </p>
        </div>

        <!-- Optional Equational Reasoning Derivation Ladder -->
        <div v-if="sec.derivation" class="prose-col">
          <div class="derivation-plate">
            <div class="derivation-head">
              <h3 class="derivation-title">{{ sec.derivation.title }}</h3>
            </div>

            <ol class="derivation-steps">
              <li
                v-for="(step, dIdx) in sec.derivation.steps"
                :key="dIdx"
                class="derivation-row"
              >
                <span class="derivation-eq mono-num">{{ dIdx === 0 ? '  ' : '==' }}</span>
                <div class="derivation-body">
                  <code class="derivation-expr">{{ step.expression }}</code>
                  <span class="derivation-note">{{ step.note }}</span>
                </div>
              </li>
            </ol>
          </div>
        </div>

        <!-- Optional Scholarly Key Points Margin Summary -->
        <div v-if="sec.keyPoints && sec.keyPoints.length > 0" class="prose-col">
          <aside class="keypoints-note" aria-label="核心要点摘录">
            <span class="keypoints-kicker">核心要点</span>
            <ul class="keypoints-list">
              <li v-for="(kp, kIdx) in sec.keyPoints" :key="kIdx">
                <template v-for="(run, rIdx) in parseInlineRuns(kp)" :key="rIdx">
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">
                    <template v-for="(child, cIdx) in run.children" :key="cIdx">
                      <code v-if="child.kind === 'code'" class="inline-code">{{ child.text }}</code>
                      <span v-else-if="child.kind === 'math'" class="prose-math">{{ child.text }}</span>
                      <template v-else>{{ child.text }}</template>
                    </template>
                  </strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </li>
            </ul>
          </aside>
        </div>

        <!-- Optional Inline Runnable Code Plates (code + extraCodes) -->
        <div
          v-for="snippet in allSectionCodes(sec.code, sec.extraCodes)"
          :key="snippet.id"
          class="breakout-plate code-plate"
        >
          <div class="code-plate-head">
            <div class="code-plate-info">
              <span class="code-plate-title">{{ snippet.title }}</span>
              <span v-if="snippet.description" class="code-plate-desc">{{ snippet.description }}</span>
            </div>

            <div class="code-plate-actions">
              <button
                type="button"
                class="code-action-ghost"
                :title="copiedSnippetId === snippet.id ? '已复制' : '复制代码'"
                @click="handleCopyCode(snippet)"
              >
                <Check v-if="copiedSnippetId === snippet.id" :size="13" />
                <Copy v-else :size="13" />
                <span>{{ copiedSnippetId === snippet.id ? '已复制' : '复制' }}</span>
              </button>

              <button
                v-if="snippet.typeQuery"
                type="button"
                class="code-action-ghost mono-num"
                :title="`在 GHCi 查看 ${snippet.typeQuery} 的多态类型`"
                @click="checkSnippetType(snippet)"
              >
                <Code2 :size="13" />
                <span>:t</span>
              </button>

              <button
                type="button"
                class="code-action-workbench"
                title="在编程工作台打开并运行求值可视化"
                @click="openSnippetInWorkbench(snippet)"
              >
                <Sparkles :size="13" />
                <span>工作台</span>
              </button>

              <button
                type="button"
                class="code-action-run"
                title="在 GHCi 中运行"
                @click="runSnippet(snippet)"
              >
                <Play :size="13" />
                <span>运行</span>
              </button>
            </div>
          </div>

          <pre class="code-plate-body"><code>{{ snippet.displayCode || snippet.code }}</code></pre>

          <div v-if="snippet.expectedOutput" class="code-plate-output mono-num">
            <span class="output-label" aria-label="预期输出">⇒</span>
            <code class="output-val">{{ snippet.expectedOutput }}</code>
          </div>
        </div>

        <!-- Optional Inline Equational Reduction Stepper -->
        <div v-if="sec.embedReduction" class="breakout-plate reduction-embed-wrap">
          <ReductionStepper
            :scenario-id="sec.embedReduction"
            :compact="true"
            @load-ghci="(code: string, label?: string) => emit('load-ghci', code, label)"
            @open-reduction-lab="(id: ReductionScenarioId) => emit('open-reduction', id)"
          />
        </div>

        <!-- Optional Inline Manim Motion Film -->
        <div v-if="sec.embedAnimation" class="breakout-plate">
          <ManimEmbed
            :animation-id="sec.embedAnimation"
            @load-ghci="(code, label) => emit('load-ghci', code, label)"
          />
        </div>

        <!-- Optional Pitfall / Intuition Trap Callout -->
        <div v-if="sec.pitfall" class="prose-col">
          <aside class="pitfall-callout" role="note" aria-label="易错点与直觉陷阱">
            <div class="pitfall-head">
              <AlertTriangle :size="15" />
              <h3 class="pitfall-title">{{ sec.pitfall.title }}</h3>
            </div>
            <p class="pitfall-body">
              <template v-for="(run, rIdx) in parseInlineRuns(sec.pitfall.body)" :key="rIdx">
                <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                <strong v-else-if="run.kind === 'bold'" class="prose-strong">
                  <template v-for="(child, cIdx) in run.children" :key="cIdx">
                    <code v-if="child.kind === 'code'" class="inline-code">{{ child.text }}</code>
                    <span v-else-if="child.kind === 'math'" class="prose-math">{{ child.text }}</span>
                    <template v-else>{{ child.text }}</template>
                  </template>
                </strong>
                <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                <template v-else>{{ run.text }}</template>
              </template>
            </p>

            <div
              v-if="sec.pitfall.wrongCode || sec.pitfall.rightCode"
              class="pitfall-code-grid"
            >
              <div v-if="sec.pitfall.wrongCode" class="pitfall-code-box pitfall-code-box--wrong">
                <span class="pitfall-code-tag mono-num">× 常见错误写法</span>
                <pre><code>{{ sec.pitfall.wrongCode }}</code></pre>
              </div>
              <div v-if="sec.pitfall.rightCode" class="pitfall-code-box pitfall-code-box--right">
                <span class="pitfall-code-tag mono-num">✓ 推荐写法</span>
                <pre><code>{{ sec.pitfall.rightCode }}</code></pre>
              </div>
            </div>
          </aside>
        </div>

        <!-- Optional Inline Reading Self-Check (Shared with Chapter-End Quiz State) -->
        <div v-if="inlineCheckBySection[sIdx]" class="prose-col">
          <aside
            class="inline-check-card"
            :class="{
              'is-open': openInlineChecks[inlineCheckBySection[sIdx]!.quiz.id],
              'is-correct':
                selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] ===
                inlineCheckBySection[sIdx]!.quiz.correctIndex,
              'is-wrong':
                selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined &&
                selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !==
                  inlineCheckBySection[sIdx]!.quiz.correctIndex,
            }"
            :aria-label="`小节行内自检 Q${inlineCheckBySection[sIdx]!.quizIdx + 1}`"
          >
            <button
              type="button"
              class="inline-check-toggle"
              :aria-expanded="Boolean(openInlineChecks[inlineCheckBySection[sIdx]!.quiz.id])"
              @click="toggleInlineCheck(inlineCheckBySection[sIdx]!.quiz.id)"
            >
              <div class="inline-check-head">
                <span class="inline-check-kicker mono-num">
                  <CheckCircle2
                    v-if="
                      selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] ===
                      inlineCheckBySection[sIdx]!.quiz.correctIndex
                    "
                    :size="13"
                    class="inline-check-status-ok"
                  />
                  <XCircle
                    v-else-if="selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined"
                    :size="13"
                    class="inline-check-status-err"
                  />
                  <HelpCircle v-else :size="13" class="inline-check-status-idle" />
                  <span>自检 Q{{ inlineCheckBySection[sIdx]!.quizIdx + 1 }}</span>
                </span>

                <span class="inline-check-cue">
                  <span>{{
                    openInlineChecks[inlineCheckBySection[sIdx]!.quiz.id]
                      ? '收起'
                      : selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined
                        ? '查看解析'
                        : '展开作答'
                  }}</span>
                  <ChevronDown
                    :size="15"
                    class="inline-check-chevron"
                    :class="{ 'is-rotated': openInlineChecks[inlineCheckBySection[sIdx]!.quiz.id] }"
                  />
                </span>
              </div>

              <p class="inline-check-question">
                <template
                  v-for="(run, rIdx) in parseInlineRuns(inlineCheckBySection[sIdx]!.quiz.question)"
                  :key="rIdx"
                >
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </p>
            </button>

            <div
              v-if="openInlineChecks[inlineCheckBySection[sIdx]!.quiz.id]"
              class="inline-check-body"
            >
              <div
                class="quiz-options inline-check-options"
                role="radiogroup"
                :aria-label="`行内自检 Q${inlineCheckBySection[sIdx]!.quizIdx + 1}`"
              >
                <button
                  v-for="(opt, oIdx) in inlineCheckBySection[sIdx]!.quiz.options"
                  :key="oIdx"
                  type="button"
                  role="radio"
                  :aria-checked="selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] === oIdx"
                  class="quiz-option inline-check-option"
                  :class="{
                    'is-selected': selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] === oIdx,
                    'is-correct':
                      selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined &&
                      oIdx === inlineCheckBySection[sIdx]!.quiz.correctIndex,
                    'is-wrong':
                      selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] === oIdx &&
                      oIdx !== inlineCheckBySection[sIdx]!.quiz.correctIndex,
                  }"
                  @click="selectQuizOption(inlineCheckBySection[sIdx]!.quiz.id, oIdx)"
                >
                  <span class="option-letter mono-num">{{ String.fromCharCode(65 + oIdx) }}</span>
                  <span class="option-text">
                    <template v-for="(run, rIdx) in parseInlineRuns(opt)" :key="rIdx">
                      <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                      <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                      <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                      <template v-else>{{ run.text }}</template>
                    </template>
                  </span>
                  <CheckCircle2
                    v-if="
                      selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined &&
                      oIdx === inlineCheckBySection[sIdx]!.quiz.correctIndex
                    "
                    :size="15"
                    class="option-status-icon is-ok"
                  />
                  <XCircle
                    v-else-if="
                      selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] === oIdx &&
                      oIdx !== inlineCheckBySection[sIdx]!.quiz.correctIndex
                    "
                    :size="15"
                    class="option-status-icon is-err"
                  />
                </button>
              </div>

              <div class="quiz-toolbar inline-check-toolbar">
                <button
                  type="button"
                  class="btn-ghost"
                  @click="toggleQuizHint(inlineCheckBySection[sIdx]!.quiz.id)"
                >
                  <HelpCircle :size="14" />
                  <span>{{
                    revealedHints[inlineCheckBySection[sIdx]!.quiz.id] ? '收起提示' : '查看提示'
                  }}</span>
                </button>

                <button
                  v-if="inlineCheckBySection[sIdx]!.quiz.codeCheck"
                  type="button"
                  class="btn-secondary"
                  @click="
                    emit(
                      'load-ghci',
                      inlineCheckBySection[sIdx]!.quiz.codeCheck!,
                      `行内自检 Q${inlineCheckBySection[sIdx]!.quizIdx + 1} 验证`,
                    )
                  "
                >
                  <Terminal :size="13" />
                  <span>在 GHCi 验证</span>
                </button>

                <button
                  type="button"
                  class="btn-ghost inline-check-jump"
                  @click="jumpToChapterQuiz(inlineCheckBySection[sIdx]!.quiz.id)"
                >
                  <span>定位至章末自测</span>
                </button>
              </div>

              <p v-if="revealedHints[inlineCheckBySection[sIdx]!.quiz.id]" class="quiz-hint">
                <strong>提示：</strong>
                <template
                  v-for="(run, rIdx) in parseInlineRuns(inlineCheckBySection[sIdx]!.quiz.hint)"
                  :key="rIdx"
                >
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </p>

              <div
                v-if="selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] !== undefined"
                class="quiz-explanation"
                :class="
                  selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] ===
                  inlineCheckBySection[sIdx]!.quiz.correctIndex
                    ? 'quiz-explanation--ok'
                    : 'quiz-explanation--wrong'
                "
              >
                <p class="explanation-verdict">
                  {{
                    selectedAnswers[inlineCheckBySection[sIdx]!.quiz.id] ===
                    inlineCheckBySection[sIdx]!.quiz.correctIndex
                      ? '回答正确。'
                      : `正确答案是 ${String.fromCharCode(65 + inlineCheckBySection[sIdx]!.quiz.correctIndex)}。`
                  }}
                </p>
                <p class="explanation-body">
                  <template
                    v-for="(run, rIdx) in parseInlineRuns(
                      inlineCheckBySection[sIdx]!.quiz.explanation,
                    )"
                    :key="rIdx"
                  >
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <!-- Chapter Closing: Takeaways Self-Check, Practice Bridge & Next Chapter Preview -->
      <section
        v-if="
          (chapter.takeaways && chapter.takeaways.length > 0) ||
          chapterBridgeLinks ||
          chapter.nextChapterPreview
        "
        class="prose-col chapter-closing reveal-block"
        aria-label="本章收束与预告"
      >
        <div
          v-if="chapter.takeaways && chapter.takeaways.length > 0"
          class="takeaways-plate"
          :class="{ 'is-all-done': chapterTakeawayStats.allDone }"
        >
          <div class="takeaways-head">
            <span class="plate-label">
              <BookmarkCheck :size="13" class="inline-label-icon" />
              <span>本章要点回顾</span>
            </span>

            <span
              class="takeaways-progress-badge mono-num"
              :class="{
                'is-done': chapterTakeawayStats.allDone,
                'is-partial': chapterTakeawayStats.checked > 0 && !chapterTakeawayStats.allDone,
              }"
            >
              <CheckCircle2 v-if="chapterTakeawayStats.allDone" :size="13" />
              <span>{{ chapterTakeawayStats.checked }} / {{ chapterTakeawayStats.total }}</span>
            </span>
          </div>

          <div
            class="takeaways-progress-track"
            role="progressbar"
            :aria-valuenow="chapterTakeawayStats.checked"
            aria-valuemin="0"
            :aria-valuemax="chapterTakeawayStats.total"
            aria-label="本章要点自检进度"
          >
            <div
              class="takeaways-progress-fill"
              :class="{ 'is-done': chapterTakeawayStats.allDone }"
              :style="{ width: `${chapterTakeawayStats.percent}%` }"
            />
          </div>

          <ul class="takeaways-list">
            <li
              v-for="(item, tIdx) in chapter.takeaways"
              :key="tIdx"
              class="takeaway-row"
            >
              <button
                type="button"
                class="takeaway-btn"
                :class="{ 'is-checked': checkedTakeaways[takeawayKey(tIdx)] }"
                :aria-pressed="Boolean(checkedTakeaways[takeawayKey(tIdx)])"
                @click="toggleTakeaway(tIdx)"
              >
                <span class="takeaway-box" aria-hidden="true">
                  <Check v-if="checkedTakeaways[takeawayKey(tIdx)]" :size="12" :stroke-width="2.6" />
                </span>
                <span class="takeaway-text">
                  <template v-for="(run, rIdx) in parseInlineRuns(item)" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </span>
              </button>
            </li>
          </ul>
        </div>

        <!-- Concise Cross-Link Action Strip (Surfaces Interactive Labs & H-99 Directly) -->
        <aside
          v-if="chapterBridgeLinks"
          class="practice-bridge-card"
          :class="{ 'is-primary-lab-entry': !hasInlineReduction }"
          aria-label="延伸实践入口"
        >
          <div class="bridge-head">
            <span class="plate-label">
              <StepForward :size="13" class="inline-label-icon" />
              <span>延伸实践入口</span>
            </span>

            <button
              v-if="hasResourcesGroup"
              type="button"
              class="btn-ghost bridge-more-btn"
              @click="openResourcesAndScroll"
            >
              <span>全部延伸资料（{{ resourceCounts.total }}）</span>
              <ChevronDown :size="13" />
            </button>
          </div>

          <div class="bridge-actions">
            <button
              v-for="rid in chapterBridgeLinks.reductionIds"
              :key="`bridge-red-${rid}`"
              type="button"
              class="bridge-pill bridge-pill--reduction"
              @click="emit('open-reduction', rid)"
            >
              <StepForward :size="13" class="bridge-pill-icon" />
              <span class="bridge-pill-tag">归约步进</span>
              <span class="bridge-pill-label">{{ REDUCTION_SCENARIO_META[rid].title }}</span>
              <ArrowUpRight :size="12" class="bridge-pill-arrow" />
            </button>

            <button
              v-for="tid in chapterBridgeLinks.typeclassIds"
              :key="`bridge-tc-${tid}`"
              type="button"
              class="bridge-pill bridge-pill--typeclass"
              @click="emit('open-typeclass', tid)"
            >
              <Network :size="13" class="bridge-pill-icon" />
              <span class="bridge-pill-tag">类型类</span>
              <span class="bridge-pill-label mono-num">{{ tid }}</span>
              <ArrowUpRight :size="12" class="bridge-pill-arrow" />
            </button>

            <button
              v-if="chapterBridgeLinks.primaryH99"
              type="button"
              class="bridge-pill bridge-pill--h99"
              @click="emit('open-h99', chapterBridgeLinks.primaryH99.id)"
            >
              <Trophy :size="13" class="bridge-pill-icon" />
              <span class="bridge-pill-tag mono-num">
                H-99 {{ formatH99Badge(chapterBridgeLinks.primaryH99.id) }}
              </span>
              <span class="bridge-pill-label">{{ chapterBridgeLinks.primaryH99.title }}</span>
              <ArrowUpRight :size="12" class="bridge-pill-arrow" />
            </button>
          </div>
        </aside>

        <aside v-if="chapter.nextChapterPreview" class="next-preview-box" aria-label="下一章预告">
          <div class="next-preview-body">
            <span class="plate-label">
              {{
                nextChapter
                  ? `下一章预告 · ${nextChapter.partNumber} ${nextChapter.title}`
                  : '后续学习路径'
              }}
            </span>
            <p class="next-preview-text">
              <template v-for="(run, rIdx) in parseInlineRuns(chapter.nextChapterPreview)" :key="rIdx">
                <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                <template v-else>{{ run.text }}</template>
              </template>
            </p>
          </div>
          <button
            v-if="nextChapter"
            type="button"
            class="btn-secondary next-preview-cta"
            @click="emit('select-chapter', nextChapter.id)"
          >
            <span>进入{{ nextChapter.partNumber }}</span>
            <ArrowRight :size="14" />
          </button>
          <button
            v-else-if="chapterKnowledge && chapterKnowledge.relatedH99.length > 0"
            type="button"
            class="btn-secondary next-preview-cta"
            @click="emit('open-h99', chapterKnowledge.relatedH99[0]!.id)"
          >
            <span>前往 H-99 题库</span>
            <ArrowRight :size="14" />
          </button>
        </aside>
      </section>

      <!-- Appendix Group 1: 练习与自测 (Open by default) -->
      <div
        v-if="hasPracticeGroup"
        class="prose-col appendix-group appendix-group--practice reveal-block"
      >
        <!-- Chapter-End Pitfalls Summary -->
        <section
          v-if="chapter.pitfallsSummary && chapter.pitfallsSummary.length > 0"
          class="appendix-subblock"
        >
          <div class="appendix-header">
            <div class="appendix-heading-row">
              <h2 class="section-heading">常见误区速览</h2>
              <span class="heading-count mono-num">{{ chapter.pitfallsSummary.length }}</span>
            </div>
          </div>

          <dl class="pitfalls-summary-list">
            <div
              v-for="(item, idx) in chapter.pitfallsSummary"
              :key="idx"
              class="pitfalls-summary-item"
            >
              <dt class="summary-dt">
                <AlertTriangle :size="14" class="summary-warn-icon" />
                <span>
                  <template v-for="(run, rIdx) in parseInlineRuns(item.title)" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </span>
              </dt>
              <dd class="summary-dd">
                <template v-for="(run, rIdx) in parseInlineRuns(item.detail)" :key="rIdx">
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </dd>
            </div>
          </dl>
        </section>

        <!-- Interactive Quizzes -->
        <section
          v-if="chapter.quizzes && chapter.quizzes.length > 0"
          :id="`ch-${chapter.id}-quizzes`"
          :data-section-anchor="`ch-${chapter.id}-quizzes`"
          class="appendix-subblock"
        >
          <div class="appendix-header appendix-header--row">
            <div class="appendix-heading-row">
              <h2 class="section-heading">自测思考题</h2>
              <span class="heading-count mono-num">
                <template v-if="chapterQuizStats.answered > 0">
                  已答 {{ chapterQuizStats.answered }}/{{ chapterQuizStats.total }} · 正确 {{ chapterQuizStats.correct }}
                </template>
                <template v-else>{{ chapter.quizzes.length }}</template>
              </span>
            </div>

            <button
              v-if="chapterQuizStats.answered > 0"
              type="button"
              class="btn-ghost quiz-reset-btn"
              @click="resetChapterQuizzes"
            >
              <RotateCcw :size="13" />
              <span>重置作答</span>
            </button>
          </div>

          <div class="quiz-stack">
            <div
              v-for="(quiz, qIdx) in chapter.quizzes"
              :id="`quiz-card-${quiz.id}`"
              :key="quiz.id"
              class="quiz-card"
            >
              <div class="quiz-question-row">
                <span class="quiz-num mono-num">Q{{ qIdx + 1 }}</span>
                <p class="quiz-question">
                  <template v-for="(run, rIdx) in parseInlineRuns(quiz.question)" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </p>
              </div>

              <div class="quiz-options" role="radiogroup" :aria-label="`思考题 ${qIdx + 1}`">
                <button
                  v-for="(opt, oIdx) in quiz.options"
                  :key="oIdx"
                  type="button"
                  role="radio"
                  :aria-checked="selectedAnswers[quiz.id] === oIdx"
                  class="quiz-option"
                  :class="{
                    'is-selected': selectedAnswers[quiz.id] === oIdx,
                    'is-correct': selectedAnswers[quiz.id] !== undefined && oIdx === quiz.correctIndex,
                    'is-wrong':
                      selectedAnswers[quiz.id] === oIdx && oIdx !== quiz.correctIndex,
                  }"
                  @click="selectQuizOption(quiz.id, oIdx)"
                >
                  <span class="option-letter mono-num">{{ String.fromCharCode(65 + oIdx) }}</span>
                  <span class="option-text">
                    <template v-for="(run, rIdx) in parseInlineRuns(opt)" :key="rIdx">
                      <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                      <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                      <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                      <template v-else>{{ run.text }}</template>
                    </template>
                  </span>
                  <CheckCircle2
                    v-if="selectedAnswers[quiz.id] !== undefined && oIdx === quiz.correctIndex"
                    :size="15"
                    class="option-status-icon is-ok"
                  />
                  <XCircle
                    v-else-if="selectedAnswers[quiz.id] === oIdx && oIdx !== quiz.correctIndex"
                    :size="15"
                    class="option-status-icon is-err"
                  />
                </button>
              </div>

              <div class="quiz-toolbar">
                <button
                  type="button"
                  class="btn-ghost"
                  @click="toggleQuizHint(quiz.id)"
                >
                  <HelpCircle :size="14" />
                  <span>{{ revealedHints[quiz.id] ? '收起提示' : '查看提示' }}</span>
                </button>

                <button
                  v-if="quiz.codeCheck"
                  type="button"
                  class="btn-secondary"
                  @click="emit('load-ghci', quiz.codeCheck, `思考题 Q${qIdx + 1} 验证`)"
                >
                  <Terminal :size="13" />
                  <span>在 GHCi 验证</span>
                </button>
              </div>

              <p v-if="revealedHints[quiz.id]" class="quiz-hint">
                <strong>提示：</strong>
                <template v-for="(run, rIdx) in parseInlineRuns(quiz.hint)" :key="rIdx">
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </p>

              <div
                v-if="selectedAnswers[quiz.id] !== undefined"
                class="quiz-explanation"
                :class="
                  selectedAnswers[quiz.id] === quiz.correctIndex
                    ? 'quiz-explanation--ok'
                    : 'quiz-explanation--wrong'
                "
              >
                <p class="explanation-verdict">
                  {{
                    selectedAnswers[quiz.id] === quiz.correctIndex
                      ? '回答正确。'
                      : `正确答案是 ${String.fromCharCode(65 + quiz.correctIndex)}。`
                  }}
                </p>
                <p class="explanation-body">
                  <template v-for="(run, rIdx) in parseInlineRuns(quiz.explanation)" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- Hands-on Exercises -->
        <section
          v-if="chapter.exercises && chapter.exercises.length > 0"
          :id="`ch-${chapter.id}-exercises`"
          :data-section-anchor="`ch-${chapter.id}-exercises`"
          class="appendix-subblock"
        >
          <div class="appendix-header">
            <div class="appendix-heading-row">
              <h2 class="section-heading">动手练习</h2>
              <span class="heading-count mono-num">{{ chapter.exercises.length }}</span>
            </div>
          </div>

          <div class="exercise-stack">
            <div
              v-for="(ex, eIdx) in chapter.exercises"
              :key="eIdx"
              class="exercise-item"
            >
              <p class="exercise-prompt">
                <span class="exercise-num mono-num">0{{ eIdx + 1 }}</span>
                <span>
                  <template v-for="(run, rIdx) in parseInlineRuns(ex.prompt)" :key="rIdx">
                    <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                    <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                    <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                    <template v-else>{{ run.text }}</template>
                  </template>
                </span>
              </p>

              <div class="exercise-controls">
                <button
                  type="button"
                  class="btn-ghost"
                  @click="toggleExHint(eIdx)"
                >
                  <Lightbulb :size="13" />
                  <span>{{ openExHints[eIdx] ? '隐藏思路提示' : '思路提示' }}</span>
                </button>

                <button
                  type="button"
                  class="btn-ghost"
                  @click="toggleExSolution(eIdx)"
                >
                  <Code2 :size="13" />
                  <span>{{ openExSolutions[eIdx] ? '收起参考解答' : '参考解答' }}</span>
                </button>

                <button
                  v-if="ex.ghciCode"
                  type="button"
                  class="btn-secondary"
                  @click="emit('load-ghci', ex.ghciCode, `${chapter.partNumber} 练习 0${eIdx + 1}`)"
                >
                  <Play :size="13" />
                  <span>在 GHCi 试跑</span>
                </button>
              </div>

              <p v-if="openExHints[eIdx]" class="exercise-hint">
                <strong>提示：</strong>
                <template v-for="(run, rIdx) in parseInlineRuns(ex.hint)" :key="rIdx">
                  <code v-if="run.kind === 'code'" class="inline-code">{{ run.text }}</code>
                  <strong v-else-if="run.kind === 'bold'" class="prose-strong">{{ run.text }}</strong>
                  <span v-else-if="run.kind === 'math'" class="prose-math">{{ run.text }}</span>
                  <template v-else>{{ run.text }}</template>
                </template>
              </p>
              <div v-if="openExSolutions[eIdx]" class="exercise-solution">
                <span class="solution-label">参考解答</span>
                <p class="solution-text">{{ ex.solution }}</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Appendix Group 2: 延伸资料 (Collapsed by default with item count summary) -->
      <section
        v-if="hasResourcesGroup"
        :id="`ch-${chapter.id}-resources`"
        class="prose-col appendix-group appendix-group--resources reveal-block"
        aria-label="延伸资料"
      >
        <details class="resources-disclosure" :open="resourcesOpen">
          <summary
            class="resources-summary"
            :aria-expanded="resourcesOpen"
            @click.prevent="toggleResources"
          >
            <div class="resources-summary-main">
              <div class="resources-summary-title-row">
                <Library :size="16" class="resources-icon" />
                <span class="resources-title">延伸资料</span>
                <span class="resources-count-badge mono-num">共 {{ resourceCounts.total }} 项</span>
              </div>
              <p class="resources-summary-meta">{{ resourceCounts.summaryText }}</p>
            </div>
            <span class="resources-toggle-cue">
              <span>{{ resourcesOpen ? '收起' : '展开' }}</span>
              <ChevronDown
                :size="16"
                class="resources-chevron"
                :class="{ 'is-rotated': resourcesOpen }"
              />
            </span>
          </summary>

          <div class="resources-body">
            <!-- 1: GHC Language Extensions -->
            <section
              v-if="chapterKnowledge && chapterKnowledge.ghcExtensions.length > 0"
              :id="`ch-${chapter.id}-extensions`"
              :data-section-anchor="`ch-${chapter.id}-extensions`"
              class="resource-subblock"
            >
              <div class="appendix-header">
                <div class="appendix-heading-row">
                  <h2 class="section-heading resource-heading">GHC 常用扩展</h2>
                  <span class="heading-count mono-num">{{ chapterKnowledge.ghcExtensions.length }}</span>
                </div>
              </div>

              <div class="ext-grid">
                <article
                  v-for="ext in chapterKnowledge.ghcExtensions"
                  :key="ext.name"
                  class="ext-card"
                >
                  <div class="ext-head">
                    <div class="ext-title-row">
                      <Sliders :size="14" class="ext-icon" />
                      <h3 class="ext-name mono-num">{{ ext.name }}</h3>
                    </div>
                    <span class="ext-status mono-num">{{ ext.status }}</span>
                  </div>

                  <div class="ext-meta-row mono-num">
                    <code class="ext-pragma">{{ ext.pragma }}</code>
                    <span class="ext-since">自 {{ ext.since }}</span>
                  </div>

                  <p class="ext-summary">{{ ext.summary }}</p>

                  <pre class="ext-code"><code>{{ ext.example }}</code></pre>
                </article>
              </div>
            </section>

            <!-- 2: HaskellWiki Deep Notes -->
            <section
              v-if="chapterKnowledge && chapterKnowledge.deepInsights.length > 0"
              :id="`ch-${chapter.id}-insights`"
              :data-section-anchor="`ch-${chapter.id}-insights`"
              class="resource-subblock"
            >
              <div class="appendix-header">
                <div class="appendix-heading-row">
                  <h2 class="section-heading resource-heading">HaskellWiki 深度笔记</h2>
                  <span class="heading-count mono-num">{{ chapterKnowledge.deepInsights.length }}</span>
                </div>
              </div>

              <div class="insight-stack">
                <aside
                  v-for="(insight, idx) in chapterKnowledge.deepInsights"
                  :key="idx"
                  class="insight-card"
                  :class="{
                    'insight-card--leak': insight.tag === '空间泄漏',
                    'insight-card--mis': insight.tag === '常见误区',
                  }"
                >
                  <div class="insight-head">
                    <span class="insight-tag mono-num">{{ insight.tag }}</span>
                    <span class="insight-source mono-num">{{ insight.source }}</span>
                  </div>

                  <h3 class="insight-title">
                    <Sparkles v-if="insight.tag === '工程实践'" :size="15" class="insight-title-icon" />
                    <AlertTriangle v-else :size="15" class="insight-title-icon" />
                    <span>{{ insight.title }}</span>
                  </h3>

                  <p class="insight-body">{{ insight.body }}</p>

                  <pre v-if="insight.code" class="insight-code"><code>{{ insight.code }}</code></pre>
                </aside>
              </div>
            </section>

            <!-- 3: Related Interactive Labs -->
            <section
              v-if="
                chapterKnowledge &&
                (chapterKnowledge.relatedReductionIds.length > 0 ||
                  chapterKnowledge.relatedTypeclassIds.length > 0)
              "
              class="resource-subblock"
            >
              <div class="appendix-header">
                <div class="appendix-heading-row">
                  <h2 class="section-heading resource-heading">关联交互实验</h2>
                  <span class="heading-count mono-num">{{ resourceCounts.labCount }}</span>
                </div>
              </div>

              <div class="crosslink-groups">
                <div
                  v-if="chapterKnowledge.relatedReductionIds.length > 0"
                  class="crosslink-group"
                >
                  <span class="crosslink-kicker">等式归约步进场景</span>
                  <div class="crosslink-pills">
                    <button
                      v-for="rid in chapterKnowledge.relatedReductionIds"
                      :key="rid"
                      type="button"
                      class="crosslink-pill crosslink-pill--reduction"
                      @click="emit('open-reduction', rid)"
                    >
                      <StepForward :size="14" class="pill-icon" />
                      <span class="pill-text">
                        <strong>{{ REDUCTION_SCENARIO_META[rid].title }}</strong>
                        <span class="pill-sub mono-num">{{ REDUCTION_SCENARIO_META[rid].subtitle }}</span>
                      </span>
                      <ArrowUpRight :size="13" class="pill-arrow" />
                    </button>
                  </div>
                </div>

                <div
                  v-if="chapterKnowledge.relatedTypeclassIds.length > 0"
                  class="crosslink-group"
                >
                  <span class="crosslink-kicker">类型类图谱节点</span>
                  <div class="crosslink-pills">
                    <button
                      v-for="tid in chapterKnowledge.relatedTypeclassIds"
                      :key="tid"
                      type="button"
                      class="crosslink-pill crosslink-pill--typeclass"
                      @click="emit('open-typeclass', tid)"
                    >
                      <Network :size="13" class="pill-icon" />
                      <span class="pill-mono mono-num">{{ tid }}</span>
                      <span class="pill-desc">{{ TYPECLASS_NODE_META[tid] }}</span>
                      <ArrowUpRight :size="12" class="pill-arrow" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <!-- 4: Curated Related H-99 Problems -->
            <section
              v-if="chapterKnowledge && chapterKnowledge.relatedH99.length > 0"
              :id="`ch-${chapter.id}-h99`"
              :data-section-anchor="`ch-${chapter.id}-h99`"
              class="resource-subblock"
            >
              <div class="appendix-header">
                <div class="appendix-heading-row">
                  <h2 class="section-heading resource-heading">相关 H-99 练习</h2>
                  <span class="heading-count mono-num">{{ chapterKnowledge.relatedH99.length }}</span>
                </div>
              </div>

              <div class="h99-card-grid">
                <button
                  v-for="prob in chapterKnowledge.relatedH99"
                  :key="prob.id"
                  type="button"
                  class="h99-link-card"
                  :title="`前往 H-99 ${formatH99Badge(prob.id)}：${prob.title}`"
                  @click="emit('open-h99', prob.id)"
                >
                  <div class="h99-card-top">
                    <span class="h99-id-badge mono-num">{{ formatH99Badge(prob.id) }}</span>
                    <span class="h99-cat">{{ prob.categoryZh }}</span>
                    <span class="h99-diff mono-num">{{ formatDifficultyLabel(prob.difficulty) }}</span>
                  </div>

                  <div class="h99-title-row">
                    <Trophy :size="14" class="h99-trophy" />
                    <span class="h99-title">{{ prob.title }}</span>
                  </div>

                  <p class="h99-why">{{ prob.why }}</p>

                  <span class="h99-cta" aria-hidden="true">
                    <ArrowUpRight :size="13" />
                  </span>
                </button>
              </div>
            </section>

            <!-- 5: Related Hackage Signatures -->
            <section
              v-if="relatedSignatures.length > 0"
              class="resource-subblock"
            >
              <div class="appendix-header">
                <div class="appendix-heading-row">
                  <h2 class="section-heading resource-heading">相关 Hackage 签名</h2>
                  <span class="heading-count mono-num">{{ relatedSignatures.length }}</span>
                </div>
              </div>
              <div class="hackage-chips">
                <button
                  v-for="sig in relatedSignatures"
                  :key="sig.id"
                  type="button"
                  class="hackage-chip mono-num"
                  :title="`${sig.module} — ${sig.signature}`"
                  @click="queryHackageType(sig.name)"
                >
                  <span class="chip-name">{{ sig.name }}</span>
                  <span class="chip-mod">{{ sig.module.split('/')[0]?.trim() }}</span>
                  <ExternalLink :size="11" class="chip-icon" />
                </button>
              </div>
            </section>
          </div>
        </details>
      </section>

      <!-- Chapter Footer: Mark Complete & Prev/Next Navigation -->
      <footer class="prose-col chapter-footer reveal-block">
        <div class="footer-complete-row">
          <button
            type="button"
            class="complete-toggle-btn"
            :class="{ 'is-done': isCompleted }"
            @click="emit('toggle-complete', chapter.id)"
          >
            <CheckCircle2 :size="16" />
            <span>{{ isCompleted ? '已标记读完（点击取消）' : '标记本章已读完' }}</span>
          </button>
        </div>

        <nav class="chapter-pager" aria-label="上下章导航">
          <button
            v-if="prevChapter"
            type="button"
            class="pager-btn pager-btn--prev"
            @click="emit('select-chapter', prevChapter.id)"
          >
            <span class="pager-dir mono-num">
              <ChevronLeft :size="14" />
              <span>上一章 · {{ prevChapter.partNumber }}</span>
            </span>
            <span class="pager-title">{{ prevChapter.title }}</span>
          </button>
          <div v-else class="pager-spacer" />

          <button
            v-if="nextChapter"
            type="button"
            class="pager-btn pager-btn--next"
            @click="emit('select-chapter', nextChapter.id)"
          >
            <span class="pager-dir mono-num">
              <span>下一章 · {{ nextChapter.partNumber }}</span>
              <ChevronRight :size="14" />
            </span>
            <span class="pager-title">{{ nextChapter.title }}</span>
          </button>
        </nav>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.monograph-reader {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: clamp(1.35rem, 2.5vw, 2.1rem) clamp(1.1rem, 3.5vw, 2.5rem) 4.75rem;
}

.prose-col {
  width: 100%;
  max-width: var(--measure);
  min-width: 0;
  box-sizing: border-box;
  margin-inline: auto;
}

.breakout-plate {
  width: 100%;
  max-width: var(--breakout);
  min-width: 0;
  box-sizing: border-box;
  margin-inline: auto;
  margin-block: var(--rhythm-block);
}

/* Asymmetric Scholarly Chapter Opener */
.chapter-opener {
  width: 100%;
  max-width: var(--measure);
  min-width: 0;
  box-sizing: border-box;
  margin-inline: auto;
  padding-bottom: 1.35rem;
  border-bottom: 1px solid var(--border-subtle);
}

.opener-eyebrow-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.76rem;
  letter-spacing: 0.04em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.48rem;
}

.opener-meta-sep {
  color: var(--ink-muted);
  opacity: 0.5;
  font-weight: 400;
}

.opener-meta {
  color: var(--ink-secondary);
  font-weight: 500;
}

.opener-divider {
  color: var(--ink-muted);
  opacity: 0.45;
  font-weight: 400;
}

.opener-lyah {
  color: var(--ink-muted);
  font-weight: 400;
}

.opener-title {
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 3.4vw, 2.55rem);
  font-weight: 600;
  line-height: 1.16;
  letter-spacing: -0.02em;
  color: var(--ink-primary);
  word-break: keep-all;
  overflow-wrap: break-word;
  text-wrap: balance;
  line-break: strict;
}

.opener-subtitle {
  margin-top: 0.4rem;
  font-size: 1.02rem;
  line-height: 1.5;
  color: var(--ink-secondary);
  font-weight: 400;
}

.opener-epigraph {
  margin: 0.85rem 0 0;
  padding: 0.14rem 0 0.14rem 0.95rem;
  border-left: 2px solid var(--accent-border);
}

.epigraph-quote {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.98rem;
  line-height: 1.55;
  color: var(--ink-secondary);
}

.epigraph-source {
  margin-top: 0.18rem;
  font-size: 0.77rem;
  color: var(--ink-muted);
}

.opener-summary {
  margin-top: 0.85rem;
  font-size: 0.95rem;
  line-height: 1.74;
  color: var(--ink-secondary);
}

/* Learning Goals Strip */
.goals-strip {
  margin-top: 0.92rem;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}

.goals-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.1rem;
  border: none;
  background: transparent;
  color: var(--ink-primary);
  font-size: 0.81rem;
  font-weight: 600;
}

.goals-toggle-left {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  color: var(--accent);
}

.goals-count {
  color: var(--ink-muted);
  font-weight: 500;
}

.goals-chevron {
  color: var(--ink-muted);
  transition: transform 0.2s var(--ease-out-quart);
}

.goals-chevron.is-rotated {
  transform: rotate(180deg);
}

.goals-list {
  list-style: none;
  margin: 0;
  padding: 0.1rem 0 0.72rem;
  display: flex;
  flex-direction: column;
  gap: 0.36rem;
}

.goal-item {
  display: grid;
  grid-template-columns: 1.5rem minmax(0, 1fr);
  gap: 0.42rem;
  font-size: 0.86rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.goal-idx {
  font-size: 0.73rem;
  color: var(--accent);
  padding-top: 0.14rem;
}

/* Reading Sections */
.chapter-flow {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
}

.reading-section {
  min-width: 0;
  max-width: 100%;
  padding-top: var(--rhythm-section);
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.chapter-flow > .reading-section:first-child {
  padding-top: 1.75rem;
}

.reading-section + .reading-section {
  border-top: 1px solid var(--border-subtle);
  margin-top: var(--rhythm-section);
}

.section-heading-wrap {
  margin-bottom: var(--rhythm-heading);
}

.section-index {
  display: inline-block;
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.32rem;
}

.section-heading {
  font-family: var(--font-display);
  font-size: clamp(1.42rem, 2.6vw, 2rem);
  font-weight: 600;
  line-height: 1.28;
  letter-spacing: -0.016em;
  color: var(--ink-primary);
  text-wrap: balance;
  overflow-wrap: break-word;
  line-break: strict;
}

@supports (word-break: auto-phrase) {
  .section-heading {
    word-break: auto-phrase;
  }
}

.section-lead {
  font-size: 1.04rem;
  line-height: 1.76;
  color: var(--ink-secondary);
  margin-bottom: 1.3rem;
  padding-left: 0.95rem;
  border-left: 2px solid var(--border-strong);
}

.prose-paragraphs {
  display: flex;
  flex-direction: column;
  gap: var(--rhythm-prose);
}

.prose-p {
  font-size: 1.03rem;
  line-height: 1.88;
  color: var(--ink-primary);
}

.prose-strong {
  font-weight: 650;
  color: var(--ink-primary);
}

.prose-math {
  font-family: 'Cambria Math', 'STIX Two Math', var(--font-display), Georgia, serif;
  font-size: 0.98em;
  letter-spacing: 0.01em;
  color: var(--ink-primary);
  padding: 0 0.08em;
}

.prose-list {
  margin: 0;
  padding-left: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  font-size: 1rem;
  line-height: 1.82;
  color: var(--ink-primary);
}

.prose-list--ordered {
  list-style-type: decimal;
}

.prose-list-item::marker {
  color: var(--accent);
  font-weight: 600;
}

.prose-fenced-code {
  margin: 0.25rem 0;
  padding: 0.85rem 1.05rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-code);
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  line-height: 1.62;
  overflow-x: auto;
}

/* Imperative vs Haskell Contrast Plate */
.contrast-plate {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  overflow: hidden;
  box-shadow: var(--shadow-paper);
}

.contrast-header {
  padding: 0.68rem 1.1rem;
  border-bottom: 1px solid var(--border-subtle);
}

.plate-label {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  font-size: 0.74rem;
  letter-spacing: 0.03em;
  color: var(--accent);
  font-weight: 600;
}

.inline-label-icon {
  flex-shrink: 0;
}

.contrast-title {
  font-size: 0.96rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.contrast-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.contrast-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.contrast-col--imperative {
  border-right: 1px solid var(--border-subtle);
}

.contrast-col-head {
  padding: 0.48rem 1rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-secondary);
  background-color: var(--bg-elevated);
  border-bottom: 1px solid var(--border-subtle);
}

.contrast-col--haskell .contrast-col-head {
  color: var(--accent);
  background-color: var(--accent-soft);
}

.contrast-code {
  margin: 0;
  padding: 0.95rem 1.05rem;
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-size: 0.82rem;
  line-height: 1.62;
  overflow-x: auto;
  flex: 1;
}

.contrast-insight {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.85rem 1.2rem;
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  font-size: 0.87rem;
  line-height: 1.68;
  color: var(--ink-secondary);
}

.insight-icon {
  margin-top: 0.22rem;
  color: var(--accent);
  flex-shrink: 0;
}

/* Equational Derivation Ladder */
.derivation-plate {
  margin-top: 1.65rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  overflow: hidden;
}

.derivation-head {
  padding: 0.64rem 1.05rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
}

.derivation-title {
  font-size: 0.92rem;
  font-weight: 600;
}

.derivation-steps {
  list-style: none;
  margin: 0;
  padding: 0.5rem 0;
}

.derivation-row {
  display: grid;
  grid-template-columns: 2.2rem minmax(0, 1fr);
  gap: 0.5rem;
  padding: 0.52rem 1.1rem;
  align-items: baseline;
}

.derivation-row + .derivation-row {
  border-top: 1px dashed var(--border-subtle);
}

.derivation-eq {
  font-size: 0.82rem;
  color: var(--accent);
  font-weight: 600;
  user-select: none;
}

.derivation-body {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  min-width: 0;
}

.derivation-expr {
  font-size: 0.85rem;
  color: var(--ink-primary);
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.derivation-note {
  font-size: 0.8rem;
  color: var(--ink-muted);
  line-height: 1.5;
}

/* Margin Key Points */
.keypoints-note {
  margin-top: 1.6rem;
  padding: 1rem 1.2rem;
  border-left: 2px solid var(--accent);
  background-color: var(--bg-surface);
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
}

.keypoints-kicker {
  display: block;
  font-size: 0.69rem;
  letter-spacing: 0.08em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.55rem;
}

.keypoints-list {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  font-size: 0.92rem;
  line-height: 1.7;
  color: var(--ink-secondary);
}

/* Inline Runnable Code Plate */
.code-plate {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-code);
  background-color: var(--bg-code);
  color: var(--ink-code);
  overflow: hidden;
  box-shadow: var(--shadow-paper);
}

.code-plate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.9rem;
  padding: 0.56rem 1rem;
  background-color: var(--bg-code-header);
  border-bottom: 1px solid var(--border-code);
}

.code-plate-info {
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
  min-width: 0;
}

.code-plate-title {
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--ink-code);
}

.code-plate-desc {
  font-size: 0.76rem;
  color: var(--ink-code-muted);
  line-height: 1.45;
}

.code-plate-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
}

.code-action-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 30px;
  padding: 0 0.58rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(232, 236, 242, 0.16);
  background: rgba(255, 255, 255, 0.04);
  color: var(--ink-code-muted);
  font-size: 0.75rem;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.code-action-ghost:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  border-color: rgba(232, 236, 242, 0.3);
}

.code-action-workbench {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  height: 30px;
  padding: 0 0.66rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(115, 191, 178, 0.38);
  background: rgba(115, 191, 178, 0.12);
  color: #a8ddd3;
  font-size: 0.76rem;
  font-weight: 600;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.code-action-workbench:hover {
  background: rgba(115, 191, 178, 0.22);
  border-color: rgba(115, 191, 178, 0.65);
  color: #e4faf5;
}

.code-action-run {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  height: 30px;
  padding: 0 0.78rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background-color: var(--accent);
  color: var(--accent-contrast);
  font-size: 0.77rem;
  font-weight: 600;
  transition: background-color 0.14s ease, transform 0.1s ease;
}

.code-action-run:hover {
  background-color: var(--accent-hover);
  border-color: var(--accent-hover);
}

.code-action-run:active {
  transform: translateY(1px);
}

.code-plate-body {
  margin: 0;
  padding: 1.05rem 1.2rem;
  font-size: 0.86rem;
  line-height: 1.66;
  tab-size: 2;
  overflow-x: auto;
  color: var(--ink-code);
}

.code-plate-output {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem;
  padding: 0.5rem 1.1rem;
  border-top: 1px solid var(--border-code);
  background-color: rgba(255, 255, 255, 0.025);
  font-size: 0.78rem;
}

.output-label {
  color: #7cc4b6;
  font-weight: 600;
  flex-shrink: 0;
}

.output-val {
  color: var(--ink-code);
  white-space: pre-wrap;
  word-break: break-word;
}

/* Anatomy Embed Frame */
.apparatus-embed-wrap {
  margin-block: 2.2rem;
}

/* Pitfall Callout (Terracotta left rule) */
.pitfall-callout {
  margin-top: 1.65rem;
  padding: 1.05rem 1.2rem;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  border: 1px solid var(--semantic-warn-border);
  border-left: 3px solid var(--semantic-warn);
  background-color: var(--semantic-warn-soft);
}

.pitfall-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--semantic-warn);
  margin-bottom: 0.45rem;
}

.pitfall-title {
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--semantic-warn);
}

.pitfall-body {
  font-size: 0.92rem;
  line-height: 1.75;
  color: var(--ink-primary);
}

.pitfall-code-grid {
  margin-top: 0.85rem;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.pitfall-code-box {
  border-radius: var(--radius-sm);
  overflow: hidden;
  border: 1px solid var(--border-code);
  background-color: var(--bg-code);
}

.pitfall-code-tag {
  display: block;
  padding: 0.32rem 0.7rem;
  font-size: 0.71rem;
  font-weight: 600;
  border-bottom: 1px solid var(--border-code);
}

.pitfall-code-box--wrong .pitfall-code-tag {
  color: #f1a3a3;
  background-color: rgba(166, 52, 52, 0.24);
}

.pitfall-code-box--right .pitfall-code-tag {
  color: #9be0be;
  background-color: rgba(38, 106, 74, 0.24);
}

.pitfall-code-box pre {
  margin: 0;
  padding: 0.7rem 0.8rem;
  font-size: 0.8rem;
  line-height: 1.55;
  color: var(--ink-code);
  overflow-x: auto;
}

/* Inline Reading Self-Check (Lightweight Collapsible Card, Shared Quiz State) */
.inline-check-card {
  margin-top: 1.65rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--accent-border);
  background-color: var(--surface-card-bg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
  transition:
    border-color 0.16s var(--ease-out-quart),
    background-color 0.16s var(--ease-out-quart);
}

.inline-check-card.is-open {
  border-color: var(--border-strong);
  border-left-color: var(--accent);
}

.inline-check-card.is-correct {
  border-left-color: var(--semantic-ok);
}

.inline-check-card.is-wrong {
  border-left-color: var(--semantic-error);
}

.inline-check-toggle {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.9rem 1.15rem;
  border: none;
  background-color: transparent;
  color: var(--ink-primary);
  text-align: left;
  transition: background-color 0.14s var(--ease-out-quart);
}

.inline-check-toggle:hover {
  background-color: var(--bg-elevated);
}

.inline-check-toggle:focus-visible {
  outline: var(--focus-ring-width) solid var(--focus-ring-color);
  outline-offset: -2px;
}

.inline-check-head {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 0.75rem;
}

.inline-check-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--accent);
}

.inline-check-status-idle {
  color: var(--accent);
  flex-shrink: 0;
}

.inline-check-status-ok {
  color: var(--semantic-ok);
  flex-shrink: 0;
}

.inline-check-status-err {
  color: var(--semantic-error);
  flex-shrink: 0;
}

.inline-check-cue {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--accent);
  flex-shrink: 0;
}

.inline-check-chevron {
  transition: transform 0.16s var(--ease-out-quart);
}

.inline-check-chevron.is-rotated {
  transform: rotate(180deg);
}

.inline-check-question {
  font-size: 0.93rem;
  font-weight: 600;
  line-height: 1.65;
  color: var(--ink-primary);
}

.inline-check-body {
  padding: 0.85rem 1.15rem 1.05rem;
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
}

.inline-check-option {
  padding: 0.56rem 0.78rem;
  font-size: 0.87rem;
}

.inline-check-toolbar {
  margin-top: 0.75rem;
}

.inline-check-jump {
  margin-left: auto;
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.inline-check-jump:hover {
  color: var(--accent);
}

/* Chapter Closing: Takeaways, Practice Bridge & Next Chapter Preview */
.chapter-closing {
  margin-top: var(--rhythm-section);
  padding-top: var(--rhythm-section);
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.takeaways-plate {
  padding: 1.2rem 1.35rem 1.15rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--surface-card-border);
  border-left: 3px solid var(--accent);
  background-color: var(--surface-card-bg);
  box-shadow: var(--shadow-card);
  transition:
    border-color 0.16s var(--ease-out-quart),
    background-color 0.16s var(--ease-out-quart);
}

.takeaways-plate.is-all-done {
  border-left-color: var(--semantic-ok);
}

.takeaways-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.9rem;
  margin-bottom: 0.7rem;
}

.takeaways-progress-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.18rem 0.56rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1.35;
  transition:
    border-color 0.15s var(--ease-out-quart),
    background-color 0.15s var(--ease-out-quart),
    color 0.15s var(--ease-out-quart);
}

.takeaways-progress-badge.is-partial {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.takeaways-progress-badge.is-done {
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.takeaways-progress-track {
  width: 100%;
  height: 2px;
  border-radius: 999px;
  background-color: var(--border-subtle);
  overflow: hidden;
  margin-bottom: 0.85rem;
}

.takeaways-progress-fill {
  height: 100%;
  background-color: var(--accent);
  border-radius: 999px;
  transition:
    width 0.18s var(--ease-out-quart),
    background-color 0.16s var(--ease-out-quart);
}

.takeaways-progress-fill.is-done {
  background-color: var(--semantic-ok);
}

.takeaways-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.takeaway-btn {
  width: 100%;
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1fr);
  align-items: flex-start;
  gap: 0.62rem;
  padding: 0.5rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background-color: transparent;
  color: var(--ink-primary);
  font-size: 0.92rem;
  line-height: 1.66;
  text-align: left;
  transition:
    background-color 0.14s var(--ease-out-quart),
    border-color 0.14s var(--ease-out-quart);
}

.takeaway-btn:hover {
  background-color: var(--bg-elevated);
}

.takeaway-btn.is-checked {
  background-color: var(--accent-soft);
  border-color: var(--accent-border);
}

.takeaways-plate.is-all-done .takeaway-btn.is-checked {
  background-color: var(--semantic-ok-soft);
  border-color: var(--semantic-ok);
  border-color: color-mix(in srgb, var(--semantic-ok) 42%, transparent);
}

.takeaway-box {
  margin-top: 0.2rem;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1.5px solid var(--border-strong);
  background-color: var(--bg-canvas);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-contrast);
  transition:
    background-color 0.14s var(--ease-out-quart),
    border-color 0.14s var(--ease-out-quart);
}

.takeaway-btn.is-checked .takeaway-box {
  background-color: var(--accent);
  border-color: var(--accent);
}

.takeaways-plate.is-all-done .takeaway-btn.is-checked .takeaway-box {
  background-color: var(--semantic-ok);
  border-color: var(--semantic-ok);
}

.takeaway-text {
  min-width: 0;
  overflow-wrap: break-word;
}

/* Concise Cross-Link Action Strip */
.practice-bridge-card {
  padding: 1.05rem 1.3rem 1.15rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--surface-card-border);
  background-color: var(--surface-card-bg);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.practice-bridge-card.is-primary-lab-entry {
  border-left: 3px solid var(--accent-border);
}

.bridge-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 0.9rem;
}

.bridge-more-btn {
  flex-shrink: 0;
  min-height: 30px;
  padding: 0.25rem 0.55rem;
  font-size: 0.76rem;
  color: var(--accent);
}

.bridge-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.bridge-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  max-width: 100%;
  min-width: 0;
  padding: 0.44rem 0.74rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.8rem;
  line-height: 1.35;
  text-align: left;
  transition:
    border-color 0.14s var(--ease-out-quart),
    background-color 0.14s var(--ease-out-quart),
    color 0.14s var(--ease-out-quart);
}

.bridge-pill:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.bridge-pill-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.bridge-pill-tag {
  font-size: 0.71rem;
  font-weight: 600;
  color: var(--ink-muted);
  flex-shrink: 0;
}

.bridge-pill-label {
  font-weight: 600;
  color: var(--ink-primary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 24ch;
}

.bridge-pill-arrow {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.bridge-pill:hover .bridge-pill-arrow,
.bridge-pill:hover .bridge-pill-label {
  color: var(--accent);
}

.next-preview-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem 1.25rem;
  padding: 1.05rem 1.3rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--surface-card-border);
  border-left: 3px solid var(--border-strong);
  background-color: var(--surface-card-bg);
  box-shadow: var(--shadow-card);
}

.next-preview-body {
  flex: 1 1 280px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.next-preview-text {
  font-size: 0.91rem;
  line-height: 1.7;
  color: var(--ink-secondary);
}

.next-preview-cta {
  flex-shrink: 0;
}

/* Appendix Groups (练习与自测 / 延伸资料) */
.appendix-group {
  margin-top: var(--rhythm-section);
  padding-top: var(--rhythm-section);
  border-top: 1px solid var(--border-subtle);
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.appendix-subblock {
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.appendix-subblock + .appendix-subblock {
  margin-top: 2.5rem;
  padding-top: 2.2rem;
  border-top: 1px dashed var(--border-subtle);
}

.appendix-header {
  margin-bottom: 1.15rem;
}

.appendix-header--row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.65rem 1rem;
}

.appendix-heading-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.55rem;
}

.heading-count {
  font-size: 0.78rem;
  font-weight: 500;
  color: var(--ink-muted);
}

.quiz-reset-btn {
  font-size: 0.78rem;
}

/* Collapsible 延伸资料 Disclosure */
.appendix-group--resources {
  margin-top: 2.5rem;
  padding-top: 0;
  border-top: none;
}

.resources-disclosure {
  border-radius: var(--surface-plate-radius);
  border: 1px solid var(--border-strong);
  background-color: var(--surface-card-bg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.resources-summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.05rem 1.25rem;
  background-color: var(--surface-card-bg);
  transition: background-color 0.16s var(--ease-out-quart);
  user-select: none;
}

.resources-summary::-webkit-details-marker {
  display: none;
}

.resources-summary:hover {
  background-color: var(--bg-elevated);
}

.resources-summary:focus-visible {
  outline: var(--focus-ring-width) solid var(--focus-ring-color);
  outline-offset: -2px;
}

.resources-summary-main {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  min-width: 0;
}

.resources-summary-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.resources-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.resources-title {
  font-family: var(--font-display);
  font-size: 1.15rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.resources-count-badge {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.resources-summary-meta {
  font-size: 0.8rem;
  line-height: 1.5;
  color: var(--ink-muted);
}

.resources-toggle-cue {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
}

.resources-chevron {
  transition: transform 0.2s var(--ease-out-quart);
}

.resources-chevron.is-rotated {
  transform: rotate(180deg);
}

.resources-body {
  padding: 1.45rem 1.25rem 1.65rem;
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 2.15rem;
}

.resource-subblock {
  min-width: 0;
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.resource-subblock + .resource-subblock {
  padding-top: 1.9rem;
  border-top: 1px solid var(--border-subtle);
}

.resource-heading {
  font-size: clamp(1.22rem, 2.2vw, 1.5rem);
}

.pitfalls-summary-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.pitfalls-summary-item {
  padding: 0.9rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--semantic-warn);
  background-color: var(--bg-surface);
}

.summary-dt {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--ink-primary);
  margin-bottom: 0.3rem;
}

.summary-warn-icon {
  color: var(--semantic-warn);
  flex-shrink: 0;
}

.summary-dd {
  margin: 0;
  font-size: 0.89rem;
  line-height: 1.72;
  color: var(--ink-secondary);
}

/* Quizzes */
.quiz-stack {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.quiz-card {
  padding: 1.2rem 1.25rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  scroll-margin-top: calc(var(--header-height) + 24px);
}

.quiz-question-row {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr);
  gap: 0.5rem;
  align-items: baseline;
  margin-bottom: 0.9rem;
}

.quiz-num {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--accent);
}

.quiz-question {
  font-size: 0.96rem;
  font-weight: 600;
  line-height: 1.65;
  color: var(--ink-primary);
}

.quiz-options {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.quiz-option {
  width: 100%;
  display: grid;
  grid-template-columns: 1.65rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.55rem;
  padding: 0.62rem 0.82rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
  font-size: 0.89rem;
  line-height: 1.5;
  text-align: left;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.quiz-option:hover {
  border-color: var(--border-strong);
  background-color: var(--bg-elevated);
}

.quiz-option.is-correct {
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
}

.quiz-option.is-wrong {
  border-color: var(--semantic-error);
  background-color: var(--semantic-error-soft);
}

.option-letter {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.quiz-option.is-correct .option-letter {
  background-color: var(--semantic-ok);
  color: #ffffff;
}

.quiz-option.is-wrong .option-letter {
  background-color: var(--semantic-error);
  color: #ffffff;
}

.option-status-icon.is-ok {
  color: var(--semantic-ok);
}

.option-status-icon.is-err {
  color: var(--semantic-error);
}

.quiz-toolbar {
  margin-top: 0.85rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.quiz-hint {
  margin-top: 0.7rem;
  padding: 0.68rem 0.85rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.quiz-explanation {
  margin-top: 0.8rem;
  padding: 0.8rem 0.95rem;
  border-radius: var(--radius-sm);
  border-left: 3px solid transparent;
  font-size: 0.88rem;
  line-height: 1.68;
}

.quiz-explanation--ok {
  border-left-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
}

.quiz-explanation--wrong {
  border-left-color: var(--semantic-error);
  background-color: var(--semantic-error-soft);
}

.explanation-verdict {
  font-weight: 700;
  margin-bottom: 0.25rem;
  color: var(--ink-primary);
}

.explanation-body {
  color: var(--ink-secondary);
}

/* Exercises */
.exercise-stack {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.exercise-item {
  padding: 1.05rem 1.2rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.exercise-prompt {
  display: grid;
  grid-template-columns: 1.8rem minmax(0, 1fr);
  gap: 0.45rem;
  font-size: 0.94rem;
  line-height: 1.72;
  color: var(--ink-primary);
}

.exercise-num {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--accent);
  padding-top: 0.14rem;
}

.exercise-controls {
  margin-top: 0.75rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.exercise-hint {
  margin-top: 0.7rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.exercise-solution {
  margin-top: 0.7rem;
  padding: 0.78rem 0.95rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
}

.solution-label {
  display: block;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent);
  margin-bottom: 0.3rem;
}

.solution-text {
  font-size: 0.88rem;
  line-height: 1.68;
  color: var(--ink-primary);
  white-space: pre-wrap;
}

/* V3 Chapter Knowledge Enrichment Sections */
.ext-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.95rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.ext-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 1.05rem 1.2rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.ext-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  min-width: 0;
  max-width: 100%;
}

.ext-title-row {
  display: flex;
  align-items: center;
  gap: 0.42rem;
  min-width: 0;
  max-width: 100%;
  flex: 0 1 auto;
}

.ext-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.ext-name {
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--ink-primary);
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.ext-status {
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.ext-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.74rem;
  min-width: 0;
  max-width: 100%;
}

.ext-pragma {
  padding: 0.16rem 0.46rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--ink-primary);
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.ext-since {
  color: var(--ink-muted);
  min-width: 0;
  overflow-wrap: anywhere;
}

.ext-summary {
  margin: 0;
  font-size: 0.89rem;
  line-height: 1.72;
  color: var(--ink-secondary);
  min-width: 0;
  overflow-wrap: anywhere;
}

.ext-code,
.insight-code {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  margin: 0.15rem 0 0;
  padding: 0.72rem 0.9rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  line-height: 1.6;
  color: var(--ink-primary);
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.insight-stack {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.insight-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 1.05rem 1.2rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--accent);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.insight-card--leak,
.insight-card--mis {
  border-left-color: var(--semantic-warn);
}

.insight-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  min-width: 0;
  max-width: 100%;
}

.insight-tag {
  font-size: 0.69rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 0.14rem 0.48rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.insight-card--leak .insight-tag,
.insight-card--mis .insight-tag {
  background-color: var(--semantic-warn-soft, var(--bg-elevated));
  color: var(--semantic-warn);
}

.insight-source {
  font-size: 0.7rem;
  color: var(--ink-muted);
  min-width: 0;
  overflow-wrap: anywhere;
}

.insight-title {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 0.42rem;
  font-size: 0.95rem;
  font-weight: 650;
  line-height: 1.5;
  color: var(--ink-primary);
  min-width: 0;
  overflow-wrap: anywhere;
}

.insight-title-icon {
  flex-shrink: 0;
  color: var(--accent);
  transform: translateY(2px);
}

.insight-card--leak .insight-title-icon,
.insight-card--mis .insight-title-icon {
  color: var(--semantic-warn);
}

.insight-body {
  margin: 0;
  font-size: 0.89rem;
  line-height: 1.74;
  color: var(--ink-secondary);
  min-width: 0;
  overflow-wrap: anywhere;
}

.crosslink-groups {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  min-width: 0;
  max-width: 100%;
}

.crosslink-group {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-width: 0;
  max-width: 100%;
}

.crosslink-kicker {
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.crosslink-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  min-width: 0;
  max-width: 100%;
}

.crosslink-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.48rem;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 0.52rem 0.82rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.83rem;
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.crosslink-pill:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.crosslink-pill--reduction .pill-text {
  display: inline-flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
  overflow-wrap: anywhere;
}

.pill-sub {
  font-size: 0.7rem;
  color: var(--ink-muted);
}

.pill-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.pill-mono {
  font-weight: 700;
  color: var(--accent);
  flex-shrink: 0;
}

.pill-desc {
  font-size: 0.79rem;
  color: var(--ink-secondary);
  min-width: 0;
  overflow-wrap: anywhere;
}

.pill-arrow {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.crosslink-pill:hover .pill-arrow {
  color: var(--accent);
}

.h99-card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.h99-link-card {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 0.95rem 1.05rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;
}

.h99-link-card:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  transform: translateY(-1px);
}

.h99-card-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.72rem;
}

.h99-id-badge {
  font-weight: 700;
  padding: 0.12rem 0.42rem;
  border-radius: 4px;
  background-color: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
}

.h99-cat {
  color: var(--ink-muted);
}

.h99-diff {
  margin-left: auto;
  color: var(--ink-secondary);
  font-weight: 600;
}

.h99-title-row {
  display: flex;
  align-items: baseline;
  gap: 0.38rem;
  font-size: 0.9rem;
  font-weight: 650;
  line-height: 1.45;
  color: var(--ink-primary);
}

.h99-trophy {
  color: var(--accent);
  flex-shrink: 0;
  transform: translateY(2px);
}

.h99-why {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.6;
  color: var(--ink-secondary);
  flex: 1;
}

.h99-cta {
  display: inline-flex;
  align-items: center;
  align-self: flex-end;
  color: var(--ink-muted);
  transition: color 0.15s ease;
}

.h99-link-card:hover .h99-cta {
  color: var(--accent);
}

/* Chapter Footer */
.chapter-footer {
  margin-top: 2.75rem;
  padding-top: 2rem;
  border-top: 1px solid var(--border-strong);
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.footer-kicker {
  display: block;
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  margin-bottom: 0.65rem;
}

.hackage-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.hackage-chip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
  max-width: 100%;
  min-width: 0;
  padding: 0.32rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.76rem;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.hackage-chip:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.chip-mod {
  font-size: 0.69rem;
  color: var(--ink-muted);
}

.chip-icon {
  opacity: 0.55;
}

.footer-complete-row {
  display: flex;
  justify-content: flex-start;
}

.complete-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 40px;
  padding: 0.5rem 1.05rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.86rem;
  font-weight: 600;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.complete-toggle-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.complete-toggle-btn.is-done {
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

.chapter-pager {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
}

.pager-btn {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 0.95rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  text-align: left;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.pager-btn--next {
  text-align: right;
  align-items: flex-end;
}

.pager-btn:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.pager-dir {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.pager-title {
  font-family: var(--font-display);
  font-size: 1.08rem;
  font-weight: 600;
  color: var(--ink-primary);
}

@media (max-width: 768px) {
  .monograph-reader {
    padding: 1.55rem 1rem 4.25rem;
  }

  .contrast-grid,
  .pitfall-code-grid,
  .chapter-pager,
  .h99-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .contrast-col--imperative {
    border-right: none;
    border-bottom: 1px solid var(--border-subtle);
  }

  .pager-spacer {
    display: none;
  }

  .goals-toggle,
  .resources-summary,
  .quiz-option,
  .takeaway-btn,
  .complete-toggle-btn,
  .pager-btn,
  .crosslink-pill,
  .hackage-chip {
    min-height: 44px;
  }

  .code-action-ghost,
  .code-action-workbench {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  height: 30px;
  padding: 0 0.66rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(115, 191, 178, 0.38);
  background: rgba(115, 191, 178, 0.12);
  color: #a8ddd3;
  font-size: 0.76rem;
  font-weight: 600;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.code-action-workbench:hover {
  background: rgba(115, 191, 178, 0.22);
  border-color: rgba(115, 191, 178, 0.65);
  color: #e4faf5;
}

.code-action-run {
    min-height: 40px;
    height: auto;
    padding: 0.4rem 0.72rem;
  }

  .resources-summary {
    align-items: flex-start;
    padding: 0.95rem 1rem;
  }

  .resources-body {
    padding: 1.15rem 0.9rem 1.35rem;
  }

  .takeaways-plate,
  .practice-bridge-card,
  .next-preview-box,
  .quiz-card,
  .exercise-item,
  .ext-card,
  .insight-card {
    padding: 0.95rem 1rem;
  }

  .inline-check-toggle,
  .inline-check-body {
    padding-inline: 0.95rem;
  }

  .inline-check-jump {
    margin-left: 0;
  }
}
</style>
