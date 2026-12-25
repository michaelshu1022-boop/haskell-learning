<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  extractLocalDefinitions,
  highlightHaskellLines,
  stripTrailingLineComment,
} from '../../engine/haskellHighlighter';
import { useEditorHistory } from '../../composables/useEditorHistory';
import type { CompletionItem, StudioDiagnostic } from '../../types/studio';

const LINE_HEIGHT = 22;
const MAX_COMPLETIONS = 8;

const FALLBACK_COMPLETIONS: CompletionItem[] = [
  { label: 'map', kind: 'function', detail: '(a -> b) -> [a] -> [b]', doc: '对列表每个元素应用映射函数' },
  { label: 'filter', kind: 'function', detail: '(a -> Bool) -> [a] -> [a]', doc: '保留满足谓词条件的元素' },
  { label: 'foldr', kind: 'function', detail: '(a -> b -> b) -> b -> [a] -> b', doc: '从右向左折叠列表' },
  { label: 'foldl', kind: 'function', detail: '(b -> a -> b) -> b -> [a] -> b', doc: '从左向右折叠列表' },
  { label: "foldl'", kind: 'function', detail: '(b -> a -> b) -> b -> [a] -> b', doc: '严格的左折叠，避免 thunk 堆积' },
  { label: 'zipWith', kind: 'function', detail: '(a -> b -> c) -> [a] -> [b] -> [c]', doc: '按位合并两个列表' },
  { label: 'take', kind: 'function', detail: 'Int -> [a] -> [a]', doc: '取出列表前 n 个元素（支持惰性列表）' },
  { label: 'where', kind: 'keyword', detail: 'keyword', doc: '在定义后声明局部辅助绑定' },
  { label: 'let', kind: 'keyword', detail: 'let ... in ...', doc: '引入局部绑定表达式' },
  { label: 'case', kind: 'keyword', detail: 'case expr of', doc: '模式匹配分支表达式' },
  { label: 'Maybe', kind: 'type', detail: 'data Maybe a = Nothing | Just a', doc: '表示可能缺失的值' },
  { label: 'Either', kind: 'type', detail: 'data Either a b = Left a | Right b', doc: '表示二选一或带错误信息的计算结果' },
];

const props = defineProps<{
  modelValue: string;
  diagnostics?: StudioDiagnostic[];
  completions?: CompletionItem[];
  placeholder?: string;
  readOnly?: boolean;
  compact?: boolean;
  submitOnEnter?: boolean;
  minHeight?: string;
  enableHistoryArrows?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'run'): void;
  (e: 'save'): void;
  (e: 'type-check'): void;
  (e: 'history-prev'): void;
  (e: 'history-next'): void;
  (e: 'cursor-change', pos: { line: number; column: number }): void;
}>();

const paddingTop = computed(() => (props.compact ? 8 : 12));
const paddingLeft = computed(() => (props.compact ? 10 : 16));
const gutterWidth = computed(() => (props.compact ? 36 : 48));

const history = useEditorHistory({ value: props.modelValue, start: 0, end: 0 });
let lastEmittedValue: string | null = props.modelValue;

const rootRef = ref<HTMLElement | null>(null);
const viewportRef = ref<HTMLElement | null>(null);
const gutterRef = ref<HTMLElement | null>(null);
const preRef = ref<HTMLElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const measureRef = ref<HTMLElement | null>(null);
const autocompleteListRef = ref<HTMLElement | null>(null);

const charWidth = ref(8.12);
const scrollTop = ref(0);
const scrollLeft = ref(0);
const cursorLine = ref(1);
const cursorCol = ref(1);
const lastSelectionStart = ref(0);
const lastSelectionEnd = ref(0);
const isFocused = ref(false);

// Flash feedback for focusLocation
const flashLine = ref<number | null>(null);
let flashTimer: ReturnType<typeof setTimeout> | null = null;

// Autocomplete state
const autocompleteOpen = ref(false);
const autocompletePrefix = ref('');
const autocompleteTokenStart = ref(0);
const selectedCompletionIndex = ref(0);

// Diagnostic popover & blur timer state
const activeDiagnosticLine = ref<number | null>(null);
const diagnosticPinned = ref(false);
let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;
let blurCloseTimer: ReturnType<typeof setTimeout> | null = null;

const highlightedLines = computed(() =>
  highlightHaskellLines(props.modelValue, props.diagnostics),
);

const lineCount = computed(() => Math.max(1, highlightedLines.value.length));

const diagnosticsByLine = computed(() => {
  const map = new Map<number, StudioDiagnostic[]>();
  for (const diag of props.diagnostics ?? []) {
    const existing = map.get(diag.line);
    if (existing) {
      existing.push(diag);
    } else {
      map.set(diag.line, [diag]);
    }
  }
  return map;
});

const localDefinitions = computed(() => extractLocalDefinitions(props.modelValue));

const mergedCompletions = computed<CompletionItem[]>(() => {
  const base =
    props.completions && props.completions.length > 0
      ? props.completions
      : FALLBACK_COMPLETIONS;

  const byLabel = new Map<string, CompletionItem>();
  for (const item of base) {
    byLabel.set(item.label, item);
  }
  for (const localItem of localDefinitions.value) {
    if (!byLabel.has(localItem.label)) {
      byLabel.set(localItem.label, localItem);
    }
  }
  return Array.from(byLabel.values());
});

const kindPriority: Record<CompletionItem['kind'], number> = {
  local: 0,
  function: 1,
  keyword: 2,
  type: 3,
  operator: 4,
};

const filteredCompletions = computed<CompletionItem[]>(() => {
  if (!autocompleteOpen.value) return [];
  const query = autocompletePrefix.value;
  const queryLower = query.toLowerCase();

  if (!query) {
    return [...mergedCompletions.value]
      .sort((a, b) => kindPriority[a.kind] - kindPriority[b.kind] || a.label.localeCompare(b.label))
      .slice(0, MAX_COMPLETIONS);
  }

  const scored: Array<{ item: CompletionItem; rank: number }> = [];
  for (const item of mergedCompletions.value) {
    const label = item.label;
    const labelLower = label.toLowerCase();
    if (label.startsWith(query)) {
      scored.push({ item, rank: label === query ? 0 : 1 });
    } else if (labelLower.startsWith(queryLower)) {
      scored.push({ item, rank: 2 });
    } else if (labelLower.includes(queryLower)) {
      scored.push({ item, rank: 3 });
    }
  }

  scored.sort(
    (a, b) =>
      a.rank - b.rank ||
      kindPriority[a.item.kind] - kindPriority[b.item.kind] ||
      a.item.label.length - b.item.label.length ||
      a.item.label.localeCompare(b.item.label),
  );

  return scored.slice(0, MAX_COMPLETIONS).map((entry) => entry.item);
});

const autocompletePosition = computed(() => {
  const rootWidth = rootRef.value?.clientWidth ?? 680;
  const rootHeight = rootRef.value?.clientHeight ?? 480;
  const popupWidth = Math.min(360, Math.max(240, rootWidth - 20));
  const rowCount = Math.min(filteredCompletions.value.length, MAX_COMPLETIONS);
  const popupHeight = rowCount * 42 + 30;

  const caretY = paddingTop.value + (cursorLine.value - 1) * LINE_HEIGHT - scrollTop.value;
  const caretX =
    gutterWidth.value + paddingLeft.value + (cursorCol.value - 1) * charWidth.value - scrollLeft.value;

  let top = caretY + LINE_HEIGHT + 4;
  if (props.compact && rootHeight < 220) {
    // Float cleanly above compact drawer editors so popup is never clipped
    top = Math.min(-popupHeight - 6, caretY - popupHeight - 4);
  } else {
    if (top + popupHeight > rootHeight - 8 && caretY - popupHeight - 4 >= 6) {
      top = caretY - popupHeight - 4;
    }
    top = Math.max(6, Math.min(top, Math.max(6, rootHeight - popupHeight - 8)));
  }

  const left = Math.max(
    gutterWidth.value + 4,
    Math.min(caretX, Math.max(gutterWidth.value + 4, rootWidth - popupWidth - 8)),
  );

  return {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(popupWidth)}px`,
  };
});

const activeDiagnostics = computed<StudioDiagnostic[]>(() => {
  if (activeDiagnosticLine.value === null) return [];
  return diagnosticsByLine.value.get(activeDiagnosticLine.value) ?? [];
});

const diagnosticPopoverStyle = computed(() => {
  if (activeDiagnosticLine.value === null) return {};
  const rootWidth = rootRef.value?.clientWidth ?? 680;
  const rootHeight = rootRef.value?.clientHeight ?? 480;
  const popoverWidth = Math.min(390, Math.max(260, rootWidth - gutterWidth.value - 24));
  const estimatedHeight = Math.min(220, activeDiagnostics.value.length * 76 + 24);

  const lineTop = paddingTop.value + (activeDiagnosticLine.value - 1) * LINE_HEIGHT - scrollTop.value;
  let top = lineTop + LINE_HEIGHT + 4;
  if (top + estimatedHeight > rootHeight - 8 && lineTop - estimatedHeight - 4 >= 6) {
    top = lineTop - estimatedHeight - 4;
  }
  top = Math.max(6, Math.min(top, Math.max(6, rootHeight - estimatedHeight - 8)));

  const firstDiag = activeDiagnostics.value[0];
  const colOffset = firstDiag ? Math.max(0, (firstDiag.column - 1) * charWidth.value) : 0;
  const rawLeft = gutterWidth.value + paddingLeft.value + colOffset - scrollLeft.value;
  const left = Math.max(
    gutterWidth.value + 6,
    Math.min(rawLeft, Math.max(gutterWidth.value + 6, rootWidth - popoverWidth - 10)),
  );

  return {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(popoverWidth)}px`,
  };
});

function measureCharWidth() {
  if (!measureRef.value) return;
  const rect = measureRef.value.getBoundingClientRect();
  if (rect.width > 0) {
    charWidth.value = rect.width / 10;
  }
}

function getLineColumnAtOffset(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

function getOffsetAtLineColumn(text: string, targetLine: number, targetCol: number): number {
  const lines = text.split('\n');
  const clampedLine = Math.max(1, Math.min(targetLine, lines.length));
  let offset = 0;
  for (let i = 0; i < clampedLine - 1; i++) {
    offset += lines[i].length + 1;
  }
  const lineText = lines[clampedLine - 1] ?? '';
  const clampedCol = Math.max(1, Math.min(targetCol, lineText.length + 1));
  return offset + (clampedCol - 1);
}

function updateCursorState() {
  const ta = textareaRef.value;
  if (!ta) return;
  lastSelectionStart.value = ta.selectionStart;
  lastSelectionEnd.value = ta.selectionEnd;
  const pos = getLineColumnAtOffset(ta.value, ta.selectionStart);
  if (pos.line !== cursorLine.value || pos.column !== cursorCol.value) {
    cursorLine.value = pos.line;
    cursorCol.value = pos.column;
    emit('cursor-change', pos);
  }
}

function syncScroll() {
  const ta = textareaRef.value;
  if (!ta) return;
  scrollTop.value = ta.scrollTop;
  scrollLeft.value = ta.scrollLeft;
  if (preRef.value) {
    preRef.value.scrollTop = ta.scrollTop;
    preRef.value.scrollLeft = ta.scrollLeft;
  }
  if (gutterRef.value) {
    gutterRef.value.scrollTop = ta.scrollTop;
  }
}

function isCursorInsideStringOrComment(text: string, offset: number): boolean {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const before = text.slice(lineStart, offset);
  let inString = false;
  for (let i = 0; i < before.length; i++) {
    const ch = before[i];
    if (inString) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '-' && before[i + 1] === '-') {
      return true;
    }
  }
  return inString;
}

function triggerAutocomplete(manual: boolean) {
  if (props.readOnly) return;
  const ta = textareaRef.value;
  if (!ta) return;

  const text = ta.value;
  const pos = ta.selectionStart;
  if (ta.selectionStart !== ta.selectionEnd && !manual) {
    closeAutocomplete();
    return;
  }

  if (!manual && isCursorInsideStringOrComment(text, pos)) {
    closeAutocomplete();
    return;
  }

  const lineStart = text.lastIndexOf('\n', pos - 1) + 1;
  const beforeCursor = text.slice(lineStart, pos);
  const identMatch = /[a-zA-Z_][a-zA-Z0-9_']*$/.exec(beforeCursor);
  const prefix = identMatch ? identMatch[0] : '';

  if (!manual && prefix.length < 2) {
    closeAutocomplete();
    return;
  }

  autocompletePrefix.value = prefix;
  autocompleteTokenStart.value = pos - prefix.length;
  autocompleteOpen.value = true;
  selectedCompletionIndex.value = 0;

  if (filteredCompletions.value.length === 0) {
    autocompleteOpen.value = false;
  }
}

function closeAutocomplete() {
  autocompleteOpen.value = false;
  selectedCompletionIndex.value = 0;
}

function scrollActiveCompletionIntoView() {
  nextTick(() => {
    const list = autocompleteListRef.value;
    if (!list) return;
    const active = list.children[selectedCompletionIndex.value] as HTMLElement | undefined;
    active?.scrollIntoView({ block: 'nearest' });
  });
}

function applySnapshotToTextarea(nextValue: string, nextStart: number, nextEnd = nextStart) {
  const ta = textareaRef.value;
  if (ta) {
    ta.value = nextValue;
  }
  lastEmittedValue = nextValue;
  emit('update:modelValue', nextValue);
  lastSelectionStart.value = nextStart;
  lastSelectionEnd.value = nextEnd;

  nextTick(() => {
    const el = textareaRef.value;
    if (!el) return;
    el.setSelectionRange(nextStart, nextEnd);
    updateCursorState();
    syncScroll();
  });
}

function applyTextChange(nextValue: string, nextStart: number, nextEnd = nextStart, atomic = true) {
  const ta = textareaRef.value;
  if (ta) {
    history.syncCaret(ta.selectionStart, ta.selectionEnd);
  }
  history.push({ value: nextValue, start: nextStart, end: nextEnd }, atomic);
  applySnapshotToTextarea(nextValue, nextStart, nextEnd);
}

function acceptCompletion(item: CompletionItem | undefined) {
  const ta = textareaRef.value;
  if (!ta || !item) return;

  const insertion = item.insertText ?? item.label;
  const start = autocompleteTokenStart.value;
  const end = ta.selectionEnd;
  const nextValue = ta.value.slice(0, start) + insertion + ta.value.slice(end);
  const nextCaret = start + insertion.length;

  closeAutocomplete();
  applyTextChange(nextValue, nextCaret, nextCaret);
  ta.focus();
}

function countUnclosedBrackets(line: string): number {
  let balance = 0;
  let inString = false;
  let inChar = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (inChar) {
      if (ch === '\\') i++;
      else if (ch === "'") inChar = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "'" && line[i + 2] === "'") {
      inChar = true;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') balance++;
    else if (ch === ')' || ch === ']' || ch === '}') balance = Math.max(0, balance - 1);
  }
  return balance;
}

function handleEnterKey(ta: HTMLTextAreaElement) {
  const value = ta.value;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineBeforeCursor = value.slice(lineStart, start);

  const baseIndentMatch = /^[ \t]*/.exec(lineBeforeCursor);
  const baseIndent = baseIndentMatch ? baseIndentMatch[0] : '';

  const effective = stripTrailingLineComment(lineBeforeCursor).trimEnd();
  const endsWithIndentKeyword = /(?:^|[\s([{])(?:where|let|do|of|then|else)$/.test(effective);
  const endsWithIndentOperator = /(?:->|\||(?<![=!<>\/])=)$/.test(effective);
  const hasUnclosedBracket = countUnclosedBrackets(effective) > 0;

  const extraIndent =
    endsWithIndentKeyword || endsWithIndentOperator || hasUnclosedBracket ? '  ' : '';
  const inserted = `\n${baseIndent}${extraIndent}`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  const nextPos = start + inserted.length;

  applyTextChange(nextValue, nextPos, nextPos);
}

function handleTabKey(ta: HTMLTextAreaElement, isShift: boolean) {
  const value = ta.value;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const selected = value.slice(start, end);

  if (!isShift && !selected.includes('\n')) {
    const nextValue = value.slice(0, start) + '  ' + value.slice(end);
    applyTextChange(nextValue, start + 2, start + 2);
    return;
  }

  const blockStart = value.lastIndexOf('\n', start - 1) + 1;
  const afterEndNewline = value.indexOf('\n', end);
  const blockEnd = afterEndNewline === -1 ? value.length : afterEndNewline;
  const blockText = value.slice(blockStart, blockEnd);
  const lines = blockText.split('\n');

  if (!isShift) {
    const indented = lines.map((line) => `  ${line}`);
    const nextBlock = indented.join('\n');
    const nextValue = value.slice(0, blockStart) + nextBlock + value.slice(blockEnd);
    const nextStart = start + 2;
    const nextEnd = end + lines.length * 2;
    applyTextChange(nextValue, nextStart, nextEnd);
    return;
  }

  // Shift+Tab: outdent up to 2 spaces (or 1 tab) on current line or all selected lines
  let firstLineRemoved = 0;
  let totalRemoved = 0;
  const outdented = lines.map((line, idx) => {
    let removed = 0;
    if (line.startsWith('  ')) {
      removed = 2;
    } else if (line.startsWith(' ') || line.startsWith('\t')) {
      removed = 1;
    }
    if (idx === 0) firstLineRemoved = removed;
    totalRemoved += removed;
    return line.slice(removed);
  });

  if (totalRemoved === 0) return;

  const nextBlock = outdented.join('\n');
  const nextValue = value.slice(0, blockStart) + nextBlock + value.slice(blockEnd);
  const nextStart = Math.max(blockStart, start - firstLineRemoved);
  const nextEnd = Math.max(nextStart, end - totalRemoved);
  applyTextChange(nextValue, nextStart, nextEnd);
}

function handleInput(e: Event) {
  const ta = e.target as HTMLTextAreaElement;
  lastEmittedValue = ta.value;
  history.push({ value: ta.value, start: ta.selectionStart, end: ta.selectionEnd }, false);
  emit('update:modelValue', ta.value);
  updateCursorState();
  syncScroll();
  if (diagnosticPinned.value) {
    dismissDiagnostic();
  }
  triggerAutocomplete(false);
}

function handleKeydown(e: KeyboardEvent) {
  const ta = textareaRef.value;
  if (!ta) return;

  const isMod = e.ctrlKey || e.metaKey;
  const lowerKey = e.key.toLowerCase();

  // Global editor shortcuts
  if (isMod && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    closeAutocomplete();
    if (e.shiftKey) {
      emit('type-check');
    } else {
      emit('run');
    }
    return;
  }

  if (isMod && lowerKey === 's') {
    e.preventDefault();
    e.stopPropagation();
    emit('save');
    return;
  }

  // Undo / Redo via managed editor history stack (preserves atomic edits)
  if (!props.readOnly && isMod && !e.altKey && lowerKey === 'z') {
    e.preventDefault();
    e.stopPropagation();
    closeAutocomplete();
    const snap = e.shiftKey ? history.redo() : history.undo();
    if (snap) {
      applySnapshotToTextarea(snap.value, snap.start, snap.end);
    }
    return;
  }

  if (!props.readOnly && isMod && !e.altKey && !e.shiftKey && lowerKey === 'y') {
    e.preventDefault();
    e.stopPropagation();
    closeAutocomplete();
    const snap = history.redo();
    if (snap) {
      applySnapshotToTextarea(snap.value, snap.start, snap.end);
    }
    return;
  }

  if (e.ctrlKey && (e.code === 'Space' || e.key === ' ')) {
    e.preventDefault();
    triggerAutocomplete(true);
    return;
  }

  // Autocomplete navigation
  if (autocompleteOpen.value && filteredCompletions.value.length > 0) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedCompletionIndex.value =
        (selectedCompletionIndex.value + 1) % filteredCompletions.value.length;
      scrollActiveCompletionIntoView();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedCompletionIndex.value =
        (selectedCompletionIndex.value - 1 + filteredCompletions.value.length) %
        filteredCompletions.value.length;
      scrollActiveCompletionIntoView();
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      acceptCompletion(filteredCompletions.value[selectedCompletionIndex.value]);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAutocomplete();
      return;
    }
  }

  // Optional single-line history arrow navigation (e.g. GHCi drawer prompt)
  if (
    props.enableHistoryArrows &&
    !ta.value.includes('\n') &&
    !e.shiftKey &&
    !e.altKey &&
    !isMod
  ) {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      emit('history-prev');
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      emit('history-next');
      return;
    }
  }

  if (e.key === 'Escape' && activeDiagnosticLine.value !== null) {
    e.preventDefault();
    dismissDiagnostic();
    return;
  }

  if (props.readOnly) return;

  if (e.key === 'Enter') {
    e.preventDefault();
    if (props.submitOnEnter && !e.shiftKey) {
      closeAutocomplete();
      emit('run');
    } else {
      handleEnterKey(ta);
    }
    return;
  }

  if (e.key === 'Tab') {
    e.preventDefault();
    handleTabKey(ta, e.shiftKey);
  }
}

function handleKeyup(e: KeyboardEvent) {
  updateCursorState();
  if (
    autocompleteOpen.value &&
    ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)
  ) {
    closeAutocomplete();
  }
}

function handleTextareaClick() {
  updateCursorState();
  closeAutocomplete();
  if (diagnosticPinned.value) {
    dismissDiagnostic();
  }
}

function handleTextareaMouseMove(e: MouseEvent) {
  if (diagnosticPinned.value) return;
  const ta = textareaRef.value;
  if (!ta) return;

  const rect = ta.getBoundingClientRect();
  const y = e.clientY - rect.top + ta.scrollTop - paddingTop.value;
  const hoveredLine = Math.floor(y / LINE_HEIGHT) + 1;

  if (hoveredLine >= 1 && hoveredLine <= lineCount.value && diagnosticsByLine.value.has(hoveredLine)) {
    cancelHoverClose();
    activeDiagnosticLine.value = hoveredLine;
  } else if (activeDiagnosticLine.value !== null) {
    scheduleHoverClose();
  }
}

function handleTextareaMouseLeave() {
  if (!diagnosticPinned.value) {
    scheduleHoverClose();
  }
}

function cancelHoverClose() {
  if (hoverCloseTimer) {
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = null;
  }
}

function scheduleHoverClose() {
  cancelHoverClose();
  hoverCloseTimer = setTimeout(() => {
    if (!diagnosticPinned.value) {
      activeDiagnosticLine.value = null;
    }
  }, 180);
}

function dismissDiagnostic() {
  cancelHoverClose();
  diagnosticPinned.value = false;
  activeDiagnosticLine.value = null;
}

function handleGutterLineClick(lineNum: number) {
  if (diagnosticsByLine.value.has(lineNum)) {
    cancelHoverClose();
    if (activeDiagnosticLine.value === lineNum && diagnosticPinned.value) {
      dismissDiagnostic();
    } else {
      activeDiagnosticLine.value = lineNum;
      diagnosticPinned.value = true;
    }
    return;
  }
  focusLocation(lineNum, 1);
}

function handleGutterLineEnter(lineNum: number) {
  if (diagnosticPinned.value) return;
  if (diagnosticsByLine.value.has(lineNum)) {
    cancelHoverClose();
    activeDiagnosticLine.value = lineNum;
  }
}

function handleGutterLineLeave() {
  if (!diagnosticPinned.value) {
    scheduleHoverClose();
  }
}

function handleFocus() {
  if (blurCloseTimer) {
    clearTimeout(blurCloseTimer);
    blurCloseTimer = null;
  }
  isFocused.value = true;
  updateCursorState();
}

function handleBlur() {
  isFocused.value = false;
  if (blurCloseTimer) {
    clearTimeout(blurCloseTimer);
  }
  // Delay closing autocomplete slightly so mousedown on popup item fires cleanly
  blurCloseTimer = setTimeout(() => {
    blurCloseTimer = null;
    if (!isFocused.value) {
      closeAutocomplete();
    }
  }, 140);
}

function kindBadgeLabel(kind: CompletionItem['kind']): string {
  switch (kind) {
    case 'function':
      return 'fn';
    case 'keyword':
      return 'kw';
    case 'type':
      return 'type';
    case 'operator':
      return 'op';
    case 'local':
      return 'local';
  }
}

function sourceLabel(source: StudioDiagnostic['source']): string {
  switch (source) {
    case 'syntax':
      return '语法';
    case 'type':
      return '类型';
    case 'runtime':
      return '运行时';
  }
}

function focusLocation(line: number, column = 1) {
  const ta = textareaRef.value;
  if (!ta) return;

  const offset = getOffsetAtLineColumn(props.modelValue, line, column);
  const clampedLine = Math.max(1, Math.min(line, lineCount.value));

  closeAutocomplete();
  ta.focus();
  ta.setSelectionRange(offset, offset);
  updateCursorState();

  const viewHeight = ta.clientHeight || 360;
  const viewWidth = ta.clientWidth || 500;
  const targetScrollTop = Math.max(
    0,
    paddingTop.value + (clampedLine - 1) * LINE_HEIGHT - viewHeight / 2 + LINE_HEIGHT / 2,
  );
  const targetScrollLeft = Math.max(
    0,
    paddingLeft.value + Math.max(0, column - 1) * charWidth.value - viewWidth * 0.4,
  );

  ta.scrollTo({
    top: targetScrollTop,
    left: targetScrollLeft,
    behavior: 'smooth',
  });

  // Ensure immediate sync in case smooth scroll fires asynchronously
  requestAnimationFrame(syncScroll);

  // Trigger gentle highlight flash on the target line
  flashLine.value = null;
  if (flashTimer) clearTimeout(flashTimer);
  requestAnimationFrame(() => {
    flashLine.value = clampedLine;
    flashTimer = setTimeout(() => {
      flashLine.value = null;
    }, 1350);
  });

  if (diagnosticsByLine.value.has(clampedLine)) {
    cancelHoverClose();
    activeDiagnosticLine.value = clampedLine;
    diagnosticPinned.value = true;
  }
}

function insertAtCursor(text: string) {
  const ta = textareaRef.value;
  const current = props.modelValue;
  const start = ta ? ta.selectionStart : lastSelectionStart.value;
  const end = ta ? ta.selectionEnd : lastSelectionEnd.value;
  const clampedStart = Math.max(0, Math.min(start, current.length));
  const clampedEnd = Math.max(clampedStart, Math.min(end, current.length));

  const nextValue = current.slice(0, clampedStart) + text + current.slice(clampedEnd);
  const nextCaret = clampedStart + text.length;

  closeAutocomplete();
  applyTextChange(nextValue, nextCaret, nextCaret);
  ta?.focus();
}

function focus() {
  textareaRef.value?.focus();
}

watch(
  () => props.diagnostics,
  () => {
    if (
      activeDiagnosticLine.value !== null &&
      !diagnosticsByLine.value.has(activeDiagnosticLine.value)
    ) {
      dismissDiagnostic();
    }
  },
);

watch(
  () => props.modelValue,
  (newVal) => {
    if (newVal !== lastEmittedValue) {
      lastEmittedValue = newVal;
      history.reset({ value: newVal, start: newVal.length, end: newVal.length });
    }
    nextTick(() => {
      syncScroll();
      const ta = textareaRef.value;
      if (ta && document.activeElement === ta) {
        updateCursorState();
      }
    });
  },
);

onMounted(() => {
  measureCharWidth();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(measureCharWidth).catch(() => {});
  }
  emit('cursor-change', { line: cursorLine.value, column: cursorCol.value });
});

onBeforeUnmount(() => {
  if (flashTimer) clearTimeout(flashTimer);
  if (blurCloseTimer) clearTimeout(blurCloseTimer);
  cancelHoverClose();
});

defineExpose({
  focusLocation,
  insertAtCursor,
  focus,
});
</script>

<template>
  <div
    ref="rootRef"
    class="he-root"
    :class="{ 'is-focused': isFocused, 'is-readonly': readOnly, 'is-compact': compact }"
    :style="minHeight ? { minHeight } : undefined"
  >
    <!-- Hidden monospace cell width probe -->
    <span ref="measureRef" class="he-char-measure" aria-hidden="true">0000000000</span>

    <div class="he-body">
      <!-- Line-Number Gutter -->
      <div ref="gutterRef" class="he-gutter" aria-hidden="true">
        <div class="he-gutter-inner">
          <div
            v-for="lineNum in lineCount"
            :key="lineNum"
            class="he-gutter-line"
            :class="{
              'is-active': lineNum === cursorLine,
              'has-error': diagnosticsByLine.has(lineNum),
              'is-flash': lineNum === flashLine,
            }"
            @click="handleGutterLineClick(lineNum)"
            @mouseenter="handleGutterLineEnter(lineNum)"
            @mouseleave="handleGutterLineLeave"
          >
            <span
              v-if="diagnosticsByLine.has(lineNum)"
              class="he-gutter-dot"
              :class="{
                'is-warning': diagnosticsByLine.get(lineNum)?.[0]?.severity === 'warning',
              }"
              :title="diagnosticsByLine.get(lineNum)?.[0]?.message"
            />
            <span class="he-gutter-num">{{ lineNum }}</span>
          </div>
        </div>
      </div>

      <!-- Synchronized Code Viewport -->
      <div ref="viewportRef" class="he-viewport">
        <!-- Highlighted Syntax Layer -->
        <pre ref="preRef" class="he-pre" aria-hidden="true"><div class="he-pre-inner"><div
          v-for="(lineHtml, idx) in highlightedLines"
          :key="idx"
          class="he-code-line"
          :class="{
            'is-active': idx + 1 === cursorLine,
            'is-error': diagnosticsByLine.has(idx + 1),
            'is-flash': idx + 1 === flashLine,
          }"
          v-html="lineHtml || '&#8203;'"
        /></div></pre>

        <!-- Transparent Interactive Textarea Overlay -->
        <textarea
          ref="textareaRef"
          class="he-textarea"
          :value="modelValue"
          :placeholder="placeholder"
          :readonly="readOnly"
          spellcheck="false"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          aria-label="Haskell 代码编辑器"
          @input="handleInput"
          @keydown="handleKeydown"
          @keyup="handleKeyup"
          @click="handleTextareaClick"
          @select="updateCursorState"
          @scroll="syncScroll"
          @focus="handleFocus"
          @blur="handleBlur"
          @mousemove="handleTextareaMouseMove"
          @mouseleave="handleTextareaMouseLeave"
        />
      </div>
    </div>

    <!-- Intelligent Autocomplete Popup -->
    <div
      v-if="autocompleteOpen && filteredCompletions.length > 0"
      class="he-autocomplete"
      :style="autocompletePosition"
      role="listbox"
      aria-label="代码补全建议"
      @mousedown.prevent
    >
      <div ref="autocompleteListRef" class="he-ac-list">
        <button
          v-for="(item, idx) in filteredCompletions"
          :key="`${item.kind}-${item.label}`"
          type="button"
          class="he-ac-item"
          :class="{ 'is-selected': idx === selectedCompletionIndex }"
          role="option"
          :aria-selected="idx === selectedCompletionIndex"
          @mouseenter="selectedCompletionIndex = idx"
          @mousedown.prevent="acceptCompletion(item)"
        >
          <div class="he-ac-top">
            <span class="he-ac-badge" :class="`is-${item.kind}`">
              {{ kindBadgeLabel(item.kind) }}
            </span>
            <span class="he-ac-label">{{ item.label }}</span>
            <span class="he-ac-detail">{{ item.detail }}</span>
          </div>
          <div v-if="item.doc" class="he-ac-doc">{{ item.doc }}</div>
        </button>
      </div>
      <div class="he-ac-footer">
        <span>↑↓ · Enter · Esc</span>
      </div>
    </div>

    <!-- Inline Diagnostic Tooltip Popover -->
    <div
      v-if="activeDiagnostics.length > 0"
      class="he-diag-popover"
      :style="diagnosticPopoverStyle"
      role="tooltip"
      @mouseenter="cancelHoverClose"
      @mouseleave="handleGutterLineLeave"
    >
      <div
        v-for="diag in activeDiagnostics"
        :key="diag.id"
        class="he-diag-card"
        :class="{ 'is-warning': diag.severity === 'warning' }"
      >
        <div class="he-diag-head">
          <span class="he-diag-badge">
            {{ diag.severity === 'warning' ? '警告' : '错误' }}
          </span>
          <span class="he-diag-source">{{ sourceLabel(diag.source) }}</span>
          <span class="he-diag-loc">L{{ diag.line }}:{{ diag.column }}</span>
          <button
            v-if="diagnosticPinned"
            type="button"
            class="he-diag-close"
            aria-label="关闭诊断提示"
            @click="dismissDiagnostic"
          >
            ×
          </button>
        </div>
        <p class="he-diag-msg">{{ diag.message }}</p>
        <p v-if="diag.suggestion" class="he-diag-tip">
          <span class="he-diag-tip-label">建议</span>
          <span>{{ diag.suggestion }}</span>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.he-root {
  --he-bg: #14171d;
  --he-gutter-bg: #101318;
  --he-border: var(--border-code, rgba(232, 236, 242, 0.11));
  --he-ink: #e4e8ef;
  --he-gutter-ink: #646e80;
  --he-gutter-active: #c5cedb;
  --he-active-line: rgba(232, 236, 242, 0.045);
  --he-error-line: rgba(226, 124, 124, 0.12);
  --he-error-dot: #e27c7c;
  --he-warn-dot: #df9a5d;
  --he-caret: #73bfb2;
  --he-selection: rgba(92, 169, 156, 0.32);
  --he-popup-bg: #1b1f27;
  --he-popup-border: rgba(232, 236, 242, 0.14);
  --he-popup-hover: rgba(92, 169, 156, 0.14);

  /* Calm, WCAG AA+ Studio Haskell Syntax Palette */
  --hl-comment: #7c8698;
  --hl-keyword: #d69c6c;
  --hl-type: #78bfa9;
  --hl-fn: #8cb9e8;
  --hl-string: #a7c98e;
  --hl-char: #b8d19c;
  --hl-number: #d8a2ba;
  --hl-operator: #b7c1d4;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--he-bg);
  color: var(--he-ink);
}

:global([data-reader-theme='ink']) .he-root {
  --he-bg: #0e1015;
  --he-gutter-bg: #0a0c10;
  --he-popup-bg: #151820;
}

.he-char-measure {
  position: absolute;
  top: -9999px;
  left: -9999px;
  visibility: hidden;
  pointer-events: none;
  font-family: var(--font-mono);
  font-size: 13.5px;
  line-height: 22px;
  letter-spacing: 0;
  font-variant-ligatures: none;
  white-space: pre;
}

.he-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

/* Line-Number Gutter */
.he-gutter {
  flex: 0 0 48px;
  width: 48px;
  overflow: hidden;
  background: var(--he-gutter-bg);
  border-right: 1px solid var(--he-border);
  user-select: none;
}

.he-gutter-inner {
  padding: 12px 0 64px 0;
}

.he-gutter-line {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: 22px;
  line-height: 22px;
  padding-right: 10px;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--he-gutter-ink);
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.he-gutter-line:hover {
  color: var(--he-gutter-active);
}

.he-gutter-line.is-active {
  background: var(--he-active-line);
  color: var(--he-gutter-active);
}

.he-gutter-line.has-error {
  background: var(--he-error-line);
  color: #f0b1b1;
}

.he-gutter-line.is-flash {
  animation: he-line-flash 1.3s var(--ease-out-quart, cubic-bezier(0.25, 1, 0.5, 1));
}

.he-gutter-dot {
  position: absolute;
  left: 7px;
  top: 50%;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  transform: translateY(-50%);
  background: var(--he-error-dot);
  box-shadow: 0 0 0 2px rgba(226, 124, 124, 0.22);
}

.he-gutter-dot.is-warning {
  background: var(--he-warn-dot);
  box-shadow: 0 0 0 2px rgba(223, 154, 93, 0.22);
}

.he-gutter-num {
  font-variant-numeric: tabular-nums;
}

/* Main Code Viewport */
.he-viewport {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

/* Shared pixel-locked typography between <pre> and <textarea> */
.he-pre,
.he-textarea {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  border: 0;
  box-sizing: border-box;
  font-family: var(--font-mono);
  font-size: 13.5px;
  line-height: 22px;
  letter-spacing: 0;
  tab-size: 2;
  white-space: pre;
  overflow-wrap: normal;
  word-break: normal;
  font-variant-ligatures: none;
  font-kerning: none;
}

.he-pre {
  overflow: hidden;
  pointer-events: none;
  padding: 0;
  background: transparent;
  color: var(--he-ink);
}

.he-pre-inner {
  min-width: 100%;
  width: max-content;
  box-sizing: border-box;
  padding: 12px 48px 64px 16px;
}

.he-code-line {
  height: 22px;
  min-height: 22px;
  line-height: 22px;
  margin: 0 -48px 0 -16px;
  padding: 0 48px 0 16px;
  white-space: pre;
}

.he-code-line.is-active {
  background: var(--he-active-line);
}

.he-code-line.is-error {
  background: var(--he-error-line);
}

.he-code-line.is-flash {
  animation: he-line-flash 1.3s var(--ease-out-quart, cubic-bezier(0.25, 1, 0.5, 1));
}

@keyframes he-line-flash {
  0% {
    background: rgba(92, 169, 156, 0.34);
  }
  40% {
    background: rgba(92, 169, 156, 0.22);
  }
  100% {
    background: transparent;
  }
}

.he-textarea {
  padding: 12px 32px 40px 16px;
  overflow: auto;
  resize: none;
  outline: none;
  background: transparent;
  color: transparent;
  -webkit-text-fill-color: transparent;
  caret-color: var(--he-caret);
}

.he-textarea::placeholder {
  color: rgba(152, 162, 179, 0.45);
  -webkit-text-fill-color: rgba(152, 162, 179, 0.45);
}

.he-textarea::selection {
  background: var(--he-selection);
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.he-textarea:focus {
  outline: none;
}

/* Compact embedding mode (e.g. GHCi slide-over drawer) */
.he-root.is-compact {
  min-height: 92px;
  overflow: visible;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border-strong, rgba(24, 26, 31, 0.22));
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.he-root.is-compact .he-body {
  border-radius: inherit;
}

.he-root.is-compact.is-focused {
  border-color: var(--accent, #1e5a50);
  box-shadow: 0 0 0 3px var(--accent-soft, rgba(30, 90, 80, 0.14));
}

.he-root.is-compact .he-gutter {
  flex: 0 0 36px;
  width: 36px;
}

.he-root.is-compact .he-gutter-inner {
  padding: 8px 0 14px 0;
}

.he-root.is-compact .he-gutter-line {
  padding-right: 7px;
  font-size: 11px;
}

.he-root.is-compact .he-pre-inner {
  padding: 8px 16px 14px 10px;
}

.he-root.is-compact .he-code-line {
  margin: 0 -16px 0 -10px;
  padding: 0 16px 0 10px;
}

.he-root.is-compact .he-textarea {
  padding: 8px 16px 14px 10px;
}

/* Custom subtle dark scrollbars for the editor */
.he-textarea::-webkit-scrollbar {
  width: 9px;
  height: 9px;
}

.he-textarea::-webkit-scrollbar-track {
  background: transparent;
}

.he-textarea::-webkit-scrollbar-thumb {
  background: rgba(152, 162, 179, 0.22);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: content-box;
}

.he-textarea::-webkit-scrollbar-thumb:hover {
  background: rgba(152, 162, 179, 0.36);
  border: 2px solid transparent;
  background-clip: content-box;
}

.he-textarea::-webkit-scrollbar-corner {
  background: transparent;
}

/* Syntax Highlighting Token Styles */
.he-pre :deep(.hl-comment) {
  color: var(--hl-comment);
  font-style: italic;
}

.he-pre :deep(.hl-keyword) {
  color: var(--hl-keyword);
  font-weight: 500;
}

.he-pre :deep(.hl-type) {
  color: var(--hl-type);
}

.he-pre :deep(.hl-fn) {
  color: var(--hl-fn);
}

.he-pre :deep(.hl-string) {
  color: var(--hl-string);
}

.he-pre :deep(.hl-char) {
  color: var(--hl-char);
}

.he-pre :deep(.hl-number) {
  color: var(--hl-number);
}

.he-pre :deep(.hl-operator) {
  color: var(--hl-operator);
}

.he-pre :deep(.hl-error-wave) {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: #e57373;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
  background: rgba(229, 115, 115, 0.14);
  border-radius: 2px;
}

/* Autocomplete Popup */
.he-autocomplete {
  position: absolute;
  z-index: 30;
  display: flex;
  flex-direction: column;
  background: var(--he-popup-bg);
  border: 1px solid var(--he-popup-border);
  border-radius: var(--radius-md, 8px);
  box-shadow: 0 16px 38px -12px rgba(0, 0, 0, 0.62), 0 2px 6px rgba(0, 0, 0, 0.32);
  overflow: hidden;
  font-family: var(--font-sans);
}

.he-ac-list {
  max-height: 336px;
  overflow-y: auto;
  padding: 4px;
}

.he-ac-item {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-sm, 5px);
  background: transparent;
  color: var(--he-ink);
  text-align: left;
  cursor: pointer;
  transition: background-color 90ms ease;
}

.he-ac-item.is-selected {
  background: var(--he-popup-hover);
}

.he-ac-top {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.he-ac-badge {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  height: 17px;
  padding: 0 5px;
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  background: rgba(232, 236, 242, 0.08);
  color: #b4bccb;
}

.he-ac-badge.is-function {
  background: rgba(140, 185, 232, 0.16);
  color: #9ec6f0;
}

.he-ac-badge.is-keyword {
  background: rgba(214, 156, 108, 0.16);
  color: #e2ae82;
}

.he-ac-badge.is-type {
  background: rgba(120, 191, 169, 0.16);
  color: #8ad0ba;
}

.he-ac-badge.is-operator {
  background: rgba(183, 193, 212, 0.14);
  color: #c7d0e0;
}

.he-ac-badge.is-local {
  background: rgba(167, 201, 142, 0.16);
  color: #bad7a4;
}

.he-ac-label {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 600;
  color: #eef2f7;
}

.he-ac-detail {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 11px;
  color: #8f99ab;
  text-align: right;
}

.he-ac-doc {
  padding-left: 41px;
  font-size: 11.5px;
  line-height: 1.35;
  color: #9da6b7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.he-ac-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 4px 8px;
  border-top: 1px solid rgba(232, 236, 242, 0.08);
  background: rgba(10, 12, 16, 0.45);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.02em;
  color: #7d8799;
}

/* Diagnostic Popover */
.he-diag-popover {
  position: absolute;
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: var(--he-popup-bg);
  border: 1px solid rgba(226, 124, 124, 0.36);
  border-radius: var(--radius-md, 8px);
  box-shadow: 0 16px 36px -14px rgba(0, 0, 0, 0.65), 0 2px 6px rgba(0, 0, 0, 0.3);
  font-family: var(--font-sans);
}

.he-diag-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.he-diag-card + .he-diag-card {
  padding-top: 7px;
  border-top: 1px solid rgba(232, 236, 242, 0.08);
}

.he-diag-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.he-diag-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  background: rgba(226, 124, 124, 0.18);
  color: #f09c9c;
}

.he-diag-card.is-warning .he-diag-badge {
  background: rgba(223, 154, 93, 0.18);
  color: #ebb07c;
}

.he-diag-source {
  color: #9ba4b5;
}

.he-diag-loc {
  font-family: var(--font-mono);
  font-size: 11px;
  color: #7f899c;
}

.he-diag-close {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #8f98aa;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.he-diag-close:hover {
  background: rgba(232, 236, 242, 0.1);
  color: #e8ecf2;
}

.he-diag-msg {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #eceff5;
}

.he-diag-tip {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 5px;
  background: rgba(92, 169, 156, 0.12);
  font-size: 11.5px;
  line-height: 1.4;
  color: #b7ded6;
}

.he-diag-tip-label {
  flex: 0 0 auto;
  font-weight: 600;
  color: #7cc9bc;
}
</style>
