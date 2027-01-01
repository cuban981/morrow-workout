import '@fontsource-variable/figtree';
import './styles.css';
import { loadModel } from './body/model.js';
import { Figure } from './body/figure.js';
import { store } from './store.js';
import { sync, startSync } from './sync.js';
import { bodies, profile, plan } from './me.js';
import { MUSCLES, EQUIPMENT } from './data/exercises.js';
import { POSES } from './body/poses.js';
import { openSetup, savePlan, scanInterrupted } from './ui/setup.js';
import { openMeal } from './ui/meal.js';
import { weekView, workoutView, caloriesView, mealsView, progressView, youView, sideView, deltaTable, startWorkout, startCard, swapItem, weekText, claimText, samplePick } from './ui/views.js';
import { simView, leaveSim } from './ui/sim.js';
import { startSound, flash } from './ui/sound.js';
import { $, $$, esc, toast, hairOf } from './ui/kit.js';

const BASE = import.meta.env.BASE_URL, main = $('#main'), IDS = Object.keys(MUSCLES);
const ui = { muscle: 'chest', tab: 'main', equip: store.local('equip') || plan()?.equip || 'body', open: -1, move: null, mode: 'skin' };
const app = { model: null, render, rest, setGoal(goal) { const pl = plan(); if (pl) savePlan(profile(), { ...pl, goal }); else openSetup({ ...ctx(), step: 'program' }); } };
const ctx = () => ({ base: BASE, model: app.model, onDone: afterSetup, onOpen: () => { if (fig) fig.paused = true; }, onClose: () => { if (fig) fig.paused = false; } });
let fig;

const VIEWS = { body: bodyView, week: weekView, workout: workoutView, sim: simView, calories: caloriesView, meals: mealsView, progress: progressView, you: youView };
const route = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'body');
let shown, loadFailed = false;
const wait = '<p class="lead">Loading\u2026</p>', signIn = '<button class="primary" data-act="signin">Sign in or create an account</button>';
function render() {
  const r = route(), same = shown === r, y = scrollY, f = document.activeElement?.id, open = same ? $$('details', main).map((d) => d.open) : null;
  if (shown === 'sim' && r !== 'sim') { leaveSim(); if (fig) { fig.select(fig.groups.indexOf(ui.muscle)); ctl(); } }
  if (!same && shown && fig?.move && r !== 'body') stopMove();
  main.onclick = main.oninput = null; document.body.dataset.view = r;
  // these pages need the body model, which arrives a moment after the page does
  if (!sync.ready && r !== 'body') main.innerHTML = wait;
  else if (!app.model && profile() && ['calories', 'meals', 'progress', 'you'].includes(r)) main.innerHTML = `<p class="lead">${loadFailed ? 'This page needs the body model, which could not load. Check your connection and reload.' : 'Loading\u2026'}</p>`;
  else VIEWS[r](main, app);
  if (sync.ready && sync.locked && !['body', 'you', 'sim'].includes(r)) main.insertAdjacentHTML('afterbegin', '<p class="demo"><span><strong>Demo.</strong> A sample person, not you.</span><button class="link" data-act="signin">Sign in</button></p>');
  if (open && r !== 'body') $$('details', main).forEach((d, i) => { if (open[i] != null) d.open = open[i]; });
  if (app.model) { sideView($('#side'), app); const b = bodies(app.model); $('.under').innerHTML = profile() ? `<h2>${b.pr.weeks}-week estimate</h2>${deltaTable(b)}` : ''; }
  $$('nav a, .me').forEach((a) => { if (a.hash === '#' + r || (r === 'workout' && a.hash === '#week')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (same) { scrollTo(0, y); if (f) document.getElementById(f)?.focus({ preventScroll: true }); } else { scrollTo(0, 0); if (shown) main.focus({ preventScroll: true }); }
  shown = r;
}

// ---------- Body page ----------
function invite() {
  if (!sync.ready) return '';
  if (sync.locked) return `<div class="invite"><p><strong>This is a demo with a sample person.</strong> Try anything, no account needed. Changes are not kept after you close the app.</p><div class="row">${samplePick()}${signIn}</div></div>`;
  if (profile()) return '';
  if (sync.status === 'syncing') return '<div class="invite"><p>Getting your body and program\u2026</p></div>';
  if (store.unclaimed && !store.local('declined')) return `<div class="invite">${claimText}</div>`;
  return '<div class="invite"><p><strong>This is a sample figure.</strong> Scan your body to make it you, then press and hold to see where your program could take you.</p><button class="primary" data-act="setup">Make it me</button></div>';
}
function bodyView(el) {
  const m = MUSCLES[ui.muscle], list = ui.tab === 'warm' ? m.warm : ui.tab === 'stretch' ? m.stretch : m[ui.equip];
  el.innerHTML = `${invite()}${startCard(ui.session)}
    <div class="title"><label class="muscle"><h1>${m.name}</h1><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg><select id="mus" aria-label="Muscle">${IDS.map((k) => `<option value="${k}" ${k === ui.muscle ? 'selected' : ''}>${MUSCLES[k].name}</option>`).join('')}</select></label><button class="pill" data-act="show" data-move="${list[Math.max(0, ui.open)]?.move}">${ui.move ? 'Stop the move' : 'Show the move'}</button></div>
    <div class="tabs" role="tablist">${[['warm', 'Warm-up'], ['main', 'Exercises'], ['stretch', 'Stretch']].map(([k, n]) => `<button role="tab" aria-selected="${ui.tab === k}" data-tab="${k}">${n}</button>`).join('')}</div>
    ${ui.tab === 'main' ? `<div class="tabs" role="tablist">${Object.entries(EQUIPMENT).map(([k, n]) => `<button role="tab" aria-selected="${ui.equip === k}" data-eq="${k}">${n}</button>`).join('')}</div>` : ''}
    <ul class="acc">${list.map((x, i) => `<li class="${ui.open === i ? 'open' : ''}"><button aria-expanded="${ui.open === i}" data-open="${i}"><span>${esc(x.name)}</span><i aria-hidden="true"></i></button>${ui.open === i ? `<div><p class="dose">${esc(x.dose)}</p><ol>${x.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol><button class="ghost" data-act="show" data-move="${x.move}">${ui.move === x.move ? 'Stop the move' : 'Show the move'}</button></div>` : ''}</li>`).join('')}</ul>`;
  if ($('#which', el)) $('#which', el).onchange = (e) => { ui.session = e.target.value; render(); };
  $('#mus', el).onchange = (e) => pick(e.target.value, true);
  el.onclick = (e) => {
    const t = e.target.closest('[data-tab],[data-eq],[data-open]'); if (!t) return; const d = t.dataset;
    if (d.tab) { ui.tab = d.tab; ui.open = -1; stopMove(); } if (d.eq) { ui.equip = d.eq; store.local('equip', d.eq); ui.open = -1; stopMove(); }
    if (d.open) { ui.open = ui.open === +d.open ? -1 : +d.open; if (ui.move) stopMove(); }
    render();
  };
}
function pick(k, turn) {
  ui.muscle = k; ui.open = -1; stopMove(); fig?.select(fig.groups.indexOf(k)); if (turn && fig) { fig.face(MUSCLES[k].view); ctl(); }
  if (route() !== 'body') location.hash = 'body'; else render();
}
function stopMove() { ui.move = null; fig?.play(null); $('.moving').hidden = true; }
function showMove(move, group) {
  if (!fig) return; if (ui.move === move) { stopMove(); return render(); }
  if (group && group !== ui.muscle) { ui.muscle = group; fig.select(fig.groups.indexOf(group)); }
  ui.move = move; fig.play(move); const b = $('.moving'); b.hidden = false; b.innerHTML = `${esc(POSES[move].label)} <span>Stop</span>`;
  const phone = innerWidth < 744;
  if (phone && route() !== 'body') { document.body.classList.add('peek'); } else if (phone) $('.stage').scrollIntoView({ behavior: 'smooth' });
  if (route() === 'body') render();
}
$('.moving').onclick = () => { stopMove(); document.body.classList.remove('peek'); if (route() === 'body') render(); };

// ---------- Figure controls ----------
function ctl() { $('[data-c=pause]').textContent = fig.auto ? 'Pause' : 'Rotate'; $('[data-c=mode]').textContent = ui.mode === 'skin' ? 'Muscles' : 'Skin'; $('[data-c=out]').disabled = fig.zoom <= 1; $('[data-c=in]').disabled = fig.zoom >= 2.2; }
$('.controls').onclick = (e) => {
  const c = e.target.closest('[data-c]')?.dataset.c; if (!c || !fig) return;
  if (c === 'front') fig.face(0); if (c === 'back') fig.face(Math.PI); if (c === 'pause') { fig.auto = !fig.auto; fig.targetYaw = null; }
  if (c === 'mode') { ui.mode = ui.mode === 'skin' ? 'muscle' : 'skin'; fig.setMode(ui.mode); } if (c === 'in') fig.zoom = Math.min(2.2, fig.zoom + 0.4); if (c === 'out') fig.zoom = Math.max(1, fig.zoom - 0.4); ctl();
};
function hold(on) {
  if (!fig || fig.holding === on || (on && route() === 'sim')) return; fig.holding = on; fig.morphTo = on ? 1 : 0; document.body.classList.toggle('holding', on);
  $('.badge').textContent = on ? `${profile() && !sync.locked ? 'Estimate' : 'Sample estimate'}, week ${bodies(app.model).pr.weeks}` : ''; holdText(on); if (on) navigator.vibrate?.(12);
}
function gestures(cv) {
  let p = null, t;
  cv.addEventListener('pointerdown', (e) => { if (e.button) return; p = { x: e.clientX, y: e.clientY, lx: e.clientX, moved: false, id: e.pointerId }; t = setTimeout(() => { if (p && !p.moved) { p.held = true; try { cv.setPointerCapture(p.id); } catch { /* released */ } hold(true); } }, 260); });
  addEventListener('pointermove', (e) => { if (!p || e.pointerId !== p.id) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (!p.moved && !p.held && Math.hypot(dx, dy) > 8) { p.moved = true; clearTimeout(t); } if (p.moved || p.held) { if (Math.abs(e.clientX - p.lx) && (p.moved || Math.abs(dx) > 8)) { fig.yaw += (e.clientX - p.lx) * 0.011; fig.targetYaw = null; if (!p.held) { fig.auto = false; ctl(); } } } p.lx = e.clientX; });
  const end = (e) => { if (!p || e.pointerId !== p.id) return; clearTimeout(t); const q = p; p = null; if (q.held) return hold(false); if (!q.moved && e.type === 'pointerup' && route() !== 'sim') { const g = fig.pick(e.clientX, e.clientY); if (g > 0) pick(fig.groups[g]); } };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  cv.addEventListener('touchmove', (e) => { if (p?.held && e.cancelable) e.preventDefault(); }, { passive: false });
  for (const el of [cv, $('#hold')]) el.addEventListener('contextmenu', (e) => e.preventDefault());
  const h = $('#hold'); h.addEventListener('pointerdown', (e) => { try { h.setPointerCapture(e.pointerId); } catch { /* fine */ } hold(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) h.addEventListener(n, () => hold(false));
  for (const el of [cv, h]) { el.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } if (el === cv && e.key.startsWith('Arrow')) { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); fig.yaw += d * 0.25; fig.auto = false; ctl(); } } }); el.addEventListener('keyup', () => hold(false)); el.addEventListener('blur', () => hold(false)); }
  addEventListener('blur', () => hold(false));
}

// ---------- Rest timer ----------
let restEnd = 0, restT;
function rest(s) { const el = $('#rest'); clearInterval(restT); if (!s) { el.hidden = true; return; } restEnd = Date.now() + s * 1000; el.hidden = false; const tick = () => { const left = Math.ceil((restEnd - Date.now()) / 1000); if (left <= 0) { clearInterval(restT); el.hidden = true; flash(); toast('Rest is over. Next set.'); return; } $('span', el).textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; }; tick(); restT = setInterval(tick, 250); }
$('#rest').onclick = (e) => { const r = e.target.dataset?.r; if (r === '0') rest(0); else if (r) restEnd += r * 1000; };

// ---------- Shared actions ----------
const MINE = ['setup', 'you', 'rescan', 'tape', 'claim', 'decline']; // a person's own body and details need an account; the demo only has sample people
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return; const { act, move, g, s, i } = b.dataset;
  if (act === 'show') return showMove(ui.move && b.classList.contains('pill') ? ui.move : move, g);
  if (act === 'sample') { if (s !== store.demo) { stopMove(); store.showSample(s); } return; }
  if (act === 'signin' || (sync.locked && MINE.includes(act))) { if (act !== 'signin') toast('That needs an account. This is the demo.'); if (route() === 'you') { scrollTo(0, 0); $('#em')?.focus(); } else location.hash = 'you'; return; }
  if (act === 'claim') { store.claim(); return toast('Added to your account'); } if (act === 'decline') { store.local('declined', true); return render(); }
  if (act === 'start') return startWorkout(s, b.dataset.mode); if (act === 'swap') return swapItem(s, +i);
  if (act === 'copyweek') { try { await navigator.clipboard.writeText(weekText()); toast('Copied'); } catch { toast('Copying is blocked in this browser'); } return; }
  if (act === 'meal') return openMeal({ base: BASE, onOpen: ctx().onOpen, onClose: ctx().onClose });
  if (!app.model) return toast('Still loading, one moment');
  const step = { setup: profile() ? (plan() ? 'scan' : 'program') : 'you', you: 'you', program: 'program', rescan: 'scan', tape: 'measure' }[act]; if (step) openSetup({ ...ctx(), step });
});
function afterSetup(reveal) { ui.equip = plan()?.equip || ui.equip; if (reveal) { location.hash = 'body'; scrollTo(0, 0); fig?.face(0); toast('That\u2019s you. Press and hold the figure to look ahead.'); } }

function holdText(on) { const w = bodies(app.model).pr.weeks, who = profile() && !sync.locked ? 'Your' : 'A sample'; $('#hold b').textContent = on ? `${who} ${w}-week estimate` : 'Press and hold'; $('#hold span').textContent = on ? 'let go to return to today' : `to see ${who.toLowerCase()} ${w}-week estimate`; }
let bodyKey;
function refreshBody() {
  if (!fig) return; const b = bodies(app.model), look = store.get('look');
  if (bodyKey !== b) { bodyKey = b; fig.setBodies(b.now, b.later, b.p.sex, b.defNow, b.defLater); }
  fig.setLook({ skin: look.skin || '#c08a64', hair: look.hair || '#17120f', hairStyle: hairOf(look, b.p.sex), hairFit: look.hairFit, beard: look.beard || 'none', beardFit: look.beardFit, beardColor: look.beardColor, fuzz: look.fuzz || (b.p.sex === 'male' ? 'light' : 'none') });
  holdText();
}
let queued; const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && main.contains(document.activeElement);
// Someone signed in or out: close anything that was open for the last person, and start from what this one may see.
function switched() { ui.session = null; hold(false); $('#sheet').open && $('#sheet').close(); rest(0); $('#toast').className = ''; $('#toast').innerHTML = ''; ui.equip = store.local('equip') || plan()?.equip || 'body'; clearTimeout(queued); refreshBody(); render(); }
store.onChange((k, remote) => { if (k === 'all') return switched(); if (k === 'local') return; clearTimeout(queued); queued = setTimeout(() => { refreshBody(); if (remote && typing()) return; if (route() === 'sim' || (route() === 'workout' && remote)) return; render(); }, 0); });
sync.onChange(() => { if ((route() === 'you' && !typing()) || (route() === 'body' && !profile())) render(); });
addEventListener('hashchange', () => { document.body.classList.remove('peek'); render(); });

startSound();
(async () => {
  try { render(); } catch (e) { console.error(e); } startSync().catch((e) => console.warn('sync', e));
  try {
    app.model = await loadModel(BASE + 'assets/'); const f = new Figure($('#fig'), app.model); await f.init(BASE + 'assets/'); fig = app.fig = f;
    await Promise.race([sync.known, new Promise((r) => setTimeout(r, 4000))]); // so a signed-in person doesn't see the sample first
    refreshBody(); if (route() !== 'sim') f.select(f.groups.indexOf(ui.muscle)); if (f.reduced) f.auto = false; gestures($('#fig')); ctl(); render(); $('.loading').remove(); document.body.classList.add('ready');
    if (scanInterrupted() && profile() && !sync.locked) openSetup({ ...ctx(), step: 'scan', err: 'Your phone reloaded the page while the camera was open. Take the photos in the Camera app first, then choose them here.' });
  } catch (e) { console.error(e); loadFailed = true; render(); if ($('.loading')) $('.loading').textContent = 'The 3D figure could not load on this device. The rest of the app still works.'; }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(BASE + 'sw.js').catch(() => {});
})();
if (import.meta.env.DEV) window.morrow = { app, store, get fig() { return fig; } };
