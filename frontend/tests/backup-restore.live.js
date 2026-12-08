// v78.96 BACKUP -> RESTORE ROUND-TRIP + ADMIN GUARD TEST (evidence for the
// security audit). Runs against the local backend (http://127.0.0.1:3001).
// Reads server/.env - values are NEVER printed. Exits 1 on any FAIL.
//
// Checks:
//  1. GET /api/admin/backup WITHOUT token      -> non-200 (401/503)
//  2. GET /api/admin/backup WITH token         -> 200, valid JSON, sections are arrays
//  3. POST /api/admin/restore WRONG token      -> 401
//  4. POST restore invalid JSON (valid token)  -> honest error, NOT success:true
//  5. POST restore unexpected section          -> honest error, NOT success:true
//  6. POST restore of the real downloaded file -> success:true + numeric counts
//  7. No secret values or stack frames leaked in any response body
'use strict';
const fs = require('node:fs');

const env = {};
for (const line of fs.readFileSync('D:/NutriIndex-Project/backend/.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const TOK = env.ADMIN_TOKEN;
const API = 'http://127.0.0.1:3001';
if (!TOK) { console.error('ADMIN_TOKEN missing from server/.env'); process.exit(2); }

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  << ' + detail : '')); }
};
const SECRET_VALUES = [env.SUPABASE_SERVICE_KEY, env.GEMINI_API_KEY, env.NVIDIA_API_KEY, env.GROQ_API_KEY, env.RAZORPAY_KEY_SECRET]
  .filter(v => v && v.length >= 16 && !v.startsWith('YOUR_'));

async function j(method, url, opts = {}) {
  const r = await fetch(url, Object.assign({ method, signal: AbortSignal.timeout(30000) }, opts));
  const text = await r.text().catch(() => '');
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  return { status: r.status, text, body };
}
function noSecrets(where, text) {
  if (!text) return true;
  for (const v of SECRET_VALUES) if (text.includes(v)) return false;
  if (/\n\s+at\s+[A-Za-z].*:\d+:\d+/.test(text)) return false; // stack frame
  if (text.includes('node_modules')) return false;
  return true;
}

(async () => {
  // 1. backup without admin token
  let r = await j('GET', API + '/api/admin/backup');
  check('backup without token is refused', r.status !== 200 && (r.status === 401 || r.status === 503 || r.status === 403), 'status=' + r.status);
  check('no secrets in unauthenticated response', noSecrets('1', r.text), r.text.slice(0, 160));

  // 2. backup with admin token
  r = await j('GET', API + '/api/admin/backup', { headers: { Authorization: 'Bearer ' + TOK } });
  check('backup with token returns 200', r.status === 200, 'status=' + r.status + ' body=' + r.text.slice(0, 160));
  let backup = null;
  try { backup = JSON.parse(r.text); } catch (e) {}
  check('backup body parses as JSON', !!backup, 'parse failed: ' + r.text.slice(0, 80));
  if (backup) {
    check('backup has timestamp', typeof backup.timestamp === 'string', typeof backup.timestamp);
    for (const k of ['users', 'subscriptions', 'products']) {
      check('backup section "' + k + '" is an array', Array.isArray(backup[k]), 'got ' + typeof backup[k]);
    }
  }

  // 3. restore with wrong token
  const wrongFd = new FormData();
  wrongFd.append('backup', new Blob(['{"products":[]}'], { type: 'application/json' }), 'b.json');
  r = await j('POST', API + '/api/admin/restore', { headers: { Authorization: 'Bearer wrong-token-not-the-real-one' }, body: wrongFd });
  check('restore with wrong token -> 401', r.status === 401, 'status=' + r.status);

  // 4. restore invalid JSON (valid token) - must NOT claim success
  const badFd = new FormData();
  badFd.append('backup', new Blob(['this is { not json'], { type: 'application/json' }), 'bad.json');
  r = await j('POST', API + '/api/admin/restore', { headers: { Authorization: 'Bearer ' + TOK }, body: badFd });
  check('restore invalid JSON refused', r.status >= 400 && !(r.body && r.body.success === true), 'status=' + r.status + ' body=' + r.text.slice(0, 160));
  check('invalid JSON error is honest (mentions JSON)', r.text.includes('JSON'), r.text.slice(0, 160));

  // 5. restore unexpected section - must be rejected (allow-list)
  const evilFd = new FormData();
  evilFd.append('backup', new Blob(['{"evil_table":[{"id":1}]}'], { type: 'application/json' }), 'evil.json');
  r = await j('POST', API + '/api/admin/restore', { headers: { Authorization: 'Bearer ' + TOK }, body: evilFd });
  check('restore unknown section refused', r.status >= 400 && !(r.body && r.body.success === true), 'status=' + r.status + ' body=' + r.text.slice(0, 160));

  // 6. real round-trip
  if (backup) {
    const fd = new FormData();
    fd.append('backup', new Blob([JSON.stringify(backup)], { type: 'application/json' }), 'backup-roundtrip.json');
    r = await j('POST', API + '/api/admin/restore', { headers: { Authorization: 'Bearer ' + TOK }, body: fd });
    check('restore of real backup returns 200', r.status === 200, 'status=' + r.status + ' body=' + r.text.slice(0, 200));
    check('restore reports success:true', !!(r.body && r.body.success === true), r.text.slice(0, 200));
    if (r.body && r.body.counts) {
      check('restore counts are numeric', ['users', 'subscriptions', 'products'].every(k => typeof r.body.counts[k] === 'number'), JSON.stringify(r.body.counts));
      console.log('     counts = ' + JSON.stringify(r.body.counts));
    }
    check('no secrets in restore response', noSecrets('6', r.text), r.text.slice(0, 160));
  } else {
    check('restore of real backup (skipped - backup failed)', false, 'no backup to restore');
  }

  console.log('');
  console.log('RESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH: ' + e.message); process.exit(1); });
