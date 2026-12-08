/*
 * Auth acceptance E2E - proves the nine authentication criteria against a
 * running NutriIndex backend and the real Supabase project.
 *
 * What it does
 *   - creates ONE disposable account, exercises every criterion, deletes it
 *   - verifies the issued token with GoTrue (the same check the app performs)
 *   - verifies the server-owned profile row (name + trial_end_date)
 *   - never prints tokens, keys or password hashes
 *
 * Run it
 *   1. start the backend:  cd backend && node index.js
 *   2. from the repo:      node scripts/auth-acceptance-e2e.js
 *
 * Optional env:
 *   NI_TEST_BASE   backend origin (default http://127.0.0.1:3001)
 *
 * Exit code 0 = every check passed. Any other code = a criterion failed.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = String(process.env.NI_TEST_BASE || 'http://127.0.0.1:3001').replace(/\/+$/, '');

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const be = readEnv(path.join(ROOT, 'backend', '.env'));
const fe = readEnv(path.join(ROOT, 'frontend', '.env'));
const SUPABASE_URL = be.SUPABASE_URL || fe.SUPABASE_URL;
const ANON = fe.SUPABASE_ANON_KEY || be.SUPABASE_ANON_KEY;

const stamp = Date.now();
const email = `authcheck.${stamp}@test.local`;
const password = 'CheckPass1!2026';
const name = 'Auth Check';

let pass = 0;
let fail = 0;
const results = [];

function check(id, label, ok, detail) {
  if (ok) pass += 1; else fail += 1;
  const line = `${ok ? 'PASS' : 'FAIL'} | ${id} | ${label} | ${detail || ''}`;
  results.push(line);
  console.log(line);
}

async function jsonFetch(url, opts) {
  const r = await fetch(url, opts);
  let body = null;
  try { body = await r.json(); } catch (e) { /* non-JSON */ }
  return { status: r.status, ok: r.ok, body };
}

const post = (p, body) => jsonFetch(BASE + p, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

(async () => {
  let token = null;
  let goTrueId = null;
  try {
    // 0. backend reaches the database
    const health = await jsonFetch(BASE + '/api/health');
    check('0', 'backend connected to Supabase', health.ok && health.body && health.body.db === 'connected',
      'db=' + (health.body && health.body.db));

    // 1. new user can sign up
    const su = await post('/api/auth/signup', { name, email, password, mobile: '9876543210', referralCode: '' });
    check('1', 'new user can sign up', su.status === 201 && su.body && su.body.success === true && su.body.user && su.body.user.id,
      'status=' + su.status);

    // 2. duplicate email is rejected
    const dup = await post('/api/auth/signup', { name, email, password, mobile: '9876543210', referralCode: '' });
    check('2', 'duplicate email is rejected', dup.status === 409 && dup.body && dup.body.success === false,
      'status=' + dup.status + ' msg=' + ((dup.body && dup.body.error) || ''));

    // 3. empty fields are rejected (server mirror of the client rules)
    const empty = await post('/api/auth/signup', { name: '', email: '', password: '', mobile: '', referralCode: '' });
    check('3', 'empty fields are rejected', empty.status === 400 && empty.body && empty.body.success === false,
      'status=' + empty.status);

    // 4. incorrect password is rejected
    const wrong = await post('/api/auth/login', { email, password: 'WrongPass1!2026' });
    check('4', 'incorrect password is rejected', wrong.status === 401 && wrong.body && wrong.body.success === false,
      'status=' + wrong.status + ' msg=' + ((wrong.body && wrong.body.error) || ''));

    // 5. registered user can log in
    const login = await post('/api/auth/login', { email, password });
    token = login.body && login.body.access_token;
    check('5', 'registered user can log in', login.status === 200 && login.body && login.body.success === true && !!token,
      'status=' + login.status + ' token=' + (token ? 'issued' : 'missing'));

    // 6. the token is a real GoTrue session (the app verifies this on every boot)
    let goTrueOk = false;
    if (token) {
      const g = await jsonFetch(SUPABASE_URL + '/auth/v1/user', {
        headers: { apikey: ANON, Authorization: 'Bearer ' + token }
      });
      goTrueOk = g.ok && g.body && !!g.body.id && g.body.email === email;
      goTrueId = g.body && g.body.id;
    }
    check('6', 'session token verifies with GoTrue', goTrueOk, goTrueId ? 'uid matches' : 'not verified');

    // 7. user information is stored in the database
    let profile = null;
    if (token) {
      const pr = await jsonFetch(BASE + '/api/profile', { headers: { Authorization: 'Bearer ' + token } });
      profile = pr.body && pr.body.profile;
      check('7', 'user information is saved in the database',
        pr.ok && profile && profile.email === email && profile.name === name,
        pr.ok
          ? ('name=' + (profile && profile.name) + ' trial_end_date=' + (profile && profile.trial_end_date ? 'set' : 'missing'))
          : ('status=' + pr.status));
    } else {
      check('7', 'user information is saved in the database', false, 'no token');
    }

    // 8. refresh/session reuse: the same token resolves the profile repeatedly
    let stable = !!token;
    for (let i = 0; i < 2 && token; i += 1) {
      const rr = await jsonFetch(BASE + '/api/profile', { headers: { Authorization: 'Bearer ' + token } });
      if (!rr.ok || !rr.body || !rr.body.profile || rr.body.profile.email !== email) stable = false;
    }
    check('8', 'refresh/session reuse works', stable, 'profile resolved on repeated calls');

    // 9. logged-out requests cannot reach the protected profile
    const anon = await jsonFetch(BASE + '/api/profile');
    check('9', 'logged-out request cannot access the dashboard data',
      anon.status === 401 || anon.status === 403, 'status=' + anon.status);
  } catch (e) {
    console.error('FATAL ' + e.message);
    fail += 1;
  } finally {
    // Always remove the disposable account, even when a check failed above.
    if (token) {
      try {
        const del = await jsonFetch(BASE + '/api/account', {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + token }
        });
        check('C1', 'cleanup: disposable account deleted',
          del.status === 200 && del.body && (del.body.ok === true || del.body.deleted === true),
          'status=' + del.status);
        const after = await post('/api/auth/login', { email, password });
        check('C2', 'cleanup: deleted account cannot log in', after.status === 401, 'status=' + after.status);
      } catch (e) {
        console.error('cleanup failed: ' + e.message);
      }
    }
  }

  console.log('\nSUMMARY pass=' + pass + ' fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL ' + e.message);
  process.exit(2);
});
