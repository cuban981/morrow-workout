// Meal scan sheet. The photo is held in memory while the sheet is open and is never saved or uploaded.
import { store, today } from '../store.js';
import { search, dish } from '../data/dishes.js';
import { shrink, ScanTimeout } from '../scan/vision.js';
import { loadReader, onProgress, readFood } from '../meal/reader.js';
import { $, $$, esc, num, toast } from './kit.js';

export const WHEN = { b: 'Breakfast', l: 'Lunch', d: 'Dinner', s: 'Snack' };
const SURE = 0.35, SPOTS = [0.3, 0.46]; // below SURE the person picks from the guesses; a tap reads a tight and a wider square around it
const byClock = (h = new Date().getHours()) => (h >= 4 && h < 11 ? 'b' : h >= 11 && h < 15 ? 'l' : h >= 17 && h < 22 ? 'd' : 's');
let dlg, base, photo, url, items, when, finding, note, off, seq = 0;

export function openMeal(opts) {
  base = opts.base; photo = url = null; items = []; finding = null; note = ''; when = byClock(); dlg = $('#sheet');
  draw(); dlg.showModal(); opts.onOpen?.(); loadReader(base).catch(() => {});
  dlg.onclose = () => { off?.(); off = null; if (photo) photo.width = photo.height = 0; photo = url = null; items = []; dlg.innerHTML = ''; opts.onClose?.(); };
}
const picked = () => items.filter((x) => x.food), cal = (x) => Math.round(x.food.kcal * x.n);
const status = (x) => (x.busy ? '<span data-load>Reading\u2026</span>' : x.food ? `${esc(x.food.serving)}, ${cal(x)} cal` : x.guesses.length ? 'Not sure. Which is it?' : 'I can\u2019t name this one. Search for it.');

function draw() {
  const top = dlg.scrollTop, n = picked().length, sum = picked().reduce((s, x) => s + cal(x), 0), busy = items.some((x) => x.busy);
  dlg.innerHTML = `<form method="dialog" novalidate class="meal-scan"><header class="sheet-head"><div><h2>Scan a meal</h2><p>${url ? 'Tap each food on the photo to add it, then set the portions.' : 'Take a photo of your food from above, in good light. It is read on this device and never uploaded or saved.'}</p></div><button type="button" class="icon" data-x aria-label="Close">\u2715</button></header>
    ${url ? `<div class="plate"><button type="button" data-plate aria-label="Your meal. Tap a food to add it"><img src="${url}" alt="">${items.map((x, i) => (x.at ? `<b class="pin" style="left:${x.at.x * 100}%;top:${x.at.y * 100}%">${i + 1}</b>` : '')).join('')}</button></div>` : ''}
    <div class="row"><label class="${url ? 'ghost' : 'primary'} btn">${url ? 'Use another photo' : 'Take or choose a photo'}<input type="file" accept="image/*" id="mealshot" class="sr"></label>${url ? '<button type="button" class="ghost" data-find="new">Add by name</button>' : ''}</div>
    <p class="err" role="alert">${esc(note)}</p>
    ${items.length ? `<ol class="found">${items.map((x, i) => `<li><div class="row"><span class="name"><strong>${i + 1}. ${x.food ? esc(x.food.name) : x.busy ? 'Looking' : 'Unnamed food'}</strong><small aria-live="polite">${status(x)}</small></span>${x.food ? `<span class="step"><button type="button" data-n="-0.5" data-i="${i}" aria-label="Less ${esc(x.food.name)}">\u2212</button><b>${x.n}</b><button type="button" data-n="0.5" data-i="${i}" aria-label="More ${esc(x.food.name)}">+</button></span>` : ''}</div>
      ${x.busy ? '' : `<div class="guess">${x.guesses.map((g, j) => `<button type="button" data-guess="${j}" data-i="${i}" aria-pressed="${g.d === x.food}">${esc(g.d.name)}</button>`).join('')}<button type="button" data-find="${i}">Something else</button><button type="button" data-drop="${i}" aria-label="Remove food ${i + 1}">Remove</button></div>`}
      ${finding === i ? finder() : ''}</li>`).join('')}</ol>` : ''}
    ${finding === 'new' ? finder() : ''}
    ${items.length ? `<fieldset class="chips"><legend>Add to</legend>${Object.entries(WHEN).map(([k, t]) => `<label><input type="radio" name="when" value="${k}" ${k === when ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset><p class="quiet">Calories are typical values for the portion you set, not a measurement of your plate. Sauces and oil add up. Don\u2019t use this to check for allergens.</p>
    <footer><button class="primary" ${n && !busy ? '' : 'disabled'}>${n ? `Add ${n === 1 ? '1 food' : n + ' foods'}, ${sum.toLocaleString()} cal` : 'Name a food to add it'}</button></footer>` : ''}</form>`;
  dlg.scrollTop = top; wire();
}
const finder = () => '<div class="finder"><label class="field" for="foodq"><span>Search foods</span><span class="box"><input id="foodq" type="search" autocomplete="off" enterkeyhint="search" placeholder="Rice, chicken, pizza"></span></label><ul class="lines hits"></ul></div>';

function wire() {
  $('[data-x]', dlg).onclick = () => dlg.close();
  $('form', dlg).onsubmit = (e) => { e.preventDefault(); log(); };
  $('#mealshot', dlg).onchange = (e) => e.target.files[0] && take(e.target.files[0]);
  $$('[name=when]', dlg).forEach((r) => (r.onchange = () => { when = r.value; }));
  $('[data-plate]', dlg)?.addEventListener('click', (e) => {
    if (!e.detail) return add(null); // from a keyboard there is no spot to read, so the whole photo is read
    const r = $('.plate img', dlg).getBoundingClientRect(); add({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
  });
  $('form', dlg).onclick = (e) => {
    const b = e.target.closest('[data-n],[data-guess],[data-find],[data-drop],[data-pick],[data-own]'); if (!b) return; const d = b.dataset, x = items[d.i];
    if (x && (d.n || d.guess)) x.kept = true;
    if (d.n) x.n = Math.min(10, Math.max(0.5, x.n + +d.n));
    else if (d.guess) { x.food = x.guesses[d.guess].d; finding = null; }
    else if (d.drop) { items.splice(+d.drop, 1); finding = null; }
    else if (d.find) { const k = d.find === 'new' ? 'new' : +d.find; return finding === k ? ((finding = null), draw()) : find(k); }
    else if (d.pick) return choose(dish(d.pick));
    else if (d.own) { const kcal = num($('#ownkcal', dlg).value), p = num($('#ownp', dlg).value) || 0; if (!(kcal >= 0 && kcal <= 5000 && p >= 0 && p <= 500)) return toast('Enter the calories for your portion'); return choose({ name: $('#foodq', dlg).value.trim().slice(0, 60), serving: 'your portion', kcal: Math.round(kcal), p: Math.round(p), c: 0, f: 0, own: true }); }
    draw();
  };
  const q = $('#foodq', dlg); if (q) { q.oninput = () => hits(q.value); q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('.hits [data-pick]', dlg)?.click(); } }; }
  off?.(); off = onProgress((v) => $$('[data-load]', dlg).forEach((e) => { e.textContent = v < 1 ? `Getting the food reader ready, ${Math.round(v * 100)}%` : 'Reading\u2026'; }));
}
function hits(text) {
  const name = text.trim(), found = search(name, 8);
  $('.hits', dlg).innerHTML = found.map((f) => `<li><button type="button" class="name" data-pick="${f.id}">${esc(f.name)}<small>${esc(f.serving)}, ${f.kcal} cal</small></button></li>`).join('')
    + (name.length > 1 ? `<li class="own"><span class="name">Not here? Add \u201c${esc(name)}\u201d yourself</span><span class="box"><input id="ownkcal" inputmode="decimal" autocomplete="off" aria-label="Calories"><i>cal</i></span><span class="box"><input id="ownp" inputmode="decimal" autocomplete="off" aria-label="Protein in grams"><i>g protein</i></span><button type="button" class="ghost" data-own="1">Add</button></li>` : '');
}
function find(k) { finding = k; draw(); $('#foodq', dlg).focus(); $('.finder', dlg).scrollIntoView({ block: 'center' }); }
function choose(food) {
  if (!food) return; if (finding === 'new') items.push({ key: ++seq, food, n: 1, guesses: [] }); else if (items[finding]) Object.assign(items[finding], { food, n: 1, kept: true });
  finding = null; draw();
}
async function take(file) {
  note = ''; finding = null; items = []; const mine = ++seq;
  try { const c = await shrink(file); if (!dlg.open || mine !== seq) return; if (photo) photo.width = photo.height = 0; photo = c; url = c.toDataURL('image/jpeg', 0.75); }
  catch (e) { console.warn('meal photo', e); note = 'This photo could not be opened. Try another.'; return draw(); }
  dlg.scrollTop = 0; add(null);
}
async function add(at) {
  const x = { key: ++seq, at, n: 1, guesses: [], busy: true }, from = photo; finding = null; note = '';
  // the first reading covers the whole photo; once the person points at foods one by one, it gives way
  if (at && items.length === 1 && items[0].whole && !items[0].kept) items = [];
  x.whole = !at; items.push(x); draw();
  try { const g = await readFood(base, photo, at ? SPOTS.map((size) => ({ ...at, size })) : undefined); x.guesses = g; if (g[0]?.score >= SURE) x.food = g[0].d; }
  catch (e) { console.warn('meal', e); note = e instanceof ScanTimeout ? 'Reading took too long. You can still search for each food by name.' : 'The food reader could not start. You can still search for each food by name.'; }
  x.busy = false; if (dlg.open && photo === from && items.includes(x)) redraw();
}
// A reading can finish while the person is typing in the search box, so what they typed is put back.
function redraw() { const q = $('#foodq', dlg), text = q?.value, focus = q && document.activeElement === q; draw(); const now = $('#foodq', dlg); if (now && text) { now.value = text; hits(text); } if (focus) now?.focus({ preventScroll: true }); }
function log() {
  const add = picked(); if (!add.length || items.some((x) => x.busy)) return;
  const id = today(), before = store.item('meals', id)?.items || [], next = structuredClone(before);
  for (const { food, n } of add) {
    const hit = !food.own && next.find((i) => i.f === food.id && i.w === when);
    if (hit) hit.n += n; else if (food.own) { const { own, ...values } = food; next.push({ own: values, w: when, n }); } else next.push({ f: food.id, w: when, n });
  }
  store.put('meals', id, { at: Date.now(), items: next }); const to = WHEN[when].toLowerCase(); dlg.close();
  toast(`Added to ${to}`, { label: 'Undo', run: () => store.put('meals', id, { at: Date.now(), items: before }) });
}
