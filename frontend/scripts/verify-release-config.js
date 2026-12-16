#!/usr/bin/env node
/**
 * Release configuration guard (v78.135).
 *
 * Why this exists: v78.134 shipped an APK with
 * window.__NUTRI_ENV__.BACKEND_URL = "". On a physical phone the only remaining
 * API candidate was the emulator loopback (10.0.2.2:3001), so every signup and
 * login waited 15 s and failed with "wall 15000ms exceeded". A release build
 * must never be produced with an empty/placeholder backend URL again.
 *
 * Usage:
 *   node scripts/verify-release-config.js
 *   ALLOW_LOCAL_BACKEND=1 node scripts/verify-release-config.js   # QA only
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const errors = [];
const warnings = [];

function getEnvField(appJs, field) {
  const m = appJs.match(/window\.__NUTRI_ENV__\s*=\s*\{[^\n]*\}/);
  if (!m) return null;
  const f = m[0].match(new RegExp('"' + field + '"\\s*:\\s*"([^"]*)"'));
  return f ? f[1] : null;
}

const app = read(path.join('www', 'app.js'));
const backend = getEnvField(app, 'BACKEND_URL');
const razorpay = getEnvField(app, 'RAZORPAY_KEY_ID');

if (!backend) {
  errors.push('BACKEND_URL is empty. Run: npm run set-backend https://<your-service>.onrender.com');
} else if (/^YOUR_|example\.com/i.test(backend)) {
  errors.push('BACKEND_URL is still a placeholder: ' + backend);
} else if (!/^https:\/\//i.test(backend)) {
  const localOk = process.env.ALLOW_LOCAL_BACKEND === '1' &&
    /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|10\.0\.3\.2)(:\d+)?$/i.test(backend);
  if (!localOk) errors.push('BACKEND_URL must be HTTPS for a release build: ' + backend);
}

// v78.135: quick tunnels (trycloudflare/ngrok) are ephemeral and die with the
// local process. They are fine for a QA APK but must never be a store build.
const EPHEMERAL_HOST = /(^|\.)(trycloudflare\.com|ngrok-free\.app|ngrok\.io|loca\.lt|serveo\.net|localhost\.run|serveousercontent\.com|lhr\.life)$/i;
if (backend && EPHEMERAL_HOST.test(new URL(backend).hostname)) {
  const qaOk = process.env.ALLOW_QA_TUNNEL === '1';
  if (!qaOk) errors.push('BACKEND_URL is an ephemeral tunnel (' + backend + '). Use a permanent HTTPS backend, or set ALLOW_QA_TUNNEL=1 for a QA-only build.');
  else warnings.push('QA build: BACKEND_URL is an ephemeral tunnel and will stop working when the tunnel closes.');
}

if (!razorpay) {
  warnings.push('RAZORPAY_KEY_ID is empty. Web/PWA Razorpay checkout will not open; Android Play Billing is unaffected.');
}

const cfg = JSON.parse(read(path.join('www', 'capacitor.config.json')));
if (!cfg.android || cfg.android.allowMixedContent !== false) {
  errors.push('www/capacitor.config.json must set android.allowMixedContent=false');
}
if (cfg.android && cfg.android.webContentsDebuggingEnabled === true) {
  errors.push('www/capacitor.config.json must not enable webContentsDebuggingEnabled');
}

const gradle = read(path.join('android', 'app', 'build.gradle'));
const vn = (gradle.match(/versionName\s+"([^"]+)"/) || [])[1];
const vc = (gradle.match(/versionCode\s+(\d+)/) || [])[1];
if (!vn || !vc) {
  errors.push('Could not read versionName/versionCode from android/app/build.gradle');
} else {
  const index = read(path.join('www', 'index.html'));
  if (!index.includes(vn)) errors.push('www/index.html does not contain versionName ' + vn);
  const assetIndex = path.join('android', 'app', 'src', 'main', 'assets', 'public', 'index.html');
  if (fs.existsSync(assetIndex) && !fs.readFileSync(assetIndex, 'utf8').includes(vn)) {
    errors.push('android assets/public/index.html does not contain versionName ' + vn + ' (sync www -> assets)');
  }
  const assetApp = path.join('android', 'app', 'src', 'main', 'assets', 'public', 'app.js');
  if (fs.existsSync(assetApp)) {
    const a = fs.readFileSync(assetApp, 'utf8');
    if (getEnvField(a, 'BACKEND_URL') !== backend) {
      errors.push('android assets/public/app.js BACKEND_URL differs from www/app.js (sync www -> assets)');
    }
  }
}

console.log('Release config check:');
console.log('  version      : ' + (vn || '?') + ' / ' + (vc || '?'));
console.log('  BACKEND_URL  : ' + (backend || '(empty)'));
console.log('  RAZORPAY_KEY : ' + (razorpay ? '(set)' : '(empty)'));
console.log('  mixedContent : ' + (cfg.android ? cfg.android.allowMixedContent : '?'));
for (const w of warnings) console.log('  WARN: ' + w);
if (errors.length) {
  for (const e of errors) console.error('  ERROR: ' + e);
  process.exit(1);
}
console.log('  RESULT: PASS');
