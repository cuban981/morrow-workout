// Set-up sheet: about you, your program, and the body scan. Photos are held in memory only and dropped when the sheet closes.
import { store, uid, today } from '../store.js';
import { profile, plan, STARTER, STARTER_PLAN } from '../me.js';
import { GOALS, ACTIVITY } from '../logic/nutrition.js';
import { EQUIPMENT, MUSCLES } from '../data/exercises.js';
import { buildPlan } from '../logic/plan.js';
import { analyse, lookOf, loadVision, onProgress, shrink, ScanTimeout } from '../scan/vision.js';
import { measureScan, checkView } from '../scan/measure.js';
import { $, $$, chips, field, num, metric, LEN, MASS, esc, toast, hairFields, wireHair } from './kit.js';

const SITES = { neck: ['Neck', 'Just below the Adam\u2019s apple'], chest: ['Chest', 'Around the fullest part'], waist: ['Waist', ''], hips: ['Hips', 'Around the widest part'], arm: ['Upper arm', 'Relaxed, halfway down'], thigh: ['Thigh', 'A hand below the crotch'], calf: ['Calf', 'The widest part'] };
const RANGE = { neck: [22, 65], chest: [55, 190], waist: [45, 200], hips: [55, 200], arm: [14, 70], thigh: [28, 110], calf: [18, 70] };
let dlg, base, model, onDone, draft, shots, step, scanNote, offProgress;
// Phones may reload a page that was in the background while the camera was open. This remembers to come back to the scan.
const resume = (on) => { try { on ? sessionStorage.setItem('morrow.scan', '1') : sessionStorage.removeItem('morrow.scan'); } catch { /* private mode */ } };
export const scanInterrupted = () => { try { return !!sessionStorage.getItem('morrow.scan'); } catch { return false; } };

export function openSetup(opts) {
  ({ base, model, onDone } = opts); step = opts.step || 'you'; shots = {}; scanNote = null;
  draft = { err: opts.err, p: { ...STARTER, ...profile(), m: { ...(profile()?.m || {}) } }, pl: { ...STARTER_PLAN, ...plan() }, fresh: !profile() };
  if (draft.fresh) { draft.p.weight = draft.p.height = draft.p.age = null; }
  dlg = $('#sheet'); draw(); dlg.showModal(); opts.onOpen?.();
  dlg.onclose = () => { shots = {}; resume(false); offProgress?.(); stopCamera(); dlg.innerHTML = ''; opts.onClose?.(); };
}
const look = () => store.get('look') || {};
const head = (t, sub) => `<header class="sheet-head"><div><h2>${t}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button type="button" class="icon" data-x aria-label="Close">\u2715</button></header>`;

function draw() {
  const { p, pl } = draft, L = LEN(), M = MASS();
  const views = {
    you: () => `${head('About you', 'This sizes your figure and your calorie target.')}
      ${chips('units', [['us', 'lb, inches'], ['metric', 'kg, cm']], metric() ? 'metric' : 'us', 'Units')}
      ${chips('sex', [['male', 'Male'], ['female', 'Female']], p.sex, 'Body type for the figure and formulas')}
      <div class="grid2">${field('age', 'Age', p.age ?? '', 'years', { required: 1 })}${field('weight', 'Weight', p.weight ? (p.weight * M.k).toFixed(1).replace('.0', '') : '', M.u, { required: 1 })}</div>
      ${metric() ? field('height', 'Height', p.height ? Math.round(p.height) : '', 'cm', { required: 1 }) : `<div class="grid2">${field('ft', 'Height', p.height ? Math.floor(Math.round(p.height / 2.54) / 12) : '', 'ft', { required: 1 })}${field('inch', '\u00a0', p.height ? Math.round(p.height / 2.54) % 12 : '', 'in')}</div>`}
      ${chips('activity', Object.entries(ACTIVITY).map(([k, v]) => [k, v[0]]), p.activity, 'Your day outside the gym')}
      <p class="err" role="alert"></p><footer><button class="primary">Next: your program</button></footer>`,
    program: () => `${head('Your program', 'Change it whenever you like. Your projection follows it.')}
      ${chips('goal', Object.entries(GOALS).map(([k, g]) => [k, g.name, g.note]), pl.goal, 'What you want most')}
      ${chips('days', [2, 3, 4, 5, 6].map((d) => [d, d]), pl.days, 'Training days a week')}
      ${chips('equip', Object.entries(EQUIPMENT), pl.equip, 'What you train with')}
      ${chips('level', [['new', 'New or returning'], ['some', '1 to 3 years'], ['lots', 'Over 3 years']], p.level, 'Lifting experience')}
      ${chips('weeks', [8, 12, 16, 24].map((w) => [w, w + ' weeks']), pl.weeks, 'Projection length')}
      <fieldset class="chips"><legend>Extra attention (up to 2)</legend>${Object.entries(MUSCLES).map(([k, m]) => `<label><input type="checkbox" name="focus" value="${k}" ${pl.focus.includes(k) ? 'checked' : ''}><span>${m.name}</span></label>`).join('')}</fieldset>
      <footer>${draft.fresh ? '<button type="button" class="ghost" data-go="you">Back</button>' : ''}<button class="primary">${draft.fresh ? 'Next: scan your body' : 'Save program'}</button></footer>`,
    scan: () => `${head('Scan your body', 'Two photos in underwear or snug shorts. A mirror selfie is fine. They are read on this device, never uploaded, and forgotten when you close this.')}
      <div class="shots">${['front', 'side'].map((k) => { const s = shots[k]; return `<div class="shot ${s?.ok ? 'ok' : ''}">${s?.url ? `<img src="${s.url}" alt="Your ${k} photo">` : guide(k)}<strong>${k === 'front' ? 'Front' : 'Side'}</strong><span>${s?.busy ? '<span data-load>Reading your photo\u2026</span>' : s?.msg ? esc(s.msg) : k === 'front' ? 'Feet apart, arms a little out' : 'Turn fully side-on'}</span><label class="ghost btn" ${s?.busy ? 'hidden' : ''}>${s?.url ? 'Choose another' : 'Choose photo'}<input type="file" accept="image/*" data-shot="${k}" hidden></label></div>`; }).join('')}</div>
      ${navigator.mediaDevices?.getUserMedia && isSecureContext ? '<button type="button" class="ghost wide" data-cam>Take both with a timer</button>' : ''}
      <ul class="tips"><li>Best result: phone propped at waist height, about 8 feet (2.5 m) away. In a mirror, hold the phone up by your face.</li><li>Keep your whole body in view, head to feet, in good light.</li><li>Loose clothes hide your shape. In a loose top or trousers, the figure is mostly guessed from your height and weight.</li><li>Tie long hair up, so your back shows from the side.</li></ul>
      <p class="err" role="alert">${esc(draft.err || '')}</p>
      <footer><button type="button" class="ghost" data-go="measure">Use a tape measure</button><button class="primary" ${shots.front?.ok && shots.side?.ok ? '' : 'disabled'}>Build my figure</button></footer>`,
    measure: () => `${head(scanNote ? 'Check your measurements' : 'Your measurements', scanNote ? 'Photo measurements are estimates. Correct any you know from a tape.' : 'Fill in what you can. Waist, chest, hips and arm matter most.')}
      ${scanNote?.length ? `<ul class="warn">${scanNote.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      <div class="grid2">${Object.entries(SITES).map(([k, [n, h]]) => `<div>${field('m-' + k, n, p.m[k] ? (p.m[k] * L.k).toFixed(1) : '', L.u)}<small class="hint">${k === 'waist' ? (p.sex === 'female' ? 'At the narrowest point' : 'Level with your navel') : h}</small></div>`).join('')}</div>
      ${scanNote && draft.look ? `<h3>Hair from your photos</h3>${hairFields(draft.look, p.sex)}` : ''}
      <p class="err" role="alert"></p><footer><button type="button" class="ghost" data-go="scan">Back to scan</button><button class="primary">Show my figure</button></footer>`,
  };
  dlg.innerHTML = `<form method="dialog" novalidate>${views[step]()}</form>`;
  dlg.scrollTop = 0;
  $('[data-x]', dlg).onclick = () => { if (draft.fresh && draft.saved) finish(); else dlg.close(); };
  $$('[data-go]', dlg).forEach((b) => (b.onclick = () => { read(false); step = b.dataset.go; draw(); }));
  wireHair(dlg, () => draft.look, (l) => { const at = dlg.scrollTop, f = $('form', dlg).scrollTop; read(false); draft.look = l; draw(); dlg.scrollTop = at; $('form', dlg).scrollTop = f; });
  $$('[name=units]', dlg).forEach((r) => (r.onchange = () => { read(false); store.set('look', { ...store.get('look'), units: r.value }); draw(); }));
  $$('[name=focus]', dlg).forEach((c) => (c.onchange = () => { if ($$('[name=focus]:checked', dlg).length > 2) { c.checked = false; toast('Pick up to two'); } }));
  $$('[data-shot]', dlg).forEach((i) => (i.onchange = () => i.files[0] && addShot(i.dataset.shot, i.files[0])));
  $('[data-cam]', dlg)?.addEventListener('click', camera);
  $('form', dlg).onsubmit = (e) => { e.preventDefault(); next(); };
  resume(step === 'scan' && !draft.err); offProgress?.();
  if (step === 'scan') { loadVision(base).catch(() => {}); offProgress = onProgress((v) => $$('[data-load]', dlg).forEach((e) => { e.textContent = v < 1 ? `Getting the scanner ready, ${Math.round(v * 100)}%` : 'Reading your photo\u2026'; })); }
}

function read(strict) {
  const v = (n) => { const e = $(`[name=${n}]:checked`, dlg) || $(`#${n}`, dlg); return e?.value; }, { p, pl } = draft, bad = (m) => { const e = $('.err', dlg); if (e) { e.textContent = m; e.scrollIntoView({ block: 'nearest' }); } return false; };
  if (step === 'you') {
    p.sex = v('sex') || p.sex; p.activity = v('activity') || p.activity;
    const a = num(v('age')), w = num(v('weight')), h = metric() ? num(v('height')) : num(v('ft')) == null ? null : num(v('ft')) * 30.48 + (num(v('inch')) || 0) * 2.54;
    if (strict) { if (!(a >= 13 && a <= 100)) return bad('Enter your age.'); if (!(w / MASS().k >= 30 && w / MASS().k <= 300)) return bad('Enter your weight.'); if (!(h >= 120 && h <= 230)) return bad('Enter your height.'); if (a < 18) return bad('Morrow\u2019s calorie targets and body projection are for adults, 18 and over.'); }
    if (a) p.age = a; if (w) p.weight = w / MASS().k; if (h) p.height = h;
  }
  if (step === 'program') { pl.goal = v('goal'); pl.days = +v('days'); pl.equip = v('equip'); p.level = v('level'); pl.weeks = +v('weeks'); pl.focus = $$('[name=focus]:checked', dlg).map((c) => c.value); }
  if (step === 'measure') for (const k in SITES) { const raw = $('#m-' + k, dlg).value.trim(), n = num(raw); if (!raw) { delete p.m[k]; continue; } const cm = n == null ? NaN : n / LEN().k; if (!(cm >= RANGE[k][0] && cm <= RANGE[k][1])) { if (strict) return bad(`${SITES[k][0]} doesn\u2019t look right. Check the number and the unit.`); continue; } if (Math.abs((p.m[k] || 0) - cm) > 0.13) { p.m[k] = cm; p.source = scanNote ? 'scan' : 'tape'; if (!scanNote) p.shape = null; } }
  return true;
}

export function savePlan(p, pl) {
  const old = plan(), same = old?.sessions && ['goal', 'days', 'equip'].every((k) => old[k] === pl[k]) && String(old.focus) === String(pl.focus);
  store.set('plan', { ...pl, sessions: same ? old.sessions : buildPlan(pl), startedAt: old?.startedAt || Date.now() });
}
function next() {
  if (!read(true)) return;
  const { p, pl, fresh } = draft;
  if (step === 'you') { store.set('profile', { ...p }); draft.saved = true; if (!fresh) { logBody(); return finish(); } step = 'program'; return draw(); }
  if (step === 'program') { store.set('profile', { ...p }); savePlan(p, pl); if (!fresh) return finish(); step = 'scan'; return draw(); }
  if (step === 'scan') return build();
  if (step === 'measure') {
    
    if (Object.keys(p.m).filter((k) => k !== 'shoulders').length < 3) { $('.err', dlg).textContent = 'Fill in at least three, or go back and scan.'; return; }
    if (scanNote && draft.look) store.set('look', draft.look); p.source = scanNote ? 'scan' : p.source || 'tape'; store.set('profile', { ...p }); if (!plan()) savePlan(p, pl); logBody(); finish(true);
  }
}
function logBody() { const { p } = draft; store.put('body', today(), { at: Date.now(), kg: p.weight, m: { ...p.m } }); }
function finish(reveal) { dlg.close(); onDone?.(reveal); }

async function addShot(k, source) {
  const s = (shots[k] = { busy: true }); draft.err = ''; draw();
  await new Promise((r) => setTimeout(r, 50)); // let the page show it is working first
  try {
    const small = await shrink(source); if (shots[k] !== s) return;
    s.url = small.toDataURL('image/jpeg', 0.7); draw();
    const r = await analyse(base, small); small.width = small.height = 0; if (shots[k] !== s) return;
    const issues = r.error ? [r.error] : checkView(r, k);
    Object.assign(s, { busy: false, view: r.error ? null : r, ok: !r.error && !issues.some((i) => /closer|whole body/.test(i)), msg: issues[0] || 'Looks good' });
  } catch (e) { console.warn('scan', e); Object.assign(s, { busy: false, ok: false, msg: e instanceof ScanTimeout ? 'The scan took too long. Try again, or use a tape measure.' : 'This photo could not be read. Try another, or use a tape measure.' }); }
  if (dlg.open && step === 'scan') draw();
}
function build() {
  const { p } = draft, r = measureScan(model, shots.front.view, shots.side.view, { sex: p.sex, height: p.height, weight: p.weight });
  p.m = Object.fromEntries(Object.entries(r.cm).map(([k, v]) => [k, Math.round(v * 10) / 10])); p.shape = r.shape; p.source = 'scan'; scanNote = r.warnings;
  // a new scan is a new look: everything the photos show replaces what was saved before
  const seen = lookOf(shots.front.view, shots.side.view, p.sex), { skinPicked, hairPicked, ...old } = look(); draft.look = { ...old, hairFit: null, beardFit: null, beardColor: null, ...seen, scan: { hairFit: null, beardFit: null, beardColor: null, ...seen } };
  if (!seen.skin || !seen.hairStyle) scanNote = [...scanNote, `The photos didn\u2019t show your ${!seen.skin && !seen.hairStyle ? 'skin color and hair' : seen.skin ? 'hair' : 'skin color'} clearly enough, so set ${seen.skin ? 'it below' : 'it on the You page'}.`];
  step = 'measure'; draw();
}

const guide = (k) => `<svg viewBox="0 0 90 130" aria-hidden="true"><circle cx="45" cy="16" r="9"/>${k === 'front' ? '<path d="M45 27c9 0 14 3 16 8l17 33-6 4-15-25 0 22 6 50h-9l-9-42-9 42h-9l6-50 0-22-15 25-6-4 17-33c2-5 7-8 16-8z"/>' : '<path d="M45 27c6 0 9 4 9 9l27 0v7H55l-2 26 1 50 7 4H45l-1-52-5-9-2-24c0-7 3-11 8-11z"/>'}</svg>`;

// ---------- timed camera ----------
let stream, cancelled;
function stopCamera() { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); stream = null; $('.cam')?.remove(); try { speechSynthesis.cancel(); } catch { /* not available */ } }
const speak = (t) => { try { speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch { /* not available */ } };
async function camera() {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false }); }
  catch { draft.err = 'The camera is blocked. Allow it in your browser settings, or choose two photos instead.'; return draw(); }
  cancelled = false;
  const el = document.createElement('div'); el.className = 'cam'; el.innerHTML = '<video playsinline muted autoplay></video><div class="ghostman"></div><p aria-live="assertive"></p><div class="row"><button type="button" class="ghost" data-stop>Cancel</button><button type="button" class="primary" data-start>Start 10-second timer</button></div>';
  dlg.append(el); const v = $('video', el), say = $('p', el), man = $('.ghostman', el); v.srcObject = stream; man.innerHTML = guide('front'); say.textContent = 'Prop the phone up, tap start, then step back into the outline.';
  $('[data-stop]', el).onclick = stopCamera;
  $('[data-start]', el).onclick = async () => {
    $('[data-start]', el).remove(); const frames = {};
    for (const k of ['front', 'side']) {
      man.innerHTML = guide(k); speak(k === 'front' ? 'Face the camera. Feet apart, arms out.' : 'Good. Now turn to your side, arms straight ahead.');
      for (let s = k === 'front' ? 10 : 7; s > 0; s--) { say.textContent = `${k === 'front' ? 'Face the camera, arms out' : 'Turn to your side, arms ahead'}: ${s}`; if (s <= 3) speak(String(s)); await new Promise((r) => setTimeout(r, 1000)); if (cancelled) return; }
            try { frames[k] = await shrink(v); } catch { stopCamera(); draft.err = 'The camera did not give a picture. Try again, or choose two photos.'; return draw(); } el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 180);
    }
    speak('Done.'); stopCamera(); await addShot('front', frames.front); await addShot('side', frames.side);
  };
}
