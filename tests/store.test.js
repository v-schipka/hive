'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../src/main/store.js');

function tmpStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hive-'));
  return { dir, file: path.join(dir, 'data.json'), store: new Store(path.join(dir, 'data.json')).load() };
}

test('a new store starts empty', () => {
  const { store } = tmpStore();
  assert.equal(store.orbPos, null);
  assert.equal(store.entries.length, 0);
  assert.equal(store.autostartAsked, false);
});

test('entries are validated and persisted', () => {
  const { store, file } = tmpStore();
  assert.equal(store.add({ type: 'link', title: '', url: 'https://a.b' }).ok, false);
  assert.equal(store.add({ type: 'link', title: 'x', url: 'javascript:alert(1)' }).ok, false);
  assert.equal(store.add({ type: 'link', title: 'x', url: 'file:///etc/passwd' }).ok, false);
  assert.equal(store.add({ type: 'text', title: 'x', text: '   ' }).ok, false);
  assert.equal(store.add({ type: 'formatter', title: 'x', code: '' }).ok, false);
  assert.equal(store.add({ type: 'nope', title: 'x' }).ok, false);

  const l = store.add({ type: 'link', title: ' Docs ', url: 'example.com/a' });
  assert.ok(l.ok);
  assert.equal(l.entry.url, 'https://example.com/a');      // missing scheme is added
  assert.equal(l.entry.title, 'Docs');                    // trimmed
  const again = new Store(file).load();
  assert.equal(again.entries.length, 1);
  assert.equal(again.entries[0].title, 'Docs');
});

test('update and remove', () => {
  const { store } = tmpStore();
  const t = store.add({ type: 'text', title: 'a', text: 'hello' }).entry;
  assert.ok(store.update(t.id, { text: 'changed' }).ok);
  assert.equal(store.entries[0].text, 'changed');
  assert.equal(store.entries[0].title, 'a');
  assert.equal(store.update(t.id, { title: '' }).ok, false);
  assert.equal(store.update('missing', { title: 'x' }).ok, false);
  assert.equal(store.remove(t.id), true);
  assert.equal(store.remove(t.id), false);
});

test('old Theo Assistant data is taken over: entries stay, level and Shimeji keys go', () => {
  const { dir, file } = tmpStore();
  fs.writeFileSync(file, JSON.stringify({ version: 1, level: 2, trapped: true, levelUpSeen: false, basePos: { x: 1, y: 2 }, autostartAsked: true,
    entries: [{ id: 'a', type: 'text', title: 't', text: 'x' }] }));
  const s = new Store(file).load();
  assert.equal(s.entries.length, 1);
  assert.equal(s.autostartAsked, true);
  for (const k of ['level', 'trapped', 'levelUpSeen', 'basePos']) assert.ok(!(k in s.data), k);
  s.save();
  assert.ok(!/level|trapped/.test(fs.readFileSync(file, 'utf8')));
  void dir;
});

test('the orb position is stored and validated', () => {
  const { store, file } = tmpStore();
  store.orbPos = { x: 10.4, y: 20.6 };
  assert.deepEqual(new Store(file).load().orbPos, { x: 10, y: 21 });
  store.orbPos = { x: 'a' };
  assert.equal(store.orbPos, null);
});

test('a corrupt file is moved aside and the app starts fresh', () => {
  const { dir, file } = tmpStore();
  fs.writeFileSync(file, '{ this is not json');
  const s = new Store(file).load();
  assert.equal(s.entries.length, 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.includes('.corrupt-')));
});

test('the TEMP entry is never written to disk', () => {
  const { store, file } = tmpStore();
  store.add({ type: 'text', title: 'a', text: 'b' });
  assert.ok(!/temp/i.test(fs.readFileSync(file, 'utf8')));
});

test('groups: entries can be arranged into a group, groups do not nest, deleting a group keeps its entries', () => {
  const { store, file } = tmpStore();
  const g = store.add({ type: 'group', title: ' Work ' }).entry;
  assert.equal(g.title, 'Work');
  assert.equal(store.add({ type: 'group', title: '' }).ok, false);
  const a = store.add({ type: 'text', title: 'a', text: 'x' }).entry, b = store.add({ type: 'text', title: 'b', text: 'y' }).entry;
  const g2 = store.add({ type: 'group', title: 'Other' }).entry;
  store.arrange([{ id: a.id, group: null }, { id: g.id, group: null }, { id: b.id, group: g.id }, { id: g2.id, group: g.id }, { id: 'nope', group: null }]);
  assert.deepEqual(store.entries.map((e) => e.title), ['a', 'Work', 'b', 'Other']);
  assert.equal(store.entries.find((e) => e.id === b.id).group, g.id);
  assert.equal(store.entries.find((e) => e.id === g2.id).group, undefined, 'a group never sits in a group');
  assert.equal(new Store(file).load().entries.find((e) => e.id === b.id).group, g.id, 'persisted');
  assert.equal(store.update(g.id, { title: 'Office' }).ok, true);
  assert.equal(store.entries.find((e) => e.id === g.id).title, 'Office');
  store.remove(g.id);
  assert.equal(store.entries.find((e) => e.id === b.id).group, undefined);
  assert.equal(store.entries.length, 3);
});

test('an entry that points to a group that does not exist is moved to the top level when loading', () => {
  const { file } = tmpStore();
  fs.writeFileSync(file, JSON.stringify({ version: 2, entries: [{ id: 'a', type: 'text', title: 't', text: 'x', group: 'gone' }] }));
  assert.equal(new Store(file).load().entries[0].group, undefined);
});

test('a new store seeds the three default schedules once', () => {
  const { store, file } = tmpStore();
  assert.equal(store.schedules.length, 2);
  assert.equal(store.pausedAll, false);
  store.save();
  const again = new Store(file).load();
  assert.equal(again.schedules.length, 2);
  assert.deepEqual(again.schedules.map((s) => s.id), store.schedules.map((s) => s.id));
  // deleting them all does not bring them back
  for (const s of again.schedules.slice()) again.removeSchedule(s.id);
  assert.equal(new Store(file).load().schedules.length, 0);
});

test('an old store without schedules gets the defaults', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hive-'));
  const file = path.join(dir, 'data.json');
  fs.writeFileSync(file, JSON.stringify({ version: 2, theme: 'dark', entries: [{ id: 'a', type: 'text', title: 't', text: 'x' }] }));
  const s = new Store(file).load();
  assert.equal(s.schedules.length, 2);
  assert.equal(s.entries.length, 1);
  assert.equal(s.theme, 'dark');
});

test('schedules are validated, edited, touched and removed', () => {
  const { store, file } = tmpStore();
  const now = Date.now();
  assert.equal(store.addSchedule({ text: '', mode: 'interval', every: { value: 1, unit: 'hours' } }, now).ok, false);
  const r = store.addSchedule({ text: 'Call mum', color: 'purple', mode: 'time', time: '18:00', repeat: false }, now);
  assert.ok(r.ok && r.schedule.nextAt > now && r.schedule.repeat === false && r.schedule.type === 'schedule');
  const id = r.schedule.id;
  assert.equal(store.updateSchedule(id, { text: 'Call dad' }, now).schedule.text, 'Call dad');
  assert.equal(store.updateSchedule(id, { color: 'nope' }, now).ok, false);
  assert.ok(store.touchSchedule(id, { paused: true, nextAt: 5, text: 'ignored' }));
  const back = new Store(file).load().schedules.find((s) => s.id === id);
  assert.equal(back.paused, true); assert.equal(back.nextAt, 5); assert.equal(back.text, 'Call dad');
  store.pausedAll = true;
  assert.equal(new Store(file).load().pausedAll, true);
  assert.ok(store.removeSchedule(id));
  assert.equal(store.removeSchedule(id), false);
});

test('untouched schedules of the first version move to the new defaults, edited ones stay', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hive-'));
  const file = path.join(dir, 'data.json');
  const old = new Store(file).load();
  for (const s of old.schedules.slice()) old.removeSchedule(s.id);
  const mk = (t, v, u, st) => old.addSchedule({ text: t, color: 'green', mode: 'interval', every: { value: v, unit: u }, start: st }, Date.now()).schedule;
  mk('Stand up and stretch!', 1, 'hours', '00:30'); mk('Time for a coffee', 2, 'hours', '00:00'); mk('Drink a glass of water', 15, 'minutes', '00:15');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')); delete raw.defaultsRev; fs.writeFileSync(file, JSON.stringify(raw));
  const s = new Store(file).load();
  const by = (t) => s.schedules.find((x) => x.text === t);
  assert.equal(by('Stand up and stretch!').every.value, 2);
  assert.equal(by('Time for a coffee'), undefined);
  assert.equal(by('Drink a glass of water').every.value, 15);   // the user changed this one, it stays
});
