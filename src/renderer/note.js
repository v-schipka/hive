(function () {
  const $ = (id) => document.getElementById(id);
  $('ic').innerHTML = Icons.bell;
  window.api.onNote((n) => {
    const missed = n.kind === 'missed';
    $('ic').style.background = n.color;
    $('title').textContent = n.title;
    $('text').textContent = n.text;
    const lines = $('lines');
    lines.replaceChildren();
    if (missed) {
      for (const l of n.lines || []) {
        const row = document.createElement('div'); row.className = 'note-line';
        const dot = document.createElement('i'); dot.style.background = l.color;
        const t = document.createElement('span'); t.textContent = l.text;
        row.append(dot, t);
        if (l.count > 1) { const c = document.createElement('em'); c.textContent = '×' + l.count; row.append(c); }
        lines.append(row);
      }
      if (n.more) { const m = document.createElement('div'); m.className = 'note-more'; m.textContent = '+ ' + n.more + ' more'; lines.append(m); }
    }
    $('text').style.display = missed ? 'none' : '';
    $('done').textContent = missed ? 'Got it' : 'Done';
    $('done').dataset.action = missed ? 'gotit' : 'done';
    $('snooze').style.display = missed ? 'none' : '';
    $('snooze').textContent = n.snooze || 'In 10 min';
    if (n.sound) window.Chime.play();
  });
  $('done').addEventListener('click', () => window.api.note.action($('done').dataset.action || 'done'));
  $('snooze').addEventListener('click', () => window.api.note.action('snooze'));
})();
