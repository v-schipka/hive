'use strict';
const path = require('path');
const { BrowserWindow, shell } = require('electron');

const RENDERER = path.join(__dirname, '..', 'renderer');
const PRELOAD = path.join(__dirname, '..', 'preload.js');

const WEB = { preload: PRELOAD, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, spellcheck: false };

function lock(win) {
  // Pages never navigate anywhere and never open new windows.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
}

function load(win, page, query) {
  win.loadFile(path.join(RENDERER, page), query ? { query } : undefined);
  return win;
}

// A small, transparent, always on top window that never takes focus (the orb, the break card).
function spriteWindow(page, bounds, { query, clickable = true, autoShow = true } = {}) {
  const win = new BrowserWindow({
    x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height),
    show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, thickFrame: false, backgroundColor: '#00000000',
    webPreferences: Object.assign({}, WEB, { autoplayPolicy: 'no-user-gesture-required' })   // the reminder chime plays without a click
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setMenuBarVisibility(false);
  if (!clickable) win.setIgnoreMouseEvents(true, { forward: true });
  lock(win);
  load(win, page, query);
  if (autoShow) win.once('ready-to-show', () => win.showInactive());
  return win;
}

// A card window (menu, config, setup): transparent outside the rounded card so the shadow looks right.
function cardWindow(page, { width, height, x, y, center = false, alwaysOnTop = true, closable = true, autoShow = true }) {
  const win = new BrowserWindow({
    x, y, width, height, show: false, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000', closable,
    webPreferences: Object.assign({}, WEB, { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' })
  });
  if (alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
  win.setMenuBarVisibility(false);
  lock(win);
  if (center) win.center();
  load(win, page);
  if (autoShow) win.once('ready-to-show', () => { win.show(); win.focus(); });
  return win;
}

function openExternal(url) { return shell.openExternal(url); }

module.exports = { spriteWindow, cardWindow, openExternal };
