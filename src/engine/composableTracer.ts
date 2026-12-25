import type { CompositeStage, VizKind, VizStep } from '../types/studio';
import {
  MAX_STAGE_DEPTH,
  MAX_VIZ_ITEMS,
  desugarPipesAndCompose,
  evalSub,
  isInfiniteLikeExpr,
  isTrivialDataExpr,
  parseEvaluatedList,
  splitTopLevelByOp,
  splitTopLevelTokens,
  stripOuterParens,
  truncateSummary,
  type TraceContext,
} from './tracerHelpers';
import {
  buildAggregatorStage,
  buildComprehensionStage,
  buildContainerStage,
  buildFilterStage,
  buildFoldOrScanStage,
  buildGenericRedexStage,
  buildGroupStage,
  buildIterateStage,
  buildMapStage,
  buildNubStage,
  buildPartitionStage,
  buildReorderStage,
  buildReplicateStage,
  buildSliceStage,
  buildTakeLazyStage,
  buildVerifiedFactorialStage,
  buildVerifiedQSortStage,
  buildZipStage,
} from './tracerStages';

export {
  stripOuterParens,
  splitTopLevelTokens,
  splitTopLevelByOp,
  parseEvaluatedList,
} from './tracerHelpers';

export interface ComposableTraceOutput {
  vizKind: VizKind;
  vizTitle: string;
  vizSubtitle: string;
  stages: CompositeStage[];
  steps: VizStep[];
}

// ============================================================================
// 1. Lazy Infinite Stream Pipeline Unroller (e.g. `take 5 . map (*3) . filter odd . iterate (+1) $ 1`)
// ============================================================================

interface StreamWrapper {
  kind: 'map' | 'filter' | 'concatMap' | 'fmap' | 'scanl' | 'nub';
  argExpr?: string;
  extraArg?: string;
  applyExpr: (inner: string) => string;
}

function unwrapLazyStreamChain(rawStreamExpr: string): {
  baseExpr: string;
  wrappers: StreamWrapper[];
} | null {
  const wrappers: StreamWrapper[] = [];
  let curr = stripOuterParens(desugarPipesAndCompose(rawStreamExpr));
  let guard = 0;

  while (guard < 5) {
    guard++;
    const fmapInfix = splitTopLevelByOp(curr, '<$>');
    if (fmapInfix.length === 2 && isInfiniteLikeExpr(fmapInfix[1]!)) {
      const fnExpr = fmapInfix[0]!.trim();
      wrappers.unshift({
        kind: 'fmap',
        argExpr: fnExpr,
        applyExpr: (inner) => `(${fnExpr}) <$> (${inner})`,
      });
      curr = stripOuterParens(desugarPipesAndCompose(fmapInfix[1]!));
      continue;
    }

    const tokens = splitTopLevelTokens(curr);
    const head = tokens[0] ?? '';

    if (
      (head === 'map' || head === 'filter' || head === 'concatMap' || head === 'fmap') &&
      tokens.length >= 3
    ) {
      const fnOrPred = tokens[1]!;
      const rest = tokens.slice(2).join(' ');
      if (isInfiniteLikeExpr(rest)) {
        wrappers.unshift({
          kind: head,
          argExpr: fnOrPred,
          applyExpr: (inner) => `${head} ${fnOrPred} (${inner})`,
        });
        curr = stripOuterParens(desugarPipesAndCompose(rest));
        continue;
      }
    }

    if (head === 'scanl' && tokens.length >= 4) {
      const opExpr = tokens[1]!;
      const initExpr = tokens[2]!;
      const rest = tokens.slice(3).join(' ');
      if (isInfiniteLikeExpr(rest)) {
        wrappers.unshift({
          kind: 'scanl',
          argExpr: opExpr,
          extraArg: initExpr,
          applyExpr: (inner) => `scanl ${opExpr} ${initExpr} (${inner})`,
        });
        curr = stripOuterParens(desugarPipesAndCompose(rest));
        continue;
      }
    }

    if (head === 'nub' && tokens.length >= 2) {
      const rest = tokens.slice(1).join(' ');
      if (isInfiniteLikeExpr(rest)) {
        wrappers.unshift({
          kind: 'nub',
          applyExpr: (inner) => `nub (${inner})`,
        });
        curr = stripOuterParens(desugarPipesAndCompose(rest));
        continue;
      }
    }

    break;
  }

  return { baseExpr: curr, wrappers };
}

/**
 * Trace a lazy `take n (<stream pipeline>)` stage-by-stage WITHOUT ever forcing 120 items!
 * Finds the minimal demanded prefix `k` of the infinite base stream that reproduces `outputVal`,
 * then feeds real stage outputs strictly from Stage 1 → Stage 2 → ... → `outputVal`.
 */
function tryTraceLazyStreamPipeline(
  nExpr: string,
  streamExpr: string,
  outputVal: string,
  ctx: TraceContext,
): boolean {
  const nEval = evalSub(nExpr, ctx.preamble);
  const nVal = Number(nEval.value);
  if (!nEval.ok || !Number.isInteger(nVal) || nVal <= 0 || nVal > MAX_VIZ_ITEMS) {
    return false;
  }

  const unwrapped = unwrapLazyStreamChain(streamExpr);
  if (!unwrapped) return false;

  const { baseExpr, wrappers } = unwrapped;
  const baseTokens = splitTopLevelTokens(baseExpr);
  const isIterateBase = baseTokens[0] === 'iterate' && baseTokens.length >= 3;

  // Direct `take n [1..]` with no wrappers and non-iterate base -> standard buildTakeLazyStage
  if (wrappers.length === 0 && !isIterateBase) {
    return false;
  }

  // Search minimal demanded prefix `k` on the infinite base stream
  const maxDemand = Math.min(24, Math.max(nVal * 3, 12));
  let chosenK = -1;
  let baseListVal = '';
  for (let k = nVal; k <= maxDemand; k++) {
    let candidateExpr = `take ${k} (${baseExpr})`;
    for (const w of wrappers) {
      candidateExpr = w.applyExpr(candidateExpr);
    }
    const check = evalSub(`take ${nVal} (${candidateExpr})`, ctx.preamble);
    if (check.ok && check.value === outputVal) {
      const baseRes = evalSub(`take ${k} (${baseExpr})`, ctx.preamble);
      if (baseRes.ok) {
        chosenK = k;
        baseListVal = baseRes.value;
        break;
      }
    }
  }
  if (chosenK < 0) return false;

  const savedLen = ctx.stages.length;
  // Stage 1: Infinite base generator (demanded `chosenK` items lazily)
  const baseStage = isIterateBase
    ? buildIterateStage(baseTokens[1]!, baseTokens.slice(2).join(' '), chosenK, baseListVal)
    : buildTakeLazyStage(String(chosenK), baseExpr, baseListVal, ctx.preamble);
  if (!baseStage) return false;
  ctx.stages.push(baseStage);

  // Subsequent stages: each wrapper receives the EXACT real outputVal of the previous stage
  let currVal = baseListVal;
  for (const w of wrappers) {
    const nextRes = evalSub(w.applyExpr(currVal), ctx.preamble);
    if (!nextRes.ok) {
      ctx.stages.length = savedLen;
      return false;
    }
    const nextVal = nextRes.value;
    let stage = null;
    if (w.kind === 'map' || w.kind === 'concatMap' || w.kind === 'fmap') {
      stage = buildMapStage(
        w.argExpr!,
        currVal,
        nextVal,
        ctx.preamble,
        w.kind === 'concatMap',
        w.kind,
      );
    } else if (w.kind === 'filter') {
      stage = buildFilterStage(w.argExpr!, currVal, nextVal, ctx.preamble);
    } else if (w.kind === 'scanl') {
      const initEval = evalSub(w.extraArg!, ctx.preamble);
      if (initEval.ok) {
        stage = buildFoldOrScanStage(
          'scanl',
          w.argExpr!,
          initEval.value,
          currVal,
          nextVal,
          ctx.preamble,
        );
      }
    } else if (w.kind === 'nub') {
      stage = buildNubStage(currVal, nextVal);
    }

    if (!stage) {
      ctx.stages.length = savedLen;
      return false;
    }
    ctx.stages.push(stage);
    currVal = nextVal;
  }

  // If the last wrapper produced more items than `take n` (e.g. `concatMap` or `scanl`), add explicit `take n` stage
  if (currVal !== outputVal) {
    const takeStage = buildSliceStage('take', nExpr, currVal, outputVal, ctx.preamble);
    if (!takeStage) {
      ctx.stages.length = savedLen;
      return false;
    }
    ctx.stages.push(takeStage);
  }

  return true;
}

// ============================================================================
// 2. Recursive Multi-Stage AST Decomposition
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

/** Recursively decomposes `expr` into ordered StageTrace entries in `ctx.stages` */
function traceExprNode(rawExpr: string, ctx: TraceContext, depth: number): string | null {
  const desugared = desugarPipesAndCompose(rawExpr);
  const expr = stripOuterParens(desugared);
  if (!expr) return null;

  // 0. `let bindings in body` decomposition
  const letMatch = expr.match(/^let\s+([\s\S]+?)\s+in\s+([\s\S]+)$/);
  if (letMatch && letMatch[1] && letMatch[2]) {
    const bindingsText = letMatch[1].trim();
    const bodyText = letMatch[2].trim();
    const bindingItems = bindingsText
      .split(/;|\n/)
      .map((b) => b.trim())
      .filter(Boolean);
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

  // 1. Monadic bind chain: `m >>= f >>= g` (supports Maybe, Either, AND List Monad!)
  const bindParts = splitTopLevelByOp(expr, '>>=');
  if (bindParts.length >= 2) {
    const firstVal = resolveArgWithStage(bindParts[0]!, ctx, depth);
    if (firstVal === null) return outputVal;
    let currVal: string = firstVal;
    for (let i = 1; i < bindParts.length; i++) {
      const fnExpr = stripOuterParens(bindParts[i]!);
      const isLast = i === bindParts.length - 1;
      const nextVal: string = isLast
        ? outputVal
        : evalSub(`(${currVal}) >>= (${fnExpr})`, ctx.preamble).value;
      if (!nextVal) break;
      if (currVal.startsWith('[') && currVal !== '[]') {
        const listStage = buildMapStage(fnExpr, currVal, nextVal, ctx.preamble, true, '>>=');
        ctx.stages.push(listStage ?? buildContainerStage('>>=', currVal, fnExpr, nextVal));
      } else {
        ctx.stages.push(buildContainerStage('>>=', currVal, fnExpr, nextVal));
      }
      currVal = nextVal;
    }
    return outputVal;
  }

  // 2. Functor infix `<$>` (Maybe, Either, and lists)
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

  // 4. Multi-part list concatenation `xs ++ ys ++ zs`
  const appendParts = splitTopLevelByOp(expr, '++');
  if (appendParts.length >= 2) {
    const firstLeft = resolveArgWithStage(appendParts[0]!, ctx, depth);
    if (firstLeft !== null) {
      let leftVal: string = firstLeft;
      let okAll = true;
      for (let i = 1; i < appendParts.length; i++) {
        const rightVal = resolveArgWithStage(appendParts[i]!, ctx, depth);
        if (rightVal === null) {
          okAll = false;
          break;
        }
        const isLast = i === appendParts.length - 1;
        const stepOut: string = isLast
          ? outputVal
          : evalSub(`(${leftVal}) ++ (${rightVal})`, ctx.preamble).value;
        if (!stepOut) {
          okAll = false;
          break;
        }
        const stage = buildReorderStage(
          '++',
          leftVal,
          rightVal,
          stepOut,
          `将左列表 ${leftVal} 与右列表 ${rightVal} 按顺序拼接为新列表。`,
        );
        if (stage) ctx.stages.push(stage);
        leftVal = stepOut;
      }
      if (okAll) return outputVal;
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
    const argVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (argVal !== null) {
      const stage = buildFilterStage(predExpr, argVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // partition
  if (head === 'partition' && tokens.length >= 3) {
    const predExpr = tokens[1]!;
    const argVal = resolveArgWithStage(tokens.slice(2).join(' '), ctx, depth);
    if (argVal !== null) {
      const stage = buildPartitionStage(predExpr, argVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // group
  if (head === 'group' && tokens.length >= 2) {
    const argVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (argVal !== null) {
      const stage = buildGroupStage(argVal, outputVal);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // nub
  if (head === 'nub' && tokens.length >= 2) {
    const argVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (argVal !== null) {
      const stage = buildNubStage(argVal, outputVal);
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
    (head === 'foldr' ||
      head === 'foldl' ||
      head === "foldl'" ||
      head === 'scanl' ||
      head === 'scanr') &&
    tokens.length >= 4
  ) {
    const opExpr = tokens[1]!;
    const initEval = evalSub(tokens[2]!, ctx.preamble);
    const listVal = resolveArgWithStage(tokens.slice(3).join(' '), ctx, depth);
    if (initEval.ok && listVal !== null) {
      const stage = buildFoldOrScanStage(
        head,
        opExpr,
        initEval.value,
        listVal,
        outputVal,
        ctx.preamble,
      );
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // foldr1 / foldl1 / scanl1 / scanr1
  if (
    (head === 'foldr1' || head === 'foldl1' || head === 'scanl1' || head === 'scanr1') &&
    tokens.length >= 3
  ) {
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

  // take (lazy infinite stream pipeline vs direct lazy stream vs finite slice)
  if (head === 'take' && tokens.length >= 3) {
    const nExpr = tokens[1]!;
    const streamExpr = tokens.slice(2).join(' ');
    if (isInfiniteLikeExpr(streamExpr)) {
      if (tryTraceLazyStreamPipeline(nExpr, streamExpr, outputVal, ctx)) {
        return outputVal;
      }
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
  if (
    ['drop', 'takeWhile', 'dropWhile', 'span', 'break', 'splitAt'].includes(head) &&
    tokens.length >= 3
  ) {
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

  // Reordering: reverse, sort, concat
  if (['reverse', 'sort', 'concat'].includes(head) && tokens.length >= 2) {
    const listVal = resolveArgWithStage(tokens.slice(1).join(' '), ctx, depth);
    if (listVal !== null) {
      const notes: Record<string, string> = {
        reverse: '将输入列表元素首尾反转，构造新列表。',
        sort: '按 Ord 比较关系升序排列所有元素。',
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
    const stage = buildReplicateStage(nExpr, xExpr, outputVal);
    if (stage) {
      ctx.stages.push(stage);
      return outputVal;
    }
  }

  // Verified Recursion (strictly verified against real evaluated intermediate & final results — zero fabrication!)
  if (tokens.length === 2 && /^(?:fact|factorial)$/.test(head)) {
    const nEval = evalSub(tokens[1]!, ctx.preamble);
    const nVal = Number(nEval.value);
    if (nEval.ok && Number.isInteger(nVal)) {
      const stage = buildVerifiedFactorialStage(head, nVal, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }
  if (tokens.length === 2 && /^(?:qsort|quicksort)$/.test(head)) {
    const listVal = resolveArgWithStage(tokens[1]!, ctx, depth);
    const vals = listVal ? parseEvaluatedList(listVal) : null;
    if (vals && vals.length > 0) {
      const stage = buildVerifiedQSortStage(head, vals, outputVal, ctx.preamble);
      if (stage) {
        ctx.stages.push(stage);
        return outputVal;
      }
    }
  }

  // 7. Universal Redex Equational Reduction Fallback
  ctx.stages.push(buildGenericRedexStage(expr, outputVal, inferredType, ctx.preamble));
  return outputVal;
}

// ============================================================================
// 3. Main Composable Trace Entrypoint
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

    let stageSteps = st.steps;
    if (
      totalStages >= 2 &&
      sIdx > 0 &&
      stageSteps.length > 2 &&
      stageSteps[0]?.ruleKind === 'input'
    ) {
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
        truncation: rawStep.truncation ?? st.truncation,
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
      truncation: st.truncation,
      startStepIndex,
      endStepIndex,
    });
  });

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
