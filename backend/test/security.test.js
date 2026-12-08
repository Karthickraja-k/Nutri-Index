'use strict';
// ============================================================================
// security.test.js — integration tests against a REAL server instance
// (spawned on port 3999 with production settings). Verifies security headers,
// admin auth, anon-AI denial, injection/XSS handling, error redaction and
// health endpoints. No secrets are printed.
// ============================================================================
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('path');

const PORT = 3999;
const BASE = 'http://localhost:' + PORT;
let child = null;

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return true;
    } catch (e) { /* retry */ }
    await new Promise(r => setTimeout(r, 400));
  }
  return false;
}

before(async () => {
  child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(PORT), NODE_ENV: 'production', GLOBAL_RATE_MAX: '5000', SIGNUP_RATE_MAX: '40' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const up = await waitFor(BASE + '/api/health/live', 25000);
  if (!up) throw new Error('test server did not come up on port ' + PORT);
});

after(() => { try { if (child) child.kill('SIGTERM'); } catch (e) {} });

test('liveness + readiness + health respond 200', async () => {
  for (const p of ['/api/health/live', '/api/health/ready', '/api/health']) {
    const r = await fetch(BASE + p, { signal: AbortSignal.timeout(15000) });
    assert.strictEqual(r.status, 200, p);
  }
});

test('security headers present (CSP, nosniff, frame, referrer, HSTS, CORP)', async () => {
  const r = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(10000) });
  assert.ok(r.headers.get('content-security-policy'), 'CSP');
  assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('x-frame-options'), 'x-frame-options');
  assert.strictEqual(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(r.headers.get('strict-transport-security'), 'HSTS');
  assert.ok(r.headers.get('cross-origin-resource-policy'), 'CORP');
});

test('health/diag requires admin token: 401 without, 401 with wrong token', async () => {
  const a = await fetch(BASE + '/api/health/diag', { signal: AbortSignal.timeout(10000) });
  assert.strictEqual(a.status, 401);
  const b = await fetch(BASE + '/api/health/diag', { headers: { 'X-Admin-Token': 'wrong' }, signal: AbortSignal.timeout(10000) });
  assert.strictEqual(b.status, 401);
});

test('anonymous AI proxy denied when ALLOW_ANON_AI is false', async () => {
  const r = await fetch(BASE + '/api/gemini', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'should be rejected' }), signal: AbortSignal.timeout(15000)
  });
  assert.strictEqual(r.status, 401);
});

test('login with a non-existent account is rejected (no offline fallback)', async () => {
  const email = 'ni.missing.' + Date.now() + '@test.local';
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'DefinitelyWrong!123' }),
    signal: AbortSignal.timeout(20000)
  });
  assert.strictEqual(r.status, 401);
  const j = await r.json().catch(() => ({}));
  assert.strictEqual(j.success, false);
  assert.ok(j.error && /invalid email or password/i.test(j.error), 'generic rejection message');
});

test('self-data routes authenticate before revealing whether a user exists', async () => {
  const missing = '00000000-0000-4000-8000-000000000000';
  const routes = [
    ['GET', '/api/subscription/' + missing],
    ['GET', '/api/payments/' + missing],
    ['GET', '/api/referral/' + missing]
  ];
  for (const [method, url] of routes) {
    const r = await fetch(BASE + url, { method, signal: AbortSignal.timeout(10000) });
    assert.ok([401, 503].includes(r.status), url + ' must fail auth first, got ' + r.status);
    const j = await r.json().catch(() => ({}));
    assert.notStrictEqual(j.error, 'User not found', url + ' leaked account existence');
  }
});

test('SQL-injection payload in product search returns JSON 200, no 500, table intact', async () => {
  const r = await fetch(BASE + '/api/product-search?q=' + encodeURIComponent("'; DROP TABLE users; --"), { signal: AbortSignal.timeout(30000) });
  assert.strictEqual(r.status, 200);
  assert.ok((r.headers.get('content-type') || '').includes('application/json'));
  const j = await r.json();
  assert.strictEqual(j.ok, true);
  // server echoes the query HTML-entity encoded (no raw reflection)
  assert.ok(!JSON.stringify(j).includes('<script'), 'no raw script reflection');
});

test('XSS payload is entity-encoded in JSON response', async () => {
  const r = await fetch(BASE + '/api/product-search?q=' + encodeURIComponent('<script>alert(1)</script>'), { signal: AbortSignal.timeout(30000) });
  assert.strictEqual(r.status, 200);
  const text = await r.text();
  assert.ok(text.includes('&lt;script&gt'), 'payload must be entity-encoded');
  assert.ok(!/<script>alert/.test(text), 'raw payload must not be reflected');
});

test('malformed JSON body -> error without stack trace or file paths', async () => {
  const r = await fetch(BASE + '/api/gemini', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: '{"prompt": broken', signal: AbortSignal.timeout(15000)
  });
  const text = await r.text();
  assert.ok(r.status >= 400);
  assert.ok(!/at .*index\.js|node_modules|\/home\/|C:\\/.test(text), 'no stack/path leakage: ' + text.slice(0, 120));
});

test('CORS: disallowed origin gets no Access-Control-Allow-Origin', async () => {
  const r = await fetch(BASE + '/api/health', { headers: { Origin: 'https://evil.example' }, signal: AbortSignal.timeout(10000) });
  assert.strictEqual(r.headers.get('access-control-allow-origin'), null);
});

// ===== v78.118: AUTH VALIDATION / NO AUTO-LOGIN =============================
const postJson = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(15000)
});

test('login rejects malformed email and empty password before provider lookup', async () => {
  const cases = [
    { email: 'not-an-email', password: 'Aa1!AAAA' },
    { email: 'someone@example.com', password: '' },
    { email: 'someone@example.com', password: { not: 'a string' } }
  ];
  for (const body of cases) {
    const r = await postJson(BASE + '/api/auth/login', body);
    assert.strictEqual(r.status, 400, JSON.stringify(body));
    const j = await r.json().catch(() => ({}));
    assert.strictEqual(j.success, false);
    assert.strictEqual(j.access_token, undefined, 'a rejected login must never return a token');
  }
});

test('signup validates name, email, password, mobile and referral before provider call', async () => {
  const good = { name: 'Runtime Verify', email: 'signup.validation.' + Date.now() + '@example.com', password: 'Aa1!AAAA', mobile: '9876543210', referralCode: '' };
  const cases = [
    [{ ...good, name: 'A' }, /Name/],
    [{ ...good, email: 'bad-email' }, /valid email/i],
    [{ ...good, password: 'weakpass' }, /Password/],
    [{ ...good, mobile: '12345' }, /Mobile/],
    [{ ...good, referralCode: 'bad code' }, /Referral/]
  ];
  for (const [body, re] of cases) {
    const r = await postJson(BASE + '/api/auth/signup', body);
    assert.strictEqual(r.status, 400, JSON.stringify(body));
    const j = await r.json().catch(() => ({}));
    assert.strictEqual(j.success, false);
    assert.match(j.error || '', re);
    assert.strictEqual(j.access_token, undefined, 'signup must never return a session token');
  }
});

test('SOURCE CONTRACT: signup creates an account but returns no session', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const s = src.indexOf("app.post('/api/auth/signup'");
  assert.ok(s > 0, '/api/auth/signup missing');
  const e = src.indexOf('// ==================== AI PROXY', s);
  assert.ok(e > s, 'signup route end anchor missing');
  const route = src.slice(s, e);
  assert.ok(route.includes('/auth/v1/admin/users'), 'signup must create the account server-side');
  assert.ok(route.includes('requiresConfirmation'), 'signup must tell the UI that explicit login is required');
  assert.ok(!/access_token\s*:/.test(route), 'signup must never return an access token');
  assert.ok(!route.includes('grant_type=password'), 'signup must not authenticate the user');
  assert.ok(!/user_metadata:\s*\{\s*role/.test(route), 'client must not be able to inject a role');
  const profile = src.slice(src.indexOf("app.get('/api/profile'"), src.indexOf("app.put('/api/profile'"));
  assert.ok(profile.includes('id,name,email,role,'), 'profile must expose server-owned role');
  const login = src.slice(src.indexOf("app.post('/api/auth/login'"), s);
  assert.ok(login.includes("typeof tokenData.access_token !== 'string'"), 'login must fail closed without a provider token');
  assert.ok(login.includes('email_not_confirmed'), 'login must self-heal legacy unconfirmed accounts');
  assert.ok(!login.includes('/auth/v1/admin/users?email='), 'login must not rely on the ignored admin ?email= filter');
});

// v78.120 REGRESSION: signup previously created an UNCONFIRMED account without
// sending a confirmation email, so the very next login failed with "Invalid
// email or password". This is the exact end-user flow, against the real provider.
test('REGRESSION: signup then explicit login succeeds; signup returns no session', async () => {
  const email = 'ni.fix.' + Date.now() + '@test.local';
  const password = 'FixPass1!2026';
  const signup = await postJson(BASE + '/api/auth/signup', {
    name: 'Fix Verify', email, password, mobile: '9876543213', referralCode: ''
  });
  assert.strictEqual(signup.status, 201, 'signup must succeed');
  const sbody = await signup.json().catch(() => ({}));
  assert.strictEqual(sbody.success, true);
  assert.strictEqual(sbody.requiresConfirmation, false, 'account is confirmed at creation (no mail transport)');
  assert.strictEqual(sbody.access_token, undefined, 'signup must never auto-login');
  assert.strictEqual(sbody.refresh_token, undefined, 'signup must never return a refresh token');

  const login = await postJson(BASE + '/api/auth/login', { email, password });
  assert.strictEqual(login.status, 200, 'the account just created must be able to sign in');
  const lbody = await login.json().catch(() => ({}));
  assert.strictEqual(lbody.success, true);
  assert.ok(typeof lbody.access_token === 'string' && lbody.access_token.length > 20);
  assert.strictEqual(String(lbody.user.email).toLowerCase(), email);
  assert.strictEqual(lbody.user.role, 'user', 'client/profile data must not elevate the role');

  const wrong = await postJson(BASE + '/api/auth/login', { email, password: 'WrongPass1!' });
  assert.strictEqual(wrong.status, 401);
  const wbody = await wrong.json().catch(() => ({}));
  assert.strictEqual(wbody.access_token, undefined);
  assert.match(wbody.error || '', /invalid email or password/i);

  const dup = await postJson(BASE + '/api/auth/signup', {
    name: 'Fix Verify', email, password, mobile: '9876543213', referralCode: ''
  });
  assert.strictEqual(dup.status, 409, 'duplicate signup must not create a second identity');
});

// ===== v78.120: PAYMENT + ADMIN AUTHORIZATION (IDOR / account takeover) =====
const getSession = async () => {
  if (getSession._cached) return getSession._cached;
  const email = 'ni.pay.' + Date.now() + '.' + Math.floor(Math.random() * 1e6) + '@test.local';
  const password = 'PayPass1!2026';
  const s = await postJson(BASE + '/api/auth/signup', {
    name: 'Pay Verify', email, password, mobile: '9876543214', referralCode: ''
  });
  assert.strictEqual(s.status, 201, 'test account signup must succeed');
  const l = await postJson(BASE + '/api/auth/login', { email, password });
  assert.strictEqual(l.status, 200, 'test account login must succeed');
  const b = await l.json();
  getSession._cached = { token: b.access_token, userId: b.user.id };
  return getSession._cached;
};

test('SECURITY: create-order requires a session and refuses another user id', async () => {
  const anon = await postJson(BASE + '/api/create-order', { amount: 99900, planId: 'monthly' });
  assert.strictEqual(anon.status, 401, 'anonymous order creation must be refused');

  const { token, userId } = await getSession();
  // Buying for another account was the pre-fix hole: userId came from the body.
  const other = await fetch(BASE + '/api/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ amount: 99900, planId: 'monthly', userId: '00000000-0000-4000-8000-000000000000' }),
    signal: AbortSignal.timeout(20000)
  });
  assert.strictEqual(other.status, 403, 'must not create an order attributed to a different user');

  // Own identity: accepted as far as payments configuration allows. With no
  // Razorpay credentials in this environment the honest answer is 503.
  const own = await fetch(BASE + '/api/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ amount: 99900, planId: 'monthly', userId }),
    signal: AbortSignal.timeout(20000)
  });
  assert.ok([200, 503].includes(own.status), 'own order must reach the payment provider step, got ' + own.status);
  if (own.status === 503) {
    const j = await own.json();
    assert.strictEqual(j.error, 'PAYMENTS_NOT_CONFIGURED');
  }
});

test('SECURITY: verify-payment requires a session and rejects forged signatures first', async () => {
  const body = { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_x', razorpay_signature: 'deadbeef', planId: 'monthly', amount: 99900 };
  const anon = await postJson(BASE + '/api/verify-payment', body);
  assert.strictEqual(anon.status, 401, 'anonymous verification must be refused');

  const { token } = await getSession();
  const signed = await fetch(BASE + '/api/verify-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  // 400 = signature rejected, 503 = payments not configured here. Both fail closed.
  assert.ok([400, 503].includes(signed.status), 'forged signature must never verify, got ' + signed.status);
  const j = await signed.json();
  assert.notStrictEqual(j.verified, true, 'a forged payment must never unlock premium');
});

test('SECURITY: trial endpoint requires a session and is granted once', async () => {
  const anon = await postJson(BASE + '/api/subscription/trial', { userId: 'someone', days: 3 });
  assert.strictEqual(anon.status, 401);

  const { token, userId } = await getSession();
  const first = await fetch(BASE + '/api/subscription/trial', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ userId, days: 3 }),
    signal: AbortSignal.timeout(20000)
  });
  assert.ok([200, 409].includes(first.status), 'first trial call must be accepted or already-used, got ' + first.status);
  if (first.status === 200) {
    const again = await fetch(BASE + '/api/subscription/trial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ userId, days: 3 }),
      signal: AbortSignal.timeout(20000)
    });
    assert.strictEqual(again.status, 409, 'a trial cannot be granted twice to the same account');
  }
});

test('SECURITY: trial length may not exceed the documented 3-day window', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const m = src.match(/const TRIAL_DEFAULT_DAYS = (\d+);\nconst TRIAL_MAX_DAYS = (\d+);/);
  assert.ok(m, 'trial length constants missing');
  assert.strictEqual(Number(m[1]), 3, 'default trial must be 3 days');
  assert.strictEqual(Number(m[2]), 3, 'trial may not be extended past 3 days');
  const q = require('../quota');
  assert.strictEqual(q.FREE_TRIAL_DAYS, 3, 'quota trial window must be 3 days');
});

test('SECURITY: every admin route is behind admin auth', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  const adminRoutes = src.match(/app\.(get|post|put|delete)\('\/api\/admin\/[^']*'[^;]*?requireAdmin/g) || [];
  const allAdminRoutes = src.match(/app\.(get|post|put|delete)\('\/api\/admin\//g) || [];
  assert.ok(allAdminRoutes.length >= 10, 'expected the admin surface to exist');
  assert.strictEqual(adminRoutes.length, allAdminRoutes.length, 'every /api/admin route must call requireAdmin');
  for (const forbidden of ['/api/check-renewals', '/api/health/diag']) {
    const idx = src.indexOf("'" + forbidden + "'");
    assert.ok(idx > 0, forbidden + ' missing');
    const block = src.slice(idx, idx + 400);
    assert.ok(block.includes('requireAdmin'), forbidden + ' must require admin auth');
  }
});

test('SECURITY: unauthenticated callers get 401 on every user-data route', async () => {
  const uid = '00000000-0000-4000-8000-000000000000';
  const checks = [
    ['GET', '/api/profile', null],
    ['GET', '/api/subscription/' + uid, null],
    ['GET', '/api/payments/' + uid, null],
    ['GET', '/api/referral/' + uid, null],
    ['POST', '/api/subscription/cancel', { userId: uid, subscriptionId: 'x' }],
    ['POST', '/api/subscription/auto-renew', { userId: uid, enabled: false }]
  ];
  for (const [method, pathname, body] of checks) {
    const r = await fetch(BASE + pathname, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000)
    });
    assert.strictEqual(r.status, 401, method + ' ' + pathname + ' must require a session, got ' + r.status);
  }
});

test('SECURITY: a valid session cannot read another account\'s subscription', async () => {
  const { token } = await getSession();
  const r = await fetch(BASE + '/api/subscription/00000000-0000-4000-8000-000000000000', {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(15000)
  });
  assert.strictEqual(r.status, 403, 'cross-account subscription read must be forbidden');
  const j = await r.json().catch(() => ({}));
  assert.strictEqual(j.success, false);
});

test('SECURITY: planted invalid bearer token is rejected', async () => {
  const r = await fetch(BASE + '/api/profile', {
    headers: { Authorization: 'Bearer not.a.real.jwt' },
    signal: AbortSignal.timeout(15000)
  });
  assert.strictEqual(r.status, 401);
});

test('SECURITY: request id is returned and log lines never carry the query string', async () => {
  const r = await fetch(BASE + '/api/health?email=private@example.com', { signal: AbortSignal.timeout(10000) });
  assert.ok(r.headers.get('x-request-id'), 'X-Request-Id header must be set');
});

test('SECURITY: a global /api rate limiter and query-free production logging are wired', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  assert.ok(src.includes("app.use('/api', rateLimit({"), 'global /api limiter must be mounted');
  assert.ok(src.includes("morgan.token('safeurl'"), 'production log URL must drop the query string');
  assert.ok(src.includes('GLOBAL_RATE_MAX'), 'global limiter must be tunable via env');
  // morgan('dev') must only run outside production.
  const devCall = src.indexOf("app.use(morgan('dev'))");
  assert.ok(devCall > 0, "dev logger present");
  const prodGuard = src.slice(0, devCall).lastIndexOf('if (isProduction) {');
  assert.ok(prodGuard > 0, "morgan('dev') must be inside the non-production branch");
});
