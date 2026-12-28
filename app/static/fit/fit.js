// MY FIT — כושר, תזונה והתאוששות (PWA).
// שני מצבים עם אותו ממשק: מקומי (window.MYFIT_LOCAL — הכל נשמר באייפון, local.js) או שרת (API של P1 עם התחברות).
const LOCAL = !!window.MYFIT_LOCAL;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (x) => (x == null || isNaN(x) ? '—' : Math.round(x).toLocaleString('he-IL'));
const n1 = (x) => (x == null || isNaN(x) ? '—' : (Math.round(x * 10) / 10).toLocaleString('he-IL'));
const rg = (a, b) => `<bdi dir="ltr">${n0(a)}–${n0(b)}</bdi>`;
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const todayISO = () => isoOf(new Date());
const shift = (d, k) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + k); return isoOf(t); };
const heDate = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00:00').toLocaleDateString('he-IL', o);
const shortDate = (d) => d.slice(5).split('-').reverse().join('.');
const hm = (t = new Date()) => `${pad(t.getHours())}:${pad(t.getMinutes())}`;
const localISO = (t) => `${isoOf(t)}T${hm(t)}`;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { me: null, day: todayISO(), draft: null, coachBusy: false };
const STATE_HE = { cooked: 'מבושל', roasted: 'צלוי / אפוי', fried: 'מטוגן', raw: 'יבש / לא מבושל' };
const SLOT_HE = { breakfast: 'בוקר', lunch: 'צהריים', dinner: 'ערב', snack: 'נשנוש' };
const SRC_HE = { whoop: 'WHOOP', apple: 'Apple Health', manual: 'הזנה ידנית' };
const GROUPS = ['חזה', 'גב', 'כתפיים', 'יד קדמית', 'יד אחורית', 'רגליים', 'ישבן', 'בטן', 'כל הגוף'];
const COMMON_EX = ['לחיצת חזה', 'לחיצת חזה בשיפוע', 'פרפר', 'מתח', 'משיכת פולי עליון', 'חתירה בכבל', 'חתירה במוט', 'לחיצת כתפיים', 'הרחקה לצדדים', 'כפיפת מרפק', 'פשיטת מרפק בכבל', 'סקוואט', 'לחיצת רגליים', 'דדליפט רומני', 'פשיטת ברכיים', 'כפיפת ברכיים', 'מכרעים', 'פלאנק'];
const MET = {
  weight: ['משקל', 'ק"ג', 'var(--ink2)'], kcal: ['קלוריות', 'קק"ל', 'var(--kcal)'], protein: ['חלבון', "ג'", 'var(--prot)'], tdee: ['הוצאה משוערת', 'קק"ל', 'var(--carb)'],
  steps: ['צעדים', '', 'var(--kcal)'], recovery: ['התאוששות', '%', 'var(--good)'], sleep: ['שינה', 'שעות', 'var(--sleep)'], strain: ['Strain', '', 'var(--carb)'],
  resting_hr: ['דופק במנוחה', 'bpm', 'var(--fat)'], hrv: ['HRV', 'ms', 'var(--prot)'], volume: ['נפח אימונים', 'ק"ג', 'var(--ink2)'],
};
const RANGES = [[7, 'שבוע'], [30, 'חודש'], [90, '3 ח׳'], [180, 'חצי שנה'], [365, 'שנה']];

// ---------------------------------------------------------------- אייקונים
const ICONS = {
  back: '<path d="M9 6l6 6-6 6"/>', fwd: '<path d="M15 6l-6 6 6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>', walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6-2.5-2.5L11 8l3 3 3 1M9 12l-2 3"/>',
  fire: '<path d="M12 21c4 0 6.5-2.6 6.5-6.3 0-3.7-3-6.2-4.5-9.7-1 2.6-2.5 3.7-3.7 4.7C8.9 11 7 12.6 7 15c0 3.4 2 6 5 6z"/>', pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  dumbbell: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>', food: '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v6M5 3v6M17 3c-2 0-3 3-3 6s1 4 3 4v8"/>',
  spark: '<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/>', send: '<path d="M4 12 20 4l-6 16-3-7z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  chart: '<path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>', db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>', out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', img: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20 16l-5-5-8 8"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// ---------------------------------------------------------------- משוב: הודעה קצרה, וי של הצלחה, חלון תחתון
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), 3200); }
function celebrate(text, sub = '') {
  const el = document.createElement('div');
  el.className = 'cele';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="cele-c"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg><b>${esc(text)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), reduce ? 700 : 1100);
  setTimeout(() => el.remove(), reduce ? 900 : 1400);
}
function sheet(title, html, onMount) {
  const el = document.createElement('div');
  el.className = 'sheet';
  el.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet-p" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div>
    <div class="sheet-h"><h3>${esc(title)}</h3><button class="ib sm" data-close aria-label="סגירה">${ic('x')}</button></div><div class="sheet-b">${html}</div></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
  const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 260); };
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  onMount?.($('.sheet-b', el), close);
  return close;
}
function countUp(root = app) {
  $$('[data-count]', root).forEach((el) => {
    const to = +el.dataset.count;
    if (reduce || !isFinite(to)) { el.textContent = n0(to); return; }
    const t0 = performance.now(), dur = 750;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = n0(to * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

// ---------------------------------------------------------------- תקשורת: מנוע מקומי או שרת (+ תור בלי רשת במצב שרת)
let _local = null;
async function api(url, opt = {}) {
  if (LOCAL) {
    _local ||= await import('./local.js');
    try { return await _local.handle(url, { method: opt.method || 'GET', body: opt.body }); } catch (e) { toast(e.detail || 'שגיאה'); throw e; }
  }
  const o = { method: opt.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opt.body !== undefined) { if (opt.raw) o.body = opt.body; else { o.body = JSON.stringify(opt.body); o.headers['Content-Type'] = 'application/json'; } }
  let r;
  try { r = await fetch(url, o); } catch (e) {
    if (opt.queue) { queuePush(url, o.method, opt.body); toast('אין רשת — נשמר במכשיר ויישלח כשהרשת תחזור'); return { queued: true }; }
    toast('אין חיבור לשרת. נסו שוב בעוד רגע'); throw e;
  }
  if (r.status === 401) { showAuth(); throw new Error('auth'); }
  const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
  if (!r.ok) { const d = data && data.detail; toast(typeof d === 'string' ? d : Array.isArray(d) ? 'יש שדה לא תקין: ' + (d[0]?.loc?.slice(-1)[0] || '') : 'שגיאה'); throw new Error(String(r.status)); }
  return data;
}
const QK = 'myfit.queue';
function queuePush(url, method, body) { try { const q = JSON.parse(localStorage.getItem(QK) || '[]'); q.push({ url, method, body, t: Date.now() }); localStorage.setItem(QK, JSON.stringify(q)); } catch { /* */ } }
async function queueFlush() {
  if (LOCAL) return;
  let q; try { q = JSON.parse(localStorage.getItem(QK) || '[]'); } catch { return; }
  if (!q.length) return;
  const rest = [];
  for (const it of q) { try { const r = await fetch(it.url, { method: it.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(it.body), credentials: 'same-origin' }); if (!r.ok && r.status >= 500) rest.push(it); } catch { rest.push(it); } }
  localStorage.setItem(QK, JSON.stringify(rest));
  if (q.length > rest.length) { toast(`נשלחו ${q.length - rest.length} רשומות ששמרת בלי רשת`); render(); }
}
window.addEventListener('online', queueFlush);

// ---------------------------------------------------------------- התחברות (מצב שרת בלבד)
function showAuth(mode = 'login') {
  $('#tabs').hidden = true; $('#splash').classList.add('out');
  app.innerHTML = `<div class="auth"><div class="logo">MY<b>FIT</b></div><p class="tag">כושר · תזונה · התאוששות</p>
  <div class="card"><div class="seg"><button class="${mode === 'login' ? 'on' : ''}" data-a="authMode" data-v="login">כניסה</button><button class="${mode === 'reg' ? 'on' : ''}" data-a="authMode" data-v="reg">חשבון חדש</button></div>
  <form id="authF">${mode === 'reg' ? '<label class="f">שם<input class="inp" name="name" required maxlength="60"></label>' : ''}
  <label class="f">אימייל<input class="inp" name="email" type="email" required autocomplete="email"></label>
  <label class="f">סיסמה<input class="inp" name="password" type="password" required minlength="10" autocomplete="${mode === 'reg' ? 'new-password' : 'current-password'}"></label>
  <button class="btn pri wide" style="margin-top:14px">${mode === 'reg' ? 'יצירת חשבון' : 'כניסה'}</button></form></div>
  <p class="mt center">הנתונים נשמרים בשרת באופן קבוע ומאובטח.</p></div>`;
  $('#authF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const body = mode === 'reg' ? { ...f, account_name: (f.name || 'MY FIT') + ' · MY FIT' } : f;
    try { await api(mode === 'reg' ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body }); await boot(); } catch { /* ההודעה הוצגה */ }
  };
}

// ---------------------------------------------------------------- רכיבים גרפיים
function ringSVG({ size = 200, stroke = 16, p = 0, grad = 'gK', track = 'rgba(255,255,255,.1)' }) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, pp = Math.max(0, Math.min(1, p));
  return `<svg class="rsvg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle class="arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#${grad})" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pp)}" style="--c:${C}"/></svg>`;
}
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="gK" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9DBBFF"/><stop offset="1" stop-color="#3D6BFF"/></linearGradient>
  <linearGradient id="gP" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FF2E3"/><stop offset="1" stop-color="#11B5A4"/></linearGradient>
  <linearGradient id="gC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD98A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient>
  <linearGradient id="gF" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB0A8"/><stop offset="1" stop-color="#F0645A"/></linearGradient>
  <linearGradient id="gOver" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB86B"/><stop offset="1" stop-color="#F0645A"/></linearGradient></defs></svg>`;
const recColor = (v) => (v >= 67 ? 'var(--good)' : v >= 34 ? 'var(--warn)' : 'var(--bad)');
function gauge(v) {
  const L = Math.PI * 80, p = v == null ? 0 : Math.max(0, Math.min(1, v / 100));
  return `<svg class="gauge" viewBox="0 0 200 112" aria-hidden="true"><path d="M20 100a80 80 0 0 1 160 0" fill="none" stroke="var(--line)" stroke-width="14" stroke-linecap="round"/>
    ${v == null ? '' : `<path class="arc" d="M20 100a80 80 0 0 1 160 0" fill="none" stroke="${recColor(v)}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - p)}" style="--c:${L}"/>`}</svg>`;
}
// גרף שטח: מיקום לפי תאריך אמיתי (ימים בלי נתון לא "ממציאים"), נקודה אחרונה מודגשת, נגיעה מציגה ערך
function areaChart(pts, kind, { h = 170 } = {}) {
  const [label, unit, color] = MET[kind] || ['', '', 'var(--kcal)'];
  if (!pts || pts.length < 2) return `<div class="chart-empty">${ic('chart')}<b>עוד אין מספיק נתונים לגרף</b><span>${pts?.length === 1 ? `יש נקודה אחת (${n1(pts[0].v)} ${unit}, ${shortDate(pts[0].d)}). ` : ''}צריך לפחות שני ימים עם ${esc(label)}.</span></div>`;
  const W = 340, top = 22, bot = 24, ts = pts.map((p) => +new Date(p.d + 'T12:00:00')), t0 = ts[0], t1 = ts.at(-1) === t0 ? t0 + 864e5 : ts.at(-1);
  const vs = pts.map((p) => p.v), lo0 = Math.min(...vs), hi0 = Math.max(...vs), padV = (hi0 - lo0) * 0.15 || Math.abs(hi0) * 0.05 || 1, lo = lo0 - padV, hi = hi0 + padV;
  const X = (t) => 10 + (t - t0) / (t1 - t0) * (W - 20), Y = (v) => top + (1 - (v - lo) / (hi - lo)) * (h - top - bot);
  const xy = pts.map((p, i) => [X(ts[i]), Y(p.v)]), cl = (y) => Math.max(top - 6, Math.min(h - bot, y)).toFixed(1);
  let d = `M${xy[0][0].toFixed(1)},${xy[0][1].toFixed(1)}`;
  for (let i = 0; i < xy.length - 1; i++) {
    const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || xy[i + 1];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${cl(p1[1] + (p2[1] - p0[1]) / 6)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${cl(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const id = 'g' + Math.random().toString(36).slice(2, 8), last = xy.at(-1);
  const data = esc(JSON.stringify(pts.map((p, i) => [+xy[i][0].toFixed(1), +xy[i][1].toFixed(1), p.d, p.v])));
  return `<div class="chart" data-pts="${data}" data-unit="${esc(unit)}"><div class="readout"><b>${n1(pts.at(-1).v)}</b> <span>${esc(unit)} · ${heDate(pts.at(-1).d, { day: 'numeric', month: 'short' })}</span></div>
    <svg viewBox="0 0 ${W} ${h}" role="img" aria-label="גרף ${esc(label)}" style="color:${color}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <line x1="10" x2="${W - 10}" y1="${Y(hi0)}" y2="${Y(hi0)}" class="gl"/><line x1="10" x2="${W - 10}" y1="${Y(lo0)}" y2="${Y(lo0)}" class="gl"/>
    <text x="${W - 10}" y="${Y(hi0) - 5}" class="gt" text-anchor="end">${n1(hi0)}</text><text x="${W - 10}" y="${Y(lo0) - 5}" class="gt" text-anchor="end">${n1(lo0)}</text>
    <path d="${d} L${last[0].toFixed(1)},${h - bot} L${xy[0][0].toFixed(1)},${h - bot} Z" fill="url(#${id})" class="area"/>
    <path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" pathLength="1" class="line"/>
    ${xy.length <= 45 ? xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.3" fill="currentColor" opacity=".4"/>`).join('') : ''}
    <line class="cur" x1="${last[0]}" x2="${last[0]}" y1="${top - 8}" y2="${h - bot}"/><circle class="dot" cx="${last[0]}" cy="${last[1]}" r="5.5" stroke="currentColor"/>
    <text x="10" y="${h - 6}" class="gt">${shortDate(pts[0].d)}</text><text x="${W - 10}" y="${h - 6}" class="gt" text-anchor="end">${shortDate(pts.at(-1).d)}</text></svg></div>`;
}
document.addEventListener('pointerdown', (e) => {
  const ch = e.target.closest('.chart[data-pts]'); if (!ch) return;
  const svg = $('svg', ch), r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 340, pts = JSON.parse(ch.dataset.pts);
  const b = pts.reduce((a, c) => (Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a));
  $('.readout', ch).innerHTML = `<b>${n1(b[3])}</b> <span>${esc(ch.dataset.unit)} · ${heDate(b[2], { day: 'numeric', month: 'short' })}</span>`;
  const cur = $('.cur', ch), dot = $('.dot', ch);
  cur.setAttribute('x1', b[0]); cur.setAttribute('x2', b[0]); dot.setAttribute('cx', b[0]); dot.setAttribute('cy', b[1]);
});
function stats(pts, unit) {
  if (!pts || pts.length < 2) return '';
  const v = pts.map((p) => p.v), avg = v.reduce((a, b) => a + b, 0) / v.length, ch = v.at(-1) - v[0];
  return `<div class="stats"><div><span>ממוצע</span><b>${n1(avg)}</b></div><div><span>נמוך</span><b>${n1(Math.min(...v))}</b></div><div><span>גבוה</span><b>${n1(Math.max(...v))}</b></div>
    <div><span>שינוי</span><b dir="ltr">${ch > 0 ? '+' : ''}${n1(ch)}</b></div></div><p class="mt center">${pts.length} ימים עם נתון${unit ? ' · ' + esc(unit) : ''}</p>`;
}
const bar = (v, max, col) => `<div class="bar"><i style="width:${Math.min(100, max ? v / max * 100 : 0)}%;background:${col}"></i></div>`;
const top = (title, sub, right = '', back = '') => `<header class="top">${back ? `<a class="ib" href="${back}" aria-label="חזרה">${ic('back')}</a>` : ''}<h1>${title}${sub ? `<span class="sub">${sub}</span>` : ''}</h1>${right}</header>`;
const gearBtn = `<a class="ib" href="#/more" aria-label="הגדרות ועוד">${ic('user')}</a>`;
const fmtDur = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return h ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`; };
const pill = (trend) => `<span class="pill ${trend === 'משתפר' ? 'g' : trend === 'תקוע' ? 'a' : 'm'}">${esc(trend)}</span>`;

// ---------------------------------------------------------------- הזנה ידנית של גוף ופעילות (כשאין WHOOP / Apple אוטומטי)
const AFIELDS = [['recovery', 'התאוששות', '%', '0–100', 1], ['sleep', 'שינה', 'שעות', 'למשל 7.5', 0.1], ['strain', 'Strain', '', '0–21', 0.1], ['resting_hr', 'דופק במנוחה', 'bpm', '', 1],
  ['hrv', 'HRV', 'ms', '', 1], ['steps', 'צעדים', '', '', 1], ['active_kcal', 'קלוריות פעילות', 'קק"ל', 'מהשעון', 1]];
async function manualSheet(day, only = null) {
  const d = await api('/api/fit/day?day=' + day), a = d.activity;
  const fields = AFIELDS.filter((f) => !only || only.includes(f[0]));
  sheet(`נתוני גוף · ${day === todayISO() ? 'היום' : heDate(day)}`, `<form id="mF"><div class="grid2">${fields.map(([k, l, u, ph, st]) => {
    const cur = a[k], own = cur && cur.source === 'manual';
    return `<label class="f">${l}${u ? ` <small>(${u})</small>` : ''}<input class="inp" name="${k}" type="number" inputmode="decimal" step="${st}" placeholder="${ph}" value="${own ? cur.value : ''}" ${cur && !own ? 'disabled' : ''}>
      ${cur && !own ? `<small class="mt">מתקבל מ-${SRC_HE[cur.source]}: ${n1(cur.value)}</small>` : ''}</label>`;
  }).join('')}</div>
    <p class="mt">מעתיקים מהאפליקציה של WHOOP או מהשעון. שדה ריק לא נשמר. נתון ממקור מחובר תמיד גובר על הזנה ידנית.</p>
    <button class="btn pri wide">שמירה</button></form>`, (b, close) => {
    $('#mF', b).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        for (const [k] of fields) {
          if (!f.has(k)) continue;
          const v = String(f.get(k)).trim(), cur = a[k], own = cur && cur.source === 'manual';
          if (v === '' && !own) continue;
          if (own && String(cur.value) === v) continue;
          await api('/api/fit/activity', { method: 'POST', body: { kind: k, value: v === '' ? null : +v, day } });
        }
        close(); celebrate('נשמר'); render();
      } catch { /* ההודעה הוצגה */ }
    };
  });
}

// ---------------------------------------------------------------- בית — מרכז שליטה
function tile(k, lab, icon, a, fmt, unit) {
  const x = a[k];
  return `<button class="tile ${x ? '' : 'empty'}" data-a="${x ? 'go' : 'manual'}" data-v="${x ? '#/body' : k}">
    <span class="tl">${ic(icon)}${lab}</span>${x ? `<b>${fmt(x.value)}<small>${unit}</small></b><span class="src">${SRC_HE[x.source] || esc(x.source)}</span>` : '<b class="none">—</b><span class="src add">+ הזנה</span>'}</button>`;
}
async function viewHome() {
  const [d, wk] = await Promise.all([api('/api/fit/day?day=' + S.day), api('/api/fit/workouts')]);
  const t = d.targets, g = d.intake, e = d.energy, a = d.activity, tgt = d.target_kcal, left = tgt - g.kcal, over = g.kcal > t.kcal_max;
  const hour = new Date().getHours(), hi = hour < 5 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const isToday = S.day === todayISO(), lastW = wk.workouts[0];
  const weekN = wk.workouts.filter((w) => w.day > shift(todayISO(), -7)).length, wpw = S.me.profile.workouts_per_week || 4;
  const whoopOn = S.me.sources?.whoop?.status === 'connected';
  const sync = whoopOn ? `<span class="chip ok">${ic('link')}WHOOP מחובר</span>` : LOCAL ? `<span class="chip">${ic('phone')}נשמר באייפון</span>` : '<span class="chip">WHOOP לא מחובר</span>';
  const mini = (lab, v, max, grad, col) => `<div class="mini"><div class="mr">${ringSVG({ size: 64, stroke: 7, p: v / max, grad })}<i style="color:${col}">${Math.min(999, Math.round(v / max * 100))}%</i></div>
    <b><span data-count="${Math.round(v)}">0</span><small>/${max}ג'</small></b><span>${lab}</span></div>`;
  const rec = a.recovery;
  const insight = rec ? (rec.value >= 67 ? 'התאוששות טובה — יום מתאים לאימון מלא.' : rec.value >= 34 ? 'התאוששות בינונית — אפשר להתאמן, בלי לדחוף לשיא.' : 'התאוששות נמוכה — יום קל או מנוחה יעזרו לגוף.') : '';
  const parts = [d.summary, insight, isToday && !d.trained && weekN < wpw ? `השבוע ${weekN} מתוך ${wpw} אימונים.` : ''].filter(Boolean);
  const eTot = (e.bmr || 0) + (e.neat || 0) + (e.eat || 0) + (e.tef || 0);
  app.innerHTML = `${top(`${hi}${S.me.user.name ? ', ' + esc(S.me.user.name) : ''}`, heDate(S.day), gearBtn)}
  <div class="chips-row">${sync}${d.trained ? `<span class="chip ok">${ic('check')}אימון בוצע</span>` : ''}${isToday ? '' : '<button class="chip pri" data-a="goToday">חזרה להיום</button>'}</div>
  <section class="hero">
    <div class="hero-ring">${ringSVG({ size: 212, stroke: 18, p: g.kcal / tgt, grad: over ? 'gOver' : 'gK' })}
      <div class="hc"><span class="k">${left >= 0 ? 'נשארו' : 'מעל היעד'}</span><b data-count="${Math.abs(left)}">0</b><span class="u">קק"ל</span></div></div>
    <div class="hero-kv"><div><span>נאכל</span><b data-count="${g.kcal}">0</b></div><div><span>יעד</span><b>${rg(t.kcal_min, t.kcal_max)}</b></div>
      <div><span>הוצאה משוערת</span><b>${e.tdee ? '~' + n0(e.tdee) : e.range ? rg(e.range[0], e.range[1]) : '—'}</b></div></div>
    <div class="minis">${mini('חלבון', g.protein, t.protein, 'gP', '#7FF2E3')}${mini('פחמימות', g.carbs, t.carbs, 'gC', '#FFD98A')}${mini('שומן', g.fat, t.fat, 'gF', '#FFB0A8')}</div>
  </section>
  <div class="quick"><a class="btn pri" href="#/food?add=1">${ic('plus')}ארוחה</a><a class="btn dark" href="#/train?live=1">${ic('dumbbell')}התחל אימון</a></div>
  <section class="card insight">${ic('spark')}<p>${esc(parts.join(' '))}</p></section>
  <div class="sec-h"><h2>הגוף היום</h2><button class="link" data-a="manual" data-v="">+ הזנה</button></div>
  <div class="tiles">
    ${tile('recovery', 'התאוששות', 'heart', a, (v) => `<span style="color:${recColor(v)}">${n0(v)}</span>`, '%')}
    ${tile('sleep', 'שינה', 'moon', a, n1, 'שע׳')}${tile('strain', 'Strain', 'bolt', a, n1, '')}
    ${tile('steps', 'צעדים', 'walk', a, n0, '')}${tile('resting_hr', 'דופק מנוחה', 'pulse', a, n0, 'bpm')}${tile('active_kcal', 'פעילות', 'fire', a, n0, 'קק"ל')}
  </div>
  <div class="sec-h"><h2>אימונים</h2><a class="link" href="#/train">הכל</a></div>
  <section class="card wk"><div class="wk-top"><div class="wk-dots">${Array.from({ length: 7 }, (_, i) => { const dd = shift(todayISO(), i - 6); return `<i class="${wk.workouts.some((w) => w.day === dd) ? 'on' : ''} ${dd === todayISO() ? 'today' : ''}" title="${heDate(dd, { weekday: 'short' })}"></i>`; }).join('')}</div>
    <div class="wk-t"><b>${weekN}<small>/${wpw}</small></b><span>ב-7 ימים</span></div></div>
    ${lastW ? `<a class="lastw" href="#/train"><div><b>${esc(lastW.title)}</b><small>${heDate(lastW.day, { weekday: 'short', day: 'numeric', month: 'short' })}${lastW.minutes ? ' · ' + n0(lastW.minutes) + ' דק׳' : ''} · ${lastW.sets.length} סטים${lastW.volume ? ' · ' + n0(lastW.volume) + ' ק"ג נפח' : ''}</small></div>${ic('fwd')}</a>`
      : '<p class="mt">עוד אין אימונים. "התחל אימון" פותח מצב אימון חי עם טיימר מנוחה.</p>'}</section>
  <details class="card energy"><summary><div><h2>הוצאה קלורית משוערת</h2><span class="mt">${e.tdee ? `כ-${n0(e.tdee)} קק"ל · ${e.balance < 0 ? 'גירעון' : 'עודף'} משוער ${n0(Math.abs(e.balance))}` : 'טווח רחב — חסרים נתוני פעילות'}</span></div><span class="pill ${e.confidence === 'בינונית' ? 'b' : 'a'}">ביטחון ${esc(e.confidence)}</span></summary>
    ${eTot ? `<div class="stack">${[['bmr', 'var(--kcal)'], ['neat', 'var(--prot)'], ['eat', 'var(--carb)'], ['tef', 'var(--fat)']].map(([k, c]) => `<i style="flex:${e[k] || 0};background:${c}"></i>`).join('')}</div>` : ''}
    <div class="en"><div><i style="background:var(--kcal)"></i><b>${n0(e.bmr)}</b><span>מנוחה (BMR)</span></div><div><i style="background:var(--prot)"></i><b>${n0(e.neat)}</b><span>פעילות יומית</span></div>
      <div><i style="background:var(--carb)"></i><b>${n0(e.eat)}</b><span>אימונים</span></div><div><i style="background:var(--fat)"></i><b>${n0(e.tef)}</b><span>עיכול</span></div></div>
    <p class="mt">${e.tdee ? `סה"כ כ-${n0(e.tdee)} (טווח ${rg(e.range[0], e.range[1])})` : e.range ? `טווח ${rg(e.range[0], e.range[1])} קק"ל` : ''}${e.neat_source ? ' · פעילות לפי ' + esc(e.neat_source) : ''}</p>
    ${(e.notes || []).map((x) => `<p class="mt">${esc(x)}</p>`).join('')}<p class="mt">זו הערכה, לא מדידה. אימון לא מוסיף קלוריות ליעד האכילה, ואימון שמופיע בשני מקורות נספר פעם אחת.</p></details>`;
  countUp();
}

// ---------------------------------------------------------------- תזונה
async function viewFood(p) {
  const d = await api('/api/fit/day?day=' + S.day);
  const mode = p.get('m') || 'text', t = d.targets, g = d.intake;
  const bySlot = {};
  d.meals.forEach((m) => { (bySlot[m.slot] ||= []).push(m); });
  const mac = (lab, v, max, col) => `<div class="mc"><div class="l"><span>${lab}</span><b>${n0(v)}<small>/${max}</small></b></div>${bar(v, max, col)}<span class="left">${v < max ? `נשארו ${n0(max - v)}` : 'הושלם'}</span></div>`;
  app.innerHTML = `${top('תזונה', S.day === todayISO() ? 'היום' : heDate(S.day), gearBtn)}
  <div class="daynav"><button class="ib sm" data-a="day" data-v="-1" aria-label="יום קודם">${ic('back')}</button><b>${heDate(S.day, { weekday: 'short', day: 'numeric', month: 'long' })}</b><button class="ib sm" data-a="day" data-v="1" aria-label="יום הבא" ${S.day >= todayISO() ? 'disabled' : ''}>${ic('fwd')}</button></div>
  <section class="card macs"><div class="kc"><div class="l"><b data-count="${g.kcal}">0</b><span>מתוך ${rg(t.kcal_min, t.kcal_max)} קק"ל</span></div>${bar(g.kcal, d.target_kcal, g.kcal > t.kcal_max ? 'var(--fat)' : 'var(--kcal)')}</div>
    <div class="mgrid">${mac('חלבון', g.protein, t.protein, 'var(--prot)')}${mac('פחמימות', g.carbs, t.carbs, 'var(--carb)')}${mac('שומן', g.fat, t.fat, 'var(--fat)')}</div></section>
  <section class="card" id="addCard">
    <div class="seg scroll">${[['text', 'מה אכלתי'], ['search', 'חיפוש וברקוד'], ['saved', 'שמורים'], ['manual', 'מהתווית']].map(([k, tt]) => `<button class="${mode === k ? 'on' : ''}" data-a="foodMode" data-v="${k}">${tt}</button>`).join('')}</div>
    <div id="addBody"></div></section>
  ${S.draft ? '<section class="card draft" id="draft"></section>' : ''}
  <section class="meals">${d.meals.length ? Object.keys(SLOT_HE).filter((k) => bySlot[k]).map((k) => `<div class="slot"><span>${SLOT_HE[k]}</span><b>${n0(bySlot[k].reduce((s, m) => s + m.total.kcal, 0))} קק"ל</b></div>${bySlot[k].map((m) => `<div class="card meal">
      ${m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${n1(i.grams)} ג' · ${esc(i.source)}</small></div><div class="v">${n0(i.kcal)}<small>${n1(i.protein)} ח' · ${n1(i.carbs)} פ' · ${n1(i.fat)} ש'</small></div>
        <button class="x" data-a="editItem" data-v="${i.id}|${i.grams}" aria-label="שינוי כמות">${ic('edit')}</button><button class="x" data-a="delItem" data-v="${i.id}" aria-label="מחיקה">${ic('trash')}</button></div>`).join('')}
      <div class="mfoot"><span>${esc(m.time || '')}${m.note ? ' · ' + esc(m.note) : ''}</span><b>${n0(m.total.kcal)} קק"ל · ${n0(m.total.protein)} ח'</b></div></div>`).join('')}`).join('')
    : `<div class="empty">${ic('food')}<b>עוד לא נרשמו ארוחות ${S.day === todayISO() ? 'היום' : 'ביום הזה'}</b><span>כתבו למעלה מה אכלתם, במילים שלכם.</span></div>`}</section>`;
  renderAdd(mode);
  if (S.draft) renderDraft();
  if (p.get('add')) setTimeout(() => { $('#addCard')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); $('#addBody textarea')?.focus(); }, 80);
  countUp();
}
function renderAdd(mode) {
  const b = $('#addBody');
  if (mode === 'text') {
    b.innerHTML = `<form id="txtF"><textarea class="inp" name="text" rows="2" placeholder="למשל: 250 גרם אורז בסמטי מבושל ו-200 גרם חזה עוף צלוי" required></textarea>
      <button class="btn pri wide" style="margin-top:10px">${ic('spark')}חשב ערכים</button></form><p class="mt">מזהה מזון, כמות ומצב הכנה, מחפש ערכים במקור אמין ומראה לך לפני שמירה.</p>`;
    $('#txtF').onsubmit = async (e) => {
      e.preventDefault(); const btn = $('button', e.target); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>מחפש ערכים…';
      try { const r = await api('/api/fit/parse', { method: 'POST', body: { text: new FormData(e.target).get('text') } }); S.draft = r.items.map((it) => ({ ...it, pick: it.options.length ? 0 : -1 })); render(); } catch { btn.disabled = false; btn.innerHTML = `${ic('spark')}חשב ערכים`; }
    };
  } else if (mode === 'search') {
    b.innerHTML = `<form id="sF" class="row"><input class="inp" name="q" placeholder="חפשו מזון (עברית או אנגלית)" required><button class="btn pri sm">חפש</button></form>
      <form id="bcF" class="row" style="margin-top:8px"><input class="inp" name="code" inputmode="numeric" placeholder="מספר ברקוד מהאריזה" required><button class="btn sec sm">ברקוד</button></form><div id="sRes"></div>
      <p class="mt">סריקה במצלמה לא נתמכת בספארי באייפון — מקלידים את המספר שמתחת לפסים.</p>`;
    const busy = () => { $('#sRes').innerHTML = '<div class="loading"><span class="spin"></span>מחפש…</div>'; };
    $('#sF').onsubmit = async (e) => { e.preventDefault(); busy(); const r = await api('/api/fit/foods/search?q=' + encodeURIComponent(new FormData(e.target).get('q'))).catch(() => ({ options: [], error: null })); showOptions(r.options, r.error); };
    $('#bcF').onsubmit = async (e) => { e.preventDefault(); busy(); const r = await api('/api/fit/foods/barcode/' + encodeURIComponent(new FormData(e.target).get('code'))).catch(() => ({ ok: false })); showOptions(r.ok ? [r.option] : [], r.ok ? null : r.error); };
  } else if (mode === 'saved') {
    b.innerHTML = '<div class="loading"><span class="spin"></span>טוען…</div>';
    api('/api/fit/foods').then((r) => {
      S._foods = r.foods;
      b.innerHTML = r.foods.length ? `<div class="list">${r.foods.map((f) => `<div class="li"><button class="x ${f.favorite ? 'fav' : ''}" data-a="favFood" data-v="${f.id}" aria-label="מועדף">${ic('star')}</button><div class="t"><b>${esc(f.name)}</b><small>${f.state ? STATE_HE[f.state] + ' · ' : ''}${n0(f.per100.kcal)} קק"ל · ${n1(f.per100.protein)} ח' ל-100 ג'</small></div>
        <button class="btn ghost sm" data-a="useFood" data-v="${f.id}">הוסף</button></div>`).join('')}</div>` : '<div class="empty sm">מזונות שתוסיפו יישמרו כאן לשימוש חוזר.</div>';
    }).catch(() => { b.innerHTML = ''; });
  } else {
    b.innerHTML = `<form id="manF"><label class="f">שם המזון<input class="inp" name="name" required maxlength="80"></label>
      <p class="mt">ערכים ל-100 גרם (מהתווית):</p>
      <div class="grid2"><label class="f">קלוריות<input class="inp" name="kcal" type="number" step="0.1" min="0" max="950" required inputmode="decimal"></label><label class="f">חלבון (ג')<input class="inp" name="protein" type="number" step="0.1" min="0" max="100" required inputmode="decimal"></label>
      <label class="f">פחמימות (ג')<input class="inp" name="carbs" type="number" step="0.1" min="0" max="100" value="0" inputmode="decimal"></label><label class="f">שומן (ג')<input class="inp" name="fat" type="number" step="0.1" min="0" max="100" value="0" inputmode="decimal"></label></div>
      <label class="f">כמה גרם אכלת<input class="inp" name="grams" type="number" step="1" min="1" required inputmode="numeric"></label>
      <button class="btn pri wide" style="margin-top:12px">המשך לאישור</button></form><p class="mt">זיהוי תווית ממצלמה דורש מודל ראייה — לא מחובר. מקלידים מהתווית.</p>`;
    $('#manF').onsubmit = (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      S.draft = [{ name: f.name, grams: +f.grams, state: null, ask: [], options: [{ name: f.name, per100: { kcal: +f.kcal, protein: +f.protein, carbs: +f.carbs, fat: +f.fat }, source: 'ידני (תווית)' }], pick: 0 }];
      render();
    };
  }
}
function showOptions(opts, err) {
  S._opts = opts;
  $('#sRes').innerHTML = (err ? `<p class="ask">${esc(err)}</p>` : '') + (opts.length ? `<div class="list">${opts.map((o, i) => `<div class="li"><div class="t"><b>${esc(o.name)}</b><small>${n0(o.per100.kcal)} קק"ל · ${n1(o.per100.protein)} ח' · ${n1(o.per100.carbs)} פ' · ${n1(o.per100.fat)} ש' ל-100 ג' · ${esc(o.source)}</small></div><button class="btn ghost sm" data-a="pickOpt" data-v="${i}">בחר</button></div>`).join('')}</div>` : (err ? '' : '<div class="empty sm">לא נמצאו תוצאות</div>'));
}
function renderDraft() {
  const el = $('#draft'); if (!el) return;
  const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0 }; let ready = true;
  el.innerHTML = `<div class="dh"><h2>בדיקה לפני שמירה</h2><span class="mt">הערכים מהמקור שמופיע — אפשר לתקן הכל</span></div>${S.draft.map((it, i) => {
    const o = it.options[it.pick];
    if (!o || !it.grams || it.ask.length) ready = false;
    const v = o && it.grams ? ['kcal', 'protein', 'carbs', 'fat'].reduce((a, k) => ({ ...a, [k]: (o.per100[k] || 0) * it.grams / 100 }), {}) : null;
    if (v) Object.keys(tot).forEach((k) => { tot[k] += v[k]; });
    return `<div class="rev"><div class="h"><b>${esc(it.name)}</b><button class="x" data-a="dropDraft" data-v="${i}" aria-label="הסרה">${ic('x')}</button></div>
      <div class="grid2"><label class="f">גרם<input class="inp" type="number" min="1" step="1" inputmode="numeric" value="${it.grams ?? ''}" data-c="grams" data-i="${i}"></label>
      <label class="f">מצב הכנה<select class="inp" data-c="state" data-i="${i}"><option value="">—</option>${Object.entries(STATE_HE).map(([k, tt]) => `<option value="${k}" ${it.state === k ? 'selected' : ''}>${tt}</option>`).join('')}</select></label></div>
      ${it.ask.map((q) => `<div class="ask">${esc(q)}</div>`).join('')}${it.error ? `<div class="ask">${esc(it.error)}</div>` : ''}
      ${it.options.length ? `<label class="f">מקור הערכים<select class="inp" data-c="pick" data-i="${i}">${it.options.map((op, k) => `<option value="${k}" ${k === it.pick ? 'selected' : ''}>${esc(op.name)} — ${n0(op.per100.kcal)} קק"ל/100 ג' (${esc(op.source)})</option>`).join('')}</select></label>
        <div class="src">ל-100 ג': ${n0(o.per100.kcal)} קק"ל · ${n1(o.per100.protein)} חלבון · ${n1(o.per100.carbs)} פחמימות · ${n1(o.per100.fat)} שומן · <b>${esc(o.source)}</b></div>
        ${v ? `<div class="calc"><div><b>${n1(v.kcal)}</b><span>קק"ל</span></div><div><b>${n1(v.protein)}</b><span>חלבון</span></div><div><b>${n1(v.carbs)}</b><span>פחמימות</span></div><div><b>${n1(v.fat)}</b><span>שומן</span></div></div>` : ''}`
        : '<p class="mt">לא נמצאו ערכים במקור אמין — אפשר לעבור ל"מהתווית" ולהקליד מהאריזה. לא מנחשים ערכים.</p>'}</div>`;
  }).join('')}
  <div class="tot"><span>סה"כ</span><b>${n0(tot.kcal)} קק"ל · ${n0(tot.protein)} ח' · ${n0(tot.carbs)} פ' · ${n0(tot.fat)} ש'</b></div>
  <div class="grid2"><label class="f">ארוחה<select class="inp" id="dSlot"><option value="">לפי השעה</option>${Object.entries(SLOT_HE).map(([k, tt]) => `<option value="${k}">${tt}</option>`).join('')}</select></label>
  <label class="f">שעה<input class="inp" id="dTime" type="time" value="${hm()}"></label></div>
  <label class="f">הערה<input class="inp" id="dNote" maxlength="200"></label>
  <div class="grid2" style="margin-top:12px"><button class="btn sec" data-a="cancelDraft">ביטול</button><button class="btn pri" data-a="saveDraft" ${ready ? '' : 'disabled'}>שמירה ביומן</button></div>
  ${ready ? '' : '<p class="mt">כדי לשמור: לענות על השאלות (כמות / מצב הכנה) ולבחור מקור ערכים לכל פריט.</p>'}`;
  $$('[data-c]', el).forEach((inp) => {
    inp.onchange = async () => {
      const it = S.draft[+inp.dataset.i], c = inp.dataset.c;
      if (c === 'grams') { it.grams = +inp.value || null; it.ask = it.ask.filter((q) => !q.includes('גרם')); }
      if (c === 'pick') it.pick = +inp.value;
      if (c === 'state') {
        it.state = inp.value || null; it.ask = it.ask.filter((q) => !q.includes('מבושל'));
        if (it.query && it.state) {
          try { const r = await api('/api/fit/parse', { method: 'POST', body: { text: `${it.grams || 100} גרם ${it.match || it.name} ${STATE_HE[it.state].split(' ')[0]}` } }); const n = r.items[0]; if (n) { it.options = n.options; it.error = n.error; it.pick = n.options.length ? 0 : -1; } } catch { /* */ }
        }
      }
      renderDraft();
    };
  });
}

// ---------------------------------------------------------------- אימונים: מצב חי (טיימר, סטים, מנוחה) + היסטוריה
const LK = 'myfit.live';
const live = { get: () => { try { return JSON.parse(localStorage.getItem(LK) || 'null'); } catch { return null; } }, set: (w) => localStorage.setItem(LK, JSON.stringify(w)), clear: () => localStorage.removeItem(LK) };
let tick = null;
function startTicker() {
  clearInterval(tick);
  tick = setInterval(() => {
    const w = live.get(), el = $('#elapsed');
    if (el && w && !w.past) el.textContent = fmtDur((Date.now() - w.t0) / 1000);
    renderRest();
  }, 1000);
}
function renderRest() {
  const w = live.get(), box = $('#rest');
  document.body.classList.toggle('resting', !!(w?.rest && box));
  if (!w?.rest) { if (box) box.hidden = true; return; }
  const leftS = (w.rest.until - Date.now()) / 1000;
  if (leftS <= 0) {
    delete w.rest; live.set(w);
    if (box) box.hidden = true;
    document.body.classList.remove('resting');
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* */ }
    toast('המנוחה הסתיימה — לסט הבא'); return;
  }
  if (!box) return;
  box.hidden = false;
  $('#restT').textContent = fmtDur(leftS);
  $('#restP').style.width = `${Math.max(0, 100 - leftS / w.rest.dur * 100)}%`;
}
const newLive = (past = false, base = null) => ({
  title: base?.title || 'אימון כוח', groups: base?.groups || [], t0: Date.now(), past, editId: base?.id || null,
  day: base?.day || todayISO(), start: base?.start ? base.start.slice(11, 16) : hm(), end: base?.end ? base.end.slice(11, 16) : '', notes: base?.notes || '', restDur: 90,
  ex: base ? Object.values(base.sets.reduce((acc, s) => { (acc[s.exercise] ||= { name: s.exercise, sets: [] }).sets.push({ w: s.weight ?? '', r: s.reps ?? '', done: true }); return acc; }, {})) : [],
});
async function viewTrain(p) {
  if (p.get('live') && !live.get()) live.set(newLive(false));
  const w = live.get();
  if (w) return viewLive(w);
  const [d, pr] = await Promise.all([api('/api/fit/workouts'), api('/api/fit/progress')]);
  const weekN = d.workouts.filter((x) => x.day > shift(todayISO(), -7)).length, wpw = S.me.profile.workouts_per_week || 4;
  const summ = (x) => Object.entries(x.sets.reduce((a, s) => { (a[s.exercise] ||= []).push(s); return a; }, {})).map(([ex, ss]) => `<span>${esc(ex)} <b dir="ltr">${ss.length}×${ss[0].reps ?? '—'}${ss.some((s) => s.weight) ? ' · ' + n1(Math.max(...ss.map((s) => s.weight || 0))) + 'kg' : ''}</b></span>`).join('');
  app.innerHTML = `${top('אימונים', `${weekN} מתוך ${wpw} השבוע`, gearBtn)}
  <section class="start"><div><b>מוכן להתאמן?</b><span>טיימר, סטים ומנוחה — והשוואה לפעם הקודמת בכל תרגיל.</span></div><a class="btn light" href="#/train?live=1">${ic('dumbbell')}התחל אימון</a></section>
  <button class="link block" data-a="pastWo">+ רישום אימון שכבר עשית</button>
  ${pr.exercises.length ? `<div class="sec-h"><h2>התקדמות לפי תרגיל</h2></div><section class="card list">${pr.exercises.slice(0, 12).map((x) => `<button class="li" data-a="exChart" data-v="${esc(x.exercise)}"><div class="t"><b>${esc(x.exercise)}</b><small>${x.pr ? `שיא: ${n1(x.pr.weight)} ק"ג × ${x.pr.reps} · ` : ''}${x.sessions} אימונים</small></div>${pill(x.trend)}${ic('fwd', 'chev')}</button>`).join('')}
    <p class="mt">המגמה נמדדת על פני כמה אימונים (כוח משוער לחזרה אחת). אימון בודד בלי שיפור — טבעי לגמרי.</p></section>` : ''}
  <div class="sec-h"><h2>היסטוריה</h2>${d.workouts.length ? `<span class="mt">${d.workouts.length} אימונים</span>` : ''}</div>
  ${d.workouts.length ? d.workouts.map((x) => `<section class="card wo"><div class="row"><div class="t"><b>${esc(x.title)}</b><small>${heDate(x.day, { weekday: 'short', day: 'numeric', month: 'short' })}${x.minutes ? ' · ' + n0(x.minutes) + ' דק׳' : ''}${x.volume ? ' · ' + n0(x.volume) + ' ק"ג נפח' : ''}</small></div>
      <button class="x" data-a="editWo" data-v="${x.id}" aria-label="עריכה">${ic('edit')}</button><button class="x" data-a="delWo" data-v="${x.id}" aria-label="מחיקה">${ic('trash')}</button></div>
      ${x.groups.length ? `<div class="chips">${x.groups.map((gg) => `<span class="pill m">${esc(gg)}</span>`).join('')}</div>` : ''}<div class="wsum">${summ(x)}</div>${x.notes ? `<p class="mt">${esc(x.notes)}</p>` : ''}</section>`).join('')
    : `<div class="empty">${ic('dumbbell')}<b>עוד אין אימונים מתועדים</b><span>אחרי האימון הראשון יופיעו כאן היסטוריה ושיאים.</span></div>`}`;
}
async function viewLive(w) {
  const d = await api('/api/fit/workouts' + (w.editId ? '?exclude=' + w.editId : ''));
  const last = d.last || {}, known = [...new Set([...d.exercises, ...COMMON_EX])];
  const vol = w.ex.reduce((s, e) => s + e.sets.filter((x) => x.done).reduce((a, x) => a + (+x.w || 0) * (+x.r || 0), 0), 0);
  const nDone = w.ex.reduce((s, e) => s + e.sets.filter((x) => x.done).length, 0);
  app.innerHTML = `<header class="top live-top"><button class="ib" data-a="cancelLive" aria-label="יציאה">${ic('x')}</button><h1><input class="title-in" id="lTitle" value="${esc(w.title)}" maxlength="60" aria-label="שם האימון">
      <span class="sub">${w.editId ? 'עריכת אימון' : w.past ? 'רישום אימון שהיה' : '<i class="live-dot"></i>אימון פעיל'}</span></h1>${w.past ? '' : `<div class="elapsed"><b id="elapsed">${fmtDur((Date.now() - w.t0) / 1000)}</b><span>זמן</span></div>`}</header>
  <div class="chips scroll">${GROUPS.map((gg) => `<button class="chip ${w.groups.includes(gg) ? 'on' : ''}" data-a="lGroup" data-v="${gg}">${gg}</button>`).join('')}</div>
  ${w.past ? `<section class="card"><div class="grid3"><label class="f">תאריך<input class="inp" type="date" id="lDay" value="${w.day}" max="${todayISO()}"></label><label class="f">התחלה<input class="inp" type="time" id="lStart" value="${w.start}"></label><label class="f">סיום<input class="inp" type="time" id="lEnd" value="${w.end}"></label></div></section>` : ''}
  <div class="live-stats"><div><b>${w.ex.length}</b><span>תרגילים</span></div><div><b>${nDone}</b><span>סטים</span></div><div><b>${n0(vol)}</b><span>ק"ג נפח</span></div></div>
  ${w.ex.map((e, i) => { const lp = last[e.name]; return `<section class="card exc"><div class="row"><b class="exn">${esc(e.name)}</b><button class="x" data-a="lDelEx" data-v="${i}" aria-label="הסרת תרגיל">${ic('trash')}</button></div>
      <p class="prev">${lp ? `בפעם הקודמת (${shortDate(lp.day)}): <b dir="ltr">${lp.sets.map((s) => `${s.weight ?? '—'}×${s.reps ?? '—'}`).join(' · ')}</b>` : 'תרגיל חדש — אין עדיין השוואה'}</p>
      <div class="sets"><div class="sh"><span>סט</span><span>ק"ג</span><span>חזרות</span><span></span></div>${e.sets.map((s, k) => `<div class="sr ${s.done ? 'done' : ''}"><span class="n">${k + 1}</span>
        <input class="inp" type="number" inputmode="decimal" step="0.5" min="0" value="${s.w}" placeholder="${lp?.sets[k]?.weight ?? ''}" data-l="w" data-i="${i}" data-k="${k}" aria-label="משקל סט ${k + 1}">
        <input class="inp" type="number" inputmode="numeric" step="1" min="0" value="${s.r}" placeholder="${lp?.sets[k]?.reps ?? ''}" data-l="r" data-i="${i}" data-k="${k}" aria-label="חזרות סט ${k + 1}">
        <button class="tick" data-a="lDone" data-v="${i}|${k}" aria-label="סט בוצע">${ic('check')}</button></div>`).join('')}</div>
      <div class="row"><button class="btn ghost sm" data-a="lAddSet" data-v="${i}">${ic('plus')}סט</button>${e.sets.length > 1 ? `<button class="link" data-a="lDelSet" data-v="${i}">הסרת סט אחרון</button>` : ''}</div></section>`; }).join('')}
  <section class="card addex"><form id="exF" class="row"><input class="inp" name="ex" list="exList" placeholder="הוספת תרגיל (למשל לחיצת חזה)" required autocomplete="off" maxlength="60"><button class="btn pri sm">הוסף</button></form>
    <datalist id="exList">${known.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    ${w.ex.length ? '' : `<div class="chips">${known.slice(0, 8).map((x) => `<button class="chip" data-a="lQuickEx" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}</section>
  <label class="f">הערות<input class="inp" id="lNotes" value="${esc(w.notes)}" maxlength="300" placeholder="איך הרגשת, מה לשנות בפעם הבאה"></label>
  ${w.past ? '' : `<div class="restset"><span>מנוחה אחרי סט:</span><button class="chip" data-a="lRestDur" data-v="-15" aria-label="פחות 15 שניות">−15</button><b>${fmtDur(w.restDur)}</b><button class="chip" data-a="lRestDur" data-v="15" aria-label="עוד 15 שניות">+15</button></div>`}
  <button class="btn pri wide big" data-a="finishLive">${ic('check')}${w.editId ? 'שמירת שינויים' : w.past ? 'שמירת האימון' : 'סיום אימון'}</button>
  <div id="rest" class="rest" hidden><div class="rest-p"><i id="restP"></i></div><div class="row"><span>מנוחה</span><b id="restT">0:00</b><span class="sp"></span><button class="chip" data-a="restAdj" data-v="-15">−15</button><button class="chip" data-a="restAdj" data-v="15">+15</button><button class="chip pri" data-a="restSkip">דלג</button></div></div>`;
  const sync = () => { const x = live.get(); if (!x) return; x.title = $('#lTitle').value; x.notes = $('#lNotes').value; if (x.past) { x.day = $('#lDay').value; x.start = $('#lStart').value; x.end = $('#lEnd').value; } live.set(x); };
  $$('input', app).forEach((inp) => inp.addEventListener('change', () => {
    sync();
    if (inp.dataset.l) { const x = live.get(); x.ex[+inp.dataset.i].sets[+inp.dataset.k][inp.dataset.l] = inp.value; live.set(x); }
  }));
  $('#exF').onsubmit = (e) => { e.preventDefault(); sync(); const x = live.get(); const name = String(new FormData(e.target).get('ex')).trim(); if (!name) return; x.ex.push({ name, sets: [{ w: '', r: '', done: false }] }); live.set(x); render(); };
  if (!w.past) startTicker();
  renderRest();
}
async function finishLive() {
  const w = live.get(); if (!w) return;
  const sets = [];
  w.ex.forEach((e) => e.sets.forEach((s) => { if (s.done || s.r !== '' || s.w !== '') sets.push({ exercise: e.name, weight: s.w === '' ? null : +s.w, reps: s.r === '' ? null : +s.r }); }));
  if (!sets.length) { toast('אין סטים לשמירה — הוסיפו תרגיל וסמנו סט'); throw new Error('empty'); }
  const startISO = w.past ? `${w.day}T${w.start || '00:00'}` : localISO(new Date(w.t0));
  const endISO = w.past ? (w.end ? `${w.day}T${w.end}` : null) : localISO(new Date());
  const body = { title: w.title || 'אימון כוח', groups: w.groups, day: w.past ? w.day : isoOf(new Date(w.t0)), start: startISO, end: endISO, notes: w.notes || null, sets };
  const before = await api('/api/fit/workouts' + (w.editId ? '?exclude=' + w.editId : ''));
  const saved = w.editId ? await api('/api/fit/workouts/' + w.editId, { method: 'PUT', body }) : await api('/api/fit/workouts', { method: 'POST', body });
  live.clear(); clearInterval(tick);
  // סיכום: שיפורים מול הפעם הקודמת (כוח משוער לחזרה אחת)
  const e1 = (wt, r) => (wt && r ? wt * (1 + r / 30) : 0), better = [];
  for (const ex of [...new Set(sets.map((s) => s.exercise))]) {
    const nowV = Math.max(...sets.filter((s) => s.exercise === ex).map((s) => e1(s.weight, s.reps))), lp = before.last?.[ex];
    if (lp && nowV > Math.max(...lp.sets.map((s) => e1(s.weight, s.reps)))) better.push(ex);
  }
  const sv = saved && saved.sets ? saved : { sets, minutes: null, volume: sets.reduce((a, s) => a + (s.weight || 0) * (s.reps || 0), 0) };
  celebrate(w.editId ? 'נשמר' : 'אימון נשמר', `${sv.minutes ? n0(sv.minutes) + ' דק׳ · ' : ''}${sv.sets.length} סטים`);
  location.hash = '#/train';
  if (!w.editId) setTimeout(() => sheet('סיכום אימון', `<div class="live-stats"><div><b>${sv.minutes ? n0(sv.minutes) : '—'}</b><span>דקות</span></div><div><b>${sv.sets.length}</b><span>סטים</span></div><div><b>${n0(sv.volume)}</b><span>ק"ג נפח</span></div></div>
    ${better.length ? `<div class="win">${ic('star')}<div><b>השתפרת מול הפעם הקודמת</b><span>${better.map(esc).join(' · ')}</span></div></div>` : '<p class="mt center">אין שיפור מול הפעם הקודמת? זה טבעי — מסתכלים על המגמה לאורך כמה אימונים.</p>'}
    <button class="btn pri wide" data-close>סגירה</button>`), reduce ? 300 : 1250);
}

// ---------------------------------------------------------------- גוף: התאוששות · גרפים · מדידות
async function viewBody(p) {
  const tab = p.get('t') || 'rec';
  const head = `${top('גוף', 'התאוששות, מגמות ומדידות', gearBtn)}<div class="seg">${[['rec', 'התאוששות'], ['charts', 'מגמות'], ['measures', 'מדידות']].map(([k, tt]) => `<button class="${tab === k ? 'on' : ''}" data-a="go" data-v="#/body?t=${k}">${tt}</button>`).join('')}</div>`;
  if (tab === 'charts') return viewCharts(head, p);
  if (tab === 'measures') return viewMeasures(head);
  const days = +(p.get('r') || 30);
  const [d, rs, sl, rhr, hrv, st] = await Promise.all([api('/api/fit/day?day=' + todayISO()), ...['recovery', 'sleep', 'resting_hr', 'hrv', 'strain'].map((k) => api(`/api/fit/series?kind=${k}&days=${Math.max(days, 8)}`))]);
  const a = d.activity, rec = a.recovery;
  const avg7 = (s) => { const v = s.points.filter((x) => x.d < todayISO() && x.d >= shift(todayISO(), -7)).map((x) => x.v); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const cmp = (cur, av, goodUp) => {
    if (!cur || av == null) return '<em>אין ממוצע עדיין</em>';
    const df = cur.value - av, small = Math.abs(df) < 0.04 * (Math.abs(av) || 1);
    return `<em class="${small ? '' : (df >= 0) === goodUp ? 'up' : 'down'}">${small ? 'כמו הממוצע' : `${df >= 0 ? '▲' : '▼'} ${n1(Math.abs(df))} מהממוצע`}</em>`;
  };
  const metric = (k, lab, icon, unit, goodUp, s) => { const x = a[k]; return `<button class="metric" data-a="${x ? 'go' : 'manual'}" data-v="${x ? '#/body?t=charts&k=' + k : k}"><span class="tl">${ic(icon)}${lab}</span>${x ? `<b>${n1(x.value)}<small>${unit}</small></b>${cmp(x, avg7(s), goodUp)}` : '<b class="none">—</b><em>+ הזנה</em>'}</button>`; };
  let expl = '';
  if (rec) {
    const sleepTxt = a.sleep ? (a.sleep.value < 6 ? ` השינה הייתה קצרה (${n1(a.sleep.value)} שעות), וזה יכול להשפיע על האנרגיה והכוח היום.` : a.sleep.value >= 7 ? ` שינה של ${n1(a.sleep.value)} שעות תומכת בהתאוששות.` : '') : '';
    expl = (rec.value >= 67 ? 'הגוף נראה מוכן לעומס — יום טוב לאימון מלא.' : rec.value >= 34 ? 'מוכנות בינונית — אפשר להתאמן, עדיף בעצימות בינונית.' : 'מוכנות נמוכה — שווה לשקול אימון קל, הליכה או מנוחה.') + sleepTxt;
  }
  const L = (s) => s.points.filter((x) => x.d > shift(todayISO(), -days));
  app.innerHTML = `${head}
  <section class="card rec-hero"><div class="gwrap">${gauge(rec?.value)}<div class="rc">${rec ? `<b style="color:${recColor(rec.value)}" data-count="${rec.value}">0</b><span>% התאוששות</span>` : '<b class="none">—</b><span>אין נתון התאוששות להיום</span>'}</div></div>
    ${rec ? `<p class="rec-t">${esc(expl)}</p><p class="mt center">מקור: ${SRC_HE[rec.source] || esc(rec.source)} · ${avg7(rs) != null ? `ממוצע 7 ימים ${n0(avg7(rs))}%` : 'עוד אין ממוצע שבועי'} · הכוונה כללית, לא אבחון רפואי</p>`
      : `<p class="mt center">${LOCAL ? 'חיבור אוטומטי ל-WHOOP דורש שרת. בינתיים מעתיקים מהאפליקציה של WHOOP — 10 שניות בבוקר.' : 'מתקבל אוטומטית אחרי חיבור WHOOP, או בהזנה ידנית.'}</p>`}
    <button class="btn ${rec ? 'ghost' : 'pri'} sm" data-a="manual" data-v="">${ic('plus')}${rec ? 'עדכון נתוני היום' : 'הזנת נתוני היום'}</button></section>
  <div class="metrics">${metric('sleep', 'שינה', 'moon', 'שע׳', true, sl)}${metric('strain', 'Strain', 'bolt', '', true, st)}${metric('resting_hr', 'דופק מנוחה', 'pulse', 'bpm', false, rhr)}${metric('hrv', 'HRV', 'heart', 'ms', true, hrv)}</div>
  <div class="seg sm">${RANGES.map(([n, l]) => `<button class="${days === n ? 'on' : ''}" data-a="go" data-v="#/body?t=rec&r=${n}">${l}</button>`).join('')}</div>
  <section class="card"><div class="ch-h"><h2>מגמת התאוששות</h2></div>${areaChart(L(rs), 'recovery')}</section>
  <section class="card"><div class="ch-h"><h2>שינה</h2></div>${areaChart(L(sl), 'sleep')}</section>`;
  countUp();
}
async function viewCharts(head, p) {
  const k = MET[p.get('k')] ? p.get('k') : 'weight', days = +(p.get('r') || 90);
  const s = await api(`/api/fit/series?kind=${k}&days=${days}`);
  app.innerHTML = `${head}<div class="chips scroll">${Object.entries(MET).map(([kk, [l]]) => `<button class="chip ${kk === k ? 'on' : ''}" data-a="go" data-v="#/body?t=charts&k=${kk}&r=${days}">${l}</button>`).join('')}</div>
  <div class="seg sm">${RANGES.map(([n, l]) => `<button class="${days === n ? 'on' : ''}" data-a="go" data-v="#/body?t=charts&k=${k}&r=${n}">${l}</button>`).join('')}</div>
  <section class="card"><div class="ch-h"><h2>${MET[k][0]}</h2><span class="mt">${MET[k][1]}</span></div>${areaChart(s.points, k, { h: 200 })}${stats(s.points, MET[k][1])}</section>
  <p class="mt center">רק ימים עם נתון אמיתי מוצגים — בלי השלמות ובלי הערכות.${['recovery', 'sleep', 'strain', 'hrv', 'resting_hr', 'steps'].includes(k) ? ' הנתונים מ-WHOOP / Apple או מהזנה ידנית.' : ''}</p>`;
}
const MLAB = { weight: ['משקל', 'ק"ג'], belly: ['בטן', 'ס"מ'], waist: ['מותניים', 'ס"מ'], chest: ['חזה', 'ס"מ'], arm_r: ['יד ימין', 'ס"מ'], arm_l: ['יד שמאל', 'ס"מ'], leg_r: ['רגל ימין', 'ס"מ'], leg_l: ['רגל שמאל', 'ס"מ'] };
async function viewMeasures(head) {
  const [r, wk] = await Promise.all([api('/api/fit/measures'), api('/api/fit/week')]);
  const ms = r.measures, last = ms.at(-1), prev = ms.at(-2), first = ms[0];
  const wpts = ms.filter((m) => m.weight).map((m) => ({ d: m.day, v: +m.weight }));
  const delta = (k) => { if (!last || last[k] == null || prev?.[k] == null) return ''; const df = last[k] - prev[k]; return `<em class="${df === 0 ? '' : df < 0 ? 'dn' : 'upx'}" dir="ltr">${df > 0 ? '+' : ''}${n1(df)}</em>`; };
  app.innerHTML = `${head}
  ${last ? `<section class="card"><div class="ch-h"><h2>מדידה אחרונה</h2><span class="mt">${heDate(last.day, { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    <div class="mgrid2">${Object.keys(MLAB).filter((k) => last[k] != null).map((k) => `<div><span>${MLAB[k][0]}</span><b>${n1(last[k])}<small>${MLAB[k][1]}</small></b>${delta(k)}</div>`).join('')}</div>
    ${first && first !== last && first.weight && last.weight ? `<p class="mt">מאז ${shortDate(first.day)}: <b dir="ltr">${last.weight - first.weight > 0 ? '+' : ''}${n1(last.weight - first.weight)} ק"ג</b></p>` : ''}
    ${r.next_due ? `<p class="mt">המדידה הבאה המומלצת: ${heDate(r.next_due, { day: 'numeric', month: 'long' })} — בלי תזכורות יומיות</p>` : ''}</section>` : ''}
  <section class="card"><div class="ch-h"><h2>משקל</h2></div>${areaChart(wpts, 'weight')}</section>
  <details class="card add-m" ${ms.length ? '' : 'open'}><summary><h2>${ic('plus')}מדידה חדשה</h2></summary><form id="msF"><div class="grid2">${Object.entries(MLAB).map(([k, [l, u]]) => `<label class="f">${l} <small>(${u})</small><input class="inp" name="${k}" type="number" step="0.1" min="0" inputmode="decimal" placeholder="${last?.[k] ?? ''}"></label>`).join('')}
    <label class="f">תאריך<input class="inp" name="day" type="date" value="${todayISO()}" max="${todayISO()}"></label><label class="f">תמונה (לא חובה)<input class="inp" name="photo" type="file" accept="image/*"></label></div>
    <label class="f">הערה<input class="inp" name="note" maxlength="200"></label><button class="btn pri wide" style="margin-top:12px">שמירת מדידה</button></form></details>
  <section class="card"><h2>השבוע</h2><div class="stats"><div><span>ממוצע קלוריות</span><b>${n0(wk.avg.kcal)}</b></div><div><span>ממוצע חלבון</span><b>${n0(wk.avg.protein)}</b></div><div><span>אימונים</span><b>${wk.workouts}</b></div><div><span>ימים מתועדים</span><b>${wk.logged_days}/7</b></div></div>
    ${wk.improving.length ? `<p class="mt">משתפר ב: ${wk.improving.map(esc).join(', ')}</p>` : ''}${wk.points.map((x) => `<p class="mt">• ${esc(x)}</p>`).join('')}<a class="link" href="#/summary">סיכום תקופתי מלא</a></section>
  <div class="sec-h"><h2>כל המדידות</h2></div>
  <section class="card list">${ms.slice().reverse().map((m) => `<div class="li"><div class="t"><b>${heDate(m.day, { day: 'numeric', month: 'short', year: 'numeric' })}</b><small>${Object.keys(MLAB).filter((k) => m[k] != null).map((k) => `${MLAB[k][0]} ${n1(m[k])}`).join(' · ')}${m.note ? ' · ' + esc(m.note) : ''}</small></div>
    ${m.photo ? `<button class="x" data-a="photo" data-v="${m.id}" aria-label="תמונה">${ic('img')}</button>` : ''}<button class="x" data-a="delMeasure" data-v="${m.id}" aria-label="מחיקה">${ic('trash')}</button></div>`).join('') || '<div class="empty sm">אין מדידות</div>'}</section>`;
  $('#msF').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), body = {};
    for (const [k, v] of f.entries()) if (k !== 'photo' && v !== '') body[k] = k in MLAB ? +v : v;
    if (!Object.keys(body).some((k) => k in MLAB)) { toast('הזינו לפחות מדד אחד'); return; }
    const file = f.get('photo');
    if (file && file.size) { if (file.size > 8e6) { toast('התמונה גדולה מדי'); return; } body.photo = await shrink(file); }
    try { await api('/api/fit/measures', { method: 'POST', body, queue: !body.photo }); celebrate('המדידה נשמרה'); render(); } catch { /* */ }
  };
}
function shrink(file) {
  return new Promise((res) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1080 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.8)); };
    img.src = u;
  });
}
async function viewSummary() {
  const s = await api('/api/fit/period');
  app.innerHTML = `${top('סיכום תקופתי', 'מגמות לאורך זמן', '', '#/body?t=measures')}
  <section class="card"><h2>שינוי מאז המדידה הראשונה</h2>${Object.keys(s.diff).length ? `<div class="mgrid2">${Object.entries(s.diff).map(([k, v]) => `<div><span>${MLAB[k]?.[0] || esc(k)}</span><b dir="ltr">${v > 0 ? '+' : ''}${n1(v)}<small>${MLAB[k]?.[1] || ''}</small></b></div>`).join('')}</div>` : '<p class="mt">צריך לפחות שתי מדידות.</p>'}</section>
  <section class="card"><h2>תזונה לפי חודש</h2>${s.nutrition_by_month.length ? `<div class="list">${s.nutrition_by_month.map((m) => `<div class="li"><div class="t"><b>${m.mon}</b><small>${m.days} ימים מתועדים</small></div><div class="v">${n0(m.kcal)}<small>קק"ל · ${n0(m.protein)} ח' ביום</small></div></div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>
  <section class="card"><h2>אימונים לפי חודש</h2>${s.workouts_by_month.length ? `<div class="list">${s.workouts_by_month.map((m) => `<div class="li"><div class="t"><b>${m.mon}</b></div><div class="v">${m.n}<small>אימונים</small></div></div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>
  <section class="card"><h2>תרגילים</h2>${s.exercises.length ? `<div class="list">${s.exercises.map((x) => `<div class="li"><div class="t"><b>${esc(x.exercise)}</b><small>${x.sessions} אימונים</small></div>${pill(x.trend)}</div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>`;
}

// ---------------------------------------------------------------- AI Coach
const QUICK = ['איך אני היום?', 'כמה חלבון נשאר לי?', 'האם כדאי להתאמן היום?', 'איך הייתה ההתאוששות שלי?', 'איך התקדמתי השבוע?', 'כמה הוצאתי היום?', 'מה כדאי לי לאכול עכשיו?'];
async function viewCoach() {
  const h = await api('/api/fit/coach');
  const ai = h.ai || {}, on = ai.status === 'connected';
  app.innerHTML = `${top('Coach', on ? 'Gemini · עונה מהנתונים שלך' : 'עונה מהנתונים שלך · מבוסס כללים', gearBtn)}
  <div class="chat" id="chat">${h.messages.length ? h.messages.map(bubble).join('') : `<div class="coach-hi">${ic('spark')}<b>שלום! אני המאמן שלך.</b><span>אני רואה את הארוחות, האימונים, המדידות וההתאוששות שלך — ועונה רק מהם. אם חסר לי נתון, אגיד.</span></div>`}</div>
  ${on ? '' : `<p class="mt center">${esc(ai.label || 'בלי מודל שפה — עונה על השאלות הנפוצות.')}${LOCAL ? ' · <a href="#/settings">הוספת מפתח Gemini</a>' : ''}</p>`}
  <div class="composer"><div class="chips scroll">${QUICK.map((q) => `<button class="chip" data-a="ask" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form id="askF" class="row"><textarea class="inp" name="q" rows="1" placeholder="שאלו על היום, האימונים או התזונה" required maxlength="2000"></textarea><button class="send" aria-label="שליחה">${ic('send')}</button></form></div>`;
  const ta = $('#askF textarea');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#askF').requestSubmit(); } });
  $('#askF').onsubmit = (e) => { e.preventDefault(); const q = ta.value.trim(); if (q) { ta.value = ''; ta.style.height = 'auto'; ask(q); } };
  scrollChat();
}
const bubble = (m) => `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}"><p>${esc(m.text)}</p>${m.role !== 'user' && m.meta?.used?.length ? `<div class="used">${m.meta.used.map((u) => `<span>${esc(u)}</span>`).join('')}</div>` : ''}</div>`;
const scrollChat = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: reduce ? 'auto' : 'smooth' }));
async function ask(q) {
  if (S.coachBusy) return;
  S.coachBusy = true;
  const c = $('#chat'); $('.coach-hi', c)?.remove();
  c.insertAdjacentHTML('beforeend', bubble({ role: 'user', text: q }) + '<div class="msg bot typing" id="typing"><i></i><i></i><i></i></div>');
  scrollChat();
  try {
    const r = await api('/api/fit/coach', { method: 'POST', body: { q } });
    $('#typing')?.remove();
    c.insertAdjacentHTML('beforeend', bubble({ role: 'coach', text: r.answer + (r.question ? '\n' + r.question : ''), meta: { used: r.used } }) + (r.engine_error ? `<p class="mt center">${esc(r.engine_error)}</p>` : ''));
  } catch { $('#typing')?.remove(); } finally { S.coachBusy = false; scrollChat(); }
}

// ---------------------------------------------------------------- עוד: הגדרות, היסטוריה, חיבורים, גיבוי
async function viewMore() {
  const row = (href, icon, t, s, a = '') => `<${href ? `a href="${href}"` : `button data-a="${a}"`} class="mrow">${ic(icon)}<div><b>${t}</b><small>${s}</small></div>${ic('fwd', 'chev')}</${href ? 'a' : 'button'}>`;
  app.innerHTML = `${top('עוד', LOCAL ? 'הנתונים שמורים באייפון שלך' : esc(S.me.user.email || ''), '', '#/home')}
  <section class="card list">${row('#/settings', 'user', 'פרופיל, יעדים ומפתחות', 'גיל, גובה, יעדים יומיים' + (LOCAL ? ', Gemini ו-USDA' : ''))}${row('#/history', 'cal', 'היסטוריה', 'כל יום שתועד: ארוחות, אימונים, מדידות')}
    ${row('#/summary', 'chart', 'סיכום תקופתי', 'שינויים לאורך חודשים')}${row('#/connect', 'link', 'חיבורים', 'WHOOP · Apple Health · מאגרי תזונה · Coach')}
    ${row('', 'db', 'גיבוי ושחזור', LOCAL ? 'שמירת קובץ גיבוי, או שחזור ממנו' : 'ייצוא כל הנתונים', 'backup')}${row('', 'phone', 'התקנה באייפון', 'הוספה למסך הבית', 'install')}
    ${LOCAL ? '' : row('', 'out', 'יציאה', 'הנתונים נשארים בשרת', 'logout')}</section>
  <p class="mt center">MY FIT · ${LOCAL ? 'מצב אישי באייפון (בלי שרת)' : 'מחובר לשרת'}</p>`;
}
async function viewSettings() {
  const p = S.me.profile, t = p.targets, st = S.me.settings || {};
  app.innerHTML = `${top('פרופיל ויעדים', '', '', '#/more')}
  <form id="pF"><section class="card"><h2>פרטים</h2><div class="grid2">
    <label class="f">שם<input class="inp" name="name" value="${esc(p.name || S.me.user.name || '')}" maxlength="40"></label><label class="f">גיל<input class="inp" name="age" type="number" min="10" max="100" value="${p.age}"></label>
    <label class="f">גובה (ס"מ)<input class="inp" name="height_cm" type="number" min="100" max="250" value="${p.height_cm}"></label>
    <label class="f">מין<select class="inp" name="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>זכר</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>נקבה</option></select></label>
    <label class="f">אימונים בשבוע<input class="inp" name="workouts_per_week" type="number" min="0" max="14" value="${p.workouts_per_week}"></label><label class="f">מדידה כל (ימים)<input class="inp" name="measure_every_days" type="number" min="7" max="180" value="${p.measure_every_days || 42}"></label></div>
    <p class="mt">המשקל מתעדכן מהמדידות (במסך "גוף").</p></section>
  <section class="card"><h2>יעדים יומיים</h2><div class="grid2">
    <label class="f">קלוריות מינימום<input class="inp" name="kcal_min" type="number" value="${t.kcal_min}"></label><label class="f">קלוריות מקסימום<input class="inp" name="kcal_max" type="number" value="${t.kcal_max}"></label>
    <label class="f">חלבון (ג')<input class="inp" name="protein" type="number" value="${t.protein}"></label><label class="f">פחמימות (ג')<input class="inp" name="carbs" type="number" value="${t.carbs}"></label>
    <label class="f">שומן (ג')<input class="inp" name="fat" type="number" value="${t.fat}"></label></div>
    <p class="mt">המערכת לא משנה יעדים לבד — רק אתה. אימון לא מוסיף קלוריות ליעד.</p></section>
  <button class="btn pri wide">שמירה</button></form>
  ${LOCAL ? `<form id="kF"><section class="card"><h2>מפתחות (נשמרים רק באייפון)</h2>
    <label class="f">מפתח Gemini — כדי שהמאמן יענה על כל שאלה <small>${st.gemini_key ? '· שמור ✓' : '· לא הוגדר'}</small><input class="inp" name="gemini_key" type="password" autocomplete="off" placeholder="${st.gemini_key ? 'להחלפה — הדביקו מפתח חדש' : 'מדביקים כאן את המפתח מ-aistudio.google.com'}"></label>
    <label class="f">מפתח USDA — מסיר את מגבלת 30 החיפושים בשעה <small>${st.usda_key ? '· שמור ✓' : '· מפתח ציבורי'}</small><input class="inp" name="usda_key" type="password" autocomplete="off" placeholder="לא חובה"></label>
    <p class="mt">המפתחות נשמרים רק באייפון ונשלחים רק ל-Google (Gemini) או ל-USDA. הם לא מוצגים שוב אחרי שמירה.</p>
    <div class="grid2"><button class="btn pri">שמירת מפתחות</button><button class="btn sec" type="button" data-a="clearKeys">מחיקת מפתחות</button></div></section></form>` : ''}
  <section class="card"><h2>המטרות שלך</h2>${(p.goals || []).map((gg) => `<p class="goal">${ic('check')}${esc(gg)}</p>`).join('')}</section>`;
  $('#pF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    const body = { name: f.name || null, age: +f.age, height_cm: +f.height_cm, sex: f.sex, workouts_per_week: +f.workouts_per_week, measure_every_days: +f.measure_every_days,
      targets: { kcal_min: +f.kcal_min, kcal_max: +f.kcal_max, protein: +f.protein, carbs: +f.carbs, fat: +f.fat } };
    try { const np = await api('/api/fit/profile', { method: 'PUT', body }); S.me.profile = np; if (np.name) S.me.user.name = np.name; celebrate('נשמר'); } catch { /* */ }
  };
  if (LOCAL) $('#kF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), body = {};
    for (const k of ['gemini_key', 'usda_key']) if (String(f[k]).trim()) body[k] = String(f[k]).trim();
    if (!Object.keys(body).length) { toast('לא הודבק מפתח'); return; }
    await api('/api/fit/settings', { method: 'PUT', body }); S.me = await api('/api/fit/me'); celebrate('המפתחות נשמרו'); render();
  };
}
async function viewHistory(p) {
  const day = p.get('d');
  if (!day) {
    const r = await api('/api/fit/days');
    app.innerHTML = `${top('היסטוריה', 'כל יום שתועד', '', '#/more')}<section class="card list">${r.days.map((dd) => `<a class="li" href="#/history?d=${dd}"><div class="t"><b>${heDate(dd)}</b></div>${ic('fwd', 'chev')}</a>`).join('') || '<div class="empty sm">עוד אין ימים מתועדים</div>'}</section>`;
    return;
  }
  const h = await api('/api/fit/history?day=' + day);
  app.innerHTML = `${top(heDate(day, { day: 'numeric', month: 'long' }), heDate(day, { weekday: 'long', year: 'numeric' }), '', '#/history')}
  <section class="card"><div class="stats"><div><span>קלוריות</span><b>${n0(h.intake.kcal)}</b></div><div><span>חלבון</span><b>${n0(h.intake.protein)}</b></div><div><span>פחמימות</span><b>${n0(h.intake.carbs)}</b></div><div><span>שומן</span><b>${n0(h.intake.fat)}</b></div></div>
    <div class="grid2" style="margin-top:12px"><button class="btn sec sm" data-a="openDay" data-v="${day}">${ic('food')}עריכת ארוחות</button><button class="btn sec sm" data-a="manualDay" data-v="${day}">${ic('edit')}נתוני גוף</button></div></section>
  <section class="card"><h2>ארוחות</h2>${h.meals.length ? `<div class="list">${h.meals.flatMap((m) => m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${esc(m.time || '')} · ${n1(i.grams)} ג' · ${esc(i.source)}</small></div><div class="v">${n0(i.kcal)}<small>${n1(i.protein)} ח'</small></div></div>`)).join('')}</div>` : '<p class="mt">אין ארוחות.</p>'}</section>
  <section class="card"><h2>אימונים</h2>${h.workouts.length ? h.workouts.map((w) => `<p><b>${esc(w.title)}</b> <span class="mt">${w.sets.length} סטים${w.minutes ? ' · ' + n0(w.minutes) + ' דק׳' : ''}</span></p>`).join('') : '<p class="mt">אין אימונים.</p>'}</section>
  <section class="card"><h2>פעילות והתאוששות</h2>${h.activity.filter((x) => x.kind !== 'workout').length ? `<div class="list">${h.activity.filter((x) => x.kind !== 'workout').map((x) => `<div class="li"><div class="t"><b>${esc(MET[x.kind]?.[0] || ({ active_kcal: 'קלוריות פעילות' })[x.kind] || x.kind)}</b><small>${SRC_HE[x.source] || esc(x.source)}</small></div><div class="v">${n1(x.value)}</div></div>`).join('')}</div>` : '<p class="mt">אין נתונים.</p>'}</section>
  ${h.measures.length ? `<section class="card"><h2>מדידות</h2>${h.measures.map((m) => `<p class="mt">${Object.keys(MLAB).filter((k) => m[k] != null).map((k) => `${MLAB[k][0]} ${n1(m[k])}`).join(' · ')}</p>`).join('')}</section>` : ''}`;
}
async function viewConnect(p) {
  const s = await api('/api/fit/sources');
  if (p.get('whoop') === 'ok') toast('WHOOP חובר והנתונים סונכרנו');
  if (p.get('whoop') === 'failed' || p.get('whoop') === 'denied') toast('החיבור ל-WHOOP לא הושלם');
  const W = s.whoop, Ap = s.apple, st = S.me.settings || {};
  if (LOCAL) {
    app.innerHTML = `${top('חיבורים', 'מה מחובר ומה דורש שרת', '', '#/more')}
    <section class="card"><div class="row"><h2 class="grow">WHOOP</h2><span class="pill m">דורש שרת</span></div><p class="mt">${esc(W.label || 'חיבור אוטומטי ל-WHOOP דורש שרת')}.</p><button class="btn ghost sm" data-a="manual" data-v="recovery,sleep,strain,resting_hr,hrv">${ic('plus')}הזנת התאוששות ושינה</button></section>
    <section class="card"><div class="row"><h2 class="grow">Apple Health</h2><span class="pill m">דורש שרת</span></div><p class="mt">${esc(Ap.label || 'סנכרון אוטומטי דורש שרת')}.${Ap.healthkit_direct ? ' ' + esc(Ap.healthkit_direct) + '.' : ''}</p><button class="btn ghost sm" data-a="manual" data-v="steps,active_kcal">${ic('plus')}הזנת צעדים ופעילות</button></section>
    <section class="card"><div class="row"><h2 class="grow">מאגרי תזונה</h2><span class="pill g">מחובר</span></div><p class="mt">USDA FoodData Central (ערכים ל-100 גרם) ו-Open Food Facts (ברקודים), ישירות מהאייפון.${st.usda_key ? ' עם המפתח האישי שלך.' : ' במפתח הציבורי (30 חיפושים בשעה).'}</p></section>
    <section class="card"><div class="row"><h2 class="grow">Coach (Gemini)</h2><span class="pill ${st.gemini_key ? 'g' : 'm'}">${st.gemini_key ? 'מחובר' : 'לא הוגדר'}</span></div><p class="mt">${st.gemini_key ? 'עונה על כל שאלה, רק מהנתונים שלך.' : 'בלי מפתח עונה על השאלות הנפוצות. מפתח חינמי מוסיפים ב<a href="#/settings">הגדרות</a>.'}</p></section>`;
    return;
  }
  app.innerHTML = `${top('חיבורים', 'רק נתונים שהתקבלו בפועל מוצגים', '', '#/more')}
  <section class="card"><div class="row"><h2 class="grow">WHOOP</h2><span class="pill ${W.status === 'connected' ? 'g' : 'm'}">${{ connected: 'מחובר', not_connected: 'לא מחובר', not_configured: 'לא מוגדר בשרת' }[W.status] || ''}</span></div>
    ${W.status === 'connected' ? `<p class="mt">סנכרון אחרון: ${esc(W.last_sync || '—')}${W.last_error ? ' · ' + esc(W.last_error) : ''}</p><div class="row"><button class="btn ghost sm" data-a="whoopSync">סנכרון עכשיו</button><button class="link danger" data-a="whoopOff">ניתוק</button></div>`
      : W.status === 'not_connected' ? '<a class="btn pri sm" href="/api/fit/whoop/connect">חיבור ל-WHOOP</a><p class="mt">תועברו לדף ההתחברות הרשמי של WHOOP ותאשרו אילו נתונים לשתף.</p>'
        : `<p class="mt">כדי לחבר צריך פעם אחת ליצור אפליקציה בפורטל המפתחים של WHOOP ולהגדיר בשרת ${esc(W.needs)}.</p>`}
    <p class="mt">מקבל: אימונים וקלוריות באימון, דופק, שינה, התאוששות, HRV ו-Strain.</p></section>
  <section class="card"><div class="row"><h2 class="grow">Apple Health</h2><span class="pill ${Ap.status === 'receiving' ? 'g' : 'm'}">${Ap.status === 'receiving' ? `מקבל נתונים · ${Ap.records} רשומות` : 'לא מחובר'}</span></div>
    <p class="mt">${esc(Ap.healthkit_direct)}. במקום זה יש שתי דרכים שעובדות:</p>
    <p><b>1. סנכרון יומי אוטומטי (קיצור דרך באייפון)</b></p>
    <ol class="steps"><li>אפליקציית <b>קיצורים</b> ← אוטומציה ← שעה ביום (למשל 22:00).</li><li>"מצא דגימות בריאות": צעדים, אנרגיה פעילה, משקל — של היום.</li><li>"קבל תוכן של כתובת URL": POST, גוף JSON עם <code>steps</code>, <code>active_kcal</code>, <code>weight</code>.</li><li>הכתובת האישית שלכם:</li></ol>
    <div class="code" id="ingUrl">${esc(s.ingest_url)}</div><div class="row" style="margin-top:8px"><button class="btn ghost sm" data-a="copyUrl">העתקה</button><button class="link" data-a="rotate">כתובת חדשה</button></div>
    ${Ap.shortcut ? `<p class="mt">קליטה אחרונה מקיצור הדרך: ${esc(Ap.shortcut.last)}</p>` : ''}
    <p><b>2. ייבוא קובץ מאפליקציית Health</b></p><p class="mt">Health ← תמונת הפרופיל ← ייצוא כל נתוני הבריאות ← שמירה בקבצים, ואז לבחור כאן:</p>
    <input class="inp" type="file" id="apF" accept=".zip,.xml"><div id="apR" class="mt"></div></section>`;
  $('#apF').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; $('#apR').textContent = 'מעבד את הקובץ… (קובץ גדול יכול לקחת דקה)';
    try { const r = await api('/api/fit/apple/import', { method: 'POST', body: f, raw: true }); $('#apR').textContent = `נקלטו ${r.days} ימים, ${r.workouts} אימונים, ${r.weights} מדידות משקל (מ-${r.since}).`; } catch { $('#apR').textContent = ''; }
  };
}
function download(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------------------------------------------------------------- פעולות (data-a)
const A = {
  authMode: (b, v) => showAuth(v),
  go: (b, v) => { location.hash = v; },
  goToday: () => { S.day = todayISO(); render(); },
  day: (b, v) => { S.day = shift(S.day, +v); if (S.day > todayISO()) S.day = todayISO(); S.draft = null; render(); },
  manual: (b, v) => manualSheet(location.hash.startsWith('#/body') || location.hash.startsWith('#/connect') ? todayISO() : S.day, v ? v.split(',') : null),
  manualDay: (b, v) => manualSheet(v),
  openDay: (b, v) => { S.day = v; location.hash = '#/food'; },
  foodMode: (b, v) => { location.hash = `#/food?m=${v}`; },
  pickOpt: (b, v) => { const o = S._opts[+v]; S.draft = [{ name: o.name, grams: null, state: null, ask: ['כמה גרם אכלת?'], options: [o], pick: 0 }]; render(); },
  useFood: (b, v) => { const f = S._foods.find((x) => x.id === +v); if (!f) return; S.draft = [{ name: f.name, grams: null, state: f.state, ask: ['כמה גרם אכלת?'], options: [{ name: f.name, per100: f.per100, source: f.source, source_ref: f.source_ref }], pick: 0 }]; render(); },
  favFood: async (b, v) => { await api(`/api/fit/foods/${v}/favorite`, { method: 'POST' }); renderAdd('saved'); },
  dropDraft: (b, v) => { S.draft.splice(+v, 1); if (!S.draft.length) S.draft = null; render(); },
  cancelDraft: () => { S.draft = null; render(); },
  saveDraft: async (b) => {
    b.disabled = true;
    const items = S.draft.map((it) => { const o = it.options[it.pick]; return { name: it.match ? o.name : it.name, grams: it.grams, state: it.state, per100: o.per100, source: o.source, source_ref: o.source_ref, brand: o.brand }; });
    try {
      const r = await api('/api/fit/meals', { method: 'POST', body: { items, day: S.day, time: $('#dTime').value, slot: $('#dSlot').value || null, note: $('#dNote').value || null }, queue: true });
      S.draft = null; celebrate('נשמר ביומן', r?.total ? `${n0(r.total.kcal)} קק"ל · ${n0(r.total.protein)} ג' חלבון` : ''); render();
    } catch { b.disabled = false; }
  },
  editItem: (b, v) => {
    const [id, g] = v.split('|');
    sheet('שינוי כמות', `<form id="eF"><label class="f">כמה גרם<input class="inp" name="g" type="number" min="1" step="1" inputmode="numeric" value="${Math.round(+g)}" required></label><p class="mt">הערכים יחושבו מחדש לפי אותו מקור.</p><button class="btn pri wide">עדכון</button></form>`, (el, close) => {
      $('#eF', el).onsubmit = async (e) => { e.preventDefault(); try { await api('/api/fit/items/' + id, { method: 'PATCH', body: { grams: +new FormData(e.target).get('g') } }); close(); toast('עודכן'); render(); } catch { /* */ } };
    });
  },
  delItem: async (b, v) => { if (!confirm('למחוק את הפריט?')) return; await api('/api/fit/items/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  pastWo: () => { live.set(newLive(true)); render(); },
  editWo: async (b, v) => { const d = await api('/api/fit/workouts'); const w = d.workouts.find((x) => x.id === +v); if (!w) return; live.set(newLive(true, w)); render(); },
  delWo: async (b, v) => { if (!confirm('למחוק את האימון?')) return; await api('/api/fit/workouts/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  exChart: async (b, v) => {
    const pr = await api('/api/fit/progress'), x = pr.exercises.find((e) => e.exercise === v); if (!x) return;
    MET._ex = [v, 'ק"ג (כוח משוער)', 'var(--kcal)'];
    sheet(v, `${areaChart(x.series.map((s) => ({ d: s.day, v: s.e1rm })), '_ex')}<div class="stats"><div><span>שיא</span><b dir="ltr">${x.pr ? `${n1(x.pr.weight)}×${x.pr.reps}` : '—'}</b></div><div><span>אימונים</span><b>${x.sessions}</b></div><div><span>מגמה</span><b>${esc(x.trend)}</b></div></div>
      <p class="mt">הגרף מציג כוח משוער לחזרה אחת (נוסחת Epley) — מדד להשוואה בין אימונים, לא מקסימום אמיתי.</p>`);
  },
  cancelLive: () => { const w = live.get(); if (w && (w.ex.length || w.editId) && !confirm(w.editId ? 'לצאת בלי לשמור שינויים?' : 'לבטל את האימון? הסטים לא יישמרו')) return; live.clear(); clearInterval(tick); if (location.hash === '#/train') render(); else location.hash = '#/train'; },
  lGroup: (b, v) => { const w = live.get(); w.groups = w.groups.includes(v) ? w.groups.filter((x) => x !== v) : [...w.groups, v]; live.set(w); b.classList.toggle('on'); },
  lQuickEx: (b, v) => { const w = live.get(); w.ex.push({ name: v, sets: [{ w: '', r: '', done: false }] }); live.set(w); render(); },
  lDelEx: (b, v) => { const w = live.get(); if (w.ex[+v].sets.some((s) => s.done) && !confirm('להסיר את התרגיל והסטים שלו?')) return; w.ex.splice(+v, 1); live.set(w); render(); },
  lAddSet: (b, v) => { const w = live.get(), e = w.ex[+v], ls = e.sets.at(-1) || { w: '', r: '' }; e.sets.push({ w: ls.w, r: ls.r, done: false }); live.set(w); render(); },
  lDelSet: (b, v) => { const w = live.get(); w.ex[+v].sets.pop(); live.set(w); render(); },
  lDone: (b, v) => {
    const [i, k] = v.split('|').map(Number), w = live.get(), s = w.ex[i].sets[k], row = b.closest('.sr');
    const [wi, ri] = $$('input', row); s.w = wi.value || wi.placeholder || ''; s.r = ri.value || ri.placeholder || '';
    if (!s.done && s.r === '') { toast('כמה חזרות?'); ri.focus(); return; }
    s.done = !s.done;
    if (s.done && !w.past) w.rest = { until: Date.now() + w.restDur * 1000, dur: w.restDur }; else if (!s.done) delete w.rest;
    live.set(w); render();
  },
  lRestDur: (b, v) => { const w = live.get(); w.restDur = Math.max(15, Math.min(600, w.restDur + +v)); live.set(w); render(); },
  restAdj: (b, v) => { const w = live.get(); if (!w?.rest) return; w.rest.until += +v * 1000; w.rest.dur = Math.max(1, w.rest.dur + +v); live.set(w); renderRest(); },
  restSkip: () => { const w = live.get(); if (!w) return; delete w.rest; live.set(w); renderRest(); },
  finishLive: (b) => { b.disabled = true; finishLive().catch(() => { b.disabled = false; }); },
  delMeasure: async (b, v) => { if (!confirm('למחוק את המדידה?')) return; await api('/api/fit/measures/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  photo: async (b, v) => { const r = await api(`/api/fit/measures/${v}/photo`); sheet('תמונת התקדמות', `<img class="photo" src="${esc(r.photo)}" alt="תמונת התקדמות">`); },
  ask: (b, v) => ask(v),
  copyUrl: () => { navigator.clipboard?.writeText($('#ingUrl').textContent).then(() => toast('הועתק')); },
  rotate: async () => { if (!confirm('ליצור כתובת חדשה? הקודמת תפסיק לעבוד (צריך לעדכן בקיצור הדרך)')) return; await api('/api/fit/apple/token/rotate', { method: 'POST' }); render(); },
  whoopSync: async () => { toast('מסנכרן…'); const r = await api('/api/fit/whoop/sync', { method: 'POST' }); toast(`סונכרנו: ${r.cycles} ימים, ${r.workouts} אימונים, ${r.recovery} התאוששות, ${r.sleep} שינה`); render(); },
  whoopOff: async () => { if (!confirm('לנתק את WHOOP? הנתונים שכבר התקבלו נשארים')) return; await api('/api/fit/whoop', { method: 'DELETE' }); render(); },
  clearKeys: async () => { if (!confirm('למחוק את המפתחות מהאייפון?')) return; await api('/api/fit/settings', { method: 'PUT', body: { gemini_key: '', usda_key: '' } }); S.me = await api('/api/fit/me'); toast('נמחקו'); render(); },
  backup: () => {
    sheet('גיבוי ושחזור', `<p class="mt">${LOCAL ? 'כל הנתונים נשמרים באייפון. כדאי לשמור קובץ גיבוי מדי פעם (בקבצים / iCloud) — אם האפליקציה תימחק, משחזרים ממנו.' : 'ייצוא כל הנתונים שלך מהשרת.'}</p>
      <button class="btn pri wide" data-a="exportAll">${ic('db')}שמירת קובץ גיבוי</button>
      ${LOCAL ? `<label class="btn sec wide">${ic('db')}שחזור מקובץ גיבוי<input type="file" id="impF" accept=".json,application/json" hidden></label><p class="mt">שחזור מחליף את כל הנתונים שבאייפון בנתונים שבקובץ.</p>`
        : '<a class="btn sec wide" href="/api/fit/export/meals.csv">ייצוא ארוחות ל-CSV</a>'}`, (el, close) => {
      const f = $('#impF', el);
      if (f) f.onchange = async () => {
        const file = f.files[0]; if (!file) return;
        let data; try { data = JSON.parse(await file.text()); } catch { toast('הקובץ לא תקין'); return; }
        if (!confirm(`לשחזר מהגיבוי מ-${String(data.exported_at || '').slice(0, 10)}? הנתונים הנוכחיים באייפון יוחלפו`)) return;
        try { const r = await api('/api/fit/import', { method: 'POST', body: data }); close(); S.me = await api('/api/fit/me'); celebrate('שוחזר', `${r.meals} ארוחות · ${r.workouts} אימונים`); render(); } catch { /* */ }
      };
    });
  },
  exportAll: async () => {
    if (!LOCAL) { location.href = '/api/fit/export.json'; return; }
    const d = await api('/api/fit/export.json');
    download(`myfit-backup-${todayISO()}.json`, JSON.stringify(d)); toast('קובץ הגיבוי נשמר');
  },
  install: () => sheet('התקנה באייפון', `<ol class="steps"><li>פותחים את הכתובת ב-<b>Safari</b>.</li><li>לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה).</li><li>בוחרים <b>"הוספה למסך הבית"</b> ← "הוסף".</li><li>פותחים את MY FIT מהאייקון — במסך מלא, כמו אפליקציה.</li></ol>
    ${LOCAL ? '<p class="mt">חשוב: הנתונים נשמרים בתוך האפליקציה שבמסך הבית. פתיחה של הכתובת בספארי רגיל מראה נתונים נפרדים — לכן משתמשים רק באייקון.</p>' : ''}`),
  logout: async () => { await api('/api/auth/logout', { method: 'POST' }); location.reload(); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const f = A[b.dataset.a]; if (f) { e.preventDefault(); f(b, b.dataset.v); }
});

// ---------------------------------------------------------------- ניתוב + מעברים
const VIEWS = { home: viewHome, food: viewFood, train: viewTrain, body: viewBody, coach: viewCoach, more: viewMore, settings: viewSettings, history: viewHistory, connect: viewConnect, summary: viewSummary };
const TAB = { more: 'home', settings: 'home', history: 'home', connect: 'home', summary: 'body' };
let _seq = 0, _lastRoute = '';
async function render() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [route, qs] = h.split('?');
  const v = VIEWS[route] ? route : 'home';
  $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (TAB[v] || v)));
  document.body.dataset.view = v;
  if (v !== 'train') { clearInterval(tick); document.body.classList.remove('resting'); }
  const my = ++_seq;
  try {
    await VIEWS[v](new URLSearchParams(qs || ''));
    if (my === _seq && !reduce) { app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter'); }
  } catch (e) { if (e.message !== 'auth') console.error(e); }
}
window.addEventListener('hashchange', () => { const r = location.hash.split('?')[0]; if (r !== _lastRoute) window.scrollTo(0, 0); _lastRoute = r; render(); });
async function boot() {
  try { S.me = await api('/api/fit/me'); } catch { return; }
  if (!$('#gK')) document.body.insertAdjacentHTML('beforeend', DEFS);
  $('#tabs').hidden = false;
  _lastRoute = location.hash.split('?')[0];
  await render();
  setTimeout(() => $('#splash').classList.add('out'), 150);
  queueFlush();
  if (live.get() && !location.hash.startsWith('#/train')) toast('יש אימון פעיל — לחצו על "אימונים" כדי להמשיך');
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register(LOCAL ? './sw.js' : '/fit/sw.js', LOCAL ? {} : { scope: '/fit/' }).catch(() => {});
boot();
