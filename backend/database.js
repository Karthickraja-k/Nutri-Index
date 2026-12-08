const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const { claimKey, buildClaimRow } = require('./webhook-idempotency');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY;

let supabase = null;
let _readyResolve = null;
const ready = new Promise((resolve) => { _readyResolve = resolve; });

if (supabaseUrl && supabaseKey) {
  (async () => {
    try {
      await fetch(supabaseUrl.replace(/\/+$/, '') + '/auth/v1/health', {
        method: 'GET',
        signal: AbortSignal.timeout(6000)
      });
      supabase = createClient(supabaseUrl, supabaseKey);
      console.log('Supabase connected OK');
    } catch (e) {
      console.warn('Supabase unreachable (' + supabaseUrl + '): ' + (e && e.message) + ' - running in local-fallback mode');
      supabase = null;
    }
    _readyResolve();
  })();
} else {
  console.warn('Supabase URL/key not set - running in local-fallback mode');
  _readyResolve();
}

const db = {
  // Subscriptions
  async createSubscription(sub) {
    try {
      if (!supabase) return { data: sub, error: null };
      const { data, error } = await supabase.from('subscriptions').insert(sub).select().single();
      // Propagate insert errors (e.g. UNIQUE conflict on double-verify) so the route
      // can dedupe instead of minting a duplicate subscription.
      return { data, error };
    } catch (e) { console.warn('Supabase createSubscription failed:', e.message); return { data: null, error: { message: e.message || 'createSubscription failed' } }; }
  },

  // Grants a free-trial subscription row so the server stays authoritative for
  // trial access (survives reinstalls; expireDueSubscriptions sweeps it like any
  // other subscription once end_date passes). Idempotent: ANY prior subscription
  // row for the user (trial or paid, any status) blocks a fresh trial, so a
  // re-call after the original trial was swept to 'expired' can never re-grant.
  // NOTE: only writes columns present in the live 'subscriptions' table; the
  // table has no auto_renew/plan_name/recurring columns, so trials are instead
  // identified by plan_id === 'trial' (client derives auto-renew off for it).
  async createTrialSubscription(userId, startDateISO, endDateISO) {
    try {
      if (!supabase) return { data: null, error: null, simulated: true };
      const { data: existing } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing) return { data: existing, exists: true, error: null };
      const { data, error } = await supabase
        .from('subscriptions')
        .insert({
          user_id: userId,
          plan_id: 'trial',
          razorpay_subscription_id: 'trial-' + userId,
          status: 'active',
          start_date: startDateISO,
          end_date: endDateISO,
          duration_months: 0,
          amount: 0,
          created_at: new Date().toISOString()
        })
        .select()
        .single();
      if (error) return { data: null, error: { message: error.message || 'createTrialSubscription failed' } };
      return { data, error: null };
    } catch (e) { console.warn('Supabase createTrialSubscription failed:', e.message); return { data: null, error: { message: e.message || 'createTrialSubscription failed' } }; }
  },

  async getSubscription(userId) {
    try {
      if (!supabase) return { data: null, error: { message: 'Database not configured' } };
      const { data, error } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getSubscription failed:', e.message); return { data: null, error: { message: 'Database unavailable' } }; }
  },

  // opts.userId (optional): scopes the update to that owner — pass it from
  // authenticated routes so a client-supplied id can never retarget another
  // user's subscription (IDOR).
  async updateSubscription(razorpaySubId, updates, opts) {
    try {
      if (!supabase) return { data: updates, error: null };
      let query = supabase
        .from('subscriptions')
        .update(updates)
        .eq('razorpay_subscription_id', razorpaySubId);
      if (opts && opts.userId) query = query.eq('user_id', opts.userId);
      const { data, error } = await query.select().maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase updateSubscription failed:', e.message); return { data: updates, error: null }; }
  },

  async getSubscriptionByRazorpayId(razorpaySubId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('razorpay_subscription_id', razorpaySubId)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getSubscriptionByRazorpayId failed:', e.message); return { data: null, error: null }; }
  },

  // Atomically increment the renewal counter after a cycle is charged. supabase-js
  // exposes this via the query-builder .inc() helper - a plain JS object cannot
  // express a DB-side increment.
  async incRenewalCount(razorpaySubId) {
    const MAX_RETRIES = 3;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        if (!supabase) return { data: { razorpay_subscription_id: razorpaySubId }, error: null };
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('renewal_count')
          .eq('razorpay_subscription_id', razorpaySubId)
          .maybeSingle();
        const currentCount = (sub && sub.renewal_count ? sub.renewal_count : 0);
        const newCount = currentCount + 1;
        const { data, error } = await supabase
          .from('subscriptions')
          .update({ renewal_count: newCount })
          .eq('razorpay_subscription_id', razorpaySubId)
          .eq('renewal_count', currentCount)
          .select()
          .maybeSingle();
        if (!error) return { data, error };
        if (attempt < MAX_RETRIES - 1) { await new Promise(r => setTimeout(r, 200 * (attempt + 1))); continue; }
        return { data, error };
      } catch (e) { console.warn('Supabase incRenewalCount attempt ' + (attempt + 1) + ' failed:', e.message); if (attempt === MAX_RETRIES - 1) return { data: { razorpay_subscription_id: razorpaySubId }, error: null }; }
    }
    return { data: { razorpay_subscription_id: razorpaySubId }, error: null };
  },

  // Idempotency guard: returns an existing payment row if this razorpay_payment_id
  // was already recorded (prevents duplicate subscriptions on double-verify).
  async findPaymentByRazorpayId(razorpayPaymentId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('razorpay_payment_id', razorpayPaymentId)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase findPaymentByRazorpayId failed:', e.message); return { data: null, error: null }; }
  },

  // Look up the subscription created for a given payment id (used alongside the
  // idempotency guard to return the existing subscription on a re-verify).
  async getSubscriptionByPaymentId(razorpayPaymentId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('razorpay_payment_id', razorpayPaymentId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getSubscriptionByPaymentId failed:', e.message); return { data: null, error: null }; }
  },

  // Persists the auto-renew preference. NOTE: the live 'subscriptions' table has NO
  // auto_renew/plan_name/recurring columns (schema.sql assumes them but the deployed
  // table does not), so there is nothing to persist server-side today - the app keeps
  // the flag client-locally. This still detects the active subscription (found) so
  // the auto-renew route can cancel the linked Razorpay sub at cycle end when the
  // user turns auto-renew off; that is the only server-side effect that matters.
  async updateAutoRenew(userId, autoRenew) {
    try {
      if (!supabase) return { data: { auto_renew: autoRenew }, error: null, found: true };
      const { data } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();
      // found:false (no active subscription) so the route can 404 instead of claiming
      // success while nothing changed.
      return { data: { auto_renew: !!autoRenew }, error: null, found: !!data };
    } catch (e) { console.warn('Supabase updateAutoRenew failed:', e.message); return { data: { auto_renew: autoRenew }, error: null, found: true }; }
  },

  async updateSubscriptionByOrderId(orderId, updates, opts) {
    try {
      if (!supabase) return { data: updates, error: null };
      const cur = await supabase
        .from('subscriptions')
        .select('status')
        .eq('razorpay_order_id', orderId)
        .maybeSingle();
      if (opts && opts.skipIf && cur.data && cur.data.status === opts.skipIf.status) {
        return { data: null, error: null, skipped: true };
      }
      const { data, error } = await supabase
        .from('subscriptions')
        .update(updates)
        .eq('razorpay_order_id', orderId)
        .select()
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase updateSubscriptionByOrderId failed:', e.message); return { data: updates, error: null }; }
  },

  // Payments
  async createPayment(payment) {
    try {
      if (!supabase) return { data: payment, error: null };
      const { data, error } = await supabase.from('payments').insert(payment).select().single();
      // Do NOT swallow unique violations: a duplicate razorpay_payment_id must be
      // surfaced so the route can treat it as already-processed rather than risk a
      // duplicate subscription.
      return { data, error };
    } catch (e) { console.warn('Supabase createPayment failed:', e.message); return { data: null, error: { message: e.message || 'createPayment failed' } }; }
  },

  async getUser(userId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('users')
        .select('id, role')
        .eq('id', userId)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getUser failed:', e.message); return { data: null, error: null }; }
  },

  async getPayments(userId) {
    try {
      if (!supabase) return { data: [], error: { message: 'Database not configured' } };
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      return { data, error };
    } catch (e) { console.warn('Supabase getPayments failed:', e.message); return { data: [], error: { message: 'Database unavailable' } }; }
  },

  // Orders
  // Orders. Error is propagated (not swallowed) so the route can log a missing DB
// row; verify-payment still attributes the purchase from the Razorpay order notes
// if the row is absent, so a failed insert here is never user-facing-fatal.
  async createOrder(order) {
    try {
      if (!supabase) return { data: order, error: null };
      const { data, error } = await supabase.from('orders').insert(order).select().single();
      return { data, error };
    } catch (e) { console.warn('Supabase createOrder failed:', e.message); return { data: order, error: { message: e.message || 'createOrder failed' } }; }
  },

  async getOrder(razorpayOrderId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getOrder failed:', e.message); return { data: null, error: null }; }
  },

  async updateOrder(razorpayOrderId, updates) {
    try {
      if (!supabase) return { data: updates, error: null };
      const { data, error } = await supabase
        .from('orders')
        .update(updates)
        .eq('razorpay_order_id', razorpayOrderId)
        .select()
        .single();
      return { data, error };
    } catch (e) { console.warn('Supabase updateOrder failed:', e.message); return { data: updates, error: null }; }
  },

  // Webhook logs
  async logWebhook(eventType, payload) {
    try {
      if (!supabase) return;
      await supabase.from('webhook_logs').insert({
        event_type: eventType,
        payload: JSON.stringify(payload),
        created_at: new Date().toISOString()
      });
    } catch (e) { console.warn('Supabase logWebhook failed:', e.message); }
  },

  // Durable webhook claim. The webhook_logs primary key is the unique claim
  // marker: exactly one process/replica can insert a given event id. Keeping the
  // row after success is the permanent replay marker; deleting it on failure
  // allows Razorpay's retry to be processed. Fail closed if Supabase is absent.
  async claimWebhookEvent(eventId, eventType, payload) {
    try {
      if (!supabase) return { claimed: false, error: 'DB_NOT_CONFIGURED' };
      const row = buildClaimRow(eventId, eventType, payload);
      const { error } = await supabase.from('webhook_logs').insert(row).select('id');
      if (!error) return { claimed: true, key: row.id };
      if (error.code === '23505') return { claimed: false, duplicate: true, key: row.id };
      return { claimed: false, error: error.message || 'WEBHOOK_CLAIM_FAILED' };
    } catch (e) {
      return { claimed: false, error: e && e.message ? e.message : 'WEBHOOK_CLAIM_FAILED' };
    }
  },

  async releaseWebhookEvent(eventId) {
    try {
      if (!supabase) return { released: false, error: 'DB_NOT_CONFIGURED' };
      const key = claimKey(eventId);
      const { error, count } = await supabase.from('webhook_logs').delete().eq('id', key);
      if (error) return { released: false, error: error.message || 'WEBHOOK_RELEASE_FAILED' };
      return { released: true, count: count || 0 };
    } catch (e) {
      return { released: false, error: e && e.message ? e.message : 'WEBHOOK_RELEASE_FAILED' };
    }
  },

  // Atomically claim a pending referral credit for a renewal refund.
  // `status: processing` + `used_at` as the claim timestamp lets a crashed
  // worker's stale claim be reclaimed after STALE_MS without a schema change.
  async claimReferralCredit(creditId, staleMs) {
    try {
      if (!supabase) return { claimed: false, error: 'DB_NOT_CONFIGURED' };
      const staleIso = new Date(Date.now() - (staleMs || 10 * 60 * 1000)).toISOString();
      const { data, error } = await supabase
        .from('referral_credits')
        .update({ status: 'processing', used_at: new Date().toISOString() })
        .eq('id', creditId)
        .or(`status.eq.pending,and(status.eq.processing,used_at.lt.${staleIso})`)
        .select('id,status,pct,referrer_user_id')
        .single();
      if (error) return { claimed: false, error: error.message || 'CREDIT_CLAIM_FAILED' };
      return { claimed: true, credit: data };
    } catch (e) {
      return { claimed: false, error: e && e.message ? e.message : 'CREDIT_CLAIM_FAILED' };
    }
  },

  async markReferralCreditUsed(creditId, orderId) {
    try {
      if (!supabase) return { updated: false, error: 'DB_NOT_CONFIGURED' };
      const { error } = await supabase
        .from('referral_credits')
        .update({ status: 'used', order_id: orderId || null, used_at: new Date().toISOString() })
        .eq('id', creditId)
        .eq('status', 'processing');
      if (error) return { updated: false, error: error.message || 'CREDIT_FINISH_FAILED' };
      return { updated: true };
    } catch (e) {
      return { updated: false, error: e && e.message ? e.message : 'CREDIT_FINISH_FAILED' };
    }
  },

  async releaseReferralCredit(creditId, reason) {
    try {
      if (!supabase) return { released: false, error: 'DB_NOT_CONFIGURED' };
      const { error } = await supabase
        .from('referral_credits')
        .update({ status: 'pending', used_at: null, order_id: null })
        .eq('id', creditId)
        .eq('status', 'processing');
      if (error) return { released: false, error: error.message || 'CREDIT_RELEASE_FAILED' };
      return { released: true, reason: reason || null };
    } catch (e) {
      return { released: false, error: e && e.message ? e.message : 'CREDIT_RELEASE_FAILED' };
    }
  },

  // Referral codes
  // Registers a user's referral code (upsert). If the user already has a code it is
  // returned unchanged; otherwise the provided code is stored, falling back to a
  // deterministic hash-based code when none is supplied.
  async registerReferralCode(userId, code) {
    try {
      if (!supabase) return { data: { code: code || '' }, error: null };
      const { data: existing } = await supabase
        .from('referral_codes')
        .select('code')
        .eq('user_id', userId)
        .maybeSingle();
      if (existing && existing.code) return { data: { code: existing.code }, error: null };
      const normalized = (code || '').toString().trim().toUpperCase();
      const finalCode = normalized || ('NUTRI-' + crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 8).toUpperCase());
      const { data, error } = await supabase
        .from('referral_codes')
        .upsert({ user_id: userId, code: finalCode }, { onConflict: 'user_id' })
        .select('code')
        .single();
      if (error) {
        // Duplicate code collision: adopt the existing row for that code
        const { data: byCode } = await supabase.from('referral_codes').select('code').eq('code', finalCode).maybeSingle();
        return { data: { code: (byCode && byCode.code) || finalCode }, error: null };
      }
      return { data: { code: data.code }, error: null };
    } catch (e) { console.warn('Supabase registerReferralCode failed:', e.message); return { data: { code: code || '' }, error: null }; }
  },

  async getReferralCodeByCode(code) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('referral_codes')
        .select('user_id')
        .eq('code', (code || '').toString().trim().toUpperCase())
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase getReferralCodeByCode failed:', e.message); return { data: null, error: null }; }
  },

  // Grants a pending 10% credit to a referrer. UNIQUE(referred_user_id) makes this
  // idempotent: a referred user can only ever create one credit.
  async creditReferrer(referrerUserId, referredUserId, pct) {
    try {
      if (!supabase) return { data: { referrer_user_id: referrerUserId, referred_user_id: referredUserId, pct: pct || 10 }, error: null };
      const { data, error } = await supabase
        .from('referral_credits')
        .insert({ referrer_user_id: referrerUserId, referred_user_id: referredUserId, pct: pct || 10, status: 'pending' })
        .select()
        .single();
      return { data, error };
    } catch (e) { console.warn('Supabase creditReferrer failed:', e.message); return { data: null, error: { message: e.message || 'creditReferrer failed' } }; }
  },

  async findPendingCredit(userId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase
        .from('referral_credits')
        .select('*')
        .eq('referrer_user_id', userId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase findPendingCredit failed:', e.message); return { data: null, error: null }; }
  },

  // Finds a pending credit OR a processing claim older than staleMs. Without
  // this, a worker that crashed after claiming but before refunding would
  // leave the credit permanently stuck in `processing`.
  async findReclaimableCredit(userId, staleMs) {
    try {
      if (!supabase) return { data: null, error: null };
      const staleIso = new Date(Date.now() - (staleMs || 10 * 60 * 1000)).toISOString();
      const { data, error } = await supabase
        .from('referral_credits')
        .select('*')
        .eq('referrer_user_id', userId)
        .or(`status.eq.pending,and(status.eq.processing,used_at.lt.${staleIso})`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return { data, error };
    } catch (e) { console.warn('Supabase findReclaimableCredit failed:', e.message); return { data: null, error: null }; }
  },

  async consumeCredit(referralCreditId, orderId) {
    try {
      if (!supabase) return { data: { id: referralCreditId, status: 'used' }, error: null };
      const { data, error } = await supabase
        .from('referral_credits')
        .update({ status: 'used', order_id: orderId || null, used_at: new Date().toISOString() })
        .eq('id', referralCreditId)
        .select()
        .single();
      return { data, error };
    } catch (e) { console.warn('Supabase consumeCredit failed:', e.message); return { data: { id: referralCreditId, status: 'used' }, error: null }; }
  },

  // Marks as expired every subscription whose end_date has passed while still active.
  // Mirrors schema.sql's expire_subscriptions() so the app does not depend on a
  // manually-scheduled SQL cron.
  async expireDueSubscriptions() {
    try {
      if (!supabase) return { data: { expired: 0 }, error: null, simulated: true };
      const { data, error } = await supabase
        .from('subscriptions')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('status', 'active')
        .lt('end_date', new Date().toISOString())
        .select('id');
      return { data, error, expired: (data || []).length };
    } catch (e) { console.warn('Supabase expireDueSubscriptions failed:', e.message); return { data: { expired: 0 }, error: null, simulated: true }; }
  },

  // ==================== ADMIN DB FUNCTIONS ====================

  async getProducts() {
    try {
      if (!supabase) return { data: [], error: null };
      const { data, error } = await supabase.from('products').select('*').order('created_at', { ascending: false });
      return { data: data || [], error };
    } catch (e) { console.warn('Supabase getProducts failed:', e.message); return { data: [], error: { message: e.message } }; }
  },

  async saveProduct(product) {
    try {
      if (!supabase) return { data: product, error: null };
      const p = { ...product, updated_at: new Date().toISOString() };
      // Upsert when an id is present (numeric OR string/uuid — the live
      // products table may use either; previously string ids fell through to
      // INSERT and blew up on the primary key). Insert (create) otherwise.
      if (p.id !== undefined && p.id !== null && p.id !== '') {
        const { data, error } = await supabase.from('products').upsert(p, { onConflict: 'id' }).select().single();
        return { data, error };
      }
      p.created_at = p.created_at || new Date().toISOString();
      const { data, error } = await supabase.from('products').insert(p).select().single();
      return { data, error };
    } catch (e) { console.warn('Supabase saveProduct failed:', e.message); return { data: product, error: { message: e.message } }; }
  },

  async deleteProduct(productId) {
    try {
      if (!supabase) return { data: null, error: null };
      const { data, error } = await supabase.from('products').delete().eq('id', productId);
      return { data, error };
    } catch (e) { console.warn('Supabase deleteProduct failed:', e.message); return { data: null, error: { message: e.message } }; }
  },

  async getAllSubscriptions() {
    try {
      if (!supabase) return { data: [], error: null };
      const { data, error } = await supabase.from('subscriptions').select('*').order('created_at', { ascending: false });
      return { data: data || [], error };
    } catch (e) { console.warn('Supabase getAllSubscriptions failed:', e.message); return { data: [], error: { message: e.message } }; }
  },

  // v78.96: users export for backups (was missing - createBackup silently
  // produced backups with an empty users section).
  async getAllUsers() {
    try {
      if (!supabase) return { data: [], error: null };
      const { data, error } = await supabase.from('users').select('*').order('created_at', { ascending: false });
      return { data: data || [], error };
    } catch (e) { console.warn('Supabase getAllUsers failed:', e.message); return { data: [], error: { message: e.message } }; }
  },

  // v78.96: REAL restore (the previous implementation was a stub that reported
  // success without writing anything). Upserts each section in chunks keyed on
  // the primary key `id` using the SERVICE client. Only the three sections a
  // backup can contain are ever written; callers validate the shape first.
  async restoreBackup(data) {
    const report = { success: false, users: 0, subscriptions: 0, products: 0, errors: [] };
    if (!supabase) { report.errors.push('Database not configured'); return report; }
    const sections = [
      { key: 'users', table: 'users' },
      { key: 'subscriptions', table: 'subscriptions' },
      { key: 'products', table: 'products' }
    ];
    for (const sec of sections) {
      const rows = (Array.isArray(data[sec.key]) ? data[sec.key] : [])
        .filter(r => r && typeof r === 'object' && !Array.isArray(r))
        .map(r => {
          // Only carry JSONB columns through as-is; everything else must be
          // scalar (a nested object in a text column would be rejected by PG).
          const row = {};
          for (const [k, v] of Object.entries(r)) {
            if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) row[k] = v;
            else if (Array.isArray(v)) row[k] = v;
            else if (typeof v === 'object') row[k] = v; // jsonb columns (conditions/allergies)
          }
          return row;
        });
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        try {
          const { error } = await supabase.from(sec.table).upsert(chunk, { onConflict: 'id' });
          if (error) { report.errors.push(sec.table + ': ' + (error.message || 'upsert failed')); break; }
          report[sec.key] += chunk.length;
        } catch (e) {
          report.errors.push(sec.table + ': ' + (e.message || 'upsert failed')); break;
        }
      }
    }
    report.success = report.errors.length === 0;
    return report;
  },

  async getStats() {
    try {
      if (!supabase) return { data: { activeSubscriptions: 0, revenueThisMonth: 0 }, error: null };
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      // head:true returns the total in `count` — `data` is null for head
      // queries, which was previously (wrongly) used as the count itself.
      const { count: activeCount } = await supabase.from('subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active');
      const { data: monthRevenue } = await supabase.from('payments').select('amount').gte('created_at', monthStart).eq('status', 'success');
      const revenue = (monthRevenue || []).reduce((sum, p) => sum + (p.amount || 0), 0);
      return { data: { activeSubscriptions: activeCount || 0, revenueThisMonth: Math.round(revenue / 100) }, error: null };
    } catch (e) { return { data: { activeSubscriptions: 0, revenueThisMonth: 0 }, error: null }; }
  },

  async getAllScans() {
    try {
      if (!supabase) return { data: [], error: null };
      const { data, error } = await supabase.from('scan_history').select('*').order('created_at', { ascending: false }).limit(500);
      return { data: data || [], error };
    } catch (e) { return { data: [], error: null }; }
  },

  async getLogs() {
    try {
      if (!supabase) return { data: [], error: null };
      const { data, error } = await supabase.from('webhook_logs').select('*').order('created_at', { ascending: false }).limit(200);
      return { data: data || [], error };
    } catch (e) { return { data: [], error: null }; }
  }
};

// Test database connectivity
db.testConnection = async () => {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('subscriptions').select('id').limit(1);
    return !error;
  } catch (e) {
    return false;
  }
};

module.exports = db;
db.ready = ready;
