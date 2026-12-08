/* NeuroVault Signal Sound: turns live EEG features into audio so signals can be heard as well as seen.
   Layer 1 (drone): a five-voice chord, one voice per EEG band (delta..gamma). Louder voice = more relative power in that band.
   Layer 2 (events): blink click, left/right motor-imagery panned blips, word-selection chime, noise warning.
   API: SignalSound.toggle() · .update(relBands, {blink, muscle}) · .event(name, arg) · .setVolume(0..1) */
(function (root) {
  const VOICES = { delta: 55.0, theta: 82.41, alpha: 220.0, beta: 329.63, gamma: 659.26 };   // A1 E2 A3 E4 E5: an open fifth stack
  const GAIN = { delta: .5, theta: .5, alpha: .9, beta: .7, gamma: .35 };
  let ac, master, voices = null, on = false, vol = .6, lastUpd = 0, lastEv = {};

  function init() {
    if (ac) return ac.state === 'suspended' && ac.resume();
    ac = new (root.AudioContext || root.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    voices = {};
    Object.entries(VOICES).forEach(([k, f], i) => {
      const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      o.type = k === 'gamma' ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = (i - 2) * 3;
      g.gain.value = 0; lfo.frequency.value = .08 + i * .05; lg.gain.value = f * .004; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(g); g.connect(master); o.start(); lfo.start(); voices[k] = { o, g };
    });
  }
  function setButtons() {
    document.querySelectorAll('[data-signal-sound]').forEach(b => { b.textContent = on ? '🎧 Signal sound: ON' : '🎧 Signal sound: OFF'; b.classList.toggle('on', on); });
  }
  function toggle(force) {
    on = force === undefined ? !on : !!force;
    if (on) { init(); master.gain.setTargetAtTime(vol * .5, ac.currentTime, .3); event('start'); }
    else if (master) master.gain.setTargetAtTime(0, ac.currentTime, .2);
    setButtons(); return on;
  }
  /* rel: {delta,theta,alpha,beta,gamma} relative band power (sums to ~1) */
  function update(rel, flags) {
    if (!on || !voices || !rel) return;
    const now = performance.now(); if (now - lastUpd < 90) return; lastUpd = now;
    const t = ac.currentTime;
    for (const k in voices) voices[k].g.gain.setTargetAtTime(Math.min(.22, (rel[k] || 0) * GAIN[k] * .9), t, .25);
    voices.alpha.o.detune.setTargetAtTime((rel.alpha || 0) * 40 - 12, t, .5);       // more alpha: slightly sharper, calmer
    master.gain.setTargetAtTime(vol * (flags && flags.muscle ? .35 : .5), t, .3);    // duck the drone while muscle noise dominates
    if (flags && flags.blink) event('blink');
    if (flags && flags.muscle) event('noise');
  }
  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  function blip(f1, f2, dur, peak, pan, type) {
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    env(g, t, .005, dur, peak * vol); o.connect(g); if (p) { p.pan.value = pan || 0; g.connect(p); p.connect(ac.destination); } else g.connect(ac.destination);
    o.start(t); o.stop(t + dur + .05);
  }
  function click() {
    const t = ac.currentTime, n = ac.sampleRate * .06, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * .12));
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 1.2;
    g.gain.value = .5 * vol; s.connect(f); f.connect(g); g.connect(ac.destination); s.start(t);
  }
  /* names: start, blink, noise, left, right, select (arg = word), quality */
  function event(name, arg) {
    if (!on || !ac) return;
    const now = performance.now(), gap = { blink: 350, noise: 4000, select: 700, left: 600, right: 600, quality: 5000 }[name] || 0;
    if (now - (lastEv[name] || 0) < gap) return; lastEv[name] = now;
    if (name === 'start') { blip(220, 440, .5, .35); setTimeout(() => blip(330, 660, .5, .3), 140); }
    else if (name === 'blink') click();
    else if (name === 'left' || /LEFT/i.test(arg || '') && name === 'mi') blip(520, 620, .18, .35, -.9);
    else if (name === 'right') blip(520, 620, .18, .35, .9);
    else if (name === 'mi') { if (/RIGHT/i.test(arg || '')) blip(520, 620, .18, .35, .9); }
    else if (name === 'select') { const f = { yes: 660, no: 440, help: 880, water: 550 }[arg] || 600; blip(f, f * 1.5, .25, .4); setTimeout(() => blip(f * 1.5, f * 2, .3, .3), 120); }
    else if (name === 'noise' || name === 'quality') blip(140, 90, .3, .25, 0, 'sawtooth');
  }
  /* generic gated tone for lab pages: tone(freqHz, seconds, peak 0..1, pan -1..1, oscillatorType) */
  function tone(f, dur, peak, pan, type) { if (!on || !ac) return; blip(f, f, dur || .1, peak || .25, pan || 0, type || 'sine'); }
  function setVolume(v) { vol = Math.max(0, Math.min(1, v)); if (on && master) master.gain.setTargetAtTime(vol * .5, ac.currentTime, .1); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-signal-sound]'); if (b) toggle(); });
  document.addEventListener('DOMContentLoaded', setButtons);
  root.SignalSound = { toggle, update, event, tone, setVolume, get on() { return on; } };
})(window);
