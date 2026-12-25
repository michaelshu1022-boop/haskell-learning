import type { VizListItem, VizStep } from "../../types/studio";
import {
  MAX_VIZ_ITEMS,
  applyTruncationToSteps,
  computeTruncation,
  evalSub,
  formatList,
  makeItems,
  parseEvaluatedList,
  parseEvaluatedTuple,
  truncateSummary,
  truncationSuffix,
  type StageTrace,
} from "../tracerHelpers";

// ============================================================================
// 3. Slice, Predicate-Boundary (takeWhile / dropWhile / span / break) & Lazy Generators
// ============================================================================

export function buildSliceStage(
  fnName: string,
  argExpr: string | null,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);
  const label = argExpr ? `${fnName} ${argExpr}` : fnName;

  // Step-by-step predicate gate & boundary cut for takeWhile / dropWhile / span / break
  if (
    (fnName === 'takeWhile' || fnName === 'dropWhile' || fnName === 'span' || fnName === 'break') &&
    argExpr
  ) {
    const isDual = fnName === 'span' || fnName === 'break';
    const isDrop = fnName === 'dropWhile';
    const steps: VizStep[] = [
      {
        index: 0,
        title: `${label} 边界谓词扫描就绪`,
        rule: '边界扫描 Input',
        ruleKind: 'input',
        stepVizKind: 'slice',
        expression: `${label} ${formatList(shown)}`,
        highlightExpr: label,
        explanation: isDual
          ? `${fnName} 从左向右测试谓词 ${argExpr}，在边界处将列表一分为二为 (前缀 fst, 剩余 snd)。${truncationSuffix(trunc)}`
          : `${fnName} 从左向右测试谓词 ${argExpr}，遇到首个不满足元素立即停止边界扫描。${truncationSuffix(trunc)}`,
        inputItems: makeItems(shown, () => 'idle'),
        operatorLabel: label,
        transformDetail: `扫描前缀边界 ${argExpr}`,
        outputItems: [],
        outputLabel: isDual ? '前缀 fst' : isDrop ? '保留后缀' : '提取前缀',
        secondaryOutputItems: isDual ? [] : undefined,
        secondaryOutputLabel: isDual ? '剩余 snd' : undefined,
      },
    ];

    const prefix: string[] = [];
    let cutIndex = shown.length;
    for (let i = 0; i < shown.length; i++) {
      const x = shown[i]!;
      const r = evalSub(`(${argExpr}) (${x})`, preamble);
      const predTrue = r.ok && r.value === 'True';
      const staysInPrefix = fnName === 'break' ? !predTrue : predTrue;

      if (staysInPrefix) {
        prefix.push(x);
        steps.push({
          index: steps.length,
          title: `元素 ${x} 归入前缀（${argExpr} = ${predTrue ? 'True' : 'False'}）`,
          rule: '前缀通过 Prefix',
          ruleKind: 'predicate',
          stepVizKind: 'slice',
          expression: `${argExpr} ${x} ⇒ ${predTrue ? 'True' : 'False'}`,
          highlightExpr: `${x} → 前缀`,
          explanation: `${x} 满足前缀条件，继续向后探测边界。`,
          inputItems: makeItems(shown, (idx) =>
            idx === i ? 'active' : idx < i ? (isDrop ? 'rejected' : 'accepted') : 'idle',
          ),
          activeInputIndex: i,
          operatorLabel: label,
          transformDetail: `${argExpr} ${x} = ${predTrue ? 'True' : 'False'}`,
          outputItems: isDrop
            ? []
            : prefix.map((v, idx) => ({
                id: `pre-${idx}`,
                value: v,
                status: idx === prefix.length - 1 ? 'produced' : 'accepted',
              })),
          outputLabel: isDual ? '前缀 fst' : isDrop ? '保留后缀' : '提取前缀',
          secondaryOutputItems: isDual ? [] : undefined,
          secondaryOutputLabel: isDual ? '剩余 snd' : undefined,
        });
      } else {
        cutIndex = i;
        const suffixShown = shown.slice(i);
        steps.push({
          index: steps.length,
          title: `在 ${x} 处触及切分边界`,
          rule: '边界截断 Cut',
          ruleKind: 'predicate',
          stepVizKind: 'slice',
          expression: `边界切分：前缀 ${formatList(prefix)} | 剩余 ${formatList(suffixShown)}`,
          highlightExpr: `在 ${x} 处切分`,
          explanation: `元素 ${x} 使 ${argExpr} 返回 ${predTrue ? 'True' : 'False'}，立即确定边界，后续元素不再测试谓词。`,
          inputItems: makeItems(shown, (idx) => {
            if (idx === i) return 'active';
            if (idx < i) return isDrop ? 'rejected' : 'accepted';
            return isDrop ? 'accepted' : 'rejected';
          }),
          activeInputIndex: i,
          operatorLabel: label,
          transformDetail: `边界切分 @ ${x}`,
          outputItems: (isDrop ? suffixShown : prefix).map((v, idx) => ({
            id: `out-${idx}`,
            value: v,
            status: 'produced',
          })),
          outputLabel: isDual ? '前缀 fst' : isDrop ? '保留后缀' : '提取前缀',
          secondaryOutputItems: isDual
            ? suffixShown.map((v, idx) => ({ id: `snd-${idx}`, value: v, status: 'produced' }))
            : undefined,
          secondaryOutputLabel: isDual ? '剩余 snd' : undefined,
        });
        break;
      }
    }

    const tupleParts = isDual ? parseEvaluatedTuple(outputVal) : null;
    const realFst = isDual
      ? (tupleParts?.[0] ? parseEvaluatedList(tupleParts[0]) : null) ?? prefix
      : parseEvaluatedList(outputVal) ?? (isDrop ? shown.slice(cutIndex) : prefix);
    const realSnd = isDual
      ? (tupleParts?.[1] ? parseEvaluatedList(tupleParts[1]) : null) ?? shown.slice(cutIndex)
      : undefined;

    steps.push({
      index: steps.length,
      title: `${label} 切分完成`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'slice',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `完整输入共 ${inputVals.length} 项，按边界切分得到 ${outputVal}。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, (idx) =>
        isDrop ? (idx >= cutIndex ? 'accepted' : 'rejected') : idx < cutIndex ? 'accepted' : 'rejected',
      ),
      operatorLabel: label,
      transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
      outputItems: realFst.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: 'produced',
      })),
      outputLabel: isDual ? '前缀 fst' : isDrop ? '保留后缀' : '提取前缀',
      secondaryOutputItems: realSnd
        ? realSnd.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
            id: `snd-${idx}`,
            value: v,
            status: 'produced',
          }))
        : undefined,
      secondaryOutputLabel: isDual ? '剩余 snd' : undefined,
    });

    return {
      name: truncateSummary(label, 18),
      label,
      vizKind: 'slice',
      inputExpr: listValStr,
      inputSummary: truncateSummary(listValStr, 22),
      outputValue: outputVal,
      truncation: trunc,
      steps: applyTruncationToSteps(steps, trunc),
    };
  }

  // Indexed / positional slices: head, last, tail, init, take, drop, splitAt
  const isSplitAt = fnName === 'splitAt';
  const keptFlags = new Array<boolean>(shown.length).fill(false);
  if (fnName === 'head') keptFlags[0] = true;
  else if (fnName === 'last') {
    // Only highlight shown[last] if the list wasn't truncated; otherwise last is beyond shown!
    if (!trunc) keptFlags[shown.length - 1] = true;
  } else if (fnName === 'tail') {
    for (let i = 1; i < shown.length; i++) keptFlags[i] = true;
  } else if (fnName === 'init') {
    const end = trunc ? shown.length : shown.length - 1;
    for (let i = 0; i < end; i++) keptFlags[i] = true;
  } else if (fnName === 'take' || fnName === 'drop' || isSplitAt) {
    const nEval = argExpr ? evalSub(argExpr, preamble) : { ok: false, value: '0' };
    const n = Math.max(0, Number(nEval.value) || 0);
    for (let i = 0; i < shown.length; i++) {
      keptFlags[i] = fnName === 'drop' ? i >= n : i < n;
    }
  }

  const tupleParts = isSplitAt ? parseEvaluatedTuple(outputVal) : null;
  const realOutList = isSplitAt
    ? (tupleParts?.[0] ? parseEvaluatedList(tupleParts[0]) : null) ?? []
    : parseEvaluatedList(outputVal) ?? [outputVal];
  const realSndList = isSplitAt
    ? (tupleParts?.[1] ? parseEvaluatedList(tupleParts[1]) : null) ?? []
    : undefined;

  const steps: VizStep[] = [
    {
      index: 0,
      title: `切片窗口定位：${label}`,
      rule: '切片扫描 Slice',
      ruleKind: 'input',
      stepVizKind: 'slice',
      expression: `${label} ${formatList(shown)}`,
      highlightExpr: label,
      explanation: `对包含 ${inputVals.length} 项的列表应用 ${label}，确定保留区间与丢弃区间边界。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: label,
      transformDetail: `定位 ${label} 边界`,
      outputItems: [],
      outputLabel: isSplitAt ? '前缀 fst' : '切片输出',
      secondaryOutputItems: isSplitAt ? [] : undefined,
      secondaryOutputLabel: isSplitAt ? '剩余 snd' : undefined,
    },
    {
      index: 1,
      title: `按边界切分并提取结果`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'slice',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `完整输入共 ${inputVals.length} 项，切片得到 ${outputVal}。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, (idx) => (keptFlags[idx] ? 'accepted' : 'rejected')),
      operatorLabel: label,
      transformDetail: `提取 ${truncateSummary(outputVal, 20)}`,
      outputItems: realOutList.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: 'produced',
      })),
      outputLabel: isSplitAt ? '前缀 fst' : '切片输出',
      secondaryOutputItems: realSndList
        ? realSndList.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
            id: `snd-${idx}`,
            value: v,
            status: 'produced',
          }))
        : undefined,
      secondaryOutputLabel: isSplitAt ? '剩余 snd' : undefined,
    },
  ];

  return {
    name: truncateSummary(label, 18),
    label,
    vizKind: 'slice',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildTakeLazyStage(
  nExpr: string,
  streamExpr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const nEval = evalSub(nExpr, preamble);
  const resVals = parseEvaluatedList(outputVal);
  if (!nEval.ok || !resVals) return null;
  const fullN = Number(nEval.value);
  if (!Number.isFinite(fullN) || fullN <= 0) return null;
  const trunc = computeTruncation(resVals.length);
  const shownVals = resVals.slice(0, MAX_VIZ_ITEMS);

  const steps: VizStep[] = [
    {
      index: 0,
      title: '无限流处于休眠 Thunk 状态',
      rule: '惰性需求 Demand',
      ruleKind: 'lazy',
      stepVizKind: 'take-lazy',
      expression: `take ${fullN} ${streamExpr}`,
      highlightExpr: streamExpr,
      explanation: `在 Call-by-Need 惰性求值下，${streamExpr} 作为休眠 Thunk 存在，等待 take ${fullN} 按需拉取。${truncationSuffix(trunc)}`,
      inputItems: [
        { id: 'thunk-0', value: `THUNK(${truncateSummary(streamExpr, 18)})`, status: 'thunk' },
      ],
      operatorLabel: `take ${fullN}`,
      transformDetail: `剩余需求 = ${fullN}`,
      outputItems: [],
    },
  ];

  for (let i = 0; i < shownVals.length; i++) {
    const val = shownVals[i]!;
    const produced = shownVals.slice(0, i + 1);
    const remain = Math.max(0, fullN - (i + 1));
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
    explanation: `达到 take 0 _ = []，停止拉取并安全返回 ${outputVal}。${truncationSuffix(trunc)}`,
    inputItems: [
      ...shownVals.map((v, idx) => ({ id: `in-${idx}`, value: v, status: 'accepted' as const })),
      { id: 'thunk-drop', value: '未求值尾流（已丢弃）', status: 'rejected' },
    ],
    operatorLabel: 'take 0 = []',
    transformDetail: `安全截断为 ${truncateSummary(outputVal, 20)}`,
    outputItems: shownVals.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `take ${fullN}`,
    label: `take ${fullN} ${streamExpr}`,
    vizKind: 'take-lazy',
    inputExpr: streamExpr,
    inputSummary: `THUNK(${truncateSummary(streamExpr, 14)})`,
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildIterateStage(
  fnExpr: string,
  seedExpr: string,
  demandedCount: number,
  outputVal: string,
): StageTrace | null {
  const vals = parseEvaluatedList(outputVal);
  if (!vals || vals.length === 0) return null;
  const trunc = computeTruncation(vals.length);
  const shown = vals.slice(0, MAX_VIZ_ITEMS);

  const steps: VizStep[] = [
    {
      index: 0,
      title: `iterate ${fnExpr} ${seedExpr} 惰性生成流就绪`,
      rule: '无限生成器 Iterate',
      ruleKind: 'lazy',
      stepVizKind: 'take-lazy',
      expression: `iterate ${fnExpr} ${seedExpr}`,
      highlightExpr: `[${shown[0]}, ${fnExpr} ${shown[0]}, ...]`,
      explanation: `iterate 从种子 ${seedExpr} 起按需递归应用 ${fnExpr} 生成流，本次下游共拉取 ${demandedCount} 项。${truncationSuffix(trunc)}`,
      inputItems: [{ id: 'seed', value: shown[0]!, status: 'thunk' }],
      operatorLabel: `iterate ${truncateSummary(fnExpr, 14)}`,
      transformDetail: `种子 x₀ = ${shown[0]}`,
      outputItems: [],
    },
  ];

  for (let i = 0; i < shown.length; i++) {
    const val = shown[i]!;
    const produced = shown.slice(0, i + 1);
    const prev = i > 0 ? shown[i - 1]! : null;
    steps.push({
      index: steps.length,
      title: i === 0 ? `产出种子项 x₀ = ${val}` : `迭代第 ${i} 次：${fnExpr} ${prev} → ${val}`,
      rule: '按需迭代 Step',
      ruleKind: 'lazy',
      stepVizKind: 'take-lazy',
      expression: `${produced.join(' : ')} : iterate ${fnExpr} (${fnExpr} ${val})`,
      highlightExpr: i === 0 ? `x₀ = ${val}` : `${fnExpr} ${prev} ⇒ ${val}`,
      explanation:
        i === 0
          ? `首先产出初始种子 ${val}，下一次迭代保持为 Thunk。`
          : `将前一项 ${prev} 送入 ${fnExpr} 得到 ${val}，继续按需驱动。`,
      inputItems: [
        ...produced.map((v, idx) => ({
          id: `it-${idx}`,
          value: v,
          status: (idx === i ? 'active' : 'accepted') as VizListItem['status'],
        })),
        { id: `it-thunk-${i}`, value: `${fnExpr} ${val}…`, status: 'thunk' },
      ],
      activeInputIndex: i,
      operatorLabel: `iterate ${truncateSummary(fnExpr, 14)}`,
      transformDetail: i === 0 ? `x₀ = ${val}` : `${prev} → ${val}`,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: `iterate 按需产出 ${vals.length} 项`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'take-lazy',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `下游需求满足，产出有限前缀 ${outputVal}，其余无限尾流保持未求值。${truncationSuffix(trunc)}`,
    inputItems: [
      ...shown.map((v, idx) => ({ id: `it-${idx}`, value: v, status: 'accepted' as const })),
      { id: 'it-drop', value: '<未求值尾流>', status: 'rejected' },
    ],
    operatorLabel: `iterate ${truncateSummary(fnExpr, 14)}`,
    transformDetail: `产出 ${vals.length} 项`,
    outputItems: shown.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `iterate ${truncateSummary(fnExpr, 12)}`,
    label: `iterate ${fnExpr} ${seedExpr}`,
    vizKind: 'take-lazy',
    inputExpr: seedExpr,
    inputSummary: `seed ${truncateSummary(seedExpr, 14)}`,
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildReplicateStage(
  nExpr: string,
  xExpr: string,
  outputVal: string,
): StageTrace | null {
  const vals = parseEvaluatedList(outputVal);
  if (!vals) return null;
  const trunc = computeTruncation(vals.length);
  const shown = vals.slice(0, MAX_VIZ_ITEMS);
  const itemVal = shown[0] ?? xExpr;

  const steps: VizStep[] = [
    {
      index: 0,
      title: `replicate ${nExpr} ${xExpr} 生成就绪`,
      rule: '列表生成 Generate',
      ruleKind: 'input',
      stepVizKind: 'take-lazy',
      expression: `replicate ${nExpr} ${xExpr}`,
      highlightExpr: `${vals.length} × ${itemVal}`,
      explanation: `按次数 ${vals.length} 重复构造不可变元素 ${itemVal}。${truncationSuffix(trunc)}`,
      inputItems: [{ id: 'rep-src', value: itemVal, status: 'active' }],
      operatorLabel: `replicate ${nExpr}`,
      transformDetail: `目标份数 = ${vals.length}`,
      outputItems: [],
    },
  ];

  for (let i = 0; i < shown.length; i++) {
    const produced = shown.slice(0, i + 1);
    steps.push({
      index: steps.length,
      title: `生成第 ${i + 1} / ${vals.length} 份：${itemVal}`,
      rule: '复制构造 Cons',
      ruleKind: 'transform',
      stepVizKind: 'take-lazy',
      expression: formatList(produced),
      highlightExpr: `#${i + 1}: ${itemVal}`,
      explanation: `将 ${itemVal} 通过 (:) 压入结果列表（已完成 ${i + 1} / ${vals.length} 份）。`,
      inputItems: [{ id: 'rep-src', value: itemVal, status: 'active' }],
      operatorLabel: `replicate ${vals.length - i - 1}`,
      transformDetail: `进度 ${i + 1} / ${vals.length}`,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: 'replicate 生成完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'take-lazy',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `生成包含 ${vals.length} 份 ${itemVal} 的列表 ${outputVal}。${truncationSuffix(trunc)}`,
    inputItems: [{ id: 'rep-src', value: itemVal, status: 'accepted' }],
    operatorLabel: `replicate ${nExpr}`,
    transformDetail: `产出 ${vals.length} 项`,
    outputItems: shown.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
  });

  return {
    name: `replicate ${truncateSummary(nExpr, 10)}`,
    label: `replicate ${nExpr} ${xExpr}`,
    vizKind: 'take-lazy',
    inputExpr: xExpr,
    inputSummary: truncateSummary(`${nExpr} × ${xExpr}`, 20),
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}
