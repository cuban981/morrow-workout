// Swapping an exercise during a workout. Only the workout in progress changes, never the program.
import { MUSCLES } from '../data/exercises.js';
import { kitOf, noGear, LIKE } from '../data/kit.js';
import { worked } from '../data/worked.js';
const TIERS = ['body', 'db', 'gym'], ALL = Object.entries(MUSCLES).flatMap(([group, m]) => TIERS.flatMap((tier) => m[tier].map((e) => ({ ...e, group, tier, kit: kitOf(e.name, tier) }))));
export const find = (x) => ALL.find((e) => e.name === x.name && e.group === x.group) || ALL.find((e) => e.name === x.name);
const like = (e) => LIKE[e.name] || e.move, own = (reps) => /\d ?s\b|tap|as many/.test(reps);
// Other exercises for the same muscle, closest first. `why` is 'taken' (skip whatever needs the same machine) or 'none' (nothing but things found at home).
export function swapsFor(w, i, why, equip = 'gym') {
  const x = w.ex[i], now = find(x) || { ...x, tier: equip, kit: [] }, busy = why === 'taken' && equip === 'gym' ? now.kit[0] : null, reach = why === 'none' ? 0 : TIERS.indexOf(equip);
  const used = new Set(w.ex.filter((y) => y === x || y.i == null || y.i !== x.i).map((y) => y.name)); // an exercise this one replaced can come back
  const ok = (e) => !used.has(e.name) && TIERS.indexOf(e.tier) <= Math.max(reach, 0) && !e.kit.includes(busy) && (why !== 'none' || noGear(e.kit));
  const far = (e) => (like(e) === like(now) ? 0 : 10) + Math.abs(TIERS.indexOf(e.tier) - TIERS.indexOf(now.tier)) + (why === 'none' ? e.kit.length * 0.5 : 0);
  const pool = ALL.filter((e) => e.group === x.group && ok(e));
  // Nothing left for this muscle: offer moves for another muscle that also work it.
  return (pool.length ? pool : ALL.filter((e) => e.group !== x.group && worked(e.move, e.group).also.includes(x.group) && ok(e)).filter((e, n, l) => l.findIndex((o) => o.name === e.name) === n)).map((e) => [far(e), e]).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
}
// Keep the planned rep range when it still fits; bodyweight, timed and max-effort moves use their own.
function repsFor(e, x) {
  const dose = e.dose.split(' x ').pop(), was = String(x.target).split(' x ').pop();
  return e.tier === 'body' || own(dose) || own(was) || find(x)?.tier === 'body' ? dose : was.replace(/ each.*/, '') + (/each/.test(dose) ? ' each' : '');
}
// Put exercise `e` in place of the sets still to do at `i`. Sets already done stay under the exercise they were done with.
// `start` gives the starting sets for the new exercise. Returns the new exercise's place in the workout.
export function swapIn(w, i, e, start = (_, n) => Array.from({ length: n }, () => ({ kg: null, reps: null }))) {
  const x = w.ex[i], left = x.sets.filter((s) => !s.ok), did = x.sets.filter((s) => s.ok), resting = w.sim?.step === 'rest' ? w.ex[w.sim.e] : null; if (!left.length) return i;
  w.ex.forEach((y, n) => { y.i ??= n; }); // each one's place in the program, which stays put when the list grows
  const count = (y) => { y.target = `${y.sets.length} x ${String(y.target).split(' x ').pop()}`; };
  let to = w.ex.find((y) => y !== x && y.i === x.i && y.name === e.name);
  if (to) { const kg = to.sets.at(-1)?.kg ?? null; to.sets.push(...left.map(() => ({ kg, pre: kg, reps: null }))); }
  else { to = { name: e.name, move: e.move, group: e.group, rest: x.rest, target: `${left.length} x ${repsFor(e, x)}`, i: x.i }; to.sets = start(to, left.length); w.ex.splice(i + 1, 0, to); }
  count(to); x.sets = did; if (did.length) count(x); else w.ex.splice(w.ex.indexOf(x), 1);
  const at = w.ex.indexOf(to);
  if (w.sim) w.sim = resting ? { ...w.sim, e: w.ex.indexOf(resting), next: { e: at, j: to.sets.findIndex((s) => !s.ok) } } : { step: 'set', e: at, j: to.sets.findIndex((s) => !s.ok) };
  return at;
}
