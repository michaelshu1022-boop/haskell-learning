<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from 'vue';
import { ArrowRight, Play, Terminal } from 'lucide-vue-next';
import { useGsap } from '../composables/useGsap';

const emit = defineEmits<{
  (e: 'enter-labs'): void;
  (e: 'load-ghci', code: string, label?: string): void;
}>();

interface HeroMorphism {
  id: 'functor' | 'applicative' | 'monad';
  symbol: string;
  label: string;
  signature: string;
  inputBox: string;
  transformLabel: string;
  outputBox: string;
  exampleCode: string;
  exampleResult: string;
  note: string;
}

const morphisms: HeroMorphism[] = [
  {
    id: 'functor',
    symbol: '<$>',
    label: 'Functor',
    signature: 'fmap :: Functor f => (a -> b) -> f a -> f b',
    inputBox: 'Just 5',
    transformLabel: '(+3)',
    outputBox: 'Just 8',
    exampleCode: '(+3) <$> Just 5',
    exampleResult: 'Just 8',
    note: '将纯函数 (+3) 提升进入上下文盒中，不改变容器外壳结构。',
  },
  {
    id: 'applicative',
    symbol: '<*>',
    label: 'Applicative',
    signature: '(<*>) :: Applicative f => f (a -> b) -> f a -> f b',
    inputBox: 'Just 5',
    transformLabel: 'Just (+3)',
    outputBox: 'Just 8',
    exampleCode: '[(*2), (+10)] <*> [1, 2, 3]',
    exampleResult: '[2, 4, 6, 11, 12, 13]',
    note: '将包裹在上下文中的函数应用到上下文中的值，支持多参数组合与分支。',
  },
  {
    id: 'monad',
    symbol: '>>=',
    label: 'Monad',
    signature: '(>>=) :: Monad m => m a -> (a -> m b) -> m b',
    inputBox: 'Just 6',
    transformLabel: '\\x -> safeHalf x',
    outputBox: 'Just 3',
    exampleCode: 'Just 6 >>= \\x -> if even x then Just (x `div` 2) else Nothing',
    exampleResult: 'Just 3',
    note: '按顺序串联依赖上一步结果的上下文计算，并在内部自动展平嵌套容器。',
  },
];

const activeIndex = ref(0);
const activeMorphism = computed(() => morphisms[activeIndex.value]);
const heroRoot = ref<HTMLElement | null>(null);
const diagramCard = ref<HTMLElement | null>(null);

const { gsap } = useGsap(heroRoot, ({ gsap: g, conditions }) => {
  if (conditions.reduceMotion) return;

  g.from('.hero-stagger', {
    autoAlpha: 0,
    y: 20,
    duration: 0.72,
    stagger: 0.09,
    ease: 'power3.out',
    clearProps: 'transform,opacity,visibility',
  });

  g.from('.hero-studio-card', {
    autoAlpha: 0,
    y: 24,
    duration: 0.8,
    delay: 0.16,
    ease: 'power3.out',
    clearProps: 'transform,opacity,visibility',
  });

  // Subtle perpetual micro-motion on the active morphism pulse indicator
  g.to('.morphism-pulse-ring', {
    scale: 1.18,
    opacity: 0.18,
    duration: 1.9,
    repeat: -1,
    yoyo: true,
    ease: 'sine.inOut',
    transformOrigin: '50% 50%',
  });
});

let morphTween: gsap.core.Tween | null = null;

watch(activeIndex, async () => {
  await nextTick();
  if (!diagramCard.value) return;

  const nodes = diagramCard.value.querySelectorAll('.svg-morph-node-inner');
  morphTween?.kill();
  morphTween = null;
  if (nodes.length === 0) return;
  gsap.killTweensOf(nodes);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    gsap.set(nodes, { y: 0, opacity: 1 });
    return;
  }

  morphTween = gsap.fromTo(
    nodes,
    { y: 6, opacity: 0.35 },
    {
      y: 0,
      opacity: 1,
      duration: 0.36,
      stagger: 0.05,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    }
  );
});

onUnmounted(() => {
  morphTween?.kill();
  morphTween = null;
});

const runInGhci = () => {
  emit('load-ghci', activeMorphism.value.exampleCode, `Hero 示例: ${activeMorphism.value.label}`);
};
</script>

<template>
  <section id="hero" ref="heroRoot" class="hero-section">
    <div class="container hero-grid">
      <div class="hero-copy">
        <p class="hero-stagger section-eyebrow">
          <span>Learn You a Haskell · 中文交互式技术专著</span>
        </p>

        <h1 class="hero-stagger hero-title">
          把抽象类型
          <span class="inline-formula" aria-label="Functor, Applicative, Monad 运算符">
            <span class="inline-formula-sym">λ</span>
            <span class="inline-formula-sep" aria-hidden="true">·</span>
            <span>&lt;$&gt;</span>
            <span class="inline-formula-sep" aria-hidden="true">·</span>
            <span>&gt;&gt;=</span>
          </span>
          拆解为可单步推演的直觉
        </h1>

        <p class="hero-stagger hero-lead">
          完整覆盖《Haskell 趣学指南》14 章脉络，对照 Hackage 官方 GHC
          <code>base</code> 权威类型签名与代数定律。你可以亲手步进
          <code>foldl</code> 的 Thunk 堆积、拨动 <code>do</code> 与 <code>&gt;&gt;=</code>
          脱糖对照，并在网页 GHCi 工作台中即时运行每一行代码。
        </p>

        <div class="hero-stagger hero-cta-row">
          <button type="button" class="btn-primary hero-cta" @click="emit('enter-labs')">
            <span>进入交互实验室</span>
            <ArrowRight :size="17" :stroke-width="2" />
          </button>
        </div>

        <dl class="hero-stagger hero-index-strip">
          <div class="index-item">
            <dt class="mono-num">01–14</dt>
            <dd>四阶段完整章节与本地进度追踪</dd>
          </div>
          <div class="index-item">
            <dt class="mono-num">LABS</dt>
            <dd>Fold / Monad / 柯里化 / 惰性 / Zipper</dd>
          </div>
          <div class="index-item">
            <dt class="mono-num">GHCi</dt>
            <dd>本地代理、Playground 与离线求值三层引擎</dd>
          </div>
        </dl>
      </div>

      <aside ref="diagramCard" class="hero-studio-card" aria-label="交互式类型态射示意">
        <div class="studio-head">
          <span class="studio-kicker mono-num">TYPECLASS MORPHISM PREVIEW</span>
          <div class="studio-tabs" role="tablist" aria-label="切换抽象层级">
            <button
              v-for="(item, idx) in morphisms"
              :key="item.id"
              type="button"
              role="tab"
              class="studio-tab mono-num"
              :class="{ 'studio-tab--active': activeIndex === idx }"
              :aria-selected="activeIndex === idx"
              @click="activeIndex = idx"
            >
              {{ item.symbol }}
            </button>
          </div>
        </div>

        <div class="studio-signature code-surface">
          <div class="sig-label">{{ activeMorphism.label }} · Hackage base</div>
          <code>{{ activeMorphism.signature }}</code>
        </div>

        <div class="studio-diagram">
          <svg
            viewBox="0 0 460 154"
            class="morphism-svg"
            role="img"
            :aria-label="`${activeMorphism.label} 态射管道图`"
          >
            <!-- Subtle horizontal guide -->
            <line
              x1="36"
              y1="78"
              x2="424"
              y2="78"
              stroke="rgba(24, 26, 31, 0.14)"
              stroke-dasharray="4 4"
            />

            <!-- Input Context Box -->
            <g class="svg-morph-node" transform="translate(18, 42)">
              <g class="svg-morph-node-inner">
                <rect
                  width="108"
                  height="72"
                  rx="10"
                  fill="#FFFFFF"
                  stroke="rgba(24, 26, 31, 0.24)"
                  stroke-width="1.4"
                />
                <text x="54" y="25" text-anchor="middle" class="svg-caption">输入上下文</text>
                <text x="54" y="51" text-anchor="middle" class="svg-code">
                  {{ activeMorphism.inputBox }}
                </text>
              </g>
            </g>

            <!-- Arrow 1 -->
            <path
              d="M 134 78 L 166 78"
              stroke="#1E5A50"
              stroke-width="1.8"
              fill="none"
            />
            <polygon points="166,73 175,78 166,83" fill="#1E5A50" />

            <!-- Operator Node -->
            <g class="svg-morph-node" transform="translate(178, 34)">
              <g class="svg-morph-node-inner">
                <circle
                  cx="52"
                  cy="44"
                  r="38"
                  fill="none"
                  stroke="#1E5A50"
                  stroke-width="1.2"
                  opacity="0.34"
                  class="morphism-pulse-ring"
                />
                <rect
                  width="104"
                  height="88"
                  rx="12"
                  fill="#1E5A50"
                />
                <text x="52" y="34" text-anchor="middle" class="svg-op-sym">
                  {{ activeMorphism.symbol }}
                </text>
                <text x="52" y="61" text-anchor="middle" class="svg-op-fn">
                  {{ activeMorphism.transformLabel }}
                </text>
              </g>
            </g>

            <!-- Arrow 2 -->
            <path
              d="M 290 78 L 322 78"
              stroke="#1E5A50"
              stroke-width="1.8"
              fill="none"
            />
            <polygon points="322,73 331,78 322,83" fill="#1E5A50" />

            <!-- Output Context Box -->
            <g class="svg-morph-node" transform="translate(334, 42)">
              <g class="svg-morph-node-inner">
                <rect
                  width="108"
                  height="72"
                  rx="10"
                  fill="rgba(30, 90, 80, 0.08)"
                  stroke="#1E5A50"
                  stroke-width="1.6"
                />
                <text x="54" y="25" text-anchor="middle" class="svg-caption-accent">输出上下文</text>
                <text x="54" y="51" text-anchor="middle" class="svg-code-accent">
                  {{ activeMorphism.outputBox }}
                </text>
              </g>
            </g>
          </svg>
        </div>

        <p class="studio-note">{{ activeMorphism.note }}</p>

        <div class="studio-footer">
          <div class="studio-expr">
            <span class="expr-prompt mono-num">ghci&gt;</span>
            <code class="expr-code">{{ activeMorphism.exampleCode }}</code>
            <span class="expr-result mono-num">→ {{ activeMorphism.exampleResult }}</span>
          </div>

          <button type="button" class="btn-secondary studio-run-btn" @click="runInGhci">
            <Play :size="14" />
            <span>在 GHCi 中试跑</span>
            <Terminal :size="14" />
          </button>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.hero-section {
  min-height: min(84dvh, 760px);
  display: flex;
  align-items: center;
  padding-block: clamp(2.5rem, 6vw, 4.75rem);
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(0, 0.96fr);
  gap: clamp(2rem, 5vw, 4.25rem);
  align-items: center;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.hero-title {
  font-family: var(--font-display);
  font-size: clamp(2.4rem, 4.6vw, 3.95rem);
  font-weight: 500;
  line-height: 1.14;
  letter-spacing: -0.024em;
  color: var(--ink-primary);
  margin-bottom: 1.45rem;
}

.inline-formula {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  vertical-align: 0.08em;
  margin-inline: 0.25rem;
  padding: 0.16em 0.48em;
  border-radius: 10px;
  border: 1px solid rgba(30, 90, 80, 0.28);
  background-color: var(--accent-soft);
  font-family: var(--font-mono);
  font-size: 0.42em;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--accent);
  line-height: 1.4;
}

.inline-formula-sym {
  color: var(--ink-primary);
}

.inline-formula-sep {
  opacity: 0.45;
}

.hero-lead {
  font-size: 1.04rem;
  line-height: 1.8;
  color: var(--ink-secondary);
  max-width: 58ch;
  margin-bottom: 2rem;
}

.hero-lead code {
  font-size: 0.9em;
  padding: 0.08rem 0.35rem;
  border-radius: 4px;
  background-color: var(--bg-elevated);
  color: var(--ink-primary);
}

.hero-cta-row {
  margin-bottom: 2.5rem;
}

.hero-cta {
  padding-inline: 1.65rem;
  min-height: 48px;
  font-size: 0.98rem;
}

.hero-index-strip {
  width: 100%;
  margin: 0;
  padding-top: 1.4rem;
  border-top: 1px solid var(--border-subtle);
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.25rem;
}

.index-item dt {
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: var(--accent);
  margin-bottom: 0.25rem;
}

.index-item dd {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.5;
  color: var(--ink-secondary);
}

/* Right studio card */
.hero-studio-card {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: clamp(1.15rem, 2.4vw, 1.65rem);
  box-shadow: var(--shadow-paper);
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
}

.studio-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.studio-kicker {
  font-size: 0.72rem;
  letter-spacing: 0.07em;
  color: var(--ink-muted);
}

.studio-tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.22rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
}

.studio-tab {
  min-height: 32px;
  padding: 0.25rem 0.65rem;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  transition: background-color 0.16s var(--ease-out-quart), color 0.16s var(--ease-out-quart);
}

.studio-tab--active {
  background-color: var(--bg-surface);
  color: var(--accent);
  box-shadow: 0 1px 2px rgba(24, 26, 31, 0.08);
}

.studio-signature {
  padding: 0.9rem 1rem;
  overflow-x: auto;
}

.sig-label {
  font-size: 0.72rem;
  color: rgba(230, 234, 240, 0.62);
  margin-bottom: 0.35rem;
}

.studio-signature code {
  font-size: 0.82rem;
  color: var(--ink-code);
  white-space: nowrap;
}

.studio-diagram {
  background-color: var(--bg-canvas);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.75rem;
}

.morphism-svg {
  width: 100%;
  height: auto;
  display: block;
}

.svg-caption {
  font-family: var(--font-sans);
  font-size: 11px;
  fill: #7C8290;
}

.svg-caption-accent {
  font-family: var(--font-sans);
  font-size: 11px;
  fill: #1E5A50;
  font-weight: 600;
}

.svg-code {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  fill: #181A1F;
}

.svg-code-accent {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  fill: #16443C;
}

.svg-op-sym {
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 700;
  fill: #FFFFFF;
}

.svg-op-fn {
  font-family: var(--font-mono);
  font-size: 10.5px;
  fill: rgba(255, 255, 255, 0.88);
}

.studio-note {
  font-size: 0.88rem;
  color: var(--ink-secondary);
  line-height: 1.65;
}

.studio-footer {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
}

.studio-expr {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem;
  padding: 0.6rem 0.75rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
  font-size: 0.8rem;
}

.expr-prompt {
  color: var(--accent);
  font-weight: 600;
}

.expr-code {
  color: var(--ink-primary);
  word-break: break-all;
}

.expr-result {
  margin-left: auto;
  color: var(--semantic-ok);
  font-weight: 600;
}

.studio-run-btn {
  width: 100%;
}

@media (max-width: 980px) {
  .hero-grid {
    grid-template-columns: 1fr;
  }

  .hero-section {
    min-height: auto;
  }
}

@media (max-width: 767px) {
  .inline-formula {
    display: inline-flex;
    margin-block: 0.35rem;
    margin-inline: 0;
  }

  .hero-index-strip {
    grid-template-columns: 1fr;
    gap: 0.85rem;
  }
}
</style>
