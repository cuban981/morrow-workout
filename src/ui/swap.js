// Swap sheet, opened from a workout in either mode.
import { store } from '../store.js';
import { plan } from '../me.js';
import { MUSCLES } from '../data/exercises.js';
import { swapsFor, swapIn, find } from '../logic/swap.js';
import { $, $$, esc, toast } from './kit.js';

const live = () => store.local('live'), done = (w) => w.ex.reduce((n, x) => n + x.sets.filter((s) => s.ok).length, 0);
export const swapButton = (x, attr) => `<button class="swap" ${attr} aria-label="Swap ${esc(x.name)} for another exercise">Swap</button>`;
export function openSwap(i, start, redraw) {
  const dlg = $('#sheet'), x = live().ex[i], equip = plan()?.equip || 'gym', gear = equip === 'gym' && find(x)?.kit.length, mine = store.get('plan');
  const lists = { taken: swapsFor(live(), i, 'taken', equip), none: swapsFor(live(), i, 'none', equip) }, same = String(lists.taken.map((e) => e.name).sort()) === String(lists.none.map((e) => e.name).sort());
  let why = 'taken';
  const draw = () => {
    const l = lists[why], other = l.length && l[0].group !== x.group, some = x.sets.some((s) => s.ok), muscle = MUSCLES[x.group].name.toLowerCase();
    dlg.innerHTML = `<form method="dialog" novalidate class="swaps"><header class="sheet-head"><div><h2>Swap ${esc(x.name)}</h2><p>For today only. ${some ? 'The sets you\u2019ve done stay in your log.' : 'Your program stays the same.'}</p></div><button type="button" class="icon" data-x aria-label="Close">\u2715</button></header>
      ${same ? '' : `<fieldset class="chips"><legend>Why swap?</legend>${[['taken', gear ? 'Machine taken' : 'Something different'], ['none', 'No equipment']].map(([k, t]) => `<label><input type="radio" name="why" value="${k}" ${k === why ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`}
      <div><p class="quiet" aria-live="polite">${!l.length ? `There is no other ${muscle} exercise that fits. You can skip this one instead.` : other ? `Nothing else trains mainly ${muscle}, but these work it too.` : `Also for ${muscle}, closest match first.`}</p>
      <ul class="lines">${l.map((e, n) => `<li><button type="button" class="name" data-n="${n}">${esc(e.name)}<small>${e.kit.length ? `Needs ${esc(e.kit.join(' and '))}` : 'No equipment'}</small></button></li>`).join('')}</ul></div></form>`;
    $('[data-x]', dlg).onclick = () => dlg.close();
    $('form', dlg).onsubmit = (e) => e.preventDefault();
    $$('[name=why]', dlg).forEach((r) => (r.onchange = () => { why = r.value; draw(); $(`[value=${why}]`, dlg).focus(); }));
    $$('[data-n]', dlg).forEach((b) => (b.onclick = () => choose(l[b.dataset.n])));
  };
  const choose = (e) => {
    dlg.close(); const w = live(); if (!w || w.ex[i]?.name !== x.name) return;
    const before = structuredClone(w), at = swapIn(w, i, e, (y, n) => start(y, n, w.easy)); store.local('live', w); redraw(at);
    toast(`Swapped to ${e.name}`, { label: 'Undo', run: () => { const now = live(); if (now?.start !== w.start || store.get('plan') !== mine) return; if (done(now) !== done(before)) return toast('You\u2019ve done a set since. Tap Swap to change it back.'); store.local('live', before); redraw(i); } });
  };
  draw(); dlg.onclose = () => { dlg.innerHTML = ''; }; dlg.showModal(); dlg.scrollTop = 0;
}
