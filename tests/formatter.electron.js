'use strict';
// Run with Electron (needs a display, e.g. xvfb-run):  npx electron --no-sandbox tests/formatter.electron.js
const { app } = require('electron');
const formatter = require('../src/main/formatter.js');

const results = [];
function check(name, cond, detail) { results.push({ name, ok: !!cond, detail }); console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  -> ' + detail)); }

app.on('window-all-closed', () => {});   // like the real app: keep running without windows
app.whenReady().then(async () => {
  let r;
  r = await formatter.run('function format(input) { return "ping " + input + " -n 4"; }', '10.0.0.1');
  check('ping example', r.ok && r.value === 'ping 10.0.0.1 -n 4', JSON.stringify(r));

  r = await formatter.run('function format(s){ return s.split(",").map(x=>x.trim()).join("\\n"); }', 'a, b ,c');
  check('multi-line result', r.ok && r.value === 'a\nb\nc', JSON.stringify(r));

  r = await formatter.run('const format = (x) => x.toUpperCase();', 'abc');
  check('arrow function assigned to const', r.ok && r.value === 'ABC', JSON.stringify(r));

  r = await formatter.run('function format(x){ return 42 }', '');
  check('numbers are converted to strings', r.ok && r.value === '42', JSON.stringify(r));

  r = await formatter.run('function format(x){ return {a:1} }', '');
  check('objects are rejected', !r.ok && /must return a string/.test(r.error), JSON.stringify(r));

  r = await formatter.run('function format(x){ return Promise.resolve("x") }', '');
  check('promises are rejected', !r.ok && /right away/.test(r.error), JSON.stringify(r));

  r = await formatter.run('function format(x){ throw new Error("boom") }', '');
  check('thrown errors are reported', !r.ok && /boom/.test(r.error), JSON.stringify(r));

  r = await formatter.run('function format(x) { return ', '');
  check('syntax errors are reported', !r.ok && /SyntaxError/.test(r.error), JSON.stringify(r));

  r = await formatter.run('var x = 1;', '');
  check('missing format function is reported', !r.ok && /named format/.test(r.error), JSON.stringify(r));

  const t0 = Date.now();
  r = await formatter.run('function format(x){ while(true){} }', '');
  const dt = Date.now() - t0;
  check('infinite loop is stopped', !r.ok && /took longer/.test(r.error) && dt < 5000, dt + 'ms ' + JSON.stringify(r));

  r = await formatter.run('function format(x){ return typeof require + "," + typeof process + "," + typeof module + "," + typeof Buffer; }', '');
  check('no Node.js in the sandbox', r.ok && r.value === 'undefined,undefined,undefined,undefined', JSON.stringify(r));

  r = await formatter.run('function format(x){ var q=new XMLHttpRequest(); q.open("GET","https://example.com/",false); q.send(); return "LEAK:" + q.status; }', '');
  check('network requests are blocked', !r.ok, JSON.stringify(r));

  r = await formatter.run('function format(x){ var q=new XMLHttpRequest(); q.open("GET","file:///etc/passwd",false); q.send(); return "LEAK:" + q.responseText.slice(0,20); }', '');
  check('file access is blocked', !r.ok, JSON.stringify(r));

  r = await formatter.run('function format(x){ return typeof window.electron + typeof window.api + typeof ipcRenderer; }', '');
  check('no app APIs are exposed', r.ok && r.value === 'undefinedundefinedundefined', JSON.stringify(r));

  r = await formatter.validate('function format(i){ return i }');
  check('validate accepts good code', r.ok, JSON.stringify(r));
  r = await formatter.validate('function nope(i){ return i }');
  check('validate rejects missing format', !r.ok, JSON.stringify(r));
  r = await formatter.validate('function format(i){ throw new Error("must not be called") }');
  check('validate does not call format', r.ok, JSON.stringify(r));

  let failed = 0;
  for (const c of results) if (!c.ok) failed++;
  console.log(failed ? failed + ' FAILED' : 'ALL ' + results.length + ' PASSED');
  app.exit(failed ? 1 : 0);
});
