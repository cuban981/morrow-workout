import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, store } from '../src/store.js';
test('two devices can both add entries', () => assert.deepEqual(Object.keys(merge('logs', { a: { t: 1 } }, { b: { t: 2 } })), ['a', 'b']));
test('a newer delete wins, an older one does not', () => { assert.equal(merge('logs', { a: { t: 1 } }, { a: { t: 2, del: true } }).a.del, true); assert.equal(merge('logs', { a: { t: 3 } }, { a: { t: 2, del: true } }).a.del, undefined); });
test('newest settings win', () => { assert.equal(merge('plan', { t: 5, v: 1 }, { t: 4, v: 2 }).v, 1); assert.equal(merge('plan', { t: 5, v: 1 }, { t: 6, v: 2 }).v, 2); assert.equal(merge('plan', { t: 5, v: 1 }, null).v, 1); });

// Accounts sharing one device
const mem = new Map(); globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const before = (owner) => JSON.stringify({ profile: { t: 5, v: { weight: 80 } }, logs: { L1: { t: 5, at: 1 } }, local: { equip: 'gym', ...(owner && { owner }) } });
test('signed out shows only a sample person and saves nothing for later', () => { mem.clear(); mem.set('morrow.v1', before()); store.open('a'); store.set('profile', { weight: 71 }); mem.delete('morrow.u.a'); store.close(); assert.equal(store.get('profile').source, 'sample'); assert.equal(store.unclaimed, false); store.set('profile', { weight: 1 }); assert.equal(mem.size, 1); });
test('data from before accounts waits until someone claims it', () => {
  mem.clear(); mem.set('morrow.v1', before()); store.open('a'); assert.equal(store.get('profile'), null); assert.equal(store.unclaimed, true);
  store.claim(); assert.equal(store.get('profile').weight, 80); assert.equal(store.local('equip'), 'gym'); assert.equal(mem.has('morrow.v1'), false);
  store.open('b'); assert.equal(store.get('profile'), null); assert.equal(store.list('logs').length, 0); assert.equal(store.unclaimed, false);
  store.open('a'); assert.equal(store.list('logs').length, 1);
});
test('data already tied to an account goes only to that account', () => { mem.clear(); mem.set('morrow.v1', before('a')); store.open('b'); assert.equal(store.unclaimed, false); assert.equal(store.get('profile'), null); store.open('a'); assert.equal(store.get('profile').weight, 80); assert.equal(mem.has('morrow.v1'), false); });
test('forgetting an account removes only its copy', () => { mem.clear(); store.open('a'); store.set('profile', { weight: 70 }); store.open('b'); store.set('profile', { weight: 90 }); store.forget('b'); assert.equal(store.get('profile').source, 'sample'); store.open('a'); assert.equal(store.get('profile').weight, 70); assert.equal(mem.has('morrow.u.b'), false); });

test('the demo keeps its two people apart and never leaks into an account', () => {
  mem.clear(); store.close(); assert.equal(store.demo, 'male'); store.set('profile', { ...store.get('profile'), weight: 99 });
  store.showSample('female'); assert.equal(store.get('profile').sex, 'female'); assert.ok(store.list('logs').length > 10); assert.ok(store.list('logs').every((l) => l.at < Date.now()));
  store.showSample('male'); assert.equal(store.get('profile').weight, 99);
  store.open('c'); assert.equal(store.demo, null); assert.equal(store.get('profile'), null); assert.equal(store.list('logs').length, 0); assert.equal(store.unclaimed, false);
  store.showSample('female'); assert.equal(store.get('profile'), null);
  store.close(); assert.equal(store.get('profile').weight, 80);
});
