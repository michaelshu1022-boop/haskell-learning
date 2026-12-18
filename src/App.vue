<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { chapters, learningStages } from './data/chapters';
import { useGsap } from './composables/useGsap';
import type {
  AppMode,
  Chapter,
  LearningStage,
  ReaderTheme,
  ReductionScenarioId,
  TypeclassNodeId,
} from './types/haskell';
import AppHeader from './components/AppHeader.vue';
import ChapterSidebar from './components/ChapterSidebar.vue';
import ChapterReader from './components/ChapterReader.vue';
import ReductionLabView from './components/ReductionLabView.vue';
import TypeclassGraph from './components/TypeclassGraph.vue';
import H99Arena from './components/H99Arena.vue';
import HackageExplorer from './components/HackageExplorer.vue';
import GhciWorkbench, { type IncomingGhciCode } from './components/GhciWorkbench.vue';

const STORAGE_KEYS = {
  chapterId: 'haskell-v2-active-chapter',
  completed: 'haskell-v2-completed-chapters',
  theme: 'haskell-v2-reader-theme',
  sidebar: 'haskell-v2-sidebar-open',
} as const;

const readStoredNumber = (key: string, fallback: number): number => {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const readStoredCompleted = (): number[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.completed);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is number => typeof item === 'number')
      : [];
  } catch {
    return [];
  }
};

const readStoredTheme = (): ReaderTheme => {
  if (typeof window === 'undefined') return 'paper';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.theme);
    return raw === 'ink' ? 'ink' : 'paper';
  } catch {
    return 'paper';
  }
};

const readStoredSidebar = (): boolean => {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.sidebar);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
    return window.innerWidth >= 1024;
  } catch {
    return true;
  }
};

// Core 6-mode V3 Editorial Textbook State (defaults straight to immersive 'reader')
const activeMode = ref<AppMode>('reader');
const activeChapterId = ref<number>(readStoredNumber(STORAGE_KEYS.chapterId, chapters[0]?.id ?? 1));
const activeSectionId = ref<string>('');
const completedIds = ref<number[]>(readStoredCompleted());
const readerTheme = ref<ReaderTheme>(readStoredTheme());
const sidebarOpen = ref<boolean>(readStoredSidebar());
const readingProgress = ref<number>(0);

// V3 Cross-Navigation Deep-Link Targets
const targetReductionId = ref<ReductionScenarioId | null>(null);
const targetTypeclassNode = ref<TypeclassNodeId | null>(null);
const targetH99ProblemId = ref<string | null>(null);
const targetHackageQuery = ref<string | null>(null);

// GHCi Workbench Drawer + Incoming Code Dispatch
const ghciOpen = ref<boolean>(false);
const incomingGhci = ref<IncomingGhciCode | null>(null);
let ghciNonce = 1;

const workspaceRef = ref<HTMLElement | null>(null);

// Normalize stages flexibly so both { label } and { title } schemas align cleanly
interface RawStageLike {
  id: LearningStage;
  label?: string;
  title?: string;
  caption?: string;
  description?: string;
}

const normalizedStages = computed(() =>
  (learningStages as RawStageLike[]).map((st) => ({
    id: st.id,
    label: st.label ?? st.title ?? st.id,
    caption: st.caption ?? st.description,
  })),
);

const activeChapterIndex = computed(() => {
  const idx = chapters.findIndex((c) => c.id === activeChapterId.value);
  return idx >= 0 ? idx : 0;
});

const activeChapter = computed<Chapter>(
  () => chapters[activeChapterIndex.value] ?? chapters[0]!,
);

const prevChapter = computed<Chapter | null>(() =>
  activeChapterIndex.value > 0 ? chapters[activeChapterIndex.value - 1] ?? null : null,
);

const nextChapter = computed<Chapter | null>(() =>
  activeChapterIndex.value < chapters.length - 1
    ? chapters[activeChapterIndex.value + 1] ?? null
    : null,
);

const isCurrentCompleted = computed(() =>
  completedIds.value.includes(activeChapter.value.id),
);

const activeChapterCrumb = computed(
  () => `${activeChapter.value.partNumber} · ${activeChapter.value.title}`,
);

// Apply reader theme directly onto <html> dataset
const applyDocumentTheme = (theme: ReaderTheme) => {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.readerTheme = theme;
  }
};

applyDocumentTheme(readerTheme.value);

// Persist user state to localStorage
watch(activeChapterId, (val) => {
  try {
    window.localStorage.setItem(STORAGE_KEYS.chapterId, String(val));
  } catch {
    // ignore storage quota errors
  }
});

watch(
  completedIds,
  (val) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.completed, JSON.stringify(val));
    } catch {
      // ignore
    }
  },
  { deep: true },
);

watch(readerTheme, (val) => {
  applyDocumentTheme(val);
  try {
    window.localStorage.setItem(STORAGE_KEYS.theme, val);
  } catch {
    // ignore
  }
});

watch(sidebarOpen, (val) => {
  try {
    window.localStorage.setItem(STORAGE_KEYS.sidebar, val ? '1' : '0');
  } catch {
    // ignore
  }
  scheduleScrollRefresh();
});

// Live Scroll Reading Progress (0–100%)
let progressRafId: number | null = null;

const updateReadingProgress = () => {
  if (typeof window === 'undefined' || activeMode.value !== 'reader') {
    readingProgress.value = 0;
    return;
  }
  const docEl = document.documentElement;
  const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
  if (maxScroll <= 1) {
    readingProgress.value = 100;
    return;
  }
  const ratio = (window.scrollY / maxScroll) * 100;
  readingProgress.value = Math.max(0, Math.min(100, ratio));
};

const handleWindowScroll = () => {
  if (progressRafId !== null) return;
  progressRafId = window.requestAnimationFrame(() => {
    progressRafId = null;
    updateReadingProgress();
  });
};

// Scoped GSAP entrance orchestration (strictly NO clearProps: 'transform' on SVG <g>)
const { refresh: refreshScrollTriggers, reinit: reinitGsap } = useGsap(
  workspaceRef,
  ({ gsap, ScrollTrigger, conditions }) => {
    if (conditions.reduceMotion) {
      gsap.set('.reveal-block', { opacity: 1, y: 0 });
      return;
    }

    const blocks = workspaceRef.value?.querySelectorAll<HTMLElement>('.reveal-block');
    if (!blocks || blocks.length === 0) return;

    blocks.forEach((el, idx) => {
      // Keep the first above-the-fold opener immediately crisp without scroll delay
      if (idx === 0) {
        gsap.fromTo(
          el,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' },
        );
        return;
      }

      gsap.fromTo(
        el,
        { opacity: 0, y: 14 },
        {
          opacity: 1,
          y: 0,
          duration: 0.52,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            once: true,
          },
        },
      );
    });

    ScrollTrigger.refresh();
  },
);

let refreshTimer: ReturnType<typeof setTimeout> | null = null;

const scheduleScrollRefresh = (reinitAnimations = false) => {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    await nextTick();
    if (reinitAnimations) {
      reinitGsap();
    } else {
      refreshScrollTriggers(true);
    }
    updateReadingProgress();
  }, 80);
};

// ResizeObserver to keep ScrollTrigger + progress synchronized on dynamic content changes
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  window.addEventListener('scroll', handleWindowScroll, { passive: true });
  window.addEventListener('resize', handleWindowScroll, { passive: true });
  updateReadingProgress();

  if (typeof ResizeObserver !== 'undefined' && workspaceRef.value) {
    resizeObserver = new ResizeObserver(() => {
      updateReadingProgress();
      refreshScrollTriggers(true);
    });
    resizeObserver.observe(workspaceRef.value);
  }
});

onUnmounted(() => {
  window.removeEventListener('scroll', handleWindowScroll);
  window.removeEventListener('resize', handleWindowScroll);
  if (progressRafId !== null) window.cancelAnimationFrame(progressRafId);
  if (refreshTimer) clearTimeout(refreshTimer);
  resizeObserver?.disconnect();
  resizeObserver = null;
});

// Mode & Chapter Actions
const handleModeChange = async (mode: AppMode) => {
  activeMode.value = mode;
  if (mode === 'sandbox') {
    ghciOpen.value = false;
  }
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSelectChapter = async (chapterId: number) => {
  const exists = chapters.some((c) => c.id === chapterId);
  if (!exists) return;
  activeChapterId.value = chapterId;
  activeSectionId.value = '';
  if (activeMode.value !== 'reader') {
    activeMode.value = 'reader';
  }
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSelectSection = async (sectionId: string) => {
  activeSectionId.value = sectionId;
  await nextTick();
  const target = document.getElementById(sectionId);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const handleToggleComplete = (chapterId: number) => {
  if (completedIds.value.includes(chapterId)) {
    completedIds.value = completedIds.value.filter((id) => id !== chapterId);
  } else {
    completedIds.value = [...completedIds.value, chapterId];
  }
};

const handleToggleTheme = () => {
  readerTheme.value = readerTheme.value === 'paper' ? 'ink' : 'paper';
};

const handleLoadGhci = (code: string, label?: string) => {
  incomingGhci.value = {
    code,
    label,
    nonce: ghciNonce++,
  };
  if (activeMode.value !== 'sandbox') {
    ghciOpen.value = true;
  }
};

const handleOpenReduction = async (scenarioId: ReductionScenarioId) => {
  targetReductionId.value = scenarioId;
  activeMode.value = 'reduction';
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleOpenTypeclass = async (nodeId: TypeclassNodeId) => {
  targetTypeclassNode.value = nodeId;
  activeMode.value = 'typeclass';
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleOpenH99 = async (problemId?: string) => {
  targetH99ProblemId.value = problemId ?? null;
  activeMode.value = 'h99';
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSearchHackage = async (query: string) => {
  targetHackageQuery.value = query;
  activeMode.value = 'hackage';
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};
</script>

<template>
  <div class="editorial-shell">
    <!-- Whisper-Quiet 52px Editorial Masthead -->
    <AppHeader
      :active-mode="activeMode"
      :reader-theme="readerTheme"
      :sidebar-open="sidebarOpen"
      :reading-progress="readingProgress"
      :ghci-open="ghciOpen"
      :active-chapter-label="activeChapterCrumb"
      @update:active-mode="handleModeChange"
      @toggle-theme="handleToggleTheme"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-ghci="ghciOpen = !ghciOpen"
    />

    <!-- Main Content Body -->
    <div ref="workspaceRef" class="editorial-body">
      <!-- Mode 1: Immersive Editorial Textbook Reader -->
      <div v-if="activeMode === 'reader'" class="reader-layout">
        <ChapterSidebar
          :chapters="chapters"
          :stages="normalizedStages"
          :active-chapter-id="activeChapter.id"
          :active-section-id="activeSectionId"
          :completed-ids="completedIds"
          :open="sidebarOpen"
          @select-chapter="handleSelectChapter"
          @select-section="handleSelectSection"
          @close="sidebarOpen = false"
        />

        <main class="reader-main">
          <ChapterReader
            :chapter="activeChapter"
            :prev-chapter="prevChapter"
            :next-chapter="nextChapter"
            :is-completed="isCurrentCompleted"
            :reader-theme="readerTheme"
            @load-ghci="handleLoadGhci"
            @toggle-complete="handleToggleComplete"
            @select-chapter="handleSelectChapter"
            @active-section="(id) => (activeSectionId = id)"
            @layout-change="scheduleScrollRefresh(false)"
            @open-reduction="handleOpenReduction"
            @open-typeclass="handleOpenTypeclass"
            @open-h99="handleOpenH99"
          />
        </main>
      </div>

      <!-- Mode 2: Equational Reduction & Evaluation Stepper Lab + Manim Motion Films -->
      <main v-else-if="activeMode === 'reduction'" class="standalone-main">
        <ReductionLabView
          :initial-scenario-id="targetReductionId"
          @load-ghci="handleLoadGhci"
          @select-chapter="handleSelectChapter"
          @open-h99="handleOpenH99"
        />
      </main>

      <!-- Mode 3: Interactive Typeclass Hierarchy Graph & Typed Holes Lab -->
      <main v-else-if="activeMode === 'typeclass'" class="standalone-main">
        <TypeclassGraph
          :initial-node="targetTypeclassNode"
          @load-ghci="handleLoadGhci"
          @select-chapter="handleSelectChapter"
          @search-hackage="handleSearchHackage"
        />
      </main>

      <!-- Mode 4: Ninety-Nine Haskell Problems (H-99) Practice Arena -->
      <main v-else-if="activeMode === 'h99'" class="standalone-main">
        <H99Arena
          :initial-problem-id="targetH99ProblemId"
          @load-ghci="handleLoadGhci"
          @select-chapter="handleSelectChapter"
          @open-reduction="handleOpenReduction"
        />
      </main>

      <!-- Mode 5: Full-Workspace Embedded GHCi Sandbox -->
      <main v-else-if="activeMode === 'sandbox'" class="sandbox-main">
        <div class="sandbox-container">
          <GhciWorkbench
            :open="true"
            :embedded="true"
            :incoming-code="incomingGhci"
          />
        </div>
      </main>

      <!-- Mode 6: Hackage Authoritative Signatures & Package Explorer -->
      <main v-else class="standalone-main">
        <HackageExplorer
          :initial-query="targetHackageQuery"
          @load-ghci="handleLoadGhci"
        />
      </main>
    </div>

    <!-- Global Slide-Over GHCi Drawer (active in all non-sandbox modes) -->
    <GhciWorkbench
      v-if="activeMode !== 'sandbox'"
      v-model:open="ghciOpen"
      :embedded="false"
      :incoming-code="incomingGhci"
    />
  </div>
</template>

<style scoped>
.editorial-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-canvas);
  color: var(--ink-primary);
}

.editorial-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.reader-layout {
  flex: 1;
  display: flex;
  align-items: flex-start;
  min-width: 0;
}

.reader-main {
  flex: 1;
  min-width: 0;
}

.standalone-main {
  flex: 1;
  min-width: 0;
}

.sandbox-main {
  flex: 1;
  width: 100%;
  padding: 1rem clamp(0.85rem, 2.5vw, 2rem);
  display: flex;
  justify-content: center;
}

.sandbox-container {
  width: 100%;
  max-width: 1120px;
}
</style>
