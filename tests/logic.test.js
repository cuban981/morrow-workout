import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BodyModel } from '../src/body/model.js';
import { POSES } from '../src/body/poses.js';
import { MUSCLES, EQUIPMENT } from '../src/data/exercises.js';
import { buildPlan, weeklySets } from '../src/logic/plan.js';
import { project, targets, bodyFat, GOALS } from '../src/logic/nutrition.js';
import { reach } from '../src/scan/measure.js';
import { findCamera } from '../src/scan/measure.js';
import { look } from '../src/scan/vision.js';
import { nameHair, nameBeard } from '../src/scan/head.js';
import { HAIR, HAIR_GROUPS, BEARD, BEARDS } from '../src/body/styles.js';
import { DISHES, search, total } from '../src/data/dishes.js';

const dir = new URL('../public/assets/', import.meta.url), bin = fs.readFileSync(new URL('body.bin', dir));
const model = new BodyModel(JSON.parse(fs.readFileSync(new URL('body.json', dir))), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const man = { sex: 'male', age: 34, height: 178, weight: 89, activity: 'some', level: 'new', m: { neck: 39.4, chest: 104, waist: 95, hips: 103, arm: 33.5, thigh: 58.4, calf: 38 } };
const woman = { sex: 'female', age: 30, height: 165, weight: 66, activity: 'some', level: 'new', m: { neck: 32, chest: 92, waist: 75, hips: 101, arm: 28.5, thigh: 58, calf: 36.5 } };

test('figure matches the measurements it is given', () => {
  for (const p of [man, woman]) { const got = model.measure(model.shape(model.fit({ ...p, girths: p.m })), p.sex, p.height); for (const k in p.m) assert.ok(Math.abs(got[k] - p.m[k]) < p.m[k] * 0.035, `${p.sex} ${k}: ${got[k]} vs ${p.m[k]}`); }
});
test('typical body weighs what the person weighs', () => { for (const w of [60, 80, 105]) { const t = model.typical({ sex: 'male', height: 178, weight: w }); assert.ok(Math.abs(model.mass(model.shape(t), 178) - w) < 3, `${w}`); } });
test('a typical woman has the sizes of real women of her height and weight', () => { // ANSUR II averages: height, weight, chest, hips, calf
  for (const [h, w, chest, hips, calf] of [[160, 55, 86, 93.5, 34.5], [165, 65, 92, 100, 36.6], [168, 80, 101.7, 109.6, 39.7]]) {
    const { m, ...p } = model.typical({ sex: 'female', height: h, weight: w });
    assert.ok(Math.abs(model.mass(model.shape(p), h, 'female') - w) < 2, `mass ${w}`);
    for (const [k, real] of Object.entries({ chest, hips, calf })) assert.ok(Math.abs(m[k] / real - 1) < 0.05, `${k} ${m[k]} at ${h}/${w}`);
  }
});
test('projection moves the right way and stays realistic', () => {
  for (const p of [man, woman]) for (const goal of Object.keys(GOALS)) for (const weeks of [8, 24]) {
    const pl = { goal, days: 4, weeks, equip: 'gym', focus: [] }, r = project(p, pl, weeklySets(buildPlan(pl)));
    assert.ok(r.dLean > 0 && r.dLean < 6, `${goal} lean ${r.dLean}`); assert.ok(r.bf1 >= 8, 'body fat floor'); assert.ok(Math.abs(r.weight - p.weight) / weeks < p.weight * 0.0101, 'weekly rate');
    if (goal === 'lose') assert.ok(r.m.waist < p.m.waist && r.weight < p.weight); if (goal === 'gain') assert.ok(r.m.arm > p.m.arm);
  }
});
test('calorie targets are sane', () => { const t = targets(man, { goal: 'lose', days: 4 }); assert.ok(t.kcal > 1500 && t.kcal < t.tdee); assert.ok(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) < 20); assert.ok(bodyFat(man) > 15 && bodyFat(man) < 30); });
test('every plan is complete and every move exists', () => {
  for (const m of Object.values(MUSCLES)) for (const e of [...m.warm, ...m.stretch, ...m.body, ...m.db, ...m.gym]) assert.ok(POSES[e.move], e.move);
  for (const days of [2, 3, 4, 5, 6]) for (const equip of Object.keys(EQUIPMENT)) for (const goal of Object.keys(GOALS)) { const p = buildPlan({ days, equip, goal, focus: ['chest', 'calves'] }); assert.equal(p.length, days); for (const s of p) { assert.equal(new Set(s.items.map((i) => i.name + i.group)).size, s.items.length, `${s.name} ${equip} repeats`); for (const i of s.items) assert.ok(i.reps && i.sets, JSON.stringify(i)); } }
});
test('silhouette helpers', () => { const w = 100, h = 200, mask = new Float32Array(w * h); for (let y = 20; y < 180; y++) for (let x = 30; x < 70; x++) mask[y * w + x] = 1; const v = { mask, w, h }; assert.ok(Math.abs(reach(v, { x: 50, y: 100 }, 1, 0) + reach(v, { x: 50, y: 100 }, -1, 0) - 40) < 1.1); });
test('bad readings cannot distort the figure', () => {
  const p = { sex: 'male', height: 180, weight: 90 }, base = model.typical(p).m;
  for (const bad of [{ thigh: base.thigh * 1.35 }, { chest: base.chest * 1.3 }, { neck: base.neck * 1.6 }, { waist: base.waist * 0.7 }]) {
    const f = model.fit({ ...p, girths: { ...base, ...bad }, sigma: 0.04 }), got = model.measure(model.shape(f), p.sex, p.height), k = Object.keys(bad)[0];
    assert.ok(Math.abs(got[k] / base[k] - 1) < 0.12, `${k} ${got[k]} from ${base[k]}`); assert.ok(Math.abs(model.mass(model.shape(f), p.height) / p.weight - 1) < 0.08, k); for (const v of Object.values(f.local)) assert.ok(Math.abs(v) <= 1.3);
  }
});
test('an outline finds the body it came from, through shorts, a covering arm and a turned side view', () => {
  const truth = { sex: 'male', muscle: 0.4, weight: 0.72, local: { waist: 0.5, torsoW: 0.4, thigh: -0.3 } }, height = 176, P = model.shape(truth), [lo, hi] = model.extent(P), cm = height / (hi - lo), weight = model.mass(P, height), outline = [], yaw = 0.4;
  for (const [seg, fs] of [['torso', [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]], ['thigh', [0.3, 0.5, 0.7, 0.88]], ['shin', [0.2, 0.3, 0.5]]]) for (const f of fs) { const c = model.cut(P, model.levelY(P, seg, f), seg !== 'torso', yaw), shorts = (seg === 'thigh' && f < 0.8) || (seg === 'torso' && f > 0.85), arm = seg === 'torso' && f < 0.6; outline.push({ seg, f, yaw, w: c[0] * cm * (shorts ? 1.18 : 1), over: shorts ? 0.12 : 0, d: c[1] * cm * (arm ? 1.3 : shorts ? 1.15 : 1), overD: arm ? 0.06 : shorts ? 0.12 : 0 }); }
  const got = model.measure(model.shape(model.fit({ sex: 'male', height, weight, outline })), 'male', height), want = model.measure(P, 'male', height);
  for (const k of ['chest', 'waist', 'hips', 'thigh', 'calf']) assert.ok(Math.abs(got[k] / want[k] - 1) < (k === 'thigh' ? 0.08 : 0.05), `${k} ${got[k]} vs ${want[k]}`);
});
test('every food has believable values and its own id', () => {
  assert.equal(new Set(DISHES.map((d) => d.id)).size, DISHES.length);
  for (const d of DISHES) if (!['Beer', 'Wine'].includes(d.name)) assert.ok(Math.abs(d.p * 4 + d.c * 4 + d.f * 9 - d.kcal) <= Math.max(30, d.kcal * 0.12), `${d.name}: ${d.kcal}`); // alcohol has calories of its own
});
test('typed names find the right food', () => { assert.equal(search('crème')[0].name, 'Flan'); assert.equal(search('moros')[0].name, 'Black beans and rice'); assert.equal(search('white rice')[0].name, 'White rice, cooked'); assert.equal(search('').length, 0); });
test('a logged day adds up, with old foods, scanned dishes and typed ones', () => {
  const day = [{ f: 'f0', w: 'b', n: 2 }, { f: 'd-tacos', w: 'l', n: 1.5 }, { own: { name: 'Mine', serving: '1', kcal: 100, p: 5, c: 0, f: 0 }, w: 's', n: 1 }, { f: 'gone', w: 's', n: 1 }];
  assert.equal(total(day, 'kcal'), 143 * 2 + 720 + 100); assert.equal(total(day, 'p'), 26 + 41 + 5);
});
test('the food reader knows every food in the list, and nothing else', () => {
  const at = new URL('../public/food/', import.meta.url), info = JSON.parse(fs.readFileSync(new URL('names.json', at)));
  assert.deepEqual([...new Set(info.ids.filter(Boolean))].sort(), DISHES.map((d) => d.id).sort(), 'run tools/food_model.py after changing the food names');
  assert.equal(fs.statSync(new URL('names.bin', at)).size, info.ids.length * info.size);
});
import { nextUp, firstUp, setRest, timed, goal, saved } from '../src/logic/sim.js';
import { worked } from '../src/data/worked.js';
test('sim mode goes set by set, then on to the next exercise', () => {
  const w = { ex: [2, 1, 2].map((n, i) => ({ name: 'x' + i, group: 'chest', sets: Array.from({ length: n }, () => ({ ok: false })) })) }, order = [];
  for (let at = firstUp(w); at; at = nextUp(w, at.e)) { order.push(`${at.e}${at.j}`); w.ex[at.e].sets[at.j].ok = true; }
  assert.deepEqual(order, ['00', '01', '10', '20', '21']); assert.equal(firstUp(w), null);
  w.ex[0].sets[1].ok = false; assert.deepEqual(firstUp(w), { e: 0, j: 1 }); w.ex[2].sets[1].ok = false; assert.deepEqual(firstUp(w), { e: 2, j: 1 }); assert.equal(saved(w).length, 3);
});
test('rest length stays in range', () => { assert.equal(setRest(10, -15), 0); assert.equal(setRest(595, 15), 600); assert.equal(setRest(60, 15), 75); });
test('timed sets are told apart from counted ones', () => {
  assert.deepEqual(timed('3 x 20-60 s'), { lo: 20, hi: 60, each: false }); assert.deepEqual(timed('3 x 30 s each'), { lo: 30, hi: 30, each: true });
  for (const t of ['3 x 6-12', '3 x 20 taps', '3 x as many as you can', '3 x 8 each side']) assert.equal(timed(t), null, t); assert.equal(goal('3 x 6-12'), '6-12');
});
test('every exercise in a plan has muscles to highlight', () => { for (const [g, m] of Object.entries(MUSCLES)) for (const e of [...m.body, ...m.db, ...m.gym]) { const w = worked(e.move, g); assert.equal(w.main, g); for (const a of w.also) assert.ok(MUSCLES[a], a); } });
import { advise, aimFor, fill, carry, choose, onKeep } from '../src/logic/advice.js';
const LB = 2.20462, NOW = 1e12, DAY = 864e5, press = { name: 'Dumbbell bench press', group: 'chest', target: '3 x 6-12' };
const log = (days, x, sets, o = {}) => ({ at: NOW - days * DAY, ...o, ex: [{ name: x.name, sets: sets.map(([lb, reps]) => ({ kg: lb / LB, reps })) }] });
const ask = (x, logs, o = {}) => advise(x, 3, logs, { unit: 'lb', now: NOW, ...o }), lbs = (l) => l.map((s) => Math.round(s.kg * LB * 10) / 10);
test('weight goes up only after every set reaches the top of the range', () => {
  const up = ask(press, [log(3, press, [[50, 12], [50, 12], [50, 12]])]); assert.equal(up.kind, 'up'); assert.deepEqual(lbs(up.sets), [55, 55, 55]); assert.deepEqual(lbs(up.keep), [50, 50, 50]); assert.ok(up.sets.every((s) => s.reps >= 6 && s.reps < 12));
  const stay = ask(press, [log(3, press, [[50, 12], [50, 11], [50, 9]])]); assert.equal(stay.kind, 'reps'); assert.deepEqual(lbs(stay.sets), [50, 50, 50]); assert.deepEqual(stay.sets.map((s) => s.reps), [12, 12, 10]);
  assert.equal(ask(press, [log(3, press, [[50, 12]])]).kind, 'hold', 'one good set is not enough');
});
test('a big jump waits for two extra reps, and warm-up sets stay put', () => {
  const at = (r) => ask(press, [log(3, press, [[20, r], [20, r], [20, r]])]); assert.equal(at(12).kind, 'reps'); assert.equal(at(12).sets[0].reps, 13); assert.equal(at(14).kind, 'up');
  assert.deepEqual(lbs(ask(press, [log(3, press, [[30, 12], [60, 12], [60, 12]])]).sets), [30, 65, 65]);
});
test('steps fit the equipment', () => {
  const squat = { name: 'Barbell squat', group: 'quads', target: '3 x 6-12' }, s = (lb) => lbs(ask(squat, [log(3, squat, [[lb, 14], [lb, 14], [lb, 14]])]).sets)[0]; assert.equal(s(200), 210); assert.equal(s(60), 65); assert.equal(s(47), 50);
  const kg = advise(press, 3, [{ at: NOW - DAY, ex: [{ name: press.name, sets: [1, 2, 3].map(() => ({ kg: 22, reps: 12 })) }] }], { unit: 'kg', now: NOW }); assert.equal(kg.sets[0].kg, 24); assert.match(kg.title, /24 kg/);
});
test('missing twice, a long break and easy weeks all hold back', () => {
  const miss = (d) => log(d, press, [[50, 5], [50, 4], [50, 4]]); assert.equal(ask(press, [miss(3)]).kind, 'hold'); const down = ask(press, [miss(3), miss(6)]); assert.equal(down.kind, 'down'); assert.equal(lbs(down.sets)[0], 45);
  const good = (d, o) => log(d, press, [[50, 12], [50, 12], [50, 12]], o); assert.equal(ask(press, [good(30)]).kind, 'back'); assert.equal(lbs(ask(press, [good(30)]).sets)[0], 45); assert.equal(lbs(ask(press, [good(3)], { easy: true }).sets)[0], 50);
  assert.equal(ask(press, [log(3, press, [[50, 6]], { easy: true }), good(10)]).kind, 'up', 'an easy week does not undo progress');
});
test('exercises without weight get reps, time or a harder move', () => {
  const x = (name, target) => ({ name, group: 'abs', target }), a = (e, r) => ask(e, [log(3, e, [[0, r], [0, r], [0, r]])]);
  assert.equal(a(x('Push-up', '3 x 8-15'), 10).sets[0].reps, 11); assert.equal(a(x('Push-up', '3 x 8-15'), 15).kind, 'harder'); assert.equal(a(x('Pull-up', '3 x as many as you can'), 7).sets[0].reps, 8);
  assert.equal(a(x('Plank', '3 x 20-60 s'), 30).sets[0].reps, 35); assert.equal(ask(x('Push-up', '3 x 8-15'), []), null); assert.equal(ask(press, []).kind, 'first'); assert.equal(a(press, 12).kind, 'ask');
});
test('the same exercise trained for other reps keeps its own history', () => {
  const l = (d, aim, lb, r) => { const g = log(d, press, [[lb, r], [lb, r], [lb, r]]); g.ex[0].aim = aim; return g; }; assert.equal(lbs(ask(press, [l(2, '10-15', 40, 12), l(5, '6-12', 60, 8)]).sets)[0], 60);
});
test('a typed weight carries on, but never over another typed one', () => {
  const sets = fill([{ kg: 25 }, { kg: 25 }, { kg: 25 }]); sets[0].kg = 20; sets[0].ok = true; carry(sets, 0); assert.deepEqual(sets.map((s) => s.kg), [20, 20, 20]);
  sets[1].kg = 22; sets[2].kg = 30; sets[1].ok = true; carry(sets, 1); assert.equal(sets[2].kg, 30);
  const fresh = fill([{ kg: null }, { kg: null }]); fresh[0].kg = 10; fresh[0].ok = true; carry(fresh, 0); assert.equal(fresh[1].kg, 10);
});
test('keeping the old weight changes the aim with it', () => {
  const a = ask(press, [log(3, press, [[50, 12], [50, 12], [50, 12]])]), x = { sets: fill(a.sets) }; assert.equal(onKeep(x, a), false); assert.ok(aimFor(a, 0, x.sets[0].kg) < 12);
  choose(x, a.keep); assert.equal(onKeep(x, a), true); assert.equal(aimFor(a, 0, x.sets[0].kg), 12); assert.equal(aimFor(a, 0, 5), null);
});
test('every exercise in every plan gets advice after one workout', () => {
  for (const equip of Object.keys(EQUIPMENT)) for (const goal of Object.keys(GOALS)) for (const s of buildPlan({ days: 5, equip, goal })) for (const i of s.items) for (const r of [1, 5, 12, 60]) for (const lb of [0, 5, 45, 200]) {
    const x = { ...i, target: `${i.sets} x ${i.reps}` }, a = advise(x, i.sets, [log(3, x, [[lb, r], [lb, r]])], { now: NOW }); assert.ok(a.title && a.why && a.sets.length === i.sets, i.name); assert.doesNotMatch(a.title + a.why + a.last, /NaN|Infinity|undefined|null/, i.name); for (const q of a.sets) assert.ok(q.kg == null || q.kg >= 0);
  }
});
import { canMix } from '../src/ui/sound.js';
test('the app only makes sound where it can mix with other apps', () => {
  const ios = { userAgent: 'iPhone', audioSession: { type: 'auto' } }; assert.equal(canMix(ios), true); assert.equal(ios.audioSession.type, 'ambient');
  assert.equal(canMix({ userAgent: 'iPhone', audioSession: Object.freeze({ type: 'auto' }) }), false); assert.equal(canMix({ userAgent: 'iPhone' }), false); assert.equal(canMix({ userAgent: 'Android' }), false);
  assert.equal(canMix({ userAgent: 'Macintosh', maxTouchPoints: 5 }), false); assert.equal(canMix({ userAgent: 'Macintosh', maxTouchPoints: 0 }), true);
});

test('the scan works out where the phone was held, so the chest is not read too big', () => {
  const f = 720, h = 150, D = 210, t = 0.25, height = 170, c = Math.cos(t), s = Math.sin(t), row = (z) => 480 + (f * ((h - z) * c - D * s)) / (D * c + (h - z) * s);
  const lm = Array.from({ length: 33 }, () => ({ x: 360, y: 0, v: 1 })); [[2, 5, 0.935], [11, 12, 0.797], [23, 24, 0.505], [25, 26, 0.262], [27, 28, 0.052]].forEach(([a, b, z]) => { lm[a].y = lm[b].y = row(z * height); });
  const cam = findCamera({ w: 720, h: 960, lm }, 'front', height), real = (z) => (D * c + (h - z) * s) / f;
  for (const z of [10, 60, 110, 140]) assert.ok(Math.abs(cam.cm(row(z)) / real(z) - 1) < 0.04, `${z}: ${cam.cm(row(z)) / real(z)}`);
});
test('a dressed person is not read as their clothes', () => {
  const W = 200, H = 300, d = new Uint8ClampedArray(W * H * 4).fill(200), lm = Array.from({ length: 33 }, () => ({ x: 100, y: 40, v: 1 })), put = (i, x, y) => { lm[i].x = x; lm[i].y = y; };
  put(2, 104, 40); put(5, 96, 40); put(0, 100, 46); put(7, 112, 42); put(8, 88, 42); put(9, 103, 52); put(10, 97, 52); put(11, 130, 75); put(12, 70, 75); put(23, 115, 155); put(24, 85, 155); put(25, 115, 220); put(26, 85, 220); put(27, 115, 280); put(28, 85, 280);
  const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d.set([...c, 255], (y * W + x) * 4); }, skin = [150, 100, 76], r = { lm, w: W, h: H, mask: new Float32Array(W * H).fill(1) };
  fill(80, 25, 120, 62, skin); assert.equal(look(d, W, H, r).dressed, true); fill(60, 62, 140, 160, skin); assert.equal(look(d, W, H, r).dressed, false);
});

test('loose clothes never make the body fuller', () => {
  const who = { sex: 'female', height: 165, weight: 62 }, base = model.typical(who), P = model.shape(base), [lo, hi] = model.extent(P), cm = 165 / (hi - lo);
  const outline = [0.3, 0.45, 0.6, 0.75, 0.9].map((f) => { const c = model.cut(P, model.levelY(P, 'torso', f)); return { seg: 'torso', f, w: c[0] * cm + 8, d: c[1] * cm + 8, over: 0.002, overD: 0.002 }; });
  const got = model.measure(model.shape(model.fit({ ...who, outline })), 'female', 165);
  for (const k of ['chest', 'waist', 'hips']) assert.ok(got[k] / base.m[k] < 1.02, `${k} ${got[k]} from ${base.m[k]}`);
});

// Hair and facial hair naming, on made-up readings
const hairRead = (o) => ({ top: 1.1, low: 0, line: 0.62, temple: [0.5, 0.5], wide: [0.7, 0.7], eye: [0.7, 0.7], cheek: [0, 0], chin: [0, 0], neck: [0, 0], below: [0, 0], n: 200, color: [[20, 16, 14], [30, 24, 20], [60, 50, 40]], flow: 0.8, busy: 5, area: 0.5, ...o });
test('hair is named from length, curl and hairline', () => {
  const name = (o, low = 1.5, side = null, female = false) => nameHair(hairRead(o), side, low, female).hairStyle;
  assert.equal(name({ top: 0.9, line: 0.9, area: 0 }), 'bald'); assert.equal(name({ top: 0.9, wide: [0.66, 0.66] }), 'buzz');
  assert.match(name({ top: 1.4, flow: 0.3, wide: [1, 1] }), /^curly/); assert.equal(name({ top: 1.9, flow: 0.3, wide: [1.5, 1.5] }), 'afro');
  const long = { low: 1.3, cheek: [0.95, 0.95], chin: [0.95, 0.95], neck: [0.9, 0.9] }; assert.equal(name(long, -1.5), 'long'); assert.equal(name({ ...long, flow: 0.35 }, -1.5), 'waves'); assert.equal(name(long, 1), 'bob');
  assert.notEqual(name({ flow: 0.3 }, 0.5), 'waves', 'a beard below the cheeks is not long hair');
  assert.equal(nameHair({ none: true }, null, 9, false).hairStyle, 'none');
});
test('facial hair is named from where the face is darker and rougher', () => {
  const read = (d, t = 0.3) => ({ dark: { lip: 0.1, philtrum: 0.1, corner: 0.1, soul: 0.1, chin: 0.1, jaw: 0.5, burn: 0.4, ...d }, tex: Object.fromEntries(['lip', 'philtrum', 'corner', 'soul', 'chin', 'jaw', 'burn'].map((k) => [k, k in d ? t : 0])), grey: {}, sides: 2, under: 0.1, color: [30, 24, 20] }), name = (...a) => nameBeard([read(...a)]).beard;
  assert.equal(name({}), 'none'); assert.equal(name({ lip: 1 }), 'moustache'); assert.equal(name({ soul: 0.9, chin: 0.9 }), 'goatee'); assert.equal(name({ lip: 1, soul: 0.9, chin: 0.9 }), 'circle');
  assert.match(name({ lip: 1, soul: 1, chin: 1, jaw: 1.6, burn: 1.2 }), /short|full/); assert.match(name({ lip: 0.6, soul: 0.5, chin: 0.5, jaw: 0.9 }, 0.15), /stubble|shadow/); assert.equal(nameBeard([null, null]), null);
});
test('every hair and beard option has a style behind it', () => { for (const [, l] of HAIR_GROUPS) for (const [k] of l) assert.ok(HAIR[k], k); for (const [k] of BEARDS) assert.ok(BEARD[k], k); });
