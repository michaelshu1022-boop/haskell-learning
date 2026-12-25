#!/usr/bin/env node
/**
 * Local Sandboxed GHCi & Haskell Playground Bridge Server
 * Zero external npm dependencies (uses Node.js built-in http, child_process, fetch).
 *
 * Endpoints:
 *   GET  /api/ghci/health -> { ok, mode, ghcVersion?, localGhciAvailable }
 *   POST /api/ghci/eval   -> { ok, stdout, stderr, inferredType?, engine, ghcVersion?, elapsedMs }
 */

import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile, spawn } from 'node:child_process';

const HOST = process.env.GHCI_HOST || '127.0.0.1';
const PORT = Number(process.env.GHCI_PORT || 4177);

const MAX_CODE_BYTES = 8 * 1024;       // 8 KB max Haskell code payload
const MAX_BODY_BYTES = 24 * 1024;      // 24 KB max JSON request body
const MAX_OUTPUT_BYTES = 32 * 1024;    // 32 KB output cap
const MAX_CONCURRENT_GHCI = 3;         // Max concurrent local GHCi child processes
const LOCAL_TIMEOUT_MS = 5000;         // 5s soft/normal execution limit
const HARD_KILL_TIMEOUT_MS = 6000;     // 6s hard ceiling for local child process group
const PLAYGROUND_TIMEOUT_MS = 8000;    // 8s timeout for play.haskell.org

let activeLocalGhciCount = 0;

const PLAYGROUND_BASE = 'https://play.haskell.org';
const DEFAULT_PLAYGROUND_VERSION = '9.6.6';

const ALLOWED_COMMANDS = new Set(['eval', 'type', 'kind', 'info']);

const DEFAULT_ALLOWED_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:4177',
  'http://localhost:4177',
];

export const ALLOWED_ORIGINS = new Set([
  ...DEFAULT_ALLOWED_ORIGINS,
  ...(process.env.GHCI_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
]);

/** Patterns blocked in local GHCi mode for sandbox safety */
const DANGEROUS_PATTERNS = [
  { re: /(^|[\r\n])\s*:[a-zA-Z!{}?]/, reason: '禁止在代码中包含 GHCi 元命令（以 : 开头的指令行）' },
  { re: /\{-#\s*(OPTIONS|INCLUDE|LINE)/i, reason: '禁止使用 GHC 编译器 OPTIONS / INCLUDE / LINE 指令' },
  {
    re: /\{-#\s*LANGUAGE[\s\S]*?(TemplateHaskell|QuasiQuotes|Unsafe|Trustworthy|ForeignFunctionInterface|CApiFFI|CPP|MagicHash|InterruptibleFFI|GHCForeignImportPrim|UnliftedFFITypes)[\s\S]*?#-\}/i,
    reason: '禁止启用 TemplateHaskell、FFI、CPP 或绕过 Safe Haskell 的语言扩展',
  },
  { re: /\bforeign\s+import\b/i, reason: '禁止使用 foreign import 外部调用' },
  { re: /\bSystem\./, reason: '禁止导入或访问 System.* 模块（进程、文件系统、环境变量等）' },
  { re: /\bGHC\./, reason: '禁止直接访问底层 GHC.* 内部模块' },
  { re: /\bForeign(\.|\b)/, reason: '禁止使用 Foreign FFI 模块' },
  { re: /\bUnsafe\./, reason: '禁止导入 Unsafe.* 模块' },
  { re: /\bData\.ByteString\b/, reason: '禁止在本地沙盒访问 Data.ByteString（含文件 I/O）' },
  { re: /\bData\.Text(?:\.Lazy)?\.IO\b/, reason: '禁止在本地沙盒访问 Data.Text.IO（含文件 I/O）' },
  { re: /\bNetwork\./, reason: '禁止在本地沙盒发起网络请求' },
  { re: /\bControl\.Concurrent\b/, reason: '禁止在本地沙盒使用并发原语' },
  {
    re: /\b(unsafePerformIO|unsafeInterleaveIO|unsafeDupablePerformIO|unsafeFixIO|unsafeCoerce|inlinePerformIO|accursedUnutterablePerformIO)\b/,
    reason: '禁止调用 unsafe IO / unsafeCoerce 原语',
  },
  {
    re: /\b(readFile|writeFile|appendFile|openFile|openBinaryFile|openTempFile|withFile|withBinaryFile|hGetContents|hGetLine|hGetChar|hPutStr|hPutStrLn|hClose|hFlush|interact|getContents|getLine|getChar|readLn|removeFile|renameFile|createProcess|callCommand|callProcess|rawSystem|system|spawnProcess|readProcess|readCreateProcess)\b/,
    reason: '禁止文件读写、进程执行或阻塞标准输入 I/O 操作',
  },
];

const serverState = {
  localGhciAvailable: false,
  ghcVersion: null,
  mode: 'haskell-playground',
  playgroundVersion: DEFAULT_PLAYGROUND_VERSION,
  playgroundVersionFetchedAt: 0,
};

/** Validate Host header to prevent DNS rebinding */
export function isAllowedHostHeader(hostHeader, port = PORT, bindHost = HOST) {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  const h = hostHeader.trim().toLowerCase();
  const allowed = new Set([
    `127.0.0.1:${port}`,
    `localhost:${port}`,
    `[::1]:${port}`,
    `${String(bindHost).toLowerCase()}:${port}`,
    '127.0.0.1',
    'localhost',
    '[::1]',
    String(bindHost).toLowerCase(),
  ]);
  return allowed.has(h);
}

/** Probe whether `ghci` is installed on the host */
function detectLocalGhci() {
  return new Promise((resolve) => {
    execFile('ghci', ['--version'], { timeout: 2500 }, (err, stdout) => {
      if (err) {
        serverState.localGhciAvailable = false;
        serverState.ghcVersion = null;
        serverState.mode = 'haskell-playground';
        resolve(serverState);
        return;
      }
      const match = String(stdout).match(/version\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i);
      serverState.localGhciAvailable = true;
      serverState.ghcVersion = match ? match[1] : String(stdout).trim();
      serverState.mode = 'local-ghci';
      resolve(serverState);
    });
  });
}

/** Lazily fetch latest stable GHC version supported by play.haskell.org */
async function resolvePlaygroundVersion() {
  const now = Date.now();
  if (now - serverState.playgroundVersionFetchedAt < 10 * 60 * 1000 && serverState.playgroundVersion) {
    return serverState.playgroundVersion;
  }
  try {
    const res = await fetch(`${PLAYGROUND_BASE}/versions`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data)
        ? data.map((item) => (typeof item === 'string' ? item : item?.version || item?.id)).filter(Boolean)
        : [];
      const stable9 = list.filter((v) => /^9\.\d+\.\d+$/.test(v));
      if (stable9.length > 0) {
        serverState.playgroundVersion = stable9[stable9.length - 1];
      } else if (list.length > 0) {
        serverState.playgroundVersion = list[list.length - 1];
      }
      serverState.playgroundVersionFetchedAt = now;
    }
  } catch {
    // Keep fallback version when offline or timed out
  }
  return serverState.playgroundVersion || DEFAULT_PLAYGROUND_VERSION;
}

/** Check dangerous code patterns for local sandbox */
export function checkLocalSafety(code, command = 'eval', preamble = []) {
  if (!ALLOWED_COMMANDS.has(command)) {
    return `不允许的命令类型：${String(command)}`;
  }
  if ((command === 'kind' || command === 'info') && /[\r\n]/.test(code)) {
    return '查询命令（:k / :info）仅允许单行表达式或符号，禁止包含换行符';
  }
  if (Array.isArray(preamble)) {
    for (const p of preamble) {
      if (typeof p !== 'string') continue;
      for (const rule of DANGEROUS_PATTERNS) {
        if (rule.re.test(p)) {
          return rule.reason;
        }
      }
    }
  }
  if (command === 'type' && /[\r\n]/.test(code)) {
    // Allow multi-line `:t` only when preceding lines are declarations and final line is the query
    const nonEmpty = code.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const lastIdx = nonEmpty.length - 1;
    const prefix = nonEmpty.slice(0, lastIdx).join('\n');
    const last = (nonEmpty[lastIdx] || '').replace(/^\s*:(?:type|t)\s+/i, '');
    for (const part of [prefix, last]) {
      for (const rule of DANGEROUS_PATTERNS) {
        if (rule.re.test(part)) {
          return rule.reason;
        }
      }
    }
    return null;
  }
  for (const rule of DANGEROUS_PATTERNS) {
    if (rule.re.test(code)) {
      return rule.reason;
    }
  }
  return null;
}

/** Parse leading REPL command prefixes (:t, :type, :k, :kind, :i, :info) via strict allowlist */
export function normalizeCommandAndCode(rawCode, explicitCommand) {
  const trimmed = rawCode.trim();
  if (explicitCommand && explicitCommand !== 'eval') {
    if (!ALLOWED_COMMANDS.has(explicitCommand)) {
      return { command: 'eval', code: trimmed, invalidCommand: true };
    }
    const stripped = trimmed
      .replace(/^:(?:type|t|kind|k|info|i)\s+/i, '')
      .trim();
    return { command: explicitCommand, code: stripped };
  }
  const typeMatch = trimmed.match(/^:(?:type|t)\s+([\s\S]+)$/i);
  if (typeMatch) {
    return { command: 'type', code: typeMatch[1].trim() };
  }
  const kindMatch = trimmed.match(/^:(?:kind|k)\s+([\s\S]+)$/i);
  if (kindMatch) {
    return { command: 'kind', code: kindMatch[1].trim() };
  }
  const infoMatch = trimmed.match(/^:(?:info|i)\s+([\s\S]+)$/i);
  if (infoMatch) {
    return { command: 'info', code: infoMatch[1].trim() };
  }
  // Multi-line snippet whose final non-empty line is `:t <expr>` / `:type <expr>`
  if (/[\r\n]/.test(trimmed)) {
    const lines = trimmed.split(/\r?\n/);
    let lastNonEmpty = lines.length - 1;
    while (lastNonEmpty >= 0 && lines[lastNonEmpty].trim() === '') lastNonEmpty--;
    if (lastNonEmpty > 0) {
      const lastTypeMatch = lines[lastNonEmpty].trim().match(/^:(?:type|t)\s+(.+)$/i);
      if (lastTypeMatch) {
        const inlinePreamble = lines.slice(0, lastNonEmpty).join('\n').trim();
        return {
          command: 'type',
          code: lastTypeMatch[1].trim(),
          inlinePreamble: inlinePreamble ? [inlinePreamble] : [],
        };
      }
    }
  }
  return { command: 'eval', code: trimmed };
}

/** Kill child process group safely */
function killProcessGroup(child) {
  if (!child || !child.pid) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already exited
    }
  }
}

/** Detect whether a Haskell line is a pure declaration (data/type/newtype/binding) rather than an IO statement */
function isPureDeclarationLine(line) {
  const t = line.trim();
  if (/^(?:data|type|newtype)\s+[A-Z]/.test(t)) return true;
  if (/^let\s+/.test(t) && !/\bin\b/.test(t)) return true;
  // Function/value definition with a top-level '=' (excluding '==', '/=', '<=', '>=', '=>', '=<<', and 'main =')
  if (/^main\s*(=|::)/.test(t)) return false;
  let paren = 0;
  let brack = 0;
  let inStr = false;
  let inChar = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && (inStr || inChar)) {
      i++;
      continue;
    }
    if (ch === '"' && !inChar) {
      inStr = !inStr;
      continue;
    }
    if (ch === "'" && !inStr) {
      const prev = t[i - 1];
      if (!inChar && prev && /[a-zA-Z0-9_']/.test(prev)) continue;
      inChar = !inChar;
      continue;
    }
    if (inStr || inChar) continue;
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '[') brack++;
    else if (ch === ']') brack--;
    else if (paren === 0 && brack === 0 && ch === '=') {
      const prev = t[i - 1] || '';
      const next = t[i + 1] || '';
      if (!/[=!<>]/.test(prev) && !/[=><]/.test(next)) {
        return true;
      }
    }
  }
  return false;
}

/** Detect whether a line is a type signature (`f :: ...`) or guard/where continuation */
function isTypeSigOrContinuation(line) {
  if (/^\s+/.test(line)) return true;
  const t = line.trim();
  if (/^[a-z_][a-zA-Z0-9_']*\s*::/.test(t)) return true;
  if (/^(?:\||where\b)/.test(t)) return true;
  return false;
}

/** Partition declaration lines into safe GHCi `:{ ... :}` blocks (keeping multi-clause functions together) */
function formatDeclBlocks(declLines) {
  const blocks = [];
  let currentBlock = [];
  let currentKind = null; // 'typeDecl' | 'valDecl'

  const flush = () => {
    if (currentBlock.length > 0) {
      blocks.push(':{', ...currentBlock, ':}');
      currentBlock = [];
      currentKind = null;
    }
  };

  for (const raw of declLines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;
    const isIndented = /^\s+/.test(line);
    const isTypeDeclStart = !isIndented && /^(?:data|type|newtype|class|instance)\b/.test(trimmed);

    if (isTypeDeclStart) {
      flush();
      currentKind = 'typeDecl';
      currentBlock.push(line);
      continue;
    }

    if (currentKind === 'typeDecl' && isIndented) {
      currentBlock.push(line);
      continue;
    }

    if (currentKind === 'typeDecl') {
      flush();
    }

    currentKind = 'valDecl';
    // Strip top-level bare `let ` (without `in`) so bindings coexist cleanly inside `:{ ... :}`
    if (!isIndented && /^let\s+/.test(trimmed) && !/\bin\b/.test(trimmed)) {
      currentBlock.push(trimmed.replace(/^let\s+/, ''));
    } else {
      currentBlock.push(line);
    }
  }

  flush();
  return blocks;
}

/** Extract imports and declaration lines from preamble strings */
function splitPreambleLines(preamble) {
  const imports = [];
  const decls = [];
  if (!Array.isArray(preamble)) return { imports, decls };
  for (const entry of preamble) {
    if (typeof entry !== 'string' || !entry.trim()) continue;
    for (const line of entry.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || /^module\s+/.test(trimmed)) continue;
      if (/^import\s+/.test(trimmed)) {
        imports.push(trimmed);
      } else {
        decls.push(line.trimEnd());
      }
    }
  }
  return { imports, decls };
}

/** Build stdin script for local GHCi (forces pure Show-only evaluation in eval mode, wraps multi-clause decls in `:{ :}`) */
export function buildLocalGhciScript(command, code, preamble = []) {
  const preludeSetup = [
    ':set prompt ""',
    ':set prompt-cont ""',
    'import Data.List (foldl\')',
    'import Data.Maybe',
    'import Data.Either',
    'import Control.Monad',
  ];

  const { imports: preambleImports, decls: preambleDecls } = splitPreambleLines(preamble);

  if (command === 'type') {
    const rawLines = code.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const extraImports = [];
    const inlineDecls = [];
    let exprLine = '';
    if (rawLines.length > 1) {
      const last = rawLines[rawLines.length - 1].trim().replace(/^:(?:type|t)\s+/i, '').trim();
      for (const l of rawLines.slice(0, -1)) {
        if (/^\s*import\s+/.test(l)) extraImports.push(l.trim());
        else inlineDecls.push(l.trimEnd());
      }
      exprLine = last;
    } else {
      exprLine = code.replace(/[\r\n]+/g, ' ').replace(/^:(?:type|t)\s+/i, '').trim();
    }
    const declBlocks = formatDeclBlocks([...preambleDecls, ...inlineDecls]);
    return [...preludeSetup, ...preambleImports, ...extraImports, ...declBlocks, `:t ${exprLine}`, ':quit'].join('\n') + '\n';
  }
  if (command === 'kind') {
    const expr = code.replace(/[\r\n]+/g, ' ').trim();
    const declBlocks = formatDeclBlocks(preambleDecls);
    return [...preludeSetup, ...preambleImports, ...declBlocks, `:k ${expr}`, ':quit'].join('\n') + '\n';
  }
  if (command === 'info') {
    const expr = code.replace(/[\r\n]+/g, ' ').trim();
    const declBlocks = formatDeclBlocks(preambleDecls);
    return [...preludeSetup, ...preambleImports, ...declBlocks, `:info ${expr}`, ':quit'].join('\n') + '\n';
  }

  // Eval mode
  const rawLines = code.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const importLines = [...preambleImports];
  const bodyLines = [];
  for (const line of rawLines) {
    if (/^\s*import\s+/.test(line)) {
      importLines.push(line.trim());
    } else if (/^\s*module\s+/.test(line)) {
      continue;
    } else {
      bodyLines.push(line.trimEnd());
    }
  }

  const preambleBlocks = formatDeclBlocks(preambleDecls);

  const wrapPrint = (exprLines) => {
    const indented = exprLines.map((l) => `  ${l}`).join('\n');
    return [':{', 'print (', indented, '  )', ':}'];
  };

  if (bodyLines.length === 0) {
    return [...preludeSetup, ...importLines, ...preambleBlocks, ':quit'].join('\n') + '\n';
  }

  // Detect `main = ...` / `main :: IO ()` definitions (single-line or multi-line)
  const mainStartIdx = bodyLines.findIndex((l) => /^\s*main\s*(?:=|::)/.test(l));
  if (mainStartIdx !== -1) {
    const beforeMain = bodyLines.slice(0, mainStartIdx);
    const fromMain = bodyLines.slice(mainStartIdx);
    const declBlocks = formatDeclBlocks([...preambleDecls, ...beforeMain]);
    const mainBlock = [':{', ...fromMain, ':}'];
    return [...preludeSetup, ...importLines, ...declBlocks, ...mainBlock, 'main', ':quit'].join('\n') + '\n';
  }

  // Single-line bare `let x = ...` without `in`: evaluate RHS via print
  if (bodyLines.length === 1) {
    const single = bodyLines[0].trim();
    const bareLet = single.match(/^let\s+([a-z_][a-zA-Z0-9_']*)\s*=\s*([\s\S]+)$/);
    if (bareLet && !/\bin\b/.test(single)) {
      return [...preludeSetup, ...importLines, ...preambleBlocks, ...wrapPrint([bareLet[2]]), ':quit'].join('\n') + '\n';
    }
    return [...preludeSetup, ...importLines, ...preambleBlocks, ...wrapPrint([single]), ':quit'].join('\n') + '\n';
  }

  // Multi-line `let ... in ...` expression
  if (/^\s*let\b/.test(bodyLines[0]) && bodyLines.some((l) => /^\s*in\b/.test(l))) {
    return [...preludeSetup, ...importLines, ...preambleBlocks, ...wrapPrint(bodyLines), ':quit'].join('\n') + '\n';
  }

  // Multi-line pure declarations (including multi-clause functions, guards, where, type sigs) followed by a final pure expression
  const prefixLines = bodyLines.slice(0, -1);
  const lastLine = bodyLines[bodyLines.length - 1];
  const allPrefixAreDecls =
    prefixLines.length > 0 &&
    prefixLines.every((l) => isPureDeclarationLine(l) || isTypeSigOrContinuation(l));
  const lastIsPureExpr = !isPureDeclarationLine(lastLine) && !/^\s+/.test(lastLine) && !/^[a-z_][a-zA-Z0-9_']*\s*::/.test(lastLine.trim());

  if (allPrefixAreDecls && lastIsPureExpr) {
    const declBlocks = formatDeclBlocks([...preambleDecls, ...prefixLines]);
    return [...preludeSetup, ...importLines, ...declBlocks, ...wrapPrint([lastLine.trim()]), ':quit'].join('\n') + '\n';
  }

  // Fallback: treat entire snippet as a single expression under `print (...)` (rejects IO actions safely)
  return [...preludeSetup, ...importLines, ...preambleBlocks, ...wrapPrint(bodyLines), ':quit'].join('\n') + '\n';
}

/** Detect compiler or runtime errors in local GHCi stdout/stderr */
export function hasLocalGhciError(cleanStdout, cleanStderr) {
  return (
    /(?:^|\n)[^\n]*\berror:/m.test(cleanStderr) ||
    /(?:^|\n)\*\*\* Exception:/m.test(cleanStderr) ||
    /(?:^|\n)\*\*\* Exception:/m.test(cleanStdout) ||
    /(?:^|\n)Not in scope:/m.test(cleanStderr) ||
    /(?:^|\n)Variable not in scope:/m.test(cleanStderr) ||
    /(?:^|\n)Data constructor not in scope:/m.test(cleanStderr) ||
    /(?:^|\n)Parse error/im.test(cleanStderr)
  );
}

/** Execute Haskell code via local sandboxed GHCi */
function executeLocalGhci(command, code, preamble = []) {
  const start = Date.now();
  const safetyError = checkLocalSafety(code, command, preamble);
  if (safetyError) {
    return Promise.resolve({
      ok: false,
      stdout: '',
      stderr: `[沙盒安全拦截] ${safetyError}`,
      engine: 'local-ghci',
      ghcVersion: serverState.ghcVersion,
      elapsedMs: Date.now() - start,
    });
  }

  if (activeLocalGhciCount >= MAX_CONCURRENT_GHCI) {
    return Promise.resolve({
      ok: false,
      statusCode: 429,
      stdout: '',
      stderr: `本地 GHCi 并发任务已满（上限 ${MAX_CONCURRENT_GHCI} 个），请稍后再试。`,
      error: 'Too Many Requests',
      engine: 'local-ghci',
      ghcVersion: serverState.ghcVersion,
      elapsedMs: Date.now() - start,
    });
  }

  activeLocalGhciCount++;

  return new Promise((resolve) => {
    const child = spawn(
      'ghci',
      ['-XSafe', '-v0', '-ignore-dot-ghci', '-fno-ghci-history', '+RTS', '-M256m', '-RTS'],
      {
        detached: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
          HOME: '/tmp',
          LANG: 'C.UTF-8',
        },
      },
    );

    let stdoutBuf = '';
    let stderrBuf = '';
    let totalBytes = 0;
    let truncated = false;
    let timedOut = false;
    let finished = false;

    const finish = (exitCode) => {
      if (finished) return;
      finished = true;
      activeLocalGhciCount = Math.max(0, activeLocalGhciCount - 1);
      clearTimeout(softTimer);
      clearTimeout(hardTimer);

      const cleanStdout = stdoutBuf.trim();
      let cleanStderr = stderrBuf.trim();
      if (timedOut) {
        cleanStderr = `执行超时（限制 ${LOCAL_TIMEOUT_MS / 1000} 秒，已强制终止进程组）。提示：对无限列表请使用 take 截断。`;
      } else if (truncated) {
        cleanStderr = `${cleanStderr ? cleanStderr + '\n' : ''}[输出已截断：超过 32 KB 上限]`;
      }

      const hasError = hasLocalGhciError(cleanStdout, cleanStderr);
      const ok = !timedOut && !truncated && exitCode === 0 && !hasError;
      const exceptionInStdout = !cleanStderr && /(?:^|\n)\*\*\* Exception:/m.test(cleanStdout);
      const finalStdout = exceptionInStdout ? '' : cleanStdout;
      const finalStderr = exceptionInStdout ? cleanStdout : cleanStderr;
      const inferredType = command === 'type' && ok && finalStdout ? finalStdout : undefined;

      resolve({
        ok,
        stdout: finalStdout,
        stderr: finalStderr,
        inferredType,
        engine: 'local-ghci',
        ghcVersion: serverState.ghcVersion,
        elapsedMs: Date.now() - start,
      });
    };

    const softTimer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(child);
    }, LOCAL_TIMEOUT_MS);

    const hardTimer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(child);
      finish(124);
    }, HARD_KILL_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        truncated = true;
        killProcessGroup(child);
        return;
      }
      stdoutBuf += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        truncated = true;
        killProcessGroup(child);
        return;
      }
      stderrBuf += chunk.toString('utf8');
    });

    child.stdin.on('error', () => {
      // Ignore EPIPE when child exits before stdin finishes flushing
    });

    child.on('error', (err) => {
      stderrBuf += `无法启动本地 ghci：${err.message}`;
      finish(1);
    });

    child.on('close', (codeExit) => {
      finish(codeExit ?? 1);
    });

    const stdinPayload = buildLocalGhciScript(command, code, preamble);
    child.stdin.write(stdinPayload);
    child.stdin.end();
  });
}

/** Wrap code for https://play.haskell.org/submit */
export function wrapForPlayground(command, code, preamble = []) {
  const stdImports = [
    'import Data.List (foldl\')',
    'import Data.Maybe',
    'import Data.Either',
    'import Control.Monad',
    'import Data.Foldable (toList)',
  ].join('\n');

  const { imports: preambleImports, decls: preambleDecls } = splitPreambleLines(preamble);
  const preambleHeader = preambleImports.length > 0 ? `${stdImports}\n${preambleImports.join('\n')}` : stdImports;
  const preambleBody = preambleDecls.length > 0 ? `${preambleDecls.join('\n')}\n\n` : '';

  if (command === 'type') {
    const indentedExpr = code
      .trim()
      .split(/\r?\n/)
      .map((l) => `  ${l}`)
      .join('\n');
    return [
      '{-# LANGUAGE PartialTypeSignatures, NoMonomorphismRestriction #-}',
      preambleHeader,
      '',
      ...(preambleDecls.length > 0 ? [...preambleDecls, ''] : []),
      '_ghciTypeQuery :: _ => _',
      '_ghciTypeQuery = (',
      indentedExpr,
      '  )',
      '',
      'main :: IO ()',
      'main = pure ()',
    ].join('\n');
  }

  if (command === 'kind') {
    // Use GHC KindSignatures + PartialTypeSignatures + PolyKinds (without DataKinds to avoid `:k []` conflict)
    const target = code.trim().replace(/\r?\n/g, ' ');
    return [
      '{-# LANGUAGE KindSignatures, PartialTypeSignatures, PolyKinds #-}',
      'import Data.Proxy',
      preambleHeader,
      '',
      ...(preambleDecls.length > 0 ? [...preambleDecls, ''] : []),
      `_ghciKindQuery :: Proxy (${target} :: _)`,
      '_ghciKindQuery = Proxy',
      '',
      'main :: IO ()',
      'main = pure ()',
    ].join('\n');
  }

  // Eval mode
  const combinedCode = preambleBody ? `${preambleBody}${code}` : code;
  const hasModuleDecl = /^\s*module\s+/m.test(combinedCode);
  const hasMain = /(^|\n)\s*main\s*(=|::)/.test(combinedCode);
  const hasUserImport = /^\s*import\s+/m.test(combinedCode);

  if (hasMain) {
    if (hasModuleDecl || hasUserImport) {
      return combinedCode;
    }
    return `${preambleHeader}\n\n${combinedCode}`;
  }

  // Strip user imports to top if mixed with single/multi-line expressions
  const lines = combinedCode.split('\n');
  const importLines = [];
  const bodyLines = [];
  for (const line of lines) {
    if (/^\s*import\s+/.test(line)) {
      importLines.push(line);
    } else if (line.trim() !== '') {
      bodyLines.push(line);
    }
  }

  const header = importLines.length > 0 ? importLines.join('\n') : stdImports;

  if (bodyLines.length === 1) {
    const expr = bodyLines[0].trim();
    // If single line starts with `let x = ...` without `in`, print bound name
    const bareLet = expr.match(/^let\s+([a-z_][a-zA-Z0-9_']*)\s*=\s*([\s\S]+)$/);
    if (bareLet && !/\bin\b/.test(expr)) {
      return `${header}\n\nmain :: IO ()\nmain = print (\n  ${bareLet[2]}\n  )`;
    }
    return `${header}\n\nmain :: IO ()\nmain = print (\n  ${expr}\n  )`;
  }

  // Multi-line `let ... in ...` expression
  if (/^\s*let\b/.test(bodyLines[0]) && bodyLines.some((l) => /^\s*in\b/.test(l))) {
    const indented = bodyLines.map((l) => `  ${l}`).join('\n');
    return `${header}\n\nmain :: IO ()\nmain = print (\n${indented}\n  )`;
  }

  // Multi-line definitions + final expression
  const lastLine = bodyLines[bodyLines.length - 1];
  const isLastDefinition =
    /^\s*(data|type|newtype|class|instance)\b/.test(lastLine) ||
    /^\s*[a-z_][a-zA-Z0-9_']*(\s+[a-z_(\[][^=]*)*\s*=/.test(lastLine);
  if (isLastDefinition) {
    return `${header}\n\n${bodyLines.join('\n')}\n\nmain :: IO ()\nmain = putStrLn "定义已通过 GHC 类型检查（添加表达式或 main = print ... 以输出求值结果）"`;
  }

  const defs = bodyLines.slice(0, -1).join('\n');
  return `${header}\n\n${defs}\n\nmain :: IO ()\nmain = print (\n  ${lastLine.trim()}\n  )`;
}

/** Extract paired Unicode (‘...’) or ASCII (`...') quoted content preceding a GHC diagnostic boundary */
function extractQuotedDiagnostic(ghcOut, prefixSource) {
  const boundary = '(?=\\s*(?:\\r?\\n\\s*(?:Where:|To use|[•*]\\s+In\\s+the|In\\s+the)|$))';
  const uniRe = new RegExp(`${prefixSource}\\s*‘([\\s\\S]*?)’${boundary}`);
  const uniMatch = ghcOut.match(uniRe);
  if (uniMatch && uniMatch[1] !== undefined) {
    return uniMatch[1].replace(/\s*\r?\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  const asciiRe = new RegExp(`${prefixSource}\\s*\`([\\s\\S]*?)'${boundary}`);
  const asciiMatch = ghcOut.match(asciiRe);
  if (asciiMatch && asciiMatch[1] !== undefined) {
    return asciiMatch[1].replace(/\s*\r?\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  return null;
}

/** Extract GHC inferred type or kind from PartialTypeSignatures warning output */
export function extractTypeFromGhcOutput(ghcOut, originalExpr) {
  if (!ghcOut) return null;

  const constraints = extractQuotedDiagnostic(
    ghcOut,
    'Found extra-constraints wildcard\\s+standing for',
  );
  const bodyType = extractQuotedDiagnostic(
    ghcOut,
    'Found (?:type|kind) wildcard\\s+(?:‘_’|`_\')\\s+standing for',
  );

  if (!bodyType) return null;

  const normalizedConstraints = constraints ? constraints.replace(/\s+/g, ' ').trim() : '';
  const isEmptyConstraint =
    !normalizedConstraints ||
    /^\(?\s*\(\s*\)\s*(?:::\s*(?:GHC\.Types\.)?Constraint\s*)?\)?$/.test(normalizedConstraints);
  const hasRealConstraints = !isEmptyConstraint;

  if (hasRealConstraints) {
    return `${originalExpr} :: ${normalizedConstraints} => ${bodyType}`;
  }
  return `${originalExpr} :: ${bodyType}`;
}

/** Execute via official https://play.haskell.org/submit */
async function executeHaskellPlayground(command, code, preamble = []) {
  const start = Date.now();
  if (command === 'info') {
    return {
      ok: false,
      stdout: '',
      stderr: 'Haskell Playground API 仅支持编译运行与 :t / :k 类型提取，:info 请使用本地 GHCi 或切换至内置离线引擎查看权威定义。',
      engine: 'haskell-playground',
      elapsedMs: Date.now() - start,
    };
  }

  const version = await resolvePlaygroundVersion();
  const wrappedSource = wrapForPlayground(command, code, preamble);

  try {
    const response = await fetch(`${PLAYGROUND_BASE}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        code: wrappedSource,
        version,
        opt: 'O0',
        output: 'run',
      }),
      signal: AbortSignal.timeout(PLAYGROUND_TIMEOUT_MS),
    });

    if (response.status === 429) {
      return {
        ok: false,
        stdout: '',
        stderr: 'Haskell Playground 触发速率限制 (HTTP 429)，请稍后再试或切换至内置离线引擎。',
        engine: 'haskell-playground',
        ghcVersion: version,
        elapsedMs: Date.now() - start,
        networkError: true,
      };
    }

    const payload = await response.json().catch(() => ({}));
    if (payload.err) {
      return {
        ok: false,
        stdout: '',
        stderr: `Haskell Playground 返回错误：${payload.err}`,
        engine: 'haskell-playground',
        ghcVersion: version,
        elapsedMs: Date.now() - start,
      };
    }

    const ghcOut = String(payload.ghcout ?? payload.out ?? '').slice(0, MAX_OUTPUT_BYTES);
    const sout = String(payload.sout ?? '').slice(0, MAX_OUTPUT_BYTES).trim();
    const serr = String(payload.serr ?? '').slice(0, MAX_OUTPUT_BYTES).trim();
    const hasGhcError = /(?:^|\n)[^\n]*\berror:/m.test(ghcOut);
    const exitCode = typeof payload.ec === 'number' ? payload.ec : (hasGhcError ? 1 : 0);

    if (command === 'type' || command === 'kind') {
      if (exitCode === 0 && !hasGhcError) {
        const inferred = extractTypeFromGhcOutput(ghcOut, code.trim());
        if (inferred) {
          return {
            ok: true,
            stdout: inferred,
            stderr: '',
            inferredType: inferred,
            engine: 'haskell-playground',
            ghcVersion: version,
            elapsedMs: Date.now() - start,
          };
        }
      }
      return {
        ok: false,
        stdout: '',
        stderr: ghcOut.trim() || serr || '未能从 GHC 编译器诊断中提取类型。',
        engine: 'haskell-playground',
        ghcVersion: version,
        elapsedMs: Date.now() - start,
      };
    }

    const hasRuntimeErr =
      hasGhcError ||
      /(?:^|\n)\*\*\* Exception:/m.test(sout) ||
      /(?:^|\n)\*\*\* Exception:/m.test(serr);
    const combinedErr = [exitCode !== 0 || hasGhcError ? ghcOut.trim() : '', serr].filter(Boolean).join('\n');
    return {
      ok: exitCode === 0 && !hasRuntimeErr && !serr,
      stdout: sout,
      stderr: combinedErr,
      engine: 'haskell-playground',
      ghcVersion: version,
      elapsedMs: Date.now() - start,
    };
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      ok: false,
      stdout: '',
      stderr: isTimeout
        ? `连接 play.haskell.org 超时（>${PLAYGROUND_TIMEOUT_MS / 1000}s），请检查网络或切换内置离线引擎。`
        : `无法连接 play.haskell.org：${err?.message || String(err)}`,
      engine: 'haskell-playground',
      ghcVersion: version,
      elapsedMs: Date.now() - start,
      networkError: true,
    };
  }
}

/** Read request body with hard byte cap and strict JSON object validation */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.pause();
        fail(
          Object.assign(new Error('请求体过大（上限 24 KB）'), {
            statusCode: 413,
            destroyAfterFinish: true,
          }),
        );
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        settled = true;
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        fail(Object.assign(new Error('无效的 JSON 请求体'), { statusCode: 400 }));
        return;
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        fail(Object.assign(new Error('请求体必须是 JSON 对象（不允许 null、数组或原始值）'), { statusCode: 400 }));
        return;
      }
      settled = true;
      resolve(parsed);
    });

    req.on('error', (err) => fail(Object.assign(err, { statusCode: 400 })));
  });
}

function buildCorsHeaders(allowedOrigin) {
  const headers = {
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Ghci-Client';
  }
  return headers;
}

function sendJson(res, statusCode, data, allowedOrigin = null) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...buildCorsHeaders(allowedOrigin),
  });
  res.end(body);
}

export function createGhciServer() {
  return http.createServer(async (req, res) => {
    let allowedOrigin = null;
    try {
      // 1. Strict Host validation (prevents DNS rebinding)
      const listenPort = req.socket?.localPort || PORT;
      if (!isAllowedHostHeader(req.headers.host, listenPort)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden host', stderr: 'Forbidden host' }, null);
        return;
      }

      // 2. Strict Origin allowlist validation (never sends Access-Control-Allow-Origin: *)
      const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (rawOrigin) {
        if (!ALLOWED_ORIGINS.has(rawOrigin)) {
          sendJson(res, 403, { ok: false, error: 'Forbidden origin', stderr: 'Forbidden origin' }, null);
          return;
        }
        allowedOrigin = rawOrigin;
      }

      const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

      if (req.method === 'OPTIONS') {
        res.writeHead(204, buildCorsHeaders(allowedOrigin));
        res.end();
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ghci/health') {
        sendJson(
          res,
          200,
          {
            ok: true,
            mode: serverState.mode,
            ghcVersion: serverState.ghcVersion || serverState.playgroundVersion,
            localGhciAvailable: serverState.localGhciAvailable,
            playgroundUrl: `${PLAYGROUND_BASE}/submit`,
          },
          allowedOrigin,
        );
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ghci/eval') {
        // 3. Require application/json Content-Type to block simple cross-site POSTs
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (!contentType.includes('application/json')) {
          sendJson(
            res,
            415,
            {
              ok: false,
              stdout: '',
              stderr: 'Unsupported Media Type: Content-Type must be application/json',
              error: 'Unsupported Media Type',
              engine: serverState.mode,
              elapsedMs: 0,
            },
            allowedOrigin,
          );
          return;
        }

        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          if (err?.destroyAfterFinish) {
            res.on('finish', () => req.destroy());
          }
          sendJson(
            res,
            err.statusCode || 400,
            {
              ok: false,
              stdout: '',
              stderr: err.message,
              error: err.message,
              engine: serverState.mode,
              elapsedMs: 0,
            },
            allowedOrigin,
          );
          return;
        }

        const rawCode = typeof body.code === 'string' ? body.code : '';
        const bodyPreamble = Array.isArray(body.preamble)
          ? body.preamble.filter((item) => typeof item === 'string' && item.trim().length > 0)
          : [];
        if (!rawCode.trim()) {
          sendJson(
            res,
            400,
            {
              ok: false,
              stdout: '',
              stderr: '请输入有效的 Haskell 表达式或代码片段。',
              engine: serverState.mode,
              elapsedMs: 0,
            },
            allowedOrigin,
          );
          return;
        }

        const totalCodeBytes =
          Buffer.byteLength(rawCode, 'utf8') +
          bodyPreamble.reduce((acc, s) => acc + Buffer.byteLength(s, 'utf8'), 0);
        if (totalCodeBytes > MAX_CODE_BYTES) {
          sendJson(
            res,
            413,
            {
              ok: false,
              stdout: '',
              stderr: `代码长度超出安全上限（最大 ${MAX_CODE_BYTES / 1024} KB）。`,
              engine: serverState.mode,
              elapsedMs: 0,
            },
            allowedOrigin,
          );
          return;
        }

        const explicitCommand = typeof body.command === 'string' ? body.command : undefined;
        const normalized = normalizeCommandAndCode(rawCode, explicitCommand);
        if (normalized.invalidCommand) {
          sendJson(
            res,
            400,
            {
              ok: false,
              stdout: '',
              stderr: `无效的命令类型：${explicitCommand}`,
              engine: serverState.mode,
              elapsedMs: 0,
            },
            allowedOrigin,
          );
          return;
        }

        const { command, code, inlinePreamble = [] } = normalized;
        const combinedPreamble = [...bodyPreamble, ...inlinePreamble];
        const preferEngine = typeof body.preferEngine === 'string' ? body.preferEngine : 'auto';

        let result;
        if (preferEngine === 'local-ghci') {
          if (!serverState.localGhciAvailable) {
            result = {
              ok: false,
              stdout: '',
              stderr: '当前宿主机未检测到本地 ghci，请通过 GHCup 安装或切换至 Haskell Playground / 离线引擎。',
              engine: 'local-ghci',
              elapsedMs: 0,
            };
          } else {
            result = await executeLocalGhci(command, code, combinedPreamble);
          }
        } else if (preferEngine === 'haskell-playground') {
          result = await executeHaskellPlayground(command, code, combinedPreamble);
        } else if (serverState.localGhciAvailable) {
          result = await executeLocalGhci(command, code, combinedPreamble);
        } else {
          result = await executeHaskellPlayground(command, code, combinedPreamble);
        }

        const httpStatus = result && typeof result.statusCode === 'number' ? result.statusCode : 200;
        if (result && 'statusCode' in result) {
          const { statusCode: _omit, ...payload } = result;
          sendJson(res, httpStatus, payload, allowedOrigin);
        } else {
          sendJson(res, httpStatus, result, allowedOrigin);
        }
        return;
      }

      sendJson(res, 404, { ok: false, stderr: 'Not Found' }, allowedOrigin);
    } catch (err) {
      const statusCode =
        err && typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      if (!res.headersSent && !res.writableEnded) {
        sendJson(
          res,
          statusCode,
          {
            ok: false,
            stdout: '',
            stderr: err?.message || 'Internal Server Error',
            error: err?.message || 'Internal Server Error',
            engine: serverState.mode,
            elapsedMs: 0,
          },
          allowedOrigin,
        );
      }
    }
  });
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const server = createGhciServer();
  detectLocalGhci().then(() => {
    server.listen(PORT, HOST, () => {
      const modeLabel = serverState.localGhciAvailable
        ? `local-ghci (GHC ${serverState.ghcVersion})`
        : `haskell-playground (fallback GHC ${serverState.playgroundVersion})`;
      console.log(`[ghci-proxy] listening on http://${HOST}:${PORT} | mode=${modeLabel}`);
    });
  });
}
