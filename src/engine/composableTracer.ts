import { evaluateOfflineHaskell, resetOfflineSession } from '../services/ghciEngine';
import type {
  CompositeStage,
  VizCallFrame,
  VizKind,
  VizListItem,
  VizStep,
} from '../types/studio';

const MAX_VIZ_ITEMS = 10;
const MAX_STAGE_DEPTH = 4;

export interface ComposableTraceOutput {
  vizKind: VizKind;
  vizTitle: string;
  vizSubtitle: string;
  stages: CompositeStage[];
  steps: VizStep[];
}

interface StageTrace {
  name: string;
  label: string;
  vizKind: VizKind;
  inputExpr: string;
  inputSummary: string;
  outputValue: string;
  steps: VizStep[];
}

interface TraceContext {
  preamble: string[];
  stages: StageTrace[];
}

// ============================================================================
// 1. Expression Lexing & Structural Parsing Utilities
// ============================================================================

function evalSub(expr: string, preamble: string[]): { ok: boolean; value: string; type?: string } {
  resetOfflineSession();
  const full = preamble.length > 0 ? `${preamble.join('\n')}\n${expr}` : expr;
  const res = evaluateOfflineHaskell(full, 'eval');
  return { ok: res.ok, value: res.stdout.trim(), type: res.inferredType };
}

export function stripOuterParens(expr: string): string {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let inStr = false;
    let wrapsAll = true;
    for (let i = 0; i < s.length - 1; i++) {
      const ch = s[i]!;
      if (ch === '"' && s[i - 1] !== '\\') inStr = !inStr;
      else if (!inStr) {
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
      while (i < len && depth > 0) {
        if (expr[i] === '"' && expr[i - 1] !== '\\') inStr = !inStr;
        else if (!inStr) {
          if (expr[i] === open) depth++;
          else if (expr[i] === close) depth--;
        }
        i++;
      }
      tokens.push(expr.slice(start, i));
      continue;
    }

    if (ch === '"') {
      const start = i++;
      while (i < len && !(expr[i] === '"' && expr[i - 1] !== '\\')) i++;
      if (i < len) i++;
      tokens.push(expr.slice(start, i));
      continue;
    }

    if (ch === "'") {
      const start = i++;
      if (expr[i] === '\\') i += 2;
      else i++;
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
    if (ch === '"' && !inChar && expr[i - 1] !== '\\') {
      inStr = !inStr;
      continue;
    }
    if (ch === "'" && !inStr && expr[i - 1] !== '\\') {
      const prev = expr[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
      continue;
    }
    if (inStr || inChar) continue;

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

export function parseEvaluatedList(listStr: string): string[] | null {
  const trimmed = listStr.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  const items: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch === '"' && inner[i - 1] !== '\\') inStr = !inStr;
    else if (!inStr) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      else if (ch === ',' && depth === 0) {
        items.push(inner.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  const last = inner.slice(start).trim();
  if (last) items.push(last);
  return items;
}

function makeItems(
  vals: string[],
  statusFn: (idx: number) => VizListItem['status'] = () => 'idle',
): VizListItem[] {
  return vals.map((v, idx) => ({
    id: `item-${idx}`,
    value: v,
    status: statusFn(idx),
  }));
}

function formatList(vals: string[]): string {
  return `[${vals.join(', ')}]`;
}

function truncateSummary(text: string, maxLen = 30): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1)}…`;
}

function isInfiniteLikeExpr(expr: string): boolean {
  const s = stripOuterParens(expr);
  return /\.\.\s*\]$/.test(s) || /^(?:repeat|iterate|cycle)\b/.test(s);
}

/** Check if an expression is a simple literal/range/variable (no upstream stage needed) */
function isTrivialDataExpr(expr: string): boolean {
  const s = stripOuterParens(expr);
  if (!s) return true;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return true;
  if (/^"[^"]*"$/.test(s) || /^'.'$/.test(s)) return true;
  if (/^(?:True|False|Nothing|\[\])$/.test(s)) return true;
  if (/^(?:Just|Right|Left)\s+(?:-?\d+(?:\.\d+)?|"[^"]*"|'.'|True|False|[a-z_][a-zA-Z0-9_']*)$/.test(s)) return true;
  if (/^[a-z_][a-zA-Z0-9_']*$/.test(s)) return true;
  // Simple list literal like [1, 2, 3] or range [1..8] or [1,3..9] (not list comprehension)
  if (s.startsWith('[') && s.endsWith(']') && !s.includes('|')) {
    // Check that no element looks like a complex function call
    const inner = s.slice(1, -1);
    if (!/[a-z]{2,}\s+/.test(inner)) return true;
  }
  return false;
}

/** Desugar right-associative `$` and `(f . g . h) x` into nested applications `f (g (h x))` */
function desugarPipesAndCompose(expr: string): string {
  const s = stripOuterParens(expr);

  // 1. Handle `$` (lowest precedence, right-associative): `a $ b $ c` => `a (b (c))`
  const dollarParts = splitTopLevelByOp(s, '$');
  if (dollarParts.length >= 2) {
    let acc = desugarPipesAndCompose(dollarParts[dollarParts.length - 1]!);
    for (let i = dollarParts.length - 2; i >= 0; i--) {
      const fnPart = stripOuterParens(dollarParts[i]!);
      // If fnPart itself is a composition chain `f . g`, expand right-to-left over acc!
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
    const dotParts = splitTopLevelByOp(fnInner, '.');
    if (dotParts.length >= 2) {
      let acc = desugarPipesAndCompose(tokens[1]!);
      for (let j = dotParts.length - 1; j >= 0; j--) {
        acc = `${stripOuterParens(dotParts[j]!)} (${acc})`;
      }
      return acc;
    }
  }

  return s;
}

// ============================================================================
// 2. Primitive Stage Trace Builders (30+ Core Prelude Functions)
// ============================================================================

function buildMapStage(
  fnExpr: string,
  listValStr: string,
  outputVal: string,
  preamble: string[],
  isConcatMap = false,
  fnTitle = 'map',
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const mappedPerItem: string[] = [];
  const expandedPerItem: string[][] = [];
  for (const val of shown) {
    const r = evalSub(`(${fnExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    mappedPerItem.push(r.value);
    if (isConcatMap) {
      expandedPerItem.push(parseEvaluatedList(r.value) ?? [r.value]);
    }
  }

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: `${fnTitle} 输入列表就绪`,
    rule: '输入求值 Input',
    ruleKind: 'input',
    stepVizKind: 'map',
    expression: `${fnTitle} ${fnExpr} ${formatList(shown)}`,
    highlightExpr: formatList(shown),
    explanation: isConcatMap
      ? `concatMap 将函数 ${fnExpr} 映射到每个元素得到子列表，并依次展平拼接为单层结果列表。`
      : `准备将纯函数 ${fnExpr} 依次映射到输入列表的 ${shown.length} 个元素上，原列表保持不可变。`,
    inputItems: makeItems(shown, () => 'idle'),
    operatorLabel: fnExpr,
    transformDetail: `等待应用 ${fnExpr}`,
    outputItems: [],
  });

  const producedSoFar: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const y = mappedPerItem[i]!;
    const added = isConcatMap ? expandedPerItem[i]! : [y];
    const startNewIdx = producedSoFar.length;
    producedSoFar.push(...added);
    const rest = shown.slice(i + 1);
    steps.push({
      index: steps.length,
      title: isConcatMap
        ? `展平映射第 ${i + 1} 项：${x} → ${y}`
        : `映射第 ${i + 1} 个元素：${x} → ${y}`,
      rule: isConcatMap ? '展平映射 ConcatMap' : '函数映射 Map',
      ruleKind: 'transform',
      stepVizKind: 'map',
      expression:
        rest.length > 0
          ? `${producedSoFar.join(' : ')} : ${fnTitle} ${fnExpr} ${formatList(rest)}`
          : formatList(producedSoFar),
      highlightExpr: `${fnExpr} ${x} ⇒ ${y}`,
      explanation: isConcatMap
        ? `元素 ${x} 经 ${fnExpr} 生成子列表 ${y}，随即展平追加至结果列表尾部。`
        : `取出元素 ${x} 送入函数 ${fnExpr}，计算得到 ${y} 并通过构造子 (:) 接入结果列表。`,
      inputItems: makeItems(shown, (idx) =>
        idx === i ? 'active' : idx < i ? 'accepted' : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: fnExpr,
      transformDetail: `${x} → ${y}`,
      outputItems: producedSoFar.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx >= startNewIdx ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: `${fnTitle} 汇聚结果`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'map',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `本阶段全部 ${shown.length} 项处理完毕，产出列表 ${outputVal}。`,
    inputItems: makeItems(shown, () => 'accepted'),
    operatorLabel: fnExpr,
    transformDetail: `产出 ${truncateSummary(outputVal, 20)}`,
    outputItems: (parseEvaluatedList(outputVal) ?? producedSoFar)
      .slice(0, MAX_VIZ_ITEMS + 4)
      .map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `${fnTitle} ${truncateSummary(fnExpr, 18)}`,
    label: `${fnTitle} ${fnExpr}`,
    vizKind: 'map',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    steps,
  };
}

function buildFilterStage(
  predExpr: string,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const flags: boolean[] = [];
  for (const val of shown) {
    const r = evalSub(`(${predExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    flags.push(r.value === 'True');
  }

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: '输入列表进入谓词门',
    rule: '输入求值 Input',
    ruleKind: 'input',
    stepVizKind: 'filter',
    expression: `filter ${predExpr} ${formatList(shown)}`,
    highlightExpr: formatList(shown),
    explanation: `准备使用谓词函数 ${predExpr} 逐一检验 ${shown.length} 个元素：返回 True 保留，False 剔除。`,
    inputItems: makeItems(shown, () => 'idle'),
    operatorLabel: predExpr,
    transformDetail: `等待判定 ${predExpr}`,
    outputItems: [],
  });

  const kept: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const ok = flags[i]!;
    if (ok) kept.push(x);
    const rest = shown.slice(i + 1);
    steps.push({
      index: steps.length,
      title: ok ? `判定 ${x}：True ✓ 保留` : `判定 ${x}：False × 剔除`,
      rule: ok ? '谓词通过 Keep' : '谓词剔除 Drop',
      ruleKind: 'predicate',
      stepVizKind: 'filter',
      expression:
        rest.length > 0
          ? `${kept.length > 0 ? `${kept.join(' : ')} : ` : ''}filter ${predExpr} ${formatList(rest)}`
          : formatList(kept),
      highlightExpr: `${predExpr} ${x} == ${ok ? 'True' : 'False'}`,
      explanation: ok
        ? `${predExpr} ${x} 求值为 True，元素 ${x} 通过谓词门并进入结果列表。`
        : `${predExpr} ${x} 求值为 False，元素 ${x} 被剔除丢弃。`,
      inputItems: makeItems(shown, (idx) => {
        if (idx === i) return 'active';
        if (idx < i) return flags[idx] ? 'accepted' : 'rejected';
        return 'idle';
      }),
      activeInputIndex: i,
      operatorLabel: predExpr,
      transformDetail: `${predExpr} ${x} = ${ok ? 'True ✓' : 'False ×'}`,
      outputItems: kept.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: ok && idx === kept.length - 1 ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: '谓词筛选完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'filter',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `共检验 ${shown.length} 项，保留满足 ${predExpr} 的 ${kept.length} 项：${outputVal}。`,
    inputItems: makeItems(shown, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: predExpr,
    transformDetail: `保留 ${kept.length} / ${shown.length} 项`,
    outputItems: kept.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `filter ${truncateSummary(predExpr, 16)}`,
    label: `filter ${predExpr}`,
    vizKind: 'filter',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    steps,
  };
}

function buildZipStage(
  kind: 'zip' | 'zip3' | 'zipWith',
  opExpr: string | null,
  listStrs: string[],
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const parsed = listStrs.map((s) => parseEvaluatedList(s));
  if (parsed.some((p) => !p || p.length === 0)) return null;
  const lists = parsed.map((p) => p!.slice(0, MAX_VIZ_ITEMS));
  const pairCount = Math.min(...lists.map((l) => l.length));

  const opClean = opExpr ? stripOuterParens(opExpr) : '(,)';
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const outVals: string[] = [];

  for (let i = 0; i < pairCount; i++) {
    if (kind === 'zip') {
      outVals.push(`(${lists[0]![i]}, ${lists[1]![i]})`);
    } else if (kind === 'zip3') {
      outVals.push(`(${lists[0]![i]}, ${lists[1]![i]}, ${lists[2]![i]})`);
    } else {
      const r = evalSub(`(${opExpr}) (${lists[0]![i]}) (${lists[1]![i]})`, preamble);
      if (!r.ok) return null;
      outVals.push(r.value);
    }
  }

  const vizKind: VizKind = kind === 'zipWith' ? 'zipWith' : 'zip';
  const titleName = kind === 'zipWith' ? `zipWith ${opExpr}` : kind;
  const steps: VizStep[] = [];

  steps.push({
    index: 0,
    title: kind === 'zip3' ? '三轨道列表对齐就绪' : '双轨道列表对齐就绪',
    rule: '轨道对齐 Input',
    ruleKind: 'input',
    stepVizKind: vizKind,
    expression:
      kind === 'zipWith'
        ? `zipWith ${opExpr} ${formatList(lists[0]!)} ${formatList(lists[1]!)}`
        : `${kind} ${lists.map(formatList).join(' ')}`,
    highlightExpr: lists.map(formatList).join(' ∥ '),
    explanation: `${titleName} 将输入列表按索引逐位对齐，并以最短列表长度（${pairCount}）为界同步配对组合。`,
    inputItems: makeItems(lists[0]!, () => 'idle'),
    secondaryItems: makeItems(lists[1]!, () => 'idle'),
    tertiaryItems: lists[2] ? makeItems(lists[2], () => 'idle') : undefined,
    operatorLabel: kind === 'zipWith' ? opExpr! : kind === 'zip3' ? '(,,)' : '(,)',
    transformDetail: `共 ${pairCount} 组配对`,
    outputItems: [],
  });

  for (let i = 0; i < pairCount; i++) {
    const a = lists[0]![i]!;
    const b = lists[1]![i]!;
    const c = lists[2]?.[i];
    const out = outVals[i]!;
    const produced = outVals.slice(0, i + 1);
    const detail =
      kind === 'zipWith'
        ? isInfixSym
          ? `${a} ${opClean} ${b} = ${out}`
          : `${opExpr} ${a} ${b} = ${out}`
        : c !== undefined
          ? `(${a}, ${b}, ${c})`
          : `(${a}, ${b})`;

    steps.push({
      index: steps.length,
      title: `配对第 ${i + 1} 组 → ${out}`,
      rule: kind === 'zipWith' ? '逐位归约 ZipWith' : '元组配对 Zip',
      ruleKind: 'transform',
      stepVizKind: vizKind,
      expression:
        i + 1 < pairCount
          ? `${produced.join(' : ')} : ${titleName} ...`
          : formatList(produced),
      highlightExpr: detail,
      explanation:
        kind === 'zipWith'
          ? `同步取出 A[${i}] = ${a} 与 B[${i}] = ${b}，代入二元算子 ${opExpr} 得到 ${out}。`
          : `同步取出第 ${i + 1} 位元素打包为不可变元组 ${out}。`,
      inputItems: makeItems(lists[0]!, (idx) => (idx === i ? 'active' : idx < i ? 'accepted' : 'idle')),
      secondaryItems: makeItems(lists[1]!, (idx) => (idx === i ? 'active' : idx < i ? 'accepted' : 'idle')),
      tertiaryItems: lists[2]
        ? makeItems(lists[2], (idx) => (idx === i ? 'active' : idx < i ? 'accepted' : 'idle'))
        : undefined,
      activeInputIndex: i,
      operatorLabel: kind === 'zipWith' ? opExpr! : kind === 'zip3' ? '(,,)' : '(,)',
      transformDetail: detail,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: `${titleName} 配对完成`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: vizKind,
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `任一输入列表耗尽后自然停止，产出 ${outputVal}。`,
    inputItems: makeItems(lists[0]!, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    secondaryItems: makeItems(lists[1]!, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    tertiaryItems: lists[2]
      ? makeItems(lists[2], (idx) => (idx < pairCount ? 'accepted' : 'rejected'))
      : undefined,
    operatorLabel: kind === 'zipWith' ? opExpr! : kind === 'zip3' ? '(,,)' : '(,)',
    transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
    outputItems: outVals.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: titleName,
    label: titleName,
    vizKind,
    inputExpr: listStrs.join(' ∥ '),
    inputSummary: truncateSummary(listStrs.join(' ∥ '), 22),
    outputValue: outputVal,
    steps,
  };
}

function buildFoldOrScanStage(
  fnName: 'foldr' | 'foldl' | "foldl'" | 'foldr1' | 'foldl1' | 'scanl' | 'scanr',
  opExpr: string,
  initVal: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const isRight = fnName === 'foldr' || fnName === 'foldr1' || fnName === 'scanr';
  const isStrict = fnName === "foldl'";
  const isScan = fnName === 'scanl' || fnName === 'scanr';
  const isOne = fnName === 'foldr1' || fnName === 'foldl1';
  const vizKind: VizKind = isRight ? 'foldr' : 'foldl';

  const opClean = stripOuterParens(opExpr);
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const fmtBin = (a: string, b: string) =>
    isInfixSym ? `(${a} ${opClean} ${b})` : `(${opExpr} ${a} ${b})`;

  const steps: VizStep[] = [];

  if (isRight) {
    const startAcc = isOne ? shown[shown.length - 1]! : initVal!;
    const workItems = isOne ? shown.slice(0, -1) : shown;
    const nestedFull = workItems.reduceRight((acc, x) => fmtBin(x, acc), startAcc);

    steps.push({
      index: 0,
      title: isScan ? 'scanr 右扫描初始化' : `${fnName} 右结合结构展开`,
      rule: isScan ? '右扫描 Scanr' : '右结合展开 Foldr',
      ruleKind: 'input',
      stepVizKind: 'foldr',
      expression: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''} ${formatList(shown)}`,
      highlightExpr: nestedFull,
      explanation: `${fnName} 以最右侧 ${startAcc} 为起点自右向左结合：${nestedFull}${isScan ? '，并记录每步中间结果列表' : ''}。`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: opExpr,
      transformDetail: `初始 z = ${startAcc}`,
      accumulator: { label: '右结合归约式', value: startAcc, expr: nestedFull, isThunk: false },
      outputItems: isScan ? [{ id: 'scan-0', value: startAcc, status: 'produced' }] : undefined,
    });

    let acc = startAcc;
    const scanOut = [startAcc];
    for (let i = workItems.length - 1; i >= 0; i--) {
      const x = workItems[i]!;
      const next = evalSub(`(${opExpr}) (${x}) (${acc})`, preamble);
      if (!next.ok) return null;
      const prevAcc = acc;
      acc = next.value;
      scanOut.unshift(acc);
      const remaining = workItems.slice(0, i);
      const currentExpr = remaining.reduceRight((a, el) => fmtBin(el, a), acc);
      steps.push({
        index: steps.length,
        title: `自右向左归约 ${x} → ${acc}`,
        rule: isScan ? '右扫描记录 Scanr' : '右结合归约 Reduce',
        ruleKind: 'accumulate',
        stepVizKind: 'foldr',
        expression: currentExpr,
        highlightExpr: `${fmtBin(x, prevAcc)} ⇒ ${acc}`,
        explanation: `计算 ${fmtBin(x, prevAcc)} 得到 ${acc}${isScan ? ' 并插入扫描结果列表头部' : ''}。`,
        inputItems: makeItems(shown, (idx) =>
          idx === i ? 'active' : idx > i ? 'accumulated' : 'idle',
        ),
        activeInputIndex: i,
        operatorLabel: opExpr,
        transformDetail: `${x} ${isInfixSym ? opClean : opExpr} ${prevAcc} = ${acc}`,
        accumulator: { label: '当前右归约值', value: acc, expr: currentExpr, isThunk: false },
        outputItems: isScan
          ? scanOut.map((v, idx) => ({
              id: `scan-${idx}`,
              value: v,
              status: idx === 0 ? 'produced' : 'accepted',
            }))
          : undefined,
      });
    }

    steps.push({
      index: steps.length,
      title: `${fnName} 归约完成`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'foldr',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `右结合折叠完毕，产出最终结果 ${outputVal}。`,
      inputItems: makeItems(shown, () => 'accumulated'),
      operatorLabel: opExpr,
      transformDetail: `结果 = ${outputVal}`,
      accumulator: { label: '最终结果', value: outputVal, expr: outputVal, isThunk: false },
      outputItems: isScan
        ? scanOut.map((v, idx) => ({ id: `scan-${idx}`, value: v, status: 'produced' }))
        : undefined,
    });

    return {
      name: `${fnName} ${opExpr}`,
      label: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''}`,
      vizKind: 'foldr',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      steps,
    };
  }

  // Left fold / scan: foldl, foldl', foldl1, scanl
  const startAcc = isOne ? shown[0]! : initVal!;
  const workStart = isOne ? 1 : 0;
  steps.push({
    index: 0,
    title: isScan
      ? 'scanl 左扫描初始化'
      : isStrict
        ? "foldl' 严格左折叠初始化"
        : `${fnName} 惰性左折叠初始化`,
    rule: isStrict ? 'WHNF 初始值' : isScan ? '左扫描 Scanl' : '左结合初始化',
    ruleKind: 'input',
    stepVizKind: 'foldl',
    expression: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''} ${formatList(shown)}`,
    highlightExpr: `acc = ${startAcc}`,
    explanation: isStrict
      ? `foldl' 从左向右遍历，每步用 seq 将累加器强制求值到 WHNF（O(1) 堆空间）。`
      : isScan
        ? `scanl 从左向右累加，并将每一步的累加器快照都保留在结果列表中。`
        : `${fnName} 从左向右构造左嵌套 Thunk 链，抵达表尾后再统一强制展开。`,
    inputItems: makeItems(shown, (idx) => (isOne && idx === 0 ? 'accumulated' : 'idle')),
    operatorLabel: opExpr,
    transformDetail: `acc₀ = ${startAcc}`,
    accumulator: {
      label: isStrict || isScan ? 'WHNF 累加器' : 'Thunk 累加器',
      value: startAcc,
      expr: startAcc,
      isThunk: !isStrict && !isScan,
    },
    outputItems: isScan ? [{ id: 'scan-0', value: startAcc, status: 'produced' }] : undefined,
  });

  let acc = startAcc;
  let thunkExpr = startAcc;
  const scanOut = [startAcc];
  for (let i = workStart; i < shown.length; i++) {
    const x = shown[i]!;
    const next = evalSub(`(${opExpr}) (${acc}) (${x})`, preamble);
    if (!next.ok) return null;
    const prevAcc = acc;
    acc = next.value;
    thunkExpr = fmtBin(thunkExpr, x);
    scanOut.push(acc);
    const rest = shown.slice(i + 1);
    const showStrict = isStrict || isScan;

    steps.push({
      index: steps.length,
      title: showStrict
        ? `累加第 ${i + 1} 项：${prevAcc} → ${acc}`
        : `堆积第 ${i - workStart + 1} 层 Thunk`,
      rule: isScan ? '左扫描记录 Scanl' : isStrict ? 'WHNF 强制求值 (seq)' : 'Thunk 延迟构建',
      ruleKind: 'accumulate',
      stepVizKind: 'foldl',
      expression: showStrict
        ? rest.length > 0
          ? `${fnName} ${opExpr} ${acc} ${formatList(rest)}`
          : acc
        : rest.length > 0
          ? `${fnName} ${opExpr} ${thunkExpr} ${formatList(rest)}`
          : thunkExpr,
      highlightExpr: showStrict ? `${fmtBin(prevAcc, x)} ⇒ ${acc}` : thunkExpr,
      explanation: isScan
        ? `计算 ${fmtBin(prevAcc, x)} = ${acc}，将 ${acc} 追加到扫描历史列表。`
        : isStrict
          ? `seq 立即归约 ${fmtBin(prevAcc, x)} = ${acc}，直接覆写累加器不留悬空 Thunk。`
          : `在堆上构建左嵌套延迟 Thunk ${thunkExpr}（深度 ${i - workStart + 1}）。`,
      inputItems: makeItems(shown, (idx) =>
        idx === i ? 'active' : idx < i ? (showStrict ? 'accumulated' : 'thunk') : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: opExpr,
      transformDetail: showStrict
        ? `${prevAcc} ${isInfixSym ? opClean : opExpr} ${x} = ${acc}`
        : `Thunk #${i - workStart + 1}: ${truncateSummary(thunkExpr, 22)}`,
      accumulator: {
        label: showStrict ? '当前累加器' : `堆上 Thunk 链 (深度 ${i - workStart + 1})`,
        value: showStrict ? acc : `Thunk ×${i - workStart + 1}`,
        expr: showStrict ? acc : thunkExpr,
        isThunk: !showStrict,
      },
      outputItems: isScan
        ? scanOut.map((v, idx) => ({
            id: `scan-${idx}`,
            value: v,
            status: idx === scanOut.length - 1 ? 'produced' : 'accepted',
          }))
        : undefined,
    });
  }

  steps.push({
    index: steps.length,
    title: `${fnName} 完成`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'foldl',
    expression: isStrict || isScan ? outputVal : `${thunkExpr} ⇒ ${outputVal}`,
    highlightExpr: outputVal,
    explanation: `左折叠归约结束，产出最终结果 ${outputVal}。`,
    inputItems: makeItems(shown, () => 'accumulated'),
    operatorLabel: opExpr,
    transformDetail: `结果 = ${outputVal}`,
    accumulator: { label: '最终结果', value: outputVal, expr: outputVal, isThunk: false },
    outputItems: isScan
      ? scanOut.map((v, idx) => ({ id: `scan-${idx}`, value: v, status: 'produced' }))
      : undefined,
  });

  return {
    name: `${fnName} ${opExpr}`,
    label: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''}`,
    vizKind,
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    steps,
  };
}

function buildAggregatorStage(
  aggName: string,
  extraArg: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals) return null;
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  // Delegate standard folds cleanly while preserving the user's aggregator stage name!
  if (aggName === 'sum') {
    const st = buildFoldOrScanStage("foldl'", '(+)', '0', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'sum', label: 'sum (foldl\' (+) 0)' } : null;
  }
  if (aggName === 'product') {
    const st = buildFoldOrScanStage("foldl'", '(*)', '1', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'product', label: 'product (foldl\' (*) 1)' } : null;
  }
  if (aggName === 'maximum' && shown.length > 0) {
    const st = buildFoldOrScanStage('foldl1', 'max', null, listValStr, outputVal, preamble);
    return st ? { ...st, name: 'maximum', label: 'maximum (foldl1 max)' } : null;
  }
  if (aggName === 'minimum' && shown.length > 0) {
    const st = buildFoldOrScanStage('foldl1', 'min', null, listValStr, outputVal, preamble);
    return st ? { ...st, name: 'minimum', label: 'minimum (foldl1 min)' } : null;
  }
  if (aggName === 'and') {
    const st = buildFoldOrScanStage('foldr', '(&&)', 'True', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'and', label: 'and (foldr (&&) True)' } : null;
  }
  if (aggName === 'or') {
    const st = buildFoldOrScanStage('foldr', '(||)', 'False', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'or', label: 'or (foldr (||) False)' } : null;
  }

  // length, null, any, all, elem
  const steps: VizStep[] = [];
  const label = extraArg ? `${aggName} ${extraArg}` : aggName;

  if (aggName === 'null') {
    steps.push({
      index: 0,
      title: '检查列表头部构造子',
      rule: 'O(1) 模式匹配',
      ruleKind: 'predicate',
      stepVizKind: 'foldl',
      expression: `null ${formatList(shown)} ⇒ ${outputVal}`,
      highlightExpr: outputVal,
      explanation: `null 仅检查最外层构造子是 [] 还是 (_:_)，无需遍历列表，O(1) 返回 ${outputVal}。`,
      inputItems: shown.length > 0 ? makeItems(shown, () => 'idle') : [{ id: 'empty', value: '[]', status: 'active' }],
      operatorLabel: 'null',
      transformDetail: `结果 = ${outputVal}`,
      accumulator: { label: '空表判定', value: outputVal, expr: outputVal, isThunk: false },
    });
    return {
      name: 'null',
      label: 'null',
      vizKind: 'foldl',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      steps,
    };
  }

  if (aggName === 'length') {
    steps.push({
      index: 0,
      title: '初始化计数器 acc = 0',
      rule: '计数初始化 Input',
      ruleKind: 'input',
      stepVizKind: 'foldl',
      expression: `length ${formatList(shown)}`,
      highlightExpr: 'count = 0',
      explanation: `沿列表逐个消费构造子 (:)，每步将计数器加 1。`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: 'length',
      transformDetail: 'count = 0',
      accumulator: { label: '元素计数', value: '0', expr: '0', isThunk: false },
    });
    for (let i = 0; i < shown.length; i++) {
      steps.push({
        index: steps.length,
        title: `计数第 ${i + 1} 项：${shown[i]}`,
        rule: '累加计数 Count',
        ruleKind: 'accumulate',
        stepVizKind: 'foldl',
        expression: `count = ${i + 1}（剩余 ${shown.length - i - 1} 项）`,
        highlightExpr: `${i} + 1 ⇒ ${i + 1}`,
        explanation: `扫描元素 ${shown[i]}，计数器递增为 ${i + 1}。`,
        inputItems: makeItems(shown, (idx) => (idx === i ? 'active' : idx < i ? 'accumulated' : 'idle')),
        activeInputIndex: i,
        operatorLabel: '+1',
        transformDetail: `count = ${i + 1}`,
        accumulator: { label: '当前长度', value: String(i + 1), expr: String(i + 1), isThunk: false },
      });
    }
    return {
      name: 'length',
      label: 'length',
      vizKind: 'foldl',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      steps,
    };
  }

  // any p / all p / elem x (with short-circuit visualization!)
  if ((aggName === 'any' || aggName === 'all' || aggName === 'elem') && extraArg) {
    steps.push({
      index: 0,
      title: `${label} 逐项判定`,
      rule: '谓词扫描 Input',
      ruleKind: 'input',
      stepVizKind: 'foldl',
      expression: `${label} ${formatList(shown)}`,
      highlightExpr: label,
      explanation:
        aggName === 'all'
          ? `逐项检验 ${extraArg}，若遇 False 立即短路返回 False。`
          : `逐项检验条件，若遇首次命中 True 立即短路返回 True。`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: label,
      transformDetail: '开始检测',
      accumulator: { label: '判定状态', value: '检查中', isThunk: false },
    });

    const tested: boolean[] = [];
    for (let i = 0; i < shown.length; i++) {
      const x = shown[i]!;
      const checkExpr = aggName === 'elem' ? `(${extraArg}) == (${x})` : `(${extraArg}) (${x})`;
      const r = evalSub(checkExpr, preamble);
      const hit = r.ok && r.value === 'True';
      tested.push(hit);
      const shortCircuit = (aggName === 'all' && !hit) || ((aggName === 'any' || aggName === 'elem') && hit);
      steps.push({
        index: steps.length,
        title: shortCircuit
          ? `在 ${x} 处短路 ⇒ ${outputVal}`
          : `检验 ${x} → ${hit ? 'True' : 'False'}`,
        rule: shortCircuit ? '短路终止 Short-Circuit' : '谓词检验 Check',
        ruleKind: shortCircuit ? 'result' : 'predicate',
        stepVizKind: 'foldl',
        expression: `${checkExpr} ⇒ ${hit ? 'True' : 'False'}`,
        highlightExpr: shortCircuit ? `短路返回 ${outputVal}` : `${x} → ${hit ? 'True' : 'False'}`,
        explanation: shortCircuit
          ? `元素 ${x} 已足以确定最终结果 ${outputVal}，后续元素因惰性求值直接短路跳过。`
          : `元素 ${x} 检验为 ${hit ? 'True' : 'False'}，继续向后检查。`,
        inputItems: makeItems(shown, (idx) => {
          if (idx === i) return 'active';
          if (idx < i) return tested[idx] ? 'accepted' : 'rejected';
          return shortCircuit ? 'rejected' : 'idle';
        }),
        activeInputIndex: i,
        operatorLabel: label,
        transformDetail: `${x} → ${hit ? 'True ✓' : 'False ×'}`,
        accumulator: { label: '当前结论', value: shortCircuit ? outputVal : '继续…', isThunk: false },
      });
      if (shortCircuit) break;
    }

    if (steps[steps.length - 1]?.ruleKind !== 'result') {
      steps.push({
        index: steps.length,
        title: `${label} 判定完成`,
        rule: '阶段完成 Result',
        ruleKind: 'result',
        stepVizKind: 'foldl',
        expression: outputVal,
        highlightExpr: outputVal,
        explanation: `扫描完毕，返回 ${outputVal}。`,
        inputItems: makeItems(shown, (idx) => (tested[idx] ? 'accepted' : 'rejected')),
        operatorLabel: label,
        transformDetail: `结果 = ${outputVal}`,
        accumulator: { label: '最终结果', value: outputVal, expr: outputVal, isThunk: false },
      });
    }

    return {
      name: truncateSummary(label, 18),
      label,
      vizKind: 'foldl',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      steps,
    };
  }

  return null;
}

function buildSliceStage(
  fnName: string,
  argExpr: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);
  const label = argExpr ? `${fnName} ${argExpr}` : fnName;

  // Compute kept indices for visual slice window!
  const keptFlags = new Array<boolean>(shown.length).fill(false);
  if (fnName === 'head') keptFlags[0] = true;
  else if (fnName === 'last') keptFlags[shown.length - 1] = true;
  else if (fnName === 'tail') {
    for (let i = 1; i < shown.length; i++) keptFlags[i] = true;
  } else if (fnName === 'init') {
    for (let i = 0; i < shown.length - 1; i++) keptFlags[i] = true;
  } else if (fnName === 'take' || fnName === 'drop' || fnName === 'splitAt') {
    const nEval = argExpr ? evalSub(argExpr, preamble) : { ok: false, value: '0' };
    const n = Math.max(0, Math.min(shown.length, Number(nEval.value) || 0));
    for (let i = 0; i < shown.length; i++) {
      keptFlags[i] = fnName === 'drop' ? i >= n : i < n;
    }
  } else if (fnName === 'takeWhile' || fnName === 'dropWhile' || fnName === 'span' || fnName === 'break') {
    let prefixLen = 0;
    for (let i = 0; i < shown.length; i++) {
      const r = evalSub(`(${argExpr}) (${shown[i]})`, preamble);
      const ok = r.ok && r.value === 'True';
      const match = fnName === 'break' ? !ok : ok;
      if (match) prefixLen++;
      else break;
    }
    for (let i = 0; i < shown.length; i++) {
      keptFlags[i] = fnName === 'dropWhile' ? i >= prefixLen : i < prefixLen;
    }
  }

  const outList = parseEvaluatedList(outputVal) ?? [outputVal];
  const steps: VizStep[] = [
    {
      index: 0,
      title: `切片窗口定位：${label}`,
      rule: '切片扫描 Slice',
      ruleKind: 'input',
      stepVizKind: 'slice',
      expression: `${label} ${formatList(shown)}`,
      highlightExpr: label,
      explanation: `对输入列表 ${formatList(shown)} 应用切片/提取操作 ${label}，确定保留区间与丢弃区间边界。`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: label,
      transformDetail: `定位 ${label} 边界`,
      outputItems: [],
    },
    {
      index: 1,
      title: `按边界切分并提取结果`,
      rule: '边界切分 Split',
      ruleKind: 'predicate',
      stepVizKind: 'slice',
      expression: `${label} ${formatList(shown)} ⇒ ${outputVal}`,
      highlightExpr: outputVal,
      explanation: `绿色胶囊为保留/提取出的区间，淡出胶囊为丢弃部分（若是 span/break/splitAt 则拆分为左右二元组）。`,
      inputItems: makeItems(shown, (idx) => (keptFlags[idx] ? 'accepted' : 'rejected')),
      operatorLabel: label,
      transformDetail: `提取 ${truncateSummary(outputVal, 20)}`,
      outputItems: outList.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: 'produced',
      })),
    },
  ];

  return {
    name: truncateSummary(label, 18),
    label,
    vizKind: 'slice',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    steps,
  };
}

function buildTakeLazyStage(
  nExpr: string,
  streamExpr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const nEval = evalSub(nExpr, preamble);
  const resVals = parseEvaluatedList(outputVal);
  if (!nEval.ok || !resVals) return null;
  const n = Math.min(MAX_VIZ_ITEMS, Number(nEval.value));
  if (!Number.isFinite(n) || n <= 0) return null;

  const steps: VizStep[] = [
    {
      index: 0,
      title: '无限流处于休眠 Thunk 状态',
      rule: '惰性需求 Demand',
      ruleKind: 'lazy',
      stepVizKind: 'take-lazy',
      expression: `take ${n} ${streamExpr}`,
      highlightExpr: streamExpr,
      explanation: `在 Call-by-Need 惰性求值下，${streamExpr} 作为休眠 Thunk 存在，等待 take ${n} 按需拉取。`,
      inputItems: [{ id: 'thunk-0', value: `THUNK(${truncateSummary(streamExpr, 18)})`, status: 'thunk' }],
      operatorLabel: `take ${n}`,
      transformDetail: `剩余需求 = ${n}`,
      outputItems: [],
    },
  ];

  for (let i = 0; i < resVals.length; i++) {
    const val = resVals[i]!;
    const produced = resVals.slice(0, i + 1);
    const remain = Math.max(0, n - (i + 1));
    steps.push({
      index: steps.length,
      title: `按需拉取第 ${i + 1} 项：${val}`,
      rule: '按需强制 WHNF',
      ruleKind: 'lazy',
      stepVizKind: 'take-lazy',
      expression: `${produced.join(' : ')} : take ${remain} <Thunk>`,
      highlightExpr: `需求 #${i + 1} ⇒ ${val}`,
      explanation: `仅将流头部强制到 WHNF 产出 ${val}，剩余尾部继续保持惰性休眠。`,
      inputItems: [
        ...produced.map((v, idx) => ({
          id: `in-${idx}`,
          value: v,
          status: (idx === i ? 'active' : 'accepted') as VizListItem['status'],
        })),
        { id: `thunk-tail-${i}`, value: '<休眠尾流>', status: 'thunk' },
      ],
      activeInputIndex: i,
      operatorLabel: `take ${remain}`,
      transformDetail: `拉取 ${val}（剩 ${remain}）`,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: '需求归零，截断无限尾流',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'take-lazy',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `达到 take 0 _ = []，停止拉取并安全返回 ${outputVal}。`,
    inputItems: [
      ...resVals.map((v, idx) => ({ id: `in-${idx}`, value: v, status: 'accepted' as const })),
      { id: 'thunk-drop', value: '未求值尾流（已丢弃）', status: 'rejected' },
    ],
    operatorLabel: 'take 0 = []',
    transformDetail: `安全截断为 ${outputVal}`,
    outputItems: resVals.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `take ${n}`,
    label: `take ${n} ${streamExpr}`,
    vizKind: 'take-lazy',
    inputExpr: streamExpr,
    inputSummary: `THUNK(${truncateSummary(streamExpr, 14)})`,
    outputValue: outputVal,
    steps,
  };
}

function buildReorderStage(
  opName: string,
  listValStr: string,
  secondaryListStr: string | null,
  outputVal: string,
  detailNote: string,
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr) ?? [listValStr];
  const outVals = parseEvaluatedList(outputVal) ?? [outputVal];
  const shownIn = inputVals.slice(0, MAX_VIZ_ITEMS);
  const shownSec = secondaryListStr ? (parseEvaluatedList(secondaryListStr) ?? [secondaryListStr]).slice(0, MAX_VIZ_ITEMS) : undefined;
  const shownOut = outVals.slice(0, MAX_VIZ_ITEMS + 2);

  // Mark duplicates rejected in nub
  const seen = new Set<string>();
  const nubKept = shownIn.map((v) => {
    if (seen.has(v)) return false;
    seen.add(v);
    return true;
  });

  const steps: VizStep[] = [
    {
      index: 0,
      title: `${opName} 输入序列就绪`,
      rule: '结构输入 Input',
      ruleKind: 'input',
      stepVizKind: 'reorder',
      expression: shownSec
        ? `${formatList(shownIn)} ${opName} ${formatList(shownSec)}`
        : `${opName} ${formatList(shownIn)}`,
      highlightExpr: formatList(shownIn),
      explanation: detailNote,
      inputItems: makeItems(shownIn, () => 'idle'),
      secondaryItems: shownSec ? makeItems(shownSec, () => 'idle') : undefined,
      operatorLabel: opName,
      transformDetail: `准备执行 ${opName}`,
      outputItems: [],
    },
    {
      index: 1,
      title: `${opName} 重排转换完成`,
      rule: '结构变换 Reorder',
      ruleKind: 'result',
      stepVizKind: 'reorder',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `无副作用地构造出变换后的新列表 ${outputVal}。`,
      inputItems: makeItems(shownIn, (idx) =>
        opName === 'nub' ? (nubKept[idx] ? 'accepted' : 'rejected') : 'accepted',
      ),
      secondaryItems: shownSec ? makeItems(shownSec, () => 'accepted') : undefined,
      operatorLabel: opName,
      transformDetail: `产出 ${truncateSummary(outputVal, 20)}`,
      outputItems: shownOut.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
    },
  ];

  return {
    name: truncateSummary(opName, 18),
    label: opName,
    vizKind: 'reorder',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    steps,
  };
}

function buildContainerStage(
  opLabel: string,
  inputVal: string,
  fnExpr: string,
  outputVal: string,
): StageTrace {
  const isShortCircuit = inputVal === 'Nothing' || inputVal.startsWith('Left ');
  const steps: VizStep[] = [
    {
      index: 0,
      title: `容器值进入 ${opLabel}`,
      rule: '上下文入场 Context',
      ruleKind: 'input',
      stepVizKind: 'container',
      expression: `${inputVal}  ${opLabel}  ${fnExpr}`,
      highlightExpr: inputVal,
      explanation: `当前容器上下文为 ${inputVal}，即将进入 ${opLabel}（${fnExpr}）。`,
      inputItems: [{ id: 'c-in', value: inputVal, status: isShortCircuit ? 'rejected' : 'active' }],
      operatorLabel: `${opLabel} ${truncateSummary(fnExpr, 18)}`,
      transformDetail: isShortCircuit ? '失败态将短路跳过' : `解包并应用 ${truncateSummary(fnExpr, 16)}`,
      outputItems: [],
    },
    {
      index: 1,
      title: isShortCircuit ? `短路传播：${outputVal}` : `容器变换完成：${outputVal}`,
      rule: isShortCircuit ? '短路传播 Short-Circuit' : '上下文产出 Result',
      ruleKind: 'result',
      stepVizKind: 'container',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: isShortCircuit
        ? `因为输入为失败上下文 ${inputVal}，函数 ${fnExpr} 不会执行，直接短路传递 ${outputVal}。`
        : `在上下文内部完成纯函数计算并保持单层容器结构，输出 ${outputVal}。`,
      inputItems: [{ id: 'c-in', value: inputVal, status: isShortCircuit ? 'rejected' : 'accepted' }],
      operatorLabel: `${opLabel} ${truncateSummary(fnExpr, 18)}`,
      transformDetail: `${inputVal} → ${outputVal}`,
      outputItems: [{ id: 'c-out', value: outputVal, status: outputVal === 'Nothing' || outputVal.startsWith('Left ') ? 'rejected' : 'produced' }],
    },
  ];

  return {
    name: `${opLabel} ${truncateSummary(fnExpr, 14)}`,
    label: `${opLabel} ${fnExpr}`,
    vizKind: 'container',
    inputExpr: inputVal,
    inputSummary: truncateSummary(inputVal, 20),
    outputValue: outputVal,
    steps,
  };
}

function buildComprehensionStage(
  expr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const trimmed = expr.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(1, -1).trim();
  const pipeParts = splitTopLevelByOp(inner, '|');
  if (pipeParts.length !== 2) return null;
  const outExpr = pipeParts[0]!.trim();
  const qualifiers = splitTopLevelByOp(pipeParts[1]!, ',');
  if (qualifiers.length < 1 || qualifiers.length > 2) return null;
  const genMatch = qualifiers[0]!.match(/^([a-z_][a-zA-Z0-9_']*)\s*<-\s*(.+)$/);
  if (!genMatch) return null;
  const varName = genMatch[1]!.trim();
  const genExpr = genMatch[2]!.trim();
  const guardExpr = qualifiers[1]?.trim();

  const evalGen = evalSub(`take ${MAX_VIZ_ITEMS} (${genExpr})`, preamble);
  if (!evalGen.ok) return null;
  const genVals = parseEvaluatedList(evalGen.value);
  if (!genVals || genVals.length === 0) return null;

  const steps: VizStep[] = [
    {
      index: 0,
      title: '生成器展开候选序列',
      rule: '生成器 Generator',
      ruleKind: 'input',
      stepVizKind: 'comprehension',
      expression: expr,
      highlightExpr: `${varName} <- ${formatList(genVals)}`,
      explanation: `生成器 ${varName} <- ${genExpr} 产生候选序列 ${formatList(genVals)}。`,
      inputItems: makeItems(genVals, () => 'idle'),
      operatorLabel: guardExpr ? `${guardExpr} ⇒ ${outExpr}` : outExpr,
      transformDetail: `${varName} ∈ ${formatList(genVals)}`,
      outputItems: [],
    },
  ];

  const kept: string[] = [];
  const flags: boolean[] = [];
  for (let i = 0; i < genVals.length; i++) {
    const v = genVals[i]!;
    let ok = true;
    if (guardExpr) {
      const gRes = evalSub(`let ${varName} = ${v} in (${guardExpr})`, preamble);
      if (!gRes.ok) return null;
      ok = gRes.value === 'True';
    }
    flags.push(ok);

    let mapped = '';
    if (ok) {
      const oRes = evalSub(`let ${varName} = ${v} in (${outExpr})`, preamble);
      if (!oRes.ok) return null;
      mapped = oRes.value;
      kept.push(mapped);
    }

    steps.push({
      index: steps.length,
      title: ok ? `${varName} = ${v} 通过 → ${mapped}` : `${varName} = ${v} 被守卫过滤 ×`,
      rule: ok ? '守卫通过并变换' : '守卫过滤 Drop',
      ruleKind: ok ? 'transform' : 'predicate',
      stepVizKind: 'comprehension',
      expression: ok
        ? `let ${varName} = ${v} in ${outExpr} ⇒ ${mapped}`
        : `let ${varName} = ${v} in ${guardExpr} ⇒ False`,
      highlightExpr: ok ? `${v} → ${mapped}` : `${guardExpr} = False`,
      explanation: ok
        ? `绑定 ${varName} = ${v}${guardExpr ? ` 满足守卫 ${guardExpr}` : ''}，代入 ${outExpr} 得到 ${mapped}。`
        : `绑定 ${varName} = ${v} 未通过守卫 ${guardExpr}，跳过该项。`,
      inputItems: makeItems(genVals, (idx) => {
        if (idx === i) return 'active';
        if (idx < i) return flags[idx] ? 'accepted' : 'rejected';
        return 'idle';
      }),
      activeInputIndex: i,
      operatorLabel: guardExpr ? `${guardExpr} ⇒ ${outExpr}` : outExpr,
      transformDetail: ok ? `${varName}=${v} → ${mapped}` : `${varName}=${v} (False ×)`,
      outputItems: kept.map((val, idx) => ({
        id: `out-${idx}`,
        value: val,
        status: ok && idx === kept.length - 1 ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: '列表推导完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'comprehension',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `所有生成器候选值处理完毕，产出 ${outputVal}。`,
    inputItems: makeItems(genVals, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: outExpr,
    transformDetail: `结果 = ${outputVal}`,
    outputItems: kept.map((val, idx) => ({ id: `out-${idx}`, value: val, status: 'produced' })),
  });

  return {
    name: '列表推导',
    label: truncateSummary(expr, 26),
    vizKind: 'comprehension',
    inputExpr: genExpr,
    inputSummary: truncateSummary(formatList(genVals), 22),
    outputValue: outputVal,
    steps,
  };
}

function buildFactorialStage(n: number, outputVal: string): StageTrace {
  const clampedN = Math.max(0, Math.min(8, n));
  const steps: VizStep[] = [];

  for (let k = clampedN; k >= 0; k--) {
    const frames: VizCallFrame[] = [];
    for (let d = 0; d <= clampedN - k; d++) {
      const val = clampedN - d;
      frames.push({
        depth: d,
        call: val === 0 ? 'factorial 0 = 1' : `factorial ${val} = ${val} * factorial ${val - 1}`,
        state: val === k ? 'active' : 'pending',
        result: val === 0 && k === 0 ? '1' : undefined,
      });
    }
    const multPrefix = Array.from({ length: clampedN - k }, (_, idx) => String(clampedN - idx)).join(' * ');
    const exprStr =
      k === 0 ? (multPrefix ? `${multPrefix} * 1` : '1') : multPrefix ? `${multPrefix} * factorial ${k}` : `factorial ${k}`;

    steps.push({
      index: steps.length,
      title: k === 0 ? '触达基例：factorial 0 = 1' : `递归展开：factorial ${k}`,
      rule: k === 0 ? '边界条件 Base Case' : '模式匹配展开 Recurse',
      ruleKind: 'recursion',
      stepVizKind: 'recursion',
      expression: exprStr,
      highlightExpr: k === 0 ? 'factorial 0 ⇒ 1' : `factorial ${k} ⇒ ${k} * factorial ${k - 1}`,
      explanation:
        k === 0
          ? '命中递归基例 factorial 0 = 1，开始逐层回溯相乘。'
          : `按等式 factorial n = n * factorial (n - 1) 展开当前调用。`,
      callStack: frames,
    });
  }

  let prod = 1;
  for (let k = 1; k <= clampedN; k++) {
    const prev = prod;
    prod *= k;
    const frames: VizCallFrame[] = [];
    for (let d = 0; d <= clampedN; d++) {
      const val = clampedN - d;
      let fVal = 1;
      for (let j = 1; j <= val; j++) fVal *= j;
      frames.push({
        depth: d,
        call: `factorial ${val}`,
        state: val < k ? 'resolved' : val === k ? 'active' : 'pending',
        result: val <= k ? String(fVal) : undefined,
      });
    }
    steps.push({
      index: steps.length,
      title: `回溯计算：${k} * ${prev} = ${prod}`,
      rule: '栈帧回溯 Unwind',
      ruleKind: k === clampedN ? 'result' : 'recursion',
      stepVizKind: 'recursion',
      expression: `factorial ${k} = ${k} * ${prev} ⇒ ${prod}`,
      highlightExpr: `${k} * ${prev} = ${prod}`,
      explanation: `子调用返回 ${prev}，与当前层 ${k} 相乘得到 ${prod}。`,
      callStack: frames,
    });
  }

  return {
    name: `factorial ${clampedN}`,
    label: `factorial ${clampedN}`,
    vizKind: 'recursion',
    inputExpr: String(clampedN),
    inputSummary: String(clampedN),
    outputValue: outputVal,
    steps,
  };
}

function buildQSortStage(listVals: string[], outputVal: string): StageTrace | null {
  const nums = listVals.map((s) => Number(s));
  if (nums.some((x) => !Number.isFinite(x))) return null;
  const steps: VizStep[] = [];
  const frames: VizCallFrame[] = [];

  function traceSort(arr: number[], depth: number): number[] {
    const label = `[${arr.join(', ')}]`;
    if (arr.length <= 1) {
      const idx = frames.length;
      frames.push({ depth, call: `qsort ${label}`, state: 'resolved', result: label });
      if (steps.length < 14) {
        steps.push({
          index: steps.length,
          title: arr.length === 0 ? '空列表基例 []' : `单元素基例 ${label}`,
          rule: '边界条件 Base Case',
          ruleKind: 'recursion',
          stepVizKind: 'recursion',
          expression: `qsort ${label} ⇒ ${label}`,
          highlightExpr: label,
          explanation: `${label} 已有序，直接返回。`,
          callStack: frames.map((f, fi) => ({ ...f, state: fi === idx ? 'active' : f.state })),
        });
      }
      return arr;
    }

    const [p, ...rest] = arr;
    const left = rest.filter((x) => x <= p!);
    const right = rest.filter((x) => x > p!);
    const frameIdx = frames.length;
    frames.push({
      depth,
      call: `qsort ${label} (pivot=${p})`,
      state: 'active',
    });

    if (steps.length < 14) {
      steps.push({
        index: steps.length,
        title: `枢轴划分 pivot = ${p}`,
        rule: '分治划分 Partition',
        ruleKind: 'recursion',
        stepVizKind: 'recursion',
        expression: `qsort [${left.join(', ')}] ++ [${p}] ++ qsort [${right.join(', ')}]`,
        highlightExpr: `pivot = ${p}`,
        explanation: `以首元素 ${p} 为枢轴拆分为 ≤ ${p} 的左子表与 > ${p} 的右子表。`,
        callStack: frames.map((f, fi) => ({
          ...f,
          state: fi === frameIdx ? 'active' : f.state === 'active' ? 'pending' : f.state,
        })),
      });
    }

    const sortedL = traceSort(left, depth + 1);
    const sortedR = traceSort(right, depth + 1);
    const merged = [...sortedL, p!, ...sortedR];
    const mergedStr = `[${merged.join(', ')}]`;
    frames[frameIdx] = { ...frames[frameIdx]!, state: 'resolved', result: mergedStr };

    if (steps.length < 15) {
      steps.push({
        index: steps.length,
        title: `合并有序子表 → ${mergedStr}`,
        rule: '递归合并 Merge',
        ruleKind: depth === 0 ? 'result' : 'recursion',
        stepVizKind: 'recursion',
        expression: `[${sortedL.join(', ')}] ++ [${p}] ++ [${sortedR.join(', ')}] ⇒ ${mergedStr}`,
        highlightExpr: mergedStr,
        explanation: `左右子表排序完毕，按「左 ++ [枢轴] ++ 右」拼接为 ${mergedStr}。`,
        callStack: frames.map((f, fi) => ({ ...f, state: fi === frameIdx ? 'active' : f.state })),
      });
    }
    return merged;
  }

  traceSort(nums.slice(0, 7), 0);
  return {
    name: 'qsort 分治排序',
    label: `qsort ${formatList(listVals)}`,
    vizKind: 'recursion',
    inputExpr: formatList(listVals),
    inputSummary: truncateSummary(formatList(listVals), 22),
    outputValue: outputVal,
    steps,
  };
}

/** Universal Equational Redex Reduction Fallback for custom functions & arbitrary expressions */
function buildGenericRedexStage(
  expr: string,
  outputVal: string,
  inferredType: string,
  preamble: string[],
): StageTrace {
  const steps: VizStep[] = [];
  let current = expr.trim();

  // Iteratively locate innermost parenthesized sub-expressions that can reduce!
  const parenRegex = /\(([^()]+)\)/g;
  let guard = 0;
  while (guard < 5 && current !== outputVal) {
    guard++;
    let reducedThisPass = false;
    let match: RegExpExecArray | null;
    parenRegex.lastIndex = 0;
    while ((match = parenRegex.exec(current)) !== null) {
      const inner = match[1]!.trim();
      // Skip operator sections like (*2), (+1), tuples (1, 2), or bare literals
      if (!inner || inner.includes(',') || /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(inner) || /^([!#$%&*+./<=>?@\\^|\-~:]+\s*\S+|\S+\s*[!#$%&*+./<=>?@\\^|\-~:]+)$/.test(inner) && !/\s[+\-*/^]\s/.test(inner)) {
        continue;
      }
      if (/^-?\d+(?:\.\d+)?$/.test(inner) || /^"[^"]*"$/.test(inner)) continue;

      const subRes = evalSub(inner, preamble);
      if (subRes.ok && subRes.value && subRes.value !== inner && subRes.value !== `(${inner})`) {
        const before = current.slice(0, match.index);
        const active = match[0]!;
        const after = current.slice(match.index + match[0]!.length);
        const replacement = /^[a-zA-Z0-9_\[\]"]+$/.test(subRes.value) || /^-?\d+$/.test(subRes.value)
          ? subRes.value
          : `(${subRes.value})`;
        steps.push({
          index: steps.length,
          title: `归约子表达式 ${active} ⇒ ${subRes.value}`,
          rule: '等式归约 Redex',
          ruleKind: 'transform',
          stepVizKind: 'generic',
          expression: current,
          highlightExpr: `${active} ⇒ ${subRes.value}`,
          redex: { before, active, after, replacement: subRes.value },
          explanation: `先对内层可归约红式（Redex）${active} 按函数定义求值，替换为 ${subRes.value}。`,
        });
        current = `${before}${replacement}${after}`.trim();
        reducedThisPass = true;
        break;
      }
    }
    if (!reducedThisPass) break;
  }

  if (current !== outputVal) {
    steps.push({
      index: steps.length,
      title: `顶层归约 ⇒ ${outputVal}`,
      rule: 'β-归约 Eval',
      ruleKind: 'transform',
      stepVizKind: 'generic',
      expression: current,
      highlightExpr: `${current} ⇒ ${outputVal}`,
      redex: { before: '', active: current, after: '', replacement: outputVal },
      explanation: `展开顶层表达式 ${current}，求得范式结果 ${outputVal}。`,
    });
  }

  steps.push({
    index: steps.length,
    title: '归约至范式 (Normal Form)',
    rule: '求值完成 Result',
    ruleKind: 'result',
    stepVizKind: 'generic',
    expression: `${outputVal}${inferredType ? ` :: ${inferredType}` : ''}`,
    highlightExpr: outputVal,
    redex: { before: '', active: outputVal, after: inferredType ? ` :: ${inferredType}` : '' },
    explanation: `表达式已完全归约至最终值 ${outputVal}${inferredType ? `，推导类型为 ${inferredType}` : ''}。`,
  });

  // Extract a clean short stage name from leading identifier
  const firstTok = splitTopLevelTokens(stripOuterParens(expr))[0] ?? 'expr';
  return {
    name: truncateSummary(firstTok, 16),
    label: truncateSummary(expr, 26),
    vizKind: 'generic',
    inputExpr: expr,
    inputSummary: truncateSummary(expr, 22),
    outputValue: outputVal,
    steps,
  };
}

// ============================================================================
// 3. Recursive Multi-Stage AST Decomposition
// ============================================================================

/** Evaluate and optionally record an upstream stage for a non-trivial argument expression */
function resolveArgWithStage(
  argExpr: string,
  ctx: TraceContext,
  depth: number,
): string | null {
  const clean = stripOuterParens(argExpr);
  if (isTrivialDataExpr(clean) || depth >= MAX_STAGE_DEPTH) {
    const r = evalSub(clean, ctx.preamble);
    return r.ok ? r.value : null;
  }
  const stageResult = traceExprNode(clean, ctx, depth + 1);
  if (stageResult !== null) return stageResult;
  const fallback = evalSub(clean, ctx.preamble);
  return fallback.ok ? fallback.value : null;
}

/** Recursively decomposes `expr` into ordered StageTrace entries in `ctx.stages`, returning the evaluated value */
function traceExprNode(rawExpr: string, ctx: TraceContext, depth: number): string | null {
  const desugared = desugarPipesAndCompose(rawExpr);
  const expr = stripOuterParens(desugared);
  if (!expr) return null;

  // 0. `let bindings in body` decomposition!
  const letMatch = expr.match(/^let\s+([\s\S]+?)\s+in\s+([\s\S]+)$/);
  if (letMatch && letMatch[1] && letMatch[2]) {
    const bindingsText = letMatch[1].trim();
    const bodyText = letMatch[2].trim();
    const bindingItems = bindingsText.split(/;|\n/).map((b) => b.trim()).filter(Boolean);
    const nextPreamble = [...ctx.preamble];
    for (const b of bindingItems) {
      const m = b.match(/^([a-z_][a-zA-Z0-9_']*)\s*=\s*(.+)$/);
      if (m && m[1] && m[2]) {
        const varName = m[1].trim();
        const rhs = m[2].trim();
        if (!isTrivialDataExpr(rhs) && depth < MAX_STAGE_DEPTH) {
          traceExprNode(rhs, { preamble: nextPreamble, stages: ctx.stages }, depth + 1);
        }
        nextPreamble.push(`${varName} = ${rhs}`);
      } else {
        nextPreamble.push(b);
      }
    }
    return traceExprNode(bodyText, { preamble: nextPreamble, stages: ctx.stages }, depth + 1);
  }

  // Evaluate target value up front so we always stay faithful to the real evaluator
  const evalTarget = evalSub(expr, ctx.preamble);
  if (!evalTarget.ok) return null;
  const outputVal = evalTarget.value;
  const inferredType = evalTarget.type ?? '';

  // 1. Monadic bind chain: `m >>= f >>= g`
  const bindParts = splitTopLevelByOp(expr, '>>=');
  if (bindParts.length >= 2) {
    let currVal = resolveArgWithStage(bindParts[0]!, ctx, depth);
    if (currVal === null) return outputVal;
    for (let i = 1; i < bindParts.length; i++) {
      const fnExpr = stripOuterParens(bindParts[i]!);
      const nextEval = evalSub(`(${currVal}) >>= (${fnExpr})`, ctx.preamble);
      if (!nextEval.ok) break;
      ctx.stages.push(buildContainerStage('>>=', currVal, fnExpr, nextEval.value));
      currVal = nextEval.value;
    }
    return outputVal;
  }

  // 2. Functor infix `<$>`
  const fmapInfix = splitTopLevelByOp(expr, '<$>');
  if (fmapInfix.length === 2) {
    const fnExpr = fmapInfix[0]!.trim();
    const argVal = resolveArgWithStage(fmapInfix[1]!, ctx, depth);
    if (argVal !== null) {
      const stage = argVal.startsWith('[')
        ? buildMapStage(fnExpr, argVal, outputVal, ctx.preamble, false, '<$>')
        : buildContainerStage('<$>', argVal, fnExpr, outputVal);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // 3. Applicative infix `<*>`
  const apParts = splitTopLevelByOp(expr, '<*>');
  if (apParts.length === 2) {
    const fnBox = evalSub(apParts[0]!, ctx.preamble);
    const valBox = resolveArgWithStage(apParts[1]!, ctx, depth);
    if (fnBox.ok && valBox !== null) {
      ctx.stages.push(buildContainerStage('<*>', valBox, fnBox.value, outputVal));
      return outputVal;
    }
  }

  // 4. List concatenation `xs ++ ys`
  const appendParts = splitTopLevelByOp(expr, '++');
  if (appendParts.length === 2) {
    const leftVal = resolveArgWithStage(appendParts[0]!, ctx, depth);
    const rightVal = resolveArgWithStage(appendParts[1]!, ctx, depth);
    if (leftVal !== null && rightVal !== null) {
      const stage = buildReorderStage(
        '++',
        leftVal,
        rightVal,
        outputVal,
        `将左列表 ${leftVal} 与右列表 ${rightVal} 按顺序拼接为新列表。`,
      );
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // 5. List Comprehension `[out | x <- gen, guard]`
  if (expr.startsWith('[') && expr.endsWith(']') && expr.includes('|') && expr.includes('<-')) {
    const stage = buildComprehensionStage(expr, outputVal, ctx.preamble);
    if (stage) {
      ctx.stages.push(stage);
      return outputVal;
    }
  }

  // 6. Standard Function Application `head arg1 arg2 ...`
  const tokens = splitTopLevelTokens(expr);
  const head = tokens[0] ?? '';

  // map / concatMap / fmap
  if ((head === 'map' || head === 'concatMap' || head === 'fmap') && tokens.length >= 3) {
    const fnExpr = tokens[1]!;
    const argExpr = tokens.slice(2).join(' ');
    const argVal = resolveArgWithStage(argExpr, ctx, depth);
    if (argVal !== null) {
      const stage =
        head === 'fmap' && !argVal.startsWith('[')
          ? buildContainerStage('fmap', argVal, fnExpr, outputVal)
          : buildMapStage(fnExpr, argVal, outputVal, ctx.preamble, head === 'concatMap', head);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // filter
  if (head === 'filter' && tokens.length >= 3) {
    const predExpr = tokens[1]!;
    const argExpr = tokens.slice(2).join(' ');
    const argVal = resolveArgWithStage(argExpr, ctx, depth);
    if (argVal !== null) {
      const stage = buildFilterStage(predExpr, argVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // zip / zip3 / zipWith
  if (head === 'zip' && tokens.length >= 3) {
    const aVal = resolveArgWithStage(tokens[1]!, ctx, depth);
    const bVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (aVal !== null && bVal !== null) {
      const stage = buildZipStage('zip', null, [aVal, bVal], outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  if (head === 'zip3' && tokens.length >= 4) {
    const aVal = resolveArgWithStage(tokens[1]!, ctx, depth);
    const bVal = resolveArgWithStage(tokens[2]!, ctx, depth);
    const cVal = resolveArgWithStage(tokens.slice(3).join(' '), ctx, depth);
    if (aVal !== null && bVal !== null && cVal !== null) {
      const stage = buildZipStage('zip3', null, [aVal, bVal, cVal], outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  if (head === 'zipWith' && tokens.length >= 4) {
    const opExpr = tokens[1]!;
    const aVal = resolveArgWithStage(tokens[2]!, ctx, depth);
    const bVal = resolveArgWithStage(tokens.slice(3).join(' '), ctx, depth);
    if (aVal !== null && bVal !== null) {
      const stage = buildZipStage('zipWith', opExpr, [aVal, bVal], outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // unzip
  if (head === 'unzip' && tokens.length >= 2) {
    const argVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (argVal !== null) {
      const stage = buildReorderStage(
        'unzip',
        argVal,
        null,
        outputVal,
        `将二元组列表 ${argVal} 拆分为左右两个独立列表构成的二元组。`,
      );
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // foldr / foldl / foldl' / scanl / scanr
  if (
    (head === 'foldr' || head === 'foldl' || head === "foldl'" || head === 'scanl' || head === 'scanr') &&
    tokens.length >= 4
  ) {
    const opExpr = tokens[1]!;
    const initEval = evalSub(tokens[2]!, ctx.preamble);
    const listVal = resolveArgWithStage(tokens.slice(3).join(' '), ctx, depth);
    if (initEval.ok && listVal !== null) {
      const stage = buildFoldOrScanStage(head, opExpr, initEval.value, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // foldr1 / foldl1
  if ((head === 'foldr1' || head === 'foldl1') && tokens.length >= 3) {
    const opExpr = tokens[1]!;
    const listVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildFoldOrScanStage(head, opExpr, null, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // Aggregators without extra arg: sum, product, length, maximum, minimum, and, or, null
  if (
    ['sum', 'product', 'length', 'maximum', 'minimum', 'and', 'or', 'null'].includes(head) &&
    tokens.length >= 2
  ) {
    const listVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildAggregatorStage(head, null, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // Aggregators with 1 extra arg: any, all, elem
  if (['any', 'all', 'elem'].includes(head) && tokens.length >= 3) {
    const extraArg = tokens[1]!;
    const listVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildAggregatorStage(head, extraArg, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // take (lazy infinite stream vs finite slice!)
  if (head === 'take' && tokens.length >= 3) {
    const nExpr = tokens[1]!;
    const streamExpr = tokens.slice(2).join(' ');
    if (isInfiniteLikeExpr(streamExpr)) {
      const stage = buildTakeLazyStage(nExpr, streamExpr, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    } else {
      const listVal = resolveArgWithStage(streamExpr, ctx, depth);
      if (listVal !== null) {
        const stage = buildSliceStage('take', nExpr, listVal, outputVal, ctx.preamble);
        if (stage) {
          ctx.stages.push(stage);
          return outputVal;
        }
      }
    }
  }

  // Slicing with 1 arg: drop, takeWhile, dropWhile, span, break, splitAt
  if (['drop', 'takeWhile', 'dropWhile', 'span', 'break', 'splitAt'].includes(head) && tokens.length >= 3) {
    const arg1 = tokens[1]!;
    const listVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildSliceStage(head, arg1, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // Slicing with 0 extra args: head, tail, init, last
  if (['head', 'tail', 'init', 'last'].includes(head) && tokens.length >= 2) {
    const listVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildSliceStage(head, null, listVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // Reordering: reverse, sort, nub, concat
  if (['reverse', 'sort', 'nub', 'concat'].includes(head) && tokens.length >= 2) {
    const listVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (listVal !== null) {
      const notes: Record<string, string> = {
        reverse: '将输入列表元素首尾反转，构造新列表。',
        sort: '按 Ord 比较关系升序排列所有元素。',
        nub: '保留首次出现的元素，剔除后续重复项。',
        concat: '将嵌套的二维列表展平为单层列表。',
      };
      const stage = buildReorderStage(head, listVal, null, outputVal, notes[head]!);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // intersperse sep xs
  if (head === 'intersperse' && tokens.length >= 3) {
    const sep = tokens[1]!;
    const listVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (listVal !== null) {
      const stage = buildReorderStage(
        `intersperse ${sep}`,
        listVal,
        null,
        outputVal,
        `在列表每对相邻元素之间插入分隔元素 ${sep}。`,
      );
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // replicate n x
  if (head === 'replicate' && tokens.length >= 3) {
    const nExpr = tokens[1]!;
    const xExpr = tokens.slice(2).join(' ');
    const stage = buildReorderStage(
      `replicate ${nExpr}`,
      `[${xExpr}]`,
      null,
      outputVal,
      `将元素 ${xExpr} 复制 ${nExpr} 份并构造列表。`,
    );
    if (stage) {
      ctx.stages.push(stage);
      return outputVal;
    }
  }

  // Recursion: factorial / qsort
  if (tokens.length === 2 && /^(?:fact|factorial)$/.test(head)) {
    const nEval = evalSub(tokens[1]!, ctx.preamble);
    const nVal = Number(nEval.value);
    if (nEval.ok && Number.isInteger(nVal) && nVal >= 0 && nVal <= 12) {
      ctx.stages.push(buildFactorialStage(nVal, outputVal));
      return outputVal;
    }
  }
  if (tokens.length === 2 && /^(?:qsort|quicksort)$/.test(head)) {
    const listVal = resolveArgWithStage(tokens[1]!, ctx, depth);
    const vals = listVal ? parseEvaluatedList(listVal) : null;
    if (vals && vals.length > 0) {
      const stage = buildQSortStage(vals, outputVal);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // 7. Universal Redex Equational Reduction Fallback (handles custom functions, fst/snd/curry/uncurry/flip/id/const, arithmetic, etc.)
  ctx.stages.push(buildGenericRedexStage(expr, outputVal, inferredType, ctx.preamble));
  return outputVal;
}

// ============================================================================
// 4. Main Composable Trace Entrypoint
// ============================================================================

export function traceComposableExpression(
  expr: string,
  finalValue: string,
  inferredType: string,
  preamble: string[],
): ComposableTraceOutput {
  const ctx: TraceContext = { preamble, stages: [] };
  traceExprNode(expr, ctx, 0);

  if (ctx.stages.length === 0) {
    ctx.stages.push(buildGenericRedexStage(expr, finalValue, inferredType, preamble));
  }

  const compositeStages: CompositeStage[] = [];
  const flattenedSteps: VizStep[] = [];
  const totalStages = ctx.stages.length;

  ctx.stages.forEach((st, sIdx) => {
    const stageId = `stage-${sIdx + 1}`;
    const startStepIndex = flattenedSteps.length;
    const isLastStage = sIdx === totalStages - 1;

    // For intermediate stages in a multi-stage composition, skip redundant initial "ready" step if stage > 0
    // so playback flows smoothly from Stage N output right into Stage N+1 processing!
    let stageSteps = st.steps;
    if (totalStages >= 2 && sIdx > 0 && stageSteps.length > 2 && stageSteps[0]?.ruleKind === 'input') {
      stageSteps = stageSteps.slice(1);
    }

    for (const rawStep of stageSteps) {
      const idx = flattenedSteps.length;
      flattenedSteps.push({
        ...rawStep,
        index: idx,
        stageId,
        stageIndex: sIdx,
        stageLabel: `Stage ${sIdx + 1} · ${st.name}`,
        stepVizKind: rawStep.stepVizKind ?? st.vizKind,
        // Only mark the very last step of the entire composition as 'result'
        ruleKind: !isLastStage && rawStep.ruleKind === 'result' ? 'pipeline' : rawStep.ruleKind,
      });
    }

    const endStepIndex = Math.max(startStepIndex, flattenedSteps.length - 1);
    compositeStages.push({
      id: stageId,
      stageIndex: sIdx,
      name: st.name,
      label: st.label,
      vizKind: st.vizKind,
      inputExpr: st.inputExpr,
      inputSummary: st.inputSummary,
      outputSummary: truncateSummary(st.outputValue, 24),
      startStepIndex,
      endStepIndex,
    });
  });

  // Ensure final step reflects overall final result cleanly
  const isMultiStage = compositeStages.length >= 2;
  const lastStage = compositeStages[compositeStages.length - 1]!;
  const vizTitle = isMultiStage
    ? `${compositeStages.map((s) => s.name.split(' ')[0]).join(' → ')} 多阶段组合求值`
    : lastStage.label;
  const vizSubtitle = isMultiStage
    ? `自动拆解为 ${compositeStages.length} 个数据流阶段，点击上方阶段可任意跳转`
    : `共 ${flattenedSteps.length} 步动态归约，支持单步与倍速播放`;

  return {
    vizKind: lastStage.vizKind,
    vizTitle,
    vizSubtitle,
    stages: compositeStages,
    steps: flattenedSteps,
  };
}
