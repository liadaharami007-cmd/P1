// MY FIT — כושר, תזונה ומעקב משקל (PWA).
// רצה כולה בדפדפן (local.js): בתוך Claude — נשמר בענן הפרטי של המשתמש (cloud.js); מחוץ ל-Claude — במכשיר. ערכי תזונה מטבלת USDA מובנית (foods-db.js).
const LOCAL = true; // MY FIT רצה כולה בדפדפן: שמירה בענן הפרטי (בתוך Claude) או במכשיר. בלי שרת ובלי שירותים חיצוניים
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
const S = { me: null, day: todayISO(), opened: todayISO(), draft: null, coachBusy: false };
const STATE_HE = { cooked: 'מבושל', roasted: 'צלוי / אפוי', fried: 'מטוגן', raw: 'יבש / לא מבושל' };
const SLOT_HE = { breakfast: 'בוקר', lunch: 'צהריים', dinner: 'ערב', snack: 'נשנוש' };
const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const GROUPS = ['חזה', 'גב', 'כתפיים', 'יד קדמית', 'יד אחורית', 'רגליים', 'ישבן', 'בטן', 'כל הגוף'];
const COMMON_EX = ['לחיצת חזה במכונה', 'חתירה במכונה', 'לחיצת כתפיים במכונה', 'פרפר במכונה', 'לחיצת חזה', 'לחיצת חזה בשיפוע', 'פרפר', 'מתח', 'משיכת פולי עליון', 'חתירה בכבל', 'חתירה במוט', 'לחיצת כתפיים', 'הרחקה לצדדים', 'כפיפת מרפק', 'פשיטת מרפק בכבל', 'סקוואט', 'לחיצת רגליים', 'דדליפט רומני', 'פשיטת ברכיים', 'כפיפת ברכיים', 'מכרעים', 'פלאנק'];
const MET = {
  weight: ['משקל', 'ק"ג', 'var(--ink2)'], kcal: ['קלוריות', 'קק"ל', 'var(--kcal)'], protein: ['חלבון', "ג'", 'var(--prot)'], carbs: ['פחמימות', "ג'", 'var(--carb)'], fat: ['שומן', "ג'", 'var(--fat)'],
  volume: ['נפח אימונים', 'ק"ג', 'var(--ink2)'], belly: ['היקף בטן', 'ס"מ', 'var(--kcal)'], waist: ['היקף מותניים', 'ס"מ', 'var(--prot)'], tdee: ['הוצאה משוערת', 'קק"ל', 'var(--carb)'],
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
  cloud: '<path d="M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 18z"/>', scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9.5a4 4 0 0 1 6 0l-2 2.5"/>',
  ruler: '<path d="M4 16 16 4l4 4L8 20z"/><path d="M8 12l2 2M11 9l1.5 1.5M14 6l2 2"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>', play: '<path d="M7 5v14l12-7z"/>',
  pill: '<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M10 7.8l3.9 5.6" transform="rotate(0)"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>', out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', img: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20 16l-5-5-8 8"/>',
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
function confirmSheet(text, yes = 'אישור', danger = true) {
  return new Promise((res) => {
    let done = false;
    const close = sheet('לאשר?', `<p class="cf-t">${esc(text)}</p><div class="grid2"><button class="btn sec" data-close>ביטול</button><button class="btn ${danger ? 'danger' : 'pri'}" id="cfYes">${esc(yes)}</button></div>`, (el, cl) => {
      $('#cfYes', el).onclick = () => { done = true; cl(); res(true); };
    });
    const t = setInterval(() => { if (!document.querySelector('#cfYes')) { clearInterval(t); if (!done) res(false); } }, 300);
    void close;
  });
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
  _local ||= await import('./local.js');
  try { return await _local.handle(url, { method: opt.method || 'GET', body: opt.body }); } catch (e) { if (!opt.silent) toast(e.detail || 'שגיאה'); throw e; }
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
function areaChart(pts, kind, { h = 170, mini = false } = {}) {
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
  if (mini) return `<div class="chart mini"><svg viewBox="0 0 ${W} ${h}" aria-hidden="true" style="color:${color}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L${last[0].toFixed(1)},${h - bot} L${xy[0][0].toFixed(1)},${h - bot} Z" fill="url(#${id})" class="area"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" pathLength="1" class="line"/><circle cx="${last[0]}" cy="${last[1]}" r="4" fill="currentColor"/></svg></div>`;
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

// ---------------------------------------------------------------- בית — מרכז שליטה
const NEXT_GO = { checkin: ['checkin', '', 'cal'], meal: ['go', '#/food?add=1', 'food'], train: ['startToday', '', 'dumbbell'], protein: ['go', '#/food?add=1', 'food'], weigh: ['weigh', '', 'scale'], measure: ['go', '#/body?t=measures', 'ruler'], done: ['', '', 'check'] };
const signed = (v, u = '') => (v == null ? '—' : `<bdi dir="ltr">${v > 0 ? '+' : v < 0 ? '−' : ''}${n1(Math.abs(v))}</bdi>${u}`);
const TREND_HE = { down: ['במגמת ירידה', 'g'], flat: ['יציב', 'm'], up: ['במגמת עלייה', 'a'] };
// ---------- לוחות בסגנון "לוח משימות": שורה = משימה, תגית צבע = סטטוס
const WDS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const ST_HE = { done: 'בוצע', prog: 'בתהליך', today: 'היום', wait: 'לא היום', over: 'מעל היעד', rest: 'מנוחה' };
const stag = (k, txt) => `<span class="st s-${k}">${txt || ST_HE[k]}</span>`;
function todayBoard(d, wb, ck) {
  const t = d.targets, g = d.intake, rows = [];
  const kTag = !g.kcal ? ['today', 'עוד לא'] : g.kcal > t.kcal_max ? ['over'] : g.kcal >= t.kcal_min ? ['done', 'ביעד'] : ['prog'];
  rows.push(['food', 'תזונה', `${n0(g.kcal)} מתוך ${rg(t.kcal_min, t.kcal_max)} קק"ל`, kTag, 'go', '#/food?add=1']);
  const pTag = g.protein >= t.protein ? ['done', 'הושלם'] : g.protein ? ['prog'] : ['today', 'עוד לא'];
  rows.push(['bolt', 'חלבון', `${n0(g.protein)} מתוך ${t.protein} ג'${g.protein_other ? ` · +${n0(g.protein_other)} לא נספרו` : ''}`, pTag, 'go', '#/food?add=1']);
  rows.push(['dumbbell', 'אימון', d.trained ? 'האימון של היום נרשם' : d.planned ? 'לפי התוכנית — היום מתאמנים' : (d.rest_cut ? `יום מנוחה — יעד נמוך ב-${d.rest_cut} קק"ל` : 'יום מנוחה'), d.trained ? ['done'] : d.planned ? ['today'] : ['rest'], d.trained ? 'go' : d.planned ? 'startToday' : 'restInfo', d.trained ? '#/train' : '']);
  const w = wb.today;
  rows.push(['scale', 'שקילה', w.weighed ? 'נשקלת היום' : w.weigh_day ? 'בבוקר, לפני אוכל' : `הבאה: יום ${WD[new Date(w.next_weigh + 'T12:00:00').getDay()]}`, w.weighed ? ['done'] : w.weigh_day ? ['today'] : ['wait', 'לא היום'], 'weigh', '']);
  rows.push(['ruler', 'מדידת היקפים', w.measure_day ? 'הגיע הזמן — פעם ב-6 שבועות' : `בעוד ${w.days_to_measure} ימים · ${heDate(w.next_measure, { day: 'numeric', month: 'short' })}`, w.measure_day ? ['today'] : ['wait', 'לא היום'], 'go', '#/body?t=measures']);
  if (ck?.due) rows.unshift(['cal', `צ'ק-אין ${ck.every === 14 ? 'דו-שבועי' : 'שבועי'}`, '30 שניות — בודקים אם מתקדמים נכון', ['today', 'הגיע הזמן'], 'checkin', '']);
  const done = rows.filter((r) => r[3][0] === 'done').length, todo = rows.filter((r) => ['today', 'prog', 'over'].includes(r[3][0])).length;
  return `<section class="card board"><div class="bh"><div><h2>הלוח של היום</h2><span class="mt">${done} בוצעו · ${todo} פתוחים</span></div><div class="bprog"><i style="width:${Math.round(done / rows.length * 100)}%"></i></div></div>
    ${rows.map(([icon, name, sub, [k, txt], a, v]) => `<button class="brow k-${k}" data-a="${a}" data-v="${v}"><span class="bi">${ic(icon)}</span><div class="bt"><b>${name}</b><small>${sub}</small></div>${stag(k, txt)}</button>`).join('')}</section>`;
}
function weekBoard(tw, wb) {
  const td = todayISO();
  const cell = (d, i) => {
    const w = tw.days[i], wk = d;
    return { tr: w.workouts.length ? `<i class="c on r${w.workouts[0].rating || ''}" title="${esc(w.workouts[0].title)}">${ic('check')}</i>` : w.planned ? '<i class="c plan"></i>' : '<i class="c"></i>',
      wg: wk.kg != null ? `<i class="c kg">${n1(wk.kg)}</i>` : wk.planned ? '<i class="c plan"></i>' : '<i class="c"></i>',
      fd: wk.kcal ? `<i class="c ${wk.kcal_ok ? 'ok' : 'off'}">${n0(wk.kcal / 100) / 10}k</i>` : '<i class="c"></i>' };
  };
  const cs = wb.days.map(cell), okDays = wb.days.filter((x) => x.kcal_ok).length, logged = wb.days.filter((x) => x.kcal).length;
  const row = (lab, key, sum) => `<div class="wb-r"><span class="wb-l">${lab}<small>${sum}</small></span>${cs.map((c, i) => `<span class="wb-c ${wb.days[i].day === td ? 'td' : ''}">${c[key]}</span>`).join('')}</div>`;
  return `<section class="card wboard"><div class="wb-r wb-h"><span class="wb-l"></span>${wb.days.map((x) => `<span class="wb-c ${x.day === td ? 'td' : ''}">${WDS[x.wd]}<small>${+x.day.slice(8)}</small></span>`).join('')}</div>
    ${row('אימון', 'tr', `${tw.done}/${tw.goal}`)}${row('שקילה', 'wg', `${wb.done}/${wb.goal}`)}${row('תזונה', 'fd', `${okDays}/${logged || 0} ביעד`)}
    <p class="mt sm">מקווקו = מתוכנן · ירוק = ביעד · כתום = מחוץ לטווח הקלוריות</p></section>`;
}
const WST = { wobble: ['m', 'תנודה'], good: ['g', 'בקצב'], fast: ['a', 'מהיר'], slow: ['a', 'איטי'], flat: ['m', 'יציב'], up: ['r', 'עלייה'], start: ['b', 'התחלה'], none: ['m', '—'] };
function weighTable(wb) {
  const rows = wb.weeks.filter((w) => w.avg != null || w.current);
  return `<section class="card wtable"><div class="bh"><div><h2>לוח שקילות שבועי</h2><span class="mt">ממוצע שבועי — לא שקילה בודדת</span></div></div>
    <div class="wt-h"><span>שבוע</span><span>ממוצע</span><span>שינוי</span><span>סטטוס</span></div>
    ${rows.map((w) => `<div class="wt-r ${w.current ? 'cur' : ''}"><span class="wt-w"><b>${w.current ? 'השבוע' : shortDate(w.from)}</b><small>${w.n} שקילות · ${w.workouts} אימונים${w.kcal ? ` · ${n0(w.kcal)} קק"ל` : ''}</small></span>
      <span class="wt-v">${w.avg != null ? n1(w.avg) : '—'}</span><span class="wt-c ${w.change < 0 ? 'dn' : w.change > 0 ? 'upx' : ''}">${w.change != null ? `<bdi dir="ltr">${w.change > 0 ? '+' : ''}${n1(w.change)}</bdi>${w.pct != null ? `<small>${w.pct > 0 ? '−' : '+'}${n1(Math.abs(w.pct))}%</small>` : ''}` : '—'}</span>
      <span>${w.avg != null ? `<span class="pill ${WST[w.status][0]}">${WST[w.status][1]}</span>` : '<span class="pill m">אין עדיין</span>'}</span></div>`).join('')}
    ${wb.forecast ? `<div class="wt-r fc"><span class="wt-w"><b>שבוע הבא</b><small>${esc(wb.forecast.note)}</small></span><span class="wt-v">${wb.forecast.expected != null ? '~' + n1(wb.forecast.expected) : '—'}</span><span class="wt-c"><small>יעד</small>${n1(wb.forecast.target)}</span><span><span class="pill b">תחזית</span></span></div>` : ''}
    <p class="mt sm">יעד = ירידה של 0.7% בשבוע (טווח בריא 0.4%–1%). עלייה בשבוע אחד = "תנודה" (מים, מלח, אוכל) — לא כישלון. התחזית לפי הקצב שלך בשבועות האחרונים — הערכה, לא הבטחה.</p></section>`;
}
function weighWeek(wb) {
  const td = todayISO(), w = wb.today;
  return `<section class="card ww"><div class="tw-h"><div class="tw-ring">${ringSVG({ size: 72, stroke: 8, p: wb.done / wb.goal, grad: 'gK', track: 'rgba(16,24,40,.08)' })}<b>${wb.done}<small>/${wb.goal}</small></b></div>
    <div class="grow"><h2>${w.weigh_day && !w.weighed ? 'היום יום שקילה' : wb.done >= wb.goal ? 'כל השקילות של השבוע בוצעו' : `עוד ${wb.left} ${wb.left === 1 ? 'שקילה' : 'שקילות'} השבוע`}</h2>
    <span class="mt">ימי שקילה: ${wb.weigh_days_he.join(', ')} · מדידת היקפים ${w.measure_day ? '<b>היום</b>' : `בעוד ${w.days_to_measure} ימים`}</span></div></div>
    <div class="tw-days">${wb.days.map((x) => `<div class="twd ${x.kg != null ? 'on kgd' : ''} ${x.planned ? 'plan' : ''} ${x.day === td ? 'today' : ''}"><small>${WD[x.wd]}</small><i>${x.kg != null ? ic('check') : ''}</i><em>${x.kg != null ? n1(x.kg) : x.planned ? 'שקילה' : ''}</em></div>`).join('')}</div>
    ${w.weigh_day && !w.weighed ? `<button class="btn pri wide" data-a="weigh">${ic('scale')}שקילה עכשיו</button>` : ''}
    <details class="tip"><summary>${ic('spark')}כל כמה זמן להישקל ולמדוד?</summary><p>${esc(wb.how)}</p><p>מדידת היקפים: פעם ב-${Math.round(wb.measure_every / 7)} שבועות. ימי השקילה משתנים ב"הגדרות".</p></details></section>`;
}

// ---------- בית v7: "היום" = רק מה שרלוונטי היום · "השבוע" = שורת ימים אחת, לכל יום סוג + יעד
function todayList(d, wb, ck) {
  const w = wb.today, rows = [];
  if (ck?.due) rows.push(['cal', `צ'ק-אין ${ck.every === 14 ? 'דו-שבועי' : 'שבועי'}`, 'שקילה + 30 שניות — בודקים אם מתקדמים נכון', false, 'checkin', '']);
  if (d.planned || d.trained) rows.push(['dumbbell', 'אימון', d.trained ? 'בוצע — כל הכבוד 💪' : 'התאמנת היום?', d.trained, d.trained ? 'go' : 'confirmWo', d.trained ? '#/train' : '', d.trained ? '' : 'אישור אימון']);
  if (w.weigh_day) rows.push(['scale', 'שקילה', w.weighed ? 'נשקלת היום' : 'בבוקר, אחרי שירותים ולפני אוכל', w.weighed, 'weigh', '']);
  if (d.supp?.on) rows.push(['pill', d.supp.name, d.supp.taken ? (d.supp.streak > 1 ? `נלקח · ${d.supp.streak} ימים ברצף` : 'נלקח היום') : `לקחת ${d.supp.name} היום?`, d.supp.taken, 'supp', d.supp.taken ? '0' : '1', d.supp.taken ? '' : 'אישור']);
  if (w.measure_day) rows.push(['ruler', 'מדידת היקפים', 'פעם ב-6 שבועות — הגיע הזמן', false, 'go', '#/body?t=measures']);
  const nextW = !w.weigh_day || w.weighed ? `שקילה הבאה: יום ${WD[new Date(w.next_weigh + 'T12:00:00').getDay()]}` : '';
  const tail = [nextW, w.measure_day ? '' : `מדידה בעוד ${w.days_to_measure} ימים`].filter(Boolean).join(' · ');
  return `<section class="card tdl"><div class="tdl-h"><h2>היום</h2><span>${rows.length ? `${rows.filter((r) => r[3]).length}/${rows.length}` : ''}</span></div>
    ${rows.length ? rows.map(([icon, name, sub, done, a, v, cta]) => `<button class="tdr ${done ? 'done' : ''}" data-a="${a}" data-v="${v}"><span class="tdc">${done ? ic('check') : ''}</span><div class="grow"><b>${name}</b><small>${sub}</small></div>${cta ? `<span class="tdb">${cta}</span>` : ic(icon, 'tdi')}</button>`).join('')
      : `<p class="tdl-empty">${ic('moon')}<span>אין משימות היום. אוכלים לפי היעד ומגיעים לחלבון — זה כל מה שצריך.</span></p>`}
    ${tail ? `<p class="tdl-f">${tail}</p>` : ''}</section>`;
}
function weekPlan(tw, wb) {
  const td = todayISO();
  const okDays = wb.days.filter((x) => x.kcal_ok).length, logged = wb.days.filter((x) => x.kcal).length;
  return `<section class="card wkp"><div class="tdl-h"><h2>השבוע</h2><span>אימונים ${tw.done}/${tw.goal} · שקילות ${wb.done}/${wb.goal}${logged ? ` · תזונה ${okDays}/${logged}` : ''}</span></div>
    <div class="wkp-d">${wb.days.map((x) => { const tr = x.plan.type === 'training', past = x.day < td; return `<button class="wkd ${tr ? 'tr' : 'rs'} ${x.day === td ? 'td' : ''} ${past ? 'past' : ''}" data-a="dayPlan" data-v="${x.day}">
      <small>${WDS[x.wd]}</small><span class="wkd-i">${x.trained ? ic('check') : ic(tr ? 'dumbbell' : 'moon')}</span><b>${(x.plan.kcal_min / 1000).toFixed(1)}k</b><i class="wkd-s ${x.kg != null ? 'on' : x.planned ? 'pl' : ''}"></i></button>`; }).join('')}</div>
    <p class="tdl-f"><i class="lg tr"></i>אימון <i class="lg rs"></i>מנוחה <i class="wkd-s pl"></i>יום שקילה · לחיצה על יום = התוכנית שלו</p></section>`;
}

// דירוג אימון: 1–5
const RATE = [[1, 'קשה'], [2, 'חלש'], [3, 'בסדר'], [4, 'טוב'], [5, 'מצוין']];
const rateLabel = (r) => RATE.find((x) => x[0] === r)?.[1] || '';
const rateRow = (cur, act, pre = '') => `<div class="rate" role="group" aria-label="איך היה האימון">${RATE.map(([v, l]) => `<button type="button" class="rt r${v} ${cur === v ? 'on' : ''}" data-a="${act}" data-v="${pre}${v}" aria-pressed="${cur === v}"><i></i><span>${l}</span></button>`).join('')}</div>`;
// שבוע אימונים (ראשון–שבת) מול היעד
function weekStrip(tw, full = false) {
  const done = tw.done >= tw.goal;
  return `<section class="card tw ${done ? 'done' : ''}"><div class="tw-h"><div class="tw-ring">${ringSVG({ size: 72, stroke: 8, p: tw.done / tw.goal, grad: 'gP', track: 'rgba(16,24,40,.08)' })}<b>${tw.done}<small>/${tw.goal}</small></b></div>
    <div class="grow"><h2>${done ? 'היעד השבועי הושלם' : `עוד ${tw.left} ${tw.left === 1 ? 'אימון' : 'אימונים'} השבוע`}</h2>
    <span class="mt">${done ? 'כל אימון נוסף הוא בונוס.' : tw.left > tw.left_days ? `נשארו ${tw.left_days} ימים — גם חלק מהיעד זה טוב.` : `נשארו ${tw.left_days} ימים בשבוע.`}${tw.streak ? ` <b class="streak">${tw.streak} ${tw.streak === 1 ? 'שבוע' : 'שבועות'} ברצף ביעד</b>` : ''}</span></div></div>
    <div class="tw-days">${tw.days.map((d) => { const w = d.workouts[0], r = w?.rating; return `<div class="twd ${w ? 'on' : ''} ${d.planned ? 'plan' : ''} ${d.day === todayISO() ? 'today' : ''} ${r ? 'r' + r : ''}" title="${WD[d.wd]}${w ? ' · ' + esc(w.title) : d.planned ? ' · מתוכנן' : ''}"><small>${WD[d.wd]}</small><i>${w ? ic('check') : ''}</i><em>${r ? rateLabel(r) : w ? 'בוצע' : d.planned ? 'מתוכנן' : ''}</em></div>`; }).join('')}</div>
    ${full && tw.weeks.some((x) => x.done) ? `<div class="tw-hist"><span class="mt">8 השבועות הקודמים</span><div class="twh">${tw.weeks.map((x) => `<div><i class="${x.done >= x.goal ? 'ok' : x.done ? 'part' : ''}" style="height:${Math.max(6, Math.min(100, x.done / x.goal * 100))}%"></i><small>${x.done}</small></div>`).join('')}</div></div>` : ''}
    ${full && tw.avg_rating_4w ? `<p class="mt">דירוג ממוצע בחודש האחרון: <b>${n1(tw.avg_rating_4w)}/5</b> (${rateLabel(Math.round(tw.avg_rating_4w))})</p>` : ''}</section>`;
}
// צ'ק-אין
const CK_TONE = { on_track: 'g', too_fast: 'a', slow: 'a', stalled: 'r', adherence: 'm', need_data: 'm' };
function showCheckin(c) {
  const r = c.rec, b = c.targets_before;
  sheet(`צ'ק-אין · ${heDate(c.day, { day: 'numeric', month: 'long' })}`, `<div class="ck-v ${CK_TONE[c.verdict] || 'm'}"><b>${esc(c.title)}</b><span>${esc(c.target_rate)}</span></div>
    <div class="ck-kpi"><div><span>ממוצע משקל</span><b>${c.weight_avg != null ? n1(c.weight_avg) : '—'}</b></div><div><span>שינוי</span><b class="${c.change < 0 ? 'dn' : c.change > 0 ? 'upx' : ''}">${signed(c.change)}</b></div>
      <div><span>קצב לשבוע</span><b>${c.pct != null ? `<bdi dir="ltr">${c.pct > 0 ? '−' : c.pct < 0 ? '+' : ''}${n1(Math.abs(c.pct))}%</bdi>` : '—'}</b></div><div><span>אימונים</span><b>${c.workouts}<small>/${c.workouts_goal}</small></b></div></div>
    <h4>מה ראינו</h4>${c.seen.map((x) => `<p class="goal">${ic('chart')}${esc(x)}</p>`).join('')}
    <h4>מה עושים ${c.every === 14 ? 'בשבועיים הקרובים' : 'בשבוע הקרוב'}</h4>${c.todo.length ? c.todo.map((x) => `<p class="goal">${ic('fwd')}${esc(x)}</p>`).join('') : `<p class="goal">${ic('check')}ממשיכים כרגיל</p>`}
    ${r?.targets ? `<div class="ck-rec ${c.applied ? 'done' : ''}"><b>${r.delta < 0 ? 'המלצה: להוריד' : 'המלצה: להעלות'} ${Math.abs(r.targets.kcal_min - b.kcal_min)} קק"ל ביום</b><p>${esc(r.why)}</p>
      <div class="ck-cmp"><div><span>עכשיו</span><b>${rg(b.kcal_min, b.kcal_max)}</b><small>פחמ׳ ${b.carbs} · שומן ${b.fat}</small></div>${ic('fwd')}<div class="new"><span>מוצע</span><b>${rg(r.targets.kcal_min, r.targets.kcal_max)}</b><small>פחמ׳ ${r.targets.carbs} · שומן ${r.targets.fat}</small></div></div>
      <p class="mt">החלבון נשאר ${r.targets.protein} ג'.${r.floor ? ` לא יורדים מתחת ל-${n0(r.floor)} קק"ל (חילוף החומרים הבסיסי המשוער).` : ''} שום דבר לא משתנה בלי האישור שלך.</p>
      ${c.applied ? `<p class="ok-line">${ic('check')}עודכן — היעד החדש פעיל</p>` : `<button class="btn pri wide" data-a="ckApply" data-v="${c.id}">${ic('check')}אישור ועדכון היעד</button><button class="btn ghost wide" data-close>להשאיר את היעד כמו שהוא</button>`}</div>` : ''}
    <p class="mt sm">מבוסס כללים: ממוצעים ולא שקילה בודדת. הכוונה כללית — לא ייעוץ רפואי.</p>${r?.targets && !c.applied ? '' : '<button class="btn pri wide" data-close>סגירה</button>'}`);
}
function weightCard(wi, pts) {
  if (!wi) return `<section class="card wcard empty-w"><div class="row"><div class="grow"><h2>מעקב משקל</h2><p class="mt">עוד אין שקילה. שקילת בוקר, 3–4 פעמים בשבוע — ונראה את המגמה האמיתית.</p></div><button class="btn pri sm" data-a="weigh">${ic('plus')}שקילה</button></div></section>`;
  const tr = TREND_HE[wi.trend];
  return `<section class="card wcard"><div class="row"><h2 class="grow">מעקב משקל</h2>${tr ? `<span class="pill ${tr[1]}">${tr[0]}</span>` : '<span class="pill m">אוסף נתונים</span>'}</div>
    <div class="wrow"><div class="wbig"><b data-count1="${wi.latest.kg}">${n1(wi.latest.kg)}</b><span>ק"ג · ${wi.latest.day === todayISO() ? 'היום' : shortDate(wi.latest.day)}</span></div>
      <div class="wkv"><div><span>מההתחלה</span><b class="${wi.total < 0 ? 'dn' : wi.total > 0 ? 'upx' : ''}">${signed(wi.total)}</b></div><div><span>ממוצע שבועי</span><b>${wi.avg7 != null ? n1(wi.avg7) : '—'}</b></div><div><span>מול שבוע שעבר</span><b class="${wi.week_change < 0 ? 'dn' : wi.week_change > 0 ? 'upx' : ''}">${signed(wi.week_change)}</b></div></div></div>
    ${pts.length >= 2 ? areaChart(pts, 'weight', { h: 90, mini: true }) : ''}
    <div class="row"><button class="btn ghost sm" data-a="weigh">${ic('plus')}שקילה</button><a class="link" href="#/body">כל ההתקדמות</a></div></section>`;
}
async function viewHome() {
  const [d, ws, tw, ck, wb] = S._home = await Promise.all([api('/api/fit/day?day=' + S.day), api('/api/fit/series?kind=weight&days=60'), api('/api/fit/trainweek'), api('/api/fit/checkin/status'), api('/api/fit/weighboard')]);
  const t = d.targets, g = d.intake, tgt = d.target_kcal, left = tgt - g.kcal, over = g.kcal > t.kcal_max;
  const hour = new Date().getHours(), hi = hour < 5 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const isToday = S.day === todayISO(), p = S.me.profile, st = S.me.storage || {};
  const train = d.day_type === 'training'; S._rest = d.rest_note;
  const mbar = (lab, v, max, cls) => `<div class="hm"><div class="hm-t"><span>${lab}</span><b><span data-count="${Math.round(v)}">0</span><small>/${max}</small></b></div><div class="hm-b"><i class="${cls}" style="width:${Math.min(100, v / max * 100)}%"></i></div><em>${v < max ? `נשארו ${n0(max - v)} ג'` : 'הושלם'}</em></div>`;
  app.innerHTML = `${top(`${hi}${S.me.user.name ? ', ' + esc(S.me.user.name) : ''}`, heDate(S.day), gearBtn)}
  <p class="savedl">${ic(st.cloud ? 'cloud' : 'phone')}${st.cloud ? 'נשמר בענן' : 'נשמר במכשיר'}</p>
  ${st.note ? `<p class="warnline">${esc(st.note)}</p>` : ''}${isToday ? '' : `<button class="chip pri back-today" data-a="goToday">חזרה להיום</button>`}
  <section class="hero ${train ? 'h-train' : 'h-rest'}">
    <button class="hero-type" data-a="${train ? 'go' : 'restInfo'}" data-v="${train ? '#/train' : ''}">${ic(train ? 'dumbbell' : 'moon')}<span>${train ? (d.trained ? 'יום אימון · בוצע' : 'יום אימון') : 'יום מנוחה'}</span><em>${rg(t.kcal_min, t.kcal_max)} קק"ל${!train && t.cut ? ` · <bdi dir="ltr">−${t.cut}</bdi>` : ''}</em></button>
    <div class="hero-ring">${ringSVG({ size: 200, stroke: 16, p: g.kcal / tgt, grad: over ? 'gOver' : 'gK' })}
      <div class="hc"><span class="k">${left >= 0 ? 'נשארו' : 'מעל היעד'}</span><b data-count="${Math.abs(left)}">0</b><span class="u">קק"ל · נאכלו ${n0(g.kcal)}</span></div></div>
    <div class="hms">${mbar('חלבון', g.protein, t.protein, 'p')}${mbar('פחמימות', g.carbs, t.carbs, 'c')}${mbar('שומן', g.fat, t.fat, 'f')}</div>
    ${p.protein_mode !== 'all' && g.protein_other ? `<p class="hero-note">חלבון ממקורות חלבון בלבד · עוד ${n0(g.protein_other)} ג' מאורז/לחם לא נספרו</p>` : ''}
  </section>
  <div class="quick q3"><a class="btn pri" href="#/food?add=1">${ic('plus')}ארוחה</a><button class="btn dark" data-a="startToday">${ic('dumbbell')}אימון</button><button class="btn sec" data-a="weigh">${ic('scale')}שקילה</button></div>
  ${isToday ? todayList(d, wb, ck) : ''}
  ${weekPlan(tw, wb)}
  ${weightCard(d.weight_info, ws.points)}`;
  countUp();
}
function energyCard(e) {
  const eTot = (e.bmr || 0) + (e.neat || 0) + (e.eat || 0) + (e.tef || 0);
  return `<details class="card energy"><summary><div><h2>הוצאה קלורית משוערת</h2><span class="mt">${e.tdee ? `כ-${n0(e.tdee)} קק"ל · ${e.balance < 0 ? 'גירעון' : 'עודף'} משוער ${n0(Math.abs(e.balance))}` : e.range ? `טווח ${n0(e.range[0])}–${n0(e.range[1])} קק"ל` : '—'}</span></div><span class="pill a">הערכה</span></summary>
    ${eTot ? `<div class="stack">${[['bmr', 'var(--kcal)'], ['neat', 'var(--prot)'], ['eat', 'var(--carb)'], ['tef', 'var(--fat)']].map(([k, c]) => `<i style="flex:${e[k] || 0};background:${c}"></i>`).join('')}</div>` : ''}
    <div class="en"><div><i style="background:var(--kcal)"></i><b>${n0(e.bmr)}</b><span>מנוחה (BMR)</span></div><div><i style="background:var(--prot)"></i><b>${e.neat != null ? n0(e.neat) : '—'}</b><span>תנועה יומית</span></div>
      <div><i style="background:var(--carb)"></i><b>${n0(e.eat)}</b><span>אימונים</span></div><div><i style="background:var(--fat)"></i><b>${n0(e.tef)}</b><span>עיכול</span></div></div>
    <p class="mt">חילוף חומרים לפי נוסחת Mifflin-St Jeor והמשקל האחרון; אימון לפי משך. בלי שעון אין מדידת תנועה יומית, ולכן זה טווח — מה שקובע באמת הוא מגמת המשקל לאורך שבועות.</p></details>`;
}
const NX_IC = { checkin: 'cal', meal: 'food', train: 'dumbbell', protein: 'bolt', weigh: 'scale', measure: 'ruler' };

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
    <div class="seg scroll">${[['text', 'מה אכלתי'], ['search', 'חיפוש'], ['saved', 'שמורים'], ['manual', 'מהתווית']].map(([k, tt]) => `<button class="${mode === k ? 'on' : ''}" data-a="foodMode" data-v="${k}">${tt}</button>`).join('')}</div>
    <div id="addBody"></div></section>
  ${S.draft ? '<section class="card draft" id="draft"></section>' : ''}
  <section class="meals">${d.meals.length ? Object.keys(SLOT_HE).filter((k) => bySlot[k]).map((k) => `<div class="slot"><span>${SLOT_HE[k]}</span><b>${n0(bySlot[k].reduce((s, m) => s + m.total.kcal, 0))} קק"ל</b></div>${bySlot[k].map((m) => `<div class="card meal">
      ${m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${n1(i.grams)} ג' · ${esc(i.source)}</small>${i.protein >= 1 ? `<button class="pq ${i.pq ? 'on' : ''}" data-a="pqT" data-v="${i.id}|${i.pq ? 0 : 1}">${i.pq ? 'נספר לחלבון' : 'לא נספר לחלבון'}</button>` : ''}</div><div class="v">${n0(i.kcal)}<small>${n1(i.protein)} ח' · ${n1(i.carbs)} פ' · ${n1(i.fat)} ש'</small></div>
        <button class="x" data-a="editItem" data-v="${i.id}|${i.grams}" aria-label="שינוי כמות">${ic('edit')}</button><button class="x" data-a="delItem" data-v="${i.id}" aria-label="מחיקה">${ic('trash')}</button></div>`).join('')}
      <div class="mfoot"><span>${esc(m.time || '')}${m.note ? ' · ' + esc(m.note) : ''}</span><b>${n0(m.total.kcal)} קק"ל · ${n0(m.total.protein)} ח'</b></div></div>`).join('')}`).join('')
    : `<div class="empty">${ic('food')}<b>עוד לא נרשמו ארוחות ${S.day === todayISO() ? 'היום' : 'ביום הזה'}</b><span>כתבו למעלה מה אכלתם, במילים שלכם.</span></div>`}</section>
  ${energyCard(d.energy)}`;
  renderAdd(mode);
  if (S.draft) renderDraft();
  if (p.get('add')) setTimeout(() => { $('#addCard')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); $('#addBody textarea')?.focus(); }, 80);
  countUp();
}
function renderAdd(mode) {
  const b = $('#addBody');
  if (mode === 'text') {
    b.innerHTML = `<form id="txtF"><textarea class="inp" name="text" rows="2" placeholder="למשל: 250 גרם אורז בסמטי מבושל ו-200 גרם חזה עוף צלוי" required></textarea>
      <button class="btn pri wide" style="margin-top:10px">${ic('spark')}חשב ערכים</button></form><p class="mt">אפשר לכתוב חופשי: "2 ביצים וחצי פיתה", "כוס חלב", "קופסת טונה". הערכים מוצגים לבדיקה לפני שמירה.</p>`;
    $('#txtF').onsubmit = async (e) => {
      e.preventDefault(); const btn = $('button', e.target); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>מחפש ערכים…';
      try { const r = await api('/api/fit/parse', { method: 'POST', body: { text: new FormData(e.target).get('text') } }); S.draft = r.items.map((it) => ({ ...it, pick: it.options.length ? 0 : -1 })); render(); } catch { btn.disabled = false; btn.innerHTML = `${ic('spark')}חשב ערכים`; }
    };
  } else if (mode === 'search') {
    b.innerHTML = `<form id="sF" class="row"><input class="inp" name="q" placeholder="חפשו מזון (עברית או אנגלית)" required><button class="btn pri sm">חפש</button></form>
<div id="sRes"></div>
      <p class="mt">חיפוש בטבלת הערכים המובנית (USDA, ${S.me.foods_builtin || 90} מזונות) ובמזונות ששמרת. מוצר ארוז שלא נמצא — מוסיפים פעם אחת "מהתווית", והוא נשמר לפעם הבאה.</p>`;
    const busy = () => { $('#sRes').innerHTML = '<div class="loading"><span class="spin"></span>מחפש…</div>'; };
    $('#sF').onsubmit = async (e) => { e.preventDefault(); busy(); const r = await api('/api/fit/foods/search?q=' + encodeURIComponent(new FormData(e.target).get('q'))).catch(() => ({ options: [], error: null })); showOptions(r.options, r.error); };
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
      <button class="btn pri wide" style="margin-top:12px">המשך לאישור</button></form><p class="mt">מקלידים את הערכים מהתווית. המזון נשמר ב"שמורים" לשימוש חוזר.</p>`;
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
    if (it.grams) it.ask = it.ask.filter((q) => !/כמות|גרמ|גרם/.test(q));
    if (!o || !it.grams || it.ask.length) ready = false;
    const v = o && it.grams ? ['kcal', 'protein', 'carbs', 'fat'].reduce((a, k) => ({ ...a, [k]: (o.per100[k] || 0) * it.grams / 100 }), {}) : null;
    if (v) Object.keys(tot).forEach((k) => { tot[k] += v[k]; });
    return `<div class="rev"><div class="h"><b>${esc(it.name)}</b><button class="x" data-a="dropDraft" data-v="${i}" aria-label="הסרה">${ic('x')}</button></div>
      <div class="grid2"><label class="f">גרם<input class="inp" type="number" min="1" step="1" inputmode="numeric" value="${it.grams ?? ''}" data-c="grams" data-i="${i}"></label>
      <label class="f">מצב הכנה<select class="inp" data-c="state" data-i="${i}"><option value="">—</option>${Object.entries(STATE_HE).map(([k, tt]) => `<option value="${k}" ${it.state === k ? 'selected' : ''}>${tt}</option>`).join('')}</select></label></div>
      ${it.ask.map((q) => `<div class="ask">${esc(q)}</div>`).join('')}${(it.notes || []).map((q) => `<div class="note">${ic('spark')}${esc(q)}</div>`).join('')}${it.error ? `<div class="ask">${esc(it.error)}</div>` : ''}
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
  // גרמים: עדכון חי של המספרים וכפתור השמירה — בלי לצייר מחדש (אחרת הלחיצה על "שמירה" אחרי הקלדה הולכת לאיבוד)
  const liveNums = () => {
    const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    S.draft.forEach((it, i) => {
      const o = it.options[it.pick], box = $$('.rev', el)[i]; if (!box) return;
      let calc = $('.calc', box);
      if (!o || !it.grams) { if (calc) calc.hidden = true; return; }
      const v = ['kcal', 'protein', 'carbs', 'fat'].reduce((a, k) => ({ ...a, [k]: (o.per100[k] || 0) * it.grams / 100 }), {});
      Object.keys(tot).forEach((k) => { tot[k] += v[k]; });
      if (!calc) { calc = document.createElement('div'); calc.className = 'calc'; ($('.src', box) || box).after(calc); }
      calc.hidden = false;
      calc.innerHTML = `<div><b>${n1(v.kcal)}</b><span>קק"ל</span></div><div><b>${n1(v.protein)}</b><span>חלבון</span></div><div><b>${n1(v.carbs)}</b><span>פחמימות</span></div><div><b>${n1(v.fat)}</b><span>שומן</span></div>`;
      it.ask = it.ask.filter((q) => !/כמות|גרמ|גרם/.test(q));
      $$('.ask', box).forEach((a) => { if (/כמות|גרמ|גרם/.test(a.textContent)) a.hidden = true; });
    });
    const t = $('.tot b', el); if (t) t.textContent = `${n0(tot.kcal)} קק"ל · ${n0(tot.protein)} ח' · ${n0(tot.carbs)} פ' · ${n0(tot.fat)} ש'`;
    const ok = S.draft.every((x) => x.options[x.pick] && x.grams && !x.ask.length);
    const b = $('[data-a=saveDraft]', el); if (b) b.disabled = !ok;
    const hint = b && b.closest('.grid2') && b.closest('.grid2').nextElementSibling;
    if (hint && hint.classList.contains('mt')) hint.hidden = ok;
  };
  $$('[data-c=grams]', el).forEach((inp) => { inp.oninput = inp.onchange = () => { S.draft[+inp.dataset.i].grams = +inp.value || null; liveNums(); }; });
  $$('[data-c]:not([data-c=grams])', el).forEach((inp) => {
    inp.onchange = async () => {
      const it = S.draft[+inp.dataset.i], c = inp.dataset.c;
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
// אימון פעיל נשמר אוטומטית בנתוני האפליקציה (בענן כשבתוך Claude) — לא הולך לאיבוד ברענון או בסגירה
let LIVE = null, _liveT = null;
const live = {
  get: () => (LIVE ? JSON.parse(JSON.stringify(LIVE)) : null),
  set: (w) => { LIVE = JSON.parse(JSON.stringify(w)); clearTimeout(_liveT); _liveT = setTimeout(() => api('/api/fit/live', { method: 'PUT', body: { live: LIVE }, silent: true }).catch(() => {}), 400); },
  clear: () => { LIVE = null; clearTimeout(_liveT); return api('/api/fit/live', { method: 'PUT', body: { live: null }, silent: true }).catch(() => {}); },
};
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
const fromPlan = (tpl, last) => tpl.exercises.map((e) => ({ name: e.name, target: e.reps, sets: Array.from({ length: e.sets }, (_, k) => ({ w: '', r: '', done: false, ph: last?.[e.name]?.sets?.[k] || null })) }));
const newLive = (past = false, base = null) => ({
  title: base?.title || 'אימון כוח', groups: base?.groups || [], t0: Date.now(), past, editId: base?.id || null,
  rating: base?.rating || null, day: base?.day || todayISO(), start: base?.start ? base.start.slice(11, 16) : hm(), end: base?.end ? base.end.slice(11, 16) : '', notes: base?.notes || '', restDur: 90,
  ex: base ? Object.values(base.sets.reduce((acc, s) => { (acc[s.exercise] ||= { name: s.exercise, sets: [] }).sets.push({ w: s.weight ?? '', r: s.reps ?? '', done: true }); return acc; }, {})) : [],
});
// מכונות ומשקלים: כל תרגיל — אחרון, כמה עלית, היעד הבא (גם במסך אימונים וגם בהתקדמות)
function exList(pr) {
  const up = pr.exercises.filter((x) => x.trend === 'משתפר').length, stuck = pr.exercises.filter((x) => x.trend === 'תקוע');
  return `  <div class="sec-h"><h2>מכונות ומשקלים</h2>${up ? `<span class="pill g">משתפר ב-${up}</span>` : ''}</div>
  ${pr.exercises.length ? `<section class="card list">${pr.exercises.slice(0, 24).map((x) => `<button class="li exl" data-a="exChart" data-v="${esc(x.exercise)}"><span class="exi ${x.machine ? 'm' : ''}">${ic(x.machine ? 'gear' : 'dumbbell')}</span>
      <div class="t"><b>${esc(x.exercise)}</b><small>${x.setting ? esc(x.setting) + ' · ' : ''}${x.last ? `אחרון <bdi dir="ltr">${n1(x.last.weight)}×${x.last.reps}</bdi>` : `${x.sessions} אימונים`}${x.first && x.tops.length >= 2 ? ` · התחלה <bdi dir="ltr">${n1(x.first.weight)}</bdi>` : ''}</small>
      ${x.next?.weight != null ? `<em class="nxt">הבא: <bdi dir="ltr">${n1(x.next.weight)}×${x.next.reps}</bdi></em>` : ''}</div>
      <span class="ls ${x.status.key}">${x.status.he}${x.change ? `<small><bdi dir="ltr">${x.change > 0 ? '+' : '−'}${n1(Math.abs(x.change))}</bdi> ק"ג</small>` : ''}</span>${ic('fwd', 'chev')}</button>`).join('')}
    <p class="mt">"הבא" = היעד לאימון הבא: אותו משקל וחזרה אחת יותר, וכשמגיעים ל-12 חזרות בכל הסטים — מעלים משקל. כך משקלי העבודה עולים בהדרגה. המספר מתחת לסטטוס = כמה ק"ג עלית מאז הפעם הראשונה.${stuck.length ? ` תקוע ב-${stuck.slice(0, 2).map((x) => esc(x.exercise)).join(', ')}? אפשר להוסיף חזרה אחת לפני שמעלים משקל.` : ''} לחיצה על תרגיל: גרף, היסטוריה וכיוון המכונה.</p></section>`
    : `<section class="card"><p class="mt">אחרי האימון הראשון יופיעו כאן כל המכונות והתרגילים, עם המשקל האחרון וכמה עלית מאז ההתחלה. אפשר לשמור לכל מכונה את הכיוון שלה (למשל "מושב 4").</p></section>`}`;
}
async function viewTrain(p) {
  if (p.get('live') && !live.get()) live.set(newLive(false));
  const w = live.get();
  if (w) return viewLive(w);
  const [d, pr, tp, day, tw] = await Promise.all([api('/api/fit/workouts'), api('/api/fit/progress'), api('/api/fit/templates'), api('/api/fit/day'), api('/api/fit/trainweek')]);
  const summ = (x) => Object.entries(x.sets.reduce((a, s) => { (a[s.exercise] ||= []).push(s); return a; }, {})).map(([ex, ss]) => `<span>${esc(ex)} <b dir="ltr">${ss.length}×${ss[0].reps ?? '—'}${ss.some((s) => s.weight) ? ' · ' + n1(Math.max(...ss.map((s) => s.weight || 0))) + 'kg' : ''}</b></span>`).join('');
  const up = pr.exercises.filter((x) => x.trend === 'משתפר').length, stuck = pr.exercises.filter((x) => x.trend === 'תקוע');
  const train = day.day_type === 'training';
  app.innerHTML = `${top('אימונים', `${tw.done} מתוך ${tw.goal} השבוע`, gearBtn)}
  <section class="start ${train ? '' : 'rest'}"><div><b>${day.trained ? 'האימון של היום בוצע 💪' : train ? `היום יום אימון (${day.weekday})` : `היום יום מנוחה (${day.weekday})`}</b><span>${day.trained ? 'אפשר לרשום עוד אימון אם צריך.' : train ? 'בוחרים תוכנית או מתחילים אימון חופשי. טיימר מנוחה והשוואה לפעם הקודמת.' : 'מנוחה היא חלק מהתהליך. רוצה להתאמן בכל זאת? אפשר.'}</span></div>
    <button class="btn light" data-a="startToday">${ic('play')}התחל אימון</button></section>
  ${weekStrip(tw, true)}
  <div class="sec-h"><h2>התוכניות שלי</h2><button class="link" data-a="tplEdit" data-v="">+ תוכנית חדשה</button></div>
  ${tp.templates.length ? `<section class="card list">${tp.templates.map((t) => `<div class="li tpl"><div class="t"><b>${esc(t.name)}</b><small>${t.exercises.map((e) => `${esc(e.name)} ${e.sets}×${esc(e.reps)}`).join(' · ')}</small></div>
      <button class="x" data-a="tplEdit" data-v="${t.id}" aria-label="עריכת תוכנית">${ic('edit')}</button><button class="btn ghost sm" data-a="tplStart" data-v="${t.id}">${ic('play')}התחל</button></div>`).join('')}</section>`
    : `<section class="card empty-tpl"><p class="mt">תוכנית = רשימת תרגילים קבועה (למשל "חזה וכתפיים": לחיצת חזה 4×8-10…). מתחילים ממנה בלחיצה, והמשקלים מהפעם הקודמת מופיעים כבר בשדות.</p><button class="btn pri sm" data-a="tplEdit" data-v="">${ic('plus')}יצירת תוכנית ראשונה</button></section>`}
  <button class="link block" data-a="pastWo">+ רישום אימון שכבר עשית</button>
${exList(pr)}
  <div class="sec-h"><h2>היסטוריה</h2>${d.workouts.length ? `<span class="mt">${d.workouts.length} אימונים</span>` : ''}</div>
  ${d.workouts.length ? d.workouts.slice(0, S.woAll ? 60 : 5).map((x) => `<section class="card wo"><div class="row"><div class="t"><b>${esc(x.title)}${x.rating ? ` <span class="pill r${x.rating}">${rateLabel(x.rating)}</span>` : ''}</b><small>${heDate(x.day, { weekday: 'short', day: 'numeric', month: 'short' })}${x.minutes ? ' · ' + n0(x.minutes) + ' דק׳' : ''}${x.volume ? ' · ' + n0(x.volume) + ' ק"ג נפח' : ''}</small></div>
      <button class="x" data-a="editWo" data-v="${x.id}" aria-label="עריכה">${ic('edit')}</button><button class="x" data-a="delWo" data-v="${x.id}" aria-label="מחיקה">${ic('trash')}</button></div>
      ${x.groups.length ? `<div class="chips">${x.groups.map((gg) => `<span class="pill m">${esc(gg)}</span>`).join('')}</div>` : ''}<div class="wsum">${summ(x)}</div>${x.notes ? `<p class="mt">${esc(x.notes)}</p>` : ''}</section>`).join('') + (d.workouts.length > 5 && !S.woAll ? `<button class="btn ghost wide" data-a="woAll">הצגת כל ${d.workouts.length} האימונים</button>` : '')
    : `<div class="empty">${ic('dumbbell')}<b>עוד אין אימונים מתועדים</b><span>אחרי האימון הראשון יופיעו כאן היסטוריה ושיאים.</span></div>`}`;
}
async function viewLive(w) {
  const d = await api('/api/fit/workouts' + (w.editId ? '?exclude=' + w.editId : ''));
  const last = d.last || {}, meta = d.meta || {}, tgts = d.targets || {}, known = [...new Set([...d.exercises, ...COMMON_EX])];
  const vol = w.ex.reduce((s, e) => s + e.sets.filter((x) => x.done).reduce((a, x) => a + (+x.w || 0) * (+x.r || 0), 0), 0);
  const nDone = w.ex.reduce((s, e) => s + e.sets.filter((x) => x.done).length, 0);
  app.innerHTML = `<header class="top live-top"><button class="ib" data-a="cancelLive" aria-label="יציאה">${ic('x')}</button><h1><input class="title-in" id="lTitle" value="${esc(w.title)}" maxlength="60" aria-label="שם האימון">
      <span class="sub">${w.editId ? 'עריכת אימון' : w.past ? 'רישום אימון שהיה' : '<i class="live-dot"></i>אימון פעיל'}</span></h1>${w.past ? '' : `<div class="elapsed"><b id="elapsed">${fmtDur((Date.now() - w.t0) / 1000)}</b><span>זמן</span></div>`}</header>
  <div class="chips scroll">${GROUPS.map((gg) => `<button class="chip ${w.groups.includes(gg) ? 'on' : ''}" data-a="lGroup" data-v="${gg}">${gg}</button>`).join('')}</div>
  ${w.past ? `<section class="card"><div class="grid3"><label class="f">תאריך<input class="inp" type="date" id="lDay" value="${w.day}" max="${todayISO()}"></label><label class="f">התחלה<input class="inp" type="time" id="lStart" value="${w.start}"></label><label class="f">סיום<input class="inp" type="time" id="lEnd" value="${w.end}"></label></div></section>` : ''}
  <div class="live-stats"><div><b>${w.ex.length}</b><span>תרגילים</span></div><div><b>${nDone}</b><span>סטים</span></div><div><b>${n0(vol)}</b><span>ק"ג נפח</span></div></div>
  ${w.ex.map((e, i) => { const lp = last[e.name]; return `<section class="card exc"><div class="row"><b class="exn">${esc(e.name)}${e.target ? ` <small class="tgt">יעד ${esc(e.target)} חזרות</small>` : ''}</b><button class="x" data-a="lDelEx" data-v="${i}" aria-label="הסרת תרגיל">${ic('trash')}</button></div>
      ${meta[e.name]?.setting ? `<p class="setn">${ic('gear')}${esc(meta[e.name].setting)}</p>` : ''}${tgts[e.name]?.weight != null || tgts[e.name]?.reps ? `<p class="tgtl">${ic('star')}יעד היום: <b dir="ltr">${tgts[e.name].weight != null ? n1(tgts[e.name].weight) + '×' : ''}${tgts[e.name].reps}</b> <small>${esc(tgts[e.name].why)}</small></p>` : ''}<p class="prev">${lp ? `בפעם הקודמת (${shortDate(lp.day)}): <b dir="ltr">${lp.sets.map((s) => `${s.weight ?? '—'}×${s.reps ?? '—'}`).join(' · ')}</b>` : 'תרגיל חדש — אין עדיין השוואה'}</p>
      <div class="sets"><div class="sh"><span>סט</span><span>ק"ג</span><span>חזרות</span><span></span></div>${e.sets.map((s, k) => `<div class="sr ${s.done ? 'done' : ''}"><span class="n">${k + 1}</span>
        <input class="inp" type="number" inputmode="decimal" step="0.5" min="0" value="${s.w}" placeholder="${s.ph?.weight ?? tgts[e.name]?.weight ?? lp?.sets[k]?.weight ?? ''}" data-l="w" data-i="${i}" data-k="${k}" aria-label="משקל סט ${k + 1}">
        <input class="inp" type="number" inputmode="numeric" step="1" min="0" value="${s.r}" placeholder="${s.ph?.reps ?? tgts[e.name]?.reps ?? lp?.sets[k]?.reps ?? ''}" data-l="r" data-i="${i}" data-k="${k}" aria-label="חזרות סט ${k + 1}">
        <button class="tick" data-a="lDone" data-v="${i}|${k}" aria-label="סט בוצע">${ic('check')}</button></div>`).join('')}</div>
      <div class="row"><button class="btn ghost sm" data-a="lAddSet" data-v="${i}">${ic('plus')}סט</button>${e.sets.length > 1 ? `<button class="link" data-a="lDelSet" data-v="${i}">הסרת סט אחרון</button>` : ''}</div></section>`; }).join('')}
  <section class="card addex"><form id="exF" class="row"><input class="inp" name="ex" list="exList" placeholder="הוספת תרגיל (למשל לחיצת חזה)" required autocomplete="off" maxlength="60"><button class="btn pri sm">הוסף</button></form>
    <datalist id="exList">${known.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    ${w.ex.length ? '' : `<div class="chips">${known.slice(0, 8).map((x) => `<button class="chip" data-a="lQuickEx" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}</section>
  <div class="f">איך האימון?${rateRow(w.rating || null, 'lRate')}</div>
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
  const body = { title: w.title || 'אימון כוח', rating: w.rating || null, groups: w.groups, day: w.past ? w.day : isoOf(new Date(w.t0)), start: startISO, end: endISO, notes: w.notes || null, sets };
  const before = await api('/api/fit/workouts' + (w.editId ? '?exclude=' + w.editId : ''));
  const saved = w.editId ? await api('/api/fit/workouts/' + w.editId, { method: 'PUT', body }) : await api('/api/fit/workouts', { method: 'POST', body });
  await live.clear(); clearInterval(tick);
  // סיכום: שיפורים מול הפעם הקודמת (כוח משוער לחזרה אחת)
  const e1 = (wt, r) => (wt && r ? wt * (1 + r / 30) : 0), better = [];
  for (const ex of [...new Set(sets.map((s) => s.exercise))]) {
    const nowV = Math.max(...sets.filter((s) => s.exercise === ex).map((s) => e1(s.weight, s.reps))), lp = before.last?.[ex];
    if (lp && nowV > Math.max(...lp.sets.map((s) => e1(s.weight, s.reps)))) better.push(ex);
  }
  const sv = saved && saved.sets ? saved : { sets, minutes: null, volume: sets.reduce((a, s) => a + (s.weight || 0) * (s.reps || 0), 0) };
  celebrate(w.editId ? 'נשמר' : 'אימון נשמר', `${sv.minutes ? n0(sv.minutes) + ' דק׳ · ' : ''}${sv.sets.length} סטים`);
  if (location.hash === '#/train') render(); else location.hash = '#/train';
  if (!w.editId) setTimeout(() => sheet('סיכום אימון', `<div class="live-stats"><div><b>${sv.minutes ? n0(sv.minutes) : '—'}</b><span>דקות</span></div><div><b>${sv.sets.length}</b><span>סטים</span></div><div><b>${n0(sv.volume)}</b><span>ק"ג נפח</span></div></div>
    ${w.rating ? '' : `<div class="f center">איך היה האימון?${rateRow(null, 'rateWo', (sv.id || '') + '|')}</div>`}
    ${better.length ? `<div class="win">${ic('star')}<div><b>השתפרת מול הפעם הקודמת</b><span>${better.map(esc).join(' · ')}</span></div></div>` : '<p class="mt center">אין שיפור מול הפעם הקודמת? זה טבעי — מסתכלים על המגמה לאורך כמה אימונים.</p>'}
    <button class="btn pri wide" data-close>סגירה</button>`), reduce ? 300 : 1250);
}

// ---------------------------------------------------------------- התקדמות: משקל · מדידות · גרפים · שבוע
async function viewBody(p) {
  const tab = p.get('t') || 'weight';
  const head = `${top('התקדמות', 'משקל, מדידות וסיכום שבועי', gearBtn)}<div class="seg">${[['weight', 'משקל'], ['train', 'אימונים'], ['measures', 'מדידות'], ['week', 'השבוע'], ['charts', 'גרפים']].map(([k, tt]) => `<button class="${tab === k ? 'on' : ''}" data-a="go" data-v="#/body?t=${k}">${tt}</button>`).join('')}</div>`;
  if (tab === 'charts') return viewCharts(head, p);
  if (tab === 'train') return viewTrainProgress(head);
  if (tab === 'measures') return viewMeasures(head);
  if (tab === 'week') return viewWeek(head);
  return viewWeight(head, p);
}
async function viewTrainProgress(head) {
  const [pr, tw] = await Promise.all([api('/api/fit/progress'), api('/api/fit/trainweek')]);
  app.innerHTML = `${head}${weekStrip(tw, true)}${exList(pr)}
  <button class="btn ghost wide" data-a="go" data-v="#/train">${ic('dumbbell')}לאימונים — הוספת תרגילים ותוכניות</button>`;
}
async function viewWeight(head, p) {
  const days = +(p.get('r') || 90);
  const [w, s, ck, wb] = await Promise.all([api('/api/fit/weight'), api(`/api/fit/series?kind=weight&days=${days}`), api('/api/fit/checkin'), api('/api/fit/weighboard')]);
  const tr = w.trend && TREND_HE[w.trend], st = ck.status;
  S._ck = ck.history;
  app.innerHTML = `${head}
  ${weighWeek(wb)}
  ${weighTable(wb)}
  <section class="card ckc ${st.due ? 'due' : ''}"><div class="row"><span class="nxi">${ic('cal')}</span><div class="grow"><h2>צ'ק-אין ${st.every === 14 ? 'דו-שבועי' : 'שבועי'}</h2><span class="mt">${st.due ? 'הגיע הזמן — לוקח 30 שניות' : `הבא: יום ${st.wd_name}, ${heDate(st.next, { day: 'numeric', month: 'short' })}`}</span></div>
    <button class="btn ${st.due ? 'pri' : 'ghost'} sm" data-a="checkin">${st.due ? "לצ'ק-אין" : 'לעשות עכשיו'}</button></div>
    ${ck.history.length ? `<div class="list ckh">${ck.history.slice(0, 6).map((c) => `<button class="li" data-a="ckShow" data-v="${c.id}"><span class="ckdot ${CK_TONE[c.verdict] || 'm'}"></span><div class="t"><b>${esc(c.title)}</b><small>${heDate(c.day, { day: 'numeric', month: 'short' })}${c.weight_avg ? ` · ממוצע ${n1(c.weight_avg)} ק"ג` : ''}${c.change != null ? ` · ${c.change > 0 ? '+' : ''}${n1(c.change)}` : ''}${c.applied ? ' · היעד עודכן' : ''}</small></div>${ic('fwd', 'chev')}</button>`).join('')}</div>` : `<p class="mt">בכל צ'ק-אין בודקים ממוצעים (לא שקילה בודדת), ומקבלים המלצה ברורה: להמשיך, לחכות, או לשנות קלוריות — באישורך.</p>`}</section>
  ${w.has ? `<section class="card whero"><div class="wtop"><div class="wbig"><span>משקל אחרון</span><b>${n1(w.latest.kg)}<small>ק"ג</small></b><em>${w.latest.day === todayISO() ? 'היום' : heDate(w.latest.day, { day: 'numeric', month: 'short' })}</em></div>
      ${tr ? `<span class="pill ${tr[1]} big">${tr[0]}</span>` : '<span class="pill m big">אוסף נתונים</span>'}</div>
    <div class="wgrid"><div><span>מההתחלה</span><b class="${w.total < 0 ? 'dn' : w.total > 0 ? 'upx' : ''}">${signed(w.total, ' ק"ג')}</b><small>מ-${n1(w.start.kg)} · ${shortDate(w.start.day)}</small></div>
      <div><span>ממוצע 7 ימים</span><b>${w.avg7 != null ? n1(w.avg7) : '—'}</b><small>${w.count_7d} שקילות השבוע</small></div>
      <div><span>מול שבוע שעבר</span><b class="${w.week_change < 0 ? 'dn' : w.week_change > 0 ? 'upx' : ''}">${signed(w.week_change)}</b><small>ממוצע מול ממוצע</small></div>
      <div><span>מול חודש שעבר</span><b class="${w.month_change < 0 ? 'dn' : w.month_change > 0 ? 'upx' : ''}">${signed(w.month_change)}</b><small>${w.rate_week != null ? `קצב: ${signed(w.rate_week)} ק"ג/שבוע` : 'צריך עוד נתונים'}</small></div></div>
    ${w.note ? `<div class="callout">${ic('spark')}<p>${esc(w.note)}</p></div>` : ''}${w.pace ? `<p class="mt">${esc(w.pace)}</p>` : w.trend ? '' : '<p class="mt">מגמה נקבעת אחרי לפחות 4 שקילות על פני שבועיים — כך לא נבהלים ממספר בודד.</p>'}</section>`
    : `<section class="card"><h2>עוד אין שקילות</h2><p class="mt">השקילה הראשונה תהיה נקודת ההתחלה. משם נראה ממוצע שבועי ומגמה.</p></section>`}
  <section class="card"><h2>שקילה חדשה</h2><form id="wF"><label class="f">משקל (ק"ג)<input class="inp big-in" name="kg" type="number" step="0.1" min="30" max="300" inputmode="decimal" required placeholder="${w.has ? n1(w.latest.kg) : ''}"></label>
    <div class="grid2"><label class="f">תאריך<input class="inp" name="day" type="date" value="${todayISO()}" max="${todayISO()}"></label><label class="f">שעה<input class="inp" name="time" type="time" value="${hm()}"></label></div>
    <button class="btn pri wide" style="margin-top:10px">${ic('check')}שמירת שקילה</button></form>
    <details class="tip"><summary>${ic('spark')}מתי ואיך להישקל?</summary><p>${esc(w.tip)}</p></details></section>
  <div class="seg sm">${RANGES.map(([n, l]) => `<button class="${days === n ? 'on' : ''}" data-a="go" data-v="#/body?t=weight&r=${n}">${l}</button>`).join('')}</div>
  <section class="card"><div class="ch-h"><h2>משקל לאורך זמן</h2><span class="mt">ממוצע יומי</span></div>${areaChart(s.points, 'weight', { h: 200 })}${stats(s.points, 'ק"ג')}</section>
  ${w.entries?.length ? `<div class="sec-h"><h2>כל השקילות</h2></div><section class="card list">${w.entries.map((e) => `<div class="li"><div class="t"><b>${n1(e.kg)} ק"ג</b><small>${heDate(e.day, { weekday: 'short', day: 'numeric', month: 'short' })}${e.time ? ' · ' + esc(e.time) : ''}${e.kind === 'measure' ? ' · מתוך מדידה' : ''}</small></div>
      ${e.kind === 'weighin' ? `<button class="x" data-a="delWeigh" data-v="${e.id}" aria-label="מחיקה">${ic('trash')}</button>` : `<a class="x" href="#/body?t=measures" aria-label="למדידות">${ic('ruler')}</a>`}</div>`).join('')}</section>` : ''}`;
  $('#wF').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { const r = await api('/api/fit/weight', { method: 'POST', body: { kg: +f.kg, day: f.day, time: f.time } }); celebrate('השקילה נשמרה', `${n1(r.kg)} ק"ג`); render(); } catch { /* */ }
  };
}
async function viewCharts(head, p) {
  const k = MET[p.get('k')] ? p.get('k') : 'weight', days = +(p.get('r') || 90);
  const s = await api(`/api/fit/series?kind=${k}&days=${days}`);
  app.innerHTML = `${head}<div class="chips scroll">${Object.entries(MET).filter(([kk]) => !kk.startsWith('_')).map(([kk, [l]]) => `<button class="chip ${kk === k ? 'on' : ''}" data-a="go" data-v="#/body?t=charts&k=${kk}&r=${days}">${l}</button>`).join('')}</div>
  <div class="seg sm">${RANGES.map(([n, l]) => `<button class="${days === n ? 'on' : ''}" data-a="go" data-v="#/body?t=charts&k=${k}&r=${n}">${l}</button>`).join('')}</div>
  <section class="card"><div class="ch-h"><h2>${MET[k][0]}</h2><span class="mt">${MET[k][1]}</span></div>${areaChart(s.points, k, { h: 200 })}${stats(s.points, MET[k][1])}</section>
  <p class="mt center">רק ימים עם נתון אמיתי מוצגים — בלי השלמות ובלי הערכות.</p>`;
}
async function viewWeek(head) {
  const wk = await api('/api/fit/week'), t = wk.targets;
  const maxK = Math.max(t.kcal_max * 1.15, ...wk.days.map((d) => d.kcal));
  const kbar = (d) => { const h = d.kcal / maxK * 100, ok = d.kcal >= t.kcal_min * 0.95 && d.kcal <= t.kcal_max * 1.05; return `<div class="kb"><div class="kbw"><i class="${d.kcal ? (ok ? 'ok' : d.kcal > t.kcal_max ? 'hi' : 'lo') : 'none'}" style="height:${Math.max(d.kcal ? 4 : 0, h)}%"></i></div><small>${WD[new Date(d.day + 'T12:00:00').getDay()][0]}</small></div>`; };
  const band = `bottom:${t.kcal_min / maxK * 100}%;height:${(t.kcal_max - t.kcal_min) / maxK * 100}%`;
  const mrow = (lab, v, max, col) => `<div class="mc"><div class="l"><span>${lab}</span><b>${v != null ? n0(v) : '—'}<small>/${max}</small></b></div>${bar(v || 0, max, col)}</div>`;
  app.innerHTML = `${head}
  <p class="mt center">${heDate(wk.from, { day: 'numeric', month: 'short' })} – ${heDate(wk.to, { day: 'numeric', month: 'short' })} · 7 הימים האחרונים</p>
  <section class="card wkh"><div class="wkkpi"><div><b>${wk.logged_days}<small>/7</small></b><span>ימים מתועדים</span></div><div><b>${wk.workouts}<small>/${wk.planned_workouts}</small></b><span>אימונים מול תוכנית</span></div>
    <div><b>${wk.weight_avg != null ? n1(wk.weight_avg) : '—'}</b><span>ממוצע משקל${wk.weight_change != null ? ` (${wk.weight_change > 0 ? '+' : ''}${n1(wk.weight_change)})` : ''}</span></div></div></section>
  <section class="card"><div class="ch-h"><h2>קלוריות ביום</h2><span class="mt">הקו המקווקו = היעד</span></div>
    <div class="kbars"><span class="band" style="${band}"></span>${wk.days.map(kbar).join('')}</div>
    <p class="mt">${wk.logged_days ? `ממוצע ${n0(wk.avg.kcal)} קק"ל ביום מתועד · ${wk.kcal_in_range_days} ימים בטווח היעד · חלבון ביעד ב-${wk.protein_ok_days} ימים` : 'השבוע עוד לא נרשמו ארוחות.'}</p></section>
  <section class="card macs"><h2>ממוצע מאקרו ביום</h2><div class="mgrid">${mrow('חלבון', wk.avg.protein, t.protein, 'var(--prot)')}${mrow('פחמימות', wk.avg.carbs, t.carbs, 'var(--carb)')}${mrow('שומן', wk.avg.fat, t.fat, 'var(--fat)')}</div></section>
  <section class="card"><h2>אימונים</h2>${wk.improving.length ? `<p class="goal">${ic('check')}משתפר ב: ${wk.improving.map(esc).join(', ')}</p>` : ''}${wk.stuck.length ? `<p class="goal st">${ic('spark')}תקוע ב: ${wk.stuck.map(esc).join(', ')}</p>` : ''}${!wk.improving.length && !wk.stuck.length ? '<p class="mt">צריך 2–3 אימונים באותם תרגילים כדי לראות מגמה.</p>' : ''}</section>
  <section class="card imp"><h2>מה לשפר בשבוע הבא</h2>${wk.points.length ? wk.points.slice(0, 4).map((x) => `<p class="goal">${ic('fwd')}${esc(x)}</p>`).join('') : `<p class="goal">${ic('check')}השבוע עומד ביעדים — ממשיכים ככה.</p>`}</section>
  <a class="link block" href="#/summary">סיכום תקופתי (לפי חודשים)</a>`;
}
const MLAB = { weight: ['משקל', 'ק"ג'], belly: ['בטן', 'ס"מ'], waist: ['מותניים', 'ס"מ'], chest: ['חזה', 'ס"מ'], arm_r: ['זרוע ימין', 'ס"מ'], arm_l: ['זרוע שמאל', 'ס"מ'], leg_r: ['ירך ימין', 'ס"מ'], leg_l: ['ירך שמאל', 'ס"מ'] };
async function viewMeasures(head) {
  const r = await api('/api/fit/measures');
  const ms = r.measures, last = ms.at(-1), prev = ms.at(-2), first = ms[0];
  const delta = (k) => { if (!last || last[k] == null || prev?.[k] == null) return ''; const df = last[k] - prev[k]; return `<em class="${df === 0 ? '' : df < 0 ? 'dn' : 'upx'}" dir="ltr">${df > 0 ? '+' : ''}${n1(df)}</em>`; };
  app.innerHTML = `${head}
  ${last ? `<section class="card"><div class="ch-h"><h2>מדידה אחרונה</h2><span class="mt">${heDate(last.day, { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    <div class="mgrid2">${Object.keys(MLAB).filter((k) => last[k] != null).map((k) => `<div><span>${MLAB[k][0]}</span><b>${n1(last[k])}<small>${MLAB[k][1]}</small></b>${delta(k)}</div>`).join('')}</div>
    ${first && first !== last && first.weight && last.weight ? `<p class="mt">מאז ${shortDate(first.day)}: <b dir="ltr">${last.weight - first.weight > 0 ? '+' : ''}${n1(last.weight - first.weight)} ק"ג</b></p>` : ''}
    ${r.next_due ? `<p class="mt">המדידה הבאה המומלצת: ${heDate(r.next_due, { day: 'numeric', month: 'long' })} — בלי תזכורות יומיות</p>` : ''}</section>` : ''}
  ${r.next_due && r.next_due <= todayISO() ? `<div class="callout">${ic('ruler')}<p>הגיע הזמן למדידת היקפים (בערך פעם ב-6 שבועות). זה לוקח 2 דקות עם סרט מדידה.</p></div>` : ''}
  ${first && last && first !== last ? `<section class="card"><h2>שינוי מאז ${shortDate(first.day)}</h2><div class="mgrid2">${Object.keys(MLAB).filter((k) => k !== 'weight' && first[k] != null && last[k] != null).map((k) => { const df = last[k] - first[k]; return `<div><span>${MLAB[k][0]}</span><b class="${df < 0 ? 'dn' : df > 0 ? 'upx' : ''}" dir="ltr">${df > 0 ? '+' : ''}${n1(df)}<small>ס"מ</small></b></div>`; }).join('')}</div></section>` : ''}
  <details class="card add-m" ${ms.length ? '' : 'open'}><summary><h2>${ic('plus')}מדידה חדשה</h2></summary><form id="msF"><div class="grid2">${Object.entries(MLAB).map(([k, [l, u]]) => `<label class="f">${l} <small>(${u})</small><input class="inp" name="${k}" type="number" step="0.1" min="0" inputmode="decimal" placeholder="${last?.[k] ?? ''}"></label>`).join('')}
    <label class="f">תאריך<input class="inp" name="day" type="date" value="${todayISO()}" max="${todayISO()}"></label><label class="f">תמונה (לא חובה · נשמרת רק במכשיר)<input class="inp" name="photo" type="file" accept="image/*"></label></div>
    <label class="f">הערה<input class="inp" name="note" maxlength="200"></label><button class="btn pri wide" style="margin-top:12px">שמירת מדידה</button></form></details>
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
  app.innerHTML = `${top('סיכום תקופתי', 'מגמות לאורך זמן', '', '#/body?t=week')}
  <section class="card"><h2>שינוי מאז המדידה הראשונה</h2>${Object.keys(s.diff).length ? `<div class="mgrid2">${Object.entries(s.diff).map(([k, v]) => `<div><span>${MLAB[k]?.[0] || esc(k)}</span><b dir="ltr">${v > 0 ? '+' : ''}${n1(v)}<small>${MLAB[k]?.[1] || ''}</small></b></div>`).join('')}</div>` : '<p class="mt">צריך לפחות שתי מדידות.</p>'}</section>
  <section class="card"><h2>תזונה לפי חודש</h2>${s.nutrition_by_month.length ? `<div class="list">${s.nutrition_by_month.map((m) => `<div class="li"><div class="t"><b>${m.mon}</b><small>${m.days} ימים מתועדים</small></div><div class="v">${n0(m.kcal)}<small>קק"ל · ${n0(m.protein)} ח' ביום</small></div></div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>
  <section class="card"><h2>אימונים לפי חודש</h2>${s.workouts_by_month.length ? `<div class="list">${s.workouts_by_month.map((m) => `<div class="li"><div class="t"><b>${m.mon}</b></div><div class="v">${m.n}<small>אימונים</small></div></div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>
  <section class="card"><h2>תרגילים</h2>${s.exercises.length ? `<div class="list">${s.exercises.map((x) => `<div class="li"><div class="t"><b>${esc(x.exercise)}</b><small>${x.sessions} אימונים</small></div>${pill(x.trend)}</div>`).join('')}</div>` : '<p class="mt">עוד אין נתונים.</p>'}</section>`;
}

// ---------------------------------------------------------------- AI Coach
const QUICK = ['כמה קלוריות וחלבון נשארו לי היום?', 'האם צריך להוריד קלוריות?', 'השלמתי את האימונים השבוע?', 'האם היום אני אמור להתאמן?', 'האם אני באמת יורד במשקל?', 'למה המשקל שלי לא משתנה?', 'כמה אכלתי השבוע בממוצע?', 'האם אני מתקדם באימונים?', 'מה כדאי לי לשפר?', 'מה כדאי לי לאכול עכשיו?'];
async function viewCoach() {
  const h = await api('/api/fit/coach');
  const ai = h.ai || {}, on = ai.status === 'connected';
  app.innerHTML = `${top('המאמן', on ? 'Claude · עונה מתוך הנתונים שלך' : 'מבוסס כללים · עונה מתוך הנתונים שלך', gearBtn)}
  <div class="chat" id="chat">${h.messages.length ? h.messages.map(bubble).join('') : `<div class="coach-hi">${ic('spark')}<b>היי, אני המאמן שלך.</b><span>אני רואה את הארוחות, השקילות, המדידות, ימי האימון והאימונים שלך — ועונה רק מהם. אם חסר לי נתון, אגיד את זה.</span></div>`}</div>
  ${on ? '' : `<p class="mt center">${esc(ai.label || '')}</p>`}
  <div class="composer"><div class="chips scroll">${QUICK.map((q) => `<button class="chip" data-a="ask" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form id="askF" class="row"><textarea class="inp" name="q" rows="1" placeholder="שאלו על היום, האימונים או התזונה" required maxlength="2000"></textarea><button class="send" aria-label="שליחה">${ic('send')}</button></form></div>`;
  const ta = $('#askF textarea');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#askF').requestSubmit(); } });
  $('#askF').onsubmit = (e) => { e.preventDefault(); const q = ta.value.trim(); if (q) { ta.value = ''; ta.style.height = 'auto'; ask(q); } };
  scrollChat();
}
const bubble = (m) => `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}"><p>${esc(m.text)}</p>${m.role !== 'user' && m.meta?.engine === 'rules' ? '<span class="eng">מנוע כללים</span>' : ''}${m.role !== 'user' && m.meta?.used?.length ? `<div class="used">${m.meta.used.map((u) => `<span>${esc(u)}</span>`).join('')}</div>` : ''}</div>`;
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
    c.insertAdjacentHTML('beforeend', bubble({ role: 'coach', text: r.answer + (r.question ? '\n' + r.question : ''), meta: { used: r.used, engine: r.engine } }) + (r.engine_error ? `<p class="mt center">${esc(r.engine_error)}</p>` : ''));
  } catch { $('#typing')?.remove(); } finally { S.coachBusy = false; scrollChat(); }
}

// ---------------------------------------------------------------- עוד: הגדרות, היסטוריה, חיבורים, גיבוי
async function viewMore() {
  const st = S.me.storage || {};
  const row = (href, icon, t, sub, a = '') => `<${href ? `a href="${href}"` : `button data-a="${a}"`} class="mrow">${ic(icon)}<div><b>${t}</b><small>${sub}</small></div>${ic('fwd', 'chev')}</${href ? 'a' : 'button'}>`;
  app.innerHTML = `${top('עוד', st.cloud ? 'הנתונים נשמרים בענן הפרטי שלך' : 'הנתונים נשמרים במכשיר', '', '#/home')}
  <section class="card list">${row('#/settings', 'user', 'פרופיל, יעדים וימי אימון', 'גיל, גובה, יעדים יומיים, ימי אימון בשבוע')}${row('#/history', 'cal', 'היסטוריה', 'כל יום שתועד: ארוחות, אימונים, שקילות, מדידות')}
    ${row('#/body?t=week', 'chart', 'סיכום שבועי', 'ממוצעים, אימונים, משקל ומה לשפר')}${row('#/summary', 'list', 'סיכום תקופתי', 'שינויים לאורך חודשים')}
    ${row('', 'db', 'גיבוי', 'שמירת עותק של כל הנתונים לקובץ, או שחזור ממנו', 'backup')}</section>
  <section class="card"><h2>איפה הנתונים שלי?</h2><p class="mt">${st.cloud ? 'כל מה שאתה מזין נשמר בענן, באזור פרטי שרק אתה רואה — גם אחרי סגירה, ומכל מכשיר שבו אתה מחובר ל-Claude. תמונות התקדמות נשמרות רק במכשיר.' : esc(st.note || 'הנתונים נשמרים במכשיר הזה בלבד. כדאי לשמור קובץ גיבוי מדי פעם.')}</p>
    <p class="mt">ערכים תזונתיים: טבלת USDA מובנית (${S.me.foods_builtin || 90} מזונות) + מזונות שאתה מוסיף מהתווית. בלי חיבורים חיצוניים, בלי שעונים ובלי הרשאות.</p></section>
  <p class="mt center">MY FIT</p>`;
}
async function viewSettings() {
  const p = S.me.profile, t = p.targets, td = new Set(p.train_days || []);
  app.innerHTML = `${top('פרופיל ויעדים', '', '', '#/more')}
  <form id="pF"><section class="card"><h2>ימי אימון</h2><p class="mt">בימים המסומנים האפליקציה תציג "יום אימון", ובשאר "יום מנוחה". ביום מנוחה היעד נמוך יותר (לפי ההגדרה ב"יעדים יומיים").</p>
    <div class="wdays">${WD.map((n, i) => `<label class="wd"><input type="checkbox" name="td" value="${i}" ${td.has(i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></section>
  <section class="card"><h2>ימי שקילה</h2><p class="mt">ההמלצה: 3 פעמים בשבוע בבוקר. מסתכלים על הממוצע השבועי.</p>
    <div class="wdays">${WD.map((n, i) => `<label class="wd"><input type="checkbox" name="wg" value="${i}" ${(p.weigh_days || [0, 3, 5]).includes(i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></section>
  <section class="card"><h2>איך לספור חלבון</h2><div class="tri two">${[['sources', 'רק ממקורות חלבון'], ['all', 'כל החלבון']].map(([v, l]) => `<label><input type="radio" name="protein_mode" value="${v}" ${(p.protein_mode || 'sources') === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <p class="mt">"רק ממקורות חלבון": עוף, בשר, דגים, ביצים, קוטג', יוגורט חלבון, טופו, אבקה. החלבון שבאורז, לחם או פסטה לא נספר ליעד. אפשר לשנות לכל פריט ביומן.</p></section>
  <section class="card"><h2>יעד שבועי וצ'ק-אין</h2><div class="grid2">
    <label class="f">אימונים בשבוע (יעד)<select class="inp" name="workouts_goal">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${n === (p.workouts_per_week || 4) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">יום הצ'ק-אין<select class="inp" name="checkin_wd">${WD.map((n, i) => `<option value="${i}" ${i === (p.checkin_wd ?? 5) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="f">כל כמה זמן צ'ק-אין?<div class="tri two">${[[7, 'כל שבוע'], [14, 'כל שבועיים']].map(([v, l]) => `<label><input type="radio" name="checkin_every" value="${v}" ${(p.checkin_every || 7) === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <p class="mt">בצ'ק-אין: שקילה, תמונת מצב (קצב ירידה, תזונה, אימונים) והמלצה — למשל להוריד 150 קק"ל אם המשקל לא זז. היעד משתנה רק אם תאשר.</p>
    <button type="button" class="btn sec wide" data-a="ics">${ic('cal')}הוספת תזכורות ליומן של הטלפון</button></section>
  <section class="card"><h2>יעדים יומיים</h2><p class="mt">היעד של יום אימון:</p><div class="grid2">
    <label class="f">קלוריות מינימום<input class="inp" name="kcal_min" type="number" value="${t.kcal_min}"></label><label class="f">קלוריות מקסימום<input class="inp" name="kcal_max" type="number" value="${t.kcal_max}"></label>
    <label class="f">חלבון (ג')<input class="inp" name="protein" type="number" value="${t.protein}"></label><label class="f">פחמימות (ג')<input class="inp" name="carbs" type="number" value="${t.carbs}"></label>
    <label class="f">שומן (ג')<input class="inp" name="fat" type="number" value="${t.fat}"></label></div>
    <label class="f">ביום מנוחה<select class="inp" name="rest_cut">${[[0, 'אותו יעד כמו ביום אימון'], [150, '150 קק"ל פחות'], [250, '250 קק"ל פחות (מומלץ)'], [350, '350 קק"ל פחות']].map(([v, l]) => `<option value="${v}" ${(p.rest_cut ?? 250) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <p class="mt">ההורדה ביום מנוחה באה רק מפחמימות. החלבון והשומן נשארים. המערכת לא משנה יעדים לבד — רק אתה, כאן.</p></section>
  <section class="card"><h2>פרטים</h2><div class="grid2">
    <label class="f">שם<input class="inp" name="name" value="${esc(p.name || S.me.user.name || '')}" maxlength="40"></label><label class="f">גיל<input class="inp" name="age" type="number" min="10" max="100" value="${p.age}"></label>
    <label class="f">גובה (ס"מ)<input class="inp" name="height_cm" type="number" min="100" max="250" value="${p.height_cm}"></label>
    <label class="f">מין<select class="inp" name="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>זכר</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>נקבה</option></select></label>
    <label class="f">מדידת היקפים כל (ימים)<input class="inp" name="measure_every_days" type="number" min="7" max="180" value="${p.measure_every_days || 42}"></label></div>
    <p class="mt">המשקל מתעדכן מהשקילות (במסך "התקדמות").</p></section>
  <button class="btn pri wide">שמירה</button></form>
  <section class="card"><h2>תוסף יומי</h2><p class="mt">שורה ב"היום" בבית שמסמנים אחרי שלקחת — כדי לא לשכוח. בלי התראות.</p>
    <label class="f row" style="gap:10px;align-items:center"><input type="checkbox" id="suppOn" style="width:22px;height:22px"> להציג בבית</label>
    <label class="f">שם<input class="inp" id="suppName" maxlength="30" placeholder="קריאטין"></label></section>
  <section class="card"><h2>המטרות שלך</h2>${(p.goals || []).map((gg) => `<p class="goal">${ic('check')}${esc(gg)}</p>`).join('')}</section>`;
  api('/api/fit/day?day=' + todayISO()).then((d) => { const on = $('#suppOn'), nm = $('#suppName'); if (!on) return; on.checked = d.supp.on; nm.value = d.supp.name;
    const save = () => api('/api/fit/supp', { method: 'POST', body: { on: on.checked, name: nm.value } }).then(() => toast('נשמר')).catch(() => {});
    on.onchange = save; nm.onchange = save; }).catch(() => {});
  $('#pF').onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target), f = Object.fromEntries(fd);
    const body = { name: f.name || null, age: +f.age, height_cm: +f.height_cm, sex: f.sex, measure_every_days: +f.measure_every_days, train_days: fd.getAll('td').map(Number), weigh_days: fd.getAll('wg').map(Number), protein_mode: f.protein_mode, workouts_goal: +f.workouts_goal, rest_cut: +f.rest_cut, checkin_wd: +f.checkin_wd, checkin_every: +f.checkin_every,
      targets: { kcal_min: +f.kcal_min, kcal_max: +f.kcal_max, protein: +f.protein, carbs: +f.carbs, fat: +f.fat } };
    try { const np = await api('/api/fit/profile', { method: 'PUT', body }); S.me.profile = np; if (np.name) S.me.user.name = np.name; celebrate('נשמר'); } catch { /* */ }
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
    <button class="btn sec sm" style="margin-top:12px" data-a="openDay" data-v="${day}">${ic('food')}עריכת ארוחות היום הזה</button></section>
  <section class="card"><h2>ארוחות</h2>${h.meals.length ? `<div class="list">${h.meals.flatMap((m) => m.items.map((i) => `<div class="li"><div class="t"><b>${esc(i.name)}</b><small>${esc(m.time || '')} · ${n1(i.grams)} ג' · ${esc(i.source)}</small></div><div class="v">${n0(i.kcal)}<small>${n1(i.protein)} ח'</small></div></div>`)).join('')}</div>` : '<p class="mt">אין ארוחות.</p>'}</section>
  <section class="card"><h2>אימונים</h2>${h.workouts.length ? h.workouts.map((w) => `<p><b>${esc(w.title)}</b> <span class="mt">${w.sets.length} סטים${w.minutes ? ' · ' + n0(w.minutes) + ' דק׳' : ''}</span></p>`).join('') : '<p class="mt">אין אימונים.</p>'}</section>
  ${h.weighins?.length ? `<section class="card"><h2>שקילות</h2>${h.weighins.map((w) => `<p class="mt">${esc(w.time || '')} · <b>${n1(w.kg)} ק"ג</b></p>`).join('')}</section>` : ''}
  ${h.measures.length ? `<section class="card"><h2>מדידות</h2>${h.measures.map((m) => `<p class="mt">${Object.keys(MLAB).filter((k) => m[k] != null).map((k) => `${MLAB[k][0]} ${n1(m[k])}`).join(' · ')}</p>`).join('')}</section>` : ''}`;
}
async function saveFile(name, text, type = 'application/json') {
  const dl = await window.claude?.use?.('downloads').catch(() => null);
  if (dl) { try { await dl.save({ filename: name, data: text }); return true; } catch { return false; } }
  if (window.self !== window.top) return false; // בתוך מסגרת בלי יכולת הורדה
  download(name, text, type); return true;
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------------------------------------------------------------- פעולות (data-a)
const A = {
  go: (b, v) => { location.hash = v; },
  goToday: () => { S.day = todayISO(); render(); },
  day: (b, v) => { S.day = shift(S.day, +v); if (S.day > todayISO()) S.day = todayISO(); S.draft = null; render(); },
  startToday: async () => {
    if (live.get()) { location.hash = '#/train'; return; }
    const tp = await api('/api/fit/templates');
    if (!tp.templates.length) { live.set(newLive(false)); location.hash = '#/train'; render(); return; }
    sheet('איזה אימון היום?', `<div class="list">${tp.templates.map((t) => `<button class="li" data-a="tplStart" data-v="${t.id}" data-close><div class="t"><b>${esc(t.name)}</b><small>${t.exercises.length} תרגילים</small></div>${ic('play')}</button>`).join('')}
      <button class="li" data-a="freeStart" data-close><div class="t"><b>אימון חופשי</b><small>מוסיפים תרגילים תוך כדי</small></div>${ic('play')}</button></div>`);
  },
  freeStart: () => { live.set(newLive(false)); if (location.hash === '#/train') render(); else location.hash = '#/train'; },
  tplStart: async (b, v) => {
    const [tp, wo] = await Promise.all([api('/api/fit/templates'), api('/api/fit/workouts')]);
    const t = tp.templates.find((x) => x.id === +v); if (!t) return;
    const w = newLive(false); w.title = t.name; w.groups = t.groups || []; w.ex = fromPlan(t, wo.last); live.set(w);
    if (location.hash === '#/train') render(); else location.hash = '#/train';
  },
  tplEdit: async (b, v) => {
    const tp = await api('/api/fit/templates'), t = tp.templates.find((x) => x.id === +v) || { name: '', exercises: [{ name: '', sets: 3, reps: '8-12' }] };
    const exRow = (e) => `<div class="tex"><input class="inp" name="ex" list="exList2" value="${esc(e.name)}" placeholder="תרגיל" maxlength="60"><input class="inp" name="sets" type="number" min="1" max="10" value="${e.sets}" aria-label="סטים"><input class="inp" name="reps" value="${esc(e.reps)}" maxlength="12" aria-label="חזרות"></div>`;
    sheet(v ? 'עריכת תוכנית' : 'תוכנית חדשה', `<form id="tF"><label class="f">שם התוכנית<input class="inp" name="name" value="${esc(t.name)}" required maxlength="60" placeholder="למשל: חזה וכתפיים"></label>
      <div class="tex th"><span>תרגיל</span><span>סטים</span><span>חזרות</span></div><div id="texs">${t.exercises.map(exRow).join('')}</div>
      <datalist id="exList2">${COMMON_EX.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <button class="btn ghost sm" type="button" id="tAdd">${ic('plus')}עוד תרגיל</button>
      <div class="grid2" style="margin-top:14px">${v ? '<button class="btn sec" type="button" id="tDel">מחיקת תוכנית</button>' : '<button class="btn sec" type="button" data-close>ביטול</button>'}<button class="btn pri">שמירה</button></div></form>`, (el, close) => {
      $('#tAdd', el).onclick = () => $('#texs', el).insertAdjacentHTML('beforeend', exRow({ name: '', sets: 3, reps: '8-12' }));
      const del = $('#tDel', el);
      if (del) del.onclick = async () => { close(); if (!(await confirmSheet(`למחוק את התוכנית "${t.name}"? אימונים שכבר נשמרו לא יימחקו`, 'מחיקה'))) return; await api('/api/fit/templates/' + v, { method: 'DELETE' }); toast('התוכנית נמחקה'); render(); };
      $('#tF', el).onsubmit = async (e) => {
        e.preventDefault(); const fd = new FormData(e.target), n = fd.getAll('ex'), st = fd.getAll('sets'), rp = fd.getAll('reps');
        const body = { name: fd.get('name'), exercises: n.map((x, i) => ({ name: x, sets: +st[i], reps: rp[i] })).filter((x) => x.name.trim()) };
        try { await api('/api/fit/templates' + (v ? '/' + v : ''), { method: v ? 'PUT' : 'POST', body }); close(); celebrate('התוכנית נשמרה'); render(); } catch { /* */ }
      };
    });
  },
  confirmWo: () => {
    sheet('אישור אימון', `<p class="mt">האימון ייספר בשבוע. אפשר לדרג איך היה — לא חובה.</p>${rateRow(0, 'cwRate')}
      <button class="btn pri wide" data-a="cwSave" style="margin-top:14px">${ic('check')}אישור — התאמנתי היום</button>
      <button class="btn ghost wide" data-a="startToday" style="margin-top:8px">${ic('play')}לרשום גם תרגילים ומשקלים</button>`);
    S.cwRate = null;
  },
  cwRate: (b, v) => { S.cwRate = +v; $$('.sheet .rt').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); },
  cwSave: async (b) => {
    b.disabled = true;
    try { await api('/api/fit/workouts', { method: 'POST', body: { title: 'אימון', day: todayISO(), rating: S.cwRate || null } }); document.querySelectorAll('.sheet').forEach((x) => x.classList.remove('on')); setTimeout(() => document.querySelectorAll('.sheet').forEach((x) => x.replaceWith()), 250); celebrate('האימון נספר 💪', 'אפשר להוסיף תרגילים מאוחר יותר במסך אימונים'); render(); } catch { b.disabled = false; }
  },
  supp: async (b, v) => {
    b.classList.toggle('done', v === '1');
    try { const r = await api('/api/fit/supp', { method: 'POST', body: { day: todayISO(), taken: v === '1' } }); if (v === '1') toast(`${r.name} — סומן ✓`); render(); } catch { render(); }
  },
  weigh: () => {
    sheet('שקילה', `<form id="qwF"><label class="f">משקל (ק"ג)<input class="inp big-in" name="kg" type="number" step="0.1" min="30" max="300" inputmode="decimal" required autofocus placeholder="${S.me.profile ? '' : ''}"></label>
      <div class="grid2"><label class="f">תאריך<input class="inp" name="day" type="date" value="${todayISO()}" max="${todayISO()}"></label><label class="f">שעה<input class="inp" name="time" type="time" value="${hm()}"></label></div>
      <p class="mt">הכי מדויק: בבוקר, לפני אוכל ושתייה. מסתכלים על הממוצע השבועי, לא על מספר בודד.</p><button class="btn pri wide">שמירה</button></form>`, (el, close) => {
      $('#qwF', el).onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { const r = await api('/api/fit/weight', { method: 'POST', body: { kg: +f.kg, day: f.day, time: f.time } }); close(); celebrate('השקילה נשמרה', `${n1(r.kg)} ק"ג`); render(); } catch { /* */ } };
    });
  },
  delWeigh: async (b, v) => { if (!(await confirmSheet('למחוק את השקילה?', 'מחיקה'))) return; await api('/api/fit/weight/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  openDay: (b, v) => { S.day = v; location.hash = '#/food'; },
  foodMode: (b, v) => { location.hash = `#/food?m=${v}`; },
  pickOpt: (b, v) => { const o = S._opts[+v]; S.draft = [{ name: o.name, grams: null, state: null, ask: ['כמה גרם אכלת?'], options: [o], pick: 0 }]; render(); },
  useFood: (b, v) => { const f = S._foods.find((x) => x.id === +v); if (!f) return; S.draft = [{ name: f.name, grams: null, state: f.state, ask: ['כמה גרם אכלת?'], options: [{ name: f.name, per100: f.per100, source: f.source, source_ref: f.source_ref }], pick: 0 }]; render(); },
  favFood: async (b, v) => { await api(`/api/fit/foods/${v}/favorite`, { method: 'POST' }); renderAdd('saved'); },
  dropDraft: (b, v) => { S.draft.splice(+v, 1); if (!S.draft.length) S.draft = null; render(); },
  cancelDraft: () => { S.draft = null; render(); },
  saveDraft: async (b) => {
    b.disabled = true;
    S.draft.forEach((it) => { if (it.grams) it.ask = it.ask.filter((q) => !/כמות|גרמ|גרם/.test(q)); });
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
  delItem: async (b, v) => { if (!(await confirmSheet('למחוק את הפריט מהיומן?', 'מחיקה'))) return; await api('/api/fit/items/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  pastWo: () => { live.set(newLive(true)); render(); },
  editWo: async (b, v) => { const d = await api('/api/fit/workouts'); const w = d.workouts.find((x) => x.id === +v); if (!w) return; live.set(newLive(true, w)); render(); },
  delWo: async (b, v) => { if (!(await confirmSheet('למחוק את האימון?', 'מחיקה'))) return; await api('/api/fit/workouts/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  cancelLive: async () => { const w = live.get(); if (w && (w.ex.length || w.editId) && !(await confirmSheet(w.editId ? 'לצאת בלי לשמור שינויים?' : 'לבטל את האימון? הסטים לא יישמרו', 'יציאה'))) return; await live.clear(); clearInterval(tick); if (location.hash === '#/train') render(); else location.hash = '#/train'; },
  lGroup: (b, v) => { const w = live.get(); w.groups = w.groups.includes(v) ? w.groups.filter((x) => x !== v) : [...w.groups, v]; live.set(w); b.classList.toggle('on'); },
  lQuickEx: (b, v) => { const w = live.get(); w.ex.push({ name: v, sets: [{ w: '', r: '', done: false }] }); live.set(w); render(); },
  lDelEx: async (b, v) => { const w = live.get(); if (w.ex[+v].sets.some((s) => s.done) && !(await confirmSheet('להסיר את התרגיל והסטים שלו?', 'הסרה'))) return; w.ex.splice(+v, 1); live.set(w); render(); },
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
  delMeasure: async (b, v) => { if (!(await confirmSheet('למחוק את המדידה?', 'מחיקה'))) return; await api('/api/fit/measures/' + v, { method: 'DELETE' }); toast('נמחק'); render(); },
  photo: async (b, v) => { const r = await api(`/api/fit/measures/${v}/photo`); sheet('תמונת התקדמות', `<img class="photo" src="${esc(r.photo)}" alt="תמונת התקדמות">`); },
  ask: (b, v) => ask(v),
  woAll: () => { S.woAll = true; render(); },
  dayPlan: (b, v) => {
    const wb = S._home[4], x = wb.days.find((y) => y.day === v); if (!x) return;
    const tr = x.plan.type === 'training', isT = v === todayISO(), past = v < todayISO();
    sheet(`${isT ? 'היום · ' : ''}יום ${WD[x.wd]} ${heDate(v, { day: 'numeric', month: 'short' })}`, `
      <div class="dp-h ${tr ? 'tr' : 'rs'}">${ic(tr ? 'dumbbell' : 'moon')}<b>${tr ? 'יום אימון' : 'יום מנוחה'}</b>${x.trained ? '<span class="pill g">אימון נרשם</span>' : x.train_planned ? '' : tr ? '' : ''}</div>
      <div class="dp-k"><span>יעד קלוריות</span><b>${rg(x.plan.kcal_min, x.plan.kcal_max)}</b>${x.plan.cut ? `<small>${x.plan.cut} פחות מיום אימון — מפחמימות</small>` : ''}</div>
      <div class="dp-m"><div><span>חלבון</span><b>${x.plan.protein}</b></div><div><span>פחמימות</span><b>${x.plan.carbs}</b></div><div><span>שומן</span><b>${x.plan.fat}</b></div></div>
      <div class="list">${x.planned ? `<div class="li"><div class="t"><b>${ic('scale')} יום שקילה</b><small>${x.kg != null ? `נשקלת: ${n1(x.kg)} ק"ג` : past ? 'לא נשקלת' : 'בבוקר, לפני אוכל'}</small></div></div>` : ''}
        ${past || isT ? `<div class="li"><div class="t"><b>${ic('food')} אכלת</b><small>${x.kcal ? `${n0(x.kcal)} קק"ל${x.kcal_ok ? ' · ביעד' : ' · מחוץ לטווח'}` : 'לא נרשמו ארוחות'}</small></div></div>` : ''}</div>
      <p class="mt">ימי האימון והשקילה נקבעים ב<a class="link" href="#/settings">פרופיל ויעדים</a>.</p>
      <button class="btn pri wide" data-close>סגירה</button>`);
  },
  nx: (b, v) => ({ checkin: () => A.checkin(), meal: () => (location.hash = '#/food?add=1'), protein: () => (location.hash = '#/food?add=1'), train: () => A.startToday(), weigh: () => A.weigh(), measure: () => (location.hash = '#/body?t=measures') }[v] || (() => {}))(),
  coYes: async () => { try { const r = await api('/api/fit/caloffer', { method: 'POST', body: { accept: true } }); S.me.profile = r.profile; celebrate('היעד עודכן', `${n0(r.profile.targets.kcal_min)}–${n0(r.profile.targets.kcal_max)} קק"ל`); render(); } catch { /* */ } },
  coNo: async () => { try { await api('/api/fit/caloffer', { method: 'POST', body: { accept: false } }); toast('בסדר — היעד נשאר. אפשר לשנות בהגדרות'); render(); } catch { /* */ } },
  pqT: async (b, v) => { const [id, on] = v.split('|').map(Number); try { await api('/api/fit/items/' + id, { method: 'PATCH', body: { pq: !!on } }); toast(on ? 'נספר לחלבון' : 'לא נספר לחלבון'); render(); } catch { /* */ } },
  restInfo: () => sheet('יום מנוחה', `<p>${esc(S._rest || '')}</p><p class="mt">ימי האימון שלך: ${(S.me.profile.train_days || []).map((i) => WD[i]).join(', ') || 'לא הוגדרו'} · <a class="link" href="#/settings">שינוי</a></p><button class="btn pri wide" data-close>הבנתי</button>`),
  exChart: async (b, v) => {
    const pr = await api('/api/fit/progress'), x = pr.exercises.find((e) => e.exercise === v); if (!x) return;
    MET._ex = [v, 'ק"ג — המשקל הכבד באימון', 'var(--kcal)'];
    const pts = x.tops.map((t) => ({ d: t.day, v: t.weight }));
    const msg = x.change > 0 ? `עלית ${n1(x.change)} ק"ג מאז הפעם הראשונה (${shortDate(x.first.day)}) — מתחזק.` : x.change < 0 ? `המשקל ירד ב-${n1(Math.abs(x.change))} ק"ג מההתחלה. אם החזרות עלו — זה עדיין התקדמות.` : x.tops.length >= 2 ? 'אותו משקל כמו בהתחלה. נסה להוסיף חזרה, ואז 2.5 ק"ג.' : 'אחרי אימון נוסף נראה מגמה.';
    sheet(v, `${pts.length >= 2 ? areaChart(pts, '_ex') : '<p class="mt">הגרף יופיע אחרי שני אימונים עם משקל.</p>'}
      <div class="stats"><div><span>התחלה</span><b dir="ltr">${x.first ? `${n1(x.first.weight)}×${x.first.reps}` : '—'}</b></div><div><span>אחרון</span><b dir="ltr">${x.last ? `${n1(x.last.weight)}×${x.last.reps}` : '—'}</b></div><div><span>שיא</span><b dir="ltr">${x.pr ? `${n1(x.pr.weight)}×${x.pr.reps}` : '—'}</b></div></div>
      <p class="goal">${ic(x.change > 0 ? 'star' : 'spark')}${esc(msg)}</p>
      ${x.next ? `<div class="nextbox"><span>היעד לאימון הבא</span><b dir="ltr">${x.next.weight != null ? n1(x.next.weight) + ' ק"ג × ' : ''}${x.next.reps}</b><small>${esc(x.next.why)}</small></div>` : ''}
      ${x.tops.length ? `<h4>היסטוריה</h4><div class="list hist-l">${x.tops.slice(-8).reverse().map((t) => `<div class="li"><div class="t"><b>${n1(t.weight)} ק"ג · ${t.reps} חזרות</b><small>${heDate(t.day, { weekday: 'short', day: 'numeric', month: 'short' })}</small></div></div>`).join('')}</div>` : ''}
      <form id="xmF" class="xm"><h4>כיוון המכונה</h4><label class="f">כיוון / הערה (למשל: מושב 4, ידית אמצעית)<input class="inp" name="setting" maxlength="60" value="${esc(x.setting || '')}"></label>
        <label class="chk"><input type="checkbox" name="machine" ${x.machine ? 'checked' : ''}><span>זו מכונה</span></label><button class="btn sec wide">שמירה</button></form>`, (el, close) => {
      $('#xmF', el).onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); try { await api('/api/fit/exmeta', { method: 'PUT', body: { exercise: v, setting: fd.get('setting'), machine: !!fd.get('machine') } }); toast('נשמר'); close(); render(); } catch { /* */ } };
    });
  },
  lRate: (b, v) => { const w = live.get(); if (!w) return; w.rating = w.rating === +v ? null : +v; live.set(w); $$('.rate .rt', b.parentElement.parentElement).forEach((x) => { const on = +x.dataset.v === w.rating; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); },
  rateWo: async (b, v) => { const [id, r] = v.split('|').map(Number); if (!id) return; try { await api('/api/fit/workouts/' + id, { method: 'PUT', body: { rating: r } }); $$('.rt', b.parentElement).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); toast(`נשמר: ${rateLabel(r)}`); if (location.hash.startsWith('#/train')) render(); } catch { /* */ } },
  checkin: async () => {
    const [st, w] = await Promise.all([api('/api/fit/checkin/status'), api('/api/fit/weight')]);
    const tri = (name, labels) => `<div class="tri">${labels.map((l, i) => `<label><input type="radio" name="${name}" value="${i + 1}" ${i === 1 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
    const weighedToday = w.has && w.latest.day === todayISO();
    sheet(`צ'ק-אין ${st.every === 14 ? 'דו-שבועי' : 'שבועי'}`, `<form id="ckF"><p class="mt">שלושה דברים קטנים — ומקבלים תמונת מצב: האם הירידה בקצב הנכון, ומה עושים בתקופה הבאה.</p>
      <label class="f">משקל הבוקר (ק"ג)<input class="inp big-in" name="weight" type="number" step="0.1" min="30" max="300" inputmode="decimal" placeholder="${w.has ? n1(w.latest.kg) : ''}" ${weighedToday ? '' : 'required'}></label>
      <p class="mt sm">${weighedToday ? `כבר נשקלת היום (${n1(w.latest.kg)}) — אפשר להשאיר ריק.` : 'בבוקר, לפני אוכל ושתייה.'}</p>
      <div class="f">אנרגיה לאחרונה${tri('energy', ['נמוכה', 'רגילה', 'גבוהה'])}</div><div class="f">רעב${tri('hunger', ['נמוך', 'רגיל', 'גבוה'])}</div>
      <button class="btn pri wide big">${ic('check')}לתמונת המצב</button></form>`, (el, close) => {
      $('#ckF', el).onsubmit = async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
        try { const c = await api('/api/fit/checkin', { method: 'POST', body: { weight: f.weight === '' ? null : +f.weight, energy: +f.energy, hunger: +f.hunger } }); close(); setTimeout(() => showCheckin(c), 280); render(); } catch { /* */ }
      };
    });
  },
  ckShow: (b, v) => { const c = (S._ck || []).find((x) => x.id === +v); if (c) showCheckin(c); },
  ckApply: async (b, v) => {
    b.disabled = true;
    try { const c = await api(`/api/fit/checkin/${v}/apply`, { method: 'POST' }); S.me = await api('/api/fit/me'); document.querySelectorAll('.sheet').forEach((x) => x.remove()); celebrate('היעד עודכן', `${n0(c.rec.targets.kcal_min)}–${n0(c.rec.targets.kcal_max)} קק"ל`); render(); } catch { b.disabled = false; }
  },
  ics: async () => {
    const p = S.me.profile, wd = p.checkin_wd ?? 5, every = p.checkin_every || 7, BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    let d = todayISO(); while (new Date(d + 'T12:00:00').getDay() !== wd) d = shift(d, 1);
    const mw = Math.max(1, Math.round((p.measure_every_days || 42) / 7)), stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', D8 = (x) => x.replace(/-/g, '');
    const ev = (uid, day, t1, t2, title, desc, rule, tdays) => ['BEGIN:VEVENT', `UID:${uid}-${Date.now()}@myfit`, `DTSTAMP:${stamp}`, `DTSTART:${D8(day)}T${t1}00`, `DTEND:${D8(day)}T${t2}00`, `RRULE:${rule}`, `SUMMARY:${title}`, `DESCRIPTION:${desc}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'];
    const tdays = (p.train_days || []).map((i) => BY[i]).join(',');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MY FIT//HE', 'CALSCALE:GREGORIAN',
      ...ev('checkin', d, '0800', '0815', "MY FIT · שקילה וצ'ק-אין", "שקילת בוקר לפני אוכל ואז צ'ק-אין באפליקציה", `FREQ=WEEKLY;INTERVAL=${every / 7};BYDAY=${BY[wd]}`),
      ...ev('measure', shift(d, 7 * mw - 7 >= 0 ? 7 * mw : 0), '0820', '0835', 'MY FIT · מדידת היקפים', 'בטן, מותניים, חזה, זרועות וירך', `FREQ=WEEKLY;INTERVAL=${mw};BYDAY=${BY[wd]}`),
      ...(tdays ? ev('train', todayISO(), '1700', '1715', 'MY FIT · יום אימון', 'היום יום אימון לפי התוכנית', `FREQ=WEEKLY;BYDAY=${tdays}`) : []), 'END:VCALENDAR'];
    const ok = await saveFile('myfit-reminders.ics', lines.join('\r\n'), 'text/calendar');
    sheet('תזכורות ביומן', `<p class="mt">${ok ? 'הקובץ נשמר. פותחים אותו ולוחצים "הוסף הכול" — והיומן של הטלפון יזכיר לך:' : 'לא הצלחתי לשמור קובץ כאן. אפשר ליצור את התזכורות ידנית באפליקציית "תזכורות" (חוזר כל שבוע):'}</p>
      <p class="goal">${ic('cal')}כל ${every === 14 ? 'שבועיים' : 'שבוע'} ביום ${WD[wd]} ב-08:00 — שקילה וצ'ק-אין</p><p class="goal">${ic('ruler')}כל ${mw} שבועות — מדידת היקפים</p>${tdays ? `<p class="goal">${ic('dumbbell')}בימי האימון (${(p.train_days || []).map((i) => WD[i]).join(', ')}) ב-17:00</p>` : ''}
      <p class="mt sm">האפליקציה עצמה לא יכולה לשלוח התראות לטלפון — היומן הוא זה שמזכיר. אם שינית יום או תדירות, מוסיפים קובץ חדש ומוחקים את הישן מהיומן.</p><button class="btn pri wide" data-close>הבנתי</button>`);
  },
  backup: () => {
    sheet('גיבוי', `<p class="mt">${(S.me.storage || {}).cloud ? 'הנתונים כבר שמורים בענן. קובץ גיבוי הוא עותק נוסף שלך — למשל לפני שינוי גדול.' : 'הנתונים נשמרים במכשיר. כדאי לשמור קובץ גיבוי מדי פעם — אם הנתונים יימחקו, משחזרים ממנו.'}</p>
      <button class="btn pri wide" data-a="exportAll">${ic('db')}שמירת קובץ גיבוי</button>
      <label class="btn sec wide">${ic('db')}שחזור מקובץ גיבוי<input type="file" id="impF" accept=".json,application/json" hidden></label><p class="mt">שחזור מחליף את כל הנתונים הנוכחיים בנתונים שבקובץ.</p>`, (el, close) => {
      const f = $('#impF', el);
      f.onchange = async () => {
        const file = f.files[0]; if (!file) return;
        let data; try { data = JSON.parse(await file.text()); } catch { toast('הקובץ לא תקין'); return; }
        close();
        if (!(await confirmSheet(`לשחזר מהגיבוי מ-${String(data.exported_at || '').slice(0, 10)}? הנתונים הנוכחיים יוחלפו`, 'שחזור'))) return;
        try { const r = await api('/api/fit/import', { method: 'POST', body: data }); S.me = await api('/api/fit/me'); celebrate('שוחזר', `${r.meals} ארוחות · ${r.workouts} אימונים`); render(); } catch { /* */ }
      };
    });
  },
  exportAll: async () => {
    const d = await api('/api/fit/export.json'), name = `myfit-backup-${todayISO()}.json`, text = JSON.stringify(d);
    const dl = await window.claude?.use?.('downloads').catch(() => null);
    if (dl) { try { await dl.save({ filename: name, data: text }); toast('קובץ הגיבוי נשמר'); return; } catch { /* נופלים להורדה רגילה */ } }
    download(name, text); toast('קובץ הגיבוי נשמר');
  },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const f = A[b.dataset.a]; if (f) { e.preventDefault(); f(b, b.dataset.v); }
});

// ---------------------------------------------------------------- ניתוב + מעברים
const VIEWS = { home: viewHome, food: viewFood, train: viewTrain, body: viewBody, coach: viewCoach, more: viewMore, settings: viewSettings, history: viewHistory, summary: viewSummary };
const TAB = { more: 'home', settings: 'home', history: 'home', summary: 'body' };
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
window.addEventListener('hashchange', () => { const r = location.hash.split('?')[0]; if (r !== _lastRoute) { window.scrollTo(0, 0); document.querySelectorAll('.sheet').forEach((x) => x.remove()); } _lastRoute = r; render(); });
async function boot() {
  try { S.me = await api('/api/fit/me'); } catch { return; }
  try { LIVE = (await api('/api/fit/live', { silent: true })).live || null; } catch { LIVE = null; }
  if (!$('#gK')) document.body.insertAdjacentHTML('beforeend', DEFS);
  $('#tabs').hidden = false;
  _lastRoute = location.hash.split('?')[0];
  await render();
  setTimeout(() => $('#splash').classList.add('out'), 150);
  if (live.get() && !location.hash.startsWith('#/train')) toast('יש אימון פעיל — לחצו על "אימונים" כדי להמשיך');
}
// חזרה לאפליקציה (מהרקע): מושכים את הגרסה העדכנית מהענן. אם השתנה משהו — מציירים מחדש (לא באמצע הקלדה או חלון פתוח)
async function resync() {
  if (document.visibilityState !== 'visible' || !_local || !S.me) return;
  // עבר חצות מאז שהאפליקציה נפתחה (נשארה פתוחה ברקע): עוברים ליום החדש
  let newDay = false;
  if (S.opened !== todayISO()) { if (S.day === S.opened) S.day = todayISO(); S.opened = todayISO(); newDay = true; }
  try {
    const changed = await _local.refresh();
    if (!changed && !newDay) return;
    S.me = await api('/api/fit/me');
    const busy = document.querySelector('.sheet') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (!busy) { await render(); if (changed) toast('עודכן לנתונים האחרונים'); }
  } catch { /* */ }
}
document.addEventListener('visibilitychange', resync);
setInterval(() => { if (S.opened !== todayISO()) resync(); }, 60000);
window.addEventListener('pageshow', (e) => { if (e.persisted) resync(); });
if ('serviceWorker' in navigator && !window.claude) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();
