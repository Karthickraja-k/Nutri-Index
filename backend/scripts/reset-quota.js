// TEST-ACCOUNT QUOTA RESET (v78.55 E2E hygiene)
//
// The free tier is 3 scans + 3 AI per calendar day, counted server-side from
// system_logs rows (action: quota_scan | quota_ai | quota_ai_proxy). Running a
// multi-input differential test exhausts that in one batch, so this tool
// resets the TEST account's daily counters between batches.
//
// It NEVER fakes paid status, never touches the users table, never writes a
// quota row: it only SNAPSHOTS today's rows to build/ and then deletes those
// rows for the given user (default: the emulator smoke account).
//
// Usage:  node scripts/reset-quota.js [--dry-run] [userId]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const SMOKE = '11d6c121-a478-4021-a012-b4b672bf4b2d';
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const USER = args.find((a) => !a.startsWith('--')) || SMOKE;
const ACTIONS = ['quota_scan', 'quota_ai', 'quota_ai_proxy'];

(async () => {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { data: rows, error } = await sb
    .from('system_logs')
    .select('id, created_at, action, detail')
    .eq('user_id', USER)
    .in('action', ACTIONS)
    .gte('created_at', new Date().toISOString().slice(0, 10) + 'T00:00:00');
  if (error) { console.log('READ ERROR:', error.message); process.exit(1); }
  console.log('today quota rows for', USER, '=', rows.length);
  rows.forEach((r) => console.log('  ', r.created_at, r.action));

  const snap = path.join(__dirname, '..', '..', 'build', 'quota-snapshot-' + Date.now() + '.json');
  fs.mkdirSync(path.dirname(snap), { recursive: true });
  fs.writeFileSync(snap, JSON.stringify({ user: USER, at: new Date().toISOString(), rows }, null, 2));
  console.log('snapshot ->', snap);

  if (DRY) { console.log('DRY RUN: no rows deleted'); return; }
  const ids = rows.map((r) => r.id);
  if (!ids.length) { console.log('nothing to delete'); return; }
  const { error: delErr } = await sb.from('system_logs').delete().in('id', ids);
  if (delErr) { console.log('DELETE ERROR:', delErr.message); process.exit(1); }
  console.log('deleted', ids.length, 'row(s) -> daily counters reset to 0/3 scans, 0/3 AI');
})().catch((e) => { console.log('FATAL:', e.message); process.exit(1); });

