// MY FIT — אפליקציית ווב (PWA). כל נתון מגיע מהשרת ונשמר בו; בלי רשת — כתיבות נשמרות במכשיר ונשלחות כשהרשת חוזרת.
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (x) => (x == null ? '—' : Math.round(x).toLocaleString('he-IL'));
const rg = (a, b) => `<bdi dir="ltr">${n0(a)}–${n0(b)}</bdi>`;
const n1 = (x) => (x == null ? '—' : (Math.round(x * 10) / 10).toLocaleString('he-IL'));
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const shift = (d, k) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + k); return t.toISOString().slice(0, 10); };
const heDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
const S = { me: null, day: todayISO(), draft: null, wo: null };
const STATE_HE = { cooked: 'מבושל', roasted: 'צלוי / אפוי', fried: 'מטוגן', raw: 'יבש / לא מבושל' };
const SLOT_HE = { breakfast: 'בוקר', lunch: 'צהריים', dinner: 'ערב', snack: 'נשנוש' };
const GROUPS = ['חזה', 'גב', 'כתפיים', 'יד קדמית', 'יד אחורית', 'רגליים', 'ישבן', 'בטן', 'כל הגוף'];

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), 3200); }

// ---------------------------------------------------------------- תקשורת עם השרת + תור לא-מקוון
async function api(url, opt = {}) {
  const o = { method: opt.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opt.body !== undefined) { if (opt.raw) { o.body = opt.body; } else { o.body = JSON.stringify(opt.body); o.headers['Content-Type'] = 'application/json'; } }
  let r;
  try { r = await fetch(url, o); } catch (e) {
    if (opt.queue) { queuePush(url, o.method, opt.body); toast('אין רשת — נשמר במכשיר ויישלח אוטומטית כשהרשת תחזור'); return { queued: true }; }
    toast('אין חיבור לשרת. נסו שוב בעוד רגע'); throw e;
  }
  if (r.status === 401) { showAuth(); throw new Error('auth'); }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) { const d = data && data.detail; toast(typeof d === 'string' ? d : Array.isArray(d) ? 'יש שדה לא תקין: ' + (d[0]?.loc?.slice(-1)[0] || '') : 'שגיאה'); throw new Error(String(r.status)); }
  return data;
}
const QK = 'myfit.queue';
function queuePush(url, method, body) { try { const q = JSON.parse(localStorage.getItem(QK) || '[]'); q.push({ url, method, body, t: Date.now() }); localStorage.setItem(QK, JSON.stringify(q)); } catch { /* */ } }
async function queueFlush() {
  let q; try { q = JSON.parse(localStorage.getItem(QK) || '[]'); } catch { return; }
  if (!q.length) return;
  const rest = [];
  for (const it of q) { try { const r = await fetch(it.url, { method: it.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(it.body), credentials: 'same-origin' }); if (!r.ok && r.status >= 500) rest.push(it); } catch { rest.push(it); } }
  localStorage.setItem(QK, JSON.stringify(rest));
  if (q.length > rest.length) { toast(`נשלחו ${q.length - rest.length} רשומות ששמרת בלי רשת`); render(); }
}
window.addEventListener('online', queueFlush);

// ---------------------------------------------------------------- התחברות
function showAuth(mode = 'login') {
  $('#tabs').hidden = true; $('#splash').classList.add('out');
  app.innerHTML = `<div class="auth"><div class="logo">MY<b>FIT</b></div>
  <div class="card"><div class="seg"><button class="${mode === 'login' ? 'on' : ''}" data-a="authMode" data-v="login">כניסה</button><button class="${mode === 'reg' ? 'on' : ''}" data-a="authMode" data-v="reg">חשבון חדש</button></div>
  <form id="authF" class="grid">${mode === 'reg' ? '<label class="f">שם<input class="inp" name="name" required maxlength="60"></label>' : ''}
  <label class="f">אימייל<input class="inp" name="email" type="email" required autocomplete="email"></label>
  <label class="f">סיסמה<input class="inp" name="password" type="password" required minlength="10" autocomplete="${mode === 'reg' ? 'new-password' : 'current-password'}"></label>
  <button class="btn pri" style="margin-top:14px;width:100%">${mode === 'reg' ? 'יצירת חשבון' : 'כניסה'}</button></form></div>
  <p class="mt" style="text-align:center">הנתונים נשמרים בשרת באופן קבוע ומאובטח, ונשארים גם אחרי יציאה וכניסה.</p></div>`;
  $('#authF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const url = mode === 'reg' ? '/api/auth/register' : '/api/auth/login';
    const body = mode === 'reg' ? { ...f, account_name: (f.name || 'MY FIT') + ' · MY FIT' } : f;
    try { await api(url, { method: 'POST', body }); await boot(); } catch { /* ההודעה הוצגה */ }
  };
}

// ---------------------------------------------------------------- רכיבים
const ring = (val, max, color = 'var(--blue)') => {
  const r = 64, C = 2 * Math.PI * r, p = Math.max(0, Math.min(1, max ? val / max : 0));
  return `<svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--blue2)" stroke-width="12"/><circle cx="75" cy="75" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C * p} ${C}" style="transition:stroke-dasharray .6s ease"/></svg>`;
};
const bar = (v, max, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.min(100, max ? v / max * 100 : 0)}%"></i></div>`;
const spark = (vals) => {
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), rr = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i * 90 / (vals.length - 1)).toFixed(1)},${(25 - (v - lo) / rr * 22).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 90 28"><polyline points="${pts}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
};
const lineChart = (pts, label) => {
  if (pts.length < 2) return '<p class="mt">צריך לפחות שתי מדידות כדי להציג מגמה.</p>';
  const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), rr = hi - lo || 1, W = 320, H = 110;
  const xy = pts.map((p, i) => [16 + i * (W - 32) / (pts.length - 1), H - 18 - (p.v - lo) / rr * (H - 36)]);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><polyline points="${xy.map((a) => a.join(',')).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    ${xy.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#fff" stroke="var(--blue)" stroke-width="2"/><text x="${x}" y="${y - 8}" font-size="10" text-anchor="middle" fill="#475569">${n1(pts[i].v)}</text><text x="${x}" y="${H - 3}" font-size="9" text-anchor="middle" fill="#94A3B8">${pts[i].d.slice(5).split('-').reverse().join('.')}</text>`).join('')}</svg>`;
};
const top = (title, sub, right = '') => `<header class="top"><h1>${title}${sub ? `<span class="sub">${sub}</span>` : ''}</h1>${right}</header>`;
const moreBtn = `<a class="ib" href="#/more" aria-label="עוד"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg></a>`;

// ---------------------------------------------------------------- בית
// התאוששות ושינה — רק מנתונים שהתקבלו בפועל (WHOOP / Apple). בלי נתונים: "לא מחובר" + כפתור חיבור.
const recCard = (a) => {
  const rec = a.recovery, sl = a.sleep, sr = a.strain, hr = a.resting_hr;
  if (!rec && !sl && !sr && !hr) {
    return `<section class="card"><div class="row"><h2 style="margin:0">התאוששות ושינה</h2><span class="sp"></span><span class="pill m">לא מחובר</span></div>
      <p class="mt" style="margin:10px 0">אחוז התאוששות, שעות שינה, Strain ודופק במנוחה יופיעו כאן אחרי חיבור WHOOP.</p><a class="btn ghost sm" href="#/connect">לחיבור WHOOP</a></section>`;
  }
  const col = rec ? (rec.value >= 67 ? 'var(--green)' : rec.value >= 34 ? 'var(--amber)' : 'var(--red)') : 'var(--blue)';
  const src = [rec, sl, sr, hr].find(Boolean).source === 'whoop' ? 'WHOOP' : 'Apple Health';
  return `<section class="card"><div class="row"><h2 style="margin:0">התאוששות ושינה</h2><span class="sp"></span><span class="mt">${src}</span></div>
    <div class="en">${rec ? `<div><b style="color:${col}">${n0(rec.value)}%</b><span>התאוששות</span></div>` : ''}${sl ? `<div><b>${n1(sl.value)}</b><span>שעות שינה</span></div>` : ''}
    ${sr ? `<div><b>${n1(sr.value)}</b><span>Strain</span></div>` : ''}${hr ? `<div><b>${n0(hr.value)}</b><span>דופק מנוחה</span></div>` : ''}</div>
    ${rec ? `<p class="mt" style="margin:10px 0 0">${rec.value >= 67 ? 'התאוששות טובה — יום מתאים לאימון מלא.' : rec.value >= 34 ? 'התאוששות בינונית — אפשר להתאמן, בלי לדחוף לשיא.' : 'התאוששות נמוכה — יום קל או מנוחה יעזרו לגוף.'}</p>` : ''}</section>`;
};
async function viewHome() {
  const d = await api('/api/fit/day?day=' + S.day);
  const t = d.targets, g = d.intake, e = d.energy, a = d.activity, tgt = d.target_kcal;
  const left = tgt - g.kcal;
  const hour = new Date().getHours(), hi = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const ws = a.workouts.filter((w) => !w.duplicate_of);
  app.innerHTML = `${top(`${hi}${S.me.user.name ? ', ' + esc(S.me.user.name) : ''}`, heDate(S.day), moreBtn)}
  <section class="card hero">
    <div class="ring">${ring(g.kcal, tgt)}<div class="c"><div><b>${n0(Math.abs(left))}</b><small>${left >= 0 ? 'קק"ל נשארו' : 'קק"ל מעל היעד'}</small></div></div></div>
    <div class="kv"><div><span>נאכל</span><b>${n0(g.kcal)}</b></div><div><span>יעד</span><b>${rg(t.kcal_min, t.kcal_max)}</b></div>
      <div><span>הוצאה משוערת</span><b>${e.tdee ? '~' + n0(e.tdee) : e.range ? rg(e.range[0], e.range[1]) : '—'}</b></div>
      <div><span>צעדים</span><b>${a.steps ? n0(a.steps.value) : '—'}</b></div></div>
  </section>
  ${recCard(a)}
  <section class="card mac">
    <div><div class="l"><span>חלבון</span><b>${n0(g.protein)} / ${t.protein} ג' <span class="mt">${d.remaining.protein > 0 ? '· חסרים ' + n0(d.remaining.protein) : '· הושג ✓'}</span></b></div>${bar(g.protein, t.protein)}</div>
    <div><div class="l"><span>פחמימות</span><b>${n0(g.carbs)} / ${t.carbs} ג'</b></div>${bar(g.carbs, t.carbs, 'g')}</div>
    <div><div class="l"><span>שומן</span><b>${n0(g.fat)} / ${t.fat} ג'</b></div>${bar(g.fat, t.fat, 'f')}</div>
  </section>
  <div class="quick"><a class="btn pri" href="#/food?add=1">+ ארוחה</a><a class="btn sec" href="#/train?new=1">+ אימון</a></div>
  <section class="card"><div class="row"><h2 style="margin:0">היום</h2><span class="sp"></span>${d.trained ? '<span class="pill g">אימון בוצע</span>' : '<span class="pill m">יום מנוחה / עוד לא התאמנת</span>'}</div>
    <p style="margin:10px 0 0">${esc(d.summary)}</p>
    ${ws.length ? `<div class="list" style="margin-top:6px">${ws.map((w) => `<div class="li"><div class="t"><b>${esc(w.title)}</b><small>${w.minutes ? n0(w.minutes) + ' דק\' · ' : ''}${w.source === 'manual' ? 'רישום ידני' : w.source === 'whoop' ? 'WHOOP' : 'Apple Health'}</small></div><div class="v">${w.kcal != null ? '~' + n0(w.kcal) : ''}<small>${w.kcal != null ? 'קק"ל' : ''}</small></div></div>`).join('')}</div>` : ''}</section>
  <section class="card"><div class="row"><h2 style="margin:0">הוצאה קלורית משוערת</h2><span class="sp"></span><span class="pill ${e.confidence === 'בינונית' ? '' : 'a'}">ביטחון ${esc(e.confidence)}</span></div>
    <div class="en"><div><b>${n0(e.bmr)}</b><span>BMR מנוחה</span></div><div><b>${n0(e.neat)}</b><span>פעילות יומית</span></div><div><b>${n0(e.eat)}</b><span>אימונים</span></div><div><b>${n0(e.tef)}</b><span>עיכול</span></div></div>
    <p class="mt" style="margin:12px 0 0">${e.tdee ? `סה"כ כ-${n0(e.tdee)} (טווח ${rg(e.range[0], e.range[1])}) · ${e.balance < 0 ? 'גירעון' : 'עודף'} משוער של כ-${n0(Math.abs(e.balance))} קק"ל` : e.range ? `טווח ${rg(e.range[0], e.range[1])} קק"ל` : ''}${e.neat_source ? ' · פעילות לפי ' + esc(e.neat_source) : ''}</p>
    ${e.notes.map((x) => `<p class="mt" style="margin:6px 0 0">${esc(x)}</p>`).join('')}
    <p class="mt" style="margin:6px 0 0">זו הערכה, לא מדידה. האימון לא מוסיף קלוריות ליעד האכילה.</p></section>
  ${S.day !== todayISO() ? `<button class="btn sec" style="width:100%" data-a="goToday">חזרה להיום</button>` : ''}`;
}

// ---------------------------------------------------------------- תזונה
async function viewFood(p) {
  const d = await api('/api/fit/day?day=' + S.day);
  const mode = p.get('m') || 'text';
  const bySlot = {};
  d.meals.forEach((m) => { (bySlot[m.slot] = bySlot[m.slot] || []).push(m); });
  app.innerHTML = `${top('תזונה', `${n0(d.intake.kcal)} מתוך ${rg(d.targets.kcal_min, d.targets.kcal_max)} קק"ל · חלבון ${n0(d.intake.protein)}/${d.targets.protein} ג'`, moreBtn)}
  <div class="daynav"><button class="ib" data-a="day" data-v="-1" aria-label="יום קודם"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button><b>${S.day === todayISO() ? 'היום' : heDate(S.day)}</b><button class="ib" data-a="day" data-v="1" aria-label="יום הבא" ${S.day >= todayISO() ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>
  <section class="card" id="addCard">
    <div class="seg">${[['text', 'מה אכלתי'], ['search', 'חיפוש'], ['saved', 'שמורים'], ['manual', 'ידני / תווית']].map(([k, t]) => `<button class="${mode === k ? 'on' : ''}" data-a="foodMode" data-v="${k}">${t}</button>`).join('')}</div>
    <div id="addBody"></div>
  </section>
  ${S.draft ? '<section class="card" id="draft"></section>' : ''}
  <section>${d.meals.length ? Object.keys(SLOT_HE).filter((k) => bySlot[k]).map((k) => `<div class="slot">${SLOT_HE[k]}</div>${bySlot[k].map((m) => `<div class="card" style="padding:8px 16px">
      <div class="list">${m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${n1(i.grams)} ג' · ${esc(i.source)}</small></div><div class="v">${n0(i.kcal)}<small>${n1(i.protein)} ח' · ${n1(i.carbs)} פ' · ${n1(i.fat)} ש'</small></div>
        <button class="x" data-a="editItem" data-v="${i.id}|${i.grams}" aria-label="שינוי כמות">✎</button><button class="x" data-a="delItem" data-v="${i.id}" aria-label="מחיקה">✕</button></div>`).join('')}</div>
      <div class="row mt" style="padding:6px 0 4px"><span>${esc(m.time || '')}${m.note ? ' · ' + esc(m.note) : ''}</span><span class="sp"></span><b class="tx2">${n0(m.total.kcal)} קק"ל</b></div></div>`).join('')}`).join('') : '<div class="empty">עוד לא נרשמו ארוחות ביום הזה.</div>'}</section>`;
  renderAdd(mode);
  if (S.draft) renderDraft();
  if (p.get('add')) $('#addCard').scrollIntoView({ block: 'start' });
}
function renderAdd(mode) {
  const b = $('#addBody');
  if (mode === 'text') {
    b.innerHTML = `<form id="txtF"><textarea class="inp" name="text" placeholder="למשל: 250 גרם אורז בסמטי מבושל ו-200 גרם חזה עוף צלוי" required></textarea>
      <button class="btn pri" style="width:100%;margin-top:10px">חשב ערכים</button></form><p class="mt" style="margin:8px 0 0">המערכת מזהה מזון, כמות ומצב הכנה, מחפשת ערכים במקור אמין ומראה לך לפני שמירה.</p>`;
    $('#txtF').onsubmit = async (e) => {
      e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'מחפש ערכים…';
      try { const r = await api('/api/fit/parse', { method: 'POST', body: { text: new FormData(e.target).get('text') } }); S.draft = r.items.map((it) => ({ ...it, pick: it.options.length ? 0 : -1 })); render(); } finally { btn.disabled = false; btn.textContent = 'חשב ערכים'; }
    };
  } else if (mode === 'search') {
    b.innerHTML = `<form id="sF" class="row"><input class="inp" name="q" placeholder="חפשו מזון (עברית או אנגלית)" required><button class="btn pri sm">חפש</button></form>
      <form id="bcF" class="row" style="margin-top:8px"><input class="inp" name="code" inputmode="numeric" placeholder="מספר ברקוד מהאריזה"><button class="btn sec sm">ברקוד</button></form><div id="sRes"></div>
      <p class="mt" style="margin:8px 0 0">סריקת ברקוד במצלמה לא נתמכת בספארי באייפון — אפשר להקליד את המספר שמתחת לפסים.</p>`;
    $('#sF').onsubmit = async (e) => { e.preventDefault(); const r = await api('/api/fit/foods/search?q=' + encodeURIComponent(new FormData(e.target).get('q'))); showOptions(r.options, r.error); };
    $('#bcF').onsubmit = async (e) => { e.preventDefault(); const r = await api('/api/fit/foods/barcode/' + encodeURIComponent(new FormData(e.target).get('code'))); showOptions(r.ok ? [r.option] : [], r.ok ? null : r.error); };
  } else if (mode === 'saved') {
    b.innerHTML = '<div class="empty">טוען…</div>';
    api('/api/fit/foods').then((r) => {
      b.innerHTML = r.foods.length ? `<div class="list">${r.foods.map((f) => `<div class="li"><div class="t"><b>${f.favorite ? '★ ' : ''}${esc(f.name)}</b><small>${f.state ? STATE_HE[f.state] + ' · ' : ''}${n0(f.per100.kcal)} קק"ל · ${n1(f.per100.protein)} ח' ל-100 ג' · ${esc(f.source)}</small></div>
        <button class="btn ghost sm" data-a="useFood" data-v="${f.id}">הוסף</button><button class="x" data-a="favFood" data-v="${f.id}" aria-label="מועדף">☆</button></div>`).join('')}</div>` : '<div class="empty">מזונות שתוסיף יישמרו כאן לשימוש חוזר.</div>';
      S._foods = r.foods;
    });
  } else {
    b.innerHTML = `<form id="manF"><label class="f">שם המזון<input class="inp" name="name" required></label>
      <p class="mt" style="margin:10px 0 6px">ערכים ל-100 גרם (מהתווית):</p>
      <div class="grid2"><label class="f">קלוריות<input class="inp" name="kcal" type="number" step="0.1" min="0" required></label><label class="f">חלבון (ג')<input class="inp" name="protein" type="number" step="0.1" min="0" required></label>
      <label class="f">פחמימות (ג')<input class="inp" name="carbs" type="number" step="0.1" min="0" value="0"></label><label class="f">שומן (ג')<input class="inp" name="fat" type="number" step="0.1" min="0" value="0"></label></div>
      <label class="f" style="margin-top:10px">כמה גרם אכלת<input class="inp" name="grams" type="number" step="1" min="1" required></label>
      <button class="btn pri" style="width:100%;margin-top:12px">המשך לאישור</button></form><p class="mt" style="margin:8px 0 0">צילום תווית וזיהוי אוטומטי דורשים מודל ראייה — לא מחובר כרגע. אפשר להקליד מהתווית.</p>`;
    $('#manF').onsubmit = (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      S.draft = [{ name: f.name, grams: +f.grams, state: null, ask: [], options: [{ name: f.name, per100: { kcal: +f.kcal, protein: +f.protein, carbs: +f.carbs, fat: +f.fat }, source: 'ידני (תווית)' }], pick: 0 }];
      render();
    };
  }
}
function showOptions(opts, err) {
  const el = $('#sRes');
  el.innerHTML = (err ? `<p class="ask">${esc(err)}</p>` : '') + (opts.length ? `<div class="list" style="margin-top:8px">${opts.map((o, i) => `<div class="li"><div class="t"><b>${esc(o.name)}</b><small>${n0(o.per100.kcal)} קק"ל · ${n1(o.per100.protein)} ח' · ${n1(o.per100.carbs)} פ' · ${n1(o.per100.fat)} ש' ל-100 ג' · ${esc(o.source)}</small></div><button class="btn ghost sm" data-a="pickOpt" data-v="${i}">בחר</button></div>`).join('')}</div>` : (err ? '' : '<div class="empty">לא נמצאו תוצאות</div>'));
  S._opts = opts;
}
function renderDraft() {
  const el = $('#draft'); if (!el) return;
  let tot = { kcal: 0, protein: 0, carbs: 0, fat: 0 }, ready = true;
  el.innerHTML = `<h2>לפני שמירה — בדקו ואשרו</h2>${S.draft.map((it, i) => {
    const o = it.options[it.pick];
    if (!o || !it.grams || it.ask.length) ready = false;
    const v = o && it.grams ? ['kcal', 'protein', 'carbs', 'fat'].reduce((a, k) => ({ ...a, [k]: (o.per100[k] || 0) * it.grams / 100 }), {}) : null;
    if (v) Object.keys(tot).forEach((k) => { tot[k] += v[k]; });
    return `<div class="rev"><div class="h"><b>${esc(it.name)}</b><button class="x" data-a="dropDraft" data-v="${i}" aria-label="הסרה">✕</button></div>
      <div class="grid2"><label class="f">גרם<input class="inp" type="number" min="1" step="1" value="${it.grams ?? ''}" data-c="grams" data-i="${i}"></label>
      <label class="f">מצב הכנה<select class="inp" data-c="state" data-i="${i}"><option value="">—</option>${Object.entries(STATE_HE).map(([k, t]) => `<option value="${k}" ${it.state === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      ${it.ask.map((q) => `<div class="ask">${esc(q)}</div>`).join('')}${it.error ? `<div class="ask">${esc(it.error)}</div>` : ''}
      ${it.options.length ? `<label class="f" style="margin-top:8px">מקור הערכים<select class="inp" data-c="pick" data-i="${i}">${it.options.map((op, k) => `<option value="${k}" ${k === it.pick ? 'selected' : ''}>${esc(op.name)} — ${n0(op.per100.kcal)} קק"ל/100 ג' (${esc(op.source)})</option>`).join('')}</select></label>
        <div class="src">ל-100 גרם: ${n0(o.per100.kcal)} קק"ל · ${n1(o.per100.protein)} ג' חלבון · ${n1(o.per100.carbs)} ג' פחמימות · ${n1(o.per100.fat)} ג' שומן</div>
        ${v ? `<div class="calc"><div><b>${n1(v.kcal)}</b><span>קק"ל</span></div><div><b>${n1(v.protein)}</b><span>חלבון</span></div><div><b>${n1(v.carbs)}</b><span>פחמימות</span></div><div><b>${n1(v.fat)}</b><span>שומן</span></div></div>` : ''}`
        : `<p class="mt">לא נמצאו ערכים במקור אמין — אפשר לעבור ל"ידני / תווית" ולהקליד מהאריזה. לא מנחשים ערכים.</p>`}</div>`;
  }).join('')}
  <div class="row" style="margin:6px 2px 10px"><b>סה"כ</b><span class="sp"></span><b>${n0(tot.kcal)} קק"ל · ${n0(tot.protein)} ח'</b></div>
  <div class="grid2"><label class="f">ארוחה<select class="inp" id="dSlot"><option value="">לפי השעה</option>${Object.entries(SLOT_HE).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
  <label class="f">שעה<input class="inp" id="dTime" type="time" value="${new Date().toTimeString().slice(0, 5)}"></label></div>
  <label class="f" style="margin-top:8px">הערה<input class="inp" id="dNote" maxlength="200"></label>
  <div class="grid2" style="margin-top:12px"><button class="btn sec" data-a="cancelDraft">ביטול</button><button class="btn pri" data-a="saveDraft" ${ready ? '' : 'disabled'}>שמירה ביומן</button></div>
  ${ready ? '' : '<p class="mt" style="margin:8px 0 0">כדי לשמור: לענות על השאלות (כמות / מצב הכנה) ולבחור מקור ערכים לכל פריט.</p>'}`;
  el.querySelectorAll('[data-c]').forEach((inp) => {
    inp.onchange = async () => {
      const it = S.draft[+inp.dataset.i], c = inp.dataset.c;
      if (c === 'grams') { it.grams = +inp.value || null; it.ask = it.ask.filter((q) => !q.includes('גרם')); }
      if (c === 'pick') it.pick = +inp.value;
      if (c === 'state') {
        it.state = inp.value || null; it.ask = it.ask.filter((q) => !q.includes('מבושל'));
        if (it.query && it.state) { const r = await api('/api/fit/parse', { method: 'POST', body: { text: `${it.grams || 100} גרם ${it.match || it.name} ${STATE_HE[it.state].split(' ')[0]}` } }); const n = r.items[0]; if (n) { it.options = n.options; it.error = n.error; it.pick = n.options.length ? 0 : -1; } }
      }
      renderDraft();
    };
  });
}

// ---------------------------------------------------------------- אימונים
async function viewTrain(p) {
  const [d, pr] = await Promise.all([api('/api/fit/workouts'), api('/api/fit/progress')]);
  S._ex = d.exercises;
  if (p.get('new') && !S.wo) S.wo = { title: '', groups: [], day: todayISO(), start: new Date().toTimeString().slice(0, 5), end: '', notes: '', sets: [{ exercise: '', weight: '', reps: '', rest_sec: '' }] };
  app.innerHTML = `${top('אימונים', `${d.workouts.length ? d.workouts.length + ' אימונים מתועדים' : 'עוד אין אימונים'}`, moreBtn)}
  ${S.wo ? '<section class="card" id="woForm"></section>' : '<button class="btn pri" style="width:100%;margin-bottom:14px" data-a="newWo">+ אימון חדש</button>'}
  ${pr.exercises.length ? `<section class="card"><h2>התקדמות לפי תרגיל</h2><div class="list">${pr.exercises.slice(0, 12).map((x) => `<div class="li"><div class="t"><b>${esc(x.exercise)}</b><small>${x.pr ? `שיא: ${n1(x.pr.weight)} ק"ג × ${x.pr.reps}` : ''} · ${x.sessions} אימונים</small></div>${spark(x.series.map((s) => s.e1rm))}<span class="pill ${x.trend === 'משתפר' ? 'g' : x.trend === 'תקוע' ? 'a' : 'm'}">${x.trend}</span></div>`).join('')}</div>
    <p class="mt" style="margin:8px 0 0">המגמה נמדדת על פני כמה אימונים (כוח משוער לחזרה אחת) — אימון בודד בלי שיפור זה טבעי.</p></section>` : ''}
  <section>${d.workouts.map((w) => `<div class="card"><div class="row"><b style="flex:1">${esc(w.title)}</b><span class="mt">${heDate(w.day)}</span></div>
    ${w.groups.length ? `<div class="chips" style="margin:8px 0">${w.groups.map((g) => `<span class="pill m">${esc(g)}</span>`).join('')}</div>` : ''}
    <div class="list">${Object.entries(w.sets.reduce((a, s) => ((a[s.exercise] = a[s.exercise] || []).push(s), a), {})).map(([ex, ss]) => `<div class="li"><div class="t"><b>${esc(ex)}</b><small>${ss.map((s) => `${n1(s.weight)}×${s.reps ?? '—'}`).join(' · ')}</small></div></div>`).join('')}</div>
    <div class="row mt" style="margin-top:6px"><span>${w.minutes ? n0(w.minutes) + ' דק\' · ' : ''}נפח ${n0(w.volume)} ק"ג${w.notes ? ' · ' + esc(w.notes) : ''}</span><span class="sp"></span><button class="link" data-a="editWo" data-v="${w.id}">עריכה</button><button class="link" style="color:var(--red);margin-inline-start:10px" data-a="delWo" data-v="${w.id}">מחיקה</button></div></div>`).join('') || '<div class="empty">אימונים שתתעד יופיעו כאן עם השוואה לאימון הקודם.</div>'}</section>`;
  if (S.wo) renderWo();
}
function renderWo() {
  const w = S.wo, el = $('#woForm');
  el.innerHTML = `<h2>${w.id ? 'עריכת אימון' : 'אימון חדש'}</h2>
  <label class="f">שם האימון<input class="inp" data-w="title" value="${esc(w.title)}" placeholder="למשל: חזה ויד אחורית"></label>
  <div class="chips" style="margin:10px 0">${GROUPS.map((g) => `<button class="chip ${w.groups.includes(g) ? 'on' : ''}" data-a="grp" data-v="${g}">${g}</button>`).join('')}</div>
  <div class="grid3"><label class="f">תאריך<input class="inp" type="date" data-w="day" value="${w.day}"></label><label class="f">התחלה<input class="inp" type="time" data-w="start" value="${w.start || ''}"></label><label class="f">סיום<input class="inp" type="time" data-w="end" value="${w.end || ''}"></label></div>
  <p class="mt" style="margin:12px 0 6px">תרגיל · משקל (ק"ג) · חזרות</p>
  <datalist id="exl">${(S._ex || []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
  ${w.sets.map((s, i) => `<div class="set"><input class="inp" list="exl" data-s="exercise" data-i="${i}" value="${esc(s.exercise)}" placeholder="לחיצת חזה"><input class="inp" type="number" step="0.5" min="0" data-s="weight" data-i="${i}" value="${s.weight ?? ''}" placeholder="ק&quot;ג"><input class="inp" type="number" min="0" data-s="reps" data-i="${i}" value="${s.reps ?? ''}" placeholder="חזרות"><button class="x" data-a="delSet" data-v="${i}" aria-label="מחיקת סט">✕</button></div>`).join('')}
  <div class="row"><button class="btn ghost sm" data-a="addSet">+ סט</button><button class="btn ghost sm" data-a="dupSet">+ עוד סט לאותו תרגיל</button></div>
  <label class="f" style="margin-top:10px">מנוחה בין סטים (שניות)<input class="inp" type="number" min="0" step="15" data-w="rest" value="${w.rest ?? ''}"></label>
  <label class="f" style="margin-top:10px">הערות<input class="inp" data-w="notes" value="${esc(w.notes || '')}"></label>
  <div class="grid2" style="margin-top:12px"><button class="btn sec" data-a="cancelWo">ביטול</button><button class="btn pri" data-a="saveWo">שמירה</button></div>`;
  el.querySelectorAll('[data-w]').forEach((i) => { i.oninput = () => { w[i.dataset.w] = i.value; }; });
  el.querySelectorAll('[data-s]').forEach((i) => { i.oninput = () => { w.sets[+i.dataset.i][i.dataset.s] = i.value; }; });
}

// ---------------------------------------------------------------- Coach
async function viewCoach() {
  const r = await api('/api/fit/coach');
  const sug = ['כמה חלבון חסר לי?', 'מה כדאי לי לאכול עכשיו?', 'כמה קלוריות הוצאתי היום?', 'איך התקדמתי באימונים?', 'כמה צעדים עשיתי?', 'איך ישנתי?'];
  app.innerHTML = `${top('AI Coach', r.ai.status === 'connected' ? 'מחובר למודל AI · עונה רק מהנתונים שלך' : 'מנוע כללים · עונה מהנתונים שלך (מודל AI לא מחובר)', moreBtn)}
  <div class="chat" id="chat">${r.messages.length ? r.messages.map(msgHTML).join('') : `<div class="msg c">היי! אני מכיר את הנתונים שלך — ארוחות, אימונים, מדידות ופעילות. אפשר לשאול אותי כל דבר על היום, על השבוע או על ההתקדמות.</div>`}</div>
  <div class="chips" style="margin-bottom:10px">${sug.map((s) => `<button class="chip" data-a="ask" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <form class="composer" id="askF"><input class="inp" name="q" placeholder="שאלו את המאמן…" autocomplete="off" required><button class="btn pri sm">שלח</button></form>`;
  $('#askF').onsubmit = (e) => { e.preventDefault(); const q = new FormData(e.target).get('q'); e.target.reset(); ask(q); };
  window.scrollTo(0, document.body.scrollHeight);
}
const msgHTML = (m) => `<div class="msg ${m.role === 'user' ? 'u' : 'c'}">${esc(m.text)}${m.role !== 'user' && m.meta?.used?.length ? `<span class="used">מבוסס על: ${m.meta.used.map(esc).join(' · ')}</span>` : ''}</div>`;
async function ask(q) {
  const chat = $('#chat'); chat.insertAdjacentHTML('beforeend', msgHTML({ role: 'user', text: q }) + '<div class="msg c" id="typing">…</div>');
  window.scrollTo(0, document.body.scrollHeight);
  try { const r = await api('/api/fit/coach', { method: 'POST', body: { q } }); $('#typing').outerHTML = msgHTML({ role: 'coach', text: r.answer + (r.question ? '\n\n' + r.question : ''), meta: { used: r.used } }); } catch { $('#typing')?.remove(); }
  window.scrollTo(0, document.body.scrollHeight);
}

// ---------------------------------------------------------------- עוד: מדידות · היסטוריה · סיכומים · חיבורים · הגדרות
function viewMore() {
  const s = S.me.sources;
  app.innerHTML = `${top('עוד')}
  <section class="card menu">
    <a href="#/measures"><span>מדידות והתקדמות גופנית</span><small>›</small></a>
    <a href="#/summary"><span>סיכום שבועי ותקופתי</span><small>›</small></a>
    <a href="#/history"><span>היסטוריה ויומן</span><small>›</small></a>
    <a href="#/connect"><span>חיבורים</span><small><i class="st ${s.whoop.status === 'connected' ? 'on' : ''}"></i>WHOOP · <i class="st ${s.apple.status === 'receiving' ? 'on' : ''}"></i>Apple Health</small></a>
    <a href="#/settings"><span>פרופיל, יעדים והגדרות</span><small>›</small></a>
  </section>`;
}
async function viewMeasures() {
  const r = await api('/api/fit/measures');
  const ms = r.measures, L = { weight: 'משקל', belly: 'בטן', waist: 'מותניים', chest: 'חזה', arm_r: 'יד ימין', arm_l: 'יד שמאל', leg_r: 'רגל ימין', leg_l: 'רגל שמאל' };
  const first = ms[0], last = ms[ms.length - 1];
  app.innerHTML = `${top('מדידות', r.next_due ? `מדידה הבאה מומלצת: ${heDate(r.next_due)}` : '', '<a class="ib" href="#/more" aria-label="חזרה"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>')}
  <section class="card"><h2>משקל לאורך זמן</h2>${lineChart(ms.filter((m) => m.weight).map((m) => ({ d: m.day, v: +m.weight })), 'משקל')}</section>
  ${first && last && first !== last ? `<section class="card"><h2>שינוי מהמדידה הראשונה</h2><div class="list">${Object.keys(L).filter((k) => first[k] != null && last[k] != null).map((k) => { const df = last[k] - first[k]; return `<div class="li"><div class="t"><b>${L[k]}</b><small>${n1(first[k])} ← ${n1(last[k])}</small></div><div class="v ${df < 0 ? 'trend-up' : ''}">${df > 0 ? '+' : ''}${n1(df)}</div></div>`; }).join('')}</div></section>` : ''}
  <section class="card"><h2>מדידה חדשה</h2><form id="mF"><div class="grid2">${Object.entries(L).map(([k, t]) => `<label class="f">${t}${k === 'weight' ? ' (ק"ג)' : ' (ס"מ)'}<input class="inp" name="${k}" type="number" step="0.1" min="0"></label>`).join('')}</div>
    <label class="f" style="margin-top:10px">תמונת התקדמות (לא חובה)<input class="inp" name="photo" type="file" accept="image/*"></label>
    <label class="f" style="margin-top:10px">הערה<input class="inp" name="note" maxlength="200"></label><button class="btn pri" style="width:100%;margin-top:12px">שמירת מדידה</button></form></section>
  <section class="card"><h2>כל המדידות</h2><div class="list">${ms.slice().reverse().map((m) => `<div class="li"><div class="t"><b>${heDate(m.day)}</b><small>${Object.keys(L).filter((k) => m[k] != null).map((k) => `${L[k]} ${n1(m[k])}`).join(' · ')}${m.note ? ' · ' + esc(m.note) : ''}${m.photo ? ' · 📷' : ''}</small></div>
    ${m.photo ? `<button class="link" data-a="photo" data-v="${m.id}">תמונה</button>` : ''}<button class="x" data-a="delMeasure" data-v="${m.id}" aria-label="מחיקה">✕</button></div>`).join('')}</div></section>`;
  $('#mF').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), body = {};
    for (const [k, v] of f.entries()) if (v !== '' && k !== 'photo') body[k] = k === 'note' ? v : +v;
    const file = f.get('photo'); if (file && file.size) body.photo = await shrink(file);
    const r2 = await api('/api/fit/measures', { method: 'POST', body, queue: !body.photo });
    if (!r2.queued) toast('המדידה נשמרה'); render();
  };
}
function shrink(file) {
  return new Promise((res) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1080 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.8)); }; const fr = new FileReader(); fr.onload = () => { img.src = fr.result; }; fr.readAsDataURL(file); });
}
async function viewSummary() {
  const [w, p] = await Promise.all([api('/api/fit/week'), api('/api/fit/period')]);
  const L = { weight: 'משקל', belly: 'בטן', waist: 'מותניים', chest: 'חזה', arm_r: 'יד ימין', arm_l: 'יד שמאל', leg_r: 'רגל ימין', leg_l: 'רגל שמאל' };
  app.innerHTML = `${top('סיכומים', `${heDate(w.from)} – ${heDate(w.to)}`, '<a class="ib" href="#/more" aria-label="חזרה"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>')}
  <section class="card"><h2>השבוע</h2><div class="kv"><div><span>ממוצע קלוריות (${w.logged_days} ימים מתועדים)</span><b>${n0(w.avg.kcal)}</b></div><div><span>ממוצע חלבון</span><b>${n0(w.avg.protein)} ג'</b></div>
    <div><span>אימונים</span><b>${w.workouts}</b></div><div><span>ממוצע צעדים</span><b>${n0(w.avg_steps)}</b></div></div>
    ${w.improving.length ? `<p style="margin:12px 0 0">משתפר ב: ${w.improving.map(esc).join(', ')}</p>` : ''}${w.points.map((x) => `<p class="mt" style="margin:8px 0 0">• ${esc(x)}</p>`).join('')}</section>
  <section class="card"><h2>קלוריות בשבוע</h2>${lineChart(w.days.filter((x) => x.kcal).map((x) => ({ d: x.day, v: x.kcal })), 'קלוריות')}</section>
  ${Object.keys(p.diff).length ? `<section class="card"><h2>מאז ההתחלה (${heDate(p.first.day)})</h2><div class="list">${Object.entries(p.diff).map(([k, v]) => `<div class="li"><div class="t"><b>${L[k]}</b></div><div class="v">${v > 0 ? '+' : ''}${n1(v)}</div></div>`).join('')}</div></section>` : ''}
  ${p.nutrition_by_month.length ? `<section class="card"><h2>לפי חודש</h2><div class="list">${p.nutrition_by_month.map((m) => `<div class="li"><div class="t"><b>${m.mon.split('-').reverse().join('/')}</b><small>${m.days} ימים מתועדים · ${(p.workouts_by_month.find((x) => x.mon === m.mon) || { n: 0 }).n} אימונים</small></div><div class="v">${n0(m.kcal)}<small>${n0(m.protein)} ג' חלבון ביום</small></div></div>`).join('')}</div></section>` : ''}`;
}
async function viewHistory(p) {
  const day = p.get('d') || todayISO();
  const [h, ds] = await Promise.all([api('/api/fit/history?day=' + day), api('/api/fit/days')]);
  app.innerHTML = `${top('היסטוריה', heDate(day), '<a class="ib" href="#/more" aria-label="חזרה"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>')}
  <section class="card"><label class="f">בחרו תאריך<input class="inp" type="date" id="hD" value="${day}" max="${todayISO()}"></label>
    ${ds.days.length ? `<div class="chips" style="margin-top:10px">${ds.days.slice(0, 14).map((d) => `<a class="chip ${d === day ? 'on' : ''}" href="#/history?d=${d}">${d.slice(5).split('-').reverse().join('.')}</a>`).join('')}</div>` : ''}</section>
  <section class="card"><h2>תזונה · ${n0(h.intake.kcal)} קק"ל · ${n0(h.intake.protein)} ג' חלבון</h2>${h.meals.length ? `<div class="list">${h.meals.flatMap((m) => m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${esc(m.time || '')} · ${n1(i.grams)} ג'</small></div><div class="v">${n0(i.kcal)}</div></div>`)).join('')}</div>` : '<p class="mt">אין ארוחות.</p>'}
    <button class="btn ghost sm" style="margin-top:10px" data-a="openDay" data-v="${day}">פתיחת היום לעריכה</button></section>
  <section class="card"><h2>אימונים</h2>${h.workouts.length ? h.workouts.map((w) => `<p style="margin:4px 0"><b>${esc(w.title)}</b> · ${w.sets.length} סטים · נפח ${n0(w.volume)} ק"ג</p>`).join('') : '<p class="mt">אין אימונים.</p>'}</section>
  <section class="card"><h2>פעילות מחוברת</h2>${h.activity.length ? h.activity.map((a) => `<p style="margin:4px 0">${esc({ steps: 'צעדים', active_kcal: 'קלוריות פעילות', workout: 'אימון', weight: 'משקל', resting_hr: 'דופק במנוחה', sleep: 'שינה (שעות)', recovery: 'התאוששות %', strain: 'Strain', day_kcal: 'הוצאה יומית לפי WHOOP' }[a.kind] || a.kind)}: <b>${n1(a.value)}</b> <span class="mt">· ${a.source === 'whoop' ? 'WHOOP' : 'Apple Health'}</span></p>`).join('') : '<p class="mt">לא התקבלו נתונים מחוברים ביום הזה.</p>'}</section>`;
  $('#hD').onchange = (e) => { location.hash = '#/history?d=' + e.target.value; };
}
async function viewConnect(p) {
  const s = await api('/api/fit/sources');
  if (p.get('whoop') === 'ok') toast('WHOOP חובר והנתונים סונכרנו');
  if (p.get('whoop') === 'failed' || p.get('whoop') === 'denied') toast('החיבור ל-WHOOP לא הושלם');
  const W = s.whoop, Ap = s.apple;
  app.innerHTML = `${top('חיבורים', 'רק נתונים שהתקבלו בפועל מוצגים', '<a class="ib" href="#/more" aria-label="חזרה"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>')}
  <section class="card"><div class="row"><h2 style="margin:0;flex:1">WHOOP</h2><span class="pill ${W.status === 'connected' ? 'g' : 'm'}">${{ connected: 'מחובר', not_connected: 'לא מחובר', not_configured: 'לא מוגדר בשרת' }[W.status]}</span></div>
    ${W.status === 'connected' ? `<p class="mt">סנכרון אחרון: ${esc(W.last_sync || '—')}${W.last_error ? ' · ' + esc(W.last_error) : ''}</p><div class="row"><button class="btn ghost sm" data-a="whoopSync">סנכרון עכשיו</button><button class="link" style="color:var(--red)" data-a="whoopOff">ניתוק</button></div>`
      : W.status === 'not_connected' ? '<a class="btn pri sm" href="/api/fit/whoop/connect">חיבור ל-WHOOP</a><p class="mt">תועבר לדף ההתחברות הרשמי של WHOOP ותאשר אילו נתונים לשתף.</p>'
        : `<p class="mt">כדי לחבר צריך פעם אחת ליצור אפליקציה בפורטל המפתחים של WHOOP ולהגדיר בשרת ${esc(W.needs)}.</p>`}
    <p class="mt" style="margin:8px 0 0">מקבל: אימונים וקלוריות באימון, דופק, שינה, התאוששות ו-Strain.</p></section>
  <section class="card"><div class="row"><h2 style="margin:0;flex:1">Apple Health</h2><span class="pill ${Ap.status === 'receiving' ? 'g' : 'm'}">${Ap.status === 'receiving' ? `מקבל נתונים · ${Ap.records} רשומות` : 'לא מחובר'}</span></div>
    <p class="mt">${esc(Ap.healthkit_direct)}. במקום זה יש שתי דרכים שעובדות:</p>
    <p style="margin:12px 0 4px"><b>1. סנכרון יומי אוטומטי (קיצור דרך באייפון)</b></p>
    <ol class="steps"><li>פתחו את אפליקציית <b>קיצורים</b> ← אוטומציה ← שעה ביום (למשל 22:00).</li><li>הוסיפו "מצא דגימות בריאות": צעדים, אנרגיה פעילה, משקל — של היום.</li><li>הוסיפו "קבל תוכן של כתובת URL": שיטה POST, גוף JSON עם השדות <code>steps</code>, <code>active_kcal</code>, <code>weight</code>.</li><li>הכתובת האישית שלכם:</li></ol>
    <div class="code" id="ingUrl">${esc(s.ingest_url)}</div><div class="row" style="margin-top:8px"><button class="btn ghost sm" data-a="copyUrl">העתקה</button><button class="link" data-a="rotate">יצירת כתובת חדשה</button></div>
    ${Ap.shortcut ? `<p class="mt">קליטה אחרונה מקיצור הדרך: ${esc(Ap.shortcut.last)}</p>` : ''}
    <p style="margin:14px 0 4px"><b>2. ייבוא קובץ מאפליקציית Health</b></p>
    <p class="mt" style="margin:0 0 8px">אפליקציית Health ← תמונת הפרופיל ← ייצוא כל נתוני הבריאות ← שמירה בקבצים, ואז לבחור את הקובץ כאן:</p>
    <input class="inp" type="file" id="apF" accept=".zip,.xml"><div id="apR" class="mt"></div></section>
  <section class="card"><h2>מאגרי תזונה</h2><p class="mt" style="margin:0">USDA FoodData Central (ערכים ל-100 גרם) · Open Food Facts (ברקודים). אם החיפוש מחזיר "לא זמין" — הגישה לאתר עוד לא אושרה בשרת.</p></section>`;
  $('#apF').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; $('#apR').textContent = 'מעבד את הקובץ… (קובץ גדול יכול לקחת דקה)';
    try { const r = await api('/api/fit/apple/import', { method: 'POST', body: f, raw: true }); $('#apR').textContent = `נקלטו ${r.days} ימים, ${r.workouts} אימונים, ${r.weights} מדידות משקל (מ-${r.since}).`; } catch { $('#apR').textContent = ''; }
  };
}
async function viewSettings() {
  const p = S.me.profile, t = p.targets;
  app.innerHTML = `${top('פרופיל ויעדים', '', '<a class="ib" href="#/more" aria-label="חזרה"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>')}
  <form id="pF"><section class="card"><h2>פרטים</h2><div class="grid2">
    <label class="f">גיל<input class="inp" name="age" type="number" min="10" max="100" value="${p.age}"></label><label class="f">גובה (ס"מ)<input class="inp" name="height_cm" type="number" min="100" max="250" value="${p.height_cm}"></label>
    <label class="f">מין<select class="inp" name="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>זכר</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>נקבה</option></select></label>
    <label class="f">אימונים בשבוע<input class="inp" name="workouts_per_week" type="number" min="0" max="14" value="${p.workouts_per_week}"></label></div>
    <p class="mt" style="margin:10px 0 0">המשקל מתעדכן מהמדידות. לתיקון מדידה התחלתית — במסך המדידות.</p></section>
  <section class="card"><h2>יעדים יומיים</h2><div class="grid2">
    <label class="f">קלוריות מינימום<input class="inp" name="kcal_min" type="number" value="${t.kcal_min}"></label><label class="f">קלוריות מקסימום<input class="inp" name="kcal_max" type="number" value="${t.kcal_max}"></label>
    <label class="f">חלבון (ג')<input class="inp" name="protein" type="number" value="${t.protein}"></label><label class="f">פחמימות (ג')<input class="inp" name="carbs" type="number" value="${t.carbs}"></label>
    <label class="f">שומן (ג')<input class="inp" name="fat" type="number" value="${t.fat}"></label></div>
    <p class="mt" style="margin:10px 0 0">המערכת לא משנה יעדים לבד — רק אתה.</p></section>
  <button class="btn pri" style="width:100%">שמירה</button></form>
  <section class="card" style="margin-top:14px"><h2>המטרות שלך</h2>${p.goals.map((g) => `<p style="margin:4px 0">• ${esc(g)}</p>`).join('')}</section>
  <section class="card"><h2>גיבוי וייצוא</h2><div class="row"><a class="btn ghost sm" href="/api/fit/export.json">גיבוי מלא (JSON)</a><a class="btn ghost sm" href="/api/fit/export/meals.csv">ארוחות (CSV)</a></div></section>
  <button class="btn sec" style="width:100%" data-a="logout">יציאה</button>`;
  $('#pF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const body = { age: +f.age, height_cm: +f.height_cm, sex: f.sex, workouts_per_week: +f.workouts_per_week, targets: { kcal_min: +f.kcal_min, kcal_max: +f.kcal_max, protein: +f.protein, carbs: +f.carbs, fat: +f.fat } };
    S.me.profile = await api('/api/fit/profile', { method: 'PUT', body }); toast('נשמר');
  };
}

// ---------------------------------------------------------------- פעולות
const A = {
  authMode: (b, v) => showAuth(v),
  goToday: () => { S.day = todayISO(); render(); },
  day: (b, v) => { const nd = shift(S.day, +v); if (nd <= todayISO()) { S.day = nd; render(); } },
  openDay: (b, v) => { S.day = v; location.hash = '#/food'; },
  foodMode: (b, v) => { location.hash = '#/food?m=' + v; },
  pickOpt: (b, v) => { const o = S._opts[+v]; S.draft = [{ name: o.name, grams: 100, state: null, ask: [], options: [o], pick: 0 }]; render(); },
  useFood: (b, v) => { const f = S._foods.find((x) => x.id === +v); S.draft = [{ name: f.name, grams: 100, state: f.state, ask: [], options: [{ name: f.name, per100: f.per100, source: f.source, source_ref: f.source_ref }], pick: 0 }]; render(); },
  favFood: async (b, v) => { await api(`/api/fit/foods/${v}/favorite`, { method: 'POST' }); renderAdd('saved'); },
  dropDraft: (b, v) => { S.draft.splice(+v, 1); if (!S.draft.length) S.draft = null; render(); },
  cancelDraft: () => { S.draft = null; render(); },
  saveDraft: async (b) => {
    b.disabled = true;
    const items = S.draft.map((it) => { const o = it.options[it.pick]; return { name: it.match && o.source !== 'ידני (תווית)' ? `${it.match}${it.state ? ' ' + STATE_HE[it.state].split(' ')[0] : ''}` : it.name, grams: +it.grams, state: it.state, per100: o.per100, source: o.source, source_ref: o.source_ref, brand: o.brand }; });
    const r = await api('/api/fit/meals', { method: 'POST', body: { items, day: S.day, time: $('#dTime').value || null, slot: $('#dSlot').value || null, note: $('#dNote').value || null }, queue: true }).catch(() => null);
    if (r) { S.draft = null; if (!r.queued) toast(`נשמר ביומן · ${Math.round(r.total.kcal)} קק"ל`); render(); } else b.disabled = false;
  },
  editItem: async (b, v) => { const [id, g] = v.split('|'); const ng = prompt('כמה גרם?', g); if (ng && +ng > 0) { await api('/api/fit/items/' + id, { method: 'PATCH', body: { grams: +ng } }); render(); } },
  delItem: async (b, v) => { if (confirm('למחוק את הפריט?')) { await api('/api/fit/items/' + v, { method: 'DELETE' }); render(); } },
  newWo: () => { location.hash = '#/train?new=1'; },
  grp: (b, v) => { const g = S.wo.groups; const i = g.indexOf(v); if (i >= 0) g.splice(i, 1); else g.push(v); renderWo(); },
  addSet: () => { S.wo.sets.push({ exercise: '', weight: '', reps: '' }); renderWo(); },
  dupSet: () => { const l = S.wo.sets[S.wo.sets.length - 1] || {}; S.wo.sets.push({ exercise: l.exercise || '', weight: l.weight || '', reps: l.reps || '' }); renderWo(); },
  delSet: (b, v) => { S.wo.sets.splice(+v, 1); renderWo(); },
  cancelWo: () => { S.wo = null; location.hash = '#/train'; render(); },
  editWo: async (b, v) => { const w = (await api('/api/fit/workouts')).workouts.find((x) => x.id === +v); S.wo = { id: w.id, title: w.title, groups: w.groups, day: w.day, start: (w.start || '').slice(11, 16), end: (w.end || '').slice(11, 16), notes: w.notes, rest: w.sets[0]?.rest_sec ?? '', sets: w.sets.map((s) => ({ ...s })) }; render(); },
  saveWo: async (b) => {
    const w = S.wo, toT = (t) => (t ? `${w.day}T${t}` : null);
    const body = { title: w.title || null, day: w.day, start: toT(w.start), end: toT(w.end), groups: w.groups, notes: w.notes || null,
      sets: w.sets.filter((s) => (s.exercise || '').trim()).map((s) => ({ exercise: s.exercise.trim(), weight: s.weight === '' ? null : +s.weight, reps: s.reps === '' ? null : +s.reps, rest_sec: w.rest ? +w.rest : null })) };
    if (!body.sets.length && !body.title) { toast('הוסיפו לפחות תרגיל אחד'); return; }
    b.disabled = true;
    const r = await api(w.id ? '/api/fit/workouts/' + w.id : '/api/fit/workouts', { method: w.id ? 'PUT' : 'POST', body, queue: !w.id }).catch(() => null);
    if (!r) { b.disabled = false; return; }
    S.wo = null;
    const better = (r.compare || []).filter((c) => c.improved).map((c) => `${c.exercise}: ${c.previous.weight}×${c.previous.reps} ← ${c.current.weight}×${c.current.reps}`);
    if (!r.queued) toast(better.length ? 'שיפור! ' + better.join(' · ') : 'האימון נשמר');
    location.hash = '#/train'; render();
  },
  delWo: async (b, v) => { if (confirm('למחוק את האימון?')) { await api('/api/fit/workouts/' + v, { method: 'DELETE' }); render(); } },
  ask: (b, v) => ask(v),
  delMeasure: async (b, v) => { if (confirm('למחוק את המדידה?')) { await api('/api/fit/measures/' + v, { method: 'DELETE' }); render(); } },
  photo: async (b, v) => { const r = await api(`/api/fit/measures/${v}/photo`); const w = window.open(); if (w) w.document.write(`<img src="${r.photo}" style="max-width:100%">`); },
  whoopSync: async (b) => { b.disabled = true; const r = await api('/api/fit/whoop/sync', { method: 'POST' }); toast(r.ok ? 'סונכרן' : r.error); render(); },
  whoopOff: async () => { if (confirm('לנתק את WHOOP?')) { await api('/api/fit/whoop', { method: 'DELETE' }); S.me = await api('/api/fit/me'); render(); } },
  copyUrl: async () => { try { await navigator.clipboard.writeText($('#ingUrl').textContent); toast('הועתק'); } catch { toast('סמנו והעתיקו ידנית'); } },
  rotate: async () => { if (confirm('הכתובת הישנה תפסיק לעבוד. להמשיך?')) { await api('/api/fit/apple/token/rotate', { method: 'POST' }); render(); } },
  logout: async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); S.me = null; showAuth(); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const f = A[b.dataset.a]; if (f) { e.preventDefault(); f(b, b.dataset.v); }
});

// ---------------------------------------------------------------- ניתוב
const VIEWS = { home: viewHome, food: viewFood, train: viewTrain, coach: viewCoach, more: viewMore, measures: viewMeasures, summary: viewSummary, history: viewHistory, connect: viewConnect, settings: viewSettings };
const TAB = { measures: 'more', summary: 'more', history: 'more', connect: 'more', settings: 'more' };
async function render() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [route, qs] = h.split('?');
  const v = VIEWS[route] ? route : 'home';
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (TAB[v] || v)));
  try { await VIEWS[v](new URLSearchParams(qs || '')); } catch (e) { if (e.message !== 'auth') console.error(e); }
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
async function boot() {
  try { S.me = await api('/api/fit/me'); } catch { return; }
  $('#tabs').hidden = false;
  await render();
  setTimeout(() => $('#splash').classList.add('out'), 150);
  queueFlush();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/fit/sw.js', { scope: '/fit/' }).catch(() => {});
boot();
