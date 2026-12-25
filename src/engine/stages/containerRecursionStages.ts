import type { VizCallFrame, VizStep } from "../../types/studio";
import {
  MAX_VIZ_ITEMS,
  applyTruncationToSteps,
  computeTruncation,
  evalSub,
  formatList,
  makeItems,
  parseEvaluatedList,
  parseEvaluatedTuple,
  splitTopLevelByOp,
  splitTopLevelTokens,
  stripOuterParens,
  truncateSummary,
  truncationSuffix,
  type StageTrace,
} from "../tracerHelpers";

// ============================================================================
// 4. Reorder, Container, Comprehension, Verified Recursion & Generic Fallback
// ============================================================================

export function buildReorderStage(
  opName: string,
  listValStr: string,
  secondaryListStr: string | null,
  outputVal: string,
  detailNote: string,
): StageTrace | null {
  const inputVals = parseEvaluatedList(listValStr) ?? [listValStr];
  const isUnzip = opName === 'unzip';
  const tupleParts = isUnzip ? parseEvaluatedTuple(outputVal) : null;
  const outVals = isUnzip
    ? (tupleParts?.[0] ? parseEvaluatedList(tupleParts[0]) : null) ?? [outputVal]
    : parseEvaluatedList(outputVal) ?? [outputVal];
  const sndOutVals = isUnzip
    ? (tupleParts?.[1] ? parseEvaluatedList(tupleParts[1]) : null) ?? []
    : undefined;

  const trunc = computeTruncation(Math.max(inputVals.length, outVals.length));
  const shownIn = inputVals.slice(0, MAX_VIZ_ITEMS);
  const shownSec = secondaryListStr
    ? (parseEvaluatedList(secondaryListStr) ?? [secondaryListStr]).slice(0, MAX_VIZ_ITEMS)
    : undefined;
  const shownOut = outVals.slice(0, MAX_VIZ_ITEMS);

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
      explanation: `${detailNote}${truncationSuffix(trunc)}`,
      inputItems: makeItems(shownIn, () => 'idle'),
      secondaryItems: shownSec ? makeItems(shownSec, () => 'idle') : undefined,
      operatorLabel: opName,
      transformDetail: `准备执行 ${opName}`,
      outputItems: [],
      outputLabel: isUnzip ? '左列表 fst' : undefined,
      secondaryOutputItems: isUnzip ? [] : undefined,
      secondaryOutputLabel: isUnzip ? '右列表 snd' : undefined,
    },
    {
      index: 1,
      title: `${opName} 转换完成`,
      rule: '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'reorder',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: `无副作用地构造出变换后的新结果 ${outputVal}。${truncationSuffix(trunc)}`,
      inputItems: makeItems(shownIn, () => 'accepted'),
      secondaryItems: shownSec ? makeItems(shownSec, () => 'accepted') : undefined,
      operatorLabel: opName,
      transformDetail: `产出 ${truncateSummary(outputVal, 20)}`,
      outputItems: shownOut.map((v, idx) => ({ id: `out-${idx}`, value: v, status: 'produced' })),
      outputLabel: isUnzip ? '左列表 fst' : undefined,
      secondaryOutputItems: sndOutVals
        ? sndOutVals.slice(0, MAX_VIZ_ITEMS).map((v, idx) => ({
            id: `snd-${idx}`,
            value: v,
            status: 'produced',
          }))
        : undefined,
      secondaryOutputLabel: isUnzip ? '右列表 snd' : undefined,
    },
  ];

  return {
    name: truncateSummary(opName, 18),
    label: opName,
    vizKind: 'reorder',
    inputExpr: listValStr,
    inputSummary: truncateSummary(listValStr, 22),
    outputValue: outputVal,
    truncation: trunc,
    steps: applyTruncationToSteps(steps, trunc),
  };
}

export function buildContainerStage(
  opLabel: string,
  inputVal: string,
  fnExpr: string,
  outputVal: string,
): StageTrace {
  const isShortCircuit = inputVal === 'Nothing' || inputVal.startsWith('Left ');
  const isOutFail = outputVal === 'Nothing' || outputVal.startsWith('Left ');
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
      rule: isShortCircuit ? '短路传播 Short-Circuit' : '阶段完成 Result',
      ruleKind: 'result',
      stepVizKind: 'container',
      expression: outputVal,
      highlightExpr: outputVal,
      explanation: isShortCircuit
        ? `因为输入为失败上下文 ${inputVal}，函数 ${fnExpr} 不会执行，直接短路传递 ${outputVal}。`
        : `在上下文内部完成计算并保持单层容器结构，输出 ${outputVal}。`,
      inputItems: [{ id: 'c-in', value: inputVal, status: isShortCircuit ? 'rejected' : 'accepted' }],
      operatorLabel: `${opLabel} ${truncateSummary(fnExpr, 18)}`,
      transformDetail: `${inputVal} → ${outputVal}`,
      outputItems: [{ id: 'c-out', value: outputVal, status: isOutFail ? 'rejected' : 'produced' }],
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

export function buildComprehensionStage(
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

  const evalFullGen = evalSub(genExpr, preamble);
  const fullGenVals = evalFullGen.ok ? parseEvaluatedList(evalFullGen.value) : null;
  if (!fullGenVals || fullGenVals.length === 0) return null;
  const trunc = computeTruncation(fullGenVals.length);
  const genVals = fullGenVals.slice(0, MAX_VIZ_ITEMS);

  const steps: VizStep[] = [
    {
      index: 0,
      title: '生成器展开候选序列',
      rule: '生成器 Generator',
      ruleKind: 'input',
      stepVizKind: 'comprehension',
      expression: expr,
      highlightExpr: `${varName} <- ${formatList(genVals)}`,
      explanation: `生成器 ${varName} <- ${genExpr} 产生共 ${fullGenVals.length} 个候选值。${truncationSuffix(trunc)}`,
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

  const realOut = parseEvaluatedList(outputVal) ?? kept;
  const outTrunc = computeTruncation(realOut.length) ?? trunc;
  steps.push({
    index: steps.length,
    title: '列表推导完成',
    rule: '阶段完成 Result',
    ruleKind: 'result',
    stepVizKind: 'comprehension',
    expression: outputVal,
    highlightExpr: outputVal,
    explanation: `完整处理 ${fullGenVals.length} 个候选值，产出 ${outputVal}。${truncationSuffix(outTrunc)}`,
    inputItems: makeItems(genVals, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: outExpr,
    transformDetail: `结果 = ${truncateSummary(outputVal, 20)}`,
    outputItems: realOut.slice(0, MAX_VIZ_ITEMS).map((val, idx) => ({
      id: `out-${idx}`,
      value: val,
      status: 'produced',
    })),
  });

  return {
    name: '列表推导',
    label: truncateSummary(expr, 26),
    vizKind: 'comprehension',
    inputExpr: genExpr,
    inputSummary: truncateSummary(formatList(genVals), 22),
    outputValue: outputVal,
    truncation: outTrunc,
    steps: applyTruncationToSteps(steps, outTrunc),
  };
}

/**
 * Verified factorial call-stack stage: ONLY emits if `0 <= n <= 8` (no clamping!) AND
 * every intermediate call `fnName k` strictly matches the real evaluated factorial value.
 */
export function buildVerifiedFactorialStage(
  fnName: string,
  n: number,
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  if (!Number.isInteger(n) || n < 0 || n > 8) return null;

  // Verify every recursive step against the real evaluator (never fabricate for custom functions!)
  const realVals: number[] = [];
  let expected = 1;
  for (let k = 0; k <= n; k++) {
    if (k > 0) expected *= k;
    const check = evalSub(`${fnName} ${k}`, preamble);
    if (!check.ok || check.value !== String(expected)) {
      return null;
    }
    realVals.push(expected);
  }
  if (String(realVals[n]) !== outputVal.trim()) return null;

  const steps: VizStep[] = [];
  for (let k = n; k >= 0; k--) {
    const frames: VizCallFrame[] = [];
    for (let d = 0; d <= n - k; d++) {
      const val = n - d;
      frames.push({
        depth: d,
        call: val === 0 ? `${fnName} 0 = 1` : `${fnName} ${val} = ${val} * ${fnName} ${val - 1}`,
        state: val === k ? 'active' : 'pending',
        result: val === 0 && k === 0 ? '1' : undefined,
      });
    }
    const multPrefix = Array.from({ length: n - k }, (_, idx) => String(n - idx)).join(' * ');
    const exprStr =
      k === 0
        ? multPrefix
          ? `${multPrefix} * 1`
          : '1'
        : multPrefix
          ? `${multPrefix} * ${fnName} ${k}`
          : `${fnName} ${k}`;

    steps.push({
      index: steps.length,
      title: k === 0 ? `触达基例：${fnName} 0 = 1` : `递归展开：${fnName} ${k}`,
      rule: k === 0 ? '边界条件 Base Case' : '模式匹配展开 Recurse',
      ruleKind: k === 0 && n === 0 ? 'result' : 'recursion',
      stepVizKind: 'recursion',
      expression: exprStr,
      highlightExpr: k === 0 ? `${fnName} 0 ⇒ 1` : `${fnName} ${k} ⇒ ${k} * ${fnName} ${k - 1}`,
      explanation:
        k === 0
          ? `命中递归基例 ${fnName} 0 = 1，开始逐层回溯相乘。`
          : `按等式 ${fnName} n = n * ${fnName} (n - 1) 展开当前调用。`,
      callStack: frames,
    });
  }

  for (let k = 1; k <= n; k++) {
    const prev = realVals[k - 1]!;
    const prod = realVals[k]!;
    const frames: VizCallFrame[] = [];
    for (let d = 0; d <= n; d++) {
      const val = n - d;
      frames.push({
        depth: d,
        call: `${fnName} ${val}`,
        state: val < k ? 'resolved' : val === k ? 'active' : 'pending',
        result: val <= k ? String(realVals[val]) : undefined,
      });
    }
    steps.push({
      index: steps.length,
      title: `回溯计算：${k} * ${prev} = ${prod}`,
      rule: '栈帧回溯 Unwind',
      ruleKind: k === n ? 'result' : 'recursion',
      stepVizKind: 'recursion',
      expression: `${fnName} ${k} = ${k} * ${prev} ⇒ ${prod}`,
      highlightExpr: `${k} * ${prev} = ${prod}`,
      explanation: `子调用返回 ${prev}，与当前层 ${k} 相乘得到 ${prod}。`,
      callStack: frames,
    });
  }

  return {
    name: `${fnName} ${n}`,
    label: `${fnName} ${n}`,
    vizKind: 'recursion',
    inputExpr: String(n),
    inputSummary: String(n),
    outputValue: outputVal,
    steps,
  };
}

/**
 * Verified qsort call-stack stage: ONLY emits if `listVals.length <= 7` (no slicing!) AND
 * the recursive partition result strictly equals the real evaluated `outputVal`.
 */
export function buildVerifiedQSortStage(
  fnName: string,
  listVals: string[],
  outputVal: string,
  preamble: string[],
): StageTrace | null {
  if (listVals.length === 0 || listVals.length > 7) return null;
  const nums = listVals.map((s) => Number(s));
  if (nums.some((x) => !Number.isFinite(x))) return null;

  // Verify base case `fnName [] == []` on the actual user function
  const baseCheck = evalSub(`${fnName} []`, preamble);
  if (!baseCheck.ok || baseCheck.value !== '[]') return null;

  const steps: VizStep[] = [];
  const frames: VizCallFrame[] = [];

  function traceSort(arr: number[], depth: number): number[] {
    const label = `[${arr.join(', ')}]`;
    if (arr.length <= 1) {
      const idx = frames.length;
      frames.push({ depth, call: `${fnName} ${label}`, state: 'resolved', result: label });
      if (steps.length < 14) {
        steps.push({
          index: steps.length,
          title: arr.length === 0 ? '空列表基例 []' : `单元素基例 ${label}`,
          rule: '边界条件 Base Case',
          ruleKind: 'recursion',
          stepVizKind: 'recursion',
          expression: `${fnName} ${label} ⇒ ${label}`,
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
    frames.push({ depth, call: `${fnName} ${label} (pivot=${p})`, state: 'active' });

    if (steps.length < 14) {
      steps.push({
        index: steps.length,
        title: `枢轴划分 pivot = ${p}`,
        rule: '分治划分 Partition',
        ruleKind: 'recursion',
        stepVizKind: 'recursion',
        expression: `${fnName} [${left.join(', ')}] ++ [${p}] ++ ${fnName} [${right.join(', ')}]`,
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

    if (steps.length < 15 || depth === 0) {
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

  const finalMerged = traceSort(nums, 0);
  const realOutItems = parseEvaluatedList(outputVal);
  if (
    !realOutItems ||
    realOutItems.length !== finalMerged.length ||
    realOutItems.some((v, idx) => v !== String(finalMerged[idx]))
  ) {
    return null;
  }

  return {
    name: `${fnName} 分治排序`,
    label: `${fnName} ${formatList(listVals)}`,
    vizKind: 'recursion',
    inputExpr: formatList(listVals),
    inputSummary: truncateSummary(formatList(listVals), 22),
    outputValue: outputVal,
    steps,
  };
}

export function buildGenericRedexStage(
  expr: string,
  outputVal: string,
  inferredType: string,
  preamble: string[],
): StageTrace {
  const steps: VizStep[] = [];
  let current = expr.trim();
  const parenRegex = /\(([^()]+)\)/g;
  let guard = 0;

  while (guard < 5 && current !== outputVal) {
    guard++;
    let reducedThisPass = false;
    let match: RegExpExecArray | null;
    parenRegex.lastIndex = 0;
    while ((match = parenRegex.exec(current)) !== null) {
      const inner = match[1]!.trim();
      if (
        !inner ||
        inner.includes(',') ||
        /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(inner) ||
        (/^([!#$%&*+./<=>?@\\^|\-~:]+\s*\S+|\S+\s*[!#$%&*+./<=>?@\\^|\-~:]+)$/.test(inner) &&
          !/\s[+\-*/^]\s/.test(inner))
      ) {
        continue;
      }
      if (/^-?\d+(?:\.\d+)?$/.test(inner) || /^"[^"]*"$/.test(inner)) continue;

      const subRes = evalSub(inner, preamble);
      if (subRes.ok && subRes.value && subRes.value !== inner && subRes.value !== `(${inner})`) {
        const before = current.slice(0, match.index);
        const active = match[0]!;
        const after = current.slice(match.index + match[0]!.length);
        const replacement =
          /^[a-zA-Z0-9_\[\]"]+$/.test(subRes.value) || /^-?\d+$/.test(subRes.value)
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
