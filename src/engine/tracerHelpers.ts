import { evaluateOfflineHaskell } from '../services/ghciEngine';
import type {
  VizKind,
  VizListItem,
  VizStep,
  VizTruncationInfo,
} from '../types/studio';

export const MAX_VIZ_ITEMS = 10;
export const MAX_STAGE_DEPTH = 6;

export interface StageTrace {
  name: string;
  label: string;
  vizKind: VizKind;
  inputExpr: string;
  inputSummary: string;
  outputValue: string;
  truncation?: VizTruncationInfo;
  steps: VizStep[];
}

export interface TraceContext {
  preamble: string[];
  stages: StageTrace[];
}

/**
 * Evaluate a sub-expression in an isolated `'ephemeral'` session so tracing
 * NEVER mutates or wipes the user's interactive REPL or GHCi drawer bindings.
 */
export function evalSub(
  expr: string,
  preamble: string[],
): { ok: boolean; value: string; type?: string } {
  const full = preamble.length > 0 ? `${preamble.join('\n')}\n${expr}` : expr;
  const res = evaluateOfflineHaskell(full, 'eval', { sessionId: 'ephemeral' });
  return { ok: res.ok, value: res.stdout.trim(), type: res.inferredType };
}

export function stripOuterParens(expr: string): string {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let inStr = false;
    let inChar = false;
    let wrapsAll = true;
    for (let i = 0; i < s.length - 1; i++) {
      const ch = s[i]!;
      if (inStr) {
        if (ch === '\\' && i + 1 < s.length) i++;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (inChar) {
        if (ch === '\\' && i + 1 < s.length) i++;
        else if (ch === "'") inChar = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === "'") {
        const prev = i > 0 ? s[i - 1] : undefined;
        if (!prev || !/[a-zA-Z0-9_']/.test(prev)) inChar = true;
      } else {
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        if (depth === 0) {
          wrapsAll = false;
          break;
        }
      }
    }
    if (!wrapsAll) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function splitTopLevelTokens(expr: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    while (i < len && /\s/.test(expr[i]!)) i++;
    if (i >= len) break;

    const ch = expr[i]!;
    if (ch === '(' || ch === '[' || ch === '{') {
      const open = ch;
      const close = open === '(' ? ')' : open === '[' ? ']' : '}';
      let depth = 1;
      const start = i++;
      let inStr = false;
      let inChar = false;
      while (i < len && depth > 0) {
        const c = expr[i]!;
        if (inStr) {
          if (c === '\\' && i + 1 < len) i++;
          else if (c === '"') inStr = false;
        } else if (inChar) {
          if (c === '\\' && i + 1 < len) i++;
          else if (c === "'") inChar = false;
        } else if (c === '"') {
          inStr = true;
        } else if (c === "'") {
          const prev = expr[i - 1];
          if (!prev || !/[a-zA-Z0-9_']/.test(prev)) inChar = true;
        } else {
          if (c === open) depth++;
          else if (c === close) depth--;
        }
        i++;
      }
      tokens.push(expr.slice(start, i));
      continue;
    }

    if (ch === '"') {
      const start = i++;
      while (i < len) {
        if (expr[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (expr[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      tokens.push(expr.slice(start, i));
      continue;
    }

    if (ch === "'") {
      const start = i++;
      if (expr[i] === '\\' && i + 1 < len) i += 2;
      else if (i < len) i++;
      if (expr[i] === "'") i++;
      tokens.push(expr.slice(start, i));
      continue;
    }

    const start = i;
    while (i < len && !/\s/.test(expr[i]!) && !'()[]{}'.includes(expr[i]!)) {
      i++;
    }
    if (i === start) i++;
    tokens.push(expr.slice(start, i));
  }

  return tokens;
}

export function splitTopLevelByOp(expr: string, op: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr = false;
  let inChar = false;
  let start = 0;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (inStr) {
      if (ch === '\\' && i + 1 < expr.length) i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (inChar) {
      if (ch === '\\' && i + 1 < expr.length) i++;
      else if (ch === "'") inChar = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "'") {
      const prev = expr[i - 1];
      if (!prev || !/[a-zA-Z0-9_']/.test(prev)) {
        inChar = true;
      }
      continue;
    }

    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (depth === 0 && expr.slice(i, i + op.length) === op) {
      const prev = expr[i - 1];
      const next = expr[i + op.length];
      if (op === '.') {
        if (prev && /\s/.test(prev) && next && /\s/.test(next)) {
          parts.push(expr.slice(start, i).trim());
          start = i + op.length;
          i += op.length - 1;
        }
      } else if (op === ':') {
        if (prev !== ':' && next !== ':') {
          parts.push(expr.slice(start, i).trim());
          start = i + op.length;
          i += op.length - 1;
        }
      } else if (op === '$') {
        if (prev !== '<' && next !== '>') {
          parts.push(expr.slice(start, i).trim());
          start = i + op.length;
          i += op.length - 1;
        }
      } else {
        parts.push(expr.slice(start, i).trim());
        start = i + op.length;
        i += op.length - 1;
      }
    }
  }
  const tail = expr.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/** Parse a top-level evaluated Haskell list literal `"[a, b, c]"` into element strings. */
export function parseEvaluatedList(listStr: string): string[] | null {
  const trimmed = listStr.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  return splitTopLevelComma(inner);
}

/** Parse a top-level evaluated Haskell tuple `"(a, b)"` into component strings. */
export function parseEvaluatedTuple(tupleStr: string): string[] | null {
  const trimmed = tupleStr.trim();
  if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return null;
  const parts = splitTopLevelComma(inner);
  return parts.length >= 2 ? parts : null;
}

function splitTopLevelComma(inner: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let inStr = false;
  let inChar = false;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (inStr) {
      if (ch === '\\' && i + 1 < inner.length) i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (inChar) {
      if (ch === '\\' && i + 1 < inner.length) i++;
      else if (ch === "'") inChar = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "'") {
      const prev = inner[i - 1];
      if (!prev || !/[a-zA-Z0-9_']/.test(prev)) inChar = true;
    } else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) {
      items.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = inner.slice(start).trim();
  if (last) items.push(last);
  return items;
}

export function makeItems(
  vals: string[],
  statusFn: (idx: number) => VizListItem['status'] = () => 'idle',
): VizListItem[] {
  return vals.map((v, idx) => ({
    id: `item-${idx}`,
    value: v,
    status: statusFn(idx),
  }));
}

export function formatList(vals: string[]): string {
  return `[${vals.join(', ')}]`;
}

export function truncateSummary(text: string, maxLen = 30): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1)}…`;
}

export function computeTruncation(
  totalCount: number,
  limit = MAX_VIZ_ITEMS,
): VizTruncationInfo | undefined {
  if (totalCount <= limit) return undefined;
  return {
    shown: limit,
    total: totalCount,
    omitted: totalCount - limit,
  };
}

export function truncationSuffix(trunc?: VizTruncationInfo): string {
  if (!trunc) return '';
  return `（显示前 ${trunc.shown} / 共 ${trunc.total} 项，其余 ${trunc.omitted} 项已省略，最终结果基于完整输入计算）`;
}

export function applyTruncationToSteps(
  steps: VizStep[],
  trunc?: VizTruncationInfo,
): VizStep[] {
  if (!trunc) return steps;
  return steps.map((step) => ({
    ...step,
    truncation: step.truncation ?? trunc,
  }));
}

/**
 * Check whether an expression contains a top-level infix operator of lower precedence than `.`
 * (such as `+`, `-`, `*`, `/`, `==`, `++`, `>>=`, `<$>`, etc.), preventing illegal desugaring
 * of `1 + sum . map (*2) $ [1..5]`.
 */
function hasTopLevelLowerPrecedenceOp(expr: string): boolean {
  const tokens = splitTopLevelTokens(expr);
  if (tokens.length < 3) return false;
  const lowerOps = new Set([
    '+', '-', '*', '/', '^', '^^', '**',
    '==', '/=', '<', '>', '<=', '>=',
    '&&', '||', '++', ':', '>>=', '>>', '<$>', '<*>', '<|>', '!!',
  ]);
  for (let i = 1; i < tokens.length - 1; i++) {
    const tok = tokens[i]!;
    if (lowerOps.has(tok) || (tok.startsWith('`') && tok.endsWith('`'))) {
      return true;
    }
  }
  return false;
}

/**
 * Desugar right-associative `$` and `(f . g . h) x` into nested applications `f (g (h x))`
 * while respecting operator precedence so `.` is never desugared below `+`/`*`/etc.
 */
export function desugarPipesAndCompose(expr: string): string {
  const s = stripOuterParens(expr);

  // 1. Handle `$` (infixr 0, lowest precedence): `a $ b $ c` => `a (b (c))`
  const dollarParts = splitTopLevelByOp(s, '$');
  if (dollarParts.length >= 2) {
    // If any left-hand `$` segment has a lower-precedence binary operator around `.`
    // (like `1 + sum . map (*2)`), refuse to rewrite `.` below `+`.
    for (let i = 0; i < dollarParts.length - 1; i++) {
      if (hasTopLevelLowerPrecedenceOp(stripOuterParens(dollarParts[i]!))) {
        return s;
      }
    }
    let acc = desugarPipesAndCompose(dollarParts[dollarParts.length - 1]!);
    for (let i = dollarParts.length - 2; i >= 0; i--) {
      const fnPart = stripOuterParens(dollarParts[i]!);
      const dotParts = splitTopLevelByOp(fnPart, '.');
      if (dotParts.length >= 2) {
        for (let j = dotParts.length - 1; j >= 0; j--) {
          acc = `${stripOuterParens(dotParts[j]!)} (${acc})`;
        }
      } else {
        acc = `${fnPart} (${acc})`;
      }
    }
    return acc;
  }

  // 2. Handle `(f . g . h) arg`
  const tokens = splitTopLevelTokens(s);
  if (tokens.length === 2 && tokens[0]!.startsWith('(') && tokens[0]!.endsWith(')')) {
    const fnInner = stripOuterParens(tokens[0]!);
    if (!hasTopLevelLowerPrecedenceOp(fnInner)) {
      const dotParts = splitTopLevelByOp(fnInner, '.');
      if (dotParts.length >= 2) {
        let acc = desugarPipesAndCompose(tokens[1]!);
        for (let j = dotParts.length - 1; j >= 0; j--) {
          acc = `${stripOuterParens(dotParts[j]!)} (${acc})`;
        }
        return acc;
      }
    }
  }

  return s;
}

const STREAM_PRESERVING_HEADS = new Set([
  'map',
  'filter',
  'concatMap',
  'fmap',
  'scanl',
  'scanl1',
  'drop',
  'dropWhile',
  'tail',
  'nub',
]);

/**
 * Recursively determine whether an expression produces a potentially infinite lazy stream
 * (e.g. `[1..]`, `iterate (+1) 1`, `map (*2) (iterate (+1) 1)`, `filter odd . iterate (+1) $ 1`).
 */
export function isInfiniteLikeExpr(expr: string, depth = 0): boolean {
  if (depth > 8) return false;
  const s = stripOuterParens(desugarPipesAndCompose(expr));
  if (!s) return false;
  if (/\.\.\s*\]$/.test(s) || /^(?:repeat|iterate|cycle)\b/.test(s)) {
    return true;
  }

  // Infix `<$>` over an infinite stream
  const fmapInfix = splitTopLevelByOp(s, '<$>');
  if (fmapInfix.length === 2) {
    return isInfiniteLikeExpr(fmapInfix[1]!, depth + 1);
  }

  // Infix `++` with an infinite operand
  const appendParts = splitTopLevelByOp(s, '++');
  if (appendParts.length >= 2) {
    return appendParts.some((p) => isInfiniteLikeExpr(p, depth + 1));
  }

  const tokens = splitTopLevelTokens(s);
  const head = tokens[0] ?? '';

  if (STREAM_PRESERVING_HEADS.has(head)) {
    const listArg = tokens[tokens.length - 1];
    if (listArg) return isInfiniteLikeExpr(listArg, depth + 1);
  }
  if (head === 'zip' && tokens.length >= 3) {
    return (
      isInfiniteLikeExpr(tokens[1]!, depth + 1) &&
      isInfiniteLikeExpr(tokens.slice(2).join(' '), depth + 1)
    );
  }
  if (head === 'zipWith' && tokens.length >= 4) {
    return (
      isInfiniteLikeExpr(tokens[2]!, depth + 1) &&
      isInfiniteLikeExpr(tokens.slice(3).join(' '), depth + 1)
    );
  }

  return false;
}

/** Check if an expression is a simple literal/range/variable (no upstream stage needed). */
export function isTrivialDataExpr(expr: string): boolean {
  const s = stripOuterParens(expr);
  if (!s) return true;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return true;
  if (/^"[^"]*"$/.test(s) || /^'.'$/.test(s)) return true;
  if (/^(?:True|False|Nothing|\[\])$/.test(s)) return true;
  if (
    /^(?:Just|Right|Left)\s+(?:-?\d+(?:\.\d+)?|"[^"]*"|'.'|True|False|[a-z_][a-zA-Z0-9_']*)$/.test(
      s,
    )
  ) {
    return true;
  }
  if (/^[a-z_][a-zA-Z0-9_']*$/.test(s)) return true;
  if (s.startsWith('[') && s.endsWith(']') && !s.includes('|')) {
    const inner = s.slice(1, -1);
    if (!/[a-z]{2,}\s+/.test(inner)) return true;
  }
  return false;
}
