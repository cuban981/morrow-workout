import { prepare, detect } from './detect.js';
let ready;
self.onmessage = async ({ data }) => {
  if (data.at) { ready = prepare(data.at, true, (p) => self.postMessage({ progress: p })); ready.then(() => self.postMessage({ ready: true }), (e) => self.postMessage({ failed: String(e?.message || e) })); return; }
  try { await ready; self.postMessage({ id: data.id, result: await detect(data.image) }); } catch (e) { self.postMessage({ id: data.id, error: String(e?.message || e) }); }
};
