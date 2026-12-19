(function () {
  const api = window.api;
  const $ = (id) => document.getElementById(id);

  // icons
  $('close').innerHTML = Icons.close;
  $('ic-link').innerHTML = Icons.link;
  $('ic-text').innerHTML = Icons.text;
  $('ic-fmt').innerHTML = Icons.wand;
  $('ic-group').innerHTML = Icons.folder;
  $('info').innerHTML = Icons.info;
  $('ic-sched').innerHTML = Icons.bell;
  for (const [id, label] of [['add-link', 'Add link'], ['add-text', 'Add text'], ['add-fmt', 'Add Formatter'], ['add-group', 'Add group']]) {
    $(id).innerHTML = Icons.plus + '<span>' + label + '</span>';
  }
  $('close').addEventListener('click', () => api.config.close());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.config.close(); });

  // Drag the window by its header (the main process follows the cursor).
  (function () {
    const head = $('head');
    let active = false;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target.closest && e.target.closest('button'))) return;
      active = true;
      try { head.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      api.config.dragStart();
    });
    const end = () => { if (active) { active = false; api.config.dragEnd(); } };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    head.addEventListener('lostpointercapture', end);
    head.style.cursor = 'move';
  })();

  // ---------------------------------------------------------------- forms
  const forms = {
    link: { button: $('add-link'), msg: $('msg-link'), label: 'Link', read: () => ({ type: 'link', title: $('link-title').value, url: $('link-url').value }), clear: () => { $('link-title').value = ''; $('link-url').value = ''; $('link-title').focus(); } },
    text: { button: $('add-text'), msg: $('msg-text'), label: 'Text', read: () => ({ type: 'text', title: $('text-title').value, text: $('text-body').value }), clear: () => { $('text-title').value = ''; $('text-body').value = ''; $('text-title').focus(); } },
    group: { button: $('add-group'), msg: $('msg-group'), label: 'Group', read: () => ({ type: 'group', title: $('group-title').value }), clear: () => { $('group-title').value = ''; $('group-title').focus(); } },
    formatter: { button: $('add-fmt'), msg: $('msg-fmt'), label: 'Formatter', read: () => ({ type: 'formatter', title: $('fmt-title').value, code: $('fmt-code').value }), clear: () => { $('fmt-title').value = ''; $('fmt-code').value = ''; $('fmt-title').focus(); } }
  };
  function say(form, text, kind) {
    form.msg.textContent = text;
    form.msg.className = 'msg ' + kind;
    clearTimeout(form.timer);
    if (kind === 'ok') form.timer = setTimeout(() => { form.msg.textContent = ''; form.msg.className = 'msg'; }, 3000);
  }
  for (const form of Object.values(forms)) {
    form.button.addEventListener('click', async () => {
      form.button.disabled = true;
      say(form, '', '');
      const res = await api.entries.add(form.read());
      form.button.disabled = false;
      if (!res.ok) { say(form, res.error, 'err'); return; }
      form.clear();
      say(form, form.label + ' added.', 'ok');
    });
  }
  for (const id of ['link-title', 'link-url', 'text-title', 'fmt-title', 'group-title']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const type = id.startsWith('link') ? 'link' : id.startsWith('text') ? 'text' : id.startsWith('group') ? 'group' : 'formatter';
      forms[type].button.click();
    });
  }

  // ---------------------------------------------------------------- tabs
  const LEAD = {
    entries: 'Create entries and groups to keep track of your thoughts and resources.',
    schedules: 'Create reminders that pop up next to the orb at the times you choose.'
  };
  let tab = 'entries', editId = null, state = { schedules: [] };
  function showTab(t) {
    tab = t === 'schedules' ? 'schedules' : 'entries';
    for (const k of ['entries', 'schedules']) {
      $('tab-' + k).setAttribute('aria-selected', String(k === tab));
      $('panel-' + k).hidden = k !== tab;
    }
    $('lead').textContent = LEAD[tab];
    document.title = 'Add Content';
    document.querySelector('.card').scrollTop = 0;
    $('config').scrollTop = 0;
    (tab === 'schedules' ? $('s-text') : $('link-title')).focus();
  }
  $('tab-entries').addEventListener('click', () => { leaveEdit(); showTab('entries'); });
  $('tab-schedules').addEventListener('click', () => showTab('schedules'));

  // ---------------------------------------------------------------- schedule form
  const f = { mode: 'interval', color: 'green', repeat: true };
  for (const c of SchedUI.COLORS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'swatch c-' + c; b.setAttribute('role', 'radio'); b.dataset.color = c; b.title = c[0].toUpperCase() + c.slice(1); b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => { f.color = c; paint(); });
    $('swatches').append(b);
  }
  const pressed = (id, on) => $(id).setAttribute('aria-pressed', String(on));
  function paint() {
    pressed('mode-interval', f.mode === 'interval'); pressed('mode-time', f.mode === 'time');
    pressed('rep-yes', f.repeat); pressed('rep-no', !f.repeat);
    for (const [id, on] of [['box-interval', f.mode === 'interval'], ['box-time', f.mode === 'time']]) { $(id).classList.toggle('off', !on); $(id).inert = !on; }
    $('s-start').disabled = !$('s-hasstart').checked;
    for (const b of $('swatches').children) b.setAttribute('aria-checked', String(b.dataset.color === f.color));
    $('add-sched').innerHTML = Icons.plus + '<span>' + (editId ? 'Save changes' : 'Add reminder') + '</span>';
    $('cancel-sched').hidden = !editId;
    $('h-sched').textContent = editId ? 'Edit reminder' : 'New reminder';
    summarize();
  }
  const readSched = () => ({
    text: $('s-text').value, color: f.color, mode: f.mode, repeat: f.repeat, sound: $('s-sound').checked,
    every: { value: Number($('s-value').value), unit: $('s-unit').value },
    start: f.mode === 'interval' && $('s-hasstart').checked ? $('s-start').value : '',
    time: f.mode === 'time' ? $('s-time').value : ''
  });
  let sumSeq = 0;
  async function summarize() {
    const seq = ++sumSeq, v = readSched();
    const probe = Object.assign({}, v, { text: v.text.trim() ? v.text : 'x' });
    const r = await api.schedules.preview(probe);
    if (seq !== sumSeq) return;
    const box = $('s-summary');
    box.replaceChildren();
    if (!r.ok) { box.textContent = r.error; return; }
    const d = SchedUI.describe(v);
    const line1 = document.createElement('b');
    line1.textContent = d + (v.mode === 'interval' && v.start ? ', lined up on ' + v.start : '') + (v.repeat ? '.' : ', then removed.');
    box.append(line1, document.createElement('br'), (v.repeat ? 'First' : 'Runs') + ' reminder ' + SchedUI.dayLabel(r.nextAt) + '.');
  }
  function saySched(text, kind) {
    const m = $('msg-sched');
    m.textContent = text; m.className = 'msg ' + kind;
    clearTimeout(saySched.t);
    if (kind === 'ok') saySched.t = setTimeout(() => { m.textContent = ''; m.className = 'msg'; }, 3000);
  }
  function resetForm() {
    $('s-text').value = ''; $('s-value').value = '1'; $('s-unit').value = 'hours'; $('s-hasstart').checked = false; $('s-start').value = '08:00'; $('s-time').value = '08:00'; $('s-sound').checked = true;
    f.mode = 'interval'; f.color = 'green'; f.repeat = true;
  }
  function leaveEdit() { if (editId) { editId = null; resetForm(); saySched('', ''); paint(); } }
  function beginEdit(id) {
    const s = (state.schedules || []).find((x) => x.id === id);
    if (!s) { leaveEdit(); return; }
    editId = id;
    $('s-text').value = s.text; f.mode = s.mode; f.color = s.color; f.repeat = s.repeat; $('s-sound').checked = s.sound;
    $('s-value').value = String(s.every.value); $('s-unit').value = s.every.unit;
    $('s-hasstart').checked = !!s.start; if (s.start) $('s-start').value = s.start;
    if (s.time) $('s-time').value = s.time;
    saySched('', '');
    paint();
  }
  $('mode-interval').addEventListener('click', () => { f.mode = 'interval'; paint(); });
  $('mode-time').addEventListener('click', () => { f.mode = 'time'; paint(); });
  $('rep-yes').addEventListener('click', () => { f.repeat = true; paint(); });
  $('rep-no').addEventListener('click', () => { f.repeat = false; paint(); });
  for (const id of ['s-value', 's-unit', 's-start', 's-time', 's-hasstart', 's-sound']) $(id).addEventListener('input', paint);
  $('s-preview').addEventListener('click', () => window.Chime.play());
  $('cancel-sched').addEventListener('click', () => leaveEdit());
  $('s-text').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('add-sched').click(); });
  $('add-sched').addEventListener('click', async () => {
    $('add-sched').disabled = true; saySched('', '');
    const wasEdit = !!editId;
    const res = wasEdit ? await api.schedules.update(editId, readSched()) : await api.schedules.add(readSched());
    $('add-sched').disabled = false;
    if (!res.ok) { saySched(res.error, 'err'); return; }
    editId = null; resetForm(); paint();
    saySched(wasEdit ? 'Changes saved.' : 'Reminder added.', 'ok');
  });

  api.onState((s) => { state = s; });
  api.getState().then((s) => { state = s; });
  // The menu says which tab to open (and which schedule to edit): Add Content always opens on the tab you came from.
  api.onConfigShow(async (p) => {
    if (!state.schedules || !state.schedules.length) state = await api.getState();
    if (p.edit) beginEdit(p.edit); else leaveEdit();
    showTab(p.tab);
  });
  resetForm(); paint();

  api.onReset(() => {
    leaveEdit();
    for (const id of ['link-title', 'link-url', 'text-title', 'text-body', 'fmt-title', 'fmt-code', 'group-title']) $(id).value = '';
    for (const f of Object.values(forms)) { f.msg.textContent = ''; f.msg.className = 'msg'; }
    document.querySelector('.card').scrollTop = 0;
    showTab('entries');
  });
  $('link-title').focus();
})();
