// The sample people shown to anyone who isn't signed in. Everything here is made up.
import { buildPlan } from './logic/plan.js';
import { FOODS } from './data/foods.js';

const DAY = 864e5, WEEKS = 5;
const PEOPLE = {
  male: { profile: { sex: 'male', age: 30, height: 177, weight: 80, activity: 'some', level: 'new', source: 'sample', m: { neck: 38.5, chest: 102, waist: 86, hips: 98, arm: 33.5, thigh: 57, calf: 38 } }, look: { hairStyle: 'swept', beard: 'stubble' }, strong: 1 },
  female: { profile: { sex: 'female', age: 29, height: 166, weight: 62, activity: 'some', level: 'new', source: 'sample', m: { neck: 31.5, chest: 89, waist: 72, hips: 98, arm: 26.5, thigh: 56, calf: 35, shoulders: 32 }, shape: { sex: 'female', muscle: 0.3, weight: 0.5, local: { shoulders: -0.55, neck: -0.5, arm: -0.35, forearm: -0.4, calf: -0.25, waist: -0.4, vshape: -0.2, hipW: 0.1, bust: 0.35 } } }, look: { hairStyle: 'wavy', hair: '#3b2618', skin: '#dba983' }, strong: 0.5 },
};
// starting weights in kg for the sample man; lifts that aren't listed use the last value
const LIFTS = { 'Dumbbell bench press': 18, 'Bent-over row': 18, 'Dumbbell shoulder press': 12, 'Dumbbell curl': 10, 'Goblet squat': 20, 'Romanian deadlift': 20, 'Weighted hip thrust': 24, 'Dumbbell calf raise': 18, 'One-arm row': 18, 'Dumbbell fly': 10, 'Side raise': 6, 'Reverse lunge': 12, 'Split squat': 12, 'Dumbbell shrug': 20, other: 8 };
const BREAKFAST = [['Greek yogurt, plain nonfat', 1], ['Oats', 1], ['Berries', 1]];

export const stamp = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function sample(sex = 'male', now = Date.now()) {
  const { profile, look, strong } = PEOPLE[sex], choice = { goal: 'recomp', days: 4, equip: 'db', weeks: 12, focus: [] }, sessions = buildPlan(choice), v = (x) => ({ t: now, v: structuredClone(x) });
  const logs = {}, body = {}, noon = new Date(now).setHours(12, 0, 0, 0), kg = (n) => Math.max(2, Math.round(n / 2) * 2);
  for (let ago = WEEKS * 7; ago > 0; ago--) {
    const at = new Date(noon); at.setDate(at.getDate() - ago); const s = sessions.find((x) => x.day === at.getDay()), w = Math.floor((WEEKS * 7 - ago) / 7);
    if (ago % 7 === 0) body[stamp(at)] = { at: +at, t: now, kg: +(profile.weight + ago * 0.045 + (w % 2) * 0.2).toFixed(1), m: { waist: +(profile.m.waist + ago * 0.05).toFixed(1) } };
    if (s && ago !== 12) logs['demo' + ago] = { at: +at, t: now, sid: s.id, name: s.name, min: s.minutes + (ago % 3) * 2, ex: s.items.map((x) => ({ name: x.name, group: x.group, sets: Array.from({ length: x.sets }, (_, j) => ({ kg: kg((LIFTS[x.name] || LIFTS.other) * strong * (1 + w * 0.05)), reps: (parseInt(x.reps) || 8) + Math.max(0, 3 - j) })) })) };
  }
  body[stamp(now)] = { at: now, t: now, kg: profile.weight, m: { ...profile.m } };
  const meals = { [stamp(now)]: { at: now, t: now, items: BREAKFAST.map(([name, n]) => ({ f: FOODS.find((f) => f.name === name).id, w: 'b', n })) } };
  return { profile: v(profile), plan: v({ ...choice, sessions, startedAt: now - WEEKS * 7 * DAY - 36e5 }), look: v(look), logs, body, meals, local: {} };
}
