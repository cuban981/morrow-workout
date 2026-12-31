// Joins the person's profile, plan and the 3D model into "now" and "later" bodies.
import { store } from './store.js';
import { project, bodyFat, definition, targets } from './logic/nutrition.js';
import { weeklySets } from './logic/plan.js';
import { MEASURES } from './body/model.js';
export const STARTER = { sex: 'male', age: 30, height: 177, weight: 80, activity: 'some', level: 'new', m: {} };
export const STARTER_PLAN = { goal: 'recomp', days: 4, equip: 'db', weeks: 12, focus: [] };
export const profile = () => store.get('profile'), plan = () => store.get('plan');
export const week = (p = plan()) => (p?.startedAt ? Math.max(1, Math.floor((Date.now() - p.startedAt) / 6048e5) + 1) : 1);
let last, key;
export function bodies(model) {
  const p = { ...STARTER, ...profile() }, pl = { ...STARTER_PLAN, ...plan() }, k = JSON.stringify([p, pl]);
  if (k === key) return last; key = k;
  const typical = model.typical(p), given = Object.fromEntries(MEASURES.concat('shoulders').filter((n) => p.m?.[n]).map((n) => [n, p.m[n]]));
  const real = Object.keys(given).length >= 3, m = { ...typical.m, ...given };
  const fit = real ? model.solve(m, p) : typical;
  const now = model.shape(fit), sets = pl.sessions && weeklySets(pl.sessions), pr = project({ ...p, m }, pl, sets);
  const later = model.solve(pr.m, { ...p, muscle: Math.min(1, fit.muscle + Math.max(0, pr.dLean) * 0.055), weight: fit.weight, start: fit.local });
  last = { p, pl, m, real, now, later: model.shape(later), pr, bf: bodyFat({ ...p, m }), defNow: definition(pr.bf0, p.sex, fit.muscle), defLater: definition(pr.bf1, p.sex, later.muscle), mass: model.mass(now, p.height), targets: targets({ ...p, m }, pl) };
  return last;
}
