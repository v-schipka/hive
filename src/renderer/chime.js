// The soft reminder sound: two quiet sine notes (A5, then E6), about a second long. Made with Web Audio, no sound file.
(function () {
  const Chime = { count: 0, play() {
    Chime.count++;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = Chime.ctx || (Chime.ctx = new Ctx());
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime;
      [[880, 0], [1318.5, 0.18]].forEach(([freq, delay]) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t + delay);
        gain.gain.exponentialRampToValueAtTime(0.1, t + delay + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.85);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t + delay); osc.stop(t + delay + 0.9);
      });
    } catch (_) { /* no audio device: stay silent */ }
  } };
  window.Chime = Chime;
})();
