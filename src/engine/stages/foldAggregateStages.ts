import type { VizKind, VizStep } from "../../types/studio";
import {
  MAX_VIZ_ITEMS,
  applyTruncationToSteps,
  computeTruncation,
  evalSub,
  formatList,
  makeItems,
  parseEvaluatedList,
  stripOuterParens,
  truncateSummary,
  truncationSuffix,
  type StageTrace,
} from "../tracerHelpers";

// ============================================================================
// 2. Zip / Fold / Scan / Aggregator Stages
// ============================================================================

export function buildZipStage(
  kind: 'zip' | 'zip3' | 'zipWith',
  opExpr: string | null,
  listStrs: string[],
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const parsed = listStrs.map((s) => parseEvaluatedList(s));
  if (parsed.some((p) => !p || p.length === 0)) return null;
  const fullPairCount = Math.min(...parsed.map((p) => p!.length));
  const trunc = computeTruncation(fullPairCount);
  const lists = parsed.map((p) => p!.slice(0, MAX_VIZ_ITEMS));
  const pairCount = Math.min(...lists.map((l) => l.length));

  const opClean = opExpr ? stripOuterParens(opExpr) : '(,)';
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const outVals: string[] = [];

  for (let i = 0; i < pairCount; i++) {
    if (kind === 'zip') outVals.push(`(${lists[0]![i]}, ${lists[1]![i]})`);
    else if (kind === 'zip3') outVals.push(`(${lists[0]![i]}, ${lists[1]![i]}, ${lists[2]![i]})`);
    else {
      const r = evalSub(`(${opExpr}) (${lists[0]![i]}) (${lists[1]![i]})`, preamble);
      if (!r.ok) return null;
      outVals.push(r.value);
    }
  }

  const vizKind: VizKind = kind === 'zipWith' ? 'zipWith' : 'zip';
  const titleName = kind === 'zipWith' ? `zipWith ${opExpr}` : kind;
  const steps: VizStep[] = [
    {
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
      explanation: `${titleName} 按索引对齐输入列表，并以最短列表长度（${fullPairCount}）为界同步组合。${truncationSuffix(trunc)}`,
      inputItems: makeItems(lists[0]!, () => 'idle'),
      secondaryItems: makeItems(lists[1]!, () => 'idle'),
      tertiaryItems: lists[2] ? makeItems(lists[2], () => 'idle') : undefined,
      operatorLabel: kind === 'zipWith' ? opExpr! : kind === 'zip3' ? '(,,)' : '(,)',
      transformDetail: `共 ${fullPairCount} 组配对`,
      outputItems: [],
    },
  ];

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
        i + 1 < pairCount ? `${produced.join(' : ')} : ${titleName} ...` : formatList(produced),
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

  const realOut = parseEvaluatedList(outputVal) ?? outVals;
  steps.push({
    index: steps.length,
    title: `${titleName} 配对完成`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: vizKind,
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `任一输入列表耗尽后自然停止，产出 ${outputVal}。${truncationSuffix(trunc)}`,
    inputItems: makeItems(lists[0]!, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    secondaryItems: makeItems(lists[1]!, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    tertiaryItems: lists[2]
      ? makeItems(lists[2], (idx) => (idx < pairCount ? 'accepted' : 'rejected'))
      : undefined,
    operatorLabel: kind === 'zipWith' ? opExpr! : kind === 'zip3' ? '(,,)' : '(,)',
    transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
    outputItems: realOut.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
  });

  return {
    name: titleName,
    label: titleName,
    vizKind,
    inputExpr: listStrs.join(' ∥ '),
    inputSummary: truncateSummary(listStrs.join(' ∥ '), 22),
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildFoldOrScanStage(
  fnName:
    | 'foldr'
    | 'foldl'
    | "foldl'"
    | 'foldr1'
    | 'foldl1'
    | 'scanl'
    | 'scanr'
    | 'scanl1'
    | 'scanr1',
  opExpr: string,
  initVal: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const isRight =
    fnName === 'foldr' || fnName === 'foldr1' || fnName === 'scanr' || fnName === 'scanr1';
  const isStrict = fnName === "foldl'";
  const isScan =
    fnName === 'scanl' || fnName === 'scanr' || fnName === 'scanl1' || fnName === 'scanr1';
  const isOne =
    fnName === 'foldr1' || fnName === 'foldl1' || fnName === 'scanr1' || fnName === 'scanl1';
  const vizKind: VizKind = isRight ? 'foldr' : 'foldl';

  const opClean = stripOuterParens(opExpr);
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const fmtBin = (a: string, b: string) =>
    isInfixSym ? `(${a} ${opClean} ${b})` : `(${opExpr} ${a} ${b})`;

  const steps: VizStep[] = [];
  const realScanOut = isScan ? parseEvaluatedList(outputVal) : null;

  if (isRight) {
    const startAcc = isOne ? shown[shown.length - 1]! : initVal!;
    const workItems = isOne ? shown.slice(0, -1) : shown;
    const nestedFull = workItems.reduceRight((acc, x) => fmtBin(x, acc), startAcc);

    steps.push({
      index: 0,
      title: isScan ? `${fnName} 右扫描初始化` : `${fnName} 右结合结构展开`,
      rule: isScan ? '右扫描 Scanr' : '右结合展开 Foldr',
      ruleKind: 'input',
      stepVizKind: 'foldr',
      expression: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''} ${formatList(shown)}`,
      highlightExpr: nestedFull,
      explanation: `${fnName} 以右侧 ${startAcc} 为起点自右向左结合：${nestedFull}${isScan ? '，并记录每步中间扫描值' : ''}。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: opExpr,
      transformDetail: `初始 z = ${startAcc}`,
      accumulator: { label: '右结合归约式', value: startAcc, expr: nestedFull, isThunk: false },
      outputItems: isScan ? [{ id: 'scan-0', value: startAcc, status: 'produced' }] : undefined,
      outputLabel: isScan ? '扫描序列' : undefined,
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
        explanation: `计算 ${fmtBin(x, prevAcc)} 得到 ${acc}${isScan ? ' 并插入扫描结果头部' : ''}。`,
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
        outputLabel: isScan ? '扫描序列' : undefined,
      });
    }

    const finalScanItems = realScanOut ?? scanOut;
    const outTrunc = realScanOut ? computeTruncation(realScanOut.length) ?? trunc : trunc;
    steps.push({
      index: steps.length,
      title: `${fnName} 归约完成`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'foldr',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `右结合处理完毕，基于完整 ${inputVals.length} 项产出最终结果 ${outputVal}。${truncationSuffix(outTrunc)}`,
      inputItems: makeItems(shown, () => 'accumulated'),
      operatorLabel: opExpr,
      transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
      accumulator: { label: '最终结果', value: outputVal, expr: outputVal, isThunk: false },
      outputItems: isScan
        ? finalScanItems.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
            id: `scan-${idx}`,
            value: v,
            status: 'produced',
          }))
        : undefined,
      outputLabel: isScan ? '扫描序列' : undefined,
    });

    return {
      name: `${fnName} ${opExpr}`,
      label: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''}`,
      vizKind: 'foldr',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      truncation: outTrunc,
      steps: applyTruncationToSteps(steps, outTrunc),
    };
  }

  // Left fold / scan: foldl, foldl', foldl1, scanl, scanl1
  const startAcc = isOne ? shown[0]! : initVal!;
  const workStart = isOne ? 1 : 0;
  steps.push({
    index: 0,
    title: isScan
      ? `${fnName} 左扫描初始化`
      : isStrict
        ? "foldl' 严格左折叠初始化"
        : `${fnName} 惰性左折叠初始化`,
    rule: isStrict ? 'WHNF 初始值' : isScan ? '左扫描 Scanl' : '左结合初始化',
    ruleKind: 'input',
    stepVizKind: 'foldl',
    expression: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''} ${formatList(shown)}`,
    highlightExpr: `acc = ${startAcc}`,
    explanation: isStrict
      ? `foldl' 从左向右遍历，每步用 seq 将累加器强制求值到 WHNF。${truncationSuffix(trunc)}`
      : isScan
        ? `${fnName} 从左向右累加，并将每一步累加器快照保留到输出列表中。${truncationSuffix(trunc)}`
        : `${fnName} 从左向右构造左嵌套 Thunk 链，抵达表尾后再统一强制展开。${truncationSuffix(trunc)}`,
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
    outputLabel: isScan ? '扫描序列' : undefined,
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
          ? `seq 立即归约 ${fmtBin(prevAcc, x)} = ${acc}，直接覆写累加器。`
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
        ? scanOut.slice(0, MAX_VIZ_ITEMS + 1).map((v, idx) => ({
            id: `scan-${idx}`,
            value: v,
            status: idx === scanOut.length - 1 ? 'produced' : 'accepted',
          }))
        : undefined,
      outputLabel: isScan ? '扫描序列' : undefined,
    });
  }

  const finalScanItems = realScanOut ?? scanOut;
  const outTrunc = realScanOut ? computeTruncation(realScanOut.length) ?? trunc : trunc;
  steps.push({
    index: steps.length,
    title: `${fnName} 完成`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'foldl',
    expression: isStrict || isScan ? outputVal : `${thunkExpr} ⇒ ${outputVal}`,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项，左结合归约产出最终结果 ${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(shown, () => 'accumulated'),
    operatorLabel: opExpr,
    transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
    accumulator: { label: '最终结果', value: outputVal, expr: outputVal, isThunk: false },
    outputItems: isScan
      ? finalScanItems.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
          id: `scan-${idx}`,
          value: v,
          status: 'produced',
        }))
      : undefined,
    outputLabel: isScan ? '扫描序列' : undefined,
  });

  return {
    name: `${fnName} ${opExpr}`,
    label: `${fnName} ${opExpr}${initVal !== null ? ` ${initVal}` : ''}`,
    vizKind,
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}

export function buildAggregatorStage(
  aggName: string,
  extraArg: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  if (aggName === 'sum') {
    const st = buildFoldOrScanStage("foldl'", '(+)', '0', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'sum', label: "sum (foldl' (+) 0)" } : null;
  }
  if (aggName === 'product') {
    const st = buildFoldOrScanStage("foldl'", '(*)', '1', listValStr, outputVal, preamble);
    return st ? { ...st, name: 'product', label: "product (foldl' (*) 1)" } : null;
  }
  if (aggName === 'maximum' && shown.length > 0) {
    const st = buildFoldOrScanStage('foldl1', 'max', null, listValStr, outputVal, preamble);
    return st ? { ...st, name: 'maximum', label: 'maximum (foldl1 max)' } : null;
  }
  if (aggName === 'minimum' && shown.length > 0) {
    const st = buildFoldOrScanStage('foldl1', 'min', null, listValStr, outputVal, preamble);
    return st ? { ...st, name: 'minimum', label: 'minimum (foldl1 min)' } : null;
  }

  const steps: VizStep[] = [];
  const label = extraArg ? `${aggName} ${extraArg}` : aggName;

  if (aggName === 'null') {
    steps.push({
      index: 0,
      title: '检查列表头部构造子',
      rule: 'O(1) 模式匹配',
      ruleKind: 'result',
      stepVizKind: 'foldl',
      expression: `null ${formatList(shown)} ⇒ ${outputVal}`,
      highlightExpr: outputVal,
      explanation: `null 仅检查最外层构造子是 [] 还是 (_:_)，O(1) 返回 ${outputVal}。${truncationSuffix(trunc)}`,
      inputItems:
        shown.length > 0
          ? makeItems(shown, () => 'idle')
          : [{ id: 'empty', value: '[]', status: 'active' }],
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
      truncation: trunc,
      steps: applyTruncationToSteps(steps, trunc),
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
      explanation: `沿列表逐个消费构造子 (:)，每步将计数器加 1。${truncationSuffix(trunc)}`,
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
        expression: `count = ${i + 1}（完整列表剩余 ${inputVals.length - i - 1} 项）`,
        highlightExpr: `${i} + 1 ⇒ ${i + 1}`,
        explanation: `扫描元素 ${shown[i]}，计数器递增为 ${i + 1}。`,
        inputItems: makeItems(shown, (idx) =>
          idx === i ? 'active' : idx < i ? 'accumulated' : 'idle',
        ),
        activeInputIndex: i,
        operatorLabel: '+1',
        transformDetail: `count = ${i + 1}`,
        accumulator: { label: '当前长度', value: String(i + 1), expr: String(i + 1), isThunk: false },
      });
    }
    // Always conclude with the true full-list length (`outputVal`), even when inputVals > 10!
    steps.push({
      index: steps.length,
      title: `计数完成：共 ${outputVal} 项`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'foldl',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `完整列表共 ${outputVal} 个元素。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'accumulated'),
      operatorLabel: 'length',
      transformDetail: `总计 = ${outputVal}`,
      accumulator: { label: '最终长度', value: outputVal, expr: outputVal, isThunk: false },
    });
    return {
      name: 'length',
      label: 'length',
      vizKind: 'foldl',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      truncation: trunc,
      steps: applyTruncationToSteps(steps, trunc),
    };
  }

  // Short-circuit predicate aggregators: any p, all p, elem x, and, or
  const isShortCircuitAgg =
    aggName === 'and' ||
    aggName === 'or' ||
    ((aggName === 'any' || aggName === 'all' || aggName === 'elem') && extraArg);
  if (isShortCircuitAgg) {
    const stopsOnFalse = aggName === 'all' || aggName === 'and';
    steps.push({
      index: 0,
      title: `${label} 逐项判定`,
      rule: '谓词扫描 Input',
      ruleKind: 'input',
      stepVizKind: 'foldl',
      expression: `${label} ${formatList(shown)}`,
      highlightExpr: label,
      explanation: stopsOnFalse
        ? `逐项检验条件，若遇首个 False 立即惰性短路返回 False。${truncationSuffix(trunc)}`
        : `逐项检验条件，若遇首个 True 立即惰性短路返回 True。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: label,
      transformDetail: '开始检测',
      accumulator: { label: '判定状态', value: '检查中', isThunk: false },
    });

    const tested: boolean[] = [];
    let shortCircuited = false;
    for (let i = 0; i < shown.length; i++) {
      const x = shown[i]!;
      let hit = false;
      let checkExpr = x;
      if (aggName === 'and' || aggName === 'or') {
        hit = x === 'True';
      } else if (aggName === 'elem') {
        checkExpr = `(${extraArg}) == (${x})`;
        const r = evalSub(checkExpr, preamble);
        hit = r.ok && r.value === 'True';
      } else {
        checkExpr = `(${extraArg}) (${x})`;
        const r = evalSub(checkExpr, preamble);
        hit = r.ok && r.value === 'True';
      }
      tested.push(hit);
      const hitShort = stopsOnFalse ? !hit : hit;
      steps.push({
        index: steps.length,
        title: hitShort
          ? `在 ${x} 处短路 ⇒ ${outputVal}`
          : `检验 ${x} → ${hit ? 'True' : 'False'}`,
        rule: hitShort ? '短路终止 Short-Circuit' : '谓词检验 Check',
        ruleKind: hitShort ? 'result' : 'predicate',
        stepVizKind: 'foldl',
        expression: `${checkExpr} ⇒ ${hit ? 'True' : 'False'}`,
        highlightExpr: hitShort ? `短路返回 ${outputVal}` : `${x} → ${hit ? 'True' : 'False'}`,
        explanation: hitShort
          ? `元素 ${x} 已确定最终结果 ${outputVal}，后续元素因惰性求值直接短路跳过。`
          : `元素 ${x} 检验为 ${hit ? 'True' : 'False'}，继续向后检查。`,
        inputItems: makeItems(shown, (idx) => {
          if (idx === i) return 'active';
          if (idx < i) return tested[idx] ? 'accepted' : 'rejected';
          return hitShort ? 'rejected' : 'idle';
        }),
        activeInputIndex: i,
        operatorLabel: label,
        transformDetail: `${x} → ${hit ? 'True ✓' : 'False ×'}`,
        accumulator: { label: '当前结论', value: hitShort ? outputVal : '继续…', isThunk: false },
      });
      if (hitShort) {
        shortCircuited = true;
        break;
      }
    }

    if (!shortCircuited) {
      const triggeredInOmitted =
        trunc !== undefined && ((stopsOnFalse && outputVal === 'False') || (!stopsOnFalse && outputVal === 'True'));
      steps.push({
        index: steps.length,
        title: `${label} 判定完成 ⇒ ${outputVal}`,
        rule: '阶段完成 Result',
        ruleKind: 'result',
        stepVizKind: 'foldl',
        expression: outputVal,
        highlightExpr: outputVal,
        explanation: triggeredInOmitted
          ? `前 ${shown.length} 项未触发短路，在后续被省略的 ${trunc!.omitted} 项中命中条件，最终返回 ${outputVal}。${truncationSuffix(trunc)}`
          : `完整扫描 ${inputVals.length} 项完毕，最终返回 ${outputVal}。${truncationSuffix(trunc)}`,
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
      truncation: trunc,
      steps: applyTruncationToSteps(steps, trunc),
    };
  }

  return null;
}
