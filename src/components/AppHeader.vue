<script setup lang="ts">
import { computed } from 'vue';
import {
  PanelLeft,
  PanelLeftClose,
  Sun,
  Moon,
  Terminal,
  BookOpen,
  StepForward,
  Network,
  Trophy,
  Library,
} from 'lucide-vue-next';
import type { AppMode, ReaderTheme } from '../types/haskell';

const props = defineProps<{
  activeMode: AppMode;
  readerTheme: ReaderTheme;
  sidebarOpen: boolean;
  readingProgress: number; // 0 to 100
  ghciOpen: boolean;
  activeChapterLabel?: string;
}>();

const emit = defineEmits<{
  (e: 'update:activeMode', mode: AppMode): void;
  (e: 'toggle-theme'): void;
  (e: 'toggle-sidebar'): void;
  (e: 'toggle-ghci'): void;
}>();

type ModeIcon = 'book' | 'reduction' | 'typeclass' | 'h99' | 'terminal' | 'library';

const MODE_TABS: { id: AppMode; label: string; shortLabel: string; icon: ModeIcon }[] = [
  { id: 'reader', label: '精读', shortLabel: '精读', icon: 'book' },
  { id: 'reduction', label: '归约步进', shortLabel: '归约', icon: 'reduction' },
  { id: 'typeclass', label: '类型类图谱', shortLabel: '类型类', icon: 'typeclass' },
  { id: 'h99', label: 'H-99 练习场', shortLabel: 'H-99', icon: 'h99' },
  { id: 'sandbox', label: 'GHCi 沙盒', shortLabel: 'GHCi', icon: 'terminal' },
  { id: 'hackage', label: 'Hackage 速查', shortLabel: '速查', icon: 'library' },
];

const clampedProgress = computed(() =>
  Math.max(0, Math.min(100, Number.isFinite(props.readingProgress) ? props.readingProgress : 0)),
);
</script>

<template>
  <header class="masthead" role="banner">
    <div class="masthead-inner">
      <!-- Left: Bookmark toggle + λ Colophon -->
      <div class="masthead-left">
        <button
          v-if="activeMode === 'reader'"
          type="button"
          class="icon-action"
          :aria-expanded="sidebarOpen"
          :title="sidebarOpen ? '收起章节目录' : '展开章节目录'"
          :aria-label="sidebarOpen ? '收起章节目录' : '展开章节目录'"
          @click="emit('toggle-sidebar')"
        >
          <PanelLeftClose v-if="sidebarOpen" :size="17" :stroke-width="1.65" />
          <PanelLeft v-else :size="17" :stroke-width="1.65" />
        </button>

        <button
          type="button"
          class="colophon-btn"
          title="返回教材精读"
          aria-label="Haskell 交互教材，返回精读"
          @click="emit('update:activeMode', 'reader')"
        >
          <span class="colophon-glyph mono-num" aria-hidden="true">λ</span>
          <span class="colophon-title">Haskell 交互教材</span>
        </button>

        <span
          v-if="activeMode === 'reader' && activeChapterLabel"
          class="masthead-chapter-crumb"
          :title="activeChapterLabel"
          aria-hidden="true"
        >
          <span class="crumb-sep">/</span>
          <span class="crumb-text">{{ activeChapterLabel }}</span>
        </span>
      </div>

      <!-- Center: 6 Hairline-Underline Mode Tabs -->
      <nav class="mode-nav" aria-label="学习模式切换">
        <button
          v-for="tab in MODE_TABS"
          :key="tab.id"
          type="button"
          class="mode-tab"
          :class="{ 'is-active': activeMode === tab.id }"
          :aria-current="activeMode === tab.id ? 'page' : undefined"
          :title="tab.label"
          :aria-label="tab.label"
          @click="emit('update:activeMode', tab.id)"
        >
          <BookOpen v-if="tab.icon === 'book'" :size="14" :stroke-width="1.7" class="tab-icon" />
          <StepForward v-else-if="tab.icon === 'reduction'" :size="14" :stroke-width="1.7" class="tab-icon" />
          <Network v-else-if="tab.icon === 'typeclass'" :size="14" :stroke-width="1.7" class="tab-icon" />
          <Trophy v-else-if="tab.icon === 'h99'" :size="14" :stroke-width="1.7" class="tab-icon" />
          <Terminal v-else-if="tab.icon === 'terminal'" :size="14" :stroke-width="1.7" class="tab-icon" />
          <Library v-else :size="14" :stroke-width="1.7" class="tab-icon" />
          <span class="tab-label-full">{{ tab.label }}</span>
          <span class="tab-label-short">{{ tab.shortLabel }}</span>
        </button>
      </nav>

      <!-- Right: Paper/Ink Reading Theme Toggle + Discreet GHCi Drawer Trigger -->
      <div class="masthead-right">
        <button
          type="button"
          class="theme-toggle"
          :title="readerTheme === 'paper' ? '切换为深墨主题' : '切换为暖纸主题'"
          :aria-label="readerTheme === 'paper' ? '切换为深墨主题' : '切换为暖纸主题'"
          @click="emit('toggle-theme')"
        >
          <Moon v-if="readerTheme === 'paper'" :size="15" :stroke-width="1.65" />
          <Sun v-else :size="15" :stroke-width="1.65" />
          <span class="theme-label">{{ readerTheme === 'paper' ? '深墨' : '暖纸' }}</span>
        </button>

        <button
          v-if="activeMode !== 'sandbox'"
          type="button"
          class="ghci-trigger"
          :class="{ 'is-open': ghciOpen }"
          :aria-expanded="ghciOpen"
          :title="ghciOpen ? '收起 GHCi 抽屉' : '打开 GHCi 抽屉'"
          :aria-label="ghciOpen ? '收起 GHCi 抽屉' : '打开 GHCi 抽屉'"
          @click="emit('toggle-ghci')"
        >
          <Terminal :size="14" :stroke-width="1.75" />
          <span class="ghci-label mono-num">GHCi</span>
        </button>
      </div>
    </div>

    <!-- Ultra-thin 2px Scroll-Driven Chapter Reading Progress Rule -->
    <div
      v-if="activeMode === 'reader'"
      class="reading-progress-track"
      role="progressbar"
      aria-label="当前章节阅读进度"
      :aria-valuenow="Math.round(clampedProgress)"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div
        class="reading-progress-fill"
        :style="{ transform: `scaleX(${clampedProgress / 100})` }"
      />
    </div>
  </header>
</template>

<style scoped>
.masthead {
  position: sticky;
  top: 0;
  z-index: 60;
  height: var(--header-height);
  background-color: var(--bg-header);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border-subtle);
}

.masthead-inner {
  height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 0.75rem;
  padding-inline: clamp(0.75rem, 2vw, 1.5rem);
}

/* Left Zone */
.masthead-left {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}

.icon-action {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  flex-shrink: 0;
  transition: background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart), border-color 0.14s var(--ease-out-quart);
}

.icon-action:hover {
  background-color: var(--bg-elevated);
  border-color: var(--border-subtle);
  color: var(--ink-primary);
}

.colophon-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 32px;
  padding: 0 0.4rem;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--ink-primary);
  flex-shrink: 0;
  transition: background-color 0.14s var(--ease-out-quart);
}

.colophon-btn:hover {
  background-color: var(--bg-elevated);
}

.colophon-glyph {
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--accent);
  line-height: 1;
}

.colophon-title {
  font-family: var(--font-display);
  font-size: 1.12rem;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1;
  color: var(--ink-primary);
  white-space: nowrap;
}

.masthead-chapter-crumb {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  font-size: 0.78rem;
  color: var(--ink-muted);
}

.crumb-sep {
  opacity: 0.5;
  flex-shrink: 0;
}

.crumb-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Center Mode Navigation */
.mode-nav {
  display: inline-flex;
  align-items: stretch;
  height: var(--header-height);
  gap: 0.12rem;
  min-width: 0;
}

.mode-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  padding: 0 0.66rem;
  border: none;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.83rem;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.15s var(--ease-out-quart);
}

.mode-tab::after {
  content: '';
  position: absolute;
  left: 0.5rem;
  right: 0.5rem;
  bottom: 0;
  height: 2px;
  background-color: var(--accent);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 0.2s var(--ease-out-quart);
}

.mode-tab:hover {
  color: var(--ink-primary);
}

.mode-tab.is-active {
  color: var(--ink-primary);
  font-weight: 600;
}

.mode-tab.is-active .tab-icon {
  color: var(--accent);
}

.mode-tab.is-active::after {
  transform: scaleX(1);
}

.tab-label-short {
  display: none;
}

/* Right Zone */
.masthead-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.45rem;
}

.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  height: 32px;
  padding: 0 0.6rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 500;
  transition: background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart), border-color 0.14s var(--ease-out-quart);
}

.theme-toggle:hover {
  background-color: var(--bg-elevated);
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.ghci-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  height: 32px;
  padding: 0 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.78rem;
  font-weight: 600;
  transition: border-color 0.14s var(--ease-out-quart), background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.ghci-trigger:hover,
.ghci-trigger.is-open {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

/* 2px Scroll Reading Progress Rule */
.reading-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: transparent;
  pointer-events: none;
  overflow: hidden;
}

.reading-progress-fill {
  width: 100%;
  height: 100%;
  background-color: var(--accent);
  transform-origin: left center;
  will-change: transform;
}

@media (max-width: 1360px) {
  .mode-tab {
    padding: 0 0.56rem;
    font-size: 0.82rem;
  }

  .mode-tab::after {
    left: 0.42rem;
    right: 0.42rem;
  }
}

@media (max-width: 1320px) {
  .masthead-chapter-crumb {
    display: none;
  }
}

@media (max-width: 1080px) {
  .tab-icon {
    display: none;
  }

  .colophon-title {
    font-size: 1.04rem;
  }

  .mode-tab {
    padding: 0 0.48rem;
    font-size: 0.8rem;
  }
}

@media (max-width: 960px) {
  .masthead-inner {
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.45rem;
  }

  .theme-label {
    display: none;
  }

  .mode-nav {
    justify-content: center;
  }

  .tab-label-full {
    display: none;
  }

  .tab-label-short {
    display: inline;
  }
}

@media (max-width: 767px) {
  .masthead-inner {
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.18rem;
    padding-inline: 0.25rem;
  }

  .masthead-left {
    gap: 0.06rem;
  }

  .masthead-right {
    gap: 0.18rem;
  }

  .colophon-title,
  .theme-label,
  .tab-icon,
  .ghci-label {
    display: none;
  }

  .icon-action {
    width: 40px;
    height: 40px;
  }

  .colophon-btn {
    min-width: 30px;
    min-height: 40px;
    justify-content: center;
    padding: 0 0.2rem;
  }

  .mode-nav {
    justify-content: flex-start;
    gap: 0;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .mode-nav::-webkit-scrollbar {
    display: none;
  }

  .mode-tab {
    flex: 1 0 auto;
    justify-content: center;
    min-height: 40px;
    padding: 0 0.26rem;
    font-size: 0.74rem;
  }

  .mode-tab::after {
    left: 0.2rem;
    right: 0.2rem;
  }

  .theme-toggle,
  .ghci-trigger {
    min-width: 40px;
    min-height: 40px;
    justify-content: center;
    padding: 0 0.45rem;
  }
}

@media (max-width: 420px) {
  .mode-tab {
    padding: 0 0.22rem;
    font-size: 0.73rem;
  }
}
</style>
