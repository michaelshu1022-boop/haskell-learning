import type { CompletionItem, StudioDiagnostic } from '../types/studio';

export type HighlightTokenKind =
  | 'comment'
  | 'string'
  | 'char'
  | 'keyword'
  | 'type'
  | 'number'
  | 'operator'
  | 'fn'
  | 'plain';

export interface HighlightToken {
  kind: HighlightTokenKind;
  text: string;
  start: number;
  end: number;
}

export const HASKELL_KEYWORDS = new Set<string>([
  'let',
  'in',
  'where',
  'case',
  'of',
  'do',
  'if',
  'then',
  'else',
  'data',
  'type',
  'newtype',
  'class',
  'instance',
  'module',
  'import',
  'qualified',
  'as',
  'hiding',
  'deriving',
  'infix',
  'infixl',
  'infixr',
  'forall',
  'default',
]);

export const PRELUDE_FUNCTIONS = new Set<string>([
  'map',
  'filter',
  'foldr',
  'foldl',
  "foldl'",
  'foldr1',
  'foldl1',
  'scanl',
  'scanr',
  'zip',
  'zip3',
  'zipWith',
  'zipWith3',
  'unzip',
  'take',
  'drop',
  'takeWhile',
  'dropWhile',
  'span',
  'break',
  'splitAt',
  'head',
  'tail',
  'init',
  'last',
  'length',
  'sum',
  'product',
  'reverse',
  'concat',
  'concatMap',
  'elem',
  'notElem',
  'null',
  'even',
  'odd',
  'id',
  'const',
  'flip',
  'not',
  'abs',
  'signum',
  'negate',
  'max',
  'min',
  'maximum',
  'minimum',
  'mod',
  'div',
  'rem',
  'quot',
  'gcd',
  'lcm',
  'fst',
  'snd',
  'curry',
  'uncurry',
  'show',
  'read',
  'print',
  'putStrLn',
  'putStr',
  'getLine',
  'error',
  'undefined',
  'iterate',
  'repeat',
  'replicate',
  'cycle',
  'lines',
  'words',
  'unlines',
  'unwords',
  'any',
  'all',
  'and',
  'or',
  'lookup',
  'maybe',
  'either',
  'fmap',
  'pure',
  'return',
  'sequence',
  'sequence_',
  'mapM',
  'mapM_',
  'forM',
  'sort',
  'nub',
  'group',
  'intersperse',
  'intercalate',
  'fromMaybe',
  'isJust',
  'isNothing',
  'succ',
  'pred',
  'sqrt',
  'fromIntegral',
  'floor',
  'ceiling',
  'round',
  'truncate',
  'compare',
  'main',
]);

const SYMBOL_CHAR_RE = /[!#$%&*+./<=>?@\\^|\-~:]/;
const CHAR_LITERAL_RE =
  /^'(?:\\(?:[abfnrtv\\"'&]|x[0-9a-fA-F]+|o[0-7]+|[0-9]+|[A-Z]{2,3}|\^[@A-Z[\\\]^_])|[^'\\\r\n])'/;
const NUMBER_RE =
  /^(?:0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+|[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/;
const UPPER_IDENT_RE = /^[A-Z][a-zA-Z0-9_']*/;
const LOWER_IDENT_RE = /^[a-z_][a-zA-Z0-9_']*/;
const BACKTICK_OP_RE = /^`[a-zA-Z_][a-zA-Z0-9_'.]*`/;
const OPERATOR_RE =
  /^(?:::|->|=>|<-|\.\.|\+\+|>>=|>>|<\$>|<\*>|<>|<=<|>=>|==|\/=|<=|>=|&&|\|\||[!#$%&*+./<=>?@\\^|\-~:]+)/;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, ' ');
}

function collectDefinedFunctionNames(lines: string[]): Set<string> {
  const names = new Set<string>();
  const defLineRe = /^\s*(?:(?:let|where)\s+)?([a-z][a-zA-Z0-9_']*)\b(.*)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--') || trimmed.startsWith('{-')) continue;

    const match = defLineRe.exec(line);
    if (!match) continue;
    const candidate = match[1];
    if (HASKELL_KEYWORDS.has(candidate)) continue;

    const rest = stripTrailingLineComment(match[2]);
    // Match type signature `name :: ...` or binding `name ... = ...` (excluding `==`, `/=`, `<=`, `>=`, `=>`)
    if (/^\s*::/.test(rest) || /(?:^|[^=!<>\/])=(?![=>])/.test(rest)) {
      names.add(candidate);
    }
  }

  return names;
}

/**
 * Strip a single-line `-- ...` comment outside of string literals.
 */
export function stripTrailingLineComment(line: string): string {
  let inString = false;
  let inChar = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inString) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (inChar) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inChar = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "'" && CHAR_LITERAL_RE.test(line.slice(i))) {
      inChar = true;
      continue;
    }
    if (ch === '-' && line[i + 1] === '-') {
      let j = i + 2;
      while (j < line.length && line[j] === '-') j++;
      if (j >= line.length || !SYMBOL_CHAR_RE.test(line[j])) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

/**
 * Tokenize Haskell source code into per-line token arrays, preserving nested
 * `{- ... -}` block comments across lines and keeping exact character spans.
 */
export function tokenizeHaskellLines(code: string): HighlightToken[][] {
  const lines = code.split('\n');
  const definedNames = collectDefinedFunctionNames(lines);
  const result: HighlightToken[][] = [];
  let blockCommentDepth = 0;

  for (const line of lines) {
    const tokens: HighlightToken[] = [];
    const len = line.length;
    let pos = 0;
    let seenNonSpace = false;

    const pushToken = (kind: HighlightTokenKind, start: number, end: number) => {
      if (end <= start) return;
      tokens.push({
        kind,
        text: line.slice(start, end),
        start,
        end,
      });
    };

    while (pos < len) {
      // Continue nested block comment from previous line or current line
      if (blockCommentDepth > 0) {
        const start = pos;
        while (pos < len && blockCommentDepth > 0) {
          if (line[pos] === '{' && line[pos + 1] === '-') {
            blockCommentDepth++;
            pos += 2;
          } else if (line[pos] === '-' && line[pos + 1] === '}') {
            blockCommentDepth--;
            pos += 2;
          } else {
            pos++;
          }
        }
        pushToken('comment', start, pos);
        continue;
      }

      const ch = line[pos];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r') {
        const start = pos;
        while (pos < len && (line[pos] === ' ' || line[pos] === '\t' || line[pos] === '\r')) {
          pos++;
        }
        pushToken('plain', start, pos);
        continue;
      }

      // Block comment start `{-`
      if (ch === '{' && line[pos + 1] === '-') {
        const start = pos;
        blockCommentDepth = 1;
        pos += 2;
        while (pos < len && blockCommentDepth > 0) {
          if (line[pos] === '{' && line[pos + 1] === '-') {
            blockCommentDepth++;
            pos += 2;
          } else if (line[pos] === '-' && line[pos + 1] === '}') {
            blockCommentDepth--;
            pos += 2;
          } else {
            pos++;
          }
        }
        pushToken('comment', start, pos);
        continue;
      }

      // Single-line comment `-- ...` (2+ dashes not followed by an operator symbol)
      if (ch === '-' && line[pos + 1] === '-') {
        let j = pos + 2;
        while (j < len && line[j] === '-') j++;
        if (j >= len || !SYMBOL_CHAR_RE.test(line[j])) {
          pushToken('comment', pos, len);
          pos = len;
          continue;
        }
      }

      const isLineHead = !seenNonSpace;
      seenNonSpace = true;

      // String literal `"..."`
      if (ch === '"') {
        const start = pos;
        pos++;
        while (pos < len) {
          if (line[pos] === '\\') {
            pos = Math.min(len, pos + 2);
          } else if (line[pos] === '"') {
            pos++;
            break;
          } else {
            pos++;
          }
        }
        pushToken('string', start, pos);
        continue;
      }

      // Char literal `'a'`, `'\n'` (never confuses identifier primes because identifiers consume `'`)
      if (ch === "'") {
        const charMatch = CHAR_LITERAL_RE.exec(line.slice(pos));
        if (charMatch) {
          const end = pos + charMatch[0].length;
          pushToken('char', pos, end);
          pos = end;
          continue;
        }
        pushToken('plain', pos, pos + 1);
        pos++;
        continue;
      }

      // Backtick infix operator `` `mod` ``
      if (ch === '`') {
        const btMatch = BACKTICK_OP_RE.exec(line.slice(pos));
        if (btMatch) {
          const end = pos + btMatch[0].length;
          pushToken('operator', pos, end);
          pos = end;
          continue;
        }
        pushToken('plain', pos, pos + 1);
        pos++;
        continue;
      }

      // Number literal
      if (ch >= '0' && ch <= '9') {
        const numMatch = NUMBER_RE.exec(line.slice(pos));
        if (numMatch) {
          const end = pos + numMatch[0].length;
          pushToken('number', pos, end);
          pos = end;
          continue;
        }
      }

      // Uppercase identifier -> Type / Constructor / Typeclass / Module
      if (ch >= 'A' && ch <= 'Z') {
        const upperMatch = UPPER_IDENT_RE.exec(line.slice(pos));
        if (upperMatch) {
          const end = pos + upperMatch[0].length;
          pushToken('type', pos, end);
          pos = end;
          continue;
        }
      }

      // Lowercase identifier -> Keyword / Prelude fn / Defined fn / Plain var
      if ((ch >= 'a' && ch <= 'z') || ch === '_') {
        const lowerMatch = LOWER_IDENT_RE.exec(line.slice(pos));
        if (lowerMatch) {
          const word = lowerMatch[0];
          const end = pos + word.length;
          if (HASKELL_KEYWORDS.has(word)) {
            pushToken('keyword', pos, end);
          } else if (
            word !== '_' &&
            (PRELUDE_FUNCTIONS.has(word) ||
              definedNames.has(word) ||
              (isLineHead && isDefinitionTail(line.slice(end))))
          ) {
            pushToken('fn', pos, end);
          } else {
            pushToken('plain', pos, end);
          }
          pos = end;
          continue;
        }
      }

      // Operators
      if (SYMBOL_CHAR_RE.test(ch)) {
        const opMatch = OPERATOR_RE.exec(line.slice(pos));
        if (opMatch) {
          const end = pos + opMatch[0].length;
          pushToken('operator', pos, end);
          pos = end;
          continue;
        }
      }

      // Brackets, commas, semicolons, and any other punctuation
      pushToken('plain', pos, pos + 1);
      pos++;
    }

    result.push(tokens);
  }

  return result;
}

function isDefinitionTail(tail: string): boolean {
  const clean = stripTrailingLineComment(tail);
  return /^\s*::/.test(clean) || /(?:^|[^=!<>\/])=(?![=>])/.test(clean);
}

function renderTokenHtml(kind: HighlightTokenKind, text: string): string {
  const escaped = escapeHtml(text);
  if (kind === 'plain') {
    return escaped;
  }
  return `<span class="hl-${kind}">${escaped}</span>`;
}

interface ErrorInterval {
  start: number;
  end: number;
  title: string;
}

function resolveLineErrorIntervals(
  lineLength: number,
  tokens: HighlightToken[],
  diags: StudioDiagnostic[],
): ErrorInterval[] {
  if (lineLength === 0 || diags.length === 0) return [];

  const raw: ErrorInterval[] = [];
  for (const diag of diags) {
    const col0 = Math.max(0, (diag.column || 1) - 1);
    let start = Math.min(col0, lineLength - 1);
    let end: number;

    if (diag.endColumn && diag.endColumn > diag.column) {
      end = Math.min(lineLength, diag.endColumn - 1);
      if (end <= start) end = Math.min(lineLength, start + 1);
    } else {
      const hostTok = tokens.find((t) => start >= t.start && start < t.end);
      if (hostTok && hostTok.text.trim().length > 0) {
        end = Math.min(lineLength, Math.max(start + 1, hostTok.end));
      } else {
        end = Math.min(lineLength, start + 1);
      }
    }

    if (start >= lineLength) {
      start = lineLength - 1;
      end = lineLength;
    }

    const title = diag.suggestion
      ? `${diag.message}（建议：${diag.suggestion}）`
      : diag.message;
    raw.push({ start, end, title });
  }

  raw.sort((a, b) => a.start - b.start || b.end - a.end);

  const merged: ErrorInterval[] = [];
  for (const item of raw) {
    const prev = merged[merged.length - 1];
    if (prev && item.start < prev.end) {
      prev.end = Math.max(prev.end, item.end);
      if (!prev.title.includes(item.title)) {
        prev.title = `${prev.title} | ${item.title}`;
      }
    } else {
      merged.push({ ...item });
    }
  }

  return merged;
}

function renderLineWithErrors(
  tokens: HighlightToken[],
  intervals: ErrorInterval[],
): string {
  if (tokens.length === 0) return '';
  if (intervals.length === 0) {
    return tokens.map((t) => renderTokenHtml(t.kind, t.text)).join('');
  }

  // Collect all split boundary offsets from error intervals
  const cutPoints = new Set<number>();
  for (const iv of intervals) {
    cutPoints.add(iv.start);
    cutPoints.add(iv.end);
  }

  // Split tokens at error boundaries so tags nest cleanly without ever breaking spans
  const pieces: HighlightToken[] = [];
  for (const tok of tokens) {
    const splits = Array.from(cutPoints)
      .filter((p) => p > tok.start && p < tok.end)
      .sort((a, b) => a - b);

    if (splits.length === 0) {
      pieces.push(tok);
      continue;
    }

    let cursor = tok.start;
    for (const point of splits) {
      pieces.push({
        kind: tok.kind,
        text: tok.text.slice(cursor - tok.start, point - tok.start),
        start: cursor,
        end: point,
      });
      cursor = point;
    }
    pieces.push({
      kind: tok.kind,
      text: tok.text.slice(cursor - tok.start),
      start: cursor,
      end: tok.end,
    });
  }

  // Render pieces, grouping contiguous pieces belonging to the same diagnostic interval
  let html = '';
  let activeInterval: ErrorInterval | null = null;

  for (const piece of pieces) {
    const matching =
      intervals.find((iv) => piece.start >= iv.start && piece.end <= iv.end) ?? null;

    if (matching !== activeInterval) {
      if (activeInterval) {
        html += '</span>';
      }
      if (matching) {
        html += `<span class="hl-error-wave" title="${escapeAttr(matching.title)}">`;
      }
      activeInterval = matching;
    }

    html += renderTokenHtml(piece.kind, piece.text);
  }

  if (activeInterval) {
    html += '</span>';
  }

  return html;
}

/**
 * Highlight Haskell source code line-by-line, returning one HTML string per line
 * with any diagnostic column ranges wrapped in `<span class="hl-error-wave" title="...">`.
 * Preserves exact character widths and line counts for pixel-perfect editor overlay alignment.
 */
export function highlightHaskellLines(
  code: string,
  diagnostics?: StudioDiagnostic[],
): string[] {
  const tokenLines = tokenizeHaskellLines(code);
  const rawLines = code.split('\n');

  const diagMap = new Map<number, StudioDiagnostic[]>();
  if (diagnostics && diagnostics.length > 0) {
    for (const diag of diagnostics) {
      const list = diagMap.get(diag.line);
      if (list) {
        list.push(diag);
      } else {
        diagMap.set(diag.line, [diag]);
      }
    }
  }

  return tokenLines.map((tokens, index) => {
    const lineNum = index + 1;
    const lineDiags = diagMap.get(lineNum);
    if (!lineDiags || lineDiags.length === 0) {
      return tokens.map((t) => renderTokenHtml(t.kind, t.text)).join('');
    }
    const intervals = resolveLineErrorIntervals(rawLines[index].length, tokens, lineDiags);
    return renderLineWithErrors(tokens, intervals);
  });
}

export function highlightHaskell(
  code: string,
  diagnostics?: StudioDiagnostic[],
): string {
  return highlightHaskellLines(code, diagnostics).join('\n');
}

/**
 * Extract local definitions (functions, bindings, type signatures) from the current file
 * to enrich editor autocomplete suggestions.
 */
export function extractLocalDefinitions(code: string): CompletionItem[] {
  const lines = code.split('\n');
  const signatures = new Map<string, string>();
  const orderedNames: string[] = [];
  const seen = new Set<string>();

  const sigRe = /^\s*([a-z][a-zA-Z0-9_']*)\s*::\s*(.+)$/;
  const bindRe = /^\s*(?:(?:let|where)\s+)?([a-z][a-zA-Z0-9_']*)\b(.*)$/;

  for (const rawLine of lines) {
    const line = stripTrailingLineComment(rawLine).trimEnd();
    if (!line.trim()) continue;

    const sigMatch = sigRe.exec(line);
    if (sigMatch && !HASKELL_KEYWORDS.has(sigMatch[1])) {
      const name = sigMatch[1];
      signatures.set(name, sigMatch[2].trim());
      if (!seen.has(name)) {
        seen.add(name);
        orderedNames.push(name);
      }
      continue;
    }

    const bindMatch = bindRe.exec(line);
    if (bindMatch && !HASKELL_KEYWORDS.has(bindMatch[1])) {
      const name = bindMatch[1];
      const rest = bindMatch[2];
      if (/(?:^|[^=!<>\/])=(?![=>])/.test(rest)) {
        if (!seen.has(name)) {
          seen.add(name);
          orderedNames.push(name);
        }
      }
    }
  }

  return orderedNames.map((name) => ({
    label: name,
    kind: 'local',
    detail: signatures.get(name) ?? '当前文件定义',
    doc: signatures.has(name) ? '当前文件已声明函数 / 绑定' : '当前文件局部定义',
  }));
}
