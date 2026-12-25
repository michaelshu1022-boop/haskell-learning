export interface ParsedSourceParts {
  preambleLines: string[];
  expression: string;
  expressionLine: number;
}

const OP_SYM_RE = /[!#$%&*+./<=>?@\\^|\-~:]/;
const IDENT_CONT_RE = /[a-zA-Z0-9_']/;
const LAYOUT_KEYWORD_RE = /\b(?:do|let|case|of|where)\b/;

interface CleanedLine {
  lineNum: number;
  indent: number;
  text: string;
  trimmed: string;
}

/**
 * Strip a Haskell `--` line comment while respecting strings, char literals,
 * identifier primes (`foldl'`, `x'`), and 3+ dash / compound operators
 * (`---`, `-->`, `<--`, etc. are operators, NOT line comments).
 */
export function stripLineCommentSafe(line: string): string {
  let inStr = false;
  let inChar = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    const next = line[i + 1];

    if (inStr) {
      if (ch === '\\' && i + 1 < line.length) {
        i++;
        continue;
      }
      if (ch === '"') inStr = false;
      continue;
    }

    if (inChar) {
      if (ch === '\\' && i + 1 < line.length) {
        i++;
        continue;
      }
      if (ch === "'") inChar = false;
      continue;
    }

    if (ch === '"') {
      inStr = true;
      continue;
    }

    if (ch === "'") {
      const prev = i > 0 ? line[i - 1] : undefined;
      if (prev && IDENT_CONT_RE.test(prev)) {
        continue;
      }
      inChar = true;
      continue;
    }

    if (ch === '-' && next === '-') {
      const prev = i > 0 ? line[i - 1] : undefined;
      const after = line[i + 2];
      const isOperator =
        (prev !== undefined && OP_SYM_RE.test(prev)) ||
        (after !== undefined && OP_SYM_RE.test(after));
      if (isOperator) {
        // Consume the entire contiguous operator symbol run so `---` isn't re-checked at index 1.
        while (i + 1 < line.length && OP_SYM_RE.test(line[i + 1]!)) {
          i++;
        }
        continue;
      }
      return line.slice(0, i);
    }
  }

  return line;
}

/**
 * Detect whether a single trimmed line is a top-level Haskell definition / declaration.
 *
 * Unlike naive regex checks, this tracks delimiter depth and string/char state so that
 * expressions such as `map (\x -> let y = x + 1 in y * 2) [1,2,3]` or `let x = 1 in x + 2`
 * are recognized as expressions rather than definitions.
 */
export function isDefinitionLine(trimmed: string): boolean {
  if (!trimmed) return false;
  if (/^(?:module|import|data|type|newtype|class|instance|infix[lr]?)\b/.test(trimmed)) {
    return true;
  }
  if (/^[a-z_][a-zA-Z0-9_']*\s*::/.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('\\') || /^(?:let|case|if|then|else|do|in|of)\b/.test(trimmed)) {
    return false;
  }

  let depth = 0;
  let inStr = false;
  let inChar = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    const next = trimmed[i + 1];

    if (inStr) {
      if (ch === '\\' && i + 1 < trimmed.length) {
        i++;
        continue;
      }
      if (ch === '"') inStr = false;
      continue;
    }

    if (inChar) {
      if (ch === '\\' && i + 1 < trimmed.length) {
        i++;
        continue;
      }
      if (ch === "'") inChar = false;
      continue;
    }

    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "'") {
      const prev = i > 0 ? trimmed[i - 1] : undefined;
      if (!prev || !IDENT_CONT_RE.test(prev)) {
        inChar = true;
      }
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }

    if (depth !== 0) continue;

    // Expression-introducing constructs before `=` disqualify a line as a top-level definition.
    if (ch === '\\') return false;
    if ((ch === '-' && next === '>') || (ch === '<' && next === '-')) {
      const prev = i > 0 ? trimmed[i - 1] : undefined;
      const after = trimmed[i + 2];
      if (!(prev && OP_SYM_RE.test(prev)) && !(after && OP_SYM_RE.test(after))) {
        return false;
      }
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i + 1 < trimmed.length && IDENT_CONT_RE.test(trimmed[i + 1]!)) {
        i++;
      }
      const word = trimmed.slice(start, i + 1);
      if (word === 'let' || word === 'case' || word === 'if' || word === 'do' || word === 'in') {
        return false;
      }
      continue;
    }

    if (ch === '=') {
      const prev = i > 0 ? trimmed[i - 1] : undefined;
      const after = next;
      const isPartOfOp =
        (prev !== undefined && OP_SYM_RE.test(prev)) ||
        (after !== undefined && OP_SYM_RE.test(after));
      if (!isPartOfOp) {
        return trimmed.slice(0, i).trim().length > 0;
      }
    }
  }

  return false;
}

/** Remove block comments `{- ... -}` and `--` line comments while preserving strings & chars. */
function stripCommentsByLine(source: string): CleanedLine[] {
  const rawLines = source.split('\n');
  const result: CleanedLine[] = [];
  let blockDepth = 0;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx]!;
    let cleaned = '';
    let inStr = false;
    let inChar = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      const next = line[i + 1];

      if (blockDepth > 0) {
        if (ch === '{' && next === '-') {
          blockDepth++;
          i++;
        } else if (ch === '-' && next === '}') {
          blockDepth--;
          i++;
        }
        continue;
      }

      if (inStr) {
        cleaned += ch;
        if (ch === '\\' && i + 1 < line.length) {
          cleaned += line[i + 1]!;
          i++;
          continue;
        }
        if (ch === '"') inStr = false;
        continue;
      }

      if (inChar) {
        cleaned += ch;
        if (ch === '\\' && i + 1 < line.length) {
          cleaned += line[i + 1]!;
          i++;
          continue;
        }
        if (ch === "'") inChar = false;
        continue;
      }

      if (ch === '{' && next === '-') {
        blockDepth = 1;
        i++;
        continue;
      }

      if (ch === '-' && next === '-') {
        const prev = i > 0 ? line[i - 1] : undefined;
        const after = line[i + 2];
        const isOperator =
          (prev !== undefined && OP_SYM_RE.test(prev)) ||
          (after !== undefined && OP_SYM_RE.test(after));
        if (!isOperator) {
          break;
        }
        cleaned += ch;
        while (i + 1 < line.length && OP_SYM_RE.test(line[i + 1]!)) {
          i++;
          cleaned += line[i]!;
        }
        continue;
      }

      if (ch === '"') {
        inStr = true;
      } else if (ch === "'") {
        const prev = i > 0 ? line[i - 1] : undefined;
        if (!prev || !IDENT_CONT_RE.test(prev)) {
          inChar = true;
        }
      }

      cleaned += ch;
    }

    const trimmed = cleaned.trim();
    if (trimmed) {
      const indentMatch = cleaned.match(/^(\s*)/);
      result.push({
        lineNum: idx + 1,
        indent: indentMatch ? indentMatch[1]!.length : 0,
        text: cleaned.trimEnd(),
        trimmed,
      });
    }
  }

  return result;
}

/** Count net unclosed delimiters `(`, `[`, `{` on a cleaned line (ignoring strings/chars). */
function delimiterDelta(line: string): number {
  let delta = 0;
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inStr) {
      if (ch === '\\' && i + 1 < line.length) i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (inChar) {
      if (ch === '\\' && i + 1 < line.length) i++;
      else if (ch === "'") inChar = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "'") {
      const prev = i > 0 ? line[i - 1] : undefined;
      if (!prev || !IDENT_CONT_RE.test(prev)) inChar = true;
    } else if (ch === '(' || ch === '[' || ch === '{') delta++;
    else if (ch === ')' || ch === ']' || ch === '}') delta--;
  }
  return delta;
}

function isContinuationClause(trimmed: string): boolean {
  return /^(?:in|then|else|where)\b/.test(trimmed) || trimmed.startsWith('|');
}

function isDefinitionBlock(block: CleanedLine[]): boolean {
  const first = block[0]!;
  if (isDefinitionLine(first.trimmed)) return true;
  // Multi-line guarded definition where `=` appears on subsequent `| guard = ...` lines
  if (
    block.length > 1 &&
    !first.trimmed.startsWith('\\') &&
    !/^(?:let|case|if|then|else|do|in|of)\b/.test(first.trimmed)
  ) {
    for (let i = 1; i < block.length; i++) {
      const t = block[i]!.trimmed;
      if (t.startsWith('|') && isDefinitionLine(t)) return true;
      if (/^where\b/.test(t)) return true;
    }
  }
  return false;
}

function formatBlockExpression(block: CleanedLine[]): string {
  if (block.length === 1) return block[0]!.trimmed;
  const joined = block.map((l) => l.text).join('\n');
  if (LAYOUT_KEYWORD_RE.test(joined)) {
    return joined.trim();
  }
  return block.map((l) => l.trimmed).join(' ');
}

function extractMainExpression(block: CleanedLine[]): string {
  const firstRhs = block[0]!.trimmed.replace(/^main\s*=\s*/, '').trim();
  if (block.length === 1) return firstRhs;
  const rest = block.slice(1).map((l) => l.text);
  const combined = firstRhs ? [firstRhs, ...rest].join('\n') : rest.join('\n');
  if (LAYOUT_KEYWORD_RE.test(combined)) {
    return combined.trim();
  }
  return [firstRhs, ...block.slice(1).map((l) => l.trimmed)].filter(Boolean).join(' ');
}

/**
 * Split Haskell source into top-level definition preamble lines and the target expression
 * while preserving multi-line `main = do`, `let ... in`, `case ... of`, guards, and `where`.
 */
export function splitSourceParts(source: string): ParsedSourceParts {
  const codeLines = stripCommentsByLine(source);
  if (codeLines.length === 0) {
    return { preambleLines: [], expression: '', expressionLine: 1 };
  }

  // Group into logical top-level blocks using indentation, continuation keywords, and delimiters
  const blocks: CleanedLine[][] = [];
  let openDelims = 0;

  for (const line of codeLines) {
    const currentBlock = blocks[blocks.length - 1];
    if (!currentBlock) {
      blocks.push([line]);
      openDelims = Math.max(0, delimiterDelta(line.text));
      continue;
    }

    const blockIndent = currentBlock[0]!.indent;
    const attachesToCurrent =
      openDelims > 0 ||
      line.indent > blockIndent ||
      isContinuationClause(line.trimmed);

    if (attachesToCurrent) {
      currentBlock.push(line);
      openDelims = Math.max(0, openDelims + delimiterDelta(line.text));
    } else {
      blocks.push([line]);
      openDelims = Math.max(0, delimiterDelta(line.text));
    }
  }

  const lastBlock = blocks[blocks.length - 1]!;
  if (isDefinitionBlock(lastBlock)) {
    // Check if there is a `main = ...` binding block
    const mainIdx = blocks.findIndex((b) => /^main\s*=/.test(b[0]!.trimmed));
    if (mainIdx >= 0) {
      const mainBlock = blocks[mainIdx]!;
      const preambleLines = blocks
        .filter((_, idx) => idx !== mainIdx)
        .flatMap((b) => b.map((l) => l.text));
      return {
        preambleLines,
        expression: extractMainExpression(mainBlock),
        expressionLine: mainBlock[0]!.lineNum,
      };
    }
    return {
      preambleLines: blocks.flatMap((b) => b.map((l) => l.text)),
      expression: '',
      expressionLine: lastBlock[0]!.lineNum,
    };
  }

  const preambleLines = blocks.slice(0, -1).flatMap((b) => b.map((l) => l.text));
  return {
    preambleLines,
    expression: formatBlockExpression(lastBlock),
    expressionLine: lastBlock[0]!.lineNum,
  };
}
