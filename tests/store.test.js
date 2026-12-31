import test from 'node:test';
import assert from 'node:assert/strict';
import { merge } from '../src/store.js';
test('two devices can both add entries', () => assert.deepEqual(Object.keys(merge('logs', { a: { t: 1 } }, { b: { t: 2 } })), ['a', 'b']));
test('a newer delete wins, an older one does not', () => { assert.equal(merge('logs', { a: { t: 1 } }, { a: { t: 2, del: true } }).a.del, true); assert.equal(merge('logs', { a: { t: 3 } }, { a: { t: 2, del: true } }).a.del, undefined); });
test('newest settings win', () => { assert.equal(merge('plan', { t: 5, v: 1 }, { t: 4, v: 2 }).v, 1); assert.equal(merge('plan', { t: 5, v: 1 }, { t: 6, v: 2 }).v, 2); assert.equal(merge('plan', { t: 5, v: 1 }, null).v, 1); });
