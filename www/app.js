'use strict';
/* Versie: verhoog bij elke wijziging */
const APP_VERSION = '1.12';
const APP_DATE = '2026-12-11';
/* ============ Opslag ============ */
const KEY = 'budget-app-v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function seed() {
  const all = [1,2,3,4,5,6,7,8,9,10,11,12];
  const empty = n => ({ id: uid(), name: n, creditor: '', amount: null, day: null, approx: false, shift: 'none', months: all.slice(), note: '' });
  return {
    version: 1,
    settings: { periodStart: 24, cutoff: 20 },
    fixed: [
      { id: uid(), name: 'Huur', creditor: 'Omnia', amount: 989.48, day: 1, approx: false, shift: 'next-workday', months: all.slice(),
        note: 'Valt de 1e in het weekend (of op een bankfeestdag), dan de eerstvolgende werkdag.' },
      { id: uid(), name: 'Gemeentelijke lasten', creditor: 'Gemeente Amersfoort', amount: 37.40, day: 30, approx: true, shift: 'none',
        months: [2,3,4,5,6,7,8,9,10,11], note: 'Eind februari t/m eind november, rond de 30e.' },
      empty('Zorgverzekering'), empty('Energie'), empty('Water'), empty('Internet & tv'),
      empty('Mobiel abonnement'), empty('Verzekeringen'),
    ],
    checks: {},
    orders: [],
    returns: [],
    oneoffs: [],
  };
}
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { state = seed(); }
state.oneoffs = (state.oneoffs || []).map(o => (o.remark == null && o.note ? { ...o, remark: o.note } : o));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Opslaan mislukt'); } };
save();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ============ Hulpfuncties ============ */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n || 0);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => iso(new Date());
const ymKey = (y, m) => `${y}-${pad(m)}`;
const MONTHS = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
const fmtDate = s => { if (!s) return ''; const d = parseISO(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtDateY = s => { if (!s) return ''; const d = parseISO(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const parseAmt = v => { if (v == null || String(v).trim() === '') return null; const n = Number(String(v).replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : null; };
const amtStr = n => n == null ? '' : String(n.toFixed(2)).replace('.', ',');
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const DAYS = ['zo','ma','di','wo','do','vr','za'];

// Pasen (Gregoriaans) – voor bankfeestdagen
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
// Dagen waarop banken geen incasso's verwerken (SEPA/TARGET2): nieuwjaar, Goede Vrijdag, 2e paasdag, 1 mei, kerst
function isBankHoliday(d) {
  const y = d.getFullYear(), md = `${d.getMonth() + 1}-${d.getDate()}`;
  if (['1-1', '5-1', '12-25', '12-26'].includes(md)) return true;
  const e = easter(y), gf = new Date(y, e.getMonth(), e.getDate() - 2), em = new Date(y, e.getMonth(), e.getDate() + 1);
  return iso(d) === iso(gf) || iso(d) === iso(em);
}
const isWorkday = d => d.getDay() !== 0 && d.getDay() !== 6 && !isBankHoliday(d);

/* Budgetmaand (salarisperiode): loopt van periodStart (bv. 24) van de vorige maand t/m de dag ervoor.
   Afschrijvingen vanaf cutoff (bv. 20) tellen mee voor de volgende maand. */
const S = () => state.settings || {};
const periodStart = () => S().periodStart || 24;
const cutoffDay = () => (S().cutoff == null ? 20 : S().cutoff);
const prevYM = (y, m) => m === 1 ? [y - 1, 12] : [y, m - 1];
const nextYM = (y, m) => m === 12 ? [y + 1, 1] : [y, m + 1];
// In welke kalendermaand valt de afschrijving van deze vaste last voor budgetmaand (y,m)?
function debitYM(fc, y, m) {
  const co = cutoffDay();
  return co > 1 && fc.day && fc.day >= co ? prevYM(y, m) : [y, m];
}
function periodRange(y, m) {
  const sd = periodStart();
  if (sd <= 1) return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m - 1, lastDay(y, m)))];
  const [py, pm] = prevYM(y, m);
  return [iso(new Date(py, pm - 1, Math.min(sd, lastDay(py, pm)))), iso(new Date(y, m - 1, Math.min(sd - 1, lastDay(y, m))))];
}
function budgetMonthOf(date) {
  const sd = periodStart(), y = date.getFullYear(), m = date.getMonth() + 1;
  return sd > 1 && date.getDate() >= sd ? nextYM(y, m) : [y, m];
}
function expectedDate(fc, y, m) {
  if (!fc.day) return null;
  const [dy, dm] = debitYM(fc, y, m);
  const d = new Date(dy, dm - 1, Math.min(fc.day, lastDay(dy, dm)));
  if (fc.shift === 'next-workday') while (!isWorkday(d)) d.setDate(d.getDate() + 1);
  return iso(d);
}
// fc.months = kalendermaanden waarin de afschrijving plaatsvindt
const activeIn = (fc, y, m) => (fc.months || []).includes(debitYM(fc, y, m)[1]);

/* ============ UI-basis ============ */
let tab = 'fixed';
let now = new Date();
let [viewY, viewM] = budgetMonthOf(now);
let orderFilter = 'open', returnFilter = 'open', fixedMode = 'month';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1800); }
function openSheet(html, onMount) { $('#sheet-body').innerHTML = html; $('#sheet').classList.add('on'); $('#scrim').classList.add('on'); $('#sheet').scrollTop = 0; onMount && onMount($('#sheet-body')); }
function closeSheet() { $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); }
$('#scrim').onclick = closeSheet;

document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); window.scrollTo(0, 0); });

const GRIP = '<div class="grip" aria-label="Verslepen"><svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></div>';
const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/* ============ Vaste lasten ============ */
function monthRows(y, m) {
  const checks = state.checks[ymKey(y, m)] || {};
  return state.fixed.filter(fc => activeIn(fc, y, m)).map(fc => {
    const c = checks[fc.id];
    const exp = expectedDate(fc, y, m);
    const amount = c && c.amount != null ? c.amount : fc.amount;
    return { fc, c, exp, amount, paid: !!c, late: !c && exp && exp < today() };
  }).sort((a, b) => (a.exp || '9999') .localeCompare(b.exp || '9999') || a.fc.name.localeCompare(b.fc.name));
}

const isYearly = fc => (fc.months || []).length === 1;
const freqLabel = fc => isYearly(fc) ? 'Jaarlijks' : 'Maandelijks';
function monthsLabel(ms) {
  const m = (ms || []).slice().sort((a, b) => a - b);
  if (m.length === 12) return 'elke maand';
  if (m.length === 1) return `jaarlijks in ${MONTHS[m[0] - 1]}`;
  if (!m.length) return 'geen maanden gekozen';
  const contiguous = m.every((v, i) => i === 0 || v === m[i - 1] + 1);
  if (contiguous && m.length > 2) return `${MONTHS[m[0] - 1]} t/m ${MONTHS[m[m.length - 1] - 1]}`;
  return m.map(x => MONTHS[x - 1]).join(', ');
}
function scheduleLabel(fc) {
  const parts = [monthsLabel(fc.months)];
  if (fc.day) parts.push(`${fc.approx ? 'rond de' : 'op de'} ${fc.day}e`);
  else parts.push('wisselende datum');
  if (fc.shift === 'next-workday') parts.push('weekend → werkdag');
  return parts.join(' · ');
}
const segHTML = () => `<div class="seg"><button data-mode="month" class="${fixedMode === 'month' ? 'on' : ''}">Per maand</button><button data-mode="all" class="${fixedMode === 'all' ? 'on' : ''}">Alle vaste lasten</button></div>`;
function bindSeg() { $('#v-fixed').querySelectorAll('.seg button').forEach(b => b.onclick = () => { fixedMode = b.dataset.mode; render(); }); }

function renderFixed() { fixedMode === 'all' ? renderFixedAll() : renderFixedMonth(); }

function renderFixedAll() {
  const list = state.fixed.slice().sort((a, b) => (a.day || 99) - (b.day || 99) || a.name.localeCompare(b.name));
  const yearTotal = list.reduce((s, f) => s + (f.amount || 0) * (f.months || []).length, 0);
  const every = list.filter(f => (f.months || []).length === 12).reduce((s, f) => s + (f.amount || 0), 0);
  const missing = list.filter(f => f.amount == null).length;
  $('#v-fixed').innerHTML = `${segHTML()}
    <div class="section-h">${list.length} vaste lasten</div>
    ${list.length ? `<div class="list">${list.map(f => `<div class="item ${f.amount == null ? 'empty' : ''}" data-id="${f.id}">
      <div class="main"><div class="t">${esc(f.name) || 'Naamloos'}</div><div class="s">${f.creditor ? esc(f.creditor) + ' · ' : ''}${scheduleLabel(f)}</div></div>
      <div class="amt num">${f.amount == null ? '<span class="pill">invullen</span>' : eur(f.amount)}${(f.months || []).length < 12 && f.amount != null ? `<small>${eur(f.amount * f.months.length)} p/j</small>` : ''}</div></div>`).join('')}</div>`
      : '<div class="emptystate">Nog geen vaste lasten.</div>'}
    <div class="addrow"><button class="addbtn2" id="addFixed">＋ Maandelijks</button><button class="addbtn2" id="addYearly">＋ Jaarlijks</button></div>
    <div class="summary" style="margin-top:18px">
      <div class="k">Gemiddeld per maand</div><div class="big num">${eur(yearTotal / 12)}</div>
      <div class="trio" style="grid-template-columns:1fr 1fr;margin-top:12px"><div>Per jaar<b class="num">${eur(yearTotal)}</b></div><div>Elke maand vast<b class="num">${eur(every)}</b></div></div>
      ${missing ? `<div class="k" style="margin-top:10px;color:var(--warn)">${missing} ${missing === 1 ? 'vaste last heeft' : 'vaste lasten hebben'} nog geen bedrag</div>` : ''}
    </div>
`;
  bindSeg();
  $('#addFixed').onclick = () => editFixed(null, 'monthly');
  $('#addYearly').onclick = () => editFixed(null, 'yearly');
  $('#v-fixed').querySelectorAll('.item').forEach(el => el.onclick = () => editFixed(el.dataset.id));
}

function renderFixedMonth() {
  const rows = monthRows(viewY, viewM);
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const paid = rows.filter(r => r.paid).reduce((s, r) => s + (r.amount || 0), 0);
  const open = rows.filter(r => !r.paid), done = rows.filter(r => r.paid);
  const missing = rows.filter(r => r.amount == null).length;
  const [cy, cmo] = budgetMonthOf(now); const isCur = viewY === cy && viewM === cmo;
  const [pFrom, pTo] = periodRange(viewY, viewM);
  const isPast = ymKey(viewY, viewM) < ymKey(cy, cmo);
  const label = new Date(viewY, viewM - 1, 1).toLocaleDateString('nl-NL', { month: 'long' }).toUpperCase() + (isPast ? ' ' + viewY : '');
  const k = ymKey(viewY, viewM);
  const once = state.oneoffs.filter(o => o.month === k).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const onceTotal = once.reduce((s, o) => s + (o.amount || 0), 0);
  const oncePaid = once.filter(o => o.paid).reduce((s, o) => s + (o.amount || 0), 0);
  const all = total + onceTotal, allPaid = paid + oncePaid;
  const pct = all ? Math.round(allPaid / all * 100) : 0;
  const onceItem = o => `<div class="item ${o.paid ? 'paid' : ''}" data-once="${o.id}" data-key="o:${o.id}">
      <button class="check ${o.paid ? 'on' : ''}" data-oncecheck="${o.id}" aria-label="Betaald">${CHECK_SVG}</button>
      <div class="main"><div class="t">${esc(o.name) || 'Naamloos'}</div><div class="s">${o.remark ? esc(o.remark) + ' · ' : ''}Eenmalige uitgave</div></div>
      <div class="amt num">${eur(o.amount)}</div>${GRIP}</div>`;

  const item = r => {
    const fc = r.fc;
    let sub = [];
    if (fc.creditor) sub.push(esc(fc.creditor));
    sub.push(freqLabel(fc));
    const lateP = r.late ? '<span class="pill orange">datum voorbij</span>' : '';
    const amt = r.amount == null ? '<span class="pill">invullen</span>' : eur(r.amount);
    return `<div class="item ${r.paid ? 'paid' : ''} ${r.amount == null ? 'empty' : ''}" data-id="${fc.id}" data-key="f:${fc.id}">
      <button class="check ${r.paid ? 'on' : ''} ${r.late ? 'late' : ''}" data-check="${fc.id}" aria-label="Afvinken">${CHECK_SVG}</button>
      <div class="main"><div class="t">${esc(fc.name) || 'Naamloos'}</div><div class="s">${lateP}${sub.join(' · ')}</div></div>
      <div class="amt num">${amt}</div>${GRIP}</div>`;
  };

  $('#v-fixed').innerHTML = `${segHTML()}
    <div class="monthbar">
      <button class="iconbtn" id="prevM" aria-label="Vorige maand">‹</button>
      <div style="text-align:center"><div class="lbl">${label}</div><div class="k">${fmtDate(pFrom)} t/m ${fmtDate(pTo)}</div>${isCur ? '' : '<button class="todaybtn" id="curM">Naar deze maand</button>'}</div>
      <button class="iconbtn" id="nextM" aria-label="Volgende maand">›</button>
    </div>
    ${(() => {
      // Volgorde: eigen volgorde (sort) als die er is, anders eenmalig bovenaan en vaste lasten op datum
      const entries = paidFlag => [
        ...once.filter(o => !!o.paid === paidFlag).map((o, i) => ({ s: o.sort != null ? o.sort : -1000 + i, html: onceItem(o), amt: o.amount || 0 })),
        ...rows.filter(r => r.paid === paidFlag).map((r, i) => ({ s: r.fc.sort != null ? r.fc.sort : 1000 + i, html: item(r), amt: r.amount || 0 })),
      ].sort((a, b) => a.s - b.s);
      const op = entries(false), dn = entries(true);
      const openSum = op.reduce((s, e) => s + e.amt, 0);
      return (op.length ? `<div class="section-h big">Nog te betalen</div><div class="list" data-sortable="open">${op.map(e => e.html).join('')}</div>
          <div class="opentotal"><span>Totaal nog te betalen</span><b class="num">${eur(openSum)}</b></div>` : '')
        + (!rows.length && !once.length ? '<div class="emptystate">Geen uitgaven in deze maand.</div>' : '')
        + `<div class="addrow three"><button class="addbtn2" id="addOnce">＋ Eenmalig</button><button class="addbtn2" id="addFixed">＋ Maandelijks</button><button class="addbtn2" id="addYearly">＋ Jaarlijks</button></div>`
        + (dn.length ? `<div class="section-h big">Betaald</div><div class="list" data-sortable="done">${dn.map(e => e.html).join('')}</div>` : ''); })()}
    <div class="summary" style="margin-top:18px">
      <div class="row"><div><div class="k">Totaal uitgaven deze maand</div><div class="big num">${eur(all)}</div></div>
      <div style="text-align:right"><div class="k">${done.length + once.filter(o => o.paid).length} van ${rows.length + once.length} betaald</div><div class="num" style="font-weight:600">${pct}%</div></div></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="trio" style="grid-template-columns:1fr 1fr"><div>Vaste lasten<b class="num">${eur(total)}</b></div><div>Eenmalig<b class="num">${eur(onceTotal)}</b></div></div>
      <div class="trio" style="grid-template-columns:1fr 1fr;margin-top:8px"><div>Betaald<b class="num">${eur(allPaid)}</b></div><div>Nog te betalen<b class="num">${eur(all - allPaid)}</b></div></div>
      ${missing ? `<div class="k" style="margin-top:10px;color:var(--warn)">${missing} ${missing === 1 ? 'regel heeft' : 'regels hebben'} nog geen bedrag en ${missing === 1 ? 'telt' : 'tellen'} niet mee</div>` : ''}
    </div>
`;

  bindSeg();
  $('#addOnce').onclick = () => editOnce(null);
  $('#v-fixed').querySelectorAll('[data-oncecheck]').forEach(b => b.onclick = e => { e.stopPropagation();
    const o = state.oneoffs.find(x => x.id === b.dataset.oncecheck); o.paid = !o.paid; save(); render(); toast(o.paid ? `${o.name} betaald` : 'Weer op open gezet'); });
  $('#v-fixed').querySelectorAll('[data-once]').forEach(el => el.onclick = () => editOnce(el.dataset.once));
  $('#prevM').onclick = () => { viewM--; if (viewM < 1) { viewM = 12; viewY--; } render(); };
  $('#nextM').onclick = () => { viewM++; if (viewM > 12) { viewM = 1; viewY++; } render(); };
  const cm = $('#curM'); if (cm) cm.onclick = () => { [viewY, viewM] = budgetMonthOf(now); render(); };
  $('#addFixed').onclick = () => editFixed(null, 'monthly');
  $('#addYearly').onclick = () => editFixed(null, 'yearly');
  $('#v-fixed').querySelectorAll('[data-sortable]').forEach(l => makeSortable(l, keys => {
    keys.forEach((key, i) => { const [t, id] = key.split(':'); const obj = t === 'o' ? state.oneoffs.find(x => x.id === id) : state.fixed.find(x => x.id === id); if (obj) obj.sort = i; });
    save(); render();
  }));
  $('#v-fixed').querySelectorAll('[data-check]').forEach(b => b.onclick = e => { e.stopPropagation(); quickToggle(b.dataset.check); });
  $('#v-fixed').querySelectorAll('.item[data-id]').forEach(el => el.onclick = () => monthSheet(el.dataset.id));
}

/* Slepen om de volgorde te bepalen (via het greepje rechts) */
function makeSortable(listEl, onDone) {
  listEl.querySelectorAll('.grip').forEach(g => {
    g.addEventListener('click', e => e.stopPropagation());
    g.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    g.addEventListener('mousedown', e => e.preventDefault());
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const item = g.closest('.item');
      const items = [...listEl.querySelectorAll(':scope > .item')];
      const from = items.indexOf(item);
      const tops = items.map(el => el.getBoundingClientRect().top + window.scrollY);
      const hs = items.map(el => el.offsetHeight);
      const h = hs[from];
      const startY = e.clientY + window.scrollY;
      let lastY = e.clientY, to = from, raf = 0, running = true;
      try { g.setPointerCapture(e.pointerId); } catch {}
      item.classList.add('dragging'); listEl.classList.add('sorting'); document.body.classList.add('nosel');
      const update = () => {
        const dy = lastY + window.scrollY - startY;
        item.style.transform = `translateY(${dy}px)`;
        const center = tops[from] + h / 2 + dy;
        to = 0; items.forEach((el, i) => { if (i !== from && center > tops[i] + hs[i] / 2) to++; });
        items.forEach((el, i) => {
          if (i === from) return;
          let sh = 0; if (from < to && i > from && i <= to) sh = -h; if (from > to && i >= to && i < from) sh = h;
          el.style.transform = sh ? `translateY(${sh}px)` : '';
        });
      };
      const tick = () => {
        if (!running) return;
        const edge = 80, bottomBar = 90;
        if (lastY < edge) window.scrollBy(0, -10); else if (lastY > window.innerHeight - bottomBar - edge / 2) window.scrollBy(0, 10);
        update(); raf = requestAnimationFrame(tick);
      };
      const move = ev => { lastY = ev.clientY; };
      const end = () => {
        running = false; cancelAnimationFrame(raf);
        g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
        items.forEach(el => el.style.transform = ''); item.classList.remove('dragging'); listEl.classList.remove('sorting'); document.body.classList.remove('nosel');
        const keys = items.map(el => el.dataset.key);
        const [k] = keys.splice(from, 1); keys.splice(to, 0, k);
        if (to !== from) onDone(keys);
      };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
      raf = requestAnimationFrame(tick);
    });
  });
}

function defaultPaidDate(fc) {
  const exp = expectedDate(fc, viewY, viewM);
  const t = today(), [from, to] = periodRange(viewY, viewM);
  if (t >= from && t <= to) return exp && exp <= t ? exp : t;
  return exp || from;
}
function quickToggle(id) {
  const k = ymKey(viewY, viewM);
  const fc = state.fixed.find(f => f.id === id);
  state.checks[k] = state.checks[k] || {};
  if (state.checks[k][id]) { delete state.checks[k][id]; toast('Weer op open gezet'); }
  else {
    if (fc.amount == null) { monthSheet(id); return; }
    state.checks[k][id] = { date: defaultPaidDate(fc), amount: null };
    toast(`${fc.name} afgestreept`);
  }
  save(); render();
}

function monthSheet(id) {
  const fc = state.fixed.find(f => f.id === id);
  const k = ymKey(viewY, viewM);
  const c = (state.checks[k] || {})[id];
  const exp = expectedDate(fc, viewY, viewM);
  const label = new Date(viewY, viewM - 1, 1).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' });
  openSheet(`
    <h2>${esc(fc.name) || 'Vaste last'}</h2>
    <p class="hint">${esc(fc.creditor)}${fc.creditor ? ' · ' : ''}${label}${exp ? ` · verwacht ${fc.approx ? 'rond ' : ''}${fmtDate(exp)}` : ''}</p>
    <label class="toggle">Afgeschreven <input type="checkbox" id="m-paid" ${c ? 'checked' : ''}></label>
    <div class="two">
      <div class="field"><label>Datum afschrijving</label><input type="date" id="m-date" value="${c ? c.date : defaultPaidDate(fc)}"></div>
      <div class="field"><label>Bedrag deze maand</label><input inputmode="decimal" id="m-amt" placeholder="${fc.amount != null ? amtStr(fc.amount) : '0,00'}" value="${c && c.amount != null ? amtStr(c.amount) : ''}"></div>
    </div>
    <p class="hint">Laat het bedrag leeg als het gelijk is aan het vaste bedrag${fc.amount != null ? ` (${eur(fc.amount)})` : ''}.</p>
    <div class="actions"><button class="btn ghost" id="m-edit">Vaste last bewerken</button><button class="btn primary" id="m-save">Opslaan</button></div>`,
    root => {
      root.querySelector('#m-amt').oninput = () => { root.querySelector('#m-paid').checked = true; };
      root.querySelector('#m-save').onclick = () => {
        state.checks[k] = state.checks[k] || {};
        if (root.querySelector('#m-paid').checked) {
          const amt = parseAmt(root.querySelector('#m-amt').value);
          if (amt == null && fc.amount == null) { toast('Vul een bedrag in'); return; }
          state.checks[k][id] = { date: root.querySelector('#m-date').value || defaultPaidDate(fc), amount: amt };
        } else delete state.checks[k][id];
        save(); closeSheet(); render();
      };
      root.querySelector('#m-edit').onclick = () => editFixed(id);
    });
}

function editOnce(id) {
  const isNew = !id;
  const [py, pm] = [viewY, viewM];
  const [from, to] = periodRange(py, pm);
  const t = today();
  const o = isNew ? { id: uid(), name: '', amount: null, date: t >= from && t <= to ? t : from, month: ymKey(py, pm), paid: false, remark: '' }
    : { ...state.oneoffs.find(x => x.id === id) };
  const monthOpts = () => {
    const [oy, om] = o.month.split('-').map(Number); let opts = [];
    let [y, m] = prevYM(...prevYM(oy, om));
    for (let i = 0; i < 6; i++) { const key = ymKey(y, m); opts.push(`<option value="${key}" ${key === o.month ? 'selected' : ''}>${new Date(y, m - 1, 1).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })}</option>`); [y, m] = nextYM(y, m); }
    return opts.join('');
  };
  openSheet(`
    <h2>${isNew ? 'Eenmalige uitgave' : 'Eenmalige uitgave bewerken'}</h2>
    <p class="hint">Bijvoorbeeld een verjaardagscadeau of etentje. Telt alleen mee in de gekozen maand.</p>
    <div class="field"><label>Omschrijving</label><input id="e-name" value="${esc(o.name)}" placeholder="bijv. Cadeau verjaardag"></div>
    <div class="field"><label>Opmerking</label><input id="e-remark" value="${esc(o.remark)}" placeholder="bijv. Lisa"></div>
    <div class="two"><div class="field"><label>Bedrag (€)</label><input inputmode="decimal" id="e-amt" value="${amtStr(o.amount)}" placeholder="0,00"></div>
      <div class="field" id="e-date-w" ${o.date ? '' : 'style="display:none"'}><label>Datum</label><input type="date" id="e-date" value="${o.date || ''}"></div></div>
    <label class="toggle">Datum onbekend <input type="checkbox" id="e-nodate" ${o.date ? '' : 'checked'}></label>
    <div class="field"><label>Telt mee voor maand</label><select id="e-month">${monthOpts()}</select></div>
    <label class="toggle">Al betaald <input type="checkbox" id="e-paid" ${o.paid ? 'checked' : ''}></label>
    <div class="actions">${isNew ? '' : '<button class="btn danger" id="e-del">Verwijderen</button>'}
      <button class="btn ghost" id="e-cancel">Annuleren</button><button class="btn primary" id="e-save">Opslaan</button></div>`,
    root => {
      const dateEl = root.querySelector('#e-date'), monthEl = root.querySelector('#e-month');
      dateEl.onchange = () => { if (!dateEl.value) return; const [y, m] = budgetMonthOf(parseISO(dateEl.value)); o.month = ymKey(y, m); monthEl.innerHTML = monthOpts(); };
      const nodate = root.querySelector('#e-nodate');
      nodate.onchange = () => { root.querySelector('#e-date-w').style.display = nodate.checked ? 'none' : ''; if (!nodate.checked && !dateEl.value) dateEl.value = today(); };
      root.querySelector('#e-cancel').onclick = closeSheet;
      root.querySelector('#e-save').onclick = () => {
        o.name = root.querySelector('#e-name').value.trim(); if (!o.name) { toast('Vul een omschrijving in'); return; }
        o.amount = parseAmt(root.querySelector('#e-amt').value); if (o.amount == null) { toast('Vul een bedrag in'); return; }
        o.date = nodate.checked ? '' : dateEl.value; o.month = monthEl.value; o.paid = root.querySelector('#e-paid').checked; o.remark = root.querySelector('#e-remark').value.trim();
        if (isNew) state.oneoffs.push(o); else state.oneoffs[state.oneoffs.findIndex(x => x.id === o.id)] = o;
        save(); closeSheet(); render(); toast('Opgeslagen');
      };
      const del = root.querySelector('#e-del');
      if (del) del.onclick = () => { if (del.dataset.sure) { state.oneoffs = state.oneoffs.filter(x => x.id !== o.id); save(); closeSheet(); render(); toast('Verwijderd'); } else { del.dataset.sure = 1; del.textContent = 'Zeker weten?'; } };
    });
}

function editFixed(id, freq) {
  const isNew = !id;
  const fc = isNew ? { id: uid(), name: '', creditor: '', amount: null, day: null, approx: false, shift: 'none', months: freq === 'yearly' ? [viewM] : [1,2,3,4,5,6,7,8,9,10,11,12], note: '' }
    : JSON.parse(JSON.stringify(state.fixed.find(f => f.id === id)));
  let yearly = isNew ? freq === 'yearly' : isYearly(fc);
  openSheet(`
    <h2 id="f-title">${isNew ? (yearly ? 'Nieuwe jaarlijkse uitgave' : 'Nieuwe maandelijkse last') : 'Vaste last bewerken'}</h2>
    <div class="seg" id="f-freq"><button type="button" data-f="monthly" class="${yearly ? '' : 'on'}">Maandelijks</button><button type="button" data-f="yearly" class="${yearly ? 'on' : ''}">Jaarlijks</button></div>
    <div class="field"><label>Omschrijving</label><input id="f-name" value="${esc(fc.name)}" placeholder="bijv. Zorgverzekering"></div>
    <div class="field"><label>Afschrijver / bedrijf</label><input id="f-cred" value="${esc(fc.creditor)}" placeholder="bijv. Zilveren Kruis"></div>
    <div class="two">
      <div class="field"><label>Bedrag (€)</label><input inputmode="decimal" id="f-amt" value="${amtStr(fc.amount)}" placeholder="0,00"></div>
      <div class="field"><label>Dag van afschrijving</label><select id="f-day"><option value="">Wisselend</option>
        ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${fc.day === i + 1 ? 'selected' : ''}>${i + 1}e</option>`).join('')}</select></div>
    </div>
    <p class="hint">Kies je bijv. de 30e, dan wordt het in februari de laatste dag van de maand.</p>
    <label class="toggle">Weekend of feestdag → volgende werkdag <input type="checkbox" id="f-shift" ${fc.shift === 'next-workday' ? 'checked' : ''}></label>
    <label class="toggle">Datum is bij benadering ("rond de…") <input type="checkbox" id="f-approx" ${fc.approx ? 'checked' : ''}></label>
    <div class="field" id="f-year-w" ${yearly ? '' : 'style="display:none"'}><label>In welke maand wordt er afgeschreven?</label><select id="f-year">
      ${MONTHS.map((n, i) => `<option value="${i + 1}" ${(fc.months[0] || viewM) === i + 1 ? 'selected' : ''}>${new Date(2000, i, 1).toLocaleDateString('nl-NL', { month: 'long' })}</option>`).join('')}</select></div>
    <div class="field" id="f-months-w" ${yearly ? 'style="display:none"' : ''}><label>In welke maanden wordt er afgeschreven?</label><div class="months" id="f-months">
      ${MONTHS.map((n, i) => `<button type="button" data-m="${i + 1}" class="${fc.months.includes(i + 1) ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="field"><label>Notitie</label><textarea id="f-note">${esc(fc.note)}</textarea></div>
    <div class="actions">${isNew ? '' : '<button class="btn danger" id="f-del">Verwijderen</button>'}
      <button class="btn ghost" id="f-cancel">Annuleren</button><button class="btn primary" id="f-save">Opslaan</button></div>`,
    root => {
      root.querySelectorAll('#f-months button').forEach(b => b.onclick = () => b.classList.toggle('on'));
      root.querySelectorAll('#f-freq button').forEach(b => b.onclick = () => {
        yearly = b.dataset.f === 'yearly';
        root.querySelectorAll('#f-freq button').forEach(x => x.classList.toggle('on', x === b));
        root.querySelector('#f-year-w').style.display = yearly ? '' : 'none';
        root.querySelector('#f-months-w').style.display = yearly ? 'none' : '';
        if (isNew) root.querySelector('#f-title').textContent = yearly ? 'Nieuwe jaarlijkse uitgave' : 'Nieuwe maandelijkse last';
      });
      root.querySelector('#f-cancel').onclick = closeSheet;
      const del = root.querySelector('#f-del');
      if (del) del.onclick = () => {
        if (del.dataset.sure) { state.fixed = state.fixed.filter(f => f.id !== fc.id); Object.values(state.checks).forEach(c => delete c[fc.id]); save(); closeSheet(); render(); toast('Verwijderd'); }
        else { del.dataset.sure = 1; del.textContent = 'Zeker weten?'; }
      };
      root.querySelector('#f-save').onclick = () => {
        fc.name = root.querySelector('#f-name').value.trim();
        if (!fc.name) { toast('Vul een omschrijving in'); return; }
        fc.creditor = root.querySelector('#f-cred').value.trim();
        fc.amount = parseAmt(root.querySelector('#f-amt').value);
        fc.day = Number(root.querySelector('#f-day').value) || null;
        fc.shift = root.querySelector('#f-shift').checked ? 'next-workday' : 'none';
        fc.approx = root.querySelector('#f-approx').checked;
        fc.months = yearly ? [Number(root.querySelector('#f-year').value)] : [...root.querySelectorAll('#f-months button.on')].map(b => Number(b.dataset.m));
        if (!yearly && fc.months.length === 1) { toast('Kies bij maandelijks meer dan één maand, of kies Jaarlijks'); return; }
        if (!fc.months.length) { toast('Kies minstens één maand'); return; }
        fc.note = root.querySelector('#f-note').value.trim();
        if (isNew) state.fixed.push(fc); else state.fixed[state.fixed.findIndex(f => f.id === fc.id)] = fc;
        save(); closeSheet(); render(); toast('Opgeslagen');
      };
    });
}

/* ============ Track & trace ============ */
const CARRIERS = { '': 'Vervoerder…', postnl: 'PostNL', dhl: 'DHL', dpd: 'DPD', ups: 'UPS', gls: 'GLS' };
function guessCarrier(code) {
  const c = String(code || '').trim().toUpperCase();
  if (/^3S/.test(c)) return 'postnl';
  if (/^(JVGL|JJD|CD\d|00340)/.test(c)) return 'dhl';
  if (/^1Z/.test(c)) return 'ups';
  return '';
}
function trackUrl(code, carrier) {
  const c = String(code || '').trim();
  if (!c) return '';
  if (/^https?:\/\//i.test(c)) return c;
  const k = encodeURIComponent(c.replace(/\s+/g, ''));
  const pc = ((state.settings || {}).postcode || '').replace(/\s+/g, '').toUpperCase();
  switch (carrier || guessCarrier(c)) {
    case 'postnl': return pc ? `https://jouw.postnl.nl/track-and-trace/${k}-NL-${pc}` : `https://jouw.postnl.nl/track-and-trace/${k}`;
    case 'dhl': return `https://www.dhl.com/nl-nl/home/tracking/tracking-parcel.html?submit=1&tracking-id=${k}`;
    case 'dpd': return `https://tracking.dpd.de/status/nl_NL/parcel/${k}`;
    case 'ups': return `https://www.ups.com/track?loc=nl_NL&tracknum=${k}`;
    case 'gls': return `https://gls-group.com/NL/nl/volg-je-pakket?match=${k}`;
    default: return '';
  }
}
function openUrl(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
const trackFieldsHTML = (prefix, code, carrier) => `<div class="field"><label>Track & trace</label>
  <div class="trackrow"><input id="${prefix}-track" value="${esc(code)}" placeholder="code of link"><select id="${prefix}-carrier">${Object.entries(CARRIERS).map(([k, v]) => `<option value="${k}" ${k === (carrier || '') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <button type="button" class="btn ghost trackbtn" id="${prefix}-follow">📦 Volg pakket ↗</button></div>`;
function bindTrack(root, prefix) {
  const code = root.querySelector(`#${prefix}-track`), car = root.querySelector(`#${prefix}-carrier`), btn = root.querySelector(`#${prefix}-follow`);
  const sync = () => { btn.style.display = trackUrl(code.value, car.value) ? '' : 'none'; };
  code.addEventListener('input', () => { if (!car.value) { const g = guessCarrier(code.value); if (g) car.value = g; } sync(); });
  car.onchange = sync; sync();
  btn.onclick = () => { const u = trackUrl(code.value, car.value); if (u) openUrl(u); };
}
const followPill = (code, carrier) => trackUrl(code, carrier) ? `<button class="pill trackpill" data-track="${esc(trackUrl(code, carrier))}">📦 Volg ↗</button>` : '';
function bindFollowPills(el) { el.querySelectorAll('[data-track]').forEach(b => b.onclick = e => { e.stopPropagation(); openUrl(b.dataset.track); }); }

/* ============ Bestellingen ============ */
const ORDER_STATUS = { besteld: ['Besteld', 'blue'], verzonden: ['Onderweg', 'blue'], bezorgd: ['Bezorgd', 'green'], geannuleerd: ['Geannuleerd', ''] };
const PAY_STATUS = { 'te-betalen': ['Nog betalen', 'orange'], betaald: ['Betaald', 'green'], terugbetaald: ['Terugbetaald', 'green'] };
const PAY_METHODS = ['iDEAL', 'Achteraf betalen (Klarna/Riverty)', 'Creditcard', 'PayPal', 'Cadeaukaart', 'Anders'];

// Artikelregels: één artikel per regel, eventueel met prijs aan het eind ("Jas zwart 89,95")
const PRICE_RE = /\s*(?:€\s*)?(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:euro|eur|€)?\s*$/i;
function productLines(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(PRICE_RE);
    const price = m && /[.,]\d{1,2}\s*(euro|eur|€)?\s*$|€/i.test(l) ? parseAmt(m[1]) : null;
    return { line: l, name: price != null ? l.replace(PRICE_RE, '').trim() : l, price };
  });
}
const shortItems = text => productLines(text).map(p => p.name).join(', ');
const orderReturns = o => state.returns.filter(r => r.orderId === o.id && r.status !== 'afgewezen');
const returnedAmt = o => orderReturns(o).reduce((s, r) => s + (r.amount || 0), 0);
const restAmt = o => Math.max(0, Math.round(((o.amount || 0) - returnedAmt(o)) * 100) / 100);
const returnedLineSet = (o, exceptId) => new Set(orderReturns(o).filter(r => r.id !== exceptId).flatMap(r => r.lines || []));
const isAchteraf = o => String(o && o.payMethod || '').startsWith('Achteraf');
const klarnaWaiting = o => state.returns.some(r => r.orderId === o.id && r.status !== 'afgewezen' && r.refund === 'klarna-wacht');
const orderToPay = o => o.payStatus === 'te-betalen' && o.status !== 'geannuleerd' && restAmt(o) > 0;
const orderOpen = o => {
  if (o.status === 'geannuleerd') return false;
  const retsOpen = state.returns.some(r => r.orderId === o.id && retOpen(r));
  if (returnedAmt(o) > 0 && restAmt(o) === 0) return false; // volledig retour: volg je via het tabblad Retouren
  return o.status !== 'bezorgd' || orderToPay(o) || retsOpen;
};

// Volgorde: oudste besteldatum bovenaan, tenzij je zelf hebt gesleept
function orderedOrders() {
  const byDate = state.orders.slice().sort((a, b) => (a.orderDate || '').localeCompare(b.orderDate || '') || (a.shop || '').localeCompare(b.shop || ''));
  if (!state.orderSeq || !state.orderSeq.length) return byDate;
  const map = new Map(state.orders.map(o => [o.id, o]));
  const seq = state.orderSeq.filter(id => map.has(id)).map(id => map.get(id));
  byDate.filter(o => !state.orderSeq.includes(o.id)).forEach(o => {
    const i = seq.findIndex(x => (x.orderDate || '') > (o.orderDate || ''));
    if (i < 0) seq.push(o); else seq.splice(i, 0, o);
  });
  return seq;
}

function renderOrders() {
  const toPay = state.orders.filter(orderToPay);
  const toPaySum = toPay.reduce((s, o) => s + restAmt(o), 0);
  const nextDue = toPay.map(o => o.dueDate).filter(Boolean).sort()[0];
  const underway = state.orders.filter(o => ['besteld', 'verzonden'].includes(o.status)).length;
  const all = orderedOrders();
  let list = all;
  if (orderFilter === 'open') list = all.filter(orderOpen);
  if (orderFilter === 'pay') list = all.filter(orderToPay);
  const t = today();

  $('#v-orders').innerHTML = `
    <div class="chips">${[['open', 'Lopend'], ['pay', 'Nog betalen'], ['all', 'Alles']].map(([k, l]) => `<button class="chip ${orderFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="list" data-sortable="orders">${list.map(o => {
      const st = ORDER_STATUS[o.status] || ['', ''], ps = PAY_STATUS[o.payStatus] || ['', ''];
      const ret = returnedAmt(o), rest = restAmt(o);
      const full = ret > 0 && rest === 0;
      const kw = klarnaWaiting(o);
      const dueDays = o.dueDate ? Math.round((parseISO(o.dueDate) - parseISO(t)) / 864e5) : null;
      const due = kw && o.dueDate ? `<span class="pill ${dueDays <= 7 ? 'orange' : ''}">Check Klarna: betalen vóór ${fmtDate(o.dueDate)}</span>`
        : kw ? '<span class="pill orange">Wacht op verrekening Klarna</span>'
        : orderToPay(o) && o.dueDate ? `<span class="pill ${o.dueDate < t ? 'orange' : ''}">betalen vóór ${fmtDate(o.dueDate)}</span>` : '';
      const daysLeft = o.returnBy ? Math.round((parseISO(o.returnBy) - parseISO(t)) / 864e5) : null;
      const retBy = o.returnBy && !full && o.status !== 'geannuleerd' && daysLeft >= 0 ? `<span class="pill ${daysLeft <= 7 ? 'orange' : ''}">retour t/m ${fmtDate(o.returnBy)}</span>` : '';
      const items = shortItems(o.item);
      return `<div class="item" data-id="${o.id}" data-key="ord:${o.id}"><div class="main"><div class="t">${esc(o.shop)}</div>
        ${items ? `<div class="s">${esc(items)}</div>` : ''}
        <div class="s wrap"><span class="pill ${st[1]}">${st[0]}</span>${full ? '<span class="pill blue">Volledig retour</span>' : ''}${full && !kw && o.payStatus === 'te-betalen' ? '<span class="pill green">Niets meer te betalen</span>' : ''}${!full ? `<span class="pill ${ps[1]}">${ps[0]}</span>` : ''}${ret > 0 && !full ? `<span class="pill blue">Retour −${eur(ret)}</span>` : ''}${due}${retBy}${followPill(o.tracking, o.carrier)}</div>
        <div class="s">${fmtDate(o.orderDate)}</div></div>
        <div class="amt num">${eur(ret > 0 ? rest : o.amount)}${ret > 0 ? `<small>van ${eur(o.amount)}</small>` : ''}</div>${GRIP}</div>`;
    }).join('')}</div>` : `<div class="emptystate">${state.orders.length ? 'Niets in deze lijst.' : 'Nog geen bestellingen.<br>Voeg je eerste bestelling toe.'}</div>`}
    <div class="addrow one"><button class="addbtn2" id="addOrder">＋ Bestelling toevoegen</button></div>
    <div class="summary" style="margin-top:18px"><div class="row"><div><div class="k">Nog te betalen</div><div class="big num">${eur(toPaySum)}</div></div>
      <div style="text-align:right"><div class="k">Onderweg</div><div class="num" style="font-weight:600">${underway}</div></div></div>
      ${nextDue ? `<div class="k" style="margin-top:8px">Eerstvolgende betaaldatum: <b style="color:${nextDue < t ? 'var(--warn)' : 'var(--ink)'}">${fmtDateY(nextDue)}</b></div>` : ''}</div>`;
  $('#v-orders').querySelectorAll('.chip').forEach(c => c.onclick = () => { orderFilter = c.dataset.f; render(); });
  $('#v-orders').querySelectorAll('.item').forEach(el => el.onclick = () => editOrder(el.dataset.id));
  bindFollowPills($('#v-orders'));
  $('#addOrder').onclick = () => editOrder(null);
  const l = $('#v-orders [data-sortable]');
  if (l) makeSortable(l, keys => {
    const ids = keys.map(k => k.split(':')[1]);
    const global = orderedOrders().map(o => o.id);
    const pos = ids.map(id => global.indexOf(id)).sort((a, b) => a - b);
    pos.forEach((p, i) => { global[p] = ids[i]; });
    state.orderSeq = global; save(); render();
  });
}

const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${v[0]}</option>`).join('');
function autoGrow(ta) { const f = () => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, 80) + 'px'; }; ta.addEventListener('input', f); setTimeout(f, 0); }

function editOrder(id) {
  const isNew = !id;
  const o = isNew ? { id: uid(), shop: '', item: '', orderNo: '', orderDate: today(), amount: null, status: 'besteld', payStatus: 'te-betalen', payMethod: 'iDEAL', dueDate: '', paidDate: '', returnBy: '', tracking: '', note: '' }
    : { ...state.orders.find(x => x.id === id) };
  const rets = isNew ? [] : state.returns.filter(r => r.orderId === o.id);
  const ret = isNew ? 0 : returnedAmt(o);
  openSheet(`
    <h2>${isNew ? 'Nieuwe bestelling' : 'Bestelling'}</h2>
    <div class="two"><div class="field"><label>Winkel</label><input id="o-shop" value="${esc(o.shop)}" placeholder="bijv. Zalando"></div>
      <div class="field"><label>Totaalbedrag (€)</label><input inputmode="decimal" id="o-amt" value="${amtStr(o.amount)}" placeholder="0,00"></div></div>
    <div class="field"><label>Wat heb je besteld?</label><textarea id="o-item" rows="3" placeholder="Eén artikel per regel, met prijs erachter:&#10;Winterjas zwart 89,95&#10;Sjaal 19,95">${esc(o.item)}</textarea></div>
    <p class="hint">Zet elk artikel op een eigen regel, met de prijs erachter. Dan kun je bij een retour de artikelen aanvinken en rekent de app het bedrag uit.</p>
    ${!isNew ? `<div class="retbox">
      <div class="rb-row"><span>Totaal bestelling</span><b class="num">${eur(o.amount)}</b></div>
      ${rets.map(r => `<div class="rb-row rb-ret" data-ret="${r.id}"><span>↩︎ ${esc(shortItems(r.item) || 'Retour')} <span class="pill ${(RET_STATUS[r.status] || ['', ''])[1]}">${(RET_STATUS[r.status] || [''])[0]}</span></span><b class="num">${r.status === 'afgewezen' ? '' : '−'}${eur(r.amount)}</b></div>`).join('')}
      ${ret > 0 ? `<div class="rb-row rb-total"><span>Restant (wat je houdt)</span><b class="num">${eur(restAmt(o))}</b></div>` : ''}
      <button class="btn ghost" style="width:100%;margin-top:10px" id="o-ret">↩︎ Retour aanmelden</button>
    </div>` : ''}
    <div class="two"><div class="field"><label>Besteldatum</label><input type="date" id="o-date" value="${o.orderDate}"></div>
      <div class="field"><label>Bestelnummer</label><input id="o-no" value="${esc(o.orderNo)}"></div></div>
    <div class="field"><label>Status bestelling</label><select id="o-status">${opt(ORDER_STATUS, o.status)}</select></div>
    <div class="two"><div class="field"><label>Betaling</label><select id="o-pay">${opt(PAY_STATUS, o.payStatus)}</select></div>
      <div class="field"><label>Betaalwijze</label><select id="o-method">${PAY_METHODS.map(m => `<option ${m === o.payMethod ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
    <div class="two"><div class="field" id="o-due-w"><label>Betalen vóór</label><input type="date" id="o-due" value="${o.dueDate}"></div>
      <div class="field" id="o-paid-w"><label>Betaald op</label><input type="date" id="o-paid" value="${o.paidDate}"></div></div>
    <div class="field"><label>Retourneren kan t/m</label><input type="date" id="o-retby" value="${o.returnBy || ''}"></div>
    ${trackFieldsHTML('o', o.tracking, o.carrier)}
    <div class="field"><label>Notitie</label><textarea id="o-note">${esc(o.note)}</textarea></div>
    <div class="actions">${isNew ? '' : '<button class="btn danger" id="o-del">Verwijderen</button>'}
      <button class="btn ghost" id="o-cancel">Annuleren</button><button class="btn primary" id="o-save">Opslaan</button></div>`,
    root => {
      const itemEl = root.querySelector('#o-item'), amtEl = root.querySelector('#o-amt');
      autoGrow(itemEl);
      // Totaal automatisch invullen uit de prijzen, zolang je het niet zelf hebt aangepast
      let autoAmt = !amtEl.value;
      amtEl.addEventListener('input', () => { autoAmt = !amtEl.value; });
      itemEl.addEventListener('input', () => {
        if (!autoAmt) return;
        const ps = productLines(itemEl.value).map(p => p.price).filter(p => p != null);
        amtEl.value = ps.length ? amtStr(ps.reduce((s, p) => s + p, 0)) : '';
      });
      const sync = () => { const p = root.querySelector('#o-pay').value; root.querySelector('#o-due-w').style.opacity = p === 'te-betalen' ? 1 : .45; };
      root.querySelector('#o-pay').onchange = () => { if (root.querySelector('#o-pay').value === 'betaald' && !root.querySelector('#o-paid').value) root.querySelector('#o-paid').value = today(); sync(); };
      root.querySelector('#o-method').onchange = () => { if (root.querySelector('#o-method').value.startsWith('Achteraf')) { root.querySelector('#o-pay').value = 'te-betalen'; if (!root.querySelector('#o-due').value) { const d = parseISO(root.querySelector('#o-date').value || today()); d.setDate(d.getDate() + 30); root.querySelector('#o-due').value = iso(d); } sync(); } };
      sync(); bindTrack(root, 'o');
      const read = () => {
        o.shop = root.querySelector('#o-shop').value.trim(); o.item = itemEl.value.replace(/\s+$/, '');
        o.amount = parseAmt(amtEl.value); o.orderDate = root.querySelector('#o-date').value;
        o.orderNo = root.querySelector('#o-no').value.trim(); o.status = root.querySelector('#o-status').value;
        o.payStatus = root.querySelector('#o-pay').value; o.payMethod = root.querySelector('#o-method').value;
        o.dueDate = root.querySelector('#o-due').value; o.paidDate = root.querySelector('#o-paid').value;
        o.returnBy = root.querySelector('#o-retby').value;
        o.tracking = root.querySelector('#o-track').value.trim(); o.carrier = root.querySelector('#o-carrier').value; o.note = root.querySelector('#o-note').value.trim();
      };
      const store = () => { read(); if (!o.shop) { toast('Vul een winkel in'); return false; }
        if (isNew) state.orders.push(o); else state.orders[state.orders.findIndex(x => x.id === o.id)] = o; save(); return true; };
      root.querySelector('#o-cancel').onclick = closeSheet;
      root.querySelector('#o-save').onclick = () => { if (store()) { closeSheet(); render(); toast('Opgeslagen'); } };
      const retBtn = root.querySelector('#o-ret'); if (retBtn) retBtn.onclick = () => { if (store()) editReturn(null, o); };
      root.querySelectorAll('[data-ret]').forEach(el => el.onclick = () => { if (store()) editReturn(el.dataset.ret); });
      const del = root.querySelector('#o-del');
      if (del) del.onclick = () => { if (del.dataset.sure) { state.orders = state.orders.filter(x => x.id !== o.id); state.returns.forEach(r => { if (r.orderId === o.id) r.orderId = ''; }); save(); closeSheet(); render(); toast('Verwijderd'); } else { del.dataset.sure = 1; del.textContent = 'Zeker weten?'; } };
    });
}

/* ============ Retouren ============ */
const RET_STATUS = { aangemeld: ['Aangemeld', 'blue'], verzonden: ['Teruggestuurd', 'blue'], ontvangen: ['Ontvangen door winkel', 'blue'], afgerond: ['Afgerond', 'green'], afgewezen: ['Afgewezen', ''] };
const REFUND = { wachten: ['Geld nog niet terug', 'orange'], deels: ['Deels terug', 'orange'], ontvangen: ['Geld terug', 'green'],
  'klarna-wacht': ['Wacht op verrekening (Klarna)', 'orange'], 'klarna-ok': ['Verrekend in Klarna', 'green'], nvt: ['Niet van toepassing', ''] };
const WAITING = ['wachten', 'deels', 'klarna-wacht'];
const retOpen = r => r.status !== 'afgewezen' && (r.status !== 'afgerond' || WAITING.includes(r.refund));

function renderReturns() {
  const waiting = state.returns.filter(r => WAITING.includes(r.refund) && r.status !== 'afgewezen');
  const owed = waiting.filter(r => r.refund !== 'klarna-wacht').reduce((s, r) => s + Math.max(0, (r.amount || 0) - (r.refundAmount || 0)), 0);
  const klarnaSum = waiting.filter(r => r.refund === 'klarna-wacht').reduce((s, r) => s + (r.amount || 0), 0);
  let list = state.returns.slice();
  if (returnFilter === 'open') list = list.filter(retOpen);
  if (returnFilter === 'money') list = waiting.slice();
  list.sort((a, b) => (a.returnDate || '').localeCompare(b.returnDate || ''));
  const daysSince = s => s ? Math.floor((new Date() - parseISO(s)) / 864e5) : null;

  $('#v-returns').innerHTML = `
    <div class="chips">${[['open', 'Lopend'], ['money', 'Wacht op geld / Klarna'], ['all', 'Alles']].map(([k, l]) => `<button class="chip ${returnFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="list">${list.map(r => {
      const st = RET_STATUS[r.status] || ['', ''], rf = REFUND[r.refund] || ['', ''];
      const ds = daysSince(r.returnDate);
      const wait = WAITING.includes(r.refund) && ds != null && ds >= 0 ? ` · ${ds === 0 ? 'vandaag' : ds + (ds === 1 ? ' dag' : ' dagen') + ' geleden'}` : '';
      const back = r.refund === 'ontvangen' && r.refundDate ? ` · terug op ${fmtDate(r.refundDate)}` : r.refund === 'klarna-ok' && r.refundDate ? ` · verrekend op ${fmtDate(r.refundDate)}` : '';
      const ord = r.orderId && state.orders.find(o => o.id === r.orderId);
      const items = shortItems(r.item);
      const kDays = ord && ord.dueDate ? Math.round((parseISO(ord.dueDate) - parseISO(today())) / 864e5) : null;
      const kPill = r.refund === 'klarna-wacht' && r.status !== 'afgewezen' && ord && ord.dueDate ? `<span class="pill ${kDays <= 7 ? 'orange' : ''}">Check Klarna: betalen vóór ${fmtDate(ord.dueDate)}</span>` : '';
      return `<div class="item" data-id="${r.id}"><div class="main"><div class="t">${esc(r.shop)}</div>
        ${items ? `<div class="s">${esc(items)}</div>` : ''}
        <div class="s wrap"><span class="pill ${st[1]}">${st[0]}</span><span class="pill ${rf[1]}">${rf[0]}</span>${kPill}${followPill(r.tracking, r.carrier)}</div>
        <div class="s">${fmtDate(r.returnDate)}${wait}${back}${ord ? ` · bestelling ${fmtDate(ord.orderDate)}` : ''}</div></div>
        <div class="amt num">${eur(r.amount)}${r.refund === 'deels' ? `<small>${eur(r.refundAmount)} terug</small>` : ''}</div></div>`;
    }).join('')}</div>` : `<div class="emptystate">${state.returns.length ? 'Niets in deze lijst.' : 'Nog geen retouren.<br>Tip: open een bestelling en tik op "Retour aanmelden".'}</div>`}
    <div class="addrow one"><button class="addbtn2" id="addRet">＋ Retour toevoegen</button></div>
    <div class="summary" style="margin-top:18px"><div class="row"><div><div class="k">Nog terug te krijgen</div><div class="big num">${eur(owed)}</div></div>
      <div style="text-align:right"><div class="k">Lopende retouren</div><div class="num" style="font-weight:600">${state.returns.filter(retOpen).length}</div></div></div>
      ${klarnaSum ? `<div class="k" style="margin-top:10px">Nog te verrekenen in Klarna: <b style="color:var(--ink)" class="num">${eur(klarnaSum)}</b></div>` : ''}</div>`;
  $('#v-returns').querySelectorAll('.chip').forEach(c => c.onclick = () => { returnFilter = c.dataset.f; render(); });
  $('#v-returns').querySelectorAll('.item').forEach(el => el.onclick = () => editReturn(el.dataset.id));
  bindFollowPills($('#v-returns'));
  $('#addRet').onclick = () => editReturn(null);
}

function editReturn(id, fromOrder) {
  const isNew = !id;
  const r = isNew ? { id: uid(), orderId: fromOrder ? fromOrder.id : '', shop: fromOrder ? fromOrder.shop : '', item: '', lines: [],
    amount: null, returnDate: today(), status: 'aangemeld', refund: isAchteraf(fromOrder) ? 'klarna-wacht' : 'wachten', refundAmount: null, refundDate: '', tracking: '', carrier: '', note: '' }
    : { lines: [], ...state.returns.find(x => x.id === id) };
  const backTo = fromOrder ? fromOrder.id : null;
  const orderOpts = orderedOrders().slice().reverse()
    .map(o => `<option value="${o.id}" ${o.id === r.orderId ? 'selected' : ''}>${esc(o.shop)}${o.item ? ' – ' + esc(shortItems(o.item)).slice(0, 40) : ''} (${fmtDate(o.orderDate)})</option>`).join('');
  const pickHTML = () => {
    const o = state.orders.find(x => x.id === r.orderId);
    if (!o) return '';
    const lines = productLines(o.item);
    if (!lines.length) return '<p class="hint">Tip: zet bij de bestelling de artikelen op aparte regels, dan kun je ze hier aanvinken.</p>';
    const taken = returnedLineSet(o, r.id);
    return `<div class="field"><label>Welke artikelen stuur je terug?</label><div class="picklist">${lines.map((p, i) => {
      const dis = taken.has(p.line);
      return `<label class="pick ${dis ? 'dis' : ''}"><input type="checkbox" data-line="${i}" ${(r.lines || []).includes(p.line) ? 'checked' : ''} ${dis ? 'disabled' : ''}>
        <span>${esc(p.name)}${dis ? ' <small>(al retour)</small>' : ''}</span><b class="num">${p.price != null ? eur(p.price) : ''}</b></label>`; }).join('')}</div></div>`;
  };
  openSheet(`
    <h2>${isNew ? 'Retour aanmelden' : 'Retour'}</h2>
    ${state.orders.length ? `<div class="field"><label>Hoort bij bestelling</label><select id="r-order"><option value="">— geen —</option>${orderOpts}</select></div>` : ''}
    <div id="r-pick">${pickHTML()}</div>
    <div class="field"><label>Wat stuur je terug?</label><textarea id="r-item" rows="2" placeholder="Eén artikel per regel">${esc(r.item)}</textarea></div>
    <div class="two"><div class="field"><label>Winkel</label><input id="r-shop" value="${esc(r.shop)}"></div>
      <div class="field"><label>Retourbedrag (€)</label><input inputmode="decimal" id="r-amt" value="${amtStr(r.amount)}" placeholder="0,00"></div></div>
    <div class="field"><label>Retourdatum</label><input type="date" id="r-date" value="${r.returnDate}"></div><div>
</div>
    ${trackFieldsHTML('r', r.tracking, r.carrier)}
    <div class="field"><label>Status retour</label><select id="r-status">${opt(RET_STATUS, r.status)}</select></div>
    <div class="field"><label>Geld retour / verrekening</label><select id="r-refund">${opt(REFUND, r.refund)}</select></div>
    <p class="hint" id="r-klarna-hint">Betaald met Klarna? Dan krijg je geen geld terug, maar wordt het bedrag verrekend in de Klarna-app. Kies <b>Verrekend in Klarna</b> zodra het daar klopt.</p>
    <div class="two"><div class="field" id="r-ramt-w"><label>Bedrag terug ontvangen</label><input inputmode="decimal" id="r-ramt" value="${amtStr(r.refundAmount)}" placeholder="0,00"></div>
      <div class="field"><label id="r-rdate-l">Terug ontvangen op</label><input type="date" id="r-rdate" value="${r.refundDate}"></div></div>
    <div class="field"><label>Notitie</label><textarea id="r-note">${esc(r.note)}</textarea></div>
    <div class="actions">${isNew ? '' : '<button class="btn danger" id="r-del">Verwijderen</button>'}
      <button class="btn ghost" id="r-cancel">Annuleren</button><button class="btn primary" id="r-save">Opslaan</button></div>`,
    root => {
      const sel = root.querySelector('#r-order'), itemEl = root.querySelector('#r-item'), amtEl = root.querySelector('#r-amt');
      autoGrow(itemEl);
      const bindPick = () => root.querySelectorAll('#r-pick input[data-line]').forEach(cb => cb.onchange = () => {
        const o = state.orders.find(x => x.id === r.orderId); const lines = productLines(o.item);
        const chosen = [...root.querySelectorAll('#r-pick input[data-line]:checked')].map(c => lines[Number(c.dataset.line)]);
        r.lines = chosen.map(p => p.line);
        itemEl.value = chosen.map(p => p.name).join('\n'); itemEl.dispatchEvent(new Event('input'));
        const ps = chosen.map(p => p.price).filter(p => p != null);
        amtEl.value = ps.length ? amtStr(ps.reduce((s, p) => s + p, 0)) : '';
      });
      bindPick();
      if (sel) sel.onchange = () => { r.orderId = sel.value; r.lines = []; const o = state.orders.find(x => x.id === sel.value);
        if (o) root.querySelector('#r-shop').value = o.shop; root.querySelector('#r-pick').innerHTML = pickHTML(); bindPick(); };
      bindTrack(root, 'r');
      const refSync = () => {
        const v = root.querySelector('#r-refund').value, kl = v.startsWith('klarna');
        root.querySelector('#r-ramt-w').style.display = kl ? 'none' : '';
        root.querySelector('#r-rdate-l').textContent = kl ? 'Verrekend op' : 'Terug ontvangen op';
        root.querySelector('#r-klarna-hint').style.display = kl ? '' : 'none';
      };
      root.querySelector('#r-refund').onchange = () => {
        const v = root.querySelector('#r-refund').value;
        if (v === 'ontvangen') { if (!root.querySelector('#r-ramt').value) root.querySelector('#r-ramt').value = amtEl.value; if (!root.querySelector('#r-rdate').value) root.querySelector('#r-rdate').value = today(); }
        if (v === 'klarna-ok' && !root.querySelector('#r-rdate').value) root.querySelector('#r-rdate').value = today();
        refSync();
      };
      refSync();
      const done = () => { closeSheet(); if (backTo) { tab = 'orders'; render(); editOrder(backTo); } else render(); };
      root.querySelector('#r-cancel').onclick = done;
      root.querySelector('#r-save').onclick = () => {
        r.orderId = sel ? sel.value : r.orderId; r.shop = root.querySelector('#r-shop').value.trim(); r.item = itemEl.value.replace(/\s+$/, '');
        if (!r.shop) { toast('Vul een winkel in'); return; }
        r.amount = parseAmt(amtEl.value); r.returnDate = root.querySelector('#r-date').value;
        r.tracking = root.querySelector('#r-track').value.trim(); r.carrier = root.querySelector('#r-carrier').value; r.status = root.querySelector('#r-status').value;
        r.refund = root.querySelector('#r-refund').value; r.refundAmount = parseAmt(root.querySelector('#r-ramt').value);
        r.refundDate = root.querySelector('#r-rdate').value; r.note = root.querySelector('#r-note').value.trim();
        if (r.refund === 'ontvangen' && r.refundAmount == null) r.refundAmount = r.amount;
        if (isNew) state.returns.push(r); else state.returns[state.returns.findIndex(x => x.id === r.id)] = r;
        save(); toast('Retour opgeslagen'); done();
      };
      const del = root.querySelector('#r-del');
      if (del) del.onclick = () => { if (del.dataset.sure) { state.returns = state.returns.filter(x => x.id !== r.id); save(); toast('Verwijderd'); done(); } else { del.dataset.sure = 1; del.textContent = 'Zeker weten?'; } };
    });
}

/* ============ Backup ============ */
function renderSettings() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone || !!window.Capacitor;
  const sd = periodStart(), co = cutoffDay();
  const days = (cur, first) => first + Array.from({ length: 27 }, (_, i) => i + 2).map(d => `<option value="${d}" ${cur === d ? 'selected' : ''}>de ${d}e</option>`).join('');
  $('#v-settings').innerHTML = `
    <div class="card"><h3>Backup maken</h3><p>Je gegevens staan alleen op deze telefoon. Maak af en toe een backup, bijvoorbeeld naar iCloud Drive of je mail.</p>
      ${(() => { const b = backupLabel(); return `<div class="backupstatus ${b.warn ? 'warn' : 'ok'}">${b.warn ? '⚠︎' : '✓'} ${b.text}${b.warn && b.days >= 30 ? '<br><small>Dat is meer dan een maand geleden. Maak een nieuwe backup.</small>' : ''}</div>`; })()}
      <button class="btn primary" style="width:100%" id="s-export">Backup exporteren</button></div>
    <div class="card"><h3>Backup terugzetten</h3><p>Kies een eerder geëxporteerd backupbestand (.json). Dit vervangt de huidige gegevens.</p>
      <button class="btn ghost" style="width:100%" id="s-import">Backup kiezen…</button><input type="file" id="s-file" accept="application/json,.json" hidden></div>
    <div class="card"><h3>Salarisperiode</h3><p>Met salaris op de 24e loopt december van 24 november t/m 23 december.</p>
      <div class="field"><label>Periode begint op</label><select id="s-start">${days(sd, `<option value="1" ${sd === 1 ? 'selected' : ''}>de 1e (kalendermaand)</option>`)}</select></div>
      <p style="margin-top:4px">Afschrijvingen vanaf deze dag tellen mee voor de volgende maand, ook als ze net vóór de periode vallen (zoals Vodafone op 21 november → december).</p>
      <div class="field" style="margin:0"><label>Telt voor volgende maand vanaf</label><select id="s-cut">${days(co, `<option value="0" ${!co ? 'selected' : ''}>Nooit</option>`)}</select></div></div>
    ${standalone ? '' : `<div class="card"><h3>Op je beginscherm zetten</h3><p>Open deze pagina in Safari, tik op het deel-icoon (vierkant met pijl) en kies <b>Zet op beginscherm</b>. Daarna werkt de app als een gewone app, ook offline.</p></div>`}
    <div class="card"><h3>Track & trace</h3><p>PostNL vraagt bij het volgen van een pakket om je postcode. Vul hem hier één keer in.</p>
      <div class="field" style="margin:0"><label>Postcode</label><input id="s-postcode" value="${esc((state.settings || {}).postcode || '')}" placeholder="1234 AB" autocapitalize="characters"></div></div>
    <div class="card"><h3>Over deze app</h3><p class="num" style="margin:0">Maandlasten <b style="color:var(--ink)">versie ${APP_VERSION}</b> · ${fmtDateY(APP_DATE)}<br>${window.Capacitor ? 'iPhone-app' : 'Web-app'}</p></div>
    <div class="card"><h3>Overzicht</h3><p class="num">${state.fixed.length} vaste lasten · ${state.oneoffs.length} eenmalige uitgaven · ${state.orders.length} bestellingen · ${state.returns.length} retouren</p>
      <button class="btn danger" style="padding:0" id="s-reset">Alles wissen en opnieuw beginnen</button></div>`;
  const setS = (k, v) => { state.settings = state.settings || {}; state.settings[k] = v; [viewY, viewM] = budgetMonthOf(new Date()); save(); toast('Opgeslagen'); };
  $('#s-start').onchange = e => setS('periodStart', Number(e.target.value));
  $('#s-cut').onchange = e => setS('cutoff', Number(e.target.value));
  $('#s-postcode').onchange = e => { state.settings = state.settings || {}; state.settings.postcode = e.target.value.trim().toUpperCase(); save(); toast('Postcode opgeslagen'); };
  $('#s-export').onclick = exportData;
  $('#s-import').onclick = () => $('#s-file').click();
  $('#s-file').onchange = e => importData(e.target.files[0]);
  const rs = $('#s-reset');
  rs.onclick = () => { if (rs.dataset.sure) { state = seed(); save(); render(); toast('Gewist'); } else { rs.dataset.sure = 1; rs.textContent = 'Tik nogmaals om alles te wissen'; } };
}
const LB_KEY = 'budget-last-backup';
const lastBackup = () => { try { return localStorage.getItem(LB_KEY); } catch { return null; } };
function markBackup() { try { localStorage.setItem(LB_KEY, new Date().toISOString()); } catch {} toast('Backup gemaakt'); if (tab === 'settings') render(); }
function backupLabel() {
  const lb = lastBackup();
  if (!lb) return { text: 'Nog geen backup gemaakt', warn: true };
  const d = new Date(lb), days = Math.floor((Date.now() - d) / 864e5);
  const when = d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' om ' + d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return { text: `Laatste backup: ${when}`, warn: days >= 30, days };
}
async function exportData() {
  const name = `maandlasten-backup-${today()}.json`;
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Maandlasten backup' }); markBackup(); return; }
  } catch (e) { if (e.name === 'AbortError') { toast('Backup geannuleerd'); return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  markBackup();
}
function importData(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    try { const d = JSON.parse(fr.result); if (!Array.isArray(d.fixed) || !d.checks) throw 0;
      state = { version: 1, settings: d.settings || {}, fixed: d.fixed, checks: d.checks, orders: d.orders || [], returns: d.returns || [], oneoffs: d.oneoffs || [], orderSeq: d.orderSeq || [] }; save(); render(); toast('Backup teruggezet'); }
    catch { toast('Dit is geen geldig backupbestand'); }
  };
  fr.readAsText(file);
}

/* ============ Render ============ */
const TITLES = { fixed: 'Vaste lasten', orders: 'Bestellingen', returns: 'Retouren', settings: 'Instellingen' };
function badges() {
  const [y, m] = budgetMonthOf(new Date());
  const late = monthRows(y, m).filter(r => r.late).length;
  const pay = state.orders.filter(o => o.payStatus === 'te-betalen' && o.status !== 'geannuleerd').length;
  const money = state.returns.filter(r => WAITING.includes(r.refund) && r.status !== 'afgewezen').length;
  [['b-fixed', late], ['b-orders', pay], ['b-returns', money]].forEach(([id, v]) => { const b = document.getElementById(id); b.hidden = !v; b.textContent = v; });
}
function render() {
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + tab));
  $('#title').textContent = TITLES[tab];
  $('#subtitle').textContent = new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  ({ fixed: renderFixed, orders: renderOrders, returns: renderReturns, settings: renderSettings })[tab]();
  badges();
}
render();
try {
  const seen = localStorage.getItem('budget-seen-version');
  if (seen && seen !== APP_VERSION) setTimeout(() => toast(`Bijgewerkt naar versie ${APP_VERSION}`), 400);
  localStorage.setItem('budget-seen-version', APP_VERSION);
} catch {}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const was = budgetMonthOf(now); now = new Date(); const is = budgetMonthOf(now); if (viewY === was[0] && viewM === was[1]) [viewY, viewM] = is; render(); } });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
