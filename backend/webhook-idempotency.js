'use strict';

// Durable webhook idempotency helpers.
//
// The live Supabase project exposes `webhook_logs` with a bigint PRIMARY KEY
// named `id`. That unique constraint is used as the durable "already claimed"
// marker, so a webhook replay is detected even after a backend restart or on a
// different replica. No new SQL migration is required for this marker.
//
// A SHA-256 digest of the event id is folded into a positive 60-bit integer.
// 60 bits keeps the value inside PostgreSQL bigint range and avoids JS Number
// precision loss at 64 bits. Collision probability at realistic webhook volume
// is negligible, and the full event id is stored inside the payload for audit.

const crypto = require('crypto');

const BIGINT_MASK = 0x7fffffffffffffffn;

const eventIdFromPayload = (payload, rawBody) => {
  if (payload && typeof payload.id === 'string' && payload.id.trim()) {
    return payload.id.trim();
  }
  // A QR/payment entity id is not a unique EVENT id: captured and failed events
  // can share it. Hash the whole signed body plus event name instead.
  const event = (payload && typeof payload.event === 'string') ? payload.event : 'unknown';
  return 'sha256:' + crypto.createHash('sha256')
    .update(event + '\n' + String(rawBody || ''))
    .digest('hex');
};

const claimKey = (eventId) => {
  const digest = crypto.createHash('sha256').update(String(eventId)).digest('hex');
  return (BigInt('0x' + digest.slice(0, 15)) & BIGINT_MASK).toString();
};

const buildClaimRow = (eventId, eventType, payload) => {
  const key = claimKey(eventId);
  return {
    id: key,
    event_type: String(eventType || 'unknown').slice(0, 128),
    payload: JSON.stringify({
      event_id: eventId,
      event: eventType,
      status: 'claimed',
      claimed_at: new Date().toISOString(),
      payload: payload || null
    }),
    created_at: new Date().toISOString()
  };
};

module.exports = { eventIdFromPayload, claimKey, buildClaimRow };
