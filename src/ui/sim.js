// Sim mode: the figure, in gym clothes, does each exercise while the page walks through sets and rests.
import { store } from '../store.js';
import { plan } from '../me.js';
import { MUSCLES } from '../data/exercises.js';
import { worked } from '../data/worked.js';
import { POSES } from '../body/poses.js';
import { nextUp, firstUp, setRest, clock, goal, timed, saved, REST_MAX } from '../logic/sim.js';
import { aimFor, carry } from '../logic/advice.js';
import { saveWorkout, quitWorkout, adviceFor, adviceBox, switchWeight, prepare } from './views.js';
import { openSwap, swapButton } from './swap.js';
import { beep as play, readySound, endSound, soundWorks, flash } from './sound.js';
import { $, $$, esc, mass, MASS, num, toast } from './kit.js';

let app, el, timer, lock, was, shownKey;
const live = () => store.local('live'), keep = (w) => store.local('live', w);
const howTo = (x) => { const m = MUSCLES[x.group], all = [...m.body, ...m.db, ...m.gym]; return (all.find((e) => e.name === x.name) || Object.values(MUSCLES).flatMap((k) => [...k.body, ...k.db, ...k.gym]).find((e) => e.name === x.name))?.how || []; };
const left = (s) => Math.max(0, Math.ceil((s.end - Date.now()) / 1000));

// ---------- Sound and screen ----------
const beep = (n) => { if (!store.local('quiet')) play(n); };
async function stayAwake() { try { if (was && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!was) lock.release(); } } catch { lock = null; } }
document.addEventListener('visibilitychange', stayAwake);

// ---------- Figure ----------
function facing(x, moving) { const { a, b } = POSES[x.move], v = MUSCLES[x.group].view; const behind = Math.abs(v) > 2; return moving && a.g ? -0.95 : moving && Math.max(a.p, b.p) > 40 ? (behind ? -2.1 : -1.15) : v === 0 ? -0.45 : v; }
function showFigure(x, moving) {
  const f = app.fig; if (!f) return; const key = `${x.name}|${moving}`; if (key === shownKey) return; shownKey = key;
  const { main, also } = worked(x.move, x.group), id = (g) => f.groups.indexOf(g);
  f.select(id(main), also.map(id)); f.play(moving ? x.move : null); f.face(facing(x, moving));
}
function enter() { if (!was) { was = { auto: true }; stayAwake(); } const f = app.fig; if (f && !f.gymOn) { was.auto = f.auto; f.zoom = 1; f.setGym(true); } clearInterval(timer); timer = setInterval(tick, 200); }
export function leaveSim() { const f = app?.fig; clearInterval(timer); endSound(); lock?.release(); if (f) { f.setGym(false); f.play(null); if (was) f.auto = was.auto; } was = lock = shownKey = null; }

// ---------- Steps ----------
function go(w, sim) { w.sim = sim; keep(w); simView(el, app); scrollTo(0, 0); }
const toSet = (w, at) => go(w, at ? { step: 'set', ...at } : { step: 'done' });
function finishSet(w, seconds) {
  const { e, j } = w.sim, x = w.ex[e], s = x.sets[j], t = timed(x.target);
  if (seconds != null) s.reps = seconds; else if (s.reps == null) s.reps = aimFor(adviceFor(x, w.easy), j, s.kg) ?? (parseInt(goal(x.target)) || (t ? t.lo : null));
  s.ok = true; carry(x.sets, j); // a weight the person typed stays for the sets after it
  const next = nextUp(w, e); if (!next || !x.rest) return toSet(w, next);
  go(w, { step: 'rest', e, j, next, end: Date.now() + x.rest * 1000 });
}
function tick() {
  const w = live(), s = w?.sim; if (!s) return;
  if (s.step === 'rest') {
    const n = left(s); if (n <= 0) { beep(2); flash(); toast(s.next.e === s.e ? 'Rest is over. Next set.' : 'Rest is over. Next exercise.'); return toSet(w, s.next); }
    $('.clock', el).textContent = clock(n); $('.drain b', el).style.width = `${Math.min(100, (n / Math.max(1, w.ex[s.e].rest)) * 100)}%`;
  } else if (s.step === 'hold') {
    const t = timed(w.ex[s.e].target), n = Math.floor((Date.now() - s.t0) / 1000), side = t.each && n >= t.hi;
    if (n >= t.hi * (t.each ? 2 : 1)) { beep(2); flash(); return finishSet(w, t.hi); }
    if (side && !s.turned) { s.turned = true; keep(w); beep(); flash(); }
    $('.clock', el).textContent = clock(side ? n - t.hi : n); $('.holdnote', el).textContent = side ? 'Now the other side' : n >= t.lo && t.hi > t.lo ? 'You\u2019ve reached your goal. Keep going if you can.' : `Aim for ${goal(w.ex[s.e].target)}`;
  }
}
function changeRest(by) {
  const w = live(), s = w.sim, x = w.ex[s.e], was = x.rest; x.rest = setRest(was, by);
  if (s.step === 'rest') s.end += (x.rest - was) * 1000; keep(w); remember(w);
  $$('.restlen', el).forEach((n) => { n.textContent = clock(x.rest); }); $$('[data-s=less]', el).forEach((b) => { b.disabled = !x.rest; }); $$('[data-s=more]', el).forEach((b) => { b.disabled = x.rest >= REST_MAX; });
  if (s.step === 'rest') tick();
}
// Rest lengths belong to the program, so they are there next time and on the other device. Saved once the tapping stops.
let later;
function remember(w) {
  clearTimeout(later); const own = store.get('plan'); later = setTimeout(() => {
    if (store.get('plan') !== own || !own) return; const p = structuredClone(own), items = p.sessions?.find((q) => q.id === w.sid)?.items; if (!items) return; let n = 0;
    w.ex.forEach((x, i) => { const it = items[x.i ?? i]; if (it?.name === x.name && it.rest !== x.rest) { it.rest = x.rest; n++; } }); if (n) store.set('plan', p);
  }, 700);
}

// ---------- Page ----------
// "9 reps", "9 each" or "20-60 s": today's aim for one set, at the weight it is set to.
function aimText(x, j, a) { const g = goal(x.target), r = timed(x.target) ? null : aimFor(a, j, x.sets[j].kg); return r == null ? g + (timed(x.target) || /[a-z]/.test(g) ? '' : ' reps') : /each/.test(g) ? `${r} each` : /taps/.test(g) ? `${r} taps` : `${r} reps`; }
const toDo = (x, j, w) => { const { kg } = x.sets[j]; return `aim for ${esc(aimText(x, j, adviceFor(x, w.easy)))}${kg ? ` at ${mass(kg).replace('.0 ', ' ')}` : ''}`; };
const key = (x) => { const { main, also } = worked(x.move, x.group); return `<p class="works"><span class="m">${MUSCLES[main].name}</span>${also.length ? `<span class="h">${also.map((g) => MUSCLES[g].name).join(', ')}</span>` : ''}</p>`; };
const steps = (x, open) => { const h = howTo(x); return h.length ? `<details class="how" ${open ? 'open' : ''}><summary>How to do it</summary><ol>${h.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></details>` : ''; };
const bar = (w) => `<div class="route" role="img" aria-label="${w.ex.filter((x) => x.sets.every((s) => s.ok)).length} of ${w.ex.length} exercises finished">${w.ex.map((x) => `<i><b style="width:${(x.sets.filter((s) => s.ok).length / x.sets.length) * 100}%"></b></i>`).join('')}</div>`;
const rester = (x, label) => `<div class="resty"><div><span>${label}</span><span class="step"><button data-s="less" aria-label="15 seconds less rest" ${x.rest ? '' : 'disabled'}>\u2212</button><b class="restlen" aria-live="polite">${clock(x.rest)}</b><button data-s="more" aria-label="15 seconds more rest" ${x.rest >= REST_MAX ? 'disabled' : ''}>+</button></span></div><button class="link" data-s="all">Use this for every exercise</button></div>`;
const routine = (w, e) => `<details class="how"><summary>Today\u2019s routine</summary><ul class="lines">${w.ex.map((x, i) => { const n = x.sets.filter((s) => s.ok).length; return `<li><button class="name" data-s="jump" data-i="${i}" ${i === e ? 'aria-current="step"' : ''} ${n === x.sets.length ? 'disabled' : ''}>${esc(x.name)}<small>${MUSCLES[x.group].name}</small></button><span class="dose">${n === x.sets.length ? 'Done' : `${n} of ${x.sets.length} sets`}</span></li>`; }).join('')}</ul></details>
  <div class="row">${soundWorks() ? `<button class="link" data-s="sound">${store.local('quiet') ? 'Turn sound on' : 'Turn sound off'}</button>` : ''}<button class="link" data-s="regular">Switch to regular mode</button></div>`;

export function simView(root, a) {
  app = a; el = root; let w = live(); if (!w) { location.hash = 'body'; return; }
  let s = w.sim; if (s?.step === 'rest' && left(s) <= 0) s = null; if (s?.step === 'hold' && !timed(w.ex[s.e].target)) s = null;
  if (!s || (s.step !== 'done' && s.step !== 'rest' && w.ex[s.e].sets[s.j]?.ok)) { const at = firstUp(w); s = w.sim = at ? { step: 'set', ...at } : { step: 'done' }; keep(w); }
  enter(); const u = MASS(), head = (title, small, swap = '') => `<div class="simtop">${bar(w)}<div class="title"><p class="lead">${small}</p><button class="pill" data-s="quit">Stop</button></div><div class="title"><h1>${esc(title)}</h1>${swap}</div></div>`;
  if (s.step === 'done') {
    const sets = saved(w).reduce((n, x) => n + x.sets.length, 0), open = w.ex.map((x, i) => ({ x, i })).filter(({ x }) => x.sets.some((q) => !q.ok));
    app.fig?.play(null); app.fig?.face(-0.3); shownKey = null;
    el.innerHTML = `${head(open.length ? 'End of the routine' : 'Workout done', esc(w.name))}<p class="lead">${sets} sets in ${Math.max(1, Math.round((Date.now() - w.start) / 60000))} min.${open.length ? ' You skipped some. Tap one to go back to it, or save what you did.' : ''}</p>
      ${open.length ? `<ul class="lines">${open.map(({ x, i }) => `<li><button class="name" data-s="jump" data-i="${i}">${esc(x.name)}<small>${x.sets.filter((q) => !q.ok).length} sets left</small></button></li>`).join('')}</ul>` : ''}<div class="simbar"><button class="primary" data-s="save">Save workout</button></div>`;
  } else if (s.step === 'rest') {
    const x = w.ex[s.e], n = w.ex[s.next.e], fresh = s.next.e !== s.e, up = n.sets[s.next.j], did = x.sets[s.j]; showFigure(fresh ? n : x, fresh);
    el.innerHTML = `${head('Rest', `Exercise ${s.e + 1} of ${w.ex.length}, ${esc(x.name)}`)}<div class="timer"><strong class="clock" role="timer">${clock(left(s))}</strong><i class="bar drain"><b></b></i></div>${rester(x, 'Rest length')}
      <section class="next"><div class="title"><h2>Next: ${fresh ? esc(n.name) : `set ${s.next.j + 1} of ${x.sets.length}`}</h2>${swapButton(n, 'data-s="swap"')}</div><p class="lead">${fresh ? `${n.sets.length} sets, ${toDo(n, s.next.j, w)}` : `${esc(x.name)}, ${toDo(x, s.next.j, w)}`}</p>${fresh ? adviceBox(n, adviceFor(n, w.easy), s.next.e) : ''}${fresh ? key(n) + steps(n, true) : ''}</section>
      <div class="did"><span>Logged ${[did.kg ? mass(did.kg).replace('.0 ', ' ') : '', did.reps ? `${did.reps} ${timed(x.target) ? 'seconds' : 'reps'}` : ''].filter(Boolean).join(' x ') || 'as done'}</span><button class="link" data-s="undo">Undo that set</button></div>${routine(w, s.next.e)}<div class="simbar"><button class="primary" data-s="skiprest">Skip rest</button></div>`;
    tick();
  } else {
    const x = w.ex[s.e], q = x.sets[s.j], t = timed(x.target), hold = s.step === 'hold', weight = plan()?.equip !== 'body' || q.kg, a = adviceFor(x, w.easy), aim = aimFor(a, s.j, q.kg) ?? goal(x.target).replace(' each', ''); showFigure(x, true);
    const box = (id, label, v, unit, mode, ph) => `<label class="field"><span>${label}</span><span class="box"><input id="${id}" inputmode="${mode}" autocomplete="off" value="${v ?? ''}" placeholder="${esc(ph)}">${unit ? `<i>${unit}</i>` : ''}</span></label>`;
    el.innerHTML = `${head(x.name, `Exercise ${s.e + 1} of ${w.ex.length}`, hold ? '' : swapButton(x, 'data-s="swap"'))}${key(x)}
      <p class="setline"><strong>Set ${s.j + 1} of ${x.sets.length}</strong><span>${t ? '' : 'Aim for '}${esc(aimText(x, s.j, a))}</span></p>
      ${hold ? '<div class="timer"><strong class="clock" role="timer">0:00</strong><p class="holdnote lead"></p></div>' : `<div class="grid2">${weight ? box('skg', 'Weight', q.kg == null ? null : +(q.kg * u.k).toFixed(1), u.u, 'decimal', '0') : ''}${t ? '' : box('sreps', 'Reps done', q.reps, '', 'numeric', aim)}</div>${adviceBox(x, a, s.e)}`}
      ${steps(x, s.j === 0)}${rester(x, 'Rest after each set')}${routine(w, s.e)}
      <div class="simbar">${t && !hold ? '<button class="primary" data-s="hold">Start the timer</button>' : `<button class="primary" data-s="${hold ? 'stop' : 'done'}">Set done</button>`}<button class="ghost" data-s="skip">Skip exercise</button></div>`;
    if (hold) tick();
  }
  el.oninput = (e) => { const f = { skg: 'kg', sreps: 'reps' }[e.target.id]; if (!f) return; const c = live(), v = num(e.target.value); c.ex[c.sim.e].sets[c.sim.j][f] = v == null ? null : f === 'kg' ? v / u.k : v; keep(c); };
  el.onclick = (e) => {
    const sw = e.target.closest('[data-advice]'); if (sw) { const c = live(); switchWeight(c, sw); return app.render(); }
    const b = e.target.closest('[data-s]'); if (!b || b.dataset.act) return; if (!store.local('quiet') || b.dataset.s === 'sound') readySound(); w = live(); s = w?.sim; if (!s) return;
    const run = {
      swap: () => openSwap(s.step === 'rest' ? s.next.e : s.e, prepare, () => { if (location.hash === '#sim') { simView(el, app); $('[data-s=swap]', el)?.focus({ preventScroll: true }); } else location.hash = 'sim'; }),
      done: () => finishSet(w), hold: () => go(w, { ...s, step: 'hold', t0: Date.now() }), stop: () => { const t = timed(w.ex[s.e].target), n = Math.round((Date.now() - s.t0) / 1000); finishSet(w, Math.max(1, Math.min(n, t.hi))); },
      skip: () => toSet(w, nextUp(w, s.e + 1)), skiprest: () => toSet(w, s.next), undo: () => { const q = w.ex[s.e].sets[s.j]; q.ok = false; toSet(w, { e: s.e, j: s.j }); }, jump: () => toSet(w, nextUp(w, +b.dataset.i)),
      less: () => changeRest(-15), more: () => changeRest(15), all: () => { const r = w.ex[s.e].rest; w.ex.forEach((x) => { x.rest = r; }); keep(w); remember(w); toast(r ? `Every exercise now rests ${clock(r)}` : 'Rests are off for every exercise'); },
      sound: () => { store.local('quiet', !store.local('quiet')); b.textContent = store.local('quiet') ? 'Turn sound on' : 'Turn sound off'; beep(); },
      regular: () => { w.sim = null; keep(w); location.hash = 'workout'; }, quit: () => quitWorkout(app, 'sim', 'body'), save: () => saveWorkout(w, app),
    }[b.dataset.s]; run?.();
  };
}
