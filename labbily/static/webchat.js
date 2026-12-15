/* Labbily website chat (CH-08). Embed:
   <script src="https://YOUR-LABBILY-HOST/static/webchat.js" data-labbily-widget="PUBLIC_KEY" async></script>
   The key identifies the widget only; the site's domain must be on the widget's allowlist. The visitor token kept in
   this site's localStorage grants access to this visitor's own conversation and nothing else. */
(() => {
  'use strict';
  const script = document.currentScript;
  const key = script && script.dataset.labbilyWidget;
  if (!key || !/^lbw_[A-Za-z0-9_-]{10,60}$/.test(key) || window['labbilyWebchat:' + key]) return;
  window['labbilyWebchat:' + key] = true;
  const base = new URL(script.src).origin + '/api/public/webchat/' + encodeURIComponent(key);
  const store = 'labbily-webchat:' + key;
  const words = {
    ar: {open: 'افتح المحادثة', close: 'إغلاق', title: 'تواصل معنا', placeholder: 'اكتب رسالتك…', send: 'إرسال', whatsapp: 'تواصل عبر واتساب',
      error: 'تعذر الإرسال. حاول مرة أخرى.', you: 'أنت', team: 'الفريق', offline: 'خارج أوقات العمل'},
    en: {open: 'Open chat', close: 'Close', title: 'Chat with us', placeholder: 'Type your message…', send: 'Send', whatsapp: 'Chat on WhatsApp',
      error: 'Could not send. Please try again.', you: 'You', team: 'Team', offline: 'Outside working hours'}
  };
  const call = async (path, options = {}) => {
    const headers = {'Content-Type': 'application/json'};
    const token = localStorage.getItem(store);
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(base + path, {...options, headers, credentials: 'omit', mode: 'cors'});
    if (response.status === 401 && token && !options.retried) {
      localStorage.removeItem(store);
      return call(path, {...options, retried: true});
    }
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const session = async () => {
    if (!localStorage.getItem(store)) localStorage.setItem(store, (await call('/sessions', {method: 'POST', body: '{}'})).token);
  };

  call('/config').then(config => {
    const lang = config.language !== 'auto' ? config.language : (document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
    const t = words[lang];
    const host = document.createElement('div');
    host.setAttribute('data-labbily-webchat', '');
    const root = host.attachShadow({mode: 'open'});
    const side = (config.position === 'start') === (lang === 'ar') ? 'right' : 'left';
    const style = document.createElement('style');
    style.textContent = `
      :host{all:initial;position:fixed;bottom:20px;${side}:20px;z-index:2147483000;font:15px/1.45 Tajawal,Inter,system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#1d2433}
      *{box-sizing:border-box}
      button,textarea,a{font:inherit}
      .launch{width:56px;height:56px;border-radius:50%;border:0;background:var(--c);color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}
      .launch:focus-visible,.panel :focus-visible{outline:3px solid #ffbf47;outline-offset:2px}
      .panel{position:absolute;bottom:68px;${side}:0;width:min(360px,calc(100vw - 40px));height:min(520px,calc(100vh - 110px));display:flex;flex-direction:column;
        background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);overflow:hidden}
      .panel[hidden]{display:none}
      header{background:var(--c);color:#fff;padding:12px 14px;display:flex;align-items:center;gap:8px}
      header h2{margin:0;font-size:16px;flex:1}
      header button{background:transparent;border:0;color:#fff;cursor:pointer;font-size:20px;line-height:1;padding:4px 8px}
      .notice{padding:8px 14px;background:#fff6dd;color:#5c4400;font-size:13px}
      .log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f5f7fb}
      .msg{max-width:85%;padding:8px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}
      .msg.visitor{align-self:flex-end;background:var(--c);color:#fff}
      .msg.team{align-self:flex-start;background:#fff;border:1px solid #dde3ee}
      .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
      form{display:flex;gap:8px;padding:10px;border-top:1px solid #dde3ee;background:#fff}
      textarea{flex:1;resize:none;height:44px;border:1px solid #b8c2d6;border-radius:10px;padding:10px;color:#1d2433}
      form button{border:0;border-radius:10px;background:var(--c);color:#fff;padding:0 14px;cursor:pointer}
      .wa{display:block;text-align:center;padding:8px;font-size:13px;color:#0b6b3a;background:#eefaf3;text-decoration:underline}
      .error{color:#a3001b;font-size:13px;padding:0 12px 8px}
      @media (prefers-reduced-motion: no-preference){.panel{transition:opacity .15s}}`;
    root.append(style);
    host.style.setProperty('--c', /^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : '#1f3fbf');
    const wrap = document.createElement('div');
    wrap.dir = lang === 'ar' ? 'rtl' : 'ltr';
    wrap.lang = lang;
    wrap.innerHTML = `<div class="panel" role="dialog" aria-modal="false" hidden><header><h2></h2><button type="button" class="close"></button></header>
      <div class="notice" hidden></div><div class="log" role="log" aria-live="polite"></div><div class="error" role="alert"></div>
      <form><label class="sr" for="labbily-webchat-text"></label><textarea id="labbily-webchat-text" maxlength="2000" required></textarea><button type="submit"></button></form></div>
      <button type="button" class="launch" aria-expanded="false"><span aria-hidden="true">💬</span><span class="sr"></span></button>`;
    root.append(wrap);
    const $ = selector => wrap.querySelector(selector);
    const panel = $('.panel'), log = $('.log'), launch = $('.launch'), text = $('textarea'), error = $('.error');
    $('h2').textContent = t.title;
    panel.setAttribute('aria-label', t.title);
    $('.close').setAttribute('aria-label', t.close);
    $('.close').textContent = '×';
    $('label').textContent = t.placeholder;
    text.placeholder = t.placeholder;
    $('form button').textContent = t.send;
    launch.querySelector('.sr').textContent = t.open;
    const notice = config.online ? '' : (config.offline_message || t.offline);
    if (notice) { $('.notice').hidden = false; $('.notice').textContent = notice; }
    if (config.whatsapp_number) {
      const link = document.createElement('a');
      link.className = 'wa'; link.href = 'https://wa.me/' + encodeURIComponent(config.whatsapp_number);
      link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = t.whatsapp;
      panel.insertBefore(link, $('form'));
    }
    const seen = new Set();
    let after = 0, timer = null;
    const show = (from, body, id) => {
      if (id && seen.has(id)) return;
      if (id) seen.add(id);
      const item = document.createElement('div');
      item.className = 'msg ' + from;
      const who = document.createElement('span');
      who.className = 'sr'; who.textContent = (from === 'visitor' ? t.you : t.team) + ': ';
      item.append(who, document.createTextNode(body));
      log.append(item);
      log.scrollTop = log.scrollHeight;
    };
    if (config.greeting) show('team', config.greeting);
    const poll = async () => {
      if (panel.hidden || document.hidden || !localStorage.getItem(store)) return;
      try {
        const data = await call('/messages?after=' + after);
        for (const m of data.messages) { show(m.from, m.text, m.id); after = Math.max(after, m.at); }
      } catch {}
    };
    const toggle = open => {
      panel.hidden = !open;
      launch.setAttribute('aria-expanded', String(open));
      clearInterval(timer);
      if (open) { text.focus(); poll(); timer = setInterval(poll, 5000); } else launch.focus();
    };
    launch.addEventListener('click', () => toggle(panel.hidden));
    $('.close').addEventListener('click', () => toggle(false));
    wrap.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) toggle(false); });
    text.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('form').requestSubmit(); } });
    $('form').addEventListener('submit', async event => {
      event.preventDefault();
      const body = text.value.trim();
      if (!body) return;
      error.textContent = '';
      $('form button').disabled = true;
      try {
        await session();
        const sent = await call('/messages', {method: 'POST', body: JSON.stringify({text: body})});
        show('visitor', body, null);
        seen.add(sent.id);
        text.value = '';
      } catch { error.textContent = t.error; }
      finally { $('form button').disabled = false; text.focus(); }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    document.body.append(host);
  }).catch(() => {});
})();
