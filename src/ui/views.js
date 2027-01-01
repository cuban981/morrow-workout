import { store, uid, today } from '../store.js';
import { bodies, profile, plan, week } from '../me.js';
import { GOALS, ACTIVITY } from '../logic/nutrition.js';
import { MUSCLES, EQUIPMENT } from '../data/exercises.js';
import { DAYS, phase } from '../logic/plan.js';
import { FOODS } from '../data/foods.js';
import { foodOf, total } from '../data/dishes.js';
import { WHEN } from './meal.js';
import { saved } from '../logic/sim.js';
import { openSwap, swapButton } from './swap.js';
import { advise, aimFor, fill, carry, onKeep, choose } from '../logic/advice.js';
import { sync, signIn, signUp, signOut, resetPassword, deleteAccount } from '../sync.js';
import { $, $$, esc, mass, len, metric, MASS, LEN, num, toast, lineChart, niceDate, signed, chips, HAIRSTYLES, BEARDS, FUZZ, hairOf } from './kit.js';

export const session = (id) => plan()?.sessions.find((s) => s.id === id);
export const nextSession = () => {
  const pl = plan(); if (!pl?.sessions) return null; const d = new Date().getDay(), t = new Date().setHours(0, 0, 0, 0), did = store.list('logs').some((l) => l.at >= t); return pl.sessions.map((s) => ({ s, in: (s.day - d + 7) % 7 || (did ? 7 : 0) })).sort((a, b) => a.in - b.in)[0];
};
const need = (what) => `<section class="empty"><h1>${what}</h1><p>Tell Morrow a little about you and it will fill this in.</p><button class="primary" data-act="setup">Set up my body and program</button></section>`;

// ---------- My week ----------
export function weekView(el, app) {
  const pl = plan(); if (!pl?.sessions) { el.innerHTML = need('My week'); return; }
  const w = week(), [ph, tip] = phase(w), logs = store.list('logs'), t0 = new Date(); t0.setHours(0, 0, 0, 0); t0.setDate(t0.getDate() - t0.getDay());
  const done = (id) => logs.some((l) => l.sid === id && l.at >= +t0), d = new Date().getDay();
  el.innerHTML = `<div class="title"><h1>My week</h1><button class="pill" data-act="program">Edit program</button></div>
    <p class="lead">Week ${w}${w <= pl.weeks ? ` of ${pl.weeks}` : ''}, <strong>${ph}</strong>. ${tip}</p>
    <ol class="days">${DAYS.map((n, i) => { const s = pl.sessions.find((x) => x.day === i); return `<li class="${s ? 'on' : ''} ${i === d ? 'now' : ''} ${s && done(s.id) ? 'done' : ''}"><abbr title="${n}">${n[0]}</abbr><span>${s ? (done(s.id) ? 'Done' : s.name) : 'Rest'}</span></li>`; }).join('')}</ol>
    ${pl.sessions.map((s) => `<details class="session" ${s.day === d ? 'open' : ''}><summary><span><strong>${s.name}</strong><small>${DAYS[s.day]}, about ${s.minutes} min</small></span></summary>
      <ul class="lines">${s.items.map((x, i) => `<li><button class="name" data-act="show" data-move="${x.move}" data-g="${x.group}">${esc(x.name)}<small>${MUSCLES[x.group].name}</small></button><span class="dose">${x.sets} x ${esc(x.reps)}</span><button class="swap" data-act="swap" data-s="${s.id}" data-i="${i}" aria-label="Swap ${esc(x.name)} for another">Swap</button></li>`).join('')}</ul>
      <div class="row">${modes(s.id)}<label class="pick">Move to<select data-day="${s.id}">${DAYS.map((n, i) => `<option value="${i}" ${i === s.day ? 'selected' : ''} ${i !== s.day && pl.sessions.some((x) => x.day === i) ? 'disabled' : ''}>${n}</option>`).join('')}</select></label></div></details>`).join('')}
    <button class="ghost" data-act="copyweek">Copy week as text</button>
    <p class="quiet">Warm up for five minutes first. Stop if something hurts, and check with a doctor before starting if you have an injury or a health condition.</p>`;
  $$('[data-day]', el).forEach((s) => (s.onchange = () => { const p = structuredClone(plan()); p.sessions.find((x) => x.id === s.dataset.day).day = +s.value; p.sessions.sort((a, b) => a.day - b.day); store.set('plan', p); }));
}
export function swapItem(sid, i) {
  const p = structuredClone(plan()), x = p.sessions.find((s) => s.id === sid).items[i], m = MUSCLES[x.group], pool = [...m[p.equip], ...(p.equip === 'body' ? [] : m.body)], n = (pool.findIndex((e) => e.name === x.name) + 1) % pool.length, e = pool[n];
  if (e.name === x.name) return toast('No other option for this muscle with your equipment');
  x.name = e.name; x.move = e.move; if (/\d ?s|tap|as many/.test(e.dose)) x.reps = e.dose.split(' x ')[1] || e.dose; else if (/\d ?s|tap|as many/.test(x.reps)) x.reps = '8-12'; store.set('plan', p);
}
export const weekText = () => plan().sessions.map((s) => `${DAYS[s.day]}: ${s.name}\n` + s.items.map((x) => `  ${x.name}, ${x.sets} x ${x.reps}`).join('\n')).join('\n\n');

// ---------- Workout in progress ----------
// What to lift for an exercise in the workout, from its own log. Worked out from its name and target each time, so it follows a swap.
export const adviceFor = (x, easy, n = x.sets.length) => advise(x, n, store.list('logs'), { unit: MASS().u, easy });
// Fresh sets for an exercise, with the suggested weight filled in.
export const prepare = (x, n, easy) => { const a = adviceFor(x, easy, n); return a ? fill(a.sets) : Array.from({ length: n }, () => ({ kg: null, reps: null })); };
export function adviceBox(x, a, i) {
  if (!a) return ''; const kept = onKeep(x, a), j = x.sets.findIndex((s) => !s.ok), top = (l) => mass(Math.max(...l.map((s) => s.kg || 0))).replace('.0 ', ' ');
  return `<div class="advice"><p><strong>${esc(a.title)}</strong> ${esc(a.why)}</p>${a.last ? `<p class="quiet">Last time: ${esc(a.last)}</p>` : ''}${a.keep && j >= 0 ? `<button class="link" data-advice="${kept ? 'sets' : 'keep'}" data-i="${i}">${kept ? 'Use' : 'Keep'} ${top(kept ? a.sets : a.keep)}</button>` : ''}</div>`;
}
// The Keep / Use button inside the box.
export function switchWeight(w, b) { const x = w.ex[b.dataset.i], a = adviceFor(x, w.easy); if (a?.[b.dataset.advice]) choose(x, a[b.dataset.advice]); store.local('live', w); }
export function workoutView(el, app) {
  let w = store.local('live'); if (!w) { location.hash = 'week'; return; }
  const u = MASS();
  el.innerHTML = `<div class="title"><h1>${esc(w.name)}</h1><button class="pill" data-w="quit">Stop</button></div><p class="lead">Tick each set as you finish it. Weights are filled in from what you did last time.</p>
    ${w.ex.map((x, i) => { const a = adviceFor(x, w.easy); return `<section class="ex"><header><button class="name" data-act="show" data-move="${x.move}" data-g="${x.group}">${esc(x.name)}<small>Aim for ${x.target}</small></button>${x.sets.every((s) => s.ok) ? '' : swapButton(x, `data-w="swap" data-i="${i}"`)}</header>${adviceBox(x, a, i)}
      <div class="sets"><div class="sh"><span>Set</span><span>${u.u}</span><span>Reps</span><span></span></div>${x.sets.map((s, j) => `<div class="${s.ok ? 'ok' : ''}" data-e="${i}" data-j="${j}"><span>${j + 1}</span><input aria-label="Set ${j + 1} weight" inputmode="decimal" data-f="kg" value="${s.kg == null ? '' : +(s.kg * u.k).toFixed(1)}" placeholder="0"><input aria-label="Set ${j + 1} reps" inputmode="numeric" data-f="reps" value="${s.reps ?? ''}" placeholder="${esc(aimFor(a, j, s.kg) ?? String(x.target).split(' x ').pop())}"><button aria-pressed="${!!s.ok}" aria-label="Set ${j + 1} done" data-w="tick">\u2713</button></div>`).join('')}</div></section>`; }).join('')}
    <div class="row"><button class="primary" data-w="finish">Finish workout</button><button class="ghost" data-w="sim">Switch to sim mode</button></div>`;
  const keep = () => store.local('live', w);
  el.oninput = (e) => { const r = e.target.closest('[data-e]'); if (!r) return; const s = w.ex[r.dataset.e].sets[r.dataset.j], v = num(e.target.value); s[e.target.dataset.f] = v == null ? null : e.target.dataset.f === 'kg' ? v / u.k : v; keep(); };
  el.onclick = (e) => {
    const sw = e.target.closest('[data-advice]'); if (sw) { switchWeight(w, sw); return app.render(); }
    const b = e.target.closest('[data-w]'); if (!b) return;
    if (b.dataset.w === 'tick') { const r = b.closest('[data-e]'), x = w.ex[r.dataset.e], s = x.sets[r.dataset.j]; s.ok = !s.ok; if (s.ok && s.reps == null) { s.reps = aimFor(adviceFor(x, w.easy), +r.dataset.j, s.kg) ?? (parseInt(String(x.target).split(' x ').pop()) || null); $('[data-f=reps]', r).value = s.reps ?? ''; } r.classList.toggle('ok', s.ok); b.setAttribute('aria-pressed', s.ok); if (s.ok) carry(x.sets, +r.dataset.j); keep(); if (s.ok) app.rest(x.rest); app.render(); $(`[data-e="${r.dataset.e}"][data-j="${r.dataset.j}"] [data-w]`, el)?.focus({ preventScroll: true }); return; }
    if (b.dataset.w === 'swap') return openSwap(+b.dataset.i, prepare, (at) => { const y = scrollY; workoutView(el, app); scrollTo(0, y); $$('.ex .name', el)[at]?.focus({ preventScroll: true }); });
    if (b.dataset.w === 'quit') return quitWorkout(app, 'workout', 'week');
    if (b.dataset.w === 'sim') { app.rest(0); location.hash = 'sim'; return; }
    saveWorkout(w, app);
  };
}
export function saveWorkout(w, app) {
  const ex = saved(w); if (!ex.length) return toast('Finish at least one set first');
  store.put('logs', uid(), { at: Date.now(), sid: w.sid, name: w.name, ...(w.easy && { easy: true }), min: Math.max(1, Math.round((Date.now() - w.start) / 60000)), ex }); store.local('live', null); app.rest(0); location.hash = 'progress'; toast('Workout saved');
}
export function quitWorkout(app, from, to) { const old = store.local('live'); store.local('live', null); app.rest(0); location.hash = to; toast('Workout stopped', { label: 'Undo', run: () => { store.local('live', old); location.hash = from; } }); }
// The workout in progress, if it is recent enough to pick up again.
export const unfinished = () => { const w = store.local('live'); return w && Date.now() - w.start < 12 * 36e5 ? w : null; };
const modes = (id) => `<button class="primary" data-act="start" data-mode="sim" data-s="${id}">Sim mode</button><button class="ghost" data-act="start" data-mode="workout" data-s="${id}">Regular mode</button>`;
export function startWorkout(id, mode = 'workout') {
  const old = unfinished(); if (old?.sid === id) { location.hash = mode; return; }
  const s = session(id), easy = week() % 4 === 0; if (!s) return;
  store.local('live', { sid: id, name: s.name, start: Date.now(), easy, ex: s.items.map((x) => { const n = easy ? Math.max(1, Math.ceil(x.sets / 2)) : x.sets; const it = { name: x.name, move: x.move, group: x.group, rest: x.rest, target: `${n} x ${x.reps}` }; return { ...it, sets: prepare(it, n, easy) }; }) });
  location.hash = mode;
  if (old?.ex.some((x) => x.sets.some((q) => q.ok))) toast(`Your unfinished ${old.name} was replaced`, { label: 'Undo', run: () => { store.local('live', old); location.hash = 'body'; } });
}
// On the main page: today's workout, or the one in progress, in either mode.
export function startCard(pick) {
  const pl = plan(), n = nextSession(); if (!pl?.sessions || !n) return ''; const w = unfinished();
  if (w) { const all = w.ex.flatMap((x) => x.sets); return `<section class="card start"><h2>${esc(w.name)} is in progress</h2><p class="quiet">${all.filter((x) => x.ok).length} of ${all.length} sets done. Carry on in either mode.</p><div class="row">${modes(w.sid)}</div></section>`; }
  const s = session(pick) || n.s, when = s !== n.s ? DAYS[s.day] : n.in === 0 ? 'Today' : n.in === 1 ? 'Tomorrow' : DAYS[s.day];
  return `<section class="card start"><h2>${when}: ${esc(s.name)}</h2><p class="quiet">${s.items.length} exercises, about ${s.minutes} min. Sim mode shows each one on your figure and times your rests. Regular mode is a checklist.</p><div class="row">${modes(s.id)}</div>
    <label class="pick">Workout<select id="which">${pl.sessions.map((x) => `<option value="${x.id}" ${x === s ? 'selected' : ''}>${esc(x.name)}, ${DAYS[x.day]}</option>`).join('')}</select></label></section>`;
}

// ---------- Calories ----------
export function caloriesView(el, app) {
  if (!profile()) { el.innerHTML = need('Calories'); return; }
  const b = bodies(app.model), t = b.targets, pl = b.pl, macro = [['Protein', t.protein, 4], ['Carbs', t.carbs, 4], ['Fat', t.fat, 9]], tot = macro.reduce((s, m) => s + m[1] * m[2], 0);
  el.innerHTML = `<div class="title"><h1>Calories</h1><button class="pill" data-act="you">Edit details</button></div>
    <div class="big"><strong>${t.kcal.toLocaleString()}</strong><span>calories a day</span></div>
    <p class="lead">You use about ${t.tdee.toLocaleString()} a day. ${t.kcal < t.tdee - 20 ? `Eating ${(t.tdee - t.kcal).toLocaleString()} fewer` : t.kcal > t.tdee + 20 ? `Eating ${(t.kcal - t.tdee).toLocaleString()} more` : 'Eating the same'} fits your goal: ${GOALS[pl.goal].name.toLowerCase()}.</p>
    ${t.floored ? '<p class="note">This is held at a sensible minimum. Talk to a doctor or dietitian before eating less.</p>' : ''}
    <div class="macros">${macro.map(([n, g, k]) => `<div><span>${n}</span><strong>${g} g</strong><i class="bar"><b style="width:${((g * k) / tot) * 100}%"></b></i><small>${Math.round(((g * k) / tot) * 100)}% of calories</small></div>`).join('')}</div>
    <fieldset class="chips"><legend>Goal</legend>${Object.entries(GOALS).map(([k, g]) => `<label><input type="radio" name="cgoal" value="${k}" ${k === pl.goal ? 'checked' : ''}><span>${g.name}<small>${g.note}</small></span></label>`).join('')}</fieldset>
    <fieldset class="chips"><legend>Your day outside the gym</legend>${Object.entries(ACTIVITY).map(([k, g]) => `<label><input type="radio" name="cact" value="${k}" ${k === b.p.activity ? 'checked' : ''}><span>${g[0]}</span></label>`).join('')}</fieldset>
    <p class="quiet">This is a starting estimate from your size, age and activity. Weigh in weekly. If your weight isn\u2019t moving the way you want after three weeks, adjust by 100 to 150 calories.</p>`;
  $$('[name=cgoal]', el).forEach((r) => (r.onchange = () => app.setGoal(r.value))); $$('[name=cact]', el).forEach((r) => (r.onchange = () => store.set('profile', { ...profile(), activity: r.value })));
}

// ---------- Meals ----------
let mealAt = 'b', diet = '';
export function mealsView(el, app) {
  if (!profile()) { el.innerHTML = need('Meals'); return; }
  const t = bodies(app.model).targets, id = today(), day = store.item('meals', id)?.items || [];
  const sum = (k) => total(day, k), save = (items) => store.put('meals', id, { at: Date.now(), items });
  const meter = (n, v, g, u) => `<div><span>${n}</span><strong>${v.toLocaleString()}<small> of ${g.toLocaleString()} ${u}</small></strong><i class="bar"><b style="width:${Math.min(100, (v / g) * 100)}%"></b></i></div>`;
  const list = FOODS.filter((f) => f.when.includes(mealAt) && (!diet || (diet === 'v' ? 'vg'.includes(f.diet) && f.diet : f.diet === 'g')));
  el.innerHTML = `<div class="title"><h1>Meals</h1><button class="pill" data-m="suggest">Suggest a day</button></div>
    <button class="primary scan" data-act="meal"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>Scan a meal</button>
    <div class="macros four">${meter('Calories', sum('kcal'), t.kcal, '')}${meter('Protein', sum('p'), t.protein, 'g')}${meter('Carbs', sum('c'), t.carbs, 'g')}${meter('Fat', sum('f'), t.fat, 'g')}</div>
    ${Object.entries(WHEN).map(([k, n]) => { const it = day.map((x, i) => ({ ...x, i })).filter((x) => x.w === k).map((x) => ({ ...x, food: foodOf(x) })); return it.length ? `<section class="meal"><h2>${n}</h2><ul class="lines">${it.map((x) => `<li><span class="name">${esc(x.food.name)}<small>${esc(x.food.serving)}, ${Math.round(x.food.kcal * x.n)} cal</small></span><span class="step"><button data-m="less" data-i="${x.i}" aria-label="Less ${esc(x.food.name)}">\u2212</button><b>${x.n}</b><button data-m="more" data-i="${x.i}" aria-label="More ${esc(x.food.name)}">+</button></span></li>`).join('')}</ul></section>` : ''; }).join('')}
    ${day.length ? '<button class="ghost" data-m="clear">Clear today</button>' : ''}
    <h2>Add food</h2><div class="tabs" role="tablist">${Object.entries(WHEN).map(([k, n]) => `<button role="tab" aria-selected="${k === mealAt}" data-m="when" data-k="${k}">${n}</button>`).join('')}</div>
    <div class="tabs small" role="tablist">${[['', 'Everything'], ['v', 'Vegetarian'], ['g', 'Vegan']].map(([k, n]) => `<button role="tab" aria-selected="${k === diet}" data-m="diet" data-k="${k}">${n}</button>`).join('')}</div>
    <ul class="lines foods">${list.map((f) => `<li><button class="name" data-m="add" data-f="${f.id}">${esc(f.name)}<small>${esc(f.serving)}, ${f.kcal} cal, ${f.p} g protein</small></button><span aria-hidden="true">+</span></li>`).join('')}</ul>
    <p class="quiet">Nutrition values are typical and rounded, so check packets for exact numbers and allergens.</p>`;
  el.onclick = (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return; const a = b.dataset.m, items = structuredClone(day);
    if (a === 'when') { mealAt = b.dataset.k; return app.render(); } if (a === 'diet') { diet = b.dataset.k; return app.render(); }
    if (a === 'add') { const hit = items.find((x) => x.f === b.dataset.f && x.w === mealAt); if (hit) hit.n += 0.5; else items.push({ f: b.dataset.f, w: mealAt, n: 1 }); toast(`Added to ${WHEN[mealAt].toLowerCase()}`); return save(items); }
    if (a === 'more') items[b.dataset.i].n += 0.5; if (a === 'less') { items[b.dataset.i].n -= 0.5; if (items[b.dataset.i].n <= 0) items.splice(b.dataset.i, 1); }
    if (a === 'clear') { save([]); return toast('Cleared', { label: 'Undo', run: () => save(day) }); }
    if (a === 'suggest') { save(suggest(t, diet)); return day.length ? toast('Here is a new day', { label: 'Undo', run: () => save(day) }) : null; }
    save(items);
  };
}
export function suggest(t, diet, rnd = Math.random) {
  const ok = FOODS.filter((f) => !diet || (diet === 'v' ? f.diet : f.diet === 'g')), pick = (l) => l[Math.floor(rnd() * l.length)], has = (w, fn) => ok.filter((f) => f.when.includes(w) && fn(f));
  const prot = (f) => f.p * 4 > f.kcal * 0.24 && f.p > 6, carb = (f) => f.c * 4 > f.kcal * 0.6 && f.kcal > 90, veg = (f) => f.kcal < 60; let best = null;
  for (let i = 0; i < 500; i++) {
    const it = [], add = (w, f) => { if (f && !it.some((x) => x.w === w && x.f.id === f.id)) it.push({ w, f, n: 1 }); };
    add('b', pick(has('b', prot))); add('b', pick(has('b', carb))); add('b', pick(has('b', (f) => !prot(f))));
    for (const w of ['l', 'd']) { add(w, pick(has(w, prot))); add(w, pick(has(w, carb))); add(w, pick(has(w, veg))); }
    add('s', pick(has('s', prot).length ? has('s', prot) : has('s', () => true))); add('s', pick(has('s', () => true)));
    const tot = (k) => it.reduce((s, x) => s + x.f[k] * x.n, 0);
    for (let g = 0; g < 14 && tot('kcal') < t.kcal * 0.96; g++) { const c = it.filter((x) => x.n < 2.5 && (tot('p') < t.protein ? prot(x.f) : !veg(x.f))); if (!c.length) break; pick(c).n += 0.5; }
    const cost = Math.abs(tot('kcal') / t.kcal - 1) * 3 + Math.max(0, 1 - tot('p') / t.protein) * 2 + Math.abs(tot('f') / t.fat - 1) * 0.5 + Math.max(0, tot('p') / t.protein - 1.4);
    if (!best || cost < best.cost) best = { cost, it };
  }
  return best.it.map((x) => ({ f: x.f.id, w: x.w, n: x.n }));
}

// ---------- Progress ----------
let metricKey = 'kg';
export function progressView(el, app) {
  const body = store.list('body'), logs = store.list('logs'), p = profile(), names = [...new Set(logs.flatMap((l) => l.ex.filter((x) => x.sets.some((s) => s.kg)).map((x) => x.name)))];
  const opts = [['kg', 'Weight'], ['waist', 'Waist'], ['chest', 'Chest'], ['arm', 'Upper arm'], ['thigh', 'Thigh']];
  const b = p && bodies(app.model), w = plan() ? week() : 1, wk = logs.filter((l) => l.at > Date.now() - 6048e5).length;
  el.innerHTML = `<div class="title"><h1>Progress</h1>${p ? '<button class="pill" data-act="rescan">Scan again</button>' : ''}</div>
    <div class="stats"><div><strong>${logs.length}</strong><span>workouts logged</span></div><div><strong>${wk}</strong><span>in the last 7 days</span></div>${b ? `<div><strong>${w}</strong><span>of ${b.pl.weeks} weeks</span></div>` : ''}</div>
    <form class="weigh"><label for="wi">Today\u2019s weight</label><span class="box"><input id="wi" inputmode="decimal" autocomplete="off" placeholder="${p ? (p.weight * MASS().k).toFixed(1) : ''}"><i>${MASS().u}</i></span><button class="primary">Save</button></form>
    <label class="pick wide">Show<select id="mk">${opts.map(([k, n]) => `<option value="${k}" ${k === metricKey ? 'selected' : ''}>${n}</option>`).join('')}${names.length ? `<optgroup label="Best set">${names.map((n) => `<option value="x:${esc(n)}" ${'x:' + n === metricKey ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : ''}</select></label>
    <div class="chart"></div>${b && metricKey in { ...b.pr.m, kg: 1 } ? `<p class="quiet">Your program\u2019s estimate for week ${b.pl.weeks}: ${metricKey === 'kg' ? mass(b.pr.weight) : len(b.pr.m[metricKey])}.</p>` : ''}
    <h2>Workouts</h2>${logs.length ? `<ul class="lines">${logs.slice(-30).reverse().map((l) => `<li><details><summary>${esc(l.name)}<small>${niceDate(l.at)}, ${l.min} min, ${l.ex.reduce((s, x) => s + x.sets.length, 0)} sets</small></summary>${l.ex.map((x) => `<p>${esc(x.name)}: ${x.sets.map((s) => (s.kg ? `${+(s.kg * MASS().k).toFixed(1)} x ${s.reps}` : s.reps)).join(', ')}</p>`).join('')}<button class="ghost" data-del="${l.id}">Delete</button></details></li>`).join('')}</ul>` : '<p class="quiet">Finish a workout from My week and it will show up here.</p>'}`;
  const isEx = metricKey.startsWith('x:'), pts = isEx ? logs.map((l) => { const x = l.ex.find((q) => 'x:' + q.name === metricKey); return x && { x: l.at, y: Math.max(...x.sets.map((s) => s.kg)) }; }).filter(Boolean) : body.map((d) => ({ x: d.at, y: metricKey === 'kg' ? d.kg : d.m?.[metricKey] })).filter((d) => d.y);
  lineChart($('.chart', el), pts, isEx || metricKey === 'kg' ? (v) => mass(v) : (v) => len(v), metricKey);
  $('#mk', el).onchange = (e) => { metricKey = e.target.value; app.render(); };
  $('.weigh', el).onsubmit = (e) => { e.preventDefault(); const v = num($('#wi', el).value), kg = v / MASS().k; if (!(kg >= 30 && kg <= 300)) return toast('Enter your weight'); store.put('body', today(), { ...(store.item('body', today()) || { m: p?.m || {} }), at: Date.now(), kg }); if (p) store.set('profile', { ...p, weight: kg }); toast('Saved'); };
  $$('[data-del]', el).forEach((x) => (x.onclick = () => { const l = store.item('logs', x.dataset.del); store.remove('logs', x.dataset.del); toast('Workout deleted', { label: 'Undo', run: () => { const { id, t, ...v } = l; store.put('logs', x.dataset.del, v); } }); }));
}

// ---------- You ----------
export const claimText = '<p><strong>There is a body and program saved on this device from before accounts.</strong> Add them only if they are yours.</p><div class="row"><button class="primary" data-act="claim">They\u2019re mine, add them</button><button class="ghost" data-act="decline">Not mine</button></div>';
// The demo's switch between its two sample people
export const samplePick = () => `<div class="seg" role="group" aria-label="Sample person">${[['male', 'Male'], ['female', 'Female']].map(([k, n]) => `<button data-act="sample" data-s="${k}" aria-pressed="${store.demo === k}">${n}</button>`).join('')}</div>`;
const SKINS = ['#f0cdb0', '#dba983', '#c08a64', '#9a6844', '#70472e', '#4a2e20'], HAIR = ['#17120f', '#3b2618', '#7a4f2b', '#c79a5b', '#8a8a8a', '#e6e2da'];
let accMode = 'in';
export function youView(el, app) {
  const p = profile(), look = store.get('look'), b = p && bodies(app.model), st = { syncing: 'Syncing\u2026', synced: 'Up to date on this device', offline: 'Offline. Changes will sync when you reconnect.', blocked: '', error: 'Sync hit a problem and will retry.' };
  el.innerHTML = `<div class="title"><h1>You</h1></div>
    <section class="card"><h2>Account</h2>${!sync.enabled ? '<p>Sign-in isn\u2019t connected yet, so everything is saved in this browser only.</p>' : sync.user ? `<p><strong>${esc(sync.user.email)}</strong><br>${st[sync.status] || ''}</p><div class="row"><button class="ghost" data-y="out">Sign out</button><button class="ghost" data-y="wipe">Sign out and clear this device</button></div><p class="quiet">Signing out hides your information here until you sign in again. Clearing also removes the copy on this device.</p><details><summary>Delete account</summary><p>This removes your account, everything synced to it and the copy on this device. Save a backup first if you want to keep it.</p><form data-del-acc><input type="password" autocomplete="current-password" aria-label="Password" placeholder="Password"><button class="danger">Delete my account</button></form></details>`
      : `<p>${sync.status === 'blocked' ? 'Sign-in could not load. Check your connection and reload.' : 'You are looking at a sample person. Sign in to scan your own body and get your own program. Use the same account on your iPhone and iPad to see the same body, plan and logs on both. Scan photos are never uploaded.'}</p><form class="acc"><label class="field"><span>Email</span><span class="box"><input type="email" id="em" autocomplete="email" required></span></label><label class="field"><span>Password</span><span class="box"><input type="password" id="pw" autocomplete="${accMode === 'up' ? 'new-password' : 'current-password'}" minlength="8" required></span></label><p class="err" role="alert"></p><div class="row"><button class="primary">${accMode === 'up' ? 'Create account' : 'Sign in'}</button><button type="button" class="ghost" data-y="mode">${accMode === 'up' ? 'I have an account' : 'Create an account'}</button></div>${accMode === 'in' ? '<button type="button" class="link" data-y="reset">Forgot password</button>' : ''}</form>`}</section>
    ${!sync.ready ? '' : `${store.unclaimed && !store.local('declined') ? `<section class="card"><h2>Found on this device</h2>${claimText}</section>` : ''}<section class="card"><h2>Body</h2>${p ? `<dl><dt>Height</dt><dd>${metric() ? Math.round(p.height) + ' cm' : `${Math.floor(Math.round(p.height / 2.54) / 12)} ft ${Math.round(p.height / 2.54) % 12} in`}</dd><dt>Weight</dt><dd>${mass(p.weight)}</dd><dt>Body fat</dt><dd>about ${Math.round(b.bf)}%</dd>${b.real ? ['chest', 'waist', 'hips', 'arm', 'thigh'].map((k) => `<dt>${{ chest: 'Chest', waist: 'Waist', hips: 'Hips', arm: 'Upper arm', thigh: 'Thigh' }[k]}</dt><dd>${len(b.m[k])}</dd>`).join('') : ''}</dl><p class="quiet">${sync.locked ? 'A made-up sample person, not you.' : b.real ? (p.source === 'scan' ? 'Shaped from your photo scan.' : 'Shaped from your tape measurements.') : 'Shaped from height and weight only. Scan to make it yours.'}</p>${sync.locked ? `${samplePick()}<button class="primary" data-act="signin">Scan my own body</button>` : `<div class="row"><button class="primary" data-act="rescan">${b.real ? 'Scan again' : 'Scan my body'}</button><button class="ghost" data-act="you">Edit details</button><button class="ghost" data-act="tape">Edit measurements</button></div>`}` : '<p>This is a sample figure.</p><button class="primary" data-act="setup">Make it me</button>'}</section>
    <section class="card"><h2>Look</h2><div class="sw" role="group" aria-label="Skin">${SKINS.map((c) => `<button data-skin="${c}" style="--c:${c}" aria-pressed="${look.skin === c}" aria-label="Skin tone ${SKINS.indexOf(c) + 1}"></button>`).join('')}${look.skin && !SKINS.includes(look.skin) ? `<button data-skin="${esc(look.skin)}" style="--c:${esc(look.skin)}" aria-pressed="true" aria-label="From your scan"></button>` : ''}</div><div class="sw" role="group" aria-label="Hair">${HAIR.map((c) => `<button data-hair="${c}" style="--c:${c}" aria-pressed="${look.hair === c}" aria-label="Hair colour ${HAIR.indexOf(c) + 1}"></button>`).join('')}</div>${chips('hs', HAIRSTYLES, hairOf(look, p?.sex), 'Hair')}${chips('bd', BEARDS, look.beard || 'none', 'Beard')}${chips('fz', FUZZ, look.fuzz || (p?.sex === 'female' ? 'none' : 'light'), 'Body hair')}
      <fieldset class="chips"><legend>Units</legend>${[['us', 'lb, inches'], ['metric', 'kg, cm']].map(([k, n]) => `<label><input type="radio" name="yu" value="${k}" ${(metric() ? 'metric' : 'us') === k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset></section>
    ${sync.locked ? '' : `<section class="card"><h2>Backup</h2><p>${sync.user ? 'Your account already keeps a copy. You can also save one yourself.' : 'Safari can clear data for sites you don\u2019t open for a while. Add Morrow to your Home Screen, and save a backup now and then.'}</p><div class="row"><button class="ghost" data-y="export">Save backup</button><label class="ghost btn">Restore<input type="file" accept="application/json,.json" id="imp" hidden></label></div>${store.unclaimed && store.local('declined') ? '<button class="link" data-act="claim">Add what was saved here before accounts</button>' : ''}</section>`}`}
    <p class="quiet">Body model based on MakeHuman assets (CC0). Muscle detail adapted from <a href="https://github.com/Charleeh/ecorche" rel="noopener" target="_blank">Écorché</a>, based on BodyParts3D © The Database Center for Life Science (CC BY 4.0) and Z-Anatomy by Gauthier Kervyn, <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noopener" target="_blank">CC BY-SA 4.0</a>. Figures and projections are estimates, not medical advice.</p>`;
  const setLook = (o) => store.set('look', { ...store.get('look'), ...o });
  $$('[data-skin]', el).forEach((x) => (x.onclick = () => setLook({ skin: x.dataset.skin, skinPicked: true }))); $$('[data-hair]', el).forEach((x) => (x.onclick = () => setLook({ hair: x.dataset.hair, hairPicked: true }))); for (const [n, k] of [['hs', 'hairStyle'], ['bd', 'beard'], ['fz', 'fuzz']]) $$(`[name=${n}]`, el).forEach((x) => (x.onchange = () => setLook({ [k]: x.value }))); $$('[name=yu]', el).forEach((x) => (x.onchange = () => setLook({ units: x.value })));
  if (!sync.locked) $('#imp', el).onchange = async (e) => { try { store.import(await e.target.files[0].text()); toast('Backup restored'); } catch { toast('That file isn\u2019t a Morrow backup'); } };
  const f = $('.acc', el); if (f) f.onsubmit = async (e) => { e.preventDefault(); const em = $('#em', el).value.trim(), pw = $('#pw', el).value, er = $('.err', el), bt = $('.primary', f); er.textContent = ''; if (accMode === 'up' && pw.length < 8) { er.textContent = 'Use at least 8 characters.'; return; } bt.disabled = true; try { await (accMode === 'up' ? signUp : signIn)(em, pw); toast('Signed in'); } catch (x) { er.textContent = x.message; } bt.disabled = false; };
  const d = $('[data-del-acc]', el); if (d) d.onsubmit = async (e) => { e.preventDefault(); try { await deleteAccount($('input', d).value); toast('Account deleted'); } catch (x) { toast(x.message); } };
  el.onclick = async (e) => {
    const a = e.target.closest('[data-y]')?.dataset.y; if (!a) return;
    if (a === 'mode') { const em = $('#em', el).value; accMode = accMode === 'in' ? 'up' : 'in'; app.render(); $('#em').value = em; }
    if (a === 'reset') { const em = $('#em', el).value.trim(); if (!em) return ($('.err', el).textContent = 'Type your email first.'); try { await resetPassword(em); toast('If that account exists, a reset email is on its way'); } catch (x) { $('.err', el).textContent = x.message; } }
    if (a === 'out' || a === 'wipe') { try { await signOut(a === 'wipe'); toast('Signed out'); } catch (x) { toast(x.message); } }
    if (a === 'export') { const u = URL.createObjectURL(new Blob([store.export()], { type: 'application/json' })), l = Object.assign(document.createElement('a'), { href: u, download: `morrow-backup-${today()}.json` }); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  };
}

// ---------- Tablet side panel ----------
export function sideView(el, app) {
  const p = profile(); if (!p || !plan()?.sessions) { el.innerHTML = `<section class="card"><h2>Your plan goes here</h2><p>After set-up, this side shows your next workout, today\u2019s food and your projection while you explore.</p></section>`; return; }
  const b = bodies(app.model), n = nextSession(), t = b.targets, day = store.item('meals', today())?.items || [], eat = (k) => total(day, k), pr = b.pr;
  el.innerHTML = `<section class="card"><h2>${n.in === 0 ? 'Today' : n.in === 1 ? 'Tomorrow' : DAYS[n.s.day]}: ${n.s.name}</h2><ul class="mini">${n.s.items.map((x) => `<li><button data-act="show" data-move="${x.move}" data-g="${x.group}">${esc(x.name)}</button><span>${x.sets} x ${esc(x.reps)}</span></li>`).join('')}</ul><div class="row startrow">${modes(n.s.id)}</div></section>
    <section class="card"><h2>Food today</h2><div class="macros two">${[['Calories', eat('kcal'), t.kcal, ''], ['Protein', eat('p'), t.protein, ' g']].map(([l, v, g, u]) => `<div><span>${l}</span><strong>${v.toLocaleString()}<small> of ${g.toLocaleString()}${u}</small></strong><i class="bar"><b style="width:${Math.min(100, (v / g) * 100)}%"></b></i></div>`).join('')}</div><div class="row"><button class="ghost" data-act="meal">Scan a meal</button><a class="link" href="#meals">Add food</a></div></section>
    <section class="card"><h2>Estimate for week ${pr.weeks}</h2>${deltaTable(b)}</section>`;
}
export function deltaTable(b) {
  const pr = b.pr, L = LEN(), M = MASS(), rows = [['Weight', mass(b.p.weight, 0), mass(pr.weight, 0), signed((pr.weight - b.p.weight) * M.k, 0, M.u)], ['Body fat', Math.round(pr.bf0) + '%', Math.round(pr.bf1) + '%', signed(pr.bf1 - pr.bf0, 0, 'pts')], ...[['Waist', 'waist'], ['Chest', 'chest'], ['Upper arm', 'arm'], ['Thigh', 'thigh']].map(([n, k]) => [n, len(b.m[k]), len(pr.m[k] ?? b.m[k]), signed(((pr.m[k] ?? b.m[k]) - b.m[k]) * L.k, 1, L.u)])];
  return `<table class="delta"><thead><tr><th scope="col"><span class="sr">Measure</span></th><th scope="col">Now</th><th scope="col">Week ${pr.weeks}</th><th scope="col">Change</th></tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table><p class="quiet">Based on averages. Your own results will vary.</p>`;
}
