import { store } from '../store.js';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
import { HAIR_GROUPS, BEARDS, COLORS } from '../body/styles.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const metric = () => (store.get('look').units || (/^en-(US|LR)/.test(navigator.language) ? 'us' : 'metric')) === 'metric';
export const LEN = () => (metric() ? { u: 'cm', k: 1 } : { u: 'in', k: 1 / 2.54 });
export const MASS = () => (metric() ? { u: 'kg', k: 1 } : { u: 'lb', k: 2.20462 });
export const len = (cm, d = 1) => (cm * LEN().k).toFixed(d) + ' ' + LEN().u;
export const mass = (kg, d = 1) => (kg * MASS().k).toFixed(d) + ' ' + MASS().u;
export const signed = (v, d, u) => (Math.abs(v) < 0.5 * 10 ** -d ? 'no change' : (v > 0 ? '+' : '\u2212') + Math.abs(v).toFixed(d) + ' ' + u);
export const niceDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const chips = (name, options, value, label) => `<fieldset class="chips"><legend>${label}</legend>${options.map(([v, t, sub]) => `<label><input type="radio" name="${name}" value="${v}" ${String(v) === String(value) ? 'checked' : ''}><span>${t}${sub ? `<small>${sub}</small>` : ''}</span></label>`).join('')}</fieldset>`;
export const field = (id, label, value, unit, o = {}) => `<label class="field" for="${id}"><span>${label}</span><span class="box"><input id="${id}" name="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" ${o.required ? 'required' : ''}>${unit ? `<i>${unit}</i>` : ''}</span></label>`;
export const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
let toastT;
export function toast(msg, action) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`; t.classList.add('on');
  if (action) $('button', t).onclick = () => { t.classList.remove('on'); action.run(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), action ? 6000 : 3000);
}

// One-series line chart with tap/hover readout. The values are also listed as a table under it.
export function lineChart(host, points, fmt, label) {
  const W = host.clientWidth || 320, H = 190, L = 46, R = 16, T = 16, B = 26;
  if (points.length < 2) { host.innerHTML = `<p class="quiet">${points.length ? `First entry: ${esc(fmt(points[0].y))}. Add one more to see a line.` : 'Nothing logged yet.'}</p>`; return; }
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y); let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo || hi * 0.04 || 1) * 0.15; lo -= pad; hi += pad;
  const X = (v) => L + ((v - xs[0]) / (xs.at(-1) - xs[0] || 1)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [0, 1, 2].map((i) => lo + pad + ((hi - lo - 2 * pad) * i) / 2);
  host.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(label)}: from ${esc(fmt(ys[0]))} to ${esc(fmt(ys.at(-1)))}">${ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${fmt(t).split(' ')[0]}</text>`).join('')}
    <path class="line" d="${points.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('')}"/><circle class="dot" r="4.5" cx="${X(xs.at(-1))}" cy="${Y(ys.at(-1))}"/>
    <text x="${L}" y="${H - 6}">${niceDate(xs[0])}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${niceDate(xs.at(-1))}</text>
    <g class="cross" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle r="4.5"/></g></svg><output></output>`;
  const svg = $('svg', host), cross = $('.cross', host), out = $('output', host); svg.style.touchAction = 'pan-y';
  const show = (e) => { const x = e.clientX - svg.getBoundingClientRect().left, p = points.reduce((a, b) => (Math.abs(X(b.x) - x) < Math.abs(X(a.x) - x) ? b : a)); cross.setAttribute('visibility', 'visible'); const [l, c] = cross.children; l.setAttribute('x1', X(p.x)); l.setAttribute('x2', X(p.x)); c.setAttribute('cx', X(p.x)); c.setAttribute('cy', Y(p.y)); out.textContent = `${niceDate(p.x)}: ${fmt(p.y)}`; };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); out.textContent = ''; });
}

export const hairOf = (look, sex) => look.hairStyle || (look.hairOn === false ? 'none' : sex === 'female' ? 'long' : 'short');
export const FUZZ = [['none', 'None'], ['light', 'Light'], ['full', 'More']];
// Hair and facial hair controls, shared by the scan review and the You page. The scan fills them in; these correct it.
export function hairFields(look, sex) {
  const style = hairOf(look, sex), beard = look.beard || 'none', opt = (now) => ([k, n]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${n}</option>`, own = look.hair || '#17120f', bc = look.beardColor || '';
  const sw = (name, label, list, now, first = '') => `<div class="swrow"><span>${label}</span><div class="sw" role="group" aria-label="${label}">${first}${list.map(([c, n]) => `<button type="button" data-${name}="${c}" style="--c:${c}" aria-pressed="${now === c}" aria-label="${n}"></button>`).join('')}${now && !list.some(([c]) => c === now) ? `<button type="button" data-${name}="${esc(now)}" style="--c:${esc(now)}" aria-pressed="true" aria-label="From your photos"></button>` : ''}</div></div>`;
  return `<div class="look"><label class="field"><span>Hairstyle</span><span class="box"><select data-look="hairStyle">${HAIR_GROUPS.map(([g, l]) => `<optgroup label="${g}">${l.map(opt(style)).join('')}</optgroup>`).join('')}</select></span></label>${sw('hair', 'Hair color', COLORS, own)}
    <label class="field"><span>Facial hair</span><span class="box"><select data-look="beard">${BEARDS.map(opt(beard)).join('')}</select></span></label>${beard === 'none' ? '' : sw('beardc', 'Facial hair color', COLORS, bc, `<button type="button" class="same" data-beardc="" aria-pressed="${!bc}">Same as hair</button>`)}
    ${look.scan && Object.entries(look.scan).some(([k, v]) => JSON.stringify(look[k]) !== JSON.stringify(v)) ? '<button type="button" class="link" data-look-scan>Use the look from my photos</button>' : ''}</div>`;
}
// get/set: the look being edited. Picking a style by hand drops the scan's fine measurements for it.
export function wireHair(el, get, set) {
  $$('[data-look]', el).forEach((x) => (x.onchange = () => set({ ...get(), [x.dataset.look]: x.value, [x.dataset.look === 'beard' ? 'beardFit' : 'hairFit']: null })));
  $$('[data-hair]', el).forEach((x) => (x.onclick = () => set({ ...get(), hair: x.dataset.hair }))); $$('[data-beardc]', el).forEach((x) => (x.onclick = () => set({ ...get(), beardColor: x.dataset.beardc || null })));
  const back = $('[data-look-scan]', el); if (back) back.onclick = () => { const l = get(); set({ ...l, ...l.scan }); };
}
