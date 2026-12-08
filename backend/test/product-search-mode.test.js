/*
 * v78.142 product-search mode hint - source contract.
 *
 * A scan of a medicine or cosmetic often produces only a brand name
 * ("Dolo 650", "Dove Beauty Bar"). The old keyword heuristic could not
 * classify those, so the query fell through to the food database and the scan
 * stayed unverified. The client now sends `mode=medicine|cosmetics|food` and
 * the server must honour it as an explicit provider constraint.
 *
 * These checks are static: they prove the wiring without hitting a live
 * provider (the suite must pass offline).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('product-search reads the scan-mode hint', () => {
  const start = src.indexOf("app.get('/api/product-search'");
  assert.ok(start > 0, '/api/product-search route missing');
  const end = src.indexOf('// ==================== ORDER CREATION', start);
  assert.ok(end > start, 'product-search end anchor missing');
  const body = src.slice(start, end);

  assert.ok(body.includes("req.query.mode"), 'route must read req.query.mode');
  assert.ok(body.includes("const modeHint"), 'route must derive a mode hint');
  assert.ok(/med\|drug\|pharma/.test(body), 'medicine mode regex missing');
  assert.ok(/cosmet\|beauty\|skin\|hair/.test(body), 'cosmetics mode regex missing');
  assert.ok(/food\|grocery\|packaged\|produce\|meal\|cooked/.test(body), 'food mode regex missing');

  // Cache must be per-mode; a medicine answer must never be served to a food
  // query with the same text.
  assert.ok(body.includes("const cacheKey = modeHint + '|' + q.toLowerCase();"),
    'cache key must include the mode hint');

  // Explicit mode overrides the keyword heuristic.
  assert.ok(body.includes("modeHint === 'medicine' ||"), 'medicine mode must force OpenFDA');
  assert.ok(body.includes("modeHint === 'cosmetics' ||"), 'cosmetics mode must force beauty providers');
  assert.ok(body.includes("modeHint !== 'food' &&"), 'food mode must suppress medicine/beauty guesses');

  // "ice cream" must never be classified as a cosmetic because of "cream".
  assert.ok(/!\/ice\\s\*cream\/i\.test\(q\)/.test(body), 'ice cream must not trigger the beauty bucket');
});
