'use strict';
// ============================================================================
// mimoService.js — ONE centralized Xiaomi MiMo-V2-Flash AI service.
//
// Official configuration (per Xiaomi MiMo API docs):
//   base URL   : https://api.xiaomimimo.com/v1
//   endpoint   : POST {base}/chat/completions   (OpenAI-compatible)
//   model      : mimo-v2-flash
//   auth       : api-key: ${MIMO_API_KEY}   (also sent as Bearer for
//                OpenAI-compatible proxies; never logged, never returned)
//
// Responsibilities kept INSIDE this module so no route ever builds its own
// provider request:
//   * request construction + model configuration
//   * authentication (header only — key never in URL or response body)
//   * timeouts, retry policy (exponential backoff + jitter, bounded)
//   * provider rate limits (429 -> backoff, then classify)
//   * token usage + cost tracking (server-side counters for ops visibility)
//   * concurrency control (bounded in-flight jobs, backpressure)
//   * response parsing + shape validation
//   * cancellation (AbortSignal from the caller)
//   * error classification (retryable vs not — never retry 400/401/403/404)
//   * request deduplication (deterministic requestId -> shared in-flight job)
//
// Rules enforced here:
//   * NEVER retry indefinitely (MAX_ATTEMPTS bounds every path).
//   * NEVER treat a timeout as success (timeout => classified error).
//   * NEVER fabricate a response: if MiMo is unavailable the caller gets a
//     typed error and decides the honest fallback (existing provider chain
//     or an explicit "analysis could not be generated" message).
// ============================================================================

const DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1';
const DEFAULT_MODEL = 'mimo-v2-flash';
const MAX_ATTEMPTS = 3;              // 1 try + 2 retries (bounded, never infinite)
const DEFAULT_TIMEOUT_MS = 25000;    // single attempt budget
const MAX_CONCURRENCY = 8;           // in-flight jobs per instance (backpressure)
const DEDUP_TTL_MS = 30000;          // identical requestId shares one job
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
// 400/401/403/404/422 are NOT retryable: a bad key or bad payload will not
// heal by asking again.

// ------------------------------ configuration ------------------------------
function config() {
  const apiKey = process.env.MIMO_API_KEY || '';
  const baseUrl = (process.env.MIMO_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = process.env.MIMO_MODEL || DEFAULT_MODEL;
  return { apiKey, baseUrl, model, configured: apiKey.length > 0 };
}

// --------------------------- usage / cost tracking -------------------------
// Server-side operational counters only. NEVER exposed to clients and NEVER
// contain the API key. Cost is tracked per-1M-token rates from env so no
// price is hard-coded as a business fact.
const usage = {
  requests: 0,
  successes: 0,
  failures: 0,
  retries: 0,
  dedupHits: 0,
  rateLimited: 0,
  timeouts: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  totalLatencyMs: 0,
  lastErrorClass: null,
  lastErrorAt: null
};
const COST_PER_M_INPUT = Number(process.env.MIMO_COST_PER_M_INPUT || 0);
const COST_PER_M_OUTPUT = Number(process.env.MIMO_COST_PER_M_OUTPUT || 0);

function snapshot() {
  const avgMs = usage.requests ? Math.round(usage.totalLatencyMs / usage.requests) : 0;
  const cost = (usage.promptTokens / 1e6) * COST_PER_M_INPUT +
               (usage.completionTokens / 1e6) * COST_PER_M_OUTPUT;
  return Object.assign({}, usage, { avgLatencyMs: avgMs, estimatedCostUsd: Number(cost.toFixed(6)), configured: config().configured });
}

// ------------------------------ concurrency --------------------------------
let inFlight = 0;
const waitQueue = [];
function acquireSlot() {
  if (inFlight < MAX_CONCURRENCY) { inFlight += 1; return Promise.resolve(); }
  return new Promise((resolve) => waitQueue.push(resolve));
}
function releaseSlot() {
  const next = waitQueue.shift();
  if (next) next();            // slot transfers to the waiter (inFlight unchanged)
  else inFlight = Math.max(0, inFlight - 1);
}

// --------------------------- request deduplication -------------------------
// Deterministic id (hash of model+prompt+image) -> in-flight/completed job.
// Two identical analyses inside the TTL share one provider call instead of
// paying for two; a caller cancelling its own wait does NOT cancel the shared
// job for other waiters.
const dedup = new Map();
function dedupKey(model, prompt, imageBase64) {
  const crypto = require('crypto');
  return crypto.createHash('sha256')
    .update(model + '\u0000' + prompt + '\u0000' + (imageBase64 ? imageBase64.length + ':' + imageBase64.slice(0, 512) : ''))
    .digest('hex');
}

// -------------------------------- errors ----------------------------------
class MiMoError extends Error {
  constructor(cls, message, status) {
    super(message);
    this.name = 'MiMoError';
    this.class = cls;          // NOT_CONFIGURED | AUTH | RATE_LIMITED | TIMEOUT |
                                // PROVIDER_5XX | BAD_REQUEST | RESPONSE_INVALID |
                                // CANCELLED | OVERLOADED | NETWORK
    this.status = status || 0;
    this.retryable = RETRYABLE_STATUS.has(this.status) || cls === 'TIMEOUT' || cls === 'NETWORK';
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Exponential backoff with full jitter, bounded.
function backoffDelay(attempt) {
  const base = Math.min(1000 * Math.pow(2, attempt), 8000);
  return Math.floor(base / 2 + Math.random() * (base / 2));
}

// --------------------------- response validation ---------------------------
function parseResponse(data) {
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content : null;
  if (typeof content !== 'string' || !content.trim()) {
    throw new MiMoError('RESPONSE_INVALID', 'MiMo returned no message content');
  }
  const u = data.usage || {};
  return {
    text: content,
    promptTokens: Number(u.prompt_tokens) || 0,
    completionTokens: Number(u.completion_tokens) || 0,
    totalTokens: Number(u.total_tokens) || 0
  };
}

// ------------------------------ core call ---------------------------------
// opts: { prompt, imageBase64?, maxTokens?, temperature?, timeoutMs?,
//         requestId?, signal? }  ->  { text, model, attempts, latencyMs }
async function chat(opts) {
  const cfg = config();
  if (!cfg.configured) throw new MiMoError('NOT_CONFIGURED', 'MIMO_API_KEY not set');
  const prompt = opts && opts.prompt;
  if (typeof prompt !== 'string' || !prompt.trim()) throw new MiMoError('BAD_REQUEST', 'prompt required');

  const model = cfg.model;
  const key = opts.requestId || dedupKey(model, prompt, opts.imageBase64 || '');

  // --- dedup: join an identical in-flight/completed job when fresh ---
  const existing = dedup.get(key);
  if (existing && existing.expiresAt > Date.now()) {
    usage.dedupHits += 1;
    return existing.promise.then((r) => Object.assign({}, r, { deduped: true }));
  }

  const job = (async () => {
    await acquireSlot();
    try {
      return await runWithRetries(cfg, opts, model);
    } finally {
      releaseSlot();
    }
  })();
  dedup.set(key, { promise: job, expiresAt: Date.now() + DEDUP_TTL_MS });
  // Cache ONLY successes: a failed job must be evicted immediately so the next
  // identical request starts a fresh attempt instead of replaying a stale
  // failure for the whole TTL (regression covered by mimo.test.js).
  job.then(
    () => { const rec = dedup.get(key); if (rec && rec.promise === job) rec.expiresAt = Date.now() + DEDUP_TTL_MS; },
    () => { const rec = dedup.get(key); if (rec && rec.promise === job) dedup.delete(key); }
  );
  // prevent unhandled rejection for joiners that never attach
  job.catch(() => {});
  return job;
}

async function runWithRetries(cfg, opts, model) {
  const started = Date.now();
  let lastErr = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (opts.signal && opts.signal.aborted) {
      throw new MiMoError('CANCELLED', 'request cancelled by caller');
    }
    if (attempt > 0) {
      usage.retries += 1;
      await sleep(backoffDelay(attempt));
      if (opts.signal && opts.signal.aborted) throw new MiMoError('CANCELLED', 'request cancelled by caller');
    }
    try {
      const r = await once(cfg, opts, model);
      usage.requests += 1;
      usage.successes += 1;
      usage.promptTokens += r.promptTokens;
      usage.completionTokens += r.completionTokens;
      usage.totalTokens += r.totalTokens;
      usage.totalLatencyMs += (Date.now() - started);
      return { text: r.text, model, attempts: attempt + 1, latencyMs: Date.now() - started };
    } catch (e) {
      lastErr = e;
      // Non-retryable classes stop the loop immediately.
      if (!e.retryable || e.class === 'CANCELLED' || e.class === 'NOT_CONFIGURED') break;
      if (e.class === 'RATE_LIMITED') usage.rateLimited += 1;
      if (e.class === 'TIMEOUT') usage.timeouts += 1;
    }
  }
  usage.requests += 1;
  usage.failures += 1;
  usage.lastErrorClass = lastErr.class;
  usage.lastErrorAt = new Date().toISOString();
  throw lastErr;
}

async function once(cfg, opts, model) {
  const timeoutMs = Math.min(Number(opts.timeoutMs) || DEFAULT_TIMEOUT_MS, 60000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onOuterAbort = () => ctrl.abort(new DOMException('cancelled', 'AbortError'));
  if (opts.signal) {
    if (opts.signal.aborted) { clearTimeout(timer); throw new MiMoError('CANCELLED', 'request cancelled by caller'); }
    opts.signal.addEventListener('abort', onOuterAbort, { once: true });
  }
  try {
    const messages = [{ role: 'user', content: opts.prompt }];
    if (opts.imageBase64) {
      const clean = String(opts.imageBase64).replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');
      // OpenAI-compatible multimodal content block (works on OpenAI-compatible
      // endpoints; if this model rejects images the 400 is classified
      // BAD_REQUEST/non-retryable and the caller falls back honestly).
      messages[0].content = [
        { type: 'text', text: opts.prompt },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + clean } }
      ];
    }
    const body = {
      model,
      messages,
      max_tokens: Number(opts.maxTokens) || 4096,
      temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.3
    };
    const res = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      // Key in HEADER only — never in a URL (URLs leak into logs/proxies).
      headers: {
        'Content-Type': 'application/json',
        'api-key': cfg.apiKey,
        'Authorization': 'Bearer ' + cfg.apiKey
      },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    if (res.status === 401 || res.status === 403) throw new MiMoError('AUTH', 'MiMo authentication failed', res.status);
    if (res.status === 429) throw new MiMoError('RATE_LIMITED', 'MiMo rate limited', res.status);
    if (res.status === 400 || res.status === 404 || res.status === 422) throw new MiMoError('BAD_REQUEST', 'MiMo rejected the request', res.status);
    if (res.status >= 500) throw new MiMoError('PROVIDER_5XX', 'MiMo server error', res.status);
    if (!res.ok) throw new MiMoError('PROVIDER_5XX', 'MiMo unexpected status', res.status);
    const data = await res.json();
    const parsed = parseResponse(data);
    return parsed;
  } catch (e) {
    if (e instanceof MiMoError) throw e;
    if (e && (e.name === 'AbortError' && opts.signal && opts.signal.aborted)) {
      // The CALLER aborted (opts.signal) — that is cancellation, not timeout.
      throw new MiMoError('CANCELLED', 'request cancelled by caller');
    }
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      // OUR per-attempt timer fired (abort reason has name TimeoutError).
      throw new MiMoError('TIMEOUT', 'MiMo request timed out after ' + timeoutMs + 'ms');
    }
    throw new MiMoError('NETWORK', 'MiMo network error: ' + (e && e.message ? e.message : 'unknown'));
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener('abort', onOuterAbort);
  }
}

// health probe used by /api/health/diag (configured? never the key itself)
function health() {
  const cfg = config();
  return {
    provider: 'xiaomi-mimo',
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    configured: cfg.configured,
    inFlight,
    maxConcurrency: MAX_CONCURRENCY,
    queued: waitQueue.length
  };
}

module.exports = { chat, health, snapshot, MiMoError, config };
