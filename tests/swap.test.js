import test from 'node:test';
import assert from 'node:assert/strict';
import { MUSCLES, EQUIPMENT } from '../src/data/exercises.js';
import { kitOf, noGear } from '../src/data/kit.js';
import { buildPlan } from '../src/logic/plan.js';
import { swapsFor, swapIn, find } from '../src/logic/swap.js';
import { saved } from '../src/logic/sim.js';
const workout = (items) => ({ ex: items.map((x) => ({ ...x, target: `${x.sets} x ${x.reps}`, sets: Array.from({ length: x.sets }, () => ({ kg: null, reps: null })) })) });
const bench = () => workout([{ name: 'Barbell bench press', move: 'bench', group: 'chest', sets: 3, reps: '6-12', rest: 90 }, { name: 'Lat pulldown', move: 'pullup', group: 'back', sets: 3, reps: '6-12', rest: 60 }]);
const pickOf = (w, i, name) => swapsFor(w, i, 'taken').find((e) => e.name === name);

test('every gym exercise says what it needs', () => { for (const m of Object.values(MUSCLES)) for (const e of m.gym) assert.ok(kitOf(e.name, 'gym').length, e.name); });
test('every exercise in every plan has a swap for the same muscle, or one that works it too', () => {
  for (const days of [2, 3, 4, 5, 6]) for (const equip of Object.keys(EQUIPMENT)) for (const s of buildPlan({ days, equip, goal: 'gain', focus: [] })) { const w = workout(s.items); w.ex.forEach((x, i) => { for (const why of ['taken', 'none']) {
    const l = swapsFor(w, i, why, equip), busy = find(x).kit[0]; assert.ok(l.length, `${x.name} ${why} ${equip}`); assert.ok(!l.some((e) => w.ex.some((y) => y.name === e.name)), x.name);
    if (why === 'none') assert.ok(l.every((e) => noGear(e.kit)), x.name); else if (equip === 'gym' && busy) assert.ok(!l.some((e) => e.kit.includes(busy)), x.name); if (equip === 'body') assert.ok(l.every((e) => e.tier === 'body')); if (equip === 'db') assert.ok(l.every((e) => e.tier !== 'gym'));
  } }); }
});
test('the closest move comes first', () => { assert.equal(swapsFor(bench(), 0, 'taken')[0].move, 'bench'); assert.equal(swapsFor(bench(), 0, 'none')[0].name, 'Push-up'); });
test('a swap before any set replaces the exercise, with its own last weights and a fitting goal', () => {
  const w = bench(); assert.equal(swapIn(w, 0, pickOf(w, 0, 'Dumbbell bench press'), (x, n) => { assert.equal(x.target, '3 x 6-12'); return [20, 22, 22].slice(0, n).map((kg) => ({ kg, reps: null })); }), 0);
  assert.deepEqual(w.ex.map((x) => x.name), ['Dumbbell bench press', 'Lat pulldown']); assert.deepEqual(w.ex[0].sets.map((s) => s.kg), [20, 22, 22]); assert.equal(w.ex[0].target, '3 x 6-12'); assert.equal(w.ex[0].rest, 90);
  swapIn(w, 0, pickOf(w, 0, 'Push-up')); assert.equal(w.ex[0].target, '3 x 8-15'); assert.equal(w.ex[0].sets[0].kg, null);
});
test('sets already done are logged under the exercise they were done with, and swapping back joins them up', () => {
  const w = bench(); Object.assign(w.ex[0].sets[0], { ok: true, kg: 80, reps: 8 }); w.sim = { step: 'rest', e: 0, j: 0, next: { e: 0, j: 1 }, end: 9 };
  swapIn(w, 0, pickOf(w, 0, 'Push-up')); assert.deepEqual(w.ex.map((x) => [x.name, x.sets.length, x.target, x.i]), [['Barbell bench press', 1, '1 x 6-12', 0], ['Push-up', 2, '2 x 8-15', 0], ['Lat pulldown', 3, '3 x 6-12', 1]]);
  assert.deepEqual(w.sim, { step: 'rest', e: 0, j: 0, next: { e: 1, j: 0 }, end: 9 }); Object.assign(w.ex[1].sets[0], { ok: true, reps: 12 });
  assert.deepEqual(saved(w).map((x) => [x.name, x.sets]), [['Barbell bench press', [{ kg: 80, reps: 8 }]], ['Push-up', [{ kg: 0, reps: 12 }]]]);
  w.sim = { step: 'set', e: 1, j: 1 }; swapIn(w, 1, pickOf(w, 1, 'Barbell bench press')); assert.deepEqual(w.ex.map((x) => [x.name, x.sets.length]), [['Barbell bench press', 2], ['Push-up', 1], ['Lat pulldown', 3]]); assert.deepEqual(w.sim, { step: 'set', e: 0, j: 1 }); assert.equal(w.ex[0].sets[1].kg, 80);
});
