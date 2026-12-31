// Runs the food model on one small picture. Used inside the meal worker, or on the page if a worker can't start.
import * as ort from 'onnxruntime-web/wasm';
import wasmAt from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { download } from '../scan/detect.js';
let session, table;
const TOTAL = 37.8e6, MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
export const SIZE = 224;
export async function prepare(at, inWorker, progress) {
  if (session) return;
  let got = 0; const tick = (n) => { got += n; progress(Math.min(0.99, got / TOTAL)); };
  const [wasm, eye, names, info] = await Promise.all([download(new URL(wasmAt, self.location.href).href, tick), download(at + 'eye.onnx', tick), download(at + 'names.bin', tick), fetch(at + 'names.json').then((r) => r.json())]);
  Object.assign(ort.env.wasm, { wasmBinary: wasm.buffer, numThreads: 1, proxy: false }); ort.env.logLevel = 'error';
  const s = await ort.InferenceSession.create(eye, { executionProviders: ['wasm'] }); table = { ...info, vectors: new Int8Array(names.buffer) }; session = s;
  progress(1);
}
export async function detect({ data }) {
  const n = SIZE * SIZE, x = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const { e } = await session.run({ x: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) }); return score(e.data, table);
}
// How well the picture fits each food: its closest name counts, and all the scores together add up to 1.
// Names without an id are things that aren't food, so a photo of a table gives low scores all round.
export function score(eye, { size, scale, ids, vectors }) {
  const best = new Map();
  ids.forEach((id, r) => { let dot = 0, len = 0; for (let k = 0, o = r * size; k < size; k++, o++) { dot += eye[k] * vectors[o]; len += vectors[o] ** 2; } const v = dot / Math.sqrt(len); if (!(best.get(id) >= v)) best.set(id, v); });
  const top = Math.max(...best.values()), all = [...best].map(([id, v]) => ({ id, score: Math.exp(scale * (v - top)) })), sum = all.reduce((s, x) => s + x.score, 0);
  return all.filter((x) => x.id).map((x) => ({ id: x.id, score: x.score / sum })).sort((a, b) => b.score - a.score).slice(0, 8);
}
