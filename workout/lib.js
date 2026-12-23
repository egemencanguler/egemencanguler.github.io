/* Shared logic for both pages. No page access in here, so tests can run it with node.
   Data model:
     moves.json      one entry per move: name, video, why, how, sides. The only place these live.
     exercises.json  a move ladder: levels that point to moves by id, plus sets and notes.
     week.json       the days: a list of moves and exercises, by id, with sets.            */

export const READY = 5, SWITCH = 8;   // seconds

/* ---------- small parsers ---------- */
/* "2x8-12" = 2 sets of 8-12 reps, "3x40s", "1x30min", "2x10-15 steps" */
export function parseDose(text) {
  const m = /^(\d+)x(\d+(?:-\d+)?)\s*(s|min|steps)?$/.exec(String(text || '').trim());
  if (!m) throw new Error(`Bad dose "${text}"`);
  const dose = { sets: +m[1], n: m[2], unit: m[3] || 'reps' };
  if (isTimed(dose) && !/^\d+$/.test(dose.n)) throw new Error(`A timed dose needs one number: "${text}"`);
  return dose;
}
export const isTimed = d => d.unit === 's' || d.unit === 'min';

/* any YouTube link, or a bare id -> id (or null) */
export function ytId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = /^(?:https?:\/\/)?(?:[\w-]+\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:[^#]*&)?v=))([\w-]{11})(?![\w-])/.exec(s);
  return m ? m[1] : null;
}
export const slug = name => String(name).toLowerCase().normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-') || 'move';

/* ---------- the move library: published moves + the edits made on this phone ---------- */
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(o) { return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, sortKeys(o[k])])) : o; }

export function cleanMove(m) {
  const out = { name: String(m.name || '').trim(), video: ytId(m.video) || '', why: String(m.why || '').trim(), how: String(m.how || '').trim() };
  const s = m.sides;
  if (s && (s.mode === 'each' || s.mode === 'alt')) {
    out.sides = { mode: s.mode, left: String(s.left || '').trim() || 'Left', right: String(s.right || '').trim() || 'Right' };
    if (s.how && String(s.how).trim()) out.sides.how = String(s.how).trim();
  }
  return out;
}
/* an edit saved before moves had a purpose keeps the published one */
const fill = (base, id, m) => cleanMove({ why: base[id]?.why, ...m });
/* drop edits that are now the same as the published move */
export function pruneEdits(base, edits) {
  return Object.fromEntries(Object.entries(edits || {}).filter(([id, m]) => m && typeof m === 'object' && !(base[id] && same(cleanMove(base[id]), fill(base, id, m)))));
}
export const mergeMoves = (base, edits) => ({ ...base, ...Object.fromEntries(Object.entries(edits || {}).map(([id, m]) => [id, fill(base, id, m)])) });

/* ---------- a day -> the straight list of cards ---------- */
/* What one version of a card shows. `use` is anything that points to a move: a level, a no-equipment version or a plain item. */
function version(use, dose, moves) {
  const move = moves[use.move];
  if (!move) throw new Error(`Unknown move "${use.move}"`);
  return { moveId: use.move, move, text: use.text || '', dose: parseDose(dose), sides: move.sides || null };
}
export function resolveItem(item, data) {
  const { moves, exercises } = data;
  const setDose = d => item.sets ? d.replace(/^\d+/, item.sets) : d;   // a day can ask for more sets of its main lift
  if (item.exercise) {
    const ex = exercises[item.exercise];
    if (!ex) throw new Error(`Unknown exercise "${item.exercise}"`);
    return {
      id: item.exercise, exercise: item.exercise, title: ex.name, note: item.note || ex.note || '',
      versions: ex.levels.map((lv, i) => {
        const dose = setDose(lv.dose || ex.dose);
        const v = version(lv, dose, moves);
        if (lv.noEquipment) v.noEquipment = version(lv.noEquipment, setDose(lv.noEquipment.dose || dose), moves);
        return v;
      }),
    };
  }
  if (item.move) {
    const v = version(item, item.dose, moves);
    if (item.noEquipment) v.noEquipment = version(item.noEquipment, item.noEquipment.dose || item.dose, moves);
    return { id: item.move, note: item.note || '', onlyAt: item.onlyAt, versions: [v] };
  }
  return { id: 'text', title: item.title, note: item.note || '', bullets: item.bullets || [], versions: [] };
}

export const levelOf = (card, levels) => card.exercise ? Math.min(Math.max(levels[card.exercise] || 1, 1), card.versions.length) : 1;
/* the version on screen, given the chosen level and equipment */
export function shown(card, state) {
  const v = card.versions[levelOf(card, state.levels || {}) - 1];
  if (!v) return null;
  return state.noeq && v.noEquipment ? { ...v.noEquipment, isAlt: true, hasAlt: true } : { ...v, isAlt: false, hasAlt: !!v.noEquipment };
}
/* One step = one set = one card. Items under "alternate" take turns, set by set. */
export function steps(day, data, state) {
  const out = [];
  let groupNo = 0;
  for (const section of day.sections) for (const entry of section.items) {
    groupNo++;
    const group = (entry.alternate || [entry]).map(i => ({ ...resolveItem(i, data), rest: i.rest ?? entry.rest ?? section.rest ?? 0 }))
      .filter(c => !c.onlyAt || (state.levels || {})[c.onlyAt.exercise] === c.onlyAt.level);
    const sets = c => { const v = shown(c, state); return v ? v.dose.sets : 1; };
    const most = Math.max(0, ...group.map(sets));
    for (let s = 1; s <= most; s++) for (const c of group) if (s <= sets(c)) out.push({ card: c, group: groupNo, section: section.name, rest: c.rest, set: s, of: sets(c) });
  }
  return out;
}

/* ---------- left and right, in words ---------- */
export function sidesText(dose, sides) {
  if (!sides) return '';
  const extra = sides.how ? ' ' + sides.how : '';
  if (sides.mode === 'alt') {
    const total = dose.n.split('-').map(x => 2 * x).join('–'), unit = { s: 'seconds', min: 'minutes' }[dose.unit] || dose.unit;
    return `Switch sides every rep: one left, one right. ${dose.n.replace('-', '–')} on each side, ${total} ${unit} in total.${extra}`;
  }
  const word = /forward/i.test(sides.left) ? 'direction' : 'side';
  return `Finish the first ${word}, then do the other${dose.sets > 1 ? '. Both together are 1 set.' : '.'}${extra}`;
}

/* ---------- timers ---------- */
export function phases(step, state, kind) {
  if (kind === 'rest') return step.rest ? [{ label: 'Rest', s: step.rest }] : null;
  const v = shown(step.card, state);
  if (!v || !isTimed(v.dose)) return null;
  if (v.dose.unit === 'min') return [{ label: v.move.name, s: v.dose.n * 60 }];
  const out = [{ label: 'Get ready', s: READY, soft: true }];
  (v.sides ? [v.sides.left, v.sides.right] : ['Hold']).forEach((label, i) => {
    if (i) out.push({ label: 'Switch: ' + label.toLowerCase(), s: SWITCH, soft: true });
    out.push({ label, s: +v.dose.n });
  });
  return out;
}
export function phaseAt(list, ms) {
  for (let i = 0; i < list.length; i++) {
    const len = list[i].s * 1000;
    if (ms < len) return { i, left: Math.ceil((len - ms) / 1000), part: ms / len };
    ms -= len;
  }
  return null; // finished
}

/* ---------- how long a day takes ----------
   A careful estimate: 4 s per rep, middle of the rep range, all rests taken, 12 s to change over between cards. */
export function stepSeconds(st, state) {
  const v = shown(st.card, state); if (!v) return 60;
  const two = v.sides ? 2 : 1, d = v.dose, nums = d.n.split('-').map(Number), mid = (nums[0] + nums.at(-1)) / 2;
  const work = isTimed(d) ? phases(st, state, 'hold').reduce((a, p) => a + p.s, 0)
    : mid * two * (d.unit === 'steps' ? 1.5 : 4) + (two === 2 && v.sides.mode === 'each' ? 5 : 0);
  return work + st.rest + 12;
}
export const dayMinutes = (day, data, state) => Math.round(steps(day, data, state).reduce((a, s) => a + stepSeconds(s, state), 0) / 60);

/* ---------- where a move is used ---------- */
export function usage(week, exercises) {
  const out = {}, add = (id, dayKey, where) => { const u = (out[id] ||= []); if (!u.some(x => x.day === dayKey && x.where === where)) u.push({ day: dayKey, where }); };
  for (const d of week) for (const s of d.sections) for (const e of s.items) for (const it of e.alternate || [e]) {
    if (it.exercise) exercises[it.exercise].levels.forEach((lv, i) => {
      add(lv.move, d.key, `${exercises[it.exercise].name}, Level ${i + 1}`);
      if (lv.noEquipment) add(lv.noEquipment.move, d.key, `${exercises[it.exercise].name}, Level ${i + 1}, no equipment`);
    });
    else if (it.move) { add(it.move, d.key, s.name); if (it.noEquipment) add(it.noEquipment.move, d.key, `${s.name}, no equipment`); }
  }
  return out;
}

/* ---------- saved on the phone ---------- */
const OLD_LEVEL_KEYS = { 'mon-a1': 'squat', 'mon-a2': 'split-squat', 'mon-b1': 'bridge', 'mon-b2': 'inner-thigh', 'mon-c': 'dead-bug', 'tue-a1': 'push-up', 'tue-a2': 'row', 'tue-b1': 'floor-press', 'tue-b2': 'rear-shoulder', 'tue-c': 'elbow', 'fri-c': 'elbow', 'tue-pullover': 'pullover', 'fri-pullover': 'pullover', 'thu-a1': 'deadlift', 'thu-a2': 'step-up', 'thu-b1': 'side-plank', 'thu-b2': 'bird-dog', 'thu-c': 'side-glute', 'thu-hamcurl': 'hamstring-curl', 'fri-a1': 'overhead-press', 'fri-b1': 'anti-twist', 'fri-b2': 'biceps', 'fri-b3': 'triceps', 'fri-lateral': 'lateral-raise', 'sat-c': 'carry' };
/* keep the levels picked before the library existed */
export function migrateState(s) {
  s = s && typeof s === 'object' ? s : {};
  const levels = {};
  for (const [k, v] of Object.entries(s.levels || {})) { const id = OLD_LEVEL_KEYS[k] || k; levels[id] = Math.max(levels[id] || 0, v); }
  return { ...s, levels };
}
