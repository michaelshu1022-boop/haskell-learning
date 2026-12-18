<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Sigma,
  BookOpen,
  Code2,
  Film,
  ArrowRight,
} from 'lucide-vue-next';
import type { AnimationId, ReductionScenarioId } from '../types/haskell';
import {
  REDUCTION_SCENARIOS,
  getReductionScenario,
} from '../data/reductionScenarios';
import ReductionStepper from './ReductionStepper.vue';
import ManimEmbed from './ManimEmbed.vue';

const props = defineProps<{
  initialScenarioId?: ReductionScenarioId | null;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'open-h99', problemId?: string): void;
}>();

const activeScenarioId = ref<ReductionScenarioId>(
  props.initialScenarioId ?? REDUCTION_SCENARIOS[0].id,
);

watch(
  () => props.initialScenarioId,
  (nextId) => {
    if (nextId) {
      activeScenarioId.value = nextId;
    }
  },
);

const activeScenario = computed(() => getReductionScenario(activeScenarioId.value));

const H99_LABELS: Record<string, string> = {
  '1': 'P01 列表末元素',
  '5': 'P05 反转列表',
  '8': 'P08 消除连续重复',
  '14': 'P14 复制列表元素',
  '21': 'P21 指定位置插入',
  '22': 'P22 生成整数区间',
  '31': 'P31 素数判定',
  '46': 'P46 逻辑真值表',
  '55': 'P55 构造平衡二叉树',
  '61': 'P61 统计二叉树叶节点',
  '62': 'P62 收集内部节点',
};

const MANIM_FILMS: {
  id: AnimationId;
  chapterId: number;
  chapterLabel: string;
}[] = [
  { id: 'fold-reduction', chapterId: 6, chapterLabel: '第 06 章 · 高阶函数' },
  {
    id: 'functor-applicative-monad',
    chapterId: 12,
    chapterLabel: '第 11–12 章 · 范畴抽象与 Monad',
  },
  { id: 'zipper-navigation', chapterId: 14, chapterLabel: '第 14 章 · Zippers' },
];

function formatH99Label(problemId: string): string {
  return H99_LABELS[problemId] ?? `H-99 #${problemId}`;
}

function handleLoadGhci(code: string, label?: string) {
  emit('load-ghci', code, label);
}
</script>

<template>
  <div class="reduction-lab-page">
    <!-- Editorial Header -->
    <header class="lab-header">
      <div class="lab-header-copy">
        <span class="lab-kicker mono-num">
          <Sigma :size="13" :stroke-width="1.9" />
          <span>EQUATIONAL REASONING &amp; EVALUATION LAB</span>
        </span>
        <h1 class="lab-title">等式归约与求值步进实验室</h1>
        <p class="lab-lead">
          纯函数式编程最强大的心智工具是<strong>等式推理（Equational Reasoning）</strong>：每一步求值都是合法的数学替换。挑选下方六个经典场景，逐拍观察红线高亮的活跃 Redex、Call-by-Need 堆共享、`seq` 强制 WHNF 与 `do` 语法脱糖。
        </p>
      </div>

      <!-- 6-Scenario Responsive Selector Strip -->
      <nav class="scenario-strip" aria-label="等式归约场景选择">
        <button
          v-for="item in REDUCTION_SCENARIOS"
          :key="item.id"
          type="button"
          class="scenario-tab"
          :class="{ 'is-active': activeScenarioId === item.id }"
          :aria-pressed="activeScenarioId === item.id"
          @click="activeScenarioId = item.id"
        >
          <span class="scenario-tab-top">
            <span class="scenario-num mono-num">{{ item.num }}</span>
            <span class="scenario-count mono-num">
              {{ item.variants.length > 1 ? `${item.variants.length} 变体` : '共递归' }}
            </span>
          </span>
          <span class="scenario-name">{{ item.shortTitle }}</span>
        </button>
      </nav>
    </header>

    <!-- Main Interactive Stepper Stage -->
    <section class="stepper-stage" aria-label="当前等式归约步进">
      <ReductionStepper
        :scenario-id="activeScenarioId"
        @load-ghci="handleLoadGhci"
      />

      <!-- Pedagogical Cross-Links (Textbook Chapter & H-99 Practice) -->
      <aside class="crosslink-bar" aria-label="关联精读章节与 H-99 练习">
        <div class="crosslink-group">
          <span class="crosslink-label mono-num">关联章节</span>
          <button
            type="button"
            class="btn-secondary crosslink-btn"
            @click="emit('select-chapter', activeScenario.relatedChapterId)"
          >
            <BookOpen :size="14" />
            <span>{{ activeScenario.relatedChapterLabel }}</span>
            <ArrowRight :size="13" />
          </button>
        </div>

        <div class="crosslink-group">
          <span class="crosslink-label mono-num">动手巩固 · H-99</span>
          <div class="crosslink-pills">
            <button
              v-for="pid in activeScenario.relatedH99Ids"
              :key="pid"
              type="button"
              class="h99-pill mono-num"
              @click="emit('open-h99', pid)"
            >
              <Code2 :size="13" />
              <span>{{ formatH99Label(pid) }}</span>
            </button>
            <button
              type="button"
              class="btn-ghost h99-all-btn"
              @click="emit('open-h99')"
            >
              <span>浏览全部 88 题</span>
              <ArrowRight :size="13" />
            </button>
          </div>
        </div>
      </aside>
    </section>

    <!-- Preserved Manim Mathematical Animation Cinema -->
    <section class="manim-cinema" aria-label="Manim 数学动画剧场">
      <div class="cinema-header">
        <div class="cinema-copy">
          <span class="cinema-kicker mono-num">
            <Film :size="13" />
            <span>MANIM MATHEMATICAL CINEMA · 3 PLATES</span>
          </span>
          <h2 class="cinema-title">Manim 数学动画剧场</h2>
          <p class="cinema-lead">
            搭配上方交互步进器，通过三部 Manim 预渲染演算短片从全局视角观察 Fold 归约树、范畴抽象态射与 Zipper 树焦点演化。
          </p>
        </div>
      </div>

      <div class="cinema-grid">
        <div
          v-for="film in MANIM_FILMS"
          :key="film.id"
          class="cinema-item"
        >
          <ManimEmbed
            :animation-id="film.id"
            @load-ghci="handleLoadGhci"
          />
          <div class="cinema-item-footer">
            <button
              type="button"
              class="btn-ghost cinema-chapter-link"
              @click="emit('select-chapter', film.chapterId)"
            >
              <BookOpen :size="14" />
              <span>精读对应教材：{{ film.chapterLabel }}</span>
              <ArrowRight :size="13" />
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.reduction-lab-page {
  width: 100%;
  max-width: var(--container-max);
  margin: 0 auto;
  padding: 2rem 1.5rem 4.5rem;
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
}

/* Editorial Header */
.lab-header {
  display: flex;
  flex-direction: column;
  gap: 1.45rem;
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.lab-header-copy {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
  max-width: 72ch;
}

.lab-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--accent);
}

.lab-title {
  font-family: var(--font-display);
  font-size: clamp(1.85rem, 3.2vw, 2.45rem);
  font-weight: 600;
  line-height: 1.18;
  color: var(--ink-primary);
}

.lab-lead {
  font-size: 0.95rem;
  line-height: 1.76;
  color: var(--ink-secondary);
}

/* 6-Scenario Selector Strip */
.scenario-strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.6rem;
}

.scenario-tab {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.36rem;
  padding: 0.72rem 0.85rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  text-align: left;
  transition: border-color 0.15s var(--ease-out-quart), background-color 0.15s var(--ease-out-quart), transform 0.12s var(--ease-out-quart);
}

.scenario-tab:hover {
  border-color: var(--border-strong);
  background-color: var(--bg-elevated);
}

.scenario-tab.is-active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  box-shadow: inset 0 -2px 0 var(--accent);
}

.scenario-tab-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.scenario-num {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.scenario-tab.is-active .scenario-num {
  color: var(--accent);
}

.scenario-count {
  font-size: 0.66rem;
  padding: 0.06rem 0.36rem;
  border-radius: 3px;
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
}

.scenario-tab.is-active .scenario-count {
  background-color: var(--bg-surface);
  color: var(--accent);
}

.scenario-name {
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink-primary);
}

.scenario-tab.is-active .scenario-name {
  color: var(--accent);
}

/* Main Stage + Cross-Links */
.stepper-stage {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.crosslink-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem 1.4rem;
  padding: 0.95rem 1.25rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.crosslink-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem 0.75rem;
}

.crosslink-label {
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
  text-transform: uppercase;
}

.crosslink-btn {
  font-size: 0.82rem;
}

.crosslink-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.42rem;
}

.h99-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  min-height: 34px;
  padding: 0.3rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
  font-size: 0.76rem;
  font-weight: 500;
  transition: border-color 0.14s var(--ease-out-quart), background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.h99-pill:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.h99-all-btn {
  font-size: 0.78rem;
  color: var(--accent);
}

/* Manim Mathematical Cinema */
.manim-cinema {
  padding-top: 1.5rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 1.4rem;
}

.cinema-copy {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 68ch;
}

.cinema-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.07em;
  color: var(--accent);
}

.cinema-title {
  font-family: var(--font-display);
  font-size: clamp(1.45rem, 2.5vw, 1.85rem);
  font-weight: 600;
  line-height: 1.24;
  color: var(--ink-primary);
}

.cinema-lead {
  font-size: 0.9rem;
  line-height: 1.72;
  color: var(--ink-secondary);
}

.cinema-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.25rem;
}

.cinema-item {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.cinema-item-footer {
  display: flex;
  justify-content: flex-end;
}

.cinema-chapter-link {
  font-size: 0.79rem;
  color: var(--ink-secondary);
}

.cinema-chapter-link:hover {
  color: var(--accent);
}

/* Tablet & Mobile Responsive */
@media (max-width: 1080px) {
  .scenario-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .reduction-lab-page {
    padding: 1.25rem 0.95rem 3.5rem;
    gap: 1.65rem;
  }

  .scenario-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .scenario-tab {
    padding: 0.65rem 0.72rem;
    min-height: 64px;
  }

  .crosslink-bar {
    padding: 0.85rem 1rem;
  }

  .h99-pill {
    min-height: 40px;
  }

  .cinema-grid {
    grid-template-columns: 1fr;
  }
}
</style>
