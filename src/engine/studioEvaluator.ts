import { evaluateOfflineHaskell, resetOfflineSession } from '../services/ghciEngine';
import { traceComposableExpression } from './composableTracer';
import type {
  CompletionItem,
  StudioDiagnostic,
  StudioEvalResult,
  VizCallFrame,
  VizKind,
  VizListItem,
  VizPipelineStage,
  VizStep,
} from '../types/studio';

const MAX_VIZ_ITEMS = 10;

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
        inChar = false;
      }
      i++;
      continue;
    }

    // Line comment
    if (ch === '-' && next === '-') {
      const after = source[i + 2];
      if (after === undefined || !/[!#$%&*+./<=>?@\\^|\-~:]/.test(after)) {
        while (i < len && source[i] !== '\n') i++;
        continue;
      }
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
      const prev = source[i - 1];
      // Prime suffix on identifier like foldl' or x'
      if (prev && /[a-zA-Z0-9_']/.test(prev)) {
        i++;
        continue;
      }
      inChar = true;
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
    const line = rawLine.replace(/--.*$/, '').trim();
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
// 2. Source Decomposition (Definitions vs Target Expression)
// ============================================================================

interface ParsedSourceParts {
  preambleLines: string[]; // definitions (data / fn / type sig)
  expression: string;
  expressionLine: number; // 1-based line number of target expression
}

function stripLineCommentSafe(line: string): string {
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    const next = line[i + 1];
    if (ch === '\\' && (inStr || inChar)) {
      i++;
      continue;
    }
    if (ch === '"' && !inChar) inStr = !inStr;
    else if (ch === "'" && !inStr) {
      const prev = line[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
    } else if (!inStr && !inChar && ch === '-' && next === '-') {
      const after = line[i + 2];
      if (after === undefined || !/[!#$%&*+./<=>?@\\^|\-~:]/.test(after)) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function isDefinitionLine(trimmed: string): boolean {
  if (!trimmed) return false;
  if (/^(?:module|import|data|type|newtype|class|instance|infix[lr]?)\b/.test(trimmed)) return true;
  if (/^[a-z_][a-zA-Z0-9_']*\s*::/.test(trimmed)) return true;
  // Function/value binding (not `let ... in ...` single expression, not `==` or `/=` or `<=` or `>=`)
  if (/^let\b/.test(trimmed) && /\bin\b/.test(trimmed)) return false;
  const eqMatch = trimmed.match(/^([a-z_][a-zA-Z0-9_']*)\b([^=]*)(?<![=!<>\/])=(?![=>])/);
  if (eqMatch) return true;
  return false;
}

function splitSourceParts(source: string): ParsedSourceParts {
  const rawLines = source.split('\n');
  const codeLines: { lineNum: number; text: string; trimmed: string }[] = [];

  let inBlockComment = 0;
  for (let idx = 0; idx < rawLines.length; idx++) {
    let line = rawLines[idx]!;
    // Handle block comments across lines
    let cleaned = '';
    for (let i = 0; i < line.length; i++) {
      if (inBlockComment > 0) {
        if (line[i] === '{' && line[i + 1] === '-') {
          inBlockComment++;
          i++;
        } else if (line[i] === '-' && line[i + 1] === '}') {
          inBlockComment--;
          i++;
        }
        continue;
      }
      if (line[i] === '{' && line[i + 1] === '-') {
        inBlockComment++;
        i++;
        continue;
      }
      cleaned += line[i];
    }
    const noComment = stripLineCommentSafe(cleaned);
    const trimmed = noComment.trim();
    if (trimmed) {
      codeLines.push({ lineNum: idx + 1, text: noComment, trimmed });
    }
  }

  if (codeLines.length === 0) {
    return { preambleLines: [], expression: '', expressionLine: 1 };
  }

  // Find the last non-definition expression block from the bottom
  let exprStartIdx = codeLines.length - 1;
  if (isDefinitionLine(codeLines[exprStartIdx]!.trimmed)) {
    // Check if there is a `main = <expr>` definition
    const mainIdx = codeLines.findIndex((l) => /^main\s*=/.test(l.trimmed));
    if (mainIdx >= 0) {
      const mainExpr = codeLines[mainIdx]!.trimmed.replace(/^main\s*=\s*/, '').trim();
      const preamble = codeLines
        .filter((_, idx) => idx !== mainIdx)
        .map((l) => l.text);
      return {
        preambleLines: preamble,
        expression: mainExpr,
        expressionLine: codeLines[mainIdx]!.lineNum,
      };
    }
    return {
      preambleLines: codeLines.map((l) => l.text),
      expression: '',
      expressionLine: codeLines[exprStartIdx]!.lineNum,
    };
  }

  // Include indented continuation lines if the final expression spans multiple lines
  while (exprStartIdx > 0 && /^\s+/.test(codeLines[exprStartIdx]!.text)) {
    const prev = codeLines[exprStartIdx - 1]!;
    if (isDefinitionLine(prev.trimmed)) break;
    exprStartIdx--;
  }

  const preambleLines = codeLines.slice(0, exprStartIdx).map((l) => l.text);
  const exprLines = codeLines.slice(exprStartIdx);
  return {
    preambleLines,
    expression: exprLines.map((l) => l.trimmed).join(' '),
    expressionLine: exprLines[0]!.lineNum,
  };
}

// ============================================================================
// 3. Error-to-Diagnostic Mapper (Accurate Line & Column + Fix Suggestions)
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

  // 1. Check undefined identifier: 未定义的标识符 'foo' or 变量 'foo'
  const undefMatch = errorText.match(/(?:未定义|未知)[^‘'"]*['‘"]([^'’"]+)['’"]/);
  if (undefMatch && undefMatch[1]) {
    const ident = undefMatch[1];
    sourceKind = 'type';
    suggestion = `确认 ‘${ident}’ 是否已在当前文件定义或拼写正确（注意 Haskell 标识符区分大小写）。`;
    // Locate ident in source from bottom up (most likely in expression)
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
  } else if (/步数上限|无限递归|step/i.test(errorText)) {
    sourceKind = 'runtime';
    suggestion = '检测到递归步数超过安全上限。请检查递归边界条件（如 n == 0 或 []），或对无限列表使用 take 截断。';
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

// ============================================================================
// 4. Safe Sub-Expression Parsing & Dynamic Trace Evaluation Helpers
// ============================================================================

function evalSub(expr: string, preamble: string[]): { ok: boolean; value: string; type?: string } {
  resetOfflineSession();
  const full = preamble.length > 0 ? `${preamble.join('\n')}\n${expr}` : expr;
  const res = evaluateOfflineHaskell(full, 'eval');
  return { ok: res.ok, value: res.stdout.trim(), type: res.inferredType };
}

/** Split top-level arguments of an application like `map (*2) [1,2,3]` respecting parens/brackets/quotes */
function splitTopLevelTokens(expr: string): string[] {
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

    const start = i;
    while (i < len && !/\s/.test(expr[i]!) && !'()[]{}'.includes(expr[i]!)) {
      i++;
    }
    if (i === start) i++;
    tokens.push(expr.slice(start, i));
  }

  return tokens;
}

/** Split a Haskell list literal string like "[1, 2, 3]" into element strings ["1", "2", "3"] */
function parseEvaluatedList(listStr: string): string[] | null {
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

function stripOuterParens(expr: string): string {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      if (depth === 0) {
        wrapsAll = false;
        break;
      }
    }
    if (!wrapsAll) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

function splitTopLevelByOp(expr: string, op: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (ch === '"' && expr[i - 1] !== '\\') inStr = !inStr;
    else if (!inStr) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      else if (depth === 0 && expr.slice(i, i + op.length) === op) {
        const prev = expr[i - 1];
        const next = expr[i + op.length];
        if (op === '.') {
          // Ensure `.` is surrounded by whitespace so `[1..6]` or `3.14` is never split!
          if (prev && /\s/.test(prev) && next && /\s/.test(next)) {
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
  }
  const tail = expr.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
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

// ============================================================================
// 5. Dedicated Dynamic Trace Builders (Map / Filter / Fold / Pipeline / etc.)
// ============================================================================

interface TraceBundle {
  vizKind: VizKind;
  vizTitle: string;
  vizSubtitle: string;
  steps: VizStep[];
}

function buildMapTrace(
  fnExpr: string,
  listExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const evalInput = evalSub(`take ${MAX_VIZ_ITEMS} (${listExpr})`, preamble);
  if (!evalInput.ok) return null;
  const inputVals = parseEvaluatedList(evalInput.value);
  if (!inputVals || inputVals.length === 0) return null;

  const mappedVals: string[] = [];
  for (const val of inputVals) {
    const r = evalSub(`(${fnExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    mappedVals.push(r.value);
  }

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: '输入列表就绪',
    rule: '输入求值 Input',
    ruleKind: 'input',
    expression: `map ${fnExpr} ${formatList(inputVals)}`,
    highlightExpr: formatList(inputVals),
    explanation: `准备将纯函数 ${fnExpr} 依次映射到输入列表的 ${inputVals.length} 个元素上，原列表保持不可变。`,
    inputItems: makeItems(inputVals, () => 'idle'),
    operatorLabel: fnExpr,
    transformDetail: `等待应用 ${fnExpr}`,
    outputItems: [],
  });

  for (let i = 0; i < inputVals.length; i++) {
    const x = inputVals[i]!;
    const y = mappedVals[i]!;
    const producedSoFar = mappedVals.slice(0, i + 1);
    const rest = inputVals.slice(i + 1);
    steps.push({
      index: i + 1,
      title: `映射第 ${i + 1} 个元素：${x} → ${y}`,
      rule: '函数映射 Map',
      ruleKind: 'transform',
      expression:
        rest.length > 0
          ? `${producedSoFar.join(' : ')} : map ${fnExpr} ${formatList(rest)}`
          : `${producedSoFar.join(' : ')} : []`,
      highlightExpr: `${fnExpr} ${x} ⇒ ${y}`,
      explanation: `取出元素 ${x} 送入函数 ${fnExpr}，计算得到 ${y} 并通过构造子 (:) 接入结果列表。`,
      inputItems: makeItems(inputVals, (idx) =>
        idx === i ? 'active' : idx < i ? 'accepted' : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: fnExpr,
      transformDetail: `${x} → ${y}`,
      outputItems: producedSoFar.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: '汇聚为最终列表',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: finalValue,
    highlightExpr: finalValue,
    explanation: `列表遍历结束（遇到空列表 [] 返回 []），全部映射结果汇聚为新列表 ${finalValue}。`,
    inputItems: makeItems(inputVals, () => 'accepted'),
    operatorLabel: fnExpr,
    transformDetail: `完成 ${inputVals.length} 次映射`,
    outputItems: mappedVals.map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
  });

  return {
    vizKind: 'map',
    vizTitle: `map ${fnExpr} 逐元素映射`,
    vizSubtitle: '纯函数无副作用地变换列表中每个元素并保持结构长度不变',
    steps,
  };
}

function buildFilterTrace(
  predExpr: string,
  listExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const evalInput = evalSub(`take ${MAX_VIZ_ITEMS} (${listExpr})`, preamble);
  if (!evalInput.ok) return null;
  const inputVals = parseEvaluatedList(evalInput.value);
  if (!inputVals || inputVals.length === 0) return null;

  const passedFlags: boolean[] = [];
  for (const val of inputVals) {
    const r = evalSub(`(${predExpr}) (${val})`, preamble);
    if (!r.ok) return null;
    passedFlags.push(r.value === 'True');
  }

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: '输入列表进入谓词门',
    rule: '输入求值 Input',
    ruleKind: 'input',
    expression: `filter ${predExpr} ${formatList(inputVals)}`,
    highlightExpr: formatList(inputVals),
    explanation: `准备使用谓词函数 ${predExpr} 逐一检验这 ${inputVals.length} 个元素：返回 True 则保留，False 则剔除。`,
    inputItems: makeItems(inputVals, () => 'idle'),
    operatorLabel: predExpr,
    transformDetail: `等待判定 ${predExpr}`,
    outputItems: [],
  });

  const kept: string[] = [];
  for (let i = 0; i < inputVals.length; i++) {
    const x = inputVals[i]!;
    const ok = passedFlags[i]!;
    if (ok) kept.push(x);
    const rest = inputVals.slice(i + 1);
    steps.push({
      index: i + 1,
      title: ok ? `判定 ${x}：True ✓ 保留` : `判定 ${x}：False × 剔除`,
      rule: ok ? '谓词通过 Keep' : '谓词剔除 Drop',
      ruleKind: 'predicate',
      expression:
        rest.length > 0
          ? `${kept.length > 0 ? `${kept.join(' : ')} : ` : ''}filter ${predExpr} ${formatList(rest)}`
          : formatList(kept),
      highlightExpr: `${predExpr} ${x} == ${ok ? 'True' : 'False'}`,
      explanation: ok
        ? `${predExpr} ${x} 求值为 True，元素 ${x} 通过谓词门并进入结果列表。`
        : `${predExpr} ${x} 求值为 False，元素 ${x} 被惰性丢弃，不进入结果列表。`,
      inputItems: makeItems(inputVals, (idx) => {
        if (idx === i) return 'active';
        if (idx < i) return passedFlags[idx] ? 'accepted' : 'rejected';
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
    title: '筛选完成',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: finalValue,
    highlightExpr: finalValue,
    explanation: `全部 ${inputVals.length} 个元素检验完毕，共保留 ${kept.length} 项：${finalValue}。`,
    inputItems: makeItems(inputVals, (idx) => (passedFlags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: predExpr,
    transformDetail: `保留 ${kept.length} / ${inputVals.length} 项`,
    outputItems: kept.map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
  });

  return {
    vizKind: 'filter',
    vizTitle: `filter ${predExpr} 谓词筛选`,
    vizSubtitle: '逐元素检查布尔谓词，保留满足条件的元素构成新列表',
    steps,
  };
}

function buildFoldTrace(
  foldName: 'foldr' | 'foldl' | "foldl'",
  opExpr: string,
  initExpr: string,
  listExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const evalInput = evalSub(`take ${MAX_VIZ_ITEMS} (${listExpr})`, preamble);
  const evalInit = evalSub(initExpr, preamble);
  if (!evalInput.ok || !evalInit.ok) return null;
  const inputVals = parseEvaluatedList(evalInput.value);
  if (!inputVals || inputVals.length === 0) return null;

  const initVal = evalInit.value;
  const opClean = stripOuterParens(opExpr);
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const fmtBin = (a: string, b: string) =>
    isInfixSym ? `(${a} ${opClean} ${b})` : `(${opExpr} ${a} ${b})`;

  const steps: VizStep[] = [];

  if (foldName === 'foldr') {
    // Right-associative expansion + right-to-left reduction
    const nestedFull = inputVals.reduceRight((acc, x) => fmtBin(x, acc), initVal);
    steps.push({
      index: 0,
      title: '右折叠结构替换',
      rule: '右结合展开 Foldr',
      ruleKind: 'input',
      expression: `${foldName} ${opExpr} ${initVal} ${formatList(inputVals)}`,
      highlightExpr: nestedFull,
      explanation: `foldr 将列表构造子 (:) 替换为 ${opExpr}、空列表 [] 替换为初始值 ${initVal}，形成右结合表达式 ${nestedFull}。`,
      inputItems: makeItems(inputVals, () => 'idle'),
      operatorLabel: opExpr,
      transformDetail: `z = ${initVal}`,
      accumulator: { label: '右结合归约式', value: initVal, expr: nestedFull, isThunk: false },
    });

    let acc = initVal;
    for (let i = inputVals.length - 1; i >= 0; i--) {
      const x = inputVals[i]!;
      const next = evalSub(`(${opExpr}) (${x}) (${acc})`, preamble);
      if (!next.ok) return null;
      const prevAcc = acc;
      acc = next.value;
      const remainingPrefix = inputVals.slice(0, i);
      const currentExpr = remainingPrefix.reduceRight((a, el) => fmtBin(el, a), acc);
      steps.push({
        index: steps.length,
        title: `自右向左归约元素 ${x}`,
        rule: '右结合归约 Reduce',
        ruleKind: 'accumulate',
        expression: currentExpr,
        highlightExpr: `${fmtBin(x, prevAcc)} ⇒ ${acc}`,
        explanation: `先归约最内侧右侧子式 ${fmtBin(x, prevAcc)} 得到 ${acc}，再向左侧外层继续折叠。`,
        inputItems: makeItems(inputVals, (idx) =>
          idx === i ? 'active' : idx > i ? 'accumulated' : 'idle',
        ),
        activeInputIndex: i,
        operatorLabel: opExpr,
        transformDetail: `${x} ${isInfixSym ? opClean : opExpr} ${prevAcc} = ${acc}`,
        accumulator: { label: '当前右归约值', value: acc, expr: currentExpr, isThunk: false },
      });
    }

    steps.push({
      index: steps.length,
      title: '右折叠归约完成',
      rule: '求值完成 Result',
      ruleKind: 'result',
      expression: finalValue,
      highlightExpr: finalValue,
      explanation: `全部元素按右结合顺序折叠完毕，最终结果为 ${finalValue}。`,
      inputItems: makeItems(inputVals, () => 'accumulated'),
      operatorLabel: opExpr,
      transformDetail: `结果 = ${finalValue}`,
      accumulator: { label: '最终结果', value: finalValue, expr: finalValue, isThunk: false },
    });

    return {
      vizKind: 'foldr',
      vizTitle: `foldr ${opExpr} ${initVal} 右结合折叠`,
      vizSubtitle: '从右侧初始值向左侧回溯归约，外层构造子优先可见',
      steps,
    };
  }

  // foldl (lazy thunk chain) vs foldl' (strict WHNF)
  const isStrict = foldName === "foldl'";
  steps.push({
    index: 0,
    title: isStrict ? "严格左折叠 foldl' 初始化" : '惰性左折叠 foldl 初始化',
    rule: isStrict ? 'WHNF 初始值' : '左结合初始化',
    ruleKind: 'input',
    expression: `${foldName} ${opExpr} ${initVal} ${formatList(inputVals)}`,
    highlightExpr: `acc = ${initVal}`,
    explanation: isStrict
      ? `foldl' 从左向右遍历列表，每一步都会通过 seq 立即把累加器强制求值到 WHNF，堆深度保持 O(1)。`
      : `foldl 从左向右遍历列表，但因为惰性求值不会立即计算累加器，而是先在堆上逐层构造左嵌套 Thunk 链。`,
    inputItems: makeItems(inputVals, () => 'idle'),
    operatorLabel: opExpr,
    transformDetail: `acc₀ = ${initVal}`,
    accumulator: {
      label: isStrict ? 'WHNF 累加器' : 'Thunk 累加器',
      value: initVal,
      expr: initVal,
      isThunk: !isStrict,
    },
  });

  let acc = initVal;
  let thunkExpr = initVal;
  for (let i = 0; i < inputVals.length; i++) {
    const x = inputVals[i]!;
    const next = evalSub(`(${opExpr}) (${acc}) (${x})`, preamble);
    if (!next.ok) return null;
    const prevAcc = acc;
    acc = next.value;
    thunkExpr = fmtBin(thunkExpr, x);
    const rest = inputVals.slice(i + 1);

    steps.push({
      index: steps.length,
      title: isStrict
        ? `严格归约第 ${i + 1} 项：${prevAcc} → ${acc}`
        : `堆积第 ${i + 1} 层 Thunk：${thunkExpr}`,
      rule: isStrict ? 'WHNF 强制求值 (seq)' : 'Thunk 延迟构建',
      ruleKind: 'accumulate',
      expression: isStrict
        ? rest.length > 0
          ? `foldl' ${opExpr} ${acc} ${formatList(rest)}`
          : acc
        : rest.length > 0
          ? `foldl ${opExpr} ${thunkExpr} ${formatList(rest)}`
          : thunkExpr,
      highlightExpr: isStrict ? `${fmtBin(prevAcc, x)} ⇒ ${acc}` : thunkExpr,
      explanation: isStrict
        ? `seq 立即强制计算 ${fmtBin(prevAcc, x)} = ${acc}，直接覆写累加器而不堆积悬空闭包。`
        : `尚未强制计算加法结果，而是在堆上追加一层未求值 Thunk（当前深度 ${i + 1}），待列表扫完后再统一展开。`,
      inputItems: makeItems(inputVals, (idx) =>
        idx === i ? 'active' : idx < i ? (isStrict ? 'accumulated' : 'thunk') : 'idle',
      ),
      activeInputIndex: i,
      operatorLabel: opExpr,
      transformDetail: isStrict
        ? `${prevAcc} ${isInfixSym ? opClean : opExpr} ${x} = ${acc}`
        : `Thunk #${i + 1}: ${thunkExpr}`,
      accumulator: {
        label: isStrict ? 'WHNF 累加器 (O(1))' : `堆上 Thunk 链 (深度 ${i + 1})`,
        value: isStrict ? acc : `Thunk ×${i + 1}`,
        expr: isStrict ? acc : thunkExpr,
        isThunk: !isStrict,
      },
    });
  }

  steps.push({
    index: steps.length,
    title: isStrict ? "foldl' 严格归约完成" : 'Thunk 链统一强制求值完成',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: isStrict ? finalValue : `${thunkExpr} ⇒ ${finalValue}`,
    highlightExpr: finalValue,
    explanation: isStrict
      ? `遍历结束时累加器已是最终 WHNF 值 ${finalValue}，全程仅占用常数堆空间。`
      : `列表遍历至 [] 后强制展开整条 Thunk 链 ${thunkExpr}，最终归约得到 ${finalValue}。`,
    inputItems: makeItems(inputVals, () => 'accumulated'),
    operatorLabel: opExpr,
    transformDetail: `结果 = ${finalValue}`,
    accumulator: { label: '最终结果', value: finalValue, expr: finalValue, isThunk: false },
  });

  return {
    vizKind: 'foldl',
    vizTitle: isStrict
      ? `foldl' ${opExpr} ${initVal} 严格左折叠`
      : `foldl ${opExpr} ${initVal} 惰性左折叠`,
    vizSubtitle: isStrict
      ? '每步经 seq 压实累加器至 WHNF，避免 O(n) 空间泄漏'
      : '从左向右构造左结合 Thunk 链，抵达表尾后统一展开求值',
    steps,
  };
}

function buildPipelineTrace(
  stageFnsRightToLeft: string[],
  inputExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const evalInput = evalSub(inputExpr, preamble);
  if (!evalInput.ok) return null;

  // Execution order is right-to-left in Haskell `(f . g) x = f (g x)`
  const execFns = [...stageFnsRightToLeft].reverse();
  const stageResults: { label: string; raw: string; items: string[] }[] = [
    {
      label: `输入 ${inputExpr}`,
      raw: evalInput.value,
      items: parseEvaluatedList(evalInput.value) ?? [evalInput.value],
    },
  ];

  let currExpr = evalInput.value;
  for (const fn of execFns) {
    const res = evalSub(`(${fn}) (${currExpr})`, preamble);
    if (!res.ok) return null;
    currExpr = res.value;
    stageResults.push({
      label: fn,
      raw: res.value,
      items: parseEvaluatedList(res.value) ?? [res.value],
    });
  }

  const steps: VizStep[] = [];
  for (let sIdx = 0; sIdx < stageResults.length; sIdx++) {
    const current = stageResults[sIdx]!;
    const stages: VizPipelineStage[] = stageResults.map((st, idx) => ({
      label: idx === 0 ? '原始输入' : `阶段 ${idx} · ${st.label}`,
      active: idx === sIdx,
      items:
        idx <= sIdx
          ? st.items.map((v, vi) => ({
              id: `st-${idx}-${vi}`,
              value: v,
              status: idx === sIdx ? 'produced' : 'accepted',
            }))
          : [{ id: `st-${idx}-wait`, value: '待流入…', status: 'idle' }],
    }));

    steps.push({
      index: sIdx,
      title: sIdx === 0 ? '原始数据进入组合管道' : `流经阶段 ${sIdx}：${current.label}`,
      rule: sIdx === 0 ? '管道输入 Input' : sIdx === stageResults.length - 1 ? '管道收敛 Result' : '组合管道 Pipeline',
      ruleKind: sIdx === 0 ? 'input' : sIdx === stageResults.length - 1 ? 'result' : 'pipeline',
      expression:
        sIdx === 0
          ? `(${stageFnsRightToLeft.join(' . ')}) ${current.raw}`
          : sIdx < stageResults.length - 1
            ? `${stageFnsRightToLeft.slice(0, stageResults.length - 1 - sIdx).join(' . ')} $ ${current.raw}`
            : finalValue,
      highlightExpr: current.raw,
      explanation:
        sIdx === 0
          ? `函数组合 (.) 按从右到左顺序串联各纯函数，数据 ${current.raw} 将依次穿过每一道转换阶段。`
          : `阶段「${current.label}」处理上游输出 ${stageResults[sIdx - 1]!.raw}，产出新值 ${current.raw}。`,
      operatorLabel: current.label,
      transformDetail:
        sIdx === 0 ? current.raw : `${stageResults[sIdx - 1]!.raw} → ${current.raw}`,
      pipelineStages: stages,
    });
  }

  return {
    vizKind: 'pipeline',
    vizTitle: '函数组合管道 (.) 多阶段数据流',
    vizSubtitle: '依据 (f . g) x = f (g x)，数据从最右侧函数开始逐阶段流向最终结果',
    steps,
  };
}

function buildComprehensionTrace(
  expr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  // Parse simple 1-generator list comprehension: [outExpr | var <- genExpr (, guardExpr)?]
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

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: '生成器展开候选序列',
    rule: '生成器 Generator',
    ruleKind: 'input',
    expression: expr,
    highlightExpr: `${varName} <- ${formatList(genVals)}`,
    explanation: `生成器 ${varName} <- ${genExpr} 产生候选序列 ${formatList(genVals)}，准备逐项经${guardExpr ? `守卫「${guardExpr}」过滤并` : ''}代入「${outExpr}」。`,
    inputItems: makeItems(genVals, () => 'idle'),
    operatorLabel: guardExpr ? `${guardExpr} ⇒ ${outExpr}` : outExpr,
    transformDetail: `${varName} ∈ ${formatList(genVals)}`,
    outputItems: [],
  });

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
      title: ok
        ? `${varName} = ${v} 通过 → 产出 ${mapped}`
        : `${varName} = ${v} 未通过守卫 ×`,
      rule: ok ? '守卫通过并变换' : '守卫过滤 Drop',
      ruleKind: ok ? 'transform' : 'predicate',
      expression: ok
        ? `let ${varName} = ${v} in ${outExpr}  ⇒  ${mapped}`
        : `let ${varName} = ${v} in ${guardExpr}  ⇒  False`,
      highlightExpr: ok ? `${v} → ${mapped}` : `${guardExpr} = False`,
      explanation: ok
        ? `绑定 ${varName} = ${v}${guardExpr ? ` 满足守卫 ${guardExpr}` : ''}，代入输出模板 ${outExpr} 得到 ${mapped}。`
        : `绑定 ${varName} = ${v} 时守卫 ${guardExpr} 求值为 False，该项被跳过。`,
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
    title: '列表推导求值完成',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: finalValue,
    highlightExpr: finalValue,
    explanation: `所有生成器候选值处理完毕，最终推导列表为 ${finalValue}。`,
    inputItems: makeItems(genVals, (idx) => (flags[idx] ? 'accepted' : 'rejected')),
    operatorLabel: outExpr,
    transformDetail: `结果 = ${finalValue}`,
    outputItems: kept.map((val, idx) => ({
      id: `out-${idx}`,
      value: val,
      status: 'produced',
    })),
  });

  return {
    vizKind: 'comprehension',
    vizTitle: '列表推导求值过程',
    vizSubtitle: '声明式描述「生成 → 守卫过滤 → 表达式映射」的数据流',
    steps,
  };
}

function buildZipWithTrace(
  opExpr: string,
  listAExpr: string,
  listBExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const evalA = evalSub(`take ${MAX_VIZ_ITEMS} (${listAExpr})`, preamble);
  const evalB = evalSub(`take ${MAX_VIZ_ITEMS} (${listBExpr})`, preamble);
  if (!evalA.ok || !evalB.ok) return null;
  const aVals = parseEvaluatedList(evalA.value);
  const bVals = parseEvaluatedList(evalB.value);
  if (!aVals || !bVals || aVals.length === 0 || bVals.length === 0) return null;

  const pairCount = Math.min(aVals.length, bVals.length);
  const opClean = stripOuterParens(opExpr);
  const isInfixSym = /^[!#$%&*+./<=>?@\\^|\-~:]+$/.test(opClean);
  const outVals: string[] = [];

  for (let i = 0; i < pairCount; i++) {
    const r = evalSub(`(${opExpr}) (${aVals[i]}) (${bVals[i]})`, preamble);
    if (!r.ok) return null;
    outVals.push(r.value);
  }

  const steps: VizStep[] = [];
  steps.push({
    index: 0,
    title: '双列表对齐就绪',
    rule: '双输入对齐 Input',
    ruleKind: 'input',
    expression: `zipWith ${opExpr} ${formatList(aVals)} ${formatList(bVals)}`,
    highlightExpr: `${formatList(aVals)} ∥ ${formatList(bVals)}`,
    explanation: `zipWith 将两个输入列表按索引逐位对齐，并以较短列表长度（${pairCount}）为界应用二元函数 ${opExpr}。`,
    inputItems: makeItems(aVals, () => 'idle'),
    secondaryItems: makeItems(bVals, () => 'idle'),
    operatorLabel: opExpr,
    transformDetail: `共 ${pairCount} 对元素`,
    outputItems: [],
  });

  for (let i = 0; i < pairCount; i++) {
    const a = aVals[i]!;
    const b = bVals[i]!;
    const out = outVals[i]!;
    const produced = outVals.slice(0, i + 1);
    steps.push({
      index: i + 1,
      title: `配对第 ${i + 1} 组：(${a}, ${b}) → ${out}`,
      rule: '逐位归约 ZipWith',
      ruleKind: 'transform',
      expression: `${produced.join(' : ')} : zipWith ${opExpr} ${formatList(aVals.slice(i + 1))} ${formatList(bVals.slice(i + 1))}`,
      highlightExpr: isInfixSym ? `${a} ${opClean} ${b} ⇒ ${out}` : `${opExpr} ${a} ${b} ⇒ ${out}`,
      explanation: `同步取出 A[${i}] = ${a} 与 B[${i}] = ${b}，计算得到 ${out} 并产出至结果列表。`,
      inputItems: makeItems(aVals, (idx) => (idx === i ? 'active' : idx < i ? 'accepted' : 'idle')),
      secondaryItems: makeItems(bVals, (idx) => (idx === i ? 'active' : idx < i ? 'accepted' : 'idle')),
      activeInputIndex: i,
      operatorLabel: opExpr,
      transformDetail: isInfixSym ? `${a} ${opClean} ${b} = ${out}` : `${opExpr} ${a} ${b} = ${out}`,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: 'zipWith 合并完成',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: finalValue,
    highlightExpr: finalValue,
    explanation: `任一列表到达空表 [] 时立即停止，最终输出 ${finalValue}。`,
    inputItems: makeItems(aVals, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    secondaryItems: makeItems(bVals, (idx) => (idx < pairCount ? 'accepted' : 'rejected')),
    operatorLabel: opExpr,
    transformDetail: `结果 = ${finalValue}`,
    outputItems: outVals.map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
  });

  return {
    vizKind: 'zipWith',
    vizTitle: `zipWith ${opExpr} 双向对齐归约`,
    vizSubtitle: '两条列表同步前进，逐位组合元素并在较短表耗尽时自然终止',
    steps,
  };
}

function buildTakeLazyTrace(
  nExpr: string,
  streamExpr: string,
  finalValue: string,
  preamble: string[],
): TraceBundle | null {
  const nEval = evalSub(nExpr, preamble);
  const resVals = parseEvaluatedList(finalValue);
  if (!nEval.ok || !resVals) return null;
  const n = Math.min(MAX_VIZ_ITEMS, Number(nEval.value));
  if (!Number.isFinite(n) || n <= 0) return null;

  const isInfinite = /\.\.\s*\]$/.test(streamExpr) || /\b(repeat|iterate|cycle)\b/.test(streamExpr);
  const steps: VizStep[] = [];

  steps.push({
    index: 0,
    title: isInfinite ? '无限流处于休眠 Thunk 状态' : '惰性列表等待需求驱动',
    rule: '惰性需求 Demand',
    ruleKind: 'lazy',
    expression: `take ${n} ${streamExpr}`,
    highlightExpr: streamExpr,
    explanation: isInfinite
      ? `在惰性求值下，${streamExpr} 不会试图在内存中分配无穷元素，而是作为一个休眠 Thunk 等待 take ${n} 发出需求。`
      : `take ${n} 将逐个向 ${streamExpr} 拉取元素，仅强制计算所需的前 ${n} 项。`,
    inputItems: [{ id: 'thunk-0', value: `THUNK(${streamExpr})`, status: 'thunk' }],
    operatorLabel: `take ${n}`,
    transformDetail: `剩余需求 = ${n}`,
    outputItems: [],
  });

  for (let i = 0; i < resVals.length; i++) {
    const val = resVals[i]!;
    const produced = resVals.slice(0, i + 1);
    const remain = Math.max(0, n - (i + 1));
    const tailLabel = isInfinite ? `<休眠尾流 Thunk>` : `<剩余列表>`;
    steps.push({
      index: i + 1,
      title: `按需拉取第 ${i + 1} 项：${val}`,
      rule: '按需强制 WHNF',
      ruleKind: 'lazy',
      expression: `${produced.join(' : ')} : take ${remain} ${tailLabel}`,
      highlightExpr: `需求 #${i + 1} ⇒ ${val}`,
      explanation: `take 发出第 ${i + 1} 次需求，仅将当前头部节点强制到 WHNF 得到 ${val}，尾部仍保持惰性未求值。`,
      inputItems: [
        ...produced.map((v, idx) => ({
          id: `in-${idx}`,
          value: v,
          status: (idx === i ? 'active' : 'accepted') as VizListItem['status'],
        })),
        { id: `thunk-tail-${i}`, value: tailLabel, status: 'thunk' },
      ],
      activeInputIndex: i,
      operatorLabel: `take ${remain}`,
      transformDetail: `拉取 ${val}（剩 ${remain} 项）`,
      outputItems: produced.map((v, idx) => ({
        id: `out-${idx}`,
        value: v,
        status: idx === i ? 'produced' : 'accepted',
      })),
    });
  }

  steps.push({
    index: steps.length,
    title: '需求归零，截断休眠尾流',
    rule: '求值完成 Result',
    ruleKind: 'result',
    expression: finalValue,
    highlightExpr: finalValue,
    explanation: `当计数器降至 take 0 _ = [] 时停止一切需求拉取，剩余无穷尾部永远不会被求值，安全返回 ${finalValue}。`,
    inputItems: [
      ...resVals.map((v, idx) => ({ id: `in-${idx}`, value: v, status: 'accepted' as const })),
      { id: 'thunk-dropped', value: '未求值尾部（已丢弃）', status: 'rejected' },
    ],
    operatorLabel: 'take 0 = []',
    transformDetail: `安全截断为 ${finalValue}`,
    outputItems: resVals.map((v, idx) => ({
      id: `out-${idx}`,
      value: v,
      status: 'produced',
    })),
  });

  return {
    vizKind: 'take-lazy',
    vizTitle: `take ${n} ${streamExpr} 惰性按需拉取`,
    vizSubtitle: 'Call-by-Need 仅在消费者发出需求时逐项展开流头部',
    steps,
  };
}

function buildFactorialTrace(n: number, finalValue: string): TraceBundle {
  const clampedN = Math.max(0, Math.min(8, n));
  const steps: VizStep[] = [];

  // Unwinding expansion phase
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
      k === 0
        ? multPrefix
          ? `${multPrefix} * 1`
          : '1'
        : multPrefix
          ? `${multPrefix} * factorial ${k}`
          : `factorial ${k}`;

    steps.push({
      index: steps.length,
      title: k === 0 ? '触达边界条件：factorial 0 = 1' : `递归展开：factorial ${k}`,
      rule: k === 0 ? '边界条件 Base Case' : '模式匹配展开 Recurse',
      ruleKind: 'recursion',
      expression: exprStr,
      highlightExpr: k === 0 ? 'factorial 0 ⇒ 1' : `factorial ${k} ⇒ ${k} * factorial ${k - 1}`,
      explanation:
        k === 0
          ? '命中递归基例 factorial 0 = 1，停止向下展开并开始逐层回溯相乘。'
          : `匹配规则 factorial n = n * factorial (n - 1)，将 factorial ${k} 拆解为 ${k} * factorial ${k - 1}。`,
      callStack: frames,
    });
  }

  // Return unwinding phase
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
      expression: `factorial ${k} = ${k} * ${prev} ⇒ ${prod}`,
      highlightExpr: `${k} * ${prev} = ${prod}`,
      explanation: `子调用 factorial ${k - 1} 返回 ${prev}，与当前层的 ${k} 相乘得到 ${prod}。`,
      callStack: frames,
    });
  }

  if (clampedN === 0) {
    steps.push({
      index: steps.length,
      title: '求值完成',
      rule: '求值完成 Result',
      ruleKind: 'result',
      expression: finalValue,
      highlightExpr: finalValue,
      explanation: `最终结果为 ${finalValue}。`,
      callStack: [{ depth: 0, call: 'factorial 0', state: 'resolved', result: '1' }],
    });
  }

  return {
    vizKind: 'recursion',
    vizTitle: `factorial ${clampedN} 递归展开与回溯`,
    vizSubtitle: '沿模式匹配逐层展开至基例 factorial 0 = 1，再逐帧回溯合并乘积',
    steps,
  };
}

function buildQSortTrace(listVals: string[], finalValue: string): TraceBundle {
  const nums = listVals.map((s) => Number(s));
  if (nums.some((x) => !Number.isFinite(x))) {
    return buildGenericTrace(`qsort ${formatList(listVals)}`, finalValue, '[a]');
  }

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
          title: arr.length === 0 ? '空列表基例 []' : `单元素有序基例 ${label}`,
          rule: '边界条件 Base Case',
          ruleKind: 'recursion',
          expression: `qsort ${label} ⇒ ${label}`,
          highlightExpr: label,
          explanation: `${label} 已有序，直接返回作为递归基准。`,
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
      call: `qsort ${label}  (pivot=${p} | ≤ [${left.join(',')}] | > [${right.join(',')}])`,
      state: 'active',
    });

    if (steps.length < 14) {
      steps.push({
        index: steps.length,
        title: `枢轴划分 pivot = ${p}`,
        rule: '分治划分 Partition',
        ruleKind: 'recursion',
        expression: `qsort [${left.join(', ')}] ++ [${p}] ++ qsort [${right.join(', ')}]`,
        highlightExpr: `pivot = ${p}`,
        explanation: `取首元素 ${p} 为枢轴，将剩余元素无副作用地划分为 ≤ ${p} 的左子表 [${left.join(', ')}] 与 > ${p} 的右子表 [${right.join(', ')}]。`,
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
    frames[frameIdx] = {
      ...frames[frameIdx]!,
      state: 'resolved',
      result: mergedStr,
    };

    if (steps.length < 15) {
      steps.push({
        index: steps.length,
        title: `拼接有序片段 → ${mergedStr}`,
        rule: '递归合并 Merge',
        ruleKind: depth === 0 ? 'result' : 'recursion',
        expression: `[${sortedL.join(', ')}] ++ [${p}] ++ [${sortedR.join(', ')}] ⇒ ${mergedStr}`,
        highlightExpr: mergedStr,
        explanation: `左右子列表均已排好序，按「左 ++ [枢轴] ++ 右」拼接得到 ${mergedStr}。`,
        callStack: frames.map((f, fi) => ({ ...f, state: fi === frameIdx ? 'active' : f.state })),
      });
    }

    return merged;
  }

  traceSort(nums.slice(0, 7), 0);

  return {
    vizKind: 'recursion',
    vizTitle: `qsort ${formatList(listVals)} 分治归约`,
    vizSubtitle: '纯函数式声明式快速排序：枢轴拆分 → 子列表递归 → 不可变拼接',
    steps,
  };
}

function buildGenericTrace(expr: string, finalValue: string, inferredType: string): TraceBundle {
  return {
    vizKind: 'generic',
    vizTitle: '表达式求值与类型推导',
    vizSubtitle: '按 Haskell 纯函数式引用透明规则逐步化简至范式 (Normal Form)',
    steps: [
      {
        index: 0,
        title: '解析表达式与绑定环境',
        rule: '语法解析 Parse',
        ruleKind: 'input',
        expression: expr,
        highlightExpr: expr,
        explanation: '浏览器端 Haskell 解释器已完成词法/语法分析并载入当前文件的局部函数定义。',
      },
      {
        index: 1,
        title: '惰性求值与 β-归约',
        rule: '求值归约 Eval',
        ruleKind: 'transform',
        expression: `${expr}  ⇒  ${finalValue}`,
        highlightExpr: finalValue,
        explanation: `对顶层表达式按需强制求值，沿等式定义展开函数体与模式匹配得到结果 ${finalValue}。`,
      },
      {
        index: 2,
        title: '输出结果与 Hindley-Milner 类型',
        rule: '求值完成 Result',
        ruleKind: 'result',
        expression: `${finalValue} :: ${inferredType}`,
        highlightExpr: `${finalValue} :: ${inferredType}`,
        explanation: `求值完成，推导出的静态类型为 ${inferredType}。`,
      },
    ],
  };
}

/** Detect expression pattern and dispatch the richest dynamic visual trace */
function generateDynamicTrace(
  expr: string,
  finalValue: string,
  inferredType: string,
  preamble: string[],
): TraceBundle {
  const clean = stripOuterParens(expr);

  // 1. Composition pipeline: `(f . g) xs` or `f . g $ xs`
  const dollarParts = splitTopLevelByOp(clean, '$');
  if (dollarParts.length === 2) {
    const leftClean = stripOuterParens(dollarParts[0]!);
    const dotStages = splitTopLevelByOp(leftClean, '.');
    if (dotStages.length >= 2) {
      const trace = buildPipelineTrace(dotStages, dollarParts[1]!, finalValue, preamble);
      if (trace) return trace;
    }
  }

  const tokens = splitTopLevelTokens(clean);

  // `(map (+1) . filter even) [1..6]`
  if (tokens.length === 2 && tokens[0]!.startsWith('(') && tokens[0]!.endsWith(')')) {
    const inner = stripOuterParens(tokens[0]!);
    const dotStages = splitTopLevelByOp(inner, '.');
    if (dotStages.length >= 2) {
      const trace = buildPipelineTrace(dotStages, tokens[1]!, finalValue, preamble);
      if (trace) return trace;
    }
  }

  // 2. Nested 2-stage pipeline like `map (+1) (filter even [1..6])`
  if (
    tokens.length === 3 &&
    (tokens[0] === 'map' || tokens[0] === 'filter') &&
    tokens[2]!.startsWith('(') &&
    tokens[2]!.endsWith(')')
  ) {
    const inner2 = stripOuterParens(tokens[2]!);
    const innerTokens = splitTopLevelTokens(inner2);
    if (innerTokens.length === 3 && (innerTokens[0] === 'map' || innerTokens[0] === 'filter')) {
      const trace = buildPipelineTrace(
        [`${tokens[0]} ${tokens[1]}`, `${innerTokens[0]} ${innerTokens[1]}`],
        innerTokens[2]!,
        finalValue,
        preamble,
      );
      if (trace) return trace;
    }
  }

  // 3. `map fn list`
  if (tokens.length >= 3 && tokens[0] === 'map') {
    const trace = buildMapTrace(tokens[1]!, tokens.slice(2).join(' '), finalValue, preamble);
    if (trace) return trace;
  }

  // 4. `filter pred list`
  if (tokens.length >= 3 && tokens[0] === 'filter') {
    const trace = buildFilterTrace(tokens[1]!, tokens.slice(2).join(' '), finalValue, preamble);
    if (trace) return trace;
  }

  // 5. `foldr / foldl / foldl' op init list`
  if (
    tokens.length >= 4 &&
    (tokens[0] === 'foldr' || tokens[0] === 'foldl' || tokens[0] === "foldl'")
  ) {
    const trace = buildFoldTrace(
      tokens[0],
      tokens[1]!,
      tokens[2]!,
      tokens.slice(3).join(' '),
      finalValue,
      preamble,
    );
    if (trace) return trace;
  }

  // 6. `zipWith op xs ys`
  if (tokens.length >= 4 && tokens[0] === 'zipWith') {
    const trace = buildZipWithTrace(
      tokens[1]!,
      tokens[2]!,
      tokens.slice(3).join(' '),
      finalValue,
      preamble,
    );
    if (trace) return trace;
  }

  // 7. `take n stream`
  if (tokens.length >= 3 && tokens[0] === 'take') {
    const trace = buildTakeLazyTrace(tokens[1]!, tokens.slice(2).join(' '), finalValue, preamble);
    if (trace) return trace;
  }

  // 8. List comprehension `[out | x <- gen, guard]`
  if (clean.startsWith('[') && clean.endsWith(']') && clean.includes('|') && clean.includes('<-')) {
    const trace = buildComprehensionTrace(clean, finalValue, preamble);
    if (trace) return trace;
  }

  // 9. Recursion: `factorial n` / `qsort [...]`
  if (tokens.length === 2 && /^(?:fact|factorial)$/.test(tokens[0]!)) {
    const nEval = evalSub(tokens[1]!, preamble);
    const nVal = Number(nEval.value);
    if (nEval.ok && Number.isInteger(nVal) && nVal >= 0 && nVal <= 12) {
      return buildFactorialTrace(nVal, finalValue);
    }
  }
  if (tokens.length === 2 && /^(?:qsort|quicksort)$/.test(tokens[0]!)) {
    const lEval = evalSub(tokens[1]!, preamble);
    const vals = lEval.ok ? parseEvaluatedList(lEval.value) : null;
    if (vals && vals.length > 0) {
      return buildQSortTrace(vals, finalValue);
    }
  }

  return buildGenericTrace(clean, finalValue, inferredType);
}

// ============================================================================
// 6. Public Entrypoints: evaluateStudioSource & evaluateReplExpression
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

  resetOfflineSession();
  const res = evaluateOfflineHaskell(evalSource, 'eval');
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
    const typeRes = evaluateOfflineHaskell(`:t ${parts.expression}`, 'type');
    if (typeRes.ok && typeRes.stdout.includes('::')) {
      inferredType = typeRes.stdout.split('::').slice(1).join('::').trim();
    }
  }
  if (!inferredType) {
    if (value.startsWith('[') && value.endsWith(']')) inferredType = '[a]';
    else if (value === 'True' || value === 'False') inferredType = 'Bool';
    else if (/^-?\d+$/.test(value)) inferredType = 'Int';
    else if (/^-?\d+\.\d+$/.test(value)) inferredType = 'Double';
    else if (value.startsWith('Just ') || value === 'Nothing') inferredType = 'Maybe a';
    else if (value.startsWith('Right ') || value.startsWith('Left ')) inferredType = 'Either e a';
    else inferredType = 'a';
  }

  const trace = parts.expression
    ? traceComposableExpression(parts.expression, value, inferredType, parts.preambleLines)
    : {
        ...buildGenericTrace('(模块定义已加载)', value, inferredType),
        stages: [],
      };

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

export function evaluateReplExpression(
  expr: string,
  contextSource?: string,
): { ok: boolean; value: string; inferredType?: string; error?: string; elapsedMs: number } {
  const start = performance.now();
  const trimmed = expr.trim();
  if (!trimmed) {
    return { ok: true, value: '', elapsedMs: 0 };
  }

  resetOfflineSession();
  const parts = contextSource ? splitSourceParts(contextSource) : { preambleLines: [] };

  // Support :t / :k / :info directly in bottom REPL
  if (/^:(?:t|type|k|kind|i|info)\s+/i.test(trimmed)) {
    const res = evaluateOfflineHaskell(trimmed);
    return {
      ok: res.ok,
      value: res.stdout.trim(),
      inferredType: res.inferredType,
      error: res.ok ? undefined : res.stderr,
      elapsedMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  const combined =
    parts.preambleLines.length > 0
      ? `${parts.preambleLines.join('\n')}\n${trimmed}`
      : trimmed;
  const res = evaluateOfflineHaskell(combined, 'eval');
  return {
    ok: res.ok,
    value: res.stdout.trim(),
    inferredType: res.inferredType,
    error: res.ok ? undefined : res.stderr,
    elapsedMs: Math.max(1, Math.round(performance.now() - start)),
  };
}
