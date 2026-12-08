// Guard: node --test must never execute a live quota-reset helper.
// The safe manual tool is scripts/reset-quota.js; it snapshots rows and is not
// discoverable by npm test. Temporary helpers must not live where the runner
// can pick them up (the old _reset-quota-test.js did exactly that).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const skippedDirs = new Set(['node_modules', '.git', 'backups']);
const candidates = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skippedDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && /\.(c|m)?js$/.test(entry.name)) candidates.push(full);
  }
}
walk(root);

const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
const testNamePatterns = [
  /\.test\.(c|m)?js$/,
  /-test\.(c|m)?js$/,
  /_test\.(c|m)?js$/,
  /^test-.*\.(c|m)?js$/,
  /^test\.(c|m)?js$/
];
function isDiscovered(p) {
  const r = rel(p);
  return r.startsWith('test/') || testNamePatterns.some((re) => re.test(path.basename(r)));
}

// Assembled so this guard does not flag its own source text.
const supabaseModule = '@supabase/' + 'supabase-js';
const serviceKeyName = 'SUPABASE_SERVICE' + '_KEY';
const supabaseUrlName = 'SUPABASE_URL';
const manualTool = path.join(root, 'scripts', 'reset-' + 'quota.js');

test('npm test discovers no live Supabase quota-reset helper', () => {
  const dangerous = [];
  for (const file of candidates.filter(isDiscovered)) {
    const text = fs.readFileSync(file, 'utf8');
    const importsLiveClient = text.includes(supabaseModule) &&
      (text.includes(serviceKeyName) || text.includes(supabaseUrlName));
    if (importsLiveClient) dangerous.push(rel(file));
  }
  assert.deepEqual(dangerous, [], 'discovered test files must use mocks, not a live Supabase client');

  assert.equal(fs.existsSync(manualTool), true, 'safe manual reset tool must stay in scripts/');
  assert.equal(isDiscovered(manualTool), false, 'manual reset tool must not be npm-test discoverable');
});
