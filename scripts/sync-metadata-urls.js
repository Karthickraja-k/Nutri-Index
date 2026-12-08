/*
 * Point every store-listing URL at one canonical backend origin.
 *
 * Why
 *   The legal pages (privacy policy, terms, support, data deletion) are served
 *   by the backend, not a separate website. The metadata directory had three
 *   different dead hosts baked in (nutriindex-api.onrender.com and the
 *   never-registered nutriindex.app), which is a guaranteed review rejection:
 *   both stores open these URLs during review.
 *
 *   This script rewrites them in one shot so switching from a QA tunnel to the
 *   permanent Render/Railway origin is a single command:
 *
 *     node scripts/sync-metadata-urls.js https://nutri-index-api.onrender.com
 *
 * Rules
 *   - https only; the origin is validated so a typo cannot publish http://.
 *   - URLs inside the description are wrapped in parentheses. The store audit
 *     regex captures every non-space character, so a sentence-final URL would
 *     be reported as "https://host/path." (trailing period = dead URL).
 *   - Android copy says Google Play, Apple copy says App Store. Reusing Apple
 *     billing wording on Google Play is a metadata accuracy finding.
 *   - Files are written as LF without a BOM.
 *
 * Usage
 *   node scripts/sync-metadata-urls.js <https-origin>
 *   node scripts/sync-metadata-urls.js --check      # print current values
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const META = path.join(ROOT, 'metadata');

const URL_FILES = [
  'en-US/privacy_url.txt',
  'en-US/support_url.txt',
  'en-US/terms_url.txt',
  'android/en-US/privacy_url.txt',
  'android/en-US/support_url.txt'
];

function write(file, value) {
  const full = path.join(META, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, value.replace(/\r\n/g, '\n').replace(/\n*$/, '\n'), 'utf8');
  console.log('wrote', path.relative(ROOT, full), '->', value.trim());
}

function read(file) {
  try { return fs.readFileSync(path.join(META, file), 'utf8'); } catch (e) { return null; }
}

function subscriptionParagraph(origin, platform) {
  if (platform === 'google') {
    return 'Nutri Index is free to download with a limited daily allowance of scans and AI analyses. ' +
      'A Pro subscription removes those limits and unlocks alternatives, health modes and ring sync. ' +
      'Payment is charged to your Google Play account at confirmation of purchase. ' +
      'Subscription renews automatically unless auto-renew is turned off at least 24 hours before the end of the current period. ' +
      'Your account is charged for renewal within 24 hours before the end of the current period. ' +
      'Manage or cancel your subscription in Google Play (Payments and subscriptions). ' +
      'Terms of use (' + origin + '/terms) and the privacy policy (' + origin + '/privacy-policy) are published online.';
  }
  return 'Nutri Index is free to download with a limited daily allowance of scans and AI analyses. ' +
    'A Pro subscription removes those limits and unlocks alternatives, health modes and ring sync. ' +
    'Payment is charged to your App Store account at confirmation of purchase. ' +
    'Subscription renews automatically unless auto-renew is turned off at least 24 hours before the end of the current period. ' +
    'Your account is charged for renewal within 24 hours before the end of the current period. ' +
    'Manage or cancel your subscription in your App Store account settings after purchase. ' +
    'Terms of use (' + origin + '/terms) and the privacy policy (' + origin + '/privacy-policy) are published online.';
}

function patchDescription(file, origin, platform) {
  const text = read(file);
  if (text === null) { console.warn('skip missing', file); return; }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const idx = lines.findIndex((l) => /^Nutri Index is free to download/.test(l));
  if (idx === -1) { console.warn('no subscription paragraph in', file); return; }
  lines[idx] = subscriptionParagraph(origin, platform);
  const out = lines.join('\n').replace(/\n*$/, '\n');
  fs.writeFileSync(path.join(META, file), out, 'utf8');
  console.log('patched', path.relative(ROOT, path.join(META, file)));
}

function patchNativeStrings(origin) {
  const rel = 'frontend/android/app/src/main/res/values/strings.xml';
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { console.warn('skip missing', rel); return; }
  let text = fs.readFileSync(full, 'utf8');
  const map = {
    privacy_policy_url: origin + '/privacy-policy',
    terms_url: origin + '/terms',
    support_url: origin + '/support',
    data_deletion_url: origin + '/data-deletion'
  };
  let changed = 0;
  for (const name of Object.keys(map)) {
    const re = new RegExp('(<string name="' + name + '" translatable="false">)[^<]*(</string>)');
    if (re.test(text)) { text = text.replace(re, '$1' + map[name] + '$2'); changed++; }
  }
  fs.writeFileSync(full, text, 'utf8');
  console.log('patched', rel, '(' + changed + ' urls)');
}

function main() {
  const arg = String(process.argv[2] || '').trim();
  if (arg === '--check') {
    for (const f of URL_FILES) console.log(f, '=', String(read(f) || '').trim());
    for (const f of ['en-US/description.txt', 'android/en-US/description.txt']) {
      const line = String(read(f) || '').split('\n').find((l) => /^Nutri Index is free to download/.test(l)) || '';
      console.log(f, '::', line.slice(0, 200));
    }
    return;
  }
  const origin = arg.replace(/\/+$/, '');
  if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d{2,5})?$/.test(origin)) {
    console.error('usage: node scripts/sync-metadata-urls.js https://your-backend.example.com');
    console.error('       (https only, no path, no trailing slash)');
    process.exit(2);
  }
  write('en-US/privacy_url.txt', origin + '/privacy-policy');
  write('en-US/support_url.txt', origin + '/support');
  write('en-US/terms_url.txt', origin + '/terms');
  write('android/en-US/privacy_url.txt', origin + '/privacy-policy');
  write('android/en-US/support_url.txt', origin + '/support');
  patchDescription('en-US/description.txt', origin, 'apple');
  patchDescription('android/en-US/description.txt', origin, 'google');
  patchNativeStrings(origin);
  console.log('\nDone. Verify with: python scripts/metadata-audit.py metadata/en-US --check-urls');
}

main();
