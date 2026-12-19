<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import {
  Network,
  Sparkles,
  Terminal,
  BookOpen,
  Search,
  Scale,
  Layers,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowRight,
  Code2,
  Compass,
  HelpCircle,
  Maximize2,
  Minimize2,
  MoveHorizontal,
} from 'lucide-vue-next';
import type { TypeclassNodeId } from '../types/haskell';
import {
  GRAPH_VIEWBOX,
  typeclassClusters,
  typeclassNodes,
  typeclassNodeMap,
  typeclassEdges,
  typedHolePuzzles,
  type TypeclassNode,
  type TypedHoleCandidate,
} from '../data/typeclassGraphData';

const props = defineProps<{
  initialNode?: TypeclassNodeId | null;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
  (e: 'select-chapter', chapterId: number): void;
  (e: 'search-hackage', query: string): void;
  (e: 'open-h99', problemId?: string): void;
}>();

const HOLES_STORAGE_KEY = 'haskell-v4-holes-solved';

function loadSolvedHoles(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(HOLES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const map: Record<string, boolean> = {};
      for (const id of parsed) {
        if (typeof id === 'string') map[id] = true;
      }
      return map;
    }
    if (parsed && typeof parsed === 'object') {
      const map: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (v) map[k] = true;
      }
      return map;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveSolvedHoles(map: Record<string, boolean>) {
  if (typeof window === 'undefined') return;
  try {
    const solvedIds = Object.keys(map).filter((id) => Boolean(map[id]));
    window.localStorage.setItem(HOLES_STORAGE_KEY, JSON.stringify(solvedIds));
  } catch {
    // Ignore storage write errors
  }
}

type LabTab = 'hierarchy' | 'holes';

const activeTab = ref<LabTab>('hierarchy');
const selectedNodeId = ref<TypeclassNodeId>(props.initialNode ?? 'Functor');
const hoveredNodeId = ref<TypeclassNodeId | null>(null);

// Mobile graph pan & fit-to-width controls
const fitToWidth = ref(false);
const graphScrollRef = ref<HTMLElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
const nodeElMap = new Map<TypeclassNodeId, SVGGElement>();

function setNodeEl(id: TypeclassNodeId, el: unknown) {
  if (el instanceof SVGGElement) {
    nodeElMap.set(id, el);
  } else {
    nodeElMap.delete(id);
  }
}

function updateScrollFades() {
  const el = graphScrollRef.value;
  if (!el || fitToWidth.value) {
    canScrollLeft.value = false;
    canScrollRight.value = false;
    return;
  }
  const maxScroll = el.scrollWidth - el.clientWidth;
  canScrollLeft.value = el.scrollLeft > 6;
  canScrollRight.value = maxScroll > 6 && el.scrollLeft < maxScroll - 6;
}

function frameCoreChainOnMobile() {
  nextTick(() => {
    const el = graphScrollRef.value;
    if (!el || fitToWidth.value) {
      updateScrollFades();
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll > 16) {
      // Frame Functor -> Applicative -> Monad spine (x = 278 in 860 viewBox) clearly in view
      const spineCenterRatio = 278 / GRAPH_VIEWBOX.width;
      const targetLeft = Math.round(spineCenterRatio * el.scrollWidth - el.clientWidth * 0.42);
      el.scrollLeft = Math.max(0, Math.min(maxScroll, targetLeft));
    }
    updateScrollFades();
  });
}

function toggleFitToWidth() {
  fitToWidth.value = !fitToWidth.value;
  nextTick(() => {
    if (!fitToWidth.value) {
      frameCoreChainOnMobile();
    } else {
      updateScrollFades();
    }
  });
}

function findNextNodeInDirection(
  from: TypeclassNode,
  dir: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
): TypeclassNode {
  let best: TypeclassNode | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cand of typeclassNodes) {
    if (cand.id === from.id) continue;
    const dx = cand.x - from.x;
    const dy = cand.y - from.y;
    let primary = 0;
    let cross = 0;
    if (dir === 'ArrowRight') {
      if (dx <= 10) continue;
      primary = dx;
      cross = Math.abs(dy);
    } else if (dir === 'ArrowLeft') {
      if (dx >= -10) continue;
      primary = -dx;
      cross = Math.abs(dy);
    } else if (dir === 'ArrowDown') {
      if (dy <= 10) continue;
      primary = dy;
      cross = Math.abs(dx);
    } else {
      if (dy >= -10) continue;
      primary = -dy;
      cross = Math.abs(dx);
    }
    const score = primary + cross * 1.85;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (best) return best;

  const idx = typeclassNodes.findIndex((n) => n.id === from.id);
  const delta = dir === 'ArrowLeft' || dir === 'ArrowUp' ? -1 : 1;
  return typeclassNodes[(idx + delta + typeclassNodes.length) % typeclassNodes.length];
}

function handleNodeKeydown(node: TypeclassNode, event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (
    event.key === 'ArrowLeft' ||
    event.key === 'ArrowRight' ||
    event.key === 'ArrowUp' ||
    event.key === 'ArrowDown'
  ) {
    event.preventDefault();
    const target = findNextNodeInDirection(node, event.key);
    selectNode(target.id);
    const targetEl = nodeElMap.get(target.id);
    targetEl?.focus();

    const scrollEl = graphScrollRef.value;
    if (scrollEl && !fitToWidth.value && scrollEl.scrollWidth > scrollEl.clientWidth) {
      const ratio = target.x / GRAPH_VIEWBOX.width;
      const desired = Math.round(ratio * scrollEl.scrollWidth - scrollEl.clientWidth / 2);
      scrollEl.scrollTo({
        left: Math.max(0, Math.min(scrollEl.scrollWidth - scrollEl.clientWidth, desired)),
        behavior: 'smooth',
      });
    }
  }
}

watch(
  () => props.initialNode,
  (nextNode) => {
    if (nextNode && typeclassNodeMap[nextNode]) {
      selectedNodeId.value = nextNode;
      activeTab.value = 'hierarchy';
    }
  },
);

const activeNode = computed<TypeclassNode>(() => typeclassNodeMap[selectedNodeId.value]);

const focusNodeId = computed<TypeclassNodeId>(() => hoveredNodeId.value ?? selectedNodeId.value);

const neighborhood = computed(() => {
  const centerId = focusNodeId.value;
  const center = typeclassNodeMap[centerId];
  const supers = new Set<TypeclassNodeId>(center.superclasses);
  const subs = new Set<TypeclassNodeId>(center.subclasses);
  const companions = new Set<TypeclassNodeId>(center.companions ?? []);
  return { centerId, supers, subs, companions };
});

const getNodeRelation = (
  id: TypeclassNodeId,
): 'selected' | 'super' | 'sub' | 'companion' | 'dimmed' => {
  const { centerId, supers, subs, companions } = neighborhood.value;
  if (id === centerId) return 'selected';
  if (supers.has(id)) return 'super';
  if (subs.has(id)) return 'sub';
  if (companions.has(id)) return 'companion';
  return 'dimmed';
};

const isEdgeHighlighted = (from: TypeclassNodeId, to: TypeclassNodeId): boolean => {
  const { centerId } = neighborhood.value;
  return from === centerId || to === centerId;
};

const selectNode = (id: TypeclassNodeId) => {
  selectedNodeId.value = id;
};

const jumpToTypeclassFromHole = (id: TypeclassNodeId) => {
  selectedNodeId.value = id;
  activeTab.value = 'hierarchy';
};

const runGhciInfo = (node: TypeclassNode) => {
  emit('load-ghci', `:info ${node.id}`, `GHCi :info ${node.id}`);
};

const runGhciExample = (node: TypeclassNode) => {
  emit('load-ghci', node.ghciExample, `${node.id} 实例演示`);
};

// Typed Holes Interactive Lab State (persisted in `haskell-v4-holes-solved`)
const activePuzzleIdx = ref(0);
const holeInspectedMap = ref<Record<string, boolean>>({
  [typedHolePuzzles[0].id]: true,
});
const selectedCandidateMap = ref<Record<string, string | null>>({});
const solvedPuzzleIds = ref<Record<string, boolean>>(loadSolvedHoles());

const activePuzzle = computed(() => typedHolePuzzles[activePuzzleIdx.value]);

const isHoleInspected = computed(() => !!holeInspectedMap.value[activePuzzle.value.id]);

const activeCandidate = computed<TypedHoleCandidate | null>(() => {
  const candId = selectedCandidateMap.value[activePuzzle.value.id];
  if (!candId) return null;
  return activePuzzle.value.candidates.find((c) => c.id === candId) ?? null;
});

const solvedCount = computed(
  () => typedHolePuzzles.filter((p) => Boolean(solvedPuzzleIds.value[p.id])).length,
);

const allHolesSolved = computed(
  () => typedHolePuzzles.length > 0 && solvedCount.value >= typedHolePuzzles.length,
);

const selectPuzzle = (idx: number) => {
  activePuzzleIdx.value = idx;
};

const inspectHole = () => {
  const id = activePuzzle.value.id;
  holeInspectedMap.value = {
    ...holeInspectedMap.value,
    [id]: true,
  };
};

const pickCandidate = (candidate: TypedHoleCandidate) => {
  const puzzleId = activePuzzle.value.id;
  holeInspectedMap.value = {
    ...holeInspectedMap.value,
    [puzzleId]: true,
  };
  selectedCandidateMap.value = {
    ...selectedCandidateMap.value,
    [puzzleId]: candidate.id,
  };
  if (candidate.isValid) {
    const nextSolved = {
      ...solvedPuzzleIds.value,
      [puzzleId]: true,
    };
    solvedPuzzleIds.value = nextSolved;
    saveSolvedHoles(nextSolved);
  }
};

const handleOpenH99FromHoles = () => {
  emit('open-h99');
  if (typeof window !== 'undefined' && window.location.hash !== '#/h99') {
    window.location.hash = '#/h99';
  }
};

watch(activeTab, (tab) => {
  if (tab === 'hierarchy') {
    frameCoreChainOnMobile();
  }
});

onMounted(() => {
  frameCoreChainOnMobile();
  window.addEventListener('resize', updateScrollFades, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener('resize', updateScrollFades);
});

const resetCurrentHole = () => {
  const puzzleId = activePuzzle.value.id;
  selectedCandidateMap.value = {
    ...selectedCandidateMap.value,
    [puzzleId]: null,
  };
};

const sendHoleToGhci = () => {
  const puzzle = activePuzzle.value;
  const cand = activeCandidate.value;
  if (cand && cand.isValid) {
    emit('load-ghci', cand.ghciCode, `Typed Hole 验证 · ${puzzle.title}`);
  } else {
    emit('load-ghci', puzzle.defaultGhciTypeQuery, `类型推导 :t · ${puzzle.title}`);
  }
};

const getNodeAriaLabel = (node: TypeclassNode): string => {
  const superText =
    node.superclasses.length > 0 ? `超类 ${node.superclasses.join('、')}` : '无超类';
  return `${node.id} 类型类，Kind ${node.kind}，${superText}`;
};
</script>

<template>
  <section class="typeclass-lab" aria-label="类型类图谱与 Typed Holes">
    <!-- Editorial Masthead -->
    <header class="lab-header">
      <div class="lab-header-text">
        <p class="lab-eyebrow mono-num">GHC 标准库类型类与类型推导</p>
        <h2 class="lab-title">类型类图谱与 Typed Holes</h2>
        <p class="lab-subtitle">
          点击任意节点先看一句话直觉，再对照签名、代数定律与常见实例；或切换到 Typed Holes，通过填入候选表达式体验 Hindley-Milner 类型统一推导。
        </p>
      </div>

      <!-- Segmented Tab Switcher -->
      <div class="lab-tabs" role="tablist" aria-label="实验室视图切换">
        <button
          type="button"
          role="tab"
          class="lab-tab-btn"
          :class="{ 'is-active': activeTab === 'hierarchy' }"
          :aria-selected="activeTab === 'hierarchy'"
          @click="activeTab = 'hierarchy'"
        >
          <Network :size="15" />
          <span>类型类层级图谱</span>
          <span class="tab-badge mono-num">14</span>
        </button>
        <button
          type="button"
          role="tab"
          class="lab-tab-btn"
          :class="{ 'is-active': activeTab === 'holes' }"
          :aria-selected="activeTab === 'holes'"
          @click="activeTab = 'holes'"
        >
          <Sparkles :size="15" />
          <span>Typed Holes (<code>_</code>) 推导</span>
          <span class="tab-badge mono-num">{{ solvedCount }}/{{ typedHolePuzzles.length }}</span>
        </button>
      </div>
    </header>

    <!-- ============================================================
         TAB 1: Interactive Typeclassopedia Hierarchy Graph + Inspector
         ============================================================ -->
    <div v-if="activeTab === 'hierarchy'" class="hierarchy-workspace" role="tabpanel">
      <!-- SVG Graph Plate -->
      <div class="graph-plate">
        <div class="graph-plate-bar">
          <div class="graph-legend" aria-label="图例说明">
            <span class="legend-item">
              <span class="legend-line is-solid" aria-hidden="true" />
              <span>直接超类约束 (<code>Super =&gt; Sub</code>)</span>
            </span>
            <span class="legend-item">
              <span class="legend-line is-dashed" aria-hidden="true" />
              <span>概念 / 态射关联</span>
            </span>
            <span class="legend-item">
              <span class="legend-swatch is-selected" aria-hidden="true" />
              <span>当前聚焦</span>
            </span>
            <span class="legend-item">
              <span class="legend-swatch is-neighbor" aria-hidden="true" />
              <span>直接超类 / 子类</span>
            </span>
          </div>
          <div class="graph-bar-tools">
            <span class="graph-hint">点击或方向键 / Tab 切换节点</span>
            <button
              type="button"
              class="graph-fit-btn"
              :class="{ 'is-active': fitToWidth }"
              :aria-pressed="fitToWidth"
              @click="toggleFitToWidth"
            >
              <Minimize2 v-if="!fitToWidth" :size="13" />
              <Maximize2 v-else :size="13" />
              <span>{{ fitToWidth ? '恢复原比例' : '适应宽度' }}</span>
            </button>
          </div>
        </div>

        <div
          class="graph-scroll-shell"
          :class="{
            'can-scroll-left': canScrollLeft,
            'can-scroll-right': canScrollRight,
            'is-fit': fitToWidth,
          }"
        >
          <div
            ref="graphScrollRef"
            class="graph-svg-scroll"
            @scroll.passive="updateScrollFades"
          >
            <svg
              class="typeclass-svg"
              :class="{ 'is-fit-width': fitToWidth }"
              :viewBox="`0 0 ${GRAPH_VIEWBOX.width} ${GRAPH_VIEWBOX.height}`"
              role="img"
              aria-label="Haskell 核心类型类层级关系图（Typeclassopedia）"
            >
            <defs>
              <marker
                id="tc-arrow-muted"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="marker-fill-muted" />
              </marker>
              <marker
                id="tc-arrow-accent"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="marker-fill-accent" />
              </marker>
              <marker
                id="tc-arrow-dashed"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 1.5 2 L 8 5 L 1.5 8" fill="none" stroke-width="1.5" class="marker-stroke-muted" />
              </marker>
              <marker
                id="tc-arrow-dashed-accent"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 1.5 2 L 8 5 L 1.5 8" fill="none" stroke-width="1.6" class="marker-stroke-accent" />
              </marker>
            </defs>

            <!-- 4 Subtle Editorial Cluster Plates -->
            <g class="svg-clusters" aria-hidden="true">
              <g v-for="cluster in typeclassClusters" :key="cluster.id">
                <rect
                  :x="cluster.x"
                  :y="cluster.y"
                  :width="cluster.width"
                  :height="cluster.height"
                  rx="10"
                  class="cluster-frame"
                />
                <text :x="cluster.x + 12" :y="cluster.y + 19" class="cluster-label">
                  {{ cluster.labelZh }}
                </text>
                <text :x="cluster.x + cluster.width - 10" :y="cluster.y + 19" text-anchor="end" class="cluster-label-en">
                  {{ cluster.labelEn }}
                </text>
              </g>
            </g>

            <!-- Hairline Superclass & Conceptual Edges -->
            <g class="svg-edges" aria-hidden="true">
              <g
                v-for="edge in typeclassEdges"
                :key="edge.id"
                class="edge-group"
                :class="{
                  'is-highlighted': isEdgeHighlighted(edge.from, edge.to),
                  'is-dimmed': !isEdgeHighlighted(edge.from, edge.to),
                  'is-conceptual': edge.relation === 'conceptual',
                }"
              >
                <path
                  :d="edge.path"
                  class="edge-path"
                  :marker-end="
                    edge.relation === 'conceptual'
                      ? isEdgeHighlighted(edge.from, edge.to)
                        ? 'url(#tc-arrow-dashed-accent)'
                        : 'url(#tc-arrow-dashed)'
                      : isEdgeHighlighted(edge.from, edge.to)
                        ? 'url(#tc-arrow-accent)'
                        : 'url(#tc-arrow-muted)'
                  "
                />
                <g v-if="edge.label && edge.labelPos" class="edge-label-wrap">
                  <rect
                    :x="edge.labelPos.x - 36"
                    :y="edge.labelPos.y - 10"
                    width="72"
                    height="15"
                    rx="4"
                    class="edge-label-bg"
                  />
                  <text :x="edge.labelPos.x" :y="edge.labelPos.y + 1" text-anchor="middle" class="edge-label-text">
                    {{ edge.label }}
                  </text>
                </g>
              </g>
            </g>

            <!-- 14 Interactive Typeclass Nodes -->
            <g class="svg-nodes">
              <g
                v-for="node in typeclassNodes"
                :key="node.id"
                :ref="(el) => setNodeEl(node.id, el)"
                class="tc-node"
                :class="[`is-${getNodeRelation(node.id)}`]"
                tabindex="0"
                role="button"
                :aria-label="getNodeAriaLabel(node)"
                :aria-pressed="selectedNodeId === node.id"
                @click="selectNode(node.id)"
                @focus="selectNode(node.id)"
                @mouseenter="hoveredNodeId = node.id"
                @mouseleave="hoveredNodeId = null"
                @keydown.enter.prevent="selectNode(node.id)"
                @keydown.space.prevent="selectNode(node.id)"
                @keydown="handleNodeKeydown(node, $event)"
              >
                <!-- Subtle selection halo -->
                <rect
                  v-if="selectedNodeId === node.id"
                  :x="node.x - GRAPH_VIEWBOX.nodeWidth / 2 - 4"
                  :y="node.y - GRAPH_VIEWBOX.nodeHeight / 2 - 4"
                  :width="GRAPH_VIEWBOX.nodeWidth + 8"
                  :height="GRAPH_VIEWBOX.nodeHeight + 8"
                  rx="10"
                  class="node-halo"
                />
                <rect
                  :x="node.x - GRAPH_VIEWBOX.nodeWidth / 2"
                  :y="node.y - GRAPH_VIEWBOX.nodeHeight / 2"
                  :width="GRAPH_VIEWBOX.nodeWidth"
                  :height="GRAPH_VIEWBOX.nodeHeight"
                  rx="7"
                  class="node-box"
                />
                <text :x="node.x" :y="node.y - 2" text-anchor="middle" class="node-name">
                  {{ node.id }}
                </text>
                <text :x="node.x" :y="node.y + 14" text-anchor="middle" class="node-kind">
                  {{ node.kindShort }}
                </text>
              </g>
            </g>
          </svg>
          </div>
          <span class="scroll-fade scroll-fade-left" aria-hidden="true" />
          <span class="scroll-fade scroll-fade-right" aria-hidden="true" />
        </div>

        <div v-if="!fitToWidth && (canScrollLeft || canScrollRight)" class="graph-pan-cue">
          <MoveHorizontal :size="13" aria-hidden="true" />
          <span>左右滑动浏览全部 14 个节点，或点击右上角「适应宽度」一屏总览</span>
        </div>

        <!-- Mobile-friendly & Quick-Jump Node Strip -->
        <nav class="node-quick-strip" aria-label="快速切换类型类节点">
          <button
            v-for="node in typeclassNodes"
            :key="`chip-${node.id}`"
            type="button"
            class="quick-node-pill"
            :class="{
              'is-selected': selectedNodeId === node.id,
              'is-neighbor':
                selectedNodeId !== node.id &&
                (activeNode.superclasses.includes(node.id) ||
                  activeNode.subclasses.includes(node.id)),
            }"
            @click="selectNode(node.id)"
          >
            {{ node.id }}
          </button>
        </nav>
      </div>

      <!-- Editorial Typeclass Inspector Panel -->
      <article class="inspector-panel" :aria-label="`${activeNode.id} 类型类详情`">
        <header class="inspector-header">
          <div class="inspector-identity">
            <div class="inspector-title-row">
              <h3 class="inspector-name">{{ activeNode.id }}</h3>
              <span class="meta-pill is-kind" title="Typeclass Kind">{{ activeNode.kind }}</span>
              <span class="meta-pill is-module" title="所属标准库模块">{{ activeNode.module }}</span>
            </div>
            <p class="inspector-intuition">
              <span class="intuition-label">一句话直觉</span>
              <span>{{ activeNode.intuition }}</span>
            </p>
          </div>

          <div class="inspector-actions">
            <button
              type="button"
              class="btn-primary"
              @click="runGhciInfo(activeNode)"
            >
              <Terminal :size="14" />
              <span>在 GHCi 执行 :info</span>
            </button>
            <button
              type="button"
              class="btn-secondary"
              @click="emit('select-chapter', activeNode.chapterId)"
            >
              <BookOpen :size="14" />
              <span>前往{{ activeNode.chapterLabel.split('·')[0].trim() }}</span>
            </button>
            <button
              type="button"
              class="btn-secondary"
              @click="emit('search-hackage', activeNode.id)"
            >
              <Search :size="14" />
              <span>在 Hackage 速查</span>
            </button>
          </div>
        </header>

        <!-- Superclasses & Subclasses Clickable Navigation Strip -->
        <div class="relations-strip">
          <div class="relation-group">
            <span class="relation-label">超类约束 (Superclasses)</span>
            <div class="relation-chips">
              <template v-if="activeNode.superclasses.length > 0">
                <button
                  v-for="sup in activeNode.superclasses"
                  :key="`sup-${sup}`"
                  type="button"
                  class="relation-chip is-super"
                  @click="selectNode(sup)"
                >
                  <span>{{ sup }}</span>
                  <ArrowRight :size="12" />
                </button>
              </template>
              <span v-else class="relation-empty">顶层根类型类（无超类）</span>
            </div>
          </div>

          <div class="relation-group">
            <span class="relation-label">直接子类 (Subclasses)</span>
            <div class="relation-chips">
              <template v-if="activeNode.subclasses.length > 0">
                <button
                  v-for="sub in activeNode.subclasses"
                  :key="`sub-${sub}`"
                  type="button"
                  class="relation-chip is-sub"
                  @click="selectNode(sub)"
                >
                  <span>{{ sub }}</span>
                  <ArrowRight :size="12" />
                </button>
              </template>
              <span v-else class="relation-empty">叶节点（本图谱内无直接子类）</span>
            </div>
          </div>

          <div v-if="activeNode.companions && activeNode.companions.length > 0" class="relation-group">
            <span class="relation-label">关联扩展</span>
            <div class="relation-chips">
              <button
                v-for="comp in activeNode.companions"
                :key="`comp-${comp}`"
                type="button"
                class="relation-chip is-companion"
                @click="selectNode(comp)"
              >
                <span>{{ comp }}</span>
                <ArrowRight :size="12" />
              </button>
            </div>
          </div>
        </div>

        <!-- Two-Column Magazine Spread inside Inspector -->
        <div class="inspector-grid">
          <!-- Left Column: Minimal Complete Definition + Core Signature + Laws -->
          <div class="inspector-col">
            <section class="inspector-section">
              <div class="section-head">
                <div class="section-head-title">
                  <Code2 :size="15" />
                  <h4>最小完备定义与核心签名</h4>
                </div>
                <button
                  type="button"
                  class="btn-ghost btn-mini"
                  @click="runGhciExample(activeNode)"
                >
                  <Terminal :size="12" />
                  <span>试跑实例</span>
                </button>
              </div>

              <div class="minimal-pragma">
                <span class="minimal-tag">MINIMAL</span>
                <code>{{ activeNode.minimalDefinition }}</code>
              </div>

              <pre class="code-surface signature-code"><code>{{ activeNode.coreSignature }}</code></pre>
            </section>

            <section class="inspector-section">
              <div class="section-head">
                <div class="section-head-title">
                  <Scale :size="15" />
                  <h4>代数定律 (Equational Laws)</h4>
                </div>
                <span class="section-count mono-num">{{ activeNode.laws.length }} 条</span>
              </div>

              <ul class="laws-list">
                <li v-for="law in activeNode.laws" :key="law.name" class="law-card">
                  <div class="law-name">{{ law.name }}</div>
                  <code class="law-equation">{{ law.equation }}</code>
                  <p class="law-explanation">{{ law.explanation }}</p>
                </li>
              </ul>
            </section>
          </div>

          <!-- Right Column: Concrete Instances + Chapter Link Card -->
          <div class="inspector-col">
            <section class="inspector-section">
              <div class="section-head">
                <div class="section-head-title">
                  <Layers :size="15" />
                  <h4>核心具体实例 (Concrete Instances)</h4>
                </div>
                <span class="section-count mono-num">{{ activeNode.instances.length }} 个</span>
              </div>

              <ul class="instances-list">
                <li
                  v-for="inst in activeNode.instances"
                  :key="inst.typeName"
                  class="instance-card"
                >
                  <div class="instance-type">{{ inst.typeName }}</div>
                  <p class="instance-behavior">{{ inst.behavior }}</p>
                  <code v-if="inst.example" class="instance-example">{{ inst.example }}</code>
                </li>
              </ul>
            </section>

            <aside class="chapter-bridge-card">
              <div class="bridge-meta">
                <Compass :size="15" />
                <span>教材对应精读章节</span>
              </div>
              <p class="bridge-title">{{ activeNode.chapterLabel }}</p>
              <div class="bridge-actions">
                <button
                  type="button"
                  class="btn-secondary"
                  @click="emit('select-chapter', activeNode.chapterId)"
                >
                  <BookOpen :size="14" />
                  <span>打开该章精读</span>
                </button>
                <a
                  class="btn-ghost"
                  :href="activeNode.hackageUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>Hackage 官方文档</span>
                  <ArrowRight :size="13" />
                </a>
              </div>
            </aside>
          </div>
        </div>
      </article>
    </div>

    <!-- ============================================================
         TAB 2: Typed Holes (`_`) & Hindley-Milner 类型推导实验室
         ============================================================ -->
    <div v-else class="holes-workspace" role="tabpanel">
      <!-- 8-Puzzle Selector Rail -->
      <nav class="puzzle-rail" aria-label="选择 Typed Hole 推导题目">
        <button
          v-for="(puzzle, idx) in typedHolePuzzles"
          :key="puzzle.id"
          type="button"
          class="puzzle-pill"
          :class="{
            'is-active': idx === activePuzzleIdx,
            'is-solved': !!solvedPuzzleIds[puzzle.id],
          }"
          @click="selectPuzzle(idx)"
        >
          <span class="puzzle-num mono-num">0{{ idx + 1 }}</span>
          <span class="puzzle-pill-title">{{ puzzle.title }}</span>
          <CheckCircle2 v-if="solvedPuzzleIds[puzzle.id]" :size="13" class="pill-check" />
        </button>
      </nav>

      <!-- Active Puzzle Interactive Stage -->
      <article class="hole-stage">
        <header class="hole-stage-head">
          <div>
            <div class="hole-tag-row">
              <span class="concept-badge">{{ activePuzzle.conceptTag }}</span>
              <button
                v-if="activePuzzle.relatedTypeclass"
                type="button"
                class="typeclass-jump-chip"
                @click="jumpToTypeclassFromHole(activePuzzle.relatedTypeclass)"
              >
                <Network :size="12" />
                <span>查看 {{ activePuzzle.relatedTypeclass }} 图谱节点</span>
              </button>
            </div>
            <h3 class="hole-title">
              <span class="mono-num hole-index">0{{ activePuzzleIdx + 1 }}.</span>
              {{ activePuzzle.title }}
            </h3>
          </div>

          <div class="hole-stage-controls">
            <button
              type="button"
              class="btn-secondary"
              :disabled="!activeCandidate"
              @click="resetCurrentHole"
            >
              <RotateCcw :size="14" />
              <span>还原空洞 _</span>
            </button>
            <button type="button" class="btn-primary" @click="sendHoleToGhci">
              <Terminal :size="14" />
              <span>送入 GHCi 验证 :t</span>
            </button>
          </div>
        </header>

        <!-- Interactive Code Expression Canvas -->
        <div class="code-surface expression-canvas">
          <div class="expression-canvas-bar">
            <span class="canvas-label">GHCi Typed Hole 交互表达式</span>
            <span class="canvas-tip">点击 <code>_</code> 查看推导 · 选择下方候选槽位填入验证</span>
          </div>

          <div class="expression-line" aria-live="polite">
            <span class="expr-chunk">{{ activePuzzle.exprBefore }}</span>
            <button
              type="button"
              class="hole-slot-btn"
              :class="{
                'is-inspected': isHoleInspected && !activeCandidate,
                'is-valid': activeCandidate?.isValid === true,
                'is-invalid': activeCandidate?.isValid === false,
              }"
              :aria-label="
                activeCandidate
                  ? `已填入 ${activeCandidate.code}，点击查看空洞类型推导`
                  : `类型空洞，点击推导所需类型`
              "
              @click="inspectHole"
            >
              <template v-if="activeCandidate">
                {{ activeCandidate.code }}
              </template>
              <template v-else>
                {{ activePuzzle.holeDisplay }}
              </template>
            </button>
            <span class="expr-chunk">{{ activePuzzle.exprAfter }}</span>
          </div>
        </div>

        <!-- Candidate Valid Hole Fits Picker -->
        <section class="candidates-section" aria-label="候选填充器">
          <div class="section-head">
            <div class="section-head-title">
              <Sparkles :size="15" />
              <h4>候选填充器 (Valid Hole Fits · 含 1 项类型冲突干扰项)</h4>
            </div>
            <span class="section-hint">点击任意候选表达式检验类型统一</span>
          </div>

          <div class="candidate-grid">
            <button
              v-for="cand in activePuzzle.candidates"
              :key="cand.id"
              type="button"
              class="candidate-pill"
              :class="{
                'is-picked': activeCandidate?.id === cand.id,
                'is-valid': activeCandidate?.id === cand.id && cand.isValid,
                'is-invalid': activeCandidate?.id === cand.id && !cand.isValid,
              }"
              @click="pickCandidate(cand)"
            >
              <span class="candidate-code">{{ cand.code }}</span>
              <span class="candidate-sig">{{ cand.typeSignature }}</span>
            </button>
          </div>

          <!-- Immediate Unification Result Feedback -->
          <div
            v-if="activeCandidate"
            class="unification-feedback"
            :class="activeCandidate.isValid ? 'is-ok' : 'is-error'"
            role="status"
            aria-live="polite"
          >
            <div class="feedback-head">
              <div class="feedback-status">
                <CheckCircle2 v-if="activeCandidate.isValid" :size="18" />
                <XCircle v-else :size="18" />
                <strong>
                  {{
                    activeCandidate.isValid
                      ? '类型统一成功 · 合法空洞填充 (Valid Hole Fit)'
                      : '类型冲突 · 编译期拒绝 (Type Mismatch)'
                  }}
                </strong>
              </div>
              <button
                v-if="activeCandidate.isValid"
                type="button"
                class="btn-secondary btn-mini"
                @click="
                  emit(
                    'load-ghci',
                    activeCandidate.ghciCode,
                    `运行验证 · ${activePuzzle.title}`,
                  )
                "
              >
                <Terminal :size="12" />
                <span>在 GHCi 运行</span>
              </button>
            </div>

            <div v-if="activeCandidate.isValid && activeCandidate.evalResult" class="eval-result-row">
              <span class="eval-label">求值结果</span>
              <code class="eval-value">=&gt; {{ activeCandidate.evalResult }}</code>
            </div>

            <div v-if="!activeCandidate.isValid" class="mismatch-summary-grid">
              <div class="mismatch-pair">
                <span class="mismatch-key">空洞期望类型</span>
                <code class="mismatch-val is-expected">{{ activePuzzle.inferredHoleType }}</code>
              </div>
              <div class="mismatch-pair">
                <span class="mismatch-key">候选实际类型</span>
                <code class="mismatch-val is-actual">{{ activeCandidate.typeSignature }}</code>
              </div>
            </div>

            <pre v-if="!activeCandidate.isValid && activeCandidate.ghcError" class="ghc-error-box"><code>{{ activeCandidate.ghcError }}</code></pre>

            <p class="feedback-explanation">{{ activeCandidate.explanation }}</p>
          </div>
        </section>

        <!-- GHC Found Hole Diagnostic + Hindley-Milner Step-by-Step Unification -->
        <section class="hm-derivation-section" aria-label="Hindley-Milner 类型统一推导">
          <div class="section-head">
            <div class="section-head-title">
              <HelpCircle :size="15" />
              <h4>GHC 空洞诊断与 Hindley-Milner 逐步推导</h4>
            </div>
            <span class="inferred-type-badge">
              <span>_ :: </span>
              <strong>{{ activePuzzle.inferredHoleType }}</strong>
            </span>
          </div>

          <div v-if="!isHoleInspected" class="inspect-prompt">
            <p>先自己心算一下 <code>_</code> 应该是什么类型，然后点击上方表达式里的 <code>_</code> 按钮或下方按钮展开 GHC 类型推导。</p>
            <button type="button" class="btn-secondary" @click="inspectHole">
              <Sparkles :size="14" />
              <span>展开 GHC 空洞推导</span>
            </button>
          </div>

          <div v-else class="hm-panel">
            <pre class="code-surface ghc-hole-output"><code>{{ activePuzzle.ghcHoleDiagnostic }}</code></pre>

            <ol class="hm-steps">
              <li v-for="step in activePuzzle.unificationSteps" :key="step.step" class="hm-step-item">
                <div class="hm-step-num mono-num">{{ step.step }}</div>
                <div class="hm-step-body">
                  <div class="hm-step-top">
                    <span class="hm-source">{{ step.source }}</span>
                    <code class="hm-constraint">{{ step.constraint }}</code>
                  </div>
                  <p class="hm-detail">{{ step.detail }}</p>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </article>

      <!-- All 8 Typed Holes Completed Summary Card -->
      <aside v-if="allHolesSolved" class="holes-complete-card" role="status" aria-live="polite">
        <div class="holes-complete-head">
          <CheckCircle2 :size="19" class="complete-icon" />
          <div>
            <h3>已完成全部 {{ typedHolePuzzles.length }} 道 Typed Holes 推导</h3>
            <p>
              你已经走完 Functor、Foldable、Applicative、Monad、Monoid 与多态自由变量的 Hindley-Milner 类型统一练习，进度已保存在本地。
            </p>
          </div>
        </div>

        <div class="holes-complete-actions">
          <button
            type="button"
            class="btn-primary"
            @click="handleOpenH99FromHoles"
          >
            <span>前往 H-99 练习场实战</span>
            <ArrowRight :size="14" />
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click="emit('select-chapter', 3)"
          >
            <BookOpen :size="14" />
            <span>回顾第 03 章 · 类型与类型类</span>
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click="emit('select-chapter', 11)"
          >
            <BookOpen :size="14" />
            <span>精读第 11 章 · Functors 与 Applicative</span>
          </button>
          <button
            type="button"
            class="btn-ghost"
            @click="emit('search-hackage', 'Monad')"
          >
            <Search :size="14" />
            <span>Hackage 速查 Monad</span>
          </button>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.typeclass-lab {
  max-width: var(--container-max);
  margin: 0 auto;
  padding: clamp(1.25rem, 3vw, 2.25rem) clamp(0.9rem, 2.5vw, 1.5rem) 4rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

/* =========================================
   Editorial Masthead & Tab Switcher
   ========================================= */
.lab-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.25rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-subtle);
}

.lab-header-text {
  max-width: 680px;
}

.lab-eyebrow {
  font-size: 0.72rem;
  letter-spacing: 0.11em;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 0.35rem;
}

.lab-title {
  font-family: var(--font-display);
  font-size: clamp(1.65rem, 2.8vw, 2.25rem);
  font-weight: 600;
  line-height: 1.22;
  color: var(--ink-primary);
  letter-spacing: -0.01em;
}

.lab-subtitle {
  margin-top: 0.5rem;
  font-size: 0.92rem;
  line-height: 1.72;
  color: var(--ink-secondary);
}

.lab-subtitle code {
  font-size: 0.85em;
  padding: 0.08em 0.34em;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--ink-primary);
}

.lab-tabs {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem;
  border-radius: var(--radius-md);
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
}

.lab-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 38px;
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.85rem;
  font-weight: 600;
  transition: background-color 0.16s var(--ease-out-quart), color 0.16s var(--ease-out-quart), border-color 0.16s var(--ease-out-quart);
}

.lab-tab-btn:hover {
  color: var(--ink-primary);
}

.lab-tab-btn.is-active {
  background-color: var(--bg-surface);
  color: var(--accent);
  border-color: var(--accent-border);
  box-shadow: var(--shadow-paper);
}

.tab-badge {
  font-size: 0.72rem;
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  background-color: var(--bg-elevated);
  color: var(--ink-muted);
}

.lab-tab-btn.is-active .tab-badge {
  background-color: var(--accent-soft);
  color: var(--accent);
}

/* =========================================
   Tab 1: Typeclassopedia SVG Plate
   ========================================= */
.hierarchy-workspace {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.graph-plate {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-paper);
  overflow: hidden;
}

.graph-plate-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1.15rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
}

.graph-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  font-size: 0.77rem;
  color: var(--ink-secondary);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
}

.legend-line {
  display: inline-block;
  width: 22px;
  height: 0;
}

.legend-line.is-solid {
  border-top: 2px solid var(--ink-secondary);
}

.legend-line.is-dashed {
  border-top: 2px dashed var(--ink-muted);
}

.legend-swatch {
  display: inline-block;
  width: 11px;
  height: 11px;
  border-radius: 3px;
}

.legend-swatch.is-selected {
  background-color: var(--accent);
}

.legend-swatch.is-neighbor {
  background-color: var(--accent-soft);
  border: 1.5px solid var(--accent);
}

.graph-bar-tools {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.graph-hint {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.graph-fit-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  min-height: 30px;
  padding: 0.22rem 0.62rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    border-color 0.15s var(--ease-out-quart),
    background-color 0.15s var(--ease-out-quart),
    color 0.15s var(--ease-out-quart),
    transform 0.12s var(--ease-out-quart);
}

.graph-fit-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.graph-fit-btn.is-active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.graph-scroll-shell {
  position: relative;
  width: 100%;
  overflow: hidden;
}

.graph-svg-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  padding: 0.9rem 1rem 0.65rem;
  display: flex;
  justify-content: safe center;
}

.typeclass-svg {
  width: 100%;
  max-width: 960px;
  min-width: 660px;
  height: auto;
  display: block;
  user-select: none;
  flex-shrink: 0;
}

.typeclass-svg.is-fit-width {
  min-width: 0;
  flex-shrink: 1;
}

.scroll-fade {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 28px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s var(--ease-out-quart);
}

.scroll-fade-left {
  left: 0;
  background: linear-gradient(to right, var(--bg-surface) 0%, transparent 100%);
}

.scroll-fade-right {
  right: 0;
  background: linear-gradient(to left, var(--bg-surface) 0%, transparent 100%);
}

.graph-scroll-shell.can-scroll-left .scroll-fade-left,
.graph-scroll-shell.can-scroll-right .scroll-fade-right {
  opacity: 1;
}

.graph-pan-cue {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.38rem;
  padding: 0.34rem 0.85rem 0.55rem;
  font-size: 0.73rem;
  color: var(--ink-muted);
}

/* SVG Editorial Styling (Paper & Ink Theme-Reactive) */
.cluster-frame {
  fill: var(--bg-canvas);
  fill-opacity: 0.52;
  stroke: var(--border-subtle);
  stroke-width: 1;
}

.cluster-label {
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 600;
  fill: var(--ink-secondary);
  letter-spacing: 0.02em;
}

.cluster-label-en {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-muted);
}

.marker-fill-muted {
  fill: var(--ink-muted);
}

.marker-fill-accent {
  fill: var(--accent);
}

.marker-stroke-muted {
  stroke: var(--ink-muted);
}

.marker-stroke-accent {
  stroke: var(--accent);
}

.edge-group {
  transition: opacity 0.2s var(--ease-out-quart);
}

.edge-group.is-dimmed {
  opacity: 0.34;
}

.edge-path {
  fill: none;
  stroke: var(--border-strong);
  stroke-width: 1.55;
  transition: stroke 0.2s var(--ease-out-quart), stroke-width 0.2s var(--ease-out-quart);
}

.edge-group.is-conceptual .edge-path {
  stroke: var(--ink-muted);
  stroke-dasharray: 5 4;
  stroke-width: 1.35;
}

.edge-group.is-highlighted .edge-path {
  stroke: var(--accent);
  stroke-width: 2.15;
}

.edge-label-bg {
  fill: var(--bg-surface);
  stroke: var(--border-subtle);
  stroke-width: 0.8;
}

.edge-label-text {
  font-family: var(--font-sans);
  font-size: 9.5px;
  font-weight: 500;
  fill: var(--ink-muted);
}

.edge-group.is-highlighted .edge-label-bg {
  stroke: var(--accent-border);
}

.edge-group.is-highlighted .edge-label-text {
  fill: var(--accent);
  font-weight: 600;
}

.tc-node {
  cursor: pointer;
  outline: none;
  transition: opacity 0.2s var(--ease-out-quart);
}

.tc-node.is-dimmed {
  opacity: 0.45;
}

.tc-node:hover,
.tc-node:focus-visible {
  opacity: 1;
}

.node-halo {
  fill: none;
  stroke: var(--accent);
  stroke-opacity: 0.32;
  stroke-width: 2;
}

.node-box {
  fill: var(--bg-surface);
  stroke: var(--border-strong);
  stroke-width: 1.25;
  transition: fill 0.18s var(--ease-out-quart), stroke 0.18s var(--ease-out-quart), stroke-width 0.18s var(--ease-out-quart);
}

.tc-node:hover .node-box,
.tc-node:focus-visible .node-box {
  stroke: var(--accent);
  stroke-width: 1.85;
}

.tc-node.is-super .node-box,
.tc-node.is-sub .node-box,
.tc-node.is-companion .node-box {
  fill: var(--accent-soft);
  stroke: var(--accent);
  stroke-width: 1.65;
}

.tc-node.is-selected .node-box {
  fill: var(--accent);
  stroke: var(--accent);
  stroke-width: 1.85;
}

.node-name {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  fill: var(--ink-primary);
  transition: fill 0.18s var(--ease-out-quart);
}

.node-kind {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-muted);
  transition: fill 0.18s var(--ease-out-quart);
}

.tc-node.is-super .node-name,
.tc-node.is-sub .node-name,
.tc-node.is-companion .node-name {
  fill: var(--accent);
}

.tc-node.is-selected .node-name {
  fill: var(--accent-contrast);
}

.tc-node.is-selected .node-kind {
  fill: var(--accent-contrast);
  opacity: 0.85;
}

/* Quick Jump Strip below SVG */
.node-quick-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.7rem 1.15rem 0.9rem;
  border-top: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.quick-node-pill {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  color: var(--ink-secondary);
  transition: all 0.15s var(--ease-out-quart);
}

.quick-node-pill:hover {
  border-color: var(--accent-border);
  color: var(--accent);
}

.quick-node-pill.is-neighbor {
  border-color: var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.quick-node-pill.is-selected {
  border-color: var(--accent);
  background-color: var(--accent);
  color: var(--accent-contrast);
}

/* =========================================
   Editorial Typeclass Inspector Panel
   ========================================= */
.inspector-panel {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-paper);
  overflow: hidden;
}

.inspector-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.1rem;
  padding: 1.35rem 1.5rem 1.2rem;
  border-bottom: 1px solid var(--border-subtle);
}

.inspector-identity {
  flex: 1 1 420px;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.inspector-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.inspector-name {
  font-family: var(--font-mono);
  font-size: 1.55rem;
  font-weight: 700;
  color: var(--ink-primary);
  letter-spacing: -0.02em;
}

.meta-pill {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  padding: 0.2rem 0.56rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
}

.meta-pill.is-kind {
  background-color: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
  font-weight: 600;
}

.meta-pill.is-module {
  background-color: var(--bg-elevated);
  color: var(--ink-secondary);
}

.inspector-intuition {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.55rem;
  padding: 0.65rem 0.9rem;
  border-left: 3px solid var(--accent);
  background-color: var(--accent-soft);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  font-size: 0.92rem;
  line-height: 1.65;
  color: var(--ink-primary);
}

.intuition-label {
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--accent);
  flex-shrink: 0;
}

.inspector-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.relations-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 1.25rem;
  padding: 0.85rem 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
}

.relation-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.relation-label {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.relation-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.relation-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.22rem 0.58rem;
  border-radius: 999px;
  border: 1px solid var(--accent-border);
  background-color: var(--bg-surface);
  color: var(--accent);
  transition: background-color 0.15s var(--ease-out-quart), color 0.15s var(--ease-out-quart);
}

.relation-chip:hover {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

.relation-chip.is-companion {
  border-style: dashed;
}

.relation-empty {
  font-size: 0.78rem;
  color: var(--ink-muted);
}

.inspector-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.5rem;
  padding: 1.4rem 1.5rem 1.6rem;
}

.inspector-col {
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
  min-width: 0;
}

.inspector-section {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.section-head-title {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--ink-primary);
}

.section-head-title h4 {
  font-size: 0.94rem;
  font-weight: 600;
}

.section-count,
.section-hint {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.btn-mini {
  min-height: 28px;
  padding: 0.22rem 0.55rem;
  font-size: 0.76rem;
}

.minimal-pragma {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  padding: 0.5rem 0.78rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
}

.minimal-tag {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  background-color: var(--accent-soft);
  color: var(--accent);
}

.minimal-pragma code {
  color: var(--ink-primary);
  word-break: break-word;
}

.signature-code {
  margin: 0;
  padding: 0.95rem 1.05rem;
  font-size: 0.81rem;
  line-height: 1.68;
  overflow-x: auto;
}

.laws-list,
.instances-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.law-card,
.instance-card {
  padding: 0.82rem 0.95rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.law-name,
.instance-type {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.instance-type {
  font-family: var(--font-mono);
  color: var(--accent);
}

.law-equation {
  display: block;
  font-size: 0.8rem;
  padding: 0.36rem 0.6rem;
  border-radius: 5px;
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  color: var(--ink-primary);
  overflow-x: auto;
  white-space: nowrap;
}

.law-explanation,
.instance-behavior {
  font-size: 0.83rem;
  line-height: 1.62;
  color: var(--ink-secondary);
}

.instance-example {
  margin-top: 0.15rem;
  font-size: 0.77rem;
  padding: 0.3rem 0.55rem;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
  overflow-x: auto;
  white-space: nowrap;
}

.chapter-bridge-card {
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.bridge-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--accent);
}

.bridge-title {
  font-size: 0.94rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.bridge-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.15rem;
}

/* =========================================
   Tab 2: Typed Holes (`_`) Interactive Lab
   ========================================= */
.holes-workspace {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.puzzle-rail {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.55rem;
}

.puzzle-pill {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.62rem 0.8rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.82rem;
  font-weight: 500;
  text-align: left;
  transition: all 0.15s var(--ease-out-quart);
}

.puzzle-pill:hover {
  border-color: var(--accent-border);
  color: var(--ink-primary);
}

.puzzle-pill.is-active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
  color: var(--ink-primary);
  font-weight: 600;
}

.puzzle-num {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--accent);
  flex-shrink: 0;
}

.puzzle-pill-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pill-check {
  color: var(--semantic-ok);
  flex-shrink: 0;
}

.hole-stage {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-paper);
  padding: 1.4rem 1.5rem 1.6rem;
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.hole-stage-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.hole-tag-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.4rem;
}

.concept-badge {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  font-weight: 600;
  padding: 0.16rem 0.52rem;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
}

.typeclass-jump-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.16rem 0.56rem;
  border-radius: 999px;
  border: 1px solid var(--accent-border);
  background-color: var(--accent-soft);
  color: var(--accent);
  transition: background-color 0.15s var(--ease-out-quart), color 0.15s var(--ease-out-quart);
}

.typeclass-jump-chip:hover {
  background-color: var(--accent);
  color: var(--accent-contrast);
}

.hole-title {
  font-size: 1.2rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.hole-index {
  color: var(--accent);
  margin-right: 0.35rem;
}

.hole-stage-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.expression-canvas {
  overflow: hidden;
}

.expression-canvas-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 1rem;
  background-color: var(--bg-code-header);
  border-bottom: 1px solid var(--border-code);
  font-family: var(--font-sans);
  font-size: 0.75rem;
  color: var(--ink-code-muted);
}

.canvas-label {
  font-weight: 600;
  color: var(--ink-code);
}

.canvas-tip code {
  color: #73bfb2;
  font-weight: 700;
}

.expression-line {
  padding: 1.35rem 1.25rem;
  font-size: clamp(0.96rem, 1.5vw, 1.14rem);
  line-height: 1.8;
  color: var(--ink-code);
  overflow-x: auto;
  white-space: nowrap;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.15rem;
}

.expr-chunk {
  white-space: pre;
}

.hole-slot-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.3rem;
  padding: 0.18rem 0.68rem;
  margin: 0 0.18rem;
  border-radius: 6px;
  border: 1.5px dashed #73bfb2;
  background-color: rgba(92, 169, 156, 0.2);
  color: #9be5d8;
  font-family: var(--font-mono);
  font-size: inherit;
  font-weight: 700;
  transition: all 0.16s var(--ease-out-quart);
}

.hole-slot-btn:hover {
  background-color: rgba(92, 169, 156, 0.34);
  border-style: solid;
}

.hole-slot-btn.is-inspected {
  border-style: solid;
  box-shadow: 0 0 0 3px rgba(92, 169, 156, 0.22);
}

.hole-slot-btn.is-valid {
  border-style: solid;
  border-color: #65b98e;
  background-color: rgba(101, 185, 142, 0.2);
  color: #a9ecc7;
}

.hole-slot-btn.is-invalid {
  border-style: solid;
  border-color: #e27c7c;
  background-color: rgba(226, 124, 124, 0.2);
  color: #f9baba;
}

.candidates-section,
.hm-derivation-section {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.candidate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.65rem;
}

.candidate-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  padding: 0.78rem 0.95rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--bg-canvas);
  text-align: left;
  transition: all 0.16s var(--ease-out-quart);
}

.candidate-pill:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.candidate-pill.is-valid {
  border-color: var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
}

.candidate-pill.is-invalid {
  border-color: var(--semantic-error);
  background-color: var(--semantic-error-soft);
}

.candidate-code {
  font-family: var(--font-mono);
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-primary);
  word-break: break-word;
}

.candidate-sig {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.unification-feedback {
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.unification-feedback.is-ok {
  background-color: var(--semantic-ok-soft);
  border-color: var(--semantic-ok);
}

.unification-feedback.is-error {
  background-color: var(--semantic-error-soft);
  border-color: var(--semantic-error);
}

.feedback-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.feedback-status {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.9rem;
}

.unification-feedback.is-ok .feedback-status {
  color: var(--semantic-ok);
}

.unification-feedback.is-error .feedback-status {
  color: var(--semantic-error);
}

.eval-result-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  padding: 0.52rem 0.78rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.eval-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.eval-value {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--semantic-ok);
}

.ghc-error-box {
  margin: 0;
  padding: 0.78rem 0.95rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-code);
  color: #f6b4b4;
  border: 1px solid rgba(226, 124, 124, 0.35);
  font-size: 0.8rem;
  line-height: 1.62;
  overflow-x: auto;
}

.feedback-explanation {
  font-size: 0.86rem;
  line-height: 1.66;
  color: var(--ink-primary);
}

.inferred-type-badge {
  font-family: var(--font-mono);
  font-size: 0.82rem;
  padding: 0.24rem 0.65rem;
  border-radius: var(--radius-sm);
  background-color: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
}

.inspect-prompt {
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-strong);
  background-color: var(--bg-canvas);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  font-size: 0.88rem;
  color: var(--ink-secondary);
}

.hm-panel {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.ghc-hole-output {
  margin: 0;
  padding: 0.9rem 1.05rem;
  font-size: 0.81rem;
  line-height: 1.65;
  overflow-x: auto;
  color: #c8e6df;
}

.hm-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.hm-step-item {
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
  padding: 0.78rem 0.95rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
}

.hm-step-num {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background-color: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-size: 0.75rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 0.1rem;
}

.hm-step-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.hm-step-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.hm-source {
  font-size: 0.76rem;
  font-weight: 700;
  padding: 0.12rem 0.48rem;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.hm-constraint {
  font-size: 0.81rem;
  color: var(--accent);
  font-weight: 600;
  word-break: break-word;
}

.hm-detail {
  font-size: 0.84rem;
  line-height: 1.62;
  color: var(--ink-secondary);
}

/* =========================================
   Responsive Breakpoints (1440px -> 390px)
   ========================================= */
@media (max-width: 1024px) {
  .inspector-grid {
    grid-template-columns: 1fr;
  }

  .puzzle-rail {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .typeclass-lab {
    padding: 1rem 0.75rem 3rem;
  }

  .lab-tabs {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lab-tab-btn {
    justify-content: center;
    padding: 0.45rem 0.5rem;
    font-size: 0.8rem;
  }

  .inspector-header,
  .relations-strip,
  .inspector-grid,
  .hole-stage {
    padding-left: 1rem;
    padding-right: 1rem;
  }

  .inspector-actions,
  .hole-stage-controls {
    width: 100%;
  }

  .inspector-actions > *,
  .hole-stage-controls > * {
    flex: 1 1 auto;
  }

  .puzzle-rail {
    grid-template-columns: 1fr;
  }

  .candidate-grid {
    grid-template-columns: 1fr;
  }

  .expression-line {
    padding: 1rem 0.85rem;
    font-size: 0.9rem;
  }

  .graph-svg-scroll {
    padding: 0.65rem 0.55rem 0.5rem;
    justify-content: flex-start;
  }
}

/* V4 Typed Holes Mismatch Grid, Completion Card & Micro-interactions */
.unification-feedback {
  animation: tc-feedback-in 0.16s var(--ease-out-quart);
}

.mismatch-summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0.5rem;
}

.mismatch-pair {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  padding: 0.48rem 0.68rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.mismatch-key {
  font-size: 0.71rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.mismatch-val {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 600;
  word-break: break-word;
}

.mismatch-val.is-expected {
  color: var(--semantic-ok);
}

.mismatch-val.is-actual {
  color: var(--semantic-error);
}

.holes-complete-card {
  padding: 1.15rem 1.35rem;
  border-radius: var(--radius-lg);
  border: 1px solid var(--semantic-ok);
  background-color: var(--semantic-ok-soft);
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  animation: tc-feedback-in 0.18s var(--ease-out-quart);
}

.holes-complete-head {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
}

.complete-icon {
  color: var(--semantic-ok);
  flex-shrink: 0;
  margin-top: 2px;
}

.holes-complete-head h3 {
  margin: 0 0 0.22rem;
  font-size: 1rem;
  font-weight: 600;
  color: var(--ink-primary);
}

.holes-complete-head p {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.holes-complete-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.lab-tab-btn:active,
.quick-node-pill:active,
.relation-chip:active,
.puzzle-pill:active,
.candidate-pill:active,
.graph-fit-btn:active {
  transform: translateY(1px) scale(0.985);
}

/* V5 Keyboard Focus-Visible Accessibility */
.tc-node:focus-visible {
  outline: none;
}

.tc-node:focus-visible .node-box {
  stroke: var(--accent);
  stroke-width: 2.5;
}

.tc-node:focus-visible .node-halo {
  stroke: var(--accent);
  stroke-width: 2;
  opacity: 0.9;
}

.typeclass-lab button:focus-visible,
.typeclass-lab a:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@keyframes tc-feedback-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .unification-feedback,
  .holes-complete-card {
    animation: none;
  }

  .lab-tab-btn,
  .edge-group,
  .edge-path,
  .tc-node,
  .node-box,
  .node-name,
  .node-kind,
  .quick-node-pill,
  .relation-chip,
  .puzzle-pill,
  .candidate-pill,
  .hole-slot-btn,
  .graph-fit-btn,
  .scroll-fade {
    transition: none;
  }

  .lab-tab-btn:active,
  .quick-node-pill:active,
  .relation-chip:active,
  .puzzle-pill:active,
  .candidate-pill:active,
  .graph-fit-btn:active {
    transform: none;
  }
}
</style>
