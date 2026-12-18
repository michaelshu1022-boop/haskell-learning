<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckCircle2, Circle, FlaskConical, ChevronDown } from 'lucide-vue-next';
import type { Chapter, LearningStage } from '../types/haskell';

const props = defineProps<{
  chapters: Chapter[];
  activeChapterId: number;
  completedIds: number[];
}>();

const emit = defineEmits<{
  (e: 'select', chapterId: number): void;
}>();

const mobileExpanded = ref(false);

const stageOrder: LearningStage[] = [
  'foundations',
  'functions-types',
  'abstractions',
  'monads-structures',
];

const stageGroups = computed(() => {
  return stageOrder
    .map((stage) => {
      const list = props.chapters.filter((ch) => ch.stage === stage);
      if (list.length === 0) return null;
      return {
        stage,
        label: list[0].stageLabel,
        chapters: list,
      };
    })
    .filter((group): group is NonNullable<typeof group> => group !== null);
});

const activeChapter = computed(() =>
  props.chapters.find((c) => c.id === props.activeChapterId) ?? props.chapters[0]
);

const progressPercent = computed(() => {
  if (props.chapters.length === 0) return 0;
  return Math.round((props.completedIds.length / props.chapters.length) * 100);
});

const isCompleted = (id: number) => props.completedIds.includes(id);

const formatChapterNum = (id: number) => String(id).padStart(2, '0');

const labLabelMap: Record<'fold' | 'monad' | 'micro', string> = {
  fold: 'Fold 实验',
  monad: 'Monad 实验',
  micro: '微实验',
};

const handleSelect = (id: number) => {
  emit('select', id);
  mobileExpanded.value = false;
};
</script>

<template>
  <aside class="chapter-sidebar" aria-label="14 章课程目录">
    <!-- Mobile compact trigger -->
    <button
      type="button"
      class="mobile-toc-trigger"
      :aria-expanded="mobileExpanded"
      @click="mobileExpanded = !mobileExpanded"
    >
      <div class="mobile-toc-meta">
        <span class="mono-num mobile-toc-num">
          第 {{ activeChapter ? formatChapterNum(activeChapter.id) : '01' }} 章
        </span>
        <span class="mobile-toc-title">{{ activeChapter?.title }}</span>
      </div>
      <ChevronDown
        :size="18"
        class="mobile-toc-chevron"
        :class="{ 'mobile-toc-chevron--open': mobileExpanded }"
      />
    </button>

    <div class="sidebar-panel" :class="{ 'sidebar-panel--open': mobileExpanded }">
      <div class="sidebar-progress">
        <div class="progress-row">
          <span class="progress-title">学习进度</span>
          <span class="mono-num progress-stat">
            {{ props.completedIds.length }} / {{ props.chapters.length }}（{{ progressPercent }}%）
          </span>
        </div>
        <div class="progress-track" role="progressbar" :aria-valuenow="progressPercent" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-fill" :style="{ width: `${progressPercent}%` }" />
        </div>
      </div>

      <nav class="stage-list">
        <section v-for="group in stageGroups" :key="group.stage" class="stage-group">
          <h3 class="stage-heading">{{ group.label }}</h3>
          <ul class="chapter-list">
            <li v-for="ch in group.chapters" :key="ch.id">
              <button
                type="button"
                class="chapter-btn"
                :class="{
                  'chapter-btn--active': ch.id === props.activeChapterId,
                  'chapter-btn--done': isCompleted(ch.id),
                }"
                :aria-current="ch.id === props.activeChapterId ? 'page' : undefined"
                @click="handleSelect(ch.id)"
              >
                <span class="chapter-status" aria-hidden="true">
                  <CheckCircle2 v-if="isCompleted(ch.id)" :size="15" class="icon-done" />
                  <Circle v-else :size="15" class="icon-pending" />
                </span>
                <span class="chapter-body">
                  <span class="chapter-top">
                    <span class="mono-num chapter-num">{{ formatChapterNum(ch.id) }}</span>
                    <span class="chapter-name">{{ ch.title }}</span>
                  </span>
                  <span class="chapter-meta">
                    <span class="difficulty-tag">{{ ch.difficulty }}</span>
                    <span v-if="ch.relatedLab" class="lab-badge">
                      <FlaskConical :size="11" />
                      <span>{{ labLabelMap[ch.relatedLab] }}</span>
                    </span>
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
.chapter-sidebar {
  position: sticky;
  top: calc(var(--header-height) + 1.25rem);
  align-self: start;
}

.mobile-toc-trigger {
  display: none;
  width: 100%;
  min-height: 50px;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  text-align: left;
}

.mobile-toc-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.mobile-toc-num {
  font-size: 0.74rem;
  color: var(--accent);
}

.mobile-toc-title {
  font-size: 0.94rem;
  font-weight: 600;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mobile-toc-chevron {
  color: var(--ink-secondary);
  transition: transform 0.2s var(--ease-out-quart);
  flex-shrink: 0;
}

.mobile-toc-chevron--open {
  transform: rotate(180deg);
}

.sidebar-panel {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  overflow: hidden;
  max-height: calc(100dvh - var(--header-height) - 2.5rem);
  display: flex;
  flex-direction: column;
}

.sidebar-progress {
  padding: 1rem 1.1rem;
  background-color: var(--bg-elevated);
  border-bottom: 1px solid var(--border-subtle);
}

.progress-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.progress-title {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.progress-stat {
  font-size: 0.76rem;
  color: var(--ink-secondary);
}

.progress-track {
  height: 5px;
  border-radius: 999px;
  background-color: rgba(24, 26, 31, 0.1);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background-color: var(--accent);
  border-radius: 999px;
  transition: width 0.3s var(--ease-out-quart);
}

.stage-list {
  overflow-y: auto;
  padding: 0.5rem 0 0.75rem;
}

.stage-group + .stage-group {
  border-top: 1px solid var(--border-subtle);
  margin-top: 0.45rem;
  padding-top: 0.45rem;
}

.stage-heading {
  padding: 0.5rem 1.1rem 0.35rem;
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--ink-muted);
}

.chapter-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.chapter-btn {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.58rem 1.1rem;
  border: none;
  border-left: 2.5px solid transparent;
  background: transparent;
  text-align: left;
  transition: background-color 0.14s var(--ease-out-quart), border-color 0.14s var(--ease-out-quart);
}

.chapter-btn:hover {
  background-color: rgba(239, 236, 229, 0.65);
}

.chapter-btn--active {
  background-color: var(--accent-soft);
  border-left-color: var(--accent);
}

.chapter-status {
  margin-top: 0.15rem;
  flex-shrink: 0;
}

.icon-done {
  color: var(--semantic-ok);
}

.icon-pending {
  color: var(--ink-muted);
  opacity: 0.6;
}

.chapter-body {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  min-width: 0;
  flex: 1;
}

.chapter-top {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.chapter-num {
  font-size: 0.74rem;
  color: var(--ink-muted);
  flex-shrink: 0;
}

.chapter-btn--active .chapter-num {
  color: var(--accent);
  font-weight: 600;
}

.chapter-name {
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.38;
  color: var(--ink-primary);
}

.chapter-btn--active .chapter-name {
  font-weight: 600;
  color: var(--accent-hover);
}

.chapter-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.difficulty-tag {
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.lab-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.08rem 0.42rem;
  border-radius: 4px;
  background-color: var(--accent-soft);
  color: var(--accent);
  font-size: 0.7rem;
  font-weight: 500;
}

@media (max-width: 1024px) {
  .chapter-sidebar {
    position: static;
  }

  .mobile-toc-trigger {
    display: flex;
  }

  .sidebar-panel {
    display: none;
    margin-top: 0.65rem;
    max-height: 60dvh;
  }

  .sidebar-panel--open {
    display: flex;
  }
}
</style>
