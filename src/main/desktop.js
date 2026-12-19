'use strict';
/*
 * Everything on the desktop: the orb, the reminder scheduler and the reminder card, plus the menu and config windows.
 */
const fs = require('fs');
const { screen, nativeImage, dialog, Menu } = require('electron');
const Schedule = require('../shared/schedule.js');
const { spriteWindow, cardWindow } = require('./windows.js');

const TICK_MS = 33;
const DRAG_THRESHOLD = 5;
const MARGIN = 24;               // transparent margin around cards (room for the shadow)
const DEFAULT_CARD_W = 372;
const MIN_CARD = { w: 300, h: 180 };
const DEFAULT_CARD_H = 560;     // the menu is at least this tall (the screen permitting), it grows with its content
const ORB = { w: 140, h: 140, ring: { x: 18, y: 20, w: 104, h: 104 } };   // window size and where the ring sits in it
const NOTE = { w: 340, h: 196 };                                         // reminder card window (card + shadow margin)
const MISSED_MS = 2 * 60000;                                             // a reminder later than this counts as missed (the PC slept)
const GREY = '#868E96', MISSED_COLOR = '#495057';

class Desktop {
  constructor(opts) {
    this.store = opts.store;
    this.onMenuClosed = opts.onMenuClosed || (() => {});
    this.win = {};                     // orb, note, menu, config
    this.press = null;
    this.menuH = 320;
    this.resize = null;
    this.userSize = this.store.menuSize ? Object.assign({}, this.store.menuSize) : null;
    this.lastLayout = '';
    this.timer = null;
    this.menuOpen = false;
    this.stopping = false;
    this.orbPos = this.store.orbPos ? Object.assign({}, this.store.orbPos) : null;
    this.winDrag = null;
    // reminder scheduler (the options exist so tests can run it fast)
    this.onChange = opts.onChange || (() => {});
    this.snoozeMs = Number(opts.snoozeMs) || 10 * 60000;
    this.noteMs = Number(opts.noteMs) || 60000;
    this.skew = 0;                     // tests move the clock with this
    this.note = null;                  // the card on screen: { kind: 'reminder'|'missed', id, until }
    this.noteH = NOTE.h;
    this.queue = [];                   // ids of reminders waiting for their turn
    this.snoozes = [];                 // [{ id, at }]
    this.missed = new Map();           // id -> { id, text, color, sound, count, once }
    this.lastOrb = '';
    this.pendingConfig = null;
  }

  // ------------------------------------------------------------------ lifecycle
  primary() { return screen.getPrimaryDisplay().workArea; }

  defaultOrbPos() {
    const wa = this.primary();
    return { x: wa.x + wa.width - ORB.w - 12, y: wa.y + wa.height - ORB.h - 8 };
  }
  // The orb sits bottom right of the primary monitor until the user moves it. It always stays on a screen.
  orbBounds() {
    const p = this.orbPos || this.defaultOrbPos();
    const r = ORB.ring;
    const wa = screen.getDisplayNearestPoint({ x: Math.round(p.x + r.x + r.w / 2), y: Math.round(p.y + r.y + r.h / 2) }).workArea;
    const x = Math.max(wa.x - r.x, Math.min(p.x, wa.x + wa.width - r.x - r.w));
    const y = Math.max(wa.y - r.y, Math.min(p.y, wa.y + wa.height - r.y - r.h));
    return { x: Math.round(x), y: Math.round(y), width: ORB.w, height: ORB.h };
  }
  ringBounds() {
    const b = this.orbBounds(), r = ORB.ring;
    return { x: b.x + r.x, y: b.y + r.y, width: r.w, height: r.h };
  }

  start({ firstRun } = {}) {
    this.catchUp();
    this.win.orb = spriteWindow('orb.html', this.orbBounds());
    this.win.orb.webContents.on('did-finish-load', () => { this.pushOrb(true); this.pushOrbImage(true); });
    this.win.note = spriteWindow('note.html', { x: -10000, y: -10000, width: NOTE.w, height: NOTE.h }, { autoShow: false });
    this.win.note.webContents.on('did-finish-load', () => { if (this.note) { this.win.note.webContents.send('note:show', this.notePayload); this.placeNote(); } });
    screen.on('display-metrics-changed', () => this.reposition());
    screen.on('display-removed', () => this.reposition());
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.prewarm();
    if (firstRun) this.openConfig('entries');
  }

  // The menu and config windows are created once, hidden, so opening them is only a show().
  prewarm() {
    this.makeMenu();
    this.makeConfig();
  }

  makeMenu() {
    const w = cardWindow('menu.html', { width: this.menuWidth(), height: this.menuH, x: -10000, y: -10000, autoShow: false });
    this.win.menu = w;
    w.on('close', (e) => { if (!this.stopping) { e.preventDefault(); this.closeMenu(); } });
    w.webContents.on('did-finish-load', () => { this.lastLayout = ''; if (this.menuOpen) this.layoutMenu(); });
    return w;
  }

  makeConfig() {
    const wa = this.primary();
    const w = cardWindow('config.html', { width: 860, height: Math.min(776, wa.height - 20), center: true, autoShow: false });
    this.win.config = w;
    w.webContents.on('did-finish-load', () => { if (this.pendingConfig) w.webContents.send('config:show', this.pendingConfig); });
    w.on('close', (e) => { if (!this.stopping) { e.preventDefault(); this.closeConfig(); } });
    return w;
  }

  stop() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const w of Object.values(this.win)) if (w && !w.isDestroyed()) w.destroy();
    this.win = {};
  }
  live(k) { const w = this.win[k]; return w && !w.isDestroyed() ? w : null; }
  webContents() { return ['menu', 'config'].map((k) => this.live(k)).filter(Boolean).map((w) => w.webContents); }

  reposition() {
    const o = this.live('orb'); if (o) o.setBounds(this.orbBounds());
    this.placeNote();
  }
  resetPosition() {
    this.orbPos = null; this.store.orbPos = null;
    this.reposition();
  }

  // ------------------------------------------------------------------ loop
  tick() {
    if (this.press && !this.press.dragging) {
      const c = screen.getCursorScreenPoint();
      if (Math.hypot(c.x - this.press.start.x, c.y - this.press.start.y) > DRAG_THRESHOLD) this.beginDrag();
    }
    if (this.press && this.press.dragging) this.dragMove();
    if (this.resize) this.resizeStep();
    if (this.winDrag) this.configDragStep();
    this.keepOnTop();
    this.scheduleStep();
    this.noteStep();
    if (this.menuOpen) this.layoutMenu();
  }

  // The orb must never end up behind another program. Windows can push an always-on-top window down when another
  // program becomes topmost, so the level is asserted again every second.
  keepOnTop() {
    const now = Date.now();
    if (now - (this.topAt || 0) < 1000) return;
    this.topAt = now;
    for (const k of ['note', 'orb']) {
      const w = this.live(k);
      if (!w || !w.isVisible()) continue;
      w.setAlwaysOnTop(true, 'screen-saver');
      w.moveTop();
    }
  }

  // ------------------------------------------------------------------ pointer / drag of the orb
  pointerDown() {
    this.press = { start: screen.getCursorScreenPoint(), dragging: false, offset: { x: 0, y: 0 } };
  }
  beginDrag() {
    const p = this.press, b = this.orbBounds();
    p.dragging = true;
    p.offset = { x: p.start.x - b.x, y: p.start.y - b.y };      // measured from where the button went down
  }
  dragMove() {
    const p = this.press, c = screen.getCursorScreenPoint();
    this.orbPos = { x: c.x - p.offset.x, y: c.y - p.offset.y };
    this.reposition();
  }
  pointerUp() {
    const p = this.press;
    if (!p) return;
    this.press = null;
    if (p.dragging) {
      const b = this.orbBounds();
      this.orbPos = { x: b.x, y: b.y };
      this.store.orbPos = this.orbPos;
    } else this.toggleMenu();
  }

  // ------------------------------------------------------------------ reminder scheduler
  now() { return Date.now() + this.skew; }
  find(id) { return this.store.schedules.find((s) => s.id === id) || null; }

  // At start: repeating reminders that came due while Hive was not running move on silently (no flood of cards),
  // one-time reminders that were not acknowledged are shown once, as missed.
  catchUp() {
    const now = this.now(), paused = this.store.pausedAll;
    for (const s of this.store.schedules) {
      if (s.paused) continue;
      if (s.repeat) { if (s.nextAt <= now) this.store.touchSchedule(s.id, { nextAt: Schedule.advance(s, now) }); }
      else if (!paused && (s.pending || s.nextAt <= now)) this.addMissed(s, 1);
    }
  }

  addMissed(s, count) {
    const m = this.missed.get(s.id) || { id: s.id, text: s.text, color: Schedule.HEX[s.color], sound: s.sound, count: 0, once: !s.repeat };
    m.count += count;
    this.missed.set(s.id, m);
    if (!s.repeat && !s.pending) this.store.touchSchedule(s.id, { pending: true });
  }

  enqueue(id) {
    const s = this.find(id);
    if (!s || (this.note && this.note.id === id) || this.queue.includes(id)) return;
    if (!s.repeat && !s.pending) { this.store.touchSchedule(id, { pending: true }); this.onChange(); }
    this.queue.push(id);
  }

  scheduleStep() {
    if (this.stopping) return;
    const now = this.now(), all = this.store.pausedAll;
    let changed = false;
    for (const s of this.store.schedules.slice()) {
      if (s.paused || s.pending || s.nextAt > now) continue;
      if (all) { if (s.repeat) { this.store.touchSchedule(s.id, { nextAt: Schedule.advance(s, now) }); changed = true; } continue; }
      const late = now - s.nextAt;
      if (s.repeat) {
        const n = Schedule.missedCount(s, now);
        this.store.touchSchedule(s.id, { nextAt: Schedule.advance(s, now) });
        if (late > MISSED_MS) this.addMissed(s, n); else this.enqueue(s.id);
      } else if (late > MISSED_MS) this.addMissed(s, 1);
      else this.enqueue(s.id);
      changed = true;
    }
    const real = Date.now();
    for (const sn of this.snoozes.slice()) {
      if (sn.at > real) continue;
      this.snoozes.splice(this.snoozes.indexOf(sn), 1);
      if (!all) this.enqueue(sn.id);
    }
    if (changed) this.onChange();
    this.nextNote();
    this.pushOrb(false);
  }

  // Test hook and "run now": makes a reminder due right away.
  fireSchedule(id) { this.enqueue(id); this.nextNote(); }

  nextNote() {
    if (this.note) return;
    while (this.queue.length) {
      const id = this.queue.shift(), s = this.find(id);
      if (s && !s.paused && !this.store.pausedAll) { this.showReminder(s); return; }
    }
    if (this.missed.size) this.showMissed();
  }

  // ---- user actions on schedules (the main process calls these, then the windows are told)
  addSchedule(input) { const r = this.store.addSchedule(input, this.now()); this.onChange(); this.pushOrb(false); return r; }
  updateSchedule(id, input) {
    const r = this.store.updateSchedule(String(id), input, this.now());
    if (r.ok) this.forget(id);
    this.onChange(); this.pushOrb(false);
    return r;
  }
  removeSchedule(id) { this.forget(id); const ok = this.store.removeSchedule(String(id)); this.onChange(); this.pushOrb(false); return ok; }
  forget(id) {
    this.queue = this.queue.filter((x) => x !== id);
    this.snoozes = this.snoozes.filter((x) => x.id !== id);
    this.missed.delete(id);
  }
  toggleSchedule(id) {
    const s = this.find(String(id));
    if (!s) return { ok: false };
    if (s.paused) this.store.touchSchedule(s.id, Object.assign({ paused: false, pending: false }, Schedule.plan(s, this.now())));
    else { this.store.touchSchedule(s.id, { paused: true }); this.forget(s.id); }
    this.onChange(); this.pushOrb(false);
    return { ok: true, paused: this.find(s.id).paused };
  }
  setPausedAll(v) {
    v = !!v;
    this.store.pausedAll = v;
    if (v) { this.queue = []; this.snoozes = []; }
    else {
      const now = this.now();
      for (const s of this.store.schedules) if (s.repeat && !s.paused && s.nextAt <= now) this.store.touchSchedule(s.id, { nextAt: Schedule.advance(s, now) });
    }
    this.onChange(); this.pushOrb(false);
    return v;
  }
  previewSchedule(input) {
    const v = Schedule.validate(input, null);
    if (typeof v === 'string') return { ok: false, error: v };
    return { ok: true, nextAt: Schedule.plan(v, this.now()).nextAt };
  }

  // ---- ring of the orb: progress to the soonest active reminder
  orbState() {
    const now = this.now();
    if (this.note) {
      const s = this.note.kind === 'reminder' ? this.find(this.note.id) : null;
      const label = this.note.kind === 'missed' ? 'Missed reminders' : (s ? s.text : 'Reminder');
      return { ratio: 1, color: this.note.kind === 'missed' ? MISSED_COLOR : (s ? Schedule.HEX[s.color] : GREY), alert: true, label };
    }
    if (this.store.pausedAll) return { ratio: 0, color: GREY, alert: false, paused: true, label: 'Reminders paused' };
    let soon = null;
    for (const s of this.store.schedules) if (!s.paused && !s.pending && (!soon || s.nextAt < soon.nextAt)) soon = s;
    if (!soon) return { ratio: 0, color: GREY, alert: false, label: 'No reminders' };
    const prev = soon.repeat ? soon.nextAt - Schedule.intervalMs(soon) : soon.armedAt;
    const ratio = Math.max(0, Math.min(1, (now - prev) / Math.max(1, soon.nextAt - prev)));
    const left = Math.max(0, Math.ceil((soon.nextAt - now) / 60000));
    const txt = soon.text.length > 40 ? soon.text.slice(0, 39) + '…' : soon.text;
    const when = left >= 1440 ? Math.floor(left / 1440) + ' d' : left >= 60 ? Math.floor(left / 60) + ' h' + (left % 60 ? ' ' + (left % 60) + ' min' : '') : left + ' min';
    return { ratio: Math.round(ratio * 720) / 720, color: Schedule.HEX[soon.color], alert: false, label: 'Next: ' + txt + ' in ' + when };
  }
  pushOrb(force) {
    const w = this.live('orb');
    if (!w || w.webContents.isLoading()) return;
    const s = this.orbState(), sig = JSON.stringify(s);
    if (!force && sig === this.lastOrb) return;
    this.lastOrb = sig;
    w.webContents.send('orb:state', s);
  }

  // ------------------------------------------------------------------ orb image
  // The picture in the middle of the orb. It is cropped to a square, scaled down and kept as a copy in the data folder,
  // so the original file can be moved or deleted. The Cancer constellation is the default.
  orbImageUrl() {
    if (!this.store.orbImage) return null;
    try { return 'data:image/png;base64,' + fs.readFileSync(this.store.orbImagePath).toString('base64'); } catch (_) { return null; }
  }
  pushOrbImage(loaded) {
    const w = this.live('orb');
    if (w && (loaded || !w.webContents.isLoading())) w.webContents.send('orb:image', this.orbImageUrl());
  }
  setOrbImage(file) {
    try {
      if (typeof file !== 'string' || !fs.statSync(file).isFile() || fs.statSync(file).size > 25 * 1024 * 1024) return { ok: false, error: 'toobig' };
      let img = nativeImage.createFromPath(file);
      if (img.isEmpty()) return { ok: false, error: 'unreadable' };
      const { width, height } = img.getSize(), side = Math.min(width, height);
      img = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side });
      if (side > 192) img = img.resize({ width: 192, height: 192, quality: 'best' });
      fs.writeFileSync(this.store.orbImagePath, img.toPNG());
      this.store.orbImage = true;
      this.pushOrbImage();
      return { ok: true };
    } catch (_) { return { ok: false, error: 'unreadable' }; }
  }
  clearOrbImage() {
    try { fs.unlinkSync(this.store.orbImagePath); } catch (_) { /* already gone */ }
    this.store.orbImage = false;
    this.pushOrbImage();
  }
  async chooseOrbImage() {
    const r = await dialog.showOpenDialog({
      title: 'Choose an image for the orb', properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }]
    });
    if (r.canceled || !r.filePaths[0]) return;
    const res = this.setOrbImage(r.filePaths[0]);
    if (!res.ok) dialog.showErrorBox('Hive', res.error === 'toobig' ? 'This image is too large. Please choose a file under 25 MB.' : 'This image could not be read. Please choose a PNG, JPG, BMP or GIF file.');
  }
  // the small menu of the image button on the orb
  orbImageMenu() {
    Menu.buildFromTemplate([
      { label: 'Choose image…', click: () => this.chooseOrbImage() },
      { label: 'Use default image', enabled: this.store.orbImage, click: () => this.clearOrbImage() }
    ]).popup({ window: this.live('orb') || undefined });
  }

  // ------------------------------------------------------------------ reminder card
  describe(s) {
    if (s.mode === 'time') return (s.repeat ? 'Every day at ' : 'Once at ') + s.time;
    const v = s.every.value, u = v === 1 ? s.every.unit.slice(0, -1) : s.every.unit;
    return (s.repeat ? 'Every ' : 'Once in ') + (v === 1 ? '' : v + ' ') + u;
  }
  showReminder(s) {
    this.note = { kind: 'reminder', id: s.id, until: s.repeat ? Date.now() + this.noteMs : null };
    const mins = Math.max(1, Math.round(this.snoozeMs / 60000));
    this.present({
      kind: 'reminder', title: s.text, text: s.repeat ? this.describe(s) : 'One-time reminder. It stays until you tap Done.',
      color: Schedule.HEX[s.color], sound: s.sound, once: !s.repeat, snooze: 'In ' + mins + ' min'
    }, NOTE.h);
  }
  showMissed() {
    const list = [...this.missed.values()];
    this.note = { kind: 'missed', id: null, until: null };
    this.present({
      kind: 'missed', title: 'Missed reminders', text: 'These came while the computer was asleep or Hive was paused.',
      color: MISSED_COLOR, sound: list.some((m) => m.sound), once: false,
      lines: list.slice(0, 6).map((m) => ({ text: m.text, count: m.count, color: m.color })), more: Math.max(0, list.length - 6)
    }, 125 + 24 * Math.min(list.length, 6) + (list.length > 6 ? 18 : 0));
  }
  present(payload, height) {
    const w = this.live('note');
    if (!w) return;
    this.noteH = height;
    this.noteShown = false;
    this.notePayload = payload;
    if (!w.webContents.isLoading()) w.webContents.send('note:show', payload);
    this.placeNote();
    this.pushOrb(true);
  }
  placeNote() {
    const w = this.live('note');
    if (!w || !this.note) return;
    const a = this.ringBounds(), H = this.noteH;
    const wa = screen.getDisplayNearestPoint({ x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) }).workArea;
    const roomAbove = a.y - wa.y, roomBelow = wa.y + wa.height - (a.y + a.height);
    // the menu opens above the orb when it can, so the card goes below then (when there is room)
    const above = this.menuOpen && roomBelow >= H - 30 ? false : roomAbove >= H - 30 || roomAbove >= roomBelow;
    let x = Math.round(a.x + a.width / 2 - NOTE.w / 2);
    let y = above ? Math.round(a.y - H + 14) : Math.round(a.y + a.height - 14);
    x = Math.max(wa.x - 20, Math.min(x, wa.x + wa.width - NOTE.w + 20));
    y = Math.max(wa.y - 20, Math.min(y, wa.y + wa.height - H + 20));
    const cur = w.getBounds();
    if (cur.x !== x || cur.y !== y || cur.height !== H) w.setBounds({ x, y, width: NOTE.w, height: H });
    if (!this.noteShown && !w.webContents.isLoading()) { w.showInactive(); w.moveTop(); this.noteShown = true; }
  }
  noteStep() {
    const n = this.note;
    if (!n) return;
    if (n.kind === 'reminder' && !this.find(n.id)) { this.dismissNote(); return; }       // deleted while it was showing
    if (n.until && Date.now() > n.until) { this.dismissNote(); return; }                    // repeating reminders go away by themselves
    this.placeNote();             // follows the orb while it is dragged
  }
  dismissNote() {
    this.note = null;
    this.noteShown = false;
    const w = this.live('note');
    if (w) w.hide();
    this.pushOrb(true);
  }
  // done: the reminder is acknowledged (a one-time reminder is removed now), snooze: it comes back, gotit: the missed summary is closed
  noteAction(action) {
    const n = this.note;
    if (!n) return;
    this.dismissNote();
    if (n.kind === 'missed') {
      for (const m of this.missed.values()) if (m.once) this.store.removeSchedule(m.id);
      this.missed.clear();
      this.onChange();
    } else if (action === 'snooze') this.snoozes.push({ id: n.id, at: Date.now() + this.snoozeMs });
    else {
      const s = this.find(n.id);
      if (s && !s.repeat) { this.store.removeSchedule(s.id); this.onChange(); }
    }
    this.pushOrb(true);
  }

  // ------------------------------------------------------------------ menu
  anchor() { return this.ringBounds(); }

  toggleMenu() { if (this.menuOpen) this.closeMenu(); else this.openMenu(); }

  openMenu() {
    let w = this.live('menu');
    if (!w) w = this.makeMenu();
    if (this.menuOpen) { w.focus(); return; }
    this.menuOpen = true;
    this.lastLayout = '';
    this.layoutMenu();
    w.show();
    w.focus();
  }

  closeMenu() {
    const w = this.live('menu');
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.resize = null;
    if (w) {
      w.hide();
      if (!w.webContents.isLoading()) w.webContents.send('window:reset');   // clears TEMP and expanded entries
    }
    this.onMenuClosed();
  }

  menuWidth(wa) {
    wa = wa || this.primary();
    const w = this.userSize ? this.userSize.w : DEFAULT_CARD_W;
    return Math.max(MIN_CARD.w, Math.min(w, wa.width - 48)) + 2 * MARGIN;
  }

  // ---- user resizing: the menu page reports which edge is held, we follow the cursor
  resizeStart(edge) {
    if (!this.menuOpen || !this.menuState || !/^(l|r|t|b|tl|tr|bl|br)$/.test(edge)) return;
    this.resize = { edge, start: screen.getCursorScreenPoint(), w0: this.menuState.cardW, h0: this.menuState.cardH };
  }
  resizeStep() {
    const r = this.resize, ms = this.menuState;
    if (!r || !ms) return;
    const c = screen.getCursorScreenPoint();
    const dx = c.x - r.start.x, dy = c.y - r.start.y;
    const size = { w: this.userSize ? this.userSize.w : r.w0, h: this.userSize ? this.userSize.h : r.h0 };
    if (r.edge.includes('r')) size.w = r.w0 + 2 * dx;
    if (r.edge.includes('l')) size.w = r.w0 - 2 * dx;
    if (r.edge.includes('t')) size.h = r.h0 - dy;
    if (r.edge.includes('b')) size.h = r.h0 + dy;
    const wa = this.primary();
    size.w = Math.max(MIN_CARD.w, Math.min(size.w, wa.width - 48));
    size.h = Math.max(MIN_CARD.h, Math.min(size.h, wa.height - 48));
    this.userSize = size;
  }
  resizeEnd() {
    if (!this.resize) return;
    this.resize = null;
    if (this.userSize) this.store.menuSize = this.userSize;
  }
  resizeReset() {
    this.resize = null;
    this.userSize = null;
    this.store.menuSize = null;
    this.layoutMenu();
  }

  setMenuHeight(h) {
    h = Math.max(150, Math.min(Number(h) || 0, 2000));
    if (h !== this.menuH) { this.menuH = h; this.layoutMenu(); }
  }

  layoutMenu() {
    const w = this.live('menu');
    if (!w || !this.menuOpen) return;
    const a = this.anchor();
    const center = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const wa = screen.getDisplayNearestPoint({ x: Math.round(center.x), y: Math.round(center.y) }).workArea;

    const MENU_W = this.menuWidth(wa);
    const wantCard = this.userSize ? Math.max(MIN_CARD.h, Math.min(this.userSize.h, wa.height - 48)) : Math.max(this.menuH - 2 * MARGIN, DEFAULT_CARD_H);
    const above = a.y - 11 - 4 - wa.y;
    const below = wa.y + wa.height - (a.y + a.height + 11) - 4;
    const placement = (wantCard <= above || above >= below) ? 'above' : 'below';
    const room = placement === 'above' ? above : below;
    const cardH = Math.max(160, Math.min(wantCard, room));
    const H = cardH + 2 * MARGIN;
    let y = placement === 'above' ? Math.round(a.y + 13 - H) : Math.round(a.y + a.height - 13);
    y = Math.max(wa.y - MARGIN + 4, Math.min(y, wa.y + wa.height - H + MARGIN - 4));

    let x = Math.round(center.x - MENU_W / 2);
    x = Math.max(wa.x - MARGIN + 8, Math.min(x, wa.x + wa.width - MENU_W + MARGIN - 8));
    const cardW = MENU_W - 2 * MARGIN;
    this.menuState = { placement, cardH, cardW };
    const arrowX = Math.round(Math.max(28, Math.min(center.x - (x + MARGIN), cardW - 28)));

    const cur = w.getBounds();
    if (cur.x !== x || cur.y !== y || cur.width !== MENU_W || cur.height !== H) w.setBounds({ x, y, width: MENU_W, height: H });
    const key = placement + arrowX;
    if (key !== this.lastLayout && !w.webContents.isLoading()) {
      this.lastLayout = key;
      w.webContents.send('menu:layout', { placement, arrowX });
    }
  }

  // ------------------------------------------------------------------ config
  // `tab` is 'entries' or 'schedules', `edit` the id of a schedule to change. The window always opens on the tab the menu was on.
  openConfig(tab, edit) {
    let w = this.live('config');
    if (!w) w = this.makeConfig();
    this.pendingConfig = { tab: tab === 'schedules' ? 'schedules' : 'entries', edit: edit ? String(edit) : null };
    if (!w.webContents.isLoading()) w.webContents.send('config:show', this.pendingConfig);
    if (w.isVisible()) { w.focus(); return; }
    if (!this.configShown) { w.center(); this.configShown = true; }
    w.show();
    w.focus();
  }
  // The config window is frameless, so its header is dragged by following the cursor.
  configDragStart() {
    const w = this.live('config');
    if (!w || !w.isVisible()) return;
    const c = screen.getCursorScreenPoint(), b = w.getBounds();
    this.winDrag = { off: { x: c.x - b.x, y: c.y - b.y }, size: { w: b.width, h: b.height } };
  }
  configDragStep() {
    const w = this.live('config');
    if (!w || !w.isVisible()) { this.winDrag = null; return; }
    const c = screen.getCursorScreenPoint(), d = this.winDrag;
    const wa = screen.getDisplayNearestPoint(c).workArea;
    const x = Math.max(wa.x - MARGIN + 8, Math.min(c.x - d.off.x, wa.x + wa.width - d.size.w + MARGIN - 8));
    const y = Math.max(wa.y - MARGIN + 4, Math.min(c.y - d.off.y, wa.y + wa.height - d.size.h + MARGIN - 4));
    w.setBounds({ x: Math.round(x), y: Math.round(y), width: d.size.w, height: d.size.h });
  }
  configDragEnd() { this.winDrag = null; }
  closeConfig() {
    this.winDrag = null;
    const w = this.live('config');
    if (!w || !w.isVisible()) return;
    w.hide();
    if (!w.webContents.isLoading()) w.webContents.send('window:reset');
  }
}

module.exports = { Desktop };
