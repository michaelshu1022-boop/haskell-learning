/**
 * Safe AST-based prose tokenizer for editorial textbook chapters.
 *
 * Produces structured blocks and inline runs without `v-html` (100% XSS-safe):
 * - Inline `` `code` ``
 * - Inline `**bold**` (including nested `` `code` `` and `$math$`)
 * - Inline `$...$` LaTeX math converted to crisp Unicode typography
 * - Structured bullet / ordered lists (`\n- ` and `\n1. `)
 * - Fenced code blocks embedded inside prose paragraphs
 */

export interface InlineRun {
  kind: 'text' | 'code' | 'bold' | 'math';
  text: string;
  children?: InlineRun[];
}

export type ProseBlock =
  | { type: 'paragraph'; runs: InlineRun[] }
  | { type: 'list'; ordered: boolean; items: InlineRun[][] }
  | { type: 'code'; language: string; code: string };

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  k: 'ᵏ',
  m: 'ᵐ',
  x: 'ˣ',
  y: 'ʸ',
  a: 'ᵃ',
  b: 'ᵇ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  x: 'ₓ',
};

function mapScript(raw: string, table: Record<string, string>, fallbackPrefix: string): string {
  let out = '';
  for (const ch of raw) {
    const mapped = table[ch];
    if (!mapped) return `${fallbackPrefix}${raw}`;
    out += mapped;
  }
  return out;
}

/** Convert simple inline LaTeX math expressions to clean Unicode typography. */
export function formatLatexMath(expr: string): string {
  let s = expr.trim();

  // Common blackboard bold sets
  s = s
    .replace(/\\mathbb\{N\}/g, 'ℕ')
    .replace(/\\mathbb\{Z\}/g, 'ℤ')
    .replace(/\\mathbb\{Q\}/g, 'ℚ')
    .replace(/\\mathbb\{R\}/g, 'ℝ')
    .replace(/\\mathbb\{C\}/g, 'ℂ');

  // Common symbols & relations
  s = s
    .replace(/\\leq\b|\\le\b/g, '≤')
    .replace(/\\geq\b|\\ge\b/g, '≥')
    .replace(/\\neq\b|\\ne\b/g, '≠')
    .replace(/\\notin\b/g, '∉')
    .replace(/\\in\b/g, '∈')
    .replace(/\\subseteq\b/g, '⊆')
    .replace(/\\subset\b/g, '⊂')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\times\b/g, '×')
    .replace(/\\mid\b/g, '|')
    .replace(/\\pm\b/g, '±')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\Rightarrow\b/g, '⇒')
    .replace(/\\rightarrow\b|\\to\b/g, '→')
    .replace(/\\leftrightarrow\b/g, '↔')
    .replace(/\\lambda\b/g, 'λ')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\Theta\b/g, 'Θ')
    .replace(/\\Omega\b/g, 'Ω')
    .replace(/\\Sigma\b/g, 'Σ')
    .replace(/\\(log|ln|sin|cos|tan|max|min|mod)\b/g, '$1')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\[;,:\s]|\\quad\b/g, ' ');

  // Braced superscripts/subscripts: ^{63}, _{n-1}
  s = s.replace(/\^\{([^}]+)\}/g, (_, g: string) => mapScript(g.trim(), SUPERSCRIPT_MAP, '^'));
  s = s.replace(/_\{([^}]+)\}/g, (_, g: string) => mapScript(g.trim(), SUBSCRIPT_MAP, '_'));

  // Single-character superscripts/subscripts: ^2, ^n, _0
  s = s.replace(/\^([0-9a-zA-Z])/g, (_, g: string) => mapScript(g, SUPERSCRIPT_MAP, '^'));
  s = s.replace(/_([0-9a-zA-Z])/g, (_, g: string) => mapScript(g, SUBSCRIPT_MAP, '_'));

  // Typographic minus sign (preserve clean spacing around binary/unary minus)
  s = s.replace(/-/g, '−');

  // Normalize whitespace
  s = s.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
  return s;
}

/** Check if a `$...$` slice looks like genuine LaTeX math rather than Haskell's `$` operator. */
function isPlausibleMath(inner: string): boolean {
  if (!inner || inner.length > 80) return false;
  if (/^\s|\s$/.test(inner)) return false;
  if (/^[)>]/.test(inner)) return false;
  if (/[\u4e00-\u9fff，。；：（）「」《》]/.test(inner)) return false;
  return /^[a-zA-Z0-9\\{}\[\]()^_+\-*/=<>.,;:| ]+$/.test(inner);
}

/** Tokenize inline prose text into safe text, code, bold, and math runs. */
export function parseInlineRuns(text: string, allowBold = true): InlineRun[] {
  const runs: InlineRun[] = [];
  let buf = '';
  let i = 0;

  const flushBuf = () => {
    if (buf) {
      runs.push({ kind: 'text', text: buf });
      buf = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 1. Inline code: `...`
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flushBuf();
        runs.push({ kind: 'code', text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2. Bold: **...** (may wrap `code` or $math$)
    if (allowBold && ch === '*' && text[i + 1] === '*') {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        const inner = text.slice(i + 2, end);
        flushBuf();
        runs.push({
          kind: 'bold',
          text: inner,
          children: parseInlineRuns(inner, false),
        });
        i = end + 2;
        continue;
      }
    }

    // 3. Inline LaTeX math: $...$
    if (ch === '$') {
      const end = text.indexOf('$', i + 1);
      if (end > i + 1) {
        const inner = text.slice(i + 1, end);
        if (isPlausibleMath(inner)) {
          flushBuf();
          runs.push({ kind: 'math', text: formatLatexMath(inner) });
          i = end + 1;
          continue;
        }
      }
    }

    buf += ch;
    i += 1;
  }

  flushBuf();
  return runs.length > 0 ? runs : [{ kind: 'text', text }];
}

const BULLET_LINE_RE = /^[ \t]*-\s+(.*)$/;
const ORDERED_LINE_RE = /^[ \t]*\d+\.\s+(.*)$/;
const FENCE_OPEN_RE = /^[ \t]*```([a-zA-Z0-9_-]*)\s*$/;
const FENCE_CLOSE_RE = /^[ \t]*```\s*$/;

/**
 * Parse a narrative paragraph string into structured blocks:
 * - regular paragraphs
 * - bullet / ordered lists (when containing `\n- ` or `\n1. `)
 * - embedded fenced code blocks (` ```haskell ... ``` `)
 */
export function parseProseBlocks(paragraph: string): ProseBlock[] {
  if (!paragraph.includes('\n') && !BULLET_LINE_RE.test(paragraph)) {
    return [{ type: 'paragraph', runs: parseInlineRuns(paragraph) }];
  }

  const lines = paragraph.split('\n');
  const blocks: ProseBlock[] = [];
  let paraLines: string[] = [];
  let listItems: InlineRun[][] | null = null;
  let listOrdered = false;

  const flushParagraph = () => {
    if (paraLines.length > 0) {
      const joined = paraLines.join(' ').trim();
      if (joined) {
        blocks.push({ type: 'paragraph', runs: parseInlineRuns(joined) });
      }
      paraLines = [];
    }
  };

  const flushList = () => {
    if (listItems && listItems.length > 0) {
      blocks.push({ type: 'list', ordered: listOrdered, items: listItems });
    }
    listItems = null;
  };

  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx] ?? '';

    const fenceOpen = FENCE_OPEN_RE.exec(line);
    if (fenceOpen) {
      flushParagraph();
      flushList();
      const lang = fenceOpen[1] || 'haskell';
      const codeLines: string[] = [];
      idx += 1;
      while (idx < lines.length && !FENCE_CLOSE_RE.test(lines[idx] ?? '')) {
        codeLines.push(lines[idx] ?? '');
        idx += 1;
      }
      blocks.push({ type: 'code', language: lang, code: codeLines.join('\n') });
      idx += 1;
      continue;
    }

    const bulletMatch = BULLET_LINE_RE.exec(line);
    if (bulletMatch) {
      flushParagraph();
      if (listItems && listOrdered) {
        flushList();
      }
      if (!listItems) {
        listItems = [];
        listOrdered = false;
      }
      listItems.push(parseInlineRuns(bulletMatch[1] ?? ''));
      idx += 1;
      continue;
    }

    const orderedMatch = ORDERED_LINE_RE.exec(line);
    if (orderedMatch) {
      flushParagraph();
      if (listItems && !listOrdered) {
        flushList();
      }
      if (!listItems) {
        listItems = [];
        listOrdered = true;
      }
      listItems.push(parseInlineRuns(orderedMatch[1] ?? ''));
      idx += 1;
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      idx += 1;
      continue;
    }

    flushList();
    paraLines.push(line.trim());
    idx += 1;
  }

  flushParagraph();
  flushList();

  return blocks.length > 0
    ? blocks
    : [{ type: 'paragraph', runs: parseInlineRuns(paragraph) }];
}
