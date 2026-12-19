'use strict';
// The only bridge between the web pages (renderer) and the app. Pages get window.api and nothing else.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const send = (channel, ...args) => ipcRenderer.send(channel, ...args);
const on = (channel, cb) => {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('api', {
  theme: { set: (t) => invoke('theme:set', t === 'dark' ? 'dark' : 'light') },
  getState: () => invoke('app:get-state'),
  onState: (cb) => on('state:changed', cb),
  onOrb: (cb) => on('orb:state', cb),
  onOrbImage: (cb) => on('orb:image', cb),
  onNote: (cb) => on('note:show', cb),
  onMenuLayout: (cb) => on('menu:layout', cb),
  onConfigShow: (cb) => on('config:show', cb),
  onReset: (cb) => on('window:reset', cb),

  entries: {
    add: (entry) => invoke('entries:add', entry),
    update: (id, patch) => invoke('entries:update', id, patch),
    remove: (id) => invoke('entries:remove', id),
    arrange: (items) => invoke('entries:arrange', Array.isArray(items) ? items.map((x) => ({ id: String(x.id), group: x.group ? String(x.group) : null })) : []),
    reorder: (ids) => invoke('entries:reorder', Array.isArray(ids) ? ids.map(String) : [])
  },
  schedules: {
    add: (input) => invoke('schedules:add', input),
    update: (id, input) => invoke('schedules:update', String(id), input),
    remove: (id) => invoke('schedules:remove', String(id)),
    toggle: (id) => invoke('schedules:toggle', String(id)),
    pauseAll: (v) => invoke('schedules:pause-all', !!v),
    preview: (input) => invoke('schedules:preview', input)
  },
  temp: { set: (text) => send('temp:set', String(text)) },
  formatter: {
    run: (id, input) => invoke('formatter:run', id, String(input)),
    getCode: (id) => invoke('formatter:get-code', String(id))
  },
  copy: (text) => invoke('clipboard:copy', String(text)),
  openLink: (url) => invoke('link:open', String(url)),

  menu: {
    close: () => send('menu:close'),
    openConfig: (tab, edit) => send('menu:open-config', tab === 'schedules' ? 'schedules' : 'entries', edit ? String(edit) : null),
    contentHeight: (h) => send('menu:content-height', Number(h) || 0),
    resizeStart: (edge) => send('menu:resize-start', String(edge)),
    resizeEnd: () => send('menu:resize-end'),
    resizeReset: () => send('menu:resize-reset')
  },
  config: {
    close: () => send('config:close'),
    dragStart: () => send('config:drag-start'),
    dragEnd: () => send('config:drag-end')
  },
  setup: { answer: (yes) => invoke('setup:answer', !!yes) },
  orb: {
    imageMenu: () => send('orb:image-menu'),
    down: () => send('orb:down'),
    up: () => send('orb:up'),
    ignore: (ignore) => send('orb:ignore', !!ignore)
  },
  note: { action: (a) => send('note:action', String(a)) },
  quit: () => send('app:quit')
});
