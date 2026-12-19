'use strict';

// One visibility subscription per element, shared across all effect types.
window.LabbilyMotion = (() => {
  const records = new Map();
  // Chromium compares against the state last read through `.matches`, so reading the list that carries the
  // change listener (e.g. from an IntersectionObserver callback) before its rendering step swallows the event.
  // Reads therefore use a second list; the listened list is only read by the browser.
  const reducedMotion = '(prefers-reduced-motion: reduce)';
  const preference = matchMedia(reducedMotion), preferenceChanges = matchMedia(reducedMotion);
  const connection = navigator.connection;
  const selector = '[data-motion-enter],[data-motion-hero],[data-motion-counter],[data-motion-bento],.reveal,.conversation-art,dialog,.empty,.loading,.loading-inline,.request-activity';
  const lightweight = () => preference.matches || connection?.saveData ||
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2) || !intersection;

  function counter(el) {
    const target = Number(el.dataset.motionCounter);
    if (!Number.isSafeInteger(target) || target < 0) return {};
    const format = new Intl.NumberFormat(document.documentElement.lang);
    const final = format.format(target);
    let elapsed = 0, previous = 0, frame = 0;
    function step(now) {
      elapsed += previous ? Math.min(now - previous, 64) : 0;
      previous = now;
      const progress = Math.min(elapsed / 500, 1);
      const text = format.format(Math.round(target * (1 - (1 - progress) ** 3)));
      if (text !== el.textContent) el.textContent = text;
      frame = progress < 1 ? requestAnimationFrame(step) : 0;
    }
    return {
      start() { previous = 0; if (elapsed < 500) frame = requestAnimationFrame(step); },
      stop() { cancelAnimationFrame(frame); },
      settle() { el.textContent = final; elapsed = 500; }
    };
  }

  function scene(el) {
    const hero = el.hasAttribute('data-motion-hero');
    let listeners, resizeObserver, frame = 0, flow, canvas, failed = false, pending = false;
    let elapsed = 0, previous = 0, lastDraw = 0, slow = 0;
    let geometry, dirty = true, pointer, rectChanged = true;
    const duration = 3600;
    function release() {
      canvas?.removeEventListener('webglcontextlost', disableFlow);
      flow?.dispose();
      flow = null;
      canvas?.remove();
      canvas = null;
    }
    function disableFlow() {
      failed = true;
      release();
    }
    function schedule() {
      if (listeners && !frame) frame = requestAnimationFrame(paint);
    }
    function layout() {
      rectChanged = true;
      dirty = true;
      schedule();
    }
    function paint(now) {
      frame = 0;
      if (!listeners || !el.isConnected || document.hidden) return;
      if (rectChanged) {
        const rect = el.getBoundingClientRect();
        if (!geometry || geometry.width !== rect.width || geometry.height !== rect.height) {
          if (rect.width && rect.height) flow?.resize(rect.width, rect.height, el.matches(':dir(rtl)'));
        }
        geometry = rect;
        rectChanged = false;
      }
      const x = pointer ? Math.max(0, Math.min(1, (pointer.x - geometry.left) / (geometry.width || 1))) : .5;
      const y = pointer ? Math.max(0, Math.min(1, (pointer.y - geometry.top) / (geometry.height || 1))) : .5;
      if (dirty) {
        el.style.setProperty('--motion-x', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--motion-y', (y * 100).toFixed(1) + '%');
        el.style.setProperty('--motion-tilt', ((x - .5) * 5).toFixed(2) + 'deg');
        if (hero) {
          const progress = Math.max(-1, Math.min(1, -geometry.top / Math.max(1, geometry.height)));
          el.style.setProperty('--motion-depth', (8 * progress).toFixed(1) + 'px');
          el.style.setProperty('--motion-pitch', ((.5 - y) * 3 + progress * 3).toFixed(2) + 'deg');
        }
      }
      if (flow) {
        const running = elapsed < duration;
        const delta = previous ? now - previous : 0;
        if (running) elapsed += delta;
        previous = now;
        slow = running && delta > 90 ? slow + 1 : 0;
        if (slow >= 6) disableFlow();
        else if (dirty || now - lastDraw >= 32 || !running) {
          flow.draw(elapsed / 1000, pointer ? x * 2 - 1 : -3, pointer ? 1 - y * 2 : -3);
          lastDraw = now;
        }
        if (flow && elapsed < duration) schedule();
      }
      dirty = false;
    }
    async function acquire() {
      if (failed || flow || pending || !hero) return;
      pending = true;
      try {
        if (!window.LabbilyFlow) await loadChunk('marketing-flow');
        if (!listeners || !el.isConnected || document.hidden || lightweight()) return;
        canvas = document.createElement('canvas');
        canvas.className = 'motion-field';
        canvas.setAttribute('aria-hidden','true');
        const width = el.clientWidth;
        flow = window.LabbilyFlow.create(canvas, width < 700 || navigator.hardwareConcurrency <= 4 ? 56 : 112);
        if (!flow) { disableFlow(); return; }
        canvas.addEventListener('webglcontextlost', disableFlow, {once:true});
        el.prepend(canvas);
        geometry = null;
        layout();
      } catch { disableFlow(); }
      finally { pending = false; }
    }
    function stop() {
      listeners?.abort();
      listeners = null;
      resizeObserver?.disconnect();
      resizeObserver = null;
      cancelAnimationFrame(frame);
      frame = previous = slow = 0;
      pointer = null;
    }
    return {
      start() {
        listeners = new AbortController();
        const options = {signal:listeners.signal, passive:true};
        el.addEventListener('pointermove', e => {
          if (e.pointerType === 'touch') return;
          pointer = {x:e.clientX, y:e.clientY};
          dirty = true;
          schedule();
        }, options);
        el.addEventListener('pointerleave', () => { pointer = null; dirty = true; schedule(); }, options);
        window.addEventListener('scroll', layout, options);
        window.addEventListener('resize', layout, options);
        if (window.ResizeObserver) {
          resizeObserver = new ResizeObserver(layout);
          resizeObserver.observe(el);
        }
        layout();
        acquire();
      },
      stop,
      settle:release
    };
  }

  function update(el) {
    const record = records.get(el);
    if (!record) return;
    const state = lightweight() ? 'static' : record.visible && !document.hidden ? 'active' : 'paused';
    if (record.state === state) return;
    if (record.state === 'active') record.effect.stop?.();
    record.state = state;
    el.dataset.motionState = state;
    if (state === 'static') record.effect.settle?.();
    if (state === 'active') {
      el.dataset.motionSeen = '';
      record.effect.start?.();
    }
  }
  const intersection = window.IntersectionObserver && new IntersectionObserver(entries => {
    for (const entry of entries) {
      const record = records.get(entry.target);
      if (record) { record.visible = entry.isIntersecting; update(entry.target); }
    }
  });
  function mount(el) {
    if (records.has(el) || !el.isConnected || !el.matches(selector)) return;
    const effect = el.hasAttribute('data-motion-counter') ? counter(el) :
      el.matches('[data-motion-hero],[data-motion-bento]') ? scene(el) : {};
    records.set(el, {effect, visible:false});
    update(el);
    intersection?.observe(el);
  }
  function scan(root) {
    if (root.nodeType === 1) mount(root);
    root.querySelectorAll(selector).forEach(mount);
  }
  function destroy(el) {
    const record = records.get(el);
    if (!record) return;
    intersection?.unobserve(el);
    record.effect.stop?.();
    record.effect.settle?.();
    records.delete(el);
    delete el.dataset.motionState;
    delete el.dataset.motionSeen;
    for (const key of ['x','y','tilt','pitch','depth']) el.style.removeProperty('--motion-' + key);
  }
  const mutations = new MutationObserver(changes => {
    let removed = false;
    for (const change of changes) {
      for (const node of change.addedNodes) if (node.nodeType === 1 && node.isConnected) scan(node);
      if (!removed) removed = Array.from(change.removedNodes).some(node => node.nodeType === 1);
    }
    if (removed) for (const el of records.keys()) if (!el.isConnected) destroy(el);
  });
  const refresh = () => records.forEach((_, el) => update(el));
  document.addEventListener('visibilitychange', refresh);
  preferenceChanges.addEventListener('change', refresh);
  connection?.addEventListener('change', refresh);
  scan(document.body);
  mutations.observe(document.body, {childList:true, subtree:true});
  return Object.freeze({mount, scan, destroy});
})();
