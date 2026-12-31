import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BodyModel } from '../src/body/model.js';
import { POSES } from '../src/body/poses.js';
import { MUSCLES, EQUIPMENT } from '../src/data/exercises.js';
import { buildPlan, weeklySets } from '../src/logic/plan.js';
import { project, targets, bodyFat, GOALS } from '../src/logic/nutrition.js';
import { ellipse, span, extent } from '../src/scan/measure.js';

const dir = new URL('../public/assets/', import.meta.url), bin = fs.readFileSync(new URL('body.bin', dir));
const model = new BodyModel(JSON.parse(fs.readFileSync(new URL('body.json', dir))), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const man = { sex: 'male', age: 34, height: 178, weight: 89, activity: 'some', level: 'new', m: { neck: 39.4, chest: 104, waist: 95, hips: 103, arm: 33.5, thigh: 58.4, calf: 38 } };
const woman = { sex: 'female', age: 30, height: 165, weight: 66, activity: 'some', level: 'new', m: { neck: 32, chest: 92, waist: 75, hips: 101, arm: 28.5, thigh: 58, calf: 36.5 } };

test('figure matches the measurements it is given', () => {
  for (const p of [man, woman]) { const got = model.measure(model.shape(model.solve(p.m, p)), p.sex, p.height); for (const k in p.m) assert.ok(Math.abs(got[k] - p.m[k]) < p.m[k] * 0.02, `${p.sex} ${k}: ${got[k]} vs ${p.m[k]}`); }
});
test('typical body weighs what the person weighs', () => { for (const w of [60, 80, 105]) { const t = model.typical({ sex: 'male', height: 178, weight: w }); assert.ok(Math.abs(model.mass(model.shape(t), 178) - w) < 3, `${w}`); } });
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
test('silhouette helpers', () => { const w = 100, h = 200, mask = new Float32Array(w * h); for (let y = 20; y < 180; y++) for (let x = 30; x < 70; x++) mask[y * w + x] = 1; const v = { mask, w, h }; assert.deepEqual(extent(v), [20, 180]); assert.ok(Math.abs(span(v, { x: 50, y: 100 }, 1, 0) - 40) < 1.1); assert.ok(Math.abs(ellipse(10, 10) - Math.PI * 10) < 1e-6); });
