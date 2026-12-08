'use strict';
// ============================================================================
// mimo.test.js — unit tests for the centralized MiMo service.
// Provider is MOCKED (global.fetch stub) — these tests verify request
// construction, retry bounds, error classification, dedup and secret hygiene.
// They are NOT evidence of live integration (live proof requires a real key).
// ============================================================================
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const path = require('path');

const mimo = require(path.join(__dirname, '..', 'mimoService.js'));
const { MiMoError } = mimo;

const realFetch = global.fetch;
let fetchCalls = [];
let fetchImpl = null;

beforeEach(() => {
  fetchCalls = [];
  fetchImpl = null;
  global.fetch = async (url, opts) => {
    fetchCalls.push({ url: String(url), opts });
    return fetchImpl(url, opts);
  };
  process.env.MIMO_API_KEY = 'test-key-not-real';
  process.env.MIMO_BASE_URL = 'https://api.xiaomimimo.com/v1';
  process.env.MIMO_MODEL = 'mimo-v2-flash';
});

after(() => {
  global.fetch = realFetch;
  delete process.env.MIMO_API_KEY;
});

const okBody = (content, usage) => JSON.stringify({
  choices: [{ message: { content } }],
  usage: usage || { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
});
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(body) });

test('config: official defaults match Xiaomi MiMo spec', () => {
  const c = mimo.config();
  assert.strictEqual(c.baseUrl, 'https://api.xiaomimimo.com/v1');
  assert.strictEqual(c.model, 'mimo-v2-flash');
  assert.strictEqual(c.configured, true);
});

test('NOT_CONFIGURED is thrown when key missing — never fabricates a response', async () => {
  delete process.env.MIMO_API_KEY;
  await assert.rejects(() => mimo.chat({ prompt: 'hi' }), (e) => e instanceof MiMoError && e.class === 'NOT_CONFIGURED');
  assert.strictEqual(fetchCalls.length, 0);
});

test('empty prompt -> BAD_REQUEST, no provider call', async () => {
  await assert.rejects(() => mimo.chat({ prompt: '   ' }), (e) => e.class === 'BAD_REQUEST');
  assert.strictEqual(fetchCalls.length, 0);
});

test('success: POSTs to {base}/chat/completions with model + header auth (key never in URL)', async () => {
  fetchImpl = async () => res(200, okBody('{"ok":true}'));
  const out = await mimo.chat({ prompt: 'analyze' });
  assert.strictEqual(out.text, '{"ok":true}');
  assert.strictEqual(out.model, 'mimo-v2-flash');
  assert.strictEqual(fetchCalls.length, 1);
  assert.strictEqual(fetchCalls[0].url, 'https://api.xiaomimimo.com/v1/chat/completions');
  assert.ok(!fetchCalls[0].url.includes('test-key'), 'key must never appear in URL');
  const hdrs = fetchCalls[0].opts.headers;
  assert.strictEqual(hdrs['api-key'], 'test-key-not-real');
  const body = JSON.parse(fetchCalls[0].opts.body);
  assert.strictEqual(body.model, 'mimo-v2-flash');
  assert.ok(body.messages && body.messages[0].content);
});

// NOTE: every test uses a UNIQUE prompt — identical prompts are deliberately
// deduplicated by the service (verified separately), so a shared prompt would
// legitimately short-circuit the provider mock below.
test('401 AUTH is non-retryable — exactly one attempt, then typed error', async () => {
  fetchImpl = async () => res(401, '{}');
  await assert.rejects(() => mimo.chat({ prompt: 't-auth-401' }), (e) => e.class === 'AUTH' && e.retryable === false);
  assert.strictEqual(fetchCalls.length, 1);
});

test('500 is retried with backoff, bounded at MAX_ATTEMPTS=3, then typed PROVIDER_5XX', async () => {
  fetchImpl = async () => res(500, '{}');
  await assert.rejects(() => mimo.chat({ prompt: 't-500-retry' }), (e) => e.class === 'PROVIDER_5XX');
  assert.strictEqual(fetchCalls.length, 3, 'exactly 3 bounded attempts — never infinite');
});

test('retry succeeds on attempt 2 (transient 503 then healthy)', async () => {
  let n = 0;
  fetchImpl = async () => (++n === 1 ? res(503, '{}') : res(200, okBody('recovered')));
  const out = await mimo.chat({ prompt: 't-503-recover' });
  assert.strictEqual(out.text, 'recovered');
  assert.strictEqual(out.attempts, 2);
  assert.strictEqual(fetchCalls.length, 2);
});

test('429 RATE_LIMITED is classified and retried', async () => {
  let n = 0;
  fetchImpl = async () => (++n === 1 ? res(429, '{}') : res(200, okBody('ok-after-429')));
  const out = await mimo.chat({ prompt: 't-429-retry' });
  assert.strictEqual(out.text, 'ok-after-429');
  assert.strictEqual(fetchCalls.length, 2);
});

test('malformed provider body -> RESPONSE_INVALID (never treated as success)', async () => {
  fetchImpl = async () => res(200, JSON.stringify({ choices: [] }));
  await assert.rejects(() => mimo.chat({ prompt: 't-malformed-body' }), (e) => e.class === 'RESPONSE_INVALID');
});

test('timeout -> typed TIMEOUT error after bounded attempts (timeout != success)', async () => {
  fetchImpl = (url, opts) => new Promise((_, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })), 30);
    if (opts && opts.signal) opts.signal.addEventListener('abort', () => { clearTimeout(timer); }, { once: true });
  });
  await assert.rejects(() => mimo.chat({ prompt: 't-timeout-retry', timeoutMs: 50 }), (e) => e.class === 'TIMEOUT');
  assert.ok(fetchCalls.length <= 3, 'bounded');
});

test('a FAILED request is evicted from dedup immediately — next identical request retries fresh', async () => {
  // First call: provider 500s on every attempt -> typed failure.
  fetchImpl = async () => res(500, '{}');
  await assert.rejects(() => mimo.chat({ prompt: 't-dedup-fail-then-retry' }), (e) => e.class === 'PROVIDER_5XX');
  const afterFail = fetchCalls.length;
  // Second identical call: provider healthy again -> must reach the provider
  // (NOT replay the cached failure) and succeed.
  fetchImpl = async () => res(200, okBody('fresh-success'));
  const out = await mimo.chat({ prompt: 't-dedup-fail-then-retry' });
  assert.strictEqual(out.text, 'fresh-success');
  assert.ok(fetchCalls.length > afterFail, 'fresh attempt must hit the provider');
});

test('request deduplication: identical prompt inside TTL shares one provider call', async () => {
  fetchImpl = async () => { await new Promise(r => setTimeout(r, 30)); return res(200, okBody('shared')); };
  const [a, b] = await Promise.all([
    mimo.chat({ prompt: 'dedup-me-please' }),
    mimo.chat({ prompt: 'dedup-me-please' })
  ]);
  assert.strictEqual(a.text, 'shared');
  assert.strictEqual(b.text, 'shared');
  assert.strictEqual(fetchCalls.length, 1, 'second identical request must not hit provider');
});

test('snapshot()/health() never contain the API key', () => {
  const s = JSON.stringify(mimo.snapshot()) + JSON.stringify(mimo.health());
  assert.ok(!s.includes('test-key-not-real'));
  assert.ok(!s.includes('MIMO_API_KEY'));
});

test('image request sends OpenAI-style multimodal content block', async () => {
  fetchImpl = async () => res(200, okBody('vision-ok'));
  await mimo.chat({ prompt: 'read label', imageBase64: 'data:image/jpeg;base64,/9j/4AAQ' });
  const body = JSON.parse(fetchCalls[0].opts.body);
  const content = body.messages[0].content;
  assert.ok(Array.isArray(content), 'multimodal content must be an array');
  assert.strictEqual(content[0].type, 'text');
  assert.strictEqual(content[1].type, 'image_url');
  assert.ok(content[1].image_url.url.startsWith('data:image/jpeg;base64,'));
});
