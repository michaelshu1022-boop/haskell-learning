<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import {
  Search,
  ExternalLink,
  Terminal,
  GitBranch,
  Layers,
  Cpu,
  BookOpen,
} from 'lucide-vue-next';

import AppHeader, { type NavSectionId } from './components/AppHeader.vue';
import HeroSection from './components/HeroSection.vue';
import ChapterSidebar from './components/ChapterSidebar.vue';
import ChapterReader from './components/ChapterReader.vue';
import AnimationShowcase from './components/AnimationShowcase.vue';
import FoldLab from './components/labs/FoldLab.vue';
import MonadLab from './components/labs/MonadLab.vue';
import MicroLabs from './components/labs/MicroLabs.vue';
import GhciWorkbench from './components/GhciWorkbench.vue';

import { chapters } from './data/chapters';
import { hackageSignatures, getSignatureById } from './data/hackageSignatures';
import type { HackageSignature } from './types/haskell';
import { useGsap } from './composables/useGsap';

const STORAGE_PROGRESS_KEY = 'haskell_monograph_completed_v1';
const STORAGE_ACTIVE_CHAPTER_KEY = 'haskell_monograph_active_chapter_v1';

const appRoot = ref<HTMLElement | null>(null);
const mainRef = ref<HTMLElement | null>(null);
const activeSection = ref<NavSectionId>('curriculum');

// 14-chapter curriculum state
const activeChapterId = ref<number>(chapters[0]?.id ?? 1);
const completedIds = ref<number[]>([]);

// Interactive labs switcher
type LabTabId = 'fold' | 'monad' | 'micro';
const activeLab = ref<LabTabId>('fold');

// Hackage reference directory filters
const hackageQuery = ref('');
const hackageCategory = ref<'all' | HackageSignature['category']>('all');

// GHCi workbench drawer state
const ghciOpen = ref(false);
const incomingGhci = ref<{ code: string; label?: string; nonce: number } | null>(null);
let ghciNonce = 0;

// Restore local progress safely
onMounted(() => {
  try {
    const rawCompleted = localStorage.getItem(STORAGE_PROGRESS_KEY);
    if (rawCompleted) {
      const parsed = JSON.parse(rawCompleted);
      if (Array.isArray(parsed)) {
        completedIds.value = parsed.filter((n): n is number => typeof n === 'number');
      }
    }
    const rawActive = localStorage.getItem(STORAGE_ACTIVE_CHAPTER_KEY);
    if (rawActive) {
      const id = Number(rawActive);
      if (chapters.some((c) => c.id === id)) {
        activeChapterId.value = id;
      }
    }
  } catch {
    // Ignore storage errors in private browsing contexts
  }
});

const persistCompleted = () => {
  try {
    localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(completedIds.value));
  } catch {
    // Ignore storage quota errors
  }
};

const activeChapter = computed(
  () => chapters.find((c) => c.id === activeChapterId.value) ?? chapters[0]
);

const activeChapterSignatures = computed<HackageSignature[]>(() => {
  const ch = activeChapter.value;
  if (!ch) return [];
  return ch.hackageRefs
    .map((id) => getSignatureById(id))
    .filter((sig): sig is HackageSignature => Boolean(sig));
});

const selectChapter = async (id: number) => {
  activeChapterId.value = id;
  try {
    localStorage.setItem(STORAGE_ACTIVE_CHAPTER_KEY, String(id));
  } catch {
    // Ignore
  }
  await nextTick();
  const el = document.getElementById('curriculum');
  runScrollRefresh(el);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const toggleComplete = (id: number) => {
  if (completedIds.value.includes(id)) {
    completedIds.value = completedIds.value.filter((item) => item !== id);
  } else {
    completedIds.value = [...completedIds.value, id];
  }
  persistCompleted();
};

const scrollToSection = async (section: NavSectionId) => {
  activeSection.value = section;
  await nextTick();
  const target = document.getElementById(section);
  runScrollRefresh(target);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const openLab = async (lab: LabTabId) => {
  activeLab.value = lab;
  await scrollToSection('labs');
};

const handleLoadGhci = (code: string, label?: string) => {
  ghciNonce += 1;
  incomingGhci.value = { code, label, nonce: ghciNonce };
  ghciOpen.value = true;
};

const filteredSignatures = computed(() => {
  const q = hackageQuery.value.trim().toLowerCase();
  return hackageSignatures.filter((sig) => {
    const matchesCat =
      hackageCategory.value === 'all' || sig.category === hackageCategory.value;
    if (!matchesCat) return false;
    if (!q) return true;
    return (
      sig.name.toLowerCase().includes(q) ||
      sig.module.toLowerCase().includes(q) ||
      sig.signature.toLowerCase().includes(q) ||
      sig.summary.toLowerCase().includes(q)
    );
  });
});

const labTabs: { id: LabTabId; title: string; subtitle: string; icon: typeof GitBranch }[] = [
  {
    id: 'fold',
    title: 'Fold 归约实验室',
    subtitle: "foldl vs foldl' vs foldr",
    icon: GitBranch,
  },
  {
    id: 'monad',
    title: 'Functor · Applicative · Monad',
    subtitle: '管道、走钢索、骑士与三定律',
    icon: Layers,
  },
  {
    id: 'micro',
    title: '核心概念微实验',
    subtitle: '柯里化、惰性无限流与 Zipper',
    icon: Cpu,
  },
];

const categoryTabs: { id: 'all' | HackageSignature['category']; label: string }[] = [
  { id: 'all', label: '全部条目' },
  { id: 'typeclass', label: 'Typeclass' },
  { id: 'foldable', label: 'Foldable / 折叠' },
  { id: 'monad', label: 'Monad 生态' },
  { id: 'function', label: '核心函数' },
];

// ScrollTrigger section reveal choreography
const { gsap, ScrollTrigger, refresh } = useGsap(appRoot, ({ gsap: g, conditions }) => {
  if (conditions.reduceMotion) return;

  g.utils.toArray<HTMLElement>('.reveal-section').forEach((sec) => {
    g.from(sec, {
      autoAlpha: 0,
      y: 22,
      duration: 0.7,
      ease: 'power3.out',
      clearProps: 'transform,opacity,visibility',
      scrollTrigger: {
        trigger: sec,
        start: 'top 86%',
        once: true,
      },
    });
  });
});

let isUnmounted = false;
let refreshRafId: number | null = null;
let resizeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let mainResizeObserver: ResizeObserver | null = null;
let lastMainHeight = 0;

const revealSectionNow = (sec: HTMLElement) => {
  ScrollTrigger.getAll().forEach((st) => {
    if (st.trigger === sec) {
      st.animation?.progress(1);
      st.kill(false);
    }
  });
  gsap.set(sec, { clearProps: 'transform,opacity,visibility' });
};

const syncHiddenSectionsInView = (targetEl?: HTMLElement | null) => {
  if (isUnmounted || !appRoot.value || typeof window === 'undefined') return;

  if (targetEl) {
    const revealTarget = targetEl.matches('.reveal-section')
      ? targetEl
      : targetEl.closest<HTMLElement>('.reveal-section');
    if (revealTarget) {
      revealSectionNow(revealTarget);
    }
  }

  const vh = window.innerHeight;
  const docEl = document.documentElement;
  const atBottom = window.scrollY + vh >= docEl.scrollHeight - 8;

  appRoot.value.querySelectorAll<HTMLElement>('.reveal-section').forEach((sec) => {
    const style = window.getComputedStyle(sec);
    const isHidden = style.visibility === 'hidden' || Number.parseFloat(style.opacity) < 0.05;
    if (!isHidden) return;

    const hasActiveReveal = ScrollTrigger.getAll().some(
      (st) => st.trigger === sec && Boolean(st.animation?.isActive())
    );
    if (hasActiveReveal) return;

    const rect = sec.getBoundingClientRect();
    if (rect.top <= vh * 0.88 || (atBottom && rect.top < vh)) {
      revealSectionNow(sec);
    }
  });
};

const runScrollRefresh = (targetEl?: HTMLElement | null) => {
  if (isUnmounted) return;
  refresh();
  syncHiddenSectionsInView(targetEl);
};

const scheduleScrollRefresh = async (targetEl?: HTMLElement | null) => {
  await nextTick();
  if (isUnmounted || typeof window === 'undefined') return;
  if (refreshRafId !== null) {
    window.cancelAnimationFrame(refreshRafId);
  }
  refreshRafId = window.requestAnimationFrame(() => {
    refreshRafId = null;
    runScrollRefresh(targetEl);
  });
};

watch(
  [activeChapterId, activeLab, hackageCategory, hackageQuery],
  () => {
    void scheduleScrollRefresh();
  },
  { flush: 'post' }
);

const handleWindowLoad = () => {
  void scheduleScrollRefresh();
};

// Active section tracking for header highlight
let observer: IntersectionObserver | null = null;

onMounted(() => {
  const sectionIds: NavSectionId[] = ['curriculum', 'labs', 'animations', 'hackage'];
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id as NavSectionId;
          if (sectionIds.includes(id)) {
            activeSection.value = id;
          }
        }
      }
    },
    { rootMargin: '-25% 0px -60% 0px', threshold: 0.01 }
  );

  sectionIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer?.observe(el);
  });

  if (mainRef.value && typeof ResizeObserver !== 'undefined') {
    lastMainHeight = mainRef.value.getBoundingClientRect().height;
    mainResizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      const nextHeight =
        entry?.contentRect.height ?? mainRef.value?.getBoundingClientRect().height ?? 0;
      if (Math.abs(nextHeight - lastMainHeight) < 1) return;
      lastMainHeight = nextHeight;

      if (resizeDebounceTimer !== null) {
        clearTimeout(resizeDebounceTimer);
      }
      resizeDebounceTimer = setTimeout(() => {
        resizeDebounceTimer = null;
        void scheduleScrollRefresh();
      }, 120);
    });
    mainResizeObserver.observe(mainRef.value);
  }

  window.addEventListener('load', handleWindowLoad, { once: true });
  if (document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      void scheduleScrollRefresh();
    });
  }
});

onUnmounted(() => {
  isUnmounted = true;
  observer?.disconnect();
  observer = null;
  mainResizeObserver?.disconnect();
  mainResizeObserver = null;
  if (resizeDebounceTimer !== null) {
    clearTimeout(resizeDebounceTimer);
    resizeDebounceTimer = null;
  }
  if (refreshRafId !== null) {
    window.cancelAnimationFrame(refreshRafId);
    refreshRafId = null;
  }
  window.removeEventListener('load', handleWindowLoad);
});
</script>

<template>
  <div ref="appRoot" class="app-shell">
    <AppHeader
      :active-section="activeSection"
      :completed-count="completedIds.length"
      :total-chapters="chapters.length"
      :ghci-open="ghciOpen"
      @navigate="scrollToSection"
      @toggle-ghci="ghciOpen = !ghciOpen"
    />

    <main ref="mainRef">
      <HeroSection @enter-labs="openLab('fold')" @load-ghci="handleLoadGhci" />

      <!-- 14-Chapter LYAH Curriculum Reader -->
      <section id="curriculum" class="section-block reveal-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="section-eyebrow">
                <BookOpen :size="14" />
                <span>LEARN YOU A HASKELL · 14 CHAPTERS</span>
              </p>
              <h2 class="section-title">四阶段系统课程路径</h2>
            </div>
            <p class="section-lead">
              从纯函数直觉、模式匹配与高阶折叠出发，循序攻克代数数据类型、Functor、Applicative、Monad
              家族与不可变 Zipper。每一段代码都可直接送入 GHCi 验证。
            </p>
          </div>

          <div class="curriculum-layout">
            <ChapterSidebar
              :chapters="chapters"
              :active-chapter-id="activeChapterId"
              :completed-ids="completedIds"
              @select="selectChapter"
            />
            <ChapterReader
              v-if="activeChapter"
              :chapter="activeChapter"
              :all-chapters="chapters"
              :completed="completedIds.includes(activeChapter.id)"
              :signatures="activeChapterSignatures"
              @toggle-complete="toggleComplete"
              @select-chapter="selectChapter"
              @open-lab="openLab"
              @load-ghci="handleLoadGhci"
            />
          </div>
        </div>
      </section>

      <!-- Core Interactive Laboratories -->
      <section id="labs" class="section-block reveal-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="section-eyebrow">INTERACTIVE MATHEMATICAL LABORATORIES</p>
              <h2 class="section-title">重难点可单步交互实验室</h2>
            </div>
            <p class="section-lead">
              告别死记硬背。自由修改输入列表、运算符与上下文容器，单步观察 Thunk 堆空间演化、
              <code>do</code> / <code>&gt;&gt;=</code> 双向脱糖、Hindley-Milner 类型统一与 Zipper 焦点移动。
            </p>
          </div>

          <div class="lab-switcher" role="tablist" aria-label="选择交互实验室">
            <button
              v-for="tab in labTabs"
              :key="tab.id"
              type="button"
              role="tab"
              class="lab-tab"
              :class="{ 'lab-tab--active': activeLab === tab.id }"
              :aria-selected="activeLab === tab.id"
              @click="activeLab = tab.id"
            >
              <component :is="tab.icon" :size="18" class="lab-tab-icon" />
              <span class="lab-tab-copy">
                <strong class="lab-tab-title">{{ tab.title }}</strong>
                <span class="lab-tab-sub mono-num">{{ tab.subtitle }}</span>
              </span>
            </button>
          </div>

          <div class="lab-stage">
            <KeepAlive>
              <FoldLab v-if="activeLab === 'fold'" @load-ghci="handleLoadGhci" />
              <MonadLab v-else-if="activeLab === 'monad'" @load-ghci="handleLoadGhci" />
              <MicroLabs v-else @load-ghci="handleLoadGhci" />
            </KeepAlive>
          </div>
        </div>
      </section>

      <!-- Manim Community Animation Theatre -->
      <div class="reveal-section">
        <AnimationShowcase @load-ghci="handleLoadGhci" />
      </div>

      <!-- Hackage Authoritative Reference Directory -->
      <section id="hackage" class="section-block reveal-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="section-eyebrow">HACKAGE · GHC BASE AUTHORITATIVE INDEX</p>
              <h2 class="section-title">Hackage 权威类型签名速查</h2>
            </div>
            <p class="section-lead">
              全部类型签名与代数定律均核验自官方 GHC <code>base</code> 文档，并标注现代
              <code>Foldable</code> / <code>Semigroup</code> 继承体系与教材列表特化版本的对应关系。
            </p>
          </div>

          <div class="hackage-toolbar">
            <div class="search-field">
              <label for="hackage-search" class="sr-only">搜索类型签名、模块或概念</label>
              <Search :size="16" class="search-icon" />
              <input
                id="hackage-search"
                v-model="hackageQuery"
                type="search"
                placeholder="按函数名、Typeclass、模块或关键字筛选，例如 foldr / Monad / Applicative..."
                class="search-input"
              />
            </div>

            <div class="category-bar" role="tablist" aria-label="按分类筛选">
              <button
                v-for="cat in categoryTabs"
                :key="cat.id"
                type="button"
                role="tab"
                class="cat-btn"
                :class="{ 'cat-btn--active': hackageCategory === cat.id }"
                :aria-selected="hackageCategory === cat.id"
                @click="hackageCategory = cat.id"
              >
                {{ cat.label }}
              </button>
            </div>
          </div>

          <div v-if="filteredSignatures.length === 0" class="hackage-empty">
            <p>未匹配到包含「{{ hackageQuery }}」的类型签名，请尝试清空关键字或切换分类。</p>
            <button
              type="button"
              class="btn-secondary"
              @click="
                hackageQuery = '';
                hackageCategory = 'all';
              "
            >
              重置筛选条件
            </button>
          </div>

          <!-- 2-column editorial reference grid (no 3-equal-column cards) -->
          <div v-else class="hackage-grid">
            <article v-for="sig in filteredSignatures" :key="sig.id" class="hackage-row">
              <div class="hackage-row-head">
                <div>
                  <h3 class="hackage-name mono-num">{{ sig.name }}</h3>
                  <span class="hackage-mod mono-num">{{ sig.module }}</span>
                </div>
                <div class="hackage-row-actions">
                  <button
                    type="button"
                    class="btn-ghost hackage-mini-btn"
                    @click="handleLoadGhci(`:t ${sig.name}`, `Hackage :t ${sig.name}`)"
                  >
                    <Terminal :size="13" />
                    <span>:t 检查</span>
                  </button>
                  <a
                    :href="sig.hackageUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-ghost hackage-mini-btn"
                  >
                    <ExternalLink :size="13" />
                    <span>官方文档</span>
                  </a>
                </div>
              </div>

              <pre class="hackage-sig code-surface"><code>{{ sig.signature }}</code></pre>
              <p class="hackage-summary">{{ sig.summary }}</p>

              <div v-if="sig.laws && sig.laws.length" class="hackage-laws">
                <div v-for="(law, idx) in sig.laws" :key="idx" class="hackage-law-item">
                  <span class="hackage-law-name">{{ law.name }}</span>
                  <code class="hackage-law-eq">{{ law.equation }}</code>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          <span class="footer-mark mono-num">λ</span>
          <div>
            <strong>Haskell 交互式学习专著</strong>
            <p>
              参考《Haskell 趣学指南》(Miran Lipovača) 全 14 章结构、Hackage GHC <code>base</code>
              权威文档与 Manim Community 数学动画引擎构建。
            </p>
          </div>
        </div>
        <div class="footer-links mono-num">
          <a href="https://hackage.haskell.org/package/base" target="_blank" rel="noopener noreferrer">
            Hackage base
          </a>
          <a href="https://play.haskell.org/" target="_blank" rel="noopener noreferrer">
            Haskell Playground
          </a>
          <a href="https://www.manim.community/" target="_blank" rel="noopener noreferrer">
            Manim Community
          </a>
        </div>
      </div>
    </footer>

    <!-- Dockable / Expandable GHCi Live Workbench -->
    <GhciWorkbench v-model:open="ghciOpen" :incoming-code="incomingGhci" />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

main {
  flex: 1;
}

.curriculum-layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: clamp(1.25rem, 2.5vw, 2rem);
  align-items: start;
}

/* Lab switcher (asymmetric 2+1 or flex strip, avoiding generic 3-equal marketing cards) */
.lab-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-subtle);
  margin-bottom: 1.5rem;
}

.lab-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 54px;
  padding: 0.65rem 1.15rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  text-align: left;
  transition: border-color 0.16s, background-color 0.16s, transform 0.12s;
}

.lab-tab:hover {
  border-color: var(--border-strong);
}

.lab-tab--active {
  border-color: var(--accent);
  background-color: var(--accent);
  color: var(--bg-surface);
}

.lab-tab-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.lab-tab--active .lab-tab-icon {
  color: var(--bg-surface);
}

.lab-tab-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.lab-tab-title {
  font-size: 0.92rem;
  font-weight: 600;
}

.lab-tab-sub {
  font-size: 0.74rem;
  opacity: 0.76;
}

.lab-stage {
  min-width: 0;
}

/* Hackage reference directory */
.hackage-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.5rem;
}

.search-field {
  position: relative;
  flex: 1 1 320px;
  max-width: 520px;
}

.search-icon {
  position: absolute;
  left: 0.9rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ink-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  min-height: 44px;
  padding: 0.55rem 0.95rem 0.55rem 2.55rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  font-size: 0.9rem;
  color: var(--ink-primary);
}

.search-input::placeholder {
  color: var(--ink-muted);
}

.category-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.cat-btn {
  min-height: 38px;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.82rem;
  font-weight: 500;
  transition: all 0.16s;
}

.cat-btn:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.cat-btn--active {
  background-color: var(--accent);
  border-color: var(--accent);
  color: var(--bg-surface);
}

.hackage-empty {
  padding: 2.5rem 1.5rem;
  text-align: center;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-lg);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  color: var(--ink-secondary);
}

.hackage-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem 2rem;
}

.hackage-row {
  padding-top: 1.15rem;
  border-top: 1px solid var(--border-strong);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  min-width: 0;
}

.hackage-row-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.hackage-name {
  font-size: 1rem;
  color: var(--ink-primary);
}

.hackage-mod {
  font-size: 0.76rem;
  color: var(--semantic-info);
}

.hackage-row-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.hackage-mini-btn {
  min-height: 32px;
  padding: 0.25rem 0.55rem;
  font-size: 0.76rem;
}

.hackage-sig {
  margin: 0;
  padding: 0.7rem 0.85rem;
  font-size: 0.8rem;
  line-height: 1.55;
  overflow-x: auto;
}

.hackage-summary {
  font-size: 0.88rem;
  color: var(--ink-secondary);
  line-height: 1.65;
}

.hackage-laws {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-left: 0.75rem;
  border-left: 2px solid var(--accent-soft);
}

.hackage-law-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem;
  font-size: 0.78rem;
}

.hackage-law-name {
  color: var(--ink-muted);
  font-weight: 600;
}

.hackage-law-eq {
  color: var(--accent-hover);
  background-color: var(--accent-soft);
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
}

/* Footer */
.site-footer {
  margin-top: 2rem;
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
  padding-block: 2.25rem;
}

.footer-inner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
}

.footer-brand {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  max-width: 60ch;
}

.footer-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  background-color: var(--ink-primary);
  color: var(--bg-canvas);
  font-weight: 600;
  flex-shrink: 0;
  margin-top: 0.1rem;
}

.footer-brand p {
  margin-top: 0.25rem;
  font-size: 0.84rem;
  color: var(--ink-secondary);
}

.footer-links {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  flex-wrap: wrap;
  font-size: 0.8rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 1024px) {
  .curriculum-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 820px) {
  .hackage-grid {
    grid-template-columns: 1fr;
  }

  .lab-tab {
    flex: 1 1 100%;
  }
}
</style>
