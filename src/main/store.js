'use strict';
/*
 * Persistent storage: one JSON file (default %APPDATA%/Hive/data.json), no cloud.
 * The TEMP clipboard entry is deliberately NOT stored here. It only lives in memory, so it is
 * gone after a close, a quit, a crash or a shutdown.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Schedule = require('../shared/schedule.js');

const LIMITS = { title: 120, url: 2048, text: 200000, code: 50000, entries: 500 };
const TYPES = ['link', 'text', 'formatter', 'group'];   // a group holds other entries (they point to it with `group`)

function defaults() {
  return { version: 2, autostartAsked: false, menuSize: null, orbPos: null, orbImage: false, theme: 'light', entries: [], schedules: [], schedulesSeeded: false, pausedAll: false };
}

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (_) { return false; }
}

// Accepts "example.com/page" as a convenience and turns it into https://example.com/page.
function normalizeUrl(value) {
  let v = String(value || '').trim();
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
  return v;
}

class Store {
  constructor(file) {
    this.file = file;
    this.data = defaults();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = Object.assign(defaults(), parsed);
      if (!Array.isArray(this.data.entries)) this.data.entries = [];
      this.data.entries = this.data.entries.filter((e) => e && TYPES.includes(e.type) && typeof e.id === 'string');
      this.cleanGroups();
      this.cleanSchedules();
      // keys of the old Theo Assistant (levels, Shimeji, home base) are dropped
      for (const k of ['level', 'trapped', 'levelUpSeen', 'basePos']) delete this.data[k];
      this.data.version = 2;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // unreadable or corrupt: keep a copy for the user and start fresh
        try { fs.renameSync(this.file, this.file + '.corrupt-' + Date.now()); } catch (_) { /* ignore */ }
      }
      this.data = defaults();
    }
    this.seedSchedules(Date.now());
    return this;
  }

  // Schedules from the file must be valid and carry their timing fields.
  cleanSchedules() {
    const list = Array.isArray(this.data.schedules) ? this.data.schedules : [];
    this.data.schedules = list.filter((s) => s && typeof s.id === 'string' && typeof Schedule.validate(s) === 'object' && Number.isFinite(s.nextAt) && Number.isFinite(s.anchor))
      .map((s) => Object.assign({}, s, Schedule.validate(s), { paused: !!s.paused, pending: !!s.pending, armedAt: Number(s.armedAt) || Number(s.createdAt) || Date.now() }));
    this.data.pausedAll = !!this.data.pausedAll;
  }

  // The first time Hive runs with schedules (new or upgraded) the three default reminders are created, once.
  seedSchedules(now) {
    if (!this.data.schedulesSeeded) {
      for (const d of Schedule.DEFAULTS) this.addSchedule(d, now, true);
      this.data.schedulesSeeded = true;
      this.data.defaultsRev = 2;
      return;
    }
    // Hive 1.0 started with stretch hourly, coffee every 2 h and water every 30 min. Copies the user never changed move to the new defaults.
    if (this.data.defaultsRev >= 2) return;
    this.data.defaultsRev = 2;
    for (const o of Schedule.OLD_DEFAULTS) {
      const s = this.data.schedules.find((x) => x.text === o.text && x.mode === 'interval' && x.every.value === o.value && x.every.unit === o.unit && x.start === o.start && x.repeat && !x.paused);
      if (!s) continue;
      if (!o.to) { this.removeSchedule(s.id); continue; }
      const v = Schedule.validate({ every: { value: o.to.value, unit: o.to.unit || o.unit } }, s);
      if (typeof v === 'object') Object.assign(s, v, Schedule.plan(v, now), { pending: false });
    }
  }

  // Entries may only point to an existing group, and groups never sit inside groups.
  cleanGroups() {
    const groups = new Set(this.data.entries.filter((e) => e.type === 'group').map((e) => e.id));
    for (const e of this.data.entries) if (e.group && (e.type === 'group' || !groups.has(e.group))) delete e.group;
  }

  save() {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);          // atomic replace, a crash cannot leave half a file
  }

  // ---- simple fields
  get autostartAsked() { return this.data.autostartAsked; }
  set autostartAsked(v) { this.data.autostartAsked = !!v; this.save(); }
  get orbPos() { return this.data.orbPos; }
  set orbPos(v) {
    const ok = v && Number.isFinite(v.x) && Number.isFinite(v.y);
    this.data.orbPos = ok ? { x: Math.round(v.x), y: Math.round(v.y) } : null;
    this.save();
  }
  get orbImage() { return this.data.orbImage === true; }
  set orbImage(v) { this.data.orbImage = !!v; this.save(); }
  get orbImagePath() { return path.join(path.dirname(this.file), 'orb-image.png'); }
  get theme() { return this.data.theme === 'dark' ? 'dark' : 'light'; }
  set theme(v) { this.data.theme = v === 'dark' ? 'dark' : 'light'; this.save(); }
  get menuSize() { return this.data.menuSize; }
  set menuSize(v) {
    const ok = v && Number.isFinite(v.w) && Number.isFinite(v.h);
    this.data.menuSize = ok ? { w: Math.round(v.w), h: Math.round(v.h) } : null;
    this.save();
  }
  get entries() { return this.data.entries; }
  get schedules() { return this.data.schedules; }
  get pausedAll() { return !!this.data.pausedAll; }
  set pausedAll(v) { this.data.pausedAll = !!v; this.save(); }

  // ---- entries
  validate(input, existing) {
    const type = existing ? existing.type : input.type;
    if (!TYPES.includes(type)) return 'Unknown entry type.';
    const out = {};
    if ('title' in input || !existing) {
      const title = String(input.title == null ? '' : input.title).trim();
      if (!title) return 'Please enter a title.';
      if (title.length > LIMITS.title) return 'The title is too long.';
      out.title = title;
    }
    if (type === 'link' && ('url' in input || !existing)) {
      const url = normalizeUrl(input.url);
      if (!url) return 'Please enter a link.';
      if (url.length > LIMITS.url) return 'The link is too long.';
      if (!isHttpUrl(url)) return 'Only http and https links are supported.';
      out.url = url;
    }
    if (type === 'text' && ('text' in input || !existing)) {
      const text = String(input.text == null ? '' : input.text);
      if (!text.trim()) return 'Please enter a text.';
      if (text.length > LIMITS.text) return 'The text is too long.';
      out.text = text;
    }
    if (type === 'formatter' && ('code' in input || !existing)) {
      const code = String(input.code == null ? '' : input.code);
      if (!code.trim()) return 'Please enter some JavaScript.';
      if (code.length > LIMITS.code) return 'The JavaScript is too long.';
      out.code = code;
    }
    return out;
  }

  add(input) {
    if (this.data.entries.length >= LIMITS.entries) return { ok: false, error: 'You reached the limit of ' + LIMITS.entries + ' entries.' };
    const v = this.validate(input, null);
    if (typeof v === 'string') return { ok: false, error: v };
    const entry = Object.assign({ id: crypto.randomUUID(), type: input.type, createdAt: Date.now() }, v);
    this.data.entries.push(entry);
    this.save();
    return { ok: true, entry };
  }

  update(id, patch) {
    const entry = this.data.entries.find((e) => e.id === id);
    if (!entry) return { ok: false, error: 'This entry does not exist anymore.' };
    const v = this.validate(patch || {}, entry);
    if (typeof v === 'string') return { ok: false, error: v };
    Object.assign(entry, v);
    this.save();
    return { ok: true, entry };
  }

  remove(id) {
    const n = this.data.entries.length;
    // deleting a group keeps its entries: they move out to the top level
    for (const e of this.data.entries) if (e.group === id) delete e.group;
    this.data.entries = this.data.entries.filter((e) => e.id !== id);
    if (this.data.entries.length !== n) this.save();
    return this.data.entries.length !== n;
  }

  // ---- schedules
  addSchedule(input, now, quiet) {
    if (this.data.schedules.length >= Schedule.LIMITS.count) return { ok: false, error: 'You reached the limit of ' + Schedule.LIMITS.count + ' reminders.' };
    const v = Schedule.validate(input, null);
    if (typeof v === 'string') return { ok: false, error: v };
    const s = Object.assign({ id: crypto.randomUUID(), type: 'schedule', createdAt: now, paused: false, pending: false }, v, Schedule.plan(v, now));
    this.data.schedules.push(s);
    if (!quiet) this.save();
    return { ok: true, schedule: s };
  }

  // Editing starts the schedule afresh (new grid, new first run).
  updateSchedule(id, input, now) {
    const s = this.data.schedules.find((x) => x.id === id);
    if (!s) return { ok: false, error: 'This reminder does not exist anymore.' };
    const v = Schedule.validate(input, s);
    if (typeof v === 'string') return { ok: false, error: v };
    Object.assign(s, v, Schedule.plan(v, now), { pending: false });
    this.save();
    return { ok: true, schedule: s };
  }

  // Internal timing fields (nextAt, paused, pending, anchor, armedAt) only.
  touchSchedule(id, fields) {
    const s = this.data.schedules.find((x) => x.id === id);
    if (!s) return false;
    for (const k of ['nextAt', 'paused', 'pending', 'anchor', 'armedAt']) if (k in fields) s[k] = fields[k];
    this.save();
    return true;
  }

  removeSchedule(id) {
    const n = this.data.schedules.length;
    this.data.schedules = this.data.schedules.filter((s) => s.id !== id);
    if (this.data.schedules.length !== n) this.save();
    return this.data.schedules.length !== n;
  }

  // New order of the entries, given as a list of ids. Unknown ids are ignored, entries that are
  // missing from the list keep their relative order at the end.
  reorder(ids) {
    if (!Array.isArray(ids)) return false;
    const byId = new Map(this.data.entries.map((e) => [e.id, e]));
    const seen = new Set();
    const next = [];
    for (const id of ids) { const e = byId.get(id); if (e && !seen.has(id)) { seen.add(id); next.push(e); } }
    for (const e of this.data.entries) if (!seen.has(e.id)) next.push(e);
    const same = next.every((e, i) => e === this.data.entries[i]);
    if (!same) { this.data.entries = next; this.save(); }
    return true;
  }

  // The whole layout in one go: [{ id, group }] in display order (group is a group id or null).
  // Entries that are missing from the list keep their place at the end, unknown ids are ignored.
  arrange(items) {
    if (!Array.isArray(items)) return false;
    const byId = new Map(this.data.entries.map((e) => [e.id, e]));
    const groups = new Set(this.data.entries.filter((e) => e.type === 'group').map((e) => e.id));
    const seen = new Set(), next = [];
    for (const it of items) {
      const e = it && byId.get(String(it.id));
      if (!e || seen.has(e.id)) continue;
      seen.add(e.id); next.push(e);
      if (e.type !== 'group' && it.group && groups.has(String(it.group))) e.group = String(it.group); else delete e.group;
    }
    for (const e of this.data.entries) if (!seen.has(e.id)) next.push(e);
    this.data.entries = next;
    this.cleanGroups();
    this.save();
    return true;
  }
}

module.exports = { Store, LIMITS, TYPES, isHttpUrl, normalizeUrl };
