<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { Film, Code2, Play, Pause, RotateCcw, Sparkles, Terminal, AlertCircle } from 'lucide-vue-next';
import { gsap } from 'gsap';
import type { AnimationAsset } from '../types/haskell';

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const defaultManifest: AnimationAsset[] = [
  {
    id: 'fold-reduction',
    title: 'Fold 归约树与 Thunk 空间演化',
    subtitle: "foldl vs foldl' vs foldr",
    description:
      '直观对比左折叠 foldl 构造左结合 Thunk 链导致的堆空间攀升、foldl\' 每步强制 WHNF 保持 O(1) 空间，以及 foldr 从外向内惰性展开的结构差异。',
    videoUrl: '/animations/fold_reduction.mp4',
    scriptPath: 'manim_scenes/fold_reduction.py',
    durationLabel: '0:16',
    concepts: ['foldl Thunk 堆积', "foldl' 严格求值", 'foldr 右结合惰性流'],
    rendered: false,
    fallbackReason: '正在加载本地 Manim 渲染清单，已启用交互式 GSAP + SVG 教学演示。',
  },
  {
    id: 'functor-applicative-monad',
    title: 'Functor / Applicative / Monad 态射演化',
    subtitle: 'fmap (<$>) → (<*>) → (>>=)',
    description:
      '三幕连续拆解纯函数提升进盒子、包裹函数与包裹值结合，以及 Kleisli 箭头如何通过 join 展平双层嵌套容器 Just (Just x)。',
    videoUrl: '/animations/functor_applicative_monad.mp4',
    scriptPath: 'manim_scenes/functor_applicative_monad.py',
    durationLabel: '0:18',
    concepts: ['fmap 上下文提升', '<*> 应用组合', '>>= 与 join 展平'],
    rendered: false,
    fallbackReason: '正在加载本地 Manim 渲染清单，已启用交互式 GSAP + SVG 教学演示。',
  },
  {
    id: 'zipper-navigation',
    title: '二叉树 Zipper 焦点移动与 Breadcrumbs',
    subtitle: 'goLeft · goRight · goUp',
    description:
      '演示不可变二叉树中焦点框下潜时如何把沿途父节点与兄弟子树记录进 Breadcrumbs 栈，并在 goUp 时 O(1) 不可变重建树结构。',
    videoUrl: '/animations/zipper_navigation.mp4',
    scriptPath: 'manim_scenes/zipper_navigation.py',
    durationLabel: '0:14',
    concepts: ['Focus 子树焦点', 'Breadcrumbs 栈', '不可变结构共享'],
    rendered: false,
    fallbackReason: '正在加载本地 Manim 渲染清单，已启用交互式 GSAP + SVG 教学演示。',
  },
];

const assets = ref<AnimationAsset[]>(defaultManifest);
const activeId = ref<string>(defaultManifest[0].id);
const videoErrors = ref<Record<string, boolean>>({});
const viewMode = ref<'video' | 'interactive'>('video');

// Interactive GSAP+SVG fallback stage state
const stageStep = ref(0);
const isPlaying = ref(false);
const svgStageRef = ref<HTMLElement | null>(null);
let playTimer: ReturnType<typeof setInterval> | null = null;

const activeAsset = computed(
  () => assets.value.find((item) => item.id === activeId.value) ?? assets.value[0]
);

const canShowVideo = computed(() => {
  const asset = activeAsset.value;
  return Boolean(asset && asset.rendered && !videoErrors.value[asset.id]);
});

const effectiveMode = computed<'video' | 'interactive'>(() => {
  if (!canShowVideo.value) return 'interactive';
  return viewMode.value;
});

const sceneDemoCode: Record<string, { code: string; label: string }> = {
  'fold-reduction': {
    code: 'foldl (-) 0 [1,2,3,4]',
    label: 'Manim 对应代码: Fold 归约',
  },
  'functor-applicative-monad': {
    code: 'Just 5 >>= \\x -> Just (x * 2)',
    label: 'Manim 对应代码: Monad 链',
  },
  'zipper-navigation': {
    code: 'let (focus, crumbs) = ([3,4], [2,1]) in (head focus, crumbs)',
    label: 'Manim 对应代码: Zipper 焦点',
  },
};

const fallbackFrames: Record<string, { title: string; caption: string; expr: string }[]> = {
  'fold-reduction': [
    {
      title: '步骤 1：foldl 惰性构造第一层 Thunk',
      caption: '左折叠尚未计算 (0 + 1)，仅在堆上分配一个延迟表达式节点。',
      expr: 'foldl (+) (0 + 1) [2, 3]',
    },
    {
      title: '步骤 2：Thunk 链继续加深（空间堆积）',
      caption: '遍历整个列表前不会强制求值，堆中形成左嵌套 Thunk 塔。',
      expr: '(((0 + 1) + 2) + 3)',
    },
    {
      title: "步骤 3：对比 foldl' 严格求值（O(1) 空间）",
      caption: "foldl' 使用 seq 在每一步把累加器规约至 WHNF：0 → 1 → 3 → 6。",
      expr: "foldl' (+) 0 [1,2,3]  ==>  6",
    },
    {
      title: '步骤 4：foldr 右结合与惰性流式消费',
      caption: '构造子 (:) 在最外层立即可见，因此可用于无限列表 [1..]。',
      expr: '1 : (2 : (3 : []))',
    },
  ],
  'functor-applicative-monad': [
    {
      title: '第一幕：Functor — fmap (+3) (Just 5)',
      caption: '将普通函数 (+3) 提升进入上下文盒内运算，盒子外层保持不变。',
      expr: '(+3) <$> Just 5  ==>  Just 8',
    },
    {
      title: '第二幕：Applicative — Just (+3) <*> Just 5',
      caption: '函数与值都位于上下文盒中，<*> 协调两个盒子并应用内部函数。',
      expr: 'Just (+3) <*> Just 5  ==>  Just 8',
    },
    {
      title: '第三幕：为何 fmap 会产生双层盒子？',
      caption: 'safeHalf :: Int -> Maybe Int 用 fmap 映射会得到 Just (Just 3)。',
      expr: 'fmap safeHalf (Just 6)  ==>  Just (Just 3)',
    },
    {
      title: '第四幕：Monad (>>=) 通过 join 自动展平',
      caption: 'bind 等价于 join (fmap f m)，确保连续管道始终保持单层 Maybe。',
      expr: 'Just 6 >>= safeHalf  ==>  Just 3',
    },
  ],
  'zipper-navigation': [
    {
      title: '初始状态：焦点位于根节点 8',
      caption: 'Breadcrumbs 栈为空 []，完整树位于焦点中。',
      expr: '(Node 8 (Node 3 ..) (Node 10 ..), [])',
    },
    {
      title: '执行 goLeft：焦点下潜至左子树 3',
      caption: '原根节点 8 与右子树 10 被打包为 LeftCrumb 压入 Breadcrumbs 栈。',
      expr: '(Node 3 (Leaf 1) (Leaf 6), [LeftCrumb 8 (Node 10 ..)])',
    },
    {
      title: '执行 goRight：焦点下潜至节点 6',
      caption: '再压入 RightCrumb 3 (Leaf 1)，所有修改焦点操作均为 O(1) 不可变。',
      expr: '(Leaf 6, [RightCrumb 3 (Leaf 1), LeftCrumb 8 (Node 10 ..)])',
    },
    {
      title: '执行 goUp：沿 Breadcrumbs 无损重建',
      caption: '弹出栈顶碎屑并与新焦点拼接，未受影响的兄弟子树直接共享内存。',
      expr: 'goUp ==> (Node 3 (Leaf 1) (Leaf 99), [LeftCrumb 8 ..])',
    },
  ],
};

const currentFrames = computed(
  () => fallbackFrames[activeId.value] ?? fallbackFrames['fold-reduction']
);

const currentFrame = computed(
  () => currentFrames.value[stageStep.value % currentFrames.value.length]
);

const stopPlayback = () => {
  isPlaying.value = false;
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
  }
};

const togglePlay = () => {
  if (isPlaying.value) {
    stopPlayback();
    return;
  }
  isPlaying.value = true;
  playTimer = setInterval(() => {
    stageStep.value = (stageStep.value + 1) % currentFrames.value.length;
  }, 2400);
};

const resetStage = () => {
  stopPlayback();
  stageStep.value = 0;
};

const selectAsset = (id: string) => {
  stopPlayback();
  activeId.value = id;
  stageStep.value = 0;
};

const onVideoError = (id: string) => {
  videoErrors.value[id] = true;
};

let stageTween: gsap.core.Tween | null = null;

const killStageTweens = () => {
  stageTween?.kill();
  stageTween = null;
  if (svgStageRef.value) {
    const nodes = svgStageRef.value.querySelectorAll('.stage-anim-node');
    if (nodes.length > 0) {
      gsap.killTweensOf(nodes);
    }
  }
};

watch([stageStep, activeId, effectiveMode], async () => {
  killStageTweens();
  await nextTick();
  if (effectiveMode.value !== 'interactive' || !svgStageRef.value) return;

  const animated = svgStageRef.value.querySelectorAll('.stage-anim-node');
  if (animated.length === 0) return;

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    gsap.set(animated, { y: 0, opacity: 1 });
    return;
  }

  gsap.killTweensOf(animated);
  stageTween = gsap.fromTo(
    animated,
    { y: 7, opacity: 0.35 },
    {
      y: 0,
      opacity: 1,
      duration: 0.38,
      stagger: 0.05,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    }
  );
});

onUnmounted(() => {
  stopPlayback();
  killStageTweens();
});

onMounted(async () => {
  try {
    const res = await fetch('/animations/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as AnimationAsset[];
      if (Array.isArray(data) && data.length > 0) {
        assets.value = data;
        if (!data.some((d) => d.id === activeId.value)) {
          activeId.value = data[0].id;
        }
      }
    }
  } catch {
    // Keep graceful fallback manifest
  }
});

const runRelatedCode = () => {
  const entry = sceneDemoCode[activeId.value] ?? sceneDemoCode['fold-reduction'];
  emit('load-ghci', entry.code, entry.label);
};
</script>

<template>
  <section id="animations" class="section-block">
    <div class="container">
      <div class="section-header">
        <div>
          <p class="section-eyebrow">MANIM COMMUNITY · MATHEMATICAL MOTION</p>
          <h2 class="section-title">Manim 动画剧场</h2>
        </div>
        <p class="section-lead">
          针对最容易混淆的树归约、上下文展平与不可变焦点移动，使用 Manim Community
          渲染无 LaTeX 高清教学短片，并内置同步交互式 GSAP + SVG 帧步进图解，确保离线也可逐帧观察。
        </p>
      </div>

      <div class="theatre-layout">
        <!-- Left playlist rail -->
        <div class="playlist-rail" role="tablist" aria-label="选择教学动画">
          <button
            v-for="(item, idx) in assets"
            :key="item.id"
            type="button"
            role="tab"
            class="playlist-item"
            :class="{ 'playlist-item--active': item.id === activeAsset.id }"
            :aria-selected="item.id === activeAsset.id"
            @click="selectAsset(item.id)"
          >
            <div class="playlist-top">
              <span class="mono-num playlist-idx">0{{ idx + 1 }}</span>
              <span class="playlist-status">
                <span
                  class="status-dot"
                  :class="
                    item.rendered && !videoErrors[item.id] ? 'status-dot--ok' : 'status-dot--svg'
                  "
                />
                <span>{{
                  item.rendered && !videoErrors[item.id] ? `MP4 · ${item.durationLabel}` : 'GSAP + SVG'
                }}</span>
              </span>
            </div>
            <strong class="playlist-title">{{ item.title }}</strong>
            <span class="playlist-sub mono-num">{{ item.subtitle }}</span>
            <div class="playlist-tags">
              <span v-for="concept in item.concepts" :key="concept" class="playlist-tag">
                {{ concept }}
              </span>
            </div>
          </button>
        </div>

        <!-- Right main stage -->
        <div class="theatre-stage">
          <div class="stage-bar">
            <div class="stage-bar-info">
              <h3 class="stage-title">{{ activeAsset.title }}</h3>
              <span class="stage-script mono-num">
                <Code2 :size="13" />
                <span>{{ activeAsset.scriptPath }}</span>
              </span>
            </div>

            <div class="stage-bar-controls">
              <div v-if="canShowVideo" class="mode-switch" role="group" aria-label="切换播放模式">
                <button
                  type="button"
                  class="mode-btn"
                  :class="{ 'mode-btn--active': viewMode === 'video' }"
                  @click="viewMode = 'video'"
                >
                  <Film :size="13" />
                  <span>Manim 视频</span>
                </button>
                <button
                  type="button"
                  class="mode-btn"
                  :class="{ 'mode-btn--active': viewMode === 'interactive' }"
                  @click="viewMode = 'interactive'"
                >
                  <Sparkles :size="13" />
                  <span>GSAP 逐帧图解</span>
                </button>
              </div>

              <button type="button" class="btn-secondary stage-ghci-btn" @click="runRelatedCode">
                <Terminal :size="14" />
                <span>在 GHCi 中验证</span>
              </button>
            </div>
          </div>

          <!-- Video player mode -->
          <div v-if="effectiveMode === 'video'" class="video-frame">
            <video
              :key="activeAsset.videoUrl"
              class="manim-video"
              controls
              playsinline
              preload="metadata"
              :src="activeAsset.videoUrl"
              @error="onVideoError(activeAsset.id)"
            >
              您的浏览器不支持 HTML5 视频播放。
            </video>
          </div>

          <!-- GSAP + SVG Interactive Fallback Stage -->
          <div v-else ref="svgStageRef" class="interactive-stage">
            <div v-if="!canShowVideo && activeAsset.fallbackReason" class="fallback-notice">
              <AlertCircle :size="15" />
              <span>{{ activeAsset.fallbackReason }}（已保留 Manim 源码：{{ activeAsset.scriptPath }}）</span>
            </div>

            <div class="svg-canvas-box">
              <!-- Scene 1: Fold Reduction -->
              <svg
                v-if="activeAsset.id === 'fold-reduction'"
                viewBox="0 0 680 250"
                class="stage-svg"
                role="img"
                aria-label="Fold 归约树与 Thunk 演化图解"
              >
                <text x="24" y="30" class="s-kicker">
                  {{ stageStep < 2 ? 'foldl (+) 0 [1,2,3] — 堆上 Thunk 堆积' : stageStep === 2 ? "foldl' (+) 0 [1,2,3] — 严格 WHNF" : 'foldr (:) [] [1,2,3] — 右结合流式构造' }}
                </text>

                <!-- Step 0-1: Thunk pile -->
                <g v-if="stageStep === 0" class="stage-anim-node">
                  <rect x="44" y="76" width="160" height="58" rx="10" fill="#FFFFFF" stroke="#A85722" stroke-dasharray="5 4" stroke-width="1.8" />
                  <text x="124" y="102" text-anchor="middle" class="s-warn">Thunk #1</text>
                  <text x="124" y="122" text-anchor="middle" class="s-mono">(0 + 1)</text>
                  <path d="M 212 105 L 278 105" stroke="#525866" stroke-width="1.5" />
                  <rect x="284" y="76" width="160" height="58" rx="10" fill="#EFECE5" stroke="rgba(24,26,31,0.2)" />
                  <text x="364" y="110" text-anchor="middle" class="s-mono">待处理: [2, 3]</text>
                </g>

                <g v-else-if="stageStep === 1" class="stage-anim-node">
                  <rect x="28" y="64" width="136" height="54" rx="10" fill="#FFFFFF" stroke="#A85722" stroke-dasharray="5 4" stroke-width="1.8" />
                  <text x="96" y="96" text-anchor="middle" class="s-mono">(0 + 1)</text>
                  <path d="M 164 91 L 194 91" stroke="#A85722" stroke-width="1.6" />
                  <rect x="196" y="64" width="170" height="54" rx="10" fill="#FFFFFF" stroke="#A85722" stroke-dasharray="5 4" stroke-width="1.8" />
                  <text x="281" y="96" text-anchor="middle" class="s-mono">((0 + 1) + 2)</text>
                  <path d="M 366 91 L 396 91" stroke="#A85722" stroke-width="1.6" />
                  <rect x="398" y="64" width="248" height="54" rx="10" fill="rgba(168,87,34,0.1)" stroke="#A85722" stroke-width="2" />
                  <text x="522" y="96" text-anchor="middle" class="s-mono-bold">(((0 + 1) + 2) + 3)</text>
                  <text x="340" y="162" text-anchor="middle" class="s-warn">堆空间 O(n)：所有未求值闭包堆积至列表末尾才爆栈归约</text>
                </g>

                <g v-else-if="stageStep === 2" class="stage-anim-node">
                  <rect x="44" y="74" width="110" height="56" rx="10" fill="rgba(38,106,74,0.12)" stroke="#266A4A" stroke-width="1.8" />
                  <text x="99" y="108" text-anchor="middle" class="s-ok-mono">acc = 0</text>
                  <path d="M 158 102 L 198 102" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="202" y="74" width="110" height="56" rx="10" fill="rgba(38,106,74,0.12)" stroke="#266A4A" stroke-width="1.8" />
                  <text x="257" y="108" text-anchor="middle" class="s-ok-mono">acc' = 1</text>
                  <path d="M 316 102 L 356 102" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="360" y="74" width="110" height="56" rx="10" fill="rgba(38,106,74,0.12)" stroke="#266A4A" stroke-width="1.8" />
                  <text x="415" y="108" text-anchor="middle" class="s-ok-mono">acc' = 3</text>
                  <path d="M 474 102 L 514 102" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="518" y="74" width="118" height="56" rx="10" fill="#1E5A50" />
                  <text x="577" y="108" text-anchor="middle" class="s-white-mono">WHNF: 6</text>
                  <text x="340" y="172" text-anchor="middle" class="s-ok">seq 强制每步归约累加器，恒定 O(1) 空间</text>
                </g>

                <g v-else class="stage-anim-node">
                  <rect x="52" y="66" width="128" height="58" rx="10" fill="#1E5A50" />
                  <text x="116" y="101" text-anchor="middle" class="s-white-mono">1 : &lt;rest&gt;</text>
                  <path d="M 184 95 L 234 95" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="238" y="66" width="136" height="58" rx="10" fill="rgba(30,90,80,0.1)" stroke="#1E5A50" stroke-width="1.8" />
                  <text x="306" y="101" text-anchor="middle" class="s-mono-bold">2 : &lt;rest&gt;</text>
                  <path d="M 378 95 L 428 95" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="432" y="66" width="190" height="58" rx="10" fill="#FFFFFF" stroke="#2D5A88" stroke-dasharray="5 4" stroke-width="1.8" />
                  <text x="527" y="101" text-anchor="middle" class="s-info-mono">3 : &lt;按需展开&gt;</text>
                  <text x="340" y="170" text-anchor="middle" class="s-info">外层构造子立即可被 take 消费，支持惰性无限列表与短路</text>
                </g>
              </svg>

              <!-- Scene 2: Functor / Applicative / Monad -->
              <svg
                v-else-if="activeAsset.id === 'functor-applicative-monad'"
                viewBox="0 0 680 250"
                class="stage-svg"
                role="img"
                aria-label="Functor, Applicative 与 Monad 态射演变"
              >
                <text x="24" y="30" class="s-kicker">{{ currentFrame.title }}</text>

                <g v-if="stageStep === 0" class="stage-anim-node">
                  <rect x="48" y="70" width="144" height="74" rx="12" fill="#FFFFFF" stroke="#181A1F" stroke-width="1.6" />
                  <text x="120" y="96" text-anchor="middle" class="s-muted">Functor f a</text>
                  <text x="120" y="124" text-anchor="middle" class="s-mono-bold">Just 5</text>
                  <path d="M 200 107 L 266 107" stroke="#1E5A50" stroke-width="2" />
                  <rect x="270" y="70" width="140" height="74" rx="12" fill="#1E5A50" />
                  <text x="340" y="100" text-anchor="middle" class="s-white-mono">fmap (+3)</text>
                  <text x="340" y="124" text-anchor="middle" class="s-white-sub">纯函数入盒</text>
                  <path d="M 416 107 L 482 107" stroke="#1E5A50" stroke-width="2" />
                  <rect x="486" y="70" width="144" height="74" rx="12" fill="rgba(30,90,80,0.1)" stroke="#1E5A50" stroke-width="2" />
                  <text x="558" y="96" text-anchor="middle" class="s-ok">f b</text>
                  <text x="558" y="124" text-anchor="middle" class="s-mono-bold">Just 8</text>
                </g>

                <g v-else-if="stageStep === 1" class="stage-anim-node">
                  <rect x="38" y="54" width="160" height="58" rx="10" fill="#FFFFFF" stroke="#2D5A88" stroke-width="1.8" />
                  <text x="118" y="88" text-anchor="middle" class="s-info-mono">Just (+3)</text>
                  <rect x="38" y="132" width="160" height="58" rx="10" fill="#FFFFFF" stroke="#181A1F" stroke-width="1.6" />
                  <text x="118" y="166" text-anchor="middle" class="s-mono-bold">Just 5</text>
                  <path d="M 204 83 L 274 118 M 204 161 L 274 128" stroke="#1E5A50" stroke-width="1.8" />
                  <rect x="278" y="84" width="124" height="76" rx="12" fill="#1E5A50" />
                  <text x="340" y="128" text-anchor="middle" class="s-white-mono">&lt;*&gt;</text>
                  <path d="M 408 122 L 478 122" stroke="#1E5A50" stroke-width="2" />
                  <rect x="484" y="84" width="150" height="76" rx="12" fill="rgba(30,90,80,0.1)" stroke="#1E5A50" stroke-width="2" />
                  <text x="559" y="128" text-anchor="middle" class="s-mono-bold">Just 8</text>
                </g>

                <g v-else-if="stageStep === 2" class="stage-anim-node">
                  <rect x="48" y="70" width="144" height="74" rx="12" fill="#FFFFFF" stroke="#181A1F" stroke-width="1.6" />
                  <text x="120" y="114" text-anchor="middle" class="s-mono-bold">Just 6</text>
                  <path d="M 198 107 L 266 107" stroke="#A85722" stroke-width="2" />
                  <rect x="270" y="70" width="146" height="74" rx="12" fill="rgba(168,87,34,0.12)" stroke="#A85722" stroke-width="1.8" />
                  <text x="343" y="102" text-anchor="middle" class="s-warn">fmap safeHalf</text>
                  <text x="343" y="124" text-anchor="middle" class="s-muted">a → Maybe b</text>
                  <path d="M 422 107 L 462 107" stroke="#A85722" stroke-width="2" />
                  <rect x="466" y="54" width="182" height="108" rx="14" fill="rgba(168,87,34,0.08)" stroke="#A85722" stroke-dasharray="5 4" stroke-width="1.8" />
                  <rect x="492" y="82" width="130" height="60" rx="10" fill="#FFFFFF" stroke="#A85722" stroke-width="1.6" />
                  <text x="557" y="72" text-anchor="middle" class="s-warn">外层 Just (</text>
                  <text x="557" y="118" text-anchor="middle" class="s-mono-bold">Just 3</text>
                </g>

                <g v-else class="stage-anim-node">
                  <rect x="40" y="70" width="130" height="74" rx="12" fill="#FFFFFF" stroke="#181A1F" stroke-width="1.6" />
                  <text x="105" y="114" text-anchor="middle" class="s-mono-bold">Just 6</text>
                  <path d="M 176 107 L 222 107" stroke="#1E5A50" stroke-width="2" />
                  <rect x="226" y="64" width="212" height="86" rx="12" fill="#1E5A50" />
                  <text x="332" y="100" text-anchor="middle" class="s-white-mono">&gt;&gt;= safeHalf</text>
                  <text x="332" y="126" text-anchor="middle" class="s-white-sub">fmap + join 展平嵌套</text>
                  <path d="M 444 107 L 496 107" stroke="#1E5A50" stroke-width="2" />
                  <rect x="500" y="70" width="142" height="74" rx="12" fill="rgba(38,106,74,0.12)" stroke="#266A4A" stroke-width="2" />
                  <text x="571" y="96" text-anchor="middle" class="s-ok">单层 m b</text>
                  <text x="571" y="124" text-anchor="middle" class="s-mono-bold">Just 3</text>
                </g>
              </svg>

              <!-- Scene 3: Zipper Navigation -->
              <svg
                v-else
                viewBox="0 0 680 250"
                class="stage-svg"
                role="img"
                aria-label="二叉树 Zipper 焦点与 Breadcrumbs 演进"
              >
                <text x="24" y="30" class="s-kicker">{{ currentFrame.title }}</text>

                <!-- Tree edges -->
                <line x1="190" y1="68" x2="120" y2="128" stroke="rgba(24,26,31,0.28)" stroke-width="1.8" />
                <line x1="190" y1="68" x2="260" y2="128" stroke="rgba(24,26,31,0.28)" stroke-width="1.8" />
                <line x1="120" y1="128" x2="78" y2="190" stroke="rgba(24,26,31,0.28)" stroke-width="1.8" />
                <line x1="120" y1="128" x2="162" y2="190" stroke="rgba(24,26,31,0.28)" stroke-width="1.8" />

                <!-- Nodes -->
                <g class="stage-anim-node">
                  <circle
                    cx="190"
                    cy="68"
                    r="21"
                    :fill="stageStep === 0 ? '#1E5A50' : '#FFFFFF'"
                    :stroke="stageStep === 0 ? '#1E5A50' : 'rgba(24,26,31,0.35)'"
                    stroke-width="2"
                  />
                  <text x="190" y="74" text-anchor="middle" :class="stageStep === 0 ? 's-white-mono' : 's-mono-bold'">8</text>

                  <circle
                    cx="120"
                    cy="128"
                    r="21"
                    :fill="stageStep === 1 || stageStep === 3 ? '#1E5A50' : '#FFFFFF'"
                    :stroke="stageStep === 1 || stageStep === 3 ? '#1E5A50' : 'rgba(24,26,31,0.35)'"
                    stroke-width="2"
                  />
                  <text x="120" y="134" text-anchor="middle" :class="stageStep === 1 || stageStep === 3 ? 's-white-mono' : 's-mono-bold'">3</text>

                  <circle cx="260" cy="128" r="21" fill="#EFECE5" stroke="rgba(24,26,31,0.25)" stroke-width="1.6" />
                  <text x="260" y="134" text-anchor="middle" class="s-mono">10</text>

                  <circle cx="78" cy="190" r="19" fill="#EFECE5" stroke="rgba(24,26,31,0.25)" stroke-width="1.6" />
                  <text x="78" y="195" text-anchor="middle" class="s-mono">1</text>

                  <circle
                    cx="162"
                    cy="190"
                    r="19"
                    :fill="stageStep === 2 ? '#1E5A50' : stageStep === 3 ? 'rgba(38,106,74,0.16)' : '#FFFFFF'"
                    :stroke="stageStep === 2 ? '#1E5A50' : stageStep === 3 ? '#266A4A' : 'rgba(24,26,31,0.35)'"
                    stroke-width="2"
                  />
                  <text x="162" y="195" text-anchor="middle" :class="stageStep === 2 ? 's-white-mono' : 's-mono-bold'">
                    {{ stageStep === 3 ? '99' : '6' }}
                  </text>
                </g>

                <!-- Breadcrumbs panel -->
                <g transform="translate(350, 52)">
                  <g class="stage-anim-node">
                    <rect width="296" height="162" rx="12" fill="#FFFFFF" stroke="rgba(24,26,31,0.16)" />
                    <text x="16" y="26" class="s-kicker">BREADCRUMBS STACK</text>

                    <text v-if="stageStep === 0" x="16" y="64" class="s-muted">[] — 位于根节点，尚无历史路径</text>

                    <g v-if="stageStep >= 1">
                      <rect x="16" y="42" width="264" height="44" rx="8" fill="rgba(45,90,136,0.1)" stroke="#2D5A88" />
                      <text x="28" y="69" class="s-info-mono">LeftCrumb 8 (Tree 10)</text>
                    </g>

                    <g v-if="stageStep === 2">
                      <rect x="16" y="96" width="264" height="44" rx="8" fill="rgba(30,90,80,0.12)" stroke="#1E5A50" />
                      <text x="28" y="123" class="s-mono-bold">RightCrumb 3 (Leaf 1)</text>
                    </g>

                    <text v-if="stageStep === 3" x="16" y="122" class="s-ok">已弹出 RightCrumb，合并新值 99</text>
                  </g>
                </g>
              </svg>
            </div>

            <div class="stage-caption-row">
              <div class="stage-caption-text">
                <p>{{ currentFrame.caption }}</p>
                <code class="stage-expr code-surface">{{ currentFrame.expr }}</code>
              </div>

              <div class="stage-step-controls">
                <button type="button" class="btn-secondary step-ctrl-btn" @click="togglePlay">
                  <Pause v-if="isPlaying" :size="14" />
                  <Play v-else :size="14" />
                  <span>{{ isPlaying ? '暂停' : '自动播放' }}</span>
                </button>
                <button type="button" class="btn-ghost step-ctrl-btn" @click="resetStage">
                  <RotateCcw :size="14" />
                  <span>重置</span>
                </button>
                <div class="step-dots" role="tablist" aria-label="选择演示步骤">
                  <button
                    v-for="(_, idx) in currentFrames"
                    :key="idx"
                    type="button"
                    class="step-dot-btn mono-num"
                    :class="{ 'step-dot-btn--active': stageStep === idx }"
                    @click="
                      stopPlayback();
                      stageStep = idx;
                    "
                  >
                    {{ idx + 1 }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <p class="stage-description">{{ activeAsset.description }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.theatre-layout {
  display: grid;
  grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}

.playlist-rail {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.playlist-item {
  width: 100%;
  text-align: left;
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  transition: border-color 0.16s, background-color 0.16s, transform 0.12s;
}

.playlist-item:hover {
  border-color: var(--border-strong);
}

.playlist-item--active {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.playlist-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.playlist-idx {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--accent);
}

.playlist-status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.status-dot--ok {
  background-color: var(--semantic-ok);
}

.status-dot--svg {
  background-color: var(--semantic-info);
}

.playlist-title {
  font-size: 0.96rem;
  color: var(--ink-primary);
  line-height: 1.38;
}

.playlist-sub {
  font-size: 0.78rem;
  color: var(--ink-secondary);
}

.playlist-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.3rem;
}

.playlist-tag {
  font-size: 0.72rem;
  padding: 0.12rem 0.48rem;
  border-radius: 4px;
  background-color: var(--bg-canvas);
  border: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
}

/* Main stage */
.theatre-stage {
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: clamp(1.1rem, 2.5vw, 1.6rem);
  box-shadow: var(--shadow-paper);
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  min-width: 0;
}

.stage-bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.stage-title {
  font-size: 1.15rem;
  font-weight: 600;
}

.stage-script {
  margin-top: 0.22rem;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.stage-bar-controls {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.mode-switch {
  display: inline-flex;
  padding: 0.2rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-elevated);
}

.mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 32px;
  padding: 0.25rem 0.65rem;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 500;
}

.mode-btn--active {
  background-color: var(--bg-surface);
  color: var(--accent);
  box-shadow: 0 1px 2px rgba(24, 26, 31, 0.08);
}

.stage-ghci-btn {
  min-height: 36px;
  padding: 0.35rem 0.8rem;
  font-size: 0.8rem;
}

.video-frame {
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
}

.manim-video {
  width: 100%;
  display: block;
  aspect-ratio: 16 / 9;
  background-color: var(--bg-canvas);
}

.interactive-stage {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.fallback-notice {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius-sm);
  background-color: var(--semantic-info-soft);
  color: var(--semantic-info);
  font-size: 0.8rem;
}

.svg-canvas-box {
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-canvas);
  padding: 0.8rem;
}

.stage-svg {
  width: 100%;
  height: auto;
  display: block;
}

.s-kicker {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  fill: #1E5A50;
}

.s-mono {
  font-family: var(--font-mono);
  font-size: 13px;
  fill: #181A1F;
}

.s-mono-bold {
  font-family: var(--font-mono);
  font-size: 13.5px;
  font-weight: 600;
  fill: #181A1F;
}

.s-white-mono {
  font-family: var(--font-mono);
  font-size: 13.5px;
  font-weight: 600;
  fill: #FFFFFF;
}

.s-white-sub {
  font-family: var(--font-sans);
  font-size: 11px;
  fill: rgba(255, 255, 255, 0.86);
}

.s-warn {
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  fill: #A85722;
}

.s-ok {
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  fill: #266A4A;
}

.s-ok-mono {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  fill: #266A4A;
}

.s-info {
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  fill: #2D5A88;
}

.s-info-mono {
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 600;
  fill: #2D5A88;
}

.s-muted {
  font-family: var(--font-sans);
  font-size: 11.5px;
  fill: #7C8290;
}

.stage-caption-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding-top: 0.35rem;
}

.stage-caption-text {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  flex: 1;
  min-width: 220px;
}

.stage-caption-text p {
  font-size: 0.88rem;
  color: var(--ink-secondary);
}

.stage-expr {
  display: inline-block;
  padding: 0.45rem 0.75rem;
  font-size: 0.8rem;
  align-self: flex-start;
  max-width: 100%;
  overflow-x: auto;
}

.stage-step-controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.step-ctrl-btn {
  min-height: 36px;
  padding: 0.35rem 0.75rem;
  font-size: 0.8rem;
}

.step-dots {
  display: inline-flex;
  gap: 0.3rem;
}

.step-dot-btn {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background-color: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.78rem;
  font-weight: 600;
}

.step-dot-btn--active {
  background-color: var(--accent);
  border-color: var(--accent);
  color: var(--bg-surface);
}

.stage-description {
  font-size: 0.9rem;
  color: var(--ink-secondary);
  line-height: 1.7;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-subtle);
}

@media (max-width: 980px) {
  .theatre-layout {
    grid-template-columns: 1fr;
  }
}
</style>
