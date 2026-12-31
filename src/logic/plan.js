import { MUSCLES } from '../data/exercises.js';
// Weekly sessions. Each entry lists muscles; the first ones get the bigger lifts.
const F = ['quads', 'chest', 'back', 'hamstrings', 'shoulders', 'abs'], F2 = ['glutes', 'back', 'shoulders', 'quads', 'chest', 'calves'], F3 = ['hamstrings', 'chest', 'back', 'glutes', 'biceps', 'triceps'];
const UP = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'traps'], LO = ['quads', 'hamstrings', 'glutes', 'calves', 'abs', 'lowerback'];
const PUSH = ['chest', 'shoulders', 'triceps', 'chest', 'shoulders', 'obliques'], PULL = ['back', 'traps', 'biceps', 'back', 'lowerback', 'forearms'];
const SPLITS = {
  2: [['Full body A', F, 1], ['Full body B', F2, 4]],
  3: [['Full body A', F, 1], ['Full body B', F2, 3], ['Full body C', F3, 5]],
  4: [['Upper A', UP, 1], ['Lower A', LO, 2], ['Upper B', ['back', 'chest', 'shoulders', 'triceps', 'biceps', 'forearms'], 4], ['Lower B', ['glutes', 'quads', 'hamstrings', 'calves', 'adductors', 'obliques'], 5]],
  5: [['Push', PUSH, 1], ['Pull', PULL, 2], ['Legs', LO, 3], ['Upper', UP, 5], ['Lower', ['glutes', 'quads', 'hamstrings', 'adductors', 'calves', 'abs'], 6]],
  6: [['Push A', PUSH, 1], ['Pull A', PULL, 2], ['Legs A', LO, 3], ['Push B', PUSH, 4], ['Pull B', PULL, 5], ['Legs B', ['glutes', 'quads', 'hamstrings', 'adductors', 'calves', 'abs'], 6]],
};
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REST = { strength: 150, gain: 90, recomp: 75, lose: 60 };
export function buildPlan({ days, equip, goal, focus = [] }) {
  const used = {};
  return SPLITS[days].map(([name, muscles, day], di) => {
    const list = focus.length ? [...muscles, ...focus.filter((f) => !muscles.includes(f) && di % 2 === 0)].slice(0, 7) : muscles;
    const items = list.map((g, i) => {
      const pool = MUSCLES[g][equip].length ? MUSCLES[g][equip] : MUSCLES[g].body, n = used[g] || 0; used[g] = n + 1;
      const ex = pool[n % pool.length], extra = focus.includes(g) ? 1 : 0;
      const timed = /\d ?s|tap|as many/.test(ex.dose), each = /each/.test(ex.dose) ? ' each' : '';
      const sets = (i < 2 ? (goal === 'strength' ? 4 : 3) : i < 5 ? 3 : 2) + extra;
      const reps = timed ? ex.dose.split(' x ')[1] || ex.dose : equip === 'body' ? ex.dose.split(' x ')[1] : (goal === 'strength' && i < 2 ? '4-6' : i < 3 ? '6-12' : '10-15') + each;
      return { group: g, name: ex.name, move: ex.move, sets, reps, rest: i < 2 ? REST[goal] : Math.min(75, REST[goal]) };
    });
    const minutes = Math.round((6 + items.reduce((s, x) => s + x.sets * (0.75 + x.rest / 60), 0)) / 5) * 5;
    return { id: 'd' + di, name, day, items, minutes };
  });
}
export const weeklySets = (plan) => { const s = {}; for (const d of plan) for (const i of d.items) s[i.group] = (s[i.group] || 0) + i.sets; return s; };
// The four-week wave: three building weeks, then an easier one.
export const phase = (week) => [['Learn', 'Stop with 3 reps left in the tank.'], ['Build', 'Add a rep or a little weight to each lift.'], ['Push', 'Finish with 1 or 2 reps left.'], ['Ease off', 'Do half the sets and recover.']][(week - 1) % 4];
