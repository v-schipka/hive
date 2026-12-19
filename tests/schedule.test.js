'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/shared/schedule.js');

const base = { text: 'Water', color: 'blue', mode: 'interval', every: { value: 30, unit: 'minutes' } };
const at = (h, m, d = 0) => new Date(2026, 5, 10 + d, h, m, 0, 0).getTime();

test('validation', () => {
  assert.equal(typeof S.validate({}, null), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { text: '  ' })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { text: 'x'.repeat(121) })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { color: 'red' })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { every: { value: 0, unit: 'hours' } })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { every: { value: 1.5, unit: 'hours' } })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { every: { value: 1000, unit: 'hours' } })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { every: { value: 2, unit: 'weeks' } })), 'string');
  assert.equal(typeof S.validate(Object.assign({}, base, { start: '25:00' })), 'string');
  assert.equal(typeof S.validate({ text: 'x', mode: 'time', time: '' }), 'string');
  assert.equal(typeof S.validate({ text: 'x', mode: 'nope' }), 'string');
  const v = S.validate(Object.assign({}, base, { text: ' Water ' }));
  assert.equal(v.text, 'Water'); assert.equal(v.repeat, true); assert.equal(v.sound, true); assert.equal(v.start, '');
  const t = S.validate({ text: 'x', mode: 'time', time: '08:30', repeat: false, sound: false });
  assert.equal(t.time, '08:30'); assert.equal(t.repeat, false); assert.equal(t.sound, false);
  // editing merges over the existing schedule
  assert.equal(S.validate({ text: 'New' }, Object.assign({}, v)).every.value, 30);
});

test('interval without a start time: first run after one interval', () => {
  const v = S.validate(base), now = at(10, 7);
  const p = S.plan(v, now);
  assert.equal(p.nextAt, now + 30 * 60000);
  const s = Object.assign({}, v, p);
  assert.equal(S.advance(s, p.nextAt), p.nextAt + 30 * 60000);       // stays on its grid
  assert.equal(S.advance(s, p.nextAt + 12345), p.nextAt + 30 * 60000);
});

test('interval with a start time lines up on that time', () => {
  const v = S.validate(Object.assign({}, base, { every: { value: 2, unit: 'hours' }, start: '14:00' }));
  assert.equal(S.plan(v, at(9, 0)).nextAt, at(14, 0));               // start still ahead: first reminder at the start time
  assert.equal(S.plan(v, at(15, 10)).nextAt, at(16, 0));             // start passed: next grid point
  const s = Object.assign({}, v, S.plan(v, at(9, 0)));
  assert.equal(S.advance(s, at(14, 0)), at(16, 0));
  assert.equal(S.advance(s, at(23, 59)), at(0, 0, 1));
});

test('set time repeats daily or runs once', () => {
  const v = S.validate({ text: 'x', mode: 'time', time: '08:30' });
  assert.equal(S.plan(v, at(7, 0)).nextAt, at(8, 30));
  assert.equal(S.plan(v, at(9, 0)).nextAt, at(8, 30, 1));
  const s = Object.assign({}, v, S.plan(v, at(7, 0)));
  assert.equal(S.advance(s, at(8, 30)), at(8, 30, 1));
});

test('missed counts', () => {
  const s = Object.assign({}, S.validate(base), S.plan(S.validate(base), at(10, 0)));   // next 10:30
  assert.equal(S.missedCount(s, at(10, 31)), 1);
  assert.equal(S.missedCount(s, at(12, 1)), 4);                      // 10:30, 11:00, 11:30, 12:00
});

test('the default schedules never go off at the same time', () => {
  for (const d of [0, 100, 200]) {          // different days, including ones around daylight saving changes
    const start = at(0, 0, d);
    const list = S.DEFAULTS.map((x) => { const v = S.validate(x); return Object.assign({}, v, S.plan(v, start)); });
    const seen = new Map();
    for (const s of list) {
      let t = s.nextAt;
      for (let i = 0; i < 60 * 48 && t < start + 2 * 86400000; i++) {
        assert.ok(!seen.has(t), 'two reminders at ' + new Date(t).toString());
        seen.set(t, s.text);
        t = S.advance(s, t);
      }
    }
    assert.ok(seen.size > 60);
  }
  assert.deepEqual(S.DEFAULTS.map((d) => d.text), ['Stand up and stretch!', 'Drink a glass of water']);
});
