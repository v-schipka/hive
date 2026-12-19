'use strict';
// Drives the real app through the first-run flow. Run: /tmp/xe.sh tests/smoke.electron.js
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hive-'));
process.env.HIVE_DATA_DIR = dir; process.env.HIVE_TEST = '1'; process.env.HIVE_SNOOZE_MS = '1500';
const OUT = process.env.SHOTS || path.join(dir, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const { BrowserWindow, app, nativeImage } = require('electron');
let cursor = { x: 0, y: 0 };
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (name, any) => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes(name) && (any || w.isVisible()));
const ev = (w, code) => w.webContents.executeJavaScript(code, true);
async function waitFor(name, ms = 8000, any) { const t = Date.now(); while (Date.now() - t < ms) { const w = find(name, any); if (w && !w.webContents.isLoading()) return w; await sleep(100); } throw new Error('window not found: ' + name); }
async function shot(name, w) {
  for (let i = 0; i < 3; i++) {   // capturePage is flaky under xvfb without GPU
    try { const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG()); return; } catch (_) { await sleep(300); }
  }
}
let pass = 0; const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else { pass++; console.log('ok  ', m); } };
const data = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
const clickOrb = (desk) => { const r = desk.ringBounds(); cursor = { x: r.x + r.width / 2, y: r.y + r.height / 2 }; desk.pointerDown(); desk.pointerUp(); };

app.whenReady().then(async () => {
  require('electron').screen.getCursorScreenPoint = () => cursor;      // the display here has no real mouse
  try {
    const setup = await waitFor('setup.html'); await sleep(300); await shot('1-setup', setup);
    ok(await ev(setup, "document.body.textContent.includes('Hive') && !/Theo/.test(document.body.textContent)"), 'setup speaks of Hive');
    await ev(setup, "document.getElementById('no').click()");
    const cfg = await waitFor('config.html', 12000); await sleep(600);
    const desk = global.__hive.desktop;
    ok(data().autostartAsked, 'setup answer stored');
    ok(!!find('orb.html', true) && find('orb.html').isVisible(), 'the orb is on the desktop');
    ok(!find('note.html', true).isVisible(), 'no reminder card yet');
    ok(await ev(cfg, "document.body.textContent.includes('Add Content') && !document.body.textContent.includes('Add Entries') && !/Theo|Newbie|Pro\\b|Your Assistant/.test(document.body.textContent)"), 'config: new name, no levels');
    await shot('2-config', cfg);

    const addJs = (t, f) => `(async()=>{${f};document.getElementById('${t}').click();await new Promise(r=>setTimeout(r,500));return document.querySelector('.msg.err')?.textContent||'';})()`;
    let r = await ev(cfg, addJs('add-link', "link_title=document.getElementById('link-title');link_title.value='Docs';document.getElementById('link-url').value='example.com/docs'"));
    ok(r === '', 'add link ' + r);
    r = await ev(cfg, addJs('add-text', "document.getElementById('text-title').value='Greeting';document.getElementById('text-body').value='Hello Hive'"));
    ok(r === '', 'add text ' + r);
    r = await ev(cfg, addJs('add-fmt', "document.getElementById('fmt-title').value='Ping';document.getElementById('fmt-code').value='function format(i){return \"ping \"+i.trim()+\" -t\"}'"));
    ok(r === '', 'add formatter ' + r);
    r = await ev(cfg, addJs('add-fmt', "document.getElementById('fmt-title').value='Bad';document.getElementById('fmt-code').value='const x = ;'"));
    ok(/./.test(r), 'bad formatter rejected: ' + r);
    r = await ev(cfg, addJs('add-group', "document.getElementById('group-title').value='Work'").replace(".msg.err'", "#msg-group.err'"));
    ok(r === '', 'add group ' + r);
    r = await ev(cfg, addJs('add-group', "document.getElementById('group-title').value='  '").replace(".msg.err'", "#msg-group.err'"));
    ok(/./.test(r), 'a group needs a name: ' + r);
    await sleep(500);
    ok(data().entries.length === 4 && data().entries[3].type === 'group', 'three entries and a group stored');
    ok(data().entries.find((e) => e.type === 'link').url === 'https://example.com/docs', 'url normalized');
    await ev(cfg, "document.getElementById('close').click()"); await sleep(300);
    ok(!find('config.html'), 'config closes');

    // ---- clicking the orb opens the menu above it
    clickOrb(desk);
    const menu = await waitFor('menu.html'); await sleep(900);
    const ring = desk.ringBounds(), mb = menu.getBounds();
    ok(desk.menuState.placement === 'above' && mb.y + mb.height <= ring.y + 40, 'menu opens above the orb');
    // ---- dark mode switch (next to the + button), shared with the other windows
    ok(await ev(menu, "document.getElementById('btn-theme').nextElementSibling.id") === 'btn-config', 'theme switch sits next to the add button');
    await ev(menu, "document.getElementById('btn-theme').click()"); await sleep(500);
    ok(data().theme === 'dark' && await ev(menu, "document.documentElement.dataset.theme") === 'dark', 'dark mode is switched on and stored');
    ok(await ev(menu, "getComputedStyle(document.getElementById('card')).backgroundColor") === 'rgb(33, 37, 41)', 'the menu background is the dark of the orb');
    ok(await ev(find('config.html', true), "document.documentElement.dataset.theme") === 'dark', 'Add Content follows the theme');
    ok(await ev(menu, "getComputedStyle(document.querySelector('.entry.temp')).backgroundColor") === 'rgb(199, 228, 249)', 'entries look the same in dark mode as in light mode');
    ok(await ev(menu, "getComputedStyle(document.querySelector('.menu-head .title')).color") === 'rgb(241, 243, 245)', 'the title is readable on the dark background');
    ok(await ev(menu, "getComputedStyle(document.getElementById('card'), '::before').animationName") === 'twinkle-a', 'dark mode has twinkling stars');
    ok(await ev(menu, "getComputedStyle(document.querySelector('.space .n1')).animationName") === 'drift1', 'dark mode has the drifting nebula');
    ok(await ev(menu, "getComputedStyle(document.querySelector('.space .shoot')).animationName") === 'shoot', 'a shooting star passes by now and then');
    ok(await ev(menu, "getComputedStyle(document.getElementById('card')).boxShadow") === 'none', 'the menu has no drop shadow');
    await shot('4-menu-dark', menu);
    await ev(menu, "document.getElementById('btn-theme').click()"); await sleep(400);
    ok(data().theme === 'light' && await ev(menu, "getComputedStyle(document.getElementById('card')).backgroundColor") === 'rgb(241, 243, 245)', 'and back to light');
    await ev(menu, "(()=>{const t=document.querySelector('.entry.temp textarea');t.value='scratch';t.dispatchEvent(new Event('input'));})()");
    const fi = await ev(menu, "(()=>{const i=document.querySelector('.entry.formatter input');i.value=' 8.8.8.8 ';i.dispatchEvent(new Event('input'));document.querySelector('.entry.formatter .btn').click();return 1})()");
    await sleep(900);
    const res = await ev(menu, "document.querySelector('.entry.formatter .result .out')?.textContent");
    ok(res === 'ping 8.8.8.8 -t', 'formatter run in menu: ' + res);
    await sleep(300); const clip = require('electron').clipboard.readText(); console.log('clip=', JSON.stringify(clip));
    const cb = require('electron').clipboard; cb.writeText('x'); const works = cb.readText() === 'x';
    if (works) ok(clip === 'ping 8.8.8.8 -t', 'result copied to clipboard'); else console.log('skip clipboard read-back (not supported on this display)');
    await sleep(300); await shot('5-menu', menu);
    console.log('menu bounds', JSON.stringify(menu.getBounds()));
    const state = await ev(menu, "api.getState()");
    ok(state.temp === 'scratch' && !state.entries.some((e) => 'code' in e), 'temp in memory, formatter code not exposed');
    await ev(menu, "document.getElementById('btn-close').click()"); await sleep(400);
    ok(!find('menu.html'), 'menu closes');
    ok(JSON.stringify(data()).indexOf('scratch') < 0, 'TEMP never written to disk');


    // ---- edit a Formatter's JavaScript, and how fast the menu opens
    const t0 = Date.now();
    clickOrb(desk);
    const m3 = await waitFor('menu.html'); const opened = Date.now() - t0;
    console.log('menu visible after', opened, 'ms');
    ok(opened < 400, 'menu opens fast (' + opened + ' ms)');
    await sleep(500);
    const clean = await ev(m3, "document.querySelector('.entry.temp textarea').value === ''");
    ok(clean, 'TEMP is empty again after reopening');
    await ev(m3, "document.querySelector('.entry.formatter [aria-label=\"Edit JavaScript\"]').click()"); await sleep(400);
    const code0 = await ev(m3, "document.querySelector('.entry.formatter textarea').value");
    ok(code0.includes('ping'), 'edit shows the current JavaScript');
    await shot('9-formatter-edit', m3);
    await ev(m3, "(()=>{const t=document.querySelector('.entry.formatter textarea');t.value='const x = ;';t.dispatchEvent(new Event('input'));document.querySelector('.entry.formatter .btn:not(.ghost)').click();})()"); await sleep(900);
    const err = await ev(m3, "document.querySelector('.entry.formatter .msg.err')?.textContent || ''");
    ok(/Syntax/.test(err), 'invalid JavaScript is rejected when saving: ' + err);
    await ev(m3, "(()=>{const t=document.querySelector('.entry.formatter textarea');t.value='function format(i){return i.toUpperCase()}';t.dispatchEvent(new Event('input'));document.querySelector('.entry.formatter .btn:not(.ghost)').click();})()"); await sleep(900);
    ok(data().entries.find((e) => e.type === 'formatter').code.includes('toUpperCase'), 'edited JavaScript is saved');
    await ev(m3, "(()=>{const i=document.querySelector('.entry.formatter input');i.value='abc';i.dispatchEvent(new Event('input'));document.querySelector('.entry.formatter .btn').click();})()"); await sleep(700);
    ok(await ev(m3, "document.querySelector('.entry.formatter .result .out')?.textContent") === 'ABC', 'edited Formatter runs with the new code');
    // ---- reorder entries by dragging their icon; TEMP stays first and has no handle
    const order = () => data().entries.filter((e) => e.type !== 'group').map((e) => e.title).join(',');
    ok(order() === 'Docs,Greeting,Ping', 'initial order ' + order());
    ok(await ev(m3, "!document.querySelector('.entry.temp .badge.handle') && document.querySelectorAll('.entry[data-id] .badge.handle').length === 4"), 'only real entries have a drag handle');
    await ev(m3, `(async () => {
      const hs = [...document.querySelectorAll('.entry[data-id] .badge.handle')];
      const ping = hs[2].getBoundingClientRect(), docs = document.querySelector('.entry[data-id]').getBoundingClientRect();
      const fire = (t, y) => hs[2].dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1, clientX: ping.x + 10, clientY: y }));
      fire('pointerdown', ping.y + 10);
      fire('pointermove', ping.y - 20);
      await new Promise((r) => setTimeout(r, 60));
      fire('pointermove', docs.y + 5);
      await new Promise((r) => setTimeout(r, 120));
      fire('pointerup', docs.y + 5);
    })()`);
    await sleep(500);
    ok(order() === 'Ping,Docs,Greeting', 'drag the Formatter to the top of the entries: ' + order());
    ok(await ev(m3, "document.querySelector('.entry.temp') === document.querySelector('#inner').firstElementChild"), 'TEMP is still first');
    await ev(m3, "document.querySelector('.entry[data-id] .badge.handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))"); await sleep(400);
    ok(order() === 'Docs,Ping,Greeting', 'arrow key moves an entry down: ' + order());
    await ev(m3, "document.querySelector('.entry[data-id] .badge.handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))"); await sleep(300);
    ok(order() === 'Docs,Ping,Greeting', 'first entry cannot move above itself');
    await shot('10-reorder', m3);

    // ---- groups: drag into and out of a group, rename, delete
    const ent = (t) => data().entries.find((e) => e.title === t);
    const gid = ent('Work').id;
    const dragJs = (id, targetJs) => `(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const hd = document.querySelector('[data-id="${id}"] > .row .badge.handle'); const r = hd.getBoundingClientRect();
      const fire = (t, y) => hd.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1, clientX: r.x + 10, clientY: y }));
      fire('pointerdown', r.y + 10); fire('pointermove', r.y + 30); await sleep(80);
      const y = (${targetJs})(); fire('pointermove', y); await sleep(150); fire('pointerup', y); await sleep(100);
    })()`;
    ok(await ev(m3, `!document.querySelector('[data-id="${gid}"] .group-body')`), 'groups are collapsed by default');
    await ev(m3, `document.querySelector('[data-id="${gid}"] > .row .mini-btn[aria-label="Expand group"]').click()`); await sleep(300);
    await ev(m3, dragJs(ent('Docs').id, `() => { const b = document.querySelector('[data-id="${gid}"] .group-body').getBoundingClientRect(); return b.y + b.height / 2; }`));
    await sleep(500);
    ok(ent('Docs').group === gid, 'an entry can be dragged into an (empty) group');
    ok(await ev(m3, `!!document.querySelector('[data-id="${gid}"] .group-body [data-id="${ent('Docs').id}"]')`), 'the entry is shown inside the group');
    await shot('11-group', m3);
    await ev(m3, dragJs(ent('Docs').id, `() => document.querySelector('.entry[data-id]').getBoundingClientRect().y + 3`));
    await sleep(500);
    ok(!ent('Docs').group && data().entries[0].title === 'Docs', 'an entry can be dragged out of a group to the top: ' + order());
    ok(await ev(m3, "document.querySelector('.entry.temp') === document.querySelector('#inner').firstElementChild"), 'TEMP is still first with groups');
    // drag onto a group that already has an entry: it lands before that entry
    await ev(m3, dragJs(ent('Ping').id, `() => { const b = document.querySelector('[data-id="${gid}"] .group-body').getBoundingClientRect(); return b.y + b.height / 2; }`));
    await sleep(400);
    await ev(m3, dragJs(ent('Greeting').id, `() => document.querySelector('[data-id="${gid}"] .group-body .entry[data-id]').getBoundingClientRect().y + 2`));
    await sleep(500);
    const inGroup = () => data().entries.filter((e) => e.group === gid).map((e) => e.title).join(',');
    ok(inGroup() === 'Greeting,Ping', 'dropping in front of an entry inside a group: ' + inGroup());
    // keyboard: left leaves the group, right enters the group above
    await ev(m3, `document.querySelector('[data-id="${ent('Greeting').id}"] .badge.handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`); await sleep(400);
    ok(!ent('Greeting').group && inGroup() === 'Ping', 'arrow left takes an entry out of its group');
    await ev(m3, `document.querySelector('[data-id="${ent('Greeting').id}"] .badge.handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`); await sleep(400);
    ok(ent('Greeting').group === gid, 'arrow right puts an entry into the group above');
    // a group cannot be put into a group
    await ev(m3, dragJs(gid, `() => { const b = document.querySelector('[data-id="${gid}"] .group-body').getBoundingClientRect(); return b.y + 5; }`));
    await sleep(400);
    ok(data().entries.filter((e) => e.type === 'group').every((e) => !e.group), 'groups never nest');
    // rename
    await ev(m3, `document.querySelector('[data-id="${gid}"] > .row .mini-btn[aria-label="Rename group"]').click()`); await sleep(200);
    await ev(m3, "(()=>{const i=document.querySelector('.entry.group input.field');i.value='Office';document.querySelector('.entry.group .edit-btns .mini-btn.solid').click();})()"); await sleep(500);
    ok(ent('Office') && ent('Office').id === gid, 'the edit button renames the group');
    ok(await ev(m3, `document.querySelector('[data-id="${gid}"] > .row .t').textContent`) === 'Office', 'the new group name is shown');
    await ev(m3, `document.querySelector('[data-id="${gid}"] > .row .mini-btn[aria-label="Collapse group"]').click()`); await sleep(200);
    ok(await ev(m3, `!document.querySelector('[data-id="${gid}"] .group-body')`), 'a group can be collapsed');
    await ev(m3, `document.querySelector('[data-id="${gid}"] > .row .mini-btn[aria-label="Expand group"]').click()`); await sleep(200);
    // delete: needs a second click, keeps the entries
    const n0 = data().entries.length;
    await ev(m3, `(async()=>{const b=document.querySelector('[data-id="${gid}"] > .row .mini-btn[aria-label="Delete group"]');b.click();await new Promise(r=>setTimeout(r,100));b.click();})()`); await sleep(500);
    ok(data().entries.length === n0 - 1 && !data().entries.some((e) => e.type === 'group'), 'the delete button removes the group');
    ok(!!ent('Greeting') && !ent('Greeting').group && !!ent('Ping'), 'entries of a deleted group stay');

    await ev(m3, "document.getElementById('btn-close').click()"); await sleep(300);

    // ---- resizing the menu by its edges
    clickOrb(desk);
    const m2 = await waitFor('menu.html'); await sleep(700);
    const b0 = m2.getBounds();
    const place = desk.menuState.placement;
    cursor = { x: b0.x + 5, y: b0.y + 5 };
    await ev(m2, "api.menu.resizeStart('" + (place === 'above' ? 'tr' : 'br') + "');0");
    await sleep(100);
    cursor = { x: cursor.x + 120, y: cursor.y + (place === 'above' ? -80 : 80) };
    await sleep(300);
    const b1 = m2.getBounds();
    ok(b1.width > b0.width + 200 && b1.height > b0.height + 60, 'menu grows when its edge is dragged: ' + b0.width + 'x' + b0.height + ' -> ' + b1.width + 'x' + b1.height);
    await ev(m2, "api.menu.resizeEnd();0"); await sleep(100);
    ok(data().menuSize && data().menuSize.w > 372, 'menu size is remembered');
    await shot('7-menu-big', m2);
    await ev(m2, "api.menu.resizeReset();0"); await sleep(300);
    ok(m2.getBounds().width === 420, 'double click resets the size');
    await ev(m2, "document.getElementById('btn-close').click()"); await sleep(300);

    // ---- drag the orb away (the press point decides the offset), a drag must not open the menu
    const ob0 = desk.orbBounds();
    const rg = desk.ringBounds(); cursor = { x: rg.x + 20, y: rg.y + 60 };
    desk.pointerDown();
    cursor = { x: cursor.x - 400, y: cursor.y - 300 };
    await sleep(250);
    desk.pointerUp(); await sleep(200);
    const ob1 = desk.orbBounds();
    ok(ob1.x === ob0.x - 400 && ob1.y === ob0.y - 300, 'orb follows the mouse: ' + ob0.x + ',' + ob0.y + ' -> ' + ob1.x + ',' + ob1.y);
    ok(!desk.menuOpen && !find('menu.html'), 'dragging the orb does not open the menu');
    ok(data().orbPos && data().orbPos.x === ob1.x, 'orb position is stored');
    ok(find('orb.html').getBounds().x === ob1.x, 'orb window moved');
    desk.resetPosition(); await sleep(100);
    ok(!data().orbPos && desk.orbBounds().x === ob0.x, 'reset position puts the orb back');
    ok(await ev(find('orb.html'), "document.getElementById('quit').innerHTML.includes('svg') && document.getElementById('core').innerHTML.includes('svg')"), 'orb has the constellation and the quit chip');
    // ---- custom orb image
    {
      const orbW = find('orb.html'), px = (w, h, rgb) => { const b = Buffer.alloc(w * h * 4); for (let k = 0; k < w * h; k++) { b[k * 4] = rgb[2]; b[k * 4 + 1] = rgb[1]; b[k * 4 + 2] = rgb[0]; b[k * 4 + 3] = 255; } return nativeImage.createFromBitmap(b, { width: w, height: h }).toPNG(); };
      ok(await ev(orbW, "!!document.getElementById('pic') && document.getElementById('pic').innerHTML.includes('svg')"), 'the orb has an image button');
      const state = () => ev(orbW, "(() => { const c = document.getElementById('core'); return { img: c.classList.contains('has-image'), bg: c.style.backgroundImage.slice(0, 24), svg: c.innerHTML.includes('svg') }; })()");
      let st = await state();
      ok(!st.img && st.svg && !data().orbImage, 'the constellation is the default');
      const wide = path.join(dir, 'wide.png'); fs.writeFileSync(wide, px(300, 160, [200, 40, 40]));
      ok(desk.setOrbImage(wide).ok, 'a wide image is accepted');
      await sleep(400); st = await state();
      ok(st.img && st.bg.startsWith('url("data:image/png') && !st.svg && data().orbImage === true, 'the image replaces the constellation');
      const saved = nativeImage.createFromPath(path.join(dir, 'orb-image.png')).getSize();
      ok(saved.width === saved.height && saved.width <= 192, 'a square copy is kept in the data folder: ' + saved.width + 'x' + saved.height);
      await shot('15-orb-image', orbW);
      const txt = path.join(dir, 'fake.png'); fs.writeFileSync(txt, 'this is not an image');
      ok(desk.setOrbImage(txt).ok === false && desk.setOrbImage(path.join(dir, 'missing.png')).ok === false && (await state()).img, 'a broken or missing file is refused and the image stays');
      desk.clearOrbImage(); await sleep(400); st = await state();
      ok(!st.img && st.svg && !data().orbImage && !fs.existsSync(path.join(dir, 'orb-image.png')), 'use default image brings the constellation back');
      desk.setOrbImage(wide); await sleep(300);
      orbW.webContents.reload(); await sleep(1200);
      { const s2 = await state(); ok(s2.img, 'the image is still there after the orb window reloads ' + JSON.stringify(s2) + ' flag=' + data().orbImage); }
      desk.clearOrbImage(); await sleep(300);
    }
    await shot('6-orb', find('orb.html'));
    // ---- config window can be moved by its header
    const cfw = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('config.html'));
    desk.openConfig(); await sleep(300);
    const cf0 = cfw.getBounds();
    cursor = { x: cf0.x + 200, y: cf0.y + 60 };
    desk.configDragStart();
    cursor = { x: cf0.x + 120, y: cf0.y + 100 };
    await sleep(150);
    desk.configDragEnd();
    const cf1 = cfw.getBounds();
    ok(cf1.x === cf0.x - 80 && cf1.y === cf0.y + 40, 'config window moved by dragging its header');
    desk.closeConfig();

    // ---- schedules
    const sch = () => data().schedules;
    const byText = (t) => sch().find((x) => x.text === t);
    ok(sch().length === 2 && ['Stand up and stretch!', 'Drink a glass of water'].every((t) => byText(t)), 'the two default schedules exist');
    ok(byText('Stand up and stretch!').every.value === 2 && byText('Drink a glass of water').every.value === 1 && byText('Drink a glass of water').every.unit === 'hours' && !byText('Time for a coffee'), 'default intervals: stretch 2 h, water 1 h, no coffee');
    if (!desk.menuOpen) { clickOrb(desk); await sleep(500); }
    let mw = await waitFor('menu.html'); await sleep(400);
    ok(await ev(mw, "document.getElementById('menu-title').textContent") === 'Your Entries', 'menu starts on Entries');
    await ev(mw, "document.getElementById('tab-schedules').click()"); await sleep(300);
    ok(await ev(mw, "document.getElementById('menu-title').textContent") === 'Your Reminders' && await ev(mw, "document.querySelectorAll('.entry.sched').length") === 2, 'Reminders tab lists the two reminders');
    ok(await ev(mw, "document.getElementById('n-schedules').textContent") === '2', 'tab shows the count');
    ok(await ev(mw, "!document.getElementById('list').textContent.includes('TEMP')"), 'TEMP stays on the Entries tab');
    await shot('9-menu-schedules', mw);
    // the + button opens Add Content on the tab you are on
    await ev(mw, "document.getElementById('btn-config').click()"); await sleep(500);
    let cw = find('config.html');
    ok(!!cw && await ev(cw, "document.getElementById('tab-schedules').getAttribute('aria-selected') === 'true' && !document.getElementById('panel-schedules').hidden && document.getElementById('panel-entries').hidden"), 'from the Schedules tab, Add Content opens on Schedules');
    await shot('10-add-schedules', cw);
    // ... and the other way round
    await ev(cw, "document.getElementById('close').click()"); await sleep(300);
    await ev(mw, "document.getElementById('tab-entries').click()"); await sleep(200);
    await ev(mw, "document.getElementById('btn-config').click()"); await sleep(500);
    cw = find('config.html');
    ok(!!cw && await ev(cw, "document.getElementById('tab-entries').getAttribute('aria-selected') === 'true' && document.getElementById('panel-schedules').hidden"), 'from the Entries tab, Add Content opens on Entries');
    // switching while it is open
    await ev(mw, "document.getElementById('tab-schedules').click()"); await sleep(200);
    await ev(mw, "document.getElementById('btn-config').click()"); await sleep(400);
    ok(await ev(cw, "document.getElementById('tab-schedules').getAttribute('aria-selected') === 'true'"), 'an open Add Content window switches to the requested tab');

    // ---- creating schedules in the form
    const form = `(async()=>{const $=(i)=>document.getElementById(i);$('s-text').value=%T;%X;$('s-text').dispatchEvent(new Event('input'));$('add-sched').click();await new Promise(r=>setTimeout(r,500));return $('msg-sched').className.includes('err')?$('msg-sched').textContent:'';})()`;
    const fill = (t, x) => form.replace('%T', JSON.stringify(t)).replace('%X', x);
    let e1 = await ev(cw, fill('  ', ''));
    ok(/text/i.test(e1), 'a schedule needs a text: ' + e1);
    e1 = await ev(cw, fill('Stand up for the call', "$('rep-no').click();$('s-value').value='15';$('s-unit').value='minutes';$('s-unit').dispatchEvent(new Event('input'));document.querySelector('.swatch.c-orange').click()"));
    ok(e1 === '', 'add a one-time interval schedule ' + e1);
    let once = byText('Stand up for the call');
    ok(once && once.repeat === false && once.color === 'orange' && once.every.value === 15 && once.nextAt > Date.now() + 14 * 60000 - 5000, 'stored: only once, orange, first run after 15 minutes');
    e1 = await ev(cw, fill('Send the report', "$('mode-time').click();$('s-time').value='23:58';$('s-time').dispatchEvent(new Event('input'));$('s-sound').click()"));
    ok(e1 === '', 'add a set-time schedule ' + e1);
    const daily = byText('Send the report');
    ok(daily && daily.mode === 'time' && daily.time === '23:58' && daily.repeat === true && daily.sound === false, 'stored: set time, daily, no sound');
    await ev(cw, "document.getElementById('mode-interval').click();document.getElementById('s-hasstart').click();document.getElementById('s-start').value='25:99'");
    ok(await ev(cw, "document.getElementById('s-start').value") !== '25:99', 'the time field only takes real times');
    ok(/First reminder|Runs reminder/.test(await ev(cw, "document.getElementById('s-summary').textContent")), 'the form shows a live summary: ' + (await ev(cw, "document.getElementById('s-summary').textContent")).slice(0, 80));
    await ev(cw, "document.getElementById('s-text').value='Lined up';document.getElementById('s-value').value='2';document.getElementById('s-start').value='14:00';document.getElementById('s-start').dispatchEvent(new Event('input'))");
    await sleep(300);
    ok(/14:00/.test(await ev(cw, "document.getElementById('s-summary').textContent")), 'summary mentions the start time');
    await shot('11-add-schedule-form', cw);
    await ev(cw, "document.getElementById('close').click()"); await sleep(300);

    // ---- editing from the menu
    await ev(mw, "document.getElementById('tab-schedules').click()"); await sleep(300);
    ok(await ev(mw, "document.querySelectorAll('.entry.sched').length") === 4, 'the menu shows four reminders');
    desk.openConfig('schedules', once.id); await sleep(500);
    cw = find('config.html');
    ok(await ev(cw, "document.getElementById('s-text').value") === 'Stand up for the call' && /Save changes/.test(await ev(cw, "document.getElementById('add-sched').textContent")), 'edit opens the form with the schedule filled in');
    await ev(cw, "(()=>{const t=document.getElementById('s-text');t.value='Stand up for the meeting';document.getElementById('add-sched').click()})()"); await sleep(500);
    ok(byText('Stand up for the meeting') && !byText('Stand up for the call') && sch().length === 4, 'editing changes the schedule, it does not add one');
    ok(/Add reminder/.test(await ev(cw, "document.getElementById('add-sched').textContent")), 'the form is back to adding');
    desk.closeConfig();
    once = byText('Stand up for the meeting');

    // ---- the reminder card
    const stretch = byText('Stand up and stretch!');
    desk.fireSchedule(stretch.id); await sleep(700);
    let note = find('note.html');
    ok(!!note, 'reminder card is shown');
    ok(await ev(note, "document.getElementById('title').textContent") === 'Stand up and stretch!' && await ev(note, "document.getElementById('text').textContent") === 'Every 2 hours', 'card shows the text and the schedule');
    ok(await ev(note, "window.Chime.count") === 1, 'the soft sound plays with the card');
    ok(await ev(note, "document.getElementById('snooze').textContent") === 'In 1 min' || /^In \d+ min$/.test(await ev(note, "document.getElementById('snooze').textContent")), 'snooze button label');
    const nb = note.getBounds(), rg2 = desk.ringBounds();
    ok(nb.y + nb.height <= rg2.y + 30 || nb.y >= rg2.y + rg2.height - 30, 'card sits next to the orb, not on it');
    const orbSt = await ev(find('orb.html'), "getComputedStyle(document.getElementById('ring')).getPropertyValue('--c').trim() + '|' + document.getElementById('orb').classList.contains('alert')");
    ok(orbSt === '#14A44D|true', 'orb ring takes the schedule colour and pulses: ' + orbSt);
    await shot('12-note', note);
    await ev(note, "document.getElementById('done').click()"); await sleep(300);
    ok(!find('note.html') && byText('Stand up and stretch!'), 'Done hides the card, a repeating schedule stays');
    // a schedule without sound is silent
    const dailyId = byText('Send the report').id;
    desk.fireSchedule(dailyId); await sleep(600);
    ok(await ev(find('note.html'), "window.Chime.count") === 1 && await ev(find('note.html'), "document.getElementById('title').textContent") === 'Send the report', 'no sound when the schedule has it switched off');
    await ev(find('note.html'), "document.getElementById('done').click()"); await sleep(300);
    // the colour of the orb for another schedule
    desk.fireSchedule(byText('Drink a glass of water').id); await sleep(600);
    ok((await ev(find('orb.html'), "getComputedStyle(document.getElementById('ring')).getPropertyValue('--c').trim()")) === '#E8247F', 'orb ring is pink for the water reminder');
    // snooze comes back
    await ev(find('note.html'), "document.getElementById('snooze').click()"); await sleep(300);
    ok(!find('note.html'), 'snooze hides the card');
    await sleep(1900);
    ok(!!find('note.html') && await ev(find('note.html'), "document.getElementById('title').textContent") === 'Drink a glass of water', 'the snoozed card comes back (snooze is 1.5 s here)');
    await ev(find('note.html'), "document.getElementById('done').click()"); await sleep(300);
    // repeating cards go away by themselves
    desk.noteMs = 800; desk.fireSchedule(stretch.id); await sleep(300);
    ok(!!find('note.html'), 'card shown'); await sleep(1300);
    ok(!find('note.html'), 'a repeating reminder card dismisses itself');
    desk.noteMs = 60000;
    // two at once are shown one after the other
    desk.fireSchedule(stretch.id); desk.fireSchedule(byText('Drink a glass of water').id); await sleep(500);
    ok(await ev(find('note.html'), "document.getElementById('title').textContent") === 'Stand up and stretch!', 'first of two reminders');
    await ev(find('note.html'), "document.getElementById('done').click()"); await sleep(500);
    ok(!!find('note.html') && await ev(find('note.html'), "document.getElementById('title').textContent") === 'Drink a glass of water', 'the second one follows');
    await ev(find('note.html'), "document.getElementById('done').click()"); await sleep(300);

    // ---- a one-time reminder stays until Done, then it is removed
    desk.noteMs = 600; desk.fireSchedule(once.id); await sleep(1300);
    ok(!!find('note.html') && desk.note.kind === 'reminder', 'a one-time reminder does not dismiss itself');
    ok(/stays until you tap Done/.test(await ev(find('note.html'), "document.getElementById('text').textContent")), 'and says so');
    await ev(find('note.html'), "document.getElementById('done').click()"); await sleep(400);
    ok(!byText('Stand up for the meeting') && sch().length === 3, 'Done removes a one-time schedule');
    desk.noteMs = 60000;

    // ---- pause all
    await ev(mw, "document.getElementById('pause-all').click()"); await sleep(500);
    ok(data().pausedAll === true && await ev(mw, "document.querySelector('.pausebar').classList.contains('on')"), 'Pause all is stored and shown');
    ok(desk.orbState().paused && desk.orbState().label === 'Reminders paused', 'the orb says the reminders are paused');
    await shot('13-paused', mw);
    desk.skew += 3 * 3600000; await sleep(500);
    ok(!find('note.html') && desk.missed.size === 0, 'nothing is shown while everything is paused');
    ok(byText('Stand up and stretch!').nextAt > desk.now(), 'repeating schedules moved on silently');
    await ev(mw, "document.getElementById('pause-all').click()"); await sleep(500);
    ok(data().pausedAll === false && !desk.orbState().paused, 'Resume all');

    // ---- pausing one schedule
    const water = byText('Drink a glass of water');
    desk.toggleSchedule(water.id); await sleep(300);
    ok(byText('Drink a glass of water').paused === true, 'a single schedule can be paused');
    ok(await ev(mw, "document.querySelectorAll('.entry.sched.is-paused').length") === 1, 'the card shows it as paused');
    desk.toggleSchedule(water.id); await sleep(300);
    ok(byText('Drink a glass of water').paused === false && byText('Drink a glass of water').nextAt > desk.now(), 'and resumed');

    // ---- missed reminders: the computer slept for three hours
    desk.queue = [];
    desk.skew += 3 * 3600000; await sleep(600);
    note = find('note.html');
    ok(!!note && desk.note.kind === 'missed', 'a summary card appears for reminders missed while asleep');
    ok(await ev(note, "document.getElementById('title').textContent") === 'Missed reminders' && await ev(note, "document.querySelectorAll('.note-line').length") >= 2, 'it lists the missed reminders');
    ok(await ev(note, "[...document.querySelectorAll('.note-line em')].some((e) => /^×\\d+$/.test(e.textContent))"), 'with a count for the ones that came several times');
    ok(await ev(note, "document.getElementById('done').textContent") === 'Got it' && await ev(note, "document.getElementById('snooze').style.display") === 'none', 'one button: Got it');
    await shot('14-missed', note);
    await sleep(900);
    ok(!!find('note.html'), 'the summary stays until it is closed');
    await ev(note, "document.getElementById('done').click()"); await sleep(400);
    ok(!find('note.html') && desk.missed.size === 0, 'Got it closes the summary');

    // ---- deleting from the menu (second click confirms)
    await ev(mw, "document.getElementById('tab-schedules').click()"); await sleep(300);
    const before = sch().length;
    await ev(mw, "document.querySelector('.mini-btn[aria-label=\"Delete reminder\"]').click()");
    await ev(mw, "document.querySelector('.mini-btn[aria-label=\"Confirm: Delete reminder\"]').click()"); await sleep(500);
    ok(sch().length === before - 1, 'deleting a schedule needs a second click');
    await ev(mw, "document.getElementById('btn-close').click()"); await sleep(400);
    clickOrb(desk); await sleep(500);
    ok(await ev(await waitFor('menu.html'), "document.getElementById('menu-title').textContent") === 'Your Entries', 'the menu opens on Entries again after it was closed');
    const o = desk.orbState();
    ok(!o.alert && o.ratio >= 0 && o.ratio <= 1 && /^Next: /.test(o.label), 'orb state: ' + o.label);
    console.log('PASSED', pass);
  } catch (e) { console.log('ERROR', e, e.stack); process.exitCode = 1; }
  app.exit(process.exitCode || 0);
});
