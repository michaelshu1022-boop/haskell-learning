<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { Film, Terminal, AlertCircle, Clock } from 'lucide-vue-next';
import type { AnimationAsset, AnimationId } from '../types/haskell';

const FALLBACK_MANIFEST: Record<AnimationId, AnimationAsset> = {
  'fold-reduction': {
    id: 'fold-reduction',
    title: 'Fold 归约树与 Thunk 空间演化',
    subtitle: "foldl vs foldl' vs foldr",
    description:
      "三幕直观对比左折叠 foldl 在堆上构造左嵌套 Thunk 链导致 O(n) 空间堆积、Data.List.foldl' 每步强制 WHNF 保持 O(1) 恒定空间，以及 foldr 右结合惰性构造。",
    videoUrl: '/animations/fold_reduction.mp4',
    scriptPath: 'manim_scenes/fold_reduction.py',
    durationLabel: '0:15',
    concepts: ['foldl Thunk 堆积', "foldl' 严格求值", 'foldr 右结合惰性流'],
    rendered: true,
  },
  'functor-applicative-monad': {
    id: 'functor-applicative-monad',
    title: 'Functor / Applicative / Monad 态射演化',
    subtitle: 'fmap (<$>) → (<*>) → (>>=)',
    description:
      '依次拆解 Functor 将纯函数 (+3) 提升进上下文盒（fmap）、Applicative 协调双盒 Just (+3) <*> Just 5，以及 Monad 通过 Kleisli 箭头展示双层嵌套与 join 展平的过程。',
    videoUrl: '/animations/functor_applicative_monad.mp4',
    scriptPath: 'manim_scenes/functor_applicative_monad.py',
    durationLabel: '0:16',
    concepts: ['fmap 上下文提升', '<*> 双盒应用', '>>= 与 join 展平'],
    rendered: true,
  },
  'zipper-navigation': {
    id: 'zipper-navigation',
    title: '二叉树 Zipper 焦点移动与 Breadcrumbs',
    subtitle: 'goLeft · goRight · goUp',
    description:
      '演示不可变二叉树中焦点框沿 goLeft、goRight 下潜并将父节点与兄弟子树压入 Breadcrumbs 栈，在焦点处 O(1) 修改后借 goUp 无损重建整树。',
    videoUrl: '/animations/zipper_navigation.mp4',
    scriptPath: 'manim_scenes/zipper_navigation.py',
    durationLabel: '0:13',
    concepts: ['Focus 子树焦点', 'Breadcrumbs 栈', 'goUp 不可变结构共享'],
    rendered: true,
  },
};

const GHCI_VERIFY_CODE: Record<AnimationId, { code: string; label: string }> = {
  'fold-reduction': {
    code: "foldl' (+) 0 [1..100]\n-- 对比右折叠在无限列表上的惰性构造：\ntake 6 (foldr (:) [] [1..])",
    label: 'Manim 动画验证 · Fold 归约',
  },
  'functor-applicative-monad': {
    code: 'Just 5 >>= \\x -> Just (x + 3)\n-- 对比 Applicative 双盒应用：\nJust (+3) <*> Just 5',
    label: 'Manim 动画验证 · Functor/Applicative/Monad',
  },
  'zipper-navigation': {
    code: 'let xs = [1, 2, 3, 4, 5]\n-- 列表 Zipper 模拟：(焦点与右侧, 左侧面包屑)\nlet goForward (x:xs, bs) = (xs, x:bs)\ngoForward (goForward (xs, []))',
    label: 'Manim 动画验证 · Zipper 面包屑',
  },
};

let manifestCachePromise: Promise<AnimationAsset[] | null> | null = null;

function loadManifestOnce(): Promise<AnimationAsset[] | null> {
  if (!manifestCachePromise) {
    manifestCachePromise = fetch('/animations/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<AnimationAsset[]>) : null))
      .catch(() => null);
  }
  return manifestCachePromise;
}

const props = defineProps<{
  animationId: AnimationId;
}>();

const emit = defineEmits<{
  (e: 'load-ghci', code: string, label?: string): void;
}>();

const loadedList = ref<AnimationAsset[] | null>(null);
const videoFailed = ref(false);

const asset = computed<AnimationAsset>(() => {
  const fromManifest = loadedList.value?.find((item) => item.id === props.animationId);
  return fromManifest ?? FALLBACK_MANIFEST[props.animationId];
});

const verifyPayload = computed(() => GHCI_VERIFY_CODE[props.animationId]);

watch(
  () => props.animationId,
  () => {
    videoFailed.value = false;
  },
);

onMounted(async () => {
  loadedList.value = await loadManifestOnce();
});

const handleVerifyInGhci = () => {
  emit('load-ghci', verifyPayload.value.code, verifyPayload.value.label);
};
</script>

<template>
  <figure class="manim-plate" :aria-label="`Manim 数学动画：${asset.title}`">
    <div class="plate-head">
      <div class="plate-meta">
        <span class="plate-kicker mono-num">
          <Film :size="13" :stroke-width="1.75" />
          <span>演算短片</span>
          <span class="dot-sep" aria-hidden="true">·</span>
          <Clock :size="12" />
          <span>{{ asset.durationLabel }}</span>
        </span>
        <h4 class="plate-title">{{ asset.title }}</h4>
        <p class="plate-subtitle mono-num">{{ asset.subtitle }}</p>
      </div>

      <button
        type="button"
        class="btn-secondary plate-ghci-btn"
        @click="handleVerifyInGhci"
      >
        <Terminal :size="14" />
        <span>在 GHCi 验证</span>
      </button>
    </div>

    <div class="video-frame">
      <video
        v-if="!videoFailed"
        :key="asset.videoUrl"
        class="manim-video"
        controls
        playsinline
        preload="metadata"
        :src="asset.videoUrl"
        @error="videoFailed = true"
      >
        当前浏览器不支持原生 HTML5 视频播放。
      </video>

      <div v-else class="video-fallback">
        <AlertCircle :size="20" />
        <p class="fallback-title">暂时无法加载 Manim 视频（{{ asset.videoUrl }}）</p>
        <p class="fallback-desc">
          你可以直接点击右上角「在 GHCi 验证」运行对应表达式，或确认静态资源目录已部署完整 MP4 文件。
        </p>
      </div>
    </div>

    <figcaption class="plate-caption">
      <p class="caption-desc">{{ asset.description }}</p>
      <div class="caption-concepts">
        <span
          v-for="tag in asset.concepts"
          :key="tag"
          class="concept-chip mono-num"
        >
          {{ tag }}
        </span>
      </div>
    </figcaption>
  </figure>
</template>

<style scoped>
.manim-plate {
  margin: 0;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
  box-shadow: var(--shadow-paper);
  overflow: hidden;
}

.plate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 1rem 1.25rem 0.9rem;
  border-bottom: 1px solid var(--border-subtle);
}

.plate-meta {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.plate-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  font-size: 0.71rem;
  letter-spacing: 0.06em;
  color: var(--accent);
  font-weight: 600;
}

.dot-sep {
  opacity: 0.45;
}

.plate-title {
  font-family: var(--font-display);
  font-size: 1.28rem;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink-primary);
}

.plate-subtitle {
  font-size: 0.78rem;
  color: var(--ink-muted);
}

.plate-ghci-btn {
  flex-shrink: 0;
}

.manim-plate button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.video-frame {
  background-color: var(--bg-code);
  aspect-ratio: 16 / 9;
  width: 100%;
  display: grid;
  place-items: center;
}

.manim-video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: #0e1014;
}

.video-fallback {
  padding: 2rem 1.5rem;
  text-align: center;
  color: var(--ink-code);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  max-width: 48ch;
}

.fallback-title {
  font-size: 0.92rem;
  font-weight: 600;
}

.fallback-desc {
  font-size: 0.82rem;
  color: var(--ink-code-muted);
  line-height: 1.6;
}

.plate-caption {
  padding: 0.95rem 1.25rem 1.1rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.caption-desc {
  font-size: 0.88rem;
  line-height: 1.72;
  color: var(--ink-secondary);
}

.caption-concepts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.concept-chip {
  font-size: 0.72rem;
  padding: 0.16rem 0.52rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background-color: var(--bg-elevated);
  color: var(--ink-secondary);
}
</style>
