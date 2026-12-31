// Everything the app plays goes through here, so it never pauses or lowers music from another app.
// iPhone and iPad: the page is marked "ambient", which iOS mixes with whatever is playing (and mutes with the silent switch).
// Phones where a page can't ask for that stay silent and rely on the flash. Never use <audio> or a video with sound: those stop other apps.
let ctx, mixes = false;
export function canMix(nav) {
  if (nav.audioSession) { try { nav.audioSession.type = 'ambient'; return nav.audioSession.type === 'ambient'; } catch { return false; } }
  return !(/Android|iPhone|iPad|iPod/i.test(nav.userAgent) || (/Mac/.test(nav.userAgent) && nav.maxTouchPoints > 1)); // computers mix every app
}
export const startSound = () => (mixes = canMix(navigator));
export const soundWorks = () => mixes;
// Browsers only allow sound after a tap, so call this from one.
export function readySound() { if (!mixes) return; try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { /* no sound on this device */ } }
export function endSound() { const c = ctx; ctx = null; c?.close().catch(() => {}); }
export function beep(n = 1) {
  if (!mixes || ctx?.state !== 'running') return;
  for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.22; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.2); }
}
// The cue that always works: the screen edge lights up, and phones that can, buzz.
export function flash() { navigator.vibrate?.([80, 60, 80]); const f = Object.assign(document.createElement('div'), { className: 'flash' }); f.setAttribute('aria-hidden', 'true'); document.body.append(f); setTimeout(() => f.remove(), 2400); }
