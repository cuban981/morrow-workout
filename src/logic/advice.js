// What to lift next, from what was logged last time. Reps go up first. Once every set reaches the top of the range, the weight goes up.
// The steps stay near the 2-10% that the ACSM progression guidelines (pubmed.ncbi.nlm.nih.gov/19204579) suggest.
import { MUSCLES } from '../data/exercises.js';
import { goal, timed } from './sim.js';
const LB = 2.20462, DAY = 864e5, AWAY = 21;
const NO_LOAD = ['Bar dip', 'Hanging knee raise', 'Back extension bench'], LEGS = ['quads', 'hamstrings', 'glutes', 'lowerback'];
const where = (name) => { for (const k of ['db', 'gym', 'body']) if (Object.values(MUSCLES).some((m) => m[k].some((e) => e.name === name))) return k; return 'body'; };
export const loaded = (name) => where(name) !== 'body' && !NO_LOAD.includes(name);
const range = (target) => { const m = goal(target).match(/^(\d+)(?:-(\d+))?/); return m ? { lo: +m[1], hi: +(m[2] || m[1]) } : { lo: 1, hi: Infinity }; };
const same = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.02;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// The last time this exercise was done for the same reps, or failing that, for any. Easy weeks don't count as a new best.
function past(x, logs) {
  const all = [...logs].sort((a, b) => b.at - a.at).flatMap((l) => l.ex.filter((e) => e.name === x.name && e.sets.length).map((e) => ({ at: l.at, easy: l.easy, aim: e.aim, sets: e.sets })));
  const full = all.some((e) => !e.easy) ? all.filter((e) => !e.easy) : all, alike = full.filter((e) => e.aim === goal(x.target)), use = alike.length ? alike : full;
  return { last: use[0], before: use[1], seen: all[0]?.at };
}
const topOf = (sets) => Math.max(...sets.map((s) => s.kg || 0));
// Was the usual set at the heaviest weight short of the range?
const short = (e, lo) => { const top = topOf(e.sets), r = e.sets.filter((s) => same(s.kg, top) && s.reps).map((s) => s.reps); return r.length > 0 && r.reduce((a, b) => a + b, 0) / r.length < lo; };

// x: { name, group, target }, n: sets planned today, unit: 'lb' or 'kg'.
// Returns { kind, title, why, last, sets: [{ kg, reps }], keep }. `sets` is what to aim for, `keep` is the same at last time's weight when that differs.
export function advise(x, n, logs, { unit = 'lb', easy = false, now = Date.now() } = {}) {
  const k = unit === 'lb' ? LB : 1, show = (kg) => `${+(kg * k).toFixed(1)} ${unit}`, t = timed(x.target), { lo, hi } = range(x.target), each = /each/.test(x.target) ? ' each side' : '';
  const say = (r) => (t ? `${r} seconds${each}` : `${r} rep${r === 1 ? '' : 's'}${each}`), { last, before, seen } = past(x, logs), sets = (f) => Array.from({ length: n }, (_, j) => f(last?.sets[Math.min(j, last.sets.length - 1)], j));
  const span = hi === Infinity ? '' : lo === hi ? say(lo) : t ? `${lo} to ${hi} seconds${each}` : `${lo} to ${hi} reps${each}`;
  if (!last) return loaded(x.name) ? { kind: 'first', title: 'Find your weight', why: span ? `Pick one you can lift for ${span} with a little left at the end. Next time starts from what you log.` : 'Next time starts from what you log.', last: '', sets: sets(() => ({ kg: null, reps: null })), keep: null } : null;
  const top = topOf(last.sets), known = last.sets.filter((s) => s.reps), was = last.sets.every((s) => same(s.kg, top)) ? `${top ? show(top) + ' x ' : ''}${last.sets.map((s) => s.reps || '?').join(', ')}${t ? ' seconds' : top ? '' : ' reps'}` : last.sets.map((s) => (s.kg ? `${show(s.kg)} x ${s.reps || '?'}` : s.reps || '?')).join(', ');
  const heavy = known.filter((s) => same(s.kg, top)), whole = last.sets.length >= n && known.length === last.sets.length, out = (kind, title, why, s, keep = null) => ({ kind, title, why, last: was, sets: s, keep });
  // Weight steps people can actually load: 5 lb or 2.5 kg, 2 kg for dumbbells, and double for big leg lifts once that is a small change.
  const base = unit === 'lb' ? 5 : where(x.name) === 'db' ? 2 : 2.5, cur = +(top * k).toFixed(1), step = where(x.name) === 'gym' && LEGS.includes(x.group) && base * 2 <= cur * 0.1 ? base * 2 : base;
  const up = (Math.floor((cur + step) / base) * base) / k, lighter = Math.min(Math.floor((cur * 0.9) / base) * base, cur) / k, big = !t && top > 0 && (up - top) / top > 0.1, cap = big ? hi + 2 : hi;
  // Only the heaviest sets move, so lighter warm-up sets stay as they were.
  const at = (kg, reps) => sets((s) => ({ kg: same(s.kg, top) ? kg : s.kg, reps: reps(s) })), stay = (reps) => sets((s) => ({ kg: s.kg || null, reps: reps(s) })), more = (s) => (s.reps ? clamp(s.reps + (t ? 5 : 1), lo, Math.max(lo, cap)) : null), low = () => (hi === Infinity ? null : lo);
  if (easy) return out('easy', top ? `Keep ${show(top)}` : 'Take it easy', 'This is your easier week, so do fewer sets and stop well before it gets hard.', stay(low));
  if (now - seen > AWAY * DAY) { const why = `It has been ${Math.floor((now - seen) / (7 * DAY))} weeks, so ease back in.`; return top && lighter > 0 ? out('back', `Start lighter, at ${show(lighter)}`, why, at(lighter, low), stay(low)) : out('back', top ? `Keep ${show(top)}` : 'Start gently', why, stay(low)); }
  if (!known.length) return out('ask', top ? `Keep ${show(top)}` : 'Log your reps', `No ${t ? 'times' : 'reps'} were logged last time. Add them today to get a suggestion.`, stay(() => null));
  if (top && heavy.length && hi !== Infinity) {
    if (whole && heavy.every((s) => s.reps >= cap)) {
      const guess = (s) => (t ? lo : clamp(Math.floor(30 * ((top * (1 + (s.reps || lo) / 30)) / up - 1)), lo, hi)); // Epley's formula: reps to expect at the new weight
      return out('up', `Go up to ${show(up)}`, `You reached ${say(cap)} on every ${heavy.length < last.sets.length ? 'heavy ' : ''}set last time.`, at(up, guess), stay(() => hi));
    }
    if (short(last, lo) && lighter > 0 && before && same(topOf(before.sets), top) && short(before, lo)) return out('down', `Drop to ${show(lighter)}`, `You came in under ${say(lo)} two times in a row. Build back up from here.`, at(lighter, low), stay(low));
    if (short(last, lo)) return out('hold', `Stay at ${show(top)}`, `Get to ${say(lo)} on every set before adding weight.`, stay(more));
    if (!whole) return out('hold', `Stay at ${show(top)}`, last.sets.length < n ? `Finish all ${n} sets before adding weight.` : 'Log every set to know when to add weight.', stay(more));
    return out('reps', `Stay at ${show(top)}, add ${t ? 'time' : 'a rep'}`, `${big ? 'The next weight is a big jump, so go' : 'Go'} up in weight once every set reaches ${say(cap)}.`, stay(more));
  }
  if (whole && hi !== Infinity && known.every((s) => s.reps >= hi)) return loaded(x.name) ? out('ask', 'Type in your weight', `You reached ${say(hi)} on every set. Log the weight you use to see when to add more.`, stay(() => hi)) : out('harder', 'Make it harder', `You reached ${say(hi)} on every set. ${t ? 'Swap to a harder exercise when this feels easy.' : 'Lower more slowly, or swap to a harder exercise.'}`, stay(() => hi));
  return out('reps', t ? 'Hold a little longer' : 'Add a rep', `Try to beat last time on each set${hi === Infinity ? '' : `, up to ${say(hi)}`}.`, stay(more));
}
// Reps to aim for on set j at the weight that is typed in, or null when that weight wasn't suggested.
export const aimFor = (a, j, kg) => (a ? [a.sets, a.keep].find((l) => l?.[j] && same(l[j].kg, kg))?.[j].reps ?? null : null);
// Starting sets. `pre` is the weight the app filled in, so a weight typed by the person is never overwritten.
export const fill = (list) => list.map(({ kg }) => ({ kg, pre: kg, reps: null }));
const untouched = (s) => !s.ok && (s.kg ?? null) === (s.pre ?? null);
// A set was done at another weight than the app filled in: use it for the sets after it that expected the same one.
export function carry(sets, j) { const s = sets[j], pre = s.pre ?? null; if ((s.kg ?? null) === pre) return; for (const q of sets.slice(j + 1)) if (untouched(q) && (q.pre ?? null) === pre) q.kg = q.pre = s.kg; }
// Which offer the open sets are on, and the switch between them.
export const onKeep = (x, a) => { const j = x.sets.findIndex((s) => !s.ok); return !!a?.keep && j >= 0 && !!a.keep[j] && same(x.sets[j].kg, a.keep[j].kg) && !same(a.keep[j].kg, a.sets[j].kg); };
export function choose(x, list) { x.sets.forEach((s, j) => { if (!s.ok && list[j]) s.kg = s.pre = list[j].kg; }); }
