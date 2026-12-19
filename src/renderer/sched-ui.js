// Text helpers for schedules, shared by the menu and the Add Content window.
(function () {
  const COLORS = ['green', 'blue', 'yellow', 'orange', 'pink', 'purple'];
  const HEX = { green: '#14A44D', blue: '#1F7AE0', yellow: '#E0A800', orange: '#F26B0F', pink: '#E8247F', purple: '#7C3AED' };
  const timeOf = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  function dayLabel(ts, now) {
    const d = new Date(ts), n = new Date(now == null ? Date.now() : now);
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(d) - day(n)) / 86400000);
    if (diff === 0) return 'today at ' + timeOf(ts);
    if (diff === 1) return 'tomorrow at ' + timeOf(ts);
    return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ' at ' + timeOf(ts);
  }
  // short: "15:30", "tomorrow 08:00", "Fri 08:00" (for the narrow menu cards)
  function shortLabel(ts, now) {
    const l = dayLabel(ts, now);
    return l.replace('today at ', '').replace('tomorrow at ', 'tomorrow ').replace(' at ', ' ');
  }
  // "Every 2 hours", "Every day at 08:30", "Once in 15 minutes", "Once at 08:30"
  function describe(s) {
    if (s.mode === 'time') return (s.repeat ? 'Every day at ' : 'Once at ') + s.time;
    const v = s.every.value, u = v === 1 ? s.every.unit.slice(0, -1) : s.every.unit;
    return (s.repeat ? 'Every ' : 'Once in ') + (v === 1 ? '' : v + ' ') + u;
  }
  window.SchedUI = { COLORS, HEX, timeOf, dayLabel, shortLabel, describe };
})();
