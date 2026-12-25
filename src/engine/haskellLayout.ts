/**
 * Pure Haskell 2010 Comment Stripping & Indentation-Based Layout Desugaring
 *
 * Transforms off-side rule blocks (`do`, `let ... in`, `where`, `case ... of`,
 * and multi-line guards) into explicit brace/semicolon syntax consumable by
 * the offline Haskell parser and HM type inferencer.
 */

const OP_CHARS = new Set(Array.from('!#$%&*+./<=>?@\\^|-~:'));

type InnerTransform = (subSrc: string) => string;

function indentOf(line: string): number {
  let i = 0;
  while (i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
  return i;
}

function nextNonEmptyIndex(lines: string[], start: number): number {
  let j = start;
  while (j < lines.length && lines[j].trim() === '') j++;
  return j;
}

/** Check whether the end of a prefix string is outside string/char literals */
function isBalancedQuotes(text: string): boolean {
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && (inStr || inChar)) {
      i++;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = text[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
    }
  }
  return !inStr && !inChar;
}

/**
 * Strip Haskell line comments (`-- ...`) and nested block comments (`{- ... -}`).
 * Preserves strings, char literals (ignoring identifier primes like `f'`),
 * nested block comments, and dash operators (`-->`, `--->`, `!--`).
 */
export function stripHaskellComments(src: string): string {
  let out = '';
  let i = 0;
  let inStr = false;
  let inChar = false;

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (!inStr && !inChar && ch === '{' && next === '-') {
      let depth = 1;
      let sawNewline = false;
      i += 2;
      while (i < src.length && depth > 0) {
        if (src[i] === '{' && src[i + 1] === '-') {
          depth++;
          i += 2;
        } else if (src[i] === '-' && src[i + 1] === '}') {
          depth--;
          i += 2;
        } else {
          if (src[i] === '\n') sawNewline = true;
          i++;
        }
      }
      out += sawNewline ? '\n' : ' ';
      continue;
    }

    if (!inStr && !inChar && ch === '-' && next === '-') {
      const prev = i > 0 ? src[i - 1] : undefined;
      if (prev !== undefined && OP_CHARS.has(prev)) {
        while (i < src.length && OP_CHARS.has(src[i])) out += src[i++];
        continue;
      }
      let j = i;
      while (j < src.length && src[j] === '-') j++;
      const after = src[j];
      if (after === undefined || !OP_CHARS.has(after)) {
        i = j;
        while (i < src.length && src[i] !== '\n') i++;
        continue;
      }
      while (i < src.length && OP_CHARS.has(src[i])) out += src[i++];
      continue;
    }

    if (ch === '\\' && (inStr || inChar)) {
      out += ch + (next ?? '');
      i += 2;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      out += ch;
      i++;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = i > 0 ? src[i - 1] : undefined;
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) {
        out += ch;
        i++;
        continue;
      }
      inChar = !inChar;
      out += ch;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/** Collect all lines at indent >= baseIndent, optionally stopping when a predicate rejects a base-level line */
function collectIndentedBlock(
  lines: string[],
  startIdx: number,
  baseIndent: number,
  allowBaseLine?: (trimmed: string) => boolean,
): { blockLines: string[]; nextIdx: number } {
  const blockLines: string[] = [];
  let j = startIdx;
  while (j < lines.length) {
    const cur = lines[j];
    const trimmed = cur.trim();
    if (!trimmed) {
      j++;
      continue;
    }
    const ind = indentOf(cur);
    if (ind < baseIndent) break;
    if (ind === baseIndent && allowBaseLine && !allowBaseLine(trimmed)) break;
    blockLines.push(cur);
    j++;
  }
  return { blockLines, nextIdx: j };
}

/** Group indented block lines into logical items, applying optional nested layout desugaring */
function groupBlockItems(
  rawLines: string[],
  baseIndent: number,
  transformInner?: InnerTransform,
): string[] {
  const groups: string[][] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const indent = indentOf(line);
    if (indent === baseIndent && !(/^in\b/.test(trimmed) && groups.length > 0)) {
      groups.push([line]);
    } else if (groups.length > 0) {
      groups[groups.length - 1].push(line);
    } else {
      groups.push([line]);
    }
  }
  return groups.map((group) => {
    const joined = group.join('\n');
    const processed = transformInner && group.length > 1 ? transformInner(joined) : joined;
    return processed
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ');
  });
}

function desugarMultiLineGuardsImpl(src: string, transformInner?: InnerTransform): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (
      trimmed &&
      !trimmed.startsWith('|') &&
      !/^(?:data|type|newtype|import|module)\b/.test(trimmed) &&
      !trimmed.startsWith('{-#') &&
      !trimmed.startsWith('[')
    ) {
      const headerIndent = indentOf(line);
      const firstIdx = nextNonEmptyIndex(lines, i + 1);
      if (firstIdx < lines.length) {
        const guardIndent = indentOf(lines[firstIdx]);
        const headerHasGuard = /\s\|\s/.test(trimmed);
        if (
          lines[firstIdx].trim().startsWith('|') &&
          (guardIndent > headerIndent || (headerHasGuard && guardIndent >= headerIndent))
        ) {
          const { blockLines, nextIdx } = collectIndentedBlock(lines, firstIdx, guardIndent, (t) => t.startsWith('|'));
          const items = groupBlockItems(blockLines, guardIndent, transformInner);
          if (items.length > 0) {
            out.push(`${line.trimEnd()} ${items.join(' ')}`);
            i = nextIdx;
            continue;
          }
        }
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n');
}

function desugarIndentedDoImpl(src: string, transformInner?: InnerTransform): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const doMatch = line.match(/^(.*)\bdo\s*$/);
    if (doMatch && isBalancedQuotes(doMatch[1]) && i + 1 < lines.length) {
      const startIdx = nextNonEmptyIndex(lines, i + 1);
      if (startIdx < lines.length) {
        const baseIndent = indentOf(lines[startIdx]);
        if (baseIndent > indentOf(line)) {
          const { blockLines, nextIdx } = collectIndentedBlock(lines, startIdx, baseIndent);
          const stmts = groupBlockItems(blockLines, baseIndent, transformInner);
          if (stmts.length > 0) {
            out.push(`${doMatch[1]}do { ${stmts.join(' ; ')} }`);
            i = nextIdx;
            continue;
          }
        }
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n');
}

function desugarIndentedCaseImpl(src: string, transformInner?: InnerTransform): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const lineIndent = indentOf(line);
    const caseEnd = line.match(/^(.*\bcase\b[\s\S]*?\bof)\s*$/);
    const caseInline = !caseEnd ? line.match(/^(.*\bcase\b[\s\S]*?\bof)\s+([^{][\s\S]*->[\s\S]*)$/) : null;
    const match = caseEnd ?? caseInline;

    if (match && isBalancedQuotes(match[1]) && i + 1 < lines.length) {
      const startIdx = nextNonEmptyIndex(lines, i + 1);
      if (startIdx < lines.length) {
        const baseIndent = indentOf(lines[startIdx]);
        if (baseIndent > lineIndent && (caseEnd || lines[startIdx].includes('->'))) {
          const { blockLines, nextIdx } = collectIndentedBlock(lines, startIdx, baseIndent);
          const rest = groupBlockItems(blockLines, baseIndent, transformInner);
          const alts = caseInline ? [caseInline[2].trim(), ...rest] : rest;
          if (alts.length > 0) {
            out.push(`${match[1]} { ${alts.join(' ; ')} }`);
            i = nextIdx;
            continue;
          }
        }
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n');
}

function desugarIndentedWhereImpl(src: string, transformInner?: InnerTransform): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const lineIndent = indentOf(line);
    const whereEnd = line.match(/^(.*)\bwhere\s*$/);
    const whereInline = !whereEnd ? line.match(/^(.*)\bwhere\s+([^{][\s\S]*)$/) : null;
    const match = whereEnd ?? whereInline;

    if (match && isBalancedQuotes(match[1]) && i + 1 < lines.length) {
      const startIdx = nextNonEmptyIndex(lines, i + 1);
      if (startIdx < lines.length) {
        const baseIndent = indentOf(lines[startIdx]);
        const alone = Boolean(whereEnd && whereEnd[1].trim() === '');
        if (baseIndent > lineIndent || (alone && lineIndent > 0 && baseIndent === lineIndent)) {
          const { blockLines, nextIdx } = collectIndentedBlock(lines, startIdx, baseIndent);
          const rest = groupBlockItems(blockLines, baseIndent, transformInner);
          const bindings = whereInline ? [whereInline[2].trim(), ...rest] : rest;
          if (bindings.length > 0) {
            out.push(`${match[1]}where { ${bindings.join(' ; ')} }`);
            i = nextIdx;
            continue;
          }
        }
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n');
}

function desugarIndentedLetImpl(src: string, transformInner?: InnerTransform): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const lineIndent = indentOf(line);
    const letAlone = line.match(/^(.*)\blet\s*$/);
    const letInline = !letAlone ? line.match(/^(.*)\blet\s+([^{][\s\S]*)$/) : null;
    const match = letAlone ?? letInline;

    if (match && isBalancedQuotes(match[1]) && i + 1 < lines.length) {
      const letCount = (line.match(/\blet\b/g) || []).length;
      const inCount = (line.match(/\bin\b/g) || []).length;
      if (inCount < letCount) {
        const prefix = match[1];
        const letCol = prefix.length;
        const firstBinding = letInline ? letInline[2].trim() : null;
        const startIdx = nextNonEmptyIndex(lines, i + 1);

        if (startIdx < lines.length) {
          const collected: string[] = [];
          let bindIndent: number | null = null;
          let inLine: string | null = null;
          let nestedLetDepth = 0;
          let j = startIdx;

          while (j < lines.length) {
            const cur = lines[j];
            const trimmed = cur.trim();
            if (!trimmed) {
              j++;
              continue;
            }
            const indent = indentOf(cur);
            if (/^in\b/.test(trimmed) && nestedLetDepth === 0 && indent <= Math.max(lineIndent, letCol) + 4) {
              inLine = trimmed;
              j++;
              if (inLine === 'in') {
                const bodyStart = nextNonEmptyIndex(lines, j);
                if (bodyStart < lines.length && indentOf(lines[bodyStart]) > indent) {
                  const { blockLines, nextIdx } = collectIndentedBlock(lines, bodyStart, indentOf(lines[bodyStart]));
                  const bodyRaw = blockLines.join('\n');
                  const bodyProcessed = transformInner && blockLines.length > 1 ? transformInner(bodyRaw) : bodyRaw;
                  inLine = `in ${bodyProcessed.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')}`;
                  j = nextIdx;
                }
              }
              break;
            }
            if (indent <= lineIndent) break;
            if (bindIndent === null) bindIndent = indent;
            nestedLetDepth = Math.max(
              0,
              nestedLetDepth + (trimmed.match(/\blet\b/g)?.length ?? 0) - (trimmed.match(/\bin\b/g)?.length ?? 0),
            );
            collected.push(cur);
            j++;
          }

          const subBindings = bindIndent !== null ? groupBlockItems(collected, bindIndent, transformInner) : [];
          const allBindings = firstBinding ? [firstBinding, ...subBindings] : subBindings;

          if (inLine !== null && allBindings.length > 0) {
            out.push(`${prefix}let { ${allBindings.join(' ; ')} } ${inLine}`);
            i = j;
            continue;
          }
          if (letAlone && allBindings.length > 0) {
            out.push(`${prefix}let { ${allBindings.join(' ; ')} }`);
            i = j;
            continue;
          }
        }
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n');
}

export function desugarMultiLineGuards(src: string): string {
  return desugarMultiLineGuardsImpl(src);
}

export function desugarIndentedDo(src: string): string {
  return desugarIndentedDoImpl(src);
}

export function desugarIndentedCase(src: string): string {
  return desugarIndentedCaseImpl(src);
}

export function desugarIndentedWhere(src: string): string {
  return desugarIndentedWhereImpl(src);
}

export function desugarIndentedLet(src: string): string {
  return desugarIndentedLetImpl(src);
}

function desugarLayoutPasses(src: string): string {
  let cur = src;
  cur = desugarMultiLineGuardsImpl(cur, desugarLayoutPasses);
  cur = desugarIndentedCaseImpl(cur, desugarLayoutPasses);
  cur = desugarIndentedDoImpl(cur, desugarLayoutPasses);
  cur = desugarIndentedWhereImpl(cur, desugarLayoutPasses);
  cur = desugarIndentedLetImpl(cur, desugarLayoutPasses);
  return cur;
}

/** Orchestrate comment stripping + all 5 Haskell layout desugaring passes */
export function desugarHaskellLayout(src: string): string {
  const normalized = src.replace(/\r\n?/g, '\n');
  return desugarLayoutPasses(stripHaskellComments(normalized));
}
