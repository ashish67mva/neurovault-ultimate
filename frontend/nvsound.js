/* NeuroVault UI layer, loaded on every page:
   1. sounds for every module (each module has its own pitch and timbre)
   2. one-line navigation strip with left/right scroll arrows
   3. up/down arrows that step through the page one module at a time (also Alt+Up / Alt+Down) */
(() => {
  const page = (location.pathname.split('/').pop() || 'index.html').replace('.html', '');
  let muted = false, ac, bus;
  try { muted = localStorage.getItem('nv-mute') === '1'; } catch (e) {}

  /* ---------- sound engine ---------- */
  const ctx = () => {
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      ac = new C(); bus = ac.createGain(); bus.gain.value = .5; bus.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  let armed = false;   // browsers allow audio only after the first click or key press
  ['pointerdown', 'keydown'].forEach(t => addEventListener(t, () => { armed = true; if (!muted) ctx(); }, true));
  function note(f, dur, vol, type, delay, to) {
    if (muted || !armed || document.hidden || !ctx()) return;
    const t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + .02);
  }
  const VOICE = {   // module id or page name -> [base Hz, waveform]
    theatre: [262, 'sine'], vision: [523, 'square'], deep: [330, 'triangle'], memory: [392, 'sine'], brain: [220, 'sine'],
    systems: [147, 'sawtooth'], ask: [587, 'sine'], swarm: [698, 'triangle'], rl: [440, 'square'], bci: [196, 'triangle'],
    fusion: [494, 'sine'], more: [349, 'sine'], labs: [349, 'sine'], pathfinding: [415, 'triangle'], kalman: [466, 'sine'],
    ik: [277, 'square'], attention: [622, 'triangle'], quantum: [740, 'sine'], rag: [554, 'triangle'], genetics: [311, 'sine'],
    dashboard: [370, 'triangle'], automation: [233, 'square'], pro: [294, 'triangle'], index: [330, 'sine']
  };
  const voiceOf = el => { const s = el && el.closest && el.closest('section[id]'); return VOICE[s && s.id] || VOICE[page] || VOICE.index; };
  const soft = w => w === 'square' || w === 'sawtooth' ? .45 : 1;
  const last = {};
  const gate = (k, ms) => { const n = performance.now(); if (n - (last[k] || 0) < ms) return false; last[k] = n; return true; };
  function play(kind, el, value) {
    const [f, w] = voiceOf(el), v = .16 * soft(w);
    if (kind === 'click') note(f * 2, .09, v, w);
    else if (kind === 'on') { note(f, .1, v, w); note(f * 1.5, .14, v, w, .07); }
    else if (kind === 'slide') { if (gate('slide', 70)) note(f * (1 + (value || 0)), .05, v * .7, w); }
    else if (kind === 'enter') { if (gate('enter', 350)) { note(f, .35, v * .6, 'sine'); note(f * 1.5, .45, v * .45, 'sine', .09); } }
    else if (kind === 'result') { if (gate('result', 450)) { note(f * 2, .1, v * .6, w); note(f * 2.5, .16, v * .6, w, .08); } }
    else if (kind === 'good') { [1, 1.25, 1.5, 2].forEach((m, i) => note(f * m, .18, v, 'triangle', i * .07)); }
    else if (kind === 'bad') note(180, .28, .12, 'sawtooth', 0, 70);
    else if (kind === 'step') { if (gate('step', 90)) note(f * (1 + (value || 0)), .06, v * .5, 'sine'); }
    else if (kind === 'move') note(f, .22, v * .7, 'sine', 0, f * (value > 0 ? .6 : 1.7));
  }
  window.NVS = { play, note, get muted() { return muted; } };

  let touched = null, touchedAt = -1e9;
  const touch = e => { touched = e.target; touchedAt = performance.now(); };
  addEventListener('pointerdown', touch, true); addEventListener('keydown', touch, true);
  addEventListener('click', e => {
    const el = e.target.closest('button,a,label.btn,select,summary,input[type=checkbox],input[type=radio],canvas');
    if (!el || el.closest('.nvx') || el.id === 'isn') return;
    play(/Go$|play|Cal|Rec|run|train|start/i.test(el.id) ? 'on' : 'click', el);
  }, true);
  addEventListener('input', e => {
    const t = e.target;
    if (t.type === 'range') { const a = +t.min || 0, b = +t.max || 100; play('slide', t, (t.value - a) / (b - a || 1)); }
    else if (/text|search|textarea/.test(t.type) && gate('key', 60)) note(900 + Math.random() * 200, .03, .04, 'sine');
  }, true);
  addEventListener('change', e => { if (e.target.matches('select,input[type=file]')) play('on', e.target); }, true);

  /* ---------- UI ---------- */
  const css = document.createElement('style');
  css.textContent = `.nvnav{margin-left:auto;display:flex;align-items:center;gap:4px;flex:1 1 0;min-width:0;justify-content:flex-end}
header .nvnav>nav{margin:0;order:0;width:auto;flex:0 1 auto;min-width:0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth}
header .nvnav>nav::-webkit-scrollbar{display:none}header .nvnav>nav a,header .nvnav>nav .btn{white-space:nowrap;flex:none}
.nvx{font:600 16px/1 system-ui,sans-serif;color:#eaf2ff;background:#0b1426e6;border:1px solid #1d2f4d;border-radius:10px;width:34px;height:34px;flex:none;cursor:pointer;padding:0}
.nvx:hover:not(:disabled),.nvx:focus-visible{border-color:#f07a14;outline:none}.nvx:disabled{opacity:.3;cursor:default}
#nvdock{position:fixed;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:60;display:flex;flex-direction:column;gap:6px}#nvdock .nvx{width:42px;height:42px}
#intro:not(.out)~#nvdock{display:none}#top{display:none!important}
@media(max-width:820px){header .nvnav{order:3;flex:0 0 100%;justify-content:flex-start}header .nvnav>nav{flex:1 1 auto}}`;
  document.head.appendChild(css);
  const button = (label, name, fn) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'nvx'; b.textContent = label;
    b.setAttribute('aria-label', name); b.title = name; b.onclick = fn; return b;
  };

  /* nav strip */
  const nav = document.querySelector('header nav');
  if (nav) {
    const wrap = document.createElement('div'); wrap.className = 'nvnav'; nav.before(wrap);
    const scroll = d => { nav.scrollBy({ left: d * Math.max(160, nav.clientWidth * .75) }); play('click'); };
    const l = button('‹', 'Scroll menu left', () => scroll(-1)), r = button('›', 'Scroll menu right', () => scroll(1));
    wrap.append(l, nav, r);
    const sync = () => { l.disabled = nav.scrollLeft < 2; r.disabled = nav.scrollLeft + nav.clientWidth > nav.scrollWidth - 2; };
    nav.addEventListener('scroll', sync, { passive: true }); new ResizeObserver(sync).observe(nav); sync();
    const show = () => {   // keep the current page or section visible in the strip
      const a = nav.querySelector('a.act'); if (!a) return;
      const x = a.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft;
      if (x < nav.scrollLeft || x + a.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = x - nav.clientWidth / 2;
    };
    new MutationObserver(show).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    addEventListener('load', () => { show(); sync(); });
  }

  /* up / down arrows + mute */
  function stops() {
    const head = (document.querySelector('header') || {}).offsetHeight || 0, max = document.documentElement.scrollHeight - innerHeight;
    const ys = [...document.querySelectorAll('section,.panel,h2.sec,main>div,.card')].filter(e => e.offsetHeight > 40)
      .map(e => Math.max(0, Math.min(max, e.getBoundingClientRect().top + scrollY - head - 10)));
    return [...new Set([0, ...ys, max].map(Math.round))].sort((a, b) => a - b).filter((y, i, a) => !i || y - a[i - 1] > 60 || y === max);
  }
  function go(d) {
    const s = stops(), y = scrollY, page_ = innerHeight * .85;
    let t = d > 0 ? s.find(v => v > y + 20) : [...s].reverse().find(v => v < y - 20);
    if (t === undefined) return;
    if (Math.abs(t - y) > innerHeight) t = y + d * page_;   // tall module: move one screen, skip nothing
    scrollTo({ top: t, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    play('move', null, d);
  }
  const dock = document.createElement('div'); dock.id = 'nvdock';
  const up = button('▲', 'Previous module (Alt+Up)', () => go(-1)), down = button('▼', 'Next module (Alt+Down)', () => go(1));
  const snd = button('', 'Sound on or off', () => {
    muted = !muted; try { localStorage.setItem('nv-mute', muted ? '1' : '0'); } catch (e) {}
    if (muted) { ac && ac.suspend(); window.SignalSound && SignalSound.toggle(false); window.speechSynthesis && speechSynthesis.cancel(); }
    paint(); play('on');
    dispatchEvent(new CustomEvent('nv-mute', { detail: muted }));
  });
  const paint = () => { snd.textContent = muted ? '🔇' : '🔊'; };
  paint(); dock.append(up, down, snd); document.body.appendChild(dock);
  const syncDock = () => { up.disabled = scrollY < 10; down.disabled = scrollY > document.documentElement.scrollHeight - innerHeight - 10; };
  addEventListener('scroll', syncDock, { passive: true }); addEventListener('resize', syncDock); new ResizeObserver(syncDock).observe(document.body); syncDock();
  addEventListener('keydown', e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); go(e.key === 'ArrowUp' ? -1 : 1); } });

  /* each module chimes as it comes into view */
  const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && scrollY > 20) play('enter', e.target); }), { rootMargin: '-45% 0px -45% 0px' });
  document.querySelectorAll('section').forEach(s => seen.observe(s));

  /* a result sound when a module's readout changes shortly after you used that module */
  const mo = new MutationObserver(list => {
    if (!touched || performance.now() - touchedAt > 2500) return;
    const mod = touched.closest && touched.closest('section,.panel');
    if (mod && list.some(m => mod.contains(m.target))) { touchedAt = -1e9; setTimeout(() => play('result', mod), 130); }
  });
  const main = document.querySelector('main') || document.body;
  mo.observe(main, { subtree: true, childList: true, characterData: true });
})();
