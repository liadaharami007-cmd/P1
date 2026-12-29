// MY FIT — שמירה בענן כשהאפליקציה פתוחה בתוך Claude (יכולת db של הדף).
// כל הנתונים נשמרים באזור הפרטי של המשתמש: data/users/<id>/<מסמך>. אף אחד אחר לא רואה אותם, גם לא בעל הדף.
// הנתונים מחולקים למסמכים קטנים (עד 256KB כל אחד): core · m-YYYY-MM (ארוחות) · w-YYYY-MM (אימונים) · measures · chat · activity.
// כותבים רק מסמך שהשתנה, אחד בכל פעם.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, wait(ms).then(() => null)]);

let C = null; // { db, uid, col, last: Map<docId, json> }

export async function connect(ms = 12000) {
  if (!window.claude?.use) return null;
  try {
    const [db, user] = await withTimeout(Promise.all([window.claude.use('db'), window.claude.use('user')]), ms) || [];
    if (!db || !user) return null;
    const uid = await withTimeout(user.id(), ms);
    if (!uid) return null;
    C = { db, uid, col: db.collection('data/users/' + uid), last: new Map() };
    return C;
  } catch { return null; }
}

// קריאה ראשונה: רק תשובה מאושרת מהשרת (לא עותק ישן מהמטמון) נחשבת אמת.
export async function load() {
  if (!C) return { ok: false };
  for (let i = 0; i < 4; i++) {
    try {
      const snap = await withTimeout(C.col.get(), 15000);
      if (snap && !(snap.empty && snap.metadata?.fromCache)) {
        const docs = {};
        C.last = new Map();
        for (const d of snap.docs) { const v = d.data(); docs[d.id] = v; C.last.set(d.id, JSON.stringify(v)); }
        return { ok: true, docs };
      }
    } catch (e) { if (e?.code && !['unavailable', 'resource_exhausted'].includes(e.code)) return { ok: false, error: e.code }; }
    await wait(1500 + i * 1500);
  }
  return { ok: false, error: 'unavailable' };
}

const month = (day) => String(day || '').slice(0, 7) || 'none';

// D (כל הנתונים) → מסמכים
export function split(D) {
  const out = {
    core: { v: D.v, seq: D.seq, profile: D.profile, settings: D.settings || {}, foods: D.foods, templates: D.templates || [], weighins: D.weighins || [], live: D.live || null, checkins: (D.checkins || []).slice(-60), exmeta: D.exmeta || {} },
    measures: { measures: D.measures.map((m) => ({ ...m, data: { ...m.data, photo: m.data.photo ? 'local' : undefined } })) },
    chat: { chat: D.chat.slice(-80) },
    activity: { activity: D.activity.slice(-400) },
  };
  const items = {};
  for (const it of D.items) (items[it.meal_id] ||= []).push(it);
  for (const m of D.meals) { const k = 'm-' + month(m.day); (out[k] ||= { meals: [], items: [] }).meals.push(m); out[k].items.push(...(items[m.id] || [])); }
  for (const w of D.workouts) { const k = 'w-' + month(w.day); (out[k] ||= { workouts: [] }).workouts.push(w); }
  return out;
}

// מסמכים → D
export function join(docs, blank) {
  const D = blank();
  const core = docs.core || {};
  Object.assign(D, { v: core.v || 1, seq: core.seq || 1, profile: core.profile || null, settings: core.settings || {}, foods: core.foods || [], templates: core.templates || [], weighins: core.weighins || [], live: core.live || null, checkins: core.checkins || [], exmeta: core.exmeta || {} });
  D.measures = (docs.measures?.measures || []).map((m) => ({ ...m, data: { ...m.data } }));
  D.chat = docs.chat?.chat || [];
  D.activity = docs.activity?.activity || [];
  for (const [id, v] of Object.entries(docs)) {
    if (id.startsWith('m-')) { D.meals.push(...(v.meals || [])); D.items.push(...(v.items || [])); }
    if (id.startsWith('w-')) D.workouts.push(...(v.workouts || []));
  }
  return JSON.parse(JSON.stringify(D));
}

let chain = Promise.resolve(), status = { ok: true, error: null, at: null };
export const idle = () => chain;
export const cloudStatus = () => ({ connected: !!C, ...status });

// שמירה: רק מסמכים שהשתנו, אחד אחרי השני. מסמך חודש שהתרוקן נמחק.
export function push(D) {
  if (!C) return Promise.resolve();
  const docs = split(D);
  chain = chain.then(async () => {
    for (const [id, body] of Object.entries(docs)) {
      const j = JSON.stringify(body);
      if (C.last.get(id) === j) continue;
      try { await C.col.doc(id).set(JSON.parse(j)); C.last.set(id, j); status = { ok: true, error: null, at: Date.now() }; }
      catch (e) {
        status = { ok: false, error: e?.code === 'quota_exceeded' ? 'המקום בענן מלא' : 'השמירה בענן נכשלה — הנתונים שמורים במכשיר ויישלחו שוב', at: Date.now() };
        if (e?.code === 'unavailable') { await wait(1500); try { await C.col.doc(id).set(JSON.parse(j)); C.last.set(id, j); status = { ok: true, error: null, at: Date.now() }; } catch { /* ננסה בשמירה הבאה */ } }
      }
    }
    for (const id of [...C.last.keys()]) {
      if (docs[id] || !/^[mw]-/.test(id)) continue;
      try { await C.col.doc(id).delete(); C.last.delete(id); } catch { /* */ }
    }
  });
  return chain;
}
