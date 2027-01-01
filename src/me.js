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
  const p = { ...STARTER, ...profile() }, pl = { ...STARTER_PLAN, ...plan() }, k = JSON.stringify([p, pl], (n, v) => (n === 'rest' ? undefined : v)); // rest lengths don't change the body
  if (k === key) return last; key = k;
  const typical = model.typical(p), given = Object.fromEntries(MEASURES.concat('shoulders').filter((n) => p.m?.[n]).map((n) => [n, p.m[n]]));
  const real = Object.keys(given).length >= 3;
  // A scan keeps the shape it found. Older scans only kept sizes, which are less certain than a tape.
  const old = p.source === 'scan' && !p.shape, sigma = old ? 0.07 : p.source === 'scan' ? 0.03 : 0.02;
  const fit = real ? model.fit({ ...p, girths: given, sigma, start: p.shape || null }) : typical;
  const m = real ? { ...model.measure(model.shape(fit), p.sex, p.height), ...(old ? {} : given) } : typical.m;
  const now = model.shape(fit), sets = pl.sessions && weeklySets(pl.sessions), pr = project({ ...p, m }, pl, sets);
  const later = model.fit({ ...p, weight: pr.weight, girths: pr.m, sigma: 0.015, start: fit, muscle: Math.min(1, fit.muscle + Math.max(0, pr.dLean) * 0.055) });
  last = { p, pl, m, real, now, later: model.shape(later), pr, bf: bodyFat({ ...p, m }), defNow: definition(pr.bf0, p.sex, fit.muscle), defLater: definition(pr.bf1, p.sex, later.muscle), mass: model.mass(now, p.height, p.sex), targets: targets({ ...p, m }, pl) };
  return last;
}
