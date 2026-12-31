// Everything the app remembers. Lives in this browser, and is what sync sends to the person's own account.
// Each account has its own saved copy here, and it is only opened while that account is signed in.
// Signed out, the store holds a made-up sample person (the demo). Changes to it last until the tab is closed and never reach an account.
import { firebaseConfig } from './config.js';
import { sample } from './demo.js';
// Settings sections: newest edit wins. Collections: merged entry by entry, so two devices can both add things.
const OLD = 'morrow.v1', own = (id) => `morrow.u.${id}`; // OLD holds what was saved before accounts, or everything when accounts are off
export const SETTINGS = ['profile', 'plan', 'look'], COLLECTIONS = ['logs', 'body', 'meals'];
const blank = () => ({ profile: { t: 0, v: null }, plan: { t: 0, v: null }, look: { t: 0, v: {} }, logs: {}, body: {}, meals: {}, local: {} });
let persisted = true, key = firebaseConfig ? null : OLD;
const read = (k) => { try { const s = JSON.parse(localStorage.getItem(k)); return s && { ...blank(), ...s }; } catch { return null; } };
const drop = (k) => { try { localStorage.removeItem(k); } catch { /* storage is blocked */ } };
const join = (a, b) => { for (const k of [...SETTINGS, ...COLLECTIONS]) a[k] = merge(k, a[k], b[k]); return a; };
let data = (key && read(key)) || blank();
const DEMO = 'morrow.demo'; let demo = null; // { sex, male, female }: each sample person keeps their own changes
const keepDemo = () => { try { demo ? sessionStorage.setItem(DEMO, JSON.stringify(demo)) : sessionStorage.removeItem(DEMO); } catch { /* storage is blocked */ } };
const openDemo = (sex) => { if (!demo) try { demo = JSON.parse(sessionStorage.getItem(DEMO)); } catch { /* start afresh */ } demo ||= {}; demo.sex = sex || demo.sex || 'male'; key = null; data = demo[demo.sex] ||= sample(demo.sex); keepDemo(); save('all', true); };
const subs = new Set();
function save(section, remote) {
  if (key) try { localStorage.setItem(key, JSON.stringify(data)); persisted = true; } catch { persisted = false; }
  if (demo) keepDemo();
  for (const f of subs) f(section, remote);
}
export const store = {
  get persisted() { return persisted; },
  onChange: (f) => (subs.add(f), () => subs.delete(f)),
  get: (k) => data[k].v,
  set(k, v) { data[k] = { t: Date.now(), v }; save(k); },
  list: (k) => Object.entries(data[k]).filter(([, e]) => !e.del).map(([id, e]) => ({ id, ...e })).sort((a, b) => (a.at || 0) - (b.at || 0)),
  item: (k, id) => (data[k][id] && !data[k][id].del ? data[k][id] : null),
  put(k, id, v) { data[k][id] = { ...v, t: Date.now() }; save(k); return id; },
  remove(k, id) { data[k][id] = { t: Date.now(), del: true }; save(k); },
  local: (k, v) => (v === undefined ? data.local[k] : ((data.local[k] = v), save('local'))),
  raw: (k) => data[k],
  merge(k, remote) { const m = merge(k, data[k], remote); if (JSON.stringify(m) !== JSON.stringify(data[k])) { data[k] = m; save(k, true); } return m; },
  open(id) {
    demo = null; keepDemo(); key = own(id); data = read(key) || blank(); const old = read(OLD);
    if (old?.local.owner === id) { const { owner, ...local } = old.local; join(data, old); data.local = { ...local, ...data.local }; }
    save('all', true); if (old?.local.owner === id && persisted) drop(OLD);
  },
  close: () => openDemo(),
  get demo() { return demo?.sex || null; },
  showSample: (sex) => { if (demo) openDemo(sex); },
  forget(id) { if (key === own(id)) store.close(); drop(own(id)); },
  // Saved here before accounts existed, and not yet tied to anyone. Only the person can say it is theirs.
  get unclaimed() { const o = key && key !== OLD && read(OLD); return !!o && !o.local.owner && !!(o.profile.v || o.plan.v || COLLECTIONS.some((k) => Object.keys(o[k]).length)); },
  claim() { if (!store.unclaimed) return; const o = read(OLD); join(data, o); data.local = { ...o.local, ...data.local, declined: undefined }; [...SETTINGS, ...COLLECTIONS].forEach((k) => save(k)); if (persisted) drop(OLD); },
  export: () => JSON.stringify({ app: 'morrow', v: 1, ...data, local: undefined }, null, 1),
  import(text) { const d = JSON.parse(text); if (d.app !== 'morrow') throw new Error('Not a Morrow backup'); for (const k of [...SETTINGS, ...COLLECTIONS]) if (d[k]) { data[k] = merge(k, data[k], d[k]); save(k); } },
};
export function merge(k, a, b) {
  if (!b) return a;
  if (SETTINGS.includes(k)) return b.t > a.t ? b : a;
  const out = { ...a };
  for (const [id, e] of Object.entries(b)) if (!out[id] || e.t > out[id].t) out[id] = e;
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => (x < y ? -1 : 1)));
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
