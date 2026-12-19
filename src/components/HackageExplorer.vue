<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import {
  Search,
  Library,
  ExternalLink,
  Code2,
  Scale,
  Database,
  Package,
  ChevronDown,
  X,
} from 'lucide-vue-next';
import { hackageSignatures } from '../data/hackageSignatures';
import type { HackageSignature } from '../types/haskell';

interface IndexedCoreSignature {
  pkg: string;
  module: string;
  kind: string;
  name: string;
  signature: string;
  doc: string;
  hackageUrl: string;
}

interface IndexedPackage {
  name: string;
  version: string;
  synopsis: string;
  category: string;
  license: string;
  revdeps: number;
  hackageUrl: string;
}

interface IndexStats {
  totalPackages: number;
  coreLibraries: number;
  coreSignatures: number;
  generatedAt?: string;
}

const props = defineProps<{
  initialQuery?: string | null;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const PAGE_LIMIT = 60;

type ExplorerLens = 'all' | 'curated' | 'api' | 'packages';

const activeLens = ref<ExplorerLens>('all');
const searchQuery = ref('');
const selectedCategory = ref<string>('all');
const selectedCorePkg = ref<string>('all');
const expandedLawIds = ref<Record<string, boolean>>({});
const visibleLimit = ref(PAGE_LIMIT);

watch(
  () => props.initialQuery,
  (query) => {
    const trimmed = query?.trim();
    if (!trimmed) return;
    searchQuery.value = trimmed;
    activeLens.value = 'all';
    selectedCategory.value = 'all';
    selectedCorePkg.value = 'all';
    visibleLimit.value = PAGE_LIMIT;
  },
  { immediate: true },
);

// Live index fetch state (graceful silent fallback)
const indexLoaded = ref(false);
const indexLoading = ref(true);
const indexStats = ref<IndexStats | null>(null);
const coreSignatures = ref<IndexedCoreSignature[]>([]);
const hackagePackages = ref<IndexedPackage[]>([]);
const corePackageNames = ref<string[]>([]);

const normalizeExternalIndex = (raw: unknown) => {
  if (!raw) return false;

  const sigs: IndexedCoreSignature[] = [];
  const pkgs: IndexedPackage[] = [];
  const pkgSet = new Set<string>();

  if (Array.isArray(raw)) {
    for (const entry of raw as Record<string, unknown>[]) {
      if (!entry || typeof entry !== 'object') continue;
      const name = String(entry.packageName ?? entry.name ?? entry.n ?? '').trim();
      if (!name) continue;
      const sig = typeof entry.signature === 'string' ? entry.signature : typeof entry.t === 'string' ? entry.t : '';
      const mod = typeof entry.module === 'string' ? entry.module : typeof entry.m === 'string' ? entry.m : '';
      const syn = typeof entry.synopsis === 'string' ? entry.synopsis : typeof entry.s === 'string' ? entry.s : '';
      if (sig || mod) {
        const pkgName = String(entry.package ?? entry.p ?? 'base');
        pkgSet.add(pkgName);
        sigs.push({
          pkg: pkgName,
          module: mod || pkgName,
          kind: String(entry.kind ?? entry.k ?? 'function'),
          name,
          signature: sig,
          doc: syn || String(entry.d ?? ''),
          hackageUrl: `https://hackage.haskell.org/package/${encodeURIComponent(pkgName)}/docs/${encodeURIComponent(mod.replace(/\./g, '-'))}.html`,
        });
      } else {
        pkgs.push({
          name,
          version: String(entry.version ?? entry.v ?? ''),
          synopsis: syn,
          category: String(entry.category ?? entry.c ?? 'Uncategorized'),
          license: String(entry.license ?? entry.l ?? ''),
          revdeps: Number(entry.revdeps ?? entry.r ?? 0),
          hackageUrl: `https://hackage.haskell.org/package/${encodeURIComponent(name)}`,
        });
      }
    }
  } else if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const rawSigs = Array.isArray(obj.signatures)
      ? (obj.signatures as Record<string, unknown>[])
      : Array.isArray(obj.items)
        ? (obj.items as Record<string, unknown>[])
        : [];
    const rawPkgs = Array.isArray(obj.packages) ? (obj.packages as Record<string, unknown>[]) : [];

    for (const item of rawSigs) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.n ?? item.name ?? '').trim();
      if (!name) continue;
      const kind = String(item.k ?? item.kind ?? 'function');
      if (kind === 'module') continue; // skip bare module headers to keep API search crisp
      const pkg = String(item.p ?? item.package ?? 'base');
      const mod = String(item.m ?? item.module ?? '');
      const sig = String(item.t ?? item.signature ?? '');
      const doc = String(item.d ?? item.doc ?? item.synopsis ?? '')
        .replace(/^\|\s*/, '')
        .trim();
      pkgSet.add(pkg);
      sigs.push({
        pkg,
        module: mod,
        kind,
        name,
        signature: sig,
        doc,
        hackageUrl: mod
          ? `https://hackage.haskell.org/package/${encodeURIComponent(pkg)}/docs/${encodeURIComponent(mod.replace(/\./g, '-'))}.html`
          : `https://hackage.haskell.org/package/${encodeURIComponent(pkg)}`,
      });
    }

    for (const item of rawPkgs) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.n ?? item.name ?? item.packageName ?? '').trim();
      if (!name) continue;
      pkgs.push({
        name,
        version: String(item.v ?? item.version ?? ''),
        synopsis: String(item.s ?? item.synopsis ?? ''),
        category: String(item.c ?? item.category ?? 'Uncategorized'),
        license: String(item.l ?? item.license ?? ''),
        revdeps: Number(item.r ?? item.revdeps ?? 0),
        hackageUrl: `https://hackage.haskell.org/package/${encodeURIComponent(name)}`,
      });
    }

    const stats = obj.stats as Record<string, unknown> | undefined;
    indexStats.value = {
      totalPackages: Number(stats?.hackage_packages_total ?? pkgs.length),
      coreLibraries: Number(stats?.core_libraries ?? pkgSet.size),
      coreSignatures: Number(stats?.core_entries_total ?? sigs.length),
      generatedAt: typeof stats?.generated_at === 'string' ? stats.generated_at : undefined,
    };
  }

  if (sigs.length === 0 && pkgs.length === 0) return false;

  coreSignatures.value = sigs;
  hackagePackages.value = pkgs;
  corePackageNames.value = Array.from(pkgSet).sort();
  if (!indexStats.value) {
    indexStats.value = {
      totalPackages: pkgs.length,
      coreLibraries: pkgSet.size,
      coreSignatures: sigs.length,
    };
  }
  return true;
};

onMounted(async () => {
  try {
    const res = await fetch('/data/hackage-index.json');
    if (res.ok) {
      const json: unknown = await res.json();
      indexLoaded.value = normalizeExternalIndex(json);
    }
  } catch {
    // Graceful silent fallback to built-in curated GHC base signatures
    indexLoaded.value = false;
  } finally {
    indexLoading.value = false;
  }
});

const normalizedQuery = computed(() => searchQuery.value.trim().toLowerCase());

const filteredCurated = computed<HackageSignature[]>(() => {
  const q = normalizedQuery.value;
  return hackageSignatures.filter((sig) => {
    if (selectedCategory.value !== 'all' && sig.category !== selectedCategory.value) {
      return false;
    }
    if (!q) return true;
    return (
      sig.name.toLowerCase().includes(q) ||
      sig.module.toLowerCase().includes(q) ||
      sig.signature.toLowerCase().includes(q) ||
      sig.summary.toLowerCase().includes(q)
    );
  });
});

const filteredCoreSigsAll = computed<IndexedCoreSignature[]>(() => {
  const q = normalizedQuery.value;
  const pkg = selectedCorePkg.value;
  const list = coreSignatures.value;
  if (!q && pkg === 'all') return list;
  return list.filter((item) => {
    if (pkg !== 'all' && item.pkg !== pkg) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.module.toLowerCase().includes(q) ||
      item.signature.toLowerCase().includes(q) ||
      item.doc.toLowerCase().includes(q)
    );
  });
});

const visibleCoreSigs = computed(() =>
  filteredCoreSigsAll.value.slice(0, visibleLimit.value),
);

const filteredPackagesAll = computed<IndexedPackage[]>(() => {
  const q = normalizedQuery.value;
  const list = hackagePackages.value;
  if (!q) return list;
  return list.filter(
    (pkg) =>
      pkg.name.toLowerCase().includes(q) ||
      pkg.synopsis.toLowerCase().includes(q) ||
      pkg.category.toLowerCase().includes(q),
  );
});

const visiblePackages = computed(() =>
  filteredPackagesAll.value.slice(0, visibleLimit.value),
);

const UNIFIED_PREVIEW_LIMIT = 18;
const unifiedCorePreview = computed(() =>
  filteredCoreSigsAll.value.slice(0, UNIFIED_PREVIEW_LIMIT),
);
const unifiedPackagesPreview = computed(() =>
  filteredPackagesAll.value.slice(0, UNIFIED_PREVIEW_LIMIT),
);
const unifiedTotalMatches = computed(
  () =>
    filteredCurated.value.length +
    filteredCoreSigsAll.value.length +
    filteredPackagesAll.value.length,
);

const curatedTabCount = computed(() =>
  normalizedQuery.value ? filteredCurated.value.length : hackageSignatures.length,
);
const apiTabCount = computed(() =>
  normalizedQuery.value ? filteredCoreSigsAll.value.length : coreSignatures.value.length,
);
const packagesTabCount = computed(() =>
  normalizedQuery.value ? filteredPackagesAll.value.length : hackagePackages.value.length,
);

const switchLens = (lens: ExplorerLens) => {
  activeLens.value = lens;
  visibleLimit.value = PAGE_LIMIT;
};

const loadMore = () => {
  visibleLimit.value += PAGE_LIMIT;
};

const toggleLaws = (id: string) => {
  expandedLawIds.value = {
    ...expandedLawIds.value,
    [id]: !expandedLawIds.value[id],
  };
};

const verifyTypeInGhci = (name: string) => {
  const clean = name.split('/')[0]?.trim().split(' ')[0]?.trim() ?? name;
  emit('load-ghci', `:t ${clean}`, `Hackage :t · ${clean}`);
};

const verifyInfoInGhci = (name: string) => {
  const clean = name.split('/')[0]?.trim().split(' ')[0]?.trim() ?? name;
  emit('load-ghci', `:info ${clean}`, `Hackage :info · ${clean}`);
};

const resetFilters = () => {
  searchQuery.value = '';
  selectedCategory.value = 'all';
  selectedCorePkg.value = 'all';
  visibleLimit.value = PAGE_LIMIT;
};

const openGhciForQuery = (cmd: ':t' | ':info') => {
  const raw = searchQuery.value.trim();
  const target = raw ? raw.split(/\s+/)[0] || 'foldr' : 'foldr';
  emit('load-ghci', `${cmd} ${target}`, `GHCi ${cmd} · ${target}`);
};

const CURATED_CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: '全部类别' },
  { id: 'typeclass', label: 'Typeclass' },
  { id: 'foldable', label: 'Fold / Scan' },
  { id: 'monad', label: 'Monad' },
  { id: 'function', label: '高阶函数' },
];
</script>

<template>
  <div class="hackage-page">
    <header class="hackage-header">
      <div class="header-top">
        <div class="header-intro">
          <span class="hackage-kicker">
            <Library :size="13" />
            <span>标准库与包索引</span>
          </span>
          <h1 class="hackage-title">Hackage 速查</h1>
          <p class="hackage-lead">
            按函数名、类型签名或包名检索 GHC <code>base</code> 与 Hackage 常用接口，并一键送入 GHCi 查看类型或试跑。
          </p>
        </div>

        <!-- Clean Index Status Pill -->
        <div class="index-status-pill mono-num" :class="{ 'is-full': indexLoaded }">
          <Database :size="13" class="status-icon" />
          <span v-if="indexLoading">正在加载本地 Hackage 索引...</span>
          <span v-else-if="indexLoaded && indexStats">
            已载入本地索引 · {{ indexStats.totalPackages.toLocaleString() }} 个包 /
            {{ indexStats.coreSignatures.toLocaleString() }} 条核心 API
          </span>
          <span v-else>内置精选 GHC base 索引（{{ hackageSignatures.length }} 条常用签名）</span>
        </div>
      </div>

      <!-- Lens Switcher & Search Bar -->
      <div class="controls-bar">
        <div class="lens-tabs" role="tablist" aria-label="检索维度">
          <button
            type="button"
            role="tab"
            class="lens-tab"
            :class="{ 'is-active': activeLens === 'all' }"
            :aria-selected="activeLens === 'all'"
            @click="switchLens('all')"
          >
            <span>全部</span>
            <span v-if="normalizedQuery" class="lens-count mono-num">
              {{ unifiedTotalMatches.toLocaleString() }}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            class="lens-tab"
            :class="{ 'is-active': activeLens === 'curated' }"
            :aria-selected="activeLens === 'curated'"
            @click="switchLens('curated')"
          >
            <span>精选 base 与定律</span>
            <span class="lens-count mono-num">{{ curatedTabCount.toLocaleString() }}</span>
          </button>

          <button
            v-if="indexLoaded && coreSignatures.length > 0"
            type="button"
            role="tab"
            class="lens-tab"
            :class="{ 'is-active': activeLens === 'api' }"
            :aria-selected="activeLens === 'api'"
            @click="switchLens('api')"
          >
            <span>核心库 API</span>
            <span class="lens-count mono-num">{{ apiTabCount.toLocaleString() }}</span>
          </button>

          <button
            v-if="indexLoaded && hackagePackages.length > 0"
            type="button"
            role="tab"
            class="lens-tab"
            :class="{ 'is-active': activeLens === 'packages' }"
            :aria-selected="activeLens === 'packages'"
            @click="switchLens('packages')"
          >
            <span>Hackage 常用包</span>
            <span class="lens-count mono-num">{{ packagesTabCount.toLocaleString() }}</span>
          </button>
        </div>

        <div class="search-row">
          <label class="search-field">
            <Search :size="15" class="search-icon" />
            <input
              v-model="searchQuery"
              type="search"
              class="search-input"
              aria-label="搜索函数、类型类或包名"
              placeholder="搜索函数、类型类或包名，例如 foldr、Monad、Data.Map"
              @input="visibleLimit = PAGE_LIMIT"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="search-clear"
              aria-label="清空搜索"
              @click="searchQuery = ''"
            >
              <X :size="14" />
            </button>
          </label>

          <!-- Sub-filter for Curated / All-idle -->
          <div v-if="activeLens === 'curated' || (activeLens === 'all' && !normalizedQuery)" class="sub-filters">
            <button
              v-for="cat in CURATED_CATEGORIES"
              :key="cat.id"
              type="button"
              class="sub-pill"
              :class="{ 'is-active': selectedCategory === cat.id }"
              @click="selectedCategory = cat.id"
            >
              {{ cat.label }}
            </button>
          </div>

          <!-- Package filter for Core API -->
          <label v-if="activeLens === 'api'" class="pkg-select-wrap">
            <span class="sr-only">按核心库筛选</span>
            <select v-model="selectedCorePkg" class="pkg-select mono-num" @change="visibleLimit = PAGE_LIMIT">
              <option value="all">全部核心库 ({{ corePackageNames.length }})</option>
              <option v-for="pkg in corePackageNames" :key="pkg" :value="pkg">
                {{ pkg }}
              </option>
            </select>
          </label>
        </div>
      </div>
    </header>

    <!-- LENS 0: Unified Cross-Lens View (Default) -->
    <section v-if="activeLens === 'all'" class="results-section">
      <!-- When actively searching: surface matches across all 3 buckets automatically -->
      <template v-if="normalizedQuery">
        <div class="results-meta mono-num">
          共找到 {{ unifiedTotalMatches.toLocaleString() }} 条结果（精选 {{ filteredCurated.length }} · 核心库 API {{ filteredCoreSigsAll.length.toLocaleString() }} · Hackage 包 {{ filteredPackagesAll.length.toLocaleString() }}）
        </div>

        <div v-if="unifiedTotalMatches === 0" class="empty-state">
          <p class="empty-title">未找到与「{{ searchQuery }}」匹配的接口或包。</p>
          <p class="empty-tips">
            可以尝试缩短关键词（例如只输入函数名或模块名）、清空当前筛选条件，或直接在 GHCi 中运行 <code>:t</code> / <code>:info</code> 查询。
          </p>
          <div class="empty-actions">
            <button type="button" class="btn-secondary sig-btn" @click="resetFilters">
              清空筛选条件
            </button>
            <button type="button" class="btn-ghost sig-btn mono-num" @click="openGhciForQuery(':t')">
              <Code2 :size="13" />
              <span>在 GHCi 中查看 :t</span>
            </button>
            <button type="button" class="btn-ghost sig-btn mono-num" @click="openGhciForQuery(':info')">
              <span>在 GHCi 中查看 :info</span>
            </button>
          </div>
        </div>

        <!-- Group 1: Curated matches -->
        <div v-if="filteredCurated.length > 0" class="unified-group">
          <div class="unified-group-head">
            <h2 class="unified-group-title">精选 base 与定律</h2>
            <span class="unified-group-count mono-num">{{ filteredCurated.length }} 条</span>
          </div>
          <div class="signature-list">
            <article v-for="sig in filteredCurated" :key="sig.id" class="sig-row">
              <div class="sig-row-head">
                <div class="sig-ident">
                  <h3 class="sig-name mono-num">{{ sig.name }}</h3>
                  <span class="sig-module mono-num">{{ sig.module }}</span>
                </div>
                <div class="sig-actions">
                  <button
                    type="button"
                    class="btn-secondary sig-btn mono-num"
                    @click="verifyTypeInGhci(sig.name)"
                  >
                    <Code2 :size="13" />
                    <span>:t 验证</span>
                  </button>
                  <button
                    v-if="sig.category === 'typeclass' || sig.category === 'monad'"
                    type="button"
                    class="btn-ghost sig-btn mono-num"
                    @click="verifyInfoInGhci(sig.name)"
                  >
                    <span>:info</span>
                  </button>
                  <a
                    :href="sig.hackageUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-ghost sig-btn"
                  >
                    <span>Hackage</span>
                    <ExternalLink :size="12" />
                  </a>
                </div>
              </div>
              <pre class="sig-code"><code>{{ sig.signature }}</code></pre>
              <p class="sig-summary">{{ sig.summary }}</p>
              <div v-if="sig.laws && sig.laws.length > 0" class="laws-block">
                <button
                  type="button"
                  class="laws-toggle"
                  :aria-expanded="Boolean(expandedLawIds[sig.id])"
                  @click="toggleLaws(sig.id)"
                >
                  <span class="laws-toggle-left">
                    <Scale :size="13" />
                    <span>代数定律（{{ sig.laws.length }} 条）</span>
                  </span>
                  <ChevronDown
                    :size="14"
                    class="laws-chevron"
                    :class="{ 'is-open': expandedLawIds[sig.id] }"
                  />
                </button>
                <ul v-if="expandedLawIds[sig.id]" class="laws-list">
                  <li v-for="(law, lIdx) in sig.laws" :key="lIdx" class="law-item">
                    <span class="law-name">{{ law.name }}</span>
                    <code class="law-eq">{{ law.equation }}</code>
                    <span class="law-explain">{{ law.explanation }}</span>
                  </li>
                </ul>
              </div>
            </article>
          </div>
        </div>

        <!-- Group 2: Core Library API matches -->
        <div v-if="unifiedCorePreview.length > 0" class="unified-group">
          <div class="unified-group-head">
            <h2 class="unified-group-title">核心库 API 签名</h2>
            <div class="unified-group-right">
              <span class="unified-group-count mono-num">
                显示 {{ unifiedCorePreview.length }} / {{ filteredCoreSigsAll.length.toLocaleString() }} 条
              </span>
              <button
                v-if="filteredCoreSigsAll.length > unifiedCorePreview.length"
                type="button"
                class="btn-ghost sig-btn mono-num"
                @click="switchLens('api')"
              >
                查看全部 {{ filteredCoreSigsAll.length.toLocaleString() }} 条 →
              </button>
            </div>
          </div>
          <div class="api-list">
            <article
              v-for="(item, idx) in unifiedCorePreview"
              :key="`all-api-${item.pkg}-${item.module}-${item.name}-${idx}`"
              class="api-row"
            >
              <div class="api-row-top">
                <div class="api-ident">
                  <span class="api-kind mono-num">{{ item.kind }}</span>
                  <strong class="api-name mono-num">{{ item.name }}</strong>
                  <span class="api-pkg-mod mono-num">{{ item.pkg }} · {{ item.module }}</span>
                </div>
                <div class="sig-actions">
                  <button
                    v-if="item.kind === 'function' || item.kind === 'constructor'"
                    type="button"
                    class="btn-ghost sig-btn mono-num"
                    @click="verifyTypeInGhci(item.name)"
                  >
                    <Code2 :size="12" />
                    <span>:t</span>
                  </button>
                  <a
                    :href="item.hackageUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-ghost sig-btn"
                  >
                    <span>文档</span>
                    <ExternalLink :size="12" />
                  </a>
                </div>
              </div>
              <pre v-if="item.signature" class="api-sig"><code>{{ item.signature }}</code></pre>
              <p v-if="item.doc" class="api-doc">{{ item.doc }}</p>
            </article>
          </div>
        </div>

        <!-- Group 3: Hackage Packages matches -->
        <div v-if="unifiedPackagesPreview.length > 0" class="unified-group">
          <div class="unified-group-head">
            <h2 class="unified-group-title">Hackage 常用包</h2>
            <div class="unified-group-right">
              <span class="unified-group-count mono-num">
                显示 {{ unifiedPackagesPreview.length }} / {{ filteredPackagesAll.length.toLocaleString() }} 个
              </span>
              <button
                v-if="filteredPackagesAll.length > unifiedPackagesPreview.length"
                type="button"
                class="btn-ghost sig-btn mono-num"
                @click="switchLens('packages')"
              >
                查看全部 {{ filteredPackagesAll.length.toLocaleString() }} 个 →
              </button>
            </div>
          </div>
          <div class="pkg-grid">
            <article
              v-for="pkg in unifiedPackagesPreview"
              :key="`all-pkg-${pkg.name}`"
              class="pkg-row"
            >
              <div class="pkg-row-head">
                <div class="pkg-name-wrap">
                  <Package :size="14" class="pkg-icon" />
                  <h3 class="pkg-name mono-num">{{ pkg.name }}</h3>
                  <span v-if="pkg.version" class="pkg-ver mono-num">v{{ pkg.version }}</span>
                </div>
                <a
                  :href="pkg.hackageUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-ghost sig-btn"
                >
                  <span>Hackage</span>
                  <ExternalLink :size="12" />
                </a>
              </div>
              <p class="pkg-synopsis">{{ pkg.synopsis || '暂无简介' }}</p>
              <div class="pkg-meta mono-num">
                <span>{{ pkg.category }}</span>
                <span v-if="pkg.license">· {{ pkg.license }}</span>
                <span v-if="pkg.revdeps > 0">· 反向依赖 {{ pkg.revdeps.toLocaleString() }}</span>
              </div>
            </article>
          </div>
        </div>
      </template>

      <!-- Idle default browse state (no search query): curated base signatures + clear cross-search cue -->
      <template v-else>
        <div class="results-meta mono-num">
          当前显示 {{ filteredCurated.length }} 条精选 base 签名；输入关键词可同时检索核心库 API 与 Hackage 包
        </div>
        <div class="signature-list">
          <article v-for="sig in filteredCurated" :key="`idle-${sig.id}`" class="sig-row">
            <div class="sig-row-head">
              <div class="sig-ident">
                <h2 class="sig-name mono-num">{{ sig.name }}</h2>
                <span class="sig-module mono-num">{{ sig.module }}</span>
              </div>
              <div class="sig-actions">
                <button
                  type="button"
                  class="btn-secondary sig-btn mono-num"
                  @click="verifyTypeInGhci(sig.name)"
                >
                  <Code2 :size="13" />
                  <span>:t 验证</span>
                </button>
                <button
                  v-if="sig.category === 'typeclass' || sig.category === 'monad'"
                  type="button"
                  class="btn-ghost sig-btn mono-num"
                  @click="verifyInfoInGhci(sig.name)"
                >
                  <span>:info</span>
                </button>
                <a
                  :href="sig.hackageUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-ghost sig-btn"
                >
                  <span>Hackage</span>
                  <ExternalLink :size="12" />
                </a>
              </div>
            </div>
            <pre class="sig-code"><code>{{ sig.signature }}</code></pre>
            <p class="sig-summary">{{ sig.summary }}</p>
            <div v-if="sig.laws && sig.laws.length > 0" class="laws-block">
              <button
                type="button"
                class="laws-toggle"
                :aria-expanded="Boolean(expandedLawIds[sig.id])"
                @click="toggleLaws(sig.id)"
              >
                <span class="laws-toggle-left">
                  <Scale :size="13" />
                  <span>代数定律（{{ sig.laws.length }} 条）</span>
                </span>
                <ChevronDown
                  :size="14"
                  class="laws-chevron"
                  :class="{ 'is-open': expandedLawIds[sig.id] }"
                />
              </button>
              <ul v-if="expandedLawIds[sig.id]" class="laws-list">
                <li v-for="(law, lIdx) in sig.laws" :key="lIdx" class="law-item">
                  <span class="law-name">{{ law.name }}</span>
                  <code class="law-eq">{{ law.equation }}</code>
                  <span class="law-explain">{{ law.explanation }}</span>
                </li>
              </ul>
            </div>
          </article>
        </div>
      </template>
    </section>

    <!-- LENS 1: Curated GHC base Signatures + Algebraic Laws -->
    <section v-else-if="activeLens === 'curated'" class="results-section">
      <div class="results-meta mono-num">
        显示 {{ filteredCurated.length }} / {{ hackageSignatures.length }} 条精选签名
      </div>

      <div v-if="filteredCurated.length === 0" class="empty-state">
        <p class="empty-title">
          {{ searchQuery ? `未在当前精选分类中找到「${searchQuery}」。` : '当前分类下暂无可显示的签名。' }}
        </p>
        <p class="empty-tips">
          可以切回「全部类别」、缩短关键词，或在 GHCi 中用 <code>:t</code> / <code>:info</code> 直接验证。
        </p>
        <div class="empty-actions">
          <button
            v-if="selectedCategory !== 'all'"
            type="button"
            class="btn-secondary sig-btn"
            @click="selectedCategory = 'all'"
          >
            查看全部类别
          </button>
          <button
            v-if="searchQuery"
            type="button"
            class="btn-secondary sig-btn"
            @click="resetFilters"
          >
            清空筛选条件
          </button>
          <button
            v-if="searchQuery"
            type="button"
            class="btn-ghost sig-btn mono-num"
            @click="openGhciForQuery(':t')"
          >
            <Code2 :size="13" />
            <span>在 GHCi 中查看 :t</span>
          </button>
        </div>
        <div v-if="filteredCoreSigsAll.length > 0 || filteredPackagesAll.length > 0" class="cross-lens-hints">
          <span>在其他维度找到匹配：</span>
          <button
            v-if="filteredCoreSigsAll.length > 0"
            type="button"
            class="btn-secondary sig-btn mono-num"
            @click="switchLens('api')"
          >
            核心库 API ({{ filteredCoreSigsAll.length.toLocaleString() }})
          </button>
          <button
            v-if="filteredPackagesAll.length > 0"
            type="button"
            class="btn-secondary sig-btn mono-num"
            @click="switchLens('packages')"
          >
            Hackage 常用包 ({{ filteredPackagesAll.length.toLocaleString() }})
          </button>
        </div>
      </div>

      <div class="signature-list">
        <article
          v-for="sig in filteredCurated"
          :key="sig.id"
          class="sig-row"
        >
          <div class="sig-row-head">
            <div class="sig-ident">
              <h2 class="sig-name mono-num">{{ sig.name }}</h2>
              <span class="sig-module mono-num">{{ sig.module }}</span>
            </div>

            <div class="sig-actions">
              <button
                type="button"
                class="btn-secondary sig-btn mono-num"
                @click="verifyTypeInGhci(sig.name)"
              >
                <Code2 :size="13" />
                <span>:t 验证</span>
              </button>
              <button
                v-if="sig.category === 'typeclass' || sig.category === 'monad'"
                type="button"
                class="btn-ghost sig-btn mono-num"
                @click="verifyInfoInGhci(sig.name)"
              >
                <span>:info</span>
              </button>
              <a
                :href="sig.hackageUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-ghost sig-btn"
              >
                <span>Hackage</span>
                <ExternalLink :size="12" />
              </a>
            </div>
          </div>

          <pre class="sig-code"><code>{{ sig.signature }}</code></pre>
          <p class="sig-summary">{{ sig.summary }}</p>

          <!-- Optional Algebraic Laws Accordion -->
          <div v-if="sig.laws && sig.laws.length > 0" class="laws-block">
            <button
              type="button"
              class="laws-toggle"
              :aria-expanded="Boolean(expandedLawIds[sig.id])"
              @click="toggleLaws(sig.id)"
            >
              <span class="laws-toggle-left">
                <Scale :size="13" />
                <span>代数定律（{{ sig.laws.length }} 条）</span>
              </span>
              <ChevronDown
                :size="14"
                class="laws-chevron"
                :class="{ 'is-open': expandedLawIds[sig.id] }"
              />
            </button>

            <ul v-if="expandedLawIds[sig.id]" class="laws-list">
              <li v-for="(law, lIdx) in sig.laws" :key="lIdx" class="law-item">
                <span class="law-name">{{ law.name }}</span>
                <code class="law-eq">{{ law.equation }}</code>
                <span class="law-explain">{{ law.explanation }}</span>
              </li>
            </ul>
          </div>
        </article>
      </div>
    </section>

    <!-- LENS 2: 20 Core Libraries API Index (Paginated 60 at a time for 60fps) -->
    <section v-else-if="activeLens === 'api'" class="results-section">
      <div class="results-meta mono-num">
        匹配 {{ filteredCoreSigsAll.length.toLocaleString() }} 条核心 API 签名（当前渲染前
        {{ visibleCoreSigs.length }} 条）
      </div>

      <div v-if="visibleCoreSigs.length === 0" class="empty-state">
        <p class="empty-title">
          {{ searchQuery ? `核心库 API 中未找到匹配「${searchQuery}」的条目。` : '当前核心库筛选下暂无条目。' }}
        </p>
        <p class="empty-tips">
          可以尝试切换为「全部核心库」、使用更短的函数或模块关键词，或直接在 GHCi 中执行 <code>:t</code> / <code>:info</code>。
        </p>
        <div class="empty-actions">
          <button
            v-if="selectedCorePkg !== 'all'"
            type="button"
            class="btn-secondary sig-btn"
            @click="selectedCorePkg = 'all'"
          >
            显示全部核心库
          </button>
          <button
            v-if="searchQuery || selectedCorePkg !== 'all'"
            type="button"
            class="btn-secondary sig-btn"
            @click="resetFilters"
          >
            清空筛选条件
          </button>
          <button
            v-if="searchQuery"
            type="button"
            class="btn-ghost sig-btn mono-num"
            @click="openGhciForQuery(':t')"
          >
            <Code2 :size="13" />
            <span>在 GHCi 中查看 :t</span>
          </button>
        </div>
      </div>

      <div class="api-list">
        <article
          v-for="(item, idx) in visibleCoreSigs"
          :key="`${item.pkg}-${item.module}-${item.name}-${idx}`"
          class="api-row"
        >
          <div class="api-row-top">
            <div class="api-ident">
              <span class="api-kind mono-num">{{ item.kind }}</span>
              <strong class="api-name mono-num">{{ item.name }}</strong>
              <span class="api-pkg-mod mono-num">{{ item.pkg }} · {{ item.module }}</span>
            </div>

            <div class="sig-actions">
              <button
                v-if="item.kind === 'function' || item.kind === 'constructor'"
                type="button"
                class="btn-ghost sig-btn mono-num"
                @click="verifyTypeInGhci(item.name)"
              >
                <Code2 :size="12" />
                <span>:t</span>
              </button>
              <a
                :href="item.hackageUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-ghost sig-btn"
              >
                <span>文档</span>
                <ExternalLink :size="12" />
              </a>
            </div>
          </div>

          <pre v-if="item.signature" class="api-sig"><code>{{ item.signature }}</code></pre>
          <p v-if="item.doc" class="api-doc">{{ item.doc }}</p>
        </article>
      </div>

      <div v-if="visibleCoreSigs.length < filteredCoreSigsAll.length" class="load-more-wrap">
        <button type="button" class="btn-secondary" @click="loadMore">
          继续加载 60 条（剩余 {{ (filteredCoreSigsAll.length - visibleCoreSigs.length).toLocaleString() }} 条）
        </button>
      </div>
    </section>

    <!-- LENS 3: Hackage Packages Directory (Paginated 60 at a time) -->
    <section v-else class="results-section">
      <div class="results-meta mono-num">
        匹配 {{ filteredPackagesAll.length.toLocaleString() }} 个 Hackage 包（当前渲染前
        {{ visiblePackages.length }} 个）
      </div>

      <div v-if="visiblePackages.length === 0" class="empty-state">
        <p class="empty-title">未找到匹配「{{ searchQuery }}」的 Hackage 包。</p>
        <p class="empty-tips">
          包名通常使用小写连字符格式（例如 <code>aeson</code>、<code>bytestring</code>、<code>containers</code>），也可以切到「全部」按函数或模块查找。
        </p>
        <div class="empty-actions">
          <button type="button" class="btn-secondary sig-btn" @click="resetFilters">
            清空筛选条件
          </button>
          <button
            v-if="filteredCurated.length > 0 || filteredCoreSigsAll.length > 0"
            type="button"
            class="btn-ghost sig-btn"
            @click="switchLens('all')"
          >
            查看全部维度结果
          </button>
        </div>
      </div>

      <div class="pkg-grid">
        <article
          v-for="pkg in visiblePackages"
          :key="pkg.name"
          class="pkg-row"
        >
          <div class="pkg-row-head">
            <div class="pkg-name-wrap">
              <Package :size="14" class="pkg-icon" />
              <h3 class="pkg-name mono-num">{{ pkg.name }}</h3>
              <span v-if="pkg.version" class="pkg-ver mono-num">v{{ pkg.version }}</span>
            </div>
            <a
              :href="pkg.hackageUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-ghost sig-btn"
            >
              <span>Hackage</span>
              <ExternalLink :size="12" />
            </a>
          </div>
          <p class="pkg-synopsis">{{ pkg.synopsis || '暂无简介' }}</p>
          <div class="pkg-meta mono-num">
            <span>{{ pkg.category }}</span>
            <span v-if="pkg.license">· {{ pkg.license }}</span>
            <span v-if="pkg.revdeps > 0">· 反向依赖 {{ pkg.revdeps.toLocaleString() }}</span>
          </div>
        </article>
      </div>

      <div v-if="visiblePackages.length < filteredPackagesAll.length" class="load-more-wrap">
        <button type="button" class="btn-secondary" @click="loadMore">
          继续加载 60 个包（剩余 {{ (filteredPackagesAll.length - visiblePackages.length).toLocaleString() }} 个）
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hackage-page {
  width: 100%;
  max-width: var(--breakout);
  margin-inline: auto;
  padding: clamp(2rem, 4.5vw, 3.4rem) clamp(1.1rem, 3.5vw, 2.5rem) 5.5rem;
}

.hackage-header {
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.header-top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem 1.5rem;
}

.header-intro {
  min-width: 0;
  flex: 1 1 320px;
}

.hackage-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  letter-spacing: 0.02em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.hackage-title {
  font-family: var(--font-display);
  font-size: clamp(1.95rem, 3.6vw, 2.75rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.hackage-lead {
  margin-top: 0.7rem;
  max-width: 64ch;
  font-size: 0.94rem;
  line-height: 1.76;
  color: var(--ink-secondary);
}

.index-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  max-width: 100%;
  padding: 0.36rem 0.72rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.74rem;
  line-height: 1.45;
  white-space: normal;
}

.status-icon {
  flex-shrink: 0;
}

.index-status-pill.is-full {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.controls-bar {
  margin-top: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.lens-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  border-bottom: 1px solid var(--border-subtle);
  padding-bottom: 0.65rem;
}

.lens-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.42rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.84rem;
  font-weight: 500;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.lens-tab:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.lens-tab.is-active {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.lens-count {
  font-size: 0.72rem;
  opacity: 0.8;
}

.search-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.search-field {
  flex: 1 1 280px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 40px;
  padding: 0 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  transition: border-color 0.15s ease;
}

.search-field:focus-within {
  border-color: var(--accent);
}

.search-icon {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.search-input {
  width: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  outline: none;
  font-size: 0.88rem;
  color: var(--ink-primary);
}

.search-clear {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: -0.25rem;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  padding: 0;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.search-clear:hover {
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.sub-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.sub-pill {
  padding: 0.34rem 0.68rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 500;
  transition: border-color 0.14s var(--ease-out-quart), background-color 0.14s var(--ease-out-quart), color 0.14s var(--ease-out-quart);
}

.sub-pill:hover {
  border-color: var(--border-strong);
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.sub-pill.is-active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.pkg-select {
  height: 40px;
  padding: 0 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.8rem;
  transition: border-color 0.14s var(--ease-out-quart);
}

.pkg-select:hover {
  border-color: var(--accent);
}

/* Results */
.results-section {
  margin-top: 1.4rem;
}

.results-meta {
  font-size: 0.75rem;
  color: var(--ink-muted);
  margin-bottom: 1rem;
}

.empty-state {
  padding: 2rem 1.25rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.9rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
}

.empty-title {
  margin: 0;
  color: var(--ink-primary);
  font-weight: 600;
}

.empty-tips {
  margin: 0;
  max-width: 54ch;
  font-size: 0.84rem;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.empty-actions {
  margin-top: 0.25rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

/* Curated Signatures */
.signature-list {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.sig-row {
  min-width: 0;
  max-width: 100%;
  padding: 1.1rem 1.25rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  transition: border-color 0.16s var(--ease-out-quart);
}

.sig-row:hover {
  border-color: var(--border-strong);
}

.sig-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
}

.sig-ident {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.55rem;
}

.sig-name {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ink-primary);
  overflow-wrap: anywhere;
}

.sig-module {
  font-size: 0.76rem;
  color: var(--accent);
}

.sig-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.sig-btn {
  min-height: 30px;
  padding: 0.25rem 0.58rem;
  font-size: 0.75rem;
}

.sig-code {
  margin: 0;
  max-width: 100%;
  padding: 0.75rem 0.95rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-code);
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-size: 0.81rem;
  line-height: 1.58;
  overflow-x: auto;
}

.sig-summary {
  font-size: 0.9rem;
  line-height: 1.72;
  color: var(--ink-secondary);
}

.laws-block {
  border-top: 1px solid var(--border-subtle);
  padding-top: 0.55rem;
}

.laws-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.25rem 0;
  border: none;
  background: transparent;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
}

.laws-toggle-left {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
}

.laws-chevron {
  transition: transform 0.18s ease;
}

.laws-chevron.is-open {
  transform: rotate(180deg);
}

.laws-list {
  list-style: none;
  margin: 0.55rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.law-item {
  padding: 0.6rem 0.8rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-canvas);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.law-name {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.law-eq {
  font-size: 0.8rem;
  color: var(--accent);
  overflow-wrap: anywhere;
}

.law-explain {
  font-size: 0.81rem;
  color: var(--ink-secondary);
  line-height: 1.55;
}

/* Core API rows */
.api-list {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--border-subtle);
}

.api-row {
  min-width: 0;
  max-width: 100%;
  padding: 0.9rem 0.25rem;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.api-row-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 0.8rem;
}

.api-ident {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem;
}

.api-kind {
  font-size: 0.68rem;
  padding: 0.08rem 0.4rem;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  color: var(--ink-secondary);
}

.api-name {
  font-size: 0.92rem;
  color: var(--ink-primary);
  overflow-wrap: anywhere;
}

.api-pkg-mod {
  font-size: 0.74rem;
  color: var(--accent);
  overflow-wrap: anywhere;
}

.api-sig {
  margin: 0;
  max-width: 100%;
  padding: 0.55rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-code);
  background-color: var(--bg-code);
  color: var(--ink-code);
  font-size: 0.79rem;
  line-height: 1.5;
  overflow-x: auto;
}

.api-doc {
  font-size: 0.84rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

/* Package Grid (2-column hairline layout) */
.pkg-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.pkg-row {
  min-width: 0;
  max-width: 100%;
  padding: 0.95rem 1.05rem;
  border-radius: var(--surface-card-radius);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  transition: border-color 0.16s var(--ease-out-quart);
}

.pkg-row:hover {
  border-color: var(--border-strong);
}

.pkg-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.pkg-name-wrap {
  display: flex;
  align-items: baseline;
  gap: 0.42rem;
  min-width: 0;
}

.pkg-icon {
  color: var(--accent);
  flex-shrink: 0;
}

.pkg-name {
  font-size: 0.94rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pkg-ver {
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.pkg-synopsis {
  font-size: 0.85rem;
  line-height: 1.6;
  color: var(--ink-secondary);
  flex: 1;
}

.pkg-meta {
  font-size: 0.71rem;
  color: var(--ink-muted);
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.load-more-wrap {
  margin-top: 1.5rem;
  display: flex;
  justify-content: center;
}

.unified-group {
  margin-top: 1.75rem;
}

.unified-group:first-of-type {
  margin-top: 0.75rem;
}

.unified-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-bottom: 0.65rem;
  margin-bottom: 0.9rem;
  border-bottom: 1px solid var(--border-subtle);
}

.unified-group-title {
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.unified-group-right {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.unified-group-count {
  font-size: 0.74rem;
  color: var(--ink-muted);
}

.cross-lens-hints {
  margin-top: 0.85rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.84rem;
}

@media (max-width: 767px) {
  .hackage-page {
    padding: 1.5rem 0.95rem 4.5rem;
  }

  .lens-tab {
    min-height: 40px;
    padding: 0.45rem 0.72rem;
  }

  .search-field {
    flex: 1 1 100%;
    min-height: 42px;
  }

  .search-clear {
    min-width: 40px;
    min-height: 40px;
  }

  .sub-pill {
    min-height: 40px;
    padding: 0.42rem 0.72rem;
  }

  .pkg-select-wrap,
  .pkg-select {
    width: 100%;
    max-width: 100%;
    min-height: 42px;
  }

  .sig-row {
    padding: 0.95rem 0.95rem;
  }

  .sig-btn {
    min-height: 40px;
    padding: 0.4rem 0.68rem;
  }

  .laws-toggle {
    min-height: 40px;
    padding: 0.4rem 0;
  }

  .load-more-wrap .btn-secondary {
    min-height: 42px;
  }

  .pkg-grid {
    grid-template-columns: 1fr;
  }
}
</style>
