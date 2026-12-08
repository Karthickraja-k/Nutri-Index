// upload-limits.live.js â€” verify /api/upload enforces: auth, 30MB max, type allow-list, magic-byte sniff.
const fs = require('fs');

const BASE = 'http://127.0.0.1:3001';
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL ' + name + '  << ' + detail); }
};

const tmp = 'C:/Users/kkart/AppData/Local/Temp/opencode/upltest';
fs.mkdirSync(tmp, { recursive: true });

// fixtures
fs.writeFileSync(tmp + '/note.txt', 'hello world');
// fake jpg: wrong magic bytes (all 'A')
fs.writeFileSync(tmp + '/fake.jpg', Buffer.alloc(64, 0x41));
// real tiny JPEG magic (FFD8FF + padding)
const realJpg = Buffer.alloc(4096, 0);
realJpg[0] = 0xff; realJpg[1] = 0xd8; realJpg[2] = 0xff; realJpg[3] = 0xe0;
fs.writeFileSync(tmp + '/tiny.jpg', realJpg);
// oversized: 31 MB with JPEG magic
const big = Buffer.alloc(31 * 1024 * 1024, 0);
big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff; big[3] = 0xe0;
fs.writeFileSync(tmp + '/big.jpg', big);

const post = async (path, filePath, headers, timeoutMs = 90000) => {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  const fname = String(filePath).split(/[\\\\/]/).pop();
  form.append('image', new Blob([buf], { type: 'image/jpeg' }), fname);
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    const r = await fetch(BASE + path, { method: 'POST', headers, body: form, signal: ac.signal });
    clearTimeout(t);
    const text = await r.text();
    return { status: r.status, text: text.slice(0, 300) };
  } catch (e) {
    return { status: 0, text: String(e && e.message || e).slice(0, 200) };
  }
};

(async () => {
  // token: obtained WITHOUT touching the emulator (a UI harness owns CDP right
  // now). Use Supabase password grant directly with the known test account.
  let token = null;
  try {
    const envMap0 = {};
    for (const line of fs.readFileSync('D:/NutriIndex-Project/backend/.env', 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m) envMap0[m[1]] = m[2].trim();
    }
    const lr = await fetch(envMap0.SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: envMap0.SUPABASE_ANON_KEY },
      body: JSON.stringify({ email: 'nia.emu7897@test.local', password: 'EmuTest12345!' }),
    });
    const lj = await lr.json().catch(() => null);
    if (lj && lj.access_token) token = lj.access_token;
  } catch (e) {}
  if (!token) { console.log('FAIL could not obtain token (Supabase login)'); process.exit(2); }
  const auth = { authorization: 'Bearer ' + token };
  const ct = { 'content-type': 'application/json' };

  console.log('== upload limits battery (authenticated where needed) ==');

  // 1) no auth -> 401 (permission check on EVERY request)
  const noauth = await post('/api/upload', tmp + '/tiny.jpg', {});
  check('upload without auth -> 401', noauth.status === 401, 'status=' + noauth.status);

  // 2) wrong extension + wrong mime -> rejected by fileFilter (4xx, no success)
  const txt = await post('/api/upload', tmp + '/note.txt', Object.assign({}, auth));
  check('text/plain .txt upload -> rejected (not 200-success)', !(txt.status === 200 && /"success":true/.test(txt.text)), 'status=' + txt.status + ' ' + txt.text.slice(0, 120));

  // 3) allowed ext/mime but WRONG magic bytes -> 415 from sniffMime
  const fake = await post('/api/upload', tmp + '/fake.jpg', Object.assign({}, auth));
  check('jpg extension with fake magic bytes -> 415', fake.status === 415, 'status=' + fake.status + ' ' + fake.text.slice(0, 120));

  // 4) valid magic bytes (tiny real-header jpg) -> accepted (metadata only)
  const ok = await post('/api/upload', tmp + '/tiny.jpg', Object.assign({}, auth));
  check('valid jpeg magic -> 200 success (metadata only, nothing persisted)', ok.status === 200 && /"success":true/.test(ok.text), 'status=' + ok.status + ' ' + ok.text.slice(0, 160));

  // 5) 31 MB (> 30MB limit) -> multer LIMIT_FILE_SIZE -> 4xx/5xx error, never success
  const bigr = await post('/api/upload', tmp + '/big.jpg', Object.assign({}, auth), 180000);
  check('31MB upload (>30MB cap) -> rejected (never success)', !(bigr.status === 200 && /"success":true/.test(bigr.text)), 'status=' + bigr.status + ' ' + bigr.text.slice(0, 140));

  // 6) no secrets in any response
  const envMap = {};
  for (const line of fs.readFileSync('D:/NutriIndex-Project/backend/.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) envMap[m[1]] = m[2].trim();
  }
  const blob = [noauth, txt, fake, ok, bigr].map((x) => x.text).join('|');
  const secrets = [envMap.GEMINI_API_KEY, envMap.SUPABASE_SERVICE_KEY, envMap.ADMIN_TOKEN, envMap.RAZORPAY_KEY_SECRET].filter((v) => v && v.length >= 8);
  check('no secrets in upload responses', !secrets.some((v) => blob.includes(v)), 'clean');

  console.log('');
  console.log('RESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();



