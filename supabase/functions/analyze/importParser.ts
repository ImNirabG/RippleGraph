import path from 'node:path';
import type { SourceLanguage } from './types.ts';

export interface TsConfigPathMapping {
  baseUrl?: string;
  paths: Record<string, string[]>;
}

const JS_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;
const INDEX_CANDIDATES = [
  '/index.ts',
  '/index.tsx',
  '/index.js',
  '/index.jsx',
  '/index.mjs',
  '/index.cjs',
] as const;

const TS_SWAP_MAP: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.js', '.jsx'],
  '.jsx': ['.tsx', '.ts', '.jsx', '.js'],
  '.mjs': ['.mts', '.ts', '.mjs'],
  '.cjs': ['.cts', '.ts', '.cjs'],
};

export function getSourceLanguage(filePath: string): SourceLanguage | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts') && !lower.endsWith('.d.ts')) return 'ts';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.js')) return 'js';
  if (lower.endsWith('.mjs')) return 'mjs';
  if (lower.endsWith('.cjs')) return 'cjs';
  if (lower.endsWith('.py')) return 'py';
  return null;
}

function normalizePosixPath(input: string): string {
  const normalized = path.posix.normalize(input).replace(/^\/+/, '');
  return normalized.startsWith('./') ? normalized.slice(2) : normalized;
}

/**
 * Strips JSONC comments and trailing commas so tsconfig.json parses cleanly.
 */
export function parseTsConfigPaths(rawJson: string): TsConfigPathMapping {
  try {
    let cleaned = '';
    let inString = false;
    let escaped = false;
    let i = 0;

    while (i < rawJson.length) {
      const ch = rawJson[i];
      const next = rawJson[i + 1];

      if (inString) {
        cleaned += ch;
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        i++;
        continue;
      }

      if (ch === '"') {
        inString = true;
        cleaned += ch;
        i++;
        continue;
      }

      if (ch === '/' && next === '/') {
        while (i < rawJson.length && rawJson[i] !== '\n') i++;
        continue;
      }

      if (ch === '/' && next === '*') {
        i += 2;
        while (i < rawJson.length && !(rawJson[i] === '*' && rawJson[i + 1] === '/')) {
          i++;
        }
        i += 2;
        continue;
      }

      cleaned += ch;
      i++;
    }

    // Remove trailing commas before } or ]
    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');

    const parsed = JSON.parse(cleaned) as {
      compilerOptions?: {
        baseUrl?: string;
        paths?: Record<string, string[]>;
      };
    };

    const baseUrl =
      typeof parsed.compilerOptions?.baseUrl === 'string'
        ? parsed.compilerOptions.baseUrl
        : undefined;
    const paths: Record<string, string[]> = {};

    if (parsed.compilerOptions?.paths && typeof parsed.compilerOptions.paths === 'object') {
      for (const [alias, targets] of Object.entries(parsed.compilerOptions.paths)) {
        if (Array.isArray(targets)) {
          paths[alias] = targets.filter((t): t is string => typeof t === 'string');
        }
      }
    }

    return { baseUrl, paths };
  } catch {
    return { paths: {} };
  }
}

interface JsToken {
  type: 'ident' | 'string' | 'punct';
  value: string;
}

const REGEX_PREV_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'new',
  'yield',
  'await',
  'else',
  'do',
]);

const REGEX_PREV_PUNCTS = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '=',
  '!',
  '&',
  '|',
  '?',
  '+',
  '-',
  '*',
  '%',
  '^',
  '~',
  '<',
  '>',
]);

function canPrecedeRegex(prev: JsToken | undefined): boolean {
  if (!prev) return true;
  if (prev.type === 'ident') return REGEX_PREV_KEYWORDS.has(prev.value);
  if (prev.type === 'punct') return REGEX_PREV_PUNCTS.has(prev.value);
  return false;
}

/**
 * Deterministic lexer for JS/TS that strips comments and isolates string/template literals
 * so commented-out or embedded-string imports are never falsely extracted.
 */
function tokenizeJsTs(source: string): JsToken[] {
  const tokens: JsToken[] = [];
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Regex literal heuristic
    if (ch === '/' && canPrecedeRegex(tokens[tokens.length - 1])) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < len && source[j] !== '\n') {
        if (source[j] === '\\') {
          j += 2;
          continue;
        }
        if (source[j] === '[') {
          inClass = true;
        } else if (source[j] === ']') {
          inClass = false;
        } else if (source[j] === '/' && !inClass) {
          closed = true;
          j++;
          while (j < len && /[a-z]/i.test(source[j])) j++;
          break;
        }
        j++;
      }
      if (closed) {
        tokens.push({ type: 'punct', value: '/regex/' });
        i = j;
        continue;
      }
    }

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let value = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          value += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === '\n') break;
        value += source[i];
        i++;
      }
      if (i < len && source[i] === quote) i++;
      tokens.push({ type: 'string', value });
      continue;
    }

    // Template literal
    if (ch === '`') {
      i++;
      let value = '';
      let hasExpr = false;
      let braceDepth = 0;

      while (i < len) {
        if (source[i] === '\\' && i + 1 < len) {
          if (!hasExpr) value += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === '$' && source[i + 1] === '{') {
          hasExpr = true;
          braceDepth = 1;
          i += 2;
          while (i < len && braceDepth > 0) {
            if (source[i] === '{') braceDepth++;
            else if (source[i] === '}') braceDepth--;
            else if (source[i] === "'" || source[i] === '"') {
              const q = source[i++];
              while (i < len && source[i] !== q) {
                if (source[i] === '\\') i++;
                i++;
              }
            }
            i++;
          }
          continue;
        }
        if (source[i] === '`') {
          i++;
          break;
        }
        if (!hasExpr) value += source[i];
        i++;
      }

      tokens.push(hasExpr ? { type: 'punct', value: '`tpl`' } : { type: 'string', value });
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      let end = i + 1;
      while (end < len && /[a-zA-Z0-9_$]/.test(source[end])) end++;
      tokens.push({ type: 'ident', value: source.slice(i, end) });
      i = end;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < len && /[0-9a-fA-FxXoObB._eEn]/.test(source[end])) end++;
      tokens.push({ type: 'punct', value: 'num' });
      i = end;
      continue;
    }

    // Punctuation
    tokens.push({ type: 'punct', value: ch });
    i++;
  }

  return tokens;
}

/**
 * Extracts raw module specifiers from JS/TS source code.
 */
export function extractJsTsSpecifiers(source: string): string[] {
  const tokens = tokenizeJsTs(source);
  const specifiers: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = tokens[i - 1];
    const isPropertyAccess = prev?.type === 'punct' && prev.value === '.';

    if (tok.type !== 'ident' || isPropertyAccess) continue;

    // 1. require('...')
    if (tok.value === 'require') {
      const t1 = tokens[i + 1];
      const t2 = tokens[i + 2];
      const t3 = tokens[i + 3];
      if (
        t1?.type === 'punct' &&
        t1.value === '(' &&
        t2?.type === 'string' &&
        t3?.type === 'punct' &&
        t3.value === ')'
      ) {
        if (t2.value) specifiers.push(t2.value);
        i += 3;
      }
      continue;
    }

    // 2. import ...
    if (tok.value === 'import') {
      const next = tokens[i + 1];
      if (!next) continue;

      // Dynamic import('...')
      if (next.type === 'punct' && next.value === '(') {
        const arg = tokens[i + 2];
        const close = tokens[i + 3];
        if (arg?.type === 'string' && close?.type === 'punct' && close.value === ')') {
          if (arg.value) specifiers.push(arg.value);
          i += 3;
        }
        continue;
      }

      // import.meta -> skip
      if (next.type === 'punct' && next.value === '.') continue;

      // Side-effect import './polyfill'
      if (next.type === 'string') {
        if (next.value) specifiers.push(next.value);
        i += 1;
        continue;
      }

      // Static import ... from '...'
      // Allow: import [type] <clause> from '<specifier>'
      // Stop if we hit `;` or `=` (e.g., `import x = require(...)` handled by require) or another top-level keyword.
      let braceDepth = 0;
      for (let j = i + 1; j < tokens.length && j < i + 200; j++) {
        const cur = tokens[j];
        if (cur.type === 'punct') {
          if (cur.value === '{') braceDepth++;
          else if (cur.value === '}') braceDepth = Math.max(0, braceDepth - 1);
          else if (cur.value === ';' && braceDepth === 0) break;
          else if (cur.value === '=' && braceDepth === 0) break;
        }
        if (
          braceDepth === 0 &&
          cur.type === 'ident' &&
          cur.value === 'from' &&
          tokens[j + 1]?.type === 'string'
        ) {
          const spec = tokens[j + 1].value;
          if (spec) specifiers.push(spec);
          i = j + 1;
          break;
        }
      }
      continue;
    }

    // 3. export * [as ns] from '...'  OR  export [type] { ... } from '...'
    if (tok.value === 'export') {
      let j = i + 1;
      if (tokens[j]?.type === 'ident' && tokens[j].value === 'type') {
        j++;
      }

      const startTok = tokens[j];
      if (!startTok) continue;

      if (startTok.type === 'punct' && startTok.value === '*') {
        j++;
        if (tokens[j]?.type === 'ident' && tokens[j].value === 'as') {
          j += 2; // skip `as <ident>`
        }
        if (
          tokens[j]?.type === 'ident' &&
          tokens[j].value === 'from' &&
          tokens[j + 1]?.type === 'string'
        ) {
          const spec = tokens[j + 1].value;
          if (spec) specifiers.push(spec);
          i = j + 1;
        }
        continue;
      }

      if (startTok.type === 'punct' && startTok.value === '{') {
        let braceDepth = 1;
        j++;
        while (j < tokens.length && braceDepth > 0 && j < i + 250) {
          if (tokens[j].type === 'punct' && tokens[j].value === '{') braceDepth++;
          else if (tokens[j].type === 'punct' && tokens[j].value === '}') braceDepth--;
          j++;
        }
        if (
          braceDepth === 0 &&
          tokens[j]?.type === 'ident' &&
          tokens[j].value === 'from' &&
          tokens[j + 1]?.type === 'string'
        ) {
          const spec = tokens[j + 1].value;
          if (spec) specifiers.push(spec);
          i = j + 1;
        }
      }
    }
  }

  return specifiers;
}

export interface PythonImportRef {
  kind: 'import' | 'from';
  level: number; // number of leading dots for relative imports
  module: string; // dotted module path (may be empty for `from . import foo`)
  names: string[]; // imported symbols/submodules
}

/**
 * Strips Python comments and string literals (including triple-quoted docstrings)
 * while preserving line breaks so import statements parse deterministically.
 */
function stripPythonStringsAndComments(source: string): string {
  let out = '';
  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];

    // Comment to end of line
    if (ch === '#') {
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Triple-quoted strings
    if (
      (ch === '"' && source[i + 1] === '"' && source[i + 2] === '"') ||
      (ch === "'" && source[i + 1] === "'" && source[i + 2] === "'")
    ) {
      const quote = ch;
      i += 3;
      while (i < len) {
        if (source[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (source[i] === quote && source[i + 1] === quote && source[i + 2] === quote) {
          i += 3;
          break;
        }
        if (source[i] === '\n') out += '\n';
        i++;
      }
      out += ' ';
      continue;
    }

    // Single/double quoted strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < len && source[i] !== quote && source[i] !== '\n') {
        if (source[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        i++;
      }
      if (i < len && source[i] === quote) i++;
      out += ' ';
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Extracts structured Python import references from source code.
 */
export function extractPythonImports(source: string): PythonImportRef[] {
  const cleaned = stripPythonStringsAndComments(source);

  // Join backslash line continuations and parenthesized import clauses into logical statements
  const rawLines = cleaned.split('\n');
  const statements: string[] = [];
  let buffer = '';
  let parenDepth = 0;

  for (const rawLine of rawLines) {
    const trimmedRight = rawLine.trimEnd();
    if (!buffer) {
      buffer = trimmedRight;
    } else {
      buffer += ' ' + trimmedRight.trim();
    }

    for (const ch of trimmedRight) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    }

    if (trimmedRight.endsWith('\\')) {
      buffer = buffer.slice(0, -1) + ' ';
      continue;
    }

    if (parenDepth === 0) {
      const parts = buffer.split(';');
      for (const part of parts) {
        const stmt = part.trim();
        if (stmt) statements.push(stmt);
      }
      buffer = '';
    }
  }
  if (buffer.trim()) {
    statements.push(buffer.trim());
  }

  const refs: PythonImportRef[] = [];

  for (const stmt of statements) {
    // `from ... import ...`
    const fromMatch = stmt.match(/^from\s+(\.*)([a-zA-Z0-9_.]*)\s+import\s+(.+)$/);
    if (fromMatch) {
      const dots = fromMatch[1] ?? '';
      const mod = fromMatch[2] ?? '';
      const clause = fromMatch[3].replace(/[()]/g, '').trim();
      const names = clause
        .split(',')
        .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
        .filter((name) => name && name !== '*');

      refs.push({
        kind: 'from',
        level: dots.length,
        module: mod,
        names,
      });
      continue;
    }

    // `import a.b, c.d as e`
    const importMatch = stmt.match(/^import\s+(.+)$/);
    if (importMatch) {
      const modules = importMatch[1]
        .split(',')
        .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
        .filter((m) => /^[a-zA-Z0-9_.]+$/.test(m));

      for (const mod of modules) {
        refs.push({
          kind: 'import',
          level: 0,
          module: mod,
          names: [],
        });
      }
    }
  }

  return refs;
}

function tryResolveJsCandidate(baseCandidate: string, fileSet: Set<string>): string | null {
  const normalized = normalizePosixPath(baseCandidate);
  if (!normalized || normalized.startsWith('..')) return null;

  // 1. Exact match
  if (fileSet.has(normalized)) return normalized;

  // 2. TypeScript ESM extension remapping (e.g. `./foo.js` -> `./foo.ts`)
  const ext = path.posix.extname(normalized);
  if (ext && TS_SWAP_MAP[ext]) {
    const stem = normalized.slice(0, -ext.length);
    for (const altExt of TS_SWAP_MAP[ext]) {
      const candidate = stem + altExt;
      if (fileSet.has(candidate)) return candidate;
    }
  }

  // 3. Extensionless file resolution
  for (const candidateExt of JS_EXTENSIONS) {
    const candidate = normalized + candidateExt;
    if (fileSet.has(candidate)) return candidate;
  }

  // 4. Directory index file resolution
  for (const indexSuffix of INDEX_CANDIDATES) {
    const candidate = normalized + indexSuffix;
    if (fileSet.has(candidate)) return candidate;
  }

  return null;
}

/**
 * Resolves a single JS/TS import specifier to a file inside `fileSet`, or returns null if external.
 */
export function resolveJsTsSpecifier(
  fromFile: string,
  specifier: string,
  fileSet: Set<string>,
  tsConfig?: TsConfigPathMapping
): string | null {
  const cleanSpec = specifier.split(/[?#]/)[0].trim();
  if (!cleanSpec) return null;

  // 1. Relative imports (`./`, `../`, `.`, `..`)
  if (cleanSpec.startsWith('./') || cleanSpec.startsWith('../') || cleanSpec === '.' || cleanSpec === '..') {
    const fromDir = path.posix.dirname(fromFile);
    const joined = fromDir === '.' ? cleanSpec : path.posix.join(fromDir, cleanSpec);
    const resolved = tryResolveJsCandidate(joined, fileSet);
    return resolved && resolved !== fromFile ? resolved : null;
  }

  // 2. Explicit tsconfig `paths` aliases
  if (tsConfig?.paths) {
    const basePrefix = tsConfig.baseUrl && tsConfig.baseUrl !== '.' ? tsConfig.baseUrl : '';

    for (const [pattern, targets] of Object.entries(tsConfig.paths)) {
      if (pattern.includes('*')) {
        const [prefix, suffix] = pattern.split('*');
        if (cleanSpec.startsWith(prefix) && cleanSpec.endsWith(suffix)) {
          const wildcardMatch = cleanSpec.slice(
            prefix.length,
            suffix.length > 0 ? -suffix.length : undefined
          );
          for (const target of targets) {
            const replaced = target.replace('*', wildcardMatch);
            const joined = basePrefix ? path.posix.join(basePrefix, replaced) : replaced;
            const resolved = tryResolveJsCandidate(joined, fileSet);
            if (resolved && resolved !== fromFile) return resolved;
          }
        }
      } else if (pattern === cleanSpec) {
        for (const target of targets) {
          const joined = basePrefix ? path.posix.join(basePrefix, target) : target;
          const resolved = tryResolveJsCandidate(joined, fileSet);
          if (resolved && resolved !== fromFile) return resolved;
        }
      }
    }
  }

  // 3. Common `@/` and `~/` fallback aliases (when tsconfig is absent or minimal)
  if (cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/')) {
    const stripped = cleanSpec.slice(2);
    const candidates = [`src/${stripped}`, stripped, `app/${stripped}`, `lib/${stripped}`];
    for (const candidate of candidates) {
      const resolved = tryResolveJsCandidate(candidate, fileSet);
      if (resolved && resolved !== fromFile) return resolved;
    }
  }

  // 4. tsconfig `baseUrl` non-relative internal imports
  if (tsConfig?.baseUrl) {
    const joined =
      tsConfig.baseUrl === '.' ? cleanSpec : path.posix.join(tsConfig.baseUrl, cleanSpec);
    const resolved = tryResolveJsCandidate(joined, fileSet);
    if (resolved && resolved !== fromFile) return resolved;
  }

  return null;
}

function tryResolvePythonModule(basePath: string, fileSet: Set<string>): string | null {
  const normalized = normalizePosixPath(basePath);
  if (!normalized || normalized.startsWith('..')) return null;

  const directPy = `${normalized}.py`;
  if (fileSet.has(directPy)) return directPy;

  const initPy = `${normalized}/__init__.py`;
  if (fileSet.has(initPy)) return initPy;

  return null;
}

/**
 * Resolves a Python import reference to zero or more internal repo files.
 */
export function resolvePythonImport(
  fromFile: string,
  ref: PythonImportRef,
  fileSet: Set<string>
): string[] {
  const resolvedSet = new Set<string>();
  const addIfValid = (candidate: string | null) => {
    if (candidate && candidate !== fromFile) {
      resolvedSet.add(candidate);
    }
  };

  if (ref.level > 0) {
    // Relative import: `.` is current directory, `..` is parent, etc.
    let baseDir = path.posix.dirname(fromFile);
    if (baseDir === '.') baseDir = '';

    for (let step = 1; step < ref.level; step++) {
      baseDir = baseDir ? path.posix.dirname(baseDir) : '';
      if (baseDir === '.') baseDir = '';
    }

    const modSubPath = ref.module ? ref.module.replace(/\./g, '/') : '';
    const targetBase = [baseDir, modSubPath].filter(Boolean).join('/');

    if (ref.module) {
      const modResolved = tryResolvePythonModule(targetBase, fileSet);
      addIfValid(modResolved);
    }

    // Also check if any imported name is itself a submodule file (e.g., `from . import utils` -> `./utils.py`)
    for (const name of ref.names) {
      const subBase = [targetBase, name].filter(Boolean).join('/');
      addIfValid(tryResolvePythonModule(subBase, fileSet));
    }

    return Array.from(resolvedSet);
  }

  // Absolute internal import: try repo root and common `src/` layout
  const prefixes = ['', 'src'];
  const modSubPath = ref.module.replace(/\./g, '/');

  for (const prefix of prefixes) {
    const targetBase = [prefix, modSubPath].filter(Boolean).join('/');
    if (ref.module) {
      const direct = tryResolvePythonModule(targetBase, fileSet);
      if (direct) {
        addIfValid(direct);
      }
    }

    for (const name of ref.names) {
      const subBase = [targetBase, name].filter(Boolean).join('/');
      addIfValid(tryResolvePythonModule(subBase, fileSet));
    }
  }

  return Array.from(resolvedSet);
}

/**
 * Parses a single source file and returns sorted, deduplicated internal dependency paths.
 */
export function parseFileImports(
  filePath: string,
  content: string,
  fileSet: Set<string>,
  tsConfig?: TsConfigPathMapping
): string[] {
  const language = getSourceLanguage(filePath);
  if (!language) return [];

  const resolved = new Set<string>();

  if (language === 'py') {
    const pyRefs = extractPythonImports(content);
    for (const ref of pyRefs) {
      for (const target of resolvePythonImport(filePath, ref, fileSet)) {
        resolved.add(target);
      }
    }
  } else {
    const specifiers = extractJsTsSpecifiers(content);
    for (const spec of specifiers) {
      const target = resolveJsTsSpecifier(filePath, spec, fileSet, tsConfig);
      if (target) resolved.add(target);
    }
  }

  return Array.from(resolved).sort();
}
