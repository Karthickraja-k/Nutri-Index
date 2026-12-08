'use strict';

// Live, read/write-with-cleanup probe for the security controls changed in
// backend hardening revision 78.113-H1. Run manually:
//   node test/verify-live-security.js
// It never prints tokens, passwords, service keys, or full payloads.

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const db = require('../database');

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;

let pass = 0; let fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL ' + name + '  << ' + detail); }
};

const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

const createProbeUser = async (label) => {
  const email = `ni.${label}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}@test.local`;
  const password = 'Probe!' + crypto.randomBytes(12).toString('base64url');
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data || !created.data.user) throw new Error('createUser: ' + (created.error && created.error.message));
  const signed = await anon.auth.signInWithPassword({ email, password });
  const session = signed.data && signed.data.session;
  if (signed.error || !session) throw new Error('signIn: ' + (signed.error && signed.error.message ? signed.error.message : 'no session returned'));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + session.access_token } }
  });
  return { id: created.data.user.id, email, client };
};

(async () => {
  await db.ready;
  console.log('== live security probe 78.113-H1 ==');

  // 1. Durable webhook claim: replay + restart simulation + release/retry.
  const eventId = 'ni-live-probe-' + Date.now();
  const c1 = await db.claimWebhookEvent(eventId, 'probe.event', { id: eventId, event: 'probe.event' });
  check('webhook first claim succeeds', c1.claimed === true, c1.error || '');
  const c2 = await db.claimWebhookEvent(eventId, 'probe.event', { id: eventId, event: 'probe.event' });
  check('webhook replay blocked by durable marker', c2.duplicate === true, c2.error || '');
  // A new db call is equivalent to another process/replica: no in-memory state.
  const c3 = await db.claimWebhookEvent(eventId, 'probe.event', { id: eventId, event: 'probe.event' });
  check('webhook claim survives process boundary', c3.duplicate === true, c3.error || '');
  const rel = await db.releaseWebhookEvent(eventId);
  check('webhook claim released after failure', rel.released === true, rel.error || '');
  const c4 = await db.claimWebhookEvent(eventId, 'probe.event', { id: eventId, event: 'probe.event' });
  check('webhook retry allowed after release', c4.claimed === true, c4.error || '');
  await db.releaseWebhookEvent(eventId);

  // 2. Referral refund credit: atomic claim prevents duplicate refunds.
  const creditRows = await service.from('referral_credits').insert({
    referrer_user_id: crypto.randomUUID(),
    referred_user_id: crypto.randomUUID(),
    pct: 10,
    status: 'pending'
  }).select('id');
  const creditId = creditRows.data && creditRows.data[0] && creditRows.data[0].id;
  check('probe referral credit created', !!creditId, creditRows.error ? creditRows.error.message : '');
  if (creditId) {
    const k1 = await db.claimReferralCredit(creditId);
    check('referral credit first claim succeeds', k1.claimed === true, k1.error || '');
    const k2 = await db.claimReferralCredit(creditId);
    check('referral credit duplicate claim blocked', k2.claimed === false, k2.error || 'conflict');

    // Simulate a worker crash: age the claim past the stale window. The
    // finder must return it and the claim must be reclaimable once.
    const stale = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    await service.from('referral_credits').update({ used_at: stale }).eq('id', creditId);
    const found = await db.findReclaimableCredit('probe-user', 10 * 60 * 1000);
    // The finder is owner-scoped; use the actual referrer from the probe row.
    const creditRow = await service.from('referral_credits').select('referrer_user_id').eq('id', creditId).single();
    const owned = creditRow.data && creditRow.data.referrer_user_id
      ? await db.findReclaimableCredit(creditRow.data.referrer_user_id, 10 * 60 * 1000)
      : found;
    check('stale processing credit is discoverable', !!owned.data && owned.data.id === creditId, owned.error || '');
    const kStale = owned.data && owned.data.id ? await db.claimReferralCredit(owned.data.id) : { claimed: false };
    check('stale processing credit can be reclaimed', kStale.claimed === true, kStale.error || '');

    const kr = await db.releaseReferralCredit(creditId, 'probe');
    check('referral credit released', kr.released === true, kr.error || '');
    const k3 = await db.claimReferralCredit(creditId);
    check('referral credit retry claim succeeds', k3.claimed === true, k3.error || '');
    await service.from('referral_credits').delete().eq('id', creditId);
  }

  // 3. Two-account RLS + shared catalog write probe (F1 status).
  let userA = null; let userB = null;
  try {
    userA = await createProbeUser('a');
    userB = await createProbeUser('b');
    check('two authenticated probe accounts created', true, 'tokens not printed');

    const barcode = 'NI-PROBE-' + Date.now();
    const productRow = { name: 'NI RLS PROBE', barcode, status: 'probe', _live: false };
    const ins = await userA.client.from('products').insert(productRow).select('id');
    check('F1 catalog write probe (201 means STILL OPEN)', !ins.error, ins.error ? ins.error.message : 'authenticated INSERT succeeded');

    const scanId = crypto.randomUUID();
    const sIns = await userA.client.from('scan_history').insert({ id: scanId, user_id: userA.id, name: 'NI RLS PROBE' }).select('id');
    check('owner can insert own scan_history row', !sIns.error, sIns.error ? sIns.error.message : '');
    const cross = await userB.client.from('scan_history').select('id').eq('id', scanId);
    check('cross-account scan_history SELECT blocked', !cross.error && (cross.data || []).length === 0, cross.error ? cross.error.message : 'rows=' + (cross.data || []).length);
    const crossUpd = await userB.client.from('scan_history').update({ name: 'HACKED' }).eq('id', scanId).select('id');
    check('cross-account scan_history UPDATE blocked', !crossUpd.error && (crossUpd.data || []).length === 0, crossUpd.error ? crossUpd.error.message : 'rows=' + (crossUpd.data || []).length);

    await service.from('scan_history').delete().eq('id', scanId);
    await service.from('products').delete().eq('barcode', barcode);
  } catch (e) {
    check('two-account probe completed', false, e.message);
  } finally {
    for (const u of [userA, userB]) {
      if (u) { try { await service.auth.admin.deleteUser(u.id); } catch (e) { /* cleanup best effort */ } }
    }
  }

  // 4. Storage visibility (names/public flags only; no URLs or credentials).
  try {
    const { data, error } = await service.storage.listBuckets();
    check('storage bucket inventory reachable', !error, error ? error.message : 'buckets=' + (data || []).length);
    for (const b of (data || [])) console.log('INFO bucket name=' + b.name + ' public=' + b.public);
  } catch (e) {
    check('storage bucket inventory reachable', false, e.message);
  }

  console.log('');
  console.log('RESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('PROBE ERROR: ' + (e && e.message ? e.message : String(e)));
  process.exit(2);
});
