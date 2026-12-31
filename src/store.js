// Everything the app remembers. Lives in this browser, and is what sync sends to the person's own account.
// Settings sections: newest edit wins. Collections: merged entry by entry, so two devices can both add things.
const KEY = 'morrow.v1';
export const SETTINGS = ['profile', 'plan', 'look'], COLLECTIONS = ['logs', 'body', 'meals'];
const blank = () => ({ profile: { t: 0, v: null }, plan: { t: 0, v: null }, look: { t: 0, v: {} }, logs: {}, body: {}, meals: {}, local: {} });
let data = blank(), persisted = true;
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) data = { ...blank(), ...s }; } catch { persisted = false; }
const subs = new Set();
function save(section, remote) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); persisted = true; } catch { persisted = false; }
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
  clear() { const o = data.local.device; data = blank(); data.local.device = o; save('all', true); },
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
