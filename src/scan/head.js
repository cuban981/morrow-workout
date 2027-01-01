// Reads hair and facial hair from a close crop of the head: face points, a hair mask and the pixels themselves.
// Everything is measured in "faces": 1 is the distance from the eyes to the chin. Pure maths, so it runs in tests too.
export const UNIT = 100, SIZE = 512; // the crop is scaled so that one face is UNIT pixels tall
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ramp = (a, b, v) => clamp((v - a) / (b - a));
const mid = (l, f = 0.5) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * f))] : NaN; };
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
// Face points used, from the 478-point face mesh. Pairs are the right and left of the same spot.
const SPOTS = {
  cheek: [[50, 101, 118, 117], [280, 330, 347, 346]], brow: [[108, 69, 151], [337, 299, 151]],
  lip: [[167, 165, 92], [393, 391, 322]], philtrum: [[164], [164]], corner: [[57, 186, 212, 202], [287, 410, 432, 422]],
  soul: [[18, 200], [18, 200]], chin: [[199, 175, 208, 201], [199, 175, 428, 421]], jaw: [[170, 169, 135, 136, 150, 149], [395, 394, 364, 365, 379, 378]], burn: [[58, 172, 132, 215, 138], [288, 397, 361, 435, 367]],
};

// img: {data, width} RGBA. hair(x, y): 0..1. P: face points in crop pixels, or null when the face is turned away.
export function readBeard(img, hair, P) {
  const { data: d, width: W } = img, eye = P[168], chin = P[152], V = Math.hypot(chin.x - eye.x, chin.y - eye.y), R = Math.max(2, Math.round(V * 0.035));
  const spot = (p) => {
    const L = [], C = [], R0 = []; let g = 0, n = 0;
    const lum = (x, y) => { const o = (y * W + x) * 4; return Math.log(d[o] * 0.35 + d[o + 1] * 0.5 + d[o + 2] * 0.15 + 6); };
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const x = Math.round(p.x) + i, y = Math.round(p.y) + j; if (x < 2 || y < 2 || x >= W - 2 || y >= W - 2) continue; const o = (y * W + x) * 4, l = lum(x, y); L.push(l); R0.push([d[o], d[o + 1], d[o + 2]]); C.push((d[o] - d[o + 2]) / (d[o] + d[o + 1] + d[o + 2] + 9)); g += Math.abs(l * 4 - lum(x - 2, y) - lum(x + 2, y) - lum(x, y - 2) - lum(x, y + 2)); n++; }
    return n > 20 ? { l: mid(L), c: mid(C), t: g / n, rgb: [0, 1, 2].map((i) => mid(R0.map((v) => v[i]))) } : null;
  };
  // a side only counts when its cheek looks like the forehead: a phone, a hand or hard shadow over it says nothing
  const sides = [0, 1].map((s) => { const all = Object.fromEntries(Object.entries(SPOTS).map(([k, v]) => { const q = v[s].map((i) => spot(P[i])).filter(Boolean); return [k, q.length && { l: mid(q.map((a) => a.l)), c: mid(q.map((a) => a.c)), t: mid(q.map((a) => a.t)), px: q.map((a) => a.rgb) }]; })); return all; });
  const fore = Math.max(...sides.map((s) => s.brow.l || 0)), tone = mean(sides.map((s) => s.brow.c || 0)), wide = sides.map((_, s) => Math.abs(P[s ? 454 : 234].x - P[1].x));
  const good = sides.map((s, i) => s.cheek && s.cheek.l > fore - 0.75 && s.cheek.c > tone * 0.55 && wide[i] > 0.3 * Math.max(...wide)), use = sides.filter((_, i) => good[i]);
  if (!use.length) return null;
  const zone = (k) => mean(use.map((s) => { const z = s[k], r = s.cheek; if (!z) return 0; return r.l - z.l; })), rough = (k) => mean(use.map((s) => (s[k] ? s[k].t - s.cheek.t : 0))), pale = (k) => mean(use.map((s) => (s[k] ? s.cheek.c - s[k].c : 0)));
  const keys = ['lip', 'philtrum', 'corner', 'soul', 'chin', 'jaw', 'burn'], dark = Object.fromEntries(keys.map((k) => [k, zone(k)])), tex = Object.fromEntries(keys.map((k) => [k, rough(k)])), grey = Object.fromEntries(keys.map((k) => [k, pale(k)]));
  // how far the beard reaches below the chin: dark or rough pixels going down from it, until skin or cloth
  const under = [-0.16, 0, 0.16].map((k) => { let t = 0; for (let f = 0.04; f < 0.95; f += 0.04) { const z = spot({ x: chin.x + k * V, y: chin.y + f * V }); if (!z || use[0].cheek.l - z.l < 0.55 || z.c > use[0].cheek.c * 1.35) break; t = f; } return t; });
  const median = (px) => (px.length ? [0, 1, 2].map((c) => mid(px.map((p) => p[c]))) : null);
  return { dark, tex, grey, V, sides: use.length, under: mid(under), skin: use.flatMap((s) => [...s.cheek.px, ...s.brow.px]), color: median(use.flatMap((s) => [...(s.chin?.px || []), ...(s.jaw?.px || []), ...(s.lip?.px || [])])) };
}

export function readHair(img, hair, P) {
  const { data: d, width: W } = img, eye = P[168], chin = P[152], V = Math.hypot(chin.x - eye.x, chin.y - eye.y), on = (x, y) => x >= 0 && y >= 0 && x < W && y < W && hair(Math.round(x), Math.round(y)) > 0.5;
  let top = null, low = null; const rows = new Map();
  for (let y = 0; y < W; y += 2) { let a = -1, b = -1, n = 0; for (let x = 0; x < W; x += 2) if (on(x, y)) { if (a < 0) a = x; b = x; n++; } if (n * 2 > V * 0.06) { top ??= y; low = y; rows.set(y, [a, b, n * 2]); } }
  if (top == null) return { none: true };
  const line = (dx) => { let y = eye.y - 0.25 * V; const x = eye.x + dx * V; for (; y > 0; y--) if (on(x, y) && on(x, y - 4)) break; return (eye.y - y) / V; };
  const side = (at, s) => { const y = eye.y + at * V; let best = 0, run = 0; for (let x = eye.x; x >= 0 && x < W; x += s) if (on(x, y)) { best = Math.abs(x - eye.x) / V; run++; } return run > 3 ? best : 0; };
  const at = (t) => [side(t, -1), side(t, 1)];
  // colour and curl, from the pixels well inside the hair
  const C = [], T = []; let curl = [], g = 5; const lum = (x, y) => { const o = (y * W + x) * 4; return Math.log(d[o] * 0.35 + d[o + 1] * 0.5 + d[o + 2] * 0.15 + 10); };
  for (let y = 10; y < W - 10; y += 8) for (let x = 10; x < W - 10; x += 8) {
    if (![[0, 0], [-8, 0], [8, 0], [0, -8], [0, 8]].every(([i, j]) => on(x + i, y + j))) continue;
    const o = (y * W + x) * 4; C.push([d[o], d[o + 1], d[o + 2]]);
    let xx = 0, yy = 0, xy = 0; for (let j = -g; j <= g; j++) for (let i = -g; i <= g; i++) { const a = lum(x + i + 1, y + j) - lum(x + i - 1, y + j), b = lum(x + i, y + j + 1) - lum(x + i, y + j - 1); xx += a * a; yy += b * b; xy += a * b; }
    const e = xx + yy; if (e > 0.02) { curl.push(Math.hypot(xx - yy, 2 * xy) / e); T.push(e); }
  }
  C.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  let edge = 0, len = 0; for (const [y, [a, b]] of rows) { const r = rows.get(y + 2); if (r && y < eye.y + 0.2 * V) { edge += Math.abs(r[0] - a) + Math.abs(r[1] - b); len += 2; } }
  return { top: (eye.y - top) / V, low: (low - eye.y) / V, line: line(0), temple: [line(-0.42), line(0.42)], wide: at(-0.35), eye: at(0), cheek: at(0.45), chin: at(0.95), neck: at(1.3), below: at(1.9), n: C.length, color: [0.35, 0.5, 0.75].map((f) => C[Math.floor(C.length * f)]), flow: mid(curl), busy: mid(T), area: C.length * 64 / (V * V) };
}

const hex = (c, k) => '#' + c.map((v) => Math.round(clamp(v * k, 0, 255)).toString(16).padStart(2, '0')).join('');
const deepen = (c) => hex(c, (c[0] + c[1] + c[2]) / 3 < 45 ? 0.6 : 0.85); // light on hair makes it look paler than it is

// Which facial hair is it? list: readings of the same face. Shadow gives 0 to 0.6, stubble up to 1, a beard more.
export function nameBeard(list) {
  const L = list.filter(Boolean); if (!L.length) return null;
  const w = L.map((b) => b.sides), W = w.reduce((a, b) => a + b, 0), z = (k) => L.reduce((s, b, i) => s + (Math.max(0, b.dark[k]) + 1.5 * clamp(b.tex[k], -0.1, 0.6)) * w[i], 0) / W;
  const lip = z('lip'), chin = (z('soul') + z('chin')) / 2, jaw = z('jaw') - 0.45, burn = z('burn') - 0.45, full = (v) => v > 0.98, some = (v) => v > 0.6; let beard = 'none';
  if ((full(chin) || (chin > 0.75 && lip > 0.85 && jaw > 1.1)) && full(jaw)) beard = lip > 0.75 ? 'full' : 'strap';
  else if (full(chin) && full(lip)) beard = some(jaw) ? 'stubblegoatee' : 'circle';
  else if (full(lip) && !some(chin)) beard = 'moustache';
  else if (full(chin) && !some(lip)) beard = 'goatee';
  else if (some(lip) && some(chin)) beard = full(lip) || full(chin) ? 'stubblegoatee' : lip + chin > 1.45 ? 'stubble' : 'shadow';
  const out = { beard, z: { lip, chin, jaw, burn } }; if (beard === 'none') return out;
  const best = L.reduce((a, b) => (b.sides > a.sides ? b : a)); if (best.color && !/stubble$|shadow/.test(beard)) out.beardColor = deepen(best.color);
  if (beard === 'full') { const u = Math.max(...L.map((b) => b.under)) * 1.12, dense = clamp((lip + chin + jaw) / 3 - 0.9); const c = clamp(0.06 + 0.1 * dense + u * 0.85, 0.07, 0.95); out.beard = c < 0.13 ? 'short' : c < 0.34 ? 'full' : c < 0.7 ? 'long' : 'verylong'; out.beardFit = { len: [Math.min(0.14, 0.05 + c * 0.35), c, Math.min(0.5, c * 0.75), burn > 0.3 ? 0.07 : 0.03].map((v) => Math.round(v * 100) / 100), zones: [clamp(lip, 0.5, 1), 1, 1, clamp(burn + 0.45, 0.4, 1)].map((v) => Math.round(v * 100) / 100) }; }
  return out;
}

// Which hairstyle is it? f, s: front and side readings. low: the lowest hair in either photo, measured up from the shoulder in figure units (a body is 17 tall).
export function nameHair(f, s, low, female, lowFront = low) {
  const r = f && !f.none ? f : s; if (!r || (f?.none && (!s || s.none))) return { hairStyle: 'none' };
  const thick = r.top - r.line, avg = (k) => mean([f, s].filter((v) => v && !v.none).map(k)), flow = mid([f?.flow, s?.flow].filter((v) => v > 0)), curl = clamp((0.72 - (flow || 0.72)) / 0.3), fit = {};
  const width = (k) => { const v = f && !f.none ? f[k].filter((x) => x > 0) : []; return v.length ? mean(v) : 0; }, hairColor = r.n > 12 ? deepen(r.color[1]) : undefined, out = (hairStyle) => ({ hairStyle, hairColor, hairFit: Object.fromEntries(Object.entries(fit).map(([k, v]) => [k, Math.round(v * 100) / 100])), curl });
  if (thick < 0.12 || !(r.line < 1.5)) return r.area < 0.02 && !(width('eye') > 0.5) ? out(r.line < 0.8 ? 'buzz' : width('wide') > 0.5 ? 'bald' : 'none') : out(r.line < 0.72 ? 'buzz' : 'bald');
  const cheek = Math.max(width('cheek'), width('chin')), below = (v) => v && !v.none && v.low > 0.72 && Math.max(...v.cheek, ...v.chin, ...v.neck) > 0.4, hangs = low < 1.45 && (below(f) || below(s)); // hair has to pass the cheeks in the close view too, so a beard is never taken for it
  if (hangs) {
    const W = Math.max(cheek, width('eye')) * 1.12; fit.end = clamp(low, -5, 1.4); const wide = (W - 0.9) * 1.35, deep = s && !s.none ? (Math.max(...s.cheek, ...s.eye) - 1.62) * 1.12 : wide; fit.vol = clamp(W > 0.6 ? (wide * 2 + clamp(deep, 0, 1.1)) / 3 : deep, 0.2, 1.1);
    if (lowFront > low + 0.6) fit.front = clamp(lowFront, low, 1.2); // shorter in front than behind fit.wave = 0.015 + 0.125 * curl; fit.tight = 2 + 4.5 * curl; fit.len = 0.08 + 0.24 * curl * (0.5 + fit.vol); fit.curl = curl;
    if (r.line < 0.36 && curl < 0.5) fit.bangs = 1;
    return out(fit.bangs ? 'bangs' : low > 0.55 ? (curl > 0.45 ? 'curlybob' : 'bob') : low > -0.35 && curl < 0.35 ? 'medium' : curl > 0.45 ? 'waves' : curl > 0.15 ? 'wavy' : low < -2.8 ? 'verylong' : 'long');
  }
  const top = Math.max(0, avg((v) => v.top) - 0.93) * 1.12, sides = Math.max(0, width('wide') - 0.68) * 1.12, len = clamp(0.6 * top + 0.4 * sides + 0.06, 0.05, 1.4); fit.line = clamp((r.line - 0.7) / 0.28, 0, 0.8);
  if (female && s && !s.none && len < 0.28 && curl < 0.8 && Math.max(...s.eye) > 1.35) return out(low < 1.4 ? (curl > 0.5 ? 'curlypony' : 'tied') : 'bun');
  if (len < 0.1) return out(thick < 0.24 && fit.line > 0.25 ? 'thin' : 'buzz');
  fit.len = len; fit.curl = clamp(curl * 1.25); fit.freq = 8 + 3 * curl; const faded = sides < top * 0.35 && top > 0.18; if (faded) { fit.len = clamp(top + 0.05, 0.1, 1.2); fit.sides = clamp((sides + 0.05) / fit.len, 0.1, 0.6); }
  return out(curl > 0.45 ? (faded && curl > 0.6 ? 'curlyfade' : len > 0.72 ? 'afro' : len > 0.24 ? 'curly' : 'short') : faded ? (top > 0.3 ? 'swept' : 'crew') : 'short');
}
