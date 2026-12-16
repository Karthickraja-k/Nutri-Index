const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const helmet = require('helmet');
const { createClient: _createAuthClient } = require('@supabase/supabase-js');
const morgan = require('morgan');
const crypto = require('crypto');
const multer = require('multer');

const {
  createOrder,
  createPlan,
  verifyPaymentSignature,
  verifyWebhookSignature,
  getPayment,
  fetchOrder,
  cancelSubscription: cancelRazorpaySub
} = require('./razorpay-client');

const { handleWebhook } = require('./webhook-handler');
const db = require('./database');
const quota = require('./quota');
const { eventIdFromPayload } = require('./webhook-idempotency');

// ==================== RATE LIMITING (dependency-free, in-memory) ====================
const rateLimitStore = new Map();
const rateLimit = (opts) => {
  // The default key is METHOD:PATH:IP, so every route gets its own independent
  // counter. Previously the store was keyed by the raw IP alone and SHARED across
  // all routes - one route's traffic exhausted another route's quota (e.g. a
  // verify-payment burst could knock out /api/subscription/cancel with spurious
  // 429 'Too many cancellation requests'). callers may still pass an explicit
  // keyFn to override.
  const { windowMs = 60000, max = 100, keyFn = (r) => r.method + ':' + r.path + ':' + r.ip, message = 'Too many requests' } = opts || {};
  return (req, res, next) => {
    const key = keyFn(req);
    const now = Date.now();
    let entry = rateLimitStore.get(key);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + windowMs };
      rateLimitStore.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ success: false, error: message });
    }
    next();
  };
};
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateLimitStore) { if (v.resetAt < now) rateLimitStore.delete(k); }
}, 60000);

// ==================== VALIDATION HELPERS ====================
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isPosInt = (v) => Number.isInteger(Number(v)) && Number(v) > 0;
const isEmail = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const sanitizeId = (v) => (typeof v === 'string' ? v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '');
// Strict input assertions: reject (never coerce) malformed body fields that
// feed database queries. Returns the value on success, null on violation —
// call sites respond 400 when null is returned.
const assertString = (value, maxLen) => {
  if (typeof value !== 'string') return null;
  if (value.length > (maxLen || 256)) return null;
  return value;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const assertUuid = (value) => (typeof value === 'string' && UUID_RE.test(value) ? value : null);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || null;
const isProduction = process.env.NODE_ENV === 'production';
// Payments are only "configured" when real credentials are present. A
// placeholder left in .env must not produce a confusing 500 from Razorpay -
// the API reports PAYMENTS_NOT_CONFIGURED instead, and no order is minted.
const _isPlaceholderSecret = (v) => !v || /your_|placeholder|change_?me|^x+$|^<|^YOUR/i.test(String(v).trim());
const PAYMENTS_KEY_SET = !!process.env.RAZORPAY_KEY_ID && !!process.env.RAZORPAY_KEY_SECRET
  && !_isPlaceholderSecret(process.env.RAZORPAY_KEY_ID) && !_isPlaceholderSecret(process.env.RAZORPAY_KEY_SECRET);
const WEBHOOK_SECRET_SET = !!process.env.RAZORPAY_WEBHOOK_SECRET && !_isPlaceholderSecret(process.env.RAZORPAY_WEBHOOK_SECRET);
// Authoritative price + duration catalog (prices in Rupees, but the wire/DB amount
// is in paise, so all comparisons multiply by 100). Both the client's short plan ids
// (monthly/bimonthly/quarterly) and the full Razorpay plan ids (plan_*_nutri) are
// covered so a client can never underpay by using an off-catalog id.
const PLAN_CATALOG = {
  monthly: 999, bimonthly: 2499, quarterly: 2799,
  plan_monthly_nutri: 999, plan_bimonthly_nutri: 2499, plan_quarterly_nutri: 2799
};
const PLAN_DURATIONS = {
  monthly: 1, bimonthly: 2, quarterly: 3,
  plan_monthly_nutri: 1, plan_bimonthly_nutri: 2, plan_quarterly_nutri: 3
};
const PLAN_CANONICAL = {
  monthly: 'monthly', bimonthly: 'bimonthly', quarterly: 'quarterly',
  plan_monthly_nutri: 'monthly', plan_bimonthly_nutri: 'bimonthly', plan_quarterly_nutri: 'quarterly'
};
const clampDiscountPct = (v) => { const n = Number(v); if (!Number.isFinite(n)) return 0; return Math.min(90, Math.max(0, Math.round(n))); };
const REFERRAL_PCT = 10;
// The free trial is THREE calendar days (must match quota.FREE_TRIAL_DAYS).
// This endpoint may not mint a longer trial than the documented free window.
const TRIAL_DEFAULT_DAYS = 3;
const TRIAL_MAX_DAYS = 3;

// ==================== USER AUTH GUARD ====================
// Lightweight check: verify the claimed userId exists in the users table.
// Prevents external callers from impersonating arbitrary users.
const verifyUserExists = async (req, res, next) => {
  const userId = (req.body && req.body.userId) || req.params.userId;
  if (!userId || !isNonEmptyString(userId)) return next();
  try {
    if (!db || typeof db.getUser !== 'function') return next();
    const u = await db.getUser(sanitizeId(userId));
    if (!u || !u.data) return res.status(403).json({ success: false, error: 'User not found' });
  } catch (e) {
    console.warn('Auth guard error:', e.message);
    return res.status(503).json({ success: false, error: 'Service temporarily unavailable' });
  }
  next();
};
// SECURITY (audit fix): owner-only gate. verifyUserExists only proves the user
// EXISTS - it never proved the CALLER is that user (IDOR). This middleware
// requires a valid Supabase session JWT whose subject equals the claimed id.
// Fail-closed: without Supabase env the ownership routes refuse instead of leaking.
const _sbAuth = process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  ? _createAuthClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;
const requireSelfAuth = async (req, res, next) => {
  const claimed = sanitizeId((req.body && req.body.userId) || req.params.userId || '');
  // Fail closed: a claimed identity is mandatory on every route using this
  // guard. Previously a missing userId passed straight through and let the
  // downstream existence check enumerate accounts without any token.
  if (!claimed) return res.status(400).json({ success: false, error: 'userId is required' });
  if (!_sbAuth) return res.status(503).json({ success: false, error: 'Auth is not configured on this server' });
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
  try {
    const { data, error } = await _sbAuth.auth.getUser(token);
    if (error || !data || !data.user) return res.status(401).json({ success: false, error: 'Invalid session token' });
    if (data.user.id !== claimed) return res.status(403).json({ success: false, error: 'Not allowed to access this user data' });
    req.authUserId = data.user.id;
    return next();
  } catch (e) {
    return res.status(401).json({ success: false, error: 'Invalid session token' });
  }
};
// STRICT variant: ALWAYS requires a valid Supabase JWT (fail-closed, no
// "no userId claimed -> pass through" hole) and sets req.authUserId from the
// token sub. Used by endpoints where identity is mandatory regardless of body
// content (/api/gemini, /api/upload, quota routes).
const requireAuthStrict = async (req, res, next) => {
  if (!_sbAuth) return res.status(503).json({ success: false, error: 'Auth is not configured on this server' });
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
  try {
    const { data, error } = await _sbAuth.auth.getUser(token);
    if (error || !data || !data.user) return res.status(401).json({ success: false, error: 'Invalid session token' });
    req.authUserId = data.user.id;
    req.authUser = data.user;
    req.authEmail = data.user.email || '';
    return next();
  } catch (e) {
    return res.status(401).json({ success: false, error: 'Invalid session token' });
  }
};
// ==================== ADMIN AUTH MIDDLEWARE ====================
// Admin access is granted by EITHER a valid X-Admin-Token (or Bearer admin
// token) compared in constant time, OR a valid Supabase JWT whose user has
// role 'admin' in the users table. The static-token path exists for the ops
// dashboard; the JWT path avoids shipping the admin token in clients.
const adminRateLimit = rateLimit({
  windowMs: 60000,
  max: 10,
  keyFn: (r) => 'admin:' + ((r.headers['x-admin-token'] || r.headers['authorization'] || 'anon').toString().slice(0, 64)) + '|' + r.ip,
  message: 'Too many admin requests'
});
const requireAdmin = async (req, res, next) => {
  const supplied = req.headers['authorization'] || req.headers['x-admin-token'] || '';
  const token = supplied.replace(/^Bearer\s+/i, '').trim();
  if (token && ADMIN_TOKEN) {
    const a = Buffer.from(String(token));
    const b = Buffer.from(String(ADMIN_TOKEN));
    if (a.length && a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return next();
    }
  }
  // Fallback: a valid Supabase JWT belonging to a user with role 'admin'.
  if (token && _sbAuth) {
    try {
      const { data, error } = await _sbAuth.auth.getUser(token);
      if (!error && data && data.user) {
        const u = await db.getUser(data.user.id);
        if (u && u.data && u.data.role === 'admin') {
          req.authUserId = data.user.id;
          return next();
        }
      }
    } catch (e) { /* fall through to 401 */ }
  }
  if (!ADMIN_TOKEN) return res.status(503).json({ success: false, error: 'Admin endpoint not configured' });
  return res.status(401).json({ success: false, error: 'Unauthorized' });
};

// Daily AI budget cap (per IP + verified user) so one caller cannot drain it.
const AI_DAILY_CAP = Number(process.env.AI_DAILY_CAP || 100);
// v78.113 PAID-UNLIMITED FIX: the single AI_DAILY_CAP above also blocked PAID
// users at 100 analyses/day, silently turning "unlimited" into a daily quota.
// Paid/admin users now skip the normal cap and only trip a far-higher
// EMERGENCY abuse-protection ceiling (configurable) — a runaway-script guard,
// never a routine usage limit. The authoritative free-tier 3/day lives in
// quotaSvc (server-side, DB-backed), not here.
const AI_PAID_EMERGENCY_CAP = Number(process.env.AI_PAID_EMERGENCY_CAP || 100000);
const _aiDaily = new Map();
const aiDailyGuard = async (req, res, next) => {
  const day = new Date().toISOString().slice(0, 10);
  let idPart = '';
  const _tok = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (_tok && _sbAuth) { try { const { data } = await _sbAuth.auth.getUser(_tok); if (data && data.user) idPart = data.user.id; } catch (_e) {} }
  const key = (req.ip || 'unknown') + '|' + idPart;
  let b = _aiDaily.get(key);
  if (!b || b.day !== day) { b = { day: day, n: 0 }; _aiDaily.set(key, b); }
  b.n += 1;
  if (_aiDaily.size > 20000) { _aiDaily.forEach(function (v, k) { if (v.day !== day) _aiDaily.delete(k); }); }
  // Paid/admin: no routine daily cap (unlimited entitlement). Only the
  // emergency abuse ceiling applies. Free/anon: AI_DAILY_CAP (the real
  // free-tier 3/day is enforced atomically by quotaSvc further down).
  let _cap = AI_DAILY_CAP;
  if (idPart && quotaSvc) {
    try { const a = await quotaSvc.resolveAccess(idPart); if (a && a.isPaid) _cap = AI_PAID_EMERGENCY_CAP; } catch (_qe) { /* fall back to normal cap */ }
  }
  if (b.n > _cap) return res.status(429).json({ success: false, error: 'Daily AI usage cap reached (' + _cap + '/day)' });
  return next();
};

const referralDiscountOf = (req) => { const n = Number(req.body && req.body.referralDiscount); return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), 90) : 0; };

// ==================== QUOTA SERVICE WIRING ====================
// Daily scan/AI quota limits (see quota.js + migrations/2026-10-28-quotas.sql).
const FREE_DAILY_SCANS = quota.FREE_DAILY_SCANS;   // 3
const FREE_DAILY_AI = quota.FREE_DAILY_AI;         // 3
const FREE_TRIAL_DAYS = quota.FREE_TRIAL_DAYS;     // 3
const QUOTA_TIMEZONE = process.env.QUOTA_TIMEZONE || quota.DEFAULT_TIMEZONE;
// Service-role client used by the quota service for the atomic usage RPCs.
// Null (no Supabase env) → quota routes respond 503 QUOTAS_NOT_CONFIGURED.
const quotaSvc = _sbAuth
  ? quota.createQuotaService({ supabase: _sbAuth, timezone: QUOTA_TIMEZONE })
  : null;

const app = express();
const PORT = process.env.PORT || 3001;

// Production deployments typically sit behind a reverse proxy (nginx, host
// proxy). Without this, req.ip (used by the rate-limiter above) would be the
// proxy's IP for EVERY user, collapsing every visitor into one shared rate-limit
// bucket. Set TRUST_PROXY=1 (or a hop count) in server/.env when the app is
// behind a proxy (default OFF - no behavior change for direct/socket binds or
// local dev).
const trustProxyEnv = process.env.TRUST_PROXY;
app.set(
  'trust proxy',
  trustProxyEnv === undefined || trustProxyEnv === '' || trustProxyEnv === '0' || trustProxyEnv === 'false'
    ? false
    : (trustProxyEnv === 'true' ? 1 : (Number.isInteger(Number(trustProxyEnv)) ? Number(trustProxyEnv) : false))
);
app.disable('x-powered-by');

// ==================== CLIENT ALLOWLIST ====================
// CORS is allowlist-only (never a wildcard). Origins come from CORS_ORIGINS
// (comma-separated) with a safe default set for the Capacitor app + local dev.
// Legacy ALLOWED_ORIGINS env is still honored for backward compatibility.
const DEFAULT_ORIGINS = [
  'capacitor://localhost',
  'https://localhost',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:8100',
  'capacitor://localhost:8100',
  'https://emxpkwxqpdhadncitqwp.supabase.co',
  'https://nutriindex.app',
  'https://www.nutriindex.app'
];
const envOrigins = (process.env.CORS_ORIGINS || process.env.ALLOWED_ORIGINS || '')
  .split(',').map(s => s.trim()).filter(Boolean);
if (isProduction && !process.env.CORS_ORIGINS && !process.env.ALLOWED_ORIGINS) {
  console.warn('[cors] CORS_ORIGINS is not set in production — falling back to the built-in default allowlist. Set CORS_ORIGINS in server/.env to control allowed origins.');
}
const ALLOWED_ORIGINS = new Set([...DEFAULT_ORIGINS, ...envOrigins]);

// Middleware
app.use(helmet());
// This server is a JSON API only (the Capacitor app is the UI). A browser-
// style CSP is meaningless here; serve a locked-down one so any accidental
// HTML rendering is inert.
app.use(helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'none'"],
    scriptSrc: ["'none'"],
    styleSrc: ["'none'"],
    imgSrc: ["'none'"],
    connectSrc: ["'none'"],
    fontSrc: ["'none'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"]
  }
}));
app.use(helmet.referrerPolicy({ policy: 'strict-origin-when-cross-origin' }));

// Correlation id for support + log tracing. Only a bounded, safe charset from
// the client is reused, so a caller cannot inject log lines or header breaks.
app.use((req, res, next) => {
  const inbound = String(req.get('x-request-id') || '');
  req.id = /^[A-Za-z0-9._-]{8,64}$/.test(inbound) ? inbound : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// Logging: development keeps the readable format. Production logs method, path
// WITHOUT the query string (search terms and emails are user data), status,
// duration and the request id. Request/response bodies are never logged.
if (isProduction) {
  morgan.token('safeurl', (req) => String(req.originalUrl || req.url || '').split('?')[0]);
  morgan.token('rid', (req) => req.id || '-');
  app.use(morgan(':method :safeurl :status :response-time[0]ms req=:rid', {
    skip: (req) => req.path === '/api/health' || req.path === '/api/health/live' || req.path === '/api/health/ready'
  }));
} else {
  app.use(morgan('dev'));
}

// Broad abuse guard: every API route is bounded regardless of the per-route
// limits below. The bucket is keyed by the Bearer token when one is present
// (sha256 prefix - no token is stored) and by IP otherwise, so many users
// behind one carrier-NAT IP do not throttle each other, and a single account
// cannot flood the API. Bodies are never inspected here.
const GLOBAL_RATE_MAX = Number(process.env.GLOBAL_RATE_MAX || 600);
app.use('/api', rateLimit({
  windowMs: 60000,
  max: GLOBAL_RATE_MAX,
  keyFn: (r) => {
    const auth = String(r.headers.authorization || '');
    if (auth.length > 24) return 'global:u:' + crypto.createHash('sha256').update(auth).digest('hex').slice(0, 24);
    return 'global:ip:' + r.ip;
  },
  message: 'Too many requests. Please slow down.'
}));
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ success: false, error: 'Origin not allowed by CORS' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Admin-Token');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ==================== INPUT SANITIZATION ====================
// Input is normalized (control characters/prototype keys) after JSON parsing
// (see the middleware below express.json). Output encoding is React's job;
// this server never renders HTML, so HTML-encoding on input only corrupted data.

// ==================== FILE UPLOAD SECURITY ====================
// Restrict file uploads: max 30MB, only images and PDFs, sanitize filenames
const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 30 * 1024 * 1024, // 30MB max
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'];
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
    const ext = '.' + file.originalname.split('.').pop().toLowerCase();
    if (!allowedMimes.includes(file.mimetype) || !allowedExts.includes(ext)) {
      return cb(new Error('Invalid file type. Only JPG, PNG, WebP, and PDF files are allowed.'), false);
    }
    // Sanitize filename: remove path traversal and special characters
    file.originalname = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, true);
  }
});

// Restore uploads are JSON backup files only — separate multer instance so the
// image/PDF allow-list above stays strict for scan-image uploads. Content is
// still validated by restoreBackup's strict JSON schema parsing (never trusted
// by declared mimetype), size capped well below the 30MB image limit.
const backupUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max for a JSON backup
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const ext = '.' + file.originalname.split('.').pop().toLowerCase();
    if (file.mimetype !== 'application/json' && file.mimetype !== 'text/plain') {
      return cb(new Error('Invalid file type. Backup restore accepts JSON files only.'), false);
    }
    if (ext !== '.json') {
      return cb(new Error('Invalid file type. Backup restore accepts JSON files only.'), false);
    }
    file.originalname = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, true);
  }
});

// Passwords are hashed and verified exclusively by Supabase Auth (GoTrue).
// This server never stores, hashes, compares or logs a password. The previous
// unused local bcrypt helpers were removed with the dependency.

// ==================== ERROR HANDLING - NO STACK TRACES IN PRODUCTION ====================
const safeErrorMessage = (err) => {
  // Never leak stack traces or internal details to the client
  if (isProduction) {
    return 'Internal server error';
  }
  return err.message || 'Internal server error';
};

// ==================== BACKUP/RESTORE MECHANISM ====================
const BACKUP_DIR = path.join(__dirname, 'backups');
const fs = require('fs');
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const createBackup = async () => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `backup-${timestamp}.json`);
  try {
    // Export all critical data
    const users = await db.getAllUsers ? await db.getAllUsers() : { data: [], error: null };
    const subscriptions = await db.getAllSubscriptions ? await db.getAllSubscriptions() : { data: [], error: null };
    const products = await db.getProducts ? await db.getProducts() : { data: [], error: null };
    const backupData = {
      timestamp: new Date().toISOString(),
      users: users.data || [],
      subscriptions: subscriptions.data || [],
      products: products.data || []
    };
    fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2));
    return { success: true, file: backupFile };
  } catch (e) {
    return { success: false, error: e.message };
  }
};

// v78.96 SECURITY/FUNCTIONALITY FIX:
// 1) multer runs with memoryStorage, so the upload arrives as req.file.buffer
//    (the old route passed req.file.path - undefined - and this helper only
//    ever worked on a filesystem path).
// 2) The old body was a STUB that returned success without restoring anything.
//    It now validates the backup shape strictly (allow-listed sections, array
//    types) and performs a real upsert through db.restoreBackup (service
//    client, keyed on primary key `id`). Error text is ours, never e.message,
//    so internal details never reach the client.
const restoreBackup = async (backupContent) => {
  try {
    const text = Buffer.isBuffer(backupContent) ? backupContent.toString('utf8') : String(backupContent || '');
    if (!text.trim()) return { success: false, error: 'Backup file is empty' };
    let data;
    try { data = JSON.parse(text); } catch (e) { return { success: false, error: 'Backup is not valid JSON' }; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { success: false, error: 'Backup has invalid structure' };
    const allowed = ['timestamp', 'users', 'subscriptions', 'products'];
    for (const k of Object.keys(data)) {
      if (!allowed.includes(k)) return { success: false, error: 'Unexpected section in backup: ' + sanitizeId(k) };
    }
    const hasSection = ['users', 'subscriptions', 'products'].some(k => data[k] !== undefined);
    if (!hasSection) return { success: false, error: 'Backup contains no data sections' };
    for (const k of ['users', 'subscriptions', 'products']) {
      if (data[k] !== undefined && !Array.isArray(data[k])) return { success: false, error: 'Backup section must be an array: ' + k };
    }
    if (!db || typeof db.restoreBackup !== 'function') return { success: false, error: 'Database restore is not configured' };
    const r = await db.restoreBackup(data);
    if (!r.success) return { success: false, error: 'Restore failed: ' + ((r.errors && r.errors[0]) || 'unknown error') };
    return { success: true, message: 'Backup restored successfully', counts: { users: r.users || 0, subscriptions: r.subscriptions || 0, products: r.products || 0 } };
  } catch (e) {
    console.error('[restore] failed:', e.message); // server-side log only
    return { success: false, error: 'Restore failed' };
  }
};

// Query values may be reflected into JSON/HTML. Escape only the two characters
// that can open an HTML tag (and strip null bytes); leave quotes/ampersands
// alone so legitimate searches such as "Lay's" still reach providers.
const sanitizeUrlValue = (v) => (typeof v === 'string' ? v.replace(/\0/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;') : v);
const sanitizeUrlObject = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeUrlObject);
  const out = {};
  for (const [key, val] of Object.entries(obj)) {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '');
    out[safeKey] = typeof val === 'string' ? sanitizeUrlValue(val) : sanitizeUrlObject(val);
  }
  return out;
};

// Raw body for webhook verification (up to 1MB). Must be registered BEFORE
// express.json so the signature is verified over the exact bytes received.
app.use('/api/webhook', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));

// ROOT-CAUSE FIX (v78.120): this sanitizer used to run BEFORE express.json(),
// so req.body was always undefined and JSON bodies were never sanitized. It now
// runs after parsing. It strips null/control characters and prototype-pollution
// keys, but deliberately does NOT HTML-encode stored values: React escapes every
// rendered value, and input encoding corrupted names such as "O'Brien". The
// webhook is skipped because its raw Buffer must remain byte-identical.
const stripUnsafeBody = (value, depth) => {
  if (depth > 20) return null;
  if (typeof value === 'string') return value.replace(/[\0\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (Array.isArray(value)) return value.map((v) => stripUnsafeBody(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key.replace(/[\0-\u001F\u007F]/g, '')] = stripUnsafeBody(val, depth + 1);
    }
    return out;
  }
  return value;
};
app.use((req, res, next) => {
  if (req.path === '/api/webhook') return next();
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = stripUnsafeBody(req.body, 0);
  }
  if (req.query && typeof req.query === 'object') req.query = sanitizeUrlObject(req.query);
  next();
});

// Root route
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Nutri Index Backend', health: (process.env.BACKEND_URL || 'http://localhost:' + PORT) + '/api/health' });
});

// Health check. Deliberately minimal: no node version, uptime, or memory
// figures (they aid fingerprinting and leak infrastructure details).
app.get('/api/health', async (req, res) => {
  let dbStatus = 'unknown';
  try {
    if (db && typeof db.testConnection === 'function') {
      dbStatus = (await db.testConnection()) ? 'connected' : 'unreachable';
    }
  } catch (e) {
    dbStatus = 'error';
  }
  res.json({ ok: true, db: dbStatus });
});

// Liveness: process is up (no dependency checks, nothing to leak).
app.get('/api/health/live', (req, res) => res.json({ ok: true }));

// Readiness: can this instance serve traffic? DB only — no credentials,
// table contents, or infrastructure detail in the response body.
app.get('/api/health/ready', async (req, res) => {
  let dbOk = false;
  try { dbOk = !!(db && typeof db.testConnection === 'function' && (await db.testConnection())); } catch (e) { dbOk = false; }
  res.status(dbOk ? 200 : 503).json({ ok: dbOk, ready: dbOk });
});

// ==================== PUBLIC LEGAL PAGES (no auth) ====================
// Both stores require PUBLISHED, REACHABLE policy/support URLs, and Google Play
// additionally requires a data-deletion URL for apps that create accounts. The
// in-app screens are not URLs a reviewer can open from the listing, so these
// routes serve the same content at stable https paths.
//
// v78.147: the global CSP is `default-src 'none'; style-src 'none'` (correct for
// a JSON API), which also stripped the styling from these HTML pages. Each legal
// route now sends its own strict CSP that permits only inline CSS - no scripts,
// no frames, no external origins.
const _legalEsc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const _legalUpdated = '7 December 2026';
const _LEGAL_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const _legalPage = (title, headline, intro, sections) => {
  const body = sections.map(([h, p]) => `<h2>${_legalEsc(h)}</h2><p>${_legalEsc(p)}</p>`).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="index,follow">
<title>${_legalEsc(title)}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#090909;color:#e4e4e7;margin:0;padding:24px;line-height:1.6}
main{max-width:760px;margin:0 auto}h1{color:#00c985;font-size:1.5rem}h2{color:#fff;font-size:1.05rem;margin-top:1.6em}
p{color:#a1a1aa}footer{color:#52525b;font-size:.8rem;margin-top:2.5em;border-top:1px solid #27272a;padding-top:1em}
a{color:#00c985}</style>
</head><body><main><h1>${_legalEsc(headline)}</h1><p>Last updated: ${_legalEsc(_legalUpdated)}</p>
<p>${_legalEsc(intro)}</p>
${body}
<footer>Nutri Index Technologies Pvt. Ltd. &middot; <a href="mailto:wecare@nutriindex.app">wecare@nutriindex.app</a></footer></main></body></html>`;
};
const _sendLegal = (res, title, headline, intro, sections) => {
  res.setHeader('Content-Security-Policy', _LEGAL_CSP);
  res.type('html').send(_legalPage(title, headline, intro, sections));
};

app.get(['/privacy-policy', '/privacy'], (req, res) => {
  _sendLegal(res, 'Nutri Index Privacy Policy', 'Nutri Index Privacy Policy',
    'Nutri Index Technologies Pvt. Ltd. operates the Nutri Index mobile application. This Privacy Policy explains how we collect, use, disclose and safeguard your information.', [
      ['1. Information We Collect', 'We collect name, email, mobile number, gender, health conditions, allergies, medications, dietary preferences, scan history, device information and usage analytics.'],
      ['2. How We Use Your Information', 'Your data is used to provide personalized nutrition scores, health recommendations and product alternatives, to operate your account and subscription, and to keep the service secure.'],
      ['3. Data Storage and Security', 'All data is encrypted in transit using TLS/HTTPS and at rest using AES-256 encryption. We use Supabase for secure cloud storage with per-user row-level security.'],
      ['4. Third-Party Services', 'We use Supabase for database, authentication and private file storage; Google Play Billing for Android subscriptions and Razorpay for web payments; and AI providers (Google Gemini, NVIDIA and Groq) to analyse product images and text you submit. We do not sell your personal data.'],
      ['5. Data Retention', 'Account and health data are kept while your account is active. When you delete your account we remove your profile, health data, scan history and analyses. Payment and tax records required by law are retained for the period required by applicable law.'],
      ['6. Your Rights', 'You can access, update or delete your personal data at any time through the app (Profile > Delete Account) or by emailing us. You may also request a copy of your data.'],
      ['7. Children', 'Nutri Index is not directed at children under 13 and we do not knowingly collect their personal data.'],
      ['8. Contact Us', 'For privacy-related queries or data deletion requests, email privacy@nutriindex.app.']
    ]);
});

app.get(['/terms', '/terms-of-service'], (req, res) => {
  _sendLegal(res, 'Nutri Index Terms of Service', 'Nutri Index Terms of Service',
    'These Terms govern your use of the Nutri Index application and services. By creating an account or using the app you agree to these Terms.', [
      ['1. The Service', 'Nutri Index provides product information, nutrition scores, ingredient analysis and AI-generated guidance. Scores and analyses are informational only and are not medical advice, diagnosis or treatment.'],
      ['2. Accounts', 'You must provide accurate information and keep your credentials secure. You are responsible for activity under your account. You may delete your account at any time in the app.'],
      ['3. Subscriptions and Payments', 'Nutri Index is free to download with a limited daily allowance of scans and AI analyses. A Pro subscription removes those limits. On Android, payment is charged to your Google Play account at confirmation of purchase and renews automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel in Google Play. On the web, payments are processed by Razorpay. Prices are shown before purchase and may change with notice.'],
      ['4. Refunds', 'Refunds for Google Play purchases are handled under Google Play policy. Refunds for web purchases follow the terms shown at checkout and applicable law.'],
      ['5. Acceptable Use', 'You must not abuse the service, attempt to bypass usage limits, scrape or automate access, upload unlawful content, or interfere with other users or the service.'],
      ['6. Product Information', 'Product data comes from labels, barcode databases, manufacturers and third-party sources. We do not guarantee that every value is complete or current. Always check the physical label, especially for allergens.'],
      ['7. Health Disclaimer', 'Always consult a qualified health professional before changing diet, medication or treatment. Never disregard professional advice because of something in the app.'],
      ['8. Changes and Contact', 'We may update these Terms; material changes will be announced in the app. Questions: wecare@nutriindex.app.']
    ]);
});

app.get(['/support', '/help'], (req, res) => {
  _sendLegal(res, 'Nutri Index Support', 'Nutri Index Support',
    'Need help with scanning, your account, subscriptions or data? We are here to help.', [
      ['Contact Us', 'Email wecare@nutriindex.app. Include your account email and, if relevant, the product barcode and a screenshot. We aim to reply within two business days.'],
      ['Account and Data Deletion', 'Delete your account in the app under Profile > Delete Account, or use our data deletion page at /data-deletion. Deletion removes your profile, health data and scan history.'],
      ['Subscriptions and Billing', 'Android subscriptions are managed by Google Play: open the Play Store > Payments and subscriptions > Subscriptions. Web payments are handled by Razorpay; email us with your payment reference.'],
      ['Scanning Problems', 'If a product is not recognised, try the barcode, the product name, or a clearer photo of the label in good light. Some products are not yet in public databases.'],
      ['Report Inaccurate Information', 'Product data can be incomplete. Email us the barcode and the correction and we will review it.']
    ]);
});

// Google Play requires a data-deletion URL for apps with accounts. This page
// explains every route and exactly what is removed vs retained.
app.get(['/data-deletion', '/account-deletion', '/delete-account'], (req, res) => {
  _sendLegal(res, 'Nutri Index Data Deletion', 'Delete Your Nutri Index Data',
    'You can delete your Nutri Index account and its data at any time. This page explains how and what happens.', [
      ['Option 1: In the App (fastest)', 'Open Nutri Index > Profile > Delete Account, type DELETE to confirm. You are signed out immediately and your data is removed.'],
      ['Option 2: Email Request', 'Email privacy@nutriindex.app from the address registered to your account with the subject "Delete my account". We verify ownership and complete deletion within 30 days.'],
      ['What Is Deleted', 'Your profile (name, email, mobile, gender), health conditions, allergies, medications, dietary preferences, family members, scan history, AI analyses, medical reports and app usage counters.'],
      ['What Is Retained', 'Payment and tax records required by law (for example purchase amount, date and payment reference) are retained for the period required by applicable law. These records do not include health data.'],
      ['Storage and Backups', 'Scanned images and reports are removed from private storage. Backup copies are purged on the normal backup rotation, within 30 days.'],
      ['Questions', 'Email privacy@nutriindex.app if you need help with a deletion request.']
    ]);
});


// ==================== ACCOUNT DELETION (self-service) ====================
// Apple 5.1.1(v) and the Play Console both require in-app account deletion
// for any app that creates accounts. This is the user's OWN account, proven
// by the same verified-JWT gate used for /api/profile, so a caller can only
// ever delete the identity their token resolves to. Data rows owned by the
// user are removed first, then the Supabase Auth user (which cascades the
// session). Retained records are limited to what the privacy policy discloses
// (payment records the law requires).
app.delete('/api/account', requireAuthStrict, async (req, res) => {
  try {
    if (!_sbAuth) return res.status(503).json({ ok: false, code: 'AUTH_NOT_CONFIGURED' });
    const uid = req.authUserId;
    const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';

    // 1) Delete the user's own rows. Each delete is best-effort: a table that
    //    does not exist must not block the account from being removed.
    //    v78.143 FIX: the old list used `eq('id', uid)` for every table. Only
    //    `users` is keyed by id; subscriptions/scan_history/usage_counters use
    //    `user_id` and subscriptions.id is a bigint, so the delete logged
    //    "invalid input syntax for type bigint" and silently left rows behind.
    //    It also referenced tables that do not exist (scans, profiles) and
    //    never touched usage_counters/referral rows. Orders and payments are
    //    intentionally retained (payment records the privacy policy discloses).
    const _ownedDeletes = [
      { table: 'scan_history', col: 'user_id' },
      { table: 'usage_counters', col: 'user_id' },
      { table: 'system_logs', col: 'user_id' },
      { table: 'referral_credits', col: 'referrer_user_id' },
      { table: 'referral_credits', col: 'referred_user_id' },
      { table: 'referral_codes', col: 'user_id' },
      { table: 'subscriptions', col: 'user_id' },
      { table: 'users', col: 'id' }
    ];
    // PostgREST reports a missing table as PGRST205 ("Could not find the table
    // ... in the schema cache") or 42P01; both are expected while a migration
    // is pending and must stay silent.
    const _missingTable = (code) => code === 'PGRST205' || code === 'PGRST106' || code === '42P01';
    for (const d of _ownedDeletes) {
      try {
        const { error } = await _sbAuth.from(d.table).delete().eq(d.col, uid);
        if (error && !_missingTable(error.code)) {
          console.warn(`[account] delete ${d.table}.${d.col} skipped:`, error.message);
        }
      } catch (te) {
        console.warn(`[account] delete ${d.table}.${d.col} threw:`, te.message);
      }
    }

    // 2) Delete the Supabase Auth user (kills all sessions and refresh tokens).
    if (!serviceKey) return res.status(503).json({ ok: false, code: 'SERVICE_NOT_CONFIGURED' });
    const r = await fetch(`${supaUrl}/auth/v1/admin/users/${uid}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok && r.status !== 404) {
      console.error('[account] auth delete failed with status', r.status);
      return res.status(502).json({ ok: false, code: 'ACCOUNT_DELETE_FAILED' });
    }
    console.log('[account] deleted user', uid);
    return res.json({ ok: true, deleted: true });
  } catch (e) {
    console.error('[account] DELETE failed:', e.message);
    return res.status(500).json({ ok: false, code: 'ACCOUNT_DELETE_FAILED' });
  }
});

// Authenticated diagnostics (admin token required). Exposes MiMo provider
// health + usage counters and quota wiring — NEVER the API key or any env
// value. Redacted by construction: mimoService.health()/snapshot() return
// booleans/numbers/model names only.
app.get('/api/health/diag', requireAdmin, (req, res) => {
  let mimo;
  try { mimo = require('./mimoService'); } catch (e) { mimo = null; }
  res.json({
    ok: true,
    ai: mimo ? { provider: mimo.health(), usage: mimo.snapshot() } : { configured: false },
    quotas: {
      freeDailyScans: FREE_DAILY_SCANS,
      freeDailyAi: FREE_DAILY_AI,
      freeTrialDays: FREE_TRIAL_DAYS,
      timezone: QUOTA_TIMEZONE,
      serviceUp: !!quotaSvc
    },
    anonAiAllowed: ALLOW_ANON_AI
  });
});

// ==================== PRODUCT SEARCH PROXY ====================
// The WebView cannot call search.openfoodfacts.org directly: that host sends
// no Access-Control-Allow-Origin header, so a browser fetch is blocked even
// though the API itself is healthy. OFF's legacy endpoint also returns
// intermittent 503s. This proxy runs the provider chain server-side (no CORS),
// caches successful lookups briefly, and never fabricates a product.
const _productSearchCache = new Map();
const _PRODUCT_SEARCH_TTL = 5 * 60 * 1000;
// v78.112 SEARCH ROOT-CAUSE FIX: this endpoint queried ONLY OpenFoodFacts +
// OpenBeautyFacts, so a medicine query ("paracetamol", "dolo 650") returned
// GROCERY products (root cause of "searching for a medicine returns food" and
// "search returns unrelated results"). Now:
//   * intent detection reorders providers - medicine queries hit OpenFDA
//     (authorized drug label database) and NEVER fall through to grocery DBs,
//     beauty queries hit OpenBeautyFacts first
//   * every result must share >=1 meaningful query token with the query
//     (word-level relevance filter) - unrelated products are dropped, not
//     merely ranked lower
//   * zero relevant hits -> honest empty list (never an unrelated product)
const _PS_STOP = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'from', 'pack', 'box', 'into', 'your', 'have', 'buy', 'price']);
const _psTokens = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => (t.length >= 3 && !_PS_STOP.has(t)) || (t.length >= 2 && /\d/.test(t)));
const _psRelevant = (p, tokens, isBarcode) => {
  if (isBarcode || !tokens.length) return true;
  // Short single-word queries ("coke") trust the provider's own ranking -
  // strict filtering would drop genuine abbreviations.
  if (tokens.length < 2 && !tokens.some((t) => t.length >= 5)) return true;
  const parts = [p && p.product_name, p && p.product_name_en, p && p.ingredients_text];
  const br = p && p.brands;
  parts.push(Array.isArray(br) ? br.join(' ') : br);
  const cat = p && p.categories;
  parts.push(Array.isArray(cat) ? cat.join(' ') : cat);
  const ct = p && p.categories_tags;
  parts.push(Array.isArray(ct) ? ct.join(' ') : '');
  const hay = parts.filter(Boolean).join(' ').toLowerCase();
  if (!hay) return false;
  const words = hay.split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some((t) =>
    hay.indexOf(t) !== -1 ||
    words.some((w) => (t.length >= 4 && w.length >= 4 && (w.indexOf(t) === 0 || t.indexOf(w) === 0))));
};
const _psFdaNorm = (r) => {
  const of = (r && r.openfda) || {};
  const name = (Array.isArray(of.brand_name) && of.brand_name[0]) || (Array.isArray(of.generic_name) && of.generic_name[0]) || '';
  if (!name) return null;
  const txt = (v) => (Array.isArray(v) ? v.filter(Boolean).join(' ') : (v || ''));
  return {
    product_name: name,
    brands: txt(of.brand_name) || txt(of.generic_name),
    categories: 'Medicine',
    nutriments: {},
    ingredients_text: txt(of.substance_name),
    allergens_tags: [],
    traces_tags: [],
    image_front_small_url: '',
    code: '',
    medicine: true,
    medicine_info: {
      indications: txt(r.indications_and_usage).slice(0, 600),
      warnings: txt(r.warnings || r.boxed_warning).slice(0, 600),
      dosage: txt(r.dosage_and_administration).slice(0, 400)
    }
  };
};
app.get('/api/product-search',
  rateLimit({ windowMs: 60000, max: 60, keyFn: (r) => 'psearch:' + r.ip, message: 'Too many product searches' }),
  async (req, res) => {
    const q = String((req.query && req.query.q) || '').trim().slice(0, 120);
    if (!q) return res.status(400).json({ ok: false, error: 'Query required' });
    // v78.142 SCAN-MODE HINT: a medicine/cosmetic scan often carries only a
    // BRAND name ("Dolo 650", "Dove Beauty Bar") that the keyword heuristic
    // below cannot classify, so the query fell through to the food database and
    // the scan stayed unverified. The client now sends the scan mode and the
    // server honours it as an explicit provider constraint.
    const _modeRaw = String((req.query && req.query.mode) || '').trim().toLowerCase();
    const modeHint = /med|drug|pharma/.test(_modeRaw) ? 'medicine'
      : /cosmet|beauty|skin|hair/.test(_modeRaw) ? 'cosmetics'
      : /food|grocery|packaged|produce|meal|cooked/.test(_modeRaw) ? 'food' : '';
    const cacheKey = modeHint + '|' + q.toLowerCase();
    const cached = _productSearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ ok: true, source: cached.source, query: q, products: cached.products, cached: true });
    }
    const enc = encodeURIComponent(q);
    const fields = 'product_name,brands,nutriscore_score,nutrition_grades,nutriments,ingredients_text,allergens_tags,traces_tags,image_front_small_url,code,categories';
    const qTokens = _psTokens(q);
    const isBarcode = /^\d{8,14}$/.test(q);
    // v78.149: barcode lookups must use the OFF/OBF product-by-barcode API.
    // Previously a scanned barcode was fed to the keyword search endpoints,
    // which returned zero products for real barcodes (live: 737628064502 ->
    // 0 results). Product-by-code is the authoritative record for the code.
    if (isBarcode) {
      const _bcProviders = [
        { id: 'off-barcode', base: 'https://world.openfoodfacts.org' },
        { id: 'obf-barcode', base: 'https://world.openbeautyfacts.org' }
      ];
      for (const _bc of _bcProviders) {
        try {
          const _br = await fetch(_bc.base + '/api/v2/product/' + enc + '.json?fields=' + fields, { signal: AbortSignal.timeout(6500) });
          if (!_br.ok) continue;
          const _bd = await _br.json();
          if (!(_bd && _bd.status === 1 && _bd.product)) continue;
          const _bp = _bd.product;
          if (!_bp.code) _bp.code = q;
          if (_productSearchCache.size > 200) {
            const _firstB = _productSearchCache.keys().next().value;
            _productSearchCache.delete(_firstB);
          }
          _productSearchCache.set(cacheKey, { source: _bc.id, products: [_bp], expiresAt: Date.now() + _PRODUCT_SEARCH_TTL });
          return res.json({ ok: true, source: _bc.id, query: q, products: [_bp] });
        } catch (_be) { /* try the next genuine provider */ }
      }
      return res.json({ ok: true, source: null, query: q, products: [] });
    }
    const medIntent = modeHint === 'medicine' || (modeHint !== 'food' && /\b(tablet|tablets|capsule|caps|syrup|suspension|injection|medicine|drug|pharmacy|paracetamol|acetaminophen|ibuprofen|aspirin|antibiotic|antihistamine|cetirizine|montelukast|metformin|atorvastatin|amlodipine|losartan|omeprazole|pantoprazole|azithromycin|amoxicillin|insulin|dosage|side effects)\b/i.test(q));
    const beautyIntent = modeHint === 'cosmetics' || (modeHint !== 'food' && !medIntent && !/ice\s*cream/i.test(q) && /\b(cream|lotion|shampoo|conditioner|serum|foundation|lipstick|moisturizer|cleanser|sunscreen|cosmetic|deodorant|perfume|makeup|face wash|hair oil|skin care|skincare)\b/i.test(q));
    const fdaProviders = [
      { id: 'openfda-brand', fda: true, beauty: false, url: 'https://api.fda.gov/drug/label.json?search=' + encodeURIComponent('openfda.brand_name:"' + q + '"') + '&limit=10' },
      { id: 'openfda-generic', fda: true, beauty: false, url: 'https://api.fda.gov/drug/label.json?search=' + encodeURIComponent('openfda.generic_name:"' + q + '"') + '&limit=10' },
      { id: 'openfda-fulltext', fda: true, beauty: false, url: 'https://api.fda.gov/drug/label.json?search=' + enc + '&limit=10' }
    ];
    if (medIntent && /paracetamol/i.test(q)) {
      const q2 = q.replace(/paracetamol/gi, 'acetaminophen');
      const enc2 = encodeURIComponent(q2);
      fdaProviders.push({ id: 'openfda-generic-acetaminophen', fda: true, beauty: false, _tokens: ['acetaminophen'], url: 'https://api.fda.gov/drug/label.json?search=' + encodeURIComponent('openfda.generic_name:"acetaminophen"') + '&limit=10' });
    }
    const offProviders = [
      { id: 'off-legacy', beauty: false, url: 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + enc + '&search_simple=1&action=process&json=1&page_size=10&fields=' + fields },
      { id: 'off-search', beauty: false, url: 'https://search.openfoodfacts.org/search?q=' + enc + '&page_size=10' },
      { id: 'off-in', beauty: false, url: 'https://in.openfoodfacts.org/cgi/search.pl?search_terms=' + enc + '&search_simple=1&action=process&json=1&page_size=10&fields=' + fields },
      { id: 'beauty-legacy', beauty: true, url: 'https://world.openbeautyfacts.org/cgi/search.pl?search_terms=' + enc + '&search_simple=1&action=process&json=1&page_size=10&fields=' + fields }
    ];
    // Medicine queries: drug labels ONLY. A grocery list for a drug query is
    // wrong even as a fallback (provider failure => honest empty, never food).
    const providers = medIntent ? fdaProviders
      : beautyIntent ? [offProviders[3], offProviders[0], offProviders[1], offProviders[2]]
      : offProviders;
    const deadline = Date.now() + 14000;
    for (const p of providers) {
      if (Date.now() >= deadline) break;
      try {
        const ms = Math.max(1200, Math.min(6500, deadline - Date.now()));
        const r = await fetch(p.url, { signal: AbortSignal.timeout(ms) });
        if (!r.ok) continue;
        const data = await r.json();
        let raw = [];
        if (p.fda) raw = (data && data.results) || [];
        else raw = (data && (data.products || data.hits)) || [];
        let products = raw.filter((x) => x && (x.product_name || x.product_name_en || (p.fda && x.openfda)));
        if (p.fda) products = products.map(_psFdaNorm).filter(Boolean);
        const _toks = Array.isArray(p._tokens) ? p._tokens : qTokens;
        products = products.filter((x) => _psRelevant(x, _toks, isBarcode)).slice(0, 10);
        if (!products.length) continue;
        if (_productSearchCache.size > 200) {
          const first = _productSearchCache.keys().next().value;
          _productSearchCache.delete(first);
        }
        _productSearchCache.set(cacheKey, { source: p.id, products, expiresAt: Date.now() + _PRODUCT_SEARCH_TTL });
        return res.json({ ok: true, source: p.id, query: q, products });
      } catch (e) {
        // try the next genuine provider
      }
    }
    return res.json({ ok: true, source: null, query: q, products: [] });
  });

// ==================== ORDER CREATION ====================
app.post('/api/create-order',
  rateLimit({ windowMs: 60000, max: 30, message: 'Too many order requests' }),
  requireAuthStrict,
  async (req, res) => {
    try {
      const { amount, currency, planId, userId, email, autoRenew } = req.body;

      if (!isPosInt(amount) || !isNonEmptyString(planId)) {
        return res.status(400).json({ success: false, error: 'Valid amount and planId are required' });
      }
      if (planId.length > 128 || (userId !== undefined && userId !== null && assertString(userId, 128) === null)) {
        return res.status(400).json({ success: false, error: 'Invalid planId or userId' });
      }
      if (amount > 5000000) {
        return res.status(400).json({ success: false, error: 'Amount out of range' });
      }
      if (email !== undefined && email !== null && email !== '' && !isEmail(email)) {
        return res.status(400).json({ success: false, error: 'Invalid email' });
      }

      const safePlanId = sanitizeId(planId);
      if (!safePlanId) {
        return res.status(400).json({ success: false, error: 'Invalid planId' });
      }
      // v78.120 SECURITY: purchase identity is taken from the verified JWT, not
      // from the request body. Before this, an unauthenticated caller could stamp
      // ANY user_id into a Razorpay order, and verify-payment would then create a
      // subscription owned by that victim. A caller may only buy for themselves.
      const claimedUserId = userId ? sanitizeId(userId) : '';
      if (claimedUserId && claimedUserId !== req.authUserId) {
        return res.status(403).json({ success: false, error: 'Not allowed to create an order for another user' });
      }
      const safeUserId = req.authUserId;
      if (!safeUserId) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      // Reject off-catalog plans outright: a client may not invent its own plan id
      // at a price we never authorized.
      if (!(safePlanId in PLAN_CATALOG)) {
        return res.status(400).json({ success: false, error: 'Unknown plan' });
      }
      const canonicalPlanId = PLAN_CANONICAL[safePlanId];

      if (!PAYMENTS_KEY_SET) {
        return res.status(503).json({ success: false, error: 'PAYMENTS_NOT_CONFIGURED' });
      }

      // Referral discounts are earned server-side only: a discount may be applied
      // exclusively by a referrer who holds a pending referral credit.
      const referralDiscount = referralDiscountOf(req);
      if (referralDiscount !== 0 && referralDiscount !== REFERRAL_PCT) {
        return res.status(400).json({ success: false, error: 'Invalid referral discount' });
      }
      if (referralDiscount > 0) {
        if (!safeUserId) return res.status(400).json({ success: false, error: 'userId is required to apply a referral discount' });
        const creditRes = await db.findPendingCredit(safeUserId);
        if (creditRes.error) {
          console.error('Referral credit check DB error:', creditRes.error);
          return res.status(500).json({ success: false, error: 'Service temporarily unavailable' });
        }
        if (!creditRes.data) {
          return res.status(400).json({ success: false, error: 'No referral credit available' });
        }
      }
      if (typeof PLAN_CATALOG[safePlanId] === 'number') {
        const expectedPaise = Math.round(PLAN_CATALOG[safePlanId] * 100 * (100 - referralDiscount) / 100);
        if (Number(amount) !== expectedPaise) {
          return res.status(400).json({ success: false, error: 'Amount does not match plan price after referral discount' });
        }
      }
      if (safeUserId) {
        await db.registerReferralCode(safeUserId, ''.concat(req.body.referralCodeToRegister || '', '')).catch(() => {});
      }

      const receipt = `nutri_${safePlanId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      // The used referral code is persisted to the Razorpay order notes so that at
      // verify-time it can be read back from Razorpay (server-authoritative), rather
      // than trusting whatever code the client re-sends. This fixes both the
      // "referrer never credited" case and the "credit any arbitrary user" hole.
      const refCodeToStamp = String(req.body.referralCode || '').trim().toUpperCase();
      const result = await createOrder(amount, currency || 'INR', receipt, {
        plan_id: canonicalPlanId,
        user_id: safeUserId || 'anonymous',
        platform: 'nutri_index',
        auto_renew: autoRenew ? 'true' : 'false',
        referral_discount: String(referralDiscount || 0),
        referral_code: refCodeToStamp
      });

      if (result.success) {
        // discount is intentionally omitted: the live 'orders' table has no discount
        // column. It is re-derived at verify-time from the referrer's pending credit
        // (referralDiscountOf), so nothing is lost by not persisting it.
        const _orderRes = await db.createOrder({
          razorpay_order_id: result.order.id,
          amount: Number(result.order.amount) || Number(amount) || 0,
          currency: currency || 'INR',
          plan_id: canonicalPlanId,
          user_id: safeUserId || null,
          status: 'created',
          created_at: new Date().toISOString()
        });
        if (_orderRes && _orderRes.error) {
          console.error('Orders DB write failed; verify-payment will attribute from Razorpay order notes:', _orderRes.error.message || _orderRes.error);
        }

        return res.json({
          success: true,
          orderId: result.order.id,
          amount: result.order.amount,
          currency: result.order.currency
        });
      } else {
        console.error('Create order failed:', result.error);
        return res.status(500).json({ success: false, error: 'Payment service unavailable' });
      }
    } catch (error) {
      console.error('Create order error:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
);

// ==================== PAYMENT VERIFICATION ====================
app.post('/api/verify-payment',
  rateLimit({ windowMs: 60000, max: 40, message: 'Too many verification requests' }),
  requireAuthStrict,
  async (req, res) => {
    try {
      const {
        razorpay_payment_id,
        razorpay_order_id,
        razorpay_signature,
        planId,
        duration,
        amount,
        userId,
        email,
        autoRenew
      } = req.body;

      if (!isNonEmptyString(razorpay_payment_id) || !isNonEmptyString(razorpay_order_id) || !isNonEmptyString(razorpay_signature)) {
        return res.status(400).json({ verified: false, error: 'Missing payment details' });
      }

      if (!PAYMENTS_KEY_SET) {
        return res.status(503).json({ verified: false, error: 'PAYMENTS_NOT_CONFIGURED' });
      }

      // 1. Verify payment signature
      const isValid = verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);

      if (!isValid) {
        console.error('Payment signature verification failed');
        return res.status(400).json({ verified: false, error: 'Invalid payment signature' });
      }

      // 2. Fetch payment details from Razorpay (authoritative amount + capture state).
      //    If Razorpay is unreachable we MUST abort - never fall back to the
      //    client-supplied amount.
      const paymentResult = await getPayment(razorpay_payment_id);
      if (!paymentResult.success) {
        console.error('Razorpay payment fetch failed:', paymentResult.error);
        return res.status(502).json({ verified: false, error: 'Unable to confirm payment with Razorpay' });
      }
      if (paymentResult.payment.status !== 'captured') {
        return res.status(400).json({ verified: false, error: 'Payment not captured' });
      }
      const capturedPaise = Number.isInteger(paymentResult.payment.amount) ? paymentResult.payment.amount : 0;
      if (!capturedPaise) {
        return res.status(502).json({ verified: false, error: 'Unable to read payment amount' });
      }

      // 2b. Idempotency guard: if this payment was already recorded, do NOT mint a
      // second subscription. Return the existing verified state instead.
      const existingPayment = await db.findPaymentByRazorpayId(razorpay_payment_id);
      if (existingPayment.data) {
        // Never disclose another account's subscription, even to a caller who
        // happens to hold a valid signature for that payment.
        const existingOwner = existingPayment.data.user_id || null;
        if (existingOwner && existingOwner !== req.authUserId) {
          return res.status(403).json({ verified: false, error: 'This payment belongs to another account' });
        }
        const existingSub = await db.getSubscriptionByPaymentId(razorpay_payment_id);
        return res.json({
          verified: true,
          alreadyProcessed: true,
          subscription: existingSub.data || null
        });
      }

      // 3. Attribute the purchase to the user/plan/amount the backend itself stored
      // at order-creation time (DB), plus the referral code stamped into the Razorpay
      // order notes (server-authoritative). The client-supplied userId/planId/amount/
      // referralCode are NOT trusted here - without a matching order the purchase
      // cannot be attributed.
      // 2c. Attribute the purchase from our DB order, falling back to the notes we
      // stamped into the Razorpay order at creation time if the DB row is missing
      // (e.g. transient DB write loss right after order creation). Both sources are
      // server-authoritative - the notes were set by this backend and clients cannot
      // edit them - so a paid-but-unverifiable purchase should never happen.
      const orderRes = await db.getOrder(razorpay_order_id);
      const rzOrderRes = await fetchOrder(razorpay_order_id);
      const rzNotes = (rzOrderRes.success && rzOrderRes.order && rzOrderRes.order.notes) ? rzOrderRes.order.notes : null;
      let order = orderRes.data;
      if (!order && rzOrderRes.success && rzOrderRes.order && rzNotes) {
        order = {
          user_id: (rzNotes.user_id && rzNotes.user_id !== 'anonymous') ? String(rzNotes.user_id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : null,
          plan_id: (rzNotes.plan_id && rzNotes.plan_id in PLAN_CATALOG) ? rzNotes.plan_id : null,
          amount: Number.isInteger(rzOrderRes.order.amount) ? rzOrderRes.order.amount : 0,
          discount: Number.isFinite(Number(rzNotes.referral_discount)) ? Number(rzNotes.referral_discount) : 0
        };
      }
      if (!order || (!order.user_id && !order.plan_id)) {
        return res.status(400).json({ verified: false, error: 'Unknown order' });
      }
      // 3a. The Razorpay-captured amount (paise) must equal the amount this backend
      // itself authorized when it created the order. Any mismatch (partial capture /
      // client tampering) rejects the verification. Also reject zero/negative orders.
      if (!Number.isInteger(order.amount) || order.amount <= 0) {
        return res.status(400).json({ verified: false, error: 'Invalid order amount' });
      }
      if (capturedPaise !== order.amount) {
        return res.status(400).json({ verified: false, error: 'Captured amount does not match order amount' });
      }
      const paidUser = order.user_id || req.authUserId || null;
      // The order must belong to the authenticated payer. Older orders created
      // without a userId (legacy 'anonymous' orders) are attributed to the
      // verified payer instead of being unlocked for nobody.
      if (order.user_id && order.user_id !== req.authUserId) {
        return res.status(403).json({ verified: false, error: 'This payment belongs to another account' });
      }
      const authPlanId = order.plan_id || null;
      const authDiscount = Number.isInteger(order.discount) ? order.discount : 0;

      // 3b. Read the authoritative referral code from the Razorpay order notes ONLY.
      // Never trust client-supplied referralCode to prevent referral credit injection.
      let authRefCode = '';
      if (rzNotes && rzNotes.referral_code) {
        authRefCode = String(rzNotes.referral_code).trim().toUpperCase();
      }

      // 4. Calculate subscription dates from the authoritative plan duration ONLY.
      // Never fall back to client-supplied duration to prevent 10-year subscription exploit.
      const authDuration = (authPlanId && PLAN_DURATIONS[authPlanId]) || 1;
      const startDate = new Date();
      const endDate = new Date();
      endDate.setMonth(endDate.getMonth() + authDuration);

      // 5. Store payment record. Amount is the Razorpay-captured value in paise -
      //    consistent with orders.amount (also paise) - and never the client amount.
      const paymentRecord = {
        razorpay_payment_id,
        razorpay_order_id,
        user_id: paidUser,
        amount: capturedPaise,
        currency: 'INR',
        status: 'success',
        plan_id: authPlanId,
        method: paymentResult.payment?.method || 'razorpay',
        created_at: new Date().toISOString()
      };
      const payIns = await db.createPayment(paymentRecord);
      // 5b. Duplicate-payment race: two concurrent verifies both passed the guard,
      // so this insert hit the UNIQUE constraint. Treat as already processed.
      if (payIns.error) {
        const existingPay = await db.findPaymentByRazorpayId(razorpay_payment_id);
        if (existingPay.data) {
          const dupSub = await db.getSubscriptionByPaymentId(razorpay_payment_id);
          return res.json({ verified: true, alreadyProcessed: true, subscription: dupSub.data || null });
        }
        return res.status(409).json({ verified: false, error: 'Payment already processed' });
      }

      // 6. Create the subscription record (authoritative plan/user). The purchase is
      //    order-based (one-time); auto-renew intent is returned to the client but is
      //    NOT written to the DB - the live 'subscriptions' table has no
      //    auto_renew/plan_name/recurring columns, so trying to insert them would fail
      //    the purchase AFTER the payment was already captured and recorded. The flag
      //    is persisted client-locally. Recurring billing would require switching the
      //    checkout to a real Razorpay subscription - out of scope for the order model.
      const autoRenewOn = autoRenew !== false;
      const subscriptionRecord = {
        user_id: paidUser,
        plan_id: authPlanId,
        razorpay_payment_id,
        razorpay_order_id,
        status: 'active',
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
        duration_months: authDuration,
        amount: capturedPaise,
        created_at: new Date().toISOString()
      };
      const subIns = await db.createSubscription(subscriptionRecord);
      if (subIns.error) {
        console.error('Subscription insert failed:', subIns.error);
        return res.status(500).json({ verified: false, error: 'Could not finalize subscription' });
      }

      // 7. Update order status
      await db.updateOrder(razorpay_order_id, {
        status: 'paid',
        payment_id: razorpay_payment_id,
        updated_at: new Date().toISOString()
      });

      // 8. Referral: consume the referrer's discount credit when this order used one
      const _paidUser = paidUser;
      const _refCode8 = authRefCode;
      if (authDiscount >= REFERRAL_PCT && _refCode8) {
        const _refOwner = await db.getReferralCodeByCode(_refCode8);
        const _referrerId = _refOwner && _refOwner.data && _refOwner.data.user_id;
        if (_referrerId) {
          const _lCredit = await db.findPendingCredit(_referrerId);
          if (_lCredit.data && _lCredit.data.id) await db.consumeCredit(_lCredit.data.id, razorpay_order_id);
        }
      }

      // 9. Referral: if this purchase used a referral code (server-authoritative),
      //    credit the referrer 10% off their NEXT subscription (dedup per refer).
      const _refCode = authRefCode;
      let referralApplied = false;
      if (_refCode && _paidUser) {
        const _rc = await db.getReferralCodeByCode(_refCode);
        if (_rc.data && _rc.data.user_id && _rc.data.user_id !== _paidUser) {
          const _co = await db.creditReferrer(_rc.data.user_id, _paidUser, REFERRAL_PCT);
          referralApplied = !_co.error && !!_co.data;
        }
      }

      return res.json({
        verified: true,
        autoRenew: autoRenewOn,
        referralApplied: referralApplied,
        subscription: {
          planId: authPlanId,
          status: 'active',
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          paymentId: razorpay_payment_id,
          autoRenew: autoRenewOn
        }
      });
    } catch (error) {
      console.error('Verify payment error:', error);
      res.status(500).json({ verified: false, error: 'Internal server error' });
    }
  }
);

// ==================== SUBSCRIPTION MANAGEMENT ====================
app.get('/api/subscription/:userId',
  rateLimit({ windowMs: 60000, max: 60, message: 'Too many requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const { userId } = req.params;
      if (!isNonEmptyString(userId)) return res.status(400).json({ success: false, error: 'Invalid userId' });
      const { data, error } = await db.getSubscription(sanitizeId(userId));
      if (error) throw error;
      res.json({ success: true, subscription: data });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

app.post('/api/subscription/cancel',
  rateLimit({ windowMs: 60000, max: 15, message: 'Too many cancellation requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const { subscriptionId, userId } = req.body;
      if (!isNonEmptyString(subscriptionId) || !isNonEmptyString(userId)) {
        return res.status(400).json({ success: false, error: 'subscriptionId and userId are required' });
      }
      if (assertString(subscriptionId, 128) === null || assertString(userId, 128) === null) {
        return res.status(400).json({ success: false, error: 'Invalid subscriptionId or userId' });
      }
      const safeSubId = sanitizeId(subscriptionId);
      const safeUserId = sanitizeId(userId);
      // Verify ownership: the subscription must belong to this user
      const subCheck = await db.getSubscription(safeUserId);
      if (!subCheck.data) {
        return res.status(403).json({ success: false, error: 'Not authorized to cancel this subscription' });
      }
      // Use the razorpay_subscription_id from the DB record for the Razorpay API call
      const razorpaySubId = subCheck.data.razorpay_subscription_id;
      if (razorpaySubId && !String(razorpaySubId).startsWith('trial-')) {
        await cancelRazorpaySub(razorpaySubId, true).catch(() => {});
      }
      // Update the subscription status in DB. ALWAYS scoped to the
      // authenticated user's id — the client-supplied subscriptionId is never
      // used as a lookup key on its own (IDOR). subCheck above already proved
      // this user owns an active subscription; the update targets that same
      // razorpay_subscription_id AND user_id.
      await db.updateSubscription(razorpaySubId || safeSubId, {
        status: 'cancelled',
        cancelled_at: new Date().toISOString()
      }, { userId: safeUserId });
      return res.json({ success: true, message: 'Subscription cancelled' });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== AUTO-RENEW MANAGEMENT ====================
app.post('/api/subscription/auto-renew',
  rateLimit({ windowMs: 60000, max: 15, message: 'Too many requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const { userId, enabled } = req.body;
      const autoRenew = enabled !== false;
      if (!isNonEmptyString(userId)) {
        return res.status(400).json({ success: false, error: 'userId is required' });
      }
      const safeUserId = sanitizeId(userId);

      // Persist the flag server-side
      const renewResult = await db.updateAutoRenew(safeUserId, autoRenew);

      // If disabling, also cancel the Razorpay subscription at cycle end so no further charges
      if (!renewResult.found) {
        return res.status(404).json({ success: false, error: 'No active subscription found' });
      }
      if (!autoRenew) {
        const { data: sub } = await db.getSubscription(safeUserId);
        if (sub && sub.razorpay_subscription_id && !String(sub.razorpay_subscription_id).startsWith('trial-')) {
          await cancelRazorpaySub(sub.razorpay_subscription_id, true).catch(() => {});
        }
      }

      return res.json({ success: true, autoRenew });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== FREE TRIAL (SERVER-ENFORCED) ====================
// Persists a user's free-trial grant as a real `subscriptions` row so the
// server /api/subscription/:userId (and the client reconcile) stay
// authoritative across reinstalls. The DB sweeper expires it by end_date.
app.post('/api/subscription/trial',
  rateLimit({ windowMs: 60000, max: 30, message: 'Too many requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const userId = req.body && req.body.userId;
      const reqDays = Number(req.body && req.body.days);
      const days = Number.isFinite(reqDays) && reqDays > 0 ? Math.min(Math.floor(reqDays), TRIAL_MAX_DAYS) : TRIAL_DEFAULT_DAYS;
      if (!isNonEmptyString(userId)) {
        return res.status(400).json({ success: false, error: 'userId is required' });
      }
      const safeUserId = sanitizeId(userId);
      const now = new Date();
      const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      const resRow = await db.createTrialSubscription(safeUserId, now.toISOString(), end.toISOString());
      if (resRow.error) throw resRow.error;
      // A trial is granted once per account. createTrialSubscription returns the
      // existing row instead of inserting, and that row is reported as 409 so a
      // client cannot keep "refreshing" a trial by calling this endpoint.
      if (resRow.exists) {
        return res.status(409).json({ success: false, error: 'A trial has already been used for this account', trial: resRow.data || null });
      }
      return res.json({ success: true, trial: resRow.data || null, already: false, simulated: !!resRow.simulated, days });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== REFERRAL GATEWAY ====================
// Validates a referral code without minting the caller's own code. Placed BEFORE
// /api/referral/:userId so Express matches it as a literal route.
app.get('/api/referral/validate',
  rateLimit({ windowMs: 60000, max: 60, message: 'Too many requests' }),
  async (req, res) => {
    try {
      const code = String(req.query.code || '').trim().toUpperCase();
      if (!code || code.length < 4) return res.json({ success: true, valid: false });
      const { data, error } = await db.getReferralCodeByCode(code);
      if (error) throw error;
      res.json({ success: true, valid: !!(data && data.user_id) });
    } catch (err) {
      console.error('Referral validation error:', err);
      res.status(500).json({ success: false, error: 'Referral validation failed' });
    }
  }
);

app.get('/api/referral/:userId',
  rateLimit({ windowMs: 60000, max: 60, message: 'Too many requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const { userId } = req.params;
      if (!isNonEmptyString(userId)) return res.status(400).json({ success: false, error: 'Invalid userId' });
      const safeUserId = sanitizeId(userId);
      const codeRes = await db.registerReferralCode(safeUserId, req.query.code || '');
      const creditRes = await db.findPendingCredit(safeUserId);
      return res.json({
        success: true,
        code: (codeRes.data && codeRes.data.code) || '',
        creditPct: creditRes.data ? REFERRAL_PCT : 0,
        hasCredit: !!creditRes.data
      });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== PAYMENT HISTORY ====================
app.get('/api/payments/:userId',
  rateLimit({ windowMs: 60000, max: 60, message: 'Too many requests' }),
  requireSelfAuth,
  verifyUserExists,
  async (req, res) => {
    try {
      const { userId } = req.params;
      if (!isNonEmptyString(userId)) return res.status(400).json({ success: false, error: 'Invalid userId' });
      const { data, error } = await db.getPayments(sanitizeId(userId));
      if (error) throw error;
      res.json({ success: true, payments: data });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== WEBHOOK HANDLER ====================
app.post('/api/webhook',
  rateLimit({ windowMs: 10000, max: 30, message: 'Too many webhook requests' }),
  async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const body = req.body.toString();

    // Verify webhook signature (mandatory; fail closed if not configured)
    if (!WEBHOOK_SECRET_SET) {
      return res.status(503).json({ error: 'Webhook secret not configured' });
    }
    const isValid = verifyWebhookSignature(body, signature);
    if (!isValid) {
      console.error('Webhook signature verification failed');
      return res.status(401).json({ error: 'Invalid signature' });
    }

    let payload;
    try {
      payload = JSON.parse(body);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid JSON' });
    }

    // Durable idempotency: the webhook_logs primary key is the claim marker.
    // Unlike the previous in-process Map, this survives restarts and works
    // across multiple backend replicas. Fail closed if the claim cannot be
    // made, so an unprotected side-effect can never run.
    const event = payload.event;
    const eventId = eventIdFromPayload(payload, body);
    const claim = await db.claimWebhookEvent(eventId, event, payload);
    if (claim.error) {
      console.error(`Webhook claim unavailable for ${event}:`, claim.error);
      return res.status(503).json({ error: 'Webhook claim unavailable', retry: true });
    }
    if (claim.duplicate || claim.claimed !== true) {
      return res.json({ status: 'ok', duplicate: true });
    }

    const result = await handleWebhook(event, payload);

    // Release the claim on failure so Razorpay's retry can process the event.
    if (!result || result.success !== true) {
      const released = await db.releaseWebhookEvent(eventId);
      if (!released.released) console.error('Webhook claim release failed:', released.error);
      console.error(`Webhook processing failed for ${event}:`, result && result.error);
      return res.status(500).json({ error: 'Webhook processing failed', retry: true });
    }

    res.json({ status: 'ok' });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed', retry: true });
  }
});

// ==================== RENEWAL CHECK (CRON) ====================
const runRenewalCheck = async (trigger) => {
  try {
    const res = await db.expireDueSubscriptions();
    const expired = res && typeof res.expired === 'number' ? res.expired : 0;
    console.log(`[Cron/${trigger}] expired ${expired} active subscription(s) past end_date`);
    return expired;
  } catch (e) {
    console.error(`[Cron/${trigger}] renewal check failed:`, e.message);
    return 0;
  }
};

// Periodic expiry sweep: runs every 15 minutes and marks active subscriptions whose
// end_date has passed as 'expired' so the server never reports a stale active plan.
setInterval(() => { runRenewalCheck('interval'); }, 15 * 60 * 1000);

app.get('/api/check-renewals',
  adminRateLimit,
  requireAdmin,
  async (req, res) => {
    try {
      const expired = await runRenewalCheck('manual');
      res.json({ status: 'ok', expired, message: 'Renewal check completed' });
    } catch (error) {
      console.error('Renewal check failed:', error);
      res.status(500).json({ error: "Renewal check failed" });
    }
  }
);

// ==================== PHONE OTP VIA 2FACTOR.IN ====================
// Free 1000 OTPs/month for Indian numbers. Requires TWOFactor_API_KEY in .env.
// Send OTP: POST /api/otp/send { phone: "+919876543210" }
// Verify OTP: POST /api/otp/verify { phone: "+919876543210", otp: "123456", sessionId: "..." }
const OTP_SESSIONS = new Map(); // phone -> { sessionId, expiresAt, attempts }
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;
// Periodic OTP cleanup every 2 minutes
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of OTP_SESSIONS) { if (v.expiresAt < now) OTP_SESSIONS.delete(k); }
}, 120000);

app.post('/api/otp/send',
  rateLimit({ windowMs: 60000, max: 10, message: 'Too many OTP requests. Wait 1 minute.' }),
  async (req, res) => {
    try {
      const { phone } = req.body || {};
      if (!phone) return res.status(400).json({ success: false, error: 'Phone number required' });
      const clean = ('' + phone).replace(/[^0-9+]/g, '');
      if (!clean.startsWith('+91') || clean.length < 12) {
        return res.status(400).json({ success: false, error: 'Enter a valid Indian phone number with country code (e.g. +91...)' });
      }

      const apiKey = process.env.TWOFactor_API_KEY;
      if (!apiKey) {
        return res.status(503).json({ success: false, error: 'Phone OTP service not configured. Please use email verification.' });
      }

      // Rate limit: 1 OTP per phone per 60 seconds
      const existing = OTP_SESSIONS.get(clean);
      if (existing && (existing.expiresAt - Date.now()) > (OTP_TTL_MS - 60000)) {
        return res.status(429).json({ success: false, error: 'Wait 60 seconds before requesting a new OTP.' });
      }

      const phoneNum = clean.replace('+91', '');
      const url = `https://2factor.in/API/v1/${apiKey}/SMS/${phoneNum}/AUTOGEN/NutriIndexOTP`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data = await resp.json();

      if (data.Status !== 'Success') {
        console.warn('2Factor send failed:', data);
        return res.status(500).json({ success: false, error: data.Details || 'Failed to send OTP. Try again.' });
      }

      OTP_SESSIONS.set(clean, { sessionId: data.Details, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
      // Cleanup old entries periodically
      if (OTP_SESSIONS.size > 1000) {
        const now = Date.now();
        for (const [k, v] of OTP_SESSIONS) { if (v.expiresAt < now) OTP_SESSIONS.delete(k); }
      }

      res.json({ success: true, message: 'OTP sent successfully' });
    } catch (err) {
      console.error('OTP send error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to send OTP. Check your connection and try again.' });
    }
  }
);

app.post('/api/otp/verify',
  rateLimit({ windowMs: 60000, max: 20, message: 'Too many verification attempts.' }),
  async (req, res) => {
    try {
      const { phone, otp } = req.body || {};
      if (!phone || !otp) return res.status(400).json({ success: false, error: 'Phone and OTP required' });
      const clean = ('' + phone).replace(/[^0-9+]/g, '');
      const session = OTP_SESSIONS.get(clean);
      if (!session) return res.status(400).json({ success: false, error: 'No OTP session found. Please request a new OTP.' });
      if (Date.now() > session.expiresAt) {
        OTP_SESSIONS.delete(clean);
        return res.status(400).json({ success: false, error: 'OTP expired. Please request a new one.' });
      }
      if (session.attempts >= OTP_MAX_ATTEMPTS) {
        OTP_SESSIONS.delete(clean);
        return res.status(400).json({ success: false, error: 'Too many failed attempts. Please request a new OTP.' });
      }
      session.attempts += 1;

      const apiKey = process.env.TWOFactor_API_KEY;
      if (!apiKey) return res.status(503).json({ success: false, error: 'Phone OTP service not configured.' });

      const url = `https://2factor.in/API/v1/${apiKey}/SMS/VERIFY/${session.sessionId}/${otp}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data = await resp.json();

      if (data.Status === 'Success') {
        OTP_SESSIONS.delete(clean);
        return res.json({ success: true, message: 'Phone verified successfully' });
      } else {
        return res.status(400).json({ success: false, error: 'Incorrect OTP. Please try again.' });
      }
    } catch (err) {
      console.error('OTP verify error:', err.message);
      res.status(500).json({ success: false, error: 'Verification failed. Try again.' });
    }
  }
);

// ==================== AUTO-CONFIRM USER — REMOVED ====================
// This endpoint trusted a client-held ADMIN_TOKEN to force-confirm arbitrary
// Supabase auth users. The token shipped in the app bundle, so anyone could
// extract it and confirm/inspect arbitrary accounts. Removed entirely; the
// 410 response is kept so old clients fail loudly instead of silently.
app.post('/api/auth/auto-confirm',
  rateLimit({ windowMs: 60000, max: 10 }),
  (req, res) => {
    res.status(410).json({ ok: false, code: 'REMOVED' });
  }
);

// ==================== LOGIN RATE LIMITING & ACCOUNT LOCKOUT ====================
const loginAttempts = new Map(); // key: email -> { count, lockoutUntil, lastAttempt }
const LOCKOUT_THRESHOLD = 5;          // lock after 5 failed attempts
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const PROGRESSIVE_DELAY_MS = [0, 2000, 5000, 10000, 30000]; // wait times per attempt (index 0-4)
const CLEANUP_INTERVAL_MS = 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const RATE_LIMIT_MAX = 10; // max 10 login attempts per IP per minute
const SIGNUP_RATE_LIMIT = rateLimit({ windowMs: 10 * 60 * 1000, max: Number(process.env.SIGNUP_RATE_MAX || 8), keyFn: (r) => 'signup:' + (r.ip || 'unknown'), message: 'Too many sign-up requests. Please try again later.' });

// Per-IP login rate limiting
const loginIpStore = new Map();
const loginRateLimit = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const key = 'login:' + ip;
  const now = Date.now();
  let entry = loginIpStore.get(key);
  if (!entry || entry.resetAt < now) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    loginIpStore.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please try again later.' });
  }
  next();
};
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginIpStore) { if (v.resetAt < now) loginIpStore.delete(k); }
}, CLEANUP_INTERVAL_MS);

// Cleanup expired lockout entries and stale non-lockout entries
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginAttempts) {
    // Remove if locked out and lockout expired, or if last attempt was >30 min ago
    if ((v.lockoutUntil && v.lockoutUntil < now) || (!v.lockoutUntil && v.lastAttempt && now - v.lastAttempt > 30 * 60 * 1000)) {
      loginAttempts.delete(k);
    }
  }
}, CLEANUP_INTERVAL_MS);

// Constant-time string comparison to prevent timing attacks
const safeCompare = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
};

// Send lockout notification email (best-effort, does not block response)
const sendLockoutEmail = async (email) => {
  try {
    const serviceKey = process.env.SUPABASE_SERVICE_KEY;
    const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';
    if (!serviceKey || !supaUrl) return;
    // Use Supabase Auth to send a password reset email as notification
    await fetch(`${supaUrl}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, type: 'magiclink' }),
      signal: AbortSignal.timeout(10000)
    });
  } catch (e) { /* best-effort, do not block */ }
};

// Find a Supabase Auth user by email. GoTrue's admin list endpoint IGNORES the
// ?email= filter (verified live: it returns the first page for every email), so
// the list must be paged. Used only on rare paths (duplicate signup detection
// and the one-time confirmation self-heal) - never on a normal login, which is
// a single token-grant request.
const AUTH_ADMIN_PAGE_SIZE = 1000;
const AUTH_ADMIN_MAX_PAGES = 25;
const findAuthUserByEmail = async (supaUrl, serviceKey, email) => {
  const target = String(email || '').toLowerCase();
  for (let page = 1; page <= AUTH_ADMIN_MAX_PAGES; page++) {
    const res = await fetch(`${supaUrl}/auth/v1/admin/users?page=${page}&per_page=${AUTH_ADMIN_PAGE_SIZE}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return { user: null, error: 'lookup_failed' };
    const data = await res.json().catch(() => ({}));
    const users = Array.isArray(data.users) ? data.users : [];
    const hit = users.find((u) => String(u.email || '').toLowerCase() === target);
    if (hit) return { user: hit, error: null };
    if (users.length < AUTH_ADMIN_PAGE_SIZE) return { user: null, error: null };
  }
  return { user: null, error: 'lookup_truncated' };
};

// Email-confirmation policy. Default OFF: this deployment has no transactional
// mail transport wired into the Android WebView, so admin-created accounts are
// confirmed at creation and the user must still sign in explicitly (signup
// NEVER returns a session). Set AUTH_REQUIRE_EMAIL_CONFIRMATION=true only after
// SMTP delivery and a confirmation deep link are actually configured.
const AUTH_REQUIRE_EMAIL_CONFIRMATION = process.env.AUTH_REQUIRE_EMAIL_CONFIRMATION === 'true';

// Login endpoint with rate limiting, lockout, and migration
app.post('/api/auth/login',
  loginRateLimit,
  async (req, res) => {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email == null ? '' : email).trim().toLowerCase();
    if (!normalizedEmail || !isEmail(normalizedEmail) || normalizedEmail.length > 254 ||
        typeof password !== 'string' || !password || password.length > 128) {
      return res.status(400).json({ success: false, error: 'Enter a valid email and password.' });
    }
    const attemptKey = normalizedEmail;
    const now = Date.now();

    // Check if account is locked out
    const attempt = loginAttempts.get(attemptKey);
    if (attempt && attempt.lockoutUntil && attempt.lockoutUntil > now) {
      const remainingSec = Math.ceil((attempt.lockoutUntil - now) / 1000);
      // Always return the same generic message - never reveal lockout reason
      return res.status(429).json({
        success: false,
        error: 'Account temporarily locked. Please try again in ' + remainingSec + ' seconds.'
      });
    }

    // Progressive delay based on consecutive failures
    if (attempt && attempt.count > 0 && attempt.count < LOCKOUT_THRESHOLD) {
      const delayMs = PROGRESSIVE_DELAY_MS[Math.min(attempt.count, PROGRESSIVE_DELAY_MS.length - 1)];
      if (delayMs > 0) {
        await new Promise(r => setTimeout(r, delayMs));
      }
    }

    const recordFailure = () => {
      const currentAttempt = loginAttempts.get(attemptKey) || { count: 0 };
      currentAttempt.count += 1;
      currentAttempt.lastAttempt = now;
      if (currentAttempt.count >= LOCKOUT_THRESHOLD) {
        currentAttempt.lockoutUntil = now + LOCKOUT_DURATION_MS;
        sendLockoutEmail(normalizedEmail).catch(() => {});
      }
      loginAttempts.set(attemptKey, currentAttempt);
    };

    try {
      const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
      const supaUrl = process.env.SUPABASE_URL;
      if (!serviceKey || !supaUrl) {
        return res.status(503).json({ success: false, error: 'Service unavailable.' });
      }

      // ROOT-CAUSE FIX (v78.120): the provider token grant IS the password
      // check. The old code first looked the user up through the admin list
      // endpoint with ?email=..., but GoTrue ignores that filter and returns
      // only the first page of users. Once the project had more users than one
      // page, valid accounts were "not found" and could never log in. It also
      // duplicated user enumeration logic. We now call the grant directly and
      // take identity from the provider-verified response.
      const grant = () => fetch(`${supaUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password }),
        signal: AbortSignal.timeout(12000)
      });

      let tokenRes = await grant();
      let tokenData = null;

      if (!tokenRes.ok) {
        const errBody = await tokenRes.json().catch(() => ({}));
        const errCode = String(errBody.error_code || errBody.error || '');
        const errMsg = String(errBody.msg || errBody.message || '');

        // Legacy accounts created by older builds with email_confirm:false were
        // never sent a confirmation email, so signup succeeded but the very
        // next login failed. GoTrue returns email_not_confirmed ONLY after the
        // password was verified, so confirming at this point is safe and is a
        // one-time self-heal, not an account-takeover path.
        if (/email_not_confirmed|email not confirmed/i.test(errCode + ' ' + errMsg)) {
          if (AUTH_REQUIRE_EMAIL_CONFIRMATION) {
            return res.status(403).json({
              success: false,
              code: 'EMAIL_NOT_CONFIRMED',
              error: 'Please confirm your email address before signing in.'
            });
          }
          const lookup = await findAuthUserByEmail(supaUrl, serviceKey, normalizedEmail);
          if (lookup.user && lookup.user.id) {
            try {
              const confirmRes = await fetch(`${supaUrl}/auth/v1/admin/users/${encodeURIComponent(lookup.user.id)}`, {
                method: 'PUT',
                headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ email_confirm: true }),
                signal: AbortSignal.timeout(10000)
              });
              if (confirmRes.ok) tokenRes = await grant();
            } catch (confirmErr) {
              console.warn('[login] confirmation self-heal failed:', confirmErr.message);
            }
          }
        }
      }

      if (tokenRes.ok) tokenData = await tokenRes.json().catch(() => null);

      // A 200 with no token is not a session. Fail closed instead of creating
      // a local account from an empty provider response.
      if (!tokenRes.ok || !tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
        recordFailure();
        // Same error message for all failures - never reveal the reason.
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      const providerUser = tokenData.user || {};
      if (!providerUser.id || !providerUser.email) {
        recordFailure();
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      // Login successful - clear attempts
      loginAttempts.delete(attemptKey);

      // Return provider-verified identity + tokens. Role/name come from the
      // provider's metadata, never from the request body.
      return res.json({
        success: true,
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expires_at: tokenData.expires_at,
        expires_in: tokenData.expires_in,
        user: {
          id: providerUser.id,
          email: providerUser.email,
          role: providerUser.app_metadata?.role || providerUser.user_metadata?.role || 'user',
          // Never derive a display name from the email prefix — that leaks part
          // of the email into a "name" field. Null tells the frontend to render
          // its own fallback (e.g. "User").
          name: providerUser.user_metadata?.name || null
        }
      });
    } catch (err) {
      console.error('Login error:', err.message);
      res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
    }
  }
);

// ==================== SIGNUP (server-mediated, never auto-login) ====================
// v78.118: the mobile AuthScreen no longer calls GoTrue's signUp() directly.
// Creating an account here keeps validation identical on both sides, prevents
// client-side role/trial injection, and NEVER returns a session: the user must
// authenticate explicitly through /api/auth/login afterwards.
// Unicode-aware: the app ships Hindi/Telugu/Tamil/Kannada/Malayalam UI, so a
// Latin-only name rule rejected legitimate users. Letters in any script are
// accepted; digits, '@', emoji and control characters are not.
const AUTH_NAME_RE = /^[\p{L}][\p{L}\p{M} .'-]{1,49}$/u;
const AUTH_MOBILE_RE = /^[0-9]{10}$/;
const AUTH_REFERRAL_RE = /^[A-Za-z0-9-]{1,20}$/;
const _authPasswordValid = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128 &&
  /[a-z]/.test(p) && /[A-Z]/.test(p) && /[0-9]/.test(p) && /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>\/?`~]/.test(p);

app.post('/api/auth/signup', SIGNUP_RATE_LIMIT, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email == null ? '' : b.email).trim().toLowerCase();
  const name = String(b.name == null ? '' : b.name).trim();
  const password = typeof b.password === 'string' ? b.password : '';
  const mobile = String(b.mobile == null ? '' : b.mobile).trim();
  const referral = String(b.referralCode == null ? '' : b.referralCode).trim().toUpperCase();

  if (!AUTH_NAME_RE.test(name)) {
    return res.status(400).json({ success: false, error: 'Name must be 2-50 letters, spaces, periods, hyphens or apostrophes.' });
  }
  if (!isEmail(email)) {
    return res.status(400).json({ success: false, error: 'Enter a valid email (e.g. you@yourprovider.com).' });
  }
  if (!_authPasswordValid(password)) {
    return res.status(400).json({ success: false, error: 'Password must be 8-128 characters with uppercase, lowercase, number and symbol.' });
  }
  if (!AUTH_MOBILE_RE.test(mobile)) {
    return res.status(400).json({ success: false, error: 'Mobile number must be exactly 10 digits.' });
  }
  if (referral && !AUTH_REFERRAL_RE.test(referral)) {
    return res.status(400).json({ success: false, error: 'Referral code may contain letters, numbers and hyphens only.' });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supaUrl = process.env.SUPABASE_URL;
  if (!serviceKey || !supaUrl || !_sbAuth) {
    return res.status(503).json({ success: false, error: 'Sign-up is temporarily unavailable.' });
  }
  const headers = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' };

  try {
    // Duplicate check must page the admin list (the ?email= filter is ignored
    // by GoTrue). Provider create is still the final authority below.
    const existing = await findAuthUserByEmail(supaUrl, serviceKey, email);
    if (existing.user) {
      return res.status(409).json({ success: false, error: 'An account may already exist. Please sign in or use another email.' });
    }

    const createRes = await fetch(`${supaUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email,
        password,
        // Default: confirm at creation because no confirmation email is sent.
        // Set AUTH_REQUIRE_EMAIL_CONFIRMATION=true only with working SMTP.
        email_confirm: !AUTH_REQUIRE_EMAIL_CONFIRMATION,
        user_metadata: { name, full_name: name, mobile }
      }),
      signal: AbortSignal.timeout(12000)
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created || !created.id) {
      const msg = String((created && (created.msg || created.message || created.error)) || '');
      if (/already registered|already exists|duplicate/i.test(msg)) {
        return res.status(409).json({ success: false, error: 'An account may already exist. Please sign in or use another email.' });
      }
      console.warn('[signup] provider rejected create:', createRes.status, msg.slice(0, 160));
      return res.status(503).json({ success: false, error: 'Could not create the account. Please try again.' });
    }

    const trialEnd = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    try {
      const { error: profileErr } = await _sbAuth.from('users').insert({
        id: created.id,
        email,
        name,
        phone: mobile,
        referred_by_code: referral || null,
        referral_discount: referral ? 5 : 0,
        trial_end_date: trialEnd
      });
      if (profileErr) console.warn('[signup] profile row skipped:', profileErr.message);
    } catch (profileErr) {
      console.warn('[signup] profile row failed:', profileErr.message);
    }

    // Deliberately no access_token / session in this response.
    return res.status(201).json({
      success: true,
      // Explicit policy value: the admin create response does not reliably
      // echo confirmed_at, and a wrong flag told users to check an email that
      // was never sent.
      requiresConfirmation: AUTH_REQUIRE_EMAIL_CONFIRMATION,
      user: { id: created.id, email: created.email || email, name }
    });
  } catch (err) {
    console.error('[signup] failed:', err.message);
    return res.status(503).json({ success: false, error: 'Could not create the account. Please try again.' });
  }
});

// ==================== AI PROXY (NVIDIA primary, Gemini fallback) ====================
// Provider keys are read from env only and are NEVER echoed into responses or
// error messages; provider error bodies are logged server-side and replaced
// with a generic message for the client.
const ALLOW_ANON_AI = process.env.ALLOW_ANON_AI === 'true';
// 22MB of base64 ~= 30MB decoded — matches the upload cap.
const MAX_AI_IMAGE_B64 = 22 * 1024 * 1024;
// Auth for the AI proxy: a valid Supabase JWT is always accepted; fully
// anonymous access (emulator/dev flow) only when ALLOW_ANON_AI='true'.
const requireAiAuth = async (req, res, next) => {
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    if (ALLOW_ANON_AI) { req.authUserId = null; return next(); }
    return res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required' });
  }
  if (!_sbAuth) return res.status(503).json({ success: false, error: 'Auth is not configured on this server' });
  try {
    const { data, error } = await _sbAuth.auth.getUser(token);
    if (error || !data || !data.user) {
      if (ALLOW_ANON_AI) { req.authUserId = null; return next(); }
      return res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Invalid session token' });
    }
    req.authUserId = data.user.id;
    return next();
  } catch (e) {
    if (ALLOW_ANON_AI) { req.authUserId = null; return next(); }
    return res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Invalid session token' });
  }
};
app.post('/api/gemini',
  rateLimit({ windowMs: 60000, max: 30, keyFn: (r) => 'ai:' + (r.authUserId || 'anon') + '|' + r.ip, message: 'Too many AI requests' }),
  requireAiAuth,
  aiDailyGuard,
  async (req, res) => {
    try {
      const { prompt, imageBase64 } = req.body;
      if (!isNonEmptyString(prompt)) return res.status(400).json({ error: 'Prompt required' });
      if (prompt.length > 16000) return res.status(400).json({ error: 'Prompt too long' });
      if (imageBase64 && typeof imageBase64 !== 'string') return res.status(400).json({ error: 'Invalid image payload' });
      if (imageBase64 && imageBase64.length > MAX_AI_IMAGE_B64) {
        return res.status(413).json({ ok: false, code: 'IMAGE_TOO_LARGE', error: 'Image too large' });
      }

      // Per-user AI budget. Authenticated non-paid users are charged ONE
      // analysis unit per proxied AI call HERE, on the server — this is the
      // authoritative free-tier limit. Calling /api/gemini directly can no
      // longer get more than 3 AI calls/day. A second, larger proxy budget
      // (20/day) caps total provider spend, and paid/admin users are unlimited.
      // The unit is refunded below when every provider fails, so a failed
      // request never consumes usage.
      let aiCharged = false;
      if (req.authUserId && quotaSvc) {
        try {
          const access = await quotaSvc.resolveAccess(req.authUserId);
          if (!access.isPaid) {
            const proxyUsage = await quotaSvc.incrementAiProxy(req.authUserId);
            const calls = (proxyUsage && proxyUsage.ai_proxy_calls) || 0;
            if (calls > quotaSvc.limits.aiProxyPerDay) {
              return res.status(429).json({ ok: false, code: 'AI_PROXY_LIMIT', error: 'Daily AI usage limit reached' });
            }
            const charged = await quotaSvc.consume(req.authUserId, 'ai');
            if (charged.status !== 200) {
              return res.status(charged.status).json(charged.body);
            }
            aiCharged = true;
          }
        } catch (e) {
          // Fail closed: without a quota decision we do not serve free AI calls.
          console.error('[gemini] quota check failed:', e.message);
          return res.status(503).json({ ok: false, code: 'QUOTA_UNAVAILABLE', error: 'Service temporarily unavailable' });
        }
      }

      // Provider order + timeouts tuned from live measurements on 2026-11-06:
      //  - Groq qwen3.8-27b answers text prompts in ~0.7-1s (most reliable, text only).
      //  - VISION: gemini-3.5-flash answers image prompts in ~4.4s (measured),
      //    gemini-3.1-flash-lite in ~2.6s. gemini-3.8-flash HANGS from this host
      //    (25s connection-closed) - never use it.
      //  - NVIDIA nemotron-3.5-super-vl is a REASONING model: with the app's long
      //    JSON-schema prompt at max_tokens 2048 the reasoning budget was eaten
      //    (content=null) or the 15s cap tripped -> the whole chain hit 41.5s and
      //    the client (12s per-host wall in callBackendAI) aborted. Now
      //    max_tokens 4096 (measured 7.5s, finish=stop, real content).
      //  - Client budget: callBackendAI allows ~12s per host, so the first
      //    provider must answer in single-digit seconds (normal path ~4s).

      // === MiMo-V2-Flash (PRIMARY, v78.113) — centralized in mimoService.js ===
      // One service owns construction/auth/timeout/retry/dedup/usage. A typed
      // MiMoError (or no MIMO_API_KEY) falls through to the existing chain —
      // a provider failure never fabricates an analysis.
      const mimo = require('./mimoService');
      let _mimoStep = null;
      try {
        const _mimoOut = await mimo.chat({
          prompt,
          imageBase64: imageBase64 || null,
          maxTokens: 4096,
          temperature: 0.3,
          timeoutMs: imageBase64 ? 20000 : 12000
        });
        if (_mimoOut && _mimoOut.text) {
          console.log('[mimo] ok model=' + _mimoOut.model + ' attempts=' + _mimoOut.attempts + ' latencyMs=' + _mimoOut.latencyMs);
          _mimoStep = 'done';
          return res.json({ text: _mimoOut.text, provider: 'mimo-v2-flash' });
        }
      } catch (me) {
        // NOT_CONFIGURED/AUTH/BAD_REQUEST/NETWORK/TIMEOUT/5XX/429 — all logged
        // server-side with class only; the key and provider body never leave.
        console.error('[mimo] ' + (me && me.class ? me.class : 'ERROR') + ': ' + (me && me.message ? me.message : 'unknown'));
      }
      if (_mimoStep === 'done') return;

      // === Groq (text prompts, fastest) ===
      const groqKey = process.env.GROQ_API_KEY;
      if (groqKey && !imageBase64) {
        for (const model of ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b']) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              if (attempt > 0) await new Promise(r => setTimeout(r, 1500));
              const groqResp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], max_tokens: 2048, temperature: 0.3 }),
                signal: AbortSignal.timeout(20000)
              });
              if (groqResp.status === 429) break;
              if (!groqResp.ok) continue;
              const groqData = await groqResp.json();
              const groqText = groqData?.choices?.[0]?.message?.content || null;
              if (groqText) return res.json({ text: groqText });
            } catch (e) { console.error(`Groq ${model} attempt ${attempt} failed:`, e.message); }
          }
        }
      }

      // === Provider chain (RC16, 2026-11-06) ===
      // Image requests: gemini-3.5-flash (~4.4s measured) -> NVIDIA VL with
      // max_tokens 4096 (~7.5s measured, finish=stop) -> gemini-3.1-flash-lite
      // (~2.6s). Text requests: (Groq above) -> NVIDIA lightning -> Gemini.
      // The client's callBackendAI gives this host ~12s per attempt, so every
      // timeout below is sized to keep the NORMAL path (first provider) in
      // single-digit seconds and the worst case near the client wall.
      const nvidiaKey = process.env.NVIDIA_API_KEY;
      const geminiKey = process.env.GEMINI_API_KEY;

      const tryGemini = async (model, timeoutMs) => {
        if (!geminiKey) return false;
        try {
          const payload = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
          if (imageBase64) {
            const clean = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');
            payload.contents[0].parts.push({ inlineData: { mimeType: 'image/jpeg', data: clean } });
          }
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
          const response = await fetch(url, {
            method: 'POST',
            // Key in header, not query string: URLs end up in logs/proxies.
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
            body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs)
          });
          if (response.status === 429) return 'ratelimited';
          if (!response.ok) { console.error(`Gemini ${model} HTTP ${response.status}`); return false; }
          const data = await response.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
          if (text) { res.json({ text }); return 'done'; }
          return false;
        } catch (e) { console.error(`Gemini ${model} failed:`, e.message); return false; }
      };

      const tryNvidia = async (timeoutMs) => {
        if (!nvidiaKey) return false;
        try {
          const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
          const messages = [{ role: 'user', content: [{ type: 'text', text: prompt }] }];
          if (imageBase64) {
            const clean = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');
            messages[0].content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${clean}` } });
          }
          // v78.36: model IDs refreshed after provider EOL sweep - NVIDIA retired
          // meta/llama-3.1-8b-instruct + deepseek-r1 (410/404, EOL 2026-08-26).
          const model = imageBase64 ? 'nvidia/nemotron-3.5-super-vl-120b-a12b' : 'nvidia/nemotron-3.5-lightning-30b-a3b';
          const response = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${nvidiaKey}`, 'Content-Type': 'application/json' },
            // RC16: nemotron-*-vl is a REASONING model. At max_tokens 2048 the
            // reasoning budget consumed the whole completion (content=null) or
            // tripped the 15s cap -> 41.5s chain -> client abort. 4096 measured
            // 7.5s finish=stop with real content.
            body: JSON.stringify({ model, messages, max_tokens: imageBase64 ? 4096 : 2048, temperature: 0.7 }),
            signal: AbortSignal.timeout(timeoutMs)
          });
          if (response.status === 429) return 'ratelimited';
          if (!response.ok) { console.error(`NVIDIA ${model} HTTP ${response.status}`); return false; }
          const data = await response.json();
          const text = data?.choices?.[0]?.message?.content || null;
          if (text) { res.json({ text }); return 'done'; }
          return false;
        } catch (e) { console.error(`NVIDIA attempt failed:`, e.message); return false; }
      };

      let _chainStep = null;
      if (imageBase64) {
        // Vision order: fast multimodal first. Full app JSON-schema prompt
        // measured 6.9-10.7s on gemini-3.5-flash (2/2 valid JSON) and 10.3s
        // or hang on NVIDIA VL -> primary needs a 13s cap, and the CLIENT
        // image wall must be >=18s (see callBackendAI) or the chain aborts
        // mid-flight and poisons the backend for 2 minutes.
        // v78.65 REALTIME FIX (root cause of intermittent 503 "All AI models
        // unavailable"): live provider latency on 2026-11-07 measured 12.8-24.8s
        // for the app's full vision prompt (short prompt: 2.2-11.9s) - the old
        // 13s/13s/8 caps aborted gemini-3.5-flash MID-FLIGHT on half of all
        // scans, then NVIDIA, then lite, so real images fell back to OCR/failed.
        // 30s primary matches the observed p95 (24.8s) with headroom; the client
        // image wall (below in app.js callBackendAI) was raised to match.
        _chainStep = await tryGemini('gemini-3.5-flash', 30000);
        if (_chainStep !== 'done') _chainStep = await tryNvidia(18000);
        if (_chainStep !== 'done') _chainStep = await tryGemini('gemini-3.1-flash-lite', 8000);
      } else {
        _chainStep = await tryNvidia(15000);
        if (_chainStep !== 'done') _chainStep = await tryGemini('gemini-3.5-flash', 10000);
      }
      if (_chainStep === 'done') return;

      // Generic message only: provider error bodies/statuses are logged
      // server-side (console) and never forwarded to the client.
      // All providers failed -> refund the AI unit taken above.
      if (aiCharged) {
        try { await quotaSvc.refund(req.authUserId, 'ai'); } catch (re) { console.error('[gemini] refund failed:', re.message); }
        aiCharged = false;
      }
      res.status(503).json({ error: 'All AI models unavailable' });
    } catch (error) {
      console.error('AI proxy error:', error && error.message);
      if (aiCharged && req.authUserId && quotaSvc) {
        try { await quotaSvc.refund(req.authUserId, 'ai'); } catch (re) { console.error('[gemini] refund failed:', re.message); }
      }
      res.status(500).json({ error: 'Proxy error' });
    }
  }
);

// ==================== ADMIN: USER MANAGEMENT ====================
app.get('/api/admin/users',
  rateLimit({ windowMs: 60000, max: 60 }),
  requireAdmin,
  async (req, res) => {
    try {
      const serviceKey = process.env.SUPABASE_SERVICE_KEY;
      const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';
      if (!serviceKey) return res.status(503).json({ success: false, error: 'Service not configured' });
      const r = await fetch(`${supaUrl}/auth/v1/admin/users?page=1&per_page=1000`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        signal: AbortSignal.timeout(15000)
      });
      if (!r.ok) return res.status(500).json({ success: false, error: 'Failed to fetch users' });
      const data = await r.json();
      const users = (data.users || data || []).map(u => ({
        id: u.id, email: u.email, name: u.user_metadata?.name || '',
        role: u.app_metadata?.role || u.user_metadata?.role || 'user',
        phone: u.phone || '', gender: u.user_metadata?.gender || '',
        weight: u.user_metadata?.weight || 0, height: u.user_metadata?.height || '',
        dob: u.user_metadata?.dob || '', address: u.user_metadata?.address || '',
        membership: u.user_metadata?.membership || 'Free',
        memberSince: u.created_at, disabled: u.banned || false
      }));
      res.json({ success: true, users });
    } catch (e) {
      console.error('Admin users fetch error:', e.message);
      res.status(500).json({ success: false, error: 'Failed to fetch users' });
    }
  }
);

app.put('/api/admin/users/:userId',
  rateLimit({ windowMs: 60000, max: 30 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { userId } = req.params;
      const { name, role, gender, weight, height, dob, address, phone, membership, disabled } = req.body || {};
      const serviceKey = process.env.SUPABASE_SERVICE_KEY;
      const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';
      if (!serviceKey) return res.status(503).json({ success: false, error: 'Service not configured' });
      const meta = {};
      if (name !== undefined) meta.name = name;
      if (role !== undefined) meta.role = role;
      if (gender !== undefined) meta.gender = gender;
      if (weight !== undefined) meta.weight = weight;
      if (height !== undefined) meta.height = height;
      if (dob !== undefined) meta.dob = dob;
      if (address !== undefined) meta.address = address;
      if (phone !== undefined) meta.phone = phone;
      if (membership !== undefined) meta.membership = membership;
      const body = { user_metadata: meta };
      if (disabled !== undefined) body.banned = !!disabled;
      const r = await fetch(`${supaUrl}/auth/v1/admin/users/${sanitizeId(userId)}`, {
        method: 'PUT',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      });
      if (!r.ok) return res.status(500).json({ success: false, error: 'Update failed' });
      res.json({ success: true });
    } catch (e) {
      console.error('Admin user update error:', e.message);
      res.status(500).json({ success: false, error: 'Update failed' });
    }
  }
);

app.delete('/api/admin/users/:userId',
  rateLimit({ windowMs: 60000, max: 10 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { userId } = req.params;
      const serviceKey = process.env.SUPABASE_SERVICE_KEY;
      const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';
      if (!serviceKey) return res.status(503).json({ success: false, error: 'Service not configured' });
      const r = await fetch(`${supaUrl}/auth/v1/admin/users/${sanitizeId(userId)}`, {
        method: 'DELETE',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        signal: AbortSignal.timeout(10000)
      });
      if (!r.ok) return res.status(500).json({ success: false, error: 'Delete failed' });
      res.json({ success: true });
    } catch (e) {
      console.error('Admin user delete error:', e.message);
      res.status(500).json({ success: false, error: 'Delete failed' });
    }
  }
);

// ==================== ADMIN: PRODUCT MANAGEMENT ====================
app.get('/api/admin/products',
  rateLimit({ windowMs: 60000, max: 60 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { data, error } = db.getProducts ? await db.getProducts() : { data: [], error: null };
      if (error) throw error;
      res.json({ success: true, products: data || [] });
    } catch (e) {
      console.error('Admin products fetch error:', e.message);
      res.status(500).json({ success: false, error: 'Failed to fetch products' });
    }
  }
);

app.post('/api/admin/products',
  rateLimit({ windowMs: 60000, max: 30 }),
  requireAdmin,
  async (req, res) => {
    try {
      const product = req.body;
      if (!product || !product.name) return res.status(400).json({ success: false, error: 'Product name required' });
      const { data, error } = await db.saveProduct ? await db.saveProduct(product) : { data: product, error: null };
      if (error) throw error;
      res.json({ success: true, product: data });
    } catch (e) {
      console.error('Admin product create error:', e.message);
      res.status(500).json({ success: false, error: 'Create failed' });
    }
  }
);

app.put('/api/admin/products/:productId',
  rateLimit({ windowMs: 60000, max: 30 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { productId } = req.params;
      const product = { ...req.body, id: productId };
      const { data, error } = await db.saveProduct ? await db.saveProduct(product) : { data: product, error: null };
      if (error) throw error;
      res.json({ success: true, product: data });
    } catch (e) {
      console.error('Admin product update error:', e.message);
      res.status(500).json({ success: false, error: 'Update failed' });
    }
  }
);

app.delete('/api/admin/products/:productId',
  rateLimit({ windowMs: 60000, max: 10 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { productId } = req.params;
      if (db.deleteProduct) await db.deleteProduct(productId);
      res.json({ success: true });
    } catch (e) {
      console.error('Admin product delete error:', e.message);
      res.status(500).json({ success: false, error: 'Delete failed' });
    }
  }
);

// ==================== ADMIN: SUBSCRIPTION MANAGEMENT ====================
app.get('/api/admin/subscriptions',
  rateLimit({ windowMs: 60000, max: 60 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { data, error } = await db.getAllSubscriptions ? await db.getAllSubscriptions() : { data: [], error: null };
      if (error) throw error;
      res.json({ success: true, subscriptions: data || [] });
    } catch (e) {
      console.error('Admin subscriptions fetch error:', e.message);
      res.status(500).json({ success: false, error: 'Failed to fetch subscriptions' });
    }
  }
);

// ==================== ADMIN: ANALYTICS ====================
app.get('/api/admin/analytics',
  rateLimit({ windowMs: 60000, max: 30 }),
  requireAdmin,
  async (req, res) => {
    try {
      const analytics = { totalUsers: 0, scansToday: 0, activeSubscriptions: 0, revenueThisMonth: 0, churnRate: 0, growthRate: 0 };
      try {
        const serviceKey = process.env.SUPABASE_SERVICE_KEY;
        const supaUrl = process.env.SUPABASE_URL || 'https://emxpkwxqpdhadncitqwp.supabase.co';
        if (serviceKey) {
          const r = await fetch(`${supaUrl}/auth/v1/admin/users?page=1&per_page=1`, {
            headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
            signal: AbortSignal.timeout(10000)
          });
          if (r.ok) {
            const d = await r.json();
            analytics.totalUsers = d.total || (d.users || []).length || 0;
          }
        }
      } catch (e) { /* best-effort */ }
      try {
        const subRes = await db.getStats ? await db.getStats() : null;
        if (subRes && subRes.data) {
          analytics.activeSubscriptions = subRes.data.activeSubscriptions || 0;
          analytics.revenueThisMonth = subRes.data.revenueThisMonth || 0;
        }
      } catch (e) { /* best-effort */ }
      res.json({ success: true, analytics });
    } catch (e) {
      console.error('Admin analytics error:', e.message);
      res.status(500).json({ success: false, error: 'Failed to fetch analytics' });
    }
  }
);

// ==================== ADMIN: SYSTEM LOGS ====================
app.get('/api/admin/logs',
  rateLimit({ windowMs: 60000, max: 20 }),
  requireAdmin,
  async (req, res) => {
    try {
      const logs = [];
      if (db.getLogs) {
        const { data } = await db.getLogs();
        logs.push(...(data || []));
      }
      res.json({ success: true, logs });
    } catch (e) {
      res.json({ success: true, logs: [] });
    }
  }
);

// ==================== ADMIN: SCAN HISTORY ====================
app.get('/api/admin/scans',
  rateLimit({ windowMs: 60000, max: 30 }),
  requireAdmin,
  async (req, res) => {
    try {
      const { data, error } = await db.getAllScans ? await db.getAllScans() : { data: [], error: null };
      if (error) throw error;
      res.json({ success: true, scans: data || [] });
    } catch (e) {
      res.json({ success: true, scans: [] });
    }
  }
);

// ==================== PLAN CREATION (ADMIN) ====================
app.post('/api/admin/create-plans',
  rateLimit({ windowMs: 60000, max: 5, message: 'Too many requests' }),
  requireAdmin,
  async (req, res) => {
    try {
      const plans = [
        { id: 'plan_monthly_nutri', amount: 99900, interval: 1, name: 'Nutri Index Monthly Pro' },
        { id: 'plan_bimonthly_nutri', amount: 249900, interval: 2, name: 'Nutri Index 2-Month Pro' },
        { id: 'plan_quarterly_nutri', amount: 279900, interval: 3, name: 'Nutri Index 3-Month Pro' }
      ];

      const results = [];
      for (const plan of plans) {
        const result = await createPlan(plan.id, plan.amount, 'INR', plan.interval, plan.name);
        results.push({ planId: plan.id, success: result.success, error: result.error });
      }

      res.json({ success: true, plans: results });
    } catch (error) {
      res.status(500).json({ success: false, error: "Internal server error" });
    }
  }
);

// ==================== FILE UPLOAD (SCAN IMAGES) ====================
// Max 30MB, only images and PDFs. Authenticated; content sniffed by magic
// bytes (declared mimetype/ext are attacker-controlled). The file content is
// NEVER echoed back — only metadata is returned (the client already has the
// file it just uploaded).
const MAGIC_RULES = [
  { mime: 'image/jpeg', test: (b) => b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
  { mime: 'image/png', test: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 },
  { mime: 'image/webp', test: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'application/pdf', test: (b) => b.length > 4 && b.toString('ascii', 0, 4) === '%PDF' }
];
const sniffMime = (buf) => {
  for (const rule of MAGIC_RULES) { if (rule.test(buf)) return rule.mime; }
  return null;
};
app.post('/api/upload',
  rateLimit({ windowMs: 60000, max: 30, keyFn: (r) => 'upload:' + (r.authUserId || 'anon') + '|' + r.ip, message: 'Too many upload requests' }),
  requireAuthStrict,
  fileUpload.single('image'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No file uploaded' });
      }
      const detected = sniffMime(req.file.buffer);
      if (!detected) {
        // Buffer is in-memory only (multer memoryStorage) — dropping the
        // reference is all the cleanup needed; nothing was persisted.
        req.file.buffer = null;
        return res.status(415).json({ success: false, error: 'Unsupported file type. Only JPEG, PNG, WebP, and PDF files are allowed.' });
      }
      // Metadata only. The sanitized originalname comes from multer's
      // fileFilter (path separators and special chars stripped).
      res.json({
        success: true,
        filename: req.file.originalname,
        size: req.file.size,
        mime: detected
      });
    } catch (error) {
      console.error('File upload error:', error.message);
      res.status(500).json({ success: false, error: 'File upload failed' });
    }
  }
);

// ==================== ADMIN: BACKUP & RESTORE ====================
app.get('/api/admin/backup',
  rateLimit({ windowMs: 3600000, max: 5, message: 'Too many backup requests' }),
  requireAdmin,
  async (req, res) => {
    try {
      const result = await createBackup();
      if (result.success) {
        res.download(result.file, path.basename(result.file));
      } else {
        res.status(500).json({ success: false, error: result.error });
      }
    } catch (e) {
      console.error('Backup error:', e.message);
      res.status(500).json({ success: false, error: 'Backup failed' });
    }
  }
);

app.post('/api/admin/restore',
  rateLimit({ windowMs: 3600000, max: 5, message: 'Too many restore requests' }),
  requireAdmin,
  backupUpload.single('backup'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No backup file provided' });
      }
      // v78.96: memoryStorage -> buffer (old code passed req.file.path = undefined)
      const result = await restoreBackup(req.file.buffer);
      if (result.success) {
        res.json({ success: true, message: 'Backup restored successfully', counts: result.counts || {} });
      } else {
        res.status(500).json({ success: false, error: result.error });
      }
    } catch (e) {
      console.error('Restore error:', e.message);
      res.status(500).json({ success: false, error: 'Restore failed' });
    }
  }
);

// ==================== PROFILE (authenticated, server-authoritative) ====================
// Persists the health profile so conditions/allergies survive logout, reinstall
// and device changes. The caller identity is ALWAYS the verified JWT subject;
// a userId in the body is ignored (never trusted). The write uses the
// service-role client, so users cannot self-assign role/membership/trial fields.
// Profile text is rendered by React (which escapes), but strip raw markup and
// control characters before storage so a future non-React consumer cannot turn
// a stored allergy/condition into executable HTML.
const _profileText = (s) => String(s).replace(/[\0-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim();
const _profileList = (v) => {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => typeof x === 'string').map(_profileText).filter(Boolean).slice(0, 50).map((x) => x.slice(0, 80));
};
const _profileName = (v) => {
  if (typeof v !== 'string') return '';
  const n = _profileText(v).slice(0, 120);
  if (!n || n.indexOf('@') !== -1) return '';
  return n;
};
app.get('/api/profile', requireAuthStrict, async (req, res) => {
  try {
    const { data, error } = await _sbAuth.from('users')
      .select('id,name,email,role,conditions,allergies,gender,dob,height,weight,activitylevel,diettype,trial_end_date,created_at')
      .eq('id', req.authUserId).maybeSingle();
    if (error && error.code !== 'PGRST116') throw error;
    if (data) return res.json({ ok: true, profile: data });

    // v78.115 PROFILE SELF-HEAL: a verified Supabase Auth user can legitimately
    // have no public.users row (accounts created before profile sync, or a
    // signup whose client-side upsert was interrupted). Returning null here was
    // why the dashboard greeted a real signed-in user with the generic
    // "Hello, there!". Identity comes ONLY from the verified JWT; the display
    // name comes from Supabase user_metadata (never the email address).
    const _meta = (req.authUser && req.authUser.user_metadata) || {};
    const _name = _profileName(_meta.name || _meta.full_name || '');
    const _row = { id: req.authUserId, role: 'user' };
    if (req.authEmail) _row.email = req.authEmail;
    if (_name) _row.name = _name;
    let _created = null;
    try {
      const { data: ins, error: insErr } = await _sbAuth.from('users')
        .insert(_row)
        .select('id,name,email,role,conditions,allergies,gender,dob,height,weight,activitylevel,diettype,trial_end_date,created_at')
        .maybeSingle();
      if (insErr) console.warn('[profile] self-heal insert skipped:', insErr.message);
      else _created = ins;
    } catch (ie) {
      console.warn('[profile] self-heal insert threw:', ie.message);
    }
    // Even if the durable insert is unavailable, return the verified identity so
    // the UI can greet the user correctly; the next PUT will persist it.
    return res.json({ ok: true, profile: _created || Object.assign({ conditions: [], allergies: [] }, _row) });
  } catch (e) {
    console.error('[profile] GET failed:', e.message);
    res.status(503).json({ ok: false, code: 'PROFILE_UNAVAILABLE' });
  }
});
app.put('/api/profile', requireAuthStrict, async (req, res) => {
  try {
    const b = req.body || {};
    const payload = { id: req.authUserId, updated_at: new Date().toISOString() };
    if (b.name !== undefined) payload.name = _profileName(b.name);
    if (b.conditions !== undefined) payload.conditions = _profileList(b.conditions);
    if (b.allergies !== undefined) payload.allergies = _profileList(b.allergies);
    if (b.gender !== undefined) payload.gender = typeof b.gender === 'string' ? b.gender.slice(0, 30) : '';
    if (b.dob !== undefined) payload.dob = typeof b.dob === 'string' ? b.dob.slice(0, 20) : '';
    if (b.height !== undefined) payload.height = typeof b.height === 'string' ? b.height.slice(0, 20) : '';
    if (b.weight !== undefined) { const w = Number(b.weight); payload.weight = Number.isFinite(w) && w > 0 && w < 1000 ? w : null; }
    if (b.activityLevel !== undefined) payload.activitylevel = typeof b.activityLevel === 'string' ? b.activityLevel.slice(0, 40) : '';
    if (b.dietType !== undefined) payload.diettype = typeof b.dietType === 'string' ? b.dietType.slice(0, 40) : '';
    if (req.authEmail && !isEmail(payload.email)) payload.email = req.authEmail;
    const { data: existing } = await _sbAuth.from('users').select('id').eq('id', req.authUserId).maybeSingle();
    let out;
    if (existing && existing.id) {
      const { data, error } = await _sbAuth.from('users').update(payload).eq('id', req.authUserId).select().maybeSingle();
      if (error) throw error;
      out = data;
    } else {
      const { data, error } = await _sbAuth.from('users').insert(payload).select().maybeSingle();
      if (error) throw error;
      out = data;
    }
    res.json({ ok: true, profile: out || null });
  } catch (e) {
    console.error('[profile] PUT failed:', e.message);
    res.status(503).json({ ok: false, code: 'PROFILE_UNAVAILABLE' });
  }
});

// ==================== QUOTA ROUTES ====================
// GET /api/quota, POST /api/quota/consume (JWT auth; userId always = JWT sub),
// POST /api/quota/reset-test (non-production only).
app.use(quota.createQuotaRouter({
  service: quotaSvc,
  requireAuth: requireAuthStrict,
  rateLimit,
  isProduction
}));

// ==================== GOOGLE PLAY PURCHASE VERIFICATION ====================
// v78.122: server-side verification of Google Play subscription purchases.
// The client only relays the purchaseToken; THIS server asks Google directly
// via the Android Publisher API (subscriptionsv2). Entitlement is NEVER
// granted client-side. Requires GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (service
// account JSON with the androidpublisher scope) in the environment.
const PLAY_PRODUCT_TO_PLAN = {
  'com.nutriindex.app.pro_monthly': 'monthly',
  'com.nutriindex.app.pro_bimonthly': 'bimonthly',
  'com.nutriindex.app.pro_quarterly': 'quarterly'
};
// Only these states grant access. PENDING/PAUSED/ON_HOLD/CANCELED/EXPIRED do not.
const PLAY_GRANT_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'];

// OAuth2 service-account access token (JWT-bearer grant, RS256), cached until
// 60s before expiry so purchases verify without a token round-trip each time.
let _playTokenCache = { token: null, exp: 0 };
const _playGetAccessToken = async (sa) => {
  const now = Math.floor(Date.now() / 1000);
  if (_playTokenCache.token && (_playTokenCache.exp - 60) > now) return _playTokenCache.token;
  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };
  const signingInput = b64url(header) + '.' + b64url(claims);
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(sa.private_key, 'base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const jwt = signingInput + '.' + signature;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error('google token exchange failed: HTTP ' + r.status);
  const j = await r.json();
  if (!j.access_token) throw new Error('google token exchange returned no access_token');
  _playTokenCache = { token: j.access_token, exp: now + (Number(j.expires_in) || 3600) };
  return _playTokenCache.token;
};

app.post('/api/verify-play-purchase',
  rateLimit({ windowMs: 60000, max: 30, message: 'Too many verification requests' }),
  requireAuthStrict,
  async (req, res) => {
    try {
      const { purchaseToken, planId } = req.body || {};
      if (!isNonEmptyString(purchaseToken)) {
        return res.status(400).json({ verified: false, error: 'Missing purchase token' });
      }
      const canonicalPlan = PLAN_CANONICAL[planId];
      if (!canonicalPlan) {
        return res.status(400).json({ verified: false, error: 'Unknown plan' });
      }

      const saRaw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
      if (!isNonEmptyString(saRaw)) {
        return res.status(503).json({ verified: false, error: 'GOOGLE_PLAY_VERIFY_NOT_CONFIGURED' });
      }
      let sa;
      try { sa = JSON.parse(saRaw); } catch (e) {
        return res.status(503).json({ verified: false, error: 'GOOGLE_PLAY_VERIFY_NOT_CONFIGURED' });
      }
      if (!sa || !isNonEmptyString(sa.client_email) || !isNonEmptyString(sa.private_key)) {
        return res.status(503).json({ verified: false, error: 'GOOGLE_PLAY_VERIFY_NOT_CONFIGURED' });
      }

      const packageName = process.env.GOOGLE_PLAY_PACKAGE_NAME || 'com.nutriindex.app';
      let accessToken;
      try {
        accessToken = await _playGetAccessToken(sa);
      } catch (tokErr) {
        console.error('[play-verify] token exchange failed:', tokErr.message);
        return res.status(502).json({ verified: false, error: 'Play verification unavailable' });
      }

      // Verified contract (androidpublisher v3):
      // GET /androidpublisher/v3/applications/{packageName}/purchases/subscriptionsv2/tokens/{token}
      const url = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'
        + encodeURIComponent(packageName)
        + '/purchases/subscriptionsv2/tokens/'
        + encodeURIComponent(purchaseToken);
      const r = await fetch(url, {
        headers: { Authorization: 'Bearer ' + accessToken },
        signal: AbortSignal.timeout(15000)
      });
      if (r.status === 404) {
        return res.status(400).json({ verified: false, error: 'Purchase not found' });
      }
      if (!r.ok) {
        console.error('[play-verify] androidpublisher HTTP', r.status);
        return res.status(502).json({ verified: false, error: 'Play verification failed' });
      }
      const sub = await r.json();

      const state = isNonEmptyString(sub.subscriptionState) ? sub.subscriptionState : '';
      if (!PLAY_GRANT_STATES.includes(state)) {
        return res.status(400).json({ verified: false, error: 'Subscription is not active' });
      }

      const lineItems = Array.isArray(sub.lineItems) ? sub.lineItems : [];
      let matched = null;
      for (const li of lineItems) {
        if (!li || !isNonEmptyString(li.productId)) continue;
        const liPlan = PLAY_PRODUCT_TO_PLAN[li.productId];
        if (liPlan && liPlan === canonicalPlan) { matched = li; break; }
      }
      if (!matched) {
        return res.status(400).json({ verified: false, error: 'Purchased product does not match plan' });
      }

      const expiry = matched.expiryTime ? new Date(matched.expiryTime) : null;
      const hasValidExpiry = !!expiry && !isNaN(expiry.getTime());
      // ACTIVE must have a future expiry. IN_GRACE_PERIOD means Google already
      // passed the expiry (grace window), so past expiry is expected there.
      if (state === 'SUBSCRIPTION_STATE_ACTIVE' && (!hasValidExpiry || expiry.getTime() <= Date.now())) {
        return res.status(400).json({ verified: false, error: 'Subscription expired' });
      }

      const autoRenewOn = !!(matched.autoRenewingPlan && matched.autoRenewingPlan.autoRenewing === true);
      const startDateIso = isNonEmptyString(sub.startTime) && !isNaN(new Date(sub.startTime).getTime())
        ? new Date(sub.startTime).toISOString()
        : new Date().toISOString();
      const endDateIso = hasValidExpiry ? expiry.toISOString() : startDateIso;

      // Response mirrors POST /api/verify-payment so the client activation
      // path is identical for both gateways.
      return res.json({
        verified: true,
        autoRenew: autoRenewOn,
        referralApplied: false,
        subscription: {
          planId: canonicalPlan,
          status: 'active',
          startDate: startDateIso,
          endDate: endDateIso,
          paymentId: purchaseToken,
          autoRenew: autoRenewOn
        }
      });
    } catch (error) {
      console.error('Verify Play purchase error:', error);
      res.status(500).json({ verified: false, error: 'Internal server error' });
    }
  }
);

// ==================== ERROR HANDLER ====================
app.use((err, req, res, next) => {
  // Log error server-side only (never in client response)
  console.error('Unhandled error:', err && err.message);
  if (err && err.stack) {
    console.error('Stack:', err.stack.split('\n').slice(0, 3).join(' | '));
  }
  // Multer file size errors
  if (err && (err.code === 'LIMIT_FILE_SIZE' || err.type === 'entity.too.large' || err.status === 413)) {
    return res.status(413).json({ success: false, error: 'File too large. Maximum 30MB allowed.' });
  }
  // Multer file type errors
  if (err && err.message && err.message.includes('Invalid file type')) {
    return res.status(400).json({ success: false, error: err.message });
  }
  // Never leak stack traces or internal details to the client (in any env).
  if (isProduction) {
    return res.status(500).json({ ok: false, code: 'INTERNAL', success: false, error: 'Internal server error' });
  }
  res.status(500).json({ ok: false, code: 'INTERNAL', success: false, error: (err && err.message) || 'Internal server error' });
});

// Graceful shutdown
db.ready.then(() => {
  const server = app.listen(PORT, () => {
    console.log(`\n🟢 Nutri Index Backend running on http://localhost:${PORT}`);
    console.log(`📋 API Health: http://localhost:${PORT}/api/health`);
    console.log(`💳 Create Order: POST http://localhost:${PORT}/api/create-order`);
    console.log(`✅ Verify Payment: POST http://localhost:${PORT}/api/verify-payment`);
    console.log(`🔗 Webhook: POST http://localhost:${PORT}/api/webhook\n`);
  });

  const shutdown = (signal) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    server.close(() => {
      console.log('Server closed.');
      process.exit(0);
    });
    setTimeout(() => { console.error('Forced shutdown after timeout.'); process.exit(1); }, 10000);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});
