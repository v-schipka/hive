'use strict';
/*
 * Reminder schedules (pure, no Electron).
 *
 * A schedule is either an INTERVAL ("every 2 hours", optionally lined up on a start time such as 14:00)
 * or a SET TIME ("at 08:30", every day when it repeats). It either repeats or runs only once.
 * All times are epoch milliseconds; "HH:MM" values are local clock times.
 */
const MIN = 60000;
const UNITS = { minutes: MIN, hours: 60 * MIN, days: 1440 * MIN };
const DAY = 1440 * MIN;
const COLORS = ['green', 'blue', 'yellow', 'orange', 'pink', 'purple'];
const HEX = { green: '#14A44D', blue: '#1F7AE0', yellow: '#E0A800', orange: '#F26B0F', pink: '#E8247F', purple: '#7C3AED' };
const LIMITS = { text: 120, count: 100, every: 999 };
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

// The schedules every new Hive starts with. They are lined up so that the two never go off at the same time:
// stretching at half past every second hour, water at a quarter past every hour.
const DEFAULTS = [
  { text: 'Stand up and stretch!', color: 'green', mode: 'interval', every: { value: 2, unit: 'hours' }, start: '00:30', repeat: true, sound: true },
  { text: 'Drink a glass of water', color: 'pink', mode: 'interval', every: { value: 1, unit: 'hours' }, start: '00:15', repeat: true, sound: true }
];
// Defaults of the first version; an untouched copy of these is replaced by the current defaults.
const OLD_DEFAULTS = [
  { text: 'Stand up and stretch!', value: 1, unit: 'hours', start: '00:30', to: { value: 2 } },
  { text: 'Time for a coffee', value: 2, unit: 'hours', start: '00:00', to: null },
  { text: 'Drink a glass of water', value: 30, unit: 'minutes', start: '00:15', to: { value: 1, unit: 'hours' } }
];

// Checks the user's input (merged over an existing schedule when editing) and returns the clean fields, or an error text.
function validate(input, existing) {
  const s = Object.assign({}, existing || {}, input || {});
  const text = String(s.text == null ? '' : s.text).trim();
  if (!text) return 'Please enter a text for the reminder.';
  if (text.length > LIMITS.text) return 'The text is too long.';
  const color = s.color == null ? 'green' : String(s.color);
  if (!COLORS.includes(color)) return 'Unknown color.';
  const mode = s.mode === 'time' ? 'time' : s.mode === 'interval' ? 'interval' : null;
  if (!mode) return 'Please choose Interval or Set time.';
  const out = { text, color, mode, repeat: s.repeat !== false, sound: s.sound !== false, every: { value: 1, unit: 'hours' }, start: '', time: '' };
  if (mode === 'interval') {
    const v = Number(s.every && s.every.value), unit = s.every && s.every.unit;
    if (!Number.isInteger(v) || v < 1 || v > LIMITS.every) return 'Please enter a number between 1 and ' + LIMITS.every + '.';
    if (!UNITS[unit]) return 'Please choose minutes, hours or days.';
    out.every = { value: v, unit };
    const start = String(s.start || '');
    if (start && !HHMM.test(start)) return 'Please enter the start time as hours and minutes.';
    out.start = start;
  } else {
    const t = String(s.time || '');
    if (!HHMM.test(t)) return 'Please enter the time as hours and minutes.';
    out.time = t;
  }
  return out;
}

const intervalMs = (s) => (s.mode === 'time' ? DAY : s.every.value * UNITS[s.every.unit]);
const hm = (t) => { const m = HHMM.exec(t); return [Number(m[1]), Number(m[2])]; };
function atLocal(ms, t, dayOffset) {
  const d = new Date(ms), [h, m] = hm(t);
  d.setHours(h, m, 0, 0);
  if (dayOffset) d.setDate(d.getDate() + dayOffset);
  return d.getTime();
}
const nextDaily = (t, after) => { const a = atLocal(after, t, 0); return a > after ? a : atLocal(after, t, 1); };
const gridNext = (anchor, step, after) => (anchor > after ? anchor : anchor + (Math.floor((after - anchor) / step) + 1) * step);

// A fresh start (new schedule, edited schedule, resumed schedule): where the grid is anchored and when the first reminder comes.
function plan(s, now) {
  if (s.mode === 'time') return { anchor: now, nextAt: nextDaily(s.time, now), armedAt: now };
  const step = intervalMs(s);
  if (s.start) { const anchor = atLocal(now, s.start, 0); return { anchor, nextAt: gridNext(anchor, step, now), armedAt: now }; }
  return { anchor: now, nextAt: now + step, armedAt: now };
}

// The next run after `now` for a repeating schedule (the grid never moves, so restarts and delays do not shift it).
function advance(s, now) {
  return s.mode === 'time' ? nextDaily(s.time, now) : gridNext(s.anchor, intervalMs(s), now);
}

// How many runs fell into the time from s.nextAt up to `now` (at least 1).
function missedCount(s, now) {
  return Math.max(1, Math.floor((now - s.nextAt) / intervalMs(s)) + 1);
}

module.exports = { UNITS, COLORS, HEX, LIMITS, DEFAULTS, OLD_DEFAULTS, validate, intervalMs, plan, advance, missedCount };
