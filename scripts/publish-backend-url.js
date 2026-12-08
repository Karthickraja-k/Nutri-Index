/*
 * Publish the current backend origin to the public discovery object.
 *
 * Why
 *   The QA backend sits behind an ephemeral trycloudflare quick tunnel whose
 *   hostname changes on every restart. Baking that hostname into an APK makes
 *   the app report "Server unreachable" as soon as the tunnel is recreated.
 *   v78.143 therefore reads `ni-config/backend-url.json` from the project's own
 *   Supabase Storage bucket at launch. This script writes that object.
 *
 * Security
 *   - The bucket is public for READ only; writes require the service-role key,
 *     which is read from backend/.env and never printed.
 *   - Only an https origin is accepted, so a typo cannot publish http://.
 *   - The value is a URL, not a secret. No keys/tokens are ever uploaded.
 *
 * Usage
 *   node scripts/publish-backend-url.js https://example.trycloudflare.com
 *   node scripts/publish-backend-url.js            # uses NI_BACKEND_URL
 *
 * Exit code 0 = object uploaded and verified readable.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUCKET = 'ni-config';
const OBJECT = 'backend-url.json';

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const env = Object.assign({}, readEnv(path.join(ROOT, 'backend', '.env')), process.env);
const rawUrl = String(process.argv[2] || env.NI_BACKEND_URL || '').trim();

if (!rawUrl) {
  console.error('ERROR: no URL given. Pass it as argv[2] or set NI_BACKEND_URL.');
  process.exit(2);
}

const url = rawUrl.replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) {
  console.error('ERROR: refusing to publish a non-https or malformed origin:', url);
  process.exit(2);
}
if (/example\.com/i.test(url) || url.indexOf('YOUR') === 0) {
  console.error('ERROR: refusing to publish a placeholder origin:', url);
  process.exit(2);
}

const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = String(env.SUPABASE_SERVICE_KEY || '');
if (!base || !key) {
  console.error('ERROR: SUPABASE_URL / SUPABASE_SERVICE_KEY missing from backend/.env.');
  process.exit(2);
}

const body = JSON.stringify({ url: url, updatedAt: new Date().toISOString() });

(async () => {
  const up = await fetch(base + '/storage/v1/object/' + BUCKET + '/' + OBJECT, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'x-upsert': 'true'
    },
    body: body
  });
  const upText = await up.text();
  if (!up.ok) {
    console.error('UPLOAD FAILED', up.status, upText.slice(0, 300));
    process.exit(1);
  }

  const pub = await fetch(base + '/storage/v1/object/public/' + BUCKET + '/' + OBJECT, { cache: 'no-store' });
  const pubText = await pub.text();
  if (!pub.ok) {
    console.error('PUBLIC READ FAILED', pub.status, pubText.slice(0, 300));
    process.exit(1);
  }
  let parsed = null;
  try { parsed = JSON.parse(pubText); } catch (e) {}
  if (!parsed || parsed.url !== url) {
    console.error('PUBLIC READ MISMATCH', pubText.slice(0, 300));
    process.exit(1);
  }

  console.log('PUBLISHED', BUCKET + '/' + OBJECT, '->', parsed.url);
  console.log('updatedAt', parsed.updatedAt);
})().catch((e) => {
  console.error('ERROR', e && e.message ? e.message : String(e));
  process.exit(1);
});
