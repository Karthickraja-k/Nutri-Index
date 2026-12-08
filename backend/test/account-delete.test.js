/*
 * Account-deletion contract (v78.143).
 *
 * Live log evidence before the fix:
 *   [account] delete scans skipped: Could not find the table 'public.scans'
 *   [account] delete subscriptions skipped: invalid input syntax for type bigint
 *   [account] delete profiles skipped: Could not find the table 'public.profiles'
 *
 * The delete loop used eq('id', uid) for every table. Only `users` is keyed by
 * id; subscriptions/scan_history/usage_counters use `user_id`, and
 * subscriptions.id is a bigint, so the account row was removed but the user's
 * data rows were left behind. These checks pin the corrected list.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

function accountBlock() {
  const start = src.indexOf("app.delete('/api/account'");
  assert.ok(start > 0, '/api/account route missing');
  const end = src.indexOf("app.delete('/api/account'", start + 1);
  const nextRoute = src.indexOf('\napp.', start + 10);
  return src.slice(start, nextRoute > start ? nextRoute : (end > start ? end : start + 4000));
}

test('account deletion uses the real owner column per table', () => {
  const block = accountBlock();
  assert.ok(block.includes('_ownedDeletes'), 'data-driven delete list missing');
  assert.ok(block.includes("{ table: 'users', col: 'id' }"), 'users must be deleted by id');
  assert.ok(block.includes("{ table: 'subscriptions', col: 'user_id' }"),
    'subscriptions must be deleted by user_id (id is bigint)');
  assert.ok(block.includes("{ table: 'scan_history', col: 'user_id' }"), 'scan_history by user_id');
  assert.ok(block.includes("{ table: 'usage_counters', col: 'user_id' }"), 'usage_counters by user_id');
  assert.ok(block.includes("{ table: 'system_logs', col: 'user_id' }"),
    'system_logs quota rows by user_id');
  assert.ok(block.includes('PGRST205'), 'missing-table code PGRST205 must be ignored quietly');
  assert.ok(block.includes("{ table: 'referral_codes', col: 'user_id' }"), 'referral_codes by user_id');
  assert.ok(block.includes("{ table: 'referral_credits', col: 'referrer_user_id' }"),
    'referral_credits by referrer_user_id');
  assert.ok(block.includes("{ table: 'referral_credits', col: 'referred_user_id' }"),
    'referral_credits by referred_user_id');
});

test('account deletion never references tables that do not exist', () => {
  const block = accountBlock();
  assert.ok(!block.includes("'scans'"), 'non-existent scans table must not be referenced');
  assert.ok(!block.includes("'profiles'"), 'non-existent profiles table must not be referenced');
  assert.ok(!block.includes('_ownedTables'), 'old single-column loop must be gone');
  assert.ok(!/\.delete\(\)\.eq\('id', uid\)/.test(block),
    'generic eq(id, uid) delete must be gone (wrong column for most tables)');
});

test('payment records are retained by design', () => {
  const block = accountBlock();
  assert.ok(!block.includes("table: 'payments'"), 'payments must be retained');
  assert.ok(!block.includes("table: 'orders'"), 'orders must be retained');
});
