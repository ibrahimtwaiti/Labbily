'use strict';
// P9-R4 Shared Components V3 (Signal design system).
// Native <select> and date/time inputs stay the source of truth: forms, validation, `change` handlers, tests and
// existing code keep working. Each gains an accessible custom control beside it (enhance once, sync both ways).
// Scope: the workspace, its dialogs and drawers. Anything inside [data-native] or the public site stays native.
(() => {
const isAr = () => document.documentElement.lang !== 'en';
const T = (a, e) => isAr() ? a : e;
const locale = () => isAr() ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB-u-ca-gregory';
const inScope = el => !el.closest('[data-native],.public-site') && !!el.closest('.app-layout,.app-main,dialog,[data-v3]');
let uid = 0;
const nextId = prefix => `v3-${prefix}-${++uid}`;
const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Popover: top layer when available (above modal dialogs), placed beside its anchor, flips when needed.
const popovers = new Set();
function openPopover(pop, anchor, {onClose, minWidth = 0, fit = false} = {}) {
  const host = anchor.closest('dialog') || document.body;
  pop.classList.add('v3-pop');
  if ('popover' in HTMLElement.prototype) pop.setAttribute('popover', 'manual');
  host.append(pop);
  if (pop.showPopover) pop.showPopover();
  pop.dataset.open = '';
  const state = {pop, anchor, onClose, minWidth, fit};
  popovers.add(state);
  place(state);
  return () => closePopover(state);
}
function place({pop, anchor, minWidth, fit}) {
  const r = anchor.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, gap = 6;
  if (vw < 600 && pop.dataset.sheet !== 'off') {           // phones: a bottom sheet
    pop.classList.add('v3-sheet');
    Object.assign(pop.style, {left: '0px', right: '0px', top: 'auto', bottom: '0px', width: 'auto', maxHeight: Math.round(vh * .8) + 'px'});
    return;
  }
  pop.classList.remove('v3-sheet');
  if (fit) pop.style.width = 'max-content';               // content-sized popovers (date picker) never scroll sideways
  const width = Math.min(Math.max(r.width, minWidth, fit ? Math.ceil(pop.getBoundingClientRect().width) : 0), vw - 16);
  pop.style.width = width + 'px';
  pop.style.maxHeight = '';
  const height = pop.offsetHeight, below = vh - r.bottom - gap, above = r.top - gap;
  const up = height > below && above > below;
  const room = Math.max(160, (up ? above : below) - 8);
  if (height > room) pop.style.maxHeight = room + 'px';
  const top = up ? Math.max(8, r.top - gap - Math.min(height, room)) : r.bottom + gap;
  const rtl = getComputedStyle(anchor).direction === 'rtl';
  let left = rtl ? r.right - width : r.left;
  const free = window.labbilyFloat?.boundary(anchor) || {left: 8, right: vw - 8};   // R12.3: never under the rail
  left = Math.min(Math.max(free.left, left), Math.max(free.left, free.right - width));
  Object.assign(pop.style, {left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto'});
  pop.dataset.side = up ? 'top' : 'bottom';
}
function closePopover(state) {
  if (!popovers.has(state)) return;
  popovers.delete(state);
  const {pop, onClose} = state;
  if (pop.hidePopover && pop.matches(':popover-open')) pop.hidePopover();
  pop.remove();
  onClose?.();
}
addEventListener('resize', () => popovers.forEach(place));
document.addEventListener('scroll', event => {
  for (const state of [...popovers]) if (!state.pop.contains(event.target)) place(state);
}, true);
document.addEventListener('pointerdown', event => {
  for (const state of [...popovers]) {
    if (!state.pop.contains(event.target) && !state.anchor.contains(event.target)) closePopover(state);
  }
}, true);

// Triggers are focusable elements with an ARIA role rather than <button>s, so forms keep a single button to submit
// with, and code or tests that look for "the button" of a form still find it.
function makeTrigger(role) {
  const trigger = document.createElement('div');
  trigger.className = 'v3-trigger';
  trigger.setAttribute('role', role);
  trigger.tabIndex = 0;
  return trigger;
}
function setDisabled(trigger, disabled) {
  trigger.setAttribute('aria-disabled', String(!!disabled));
  trigger.tabIndex = disabled ? -1 : 0;
}
const isDisabled = trigger => trigger.getAttribute('aria-disabled') === 'true';

// ---------- Option visuals shared by selects and pickers.
function optionArt(option) {
  const d = option.dataset;
  if (d.channel && typeof channelBadge === 'function') return channelBadge(d.channel, {decorative: true});
  if (d.avatar !== undefined) {
    const name = d.avatar || text(option);
    return `<span class="v3-avatar" aria-hidden="true" data-hue="${typeof nameHue === 'function' ? nameHue(name) : 220}">${esc([...name.trim()][0]?.toUpperCase() || '?')}</span>`;
  }
  if (d.color) return `<span class="v3-swatch" data-swatch="${esc(d.color)}" aria-hidden="true"></span>`;
  // data-flag: an ISO 3166 code; the flag is a bundled SVG (flag-icons, MIT), decorative beside the country's name.
  if (/^[a-z]{2}$/i.test(d.flag || '')) return `<img class="v3-flag" src="/static/labbily/flags/${d.flag.toLowerCase()}.svg" alt="" width="20" height="15" loading="lazy" decoding="async">`;
  if (d.icon) return icon(d.icon);
  return '';
}

// ---------- Select, searchable select, combobox, multi-select and entity pickers (data-* on <option>).
function labelFor(control) {
  if (control.getAttribute('aria-label')) return control.getAttribute('aria-label');
  const label = control.labels?.[0];
  if (!label) return '';
  return [...label.childNodes].filter(n => n.nodeType === 3 || (n.nodeType === 1 && !n.matches('select,input,textarea,.v3-select,.v3-date'))).map(text).join(' ').trim();
}
function enhanceSelect(select) {
  // A select the page hides is a value store for other controls (a button group, a filter chip row), not a field:
  // enhancing it would show an unlabelled "Choose…" control beside the real one.
  if (select.dataset.v3 || select.hidden || select.size > 1 && !select.multiple) return;
  select.dataset.v3 = 'select';
  const wrap = document.createElement('span');
  wrap.className = 'v3-select';
  select.before(wrap);
  const trigger = makeTrigger('combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const name = labelFor(select);
  wrap.append(trigger, select);
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  select.classList.add('v3-native');
  // A label click or form validation focuses the native control: hand focus to the visible one.
  select.addEventListener('focus', () => trigger.focus());
  // data-clearable: a single select whose empty option means "none" gets a clear button and Delete/Backspace.
  const clearsTo = () => select.dataset.clearable !== undefined && !select.multiple && [...select.options].find(o => o.value === '');
  const clear = () => { select.value = ''; select.dispatchEvent(new Event('input', {bubbles: true})); select.dispatchEvent(new Event('change', {bubbles: true})); };
  const sync = () => {
    const chosen = [...select.selectedOptions];
    const empty = !chosen.length || chosen.length === 1 && chosen[0].value === '' && !select.multiple;
    let content;
    if (select.multiple) {
      content = chosen.length ? `<span class="v3-chips">${chosen.slice(0, 3).map(o => `<span class="v3-chip">${optionArt(o)}<span>${esc(text(o))}</span></span>`).join('')}${chosen.length > 3 ? `<span class="v3-chip more">+${chosen.length - 3}</span>` : ''}</span>`
        : `<span class="v3-placeholder">${esc(select.dataset.placeholder || T('اختر…', 'Choose…'))}</span>`;
    } else {
      const o = chosen[0];
      content = `${o && !empty ? optionArt(o) : ''}<span class="v3-value${empty ? ' v3-placeholder' : ''}">${esc((o && !empty && (o.dataset.short || text(o))) || (o && text(o)) || select.dataset.placeholder || T('اختر…', 'Choose…'))}</span>`;
    }
    const clearable = clearsTo() && !empty && !select.disabled;
    trigger.innerHTML = content + (clearable ? `<span class="v3-clear" aria-hidden="true" title="${esc(T('مسح (Delete)', 'Clear (Delete)'))}">${icon('close')}</span>` : '') + icon('chevron-down');
    trigger.toggleAttribute('aria-keyshortcuts', clearable);
    if (clearable) trigger.setAttribute('aria-keyshortcuts', 'Delete');
    setDisabled(trigger, select.disabled);
    trigger.setAttribute('aria-label', [name, chosen.map(text).join('، ') || T('لا اختيار', 'none')].filter(Boolean).join(': '));
    trigger.toggleAttribute('aria-invalid', select.matches(':user-invalid'));
  };
  const property = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(select, 'value', {configurable: true, get() { return property.get.call(this); }, set(v) { property.set.call(this, v); sync(); }});
  const index = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
  Object.defineProperty(select, 'selectedIndex', {configurable: true, get() { return index.get.call(this); }, set(v) { index.set.call(this, v); sync(); }});
  select.addEventListener('change', sync);
  select.addEventListener('invalid', () => setTimeout(sync));
  new MutationObserver(sync).observe(select, {childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'label']});
  select.closest('form')?.addEventListener('reset', () => setTimeout(sync));
  // preventDefault: inside a <label>, the click would otherwise activate the native control and take focus back.
  trigger.addEventListener('click', event => {
    event.preventDefault();
    if (event.target.closest('.v3-clear') && !isDisabled(trigger)) { clear(); return; }
    openListbox(select, trigger, sync);
  });
  trigger.addEventListener('keydown', event => {
    // Typing on the closed control picks the next option starting with that letter, as a native select does.
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || select.multiple || isDisabled(trigger)) return;
    const options = [...select.options].filter(o => !o.disabled);
    const start = options.indexOf(select.selectedOptions[0]) + 1;
    const hit = [...options.slice(start), ...options.slice(0, start)].find(o => text(o).toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()));
    if (hit && !hit.selected) { select.value = hit.value; select.dispatchEvent(new Event('input', {bubbles: true})); select.dispatchEvent(new Event('change', {bubbles: true})); }
  });
  trigger.addEventListener('keydown', event => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); openListbox(select, trigger, sync); }
    else if ((event.key === 'Delete' || event.key === 'Backspace') && trigger.hasAttribute('aria-keyshortcuts')) { event.preventDefault(); clear(); }
  });
  sync();
}

function openListbox(select, trigger, sync) {
  if (trigger.getAttribute('aria-expanded') === 'true' || isDisabled(trigger)) return;
  const multiple = select.multiple;
  const all = [...select.options];
  const searchable = select.dataset.search !== undefined || all.length > 8;
  const listId = nextId('list');
  const pop = document.createElement('div');
  pop.className = 'v3-listbox-pop';
  pop.innerHTML = (searchable ? `<div class="v3-search">${icon('search')}<input type="search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="${listId}" aria-label="${esc(T('ابحث في الخيارات', 'Search options'))}" placeholder="${esc(T('ابحث…', 'Search…'))}" autocomplete="off"></div>` : '')
    + `<div class="v3-listbox" role="listbox" id="${listId}" tabindex="${searchable ? -1 : 0}" aria-label="${esc(labelFor(select) || T('الخيارات', 'Options'))}"${multiple ? ' aria-multiselectable="true"' : ''}></div>`
    + `<p class="v3-empty" hidden>${esc(T('لا توجد نتائج مطابقة', 'No matching results'))}</p>`;
  const list = pop.querySelector('.v3-listbox'), input = pop.querySelector('input'), emptyNote = pop.querySelector('.v3-empty');
  const render = () => {
    const groups = new Map();
    for (const o of all) {
      if (o.hidden) continue;
      const g = o.parentElement.tagName === 'OPTGROUP' ? o.parentElement : null;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(o);
    }
    list.innerHTML = [...groups].map(([g, options]) => {
      const items = options.map(o => {
        const id = o.dataset.v3Id || (o.dataset.v3Id = nextId('opt'));
        const desc = o.dataset.description ? `<small>${esc(o.dataset.description)}</small>` : '';
        return `<div class="v3-option" role="option" id="${id}" data-index="${o.index}"${o.dataset.keywords ? ` data-keywords="${esc(o.dataset.keywords)}"` : ''} aria-selected="${o.selected}"${o.disabled || g?.disabled ? ' aria-disabled="true"' : ''}>${multiple ? '<span class="v3-check" aria-hidden="true"></span>' : ''}${optionArt(o)}<span class="v3-option-text"><span>${esc(text(o))}</span>${desc}</span>${multiple ? '' : icon('check')}</div>`;
      }).join('');
      if (!g) return items;
      const gid = nextId('grp');
      return `<div role="group" aria-labelledby="${gid}"><div class="v3-group-label" id="${gid}">${esc(g.label)}</div>${items}</div>`;
    }).join('');
  };
  render();
  let active = null;
  const options = () => [...list.querySelectorAll('.v3-option:not([hidden])')];
  const enabled = () => options().filter(o => o.getAttribute('aria-disabled') !== 'true');
  const activate = el => {
    active?.classList.remove('active');
    active = el;
    const owner = input || list;
    if (!el) { owner.removeAttribute('aria-activedescendant'); return; }
    el.classList.add('active');
    owner.setAttribute('aria-activedescendant', el.id);
    el.scrollIntoView({block: 'nearest'});
  };
  const filter = () => {
    const q = input.value.trim().toLocaleLowerCase();
    for (const el of options().concat([...list.querySelectorAll('.v3-option[hidden]')])) {
      el.hidden = !!q && !(text(el) + ' ' + (el.dataset.keywords || '')).toLocaleLowerCase().includes(q);
    }
    for (const g of list.querySelectorAll('[role=group]')) g.hidden = !g.querySelector('.v3-option:not([hidden])');
    emptyNote.hidden = options().length > 0;
    activate(enabled()[0] || null);
  };
  const choose = el => {
    if (!el || el.getAttribute('aria-disabled') === 'true') return;
    const o = select.options[Number(el.dataset.index)];
    if (multiple) o.selected = !o.selected;
    else { for (const x of select.options) x.selected = x === o; }
    el.setAttribute('aria-selected', String(o.selected));
    if (!multiple) list.querySelectorAll('[aria-selected=true]').forEach(x => x !== el && x.setAttribute('aria-selected', 'false'));
    select.dispatchEvent(new Event('input', {bubbles: true}));
    select.dispatchEvent(new Event('change', {bubbles: true}));
    sync();
    if (!multiple) close(true);
  };
  let typed = '', typedAt = 0;
  const keys = event => {
    const list_ = enabled(), i = list_.indexOf(active);
    if (event.key === 'ArrowDown') { event.preventDefault(); activate(list_[Math.min(list_.length - 1, i + 1)] || list_[0]); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); activate(list_[Math.max(0, i - 1)] || list_[0]); }
    else if (event.key === 'Home' && !input) { event.preventDefault(); activate(list_[0]); }
    else if (event.key === 'End' && !input) { event.preventDefault(); activate(list_.at(-1)); }
    else if (event.key === 'Enter' || (event.key === ' ' && !input)) { event.preventDefault(); choose(active); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === 'Tab') close(false);
    else if (!input && event.key.length === 1) {
      typed = Date.now() - typedAt > 700 ? event.key : typed + event.key; typedAt = Date.now();
      const hit = list_.find(o => text(o).toLocaleLowerCase().startsWith(typed.toLocaleLowerCase()));
      if (hit) activate(hit);
    }
  };
  pop.addEventListener('keydown', keys);
  list.addEventListener('click', event => choose(event.target.closest('.v3-option')));
  list.addEventListener('pointermove', event => { const el = event.target.closest('.v3-option'); if (el && el !== active && el.getAttribute('aria-disabled') !== 'true') activate(el); });
  input?.addEventListener('input', filter);
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', listId);
  const dismiss = openPopover(pop, trigger, {minWidth: 220, onClose: () => { trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls'); }});
  function close(refocus) { dismiss(); if (refocus) trigger.focus(); }
  activate(list.querySelector('.v3-option[aria-selected=true]:not([aria-disabled=true])') || enabled()[0] || null);
  (input || list).focus({preventScroll: true});
}

// ---------- Date, date-time and time pickers (Gregorian; 12-hour with ص/م or AM/PM; organization timezone for "today").
const pad = n => String(n).padStart(2, '0');
function orgToday() {
  try { return zoneWall(Date.now()).slice(0, 10); }
  catch { return new Date().toISOString().slice(0, 10); }
}
const parseDate = v => /^\d{4}-\d{2}-\d{2}/.test(v || '') ? {y: +v.slice(0, 4), m: +v.slice(5, 7) - 1, d: +v.slice(8, 10)} : null;
const parseTime = v => { const m = /(\d{2}):(\d{2})/.exec(v || ''); return m ? {h: +m[1], min: +m[2]} : null; };
const isoDate = ({y, m, d}) => `${y}-${pad(m + 1)}-${pad(d)}`;
function formatValue(type, value, month = 'long') {
  if (!value) return '';
  const dt = parseDate(value), t = type === 'time' ? parseTime(value) : type === 'datetime-local' ? parseTime(value.slice(11)) : null;
  const when = new Date(Date.UTC(dt?.y ?? 2000, dt?.m ?? 0, dt?.d ?? 1, t?.h ?? 0, t?.min ?? 0));
  const opts = {timeZone: 'UTC', ...(type !== 'time' ? {day: 'numeric', month, year: 'numeric'} : {}), ...(t ? {hour: 'numeric', minute: '2-digit', hour12: true} : {})};
  return new Intl.DateTimeFormat(locale(), opts).format(when);
}
function enhanceDate(input) {
  if (input.dataset.v3) return;
  const type = input.type;
  input.dataset.v3 = 'date';
  const wrap = document.createElement('span');
  wrap.className = 'v3-date';
  input.before(wrap);
  const trigger = makeTrigger('button');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  wrap.append(trigger, input);
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input.classList.add('v3-native');
  input.addEventListener('focus', () => trigger.focus());
  const name = labelFor(input);
  const sync = () => {
    const shown = formatValue(type, input.value, 'short');
    const full = formatValue(type, input.value);
    const placeholder = type === 'time' ? T('اختر الوقت', 'Choose a time') : type === 'date' ? T('اختر التاريخ', 'Choose a date') : T('اختر التاريخ والوقت', 'Choose date and time');
    trigger.innerHTML = icon(type === 'time' ? 'clock' : 'calendar') + `<span class="v3-value${shown ? '' : ' v3-placeholder'}"><bdi>${esc(shown || placeholder)}</bdi></span>`
      + (input.value && !input.required && !input.disabled ? `<span class="v3-clear" aria-hidden="true" title="${esc(T('مسح (Delete)', 'Clear (Delete)'))}">${icon('close')}</span>` : '');
    setDisabled(trigger, input.disabled || input.readOnly);
    trigger.setAttribute('aria-label', [name, shown || T('غير محدد', 'not set')].filter(Boolean).join(': '));
    if (full) trigger.title = full; else trigger.removeAttribute('title');
    trigger.toggleAttribute('aria-invalid', input.matches(':user-invalid'));
  };
  const property = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', {configurable: true, get() { return property.get.call(this); }, set(v) { property.set.call(this, v); sync(); }});
  input.addEventListener('change', sync);
  input.addEventListener('input', sync);
  input.addEventListener('invalid', () => setTimeout(sync));
  new MutationObserver(sync).observe(input, {attributes: true, attributeFilter: ['disabled', 'readonly', 'min', 'max', 'required']});
  input.closest('form')?.addEventListener('reset', () => setTimeout(sync));
  const clear = () => { input.value = ''; input.dispatchEvent(new Event('input', {bubbles: true})); input.dispatchEvent(new Event('change', {bubbles: true})); };
  trigger.addEventListener('click', event => {
    event.preventDefault();
    if (isDisabled(trigger)) return;
    if (event.target.closest('.v3-clear')) { clear(); return; }
    openDatePicker(input, trigger, sync);
  });
  trigger.addEventListener('keydown', event => {
    if (isDisabled(trigger)) return;
    if (['ArrowDown', 'Enter', ' '].includes(event.key)) { event.preventDefault(); openDatePicker(input, trigger, sync); }
    else if ((event.key === 'Delete' || event.key === 'Backspace') && input.value && !input.required) { event.preventDefault(); clear(); }
  });
  sync();
}

function openDatePicker(input, trigger, sync) {
  if (trigger.getAttribute('aria-expanded') === 'true') return;
  const type = input.type, hasDate = type !== 'time', hasTime = type !== 'date';
  const today = orgToday();
  const value = input.value;
  const start = parseDate(type === 'time' ? '' : value) || parseDate(today);
  let sel = parseDate(type === 'time' ? today : value) || (hasDate ? null : parseDate(today));
  // With no value yet, the time starts at the organization's current time (to the previous 5 minutes), not the browser's.
  const t0 = parseTime(type === 'time' ? value : value.slice(11)) || (() => { const now = zoneWall(Date.now()); return {h: +now.slice(11, 13), min: Math.floor(+now.slice(14, 16) / 5) * 5}; })();
  let hour12 = ((t0.h + 11) % 12) + 1, minute = t0.min, pm = t0.h >= 12;
  let view = {y: start.y, m: start.m}, focusDay = sel ? {...sel} : {...start};
  const min = input.min ? input.min.slice(0, 10) : '', max = input.max ? input.max.slice(0, 10) : '';
  const blocked = iso => (min && iso < min) || (max && iso > max);
  const titleId = nextId('dt');
  const pop = document.createElement('div');
  pop.className = 'v3-dt' + (hasDate && hasTime ? ' with-time' : '') + (!hasDate ? ' time-only' : '');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-labelledby', titleId);
  const ampm = [T('ص', 'AM'), T('م', 'PM')];
  pop.innerHTML = `<h2 class="v3-sr" id="${titleId}">${esc(type === 'time' ? T('اختيار الوقت', 'Choose a time') : hasTime ? T('اختيار التاريخ والوقت', 'Choose date and time') : T('اختيار التاريخ', 'Choose a date'))}</h2>
    <div class="v3-dt-body">
      ${hasDate ? `<section class="v3-cal"><header><b class="v3-month" aria-live="polite"></b><span class="v3-cal-tools"><button type="button" class="v3-today">${esc(T('اليوم', 'Today'))}</button><button type="button" class="v3-nav" data-step="-1" aria-label="${esc(T('الشهر السابق', 'Previous month'))}">${icon('arrow')}</button><button type="button" class="v3-nav" data-step="1" aria-label="${esc(T('الشهر التالي', 'Next month'))}">${icon('arrow')}</button></span></header><table role="grid" class="v3-grid"><thead></thead><tbody></tbody></table></section>` : ''}
      ${hasTime ? `<section class="v3-time" aria-label="${esc(T('الوقت', 'Time'))}">
        <div class="v3-col" role="listbox" tabindex="0" data-col="h" aria-label="${esc(T('الساعة', 'Hour'))}">${Array.from({length: 12}, (_, i) => `<div role="option" data-v="${i + 1}">${i + 1}</div>`).join('')}</div>
        <div class="v3-col" role="listbox" tabindex="0" data-col="m" aria-label="${esc(T('الدقيقة', 'Minute'))}">${Array.from({length: 60}, (_, i) => `<div role="option" data-v="${i}">${pad(i)}</div>`).join('')}</div>
        <div class="v3-col v3-period" role="listbox" tabindex="0" data-col="p" aria-label="${esc(T('الفترة', 'Period'))}">${ampm.map((p, i) => `<div role="option" data-v="${i}">${p}</div>`).join('')}</div>
      </section>` : ''}
    </div>
    <footer><span class="v3-foot-info"><output class="v3-summary" aria-live="polite"></output>${hasTime ? `<small class="v3-zone">${esc(zoneName())}</small>` : ''}</span><span class="v3-actions"><button type="button" class="v3-btn" data-act="cancel">${esc(T('إلغاء', 'Cancel'))}</button><button type="button" class="v3-btn primary" data-act="apply">${esc(T('تطبيق', 'Apply'))}</button></span></footer>`;
  const weekStart = isAr() ? 6 : 1;   // Saturday (Arabic, Gulf) or Monday (English)
  const result = () => {
    const h24 = (hour12 % 12) + (pm ? 12 : 0);
    if (type === 'time') return `${pad(h24)}:${pad(minute)}`;
    if (!sel) return '';
    return type === 'date' ? isoDate(sel) : `${isoDate(sel)}T${pad(h24)}:${pad(minute)}`;
  };
  const renderCal = () => {
    if (!hasDate) return;
    const first = new Date(Date.UTC(view.y, view.m, 1));
    pop.querySelector('.v3-month').textContent = new Intl.DateTimeFormat(locale(), {month: 'long', year: 'numeric', timeZone: 'UTC'}).format(first);
    const names = Array.from({length: 7}, (_, i) => new Date(Date.UTC(2024, 0, 6 + ((weekStart + i + 1) % 7))));   // 2024-01-06 is a Saturday (day 6)
    pop.querySelector('thead').innerHTML = '<tr>' + names.map(d => `<th scope="col" abbr="${esc(new Intl.DateTimeFormat(locale(), {weekday: 'long', timeZone: 'UTC'}).format(d))}">${esc(new Intl.DateTimeFormat(locale(), {weekday: isAr() ? 'narrow' : 'short', timeZone: 'UTC'}).format(d))}</th>`).join('') + '</tr>';
    const offset = (first.getUTCDay() - ((weekStart) % 7) + 7) % 7;
    const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    if (focusDay.y !== view.y || focusDay.m !== view.m) focusDay = {y: view.y, m: view.m, d: Math.min(focusDay.d, days)};
    let html = '', cell = 0;
    for (let row = 0; row < 6 && cell < offset + days; row++) {
      html += '<tr>';
      for (let c = 0; c < 7; c++, cell++) {
        const d = cell - offset + 1;
        if (d < 1 || d > days) { html += '<td role="gridcell"></td>'; continue; }
        const iso = isoDate({y: view.y, m: view.m, d});
        const selected = sel && isoDate(sel) === iso;
        html += `<td role="gridcell" aria-selected="${!!selected}"><button type="button" class="v3-day${selected ? ' selected' : ''}${iso === today ? ' today' : ''}" data-day="${d}" tabindex="${d === focusDay.d ? 0 : -1}"${iso === today ? ' aria-current="date"' : ''}${blocked(iso) ? ' disabled aria-disabled="true"' : ''} aria-label="${esc(new Intl.DateTimeFormat(locale(), {dateStyle: 'full', timeZone: 'UTC'}).format(new Date(Date.UTC(view.y, view.m, d))))}">${d}</button></td>`;
      }
      html += '</tr>';
    }
    pop.querySelector('tbody').innerHTML = html;
  };
  const renderTime = () => {
    if (!hasTime) return;
    const mark = (col, v) => pop.querySelectorAll(`[data-col=${col}] [role=option]`).forEach(o => {
      const on = Number(o.dataset.v) === v;
      o.setAttribute('aria-selected', String(on));
      o.classList.toggle('selected', on);
      if (on) { o.id = o.id || nextId('t'); o.parentElement.setAttribute('aria-activedescendant', o.id); }
    });
    mark('h', hour12); mark('m', minute); mark('p', pm ? 1 : 0);
  };
  const summary = () => {
    const out = pop.querySelector('.v3-summary');
    const v = result();
    out.textContent = v ? formatValue(type, v) : T('لم يُحدد تاريخ', 'No date chosen');
    pop.querySelector('[data-act=apply]').disabled = !v;
  };
  const scrollSelected = (smooth = false) => pop.querySelectorAll('.v3-col:not(.v3-period) [aria-selected=true]').forEach(o => {
    const col = o.parentElement;
    col.scrollTo({top: o.offsetTop - col.clientHeight / 2 + o.offsetHeight / 2, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'});
  });
  const refresh = () => { renderCal(); renderTime(); summary(); };
  refresh();
  pop.addEventListener('click', event => {
    const nav = event.target.closest('.v3-nav');
    if (nav) { const step = Number(nav.dataset.step); view = {y: view.y + Math.floor((view.m + step) / 12), m: (view.m + step + 12) % 12}; refresh(); return; }
    const day = event.target.closest('.v3-day');
    if (day && !day.disabled) { sel = {y: view.y, m: view.m, d: Number(day.dataset.day)}; focusDay = {...sel}; refresh(); pop.querySelector('.v3-day.selected')?.focus(); return; }
    if (event.target.closest('.v3-today')) { sel = parseDate(today); view = {y: sel.y, m: sel.m}; focusDay = {...sel}; refresh(); return; }
    const opt = event.target.closest('.v3-col [role=option]');
    if (opt) { const v = Number(opt.dataset.v), col = opt.parentElement.dataset.col; if (col === 'h') hour12 = v; else if (col === 'm') minute = v; else pm = v === 1; refresh(); scrollSelected(true); return; }
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'apply') apply();
  });
  pop.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    const day = event.target.closest('.v3-day');
    if (day) {
      const rtl = getComputedStyle(pop).direction === 'rtl';
      const moves = {ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowUp: -7, ArrowDown: 7};
      let delta = moves[event.key];
      if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); const step = event.key === 'PageUp' ? -1 : 1; view = {y: view.y + Math.floor((view.m + step) / 12), m: (view.m + step + 12) % 12}; renderCal(); pop.querySelector('.v3-day[tabindex="0"]')?.focus(); return; }
      if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); const cells = [...day.closest('tr').querySelectorAll('.v3-day')]; (event.key === 'Home' ? cells[0] : cells.at(-1))?.focus(); return; }
      if (delta === undefined) return;
      event.preventDefault();
      const next = new Date(Date.UTC(view.y, view.m, Number(day.dataset.day) + delta));
      view = {y: next.getUTCFullYear(), m: next.getUTCMonth()};
      focusDay = {y: view.y, m: view.m, d: next.getUTCDate()};
      renderCal();
      pop.querySelector(`.v3-day[data-day="${focusDay.d}"]`)?.focus();
      return;
    }
    const col = event.target.closest('.v3-col');
    if (col && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const options = [...col.children], current = options.findIndex(o => o.getAttribute('aria-selected') === 'true');
      const i = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : Math.min(options.length - 1, Math.max(0, current + (event.key === 'ArrowDown' ? 1 : -1)));
      const v = Number(options[i].dataset.v), k = col.dataset.col;
      if (k === 'h') hour12 = v; else if (k === 'm') minute = v; else pm = v === 1;
      refresh(); scrollSelected();
    } else if (event.key === 'Enter' && !event.target.closest('button')) { event.preventDefault(); apply(); }
  });
  trigger.setAttribute('aria-expanded', 'true');
  const dismiss = openPopover(pop, trigger, {minWidth: hasDate && hasTime ? 404 : hasDate ? 264 : 232, fit: true, onClose: () => trigger.setAttribute('aria-expanded', 'false')});
  function close() { dismiss(); trigger.focus(); }
  function apply() {
    const v = result();
    if (!v) return;
    input.value = v;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    input.dispatchEvent(new Event('change', {bubbles: true}));
    sync();
    close();
  }
  scrollSelected();
  (pop.querySelector('.v3-day.selected') || pop.querySelector('.v3-day[tabindex="0"]') || pop.querySelector('.v3-col'))?.focus({preventScroll: true});
}

// ---------- Menus (context menu / action menu) on the same popover.
function openMenu(anchor, items, {autofocus = true} = {}) {
  const pop = document.createElement('div');
  pop.className = 'v3-menu';
  pop.setAttribute('role', 'menu');
  pop.dataset.sheet = 'off';
  pop.innerHTML = items.map((item, i) => item === '-' ? '<hr role="separator">' : `<button type="button" role="menuitem" tabindex="-1" data-i="${i}" class="v3-item${item.danger ? ' danger' : ''}"${item.disabled ? ' disabled' : ''}>${item.icon ? icon(item.icon) : ''}<span>${esc(item.label)}</span></button>`).join('');
  anchor.setAttribute('aria-expanded', 'true');
  const dismiss = openPopover(pop, anchor, {minWidth: 200, onClose: () => anchor.setAttribute('aria-expanded', 'false')});
  const entries = () => [...pop.querySelectorAll('[role=menuitem]:not([disabled])')];
  const close = () => { dismiss(); anchor.focus(); };
  pop.addEventListener('click', event => { const b = event.target.closest('[role=menuitem]'); if (!b) return; close(); items[Number(b.dataset.i)].run?.(); });
  pop.addEventListener('keydown', event => {
    const list = entries(), i = list.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (event.key === 'Home') { event.preventDefault(); list[0]?.focus(); }
    else if (event.key === 'End') { event.preventDefault(); list.at(-1)?.focus(); }
    else if (event.key === 'Tab') close();
  });
  if (autofocus) entries()[0]?.focus();
  close.menu = pop;
  return close;
}

// ---------- Dialogs: confirmation, compact and side/full-height drawers (bottom sheet on phones).
function modal(className, html) {
  const dialog = document.createElement('dialog');
  dialog.className = className;
  dialog.innerHTML = html;
  document.body.append(dialog);
  dialog.addEventListener('close', () => setTimeout(() => dialog.remove(), reduced() ? 0 : 180));
  return dialog;
}
// P9-R8: replacement for window.prompt(): one labelled field; resolves to the text, or null when cancelled.
function promptDialog({title, label, value = '', type = 'text', pattern = '', hint = '', confirm = T('تطبيق', 'Apply')} = {}) {
  const returnTo = document.activeElement;
  const id = nextId('prompt');
  const dialog = modal('v3-dialog v3-confirm', `<form method="dialog" novalidate><header><h2 id="${id}">${esc(title)}</h2></header><label class="field">${esc(label)}<input name="value" type="${esc(type)}" dir="ltr" required value="${esc(value)}"${pattern ? ` pattern="${esc(pattern)}"` : ''}${hint ? ` aria-describedby="${id}-hint"` : ''}></label>${hint ? `<p id="${id}-hint" class="v3-hint">${esc(hint)}</p>` : ''}<footer><button value="cancel" class="outline" type="submit" formnovalidate>${esc(T('إلغاء', 'Cancel'))}</button><button value="ok" type="submit">${esc(confirm)}</button></footer></form>`);
  dialog.setAttribute('aria-labelledby', id);
  const input = dialog.querySelector('input');
  dialog.querySelector('button[value=ok]').addEventListener('click', event => { if (!input.checkValidity()) { event.preventDefault(); input.reportValidity(); } });
  // Enter in the field applies (the first submit button in the form is Cancel).
  input.addEventListener('keydown', event => { if (event.key !== 'Enter') return; event.preventDefault(); if (input.checkValidity()) dialog.close('ok'); else input.reportValidity(); });
  return new Promise(resolve => {
    dialog.addEventListener('close', () => { resolve(dialog.returnValue === 'ok' ? input.value.trim() : null); returnTo?.focus?.(); }, {once: true});
    dialog.showModal();
    input.focus();
    input.select();
  });
}
// P9-R8: the one-line replacement for window.confirm(); destructive wording gets the danger style automatically.
function askConfirm(title) {
  const danger = /حذف|إلغاء|إيقاف|فصل|تجاهل|إطلاق|Delete|Revoke|Stop|Cancel|Disconnect|Discard|Launch/i.test(title);
  return confirmDialog({title, confirm: danger ? T('متابعة', 'Continue') : T('تأكيد', 'Confirm'), danger});
}
function confirmDialog({title, body = '', confirm = T('تأكيد', 'Confirm'), cancel = T('إلغاء', 'Cancel'), danger = false} = {}) {
  const returnTo = document.activeElement;
  const id = nextId('confirm');
  const dialog = modal('v3-dialog v3-confirm', `<form method="dialog"><header><h2 id="${id}">${esc(title)}</h2></header>${body ? `<p>${esc(body)}</p>` : ''}<footer><button value="cancel" class="outline" type="submit">${esc(cancel)}</button><button value="ok" type="submit" class="${danger ? 'danger' : ''}">${esc(confirm)}</button></footer></form>`);
  dialog.setAttribute('aria-labelledby', id);
  dialog.setAttribute('role', 'alertdialog');
  return new Promise(resolve => {
    dialog.addEventListener('close', () => { resolve(dialog.returnValue === 'ok'); returnTo?.focus?.(); }, {once: true});
    dialog.showModal();
    dialog.querySelector(danger ? 'button[value=cancel]' : 'button[value=ok]').focus();
  });
}
// A drawer holds a long form. Closing with unsaved changes asks first; focus returns to the opener.
function openDrawer({title, body, submitLabel = T('حفظ', 'Save'), onSubmit, size = 'md', subtitle = '', footer = ''} = {}) {
  const returnTo = document.activeElement;
  const id = nextId('drawer');
  const dialog = modal(`v3-drawer ${size}`, `<form novalidate><header class="v3-drawer-head"><div><h2 id="${id}">${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><button type="button" class="ws-icon-button v3-close" data-close aria-label="${esc(T('إغلاق', 'Close'))}">${icon('close')}</button></header><div class="v3-drawer-body"><div class="error" role="alert"></div>${body}</div><footer class="v3-drawer-foot">${footer}<span class="v3-actions"><button type="button" class="outline" data-close>${esc(T('إلغاء', 'Cancel'))}</button>${onSubmit ? `<button type="submit">${esc(submitLabel)}</button>` : ''}</span></footer></form>`);
  dialog.setAttribute('aria-labelledby', id);
  const form = dialog.querySelector('form');
  let dirty = false, saving = false;
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('change', () => { dirty = true; });
  const tryClose = async () => {
    if (saving) return;
    if (dirty && !(await confirmDialog({title: T('تجاهل التغييرات؟', 'Discard changes?'), body: T('لديك تعديلات لم تُحفظ. ستفقدها إذا أغلقت.', 'You have unsaved changes. Closing will lose them.'), confirm: T('تجاهل', 'Discard'), cancel: T('متابعة التعديل', 'Keep editing'), danger: true}))) return;
    dialog.close();
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); tryClose(); });
  dialog.addEventListener('click', event => { if (event.target.closest('[data-close]')) tryClose(); else if (event.target === dialog) tryClose(); });
  dialog.addEventListener('close', () => returnTo?.focus?.(), {once: true});
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!onSubmit || saving) return;
    const error = form.querySelector('.v3-drawer-body > .error');
    error.textContent = '';
    if (!form.checkValidity()) { form.reportValidity(); return; }
    saving = true;
    form.setAttribute('aria-busy', 'true');
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(form)), form, dialog); dirty = false; if (dialog.open) dialog.close(); }
    catch (e) { error.textContent = typeof describeError === 'function' ? describeError(e).body : e.message; error.scrollIntoView({block: 'nearest'}); }
    finally { saving = false; form.removeAttribute('aria-busy'); submit.disabled = false; }
  });
  dialog.showModal();
  enhanceWithin(dialog);
  dialog.markClean = () => { dirty = false; };
  (dialog.querySelector('.v3-drawer-body :is(input,select,textarea,button.v3-trigger,[contenteditable=true]):not([disabled],[type=hidden],.v3-native)') || dialog.querySelector('[data-close]')).focus();
  return dialog;
}

// ---------- Enhancement: once now, then for every control added later inside the workspace.
function enhance(el) {
  if (!inScope(el)) return;
  if (el.matches('select')) enhanceSelect(el);
  else if (el.matches('input[type=date],input[type=datetime-local],input[type=time]')) enhanceDate(el);
}
function enhanceWithin(root) {
  if (root.matches?.('select,input')) enhance(root);
  root.querySelectorAll?.('select,input[type=date],input[type=datetime-local],input[type=time]').forEach(enhance);
}
new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) enhanceWithin(n); })
  .observe(document.documentElement, {childList: true, subtree: true});
enhanceWithin(document);
Object.assign(window, {confirmDialog, askConfirm, promptDialog, openDrawer, openMenu, openPopover, enhanceWithin});
})();
