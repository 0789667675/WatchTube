import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(testDir, '..');
const source = readFileSync(path.resolve(appRoot, '../web/src/index.css'), 'utf8');
const target = readFileSync(path.resolve(appRoot, 'styles.css'), 'utf8');

test('Next global styles stay in sync with the canonical web design tokens', () => {
  assert.equal(
    target,
    source,
    'apps/app/styles.css diverged from apps/web/src/index.css; run `pnpm --filter @watchtube/app styles:check` for details.',
  );
});
