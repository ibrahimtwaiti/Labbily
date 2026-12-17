// Labbily marketing (R3): menu, header, the hero's live window (timer), the scroll story (scroll) and scenes that run
// only while visible. No dependencies. Design and states: docs/blueprint/v1.0/P14/R3/DECISIONS.md.
// A scene has one driver at a time: the hero is timed, the story follows the scroll; neither touches the other.
(() => {
  'use strict';
  const doc = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 899.98px)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---- mobile menu ---- */
  const toggle = document.querySelector('[data-menu-toggle]');
  const menu = document.querySelector('[data-menu]');
  if (toggle && menu) {
    const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
    const set = (open, returnFocus) => {
      toggle.setAttribute('aria-expanded', String(open));
      doc.classList.toggle('menu-open', open);
      if (open) menu.querySelector('a')?.focus();
      else if (returnFocus) toggle.focus();
    };
    toggle.addEventListener('click', () => set(!isOpen(), true));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) set(false, true); });
    document.addEventListener('click', e => { if (isOpen() && !menu.contains(e.target) && !toggle.contains(e.target)) set(false, false); });
    menu.addEventListener('click', e => { if (e.target.closest('a') && isOpen()) set(false, false); });
    window.matchMedia('(min-width: 900px)').addEventListener('change', e => { if (e.matches && isOpen()) set(false, false); });
  }

  /* ---- header: hairline once the page has scrolled ---- */
  const header = document.querySelector('[data-header]');
  if (header) {
    const mark = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    mark(); window.addEventListener('scroll', mark, { passive: true });
  }

  /* ---- position model, the same rules as settle() in src/product.mjs ---- */
  const SEL = '[data-at],[data-till],[data-sel-at],[data-pick-at],[data-open-at],[data-pulse-at],[data-num],[data-count]';
  const FLAGS = { selAt: 'is-sel', pickAt: 'is-picked', openAt: 'is-open' };
  const piece = (spec, pos) => { let v = ''; for (const p of spec.split(',')) { const [k, n] = p.split(':'); if (pos >= +k) v = n; } return v; };
  const write = (el, text) => { if (el.textContent !== text) { el.textContent = text; el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump'); } };
  function apply(el, pos) {
    const d = el.dataset;
    if (d.at != null || d.till != null) el.classList.toggle('is-on', (d.at == null || pos >= +d.at) && (d.till == null || pos < +d.till));
    for (const k in FLAGS) if (d[k] != null) el.classList.toggle(FLAGS[k], pos >= +d[k]);
    if (d.pulseAt != null) el.classList.toggle('is-pulse', pos >= +d.pulseAt && pos < +d.pulseAt + 1);
    if (d.num) {
      const [from, to, a, b] = d.num.split(',').map(Number);
      const v = String(Math.round(from + (to - from) * clamp((pos - a) / (b - a), 0, 1)));
      if (el.textContent !== v) el.textContent = v;
    }
    if (d.count) write(el, piece(d.count, pos));
  }

  /* ---- ambient motion loops on its own. WCAG 2.2.2: prefers-reduced-motion stops it, and a keyboard-only
     control next to the skip link (shown on focus, never in the layout) pauses it; that choice is remembered ---- */
  const motionBtn = document.querySelector('[data-motion-toggle]');
  const KEY = 'labbily-motion';
  const stored = () => { try { return localStorage.getItem(KEY) === 'paused'; } catch { return false; } };
  let userPaused = !!motionBtn && stored();
  const listeners = new Set();
  const onMotion = fn => { listeners.add(fn); };
  const motionChanged = () => listeners.forEach(fn => fn());
  if (motionBtn) {
    const sync = () => {
      motionBtn.hidden = reduce.matches;
      motionBtn.setAttribute('aria-pressed', String(userPaused));
      motionBtn.querySelector('[data-label-pause]').hidden = userPaused;
      motionBtn.querySelector('[data-label-play]').hidden = !userPaused;
      doc.classList.toggle('motion-paused', userPaused);
    };
    motionBtn.addEventListener('click', () => {
      userPaused = !userPaused;
      try { if (userPaused) localStorage.setItem(KEY, 'paused'); else localStorage.removeItem(KEY); } catch { /* storage off: the choice lasts for this page */ }
      sync(); motionChanged();
    });
    reduce.addEventListener('change', () => { sync(); motionChanged(); });
    sync();
  }

  /* ---- R3.05 hero: a continuous, timed scenario (two conversations alternate, 20 s each) ---- */
  const hero = document.querySelector('[data-hero]');
  const stage = hero?.querySelector('[data-live]');
  if (stage) {
    const T = [0, 400, 1900, 3600, 5400, 7400, 9800, 11600, 13800, 17200];
    const CYCLE = 20000;
    const rows = { a: stage.querySelector('[data-row="a"]'), b: stage.querySelector('[data-row="b"]') };
    const count = stage.querySelector('.pw-count');
    const items = [...stage.querySelectorAll(SEL)].filter(el => el !== count).map(el => {
      const owner = el.closest('[data-part],[data-row]');
      return { el, id: owner?.dataset.part || owner?.dataset.row, event: !!el.closest('.stage__events') };
    });
    let scn = 'a', beat = 8, timer = 0, due = 0, remaining = 0, visible = false, started = false;

    const render = () => {
      const prev = scn === 'a' ? 'b' : 'a';
      stage.dataset.scn = scn;
      stage.dataset.beat = String(beat);
      stage.dataset.view = beat < 3 ? prev : scn;
      for (const { el, id, event } of items) apply(el, id === scn ? beat : (event ? -1 : 9));
      rows[scn].classList.toggle('is-wait', beat < 2);
      rows[scn].classList.toggle('is-arrive', beat === 2);
      rows[prev].classList.remove('is-wait', 'is-arrive');
      rows[scn].classList.toggle('is-sel', beat >= 3);
      rows[prev].classList.toggle('is-sel', beat < 3);
      write(count, beat >= 2 && beat < 9 ? '13' : '12');
    };
    const arm = ms => { clearTimeout(timer); remaining = ms; due = performance.now() + ms; timer = setTimeout(next, ms); };
    function next() {
      timer = 0;
      if (beat >= 9) { scn = scn === 'a' ? 'b' : 'a'; beat = 0; } else beat += 1;
      render();
      arm(beat >= 9 ? CYCLE - T[9] : T[beat + 1] - T[beat]);
    }
    const mode = () => reduce.matches ? 'reduced-motion' : userPaused ? 'paused' : (!visible || document.hidden) ? 'offscreen' : 'autoplay';
    const update = () => {
      const m = mode();
      stage.dataset.mode = m;
      hero.classList.toggle('is-live', m === 'autoplay');
      if (m === 'autoplay') {
        // start from the frame baked at build (A, beat 8), so the first step is A resolving, not a jump to beat 0
        if (!started) { started = true; scn = 'a'; beat = 8; render(); arm(T[9] - T[8]); }
        else if (!timer) { due = performance.now() + remaining; timer = setTimeout(next, remaining); }
      } else {
        if (timer) { clearTimeout(timer); timer = 0; remaining = Math.max(0, due - performance.now()); }
        // reduced motion shows the complete still frame, even when it is turned on mid-scenario
        if (m === 'reduced-motion' && started) { started = false; scn = 'a'; beat = 8; render(); }
      }
    };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }, { threshold: 0 }).observe(stage);
    document.addEventListener('visibilitychange', update);
    onMotion(update);
    update();

    /* pointer: light, tilt and parallax on the events, magnetic call to action; mouse only (pointerType), never touch or pen */
    const cta = hero.querySelector('[data-magnetic]');
    let frame = 0, px = 0, py = 0;
    const paint = () => {
      frame = 0;
      const r = hero.getBoundingClientRect();
      const x = (px - r.left) / r.width, y = (py - r.top) / r.height;
      hero.style.setProperty('--mx', (x - 0.5).toFixed(3));
      hero.style.setProperty('--my', (y - 0.5).toFixed(3));
      hero.style.setProperty('--lx', (x * 100).toFixed(1) + '%');
      hero.style.setProperty('--ly', (y * 100).toFixed(1) + '%');
      if (cta) {
        const b = cta.getBoundingClientRect();
        const dx = px - (b.left + b.width / 2), dy = py - (b.top + b.height / 2);
        const near = Math.hypot(dx, dy) < Math.max(b.width, b.height) * 0.9;
        cta.classList.toggle('is-near', near);
        cta.style.setProperty('--bx', near ? clamp(dx * 0.22, -8, 8).toFixed(1) + 'px' : '0px');
        cta.style.setProperty('--by', near ? clamp(dy * 0.3, -6, 6).toFixed(1) + 'px' : '0px');
      }
    };
    const pointerOK = () => !reduce.matches && !userPaused;
    hero.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !pointerOK()) return;
      px = e.clientX; py = e.clientY;
      hero.classList.add('is-tracking');
      if (!frame) frame = requestAnimationFrame(paint);
    });
    const rest = () => {
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      hero.classList.remove('is-tracking');
      ['--mx', '--my', '--lx', '--ly'].forEach(p => hero.style.removeProperty(p));
      if (cta) { cta.classList.remove('is-near'); cta.style.removeProperty('--bx'); cta.style.removeProperty('--by'); }
    };
    hero.addEventListener('pointerleave', rest);
    onMotion(() => { if (!pointerOK()) rest(); });
  }

  /* ---- R3.06 story: the scroll sets one position (1.00-6.99); scrolling back returns it ---- */
  const story = document.querySelector('[data-story]');
  const win = story?.querySelector('.pw--story');
  if (story && win) {
    const steps = [...story.querySelectorAll('[data-step]')];
    const links = [...story.querySelectorAll('[data-story-to]')];
    const fig = story.querySelector('.story__stage');
    const aside = story.querySelector('.story__aside');
    const items = [win, ...win.querySelectorAll(SEL)];
    const FOCUS = { 1: 'list', 2: 'assign', 3: 'thread', 4: 'details' };
    let visible = false, frame = 0, manual = 0, last = -1, current = 0;

    const position = () => {
      const ref = narrow.matches ? Math.max(window.innerHeight * 0.6, aside.getBoundingClientRect().bottom + 48) : window.innerHeight * 0.5;
      let pos = 1;
      steps.forEach((s, i) => { const r = s.getBoundingClientRect(); if (r.top <= ref) pos = i + 1 + clamp((ref - r.top) / r.height, 0, 0.999); });
      return reduce.matches ? Math.floor(pos) + 0.95 : pos;
    };
    const render = pos => {
      if (Math.abs(pos - last) < 0.002) return;
      last = pos;
      story.style.setProperty('--pos', pos.toFixed(3));
      for (const el of items) apply(el, pos);
      const n = Math.floor(pos);
      if (n !== current) {
        current = n;
        steps.forEach((s, i) => s.classList.toggle('is-current', i + 1 === n));
        links.forEach((a, i) => { if (i + 1 === n) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
        if (FOCUS[n]) fig.dataset.focus = FOCUS[n]; else delete fig.dataset.focus;
      }
    };
    const tick = () => { frame = 0; render(position()); };
    const request = () => { if (visible && !frame) frame = requestAnimationFrame(tick); };
    const setMode = () => { story.dataset.mode = !visible ? 'offscreen' : reduce.matches ? 'reduced-motion' : manual ? 'manual' : 'scroll-controlled'; };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; setMode(); request(); }, { rootMargin: '10% 0px' }).observe(story);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    reduce.addEventListener('change', () => { last = -1; setMode(); request(); });

    // Manual: a step link scrolls to the point where that step is complete; the scroll still drives the scene.
    links.forEach(a => a.addEventListener('click', e => {
      const target = steps[+a.dataset.storyTo - 1];
      if (!target) return;
      e.preventDefault();
      const ref = narrow.matches ? Math.max(window.innerHeight * 0.6, aside.getBoundingClientRect().bottom + 48) : window.innerHeight * 0.5;
      const top = window.scrollY + target.getBoundingClientRect().top + target.offsetHeight * 0.7 - ref;
      clearTimeout(manual);
      manual = setTimeout(() => { manual = 0; setMode(); }, 900);
      setMode();
      window.scrollTo({ top, behavior: reduce.matches ? 'auto' : 'smooth' });
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }));
    setMode();
  }

  /* ---- R3.07 scenes: run only while visible; the reports tile follows the scroll ---- */
  const scenes = [...document.querySelectorAll('[data-scene]')];
  if (scenes.length && 'IntersectionObserver' in window) {
    const live = new Set();
    let frame = 0;
    const scrub = () => {
      frame = 0;
      for (const el of live) {
        const sc = el.querySelector('.sc--reports');
        if (!sc) continue;
        const r = el.getBoundingClientRect();
        sc.style.setProperty('--sp', reduce.matches ? '1' : clamp((window.innerHeight - r.top) / (window.innerHeight * 0.9), 0, 1).toFixed(3));
      }
    };
    // a scene runs from its first visible pixel until it is fully out of view, and not in a hidden tab
    const sync = () => { for (const el of scenes) el.classList.toggle('is-live', live.has(el) && !document.hidden); };
    const io = new IntersectionObserver(entries => {
      for (const e of entries) { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); }
      sync();
      scrub();
    }, { threshold: 0 });
    scenes.forEach(el => io.observe(el));
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('scroll', () => { if (live.size && !frame) frame = requestAnimationFrame(scrub); }, { passive: true });
  }
})();
