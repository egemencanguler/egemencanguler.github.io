/* The workout page: one straight list, one card per set. All the rules live in lib.js. */
import { dayMinutes, migrateState, steps as makeSteps, shown, levelOf, sidesText, isTimed, phases, phaseAt } from './lib.js?v=my0b5f1n';
import { $, esc, ICON, store, keep, loadData, videoBox, playVideo } from './ui.js?v=my0b5f1n';

const KEY = 'workout.v3';   // which day and card you are on, and the level per exercise
const S = migrateState(store(KEY, {}));
const save = () => keep(KEY, S);
const UNIT = { reps: 'reps', steps: 'steps', s: 'sec', min: 'min' };

let DATA = null;
const day = () => DATA.week.find(d => d.key === S.day) || DATA.week[0];
const steps = () => makeSteps(day(), DATA, S);
const titleOf = c => { const v = shown(c, S); return v ? v.move.name : c.title; };

/* ---------- card pieces ---------- */
function setStrip(st, list) {
  if (!shown(st.card, S)) return '';
  const others = [...new Set(list.filter(x => x !== st && x.group === st.group && x.card !== st.card).map(x => titleOf(x.card)))];
  return `<div class="setstrip"><div class="setline"><b class="setlabel">Set ${st.set} of ${st.of}</b>
      <span class="dots" aria-hidden="true">${Array.from({ length: st.of }, (_, k) => `<i class="${k + 1 < st.set ? 'past' : k + 1 === st.set ? 'now' : ''}"></i>`).join('')}</span></div>
    ${others.length ? `<small>Takes turns with ${esc(others.join(' and '))}</small>` : ''}</div>`;
}

function doseHTML(v) {
  const d = v.dose, timed = isTimed(d), n = esc(d.n.replace('-', '–')), unit = UNIT[d.unit], s = v.sides;
  const part = label => `<div class="part"><small>${esc(label)}</small><div class="amount"><b>${n}</b><span>${unit}</span></div></div>`;
  return `<div class="dose ${timed ? 'timed' : 'reps'}">${s
    ? `<div class="parts">${part(s.left)}<span class="then">${s.mode === 'alt' ? ICON.swap : ICON.arrow}</span>${part(s.right)}</div><p class="tip">${esc(sidesText(d, s))}</p>`
    : `<div class="amount"><span class="dose-ic">${timed ? ICON.clock : ICON.repeat}</span><b>${n}</b><span>${unit}</span></div>`}</div>`;
}

/* ---------- timers ----------
   S.t = { key, kind, from, held } : from = when it started, held = ms already run if paused.
   What it shows is worked out from the clock, so it stays right if the phone sleeps. */
const keyOf = st => `${day().key}|${st.section}|${st.card.id}|${st.set}`;
const clock = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
const running = (st, kind) => S.t && S.t.key === keyOf(st) && S.t.kind === kind;
const elapsed = () => S.t.held != null ? S.t.held : Date.now() - S.t.from;
function timerHTML(st, kind) {
  const ph = phases(st, S, kind); if (!ph) return '';
  if (!running(st, kind)) {
    const main = ph.filter(p => !p.soft), t = clock(main[0].s) + (main[0].s < 60 ? ' s' : '');
    const label = kind === 'rest' ? `Start rest, ${t}` : main.length > 1 ? `Start timer, ${t} + ${t}` : `Start timer, ${t}`;
    return `<button type="button" class="t-start ${kind}" data-tstart="${kind}">${ICON.clock} ${label}</button>`;
  }
  return `<div class="timer" data-kind="${kind}">
      <div class="t-label" aria-live="polite"></div><div class="t-num" role="timer"></div><div class="t-bar"><i></i></div>
      <div class="t-btns"><button type="button" data-tpause></button><button type="button" data-tstart="${kind}">Restart</button></div></div>`;
}

let audio = null;
function sound() { // phones only allow sound that a tap has unlocked
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch {}
}
function beep(freq, len) {
  if (!audio || audio.state !== 'running') return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = freq; g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
}
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

let last = null; // what was last sounded: { i, left }
function tick() {
  if (!S.t || !DATA) return;
  const el = $('.timer'), art = el && el.closest('[data-i]'); if (!el) return;
  const ph = phases(steps()[+art.dataset.i], S, S.t.kind); if (!ph) return;
  const now = phaseAt(ph, elapsed()), i = now ? now.i : ph.length, left = now ? now.left : 0;
  const cur = now && ph[i];
  el.classList.toggle('soft', !!(cur && cur.soft)); el.classList.toggle('over', !now);
  const label = cur ? cur.label : S.t.kind === 'rest' ? 'Rest over' : 'Time is up';
  if ($('.t-label', el).textContent !== label) $('.t-label', el).textContent = label;
  $('.t-num', el).textContent = clock(left);
  $('.t-bar i', el).style.width = (now ? now.part * 100 : 100) + '%';
  const pb = $('[data-tpause]', el); pb.hidden = !now; pb.textContent = S.t.held != null ? 'Resume' : 'Pause';
  if (last && S.t.held == null) {
    if (i !== last.i) { const rest = cur && cur.soft; beep(now ? (rest ? 520 : 1040) : 1320, now ? .45 : .9); buzz(now ? 200 : [250, 120, 250]); }
    else if (now && left !== last.left && left <= 3) beep(700, .12);
  }
  last = { i, left };
}
setInterval(tick, 200);
const stopTimer = () => { S.t = null; last = null; };

function cardBody(st, list) {
  const c = st.card, v = shown(c, S);
  if (!v) return `<div class="card-b"><h2>${esc(c.title)}</h2><p class="lvl">${esc(c.note)}</p>
      <ul>${c.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      <button type="button" class="done-btn" data-done>${ICON.check} Done</button></div>`;
  const lv = levelOf(c, S.levels), anyAlt = c.versions.some(x => x.noEquipment);
  const eq = v.hasAlt ? `<div class="eq" role="tablist" aria-label="Equipment">
      <button type="button" role="tab" data-eq="0" aria-selected="${!S.noeq}">With equipment</button>
      <button type="button" role="tab" data-eq="1" aria-selected="${!!S.noeq}">No equipment</button></div>`
    : S.noeq && anyAlt ? '<p class="eq-none">This level needs no equipment.</p>' : '';
  return `${setStrip(st, list)}
    ${videoBox(v.move)}
    <div class="card-b">
      <div class="sec">${esc(st.section)}${c.title && c.title !== v.move.name ? ' · ' + esc(c.title) : ''}</div>
      <h2>${esc(v.move.name)}</h2>
      ${c.exercise ? `<div class="levels" style="--n:${c.versions.length}" role="tablist" aria-label="Level">${c.versions.map((_, i) =>
        `<button type="button" role="tab" data-lv="${i + 1}" aria-selected="${lv === i + 1}">Level ${i + 1}</button>`).join('')}</div>` : ''}
      ${eq}
      ${v.move.why ? `<p class="why"><b>Why:</b> ${esc(v.move.why)}</p>` : ''}
      ${doseHTML(v)}
      ${timerHTML(st, 'hold')}
      ${v.text ? `<p class="lvl">${esc(v.text)}</p>` : ''}
      ${!c.exercise && c.note && !v.isAlt ? `<p class="lvl">${esc(c.note)}</p>` : ''}
      ${v.move.how ? `<p class="txt">${esc(v.move.how)}</p>` : ''}
      ${c.exercise && c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
      ${timerHTML(st, 'rest')}
      <button type="button" class="done-btn" data-done>${ICON.check} Done</button>
      <a class="fix" href="moves.html#${esc(v.moveId)}">Fix this move</a>
    </div>`;
}

/* ---------- render ---------- */
function render() {
  const d = day(), list = steps(), at = Math.min(S.at || 0, list.length);
  $('#days').innerHTML = DATA.week.map(x => `<button type="button" role="tab" data-day="${x.key}" aria-selected="${x === d}">
      <b>${esc(x.key[0].toUpperCase() + x.key.slice(1))}</b><small>${esc(x.type === 'recovery' ? 'Rest' : x.short)}</small></button>`).join('');
  $('#view').innerHTML = `
    <div class="hero"><h1>${esc(d.title)}</h1><span>About ${dayMinutes(d, DATA, S)} min</span><a href="moves.html">All moves</a></div>
    ${list.map((st, i) => i < at
      ? `<article class="card is-done" data-i="${i}"><button type="button" class="row" data-back aria-label="Go back to ${esc(titleOf(st.card))}">
           <span class="tick">${ICON.check}</span><b>${esc(titleOf(st.card))}</b><small>${st.of > 1 ? `Set ${st.set} of ${st.of}` : ''}</small></button></article>`
      : `<article class="card ${i === at ? 'is-current' : ''}" data-i="${i}">${cardBody(st, list)}</article>`).join('')}
    ${at >= list.length ? `<div class="finish"><div class="big">${ICON.check}</div><h1>Workout done</h1>
       <button type="button" class="done-btn again" data-again>Start this day again</button></div>` : ''}`;
  tick();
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
  if (t.dataset.day) { if (t.dataset.day !== S.day) { S.day = t.dataset.day; S.at = 0; stopTimer(); save(); } render(); scrollToCurrent(false); return; }
  if ('again' in t.dataset) { S.at = 0; stopTimer(); save(); render(); scrollTo(0, 0); return; }

  const art = t.closest('[data-i]'); if (!art) return;
  const i = +art.dataset.i, st = steps()[i];

  if (t.classList.contains('play')) {
    playVideo(t);
    return;
  }
  if (t.dataset.tstart) {
    sound();
    const top = art.getBoundingClientRect().top;
    S.t = { key: keyOf(st), kind: t.dataset.tstart, from: Date.now(), held: null }; last = null; save(); render();
    const el = $(`[data-i="${i}"]`); scrollBy(0, el.getBoundingClientRect().top - top);
    return;
  }
  if ('tpause' in t.dataset) {
    sound();
    if (S.t.held != null) { S.t.from = Date.now() - S.t.held; S.t.held = null; } else S.t.held = Date.now() - S.t.from;
    save(); tick(); return;
  }
  if (t.dataset.lv || t.dataset.eq) {
    stopTimer();
    // a level can change how many sets a move has, so redraw the day and stay on this card
    if (t.dataset.lv) S.levels[st.card.exercise] = +t.dataset.lv;
    else S.noeq = t.dataset.eq === '1';
    save();
    const top = art.getBoundingClientRect().top;
    render();
    const again = steps();
    const mine = again.map((x, j) => x.section === st.section && x.card.id === st.card.id ? j : -1).filter(j => j >= 0);
    const k = mine[Math.min(st.set, mine.length) - 1];
    const el = $(`[data-i="${k}"]`);
    if (el) scrollBy(0, el.getBoundingClientRect().top - top);
    return;
  }
  if ('done' in t.dataset) { S.at = i + 1; stopTimer(); save(); render(); scrollToCurrent(true); return; }
  if ('back' in t.dataset) { S.at = i; stopTimer(); save(); render(); scrollToCurrent(false); }
});

loadData()
  .then(d => {
    DATA = d;
    if (!DATA.week.some(x => x.key === S.day)) { S.day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()]; S.at = 0; }
    save(); render(); if (S.at) scrollToCurrent(false);
  })
  .catch(() => { $('#view').innerHTML = '<p class="loading">Could not load the workout. Check your connection and reload.</p>'; });
