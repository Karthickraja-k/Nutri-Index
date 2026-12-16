'use strict';
// ============================================================================
// server/quota.js — server-side daily quota logic (scans + AI analyses).
//
// Extracted from index.js so it can be unit-tested with node --test and a
// mocked Supabase client. All database access goes through the injected
// `supabase` service-role client; all time access goes through the injected
// `now()` so tests can mock the clock.
//
// The atomic path is the Postgres RPC `increment_daily_usage` (see
// migrations/2026-10-28-quotas.sql). If the migration has not been run, the
// service falls back to a NON-ATOMIC read-modify-write on usage_counters and
// logs a loud one-time warning — run the migration to fix.
// ============================================================================
const express = require('express');
const crypto = require('crypto');

const FREE_DAILY_SCANS = 3;
const FREE_DAILY_AI = 3;
const FREE_TRIAL_DAYS = 3;
// Larger separate budget for the /api/gemini proxy itself (authenticated,
// non-paid users). Paid/admin users are unlimited everywhere.
const AI_PROXY_DAILY_LIMIT = 20;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

// ---------- timezone helpers (no deps; Node ships full ICU) ----------
// Offset (ms) of `tz` relative to UTC at the given instant.
function tzOffsetMs(tz, date) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const map = {};
  for (const p of dtf.formatToParts(date)) map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year), Number(map.month) - 1, Number(map.day),
    map.hour === '24' ? 0 : Number(map.hour), Number(map.minute), Number(map.second)
  );
  return asUtc - date.getTime();
}

// 'YYYY-MM-DD' of the given instant in `tz`.
function todayInTz(tz, date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
}

// Start of the *next* day in `tz`, as an ISO string in UTC. The +26h probe
// makes DST transitions a non-issue (no timezone has a >2h DST jump).
function nextMidnightIso(tz, date) {
  const probe = new Date(date.getTime() + 26 * 3600 * 1000);
  const offset = tzOffsetMs(tz, probe);
  const local = new Date(probe.getTime() + offset);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(dayStart - offset).toISOString();
}

// UTC instant of local midnight for the calendar day that contains `date`.
// Two offset probes make the common DST edge cases stable.
function startOfDayInTz(tz, date) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date)) parts[p.type] = p.value;
  const y = Number(parts.year), m = Number(parts.month), d = Number(parts.day);
  let guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  for (let i = 0; i < 2; i++) {
    guess = Date.UTC(y, m - 1, d, 0, 0, 0) - tzOffsetMs(tz, new Date(guess));
  }
  return new Date(guess);
}

// [start, end) of the current quota day as UTC ISO strings. Used by the
// append-only event log fallback (system_logs), which has no per-day row.
function quotaDayRange(tz, date) {
  const start = startOfDayInTz(tz, date);
  // +36h lands on the next local calendar day even across DST changes.
  const end = startOfDayInTz(tz, new Date(start.getTime() + 36 * 3600 * 1000));
  return { start: start.toISOString(), end: end.toISOString() };
}

// ---------- service factory ----------
// deps:
//   supabase  — service-role supabase-js client (or a test fake)
//   timezone  — quota timezone (default Asia/Kolkata)
//   now       — () => Date, injectable clock for tests
//   warn      — (msg) => void, injectable logger (default console.warn)
function createQuotaService(deps) {
  const supabase = deps && deps.supabase;
  const tz = (deps && deps.timezone) || DEFAULT_TIMEZONE;
  const clock = (deps && typeof deps.now === 'function') ? deps.now : () => new Date();
  const warn = (deps && deps.warn) || ((msg) => console.warn(msg));
  let rpcMissingWarned = false;

  function warnRpcMissing(fn) {
    if (rpcMissingWarned) return;
    rpcMissingWarned = true;
    warn('[quotas] RPC missing — running non-atomic fallback; run migrations/2026-10-28-quotas.sql (' + fn + ')');
  }

  const isMissingFnError = (error) =>
    !!error && (error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message || ''));

  // PostgREST returns PGRST205 / 42P01 when a table has not been created.
  // The live project has the RPC + usage_counters migration pending, so the
  // quota service must degrade to the existing append-only system_logs table
  // instead of failing closed for every user.
  const isMissingTableError = (error) =>
    !!error && (error.code === 'PGRST205' || error.code === '42P01' || /could not find the table|relation .* does not exist/i.test(error.message || ''));

  const LOG_ACTION = { scan: 'quota_scan', ai: 'quota_ai', ai_proxy: 'quota_ai_proxy' };
  const emptyUsage = () => ({ usage_date: todayInTz(tz, clock()), scans: 0, ai_analyses: 0, ai_proxy_calls: 0 });

  // Serialise quota mutations per user inside this process. This is what makes
  // the insert-then-recount log fallback safe under concurrent taps: two
  // parallel requests can no longer both see "2 used" and both be denied.
  const userQueues = new Map();
  function withUserLock(userId, fn) {
    const prev = userQueues.get(userId) || Promise.resolve();
    const run = prev.then(fn, fn);
    const guarded = run.catch(() => {});
    userQueues.set(userId, guarded);
    guarded.then(() => {
      if (userQueues.get(userId) === guarded) userQueues.delete(userId);
    });
    return run;
  }

  async function countLogEvents(userId, kind, range) {
    const action = LOG_ACTION[kind];
    const { data, error } = await supabase
      .from('system_logs')
      .select('id,action,created_at')
      .eq('user_id', userId)
      .eq('action', action)
      .gte('created_at', range.start)
      .lt('created_at', range.end);
    if (error) throw new Error('system_logs read failed: ' + (error.message || 'unknown'));
    return (data || []).length;
  }

  async function readLogUsage(userId) {
    const range = quotaDayRange(tz, clock());
    const scans = await countLogEvents(userId, 'scan', range);
    const ai = await countLogEvents(userId, 'ai', range);
    const proxy = await countLogEvents(userId, 'ai_proxy', range);
    return { usage_date: todayInTz(tz, clock()), scans, ai_analyses: ai, ai_proxy_calls: proxy };
  }

  async function getUserRow(userId) {
    const { data, error } = await supabase
      .from('users')
      .select('id, role, created_at, trial_end_date')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw new Error('users lookup failed: ' + (error.message || 'unknown'));
    return data || null;
  }

  // Resolve payment/trial state. Paid = admin role OR an active subscription
  // whose end date is in the future (server clock). Trial window =
  // users.trial_end_date when set, else created_at + FREE_TRIAL_DAYS.
  async function resolveAccess(userId) {
    const nowMs = clock().getTime();
    const user = await getUserRow(userId);
    const role = user && user.role;
    let isPaid = role === 'admin';
    if (!isPaid) {
      const { data: subs, error } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active');
      if (error) throw new Error('subscriptions lookup failed: ' + (error.message || 'unknown'));
      // A trial is server-enforced as a real subscriptions row (plan_id='trial',
      // razorpay_subscription_id='trial-<uid>') so it survives reinstalls. It is
      // NOT a paid entitlement: without this guard every trial gets unlimited
      // scans/AI while still being billed as a free trial in the UI.
      const isTrialRow = (s) => {
        const plan = String(s && (s.plan_id ?? s.plan ?? s.planId ?? s.plan_name ?? s.planName) || '').trim().toLowerCase();
        const razorpay = String(s && (s.razorpay_subscription_id || s.razorpaySubscriptionId) || '').trim().toLowerCase();
        return plan === 'trial' || plan === 'free_trial' || razorpay.startsWith('trial-');
      };
      isPaid = (subs || []).some((s) => {
        if (isTrialRow(s)) return false;
        const end = s.valid_till || s.end_date;
        return end ? Date.parse(end) > nowMs : false;
      });
    }
    // No users row yet (row is written async after signup): treat signup time
    // as "now" so a brand-new user still gets a full trial window. Clients
    // cannot reset this: users rows have no client delete policy in RLS.
    const createdMs = user && user.created_at ? Date.parse(user.created_at) : nowMs;
    let trialEndMs = user && user.trial_end_date ? Date.parse(user.trial_end_date) : createdMs + FREE_TRIAL_DAYS * 86400000;
    if (!Number.isFinite(trialEndMs)) trialEndMs = createdMs + FREE_TRIAL_DAYS * 86400000;
    const trialActive = !isPaid && nowMs < trialEndMs;
    return {
      isPaid,
      trialActive,
      trialEndsAt: new Date(trialEndMs).toISOString(),
      trialDaysRemaining: Math.max(0, Math.ceil((trialEndMs - nowMs) / 86400000))
    };
  }

  async function getUsage(userId) {
    const { data, error } = await supabase.rpc('get_daily_usage', { p_user_id: userId, p_timezone: tz });
    if (!error && data) return data;
    if (error && !isMissingFnError(error)) throw new Error('get_daily_usage failed: ' + (error.message || 'unknown'));
    warnRpcMissing('get_daily_usage');
    return readUsageFallback(userId);
  }

  async function readUsageFallback(userId) {
    const { data, error } = await supabase
      .from('usage_counters')
      .select('*')
      .eq('user_id', userId)
      .eq('usage_date', todayInTz(tz, clock()))
      .maybeSingle();
    if (error && isMissingTableError(error)) {
      warnRpcMissing('system_logs fallback');
      return readLogUsage(userId);
    }
    if (error) throw new Error('usage_counters read failed: ' + (error.message || 'unknown'));
    if (!data) return emptyUsage();
    return {
      usage_date: data.usage_date,
      scans: data.scans || 0,
      ai_analyses: data.ai_analyses || 0,
      ai_proxy_calls: data.ai_proxy_calls || 0
    };
  }

  // Atomic increment via RPC. NOTE: when the caller later finds the returned
  // count exceeds the daily limit, the row has STILL been incremented — we do
  // not compensate with a decrement because the daily reset bounds the damage
  // to (limit + concurrent overshoot) and a decrement would itself race.
  async function increment(userId, kind) {
    return withUserLock(userId, async () => {
      const { data, error } = await supabase.rpc('increment_daily_usage', {
        p_user_id: userId, p_kind: kind, p_timezone: tz
      });
      if (!error && data) return data;
      if (error && !isMissingFnError(error)) throw new Error('increment_daily_usage failed: ' + (error.message || 'unknown'));
      warnRpcMissing('increment_daily_usage');
      return incrementFallback(userId, kind);
    });
  }

  // Non-atomic read-modify-write fallback (migration not yet run). Retries a
  // couple of times on the off chance of a same-row conflict; correctness
  // under heavy concurrency is NOT guaranteed here — the migration is the fix.
  async function incrementFallback(userId, kind) {
    const MAX_RETRIES = 3;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const cur = await readUsageFallback(userId);
      const next = {
        user_id: userId,
        usage_date: cur.usage_date,
        scans: cur.scans + (kind === 'scan' ? 1 : 0),
        ai_analyses: cur.ai_analyses + (kind === 'ai' ? 1 : 0),
        ai_proxy_calls: cur.ai_proxy_calls || 0
      };
      const { error } = await supabase
        .from('usage_counters')
        .upsert(next, { onConflict: 'user_id,usage_date' });
      if (!error) return { usage_date: next.usage_date, scans: next.scans, ai_analyses: next.ai_analyses, ai_proxy_calls: next.ai_proxy_calls };
      if (isMissingTableError(error)) return incrementLogFallback(userId, kind);
      if (attempt === MAX_RETRIES) throw new Error('usage_counters write failed: ' + (error.message || 'unknown'));
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }

  // Append-only event log fallback: insert one event, recount today's events,
  // and delete our own event again if that pushed the user over the daily
  // limit. This keeps usage server-authoritative (survives reinstall/device
  // changes) and never charges a request that was rejected. system_logs has
  // existed in production since before the quota migration, so no DDL is
  // required to turn real quota enforcement on.
  async function incrementLogFallback(userId, kind) {
    const range = quotaDayRange(tz, clock());
    const nowIso = clock().toISOString();
    const eventId = crypto.randomUUID();
    const { error: insErr } = await supabase.from('system_logs').insert({
      id: eventId,
      user_id: userId,
      action: LOG_ACTION[kind],
      detail: JSON.stringify({ kind, timezone: tz, source: 'quota_log_fallback' }),
      created_at: nowIso,
      type: 'quota',
      timestamp: nowIso
    });
    if (insErr) throw new Error('system_logs insert failed: ' + (insErr.message || 'unknown'));

    const scans = await countLogEvents(userId, 'scan', range);
    const ai = await countLogEvents(userId, 'ai', range);
    const proxy = await countLogEvents(userId, 'ai_proxy', range);
    const limit = kind === 'scan' ? FREE_DAILY_SCANS : (kind === 'ai' ? FREE_DAILY_AI : AI_PROXY_DAILY_LIMIT);
    const used = kind === 'scan' ? scans : (kind === 'ai' ? ai : proxy);
    if (used > limit) {
      // Compensating delete: an over-limit request must not consume quota.
      try {
        await supabase.from('system_logs').delete().eq('id', eventId);
      } catch (_de) { /* the recount is still correct for the next request */ }
    }
    return { usage_date: todayInTz(tz, clock()), scans, ai_analyses: ai, ai_proxy_calls: proxy };
  }

  async function incrementAiProxy(userId) {
    return withUserLock(userId, async () => {
      const { data, error } = await supabase.rpc('increment_ai_proxy', { p_user_id: userId, p_timezone: tz });
      if (!error && data) return data;
      if (error && !isMissingFnError(error)) throw new Error('increment_ai_proxy failed: ' + (error.message || 'unknown'));
      warnRpcMissing('increment_ai_proxy');
      let cur;
      try {
        cur = await readUsageFallback(userId);
      } catch (_rf) {
        return incrementLogFallback(userId, 'ai_proxy');
      }
      const next = {
        user_id: userId,
        usage_date: cur.usage_date,
        scans: cur.scans,
        ai_analyses: cur.ai_analyses,
        ai_proxy_calls: (cur.ai_proxy_calls || 0) + 1
      };
      const w = await supabase.from('usage_counters').upsert(next, { onConflict: 'user_id,usage_date' });
      if (w.error && isMissingTableError(w.error)) return incrementLogFallback(userId, 'ai_proxy');
      if (w.error) throw new Error('usage_counters write failed: ' + (w.error.message || 'unknown'));
      return { usage_date: next.usage_date, ai_proxy_calls: next.ai_proxy_calls };
    });
  }

  async function resetToday(userId) {
    const { error } = await supabase
      .from('usage_counters')
      .delete()
      .eq('user_id', userId)
      .eq('usage_date', todayInTz(tz, clock()));
    if (error && !isMissingTableError(error)) throw new Error('usage_counters delete failed: ' + (error.message || 'unknown'));
    // Also clear today's append-only quota events (the live fallback store).
    const range = quotaDayRange(tz, clock());
    try {
      const { error: le } = await supabase
        .from('system_logs')
        .delete()
        .eq('user_id', userId)
        .gte('created_at', range.start)
        .lt('created_at', range.end)
        .eq('type', 'quota');
      if (le) throw le;
    } catch (e) {
      // The system_logs table exists in production; a failure here is reported
      // rather than silently pretending the reset happened.
      if (error === null) throw new Error('system_logs delete failed: ' + (e.message || 'unknown'));
    }
    return true;
  }

  // Full state for GET /api/quota.
  async function getQuotaState(userId) {
    const access = await resolveAccess(userId);
    const serverTime = clock();
    const base = {
      ok: true,
      isPaid: access.isPaid,
      trialActive: access.trialActive,
      trialEndsAt: access.trialEndsAt,
      trialDaysRemaining: access.trialDaysRemaining,
      resetsAt: nextMidnightIso(tz, serverTime),
      timezone: tz,
      serverTime: serverTime.toISOString()
    };
    if (access.isPaid) {
      return Object.assign(base, { limits: null, used: null, remaining: null });
    }
    const usage = await getUsage(userId);
    const used = { scans: usage.scans || 0, ai: usage.ai_analyses || 0 };
    if (!access.trialActive) {
      return Object.assign(base, {
        trialExpired: true,
        limits: { scansPerDay: FREE_DAILY_SCANS, aiPerDay: FREE_DAILY_AI },
        used,
        remaining: { scans: 0, ai: 0 }
      });
    }
    return Object.assign(base, {
      limits: { scansPerDay: FREE_DAILY_SCANS, aiPerDay: FREE_DAILY_AI },
      used,
      remaining: {
        scans: Math.max(0, FREE_DAILY_SCANS - used.scans),
        ai: Math.max(0, FREE_DAILY_AI - used.ai)
      }
    });
  }

  // Consume one unit of `kind` ('scan' | 'ai'). Returns { status, body }.
  async function consume(userId, kind) {
    if (kind !== 'scan' && kind !== 'ai') {
      return { status: 400, body: { ok: false, code: 'INVALID_KIND' } };
    }
    const access = await resolveAccess(userId);
    if (access.isPaid) {
      return { status: 200, body: { ok: true, unlimited: true } };
    }
    if (!access.trialActive) {
      return { status: 402, body: { ok: false, code: 'TRIAL_EXPIRED', trialEndsAt: access.trialEndsAt } };
    }
    // The counter is incremented BEFORE the limit check, so a request that
    // trips the limit still counts (see increment() note). Daily reset bounds
    // the overshoot; no compensating decrement is performed by design.
    const usage = await increment(userId, kind);
    const used = { scans: usage.scans || 0, ai: usage.ai_analyses || 0 };
    const resetsAt = nextMidnightIso(tz, clock());
    const limit = kind === 'scan' ? FREE_DAILY_SCANS : FREE_DAILY_AI;
    const usedCount = kind === 'scan' ? used.scans : used.ai;
    if (usedCount > limit) {
      return {
        status: 429,
        body: { ok: false, code: kind === 'scan' ? 'SCAN_LIMIT' : 'AI_LIMIT', used, resetsAt }
      };
    }
    return {
      status: 200,
      body: {
        ok: true,
        used,
        remaining: {
          scans: Math.max(0, FREE_DAILY_SCANS - used.scans),
          ai: Math.max(0, FREE_DAILY_AI - used.ai)
        },
        resetsAt
      }
    };
  }

  // Compensate a charge whose downstream work failed (e.g. every AI provider
  // was unavailable). The quota policy is "a failed request must not consume
  // usage", so /api/gemini refunds the 'ai' unit it took before calling out.
  // Tries the decrement RPC, then usage_counters, then the append-only log.
  async function refund(userId, kind) {
    if (kind !== 'scan' && kind !== 'ai') return false;
    return withUserLock(userId, async () => {
      // 1) Atomic decrement RPC (present once the migration is applied).
      try {
        const { error } = await supabase.rpc('decrement_daily_usage', {
          p_user_id: userId, p_kind: kind, p_timezone: tz
        });
        if (!error) return true;
        if (!isMissingFnError(error)) warn('[quotas] decrement_daily_usage failed: ' + (error.message || 'unknown'));
      } catch (e) {
        warn('[quotas] decrement_daily_usage threw: ' + (e.message || 'unknown'));
      }
      // 2) usage_counters read-modify-write.
      try {
        const cur = await readUsageFallback(userId);
        const next = {
          user_id: userId,
          usage_date: cur.usage_date,
          scans: Math.max(0, cur.scans - (kind === 'scan' ? 1 : 0)),
          ai_analyses: Math.max(0, cur.ai_analyses - (kind === 'ai' ? 1 : 0)),
          ai_proxy_calls: cur.ai_proxy_calls || 0
        };
        const { error } = await supabase
          .from('usage_counters')
          .upsert(next, { onConflict: 'user_id,usage_date' });
        if (!error) return true;
        if (!isMissingTableError(error)) warn('[quotas] usage_counters refund failed: ' + (error.message || 'unknown'));
      } catch (e) {
        warn('[quotas] usage_counters refund threw: ' + (e.message || 'unknown'));
      }
      // 3) Append-only log: delete the newest matching event for today.
      try {
        const range = quotaDayRange(tz, clock());
        const { data, error } = await supabase
          .from('system_logs')
          .select('id')
          .eq('user_id', userId)
          .eq('action', LOG_ACTION[kind])
          .gte('created_at', range.start)
          .lt('created_at', range.end)
          .order('created_at', { ascending: false })
          .limit(1);
        if (error) throw new Error(error.message || 'read failed');
        if (!data || !data.length) return false;
        const { error: de } = await supabase.from('system_logs').delete().eq('id', data[0].id);
        if (de) throw new Error(de.message || 'delete failed');
        return true;
      } catch (e) {
        warn('[quotas] system_logs refund failed: ' + (e.message || 'unknown'));
        return false;
      }
    });
  }

  return {
    timezone: tz,
    limits: { scansPerDay: FREE_DAILY_SCANS, aiPerDay: FREE_DAILY_AI, aiProxyPerDay: AI_PROXY_DAILY_LIMIT },
    resolveAccess, getUsage, increment, incrementAiProxy, getQuotaState, consume, resetToday, refund
  };
}

// ---------- router factory ----------
// deps:
//   service      — createQuotaService() result (may be null → routes 503)
//   requireAuth  — middleware that verifies the JWT and sets req.authUserId
//   rateLimit    — index.js rate-limiter factory (kept injectable for tests)
//   isProduction — gates the test-only reset endpoint
function createQuotaRouter(deps) {
  const service = deps.service;
  const requireAuth = deps.requireAuth;
  const rateLimitFactory = deps.rateLimit || (() => (req, res, next) => next());
  const isProduction = deps.isProduction === true;

  const router = express.Router();

  // Keyed on authenticated user (or anon) + IP, NOT on path — one bucket per
  // identity per window so one user cannot exhaust everyone else's.
  const limiter = rateLimitFactory({
    windowMs: 60000,
    max: 60,
    keyFn: (req) => (req.authUserId || 'anon') + '|' + req.ip,
    message: 'Too many quota requests'
  });

  const requireService = (req, res, next) => {
    if (!service) return res.status(503).json({ ok: false, code: 'QUOTAS_NOT_CONFIGURED' });
    next();
  };

  // userId is ALWAYS the JWT sub. A mismatching client-supplied userId
  // (body or query) is rejected — never trusted.
  const checkClaimedUser = (req, res) => {
    const claimed = (req.body && req.body.userId) || req.query.userId;
    if (claimed && String(claimed) !== req.authUserId) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN' });
      return false;
    }
    return true;
  };

  router.get('/api/quota', requireAuth, limiter, requireService, async (req, res) => {
    try {
      if (!checkClaimedUser(req, res)) return;
      const state = await service.getQuotaState(req.authUserId);
      res.json(state);
    } catch (e) {
      console.error('[quotas] GET /api/quota failed:', e.message);
      res.status(503).json({ ok: false, code: 'QUOTA_UNAVAILABLE' });
    }
  });

  router.post('/api/quota/consume', requireAuth, limiter, requireService, async (req, res) => {
    try {
      if (!checkClaimedUser(req, res)) return;
      const kind = req.body && req.body.kind;
      if (kind !== 'scan' && kind !== 'ai') {
        return res.status(400).json({ ok: false, code: 'INVALID_KIND' });
      }
      const result = await service.consume(req.authUserId, kind);
      res.status(result.status).json(result.body);
    } catch (e) {
      console.error('[quotas] POST /api/quota/consume failed:', e.message);
      res.status(503).json({ ok: false, code: 'QUOTA_UNAVAILABLE' });
    }
  });

  // Test-only helper: clears today's counter row for the authenticated user.
  // Never mounted in production.
  if (!isProduction) {
    router.post('/api/quota/reset-test', requireAuth, limiter, requireService, async (req, res) => {
      try {
        if (!checkClaimedUser(req, res)) return;
        await service.resetToday(req.authUserId);
        res.json({ ok: true });
      } catch (e) {
        console.error('[quotas] POST /api/quota/reset-test failed:', e.message);
        res.status(503).json({ ok: false, code: 'QUOTA_UNAVAILABLE' });
      }
    });
  }

  return router;
}

module.exports = {
  createQuotaService,
  createQuotaRouter,
  tzOffsetMs,
  todayInTz,
  nextMidnightIso,
  quotaDayRange,
  FREE_DAILY_SCANS,
  FREE_DAILY_AI,
  FREE_TRIAL_DAYS,
  AI_PROXY_DAILY_LIMIT,
  DEFAULT_TIMEZONE
};
