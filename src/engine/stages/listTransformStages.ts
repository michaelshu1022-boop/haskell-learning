import type { VizStep } from "../../types/studio";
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
// 1. Mapping, Filtering, Partitioning, Grouping & Deduplication Stages
// ============================================================================

export function buildMapStage(
  fnExpr: string,
  listValStr: string,
  outputVal: string,
  preamble: string[],
  isConcatMap = false,
  fnTitle = 'map',
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);
  const isListBind = fnTitle === '>>=';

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

  const steps: VizStep[] = [
    {
      index: 0,
      title: isListBind ? '列表 Monad >>= 分支展开就绪' : `${fnTitle} 输入列表就绪`,
      rule: isListBind ? '列表单子 List >>=' : '输入求值 Input',
      ruleKind: 'input',
      stepVizKind: 'map',
      expression: isListBind
        ? `${formatList(shown)} >>= ${fnExpr}`
        : `${fnTitle} ${fnExpr} ${formatList(shown)}`,
      highlightExpr: formatList(shown),
      explanation: isListBind
        ? `列表 Monad 的 (>>=) 对每个元素应用 ${fnExpr} 生成非确定性分支子列表，并依次展平合并。${truncationSuffix(trunc)}`
        : isConcatMap
          ? `concatMap 将 ${fnExpr} 映射到每个元素得到子列表，随后依次展平拼接为单层列表。${truncationSuffix(trunc)}`
          : `准备将纯函数 ${fnExpr} 依次映射到输入列表的 ${inputVals.length} 个元素上，原列表保持不可变。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: isListBind ? `>>= ${truncateSummary(fnExpr, 18)}` : fnExpr,
      transformDetail: `等待应用 ${truncateSummary(fnExpr, 18)}`,
      outputItems: [],
      outputLabel: isConcatMap ? '展平输出列表' : '映射输出列表',
    },
  ];

  const producedSoFar: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const y = mappedPerItem[i]!;
    const added = isConcatMap ? expandedPerItem[i]! : [y];
    const startNewIdx = producedSoFar.length;
    producedSoFar.push(...added);
    const rest = shown.slice(i + 1);
    const visibleOut = producedSoFar.slice(0, MAX_VIZ_ITEMS + 4);

    steps.push({
      index: steps.length,
      title: isListBind
        ? `分支展开第 ${i + 1} 项：${x} >>= → ${y}`
        : isConcatMap
          ? `展平映射第 ${i + 1} 项：${x} → ${y}`
          : `映射第 ${i + 1} 个元素：${x} → ${y}`,
      rule: isListBind ? '分支展平 Bind' : isConcatMap ? '展平映射 ConcatMap' : '函数映射 Map',
      ruleKind: 'transform',
      stepVizKind: 'map',
      expression:
        rest.length > 0
          ? `${visibleOut.join(' : ')} : ${fnTitle} ${fnExpr} ${formatList(rest)}`
          : formatList(visibleOut),
      highlightExpr: `${fnExpr} ${x} ⇒ ${y}`,
      explanation: isConcatMap
        ? `元素 ${x} 经 ${fnExpr} 展开为子列表 ${y}，随后展平追加至结果列表。`
        : `取出元素 ${x} 送入函数 ${fnExpr}，计算得到 ${y} 并通过构造子 (:) 接入结果列表。`,
      inputItems: makeItems(shown, (idx) =>
        idx === i ? 'active' : idx < i ? 'accepted' : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: isListBind ? `>>= ${truncateSummary(fnExpr, 18)}` : fnExpr,
      transformDetail: `${x} → ${y}`,
      outputItems: visibleOut.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx >= startNewIdx ? 'produced' : 'accepted',
      })),
      outputLabel: isConcatMap ? '展平输出列表' : '映射输出列表',
    });
  }

  const realOut = parseEvaluatedList(outputVal) ?? producedSoFar;
  const outTrunc = computeTruncation(realOut.length) ?? trunc;
  steps.push({
    index: steps.length,
    title: `${fnTitle} 汇聚结果`,
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'map',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项，产出 ${realOut.length} 项结果：${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(shown, () => 'accepted'),
    operatorLabel: isListBind ? `>>= ${truncateSummary(fnExpr, 18)}` : fnExpr,
    transformDetail: `产出 ${truncateSummary(outputVal, 20)}`,
    outputItems: realOut.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
    outputLabel: isConcatMap ? '展平输出列表' : '映射输出列表',
  });

  return {
    name: `${fnTitle} ${truncateSummary(fnExpr, 18)}`,
    label: `${fnTitle} ${fnExpr}`,
    vizKind: 'map',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}

export function buildFilterStage(
  predExpr: string,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const flags: boolean[] = [];
  for (const val of shown) {
    const r = evalSub(`(${predExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    flags.push(r.value === 'True');
  }

  const steps: VizStep[] = [
    {
      index: 0,
      title: '输入列表进入谓词门',
      rule: '输入求值 Input',
      ruleKind: 'input',
      stepVizKind: 'filter',
      expression: `filter ${predExpr} ${formatList(shown)}`,
      highlightExpr: formatList(shown),
      explanation: `准备使用谓词函数 ${predExpr} 逐一检验 ${inputVals.length} 个元素：True 保留，False 剔除。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: predExpr,
      transformDetail: `等待判定 ${predExpr}`,
      outputItems: [],
      outputLabel: '通过筛选',
    },
  ];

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
      outputLabel: '通过筛选',
    });
  }

  const realOut = parseEvaluatedList(outputVal) ?? kept;
  const outTrunc = computeTruncation(realOut.length) ?? trunc;
  steps.push({
    index: steps.length,
    title: '谓词筛选完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'filter',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项，保留满足 ${predExpr} 的 ${realOut.length} 项：${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(shown, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: predExpr,
    transformDetail: `保留 ${realOut.length} / ${inputVals.length} 项`,
    outputItems: realOut.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
    outputLabel: '通过筛选',
  });

  return {
    name: `filter ${truncateSummary(predExpr, 16)}`,
    label: `filter ${predExpr}`,
    vizKind: 'filter',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}

export function buildPartitionStage(
  predExpr: string,
  listValStr: string,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const flags: boolean[] = [];
  for (const val of shown) {
    const r = evalSub(`(${predExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    flags.push(r.value === 'True');
  }

  const steps: VizStep[] = [
    {
      index: 0,
      title: `partition ${predExpr} 双轨分流就绪`,
      rule: '双轨分流 Input',
      ruleKind: 'input',
      stepVizKind: 'partition',
      expression: `partition ${predExpr} ${formatList(shown)}`,
      highlightExpr: formatList(shown),
      explanation: `partition 依据谓词 ${predExpr} 将列表拆分为二元组 (满足 True 列表, 不满足 False 列表)。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: predExpr,
      transformDetail: `双轨谓词门 ${predExpr}`,
      outputItems: [],
      outputLabel: '满足 True',
      secondaryOutputItems: [],
      secondaryOutputLabel: '不满足 False',
    },
  ];

  const trueItems: string[] = [];
  const falseItems: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const ok = flags[i]!;
    if (ok) trueItems.push(x);
    else falseItems.push(x);

    steps.push({
      index: steps.length,
      title: ok ? `分流 ${x} → 满足 True` : `分流 ${x} → 不满足 False`,
      rule: ok ? '分流 True' : '分流 False',
      ruleKind: 'predicate',
      stepVizKind: 'partition',
      expression: `(${formatList(trueItems)}, ${formatList(falseItems)})`,
      highlightExpr: `${predExpr} ${x} == ${ok ? 'True' : 'False'}`,
      explanation: ok
        ? `${predExpr} ${x} 为 True，元素 ${x} 送入第一通道（fst）。`
        : `${predExpr} ${x} 为 False，元素 ${x} 送入第二通道（snd）。`,
      inputItems: makeItems(shown, (idx) => {
        if (idx === i) return 'active';
        if (idx < i) return flags[idx] ? 'accepted' : 'rejected';
        return 'idle';
      }),
      activeInputIndex: i,
      operatorLabel: predExpr,
      transformDetail: `${predExpr} ${x} = ${ok ? 'True → fst' : 'False → snd'}`,
      outputItems: trueItems.map((v, idx) => ({
        id: `t-${idx}`,
        value: v,
        status: ok && idx === trueItems.length - 1 ? 'produced' : 'accepted',
      })),
      outputLabel: '满足 True',
      secondaryOutputItems: falseItems.map((v, idx) => ({
        id: `f-${idx}`,
        value: v,
        status: !ok && idx === falseItems.length - 1 ? 'produced' : 'rejected',
      })),
      secondaryOutputLabel: '不满足 False',
    });
  }

  const tupleParts = parseEvaluatedTuple(outputVal);
  const realTrue = (tupleParts?.[0] ? parseEvaluatedList(tupleParts[0]) : null) ?? trueItems;
  const realFalse = (tupleParts?.[1] ? parseEvaluatedList(tupleParts[1]) : null) ?? falseItems;
  steps.push({
    index: steps.length,
    title: 'partition 双轨分流完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'partition',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项：满足 ${predExpr} 共 ${realTrue.length} 项，不满足共 ${realFalse.length} 项。${truncationSuffix(trunc)}`,
    inputItems: makeItems(shown, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: predExpr,
    transformDetail: `True ${realTrue.length} / False ${realFalse.length}`,
    outputItems: realTrue.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `t-${idx}`,
      value: v,
      status: 'produced',
    })),
    outputLabel: '满足 True',
    secondaryOutputItems: realFalse.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `f-${idx}`,
      value: v,
      status: 'produced',
    })),
    secondaryOutputLabel: '不满足 False',
  });

  return {
    name: `partition ${truncateSummary(predExpr, 14)}`,
    label: `partition ${predExpr}`,
    vizKind: 'partition',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildGroupStage(listValStr: string, outputVal: string): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const steps: VizStep[] = [
    {
      index: 0,
      title: 'group 相邻相等聚簇就绪',
      rule: '相邻分组 Input',
      ruleKind: 'input',
      stepVizKind: 'group',
      expression: `group ${formatList(shown)}`,
      highlightExpr: formatList(shown),
      explanation: `group 顺序比较相邻元素是否相等，将连续相等的元素归入同一个子列表。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: 'group (==)',
      transformDetail: '按相邻相等划分',
      outputItems: [],
      outputLabel: '分组子列表',
    },
  ];

  const clusters: string[][] = [];
  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const prev = i > 0 ? shown[i - 1]! : null;
    const same = prev !== null && prev === x;
    if (same) {
      clusters[clusters.length - 1]!.push(x);
    } else {
      clusters.push([x]);
    }

    steps.push({
      index: steps.length,
      title:
        i === 0
          ? `首元素 ${x} 开启第 1 组`
          : same
            ? `${x} == ${prev} 并入当前组`
            : `${x} /= ${prev} 开启新分组`,
      rule: same ? '相邻并组 Merge' : '开启新组 New Group',
      ruleKind: same ? 'accumulate' : 'transform',
      stepVizKind: 'group',
      expression: formatList(clusters.map(formatList)),
      highlightExpr: prev === null ? `[${x}]` : `${prev} ${same ? '==' : '/='} ${x}`,
      explanation:
        prev === null
          ? `以首元素 ${x} 创建第 1 个子列表 [${x}]。`
          : same
            ? `当前元素 ${x} 与前一项 ${prev} 相等，并入当前分组 ${formatList(clusters[clusters.length - 1]!)}。`
            : `当前元素 ${x} 与前一项 ${prev} 不相等，开启新的子列表 [${x}]。`,
      inputItems: makeItems(shown, (idx) =>
        idx === i ? 'active' : idx < i ? 'accepted' : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: 'group (==)',
      transformDetail: prev === null ? `新组 [${x}]` : `${prev} ${same ? '==' : '/='} ${x}`,
      outputItems: clusters.map((c, idx) => ({
        id: `grp-${idx}`,
        value: formatList(c),
        status: idx === clusters.length - 1 ? 'produced' : 'accepted',
      })),
      outputLabel: '分组子列表',
    });
  }

  const realGroups = parseEvaluatedList(outputVal) ?? clusters.map(formatList);
  const outTrunc = computeTruncation(realGroups.length) ?? trunc;
  steps.push({
    index: steps.length,
    title: 'group 分组完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'group',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项，划分为 ${realGroups.length} 个相邻等值分组：${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(shown, () => 'accepted'),
    operatorLabel: 'group (==)',
    transformDetail: `共 ${realGroups.length} 组`,
    outputItems: realGroups.slice(0, MAX_VIZ_ITEMS).map((g, idx) => ({
      id: `grp-${idx}`,
      value: g,
      status: 'produced',
    })),
    outputLabel: '分组子列表',
  });

  return {
    name: 'group',
    label: 'group',
    vizKind: 'group',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}

export function buildNubStage(listValStr: string, outputVal: string): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr);
  if (!inputVals || inputVals.length === 0) return null;
  const trunc = computeTruncation(inputVals.length);
  const shown = inputVals.slice(0, MAX_VIZ_ITEMS);

  const steps: VizStep[] = [
    {
      index: 0,
      title: 'nub 保序去重就绪',
      rule: '去重扫描 Input',
      ruleKind: 'input',
      stepVizKind: 'filter',
      expression: `nub ${formatList(shown)}`,
      highlightExpr: formatList(shown),
      explanation: `nub 维护已见集合 seen，首次出现的元素保留，重复出现的元素剔除。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shown, () => 'idle'),
      operatorLabel: 'nub (∉ seen)',
      transformDetail: 'seen = {}',
      outputItems: [],
      outputLabel: '去重输出',
    },
  ];

  const seen = new Set<string>();
  const kept: string[] = [];
  const flags: boolean[] = [];

  for (let i = 0; i < shown.length; i++) {
    const x = shown[i]!;
    const isFresh = !seen.has(x);
    flags.push(isFresh);
    if (isFresh) {
      seen.add(x);
      kept.push(x);
    }
    steps.push({
      index: steps.length,
      title: isFresh ? `首次出现 ${x} ✓ 保留` : `重复元素 ${x} × 剔除`,
      rule: isFresh ? '首次保留 Keep' : '重复剔除 Drop',
      ruleKind: 'predicate',
      stepVizKind: 'filter',
      expression: `seen = {${Array.from(seen).join(', ')}}  ⇒  ${formatList(kept)}`,
      highlightExpr: isFresh ? `${x} ∉ seen ✓` : `${x} ∈ seen ×`,
      explanation: isFresh
        ? `${x} 尚未出现在已见集合中，记录到 seen 并保留至结果列表。`
        : `${x} 已在之前出现过，跳过该重复元素。`,
      inputItems: makeItems(shown, (idx) => {
        if (idx === i) return 'active';
        if (idx < i) return flags[idx] ? 'accepted' : 'rejected';
        return 'idle';
      }),
      activeInputIndex: i,
      operatorLabel: 'nub (∉ seen)',
      transformDetail: isFresh ? `${x} ∉ seen ✓` : `${x} ∈ seen ×`,
      outputItems: kept.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: isFresh && idx === kept.length - 1 ? 'produced' : 'accepted',
      })),
      outputLabel: '去重输出',
    });
  }

  const realOut = parseEvaluatedList(outputVal) ?? kept;
  const outTrunc = computeTruncation(realOut.length) ?? trunc;
  steps.push({
    index: steps.length,
    title: 'nub 去重完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'filter',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整输入共 ${inputVals.length} 项，保序去重后保留 ${realOut.length} 项：${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(shown, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: 'nub',
    transformDetail: `去重后 ${realOut.length} / ${inputVals.length} 项`,
    outputItems: realOut.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
    outputLabel: '去重输出',
  });

  return {
    name: 'nub',
    label: 'nub',
    vizKind: 'filter',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}
