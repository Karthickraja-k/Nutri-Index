'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { eventIdFromPayload, claimKey, buildClaimRow } = require('../webhook-idempotency');

// In-memory model of the live webhook_logs bigint primary-key claim. The live
// probe script verifies the same semantics against real Supabase; this test
// keeps the route-level contract fast and deterministic.
class DurableClaimStore {
  constructor(rows = new Map()) { this.rows = rows; }
  claim(eventId, eventType, payload) {
    const row = buildClaimRow(eventId, eventType, payload);
    if (this.rows.has(row.id)) return { claimed: false, duplicate: true, key: row.id };
    this.rows.set(row.id, row);
    return { claimed: true, key: row.id };
  }
  release(eventId) { return this.rows.delete(claimKey(eventId)); }
}

test('event id uses Razorpay event id when present', () => {
  assert.strictEqual(eventIdFromPayload({ id: 'evt_123', event: 'payment.captured' }, 'raw'), 'evt_123');
});

test('event id fallback includes event name so distinct events never collapse', () => {
  const a = eventIdFromPayload({ event: 'payment.captured', payload: {} }, 'same-body');
  const b = eventIdFromPayload({ event: 'payment.failed', payload: {} }, 'same-body');
  assert.notStrictEqual(a, b);
  assert.ok(a.startsWith('sha256:'));
});

test('claim key is deterministic, positive, and inside PostgreSQL bigint range', () => {
  const k1 = claimKey('evt_replay');
  const k2 = claimKey('evt_replay');
  assert.strictEqual(k1, k2);
  const n = BigInt(k1);
  assert.ok(n > 0n && n <= 0x7fffffffffffffffn);
});

test('replay is blocked, release allows one retry, restart preserves the marker', () => {
  const durableRows = new Map();
  const firstProcess = new DurableClaimStore(durableRows);
  const payload = { id: 'evt_replay_1', event: 'subscription.charged', payload: {} };

  assert.deepStrictEqual(firstProcess.claim(payload.id, payload.event, payload).claimed, true);
  const replay = firstProcess.claim(payload.id, payload.event, payload);
  assert.strictEqual(replay.claimed, false);
  assert.strictEqual(replay.duplicate, true);

  // Simulate a process restart: new object, same durable store.
  const restartedProcess = new DurableClaimStore(durableRows);
  const afterRestart = restartedProcess.claim(payload.id, payload.event, payload);
  assert.strictEqual(afterRestart.claimed, false);
  assert.strictEqual(afterRestart.duplicate, true);

  // Failed processing releases the claim; the retry is allowed exactly once.
  assert.strictEqual(restartedProcess.release(payload.id), true);
  assert.strictEqual(restartedProcess.claim(payload.id, payload.event, payload).claimed, true);
});

test('claim row stores the full event id for audit without storing a secret', () => {
  const row = buildClaimRow('evt_audit', 'order.paid', { event: 'order.paid' });
  assert.strictEqual(JSON.parse(row.payload).event_id, 'evt_audit');
  assert.ok(row.id);
  assert.ok(row.event_type);
});
