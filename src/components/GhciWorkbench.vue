<script lang="ts">
export interface IncomingGhciCode {
  code: string;
  label?: string;
  nonce: number;
}

// Shared across drawer remounts so a dispatched nonce executes once
// even when GhciWorkbench mounts lazily.
let lastHandledIncomingNonce = 0;
</script>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import {
  Terminal,
  Play,
  Code2,
  Trash2,
  X,
  RefreshCw,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Info,
  RotateCcw,
  Cpu,
  Globe,
  Laptop,
  AlertTriangle,
  CornerDownLeft,
  Sparkles,
} from 'lucide-vue-next';
import {
  ENGINE_META,
  probeGhciHealth,
  getEffectiveEngine,
  evaluateHaskell,
  resetOfflineSession,
  type GhciCommand,
  type GhciEngineMode,
  type GhciEvalResult,
  type GhciHealthStatus,
  type GhciPreferredMode,
} from '../services/ghciEngine';
import { PRELUDE_COMPLETIONS } from '../data/studioWorkspace';
import HaskellEditor from './studio/HaskellEditor.vue';

const DRAWER_SESSION_ID = 'drawer';

type SessionAwareEval = (
  rawCode: string,
  options: {
    command?: GhciCommand;
    preferredMode?: GhciPreferredMode;
    health?: GhciHealthStatus;
    sessionId?: string;
  },
) => Promise<GhciEvalResult>;

type SessionAwareReset = (sessionId?: string) => void;

const evalInDrawerSession = evaluateHaskell as SessionAwareEval;
const resetDrawerSession = resetOfflineSession as SessionAwareReset;

interface ReplEntry {
  id: number;
  code: string;
  label?: string;
  command: GhciCommand;
  ok: boolean;
  stdout: string;
  stderr: string;
  inferredType?: string;
  engine: GhciEngineMode;
  ghcVersion?: string;
  elapsedMs: number;
  fallbackNotice?: string;
}

const props = defineProps<{
  open: boolean;
  incomingCode?: IncomingGhciCode | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void;
  (e: 'open-in-workbench', code: string, label?: string): void;
}>();

interface HaskellEditorHandle {
  focus: () => void;
  insertAtCursor: (text: string) => void;
}

const PRESET_CHIPS: { label: string; code: string; command?: GhciCommand }[] = [
  { label: 'foldl (-) 0 [1..4]', code: 'foldl (-) 0 [1..4]' },
  { label: 'take 6 (foldr (:) [] [1..])', code: 'take 6 (foldr (:) [] [1..])' },
  { label: 'Just 5 >>= \\x -> Just (x * 2)', code: 'Just 5 >>= \\x -> Just (x * 2)' },
  { label: '[(*2), (+10)] <*> [1,2,3]', code: '[(*2), (+10)] <*> [1, 2, 3]' },
  { label: ':t foldr', code: ':t foldr', command: 'type' },
  { label: ':t (>>=)', code: ':t (>>=)', command: 'type' },
  { label: ':k Maybe', code: ':k Maybe', command: 'kind' },
  { label: ':info Monad', code: ':info Monad', command: 'info' },
];

const STARTER_EXAMPLES: {
  tag: string;
  code: string;
  desc: string;
  command?: GhciCommand;
}[] = [
  {
    tag: '表达式求值',
    code: 'take 6 (foldr (:) [] [1..])',
    desc: '在无限列表上惰性右折叠，按需取前 6 项',
  },
  {
    tag: '类型推导 :t',
    code: ':t foldr',
    desc: '查看右折叠的多态类型签名与 Foldable 约束',
    command: 'type',
  },
  {
    tag: 'Kind 查询 :k',
    code: ':k Maybe',
    desc: '检查类型构造子 Maybe 的高阶 Kind',
    command: 'kind',
  },
  {
    tag: '定义查询 :info',
    code: ':info Monad',
    desc: '查看 Monad 的超类约束、核心方法与常见实例',
    command: 'info',
  },
];

const health = ref<GhciHealthStatus>({
  bridgeOnline: false,
  detectedMode: 'builtin-offline',
  localGhciAvailable: false,
  checkedAt: 0,
});
const preferredMode = ref<GhciPreferredMode>('builtin-offline');
const probing = ref(false);
const running = ref(false);
const expanded = ref(false);
const showEngineGuide = ref(false);

const editorCode = ref('foldl (-) 0 [1..4]');
const sourceLabel = ref<string | undefined>(undefined);
const entries = ref<ReplEntry[]>([]);
const commandHistory = ref<string[]>([]);
const historyCursor = ref(-1);
const copiedId = ref<number | null>(null);

const terminalBodyRef = ref<HTMLElement | null>(null);
const editorRef = ref<HaskellEditorHandle | null>(null);
let nextEntryId = 1;

interface FormattedError {
  headline: string;
  details: string;
  suggestion?: string;
}

const formatReplError = (stderr: string): FormattedError => {
  const lines = stderr
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { headline: '求值失败', details: '' };
  }
  const suggestionIdx = lines.findIndex((line) =>
    /^(?:提示|建议|Hint|Suggestion|Perhaps you meant)/i.test(line.trim()),
  );
  let suggestion: string | undefined;
  const bodyLines = [...lines];
  if (suggestionIdx >= 0) {
    suggestion = bodyLines.splice(suggestionIdx).join('\n');
  }
  const headline = bodyLines[0] ?? lines[0]!;
  const details = bodyLines.slice(1).join('\n');
  return { headline, details, suggestion };
};

const effectiveEngine = computed<GhciEngineMode>(() =>
  getEffectiveEngine(health.value, preferredMode.value),
);

const activeEngineMeta = computed(() => ENGINE_META[effectiveEngine.value]);

const engineStatusTooltip = computed(() => {
  if (effectiveEngine.value === 'local-ghci') {
    return `当前连接本地沙盒 GHCi${health.value.ghcVersion ? ` (GHC ${health.value.ghcVersion})` : ''}，支持完整 GHC 语法与原生 :t / :k / :info。`;
  }
  if (effectiveEngine.value === 'haskell-playground') {
    return `当前连接官方 Haskell Playground (GHC ${health.value.ghcVersion ?? '9.x'})；若网络受限或超时会自动回退至内置离线引擎。`;
  }
  return '当前使用浏览器内置求值与类型推导引擎：支持 Prelude / base 常用纯函数、惰性列表、高阶函数、Monad、多行定义与 :t / :k / :info；不执行宿主机文件或网络 IO。';
});

const refreshHealth = async () => {
  probing.value = true;
  try {
    health.value = await probeGhciHealth(1200);
    if (health.value.bridgeOnline && preferredMode.value === 'builtin-offline') {
      preferredMode.value = 'auto';
    }
  } finally {
    probing.value = false;
  }
};

const scrollTerminalToBottom = async () => {
  await nextTick();
  if (terminalBodyRef.value) {
    terminalBodyRef.value.scrollTop = terminalBodyRef.value.scrollHeight;
  }
};

const runCode = async (overrideCommand?: GhciCommand, overrideCode?: string, overrideLabel?: string) => {
  const raw = (overrideCode ?? editorCode.value).trim();
  if (!raw || running.value) return;

  const trimmedCmd: GhciCommand =
    overrideCommand ??
    (/^:(?:type|t)\s+/i.test(raw)
      ? 'type'
      : /^:(?:kind|k)\s+/i.test(raw)
        ? 'kind'
        : /^:(?:info|i)\s+/i.test(raw)
          ? 'info'
          : 'eval');

  const displayCode =
    overrideCommand === 'type' && !/^:(?:type|t)\s+/i.test(raw)
      ? `:t ${raw}`
      : overrideCommand === 'kind' && !/^:(?:kind|k)\s+/i.test(raw)
        ? `:k ${raw}`
        : overrideCommand === 'info' && !/^:(?:info|i)\s+/i.test(raw)
          ? `:info ${raw}`
          : raw;

  running.value = true;
  try {
    const res = await evalInDrawerSession(raw, {
      command: overrideCommand ?? 'eval',
      preferredMode: preferredMode.value,
      health: health.value,
      sessionId: DRAWER_SESSION_ID,
    });

    entries.value.push({
      id: nextEntryId++,
      code: displayCode,
      label: overrideLabel ?? sourceLabel.value,
      command: trimmedCmd,
      ok: res.ok,
      stdout: res.stdout,
      stderr: res.stderr,
      inferredType: res.inferredType,
      engine: res.engine,
      ghcVersion: res.ghcVersion,
      elapsedMs: res.elapsedMs,
      fallbackNotice: res.fallbackNotice,
    });

    if (commandHistory.value[commandHistory.value.length - 1] !== raw) {
      commandHistory.value.push(raw);
    }
    historyCursor.value = commandHistory.value.length;
    sourceLabel.value = undefined;
    await scrollTerminalToBottom();
  } finally {
    running.value = false;
  }
};

const handleQuickCommand = (cmd: 'type' | 'kind' | 'info') => {
  const raw = editorCode.value.trim();
  const prefix = cmd === 'type' ? ':t ' : cmd === 'kind' ? ':k ' : ':info ';
  if (!raw) {
    editorCode.value = prefix;
    nextTick(() => editorRef.value?.focus());
    return;
  }
  const cleaned = raw.replace(/^:(?:type|t|kind|k|info|i)\s+/i, '').trim();
  if (!cleaned) {
    editorCode.value = prefix;
    nextTick(() => editorRef.value?.focus());
    return;
  }
  void runCode(cmd, cleaned);
};

const handleTypeCheck = () => {
  handleQuickCommand('type');
};

const handlePresetClick = (preset: { label: string; code: string; command?: GhciCommand }) => {
  editorCode.value = preset.code;
  sourceLabel.value = '快捷示例';
  void runCode(preset.command, preset.code, '快捷示例');
};

const handleClearTerminal = () => {
  entries.value = [];
};

const handleResetSession = () => {
  resetDrawerSession(DRAWER_SESSION_ID);
  entries.value.push({
    id: nextEntryId++,
    code: ':reset',
    command: 'eval',
    ok: true,
    stdout: '已重置 GHCi 抽屉离线会话环境与 let 绑定。',
    stderr: '',
    engine: 'builtin-offline',
    elapsedMs: 0,
  });
  void scrollTerminalToBottom();
};

const handleCopyOutput = async (entry: ReplEntry) => {
  const text = [entry.stdout, entry.stderr].filter(Boolean).join('\n');
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copiedId.value = entry.id;
    globalThis.setTimeout(() => {
      if (copiedId.value === entry.id) copiedId.value = null;
    }, 1500);
  } catch {
    // Ignore clipboard restrictions
  }
};

const handleHistoryPrev = () => {
  if (commandHistory.value.length === 0) return;
  if (historyCursor.value > 0) {
    historyCursor.value--;
    editorCode.value = commandHistory.value[historyCursor.value] ?? '';
  }
};

const handleHistoryNext = () => {
  if (commandHistory.value.length === 0) return;
  if (historyCursor.value < commandHistory.value.length - 1) {
    historyCursor.value++;
    editorCode.value = commandHistory.value[historyCursor.value] ?? '';
  } else {
    historyCursor.value = commandHistory.value.length;
    editorCode.value = '';
  }
};

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || !props.open) return;
  // Let App.vue close the shortcuts modal first if it is currently open
  if (typeof document !== 'undefined' && document.querySelector('.shortcuts-dialog')) {
    return;
  }
  emit('update:open', false);
};

const closeDrawer = () => {
  emit('update:open', false);
};

const handleOpenInWorkbench = () => {
  const code = editorCode.value.trim() || 'map (*2) [1, 2, 3]';
  emit('open-in-workbench', code, sourceLabel.value || 'GHCi 抽屉');
};

// Auto-load and run code dispatched from chapters, labs, or Hackage cards.
// `immediate: true` + `flush: 'post'` ensures the very first click executes
// immediately even when GhciWorkbench is asynchronously mounted on demand.
watch(
  [() => props.incomingCode?.nonce, () => props.open],
  async ([nonce, isVisible]) => {
    const incoming = props.incomingCode;
    if (!isVisible || !nonce || !incoming || nonce === lastHandledIncomingNonce) return;
    lastHandledIncomingNonce = nonce;
    editorCode.value = incoming.code;
    sourceLabel.value = incoming.label;
    await nextTick();
    await runCode(undefined, incoming.code, incoming.label);
    editorRef.value?.focus();
  },
  { immediate: true, flush: 'post' },
);

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      await nextTick();
      editorRef.value?.focus();
      await scrollTerminalToBottom();
    }
  },
);

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="ghci-fade">
      <div
        v-if="open"
        class="ghci-backdrop"
        aria-hidden="true"
        @click="closeDrawer"
      />
    </Transition>

    <Transition name="ghci-slide">
      <aside
        v-if="open"
        class="ghci-drawer"
        :class="{ 'ghci-drawer--expanded': expanded }"
        role="dialog"
        aria-modal="false"
        aria-label="GHCi 交互工作台"
      >
        <!-- Editorial Paper Top Chrome -->
        <header class="ghci-header">
          <div class="ghci-title-group">
            <span class="ghci-logo-mark mono-num" aria-hidden="true">λ</span>
            <div>
              <h2 class="ghci-title">GHCi 交互工作台</h2>
              <p class="ghci-subtitle">实时运行表达式、推导多态类型 (:t) 与查阅 Kind (:k)</p>
            </div>
          </div>

          <div class="ghci-header-controls">
            <button
              type="button"
              class="ghci-icon-btn"
              :title="expanded ? '恢复侧栏宽度' : '加宽工作台'"
              @click="expanded = !expanded"
            >
              <Minimize2 v-if="expanded" :size="16" />
              <Maximize2 v-else :size="16" />
            </button>
            <button
              type="button"
              class="ghci-icon-btn"
              title="关闭工作台 (Esc)"
              @click="closeDrawer"
            >
              <X :size="17" />
            </button>
          </div>
        </header>

        <!-- Engine Status & Mode Switcher Bar -->
        <div class="ghci-engine-bar">
          <div class="ghci-status-left">
            <button
              type="button"
              class="ghci-status-badge"
              :class="`ghci-status-badge--${effectiveEngine}`"
              :title="engineStatusTooltip"
              @click="showEngineGuide = !showEngineGuide"
            >
              <span class="status-dot" aria-hidden="true" />
              <Laptop v-if="effectiveEngine === 'local-ghci'" :size="13" />
              <Globe v-else-if="effectiveEngine === 'haskell-playground'" :size="13" />
              <Cpu v-else :size="13" />
              <span class="status-label">{{ activeEngineMeta.shortLabel }}</span>
              <span
                v-if="health.ghcVersion && effectiveEngine !== 'builtin-offline'"
                class="status-version mono-num"
              >
                GHC {{ health.ghcVersion }}
              </span>
              <Info :size="12" class="status-info-icon" />
            </button>

            <button
              type="button"
              class="ghci-probe-btn"
              :disabled="probing"
              title="手动检测并连接本地 GHCi 代理"
              @click="refreshHealth"
            >
              <RefreshCw :size="13" :class="{ 'is-spinning': probing }" />
              <span>{{ probing ? '检测中' : health.bridgeOnline ? '重测' : '连接本地代理' }}</span>
            </button>
          </div>

          <label class="ghci-mode-select-wrap">
            <span class="sr-only">选择 GHCi 执行引擎</span>
            <select v-model="preferredMode" class="ghci-mode-select">
              <option value="auto">自动路由 ({{ activeEngineMeta.shortLabel }})</option>
              <option value="builtin-offline">内置离线引擎 (0ms)</option>
              <option value="haskell-playground" :disabled="!health.bridgeOnline">
                Haskell Playground{{ health.bridgeOnline ? '' : ' (当前未连接)' }}
              </option>
              <option
                value="local-ghci"
                :disabled="!(health.bridgeOnline && health.localGhciAvailable)"
              >
                本地沙盒 GHCi{{ health.localGhciAvailable ? '' : ' (当前环境不可用)' }}
              </option>
            </select>
          </label>
        </div>

        <!-- Collapsible Engine Capabilities & Boundaries Panel -->
        <div v-if="showEngineGuide" class="ghci-guide-panel">
          <p class="ghci-guide-desc">{{ engineStatusTooltip }}</p>
          <div class="ghci-guide-tiers">
            <div class="tier-row">
              <span class="tier-tag mono-num">支持</span>
              <span>
                Prelude / base 常用纯函数、惰性无限列表、高阶函数与 Monad、多行 <code>let</code> 定义，以及
                <code>:t</code>、<code>:k</code>、<code>:info</code>、<code>:help</code>、<code>:reset</code>。
              </span>
            </div>
            <div class="tier-row">
              <span class="tier-tag mono-num">边界</span>
              <span>
                浏览器离线引擎不执行宿主机文件读写或网络 IO，也不加载外部 Hackage 包；当运行环境接入真实 GHC 桥接时会自动切换。
              </span>
            </div>
          </div>
        </div>

        <!-- Quick-load Preset Chips -->
        <div class="ghci-presets" aria-label="快捷示例表达式">
          <span class="presets-caption">快捷载入</span>
          <div class="presets-list">
            <button
              v-for="preset in PRESET_CHIPS"
              :key="preset.label"
              type="button"
              class="preset-chip mono-num"
              @click="handlePresetClick(preset)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>

        <!-- Dark Slate Interactive REPL Terminal History -->
        <div ref="terminalBodyRef" class="ghci-terminal" aria-live="polite">
          <div class="terminal-banner">
            <div class="banner-line">
              <Terminal :size="14" class="banner-icon" />
              <span>GHCi 交互会话 · {{ activeEngineMeta.label }}</span>
            </div>
            <p class="banner-hint">
              支持纯函数求值、惰性列表、多行定义与 <code>:t</code> / <code>:k</code> / <code>:info</code> / <code>:help</code> / <code>:reset</code>（不执行宿主机文件或网络 IO）。
            </p>
          </div>

          <div v-if="entries.length === 0" class="terminal-starter" aria-label="快捷上手示例">
            <div class="starter-header">
              <span class="starter-title">点一条示例直接运行</span>
              <span class="starter-summary">
                覆盖表达式求值、类型推导 <code>:t</code>、Kind 查询 <code>:k</code> 与类型类定义 <code>:info</code>
              </span>
            </div>

            <div class="starter-grid">
              <button
                v-for="item in STARTER_EXAMPLES"
                :key="item.code"
                type="button"
                class="starter-card"
                @click="handlePresetClick({ label: item.code, code: item.code, command: item.command })"
              >
                <div class="starter-card-top">
                  <span class="starter-tag mono-num">{{ item.tag }}</span>
                  <Play :size="12" class="starter-run-icon" aria-hidden="true" />
                </div>
                <code class="starter-code mono-num">ghci&gt; {{ item.code }}</code>
                <span class="starter-desc">{{ item.desc }}</span>
              </button>
            </div>

            <p class="starter-foot mono-num">
              或在下方编辑器输入任意表达式，按 Ctrl+Enter 运行，↑ / ↓ 翻阅命令历史
            </p>
          </div>

          <article
            v-for="entry in entries"
            :key="entry.id"
            class="repl-entry"
            :class="{ 'repl-entry--error': !entry.ok }"
          >
            <div class="repl-input-row">
              <div class="repl-prompt-line mono-num">
                <span class="prompt-prefix">ghci&gt;</span>
                <pre class="prompt-code">{{ entry.code }}</pre>
              </div>
              <div class="repl-meta-right">
                <span v-if="entry.label" class="entry-source-pill">{{ entry.label }}</span>
                <button
                  type="button"
                  class="entry-action-btn"
                  title="重新执行此表达式"
                  @click="runCode(entry.command, entry.code, entry.label)"
                >
                  <Play :size="11" />
                </button>
                <button
                  type="button"
                  class="entry-action-btn"
                  title="复制输出结果"
                  @click="handleCopyOutput(entry)"
                >
                  <Check v-if="copiedId === entry.id" :size="11" />
                  <Copy v-else :size="11" />
                </button>
              </div>
            </div>

            <div v-if="entry.fallbackNotice" class="repl-fallback-notice">
              <AlertTriangle :size="12" />
              <span>{{ entry.fallbackNotice }}</span>
            </div>

            <pre v-if="entry.stdout" class="repl-output mono-num">{{ entry.stdout }}</pre>
            <div v-if="entry.stderr" class="repl-error-box mono-num" role="alert">
              <div class="repl-error-head">
                <span class="repl-error-badge">错误</span>
                <span class="repl-error-summary">{{ formatReplError(entry.stderr).headline }}</span>
              </div>
              <pre v-if="formatReplError(entry.stderr).details" class="repl-error-detail">{{ formatReplError(entry.stderr).details }}</pre>
              <p v-if="formatReplError(entry.stderr).suggestion" class="repl-error-tip">
                {{ formatReplError(entry.stderr).suggestion }}
              </p>
            </div>
            <p
              v-if="entry.ok && !entry.stdout && !entry.stderr"
              class="repl-empty-output mono-num"
            >
              （已执行，无标准输出）
            </p>

            <div class="repl-footer mono-num">
              <span
                v-if="entry.ok && entry.inferredType && entry.command === 'eval'"
                class="repl-type-pill"
              >
                :: {{ entry.inferredType }}
              </span>
              <span class="repl-timing">
                {{ ENGINE_META[entry.engine].shortLabel }}
                <template v-if="entry.ghcVersion"> · GHC {{ entry.ghcVersion }}</template>
                · {{ entry.elapsedMs }} ms
              </span>
            </div>
          </article>

          <div v-if="running" class="terminal-running mono-num">
            <RefreshCw :size="13" class="is-spinning" />
            <span>正在求值与类型检查...</span>
          </div>
        </div>

        <!-- Multi-line Syntax-Highlighted Editor + Quick Commands + Action Controls -->
        <div class="ghci-editor-area">
          <div class="editor-label-row">
            <span class="editor-prompt-tag mono-num">
              <CornerDownLeft :size="12" />
              <span>ghci&gt; 表达式 / 多行定义</span>
            </span>
            <span v-if="sourceLabel" class="editor-incoming-badge">
              来源：{{ sourceLabel }}
            </span>
            <div class="quick-cmd-pills mono-num" aria-label="GHCi 快捷命令">
              <button
                type="button"
                class="quick-cmd-pill"
                :disabled="running"
                title="查询当前表达式的类型 (:t)"
                @click="handleQuickCommand('type')"
              >
                :t
              </button>
              <button
                type="button"
                class="quick-cmd-pill"
                :disabled="running"
                title="查询当前类型的 Kind (:k)"
                @click="handleQuickCommand('kind')"
              >
                :k
              </button>
              <button
                type="button"
                class="quick-cmd-pill"
                :disabled="running"
                title="查看类型类或符号定义 (:info)"
                @click="handleQuickCommand('info')"
              >
                :info
              </button>
              <button
                type="button"
                class="quick-cmd-pill quick-cmd-pill--reset"
                :disabled="running"
                title="重置 GHCi 抽屉会话绑定 (:reset)"
                @click="handleResetSession"
              >
                :reset
              </button>
            </div>
          </div>

          <div class="ghci-editor-shell">
            <HaskellEditor
              ref="editorRef"
              v-model="editorCode"
              :compact="true"
              :completions="PRELUDE_COMPLETIONS"
              :enable-history-arrows="true"
              min-height="96px"
              placeholder="输入 Haskell 表达式、多行 let/main 定义，或 :t / :k / :info 命令..."
              @run="runCode()"
              @type-check="handleTypeCheck"
              @history-prev="handleHistoryPrev"
              @history-next="handleHistoryNext"
            />
          </div>

          <div class="editor-actions">
            <div class="actions-primary">
              <button
                type="button"
                class="ghci-btn-run"
                :disabled="running || !editorCode.trim()"
                @click="runCode()"
              >
                <Play :size="14" />
                <span>运行 (Ctrl+Enter)</span>
              </button>

              <button
                type="button"
                class="ghci-btn-type"
                :disabled="running || !editorCode.trim()"
                @click="handleTypeCheck"
              >
                <Code2 :size="14" />
                <span>检查类型 (:t)</span>
              </button>

              <button
                type="button"
                class="ghci-btn-type"
                title="在 4 区编程工作台中打开并运行动画可视化"
                @click="handleOpenInWorkbench"
              >
                <Sparkles :size="14" />
                <span>工作台可视化</span>
              </button>
            </div>

            <div class="actions-secondary">
              <button
                type="button"
                class="ghci-btn-ghost"
                title="重置离线会话中的 let 变量绑定"
                @click="handleResetSession"
              >
                <RotateCcw :size="13" />
                <span>重置</span>
              </button>
              <button
                type="button"
                class="ghci-btn-ghost"
                @click="handleClearTerminal"
              >
                <Trash2 :size="13" />
                <span>清空终端</span>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ghci-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(24, 26, 31, 0.28);
  backdrop-filter: blur(2px);
}

.ghci-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 100;
  width: min(600px, 100vw);
  display: flex;
  flex-direction: column;
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-primary, #181a1f);
  border-left: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  box-shadow: var(--shadow-float, 0 22px 48px -22px rgba(24, 26, 31, 0.24));
  transition: width 0.24s var(--ease-out-quart, cubic-bezier(0.25, 1, 0.5, 1));
}

.ghci-drawer--expanded {
  width: min(860px, 96vw);
}

/* Header */
.ghci-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1.15rem;
  background: var(--bg-surface, #ffffff);
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
}

.ghci-title-group {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.ghci-logo-mark {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm, 6px);
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
  font-size: 1rem;
  font-weight: 600;
  flex-shrink: 0;
}

.ghci-title {
  margin: 0;
  font-family: var(--font-sans, sans-serif);
  font-size: 0.98rem;
  font-weight: 700;
  line-height: 1.25;
  color: var(--ink-primary, #181a1f);
}

.ghci-subtitle {
  margin: 0.1rem 0 0;
  font-size: 0.76rem;
  color: var(--ink-secondary, #525866);
}

.ghci-header-controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.ghci-icon-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-secondary, #525866);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.ghci-icon-btn:hover {
  background: var(--bg-elevated, #efece5);
  color: var(--ink-primary, #181a1f);
  border-color: var(--border-strong, rgba(24, 26, 31, 0.22));
}

/* Engine Status Bar */
.ghci-engine-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.6rem 1.15rem;
  background: var(--bg-elevated, #efece5);
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
}

.ghci-status-left {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.ghci-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: var(--bg-surface, #ffffff);
  color: var(--ink-primary, #181a1f);
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease;
}

.ghci-status-badge:hover {
  border-color: var(--border-strong, rgba(24, 26, 31, 0.25));
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--semantic-ok, #266a4a);
}

.ghci-status-badge--local-ghci .status-dot {
  background: var(--semantic-ok, #266a4a);
}

.ghci-status-badge--haskell-playground .status-dot {
  background: var(--semantic-info, #2d5a88);
}

.ghci-status-badge--builtin-offline .status-dot {
  background: var(--accent, #1e5a50);
}

.status-version {
  font-size: 0.7rem;
  color: var(--ink-secondary, #525866);
  padding-left: 0.2rem;
  border-left: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
}

.status-info-icon {
  color: var(--ink-muted, #7c8290);
}

.ghci-probe-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.26rem 0.5rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  background: transparent;
  color: var(--ink-secondary, #525866);
  font-size: 0.73rem;
  cursor: pointer;
}

.ghci-probe-btn:hover:not(:disabled) {
  background: var(--bg-surface, #ffffff);
  color: var(--ink-primary, #181a1f);
}

.ghci-probe-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.ghci-mode-select {
  height: 28px;
  padding: 0 0.55rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.15));
  background: var(--bg-surface, #ffffff);
  color: var(--ink-primary, #181a1f);
  font-size: 0.75rem;
  font-family: var(--font-sans, sans-serif);
  cursor: pointer;
}

/* Engine Guide Popover Panel */
.ghci-guide-panel {
  padding: 0.75rem 1.15rem;
  background: var(--bg-surface, #ffffff);
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  font-size: 0.78rem;
  color: var(--ink-secondary, #525866);
}

.ghci-guide-desc {
  margin: 0 0 0.5rem;
  color: var(--ink-primary, #181a1f);
  line-height: 1.5;
}

.ghci-guide-tiers {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin-bottom: 0.5rem;
}

.tier-row {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  line-height: 1.45;
}

.tier-tag {
  display: inline-block;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
  font-size: 0.68rem;
  font-weight: 600;
  flex-shrink: 0;
}

.ghci-guide-cmd {
  margin: 0;
  padding: 0.4rem 0.6rem;
  border-radius: var(--radius-sm, 6px);
  background: var(--bg-elevated, #efece5);
  color: var(--ink-primary, #181a1f);
  font-size: 0.73rem;
}

/* Preset Chips */
.ghci-presets {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 1.15rem;
  background: var(--bg-canvas, #f7f5f0);
  border-bottom: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.1));
  overflow-x: auto;
}

.presets-caption {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-muted, #7c8290);
  white-space: nowrap;
}

.presets-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.preset-chip {
  padding: 0.22rem 0.52rem;
  border-radius: 5px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.14));
  background: var(--bg-surface, #ffffff);
  color: var(--ink-primary, #181a1f);
  font-size: 0.72rem;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.preset-chip:hover {
  border-color: var(--accent, #1e5a50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
}

/* Dark Slate Terminal Output */
.ghci-terminal {
  flex: 1;
  min-height: 200px;
  overflow-y: auto;
  padding: 0.9rem 1.15rem;
  background: var(--bg-code, #1b1e24);
  color: var(--ink-code, #e6eaf0);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.terminal-banner {
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm, 6px);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(230, 234, 240, 0.1);
}

.banner-line {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: #a8d5cb;
}

.banner-icon {
  flex-shrink: 0;
}

.banner-hint {
  margin: 0.35rem 0 0;
  font-size: 0.74rem;
  color: rgba(230, 234, 240, 0.72);
  line-height: 1.5;
}

.banner-hint code {
  color: #e6eaf0;
  background: rgba(255, 255, 255, 0.07);
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
}

.terminal-starter {
  display: flex;
  flex-direction: column;
  gap: 0.72rem;
  padding: 0.85rem 0.9rem;
  border-radius: var(--radius-sm, 6px);
  background: rgba(255, 255, 255, 0.03);
  border: 1px dashed rgba(230, 234, 240, 0.16);
}

.starter-header {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.starter-title {
  font-size: 0.82rem;
  font-weight: 600;
  color: #f3f6fa;
}

.starter-summary {
  font-size: 0.74rem;
  color: rgba(230, 234, 240, 0.72);
  line-height: 1.5;
}

.starter-summary code {
  color: #a8d5cb;
  background: rgba(255, 255, 255, 0.08);
  padding: 0.04rem 0.28rem;
  border-radius: 3px;
}

.starter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0.55rem;
}

.starter-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.28rem;
  padding: 0.65rem 0.75rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid rgba(230, 234, 240, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: #e6eaf0;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    transform 0.13s ease;
}

.starter-card:hover {
  border-color: rgba(110, 196, 178, 0.6);
  background: rgba(110, 196, 178, 0.12);
}

.starter-card:active,
.preset-chip:active,
.ghci-btn-run:active:not(:disabled),
.ghci-btn-type:active:not(:disabled),
.ghci-btn-ghost:active {
  transform: translateY(1px) scale(0.985);
}

.starter-card-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.starter-tag {
  font-size: 0.68rem;
  font-weight: 600;
  color: #a8d5cb;
}

.starter-run-icon {
  color: rgba(230, 234, 240, 0.52);
  transition: color 0.14s ease, transform 0.14s ease;
}

.starter-card:hover .starter-run-icon {
  color: #a8d5cb;
  transform: translateX(1px);
}

.starter-code {
  font-size: 0.78rem;
  color: #f3f6fa;
  word-break: break-word;
}

.starter-desc {
  font-size: 0.72rem;
  color: rgba(230, 234, 240, 0.64);
  line-height: 1.45;
}

.starter-foot {
  margin: 0;
  font-size: 0.71rem;
  color: rgba(230, 234, 240, 0.54);
}

.repl-entry {
  padding: 0.7rem 0.8rem;
  border-radius: var(--radius-sm, 6px);
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(230, 234, 240, 0.09);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  animation: ghci-entry-in 0.15s ease;
}

.repl-entry--error {
  border-color: rgba(234, 114, 114, 0.35);
  background: rgba(166, 52, 52, 0.12);
}

.repl-input-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.repl-prompt-line {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  min-width: 0;
  flex: 1;
}

.prompt-prefix {
  color: #6ec4b2;
  font-size: 0.8rem;
  font-weight: 600;
  flex-shrink: 0;
  user-select: none;
}

.prompt-code {
  margin: 0;
  font-family: var(--font-mono, monospace);
  font-size: 0.8rem;
  color: #f3f6fa;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}

.repl-meta-right {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
}

.entry-source-pill {
  padding: 0.08rem 0.4rem;
  border-radius: 4px;
  background: rgba(110, 196, 178, 0.16);
  color: #a8d5cb;
  font-size: 0.68rem;
}

.entry-action-btn {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  border: 1px solid rgba(230, 234, 240, 0.14);
  background: transparent;
  color: rgba(230, 234, 240, 0.65);
  cursor: pointer;
}

.entry-action-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.repl-fallback-notice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.5rem;
  border-radius: 4px;
  background: rgba(168, 87, 34, 0.22);
  color: #f3c49f;
  font-size: 0.72rem;
}

.repl-output {
  margin: 0;
  padding: 0.45rem 0.6rem;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.24);
  color: #e6eaf0;
  font-size: 0.82rem;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.repl-error-box {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  padding: 0.5rem 0.65rem;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.28);
  border-left: 2.5px solid #e57373;
  font-size: 0.78rem;
  line-height: 1.5;
}

.repl-error-head {
  display: flex;
  align-items: baseline;
  gap: 0.42rem;
  color: #f8b8b8;
  font-weight: 600;
  word-break: break-word;
}

.repl-error-badge {
  flex-shrink: 0;
  padding: 0.04rem 0.34rem;
  border-radius: 3px;
  background: rgba(229, 115, 115, 0.24);
  color: #ffc5c5;
  font-size: 0.67rem;
  font-weight: 700;
}

.repl-error-summary {
  white-space: pre-wrap;
}

.repl-error-detail {
  margin: 0;
  color: rgba(246, 176, 176, 0.88);
  font-family: inherit;
  font-size: 0.76rem;
  white-space: pre-wrap;
  word-break: break-word;
}

.repl-error-tip {
  margin: 0.1rem 0 0;
  padding: 0.3rem 0.48rem;
  border-radius: 4px;
  background: rgba(110, 196, 178, 0.14);
  color: #b7e2d9;
  font-size: 0.74rem;
  white-space: pre-wrap;
  word-break: break-word;
}

.repl-empty-output {
  margin: 0;
  padding: 0.35rem 0.6rem;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.03);
  color: rgba(230, 234, 240, 0.56);
  font-size: 0.76rem;
  font-style: italic;
}

.repl-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  font-size: 0.7rem;
  color: rgba(230, 234, 240, 0.56);
}

.repl-type-pill {
  color: #9dc2e6;
  background: rgba(45, 90, 136, 0.26);
  padding: 0.08rem 0.45rem;
  border-radius: 4px;
}

.repl-timing {
  margin-left: auto;
}

.terminal-running {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  color: #a8d5cb;
  padding: 0.3rem 0.2rem;
}

/* Editor Area */
.ghci-editor-area {
  padding: 0.85rem 1.15rem 1rem;
  background: var(--bg-surface, #ffffff);
  border-top: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.12));
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.editor-label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  font-size: 0.73rem;
}

.editor-prompt-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-weight: 600;
  color: var(--accent, #1e5a50);
}

.editor-incoming-badge {
  padding: 0.08rem 0.45rem;
  border-radius: 4px;
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
  font-size: 0.71rem;
  font-weight: 600;
}

.quick-cmd-pills {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-left: auto;
}

.quick-cmd-pill {
  padding: 0.14rem 0.46rem;
  border-radius: 4px;
  border: 1px solid var(--border-subtle, rgba(24, 26, 31, 0.15));
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-secondary, #525866);
  font-family: var(--font-mono, monospace);
  font-size: 0.7rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.quick-cmd-pill:hover:not(:disabled) {
  border-color: var(--accent, #1e5a50);
  background: var(--accent-soft, rgba(30, 90, 80, 0.1));
  color: var(--accent, #1e5a50);
}

.quick-cmd-pill:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ghci-editor-shell {
  width: 100%;
  height: 108px;
  min-height: 96px;
  max-height: 220px;
  display: flex;
  flex-direction: column;
}

.editor-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.actions-primary,
.actions-secondary {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.ghci-btn-run {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.48rem 0.9rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--accent, #1e5a50);
  background: var(--accent, #1e5a50);
  color: var(--accent-contrast, #ffffff);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.ghci-btn-run:hover:not(:disabled) {
  background: var(--accent-hover, #16443c);
}

.ghci-btn-run:disabled,
.ghci-btn-type:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ghci-btn-type {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.48rem 0.78rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  background: var(--bg-canvas, #f7f5f0);
  color: var(--ink-primary, #181a1f);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.ghci-btn-type:hover:not(:disabled) {
  background: var(--bg-elevated, #efece5);
  border-color: var(--accent, #1e5a50);
  color: var(--accent, #1e5a50);
}

.ghci-btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.42rem 0.62rem;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary, #525866);
  font-size: 0.78rem;
  cursor: pointer;
}

.ghci-btn-ghost:hover {
  background: var(--bg-elevated, #efece5);
  color: var(--ink-primary, #181a1f);
}

.ghci-icon-btn:focus-visible,
.ghci-status-badge:focus-visible,
.ghci-probe-btn:focus-visible,
.ghci-mode-select:focus-visible,
.preset-chip:focus-visible,
.quick-cmd-pill:focus-visible,
.starter-card:focus-visible,
.entry-action-btn:focus-visible,
.ghci-btn-run:focus-visible,
.ghci-btn-type:focus-visible,
.ghci-btn-ghost:focus-visible {
  outline: 2px solid var(--accent, #1e5a50);
  outline-offset: 2px;
}

.mono-num {
  font-family: var(--font-mono, monospace);
}

.is-spinning {
  animation: ghci-spin 0.9s linear infinite;
}

@keyframes ghci-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* Transitions */
.ghci-fade-enter-active,
.ghci-fade-leave-active {
  transition: opacity 0.2s ease;
}

.ghci-fade-enter-from,
.ghci-fade-leave-to {
  opacity: 0;
}

.ghci-slide-enter-active,
.ghci-slide-leave-active {
  transition: transform 0.26s var(--ease-out-quart, cubic-bezier(0.25, 1, 0.5, 1));
}

.ghci-slide-enter-from,
.ghci-slide-leave-to {
  transform: translateX(100%);
}

@keyframes ghci-entry-in {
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
  .ghci-drawer,
  .ghci-fade-enter-active,
  .ghci-fade-leave-active,
  .ghci-slide-enter-active,
  .ghci-slide-leave-active,
  .starter-card,
  .preset-chip,
  .repl-entry,
  .is-spinning {
    transition: none;
    animation: none;
  }

  .starter-card:active,
  .preset-chip:active,
  .ghci-btn-run:active:not(:disabled),
  .ghci-btn-type:active:not(:disabled),
  .ghci-btn-ghost:active {
    transform: none;
  }
}
</style>
