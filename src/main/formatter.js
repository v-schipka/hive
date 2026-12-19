'use strict';
/*
 * Runs user-supplied JavaScript ("Formatters") in a hidden, OS-sandboxed Chromium renderer:
 *   - sandbox: true, no Node.js, no preload, no access to the app's IPC
 *   - a Content-Security-Policy with default-src 'none' and every network request cancelled
 *   - fresh window per run, destroyed afterwards, hard timeout so `while(true){}` cannot hang the app
 * Users paste code from other people, so treat it as untrusted.
 *
 * Contract: the code must define a function  format(input)  that takes a string and returns a string.
 */
const { BrowserWindow, session } = require('electron');

const TIMEOUT_MS = 2000;
const MAX_INPUT = 100000;
const MAX_OUTPUT = 1000000;

let counter = 0;
// A new document for every run (the counter makes each data: URL unique), so no JavaScript state
// survives from one run to the next.
function pageUrl() {
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(
    '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-eval\'"><title>formatter ' + (++counter) + '</title>'
  );
}

let sandboxSession = null;
function getSession() {
  if (sandboxSession) return sandboxSession;
  sandboxSession = session.fromPartition('hive-formatter-sandbox');   // in memory, never persisted
  sandboxSession.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !details.url.startsWith('data:') }));
  sandboxSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  sandboxSession.setPermissionCheckHandler(() => false);
  return sandboxSession;
}

function makeWindow() {
  const win = new BrowserWindow({
    show: false, width: 200, height: 200,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
      devTools: false, session: getSession(), backgroundThrottling: false,
      enableWebSQL: false, spellcheck: false, webgl: false
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  return win;
}

// The code that runs inside the sandbox. `mode` is 'run' or 'check'.
function script(code, input, mode) {
  return '(function(){try{' +
    'var fn=(new Function(' + JSON.stringify(String(code)) + '+"\\n;return (typeof format===\'function\')?format:undefined;"))();' +
    'if(typeof fn!=="function")return {ok:false,error:"Your JavaScript must define a function named format(input)."};' +
    (mode === 'check' ? 'return {ok:true};' :
      'var r=fn(' + JSON.stringify(String(input)) + ');' +
      'if(r&&typeof r.then==="function")return {ok:false,error:"format(input) must return a string right away (no promises or async)."};' +
      'if(typeof r==="number"||typeof r==="boolean")r=String(r);' +
      'if(typeof r!=="string")return {ok:false,error:"format(input) must return a string, but it returned "+(r===null?"null":typeof r)+"."};' +
      'return {ok:true,value:r};') +
    '}catch(e){return {ok:false,error:(e&&e.name?e.name+": ":"")+(e&&e.message?e.message:String(e))};}})()';
}

let sandboxWin = null;
let queue = Promise.resolve();

function getWindow() {
  if (!sandboxWin || sandboxWin.isDestroyed()) {
    const win = makeWindow();
    win.on('closed', () => { if (sandboxWin === win) sandboxWin = null; });
    sandboxWin = win;
  }
  return sandboxWin;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Loads a fresh sandbox document. Right after a runaway script was killed the first load can fail
// while the old renderer is still shutting down, so retry with a new window.
async function freshWindow() {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const win = getWindow();
    try {
      await win.loadURL(pageUrl());
      return win;
    } catch (err) {
      lastErr = err;
      if (!win.isDestroyed()) { if (sandboxWin === win) sandboxWin = null; win.destroy(); }
      await sleep(150 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function executeNow(code, input, mode) {
  let win;
  let timer;
  let timedOut = false;
  try {
    win = await freshWindow();
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => { timedOut = true; resolve({ ok: false, error: 'Your JavaScript took longer than ' + TIMEOUT_MS / 1000 + ' seconds and was stopped.' }); }, TIMEOUT_MS);
    });
    const result = await Promise.race([win.webContents.executeJavaScript(script(code, input, mode), true), timeout]);
    if (result && result.ok && typeof result.value === 'string' && result.value.length > MAX_OUTPUT) {
      return { ok: false, error: 'The result is too long.' };
    }
    return result || { ok: false, error: 'No result.' };
  } catch (err) {
    return { ok: false, error: 'The Formatter could not run: ' + (err && err.message ? err.message : err) };
  } finally {
    clearTimeout(timer);
    // a runaway script blocks its renderer: throw the whole window away, the next run gets a new one
    if (timedOut && !win.isDestroyed()) { sandboxWin = null; win.destroy(); }
  }
}

// Runs are executed one after another so they can never interfere with each other.
function execute(code, input, mode) {
  const job = queue.then(() => executeNow(code, input, mode));
  queue = job.catch(() => {});
  return job;
}

async function run(code, input) {
  input = String(input == null ? '' : input);
  if (input.length > MAX_INPUT) return { ok: false, error: 'The input is too long.' };
  return execute(code, input, 'run');
}

// Compiles the code and checks that format exists, without calling it.
async function validate(code) {
  return execute(code, '', 'check');
}

module.exports = { run, validate, TIMEOUT_MS };
