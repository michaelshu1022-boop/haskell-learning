<script setup lang="ts">
import { ref } from 'vue';
import { Cog, Film, BookOpen } from 'lucide-vue-next';
import type { AnatomyId, AnimationId, ReaderTheme } from '../types/haskell';
import LazyThunkAnatomy from './anatomy/LazyThunkAnatomy.vue';
import FoldMachineAnatomy from './anatomy/FoldMachineAnatomy.vue';
import MonadPipeAnatomy from './anatomy/MonadPipeAnatomy.vue';
import ZipperCraneAnatomy from './anatomy/ZipperCraneAnatomy.vue';
import ManimEmbed from './ManimEmbed.vue';

defineProps<{
  readerTheme: ReaderTheme;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'jump-chapter', chapterId: number): void;
}>();

const activeFilter = ref<'all' | AnatomyId | 'manim'>('all');

const APPARATUSES: {
  id: AnatomyId;
  num: string;
  title: string;
  en: string;
  chapterId: number;
  chapterLabel: string;
  note: string;
}[] = [
  {
    id: 'lazy-thunk',
    num: '01',
    title: '惰性求值与 Thunk 传送带',
    en: 'Lazy Evaluation & Thunk Gearbox',
    chapterId: 1,
    chapterLabel: '第 01 / 06 章',
    note: '按需拉取无限列表 take 5 [1..]，并实时对比 foldl 未求值 Thunk 堆积与 foldl\' 严格压实。',
  },
  {
    id: 'fold-machine',
    num: '02',
    title: 'Fold 归约压机',
    en: 'foldl · foldl\' · foldr Reduction Press',
    chapterId: 6,
    chapterLabel: '第 06 章 · 高阶函数',
    note: '将左结合展开、右结合展开与 foldr 短路阀门机械化，切换 (-)、(:)、(&&) 观察结合性与短路行为。',
  },
  {
    id: 'monad-pipe',
    num: '03',
    title: 'Functor / Applicative / Monad 语境装配线',
    en: 'Context Box Assembly & Bind Valve',
    chapterId: 12,
    chapterLabel: '第 11–12 章 · 范畴抽象',
    note: '三轨对比 fmap 开盒涂装、<*> 双盒啮合与 >>= 扁平化分流阀，演示 Pierre 走钢索落入 Nothing 时的旁路泄压。',
  },
  {
    id: 'zipper-crane',
    num: '04',
    title: 'Zipper 焦距吊臂与面包屑料斗',
    en: 'Immutable Tree Focus Crane & Breadcrumbs',
    chapterId: 14,
    chapterLabel: '第 14 章 · Zippers',
    note: '操控焦距吊臂沿不可变二叉树执行 goLeft / goRight / goUp / modify，观察侧枝压栈与 O(1) 结构共享重建。',
  },
];

const MANIM_FILMS: { id: AnimationId; chapterId: number; chapterLabel: string }[] = [
  { id: 'fold-reduction', chapterId: 6, chapterLabel: '对应第 06 章' },
  { id: 'functor-applicative-monad', chapterId: 12, chapterLabel: '对应第 11–12 章' },
  { id: 'zipper-navigation', chapterId: 14, chapterLabel: '对应第 14 章' },
];
</script>

<template>
  <div class="gallery-page">
    <!-- Asymmetric Editorial Header -->
    <header class="gallery-header reveal-block">
      <div class="gallery-header-main">
        <span class="gallery-kicker mono-num">
          <Cog :size="13" />
          <span>ISOMETRIC APPARATUS &amp; MANIM CINEMA</span>
        </span>
        <h1 class="gallery-title">交互机械装置与数学动画图鉴</h1>
        <p class="gallery-lead">
          将 Haskell 中最抽象的四个核心求值机制拆解为可亲手拨动的等距机械装置，并附三部 Manim 数学演算短片。每一座装置均支持将当前状态一键送入 GHCi 实时验证。
        </p>
      </div>

      <!-- Quiet Filter Strip -->
      <nav class="gallery-tabs" aria-label="装置快速筛选">
        <button
          type="button"
          class="filter-pill"
          :class="{ 'is-active': activeFilter === 'all' }"
          @click="activeFilter = 'all'"
        >
          全部图鉴 (4 + 3)
        </button>
        <button
          v-for="item in APPARATUSES"
          :key="item.id"
          type="button"
          class="filter-pill"
          :class="{ 'is-active': activeFilter === item.id }"
          @click="activeFilter = item.id"
        >
          <span class="mono-num">{{ item.num }}</span>
          <span>{{ item.title.split('与')[0] }}</span>
        </button>
        <button
          type="button"
          class="filter-pill"
          :class="{ 'is-active': activeFilter === 'manim' }"
          @click="activeFilter = 'manim'"
        >
          <Film :size="13" />
          <span>Manim 剧场 (3)</span>
        </button>
      </nav>
    </header>

    <!-- 4 Isometric Anatomy Apparatus Plates -->
    <div v-if="activeFilter !== 'manim'" class="plates-stack">
      <section
        v-for="item in APPARATUSES"
        v-show="activeFilter === 'all' || activeFilter === item.id"
        :key="item.id"
        class="apparatus-plate reveal-block"
      >
        <div class="plate-intro">
          <div class="plate-intro-text">
            <span class="plate-num mono-num">PLATE {{ item.num }} · {{ item.en }}</span>
            <h2 class="plate-heading">{{ item.title }}</h2>
            <p class="plate-note">{{ item.note }}</p>
          </div>
          <button
            type="button"
            class="btn-secondary plate-chapter-btn"
            @click="emit('jump-chapter', item.chapterId)"
          >
            <BookOpen :size="14" />
            <span>阅读{{ item.chapterLabel }}</span>
          </button>
        </div>

        <div class="plate-stage">
          <LazyThunkAnatomy
            v-if="item.id === 'lazy-thunk'"
            :theme="readerTheme"
            @load-ghci="(code: string, label?: string) => emit('load-ghci', code, label)"
          />
          <FoldMachineAnatomy
            v-else-if="item.id === 'fold-machine'"
            :theme="readerTheme"
            @load-ghci="(code: string, label?: string) => emit('load-ghci', code, label)"
          />
          <MonadPipeAnatomy
            v-else-if="item.id === 'monad-pipe'"
            :theme="readerTheme"
            @load-ghci="(code: string, label?: string) => emit('load-ghci', code, label)"
          />
          <ZipperCraneAnatomy
            v-else-if="item.id === 'zipper-crane'"
            :theme="readerTheme"
            @load-ghci="(code: string, label?: string) => emit('load-ghci', code, label)"
          />
        </div>
      </section>
    </div>

    <!-- Manim Mathematical Cinema Section -->
    <section
      v-if="activeFilter === 'all' || activeFilter === 'manim'"
      class="cinema-section reveal-block"
    >
      <div class="cinema-header">
        <span class="gallery-kicker mono-num">
          <Film :size="13" />
          <span>MANIM MATHEMATICAL CINEMA · 3 FILMS</span>
        </span>
        <h2 class="cinema-title">Manim 数学动画剧场</h2>
        <p class="cinema-lead">
          由 Manim Community 引擎渲染的 3 段矢量教学影片，配合上方机械装置从连续时间维度展示 Thunk 演化、Monad 展平与不可变树结构共享。
        </p>
      </div>

      <div class="cinema-stack">
        <div
          v-for="film in MANIM_FILMS"
          :key="film.id"
          class="cinema-item"
        >
          <div class="cinema-item-bar">
            <span class="cinema-badge mono-num">{{ film.chapterLabel }}</span>
            <button
              type="button"
              class="btn-ghost"
              @click="emit('jump-chapter', film.chapterId)"
            >
              <BookOpen :size="13" />
              <span>前往对应章节精读</span>
            </button>
          </div>
          <ManimEmbed
            :animation-id="film.id"
            @load-ghci="(code, label) => emit('load-ghci', code, label)"
          />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.gallery-page {
  width: 100%;
  max-width: calc(var(--breakout) + 120px);
  margin-inline: auto;
  padding: clamp(2rem, 4.5vw, 3.5rem) clamp(1.1rem, 3.5vw, 2.5rem) 5.5rem;
}

.gallery-header {
  padding-bottom: 1.85rem;
  border-bottom: 1px solid var(--border-subtle);
}

.gallery-header-main {
  max-width: var(--measure);
}

.gallery-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.74rem;
  letter-spacing: 0.07em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.65rem;
}

.gallery-title {
  font-family: var(--font-display);
  font-size: clamp(2rem, 3.8vw, 2.95rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
  color: var(--ink-primary);
}

.gallery-lead {
  margin-top: 0.85rem;
  font-size: 0.98rem;
  line-height: 1.8;
  color: var(--ink-secondary);
}

.gallery-tabs {
  margin-top: 1.45rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.4rem 0.78rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.81rem;
  font-weight: 500;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.filter-pill:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.filter-pill.is-active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.plates-stack {
  display: flex;
  flex-direction: column;
  gap: 3rem;
  margin-top: 2.5rem;
}

.apparatus-plate {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  padding-bottom: 2.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.plate-intro {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.85rem 1.5rem;
}

.plate-intro-text {
  max-width: 66ch;
}

.plate-num {
  display: block;
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.28rem;
}

.plate-heading {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 2.5vw, 1.95rem);
  font-weight: 600;
  line-height: 1.22;
}

.plate-note {
  margin-top: 0.4rem;
  font-size: 0.92rem;
  line-height: 1.7;
  color: var(--ink-secondary);
}

.plate-chapter-btn {
  flex-shrink: 0;
}

.plate-stage {
  width: 100%;
}

/* Cinema section */
.cinema-section {
  margin-top: 3.2rem;
}

.cinema-header {
  max-width: var(--measure);
  margin-bottom: 1.75rem;
}

.cinema-title {
  font-family: var(--font-display);
  font-size: clamp(1.7rem, 3vw, 2.3rem);
  font-weight: 600;
  line-height: 1.2;
}

.cinema-lead {
  margin-top: 0.6rem;
  font-size: 0.94rem;
  line-height: 1.75;
  color: var(--ink-secondary);
}

.cinema-stack {
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
}

.cinema-item {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.cinema-item-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.cinema-badge {
  font-size: 0.74rem;
  color: var(--ink-muted);
  font-weight: 600;
}
</style>
