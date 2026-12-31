// On-device pose and outline detection. The model files are served by this app; the photo never leaves the browser.
let ready;
export function loadVision(base) {
  return (ready ||= (async () => {
    const { PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const at = new URL(base + 'vision/', location.href).href;
    const make = (delegate) => PoseLandmarker.createFromOptions({ wasmLoaderPath: at + 'vision_wasm_internal.js', wasmBinaryPath: at + 'vision_wasm_internal.wasm' },
      { baseOptions: { modelAssetPath: at + 'pose_landmarker_lite.task', delegate }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true });
    return make('CPU');
  })().catch((e) => { ready = null; throw e; }));
}

export async function analyse(base, source) {
  const pose = await loadVision(base);
  const sw = source.videoWidth || source.naturalWidth || source.width, sh = source.videoHeight || source.naturalHeight || source.height;
  const k = Math.min(1, 1100 / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, c.width, c.height);
  const r = pose.detect(c);
  if (!r.landmarks.length) { r.close?.(); return { error: 'No person found. Use a plain background and good light.' }; }
  const m = r.segmentationMasks[0], mask = Float32Array.from(m.getAsFloat32Array()), w = m.width, h = m.height;
  const lm = r.landmarks[0].map((p) => ({ x: p.x * w, y: p.y * h, v: p.visibility }));
  const tone = skinTone(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, lm, w, h);
  r.close?.(); c.width = c.height = 0;
  return { mask, w, h, lm, tone };
}

// Middle-of-the-road colour on the upper chest and forearms, used to tint the figure.
function skinTone(d, W, H, lm, w, h) {
  const P = [[11, 12, 0.5, 0.1], [13, 15, 0.4, 0], [14, 16, 0.4, 0]], px = [];
  for (const [a, b, f, dn] of P) {
    const x = ((lm[a].x + (lm[b].x - lm[a].x) * f) / w) * W, y = ((lm[a].y + (lm[b].y - lm[a].y) * f) / h + dn * 0.4) * H;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const o = (Math.round(y + j) * W + Math.round(x + i)) * 4; if (d[o + 3]) px.push([d[o], d[o + 1], d[o + 2]]); }
  }
  if (px.length < 20) return null;
  const md = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((x, y) => x - y)[px.length >> 1]);
  return md[0] > md[2] ? '#' + md.map((v) => v.toString(16).padStart(2, '0')).join('') : null;
}
