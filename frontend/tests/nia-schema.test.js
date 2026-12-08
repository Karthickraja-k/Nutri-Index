// NIA 11-FIELD OUTPUT CONTRACT — automated validation tests (v78.48)
//
// Runs against the REAL shipped source: extracts the NIA contract block
// (NIA_SCHEMA_FIELDS / validateNiaSchema / ensureNiaFields) from
// www/app.js and exercises it. Every scan mode must produce a result that
// passes validateNiaSchema after normalization.
//
// v78.48 contract: kidExplanation + plainEnglishSummary were collapsed into a
// single childFriendlyExplanation field. Legacy records are MIGRATED, never
// dropped, and the unidentified-scan honesty gate must never fabricate data.
//
// Run:  node --test tests/nia-schema.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP_JS = path.join(__dirname, '..', 'www', 'app.js');
const INDEX_HTML = path.join(__dirname, '..', 'www', 'index.html');
const src = fs.readFileSync(APP_JS, 'utf8');
const html = fs.readFileSync(INDEX_HTML, 'utf8');

// --- Extract the contract block from the shipped bundle --------------------
const START = src.indexOf('const NIA_SCHEMA_FIELDS = {');
const END = src.indexOf('const generateLocalFallback');
assert.ok(START > 0, 'NIA_SCHEMA_FIELDS block not found in www/app.js');
assert.ok(END > START, 'contract block end marker not found');
const block = src.slice(START, END);
// The slice must contain the whole ensureNiaFields function.
assert.ok(block.includes('const ensureNiaFields'), 'ensureNiaFields missing from extracted block');
assert.ok(block.includes('const validateNiaSchema'), 'validateNiaSchema missing from extracted block');

const sandbox = { console, window: {} };
vm.createContext(sandbox);
vm.runInContext(block + '\n;globalThis.__exports = { NIA_SCHEMA_FIELDS, NIA_SCHEMA_FIELD_ORDER, NIA_UNAVAILABLE_TEXT, NIA_TEXT_DEFAULTS, NIA_ARRAY_FIELDS, NIA_LEGACY_CHILD_FIELDS, validateNiaSchema, ensureNiaFields };', sandbox);
const { NIA_SCHEMA_FIELD_ORDER, NIA_SCHEMA_FIELDS, NIA_LEGACY_CHILD_FIELDS, validateNiaSchema, ensureNiaFields } = sandbox.__exports;

const THE_11_FIELDS = ['aiAnalysis', 'healthTips', 'warnings', 'bannedIngredients', 'healthRisks', 'ingredientBreakdown', 'sideEffects', 'alternatives', 'personalizedNote', 'personalizedSuggestion', 'childFriendlyExplanation'];
const STRING_FIELDS = ['aiAnalysis', 'personalizedNote', 'personalizedSuggestion', 'childFriendlyExplanation'];

test('contract declares exactly the 11 canonical fields, in order', () => {
  assert.deepStrictEqual([...NIA_SCHEMA_FIELD_ORDER], THE_11_FIELDS);
  assert.deepStrictEqual(Object.keys(NIA_SCHEMA_FIELDS), THE_11_FIELDS);
  // The removed dual child-friendly fields must not exist in the contract.
  assert.ok(!THE_11_FIELDS.includes('kidExplanation'));
  assert.ok(!THE_11_FIELDS.includes('plainEnglishSummary'));
  assert.ok(!THE_11_FIELDS.includes('explanation'));
});

test('legacy child-friendly keys are declared for migration', () => {
  assert.deepStrictEqual([...NIA_LEGACY_CHILD_FIELDS], ['kidExplanation', 'plainEnglishSummary', 'explanation']);
});

test('validateNiaSchema rejects null / non-objects', () => {
  assert.strictEqual(validateNiaSchema(null).ok, false);
  assert.strictEqual(validateNiaSchema(undefined).ok, false);
  assert.strictEqual(validateNiaSchema('text').ok, false);
  assert.strictEqual(validateNiaSchema(null).missing.length, 11);
});

test('validateNiaSchema flags wrong types as invalid', () => {
  const r = {};
  THE_11_FIELDS.forEach((f) => { r[f] = STRING_FIELDS.includes(f) ? 'ok' : []; });
  r.healthTips = 'not-an-array';
  const v = validateNiaSchema(r);
  assert.strictEqual(v.ok, false);
  assert.deepStrictEqual([...v.invalid], ['healthTips']);
});

test('ensureNiaFields guarantees all 11 fields on an EMPTY result', () => {
  const r = ensureNiaFields({});
  const v = validateNiaSchema(r);
  assert.strictEqual(v.ok, true, 'missing=' + JSON.stringify(v.missing) + ' invalid=' + JSON.stringify(v.invalid));
  assert.strictEqual(r.identified, false);
  assert.strictEqual(r.unverified, true);
});

test('ensureNiaFields guarantees all 11 fields on a garbage result', () => {
  const r = ensureNiaFields({ name: 12345, score: 'high', healthTips: 'oops', ingredientBreakdown: {}, nutrition: 'nope' });
  const v = validateNiaSchema(r);
  assert.strictEqual(v.ok, true, 'missing=' + JSON.stringify(v.missing) + ' invalid=' + JSON.stringify(v.invalid));
  assert.strictEqual(typeof r.childFriendlyExplanation, 'string');
  assert.ok(r.childFriendlyExplanation.length > 0);
});

test('childFriendlyExplanation derives from the AI analysis when absent', () => {
  const r = ensureNiaFields({ name: 'Test Biscuit', ingredients: 'wheat, sugar', aiAnalysis: 'This biscuit is high in sugar.' });
  assert.ok(r.childFriendlyExplanation.indexOf('This biscuit is high in sugar.') !== -1, 'child text should carry the analysis');
  assert.strictEqual(typeof r.childFriendlyExplanation, 'string');
  assert.ok(r.childFriendlyExplanation.length > 0);
  assert.strictEqual(validateNiaSchema(r).ok, true);
});

test('unavailable child text is schema-compliant and never fabricated facts', () => {
  const u = ensureNiaFields({ name: 'X', aiAnalysis: '', childFriendlyExplanation: '' });
  const v = validateNiaSchema(u);
  assert.strictEqual(v.ok, true);
  assert.ok(typeof u.childFriendlyExplanation === 'string' && u.childFriendlyExplanation.length > 0);
});

test('LEGACY MIGRATION: kidExplanation is folded into childFriendlyExplanation and removed', () => {
  const legacy = {
    name: 'Legacy Product', ingredients: 'oats',
    aiAnalysis: 'AI analysis.',
    kidExplanation: 'Oats give you long-lasting energy.',
    score: 70, healthTips: [], warnings: [], bannedIngredients: [], healthRisks: [],
    ingredientBreakdown: [], sideEffects: [], alternatives: []
  };
  const r = ensureNiaFields(legacy);
  assert.ok(r.childFriendlyExplanation.indexOf('Oats give you long-lasting energy.') !== -1);
  assert.ok(!('kidExplanation' in r), 'legacy kidExplanation must be removed after migration');
  assert.strictEqual(validateNiaSchema(r).ok, true);
});

test('LEGACY MIGRATION: plainEnglishSummary is the fallback when kidExplanation is absent', () => {
  const r = ensureNiaFields({ name: 'Legacy 2', ingredients: 'rice', plainEnglishSummary: 'Rice is mostly carbohydrate.' });
  assert.ok(r.childFriendlyExplanation.indexOf('Rice is mostly carbohydrate.') !== -1);
  assert.ok(!('plainEnglishSummary' in r));
  // Both legacy fields present -> one unified field, no duplication.
  const both = ensureNiaFields({ name: 'Legacy 3', ingredients: 'rice', kidExplanation: 'Kid text.', plainEnglishSummary: 'Plain text.' });
  assert.ok(both.childFriendlyExplanation.indexOf('Kid text.') !== -1);
  assert.ok(both.childFriendlyExplanation.indexOf('Plain text.') === -1);
  assert.ok(!('kidExplanation' in both) && !('plainEnglishSummary' in both));
});

test('real AI output is never overwritten by the normalizer', () => {
  const aiResult = {
    name: 'Real Product', score: 82,
    ingredients: 'oats, almonds',
    aiAnalysis: 'Verified AI analysis text.',
    childFriendlyExplanation: 'Unified child-friendly text from AI.',
    personalizedNote: 'Note from AI.', personalizedSuggestion: 'Suggestion from AI.',
    healthTips: ['t1'], warnings: ['w1'], bannedIngredients: [], healthRisks: [],
    ingredientBreakdown: [{ name: 'oats', plain: 'grain', source: 'OpenFoodFacts' }],
    sideEffects: [], alternatives: [{ name: 'Alt' }]
  };
  const r = ensureNiaFields(aiResult);
  assert.strictEqual(r.childFriendlyExplanation, 'Unified child-friendly text from AI.');
  assert.strictEqual(r.aiAnalysis, 'Verified AI analysis text.');
  assert.strictEqual(r.ingredientBreakdown[0].source, 'OpenFoodFacts');
  assert.strictEqual(r.unverified, undefined);
});

// The acceptance criterion: ALL EIGHT scan modes pass the SAME 11-field
// validation through the SAME shared normalizer (no per-mode formats).
const SCAN_MODES = ['pic', 'barcode', 'qr', 'cosmetics', 'medicine', 'raw', 'cooked', 'plate'];
test('all 8 scan modes pass the shared 11-field schema after normalization', () => {
  const results = [];
  for (const mode of SCAN_MODES) {
    // Minimal mode-tagged shell, like each pipeline delivers when identification
    // produced nothing (the honest-unavailable path).
    const shell = { _scanMode: mode, name: 'Unidentified (' + mode + ')' };
    const r = ensureNiaFields(shell);
    const v = validateNiaSchema(r);
    assert.strictEqual(v.ok, true, 'mode ' + mode + ' failed: ' + JSON.stringify(v));
    assert.strictEqual(r.identified, false, 'mode ' + mode + ' must report unidentified');
    assert.strictEqual(r.unverified, true, 'mode ' + mode + ' must be flagged unverified');
    results.push(mode + '=PASS');
  }
  assert.strictEqual(results.length, 8);
});

test('HONESTY GATE: unidentified scans never fabricate ingredients, score or nutrition', () => {
  const r = ensureNiaFields({ name: 'Unknown Product', _scanMode: 'pic' });
  assert.strictEqual(r.identified, false);
  assert.strictEqual(r.unverified, true);
  assert.strictEqual(r.score, null);
  assert.ok(Array.isArray(r.ingredients) && r.ingredients.length === 0);
  assert.ok(!r._ingredientsTypical, 'no "typical ingredients" fabrication marker');
  const n = r.nutrition || {};
  Object.keys(n).forEach((k) => {
    assert.strictEqual(n[k], '--', 'nutrition.' + k + ' must stay explicitly unavailable');
  });
  // No claim of banned ingredients / health risks may be invented for an unknown product.
  assert.deepStrictEqual([...r.bannedIngredients], []);
  assert.deepStrictEqual([...r.healthRisks], []);
  assert.strictEqual(validateNiaSchema(r).ok, true);
});

test('HONESTY GATE: miss-path markers (type "Not Found", *_not_found/*_fallback _source) force the unverified state even with a numeric score', () => {
  // Pipeline miss paths used to ship score 0 ("0 / Naaah!") or a fabricated
  // default of 70 for products that were never identified.
  const cases = [
    { type: 'Not Found', name: '8901058000108', score: 0, _source: 'barcode_not_found' },
    { type: 'Not Found', name: '5449000000996', score: 70, _source: 'barcode_not_found_manual' },
    { type: 'Could not identify', name: 'Could not identify', score: 0, _source: 'image_fallback' },
    { type: 'Not Found', name: 'not found', score: 55, _source: 'name_search_error' },
    { type: 'Product', name: 'Scanned product', score: 42, _source: 'barcode_fallback' }
  ];
  for (const c of cases) {
    const r = ensureNiaFields(Object.assign({ ingredients: [], nutrition: { calories: '--', protein: '--', carbs: '--', fat: '--', sugar: '--', fiber: '--', sodium: '--' } }, c));
    assert.strictEqual(r.identified, false, 'case must be unidentified: ' + JSON.stringify(c));
    assert.strictEqual(r.unverified, true, 'case must be unverified: ' + JSON.stringify(c));
    assert.strictEqual(r.score, null, 'case must not ship a fabricated score: ' + JSON.stringify(c));
    assert.ok(Array.isArray(r.ingredients) && r.ingredients.length === 0, 'no fabricated ingredients');
    assert.strictEqual(validateNiaSchema(r).ok, true, 'schema must still pass');
  }
});

test('HONESTY GATE: code-only scan titles keep the submitted barcode visible', () => {
  const r = ensureNiaFields({ type: 'Not Found', name: '8901058000108', score: 0, ingredients: [], _source: 'barcode_not_found_manual' });
  assert.strictEqual(r.identified, false);
  assert.strictEqual(r.score, null);
  assert.strictEqual(r.barcode, '8901058000108');
  assert.ok(/8901058000108/.test(r.name), 'the failing code must be visible in the title, got: ' + r.name);
});

test('HONESTY GATE: AI refusal phrasings ("Not visible", "Image shows...") are never treated as product names', () => {
  const refusals = ['Not visible', 'not visible', 'Cannot identify this image', "Can't read the label", 'Image shows a television', 'Unable to detect a product', 'No product in frame', 'Illegible'];
  for (const nm of refusals) {
    const r = ensureNiaFields({ type: 'Cosmetics', name: nm, brand: 'Not visible', score: 0, ingredients: [], nutrition: { calories: 'N/A', protein: 'N/A', carbs: 'N/A', fat: 'N/A', sugar: 'N/A' }, batch: 'Not visible', dom: 'Not visible', exp: 'Not visible' });
    assert.strictEqual(r.identified, false, 'refusal name must be unidentified: ' + nm);
    assert.strictEqual(r.score, null, 'refusal must not ship score 0: ' + nm);
    assert.strictEqual(r.name, 'Unverified product', 'got: ' + r.name);
    assert.strictEqual(String(r.batch || ''), '', 'batch must be cleared, got: ' + r.batch);
    const n = r.nutrition || {};
    Object.keys(n).forEach((k) => assert.strictEqual(n[k], '--', 'nutrition.' + k));
  }
});

test('HONESTY GATE: ungrounded score 0 (no ingredients, no nutrition) is forced to null — but a grounded low score survives', () => {
  const fabricated = ensureNiaFields({ type: 'Cosmetics', name: 'Some Cream', score: 0, ingredients: [], nutrition: { calories: 'N/A', protein: 'N/A', fat: 'N/A' } });
  assert.strictEqual(fabricated.identified, false);
  assert.strictEqual(fabricated.score, null);
  // Score 0 with REAL evidence (ingredients list present) is a legitimate
  // product verdict and must not be erased.
  const grounded = ensureNiaFields({ type: 'Packaged Food', name: 'Very Sugary Drink', score: 0, ingredients: ['Water', 'Sugar'], nutrition: { calories: '180', protein: '0g' } });
  assert.strictEqual(grounded.score, 0);
  assert.notStrictEqual(grounded.identified, false);
});

test('HONESTY GATE: an identified product with real ingredient evidence is NOT forced to unverified', () => {
  // Evidence wins: a miss-marker alone must not destroy a verified hit.
  const r = ensureNiaFields({ type: 'Not Found', name: 'Coca-Cola Original', score: 45, ingredients: ['Carbonated water', 'Sugar', 'Caramel colour'], _source: 'barcode_not_found' });
  assert.notStrictEqual(r.identified, false, 'real ingredient evidence must not be discarded');
  assert.strictEqual(r.score, 45);
});

test('identified product with verified ingredients keeps its own data', () => {
  const r = ensureNiaFields({ name: 'Maggi Noodles', brand: 'Nestle', ingredients: 'maida, palm oil, salt', score: 32, type: 'Packaged Food' });
  assert.notStrictEqual(r.identified, false);
  assert.strictEqual(r.name, 'Maggi Noodles');
  assert.strictEqual(r.score, 32);
  assert.ok(String(r.ingredientsText || '').length >= 0);
  assert.strictEqual(validateNiaSchema(r).ok, true);
});

test('HONESTY GATE: placeholder name "Product Package (photo captured - identifying...)" is never an identification — even with a score and attached ingredients', () => {
  // Defect from the reference screenshots: a LOADING PLACEHOLDER shipped as the
  // product name together with a fabricated score (46/50) and category-typical
  // ingredients. The placeholder rule must fire regardless of score, evidence
  // and whatever _source a later merge wrote.
  const cases = [
    { name: 'Product Package (photo captured - identifying...)', score: 46, _source: 'local_ai_fallback', ingredients: ['Sugar', 'Palm oil'], _ingredientsTypical: true },
    { name: 'Product Package (photo captured - identifying...)', score: 50, _source: 'instant_analysis', ingredients: ['Sugar', 'Palm oil', 'Thickener'], _ingredientsTypical: true, nutrition: { calories: '46', sugar: '10g' } },
    { name: 'Cosmetics (image captured - identifying...)', score: 70, _source: 'whatever_merged', ingredients: ['Aqua', 'Glycerin'] },
    { name: 'Medicine Package (photo taken - identifying...)', score: 55, ingredients: ['Paracetamol'] }
  ];
  for (const c of cases) {
    const r = ensureNiaFields(Object.assign({}, c));
    assert.strictEqual(r.identified, false, 'placeholder must be unidentified: ' + JSON.stringify(c));
    assert.strictEqual(r.unverified, true, 'placeholder must be unverified: ' + JSON.stringify(c));
    assert.strictEqual(r.score, null, 'placeholder must not ship a fabricated score: ' + JSON.stringify(c));
    assert.ok(Array.isArray(r.ingredients) && r.ingredients.length === 0, 'placeholder must not keep attached ingredients');
    assert.ok(!r._ingredientsTypical, 'typical-ingredients marker must be deleted');
    assert.strictEqual(r.name, 'Unverified product', 'placeholder text must not surface in the title, got: ' + r.name);
    const n = r.nutrition || {};
    Object.keys(n).forEach((k) => assert.strictEqual(n[k], '--', 'nutrition.' + k + ' must be unavailable'));
    assert.strictEqual(validateNiaSchema(r).ok, true, 'schema must pass: ' + JSON.stringify(validateNiaSchema(r)));
  }
});

test('HONESTY GATE: product-specific claim fields are cleared for unidentified scans (ring insights / pesticide / banned countries / allergy / drug)', () => {
  // Reference-screenshot defects: "Ring Data Insights" and "No pesticide
  // residues detected" rendered on a scan that identified nothing, and
  // "Banned in: Japan" was AI-invented for an unknown product.
  const r = ensureNiaFields({
    name: 'Unknown Product', identified: false, score: 46,
    ringInsights: [{ metric: 'Heart Rate', value: '102 bpm', insight: 'Caffeine detected — may increase your heart rate' }],
    pesticides: ['Carbaryl'],
    pesticideResidue: [{ name: 'Chlorpyrifos', level: 'trace' }],
    allergyAlerts: [{ allergen: 'Peanut', trigger: 'traces', alert: 'Risk' }],
    drugInteractions: ['Atorvastatin + Grapefruit'],
    bannedCountries: ['Japan'],
    consultDoctor: 'Ask your doctor about this product',
    gymModeAlert: 'This product has been checked for gym nutrition.'
  });
  assert.strictEqual(r.identified, false);
  assert.deepStrictEqual([...r.ringInsights], []);
  assert.deepStrictEqual([...r.pesticides], []);
  assert.deepStrictEqual([...r.pesticideResidue], []);
  assert.deepStrictEqual([...r.allergyAlerts], []);
  assert.deepStrictEqual([...r.drugInteractions], []);
  assert.deepStrictEqual([...r.bannedCountries], []);
  assert.strictEqual(r.consultDoctor, '');
  assert.strictEqual(r.gymModeAlert, null);
  assert.strictEqual(validateNiaSchema(r).ok, true);
});

test('HONESTY GATE: re-running after a later merge re-attached evidence still yields the honest state', () => {
  // The gate runs at creation AND at final delivery. Simulate the instant /
  // AI merge that runs BETWEEN those two calls (typical ingredients, score,
  // ring insights, pesticides re-attached; even identified flipped back):
  const first = ensureNiaFields({ name: '', identified: false, _source: 'identification_failed' });
  assert.strictEqual(first.identified, false);
  Object.assign(first, {
    name: 'Product Package (photo captured - identifying...)',
    identified: true, score: 46,
    ingredients: ['Sugar', 'Palm oil'], _ingredientsTypical: true,
    ringInsights: [{ metric: 'Sleep', value: '5h', insight: 'x' }],
    pesticides: ['none detected']
  });
  const second = ensureNiaFields(first);
  assert.strictEqual(second.identified, false, 'delivery-time gate must re-fire');
  assert.strictEqual(second.unverified, true);
  assert.strictEqual(second.score, null);
  assert.deepStrictEqual([...second.ingredients], []);
  assert.deepStrictEqual([...second.ringInsights], []);
  assert.deepStrictEqual([...second.pesticides], []);
  assert.ok(!second._ingredientsTypical);
  assert.strictEqual(validateNiaSchema(second).ok, true);
});

test('SOURCE CONTRACT: the generic-AI fabrication path (getAIAnalysis({})) is gone and getAIAnalysis refuses unidentified results', () => {
  // Regression guard for the defect removed in v78.49: calling getAIAnalysis
  // with an EMPTY result made every unknown captured barcode receive the SAME
  // generic analysis (and burned AI quota on failed identifications).
  const noComments = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/getAIAnalysis\(\{\}/.test(noComments), 'getAIAnalysis({}) must never be called on an empty result');
  const gStart = src.indexOf('const getAIAnalysis = async');
  assert.ok(gStart > 0, 'getAIAnalysis not found');
  const gBody = src.slice(gStart, gStart + 1400);
  assert.ok(gBody.includes('result.identified === false || result.unverified === true'), 'getAIAnalysis must short-circuit for unidentified scans');
  assert.ok(gBody.indexOf('return result') < gBody.indexOf('const u = getCurrentUser'), 'the refusal must return before any provider call');
});

test('SOURCE CONTRACT: unverified scans are excluded from catalog alternatives at every gate-less delivery site', () => {
  // _instantAltsFor fill sites that run WITHOUT a following ensureNiaFields
  // must carry the identified-product guard (no fabricated "better
  // alternative" comparison against an unidentified scan).
  assert.ok(src.includes('!enriched.unverified && enriched.identified !== false && (!Array.isArray(enriched.alternatives)'), 'handleScanComplete alternatives guard missing');
  assert.ok(src.includes('!merged.unverified && merged.identified !== false'), '__niaScanUpdateResult alternatives guard missing');
  assert.ok(src.includes('result.unverified === true || result.identified === false'), 'NIA report _altFallback guard missing');
  // The two renderer sections that made product-specific claims on unverified
  // scans (reference-screenshot defects) must be gated / honest.
  assert.ok(!src.includes('"No pesticide residues detected"'), 'fabricated pesticide negative must be gone');
  assert.ok(src.includes('missing data, not a negative finding'), 'honest pesticide empty-state text missing');
  assert.ok(src.includes('!result.unverified && result.identified !== false) && React.createElement("div", { className: "bg-cyan-500/5'), 'NIA ring-insights renderer gate missing');
  assert.ok(src.includes('product.ringInsights && product.ringInsights.length > 0 && !product.unverified'), 'product-detail ring-insights gate missing');
});

test('SOURCE CONTRACT: quota decisions use the SERVER isPaid verdict (a trial never unlocks paid)', () => {
  // The server counts an active trial toward the free 3 scans + 3 AI/day tier
  // while isPremiumActive() returns TRUE during the trial. Every quota gate
  // must therefore prefer the server's isPaid from window.__niQuotaInfo —
  // otherwise the frontend unlocks unlimited for trial users (observed live:
  // zero quota rows for a trial-user scan).
  assert.ok(src.includes('var _quotaPremium = _isPremium;'), 'scan-block server entitlement missing');
  assert.ok(src.includes('if (!_quotaPremium) {'), 'scan block must gate quota on the server verdict');
  assert.ok(src.includes('var _curQuotaPaid = _curPremium;'), 'AI pre-check server entitlement missing');
  assert.ok(src.includes('if (!_curQuotaPaid && !_aiNotApplicable) {'), 'AI pre-check must gate on the server verdict');
  assert.ok(src.includes('var _isPremQ = _isPremG;'), 'getAIAnalysis server entitlement missing');
  assert.ok(src.includes('if (!_isPremQ && !checkAiRateLimit())'), 'AI rate limit must use the server verdict');
  assert.ok(src.includes('try { window.__niPaidAI = !!_isPremG; }'), 'premium UX/budget gate must stay on the local flag (trial keeps the experience)');
});

test('SOURCE CONTRACT: expired sessions self-recover (on-demand refresh in _niAuthHeaders)', () => {
  // The bundled supabase shim has no refreshSession()/getUser() and the client
  // is created with autoRefreshToken:false — without this helper every server
  // call 401s forever after the access token expires (quota invisible, AI
  // silently falling back, payment order creation hanging).
  const sStart = src.indexOf('const _niEnsureFreshSession = async function');
  assert.ok(sStart > 0, '_niEnsureFreshSession missing');
  const sBody = src.slice(sStart, sStart + 2600);
  assert.ok(sBody.includes('/auth/v1/token?grant_type=refresh_token'), 'refresh grant call missing');
  assert.ok(sBody.includes('setSession('), 'refreshed session must be persisted via setSession');
  assert.ok(sBody.includes('_niRefreshFlight'), 'refresh must be single-flight');
  assert.ok(sBody.includes('_expR > 1e12'), 'expires_at unit normalisation (shim ms vs GoTrue s) missing');
  const hStart = src.indexOf('const _niAuthHeaders = async');
  assert.ok(hStart > sStart, '_niAuthHeaders must be defined after the helper');
  const hBody = src.slice(hStart, hStart + 700);
  assert.ok(hBody.includes('_niEnsureFreshSession()'), '_niAuthHeaders must route through the refresh helper');
  assert.ok(hStart < src.indexOf("'/api/quota'"), 'helper must exist before the first authenticated call site');
});

test('SOURCE CONTRACT: name-search fallback chain has no undefined references (dbResult crash)', () => {
  // Every OFF miss used to hit `if (dbResult)` — a variable that exists
  // nowhere — and the ReferenceError was swallowed by the outer catch,
  // producing "search failed" instead of running the OFF retry, the Gemini
  // name analysis and the honest not-found terminal state. This was the
  // "search always says unknown product" defect.
  const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/\bdbResult\b/.test(code), 'dbResult is still referenced (undefined variable)');
  const h = src.indexOf('const handleNameSearch');
  assert.ok(h > 0, 'handleNameSearch missing');
  const body = src.slice(h, h + 14000);
  assert.ok(body.includes('fetchOpenFoodFactsSearch(q)'), 'OFF search step missing');
  assert.ok(body.includes('callGeminiAI(_nsPrompt'), 'Gemini name-AI fallback step missing');
  assert.ok(body.includes("_source: 'name_not_found'"), 'honest not-found terminal state missing');
});

test('SOURCE CONTRACT: search results header renders cleanly (no stray quote after the query)', () => {
  // Observed live: the results header printed `20 result(s) for Maggi"` — a
  // literal "\"\"" child was appended after the bold query span with no
  // opening quote. The translation itself (' result(s) for ') is clean.
  assert.ok(!src.includes('}, query), "\\"")'),
    'stray literal quote child still appended after the query span');
  const hdr = src.indexOf("t('resultFor')");
  assert.ok(hdr > 0, 'resultFor usage missing');
  const line = src.slice(hdr, src.indexOf('t(', hdr + 20) + 400);
  assert.ok(line.includes('React.createElement("span"'), 'query span missing from results header');
});

test('SOURCE CONTRACT: alternatives are same-category catalog records, never loose filler', () => {
  // v78.119: zero-overlap "loose" filler and the raw DMART substring fallback
  // were real-but-unrelated products shown under "Better Alternatives". Both
  // are gone; every candidate must pass niAltSameCategory and an exact-name
  // catalog lookup before it can render.
  const s = src.indexOf('const findBetterMatches =');
  assert.ok(s > 0, 'findBetterMatches missing');
  const fbm = src.slice(s, s + 6200);
  assert.ok(!/best === 0\) best = 2;/.test(fbm), 'zero-overlap candidates must not get a flat score of 2');
  assert.ok(fbm.includes('return -1;'), 'out-of-category candidates must be excluded (-1)');
  assert.ok(fbm.includes('const _srcCatKey = _niAltCategoryKey(_sourceView);'), 'explicit source category required');
  assert.ok(fbm.includes('if (!_srcBucket || !_srcCatKey) return [];'), 'unclassifiable source must fail closed');
  assert.ok(fbm.includes('niAltSameCategory(_sourceView, p)'), 'candidate same-category gate missing');
  assert.ok(!fbm.includes('const loose = []'), 'zero-overlap filler list still present');
  assert.ok(!fbm.includes('scored.length < 4 && loose.length'), 'zero-overlap filler path still present');
  assert.ok(!fbm.includes('v.indexOf(li) !== -1 || li.indexOf(v) !== -1'), 'unsafe bidirectional bucket matching still present');
  const bm = src.indexOf('const BetterMatches = ');
  assert.ok(bm > 0, 'BetterMatches missing');
  const bmEnd = src.indexOf('const FiltersScreen =');
  assert.ok(bmEnd > bm, 'BetterMatches end anchor missing');
  const body = src.slice(bm, bmEnd);
  assert.ok(body.includes('_mergedB'), 'AI-verified results must MERGE with local matches, not replace');
  assert.ok(body.includes('_shownCount < 3'), 'list must be topped up below 3 alternatives');
  assert.ok(body.includes('_mergeAlts('), 'merge/top-up helper missing');
  assert.ok(body.includes('findBetterMatches({ ...targetProducts[0], alternatives: [] }, DMART_PRODUCTS'), 'DMART instant fallback must use the real matcher');
  assert.ok(!body.includes("const _catL = targetProducts[0].type || targetProducts[0].category || 'food'"), 'implicit food bucket still present');
  assert.ok(!body.includes('DMART_PRODUCTS.filter(function(p)'), 'ungated DMART substring fallback still present');
  assert.ok(body.includes('niAltSameCategory(targetProducts[0], _real)'), 'BetterMatches AI path missing same-category gate');
});

test('SOURCE CONTRACT: AI-suggested alternatives are catalog-verified AND same-category', () => {
  // Observed live: a Coca-Cola report could carry a Dolo 650 (medicine) card.
  // Root cause: getAIAnalysis assigned ai.alternatives RAW and the honesty
  // guard verified NAME only. Both sites now require an exact catalog record
  // AND niAltSameCategory(); the raw fallback was deleted in v78.119.
  const hStart = src.indexOf('const _NI_ALT_BUCKETS = {');
  assert.ok(hStart > 0, 'cross-category helper missing');
  const hEnd = src.indexOf('const getAIAnalysis =');
  assert.ok(hEnd > hStart, 'helper must be declared before getAIAnalysis');
  const helperBlock = src.slice(hStart, hEnd);

  // 1. The raw AI assignment is gone from the report path.
  assert.ok(!src.includes('result.alternatives = _safeArr2(ai.alternatives)'),
    'raw ai.alternatives assignment still present — AI could inject any product');
  assert.ok(!src.includes('result.alternatives = _aiAltsOk.length ? _aiAltsOk : _safeArr(result.alternatives)'),
    'raw model fallback still present in getAIAnalysis');
  assert.ok(src.includes('result.alternatives = _aiAltsOk;'), 'catalog-only assignment missing');

  // 2. Both AI delivery sites call the same-category guard.
  const gai = src.indexOf('const getAIAnalysis =');
  assert.ok(gai > 0, 'getAIAnalysis missing');
  const s1 = src.indexOf('niAltSameCategory(result, _real)');
  assert.ok(s1 > gai && s1 < src.indexOf('const BetterMatches = '),
    'getAIAnalysis site missing same-category check (or landed outside getAIAnalysis)');
  assert.ok(src.slice(gai, s1 + 300).includes('result.unverified === true || result.identified === false'),
    'unidentified scans must never receive AI alternatives');
  const bm = src.indexOf('const BetterMatches = ');
  const bmEnd = src.indexOf('const FiltersScreen =');
  assert.ok(bm > 0 && bmEnd > bm, 'BetterMatches anchors missing');
  const bmBody = src.slice(bm, bmEnd);
  assert.ok(bmBody.includes('niAltSameCategory(targetProducts[0], _real)'), 'BetterMatches site missing same-category check');
  assert.ok(bmBody.indexOf('if (!_real) return;') < bmBody.indexOf('niAltSameCategory(targetProducts[0], _real)'),
    'same-category check must run after the real-record lookup (needs the catalog record)');

  // 3. Behavioral: run the helpers in a sandbox and verify strict categories.
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(helperBlock + '\n;globalThis.__h = { niAltSameBucket, niAltSameCategory, niGateScanAlternatives };', sandbox);
  const sameBucket = sandbox.__h.niAltSameBucket;
  const sameCat = sandbox.__h.niAltSameCategory;
  const gate = sandbox.__h.niGateScanAlternatives;
  const coke = { name: 'Coca-Cola Original', category: 'beverages', type: 'Packaged Food' };
  const dolo = { name: 'Dolo 650', category: 'health', type: 'Medicine' };
  const sparkle = { name: 'Sparkling Water', category: 'beverages', type: 'Packaged Food' };
  const grocery = { name: 'Flaxseed', category: 'grocery', type: 'Packaged Food' };
  const shampoo = { name: 'Shampoo', category: 'haircare', type: 'Cosmetics' };
  // the reported defect: medicine on a food report
  assert.strictEqual(sameBucket(coke, dolo), false, 'medicine must never ride on a food scan');
  assert.strictEqual(sameCat(coke, sparkle), true, 'same-category food alternative must be allowed');
  assert.strictEqual(sameCat(coke, grocery), false, 'grocery is not the same category as beverages');
  assert.strictEqual(sameCat(coke, shampoo), false, 'cosmetics must never ride on a food scan');
  assert.strictEqual(sameCat(shampoo, coke), false, 'food must never ride on a cosmetics scan');
  assert.strictEqual(sameCat(shampoo, { name: 'Conditioner', category: 'cosmetics', type: 'Cosmetics' }), true, 'care subtypes are the same category');
  assert.strictEqual(sameCat(dolo, { name: 'Dolo 500', category: 'health', type: 'Medicine' }), true, 'same-category medicine alternative must be allowed');
  assert.strictEqual(sameCat(coke, null), false, 'null candidate must be rejected');
  assert.strictEqual(sameCat(coke, { name: 'Mystery' }), false, 'category-less candidate must be rejected');
  assert.strictEqual(sameCat(coke, { name: 'Insurance', category: 'health insurance' }), false, 'substring match on "health" must be rejected');

  // 4. Behavioral gate: only exact catalog records survive; price comes from
  // the catalog, not the model, and invented names are dropped.
  const pool = [
    { name: 'Sparkling Water', brand: 'Bisleri', score: 85, price: 'Rs.20', category: 'beverages', type: 'Packaged Food', ingredients: 'Carbonated water' },
    { name: 'Dolo 650', brand: 'Micro Labs', score: 90, price: 'Rs.30', category: 'health', type: 'Medicine', ingredients: 'Paracetamol' }
  ];
  const gated = gate(coke, [
    { name: 'Sparkling Water', price: 'FAKE', reason: 'lower sugar' },
    { name: 'Dolo 650', reason: 'cheaper' },
    { name: 'Invented Cola', category: 'beverages', price: 'FAKE' }
  ], pool);
  assert.strictEqual(gated.length, 1, 'only one exact same-category catalog record may survive');
  assert.strictEqual(gated[0].name, 'Sparkling Water');
  assert.strictEqual(gated[0].price, 'Rs.20', 'catalog price must override model text');
  assert.strictEqual(gated[0]._verifiedSource, 'catalog');
  assert.strictEqual(gate({ name: 'Mystery' }, [{ name: 'Sparkling Water' }], pool).length, 0,
    'unclassifiable scanned product must produce zero alternatives');
});

test('BEHAVIOR: sub-category gate blocks biscuit -> seeds / juice but keeps real matches', () => {
  // Reported defect (v78.141): a biscuit scan showed seeds and juice under
  // "Better Alternatives". All three are category 'grocery', so the old
  // category-only gate let them through. The new sub-category gate must reject
  // a disjoint KNOWN sub-category pair while leaving unknown pairs and the
  // medicine contract untouched.
  const rs = src.indexOf('const _niRegexEsc');
  const re = src.indexOf('const _niAnyStem');
  assert.ok(rs > 0 && re > rs, 'stem helpers anchor missing');
  const stemBlock = src.slice(rs, re);
  const ss = src.indexOf('const _NI_SUBCATS = [');
  const se = src.indexOf('const findBetterMatches =');
  assert.ok(ss > 0 && se > ss, 'sub-category block anchor missing');
  const subBlock = src.slice(ss, se);
  assert.ok(subBlock.includes('const _niSubCats'), '_niSubCats missing from sub-category block');
  const hs = src.indexOf('const _NI_ALT_BUCKETS = {');
  const he = src.indexOf('const getAIAnalysis =');
  assert.ok(hs > 0 && he > hs, 'alternatives helper block anchor missing');
  const helperBlock = src.slice(hs, he);

  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(
    stemBlock + '\n' + subBlock + '\n' + helperBlock +
    '\n;globalThis.__s = { niAltSameCategory, niAltSameBucket, _niSubCats };',
    sandbox
  );
  const sameCat = sandbox.__s.niAltSameCategory;
  const subCats = sandbox.__s._niSubCats;

  const biscuit = { name: 'Parle-G Biscuit', category: 'grocery', type: 'Packaged Food', categories: 'Snacks, Biscuits' };
  const flaxseed = { name: 'Flaxseed', category: 'grocery', type: 'Packaged Food', categories: 'Plant-based foods, Seeds' };
  const juice = { name: 'Orange Juice', category: 'grocery', type: 'Packaged Food', categories: 'Beverages, Fruit juices' };
  const otherBiscuit = { name: 'Marie Gold Biscuit', category: 'grocery', type: 'Packaged Food', categories: 'Snacks, Biscuits' };
  const plainGrocery = { name: 'Random Staples Item', category: 'grocery', type: 'Packaged Food' };

  // Sanity: the classifier sees the expected sub-categories (a biscuit also
  // matches the broader 'snacks' stem because OFF categories say "Snacks").
  assert.ok(subCats('Snacks, Biscuits').includes('bakery'), 'biscuit must classify as bakery');
  assert.ok(subCats('Plant-based foods, Seeds').includes('superfoods'), 'seeds must classify as superfoods');
  assert.ok(subCats('Beverages, Fruit juices').includes('beverages'), 'juice must classify as beverages');
  assert.ok(!subCats('Plant-based foods, Seeds').includes('bakery'), 'seeds must not be bakery');
  assert.ok(!subCats('Beverages, Fruit juices').includes('bakery'), 'juice must not be bakery');

  // The reported defect: same broad category, disjoint sub-categories.
  assert.strictEqual(sameCat(biscuit, flaxseed), false, 'biscuit must never offer seeds');
  assert.strictEqual(sameCat(biscuit, juice), false, 'biscuit must never offer juice');
  // A genuine same-sub-category alternative still passes.
  assert.strictEqual(sameCat(biscuit, otherBiscuit), true, 'another biscuit must remain a valid alternative');
  // Unknown sub-category on the candidate keeps the old behaviour (no over-rejection).
  assert.strictEqual(sameCat(biscuit, plainGrocery), true, 'unclassified candidate must not be over-rejected');

  // Medicine contract from v78.119 must still hold.
  const dolo = { name: 'Dolo 650', category: 'health', type: 'Medicine' };
  const paracetamol = { name: 'Paracetamol 650', category: 'health', type: 'Medicine' };
  assert.strictEqual(sameCat(dolo, paracetamol), true, 'Dolo -> Paracetamol must stay allowed');
});

test('SOURCE CONTRACT: v78.141 fixes are wired (quota, enrichment, OCR concurrency, back)', () => {
  // 1. Free-tier AI gate is server-authoritative when a fresh verdict exists.
  const q = src.indexOf('const _freeAiAllowedNow');
  assert.ok(q > 0, '_freeAiAllowedNow missing');
  const qBody = src.slice(q, q + 1200);
  assert.ok(qBody.includes('__niQuotaInfo'), 'free AI gate must consult server quota');
  assert.ok(qBody.includes('remaining.ai'), 'free AI gate must read the server AI budget');

  // 2. Verified enrichment helper exists and is called on both scan paths.
  const e = src.indexOf('const niEnrichFromVerified = async function');
  assert.ok(e > 0, 'niEnrichFromVerified missing');
  assert.ok(src.includes('await niEnrichFromVerified(aiResult'), 'image path must enrich before showing');
  assert.ok(src.includes('await niEnrichFromVerified(_fallbackResult'), 'barcode fallback path must enrich');

  // 3. OCR runs concurrently and can defer its own text-AI call.
  assert.ok(src.includes('niaOcrLabelAi(b64, _modeLabel, _healthProfileStr, { skipTextAi: true })'),
    'main path must start OCR in parallel with skipTextAi');
  assert.ok(src.includes('niaOcrLabelAi(b64, _modeLabel1, _hp1, { skipTextAi: true })'),
    'barcode path must start OCR in parallel with skipTextAi');
  const o = src.indexOf('const niaOcrLabelAi = async');
  assert.ok(o > 0 && src.slice(o, o + 200).includes('opts'), 'niaOcrLabelAi must accept opts');

  // 4. One shared back routine dismisses overlays before popping history.
  assert.ok(src.includes('const _niBackRef = useRef(null)'), 'shared back routine missing');
  assert.ok(src.includes('window.__niGoBack'), 'shared back routine must be exposed');
  const b = src.indexOf('_niBackRef.current = function');
  assert.ok(b > 0, 'back routine body missing');
  const bBody = src.slice(b, b + 1400);
  assert.ok(bBody.indexOf('setLimitAlert(null)') < bBody.indexOf('goBack()'), 'overlays must be dismissed before history pop');
  assert.ok(bBody.includes('setScanResult(null)'), 'scan report must close on Back');
  assert.ok(bBody.includes('setIsScannerOpen(false)'), 'scanner must close on Back');
  assert.ok(src.includes('var _attach = function'), 'back listener must retry attaching');
});

test('SOURCE CONTRACT: v78.142 mode-aware verified lookup (medicine/cosmetics)', () => {
  // A medicine/cosmetic scan often carries only a brand name ("Dolo 650",
  // "Dove Beauty Bar") that the keyword heuristic cannot classify, so it fell
  // through to the food DB and stayed unverified. The scan mode is now passed
  // to the verified lookup and honoured by the backend.
  const f = src.indexOf('const fetchOpenFoodFactsSearch = async (query, opts)');
  assert.ok(f > 0, 'fetchOpenFoodFactsSearch must accept an opts/mode argument');
  const fBody = src.slice(f, f + 30000);
  assert.ok(fBody.includes('opts.mode'), 'search must read the mode hint');
  assert.ok(fBody.includes("_modeMed ? 'medicine'"), 'mode must classify medicine');
  assert.ok(fBody.includes("_modeBeauty ? 'cosmetics'"), 'mode must classify cosmetics');
  assert.ok(fBody.includes('&mode='), 'backend request must carry the mode hint');
  assert.ok(fBody.includes('_providers[3], _providers[0]'), 'cosmetics mode must query beauty first');

  const e = src.indexOf('const niEnrichFromVerified = async function');
  assert.ok(e > 0, 'niEnrichFromVerified missing');
  const eBody = src.slice(e, e + 8000);
  // v78.146: enrichment now queries several candidate names in parallel, so the
  // call uses the loop variable `q`; the mode hint contract is unchanged.
  assert.ok(eBody.includes('fetchOpenFoodFactsSearch(q, { mode: modeLabel })'),
    'enrichment must pass the scan mode to the verified lookup');

  const o = src.indexOf('const niaOcrOffIdentify = async');
  assert.ok(o > 0, 'niaOcrOffIdentify missing');
  assert.ok(src.slice(o, o + 3000).includes('fetchOpenFoodFactsSearch(_qs[_qi], { mode: modeLabel })'),
    'OCR identify must pass the scan mode to the verified lookup');
});

test('SOURCE CONTRACT: v78.143 runtime backend discovery replaces a dead baked tunnel', () => {
  // The QA backend is behind an ephemeral trycloudflare tunnel. A baked
  // hostname goes stale whenever the tunnel restarts, which is exactly the
  // "Server unreachable" report. The app must read the published URL from the
  // project's own public Supabase object and prefer it over a baked tunnel.
  const d = src.indexOf('const _NI_CONFIG_OBJECT_URL');
  assert.ok(d > 0, 'discovery object URL constant missing');
  assert.ok(src.slice(d, d + 1200).includes('/storage/v1/object/public/ni-config/backend-url.json'),
    'discovery must read the public ni-config object');

  const fn = src.indexOf('const _niDiscoverBackend = async function');
  assert.ok(fn > 0, '_niDiscoverBackend missing');
  const fnBody = src.slice(fn, fn + 1800);
  assert.ok(fnBody.includes("_r.ok"), 'discovery must reject non-200 responses');
  assert.ok(fnBody.includes('^https:\\/\\/[a-z0-9.-]+'), 'discovery must accept only https origins');
  assert.ok(fnBody.includes('/example\\.com/i'), 'discovery must reject placeholder origins');

  const memo = src.indexOf('const _niAwaitDiscovery = function');
  assert.ok(memo > 0, '_niAwaitDiscovery missing');
  const memoBody = src.slice(memo, memo + 1400);
  assert.ok(memoBody.includes('_niDiscoveryCache'), 'discovery must be memoised');
  assert.ok(memoBody.includes('15000'), 'a failed discovery must be retried after 15s');
  assert.ok(memoBody.includes('3500'), 'a discovery attempt must be capped at 3.5s');

  const cand = src.indexOf('const _niApiCandidates = () =>');
  assert.ok(cand > 0, '_niApiCandidates missing');
  const candBody = src.slice(cand, cand + 2200);
  assert.ok(candBody.includes('_niDiscoveredBackend'), 'candidates must include the discovered URL');
  assert.ok(candBody.includes('_buildIsTunnel'), 'a baked tunnel must be treated as replaceable');
  assert.ok(candBody.indexOf('_push(_disc)') < candBody.indexOf('_push(_build)'),
    'the discovered URL must be tried before a stale baked tunnel');

  const api = src.indexOf('const _niApiFetch = async function');
  assert.ok(api > 0, '_niApiFetch missing');
  assert.ok(src.slice(api, api + 900).includes('await _niAwaitDiscovery()'),
    '_niApiFetch must resolve discovery before picking a candidate');

  const notice = src.indexOf('const _niServerNotice = function');
  assert.ok(notice > 0, '_niServerNotice missing');
  assert.ok(src.slice(notice, notice + 1800).includes('window.__niDiscoveredBackend'),
    'the banner must name the discovered host it is actually trying');
});

test('SOURCE CONTRACT: v78.145 resume probe re-checks discovery and health', () => {
  // WebView timers pause in the background, so the banner retry can stall. On
  // resume the app must force a fresh discovery and probe /api/health so an
  // offline launch heals as soon as connectivity returns.
  const r = src.indexOf('const _niOnResumeProbe = function');
  assert.ok(r > 0, 'resume probe missing');
  const body = src.slice(r, r + 1200);
  assert.ok(body.includes('_niAwaitDiscovery(true)'), 'resume must force a fresh discovery');
  assert.ok(body.includes("_niApiFetch('/api/health'"), 'resume must probe /api/health');
  assert.ok(body.includes('visibilitychange'), 'browser visibilitychange must be wired');
  assert.ok(body.includes("'appStateChange'"), 'Capacitor appStateChange must be wired');
  assert.ok(body.includes('isActive'), 'only an active resume should probe');
});

test('renderer contract: every field has a stable, documented type', () => {
  const r = ensureNiaFields({ name: 'Type Check', ingredients: 'rice', score: 60 });
  THE_11_FIELDS.forEach((f) => {
    if (STRING_FIELDS.includes(f)) assert.strictEqual(typeof r[f], 'string', f + ' must be a string');
    else assert.ok(Array.isArray(r[f]), f + ' must be an array');
  });
});

// ===== v78.55: SINGLE BACKEND RESOLUTION PATH (source audit root cause #9) ==
// Why installed behaviour never changed: 11 call sites each resolved ONE url
// two different ways (getBackendURL() for quota/profile, CONFIG.BACKEND_URL
// for payment/subscription) with zero failover, and a stale localStorage
// override survived app updates. These contracts pin the repair in place.
const RESOLVE_START = src.indexOf('const _niTunnels = [');
const RESOLVE_END = src.indexOf('const _niSha256 =');
assert.ok(RESOLVE_START > 0, '_niTunnels block missing from www/app.js');
assert.ok(RESOLVE_END > RESOLVE_START, 'resolver block end marker missing');
const resolveBlock = src.slice(RESOLVE_START, RESOLVE_END);
assert.ok(resolveBlock.includes('const _niApiFetch'), '_niApiFetch missing from resolver block');
assert.ok(resolveBlock.includes('const _niApiCandidates'), '_niApiCandidates missing from resolver block');
assert.ok(resolveBlock.includes('const _niServerNotice'), '_niServerNotice missing from resolver block');
assert.ok(resolveBlock.includes('const _niHealBackendOverride'), 'override self-heal missing from resolver block');

const makeSandbox = (cfg) => {
  const sb = {
    console,
    window: {},
    CONFIG: cfg || { BACKEND_URL: 'https://build-backend.example' },
    AbortSignal: globalThis.AbortSignal,
    localStorage: { getItem: () => null, removeItem: () => {} },
    fetch: () => { throw new Error('no fetch stub installed'); },
  };
  vm.createContext(sb);
  vm.runInContext(resolveBlock + '\n;globalThis.__r = { _niApiCandidates, _niApiFetch, _niTunnels, _niHostDown, _niHealBackendOverride };', sb);
  return sb;
};

test('SOURCE CONTRACT: every critical backend call uses the shared failover fetch', () => {
  const required = [
    "_niApiFetch('/api/quota'",
    "_niApiFetch('/api/quota/consume'",
    "_niApiFetch('/api/profile'",
    '_niApiFetch("/api/create-order"',
    '_niApiFetch("/api/verify-payment"',
    "_niApiFetch('/api/subscription/auto-renew'",
    "_niApiFetch('/api/subscription/'",
    "_niApiFetch('/api/referral/validate",
  ];
  required.forEach((needle) => assert.ok(src.includes(needle), 'call site not on the shared failover path: ' + needle));
});

test('SOURCE CONTRACT: no divergent single-URL backend path remains', () => {
  assert.ok(!src.includes('fetch(CONFIG.BACKEND_URL'), 'direct CONFIG.BACKEND_URL fetch still present');
  assert.ok(!src.includes('fetch(backend +'), 'direct backend-variable fetch still present');
  assert.ok(!src.includes("const base = (typeof getBackendURL === 'function')"), 'legacy per-site URL resolution still present');
  assert.ok(!src.includes('const backend = CONFIG.BACKEND_URL'), 'payment still resolves its own URL');
});

test('SOURCE CONTRACT: payment checkout requires a session before creating an order', () => {
  // v78.120: /api/create-order is JWT-only server-side. The client must stop
  // before calling it when there is no signed-in user (previously user.id threw
  // inside the try and only produced a generic "payment failed" toast).
  const start = src.indexOf('const handleSubscribe = async (plan) => {');
  assert.ok(start > 0, 'handleSubscribe missing');
  // v78.131: scan the WHOLE brace-matched function. The Android Play Billing
  // branch sits between the signed-in guard and the Razorpay order call, so a
  // fixed 4,000-char slice cut the order call off and produced a false failure.
  let _depth = 0, _end = -1;
  for (let _i = src.indexOf('{', start); _i < src.length; _i++) {
    const _ch = src[_i];
    if (_ch === '{') _depth++;
    else if (_ch === '}') { _depth--; if (_depth === 0) { _end = _i + 1; break; } }
  }
  assert.ok(_end > start, 'handleSubscribe body is not brace-balanced');
  const block = src.slice(start, _end);
  const guard = block.indexOf('if (!user || !user.id) {');
  const order = block.indexOf('createRazorpayOrder(');
  assert.ok(guard > 0, 'missing signed-in guard in handleSubscribe');
  assert.ok(order > guard, 'order must be created only after the session guard');
  assert.ok(block.includes("navigate('login')"), 'checkout must send an anonymous user to login');
});

test('SOURCE CONTRACT: stale ni_backend_url override cannot pin the device', () => {
  // v78.113: localStorage overrides are untrusted origins and must never be
  // dialled. Old builds honoured them forever and redirected authenticated
  // traffic (including bearer tokens) to arbitrary/stale hosts.
  assert.ok(src.includes("localStorage.removeItem('ni_backend_url')"), 'override deletion missing');
  assert.ok(src.includes('_niHealBackendOverride'), 'boot self-heal function missing');
  assert.ok(!src.includes("if (_ov && typeof _ov === 'string' && _ov.trim()) _push(_ov);"), 'candidate list still trusts localStorage override');
  assert.ok(!src.includes("if (_ov && typeof _ov === 'string' && _ov.trim() && _ov.indexOf('YOUR_') !== 0) return _ov.trim().replace(/\\/+$/, '');"), 'getBackendURL still trusts localStorage override');
  assert.ok(src.includes('if (_niHostDown(_v)) return;'), 'candidate list does not skip hosts marked down');
  assert.ok(src.includes('_niServerNotice'), 'honest server-unreachable notice missing');
});

test('behavior: candidate ordering, dedupe and dead-host skipping', () => {
  const sb = makeSandbox({ BACKEND_URL: 'https://build-backend.example' });
  let c = sb.__r._niApiCandidates();
  assert.strictEqual(c[0], 'https://build-backend.example', 'build backend must lead the candidate list');
  assert.ok(c.length >= 2, 'build backend + emulator loopback must be available as failover');
  assert.ok(c.includes('http://10.0.2.2:3001'), 'emulator loopback must be a last-resort candidate');
  assert.ok(!c.some((u) => /trycloudflare\.com/.test(u)), 'dead quick-tunnel hosts must not be shipped');
  // A host that failed recently is skipped, not retried.
  sb.window.__niBackendDown = { 'https://build-backend.example': Date.now() };
  c = sb.__r._niApiCandidates();
  assert.ok(!c.includes('https://build-backend.example'), 'dead host must be skipped');
  // An old localStorage override must be ignored AND deleted at boot.
  let removed = null;
  sb.localStorage.getItem = (k) => (k === 'ni_backend_url' ? 'https://override.example/' : null);
  sb.localStorage.removeItem = (k) => { removed = k; };
  c = sb.__r._niApiCandidates();
  assert.ok(!c.includes('https://override.example'), 'untrusted override must never be a candidate');
  sb.__r._niHealBackendOverride();
  assert.strictEqual(removed, 'ni_backend_url', 'legacy override must be removed');
  // Placeholder configs are never dialled.
  const sb2 = makeSandbox({ BACKEND_URL: 'YOUR_BACKEND_URL_HERE' });
  assert.ok(!sb2.__r._niApiCandidates().includes('YOUR_BACKEND_URL_HERE'), 'YOUR_ placeholder must never be a candidate');
});

test('behavior: failover happens on network errors ONLY, never on HTTP answers', async () => {
  // Scenario 1: first host is dead (network error) → second host is tried.
  const sb = makeSandbox({ BACKEND_URL: 'https://dead.example' });
  const x = sb.__r;
  x._niTunnels.length = 0;
  x._niTunnels.push('https://live.example');
  const calls = [];
  sb.fetch = (url) => {
    calls.push(url);
    if (url.indexOf('https://dead.example') === 0) return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
  };
  const r = await x._niApiFetch('/api/quota', { timeoutMs: 500 });
  assert.ok(r, 'failover must return the live host response');
  assert.strictEqual(calls.length, 2, 'exactly two attempts: dead host then live host');
  assert.strictEqual(sb.window.__niBackendActiveUrl, 'https://live.example', 'active host must be recorded for diagnostics');
  assert.ok(sb.window.__niBackendDown['https://dead.example'], 'dead host must be memoized');
  // Scenario 2: a LIVE host answers 429 → that is the real verdict; never
  // retried elsewhere (a second deployment could return a different answer).
  const sb2 = makeSandbox({ BACKEND_URL: 'https://live2.example' });
  const x2 = sb2.__r;
  const calls2 = [];
  sb2.fetch = (url) => { calls2.push(url); return Promise.resolve({ ok: false, status: 429, json: async () => ({ error: 'quota' }) }); };
  const r2 = await x2._niApiFetch('/api/quota', { timeoutMs: 500 });
  assert.strictEqual(r2.status, 429, 'HTTP answer must be surfaced as-is');
  assert.strictEqual(calls2.length, 1, 'HTTP errors must NEVER fail over to another host');
  assert.strictEqual(sb2.window.__niBackendStatus, 'ok', 'a live host answering = backend status ok');
});

// ===== v78.56: CATEGORY PROFILE HONESTY (source audit root cause #10) =====
// On-device defect (v78.55 scan #2): barcode 7613035040823 — Nestlé dessert
// Noir, brand "Nestlé, NESTLE DESSERT, Tablettes" — was profiled as MEDICINE
// because keyword 'tablet' is a substring of the French word "Tablettes".
// That one wrong profile poisoned six consumer sites: NIA insight prefix,
// medicine health tips, typical ingredients, and BOTH alternatives buckets
// (the chocolate scan offered Vicks/Dabur/Health Insurance).
const CAT_START = src.indexOf('const NI_CATEGORY_PROFILES = [');
const CAT_END = src.indexOf('const _niTypicalIngredients');
assert.ok(CAT_START > 0 && CAT_END > CAT_START, 'category profile block markers missing from www/app.js');
const catBlock = src.slice(CAT_START, CAT_END);
const catSb = { console };
vm.createContext(catSb);
vm.runInContext(catBlock + '\n;globalThis.__cat = { niCategoryProfile };', catSb);
const catProfile = catSb.__cat.niCategoryProfile;

test('behavior: chocolate with French "Tablettes" brand must NEVER profile as medicine', () => {
  // Exact shape produced by the OFF barcode flow (type only, no category).
  const r = catProfile({ name: 'Nestlé dessert Noir', brand: 'Nestlé, NESTLE DESSERT, Tablettes', type: 'Packaged Food' });
  assert.ok(r, 'chocolate must still receive a profile');
  assert.notStrictEqual(r.key, 'medicine', 'French "Tablettes" must not match the medicine keyword tablet');
  assert.notStrictEqual(r.key, 'cosmetic');
  assert.strictEqual(r.key, 'packaged', 'food barcode without a food keyword must fall through to the packaged-food profile');
  // Category shape (guard layer): a food category must also block clinical.
  const r2 = catProfile({ name: 'Nestlé dessert Noir', brand: 'Nestlé, NESTLE DESSERT, Tablettes', type: 'Packaged Food', category: 'Desserts, Tablettes, Chocolats' });
  assert.strictEqual(r2 && r2.key, 'chocolate', 'chocolates category must win the chocolate profile');
});

test('behavior: real medicines and cosmetics keep their clinical profiles', () => {
  // Name-search shape (OFF stores drugs with type='Packaged Food' too).
  const med = catProfile({ name: 'Dolo Tablet 650', type: 'Packaged Food' });
  assert.strictEqual(med && med.key, 'medicine', 'a real tablet must keep the medicine profile even when the database type says Packaged Food');
  // Vision medicine mode shape (modeLabels: medicine -> 'Medicine Product').
  const med2 = catProfile({ name: 'Unverified product', type: 'Medicine Product', category: 'Pharmacy' });
  assert.strictEqual(med2 && med2.key, 'medicine', 'a medicine scan must keep the medicine profile');
  const med3 = catProfile({ name: 'Crocin 650', type: 'Packaged Food', category: 'Medicines and Drugs' });
  assert.strictEqual(med3 && med3.key, 'medicine', 'medicine category must still classify as medicine');
  // Vision cosmetics mode shape.
  const cos = catProfile({ name: 'Himalaya Face Wash', type: 'Skincare Product' });
  assert.strictEqual(cos && cos.key, 'cosmetic', 'a real cosmetic must keep the cosmetic profile');
});

test('behavior: a food category blocks clinical profiles (groceries never become medicine)', () => {
  const syrup = catProfile({ name: 'Golden Syrup', type: 'Packaged Food', category: 'Groceries, Baking' });
  assert.ok(syrup, 'food must still get a profile');
  assert.notStrictEqual(syrup.key, 'medicine', 'a grocery product must not take the medicine profile');
  // Food category + clinical-sounding category together = clinical wins.
  const sup = catProfile({ name: 'Health Supplement Tablet', type: 'Packaged Food', category: 'Groceries, Supplements' });
  assert.strictEqual(sup && sup.key, 'medicine', 'an explicit supplements category must stay clinical');
});

// ===== v78.118: AUTH + FORM VALIDATION CONTRACT ==============================
const AUTH_START = src.indexOf('const AUTH_VALIDATION = (function () {');
const AUTH_END = src.indexOf('// ===== END AUTH VALIDATION CONTRACT =====');
assert.ok(AUTH_START > 0, 'AUTH_VALIDATION block missing from www/app.js');
assert.ok(AUTH_END > AUTH_START, 'AUTH_VALIDATION end marker missing');
const authBlock = src.slice(AUTH_START, AUTH_END);
const authSandbox = { console, Date };
vm.createContext(authSandbox);
vm.runInContext(authBlock + '\n;globalThis.__auth = AUTH_VALIDATION;', authSandbox);
const AV = authSandbox.__auth;

test('AUTH_VALIDATION: name/email/password/mobile/refusal wording is exact', () => {
  assert.strictEqual(AV.validateName(''), 'Name is required');
  assert.strictEqual(AV.validateName('A'), 'Name must be at least 2 characters');
  assert.strictEqual(AV.validateName('A'.repeat(51)), 'Name must be under 50 characters');
  assert.strictEqual(AV.validateName('A1'), "Name can only contain letters, spaces, periods, hyphens");
  assert.strictEqual(AV.validateName('name@example.com'), "Name can only contain letters, spaces, periods, hyphens");
  // v78.120: the app ships 6 Indian languages; Indic-script names are valid.
  assert.strictEqual(AV.validateName('आरव शर्मा'), '');
  assert.strictEqual(AV.validateName('அருண் குமார்'), '');
  assert.strictEqual(AV.validateName('రాహుల్'), '');
  assert.strictEqual(AV.validateEmail(''), 'Email is required');
  assert.strictEqual(AV.validateEmail('a@b'), 'Enter a valid email (e.g. you@yourprovider.com)');
  assert.strictEqual(AV.validateEmail('a@b.co'), '');
  assert.strictEqual(AV.validatePassword(''), 'Password is required');
  assert.strictEqual(AV.validatePassword('Aa1!'), 'Password must be at least 8 characters');
  assert.strictEqual(AV.validatePassword('aaaaaaaa'), 'Password must contain an uppercase letter');
  assert.strictEqual(AV.validatePassword('AAAAAAAA'), 'Password must contain a lowercase letter');
  assert.strictEqual(AV.validatePassword('AaAAAAAA'), 'Password must contain a number');
  assert.strictEqual(AV.validatePassword('Aa1AAAAA'), 'Password must contain a symbol (!@#$%^&*)');
  assert.strictEqual(AV.validatePassword('Aa1!AAAA'), '');
  assert.strictEqual(AV.validateMobile('12345'), 'Mobile number must be exactly 10 digits');
  assert.strictEqual(AV.validateMobile('1234567890'), '');
  assert.strictEqual(AV.validateReferral('bad code'), 'Referral code may contain letters, numbers and hyphens only');
});

test('AUTH_VALIDATION: signup requires confirmation, login accepts legacy passwords', () => {
  const signup = AV.validateSignupForm({ name: 'Test User', email: ' test@example.com ', password: 'Aa1!AAAA', confirmPassword: 'Aa1!AAAA', mobile: '9876543210', referralCode: '' });
  assert.strictEqual(Object.keys(signup).length, 0, JSON.stringify(signup));
  assert.strictEqual(AV.validateSignupForm({ name: 'Test User', email: 'test@example.com', password: 'Aa1!AAAA', confirmPassword: 'different', mobile: '9876543210' }).confirmPassword, 'Passwords do not match');
  assert.strictEqual(AV.validateSignupForm({ name: 'Test User', email: 'test@example.com', password: 'Aa1!AAAA', mobile: '9876543210' }).confirmPassword, 'Please confirm your password');
  // Existing accounts created before the strong-password rule must still log in.
  assert.strictEqual(Object.keys(AV.validateLoginForm({ email: 'test@example.com', password: 'oldpassword' })).length, 0);
  assert.strictEqual(AV.validateLoginForm({ email: 'test@example.com', password: '' }).password, 'Password is required');
});

test('AUTH_VALIDATION: cached localStorage data cannot grant identity, role or trial', () => {
  const fakeCached = { id: 'offline_no_account_78118', email: 'nobody-no-account@test.local', name: 'Fake User', role: 'admin', trialEndDate: '2099-01-01', membership: 'Pro' };
  assert.strictEqual(AV.buildVerifiedSession(null, fakeCached, null), null);
  assert.strictEqual(AV.buildVerifiedSession({ id: 'not-a-uuid', email: 'x@y.co' }, fakeCached, null), null);
  const user = { id: '83a1408b-d45a-4a1a-a083-bb31ade78094', email: 'REAL@Example.com', user_metadata: { name: 'Real User' } };
  const mismatched = AV.buildVerifiedSession(user, fakeCached, null);
  assert.strictEqual(mismatched.role, 'user');
  assert.strictEqual(mismatched.membership, 'Free');
  assert.strictEqual(mismatched.trialEndDate, '');
  assert.strictEqual(mismatched.id, user.id);
  assert.strictEqual(mismatched.email, 'real@example.com');
  const withServer = AV.buildVerifiedSession(user, null, { name: 'Server Name', role: 'admin', trial_end_date: '2026-12-01T00:00:00.000Z' });
  assert.strictEqual(withServer.name, 'Server Name');
  assert.strictEqual(withServer.role, 'admin');
  assert.strictEqual(withServer.trialEndDate, '2026-12-01T00:00:00.000Z');
});

test('SOURCE CONTRACT: boot restore never trusts nutri_index_session as authority', () => {
  const appStart = src.indexOf('function App() {');
  const appBoot = src.slice(appStart, appStart + 4000);
  assert.ok(appBoot.includes('useState(null)'), 'session must start empty on boot');
  assert.ok(appBoot.includes('_niRestoreVerifiedSession(savedSession)'), 'saved blob must only be a cache for verified restore');
  assert.ok(!appBoot.includes('useState(savedSession)'), 'cached session must never initialise state');
  assert.ok(appBoot.includes('setSessionReady(true)'), 'boot must signal when verification finished');
  assert.ok(src.includes("if (!sessionReady && cs !== 'PasswordReset'"), 'no trusted screen may render before verification');
  assert.ok(src.includes("localStorage.removeItem('sb_session')"), 'invalid sessions must clear Supabase token too');
});

test('SOURCE CONTRACT: no DOM watchdog may overwrite React auth button state', () => {
  assert.ok(!html.includes('__domWatchdog'), 'DOM submit-button watchdog still present in index.html');
  assert.ok(!html.includes('button[type="submit"]'), 'DOM watchdog submit selector still present');
  assert.ok(!html.includes("b.textContent = 'Sign In'"), 'watchdog still relabels signup as Sign In');
});

test('SOURCE CONTRACT: login session is built from the server profile only', () => {
  const loginBody = src.slice(src.indexOf('const _niLoginViaBackend'), src.indexOf('// ==================== AUTH SCREEN'));
  assert.ok(loginBody.includes("'/api/profile'"), 'login must fetch the authoritative profile before building a session');
  assert.ok(loginBody.includes("Authorization: 'Bearer ' + d.access_token"), 'profile fetch must carry the verified login token');
  assert.ok(loginBody.includes('return { verified: verified, accessToken: d.access_token, profile: profile };'),
    'login must return the server profile to the session builder');
  const authScreen = src.slice(src.indexOf('const AuthScreen = '), src.indexOf('// ==================== ADMIN DASHBOARD ===================='));
  assert.ok(authScreen.includes('buildVerifiedSession(auth.verified, null, auth.profile)'),
    'login must pass the server profile into buildVerifiedSession');
  assert.ok(!authScreen.includes('AUTH_VALIDATION.buildVerifiedSession(auth.verified, null, null)'),
    'login must not build a session without server entitlement data');
  const onLogin = src.slice(src.indexOf("React.createElement(AuthScreen, { navigate: navigate, onLogin:"), src.indexOf('if (session && session.role ===', src.indexOf("React.createElement(AuthScreen, { navigate: navigate, onLogin:")));
  assert.ok(!onLogin.includes('Resolve the 5-day free-window clock'), 'stale local trial seeding comment still present');
  assert.ok(!onLogin.includes('_exU && _exU.trialEndDate'), 'cached trialEndDate must not seed a login session');
  assert.ok(!onLogin.includes('new Date(Date.now() + FREEMIUM_TRIAL_DAYS'), 'login must not start a local trial clock');
});

test('SOURCE CONTRACT: login is backend-mediated and signup never auto-logs in', () => {
  const aStart = src.indexOf('const AuthScreen = ');
  const aEnd = src.indexOf('// ==================== ADMIN DASHBOARD ====================');
  assert.ok(aStart > 0 && aEnd > aStart, 'AuthScreen anchors missing');
  const authScreen = src.slice(aStart, aEnd);
  assert.ok(authScreen.includes('noValidate: true'), 'native validation must not bypass the shared validators');
  assert.ok(authScreen.includes('ni-auth-confirm-password'), 'confirm-password input missing');
  assert.ok(authScreen.includes("AUTH_VALIDATION.validateLoginForm"), 'login form validator missing');
  assert.ok(authScreen.includes("AUTH_VALIDATION.validateSignupForm"), 'signup form validator missing');
  assert.ok(authScreen.includes("_niLoginViaBackend(cleanEmail, password)"), 'login must call the backend');
  assert.ok(authScreen.includes("'/api/auth/signup'"), 'signup must call the backend');
  assert.ok(authScreen.includes('Account created. Please sign in with your email and password.'), 'signup must ask for explicit login');
  assert.ok(!authScreen.includes('sb.auth.signInWithPassword('), 'direct GoTrue login bypass still present');
  assert.ok(!authScreen.includes('sb.auth.signUp('), 'direct GoTrue signup bypass still present');
  assert.ok(!authScreen.includes('onLogin(authedUser)'), 'old auto-login path still present');
  assert.ok(!authScreen.includes("id: 'offline_'"), 'offline identity fallback still present');
  const loginBody = src.slice(src.indexOf('const _niLoginViaBackend'), src.indexOf('// ==================== AUTH SCREEN'));
  assert.ok(loginBody.includes("'/api/auth/login'"), 'backend login route missing');
  assert.ok(loginBody.includes('_niVerifyAccessToken(d.access_token)'), 'backend token must be re-verified');
});

test('SOURCE CONTRACT: auth poll invalidates verified sessions and profile sync uses server role/trial', () => {
  const poll = src.slice(src.indexOf('const _authPollRef'), src.indexOf('const _cookiePromptedRef'));
  assert.ok(poll.includes('_curSession._niVerified'), 'poll must watch verified sessions');
  assert.ok(poll.includes('_niClearLocalAuthState(true)'), 'poll must clear cached identity');
  assert.ok(poll.includes('_niVerifyAccessToken(_cur.access_token)'), 'poll must re-verify live tokens');
  const prof = src.slice(src.indexOf('v78.50: fetch the authoritative profile name'), src.indexOf('const updateAppData'));
  assert.ok(prof.includes("p.role === 'admin' ? 'admin' : 'user'"), 'server role must drive the session');
  assert.ok(prof.includes('trialEndDate: trial'), 'server trial date must drive the session');
});

// ===== v78.146: reported defects fixed ====================================
// 1. "Better Alternatives" only ever showed the instant local card (or loaded
//    forever) because BetterMatches referenced `_catL` outside the try block
//    that declared it -> ReferenceError aborted generateAlternatives.
// 2. A brand-only scan (vision/OCR usually return "Parle-G", not the full
//    category string) could still borrow seeds/juice as alternatives.
// 3. Image scans stayed "unverified" across most modes: enrichment skipped a
//    product the moment vision returned any ingredients, ignored the OCR name,
//    and never adopted the verified record's identity.
// 4. In-app Back / Previous arrows only popped history, so they did nothing
//    while a scan report, scanner, limit modal or ingredient alert was open.

test('SOURCE CONTRACT: BetterMatches declares _catL once, before the try that uses it', () => {
  const ga = src.indexOf('const generateAlternatives = async () => {');
  assert.ok(ga > 0, 'generateAlternatives missing');
  const decl = 'const _catL = targetProducts[0].category || targetProducts[0].type || \'\';';
  const count = src.split(decl).length - 1;
  assert.strictEqual(count, 1, '_catL must be declared exactly once (a second declaration inside try re-introduces the ReferenceError)');
  const catIdx = src.indexOf(decl, ga);
  assert.ok(catIdx > ga, '_catL declaration must live inside generateAlternatives');
  const tryIdx = src.indexOf('try {', catIdx);
  const localIdx = src.indexOf('_localL = _instantAltsFor', catIdx);
  assert.ok(tryIdx > catIdx, '_catL must be declared before the try block');
  assert.ok(localIdx > tryIdx, 'instant local alternatives must stay inside the try');
  // The only remaining use of _catL must be able to see the hoisted binding.
  assert.ok(src.indexOf('_catL', localIdx) > 0, '_catL must still be consumed after the try');
});

test('BEHAVIOR: a brand-only food source cannot borrow seeds/juice (fail-closed)', () => {
  const rs = src.indexOf('const _niRegexEsc');
  const re = src.indexOf('const _niAnyStem');
  const ss = src.indexOf('const _NI_SUBCATS = [');
  const se = src.indexOf('const findBetterMatches =');
  const hs = src.indexOf('const _NI_ALT_BUCKETS = {');
  const he = src.indexOf('const getAIAnalysis =');
  assert.ok(rs > 0 && re > rs && ss > 0 && se > ss && hs > 0 && he > hs, 'v78.146 gate anchors missing');
  const sandbox2 = { console };
  vm.createContext(sandbox2);
  vm.runInContext(
    src.slice(rs, re) + '\n' + src.slice(ss, se) + '\n' + src.slice(hs, he) +
    '\n;globalThis.__g = { niAltSameCategory, _niSubCats };',
    sandbox2
  );
  const sameCat = sandbox2.__g.niAltSameCategory;
  const subCats = sandbox2.__g._niSubCats;

  // Live vision/OCR output for a biscuit usually carries only a brand name.
  const brandOnly = { name: 'Parle-G', category: 'grocery', type: 'Packaged Food' };
  assert.strictEqual(subCats('Parle-G grocery Packaged Food'), null, 'a brand-only source has no known sub-category');

  const flaxseed = { name: 'Flaxseed', category: 'grocery', type: 'Packaged Food', categories: 'Plant-based foods, Seeds' };
  const juice = { name: 'Orange Juice', category: 'grocery', type: 'Packaged Food', categories: 'Beverages, Fruit juices' };
  const unclassified = { name: 'Random Item', category: 'grocery', type: 'Packaged Food' };
  assert.strictEqual(sameCat(brandOnly, flaxseed), false, 'brand-only biscuit must not offer seeds');
  assert.strictEqual(sameCat(brandOnly, juice), false, 'brand-only biscuit must not offer juice');
  // Unclassified candidates are still allowed (no over-rejection).
  assert.strictEqual(sameCat(brandOnly, unclassified), true, 'unclassified candidate must not be over-rejected');

  // Classified -> classified still requires a shared sub-category.
  const biscuit = { name: 'Parle-G Biscuit', category: 'grocery', type: 'Packaged Food', categories: 'Snacks, Biscuits' };
  const otherBiscuit = { name: 'Marie Gold Biscuit', category: 'grocery', type: 'Packaged Food', categories: 'Snacks, Biscuits' };
  assert.strictEqual(sameCat(biscuit, otherBiscuit), true, 'biscuit -> biscuit still allowed');
  assert.strictEqual(sameCat(biscuit, juice), false, 'biscuit -> juice still rejected');

  // The medicine contract must not regress.
  const dolo = { name: 'Dolo 650', category: 'health', type: 'Medicine' };
  const paracetamol = { name: 'Paracetamol 650', category: 'health', type: 'Medicine' };
  assert.strictEqual(sameCat(dolo, paracetamol), true, 'Dolo -> Paracetamol must stay allowed');
});

test('BEHAVIOR: _niNameUsable / token / variant helpers reject placeholders but keep real names', () => {
  const ns = src.indexOf('const _niNameUsable = function');
  const ne = src.indexOf('const niEnrichFromVerified = async function');
  assert.ok(ns > 0 && ne > ns, 'v78.146 enrichment helper anchors missing');
  const sb = { console };
  vm.createContext(sb);
  vm.runInContext(
    src.slice(ns, ne) +
    '\n;globalThis.__n = { _niNameUsable, _niEnrichTokens, _niEnrichNorm, _niEnrichVariant };',
    sb
  );
  const { _niNameUsable, _niEnrichTokens, _niEnrichVariant } = sb.__n;

  // Real names are usable, including a brand-only one.
  ['Parle-G', 'Dolo 650', 'Amul Taaza Toned Milk', 'Dove Beauty Bar'].forEach((n) => {
    assert.strictEqual(_niNameUsable(n), true, n + ' must be usable');
  });
  // Model placeholders and empty strings are not.
  ['', '   ', null, undefined, 'N/A', 'Unknown Product', 'Unknown', 'Unverified Product',
    'Could not identify', 'Scanned Product', 'Generic Product', 'Nothing detected'].forEach((n) => {
    assert.strictEqual(_niNameUsable(n), false, JSON.stringify(n) + ' must be rejected');
  });

  const toks = _niEnrichTokens('Parle-G Original Gluco Biscuits');
  assert.ok(toks.includes('parle') && toks.includes('gluco'), 'distinctive tokens must survive: ' + JSON.stringify(toks));
  assert.ok(!toks.includes('original') && !toks.includes('biscuit') && !toks.includes('biscuits'),
    'generic packaging words must be dropped: ' + JSON.stringify(toks));

  assert.strictEqual(_niEnrichVariant('Coca-Cola Zero Sugar'), true, 'variant must be detected');
  assert.strictEqual(_niEnrichVariant('Coca-Cola'), false, 'plain product is not a variant');
});

test('SOURCE CONTRACT: OCR cross-check identifies what vision could not, then enriches', () => {
  // OCR must be awaited when vision failed, returned an unusable name, OR gave
  // no ingredients/nutrition — not only when vision returned nothing at all.
  assert.ok(src.includes('const _needOcr = !!b64 && (!aiResult || !_visionNameOk || !_hasVisionIng || !_hasVisionNutr)'),
    'OCR cross-check trigger missing');
  assert.ok(src.includes('const _ocrWait = !aiResult ? 22000 : 8000;'),
    'OCR must get a full window when it is the only identifier and a short one otherwise');
  assert.ok(src.includes('aiResult._ocrName = _ocrParsed.name'), 'vision result must carry the OCR name for enrichment');
  assert.ok(src.includes("_ocrName: _ocrParsed.name, _ocrBrand: _ocrParsed.brand || ''"),
    'OCR-built results must expose the OCR name/brand to enrichment');
  // The vision prompt must refuse to invent a product.
  assert.ok(src.includes('"identified":true'), 'vision prompt must ask for an identified flag');
  assert.ok(src.includes('never invent or substitute a product'), 'vision prompt must forbid inventing a product');
  assert.ok(src.includes('_parsed.identified !== false && _parsed.name && _niNameUsable(_parsed.name)'),
    'vision parser must reject identified:false / unusable names');

  // Enrichment queries both names, in parallel, capped at 3, and records a match.
  const e = src.indexOf('const niEnrichFromVerified = async function');
  const eBody = src.slice(e, e + 10000);
  assert.ok(eBody.includes('_ocrName') && eBody.includes('_pushQ'), 'enrichment must query OCR names too');
  assert.ok(eBody.includes('Promise.all(_queries.map'), 'enrichment must run its queries in parallel');
  assert.ok(eBody.includes('_queries = _queries.slice(0, 3)'), 'enrichment query fan-out must stay capped');
  assert.ok(eBody.includes('_niEnrichVariant'), 'enrichment must reject variant mismatches');
  assert.ok(eBody.includes('result._verifiedMatch'), 'enrichment must record how it matched');
  assert.ok(eBody.includes('result.identified = true'), 'a verified match must identify the product');
});

test('SOURCE CONTRACT: every in-app Back arrow dismisses overlays before popping history', () => {
  const g = src.indexOf('const goBack = React.useCallback');
  assert.ok(g > 0, 'goBack missing');
  const gBody = src.slice(g, g + 1800);
  ['_backLimitRef.current', '_backIngredientRef.current', '_backScanResultRef.current', '_backIsScannerRef.current'].forEach((needle) => {
    assert.ok(gBody.includes(needle), 'goBack must consult ' + needle);
  });
  assert.ok(gBody.includes('setLimitAlert(null)'), 'Back must close the limit modal');
  assert.ok(gBody.includes('setIngredientChangeAlert(null)'), 'Back must close the ingredient alert');
  assert.ok(gBody.includes('setScanResult(null)'), 'Back must close the scan report');
  assert.ok(gBody.includes('setIsScannerOpen(false)'), 'Back must close the scanner');
  assert.ok(gBody.indexOf('setScanResult(null)') < gBody.indexOf('setHistory('),
    'overlays must be dismissed before the history stack is popped');
  assert.ok(src.includes('const _backLimitRef = useRef(limitAlert)'), 'limit ref must track the modal');
  assert.ok(src.includes('const _backIngredientRef = useRef(ingredientChangeAlert)'), 'ingredient ref must track the alert');
});

// ===== v78.147: hardware Back must dismiss the camera rationale overlay =====
// Reported on-device: opening the scanner showed the Camera Access dialog;
// pressing Android Back closed the scanner but left the raw DOM dialog pinned
// over the dashboard. That dialog is created outside React, so it needs an
// explicit registry the back routine can call plus an unmount cleanup.

test('SOURCE CONTRACT: camera rationale overlay is closable from every back path', () => {
  const rs = src.indexOf('const _niCameraRationale = function');
  assert.ok(rs > 0, '_niCameraRationale missing');
  const re = src.indexOf('const requestCamera = async () =>', rs);
  assert.ok(re > rs, 'rationale anchors missing');
  const body = src.slice(rs, re);

  assert.ok(body.includes('window.__niCamRationaleClose = _close;'),
    'rationale must register a global closer');
  assert.ok(body.includes('if (window.__niCamRationaleClose === _closeRef) window.__niCamRationaleClose = null;'),
    'teardown must clear the registry so a stale closer cannot dismiss a newer dialog');
  assert.ok(body.includes('if (_backdrop.parentNode) _backdrop.parentNode.removeChild(_backdrop);'),
    'teardown must remove the backdrop safely');
  assert.ok(body.includes('document.body.style.overflow = _prevOverflow;'),
    'teardown must restore page scroll');
  assert.ok(body.includes("ev.key === 'Escape'"), 'Escape must mirror Cancel');
  assert.ok(body.includes('if (_settled) return;'), 'close must be idempotent');

  const g = src.indexOf('const goBack = React.useCallback');
  assert.ok(g > 0, 'goBack missing');
  const gBody = src.slice(g, g + 1800);
  assert.ok(gBody.includes('window.__niCamRationaleClose'), 'goBack must dismiss the rationale');
  assert.ok(gBody.indexOf('__niCamRationaleClose') < gBody.indexOf('_backLimitRef.current'),
    'the rationale is the topmost overlay and must be dismissed before React overlays');

  const b = src.indexOf('_niBackRef.current = function');
  assert.ok(b > 0, 'hardware back routine missing');
  const bBody = src.slice(b, b + 900);
  assert.ok(bBody.includes('window.__niCamRationaleClose'), 'hardware Back must dismiss the rationale');
  assert.ok(bBody.indexOf('__niCamRationaleClose') < bBody.indexOf('limitAlert'),
    'hardware Back must check the rationale before the other overlays');

  const scanner = src.indexOf('const AdvancedScanner = ');
  const cleanup = src.indexOf('_mountedRef.current = false;', scanner);
  assert.ok(cleanup > scanner, 'scanner cleanup missing');
  assert.ok(src.slice(cleanup, cleanup + 260).includes('__niCamRationaleClose'),
    'unmounting the scanner must remove the dialog');
});

test('SOURCE CONTRACT: device caches are wiped through named helpers', () => {
  assert.ok(src.includes('const clearLocalStorage = function ()'), 'clearLocalStorage helper missing');
  assert.ok(src.includes('const clearSessionStorage = function ()'), 'clearSessionStorage helper missing');
  const logout = src.slice(src.indexOf('const _niLogout = function'), src.indexOf('const _niLogout = function') + 1200);
  assert.ok(logout.includes('clearLocalStorage()'), 'logout must clear local caches');
  assert.ok(logout.includes('clearSessionStorage()'), 'logout must clear session caches');
  assert.ok(logout.indexOf('clearLocalStorage()') < logout.indexOf('sb.auth.signOut'), 'caches must be cleared before sign-out');
  assert.ok(src.includes('window.__niPendingScanPhoto = null; window.__niPendingScanMode = null;'),
    'logout must drop any pending captured photo');
  // v78.148: the ops admin token is a privileged secret; it must not survive
  // logout on a shared device.
  assert.ok(src.includes("'nutri_admin_token'"), 'admin token must be in the logout purge list');
});

test('SOURCE CONTRACT: backend URL validation is shape based (no demo hostname literal)', () => {
  assert.ok(src.includes('const _niBackendConfigured = function (u)'), 'shared backend validator missing');
  const fn = src.slice(src.indexOf('const _niBackendConfigured = function (u)'), src.indexOf('const _niApiCandidates'));
  assert.ok(fn.includes('^https:\\/\\/'), 'only https origins are usable');
  assert.ok(fn.includes("h.indexOf('.') === -1"), 'host must be a real domain');
  assert.ok(!/example\.(com|org)/.test(fn), 'validator must not match a literal demo hostname');
  assert.strictEqual(src.split('_niBackendConfigured(_build)').length - 1, 1, '_build must use the shared validator');
  assert.ok(src.includes('const configured = _niBackendConfigured(b);'), 'auth errors must use the shared validator');
});

