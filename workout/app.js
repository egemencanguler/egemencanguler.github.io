{
'use strict';

/* Each day is one straight list: every set is its own card, in the order you do them.
   The app remembers only which day and card you are on, and the level you picked per move. */
const STRENGTH_SETS = 2;   // strength moves: sets per exercise
const REST = '45 s';       // rest after each strength set

/* ---------- storage ---------- */
const KEY = 'workout.v3';
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { S = {}; }
S.levels ||= {};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const ytId = url => { try { return new URL(url).searchParams.get('v'); } catch { return null; } };
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg>';
const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>';
const REPEAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
const UNIT = { reps: 'reps', s: 'sec', min: 'min', breaths: 'breaths' };

let DAYS = [];
const day = () => DAYS.find(d => d.key === S.day) || DAYS[0];
const lvOf = c => Math.min(S.levels[c.levelKey] || 1, c.levels.length);
const altOf = c => (c.levels ? c.levels[lvOf(c) - 1].noeq : c.noeq) || null;   // no-equipment version, if any
const hasAnyAlt = c => !!(c.noeq || (c.levels && c.levels.some(l => l.noeq)));
const useAlt = c => !!(S.noeq && altOf(c));
const doseOf = c => (useAlt(c) && altOf(c).dose) || (c.levels && c.levels[lvOf(c) - 1].dose) || c.dose || null;
const setsOf = c => { const d = doseOf(c); return !d ? 1 : d.sets === 'S' ? STRENGTH_SETS : d.sets; };
const isStrength = c => c.section.startsWith('Strength');

/* the day as a flat list of steps: one per set.
   Strength pairs (A1+A2, B1+B2) alternate: A1 set 1, A2 set 1, A1 set 2, A2 set 2. */
function steps(d) {
  const out = []; const cards = d.cards; let i = 0;
  while (i < cards.length) {
    const c = cards[i];
    if (isStrength(c) && c.code) {
      const letter = c.code[0]; const group = [];
      while (i < cards.length && isStrength(cards[i]) && cards[i].code && cards[i].code[0] === letter) group.push(cards[i++]);
      const max = Math.max(...group.map(setsOf));
      for (let s = 1; s <= max; s++) for (const g of group) if (s <= setsOf(g)) out.push({ c: g, set: s, of: setsOf(g) });
    } else {
      const n = setsOf(c);
      for (let s = 1; s <= n; s++) out.push({ c, set: s, of: n });
      i++;
    }
  }
  return out;
}

/* ---------- pieces ---------- */
function video(v, code) {
  const id = v && ytId(v.url); if (!id) return '';
  return `<div class="media" data-yt="${esc(id)}">
      <img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy">
      ${code ? `<span class="code">${esc(code)}</span>` : ''}
      <button type="button" class="play" aria-label="Play video: ${esc(v.label)}"><span>${PLAY}</span></button>
    </div>`;
}
function videos(list, code) {
  list = list || [];
  return list.map((v, i) => video(v, i ? '' : code) + (list.length > 1 ? `<div class="vcap">${esc(v.label)}</div>` : '')).join('');
}

function doseHTML(st) {
  const d = doseOf(st.c); if (!d) return '';
  const timed = d.unit === 's' || d.unit === 'min';
  const n = String(d.n).replace('-', '–');
  return `<div class="dose ${timed ? 'timed' : 'reps'}">
    <div class="amount"><span class="dose-ic">${timed ? CLOCK : REPEAT}</span><b>${esc(n)}</b><span>${UNIT[d.unit]}${d.side ? ' ' + esc(d.side) : ''}</span></div>
    ${st.of > 1 ? `<div class="setrow" aria-label="Set ${st.set} of ${st.of}">
      <span class="setlabel">Set ${st.set} of ${st.of}</span>
      <span class="dots">${Array.from({ length: st.of }, (_, k) => `<i class="${k + 1 < st.set ? 'past' : k + 1 === st.set ? 'now' : ''}"></i>`).join('')}</span></div>` : ''}
  </div>`;
}

function cardBody(st) {
  const c = st.c, lv = c.levels ? lvOf(c) : 0, alt = altOf(c), on = useAlt(c);
  const vids = on ? alt.videos : c.levels ? c.levels[lv - 1].videos : c.videos;
  const eqTabs = alt ? `<div class="eq" role="tablist" aria-label="Equipment">
      <button type="button" role="tab" data-eq="0" aria-selected="${!S.noeq}">With equipment</button>
      <button type="button" role="tab" data-eq="1" aria-selected="${!!S.noeq}">No equipment</button></div>`
    : (S.noeq && hasAnyAlt(c) ? '<p class="eq-none">This level needs no equipment.</p>' : '');
  return `
    ${videos(vids, c.code)}
    <div class="card-b">
      <div class="sec">${c.section === c.title ? '' : esc(c.section.replace(/:.*/, ''))}</div>
      <div class="title"><h2>${esc(c.title)}</h2>${c.target ? `<span class="target">${esc(c.target)}</span>` : ''}</div>
      ${c.levels ? `<div class="levels" role="tablist" aria-label="Level">${c.levels.map((_, i) =>
        `<button type="button" role="tab" data-lv="${i + 1}" aria-selected="${lv === i + 1}">Level ${i + 1}</button>`).join('')}</div>` : ''}
      ${eqTabs}
      ${doseHTML(st)}
      ${on ? `<p class="lvl">${inl(alt.text)}</p>`
        : `${c.levels ? `<p class="lvl">${inl(c.levels[lv - 1].text)}</p>` : ''}${c.detail ? `<p class="txt">${inl(c.detail)}</p>` : ''}`}
      ${!on && c.bullets && c.bullets.length ? `<ul>${c.bullets.map(b => `<li>${inl(b)}</li>`).join('')}</ul>` : ''}
      ${c.how && !on ? `<details><summary>How to do it</summary><p>${inl(c.how)}</p></details>` : ''}
      ${c.note ? `<p class="note">${inl(c.note)}</p>` : ''}
      ${isStrength(c) ? `<p class="rest">Then rest ${REST}</p>` : ''}
      <button type="button" class="done-btn" data-done>${CHECK} Done</button>
    </div>`;
}

/* ---------- render ---------- */
function renderDays() {
  $('#days').innerHTML = DAYS.map(d => `<button type="button" role="tab" data-day="${d.key}" aria-selected="${d.key === day().key}">
      <b>${esc(d.key[0].toUpperCase() + d.key.slice(1))}</b><small>${esc(d.type === 'recovery' ? 'Rest' : (d.short || ''))}</small></button>`).join('');
}

function render() {
  const d = day(), list = steps(d), at = Math.min(S.at || 0, list.length);
  $('#view').innerHTML = `
    <div class="hero"><h1>${esc(d.title)}</h1></div>
    ${list.map((st, i) => i < at
      ? `<article class="card is-done" data-i="${i}"><button type="button" class="row" data-back aria-label="Go back to ${esc(st.c.title)}">
           <span class="tick">${CHECK}</span><b>${esc(st.c.title)}</b><small>${st.of > 1 ? `Set ${st.set}/${st.of}` : ''}</small></button></article>`
      : `<article class="card ${i === at ? 'is-current' : ''}" data-i="${i}">${cardBody(st)}</article>`).join('')}
    ${at >= list.length ? `<div class="finish"><div class="big">${CHECK}</div><h1>Workout done</h1>
       <button type="button" class="done-btn again" data-again>Start this day again</button></div>` : ''}`;
  renderDays();
}
const scrollToCurrent = smooth => { const el = $('.card.is-current') || $('.finish'); if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); };

/* keep the screen on while the app is open */
let lock = null;
async function wake() { try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null); } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  wake();
  if (t.dataset.day) { if (t.dataset.day !== S.day) { S.day = t.dataset.day; S.at = 0; save(); } render(); scrollToCurrent(false); return; }
  if ('again' in t.dataset) { S.at = 0; save(); render(); scrollTo(0, 0); return; }

  const art = t.closest('[data-i]'); if (!art) return;
  const i = +art.dataset.i, list = steps(day()), st = list[i];

  if (t.classList.contains('play')) {
    const m = t.closest('.media');
    m.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(m.dataset.yt)}?autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="Exercise video"></iframe>`;
    return;
  }
  if (t.dataset.lv || t.dataset.eq) {
    // a level can change how many sets a move has, so redraw the day and stay on this card
    if (t.dataset.lv) S.levels[st.c.levelKey] = +t.dataset.lv;
    else S.noeq = t.dataset.eq === '1';
    save();
    const top = art.getBoundingClientRect().top;
    render();
    const again = steps(day());
    const mine = again.map((x, j) => x.c === st.c ? j : -1).filter(j => j >= 0);
    const k = mine[Math.min(st.set, mine.length) - 1];
    const el = $(`[data-i="${k}"]`);
    if (el) scrollBy(0, el.getBoundingClientRect().top - top);
    return;
  }
  if ('done' in t.dataset) { S.at = i + 1; save(); render(); scrollToCurrent(true); return; }
  if ('back' in t.dataset) { S.at = i; save(); render(); scrollToCurrent(false); }
});

fetch('data/days.json', { cache: 'no-cache' })
  .then(r => r.json())
  .then(p => {
    DAYS = p.days;
    if (!DAYS.some(d => d.key === S.day)) { S.day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()]; S.at = 0; save(); }
    render(); if (S.at) scrollToCurrent(false);
  })
  .catch(() => { $('#view').innerHTML = '<p class="loading">Could not load the workout. Check your connection and reload.</p>'; });
}
