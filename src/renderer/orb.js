(function () {
  const orb = document.getElementById('orb'), ring = document.getElementById('ring'), core = document.getElementById('core');
  const quit = document.getElementById('quit');
  const pic = document.getElementById('pic');
  core.innerHTML = Icons.cancer;
  pic.innerHTML = Icons.image;
  pic.addEventListener('click', () => window.api.orb.imageMenu());
  // a picture of the user's choice replaces the constellation (null = default)
  window.api.onOrbImage((url) => {
    core.classList.toggle('has-image', !!url);
    core.style.backgroundImage = url ? 'url("' + url + '")' : '';
    core.innerHTML = url ? '' : Icons.cancer;
  });
  quit.innerHTML = Icons.close;
  quit.addEventListener('click', () => window.api.quit());

  window.api.onOrb((s) => {
    ring.style.setProperty('--p', String(s.ratio));
    ring.style.setProperty('--c', s.color);
    orb.classList.toggle('alert', !!s.alert);
    orb.title = s.label;
    orb.setAttribute('aria-label', s.label);
  });

  // The window is click-through except on the orb and the quit chip. While a mouse button is down the
  // state is frozen, otherwise leaving the orb during a drag would let the button release go astray.
  let ignoring = true, pressed = false;
  function setIgnore(v) {
    if (pressed || v === ignoring) return;
    ignoring = v;
    window.api.orb.ignore(v);
  }
  const over = (e) => {
    const t = e.target;
    return !!(t && t.closest && t.closest('#quit, #pic')) || Math.hypot(e.clientX - 70, e.clientY - 72) <= 52;
  };
  document.addEventListener('pointermove', (e) => setIgnore(!over(e)));
  document.addEventListener('pointerleave', () => setIgnore(true));
  orb.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pressed = true;
    window.api.orb.down();
  });
  const release = () => {
    const was = pressed;
    pressed = false;
    if (was) window.api.orb.up();
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', () => { pressed = false; });
  orb.addEventListener('keydown', () => {});
})();
