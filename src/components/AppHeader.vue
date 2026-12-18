<script setup lang="ts">
import { ref } from 'vue';
import { BookOpen, FlaskConical, Film, Library, Terminal, Menu, X } from 'lucide-vue-next';

export type NavSectionId = 'curriculum' | 'labs' | 'animations' | 'hackage';

const props = defineProps<{
  activeSection: NavSectionId;
  completedCount: number;
  totalChapters: number;
  ghciOpen: boolean;
}>();

const emit = defineEmits<{
  (e: 'navigate', section: NavSectionId): void;
  (e: 'toggle-ghci'): void;
}>();

const mobileMenuOpen = ref(false);

const navItems: { id: NavSectionId; label: string; icon: typeof BookOpen }[] = [
  { id: 'curriculum', label: '课程路径', icon: BookOpen },
  { id: 'labs', label: '交互实验室', icon: FlaskConical },
  { id: 'animations', label: '动画剧场', icon: Film },
  { id: 'hackage', label: 'Hackage 速查', icon: Library },
];

const handleNavClick = (id: NavSectionId) => {
  mobileMenuOpen.value = false;
  emit('navigate', id);
};
</script>

<template>
  <header class="app-header">
    <div class="container header-inner">
      <a href="#hero" class="brand" @click.prevent="handleNavClick('curriculum')">
        <span class="brand-mark" aria-hidden="true">λ</span>
        <span class="brand-text">
          <span class="brand-title">Haskell 交互专著</span>
          <span class="brand-sub">LYAH · GHC base</span>
        </span>
      </a>

      <nav class="desktop-nav" aria-label="主导航">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          class="nav-link"
          :class="{ 'nav-link--active': props.activeSection === item.id }"
          @click="handleNavClick(item.id)"
        >
          <component :is="item.icon" :size="15" :stroke-width="1.8" />
          <span>{{ item.label }}</span>
        </button>
      </nav>

      <div class="header-actions">
        <div
          class="progress-chip mono-num"
          :title="`已掌握 ${props.completedCount} / ${props.totalChapters} 章`"
        >
          <span class="progress-dot" aria-hidden="true" />
          <span>{{ props.completedCount }}/{{ props.totalChapters }} 章</span>
        </div>

        <button
          type="button"
          class="ghci-toggle"
          :class="{ 'ghci-toggle--active': props.ghciOpen }"
          :aria-expanded="props.ghciOpen"
          @click="emit('toggle-ghci')"
        >
          <Terminal :size="15" :stroke-width="1.9" />
          <span>GHCi 工作台</span>
        </button>

        <button
          type="button"
          class="mobile-menu-btn"
          :aria-expanded="mobileMenuOpen"
          aria-label="展开导航菜单"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          <X v-if="mobileMenuOpen" :size="20" />
          <Menu v-else :size="20" />
        </button>
      </div>
    </div>

    <div v-if="mobileMenuOpen" class="mobile-nav-drawer">
      <div class="container mobile-nav-list">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          class="mobile-nav-item"
          :class="{ 'mobile-nav-item--active': props.activeSection === item.id }"
          @click="handleNavClick(item.id)"
        >
          <component :is="item.icon" :size="17" />
          <span>{{ item.label }}</span>
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 40;
  height: var(--header-height);
  background-color: rgba(247, 245, 240, 0.9);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
}

.header-inner {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.72rem;
  color: var(--ink-primary);
  text-decoration: none;
  flex-shrink: 0;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background-color: var(--accent);
  color: var(--bg-surface);
  font-family: var(--font-mono);
  font-size: 1.15rem;
  font-weight: 600;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-title {
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--ink-primary);
}

.brand-sub {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--ink-muted);
}

.desktop-nav {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  min-height: 38px;
  padding: 0.45rem 0.85rem;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.88rem;
  font-weight: 500;
  transition: background-color 0.16s var(--ease-out-quart), color 0.16s var(--ease-out-quart),
    border-color 0.16s var(--ease-out-quart);
}

.nav-link:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.nav-link--active {
  background-color: var(--accent-soft);
  border-color: rgba(30, 90, 80, 0.2);
  color: var(--accent);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.progress-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.78rem;
  color: var(--ink-secondary);
}

.progress-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--semantic-ok);
}

.ghci-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 38px;
  padding: 0.45rem 0.92rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.85rem;
  font-weight: 600;
  transition: background-color 0.16s var(--ease-out-quart), border-color 0.16s var(--ease-out-quart),
    color 0.16s var(--ease-out-quart);
}

.ghci-toggle:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.ghci-toggle--active {
  background-color: var(--bg-code);
  border-color: var(--bg-code);
  color: var(--ink-code);
}

.ghci-toggle--active:hover {
  color: var(--bg-surface);
  border-color: var(--accent);
}

.mobile-menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
}

.mobile-nav-drawer {
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  border-bottom: 1px solid var(--border-strong);
  padding-block: 0.75rem;
}

.mobile-nav-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.mobile-nav-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 44px;
  padding: 0.6rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.9rem;
  font-weight: 500;
}

.mobile-nav-item--active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

@media (max-width: 960px) {
  .desktop-nav,
  .progress-chip {
    display: none;
  }

  .mobile-menu-btn {
    display: inline-flex;
  }
}

@media (max-width: 480px) {
  .brand-sub {
    display: none;
  }

  .ghci-toggle span {
    display: none;
  }

  .ghci-toggle {
    min-width: 44px;
    min-height: 44px;
    justify-content: center;
    padding: 0.5rem;
  }
}
</style>
