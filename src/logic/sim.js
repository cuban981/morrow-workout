// The order of a guided workout. `w` is the workout in progress: { ex: [{ rest, target, sets: [{ ok, reps, kg }] }] }.
export const REST_MAX = 600;
const open = (x) => x.sets.findIndex((s) => !s.ok);
// Next set to do from exercise e: finish this exercise, then move down the routine. null means the end was reached.
export function nextUp(w, e) { for (let i = e; i < w.ex.length; i++) { const j = open(w.ex[i]); if (j >= 0) return { e: i, j }; } return null; }
export const firstUp = (w) => { const last = w.ex.reduce((a, x, i) => (x.sets.some((s) => s.ok) ? i : a), 0); return nextUp(w, last) || nextUp(w, 0); };
export const setRest = (sec, by) => Math.min(REST_MAX, Math.max(0, sec + by));
export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const goal = (target) => String(target).split(' x ').pop();
// Sets measured in seconds: { lo, hi, each }, or null for sets counted in reps.
export function timed(target) { const m = goal(target).match(/^(\d+)(?:-(\d+))? s\b/); return m && { lo: +m[1], hi: +(m[2] || m[1]), each: /each/.test(target) }; }
export const saved = (w) => w.ex.map((x) => ({ name: x.name, group: x.group, aim: goal(x.target), sets: x.sets.filter((s) => s.ok).map(({ kg, reps }) => ({ kg: kg || 0, reps: reps || 0 })) })).filter((x) => x.sets.length);
