<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  CheckCircle2,
  Circle,
  FlaskConical,
  ArrowRight,
  ArrowLeft,
  Play,
  Terminal,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  HelpCircle,
  BookMarked,
  ChevronRight,
} from 'lucide-vue-next';
import type { Chapter, HackageSignature } from '../types/haskell';

const props = defineProps<{
  chapter: Chapter;
  allChapters: Chapter[];
  completed: boolean;
  signatures: HackageSignature[];
}>();

const emit = defineEmits<{
  (e: 'toggle-complete', chapterId: number): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'open-lab', lab: 'fold' | 'monad' | 'micro'): void;
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const copiedSnippetId = ref<string | null>(null);
const revealedHints = ref<Record<number, boolean>>({});
const revealedSolutions = ref<Record<number, boolean>>({});

watch(
  () => props.chapter.id,
  () => {
    revealedHints.value = {};
    revealedSolutions.value = {};
  }
);

const prevChapter = computed(() => {
  const idx = props.allChapters.findIndex((c) => c.id === props.chapter.id);
  return idx > 0 ? props.allChapters[idx - 1] : null;
});

const nextChapter = computed(() => {
  const idx = props.allChapters.findIndex((c) => c.id === props.chapter.id);
  return idx >= 0 && idx < props.allChapters.length - 1 ? props.allChapters[idx + 1] : null;
});

const labMeta: Record<'fold' | 'monad' | 'micro', { title: string; desc: string }> = {
  fold: {
    title: 'Fold 归约与 Thunk 实验室',
    desc: '单步对比 foldl、foldl\' 与 foldr 的括号展开、堆空间占用与无限列表短路行为。',
  },
  monad: {
    title: 'Functor / Applicative / Monad 实验室',
    desc: '可视化上下文管道、走钢索与骑士漫游实战、do/>>= 双向脱糖高亮与 Monad 三定律验证。',
  },
  micro: {
    title: '柯里化、惰性求值与 Zipper 微实验室',
    desc: '演练 Hindley-Milner 类型推导剥离、无限流按需展开以及不可变树 Zipper 焦点导航。',
  },
};

const copyCode = async (id: string, code: string) => {
  try {
    await navigator.clipboard.writeText(code);
    copiedSnippetId.value = id;
    setTimeout(() => {
      if (copiedSnippetId.value === id) copiedSnippetId.value = null;
    }, 1800);
  } catch {
    copiedSnippetId.value = null;
  }
};

const toggleHint = (idx: number) => {
  revealedHints.value[idx] = !revealedHints.value[idx];
};

const toggleSolution = (idx: number) => {
  revealedSolutions.value[idx] = !revealedSolutions.value[idx];
};
</script>

<template>
  <article class="chapter-reader">
    <!-- Chapter masthead -->
    <header class="reader-header">
      <div class="reader-eyebrow-row">
        <span class="tag-pill tag-pill--accent mono-num">
          CHAPTER {{ String(props.chapter.id).padStart(2, '0') }}
        </span>
        <span class="tag-pill">{{ props.chapter.stageLabel }}</span>
        <span
          class="tag-pill"
          :class="
            props.chapter.difficulty === '核心难点'
              ? 'tag-pill--warn'
              : props.chapter.difficulty === '进阶'
                ? 'tag-pill--info'
                : ''
          "
        >
          {{ props.chapter.difficulty }}
        </span>
      </div>

      <div class="reader-title-row">
        <div>
          <h2 class="reader-title">{{ props.chapter.title }}</h2>
          <p class="reader-subtitle mono-num">{{ props.chapter.subtitle }}</p>
        </div>

        <button
          type="button"
          class="complete-btn"
          :class="{ 'complete-btn--done': props.completed }"
          @click="emit('toggle-complete', props.chapter.id)"
        >
          <CheckCircle2 v-if="props.completed" :size="16" />
          <Circle v-else :size="16" />
          <span>{{ props.completed ? '已掌握本章' : '标记为已掌握' }}</span>
        </button>
      </div>

      <p class="reader-summary">{{ props.chapter.summary }}</p>

      <div v-if="props.chapter.learningGoals.length" class="goals-panel">
        <h3 class="goals-title">本章核心目标</h3>
        <ul class="goals-list">
          <li v-for="(goal, i) in props.chapter.learningGoals" :key="i">
            <ChevronRight :size="15" class="goal-bullet" />
            <span>{{ goal }}</span>
          </li>
        </ul>
      </div>

      <div v-if="props.chapter.relatedLab" class="lab-callout">
        <div class="lab-callout-info">
          <span class="lab-callout-kicker">
            <FlaskConical :size="15" />
            <span>关联交互实验室</span>
          </span>
          <strong class="lab-callout-title">{{ labMeta[props.chapter.relatedLab].title }}</strong>
          <p class="lab-callout-desc">{{ labMeta[props.chapter.relatedLab].desc }}</p>
        </div>
        <button
          type="button"
          class="btn-primary lab-callout-btn"
          @click="emit('open-lab', props.chapter.relatedLab)"
        >
          <span>前往单步实验</span>
          <ArrowRight :size="15" />
        </button>
      </div>
    </header>

    <!-- Sections -->
    <div class="reader-sections">
      <section v-for="(sec, sIdx) in props.chapter.sections" :key="sIdx" class="chapter-section">
        <h3 class="sec-heading">
          <span class="mono-num sec-index">{{ props.chapter.id }}.{{ sIdx + 1 }}</span>
          <span>{{ sec.heading }}</span>
        </h3>

        <div class="sec-prose">
          <p v-for="(para, pIdx) in sec.content" :key="pIdx">{{ para }}</p>
        </div>

        <ul v-if="sec.keyPoints && sec.keyPoints.length" class="key-points">
          <li v-for="(pt, kIdx) in sec.keyPoints" :key="kIdx">{{ pt }}</li>
        </ul>

        <div v-if="sec.pitfall" class="pitfall-box" role="note">
          <div class="pitfall-head">
            <AlertTriangle :size="16" />
            <span>易错陷阱（Pitfall）</span>
          </div>
          <p>{{ sec.pitfall }}</p>
        </div>

        <!-- Runnable Haskell code card -->
        <div v-if="sec.code" class="snippet-card">
          <div class="snippet-header">
            <div class="snippet-meta">
              <strong class="snippet-title">{{ sec.code.title }}</strong>
              <span class="snippet-desc">{{ sec.code.description }}</span>
            </div>
            <div class="snippet-actions">
              <button
                type="button"
                class="snippet-btn snippet-btn--run"
                @click="emit('load-ghci', sec.code.code, sec.code.title)"
              >
                <Play :size="13" />
                <span>在 GHCi 中运行</span>
              </button>
              <button
                v-if="sec.code.typeQuery"
                type="button"
                class="snippet-btn"
                @click="
                  emit(
                    'load-ghci',
                    `:t ${sec.code.typeQuery}`,
                    `类型推导: ${sec.code.typeQuery}`
                  )
                "
              >
                <Terminal :size="13" />
                <span>查看 :t 类型</span>
              </button>
              <button
                type="button"
                class="snippet-btn snippet-btn--icon"
                :aria-label="copiedSnippetId === sec.code.id ? '已复制' : '复制代码'"
                @click="copyCode(sec.code.id, sec.code.code)"
              >
                <Check v-if="copiedSnippetId === sec.code.id" :size="13" />
                <Copy v-else :size="13" />
              </button>
            </div>
          </div>

          <pre class="snippet-pre"><code>{{ sec.code.code }}</code></pre>

          <div v-if="sec.code.expectedOutput" class="snippet-output">
            <span class="mono-num output-label">预期输出</span>
            <code>{{ sec.code.expectedOutput }}</code>
          </div>
        </div>
      </section>
    </div>

    <!-- Authoritative Hackage Signatures -->
    <section v-if="props.signatures.length" class="reader-subsection">
      <div class="subsection-head">
        <BookMarked :size="18" class="subsection-icon" />
        <div>
          <h3 class="subsection-title">本章 Hackage 权威类型签名与定律</h3>
          <p class="subsection-lead">核验自 GHC 9.x 官方 base 文档，可直接点击检查类型</p>
        </div>
      </div>

      <div class="sig-grid">
        <div v-for="sig in props.signatures" :key="sig.id" class="sig-card">
          <div class="sig-card-top">
            <div>
              <strong class="sig-name mono-num">{{ sig.name }}</strong>
              <span class="sig-module mono-num">{{ sig.module }}</span>
            </div>
            <div class="sig-card-actions">
              <button
                type="button"
                class="btn-ghost sig-type-btn"
                @click="emit('load-ghci', `:t ${sig.name}`, `Hackage 核验: ${sig.name}`)"
              >
                <Terminal :size="13" />
                <span>:t</span>
              </button>
              <a
                :href="sig.hackageUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-ghost sig-ext-link"
                title="打开 Hackage 官方文档"
              >
                <ExternalLink :size="13" />
                <span>Hackage</span>
              </a>
            </div>
          </div>

          <pre class="sig-code"><code>{{ sig.signature }}</code></pre>
          <p class="sig-summary">{{ sig.summary }}</p>

          <div v-if="sig.laws && sig.laws.length" class="sig-laws">
            <div class="laws-label">代数定律</div>
            <div v-for="(law, lIdx) in sig.laws" :key="lIdx" class="law-row">
              <span class="law-name">{{ law.name }}</span>
              <code class="law-eq">{{ law.equation }}</code>
              <span class="law-exp">{{ law.explanation }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Interactive Exercises -->
    <section v-if="props.chapter.exercises.length" class="reader-subsection">
      <div class="subsection-head">
        <HelpCircle :size="18" class="subsection-icon" />
        <div>
          <h3 class="subsection-title">章节随堂练习</h3>
          <p class="subsection-lead">先自行推导类型与归约步骤，再展开提示或将解答送入 GHCi 验证</p>
        </div>
      </div>

      <div class="exercise-list">
        <div v-for="(ex, idx) in props.chapter.exercises" :key="idx" class="exercise-card">
          <div class="exercise-prompt">
            <span class="mono-num exercise-idx">Q{{ idx + 1 }}</span>
            <p>{{ ex.prompt }}</p>
          </div>

          <div class="exercise-controls">
            <button type="button" class="btn-secondary ex-btn" @click="toggleHint(idx)">
              {{ revealedHints[idx] ? '收起提示' : '查看提示' }}
            </button>
            <button type="button" class="btn-secondary ex-btn" @click="toggleSolution(idx)">
              {{ revealedSolutions[idx] ? '收起解答' : '展开参考解答' }}
            </button>
            <button
              type="button"
              class="btn-ghost ex-btn"
              @click="emit('load-ghci', ex.solution, `第 ${props.chapter.id} 章练习 Q${idx + 1}`)"
            >
              <Play :size="13" />
              <span>在 GHCi 中验证解答</span>
            </button>
          </div>

          <div v-if="revealedHints[idx]" class="exercise-hint">
            <strong>思路提示：</strong>{{ ex.hint }}
          </div>

          <pre v-if="revealedSolutions[idx]" class="exercise-solution code-surface"><code>{{ ex.solution }}</code></pre>
        </div>
      </div>
    </section>

    <!-- Prev / Next chapter navigation -->
    <footer class="reader-footer">
      <button
        v-if="prevChapter"
        type="button"
        class="pager-btn"
        @click="emit('select-chapter', prevChapter.id)"
      >
        <ArrowLeft :size="16" />
        <span class="pager-text">
          <span class="pager-dir">上一章</span>
          <span class="pager-name">
            {{ String(prevChapter.id).padStart(2, '0') }}. {{ prevChapter.title }}
          </span>
        </span>
      </button>
      <div v-else />

      <button
        v-if="nextChapter"
        type="button"
        class="pager-btn pager-btn--next"
        @click="emit('select-chapter', nextChapter.id)"
      >
        <span class="pager-text">
          <span class="pager-dir">下一章</span>
          <span class="pager-name">
            {{ String(nextChapter.id).padStart(2, '0') }}. {{ nextChapter.title }}
          </span>
        </span>
        <ArrowRight :size="16" />
      </button>
    </footer>
  </article>
</template>

<style scoped>
.chapter-reader {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: clamp(1.35rem, 3.2vw, 2.5rem);
  box-shadow: var(--shadow-paper);
  min-width: 0;
}

.reader-header {
  padding-bottom: 1.85rem;
  border-bottom: 1px solid var(--border-subtle);
}

.reader-eyebrow-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.reader-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.reader-title {
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 3vw, 2.5rem);
  font-weight: 500;
  line-height: 1.18;
  letter-spacing: -0.02em;
}

.reader-subtitle {
  margin-top: 0.35rem;
  font-size: 0.85rem;
  color: var(--ink-muted);
}

.complete-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 40px;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.84rem;
  font-weight: 500;
  flex-shrink: 0;
  transition: all 0.16s var(--ease-out-quart);
}

.complete-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.complete-btn--done {
  background-color: var(--semantic-ok-soft);
  border-color: rgba(38, 106, 74, 0.35);
  color: var(--semantic-ok);
}

.reader-summary {
  font-size: 1rem;
  line-height: 1.8;
  color: var(--ink-secondary);
  max-width: 65ch;
}

.goals-panel {
  margin-top: 1.4rem;
  padding: 1rem 1.25rem;
  border-left: 3px solid var(--accent);
  background-color: var(--bg-canvas);
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
}

.goals-title {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-primary);
  margin-bottom: 0.55rem;
}

.goals-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.goals-list li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  font-size: 0.9rem;
  color: var(--ink-secondary);
}

.goal-bullet {
  color: var(--accent);
  margin-top: 0.28rem;
  flex-shrink: 0;
}

.lab-callout {
  margin-top: 1.4rem;
  padding: 1.1rem 1.25rem;
  border-radius: var(--radius-md);
  border: 1px solid rgba(30, 90, 80, 0.24);
  background-color: var(--accent-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem;
  flex-wrap: wrap;
}

.lab-callout-info {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  min-width: 0;
  flex: 1;
}

.lab-callout-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--accent);
}

.lab-callout-title {
  font-size: 0.98rem;
  color: var(--ink-primary);
}

.lab-callout-desc {
  font-size: 0.86rem;
  color: var(--ink-secondary);
  line-height: 1.55;
}

.lab-callout-btn {
  flex-shrink: 0;
}

/* Sections */
.reader-sections {
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
  padding-block: 2rem;
}

.chapter-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.sec-heading {
  display: flex;
  align-items: baseline;
  gap: 0.65rem;
  font-size: 1.24rem;
  font-weight: 600;
  line-height: 1.35;
}

.sec-index {
  font-size: 0.86rem;
  color: var(--accent);
}

.sec-prose {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  max-width: 65ch;
  color: var(--ink-primary);
  font-size: 0.975rem;
  line-height: 1.82;
}

.key-points {
  margin: 0.2rem 0 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 0.45rem;
  max-width: 65ch;
  color: var(--ink-secondary);
  font-size: 0.92rem;
}

.pitfall-box {
  padding: 0.95rem 1.15rem;
  border-radius: var(--radius-md);
  border: 1px solid rgba(168, 87, 34, 0.26);
  background-color: var(--semantic-warn-soft);
  max-width: 68ch;
}

.pitfall-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--semantic-warn);
  margin-bottom: 0.35rem;
}

.pitfall-box p {
  font-size: 0.9rem;
  line-height: 1.68;
  color: var(--ink-primary);
}

/* Code snippet card */
.snippet-card {
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid rgba(24, 26, 31, 0.16);
  background-color: var(--bg-code);
}

.snippet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
  padding: 0.72rem 1rem;
  background-color: rgba(255, 255, 255, 0.05);
  border-bottom: 1px solid rgba(230, 234, 240, 0.1);
}

.snippet-meta {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
}

.snippet-title {
  font-size: 0.84rem;
  color: var(--ink-code);
}

.snippet-desc {
  font-size: 0.76rem;
  color: rgba(230, 234, 240, 0.65);
}

.snippet-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.snippet-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 32px;
  padding: 0.3rem 0.68rem;
  border-radius: 6px;
  border: 1px solid rgba(230, 234, 240, 0.2);
  background-color: rgba(255, 255, 255, 0.06);
  color: var(--ink-code);
  font-size: 0.78rem;
  font-weight: 500;
  transition: background-color 0.15s, border-color 0.15s;
}

.snippet-btn:hover {
  background-color: rgba(255, 255, 255, 0.14);
  border-color: rgba(230, 234, 240, 0.38);
}

.snippet-btn--run {
  background-color: var(--accent);
  border-color: var(--accent);
  color: var(--bg-surface);
}

.snippet-btn--run:hover {
  background-color: var(--accent-hover);
  border-color: var(--accent-hover);
}

.snippet-btn--icon {
  padding-inline: 0.5rem;
}

.snippet-pre {
  margin: 0;
  padding: 1rem 1.15rem;
  overflow-x: auto;
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--ink-code);
}

.snippet-output {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.65rem 1.15rem;
  background-color: rgba(38, 106, 74, 0.16);
  border-top: 1px solid rgba(230, 234, 240, 0.08);
  font-size: 0.82rem;
  color: #B8E6CE;
  overflow-x: auto;
}

.output-label {
  font-size: 0.72rem;
  text-transform: uppercase;
  color: rgba(230, 234, 240, 0.7);
  flex-shrink: 0;
}

/* Subsections */
.reader-subsection {
  padding-top: 2rem;
  border-top: 1px solid var(--border-subtle);
  margin-bottom: 2rem;
}

.subsection-head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}

.subsection-icon {
  color: var(--accent);
  margin-top: 0.2rem;
  flex-shrink: 0;
}

.subsection-title {
  font-size: 1.1rem;
  font-weight: 600;
}

.subsection-lead {
  font-size: 0.85rem;
  color: var(--ink-secondary);
  margin-top: 0.15rem;
}

.sig-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.sig-card {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background-color: var(--bg-canvas);
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  min-width: 0;
}

.sig-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.sig-name {
  display: block;
  font-size: 0.94rem;
  color: var(--ink-primary);
}

.sig-module {
  font-size: 0.75rem;
  color: var(--semantic-info);
}

.sig-card-actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
}

.sig-type-btn,
.sig-ext-link {
  min-height: 30px;
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
}

.sig-code {
  margin: 0;
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-size: 0.78rem;
  line-height: 1.55;
  overflow-x: auto;
}

.sig-summary {
  font-size: 0.85rem;
  color: var(--ink-secondary);
  line-height: 1.6;
}

.sig-laws {
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.laws-label {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.law-row {
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
  font-size: 0.8rem;
}

.law-name {
  font-weight: 600;
  color: var(--ink-primary);
}

.law-eq {
  font-size: 0.76rem;
  color: var(--accent-hover);
  background-color: var(--accent-soft);
  padding: 0.18rem 0.42rem;
  border-radius: 4px;
  align-self: flex-start;
}

.law-exp {
  color: var(--ink-secondary);
}

/* Exercises */
.exercise-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.exercise-card {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 1.1rem 1.2rem;
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.exercise-prompt {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  font-size: 0.94rem;
  line-height: 1.68;
}

.exercise-idx {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.12rem 0.48rem;
  border-radius: 5px;
  background-color: var(--accent);
  color: var(--bg-surface);
  font-size: 0.76rem;
  font-weight: 600;
  flex-shrink: 0;
  margin-top: 0.16rem;
}

.exercise-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ex-btn {
  min-height: 36px;
  padding: 0.35rem 0.8rem;
  font-size: 0.82rem;
}

.exercise-hint {
  padding: 0.75rem 0.95rem;
  border-radius: var(--radius-sm);
  background-color: var(--semantic-info-soft);
  color: var(--ink-primary);
  font-size: 0.88rem;
  line-height: 1.6;
}

.exercise-solution {
  margin: 0;
  padding: 0.9rem 1rem;
  font-size: 0.84rem;
  line-height: 1.6;
  overflow-x: auto;
}

/* Footer pager */
.reader-footer {
  padding-top: 1.75rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.pager-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 54px;
  padding: 0.7rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  text-align: left;
  transition: border-color 0.16s, background-color 0.16s;
}

.pager-btn:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.pager-btn--next {
  text-align: right;
}

.pager-text {
  display: flex;
  flex-direction: column;
}

.pager-dir {
  font-size: 0.74rem;
  color: var(--ink-muted);
}

.pager-name {
  font-size: 0.88rem;
  font-weight: 600;
}

@media (max-width: 820px) {
  .reader-title-row {
    flex-direction: column;
  }

  .sig-grid {
    grid-template-columns: 1fr;
  }

  .reader-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .pager-btn {
    justify-content: space-between;
  }
}
</style>
