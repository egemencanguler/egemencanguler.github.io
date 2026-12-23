/* Pieces both pages use: loading the data, the edits saved on this phone, icons and the video box. */
import { ytId, pruneEdits, mergeMoves } from './lib.js?v=my0aj6pc';

export const $ = (s, el = document) => el.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const stroke = (d, w = 2.4) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  check: stroke('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4l14 8-14 8z"/></svg>',
  clock: stroke('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
  repeat: stroke('<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>'),
  arrow: stroke('<path d="M5 12h14M13 6l6 6-6 6"/>', 2.6),
  swap: stroke('<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>', 2.6),
};

export function store(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
export function keep(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }

const EDITS = 'workout.moves';
export const saveEdits = edits => keep(EDITS, edits);

export async function loadData() {
  const get = f => fetch(`data/${f}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  const [base, exercises, week] = await Promise.all(['moves', 'exercises', 'week'].map(get));
  const edits = pruneEdits(base, store(EDITS, {}));
  saveEdits(edits);
  return { base, edits, moves: mergeMoves(base, edits), exercises, week };
}

export function videoBox(move) {
  const id = ytId(move.video);
  if (!id) return '<div class="media none">No video yet</div>';
  return `<div class="media" data-yt="${esc(id)}"><img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy">
    <button type="button" class="play" aria-label="Play video: ${esc(move.name)}"><span>${ICON.play}</span></button></div>`;
}
export function playVideo(button) {
  const m = button.closest('.media');
  m.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(m.dataset.yt)}?autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="Exercise video"></iframe>`;
}
