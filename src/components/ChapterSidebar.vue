<script setup lang="ts">
import { computed } from 'vue';
import { X, Check, Hash } from 'lucide-vue-next';
import type { Chapter, LearningStage } from '../types/haskell';

interface StageMeta {
  id: LearningStage;
  label: string;
  caption?: string;
}

const props = defineProps<{
  chapters: Chapter[];
  stages: StageMeta[];
  activeChapterId: number;
  activeSectionId?: string;
  completedIds: number[];
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'select-chapter', chapterId: number): void;
  (e: 'select-section', sectionId: string): void;
  (e: 'close'): void;
}>();

const groupedStages = computed(() => {
  return props.stages.map((stage) => ({
    ...stage,
    items: props.chapters.filter((ch) => ch.stage === stage.id),
  }));
});

const completedSet = computed(() => new Set(props.completedIds));

const handleChapterClick = (id: number) => {
  emit('select-chapter', id);
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    emit('close');
  }
};

const handleSectionClick = (sectionId: string) => {
  emit('select-section', sectionId);
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    emit('close');
  }
};

const shortChapterTitle = (chapter: Chapter) => {
  return chapter.title.replace(/^第[一二三四五六七八九十百0-9]+章[：:\s]*/, '');
};

const padIndex = (id: number) => String(id).padStart(2, '0');
</script>

<template>
  <!-- Mobile Backdrop -->
  <Transition name="toc-fade">
    <div
      v-if="open"
      class="sidebar-backdrop"
      aria-hidden="true"
      @click="emit('close')"
    />
  </Transition>

  <aside
    class="chapter-sidebar"
    :class="{ 'is-open': open }"
    aria-label="教材章节目录"
  >
    <div class="sidebar-inner">
      <div class="sidebar-head">
        <div class="sidebar-title-group">
          <span class="sidebar-kicker">章节目录</span>
          <span class="sidebar-progress mono-num">
            已读 {{ completedIds.length }} / {{ chapters.length }}
          </span>
        </div>
        <button
          type="button"
          class="sidebar-close-mobile"
          aria-label="关闭目录"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
        <div class="sidebar-progress-rule" aria-hidden="true">
          <div
            class="sidebar-progress-fill"
            :style="{
              transform: `scaleX(${chapters.length > 0 ? Math.min(1, completedIds.length / chapters.length) : 0})`,
            }"
          />
        </div>
      </div>

      <nav class="sidebar-scroll" aria-label="章节列表">
        <section
          v-for="(stage, stageIdx) in groupedStages"
          :key="stage.id"
          class="stage-group"
        >
          <h2 class="stage-heading">
            <span class="stage-num mono-num">0{{ stageIdx + 1 }}</span>
            <span>{{ stage.label }}</span>
          </h2>

          <ul class="chapter-list">
            <li
              v-for="ch in stage.items"
              :key="ch.id"
              class="chapter-item"
              :class="{ 'is-active': ch.id === activeChapterId }"
            >
              <button
                type="button"
                class="chapter-btn"
                :title="ch.title"
                :aria-current="ch.id === activeChapterId ? 'page' : undefined"
                @click="handleChapterClick(ch.id)"
              >
                <span class="chapter-num mono-num">{{ padIndex(ch.id) }}</span>
                <span class="chapter-name">{{ shortChapterTitle(ch) }}</span>
                <span
                  class="completion-mark"
                  :class="{ 'is-done': completedSet.has(ch.id) }"
                  :title="completedSet.has(ch.id) ? '已标记读完' : '未读'"
                >
                  <Check v-if="completedSet.has(ch.id)" :size="10" :stroke-width="2.6" />
                </span>
              </button>

              <!-- Expandable In-Chapter Section Anchor Tree for Active Chapter -->
              <ul
                v-if="ch.id === activeChapterId && ch.sections.length > 0"
                class="section-tree"
                aria-label="本章小节索引"
              >
                <li
                  v-for="(sec, sIdx) in ch.sections"
                  :key="sec.id || sIdx"
                  class="section-node"
                >
                  <button
                    type="button"
                    class="section-anchor-btn"
                    :title="sec.heading"
                    :class="{ 'is-current': activeSectionId === (sec.id || `sec-${ch.id}-${sIdx}`) }"
                    @click="handleSectionClick(sec.id || `sec-${ch.id}-${sIdx}`)"
                  >
                    <Hash :size="11" class="section-hash" />
                    <span class="section-anchor-text">{{ sec.heading }}</span>
                  </button>
                </li>
                <li v-if="ch.quizzes && ch.quizzes.length > 0" class="section-node">
                  <button
                    type="button"
                    class="section-anchor-btn"
                    :class="{ 'is-current': activeSectionId === `ch-${ch.id}-quizzes` }"
                    @click="handleSectionClick(`ch-${ch.id}-quizzes`)"
                  >
                    <Hash :size="11" class="section-hash" />
                    <span class="section-anchor-text">自测思考题 ({{ ch.quizzes.length }})</span>
                  </button>
                </li>
                <li v-if="ch.exercises && ch.exercises.length > 0" class="section-node">
                  <button
                    type="button"
                    class="section-anchor-btn"
                    :class="{ 'is-current': activeSectionId === `ch-${ch.id}-exercises` }"
                    @click="handleSectionClick(`ch-${ch.id}-exercises`)"
                  >
                    <Hash :size="11" class="section-hash" />
                    <span class="section-anchor-text">动手练习 ({{ ch.exercises.length }})</span>
                  </button>
                </li>
              </ul>
            </li>
          </ul>
        </section>
      </nav>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-backdrop {
  display: none;
}

.chapter-sidebar {
  position: sticky;
  top: var(--header-height);
  height: calc(100dvh - var(--header-height));
  width: 0;
  flex-shrink: 0;
  overflow: hidden;
  border-right: 1px solid transparent;
  background-color: var(--bg-canvas);
  transition: width 0.24s var(--ease-out-quart), border-color 0.2s ease;
}

.chapter-sidebar.is-open {
  width: var(--sidebar-width);
  border-right-color: var(--border-subtle);
}

.sidebar-inner {
  width: var(--sidebar-width);
  height: 100%;
  display: flex;
  flex-direction: column;
}

.sidebar-head {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.85rem 1rem 0.72rem;
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.sidebar-progress-rule {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: transparent;
  overflow: hidden;
  pointer-events: none;
}

.sidebar-progress-fill {
  width: 100%;
  height: 100%;
  background-color: var(--accent);
  opacity: 0.75;
  transform-origin: left center;
  transition: transform 0.24s var(--ease-out-quart);
}

.sidebar-title-group {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
}

.sidebar-kicker {
  font-size: 0.76rem;
  letter-spacing: 0.02em;
  color: var(--ink-secondary);
  font-weight: 600;
}

.sidebar-progress {
  font-size: 0.72rem;
  color: var(--accent);
  font-weight: 600;
}

.sidebar-close-mobile {
  display: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-secondary);
}

.sidebar-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 0.85rem 0.75rem 2.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.stage-group {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.stage-heading {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0 0.45rem 0.25rem;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--ink-muted);
}

.stage-num {
  font-size: 0.68rem;
  color: var(--accent);
  opacity: 0.85;
}

.chapter-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
}

.chapter-btn {
  width: 100%;
  display: grid;
  grid-template-columns: 1.55rem minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.4rem;
  padding: 0.46rem 0.5rem;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.84rem;
  line-height: 1.4;
  text-align: left;
  transition: background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.chapter-btn:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.chapter-item.is-active > .chapter-btn {
  background-color: var(--accent-soft);
  box-shadow: inset 2px 0 0 var(--accent);
  color: var(--ink-primary);
  font-weight: 600;
}

.chapter-num {
  margin-top: 0.14rem;
  font-size: 0.73rem;
  color: var(--ink-muted);
}

.chapter-item.is-active .chapter-num {
  color: var(--accent);
  font-weight: 600;
}

.chapter-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
  word-break: break-word;
}

.completion-mark {
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-top: 0.22rem;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  color: transparent;
  flex-shrink: 0;
  opacity: 0.45;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.completion-mark.is-done {
  opacity: 1;
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  color: var(--semantic-ok);
}

/* In-chapter section anchor tree */
.section-tree {
  list-style: none;
  margin: 0.25rem 0 0.45rem 1.05rem;
  padding: 0.1rem 0 0.1rem 0.65rem;
  border-left: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
}

.section-anchor-btn {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.26rem 0.4rem;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  font-size: 0.77rem;
  line-height: 1.4;
  text-align: left;
  transition: color 0.13s ease, background-color 0.13s ease;
}

.section-anchor-btn:hover {
  color: var(--ink-primary);
  background-color: var(--bg-elevated);
}

.section-anchor-btn.is-current {
  color: var(--accent);
  font-weight: 600;
}

.section-hash {
  margin-top: 0.2rem;
  flex-shrink: 0;
  opacity: 0.55;
}

.section-anchor-text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Mobile & Tablet Drawer Behavior */
@media (max-width: 1023px) {
  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 70;
    background: var(--backdrop-scrim, rgba(26, 27, 30, 0.42));
    backdrop-filter: blur(2px);
  }

  .chapter-sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 80;
    height: 100dvh;
    width: min(300px, 86vw);
    border-right: 1px solid var(--border-strong);
    box-shadow: var(--shadow-float);
    transform: translateX(-100%);
    transition: transform 0.24s var(--ease-out-quart);
  }

  .chapter-sidebar.is-open {
    width: min(300px, 86vw);
    transform: translateX(0);
  }

  .sidebar-inner {
    width: 100%;
  }

  .sidebar-title-group {
    width: auto;
    flex-direction: column;
    gap: 0.15rem;
  }

  .sidebar-close-mobile {
    display: grid;
  }

  .chapter-btn {
    min-height: 42px;
    padding: 0.54rem 0.55rem;
  }

  .section-anchor-btn {
    min-height: 40px;
    padding: 0.42rem 0.45rem;
  }
}

.toc-fade-enter-active,
.toc-fade-leave-active {
  transition: opacity 0.18s ease;
}

.toc-fade-enter-from,
.toc-fade-leave-to {
  opacity: 0;
}
</style>
