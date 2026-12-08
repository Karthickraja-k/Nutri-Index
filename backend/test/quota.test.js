'use strict';
// ============================================================================
// Quota system tests — run with: node --test test/   (from server/)
//
// Tests server/quota.js (the extracted quota logic) AND the real route
// handlers from createQuotaRouter, served by a plain express app on an
// ephemeral port and exercised with node's fetch. The Supabase client is a
// fake with the exact query-builder surface quota.js uses (from/select/eq/
// maybeSingle/upsert/delete + rpc). The clock is injected, so "daily reset"
// is tested by advancing a mocked now() past midnight in the quota timezone.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const express = require('express');
const quota = require('../quota');

// ---------- fake supabase ----------
// state: { users: {id: row}, subscriptions: [rows], counters: { 'user|date': row } }
function createFakeSupabase(state, opts) {
  const now = (opts && opts.now) || (() => new Date());
  const rpcMissing = !!(opts && opts.rpcMissing);

  class FakeQuery {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.op = 'select';
      this.payload = null;
      this.upsertOpts = null;
    }
    select() { return this; }
    eq(col, val) { this.filters.push([col, val, 'eq']); return this; }
    gte(col, val) { this.filters.push([col, val, 'gte']); return this; }
    lt(col, val) { this.filters.push([col, val, 'lt']); return this; }
    order(col, o) {
      this.ordered = { col, asc: !!(o && o.ascending) };
      return this;
    }
    limit(n) { this.limitN = n; return this; }
    upsert(row, o) { this.op = 'upsert'; this.payload = row; this.upsertOpts = o; return this; }
    insert(row) { this.op = 'insert'; this.payload = row; return this; }
    delete() { this.op = 'delete'; return this; }
    _rows() {
      if (this.table === 'users') return Object.values(state.users);
      if (this.table === 'subscriptions') return state.subscriptions;
      if (this.table === 'usage_counters') return Object.values(state.counters);
      if (this.table === 'system_logs') return state.logs || [];
      return [];
    }
    _matches(row) {
      return this.filters.every(([c, v, op]) => {
        if (op === 'gte') return String(row[c]) >= String(v);
        if (op === 'lt') return String(row[c]) < String(v);
        return String(row[c]) === String(v);
      });
    }
    _exec() {
      if (this.table === 'usage_counters' && opts && opts.countersMissing) {
        return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.usage_counters' in the schema cache" } };
      }
      if (this.op === 'insert') {
        if (this.table === 'system_logs') {
          if (!state.logs) state.logs = [];
          state.logs.push(this.payload);
        }
        return { data: [this.payload], error: null };
      }
      if (this.op === 'upsert') {
        const key = this.payload.user_id + '|' + this.payload.usage_date;
        state.counters[key] = Object.assign({}, state.counters[key] || {}, this.payload);
        return { data: [this.payload], error: null };
      }
      if (this.op === 'delete') {
        if (this.table === 'system_logs') {
          state.logs = (state.logs || []).filter((r) => !this._matches(r));
          return { data: null, error: null };
        }
        for (const [k, row] of Object.entries(state.counters)) {
          if (this._matches(row)) delete state.counters[k];
        }
        return { data: null, error: null };
      }
      const rows = this._rows().filter((r) => this._matches(r));
      if (this.ordered) {
        rows.sort((a, b) => {
          const av = String(a[this.ordered.col]), bv = String(b[this.ordered.col]);
          return this.ordered.asc ? (av < bv ? -1 : av > bv ? 1 : 0) : (av > bv ? -1 : av < bv ? 1 : 0);
        });
      }
      if (typeof this.limitN === 'number') rows.splice(this.limitN);
      return { data: rows, error: null };
    }
    maybeSingle() {
      const res = this._exec();
      return Promise.resolve({ data: (res.data && res.data[0]) || null, error: res.error });
    }
    single() {
      const res = this._exec();
      return Promise.resolve({ data: (res.data && res.data[0]) || null, error: res.error });
    }
    then(resolve, reject) { return Promise.resolve(this._exec()).then(resolve, reject); }
  }

  return {
    from(table) { return new FakeQuery(table); },
    async rpc(name, args) {
      if (rpcMissing) {
        return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + name + ' in the schema cache' } };
      }
      const tz = args.p_timezone || 'Asia/Kolkata';
      const date = quota.todayInTz(tz, now());
      const key = args.p_user_id + '|' + date;
      const cur = Object.assign({ user_id: args.p_user_id, usage_date: date }, state.counters[key] || { scans: 0, ai_analyses: 0, ai_proxy_calls: 0 });
      if (name === 'increment_daily_usage') {
        if (args.p_kind === 'scan') cur.scans = (cur.scans || 0) + 1;
        else if (args.p_kind === 'ai') cur.ai_analyses = (cur.ai_analyses || 0) + 1;
        else return { data: null, error: { message: 'invalid usage kind: ' + args.p_kind } };
        state.counters[key] = cur;
        return { data: { usage_date: date, scans: cur.scans || 0, ai_analyses: cur.ai_analyses || 0 }, error: null };
      }
      if (name === 'increment_ai_proxy') {
        cur.ai_proxy_calls = (cur.ai_proxy_calls || 0) + 1;
        state.counters[key] = cur;
        return { data: { usage_date: date, ai_proxy_calls: cur.ai_proxy_calls }, error: null };
      }
      if (name === 'decrement_daily_usage') {
        if (args.p_kind === 'scan') cur.scans = Math.max(0, (cur.scans || 0) - 1);
        else if (args.p_kind === 'ai') cur.ai_analyses = Math.max(0, (cur.ai_analyses || 0) - 1);
        else return { data: null, error: { message: 'invalid usage kind: ' + args.p_kind } };
        state.counters[key] = cur;
        return { data: { usage_date: date, scans: cur.scans || 0, ai_analyses: cur.ai_analyses || 0 }, error: null };
      }
      if (name === 'get_daily_usage') {
        return { data: { usage_date: date, scans: cur.scans || 0, ai_analyses: cur.ai_analyses || 0, ai_proxy_calls: cur.ai_proxy_calls || 0 }, error: null };
      }
      return { data: null, error: { message: 'unknown rpc ' + name } };
    }
  };
}

// ---------- test harness: express app + ephemeral port ----------
// Auth middleware fakes JWT verification: `Authorization: Bearer <userId>`
// makes req.authUserId = <userId>, mirroring requireAuthStrict's contract.
async function startApp(state, opts) {
  const clock = { now: (opts && opts.now) || (() => new Date()) };
  const supabase = createFakeSupabase(state, { now: () => clock.now(), rpcMissing: opts && opts.rpcMissing, countersMissing: opts && opts.countersMissing });
  const service = quota.createQuotaService({
    supabase,
    timezone: 'Asia/Kolkata',
    now: () => clock.now(),
    warn: () => {} // silence the RPC-missing warning in tests
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const m = /^Bearer\s+(.+)$/i.exec(req.get('Authorization') || '');
    req.authUserId = m ? m[1].trim() : null;
    next();
  });
  app.use(quota.createQuotaRouter({
    service,
    requireAuth: (req, res, next) => req.authUserId ? next() : res.status(401).json({ ok: false, code: 'UNAUTHORIZED' }),
    rateLimit: () => (req, res, next) => next(), // disable limiter noise in tests
    isProduction: opts && opts.isProduction === true
  }));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    base, clock,
    async call(method, path, { user, body, query } = {}) {
      const url = base + path + (query ? '?' + new URLSearchParams(query) : '');
      const res = await fetch(url, {
        method,
        headers: Object.assign({ 'Content-Type': 'application/json' }, user ? { Authorization: 'Bearer ' + user } : {}),
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      let json = null;
      try { json = await res.json(); } catch (_e) { /* non-JSON */ }
      return { status: res.status, body: json };
    },
    close: () => new Promise((r) => server.close(r))
  };
}

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const iso = (d) => d.toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 86400000);
const daysAhead = (n) => new Date(Date.now() + n * 86400000);

function freshState() {
  return { users: {}, subscriptions: [], counters: {}, logs: [] };
}

// ---------- tests ----------

test('free user: 3 scans allowed, 4th returns 429 SCAN_LIMIT', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    for (let i = 1; i <= 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200, 'scan ' + i + ' should pass');
      assert.strictEqual(r.body.ok, true);
      assert.strictEqual(r.body.remaining.scans, 3 - i);
    }
    const r4 = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r4.status, 429);
    assert.strictEqual(r4.body.ok, false);
    assert.strictEqual(r4.body.code, 'SCAN_LIMIT');
    assert.strictEqual(typeof r4.body.resetsAt, 'string');
  } finally { await app.close(); }
});

test('free user: 3 AI analyses allowed, 4th returns 429 AI_LIMIT', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    for (let i = 1; i <= 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'ai' } });
      assert.strictEqual(r.status, 200, 'ai ' + i + ' should pass');
    }
    const r4 = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'ai' } });
    assert.strictEqual(r4.status, 429);
    assert.strictEqual(r4.body.code, 'AI_LIMIT');
  } finally { await app.close(); }
});

test('trial expired: consume returns 402 TRIAL_EXPIRED', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(10)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r.status, 402);
    assert.strictEqual(r.body.ok, false);
    assert.strictEqual(r.body.code, 'TRIAL_EXPIRED');
    assert.strictEqual(typeof r.body.trialEndsAt, 'string');
  } finally { await app.close(); }
});

test('trial_end_date column overrides created_at for the trial window', async () => {
  const state = freshState();
  // created 10 days ago, but trial explicitly extended 2 days into the future
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(10)), trial_end_date: iso(daysAhead(2)) };
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
  } finally { await app.close(); }
});

test('paid user: consume returns unlimited and writes no counter', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  state.subscriptions.push({ user_id: U1, status: 'active', end_date: iso(daysAhead(30)) });
  const app = await startApp(state);
  try {
    for (let i = 0; i < 5; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.body.unlimited, true);
    }
    assert.strictEqual(Object.keys(state.counters).length, 0, 'paid users must not consume counter rows');
  } finally { await app.close(); }
});

test('active trial subscription is NOT a paid entitlement', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: iso(daysAhead(2)) };
  // Exactly the row createTrialSubscription() writes: server-enforced trial,
  // future end_date, plan_id='trial'. It must NOT unlock unlimited access.
  state.subscriptions.push({
    user_id: U1, status: 'active', plan_id: 'trial',
    razorpay_subscription_id: 'trial-' + U1, end_date: iso(daysAhead(2))
  });
  const app = await startApp(state);
  try {
    for (let i = 1; i <= 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200, 'trial scan ' + i + ' should pass');
      assert.notStrictEqual(r.body.unlimited, true, 'trial must never be unlimited');
    }
    const r4 = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r4.status, 429);
    assert.strictEqual(r4.body.code, 'SCAN_LIMIT');
  } finally { await app.close(); }
});

test('explicit paid plan id remains unlimited after trial exclusion', async () => {
  const state = freshState();
  state.users[U2] = { id: U2, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  state.subscriptions.push({ user_id: U2, status: 'active', plan_id: 'monthly', end_date: iso(daysAhead(30)) });
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { user: U2, body: { kind: 'ai' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.unlimited, true);
    assert.strictEqual(Object.keys(state.counters).length, 0, 'paid users must not consume counter rows');
  } finally { await app.close(); }
});

test('admin role is treated as paid/unlimited', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'admin', created_at: iso(daysAgo(100)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.unlimited, true);
  } finally { await app.close(); }
});

test('body.userId different from JWT sub returns 403', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  state.users[U2] = { id: U2, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan', userId: U2 } });
    assert.strictEqual(r.status, 403);
    assert.strictEqual(r.body.ok, false);
    // and no counter was written for anyone
    assert.strictEqual(Object.keys(state.counters).length, 0);
  } finally { await app.close(); }
});

test('query.userId different from JWT sub returns 403 on GET /api/quota', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('GET', '/api/quota', { user: U1, query: { userId: U2 } });
    assert.strictEqual(r.status, 403);
  } finally { await app.close(); }
});

test('unauthenticated consume returns 401', async () => {
  const state = freshState();
  const app = await startApp(state);
  try {
    const r = await app.call('POST', '/api/quota/consume', { body: { kind: 'scan' } });
    assert.strictEqual(r.status, 401);
  } finally { await app.close(); }
});

test('invalid kind returns 400 INVALID_KIND', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    for (const kind of ['banana', 42, {}, null, 'SCAN', '']) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind } });
      assert.strictEqual(r.status, 400, 'kind=' + JSON.stringify(kind) + ' should be 400');
      assert.strictEqual(r.body.code, 'INVALID_KIND');
    }
    assert.strictEqual(Object.keys(state.counters).length, 0);
  } finally { await app.close(); }
});

test('daily reset: limits free up again after midnight in the quota timezone', async () => {
  const state = freshState();
  // 2026-10-28 04:00 IST — same local day all the way to 01:29 UTC next day
  let current = new Date('2026-10-28T04:00:00+05:30');
  state.users[U1] = { id: U1, role: 'user', created_at: iso(new Date('2026-10-27T10:00:00+05:30')), trial_end_date: null };
  const app = await startApp(state, { now: () => current });
  try {
    for (let i = 0; i < 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200);
    }
    const blocked = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(blocked.status, 429);
    assert.strictEqual(blocked.body.code, 'SCAN_LIMIT');
    const state1 = await app.call('GET', '/api/quota', { user: U1 });
    // Note: the 4th (blocked) call still incremented the counter by design —
    // the increment happens before the limit check and the daily reset bounds
    // the overshoot, so scans reads 4 here.
    assert.strictEqual(state1.body.used.scans, 4);

    // advance to 23:59:59 IST — still the same quota day, still blocked
    current = new Date('2026-10-28T23:59:59+05:30');
    const stillBlocked = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(stillBlocked.status, 429);

    // 00:00:01 IST next day — quota is fresh again
    current = new Date('2026-10-29T00:00:01+05:30');
    const fresh = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(fresh.status, 200, 'new IST day should reset the quota');
    assert.strictEqual(fresh.body.used.scans, 1);

    // resetsAt reported on day 1 must equal 2026-10-29T00:00:00+05:30
    current = new Date('2026-10-28T04:00:00+05:30');
    const q = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(new Date(q.body.resetsAt).getTime(), new Date('2026-10-29T00:00:00+05:30').getTime());
  } finally { await app.close(); }
});

test('GET /api/quota shape for a free trial user', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.isPaid, false);
    assert.strictEqual(r.body.trialActive, true);
    assert.strictEqual(r.body.trialExpired, undefined);
    assert.deepStrictEqual(r.body.limits, { scansPerDay: 3, aiPerDay: 3 });
    assert.deepStrictEqual(r.body.used, { scans: 0, ai: 0 });
    assert.deepStrictEqual(r.body.remaining, { scans: 3, ai: 3 });
    assert.strictEqual(r.body.timezone, 'Asia/Kolkata');
    assert.strictEqual(typeof r.body.serverTime, 'string');
    assert.strictEqual(typeof r.body.trialDaysRemaining, 'number');
    assert.ok(r.body.trialDaysRemaining >= 2 && r.body.trialDaysRemaining <= 3, 'trialDaysRemaining ~3, got ' + r.body.trialDaysRemaining);
  } finally { await app.close(); }
});

test('GET /api/quota for expired trial reports trialExpired and zero remaining', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(10)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const r = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.trialActive, false);
    assert.strictEqual(r.body.trialExpired, true);
    assert.deepStrictEqual(r.body.remaining, { scans: 0, ai: 0 });
  } finally { await app.close(); }
});

test('GET /api/quota for paid user reports null limits/used/remaining', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  state.subscriptions.push({ user_id: U1, status: 'active', end_date: iso(daysAhead(30)) });
  const app = await startApp(state);
  try {
    const r = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.isPaid, true);
    assert.strictEqual(r.body.limits, null);
    assert.strictEqual(r.body.used, null);
    assert.strictEqual(r.body.remaining, null);
  } finally { await app.close(); }
});

test('expired (non-future) subscription does not count as paid', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(10)), trial_end_date: null };
  state.subscriptions.push({ user_id: U1, status: 'active', end_date: iso(daysAgo(1)) });
  const app = await startApp(state);
  try {
    const r = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(r.body.isPaid, false);
  } finally { await app.close(); }
});

test('non-atomic fallback (RPC missing): quotas still enforced', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state, { rpcMissing: true });
  try {
    for (let i = 1; i <= 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200, 'fallback scan ' + i + ' should pass');
      assert.strictEqual(r.body.remaining.scans, 3 - i);
    }
    const r4 = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r4.status, 429);
    assert.strictEqual(r4.body.code, 'SCAN_LIMIT');
  } finally { await app.close(); }
});

test('append-only system_logs fallback (RPC + counters missing): quotas still enforced', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state, { rpcMissing: true, countersMissing: true });
  try {
    for (let i = 1; i <= 3; i++) {
      const r = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
      assert.strictEqual(r.status, 200, 'log fallback scan ' + i + ' should pass');
      assert.strictEqual(r.body.remaining.scans, 3 - i);
    }
    const r4 = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(r4.status, 429);
    assert.strictEqual(r4.body.code, 'SCAN_LIMIT');
    // The rejected 4th scan must be compensated, not counted.
    assert.strictEqual((state.logs || []).filter((e) => e.action === 'quota_scan').length, 3);

    const q = await app.call('GET', '/api/quota', { user: U1 });
    assert.strictEqual(q.body.used.scans, 3);
    assert.strictEqual(q.body.remaining.scans, 0);
  } finally { await app.close(); }
});

test('refund() restores an AI unit on the append-only fallback', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const supabase = createFakeSupabase(state, { rpcMissing: true, countersMissing: true });
  const svc = quota.createQuotaService({ supabase, timezone: 'Asia/Kolkata', now: () => new Date(), warn: () => {} });
  for (let i = 0; i < 3; i++) {
    const r = await svc.consume(U1, 'ai');
    assert.strictEqual(r.status, 200, 'ai ' + (i + 1) + ' should pass');
  }
  const blocked = await svc.consume(U1, 'ai');
  assert.strictEqual(blocked.status, 429);
  assert.strictEqual(blocked.body.code, 'AI_LIMIT');
  // A failed provider call refunds the unit it took: the user gets it back.
  assert.strictEqual(await svc.refund(U1, 'ai'), true);
  assert.strictEqual((state.logs || []).filter((e) => e.action === 'quota_ai').length, 2);
  const again = await svc.consume(U1, 'ai');
  assert.strictEqual(again.status, 200);
  assert.strictEqual(again.body.used.ai, 3);
});

test('refund() decrements the atomic usage counter when the RPC exists', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const supabase = createFakeSupabase(state, {});
  const svc = quota.createQuotaService({ supabase, timezone: 'Asia/Kolkata', now: () => new Date(), warn: () => {} });
  const first = await svc.consume(U1, 'ai');
  assert.strictEqual(first.status, 200);
  assert.strictEqual(first.body.used.ai, 1);
  assert.strictEqual(await svc.refund(U1, 'ai'), true);
  const usage = await svc.getUsage(U1);
  assert.strictEqual(usage.ai_analyses, 0, 'refunded AI unit must not remain charged');
});

test('system_logs fallback resets on the next IST midnight', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const clock = { now: new Date('2026-10-28T20:00:00+05:30') };
  const app = await startApp(state, { rpcMissing: true, countersMissing: true, now: () => clock.now });
  try {
    for (let i = 0; i < 3; i++) await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    const blocked = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(blocked.status, 429);

    clock.now = new Date('2026-10-29T00:01:00+05:30');
    const fresh = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(fresh.status, 200, 'new IST day should reset the log-based quota');
    assert.strictEqual(fresh.body.used.scans, 1);
  } finally { await app.close(); }
});

test('reset-test clears today\'s counters (non-production only)', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    for (let i = 0; i < 3; i++) await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    const blocked = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(blocked.status, 429);
    const reset = await app.call('POST', '/api/quota/reset-test', { user: U1 });
    assert.strictEqual(reset.status, 200);
    assert.strictEqual(reset.body.ok, true);
    const again = await app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } });
    assert.strictEqual(again.status, 200);
    assert.strictEqual(again.body.used.scans, 1);
  } finally { await app.close(); }
});

test('reset-test is not mounted when isProduction', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state, { isProduction: true });
  try {
    const r = await app.call('POST', '/api/quota/reset-test', { user: U1 });
    assert.strictEqual(r.status, 404);
  } finally { await app.close(); }
});

test('service.consume is concurrency-safe via the atomic RPC (5 parallel scans)', async () => {
  const state = freshState();
  state.users[U1] = { id: U1, role: 'user', created_at: iso(daysAgo(1)), trial_end_date: null };
  const app = await startApp(state);
  try {
    const results = await Promise.all(Array.from({ length: 5 }, () =>
      app.call('POST', '/api/quota/consume', { user: U1, body: { kind: 'scan' } })));
    const ok = results.filter((r) => r.status === 200);
    const limited = results.filter((r) => r.status === 429);
    assert.strictEqual(ok.length + limited.length, 5);
    // exactly 3 succeed; the atomic RPC means counters never lose increments
    assert.strictEqual(ok.length, 3);
    assert.strictEqual(limited.length, 2);
    assert.strictEqual(state.counters[U1 + '|' + quota.todayInTz('Asia/Kolkata', new Date())].scans, 5);
  } finally { await app.close(); }
});

test('timezone helpers: nextMidnightIso and todayInTz respect the timezone', () => {
  const d = new Date('2026-10-28T18:30:00Z'); // 2026-10-29 00:00 IST
  assert.strictEqual(quota.todayInTz('Asia/Kolkata', d), '2026-10-29');
  assert.strictEqual(quota.todayInTz('UTC', d), '2026-10-28');
  assert.strictEqual(quota.nextMidnightIso('Asia/Kolkata', new Date('2026-10-28T04:00:00+05:30')), '2026-10-28T18:30:00.000Z');
  assert.strictEqual(quota.nextMidnightIso('UTC', new Date('2026-10-28T04:00:00Z')), '2026-10-29T00:00:00.000Z');
});
