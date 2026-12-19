'use strict';
const path = require('path');
const { app, ipcMain, clipboard, Tray, Menu, nativeImage, screen } = require('electron');

// Data location: %APPDATA%/Hive by default. HIVE_DATA_DIR is for testing.
if (process.env.HIVE_DATA_DIR) app.setPath('userData', process.env.HIVE_DATA_DIR);
else {
  app.setPath('userData', path.join(app.getPath('appData'), 'Hive'));
  // Coming from Noticia or Theo Assistant: take over the entries once.
  try {
    const fs = require('fs');
    const mine = path.join(app.getPath('userData'), 'data.json');
    if (!fs.existsSync(mine)) {
      for (const old of ['Noticia', 'Theo Assistant'].map((n) => path.join(app.getPath('appData'), n, 'data.json'))) {
        if (fs.existsSync(old)) { fs.mkdirSync(path.dirname(mine), { recursive: true }); fs.copyFileSync(old, mine); break; }
      }
    }
  } catch (_) { /* start fresh */ }
}

const { Store, isHttpUrl } = require('./store.js');
const formatter = require('./formatter.js');
const { Desktop } = require('./desktop.js');
const { cardWindow, openExternal } = require('./windows.js');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }

let store, desktop, tray = null, setupWin = null, quitting = false;
let temp = '';                                  // TEMP lives in memory only
const senderOf = (e) => e.sender;

// ---------------------------------------------------------------- state
function publicState() {
  return {
    temp,
    theme: store.theme,
    pausedAll: store.pausedAll,
    schedules: store.schedules,
    entries: store.entries.map((e) => (e.type === 'formatter' ? { id: e.id, type: e.type, title: e.title } : e))
  };
}
function broadcast(except) {
  const s = publicState();
  for (const wc of desktop ? desktop.webContents() : []) if (wc !== except && !wc.isDestroyed()) wc.send('state:changed', s);
}

// ---------------------------------------------------------------- autostart
function setAutostart(on) {
  if (!app.isPackaged) return;          // never register the dev electron.exe
  try { app.setLoginItemSettings({ openAtLogin: !!on, path: process.execPath }); } catch (_) { /* ignore */ }
}
const autostartOn = () => { try { return app.isPackaged && app.getLoginItemSettings().openAtLogin; } catch (_) { return false; } };

// ---------------------------------------------------------------- IPC
function ipc() {
  ipcMain.handle('app:get-state', () => publicState());

  ipcMain.handle('entries:add', async (_e, input) => {
    input = input && typeof input === 'object' ? input : {};
    if (input.type === 'formatter') {
      const pre = store.validate(input, null);
      if (typeof pre === 'string') return { ok: false, error: pre };
      const check = await formatter.validate(pre.code);
      if (!check.ok) return { ok: false, error: check.error };
    }
    const res = store.add(input);
    if (!res.ok) return res;
    broadcast();
    return { ok: true, id: res.entry.id };
  });

  ipcMain.handle('entries:update', async (e, id, patch) => {
    patch = patch && typeof patch === 'object' ? patch : {};
    const target = store.entries.find((x) => x.id === String(id));
    if (target && target.type === 'formatter' && 'code' in patch) {
      const pre = store.validate({ code: patch.code }, target);
      if (typeof pre === 'string') return { ok: false, error: pre };
      const check = await formatter.validate(pre.code);
      if (!check.ok) return { ok: false, error: check.error };
    }
    const res = store.update(String(id), patch);
    if (!res.ok) return res;
    const entry = res.entry.type === 'formatter' ? { id: res.entry.id, type: 'formatter', title: res.entry.title } : res.entry;
    broadcast('text' in patch ? senderOf(e) : undefined);
    return { ok: true, entry };
  });

  ipcMain.handle('entries:reorder', (e, ids) => { const ok = store.reorder(Array.isArray(ids) ? ids.map(String) : []); broadcast(senderOf(e)); return { ok }; });

  ipcMain.handle('entries:arrange', (e, items) => {
    const ok = store.arrange(Array.isArray(items) ? items.map((x) => ({ id: String(x && x.id), group: x && x.group ? String(x.group) : null })) : []);
    broadcast(senderOf(e));
    return { ok };
  });
  ipcMain.handle('theme:set', (_e, t) => { store.theme = t === 'dark' ? 'dark' : 'light'; broadcast(); return { ok: true }; });
  ipcMain.handle('entries:remove', (_e, id) => { const ok = store.remove(String(id)); broadcast(); return { ok }; });

  ipcMain.on('temp:set', (_e, text) => { temp = String(text).slice(0, 200000); });

  ipcMain.handle('formatter:run', async (_e, id, input) => {
    const entry = store.entries.find((x) => x.id === id && x.type === 'formatter');
    if (!entry) return { ok: false, error: 'This Formatter does not exist anymore.' };
    const res = await formatter.run(entry.code, input);
    if (res.ok) clipboard.writeText(res.value);
    return res;
  });

  ipcMain.handle('formatter:get-code', (_e, id) => {
    const entry = store.entries.find((x) => x.id === id && x.type === 'formatter');
    return entry ? { ok: true, code: entry.code } : { ok: false, error: 'This Formatter does not exist anymore.' };
  });

  ipcMain.handle('clipboard:copy', (_e, text) => { clipboard.writeText(String(text)); return true; });
  ipcMain.handle('link:open', (_e, url) => {
    if (!isHttpUrl(String(url))) return false;
    openExternal(String(url));
    return true;
  });

  ipcMain.on('menu:close', () => closeMenu());
  ipcMain.on('menu:open-config', (_e, tab, edit) => desktop.openConfig(tab, edit));

  ipcMain.handle('schedules:add', (_e, input) => { const r = desktop.addSchedule(input && typeof input === 'object' ? input : {}); return r.ok ? { ok: true, id: r.schedule.id } : r; });
  ipcMain.handle('schedules:update', (_e, id, input) => { const r = desktop.updateSchedule(String(id), input && typeof input === 'object' ? input : {}); return r.ok ? { ok: true } : r; });
  ipcMain.handle('schedules:remove', (_e, id) => ({ ok: desktop.removeSchedule(String(id)) }));
  ipcMain.handle('schedules:toggle', (_e, id) => desktop.toggleSchedule(String(id)));
  ipcMain.handle('schedules:pause-all', (_e, v) => { const on = desktop.setPausedAll(!!v); return { ok: true, paused: on }; });
  ipcMain.handle('schedules:preview', (_e, input) => desktop.previewSchedule(input && typeof input === 'object' ? input : {}));
  ipcMain.on('menu:content-height', (_e, h) => desktop.setMenuHeight(h));
  ipcMain.on('menu:resize-start', (_e, edge) => desktop && desktop.resizeStart(String(edge)));
  ipcMain.on('menu:resize-end', () => desktop && desktop.resizeEnd());
  ipcMain.on('menu:resize-reset', () => desktop && desktop.resizeReset());
  ipcMain.on('config:close', () => desktop.closeConfig());
  ipcMain.on('config:drag-start', () => desktop && desktop.configDragStart());
  ipcMain.on('config:drag-end', () => desktop && desktop.configDragEnd());

  ipcMain.handle('setup:answer', (_e, yes) => {
    store.autostartAsked = true;
    setAutostart(yes);
    if (setupWin) { setupWin.destroy(); setupWin = null; }
    startDesktop(true);
    return true;
  });

  ipcMain.on('orb:image-menu', () => desktop && desktop.orbImageMenu());
  ipcMain.on('orb:down', () => desktop && desktop.pointerDown());
  ipcMain.on('orb:up', () => desktop && desktop.pointerUp());
  ipcMain.on('orb:ignore', (e, ignore) => {
    const { BrowserWindow } = require('electron');
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) w.setIgnoreMouseEvents(!!ignore, { forward: true });
  });
  ipcMain.on('note:action', (_e, action) => desktop && desktop.noteAction(String(action)));
  ipcMain.on('app:quit', () => quit());
}

function closeMenu() { if (desktop) desktop.closeMenu(); }

// ---------------------------------------------------------------- flow
function showSetup() {
  setupWin = cardWindow('setup.html', { width: 520, height: 420, center: true });
  setupWin.on('closed', () => { setupWin = null; });
}
function startDesktop(firstRun) {
  if (desktop) return;
  const num = (v) => Number(v) || undefined;
  desktop = new Desktop({
    store, onMenuClosed: () => { temp = ''; broadcast(); }, onChange: () => { broadcast(); },
    snoozeMs: num(process.env.HIVE_SNOOZE_MS), noteMs: num(process.env.HIVE_NOTE_MS)
  });
  desktop.start({ firstRun });
  if (process.env.HIVE_TEST) global.__hive = { desktop };
  buildTray();
}

function buildTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray.png');
  let img = nativeImage.createFromPath(iconPath);
  if (img.isEmpty()) img = nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip('Hive');
  const menu = () => Menu.buildFromTemplate([
    { label: 'Open menu', click: () => desktop && desktop.openMenu() },
    { label: 'Add content', click: () => desktop && desktop.openConfig('entries') },
    { label: 'Choose orb image…', click: () => desktop && desktop.chooseOrbImage() },
    { label: 'Use default orb image', enabled: store.orbImage, click: () => desktop && desktop.clearOrbImage() },
    { label: 'Pause all reminders', type: 'checkbox', checked: store.pausedAll, click: (i) => desktop && desktop.setPausedAll(i.checked) },
    { label: 'Reset position', click: () => desktop && desktop.resetPosition() },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: autostartOn(), enabled: app.isPackaged, click: (i) => setAutostart(i.checked) },
    { type: 'separator' },
    { label: 'Quit', click: () => quit() }
  ]);
  tray.on('click', () => desktop && desktop.openMenu());
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
}

function quit() { quitting = true; app.quit(); }

app.on('second-instance', () => { if (desktop) desktop.openMenu(); });
app.on('window-all-closed', () => { /* tray app: keep running */ });
app.on('before-quit', () => { quitting = true; if (desktop) desktop.stop(); temp = ''; });

app.whenReady().then(() => {
  store = new Store(path.join(app.getPath('userData'), 'data.json')).load();
  ipc();
  formatter.validate('function format(i) { return i; }').catch(() => {});     // warm up the sandbox
  // The installer asks about autostart and leaves the answer in a small file; without it (development, portable copy) Hive asks itself.
  let choice = null;
  try {
    const f = path.join(app.getPath('userData'), 'install-choice.txt');
    if (require('fs').existsSync(f)) { choice = require('fs').readFileSync(f, 'utf8').trim() === 'yes'; require('fs').unlinkSync(f); }
  } catch (_) { /* ask in the app */ }
  if (choice !== null && !store.autostartAsked) { store.autostartAsked = true; setAutostart(choice); startDesktop(true); }
  else if (!store.autostartAsked) showSetup();
  else startDesktop(false);
});
