/**
 * Keeps the Next.js global stylesheet identical to apps/web/src/index.css.
 *
 * The legacy React host owns the canonical design tokens and base utility
 * layers. Next's CSS pipeline cannot reliably resolve a stylesheet outside the
 * application root, so the file is copied before every development or
 * production compile. A check mode is available for CI and tests.
 */
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.resolve(__dirname, '..');
const source = path.resolve(appRoot, '../web/src/index.css');
const target = path.resolve(appRoot, 'styles.css');
const checkOnly = process.argv.includes('--check');

const expected = fs.readFileSync(source, 'utf8');
const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;

if (actual === expected) {
  if (checkOnly) console.log('[watchtube] Global styles are in sync with apps/web/src/index.css.');
  process.exit(0);
}

if (checkOnly) {
  console.error(
    '[watchtube] apps/app/styles.css is out of sync with apps/web/src/index.css.\n'
    + 'Run `node apps/app/scripts/sync-styles.cjs` to update it.',
  );
  process.exit(1);
}

fs.writeFileSync(target, expected, 'utf8');
console.log('[watchtube] Synced apps/app/styles.css from apps/web/src/index.css.');
