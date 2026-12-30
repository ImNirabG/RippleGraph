import { describe, expect, it } from 'vitest';
import {
  extractJsTsSpecifiers,
  extractPythonImports,
  parseFileImports,
  parseTsConfigPaths,
} from '@/lib/analyzer/importParser';

describe('importParser: JS/TS static extraction & resolution', () => {
  it('extracts ES imports, re-exports, CommonJS require, and dynamic imports while ignoring comments & strings', () => {
    const source = `
      // import fakeFromLineComment from './ghost-line'
      /*
       * import fakeFromBlockComment from './ghost-block'
       * const bad = require('./ghost-req')
       */
      import defaultVal, {
        alpha,
        beta as b,
      } from './alpha';
      import type { MyType } from './types';
      import * as utils from '../shared/utils.js';
      import './side-effect';
      export { helper } from './helper';
      export * from './barrel';
      export * as ns from './namespace';
      export type { ExportedType } from './exported-types';
      const legacy = require('./cjs-mod');
      const lazy = () => import('./lazy-chunk');
      const notAnImport = "import x from './fake-string'";
      const notTemplate = \`export * from './fake-template'\`;
      const propCall = obj.require('./not-a-require');
      import react from 'react';
    `;

    const specifiers = extractJsTsSpecifiers(source);
    expect(specifiers).toEqual([
      './alpha',
      './types',
      '../shared/utils.js',
      './side-effect',
      './helper',
      './barrel',
      './namespace',
      './exported-types',
      './cjs-mod',
      './lazy-chunk',
      'react',
    ]);
  });

  it('resolves relative paths, index files, TS ESM .js swaps, and drops external packages', () => {
    const files = new Set([
      'src/features/auth/login.ts',
      'src/features/auth/session.ts',
      'src/shared/utils/index.ts',
      'src/shared/crypto.ts',
      'src/components/Button.tsx',
    ]);

    const content = `
      import { createSession } from './session';
      import { format } from '../../shared/utils';
      import { hash } from '../../shared/crypto.js';
      import { Button } from '../../components/Button';
      import { z } from 'zod';
      import fs from 'node:fs';
      import selfRef from './login';
    `;

    const resolved = parseFileImports('src/features/auth/login.ts', content, files);
    expect(resolved).toEqual([
      'src/components/Button.tsx',
      'src/features/auth/session.ts',
      'src/shared/crypto.ts',
      'src/shared/utils/index.ts',
    ]);
  });

  it('resolves tsconfig.json @/ and custom path aliases (including JSONC comments)', () => {
    const rawTsConfig = `
      {
        // JSONC comment in tsconfig
        "compilerOptions": {
          "baseUrl": ".",
          "paths": {
            "@/*": ["./src/*"],
            "@core/*": ["./packages/core/src/*"],
          },
        }
      }
    `;

    const tsConfig = parseTsConfigPaths(rawTsConfig);
    expect(tsConfig.baseUrl).toBe('.');
    expect(tsConfig.paths['@/*']).toEqual(['./src/*']);
    expect(tsConfig.paths['@core/*']).toEqual(['./packages/core/src/*']);

    const files = new Set([
      'src/app/page.tsx',
      'src/lib/db/pool.ts',
      'packages/core/src/engine/index.ts',
    ]);

    const content = `
      import { getPool } from '@/lib/db/pool';
      import { run } from '@core/engine';
      import externalPkg from '@scope/not-in-repo';
    `;

    const resolved = parseFileImports('src/app/page.tsx', content, files, tsConfig);
    expect(resolved).toEqual([
      'packages/core/src/engine/index.ts',
      'src/lib/db/pool.ts',
    ]);
  });
});

describe('importParser: Python static extraction & resolution', () => {
  it('resolves relative and absolute Python imports while ignoring comments and docstrings', () => {
    const files = new Set([
      'app/__init__.py',
      'app/main.py',
      'app/core/__init__.py',
      'app/core/engine.py',
      'app/core/metrics.py',
      'app/utils/helpers.py',
    ]);

    const content = `
      """
      from app.fake import ghost
      import fake_module
      """
      # import app.utils.helpers
      import os, sys
      import app.utils.helpers as h
      from . import metrics
      from ..utils.helpers import compute
      from app.core.engine import (
          Analyzer,
          run_scan,
      )
      import requests
    `;

    const refs = extractPythonImports(content);
    expect(refs.some((r) => r.module === 'app.fake')).toBe(false);

    const resolved = parseFileImports('app/core/worker.py', content, files);
    expect(resolved).toEqual([
      'app/core/engine.py',
      'app/core/metrics.py',
      'app/utils/helpers.py',
    ]);
  });
});
