'use strict';

// Integration test: the real HTTP webhook route must accept a signed event
// once, treat a replay as duplicate, and reject a bad signature. Uses an
// unhandled probe event so no payment side-effect is executed.

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('node:child_process');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const db = require('../database');

const PORT = 3998;
const BASE = 'http://localhost:' + PORT;
// The shipped .env still contains a placeholder webhook secret. A placeholder
// must be treated exactly like "not configured" (503) by the server, so this
// test supplies its own well-formed test secret to exercise the real
// signature/replay path without pretending a live webhook is wired up.
const TEST_WEBHOOK_SECRET = 'test_whsec_' + crypto.createHash('sha256').update('nutriindex-webhook-test').digest('hex');
const secret = TEST_WEBHOOK_SECRET;
let child = null;
const eventId = 'ni-route-probe-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return true;
    } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

const sign = (body) => crypto.createHmac('sha256', String(secret || '')).update(body).digest('hex');

const postWebhook = async (body, signature) => {
  const r = await fetch(BASE + '/api/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
    body,
    signal: AbortSignal.timeout(15000)
  });
  return { status: r.status, json: await r.json().catch(() => null) };
};

before(async () => {
  child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(PORT), NODE_ENV: 'production', RAZORPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const up = await waitFor(BASE + '/api/health/live', 25000);
  if (!up) throw new Error('webhook test server did not come up');
});

after(async () => {
  try { if (child) child.kill('SIGTERM'); } catch (e) { /* ignored */ }
  try { await db.ready; await db.releaseWebhookEvent(eventId); } catch (e) { /* cleanup best effort */ }
});

test('signed webhook is processed once and replay returns duplicate', async () => {
  assert.ok(secret && secret.length >= 8, 'webhook secret configured');
  const body = JSON.stringify({ id: eventId, event: 'ni.route.probe', payload: {} });
  const first = await postWebhook(body, sign(body));
  assert.strictEqual(first.status, 200, JSON.stringify(first.json));
  assert.strictEqual(first.json.duplicate, undefined, 'first delivery must not be a duplicate');
  const replay = await postWebhook(body, sign(body));
  assert.strictEqual(replay.status, 200, JSON.stringify(replay.json));
  assert.strictEqual(replay.json.duplicate, true, 'replay must be reported as duplicate');
});

test('webhook with bad signature is rejected before any claim', async () => {
  const badBody = JSON.stringify({ id: eventId + '-bad', event: 'ni.route.probe', payload: {} });
  const r = await postWebhook(badBody, 'deadbeef');
  assert.strictEqual(r.status, 401, JSON.stringify(r.json));
});
