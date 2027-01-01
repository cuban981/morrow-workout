// Runs the pose model on one small picture. Used inside the scan worker, or on the page if a worker can't start.
let pose, face, hair;
export async function download(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); onBytes(b.length); return b; }
  const parts = [], rd = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const TOTAL = 24.1e6;
export async function prepare(at, module, progress) {
  if (pose) return;
  let got = 0; const tick = (n) => { got += n; progress(Math.min(0.99, got / TOTAL)); }, js = `${at}vision_wasm_${module ? 'module_' : ''}internal`;
  const extra = (f) => download(at + f, tick).catch(() => null); // the body can be read without these two
  const [{ PoseLandmarker, FaceLandmarker, ImageSegmenter }, wasm, model, faceModel, hairModel] = await Promise.all([import('@mediapipe/tasks-vision'), download(js + '.wasm', tick), download(at + 'pose_landmarker_lite.task', tick), extra('face_landmarker.task'), extra('hair_segmenter.tflite')]);
  const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  const files = { wasmLoaderPath: js + '.js', wasmBinaryPath: url };
  // the library forgets its loader after the first model; keep it, so the other two can start as well
  let loader; Object.defineProperty(self, 'ModuleFactory', { configurable: true, get: () => loader, set: (v) => { if (v) loader = v; } });
  try {
    pose = await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true });
    try {
      if (faceModel) face = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: faceModel, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: 0.3 });
      if (hairModel) hair = await ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: hairModel, delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
    } catch (e) { console.warn('hair and face reading unavailable', e); }
  }
  finally { URL.revokeObjectURL(url); }
  progress(1);
}
// what: 'face' gives face points, 'hair' gives a hair mask (0 to 255), nothing gives the body
export function detect(image, what) {
  if (what === 'face') { const p = face?.detect(image).faceLandmarks[0]; return p ? { points: p.map((q) => ({ x: q.x * image.width, y: q.y * image.height })) } : null; }
  if (what === 'hair') { if (!hair) return null; const r = hair.segment(image), m = r.confidenceMasks.at(-1), a = m.getAsFloat32Array(), out = { mask: Uint8Array.from(a, (v) => v * 255), w: m.width, h: m.height }; r.close?.(); return out; }
  const r = pose.detect(image); if (!r.landmarks.length) { r.close?.(); return null; }
  const m = r.segmentationMasks[0], out = { mask: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height, lm: r.landmarks[0].map((p) => ({ x: p.x * m.width, y: p.y * m.height, v: p.visibility })) };
  r.close?.(); return out;
}
