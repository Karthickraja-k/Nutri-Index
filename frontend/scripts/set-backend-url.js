#!/usr/bin/env node
'use strict';
// ============================================================================
// Point the shipped WebView bundle at a real backend.
//
//   node scripts/set-backend-url.js https://nutriindex-api.onrender.com
//   npx cap sync android
//   cd android && gradlew.bat assembleRelease
//
// This edits ONLY the public BACKEND_URL field in www/app.js. It never touches
// secrets: the Supabase service-role key, MiMo/NVIDIA/Gemini keys, Razorpay
// secret and ADMIN_TOKEN belong in the backend environment, never here.
// ============================================================================
const fs = require('fs');
const path = require('path');

const raw = process.argv[2];
if (!raw) {
  console.error('Usage: node scripts/set-backend-url.js https://your-backend.example.com');
  process.exit(2);
}

let parsed;
try {
  parsed = new URL(raw);
} catch (e) {
  console.error('Invalid URL: ' + raw);
  process.exit(2);
}

const localHosts = new Set(['localhost', '127.0.0.1', '10.0.2.2']);
const isLocal = parsed.protocol === 'http:' && localHosts.has(parsed.hostname);
if (parsed.protocol !== 'https:' && !isLocal) {
  console.error('Refusing non-HTTPS backend (only localhost/10.0.2.2 may use http).');
  process.exit(2);
}

const origin = parsed.origin;
const file = path.join(__dirname, '..', 'www', 'app.js');
let src = fs.readFileSync(file, 'utf8');
const re = /(window\.__NUTRI_ENV__\s*=\s*\{[^\n]*?"BACKEND_URL":")([^"]*)(")/;
if (!re.test(src)) {
  console.error('Could not find window.__NUTRI_ENV__ BACKEND_URL in ' + file);
  process.exit(1);
}
src = src.replace(re, (_m, a, _b, c) => a + origin + c);
fs.writeFileSync(file, src, 'utf8');

console.log('BACKEND_URL set to ' + origin);
console.log('Next:');
console.log('  1) npx cap sync android');
console.log('  2) cd android && gradlew.bat assembleRelease');
console.log('  3) verify the APK, then record its SHA-256');
