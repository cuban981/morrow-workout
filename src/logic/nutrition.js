// Energy, body-fat and projection estimates. All values are population averages, never a promise for one person.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ACTIVITY = { low: ['Mostly sitting', 1.3], some: ['On my feet some of the day', 1.42], high: ['Physical job', 1.6] };
export const GOALS = {
  recomp: { name: 'Leaner and stronger', kcal: -0.12, note: 'A small deficit with plenty of protein.' },
  lose: { name: 'Lose fat', kcal: -0.2, note: 'About 0.5% of body weight a week.' },
  gain: { name: 'Build muscle', kcal: 0.08, note: 'A small surplus, so most of the gain is muscle.' },
  strength: { name: 'Get stronger', kcal: 0, note: 'Eat at maintenance and lift heavier.' },
};
// Mifflin-St Jeor resting energy
export const resting = ({ sex, weight, height, age }) => 10 * weight + 6.25 * height - 5 * age + (sex === 'female' ? -161 : 5);
export const maintenance = (p, days) => resting(p) * ACTIVITY[p.activity || 'some'][1] + (days * 60 * 5 * (p.weight / 75)) / 7;
export function targets(p, plan) {
  const tdee = maintenance(p, plan.days), floor = p.sex === 'female' ? 1200 : 1500;
  const kcal = Math.max(floor, Math.round((tdee * (1 + GOALS[plan.goal].kcal)) / 10) * 10);
  const lean = p.weight * (1 - bodyFat(p) / 100);
  const protein = Math.round(clamp(lean * 2.3, p.weight * 1.4, p.weight * 2.2)), fat = Math.round((kcal * 0.28) / 9);
  return { tdee: Math.round(tdee), kcal, protein, fat, carbs: Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)), floored: kcal === floor };
}
// US Navy tape method blended with a BMI-based estimate, or the latter alone when a girth is missing.
export function bodyFat({ sex, height, weight, age = 30, m = {} }) {
  const bmi = 1.2 * (weight / (height / 100) ** 2) + 0.23 * age - (sex === 'female' ? 5.4 : 16.2); let bf;
  if (m.neck && m.waist && (sex !== 'female' || m.hips)) {
    const L = Math.log10;
    bf = sex === 'female' ? 495 / (1.29579 - 0.35004 * L(m.waist + m.hips - m.neck) + 0.221 * L(height)) - 450 : 495 / (1.0324 - 0.19077 * L(m.waist - m.neck) + 0.15456 * L(height)) - 450;
  }
  // Neck and waist readings a little off swing the tape method a lot, so it is steadied by the height and weight estimate.
  bf = Number.isFinite(bf) ? clamp(bf * 0.7 + bmi * 0.3, bmi - 9, bmi + 9) : bmi;
  return clamp(bf, sex === 'female' ? 11 : 4, 60);
}
// How clearly muscle shows, 0..1
export const definition = (bf, sex, muscle = 0.5) => clamp((((sex === 'female' ? 33 : 25) - bf) / (sex === 'female' ? 18 : 17)) * (0.75 + muscle * 0.45), 0.06, 1);

// Projection. Lean gain is anchored to a pooled mean of about 1.5 kg over about 10 weeks for men who lift
// (Benito et al. 2020, PMC7068252). Women are scaled by typical lean mass. Gains slow with time and experience.
const LEVEL = { new: 1.15, some: 0.85, lots: 0.45 };
export function project(p, plan, sets) {
  const { weeks, days, goal } = plan, t = targets(p, plan), bf = bodyFat(p), fat0 = (p.weight * bf) / 100, lean0 = p.weight - fat0;
  const volume = clamp(days / 3, 0.6, 1.2), mode = { recomp: 0.7, lose: 0.4, gain: 1.1, strength: 0.8 }[goal];
  const age = clamp(1 - (p.age - 40) * 0.008, 0.65, 1), curve = 16 * (1 - Math.exp(-weeks / 16)) / (16 * (1 - Math.exp(-10 / 16)));
  const dLean = 1.5 * (lean0 / 62) * LEVEL[p.level || 'new'] * volume * mode * age * curve;
  const perWeek = clamp(((t.tdee - t.kcal) * 7) / 7700, -0.35, p.weight * 0.008);
  const minFat = (lean0 * (p.sex === 'female' ? 0.18 : 0.09)) / (1 - (p.sex === 'female' ? 0.18 : 0.09));
  const bonus = goal === 'strength' ? weeks * 0.03 : 0;
  const fat1 = perWeek > 0 || bonus ? Math.max(Math.min(fat0, minFat), fat0 - (perWeek * 0.88 + bonus) * weeks) : fat0 - perWeek * weeks * 0.45;
  const dFat = fat1 - fat0, weight = p.weight + dLean + dFat, h = p.height / 177, m = p.m, out = {};
  // girth change per kg: fat by site, lean by share of weekly sets for that area
  const fem = p.sex === 'female';
  const perFat = fem ? { neck: 0.13, chest: 0.72, waist: 0.95, hips: 0.85, arm: 0.3, thigh: 0.55, calf: 0.17 } : { neck: 0.18, chest: 0.6, waist: 1.02, hips: 0.62, arm: 0.2, thigh: 0.36, calf: 0.12 };
  const perLean = { neck: 0.12, chest: 1.0, waist: 0.05, hips: 0.45, arm: 0.62, thigh: 0.75, calf: 0.25 };
  const share = (gs) => { if (!sets) return 1; const all = Object.values(sets), avg = all.reduce((a, b) => a + b, 0) / Math.max(1, all.length); return clamp(gs.reduce((a, g) => a + (sets[g] || 0), 0) / gs.length / (avg || 1), 0.35, 1.7); };
  const area = { neck: ['traps'], chest: ['chest', 'back'], waist: ['abs'], hips: ['glutes'], arm: ['biceps', 'triceps'], thigh: ['quads', 'hamstrings'], calf: ['calves'] };
  for (const k in perFat) if (m[k]) out[k] = m[k] + (perFat[k] * dFat + perLean[k] * share(area[k]) * dLean) / h;
  if (m.shoulders) out.shoulders = m.shoulders;
  const bf1 = (fat1 / weight) * 100;
  return { m: out, weight, bf0: bf, bf1, dLean, dFat, weeks, range: [0.5, 1.5] };
}
