'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../src/shared/breaks.js');

test('stretch every hour, coffee every two hours', () => {
  const ev = B.eventsBetween(0, 480);
  assert.deepEqual(ev.filter((e) => e.type === 'stretch').map((e) => e.at), [30, 90, 150, 210, 270, 330, 390, 450]);
  assert.deepEqual(ev.filter((e) => e.type === 'coffee').map((e) => e.at), [120, 240, 360, 480]);
});

test('two breaks never go off at the same time, nor within 30 minutes', () => {
  const ev = B.eventsBetween(0, 60 * 24 * 14);
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].at - ev[i - 1].at >= 30, 'too close: ' + JSON.stringify([ev[i - 1], ev[i]]));
  assert.equal(new Set(ev.map((e) => e.at)).size, ev.length);
});

test('nextAfter', () => {
  assert.deepEqual(B.nextAfter(0), { type: 'stretch', at: 30 });
  assert.deepEqual(B.nextAfter(30), { type: 'stretch', at: 90 });
  assert.deepEqual(B.nextAfter(90), { type: 'coffee', at: 120 });
  assert.deepEqual(B.nextAfter(119.9), { type: 'coffee', at: 120 });
  assert.deepEqual(B.nextAfter(120), { type: 'stretch', at: 150 });
  assert.deepEqual(B.nextAfter(241), { type: 'stretch', at: 270 });
});

test('lastDue only returns the newest missed event', () => {
  assert.equal(B.lastDue(0, 29), null);
  assert.deepEqual(B.lastDue(0, 31), { type: 'stretch', at: 30 });
  assert.deepEqual(B.lastDue(30, 125), { type: 'coffee', at: 120 });
  assert.deepEqual(B.lastDue(130, 400), { type: 'stretch', at: 390 });
});

test('progress fills towards the next break', () => {
  assert.equal(B.progress(15, 0).ratio, 0.5);
  assert.equal(B.progress(105, 90).ratio, 0.5);
  assert.equal(B.progress(105, 90).next.type, 'coffee');
});
