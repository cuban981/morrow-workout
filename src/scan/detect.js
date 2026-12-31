// Runs the pose model on one small picture. Used inside the scan worker, or on the page if a worker can't start.
let pose;
export async function download(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); onBytes(b.length); return b; }
  const parts = [], rd = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const TOTAL = 19.6e6;
export async function prepare(at, module, progress) {
  if (pose) return;
  let got = 0; const tick = (n) => { got += n; progress(Math.min(0.99, got / TOTAL)); }, js = `${at}vision_wasm_${module ? 'module_' : ''}internal`;
  const [{ PoseLandmarker }, wasm, model] = await Promise.all([import('@mediapipe/tasks-vision'), download(js + '.wasm', tick), download(at + 'pose_landmarker_lite.task', tick)]);
  const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  try { pose = await PoseLandmarker.createFromOptions({ wasmLoaderPath: js + '.js', wasmBinaryPath: url }, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true }); }
  finally { URL.revokeObjectURL(url); }
  progress(1);
}
export function detect(image) {
  const r = pose.detect(image); if (!r.landmarks.length) { r.close?.(); return null; }
  const m = r.segmentationMasks[0], out = { mask: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height, lm: r.landmarks[0].map((p) => ({ x: p.x * m.width, y: p.y * m.height, v: p.visibility })) };
  r.close?.(); return out;
}
