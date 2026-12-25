import { computed, ref } from 'vue';

export interface EditorSnapshot {
  value: string;
  start: number;
  end: number;
  timestamp: number;
}

export interface EditorSnapshotInput {
  value: string;
  start: number;
  end: number;
  timestamp?: number;
}

export interface EditorHistoryOptions {
  /** Maximum number of undo snapshots retained (default: 150) */
  maxEntries?: number;
  /** Coalesce sequential typing edits within this window in ms (default: 500) */
  coalesceMs?: number;
}

const DEFAULT_MAX_ENTRIES = 150;
const DEFAULT_COALESCE_MS = 500;

function normalizeSnapshot(input: EditorSnapshotInput): EditorSnapshot {
  const len = input.value.length;
  const start = Math.max(0, Math.min(input.start, len));
  const end = Math.max(start, Math.min(input.end, len));
  return {
    value: input.value,
    start,
    end,
    timestamp: input.timestamp ?? Date.now(),
  };
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

/**
 * Zero-dependency Undo/Redo snapshot stack for textarea-backed code editors.
 *
 * - Sequential typing edits within `coalesceMs` (default 500ms) coalesce into one undo stop.
 * - Programmatic edits (`Enter`, `Tab`, `Shift+Tab`, autocomplete accept, snippet insert) pass
 *   `atomic = true` so they always form distinct, reversible undo/redo checkpoints.
 */
export function useEditorHistory(
  initial: EditorSnapshotInput,
  options: EditorHistoryOptions = {},
) {
  const maxEntries = Math.max(10, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  const coalesceMs = Math.max(0, options.coalesceMs ?? DEFAULT_COALESCE_MS);

  const stack = ref<EditorSnapshot[]>([normalizeSnapshot(initial)]);
  const index = ref(0);
  // Treat initial state as atomic so the first typing burst never overwrites the baseline.
  let lastEntryAtomic = true;

  const current = computed<EditorSnapshot | null>(() => stack.value[index.value] ?? null);
  const canUndo = computed(() => index.value > 0);
  const canRedo = computed(() => index.value < stack.value.length - 1);
  const size = computed(() => stack.value.length);

  /** Update the caret selection on the active snapshot before an atomic edit. */
  function syncCaret(start: number, end: number) {
    const active = stack.value[index.value];
    if (!active) return;
    const len = active.value.length;
    active.start = Math.max(0, Math.min(start, len));
    active.end = Math.max(active.start, Math.min(end, len));
  }

  /**
   * Record a new editor snapshot.
   * Pass `atomic = true` for programmatic edits (Enter, Tab, Shift+Tab, autocomplete, snippets)
   * so they are never merged with adjacent typing bursts.
   */
  function push(input: EditorSnapshotInput, atomic = false) {
    const next = normalizeSnapshot(input);
    const active = stack.value[index.value];

    if (active && active.value === next.value) {
      active.start = next.start;
      active.end = next.end;
      return;
    }

    // Drop any redo tail once new edits diverge from history.
    if (index.value < stack.value.length - 1) {
      stack.value.splice(index.value + 1);
    }

    const canCoalesce =
      !atomic &&
      !lastEntryAtomic &&
      active !== undefined &&
      index.value > 0 &&
      next.timestamp - active.timestamp <= coalesceMs &&
      Math.abs(next.value.length - active.value.length) <= 4 &&
      countNewlines(next.value) === countNewlines(active.value);

    if (canCoalesce) {
      stack.value[index.value] = next;
      return;
    }

    stack.value.push(next);
    if (stack.value.length > maxEntries) {
      const overflow = stack.value.length - maxEntries;
      stack.value.splice(0, overflow);
    }
    index.value = stack.value.length - 1;
    lastEntryAtomic = atomic;
  }

  function undo(): EditorSnapshot | null {
    if (!canUndo.value) return null;
    index.value -= 1;
    lastEntryAtomic = true;
    const snap = stack.value[index.value];
    return snap ? { ...snap } : null;
  }

  function redo(): EditorSnapshot | null {
    if (!canRedo.value) return null;
    index.value += 1;
    lastEntryAtomic = true;
    const snap = stack.value[index.value];
    return snap ? { ...snap } : null;
  }

  function reset(initialSnapshot: EditorSnapshotInput) {
    stack.value = [normalizeSnapshot(initialSnapshot)];
    index.value = 0;
    lastEntryAtomic = true;
  }

  return {
    current,
    canUndo,
    canRedo,
    size,
    push,
    undo,
    redo,
    reset,
    syncCaret,
  };
}
