import { evaluateOfflineHaskell, resetOfflineSession } from '../services/ghciEngine';
import { traceComposableExpression } from './composableTracer';
import { splitSourceParts, stripLineCommentSafe } from './sourceSplitter';
import type {
  CompletionItem,
  StudioDiagnostic,
  StudioEvalResult,
} from '../types/studio';

export { splitSourceParts, stripLineCommentSafe, isDefinitionLine } from './sourceSplitter';
export type { ParsedSourceParts } from './sourceSplitter';

const OP_SYM_RE = /[!#$%&*+./<=>?@\\^|\-~:]/;
const IDENT_CONT_RE = /[a-zA-Z0-9_']/;

export interface ReplEvalOptions {
  sessionId?: string;
}

// ============================================================================
// 1. Line / Column Helpers & Static Syntax Diagnostics
// ============================================================================

function offsetToLineCol(source: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(source.length, offset));
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < clamped; i++) {
    if (source[i] === '\n') {
      line++;
      lastNl = i;
    }
  }
  return { line, column: clamped - lastNl };
}

/** Fast client-side delimiter & literal syntax checker for live editor squiggles */
export function analyzeStaticDiagnostics(source: string): StudioDiagnostic[] {
  const diagnostics: StudioDiagnostic[] = [];
  const stack: { ch: string; offset: number }[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const expectedOpen: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

  let i = 0;
  const len = source.length;
  let inStr = false;
  let strStart = 0;
  let inChar = false;
  let charStart = 0;
  let blockCommentDepth = 0;
  let blockCommentStart = 0;

  while (i < len) {
    const ch = source[i]!;
    const next = source[i + 1];

    if (blockCommentDepth > 0) {
      if (ch === '{' && next === '-') {
        blockCommentDepth++;
        i += 2;
        continue;
      }
      if (ch === '-' && next === '}') {
        blockCommentDepth--;
        i += 2;
        continue;
      }
      i++;
      continue;
    }

    if (inStr) {
      if (ch === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inStr = false;
        i++;
        continue;
      }
      if (ch === '\n') {
        const pos = offsetToLineCol(source, strStart);
        diagnostics.push({
          id: `static-str-${strStart}`,
          severity: 'error',
          line: pos.line,
          column: pos.column,
          endColumn: pos.column + 4,
          message: '字符串字面量未在行尾前闭合（缺少结束双引号 "）。',
          suggestion: '请在字符串末尾补全双引号 "。',
          source: 'syntax',
        });
        inStr = false;
      }
      i++;
      continue;
    }

    if (inChar) {
      if (ch === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      if (ch === "'") {
        inChar = false;
        i++;
        continue;
      }
      if (ch === '\n') {
        const pos = offsetToLineCol(source, charStart);
        diagnostics.push({
          id: `static-char-${charStart}`,
          severity: 'error',
          line: pos.line,
          column: pos.column,
          endColumn: pos.column + 2,
          message: "字符字面量未在行尾前闭合（缺少结束单引号 '）。",
          suggestion: "请在字符末尾补全单引号 '（例如 'a'）；若要表示字符串请使用双引号 \"...\"。",
          source: 'syntax',
        });
        inChar = false;
      }
      i++;
      continue;
    }

    // Line comment `--` (never match 3+ dash or compound operators like `---`, `-->`, `<--`)
    if (ch === '-' && next === '-') {
      const prev = i > 0 ? source[i - 1] : undefined;
      const after = source[i + 2];
      const isOperator =
        (prev !== undefined && OP_SYM_RE.test(prev)) ||
        (after !== undefined && OP_SYM_RE.test(after));
      if (isOperator) {
        while (i < len && OP_SYM_RE.test(source[i]!)) i++;
        continue;
      }
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '{' && next === '-') {
      blockCommentDepth = 1;
      blockCommentStart = i;
      i += 2;
      continue;
    }

    if (ch === '"') {
      inStr = true;
      strStart = i;
      i++;
      continue;
    }

    if (ch === "'") {
      const prev = i > 0 ? source[i - 1] : undefined;
      // Prime suffix on identifier like `foldl'` or `x'`
      if (prev && IDENT_CONT_RE.test(prev)) {
        i++;
        continue;
      }
      inChar = true;
      charStart = i;
      i++;
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, offset: i });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack[stack.length - 1];
      if (!top) {
        const pos = offsetToLineCol(source, i);
        diagnostics.push({
          id: `static-extra-${i}`,
          severity: 'error',
          line: pos.line,
          column: pos.column,
          endColumn: pos.column + 1,
          message: `多余的闭合符号 ‘${ch}’，找不到与之配对的 ‘${expectedOpen[ch]}’。`,
          suggestion: `删除多余的 ‘${ch}’ 或在前面补上 ‘${expectedOpen[ch]}’。`,
          source: 'syntax',
        });
      } else if (pairs[top.ch] !== ch) {
        const pos = offsetToLineCol(source, i);
        diagnostics.push({
          id: `static-mismatch-${i}`,
          severity: 'error',
          line: pos.line,
          column: pos.column,
          endColumn: pos.column + 1,
          message: `括号不匹配：期望 ‘${pairs[top.ch]}’，但遇到 ‘${ch}’。`,
          suggestion: `将 ‘${ch}’ 修改为 ‘${pairs[top.ch]}’，或检查嵌套括号顺序。`,
          source: 'syntax',
        });
        stack.pop();
      } else {
        stack.pop();
      }
    }

    i++;
  }

  if (inStr) {
    const pos = offsetToLineCol(source, strStart);
    diagnostics.push({
      id: `static-str-eof-${strStart}`,
      severity: 'error',
      line: pos.line,
      column: pos.column,
      endColumn: pos.column + 4,
      message: '字符串字面量未闭合（缺少结束双引号 "）。',
      suggestion: '请在字符串结尾补全双引号 "。',
      source: 'syntax',
    });
  }

  if (inChar) {
    const pos = offsetToLineCol(source, charStart);
    diagnostics.push({
      id: `static-char-eof-${charStart}`,
      severity: 'error',
      line: pos.line,
      column: pos.column,
      endColumn: pos.column + 2,
      message: "字符字面量未闭合（缺少结束单引号 '）。",
      suggestion: "请在字符末尾补全单引号 '（例如 'a'）；若要表示字符串请使用双引号 \"...\"。",
      source: 'syntax',
    });
  }

  if (blockCommentDepth > 0) {
    const pos = offsetToLineCol(source, blockCommentStart);
    diagnostics.push({
      id: `static-comment-${blockCommentStart}`,
      severity: 'error',
      line: pos.line,
      column: pos.column,
      endColumn: pos.column + 2,
      message: '块注释 {- 未闭合（缺少结束标记 -}）。',
      suggestion: '请在注释末尾补上 -}。',
      source: 'syntax',
    });
  }

  for (const unclosed of stack) {
    const pos = offsetToLineCol(source, unclosed.offset);
    diagnostics.push({
      id: `static-unclosed-${unclosed.offset}`,
      severity: 'error',
      line: pos.line,
      column: pos.column,
      endColumn: pos.column + 1,
      message: `未闭合的 ‘${unclosed.ch}’，缺少对应的 ‘${pairs[unclosed.ch]}’。`,
      suggestion: `请在表达式适当位置补上闭合符号 ‘${pairs[unclosed.ch]}’。`,
      source: 'syntax',
    });
  }

  return diagnostics;
}

/** Extract local function / binding / ADT names for editor autocomplete */
export function extractLocalCompletions(source: string): CompletionItem[] {
  const seen = new Set<string>();
  const items: CompletionItem[] = [];
  const sigMap = new Map<string, string>();
  const lines = source.split('\n');

  for (const rawLine of lines) {
    const line = stripLineCommentSafe(rawLine).trim();
    if (!line) continue;

    // Type signature: foo :: ...
    const sigMatch = line.match(/^([a-z_][a-zA-Z0-9_']*)\s*::\s*(.+)$/);
    if (sigMatch && sigMatch[1] && sigMatch[2]) {
      sigMap.set(sigMatch[1], sigMatch[2].trim());
      continue;
    }

    // Data declaration constructors: data Tree a = Empty | Node ...
    const dataMatch = line.match(/^data\s+([A-Z][a-zA-Z0-9_']*)[^=]*=\s*(.+)$/);
    if (dataMatch && dataMatch[1] && dataMatch[2]) {
      if (!seen.has(dataMatch[1])) {
        seen.add(dataMatch[1]);
        items.push({
          label: dataMatch[1],
          kind: 'type',
          detail: 'data type (当前文件)',
          doc: '当前文件自定义的代数数据类型',
        });
      }
      for (const branch of dataMatch[2].split('|')) {
        const con = branch.trim().match(/^([A-Z][a-zA-Z0-9_']*)/);
        if (con && con[1] && !seen.has(con[1])) {
          seen.add(con[1]);
          items.push({
            label: con[1],
            kind: 'type',
            detail: `Constructor of ${dataMatch[1]}`,
            doc: `当前文件 ${dataMatch[1]} 的数据构造子`,
          });
        }
      }
      continue;
    }

    // Function or value definition: name args = ...
    const defMatch = line.match(/^(?:let\s+)?([a-z_][a-zA-Z0-9_']*)\b[^=]*=/);
    if (defMatch && defMatch[1]) {
      const name = defMatch[1];
      if (!seen.has(name) && !['if', 'case', 'let', 'where', 'do', 'main'].includes(name)) {
        seen.add(name);
        items.push({
          label: name,
          kind: 'local',
          detail: sigMap.get(name) ?? '当前文件定义',
          doc: '当前工作区文件中定义的局部函数或绑定',
        });
      }
    }
  }

  return items;
}

// ============================================================================
// 2. Error-to-Diagnostic Mapper & Fallback Type Classification
// ============================================================================

function buildRuntimeDiagnostic(
  source: string,
  errorText: string,
  fallbackLine: number,
): StudioDiagnostic {
  const lines = source.split('\n');
  let line = Math.max(1, Math.min(lines.length, fallbackLine));
  let column = 1;
  let endColumn: number | undefined;
  let sourceKind: StudioDiagnostic['source'] = 'runtime';
  let suggestion = '检查函数名拼写、参数个数与类型是否一致，然后重新运行。';

  const undefMatch = errorText.match(/(?:未定义|未知)[^‘'"]*['‘"]([^'’"]+)['’"]/);
  if (undefMatch && undefMatch[1]) {
    const ident = undefMatch[1];
    sourceKind = 'type';
    suggestion = `确认 ‘${ident}’ 是否已在当前文件定义或拼写正确（注意 Haskell 标识符区分大小写）。`;
    for (let i = lines.length - 1; i >= 0; i--) {
      const codeOnly = stripLineCommentSafe(lines[i]!);
      const escaped = ident.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = codeOnly.match(new RegExp(`(^|[^a-zA-Z0-9_'])(${escaped})(?![a-zA-Z0-9_'])`));
      if (m && m.index !== undefined) {
        line = i + 1;
        column = m.index + (m[1]?.length ?? 0) + 1;
        endColumn = column + ident.length;
        break;
      }
    }
  } else if (/divide by zero|除以\s*0|除数为\s*0/i.test(errorText)) {
    sourceKind = 'runtime';
    suggestion = '除法运算的分母求值为 0。建议使用 Maybe / Either 包装安全除法（如 safeDiv _ 0 = Nothing）。';
    for (let i = lines.length - 1; i >= 0; i--) {
      const codeOnly = stripLineCommentSafe(lines[i]!);
      const idx = codeOnly.search(/(\/|div|mod|quot|rem)\s*0\b/);
      if (idx >= 0) {
        line = i + 1;
        column = idx + 1;
        endColumn = column + 3;
        break;
      }
    }
  } else if (/empty list|空列表/i.test(errorText)) {
    sourceKind = 'runtime';
    suggestion = 'head / tail / last / init / foldl1 不能作用于空列表 []。请先做模式匹配或改用 foldr / Maybe。';
    for (let i = lines.length - 1; i >= 0; i--) {
      const codeOnly = stripLineCommentSafe(lines[i]!);
      const m = codeOnly.match(/\b(head|tail|init|last|foldl1|foldr1|maximum|minimum)\b/);
      if (m && m.index !== undefined) {
        line = i + 1;
        column = m.index + 1;
        endColumn = column + m[1]!.length;
        break;
      }
    }
  } else if (/步数上限|无限递归|递归深度|maximum call stack|stack overflow|step/i.test(errorText)) {
    sourceKind = 'runtime';
    suggestion =
      '检测到递归深度或求值步数超过安全上限。请检查递归边界条件（如 n == 0 或 []），或对无限列表使用 take 截断。';
  } else if (/类型错误|期望|type|cannot unify/i.test(errorText)) {
    sourceKind = 'type';
    suggestion = '检查传入函数的参数类型与返回值类型是否匹配，例如数值与字符串不能直接相加，列表内所有元素类型必须一致。';
    const exprLineText = lines[line - 1] ?? '';
    const firstNonWs = exprLineText.search(/\S/);
    if (firstNonWs >= 0) {
      column = firstNonWs + 1;
      endColumn = Math.max(column + 4, exprLineText.trimEnd().length + 1);
    }
  } else if (/语法|解析|期望|意外|未闭合|位置\s*\d+/i.test(errorText)) {
    sourceKind = 'syntax';
    suggestion = '检查括号配对、运算符两侧表达式完整性以及 let ... in / if ... then ... else 结构。';
    const posMatch = errorText.match(/位置\s*(\d+)/);
    if (posMatch && posMatch[1]) {
      const rawOffset = Number(posMatch[1]);
      if (Number.isFinite(rawOffset) && rawOffset >= 0 && rawOffset < source.length) {
        const pos = offsetToLineCol(source, rawOffset);
        line = pos.line;
        column = pos.column;
        endColumn = column + 3;
      }
    }
  }

  if (endColumn === undefined) {
    const text = lines[line - 1] ?? '';
    endColumn = Math.max(column + 1, text.trimEnd().length + 1);
  }

  return {
    id: `diag-${line}-${column}`,
    severity: 'error',
    line,
    column,
    endColumn,
    message: errorText,
    suggestion,
    source: sourceKind,
  };
}

function inferFallbackTypeFromValue(value: string): string {
  const v = value.trim();
  if (v === '()') return '()';
  if (v.startsWith('"') && v.endsWith('"')) return 'String';
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 3) return 'Char';
  if (v.startsWith('[') && v.endsWith(']')) return '[a]';
  if (v === 'True' || v === 'False') return 'Bool';
  if (/^-?\d+$/.test(v)) return 'Int';
  if (/^-?\d+\.\d+$/.test(v)) return 'Double';
  if (v.startsWith('Just ') || v === 'Nothing') return 'Maybe a';
  if (v.startsWith('Right ') || v.startsWith('Left ')) return 'Either e a';
  if (v.startsWith('(') && v.endsWith(')')) {
    let depth = 0;
    let inStr = false;
    let commas = 0;
    for (let i = 1; i < v.length - 1; i++) {
      const ch = v[i]!;
      if (ch === '"' && v[i - 1] !== '\\') inStr = !inStr;
      else if (!inStr) {
        if ('([{'.includes(ch)) depth++;
        else if (')]}'.includes(ch)) depth--;
        else if (ch === ',' && depth === 0) commas++;
      }
    }
    if (commas >= 1) {
      const vars = Array.from({ length: commas + 1 }, (_, idx) =>
        String.fromCharCode(97 + (idx % 26)),
      );
      return `(${vars.join(', ')})`;
    }
  }
  return 'a';
}

function buildModuleLoadedTrace(value: string, inferredType: string) {
  return {
    vizKind: 'generic' as const,
    vizTitle: '模块定义已加载',
    vizSubtitle: '当前文件包含顶层定义，可在末尾追加表达式或在下侧 REPL 调用',
    stages: [],
    steps: [
      {
        index: 0,
        title: '载入当前文件定义',
        rule: '模块加载 Load',
        ruleKind: 'result' as const,
        expression: `${value}${inferredType ? ` :: ${inferredType}` : ''}`,
        highlightExpr: value,
        explanation: '当前文件中的所有函数与数据类型定义已加载完毕。',
      },
    ],
  };
}

// ============================================================================
// 3. Public Entrypoints: evaluateStudioSource, evaluateReplExpression, resetReplSession
// ============================================================================

export function evaluateStudioSource(source: string): StudioEvalResult {
  const start = performance.now();
  const staticDiags = analyzeStaticDiagnostics(source);
  const parts = splitSourceParts(source);

  if (staticDiags.length > 0) {
    return {
      ok: false,
      value: '',
      inferredType: '',
      elapsedMs: Math.round(performance.now() - start),
      engine: 'browser-studio',
      expressionEvaluated: parts.expression,
      vizKind: 'generic',
      vizTitle: '语法检查发现错误',
      vizSubtitle: '请先修复编辑器中的语法标红位置后再运行可视化',
      steps: [],
      diagnostics: staticDiags,
      stdoutLines: staticDiags.map((d) => `[第 ${d.line} 行, 第 ${d.column} 列] ${d.message}`),
    };
  }

  if (!parts.expression && parts.preambleLines.length === 0) {
    return {
      ok: true,
      value: '()',
      inferredType: '()',
      elapsedMs: Math.round(performance.now() - start),
      engine: 'browser-studio',
      expressionEvaluated: '',
      vizKind: 'generic',
      vizTitle: '空工作区',
      vizSubtitle: '请输入 Haskell 表达式（例如 map (*2) [1,2,3]）后按 Ctrl+Enter 运行',
      steps: [],
      diagnostics: [],
      stdoutLines: ['工作区为空，请输入表达式后运行。'],
    };
  }

  const evalSource =
    parts.expression && parts.preambleLines.length > 0
      ? `${parts.preambleLines.join('\n')}\n${parts.expression}`
      : source;

  // Use isolated 'ephemeral' session so file runs NEVER wipe REPL/Drawer `let` bindings
  const res = evaluateOfflineHaskell(evalSource, 'eval', { sessionId: 'ephemeral' });
  const elapsedMs = Math.max(1, Math.round(performance.now() - start));

  if (!res.ok) {
    const diag = buildRuntimeDiagnostic(source, res.stderr || '求值失败', parts.expressionLine);
    return {
      ok: false,
      value: '',
      inferredType: '',
      elapsedMs,
      engine: 'browser-studio',
      expressionEvaluated: parts.expression,
      vizKind: 'generic',
      vizTitle: '求值诊断报错',
      vizSubtitle: diag.message,
      steps: [],
      diagnostics: [diag],
      stdoutLines: [`错误 [第 ${diag.line} 行, 第 ${diag.column} 列]: ${diag.message}`],
    };
  }

  const value = res.stdout.trim();
  let inferredType = res.inferredType || '';
  if (!inferredType && parts.expression) {
    const typeRes = evaluateOfflineHaskell(`:t ${parts.expression}`, 'type', {
      sessionId: 'ephemeral',
      preamble: parts.preambleLines,
    });
    if (typeRes.ok && typeRes.stdout.includes('::')) {
      inferredType = typeRes.stdout.split('::').slice(1).join('::').trim();
    }
  }
  if (!inferredType) {
    inferredType = inferFallbackTypeFromValue(value);
  }

  const trace = parts.expression
    ? traceComposableExpression(parts.expression, value, inferredType, parts.preambleLines)
    : buildModuleLoadedTrace(value, inferredType);

  return {
    ok: true,
    value,
    inferredType,
    elapsedMs,
    engine: 'browser-studio',
    expressionEvaluated: parts.expression || '(definitions)',
    vizKind: trace.vizKind,
    vizTitle: trace.vizTitle,
    vizSubtitle: trace.vizSubtitle,
    stages: trace.stages,
    steps: trace.steps,
    diagnostics: [],
    stdoutLines: [
      `λ> ${parts.expression || '(加载文件定义)'}`,
      `${value}${inferredType ? `  :: ${inferredType}` : ''}`,
    ],
  };
}

export function resetReplSession(sessionId = 'workbench-repl'): void {
  resetOfflineSession(sessionId);
}

export function evaluateReplExpression(
  expr: string,
  contextSource?: string,
  options?: ReplEvalOptions,
): { ok: boolean; value: string; inferredType?: string; error?: string; elapsedMs: number } {
  const start = performance.now();
  const trimmed = expr.trim();
  if (!trimmed) {
    return { ok: true, value: '', elapsedMs: 0 };
  }

  const sessionId = options?.sessionId ?? 'workbench-repl';

  // Explicit :reset / :reload clears only this REPL session
  if (/^:(?:reset|reload|r)$/i.test(trimmed)) {
    resetReplSession(sessionId);
    return {
      ok: true,
      value: '已重置当前 REPL 会话绑定。',
      elapsedMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  // :help / :h / :?
  if (/^:(?:help|h|\?)$/i.test(trimmed)) {
    const res = evaluateOfflineHaskell(trimmed, undefined, { sessionId });
    return {
      ok: res.ok,
      value: res.stdout.trim(),
      error: res.ok ? undefined : res.stderr,
      elapsedMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  const parts = contextSource ? splitSourceParts(contextSource) : { preambleLines: [] };
  const evalOpts = {
    sessionId,
    preamble: parts.preambleLines.length > 0 ? parts.preambleLines : undefined,
  };

  // Support :t / :k / :info with editor preamble definitions preloaded
  if (/^:(?:t|type|k|kind|i|info)\s+/i.test(trimmed)) {
    const res = evaluateOfflineHaskell(trimmed, undefined, evalOpts);
    return {
      ok: res.ok,
      value: res.stdout.trim(),
      inferredType: res.inferredType,
      error: res.ok ? undefined : res.stderr,
      elapsedMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  // Evaluate in the persistent REPL session WITHOUT resetting prior `let` bindings
  const res = evaluateOfflineHaskell(trimmed, 'eval', evalOpts);
  return {
    ok: res.ok,
    value: res.stdout.trim(),
    inferredType: res.inferredType,
    error: res.ok ? undefined : res.stderr,
    elapsedMs: Math.max(1, Math.round(performance.now() - start)),
  };
}
