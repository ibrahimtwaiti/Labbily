/* Labbily WhatsApp website widget (P9-R7). Separate from the website chat (webchat.js). Embed:
   <script src="https://YOUR-LABBILY-HOST/static/wa-widget.js" data-labbily-wa-widget="PUBLIC_KEY" async></script>
   The key identifies the widget only; the site must be on the widget's allowed domains. Destination numbers never
   reach the browser: after the visitor leaves a phone number with consent, the server returns the wa.me link.
   The builder preview calls LabbilyWaWidget.render() with the same code, in preview mode (no requests). */
(() => {
  'use strict';
  const words = {
    ar: {title: 'تواصل معنا عبر واتساب', subtitle: 'نرد عادةً خلال دقائق.', cta: 'واتساب', phone_label: 'رقم هاتفك مع رمز الدولة',
      consent: 'أوافق على أن يتواصل معي الفريق عبر واتساب بخصوص طلبي.', submit: 'المتابعة إلى واتساب', choose: 'اختر من تريد التحدث معه',
      back: 'رجوع', close: 'إغلاق', open: 'افتح نافذة واتساب', phoneError: 'أدخل رقمًا صحيحًا يبدأ برمز الدولة، مثل ‎+966 50 123 4567',
      consentError: 'وافق على التواصل للمتابعة.', fail: 'تعذر الإكمال. حاول مرة أخرى.', previewNote: 'معاينة: لن يُفتح واتساب ولن يُحفظ الرقم.', placeholder: '+966 50 123 4567', optional: 'اختياري'},
    en: {title: 'Chat with us on WhatsApp', subtitle: 'We usually reply within minutes.', cta: 'WhatsApp', phone_label: 'Your phone number with country code',
      consent: 'I agree that the team may contact me on WhatsApp about my request.', submit: 'Continue to WhatsApp', choose: 'Choose who to talk to',
      back: 'Back', close: 'Close', open: 'Open WhatsApp window', phoneError: 'Enter a valid number starting with the country code, e.g. +44 7700 900123',
      consentError: 'Agree to be contacted to continue.', fail: 'Could not continue. Please try again.', previewNote: 'Preview: WhatsApp will not open and the number is not saved.', placeholder: '+44 7700 900123', optional: 'optional'}
  };
  const SIZES = {sm: 48, md: 56, lg: 64};
  const ICONS = {
    whatsapp: '<path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8.2c.3-.4.8-.4 1 0l.8 1.6c.1.3 0 .6-.2.8l-.5.5a6 6 0 0 0 2.8 2.8l.5-.5c.2-.2.5-.3.8-.2l1.6.8c.4.2.4.7 0 1-.6.6-1.4 1-2.3.7a8 8 0 0 1-4.9-4.9c-.3-.9.1-1.7.4-2.6Z" fill="currentColor"/>',
    sales: '<path d="M4 7h16l-1.5 9.5a2 2 0 0 1-2 1.5h-9a2 2 0 0 1-2-1.5L4 7Zm4 0V6a4 4 0 0 1 8 0v1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    support: '<path d="M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v5H5a1 1 0 0 1-1-1v-4Zm16 0h-3v5h2a1 1 0 0 0 1-1v-4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    chat: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    back: '<path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  const svg = name => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.whatsapp) + '</svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  // Same rule as the server: Arabic-Indic digits, spaces, dashes and brackets are tolerated; 00 means +.
  const normalizePhone = value => {
    let v = String(value || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s()\-]/g, '');
    if (v.startsWith('00')) v = '+' + v.slice(2);
    return /^\+[1-9]\d{7,14}$/.test(v) ? v : '';
  };
  const pickLang = behaviour => {
    const allowed = behaviour?.languages?.length ? behaviour.languages : ['ar', 'en'];
    const wanted = behaviour?.language && behaviour.language !== 'auto' ? behaviour.language
      : (document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
    return allowed.includes(wanted) ? wanted : allowed[0];
  };
  const textFor = (cfg, lang) => ({...words[lang], ...Object.fromEntries(Object.entries(cfg.texts?.[lang] || {}).filter(([, v]) => v))});
  const labelFor = (button, lang) => button.label?.[lang] || button.label?.[lang === 'ar' ? 'en' : 'ar'] || words[lang].cta;

  // Text on the brand colour is white only when it reaches 4.5:1; otherwise a near-black ink is used (WCAG 1.4.3).
  const ink = hex => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return 1.05 / (lum + 0.05) >= 4.5 ? '#fff' : '#0b1a12';
  };
  function css(cfg, side, preview) {
    const a = cfg.appearance || {};
    const size = SIZES[a.size] || 56;
    const dark = a.theme === 'dark';
    return `
      :host{all:initial;position:${preview ? 'absolute' : 'fixed'};bottom:${Number(a.offset_y ?? 20)}px;${side}:${Number(a.offset_x ?? 20)}px;z-index:2147483000;
        font:15px/1.45 Tajawal,Inter,system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:${dark ? '#eef1f7' : '#1d2433'};--c:${a.color || '#25d366'};--ink:${ink(a.color || '#25d366')}}
      *{box-sizing:border-box}
      button,input,a{font:inherit;color:inherit}
      .launch{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:${size}px;height:${size}px;padding:0 ${a.shape === 'pill' ? 20 : 0}px;
        border-radius:${size}px;border:0;background:var(--c);color:var(--ink);cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.22);font-weight:600}
      .launch svg{width:${Math.round(size * .48)}px;height:${Math.round(size * .48)}px}
      :focus-visible{outline:3px solid #ffbf47;outline-offset:2px}
      .panel{position:absolute;bottom:${size + 12}px;${side}:0;width:min(340px,calc(${preview ? '100cqw' : '100vw'} - ${Number(a.offset_x ?? 20) * 2}px));max-height:min(540px,calc(${preview ? '100cqh' : '100vh'} - ${size + Number(a.offset_y ?? 20) + 28}px));overflow:auto;
        background:${dark ? '#171c28' : '#fff'};border:1px solid ${dark ? '#2b3345' : '#e3e7ef'};border-radius:16px;box-shadow:0 14px 40px rgba(0,0,0,.24)}
      .panel[hidden]{display:none}
      header{display:flex;align-items:flex-start;gap:10px;padding:16px;background:var(--c);color:var(--ink);border-radius:15px 15px 0 0}
      header div{flex:1;min-width:0}
      h2{margin:0;font-size:16px;font-weight:700}
      header p{margin:2px 0 0;font-size:13px;opacity:.92}
      .icon-btn{display:inline-grid;place-items:center;width:32px;height:32px;border:0;border-radius:8px;background:color-mix(in srgb,var(--ink) 14%,transparent);color:var(--ink);cursor:pointer;flex:none}
      .body{display:grid;gap:10px;padding:14px 16px 16px}
      .stack{display:grid;gap:10px;margin:0}
      .hint{margin:0;font-size:13px;color:${dark ? '#a9b2c5' : '#5b6477'}}
      .choice{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:10px 12px;border:1px solid ${dark ? '#2b3345' : '#e3e7ef'};border-radius:12px;
        background:${dark ? '#1e2433' : '#f7f9fc'};cursor:pointer;text-align:start}
      .choice:hover{border-color:var(--c)}
      .choice .mark{display:inline-grid;place-items:center;width:36px;height:36px;border-radius:10px;background:var(--c);color:var(--ink);flex:none}
      .choice span:last-child{font-weight:600}
      label{display:grid;gap:6px;font-size:13px;font-weight:600}
      input[type=tel]{width:100%;min-height:44px;padding:8px 12px;border:1px solid ${dark ? '#3a4458' : '#cfd6e3'};border-radius:10px;background:${dark ? '#10141d' : '#fff'};font-size:16px;direction:ltr;text-align:left}
      input[aria-invalid=true]{border-color:#d63b3b}
      .consent{display:flex;align-items:flex-start;gap:8px;font-weight:400;line-height:1.4}
      .consent input{width:18px;height:18px;margin:2px 0 0;accent-color:var(--c);flex:none}
      .error{margin:0;font-size:13px;color:${dark ? '#ff8a8a' : '#b42318'}}
      .error:empty{display:none}
      .primary{min-height:46px;border:0;border-radius:12px;background:var(--c);color:var(--ink);font-weight:700;cursor:pointer}
      .primary[disabled]{opacity:.6;cursor:progress}
      .link{justify-self:start;display:inline-flex;align-items:center;gap:4px;padding:4px 2px;border:0;background:none;color:${dark ? '#a9b2c5' : '#5b6477'};cursor:pointer}
      .note{margin:0;padding:8px 10px;border-radius:8px;background:${dark ? '#2a2412' : '#fff6dd'};color:${dark ? '#f3d98b' : '#5c4400'};font-size:12px}
      [dir=rtl] .link svg{transform:scaleX(-1)}
      ${cfg.behaviour?.show_on_mobile === false && !preview ? '@media (max-width:600px){:host{display:none}}' : ''}
      @media (prefers-reduced-motion:no-preference){.panel{animation:pop .16s ease-out}@keyframes pop{from{opacity:0;transform:translateY(6px)}}}`;
  }

  function applyStyles(root, text) {
    // Constructed sheets work under a strict style-src (the builder's own CSP); a <style> element is the fallback.
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = text;
      root.prepend(style);
    }
  }

  /** Renders the widget into `container` (default: document.body). Returns {open, close, destroy}.
      options: {lang, preview, onEvent(name), onLead({button, phone, consent, language}) -> Promise<url>}
      phone is '' when the widget's phone field is off, or optional and left empty. */
  function render(cfg, options = {}) {
    const lang = options.lang || pickLang(cfg.behaviour);
    const t = textFor(cfg, lang);
    const buttons = (cfg.buttons || []).filter(b => b && b.id);
    const host = document.createElement('div');
    host.setAttribute('data-labbily-wa-widget', '');
    const root = host.attachShadow({mode: 'open'});
    const side = (cfg.appearance?.position === 'start') === (lang === 'ar') ? 'right' : 'left';
    applyStyles(root, css(cfg, side, options.preview));
    const wrap = document.createElement('div');
    wrap.dir = lang === 'ar' ? 'rtl' : 'ltr';
    wrap.lang = lang;
    const pill = cfg.appearance?.shape === 'pill';
    wrap.innerHTML = `<div class="panel" role="dialog" aria-modal="false" aria-labelledby="wa-title" hidden>
        <header><div><h2 id="wa-title">${esc(t.title)}</h2>${t.subtitle ? `<p>${esc(t.subtitle)}</p>` : ''}</div>
        <button type="button" class="icon-btn" data-close aria-label="${esc(t.close)}">${svg('close')}</button></header>
        <div class="body" data-body></div></div>
      <button type="button" class="launch" aria-expanded="false" aria-label="${esc(pill ? t.cta : t.open)}">${svg('whatsapp')}${pill ? `<span>${esc(t.cta)}</span>` : ''}</button>`;
    root.append(wrap);
    const panel = wrap.querySelector('.panel');
    const body = wrap.querySelector('[data-body]');
    const launch = wrap.querySelector('.launch');
    const emit = name => { try { options.onEvent?.(name); } catch { /* analytics never breaks the widget */ } };
    let chosen = null;

    const showChoices = () => {
      chosen = null;
      body.innerHTML = `<p class="hint">${esc(t.choose)}</p>` + buttons.map(b =>
        `<button type="button" class="choice" data-choose="${esc(b.id)}"><span class="mark">${svg(b.icon)}</span><span>${esc(labelFor(b, lang))}</span></button>`).join('');
      body.querySelector('.choice')?.focus();
    };
    // P10-R R6: the builder decides whether the window asks for the number: required (default, also for widgets saved
    // before the setting existed), optional, or off (the visitor goes straight to WhatsApp and nothing is stored).
    const phoneMode = ['optional', 'off'].includes(cfg.behaviour?.phone) ? cfg.behaviour.phone : 'required';
    const showPhone = button => {
      chosen = button;
      const required = phoneMode === 'required' ? ' required' : '';
      body.innerHTML = (options.preview ? `<p class="note">${esc(t.previewNote)}</p>` : '')
        + (buttons.length > 1 ? `<button type="button" class="link" data-back>${svg('back')}${esc(t.back)}</button>` : '')
        + `<form novalidate class="stack">`
        + (phoneMode === 'off' ? '' :
           `<label>${esc(t.phone_label)}${phoneMode === 'optional' ? ` <small>(${esc(t.optional)})</small>` : ''}<input type="tel" name="phone" inputmode="tel" autocomplete="tel"${required} placeholder="${esc(t.placeholder)}" aria-describedby="wa-err"></label>
           <label class="consent"><input type="checkbox" name="consent"${required}><span>${esc(t.consent)}</span></label>`)
        + `<p class="error" id="wa-err" role="alert"></p>
           <button type="submit" class="primary">${esc(t.submit)}</button></form>`;
      const form = body.querySelector('form');
      form.querySelector('input, .primary').focus();
      form.addEventListener('submit', event => submit(event, form));
    };
    const submit = async (event, form) => {
      event.preventDefault();
      const error = form.querySelector('.error');
      const input = form.elements.phone;
      const typed = input ? input.value.trim() : '';
      const number = typed ? normalizePhone(typed) : '';
      if (input) {
        const bad = (phoneMode === 'required' || typed) && !number;
        input.setAttribute('aria-invalid', String(bad));
        if (bad) { error.textContent = t.phoneError; input.focus(); return; }
        if (number && !form.elements.consent.checked) { error.textContent = t.consentError; form.elements.consent.focus(); return; }
      }
      error.textContent = '';
      if (options.preview || !options.onLead) return;
      const submitButton = form.querySelector('[type=submit]');
      submitButton.disabled = true;
      // Open the tab inside the click so pop-up blockers allow it, then point it at wa.me once the server answers.
      const tab = window.open('', '_blank');
      try {
        const url = await options.onLead({button: chosen.id, phone: number || '', consent: !!number, language: lang, page: (location.origin + location.pathname + location.search).slice(0, 2000)});
        if (!/^https:\/\/wa\.me\/\d+/.test(url)) throw new Error('bad url');
        if (tab) { tab.opener = null; tab.location.href = url; } else location.href = url;
        close();
      } catch {
        tab?.close();
        error.textContent = t.fail;
      } finally {
        submitButton.disabled = false;
      }
    };
    const open = () => {
      if (!panel.hidden) return;
      panel.hidden = false;
      launch.setAttribute('aria-expanded', 'true');
      emit('open');
      if (buttons.length === 1) showPhone(buttons[0]); else showChoices();
    };
    const close = () => {
      if (panel.hidden) return;
      panel.hidden = true;
      launch.setAttribute('aria-expanded', 'false');
      launch.focus();
    };
    launch.addEventListener('click', () => (panel.hidden ? open() : close()));
    wrap.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.hasAttribute('data-close')) close();
      else if (target.hasAttribute('data-back')) showChoices();
      else if (target.dataset.choose) { emit('click'); showPhone(buttons.find(b => b.id === target.dataset.choose)); }
    });
    // Escape closes the open panel and stops there: a page dialog around the widget (the builder preview, or a
    // customer's own modal) must not close with it.
    wrap.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || panel.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    (options.container || document.body).append(host);
    emit('impression');
    return {open, close, destroy: () => host.remove(), host};
  }

  window.LabbilyWaWidget = Object.freeze({render, normalizePhone, version: 1});

  const script = document.currentScript;
  const key = script && script.dataset.labbilyWaWidget;
  if (!key || !/^lbwa_[A-Za-z0-9_-]{10,60}$/.test(key) || window['labbilyWaWidget:' + key]) return;
  window['labbilyWaWidget:' + key] = true;
  const base = new URL(script.src).origin + '/api/public/wa-widget/' + encodeURIComponent(key);
  const call = async (path, body) => {
    const response = await fetch(base + path, body ? {method: 'POST', body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, credentials: 'omit', mode: 'cors'}
      : {credentials: 'omit', mode: 'cors'});
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const start = () => call('/config').then(cfg => {
    const widget = render(cfg, {
      onEvent: name => { if (name !== 'impression' || !sessionStorage.getItem('labbily-wa-seen:' + key)) call('/events', {event: name}).catch(() => {}); if (name === 'impression') sessionStorage.setItem('labbily-wa-seen:' + key, '1'); },
      onLead: lead => call('/leads', lead).then(r => r.url)
    });
    const seconds = Number(cfg.behaviour?.auto_open_seconds || 0);
    const autoKey = 'labbily-wa-auto:' + key;
    if (seconds > 0 && !sessionStorage.getItem(autoKey)) setTimeout(() => { sessionStorage.setItem(autoKey, '1'); widget.open(); }, seconds * 1000);
  }).catch(() => { /* an unavailable widget stays invisible on the customer's site */ });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true}); else start();
})();
