import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectDependencyLicenses, type QueriedPackage } from '../scripts/licenses.ts';

describe('collectDependencyLicenses', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'formatter-licenses-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const installPackage = (location: string, files: Record<string, string> = {}): string => {
    const path = join(root, location);
    mkdirSync(path, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(path, name), content);
    }
    return path;
  };

  it('collects sorted dependency licenses with their texts, without the root package', () => {
    const packages: QueriedPackage[] = [
      { name: 'schema-lens-formatter', version: '1.0.0', location: '', path: installPackage('') },
      {
        name: 'zeta',
        version: '1.0.0',
        license: 'MIT',
        location: 'node_modules/zeta',
        path: installPackage('node_modules/zeta', { LICENSE: '\uFEFFMIT text\r\nsecond line\r\n' }),
      },
      {
        name: 'alpha',
        version: '10.0.0',
        license: '(MIT OR Apache-2.0)',
        location: 'node_modules/alpha',
        path: installPackage('node_modules/alpha', {
          'NOTICE.md': 'notice',
          'LICENSE-MIT': 'mit',
          'licence.txt': '\n\n',
          'license.js': 'code',
          'README.md': 'readme',
        }),
      },
      {
        name: 'alpha',
        version: '9.0.0',
        license: { type: 'BSD-3-Clause', url: 'https://example.com' },
        location: 'node_modules/zeta/node_modules/alpha',
        path: installPackage('node_modules/zeta/node_modules/alpha', { COPYING: 'copying' }),
      },
      {
        name: '@scope/beta',
        licenses: [{ type: 'MIT' }, 'ISC', { url: 'https://example.com' }],
        location: 'node_modules/@scope/beta',
        path: installPackage('node_modules/@scope/beta'),
      },
    ];
    mkdirSync(join(root, 'node_modules/@scope/beta/LICENSE'));

    expect(collectDependencyLicenses(packages)).toEqual([
      { name: '@scope/beta', version: null, licenses: ['MIT', 'ISC'], text: null },
      { name: 'alpha', version: '9.0.0', licenses: ['BSD-3-Clause'], text: 'copying' },
      { name: 'alpha', version: '10.0.0', licenses: ['(MIT OR Apache-2.0)'], text: 'mit\n\nnotice' },
      { name: 'zeta', version: '1.0.0', licenses: ['MIT'], text: 'MIT text\nsecond line' },
    ]);
  });
});
