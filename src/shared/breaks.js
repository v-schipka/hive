'use strict';
/*
 * Break schedule (pure, no Electron). Times are minutes since Hive started:
 *   stretch break: every 60 minutes, at 30, 90, 150, ... (half past)
 *   coffee break:  every 120 minutes, at 120, 240, 360, ... (full even hours)
 * Stretch breaks always fall 30 minutes past a full hour and coffee breaks exactly on a full hour,
 * so the two can never go off at the same time.
 */
const STRETCH = { type: 'stretch', first: 30, every: 60 };
const COFFEE = { type: 'coffee', first: 120, every: 120 };
const KINDS = [STRETCH, COFFEE];

const nth = (k, n) => k.first + k.every * n;

// All events with  after < time <= upTo  (minutes), oldest first.
function eventsBetween(after, upTo) {
  const out = [];
  for (const k of KINDS) {
    for (let n = Math.max(0, Math.ceil((after - k.first) / k.every)); nth(k, n) <= upTo; n++) {
      if (nth(k, n) > after) out.push({ type: k.type, at: nth(k, n) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// The next event strictly after the given minute.
function nextAfter(min) {
  let best = null;
  for (const k of KINDS) {
    const n = Math.max(0, Math.floor((min - k.first) / k.every) + 1);
    const at = nth(k, min < k.first ? 0 : n);
    if (!best || at < best.at) best = { type: k.type, at };
  }
  return best;
}

// The most recent event with  after < time <= upTo, or null. Older ones (e.g. missed while the PC slept) are dropped.
function lastDue(after, upTo) {
  const list = eventsBetween(after, upTo);
  return list.length ? list[list.length - 1] : null;
}

// How far we are between the previous event (or the start) and the next one, 0..1.
function progress(min, prevAt) {
  const next = nextAfter(min);
  const from = prevAt || 0;
  return { next, ratio: Math.max(0, Math.min(1, (min - from) / (next.at - from))) };
}

module.exports = { STRETCH, COFFEE, eventsBetween, nextAfter, lastDue, progress };
