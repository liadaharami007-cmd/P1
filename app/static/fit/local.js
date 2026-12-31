// MY FIT — מנוע הנתונים של האפליקציה. רץ בדפדפן, בלי שרת.
// שמירה: בתוך Claude — בענן הפרטי של המשתמש (cloud.js) + עותק במכשיר. מחוץ ל-Claude — במכשיר (IndexedDB).
// ערכים תזונתיים: מזונות ששמרת → טבלת USDA מובנית (foods-db.js, עם מזהה fdc לכל שורה) → חיפוש USDA ברשת אם זמין → הזנה מהתווית. אין ערכים מומצאים.
import { FOODDB } from './foods-db.js';
import * as cloud from './cloud.js';

// ================================================================ אחסון
const DBN = 'myfit', ST = 'kv';
let D = null, _idb = null, CLOUD = false, cloudNote = null;
const blank = () => ({ v: 2, seq: 1, profile: null, foods: [], meals: [], items: [], workouts: [], measures: [], activity: [], chat: [], settings: {}, weighins: [], templates: [], checkins: [], exmeta: {} });
function idb() {
  if (_idb) return _idb;
  _idb = new Promise((res, rej) => {
    try {
      const r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return _idb;
}
async function readAll() {
  return Promise.race([readAll0(), new Promise((r) => setTimeout(() => r(null), 2500))]); // אחסון מקומי תקוע לא תוקע את האפליקציה
}
async function readAll0() {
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
    } catch { try { localStorage.setItem('myfit.db', JSON.stringify(snap)); } catch { /* אין אחסון מקומי בתצוגה הזו */ } }
  });
  if (CLOUD) cloud.push(snap);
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
  workouts_per_week: 4, measure_every_days: 42, train_days: [0, 1, 3, 4], checkin_every: 7, checkin_wd: 5, weigh_days: [0, 3, 5], protein_mode: 'sources', rest_cut: 250,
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
  if (data.train_days != null) {
    const td = [...new Set((data.train_days || []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
    data = { ...data, train_days: td };
  }
  if (data.checkin_every != null) data = { ...data, checkin_every: +data.checkin_every === 14 ? 14 : 7 };
  if (data.checkin_wd != null) data = { ...data, checkin_wd: Math.max(0, Math.min(6, Math.round(+data.checkin_wd) || 0)) };
  if (data.weigh_days != null) { const wd = [...new Set((data.weigh_days || []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort(); if (!wd.length) throw new HttpError(422, 'צריך לפחות יום שקילה אחד'); data = { ...data, weigh_days: wd }; }
  if (data.rest_cut != null) { const c = Math.round(+data.rest_cut); if (!(c >= 0 && c <= 500)) throw new HttpError(422, 'הורדה ביום מנוחה: 0–500 קק"ל'); data = { ...data, rest_cut: c }; }
  if (data.protein_mode != null) data = { ...data, protein_mode: data.protein_mode === 'all' ? 'all' : 'sources' };
  if (data.workouts_goal != null) { const g = Math.round(+data.workouts_goal); if (!(g >= 1 && g <= 7)) throw new HttpError(422, 'יעד אימונים שבועי: 1–7'); data = { ...data, workouts_per_week: g }; }
  for (const k of ['name', 'age', 'sex', 'height_cm', 'goals', 'targets', 'workouts_per_week', 'measure_every_days', 'source_priority', 'train_days', 'checkin_every', 'checkin_wd', 'weigh_days', 'protein_mode', 'rest_cut']) {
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

// ================================================================ יעד לפי סוג היום
// היעד שבפרופיל = יעד יום אימון. ביום מנוחה: פחות rest_cut קק"ל (ברירת מחדל 250), כולן מפחמימות — חלבון ושומן נשארים.
// יום שבו נרשם אימון נחשב יום אימון גם אם לא תוכנן. לא יורדים מתחת לחילוף החומרים הבסיסי.
function isTrainDay(day, p = profile()) { return (p.train_days || []).includes(weekday(day)) || D.workouts.some((w) => w.day === day); }
function targetsFor(day, p = profile()) {
  const t = p.targets, cut = +p.rest_cut || 0;
  if (!cut || isTrainDay(day, p)) return { ...t, type: 'training', cut: 0 };
  const [w] = latestWeight(day), floor = bmr(p, w || 111.5);
  const kmin = Math.max(floor, t.kcal_min - cut), real = t.kcal_min - kmin;
  return { ...t, kcal_min: kmin, kcal_max: Math.max(kmin + 50, t.kcal_max - real), carbs: Math.max(60, Math.round(t.carbs - real / 4)), type: 'rest', cut: real };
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
// מנות מורכבות שאין להן ערך ב-USDA: הערכה שקופה ממרכיבי הטבלה (לא ערך שהומצא). המרכיבים מוצגים למשתמש כמקור.
const RECIPES = [
  { he: ['שקשוקה'], serving: 'מנה (2 ביצים)', parts: [['ביצים', null, 100], ['רוטב עגבניות', null, 150], ['בצל', null, 30], ['פלפל', null, 30], ['שמן זית', null, 7]] },
  { he: ['סלט ירקות', 'סלט ישראלי', 'סלט קצוץ'], serving: 'קערה עם חצי כף שמן', parts: [['עגבנייה', null, 120], ['מלפפון', null, 100], ['בצל', null, 15], ['שמן זית', null, 7]] },
  { he: ['סלט ירקות בלי שמן', 'סלט בלי שמן'], serving: 'קערה', parts: [['עגבנייה', null, 120], ['מלפפון', null, 100], ['בצל', null, 15]] },
  { he: ['פסטה ברוטב עגבניות', 'פסטה עם רוטב עגבניות', 'פסטה ברוטב'], serving: 'צלחת', parts: [['פסטה', 'cooked', 200], ['רוטב עגבניות', null, 100], ['שמן זית', null, 5]] },
  { he: ['שווארמה בפיתה', 'שווארמה', 'שוארמה'], serving: 'פיתה עם 150 ג\' פרגית, טחינה וסלט', parts: [['פרגית', 'roasted', 150], ['פיתה', null, 60], ['טחינה', null, 15], ['עגבנייה', null, 30], ['מלפפון', null, 30], ['שמן זית', null, 5]] },
];
for (const rc of RECIPES) {
  const rows = rc.parts.map(([k, st, g]) => [FOODDB.find((r) => r.he[0] === k && (st ? r.state === st : true)), g]);
  if (rows.some(([r]) => !r)) continue;
  const tot = rows.reduce((a, [, g]) => a + g, 0), p = {};
  for (const m of ['kcal', 'protein', 'carbs', 'fat']) p[m] = Math.round(rows.reduce((a, [r, g]) => a + r.p[m] * g, 0) / tot * 10) / 10;
  FOODDB.push({ he: rc.he, state: null, en: rc.serving, p, recipe: rc.parts.map(([k, , g]) => `${k} ${g}ג'`).join(' · '), serving_g: tot });
}

// קבוצות מזון מהטבלה המובנית: שם בעברית → שורות (לפי מצב הכנה)
const GROUPS = (() => {
  const g = new Map();
  for (const r of FOODDB) { const k = r.he[0]; if (!g.has(k)) g.set(k, { key: k, names: new Set(), rows: [] }); const x = g.get(k); r.he.forEach((n) => x.names.add(n)); x.rows.push(r); }
  return [...g.values()].map((x) => ({ ...x, names: [...x.names], needs: x.rows.length > 1 && x.rows.every((r) => r.state) }));
})();
const dbOpt = (r) => ({ name: r.he[0] + (r.state ? ' · ' + STATE_HE[r.state] : ''), name_en: r.en, per100: r.p, source: r.recipe ? `הערכה ממתכון (${r.en}): ${r.recipe} — ערכי USDA` : r.off ? `תווית יצרן · ${r.en}` : 'USDA FoodData Central', source_ref: r.recipe ? `recipe:${r.he[0]}` : r.off ? `off:${r.off}` : `fdc:${r.fdc}`, state: r.state, builtin: true });
const STATES = {
  cooked: ['מבושל', 'מבושלת', 'מבושלים', 'מבושלות', 'מבושלה', 'שלוק', 'שלוקה', 'במים', 'מאודה', 'מאודים', 'באדים', 'בסיר'],
  roasted: ['צלוי', 'צלויה', 'צלויים', 'על האש', 'בגריל', 'גריל', 'אפוי', 'אפויה', 'אפויים', 'בתנור', 'בפלנצ\'ה', 'במחבת בלי שמן', 'בלי שמן', 'באייר פרייר', 'בסיר אוויר'],
  fried: ['מטוגן', 'מטוגנת', 'מטוגנים', 'מטוגנות', 'בטיגון', 'בשמן', 'עמוק'],
  raw: ['יבש', 'יבשה', 'לא מבושל', 'לא מבושלת', 'נא', 'נאה', 'טרי'],
};
const STATE_EN = { cooked: 'cooked boiled', roasted: 'roasted', fried: 'fried', raw: 'raw dry' };
const STATE_HE = { cooked: 'מבושל', roasted: 'צלוי / אפוי', fried: 'מטוגן', raw: 'יבש / לא מבושל' };
const UNITS = { 'גרם': 1, 'גר': 1, "ג'": 1, 'ג': 1, g: 1, gr: 1, 'קילו': 1000, 'ק"ג': 1000, 'קג': 1000, 'מ"ל': 1, 'מל': 1 };
// יחידות בלי משקל: גודל ממוצע לפי USDA (ביצה גדולה 50ג', פרוסת לחם ~30ג'...). מוצג למשתמש ואפשר לתקן.
const PIECES = [['קופסת טונה', 112], ['קופסאות טונה', 112], ['כוסות', 240], ['כוס', 240], ['סקופים', 30], ['סקופ', 30], ['משולשי', 107], ['משולש', 107], ['קוביות', 5], ['קוביי', 5], ['כפית', 5], ['כפיות', 5], ['כפות', 15], ['כף', 15], ['ביצ', 50], ['פרוס', 30], ['פיתה', 60], ['פיתות', 60], ['בננ', 118], ['תפוח אדמה', 173], ['תפוחי אדמה', 173], ['תפוח', 182], ['תפוז', 131], ['קלמנטינ', 88], ['מנדרינ', 88], ['אגס', 178], ['אפרסק', 150], ['קיווי', 69], ['שזיף', 66], ['אפרסמון', 168], ['תמר', 24], ['לחמניי', 60], ['לחמניה', 60], ['בייגל', 105], ['קרואסון', 57], ['פריכי', 9], ['טורטי', 49], ['חביתה', 61, 1], ['מלפפון', 100, 1], ['מלפפונים', 100, 1], ['עגבני', 123, 1], ['אבוקדו', 136, 1], ['שקשוק', 317, 1], ['סלט ירקות', 242, 1], ['סלט ישראלי', 242, 1], ['סלט קצוץ', 242, 1], ['שווארמה', 290, 1], ['שוארמה', 290, 1], ['פסטה ברוטב', 305, 1], ['פסטה עם רוטב', 305, 1]];
// [מילה, גרם, 1=רק כשהמזון מתחיל במילה הזו ("עגבנייה" כן, "פסטה ברוטב עגבניות" לא)]
const pieceIn = (t) => PIECES.find(([w, , st]) => (st ? t.trim().startsWith(w) : t.includes(w)));
const NUMW = [['חצי', 0.5], ['רבע', 0.25], ['אחד', 1], ['אחת', 1], ['שני', 2], ['שתי', 2], ['שניים', 2], ['שתיים', 2], ['שלוש', 3], ['שלושה', 3], ['ארבע', 4], ['ארבעה', 4], ['חמש', 5], ['חמישה', 5]];
const piece0 = (t) => pieceIn(t);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function stateOf(text) {
  const order = Object.entries(STATES).sort((a, b) => Math.max(...b[1].map((w) => w.length)) - Math.max(...a[1].map((w) => w.length)));
  for (const [st, words] of order) if ([...words].sort((a, b) => b.length - a.length).some((w) => text.includes(w))) return st;
  return null;
}
function foodOf(text) {
  let best = null;
  for (const g of GROUPS) for (const n of g.names) if (text.includes(n) && (!best || n.length > best[0].length)) best = [n, g.key, g.needs];
  return best || [null, null, false];
}
const groupOf = (key) => GROUPS.find((g) => g.key === key) || null;
function builtinFor(key, state) {
  const g = groupOf(key); if (!g) return [];
  let rows = g.rows;
  if (state) { const m = rows.filter((r) => r.state === state); rows = m.length ? m : rows.filter((r) => !r.state); if (!rows.length) rows = g.rows; }
  else if (g.needs) rows = g.rows; else rows = g.rows.filter((r) => !r.state).concat(g.rows.filter((r) => r.state));
  return rows.map(dbOpt);
}
// התאמה גמישה למזון שלא זוהה: מילים משותפות (3+ אותיות), בלי ה' הידיעה ובלי ריבוי פשוט
function fuzzy(name) {
  const norm = (w) => w.replace(/^(ה|ו|ב|מ)(?=\S{3,})/, '').replace(/(ים|ות)$/, '');
  const ws = name.split(/\s+/).map(norm).filter((w) => w.length >= 3);
  if (!ws.length) return [];
  const score = (r) => Math.max(...r.he.map((n) => ws.filter((w) => n.includes(w)).length));
  return FOODDB.map((r) => [score(r), r]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, r]) => dbOpt(r));
}
function builtinSearch(q) {
  const t = q.trim().toLowerCase(); if (!t) return [];
  const st = stateOf(q), [he, key] = foodOf(q);
  if (key) return builtinFor(key, st);
  return FOODDB.filter((r) => r.he.some((n) => n.includes(t) || t.includes(n)) || r.en.toLowerCase().includes(t)).slice(0, 8).map(dbOpt);
}
function parse(text) {
  const t = text.trim().replace(/^(אכלתי|שתיתי|היום|בבוקר|בצהריים|בערב)\s+/, '');
  const parts = t.split(/\s+ו-?(?=\d)|,|\+|\s+וגם\s+/).map((p) => p.trim().replace(/^[ ,.]+|[ ,.]+$/g, '')).filter(Boolean);
  const unitRe = Object.keys(UNITS).sort((a, b) => b.length - a.length).map(reEsc).join('|');
  return parts.map((p0) => {
    let p = p0;
    for (const [w, n] of NUMW) if (p.startsWith(w + ' ')) { p = n + ' ' + p.slice(w.length + 1); break; }
    const om = p.match(/^(?:\d+\s+)?חביתה\s+(?:מ-?|עם\s+)?(\d+|\S+)\s+ביצים/);
    if (om) { const n = /^\d+$/.test(om[1]) ? +om[1] : (NUMW.find(([w]) => om[1].replace(/^מ/, '') === w)?.[1] || 2); p = `${n * 61} גרם חביתה`; }
    if (!/^\d/.test(p) && pieceIn(p)) p = '1 ' + p; // "בננה" = בננה אחת
    const m = p.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:(${unitRe})(?=\\s|$))?\\s*(.*)$`));
    let grams = null, rest = p, pieceNote = null; const ask = [];
    if (m) {
      const qty = parseFloat(m[1].replace(',', '.')); rest = m[3].trim();
      const piece = pieceIn(rest);
      if (m[2]) grams = qty * UNITS[m[2]];
      else if (piece) { grams = qty * piece[1]; const pw = rest.split(/\s+/).find((w) => w.includes(piece[0])) || piece[0]; pieceNote = `${qty === 1 ? '' : qty + ' × '}${pw} ≈ ${piece[1]} ג' ליחידה (ממוצע) — אפשר לתקן לפי משקל`; }
      else ask.push(`כמה גרם זה ${qty} ${rest}? (אפשר לשקול או לבדוק על האריזה)`);
    } else ask.push('מה הכמות בגרמים?');
    const spoon = /^(כפות|כפיות|כפית|כף)\s/.test(rest.trim());
    rest = rest.replace(/^(קופסת|קופסאות|כוסות|כוס|סקופים|סקופ|משולשי|משולש|קוביות|קוביית|פרוסות|פרוסה)\s+(של\s+)?/, '');
    rest = rest.replace(/^(של|גרם)\s+/, '').replace(/^(כפות|כפיות|כפית|כף)\s+(של\s+)?/, '').trim() || rest;
    const [he, key, needs] = foodOf(rest);
    let state = stateOf(rest), assumed = false;
    const g = key ? groupOf(key) : null, notes = [];
    // לא עוצרים לשאלה: מזון שאין לו מצבי הכנה (בננה, טונה...) — בלי מצב. מזון שיש לו — ברירת המחדל הנפוצה (אורז מבושל, עוף צלוי), עם אפשרות לשנות
    if (needs && !state) { state = g.rows[0].state; assumed = true; notes.push(`הנחתי ${STATE_HE[state]} — אם זה לא נכון, משנים ב"מצב הכנה"`); }
    else if (g && state && g.rows.some((r) => r.state) && !g.rows.some((r) => r.state === state)) {
      const alt = ['cooked', 'roasted', 'raw', 'fried'].find((x) => g.rows.some((r) => r.state === x));
      notes.push(`אין ב-USDA ערך "${STATE_HE[state]}" ל${he} — חושב לפי ${STATE_HE[alt]}.${state === 'fried' ? ' את השמן מוסיפים בנפרד: "כף שמן זית" ≈ 15 ג\'.' : ''}`);
      state = alt;
    } else if (g && state && !g.rows.some((r) => r.state)) state = null; // "בננה מבושלת" / "טונה בשמן" — אין מצבים, לא רלוונטי
    if (he) { const extra = rest.replace(he, ' ').split(/\s+/).filter((w) => w.length >= 3 && !Object.values(STATES).flat().includes(w) && !['של', 'עם', 'בלי', 'קצת'].includes(w)); if (extra.length) notes.push(`זיהיתי "${he}" — אם התכוונת למשהו אחר ("${extra.join(' ')}"), בחר מקור אחר או "מהתווית"`); }
    if (pieceNote && !spoon) notes.push(pieceNote);
    if (spoon && grams) notes.push(`כף ≈ 15 ג', כפית ≈ 5 ג' — אפשר לתקן לפי משקל`);
    return { text: p0, name: rest || p, match: he, query: g ? g.rows[0].en : null, key, grams, state, assumed, state_he: STATE_HE[state] || null, ask, notes };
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
    const ac = new AbortController(); setTimeout(() => ac.abort(), 6000);
    r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=8&dataType=${encodeURIComponent('Foundation,SR Legacy')}`, { signal: ac.signal });
  } catch { return { ok: false, error: 'המזון לא נמצא בטבלה המובנית, וחיפוש USDA ברשת לא זמין כאן — אפשר להזין מהתווית', options: [] }; }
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
  if (item.key) res.options.push(...builtinFor(item.key, item.state).filter((o) => !saved.some((s) => s.source_ref === o.source_ref)));
  else if (!saved.length) {
    const near = fuzzy(item.name);
    if (near.length) { res.options.push(...near); res.error = `לא מצאתי בדיוק "${item.name}" — אלה הכי קרובים. אם אף אחד לא מתאים: "מהתווית"`; return res; }
    const u = await usdaSearch(item.name, item.state);
    res.options.push(...u.options);
    if (!u.ok || !u.options.length) res.error = u.ok ? 'המזון לא נמצא — אפשר להזין ערכים מהתווית' : u.error;
  }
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

// ================================================================ חלבון ממקורות חלבון בלבד
// לפי בקשתך: חלבון "נספר" רק ממקורות חלבון (בשר, עוף, דגים, ביצים, מוצרי חלב עתירי חלבון, טופו, אבקה). 3 ג' באורז לא נספרים.
// הכלל: מזון עם 5+ ג' חלבון ל-100 ג', שהוא מקור חלבון לפי השם (20%+ מהקלוריות מחלבון), או 35%+ מהקלוריות מחלבון ו-10+ ג'. אפשר לשנות לכל פריט.
const PQ_WORDS = ['ביצ', 'חביתה', 'עוף', 'חזה', 'פרגית', 'שוק', 'כנפ', 'הודו', 'בשר', 'בקר', 'סטייק', 'סינטה', 'פילה', 'אנטריקוט', 'קבב', 'קציצ', 'המבורגר', 'שניצל', 'נאגטס', 'כבד', 'כבש', 'טלה', 'דג', 'סלמון', 'לקס', 'טונה', 'אמנון', 'טילפיה', 'בקלה', 'לברק', 'דניס', 'לוקוס', 'פורל', 'מקרל', 'סרדינ', 'שרימפס', 'קוטג', 'יוגורט', 'גבינ', 'לבנה', 'ריקוטה', 'מוצרלה', 'פטה', 'פרמזן', 'עמק', 'מעדן חלבון', 'חלבון', 'טופו', 'פסטרמה', 'אדממה', 'פרו'];
function proteinSource(name, p) {
  if (!p || !p.kcal || (p.protein || 0) < 5) return false;
  const share = (p.protein * 4) / p.kcal, n = String(name || '');
  if (/גבינת שמנת|קרם צ|חטיף גרנולה|שוקו|במבה/.test(n)) return false;
  return (PQ_WORDS.some((w) => n.includes(w)) && share >= 0.2) || (share >= 0.35 && p.protein >= 10);
}
const pqOf = (i) => (i.pq != null ? !!i.pq : proteinSource(i.name, i.per100));
const countProt = () => profile().protein_mode !== 'all';
// סיכום פריטים: protein = החלבון שנספר ליעד; protein_all = כל החלבון
function sumItems(its) {
  const t = Object.fromEntries(MACROS.map((k) => [k, r1(its.reduce((s, i) => s + i[k], 0))]));
  const src = r1(its.reduce((s, i) => s + (pqOf(i) ? i.protein : 0), 0));
  return { ...t, protein_all: t.protein, protein: countProt() ? src : t.protein, protein_other: r1(t.protein - src) };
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
    D.items.push({ id: nid(), meal_id: mid, name: it.name, grams: +it.grams, state: it.state || null, ...v, per100, source: it.source || 'ידני', source_ref: it.source_ref || null, pq: it.pq != null ? !!it.pq : proteinSource(it.name, per100) });
    remember(it.name, it.state, per100, it.source || 'ידני', it.source_ref, it.brand);
  }
  return meal(mid);
}
function meal(mid) {
  const m = D.meals.find((x) => x.id === mid);
  if (!m) throw new HttpError(404, 'הארוחה לא נמצאה');
  const items = D.items.filter((i) => i.meal_id === mid).sort((a, b) => a.id - b.id).map((i) => ({ ...clone(i), pq: pqOf(i) }));
  return { ...clone(m), items, total: sumItems(items), slot_he: SLOTS[m.slot] || '' };
}
const mealsOf = (day) => D.meals.filter((m) => m.day === day).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.id - b.id).map((m) => meal(m.id));
function updateItem(id, grams, name, pq) {
  const it = D.items.find((x) => x.id === id);
  if (!it) throw new HttpError(404, 'הפריט לא נמצא');
  if (pq != null) it.pq = !!pq;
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
  return sumItems(D.items.filter((i) => ids.has(i.meal_id)));
}

// אימונים
const minutesBetween = (a, b) => { const t0 = pt(a), t1 = pt(b); return t0 && t1 ? Math.max(0, (t1 - t0) / 60000) : null; };
const cleanSets = (sets) => (sets || []).filter((s) => (s.exercise || '').trim()).map((s, i) => ({
  exercise: s.exercise.trim(), idx: i, weight: s.weight === '' || s.weight == null ? null : +s.weight, reps: s.reps === '' || s.reps == null ? null : Math.round(+s.reps), rest_sec: s.rest_sec ?? null }));
const RATING = { 1: 'קשה / לא הלך', 2: 'חלש', 3: 'בסדר', 4: 'טוב', 5: 'מצוין' };
const rating = (v) => (v == null || v === '' ? null : Math.max(1, Math.min(5, Math.round(+v))) || null);
function addWorkout(data) {
  if (!data.sets?.length && !data.title) throw new HttpError(422, 'אימון צריך שם או לפחות סט אחד');
  const w = { id: nid(), day: data.day || today(), start: data.start || null, end: data.end || null, title: data.title || 'אימון כוח', groups: data.groups || [],
    notes: data.notes || null, sets: cleanSets(data.sets), rating: rating(data.rating), created_at: now() };
  D.workouts.push(w);
  return workout(w.id);
}
function updateWorkout(id, data) {
  const w = D.workouts.find((x) => x.id === id);
  if (!w) throw new HttpError(404, 'האימון לא נמצא');
  for (const k of ['day', 'start', 'end', 'title', 'groups', 'notes']) if (k in data && !(k === 'title' && !data.title) && !(k === 'day' && !data.day)) w[k] = data[k];
  if ('sets' in data) w.sets = cleanSets(data.sets);
  if ('rating' in data) w.rating = rating(data.rating);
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
let LASTP = {};
function exerciseProgress() {
  LASTP = lastPerformance(null);
  const by = {}, pr = {};
  for (const w of D.workouts) for (const s of w.sets) {
    const e = e1rm(s.weight, s.reps);
    if (e == null) continue;
    const b = (by[s.exercise] ||= {});
    b[w.day] = Math.max(b[w.day] || 0, e);
    const cur = pr[s.exercise];
    if (!cur || s.weight > cur.weight || (s.weight === cur.weight && s.reps > cur.reps)) pr[s.exercise] = { weight: s.weight, reps: s.reps, day: w.day };
  }
  const top = {};
  for (const w of D.workouts) for (const s of w.sets) if (s.weight) { const t = (top[s.exercise] ||= {}); const c = t[w.day]; if (!c || s.weight > c.w || (s.weight === c.w && (s.reps || 0) > c.r)) t[w.day] = { w: s.weight, r: s.reps || 0 }; }
  return Object.entries(by).map(([ex, days]) => {
    const keys = Object.keys(days).sort(), seq = keys.map((k) => days[k]), last4 = seq.slice(-4);
    const tk = Object.keys(top[ex] || {}).sort(), tops = tk.map((k) => ({ day: k, weight: top[ex][k].w, reps: top[ex][k].r }));
    const meta = (D.exmeta || {})[ex] || {};
    let trend = 'מעט נתונים';
    if (last4.length >= 2) { const ch = (last4.at(-1) - last4[0]) / last4[0]; trend = ch >= 0.025 ? 'משתפר' : last4.length >= 4 && ch <= 0 ? 'תקוע' : 'יציב'; }
    const first = tops[0] || null, lastT = tops.at(-1) || null, lp = LASTP[ex];
    return { exercise: ex, sessions: seq.length, trend, status: liftStatus(tops), next: lp ? nextTarget(lp.sets) : null, last_sets: lp ? lp.sets : [], series: keys.map((k) => ({ day: k, e1rm: days[k] })), pr: pr[ex] || null, tops, first, last: lastT,
      change: first && lastT && tops.length >= 2 ? r1(lastT.weight - first.weight) : null, last_day: keys.at(-1), setting: meta.setting || null, machine: !!meta.machine };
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
// כל השקילות: שקילות מהירות + משקל מתוך מדידה מלאה. ממוצע יומי אם נשקלת יותר מפעם אחת ביום.
function weightEntries() {
  const e = D.weighins.map((w) => ({ id: w.id, day: w.day, time: w.time || null, kg: +w.kg, kind: 'weighin', note: w.note || null }));
  for (const m of D.measures) if (m.data.weight) e.push({ id: m.id, day: m.day, time: null, kg: +m.data.weight, kind: 'measure', note: m.data.note || null });
  return e.sort((a, b) => a.day.localeCompare(b.day) || (a.time || '').localeCompare(b.time || ''));
}
function dailyWeights() {
  const by = {}, all = weightEntries(), quick = new Set(all.filter((e) => e.kind === 'weighin').map((e) => e.day));
  for (const e of all) if (e.kind === 'weighin' || !quick.has(e.day)) (by[e.day] ||= []).push(e.kg); // ביום עם שקילה — השקילה קובעת
  return Object.keys(by).sort().map((d) => ({ d, v: r1(by[d].reduce((a, b) => a + b, 0) / by[d].length) }));
}
function latestWeight(day = today()) {
  const e = weightEntries().filter((x) => x.day <= day);
  if (!e.length) return [null, null];
  const l = e.filter((x) => x.day === e.at(-1).day).sort((a, b) => (a.kind === 'weighin') - (b.kind === 'weighin') || (a.time || '').localeCompare(b.time || '')).at(-1);
  return [l.kg, `${l.kind === 'measure' ? 'מדידה' : 'שקילה'} · ${l.day}`];
}
function addWeighin(b) {
  const kg = +b.kg;
  if (!isFinite(kg) || kg < 30 || kg > 300) throw new HttpError(422, 'משקל לא הגיוני (30–300 ק"ג)');
  const w = { id: nid(), day: b.day || today(), time: b.time || hhmm(), kg: r1(kg), note: (b.note || '').slice(0, 120) || null, created_at: now() };
  D.weighins.push(w);
  return w;
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function avgBetween(pts, from, to) { return mean(pts.filter((p) => p.d >= from && p.d <= to).map((p) => p.v)); }
// ניתוח משקל: ממוצעים שבועיים, שינוי, מגמה (רגרסיה על 28 יום) — ולא מסקנה מיום בודד
function weightAnalysis() {
  const pts = dailyWeights(), t = today();
  if (!pts.length) return { has: false, entries: [], tip: WEIGH_TIP };
  const first = pts[0], last = pts.at(-1);
  const avg7 = avgBetween(pts, addDays(t, -6), t), prev7 = avgBetween(pts, addDays(t, -13), addDays(t, -7));
  const month = avgBetween(pts, addDays(t, -37), addDays(t, -24));
  const win = pts.filter((p) => p.d >= addDays(t, -27));
  let slope = null;
  if (win.length >= 4) {
    const x0 = new Date(win[0].d + 'T12:00:00');
    const xs = win.map((p) => (new Date(p.d + 'T12:00:00') - x0) / 864e5), ys = win.map((p) => p.v);
    const span = xs.at(-1) - xs[0];
    if (span >= 10) { const mx = mean(xs), my = mean(ys); const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0), den = xs.reduce((s, x) => s + (x - mx) ** 2, 0); slope = den ? num / den * 7 : null; }
  }
  const trend = slope == null ? null : slope <= -0.15 ? 'down' : slope >= 0.15 ? 'up' : 'flat';
  const prevDay = pts.length >= 2 ? pts.at(-2) : null;
  let note = null;
  if (prevDay && last.v > prevDay.v && (trend === 'down' || (avg7 != null && prev7 != null && avg7 < prev7)))
    note = `עלית ${r1(last.v - prevDay.v)} ק"ג מהשקילה הקודמת, אבל המגמה עדיין יורדת. שינוי של יום-יומיים הוא בדרך כלל נוזלים, מלח או אוכל במערכת — לא שומן.`;
  const pct = slope != null ? slope / last.v * 100 : null;
  let pace = null;
  if (trend === 'down') pace = pct <= -1.2 ? 'קצב מהיר מהמומלץ בדרך כלל (מעל ~1% ממשקל הגוף בשבוע). אם אתה מרגיש עייפות או ירידה בכוח — כדאי לשקול לאכול קצת יותר.' : 'קצב ירידה הדרגתי — בדיוק מה שמאפשר לשמור על השריר.';
  else if (trend === 'flat') pace = 'המשקל יציב בשבועות האחרונים. זה יכול לקרות גם כשמתחזקים; אם זה נמשך יותר מ-3 שבועות, שווה לבדוק את ממוצע הקלוריות.';
  else if (trend === 'up') pace = 'המגמה בשבועות האחרונים עולה. כדאי להסתכל על ממוצע הקלוריות השבועי מול היעד.';
  const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const lastIn = weightEntries().at(-1);
  return { has: true, start: { day: first.d, kg: first.v }, latest: { day: last.d, kg: last.v }, total: r1(last.v - first.v), since_days: days(first.d, last.d),
    avg7: avg7 != null ? r1(avg7) : null, prev7: prev7 != null ? r1(prev7) : null, week_change: avg7 != null && prev7 != null ? r1(avg7 - prev7) : null,
    month_change: avg7 != null && month != null ? r1(avg7 - month) : null, rate_week: slope != null ? r1(slope) : null, trend, note, pace,
    count_7d: weightEntries().filter((e) => e.day >= addDays(t, -6)).length, last_entry_days: lastIn ? days(lastIn.day, t) : null,
    entries: weightEntries().slice().reverse().slice(0, 60), tip: WEIGH_TIP };
}
const WEIGH_TIP = 'מתי להישקל: בבוקר, אחרי שירותים ולפני אוכל ושתייה, באותו משקל ובבגדים דומים. 3–4 פעמים בשבוע מספיק — מסתכלים על הממוצע השבועי, לא על מספר בודד. אם השקילה מלחיצה, אפשר לרדת לפעם-פעמיים בשבוע.';

// ================================================================ מכונות: כיוון מושב/הערה לכל תרגיל
function saveExMeta(b) {
  const name = String(b.exercise || '').trim().slice(0, 60);
  if (!name) throw new HttpError(422, 'חסר שם תרגיל');
  const cur = (D.exmeta ||= {})[name] || {};
  const next = { ...cur, ...('setting' in b ? { setting: String(b.setting || '').trim().slice(0, 60) || null } : {}), ...('machine' in b ? { machine: !!b.machine } : {}) };
  D.exmeta[name] = next;
  return { exercise: name, ...next };
}

// ================================================================ שבוע אימונים (ראשון–שבת) מול היעד השבועי
const weekStart = (day) => addDays(day, -weekday(day));
function trainWeek(day = today()) {
  const p = profile(), goal = p.workouts_per_week || 4, from = weekStart(day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => ({ day: d, wd: weekday(d), planned: (p.train_days || []).includes(weekday(d)),
    workouts: D.workouts.filter((w) => w.day === d).map((w) => ({ id: w.id, title: w.title, rating: w.rating || null, sets: w.sets.length })) }));
  const done = days.filter((x) => x.workouts.length).length; // ימי אימון (שני אימונים באותו יום = יום אחד)
  const weeks = [];
  for (let k = 1; k <= 12; k++) {
    const f = addDays(from, -7 * k), t = addDays(f, 6);
    const n = new Set(D.workouts.filter((w) => w.day >= f && w.day <= t).map((w) => w.day)).size;
    weeks.push({ from: f, done: n, goal });
  }
  const first = D.workouts.length ? D.workouts.map((w) => w.day).sort()[0] : null;
  let streak = 0; for (const w of weeks) { if (first && w.from + '' < weekStart(first)) break; if (w.done >= goal) streak++; else break; }
  if (done >= goal) streak++;
  const rated = D.workouts.filter((w) => w.rating && w.day >= addDays(from, -27)).map((w) => w.rating);
  const leftDays = days.filter((x) => x.day > day).length + (days.find((x) => x.day === day)?.workouts.length ? 0 : 1);
  return { from, to: addDays(from, 6), goal, done, left: Math.max(0, goal - done), left_days: leftDays, days, streak, weeks: weeks.slice(0, 8).reverse(),
    avg_rating_4w: rated.length ? r1(mean(rated)) : null, ratings: RATING };
}

// ================================================================ הורדת קלוריות קלה (ביקשת "להוריד טיפה"): הצעה אחת, נכנסת לתוקף רק באישור
// ‎−150 קק"ל: חלבון נשאר, 70% מההורדה מפחמימות ו-30% משומן. לא יורדים מתחת לחילוף החומרים הבסיסי.
function calOffer() {
  const p = profile(), t = p.targets;
  if (D.settings.cal_offer) return { show: false, answered: D.settings.cal_offer };
  if (+p.rest_cut > 0) return { show: false, replaced_by: 'rest_cut' };
  const [w] = latestWeight(), floor = bmr(p, w || 111.5), delta = -150;
  const kmin = Math.max(floor, t.kcal_min + delta), kmax = Math.max(kmin + 50, t.kcal_max + delta), cut = t.kcal_min - kmin;
  if (cut <= 0) return { show: false };
  const targets = { kcal_min: kmin, kcal_max: kmax, protein: t.protein, carbs: Math.round(t.carbs - cut * 0.7 / 4), fat: Math.round(t.fat - cut * 0.3 / 9) };
  return { show: true, before: t, targets, cut, why: `הורדה קטנה של ${cut} קק"ל ביום: מספיקה כדי להאיץ קצת את הירידה, וקטנה מספיק כדי לא לפגוע בכוח ובאנרגיה. החלבון נשאר ${t.protein} ג'.`, floor };
}
function calOfferAnswer(accept) {
  const o = calOffer();
  if (accept && o.show) saveProfile({ targets: o.targets });
  D.settings.cal_offer = accept ? 'accepted' : 'declined';
  return { ok: true, profile: profile() };
}

// ================================================================ לוח שקילות (כמו לוח אימונים): ימי שקילה בשבוע, טבלת שבועות, תחזית ויום מדידה
const WEIGH_HOW = 'בבוקר, אחרי שירותים, לפני אוכל ושתייה — באותו משקל ובבגדים דומים. 3 פעמים בשבוע מספיק: מסתכלים על הממוצע השבועי ולא על מספר בודד.';
function lastMeasureDay() { return D.measures.map((m) => m.day).sort().at(-1) || null; }
function weighBoard(day = today()) {
  const p = profile(), wdays = p.weigh_days?.length ? p.weigh_days : [0, 3, 5], from = weekStart(day), pts = dailyWeights();
  const byDay = Object.fromEntries(pts.map((x) => [x.d, x.v]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => { const k = d <= day ? intake(d).kcal : 0; return { day: d, wd: weekday(d), planned: wdays.includes(weekday(d)), kg: byDay[d] ?? null, kcal: k, kcal_ok: k ? ((x) => k >= x.kcal_min * 0.95 && k <= x.kcal_max * 1.05)(targetsFor(d, p)) : null, plan: (({ type, kcal_min, kcal_max, protein, carbs, fat, cut }) => ({ type, kcal_min, kcal_max, protein, carbs, fat, cut }))(targetsFor(d, p)), train_planned: (p.train_days || []).includes(weekday(d)), trained: D.workouts.some((w) => w.day === d) }; });
  const done = days.filter((x) => x.kg != null).length, goal = wdays.length;
  // טבלת שבועות: ממוצע, שינוי מול השבוע הקודם, קצב %, אימונים וקלוריות — 8 שבועות אחורה
  const weeks = [];
  for (let k = 8; k >= 0; k--) {
    const f = addDays(from, -7 * k), t = addDays(f, 6), ws = pts.filter((x) => x.d >= f && x.d <= t);
    const per = Array.from({ length: 7 }, (_, i) => intake(addDays(f, i))).filter((x) => x.kcal);
    weeks.push({ from: f, to: t, n: ws.length, avg: ws.length ? r1(mean(ws.map((x) => x.v))) : null, min: ws.length ? Math.min(...ws.map((x) => x.v)) : null,
      workouts: new Set(D.workouts.filter((w) => w.day >= f && w.day <= t).map((w) => w.day)).size, kcal: per.length ? Math.round(mean(per.map((x) => x.kcal))) : null, logged: per.length, current: k === 0 });
  }
  let prev = null;
  for (const w of weeks) {
    if (w.avg != null && prev != null) { w.change = r1(w.avg - prev); w.pct = r1(-(w.avg - prev) / prev * 100); } else { w.change = null; w.pct = null; }
    w.status = w.avg == null ? 'none' : w.pct == null ? 'start' : w.pct >= 1.2 ? 'fast' : w.pct >= 0.4 ? 'good' : w.pct >= 0.1 ? 'slow' : w.pct > -0.1 ? 'flat' : 'up';
    if (w.avg != null) prev = w.avg;
  }
  // עלייה בשבוע בודד = תנודה (מים, מלח, אוכל). "עלייה" רק אם חוזרת שבועיים ברצף
  const wa = weeks.filter((w) => w.avg != null);
  wa.forEach((w, i) => { if (w.status === 'up' && !(i > 0 && ['up', 'wobble'].includes(wa[i - 1].status))) w.status = 'wobble'; });
  // תחזית לשבוע הבא: לפי הקצב של עד 3 השבועות האחרונים עם נתונים, מוגבל לטווח בריא (0.4%–1% בשבוע). יעד: 0.7% בשבוע
  const withAvg = weeks.filter((w) => w.avg != null), lastAvg = withAvg.at(-1)?.avg ?? null;
  let forecast = null;
  if (lastAvg != null) {
    const rates = withAvg.slice(-4).map((w) => w.pct).filter((x) => x != null);
    const rate = rates.length ? Math.max(0, Math.min(1.0, mean(rates))) : null;
    forecast = { from: addDays(from, 7), target: r1(lastAvg * (1 - 0.007)), expected: rate != null ? r1(lastAvg * (1 - rate / 100)) : null, rate_used: rate != null ? r1(rate) : null,
      note: rate == null ? 'צריך שבועיים של שקילות כדי לחזות' : rate < 0.1 ? 'בקצב הנוכחי המשקל כמעט לא זז — בצ\'ק-אין נבדוק אם להוריד קלוריות' : 'אם ממשיכים באותו קצב' };
  }
  const lm = lastMeasureDay(), every = p.measure_every_days || 42, nextMeasure = lm ? addDays(lm, every) : day;
  const todayPlanned = wdays.includes(weekday(day)), weighedToday = byDay[day] != null;
  const nextWeigh = (() => { for (let i = weighedToday ? 1 : 0; i < 8; i++) { const d = addDays(day, i); if (wdays.includes(weekday(d))) return d; } return null; })();
  return { from, to: addDays(from, 6), goal, done, left: Math.max(0, goal - done), days, weigh_days: wdays, weigh_days_he: wdays.map((i) => WD[i]),
    today: { weigh_day: todayPlanned, weighed: weighedToday, measure_day: day >= nextMeasure, next_weigh: nextWeigh, next_measure: nextMeasure, days_to_measure: Math.max(0, Math.round((new Date(nextMeasure + 'T12:00:00') - new Date(day + 'T12:00:00')) / 864e5)) },
    weeks, forecast, last_avg: lastAvg, start: pts[0] ? { day: pts[0].d, kg: pts[0].v } : null, how: WEIGH_HOW, measure_every: every, last_measure: lm };
}

// ================================================================ התקדמות במשקלי עבודה: "עולה / יציב / ירד" + היעד לאימון הבא (שיטת טווח חזרות 8–12)
// כלל פשוט ומוכר (double progression): כשכל הסטים במשקל העבודה הגיעו ל-12 חזרות — מעלים משקל וחוזרים ל-8. אחרת — אותו משקל, חזרה אחת יותר.
const REP_LO = 8, REP_HI = 12;
const stepFor = (w) => (w >= 100 ? 5 : w >= 10 ? 2.5 : 1);
function nextTarget(sets) {
  const ws = (sets || []).filter((s) => s.weight != null && s.reps);
  if (!ws.length) { const rs = (sets || []).filter((s) => s.reps); return rs.length ? { weight: null, reps: Math.min(Math.max(...rs.map((s) => s.reps)) + 1, 30), why: 'בלי משקל — חזרה אחת יותר' } : null; }
  const top = Math.max(...ws.map((s) => s.weight)), atTop = ws.filter((s) => s.weight === top), minR = Math.min(...atTop.map((s) => s.reps));
  if (minR >= REP_HI) return { weight: r1(top + stepFor(top)), reps: REP_LO, why: `עשית ${REP_HI} חזרות בכל הסטים — מעלים ${stepFor(top)} ק"ג` };
  if (minR < REP_LO - 2) return { weight: top, reps: REP_LO, why: `נשארים על ${top} ק"ג עד ${REP_LO} חזרות נקיות` };
  return { weight: top, reps: Math.min(minR + 1, REP_HI), why: `אותו משקל, חזרה אחת יותר (המטרה: ${REP_HI}, ואז מעלים)` };
}
function liftStatus(tops) {
  if (tops.length < 2) return { key: 'new', he: 'מתחילים' };
  const last = tops.at(-1), prevBest = tops.slice(-4, -1).reduce((b, t) => (!b || t.weight > b.weight || (t.weight === b.weight && t.reps > b.reps) ? t : b), null);
  if (last.weight > prevBest.weight || (last.weight === prevBest.weight && last.reps > prevBest.reps)) return { key: 'up', he: 'עולה' };
  if (last.weight < prevBest.weight * 0.95) return { key: 'down', he: 'ירד' };
  return { key: 'flat', he: 'יציב' };
}

// ================================================================ צ'ק-אין תקופתי (שבועי / דו-שבועי): משקל, תזונה, אימונים → מסקנה + המלצה (שינוי יעד רק באישור)
function checkinDue(day = today()) {
  const p = profile(), every = p.checkin_every || 7, wd = p.checkin_wd ?? 5, last = (D.checkins || []).slice().sort((a, b) => a.day.localeCompare(b.day)).at(-1);
  let next = last ? addDays(last.day, every - 3) : day;
  while (weekday(next) !== wd) next = addDays(next, 1);
  if (!last) { const first = dailyWeights()[0]?.d; if (first && first <= addDays(day, -(every - 1))) next = day; } // יש כבר תקופה מלאה של נתונים — אפשר לעשות עכשיו
  return { next, due: day >= next, overdue_days: day > next ? Math.round((new Date(day + 'T12:00:00') - new Date(next + 'T12:00:00')) / 864e5) : 0, every, wd, wd_name: WD[wd], last: last ? { day: last.day, verdict: last.verdict } : null };
}
function bmr(p, w) { return Math.round(10 * w + 6.25 * p.height_cm - 5 * p.age + (p.sex === 'female' ? -161 : 5)); }
function checkinReport(feel = {}, day = today()) {
  const p = profile(), t = p.targets, every = p.checkin_every || 7, from = addDays(day, -(every - 1)), pf = addDays(from, -every), pt = addDays(from, -1);
  const pts = dailyWeights(), cur = pts.filter((x) => x.d >= from && x.d <= day), prev = pts.filter((x) => x.d >= pf && x.d <= pt);
  const prevCk = (D.checkins || []).filter((c) => c.day < day).sort((a, b) => a.day.localeCompare(b.day)).at(-1) || null;
  const wAvg = cur.length ? r1(mean(cur.map((x) => x.v))) : null;
  let base = null, baseLabel = null;
  if (prev.length) { base = r1(mean(prev.map((x) => x.v))); baseLabel = 'ממוצע התקופה הקודמת'; }
  else if (prevCk?.weight_avg) { base = prevCk.weight_avg; baseLabel = `צ'ק-אין קודם (${prevCk.day})`; }
  else if (pts.length && pts[0].d < from) { base = pts[0].v; baseLabel = `משקל התחלתי (${pts[0].d})`; }
  const spanDays = base == null ? null : prev.length ? every : prevCk?.weight_avg ? Math.max(7, Math.round((new Date(day + 'T12:00:00') - new Date(prevCk.day + 'T12:00:00')) / 864e5)) : Math.max(7, Math.round((new Date(day + 'T12:00:00') - new Date(pts[0].d + 'T12:00:00')) / 864e5));
  const change = wAvg != null && base != null ? r1(wAvg - base) : null;
  const perWeek = change != null ? change / (spanDays / 7) : null;
  const pct = perWeek != null && wAvg ? -perWeek / wAvg * 100 : null; // חיובי = ירידה
  const days = Array.from({ length: every }, (_, i) => addDays(from, i)), per = days.map((d) => ({ d, ...intake(d) })), logged = per.filter((x) => x.kcal);
  const avgK = logged.length ? Math.round(mean(logged.map((x) => x.kcal))) : null, avgP = logged.length ? Math.round(mean(logged.map((x) => x.protein))) : null;
  const inRange = logged.filter((x) => { const y = targetsFor(x.d, p); return x.kcal >= y.kcal_min * 0.93 && x.kcal <= y.kcal_max * 1.07; }).length;
  const wDays = new Set(D.workouts.filter((w) => w.day >= from && w.day <= day).map((w) => w.day)).size, wGoal = Math.round((p.workouts_per_week || 4) * every / 7);
  const rated = D.workouts.filter((w) => w.day >= from && w.day <= day && w.rating).map((w) => w.rating);
  const prog = exerciseProgress(), up = prog.filter((x) => x.trend === 'משתפר').map((x) => x.exercise), stuck = prog.filter((x) => x.trend === 'תקוע').map((x) => x.exercise);
  const seen = [], todo = [];
  let verdict, title, rec = null;
  const goodLog = logged.length >= Math.ceil(every * 0.6), overEat = avgK != null && avgK > t.kcal_max * 1.07;
  const needW = Math.max(1, Math.min(2, Math.round((p.weigh_days?.length || 3) * every / 7)));
  if (cur.length < needW || base == null) {
    verdict = 'need_data'; title = 'עוד אין מספיק שקילות כדי לקבוע מגמה';
    todo.push(needW === 1 ? 'להישקל בבוקר של יום השקילה — זה כל מה שצריך לצ\'ק-אין' : `להישקל לפחות ${every === 7 ? '3' : '5'} בקרים עד הצ'ק-אין הבא — כך יהיה ממוצע אמין`);
  } else if (!goodLog || overEat) {
    verdict = 'adherence'; title = !goodLog ? 'קודם תיעוד — ואז מחליטים' : 'הממוצע היה מעל היעד — לא משנים יעד עכשיו';
    todo.push(!goodLog ? `לתעד לפחות ${Math.ceil(every * 0.7)} מתוך ${every} ימים — בלי זה אי אפשר לדעת אם היעד מתאים` : `להתקרב ליעד ${t.kcal_min}–${t.kcal_max} ברוב הימים, ואז לבדוק שוב`);
  } else if (pct > 1.2) {
    verdict = 'too_fast'; title = 'יורדים מהר מהמומלץ';
    rec = { delta: 150, why: 'קצב מעל ~1.2% ממשקל הגוף בשבוע מגדיל סיכון לאבד שריר וכוח. תוספת קטנה תאט מעט ותשמור על הביצועים.' };
  } else if (pct >= 0.4) {
    verdict = 'on_track'; title = 'מתקדמים נכון — ממשיכים בדיוק ככה';
  } else {
    const prevSlow = prevCk && ['slow', 'stalled'].includes(prevCk.verdict);
    verdict = pct >= 0.1 ? 'slow' : 'stalled'; title = verdict === 'slow' ? 'יורדים, אבל לאט' : 'המשקל לא ירד בתקופה הזו';
    if (prevSlow || every === 14) rec = { delta: -150, why: `${prevSlow ? "זו התקופה השנייה ברצף" : 'שבועיים'} בלי ירידה משמעותית, עם תיעוד טוב — הורדה קטנה של 150 קק"ל תחזיר את הקצב בלי להעמיס.` };
    else todo.push('לא משנים עדיין: תקופה אחת יכולה להיות נוזלים או מלח. אם גם בצ\'ק-אין הבא אין ירידה — נוריד 150 קק"ל');
  }
  if (rec) {
    const floor = bmr(p, wAvg || 100);
    let kmin = t.kcal_min + rec.delta, kmax = t.kcal_max + rec.delta;
    if (kmin < floor) { rec.floor = floor; kmin = floor; kmax = Math.max(floor + 50, kmax); }
    if (kmin === t.kcal_min) rec = null;
    else { const d = kmin - t.kcal_min; rec.targets = { kcal_min: kmin, kcal_max: kmax, protein: t.protein, carbs: Math.max(80, Math.round(t.carbs + d * 0.7 / 4)), fat: Math.max(40, Math.round(t.fat + d * 0.3 / 9)) }; }
  }
  if (wAvg != null) seen.push(`ממוצע משקל ${wAvg} ק"ג (${cur.length} שקילות)${change != null ? ` · ${change > 0 ? '+' : ''}${change} ק"ג מול ${baseLabel}` : ''}${pct != null ? ` · ${pct >= 0 ? 'ירידה' : 'עלייה'} של ${Math.abs(r1(pct))}% בשבוע` : ''}`);
  seen.push(logged.length ? `תזונה: תועדו ${logged.length}/${every} ימים · ממוצע ${avgK} קק"ל, ${avgP} ג' חלבון · ${inRange} ימים בטווח היעד` : 'תזונה: לא תועדו ארוחות בתקופה');
  seen.push(`אימונים: ${wDays} מתוך ${wGoal}${rated.length ? ` · דירוג ממוצע ${r1(mean(rated))}/5` : ''}${up.length ? ` · משתפר ב: ${up.slice(0, 3).join(', ')}` : ''}`);
  if (avgP != null && avgP < t.protein * 0.85) todo.push(`חלבון: ממוצע ${avgP} ג' מול יעד ${t.protein} — להוסיף מקור חלבון לארוחה אחת ביום`);
  if (wDays < wGoal) todo.push(`אימונים: ${wDays}/${wGoal} — לקבוע מראש את ימי האימון לתקופה הבאה`);
  if (stuck.length) todo.push(`תקוע ב-${stuck.slice(0, 2).join(', ')}: להוסיף חזרה אחת לפני שמעלים משקל`);
  if (feel.energy === 1 && verdict !== 'too_fast') todo.push('דיווחת על אנרגיה נמוכה — לשים לב לשינה ולאכול פחמימות לפני האימון');
  if (feel.hunger === 3 && rec?.delta < 0) todo.push('דיווחת על רעב גבוה — את ההורדה כדאי לקחת מחטיפים, ולהשאיר חלבון וירקות בנפח גדול');
  if (verdict === 'on_track') todo.unshift('להמשיך עם אותם יעדים — הם עובדים');
  const ms = dayMeta(day, p, false);
  if (ms.measure_due) todo.push('הגיע הזמן גם למדידת היקפים (מסך "התקדמות" ← מדידות)');
  return { day, from, every, verdict, title, weight_avg: wAvg, weighins: cur.length, base, base_label: baseLabel, change, per_week: perWeek != null ? r1(perWeek) : null, pct: pct != null ? r1(pct) : null,
    logged_days: logged.length, avg_kcal: avgK, avg_protein: avgP, in_range: inRange, workouts: wDays, workouts_goal: wGoal, avg_rating: rated.length ? r1(mean(rated)) : null,
    improving: up.slice(0, 5), stuck: stuck.slice(0, 5), seen, todo: todo.slice(0, 4), rec, targets_before: { ...t }, feel: { energy: feel.energy || null, hunger: feel.hunger || null },
    target_rate: 'יעד בריא לירידה: בערך 0.4%–1.2% ממשקל הגוף בשבוע', engine: 'rules' };
}
function addCheckin(b) {
  if (b.weight != null && b.weight !== '') addWeighin({ kg: b.weight, day: today(), note: "צ'ק-אין" });
  const feel = { energy: b.energy ? Math.max(1, Math.min(3, +b.energy)) : null, hunger: b.hunger ? Math.max(1, Math.min(3, +b.hunger)) : null };
  const r = checkinReport(feel);
  D.checkins = (D.checkins || []).filter((c) => c.day !== r.day);
  const c = { id: nid(), ...r, note: String(b.note || '').slice(0, 300) || null, applied: false, created_at: now() };
  D.checkins.push(c);
  return clone(c);
}
function applyCheckin(id) {
  const c = (D.checkins || []).find((x) => x.id === id);
  if (!c) throw new HttpError(404, "הצ'ק-אין לא נמצא");
  if (!c.rec?.targets) throw new HttpError(422, 'אין המלצה לשינוי יעד');
  if (c.applied) return clone(c);
  saveProfile({ targets: c.rec.targets });
  c.applied = true; c.applied_at = now();
  return clone(c);
}

// ================================================================ תוכניות אימון (תבניות)
function saveTemplate(b, id = null) {
  const name = String(b.name || '').trim().slice(0, 60);
  const ex = (b.exercises || []).map((e) => ({ name: String(e.name || '').trim().slice(0, 60), sets: Math.max(1, Math.min(10, Math.round(+e.sets || 3))), reps: String(e.reps || '8-12').slice(0, 12) })).filter((e) => e.name);
  if (!name) throw new HttpError(422, 'לתוכנית צריך שם');
  if (!ex.length) throw new HttpError(422, 'צריך לפחות תרגיל אחד בתוכנית');
  if (id) { const t = D.templates.find((x) => x.id === id); if (!t) throw new HttpError(404, 'התוכנית לא נמצאה'); Object.assign(t, { name, exercises: ex, groups: b.groups || [] }); return clone(t); }
  const t = { id: nid(), name, exercises: ex, groups: b.groups || [], created_at: now() };
  D.templates.push(t);
  return clone(t);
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
const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const weekday = (day) => new Date(day + 'T12:00:00').getDay();
const REST_DAY = 'ביום מנוחה השרירים מתאוששים ונבנים — זה חלק מהאימון, לא הפסקה ממנו. הגוף שורף קצת פחות, ולכן היעד מעט נמוך יותר (ההורדה רק מפחמימות). החלבון נשאר מלא — הוא מה שבונה את השריר בזמן המנוחה.';
const restNote = (p = profile()) => (+p.rest_cut ? `${REST_DAY} אצלך: ${p.rest_cut} קק"ל פחות מיום אימון.` : 'ביום מנוחה השרירים מתאוששים ונבנים. כרגע היעד זהה ליום אימון (אפשר לשנות ב"פרופיל ויעדים").');
function nextAction(d, p) {
  const t = d.targets, got = d.intake, isToday = d.day === today(), hour = new Date().getHours();
  const out = [];
  if (!isToday) return out;
  const ck = checkinDue();
  if (ck.due) out.push({ k: 'checkin', t: `צ'ק-אין ${ck.every === 14 ? 'דו-שבועי' : 'שבועי'}`, s: 'שקילה + 30 שניות — ונדע אם מתקדמים נכון ואם צריך לשנות משהו' });
  if (!got.kcal) out.push({ k: 'meal', t: hour < 11 ? 'לרשום ארוחת בוקר' : 'לרשום את הארוחה הראשונה של היום', s: 'כותבים מה אכלת ובכמה גרם — המערכת מחשבת' });
  if (d.planned && !d.trained) out.push({ k: 'train', t: 'יום אימון — להתחיל את האימון', s: (D.templates[0] ? 'אפשר להתחיל מתוכנית שמורה' : 'מצב אימון חי עם טיימר מנוחה') });
  const pl = Math.round(t.protein - got.protein);
  if (got.kcal && pl > 30) out.push({ k: 'protein', t: `להשלים ${pl} ג' חלבון`, s: 'ממקור חלבון: עוף, דג, ביצים, בשר, קוטג\' או יוגורט חלבון' });
  const wb = weighBoard();
  if (wb.today.weigh_day && !wb.today.weighed) out.push({ k: 'weigh', t: 'היום יום שקילה', s: 'בבוקר, לפני אוכל — נכנס לממוצע השבועי' });
  if (d.measure_due) out.push({ k: 'measure', t: 'הגיע הזמן למדידת היקפים', s: 'פעם ב-6 שבועות בערך' });
  if (got.kcal >= t.kcal_min && pl <= 0) out.push({ k: 'done', t: 'היעדים של היום הושגו', s: 'יום טוב — עכשיו רק להמשיך כרגיל' });
  return out.slice(0, 3);
}
function daySummary(day = today()) {
  const p = profile(), t = targetsFor(day, p), got = intake(day);
  const [w, wSrc] = latestWeight(day);
  const act = activity(day);
  const energy = dayEnergy({ prof: p, weight: w, intakeKcal: got.kcal, steps: act.steps?.value ?? null, activeKcal: act.active_kcal?.value ?? null, workouts: act.workouts });
  const trained = act.workouts.some((x) => !x.duplicate_of);
  return { day, profile: { name: p.name, goals: p.goals }, targets: t, targets_train: p.targets, rest_cut: +p.rest_cut || 0, intake: got,
    remaining: { kcal_min: Math.round(t.kcal_min - got.kcal), kcal_max: Math.round(t.kcal_max - got.kcal), protein: r1(t.protein - got.protein), carbs: r1(t.carbs - got.carbs), fat: r1(t.fat - got.fat) },
    target_kcal: Math.round((t.kcal_min + t.kcal_max) / 2), weight: w, weight_source: wSrc, energy, activity: act, trained, meals: mealsOf(day), summary: sentence(got, t, trained),
    ...dayMeta(day, p, trained), supp: suppInfo(day) };
}
// תוסף יומי (קריאטין): סימון "לקחתי" — נשמר לפי תאריך, בלי התראות
function suppInfo(day) {
  const s = D.settings || {}, on = s.supp_on !== false, days = s.supp_days || {};
  let streak = 0, d = days[day] ? day : addDays(day, -1);
  while (days[d]) { streak++; d = addDays(d, -1); }
  return { on, name: s.supp_name || 'קריאטין', taken: !!days[day], streak };
}
function setSupp(body) {
  const s = (D.settings ||= {});
  if ('on' in body) s.supp_on = !!body.on;
  if (body.name != null) { const n = String(body.name).trim().slice(0, 30); if (n) s.supp_name = n; }
  if (body.day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.day) || body.day > today()) throw new HttpError(422, 'תאריך לא תקין');
    const days = (s.supp_days ||= {});
    if (body.taken) days[body.day] = hhmm(); else delete days[body.day];
    const keep = Object.keys(days).sort().slice(-120); for (const k of Object.keys(days)) if (!keep.includes(k)) delete days[k];
  }
  return suppInfo(body.day || today());
}
function dayMeta(day, p, trained) {
  const planned = (p.train_days || []).includes(weekday(day));
  const ms = measures(), lastM = ms.filter((m) => ['belly', 'waist', 'chest', 'arm_r', 'arm_l', 'leg_r', 'leg_l'].some((k) => m[k] != null)).at(-1);
  const due = lastM ? addDays(lastM.day, p.measure_every_days || 42) : today();
  const wa = weightAnalysis();
  return { weekday: WD[weekday(day)], planned, day_type: planned || trained ? 'training' : 'rest', rest_note: restNote(p), measure_due: day === today() && due <= today(), measure_next: due,
    weight_info: wa.has ? { avg7: wa.avg7, week_change: wa.week_change, total: wa.total, trend: wa.trend, last_entry_days: wa.last_entry_days, start: wa.start, latest: wa.latest } : null,
    next: [] };
}
const _daySummary = daySummary;
function daySummaryFull(day = today()) { const d = _daySummary(day); d.next = nextAction(d, profile()); return d; }
function weekSummary(end = today()) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
  const per = days.map((d) => ({ day: d, ...intake(d) })), logged = per.filter((x) => x.kcal);
  const nW = new Set(D.workouts.filter((w) => w.day >= days[0] && w.day <= days[6]).map((w) => w.day)).size;
  const steps = days.map((d) => activity(d).steps).filter(Boolean);
  const ms = measures().filter((m) => m.weight);
  const prog = exerciseProgress().filter((x) => x.trend === 'משתפר');
  const avg = Object.fromEntries(MACROS.map((k) => [k, logged.length ? r1(logged.reduce((s, x) => s + x[k], 0) / logged.length) : null]));
  const p = profile(), t = p.targets, points = [];
  if (logged.length && avg.protein != null && avg.protein < t.protein * 0.85) points.push(`ממוצע החלבון ${Math.round(avg.protein)} ג' — כדאי להוסיף מקור חלבון לארוחה אחת ביום`);
  if (nW < (p.workouts_per_week || 4)) points.push(nW ? `${nW} אימונים השבוע — אם מתאים, עוד אימון אחד יקרב ליעד השבועי` : 'השבוע עוד לא תועדו אימונים');
  const planned = days.filter((d) => (p.train_days || []).includes(weekday(d))).length;
  const inRange = logged.filter((x) => { const y = targetsFor(x.day, p); return x.kcal >= y.kcal_min * 0.95 && x.kcal <= y.kcal_max * 1.05; }).length;
  const protOk = logged.filter((x) => x.protein >= t.protein * 0.9).length;
  const pts = dailyWeights(), wAvg = avgBetween(pts, days[0], days[6]), wPrev = avgBetween(pts, addDays(days[0], -7), addDays(days[0], -1));
  const stuck = exerciseProgress().filter((x) => x.trend === 'תקוע').map((x) => x.exercise);
  if (logged.length && logged.length < 5) points.push(`תועדו ${logged.length} ימים מתוך 7 — תיעוד של רוב הימים נותן תמונה מדויקת יותר`);
  if (logged.length >= 3 && avg.kcal > t.kcal_max * 1.05) points.push(`ממוצע הקלוריות ${Math.round(avg.kcal)} — מעל היעד; שווה לבדוק איזו ארוחה חוזרת ומעמיסה`);
  if (logged.length >= 3 && avg.kcal < targetsFor(addDays(end, 1), { ...p, train_days: [] }).kcal_min * 0.85) points.push(`ממוצע הקלוריות ${Math.round(avg.kcal)} — נמוך מהיעד; אכילה נמוכה מדי מקשה לשמור על כוח ושריר`);
  if (stuck.length) points.push(`תקוע ב-${stuck.slice(0, 2).join(', ')} — אפשר לנסות להוסיף חזרה אחת לפני שמעלים משקל`);
  return { from: days[0], to: days[6], days: per, logged_days: logged.length, avg, workouts: nW, planned_workouts: planned, kcal_in_range_days: inRange, protein_ok_days: protOk,
    weight_avg: wAvg != null ? r1(wAvg) : null, weight_prev_avg: wPrev != null ? r1(wPrev) : null, weight_change: wAvg != null && wPrev != null ? r1(wAvg - wPrev) : null, stuck: stuck.slice(0, 5), targets: t,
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
  if (kind === 'weight') return dailyWeights().filter((p) => p.d >= from);
  if (['belly', 'waist', 'chest', 'arm_r', 'arm_l', 'leg_r', 'leg_l'].includes(kind)) return measures().filter((m) => m[kind] != null && m.day >= from).map((m) => ({ d: m.day, v: +m[kind] }));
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
    measures: measures().filter((m) => m.day === day), weighins: D.weighins.filter((w) => w.day === day).sort((a, b) => (a.time || '').localeCompare(b.time || '')), intake: intake(day) };
}
function exportAll() {
  return { app: 'MY FIT', format: 1, exported_at: new Date().toISOString().slice(0, 19), profile: profile(), meals: D.meals.map((m) => meal(m.id)),
    workouts: workoutsOf(null, 100000), measures: measures(true), activity: clone(D.activity), foods: clone(D.foods), coach: clone(D.chat), weighins: clone(D.weighins), templates: clone(D.templates), checkins: clone(D.checkins || []), exmeta: clone(D.exmeta || {}) };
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
  for (const w of b.workouts || []) D.workouts.push({ id: nid(), day: w.day, start: w.start, end: w.end, title: w.title, groups: w.groups || [], notes: w.notes, sets: cleanSets(w.sets), rating: rating(w.rating), created_at: w.created_at || now() });
  for (const m of b.measures || []) { const { id, day, ...data } = m; D.measures.push({ id: nid(), day, data, created_at: now() }); }
  for (const a of b.activity || []) D.activity.push({ ...a, id: nid(), meta: a.meta || (a.meta_json ? JSON.parse(a.meta_json) : {}) });
  for (const c of b.coach || []) D.chat.push({ ...c, id: nid() });
  for (const w of b.weighins || []) D.weighins.push({ ...w, id: nid() });
  for (const t of b.templates || []) D.templates.push({ ...t, id: nid() });
  for (const c of b.checkins || []) D.checkins.push({ ...c, id: nid() });
  D.exmeta = b.exmeta || {};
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
  const p = profile(), recent = D.workouts.filter((w) => w.day >= addDays(d.day, -2) && w.day < d.day);
  const wk = D.workouts.filter((w) => w.day >= addDays(d.day, -6)).length;
  const days = (p.train_days || []).map((i) => WD[i]).join(', ');
  let a = d.trained ? 'כבר התאמנת היום 💪 — עכשיו התאוששות: חלבון, מים ושינה טובה.'
    : d.planned ? `היום (${d.weekday}) הוא יום אימון לפי התוכנית שלך.` : `היום (${d.weekday}) יום מנוחה לפי התוכנית שלך. ${restNote(p)} היעד היום: ${targetsFor(d.day, p).kcal_min}–${targetsFor(d.day, p).kcal_max} קק"ל.`;
  if (!d.trained && recent.length) a += ` התאמנת ${recent.length === 1 ? 'פעם אחת' : recent.length + ' פעמים'} ביומיים האחרונים${recent.flatMap((w) => w.groups).length ? ' (' + [...new Set(recent.flatMap((w) => w.groups))].join(', ') + ')' : ''} — אם מתאמנים, עדיף קבוצות שרירים אחרות.`;
  a += ` השבוע: ${wk} מתוך ${p.workouts_per_week} אימונים${days ? ` (ימי האימון שלך: ${days})` : ''}.`;
  return { answer: a, used: ['ימי האימון שהגדרת', 'אימונים אחרונים'] };
}
function weightAnswer(why) {
  const w = weightAnalysis();
  if (!w.has) return { answer: 'עוד אין שקילות. כדאי להישקל בבוקר 3–4 פעמים בשבוע — אחרי שבועיים אוכל להגיד לך מה המגמה האמיתית.', used: [] };
  const parts = [`השקילה האחרונה: ${w.latest.kg} ק"ג (${w.latest.day}). מההתחלה: ${w.total > 0 ? '+' : ''}${w.total} ק"ג ב-${w.since_days} ימים.`];
  if (w.avg7 != null) parts.push(`ממוצע 7 הימים האחרונים: ${w.avg7} ק"ג${w.week_change != null ? ` (${w.week_change > 0 ? '+' : ''}${w.week_change} מול השבוע הקודם)` : ''}.`);
  if (w.trend) parts.push({ down: `המגמה יורדת — כ-${Math.abs(w.rate_week)} ק"ג בשבוע.`, flat: 'המגמה בשבועות האחרונים יציבה.', up: `המגמה עולה — כ-${w.rate_week} ק"ג בשבוע.` }[w.trend] + (w.pace ? ' ' + w.pace : ''));
  else parts.push('עוד אין מספיק שקילות (לפחות 4 על פני שבועיים) כדי לקבוע מגמה — אז אל תסיק מסקנה ממספר בודד.');
  if (w.note) parts.push(w.note);
  if (why && w.trend === 'flat') {
    const wk = weekSummary(), t = profile().targets;
    parts.push(wk.avg.kcal != null ? `ממוצע הקלוריות השבוע ${Math.round(wk.avg.kcal)} מול יעד ${t.kcal_min}–${t.kcal_max} (${wk.logged_days} ימים מתועדים). ${wk.logged_days < 5 ? 'כשחלק מהימים לא מתועדים קשה לדעת בדיוק — זה המקום הראשון לבדוק.' : 'אם זה נמשך עוד שבועיים, אפשר לשקול להוריד ~150 קק"ל מהיעד — רק אם תחליט.'}` : 'אין מספיק ימים מתועדים כדי לבדוק את התזונה מול המשקל.');
  }
  return { answer: parts.join(' '), used: ['שקילות', 'ממוצעים שבועיים'] };
}
function rulesAnswer(q) {
  const d = daySummary(), got = d.intake, rem = d.remaining, t = d.targets, e = d.energy, act = d.activity;
  const s = q.replace(/\?/g, '').trim(), has = (...w) => w.some((x) => s.includes(x));
  if (has('איך אני היום', 'מה המצב', 'סיכום היום', 'איך היום')) {
    const parts = [got.kcal ? `אכלת ${fmt(got.kcal)} מתוך ${t.kcal_min}–${t.kcal_max} קק"ל` : 'עוד לא רשמת ארוחות היום'];
    parts.push(rem.protein > 0 ? `חסרים ${Math.round(rem.protein)} ג' חלבון` : 'יעד החלבון הושג 👏');
    parts.push(d.trained ? 'אימון בוצע' : d.planned ? 'יום אימון — עוד לא התאמנת' : 'יום מנוחה');
    if (e.tdee) parts.push(`${e.balance < 0 ? 'גירעון' : 'עודף'} משוער של כ-${fmt(Math.abs(e.balance))} קק"ל`);
    return { answer: parts.join(' · ') + '.', used: ['יומן היום', 'ימי אימון', 'הערכת הוצאה'] };
  }
  if (has('להוריד קלוריות', 'להעלות קלוריות', 'לשנות קלוריות', 'לשנות יעד', 'צריך להוריד', 'מתקדם נכון', 'קצב הירידה', "צ'ק-אין", 'צק אין')) {
    const r = checkinReport();
    const recTxt = r.rec?.targets ? ` לפי הכללים: ${r.rec.delta < 0 ? 'להוריד' : 'להעלות'} ל-${r.rec.targets.kcal_min}–${r.rec.targets.kcal_max} קק"ל — ${r.rec.why} את השינוי מאשרים בצ'ק-אין (מסך התקדמות ← משקל).` : ' אין המלצה לשנות יעד כרגע.';
    return { answer: `${r.title}. ${r.seen[0] || ''}${recTxt}${r.todo.length ? ' ' + r.todo[0] + '.' : ''}`, used: ["צ'ק-אין", 'שקילות', 'יומן תזונה'] };
  }
  if (has('השלמתי', 'כמה אימונים', 'אימונים השבוע', 'יעד השבועי', 'היעד השבועי')) {
    const tw = trainWeek();
    return { answer: tw.done >= tw.goal ? `השבוע השלמת ${tw.done} אימונים מתוך ${tw.goal} — היעד הושלם 👏${tw.streak > 1 ? ` (${tw.streak} שבועות ברצף)` : ''}.` : `השבוע: ${tw.done} מתוך ${tw.goal} אימונים. נשארו ${tw.left} ב-${tw.left_days} הימים שנשארו בשבוע.${tw.avg_rating_4w ? ` הדירוג הממוצע שלך בחודש האחרון: ${tw.avg_rating_4w}/5.` : ''}`, used: ['שבוע אימונים', 'דירוג אימונים'] };
  }
  if (has('כדאי להתאמן', 'להתאמן היום', 'מתאים להתאמן', 'לנוח היום', 'אמור להתאמן', 'יום מנוחה', 'יום אימון')) return trainAdvice(d);
  if (has('משקל', 'יורד', 'ירדתי', 'עליתי', 'שקילה')) return weightAnswer(has('למה', 'לא משתנה', 'תקוע', 'לא יורד'));
  if (has('בממוצע', 'ממוצע') && has('השבוע', 'שבוע')) {
    const wk = weekSummary();
    return wk.avg.kcal == null ? { answer: 'השבוע עוד לא נרשמו ארוחות.', used: ['יומן השבוע'] } : { answer: `ב-${wk.logged_days} הימים המתועדים השבוע אכלת בממוצע ${fmt(wk.avg.kcal)} קק"ל, ${Math.round(wk.avg.protein)} ג' חלבון, ${Math.round(wk.avg.carbs)} ג' פחמימות ו-${Math.round(wk.avg.fat)} ג' שומן.`, used: ['יומן השבוע'] };
  }
  if (has('לשפר', 'לשנות', 'מה כדאי לי')) {
    const wk = weekSummary();
    return { answer: wk.points.length ? 'לפי השבוע האחרון: ' + wk.points.slice(0, 3).join('. ') + '.' : 'השבוע נראה טוב ביחס ליעדים — אין משהו בולט לשנות. ממשיכים ככה.', used: ['סיכום שבועי', 'אימונים'] };
  }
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
    return { answer: ws.map((w) => `${w.title}: ${w.minutes ? `${Math.round(w.minutes)} דק' — כ-${fmt(e.eat)} קק"ל (הערכה לפי משך ומשקל)` : 'אין שעת התחלה/סיום, אז אין הערכה'}`).join(' · '), used: ['אימונים'] };
  }
  if (has('הוצאתי', 'שרפתי', 'שורף', 'גירעון', 'גרעון')) {
    if (e.tdee == null) return { answer: (e.range ? `אין מספיק נתוני פעילות להיום, אז ההוצאה המשוערת רחבה: כ-${fmt(e.range[0])}–${fmt(e.range[1])} קק"ל. ` : '') + 'זו הערכה רחבה כי אין מדידת פעילות יומית — מה שחשוב באמת הוא מגמת המשקל לאורך שבועות.', used: ['BMR', 'אימונים'] };
    return { answer: `הוצאה משוערת היום: כ-${fmt(e.tdee)} קק"ל (טווח ${fmt(e.range[0])}–${fmt(e.range[1])}, ביטחון ${e.confidence}). אכלת ${fmt(got.kcal)} — ${e.balance < 0 ? 'גירעון משוער' : 'עודף משוער'} של כ-${fmt(Math.abs(e.balance))} קק"ל.`, used: ['BMR', 'פעילות יומית', 'אימונים', 'עיכול (10% מהאכילה)'] };
  }
  if (has('השבוע') && has('התקדמתי', 'התקדמות', 'איך היה', 'נראה')) {
    const wk = weekSummary();
    const parts = [`השבוע ${wk.workouts} אימונים`];
    if (wk.avg.kcal != null) parts.push(`ממוצע ${fmt(wk.avg.kcal)} קק"ל ו-${Math.round(wk.avg.protein)} ג' חלבון ביום (${wk.logged_days} ימים מתועדים)`);
    if (wk.improving.length) parts.push(`משתפר ב: ${wk.improving.slice(0, 3).join(', ')}`);
    if (wk.weight_avg != null) parts.push(`ממוצע משקל ${wk.weight_avg} ק"ג${wk.weight_change != null ? ` (${wk.weight_change > 0 ? '+' : ''}${wk.weight_change} מול השבוע הקודם)` : ''}`);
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
  const d = daySummaryFull(), p = profile(), w = weightAnalysis();
  return { now: `${d.weekday} ${d.day} ${hhmm()}`, profile: { name: p.name, age: p.age, sex: p.sex, height_cm: p.height_cm, goals: p.goals, targets: p.targets, train_days: (p.train_days || []).map((i) => WD[i]) },
    today: { day_type: d.day_type === 'training' ? 'יום אימון' : 'יום מנוחה', trained: d.trained, intake: d.intake, remaining: d.remaining, energy_estimate: { bmr: d.energy.bmr, tdee: d.energy.tdee, range: d.energy.range },
      meals: d.meals.map((m) => ({ time: m.time, items: m.items.map((i) => `${i.name} ${i.grams}ג' = ${Math.round(i.kcal)} קק"ל, ${r1(i.protein)}ג' חלבון`) })) },
    weight: w.has ? { start: w.start, latest: w.latest, total_change: w.total, avg_7d: w.avg7, prev_7d: w.prev7, week_change: w.week_change, month_change: w.month_change, trend_kg_per_week: w.rate_week, trend: w.trend, recent: w.entries.slice(0, 10).map((e) => `${e.day} ${e.kg}`) } : 'אין שקילות',
    measures: measures().slice(-3).map(({ photo, ...m }) => m), week: (({ days, ...x }) => x)(weekSummary()),
    exercises: exerciseProgress().slice(0, 10).map((x) => ({ exercise: x.exercise, sessions: x.sessions, trend: x.trend, best: x.pr, last: x.series.at(-1) })),
    train_week: (({ days, ratings, ...x }) => x)(trainWeek()), checkin: (({ seen, todo, title, verdict, rec, pct, weight_avg }) => ({ title, verdict, pct_per_week: pct, weight_avg, seen, todo, rec }))(checkinReport()),
    machines: Object.entries(D.exmeta || {}).map(([k, v]) => `${k}: ${v.setting || ''}`),
    recent_workouts: workoutsOf(null, 6).map((x) => ({ day: x.day, title: x.title, rating: x.rating ? RATING[x.rating] : null, sets: x.sets.slice(0, 15).map((s) => `${s.exercise} ${s.weight ?? '-'}×${s.reps ?? '-'}`) })),
    frequent_foods: D.foods.slice().sort((a, b) => b.uses - a.uses).slice(0, 10).map((f) => `${f.name}: ${f.per100.kcal} קק"ל, ${f.per100.protein}ג' חלבון ל-100ג'`) };
}
const COACH_SYS = 'אתה המאמן האישי באפליקציית MY FIT. מדבר עברית טבעית, חמה וקצרה (2–6 משפטים), כמו מאמן שמכיר את המתאמן — לא כמו רובוט שמקריא נתונים. ' +
  'השתמש רק בנתונים שב-DATA. אסור להמציא מספרים, ערכים תזונתיים, אחוזי שומן או נתונים שלא נמדדו. אם חסר נתון — תגיד שאין לך אותו ותציע איך להשיג אותו. ' +
  'הוצאה קלורית היא הערכה בלבד. אל תשנה יעדים בעצמך ואל תוסיף קלוריות בגלל אימון; אפשר להציע שינוי ולהשאיר את ההחלטה למתאמן. ' +
  'במשקל: תסתכל על ממוצעים ומגמה, לא על שקילה בודדת; תנודות של יום-יומיים הן לרוב נוזלים. תומך, לא שיפוטי, לא אובססיבי. בלי אבחנות רפואיות. ' +
  'בסוף, בשורה נפרדת, כתוב "מבוסס על:" ורשימה קצרה של הנתונים שבהם השתמשת.';
async function claudeAnswer(q, base) {
  const sample = await window.claude?.use?.('sample').catch(() => null);
  if (!sample) return null;
  const hist = D.chat.slice(-8, -1).map((c) => `${c.role === 'user' ? 'מתאמן' : 'מאמן'}: ${c.text}`).join('\n');
  const prompt = `${COACH_SYS}\n\nDATA (JSON, נתוני האפליקציה האמיתיים):\n${JSON.stringify(coachContext())}\n\n${hist ? 'השיחה עד עכשיו:\n' + hist + '\n\n' : ''}` +
    (base.answer ? `חישוב של מנוע הכללים (מדויק, אפשר להיעזר): ${base.answer}\n\n` : '') + `השאלה: ${q}`;
  const r = await sample(prompt, { modelTier: 'default', cache: false });
  const text = String(r?.text || '').trim();
  if (!text) return null;
  const m = text.match(/\n\s*מבוסס על:\s*(.+)\s*$/);
  return { answer: m ? text.slice(0, m.index).trim() : text, used: m ? m[1].split(/[,،·]/).map((x) => x.trim()).filter(Boolean).slice(0, 6) : [] };
}
let aiState = 'unknown';
async function ask(q) {
  D.chat.push({ id: nid(), role: 'user', text: q.slice(0, 2000), created_at: now() });
  let base = rulesAnswer(q), engine = 'rules';
  if (window.claude?.use && aiState !== 'not_granted') {
    try { const r = await claudeAnswer(q, base); if (r?.answer) { base = { ...r, question: null }; engine = 'claude'; aiState = 'ok'; } }
    catch (e) {
      if (e?.code === 'not_granted') aiState = 'not_granted';
      base.engine_error = e?.code === 'not_granted' ? 'לא אישרת למאמן להשתמש ב-Claude — עונה מנוע הכללים (אפשר לאשר בפעם הבאה)' : e?.code === 'rate_limited' ? 'יותר מדי שאלות ברגע — ענה מנוע הכללים. נסה שוב בעוד דקה' : 'Claude לא זמין כרגע — ענה מנוע הכללים';
    }
  }
  if (!base.answer) base.answer = 'אני יודע לענות כאן על: איך אני היום, כמה נשאר לי, מה לאכול, האם להתאמן היום, האם אני יורד במשקל, למה המשקל לא זז, ממוצע השבוע, התקדמות באימונים ומה לשפר.';
  base.engine = engine;
  D.chat.push({ id: nid(), role: 'coach', text: base.answer, meta: { used: base.used, engine }, created_at: now() });
  return base;
}

// ================================================================ ניתוב בקשות (אותם נתיבים כמו בשרת)
function aiStatus() {
  if (window.claude?.use && aiState !== 'not_granted') return { status: 'connected', engine: 'claude', label: 'המאמן עונה בעזרת Claude, על סמך הנתונים שלך באפליקציה' };
  return { status: 'not_configured', engine: 'rules', label: 'מנוע כללים — עונה על השאלות הנפוצות מתוך הנתונים שלך' };
}
const storage = () => ({ cloud: CLOUD, note: cloudNote, ...(CLOUD ? cloud.cloudStatus() : {}) });

let _init = null;
export function init() { return (_init ||= _doInit()); }
// סנכרון כשחוזרים לאפליקציה: אם בינתיים הוזנו נתונים במקום אחר (אייקון ב-Safari / אפליקציית Claude / מחשב) —
// טוענים את הגרסה העדכנית מהענן לפני שממשיכים, כדי שעותק ישן לא ידרוס אותה.
let _lastRefresh = 0;
export async function refresh() {
  if (!CLOUD || Date.now() - _lastRefresh < 4000) return false;
  _lastRefresh = Date.now();
  await _saving; await cloud.idle();
  const before = JSON.stringify(cloud.split(D));
  const r = await cloud.load();
  if (!r.ok || !r.docs.core) return false;
  const nd = cloud.join(r.docs, blank);
  if (JSON.stringify(cloud.split(nd)) === before) return false;
  const lp = new Map(D.measures.filter((m) => m.data?.photo && m.data.photo !== 'local').map((m) => [m.id, m.data.photo]));
  for (const m of nd.measures) { if (m.data.photo === 'local') { if (lp.has(m.id)) m.data.photo = lp.get(m.id); else delete m.data.photo; } }
  D = nd; profile();
  const snap = JSON.parse(JSON.stringify(D));
  _saving = _saving.then(async () => { try { const db = await idb(); await new Promise((res) => { const tx = db.transaction(ST, 'readwrite'); tx.objectStore(ST).put(snap, 'db'); tx.oncomplete = res; tx.onerror = res; }); } catch { /* */ } });
  return true;
}
// בתוך Claude הדף רץ במסגרת; window.claude עשוי להופיע רגע אחרי הטעינה
async function claudeReady() {
  if (window.claude?.use) return true;
  if (window.self === window.top) return false;
  for (let i = 0; i < 20 && !window.claude?.use; i++) await new Promise((r) => setTimeout(r, 100));
  return !!window.claude?.use;
}
async function _doInit() {
  const local = await readAll();
  if (await claudeReady() && await cloud.connect()) {
    const r = await cloud.load();
    if (r.ok) {
      CLOUD = true;
      const hasCloud = !!r.docs.core;
      if (hasCloud) {
        D = cloud.join(r.docs, blank);
        // תמונות התקדמות נשמרות רק במכשיר: מחזירים אותן מהעותק המקומי
        const lp = new Map((local?.measures || []).filter((m) => m.data?.photo && m.data.photo !== 'local').map((m) => [m.id, m.data.photo]));
        for (const m of D.measures) { if (m.data.photo === 'local') { if (lp.has(m.id)) m.data.photo = lp.get(m.id); else delete m.data.photo; } }
      }
      else D = local ? { ...blank(), ...local } : blank(); // ענן ריק: מעבירים לענן את מה שיש במכשיר
      profile();
      await save();
      return;
    }
    cloudNote = 'לא הצלחתי להתחבר לשמירה בענן — הנתונים נשמרים כרגע במכשיר בלבד';
  }
  D = local ? { ...blank(), ...local } : blank();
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
      case 'GET me': return { user: { name: profile().name, email: null }, profile: profile(), ai: aiStatus(), local: true, storage: storage(), foods_builtin: FOODDB.length };
      case 'PUT profile': return saveProfile(body || {});
      case 'PUT settings': {
        for (const k of ['usda_key', 'gemini_key']) if (k in (body || {})) { const v = String(body[k] || '').trim(); if (v) D.settings[k] = v; else delete D.settings[k]; }
        return { ok: true, usda_key: !!D.settings.usda_key, gemini_key: !!D.settings.gemini_key };
      }
      case 'GET day': return daySummaryFull(q.get('day') || today());
      case 'POST supp': return setSupp(body || {});
      case 'GET live': return { live: D.live || null };
      case 'PUT live': { const l = body?.live ?? null; if (l && JSON.stringify(l).length > 60000) throw new HttpError(422, 'האימון הפעיל גדול מדי'); D.live = l; return { ok: true }; }
      case 'GET weight': return weightAnalysis();
      case 'GET weighboard': return weighBoard(q.get('day') || today());
      case 'GET caloffer': return calOffer();
      case 'POST caloffer': return calOfferAnswer(!!body?.accept);
      case 'POST weight': return addWeighin(body || {});
      case 'DELETE weight/:id': { const n = D.weighins.length; D.weighins = D.weighins.filter((x) => x.id !== id); if (n === D.weighins.length) throw new HttpError(404, 'השקילה לא נמצאה'); return { ok: true }; }
      case 'GET templates': return { templates: clone(D.templates) };
      case 'POST templates': return saveTemplate(body || {});
      case 'PUT templates/:id': return saveTemplate(body || {}, id);
      case 'DELETE templates/:id': D.templates = D.templates.filter((x) => x.id !== id); return { ok: true };
      case 'GET week': return weekSummary();
      case 'GET trainweek': return trainWeek();
      case 'GET checkin/status': return checkinDue();
      case 'GET checkin': return { status: checkinDue(), preview: checkinReport(), history: (D.checkins || []).slice().sort((a, b) => b.day.localeCompare(a.day)).slice(0, 30).map(clone) };
      case 'POST checkin': return addCheckin(body || {});
      case 'POST checkin/:id/apply': return applyCheckin(id);
      case 'DELETE checkin/:id': D.checkins = (D.checkins || []).filter((x) => x.id !== id); return { ok: true };
      case 'PUT exmeta': return saveExMeta(body || {});
      case 'GET period': return periodSummary();
      case 'GET history': return historyOf(q.get('day') || today());
      case 'GET days': return { days: [...new Set([...D.meals, ...D.workouts, ...D.measures, ...D.weighins].map((x) => x.day))].sort().reverse().slice(0, 400) };
      case 'GET series': return { kind: q.get('kind'), points: series(q.get('kind'), +q.get('days') || 30) };
      case 'POST activity': return addActivity(body || {});
      case 'POST parse': {
        const items = parse(String(body?.text || '').slice(0, 500));
        for (const it of items) { const res = await lookup(it); it.options = res.options; it.error = res.error; }
        return { items };
      }
      case 'GET foods/search': {
        const qq = q.get('q') || '', [, query] = foodOf(qq);
        const built = builtinSearch(qq), saved = savedMatches(qq, null);
        if (built.length || saved.length) return { options: [...saved, ...built], error: null };
        const res = await usdaSearch(query || qq, stateOf(qq));
        return { options: res.options, error: res.ok ? (res.options.length ? null : 'לא נמצא — אפשר להזין מהתווית') : res.error };
      }
      case 'GET foods/barcode/:id': return barcode(seg[2]);
      case 'GET foods': return { foods: D.foods.slice().sort((a, b) => b.favorite - a.favorite || b.uses - a.uses || a.name.localeCompare(b.name)).map(clone) };
      case 'POST foods': remember(body.name, body.state, validPer100(body.per100), 'ידני (תווית)', null, body.brand); return { ok: true };
      case 'POST foods/:id/favorite': { const f = D.foods.find((x) => x.id === id); if (!f) throw new HttpError(404, 'המזון לא נמצא'); f.favorite = 1 - f.favorite; return { ok: true }; }
      case 'DELETE foods/:id': D.foods = D.foods.filter((x) => x.id !== id); return { ok: true };
      case 'POST meals': return addMeal(body.items, body.day, body.time, body.slot, body.note);
      case 'PATCH items/:id': updateItem(id, body.grams, body.name, body.pq); return { ok: true };
      case 'DELETE items/:id': deleteItem(id); return { ok: true };
      case 'DELETE meals/:id': deleteMeal(id); return { ok: true };
      case 'GET workouts': return { workouts: workoutsOf(null, 60), exercises: [...new Set(D.workouts.flatMap((w) => w.sets.map((s) => s.exercise)))].sort(), last: lastPerformance(+q.get('exclude') || null), meta: clone(D.exmeta || {}), targets: Object.fromEntries(Object.entries(lastPerformance(+q.get('exclude') || null)).map(([ex, l]) => [ex, nextTarget(l.sets)])) };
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
