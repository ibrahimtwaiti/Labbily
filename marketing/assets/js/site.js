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

  /* ---- OC2: step players. A player advances data-step on its element while its [data-scene] host is live, motion is
     not reduced and not paused by the user; it never stops at the end of a cycle and holds `still` under reduced motion ---- */
  const players = [];
  const player = (el, { steps, ms, still = 0, onstep = () => {} }) => {
    const host = el.closest('[data-scene]') || el;
    let step = -1, timer = 0, held = false;
    const wait = () => typeof ms === 'function' ? ms(step) : ms;
    const running = () => !reduce.matches && !userPaused && host.classList.contains('is-live');
    const go = (n, snap) => { const prev = step; step = ((n % steps) + steps) % steps; el.dataset.step = step; onstep(step, prev, snap); };
    const tick = () => { timer = 0; go(step + 1, false); if (running()) timer = setTimeout(tick, wait()); };
    const p = {
      el,
      update() {
        if (running()) { if (step < 0) go(0, true); if (!timer) timer = setTimeout(tick, wait()); return; }
        clearTimeout(timer); timer = 0;
        // reduced motion rests on the still frame once; a click can still show another case
        if (reduce.matches) { if (!held) { held = true; go(still, true); } } else held = false;
      },
      jump(n) { clearTimeout(timer); timer = 0; go(n, false); p.update(); },
      refresh() { if (step >= 0) onstep(step, step, true); },
    };
    players.push(p);
    return p;
  };
  const playAll = () => players.forEach(p => p.update());
  onMotion(playAll);
  reduce.addEventListener('change', playAll);

  /* OC2-C02 lifecycle: the card is placed on the measured slot of each stage column (RTL and LTR, any width) and the
     stage pill changes when the card comes to rest in the new column */
  document.querySelectorAll('[data-life]').forEach(root => {
    const card = root.querySelector('.sc-life__card');
    const slots = [...root.querySelectorAll('.sc-life__slot')];
    if (!card || slots.length < 2) return;
    let rest = 0, target = 0;
    const arrive = () => { clearTimeout(rest); card.dataset.stage = target; };
    card.addEventListener('transitionend', e => { if (e.target === card && e.propertyName === 'transform') arrive(); });
    const place = (i, snap) => {
      const r = root.getBoundingClientRect(), b = slots[i].getBoundingClientRect();
      if (snap) card.classList.add('is-snap');
      card.style.setProperty('--x', `${(b.left - r.left).toFixed(1)}px`);
      card.style.setProperty('--y', `${(b.top - r.top).toFixed(1)}px`);
      card.style.setProperty('--w', `${b.width.toFixed(1)}px`);
      if (snap) { void card.offsetWidth; card.classList.remove('is-snap'); }
    };
    root.appendChild(card);
    card.classList.add('is-free');
    const n = slots.length;
    // steps 0..n-1 rest in a column; step n fades the card out in the last column, then it comes back in the first
    const p = player(root, {
      steps: n + 1, ms: s => s === n ? 700 : 2300,
      onstep(s, prev, snap) {
        clearTimeout(rest);
        if (s === n) { card.classList.add('is-out'); return; }
        if (prev === n || snap) {
          place(s, true); target = s; card.dataset.stage = s;
          requestAnimationFrame(() => card.classList.remove('is-out'));
          return;
        }
        place(s, false);
        target = s;
        rest = setTimeout(arrive, 1200); // in case transitionend does not fire (the move was interrupted)
      },
    });
    p.update();
    if (root.dataset.step == null) { place(0, true); }
    if ('ResizeObserver' in window) new ResizeObserver(() => p.refresh()).observe(root);
  });

  /* OC2-C04 AI agent console: 3 cases x 4 phases (message, thinking, outcome, hold); a question button jumps to its
     case and the loop carries on from there */
  document.querySelectorAll('[data-ai]').forEach(el => {
    const asks = [...el.querySelectorAll('[data-case-to]')];
    const p = player(el, {
      steps: 12, still: 2, ms: s => [1200, 1500, 2600, 900][s % 4],
      onstep: s => asks.forEach((b, i) => b.setAttribute('aria-pressed', String(i === Math.floor(s / 4)))),
    });
    asks.forEach(b => b.addEventListener('click', () => p.jump(Number(b.dataset.caseTo) * 4)));
    p.update();
  });

  /* OC2-C04 smart follow-up: the customer stays quiet (0-4), then replies after step 1 (5-9) */
  document.querySelectorAll('[data-fu]').forEach(el => player(el, { steps: 10, still: 3, ms: s => [1400, 2000, 1600, 2200, 1600][s % 5] }).update());

  /* OC2-C03 workflow canvas: curved wires are drawn from the measured node boxes (any direction, any width); four runs
     alternate, each lighting its nodes in order: waiting -> running -> done */
  document.querySelectorAll('[data-wf]').forEach(el => {
    const canvas = el.querySelector('.wf__canvas');
    const node = id => el.querySelector(`.wf-n[data-n="${id}"]`);
    const wires = [...el.querySelectorAll('.wf__wires path')];
    const edges = [...new Set(wires.map(w => w.dataset.e))].map(e => e.split('-'));
    const runs = [[1, 2, 3, 6, 9], [1, 2, 3, 6, 10], [1, 2, 4, 7], [1, 2, 5, 8]];
    const draw = () => {
      const o = canvas.getBoundingClientRect();
      for (const [a, b] of edges) {
        const A = node(a).getBoundingClientRect(), B = node(b).getBoundingClientRect();
        const ax = A.left + A.width / 2 - o.left, ay = A.top + A.height / 2 - o.top, bx = B.left + B.width / 2 - o.left, by = B.top + B.height / 2 - o.top;
        let d;
        if (Math.abs(bx - ax) > (A.width + B.width) / 2) { // side by side: leave the facing edge, curve horizontally
          const s = Math.sign(bx - ax), x1 = ax + s * A.width / 2, x2 = bx - s * B.width / 2, k = (x2 - x1) / 2;
          d = `M${x1.toFixed(1)} ${ay.toFixed(1)} C${(x1 + k).toFixed(1)} ${ay.toFixed(1)} ${(x2 - k).toFixed(1)} ${by.toFixed(1)} ${x2.toFixed(1)} ${by.toFixed(1)}`;
        } else { // stacked: leave the bottom, curve vertically
          const y1 = ay + A.height / 2, y2 = by - B.height / 2, k = (y2 - y1) / 2;
          d = `M${ax.toFixed(1)} ${y1.toFixed(1)} C${ax.toFixed(1)} ${(y1 + k).toFixed(1)} ${bx.toFixed(1)} ${(y2 - k).toFixed(1)} ${bx.toFixed(1)} ${y2.toFixed(1)}`;
        }
        el.querySelectorAll(`.wf__wires path[data-e="${a}-${b}"]`).forEach(w => w.setAttribute('d', d));
      }
    };
    // flattened script: for each run, one step per node, then a hold
    const script = runs.flatMap((r, ri) => [...r.map((_, k) => [ri, k]), [ri, r.length]]);
    const show = s => {
      const [ri, k] = script[s], r = runs[ri];
      el.dataset.run = ri;
      el.querySelectorAll('.wf-n').forEach(n => {
        const id = Number(n.dataset.n), at = r.indexOf(id);
        n.classList.toggle('is-done', at >= 0 && at < k);
        n.classList.toggle('is-run', at === k);
        n.classList.toggle('is-skip', at < 0 && k >= 2);
      });
      el.querySelectorAll('.wf__base path').forEach(w => {
        const [a, b] = w.dataset.e.split('-').map(Number), ia = r.indexOf(a), ib = r.indexOf(b);
        const on = ia >= 0 && ib === ia + 1;
        w.classList.toggle('is-on', on && ib <= k);
        w.classList.toggle('is-skip', !on && k >= 2 && ia >= 0 && ia < k);
      });
      el.querySelectorAll('.wf__beam path').forEach(w => {
        const [a, b] = w.dataset.e.split('-').map(Number);
        w.classList.toggle('is-flow', r.indexOf(b) === k && r.indexOf(a) === k - 1);
      });
    };
    draw();
    const p = player(el, { steps: script.length, still: script.length - 1, ms: s => script[s][1] === runs[script[s][0]].length ? 2200 : 1250, onstep: show });
    p.update();
    if (el.dataset.step) show(Number(el.dataset.step));
    if ('ResizeObserver' in window) new ResizeObserver(draw).observe(canvas);
  });

  /* OC3-C08 organic flow network: paths are measured from the rendered boxes (any width, RTL and LTR) and fan into the
     core in the order the channels stand, so they never cross. One event at a time from channels.json: the channel's
     route lights, the pulse reaches the core and leaves for where that message lands (a public reply also goes back to
     its channel; a referral only marches, it carries no message). Hover, focus or tap previews a channel; a click
     makes the loop continue from it. Nothing here runs while the scene is out of view (player + is-live). */
  document.querySelectorAll('[data-net]').forEach(el => {
    const evs = [...el.querySelectorAll('.cn__events li')];
    const stage = el.querySelector('.cn__stage');
    const core = el.querySelector('.cn__core');
    if (!evs.length || !stage || !core) return;
    const nodes = [...el.querySelectorAll('.cn-node')];
    const dests = [...el.querySelectorAll('.cn__dest li')];
    const btns = [...el.querySelectorAll('.cn-node__btn')];
    const infos = [...el.querySelectorAll('.cn-info')];
    const paths = sel => [...el.querySelectorAll(sel)];
    const box = (r, o) => ({ x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, w: r.width, h: r.height });
    const link = (p, q, horiz) => {
      if (horiz) { const k = (q.x - p.x) * 0.55; return `M${p.x.toFixed(1)} ${p.y.toFixed(1)} C${(p.x + k).toFixed(1)} ${p.y.toFixed(1)} ${(q.x - k).toFixed(1)} ${q.y.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }
      const k = (q.y - p.y) * 0.55; return `M${p.x.toFixed(1)} ${p.y.toFixed(1)} C${p.x.toFixed(1)} ${(p.y + k).toFixed(1)} ${q.x.toFixed(1)} ${(q.y - k).toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    };
    // items -> core edge points: horizontal when beside the core, vertical when above or below; ranked along the edge
    const fan = (items, C) => {
      const groups = new Map();
      for (const it of items) {
        const horiz = Math.abs(it.b.x - C.x) > (it.b.w + C.w) / 2;
        const side = Math.sign(horiz ? it.b.x - C.x : it.b.y - C.y) || 1;
        const key = (horiz ? 'h' : 'v') + side;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(Object.assign(it, { horiz, side }));
      }
      for (const g of groups.values()) {
        g.sort((m, n) => m.horiz ? m.b.y - n.b.y : m.b.x - n.b.x);
        g.forEach((it, i) => {
          const f = g.length > 1 ? 0.22 + 0.56 * i / (g.length - 1) : 0.5;
          it.c = it.horiz ? { x: C.x + it.side * C.w / 2, y: C.y - C.h / 2 + C.h * f } : { x: C.x - C.w / 2 + C.w * f, y: C.y + it.side * C.h / 2 };
          it.e = it.horiz ? { x: it.b.x - it.side * it.b.w / 2, y: it.b.y } : { x: it.b.x, y: it.b.y - it.side * it.b.h / 2 };
        });
      }
      return items;
    };
    const draw = () => {
      const o = stage.getBoundingClientRect();
      const C = box(core.getBoundingClientRect(), o);
      fan(nodes.map(n => ({ id: n.dataset.ch, b: box(n.querySelector('.cn-node__btn').getBoundingClientRect(), o) })), C)
        .forEach(it => { const d = link(it.e, it.c, it.horiz); paths(`.cn__wires path[data-ch="${it.id}"]`).forEach(p => p.setAttribute('d', d)); });
      fan(dests.map(n => ({ id: n.dataset.to, b: box(n.getBoundingClientRect(), o) })), C)
        .forEach(it => { const d = link(it.c, it.e, it.horiz); paths(`.cn__wires path[data-to="${it.id}"]`).forEach(p => p.setAttribute('d', d)); });
    };
    let shown = '', preview = '';
    const focusOn = ch => {
      const id = preview || ch;
      nodes.forEach(n => n.classList.toggle('is-on', n.dataset.ch === id));
      infos.forEach(i => i.classList.toggle('is-on', i.dataset.ch === id));
      paths('.cn__base path[data-ch]').forEach(p => p.classList.toggle('is-hot', p.dataset.ch === id));
    };
    const show = s => {
      const e = evs[s];
      const to = e.dataset.to;
      shown = e.dataset.ch;
      el.dataset.to = to;
      evs.forEach(x => x.classList.toggle('is-on', x === e));
      // restart the pulse even when the same channel carries two events in a row
      paths('.cn__beam path, .cn__out path').forEach(p => p.classList.remove('is-on', 'is-reply'));
      core.classList.remove('is-hit');
      void core.offsetWidth;
      const beam = el.querySelector(`.cn__beam path[data-ch="${shown}"]`);
      beam?.classList.add('is-on');
      if (to === 'public' || to === 'reviews') beam?.classList.add('is-reply');
      el.querySelector(`.cn__out path[data-to="${to}"]`)?.classList.add('is-on');
      if (to !== 'referral') core.classList.add('is-hit');
      dests.forEach(d => d.classList.toggle('is-on', d.dataset.to === to));
      focusOn(shown);
    };
    const firstEvent = ch => evs.findIndex(x => x.dataset.ch === ch);
    const p = player(el, { steps: evs.length, still: 0, ms: 2400, onstep: show });
    btns.forEach(b => {
      const ch = b.dataset.ch;
      const enter = () => { preview = ch; focusOn(shown); };
      const leave = () => { preview = ''; focusOn(shown); };
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') enter(); });
      b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leave(); });
      b.addEventListener('focus', enter);
      b.addEventListener('blur', leave);
      b.addEventListener('click', () => {
        btns.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        preview = '';
        p.jump(firstEvent(ch));
      });
    });
    draw();
    p.update();
    show(Number(el.dataset.step) || 0);
    if ('ResizeObserver' in window) new ResizeObserver(() => draw()).observe(stage);
    if (document.fonts?.ready) document.fonts.ready.then(draw);
  });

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
    const sync = () => { for (const el of scenes) el.classList.toggle('is-live', live.has(el) && !document.hidden); playAll(); };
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
