/* The moves page: every move and its video, from the same library the workout uses.
   Edits are saved on this phone and show up everywhere the move is used. */
import { ytId, slug, cleanMove, pruneEdits, mergeMoves, usage } from './lib.js?v=my0b5f1n';
import { $, esc, ICON, loadData, saveEdits, videoBox, playVideo } from './ui.js?v=my0b5f1n';

let D, USED, filter = '', only = 'all', editing = null;   // editing: a move id, or '+' for a new one
const DAY = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const changed = id => id in D.edits;

function setEdits(edits) {
  const before = D.edits;
  D.edits = pruneEdits(D.base, edits);
  D.moves = mergeMoves(D.base, D.edits);
  if (saveEdits(D.edits)) return true;
  D.edits = before; D.moves = mergeMoves(D.base, before);
  return false;
}

/* ---------- list ---------- */
function usedText(id) {
  const u = USED[id]; if (!u) return '<p class="used warn">Not in any workout yet</p>';
  const by = {}; for (const x of u) (by[x.where] ||= []).push(DAY[x.day]);
  return `<ul class="used">${Object.entries(by).map(([w, days]) => `<li><b>${days.join(', ')}</b> ${esc(w)}</li>`).join('')}</ul>`;
}
function sidesLine(s) {
  return s ? `<p class="txt"><b>${s.mode === 'alt' ? 'Switch every rep' : 'One side, then the other'}:</b> ${esc(s.left)} / ${esc(s.right)}.${s.how ? ' ' + esc(s.how) : ''}</p>` : '';
}
function card(id) {
  if (editing === id) return `<article class="card is-current" id="${esc(id)}">${form(id)}</article>`;
  const m = D.moves[id];
  return `<article class="card" id="${esc(id)}">${videoBox(m)}<div class="card-b">
      ${changed(id) ? `<div class="sec changed">${D.base[id] ? 'Changed on this phone' : 'Added on this phone'}</div>` : ''}
      <h2>${esc(m.name)}</h2>
      ${m.why ? `<p class="why"><b>Why:</b> ${esc(m.why)}</p>` : ''}
      ${m.how ? `<p class="txt">${esc(m.how)}</p>` : ''}${sidesLine(m.sides)}
      ${usedText(id)}
      <button type="button" class="second" data-edit="${esc(id)}">Edit</button></div></article>`;
}
function ids() {
  const q = filter.toLowerCase().trim();
  return Object.keys(D.moves).filter(id => {
    const m = D.moves[id];
    if (only === 'changed' && !changed(id)) return false;
    if (only === 'novideo' && ytId(m.video)) return false;
    if (only === 'unused' && USED[id]) return false;
    return !q || (m.name + ' ' + m.why + ' ' + m.how).toLowerCase().includes(q);
  }).sort((a, b) => D.moves[a].name.localeCompare(D.moves[b].name));
}
function renderList() {
  const list = ids();
  $('#count').textContent = `${list.length} of ${Object.keys(D.moves).length} moves`;
  $('#list').innerHTML = (editing === '+' ? `<article class="card is-current" id="new">${form(null)}</article>` : '')
    + (list.map(card).join('') || '<p class="loading">No moves match.</p>');
  const n = Object.keys(D.edits).length;
  $('#changes').innerHTML = n ? `<div class="changes"><p><b>${n} ${n === 1 ? 'change' : 'changes'} saved on this phone.</b> Your workout already uses ${n === 1 ? 'it' : 'them'}. To keep ${n === 1 ? 'it' : 'them'} for good, copy and send to Claude.</p>
      <button type="button" class="second" data-copy>Copy changes</button></div>` : '';
  for (const b of document.querySelectorAll('[data-only]')) b.setAttribute('aria-pressed', b.dataset.only === only);
}
const show = id => { const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'start' }); };

/* ---------- edit form ---------- */
function form(id) {
  const m = id ? D.moves[id] : { name: '', video: '', why: '', how: '' }, s = m.sides || {};
  const opt = (v, t) => `<option value="${v}" ${(s.mode || '') === v ? 'selected' : ''}>${t}</option>`;
  return `<form data-id="${esc(id || '')}" novalidate><div id="preview">${videoBox(m)}</div><div class="card-b">
      <h2>${id ? 'Edit move' : 'New move'}</h2>
      <label>Name<input name="name" value="${esc(m.name)}" autocomplete="off"></label>
      <label>YouTube link<input name="video" value="${esc(m.video ? 'https://youtu.be/' + m.video : '')}" inputmode="url" autocomplete="off" placeholder="Paste a YouTube link"></label>
      <label>Why you do it<textarea name="why" rows="3">${esc(m.why)}</textarea></label>
      <label>How to do it<textarea name="how" rows="5">${esc(m.how)}</textarea></label>
      <label>Left and right<select name="mode">${opt('', 'Both sides at once')}${opt('each', 'One side, then the other')}${opt('alt', 'Switch side every rep')}</select></label>
      <div class="sides" ${s.mode ? '' : 'hidden'}>
        <div class="two"><label>First side<input name="left" value="${esc(s.left || 'Left')}"></label><label>Second side<input name="right" value="${esc(s.right || 'Right')}"></label></div>
        <label>Extra note about sides<input name="sidehow" value="${esc(s.how || '')}"></label></div>
      <p class="err" role="alert"></p>
      <button type="submit" class="done-btn">Save</button>
      <div class="t-btns"><button type="button" data-cancel>Cancel</button>${id && changed(id)
        ? `<button type="button" data-reset="${esc(id)}">${D.base[id] ? 'Undo my changes' : 'Delete move'}</button>` : ''}</div>
    </div></form>`;
}
function submit(f) {
  const v = n => f.elements[n].value, err = t => { $('.err', f).textContent = t; };
  const old = f.dataset.id;
  if (!v('name').trim()) { f.elements.name.focus(); return err('Give the move a name.'); }
  if (v('video').trim() && !ytId(v('video'))) { f.elements.video.focus(); return err('That is not a YouTube video link. Copy it from the Share button in YouTube.'); }
  const move = cleanMove({ name: v('name'), video: v('video'), why: v('why'), how: v('how'), sides: v('mode') && { mode: v('mode'), left: v('left'), right: v('right'), how: v('sidehow') } });
  if (Object.entries(D.moves).some(([id, m]) => id !== old && m.name.toLowerCase() === move.name.toLowerCase())) return err('Another move already has this name.');
  let id = old;
  if (!id) { const s = slug(move.name); id = s; for (let n = 2; id in D.moves; n++) id = `${s}-${n}`; }
  if (!setEdits({ ...D.edits, [id]: move })) return err('This phone did not let me save. Check that private browsing is off.');
  editing = null; filter = ''; only = 'all'; $('#search').value = ''; renderList(); show(id);
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.classList.contains('play')) return playVideo(t);
  if (t.id === 'add') { editing = '+'; renderList(); show('new'); return; }
  if (t.dataset.only) { only = t.dataset.only; editing = null; return renderList(); }
  if (t.dataset.edit) { editing = t.dataset.edit; renderList(); return show(editing); }
  if ('cancel' in t.dataset) { const id = editing; editing = null; renderList(); return show(id); }
  if (t.dataset.reset) {
    const id = t.dataset.reset;
    if (!D.base[id] && !confirm(`Delete "${D.moves[id].name}"?`)) return;
    const next = { ...D.edits }; delete next[id];
    if (!setEdits(next)) { $('.err', t.closest('form')).textContent = 'This phone did not let me save.'; return; }
    editing = null; renderList(); return show(id);
  }
  if ('copy' in t.dataset) {
    const text = 'Workout move changes:\n' + JSON.stringify(D.edits, null, 1);
    try { await navigator.clipboard.writeText(text); t.textContent = 'Copied'; }
    catch { t.insertAdjacentHTML('afterend', `<textarea class="copy" rows="8" readonly>${esc(text)}</textarea>`); t.remove(); $('.copy').select(); }
  }
});
document.addEventListener('submit', e => { e.preventDefault(); submit(e.target); });
document.addEventListener('input', e => {
  if (e.target.id === 'search') { filter = e.target.value; editing = null; return renderList(); }
  const f = e.target.closest('form'); if (!f) return;
  if (e.target.name === 'video') $('#preview').innerHTML = videoBox({ name: f.elements.name.value, video: e.target.value });
  if (e.target.name === 'mode') {
    $('.sides', f).hidden = !e.target.value;
    if (e.target.value === 'alt' || e.target.value === 'each') $('.err', f).textContent = '';
  }
});

loadData().then(d => {
  D = d; USED = usage(D.week, D.exercises);
  $('#view').innerHTML = `<div class="hero"><h1>All moves</h1><span id="count"></span></div>
    <input id="search" type="search" placeholder="Search moves" aria-label="Search moves">
    <div class="chips">${[['all', 'All'], ['changed', 'Changed'], ['novideo', 'No video'], ['unused', 'Not used']].map(([k, t]) => `<button type="button" data-only="${k}">${t}</button>`).join('')}</div>
    <div id="changes"></div><div id="list"></div>`;
  renderList();
  if (location.hash) show(decodeURIComponent(location.hash.slice(1)));
}).catch(() => { $('#view').innerHTML = '<p class="loading">Could not load the moves. Check your connection and reload.</p>'; });
