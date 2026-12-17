// Labbily marketing: menu, header state, module tour, hero moment and journey demo. No dependencies.
(() => {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- mobile menu ---- */
  const toggle = document.querySelector('[data-menu-toggle]');
  const menu = document.querySelector('[data-menu]');
  if (toggle && menu) {
    const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
    const set = (open, returnFocus) => {
      toggle.setAttribute('aria-expanded', String(open));
      document.documentElement.classList.toggle('menu-open', open);
      if (open) menu.querySelector('a')?.focus();
      else if (returnFocus) toggle.focus();
    };
    toggle.addEventListener('click', () => set(!isOpen(), true));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) set(false, true); });
    document.addEventListener('click', e => { if (isOpen() && !menu.contains(e.target) && !toggle.contains(e.target)) set(false, false); });
    menu.addEventListener('click', e => { if (e.target.closest('a') && isOpen()) set(false, false); });
    // Leaving the mobile layout closes the menu so desktop never inherits its state.
    window.matchMedia('(min-width: 900px)').addEventListener('change', e => { if (e.matches && isOpen()) set(false, false); });
  }

  /* ---- header: hairline and glass only once the page has scrolled ---- */
  const header = document.querySelector('[data-header]');
  if (header) {
    const mark = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    mark(); window.addEventListener('scroll', mark, { passive: true });
  }

  /* ---- module tour: tabs switch the product window (automatic activation) ---- */
  document.querySelectorAll('[data-tour]').forEach(root => {
    const tabs = [...root.querySelectorAll('[data-tour-to]')];
    const rtl = document.documentElement.dir === 'rtl';
    const select = (i, focus) => {
      tabs.forEach((tab, j) => {
        const on = i === j;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById('tour-panel-' + tab.dataset.tourTo).hidden = !on;
      });
      if (focus) tabs[i].focus();
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => select(i, false));
      tab.addEventListener('keydown', e => {
        const next = rtl ? 'ArrowLeft' : 'ArrowRight', prev = rtl ? 'ArrowRight' : 'ArrowLeft';
        let n = null;
        if (e.key === next) n = (i + 1) % tabs.length;
        else if (e.key === prev) n = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = tabs.length - 1;
        if (n !== null) { e.preventDefault(); select(n, true); }
      });
    });
  });

  /* ---- hero: the one orchestrated moment (assignment card rises once) ---- */
  const hero = document.querySelector('[data-hero]');
  if (hero) {
    // CSS hides the card from first paint (.js without .is-played); a short beat, then it rises.
    if (reduce.matches) hero.classList.add('is-played');
    else requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => hero.classList.add('is-played'), 650)));
  }

  /* ---- product demo ---- */
  document.querySelectorAll('[data-demo]').forEach(root => {
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const stage = root.querySelector('[data-demo-stage]');
    const status = root.querySelector('[data-demo-status]');
    const play = root.querySelector('[data-demo-play]');
    const rtl = document.documentElement.dir === 'rtl';
    let timer = null, playing = false, visible = false, touched = false, once = false;

    const show = (n, { focus = false, announce = false } = {}) => {
      root.dataset.step = String(n);
      tabs.forEach((tab, i) => {
        const on = i + 1 === n;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        if (on && focus) tab.focus();
      });
      stage.setAttribute('aria-labelledby', tabs[n - 1].id);
      if (announce) status.textContent = tabs[n - 1].textContent.replace(/\s+/g, ' ').trim();
    };
    const stop = () => {
      clearInterval(timer); timer = null; playing = false;
      if (play) { play.setAttribute('aria-pressed', 'false'); play.querySelector('[data-label-play]').hidden = false; play.querySelector('[data-label-pause]').hidden = true; }
    };
    const start = (single = false) => {
      if (reduce.matches) return;
      playing = true; once = single;
      if (!single && root.dataset.step === '4') show(1);
      play.setAttribute('aria-pressed', 'true'); play.querySelector('[data-label-play]').hidden = true; play.querySelector('[data-label-pause]').hidden = false;
      clearInterval(timer);
      timer = setInterval(() => {
        if (!visible || document.hidden) return;
        const n = Number(root.dataset.step) % 4 + 1;
        show(n);
        if (once && n === 4) stop();
      }, 2800);
    };

    show(reduce.matches ? 4 : 1);
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => { touched = true; stop(); show(i + 1, { announce: true }); });
      tab.addEventListener('keydown', e => {
        const next = rtl ? 'ArrowLeft' : 'ArrowRight', prev = rtl ? 'ArrowRight' : 'ArrowLeft';
        let n = null;
        if (e.key === next || e.key === 'ArrowDown') n = i + 2 > 4 ? 1 : i + 2;
        else if (e.key === prev || e.key === 'ArrowUp') n = i < 1 ? 4 : i;
        else if (e.key === 'Home') n = 1;
        else if (e.key === 'End') n = 4;
        if (n) { e.preventDefault(); touched = true; stop(); show(n, { focus: true, announce: true }); }
      });
    });

    if (play) {
      play.hidden = reduce.matches;
      play.addEventListener('click', () => { touched = true; playing ? stop() : start(); });
      reduce.addEventListener('change', () => { play.hidden = reduce.matches; if (reduce.matches) stop(); });
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        // One orchestrated pass the first time the demo is seen; ends on the final state.
        if (visible && !touched && !reduce.matches) { touched = true; start(true); }
      }, { threshold: 0.35 }).observe(stage);
    } else visible = true;
  });
})();
