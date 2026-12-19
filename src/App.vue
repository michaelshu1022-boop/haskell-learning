<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { Keyboard, X, BookOpen } from 'lucide-vue-next';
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
  lastReading: 'haskell-v4-last-reading',
} as const;

const MODE_ORDER: readonly AppMode[] = [
  'reader',
  'reduction',
  'typeclass',
  'h99',
  'sandbox',
  'hackage',
] as const;

interface LastReadingBookmark {
  chapterId: number;
  sectionId?: string;
  sectionLabel?: string;
  updatedAt: number;
}

interface ParsedHashRoute {
  mode: AppMode;
  chapterId?: number;
  sectionId?: string;
}

const isValidAppMode = (value: string): value is AppMode =>
  (MODE_ORDER as readonly string[]).includes(value);

const parseRouteHash = (rawHash: string): ParsedHashRoute | null => {
  if (!rawHash || !rawHash.startsWith('#/')) return null;
  const withoutLead = rawHash.slice(1); // '/reader/10#sec-id'
  const secondHashIdx = withoutLead.indexOf('#');
  const pathPart = secondHashIdx >= 0 ? withoutLead.slice(0, secondHashIdx) : withoutLead;
  const sectionId =
    secondHashIdx >= 0 ? decodeURIComponent(withoutLead.slice(secondHashIdx + 1)) : undefined;

  const segments = pathPart.split('/').filter(Boolean);
  const modeSeg = segments[0];
  if (!modeSeg || !isValidAppMode(modeSeg)) return null;

  if (modeSeg === 'reader') {
    const rawChapter = segments[1];
    if (rawChapter !== undefined) {
      const parsedId = Number(rawChapter);
      if (Number.isInteger(parsedId) && chapters.some((c) => c.id === parsedId)) {
        return { mode: 'reader', chapterId: parsedId, sectionId };
      }
    }
    return { mode: 'reader', sectionId };
  }

  return { mode: modeSeg };
};

const buildRouteHash = (mode: AppMode, chapterId: number, sectionId?: string): string => {
  if (mode === 'reader') {
    const base = `#/reader/${chapterId}`;
    return sectionId ? `${base}#${encodeURIComponent(sectionId)}` : base;
  }
  return `#/${mode}`;
};

const readStoredLastReading = (): LastReadingBookmark | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.lastReading);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const rec = parsed as Partial<LastReadingBookmark>;
    if (typeof rec.chapterId !== 'number' || !chapters.some((c) => c.id === rec.chapterId)) {
      return null;
    }
    return {
      chapterId: rec.chapterId,
      sectionId: typeof rec.sectionId === 'string' && rec.sectionId ? rec.sectionId : undefined,
      sectionLabel:
        typeof rec.sectionLabel === 'string' && rec.sectionLabel ? rec.sectionLabel : undefined,
      updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
};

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

// Snapshot prior reading bookmark & initial URL hash before initializing reactive state
const initialHashRoute =
  typeof window !== 'undefined' ? parseRouteHash(window.location.hash) : null;
const savedLastReading = readStoredLastReading();
const storedChapterId = readStoredNumber(STORAGE_KEYS.chapterId, chapters[0]?.id ?? 1);
const initialChapterId =
  initialHashRoute?.chapterId ??
  (chapters.some((c) => c.id === storedChapterId) ? storedChapterId : (chapters[0]?.id ?? 1));

// Core 6-mode V4 Editorial Textbook State (defaults straight to immersive 'reader')
const activeMode = ref<AppMode>(initialHashRoute?.mode ?? 'reader');
const activeChapterId = ref<number>(initialChapterId);
const activeSectionId = ref<string>(initialHashRoute?.sectionId ?? '');
const requestedSectionId = ref<string>(initialHashRoute?.sectionId ?? '');
const completedIds = ref<number[]>(readStoredCompleted());
const readerTheme = ref<ReaderTheme>(readStoredTheme());
const sidebarOpen = ref<boolean>(readStoredSidebar());
const readingProgress = ref<number>(0);

// Resume-reading bookmark & Keyboard Shortcuts modal state
const resumeBookmark = ref<LastReadingBookmark | null>(savedLastReading);
const resumeBannerDismissed = ref<boolean>(false);
const shortcutsOpen = ref<boolean>(false);
const shortcutsTriggerRef = ref<HTMLButtonElement | null>(null);
const shortcutsCloseRef = ref<HTMLButtonElement | null>(null);

// V3 Cross-Navigation Deep-Link Targets
const targetReductionId = ref<ReductionScenarioId | null>(null);
const targetTypeclassNode = ref<TypeclassNodeId | null>(null);
const targetH99ProblemId = ref<string | null>(null);
const targetHackageQuery = ref<string | null>(null);

// GHCi Workbench Drawer + Incoming Code Dispatch
const ghciOpen = ref<boolean>(false);
const incomingGhci = ref<IncomingGhciCode | null>(null);
let ghciNonce = 1;

// Hash sync guard to avoid circular hashchange updates
let lastWrittenHash: string | null = null;

const writeRouteHash = (mode: AppMode, chapterId: number, sectionId?: string, replace = false) => {
  if (typeof window === 'undefined') return;
  const nextHash = buildRouteHash(mode, chapterId, sectionId);
  if (window.location.hash === nextHash) return;
  if (replace) {
    window.history.replaceState(null, '', nextHash);
  } else {
    lastWrittenHash = nextHash;
    window.location.hash = nextHash;
  }
};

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

const resolveSectionLabel = (chapter: Chapter, sectionId?: string): string | undefined => {
  if (!sectionId) return undefined;
  const sec = chapter.sections.find(
    (s, idx) => (s.id || `sec-${chapter.id}-${idx}`) === sectionId,
  );
  if (sec) return sec.heading;
  if (sectionId === `ch-${chapter.id}-quizzes`) return '自测思考题';
  if (sectionId === `ch-${chapter.id}-exercises`) return '动手练习';
  if (sectionId === `ch-${chapter.id}-extensions`) return 'GHC 常用扩展';
  if (sectionId === `ch-${chapter.id}-insights`) return 'HaskellWiki 深度笔记';
  if (sectionId === `ch-${chapter.id}-h99`) return '相关 H-99 练习';
  return undefined;
};

const resumeChapterObj = computed<Chapter | null>(() => {
  if (!resumeBookmark.value) return null;
  return chapters.find((c) => c.id === resumeBookmark.value?.chapterId) ?? null;
});

const showReaderResumeStrip = computed(() => {
  if (resumeBannerDismissed.value || activeMode.value !== 'reader') return false;
  const bm = resumeBookmark.value;
  if (!bm || !resumeChapterObj.value) return false;
  if (bm.chapterId !== activeChapter.value.id) return true;
  // On the same chapter, only offer jump if there is a saved inner section (not the first section)
  const firstSecId =
    resumeChapterObj.value.sections[0]?.id || `sec-${resumeChapterObj.value.id}-0`;
  return Boolean(bm.sectionId && bm.sectionId !== firstSecId && !initialHashRoute?.sectionId);
});

const persistLastReading = (chapterId: number, sectionId?: string) => {
  if (typeof window === 'undefined') return;
  const ch = chapters.find((c) => c.id === chapterId);
  if (!ch) return;
  const payload: LastReadingBookmark = {
    chapterId,
    sectionId: sectionId || undefined,
    sectionLabel: resolveSectionLabel(ch, sectionId),
    updatedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEYS.lastReading, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
};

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
  if (activeMode.value === 'reader') {
    persistLastReading(val, activeSectionId.value || undefined);
  }
});

watch(activeSectionId, (secId) => {
  if (activeMode.value === 'reader' && secId) {
    persistLastReading(activeChapterId.value, secId);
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
    if (!resumeBannerDismissed.value && window.scrollY > 260) {
      resumeBannerDismissed.value = true;
    }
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

const scrollToSectionTarget = async (sectionId: string, behavior: ScrollBehavior = 'smooth') => {
  requestedSectionId.value = sectionId;
  activeSectionId.value = sectionId;
  await nextTick();
  const target = document.getElementById(sectionId);
  if (!target) return;
  const parentDetails = target.closest('details');
  if (parentDetails && !parentDetails.open) {
    parentDetails.open = true;
    await nextTick();
  }
  target.scrollIntoView({ behavior, block: 'start' });
};

const applyHashRoute = async (route: ParsedHashRoute) => {
  activeMode.value = route.mode;
  if (route.mode === 'sandbox') {
    ghciOpen.value = false;
  }
  if (route.mode === 'reader') {
    if (route.chapterId !== undefined && route.chapterId !== activeChapterId.value) {
      activeChapterId.value = route.chapterId;
    }
    if (route.sectionId) {
      await scrollToSectionTarget(route.sectionId, 'auto');
    } else {
      activeSectionId.value = '';
      requestedSectionId.value = '';
      await nextTick();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  } else {
    await nextTick();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  scheduleScrollRefresh(true);
};

const handleHashChange = () => {
  if (typeof window === 'undefined') return;
  const currentHash = window.location.hash;
  if (lastWrittenHash !== null && currentHash === lastWrittenHash) {
    lastWrittenHash = null;
    return;
  }
  lastWrittenHash = null;
  const parsed = parseRouteHash(currentHash);
  if (parsed) {
    void applyHashRoute(parsed);
  }
};

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
};

const openShortcutsModal = async () => {
  shortcutsOpen.value = true;
  await nextTick();
  shortcutsCloseRef.value?.focus();
};

const closeShortcutsModal = () => {
  shortcutsOpen.value = false;
  shortcutsTriggerRef.value?.focus();
};

const handleGlobalKeydown = (event: KeyboardEvent) => {
  // Escape closes active overlays cleanly even if focus is inside them
  if (event.key === 'Escape') {
    if (shortcutsOpen.value) {
      event.preventDefault();
      closeShortcutsModal();
      return;
    }
    if (ghciOpen.value) {
      event.preventDefault();
      ghciOpen.value = false;
      return;
    }
    if (sidebarOpen.value && typeof window !== 'undefined' && window.innerWidth < 1024) {
      event.preventDefault();
      sidebarOpen.value = false;
      return;
    }
    return;
  }

  // Strictly ignore shortcuts when editing text or using Ctrl/Meta browser chords
  if (event.ctrlKey || event.metaKey || isEditableElement(event.target)) {
    return;
  }

  // `?` toggles shortcuts modal
  if (event.key === '?' && !event.altKey) {
    event.preventDefault();
    if (shortcutsOpen.value) {
      closeShortcutsModal();
    } else {
      void openShortcutsModal();
    }
    return;
  }

  // Do not fire navigation shortcuts while the shortcuts modal is open
  if (shortcutsOpen.value) return;

  // 1–6: switch between top-level modes
  if (!event.altKey && !event.shiftKey && event.key >= '1' && event.key <= '6') {
    const idx = Number(event.key) - 1;
    const mode = MODE_ORDER[idx];
    if (mode && mode !== activeMode.value) {
      event.preventDefault();
      void handleModeChange(mode);
    }
    return;
  }

  // Reader-only chapter navigation: j / k or Alt+ArrowRight / Alt+ArrowLeft
  if (activeMode.value === 'reader') {
    if (
      (event.key === 'j' && !event.altKey && !event.shiftKey) ||
      (event.altKey && event.key === 'ArrowRight')
    ) {
      if (nextChapter.value) {
        event.preventDefault();
        void handleSelectChapter(nextChapter.value.id);
      }
      return;
    }
    if (
      (event.key === 'k' && !event.altKey && !event.shiftKey) ||
      (event.altKey && event.key === 'ArrowLeft')
    ) {
      if (prevChapter.value) {
        event.preventDefault();
        void handleSelectChapter(prevChapter.value.id);
      }
      return;
    }
  }

  // g: toggle GHCi drawer outside sandbox mode
  if (event.key === 'g' && !event.altKey && !event.shiftKey && activeMode.value !== 'sandbox') {
    event.preventDefault();
    ghciOpen.value = !ghciOpen.value;
  }
};

// ResizeObserver to keep ScrollTrigger + progress synchronized on dynamic content changes
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  window.addEventListener('scroll', handleWindowScroll, { passive: true });
  window.addEventListener('resize', handleWindowScroll, { passive: true });
  window.addEventListener('hashchange', handleHashChange);
  window.addEventListener('keydown', handleGlobalKeydown);
  updateReadingProgress();

  // If loaded with a section hash in reader mode, jump cleanly after mount
  if (initialHashRoute?.mode === 'reader' && initialHashRoute.sectionId) {
    void scrollToSectionTarget(initialHashRoute.sectionId, 'auto');
  } else if (!initialHashRoute) {
    // Sync current state into URL via replaceState without adding history noise
    writeRouteHash(activeMode.value, activeChapterId.value, undefined, true);
  }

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
  window.removeEventListener('hashchange', handleHashChange);
  window.removeEventListener('keydown', handleGlobalKeydown);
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
  writeRouteHash(mode, activeChapterId.value);
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSelectChapter = async (chapterId: number) => {
  const exists = chapters.some((c) => c.id === chapterId);
  if (!exists) return;
  activeChapterId.value = chapterId;
  activeSectionId.value = '';
  requestedSectionId.value = '';
  resumeBannerDismissed.value = true;
  if (activeMode.value !== 'reader') {
    activeMode.value = 'reader';
  }
  writeRouteHash('reader', chapterId);
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSelectSection = async (sectionId: string) => {
  resumeBannerDismissed.value = true;
  writeRouteHash('reader', activeChapterId.value, sectionId, true);
  await scrollToSectionTarget(sectionId, 'smooth');
};

const handleReturnToReader = async () => {
  const latest = readStoredLastReading();
  const targetChapterId = activeChapterId.value;
  const targetSec =
    latest && latest.chapterId === targetChapterId ? latest.sectionId : activeSectionId.value || undefined;
  resumeBannerDismissed.value = true;
  activeMode.value = 'reader';
  writeRouteHash('reader', targetChapterId, targetSec);
  await nextTick();
  if (targetSec) {
    await scrollToSectionTarget(targetSec, 'auto');
  } else {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  scheduleScrollRefresh(true);
};

const handleResumeLastReading = async () => {
  const bm = resumeBookmark.value;
  resumeBannerDismissed.value = true;
  if (!bm) {
    await handleModeChange('reader');
    return;
  }
  const switchingChapter = bm.chapterId !== activeChapterId.value;
  activeChapterId.value = bm.chapterId;
  activeMode.value = 'reader';
  writeRouteHash('reader', bm.chapterId, bm.sectionId);
  await nextTick();
  if (bm.sectionId) {
    await scrollToSectionTarget(bm.sectionId, switchingChapter ? 'auto' : 'smooth');
  } else {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  scheduleScrollRefresh(true);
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
  writeRouteHash('reduction', activeChapterId.value);
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleOpenTypeclass = async (nodeId: TypeclassNodeId) => {
  targetTypeclassNode.value = nodeId;
  activeMode.value = 'typeclass';
  writeRouteHash('typeclass', activeChapterId.value);
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleOpenH99 = async (problemId?: string) => {
  targetH99ProblemId.value = problemId ?? null;
  activeMode.value = 'h99';
  writeRouteHash('h99', activeChapterId.value);
  await nextTick();
  window.scrollTo({ top: 0, behavior: 'auto' });
  scheduleScrollRefresh(true);
};

const handleSearchHackage = async (query: string) => {
  targetHackageQuery.value = query;
  activeMode.value = 'hackage';
  writeRouteHash('hackage', activeChapterId.value);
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
          <!-- Subtle Resume-Reading Strip (only when returning to a saved inner section or another chapter) -->
          <div
            v-if="showReaderResumeStrip && resumeChapterObj"
            class="resume-strip"
            role="status"
          >
            <div class="resume-strip-inner">
              <span class="resume-strip-text">
                <BookOpen :size="14" class="resume-icon" />
                <span>
                  上次读到：{{ resumeChapterObj.partNumber }}
                  <template v-if="resumeBookmark?.sectionLabel">
                    · {{ resumeBookmark.sectionLabel }}
                  </template>
                  <template v-else> · {{ resumeChapterObj.title }}</template>
                </span>
              </span>
              <div class="resume-strip-actions">
                <button
                  type="button"
                  class="resume-jump-btn"
                  @click="handleResumeLastReading"
                >
                  继续上次阅读
                </button>
                <button
                  type="button"
                  class="resume-dismiss-btn"
                  aria-label="关闭继续阅读提示"
                  @click="resumeBannerDismissed = true"
                >
                  <X :size="14" />
                </button>
              </div>
            </div>
          </div>

          <ChapterReader
            :chapter="activeChapter"
            :prev-chapter="prevChapter"
            :next-chapter="nextChapter"
            :is-completed="isCurrentCompleted"
            :reader-theme="readerTheme"
            :requested-section-id="requestedSectionId"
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

    <!-- Subtle Floating / Footer Utility Controls: Resume Reading + Shortcuts Help -->
    <div class="studio-utility-dock" aria-label="快捷工具">
      <button
        v-if="activeMode !== 'reader'"
        type="button"
        class="utility-pill"
        :title="`返回精读：${activeChapter.partNumber} ${activeChapter.title}`"
        @click="handleReturnToReader"
      >
        <BookOpen :size="13" />
        <span>继续阅读 · {{ activeChapter.partNumber }}</span>
      </button>

      <button
        ref="shortcutsTriggerRef"
        type="button"
        class="utility-pill"
        aria-haspopup="dialog"
        :aria-expanded="shortcutsOpen"
        title="查看全局键盘快捷键（按 ? 开关）"
        @click="openShortcutsModal"
      >
        <Keyboard :size="13" />
        <span class="mono-num">?</span>
        <span>快捷键</span>
      </button>
    </div>

    <!-- Restrained Keyboard Shortcuts Help Modal -->
    <Transition name="dialog-fade">
      <div
        v-if="shortcutsOpen"
        class="shortcuts-backdrop"
        role="presentation"
        @click.self="closeShortcutsModal"
      >
        <div
          class="shortcuts-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-dialog-title"
        >
          <div class="shortcuts-head">
            <div class="shortcuts-title-wrap">
              <Keyboard :size="16" class="shortcuts-icon" />
              <h2 id="shortcuts-dialog-title" class="shortcuts-title">快捷键说明</h2>
            </div>
            <button
              ref="shortcutsCloseRef"
              type="button"
              class="shortcuts-close-btn"
              aria-label="关闭快捷键说明"
              @click="closeShortcutsModal"
            >
              <X :size="16" />
            </button>
          </div>

          <p class="shortcuts-note">
            在输入框、代码编辑器内输入文字时，全局快捷键会自动停用。
          </p>

          <dl class="shortcuts-list">
            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>1</kbd> <span class="key-sep">–</span> <kbd>6</kbd>
              </dt>
              <dd class="shortcut-desc">切换 6 个顶层模式（精读 / 归约 / 类型类 / H-99 / 沙盒 / Hackage）</dd>
            </div>

            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>j</kbd> <span class="key-sep">/</span> <kbd>Alt</kbd><span class="key-sep">+</span><kbd>→</kbd>
              </dt>
              <dd class="shortcut-desc">精读模式下前往下一章</dd>
            </div>

            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>k</kbd> <span class="key-sep">/</span> <kbd>Alt</kbd><span class="key-sep">+</span><kbd>←</kbd>
              </dt>
              <dd class="shortcut-desc">精读模式下返回上一章</dd>
            </div>

            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>g</kbd>
              </dt>
              <dd class="shortcut-desc">打开或收起侧边 GHCi 抽屉（沙盒模式外）</dd>
            </div>

            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>?</kbd>
              </dt>
              <dd class="shortcut-desc">打开或关闭本快捷键说明</dd>
            </div>

            <div class="shortcut-row">
              <dt class="shortcut-keys">
                <kbd>Esc</kbd>
              </dt>
              <dd class="shortcut-desc">关闭当前弹层、GHCi 抽屉或移动端目录</dd>
            </div>
          </dl>
        </div>
      </div>
    </Transition>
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

/* Subtle Resume-Reading Strip */
.resume-strip {
  padding: 0.65rem clamp(1rem, 3.5vw, 2.5rem) 0;
}

.resume-strip-inner {
  max-width: var(--measure);
  margin-inline: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.9rem;
  padding: 0.55rem 0.85rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  font-size: 0.82rem;
  color: var(--ink-primary);
}

.resume-strip-text {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  min-width: 0;
}

.resume-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.resume-strip-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.resume-jump-btn {
  min-height: 30px;
  padding: 0.2rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background-color: var(--accent);
  color: var(--accent-contrast);
  font-size: 0.78rem;
  font-weight: 600;
  transition: background-color 0.14s var(--ease-out-quart);
}

.resume-jump-btn:hover {
  background-color: var(--accent-hover);
  border-color: var(--accent-hover);
}

.resume-dismiss-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  transition: background-color 0.14s ease, color 0.14s ease;
}

.resume-dismiss-btn:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

/* Subtle Utility Dock (Desktop floating bottom-right; Mobile grounded footer strip) */
.studio-utility-dock {
  position: fixed;
  right: 1.15rem;
  bottom: 1rem;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.utility-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  min-height: 34px;
  padding: 0.3rem 0.68rem;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.76rem;
  font-weight: 500;
  box-shadow: var(--shadow-paper);
  transition: border-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart), background-color 0.14s var(--ease-out-quart);
}

.utility-pill:hover {
  border-color: var(--accent);
  color: var(--accent);
  background-color: var(--bg-elevated);
}

/* Keyboard Shortcuts Dialog */
.shortcuts-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background-color: var(--backdrop-scrim);
  backdrop-filter: blur(4px);
}

.shortcuts-dialog {
  width: 100%;
  max-width: 460px;
  max-height: calc(100dvh - 2rem);
  overflow-y: auto;
  padding: 1.2rem 1.3rem 1.35rem;
  border-radius: var(--surface-plate-radius);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-float);
}

.shortcuts-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--border-subtle);
}

.shortcuts-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.48rem;
}

.shortcuts-icon {
  color: var(--accent);
}

.shortcuts-title {
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.shortcuts-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  transition: background-color 0.14s ease, color 0.14s ease;
}

.shortcuts-close-btn:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.shortcuts-note {
  margin-top: 0.75rem;
  font-size: 0.8rem;
  line-height: 1.55;
  color: var(--ink-muted);
}

.shortcuts-list {
  margin: 0.9rem 0 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.shortcut-row {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr);
  align-items: center;
  gap: 0.75rem;
  padding: 0.48rem 0.6rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-canvas);
  border: 1px solid var(--border-subtle);
}

.shortcut-keys {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.key-sep {
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.shortcut-desc {
  margin: 0;
  font-size: 0.83rem;
  line-height: 1.48;
  color: var(--ink-secondary);
}

.dialog-fade-enter-active,
.dialog-fade-leave-active {
  transition: opacity 0.16s var(--ease-out-quart);
}

.dialog-fade-enter-from,
.dialog-fade-leave-to {
  opacity: 0;
}

@media (max-width: 768px) {
  .studio-utility-dock {
    position: static;
    width: 100%;
    justify-content: center;
    flex-wrap: wrap;
    padding: 0.75rem 1rem 1.25rem;
    border-top: 1px solid var(--border-subtle);
    background-color: var(--bg-canvas);
  }

  .utility-pill {
    min-height: 40px;
    padding: 0.42rem 0.85rem;
    box-shadow: none;
  }

  .resume-jump-btn,
  .resume-dismiss-btn,
  .shortcuts-close-btn {
    min-height: 40px;
    min-width: 40px;
  }

  .shortcut-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.35rem;
  }
}
</style>
