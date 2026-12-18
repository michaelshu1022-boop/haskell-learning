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
  Clock,
  Layers,
  Terminal,
  Lightbulb,
  ExternalLink,
  Sliders,
  Sparkles,
  StepForward,
  Network,
  Trophy,
  ArrowUpRight,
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

const props = defineProps<{
  chapter: Chapter;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  isCompleted: boolean;
  readerTheme: ReaderTheme;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'toggle-complete', chapterId: number): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'active-section', sectionId: string): void;
  (e: 'layout-change'): void;
  (e: 'open-reduction', scenarioId: ReductionScenarioId): void;
  (e: 'open-typeclass', nodeId: TypeclassNodeId): void;
  (e: 'open-h99', problemId: string): void;
}>();

const articleRef = ref<HTMLElement | null>(null);
const goalsOpen = ref(true);
const copiedSnippetId = ref<string | null>(null);

// Interactive Quiz state per quiz id
const selectedAnswers = ref<Record<string, number>>({});
const revealedHints = ref<Record<string, boolean>>({});

// Exercise accordions
const openExHints = ref<Record<number, boolean>>({});
const openExSolutions = ref<Record<number, boolean>>({});

// Reset local interactive disclosures when switching chapters
watch(
  () => props.chapter.id,
  () => {
    selectedAnswers.value = {};
    revealedHints.value = {};
    openExHints.value = {};
    openExSolutions.value = {};
    copiedSnippetId.value = null;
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

// Safe inline-code tokenizer (`...`) for narrative prose (no v-html)
interface TextRun {
  text: string;
  isCode: boolean;
}

const parseInlineCode = (paragraph: string): TextRun[] => {
  const runs: TextRun[] = [];
  const regex = /`([^`]+)`/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(paragraph)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: paragraph.slice(lastIdx, match.index), isCode: false });
    }
    runs.push({ text: match[1] ?? '', isCode: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < paragraph.length) {
    runs.push({ text: paragraph.slice(lastIdx), isCode: false });
  }
  return runs.length > 0 ? runs : [{ text: paragraph, isCode: false }];
};

const handleCopyCode = async (snippet: CodeSnippet) => {
  try {
    await navigator.clipboard.writeText(snippet.code);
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
        <span class="opener-divider" aria-hidden="true">/</span>
        <span class="opener-lyah">{{ chapter.lyahTitle }}</span>
      </div>

      <h1 class="opener-title">{{ chapter.title }}</h1>
      <p class="opener-subtitle">{{ chapter.subtitle }}</p>

      <blockquote v-if="chapter.epigraph" class="opener-epigraph">
        <p class="epigraph-quote">“{{ chapter.epigraph.quote }}”</p>
        <footer v-if="chapter.epigraph.source" class="epigraph-source">
          — {{ chapter.epigraph.source }}
        </footer>
      </blockquote>

      <div class="opener-meta-strip">
        <span class="meta-item">
          <Layers :size="13" />
          <span>{{ chapter.stageLabel }}</span>
        </span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span class="meta-item">
          <span>难度：{{ chapter.difficulty }}</span>
        </span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span class="meta-item mono-num">
          <Clock :size="13" />
          <span>约 {{ chapter.readingMinutes }} 分钟精读</span>
        </span>
      </div>

      <p class="opener-summary">{{ chapter.summary }}</p>

      <!-- Compact Expandable Learning Goals Strip -->
      <div v-if="chapter.learningGoals.length > 0" class="goals-strip">
        <button
          type="button"
          class="goals-toggle"
          :aria-expanded="goalsOpen"
          @click="toggleGoals"
        >
          <span class="goals-toggle-left">
            <BookMarked :size="14" />
            <span>本章阅读目标（{{ chapter.learningGoals.length }} 项）</span>
          </span>
          <ChevronDown
            :size="15"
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
            <p v-for="(para, pIdx) in sec.content" :key="pIdx" class="prose-p">
              <template v-for="(run, rIdx) in parseInlineCode(para)" :key="rIdx">
                <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
                <template v-else>{{ run.text }}</template>
              </template>
            </p>
          </div>
        </div>

        <!-- Optional Imperative vs Haskell 2-Column Breakout Comparison Plate -->
        <div v-if="sec.imperativeContrast" class="breakout-plate contrast-plate">
          <div class="contrast-header">
            <span class="plate-label mono-num">PARADIGM CONTRAST</span>
            <h3 class="contrast-title">{{ sec.imperativeContrast.title }}</h3>
          </div>

          <div class="contrast-grid">
            <div class="contrast-col contrast-col--imperative">
              <div class="contrast-col-head mono-num">
                {{ sec.imperativeContrast.imperativeLabel || '命令式思路 (Python / JS / C)' }}
              </div>
              <pre class="contrast-code"><code>{{ sec.imperativeContrast.imperative }}</code></pre>
            </div>

            <div class="contrast-col contrast-col--haskell">
              <div class="contrast-col-head mono-num">Haskell 声明式表达</div>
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
              <span class="plate-label mono-num">EQUATIONAL DERIVATION</span>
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
            <span class="keypoints-kicker mono-num">MARGIN NOTES · 核心要点</span>
            <ul class="keypoints-list">
              <li v-for="(kp, kIdx) in sec.keyPoints" :key="kIdx">
                <template v-for="(run, rIdx) in parseInlineCode(kp)" :key="rIdx">
                  <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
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
                class="code-action-run"
                @click="runSnippet(snippet)"
              >
                <Play :size="13" />
                <span>在 GHCi 运行</span>
              </button>
            </div>
          </div>

          <pre class="code-plate-body"><code>{{ snippet.code }}</code></pre>

          <div v-if="snippet.expectedOutput" class="code-plate-output mono-num">
            <span class="output-label">预期输出 ⇒</span>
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
              <template v-for="(run, rIdx) in parseInlineCode(sec.pitfall.body)" :key="rIdx">
                <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
                <template v-else>{{ run.text }}</template>
              </template>
            </p>

            <div
              v-if="sec.pitfall.wrongCode || sec.pitfall.rightCode"
              class="pitfall-code-grid"
            >
              <div v-if="sec.pitfall.wrongCode" class="pitfall-code-box pitfall-code-box--wrong">
                <span class="pitfall-code-tag mono-num">× 容易踩坑的写法</span>
                <pre><code>{{ sec.pitfall.wrongCode }}</code></pre>
              </div>
              <div v-if="sec.pitfall.rightCode" class="pitfall-code-box pitfall-code-box--right">
                <span class="pitfall-code-tag mono-num">✓ 正确的 Haskell 写法</span>
                <pre><code>{{ sec.pitfall.rightCode }}</code></pre>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <!-- Chapter-End Pitfalls Summary -->
      <section
        v-if="chapter.pitfallsSummary && chapter.pitfallsSummary.length > 0"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">PITFALLS REVIEW</span>
          <h2 class="section-heading">本章易错点速览</h2>
        </div>

        <dl class="pitfalls-summary-list">
          <div
            v-for="(item, idx) in chapter.pitfallsSummary"
            :key="idx"
            class="pitfalls-summary-item"
          >
            <dt class="summary-dt">
              <AlertTriangle :size="14" class="summary-warn-icon" />
              <span>{{ item.title }}</span>
            </dt>
            <dd class="summary-dd">{{ item.detail }}</dd>
          </div>
        </dl>
      </section>

      <!-- Interactive Quizzes -->
      <section
        v-if="chapter.quizzes && chapter.quizzes.length > 0"
        :id="`ch-${chapter.id}-quizzes`"
        :data-section-anchor="`ch-${chapter.id}-quizzes`"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">SELF-CHECK · {{ chapter.quizzes.length }} QUESTIONS</span>
          <h2 class="section-heading">互动思考题</h2>
        </div>

        <div class="quiz-stack">
          <div
            v-for="(quiz, qIdx) in chapter.quizzes"
            :key="quiz.id"
            class="quiz-card"
          >
            <div class="quiz-question-row">
              <span class="quiz-num mono-num">Q{{ qIdx + 1 }}</span>
              <p class="quiz-question">
                <template v-for="(run, rIdx) in parseInlineCode(quiz.question)" :key="rIdx">
                  <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
                  <template v-else>{{ run.text }}</template>
                </template>
              </p>
            </div>

            <div class="quiz-options" role="radiogroup" :aria-label="`思考题 ${qIdx + 1}`">
              <button
                v-for="(opt, oIdx) in quiz.options"
                :key="oIdx"
                type="button"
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
                  <template v-for="(run, rIdx) in parseInlineCode(opt)" :key="rIdx">
                    <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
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
              <strong>提示：</strong>{{ quiz.hint }}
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
              <p class="explanation-body">{{ quiz.explanation }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Hands-on Exercises -->
      <section
        v-if="chapter.exercises && chapter.exercises.length > 0"
        :id="`ch-${chapter.id}-exercises`"
        :data-section-anchor="`ch-${chapter.id}-exercises`"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">EXERCISES · {{ chapter.exercises.length }} TASKS</span>
          <h2 class="section-heading">动手练习</h2>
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
                <template v-for="(run, rIdx) in parseInlineCode(ex.prompt)" :key="rIdx">
                  <code v-if="run.isCode" class="inline-code">{{ run.text }}</code>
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
                <span>载入 GHCi 试跑</span>
              </button>
            </div>

            <p v-if="openExHints[eIdx]" class="exercise-hint">
              <strong>提示：</strong>{{ ex.hint }}
            </p>
            <div v-if="openExSolutions[eIdx]" class="exercise-solution">
              <span class="solution-label mono-num">参考解答</span>
              <p class="solution-text">{{ ex.solution }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- V3 Knowledge Enrichment 1: GHC Language Extensions -->
      <section
        v-if="chapterKnowledge && chapterKnowledge.ghcExtensions.length > 0"
        :id="`ch-${chapter.id}-extensions`"
        :data-section-anchor="`ch-${chapter.id}-extensions`"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">GHC USER'S GUIDE · {{ chapterKnowledge.ghcExtensions.length }} EXTENSIONS</span>
          <h2 class="section-heading">GHC 常用扩展速览</h2>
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

      <!-- V3 Knowledge Enrichment 2: HaskellWiki Deep Insights (Misunderstandings & Space Leaks) -->
      <section
        v-if="chapterKnowledge && chapterKnowledge.deepInsights.length > 0"
        :id="`ch-${chapter.id}-insights`"
        :data-section-anchor="`ch-${chapter.id}-insights`"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">HASKELLWIKI DEEP NOTES · 工程与语义深化</span>
          <h2 class="section-heading">常见误区与性能陷阱（HaskellWiki 精选）</h2>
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

      <!-- V3 Knowledge Enrichment 3: Related Interactive Labs (Reduction & Typeclass Graph) -->
      <section
        v-if="
          chapterKnowledge &&
          (chapterKnowledge.relatedReductionIds.length > 0 ||
            chapterKnowledge.relatedTypeclassIds.length > 0)
        "
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">INTERACTIVE CROSS-LINKS · 交互式推演与图谱</span>
          <h2 class="section-heading">关联交互实验（等式归约 & 类型类图谱）</h2>
        </div>

        <div class="crosslink-groups">
          <div
            v-if="chapterKnowledge.relatedReductionIds.length > 0"
            class="crosslink-group"
          >
            <span class="crosslink-kicker mono-num">等式归约步进场景</span>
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
            <span class="crosslink-kicker mono-num">类型类图谱节点（点击查看定律与实例）</span>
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

      <!-- V3 Knowledge Enrichment 4: Curated Related H-99 Problems -->
      <section
        v-if="chapterKnowledge && chapterKnowledge.relatedH99.length > 0"
        :id="`ch-${chapter.id}-h99`"
        :data-section-anchor="`ch-${chapter.id}-h99`"
        class="prose-col chapter-appendix reveal-block"
      >
        <div class="appendix-header">
          <span class="section-index mono-num">NINETY-NINE HASKELL PROBLEMS · {{ chapterKnowledge.relatedH99.length }} PROBLEMS</span>
          <h2 class="section-heading">本章相关 H-99 练习</h2>
        </div>

        <div class="h99-card-grid">
          <button
            v-for="prob in chapterKnowledge.relatedH99"
            :key="prob.id"
            type="button"
            class="h99-link-card"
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

            <span class="h99-cta mono-num">
              <span>进入 H-99 练习场作答</span>
              <ArrowUpRight :size="12" />
            </span>
          </button>
        </div>
      </section>

      <!-- Chapter Footer: Related Hackage Chips, Mark Complete, Prev/Next Navigation -->
      <footer class="prose-col chapter-footer reveal-block">
        <div v-if="relatedSignatures.length > 0" class="footer-hackage">
          <span class="footer-kicker mono-num">RELATED HACKAGE SIGNATURES · 点击在 GHCi 查询 :t</span>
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
        </div>

        <div class="footer-complete-row">
          <button
            type="button"
            class="complete-toggle-btn"
            :class="{ 'is-done': isCompleted }"
            @click="emit('toggle-complete', chapter.id)"
          >
            <CheckCircle2 :size="16" />
            <span>{{ isCompleted ? '本章已标记读完（点击取消）' : '标记本章已精读完成' }}</span>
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
  padding: clamp(2rem, 4.5vw, 3.6rem) clamp(1.1rem, 3.5vw, 2.5rem) 5.5rem;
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
  margin-block: 1.85rem;
}

/* Asymmetric Scholarly Chapter Opener */
.chapter-opener {
  width: 100%;
  max-width: var(--measure);
  min-width: 0;
  box-sizing: border-box;
  margin-inline: auto;
  padding-bottom: 2.2rem;
  border-bottom: 1px solid var(--border-subtle);
}

.opener-eyebrow-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.78rem;
  letter-spacing: 0.05em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.85rem;
}

.opener-divider {
  color: var(--ink-muted);
  font-weight: 400;
}

.opener-lyah {
  color: var(--ink-muted);
  font-weight: 500;
}

.opener-title {
  font-family: var(--font-display);
  font-size: clamp(2.15rem, 4.2vw, 3.15rem);
  font-weight: 600;
  line-height: 1.14;
  letter-spacing: -0.024em;
  color: var(--ink-primary);
}

.opener-subtitle {
  margin-top: 0.65rem;
  font-size: 1.1rem;
  line-height: 1.55;
  color: var(--ink-secondary);
  font-weight: 400;
}

.opener-epigraph {
  margin: 1.5rem 0 0;
  padding: 0.25rem 0 0.25rem 1.15rem;
  border-left: 2px solid var(--accent-border);
}

.epigraph-quote {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.08rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.epigraph-source {
  margin-top: 0.3rem;
  font-size: 0.8rem;
  color: var(--ink-muted);
}

.opener-meta-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.6rem;
  margin-top: 1.45rem;
  font-size: 0.8rem;
  color: var(--ink-muted);
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
}

.meta-sep {
  opacity: 0.45;
}

.opener-summary {
  margin-top: 1.15rem;
  font-size: 0.98rem;
  line-height: 1.82;
  color: var(--ink-secondary);
}

/* Learning Goals Strip */
.goals-strip {
  margin-top: 1.4rem;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}

.goals-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.72rem 0.15rem;
  border: none;
  background: transparent;
  color: var(--ink-primary);
  font-size: 0.84rem;
  font-weight: 600;
}

.goals-toggle-left {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--accent);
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
  padding: 0 0 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.goal-item {
  display: grid;
  grid-template-columns: 1.6rem minmax(0, 1fr);
  gap: 0.45rem;
  font-size: 0.88rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.goal-idx {
  font-size: 0.74rem;
  color: var(--accent);
  padding-top: 0.16rem;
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
  padding-top: clamp(2.4rem, 4.5vw, 3.4rem);
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.reading-section + .reading-section {
  border-top: 1px solid var(--border-subtle);
  margin-top: clamp(2.2rem, 4vw, 3rem);
}

.section-heading-wrap {
  margin-bottom: 0.9rem;
}

.section-index {
  display: inline-block;
  font-size: 0.74rem;
  letter-spacing: 0.06em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.35rem;
}

.section-heading {
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 2.7vw, 2.05rem);
  font-weight: 600;
  line-height: 1.24;
  letter-spacing: -0.018em;
  color: var(--ink-primary);
}

.section-lead {
  font-size: 1.06rem;
  line-height: 1.75;
  color: var(--ink-secondary);
  margin-bottom: 1.25rem;
  padding-left: 0.95rem;
  border-left: 2px solid var(--border-strong);
}

.prose-paragraphs {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.prose-p {
  font-size: 1.03rem;
  line-height: 1.88;
  color: var(--ink-primary);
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
  padding: 0.9rem 1.2rem;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.plate-label {
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  color: var(--accent);
  font-weight: 600;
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
  padding: 0.8rem 1.1rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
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
  gap: 0.65rem 1rem;
  padding: 0.78rem 1.1rem;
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
  overflow-x: auto;
  color: var(--ink-code);
}

.code-plate-output {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.62rem 1.2rem;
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

/* Chapter Appendix (Pitfalls Summary, Quizzes, Exercises) */
.chapter-appendix {
  margin-top: 3rem;
  padding-top: 2.4rem;
  border-top: 1px solid var(--border-subtle);
  scroll-margin-top: calc(var(--header-height) + 18px);
}

.appendix-header {
  margin-bottom: 1.35rem;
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
  gap: 0.25rem;
  margin-top: 0.2rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--accent);
}

/* Chapter Footer */
.chapter-footer {
  margin-top: 3.4rem;
  padding-top: 2rem;
  border-top: 1px solid var(--border-strong);
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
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

@media (max-width: 767px) {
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
}
</style>
