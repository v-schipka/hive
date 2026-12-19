(function () {
  const api = window.api;
  const listEl = document.getElementById('list');
  const inner = document.getElementById('inner');
  const card = document.getElementById('card');
  const arrow = document.getElementById('arrow');

  let state = { entries: [], schedules: [], pausedAll: false };
  let tempText = '';
  const ui = {
    tab: 'entries',
    tempOpen: true,
    fmtDraft: '',
    open: new Set(),        // ids of expanded text entries
    expanded: new Set(),    // ids of expanded groups (groups start collapsed)
    editing: null,          // id of the link being edited
    inputs: new Map(),      // formatter id -> current input text
    results: new Map()      // formatter id -> { ok, value | error }
  };
  let signature = '';

  // ------------------------------------------------------------------ tiny DOM helper
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;            // only ever static icon markup
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const badge = (icon) => h('div', { class: 'badge', html: Icons[icon] });
  function mini(icon, label, onclick, extra) {
    return h('button', { class: 'mini-btn ' + (extra || ''), type: 'button', 'aria-label': label, title: label, html: Icons[icon], onclick });
  }
  function debounce(fn, ms) {
    let t;
    return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
  }
  function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, 44) + 'px'; }

  // Copy button with a short check mark as feedback.
  function copyButton(label, getText) {
    const b = mini('copy', label, async () => {
      await api.copy(getText());
      b.classList.add('ok'); b.innerHTML = Icons.check;
      setTimeout(() => { b.classList.remove('ok'); b.innerHTML = Icons.copy; }, 1200);
    });
    return b;
  }

  // Delete needs a second click within 3 seconds, so a stray click never removes an entry.
  function deleteButton(label, onConfirm) {
    let armed = false, timer;
    const b = mini('trash', label, () => {
      if (!armed) {
        armed = true; b.classList.add('armed'); b.innerHTML = Icons.check;
        b.title = 'Click again to delete'; b.setAttribute('aria-label', 'Confirm: ' + label);
        timer = setTimeout(reset, 3000);
      } else { clearTimeout(timer); onConfirm(); }
    });
    function reset() {
      armed = false; b.classList.remove('armed'); b.innerHTML = Icons.trash; b.title = label; b.setAttribute('aria-label', label);
    }
    return b;
  }

  // Double-click on a title renames it in place.
  function titleEl(entry, extraClass) {
    const t = h('div', { class: 't ' + (extraClass || ''), title: 'Double-click to rename' }, entry.title);
    t.addEventListener('dblclick', () => {
      const input = h('input', { class: 'field', value: entry.title, maxlength: 120, 'aria-label': 'Title' });
      let done = false;
      const finish = async (save) => {
        if (done) return; done = true;
        const v = input.value.trim();
        if (save && v && v !== entry.title) {
          const res = await api.entries.update(entry.id, { title: v });
          if (res.ok) entry.title = v;
        }
        t.textContent = entry.title;
        input.replaceWith(t);
        signature = sig(state);
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
      input.addEventListener('blur', () => finish(true));
      t.replaceWith(input); input.focus(); input.select();
    });
    return t;
  }

  // ------------------------------------------------------------------ entries
  function tempEntry() {
    const root = h('div', { class: 'entry temp' });
    const toggle = mini(ui.tempOpen ? 'up' : 'down', ui.tempOpen ? 'Collapse TEMP' : 'Expand TEMP', () => { ui.tempOpen = !ui.tempOpen; render(); });
    root.append(h('div', { class: 'row' },
      badge('text'),
      h('div', { class: 'name' }, h('div', { class: 't' }, 'TEMP', h('span', { class: 'pill' }, 'clears on close'))),
      copyButton('Copy TEMP', () => tempText),
      toggle));
    if (ui.tempOpen) {
      const ta = h('textarea', { class: 'field mono selectable', 'aria-label': 'TEMP content', placeholder: 'A scratch pad.', spellcheck: 'false' });
      ta.value = tempText;
      const save = debounce(() => api.temp.set(tempText), 150);
      ta.addEventListener('input', () => { tempText = ta.value; grow(ta); save(); });
      root.append(ta);
      requestAnimationFrame(() => grow(ta));
    }
    return root;
  }

  function linkEntry(e) {
    const root = h('div', { class: 'entry link' });
    if (ui.editing === e.id) {
      const title = h('input', { class: 'field', value: e.title, maxlength: 120, 'aria-label': 'Link title' });
      const url = h('input', { class: 'field', value: e.url, maxlength: 2048, 'aria-label': 'Link address', spellcheck: 'false' });
      const err = h('div', { class: 'msg err', role: 'alert', style: 'color:var(--danger);font-size:12px;font-weight:600;display:none' });
      const save = async () => {
        const res = await api.entries.update(e.id, { title: title.value, url: url.value });
        if (!res.ok) { err.textContent = res.error; err.style.display = 'block'; return; }
        Object.assign(e, res.entry);
        ui.editing = null; render();
      };
      const onKey = (ev) => { if (ev.key === 'Enter') save(); if (ev.key === 'Escape') { ui.editing = null; render(); } };
      title.addEventListener('keydown', onKey); url.addEventListener('keydown', onKey);
      root.append(h('div', { class: 'row' },
        badge('link'),
        h('div', { class: 'edit-cols' }, title, url),
        h('div', { class: 'edit-btns' }, mini('check', 'Save changes', save, 'solid'), mini('close', 'Cancel editing', () => { ui.editing = null; render(); }))), err);
      requestAnimationFrame(() => title.focus());
      return root;
    }
    const a = h('a', { class: 'url', href: e.url, title: e.url }, e.url.replace(/^https?:\/\//, ''));
    a.addEventListener('click', (ev) => { ev.preventDefault(); api.openLink(e.url); });
    root.append(h('div', { class: 'row' },
      badge('link'),
      h('div', { class: 'name' }, titleEl(e), a),
      copyButton('Copy link', () => e.url),
      mini('edit', 'Edit link', () => { ui.editing = e.id; render(); }),
      deleteButton('Delete link', () => removeEntry(e.id))));
    return root;
  }

  function textEntry(e) {
    const root = h('div', { class: 'entry text' });
    const open = ui.open.has(e.id);
    root.append(h('div', { class: 'row' },
      badge('text'),
      h('div', { class: 'name' }, titleEl(e)),
      copyButton('Copy text', () => e.text),
      mini(open ? 'up' : 'down', open ? 'Collapse text' : 'Expand text', () => { open ? ui.open.delete(e.id) : ui.open.add(e.id); render(); }),
      deleteButton('Delete text', () => removeEntry(e.id))));
    if (open) {
      const ta = h('textarea', { class: 'field selectable', 'aria-label': e.title + ' content', spellcheck: 'false' });
      ta.value = e.text;
      const save = debounce(async () => { if (ta.value.trim()) await api.entries.update(e.id, { text: ta.value }); }, 350);
      ta.addEventListener('input', () => { e.text = ta.value; grow(ta); save(); });
      root.append(ta);
      requestAnimationFrame(() => grow(ta));
    }
    return root;
  }

  function formatterEditor(e) {
    const root = h('div', { class: 'entry formatter' });
    const ta = h('textarea', { class: 'field mono selectable code', 'aria-label': e.title + ' JavaScript', spellcheck: 'false' });
    ta.value = ui.fmtDraft || '';
    const err = h('div', { class: 'msg err', role: 'alert', style: 'color:var(--danger);font-size:12px;font-weight:600;display:none;white-space:pre-wrap' });
    const save = h('button', { class: 'btn small', type: 'button' }, h('span', { html: Icons.check }), 'Save');
    const cancel = h('button', { class: 'btn small ghost', type: 'button' }, 'Cancel');
    const stop = () => { ui.editing = null; ui.fmtDraft = ''; render(); };
    async function doSave() {
      if (save.disabled) return;
      save.disabled = true;
      const res = await api.entries.update(e.id, { code: ta.value });
      save.disabled = false;
      if (!res.ok) { err.textContent = res.error; err.style.display = 'block'; schedule(); return; }
      ui.results.delete(e.id);
      stop();
    }
    ta.addEventListener('input', () => { ui.fmtDraft = ta.value; grow(ta); });
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); stop(); }
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); doSave(); }
      if (ev.key === 'Tab' && !ev.shiftKey) {            // tab inserts two spaces instead of leaving the field
        ev.preventDefault();
        const a = ta.selectionStart, b = ta.selectionEnd;
        ta.setRangeText('  ', a, b, 'end'); ui.fmtDraft = ta.value;
      }
    });
    save.addEventListener('click', doSave);
    cancel.addEventListener('click', stop);
    root.append(
      h('div', { class: 'row' }, badge('wand'), h('div', { class: 'name' }, h('div', { class: 't' }, e.title, h('span', { class: 'pill' }, 'editing JavaScript')))),
      ta, err,
      h('div', { class: 'run-row', style: 'justify-content:flex-end' }, cancel, save));
    requestAnimationFrame(() => { grow(ta); ta.focus(); });
    return root;
  }

  function formatterEntry(e) {
    if (ui.editing === e.id) return formatterEditor(e);
    const root = h('div', { class: 'entry formatter' });
    const input = h('input', { class: 'field selectable', placeholder: 'Input', 'aria-label': e.title + ' input', spellcheck: 'false' });
    input.value = ui.inputs.get(e.id) || '';
    const resultBox = h('div');
    const run = h('button', { class: 'btn small', type: 'button' }, h('span', { html: Icons.play }), 'Run');
    function showResult(res) {
      resultBox.replaceChildren();
      if (!res) return;
      const out = h('div', { class: 'out selectable' }, res.ok ? res.value : res.error);
      const box = h('div', { class: 'result' + (res.ok ? '' : ' error'), role: res.ok ? 'status' : 'alert' }, out);
      if (res.ok) box.append(h('span', { class: 'chip' }, h('span', { html: Icons.check }), 'Copied'));
      resultBox.append(box);
    }
    async function doRun() {
      if (run.disabled) return;
      ui.inputs.set(e.id, input.value);
      run.disabled = true;
      const res = await api.formatter.run(e.id, input.value);
      run.disabled = false;
      ui.results.set(e.id, res);
      showResult(res);
    }
    input.addEventListener('input', () => ui.inputs.set(e.id, input.value));
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') doRun(); });
    run.addEventListener('click', doRun);
    root.append(
      h('div', { class: 'row' }, badge('wand'), h('div', { class: 'name' }, titleEl(e)),
        mini('edit', 'Edit JavaScript', async () => {
          const res = await api.formatter.getCode(e.id);
          if (!res.ok) return;
          ui.editing = e.id; ui.fmtDraft = res.code; render();
        }),
        deleteButton('Delete Formatter', () => removeEntry(e.id))),
      h('div', { class: 'run-row' }, input, run),
      resultBox);
    showResult(ui.results.get(e.id));
    return root;
  }

  async function removeEntry(id) {
    await api.entries.remove(id);
    state.entries = state.entries.filter((x) => x.id !== id);
    for (const x of state.entries) if (x.group === id) delete x.group;     // a deleted group keeps its entries
    ui.open.delete(id); ui.inputs.delete(id); ui.results.delete(id); ui.expanded.delete(id);
    render();
  }

  // ------------------------------------------------------------------ groups
  // The model: a list of top level nodes { e, kids } where kids is null for single entries and a list of entries for groups.
  function model() {
    const nodes = new Map(), root = [];
    for (const e of state.entries) if (e.type === 'group') nodes.set(e.id, { e, kids: [] });
    for (const e of state.entries) {
      if (e.type === 'group') root.push(nodes.get(e.id));
      else if (e.group && nodes.has(e.group)) nodes.get(e.group).kids.push(e);
      else root.push({ e, kids: null });
    }
    return root;
  }
  function flatten(root) {
    const out = [];
    for (const n of root) {
      out.push({ id: n.e.id, group: null });
      if (n.kids) for (const k of n.kids) out.push({ id: k.id, group: n.e.id });
    }
    return out;
  }

  function groupEntry(g, kidEls, count) {
    const root = h('div', { class: 'entry group' });
    const open = ui.expanded.has(g.id);
    if (ui.editing === g.id) {
      const title = h('input', { class: 'field', value: g.title, maxlength: 120, 'aria-label': 'Group name' });
      const err = h('div', { class: 'msg err', role: 'alert', style: 'color:var(--danger);font-size:12px;font-weight:600;display:none' });
      const save = async () => {
        const res = await api.entries.update(g.id, { title: title.value });
        if (!res.ok) { err.textContent = res.error; err.style.display = 'block'; return; }
        g.title = res.entry.title; ui.editing = null; render();
      };
      title.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') save(); if (ev.key === 'Escape') { ev.stopPropagation(); ui.editing = null; render(); } });
      root.append(h('div', { class: 'row' }, badge('folder'), h('div', { class: 'edit-cols' }, title),
        h('div', { class: 'edit-btns' }, mini('check', 'Save group name', save, 'solid'), mini('close', 'Cancel renaming', () => { ui.editing = null; render(); }))), err);
      requestAnimationFrame(() => { title.focus(); title.select(); });
    } else {
      root.append(h('div', { class: 'row' }, badge('folder'),
        h('div', { class: 'name' }, titleEl(g), h('div', { class: 'sub' }, count === 1 ? '1 entry' : count + ' entries')),
        mini('edit', 'Rename group', () => { ui.editing = g.id; render(); }),
        deleteButton('Delete group', () => removeEntry(g.id)),
        mini(open ? 'up' : 'down', open ? 'Collapse group' : 'Expand group', () => { open ? ui.expanded.delete(g.id) : ui.expanded.add(g.id); render(); })));
    }
    if (open) root.append(h('div', { class: 'group-body' }, kidEls.length ? kidEls : h('div', { class: 'group-empty' }, 'Drag entries here')));
    return root;
  }

  // ------------------------------------------------------------------ render
  const sig = (s) => s.entries.map((e) => [e.id, e.type, e.title, e.url || '', e.group || ''].join('|')).join(';') + '#' + JSON.stringify(s.schedules || []) + (s.pausedAll ? '!' : '');

  function entryEl(e) {
    let el = null;
    if (e.type === 'link') el = linkEntry(e);
    else if (e.type === 'text') el = textEntry(e);
    else if (e.type === 'formatter') el = formatterEntry(e);
    if (!el) return null;
    el.dataset.id = e.id;
    if (ui.editing !== e.id) enableReorder(el, e);
    return el;
  }

  // ------------------------------------------------------------------ schedules tab
  function scheduleEl(s) {
    const root = h('div', { class: 'entry sched c-' + s.color + (s.paused ? ' is-paused' : '') });
    let sub = SchedUI.describe(s);
    if (!s.paused) sub += ' · ' + (s.pending ? 'waiting for you' : SchedUI.shortLabel(s.nextAt));
    root.append(h('div', { class: 'row' },
      h('div', { class: 'badge', html: Icons.bell }),
      h('div', { class: 'name' }, h('div', { class: 't' }, s.text),
        h('div', { class: 'sub', title: sub }, sub, s.paused ? h('span', { class: 'chip2' }, 'Paused') : null, !s.repeat ? h('span', { class: 'chip2' }, 'Once') : null)),
      mini(s.paused ? 'play' : 'pause', s.paused ? 'Resume this reminder' : 'Pause this reminder', () => api.schedules.toggle(s.id)),
      mini('edit', 'Edit reminder', () => api.menu.openConfig('schedules', s.id)),
      deleteButton('Delete reminder', () => api.schedules.remove(s.id))));
    return root;
  }
  function schedulesView() {
    const kids = [];
    const on = !!state.pausedAll;
    kids.push(h('div', { class: 'pausebar' + (on ? ' on' : '') },
      h('div', { class: 'grow' }, on ? 'All reminders are paused' : 'Reminders are running'),
      h('button', { class: 'btn ghost small', id: 'pause-all', type: 'button', onclick: () => api.schedules.pauseAll(!on) }, on ? 'Resume all' : 'Pause all')));
    for (const s of state.schedules || []) kids.push(scheduleEl(s));
    kids.push(h('div', { class: (state.schedules || []).length ? 'empty' : 'hint' }, (state.schedules || []).length ? 'Press the + button to add another reminder.' : 'No reminders yet. Press the + button to add one.'));
    return kids;
  }
  function showTab() {
    const sch = ui.tab === 'schedules';
    document.getElementById('menu-title').textContent = sch ? 'Your Reminders' : 'Your Entries';
    for (const [id, on] of [['tab-entries', !sch], ['tab-schedules', sch]]) document.getElementById(id).setAttribute('aria-selected', on ? 'true' : 'false');
    document.getElementById('n-entries').textContent = String(state.entries.filter((e) => e.type !== 'group').length);
    document.getElementById('n-schedules').textContent = String((state.schedules || []).length);
    const add = sch ? 'Add a reminder' : 'Add content';
    const b = document.getElementById('btn-config'); b.title = add; b.setAttribute('aria-label', add);
  }

  function render() {
    signature = sig(state);
    showTab();
    if (ui.tab === 'schedules') { inner.replaceChildren(...schedulesView()); schedule(); return; }
    const kids = [tempEntry()];
    for (const n of model()) {
      let el;
      if (n.kids) {
        const open = ui.expanded.has(n.e.id);
        el = groupEntry(n.e, open ? n.kids.map(entryEl).filter(Boolean) : [], n.kids.length);
        el.dataset.id = n.e.id; el.dataset.type = 'group';
        if (ui.editing !== n.e.id) enableReorder(el, n.e);
      } else el = entryEl(n.e);
      if (el) kids.push(el);
    }
    if (!state.entries.length) kids.push(h('div', { class: 'empty' }, 'No entries yet. Press the + button to add your first one.'));
    inner.replaceChildren(...kids);
    schedule();
  }

  // ------------------------------------------------------------------ drag and drop
  // The icon of an entry is its handle. TEMP has none and always stays first. Entries can be dropped between other
  // entries, into a group and out of it; groups themselves only move between top level entries.
  function commitModel(root, focusId) {
    const flat = flatten(root), byId = new Map(state.entries.map((e) => [e.id, e]));
    const before = flatten(model()).map((x) => x.id + '>' + x.group).join();
    if (flat.map((x) => x.id + '>' + x.group).join() === before) return;
    state.entries = flat.map((x) => { const e = byId.get(x.id); if (x.group) e.group = x.group; else delete e.group; return e; });
    api.entries.arrange(flat);
    render();
    if (focusId) {
      const hd = inner.querySelector('[data-id="' + focusId + '"] .badge.handle');
      if (hd) hd.focus();
    }
  }
  // Takes `entry` out of the model and returns where it was.
  function detach(root, id) {
    for (let i = 0; i < root.length; i++) {
      if (root[i].e.id === id) return { node: root.splice(i, 1)[0], list: root, i };
      if (root[i].kids) { const k = root[i].kids.findIndex((x) => x.id === id); if (k >= 0) return { node: { e: root[i].kids.splice(k, 1)[0], kids: null }, list: root[i].kids, i: k, group: root[i] }; }
    }
    return null;
  }
  // Puts the dragged entry into group `gid` (or the top level) in front of entry `beforeId` (null: at the end).
  function place(root, id, gid, beforeId) {
    const from = detach(root, id);
    if (!from) return root;
    if (gid) {
      const g = root.find((n) => n.e.id === gid && n.kids);
      if (!g || from.node.kids) { from.list.splice(from.i, 0, from.group ? from.node.e : from.node); return root; }
      const at = beforeId ? g.kids.findIndex((x) => x.id === beforeId) : -1;
      g.kids.splice(at < 0 ? g.kids.length : at, 0, from.node.e);
    } else {
      const at = beforeId ? root.findIndex((n) => n.e.id === beforeId) : -1;
      root.splice(at < 0 ? root.length : at, 0, from.node);
    }
    return root;
  }

  function enableReorder(el, entry) {
    const handle = el.querySelector(':scope > .row .badge');
    if (!handle) return;
    handle.classList.add('handle');
    handle.setAttribute('tabindex', '0');
    handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', 'Move ' + entry.title + '. Drag, or use the arrow keys.');
    handle.title = 'Drag to move';
    const isGroup = entry.type === 'group';

    // keyboard: up and down move within the same list, left leaves a group, right enters the group above
    handle.addEventListener('keydown', (ev) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
      ev.preventDefault();
      const root = model(), where = detach(root, entry.id);
      if (!where) return;
      const list = where.list, up = ev.key === 'ArrowUp', down = ev.key === 'ArrowDown';
      if (up || down) {
        const j = where.i + (up ? -1 : 1);
        if (j < 0 || j > list.length) return;
        list.splice(j, 0, where.group ? where.node.e : where.node);
      } else if (ev.key === 'ArrowLeft' && where.group && !isGroup) {
        const gi = root.indexOf(where.group);
        root.splice(gi + 1, 0, where.node);
      } else if (ev.key === 'ArrowRight' && !where.group && !isGroup) {
        const prev = root[where.i - 1];
        if (!prev || !prev.kids) return;
        prev.kids.push(where.node.e);
      } else return;
      commitModel(root, entry.id);
    });

    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      try { handle.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      const startY = ev.clientY, startScroll = listEl.scrollTop;
      let dragging = false, lastY = startY, raf = 0, target = null;
      const line = h('div', { class: 'dropline' });

      function begin() {
        dragging = true;
        document.body.classList.add('reordering');
        el.classList.add('dragging');
        inner.append(line);
        loop();
      }
      const rect = (x) => x.getBoundingClientRect();
      // Where would the dragged entry land if it were dropped at height y?
      function findTarget(y) {
        const rootEls = [...inner.children].filter((x) => x.matches('.entry[data-id]') && x !== el);
        if (!isGroup) {
          for (const g of rootEls) {
            if (g.dataset.type !== 'group') continue;
            const r = rect(g);
            if (y < r.top || y > r.bottom) continue;
            const kids = [...g.querySelectorAll(':scope > .group-body > .entry[data-id]')].filter((x) => x !== el);
            const hit = kids.find((k) => { const kr = rect(k); return y < kr.top + kr.height / 2; });
            return { group: g.dataset.id, before: hit ? hit.dataset.id : null, groupEl: g, kids, hitEl: hit || null };
          }
        }
        const hit = rootEls.find((x) => { const r = rect(x); return y < r.top + r.height / 2; });
        return { group: null, before: hit ? hit.dataset.id : null, hitEl: hit || null, last: rootEls[rootEls.length - 1] || null };
      }
      function paint() {
        const dy = lastY - startY + (listEl.scrollTop - startScroll);
        el.style.transform = 'translateY(' + dy + 'px)';
        inner.querySelectorAll('.drop-into').forEach((x) => x.classList.remove('drop-into'));
        target = findTarget(lastY);
        const base = rect(inner).top;
        let top = null;
        if (target.group) {
          target.groupEl.classList.add('drop-into');
          if (target.hitEl) top = rect(target.hitEl).top - 4;
          else if (target.kids.length) top = rect(target.kids[target.kids.length - 1]).bottom + 4;
        } else if (target.hitEl) top = rect(target.hitEl).top - 5;
        else if (target.last) top = rect(target.last).bottom + 5;
        else top = rect(inner.querySelector('.entry.temp')).bottom + 5;
        line.style.display = top == null ? 'none' : 'block';
        if (top != null) line.style.top = (top - base) + 'px';
      }
      function loop() {
        if (!dragging) return;
        const r = listEl.getBoundingClientRect();
        if (lastY < r.top + 36) listEl.scrollTop -= Math.min(14, (r.top + 36 - lastY) / 2 + 2);
        else if (lastY > r.bottom - 36) listEl.scrollTop += Math.min(14, (lastY - (r.bottom - 36)) / 2 + 2);
        paint();
        raf = requestAnimationFrame(loop);
      }
      const move = (e2) => {
        lastY = e2.clientY;
        if (!dragging && Math.abs(lastY - startY) > 4) begin();
      };
      const end = (e2, cancel) => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', cx);
        cancelAnimationFrame(raf);
        document.body.classList.remove('reordering');
        if (!dragging) return;
        dragging = false;
        paint();
        const t = target;
        el.classList.remove('dragging'); el.style.transform = '';
        line.remove();
        inner.querySelectorAll('.drop-into').forEach((x) => x.classList.remove('drop-into'));
        if (cancel || !t) return;
        if (t.group) ui.expanded.add(t.group);          // show where the entry went
        commitModel(place(model(), entry.id, t.group, t.before), entry.id);
      };
      const up = (e2) => end(e2, false), cx = (e2) => end(e2, true);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', cx);
    });
  }

  // ------------------------------------------------------------------ size reporting
  let pending = 0;
  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const chrome = card.offsetHeight - listEl.clientHeight;
      api.menu.contentHeight(Math.ceil(chrome + inner.offsetHeight) + 48);
    });
  }
  new ResizeObserver(schedule).observe(inner);

  // ------------------------------------------------------------------ wiring
  document.getElementById('btn-config').innerHTML = Icons.plus;
  document.getElementById('btn-close').innerHTML = Icons.close;
  const themeBtn = document.getElementById('btn-theme');
  function showTheme(t) {
    document.documentElement.dataset.theme = t;
    themeBtn.innerHTML = t === 'dark' ? Icons.sun : Icons.moon;
    const label = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    themeBtn.title = label; themeBtn.setAttribute('aria-label', label);
  }
  themeBtn.addEventListener('click', () => api.theme.set(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  showTheme('light');
  document.getElementById('btn-config').addEventListener('click', () => api.menu.openConfig(ui.tab));
  for (const t of ['entries', 'schedules']) document.getElementById('tab-' + t).addEventListener('click', () => { ui.tab = t; listEl.scrollTop = 0; render(); });
  document.getElementById('btn-close').addEventListener('click', () => api.menu.close());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !ui.editing) api.menu.close(); });

  api.onMenuLayout((l) => {
    document.body.dataset.place = l.placement;
    arrow.className = 'arrow ' + (l.placement === 'below' ? 'below' : 'above');
    card.style.setProperty('--arrow-x', l.arrowX + 'px');
  });
  // edge handles: main drives the resize by polling the cursor
  for (const h of document.querySelectorAll('.rh')) {
    const edge = h.dataset.edge;
    let active = false;
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      active = true;
      try { h.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      api.menu.resizeStart(edge);
      e.preventDefault();
    });
    const end = () => { if (active) { active = false; api.menu.resizeEnd(); } };
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);
    h.addEventListener('lostpointercapture', end);
    h.addEventListener('dblclick', () => api.menu.resizeReset());
  }
  document.body.dataset.place = 'above';

  api.onState((s) => {
    showTheme(s.theme);
    const changed = sig(s) !== signature;
    state = s;
    if (changed && !ui.editing && !(document.activeElement && inner.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA')) render();
  });

  api.onReset(() => {
    tempText = ''; ui.tab = 'entries'; ui.tempOpen = true; ui.open.clear(); ui.expanded.clear(); ui.editing = null; ui.fmtDraft = '';
    ui.inputs.clear(); ui.results.clear();
    listEl.scrollTop = 0;
    render();
  });

  api.getState().then((s) => { showTheme(s.theme); state = s; tempText = s.temp || ''; render(); });
})();
