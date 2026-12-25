<script lang="ts">
export interface ReplLineEntry {
  id: number;
  expr: string;
  ok: boolean;
  value: string;
  inferredType?: string;
  error?: string;
  elapsedMs: number;
  timestamp: string;
  engineLabel?: string;
  isSystemNotice?: boolean;
}
</script>

<script setup lang="ts">
import { ref, watch, nextTick, onUnmounted } from 'vue';
import {
  Terminal,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
} from 'lucide-vue-next';
import type { ConsoleOutputEntry, StudioDiagnostic } from '../../types/studio';

const props = withDefaults(
  defineProps<{
    activeTab: 'output' | 'problems' | 'repl';
    collapsed: boolean;
    height: number;
    cursorPos: { line: number; column: number };
    outputEntries: ConsoleOutputEntry[];
    diagnostics: StudioDiagnostic[];
    replEntries: ReplLineEntry[];
    engineLabel: string;
    replRunning?: boolean;
  }>(),
  { replRunning: false },
);

const emit = defineEmits<{
  (e: 'update:activeTab', tab: 'output' | 'problems' | 'repl'): void;
  (e: 'update:collapsed', collapsed: boolean): void;
  (e: 'update:height', height: number): void;
  (e: 'resizingChange', resizing: boolean): void;
  (e: 'clear', tab: 'output' | 'repl'): void;
  (e: 'focusDiagnostic', diag: StudioDiagnostic): void;
  (e: 'submitRepl', expr: string): void;
  (e: 'resetRepl'): void;
}>();

const outputListRef = ref<HTMLElement | null>(null);
const replListRef = ref<HTMLElement | null>(null);
const replInputRef = ref<HTMLTextAreaElement | null>(null);
const replInput = ref('');
const replHistory = ref<string[]>([]);
const replHistoryCursor = ref(0);
const resizing = ref(false);
let resizeStartY = 0;
let resizeStartHeight = 136;

const QUICK_COMMANDS = [
  { cmd: ':t', title: '查询表达式或函数的推导类型', prefix: ':t ' },
  { cmd: ':k', title: '查询类型构造器的 Kind', prefix: ':k ' },
  { cmd: ':info', title: '查看类型类、函数或数据构造器详情', prefix: ':info ' },
];

const diagnosticSourceLabel = (source: StudioDiagnostic['source']): string =>
  source === 'syntax' ? '语法' : source === 'type' ? '类型' : '运行时';

const adjustTextareaHeight = () => {
  const el = replInputRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(26, Math.min(84, el.scrollHeight))}px`;
};

const focusRepl = () => void nextTick(() => { replInputRef.value?.focus(); adjustTextareaHeight(); });
const scrollOutputToBottom = () => void nextTick(() => { if (outputListRef.value) outputListRef.value.scrollTop = outputListRef.value.scrollHeight; });
const scrollReplToBottom = () => void nextTick(() => { if (replListRef.value) replListRef.value.scrollTop = replListRef.value.scrollHeight; });

const selectTab = (tab: 'output' | 'problems' | 'repl') => {
  emit('update:activeTab', tab);
  if (props.collapsed) emit('update:collapsed', false);
  if (tab === 'repl') focusRepl();
};

const submitCurrentRepl = () => {
  if (props.replRunning) return;
  const expr = replInput.value.trim();
  if (!expr) return;
  if (replHistory.value[replHistory.value.length - 1] !== expr) {
    replHistory.value.push(expr);
    if (replHistory.value.length > 80) replHistory.value = replHistory.value.slice(-80);
  }
  replHistoryCursor.value = replHistory.value.length;
  replInput.value = '';
  void nextTick(adjustTextareaHeight);
  emit('submitRepl', expr);
};

const applyQuickPrefix = (prefix: string) => {
  replInput.value = `${prefix}${replInput.value.replace(/^:(?:t|type|k|kind|i|info)\s+/i, '')}`;
  void nextTick(() => {
    const el = replInputRef.value;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    adjustTextareaHeight();
  });
};

const handleReplKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) return;
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitCurrentRepl();
    return;
  }
  const el = replInputRef.value;
  if (!el || replHistory.value.length === 0) return;
  const val = replInput.value;
  const single = !val.includes('\n');
  const setCaretEnd = () => void nextTick(() => {
    adjustTextareaHeight();
    el.setSelectionRange(replInput.value.length, replInput.value.length);
  });

  if (event.key === 'ArrowUp' && (single || !val.slice(0, el.selectionStart ?? 0).includes('\n'))) {
    event.preventDefault();
    if (replHistoryCursor.value > 0) {
      replHistoryCursor.value -= 1;
      replInput.value = replHistory.value[replHistoryCursor.value] ?? '';
      setCaretEnd();
    }
  } else if (event.key === 'ArrowDown' && (single || !val.slice(el.selectionEnd ?? val.length).includes('\n'))) {
    event.preventDefault();
    if (replHistoryCursor.value < replHistory.value.length - 1) {
      replHistoryCursor.value += 1;
      replInput.value = replHistory.value[replHistoryCursor.value] ?? '';
    } else {
      replHistoryCursor.value = replHistory.value.length;
      replInput.value = '';
    }
    setCaretEnd();
  }
};

const handleResizeMove = (event: PointerEvent) => {
  if (!resizing.value) return;
  emit('update:height', Math.max(96, Math.min(340, resizeStartHeight + (resizeStartY - event.clientY))));
  if (props.collapsed) emit('update:collapsed', false);
};

const handleResizeEnd = () => {
  if (!resizing.value) return;
  resizing.value = false;
  emit('resizingChange', false);
  window.removeEventListener('pointermove', handleResizeMove);
  window.removeEventListener('pointerup', handleResizeEnd);
};

const startResize = (event: PointerEvent) => {
  event.preventDefault();
  resizing.value = true;
  emit('resizingChange', true);
  resizeStartY = event.clientY;
  resizeStartHeight = props.collapsed ? 136 : props.height;
  window.addEventListener('pointermove', handleResizeMove);
  window.addEventListener('pointerup', handleResizeEnd);
};

const resetHeight = () => {
  emit('update:collapsed', false);
  emit('update:height', 136);
};

watch(replInput, () => void nextTick(adjustTextareaHeight));
watch(() => props.outputEntries.length, () => { if (!props.collapsed && props.activeTab === 'output') scrollOutputToBottom(); });
watch(() => props.replEntries.length, () => { if (!props.collapsed && props.activeTab === 'repl') scrollReplToBottom(); });
onUnmounted(() => {
  window.removeEventListener('pointermove', handleResizeMove);
  window.removeEventListener('pointerup', handleResizeEnd);
});

defineExpose({ focusRepl, scrollOutputToBottom, scrollReplToBottom });
</script>

<template>
  <section
    class="studio-bottom-pane"
    :class="{ 'is-collapsed': collapsed }"
    :style="{ height: collapsed ? '34px' : `${height}px` }"
    aria-label="控制台输出与诊断"
  >
    <div
      class="bottom-resize-handle"
      role="separator"
      aria-orientation="horizontal"
      title="拖拽调整控制台高度（双击重置）"
      @pointerdown="startResize"
      @dblclick="resetHeight"
    />

    <div class="bottom-header">
      <div class="bottom-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="bottom-tab-btn"
          :class="{ 'is-active': activeTab === 'output' && !collapsed }"
          :aria-selected="activeTab === 'output'"
          @click="selectTab('output')"
        >
          <span>Output</span>
          <span v-if="outputEntries.length > 0" class="bottom-tab-count mono-num">{{ outputEntries.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="bottom-tab-btn"
          :class="{ 'is-active': activeTab === 'problems' && !collapsed }"
          :aria-selected="activeTab === 'problems'"
          @click="selectTab('problems')"
        >
          <span>Problems</span>
          <span v-if="diagnostics.length > 0" class="bottom-tab-count is-error mono-num">{{ diagnostics.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="bottom-tab-btn"
          :class="{ 'is-active': activeTab === 'repl' && !collapsed }"
          :aria-selected="activeTab === 'repl'"
          @click="selectTab('repl')"
        >
          <Terminal :size="12" />
          <span>REPL</span>
        </button>
      </div>

      <div class="bottom-meta">
        <span class="cursor-indicator mono-num" title="当前编辑器光标位置">
          Ln {{ cursorPos.line }}, Col {{ cursorPos.column }}
        </span>
        <button
          v-if="!collapsed && (activeTab === 'output' || activeTab === 'repl')"
          type="button"
          class="bottom-action-btn"
          title="清空当前控制台记录"
          @click="emit('clear', activeTab)"
        >
          <Trash2 :size="12" />
          <span>清空</span>
        </button>
        <button
          type="button"
          class="bottom-toggle-btn"
          :title="collapsed ? '展开控制台' : '收起控制台'"
          :aria-expanded="!collapsed"
          @click="emit('update:collapsed', !collapsed)"
        >
          <ChevronUp v-if="collapsed" :size="14" />
          <ChevronDown v-else :size="14" />
        </button>
      </div>
    </div>

    <div v-if="!collapsed" class="bottom-body">
      <div v-if="activeTab === 'output'" ref="outputListRef" class="console-scroll output-list" aria-live="polite">
        <div v-if="outputEntries.length === 0" class="console-empty">
          按 <kbd>Ctrl+Enter</kbd> 或点击「运行」查看输出。
        </div>
        <div v-for="entry in outputEntries" :key="entry.id" class="output-row" :class="`is-${entry.kind}`">
          <span class="output-dot" aria-hidden="true" />
          <span class="output-time mono-num">{{ entry.timestamp }}</span>
          <div class="output-content">
            <div class="output-headline">
              <span class="output-title">{{ entry.title }}</span>
              <span v-if="entry.elapsedMs !== undefined" class="output-ms mono-num">{{ entry.elapsedMs }} ms</span>
            </div>
            <div class="output-value-row mono-num">
              <span class="output-value">{{ entry.body }}</span>
              <span v-if="entry.inferredType" class="output-type">:: {{ entry.inferredType }}</span>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="activeTab === 'problems'" class="console-scroll problems-list">
        <div v-if="diagnostics.length === 0" class="problems-clean">
          <CheckCircle2 :size="14" />
          <span>无语法或运行时错误。</span>
        </div>
        <button
          v-for="diag in diagnostics"
          :key="diag.id"
          type="button"
          class="problem-row"
          :class="`is-${diag.severity}`"
          @click="emit('focusDiagnostic', diag)"
        >
          <AlertCircle v-if="diag.severity === 'error'" :size="14" class="problem-icon" />
          <AlertTriangle v-else :size="14" class="problem-icon" />
          <div class="problem-text">
            <div class="problem-main-line">
              <span class="problem-source-tag">{{ diagnosticSourceLabel(diag.source) }}</span>
              <span class="problem-message">{{ diag.message }}</span>
            </div>
            <div v-if="diag.suggestion" class="problem-suggestion">建议：{{ diag.suggestion }}</div>
          </div>
          <span class="problem-loc mono-num">Ln {{ diag.line }}, Col {{ diag.column }}</span>
        </button>
      </div>

      <div v-else class="repl-pane">
        <div ref="replListRef" class="console-scroll repl-history">
          <div v-if="replEntries.length === 0" class="console-empty">
            持久化会话（自动加载当前文件定义）：支持 <code>let x = 10</code>、多行定义与 <code>:t</code> / <code>:k</code> / <code>:info</code>。
          </div>
          <div
            v-for="item in replEntries"
            :key="item.id"
            class="repl-item"
            :class="{ 'is-error': !item.ok, 'is-notice': item.isSystemNotice }"
          >
            <div class="repl-cmd-line mono-num">
              <span class="repl-prompt-mini">λ&gt;</span>
              <span class="repl-cmd-expr">{{ item.expr }}</span>
              <span class="repl-meta-right">
                <span v-if="item.engineLabel" class="repl-engine-tag">{{ item.engineLabel }}</span>
                <span class="repl-ms">{{ item.elapsedMs }} ms</span>
              </span>
            </div>
            <div v-if="item.ok" class="repl-res-line mono-num">
              <span class="repl-res-val" :class="{ 'is-notice': item.isSystemNotice }">{{ item.value }}</span>
              <span v-if="item.inferredType" class="repl-res-type">:: {{ item.inferredType }}</span>
            </div>
            <div v-else class="repl-err-box mono-num">
              <AlertCircle :size="12" class="repl-err-icon" />
              <span class="repl-err-text">{{ item.error || '求值失败' }}</span>
            </div>
          </div>
        </div>

        <div class="repl-composer">
          <div class="repl-quick-bar">
            <div class="repl-quick-pills">
              <button
                v-for="q in QUICK_COMMANDS"
                :key="q.cmd"
                type="button"
                class="repl-quick-btn mono-num"
                :title="q.title"
                @click="applyQuickPrefix(q.prefix)"
              >{{ q.cmd }}</button>
              <button
                type="button"
                class="repl-quick-btn is-reset mono-num"
                title="清空持久化 REPL 中的 let 绑定并重置会话"
                @click="emit('resetRepl')"
              >
                <RotateCcw :size="10" />
                <span>:reset</span>
              </button>
            </div>
            <span class="repl-composer-hint">
              <span class="repl-active-engine">{{ engineLabel }}</span>
              <span class="repl-kbd-hint">Enter 求值 · Shift+Enter 换行</span>
            </span>
          </div>

          <form class="repl-input-bar" @submit.prevent="submitCurrentRepl">
            <span class="repl-prompt mono-num">λ&gt;</span>
            <textarea
              ref="replInputRef"
              v-model="replInput"
              rows="1"
              class="repl-textarea mono-num"
              placeholder="输入表达式、let 定义或 :t / :k / :info（Shift+Enter 换行，↑/↓ 历史）"
              autocomplete="off"
              spellcheck="false"
              @keydown="handleReplKeydown"
            />
            <button type="submit" class="repl-run-btn" :disabled="replRunning || !replInput.trim()">
              {{ replRunning ? '...' : '求值' }}
            </button>
          </form>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.studio-bottom-pane { position: relative; flex-shrink: 0; display: flex; flex-direction: column; background: var(--bg-surface); border-top: 1px solid var(--border-strong); overflow: hidden; }
.bottom-resize-handle { position: absolute; top: -3px; left: 0; right: 0; height: 7px; cursor: ns-resize; z-index: 6; }
.bottom-resize-handle:hover::after { content: ''; position: absolute; top: 3px; left: 0; right: 0; height: 2px; background: var(--accent); }
.bottom-header { height: 34px; padding: 0 0.65rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; border-bottom: 1px solid var(--border-subtle); background: var(--bg-canvas); flex-shrink: 0; }
.studio-bottom-pane.is-collapsed .bottom-header { border-bottom: none; }
.bottom-tabs { display: flex; align-items: center; gap: 0.25rem; height: 100%; }
.bottom-tab-btn { display: inline-flex; align-items: center; gap: 0.32rem; height: 100%; padding: 0 0.56rem; border: none; border-bottom: 2px solid transparent; background: transparent; color: var(--ink-secondary); font-size: 0.74rem; font-weight: 600; cursor: pointer; }
.bottom-tab-btn:hover { color: var(--ink-primary); }
.bottom-tab-btn.is-active { color: var(--accent); border-bottom-color: var(--accent); }
.bottom-tab-count { font-size: 0.66rem; padding: 0.02rem 0.34rem; border-radius: 999px; background: var(--bg-elevated); color: var(--ink-muted); }
.bottom-tab-count.is-error { background: var(--semantic-error); color: #fff; }
.bottom-meta { display: flex; align-items: center; gap: 0.48rem; }
.cursor-indicator { font-size: 0.71rem; color: var(--ink-muted); }
.bottom-action-btn { display: inline-flex; align-items: center; gap: 0.22rem; height: 22px; padding: 0 0.4rem; border-radius: 4px; border: 1px solid var(--border-subtle); background: var(--bg-surface); color: var(--ink-secondary); font-size: 0.69rem; cursor: pointer; }
.bottom-action-btn:hover { color: var(--ink-primary); border-color: var(--border-strong); }
.bottom-toggle-btn { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border: none; border-radius: 4px; background: transparent; color: var(--ink-secondary); cursor: pointer; }
.bottom-toggle-btn:hover { background: var(--bg-elevated); color: var(--ink-primary); }
.bottom-body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.console-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 0.42rem 0.65rem; }
.console-empty { padding: 0.5rem 0.2rem; font-size: 0.74rem; line-height: 1.48; color: var(--ink-muted); }
.console-empty code, .console-empty kbd { font-size: 0.69rem; }
.output-list, .problems-list, .repl-history { display: flex; flex-direction: column; gap: 0.32rem; }
.output-row { display: grid; grid-template-columns: auto auto minmax(0, 1fr); align-items: baseline; gap: 0.42rem; padding: 0.28rem 0.46rem; border-radius: var(--radius-sm); background: var(--bg-canvas); border: 1px solid var(--border-subtle); font-size: 0.74rem; }
.output-row.is-error { border-color: rgba(166, 52, 52, 0.32); background: var(--semantic-error-soft); }
.output-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--semantic-ok); align-self: center; flex-shrink: 0; }
.output-row.is-error .output-dot { background: var(--semantic-error); }
.output-row.is-info .output-dot { background: var(--accent); }
.output-time, .output-ms { font-size: 0.67rem; color: var(--ink-muted); flex-shrink: 0; }
.output-content { min-width: 0; display: flex; flex-direction: column; gap: 0.14rem; }
.output-headline { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.output-title { font-size: 0.71rem; color: var(--ink-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.output-value-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.45rem; font-size: 0.76rem; }
.output-value { color: var(--ink-primary); font-weight: 600; word-break: break-word; }
.output-type, .repl-res-type { font-size: 0.7rem; color: var(--accent); }
.problems-clean { display: inline-flex; align-items: center; gap: 0.38rem; padding: 0.6rem 0.25rem; font-size: 0.76rem; color: var(--semantic-ok); font-weight: 500; }
.problem-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 0.48rem; width: 100%; padding: 0.4rem 0.52rem; border-radius: var(--radius-sm); border: 1px solid rgba(166, 52, 52, 0.28); background: var(--semantic-error-soft); color: var(--ink-primary); text-align: left; cursor: pointer; }
.problem-row.is-warning { border-color: var(--semantic-warn-border); background: var(--semantic-warn-soft); }
.problem-row:hover { border-color: var(--semantic-error); }
.problem-icon { margin-top: 2px; color: var(--semantic-error); flex-shrink: 0; }
.problem-row.is-warning .problem-icon { color: var(--semantic-warn); }
.problem-text { min-width: 0; display: flex; flex-direction: column; gap: 0.14rem; }
.problem-main-line { display: flex; align-items: baseline; gap: 0.36rem; flex-wrap: wrap; }
.problem-source-tag { font-size: 0.65rem; font-weight: 700; padding: 0.04rem 0.32rem; border-radius: 3px; background: var(--bg-surface); color: var(--semantic-error); }
.problem-message { font-size: 0.75rem; font-weight: 600; line-height: 1.4; }
.problem-suggestion { font-size: 0.71rem; color: var(--ink-secondary); line-height: 1.38; }
.problem-loc { font-size: 0.69rem; padding: 0.08rem 0.36rem; border-radius: 4px; background: var(--bg-surface); color: var(--ink-secondary); white-space: nowrap; }
.repl-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.repl-item { padding: 0.28rem 0.44rem; border-radius: 4px; background: var(--bg-canvas); border: 1px solid var(--border-subtle); font-size: 0.74rem; }
.repl-item.is-error { border-color: rgba(166, 52, 52, 0.28); }
.repl-item.is-notice { border-color: var(--accent-border); background: var(--accent-soft); }
.repl-cmd-line { display: flex; align-items: flex-start; gap: 0.36rem; color: var(--ink-secondary); }
.repl-prompt-mini { color: var(--accent); font-weight: 700; flex-shrink: 0; }
.repl-cmd-expr { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-word; line-height: 1.38; }
.repl-meta-right { display: inline-flex; align-items: center; gap: 0.34rem; margin-left: auto; flex-shrink: 0; }
.repl-engine-tag { font-size: 0.62rem; font-family: var(--font-sans); padding: 0.02rem 0.32rem; border-radius: 3px; border: 1px solid var(--border-subtle); background: var(--bg-surface); color: var(--ink-muted); }
.repl-ms { font-size: 0.65rem; color: var(--ink-muted); }
.repl-res-line { margin-top: 0.14rem; padding-left: 1.15rem; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.42rem; }
.repl-res-val { color: var(--ink-primary); font-weight: 600; white-space: pre-wrap; word-break: break-word; }
.repl-res-val.is-notice { font-family: var(--font-sans); font-weight: 500; color: var(--accent); }
.repl-err-box { margin-top: 0.16rem; margin-left: 1.15rem; padding: 0.24rem 0.42rem; border-radius: 4px; background: var(--semantic-error-soft); border-left: 2px solid var(--semantic-error); color: var(--semantic-error); font-size: 0.71rem; line-height: 1.42; display: flex; align-items: flex-start; gap: 0.32rem; }
.repl-err-icon { flex-shrink: 0; margin-top: 2px; }
.repl-err-text { white-space: pre-wrap; word-break: break-word; }
.repl-composer { display: flex; flex-direction: column; border-top: 1px solid var(--border-subtle); background: var(--bg-canvas); flex-shrink: 0; }
.repl-quick-bar { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; padding: 0.2rem 0.62rem 0.14rem; }
.repl-quick-pills { display: inline-flex; align-items: center; gap: 0.26rem; flex-wrap: nowrap; }
.repl-quick-btn { display: inline-flex; align-items: center; gap: 0.18rem; height: 19px; padding: 0 0.36rem; border-radius: 3px; border: 1px solid var(--border-subtle); background: var(--bg-surface); color: var(--ink-secondary); font-size: 0.66rem; font-weight: 600; cursor: pointer; }
.repl-quick-btn:hover { border-color: var(--accent); color: var(--accent); }
.repl-quick-btn.is-reset:hover { border-color: var(--semantic-warn); color: var(--semantic-warn); }
.repl-composer-hint { display: inline-flex; align-items: center; gap: 0.42rem; font-size: 0.64rem; color: var(--ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.repl-active-engine { color: var(--accent); font-weight: 600; }
@media (max-width: 1360px) { .repl-kbd-hint { display: none; } }
.repl-input-bar { display: flex; align-items: flex-end; gap: 0.4rem; padding: 0.14rem 0.62rem 0.3rem; }
.repl-prompt { font-size: 0.78rem; font-weight: 700; color: var(--accent); line-height: 26px; flex-shrink: 0; }
.repl-textarea { flex: 1; min-width: 0; min-height: 26px; max-height: 84px; padding: 0.22rem 0.42rem; border-radius: 4px; border: 1px solid var(--border-subtle); background: var(--bg-surface); color: var(--ink-primary); font-size: 0.75rem; line-height: 1.4; resize: none; outline: none; overflow-y: auto; }
.repl-textarea:focus { border-color: var(--accent); }
.repl-run-btn { height: 26px; padding: 0 0.56rem; border-radius: 4px; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-contrast); font-size: 0.71rem; font-weight: 600; white-space: nowrap; flex-shrink: 0; cursor: pointer; }
.repl-run-btn:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
