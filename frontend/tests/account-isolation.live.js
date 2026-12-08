// LIVE 2-ACCOUNT ISOLATION + SECURITY TEST (v78.32)
// Runs against the local backend (http://127.0.0.1:3001) + live Supabase.
// Creates two throwaway test accounts, verifies that account B can never read
// or mutate account A's data, and checks the security closes. Deletes both
// accounts afterwards. Prints PASS/FAIL per check; exits 1 on any FAIL.
// No secrets are printed.
'use strict';
const fs = require('node:fs');

// Minimal .env loader (server/.env) — values are never printed.
const env = {};
try {
  for (const line of fs.readFileSync('D:/NutriIndex-Project/backend/.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) { console.error('cannot read server/.env:', e.message); process.exit(2); }

const SUPA = env.SUPABASE_URL;
const SERVICE = env.SUPABASE_SERVICE_KEY;
const ANON = env.SUPABASE_ANON_KEY;
const API = 'http://127.0.0.1:3001';
if (!SUPA || !SERVICE || !ANON) { console.error('missing SUPABASE_URL / SERVICE_KEY / ANON_KEY'); process.exit(2); }

const results = [];
let failures = 0;
let blocked = 0;
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail || '' });
  if (!ok) failures++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}
// For checks that depend on the live quota store: 503 QUOTA_UNAVAILABLE means
// the Supabase migration (migrations/2026-10-28-quotas.sql) has not been run
// yet — that is a deployment blocker, not a code failure.
function checkQuota(name, status, body, wantOk, detail) {
  if (status === 503 && body && body.code === 'QUOTA_UNAVAILABLE') {
    blocked++;
    console.log('BLOCK ' + name + '  [quota store not migrated on live Supabase — run server/migrations/2026-10-28-quotas.sql]');
    return;
  }
  check(name, wantOk(status, body), detail);
}

async function j(method, url, opts = {}) {
  const r = await fetch(url, Object.assign({ method, signal: AbortSignal.timeout(20000) }, opts));
  let body = null;
  try { body = await r.json(); } catch (e) { body = null; }
  return { status: r.status, body };
}

const stamp = Date.now();
const ACC = {
  a: { email: 'iso-test-a-' + stamp + '@example.com', pass: 'IsoTest-A-#' + stamp + 'x', id: null, token: null },
  b: { email: 'iso-test-b-' + stamp + '@example.com', pass: 'IsoTest-B-#' + stamp + 'y', id: null, token: null },
};

async function createUser(acc) {
  const r = await j('POST', SUPA + '/auth/v1/admin/users', {
    headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: acc.email, password: acc.pass, email_confirm: true }),
  });
  if (r.status !== 200 || !r.body || !r.body.id) throw new Error('admin createUser failed for ' + acc.email + ' -> ' + r.status);
  acc.id = r.body.id;
}
async function login(acc) {
  const r = await j('POST', API + '/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: acc.email, password: acc.pass }),
  });
  if (r.status !== 200 || !r.body || !r.body.access_token) throw new Error('login failed for ' + acc.email + ' -> ' + r.status);
  acc.token = r.body.access_token;
  acc.loginBody = r.body;
}
async function deleteUser(acc) {
  if (!acc.id) return;
  await fetch(SUPA + '/auth/v1/admin/users/' + acc.id, {
    method: 'DELETE',
    headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE },
    signal: AbortSignal.timeout(20000),
  }).catch(() => {});
}
const auth = (acc) => ({ Authorization: 'Bearer ' + acc.token });
const json = (acc) => Object.assign({ 'Content-Type': 'application/json' }, auth(acc));

(async () => {
  console.log('== setup: creating 2 throwaway accounts ==');
  await createUser(ACC.a); await createUser(ACC.b);
  await login(ACC.a); await login(ACC.b);
  console.log('both accounts created + logged in (ids captured, not printed)');

  try {
    // ---- 1. Login must NOT return an email-derived display name ----
    const nm = ACC.a.loginBody.user && ACC.a.loginBody.user.name;
    check('login response name is null (never email prefix)', nm === null || nm === undefined || nm === '',
      'name=' + JSON.stringify(nm));

    // ---- 2. Quota isolation: A consumes, B's counters stay untouched ----
    const aq0 = await j('GET', API + '/api/quota', { headers: auth(ACC.a) });
    checkQuota('A /api/quota 200 with own JWT', aq0.status, aq0.body, (s, b) => s === 200 && b && b.ok === true, 'status=' + aq0.status);
    const bq0 = await j('GET', API + '/api/quota', { headers: auth(ACC.b) });
    const bUsed0 = bq0.body && bq0.body.used ? bq0.body.used.scans : -1;
    checkQuota('B quota counters independent of A (B scans used=0 while A consumes)', bq0.status, bq0.body,
      (s, b) => s === 200 && bUsed0 === 0, 'B.used.scans=' + bUsed0);

    // A: 3 scans allowed, 4th denied (429 SCAN_LIMIT)
    const c1 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'scan' }) });
    const c2 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'scan' }) });
    const c3 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'scan' }) });
    const c4 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'scan' }) });
    checkQuota('A: 3 scans allowed then 4th -> 429 SCAN_LIMIT', c4.status, c4.body,
      (s, b) => c1.status === 200 && c2.status === 200 && c3.status === 200 && s === 429 && b && b.code === 'SCAN_LIMIT',
      'codes=' + [c1.status, c2.status, c3.status, c4.status].join(',') + ' last=' + (c4.body && c4.body.code));

    // B still has a full quota (isolation)
    const bq1 = await j('GET', API + '/api/quota', { headers: auth(ACC.b) });
    const bRem = bq1.body && bq1.body.remaining ? bq1.body.remaining.scans : -1;
    checkQuota('B still has full 3-scan quota after A hit the limit', bq1.status, bq1.body,
      (s, b) => s === 200 && bRem === 3, 'B.remaining.scans=' + bRem);

    // B consumes its first scan fine
    const bc1 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.b), body: JSON.stringify({ kind: 'scan' }) });
    checkQuota('B can consume its own scan quota', bc1.status, bc1.body, (s) => s === 200, 'status=' + bc1.status);

    // AI quota: A 3 allowed, 4th -> 429 AI_LIMIT
    const a1 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'ai' }) });
    const a2 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'ai' }) });
    const a3 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'ai' }) });
    const a4 = await j('POST', API + '/api/quota/consume', { headers: json(ACC.a), body: JSON.stringify({ kind: 'ai' }) });
    checkQuota('A: 3 AI allowed then 4th -> 429 AI_LIMIT', a4.status, a4.body,
      (s, b) => a1.status === 200 && a2.status === 200 && a3.status === 200 && s === 429 && b && b.code === 'AI_LIMIT',
      'codes=' + [a1.status, a2.status, a3.status, a4.status].join(','));

    // ---- 3. IDOR / authz closes ----
    const crossQ = await j('GET', API + '/api/quota?userId=' + ACC.a.id, { headers: auth(ACC.b) });
    check('B asking for A\'s quota by userId -> 403', crossQ.status === 403, 'status=' + crossQ.status);

    const badKind = await j('POST', API + '/api/quota/consume', { headers: json(ACC.b), body: JSON.stringify({ kind: 'everything' }) });
    check('invalid consume kind -> 400', badKind.status === 400, 'status=' + badKind.status);

    const subAwithB = await j('GET', API + '/api/subscription/' + ACC.a.id, { headers: auth(ACC.b) });
    check('B reading A\'s subscription -> denied (403/404)', subAwithB.status === 403 || subAwithB.status === 404,
      'status=' + subAwithB.status);

    const payAwithB = await j('GET', API + '/api/payments/' + ACC.a.id, { headers: auth(ACC.b) });
    check('B reading A\'s payments -> denied (403/404)', payAwithB.status === 403 || payAwithB.status === 404,
      'status=' + payAwithB.status);

    const cancelWithB = await j('POST', API + '/api/subscription/cancel', {
      headers: json(ACC.b), body: JSON.stringify({ subscriptionId: 'sub_fake_a', userId: ACC.a.id }),
    });
    check('B cancelling A\'s subscription -> denied (403)', cancelWithB.status === 403, 'status=' + cancelWithB.status);

    // ---- 4. Security closes (no credentials needed) ----
    const noAuthGem = await j('POST', API + '/api/gemini', {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'hi' }),
    });
    check('POST /api/gemini without auth -> 401 (ALLOW_ANON_AI unset)', noAuthGem.status === 401, 'status=' + noAuthGem.status);

    const noAuthUp = await j('POST', API + '/api/upload', { headers: {}, body: Buffer.from('x') });
    check('POST /api/upload without auth -> 401', noAuthUp.status === 401, 'status=' + noAuthUp.status);

    const autoConfirm = await j('POST', API + '/api/auth/auto-confirm', {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ACC.a.email }),
    });
    check('POST /api/auth/auto-confirm removed -> 410', autoConfirm.status === 410, 'status=' + autoConfirm.status);

    const renewals = await j('GET', API + '/api/check-renewals', { headers: {} });
    check('GET /api/check-renewals without auth -> 401/403', renewals.status === 401 || renewals.status === 403,
      'status=' + renewals.status);

    const adminUsers = await j('GET', API + '/api/admin/users', { headers: auth(ACC.a) });
    check('non-admin JWT on /api/admin/users -> denied (401/403)', adminUsers.status === 401 || adminUsers.status === 403,
      'status=' + adminUsers.status);

    const health = await j('GET', API + '/api/health');
    const hkeys = health.body ? Object.keys(health.body).sort().join(',') : '';
    check('/api/health exposes only ok,db (no nodeVersion/uptime/memory)', hkeys === 'db,ok', 'keys=' + hkeys);

    const crossUpload = await fetch(API + '/api/upload', {
      method: 'POST', headers: auth(ACC.b),
      body: (() => { const fd = new FormData(); fd.append('image', new Blob([Buffer.from([0xFF, 0xD8, 0xFF, 0xD9])], { type: 'image/jpeg' }), 'x.jpg'); return fd; })(),
      signal: AbortSignal.timeout(20000),
    }).then(r => r.status).catch(() => -1);
    check('B upload with valid JWT+magic bytes accepted (200)', crossUpload === 200,
      'status=' + crossUpload);
  } catch (e) {
    check('test run completed without exception', false, e.message);
  } finally {
    console.log('== cleanup: deleting throwaway accounts ==');
    await deleteUser(ACC.a); await deleteUser(ACC.b);
    console.log('cleanup done');
  }

  console.log('\n==== SUMMARY: ' + (results.length - failures) + '/' + results.length + ' PASS, ' + failures + ' FAIL, ' + blocked + ' BLOCKED (migration pending) ====');
  process.exit(failures ? 1 : 0);
})();
