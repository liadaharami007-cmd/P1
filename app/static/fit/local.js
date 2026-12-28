// MY FIT — מנוע מקומי: כל הנתונים נשמרים במכשיר (IndexedDB), בלי שרת.
// עונה באותה צורת JSON כמו ה-API של השרת (app/fit/*.py), כך שהממשק זהה בשני המצבים.
// מקורות ערכים אמיתיים בלבד: מזונות ששמרת → USDA FoodData Central → Open Food Facts (ברקוד). אין ערכים מומצאים.

// ================================================================ אחסון
const DBN = 'myfit', ST = 'kv';
let D = null, _idb = null;
const blank = () => ({ v: 1, seq: 1, profile: null, foods: [], meals: [], items: [], workouts: [], measures: [], activity: [], chat: [], settings: {} });
function idb() {
  if (_idb) return _idb;
  _idb = new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return _idb;
}
async function readAll() {
  try {
    const db = await idb();
    return await new Promise((res) => { const q = db.transaction(ST).objectStore(ST).get('db'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  } catch { try { return JSON.parse(localStorage.getItem('myfit.db') || 'null'); } catch { return null; } }
}
let _saving = Promise.resolve();
function save() {
  const snap = JSON.parse(JSON.stringify(D));
  _saving = _saving.then(async () => {
    try {
      const db = await idb();
      await new Promise((res, rej) => { const tx = db.transaction(ST, 'readwrite'); tx.objectStore(ST).put(snap, 'db'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    } catch { localStorage.setItem('myfit.db', JSON.stringify(snap)); }
  });
  return _saving;
}
const nid = () => D.seq++;
const now = () => Date.now() / 1000;
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const today = () => isoDay();
const hhmm = (t = new Date()) => `${pad(t.getHours())}:${pad(t.getMinutes())}`;
const addDays = (d, k) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + k); return isoDay(t); };
const r1 = (x) => Math.round((x || 0) * 10) / 10;
const clone = (x) => JSON.parse(JSON.stringify(x));
class HttpError extends Error { constructor(status, detail) { super(detail); this.status = status; this.detail = detail; } }

// ================================================================ פרופיל (זהה לשרת: app/fit/store.py)
const DEFAULT_PROFILE = {
  name: '', age: 18, sex: 'male', height_cm: 171,
  goals: ['ירידה הדרגתית באחוזי השומן', 'שמירה על מסת השריר', 'בניית שריר ושיפור כוח', 'שיפור הכושר והפעילות היומית', 'שגרה שאפשר להתמיד בה'],
  targets: { kcal_min: 2450, kcal_max: 2500, protein: 180, carbs: 260, fat: 80 },
  workouts_per_week: 4, measure_every_days: 42,
  source_priority: { workout: ['whoop', 'apple', 'manual'], steps: ['apple', 'whoop', 'manual'], active_kcal: ['apple', 'whoop', 'manual'], weight: ['manual', 'apple'] },
};
const INITIAL_MEASURE = { weight: 111.5, belly: 117, arm_r: 42, arm_l: 44, leg_r: 84, leg_l: 75 };
function profile() {
  if (!D.profile) {
    D.profile = clone(DEFAULT_PROFILE);
    D.measures.push({ id: nid(), day: today(), data: { ...INITIAL_MEASURE, note: 'מדידה התחלתית שמסרת — אפשר לתקן' }, created_at: now() });
  }
  const p = { ...clone(DEFAULT_PROFILE), ...D.profile };
  p.targets = { ...DEFAULT_PROFILE.targets, ...(D.profile.targets || {}) };
  return p;
}
function saveProfile(data) {
  const cur = profile();
  for (const k of ['name', 'age', 'sex', 'height_cm', 'goals', 'targets', 'workouts_per_week', 'measure_every_days', 'source_priority']) {
    if (data[k] == null) continue;
    if (k === 'targets') {
      const t = {};
      for (const m of ['kcal_min', 'kcal_max', 'protein', 'carbs', 'fat']) if (data.targets[m] != null && data.targets[m] !== '') t[m] = +data.targets[m];
      const merged = { ...cur.targets, ...t };
      if (merged.kcal_min > merged.kcal_max) throw new HttpError(422, 'יעד הקלוריות המינימלי גבוה מהמקסימלי');
      cur.targets = merged;
    } else cur[k] = data[k];
  }
  D.profile = cur;
  return cur;
}

// ================================================================ חישובים (זהה לשרת: app/fit/calc.py)
const MACROS = ['kcal', 'protein', 'carbs', 'fat'];
const scale = (per100, grams) => Object.fromEntries(MACROS.map((k) => [k, r1((per100[k] || 0) * grams / 100)]));
const bmrMifflin = (w, h, a, sex) => (w && h && a ? Math.round(10 * w + 6.25 * h - 5 * a + (sex === 'male' ? 5 : -161)) : null);
const pt = (s) => { if (!s) return null; const t = new Date(String(s).replace('Z', '')); return isNaN(t) ? null : t; };
function overlap(a, b) {
  const a0 = pt(a.start), a1 = pt(a.end), b0 = pt(b.start), b1 = pt(b.end);
  if (!(a0 && a1 && b0 && b1)) return 0;
  const inter = (Math.min(a1, b1) - Math.max(a0, b0)) / 1000;
  const shorter = Math.min((a1 - a0) / 1000, (b1 - b0) / 1000) || 1;
  return Math.max(0, inter / shorter);
}
// אימונים חופפים ממקורות שונים = אותו אימון. נבחר מקור אחד לפי עדיפות, והשאר מסומנים duplicate_of — כך לא סופרים פעמיים.
function dedupeWorkouts(items, priority) {
  const rank = Object.fromEntries(priority.map((s, i) => [s, i]));
  const out = items.map((x) => ({ ...x, duplicate_of: null })).sort((a, b) => (rank[a.source] ?? 99) - (rank[b.source] ?? 99));
  out.forEach((a, i) => {
    if (a.duplicate_of) return;
    for (const b of out.slice(i + 1)) {
      if (b.duplicate_of || b.source === a.source) continue;
      let same = overlap(a, b) >= 0.5;
      if (!(a.start && b.start)) same = true;
      else if (!same) { const ta = pt(a.start), tb = pt(b.start); same = !!(ta && tb && Math.abs(ta - tb) / 1000 <= 1200); }
      if (same) b.duplicate_of = `${a.source}:${a.ref}`;
    }
  });
  return out;
}
const strengthKcal = (w, min) => Math.round(4.0 * w * min / 60);
function dayEnergy({ prof, weight, intakeKcal, steps, activeKcal, workouts }) {
  const bmr = bmrMifflin(weight, prof.height_cm, prof.age, prof.sex || 'male');
  const notes = [];
  let eat = 0, eatKnown = true;
  for (const w of workouts.filter((x) => !x.duplicate_of)) {
    if (w.kcal != null) eat += w.kcal;
    else if (weight && w.minutes) { eat += strengthKcal(weight, w.minutes); w.kcal_estimated = true; } else eatKnown = false;
  }
  let neat = null, neatSrc = null;
  if (activeKcal != null) { neat = Math.max(0, activeKcal - eat); neatSrc = 'קלוריות פעילות מהשעון פחות האימונים'; }
  else if (steps != null && weight) { neat = Math.round(steps * 0.00045 * weight); neatSrc = `${Math.round(steps).toLocaleString('en')} צעדים × משקל (הערכה ±25%)`; }
  else notes.push('אין נתוני צעדים או פעילות — הפעילות היומיומית לא ידועה, ולכן ההוצאה הכוללת היא טווח רחב');
  const tef = intakeKcal ? Math.round(intakeKcal * 0.10) : 0;
  if (bmr == null) return { bmr: null, neat, eat: Math.round(eat), tef, tdee: null, range: null, confidence: 'אין', notes: ['חסר משקל, גובה או גיל לחישוב BMR'], balance: null, neat_source: neatSrc };
  let low, high, mid = null, conf;
  if (neat == null) { low = bmr * 1.1 + eat + tef; high = bmr * 1.45 + eat + tef; conf = 'נמוכה'; }
  else { mid = bmr + neat + eat + tef; const sp = activeKcal != null ? 0.10 : 0.15; low = mid * (1 - sp); high = mid * (1 + sp); conf = eatKnown ? 'בינונית' : 'נמוכה'; }
  return { bmr, neat: neat == null ? null : Math.round(neat), neat_source: neatSrc, eat: Math.round(eat), tef, tdee: mid == null ? null : Math.round(mid),
    range: [Math.round(low), Math.round(high)], confidence: conf, notes, balance: mid == null ? null : Math.round(intakeKcal - mid),
    balance_range: [Math.round(intakeKcal - high), Math.round(intakeKcal - low)] };
}
const e1rm = (w, r) => (w && r ? r1(w * (1 + r / 30)) : null);

// ================================================================ תזונה (זהה לשרת: app/fit/nutrition.py)
const FOODS = [
  [['אורז בסמטי', 'בסמטי'], 'rice white long-grain regular', true], [['אורז מלא'], 'rice brown long-grain', true], [['אורז'], 'rice white long-grain', true],
  [['חזה עוף', 'חזה של עוף', 'עוף'], 'chicken breast meat only', true], [['פרגית', 'ירך עוף'], 'chicken thigh meat only', true],
  [['חזה הודו', 'הודו'], 'turkey breast meat only', true], [['בשר טחון', 'בקר טחון'], 'beef ground 85% lean', true], [['סטייק', 'אנטריקוט'], 'beef rib eye steak', true],
  [['סלמון'], 'salmon atlantic', true], [['טונה'], 'tuna light canned in water drained', false], [['ביצים', 'ביצה'], 'egg whole', true],
  [['חלבון ביצה'], 'egg white raw', false], [['פסטה', 'ספגטי'], 'pasta', true], [['קוסקוס'], 'couscous', true], [['קינואה'], 'quinoa', true],
  [['שיבולת שועל', 'קוואקר'], 'oats regular and quick', true], [['תפוח אדמה', 'תפוחי אדמה'], 'potato flesh and skin', true], [['בטטה'], 'sweet potato', true],
  [['עדשים'], 'lentils', true], [['שעועית'], 'beans kidney', true], [['לחם מלא'], 'bread whole-wheat', false], [['לחם'], 'bread white', false],
  [['פיתה'], 'pita white', false], [["קוטג'", 'קוטג'], 'cottage cheese lowfat 2%', false], [['יוגורט יווני'], 'yogurt greek plain nonfat', false],
  [['יוגורט'], 'yogurt plain whole milk', false], [['חלב'], 'milk 3.25% whole', false], [['גבינה צהובה'], 'cheese gouda', false], [['גבינה לבנה'], 'cheese cream', false],
  [['טחינה'], 'tahini sesame butter', false], [['חומוס'], 'hummus commercial', false], [['שמן זית'], 'oil olive', false], [['חמאת בוטנים'], 'peanut butter smooth', false],
  [['שקדים'], 'almonds raw', false], [['אגוזי מלך'], 'walnuts english', false], [['אבוקדו'], 'avocado raw', false], [['בננה'], 'banana raw', false],
  [['תפוח'], 'apple raw with skin', false], [['תמרים'], 'dates medjool', false], [['עגבנייה', 'עגבניה'], 'tomato red raw', false],
  [['מלפפון'], 'cucumber with peel raw', false], [['ברוקולי'], 'broccoli', true],
];
const STATES = {
  cooked: ['מבושל', 'מבושלת', 'מבושלים', 'מבושלות', 'מבושלה', 'שלוק', 'שלוקה'],
  roasted: ['צלוי', 'צלויה', 'צלויים', 'על האש', 'בגריל', 'גריל', 'אפוי', 'אפויה', 'בתנור'],
  fried: ['מטוגן', 'מטוגנת', 'מטוגנים', 'בטיגון'],
  raw: ['יבש', 'יבשה', 'לא מבושל', 'לא מבושלת', 'נא', 'נאה', 'טרי'],
};
const STATE_EN = { cooked: 'cooked boiled', roasted: 'roasted', fried: 'fried', raw: 'raw dry' };
const STATE_HE = { cooked: 'מבושל', roasted: 'צלוי / אפוי', fried: 'מטוגן', raw: 'יבש / לא מבושל' };
const UNITS = { 'גרם': 1, 'גר': 1, "ג'": 1, 'ג': 1, g: 1, gr: 1, 'קילו': 1000, 'ק"ג': 1000, 'קג': 1000, 'מ"ל': 1, 'מל': 1 };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function stateOf(text) {
  const order = Object.entries(STATES).sort((a, b) => Math.max(...b[1].map((w) => w.length)) - Math.max(...a[1].map((w) => w.length)));
  for (const [st, words] of order) if ([...words].sort((a, b) => b.length - a.length).some((w) => text.includes(w))) return st;
  return null;
}
function foodOf(text) {
  let best = null;
  for (const [names, query, needs] of FOODS) for (const n of names) if (text.includes(n) && (!best || n.length > best[0].length)) best = [n, query, needs];
  return best || [null, null, false];
}
function parse(text) {
  const t = text.trim().replace(/^(אכלתי|שתיתי|היום|בבוקר|בצהריים|בערב)\s+/, '');
  const parts = t.split(/\s+ו-?(?=\d)|,|\+|\s+וגם\s+/).map((p) => p.trim().replace(/^[ ,.]+|[ ,.]+$/g, '')).filter(Boolean);
  const unitRe = Object.keys(UNITS).sort((a, b) => b.length - a.length).map(reEsc).join('|');
  return parts.map((p) => {
    const m = p.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${unitRe})?\\s*(.*)$`));
    let grams = null, rest = p; const ask = [];
    if (m) {
      const qty = parseFloat(m[1].replace(',', '.')); rest = m[3].trim();
      if (m[2]) grams = qty * UNITS[m[2]]; else ask.push(`כמה גרם זה ${qty} ${rest}? (אפשר לשקול או לבדוק על האריזה)`);
    } else ask.push('מה הכמות בגרמים?');
    rest = rest.replace(/^(של|גרם)\s+/, '');
    const [he, query, needs] = foodOf(rest);
    const state = stateOf(rest);
    if (needs && !state) ask.push(`ה${he || 'מזון'} מבושל, צלוי, מטוגן או יבש? הערכים שונים מאוד`);
    return { text: p, name: rest || p, match: he, query, grams, state, state_he: STATE_HE[state] || null, ask };
  });
}
function per100Usda(food) {
  let kcal = null, prot = null, carb = null, fat = null;
  const num = (n, ids, nums) => ((ids.includes(n.nutrientId) || nums.includes(String(n.nutrientNumber))) && n.value != null ? +n.value : null);
  for (const n of food.foodNutrients || []) {
    kcal ??= num(n, [1008, 2047, 2048], ['208', '957', '958']); prot ??= num(n, [1003], ['203']);
    carb ??= num(n, [1005], ['205']); fat ??= num(n, [1004], ['204']);
  }
  if (kcal == null || prot == null) return null;
  return { kcal: r1(kcal), protein: r1(prot), carbs: r1(carb || 0), fat: r1(fat || 0) };
}
const title = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
async function usdaSearch(query, state) {
  const q = `${query} ${STATE_EN[state] || ''}`.trim();
  const key = (D.settings.usda_key || '').trim() || 'DEMO_KEY'; // DEMO_KEY = מפתח ציבורי רשמי של api.data.gov (30 חיפושים בשעה)
  let r;
  try {
    r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=8&dataType=${encodeURIComponent('Foundation,SR Legacy')}`);
  } catch { return { ok: false, error: 'אין חיבור לאינטרנט, או שמאגר הערכים (USDA) לא זמין — אפשר להזין מהתווית', options: [] }; }
  if (r.status === 429) return { ok: false, error: 'הגעת למגבלת החיפושים של USDA לשעה. מפתח חינמי אישי (בהגדרות) מסיר את המגבלה', options: [] };
  if (r.status === 403) return { ok: false, error: 'מפתח ה-USDA שבהגדרות לא תקין — אפשר למחוק אותו ולחזור למפתח הציבורי', options: [] };
  if (!r.ok) return { ok: false, error: 'מאגר הערכים (USDA) לא זמין כרגע — אפשר להזין מהתווית', options: [] };
  const data = await r.json();
  const core = query.toLowerCase().replace(/,/g, ' ').split(/\s+/).filter((w) => w.length > 2).slice(0, 1);
  let opts = [];
  for (const f of data.foods || []) {
    const desc = (f.description || '').toLowerCase();
    if (core.length && !core.every((c) => desc.includes(c))) continue;
    const p = per100Usda(f);
    if (p) opts.push({ name: title(f.description || ''), per100: p, source: 'USDA FoodData Central', source_ref: `fdc:${f.fdcId}`, data_type: f.dataType });
  }
  if (!opts.length && state) return usdaSearch(query, null);
  if (state) {
    const words = { cooked: ['cooked', 'boiled'], roasted: ['roasted', 'grilled', 'baked'], fried: ['fried'], raw: ['raw', 'dry', 'uncooked'] }[state];
    opts = opts.map((o, i) => [words.some((w) => o.name.toLowerCase().includes(w)) ? 0 : 1, i, o]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  }
  return { ok: true, query: q, options: opts.slice(0, 5) };
}
function savedMatches(name, state) {
  return D.foods.slice().sort((a, b) => b.favorite - a.favorite || b.uses - a.uses)
    .filter((f) => (f.name.includes(name) || name.includes(f.name)) && !(state && f.state && f.state !== state))
    .slice(0, 3).map((f) => ({ name: f.name, per100: f.per100, source: f.source, source_ref: f.source_ref, saved_id: f.id, state: f.state }));
}
async function lookup(item) {
  const saved = savedMatches(item.match || item.name, item.state);
  const res = { options: [...saved], error: null };
  if (item.query) { const u = await usdaSearch(item.query, item.state); res.options.push(...u.options); if (!u.ok) res.error = u.error; }
  else if (!saved.length) res.error = 'המזון לא מוכר למילון — אפשר לחפש באנגלית או להזין ערכים מהתווית';
  return res;
}
async function barcode(code) {
  if (!/^\d{6,14}$/.test(code || '')) return { ok: false, error: 'ברקוד צריך להיות 6–14 ספרות' };
  let d;
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments`);
    if (!r.ok && r.status !== 404) throw new Error(String(r.status));
    d = await r.json();
  } catch { return { ok: false, error: 'מאגר הברקודים לא זמין כרגע — אפשר להזין מהתווית' }; }
  const p = d.product || {}, n = p.nutriments || {}, kcal = n['energy-kcal_100g'];
  if (d.status !== 1 || kcal == null) return { ok: false, error: 'המוצר לא נמצא במאגר או שאין לו ערכים ל-100 גרם — אפשר להזין מהתווית' };
  return { ok: true, option: { name: p.product_name || code, brand: p.brands, per100: { kcal: +kcal, protein: +(n.proteins_100g || 0), carbs: +(n.carbohydrates_100g || 0), fat: +(n.fat_100g || 0) },
    source: 'Open Food Facts (תווית יצרן)', source_ref: `off:${code}` } };
}
function remember(name, state, per100, source, sourceRef, brand) {
  const ex = D.foods.find((f) => f.name === name && (f.state || '') === (state || '') && (f.source_ref || '') === (sourceRef || ''));
  if (ex) ex.uses += 1;
  else D.foods.push({ id: nid(), name, brand: brand || null, state: state || null, per100, source, source_ref: sourceRef || null, uses: 1, favorite: 0, created_at: now() });
}
function validPer100(p) {
  const v = Object.fromEntries(MACROS.map((k) => [k, +(p?.[k] ?? NaN)]));
  if (MACROS.some((k) => !isFinite(v[k]) || v[k] < 0)) throw new HttpError(422, 'ערכים ל-100 גרם חסרים או לא תקינים');
  if (v.kcal > 950 || v.protein > 100 || v.carbs > 100 || v.fat > 100) throw new HttpError(422, 'הערכים ל-100 גרם לא הגיוניים — בדקו את התווית');
  return v;
}

// ================================================================ יומן (זהה לשרת: app/fit/service.py)
const SLOTS = { breakfast: 'בוקר', lunch: 'צהריים', dinner: 'ערב', snack: 'נשנוש' };
const slotFor = (t) => { const h = +(t || hhmm()).slice(0, 2); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 22 ? 'dinner' : 'snack'; };
function addMeal(items, day, time, slot, note) {
  if (!items?.length) throw new HttpError(422, 'אין פריטים בארוחה');
  for (const it of items) if (!it.per100 || it.grams == null || +it.grams <= 0) throw new HttpError(422, `חסרים ערכים או כמות ל-${it.name || 'פריט'}`);
  const valid = items.map((it) => validPer100(it.per100)); // בודקים הכל לפני ששומרים משהו
  day = day || today(); time = time || hhmm();
  const mid = nid();
  D.meals.push({ id: mid, day, time, slot: slot || slotFor(time), note: note || null, created_at: now() });
  for (const [k, it] of items.entries()) {
    const per100 = valid[k], v = scale(per100, +it.grams);
    D.items.push({ id: nid(), meal_id: mid, name: it.name, grams: +it.grams, state: it.state || null, ...v, per100, source: it.source || 'ידני', source_ref: it.source_ref || null });
    remember(it.name, it.state, per100, it.source || 'ידני', it.source_ref, it.brand);
  }
  return meal(mid);
}
function meal(mid) {
  const m = D.meals.find((x) => x.id === mid);
  if (!m) throw new HttpError(404, 'הארוחה לא נמצאה');
  const items = D.items.filter((i) => i.meal_id === mid).sort((a, b) => a.id - b.id).map(clone);
  return { ...clone(m), items, total: Object.fromEntries(MACROS.map((k) => [k, r1(items.reduce((s, i) => s + i[k], 0))])), slot_he: SLOTS[m.slot] || '' };
}
const mealsOf = (day) => D.meals.filter((m) => m.day === day).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.id - b.id).map((m) => meal(m.id));
function updateItem(id, grams, name) {
  const it = D.items.find((x) => x.id === id);
  if (!it) throw new HttpError(404, 'הפריט לא נמצא');
  const g = grams ? +grams : it.grams;
  Object.assign(it, { grams: g, name: name || it.name }, scale(it.per100, g));
}
function deleteItem(id) {
  const it = D.items.find((x) => x.id === id);
  if (!it) throw new HttpError(404, 'הפריט לא נמצא');
  D.items = D.items.filter((x) => x.id !== id);
  if (!D.items.some((x) => x.meal_id === it.meal_id)) D.meals = D.meals.filter((m) => m.id !== it.meal_id);
}
function deleteMeal(mid) { D.meals = D.meals.filter((m) => m.id !== mid); D.items = D.items.filter((i) => i.meal_id !== mid); }
function intake(day) {
  const ids = new Set(D.meals.filter((m) => m.day === day).map((m) => m.id));
  const its = D.items.filter((i) => ids.has(i.meal_id));
  return Object.fromEntries(MACROS.map((k) => [k, r1(its.reduce((s, i) => s + i[k], 0))]));
}

// אימונים
const minutesBetween = (a, b) => { const t0 = pt(a), t1 = pt(b); return t0 && t1 ? Math.max(0, (t1 - t0) / 60000) : null; };
const cleanSets = (sets) => (sets || []).filter((s) => (s.exercise || '').trim()).map((s, i) => ({
  exercise: s.exercise.trim(), idx: i, weight: s.weight === '' || s.weight == null ? null : +s.weight, reps: s.reps === '' || s.reps == null ? null : Math.round(+s.reps), rest_sec: s.rest_sec ?? null }));
function addWorkout(data) {
  if (!data.sets?.length && !data.title) throw new HttpError(422, 'אימון צריך שם או לפחות סט אחד');
  const w = { id: nid(), day: data.day || today(), start: data.start || null, end: data.end || null, title: data.title || 'אימון כוח', groups: data.groups || [],
    notes: data.notes || null, sets: cleanSets(data.sets), created_at: now() };
  D.workouts.push(w);
  return workout(w.id);
}
function updateWorkout(id, data) {
  const w = D.workouts.find((x) => x.id === id);
  if (!w) throw new HttpError(404, 'האימון לא נמצא');
  for (const k of ['day', 'start', 'end', 'title', 'groups', 'notes']) if (k in data && !(k === 'title' && !data.title) && !(k === 'day' && !data.day)) w[k] = data[k];
  if ('sets' in data) w.sets = cleanSets(data.sets);
  return workout(id);
}
function workout(id) {
  const w = D.workouts.find((x) => x.id === id);
  if (!w) throw new HttpError(404, 'האימון לא נמצא');
  const c = clone(w);
  c.minutes = minutesBetween(c.start, c.end);
  c.volume = Math.round(c.sets.reduce((s, x) => s + (x.weight || 0) * (x.reps || 0), 0));
  return c;
}
function workoutsOf(day = null, limit = 60) {
  const ws = day ? D.workouts.filter((w) => w.day === day).sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.id - b.id)
    : D.workouts.slice().sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id).slice(0, limit);
  return ws.map((w) => workout(w.id));
}
function exerciseProgress() {
  const by = {}, pr = {};
  for (const w of D.workouts) for (const s of w.sets) {
    const e = e1rm(s.weight, s.reps);
    if (e == null) continue;
    const b = (by[s.exercise] ||= {});
    b[w.day] = Math.max(b[w.day] || 0, e);
    const cur = pr[s.exercise];
    if (!cur || s.weight > cur.weight || (s.weight === cur.weight && s.reps > cur.reps)) pr[s.exercise] = { weight: s.weight, reps: s.reps, day: w.day };
  }
  return Object.entries(by).map(([ex, days]) => {
    const keys = Object.keys(days).sort(), seq = keys.map((k) => days[k]), last4 = seq.slice(-4);
    let trend = 'מעט נתונים';
    if (last4.length >= 2) { const ch = (last4.at(-1) - last4[0]) / last4[0]; trend = ch >= 0.025 ? 'משתפר' : last4.length >= 4 && ch <= 0 ? 'תקוע' : 'יציב'; }
    return { exercise: ex, sessions: seq.length, trend, series: keys.map((k) => ({ day: k, e1rm: days[k] })), pr: pr[ex] || null };
  }).sort((a, b) => b.sessions - a.sessions);
}
// הביצוע האחרון בכל תרגיל (לאימון חי: "בפעם הקודמת: 40×10, 40×9")
function lastPerformance(exclude) {
  const out = {};
  for (const w of D.workouts.slice().sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id)) {
    if (w.id === exclude) continue;
    const seen = {};
    for (const s of w.sets) (seen[s.exercise] ||= []).push({ weight: s.weight, reps: s.reps });
    for (const [ex, sets] of Object.entries(seen)) if (!out[ex]) out[ex] = { day: w.day, sets };
  }
  return out;
}

// מדידות
const MKEYS = ['weight', 'belly', 'waist', 'chest', 'arm_r', 'arm_l', 'leg_r', 'leg_l'];
function addMeasure(day, data) {
  const clean = Object.fromEntries(Object.entries(data).filter(([k, v]) => [...MKEYS, 'note', 'photo'].includes(k) && v != null && v !== '').map(([k, v]) => [k, MKEYS.includes(k) ? +v : v]));
  if (!MKEYS.some((k) => k in clean)) throw new HttpError(422, 'צריך לפחות מדידה אחת');
  if (clean.photo && clean.photo.length > 2_500_000) throw new HttpError(422, 'התמונה גדולה מדי (עד ~1.8MB)');
  const m = { id: nid(), day: day || today(), data: clean, created_at: now() };
  D.measures.push(m);
  return { id: m.id, day: m.day, ...clean };
}
const measures = (withPhotos = false) => D.measures.slice().sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id)
  .map((m) => ({ id: m.id, day: m.day, ...m.data, ...(m.data.photo && !withPhotos ? { photo: true } : {}) }));
function latestWeight(day = today()) {
  const m = measures().filter((x) => x.weight && x.day <= day);
  const a = D.activity.filter((x) => x.kind === 'weight' && x.day <= day).sort((p, q) => q.day.localeCompare(p.day))[0];
  const c = [...(m.length ? [[m.at(-1).day, +m.at(-1).weight, 'מדידה']] : []), ...(a ? [[a.day, a.value, 'Apple Health']] : [])];
  if (!c.length) return [null, null];
  const best = c.reduce((x, y) => (y[0] > x[0] ? y : x));
  return [best[1], `${best[2]} · ${best[0]}`];
}

// פעילות: ידני במכשיר (בלי שרת אין WHOOP / Apple אוטומטיים). מקור ידני הוא תמיד האחרון בעדיפות.
const AKINDS = { steps: 'צעדים', active_kcal: 'קלוריות פעילות', sleep: 'שעות שינה', recovery: 'התאוששות %', strain: 'Strain', resting_hr: 'דופק במנוחה', hrv: 'HRV', weight: 'משקל' };
const ALIMITS = { steps: [0, 100000], active_kcal: [0, 6000], sleep: [0, 16], recovery: [0, 100], strain: [0, 21], resting_hr: [25, 150], hrv: [5, 300], weight: [30, 300] };
function upsertActivity(source, kind, day, value, extId, start = null, end = null, meta = {}) {
  const ex = D.activity.find((a) => a.source === source && a.kind === kind && a.ext_id === extId);
  const row = { source, kind, day, start, end, value, meta, ext_id: extId, updated_at: now() };
  if (ex) Object.assign(ex, row); else D.activity.push({ id: nid(), ...row });
}
function addActivity(b) {
  if (!AKINDS[b.kind]) throw new HttpError(422, 'סוג נתון לא מוכר');
  const day = b.day || today();
  if (b.value === '' || b.value == null) { D.activity = D.activity.filter((a) => !(a.source === 'manual' && a.kind === b.kind && a.day === day)); return { ok: true, removed: true }; }
  const v = +b.value, [lo, hi] = ALIMITS[b.kind];
  if (!isFinite(v) || v < lo || v > hi) throw new HttpError(422, `${AKINDS[b.kind]}: ערך לא הגיוני (${lo}–${hi})`);
  upsertActivity('manual', b.kind, day, v, `${b.kind}:${day}`);
  return { ok: true };
}
function activity(day) {
  const pr = profile().source_priority || {};
  const acts = D.activity.filter((a) => a.day === day);
  const pick = (kind) => {
    const order = pr[kind] || ['whoop', 'apple', 'manual'];
    const c = acts.filter((a) => a.kind === kind).sort((a, b) => (order.indexOf(a.source) + 1 || 99) - (order.indexOf(b.source) + 1 || 99));
    return c[0] ? clone(c[0]) : null;
  };
  let ws = workoutsOf(day).map((w) => ({ source: 'manual', ref: w.id, title: w.title, start: w.start, end: w.end, minutes: w.minutes, kcal: null }));
  for (const a of acts.filter((x) => x.kind === 'workout')) ws.push({ source: a.source, ref: a.ext_id, title: a.meta?.title || 'אימון', start: a.start, end: a.end, minutes: minutesBetween(a.start, a.end), kcal: a.value, avg_hr: a.meta?.avg_hr });
  ws = dedupeWorkouts(ws, pr.workout || ['whoop', 'apple', 'manual']);
  const out = { steps: pick('steps'), active_kcal: pick('active_kcal'), workouts: ws };
  for (const k of ['resting_hr', 'sleep', 'recovery', 'strain', 'hrv']) out[k] = pick(k);
  return out;
}
function sentence(got, t, trained) {
  if (!got.kcal) return 'עוד לא נרשמו ארוחות היום.' + (trained ? ' יש אימון היום.' : '');
  const parts = [`אכלת ${Math.round(got.kcal)} מתוך ${t.kcal_min}–${t.kcal_max} קק"ל`];
  const pl = Math.round(t.protein - got.protein);
  parts.push(pl > 0 ? `חסרים ${pl} ג' חלבון` : 'יעד החלבון הושג');
  if (trained) parts.push('ביצעת אימון');
  return parts.join(' · ') + '.';
}
function daySummary(day = today()) {
  const p = profile(), t = p.targets, got = intake(day);
  const [w, wSrc] = latestWeight(day);
  const act = activity(day);
  const energy = dayEnergy({ prof: p, weight: w, intakeKcal: got.kcal, steps: act.steps?.value ?? null, activeKcal: act.active_kcal?.value ?? null, workouts: act.workouts });
  const trained = act.workouts.some((x) => !x.duplicate_of);
  return { day, profile: { name: p.name, goals: p.goals }, targets: t, intake: got,
    remaining: { kcal_min: Math.round(t.kcal_min - got.kcal), kcal_max: Math.round(t.kcal_max - got.kcal), protein: r1(t.protein - got.protein), carbs: r1(t.carbs - got.carbs), fat: r1(t.fat - got.fat) },
    target_kcal: Math.round((t.kcal_min + t.kcal_max) / 2), weight: w, weight_source: wSrc, energy, activity: act, trained, meals: mealsOf(day), summary: sentence(got, t, trained) };
}
function weekSummary(end = today()) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
  const per = days.map((d) => ({ day: d, ...intake(d) })), logged = per.filter((x) => x.kcal);
  const nW = D.workouts.filter((w) => w.day >= days[0] && w.day <= days[6]).length;
  const steps = days.map((d) => activity(d).steps).filter(Boolean);
  const ms = measures().filter((m) => m.weight);
  const prog = exerciseProgress().filter((x) => x.trend === 'משתפר');
  const avg = Object.fromEntries(MACROS.map((k) => [k, logged.length ? r1(logged.reduce((s, x) => s + x[k], 0) / logged.length) : null]));
  const p = profile(), t = p.targets, points = [];
  if (logged.length && avg.protein != null && avg.protein < t.protein * 0.85) points.push(`ממוצע החלבון ${Math.round(avg.protein)} ג' — כדאי להוסיף מקור חלבון לארוחה אחת ביום`);
  if (nW > 0 && nW < (p.workouts_per_week || 4)) points.push(`${nW} אימונים השבוע — טוב; אם מתאים, עוד אימון אחד יקרב ליעד השבועי`);
  return { from: days[0], to: days[6], days: per, logged_days: logged.length, avg, workouts: nW,
    avg_steps: steps.length ? Math.round(steps.reduce((s, x) => s + x.value, 0) / steps.length) : null,
    weight_trend: ms.slice(-6).map((m) => ({ day: m.day, weight: m.weight })), improving: prog.slice(0, 5).map((x) => x.exercise), points };
}
function periodSummary() {
  const ms = measures(), first = ms[0] || null, last = ms.at(-1) || null, diff = {};
  if (first && last && first !== last) for (const k of MKEYS) if (first[k] != null && last[k] != null) diff[k] = r1(last[k] - first[k]);
  const byMon = {};
  for (const m of D.meals) { const its = D.items.filter((i) => i.meal_id === m.id); const b = (byMon[m.day.slice(0, 7)] ||= { kcal: 0, protein: 0, days: new Set() }); b.days.add(m.day); its.forEach((i) => { b.kcal += i.kcal; b.protein += i.protein; }); }
  const months = Object.keys(byMon).sort().map((mon) => ({ mon, kcal: Math.round(byMon[mon].kcal / byMon[mon].days.size), protein: Math.round(byMon[mon].protein / byMon[mon].days.size), days: byMon[mon].days.size }));
  const wk = {}; D.workouts.forEach((w) => { wk[w.day.slice(0, 7)] = (wk[w.day.slice(0, 7)] || 0) + 1; });
  return { first, last, diff, nutrition_by_month: months, workouts_by_month: Object.keys(wk).sort().map((mon) => ({ mon, n: wk[mon] })), exercises: exerciseProgress().slice(0, 8) };
}
// סדרת נתונים לגרף — רק ימים שיש בהם נתון אמיתי
function series(kind, days) {
  const from = addDays(today(), -(Math.max(1, Math.min(400, days || 30)) - 1));
  const out = [];
  if (kind === 'weight') {
    const pts = {};
    for (const m of measures()) if (m.weight && m.day >= from) pts[m.day] = { v: +m.weight, src: 'מדידה' };
    for (const a of D.activity) if (a.kind === 'weight' && a.day >= from && !pts[a.day]) pts[a.day] = { v: a.value, src: a.source };
    return Object.keys(pts).sort().map((d) => ({ d, v: pts[d].v }));
  }
  if (['kcal', 'protein', 'carbs', 'fat'].includes(kind)) {
    const ds = [...new Set(D.meals.filter((m) => m.day >= from).map((m) => m.day))].sort();
    return ds.map((d) => ({ d, v: intake(d)[kind] })).filter((x) => x.v > 0);
  }
  if (kind === 'volume') {
    const by = {}; workoutsOf(null, 100000).filter((w) => w.day >= from).forEach((w) => { by[w.day] = (by[w.day] || 0) + w.volume; });
    return Object.keys(by).sort().map((d) => ({ d, v: by[d] }));
  }
  if (kind === 'tdee') {
    const ds = new Set(D.activity.filter((a) => a.day >= from).map((a) => a.day));
    D.meals.filter((m) => m.day >= from).forEach((m) => ds.add(m.day));
    return [...ds].sort().map((d) => ({ d, v: daySummary(d).energy.tdee })).filter((x) => x.v);
  }
  const ds = [...new Set(D.activity.filter((a) => a.kind === kind && a.day >= from).map((a) => a.day))].sort();
  for (const d of ds) { const a = activity(d)[kind]; if (a && a.value != null) out.push({ d, v: a.value, src: a.source }); }
  return out;
}
function historyOf(day) {
  return { day, meals: mealsOf(day), workouts: workoutsOf(day), activity: D.activity.filter((a) => a.day === day).map((a) => ({ ...clone(a), meta_json: JSON.stringify(a.meta || {}) })),
    measures: measures().filter((m) => m.day === day), intake: intake(day) };
}
function exportAll() {
  return { app: 'MY FIT', format: 1, exported_at: new Date().toISOString().slice(0, 19), profile: profile(), meals: D.meals.map((m) => meal(m.id)),
    workouts: workoutsOf(null, 100000), measures: measures(true), activity: clone(D.activity), foods: clone(D.foods), coach: clone(D.chat) };
}
// שחזור מגיבוי: מחליף את כל הנתונים במכשיר (אחרי אישור בממשק)
function importAll(b) {
  if (!b || b.app !== 'MY FIT') throw new HttpError(422, 'הקובץ לא נראה כמו גיבוי של MY FIT');
  const keep = D.settings;
  D = blank(); D.settings = keep; D.profile = b.profile || null;
  for (const f of b.foods || []) D.foods.push({ ...f, id: nid(), per100: f.per100 || JSON.parse(f.per100_json || '{}') });
  for (const m of b.meals || []) {
    const mid = nid();
    D.meals.push({ id: mid, day: m.day, time: m.time, slot: m.slot, note: m.note, created_at: m.created_at || now() });
    for (const i of m.items || []) D.items.push({ ...i, id: nid(), meal_id: mid, per100: i.per100 || JSON.parse(i.per100_json || '{}') });
  }
  for (const w of b.workouts || []) D.workouts.push({ id: nid(), day: w.day, start: w.start, end: w.end, title: w.title, groups: w.groups || [], notes: w.notes, sets: cleanSets(w.sets), created_at: w.created_at || now() });
  for (const m of b.measures || []) { const { id, day, ...data } = m; D.measures.push({ id: nid(), day, data, created_at: now() }); }
  for (const a of b.activity || []) D.activity.push({ ...a, id: nid(), meta: a.meta || (a.meta_json ? JSON.parse(a.meta_json) : {}) });
  for (const c of b.coach || []) D.chat.push({ ...c, id: nid() });
  profile();
  return { ok: true, meals: D.meals.length, workouts: D.workouts.length, measures: D.measures.length };
}

// ================================================================ AI Coach (זהה לשרת: app/fit/coach.py + שאלות חדשות)
const SYSTEM = 'אתה AI Coach אישי באפליקציית MY FIT. דבר עברית פשוטה, חמה, מקצועית ולא שיפוטית. קצר וברור. ' +
  'השתמש רק בנתונים שב-CONTEXT. אסור להמציא קלוריות, ערכים תזונתיים, צעדים, שינה או התאוששות. ' +
  'אם חסר נתון — אמור שחסר ושאל שאלה קצרה אחת. הוצאה קלורית היא הערכה: אמור זאת וציין טווח. ' +
  'אל תשנה יעדים ואל תציע להוסיף קלוריות אכילה בגלל אימון. בלי לחץ ובלי ביקורת על חריגה; הסתכל על התמונה הכוללת. ' +
  'כשמדברים על אימון היום — התחשב בהתאוששות, בשינה ובאימונים האחרונים, והבהר שזו הכוונה ולא אבחון רפואי. אל תיתן אבחנה רפואית.';
const fmt = (x) => (x == null ? '—' : Math.round(x).toLocaleString('en'));
const srcHe = (s) => ({ whoop: 'WHOOP', apple: 'Apple Health', manual: 'הזנה ידנית' }[s] || s);
function trainAdvice(d) {
  const act = d.activity, rec = act.recovery, sl = act.sleep;
  const recent = D.workouts.filter((w) => w.day >= addDays(d.day, -2) && w.day < d.day);
  const used = [];
  let advice;
  if (rec) {
    used.push(`התאוששות (${srcHe(rec.source)})`);
    advice = rec.value >= 67 ? `ההתאוששות ${Math.round(rec.value)}% — יום טוב לאימון מלא.` : rec.value >= 34 ? `ההתאוששות ${Math.round(rec.value)}% — אפשר להתאמן, עדיף בעצימות בינונית ובלי לרדוף אחרי שיאים.` : `ההתאוששות ${Math.round(rec.value)}% — נמוכה. כדאי לשקול אימון קל (הליכה, מוביליטי) או מנוחה.`;
  } else advice = 'אין לי נתון התאוששות להיום (אפשר להזין אותו במסך "גוף").';
  if (sl) { used.push(`שינה (${srcHe(sl.source)})`); if (sl.value < 6) advice += ` ישנת ${r1(sl.value)} שעות — שינה קצרה; אם מתאמנים, כדאי להוריד קצת עומס.`; }
  if (recent.length) { used.push('אימונים אחרונים'); advice += ` התאמנת ${recent.length === 1 ? 'פעם אחת' : recent.length + ' פעמים'} ביומיים האחרונים${recent.flatMap((w) => w.groups).length ? ' (' + [...new Set(recent.flatMap((w) => w.groups))].join(', ') + ')' : ''} — כדאי לבחור קבוצות שרירים אחרות.`; }
  const wk = D.workouts.filter((w) => w.day >= addDays(d.day, -6)).length;
  advice += ` השבוע: ${wk} מתוך ${profile().workouts_per_week} אימונים.`;
  return { answer: advice + ' (הכוונה כללית, לא אבחון רפואי.)', used: [...used, 'יעד אימונים שבועי'] };
}
function rulesAnswer(q) {
  const d = daySummary(), got = d.intake, rem = d.remaining, t = d.targets, e = d.energy, act = d.activity;
  const s = q.replace(/\?/g, '').trim(), has = (...w) => w.some((x) => s.includes(x));
  if (has('איך אני היום', 'מה המצב', 'סיכום היום', 'איך היום')) {
    const parts = [got.kcal ? `אכלת ${fmt(got.kcal)} מתוך ${t.kcal_min}–${t.kcal_max} קק"ל` : 'עוד לא רשמת ארוחות היום'];
    parts.push(rem.protein > 0 ? `חסרים ${Math.round(rem.protein)} ג' חלבון` : 'יעד החלבון הושג 👏');
    if (act.recovery) parts.push(`התאוששות ${Math.round(act.recovery.value)}%`);
    if (act.sleep) parts.push(`שינה ${r1(act.sleep.value)} שעות`);
    if (act.steps) parts.push(`${fmt(act.steps.value)} צעדים`);
    parts.push(d.trained ? 'אימון בוצע' : 'עוד לא התאמנת היום');
    if (e.tdee) parts.push(`${e.balance < 0 ? 'גירעון' : 'עודף'} משוער של כ-${fmt(Math.abs(e.balance))} קק"ל`);
    return { answer: parts.join(' · ') + '.', used: ['יומן היום', 'פעילות והתאוששות', 'הערכת הוצאה'] };
  }
  if (has('כדאי להתאמן', 'להתאמן היום', 'מתאים להתאמן', 'לנוח היום')) return trainAdvice(d);
  if (has('חלבון חסר', 'כמה חלבון', 'חלבון נשאר')) return { answer: `היום אכלת ${Math.round(got.protein)} ג' חלבון מתוך ${t.protein}. ` + (rem.protein > 0 ? `חסרים עוד ${Math.round(rem.protein)} ג'.` : 'הגעת ליעד 👏'), used: ['יומן הארוחות של היום', 'יעד החלבון'] };
  if (has('מה כדאי לי לאכול', 'מה לאכול', 'מה אכול')) {
    if (rem.kcal_max <= 0) return { answer: 'הגעת ליעד הקלוריות של היום. אם אתה רעב — משהו קל ועשיר בחלבון או ירקות יסתדר טוב.', used: ['יומן היום'] };
    const rich = D.foods.slice().sort((a, b) => b.uses - a.uses).slice(0, 30).filter((f) => f.per100.protein / Math.max(f.per100.kcal, 1) >= 0.10).sort((a, b) => b.per100.protein / Math.max(b.per100.kcal, 1) - a.per100.protein / Math.max(a.per100.kcal, 1));
    let tip = '';
    if (rem.protein > 25 && rich.length) { const f = rich[0], g = Math.min(250, Math.round(rem.protein / Math.max(f.per100.protein, 1) * 10) * 10); tip = ` למשל ${g} ג' ${f.name} — כ-${Math.round(f.per100.protein * g / 100)} ג' חלבון ו-${Math.round(f.per100.kcal * g / 100)} קק"ל (לפי הערכים ששמרת).`; }
    return { answer: `נשארו לך כ-${fmt(rem.kcal_min)}–${fmt(rem.kcal_max)} קק"ל ו-${Math.max(0, Math.round(rem.protein))} ג' חלבון.` + (tip || ' כדאי לבחור ארוחה עם מקור חלבון.'), used: ['יומן היום', 'המזונות שאתה אוכל בדרך כלל'] };
  }
  if (has('קלוריות אכלתי', 'כמה אכלתי', 'אכלתי מספיק', 'כמה קלוריות') && !has('הוצאתי', 'שרפתי', 'שורף')) {
    const ok = got.kcal >= t.kcal_min && got.kcal <= t.kcal_max ? 'בטווח היעד' : got.kcal < t.kcal_min ? 'מתחת ליעד' : 'מעל היעד';
    return { answer: `היום אכלת ${fmt(got.kcal)} קק"ל (${ok}: ${t.kcal_min}–${t.kcal_max}). חלבון ${Math.round(got.protein)}/${t.protein} ג', פחמימות ${Math.round(got.carbs)}/${t.carbs}, שומן ${Math.round(got.fat)}/${t.fat}.`, used: ['יומן הארוחות של היום'] };
  }
  if (has('במנוחה', 'bmr', 'BMR', 'חילוף חומרים')) return { answer: `לפי הנוסחה (Mifflin-St Jeor) ומשקל ${d.weight} ק"ג, הגוף שלך שורף במנוחה כ-${fmt(e.bmr)} קק"ל ביום. זו הערכה, לא מדידה.`, used: ['פרופיל', `משקל (${d.weight_source})`] };
  if (has('שרפתי באימון', 'באימון')) {
    const ws = act.workouts.filter((w) => !w.duplicate_of);
    if (!ws.length) return { answer: 'לא נרשם אימון היום.', used: ['אימונים'] };
    return { answer: ws.map((w) => `${w.title}: ${w.kcal != null ? 'כ-' + fmt(w.kcal) + ' קק"ל' : 'אין נתון שריפה'} (${w.source === 'whoop' ? 'WHOOP' : w.source === 'apple' ? 'Apple' : 'הערכה לפי משך'})`).join(' · '), used: ['אימונים (בלי כפילויות בין מקורות)'] };
  }
  if (has('הוצאתי', 'שרפתי', 'שורף', 'גירעון', 'גרעון')) {
    if (e.tdee == null) return { answer: (e.range ? `אין מספיק נתוני פעילות להיום, אז ההוצאה המשוערת רחבה: כ-${fmt(e.range[0])}–${fmt(e.range[1])} קק"ל. ` : '') + 'הזנת צעדים (במסך "גוף") תחדד את ההערכה.', used: ['BMR', 'אימונים'], question: 'כמה צעדים עשית היום בערך?' };
    return { answer: `הוצאה משוערת היום: כ-${fmt(e.tdee)} קק"ל (טווח ${fmt(e.range[0])}–${fmt(e.range[1])}, ביטחון ${e.confidence}). אכלת ${fmt(got.kcal)} — ${e.balance < 0 ? 'גירעון משוער' : 'עודף משוער'} של כ-${fmt(Math.abs(e.balance))} קק"ל.`, used: ['BMR', 'פעילות יומית', 'אימונים', 'עיכול (10% מהאכילה)'] };
  }
  if (has('צעדים')) { const st = act.steps; return st ? { answer: `היום: ${fmt(st.value)} צעדים (מקור: ${srcHe(st.source)}).`, used: [srcHe(st.source)] } : { answer: 'אין עדיין נתון צעדים להיום. אפשר להזין במסך "גוף".', used: [] }; }
  if (has('התאוששות', 'recovery', 'ישנתי', 'שינה')) {
    const rec = act.recovery, sl = act.sleep;
    if (!rec && !sl) return { answer: 'אין לי נתוני שינה או התאוששות להיום. אפשר להזין אותם במסך "גוף" (מ-WHOOP או מהשעון).', used: [] };
    const avg = (k) => { const v = series(k, 8).filter((x) => x.d < d.day).map((x) => x.v); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const parts = [];
    if (rec) { const a = avg('recovery'); parts.push(`התאוששות ${Math.round(rec.value)}%${a != null ? ` (ממוצע השבוע ${Math.round(a)}%)` : ''}`); }
    if (sl) { const a = avg('sleep'); parts.push(`שינה ${r1(sl.value)} שעות${a != null ? ` (ממוצע ${r1(a)})` : ''}`); }
    return { answer: parts.join(' · ') + '.', used: [...new Set([rec, sl].filter(Boolean).map((x) => srcHe(x.source)))] };
  }
  if (has('השבוע') && has('התקדמתי', 'התקדמות', 'איך היה')) {
    const wk = weekSummary();
    const parts = [`השבוע ${wk.workouts} אימונים`];
    if (wk.avg.kcal != null) parts.push(`ממוצע ${fmt(wk.avg.kcal)} קק"ל ו-${Math.round(wk.avg.protein)} ג' חלבון ביום (${wk.logged_days} ימים מתועדים)`);
    if (wk.improving.length) parts.push(`משתפר ב: ${wk.improving.slice(0, 3).join(', ')}`);
    if (wk.weight_trend.length >= 2) parts.push(`משקל: ${wk.weight_trend[0].weight} → ${wk.weight_trend.at(-1).weight} ק"ג`);
    return { answer: parts.join(' · ') + '.' + (wk.points.length ? ' ' + wk.points[0] + '.' : ''), used: ['יומן השבוע', 'אימונים', 'מדידות'] };
  }
  if (has('התקדמתי', 'מתחזק', 'התקדמות', 'חודש הקודם')) {
    const ex = exerciseProgress();
    if (!ex.length) return { answer: 'עוד אין מספיק אימונים מתועדים כדי לראות התקדמות. אחרי 2–3 אימונים באותם תרגילים אראה לך מגמה.', used: ['אימונים'] };
    const up = ex.filter((x) => x.trend === 'משתפר').map((x) => x.exercise), flat = ex.filter((x) => x.trend === 'תקוע').map((x) => x.exercise);
    return { answer: (up.length ? `משתפר ב: ${up.slice(0, 4).join(', ')}. ` : '') + (flat.length ? `יציב/תקוע ב: ${flat.slice(0, 3).join(', ')} — זה טבעי, אפשר לשנות טווח חזרות או להוסיף סט. ` : '') + 'ההשוואה לפי הכוח המשוער לחזרה אחת, על פני כמה אימונים — לא אימון בודד.', used: ['היסטוריית סטים'] };
  }
  return { answer: '', used: [], intent: 'unknown' };
}
function coachContext() {
  const d = daySummary();
  return { profile: profile(), today: { day: d.day, intake: d.intake, remaining: d.remaining, targets: d.targets, weight: d.weight, energy: d.energy, trained: d.trained },
    today_meals: d.meals.map((m) => ({ time: m.time, items: m.items.map((i) => [i.name, i.grams, i.kcal, i.protein]) })),
    today_activity: Object.fromEntries(Object.entries(d.activity).filter(([k]) => k !== 'workouts').map(([k, v]) => [k, v ? { value: v.value, source: v.source } : null])),
    recovery_7d: series('recovery', 7), sleep_7d: series('sleep', 7), yesterday_intake: intake(addDays(today(), -1)), week: weekSummary(),
    exercises: exerciseProgress().slice(0, 10), measures: measures().slice(-4), recent_workouts: workoutsOf(null, 6).map((w) => ({ day: w.day, title: w.title, groups: w.groups, sets: w.sets.slice(0, 12) })),
    frequent_foods: D.foods.slice().sort((a, b) => b.uses - a.uses).slice(0, 12).map((f) => ({ name: f.name, per100: f.per100 })) };
}
async function gemini(key, payload) {
  const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 1500,
      responseSchema: { type: 'OBJECT', properties: { answer: { type: 'STRING' }, used: { type: 'ARRAY', items: { type: 'STRING' } }, question: { type: 'STRING' } }, required: ['answer', 'used'] } } };
  let last = 'busy';
  for (const m of ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']) {
    const b = m.startsWith('gemini-2.5') ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } } } : body;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    if (r.status === 429 || r.status === 503 || r.status === 404) { last = String(r.status); continue; }
    if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? 'key' : String(r.status));
    const j = await r.json();
    return { data: JSON.parse((j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('') || '{}'), model: m };
  }
  throw new Error(last);
}
async function ask(q) {
  D.chat.push({ id: nid(), role: 'user', text: q.slice(0, 2000), created_at: now() });
  let base = rulesAnswer(q), engine = 'rules';
  const key = (D.settings.gemini_key || '').trim();
  if (key) {
    try {
      const hist = D.chat.slice(-10).map((c) => ({ role: c.role, text: c.text }));
      const { data, model } = await gemini(key, { question: q, CONTEXT: coachContext(), conversation: hist, rules_engine_answer: base.answer });
      if (data?.answer) { base = { answer: data.answer, used: data.used || [], question: data.question }; engine = `gemini · ${model}`; }
    } catch (e) {
      base.engine_error = e.message === 'key' ? 'מפתח Gemini לא תקין — אפשר לבדוק אותו בהגדרות. הוצגה תשובה ממנוע הכללים' : 'Gemini לא זמין כרגע (עומס או אין רשת) — הוצגה תשובה ממנוע הכללים';
    }
  }
  if (!base.answer) base.answer = 'אני יודע לענות כרגע על: איך אני היום, כמה אכלתי, כמה חלבון חסר, מה לאכול עכשיו, האם להתאמן היום, כמה הוצאתי, BMR, צעדים, שינה והתאוששות, והתקדמות. עם מפתח Gemini (חינמי, בהגדרות) אפשר לשאול כל שאלה.';
  base.engine = engine;
  D.chat.push({ id: nid(), role: 'coach', text: base.answer, meta: { used: base.used, engine }, created_at: now() });
  return base;
}

// ================================================================ ניתוב בקשות (אותם נתיבים כמו בשרת)
function aiStatus() { return D.settings.gemini_key ? { status: 'connected', engine: 'gemini', label: 'Gemini (המפתח שלך, שמור במכשיר)' } : { status: 'not_configured', engine: 'rules', label: 'מנוע כללים — עונה על השאלות הנפוצות. מפתח Gemini חינמי בהגדרות יאפשר כל שאלה' }; }
const SOURCES = () => ({ local: true,
  whoop: { status: 'needs_server', label: 'דורש שרת — WHOOP מחזיר נתונים רק לכתובת שרת קבועה. בינתיים אפשר להזין התאוששות, שינה ו-Strain ידנית' },
  apple: { status: 'needs_server', records: 0, last: null, label: 'סנכרון אוטומטי דורש שרת. בינתיים אפשר להזין צעדים, קלוריות פעילות ומשקל ידנית',
    healthkit_direct: 'לא אפשרי באפליקציית ווב — Apple מתירה HealthKit רק לאפליקציה מקורית (דורש חשבון מפתח Apple, $99 לשנה)' } });

export async function init() {
  if (D) return;
  D = (await readAll()) || blank();
  D = { ...blank(), ...D };
  profile();
  await save();
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch { /* */ }
}
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export async function handle(url, { method = 'GET', body } = {}) {
  await init();
  const u = new URL(url, 'https://local'), p = u.pathname.replace(/^\/api\/fit\/?/, ''), q = u.searchParams;
  const seg = p.split('/'), id = +seg[1];
  const R = async () => {
    switch (`${method} ${seg.map((x, i) => (i > 0 && /^\d+$/.test(x) ? ':id' : x)).join('/')}`) {
      case 'GET me': return { user: { name: profile().name, email: null }, profile: profile(), sources: SOURCES(), ai: aiStatus(), local: true, settings: { usda_key: !!D.settings.usda_key, gemini_key: !!D.settings.gemini_key } };
      case 'PUT profile': return saveProfile(body || {});
      case 'PUT settings': {
        for (const k of ['usda_key', 'gemini_key']) if (k in (body || {})) { const v = String(body[k] || '').trim(); if (v) D.settings[k] = v; else delete D.settings[k]; }
        return { ok: true, usda_key: !!D.settings.usda_key, gemini_key: !!D.settings.gemini_key };
      }
      case 'GET day': return daySummary(q.get('day') || today());
      case 'GET week': return weekSummary();
      case 'GET period': return periodSummary();
      case 'GET history': return historyOf(q.get('day') || today());
      case 'GET days': return { days: [...new Set([...D.meals, ...D.workouts, ...D.measures, ...D.activity].map((x) => x.day))].sort().reverse().slice(0, 400) };
      case 'GET series': return { kind: q.get('kind'), points: series(q.get('kind'), +q.get('days') || 30) };
      case 'POST activity': return addActivity(body || {});
      case 'POST parse': {
        const items = parse(String(body?.text || '').slice(0, 500));
        for (const it of items) { const res = await lookup(it); it.options = res.options; it.error = res.error; }
        return { items };
      }
      case 'GET foods/search': {
        const qq = q.get('q') || '', [, query] = foodOf(qq);
        const res = await usdaSearch(query || qq, stateOf(qq));
        return { options: [...savedMatches(qq, null), ...res.options], error: res.ok ? null : res.error };
      }
      case 'GET foods/barcode/:id': return barcode(seg[2]);
      case 'GET foods': return { foods: D.foods.slice().sort((a, b) => b.favorite - a.favorite || b.uses - a.uses || a.name.localeCompare(b.name)).map(clone) };
      case 'POST foods': remember(body.name, body.state, validPer100(body.per100), 'ידני (תווית)', null, body.brand); return { ok: true };
      case 'POST foods/:id/favorite': { const f = D.foods.find((x) => x.id === id); if (!f) throw new HttpError(404, 'המזון לא נמצא'); f.favorite = 1 - f.favorite; return { ok: true }; }
      case 'DELETE foods/:id': D.foods = D.foods.filter((x) => x.id !== id); return { ok: true };
      case 'POST meals': return addMeal(body.items, body.day, body.time, body.slot, body.note);
      case 'PATCH items/:id': updateItem(id, body.grams, body.name); return { ok: true };
      case 'DELETE items/:id': deleteItem(id); return { ok: true };
      case 'DELETE meals/:id': deleteMeal(id); return { ok: true };
      case 'GET workouts': return { workouts: workoutsOf(null, 60), exercises: [...new Set(D.workouts.flatMap((w) => w.sets.map((s) => s.exercise)))].sort(), last: lastPerformance(+q.get('exclude') || null) };
      case 'POST workouts': return addWorkout(body || {});
      case 'PUT workouts/:id': return updateWorkout(id, body || {});
      case 'DELETE workouts/:id': D.workouts = D.workouts.filter((w) => w.id !== id); return { ok: true };
      case 'GET progress': return { exercises: exerciseProgress() };
      case 'GET measures': { const ms = measures(); return { measures: ms, next_due: ms.length ? addDays(ms.at(-1).day, profile().measure_every_days || 42) : null }; }
      case 'POST measures': { const { day, ...rest } = body || {}; return addMeasure(day, rest); }
      case 'PUT measures/:id': { const m = D.measures.find((x) => x.id === id); if (!m) throw new HttpError(404, 'המדידה לא נמצאה'); const { day, id: _i, ...rest } = body || {}; Object.assign(m.data, rest); if (day) m.day = day; return { ok: true }; }
      case 'DELETE measures/:id': D.measures = D.measures.filter((x) => x.id !== id); return { ok: true };
      case 'GET measures/:id/photo': { const m = D.measures.find((x) => x.id === id); if (!m?.data.photo) throw new HttpError(404, 'אין תמונה'); return { photo: m.data.photo }; }
      case 'POST coach': return ask(String(body?.q || '').slice(0, 2000));
      case 'GET coach': return { messages: D.chat.slice(-60).map((c) => ({ role: c.role, text: c.text, meta: c.meta || {}, created_at: c.created_at })), ai: aiStatus() };
      case 'GET sources': return { ...SOURCES(), ingest_url: null };
      case 'GET export.json': return exportAll();
      case 'POST import': return importAll(body);
      default: throw new HttpError(404, 'הפעולה לא קיימת במצב מקומי');
    }
  };
  const before = WRITES.has(method) ? JSON.stringify(D) : null; // נקודת חזרה: פעולה שנכשלה לא משאירה נתונים חלקיים
  try {
    const out = await R();
    if (before) await save();
    return clone(out);
  } catch (e) {
    if (before) D = JSON.parse(before);
    throw e;
  }
}
export const _test = { parse, scale, dayEnergy, dedupeWorkouts, e1rm, get D() { return D; }, reset: () => { D = blank(); profile(); } };
